"""Security tests for the owner dashboard (/me): IP gate, sign-in + MFA, lockout, recovery codes, sessions, CSRF,
step-up for changes, break-glass, audit, and "aggregates only — no visitor content"."""
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import db
from app.admin import auth, gate
from app.admin_cli import main as cli
from app.config import settings
from app.main import app
from app.security import limiter
from app.services import ai

PW = "correct-horse-battery-staple"
LOCAL = ("127.0.0.1", 50000)
OUTSIDE = ("203.0.113.9", 50000)
H = {"X-Smile-Admin": "1"}


class Env:
    pass


@pytest.fixture()
def env(tmp_path: Path, monkeypatch):
    db.reset_for_tests(tmp_path / "admin.db")
    ai.set_provider(ai.OfflineProvider())
    limiter._b.clear()
    gate.breakglass_per_ip.clear()
    gate.breakglass_global.clear()
    gate._denials.clear()
    t = {"now": 1_800_000_000.0}
    monkeypatch.setattr(auth, "clock", lambda: t["now"])
    # these tests cover the optional hardening: the network allowlist (SMILE_ADMIN_IP_GATE) + an authenticator.
    # The default (password only, from anywhere) is covered in test_admin_password_only.py.
    monkeypatch.setattr(type(settings), "admin_ip_gate", property(lambda s: True), raising=False)
    e = Env()
    e.secret, e.codes = auth.create_owner(PW, mfa=True)
    auth.allow("127.0.0.1/32", "test machine", "test")

    def code() -> str:  # a fresh authenticator code (the clock moves one 30 s step each time)
        t["now"] += 30
        return auth.totp_now(e.secret)

    e.code = code
    return e


def client(addr=LOCAL) -> TestClient:
    return TestClient(app, client=addr)


def login(c: TestClient, e: Env, **kw):
    return c.post("/api/me/login", json={"password": PW, "code": e.code(), **kw}, headers=H)


def step(e: Env, **kw) -> dict:
    return {"password": PW, "code": e.code(), **kw}


# ---------------------------------------------------------------- IP gate
def test_gate_hides_admin_from_unlisted_addresses(env):
    out = client(OUTSIDE)
    unknown = out.get("/api/definitely-not-a-route")
    for method, path in (("get", "/api/me/status"), ("get", "/api/me/overview"), ("post", "/api/me/login"), ("get", "/me/")):
        r = getattr(out, method)(path, headers=H)
        assert r.status_code == 404 and r.json() == unknown.json() == {"detail": "Not Found"}, path
    # probing is audited, but at most once per address per hour
    rows = db.q("SELECT ip, action, ok FROM admin_audit WHERE action = 'gate_denied'")
    assert len(rows) == 1 and rows[0]["ip"] == "203.0.113.9" and rows[0]["ok"] == 0
    assert client(LOCAL).get("/api/me/status").json()["initialised"] is True


def test_forwarded_header_cannot_bypass_gate(env):
    r = client(OUTSIDE).get("/api/me/status", headers={"X-Forwarded-For": "127.0.0.1"})
    assert r.status_code == 404


def test_trusted_proxy_chain(env, monkeypatch):
    monkeypatch.setattr(type(settings), "trusted_proxies", property(lambda s: ["10.0.0.1/32"]), raising=False)
    proxy = client(("10.0.0.1", 50000))
    assert proxy.get("/api/me/status", headers={"X-Forwarded-For": "127.0.0.1"}).status_code == 200
    assert proxy.get("/api/me/status", headers={"X-Forwarded-For": "203.0.113.9"}).status_code == 404
    # allow-listing the proxy itself must not open /me to everyone behind it
    auth.allow("10.0.0.1/32", "proxy", "test")
    assert proxy.get("/api/me/status").status_code == 404


def test_admin_responses_are_not_cached(env):
    r = client().get("/api/me/status")
    assert r.headers["cache-control"] == "no-store" and "noindex" in r.headers["x-robots-tag"]


