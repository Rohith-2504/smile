import type { ManifestClip } from "./types";

export type AnimationCategory = "core" | "gesture" | "dance" | "sing" | "activity" | "reaction";
export type RigCompatibility = "minimave_cc3" | "rocketbox_biped" | "quaternius_rigify" | "mixamo";

export interface AnimationTransitionSpec {
  fadeInSec: number;
  fadeOutSec: number;
  returnToIdle: boolean;
  speed: number;
  interruptible: boolean;
}

export interface AnimationRegistryEntry {
  id: string;
  displayName: string;
  assetPath: string;
  category: AnimationCategory;
  duration: number;
  loop: boolean;
  compatibleRig: RigCompatibility;
  requiredMood?: string[];
  transition: AnimationTransitionSpec;
  props?: string[];
  next?: string;
  license?: string;
}

const DEFAULT_MOOD_BY_CLIP: Array<[RegExp, string[]]> = [
  [/dance_happy|dance_celebration|celebrate|jump|cheer|happy_bounce/, ["happy", "excited", "playful"]],
  [/dance_goofy|dance_silly|dance_random|dance_cute|dance_mocap_silly/, ["playful", "happy", "goofy"]],
  [/dance_groove|dance_sway|dance_shoulder|dance_mocap_cool|sing_sway/, ["calm", "meh", "happy"]],
  [/sing_|sing$/, ["happy", "calm", "playful"]],
  [/yawn|sleep|relax|calm|idle_pocket/, ["tired", "calm", "low"]],
  [/think|listen|head_nod|caring/, ["stressed", "low", "calm", "meh"]],
  [/laugh|clap|wave/, ["happy", "playful", "caring"]],
];

function inferCategory(clip: ManifestClip): AnimationCategory {
  if (clip.group === "dance") return "dance";
  if (clip.group === "sing") return "sing";
  if (clip.group === "activity" || clip.group === "moment") return "activity";
  if (clip.group === "core") return "core";
  if (/laugh|happy|clap|celebrate|shrug/.test(clip.id)) return "reaction";
  return "gesture";
}

function inferMoods(id: string): string[] | undefined {
  for (const [re, moods] of DEFAULT_MOOD_BY_CLIP) {
    if (re.test(id)) return moods;
  }
  return undefined;
}

/**
 * Structured Animation Registry separating clip assets, rig compatibility, mood affinities,
 * loop behaviour, and crossfade transition metadata from UI and animation controller code.
 */
export class AnimationRegistry {
  private readonly entries = new Map<string, AnimationRegistryEntry>();

  constructor(initial: ManifestClip[] = [], baseAssetPath = "/assets/character/matt/minimave_matt.glb") {
    for (const c of initial) {
      this.registerManifestClip(c, baseAssetPath);
    }
  }

  register(entry: AnimationRegistryEntry): void {
    this.entries.set(entry.id, entry);
  }

  registerManifestClip(clip: ManifestClip, assetPath = "/assets/character/matt/minimave_matt.glb", extra: Partial<AnimationRegistryEntry> = {}): void {
    const category = extra.category ?? inferCategory(clip);
    const fade = category === "core" ? 0.55 : 0.4;
    this.entries.set(clip.id, {
      id: clip.id,
      displayName: extra.displayName ?? clip.label,
      assetPath: extra.assetPath ?? assetPath,
      category,
      duration: clip.duration,
      loop: clip.loop,
      compatibleRig: extra.compatibleRig ?? "minimave_cc3",
      requiredMood: extra.requiredMood ?? inferMoods(clip.id),
      props: clip.props,
      next: clip.next,
      license: extra.license ?? "Smile Project / Owner Character Creator 3+",
      transition: extra.transition ?? {
        fadeInSec: fade,
        fadeOutSec: fade,
        returnToIdle: !clip.loop,
        speed: 1,
        interruptible: true,
      },
    });
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  get(id: string): AnimationRegistryEntry | undefined {
    return this.entries.get(id);
  }

  all(): AnimationRegistryEntry[] {
    return [...this.entries.values()];
  }

  listByCategory(category: AnimationCategory): AnimationRegistryEntry[] {
    return this.all().filter((e) => e.category === category);
  }

  /** Selects the best animation clip in `category` matching `mood` while avoiding immediate repeats. */
  pickForMood(category: AnimationCategory, mood?: string | null, exclude: readonly string[] = []): AnimationRegistryEntry | undefined {
    const pool = this.listByCategory(category).filter((e) => !exclude.includes(e.id));
    const candidates = pool.length ? pool : this.listByCategory(category);
    if (!candidates.length) return undefined;
    if (mood) {
      const normalized = mood.toLowerCase();
      const matched = candidates.filter((e) => e.requiredMood?.includes(normalized));
      if (matched.length) return matched[Math.floor(Math.random() * matched.length)];
    }
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
}
