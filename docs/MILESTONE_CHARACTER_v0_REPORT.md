# Milestone report: Mini Mave character v0 (code-built)

Date: 2026-12-01 · Status: **Ready for owner review. Website work has NOT started (approval gate).**

## What was built
Mini Mave is built **entirely in three.js code** (`frontend/packages/@smile/minimave`), per the owner's decision. There are no model files. The reference sheet was the only visual source. The art direction is cute anime with toon (cel) shading.

| Area | Delivered | Where |
|---|---|---|
| Skeleton | 61 bones, Mixamo-style names, fingers and thumbs, identity rest frames | `minimave/src/core.ts` |
| Body | Skinned pieces with smooth joint blending (shoulders, elbows, knees, wrists) | `body.ts` |
| Head and face | Anime head. Big eyes (iris, pupil, highlights, thick lash line), brows, mouth with teeth, nose, ears, blush | `face.ts` |
| Face morphs | 29: blinks, ^^ happy eyes, wide, squint, 4 eye-look directions, 5 brow shapes, mouth shapes, 8 visemes (A E I O U MBP FV L), pout, smirk, blush | `face.ts`, `expressions.ts` |
| Expressions | All **25** requested presets as weight recipes, independent of outfit and animation | `expressions.ts` |
| Identity | Wavy voluminous hair with lifted front, full beard and moustache (mouth opening, smoothed edge), clear soft-square glasses (default on) | `hair.ts` |
| Wardrobe | **21 outfits across all 12 families (A–L)**, 47 garments generated from the same body shapes (always fit) | `body.ts` |
| Accessories | Glasses, watch, scarf, backpack, headphones, earbuds, motorcycle helmet | `extras.ts` |
| Props | Phone, laptop, guitar, microphone, coffee cup, book, pillow, map, carried helmet, headphones (activity), floor pouf | `extras.ts` |
| Animation clips | **63** clips (list below), every clip drives every bone, seamless loops | `clips.ts` |
| Motorcycle | Generic naked street bike: spinning wheels, steering, headlight, blinking indicators (front and rear), kickstand, seat socket, foot pegs | `bike.ts` |
| Runtime | Existing engine (state machine, expression blending, blinks, lip-sync scheduler, original songs, audio, bike scene) now accepts a code-built character | `character-engine` |
| Test app | Character Lab: 360° camera, outfit/expression/animation/accessory/prop/bike/audio/state panels, perf HUD | `apps/character-lab` |

**Clips:**
- **Core:** idle_breath, sit, stand, walk, turn
- **Gestures:** look_around, look_visitor, listen_nod, head_shake, think_glance, hand_chin, shrug_playful, point_side, greet_wave, goodbye_wave, greet_namaste, thumbs_up, heart_hands, arms_crossed, hands_pockets, lean, laugh_soft, clap, celebrate, happy_bounce, goodnight_yawn, stretch, talk_gesture
- **Dances:** dance_goofy, dance_happy, dance_celebration, dance_sway, dance_bhangra_inspired, dance_sing_along, dance_random (a medley)
- **Singing:** sing_idle, sing_mic, sing_gesture
- **Activities:** sleep, guitar_play, headphones_listen, laptop_type, laptop_think, book_read, coffee_sip, relax_lean_back, travel_look_map, phone_look
- **Bike:** bike_stand_pose, bike_helmet_hold, bike_put_helmet, bike_inspect, bike_wave_standing, bike_thumbs_up, bike_mount, bike_idle_seated, bike_ride_loop, bike_signal_left, bike_signal_right, bike_slow_stop, bike_wave, bike_thumbs_up_seated, bike_dismount

## Evidence (verified in the browser, 2026-12-01)
- The Lab loads the code character with **no missing clips and no missing nodes** (`missingClips: []`, `missingNodes: []`; 63 clips).
- **Expressions checked visually:** happy, surprised, mischievous, laughing (^^ eyes plus open smile).
- **Poses checked visually** (stepped deterministically): celebrate, greet_wave (overhead), thumbs_up, dance_bhangra_inspired (raised arms, knee lift), guitar_play, laptop_type (seated on pouf, side view).
- **Bike checked:** enters BIKE_SCENE, stands beside the bike, mount (leg swing), auto helmet, seated, left-turn signal.
- **Outfits checked:** switching to ethnic_cream, winter (scarf), beach (while dancing) and formal_suit (with heart_hands) keeps the animation running.
- `npm run build` passes: bundle 1.17 MB raw, **331 KB gzipped, including the entire character**. `vitest`: **45/45 tests pass**.

## Bugs found and fixed during verification
1. The right eyebrow and mirrored strokes were invisible because of flipped winding and backface culling. Fixed: face materials are now double-sided.
2. Interrupted crossfades left old actions with residual weight, which dragged new poses back toward old ones. Fixed in `character-engine/src/animation.ts`: every other active action now fades out when a clip starts.
3. Characters sat on air. Added a floor pouf that rides with the hips for seated clips.

## Known limitations (honest)
- **Likeness** comes from the stylised reference sheet only, with no photos. It reads as Mini Mave (hair, beard, glasses, skin tone) but is not a portrait.
- **Clothing** is shape-based (no cloth simulation). Kurta skirts and suit tails are rigid with the hips, so large leg swings can clip. Shorts read slightly skirt-like.
- **Lip-sync** is approximate (lyric- and text-timed) and labelled as such in the engine and UI. No real phoneme timestamps.
- **Songs** are 4 original lyric sets played on a WebAudio synth, not produced vocals. Audio and lip-sync playback were **not exercised in this session** (the browser pane blocks unattended audio). Engine unit tests cover the scheduler.
- **Hand-to-prop contact** is approximate (guitar strumming, cup to mouth). The bike rider's hands land near the grips, not on exact IK targets.
- The browser pane throttles `requestAnimationFrame` when hidden. Visual checks used deterministic stepping through a **dev-only** `window.__mm` hook (stripped from production builds).

## How to review
```
cd frontend
npm run dev   # http://127.0.0.1:5173
```
Try: Wardrobe (all 21 outfits), Expressions (25), Animations (63, grouped), Bike (mount → ride → signals → dismount), Audio (songs). The camera presets include a 360° turntable.

## Decision requested
Approve the character v0 to move on to the **Smile website** (full frontend, using this character), or list changes first.
