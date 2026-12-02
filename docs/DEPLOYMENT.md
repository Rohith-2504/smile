# Deploying Smile (production)

One Python process serves everything from one origin:

| Path | Served from |
|---|---|
| `/` and every page (`/mave`, `/thoughts`, …) | `frontend/apps/smile/dist` (the built website) |
| `/api/*` | the FastAPI app |
| `/me/*` | `frontend/apps/me/dist` — only to allow-listed addresses, then password + authenticator |

Put a reverse proxy with HTTPS in front (Caddy, Nginx, a cloud load balancer). Run **one** worker: rate limits and
break-glass counters are in memory.

## 1. Build

```powershell
cd frontend
npm ci
npm run build -w @smile/web
npm run build -w @smile/me
```

```powershell
cd backend
uv venv .venv -p 3.13
uv pip install -p .venv -e .
```

## 2. Configure (`backend/.env` or the service's environment)

```ini
SMILE_DB_PATH=/var/lib/smile/smile.db
SMILE_COOKIE_SECURE=true                       # HTTPS: Secure cookies + HSTS
SMILE_TRUSTED_PROXIES=127.0.0.1/32             # the proxy in front (so the IP gate sees real client addresses)
SMILE_ALLOWED_ORIGINS=https://your-domain
SMILE_ADMIN_ORIGINS=https://your-domain
SMILE_AI_PROVIDER=offline                      # or gemini + GEMINI_API_KEY, or claude + ANTHROPIC_API_KEY
```

`SMILE_WEB_STATIC` / `SMILE_ADMIN_STATIC` default to the two `dist` folders; set them if you copy the builds elsewhere.

## 3. Run

```powershell
cd backend
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Keep it running with your platform's service manager (systemd, NSSM on Windows, a PaaS process). Example Caddyfile:

```
your-domain {
  encode zstd gzip
  reverse_proxy 127.0.0.1:8000 {
    flush_interval -1            # keep chat replies streaming
  }
}
```

## 4. Owner access

On the server: `python -m app.admin_cli init`, then allow your network (e.g. your Tailscale address) —
see [OWNER_ACCESS.md](OWNER_ACCESS.md).

## What the server already does

- Website: SPA routing (pages fall back to `index.html`; missing files are real 404s), long-lived caching for hashed
  `/assets/*`, `no-cache` for the page, a strict Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy: no-referrer`, HSTS when `SMILE_COOKIE_SECURE=true`.
- Compression (gzip) for pages, scripts and JSON — chat's event stream is left uncompressed so it keeps streaming.
- Database created and migrated on start; retention runs at start and daily.

## Alternative: Vercel (one project, three services)

[`vercel.json`](../vercel.json) at the repository root defines three Vercel services in one project, same origin:

| Path | Service | What it is |
|---|---|---|
| `/api/*` | `api` | `backend/` — FastAPI as a Python function (`backend/main.py` → `main:app`) |
| `/me`, `/me/*` | `me` | `frontend/apps/me` — static dashboard, built into `dist-vercel/me` (base `/me/`) |
| everything else | `smile` | `frontend/apps/smile` — static website, SPA fallback to `index.html` |

The browser calls `/api` on the same origin, so no service calls another — there are no bindings. When `VERCEL=1` the
backend automatically: trusts Vercel's `x-vercel-forwarded-for` for the client IP (Vercel overwrites it, so it can't
be faked) — this is what the `/me` IP gate uses; sets Secure cookies; adds the deployment's own `https://` URLs to the
allowed origins; and — only when no `DATABASE_URL` is set — puts a temporary SQLite database in the temp folder. The static services set the same security headers
`web.py` sends (CSP, `X-Frame-Options`, HSTS …).

### Environment variables (Vercel → Project → Settings → Environment Variables)

| Variable | Value |
|---|---|
| `DATABASE_URL` | Supabase → your project → **Connect** → **Transaction pooler** URI (port 6543), with `[YOUR-PASSWORD]` replaced by your database password. Write special characters in the password percent-encoded: `@` → `%40`, `#` → `%23`, `/` → `%2F`. |
| `SMILE_AI_PROVIDER` | `gemini` |
| `GEMINI_API_KEY` | your key from aistudio.google.com |

Never put these in a `VITE_` variable (those reach every browser) or in git. Redeploy after changing them.
With `DATABASE_URL` set, the backend creates its tables in Supabase on the first request and keeps everything —
visitor names, consent, memories, saved chats, analytics and the owner account. Without it, it falls back to a
temporary SQLite file that Vercel wipes.

### Owner account for `/me` (once, from your computer)

The owner account lives in the database, so create it from your own computer against the same Supabase database:

```powershell
cd backend
$env:DATABASE_URL = "<the same Transaction pooler URI as in Vercel>"
.venv\Scripts\python -m app.admin_cli init --allow <your public IP>
```

It asks you to choose a password, shows a QR code for your authenticator app and prints recovery codes (keep them
offline). Then open `https://<your-project>.vercel.app/me` from that network and sign in with the password + the
6-digit code. From another network: `python -m app.admin_cli allow <ip>` (same `DATABASE_URL`), or the break-glass
flow in [OWNER_ACCESS.md](OWNER_ACCESS.md).

Limits on Vercel:

- Rate limits and break-glass counters are in memory, so they are per instance.
- The `/me` *page files* are public on Vercel (no IP gate on static files); every `/me` **API** call is still IP-gated,
  password + authenticator protected. Restrict `/me` with a Vercel Firewall rule if you want the page hidden too.

## The 3D character is optional

The repository doesn't include the character model (`frontend/apps/character-lab/public/assets/character/matt/`). Without
it the site works fully: Maverick appears as a 2D portrait, chat / thoughts / moments / surprises all work, and the
3D-only controls (wardrobe, expressions, animations, songs) are hidden. When the model files are deployed at
`/assets/character/matt/`, the site detects them and turns the 3D character on — no rebuild of the backend needed.
The owner can also switch any feature off in `/me → Site & character` (chat is enforced on the server too).

## Checklist

- [ ] HTTPS, `SMILE_COOKIE_SECURE=true`, proxy in `SMILE_TRUSTED_PROXIES`
- [ ] Origins set to your domain
- [ ] `admin_cli init` done; allowlist set; recovery codes stored offline
- [ ] Backups of `smile.db` (it holds consent records, opt-in memories and saved chats) — encrypted at rest
- [ ] Vite dev servers (5173–5175) never exposed publicly
