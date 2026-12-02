# Technical inventory & gap analysis

Snapshot taken before the "master implementation", "Little Things to Remember" and "UI/UX master" passes (2 Dec 2026).
Purpose: keep what works, build only what's missing, and record every place where the specs conflict and which way we went.

## What exists

| Area | Stack / location | State |
|---|---|---|
| Workspace | `frontend/` npm workspace: `packages/character-engine`, `packages/minimave`, `apps/character-lab` (5173), `apps/smile` (5174), `apps/me` (5175) | Builds; vitest 54/54 |
| Website | React 18 + Vite 5 + React Three Fiber 8, plain CSS, history router | Welcome, Home, Chat, Play, Surprise, Music, Reminders, Wardrobe, Settings, About |
| Character | Owner's Character Creator model "Matt" → `minimave_matt.glb`; skeleton-driven `PoseRig` (FK/IK, fingers, twist); ~63 clips incl. 12 dances, 3 singing; 13 expressions with blink, gaze and lip-sync morphs; 22-state machine; scene-object registry (props load only on request) | Verified in browser; see `PROJECT_STATUS.md` |
| Backend | FastAPI + SQLite, raw SQL with versioned migrations (`backend/app/migrations`) | pytest 33/33 |
| AI | Provider abstraction: `offline` (free, local, default) or `claude` (Anthropic SDK, server-side key) | Streaming SSE; helplines before model output |
| Privacy | Opt-in memory + analytics consent, consent log, delete-all, GPC/DNT honoured, no IPs/content in analytics | Tested |
| Owner dashboard | `/me`: IP allowlist gate (404), scrypt + TOTP + recovery codes, lockout, sessions, CSRF, audit, 13 sections | Tested (pytest + browser) |

## Decisions where the specs disagree

| Topic | Specs say | Decision | Why |
|---|---|---|---|
| LLM | "Gemini API or another configurable provider" | Keep the provider abstraction (`offline` default, `claude` optional) | Earlier instruction: no paid APIs/keys by default; spec allows keeping the stack |
| ORM | SQLAlchemy | Keep raw SQL + migrations | Working, tested, portable SQL; swapping adds risk (spec allows) |
| Password hashing | Argon2 "or equivalent" | scrypt (memory-hard, stdlib) | Equivalent class; no native build dependency |
| Styling | Tailwind / CSS modules / consistent architecture | One token-based CSS system per app | Consistent architecture already in place |
| Conversations in `/me` | Master: only with consent · UI/UX: never exposed · earlier `/me` directive: never | **Never shown in `/me`** | Most recent + most protective instruction |
| Memory contents in `/me` | Master: view/edit · UI/UX: no private data | Owner sees counts + consent status and can delete a visitor's data by a reference code the visitor gives them; contents stay with the visitor | Privacy; consistent with the latest spec |
| Conversation history | Master: history, `GET /api/chat/conversations` | **Opt-in** server-side history (separate consent), visitor can list/delete; off by default | Spec feature, with consent |
| Bike | Earlier: "remove bike" · new specs: optional bike, never automatic | Bike stays a registry slot that is *unavailable*: no bike asset exists any more. UI says so honestly; adding a GLB later enables it | No fake asset |
| Outfits | 21 outfits | Manifest lists all 21; only "signature" is implemented; the rest are marked *not made yet* | Spec: never pretend |
| Fonts | Playfair Display, DM Sans, Cormorant Garamond, Caveat | Self-hosted via `@fontsource/*` (OFL) | No third-party font requests (privacy) |

## Gaps to build

Backend
- Opt-in conversation history (conversations, messages tables; consent kind `history`), list / read / delete own.
- Activities API (catalogue, start/complete events), character config + interaction events, visitor settings API.
- Personality modes (goofy / caring / mischievous) chosen from context; Telugu-English phrases used sparingly; mode returned to the UI.
- Memory export (JSON) + clear labelling of temporary context vs approved memory.
- "Little Things to Remember": thoughts table with attribution fields, public API (today / random / by category), owner CMS in `/me`.
- `/me`: content management, character/animation/outfit availability + enable/disable on the site, asset availability check, aggregate CSV export, delete-visitor-by-reference, clear analytics, AI provider health.

Website (UI/UX spec)
- New design system (palette, fonts, radii, motion), short intro loader, top navigation: Home · Mini Mave · Little Moments · Thoughts · Surprises.
- Editorial home (hero + 3D Mini Mave, sections: Meet Mini Mave, Little Things to Explore, Today's Thought, Random Happiness, A Small Surprise, footer).
- Mini Mave page: stage + control panel tabs (Wardrobe, Expressions, Animations, Activities, Bike, Chat); click-on-character reactions (head / hand / body).
- Little Moments: varied card layout — random happiness, tiny challenges, fun questions, mini games, compliments, mood activities, good morning / goodnight.
- Thoughts: featured thought, categories, attribution + source + translation, prev/next, random, favourites (local), share (text + image).
- Chat: timestamps, typing indicator, history (opt-in), mode indicator, compact character header on mobile.
- Settings: animation preferences, chat preferences, history consent + clear history, data reference code.

Character
- Controller facade with the spec's method names (`setMood`, `setExpression`, `playAnimation`, `stopAnimation`, `setOutfit`, `setAccessory`, `lookAt`, `blink`, `speak`, `setCharacterMode`) that checks what the model supports and falls back.
- Then Phase I: fine-tuning pass + report.
