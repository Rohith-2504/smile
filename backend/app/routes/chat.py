"""POST /api/chat — streams Mini Mave's (Maverick's) reply as Server-Sent Events.

Events: `meta` {provider, offline, memory, mode, conversationId, ragCount} → `support` {text} (safety, optional)
→ `delta` {text}… → `done` {reaction, safety, mode, emotion, animation, gesture, action, actions, suggestions, plan, thought}
or `error` {message, retryable}.

Visitor-facing history (`conversations`) is stored only if the visitor switched on conversation history (`saveHistory`).
Every conversation turn is also logged to `conversation_logs` for the owner dashboard (/me).
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

from .. import db, site_config
from ..admin import auth as admin_auth
from ..config import settings
from ..security import rate_limit, visitor_id
from ..services import ai, archives, boss_notify, dialogue, personality, rag, safety
from ..services import booking as bk
from ..services import thoughts as th
from ..services.persona import build_system
from ..services.reaction import reaction_for
from ..services.structured import ReplyStreamExtractor, frontend_action, parse_structured, safe_expression, safe_reaction
from .history import add_message, ensure_conversation, history_visitor
from .profile import name_of

log = logging.getLogger("smile.chat")

router = APIRouter()


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class ChatRequest(BaseModel):
    session_id: str = Field(alias="sessionId", pattern=r"^[A-Za-z0-9_-]{8,64}$")
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)
    use_memory: bool = Field(default=False, alias="useMemory")
    mood: str | None = Field(default=None, pattern=r"^[a-z_]{1,20}$")
    mode: Literal["auto", "goofy", "caring", "mischievous", "chill"] = "auto"
    conversation_id: str | None = Field(default=None, alias="conversationId", pattern=r"^[A-Za-z0-9_-]{8,40}$")
    save_history: bool = Field(default=False, alias="saveHistory")
    archive_token: str | None = Field(default=None, alias="archiveToken", max_length=120)

    @field_validator("messages")
    @classmethod
    def _shape(cls, v: list[ChatMessage]) -> list[ChatMessage]:
        if v[-1].role != "user":
            raise ValueError("the last message must be from the user")
        if sum(len(m.content) for m in v) > 16000:
            raise ValueError("conversation too long — clear it to start fresh")
        return v


def _normalise(msgs: list[ChatMessage]) -> list[dict]:
    """Alternate roles, start with the user, keep the most recent turns."""
    out: list[dict] = []
    for m in msgs[-24:]:
        if out and out[-1]["role"] == m.role:
            out[-1]["content"] += "\n" + m.content
        else:
            out.append({"role": m.role, "content": m.content})
    while out and out[0]["role"] != "user":
        out.pop(0)
    return out


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _log_owner_turn(
    session_id: str,
    vid: str | None,
    name: str | None,
    provider: str,
    user_text: str,
    reply_text: str,
    mode: str,
    emotion: str,
    animation: str,
    *,
    history_consented: bool = False,
    cid: str | None = None,
) -> None:
    try:
        now = db.now()
        existing = db.q("SELECT id, consent_granted, title FROM conversation_logs WHERE id = ?", (session_id,))
        safe_title = " ".join(user_text.split())[:60]
        if not existing:
            db.x(
                "INSERT INTO conversation_logs "
                "(id, session_id, visitor_id, visitor_name, title, provider, created_at, updated_at, "
                "consent_granted, turn_count, status, conversation_id) "
                "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    session_id,
                    session_id,
                    vid,
                    name,
                    safe_title,
                    provider,
                    now,
                    now,
                    int(history_consented),
                    1,
                    "active",
                    cid if history_consented else None,
                ),
            )
        else:
            db.x(
                "UPDATE conversation_logs SET updated_at = ?, visitor_id = COALESCE(?, visitor_id), "
                "visitor_name = COALESCE(?, visitor_name), "
                "title = CASE WHEN title = '' THEN ? ELSE title END, "
                "provider = ?, consent_granted = ?, turn_count = turn_count + 1, status = 'active', "
                "last_read_at = NULL, conversation_id = COALESCE(?, conversation_id) "
                "WHERE id = ?",
                (now, vid, name, safe_title, provider, int(history_consented), cid if history_consented else None, session_id),
            )
        db.x(
            "INSERT INTO conversation_log_messages (log_id, role, content, mode, emotion, animation, at) VALUES (?,?,?,?,?,?,?)",
            (session_id, "user", user_text[:4000], None, None, None, now),
        )
        db.x(
            "INSERT INTO conversation_log_messages (log_id, role, content, mode, emotion, animation, at) VALUES (?,?,?,?,?,?,?)",
            (session_id, "assistant", reply_text[:4000], mode, emotion, animation, now),
        )
    except Exception:  # noqa: BLE001 — never fail a visitor chat if logging fails
        log.exception("failed to save conversation log")


def _safe(what: str, fn, default):
    """Run a database-backed step; if the database is down, carry on without it (chat only needs the AI)."""
    try:
        return fn()
    except Exception as e:  # noqa: BLE001
        log.warning("chat: skipped %s (%s)", what, type(e).__name__)
        return default


def _notify_turn(flow: tuple[str, str, list[str]], name: str, messages: list[dict], session_id: str, vid: str | None) -> StreamingResponse:
    """A short scripted turn for the "should I let the Boss know?" flow (Book the Boss switched off)."""
    kind, text, chips = flow
    last_user = messages[-1]["content"]

    async def gen():
        reply = text
        if kind == "send":
            owner = _safe("settings", lambda: bk.booking_settings()["ownerName"], "the Boss")
            if _safe("notify cooldown", lambda: boss_notify.recently_sent(name), False):
                reply = f"I've already let {owner} know a little while ago, so they're in the loop. 💌"
            else:
                try:
                    await asyncio.to_thread(boss_notify.send_notification, name, messages)
                    reply = f"Done! I've let {owner} know you asked. 💌 Keep an eye out for a reply!"
                except Exception as e:  # noqa: BLE001 — email not set up / mail server down: tell the visitor kindly
                    log.warning("boss notify email failed: %s", type(e).__name__)
                    reply = f"Hmm, I couldn't reach {owner} just now. Please try again in a little while. 🙏"
        yield _sse("meta", {"provider": "smile", "offline": False, "memory": False, "mode": "auto", "conversationId": None,
                            "ragCount": 0, "consentState": "session_only", "archiveActive": False, "pacing": "short"})
        yield _sse("delta", {"text": reply})
        react = reaction_for(last_user, reply, None)
        notify = {"question": last_user} if kind == "offer" else None
        yield _sse("done", {"reaction": react, "safety": None, "mode": "auto", "emotion": react, "expression": safe_expression(None, react), "animation": "idle", "gesture": None,
                            "action": None, "actions": [], "suggestions": chips, "plan": None, "thought": None, "notify": notify})
        _log_owner_turn(session_id, vid, name, "smile", last_user, reply, "auto", react, "idle")

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.post("/api/chat")
async def chat(req: ChatRequest, request: Request) -> StreamingResponse:
    rate_limit(request, "chat", settings.chat_rate_per_min)
    if "chat" in _safe("site settings", lambda: site_config.get_site()["disabledFeatures"], []):
        raise HTTPException(status_code=503, detail="Chat with Boss is resting right now. Please come back a little later.")
    messages = _normalise(req.messages)
    last_user = messages[-1]["content"]
    category = safety.classify(last_user)

    vid = _safe("visitor", lambda: visitor_id(request), None)

    # Book the Boss is off and someone on the list asks about the schedule → offer to notify the owner.
    if not category and vid:
        early_name = _safe("name", lambda: name_of(vid), None)
        flow = _safe("boss notify", lambda: boss_notify.reply_for(early_name, messages), None)
        if flow and early_name:
            return _notify_turn(flow, early_name, messages, req.session_id, vid)

    def _memories() -> list[str]:
        consented = db.q("SELECT memory_consent FROM visitors WHERE id = ?", (vid,))
        if consented and consented[0]["memory_consent"]:
            return [r["text"] for r in db.q("SELECT text FROM memories WHERE visitor_id = ? ORDER BY id", (vid,))]
        return []

    memories: list[str] = _safe("memories", _memories, []) if (req.use_memory and vid) else []

    mode = personality.choose_mode(messages, req.mood, None if req.mode == "auto" else req.mode, category)
    pacing = personality.classify_turn(last_user, messages, category)
    wants_thought = bool(personality.THOUGHT_REQUEST.search(last_user)) and not category
    hint_cat, real_only = personality.thought_hint(last_user)
    candidates = (
        _safe("thoughts", lambda: th.suggestions(req.mood or ("overwhelmed" if mode == "caring" else None), category=hint_cat, real_only=real_only), [])
        if wants_thought
        else []
    )

    # Pre-retrieval authorization: public knowledge always allowed; relationship archive unlocked ONLY via
    # verified archive token + explicit visitor consent (never triggered by visitor name such as "Anitha").
    archive_chunks, archive_meta = _safe(
        "archive",
        lambda: archives.resolve_authorized_chunks(vid, req.archive_token),
        ((), None),
    )
    allowed_namespaces = ["public_character_knowledge"]
    consent_scopes = ["public"]
    if archive_chunks:
        allowed_namespaces.append("relationship_archive")
        consent_scopes.append("authorized_archive")

    rag_chunks = (
        []
        if category
        else _safe(
            "knowledge",
            lambda: rag.retrieve(
                last_user,
                top_k=3,
                allowed_namespaces=tuple(allowed_namespaces),
                consent_scopes=tuple(consent_scopes),
                extra_chunks=archive_chunks,
            ),
            [],
        )
    )
    cal = _safe("personality tuning", admin_auth.get_settings, {})
    prov = ai.provider()
    structured = not prov.offline and prov.name == "gemini"
    name = _safe("name", lambda: name_of(vid), None)
    history_vid = _safe("history", lambda: history_visitor(request), None) if req.save_history else None
    consent_state = "saved_with_consent" if history_vid else ("session_with_memory" if memories else "session_only")
    system = build_system(
        memories,
        mode,
        req.mood,
        candidates,
        name,
        rag_chunks=rag_chunks,
        calibration=cal,
        structured=structured,
        pacing=pacing,
        consent_state=consent_state,
        archive_active=bool(archive_chunks),
    )
    # Telugu cinema-inspired lines (original): context first, personality second, these third — optional, never when serious
    recent_text = " ".join(m["content"] for m in messages[-5:-1])
    lines = [] if category else _safe(
        "dialogue library", lambda: dialogue.suggest(last_user, recent_text, picked_mood=req.mood, session=req.session_id), []
    )
    block = dialogue.prompt_block(lines)
    if block:
        system += "\n\n" + block
        dialogue.mark_used(req.session_id, [ln.id for ln in lines[:1]])
    # listed people can reach the owner from the chat, unless the owner switched "from the chat" off in /me
    listed = _safe("boss list", lambda: (lambda c: c["chatNotify"] and bk.is_listed(name, c))(bk.booking_settings()), False)
    if listed:
        system += ("\n\nThis visitor is on the Boss's list. If they ask about the Boss's schedule or want the Boss to know something, "
                   "offer to notify the Boss: the app shows a 'Notify Boss' button under your reply that emails the Boss. "
                   "Never say you have already notified, emailed, messaged or told the Boss — only the button does that.")
    else:
        system += ("\n\nYou cannot pass messages to the Boss for this visitor: never offer to notify, email, message or tell the Boss, "
                   "and never claim you did.")
    cid = _safe("history", lambda: ensure_conversation(history_vid, req.conversation_id, last_user), None) if history_vid else None
    offline_thought = th.public(candidates[0]) if candidates and prov.offline else None
    req_id = getattr(request.state, "request_id", None)

    async def gen():
        t0 = time.monotonic()
        usage = ai.Usage()
        raw_output = ""
        reply = ""
        extractor = ReplyStreamExtractor()
        token = ai.hints.set(
            {
                "mode": mode,
                "thought": offline_thought,
                "name": name,
                "structured": structured,
                "rag_chunks": rag_chunks,
                "pacing_kind": pacing.kind,
                "max_tokens": pacing.max_tokens,
            }
        )
        yield _sse(
            "meta",
            {
                "provider": prov.name,
                "offline": prov.offline,
                "memory": bool(memories),
                "mode": mode,
                "conversationId": cid,
                "ragCount": len(rag_chunks),
                "consentState": consent_state,
                "archiveActive": bool(archive_chunks),
                "pacing": pacing.kind,
            },
        )
        if category:
            # guaranteed supportive message with real helplines, independent of the AI provider
            yield _sse("support", {"category": category, "text": safety.SUPPORT[category]})
        try:
            stream = prov.stream(system, messages, usage)
            if category and prov.offline:
                async def follow():
                    yield safety.FOLLOW_UP[category]
                stream = follow()
            async for chunk in stream:
                if await request.is_disconnected():  # visitor pressed Stop
                    break
                raw_output += chunk
                delta_text = extractor.feed(chunk) if structured else chunk
                if delta_text:
                    reply += delta_text
                    yield _sse("delta", {"text": delta_text})
            parsed, was_json = parse_structured(raw_output, default_mode=mode)
            if was_json and parsed.reply and not reply:
                # Edge case: JSON completed in one chunk where extractor buffered
                reply = parsed.reply
                yield _sse("delta", {"text": reply})
            elif not was_json:
                reply = raw_output
            if not reply.strip() and not usage.refused:
                raise ai.ProviderError("api", "Boss paused for a second — please try again.", "empty")

            ok, err = True, None
            final_mode = parsed.mode if was_json and not category else mode
            shared = offline_thought or next((th.public(t) for t in candidates if t["text"][:40] in reply), None)
            rule_reaction = reaction_for(last_user, reply, category)
            final_reaction = safe_reaction(parsed.emotion, rule_reaction) if was_json and not category else rule_reaction
            rule_action = personality.action_for(last_user, category)
            final_action = None if category else (frontend_action(parsed.animation, rule_action) if was_json else rule_action)
            final_anim = "idle" if category else (parsed.animation if was_json else (rule_action or "idle"))
            final_emotion = "caring" if category else (parsed.emotion if was_json else final_reaction)
            plan_payload = (
                parsed.plan.model_dump()
                if (was_json and parsed.plan and not category and listed)
                else None
            )  # the "Notify Boss about this plan" card is only for people on the Book the Boss list

            yield _sse(
                "done",
                {
                    "reaction": final_reaction,
                    "safety": category,
                    "mode": final_mode,
                    "emotion": final_emotion,
                    # the bunny's face: validated against its 21 expressions (caring for support replies)
                    "expression": "caring" if category else (parsed.expression if was_json else safe_expression(None, final_reaction)),
                    "animation": final_anim,
                    "gesture": parsed.gesture if was_json and not category else None,
                    "action": final_action,
                    "actions": parsed.actions if was_json and not category else [],
                    "suggestions": parsed.suggestions if was_json and not category else [],
                    "plan": plan_payload,
                    "thought": shared,
                    # a "Notify Boss" card when the reply offers to pass something on (listed people only, not alongside a plan card)
                    "notify": {"question": last_user} if (listed and not category and not plan_payload and boss_notify.AI_OFFER.search(reply)) else None,
                },
            )
            if reply.strip():
                if cid:
                    _safe("history", lambda: (add_message(cid, "user", last_user), add_message(cid, "assistant", reply, final_mode, final_reaction)), None)
                _log_owner_turn(
                    req.session_id,
                    vid,
                    name,
                    prov.name,
                    last_user,
                    reply,
                    final_mode,
                    final_emotion,
                    final_anim,
                    history_consented=bool(history_vid),
                    cid=cid,
                )
        except ai.ProviderError as e:
            ok, err = False, e.kind
            log.warning("chat [req=%s] provider %s failed: %s %s — %s", req_id, prov.name, e.kind, e.code or "", e.reason or e.__cause__ or "")
            yield _sse("error", {"message": str(e), "retryable": e.kind != "auth", **({"code": e.code} if e.code else {})})
        except Exception:  # noqa: BLE001 — never leak internals to the browser
            log.exception("chat failed [req=%s]", req_id)
            ok, err = False, "internal"
            yield _sse("error", {"message": "Something went wrong on our side. Please try again.", "retryable": True})
        finally:
            try:
                ai.hints.reset(token)
            except ValueError:  # generator closed from another context (visitor left)
                pass
        _safe(
            "stats",
            lambda: db.x(
                "INSERT INTO chat_stats (at, provider, latency_ms, ok, error_kind, safety_category, input_tokens, output_tokens) VALUES (?,?,?,?,?,?,?,?)",
                (db.now(), prov.name, int((time.monotonic() - t0) * 1000), int(ok), err, category, usage.input_tokens, usage.output_tokens),
            ),
            None,
        )

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
