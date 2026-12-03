"""/me with the password set in the hosting settings (SMILE_ADMIN_PASSWORD or SMILE_ADMIN_PASSWORD_HASH):
plain password sign-in checked by the backend, no setup command, no IP check, and it works even with the database down."""
import pytest
from fastapi.testclient import TestClient

from app import db
from app.admin import auth
from app.main import app
from app.security import limiter

H = {"X-Smile-Admin": "1"}
PW = "my-owner-passphrase-2026"


@pytest.fixture()
def env_pw(tmp_path, monkeypatch):
    db.reset_for_tests(tmp_path / "envpw.db")
    limiter._b.clear()
    monkeypatch.delenv("SMILE_ADMIN_PASSWORD_HASH", raising=False)
    monkeypatch.setenv("SMILE_ADMIN_PASSWORD", PW)


def c() -> TestClient:
    return TestClient(app, client=("203.0.113.50", 1234), raise_server_exceptions=False)  # any network


def test_password_from_settings_signs_in(env_pw):
    x = c()
    assert x.get("/api/me/boot").json()["initialised"] is True
    assert x.post("/api/me/login", json={"password": "wrong"}, headers=H).status_code == 401
    r = x.post("/api/me/login", json={"password": PW}, headers=H)
    assert r.status_code == 200 and r.json()["method"] == "password"
    assert x.get("/api/me/boot").json()["authenticated"] is True
    assert x.get("/api/me/overview", headers=H).status_code == 200
    assert x.post("/api/me/logout", headers=H).status_code == 200
    assert x.get("/api/me/boot").json()["authenticated"] is False


def test_hash_works_too(env_pw, monkeypatch):
    monkeypatch.delenv("SMILE_ADMIN_PASSWORD")
    monkeypatch.setenv("SMILE_ADMIN_PASSWORD_HASH", auth.hash_password(PW))
    assert c().post("/api/me/login", json={"password": PW}, headers=H).status_code == 200


def test_sign_in_works_with_the_database_down(env_pw, monkeypatch):
    def down(*a, **k):
        raise db.DatabaseUnavailable("database unreachable")

    monkeypatch.setattr(db, "q", down)
    monkeypatch.setattr(db, "x", down)
    x = c()
    assert x.get("/api/me/boot").status_code == 200
    r = x.post("/api/me/login", json={"password": PW}, headers=H)
    assert r.status_code == 200, r.text
    assert x.get("/api/me/session", headers=H).status_code == 200
    # data pages explain the database is missing instead of a mystery 500
    r = x.get("/api/me/overview", headers=H)
    assert r.status_code == 503 and "database" in r.json()["detail"].lower()


def test_tampered_or_old_cookies_are_rejected(env_pw, monkeypatch):
    x = c()
    x.post("/api/me/login", json={"password": PW}, headers=H)
    tok = x.cookies.get(auth.SESSION_COOKIE)
    assert auth.session_for(tok) is not None
    assert auth.session_for(tok[:-2] + "xx") is None
    monkeypatch.setenv("SMILE_ADMIN_PASSWORD", "a-new-password-2027")  # changing the password signs everyone out
    assert auth.session_for(tok) is None


def test_without_a_password_setting_and_no_database_the_page_shows_setup(tmp_path, monkeypatch):
    db.reset_for_tests(tmp_path / "nopw.db")
    monkeypatch.delenv("SMILE_ADMIN_PASSWORD", raising=False)
    monkeypatch.delenv("SMILE_ADMIN_PASSWORD_HASH", raising=False)

    def down(*a, **k):
        raise db.DatabaseUnavailable("database unreachable")

    monkeypatch.setattr(db, "q", down)
    monkeypatch.setattr(db, "x", down)
    r = c().get("/api/me/boot")
    assert r.status_code == 200 and r.json()["initialised"] is False and r.json()["databaseDown"] is True


def test_a_session_works_on_every_server_instance(env_pw):
    """Serverless: sign-in and the next request can hit different instances (each hashes the password anew)."""
    x = c()
    x.post("/api/me/login", json={"password": PW}, headers=H)
    auth._env_hash_cache.clear()  # what a fresh instance looks like: a newly salted hash
    assert x.get("/api/me/overview", headers=H).status_code == 200


def test_sessions_last_seven_days_and_renew(env_pw, monkeypatch):
    import time as _t

    x = c()
    r = x.post("/api/me/login", json={"password": PW}, headers=H)
    assert "Max-Age=604800" in r.headers["set-cookie"]
    tok = x.cookies.get(auth.SESSION_COOKIE)
    real = _t.time
    monkeypatch.setattr(auth.time, "time", lambda: real() + 6 * 86400)
    s = auth.session_for(tok)
    assert s is not None and s["refresh"]  # still valid after 6 days, and renewed on use
    monkeypatch.setattr(auth.time, "time", lambda: real() + 8 * 86400)
    assert auth.session_for(tok) is None  # unused for over 7 days: signed out
