"""Book Rohith / Boss for a Day — settings, eligibility, SMTP email.

- Booking settings (availability, name restriction, authorized name, messages) and SMTP settings live in the
  `settings` table; the SMTP password is encrypted at rest (AES-GCM) and never returned by any API.
- The recipient is fixed on the server (OWNER_EMAIL) — visitors can't change it and it is never sent to the browser.
- The name check is an eligibility check, not identity verification. Passing it gives a short-lived signed access
  token; every submission re-checks the CURRENT settings on the server (and again right before sending).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import html
import os
import re
import smtplib
import ssl
import time
import unicodedata
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import formataddr, make_msgid

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .. import db

OWNER_EMAIL = "rohithreddy.ai.dev@gmail.com"

DEFAULT_AUTHORIZED_NAME = "Anitha"
DEFAULT_RESTRICTED_MESSAGE = "Oops! This booking desk has a very exclusive guest list. 😂"
DEFAULT_UNAVAILABLE_MESSAGE = "The Boss is currently unavailable for bookings. Please check again later!"
ACCESS_TOKEN_SECONDS = 2 * 3600

ENCRYPTIONS = ("starttls", "ssl", "none")
_LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


# ---------------------------------------------------------------- settings storage
def _get_many(prefix: str) -> dict[str, str]:
    return {r["key"]: r["value"] for r in db.q("SELECT key, value FROM settings WHERE key LIKE ?", (prefix + "%",))}


def _put(values: dict[str, str]) -> None:
    ts = now()
    for k, v in values.items():
        db.x(
            "INSERT INTO settings (key, value, updated_at) VALUES (?,?,?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            (k, v, ts),
        )


def _secret() -> str:
    """A server-only secret for encryption and signing. Prefer a dedicated SMILE_SETTINGS_KEY."""
    for k in ("SMILE_SETTINGS_KEY", "SMILE_SESSION_SECRET", "SMILE_ADMIN_PASSWORD_HASH", "SMILE_ADMIN_PASSWORD"):
        v = os.environ.get(k, "").strip()
        if v:
            return v
    raise RuntimeError("No server secret: set SMILE_SETTINGS_KEY in the hosting settings.")


def _key(purpose: str) -> bytes:
    return hashlib.sha256(f"smile-{purpose}|{_secret()}".encode()).digest()


def encrypt(text: str) -> str:
    nonce = os.urandom(12)
    ct = AESGCM(_key("settings")).encrypt(nonce, text.encode(), b"smtp-password")
    return "v1:" + base64.urlsafe_b64encode(nonce + ct).decode()


def decrypt(blob: str) -> str:
    raw = base64.urlsafe_b64decode(blob.removeprefix("v1:").encode())
    return AESGCM(_key("settings")).decrypt(raw[:12], raw[12:], b"smtp-password").decode()


# ---------------------------------------------------------------- booking settings
def normalize_name(raw: str) -> str:
    """Trim, collapse spaces, Unicode-normalize. Comparison uses casefold() on top of this."""
    return " ".join(unicodedata.normalize("NFC", raw or "").split())


def booking_settings() -> dict:
    s = _get_many("booking.")
    return {
        "enabled": s.get("booking.enabled", "1") == "1",
        "restricted": s.get("booking.restricted", "1") == "1",
        "authorizedName": s.get("booking.authorized_name") or DEFAULT_AUTHORIZED_NAME,
        "restrictedMessage": s.get("booking.restricted_message") or DEFAULT_RESTRICTED_MESSAGE,
        "unavailableMessage": s.get("booking.unavailable_message") or DEFAULT_UNAVAILABLE_MESSAGE,
        "updatedAt": s.get("booking.updated_at"),
    }


def save_booking_settings(enabled: bool, restricted: bool, authorized_name: str, restricted_message: str, unavailable_message: str) -> dict:
    name = normalize_name(authorized_name)
    if not (1 <= len(name) <= 60) or not any(unicodedata.category(c)[0] == "L" for c in name):
        raise ValueError("The authorized name needs at least one letter (60 characters at most).")
    if any(not (unicodedata.category(c)[0] in "LM" or c in " '-.") for c in name):
        raise ValueError("The authorized name can only contain letters, spaces, apostrophes, hyphens and dots.")
    msg = " ".join((restricted_message or "").split())[:300] or DEFAULT_RESTRICTED_MESSAGE
    unavailable = " ".join((unavailable_message or "").split())[:300] or DEFAULT_UNAVAILABLE_MESSAGE
    _put({
        "booking.enabled": "1" if enabled else "0",
        "booking.restricted": "1" if restricted else "0",
        "booking.authorized_name": name,
        "booking.restricted_message": msg,
        "booking.unavailable_message": unavailable,
        "booking.updated_at": now(),
    })
    return booking_settings()


def name_is_eligible(name: str, cfg: dict | None = None) -> bool:
    cfg = cfg or booking_settings()
    if not cfg["restricted"]:
        return bool(normalize_name(name))
    return normalize_name(name).casefold() == normalize_name(cfg["authorizedName"]).casefold()


# ---------------------------------------------------------------- signed access token (after passing the name check)
def issue_access_token(name: str) -> str:
    exp = int(time.time()) + ACCESS_TOKEN_SECONDS
    n = base64.urlsafe_b64encode(normalize_name(name).casefold().encode()).decode().rstrip("=")
    payload = f"b1.{exp}.{n}"
    sig = base64.urlsafe_b64encode(hmac.new(_key("booking-access"), payload.encode(), hashlib.sha256).digest()[:24]).decode()
    return f"{payload}.{sig}"


def token_name(token: str) -> str | None:
    """The (casefolded) name the token was issued for, or None if invalid / expired."""
    try:
        ver, exp, n, sig = (token or "").split(".")
    except ValueError:
        return None
    payload = f"{ver}.{exp}.{n}"
    good = base64.urlsafe_b64encode(hmac.new(_key("booking-access"), payload.encode(), hashlib.sha256).digest()[:24]).decode()
    if ver != "b1" or not hmac.compare_digest(sig, good):
        return None
    try:
        if int(exp) < time.time():
            return None
        return base64.urlsafe_b64decode(n + "=" * (-len(n) % 4)).decode()
    except (ValueError, UnicodeDecodeError):
        return None


def check_submission_allowed(name: str, token: str) -> tuple[bool, int, str, str]:
    """(ok, http_status, code, message) — always against the CURRENT settings."""
    cfg = booking_settings()
    if not cfg["enabled"]:
        return False, 503, "unavailable", cfg["unavailableMessage"]
    tname = token_name(token)
    if tname is None:
        return False, 403, "access_expired", "Please enter your name again to open the booking desk."
    if tname != normalize_name(name).casefold():
        return False, 403, "not_eligible", cfg["restrictedMessage"]
    if not name_is_eligible(name, cfg):
        return False, 403, "not_eligible", cfg["restrictedMessage"]
    return True, 200, "ok", ""


# ---------------------------------------------------------------- SMTP settings
def smtp_settings(include_password: bool = False) -> dict:
    s = _get_many("smtp.")
    out = {
        "host": s.get("smtp.host", ""),
        "port": int(s.get("smtp.port") or 587),
        "username": s.get("smtp.username", ""),
        "encryption": s.get("smtp.encryption", "starttls"),
        "senderEmail": s.get("smtp.sender_email", ""),
        "senderName": s.get("smtp.sender_name", "Smile ✿ Bookings"),
        "passwordSet": bool(s.get("smtp.password_enc")),
        "lastTestOkAt": s.get("smtp.last_test_ok_at"),
        "lastError": s.get("smtp.last_error") or None,
        "updatedAt": s.get("smtp.updated_at"),
        "recipient": OWNER_EMAIL,
    }
    out["configured"] = bool(out["host"] and out["senderEmail"])
    if include_password:
        enc = s.get("smtp.password_enc", "")
        try:
            out["password"] = decrypt(enc) if enc else ""
        except Exception:  # noqa: BLE001 — key changed (e.g. the admin password changed): ask to re-enter
            out["password"] = None
    return out


_EMAIL = re.compile(r"^[^@\s<>\"']{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}$")
_HOST = re.compile(r"^[A-Za-z0-9.-]{1,253}$")


def save_smtp_settings(host: str, port: int, username: str, password: str | None, encryption: str, sender_email: str, sender_name: str) -> dict:
    host = (host or "").strip()
    if not _HOST.match(host):
        raise ValueError("Enter a valid SMTP host, e.g. smtp.gmail.com.")
    if not (1 <= int(port) <= 65535):
        raise ValueError("The port must be between 1 and 65535.")
    if encryption not in ENCRYPTIONS:
        raise ValueError("Encryption must be TLS (STARTTLS), SSL or none.")
    if encryption == "none" and host not in _LOCAL_HOSTS:
        raise ValueError("Unencrypted SMTP is only allowed for a mail server on this machine. Use TLS or SSL.")
    sender_email = (sender_email or "").strip()
    if not _EMAIL.match(sender_email):
        raise ValueError("Enter a valid sender email address.")
    values = {
        "smtp.host": host,
        "smtp.port": str(int(port)),
        "smtp.username": (username or "").strip()[:254],
        "smtp.encryption": encryption,
        "smtp.sender_email": sender_email,
        "smtp.sender_name": " ".join((sender_name or "").split())[:80] or "Smile ✿ Bookings",
        "smtp.updated_at": now(),
    }
    if password:  # blank = keep the saved one
        values["smtp.password_enc"] = encrypt(password)
    _put(values)
    return smtp_settings()


def record_smtp_result(ok: bool, error: str = "") -> None:
    if ok:
        _put({"smtp.last_test_ok_at": now(), "smtp.last_error": ""})
    else:
        _put({"smtp.last_error": error[:300]})


class EmailError(Exception):
    pass


def _connect(cfg: dict) -> smtplib.SMTP:
    if not cfg["configured"]:
        raise EmailError("Booking email isn't set up yet.")
    if cfg.get("password") is None:
        raise EmailError("The saved SMTP password can't be read any more (the server key changed). Re-enter it in /me.")
    ctx = ssl.create_default_context()
    try:
        if cfg["encryption"] == "ssl":
            s: smtplib.SMTP = smtplib.SMTP_SSL(cfg["host"], cfg["port"], timeout=20, context=ctx)
        else:
            s = smtplib.SMTP(cfg["host"], cfg["port"], timeout=20)
            s.ehlo()
            if cfg["encryption"] == "starttls":
                s.starttls(context=ctx)
                s.ehlo()
        if cfg["username"]:
            s.login(cfg["username"], cfg.get("password") or "")
        return s
    except smtplib.SMTPAuthenticationError as e:
        raise EmailError("The mail server rejected the username or password (for Gmail use an App Password).") from e
    except (smtplib.SMTPException, OSError) as e:
        raise EmailError(f"Couldn't connect to the mail server: {type(e).__name__}: {str(e)[:160]}") from e


def test_connection() -> None:
    cfg = smtp_settings(include_password=True)
    s = _connect(cfg)
    try:
        s.noop()
    finally:
        try:
            s.quit()
        except Exception:  # noqa: BLE001
            pass


def send(msg: EmailMessage) -> None:
    """Send to OWNER_EMAIL through the configured account. Raises EmailError."""
    cfg = smtp_settings(include_password=True)
    msg["From"] = formataddr((cfg["senderName"], cfg["senderEmail"]))
    msg["To"] = OWNER_EMAIL
    msg["Message-ID"] = make_msgid(domain="smile.local")
    s = _connect(cfg)
    try:
        refused = s.send_message(msg, from_addr=cfg["senderEmail"], to_addrs=[OWNER_EMAIL])
        if refused:
            raise EmailError("The mail server refused the recipient.")
    except smtplib.SMTPException as e:
        raise EmailError(f"The mail server didn't accept the message: {str(e)[:160]}") from e
    finally:
        try:
            s.quit()
        except Exception:  # noqa: BLE001
            pass


# ---------------------------------------------------------------- email content
def _one_line(s: str, limit: int = 160) -> str:
    return " ".join((s or "").split())[:limit]


def booking_email(b: dict, attachments: list[dict]) -> EmailMessage:
    """b: the stored booking (snake_case columns). Every visitor value is escaped before it goes into HTML."""
    e = lambda v: html.escape(v or "—")  # noqa: E731
    msg = EmailMessage()
    msg["Subject"] = f"[Smile Booking Request] {_one_line(b['subject'], 150)}"
    msg["Reply-To"] = formataddr((_one_line(b["visitor_name"], 80), b["visitor_email"]))
    rows = [
        ("From", f"{b['visitor_name']} <{b['visitor_email']}>"),
        ("Other contact", b.get("contact") or ""),
        ("Category", b.get("category") or ""),
        ("Preferred date", b.get("preferred_date") or ""),
        ("Preferred time", b.get("preferred_time") or ""),
        ("Location", b.get("location") or ""),
        ("Attachments", ", ".join(a["filename"] for a in attachments) or "none"),
        ("Submitted", b["created_at"]),
        ("Reference", b["reference"]),
    ]
    text = [f"Someone wants to book the Boss!\n\n{b['subject']}\n", b["description"], ""]
    text += [f"{k}: {v or '—'}" for k, v in rows]
    text.append("\nThis is a booking REQUEST only — nothing is confirmed until you reply. Reply to this email to answer the visitor.")
    msg.set_content("\n".join(text))
    desc = e(b["description"]).replace("\n", "<br>")
    table = "".join(
        f'<tr><td style="padding:8px 12px;color:#8a7a70;font-size:13px;white-space:nowrap;vertical-align:top">{html.escape(k)}</td>'
        f'<td style="padding:8px 12px;color:#38302e;font-size:14px">{e(v)}</td></tr>'
        for k, v in rows
    )
    msg.add_alternative(
        f"""<!doctype html><html><body style="margin:0;background:#f6efe6;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6efe6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fffcf8;border-radius:18px;overflow:hidden;border:1px solid #e9ddd0">
