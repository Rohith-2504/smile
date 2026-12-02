# Smile ✿ — a little unexpected happiness

A small, warm website with **Mini Mave**, an AI character inspired by a real person: chat (Telugu-English), little moments and mini games,
“Little Things to Remember” (shayari, Telugu lines and thoughts — always honestly credited), surprises, original songs, a 3D character who
waves, dances and reacts — and a private, locked-down owner dashboard at `/me`.

No pressure. No expectations. Just Smile.

## Run it locally (Windows / PowerShell)

Prerequisites: Python 3.11+ (3.13 used), Node.js 20+, [uv](https://docs.astral.sh/uv/) (or plain `pip`). Everything is free and local;
no API key is needed (chat runs in a clearly labelled offline mode until you configure one).

```powershell
# 1) backend (port 8000)
cd backend
uv venv .venv -p 3.13
uv pip install -p .venv -e ".[dev]"
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

```powershell
# 2) website (port 5174) — in a second terminal
cd frontend
npm install
npm run dev:web
```

Open <http://localhost:5174>. The database (`backend/data/smile.db`) is created and migrated automatically on first start.

```powershell
# 3) optional: owner dashboard — one-time setup, then run it (port 5175)
cd backend
.venv\Scripts\python -m app.admin_cli init --allow-local
cd ..\frontend
npm run dev:me
```

Open <http://127.0.0.1:5175/me/> and sign in with your password + authenticator code. Full guide: [docs/OWNER_ACCESS.md](docs/OWNER_ACCESS.md).

**The 3D character isn't in this repository yet.** The site is complete without it: Mini Mave shows as a 2D portrait and
every other feature works. When the character assets are added under `frontend/apps/character-lab/public/assets/character/matt/`,
the site switches the 3D character on automatically. The Character Lab (`npm run dev` from `frontend/`, port 5173) needs those
assets too.

**Production:** build once and let the API serve the website, the API and `/me` from one origin —
see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Tests and builds

```powershell
cd backend; .venv\Scripts\python -m pytest          # 46 API / security / privacy / serving tests
cd ..\frontend; npx vitest run                        # 58 engine + catalogue tests
npm run build                                         # typecheck + build lab, website and /me
```

## What's where

| Path | What |
|---|---|
| `backend/` | FastAPI service: chat (streaming), personality, opt-in memory & history, thoughts, activities, analytics, `/me` API, owner CLI |
| `frontend/apps/smile` | The visitor website (React + Vite + React Three Fiber) |
| `frontend/apps/me` | The owner dashboard (served at `/me`, behind the IP gate + MFA) |
| `frontend/apps/character-lab` | Developer tool for inspecting the character, clips, framing |
| `frontend/packages/character-engine` | Character runtime: animation, expressions, blink, lip-sync, state machine, props registry, controller |
| `frontend/packages/minimave` | Mini Mave himself: rig, ~64 clips, props, moments |
| `docs/` | Architecture, API, schema, security, setup, character, owner access |

## Documentation

- [Deployment](docs/DEPLOYMENT.md) · [Architecture](docs/ARCHITECTURE.md) · [API](docs/API_DOCUMENTATION.md) · [Database schema](docs/DATABASE_SCHEMA.md)
- [Security](docs/SECURITY.md) · [Environment setup](docs/ENVIRONMENT_SETUP.md) · [Owner access & recovery](docs/OWNER_ACCESS.md)
- [Character integration](docs/CHARACTER_INTEGRATION.md) · [Technical inventory & spec decisions](docs/TECHNICAL_INVENTORY.md)
- Status: [PROJECT_STATUS.md](PROJECT_STATUS.md) · [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) · [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md)

## Principles

- Mini Mave says he's an AI character, never claims to be the person, never pressures, never diagnoses; crisis messages show real helplines first.
- Nothing personal is kept unless the visitor opts in (memory, saved chats, return-visit counts) — and all of it can be exported or deleted.
- The owner dashboard shows aggregates only; it can't read conversations or memories.
- Real authors only for real words; anything else is marked as written for Smile.
