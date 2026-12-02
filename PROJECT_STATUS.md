# Project Status — SMILE ✿ / Mini Mave

Last updated: 2026-12-01 (Mini Mave = owner's Character Creator model "Matt"; conversation moments)

| Milestone | Status | Evidence |
|---|---|---|
| 1 Discovery | **Draft complete. Awaiting owner decisions D1–D5.** | `docs/00_PHASE0_TECHNICAL_PLAN.md` |
| 2–5 Character | **Matt build done and verified in the browser.** Owner CC3+ model, 34 face morphs, 51 clips (incl. owner performance capture), 7 conversation moments, owner props (armchair, laptop, JBL headphones, cat, German Shepherd). Bike removed. | this file § Current character; `character/scripts/build_matt.py` |
| 6 Character approval | **Awaiting owner review** | — |
| 7–8 Smile website + backend | **Built and verified in the browser** (owner asked to build the visitor site before character fine-tuning). All 15 sections, streaming chat, opt-in memory, consent, privacy-first analytics, safety helplines. | `frontend/apps/smile`, `backend/`, this file § Website |
| 9 `/me` owner dashboard | Not started (next after website review) | — |
| 10 Release | Not started | — |

## Environment found
- Windows 11, Ryzen 7 7445HS, 15 GB RAM, RTX 4050 Laptop 6 GB, B: 65 GB free.
- Node 22.20, Python 3.13, git. **Not present:** Docker, PostgreSQL.
- Installed 2026-12-01:
  - Blender 4.5.10 LTS (`C:\Program Files\Blender Foundation\Blender 4.5\`) with the VRM format add-on (extensions.blender.org)
  - VRoid Studio 2.3.0
  - uv 0.13.10
- Blender MCP bridge: installed with owner approval 2026-12-01.
  - Add-on enabled in Blender; it listens on `127.0.0.1:9876` only when the Blender window is open.
  - The server (`uvx blender-mcp`, v2.0.0) is registered in `.mcp.json`. It becomes available in the next Claude Code session, after approval.
- Art direction switched to **cute anime 3D** (TD-11). Pipeline is now VRoid → VRM → Blender → three-vrm (TD-12/13).
- Project folder is not a git repository yet.

## Inputs received
- 3 specification documents (copied to `docs/specs/`).
- 1 reference sheet (extracted to `character/reference/`).
- **Missing:** the original photographs.

## Direction changes (owner, 2026-12-01)
- Art direction: cute anime 3D (TD-11).
- Character built **purely in three.js code**, using only the reference sheet (TD-14). The Blender/VRoid scripts in `character/scripts/` are paused and kept for reference.
- The full Smile frontend comes **after** character approval.

## Current character (2026-12-01)
- **Model:** owner's Character Creator 3+ "Matt" (owner licence), built by `character/scripts/build_matt.py` (Blender 4.5, headless) → `public/assets/character/matt/minimave_matt.glb` (4.6 MB, WebP + meshopt).
- **Face:** 34 body + 3 tongue morphs baked from CC keys, jaw rotation baked into the mouth keys, eye-look keys.
- **Rendering:**
  - hair is drawn in two passes (alpha-tested core plus a blended soft edge), which fixes the "straw" look
  - calmer default lighting (key 1.4, fill 0.6, env 0.5)
- **Camera (Lab):**
  - framings, not positions: Face (default), ¾ face, Upper body, Full body
  - distance is solved from the viewport aspect, so he always fits the screen
  - follows the head (stays framed when he sits)
  - no zoom or pan; orbit only
- **Conversation moments:** props appear only while a chat topic lasts (`detectIntent` keywords, English + Telugu-English).

  | Moment | Props | Example trigger |
  |---|---|---|
  | working | owner laptop on his lap + armchair | "working on my assignment" |
  | thinking_work | laptop, hand at chin | "stuck on a bug" |
  | relaxing | armchair | "lets chill" |
  | music | owner JBL headphones | "listen to music" |
  | reading | open book on his lap, armchair | "reading a novel" |
  | cat | owner cat beside him | "my cat", "pilli" |
  | dog | owner German Shepherd beside him | "my dog", "kukka" |

- **Owner props:** converted by `character/scripts/build_prop.py` + `character/tools/gltf.mjs optimize`.

  | Prop | Size |
  |---|---|
  | armchair | 285 KB |
  | laptop | 532 KB |
  | headphones | 374 KB |
  | cat | 706 KB |
  | dog | 671 KB |

- **Bike removed** (owner request).
- **Checks:** 48/48 engine tests pass; `npm run build` passes.

## Website (2026-12-02)
- **Frontend** `frontend/apps/smile` (`npm run dev:web`, port 5174). Mobile-first; desktop puts Mini Mave beside the content.
  Routes: welcome, home, chat, play (mood / quiz / prompts / challenges), surprise, music, reminders, wardrobe, settings & privacy, about.
- **Backend** `backend/` (FastAPI + SQLite with versioned migrations; port 8000). Chat streams over SSE; `offline` provider by
  default (free, local, labelled); `claude` provider when an Anthropic key/profile is configured on the server.
- **Verified in the running app:** welcome → home (character loads lazily, waves hello), chat end-to-end (AI disclosure,
  crisis → helplines + caring follow-up, "working on my assignment" → sits with the laptop, "done with work" → stands up),
  quiz → celebrate, memory opt-in/add/edit/delete, delete-all-data, song with captions + Stop, wardrobe accessory on demand,
  no console errors across all routes, no horizontal overflow at 360 px, desktop layout at 1280 px.
- **Tests:** 54 frontend (engine) + 12 backend, production builds of the lab and the website pass.

## Master spec round (2026-12-02/03)
- **Owner dashboard `/me` — done and verified.** IP allowlist gate (404 for everyone else, trusted-proxy aware, fail closed),
  scrypt + TOTP + recovery codes, lockout, server-side sessions, CSRF, step-up for changes, audit log, break-glass, owner CLI.
  Sections: overview, visitors & sessions, features, character & animation, wardrobe, audio & music, conversations & AI,
  thoughts CMS, site & character management, consent & privacy, memory, system & API, errors, security & audit, data
  management, configuration. Verified in a browser against an isolated test database (since deleted).
- **Backend additions:** opt-in conversation history (separate consent, visitor-only), personality modes (goofy / caring /
  mischievous) chosen from context, character actions from chat, Little Things to Remember (sourced library + public API +
  CMS rules), activities API, character config with honest asset statuses, memory export, delete-by-reference, CSV export,
  clear analytics, asset/service health. `db.x` now returns affected rows for UPDATE/DELETE (bug fix).
- **Website redesign** to the UI/UX spec: ivory/rose/lavender/peach palette, Playfair / DM Sans / Cormorant / Caveat
  (self-hosted), intro flower, top navigation (Home · Mini Mave · Little Moments · Thoughts · Surprises), editorial home
  (hero with 3D Mini Mave, meet, explore mosaic, today's thought, random happiness, envelope surprise), Mini Mave page with
  Chat / Wardrobe / Expressions / Animations / Activities / Bike tabs, Little Moments (13 activities incl. 4 mini games),
  Thoughts (book layout, categories, favourites, share as text/image), Surprises (bloom, hidden note, celebration, random
  thought, ask Mave, little bird), Settings (sound, motion & liveliness, chat mode + saved chats, memory, analytics,
  accessibility, data export/delete). Click reactions on the character, pointer look, reduced-motion support throughout.
- **Character controller facade** (`CharacterController`) with the spec's methods and capability fallbacks.
- **Tests:** backend 42 (incl. 21 `/me` security + 9 experience), frontend 58; all builds pass.
- **Docs:** README, ARCHITECTURE, API_DOCUMENTATION, DATABASE_SCHEMA, SECURITY, ENVIRONMENT_SETUP, CHARACTER_INTEGRATION,
  OWNER_ACCESS, TECHNICAL_INVENTORY (in `docs/`).
