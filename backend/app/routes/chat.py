"""POST /api/chat — streams Maverick's reply as Server-Sent Events.

Events: `meta` {provider, offline, memory, mode, conversationId} → `support` {text} (safety, optional) → `delta` {text}…
→ `done` {reaction, safety, mode, action, thought} or `error` {message, retryable}.

The conversation is stored only if the visitor switched on conversation history and asked to save this one
(`saveHistory`); otherwise only operational stats are recorded.
"""
from __future__ import annotations

import json
import logging
import time
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

from .. import db, site_config
from ..config import settings
from ..security import rate_limit, visitor_id
from ..services import ai, personality, safety
from ..services import thoughts as th
from ..services.persona import build_system
from ..services.reaction import reaction_for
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
    mode: Literal["auto", "goofy", "caring", "mischievous"] = "auto"
    conversation_id: str | None = Field(default=None, alias="conversationId", pattern=r"^[A-Za-z0-9_-]{8,40}$")
    save_history: bool = Field(default=False, alias="saveHistory")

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


@router.post("/api/chat")
async def chat(req: ChatRequest, request: Request) -> StreamingResponse:
    rate_limit(request, "chat", settings.chat_rate_per_min)
    if "chat" in site_config.get_site()["disabledFeatures"]:
        raise HTTPException(status_code=503, detail="Chat with Maverick is resting right now. Please come back a little later.")
    messages = _normalise(req.messages)
    last_user = messages[-1]["content"]
    category = safety.classify(last_user)

    memories: list[str] = []
    vid = visitor_id(request)
    if req.use_memory and vid:
        consented = db.q("SELECT memory_consent FROM visitors WHERE id = ?", (vid,))
        if consented and consented[0]["memory_consent"]:
            memories = [r["text"] for r in db.q("SELECT text FROM memories WHERE visitor_id = ? ORDER BY id", (vid,))]

    mode = personality.choose_mode(messages, req.mood, None if req.mode == "auto" else req.mode, category)
    wants_thought = bool(personality.THOUGHT_REQUEST.search(last_user)) and not category
    hint_cat, real_only = personality.thought_hint(last_user)
    candidates = th.suggestions(req.mood or ("overwhelmed" if mode == "caring" else None), category=hint_cat, real_only=real_only) if wants_thought else []
    prov = ai.provider()
    name = name_of(vid)
    system = build_system(memories, mode, req.mood, candidates, name)
    history_vid = history_visitor(request) if req.save_history else None
    cid = ensure_conversation(history_vid, req.conversation_id, last_user) if history_vid else None
    offline_thought = th.public(candidates[0]) if candidates and prov.offline else None

    async def gen():
        t0 = time.monotonic()
        usage = ai.Usage()
        reply = ""
        token = ai.hints.set({"mode": mode, "thought": offline_thought, "name": name})
        yield _sse("meta", {"provider": prov.name, "offline": prov.offline, "memory": bool(memories), "mode": mode, "conversationId": cid})
        if category:
            # guaranteed supportive message with real helplines, independent of the AI provider
            yield _sse("support", {"category": category, "text": safety.SUPPORT[category]})
        try:
            stream = prov.stream(system, messages, usage)
            if category and prov.offline:
                # no model to respond thoughtfully: a gentle follow-up instead of a canned rule reply
                async def follow():
                    yield safety.FOLLOW_UP[category]
                stream = follow()
            async for chunk in stream:
                if await request.is_disconnected():  # visitor pressed Stop
                    break
                reply += chunk
                yield _sse("delta", {"text": chunk})
            ok, err = True, None
            shared = offline_thought or next((th.public(t) for t in candidates if t["text"][:40] in reply), None)
            reaction = reaction_for(last_user, reply, category)
            yield _sse("done", {"reaction": reaction, "safety": category, "mode": mode, "action": personality.action_for(last_user, category), "thought": shared})
            if cid and reply.strip():
                add_message(cid, "user", last_user)
                add_message(cid, "assistant", reply, mode, reaction)
        except ai.ProviderError as e:
            ok, err = False, e.kind
            # the full reason goes to the server log (e.g. Vercel → Logs); visitors get a friendly message + a short code
            log.warning("chat provider %s failed: %s %s — %s", prov.name, e.kind, e.code or "", e.reason or e.__cause__ or "")
            yield _sse("error", {"message": str(e), "retryable": e.kind != "auth", **({"code": e.code} if e.code else {})})
        except Exception:  # noqa: BLE001 — never leak internals to the browser
            log.exception("chat failed")
            ok, err = False, "internal"
            yield _sse("error", {"message": "Something went wrong on our side. Please try again.", "retryable": True})
        finally:
            try:
                ai.hints.reset(token)
            except ValueError:  # generator closed from another context (visitor left)
                pass
        db.x(
            "INSERT INTO chat_stats (at, provider, latency_ms, ok, error_kind, safety_category, input_tokens, output_tokens) VALUES (?,?,?,?,?,?,?,?)",
            (db.now(), prov.name, int((time.monotonic() - t0) * 1000), int(ok), err, category, usage.input_tokens, usage.output_tokens),
        )

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
