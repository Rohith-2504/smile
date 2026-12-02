# Smile ✿ backend

FastAPI service behind the Smile website: Mini Mave chat (streaming), consent-based memory, consent records,
first-party privacy-conscious analytics. SQLite for local prototyping (schema in `app/migrations/`, portable to PostgreSQL).

## Run

```powershell
cd backend
uv venv .venv -p 3.13
uv pip install -p .venv -e ".[dev]"
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

The website's dev server (`frontend/apps/smile`, port 5174) proxies `/api` here. Tests: `.venv\Scripts\python -m pytest`.

## Configuration

Environment variables only — see `.env.example`. Nothing secret is in the code or the frontend.

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | — | PostgreSQL connection string (e.g. Supabase's Transaction pooler URI). When set, it's used instead of the SQLite file. Also read: `SMILE_DATABASE_URL`, `POSTGRES_URL`. Percent-encode special characters in the password (`@` → `%40`). |
| `SMILE_AI_PROVIDER` | `offline` | `offline` = free, local, simple rule-based replies (clearly labelled on the site). `claude` = Anthropic API. `gemini` = Google Gemini API (has a free tier). |
| `ANTHROPIC_API_KEY` | — | Only for `claude`; server-side. An `ant auth login` profile on the server also works. |
| `SMILE_CLAUDE_MODEL` / `SMILE_CLAUDE_EFFORT` | `claude-opus-5-5` / `low` | Model and effort (low = quick chat replies). Server-side refusal fallbacks are on. |
| `GEMINI_API_KEY` | — | Only for `gemini`; server-side. Create one at aistudio.google.com (`GOOGLE_API_KEY` also works). |
| `SMILE_GEMINI_MODEL` | `auto` | `auto` asks Google which models the key can use and takes the newest standard Flash model. Or pin an exact model id. |
| `SMILE_ALLOWED_ORIGINS` | localhost:5174 | Browser origins allowed to call the API with cookies. |
| `SMILE_TRUSTED_PROXIES` | — | CIDRs of reverse proxies whose `X-Forwarded-For` may be trusted. Empty = header ignored. |
| `SMILE_COOKIE_SECURE` | `false` | Set `true` behind HTTPS. |
| `SMILE_CHAT_RATE_PER_MIN` / `SMILE_API_RATE_PER_MIN` | 20 / 120 | Per-client rate limits. |
| `SMILE_EVENT_RETENTION_DAYS` | 90 | Default retention for analytics events (the owner can change it in `/me`). |
| `SMILE_ADMIN_ORIGINS` | localhost:5175, :8000 | Browser origins allowed to make changes in `/me`. |
| `SMILE_ADMIN_STATIC` | `frontend/apps/me/dist` | Built owner dashboard, served at `/me` behind the IP gate. |
| `SMILE_PRICE_IN_PER_MTOK` / `SMILE_PRICE_OUT_PER_MTOK` | 4.00 / 20.00 (0 / 0 for `gemini`) | Only for the cost estimate in `/me`. Gemini assumes its free tier. |

## API

| Method & path | Purpose |
|---|---|
| `GET /api/health` | Status, provider, offline flag |
| `POST /api/chat` | Streams `meta` → (`support`) → `delta`… → `done` {reaction, safety} or `error` (SSE). Body: `{sessionId, messages[], useMemory}` |
| `GET/PUT /api/consent` | Analytics / memory consent (a visitor record + random cookie is created only when the visitor opts in) |
| `GET/POST /api/memory`, `PATCH/DELETE /api/memory/{id}`, `DELETE /api/memory` | Opt-in memory: list, add, edit, delete one, clear all (403 until memory consent) |
| `DELETE /api/data` | Forget the visitor: memories, consent log, link between events and the visitor; logs a completed deletion request |
| `POST /api/events` | Allow-listed event names and values only; GPC / DNT honoured |

## Privacy and safety by design

- Conversations are **never stored**; `chat_stats` keeps only provider, latency, ok/error kind, an aggregate safety category and token counts.
- Analytics: event names + allow-listed values; no IP, no message text, coarse device/browser only; visitor id only with consent.
- Crisis / medical / abuse disclosures get a server-side supportive message with real helplines (Tele-MANAS 14416, 112, 181, 1098)
  **before** any model output, so help appears even if the AI provider is offline.
- `X-Forwarded-For` is trusted only from configured proxies; security headers on every response; no stack traces to clients.

## Owner dashboard (`/me`)

`/api/me/*` and `/me/*` are reachable only from allow-listed addresses (everyone else gets a plain 404), and need the owner's
password + authenticator code. Set it up with `.venv\Scripts\python -m app.admin_cli init --allow-local`.
Full guide, including how to recover access: [`docs/OWNER_ACCESS.md`](../docs/OWNER_ACCESS.md).

| Method & path | Purpose |
|---|---|
| `GET /api/me/status` | Is an owner set up / locked? |
| `POST /api/me/login`, `POST /api/me/logout`, `GET /api/me/session` | Sign-in (password + TOTP or recovery code) |
| `GET /api/me/{overview,visitors,features,character,conversations,privacy,system,security,config}` | Aggregates (owner session) |
| `GET /api/me/sessions`, `POST /api/me/sessions/{id}/revoke`, `POST /api/me/sessions/revoke-others` | Owner sessions |
| `POST /api/me/allowlist`, `POST /api/me/allowlist/{id}/remove`, `POST /api/me/password`, `POST /api/me/recovery-codes`, `PUT /api/me/config` | Changes — each needs password + fresh code |
| `POST /api/me/recover-ip` | Emergency unlock from a new address (password + code + recovery code) |

State-changing admin requests need the `X-Smile-Admin: 1` header (CSRF) and an allowed Origin.
