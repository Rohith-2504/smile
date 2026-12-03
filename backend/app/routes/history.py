"""Saved conversations — only for visitors who switched on "Save my conversations". Readable and deletable by that
visitor only (there is deliberately no owner/admin route to them)."""
from __future__ import annotations

import secrets

from fastapi import APIRouter, HTTPException, Request, Response

from .. import db
from ..config import settings
from ..security import rate_limit, visitor_id

router = APIRouter(prefix="/api/chat/conversations")
MAX_CONVERSATIONS = 50


def history_visitor(request: Request) -> str | None:
    vid = visitor_id(request)
    if not vid:
        return None
    r = db.q("SELECT history_consent FROM visitors WHERE id = ?", (vid,))
    return vid if r and r[0]["history_consent"] else None


def _require(request: Request) -> str:
    vid = history_visitor(request)
    if not vid:
        raise HTTPException(status_code=403, detail="Conversation history is off. Turn it on in Settings → Privacy to save chats.")
    return vid


def ensure_conversation(vid: str, cid: str | None, first_message: str) -> str:
    if cid and db.q("SELECT 1 FROM conversations WHERE id = ? AND visitor_id = ?", (cid, vid)):
        return cid
    cid = secrets.token_urlsafe(12)
    now = db.now()
    title = " ".join(first_message.split())[:60]
    db.x("INSERT INTO conversations (id, visitor_id, title, created_at, updated_at) VALUES (?,?,?,?,?)", (cid, vid, title, now, now))
    # keep the newest MAX_CONVERSATIONS
    old = db.q("SELECT id FROM conversations WHERE visitor_id = ? ORDER BY updated_at DESC LIMIT 1000000 OFFSET ?", (vid, MAX_CONVERSATIONS))
    for r in old:
        db.x("DELETE FROM conversations WHERE id = ?", (r["id"],))
    return cid


def add_message(cid: str, role: str, content: str, mode: str | None = None, reaction: str | None = None) -> None:
    now = db.now()
    db.x("INSERT INTO messages (conversation_id, role, content, mode, reaction, at) VALUES (?,?,?,?,?,?)", (cid, role, content[:4000], mode, reaction, now))
    db.x("UPDATE conversations SET updated_at = ? WHERE id = ?", (now, cid))


@router.get("")
def list_conversations(request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = history_visitor(request)
    if not vid:
        return {"enabled": False, "items": []}
    rows = db.q(
        "SELECT c.id, c.title, c.created_at, c.updated_at, COUNT(m.id) AS n FROM conversations c LEFT JOIN messages m ON m.conversation_id = c.id "
        "WHERE c.visitor_id = ? GROUP BY c.id ORDER BY c.updated_at DESC",
        (vid,),
    )
    return {"enabled": True, "items": [{"id": r["id"], "title": r["title"], "createdAt": r["created_at"], "updatedAt": r["updated_at"], "messages": r["n"]} for r in rows]}


@router.get("/{cid}")
def get_conversation(cid: str, request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = _require(request)
    c = db.q("SELECT * FROM conversations WHERE id = ? AND visitor_id = ?", (cid, vid))
    if not c:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    msgs = db.q("SELECT role, content, mode, reaction, at FROM messages WHERE conversation_id = ? ORDER BY id", (cid,))
    return {
        "id": cid, "title": c[0]["title"], "createdAt": c[0]["created_at"], "updatedAt": c[0]["updated_at"],
        "messages": [{"role": m["role"], "content": m["content"], "mode": m["mode"], "reaction": m["reaction"], "at": m["at"]} for m in msgs],
    }


@router.delete("/{cid}", status_code=204)
def delete_conversation(cid: str, request: Request) -> Response:
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = visitor_id(request)
    if not vid or not db.x("DELETE FROM conversations WHERE id = ? AND visitor_id = ?", (cid, vid)):
        raise HTTPException(status_code=404, detail="Conversation not found.")
    db.x(
        "DELETE FROM conversation_log_messages WHERE log_id IN "
        "(SELECT id FROM conversation_logs WHERE conversation_id = ? AND visitor_id = ?)",
        (cid, vid),
    )
    db.x(
        "UPDATE conversation_logs SET consent_granted = 0, title = '', visitor_name = NULL, conversation_id = NULL, last_read_at = NULL "
        "WHERE conversation_id = ? AND visitor_id = ?",
        (cid, vid),
    )
    return Response(status_code=204)


@router.delete("", status_code=204)
def delete_all(request: Request) -> Response:
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = visitor_id(request)
    if vid:
        db.x("DELETE FROM conversations WHERE visitor_id = ?", (vid,))
        db.x(
            "DELETE FROM conversation_log_messages WHERE log_id IN "
            "(SELECT id FROM conversation_logs WHERE visitor_id = ?)",
            (vid,),
        )
        db.x(
            "UPDATE conversation_logs SET consent_granted = 0, title = '', visitor_name = NULL, conversation_id = NULL, last_read_at = NULL "
            "WHERE visitor_id = ?",
            (vid,),
        )
    return Response(status_code=204)
