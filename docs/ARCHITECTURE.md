# Architecture

```
 Browser ──────────────────────────────────────────────────────────────────────────────┐
 │  Website  (frontend/apps/smile, :5174)          Owner dashboard (frontend/apps/me)  │
 │  React 18 · Vite 5 · React Three Fiber          React 18 · Vite · plain SVG charts  │
 │  Motion · Lucide · self-hosted fonts            served at /me behind the IP gate    │
 │      │  uses                                                                         │
 │  @smile/character-engine  ◄──  @smile/minimave (Mini Mave: rig, clips, props)        │
 └──────┼───────────────────────────────────────────────────────┼──────────────────────┘
        │ /api/*  (same origin; Vite proxies in dev)             │ /api/me/*  (+ X-Smile-Admin header)
 ┌──────▼───────────────────────────────────────────────────────▼──────────────────────┐
 │  FastAPI (backend/app)                                                               │
 │   middleware: request metrics → /me IP gate → security headers → CORS                │
 │   routes/      chat · history · privacy (consent, memory, export, delete) · events  │
 │                experience (site, activities, character) · thoughts                  │
 │   admin/       auth (scrypt, TOTP, recovery, sessions, allowlist, audit) · gate      │
 │                routes (sign-in, security, config) · manage (CMS, site, data) · stats │
 │   services/    ai (offline | Claude) · persona · personality · safety · reaction     │
 │                thoughts                                                              │
 │   content/     activities · thoughts_seed (sourced) · clips catalogue                │
 │   db.py        SQLite + versioned SQL migrations (migrations/000N_*.sql)             │
 │   admin_cli.py owner setup / recovery from the server itself                         │
 └──────────────────────────────────────────────────────────────────────────────────────┘
```

## Request flows

**Chat.** `POST /api/chat` → validate → safety classifier (crisis/medical/abuse) → personality picks a mode (safety ⇒ caring;
then the visitor's preference; then the message; then a picked mood) → if a thought was asked for, a few *published, sourced*
library thoughts are offered to the model as the only quotable text → provider streams (SSE): `meta` → `support` (helplines,
before any model text) → `delta`… → `done {reaction, mode, action, thought}`. Only aggregate stats are stored, unless the visitor
switched on saved conversations and the request says `saveHistory`.

**Character.** One `CharacterInstance` per visit (loaded lazily, reused by every page). Apps drive it through
`CharacterController` (`setMood`, `setExpression`, `playAnimation`, `stopAnimation`, `setOutfit`, `setAccessory`, `lookAt`,
`blink`, `speak`, `setCharacterMode`), which checks what the model actually has and falls back or refuses rather than faking.
Chat `done.action` (dance / sing / celebrate / wave / think) and `done.mode` map onto clips and faces.

**Owner.** `/me/*` and `/api/me/*` → IP gate (allowlist; trusted-proxy aware; 404 otherwise) → owner session (HttpOnly,
SameSite=Strict) → CSRF header + Origin → for changes, a fresh password + TOTP step-up → audit log.

## Key decisions

See `TECHNICAL_DECISIONS.md` and `docs/TECHNICAL_INVENTORY.md` (including where the specs disagreed and which way we went).
Highlights: provider abstraction with a free offline default; raw SQL with migrations (portable to PostgreSQL); scrypt + TOTP
(stdlib) with AES-GCM-encrypted authenticator secret; conversations never readable by the owner; thoughts must be sourced to
be published; one shared 3D instance; the default scene contains only Mini Mave.

## Scaling notes

The rate limiter and break-glass counters are in-memory (single process). To run several workers, move them to a shared store
(Redis) and switch SQLite to PostgreSQL (the SQL is standard; `json_extract` → `->>`).
