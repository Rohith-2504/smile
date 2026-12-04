import { Vector3 } from "three";
import type { CharacterInstance } from "./instance";
import { Priority } from "./stateMachine";

/**
 * A small, stable controller for apps: setMood / setExpression / playAnimation / stopAnimation / setOutfit /
 * setAccessory / lookAt / blink / speak / setCharacterMode.
 *
 * Every method checks what the loaded model actually has (clips, expression presets, morphs, outfits, registered
 * objects) and degrades gracefully: a missing clip falls back to the closest one that exists, a missing expression
 * is ignored, unsupported features report `false`. Nothing here assumes a feature exists.
 */
export type Mood = "happy" | "calm" | "tired" | "meh" | "stressed" | "low" | "playful";
export type CharacterMode = "goofy" | "caring" | "mischievous";

export interface Capabilities {
  clips: string[];
  expressions: string[];
  outfits: string[];
  objects: string[];
  morphs: { smile: boolean; blink: boolean; visemes: boolean; gaze: boolean };
  speech: boolean;
}

const MOOD_LOOK: Record<Mood, { expression: string; clip?: string }> = {
  happy: { expression: "happy", clip: "celebrate" },
  calm: { expression: "relaxed", clip: "idle_pocket_one" },
  tired: { expression: "sleepy", clip: "stretch" },
  meh: { expression: "curious" },
  stressed: { expression: "caring" },
  low: { expression: "caring" },
  playful: { expression: "mischievous", clip: "look_around" },
};
const MODE_LOOK: Record<CharacterMode, string> = { goofy: "happy", caring: "caring", mischievous: "mischievous" };

/** Closest substitute for a clip the model doesn't have (by family), else null. */
const FALLBACKS: [RegExp, string[]][] = [
  [/^dance_/, ["dance_mocap_cool", "dance_mocap_freestyle", "dance_mocap_neutral", "dance_groove", "dance_happy", "dance_sway"]],
  [/^sing_/, ["sing_idle", "sing_gesture", "talk_gesture"]],
  [/wave|goodbye/, ["mocap_wave", "greet_wave", "goodbye_wave"]],
  [/laugh/, ["mocap_cheer", "celebrate"]],
  [/think|chin/, ["mocap_think", "look_around"]],
  [/celebr|cheer/, ["mocap_cheer", "celebrate"]],
  [/clap/, ["mocap_clap", "celebrate"]],
  [/talk/, ["mocap_talk", "talk_gesture"]],
];

export class CharacterController {
  private modeTimer: ReturnType<typeof setTimeout> | undefined;
  private stopTimer: ReturnType<typeof setTimeout> | undefined;
  constructor(
    readonly inst: CharacterInstance,
    private readonly onEvent?: (name: string, props: Record<string, string | boolean>) => void,
  ) {}

  capabilities(): Capabilities {
    const e = this.inst.expression;
    return {
      clips: this.inst.animation.available,
      expressions: Object.keys(this.inst.manifest.expressions ?? {}),
      outfits: this.inst.manifest.outfits.map((o) => o.id),
      objects: this.inst.objects.list().map((o) => o.id),
      morphs: {
        smile: e.hasMorph("smile"),
        blink: e.hasMorph("blink_L") || e.hasMorph("eyeBlinkLeft"),
        visemes: e.hasMorph("viseme_A") || e.hasMorph("viseme_aa"),
        gaze: e.hasMorph("eyeLookLeft") || e.hasMorph("eyeLookOutLeft"),
      },
      speech: typeof window !== "undefined" && "speechSynthesis" in window,
    };
  }

  /** Resolve a clip id to one the model has, or null. */
  resolveClip(id: string): string | null {
    const a = this.inst.animation;
    if (a.has(id)) return id;
    for (const [re, options] of FALLBACKS) if (re.test(id)) return options.find((o) => a.has(o)) ?? null;
    return null;
  }

  /** Play a clip (or its closest substitute). `forMs` returns a looping clip to idle after that long. */
  playAnimation(id: string, opts: { forMs?: number; speed?: number } = {}): boolean {
    const clip = this.resolveClip(id);
    if (!clip) return false;
    const r = this.inst.playClip(clip, { speed: opts.speed });
    if (!r.accepted) return false;
    this.onEvent?.("animation_triggered", { clip });
    clearTimeout(this.stopTimer);
    if (opts.forMs) {
      this.stopTimer = setTimeout(() => {
        if (this.inst.animation.current === clip && !this.inst.moment) this.inst.stop();
      }, opts.forMs);
    }
    return true;
  }

  /** Pick and play an animation from AnimationRegistry matching `category` and `mood`. */
  playMoodAnimation(category: "dance" | "sing" | "gesture" | "reaction", mood?: string | null, opts: { forMs?: number; speed?: number } = {}): boolean {
    const pick = this.inst.animRegistry.pickForMood(category, mood, [this.inst.animation.current]);
    const id = pick?.id ?? (category === "dance" ? "dance_groove" : category === "sing" ? "sing_gesture" : "greet_wave");
    return this.playAnimation(id, opts);
  }

  setPlaybackSpeed(speed: number): void {
    this.inst.animation.setPlaybackSpeed(speed);
  }

  stopAnimation(): void {
    this.inst.stop();
  }

  setExpression(name: string | null, holdMs = 0): boolean {
    if (name && !(name in (this.inst.manifest.expressions ?? {}))) return false;
    this.inst.setExpressionOverride(name);
    if (name) this.onEvent?.("expression_triggered", { expression: name });
    if (name && holdMs > 0) {
      setTimeout(() => {
        if (this.inst.snapshot().expressionOverride === name) this.inst.setExpressionOverride(null);
      }, holdMs);
    }
    return true;
  }

  setMood(mood: Mood, withMovement = true): void {
    const look = MOOD_LOOK[mood];
    this.setExpression(look.expression, 5000);
    if (withMovement && look.clip) this.playAnimation(look.clip);
  }

  /** Lead with a side of Mini Mave: a lasting-but-gentle face, cleared after a while. */
  setCharacterMode(mode: CharacterMode): void {
    clearTimeout(this.modeTimer);
    const face = MODE_LOOK[mode];
    this.inst.setExpressionOverride(face);
    this.modeTimer = setTimeout(() => {
      if (this.inst.snapshot().expressionOverride === face) this.inst.setExpressionOverride(null);
    }, 4000);
  }

  setOutfit(id: string): boolean {
    if (!this.inst.manifest.outfits.some((o) => o.id === id)) return false;
    this.inst.setOutfit(id);
    this.onEvent?.("outfit_selected", { outfit: id });
    return true;
  }

  setAccessory(id: string, on: boolean): boolean {
    if (!this.inst.objects.has(id)) return false;
    this.inst.setAccessory(id, on);
    this.onEvent?.("accessory_toggled", { accessory: id, on });
    return true;
  }

  /** Look toward a world-space point, or straight ahead (null). */
  lookAt(point: Vector3 | { x: number; y: number; z: number } | null): void {
    this.inst.setLookTarget(point ? new Vector3(point.x, point.y, point.z) : null);
  }

  blink(): boolean {
    this.inst.blink.trigger();
    return true;
  }

  speak(text: string): boolean {
    return this.inst.speak(text);
  }

  /** Conversation states, guarded so they never interrupt a gesture or a moment. */
  listen(on: boolean): void {
    const i = this.inst;
    if (i.moment) return;
    if (on && i.sm.state === "IDLE") i.requestState("LISTENING", Priority.CONVERSATION);
    if (!on && i.sm.state === "LISTENING") i.requestState("IDLE", Priority.CONVERSATION);
  }
}