# ---------------------------------------------------------------- sign-in, MFA, CSRF
def test_login_needs_password_and_authenticator_code(env):
    c = client()
    assert c.post("/api/me/login", json={"password": "wrong-password-1", "code": env.code()}, headers=H).status_code == 401
    assert c.post("/api/me/login", json={"password": PW, "code": "000000"}, headers=H).status_code == 401
    assert c.post("/api/me/login", json={"password": PW}, headers=H).status_code == 401
    assert c.get("/api/me/overview").status_code == 401
    r = login(c, env)
    assert r.status_code == 200 and r.json()["method"] == "totp"
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and "path=/api/me" in cookie
    assert c.get("/api/me/overview").status_code == 200
    audit = db.q("SELECT action, ok FROM admin_audit WHERE action = 'login' ORDER BY id")
    assert [a["ok"] for a in audit] == [0, 0, 0, 1]


def test_csrf_protections(env):
    c = client()
    body = {"password": PW, "code": env.code()}
    assert c.post("/api/me/login", json=body).status_code == 403  # no custom header
    assert c.post("/api/me/login", json=body, headers={**H, "Origin": "https://evil.example"}).status_code == 403
    assert c.post("/api/me/login", json=body, headers={**H, "Sec-Fetch-Site": "cross-site"}).status_code == 403
    assert c.post("/api/me/login", json=body, headers={**H, "Origin": "http://localhost:5175"}).status_code == 200


def test_totp_codes_cannot_be_replayed(env):
    c = client()
    code = env.code()
    assert c.post("/api/me/login", json={"password": PW, "code": code}, headers=H).status_code == 200
    c.post("/api/me/logout", headers=H)
    assert c.post("/api/me/login", json={"password": PW, "code": code}, headers=H).status_code == 401


def test_lockout_after_repeated_failures(env):
    c = client()
    for _ in range(auth.LOCK_AFTER):
        c.post("/api/me/login", json={"password": "not-the-password", "code": env.code()}, headers=H)
    r = login(c, env)
    assert r.status_code == 429 and "Try again" in r.json()["detail"]
    assert client().get("/api/me/status").json()["lockedUntil"]
    cli(["unlock"])  # the server-side way back in
    assert login(c, env).status_code == 200


def test_recovery_codes_are_single_use(env):
    c = client()
    r = c.post("/api/me/login", json={"password": PW, "recoveryCode": env.codes[0].lower()}, headers=H)
    assert r.status_code == 200 and r.json()["method"] == "recovery_code" and r.json()["recoveryCodesLeft"] == 9
    c.post("/api/me/logout", headers=H)
    assert c.post("/api/me/login", json={"password": PW, "recoveryCode": env.codes[0]}, headers=H).status_code == 401
    # a recovery code never works without the password
    assert c.post("/api/me/login", json={"password": "nope-nope-nope", "recoveryCode": env.codes[1]}, headers=H).status_code == 401


def test_sessions_revoke_and_expire(env):
    a, b = client(), client()
    login(a, env)
    login(b, env)
    assert len(a.get("/api/me/sessions").json()) == 2
    assert a.post("/api/me/sessions/revoke-others", headers=H).json()["revoked"] == 1
    assert b.get("/api/me/overview").status_code == 401
    assert a.get("/api/me/overview").status_code == 200
    db.x("UPDATE admin_sessions SET last_seen = '2000-01-01T00:00:00+00:00'")  # idle too long
    assert a.get("/api/me/overview").status_code == 401
    login(a, env)
    a.post("/api/me/logout", headers=H)
    assert a.get("/api/me/overview").status_code == 401
    assert db.q("SELECT COUNT(*) FROM admin_sessions WHERE revoked_at IS NULL")[0][0] == 0


def test_session_tokens_are_stored_hashed(env):
    c = client()
    login(c, env)
    token = c.cookies.get(auth.SESSION_COOKIE)
    assert token and not db.q("SELECT 1 FROM admin_sessions WHERE token_hash = ?", (token,))


def test_authenticator_secret_is_encrypted_at_rest(env):
    row = auth.owner()
    assert env.secret not in json.dumps(row) and row["password_hash"].startswith("scrypt$")


