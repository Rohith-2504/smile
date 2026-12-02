"""Default /me sign-in: password only, from any network (no allowlist, no authenticator). Lockout still applies."""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import db
from app.admin import auth, gate
from app.admin_cli import main as cli
from app.main import app
from app.security import limiter

H = {"X-Smile-Admin": "1"}
PW = "a-long-owner-passphrase-2026"
ANYWHERE = ("198.51.100.23", 40000)


@pytest.fixture()
def owner(tmp_path: Path):
    db.reset_for_tests(tmp_path / "pw.db")
    limiter._b.clear()
    gate._denials.clear()
    auth.create_owner(PW)  # default: password only


def c(addr=ANYWHERE) -> TestClient:
    return TestClient(app, client=addr)


def test_status_says_password_only(owner):
    assert c().get("/api/me/status").json() == {"initialised": True, "lockedUntil": None, "mfa": False, "ipGate": False}


def test_password_alone_signs_in_from_any_network(owner):
    x = c()
    assert x.get("/api/me/overview", headers=H).status_code == 401  # reachable, but needs sign-in
    r = x.post("/api/me/login", json={"password": "wrong"}, headers=H)
    assert r.status_code == 401 and r.json()["detail"] == "That password didn't work."
    r = x.post("/api/me/login", json={"password": PW}, headers=H)
    assert r.status_code == 200 and r.json()["method"] == "password"
    assert x.get("/api/me/overview", headers=H).status_code == 200


def test_changes_ask_for_the_password_only(owner):
    x = c()
    x.post("/api/me/login", json={"password": PW}, headers=H)
    assert x.put("/api/me/config", json={"password": "nope", "settings": {"event_retention_days": 30}}, headers=H).status_code == 403
    assert x.put("/api/me/config", json={"password": PW, "settings": {"event_retention_days": 30}}, headers=H).status_code == 200
    assert x.post("/api/me/password", json={"password": PW, "newPassword": "another-long-passphrase-77"}, headers=H).status_code == 200
    assert c().post("/api/me/login", json={"password": "another-long-passphrase-77"}, headers=H).status_code == 200


def test_wrong_passwords_still_lock_the_account(owner):
    x = c()
    codes = [x.post("/api/me/login", json={"password": f"wrong-{i}"}, headers=H).status_code for i in range(auth.LOCK_AFTER)]
    assert codes[-1] in (401, 429) and auth.locked_until() is not None
    assert x.post("/api/me/login", json={"password": PW}, headers=H).status_code == 429  # even the right one, until it unlocks


def test_cli_setup_is_password_only_and_migrate_reports(tmp_path, monkeypatch, capsys):
    db.reset_for_tests(tmp_path / "cli.db")
    monkeypatch.setenv("SMILE_INIT_PASSWORD", PW)
    cli(["migrate"])
    assert "Migrations applied: 0001_init" in capsys.readouterr().out
    cli(["init"])
    out = capsys.readouterr().out
    assert "otpauth" not in out and "Sign in at /me with this password." in out
    assert auth.has_mfa() is False and auth.recovery_codes_left() == 0
