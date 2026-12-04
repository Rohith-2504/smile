"""Book Boss for a Day: name check, availability, SMTP email (fake server), owner settings and management."""
import base64
import email
import json
import secrets
from email import policy

import pytest

from app import db
from app.routes import bookings as routes
from app.services import booking as bk

from .smtp_sink import SmtpSink
from .test_admin import H, LOCAL, client, env, login  # noqa: F401  (env is a fixture)

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPG = b"\xff\xd8\xff\xe0" + b"\x00" * 64


@pytest.fixture()
def sink(env, monkeypatch):
    monkeypatch.setenv("SMILE_SETTINGS_KEY", "test-settings-key-" + "x" * 20)
    routes.access_per_hour.clear()
    routes.submit_per_hour.clear()
    s = SmtpSink(password="app-pass-123").start()
    bk.save_smtp_settings("127.0.0.1", s.port, "bookings@example.com", "app-pass-123", "none", "bookings@example.com", "Smile Bookings")
    yield s
    s.stop()


def visitor():
    return client(LOCAL)


def access(c, name):
    return c.post("/api/bookings/access", json={"name": name})


def form(token, name="Anitha", **kw):
    body = {
        "token": token, "idempotencyKey": secrets.token_hex(12), "name": name, "email": "anitha@example.com",
        "subject": "Biryani mission", "description": "Let's get biryani <b>this</b> Saturday!\nBring appetite.",
        "category": "Coffee / Food", "preferredDate": "2026-12-12", "preferredTime": "19:30", "location": "Paradise, Hyderabad",
        "attachments": [], "elapsedMs": 9000,
    }
    body.update(kw)
    return body


def counts():
    return db.q("SELECT COUNT(*) FROM booking_requests")[0][0]


# ---------------------------------------------------------------- name check
def test_status_never_reveals_the_name_or_the_recipient(sink):
    r = visitor().get("/api/bookings/status").json()
    assert r["enabled"] is True and "Anitha" not in json.dumps(r) and bk.OWNER_EMAIL not in json.dumps(r)


@pytest.mark.parametrize("name", ["Anitha", "anitha", "ANITHA", "  Anitha  ", " aNiThA\t"])
def test_anitha_in_any_case_is_accepted(sink, name):
    r = access(visitor(), name)
    assert r.status_code == 200 and r.json()["token"]


@pytest.mark.parametrize("name", ["Ravi", "Anithaa", "Anita", "Anitha Rao", "x"])
def test_other_names_are_refused_in_restricted_mode(sink, name):
    r = access(visitor(), name)
    assert r.status_code == 403 and r.json()["detail"] == bk.DEFAULT_RESTRICTED_MESSAGE
    assert "token" not in r.json()


def test_any_name_works_when_restriction_is_off(sink):
    bk.save_booking_settings(True, False, "Anitha", "", "")
    assert access(visitor(), "Ravi").status_code == 200


def test_everything_is_blocked_when_unavailable(sink):
    bk.save_booking_settings(False, True, "Anitha", "", "")
    r = access(visitor(), "Anitha")
    assert r.status_code == 503 and r.json()["detail"] == bk.DEFAULT_UNAVAILABLE_MESSAGE


def test_owner_can_change_the_name_and_message(sink):
    bk.save_booking_settings(True, True, "  Meena  ", "Not on the list today!", "")
    assert access(visitor(), "meena").status_code == 200
    r = access(visitor(), "Anitha")
    assert r.status_code == 403 and r.json()["detail"] == "Not on the list today!"


