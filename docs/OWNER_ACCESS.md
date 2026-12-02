# Owner access to `/me` — setup, daily use and recovery

`/me` is the private owner dashboard. It is protected by **two independent layers**, both enforced on the server:

1. **Network allowlist.** Requests to `/me/*` and `/api/me/*` from an address that isn't on the allowlist get the same
   `404 Not Found` as a URL that doesn't exist. Nothing in the visitor website links to it or ships its code.
2. **Strong sign-in.** Password (scrypt-hashed) **plus** a 6-digit code from an authenticator app (TOTP, RFC 6238), or a
   one-time recovery code. Sessions are server-side, HttpOnly + SameSite=Strict cookies, 30 min idle / 12 h maximum.

Every sign-in (successful or not), every change and every blocked attempt is written to the audit log
(`/me → Security & audit`, or `python -m app.admin_cli audit`).

The IP allowlist is an *extra* restriction, never a replacement for the sign-in.

## First-time setup (on the server)

From the `backend` folder:

```powershell
.venv\Scripts\python -m app.admin_cli init --allow-local
```

It will:

1. ask for a password (12+ characters; a passphrase is best),
2. show a QR code — scan it with Google Authenticator, Microsoft Authenticator, Aegis, 1Password, Bitwarden… (or type the key shown under it),
3. ask for the 6-digit code your app now shows, to confirm it works,
4. print **10 recovery codes**. Each works once in place of an authenticator code. Store them offline (paper, password manager).
   They are not shown again; you can make a new set from `/me → Security`.

`--allow-local` allows `127.0.0.1` and `::1` (this computer). For local development that's all you need:

- dashboard (dev): `npm run dev -w @smile/me` from `frontend/` → <http://127.0.0.1:5175/me/>
- or built and served by the API itself: `npm run build -w @smile/me`, then <http://127.0.0.1:8000/me/>

## Reaching `/me` from your laptop when the site is hosted

Your laptop's public IP address **changes** (new Wi-Fi, mobile hotspot, ISP renewing the address, travel). Don't hard-code it
anywhere; manage it with the allowlist instead. Options, best first:

1. **Private network (recommended).** Install [Tailscale](https://tailscale.com) (free for personal use) or WireGuard on the
   server and the laptop, and allow only the private range — it never changes:
   `python -m app.admin_cli allow 100.64.0.0/10 --label "tailnet"` (narrow it to your laptop's tailnet address, e.g. `100.101.102.103`, if you prefer).
2. **Your current public address.** Find it (e.g. search "what is my ip") and allow it:
   `python -m app.admin_cli allow 203.0.113.7 --label "home wifi"`, or from `/me → Security → Use my current address`
   while you're still allowed. Add `--hours 24` for a temporary entry (e.g. a café).
3. **Emergency unlock** (below) when you're away and the address changed.

Ranges wider than /16 (IPv4) or /48 (IPv6) are refused from the dashboard so the allowlist can't accidentally become "everyone".
The dashboard also refuses to remove the last entry that covers the address you're using right now.

### Behind a reverse proxy (production)

If the API runs behind Nginx/Caddy/a load balancer, set `SMILE_TRUSTED_PROXIES` to the proxy's address(es). Only then is
`X-Forwarded-For` read, and only hops added by those proxies are trusted — a visitor can't fake their address with that header.
If the resolved client address is itself one of the proxies (the header was missing), the request is refused: **fail closed**.
Serve the site over HTTPS and set `SMILE_COOKIE_SECURE=true`.

## Every change asks again

Adding/removing allowlist entries, changing the password, making new recovery codes and changing configuration all ask for
your password **and a fresh authenticator code** (a code can't be used twice), and are audited.

## If you get locked out

| Situation | What to do |
|---|---|
| Too many wrong attempts (5 in a row locks sign-in for 15 min, doubling up to 24 h) | Wait, or on the server: `python -m app.admin_cli unlock` |
| Your address changed, you can reach the server | `python -m app.admin_cli allow <your-ip>` |
| Your address changed, you **can't** reach the server | Emergency unlock (next section) |
| Lost your phone / authenticator | Sign in with password + a recovery code, then `/me → Security → Make a new set`; set up the authenticator again with `admin_cli reset` |
| Forgot the password, or lost everything | On the server: `python -m app.admin_cli reset` — new password, new authenticator, new recovery codes; signs out every session |
| Someone else may have your password | `admin_cli reset`, then `admin_cli revoke-sessions`; review `admin_cli audit` |

The server CLI always works, because it runs on the server itself, below both protection layers.

### Emergency unlock from a new address ("break-glass")

Needs **all three**: password + current authenticator code + one recovery code (which is used up). It adds the address you're
calling from to the allowlist for 72 hours. Any failure answers `404` (indistinguishable from nothing being there); attempts
are capped at 3 per address per hour and 20 per day overall, and are audited. Failures here do **not** count toward the
sign-in lockout, so nobody on the internet can lock you out by guessing. Turn it off under `/me → Configuration` if you
prefer to rely on the server CLI only.

From PowerShell on the laptop:

```powershell
$body = @{ password = Read-Host "Password"; code = Read-Host "Authenticator code"; recoveryCode = Read-Host "Recovery code" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri https://YOUR-SITE/api/me/recover-ip -ContentType application/json -Headers @{ "X-Smile-Admin" = "1" } -Body $body
```

Then open `https://YOUR-SITE/me/`, and replace the temporary entry with a permanent one if you want it.

## CLI reference

```text
python -m app.admin_cli init [--allow-local] [--allow CIDR]   first-time setup
python -m app.admin_cli status                                account, lockout, allowlist, sessions
python -m app.admin_cli allow CIDR [--label TEXT] [--hours N]
python -m app.admin_cli disallow ID
python -m app.admin_cli list-allow
python -m app.admin_cli unlock
python -m app.admin_cli revoke-sessions
python -m app.admin_cli reset                                 new password + authenticator + recovery codes
python -m app.admin_cli audit [-n 50]
python -m app.admin_cli remove-owner [--yes]
```

Run it with the same `SMILE_DB_PATH` as the server.

## What `/me` shows — and what it never shows

Aggregates only: visits, sessions, feature use, character/wardrobe/music use, reply counts and timings, consent counts,
memory counts, system health, errors, the audit log. **Never** conversation text (it's never stored), visitor memory contents,
visitor IP addresses, keystrokes or anything collected without the visitor being told. Visitors can switch analytics off,
and browsers sending Global Privacy Control / Do Not Track are not counted at all.
