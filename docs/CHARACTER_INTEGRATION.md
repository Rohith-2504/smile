# Character integration

## The asset

Mini Mave is the owner's own Character Creator 3+ model (“Matt”), exported to
`frontend/apps/character-lab/public/assets/character/matt/minimave_matt.glb` (shared by the Lab and the website via Vite
`publicDir`). It has the CC3+ skeleton (`CC_Base_*` bones, including finger and forearm-twist bones), facial morph targets
(smiles, brows, eye looks, blinks, visemes), and the owner's own talking performance capture (`performance`).
Props: `armchair.glb`, `laptop.glb`, `headphones.glb` (owner-supplied) plus simple built-in props made in code.

## Layers

| Layer | Where | Responsibility |
|---|---|---|
| Loader | `minimave/src/matt.ts` (`loadMiniMave`) | Loads the GLB, fixes materials and hair sorting, grounds and scales, builds the `PoseRig`, the clip library, props and the manifest |
| Rig | `minimave/src/rig.ts` (`PoseRig`) | Authors poses on the real skeleton: body-frame FK, two-bone IK (arms/legs, feet planted), finger curl/spread, forearm twist, landmarks for hand targets |
| Clips | `minimave/src/library.ts` | ~63 clips: idles, 29 gestures, 12 dances, 3 singing, locomotion, sitting, activities (+ the owner's `performance`) |
| Engine | `character-engine/src/instance.ts` | Animation mixer & crossfades, 22-state machine with priorities, expressions + blink + gaze + lip-sync, idle director, look-at, audio/songs, moments, props registry |
| Controller | `character-engine/src/controller.ts` | Stable app API (below) with capability checks and fallbacks |
| Stage | `apps/smile/src/character/Stage.tsx` | R3F canvas, lights, shadow-catcher floor, camera framing from animated bounds, pointer look, click reactions |

## Controller API

```ts
const c = new CharacterController(instance, (event, props) => track(event, props));
c.capabilities();                 // { clips, expressions, outfits, objects, morphs: {smile, blink, visemes, gaze}, speech }
c.playAnimation("dance_bhangra_inspired", { forMs: 9000 });  // missing clip → closest family member, or false
c.stopAnimation();
c.setExpression("laughing", 3000); // unknown expression → false
c.setMood("tired");                // face + (if available) a gentle clip
c.setCharacterMode("mischievous"); // goofy | caring | mischievous — a lasting-but-gentle face
c.setOutfit("signature");          // only outfits the manifest has
c.setAccessory("acc_watch", true); // only registered objects
c.lookAt({ x: 0, y: 1.6, z: 1 }); c.blink(); c.speak("Hi!"); c.listen(true);
```

## States, interactions, priorities

States: idle, listening, thinking, speaking, happy, laughing, caring, mischievous, surprised, sleepy, relaxed, singing, dancing,
walking, sitting, celebrating, gesturing… (`stateMachine.ts`). Requests carry a priority (ambient < conversation < user <
safety); lower-priority requests never interrupt higher ones, and moments (laptop, reading, music…) are never interrupted by chat.

Website interactions: click head → playful reaction; click hand → wave; click body/outfit → acknowledgement (+ wardrobe on the
Mini Mave page); hover → eyes/head follow the pointer (optional, off with reduced motion); typing → listening; waiting →
thinking; reply → reaction or the action the backend suggests (dance / sing / celebrate / wave / think, auto-returning to idle).
Clicks have a 1.2 s cooldown.

## Wardrobe & props

The manifest (`backend/app/site_config.py`, served at `/api/character/config`) lists all 21 outfits, 7 accessories and 9 props
with an honest status: `ready` (real asset), `simple` (built-in geometry), `planned` (not made yet — shown as “coming later”).
Today only **Signature casual** is a real outfit (the model's own clothing). New outfits need separate garment meshes fitted to
the CC3+ body (see the fine-tuning report). Props and accessories load only when chosen (`SceneObjectRegistry`); the default scene
contains only Mini Mave.

**Bike:** not available — no motorcycle model is in the project. Adding a bike GLB as a registry object is the integration point;
it must never appear automatically, and riding requires a model aligned to the skeleton (no fake riding).

## Music & lip-sync

Original songs (`character-engine/src/songs.ts`) are sung with the browser's speech synthesis plus timed captions; lip-sync uses
viseme morphs on an approximate schedule (labelled as approximate). Real audio generation would plug in behind
`AudioController` as a provider; none is configured, so nothing claims it.

## Adding animation

- PoseRig clips: `library.ts` (`add(id, label, group, loop, duration, (t, r) => …)`); also add the id to the backend catalogue
  (`backend/app/content/clips.py`) — a vitest check fails if they drift.
- Mocap: `character/scripts/convert_mocap.py` (FBX → skeleton-only GLB) + an entry in `minimave/src/dances.ts`; bone names are
  mapped by `mocap.ts` (Mixamo, HumanIK, UE mannequin).

## Performance

One instance per visit; GLB loaded lazily with a 45 s timeout and a 2D poster fallback (also when WebGL is unavailable);
DPR capped at 2; one shadow-casting light; props created on demand and disposed with the instance.
