"""Book the Boss for a Day.

Visitor flow: GET /api/bookings/status → POST /api/bookings/access {name} (server-side eligibility → short-lived signed
token) → POST /api/bookings (re-checked against the CURRENT settings, then again right before the email is sent).
Owner (/me, signed in + CSRF header): booking settings, SMTP settings + tests, and booking management.
"""
from __future__ import annotations

import base64
import binascii
import json
import os
import re
import secrets

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

from .. import db
from ..admin import auth
from ..admin.gate import SlidingWindow, require_csrf, require_owner
from ..security import client_ip, public_cache, rate_limit
from ..services import booking as bk

router = APIRouter()
owner = APIRouter(prefix="/api/me", dependencies=[Depends(require_csrf)])
Owner = Depends(require_owner)

MAX_FILES = 4
MAX_FILE_BYTES = 1_500_000  # per image, after the browser has resized it
MAX_TOTAL_BYTES = 3_000_000  # all images (base64 adds a third; Vercel caps request bodies at ~4.5 MB)
CATEGORIES = ("Adventure", "Coffee / Food", "Celebration", "Travel", "Help needed", "Surprise", "Just hanging out", "Other")
OWNER_STATUSES = ("new", "reviewed", "accepted", "declined")

access_per_hour = SlidingWindow(int(os.environ.get("SMILE_BOOKING_ACCESS_PER_HOUR", "30")), 3600)
submit_per_hour = SlidingWindow(int(os.environ.get("SMILE_BOOKING_SUBMITS_PER_HOUR", "6")), 3600)


def _err(status: int, code: str, message: str, **extra) -> JSONResponse:
    return JSONResponse(status_code=status, content={"code": code, "detail": message, **extra})


# ---------------------------------------------------------------- visitor
@router.get("/api/bookings/status")
def booking_status(request: Request, response: Response) -> dict:
    rate_limit(request, "api", 120)
    public_cache(response)
    cfg = bk.booking_settings()
    # never the authorized name, the recipient or anything about SMTP
    return {"enabled": cfg["enabled"], "unavailableMessage": cfg["unavailableMessage"], "ownerName": cfg["ownerName"], "categories": list(CATEGORIES),
            "limits": {"files": MAX_FILES, "fileBytes": MAX_FILE_BYTES, "totalBytes": MAX_TOTAL_BYTES}}


