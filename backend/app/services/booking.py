"""Book the Boss for a Day — settings, eligibility, SMTP email.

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
import json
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
DEFAULT_OWNER_NAME = "Boss"
DEFAULT_RESTRICTED_MESSAGE = "Oops! This booking desk has a very exclusive guest list. 😂"
DEFAULT_UNAVAILABLE_MESSAGE = "The Boss is currently unavailable for bookings. Please check again later!"
ACCESS_TOKEN_SECONDS = 2 * 3600
MAX_AUTHORIZED_NAMES = 25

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


def _stored_names(s: dict[str, str]) -> list[str]:
    """The authorized names (newer JSON list, else the older single name, else the default)."""
    try:
        names = [n for n in json.loads(s.get("booking.authorized_names") or "[]") if isinstance(n, str) and n.strip()]
    except ValueError:
        names = []
    return names or [s.get("booking.authorized_name") or DEFAULT_AUTHORIZED_NAME]


def _check_name(raw: str) -> str:
    name = normalize_name(raw)
    if not (1 <= len(name) <= 60) or not any(unicodedata.category(c)[0] == "L" for c in name):
        raise ValueError("Each authorized name needs at least one letter (60 characters at most).")
    if any(not (unicodedata.category(c)[0] in "LM" or c in " '-.") for c in name):
        raise ValueError("Authorized names can only contain letters, spaces, apostrophes, hyphens and dots.")
    return name


def booking_settings() -> dict:
    s = _get_many("booking.")
    names = _stored_names(s)
    return {
        "enabled": s.get("booking.enabled", "1") == "1",
        "restricted": s.get("booking.restricted", "1") == "1",
        "chatNotify": s.get("booking.chat_notify", "1") == "1",  # listed people can notify the owner from the chat
        "authorizedName": names[0],
        "authorizedNames": names,
        "restrictedMessage": s.get("booking.restricted_message") or DEFAULT_RESTRICTED_MESSAGE,
        "unavailableMessage": s.get("booking.unavailable_message") or DEFAULT_UNAVAILABLE_MESSAGE,
        "ownerName": s.get("booking.owner_name") or DEFAULT_OWNER_NAME,
        "updatedAt": s.get("booking.updated_at"),
    }


def save_booking_settings(enabled: bool, restricted: bool, authorized_names: str | list[str], restricted_message: str, unavailable_message: str,
                          owner_name: str = "", chat_notify: bool | None = None) -> dict:
    raw = [authorized_names] if isinstance(authorized_names, str) else list(authorized_names or [])
    names: list[str] = []
    for n in raw:
        if not normalize_name(n):
            continue
        clean = _check_name(n)
        if clean.casefold() not in {x.casefold() for x in names}:
            names.append(clean)
    if not names:
        raise ValueError("Add at least one authorized name.")
    if len(names) > MAX_AUTHORIZED_NAMES:
        raise ValueError(f"You can add up to {MAX_AUTHORIZED_NAMES} names.")
    msg = " ".join((restricted_message or "").split())[:300] or DEFAULT_RESTRICTED_MESSAGE
    unavailable = " ".join((unavailable_message or "").split())[:300] or DEFAULT_UNAVAILABLE_MESSAGE
    owner = normalize_name(owner_name)[:40] or booking_settings()["ownerName"]
    if any(c in owner for c in "<>{}\r\n"):
        raise ValueError("Your display name can't contain < > { } or line breaks.")
    _put({
        "booking.owner_name": owner,
        "booking.enabled": "1" if enabled else "0",
        "booking.restricted": "1" if restricted else "0",
        "booking.chat_notify": "1" if (booking_settings()["chatNotify"] if chat_notify is None else chat_notify) else "0",
        "booking.authorized_name": names[0],
        "booking.authorized_names": json.dumps(names, ensure_ascii=False),
        "booking.restricted_message": msg,
        "booking.unavailable_message": unavailable,
        "booking.updated_at": now(),
    })
    return booking_settings()


def name_is_eligible(name: str, cfg: dict | None = None) -> bool:
    cfg = cfg or booking_settings()
    if not cfg["restricted"]:
        return bool(normalize_name(name))
    return is_listed(name, cfg)


def is_listed(name: str | None, cfg: dict | None = None) -> bool:
    """Is this name one of the authorized names (case and extra spaces ignored)?"""
    cfg = cfg or booking_settings()
    n = normalize_name(name or "").casefold()
    return bool(n) and any(n == normalize_name(a).casefold() for a in cfg["authorizedNames"])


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


def send(msg: EmailMessage, to_email: str | None = None) -> None:
    """Send through the configured SMTP account (defaults to OWNER_EMAIL). Raises EmailError."""
    cfg = smtp_settings(include_password=True)
    target = (to_email or OWNER_EMAIL).strip()
    if not target or "@" not in target or any(c in target for c in "\r\n"):
        raise EmailError("Enter a valid recipient email address.")
    msg["From"] = formataddr((cfg["senderName"], cfg["senderEmail"]))
    msg["To"] = target
    msg["Message-ID"] = make_msgid(domain="smile.local")
    s = _connect(cfg)
    try:
        refused = s.send_message(msg, from_addr=cfg["senderEmail"], to_addrs=[target])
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


def _site_url() -> str:
    """Public address of the site, for the dashboard button (SMILE_PUBLIC_URL, else Vercel's production URL)."""
    u = os.environ.get("SMILE_PUBLIC_URL", "").strip().rstrip("/")
    if u:
        return u
    host = os.environ.get("VERCEL_PROJECT_PRODUCTION_URL", "").strip()
    return f"https://{host}" if host else ""


def _pretty_date(d: str) -> str:
    try:
        return datetime.strptime(d, "%Y-%m-%d").strftime("%a, %-d %b %Y") if os.name != "nt" else datetime.strptime(d, "%Y-%m-%d").strftime("%a, %#d %b %Y")
    except ValueError:
        return d


def _pretty_time(t: str) -> str:
    try:
        return datetime.strptime(t, "%H:%M").strftime("%I:%M %p").lstrip("0")
    except ValueError:
        return t


# colours from the Smile email design
_INK, _MUTED, _ORANGE, _CREAM, _PAPER, _PEACH, _BROWN = "#3b2418", "#7a5a48", "#e8792b", "#f7ead9", "#fdf6ec", "#f6c9a8", "#6b3a1f"
_HAND = "'Segoe Script','Bradley Hand','Comic Sans MS',cursive"
_SANS = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"


def booking_email(b: dict, attachments: list[dict]) -> EmailMessage:
    """b: the stored booking (snake_case columns). Every visitor value is escaped before it goes into HTML.
    Layout: email-safe tables + inline styles (Gmail, Outlook, phone mail apps); attachment thumbnails are inline
    (cid) images, and the images are also attached for download."""
    e = lambda v: html.escape(v or "—")  # noqa: E731
    name = b["visitor_name"]
    owner = booking_settings()["ownerName"]
    msg = EmailMessage()
    msg["Subject"] = f"[Smile Booking Request] {_one_line(b['subject'], 150)}"
    msg["Reply-To"] = formataddr((_one_line(name, 80), b["visitor_email"]))

    when = " · ".join(x for x in (_pretty_date(b.get("preferred_date") or ""), _pretty_time(b.get("preferred_time") or "")) if x)
    rows = [
        ("From", f"{name} <{b['visitor_email']}>"),
        ("Other contact", b.get("contact") or ""),
        ("Category", b.get("category") or ""),
        ("When", when),
        ("Where", b.get("location") or ""),
        ("Attachments", ", ".join(a["filename"] for a in attachments) or "none"),
        ("Submitted", b["created_at"]),
        ("Reference", b["reference"]),
    ]
    text = [f"A little something has been booked!\n\nHey {owner}! {name} sent you a booking request on Smile.\n",
            f"What's the plan? {b['subject']}\n", b["description"], ""]
    text += [f"{k}: {v or '—'}" for k, v in rows]
    text.append("\nThis is a booking REQUEST only — nothing is confirmed until you reply. Reply to this email to answer the visitor.")
    site = _site_url()
    if site:
        text.append(f"Open your booking dashboard: {site}/me/bookings")
    msg.set_content("\n".join(text))

    desc = e(b["description"]).replace("\n", "<br>")
    cids = [make_msgid(domain="smile.booking")[1:-1] for _ in attachments]

    def detail(icon: str, label: str, value: str) -> str:
        return (
            f'<tr><td width="38" valign="top" style="padding:10px 0 10px 4px;font-size:22px;line-height:1">{icon}</td>'
            f'<td valign="top" style="padding:10px 6px 10px 0;font-family:{_SANS}">'
            f'<div style="font-size:13px;color:{_MUTED}">{label}</div>'
            f'<div style="font-size:16px;font-weight:700;color:{_INK};margin-top:2px">{value}</div></td></tr>'
        )

    left = (
        detail("👤", "Name", e(name))
        + detail("🔖", "What's the Plan?", e(b["subject"]) + (f' <span style="font-weight:400;color:{_MUTED};font-size:13px">· {e(b["category"])}</span>' if b.get("category") else ""))
        + detail("📅", "When", e(when) if when else "Whenever works")
        + detail("📍", "Where", e(b.get("location")) if b.get("location") else "Up to you")
        + detail("✉️", "Reply to", f'<a href="mailto:{html.escape(b["visitor_email"], quote=True)}" style="color:{_BROWN}">{e(b["visitor_email"])}</a>'
                 + (f'<br><span style="font-weight:400">{e(b["contact"])}</span>' if b.get("contact") else ""))
    )
    thumbs = "".join(
        f'<td width="50%" style="padding:6px" valign="top"><img src="cid:{cid}" alt="{html.escape(a["filename"], quote=True)}" width="130" '
        f'style="display:block;width:100%;max-width:130px;height:auto;border-radius:12px;border:3px solid #fff"></td>'
        + ("</tr><tr>" if i % 2 == 1 and i < len(attachments) - 1 else "")
        for i, (a, cid) in enumerate(zip(attachments, cids))
    )
    files = (
        f'<div style="font-family:{_SANS};font-size:15px;color:{_INK};margin:18px 0 6px">📎 Attachments ({len(attachments)})</div>'
        f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>{thumbs}</tr></table>'
        if attachments else ""
    )
    button = (
        f'<tr><td align="center" style="padding:8px 24px 6px">'
        f'<a href="{html.escape(site, quote=True)}/me/bookings" style="display:inline-block;background:{_BROWN};color:#fff;text-decoration:none;'
        f'font-family:{_SANS};font-size:17px;font-weight:700;padding:16px 34px;border-radius:999px;box-shadow:0 6px 16px rgba(232,121,43,.35)">'
        f"↗&nbsp; Open Your Booking Dashboard &nbsp;→</a></td></tr>"
        if site else ""
    )
    html_body = f"""<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:{_CREAM}">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:{_CREAM};background-image:linear-gradient(180deg,#f9ecdc,#f3dcc4)"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px">

<tr><td align="center" style="padding:4px 0 2px;font-family:{_HAND};font-size:40px;color:{_INK}">Smile <span style="color:{_ORANGE}">♡</span></td></tr>
<tr><td align="center" style="font-family:{_SANS};font-size:11px;letter-spacing:.32em;color:{_MUTED};text-transform:uppercase">A little unexpected happiness</td></tr>

<tr><td align="center" style="padding:26px 12px 0;font-family:{_HAND};font-size:34px;line-height:1.15;color:{_INK}">📅&nbsp; A Little Something Has Been</td></tr>
<tr><td align="center" style="padding:2px 12px 0;font-family:{_HAND};font-size:58px;font-weight:700;line-height:1.1;color:{_ORANGE}">Booked!</td></tr>
<tr><td align="center" style="padding:0 0 18px"><div style="width:240px;height:5px;border-radius:5px;background:{_ORANGE};opacity:.85"></div></td></tr>

<tr><td style="padding:6px 28px 0">
  <div style="display:inline-block;background:{_PEACH};border-radius:6px;padding:4px 12px;font-family:{_SANS};font-size:24px;font-weight:800;color:{_INK}">Hey {html.escape(owner)}!</div>
  <p style="font-family:{_SANS};font-size:16px;line-height:1.55;color:{_INK};margin:16px 0 6px">Well, well, well… looks like someone has decided to book some of your precious time! 😄</p>
  <p style="font-family:{_SANS};font-size:16px;line-height:1.55;color:{_INK};margin:0 0 18px">You've got a new booking request on Smile, and this one might just make your day a little more interesting. <span style="color:{_ORANGE}">♡</span></p>
</td></tr>

<tr><td style="padding:0 14px">
  <div style="display:inline-block;margin:0 0 -14px 14px;position:relative;background:#f3a9a0;color:{_INK};font-family:{_HAND};font-size:20px;padding:6px 18px;border-radius:4px;transform:rotate(-2deg)">Here's what {e(name)} has planned:</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:{_PAPER};border:1px solid #ecd9c4;border-radius:14px;box-shadow:0 10px 28px rgba(107,58,31,.12)">
  <tr><td style="padding:22px 8px 10px;font-size:0" align="center">
    <!--[if mso]><table role="presentation" width="600"><tr><td width="290" valign="top"><![endif]-->
    <div style="display:inline-block;vertical-align:top;width:100%;max-width:290px;font-size:16px;text-align:left">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:0 10px">{left}</table>
    </div>
    <!--[if mso]></td><td width="300" valign="top"><![endif]-->
    <div style="display:inline-block;vertical-align:top;width:100%;max-width:300px;font-size:16px;text-align:left">
      <div style="padding:6px 10px 8px">
      <div style="font-family:{_SANS};font-size:15px;color:{_INK};margin:4px 0 8px">📝 A Little Description</div>
      <div style="background:#f8e3cf;border-radius:12px;padding:14px 16px;font-family:{_SANS};font-size:15px;line-height:1.6;color:{_INK}">{desc} <span style="color:{_ORANGE}">♡</span></div>
      {files}
      </div>
    </div>
    <!--[if mso]></td></tr></table><![endif]-->
  </td></tr>
  </tr></table>
</td></tr>

<tr><td style="padding:24px 34px 4px;font-family:{_SANS};font-size:16px;line-height:1.55;color:{_INK}">
  Now, Boss, the ball is in your court!<br>Someone has taken a little time to plan something, so make sure you give it a look.
  Maybe it's a simple coffee, a little adventure, a random conversation, or something completely unexpected.
</td></tr>
<tr><td align="center" style="padding:14px 24px 22px">
  <div style="display:inline-block;background:#f8dcc4;padding:10px 18px;border-radius:6px;font-family:{_HAND};font-size:19px;line-height:1.5;color:{_INK}">
  Whatever it is, don't forget to enjoy the little moments.<br>Sometimes, the best plans are the ones we never really planned. :)</div>
</td></tr>
{button}
<tr><td style="padding:22px 34px 0;font-family:{_SANS};font-size:16px;line-height:1.55;color:{_INK}">Until then…<br>Keep smiling, Boss. You've got plans to make! 😄</td></tr>
<tr><td style="padding:18px 34px 8px"><table role="presentation" cellspacing="0" cellpadding="0"><tr>
  <td style="border-left:3px solid {_ORANGE};padding:2px 0 2px 14px">
    <div style="font-family:{_HAND};font-size:30px;color:{_INK}">— Smile <span style="color:{_ORANGE}">♡</span></div>
    <div style="font-family:{_SANS};font-size:11px;letter-spacing:.3em;color:{_MUTED};text-transform:uppercase">Your little happiness desk</div>
  </td></tr></table></td></tr>
<tr><td style="padding:18px 34px 4px;font-family:{_SANS};font-size:12px;line-height:1.5;color:{_MUTED}">
  This is a booking <b>request</b> — nothing is confirmed until you reply. Reply to this email to answer {e(name)}.
  Reference {e(b['reference'])} · submitted {e(b['created_at'])}.
</td></tr>
</table></td></tr></table>
</body></html>"""
    msg.add_alternative(html_body, subtype="html")
    html_part = msg.get_payload()[1]
    for a, cid in zip(attachments, cids):  # thumbnails shown inside the email
        maintype, subtype = a["content_type"].split("/", 1)
        html_part.add_related(a["data"], maintype=maintype, subtype=subtype, cid=f"<{cid}>", filename=a["filename"], disposition="inline")
    for a in attachments:  # and attached for download
        maintype, subtype = a["content_type"].split("/", 1)
        msg.add_attachment(a["data"], maintype=maintype, subtype=subtype, filename=a["filename"])
    return msg


def test_email() -> EmailMessage:
    msg = EmailMessage()
    msg["Subject"] = "[Smile Booking Request] Test email from /me ✿"
    msg.set_content("This is a test from Smile's booking desk. If you can read this, booking emails will reach you. 🎉")
    return msg


_RECIPIENT_RE = re.compile(r"^[^@\s\r\n]+@[^@\s\r\n]+\.[^@\s\r\n]+$")


def build_custom_email(subject: str, body_text: str) -> EmailMessage:
    """Build a multipart plain + warm HTML letter for an owner-composed email."""
    clean_subject = " ".join((subject or "").replace("\r", " ").replace("\n", " ").split())[:200]
    if not clean_subject:
        raise EmailError("Enter an email subject.")
    clean_body = (body_text or "").strip()
    if not clean_body:
        raise EmailError("Write a message before sending.")

    msg = EmailMessage()
    msg["Subject"] = clean_subject
    msg.set_content(clean_body)

    e = html.escape
    paragraphs = []
    for block in clean_body.split("\n\n"):
        lines = "<br>".join(e(line) for line in block.splitlines())
        if lines:
            paragraphs.append(f'<p style="margin:0 0 14px;font-family:{_SANS};font-size:15.5px;line-height:1.7;color:{_INK}">{lines}</p>')
    html_paragraphs = "\n".join(paragraphs) or f'<p style="margin:0;font-family:{_SANS};font-size:15.5px;line-height:1.7;color:{_INK}">{e(clean_body)}</p>'

    html_body = f"""<!doctype html>
<html><body style="margin:0;padding:24px 12px;background:#faf5ef">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:#fffcf8;border-radius:18px;border:1px solid #eadfd4;overflow:hidden">
  <tr><td style="padding:22px 30px 14px;border-bottom:1px solid #f0e6dc">
    <div style="font-family:Georgia,'Times New Roman',serif;font-size:21px;color:{_INK}">{e(clean_subject)}</div>
  </td></tr>
  <tr><td style="padding:24px 30px 22px">
    {html_paragraphs}
  </td></tr>
  <tr><td style="padding:14px 30px 22px;border-top:1px solid #f0e6dc;font-family:{_SANS};font-size:12px;color:{_MUTED}">
    Sent with warmth via Smile <span style="color:{_ORANGE}">♡</span>
  </td></tr>
</table>
</td></tr></table>
</body></html>"""
    msg.add_alternative(html_body, subtype="html")
    return msg


def send_custom_email(to_email: str, subject: str, body_text: str) -> str:
    """Validate recipient email ID and send an owner-composed email via configured SMTP."""
    target = (to_email or "").strip()
    if not _RECIPIENT_RE.match(target):
        raise EmailError("Enter a valid recipient email address.")
    msg = build_custom_email(subject, body_text)
    send(msg, to_email=target)
    return target
