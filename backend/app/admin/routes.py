"""/api/me — owner sign-in, account security and dashboard data. Reachable only from allow-listed addresses
(see gate.py); every data endpoint also needs an owner session; every change needs a fresh password + authenticator code."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import ipaddress

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

from ..config import settings
from ..routes.privacy import reference as visitor_reference
from ..security import client_ip, rate_limit
from ..services import archives, rag
from .. import db, maintenance
from . import auth, stats
from .gate import breakglass_global, breakglass_per_ip, not_found, require_csrf, require_owner, request_ip

router = APIRouter(prefix="/api/me", dependencies=[Depends(require_csrf)])
Owner = Depends(require_owner)
Days = Query(30, ge=1, le=365)


def _ip(request: Request) -> str:
    return client_ip(request)


class StepUp(BaseModel):
    """Re-confirmation for any change: current password (+ a fresh authenticator code if one is set up)."""

    password: str = Field(min_length=1, max_length=256)
    code: str | None = Field(default=None, max_length=8)


def _step_up(request: Request, body: StepUp, action: str) -> None:
    rate_limit(request, "admin_login", 10)
    ok, why = auth.check_login(body.password, body.code, None)
    if not ok:
        auth.audit(_ip(request), action, {"reason": f"step_up_{why}"}, ok=False)
        if why == "locked" or auth.locked_until():
            raise HTTPException(status_code=429, detail="Too many failed attempts. The account is locked for now.")
        raise HTTPException(
            status_code=403,
            detail="Password or code didn't match. Use a fresh code from your authenticator." if auth.has_mfa() else "That password didn't match.",
        )


# ---------------------------------------------------------------- sign-in
@router.get("/status")
def status(request: Request) -> dict:
    rate_limit(request, "admin", 120)
    try:
        lu = auth.locked_until()
        o = auth.owner()
    except Exception:  # noqa: BLE001
        return {"initialised": False, "lockedUntil": None, "mfa": False, "ipGate": settings.admin_ip_gate, "databaseDown": True}
    return {
        "initialised": o is not None,
        "lockedUntil": lu.isoformat(timespec="seconds") if lu else None,
        "mfa": auth.has_mfa(o),  # False = the sign-in asks for the password only
        "ipGate": settings.admin_ip_gate,
    }


@router.get("/boot")
def boot(request: Request) -> dict:
    """Non-401 session + status check for /me boot so opening /me never logs a 401 in the browser console."""
    rate_limit(request, "admin", 120)
    try:
        s = auth.session_for(request.cookies.get(auth.SESSION_COOKIE))
        lu = auth.locked_until()
        o = auth.owner()
    except Exception:  # noqa: BLE001 — no password in the settings and the database is down: show the setup note
        return {"authenticated": False, "initialised": False, "lockedUntil": None, "mfa": False, "databaseDown": True}
    return {
        "authenticated": s is not None,
        "initialised": o is not None,
        "lockedUntil": lu.isoformat(timespec="seconds") if lu else None,
        "mfa": auth.has_mfa(o),
    }


class LoginBody(BaseModel):
    password: str = Field(min_length=1, max_length=256)
    code: str | None = Field(default=None, max_length=8)
    recoveryCode: str | None = Field(default=None, max_length=24)


@router.post("/login")
def login(body: LoginBody, request: Request, response: Response) -> dict:
    rate_limit(request, "admin_login", 10)
    ip = _ip(request)
    ok, why = auth.check_login(body.password, body.code, body.recoveryCode or None)
    if not ok:
        auth.audit(ip, "login", {"reason": why}, ok=False)
        if why == "not_initialised":
            raise HTTPException(status_code=409, detail="No /me password is set. Add SMILE_ADMIN_PASSWORD in the hosting settings (Vercel → Environment Variables) and redeploy.")
        lu = auth.locked_until()
        if lu:
            raise HTTPException(status_code=429, detail=f"Too many failed attempts. Try again after {lu.strftime('%H:%M')} UTC.")
        raise HTTPException(status_code=401, detail="That didn't work. Check your password and code." if auth.has_mfa() else "That password didn't work.")
    token = auth.create_session(ip, request.headers.get("user-agent", ""))
    auth.audit(ip, "login", {"method": why})
    response.set_cookie(
        auth.SESSION_COOKIE, token, max_age=auth.cookie_max_age(), httponly=True, samesite="strict", secure=settings.cookie_secure, path="/api/me"
    )
    return {"ok": True, "method": why, "recoveryCodesLeft": auth.recovery_codes_left()}


@router.post("/logout")
def logout(request: Request, response: Response) -> dict:
    s = auth.session_for(request.cookies.get(auth.SESSION_COOKIE))
    if s and not s.get("signed"):
        auth.revoke_session(s["id"])
        auth.audit(_ip(request), "logout")
    response.delete_cookie(auth.SESSION_COOKIE, path="/api/me", httponly=True, samesite="strict", secure=settings.cookie_secure)
    return {"ok": True}


@router.get("/session")
def session(request: Request, s: dict = Owner) -> dict:
    o = auth.owner() or {}
    return {
        "createdAt": s["created_at"],
        "expiresAt": s["expires_at"],
        "idleMinutes": auth.IDLE_MINUTES,
        "ip": _ip(request),
        "recoveryCodesLeft": auth.recovery_codes_left(),
        "passwordChangedAt": o.get("password_changed_at"),
    }


# ---------------------------------------------------------------- break-glass (reachable from any address; silent 404 on failure)
class BreakGlass(BaseModel):
    password: str = Field(min_length=1, max_length=256)
    code: str = Field(min_length=6, max_length=8)
    recoveryCode: str = Field(min_length=10, max_length=24)


@router.post("/recover-ip")
def recover_ip(body: BreakGlass, request: Request):
    ip = _ip(request)
    allowed, _ = request_ip(request)
    if auth.get_settings()["breakglass_enabled"] != "true" or not breakglass_per_ip.hit(ip) or not breakglass_global.hit("all"):
        return not_found()
    o = auth.owner()
    # Failures here don't count toward the sign-in lockout (or anyone could lock the owner out from the internet);
    # instead they're capped at 3 per address per hour and 20 per day overall, and need all three secrets.
    if not o or auth.locked_until() or not auth.verify_password(body.password, o["password_hash"]):
        auth.audit(ip, "breakglass", {"reason": "failed"}, ok=False)
        return not_found()
    secret = auth.decrypt_secret(o["totp_secret_enc"], body.password)
    counter = auth.totp_match(secret, body.code, o["totp_last_counter"])
    if counter is None or not auth.use_recovery_code(body.recoveryCode):
        auth.audit(ip, "breakglass", {"reason": "failed"}, ok=False)
        return not_found()
    db.x("UPDATE admin SET totp_last_counter = ? WHERE id = 1", (counter,))
    if not allowed:
        bits = 32 if ":" not in ip else 128
        auth.allow(f"{ip}/{bits}", "break-glass unlock", "breakglass", hours=72)
    auth.audit(ip, "breakglass", {"added": ip, "hours": 72})
    return {"ok": True, "ip": ip, "hours": 72, "recoveryCodesLeft": auth.recovery_codes_left()}


# ---------------------------------------------------------------- account security
@router.get("/sessions")
def sessions(s: dict = Owner) -> list[dict]:
    return [dict(x, current=x["id"] == s["id"]) for x in auth.active_sessions()]


@router.post("/sessions/{sid}/revoke")
def revoke(sid: int, request: Request, s: dict = Owner) -> dict:
    if not auth.revoke_session(sid):
        raise HTTPException(status_code=404, detail="No such active session.")
    auth.audit(_ip(request), "session_revoked", {"id": sid, "self": sid == s["id"]})
    return {"ok": True}


@router.post("/sessions/revoke-others")
def revoke_others(request: Request, s: dict = Owner) -> dict:
    n = auth.revoke_all_sessions(except_id=s["id"])
    auth.audit(_ip(request), "sessions_revoked_others", {"count": n})
    return {"ok": True, "revoked": n}


class PasswordChange(StepUp):
    newPassword: str = Field(min_length=1, max_length=256)


@router.post("/password")
def change_password(body: PasswordChange, request: Request, s: dict = Owner) -> dict:
    if auth.env_mode():
        raise HTTPException(status_code=409, detail="The password is set in the hosting settings (SMILE_ADMIN_PASSWORD). Change it there and redeploy.")
    problem = auth.password_problem(body.newPassword)
    if problem:
        raise HTTPException(status_code=422, detail=problem)
    _step_up(request, body, "password_changed")
    auth.change_password(body.password, body.newPassword)
    n = auth.revoke_all_sessions(except_id=s["id"])
    auth.audit(_ip(request), "password_changed", {"other_sessions_revoked": n})
    return {"ok": True, "otherSessionsRevoked": n}


@router.post("/recovery-codes")
def regenerate_codes(body: StepUp, request: Request, s: dict = Owner) -> dict:
    _step_up(request, body, "recovery_codes_regenerated")
    codes = auth.new_recovery_codes()
    auth.store_recovery_codes(codes)
    auth.audit(_ip(request), "recovery_codes_regenerated")
    return {"codes": codes}


class AllowAdd(StepUp):
    cidr: str = Field(min_length=2, max_length=64)
    label: str = Field(default="", max_length=60)
    hours: float | None = Field(default=None, gt=0, le=24 * 365)


@router.post("/allowlist")
def allowlist_add(body: AllowAdd, request: Request, s: dict = Owner) -> dict:
    try:
        net = auth.normalise_cidr(body.cidr)
    except ValueError:
        raise HTTPException(status_code=422, detail="That isn't a valid IP address or network (e.g. 203.0.113.7 or 203.0.113.0/24).")
    n = ipaddress.ip_network(net)
    if n.prefixlen < (16 if n.version == 4 else 48):
        raise HTTPException(status_code=422, detail="That network is too wide. Use a single address or a small range.")
    _step_up(request, body, "allowlist_added")
    eid = auth.allow(net, body.label, "dashboard", body.hours)
    auth.audit(_ip(request), "allowlist_added", {"id": eid, "cidr": net, "label": body.label, "hours": body.hours})
    return {"ok": True, "id": eid, "cidr": net}


@router.post("/allowlist/{eid}/remove")
def allowlist_remove(eid: int, body: StepUp, request: Request, s: dict = Owner) -> dict:
    ip = _ip(request)
    entries = auth.allowlist()
    target = next((e for e in entries if e["id"] == eid), None)
    if not target:
        raise HTTPException(status_code=404, detail="No such entry.")
    addr = ipaddress.ip_address(ip)
    still = any(addr in ipaddress.ip_network(e["cidr"]) for e in entries if e["id"] != eid)
    if not still:
        raise HTTPException(status_code=409, detail="Removing this would lock you out of /me from where you are now. Add your new address first.")
    _step_up(request, body, "allowlist_removed")
    auth.disallow(eid)
    auth.audit(ip, "allowlist_removed", {"id": eid, "cidr": target["cidr"]})
    return {"ok": True}


# ---------------------------------------------------------------- configuration
class ConfigUpdate(StepUp):
    settings: dict[str, str | int | bool]


_LIMITS = {
    "event_retention_days": (1, 3650),
    "request_log_days": (1, 365),
    "memory_retention_days": (0, 3650),
    "persona_playfulness": (1, 10),
    "persona_humor": (1, 10),
    "persona_telugish_mix": (1, 10),
    "persona_emotional_sensitivity": (1, 10),
}
_LENGTH_CHOICES = {"short", "balanced", "thoughtful"}


@router.put("/config")
def config_update(body: ConfigUpdate, request: Request, s: dict = Owner) -> dict:
    clean: dict[str, str] = {}
    for k, v in body.settings.items():
        if k in _LIMITS:
            lo, hi = _LIMITS[k]
            if isinstance(v, bool) or not str(v).isdigit() or not lo <= int(v) <= hi:
                raise HTTPException(status_code=422, detail=f"{k} must be a whole number from {lo} to {hi}.")
            clean[k] = str(int(v))
        elif k == "persona_response_length":
            val = str(v).strip().lower()
            if val not in _LENGTH_CHOICES:
                raise HTTPException(status_code=422, detail="persona_response_length must be short, balanced, or thoughtful.")
            clean[k] = val
        elif k == "breakglass_enabled":
            if not isinstance(v, bool):
                raise HTTPException(status_code=422, detail="breakglass_enabled must be true or false.")
            clean[k] = "true" if v else "false"
        else:
            raise HTTPException(status_code=422, detail=f"Unknown setting: {k}")
    _step_up(request, body, "config_changed")
    before = auth.get_settings()
    for k, v in clean.items():
        auth.set_setting(k, v)
    purged = maintenance.run_retention()
    auth.audit(_ip(request), "config_changed", {k: [before[k], v] for k, v in clean.items() if before[k] != v})
    return {"ok": True, "settings": auth.get_settings(), "purged": purged}


# ---------------------------------------------------------------- dashboard data (read-only)
@router.get("/overview")
def overview(days: int = Days, s: dict = Owner) -> dict:
    maintenance.maybe_run_retention()
    return stats.overview(days)


@router.get("/visitors")
def visitors(days: int = Days, s: dict = Owner) -> dict:
    return stats.visitors(days)


@router.get("/features")
def features(days: int = Days, s: dict = Owner) -> dict:
    return stats.features(days)


@router.get("/character")
def character(days: int = Days, s: dict = Owner) -> dict:
    return stats.character(days)


@router.get("/conversations")
def conversations(days: int = Days, s: dict = Owner) -> dict:
    return stats.conversations(days)


@router.get("/privacy")
def privacy(s: dict = Owner) -> dict:
    return stats.privacy()


@router.get("/system")
def system(s: dict = Owner) -> dict:
    return stats.system()


@router.get("/security")
def security(request: Request, s: dict = Owner) -> dict:
    return stats.security(s["id"], _ip(request))


@router.get("/config")
def config(s: dict = Owner) -> dict:
    return stats.config()


# ---------------------------------------------------------------- saved conversations (owner inbox)
def _is_consented_log(row) -> bool:
    return bool(row["consent_granted"]) and (row["v_history_consent"] == 1)


def _inbox_identity(row, consented: bool) -> tuple[str | None, str, str]:
    if not consented:
        sid = row["session_id"] or row["id"] or ""
        ref = f"TMP-{sid[:6].upper()}" if sid else "TMP-SESSION"
        return None, ref, "Temporary session"
    vid = row["visitor_id"]
    v_name = row["v_name"] or row["visitor_name"]
    ref = visitor_reference(vid) if vid else f"S-{(row['session_id'] or row['id'])[:6].upper()}"
    return v_name, ref, v_name or ref


def _is_unread(row, consented: bool) -> bool:
    if not consented:
        return False
    last_read = row["last_read_at"]
    return (not last_read) or (row["updated_at"] > last_read)


class ArchiveLogBody(BaseModel):
    archived: bool = True


@router.get("/conversation-logs")
def conversation_logs(
    s: dict = Owner,
    filter: str = Query("all", pattern="^(all|unread|recent|active|archived)$"),
    q: str = Query("", max_length=120),
    limit: int = Query(150, ge=1, le=300),
) -> list[dict]:
    rows = db.q(
        "SELECT l.id, l.session_id, l.visitor_id, l.visitor_name, l.title, l.provider, "
        "l.created_at, l.updated_at, l.consent_granted, l.turn_count, l.status, l.last_read_at, "
        "v.name AS v_name, v.history_consent AS v_history_consent "
        "FROM conversation_logs l "
        "LEFT JOIN visitors v ON v.id = l.visitor_id "
        "ORDER BY l.updated_at DESC LIMIT ?",
        (limit,),
    )
    consented_ids = [r["id"] for r in rows if _is_consented_log(r)]
    latest_by_log: dict[str, dict] = {}
    counts_by_log: dict[str, int] = {}
    if consented_ids:
        placeholders = ",".join("?" for _ in consented_ids)
        msg_rows = db.q(
            f"SELECT id, log_id, role, content, at FROM conversation_log_messages "
            f"WHERE log_id IN ({placeholders}) ORDER BY id DESC",
            tuple(consented_ids),
        )
        for m in msg_rows:
            lid = m["log_id"]
            counts_by_log[lid] = counts_by_log.get(lid, 0) + 1
            if lid not in latest_by_log:
                snippet = " ".join((m["content"] or "").split())
                if len(snippet) > 96:
                    snippet = snippet[:93] + "..."
                latest_by_log[lid] = {
                    "preview": snippet,
                    "role": m["role"],
                    "at": m["at"],
                }

    recent_cutoff = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat(timespec="seconds")
    search = q.strip().lower()
    items: list[dict] = []

    for r in rows:
        consented = _is_consented_log(r)
        visitor_name, visitor_ref, visitor_label = _inbox_identity(r, consented)
        log_status = r["status"] or "active"
        archived = log_status == "archived"
        unread = _is_unread(r, consented)

        if filter == "unread" and (not unread or archived):
            continue
        if filter == "recent" and (r["updated_at"] < recent_cutoff or archived):
            continue
        if filter == "active" and archived:
            continue
        if filter == "archived" and not archived:
            continue

        latest = latest_by_log.get(r["id"]) if consented else None
        msg_count = counts_by_log.get(r["id"], 0) if consented else 0
        title = r["title"] if consented else ""
        preview = latest["preview"] if latest else None

        if search:
            haystack = [visitor_label.lower(), visitor_ref.lower(), (r["provider"] or "").lower(), r["id"].lower()]
            if consented:
                haystack.extend([(visitor_name or "").lower(), title.lower(), (preview or "").lower()])
            if not any(search in part for part in haystack if part):
                continue

        items.append(
            {
                "id": r["id"],
                "sessionId": r["session_id"],
                "visitorName": visitor_name,
                "visitorRef": visitor_ref,
                "visitorLabel": visitor_label,
                "title": title,
                "provider": r["provider"],
                "createdAt": r["created_at"],
                "updatedAt": r["updated_at"],
                "messages": msg_count,
                "turnCount": int(r["turn_count"] or 0),
                "consentGranted": consented,
                "historyAvailable": consented,
                "lastMessagePreview": preview,
                "lastMessageRole": latest["role"] if latest else None,
                "lastMessageAt": latest["at"] if latest else None,
                "unread": unread,
                "status": log_status,
                "archived": archived,
                "lastReadAt": r["last_read_at"] if consented else None,
            }
        )
    return items


@router.get("/conversation-logs/{log_id}")
def conversation_log_detail(
    log_id: str,
    s: dict = Owner,
    limit: int = Query(50, ge=1, le=200),
    before_id: int | None = Query(None, alias="beforeId", ge=1),
    q: str = Query("", max_length=120),
    mark_read: bool = Query(True, alias="markRead"),
) -> dict:
    rows = db.q(
        "SELECT l.*, v.name AS v_name, v.history_consent AS v_history_consent "
        "FROM conversation_logs l "
        "LEFT JOIN visitors v ON v.id = l.visitor_id "
        "WHERE l.id = ?",
        (log_id,),
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    r = rows[0]
    consented = _is_consented_log(r)
    visitor_name, visitor_ref, visitor_label = _inbox_identity(r, consented)
    log_status = r["status"] or "active"
    archived = log_status == "archived"

    if not consented:
        return {
            "id": r["id"],
            "sessionId": r["session_id"],
            "visitorName": None,
            "visitorRef": visitor_ref,
            "visitorLabel": visitor_label,
            "title": "",
            "provider": r["provider"],
            "status": log_status,
            "archived": archived,
            "consentGranted": False,
            "historyAvailable": False,
            "unavailableReason": (
                "History unavailable: this visitor selected a temporary session or did not enable saved conversation history."
            ),
            "turnCount": int(r["turn_count"] or 0),
            "totalMessages": 0,
            "hasMore": False,
            "oldestId": None,
            "unread": False,
            "lastReadAt": None,
            "createdAt": r["created_at"],
            "updatedAt": r["updated_at"],
            "messages": [],
        }

    total_messages = int(db.q("SELECT COUNT(*) FROM conversation_log_messages WHERE log_id = ?", (log_id,))[0][0])
    where = ["log_id = ?"]
    params: list = [log_id]
    if before_id is not None:
        where.append("id < ?")
        params.append(before_id)
    search = q.strip()
    if search:
        where.append("LOWER(content) LIKE ?")
        params.append(f"%{search.lower()}%")
    params.append(limit + 1)

    msgs_desc = db.q(
        f"SELECT id, role, content, mode, emotion, animation, at FROM conversation_log_messages "
        f"WHERE {' AND '.join(where)} ORDER BY id DESC LIMIT ?",
        tuple(params),
    )
    has_more = len(msgs_desc) > limit
    msgs = list(reversed(msgs_desc[:limit]))
    oldest_id = msgs[0]["id"] if msgs else None

    last_read_at = r["last_read_at"]
    if mark_read and before_id is None and not search:
        now = db.now()
        last_read_at = now if now >= r["updated_at"] else r["updated_at"]
        db.x("UPDATE conversation_logs SET last_read_at = ? WHERE id = ?", (last_read_at, log_id))
        unread = False
    else:
        unread = _is_unread(r, consented)

    return {
        "id": r["id"],
        "sessionId": r["session_id"],
        "visitorName": visitor_name,
        "visitorRef": visitor_ref,
        "visitorLabel": visitor_label,
        "title": r["title"],
        "provider": r["provider"],
        "status": log_status,
        "archived": archived,
        "consentGranted": True,
        "historyAvailable": True,
        "unavailableReason": None,
        "turnCount": int(r["turn_count"] or 0),
        "totalMessages": total_messages,
        "hasMore": has_more,
        "oldestId": oldest_id,
        "unread": unread,
        "lastReadAt": last_read_at,
        "createdAt": r["created_at"],
        "updatedAt": r["updated_at"],
        "messages": [
            {
                "id": m["id"],
                "role": m["role"],
                "content": m["content"],
                "mode": m["mode"],
                "emotion": m["emotion"],
                "animation": m["animation"],
                "at": m["at"],
            }
            for m in msgs
        ],
    }


@router.post("/conversation-logs/{log_id}/archive")
def archive_conversation_log(log_id: str, body: ArchiveLogBody, request: Request, s: dict = Owner) -> dict:
    new_status = "archived" if body.archived else "active"
    if not db.x("UPDATE conversation_logs SET status = ? WHERE id = ?", (new_status, log_id)):
        raise HTTPException(status_code=404, detail="Conversation not found.")
    auth.audit(_ip(request), "conversation_log_archived" if body.archived else "conversation_log_unarchived", {"id": log_id})
    return {"id": log_id, "status": new_status, "archived": body.archived}


@router.post("/conversation-logs/{log_id}/read")
def mark_conversation_read(log_id: str, s: dict = Owner) -> dict:
    rows = db.q(
        "SELECT l.id, l.updated_at, l.consent_granted, v.history_consent AS v_history_consent "
        "FROM conversation_logs l LEFT JOIN visitors v ON v.id = l.visitor_id WHERE l.id = ?",
        (log_id,),
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    r = rows[0]
    if not _is_consented_log(r):
        return {"id": log_id, "lastReadAt": None, "unread": False}
    now = db.now()
    last_read_at = now if now >= r["updated_at"] else r["updated_at"]
    db.x("UPDATE conversation_logs SET last_read_at = ? WHERE id = ?", (last_read_at, log_id))
    return {"id": log_id, "lastReadAt": last_read_at, "unread": False}


@router.delete("/conversation-logs/{log_id}", status_code=204)
def delete_conversation_log(log_id: str, request: Request, s: dict = Owner) -> Response:
    if not db.x("DELETE FROM conversation_logs WHERE id = ?", (log_id,)):
        raise HTTPException(status_code=404, detail="Conversation not found.")
    auth.audit(_ip(request), "conversation_log_deleted", {"id": log_id})
    return Response(status_code=204)


# ---------------------------------------------------------------- plans ("Notify Mave")
@router.get("/plans")
def admin_plans(s: dict = Owner) -> list[dict]:
    rows = db.q("SELECT * FROM plans ORDER BY id DESC LIMIT 100")
    return [
        {
            "id": r["id"],
            "sessionId": r["session_id"],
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
        for r in rows
    ]


class PlanUpdate(BaseModel):
    status: str = Field(pattern=r"^(proposed|accepted|declined|rescheduled|discussed|completed|cancelled)$")
    ownerNote: str = Field(default="", max_length=300)


@router.put("/plans/{plan_id}")
def admin_update_plan(plan_id: int, body: PlanUpdate, request: Request, s: dict = Owner) -> dict:
    n = db.x(
        "UPDATE plans SET status = ?, owner_note = ?, updated_at = ? WHERE id = ?",
        (body.status, body.ownerNote.strip(), db.now(), plan_id),
    )
    if not n:
        raise HTTPException(status_code=404, detail="Plan not found.")
    auth.audit(_ip(request), "plan_updated", {"id": plan_id, "status": body.status})
    r = db.q("SELECT * FROM plans WHERE id = ?", (plan_id,))[0]
    return {"ok": True, "id": r["id"], "status": r["status"], "ownerNote": r["owner_note"]}


# ---------------------------------------------------------------- owner-created invitations ("Plans & Surprises")
@router.get("/invitations")
def admin_invitations(s: dict = Owner) -> list[dict]:
    rows = db.q("SELECT * FROM invitations ORDER BY id DESC LIMIT 50")
    out = []
    for r in rows:
        counts = {x["response"]: int(x["n"]) for x in db.q("SELECT response, COUNT(*) AS n FROM invitation_responses WHERE invitation_id = ? GROUP BY response", (r["id"],))}
        out.append(
            {
                "id": r["id"],
                "title": r["title"],
                "description": r["description"],
                "scheduledDate": r["scheduled_date"],
                "scheduledTime": r["scheduled_time"],
                "activityType": r["activity_type"],
                "destination": r["destination"],
                "message": r["message"],
                "active": bool(r["active"]),
                "responses": counts,
                "createdAt": r["created_at"],
            }
        )
    return out


class InvitationBody(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=400)
    scheduledDate: str = Field(default="", max_length=40)
    scheduledTime: str = Field(default="", max_length=40)
    activityType: str = Field(default="surprise", max_length=40)
    destination: str = Field(default="/surprises", max_length=120)
    message: str = Field(default="", max_length=300)
    active: bool = True


@router.post("/invitations", status_code=201)
def admin_create_invitation(body: InvitationBody, request: Request, s: dict = Owner) -> dict:
    now = db.now()
    iid = db.x(
        "INSERT INTO invitations (title, description, scheduled_date, scheduled_time, activity_type, destination, message, active, created_at, updated_at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?)",
        (
            body.title.strip(),
            body.description.strip(),
            body.scheduledDate.strip(),
            body.scheduledTime.strip(),
            body.activityType.strip() or "surprise",
            body.destination.strip() or "/surprises",
            body.message.strip(),
            int(body.active),
            now,
            now,
        ),
    )
    auth.audit(_ip(request), "invitation_created", {"id": iid, "title": body.title})
    return {"ok": True, "id": iid}


@router.put("/invitations/{inv_id}/toggle")
def admin_toggle_invitation(inv_id: int, request: Request, s: dict = Owner) -> dict:
    rows = db.q("SELECT active FROM invitations WHERE id = ?", (inv_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Invitation not found.")
    nxt = 0 if rows[0]["active"] else 1
    db.x("UPDATE invitations SET active = ?, updated_at = ? WHERE id = ?", (nxt, db.now(), inv_id))
    auth.audit(_ip(request), "invitation_toggled", {"id": inv_id, "active": bool(nxt)})
    return {"ok": True, "active": bool(nxt)}


@router.delete("/invitations/{inv_id}", status_code=204)
def admin_delete_invitation(inv_id: int, request: Request, s: dict = Owner) -> Response:
    if not db.x("DELETE FROM invitations WHERE id = ?", (inv_id,)):
        raise HTTPException(status_code=404, detail="Invitation not found.")
    auth.audit(_ip(request), "invitation_deleted", {"id": inv_id})
    return Response(status_code=204)


# ---------------------------------------------------------------- RAG knowledge base & authorized archives
@router.get("/knowledge")
def admin_knowledge(s: dict = Owner) -> dict:
    return {"status": rag.status(), "docs": rag.list_docs(), "archives": archives.list_archives()}


class KnowledgeDocBody(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    category: str = Field(default="general", pattern=r"^[a-z_]{1,30}$")
    tags: str = Field(default="", max_length=200)
    content: str = Field(min_length=1, max_length=12000)
    namespace: str = Field(default="public_character_knowledge", pattern=r"^(public_character_knowledge|private_owner_notes)$")
    confidence: str = Field(default="USER_CONFIRMED", pattern=r"^(USER_CONFIRMED|USER_PREFERENCE|PROJECT_CONTEXT|VISITOR_SHARED|UNVERIFIED|NOT_AVAILABLE)$")
    ownerOrSubject: str = Field(default="mave", max_length=80)
    expiresAt: str | None = Field(default=None, max_length=64)


@router.post("/knowledge", status_code=201)
def admin_add_knowledge(body: KnowledgeDocBody, request: Request, s: dict = Owner) -> dict:
    is_private = body.namespace == "private_owner_notes"
    did = rag.add_doc(
        title=body.title,
        category=body.category,
        tags=body.tags,
        content=body.content,
        permission_level="admin" if is_private else "public",
        namespace=body.namespace,
        confidence=body.confidence,
        owner_or_subject=body.ownerOrSubject,
        consent_scope="owner" if is_private else "public",
        sensitivity="private" if is_private else "public",
        expires_at=body.expiresAt,
    )
    auth.audit(_ip(request), "knowledge_added", {"id": did, "title": body.title, "namespace": body.namespace})
    return {"ok": True, "id": did, "status": rag.status()}


@router.delete("/knowledge/{doc_id}", status_code=204)
def admin_delete_knowledge(doc_id: int, request: Request, s: dict = Owner) -> Response:
    if not rag.delete_doc(doc_id):
        raise HTTPException(status_code=404, detail="Document not found.")
    auth.audit(_ip(request), "knowledge_deleted", {"id": doc_id})
    return Response(status_code=204)


@router.post("/knowledge/reindex")
def admin_reindex_knowledge(request: Request, s: dict = Owner) -> dict:
    n = rag.reindex()
    auth.audit(_ip(request), "knowledge_reindexed", {"chunks": n})
    return {"ok": True, "indexedChunks": n, "status": rag.status()}


class ArchiveImportBody(BaseModel):
    subjectKey: str = Field(default="anitha", pattern=r"^[a-z0-9_-]{2,40}$")
    sourceLabel: str = Field(min_length=2, max_length=160)
    sourceType: str = Field(default="curated_summary", pattern=r"^(curated_summary|conversation_export|transcript)$")
    dateRange: str = Field(default="", max_length=80)
    permissionConfirmed: bool = False
    curatedSummary: str = Field(min_length=10, max_length=4000)
    visitorNotice: str = Field(default="", max_length=400)
    expiresAt: str | None = Field(default=None, max_length=64)


@router.get("/archives")
def admin_list_archives(s: dict = Owner) -> list[dict]:
    return archives.list_archives()


@router.post("/archives", status_code=201)
def admin_create_archive(body: ArchiveImportBody, request: Request, s: dict = Owner) -> dict:
    if not body.permissionConfirmed:
        raise HTTPException(
            status_code=422,
            detail="Participant permission confirmation is required before storing an authorized archive summary.",
        )
    aid, plain_token = archives.create_archive(
        subject_key=body.subjectKey,
        source_label=body.sourceLabel,
        source_type=body.sourceType,
        date_range=body.dateRange,
        permission_confirmed=True,
        curated_summary=body.curatedSummary,
        visitor_notice=body.visitorNotice,
        expires_at=body.expiresAt,
    )
    auth.audit(_ip(request), "archive_created", {"id": aid, "subject": body.subjectKey, "source": body.sourceLabel})
    return {
        "ok": True,
        "id": aid,
        "accessToken": plain_token,
        "sharePath": f"/mave/chat?archive_key={plain_token}",
    }


@router.post("/archives/{archive_id}/revoke")
def admin_revoke_archive(archive_id: int, request: Request, s: dict = Owner) -> dict:
    if not archives.revoke_archive(archive_id):
        raise HTTPException(status_code=404, detail="Archive not found.")
    auth.audit(_ip(request), "archive_revoked", {"id": archive_id})
    return {"ok": True, "id": archive_id, "revoked": True}


@router.delete("/archives/{archive_id}", status_code=204)
def admin_delete_archive(archive_id: int, request: Request, s: dict = Owner) -> Response:
    if not archives.delete_archive(archive_id):
        raise HTTPException(status_code=404, detail="Archive not found.")
    auth.audit(_ip(request), "archive_deleted", {"id": archive_id})
    return Response(status_code=204)
