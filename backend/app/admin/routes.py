"""/api/me — owner sign-in, account security and dashboard data. Reachable only from allow-listed addresses
(see gate.py); every data endpoint also needs an owner session; every change needs a fresh password + authenticator code."""
from __future__ import annotations

import ipaddress

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

from ..config import settings
from ..security import client_ip, rate_limit
from .. import db, maintenance
from . import auth, stats
from .gate import breakglass_global, breakglass_per_ip, not_found, require_csrf, require_owner, request_ip

router = APIRouter(prefix="/api/me", dependencies=[Depends(require_csrf)])
Owner = Depends(require_owner)
Days = Query(30, ge=1, le=365)


def _ip(request: Request) -> str:
    return client_ip(request)


class StepUp(BaseModel):
    """Re-confirmation for any change: current password + a fresh authenticator code."""

    password: str = Field(min_length=1, max_length=256)
    code: str = Field(min_length=6, max_length=8)


def _step_up(request: Request, body: StepUp, action: str) -> None:
    rate_limit(request, "admin_login", 10)
    ok, why = auth.check_login(body.password, body.code, None)
    if not ok:
        auth.audit(_ip(request), action, {"reason": f"step_up_{why}"}, ok=False)
        if why == "locked" or auth.locked_until():
            raise HTTPException(status_code=429, detail="Too many failed attempts. The account is locked for now.")
        raise HTTPException(status_code=403, detail="Password or code didn't match. Use a fresh code from your authenticator.")


# ---------------------------------------------------------------- sign-in
@router.get("/status")
def status(request: Request) -> dict:
    rate_limit(request, "admin", 120)
    lu = auth.locked_until()
    return {"initialised": auth.owner() is not None, "lockedUntil": lu.isoformat(timespec="seconds") if lu else None}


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
            raise HTTPException(status_code=409, detail="No owner account yet. Run the setup command on the server (OWNER_ACCESS.md).")
        lu = auth.locked_until()
        if lu:
            raise HTTPException(status_code=429, detail=f"Too many failed attempts. Try again after {lu.strftime('%H:%M')} UTC.")
        raise HTTPException(status_code=401, detail="That didn't work. Check your password and code.")
    token = auth.create_session(ip, request.headers.get("user-agent", ""))
    auth.audit(ip, "login", {"method": why})
    response.set_cookie(
        auth.SESSION_COOKIE, token, max_age=auth.ABSOLUTE_HOURS * 3600, httponly=True, samesite="strict", secure=settings.cookie_secure, path="/api/me"
    )
    return {"ok": True, "method": why, "recoveryCodesLeft": auth.recovery_codes_left()}


@router.post("/logout")
def logout(request: Request, response: Response) -> dict:
    s = auth.session_for(request.cookies.get(auth.SESSION_COOKIE))
    if s:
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


_LIMITS = {"event_retention_days": (1, 3650), "request_log_days": (1, 365), "memory_retention_days": (0, 3650)}


@router.put("/config")
def config_update(body: ConfigUpdate, request: Request, s: dict = Owner) -> dict:
    clean: dict[str, str] = {}
    for k, v in body.settings.items():
        if k in _LIMITS:
            lo, hi = _LIMITS[k]
            if isinstance(v, bool) or not str(v).isdigit() or not lo <= int(v) <= hi:
                raise HTTPException(status_code=422, detail=f"{k} must be a whole number from {lo} to {hi}.")
            clean[k] = str(int(v))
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
