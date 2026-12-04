"""Aggregates for the owner dashboard. Everything here is counts, rates, durations and allow-listed labels —
never message text, memory contents, IP addresses of visitors or anything that identifies a person."""
from __future__ import annotations

import platform
import sys
import time
from datetime import date, datetime, timedelta, timezone

from .. import db, maintenance
from ..config import settings
from ..services import ai, rag
from . import auth

STARTED = time.time()


# ---------------------------------------------------------------- helpers
def _since(days: float, offset_days: float = 0) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days + offset_days)).isoformat(timespec="seconds")


def _one(sql: str, params: tuple = ()) -> int:
    r = db.q(sql, params)
    v = r[0][0] if r else 0
    return int(v or 0)


def _pairs(sql: str, params: tuple = (), limit: int | None = None) -> list[dict]:
    rows = [{"label": str(r[0]) if r[0] is not None else "(none)", "n": int(r[1])} for r in db.q(sql, params)]
    return rows[:limit] if limit else rows


def _pct(values: list[float], p: float) -> float | None:
    if not values:
        return None
    v = sorted(values)
    k = (len(v) - 1) * p
    lo, hi = int(k), min(int(k) + 1, len(v) - 1)
    return round(v[lo] + (v[hi] - v[lo]) * (k - lo), 1)


def _days(days: int) -> list[str]:
    today = datetime.now(timezone.utc).date()
    return [(today - timedelta(days=i)).isoformat() for i in range(days - 1, -1, -1)]


def _series(sql: str, params: tuple, days: int) -> list[dict]:
    got = {r[0]: int(r[1]) for r in db.q(sql, params)}
    return [{"day": d, "n": got.get(d, 0)} for d in _days(days)]


def _prop(name: str, key: str, since: str, limit: int | None = None) -> list[dict]:
    return _pairs(
        f"SELECT {db.jtext('props', key)} AS v, COUNT(*) AS n FROM events WHERE name = ? AND at >= ? GROUP BY v ORDER BY n DESC",
        (name, since),
        limit,
    )


def _count(name: str, since: str, until: str | None = None) -> int:
    if until:
        return _one("SELECT COUNT(*) FROM events WHERE name = ? AND at >= ? AND at < ?", (name, since, until))
    return _one("SELECT COUNT(*) FROM events WHERE name = ? AND at >= ?", (name, since))


def _sessions(since: str, until: str | None = None) -> int:
    if until:
        return _one("SELECT COUNT(DISTINCT session_id) FROM events WHERE at >= ? AND at < ?", (since, until))
    return _one("SELECT COUNT(DISTINCT session_id) FROM events WHERE at >= ?", (since,))


# ---------------------------------------------------------------- sections
def overview(days: int) -> dict:
    maintenance.flush_requests()
    s, prev = _since(days), _since(days, days)
    chats = db.q("SELECT COUNT(*), COALESCE(SUM(ok), 0) FROM chat_stats WHERE at >= ?", (s,))[0]
    chats_prev = _one("SELECT COUNT(*) FROM chat_stats WHERE at >= ? AND at < ?", (prev, s))
    errors = (
        _one("SELECT COUNT(*) FROM events WHERE name IN ('render_error', 'client_error') AND at >= ?", (s,))
        + _one("SELECT COUNT(*) FROM request_log WHERE status >= 500 AND at >= ?", (s,))
        + (int(chats[0]) - int(chats[1]))
    )
    health = system_health()
    return {
        "days": days,
        "kpis": {
            "sessions": {"value": _sessions(s), "prev": _sessions(prev, s)},
            "messages": {"value": _count("message_sent", s), "prev": _count("message_sent", prev, s)},
            "aiReplies": {"value": int(chats[0]), "prev": chats_prev},
            "songs": {"value": _count("song_played", s), "prev": _count("song_played", prev, s)},
            "errors": {"value": errors},
            "consentedVisitors": {"value": _one("SELECT COUNT(*) FROM visitors WHERE analytics_consent = 1 OR memory_consent = 1")},
        },
        "daily": {
            "sessions": _series("SELECT substr(at, 1, 10) AS d, COUNT(DISTINCT session_id) FROM events WHERE at >= ? GROUP BY d", (s,), days),
            "messages": _series("SELECT substr(at, 1, 10) AS d, COUNT(*) FROM events WHERE name = 'message_sent' AND at >= ? GROUP BY d", (s,), days),
        },
        "topFeatures": _pairs(
            "SELECT name, COUNT(*) AS n FROM events WHERE at >= ? AND name NOT IN ('page_view', 'welcome_viewed', 'asset_load', 'prompt_shown') GROUP BY name ORDER BY n DESC",
            (s,),
            8,
        ),
        "health": health,
    }


