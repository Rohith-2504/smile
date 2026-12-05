"""/api/me — content and site management: Little Things to Remember (CMS), site settings, character availability,
asset health, aggregate export, deleting a visitor's data by their reference code, clearing analytics.

Content edits need an owner session (and the CSRF header) and are audited. Destructive data operations additionally need
a fresh password + authenticator code. Nothing here can read visitor conversations or memory contents.
"""
from __future__ import annotations

import csv
import io
import json
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field

from .. import db, site_config
from ..config import settings
from ..content.clips import CLIPS, CLIP_IDS
from ..routes.privacy import find_by_reference, forget, reference
from ..security import client_ip
from ..services import ai
from ..services import thoughts as th
from . import auth
from .gate import require_csrf, require_owner
from .routes import StepUp, _step_up

router = APIRouter(prefix="/api/me", dependencies=[Depends(require_csrf)])
Owner = Depends(require_owner)
ASSETS = Path(__file__).resolve().parents[3] / "frontend" / "apps" / "character-lab" / "public" / "assets" / "character" / "matt"


def _ip(request: Request) -> str:
    return client_ip(request)


# ---------------------------------------------------------------- Little Things to Remember (CMS)
class ThoughtBody(BaseModel):
    category: str = Field(max_length=30)
    language: str = Field(default="en", pattern=r"^[a-z]{2}(-[a-z]{2})?$")
    text: str = Field(min_length=1, max_length=600)
    original_script: str = Field(default="", alias="originalScript", max_length=600)
    transliteration: str = Field(default="", max_length=600)
    translation: str = Field(default="", max_length=600)
    author: str = Field(default="", max_length=80)
    work: str = Field(default="", max_length=160)
    source_note: str = Field(default="", alias="sourceNote", max_length=300)
    attribution: Literal["verified_quote", "public_domain", "original", "unattributed"]
    verified: bool = False
    mood_tags: str = Field(default="", alias="moodTags", max_length=120, pattern=r"^[a-z_,]*$")
    published: bool = False
    featured: bool = False

    model_config = {"populate_by_name": True}


def _row(body: ThoughtBody) -> dict:
    d = body.model_dump()
    for k in ("text", "original_script", "transliteration", "translation", "author", "work", "source_note"):
        d[k] = d[k].strip()
    return d


@router.get("/thoughts")
def list_thoughts(s: dict = Owner) -> dict:
    rows = db.q("SELECT * FROM thoughts ORDER BY published DESC, category, id")
    return {"items": [th.admin(r) for r in rows], "categories": th.CATEGORIES}


@router.post("/thoughts", status_code=201)
def create_thought(body: ThoughtBody, request: Request, s: dict = Owner) -> dict:
    d = _row(body)
    problem = th.validate(d)
    if problem:
        raise HTTPException(status_code=422, detail=problem)
    now = db.now()
    cols = list(th.FIELDS)
    vals = [int(d[c]) if isinstance(d[c], bool) else d[c] for c in cols]
    tid = db.x(f"INSERT INTO thoughts ({', '.join(cols)}, created_at, updated_at, created_by) VALUES ({', '.join('?' * len(cols))}, ?, ?, 'owner')", (*vals, now, now))
    auth.audit(_ip(request), "thought_created", {"id": tid, "category": d["category"], "attribution": d["attribution"], "published": d["published"]})
    return th.admin(db.q("SELECT * FROM thoughts WHERE id = ?", (tid,))[0])


