# API

Interactive OpenAPI docs: <http://localhost:8000/api/docs> (schema at `/api/openapi.json`). All bodies are JSON; errors are
`{"detail": "..."}` with a friendly message. Visitor endpoints are rate-limited per client (default 120/min; chat 20/min).

The spec suggested `/api/auth/*`, `/api/admin/*`, `/api/settings` and `/api/memory/consent`. They map to what's below:
owner sign-in lives under `/api/me/*` (behind the IP gate), consent is one endpoint for all kinds, and visitor preferences stay
in the browser (nothing personal to store).

## Visitor

| Method & path | Purpose |
|---|---|
| `GET /api/health` | `{ok, version, provider, offline, db}` |
| `GET /api/site` | Owner-managed greeting / intro and switched-off features |
| `POST /api/chat` | Streams SSE. Body: `{sessionId, messages[], useMemory?, mood?, mode?: auto\|goofy\|caring\|mischievous, conversationId?, saveHistory?}`. Events: `meta {provider, offline, memory, mode, conversationId}` → `support {category, text}`? → `delta {text}`… → `done {reaction, safety, mode, action, thought}` or `error {message, retryable}` |
| `GET /api/chat/conversations` | Saved conversations (needs history consent; `{enabled:false}` otherwise) |
| `GET /api/chat/conversations/{id}` | One saved conversation (owner of the cookie only) |
| `DELETE /api/chat/conversations/{id}` · `DELETE /api/chat/conversations` | Delete one / all |
| `GET /api/consent` · `PUT /api/consent` | `{analytics, memory, history, updatedAt, reference}` — turning history off deletes saved chats |
| `GET /api/memory` · `POST /api/memory` · `PATCH /api/memory/{id}` · `DELETE /api/memory/{id}` · `DELETE /api/memory` | Opt-in memory (403 until memory consent) |
| `GET /api/memory/export` | Download everything linked to the visitor (JSON) |
| `DELETE /api/data` | Forget the visitor (memory, saved chats, consent records, event link) |
| `POST /api/events` | Allow-listed analytics events (GPC/DNT honoured) |
| `GET /api/activities` | Activity catalogue + content (happiness, questions, compliments, challenges, games, moods, quiz…) |
| `POST /api/activities/start` · `POST /api/activities/complete` | `{sessionId, activity, result?}` — recorded like events |
| `GET /api/character/config` | Outfits / accessories / props / bike with honest `status` (`ready`, `simple`, `planned`) + hidden clips |
| `POST /api/character/events` | `{sessionId, event, props}` for character interactions |
| `GET /api/thoughts/categories` · `GET /api/thoughts?category=` · `GET /api/thoughts/today` · `GET /api/thoughts/random?category=&mood=&exclude=` · `GET /api/thoughts/{id}` | Published thoughts only, each with `credit` and `attribution` |

## Owner (`/api/me/*`)

Reachable only from allow-listed addresses (404 otherwise). Every request after sign-in needs the session cookie; every
state-changing request needs `X-Smile-Admin: 1` and an allowed Origin. ★ = also needs `{password, code}` (fresh TOTP).

| Method & path | Purpose |
|---|---|
| `GET status` · `POST login` · `POST logout` · `GET session` | Sign-in with password + TOTP or a recovery code |
| `POST recover-ip` | Break-glass from a new address (password + TOTP + recovery code); 404 on any failure |
| `GET overview\|visitors\|features\|character\|conversations?days=` | Aggregates |
| `GET privacy` · `GET system` · `GET security` · `GET config` · `GET health` | Consent/memory counts, system & requests, audit/sessions/allowlist, settings, asset & service health |
| `GET sessions` · `POST sessions/{id}/revoke` · `POST sessions/revoke-others` | Owner sessions |
| `POST allowlist` ★ · `POST allowlist/{id}/remove` ★ · `POST password` ★ · `POST recovery-codes` ★ · `PUT config` ★ | Security & retention changes |
| `GET thoughts` · `POST thoughts` · `PUT thoughts/{id}` · `POST thoughts/{id}/delete` · `POST thoughts/{id}/daily` | Little Things to Remember CMS (server enforces honest attribution) |
| `GET site` · `PUT site` | Greeting, features, hidden clips/items |
| `GET export/analytics.csv?days=` | Day × event × value counts (no ids) |
| `POST visitor-data/delete` ★ | Delete a visitor's data by the reference code they give you |
| `POST analytics/clear` ★ | Clear events / chat stats / request metrics (all, or before a date) |

## Owner CLI

`python -m app.admin_cli init|reset|status|allow|disallow|list-allow|unlock|revoke-sessions|audit|remove-owner` — see
[OWNER_ACCESS.md](OWNER_ACCESS.md).
