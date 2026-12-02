# Security & privacy

## Visitors

- **Minimum data.** No accounts. A random cookie id exists only after an opt-in (memory, saved chats, return-visit counts).
  Analytics are event names + allow-listed values; no IP, no message text, no fingerprinting; GPC / Do Not Track honoured;
  visitors can switch analytics off.
- **Consent-based memory and history.** Off by default; explained before enabling; reviewable, editable, exportable
  (`/api/memory/export`) and deletable; switching history off deletes saved chats; `DELETE /api/data` forgets everything.
- **No hidden profiling.** The model is told to distinguish this conversation, saved memory and guesses, and never to treat a
  guess as a fact. Nothing is extracted from messages into storage automatically.
- **Safety.** Crisis / medical / abuse messages get a supportive message with real helplines (Tele-MANAS 14416, 112, 181, 1098)
  *before* any model output — even when the AI provider is down. Mini Mave doesn't diagnose, doesn't claim to be human, doesn't
  pressure or create dependency.
- **Honest content.** Quotes are only shown with their real author once checked; the model may only quote library thoughts verbatim.
- **Secrets.** API keys live only in the server environment; the frontend bundles contain no secrets and no owner code.

## Server

- Input validation on every route (Pydantic: lengths, patterns, enums); generic 500s (no stack traces).
- Security headers on every response (`nosniff`, `no-referrer`, `DENY` framing, restrictive Permissions-Policy); `/me` adds a
  strict CSP, `no-store`, `noindex`.
- Per-client rate limits; client IP from `X-Forwarded-For` **only** when the direct peer is a configured trusted proxy.
- Parameterised SQL everywhere; foreign keys with cascades for visitor data.

## Owner dashboard (`/me`)

Two independent layers, both on the server — see [OWNER_ACCESS.md](OWNER_ACCESS.md) for setup and recovery.

1. **Network:** configurable IP allowlist (never hard-coded; CIDR; temporary entries), trusted-proxy aware, *fail closed*
   (a request that resolves to the proxy itself is refused). Everyone else gets a plain 404, identical to an unknown URL.
2. **Authentication:** scrypt password (12+ chars) + RFC 6238 TOTP with replay protection, or a single-use recovery code.
   The TOTP secret is AES-GCM-encrypted under a key derived from the password. Lockout after 5 failures (15 min, doubling to
   24 h). Server-side sessions (random 256-bit token, only its hash stored), HttpOnly, SameSite=Strict, path `/api/me`,
   Secure behind HTTPS, 30 min idle / 12 h absolute, list & revoke.
3. **CSRF:** custom `X-Smile-Admin` header (forces a CORS preflight no other origin passes), Origin allow-list, `Sec-Fetch-Site`.
4. **Step-up:** every security/configuration change and every destructive data action needs a fresh password + TOTP.
5. **Audit:** sign-ins (ok/failed), changes, content edits, exports, deletions, gate denials (rate-limited) — in the dashboard and
   `admin_cli audit`.
6. **Aggregates only.** No endpoint returns conversation text or memory contents. Visitor deletion works from a reference code
   the visitor gives the owner, without the owner seeing the data. Tested (`tests/test_admin.py`, `tests/test_experience.py`).

Why scrypt rather than Argon2: same class (memory-hard), in the Python standard library, no native dependency.

## Production checklist

HTTPS (`SMILE_COOKIE_SECURE=true`) · `SMILE_TRUSTED_PROXIES` set to your proxy · `SMILE_ALLOWED_ORIGINS` / `SMILE_ADMIN_ORIGINS`
set to your domain · owner set up with `admin_cli init` · allowlist = your private network (e.g. Tailscale) or current address ·
backups of `smile.db` encrypted at rest · the Vite dev servers never exposed publicly.
