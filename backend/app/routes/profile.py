"""The visitor's name (optional). Maverick asks on the first visit; the visitor can skip, change or remove it.
Names are shown to the site owner in /me — the visitor is told that when asked."""
from __future__ import annotations

import unicodedata
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .. import db
from ..config import settings
from ..security import ensure_visitor, rate_limit, visitor_id

router = APIRouter()

NAME_MAX = 40
_EXTRA = set(" '-.’")


def clean_name(raw: str) -> str:
    """One short name or nickname: letters (any language), spaces, apostrophes, hyphens and dots only.
    Raises ValueError with a friendly message otherwise. Keeps names safe to show and to put in the chat prompt."""
    name = " ".join(unicodedata.normalize("NFC", raw).split())
    if not name:
        raise ValueError("Please type a name, or skip.")
    if len(name) > NAME_MAX:
        raise ValueError(f"That's a bit long — {NAME_MAX} characters at most.")
    if not any(unicodedata.category(c)[0] == "L" for c in name):
        raise ValueError("Please use letters for your name.")
    if any(not (unicodedata.category(c)[0] in "LM" or c in _EXTRA) for c in name):
        raise ValueError("Just letters please — no numbers, links or symbols.")
    return name


def name_of(vid: str | None) -> str | None:
    if not vid:
        return None
    rows = db.q("SELECT name FROM visitors WHERE id = ?", (vid,))
    return rows[0]["name"] if rows else None


class NameBody(BaseModel):
    name: str = Field(min_length=1, max_length=200)


@router.get("/api/profile")
def get_profile(request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = visitor_id(request)
    if not vid:
        return {"name": None}
    row = db.q("SELECT name, last_seen_at FROM visitors WHERE id = ?", (vid,))[0]
    now = datetime.now(timezone.utc)
    seen = row["last_seen_at"]
    if not seen or datetime.fromisoformat(seen) < now - timedelta(hours=1):  # at most one write an hour per visitor
        db.x("UPDATE visitors SET last_seen_at = ? WHERE id = ?", (now.isoformat(timespec="seconds"), vid))
    return {"name": row["name"]}


@router.put("/api/profile")
def put_profile(body: NameBody, request: Request, response: Response) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    try:
        name = clean_name(body.name)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    vid = ensure_visitor(request, response)
    now = db.now()
    db.x("UPDATE visitors SET name = ?, name_updated_at = ?, last_seen_at = ? WHERE id = ?", (name, now, now, vid))
    return {"name": name}


@router.delete("/api/profile/name", status_code=204)
def delete_name(request: Request) -> Response:
    rate_limit(request, "api", settings.api_rate_per_min)
    vid = visitor_id(request)
    if vid:
        db.x("UPDATE visitors SET name = NULL, name_updated_at = NULL WHERE id = ?", (vid,))
        db.x("UPDATE conversation_logs SET visitor_name = NULL WHERE visitor_id = ?", (vid,))
    return Response(status_code=204)
