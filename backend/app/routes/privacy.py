"""Consent, memory and data-deletion endpoints. Memory and conversation history work only after explicit opt-in;
everything is reviewable, exportable, editable and deletable by the visitor."""
from __future__ import annotations

import hashlib

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from .. import db
from ..config import settings
from ..security import VISITOR_COOKIE, ensure_visitor, rate_limit, visitor_id
from ..services import archives

router = APIRouter()


def reference(vid: str) -> str:
    """A short code the visitor can give the site owner to have their data deleted. It doesn't reveal the cookie."""
    h = hashlib.sha256(f"smile-ref:{vid}".encode()).hexdigest()[:10].upper()
    return f"{h[:5]}-{h[5:]}"


def _consent(vid: str | None) -> dict:
    if not vid:
        return {"analytics": False, "memory": False, "history": False, "updatedAt": None, "reference": None}
    r = db.q("SELECT analytics_consent, memory_consent, history_consent, consent_updated_at FROM visitors WHERE id = ?", (vid,))[0]
    return {
        "analytics": bool(r["analytics_consent"]),
        "memory": bool(r["memory_consent"]),
        "history": bool(r["history_consent"]),
        "updatedAt": r["consent_updated_at"],
        "reference": reference(vid),
    }


@router.get("/api/consent")
def get_consent(request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    return _consent(visitor_id(request))


class ConsentUpdate(BaseModel):
    analytics: bool | None = None
    memory: bool | None = None
    history: bool | None = None


@router.put("/api/consent")
def put_consent(body: ConsentUpdate, request: Request, response: Response) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = visitor_id(request)
    if not vid:
        if not (body.analytics or body.memory or body.history):
            return _consent(None)  # nothing to record: we don't create a visitor just to store "no"
        vid = ensure_visitor(request, response)
    now = db.now()
    for kind, value in (("analytics", body.analytics), ("memory", body.memory), ("history", body.history)):
        if value is None:
            continue
        db.x(f"UPDATE visitors SET {kind}_consent = ?, consent_updated_at = ? WHERE id = ?", (int(value), now, vid))
        db.x("INSERT INTO consent_log (visitor_id, kind, value, at) VALUES (?,?,?,?)", (vid, kind, int(value), now))
        if kind == "history" and not value:
            db.x("DELETE FROM conversations WHERE visitor_id = ?", (vid,))  # switching history off forgets saved chats
            db.x(
                "DELETE FROM conversation_log_messages WHERE log_id IN (SELECT id FROM conversation_logs WHERE visitor_id = ?)",
                (vid,),
            )
            db.x(
                "UPDATE conversation_logs SET consent_granted = 0, title = '', visitor_name = NULL, conversation_id = NULL, last_read_at = NULL WHERE visitor_id = ?",
                (vid,),
            )
    return _consent(vid)


class MemoryText(BaseModel):
    text: str = Field(min_length=1, max_length=300)


def _require_memory(request: Request) -> str:
    vid = visitor_id(request)
    if not vid or not _consent(vid)["memory"]:
        raise HTTPException(status_code=403, detail="Memory is off. Turn it on in Settings → Memory first.")
    return vid


def _items(vid: str) -> list[dict]:
    return [
        {"id": r["id"], "text": r["text"], "createdAt": r["created_at"], "updatedAt": r["updated_at"]}
        for r in db.q("SELECT * FROM memories WHERE visitor_id = ? ORDER BY id", (vid,))
    ]


@router.get("/api/memory")
def list_memory(request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = visitor_id(request)
    enabled = bool(vid and _consent(vid)["memory"])
    return {"enabled": enabled, "items": _items(vid) if vid else []}


@router.post("/api/memory", status_code=201)
def add_memory(body: MemoryText, request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = _require_memory(request)
    if len(_items(vid)) >= 50:
        raise HTTPException(status_code=409, detail="Memory is full (50 items). Delete something first.")
    now = db.now()
    mid = db.x("INSERT INTO memories (visitor_id, text, created_at, updated_at) VALUES (?,?,?,?)", (vid, body.text.strip(), now, now))
    return {"id": mid, "text": body.text.strip(), "createdAt": now, "updatedAt": now}


@router.patch("/api/memory/{mid}")
def edit_memory(mid: int, body: MemoryText, request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = _require_memory(request)
    now = db.now()
    if not db.x("UPDATE memories SET text = ?, updated_at = ? WHERE id = ? AND visitor_id = ?", (body.text.strip(), now, mid, vid)):
        raise HTTPException(status_code=404, detail="Memory item not found.")
    return next(i for i in _items(vid) if i["id"] == mid)


@router.delete("/api/memory/{mid}", status_code=204)
def delete_memory(mid: int, request: Request) -> Response:
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = visitor_id(request)
    if not vid or not db.x("DELETE FROM memories WHERE id = ? AND visitor_id = ?", (mid, vid)):
        raise HTTPException(status_code=404, detail="Memory item not found.")
    return Response(status_code=204)


@router.get("/api/memory/export")
def export_memory(request: Request) -> JSONResponse:
    """Everything Smile keeps about this visitor, as a JSON download."""
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = visitor_id(request)
    if not vid:
        data = {"consent": _consent(None), "memories": [], "conversations": []}
    else:
        convs = []
        for c in db.q("SELECT id, title, created_at, updated_at FROM conversations WHERE visitor_id = ? ORDER BY created_at", (vid,)):
            msgs = [{"role": m["role"], "content": m["content"], "at": m["at"]} for m in db.q("SELECT role, content, at FROM messages WHERE conversation_id = ? ORDER BY id", (c["id"],))]
            convs.append({"title": c["title"], "createdAt": c["created_at"], "updatedAt": c["updated_at"], "messages": msgs})
        consent_log = [{"kind": r["kind"], "value": bool(r["value"]), "at": r["at"]} for r in db.q("SELECT kind, value, at FROM consent_log WHERE visitor_id = ? ORDER BY id", (vid,))]
        name = db.q("SELECT name FROM visitors WHERE id = ?", (vid,))[0]["name"]
        data = {"name": name, "consent": _consent(vid), "consentHistory": consent_log, "memories": _items(vid), "conversations": convs}
    data["exportedAt"] = db.now()
    data["note"] = "This is everything Smile stores that is linked to you. Analytics events are anonymous and not included."
    return JSONResponse(data, headers={"Content-Disposition": 'attachment; filename="smile-my-data.json"', "Cache-Control": "no-store"})


@router.delete("/api/memory", status_code=204)
def clear_memory(request: Request) -> Response:
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = visitor_id(request)
    if vid:
        db.x("DELETE FROM memories WHERE visitor_id = ?", (vid,))
    return Response(status_code=204)


def forget(vid: str, requested_by: str = "visitor") -> None:
    """Delete everything linked to a visitor: memories, saved conversations, consent records, archive grants, the visitor record,
    and the link between their (anonymous) events and them. Logs a completed deletion request, without the id."""
    now = db.now()
    rid = db.x("INSERT INTO deletion_requests (visitor_id, requested_at) VALUES (?, ?)", (vid, now))
    db.x("DELETE FROM memories WHERE visitor_id = ?", (vid,))
    db.x("DELETE FROM conversations WHERE visitor_id = ?", (vid,))
    db.x(
        "DELETE FROM conversation_log_messages WHERE log_id IN (SELECT id FROM conversation_logs WHERE visitor_id = ?)",
        (vid,),
    )
    db.x("DELETE FROM conversation_logs WHERE visitor_id = ?", (vid,))
    db.x("DELETE FROM visitor_archive_grants WHERE visitor_id = ?", (vid,))
    db.x("UPDATE events SET visitor_id = NULL WHERE visitor_id = ?", (vid,))
    db.x("DELETE FROM consent_log WHERE visitor_id = ?", (vid,))
    db.x("DELETE FROM visitors WHERE id = ?", (vid,))
    db.x("UPDATE deletion_requests SET completed_at = ?, visitor_id = ? WHERE id = ?", (db.now(), f"deleted:{requested_by}", rid))


class ArchiveConsentBody(BaseModel):
    token: str = Field(min_length=12, max_length=120)
    consented: bool


@router.get("/api/archive-consent")
def get_archive_consent(token: str, request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    arc = archives.verify_token(token)
    if not arc:
        return {"available": False}
    vid = visitor_id(request)
    return {
        "available": True,
        "sourceLabel": arc["source_label"],
        "dateRange": arc["date_range"],
        "visitorNotice": arc["visitor_notice"],
        "consented": archives.visitor_grant_state(vid, int(arc["id"])),
    }


@router.put("/api/archive-consent")
def put_archive_consent(body: ArchiveConsentBody, request: Request, response: Response) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    arc = archives.verify_token(body.token)
    if not arc:
        raise HTTPException(status_code=404, detail="This archive invitation is invalid, expired, or has been revoked.")
    vid = visitor_id(request)
    if not vid:
        if not body.consented:
            return {"available": True, "consented": False}
        vid = ensure_visitor(request, response)
    consented = archives.set_visitor_grant(vid, int(arc["id"]), body.consented)
    return {
        "available": True,
        "sourceLabel": arc["source_label"],
        "dateRange": arc["date_range"],
        "visitorNotice": arc["visitor_notice"],
        "consented": consented,
    }


def find_by_reference(ref: str) -> str | None:
    ref = ref.strip().upper()
    for r in db.q("SELECT id FROM visitors"):
        if reference(r["id"]) == ref:
            return r["id"]
    return None
