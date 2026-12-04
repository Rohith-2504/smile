"""Client identity for rate limiting, the anonymous visitor cookie, and a simple in-memory rate limiter."""
from __future__ import annotations

import ipaddress
import secrets
import threading
import time

from fastapi import HTTPException, Request, Response

from .config import settings
from . import db

VISITOR_COOKIE = "smile_vid"


def client_ip(request: Request) -> str:
    """The real client address. X-Forwarded-For is honoured ONLY when the direct peer is a configured trusted
    proxy — otherwise any visitor could spoof it."""
    if settings.client_ip_header:
        # a platform-managed header (e.g. Vercel's), overwritten by the platform on every request
        first = request.headers.get(settings.client_ip_header, "").split(",")[0].strip()
        try:
            return str(ipaddress.ip_address(first))
        except ValueError:
            pass  # missing or malformed: fall back to the direct peer below
    peer = request.client.host if request.client else "unknown"
    nets = settings.proxy_networks()
    if not nets:
        return peer
    try:
        peer_ip = ipaddress.ip_address(peer)
    except ValueError:
        return peer
    if not any(peer_ip in n for n in nets):
        return peer
    fwd = request.headers.get("x-forwarded-for", "")
    # walk from the right: the first hop that is not one of our proxies is the client
    for hop in reversed([h.strip() for h in fwd.split(",") if h.strip()]):
        try:
            ip = ipaddress.ip_address(hop)
        except ValueError:
            break
        if not any(ip in n for n in nets):
            return hop
    return peer


class RateLimiter:
    """Token bucket per key. In-memory (single process); put a shared store behind it when scaling out."""

    def __init__(self) -> None:
        self._b: dict[str, tuple[float, float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str, per_min: int) -> bool:
        rate = per_min / 60.0
        t = time.monotonic()
        with self._lock:
            tokens, last = self._b.get(key, (float(per_min), t))
            tokens = min(float(per_min), tokens + (t - last) * rate)
            ok = tokens >= 1.0
            self._b[key] = (tokens - 1.0 if ok else tokens, t)
            if len(self._b) > 50_000:  # bound memory
                self._b.clear()
            return ok


limiter = RateLimiter()


def rate_limit(request: Request, bucket: str, per_min: int) -> None:
    if not limiter.allow(f"{bucket}:{client_ip(request)}", per_min):
        raise HTTPException(status_code=429, detail="Too many requests — please wait a moment and try again.")


def public_cache(response: Response, seconds: int = 30) -> None:
    """Let Vercel's edge (near the visitor) serve this same-for-everyone answer for a short while, refreshing it in
    the background — so most visitors get it in a few milliseconds instead of waiting on the function and database."""
    response.headers["Cache-Control"] = f"public, max-age=0, s-maxage={seconds}, stale-while-revalidate=86400"


def visitor_id(request: Request) -> str | None:
    vid = request.cookies.get(VISITOR_COOKIE)
    if not vid or len(vid) > 64:
        return None
    rows = db.q("SELECT id FROM visitors WHERE id = ?", (vid,))
    return vid if rows else None


def ensure_visitor(request: Request, response: Response) -> str:
    """Create the anonymous visitor record + cookie (only called when the visitor opts into something)."""
    vid = visitor_id(request)
    if vid:
        return vid
    vid = secrets.token_urlsafe(24)
    db.x("INSERT INTO visitors (id, created_at) VALUES (?, ?)", (vid, db.now()))
    response.set_cookie(
        VISITOR_COOKIE, vid, max_age=60 * 60 * 24 * 365, httponly=True, samesite="lax", secure=settings.cookie_secure, path="/"
    )
    return vid
