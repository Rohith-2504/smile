/**
 * @smile/minimave: Mini Mave built entirely in three.js code (no model files).
 * createMiniMave() returns the same shape the engine gets from a GLB: a scene graph with the contract's
 * node names, morph targets and animation clips, plus a generated manifest.
 */
import { Group, type AnimationClip, type Object3D } from "three";
import type { SceneObjectDef } from "@smile/character-engine";
import type { MocapDance } from "./dances";
import { buildRig } from "./core";
import { buildFace } from "./faceRig";
import { OUTFITS, buildBody, buildWardrobe } from "./body";
import { ACCESSORIES, PROPS, buildAccessories, buildProps } from "./extras";
import { EXPRESSIONS, MORPHS } from "./expressions";
import { buildClips } from "./clips";
import { MOMENTS } from "./moments";

export interface MiniMaveManifest {
  version: string;
  character: string;
  glb: string;
  defaultOutfit: string;
  outfits: { id: string; label: string; family?: string; garments: string[]; accessories?: string[] }[];
  accessories: { id: string; label: string; default?: boolean }[];
  props: { id: string; label: string }[];
  clips: { id: string; label: string; group: "core" | "gesture" | "dance" | "activity" | "sing" | "moment"; loop: boolean; duration: number; props?: string[]; next?: string }[];
  morphs: string[];
  expressions: Record<string, Record<string, number>>;
  moments?: { id: string; label: string; clip: string; expression?: string; keywords: string[] }[];
  idleVariants?: string[];
  credits?: string[];
}

export interface MiniMaveSource {
  manifest: MiniMaveManifest;
  scene: Object3D;
  animations: AnimationClip[];
  /** Props/accessories/furniture, created only when first shown. */
  objects?: SceneObjectDef[];
  applyOutfitStyle?: (style: import("@smile/character-engine").OutfitStyleSpec) => void;
  /** Lazily loads & retargets enabled MIT/CC0 mocap animations without blocking initial hero mount. */
  loadExtendedMocaps?: (onClip: (clip: AnimationClip, meta: MiniMaveManifest["clips"][number], info: MocapDance) => void) => Promise<void>;
  stats: { meshes: number; triangles: number; buildMs: number };
}

export const MINIMAVE_VERSION = "0.2.0-code";

export function createMiniMave(): MiniMaveSource {
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  const rig = buildRig();
  const scene = new Group();
  scene.name = "minimave";
  scene.add(rig.root);

  const face = buildFace(rig);
  const parts = [
    buildBody(rig, []),
    face.head,
    ...buildWardrobe(rig),
    ...buildAccessories(rig),
    ...buildProps(rig),
  ];
  // headphones also exist as a clip prop for the music-listening activity
  const hp = parts.find((p) => p.name === "acc_headphones");
  if (hp) {
    const clone = hp.clone();
    clone.name = "prop_headphones";
    parts.push(clone);
  }
  for (const p of parts) scene.add(p);

  const { clips, meta } = buildClips();
  let triangles = 0;
  for (const p of parts) {
    const g = p.geometry;
    triangles += (g.index ? g.index.count : g.getAttribute("position").count) / 3;
  }
  const manifest: MiniMaveManifest = {
    version: MINIMAVE_VERSION,
    character: "minimave",
    glb: "code:@smile/minimave",
    defaultOutfit: "signature_casual",
    outfits: OUTFITS,
    accessories: ACCESSORIES,
    props: [...PROPS, { id: "prop_headphones", label: "Headphones (music activity)" }],
    clips: meta,
    morphs: [...MORPHS],
    expressions: EXPRESSIONS,
    moments: MOMENTS,
    credits: ["Procedural Mini Mave (fallback): original code (Smile project)."],
  };
  const buildMs = (typeof performance !== "undefined" ? performance.now() : 0) - t0;
  return { manifest, scene, animations: clips, stats: { meshes: parts.length, triangles: Math.round(triangles), buildMs } };
}

export { OUTFITS, ACCESSORIES, PROPS, EXPRESSIONS, MORPHS };
export { EXPRESSION_LABELS } from "./expressions";
export { loadMiniMave } from "./matt";
export { loadBunny } from "./bunny";
export { MOMENTS } from "./moments";
export { BunnyRig, bunnyRig, type BunnyRigSettings, type TouchEvent as BunnyTouchEvent, type TouchGesture, type TouchRegion } from "./bunnyRig";
export { BUNNY_EXPRESSION_IDS, BUNNY_EXPRESSION_LABELS, BUNNY_EXPRESSIONS, type BunnyExpressionId } from "./bunnyExpressions";
export { POSE_CHANNELS, OSC_CHANNELS, POSES } from "./bunnyPose";
export { BunnyViewer, type ViewerFraming } from "./bunnyViewer";
