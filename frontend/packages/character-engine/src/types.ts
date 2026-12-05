/** Types mirroring character/docs/RUNTIME_CONTRACT.md (manifest.json). */

export type ClipGroup = "core" | "gesture" | "dance" | "activity" | "sing" | "moment";

export interface ManifestOutfit {
  id: string;
  label: string;
  family?: string;
  /** Garment node names, e.g. "gar_jacket_tan". */
  garments: string[];
  /** Accessory node names shown by default with this outfit. */
  accessories?: string[];
}

export interface ManifestAccessory {
  /** Node name, e.g. "acc_glasses". */
  id: string;
  label: string;
  default?: boolean;
}

export interface ManifestProp {
  /** Node name, e.g. "prop_guitar". */
  id: string;
  label: string;
}

export interface ManifestClip {
  id: string;
  label: string;
  group: ClipGroup;
  loop: boolean;
  duration: number;
  /** Prop ids (node names) shown while the clip plays. */
  props?: string[];
  /** Clip that follows when this once-clip ends (e.g. "sit_down" → "sit"). */
  next?: string;
}

export type MorphWeights = Record<string, number>;

/** A conversation moment: props + clip shown while a chat topic lasts (e.g. "working" → laptop + armchair). */
export interface ManifestMoment {
  id: string;
  label: string;
  /** Clip to play; its manifest `props` are what appear (laptop, armchair...). */
  clip: string;
  expression?: string;
  /** Lower-case keywords/phrases that start this moment in conversation. */
  keywords: string[];
}


export interface CharacterManifest {
  version: string;
  character: string;
  glb: string;
  defaultOutfit: string;
  outfits: ManifestOutfit[];
  accessories: ManifestAccessory[];
  props: ManifestProp[];
  clips: ManifestClip[];
  morphs: string[];
  expressions: Record<string, MorphWeights>;
  moments?: ManifestMoment[];
  /** Short once-clips the idle behaviour picks from (weight shifts, glances …). */
  idleVariants?: string[];
}

export const VISEMES = ["A", "E", "I", "O", "U", "MBP", "FV", "L"] as const;
export type Viseme = (typeof VISEMES)[number] | "rest";

export interface VisemeCue {
  /** Start time in seconds on the audio clock. */
  t: number;
  /** Duration in seconds. */
  dur: number;
  viseme: Viseme;
}

/** A lip-sync timeline. `approximate` is true unless cues came from real phoneme/viseme timestamps. */
export interface VisemeTimeline {
  approximate: boolean;
  source: string;
  cues: VisemeCue[];
}

/** What a character rig sees each frame (after the body clip, before the look-at turn). */
export interface RigFrame {
  dt: number;
  /** Seconds since the character was created. */
  time: number;
  state: string;
  clip: string;
  expression: string;
  /** Blended expression channels: morph names plus the rig's own channels (mouth, pose, effects). */
  weights: MorphWeights;
  reducedMotion: boolean;
  paused: boolean;
}

/**
 * Optional character-specific layer on top of the engine (a face drawn in code, body language, touch).
 * `restore` runs before the animation mixer (undo last frame's additive pose), `update` after the expression blend.
 */
export interface CharacterRig {
  restore(): void;
  update(frame: RigFrame): void;
  attachRenderer?(renderer: unknown): void;
  dispose?(): void;
}
