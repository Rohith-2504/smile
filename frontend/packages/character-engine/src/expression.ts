import type { Mesh, Object3D } from "three";
import type { MorphWeights } from "./types";

/**
 * Pure blend math: moves each weight toward its target with exponential damping.
 * `rate` is in 1/s (higher = faster). Missing targets decay to 0. Frame-rate independent.
 */
export function stepWeights(
  current: MorphWeights,
  target: MorphWeights,
  dt: number,
  rate: number,
): MorphWeights {
  const k = 1 - Math.exp(-rate * Math.max(0, dt));
  const keys = new Set([...Object.keys(current), ...Object.keys(target)]);
  const out: MorphWeights = {};
  for (const key of keys) {
    const from = current[key] ?? 0;
    const to = clamp01(target[key] ?? 0);
    const v = from + (to - from) * k;
    if (Math.abs(v) > 1e-4 || to > 0) out[key] = Math.abs(v - to) < 1e-4 ? to : v;
  }
  return out;
}

/**
 * Combines layers into final morph weights.
 * - expression: preset weights (already blended)
 * - blink: eye-close overrides (max)
 * - viseme: lip-sync weights; while active, other mouth morphs are scaled by `mouthKeep`
 */
export function composeLayers(
  expression: MorphWeights,
  blink: MorphWeights,
  viseme: MorphWeights,
  mouthMorphs: ReadonlySet<string>,
  mouthKeep = 0.3,
): MorphWeights {
  const visemeActivity = Math.max(0, ...Object.values(viseme));
  const out: MorphWeights = {};
  for (const [k, v] of Object.entries(expression)) {
    const isMouth = mouthMorphs.has(k) && !k.startsWith("viseme_");
    out[k] = isMouth ? v * (1 - (1 - mouthKeep) * visemeActivity) : v;
  }
  for (const [k, v] of Object.entries(blink)) out[k] = Math.max(out[k] ?? 0, v);
  for (const [k, v] of Object.entries(viseme)) out[k] = Math.max(out[k] ?? 0, v);
  for (const k of Object.keys(out)) out[k] = clamp01(out[k]);
  return out;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

interface MorphBinding {
  mesh: Mesh;
  index: number;
}

/** Finds every mesh carrying each morph name, so a name can be set across meshes at once. */
export function indexMorphs(root: Object3D): Map<string, MorphBinding[]> {
  const map = new Map<string, MorphBinding[]>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return;
    for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
      const list = map.get(name) ?? [];
      list.push({ mesh, index });
      map.set(name, list);
    }
  });
  return map;
}

/** Morph names that live on the mouth mesh (`face_mouth`), used to suppress them under visemes. */
export function mouthMorphNames(root: Object3D, mouthNode = "face_mouth"): Set<string> {
  const set = new Set<string>();
  let node: Object3D | undefined = root.getObjectByName(mouthNode) ?? root.getObjectByName("head");
  if (!node) root.traverse((o) => {
    const d = (o as Mesh).morphTargetDictionary;
    if (!node && d && "viseme_A" in d) node = o;
  });
  node?.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh && mesh.morphTargetDictionary) for (const n of Object.keys(mesh.morphTargetDictionary)) set.add(n);
  });
  // brows and eyes are never "mouth" shapes, even when they share the head mesh
  for (const n of [...set]) if (/^(brow|eye|blink|cheek|nose)/.test(n)) set.delete(n);
  return set;
}

/**
 * ExpressionController: blends toward preset targets every frame, independent of outfit and
 * body animation. Blink and viseme layers are fed in by their own controllers.
 */
export class ExpressionController {
  private readonly bindings: Map<string, MorphBinding[]>;
  private readonly mouth: Set<string>;
  private current: MorphWeights = {};
  private target: MorphWeights = {};
  private _preset = "neutral";
  rate = 10;
  /** Last composed output, for UI/debug. */
  output: MorphWeights = {};
  readonly missingPresets = new Set<string>();

  /** Morph target names actually present on the model (empty = no facial blend shapes). */
  get morphNames(): string[] {
    return [...this.bindings.keys()];
  }

  constructor(root: Object3D, private readonly presets: Record<string, MorphWeights>) {
    this.bindings = indexMorphs(root);
    this.mouth = mouthMorphNames(root);
  }

  get preset(): string {
    return this._preset;
  }

  get availableMorphs(): string[] {
    return [...this.bindings.keys()];
  }

  hasMorph(name: string): boolean {
    return this.bindings.has(name);
  }

  setPreset(name: string): void {
    const p = this.presets[name];
    if (!p) {
      this.missingPresets.add(name);
      console.warn(`[character-engine] expression preset "${name}" not in manifest; using neutral`);
    }
    this._preset = p ? name : "neutral";
    this.target = { ...(p ?? this.presets.neutral ?? {}) };
  }

  /** Directly set custom target weights (e.g. from a debug slider). */
  setTarget(weights: MorphWeights): void {
    this._preset = "custom";
    this.target = { ...weights };
  }

  /** Channels that close the eyes on their own (happy arcs, laughing, sleepy …): while any is mostly on, no blinking. */
  closedEyeChannels = ["blink_L", "eyeHappy"];

  /** Eyes-closed presets suppress random blinking. */
  eyesClosed(): boolean {
    return this.closedEyeChannels.some((k) => (this.current[k] ?? 0) > 0.6);
  }

  /** Gaze offset from the look-at layer: x > 0 looks to the character's left, y > 0 up (−1..1). */
  gaze = { x: 0, y: 0 };

  update(dt: number, blink: MorphWeights, viseme: MorphWeights, immediate = false): void {
    this.current = immediate ? { ...this.target } : stepWeights(this.current, this.target, dt, this.rate);
    this.output = composeLayers(this.current, blink, viseme, this.mouth);
    // gaze adds on top of the preset's own eye direction
    const g = this.gaze;
    const add = (k: string, v: number) => {
      if (v > 0) this.output[k] = Math.min(1, (this.output[k] ?? 0) + v);
    };
    add("eyeLookLeft", g.x);
    add("eyeLookRight", -g.x);
    add("eyeLookUp", g.y);
    add("eyeLookDown", -g.y);
    // Reset every bound morph, then apply composed output.
    for (const [name, list] of this.bindings) {
      const v = this.output[name] ?? 0;
      for (const b of list) b.mesh.morphTargetInfluences![b.index] = v;
    }
  }
}