class AccessBody(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    website: str = Field(default="", max_length=200)  # honeypot: people never fill it


@router.post("/api/bookings/access")
def booking_access(body: AccessBody, request: Request):
    rate_limit(request, "booking_access", int(os.environ.get("SMILE_BOOKING_ACCESS_PER_MIN", "10")))
    if not access_per_hour.hit(client_ip(request)):
        return _err(429, "rate_limited", "Too many tries — please wait a little and try again.")
    if body.website:
        return _err(400, "rejected", "That didn't work. Please try again.")
    cfg = bk.booking_settings()
    if not cfg["enabled"]:
        return _err(503, "unavailable", cfg["unavailableMessage"])
    name = bk.normalize_name(body.name)
    if not name or not bk.name_is_eligible(name, cfg):
        return _err(403, "not_eligible", cfg["restrictedMessage"])
    return {"ok": True, "name": name, "token": bk.issue_access_token(name)}


class Attachment(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    contentType: str = Field(max_length=40)
    dataBase64: str = Field(max_length=2_600_000)  # real per-image and total limits are checked after decoding


class BookingBody(BaseModel):
    token: str = Field(min_length=10, max_length=400)
    idempotencyKey: str = Field(pattern=r"^[A-Za-z0-9_-]{16,64}$")
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(min_length=3, max_length=254)
    contact: str = Field(default="", max_length=200)
    subject: str = Field(min_length=1, max_length=150)
    description: str = Field(min_length=1, max_length=4000)
    category: str = Field(default="", max_length=40)
    preferredDate: str = Field(default="", max_length=10)
    preferredTime: str = Field(default="", max_length=5)
    location: str = Field(default="", max_length=200)
    attachments: list[Attachment] = Field(default_factory=list, max_length=MAX_FILES)
    website: str = Field(default="", max_length=200)  # honeypot
    elapsedMs: int = Field(default=0, ge=0)  # time spent on the form


_EMAIL = re.compile(r"^[^@\s<>\"',;]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}$")
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_TIME = re.compile(r"^\d{2}:\d{2}$")
_SIGNATURES = {"image/jpeg": (b"\xff\xd8\xff",), "image/png": (b"\x89PNG\r\n\x1a\n",), "image/webp": (b"RIFF",)}
_EXT = {"image/jpeg": (".jpg", ".jpeg"), "image/png": (".png",), "image/webp": (".webp",)}


def _clean_text(s: str, limit: int, keep_newlines: bool = False) -> str:
    s = s.replace("\r\n", "\n").replace("\r", "\n")
    s = "".join(c for c in s if c == "\n" or c == "\t" or ord(c) >= 32)
    if not keep_newlines:
        s = " ".join(s.split())
    return s.strip()[:limit]


def _validate_files(files: list[Attachment]) -> list[dict]:
    out, total = [], 0
    for f in files:
        ctype = f.contentType.lower().strip()
        if ctype == "image/jpg":
            ctype = "image/jpeg"
        if ctype not in _SIGNATURES:
            raise ValueError(f"“{f.filename}” isn't a JPG, PNG or WebP image.")
        try:
            data = base64.b64decode(f.dataBase64, validate=True)
        except (binascii.Error, ValueError) as e:
            raise ValueError(f"“{f.filename}” couldn't be read.") from e
        if not any(data.startswith(sig) for sig in _SIGNATURES[ctype]) or (ctype == "image/webp" and data[8:12] != b"WEBP"):
            raise ValueError(f"“{f.filename}” isn't really a {ctype.split('/')[1].upper()} image.")
        if len(data) > MAX_FILE_BYTES:
            raise ValueError(f"“{f.filename}” is too big (max {MAX_FILE_BYTES // 1_000_000:.1f} MB each).")
        total += len(data)
        name = re.sub(r"[^\w .()-]", "_", f.filename).strip(" .")[:120] or "image"
        if not name.lower().endswith(_EXT[ctype]):
            name += _EXT[ctype][0]
        out.append({"filename": name, "content_type": ctype, "size": len(data), "data": data})
    if total > MAX_TOTAL_BYTES:
        raise ValueError(f"The images are too big together (max {MAX_TOTAL_BYTES // 1_000_000} MB).")
    return out


def _booking_row(bid: int) -> dict:
    return dict(db.q("SELECT * FROM booking_requests WHERE id = ?", (bid,))[0])


def _attachments(bid: int, with_data: bool) -> list[dict]:
    cols = "id, filename, content_type, size, data" if with_data else "id, filename, content_type, size"
    return [dict(r) for r in db.q(f"SELECT {cols} FROM booking_attachments WHERE booking_id = ? ORDER BY id", (bid,))]


def _deliver(bid: int) -> tuple[bool, str]:
    """Send the booking email (fixed recipient). Records the outcome on the booking."""
    b = _booking_row(bid)
    files = _attachments(bid, with_data=True)
    for f in files:
        f["data"] = bytes(f["data"])
    try:
        bk.send(bk.booking_email(b, files))
    except bk.EmailError as e:
        db.x("UPDATE booking_requests SET submission_status = 'failed', email_error = ?, updated_at = ? WHERE id = ?", (str(e)[:500], bk.now(), bid))
        return False, str(e)
    db.x("UPDATE booking_requests SET submission_status = 'sent', email_error = '', sent_at = ?, updated_at = ? WHERE id = ?", (bk.now(), bk.now(), bid))
    return True, ""


def _public(b: dict) -> dict:
    return {"reference": b["reference"], "subject": b["subject"], "submittedAt": b["created_at"], "status": "submitted"}


@router.post("/api/bookings")
def create_booking(body: BookingBody, request: Request):
    rate_limit(request, "booking_submit", int(os.environ.get("SMILE_BOOKING_SUBMITS_PER_MIN", "6")))
    if body.website or body.elapsedMs and body.elapsedMs < 2500:
        return _err(400, "rejected", "That was a little too fast — please check the form and try again.")

    # the same request again (refresh / retry after a timeout)?
    prior = db.q("SELECT id, submission_status FROM booking_requests WHERE idempotency_key = ?", (body.idempotencyKey,))

    # eligibility and availability: always the CURRENT server settings, never a client flag
    ok, status, code, message = bk.check_submission_allowed(body.name, body.token)
    if not ok:
        return _err(status, code, message)

    if prior:
        bid, st = prior[0]["id"], prior[0]["submission_status"]
        if st == "sent":
            return JSONResponse(status_code=200, content={**_public(_booking_row(bid)), "duplicate": True})
        if st == "sending":
            return _err(409, "in_progress", "This request is still being sent — give it a moment.")
        # failed before: try the email again for the same request
        if not bk.smtp_settings()["configured"]:
            return _err(503, "email_not_configured", "The booking desk's email isn't set up yet. Please try again later.")
        db.x("UPDATE booking_requests SET submission_status = 'sending', updated_at = ? WHERE id = ?", (bk.now(), bid))
        sent, err = _deliver(bid)
        if not sent:
            return _err(502, "email_failed", "We couldn't deliver your request just now. Your details are still here — please try again.", retryable=True)
        return JSONResponse(status_code=201, content=_public(_booking_row(bid)))

    if not submit_per_hour.hit(client_ip(request)):
        return _err(429, "rate_limited", "That's a lot of bookings in a short time — please try again later.")
    email = body.email.strip()
    if not _EMAIL.match(email):
        return _err(422, "invalid", "Please enter a valid email address.", field="email")
    if body.category and body.category not in CATEGORIES:
        return _err(422, "invalid", "Please pick one of the categories.", field="category")
    if body.preferredDate and not _DATE.match(body.preferredDate):
        return _err(422, "invalid", "Please pick a valid date.", field="preferredDate")
    if body.preferredTime and not _TIME.match(body.preferredTime):
        return _err(422, "invalid", "Please pick a valid time.", field="preferredTime")
    subject = _clean_text(body.subject, 150)
    description = _clean_text(body.description, 4000, keep_newlines=True)
    if not subject or not description:
        return _err(422, "invalid", "Please fill in the mission and the plan.", field="subject" if not subject else "description")
    try:
        files = _validate_files(body.attachments)
    except ValueError as e:
        return _err(422, "invalid_attachment", str(e), field="attachments")
    if not bk.smtp_settings()["configured"]:
        return _err(503, "email_not_configured", "The booking desk's email isn't set up yet. Please try again later.")

    now = bk.now()
    ref = "BK-" + secrets.token_hex(3).upper() + "-" + secrets.token_hex(2).upper()
    meta = json.dumps([{"filename": f["filename"], "contentType": f["content_type"], "size": f["size"]} for f in files])
    try:
        bid = db.x(
            "INSERT INTO booking_requests (reference, idempotency_key, visitor_name, visitor_email, contact, subject, description, category, "
            "preferred_date, preferred_time, location, attachment_metadata, submission_status, owner_status, owner_note, email_error, "
            "created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'sending','new','','',?,?)",
            (ref, body.idempotencyKey, bk.normalize_name(body.name), email, _clean_text(body.contact, 200), subject, description,
             body.category, body.preferredDate, body.preferredTime, _clean_text(body.location, 200), meta, now, now),
        )
    except Exception:  # noqa: BLE001 — the same idempotency key arrived twice at once
        return _err(409, "in_progress", "This request is already being sent — give it a moment.")
    for f in files:
        db.x("INSERT INTO booking_attachments (booking_id, filename, content_type, size, data, created_at) VALUES (?,?,?,?,?,?)",
             (bid, f["filename"], f["content_type"], f["size"], f["data"], now))

    # settings may have changed while the visitor was typing: check once more right before sending
    ok, status, code, message = bk.check_submission_allowed(body.name, body.token)
    if not ok:
        db.x("DELETE FROM booking_requests WHERE id = ?", (bid,))
        return _err(status, code, message)

    sent, err = _deliver(bid)
    if not sent:
        return _err(502, "email_failed", "We couldn't deliver your request just now. Your details are still here — please try again.", retryable=True)
    return JSONResponse(status_code=201, content=_public(_booking_row(bid)))


# ---------------------------------------------------------------- owner: booking settings
class BookingSettingsBody(BaseModel):
    enabled: bool
    restricted: bool
    authorizedName: str = Field(default="", max_length=80)
    authorizedNames: list[str] = Field(default_factory=list, max_length=50)
    restrictedMessage: str = Field(default="", max_length=400)
    unavailableMessage: str = Field(default="", max_length=400)
    ownerName: str = Field(default="", max_length=60)
    chatNotify: bool | None = None


@owner.get("/settings/booking")
def get_booking_settings(s: dict = Owner) -> dict:
    return {**bk.booking_settings(), "defaults": {"authorizedName": bk.DEFAULT_AUTHORIZED_NAME, "restrictedMessage": bk.DEFAULT_RESTRICTED_MESSAGE,
                                                  "unavailableMessage": bk.DEFAULT_UNAVAILABLE_MESSAGE, "ownerName": bk.DEFAULT_OWNER_NAME}}


@owner.put("/settings/booking")
def put_booking_settings(body: BookingSettingsBody, request: Request, s: dict = Owner) -> dict:
    try:
        out = bk.save_booking_settings(body.enabled, body.restricted, body.authorizedNames or [body.authorizedName], body.restrictedMessage, body.unavailableMessage,
                                       body.ownerName, body.chatNotify)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    auth.audit(client_ip(request), "booking_settings_changed", {"enabled": body.enabled, "restricted": body.restricted})
    return out


# ---------------------------------------------------------------- owner: email (SMTP) settings
class SmtpBody(BaseModel):
    host: str = Field(min_length=1, max_length=253)
    port: int = Field(ge=1, le=65535)
    username: str = Field(default="", max_length=254)
    password: str = Field(default="", max_length=300)  # blank = keep the saved one
    encryption: str = Field(pattern=r"^(starttls|ssl|none)$")
    senderEmail: str = Field(min_length=3, max_length=254)
    senderName: str = Field(default="", max_length=80)


@owner.get("/settings/email")
def get_email_settings(s: dict = Owner) -> dict:
    return bk.smtp_settings()  # never includes the password


@owner.put("/settings/email")
def put_email_settings(body: SmtpBody, request: Request, s: dict = Owner) -> dict:
    try:
        out = bk.save_smtp_settings(body.host, body.port, body.username, body.password or None, body.encryption, body.senderEmail, body.senderName)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    except RuntimeError as e:  # no server secret to encrypt with
        raise HTTPException(status_code=500, detail=str(e)) from e
    auth.audit(client_ip(request), "smtp_settings_changed", {"host": body.host, "port": body.port, "encryption": body.encryption})
    return out


@owner.post("/settings/email/test-connection")
def smtp_test_connection(request: Request, s: dict = Owner) -> dict:
    rate_limit(request, "smtp_test", 10)
    try:
        bk.test_connection()
    except bk.EmailError as e:
        bk.record_smtp_result(False, str(e))
        raise HTTPException(status_code=502, detail=str(e)) from e
    bk.record_smtp_result(True)
    return {"ok": True, **bk.smtp_settings()}


@owner.post("/settings/email/send-test")
def smtp_send_test(request: Request, s: dict = Owner) -> dict:
    rate_limit(request, "smtp_test", 10)
    try:
        bk.send(bk.test_email())
    except bk.EmailError as e:
        bk.record_smtp_result(False, str(e))
        raise HTTPException(status_code=502, detail=str(e)) from e
    bk.record_smtp_result(True)
    auth.audit(client_ip(request), "smtp_test_email_sent")
    return {"ok": True, "sentTo": bk.OWNER_EMAIL, **bk.smtp_settings()}


class CustomEmailBody(BaseModel):
    toEmail: str = Field(min_length=3, max_length=254)
    subject: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=8000)
    templateId: str | None = Field(default=None, max_length=64)


@owner.post("/settings/email/send-custom")
def smtp_send_custom(body: CustomEmailBody, request: Request, s: dict = Owner) -> dict:
    rate_limit(request, "smtp_custom", 20)
    try:
        sent_to = bk.send_custom_email(body.toEmail, body.subject, body.body)
    except bk.EmailError as e:
        bk.record_smtp_result(False, str(e))
        raise HTTPException(status_code=502, detail=str(e)) from e
    bk.record_smtp_result(True)
    domain = sent_to.split("@", 1)[1] if "@" in sent_to else ""
    auth.audit(client_ip(request), "smtp_custom_email_sent", {"domain": domain, "template": body.templateId or "custom"})
    return {"ok": True, "sentTo": sent_to, **bk.smtp_settings()}


# ---------------------------------------------------------------- owner: bookings
def _owner_view(b: dict, files: list[dict] | None = None) -> dict:
    out = {
        "id": b["id"], "reference": b["reference"], "name": b["visitor_name"], "email": b["visitor_email"], "contact": b["contact"],
        "subject": b["subject"], "description": b["description"], "category": b["category"], "preferredDate": b["preferred_date"],
        "preferredTime": b["preferred_time"], "location": b["location"], "submissionStatus": b["submission_status"],
        "ownerStatus": b["owner_status"], "ownerNote": b["owner_note"], "emailError": b["email_error"] or None,
        "createdAt": b["created_at"], "sentAt": b["sent_at"],
        "attachments": json.loads(b["attachment_metadata"] or "[]"),
    }
    if files is not None:
        out["attachments"] = [{"id": f["id"], "filename": f["filename"], "contentType": f["content_type"], "size": f["size"]} for f in files]
    return out


@owner.get("/bookings")
def list_bookings(s: dict = Owner, status: str = Query("", max_length=16)) -> dict:
    counts = {r["owner_status"]: r["n"] for r in db.q("SELECT owner_status, COUNT(*) AS n FROM booking_requests GROUP BY owner_status")}
    where, params = ("WHERE owner_status = ?", (status,)) if status in OWNER_STATUSES else ("", ())
    rows = db.q(f"SELECT * FROM booking_requests {where} ORDER BY created_at DESC LIMIT 500", params)
    return {
        "counts": {"total": sum(counts.values()), "new": counts.get("new", 0), "pending": counts.get("new", 0) + counts.get("reviewed", 0),
                   "reviewed": counts.get("reviewed", 0), "accepted": counts.get("accepted", 0), "declined": counts.get("declined", 0)},
        "items": [_owner_view(dict(r)) for r in rows],
    }


def _get_or_404(bid: int) -> dict:
    rows = db.q("SELECT * FROM booking_requests WHERE id = ?", (bid,))
    if not rows:
        raise HTTPException(status_code=404, detail="Not found.")
    return dict(rows[0])


@owner.get("/bookings/{bid}")
def get_booking(bid: int, s: dict = Owner) -> dict:
    return _owner_view(_get_or_404(bid), _attachments(bid, with_data=False))


@owner.get("/bookings/{bid}/attachments/{aid}")
def get_booking_attachment(bid: int, aid: int, s: dict = Owner, download: bool = False) -> Response:
    rows = db.q("SELECT filename, content_type, data FROM booking_attachments WHERE id = ? AND booking_id = ?", (aid, bid))
    if not rows:
        raise HTTPException(status_code=404, detail="Not found.")
    r = rows[0]
    safe = re.sub(r'[^\w .()-]', "_", r["filename"])
    return Response(
        content=bytes(r["data"]), media_type=r["content_type"],
        headers={"Content-Disposition": f'{"attachment" if download else "inline"}; filename="{safe}"', "Cache-Control": "no-store",
                 "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src 'self'"},
    )


class BookingUpdate(BaseModel):
    ownerStatus: str | None = Field(default=None, pattern=r"^(new|reviewed|accepted|declined)$")
    ownerNote: str | None = Field(default=None, max_length=4000)


@owner.post("/bookings/{bid}")
def update_booking(bid: int, body: BookingUpdate, request: Request, s: dict = Owner) -> dict:
    _get_or_404(bid)
    if body.ownerStatus is not None:
        db.x("UPDATE booking_requests SET owner_status = ?, updated_at = ? WHERE id = ?", (body.ownerStatus, bk.now(), bid))
    if body.ownerNote is not None:  # private: never returned by any visitor endpoint
        db.x("UPDATE booking_requests SET owner_note = ?, updated_at = ? WHERE id = ?", (body.ownerNote.strip(), bk.now(), bid))
    auth.audit(client_ip(request), "booking_updated", {"id": bid, "status": body.ownerStatus, "note": body.ownerNote is not None})
    return _owner_view(_get_or_404(bid), _attachments(bid, with_data=False))


@owner.post("/bookings/{bid}/resend")
def resend_booking(bid: int, request: Request, s: dict = Owner) -> dict:
    _get_or_404(bid)
    sent, err = _deliver(bid)
    if not sent:
        raise HTTPException(status_code=502, detail=err)
    auth.audit(client_ip(request), "booking_email_resent", {"id": bid})
    return _owner_view(_get_or_404(bid), _attachments(bid, with_data=False))


# ---------------------------------------------------------------- visitor: "Notify Boss" card in the chat
class NotifyBody(BaseModel):
    sessionId: str = Field(pattern=r"^[A-Za-z0-9_-]{8,64}$")
    question: str = Field(default="", max_length=600)
    recent: list[str] = Field(default_factory=list, max_length=8)


@router.post("/api/boss/notify")
def notify_boss(body: NotifyBody, request: Request) -> dict:
    """Email the owner that someone on the Book the Boss list wants them to know something (the card's button)."""
    from ..services import boss_notify
    from ..security import visitor_id
    from .profile import name_of

    rate_limit(request, "api", 20)
    vid = visitor_id(request)
    name = name_of(vid) if vid else None
    cfg = bk.booking_settings()
    if not cfg["chatNotify"]:
        raise HTTPException(status_code=503, detail=f"Notifying {cfg['ownerName']} from the chat is switched off right now.")
    if not bk.is_listed(name, cfg):
        raise HTTPException(status_code=403, detail=cfg["restrictedMessage"])
    if boss_notify.recently_sent(name):
        return {"ok": True, "already": True, "message": f"Already sent — {cfg['ownerName']} knows you asked. 💌"}
    try:
        boss_notify.send_message(name, body.question, [m[:300] for m in body.recent])
    except Exception as e:  # noqa: BLE001 — the reason is kept for the owner in /me; the visitor gets a kind message
        import logging

        logging.getLogger("smile.bookings").warning("notify boss email failed: %s: %s", type(e).__name__, str(e)[:200])
        raise HTTPException(status_code=502, detail=f"Couldn't email {cfg['ownerName']} right now. Please try again in a little while.") from e
    return {"ok": True, "message": f"Done! {cfg['ownerName']} will get your message. 💌"}
