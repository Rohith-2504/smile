"""Owner authentication for /me: scrypt passwords, TOTP (RFC 6238) with replay protection, one-time recovery codes,
account lockout, server-side sessions, the IP allowlist and the audit log.

Design notes
- The TOTP secret is encrypted with AES-GCM under a key derived (scrypt) from the owner's password, so a copy of the
  database alone cannot generate codes.
- Sessions are random 256-bit tokens; only their SHA-256 is stored. Cookie: HttpOnly, SameSite=Strict, path /api/me.
- Lockout: 5 consecutive failures lock the account for 15 min, doubling per further failure (max 24 h).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import ipaddress
import json
import os
import secrets
import struct
import time
from datetime import datetime, timedelta, timezone

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .. import db
from ..config import settings

SESSION_COOKIE = "smile_admin"
IDLE_MINUTES = 30
ABSOLUTE_HOURS = 12
LOCK_AFTER = 5
LOCK_BASE_MIN = 15
MIN_PASSWORD = 12
_SCRYPT = {"n": 2**15, "r": 8, "p": 1}


def _utc(dt: datetime | None = None) -> str:
    return (dt or datetime.now(timezone.utc)).isoformat(timespec="seconds")


def _parse(s: str | None) -> datetime | None:
    return datetime.fromisoformat(s) if s else None


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


# ---------------------------------------------------------------- passwords
def _scrypt(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=_SCRYPT["n"], r=_SCRYPT["r"], p=_SCRYPT["p"], maxmem=64 * 1024 * 1024, dklen=32)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"scrypt${_SCRYPT['n']}${_SCRYPT['r']}${_SCRYPT['p']}${_b64(salt)}${_b64(_scrypt(password, salt))}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, digest = stored.split("$")
        got = hashlib.scrypt(password.encode(), salt=_unb64(salt), n=int(n), r=int(r), p=int(p), maxmem=64 * 1024 * 1024, dklen=32)
        return hmac.compare_digest(got, _unb64(digest))
    except (ValueError, TypeError):
        return False


def password_problem(password: str) -> str | None:
    if len(password) < MIN_PASSWORD:
        return f"Use at least {MIN_PASSWORD} characters."
    if len(set(password)) < 6:
        return "Use a less repetitive password."
    return None


# ---------------------------------------------------------------- TOTP secret encryption (key from the password)
def _kek(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, maxmem=64 * 1024 * 1024, dklen=32)


def encrypt_secret(secret: str, password: str) -> str:
    salt, nonce = secrets.token_bytes(16), secrets.token_bytes(12)
    ct = AESGCM(_kek(password, salt)).encrypt(nonce, secret.encode(), b"smile-totp")
    return f"v1${_b64(salt)}${_b64(nonce)}${_b64(ct)}"


def decrypt_secret(blob: str, password: str) -> str:
    _, salt, nonce, ct = blob.split("$")
    return AESGCM(_kek(password, _unb64(salt))).decrypt(_unb64(nonce), _unb64(ct), b"smile-totp").decode()


# ---------------------------------------------------------------- TOTP (RFC 6238, SHA-1, 6 digits, 30 s)
def new_totp_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _hotp(secret: str, counter: int) -> str:
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    mac = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    off = mac[-1] & 0x0F
    code = (struct.unpack(">I", mac[off : off + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f"{code:06d}"


def clock() -> float:
    """Wall-clock seconds for TOTP (a seam for tests)."""
    return time.time()


def totp_now(secret: str, at: float | None = None) -> str:
    return _hotp(secret, int((at if at is not None else clock()) // 30))


def totp_match(secret: str, code: str, last_counter: int, at: float | None = None) -> int | None:
    """Return the matched time-step counter (±1 step window), or None. Counters ≤ last_counter are replays."""
    code = (code or "").strip().replace(" ", "")
    if not (len(code) == 6 and code.isdigit()):
        return None
    now = int((at if at is not None else clock()) // 30)
    for c in (now - 1, now, now + 1):
        if c > last_counter and hmac.compare_digest(_hotp(secret, c), code):
            return c
    return None


def otpauth_uri(secret: str, account: str = "owner", issuer: str = "Smile") -> str:
    return f"otpauth://totp/{issuer}:{account}?secret={secret}&issuer={issuer}&algorithm=SHA1&digits=6&period=30"


# ---------------------------------------------------------------- recovery codes
def _code_hash(code: str) -> str:
    return hashlib.sha256(code.strip().upper().replace("-", "").encode()).hexdigest()


def new_recovery_codes(n: int = 10) -> list[str]:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O/1/I
    codes = []
    for _ in range(n):
        raw = "".join(secrets.choice(alphabet) for _ in range(10))
        codes.append(f"{raw[:5]}-{raw[5:]}")
    return codes


def store_recovery_codes(codes: list[str]) -> None:
    db.x("DELETE FROM admin_recovery_codes")
    for c in codes:
        db.x("INSERT INTO admin_recovery_codes (code_hash) VALUES (?)", (_code_hash(c),))


def use_recovery_code(code: str) -> bool:
    h = _code_hash(code)
    rows = db.q("SELECT id FROM admin_recovery_codes WHERE code_hash = ? AND used_at IS NULL", (h,))
    if not rows:
        return False
    db.x("UPDATE admin_recovery_codes SET used_at = ? WHERE id = ?", (_utc(), rows[0]["id"]))
    return True


def recovery_codes_left() -> int:
    if env_mode():
        return 0
    return db.q("SELECT COUNT(*) AS n FROM admin_recovery_codes WHERE used_at IS NULL")[0]["n"]


# ---------------------------------------------------------------- owner account
# ---------------------------------------------------------------- password set in the hosting environment
# SMILE_ADMIN_PASSWORD (plain, server-side only) or SMILE_ADMIN_PASSWORD_HASH (scrypt$...). When either is set, the /me
# password is checked against it directly and sign-in sessions are signed cookies: no database, no setup command.
_env_hash_cache: dict[str, str] = {}


def env_password_hash() -> str | None:
    h = os.environ.get("SMILE_ADMIN_PASSWORD_HASH", "").strip()
    if h.startswith("scrypt$"):
        return h
    pw = os.environ.get("SMILE_ADMIN_PASSWORD", "")
    if pw:
        if pw not in _env_hash_cache:
            _env_hash_cache.clear()
            _env_hash_cache[pw] = hash_password(pw)
        return _env_hash_cache[pw]
    return None


def env_mode() -> bool:
    return env_password_hash() is not None


def _env_owner() -> dict:
    return {"id": 1, "password_hash": env_password_hash(), "totp_secret_enc": "", "totp_last_counter": 0, "failed_count": 0,
            "locked_until": None, "created_at": None, "password_changed_at": None}


def owner() -> dict | None:
    if env_mode():
        return _env_owner()
    rows = db.q("SELECT * FROM admin WHERE id = 1")
    if rows:
        return dict(rows[0])
    env_hash = os.environ.get("SMILE_ADMIN_PASSWORD_HASH", "").strip()
    if env_hash.startswith("scrypt$"):
        now = _utc()
        db.x(
            "INSERT INTO admin (id, password_hash, totp_secret_enc, created_at, password_changed_at) VALUES (1, ?, '', ?, ?)",
            (env_hash, now, now),
        )
        rows = db.q("SELECT * FROM admin WHERE id = 1")
        return dict(rows[0]) if rows else None
    return None


def create_owner(password: str, mfa: bool = False) -> tuple[str, list[str]]:
    """(Re)create the owner. Password only by default; with mfa=True also an authenticator (TOTP) + recovery codes.
    Returns (TOTP secret, recovery codes) — shown once ("" and [] without mfa). Revokes every session."""
    problem = password_problem(password)
    if problem:
        raise ValueError(problem)
    secret = new_totp_secret() if mfa else ""
    now = _utc()
    db.x("DELETE FROM admin")
    db.x("DELETE FROM admin_recovery_codes")
    db.x(
        "INSERT INTO admin (id, password_hash, totp_secret_enc, created_at, password_changed_at) VALUES (1, ?, ?, ?, ?)",
        (hash_password(password), encrypt_secret(secret, password) if mfa else "", now, now),
    )
    codes = new_recovery_codes() if mfa else []
    if codes:
        store_recovery_codes(codes)
    revoke_all_sessions()
    return secret, codes


def has_mfa(o: dict | None = None) -> bool:
    """Does the owner sign in with an authenticator code too? (False = password only.)"""
    o = owner() if o is None else o
    return bool(o and o.get("totp_secret_enc"))


def remove_owner() -> None:
    db.x("DELETE FROM admin")
    db.x("DELETE FROM admin_recovery_codes")
    revoke_all_sessions()


def change_password(old: str, new: str) -> None:
    o = owner()
    if not o or not verify_password(old, o["password_hash"]):
        raise PermissionError("Current password is wrong.")
    problem = password_problem(new)
    if problem:
        raise ValueError(problem)
    blob = encrypt_secret(decrypt_secret(o["totp_secret_enc"], old), new) if has_mfa(o) else ""
    db.x("UPDATE admin SET password_hash = ?, totp_secret_enc = ?, password_changed_at = ? WHERE id = 1", (hash_password(new), blob, _utc()))


def locked_until() -> datetime | None:
    if env_mode():
        return None
    o = owner()
    lu = _parse(o["locked_until"]) if o else None
    return lu if lu and lu > datetime.now(timezone.utc) else None


def _record_failure() -> None:
    o = owner()
    if not o:
        return
    n = o["failed_count"] + 1
    lock = None
    if n >= LOCK_AFTER:
        minutes = min(24 * 60, LOCK_BASE_MIN * 2 ** (n - LOCK_AFTER))
        lock = _utc(datetime.now(timezone.utc) + timedelta(minutes=minutes))
    db.x("UPDATE admin SET failed_count = ?, locked_until = COALESCE(?, locked_until) WHERE id = 1", (n, lock))


def check_login(password: str, code: str | None, recovery: str | None) -> tuple[bool, str]:
    """Password (+ TOTP or a recovery code when the owner set up an authenticator). Returns (ok, reason).
    Failures count toward lockout."""
    if env_mode():
        # checked against the password set in the hosting environment; brute force is limited by the per-address rate
        # limit on the login endpoint, and scrypt makes every guess slow
        return (True, "password") if verify_password(password, env_password_hash()) else (False, "bad_credentials")
    o = owner()
    if not o:
        return False, "not_initialised"
    if locked_until():
        return False, "locked"
    if not verify_password(password, o["password_hash"]):
        _record_failure()
        return False, "bad_credentials"
    if not has_mfa(o):
        method = "password"
    elif recovery:
        if not use_recovery_code(recovery):
            _record_failure()
            return False, "bad_credentials"
        method = "recovery_code"
    else:
        secret = decrypt_secret(o["totp_secret_enc"], password)
        c = totp_match(secret, code or "", o["totp_last_counter"])
        if c is None:
            _record_failure()
            return False, "bad_credentials"
        db.x("UPDATE admin SET totp_last_counter = ? WHERE id = 1", (c,))
        method = "totp"
    db.x("UPDATE admin SET failed_count = 0, locked_until = NULL WHERE id = 1")
    return True, method


# ---------------------------------------------------------------- sessions
def _th(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


_SIGNED = "s1"


# Signed sessions (password from the hosting settings): 7 days, renewed while /me is used; at most 30 days in total.
SIGNED_DAYS = 7
SIGNED_MAX_DAYS = 30


def _session_key() -> bytes:
    """The same on every server instance (serverless runs many), and it changes when the password changes,
    so a new password signs everyone out. Never derived from a freshly salted hash (that differs per instance)."""
    extra = os.environ.get("SMILE_SESSION_SECRET", "")
    base = os.environ.get("SMILE_ADMIN_PASSWORD_HASH", "").strip() or os.environ.get("SMILE_ADMIN_PASSWORD", "")
    return hashlib.sha256(f"smile-me-session|{base}|{extra}".encode()).digest()


def _sign(payload: str) -> str:
    return _b64(hmac.new(_session_key(), payload.encode(), hashlib.sha256).digest()[:24])


def _signed_token(created: int, seen: int) -> str:
    payload = f"{_SIGNED}.{created}.{seen}"
    return f"{payload}.{_sign(payload)}"


def _signed_session(token: str) -> dict | None:
    parts = token.split(".")
    if len(parts) != 4 or parts[0] != _SIGNED or not env_mode():
        return None
    payload = ".".join(parts[:3])
    if not hmac.compare_digest(parts[3], _sign(payload)):
        return None
    try:
        created, seen = int(parts[1]), int(parts[2])
    except ValueError:
        return None
    now = int(time.time())
    if now - created > SIGNED_MAX_DAYS * 86400 or now - seen > SIGNED_DAYS * 86400 or seen > now + 60:
        return None
    c = datetime.fromtimestamp(created, timezone.utc)
    return {"id": 0, "created_at": _utc(c), "last_seen": _utc(datetime.fromtimestamp(seen, timezone.utc)),
            "expires_at": _utc(datetime.fromtimestamp(min(now + SIGNED_DAYS * 86400, created + SIGNED_MAX_DAYS * 86400), timezone.utc)),
            "ip": "", "agent": "", "signed": True,
            "refresh": _signed_token(created, now) if now - seen > 3600 else None}  # renew at most hourly


def cookie_max_age() -> int:
    return SIGNED_DAYS * 86400 if env_mode() else ABSOLUTE_HOURS * 3600


def create_session(ip: str, agent: str) -> str:
    if env_mode():
        now = int(time.time())
        return _signed_token(now, now)
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    db.x(
        "INSERT INTO admin_sessions (token_hash, created_at, last_seen, expires_at, ip, agent) VALUES (?,?,?,?,?,?)",
        (_th(token), _utc(now), _utc(now), _utc(now + timedelta(hours=ABSOLUTE_HOURS)), ip, agent[:120]),
    )
    return token


def session_for(token: str | None) -> dict | None:
    if not token or len(token) > 128:
        return None
    if token.startswith(_SIGNED + "."):
        return _signed_session(token)
    rows = db.q("SELECT * FROM admin_sessions WHERE token_hash = ? AND revoked_at IS NULL", (_th(token),))
    if not rows:
        return None
    s = dict(rows[0])
    now = datetime.now(timezone.utc)
    if _parse(s["expires_at"]) <= now or _parse(s["last_seen"]) + timedelta(minutes=IDLE_MINUTES) <= now:
        db.x("UPDATE admin_sessions SET revoked_at = ? WHERE id = ?", (_utc(now), s["id"]))
        return None
    db.x("UPDATE admin_sessions SET last_seen = ? WHERE id = ?", (_utc(now), s["id"]))
    return s


def revoke_session(sid: int) -> bool:
    return bool(db.x("UPDATE admin_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL", (_utc(), sid)))


def revoke_all_sessions(except_id: int | None = None) -> int:
    if except_id is None:
        return db.x("UPDATE admin_sessions SET revoked_at = ? WHERE revoked_at IS NULL", (_utc(),))
    return db.x("UPDATE admin_sessions SET revoked_at = ? WHERE revoked_at IS NULL AND id != ?", (_utc(), except_id))


def active_sessions() -> list[dict]:
    now = datetime.now(timezone.utc)
    out = []
    for r in db.q("SELECT id, created_at, last_seen, expires_at, ip, agent FROM admin_sessions WHERE revoked_at IS NULL ORDER BY id DESC"):
        if _parse(r["expires_at"]) > now and _parse(r["last_seen"]) + timedelta(minutes=IDLE_MINUTES) > now:
            out.append(dict(r))
    return out


# ---------------------------------------------------------------- IP allowlist
def allowlist() -> list[dict]:
    now = _utc()
    return [dict(r) for r in db.q("SELECT * FROM admin_allowlist WHERE expires_at IS NULL OR expires_at > ? ORDER BY id", (now,))]


def normalise_cidr(value: str) -> str:
    return str(ipaddress.ip_network(value.strip(), strict=False))


def allow(cidr: str, label: str, by: str, hours: float | None = None) -> int:
    net = normalise_cidr(cidr)
    exp = _utc(datetime.now(timezone.utc) + timedelta(hours=hours)) if hours else None
    return db.x("INSERT INTO admin_allowlist (cidr, label, added_at, added_by, expires_at) VALUES (?,?,?,?,?)", (net, label[:60], _utc(), by, exp))


def disallow(entry_id: int) -> bool:
    return bool(db.x("DELETE FROM admin_allowlist WHERE id = ?", (entry_id,)))


def ip_allowed(ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    for e in allowlist():
        try:
            if addr in ipaddress.ip_network(e["cidr"], strict=False):
                return True
        except ValueError:
            continue
    return False


# ---------------------------------------------------------------- audit + settings
def audit(ip: str, action: str, detail: str | dict = "", ok: bool = True) -> None:
    d = json.dumps(detail) if isinstance(detail, dict) else str(detail)
    try:
        db.x("INSERT INTO admin_audit (at, ip, action, detail, ok) VALUES (?,?,?,?,?)", (_utc(), ip, action, d[:500], int(ok)))
    except Exception:  # noqa: BLE001 — the audit log is best effort; it must never block signing in
        pass


DEFAULT_SETTINGS = {
    "event_retention_days": str(settings.event_retention_days),  # analytics events + chat stats
    "request_log_days": "14",  # API request metrics
    "memory_retention_days": "0",  # 0 = keep until the visitor deletes them
    "breakglass_enabled": "true",  # emergency IP unlock with password + code + recovery code
    "persona_playfulness": "7",  # 1..10
    "persona_humor": "7",  # 1..10
    "persona_response_length": "balanced",  # short | balanced | thoughtful
    "persona_telugish_mix": "6",  # 1..10
    "persona_emotional_sensitivity": "8",  # 1..10
}


def get_settings() -> dict[str, str]:
    s = dict(DEFAULT_SETTINGS)
    for r in db.q("SELECT key, value FROM settings"):
        s[r["key"]] = r["value"]
    return s


def set_setting(key: str, value: str) -> None:
    if key not in DEFAULT_SETTINGS:
        raise KeyError(key)
    db.x("INSERT INTO settings (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", (key, value, _utc()))
