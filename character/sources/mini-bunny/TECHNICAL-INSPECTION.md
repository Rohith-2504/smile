# Mini Bunny technical inspection and implementation report

## Source inspection

Inspected the supplied BLEND, GLB, FBX, DAE, and OBJ assets before selecting a rigging approach.

| Format | Finding |
| --- | --- |
| BLEND | 20 unparented mesh objects, 12 materials, no armatures, actions, shape keys, or animation. Two color variants, 10 source mesh objects each. |
| GLB | 20 mesh nodes, 11 materials, 2 embedded 2048×2048 JPEG atlases, no skins, animations, or morph targets. The original checker scarf materials were not preserved in this export. |
| FBX | 20 mesh objects; no bones, skinned meshes, morph targets, or animation. |
| DAE | 20 geometries, no skin controllers, joints, or animation. Face image references were not packaged with this format. |
| OBJ | 9,514 vertices and 9,362 faces across 20 component object groups; no material/rig/animation data. |

The BLEND is Z-up and contains separate body, head, ears, arms, legs, tail, eyebrows, eyes, nose, and scarf meshes for each bunny. Ears, arms, legs, eyes, and eyebrows contain disconnected left/right islands. Eyes and brows are separate objects. The mouth is painted in the face atlas, with no mouth object or mouth morph. The face/body atlases restore from the supplied GLB; the original source file was not saved over.

## Rig and clips

The generated bunny-specific rig has Root, Hips, Spine, Chest, Neck, Head, independent Ear_L/Ear_R, UpperArm/Forearm/Paw pairs, Thigh/LowerLeg/Foot pairs, and Tail controls. Body weights blend across Hips/Spine/Chest; disconnected arm and leg pieces use distributed weights along their respective limb controls, and isolated face/ear/scarf parts are bound to their corresponding controls. This avoids a human/Mixamo rig.

The GLB carries all ten requested actions for both variants: idle_breath (loop), happy, greeting, shy, curious, sad, dance (loop), sleep (loop), excited, and sitting. Existing Smile action IDs are aliased to these clips so existing reactions and music sync continue to work through the existing AnimationMixer/crossfade controller. Smile's single persistent stage remains the playback owner across page navigation.

Facial morph targets: blink_L, blink_R, and eyeHappy. These provide natural blink and a modest happy-eye expression. The original painted smile remains static. Sad/shy/curious facial shapes and a moving mouth are not present because the supplied model has no eyelid, brow, or mouth geometry controls; adding those would require additional modeling. Sleep closes the eyes with the blink targets.

## Asset preservation and attribution

The runtime asset is `frontend/apps/character-lab/public/assets/character/bunny/mini_bunny.glb`, shared through the existing Smile public asset directory. The source archives remain untouched. Attribution is CC BY 4.0 to Minimoku; see `ATTRIBUTION.md`.

## Validation

- Blender export: 2 skins, 26 mesh primitives after separating paired islands, 11 materials, 2 embedded face/body textures, 20 Blender animation actions.
- Browser engine check: both variants load, all ten semantic clip IDs resolve in the mixer, and Head/Neck/paw controls plus all three facial morphs are indexed. One-shot clips return to idle on completion through the existing state machine.
- Smile TypeScript check and production Vite build pass.
- The browser used for the asset/mixer check had the Vite app running, but the backend API was unavailable and returned 500 for unrelated API endpoints. Full authenticated /me settings, real page navigation against the running backend, and device-specific mobile/WebGL performance could not be exercised in that local session. The playback engine remains mounted by Smile's existing persistent stage host.

## Known limits

- There is no mouth movement or expressive brow geometry in the supplied source. The texture smile is preserved as-is.
- Both source variants are in the GLB and the loader defaults to blue-scarf beige; an owner-facing persisted variant selector is not included in this animation pipeline.
- The original FBX/DAE exports lack the two embedded face/body texture files, so they are not used as build sources.