@router.put("/thoughts/{tid}")
def update_thought(tid: int, body: ThoughtBody, request: Request, s: dict = Owner) -> dict:
    if not db.q("SELECT 1 FROM thoughts WHERE id = ?", (tid,)):
        raise HTTPException(status_code=404, detail="Not found.")
    d = _row(body)
    problem = th.validate(d)
    if problem:
        raise HTTPException(status_code=422, detail=problem)
    cols = list(th.FIELDS)
    vals = [int(d[c]) if isinstance(d[c], bool) else d[c] for c in cols]
    db.x(f"UPDATE thoughts SET {', '.join(c + ' = ?' for c in cols)}, updated_at = ? WHERE id = ?", (*vals, db.now(), tid))
    auth.audit(_ip(request), "thought_updated", {"id": tid, "published": d["published"], "verified": d["verified"]})
    return th.admin(db.q("SELECT * FROM thoughts WHERE id = ?", (tid,))[0])


@router.post("/thoughts/{tid}/delete")
def delete_thought(tid: int, request: Request, s: dict = Owner) -> dict:
    if not db.x("DELETE FROM thoughts WHERE id = ?", (tid,)):
        raise HTTPException(status_code=404, detail="Not found.")
    auth.audit(_ip(request), "thought_deleted", {"id": tid})
    return {"ok": True}


class DailyBody(BaseModel):
    day: date | None = None  # None clears the pin


@router.post("/thoughts/{tid}/daily")
def pin_daily(tid: int, body: DailyBody, request: Request, s: dict = Owner) -> dict:
    rows = db.q("SELECT published FROM thoughts WHERE id = ?", (tid,))
    if not rows:
        raise HTTPException(status_code=404, detail="Not found.")
    if body.day and not rows[0]["published"]:
        raise HTTPException(status_code=409, detail="Publish this thought before making it a daily thought.")
    if body.day:
        db.x("UPDATE thoughts SET daily_date = NULL WHERE daily_date = ?", (body.day.isoformat(),))
    db.x("UPDATE thoughts SET daily_date = ?, updated_at = ? WHERE id = ?", (body.day.isoformat() if body.day else None, db.now(), tid))
    auth.audit(_ip(request), "thought_daily", {"id": tid, "day": body.day.isoformat() if body.day else None})
    return {"ok": True}


# ---------------------------------------------------------------- site settings + character availability
class SiteBody(BaseModel):
    greeting: str | None = Field(default=None, min_length=1, max_length=80)
    intro: str | None = Field(default=None, min_length=1, max_length=240)
    disabledClips: list[str] | None = Field(default=None, max_length=100)
    disabledItems: list[str] | None = Field(default=None, max_length=100)
    disabledFeatures: list[str] | None = Field(default=None, max_length=20)
    bunny: dict | None = None


@router.get("/site")
def get_site(s: dict = Owner) -> dict:
    return {
        "site": site_config.get_site(),
        "features": site_config.FEATURES,
        "character": site_config.character_config(),
        "clips": CLIPS,
    }


@router.put("/site")
def put_site(body: SiteBody, request: Request, s: dict = Owner) -> dict:
    items = {o[0] for o in site_config.OUTFITS} | {a[0] for a in site_config.ACCESSORIES} | {p[0] for p in site_config.PROPS} | {"prop_bike"}
    changes: dict = {}
    if body.greeting is not None:
        site_config.set_site("greeting", body.greeting.strip())
        changes["greeting"] = True
    if body.intro is not None:
        site_config.set_site("intro", body.intro.strip())
        changes["intro"] = True
    for field, key, allowed in (("disabledClips", "disabled_clips", CLIP_IDS), ("disabledItems", "disabled_items", items), ("disabledFeatures", "disabled_features", set(site_config.FEATURES))):
        value = getattr(body, field)
        if value is None:
            continue
        unknown = [v for v in value if v not in allowed]
        if unknown:
            raise HTTPException(status_code=422, detail=f"Unknown {field}: {', '.join(unknown[:5])}")
        if field == "disabledClips" and "idle_breath" in value:
            raise HTTPException(status_code=422, detail="The resting idle can't be hidden — Maverick needs it.")
        site_config.set_site(key, json.dumps(sorted(set(value))))
        changes[field] = len(value)
    if body.bunny is not None:
        unknown = [k for k in body.bunny if k not in site_config.BUNNY_DEFAULTS]
        if unknown:
            raise HTTPException(status_code=422, detail=f"Unknown bunny setting: {', '.join(unknown[:5])}")
        site_config.set_site("bunny", json.dumps(site_config.clean_bunny(body.bunny)))
        changes["bunny"] = True
    auth.audit(_ip(request), "site_changed", changes)
    return get_site(s)


