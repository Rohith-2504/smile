"""Smile ✿ backend — FastAPI. Run: uvicorn app.main:app --port 8000 (see backend/README.md)."""
from __future__ import annotations

import os
import logging
import re
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import db, maintenance
from .admin import manage as admin_manage
from .admin import routes as admin_routes
from .admin.gate import gate_middleware
from .config import settings
from .web import mount_website
from .routes import bookings, chat, events, experience, history, library, music, plans, privacy, profile, thoughts
from .services import ai, rag

_REQ_ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,32}$")


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        db.connect()  # migrates and seeds first-run content
        rag.ensure_loaded()
        maintenance.run_retention()
    except Exception:  # noqa: BLE001 — keep ASGI app alive so /api/health reports DB status instead of 500
        logging.getLogger("smile.startup").exception("startup db/maintenance failed")
    yield


app = FastAPI(title="Smile API", version=settings.version, lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)
# compress pages, scripts and JSON (Starlette leaves text/event-stream alone, so chat still streams)
app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Permissions-Policy", "camera=(), geolocation=(), microphone=(self)")
    if settings.cookie_secure:  # served over HTTPS: tell browsers to stay on HTTPS
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


# /me perimeter: addresses not on the owner's allowlist get a plain 404 for /api/me/* and /me/*
app.middleware("http")(gate_middleware)


@app.middleware("http")
async def request_metrics(request: Request, call_next):  # outermost: request ID, route template, status, duration
    incoming_rid = request.headers.get("X-Request-Id", "").strip()
    rid = incoming_rid if _REQ_ID_RE.match(incoming_rid) else uuid.uuid4().hex[:12]
    request.state.request_id = rid
    path = request.scope["path"]
    if not path.startswith("/api/"):
        response = await call_next(request)
        response.headers.setdefault("X-Request-Id", rid)
        return response
    t0 = time.perf_counter()
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        response.headers.setdefault("X-Request-Id", rid)
        response.headers.setdefault("Server-Timing", f"app;dur={(time.perf_counter() - t0) * 1000:.0f}")
        return response
    finally:
        route = request.scope.get("route")
        maintenance.log_request(request.method, getattr(route, "path", None) or "(unmatched)", status, int((time.perf_counter() - t0) * 1000))


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):  # never leak stack traces
    rid = getattr(request.state, "request_id", None) or uuid.uuid4().hex[:12]
    if _is_connection_error(exc):
        return JSONResponse(status_code=503, content={"detail": "The database isn't connected right now, so this can't be shown. Check DATABASE_URL in the hosting settings.", "requestId": rid})
    logging.getLogger("smile").exception("unhandled error [req=%s] on %s", rid, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Something went wrong on our side.", "requestId": rid})


# MySQL client/server errors that mean "can't reach / can't log in / connection lost" (not a bad query)
_MYSQL_CONNECTION_ERRORS = {1040, 1045, 1129, 1130, 2002, 2003, 2005, 2006, 2013, 2055}


def _is_connection_error(exc: Exception) -> bool:
    if isinstance(exc, db.DatabaseUnavailable):
        return True
    mod, name = type(exc).__module__.split(".")[0], type(exc).__name__
    if mod == "pymysql":
        code = exc.args[0] if exc.args and isinstance(exc.args[0], int) else None
        return name in ("OperationalError", "InterfaceError") and (code is None or code in _MYSQL_CONNECTION_ERRORS)
    if mod in ("psycopg", "psycopg_pool"):
        return name in ("OperationalError", "InterfaceError", "PoolTimeout")
    return False


@app.get("/api/health")
def health(live: bool = False) -> dict:
    p = ai.provider()
    db_err = None
    db_detail = None
    try:
        t_db = time.perf_counter()
        db.q("SELECT 1")
        db_ms = round((time.perf_counter() - t_db) * 1000)
        db_ok = True
    except Exception as exc:  # noqa: BLE001
        db_ok = False
        db_err = type(exc).__name__
        db_detail = str(exc).splitlines()[0][:180]
    gemini_configured = bool(os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"))
    out: dict = {
        "ok": db_ok,
        "version": settings.version,
        "provider": p.name,
        "offline": p.offline,
        "db": "ok" if db_ok else "error",
        "geminiConfigured": gemini_configured,
        "geminiModel": settings.gemini_model,
        "ragEnabled": True,
    }
    if db_ok:
        out["dbMs"] = db_ms  # one round trip to the database: shows whether the API runs near it
    if live:
        out["geminiLive"] = "ok" if (gemini_configured and not p.offline) else "unavailable"
    if db_err:
        out["dbError"] = db_err
        out["dbDetail"] = db_detail
        if settings.database_url.startswith(("http://", "https://")):
            out["dbHint"] = "DATABASE_URL is an https:// URL. Replace it in Vercel with the postgresql:// Transaction pooler URI from Supabase -> Connect."
    return out


app.include_router(history.router)  # before chat: /api/chat/conversations
app.include_router(chat.router)
app.include_router(plans.router)
app.include_router(plans.invitations_router)
app.include_router(experience.router)
app.include_router(thoughts.router)
app.include_router(library.router)
app.include_router(music.router)
app.include_router(privacy.router)
app.include_router(profile.router)
app.include_router(bookings.router)
app.include_router(bookings.owner)
app.include_router(events.router)
app.include_router(admin_routes.router)
app.include_router(admin_manage.router)

# The built owner dashboard (frontend/apps/me) is served here, behind the same IP gate.
if settings.admin_static_dir.is_dir():
    # deep links into the dashboard (/me/settings/booking, /me/settings/email, /me/bookings) open its page
    @app.get("/me/settings/{section}", include_in_schema=False)
    @app.get("/me/bookings", include_in_schema=False)
    def me_deep_link(section: str = "") -> FileResponse:
        return FileResponse(settings.admin_static_dir / "index.html", media_type="text/html")

    app.mount("/me", StaticFiles(directory=settings.admin_static_dir, html=True), name="me")

# The built visitor website (frontend/apps/smile/dist) at / — registered last so /api and /me take precedence.
mount_website(app, settings.web_static_dir)
