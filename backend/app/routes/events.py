"""POST /api/events — disclosed, minimal interaction events (names + timestamps + a few allow-listed values).

No message contents, no IP addresses, no fingerprints. Device/browser are coarse categories. A visitor id is
attached only with analytics consent (for return-visit counts). Global Privacy Control / Do Not Track are honoured.
"""
from __future__ import annotations

import json
import re

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field

from .. import db
from ..config import settings
from ..security import rate_limit, visitor_id

router = APIRouter()

# event name → allowed prop keys
ALLOWED: dict[str, set[str]] = {
    "welcome_viewed": set(), "enter_clicked": set(), "intro_skipped": set(), "page_view": {"section"},
    "home_opened": set(), "chat_opened": set(), "message_sent": set(), "chat_stopped": set(), "chat_retried": set(),
    "chat_cleared": set(), "activity_selected": {"activity"}, "quiz_started": set(), "quiz_completed": {"result"},
    "mood_selected": {"mood"}, "prompt_shown": set(), "challenge_done": {"challenge"}, "surprise_activated": {"kind"},
    "wardrobe_opened": set(), "outfit_selected": {"outfit"}, "accessory_toggled": {"accessory", "on"},
    "animation_triggered": {"clip"}, "expression_triggered": {"expression"}, "song_played": {"song"},
    "song_stopped": {"song"}, "audio_muted": {"muted"}, "settings_opened": set(), "reminder_set": {"minutes"},
    "memory_toggled": {"on"}, "voice_input_used": set(), "asset_load": {"ms", "ok"}, "render_error": {"kind"},
    "client_error": {"kind"},
    # activities, character, thoughts (added with the master spec)
    "activity_started": {"activity"}, "activity_completed": {"activity", "result"}, "game_played": {"game", "score"},
    "character_clicked": {"part"}, "camera_changed": {"view"}, "thought_viewed": {"category"},
    "thought_favorited": {"category", "on"}, "thought_shared": {"category", "via"}, "nav_opened": {"section"},
    "history_toggled": {"on"}, "mode_selected": {"mode"},
}
_SAFE_STR = re.compile(r"^[A-Za-z0-9_.:-]{1,40}$")


class Event(BaseModel):
    name: str = Field(max_length=40)
    props: dict = Field(default_factory=dict)


class EventBatch(BaseModel):
    session_id: str = Field(alias="sessionId", pattern=r"^[A-Za-z0-9_-]{8,64}$")
    events: list[Event] = Field(max_length=20)


def _device(ua: str) -> str:
    u = ua.lower()
    if "ipad" in u or "tablet" in u:
        return "tablet"
    if "mobi" in u or "android" in u or "iphone" in u:
        return "mobile"
    return "desktop" if u else "other"


def _browser(ua: str) -> str:
    u = ua.lower()
    for key, name in (("edg/", "edge"), ("firefox", "firefox"), ("chrome", "chrome"), ("safari", "safari")):
        if key in u:
            return name
    return "other"


def _clean(name: str, props: dict) -> dict | None:
    keys = ALLOWED.get(name)
    if keys is None:
        return None
    out = {}
    for k, v in props.items():
        if k not in keys:
            continue
        if isinstance(v, bool) or (isinstance(v, (int, float)) and abs(v) < 1e7):
            out[k] = v
        elif isinstance(v, str) and _SAFE_STR.match(v):
            out[k] = v
    return out


def record(request: Request, session_id: str, events: list[tuple[str, dict]]) -> int:
    """Store allow-listed events. Honours GPC/DNT; attaches the visitor id only with analytics consent. Returns rows stored."""
    if request.headers.get("sec-gpc") == "1" or request.headers.get("dnt") == "1":
        return 0  # the browser asked not to be tracked
    vid = visitor_id(request)
    if vid:
        r = db.q("SELECT analytics_consent FROM visitors WHERE id = ?", (vid,))
        vid = vid if r and r[0]["analytics_consent"] else None
    ua = request.headers.get("user-agent", "")
    device, browser = _device(ua), _browser(ua)
    now = db.now()
    n = 0
    for name, raw in events:
        props = _clean(name, raw)
        if props is None:
            continue  # unknown events are dropped, not stored
        db.x(
            "INSERT INTO events (name, props, session_id, visitor_id, device, browser, at) VALUES (?,?,?,?,?,?,?)",
            (name, json.dumps(props), session_id, vid, device, browser, now),
        )
        n += 1
    return n


@router.post("/api/events", status_code=204)
def ingest(batch: EventBatch, request: Request) -> Response:
    rate_limit(request, "events", settings.api_rate_per_min)
    record(request, batch.session_id, [(e.name, e.props) for e in batch.events])
    return Response(status_code=204)


def purge_old_events() -> int:
    """Kept for callers of the old API; retention now lives in app.maintenance (owner-configurable)."""
    from ..maintenance import run_retention

    return run_retention()["events"]
