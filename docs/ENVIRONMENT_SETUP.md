# Environment setup

## Requirements

| Tool | Version used | Why |
|---|---|---|
| Python | 3.13 (3.11+ works) | Backend |
| uv | any recent | Creates the venv and installs packages (plain `pip` also works) |
| Node.js | 20+ | Frontend workspace |
| Blender | 4.5 (optional) | Only for rebuilding character/prop assets (`character/scripts`) |

All dependencies are free and open source. Nothing requires a paid account or API key.

## First-time setup

```powershell
cd backend
uv venv .venv -p 3.13
uv pip install -p .venv -e ".[dev]"
copy .env.example .env      # optional — defaults work for local use
```

```powershell
cd frontend
npm install
```

## Running

| What | Command | URL |
|---|---|---|
| API | `backend> .venv\Scripts\python -m uvicorn app.main:app --port 8000` | <http://localhost:8000/api/docs> |
| Website | `frontend> npm run dev:web` | <http://localhost:5174> |
| Owner dashboard | `frontend> npm run dev:me` (after `admin_cli init --allow-local`) | <http://127.0.0.1:5175/me/> |
| Character Lab | `frontend> npm run dev` | <http://localhost:5173> |

In production the API serves the built website and `/me` itself — see [DEPLOYMENT.md](DEPLOYMENT.md).

## Configuration (`backend/.env` or real environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `SMILE_DB_PATH` | `backend/data/smile.db` | SQLite file |
| `SMILE_AI_PROVIDER` | `offline` | `offline` (free, local, labelled) or `claude` |
| `ANTHROPIC_API_KEY` | — | Only for `claude`; server-side only |
| `SMILE_CLAUDE_MODEL` / `SMILE_CLAUDE_EFFORT` | `claude-opus-5-5` / `low` | Model and effort |
| `SMILE_ALLOWED_ORIGINS` | localhost:5174 | Website origins |
| `SMILE_ADMIN_ORIGINS` | localhost:5175, :8000 | Origins allowed to change things in `/me` |
| `SMILE_TRUSTED_PROXIES` | — | Proxy CIDRs whose `X-Forwarded-For` is trusted |
| `SMILE_COOKIE_SECURE` | `false` | `true` behind HTTPS |
| `SMILE_CHAT_RATE_PER_MIN` / `SMILE_API_RATE_PER_MIN` | 20 / 120 | Rate limits |
| `SMILE_EVENT_RETENTION_DAYS` | 90 | Default analytics retention (owner can change it) |
| `SMILE_PRICE_IN_PER_MTOK` / `SMILE_PRICE_OUT_PER_MTOK` | 4.00 / 20.00 | Cost estimate in `/me` only |
| `SMILE_WEB_STATIC` / `SMILE_ADMIN_STATIC` | the two `dist` folders | Built website / dashboard served by the API (production) |

Switching chat to Claude later: set `SMILE_AI_PROVIDER=claude` and `ANTHROPIC_API_KEY` on the server, restart. The website
labels which mode is active.

## Troubleshooting

- *Website shows a blank page after adding packages* — stop the dev server, delete `frontend/node_modules/.vite`, start again.
- *`/me` says 404* — your address isn't on the allowlist: `admin_cli allow <ip>` or `init --allow-local` for this machine.
- *Locked out of `/me`* — see [OWNER_ACCESS.md](OWNER_ACCESS.md#if-you-get-locked-out).