def visitors(days: int) -> dict:
    s = _since(days)
    per_session = db.q(
        "SELECT session_id, COUNT(*) AS n, MIN(at) AS a, MAX(at) AS b FROM events WHERE at >= ? GROUP BY session_id", (s,)
    )
    durations, depths, bounces = [], [], 0
    for r in per_session:
        d = (datetime.fromisoformat(r["b"]) - datetime.fromisoformat(r["a"])).total_seconds()
        durations.append(d)
        depths.append(r["n"])
        bounces += r["n"] <= 1
    n = len(per_session)
    funnel_steps = [
        ("Saw welcome", ("welcome_viewed",)),
        ("Entered", ("enter_clicked", "intro_skipped", "home_opened")),
        ("Opened chat", ("chat_opened",)),
        ("Sent a message", ("message_sent",)),
    ]
    funnel = []
    for label, names in funnel_steps:
        ph = ",".join("?" * len(names))
        funnel.append({"label": label, "n": _one(f"SELECT COUNT(DISTINCT session_id) FROM events WHERE name IN ({ph}) AND at >= ?", (*names, s))})
    returning = _one(
        "SELECT COUNT(*) FROM (SELECT visitor_id FROM events WHERE visitor_id IS NOT NULL AND at >= ? GROUP BY visitor_id HAVING COUNT(DISTINCT substr(at, 1, 10)) > 1) AS returning_visitors",
        (s,),
    )
    return {
        "days": days,
        "sessions": n,
        "dailySessions": _series("SELECT substr(at, 1, 10) AS d, COUNT(DISTINCT session_id) FROM events WHERE at >= ? GROUP BY d", (s,), days),
        "consentedVisitors": _one("SELECT COUNT(DISTINCT visitor_id) FROM events WHERE visitor_id IS NOT NULL AND at >= ?", (s,)),
        "returningVisitors": returning,
        "devices": _pairs("SELECT device, COUNT(DISTINCT session_id) AS n FROM events WHERE at >= ? GROUP BY device ORDER BY n DESC", (s,)),
        "browsers": _pairs("SELECT browser, COUNT(DISTINCT session_id) AS n FROM events WHERE at >= ? GROUP BY browser ORDER BY n DESC", (s,)),
        "sections": _prop("page_view", "section", s),
        "session": {
            "medianSeconds": _pct(durations, 0.5),
            "p90Seconds": _pct(durations, 0.9),
            "avgEvents": round(sum(depths) / n, 1) if n else None,
            "bounceRate": round(bounces / n, 3) if n else None,
        },
        "funnel": funnel,
    }


def features(days: int) -> dict:
    s = _since(days)
    return {
        "days": days,
        "events": _pairs("SELECT name, COUNT(*) AS n FROM events WHERE at >= ? GROUP BY name ORDER BY n DESC", (s,)),
        "activities": _prop("activity_selected", "activity", s),
        "moods": _prop("mood_selected", "mood", s),
        "quizResults": _prop("quiz_completed", "result", s),
        "quiz": {"started": _count("quiz_started", s), "completed": _count("quiz_completed", s)},
        "challenges": _prop("challenge_done", "challenge", s),
        "surprises": _prop("surprise_activated", "kind", s),
        "reminders": _prop("reminder_set", "minutes", s),
        "promptsShown": _count("prompt_shown", s),
        "voiceInput": _count("voice_input_used", s),
        "memoryToggles": _prop("memory_toggled", "on", s),
    }