# ---------------------------------------------------------------- changes need step-up
def test_allowlist_changes_need_fresh_code_and_cannot_lock_you_out(env):
    c = client()
    login(c, env)
    bad = {"password": PW, "code": "123456", "cidr": "198.51.100.7", "label": "phone"}
    assert c.post("/api/me/allowlist", json=bad, headers=H).status_code == 403
    assert c.post("/api/me/allowlist", json=step(env, cidr="10.0.0.0/8"), headers=H).status_code == 422  # too wide
    assert c.post("/api/me/allowlist", json=step(env, cidr="not-an-ip"), headers=H).status_code == 422
    r = c.post("/api/me/allowlist", json=step(env, cidr="198.51.100.7", label="phone"), headers=H)
    assert r.status_code == 200 and r.json()["cidr"] == "198.51.100.7/32"
    assert client(("198.51.100.7", 1)).get("/api/me/status").status_code == 200
    local = next(e for e in auth.allowlist() if e["cidr"] == "127.0.0.1/32")
    r = c.post(f"/api/me/allowlist/{local['id']}/remove", json=step(env), headers=H)
    assert r.status_code == 409  # would lock out the current address
    phone = next(e for e in auth.allowlist() if e["cidr"] == "198.51.100.7/32")
    assert c.post(f"/api/me/allowlist/{phone['id']}/remove", json=step(env), headers=H).status_code == 200
    actions = [a["action"] for a in db.q("SELECT action FROM admin_audit WHERE ok = 1 ORDER BY id")]
    assert "allowlist_added" in actions and "allowlist_removed" in actions


def test_config_update_is_validated_and_audited(env):
    c = client()
    login(c, env)
    assert c.put("/api/me/config", json=step(env, settings={"event_retention_days": 0}), headers=H).status_code == 422
    assert c.put("/api/me/config", json=step(env, settings={"evil": "1"}), headers=H).status_code == 422
    r = c.put("/api/me/config", json=step(env, settings={"event_retention_days": 30, "breakglass_enabled": False}), headers=H)
    assert r.status_code == 200 and r.json()["settings"]["event_retention_days"] == "30"
    detail = json.loads(db.q("SELECT detail FROM admin_audit WHERE action = 'config_changed' AND ok = 1")[0][0])
    assert detail["event_retention_days"] == [str(settings.event_retention_days), "30"]


def test_password_change_and_recovery_code_regeneration(env):
    c = client()
    login(c, env)
    assert c.post("/api/me/password", json=step(env, newPassword="short"), headers=H).status_code == 422
    new = "a-much-better-passphrase-2026"
    assert c.post("/api/me/password", json=step(env, newPassword=new), headers=H).status_code == 200
    assert c.post("/api/me/login", json={"password": PW, "code": env.code()}, headers=H).status_code == 401
    assert c.post("/api/me/login", json={"password": new, "code": env.code()}, headers=H).status_code == 200
    r = c.post("/api/me/recovery-codes", json={"password": new, "code": env.code()}, headers=H)
    codes = r.json()["codes"]
    assert len(codes) == 10 and not set(codes) & set(env.codes)
    c.post("/api/me/logout", headers=H)
    assert c.post("/api/me/login", json={"password": new, "recoveryCode": env.codes[2]}, headers=H).status_code == 401
    assert c.post("/api/me/login", json={"password": new, "recoveryCode": codes[0]}, headers=H).status_code == 200


# ---------------------------------------------------------------- break-glass
def test_breakglass_unlocks_a_new_address_only_with_all_three_secrets(env):
    away = client(("198.51.100.50", 1))
    assert away.get("/api/me/status").status_code == 404
    wrong = {"password": PW, "code": env.code(), "recoveryCode": "AAAAA-AAAAA"}
    assert away.post("/api/me/recover-ip", json=wrong, headers=H).status_code == 404
    ok = {"password": PW, "code": env.code(), "recoveryCode": env.codes[3]}
    r = away.post("/api/me/recover-ip", json=ok, headers=H)
    assert r.status_code == 200 and r.json()["hours"] == 72
    assert away.get("/api/me/status").status_code == 200
    entry = next(e for e in auth.allowlist() if e["cidr"] == "198.51.100.50/32")
    assert entry["expires_at"] and entry["added_by"] == "breakglass"
    # failures never lock the owner's sign-in
    assert (auth.owner()["failed_count"], auth.locked_until()) == (0, None)


def test_breakglass_is_rate_limited_and_can_be_disabled(env):
    away = client(("198.51.100.60", 1))
    for _ in range(3):
        away.post("/api/me/recover-ip", json={"password": "x" * 12, "code": "123456", "recoveryCode": "AAAAA-AAAAA"}, headers=H)
    r = away.post("/api/me/recover-ip", json={"password": PW, "code": env.code(), "recoveryCode": env.codes[4]}, headers=H)
    assert r.status_code == 404  # 4th attempt this hour: refused even with the right secrets
    auth.set_setting("breakglass_enabled", "false")
    other = client(("198.51.100.61", 1))
    assert other.post("/api/me/recover-ip", json={"password": PW, "code": env.code(), "recoveryCode": env.codes[5]}, headers=H).status_code == 404
    assert auth.recovery_codes_left() == 10  # nothing was consumed