# ---------------------------------------------------------------- submitting
def test_full_booking_reaches_the_owner_by_email(sink):
    c = visitor()
    tok = access(c, "anitha").json()["token"]
    b64 = base64.b64encode(PNG).decode()
    r = c.post("/api/bookings", json=form(tok, "anitha", attachments=[{"filename": "plan.png", "contentType": "image/png", "dataBase64": b64}]))
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["reference"].startswith("BK-") and out["status"] == "submitted" and "owner" not in json.dumps(out).lower()
    assert len(sink.messages) == 1
    m = sink.messages[0]
    assert m["to"] == [bk.OWNER_EMAIL] and m["from"] == "bookings@example.com" and m["auth"] == "bookings@example.com"
    msg = email.message_from_bytes(m["data"], policy=policy.default)
    assert msg["Subject"] == "[Smile Booking Request] Biryani mission"
    html = msg.get_body(("html",)).get_content()
    assert "A Little Something Has Been" in html and "Booked!" in html and "Hey Boss!" in html
    assert "Here's what anitha has planned:" in html and "Biryani mission" in html
    assert "&lt;b&gt;this&lt;/b&gt;" in html and "<b>this</b>" not in html  # visitor text escaped
    assert 'src="cid:' in html  # thumbnail shown inside the email
    inline = [p for p in msg.walk() if p.get("Content-ID")]
    assert len(inline) == 1 and inline[0].get_content_type() == "image/png"
    assert [p.get_filename() for p in msg.iter_attachments()] == ["plan.png"]  # and attached for download
    row = db.q("SELECT submission_status, visitor_name FROM booking_requests")[0]
    assert row["submission_status"] == "sent" and row["visitor_name"] == "anitha"


def test_direct_api_calls_cannot_bypass_the_rules(sink):
    c = visitor()
    good = access(c, "Anitha").json()["token"]
    for tok, name in (("b1.9999999999.UmF2aQ.forged-signature-xx", "Ravi"), (good, "Ravi"), ("not-a-token-at-all", "Anitha")):
        r = c.post("/api/bookings", json=form(tok, name))
        assert r.status_code == 403, (tok, name)
    assert counts() == 0 and sink.messages == []


def test_turning_restriction_on_mid_session_is_enforced(sink):
    bk.save_booking_settings(True, False, "Anitha", "", "")
    c = visitor()
    tok = access(c, "Ravi").json()["token"]  # allowed while the desk was open to everyone
    bk.save_booking_settings(True, True, "Anitha", "", "")
    assert c.post("/api/bookings", json=form(tok, "Ravi")).status_code == 403
    assert counts() == 0 and sink.messages == []


def test_closing_the_desk_mid_session_is_enforced(sink):
    c = visitor()
    tok = access(c, "Anitha").json()["token"]
    bk.save_booking_settings(False, True, "Anitha", "", "")
    r = c.post("/api/bookings", json=form(tok))
    assert r.status_code == 503 and r.json()["code"] == "unavailable"
    assert counts() == 0 and sink.messages == []


def test_smtp_failure_is_honest_and_retry_is_safe(sink):
    c = visitor()
    tok = access(c, "Anitha").json()["token"]
    body = form(tok)
    sink.fail = True
    r = c.post("/api/bookings", json=body)
    assert r.status_code == 502 and r.json()["retryable"] is True and "reference" not in r.json()
    assert db.q("SELECT submission_status FROM booking_requests")[0][0] == "failed"
    sink.fail = False
    r = c.post("/api/bookings", json=body)  # same idempotency key: same request, emailed now
    assert r.status_code == 201 and counts() == 1 and len(sink.messages) == 1


def test_resubmitting_after_success_does_not_duplicate(sink):
    c = visitor()
    body = form(access(c, "Anitha").json()["token"])
    first = c.post("/api/bookings", json=body).json()
    again = c.post("/api/bookings", json=body)
    assert again.status_code == 200 and again.json()["reference"] == first["reference"] and again.json()["duplicate"] is True
    assert counts() == 1 and len(sink.messages) == 1


