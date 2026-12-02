# Known Limitations (current)

- **No real photographs received.** The reference sheet appears AI-generated and is inconsistent between panels. Likeness cannot be locked from it alone.
- **Claude cannot operate GUI 3D tools** (Character Creator, Mixamo website, mocap apps) or sculpt likeness by hand. Those steps need the owner or a 3D artist following written recipes. Claude scripts, validates and integrates.
- **Mixamo has no API.** Clips are downloaded manually.
- **Licences are not yet confirmed** with vendors (Reallusion web distribution, ElevenLabs music tier, Meshy/Tripo plan). Notes in the plan come from web research.
- **Telugu / code-mixed TTS quality is unverified.**
- **On-demand song lip-sync will be approximate.**
- **Docker and PostgreSQL are not installed** on the dev machine.
- **VRoid Studio is GUI-only.** The base anime model (face, hair, beard, glasses, outfits) is built by hand in VRoid. Claude can do the Blender steps headlessly (validation, export, props, bike, renders) without the MCP bridge.
- **The Blender MCP bridge executes code sent to `127.0.0.1:9876` while Blender is open.** Any local program could use it. Close Blender, or untick its auto-start in the add-on panel, when it's not in use. Telemetry is off unless enabled in add-on preferences.
- **VRoid has no built-in beard.** The beard will be a hair-editor mesh or a face-texture layer and must be checked from every angle.
- **IP allowlisting alone is unreliable under CGNAT.** See TD-09.

## Character v0 (code-built)
- Likeness comes from the stylised reference sheet only, not a portrait.
- No cloth simulation. Long kurtas and suit tails are rigid with the hips, and wide leg swings can clip. Shorts read slightly skirt-like.
- Lip-sync is approximate (lyric- and text-timed). Songs are synth demos with original lyrics. Audio was not exercised in the browser this session.
- Hand-to-prop and hand-to-handlebar contact is approximate (no IK).

## Current Mini Mave (owner's CC3+ "Matt")
- **Poses are procedural and retargeted.** Seated laptop, reading and thinking poses were hand-tuned on this rig. Hand-to-prop contact is approximate, with no IK. Fingers can intersect the keyboard edge.
- **Floor companions show only in Full body.** The cat and dog sit at floor level. The Face and Upper body framings keep the camera on his face and don't widen for them, since no zoom is allowed.
- **Hair colour** is the supplied texture, tinted toward light brown at runtime. The owner may want a different shade.
- **One outfit** (Matt's shirt and jeans). The procedural wardrobe outfits don't apply to this model.
- **Lip-sync and expressions** use the CC keys mapped to engine names, so some expressions are approximations.
- The owner performance capture is included as clip `performance`.

## Earlier owner-supplied model (superseded by Matt)
- **Facial blend shapes are generated at load time** (`uploadedFace.ts`):
  - A software rasteriser finds the painted eyes, brows and mouth.
  - 29 shape keys are baked onto the face mesh: blinks, ^^ eyes, wide/squint, brows (up, down, inner, one-sided), smile and smirk, frown, pout, mouth-wide, cheek raise, jaw open, 8 visemes.
  - Mouth-interior/teeth and cheek-blush overlays sit on the Head bone.
  - Limits: the painted irises can't look left/right, because eye-look presets need movable eyes. Blinks squeeze the painted eye rather than sliding a lid over it. Lip-sync mouth shapes are approximate.
- **One outfit.** Clothing is baked into the single mesh and texture, so the 17-outfit wardrobe can't be swapped on this model without new garment geometry or a re-textured variant per outfit.
- **Hands:** the Mixamo rig has only the index finger per hand (no middle, ring, pinky or thumb bones), so finger poses (fist, thumbs-up, heart) only partly read.
- **Look vs. the reference sheet:** brown hair, lighter skin, no beard, no glasses. The model is used as supplied.
- **Clip sources:** idle, walk, run and sit are the supplied Mixamo mocap. The other 61 clips are the procedural library, retargeted to this rig.
- The 6 MB export GLB is uncompressed (retargeted clips are sampled at 20 fps).

## Website (current)
- **Chat is in offline mode** until an Anthropic API key (or `ant auth` profile) is configured on the server; offline replies are simple rule-based Tenglish and the site says so.
- **Voice input** uses the browser's speech recognition (Chrome/Edge); other browsers hide the mic. Voice replies use the browser's built-in voice; lip-sync for speech is approximate.
- **One outfit** on this model; the wardrobe shows it plus accessories.
- **Mocap dance from Fab** waits for the owner's download (Epic sign-in + EULA); the pipeline is tested with the owner's Mixamo clips.
- Rate limiting is in-memory (single process); use a shared store when running more than one server process.


## After the master spec round
- **Outfits:** 1 of 21 is real (the model's own clothing). The other 20 are listed as "coming later"; each needs a separate
  garment mesh fitted to the CC3+ body (Character Creator / Marvelous Designer / Blender). Same for glasses, helmet, pillow.
- **Bike:** no motorcycle model in the project; the Bike tab explains this. No fake riding.
- **Simple props:** phone, cup, mic, map, guitar, book, watch, earbuds, scarf, backpack are built-in geometry, labelled "simple model".
- **Thoughts:** 4 classical lines are drafts until the owner checks the wording against a printed source (marked in `/me`).
- **Songs** use the browser's speech voice with captions; no real singing-voice generation is configured.
- **Owner can't read memories or conversations by design** (privacy decision recorded in docs/TECHNICAL_INVENTORY.md).
- **Bundle:** the website's JS is ~400 KB gzipped (mostly Three.js); code-splitting the 3D stage is a possible next step.