# ---------------------------------------------------------------- health of things the website depends on
def _file(path: Path) -> dict:
    try:
        st = path.stat()
        return {"ok": True, "bytes": st.st_size, "modified": datetime.fromtimestamp(st.st_mtime, timezone.utc).isoformat(timespec="seconds")}
    except OSError:
        return {"ok": False, "bytes": 0, "modified": None}


@router.get("/health")
def health(s: dict = Owner) -> dict:
    p = ai.provider()
    if p.offline:
        ai_status = {"status": "ok", "detail": "Offline replies (free, local) — always available."}
    else:
        if p.name == "gemini":
            has_key = bool(os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"))
            missing = {"status": "error", "detail": "No GEMINI_API_KEY in the server's environment — chat can't reply."}
        else:
            has_key = bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"))
            missing = {"status": "unknown", "detail": "No API key in the environment (a login profile may still work)."}
        model = getattr(p, "model", None) or settings.ai_model
        ai_status = {"status": "ok", "detail": f"API key set on the server ({p.name}, {model})."} if has_key else missing
    day = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat(timespec="seconds")
    chats = db.q("SELECT COUNT(*) AS n, COALESCE(SUM(ok), 0) AS ok FROM chat_stats WHERE at >= ?", (day,))[0]
    fe_errors = db.q("SELECT COUNT(*) FROM events WHERE name IN ('render_error', 'client_error') AND at >= ?", (day,))[0][0]
    loads = db.q(f"SELECT COUNT(*) AS n, SUM(CASE WHEN {db.jnum('props', 'ok')} = 0 THEN 1 ELSE 0 END) AS bad FROM events WHERE name = 'asset_load' AND at >= ?", (day,))[0]
    assets = {
        "Maverick model": _file(ASSETS / "minimave_matt.glb"),
        "Armchair": _file(ASSETS / "armchair.glb"),
        "Laptop": _file(ASSETS / "laptop.glb"),
        "Headphones": _file(ASSETS / "headphones.glb"),
        "Owner dashboard build": _file(settings.admin_static_dir / "index.html"),
    }
    mocap = sorted(f.name for f in (ASSETS / "mocap").glob("*.glb")) if (ASSETS / "mocap").is_dir() else []
    return {
        "backend": {"status": "ok", "version": settings.version},
        "database": {"status": "ok" if db.q("SELECT 1") else "error"},
        "ai": dict(ai_status, provider=p.name, replies24h=chats["n"], failed24h=chats["n"] - chats["ok"]),
        "frontend": {"status": "ok" if fe_errors == 0 else "degraded", "errors24h": fe_errors, "characterLoads24h": loads["n"], "failedLoads24h": loads["bad"] or 0},
        "assets": assets,
        "mocapFiles": mocap,
        "thoughts": {
            "published": db.q("SELECT COUNT(*) FROM thoughts WHERE published = 1")[0][0],
            "drafts": db.q("SELECT COUNT(*) FROM thoughts WHERE published = 0")[0][0],
            "unverifiedQuotes": db.q("SELECT COUNT(*) FROM thoughts WHERE attribution IN ('verified_quote', 'public_domain') AND verified = 0")[0][0],
        },
    }


# ---------------------------------------------------------------- data management
@router.get("/export/analytics.csv")
def export_csv(request: Request, days: int = Query(30, ge=1, le=365), s: dict = Owner) -> Response:
    """Aggregate counts only (day × event × value). No session ids, no visitor ids, no device details."""
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat(timespec="seconds")
    rows = db.q(
        "SELECT substr(at, 1, 10) AS day, name, props, COUNT(*) AS n FROM events WHERE at >= ? GROUP BY day, name, props ORDER BY day, name",
        (since,),
    )
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["day", "event", "details", "count"])
    for r in rows:
        w.writerow([r["day"], r["name"], "" if r["props"] == "{}" else r["props"], r["n"]])
    auth.audit(_ip(request), "analytics_exported", {"days": days, "rows": len(rows)})
    return Response(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="smile-analytics-{days}d.csv"'})


# ---------------------------------------------------------------- visitor names (given by visitors when Maverick asks)
@router.get("/names")
def visitor_names(s: dict = Owner, limit: int = Query(200, ge=1, le=1000), offset: int = Query(0, ge=0)) -> dict:
    named = db.q("SELECT COUNT(*) FROM visitors WHERE name IS NOT NULL")[0][0]
    rows = db.q(
        "SELECT id, name, name_updated_at, created_at, last_seen_at FROM visitors WHERE name IS NOT NULL "
        "ORDER BY name_updated_at DESC LIMIT ? OFFSET ?",
        (limit, offset),
    )
    return {
        "total": named,
        "withoutName": db.q("SELECT COUNT(*) FROM visitors WHERE name IS NULL")[0][0],
        "items": [
            {
                "reference": reference(r["id"]),  # never the cookie itself
                "name": r["name"],
                "nameSetAt": r["name_updated_at"],
                "firstSeen": r["created_at"],
                "lastSeen": r["last_seen_at"] or r["name_updated_at"],
            }
            for r in rows
        ],
    }


@router.post("/names/{ref}/remove")
def remove_visitor_name(ref: str, request: Request, s: dict = Owner) -> dict:
    vid = find_by_reference(ref) if len(ref) <= 12 else None
    if not vid or not db.x("UPDATE visitors SET name = NULL, name_updated_at = NULL WHERE id = ? AND name IS NOT NULL", (vid,)):
        raise HTTPException(status_code=404, detail="Not found.")
    auth.audit(_ip(request), "visitor_name_removed", {"reference": ref.upper()})
    return {"ok": True}


class DeleteVisitor(StepUp):
    reference: str = Field(pattern=r"^[A-Za-z0-9]{5}-?[A-Za-z0-9]{5}$")


@router.post("/visitor-data/delete")
def delete_visitor(body: DeleteVisitor, request: Request, s: dict = Owner) -> dict:
    ref = body.reference.upper() if "-" in body.reference else f"{body.reference[:5]}-{body.reference[5:]}".upper()
    _step_up(request, body, "visitor_data_deleted")
    vid = find_by_reference(ref)
    if not vid:
        auth.audit(_ip(request), "visitor_data_deleted", {"reference": ref, "found": False}, ok=False)
        raise HTTPException(status_code=404, detail="No visitor with that reference. It may already have been deleted.")
    forget(vid, requested_by="owner")
    auth.audit(_ip(request), "visitor_data_deleted", {"reference": ref})
    return {"ok": True}


class ClearAnalytics(StepUp):
    scope: Literal["all", "before"]
    before: date | None = None


@router.post("/analytics/clear")
def clear_analytics(body: ClearAnalytics, request: Request, s: dict = Owner) -> dict:
    if body.scope == "before" and not body.before:
        raise HTTPException(status_code=422, detail="Choose a date.")
    _step_up(request, body, "analytics_cleared")
    if body.scope == "all":
        out = {t: db.x(f"DELETE FROM {t}") for t in ("events", "chat_stats", "request_log")}
    else:
        cut = body.before.isoformat()
        out = {t: db.x(f"DELETE FROM {t} WHERE at < ?", (cut,)) for t in ("events", "chat_stats", "request_log")}
    auth.audit(_ip(request), "analytics_cleared", {"scope": body.scope, "before": body.before.isoformat() if body.before else None, **out})
    return {"ok": True, "deleted": out}
