"""Serving the built website from the API process (production, one origin)."""
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.web import CSP, mount_website


def site(tmp_path: Path) -> TestClient:
    (tmp_path / "assets").mkdir(parents=True)
    (tmp_path / "index.html").write_text("<!doctype html><title>Smile</title>", encoding="utf-8")
    (tmp_path / "assets" / "app-123.js").write_text("console.log(1)", encoding="utf-8")
    (tmp_path / "robots.txt").write_text("User-agent: *", encoding="utf-8")
    (tmp_path.parent / "secret.txt").write_text("nope", encoding="utf-8")
    app = FastAPI()

    @app.get("/api/health")
    def health() -> dict:
        return {"ok": True}

    assert mount_website(app, tmp_path)
    return TestClient(app)


def test_pages_files_and_fallbacks(tmp_path):
    c = site(tmp_path / "dist")
    for path in ("/", "/thoughts", "/mave/chat", "/moments"):
        r = c.get(path)
        assert r.status_code == 200 and "Smile" in r.text, path
        assert r.headers["content-security-policy"] == CSP and r.headers["cache-control"] == "no-cache"
    js = c.get("/assets/app-123.js")
    assert js.status_code == 200 and "immutable" in js.headers["cache-control"]
    assert c.get("/robots.txt").status_code == 200
    # HEAD works too (the site checks for the character model with HEAD before downloading it)
    assert c.head("/assets/app-123.js").status_code == 200
    assert c.head("/assets/character/matt/minimave_matt.glb").status_code == 404
    assert c.head("/").headers["content-security-policy"] == CSP
    # a missing file is a real 404 (so the site can tell the character model isn't deployed) — not the index page
    assert c.get("/assets/character/matt/minimave_matt.glb").status_code == 404
    assert c.get("/api/nope").json() == {"detail": "Not Found"}
    assert c.get("/api/health").json() == {"ok": True}
    assert c.get("/me/anything").status_code == 404
    # no escaping the build folder
    assert "nope" not in c.get("/..%2Fsecret.txt").text
    assert "nope" not in c.get("/assets/..%2F..%2Fsecret.txt").text


def test_nothing_mounted_without_a_build(tmp_path):
    app = FastAPI()
    assert mount_website(app, tmp_path / "missing") is False