# ---------------------------------------------------------------- aggregates only
def test_dashboard_shows_aggregates_never_content(env):
    pub = client(("192.0.2.44", 1))
    assert pub.put("/api/consent", json={"memory": True, "analytics": True}).status_code == 200
    vid = pub.cookies.get("smile_vid")
    assert pub.post("/api/memory", json={"text": "SECRET-MEMORY-TEXT likes mangoes"}).status_code in (200, 201)
    r = pub.post("/api/chat", json={"sessionId": "sess_abcdefgh", "messages": [{"role": "user", "content": "SECRET-CHAT-TEXT hello"}]})
    assert r.status_code == 200
    pub.post(
        "/api/events",
        json={"sessionId": "sess_abcdefgh", "events": [{"name": "page_view", "props": {"section": "chat"}}, {"name": "message_sent"}, {"name": "client_error", "props": {"kind": "error"}}]},
    )
    c = client()
    login(c, env)
    seen = ""
    for path in ("overview", "visitors", "features", "character", "conversations", "privacy", "system", "security", "config"):
        r = c.get(f"/api/me/{path}?days=7" if path not in ("privacy", "system", "security", "config") else f"/api/me/{path}")
        assert r.status_code == 200, path
        seen += r.text
    for secret in ("SECRET-MEMORY-TEXT", "SECRET-CHAT-TEXT", "mangoes", vid, "192.0.2.44"):
        assert secret not in seen
    priv = c.get("/api/me/privacy").json()
    assert priv["memory"]["items"] == 1 and priv["memoryConsent"] == 1
    conv = c.get("/api/me/conversations").json()
    assert conv["replies"] == 1 and conv["actions"]["sent"] == 1
    sysinfo = c.get("/api/me/system").json()
    assert any(e["label"] == "client_error:error" for e in sysinfo["errors7d"]["frontend"])


def test_request_metrics_keep_no_query_or_address(env):
    c = client(("192.0.2.99", 1))
    c.get("/api/health?token=SUPERSECRET")
    from app import maintenance

    maintenance.flush_requests()  # metrics are written in batches off the request path
    rows = db.q("SELECT method, route, status FROM request_log")
    assert any(r["route"] == "/api/health" and r["status"] == 200 for r in rows)
    dump = json.dumps([dict(r) for r in db.q("SELECT * FROM request_log")])
    assert "SUPERSECRET" not in dump and "192.0.2.99" not in dump


def test_db_write_helper_reports_affected_rows(env):
    pub = client(("192.0.2.45", 1))
    pub.put("/api/consent", json={"memory": True})
    assert pub.patch("/api/memory/99999", json={"text": "nope"}).status_code == 404
    assert pub.delete("/api/memory/99999").status_code == 404


# ---------------------------------------------------------------- server CLI
def test_cli_setup_and_recovery(env, monkeypatch, capsys):
    auth.remove_owner()
    db.x("DELETE FROM admin_allowlist")
    monkeypatch.setenv("SMILE_INIT_PASSWORD", "cli-test-passphrase-42")
    cli(["init", "--allow-local", "--authenticator"])
    out = capsys.readouterr().out
    assert "otpauth://totp/Smile:owner?secret=" in out and out.count("-") >= 10
    assert {e["cidr"] for e in auth.allowlist()} == {"127.0.0.1/32", "::1/128"}
    with pytest.raises(SystemExit):
        cli(["init"])  # never silently replaces an owner
    cli(["allow", "203.0.113.0/28", "--label", "office", "--hours", "2"])
    assert client(OUTSIDE).get("/api/me/status").status_code == 200
    cli(["revoke-sessions"])
    cli(["status"])
    cli(["audit", "-n", "5"])
    out = capsys.readouterr().out
    assert "office" in out and "owner_initialised" in ",".join(r[0] for r in db.q("SELECT action FROM admin_audit"))
    assert all(r["ip"] == "cli" for r in db.q("SELECT ip FROM admin_audit WHERE action IN ('owner_initialised', 'allowlist_added')"))