@pytest.mark.parametrize(
    "att,why",
    [
        ({"filename": "x.gif", "contentType": "image/gif", "dataBase64": base64.b64encode(b"GIF89a").decode()}, "JPG, PNG or WebP"),
        ({"filename": "x.png", "contentType": "image/png", "dataBase64": base64.b64encode(JPG).decode()}, "isn't really"),
        ({"filename": "x.png", "contentType": "image/png", "dataBase64": base64.b64encode(PNG + b"0" * 1_600_000).decode()}, "too big"),
        ({"filename": "x.png", "contentType": "image/png", "dataBase64": "@@@not-base64@@@"}, "couldn't be read"),
    ],
)
def test_bad_attachments_are_refused_server_side(sink, att, why):
    c = visitor()
    r = c.post("/api/bookings", json=form(access(c, "Anitha").json()["token"], attachments=[att]))
    assert r.status_code == 422 and why in r.json()["detail"]
    assert counts() == 0 and sink.messages == []


def test_spam_honeypot_and_validation(sink):
    c = visitor()
    tok = access(c, "Anitha").json()["token"]
    assert c.post("/api/bookings", json=form(tok, website="http://spam")).status_code == 400
    assert c.post("/api/bookings", json=form(tok, elapsedMs=300)).status_code == 400
    assert c.post("/api/bookings", json=form(tok, email="not-an-email")).status_code == 422
    assert c.post("/api/bookings", json=form(tok, category="Bank heist")).status_code == 422
    assert counts() == 0 and sink.messages == []


def test_not_configured_email_is_a_clear_error(env, monkeypatch):
    monkeypatch.setenv("SMILE_SETTINGS_KEY", "k" * 30)
    routes.submit_per_hour.clear()
    c = visitor()
    r = c.post("/api/bookings", json=form(access(c, "Anitha").json()["token"]))
    assert r.status_code == 503 and r.json()["code"] == "email_not_configured" and counts() == 0


# ---------------------------------------------------------------- owner
def test_visitors_cannot_touch_owner_settings(sink):
    v = visitor()
    for method, path, body in (("put", "/api/me/settings/booking", {"enabled": True, "restricted": False, "authorizedName": "Ravi"}),
                               ("put", "/api/me/settings/email", {"host": "evil.com", "port": 25, "encryption": "ssl", "senderEmail": "a@b.co"}),
                               ("get", "/api/me/bookings", None), ("get", "/api/me/settings/email", None)):
        r = getattr(v, method)(path, json=body, headers=H) if body else getattr(v, method)(path, headers=H)
        assert r.status_code == 401, path
    assert v.put("/api/me/settings/booking", json={"enabled": True, "restricted": False, "authorizedName": "Ravi"}).status_code == 403  # no CSRF header
    assert bk.booking_settings()["restricted"] is True and bk.booking_settings()["authorizedName"] == "Anitha"


def test_owner_booking_settings(sink, env):
    o = client(LOCAL)
    login(o, env)
    g = o.get("/api/me/settings/booking", headers=H).json()
    assert g["enabled"] and g["restricted"] and g["authorizedName"] == "Anitha"
    assert o.put("/api/me/settings/booking", json={"enabled": True, "restricted": True, "authorizedName": "1234"}, headers=H).status_code == 422
    r = o.put("/api/me/settings/booking", json={"enabled": True, "restricted": True, "authorizedName": " Sita ", "restrictedMessage": ""}, headers=H).json()
    assert r["authorizedName"] == "Sita" and r["restrictedMessage"] == bk.DEFAULT_RESTRICTED_MESSAGE and r["updatedAt"]
    assert access(visitor(), "sita").status_code == 200 and access(visitor(), "Anitha").status_code == 403
    # the owner's display name: "Boss" by default, settable from /me, shown on the public booking page
    assert g["ownerName"] == "Boss" and visitor().get("/api/bookings/status").json()["ownerName"] == "Boss"
    r = o.put("/api/me/settings/booking", json={"enabled": True, "restricted": True, "authorizedName": "Sita", "ownerName": " Big  Boss "}, headers=H).json()
    assert r["ownerName"] == "Big Boss" and visitor().get("/api/bookings/status").json()["ownerName"] == "Big Boss"
    assert o.put("/api/me/settings/booking", json={"enabled": True, "restricted": True, "authorizedName": "Sita", "ownerName": "<b>"}, headers=H).status_code == 422
    r = o.put("/api/me/settings/booking", json={"enabled": True, "restricted": True, "authorizedName": "Sita"}, headers=H).json()
    assert r["ownerName"] == "Big Boss"  # left blank: kept


