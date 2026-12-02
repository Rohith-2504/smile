"""Retention and request metrics. Runs at startup, after the owner changes retention settings, and lazily once a day."""
from __future__ import annotations

import threading
import time
from datetime import datetime, timedelta, timezone

from . import db
from .admin import auth

_last_run = 0.0
_lock = threading.Lock()
_writes = 0


def _cutoff(days: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat(timespec="seconds")


def run_retention() -> dict[str, int]:
    global _last_run
    s = auth.get_settings()
    ev_days = max(1, int(s["event_retention_days"]))
    out = {
        "events": db.x("DELETE FROM events WHERE at < ?", (_cutoff(ev_days),)),
        "chat_stats": db.x("DELETE FROM chat_stats WHERE at < ?", (_cutoff(ev_days),)),
        "request_log": db.x("DELETE FROM request_log WHERE at < ?", (_cutoff(max(1, int(s["request_log_days"]))),)),
        "admin_audit": db.x("DELETE FROM admin_audit WHERE at < ?", (_cutoff(365),)),
        "admin_sessions": db.x("DELETE FROM admin_sessions WHERE (revoked_at IS NOT NULL OR expires_at < ?) AND created_at < ?", (db.now(), _cutoff(30))),
        "allowlist_expired": db.x("DELETE FROM admin_allowlist WHERE expires_at IS NOT NULL AND expires_at < ?", (db.now(),)),
        "memories": 0,
    }
    mem_days = int(s["memory_retention_days"])
    if mem_days > 0:
        out["memories"] = db.x("DELETE FROM memories WHERE updated_at < ?", (_cutoff(mem_days),))
    _last_run = time.monotonic()
    return out


def maybe_run_retention() -> None:
    with _lock:
        due = time.monotonic() - _last_run > 86400
    if due:
        run_retention()


def log_request(method: str, route: str, status: int, ms: int) -> None:
    """No IP, no query string, no body: just the route template, status and duration."""
    global _writes
    try:
        db.x("INSERT INTO request_log (at, method, route, status, ms) VALUES (?,?,?,?,?)", (db.now(), method[:8], route[:80], status, ms))
        _writes += 1
        if _writes % 500 == 0:
            maybe_run_retention()
    except Exception:  # noqa: BLE001 — metrics must never break a request
        pass
