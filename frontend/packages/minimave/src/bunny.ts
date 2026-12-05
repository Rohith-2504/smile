import { AnimationClip, Box3, Group, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { CharacterManifest, CharacterSource } from "@smile/character-engine";
import { applyBunnyLook, furShellsForDevice } from "./bunnyLook";
import { BUNNY_ALL_EXPRESSIONS } from "./bunnyExpressions";
import { measureFace } from "./bunnyFace";
import { BROW_MORPHS, EYE_MORPHS, NOSE_MORPHS } from "./bunnyMorphs";
import { BunnyRig } from "./bunnyRig";

const CLIPS = [
  ["idle_breath", "Idle", "core", true], ["greeting", "Greeting", "gesture", false],
  ["happy", "Happy", "gesture", false], ["shy", "Shy", "gesture", false],
  ["curious", "Curious", "gesture", false], ["sad", "Sad", "gesture", false],
  ["dance", "Dance", "dance", true], ["sleep", "Sleep", "activity", true],
  ["excited", "Excited", "gesture", false], ["sitting", "Sitting", "activity", false],
  // hand-keyed in Blender for the bunny's own rig (character/tools/build_bunny.py)
  ["dance_hop", "Hop dance", "dance", true], ["dance_shuffle", "Side shuffle", "dance", true],
  ["dance_wiggle", "Wiggle", "dance", true], ["sway_sing", "Sing sway", "dance", true],
  ["spin", "Spin", "gesture", false], ["happy_jump", "Happy jump", "gesture", false],
  ["ear_wiggle", "Ear wiggle", "gesture", false], ["clap", "Clap", "gesture", false],
  ["cheer", "Cheer", "gesture", false], ["bow", "Bow", "gesture", false], ["wave_big", "Big wave", "gesture", false],
] as const;

/**
 * Loads the bunny. The web file is optimised by character/tools/optimize_bunny.mjs (blue bunny only, WebP skin,
 * meshopt-compressed). Pass `data` when the file was already fetched, so the download can run in parallel with
 * the 3D code instead of after it.
 */
export async function loadBunny(base: string, variant: "blue" | "pink" = "blue", data?: ArrayBuffer): Promise<CharacterSource> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = data ? await loader.parseAsync(data, base) : await loader.loadAsync(`${base}mini_bunny.glb`);
  const prefix = variant === "blue" ? "B1_" : "B2_";
  const index = variant === "blue" ? "bunny1" : "bunny2";
  const selected = new Group(); selected.name = `mini_bunny_${variant}`;
  for (const node of [...gltf.scene.children]) {
    if (node.name.startsWith(index) || node.name.startsWith(prefix)) selected.add(node);
  }
  // The existing Smile engine contract looks up canonical Head/Neck names. Strip only the
  // selected rig's variant prefix, and strip it from that variant's tracks as well.
  selected.traverse((node) => { if (node.name.startsWith(prefix)) node.name = node.name.slice(prefix.length); });
  // Source dimensions are about four times the Smile room scale; keep proportions and bring the bunny to ~2m tall.
  selected.scale.setScalar(0.25);
  // The two bunnies sit side by side in the source file. Centre the chosen one on its own origin (feet at
  // y = 0) so every environment anchor is exactly where the bunny stands.
  selected.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(selected, true);
  const centre = bounds.getCenter(new Vector3());
  selected.position.set(-centre.x, -bounds.min.y, -centre.z);
  // soft fur, glossy eyes, velvety sheen (after centring, so the fur layers don't change the bounds)
  const look = applyBunnyLook(selected, { shells: furShellsForDevice() });
  // measure the face at rest (before any clip moves it) for the drawn mouth, effects and touch regions
  const anchors = measureFace(selected);
  const scene = new Group(); scene.name = "mini_bunny"; scene.add(selected);
  const animations: AnimationClip[] = [];
  for (const [id] of CLIPS) {
    const clip = gltf.animations.find((a) => a.name === `${prefix}${id}`);
    if (clip) {
      const copy = clip.clone(); copy.name = id;
      for (const track of copy.tracks) track.name = track.name.replaceAll(prefix, "");
      animations.push(copy);
    }
  }
  // Compatibility aliases keep the existing chat, music, and reaction UI on the same mixer.
  const aliases: Record<string, string> = {
    greet_wave: "greeting", wave: "wave_big", celebrate: "cheer", laugh: "ear_wiggle",
    dance_groove: "dance_hop", dance_bounce: "dance_shuffle", sing_idle: "sway_sing", sing_sway: "sway_sing",
    dance_sing_along: "dance_wiggle", sing_gesture: "sway_sing", look_around: "idle_breath", look_visitor: "curious",
    // conversational states keep the body free so the expression's own body language (paw to chin, lean in,
    // head tilt) shows; the bunny's face does the talking
    think_chin: "idle_breath", scratch_head: "ear_wiggle", shrug: "shy", stretch: "idle_breath",
    thumbs_up: "happy", head_nod: "idle_breath", happy_bounce: "happy_jump", thank_you: "bow", twirl: "spin",
    // every other clip the engine and the site ask for, mapped to the bunny's closest move
    listen_nod: "idle_breath", talk_gesture: "idle_breath", idle_casual_forward: "idle_breath", idle_pocket_one: "idle_breath",
    stand_up: "idle_breath", sit: "sitting", laptop_type: "sitting", dance_happy: "dance_hop", goodbye_wave: "wave_big",
    shrug_playful: "shy", arms_crossed: "shy", adjust_glasses: "curious", lean: "curious", coffee_sip: "happy",
    walk: "dance_shuffle", run: "dance_hop",
  };
  for (const [name, source] of Object.entries(aliases)) {
    const clip = animations.find((a) => a.name === source);
    if (clip) { const copy = clip.clone(); copy.name = name; animations.push(copy); }
  }
  const manifest: CharacterManifest = {
    version: "1.0.0", character: "mini-bunny", glb: "assets/character/bunny/mini_bunny.glb",
    defaultOutfit: "original", outfits: [], accessories: [], props: [], morphs: [...EYE_MORPHS, ...BROW_MORPHS, ...NOSE_MORPHS],
    // 21 expressions (+ the names other parts of the site use), each a full face and body language: see bunnyExpressions.ts
    expressions: BUNNY_ALL_EXPRESSIONS,
    clips: [...CLIPS.map(([id,label,group,loop]) => ({id,label,group,loop,duration:gltf.animations.find(a=>a.name===`${prefix}${id}`)?.duration ?? 1})),
      ...Object.entries(aliases).map(([id,src]) => ({id,label:id,group:"gesture" as const,loop:CLIPS.some(([c,,,l]) => c === src && l),duration:animations.find(a=>a.name===id)?.duration ?? 1}))],
    idleVariants: ["curious"],
  };
  return { manifest, scene: scene as Object3D, animations, createRig: (inst) => new BunnyRig(inst, look, anchors) };
}
