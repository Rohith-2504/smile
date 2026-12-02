# Smile frontend (npm workspace)

| Package | Purpose |
|---|---|
| `packages/character-engine` | Framework-free TypeScript runtime for Mini Mave: loader, outfit / expression / blink / animation controllers, the character state machine, lip-sync, audio (original synth songs, browser speech), bike scene and perf stats. |
| `apps/character-lab` | Standalone Character Lab (Vite + React + React Three Fiber) for testing the character without the Smile site. |

The asset contract is in [`character/docs/RUNTIME_CONTRACT.md`](../character/docs/RUNTIME_CONTRACT.md).

## Commands (run in `frontend/`)
```powershell
npm install
npm run dev      # Character Lab at http://127.0.0.1:5173
npm test         # Vitest unit tests (engine)
npm run build    # typecheck engine + typecheck & build the Lab
```

## Assets
The Lab loads `apps/character-lab/public/assets/character/manifest.json`, then the GLB it names (`minimave_v0.glb`). The bike GLB loads only when the bike scene opens.
- These files come from the Blender build in `character/scripts/`. Copy `character/exports/*` into that folder.
- If they are missing, the Lab shows **"Character assets not built yet"**. It never substitutes a placeholder model.
- GLBs may use meshopt compression (decoder included). Draco and KTX2 are **not** wired up yet.

## Honesty labels
- **Songs:** original lyrics and melodies, synthesised in the browser. The audio is "synth demo audio", not a sung vocal.
- **Lip-sync for songs:** timed from lyric syllables. Approximate.
- **Speech test:** browser `speechSynthesis`, with visemes from word-boundary events. Approximate.
- **Exact lip-sync** requires phoneme/viseme timestamps (TTS alignment or Rhubarb). `VisemeTimeline.approximate` is set accordingly.

## State machine
See `packages/character-engine/src/stateMachine.ts`:
- **16 states.** Each defines its clip, expression, allowed next states and a timeout guard.
- **Priorities:** SAFETY > USER > AUDIO > CONVERSATION > AMBIENT.
- **Interruptions:** a request needs priority ≥ the current state's hold. USER requests may route through IDLE when no direct transition exists. `stop()` always returns to IDLE.
- **Once-clips** return to IDLE when they finish.
