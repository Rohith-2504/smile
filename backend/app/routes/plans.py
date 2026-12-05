"""Plans ("Notify Mave about this plan") — strictly separate from AI generation.

Gemini/Mini Mave may *propose* a plan in a structured reply, but nothing is ever sent to Mave
until the visitor explicitly reviews the plan card and clicks "Notify Mave about this plan".
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field

from .. import db
from ..config import settings
from ..security import rate_limit, visitor_id
from ..services import booking as bk
from ..services import boss_notify
from .profile import name_of

router = APIRouter(prefix="/api/plans")


class CreatePlanBody(BaseModel):
    sessionId: str = Field(pattern=r"^[A-Za-z0-9_-]{8,64}$")
    title: str = Field(min_length=1, max_length=80)
    activity: str = Field(min_length=1, max_length=120)
    proposedDate: str = Field(default="", max_length=60)
    proposedTime: str = Field(default="", max_length=60)
    location: str = Field(default="", max_length=120)
    notes: str = Field(default="", max_length=300)
    visitorMessage: str = Field(default="", max_length=300)
    confirmed: bool = Field(default=False)


def _public(r) -> dict:
    return {
        "id": r["id"],
        "title": r["title"],
        "activity": r["activity"],
        "proposedDate": r["proposed_date"],
        "proposedTime": r["proposed_time"],
        "location": r["location"],
        "notes": r["notes"],
        "visitorMessage": r["visitor_message"],
        "status": r["status"],
        "ownerNote": r["owner_note"],
        "createdAt": r["created_at"],
        "updatedAt": r["updated_at"],
    }


@router.post("", status_code=201)
def create_plan(body: CreatePlanBody, request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    if not body.confirmed:
        raise HTTPException(status_code=400, detail="Explicit confirmation is required before sharing a plan with Boss.")
    vid = visitor_id(request)
    # Only people on the owner's Book the Boss list can send plans; each one is emailed to the owner.
    name = name_of(vid) if vid else None
    cfg = bk.booking_settings()
    if not cfg["chatNotify"]:
        raise HTTPException(status_code=503, detail=f"Sending plans to {cfg['ownerName']} from the chat is switched off right now.")
    if not bk.is_listed(name, cfg):
        raise HTTPException(status_code=403, detail=cfg["restrictedMessage"])
    if boss_notify.plan_recently_sent(name):
        raise HTTPException(status_code=429, detail="You just sent a plan — give it a minute before sending another.")
    try:
        boss_notify.send_plan(name, body.model_dump())
    except bk.EmailError as e:
        raise HTTPException(status_code=502, detail=f"Couldn't email {cfg['ownerName']} right now. Please try again in a little while.") from e
    boss_notify.mark_plan_sent(name)
    now = db.now()
    pid = db.x(
        "INSERT INTO plans (session_id, visitor_id, title, activity, proposed_date, proposed_time, location, notes, visitor_message, status, owner_note, created_at, updated_at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (
            body.sessionId,
            vid,
            body.title.strip(),
            body.activity.strip(),
            body.proposedDate.strip(),
            body.proposedTime.strip(),
            body.location.strip(),
            body.notes.strip(),
            body.visitorMessage.strip(),
            "proposed",
            "",
            now,
            now,
        ),
    )
    rows = db.q("SELECT * FROM plans WHERE id = ?", (pid,))
    return _public(rows[0])


@router.get("")
def list_session_plans(request: Request, sessionId: str = Query(pattern=r"^[A-Za-z0-9_-]{8,64}$")) -> list[dict]:
    rate_limit(request, "api", settings.api_rate_per_min)
    rows = db.q("SELECT * FROM plans WHERE session_id = ? ORDER BY id DESC LIMIT 20", (sessionId,))
    return [_public(r) for r in rows]


@router.post("/{plan_id}/cancel")
def cancel_plan(plan_id: int, request: Request, sessionId: str = Query(pattern=r"^[A-Za-z0-9_-]{8,64}$")) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    n = db.x("UPDATE plans SET status = 'cancelled', updated_at = ? WHERE id = ? AND session_id = ?", (db.now(), plan_id, sessionId))
    if not n:
        raise HTTPException(status_code=404, detail="Plan not found.")
    rows = db.q("SELECT * FROM plans WHERE id = ?", (plan_id,))
    return _public(rows[0])


# ---------------------------------------------------------------- Owner-created invitations ("Plans & Surprises")
invitations_router = APIRouter(prefix="/api/invitations")


class InvitationResponseBody(BaseModel):
    sessionId: str = Field(pattern=r"^[A-Za-z0-9_-]{8,64}$")
    response: str = Field(pattern=r"^(accepted|declined|ignored)$")


@invitations_router.get("")
def list_active_invitations(request: Request, sessionId: str | None = Query(default=None, pattern=r"^[A-Za-z0-9_-]{8,64}$")) -> list[dict]:
    rate_limit(request, "api", settings.api_rate_per_min)
    rows = db.q("SELECT * FROM invitations WHERE active = 1 ORDER BY id DESC LIMIT 5")
    responded: dict[int, str] = {}
    if sessionId:
        for r in db.q("SELECT invitation_id, response FROM invitation_responses WHERE session_id = ?", (sessionId,)):
            responded[int(r["invitation_id"])] = r["response"]
    return [
        {
            "id": r["id"],
            "title": r["title"],
            "description": r["description"],
            "scheduledDate": r["scheduled_date"],
            "scheduledTime": r["scheduled_time"],
            "activityType": r["activity_type"],
            "destination": r["destination"],
            "message": r["message"],
            "myResponse": responded.get(int(r["id"])),
        }
        for r in rows
    ]


@invitations_router.post("/{inv_id}/respond")
def respond_invitation(inv_id: int, body: InvitationResponseBody, request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    if not db.q("SELECT 1 FROM invitations WHERE id = ? AND active = 1", (inv_id,)):
        raise HTTPException(status_code=404, detail="Invitation not found.")
    db.x(
        "INSERT INTO invitation_responses (invitation_id, session_id, response, at) VALUES (?,?,?,?) "
        "ON CONFLICT(invitation_id, session_id) DO UPDATE SET response = excluded.response, at = excluded.at",
        (inv_id, body.sessionId, body.response, db.now()),
    )
    return {"ok": True, "id": inv_id, "response": body.response}