<tr><td style="background:#38302e;color:#fffcf8;padding:22px 24px">
<div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.8">Smile ✿ booking desk</div>
<div style="font-size:22px;font-weight:700;margin-top:6px">Someone wants to book the Boss! 🎉</div></td></tr>
<tr><td style="padding:22px 24px 6px">
<div style="font-size:12px;color:#8a7a70;text-transform:uppercase;letter-spacing:.06em">The mission</div>
<div style="font-size:20px;font-weight:700;color:#38302e;margin-top:4px">{e(b['subject'])}</div>
<div style="margin-top:14px;padding:14px 16px;background:#f6efe6;border-radius:12px;color:#38302e;font-size:15px;line-height:1.55">{desc}</div>
</td></tr>
<tr><td style="padding:10px 12px 4px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">{table}</table></td></tr>
<tr><td style="padding:14px 24px 22px;color:#8a7a70;font-size:12px;line-height:1.5">
This is a booking <b>request</b> only — nothing is confirmed until you reply. Reply to this email to answer {e(b['visitor_name'])}.
Manage it in /me → Bookings.</td></tr>
</table></td></tr></table></body></html>""",
        subtype="html",
    )
    for a in attachments:
        maintype, subtype = a["content_type"].split("/", 1)
        msg.add_attachment(a["data"], maintype=maintype, subtype=subtype, filename=a["filename"])
    return msg


def test_email() -> EmailMessage:
    msg = EmailMessage()
    msg["Subject"] = "[Smile Booking Request] Test email from /me ✿"
    msg.set_content("This is a test from Smile's booking desk. If you can read this, booking emails will reach you. 🎉")
    return msg