def character(days: int) -> dict:
    s = _since(days)
    loads = db.q(f"SELECT {db.jnum('props', 'ms')} AS ms, {db.jnum('props', 'ok')} AS ok FROM events WHERE name = 'asset_load' AND at >= ?", (s,))
    ok_ms = [float(r["ms"]) for r in loads if r["ok"] in (1, True, "true") and r["ms"] is not None]
    failed = sum(1 for r in loads if r["ok"] in (0, False, "false"))
    return {
        "days": days,
        "animations": _prop("animation_triggered", "clip", s, 20),
        "expressions": _prop("expression_triggered", "expression", s, 20),
        "outfits": _prop("outfit_selected", "outfit", s),
        "accessories": _pairs(
            f"SELECT {db.jtext('props', 'accessory')} AS v, COUNT(*) AS n FROM events WHERE name = 'accessory_toggled' AND {db.jnum('props', 'on')} = 1 AND at >= ? GROUP BY v ORDER BY n DESC",
            (s,),
        ),
        "wardrobeOpened": _count("wardrobe_opened", s),
        "songs": _prop("song_played", "song", s),
        "songsStopped": _count("song_stopped", s),
        "muted": _prop("audio_muted", "muted", s),
        "assetLoad": {"count": len(loads), "failed": failed, "p50ms": _pct(ok_ms, 0.5), "p95ms": _pct(ok_ms, 0.95)},
        "renderErrors": _prop("render_error", "kind", s),
    }


def conversations(days: int) -> dict:
    s = _since(days)
    rows = db.q("SELECT latency_ms, ok, input_tokens, output_tokens FROM chat_stats WHERE at >= ?", (s,))
    lat = [float(r["latency_ms"]) for r in rows if r["ok"] and r["latency_ms"] is not None]
    tin = sum(int(r["input_tokens"] or 0) for r in rows)
    tout = sum(int(r["output_tokens"] or 0) for r in rows)
    total = len(rows)
    ok = sum(1 for r in rows if r["ok"])
    return {
        "days": days,
        "note": "Counts and timings only. Conversations are never stored, so there is nothing to read here.",
        "replies": total,
        "ok": ok,
        "failureRate": round((total - ok) / total, 3) if total else None,
        "latency": {"p50ms": _pct(lat, 0.5), "p95ms": _pct(lat, 0.95)},
        "providers": _pairs("SELECT provider, COUNT(*) AS n FROM chat_stats WHERE at >= ? GROUP BY provider ORDER BY n DESC", (s,)),
        "errors": _pairs("SELECT error_kind, COUNT(*) AS n FROM chat_stats WHERE ok = 0 AND at >= ? GROUP BY error_kind ORDER BY n DESC", (s,)),
        "safety": _pairs("SELECT safety_category, COUNT(*) AS n FROM chat_stats WHERE safety_category IS NOT NULL AND at >= ? GROUP BY safety_category ORDER BY n DESC", (s,)),
        "tokens": {"input": tin, "output": tout},
        "cost": {
            "usd": round(tin / 1e6 * settings.price_in_per_mtok + tout / 1e6 * settings.price_out_per_mtok, 4),
            "inPerMTok": settings.price_in_per_mtok,
            "outPerMTok": settings.price_out_per_mtok,
        },
        "dailyOk": _series("SELECT substr(at, 1, 10) AS d, COUNT(*) FROM chat_stats WHERE ok = 1 AND at >= ? GROUP BY d", (s,), days),
        "dailyFailed": _series("SELECT substr(at, 1, 10) AS d, COUNT(*) FROM chat_stats WHERE ok = 0 AND at >= ? GROUP BY d", (s,), days),
        "actions": {
            "opened": _count("chat_opened", s),
            "sent": _count("message_sent", s),
            "stopped": _count("chat_stopped", s),
            "retried": _count("chat_retried", s),
            "cleared": _count("chat_cleared", s),
        },
    }


