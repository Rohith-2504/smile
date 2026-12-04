import { AnimationAction, AnimationClip, AnimationMixer, LoopOnce, LoopRepeat, type Object3D } from "three";
import type { ManifestClip } from "./types";

export const IDLE_CLIP = "idle_breath";

export interface PlayOptions {
  /** Crossfade duration in seconds. */
  fade?: number;
  /** Force loop mode regardless of manifest. */
  loop?: boolean;
  /** Playback time scale multiplier (default 1). */
  speed?: number;
}

export interface PlayResult {
  played: string;
  requested: string;
  fallback: boolean;
}

/**
 * Wraps THREE.AnimationMixer: crossfades between clips, honours manifest loop flags,
 * falls back to idle when a clip is missing, and reports once-clip completion.
 */
export class AnimationController {
  readonly mixer: AnimationMixer;
  private readonly clips = new Map<string, AnimationClip>();
  private readonly meta = new Map<string, ManifestClip>();
  private currentAction: AnimationAction | null = null;
  private _current = "";
  private finishedListeners = new Set<(clipId: string) => void>();
  private propsListeners = new Set<(props: string[]) => void>();
  readonly missing = new Set<string>();
  paused = false;

  constructor(root: Object3D, clips: AnimationClip[], manifestClips: ManifestClip[]) {
    this.mixer = new AnimationMixer(root);
    for (const c of clips) this.clips.set(c.name, c);
    for (const m of manifestClips) {
      this.meta.set(m.id, m);
      if (!this.clips.has(m.id)) this.missing.add(m.id);
    }
    this.mixer.addEventListener("finished", (e) => {
      const action = (e as unknown as { action: AnimationAction }).action;
      const id = action.getClip().name;
      if (action === this.currentAction) for (const l of this.finishedListeners) l(id);
    });
  }

  get current(): string {
    return this._current;
  }

  /** Register or replace a clip at runtime (for lazy-loaded MIT/CC0 mocap animations). */
  registerClip(clip: AnimationClip, meta?: ManifestClip): void {
    this.clips.set(clip.name, clip);
    this.missing.delete(clip.name);
    if (meta) this.meta.set(meta.id, meta);
  }

  has(id: string): boolean {
    return this.clips.has(id);
  }

  /** Clip ids actually present in the GLB. */
  get available(): string[] {
    return [...this.clips.keys()];
  }

  onFinished(fn: (clipId: string) => void): () => void {
    this.finishedListeners.add(fn);
    return () => this.finishedListeners.delete(fn);
  }

  /** Notified with the prop ids the playing clip needs (from manifest `props`). */
  onProps(fn: (props: string[]) => void): () => void {
    this.propsListeners.add(fn);
    return () => this.propsListeners.delete(fn);
  }

  play(id: string, opts: PlayOptions = {}): PlayResult {
    let target = id;
    let fallback = false;
    if (!this.clips.has(target)) {
      if (!this.missing.has(target)) this.missing.add(target);
      console.warn(`[character-engine] clip "${id}" missing; falling back to ${IDLE_CLIP}`);
      target = IDLE_CLIP;
      fallback = true;
    }
    const clip = this.clips.get(target);
    if (!clip) {
      // Not even idle exists: stop everything rather than throw.
      this.stopAll();
      return { played: "", requested: id, fallback: true };
    }
    const meta = this.meta.get(target);
    const loop = opts.loop ?? meta?.loop ?? target === IDLE_CLIP;
    const isCorePose = loop && (meta?.group === "core" || target === IDLE_CLIP);
    const fade = opts.fade ?? (isCorePose ? 0.58 : 0.45);
    const next = this.mixer.clipAction(clip);
    const speed = opts.speed ?? 1;
    if (next === this.currentAction && next.isRunning() && loop) {
      next.setEffectiveTimeScale(speed);
      return { played: target, requested: id, fallback };
    }
    next.reset();
    next.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.enabled = true;
    next.setEffectiveTimeScale(speed);
    next.setEffectiveWeight(1);
    // Fade out EVERY other active action (not only the current one). Interrupted crossfades and
    // clamped once-clips otherwise keep a residual weight and drag the new pose toward old ones.
    const others = (this.mixer as unknown as { _actions: AnimationAction[] })._actions.filter((a) => a !== next && a.enabled && a.getEffectiveWeight() > 0);
    for (const a of others) {
      a.stopFading();
      a.fadeOut(fade);
    }
    next.fadeIn(others.length ? fade : Math.min(fade, 0.2));
    next.play();
    this.currentAction = next;
    this._current = target;
    for (const l of this.propsListeners) l(meta?.props ?? []);
    return { played: target, requested: id, fallback };
  }

  stopAll(): void {
    this.mixer.stopAllAction();
    this.currentAction = null;
    this._current = "";
    for (const l of this.propsListeners) l([]);
  }

  setTimeScale(s: number): void {
    this.mixer.timeScale = s;
  }

  setPlaybackSpeed(speed: number): void {
    if (this.currentAction) this.currentAction.setEffectiveTimeScale(speed);
  }

  update(dt: number): void {
    if (this.paused) return;
    this.mixer.update(dt);
    // cleanup: actions that have fully faded out are stopped, so loops never accumulate in the mixer
    const actions = (this.mixer as unknown as { _actions: AnimationAction[] })._actions;
    for (const a of actions) {
      if (a === this.currentAction || !a.isRunning()) continue;
      const fading = (a as unknown as { _weightInterpolant: unknown })._weightInterpolant !== null;
      if (!fading && a.getEffectiveWeight() <= 1e-4) a.stop();
    }
  }

  /** Number of actions currently running in the mixer (diagnostics: should stay ~1–2). */
  get runningActions(): number {
    return (this.mixer as unknown as { _actions: AnimationAction[] })._actions.filter((a) => a.isRunning()).length;
  }
}