def test_owner_smtp_settings_keep_the_password_secret(sink, env):
    o = client(LOCAL)
    login(o, env)
    g = o.get("/api/me/settings/email", headers=H).json()
    assert g["passwordSet"] is True and "password" not in g and g["recipient"] == bk.OWNER_EMAIL
    stored = db.q("SELECT value FROM settings WHERE key = 'smtp.password_enc'")[0][0]
    assert "app-pass-123" not in stored and stored.startswith("v1:")
    # saving without a password keeps the old one
    body = {"host": "127.0.0.1", "port": sink.port, "username": "bookings@example.com", "password": "", "encryption": "none",
            "senderEmail": "bookings@example.com", "senderName": "Smile"}
    assert o.put("/api/me/settings/email", json=body, headers=H).status_code == 200
    assert o.post("/api/me/settings/email/test-connection", headers=H).json()["lastTestOkAt"]
    r = o.post("/api/me/settings/email/send-test", headers=H)
    assert r.status_code == 200 and sink.messages[-1]["to"] == [bk.OWNER_EMAIL]
    # owner can also compose and send an email to any entered recipient email ID
    rc = o.post(
        "/api/me/settings/email/send-custom",
        json={"toEmail": "ananya@example.com", "subject": "Hello Ananya", "body": "Just checking in on you!", "templateId": "friend_check_in"},
        headers=H,
    )
    assert rc.status_code == 200 and rc.json()["sentTo"] == "ananya@example.com"
    assert sink.messages[-1]["to"] == ["ananya@example.com"]
    assert b"Hello Ananya" in sink.messages[-1]["data"]
    assert o.post("/api/me/settings/email/send-custom", json={"toEmail": "not-an-email", "subject": "Hi", "body": "Body"}, headers=H).status_code == 502
    # cleartext SMTP to a remote host is refused
    assert o.put("/api/me/settings/email", json={**body, "host": "smtp.gmail.com"}, headers=H).status_code == 422
    # a wrong password gives a clear error
    o.put("/api/me/settings/email", json={**body, "password": "wrong"}, headers=H)
    r = o.post("/api/me/settings/email/test-connection", headers=H)
    assert r.status_code == 502 and "rejected the username or password" in r.json()["detail"]


def test_owner_manages_bookings_and_notes_stay_private(sink, env):
    c = visitor()
    b64 = base64.b64encode(PNG).decode()
    ref = c.post("/api/bookings", json=form(access(c, "Anitha").json()["token"], attachments=[
        {"filename": "map.png", "contentType": "image/png", "dataBase64": b64}])).json()["reference"]
    o = client(LOCAL)
    login(o, env)
    lst = o.get("/api/me/bookings", headers=H).json()
    assert lst["counts"]["total"] == 1 and lst["counts"]["new"] == 1 and lst["items"][0]["reference"] == ref
    bid = lst["items"][0]["id"]
    d = o.get(f"/api/me/bookings/{bid}", headers=H).json()
    assert d["subject"] == "Biryani mission" and d["attachments"][0]["filename"] == "map.png"
    img = o.get(f"/api/me/bookings/{bid}/attachments/{d['attachments'][0]['id']}?download=true", headers=H)
    assert img.status_code == 200 and img.content == PNG and "attachment" in img.headers["content-disposition"]
    u = o.post(f"/api/me/bookings/{bid}", json={"ownerStatus": "accepted", "ownerNote": "Saturday works!"}, headers=H).json()
    assert u["ownerStatus"] == "accepted" and u["ownerNote"] == "Saturday works!"
    assert o.get("/api/me/bookings", headers=H).json()["counts"]["accepted"] == 1
    # no visitor endpoint ever returns the owner's note
    for path in ("/api/bookings/status",):
        assert "Saturday works" not in c.get(path).text