def privacy() -> dict:
    s30 = _since(30)
    mem = db.q("SELECT COUNT(*) AS items, COUNT(DISTINCT visitor_id) AS people, MIN(updated_at) AS oldest FROM memories")[0]
    oldest = mem["oldest"]
    st = auth.get_settings()
    return {
        "visitorsOnRecord": _one("SELECT COUNT(*) FROM visitors"),
        "analyticsConsent": _one("SELECT COUNT(*) FROM visitors WHERE analytics_consent = 1"),
        "memoryConsent": _one("SELECT COUNT(*) FROM visitors WHERE memory_consent = 1"),
        "consentChanges30d": [
            {"label": f"{r['kind']} {'on' if r['value'] else 'off'}", "n": int(r["n"])}
            for r in db.q("SELECT kind, value, COUNT(*) AS n FROM consent_log WHERE at >= ? GROUP BY kind, value ORDER BY kind, value DESC", (s30,))
        ],
        "deletions": {
            "total": _one("SELECT COUNT(*) FROM deletion_requests"),
            "completed": _one("SELECT COUNT(*) FROM deletion_requests WHERE completed_at IS NOT NULL"),
            "pending": _one("SELECT COUNT(*) FROM deletion_requests WHERE completed_at IS NULL"),
            "last30d": _one("SELECT COUNT(*) FROM deletion_requests WHERE requested_at >= ?", (s30,)),
        },
        "memory": {
            "note": "Counts only. Memory contents belong to visitors and are never shown here.",
            "items": int(mem["items"]),
            "people": int(mem["people"]),
            "avgPerPerson": round(mem["items"] / mem["people"], 1) if mem["people"] else None,
            "oldestDays": (datetime.now(timezone.utc) - datetime.fromisoformat(oldest)).days if oldest else None,
        },
        "storage": {
            "events": _one("SELECT COUNT(*) FROM events"),
            "oldestEvent": (db.q("SELECT MIN(at) FROM events")[0][0] or None),
            "chatStats": _one("SELECT COUNT(*) FROM chat_stats"),
        },
        "retention": {k: st[k] for k in ("event_retention_days", "request_log_days", "memory_retention_days")},
    }


def system_health() -> dict:
    maintenance.flush_requests()
    p = ai.provider()
    try:
        db.q("SELECT 1")
        db_ok = True
    except Exception:  # noqa: BLE001
        db_ok = False
    day = _since(1)
    fails = _one("SELECT COUNT(*) FROM chat_stats WHERE ok = 0 AND at >= ?", (day,))
    errs5 = _one("SELECT COUNT(*) FROM request_log WHERE status >= 500 AND at >= ?", (day,))
    status = "ok" if db_ok and errs5 == 0 and fails == 0 else ("degraded" if db_ok else "down")
    return {"status": status, "db": db_ok, "provider": p.name, "offline": p.offline, "aiFailures24h": fails, "serverErrors24h": errs5}


def system() -> dict:
    maintenance.flush_requests()
    day, week = _since(1), _since(7)
    reqs = db.q("SELECT route, method, status, ms FROM request_log WHERE at >= ?", (day,))
    ms = [float(r["ms"]) for r in reqs]
    routes: dict[str, dict] = {}
    for r in reqs:
        key = f"{r['method']} {r['route']}"
        e = routes.setdefault(key, {"route": key, "n": 0, "errors": 0, "ms": []})
        e["n"] += 1
        e["errors"] += r["status"] >= 500
        e["ms"].append(float(r["ms"]))
    top = sorted(routes.values(), key=lambda e: -e["n"])[:12]
    for e in top:
        e["p95ms"] = _pct(e.pop("ms"), 0.95)
    db_size = db.size_bytes() or 0
    tables = ["visitors", "consent_log", "memories", "events", "chat_stats", "deletion_requests", "request_log", "admin_audit", "admin_sessions"]
    return {
        "health": system_health(),
        "version": settings.version,
        "python": sys.version.split()[0],
        "platform": platform.system(),
        "uptimeSeconds": int(time.time() - STARTED),
        "model": settings.ai_model,
        "db": {"bytes": db_size, "rows": {t: _one(f"SELECT COUNT(*) FROM {t}") for t in tables}},
        "requests24h": {
            "total": len(reqs),
            "p50ms": _pct(ms, 0.5),
            "p95ms": _pct(ms, 0.95),
            "status": {
                "2xx": sum(1 for r in reqs if 200 <= r["status"] < 300),
                "3xx": sum(1 for r in reqs if 300 <= r["status"] < 400),
                "4xx": sum(1 for r in reqs if 400 <= r["status"] < 500 and r["status"] != 429),
                "429": sum(1 for r in reqs if r["status"] == 429),
                "5xx": sum(1 for r in reqs if r["status"] >= 500),
            },
            "routes": top,
            "hourly": _hourly(day),
        },
        "errors7d": {
            "ai": _pairs("SELECT error_kind, COUNT(*) AS n FROM chat_stats WHERE ok = 0 AND at >= ? GROUP BY error_kind ORDER BY n DESC", (week,)),
            "frontend": _pairs(
                f"SELECT name || ':' || COALESCE({db.jtext('props', 'kind')}, '?') AS k, COUNT(*) AS n FROM events WHERE name IN ('render_error', 'client_error') AND at >= ? GROUP BY k ORDER BY n DESC",
                (week,),
            ),
            "assets": _one(f"SELECT COUNT(*) FROM events WHERE name = 'asset_load' AND {db.jnum('props', 'ok')} = 0 AND at >= ?", (week,)),
            "server": _pairs("SELECT method || ' ' || route AS k, COUNT(*) AS n FROM request_log WHERE status >= 500 AND at >= ? GROUP BY k ORDER BY n DESC", (week,)),
        },
    }


