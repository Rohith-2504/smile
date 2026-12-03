"""The /me perimeter.

1. IP gate (middleware): every /api/me/* and /me/* request from an address that is not on the allowlist gets the same
   404 an unknown URL gets, so the dashboard's existence isn't revealed. The client address comes from
   security.client_ip(), which honours X-Forwarded-For only from configured trusted proxies.
2. Owner session (dependency): a valid, unexpired, unrevoked server-side session cookie.
3. CSRF (dependency): state-changing requests must carry `X-Smile-Admin: 1` (a custom header forces a CORS preflight that
   no other origin passes), must not be cross-site, and any Origin must be one of SMILE_ADMIN_ORIGINS.
"""
from __future__ import annotations

import ipaddress
import threading
import time

from fastapi import HTTPException, Request
from starlette.responses import JSONResponse

from ..config import settings
from ..security import client_ip
from . import auth

BREAKGLASS_PATH = "/api/me/recover-ip"


def is_admin_path(path: str) -> bool:
    return path in ("/me", "/api/me") or path.startswith("/me/") or path.startswith("/api/me/")


def not_found() -> JSONResponse:
    return JSONResponse({"detail": "Not Found"}, status_code=404)  # identical to an unknown route


def request_ip(request: Request) -> tuple[bool, str]:
    """(allowed, client address)."""
    ip = client_ip(request)
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False, ip
    # If the resolved address is one of our own proxies, the request carried no usable forwarding chain: refuse,
    # otherwise allow-listing the proxy host would open /me to everyone behind it.
    if any(addr in n for n in settings.proxy_networks()):
        return False, ip
    return auth.ip_allowed(ip), ip


_denials: dict[str, float] = {}
_denials_lock = threading.Lock()


def _audit_denial(ip: str, path: str) -> None:
    """At most one audit row per address per hour, so probing can't flood the log."""
    now = time.monotonic()
    with _denials_lock:
        last = _denials.get(ip)
        if last is not None and now - last < 3600:
            return
        if len(_denials) > 10_000:
            _denials.clear()
        _denials[ip] = now
    auth.audit(ip, "gate_denied", {"path": path[:60]}, ok=False)


async def gate_middleware(request: Request, call_next):
    path = request.scope["path"]
    if not is_admin_path(path):
        return await call_next(request)
    if settings.admin_ip_gate and not (path == BREAKGLASS_PATH and request.method == "POST"):
        ok, ip = request_ip(request)
        if not ok:
            _audit_denial(ip, path)
            return not_found()
    response = await call_next(request)
    fresh = getattr(request.state, "refresh_admin_session", None)
    if fresh:
        response.set_cookie(auth.SESSION_COOKIE, fresh, max_age=auth.ABSOLUTE_HOURS * 3600, httponly=True, samesite="strict",
                            secure=settings.cookie_secure, path="/api/me")
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    if path.startswith("/me"):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self'; "
            "frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
        )
    return response


def require_csrf(request: Request) -> None:
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    if request.headers.get("x-smile-admin") != "1":
        raise HTTPException(status_code=403, detail="Missing admin request header.")
    if request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(status_code=403, detail="Cross-site request refused.")
    origin = request.headers.get("origin")
    if origin and origin not in settings.admin_origins:
        raise HTTPException(status_code=403, detail="Origin not allowed.")


def require_owner(request: Request) -> dict:
    s = auth.session_for(request.cookies.get(auth.SESSION_COOKIE))
    if not s:
        raise HTTPException(status_code=401, detail="Please sign in.")
    if s.get("refresh"):
        request.state.refresh_admin_session = s["refresh"]
    return s


class SlidingWindow:
    """Counts attempts per key inside a window (used for the break-glass endpoint: per address and globally)."""

    def __init__(self, limit: int, seconds: int) -> None:
        self.limit, self.seconds = limit, seconds
        self._hits: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def hit(self, key: str) -> bool:
        now = time.monotonic()
        with self._lock:
            hits = [t for t in self._hits.get(key, []) if now - t < self.seconds]
            ok = len(hits) < self.limit
            if ok:
                hits.append(now)
            self._hits[key] = hits
            if len(self._hits) > 10_000:
                self._hits = {key: hits}
            return ok

    def clear(self) -> None:
        with self._lock:
            self._hits.clear()


breakglass_per_ip = SlidingWindow(3, 3600)
breakglass_global = SlidingWindow(20, 86400)
