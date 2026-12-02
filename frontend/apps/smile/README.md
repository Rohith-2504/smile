# Smile ✿ website (`@smile/web`)

React + TypeScript + Vite + React Three Fiber. Mobile-first; Mini Mave (shared `@smile/character-engine` +
`@smile/minimave`) is the persistent centrepiece across every route.

## Run (dev)

1. Backend: see `backend/README.md` (port 8000).
2. Website: `npm run dev:web` from `frontend/` → http://localhost:5174 (proxies `/api` to the backend).

Character assets are shared with the Character Lab (`apps/character-lab/public`, set as this app's `publicDir`).

## Sections

| Route | What it is |
|---|---|
| `/` | Welcome: short intro, Enter / Skip, sound toggle; Mini Mave loads in the background |
| `/home` | Character stage, greeting, activity cards, moods & moves, wardrobe shortcut |
| `/chat` | Streaming chat: stop, retry, copy, clear, voice replies (browser TTS), optional mic (browser speech-to-text), memory badge, offline label; Mini Mave listens / thinks / reacts; conversation moments bring out props |
| `/play` | Mood picker (optional), mini quiz (just for fun), silly prompts (no repeats per visit), light challenges |
| `/surprise` | Kind note, flower bloom, original song, dance, celebration — all skippable |
| `/music` | Original songs with lyric captions, volume, Stop |
| `/reminders` | Kind notes, tiny care ideas, an opt-in in-tab break reminder |
| `/wardrobe` | Outfit + accessories (created only when switched on) |
| `/settings` | Sound, voice, motion, text size, contrast, memory (opt-in, review/edit/delete), analytics choice, delete all data |
| `/about` | AI disclosure, purpose, boundaries, help lines, credits |

## Behaviour guarantees

- No autoplay audio; sound is off until the visitor turns it on (or taps Play on a song).
- Reduced motion follows the device unless overridden in Settings.
- If 3D fails or is slow: poster with Retry/Cancel, everything else keeps working (error boundaries around the stage and screens).
- Only harmless preferences in `localStorage`; consent lives on the server.
