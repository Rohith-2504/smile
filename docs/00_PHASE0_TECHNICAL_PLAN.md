# SMILE ✿ — Mini Mave · Phase 0 Technical Plan

Status: **Draft for owner approval** · Date: 2026-12-01 · Milestone 1 (Discovery)

Sources read: `docs/specs/01_Smile_Platform_Specification.docx`, `02_Mini_Mave_Character_Bible.docx`, `03_Mini_Mave_Animation_Audio_Interaction_Spec.docx`, the master directive, and the embedded reference sheet (`character/reference/mini_mave_reference_sheet_v1.jpg`).

> **Revision 1 (2026-12-01): owner switched the art direction to cute anime 3D.**
> - The primary tool is now **VRoid Studio** (free) exporting **VRM**, finished in **Blender 4.5 + VRM add-on**, and rendered on the web with **@pixiv/three-vrm**.
> - Character Creator / Headshot (§4) is no longer recommended, which removes that cost and the licensing question.
> - Identity-lock rules are unchanged.
> - Anime means anime proportions with toon shading, not extreme chibi.
> - Mixamo clips still apply via VRM humanoid retargeting.
> - Everything else in this plan stands. See TD-11..13.

---

## 1. Requirements review: what the reference actually gives us

The reference sheet is a single 1536×864 image. It contains a turnaround (front, 3/4 front, right side, back, left side, 3/4 back), face detail crops (eyes and glasses, hair, beard, jacket), a height callout (~5'6"), 10 expressions, 12 outfit families and 10 action poses.

Observations that matter for production:

| Observation | Impact |
|---|---|
| The sheet looks AI-generated. Faces drift slightly between panels (beard density, glasses shape, hair volume). | The sheet sets direction only. Likeness has to come from **real photographs**. The bible already says: "do not treat tiny generated details as exact ground truth." |
| **No separate photographs were included.** The directive mentions photos, but only the sheet is embedded in doc 02. | **Blocking for likeness.** See §9, decision D2. |
| Turnaround figures are about 100 px tall. | Fine for silhouette and proportions. Too small for face, hands or garment construction. |
| Outfits visible: casual, streetwear, sporty, two kurtas, formal, winter (with a red patterned scarf), home, travel, college ("AIT" lettering), beach, simple traditional. | Matches the catalogue. "AIT" lettering is a real-world mark, so we use generic lettering unless approved (bible §5 already says this). |

## 2. Contradictions, gaps and expensive requirements

| # | Issue | Recommendation | Impact |
|---|---|---|---|
| C1 | The directive says "no website before the character is approved". Doc 03 §14 says "integrate into website and validate mobile performance" early. | Build the 3D runtime once as a shared package (`character-engine`). The **Character Lab** test app uses it first; Smile reuses it later. Mobile performance is validated inside the Lab on a real phone, so no website work starts early. | None. Both requirements are satisfied. |
| C2 | The directive asks for the **full** wardrobe (≈45 garments plus 14 accessories) before approval. Doc 03 §13 scopes the first release to 4 outfits. | Approve the base model, rig and the **4 core outfits** first (gate M2→M3), then produce the remaining 8 families in batches on the proven pipeline. Character approval (M6) still requires the full catalogue unless you relax it. | This is the biggest cost and schedule driver. See §8. |
| C3 | Directive: 25 expressions. Bible: 12. Doc 03: blendshape list. | Use the 52 ARKit-standard blendshapes as the base. All 25 expressions become **named presets**, i.e. weighted combinations defined in data rather than 25 separate sculpts. | Cheaper, consistent and independent of outfit. Requires ARKit-compatible face shapes (§4). |
| C4 | Personalised songs "based on a topic or mood" with true lip-sync. | Pre-made songs get offline viseme tracks. On-demand songs are generated server-side and run through automatic lip-sync analysis, labelled **approximate**. | Generation takes seconds to minutes, so the UI needs a "composing…" state. Paid API. |
| C5 | Natural Telugu-English (Telugish) **speech** output. | Text chat is fully supported. TTS quality for code-mixed Telugu-English must be tested per provider before committing. | Risk: voice may sound unnatural. Mitigation: text-first, voice optional. |
| C6 | `/me` gated by "laptop public IP". Home and mobile ISPs in India commonly use **CGNAT**: the public IP is shared with other customers and changes often. | Make a private access network the primary gate (Tailscale or Cloudflare Access). Keep the IP allowlist as a configurable extra layer, not the only network control. | Changes the security design you selected. See decision D3. |
| C7 | Bhangra-inspired dance "respectful, don't claim authenticity". | Capture it from video of a real performer (the owner, ideally) via video-to-mocap, and label it "inspired". | Needs someone to film the moves. |
| C8 | Real-person likeness and voice. | The character is a stylised likeness of a real person. We need that person's consent for likeness, and separate explicit consent for any voice cloning. | Legal and ethical prerequisite. See D2. |

## 3. Production workflow: honest capability split

An AI coding agent **cannot sculpt a likeness-accurate, appealing semi-realistic human, groom hair, or hand-key 70+ production animations by itself.** Pure procedural Blender scripting would produce a mannequin, which would fail the identity acceptance criteria. The plan therefore combines tools that generate production-grade humans with scripted automation and validation that I can run.

| Work | Who/what does it | Can Claude execute it here? |
|---|---|---|
| Body, head topology, skeleton, finger rig, ARKit blendshapes, visemes | Character Creator 5 + Headshot 3 (photo-to-head), *or* a commissioned artist | No. GUI app. I write the step-by-step recipe and check the output. |
| Likeness tuning (brows, nose, jaw, beard line) | Human in CC5 / Blender sculpt | Partially. I can review renders against photos and give corrections. |
| Hair and beard (hair cards) | CC5 hair library or the Blender hair system baked to cards | Partly. Blender baking can be scripted. |
| Glasses, props (laptop, cup, book, phone, mic, pillow, headphones, earbuds, watch, backpack, guitar, helmet) | Blender modelling. Simple props scripted by me in `bpy`; complex props via Meshy/Tripo image-to-3D, then cleaned | **Yes** for scripted props, pipeline, cleanup scripts and exports. |
| Motorcycle (separate wheels, steering, kickstand, lights, indicators) | Blender: AI-generated or CC0 base mesh, then separated into rigged parts | Partly. Part separation, pivots and rig are scriptable once a mesh exists. |
| Garments fitted to one body | CC5 clothing conformance (or Marvelous Designer), then Blender weight transfer | Partly. Weight transfer, body masking and export are scriptable. |
| Body animation clips | Mixamo library (generic moves), video-to-mocap of the owner (signature gestures, signals, Bhangra-inspired), Blender keying/IK (bike, helmet, props) | Partly. Retargeting, cleanup, root-motion stripping, clip slicing and export are scriptable. |
| Facial expressions, blinks, look-at, lip-sync | Runtime code driving morph targets | **Yes.** |
| Validation (bone names, tri counts, texture sizes, clipping probes, 360° turntable renders) | Blender headless scripts and a Playwright screenshot harness | **Yes.** |
| Character Lab, state machine, audio, lip-sync player | TypeScript / R3F | **Yes.** |

## 4. Tool evaluation

Licence notes come from web research on 2026-12-01, mostly forums and vendor pages. **Each must be confirmed on the vendor's current terms before purchase.** This is not legal advice.

| Tool | Why | Output | Editable? | Commercial/web licence | Cost / dependency | Verdict |
|---|---|---|---|---|---|---|
| **Blender 4.x LTS** | Hub for cleanup, materials, rig fixes, props, bike, animation, glTF export. Fully scriptable. | `.blend`, GLB | Yes | GPL tool. Your outputs are yours. | Free. **Not installed yet.** | **Required** |
| **Character Creator 5 + Headshot 3** (Reallusion) | Photo-to-head on a production topology. Body with finger rig, ARKit-compatible expression shapes and visemes. Clothing auto-conforms to one body. Hair library. | FBX to Blender, then GLB | Yes | Export to other engines requires export-licensed content. Real-time distribution needs confirmation with Reallusion (forum mentions a free mass-distribution licence on request). | One-off purchase: Headshot 3 ≈ $199, plus CC5 (pricing on vendor site). Windows app, runs on this RTX 4050. | **Recommended** primary character source |
| Meshy / Tripo | Image-to-3D for **props and bike base** (fast concept meshes) | GLB/FBX with baked textures; messy topology | Yes, after cleanup | Paid tiers: commercial use. Free tiers: CC BY or non-commercial. | Monthly subscription or API credits | **Props only.** Not suitable for the hero face, because it lacks animation topology and facial rig. |
| Mixamo (Adobe) | Large free humanoid clip library (idle, walk, wave, clap, sit, typing, guitar, generic dances) | FBX | Yes | Royalty-free in projects. Redistributing raw files is not allowed; embedding in our app is the normal use. | Free, Adobe account, **no API** (manual download) | **Recommended** for generic clips |
| Video-to-mocap (Rokoko Vision / DeepMotion / Move.ai; choose at M4) | Turns phone videos of the owner into clips: hand signals, Bhangra-inspired, heart hands, signature gestures | FBX/BVH | Yes | Commercial use on paid plans (verify) | Free/low tier available | **Recommended** for custom moves |
| Rhubarb Lip Sync | Offline audio→mouth-shape timeline (works with a transcript) | JSON/TSV cues | Yes | MIT | Free, local or server | **Recommended** for songs |
| ElevenLabs (TTS + Eleven Music) | TTS with character timestamps (accurate speech lip-sync); music model trained on licensed data | MP3 + alignment JSON | n/a | Music commercial rights depend on plan tier. Check the Music Commercial Rights Table. | Paid API, server-side key | **Candidate.** Telugu quality to be tested. |
| MPFB2 (MakeHuman for Blender) | Free, fully scriptable fallback body/rig/clothes proxy | `.blend` | Yes | CC0 assets | Free | **Fallback** only (likeness and appeal are weaker) |
| Three.js + React Three Fiber + Drei | Web rendering, `AnimationMixer`, morph targets | Runtime | — | MIT | Free | **Required** |
| glTF-Transform + meshopt + KTX2 (toktx/basisu) | Asset compression, dedupe, texture compression | Optimised GLB | — | MIT/Apache | Free | **Required** |
| Claude API (Sonnet 5.5 default, Haiku 5.5 for cheap tasks) | Companion conversation via a provider abstraction | — | — | Commercial API terms | Paid per token, server-side key | Chosen at M7. Abstraction allows swapping providers. |
| Ready Player Me / MetaHuman | Considered | — | — | RPM's service is discontinued. MetaHuman is photoreal and very heavy for mobile web, and conflicts with the stylised art direction. | — | **Rejected** |

## 5. Pipeline

```
photos + ref sheet
   └─> CC5 + Headshot 3 ── likeness pass ──> master body (CC skeleton, ARKit + viseme shapes)
          │                                     │
          │  CC5 clothing conform              ▼
          └──────────────> garments ──> Blender master `.blend`
                                          ├─ hair/beard cards, glasses (own mesh, parented to head bone)
                                          ├─ rename bones → canonical skeleton (§6.1)
                                          ├─ body region masks per outfit (anti-poke-through)
props/bike (Meshy/Tripo/CC0/bpy) ──────> ├─ props with attachment sockets
Mixamo + video mocap + keyed clips ────> └─ actions on the canonical skeleton
                                          │
                       character/scripts/validate.py (bones, tris, textures, morph names)
                       character/scripts/export.py   (per-asset GLB) ──> glTF-Transform (meshopt, KTX2)
                                          │
                       assets/character/*.glb + manifest.json ──> Character Lab (character-engine)
                       turntable renders ──> character/renders/
```

## 6. Standards

### 6.1 Skeleton (canonical)
- Humanoid, **Mixamo-standard names without prefix** (`Hips, Spine, Spine1, Spine2, Neck, Head, LeftShoulder, LeftArm, LeftForeArm, LeftHand, LeftHandThumb1..4, …, LeftUpLeg, LeftLeg, LeftFoot, LeftToeBase`). This lets Mixamo and most mocap tools drop in. CC5 bones are renamed through a map stored in `character/docs/BONE_MAP.md`.
- Extra bones: `HeadTop_End`, `LeftEye`, `RightEye`, `Jaw`, plus sockets `socket_hand_L`, `socket_hand_R`, `socket_head`, `socket_back`, `socket_wrist_L`.
- Units in metres, +Y up in glTF, character faces +Z, feet on the origin, rest pose A-pose, height 1.68 m (≈5'6").
- Clips strip root translation unless the clip needs it (walk, bike mount). Locomotion is driven by the scene.

### 6.2 Face
- Morph targets **only on the head mesh** (beard, brows and lashes carry matching shapes so they track).
- Base set: ARKit 52 (`eyeBlinkLeft`, `jawOpen`, `mouthSmileLeft`, …).
- Visemes: `viseme_sil, viseme_A, viseme_E, viseme_I, viseme_O, viseme_U, viseme_MBP, viseme_FV, viseme_L, viseme_wide` (doc 03 §8 plus a wide-smile shape).
- The doc 03 aliases (`browRaise_L`, `smileOpen`, `cheekRaise`, …) and the 25 expressions are JSON presets: `{ "happy": { "mouthSmileLeft": 0.6, "cheekSquintLeft": 0.3, … } }`.
- Weights range 0–1. The expression layer and the viseme layer are summed with a mouth mask, so speaking and smiling can happen at once.

### 6.3 Wardrobe
- Each garment is its own skinned GLB bound to the canonical skeleton by bone name at runtime.
- An outfit is a manifest entry: garment ids, body-region mask (`torso, upperArms, forearms, hands, thighs, shins, feet`) and default accessories.
- Hidden body regions are not drawn, which prevents clipping by construction.

### 6.4 Naming
`chr_minimave_base`, `gar_<slot>_<desc>` (e.g. `gar_top_bomber_tan`), `out_<family>_<n>` (e.g. `out_signature_casual_01`), `acc_<name>`, `prop_<name>`, `veh_bike_street_generic`, `anim_<id>` using doc 03 clip IDs (`idle_breath`, `bike_signal_left`, …), `expr_<name>`.

### 6.5 Mobile performance budgets (targets, measured on a real mid-range phone)

| Item | Budget |
|---|---|
| Base character (body + head + hair + beard + glasses + default outfit) | ≤ 60k triangles, ≤ 8 draw calls, transfer ≤ 6 MB |
| LOD1 / low-quality mode | ≤ 25k triangles |
| Each extra outfit | ≤ 15k triangles, ≤ 1.5 MB |
| Textures | Head 2K, others ≤ 1K, KTX2. Glasses: 1 transparent material only. |
| Animation packs | Lazy GLBs per group (core / dance / bike / activities), ≤ 1 MB each |
| Bike scene | ≤ 40k triangles, loaded only on entering BIKE_SCENE |

## 7. Folder structure

```
smile/
  docs/            specs/, phase plans, architecture, API, security docs
  character/
    reference/     reference sheet + owner photos (not committed if private)
    blender/       master .blend files (Git LFS)
    scripts/       bpy: validate, export, turntable, bone rename, masks
    exports/       raw GLB exports (pre-optimisation)
    renders/       turntables, outfit previews, evidence
    docs/          BONE_MAP, BLENDSHAPES, RIG_SPEC, WARDROBE_COMPAT
  assets/          optimised web assets + manifest.json (served)
  frontend/
    packages/character-engine/   loader, outfit/expression/animation/audio controllers, state machine
    apps/character-lab/          standalone test environment (Milestone 5)
    apps/smile/                  website (Milestone 8, after approval)
  backend/         FastAPI (Milestone 7+)
  tests/           cross-cutting e2e (Playwright), asset validation
  deployment/      Caddy, compose, env examples
```

## 8. Task breakdown and dependencies

| M | Deliverable | Key tasks | Depends on | Who |
|---|---|---|---|---|
| 1 | Discovery (this doc) | — | — | Claude ✅ draft |
| 2 | Base character | Install Blender. Buy and install CC5 + Headshot 3. Headshot from photos. Likeness pass. Hair/beard. Glasses. Canonical rig. Validation script. 360° renders. | D1, D2 | Owner operates CC5 with my recipe; Claude scripts and verifies |
| 2b | **Pipeline spike** (parallel) | Character Lab shell + character-engine loading a CC0/Mixamo test rig, explicitly labelled *pipeline test, not Mini Mave* | Node (present) | Claude |
| 3 | Wardrobe & accessories | 4 core outfits first, then 8 families. 14 accessories. Bike + helmet. Masks. Compatibility tests. | M2 | Mixed |
| 4 | Expressions & animations | Expression presets. Mixamo clips. Mocap session (signals, Bhangra-inspired, signature gestures). Bike/helmet clips. Songs + Rhubarb tracks. | M2 (M3 for props) | Mixed |
| 5 | Character Lab complete | All selectors, audio, perf HUD, asset manifest, Playwright screenshot evidence | M2–M4 | Claude |
| 6 | **Approval gate** | Evidence pack + milestone report | M5 | Owner |
| 7–10 | Smile architecture, website, `/me`, release | As in directive | M6 | Claude |

Effort, stated plainly: M2–M4 are dominated by human-operated 3D work (likeness, garments, mocap capture). With the recommended paid route that is realistically **several weeks of part-time owner/artist time**. The full 12-family wardrobe is the largest single item. Commissioning a freelance 3D character artist for M2–M3 is the fastest route to the quality bar.

## 9. Decisions needed

| ID | Decision | Recommendation |
|---|---|---|
| D1 | Character production route & budget | CC5 + Headshot 3 (one-off purchase) + Blender + Mixamo + video mocap. Alternatives: commission an artist (best quality, highest cost) or free MPFB2 route (weak likeness). |
| D2 | Photographs and consent | Provide 6–10 photos of the person: front, both 3/4s, both profiles, neutral and smiling, even light, glasses on and off, plus full-body front/side. Confirm the depicted person consents to the likeness. No voice cloning unless they separately consent. |
| D3 | `/me` network layer given CGNAT risk | Primary gate: Tailscale (or Cloudflare Access). IP allowlist kept as a configurable second layer. Then strong password + TOTP/passkey + recovery codes. |
| D4 | Software installs | Approve installing Blender LTS (winget, ~400 MB) and, later, glTF-Transform/KTX tools (npm). |
| D5 | Wardrobe gate | Allow M2→M3 to approve on 4 core outfits, with the full catalogue still required before M6. |

## 10. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Likeness misses / "uncanny" | High without photos | Real photos, Headshot, iterative render-vs-photo review, stylised (not photoreal) shading |
| Hair/beard too heavy for mobile | Medium | Hair cards with alpha-tested (not blended) materials; LOD1 hair shell |
| Clipping during dance/bike | Medium | Body masks, garment-specific correctives, Lab clipping probes |
| Reallusion licence doesn't cover web distribution | Low–medium | Confirm with Reallusion **before** purchase. Fallback: commissioned artist or MPFB2. |
| Telugu TTS quality | Medium | Text-first; test 2–3 providers at M4 |
| Music licensing tier | Medium | Choose a plan whose rights table covers web/app use; keep a library of pre-made original songs |
| GPU VRAM (6 GB) for local AI-3D tools | Medium | Use cloud generation for props; CC5/Blender are fine on this machine |
| Scope (≈45 garments, 70+ clips) | High | Batching, reuse of shared garments (sneakers, trousers), strict gates |

## 11. Acceptance for Milestone 1
- [x] All three specs and reference sheet reviewed
- [x] Feasibility and capability split documented
- [x] Tool evaluation with licence/cost notes (vendor confirmation pending)
- [x] Pipeline, standards, budgets, folder structure, task breakdown, risks
- [ ] Owner decisions D1–D5
