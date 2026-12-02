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
SMILE_AI_PROVIDER=offline                      # or claude + ANTHROPIC_API_KEY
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

## The 3D character is optional

The repository doesn't include the character model (`frontend/apps/character-lab/public/assets/character/matt/`). Without
it the site works fully: Mini Mave appears as a 2D portrait, chat / thoughts / moments / surprises all work, and the
3D-only controls (wardrobe, expressions, animations, songs) are hidden. When the model files are deployed at
`/assets/character/matt/`, the site detects them and turns the 3D character on — no rebuild of the backend needed.
The owner can also switch any feature off in `/me → Site & character` (chat is enforced on the server too).

## Checklist

- [ ] HTTPS, `SMILE_COOKIE_SECURE=true`, proxy in `SMILE_TRUSTED_PROXIES`
- [ ] Origins set to your domain
- [ ] `admin_cli init` done; allowlist set; recovery codes stored offline
- [ ] Backups of `smile.db` (it holds consent records, opt-in memories and saved chats) — encrypted at rest
- [ ] Vite dev servers (5173–5175) never exposed publicly