def _hourly(since: str) -> list[dict]:
    got = {r[0]: int(r[1]) for r in db.q("SELECT substr(at, 1, 13) AS h, COUNT(*) FROM request_log WHERE at >= ? GROUP BY h", (since,))}
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    out = []
    for i in range(23, -1, -1):
        h = now - timedelta(hours=i)
        out.append({"hour": h.isoformat(timespec="hours")[:13], "n": got.get(h.isoformat()[:13], 0)})
    return out


def security(current_session_id: int, current_ip: str) -> dict:
    o = auth.owner() or {}
    week = _since(7)
    lu = auth.locked_until()
    return {
        "currentIp": current_ip,
        "account": {
            "createdAt": o.get("created_at"),
            "passwordChangedAt": o.get("password_changed_at"),
            "recoveryCodesLeft": auth.recovery_codes_left(),
            "mfa": auth.has_mfa(o or None),
            "failedAttempts": o.get("failed_count", 0),
            "lockedUntil": lu.isoformat(timespec="seconds") if lu else None,
        },
        "sessions": [dict(s, current=s["id"] == current_session_id) for s in auth.active_sessions()],
        "allowlist": auth.allowlist(),
        "ipGate": settings.admin_ip_gate,
        "counts7d": {
            "loginOk": _one("SELECT COUNT(*) FROM admin_audit WHERE action = 'login' AND ok = 1 AND at >= ?", (week,)),
            "loginFailed": _one("SELECT COUNT(*) FROM admin_audit WHERE action = 'login' AND ok = 0 AND at >= ?", (week,)),
            "gateDenied": _one("SELECT COUNT(*) FROM admin_audit WHERE action = 'gate_denied' AND at >= ?", (week,)),
        },
        "audit": [dict(r) for r in db.q("SELECT id, at, ip, action, detail, ok FROM admin_audit ORDER BY id DESC LIMIT 200")],
    }


def config() -> dict:
    return {
        "settings": auth.get_settings(),
        "environment": {
            "aiProvider": settings.ai_provider,
            "claudeModel": settings.claude_model,
            "claudeEffort": settings.claude_effort,
            "geminiModel": settings.gemini_model,
            "geminiTemperature": settings.gemini_temperature,
            "geminiMaxOutputTokens": settings.gemini_max_output_tokens,
            "allowedOrigins": settings.allowed_origins,
            "adminOrigins": settings.admin_origins,
            "trustedProxies": settings.trusted_proxies,
            "cookieSecure": settings.cookie_secure,
            "chatRatePerMin": settings.chat_rate_per_min,
            "apiRatePerMin": settings.api_rate_per_min,
            "priceInPerMTok": settings.price_in_per_mtok,
            "priceOutPerMTok": settings.price_out_per_mtok,
        },
        "rag": rag.status(),
        "today": date.today().isoformat(),
    }
