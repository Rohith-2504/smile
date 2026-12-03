"""Deployment on Vercel (see /vercel.json): settings, client IP from the platform header, the config file itself."""
import json
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient

from app import config as cfg
from app.config import settings
from app.main import app

from .test_admin import H, LOCAL, client, env, login  # noqa: F401  (env is a fixture)

ROOT = Path(__file__).resolve().parents[2]


def test_settings_on_vercel(monkeypatch):
    for k in ("SMILE_DB_PATH", "SMILE_COOKIE_SECURE", "SMILE_CLIENT_IP_HEADER", "SMILE_ALLOWED_ORIGINS", "SMILE_ADMIN_ORIGINS"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_PROJECT_PRODUCTION_URL", "smile-demo.vercel.app")
    monkeypatch.setenv("VERCEL_URL", "smile-demo-abc123.vercel.app")
    s = cfg.Settings()
    assert s.cookie_secure is True
    assert s.client_ip_header == "x-vercel-forwarded-for"
    assert s.db_path == Path(tempfile.gettempdir()) / "smile.db"  # the bundle is read-only on Vercel
    assert "https://smile-demo.vercel.app" in s.allowed_origins and "https://smile-demo.vercel.app" in s.admin_origins
    assert "https://smile-demo-abc123.vercel.app" in s.admin_origins


def test_settings_elsewhere_are_unchanged(monkeypatch):
    for k in ("VERCEL", "SMILE_DB_PATH", "SMILE_COOKIE_SECURE", "SMILE_CLIENT_IP_HEADER", "SMILE_ADMIN_ORIGINS"):
        monkeypatch.delenv(k, raising=False)
    s = cfg.Settings()
    assert s.cookie_secure is False and s.client_ip_header == ""
    assert s.db_path.parts[-2:] == ("data", "smile.db")
    assert not any("vercel" in o for o in s.admin_origins)


def test_platform_ip_header_drives_the_me_gate(env, monkeypatch):
    monkeypatch.setattr(type(settings), "client_ip_header", property(lambda s: "x-vercel-forwarded-for"), raising=False)
    edge = TestClient(app, client=("10.9.8.7", 1))  # whatever the platform's internal peer is
    assert edge.get("/api/me/status", headers={"x-vercel-forwarded-for": "127.0.0.1"}).status_code == 200  # allow-listed
    assert edge.get("/api/me/status", headers={"x-vercel-forwarded-for": "203.0.113.9"}).status_code == 404
    # missing or malformed header: falls back to the direct peer (not allow-listed here)
    assert edge.get("/api/me/status").status_code == 404
    assert edge.get("/api/me/status", headers={"x-vercel-forwarded-for": "not-an-ip"}).status_code == 404


def test_vercel_json_is_consistent():
    conf = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
    services, rewrites = conf["services"], conf["rewrites"]
    assert set(services) == {"api", "smile", "me"}
    for name, svc in services.items():
        assert (ROOT / svc["root"]).is_dir(), name
    for forbidden in ("functions", "installCommand", "buildCommand", "devCommand", "ignoreCommand", "outputDirectory", "framework"):
        assert forbidden not in conf, forbidden
    # /api goes to the backend: either the api service, or the owner's PC through the ngrok tunnel (local XAMPP MySQL)
    for r in rewrites:
        d = r["destination"]
        assert (isinstance(d, dict) and d["service"] in services) or (r["source"] == "/api/(.*)" and d.startswith("https://") and d.endswith("/api/$1"))
    assert rewrites[0]["source"] == "/api/(.*)" and rewrites[-1]["source"] == "/(.*)"  # most specific first, catch-all last
    # the /me service is built with base "/me/" so its files live under /me
    vite = (ROOT / services["me"]["root"] / "vite.config.ts").read_text(encoding="utf-8")
    assert 'base: "/me/"' in vite and "dist-vercel/me" in services["me"]["buildCommand"]
    # static files are served by Vercel, not web.py, so the same security headers must be set in vercel.json
    from app.web import CSP  # noqa: PLC0415

    smile_headers = {h["key"]: h["value"] for h in services["smile"]["headers"][0]["headers"]}
    assert smile_headers["Content-Security-Policy"] == CSP and smile_headers["X-Frame-Options"] == "DENY"
    me_headers = {h["key"]: h["value"] for h in services["me"]["headers"][0]["headers"]}
    assert me_headers["Cache-Control"] == "no-store" and "noindex" in me_headers["X-Robots-Tag"]
    # missing build files must stay real 404s (not the page), like web.py
    assert services["smile"]["rewrites"][0]["source"] == "/((?!assets/).*)"
    # the api entrypoint resolves
    import main  # noqa: PLC0415  (backend/main.py)

    assert main.app is app
