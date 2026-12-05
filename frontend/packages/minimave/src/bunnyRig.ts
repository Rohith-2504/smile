import { Raycaster, Vector2, Vector3, type Camera, type Mesh, type Object3D, type SkinnedMesh } from "three";
import type { CharacterInstance, CharacterRig, MorphWeights, RigFrame } from "@smile/character-engine";
import { BUNNY_CLOSED_EYES } from "./bunnyExpressions";
import { BunnyFx, BunnyMouth, HeartEyes, HeartProp, mouthParams, type FaceAnchors, type FxKind } from "./bunnyFace";
import type { BunnyLookHandle } from "./bunnyLook";
import { BunnyPose } from "./bunnyPose";

export type TouchRegion = "head" | "ear_left" | "ear_right" | "nose" | "cheek" | "eye" | "paw_left" | "paw_right" | "belly" | "feet" | "tail";
export type TouchGesture = "tap" | "double_tap" | "long_press" | "stroke";
export interface TouchEvent {
  region: TouchRegion;
  gesture: TouchGesture;
}

export interface BunnyRigSettings {
  /** 0.3 … 1.3: how big poses, effects and blush are. */
  intensity: number;
  touch: boolean;
  /** Effect icons (hearts, notes, zzz …). */
  effects: boolean;
}

interface Reaction {
  expression: string;
  holdMs: number;
  clip?: string;
  pulse?: MorphWeights;
  burst?: FxKind;
  nose?: boolean;
}

/** What each touch does. Several options per spot, picked without repeating the last one. */
const REACTIONS: Record<string, Reaction[]> = {
  "head:tap": [
    { expression: "happy", holdMs: 2200, pulse: { oscEarFlick: 1 }, burst: "heart" },
    { expression: "gentle_smile", holdMs: 2400, pulse: { headTiltL: 0.8 } },
    { expression: "laughing", holdMs: 1800, clip: "ear_wiggle" },
  ],
  "head:long_press": [{ expression: "calm", holdMs: 3500, burst: "heart" }, { expression: "relaxed", holdMs: 3500 }],
  "head:stroke": [{ expression: "in_love", holdMs: 3000, burst: "heart" }, { expression: "calm", holdMs: 3000 }],
  "ear_left:tap": [{ expression: "surprised", holdMs: 1100, pulse: { earLFlop: 1 } }, { expression: "laughing", holdMs: 1500, pulse: { earLFlop: 1 } }],
  "ear_right:tap": [{ expression: "surprised", holdMs: 1100, pulse: { earRFlop: 1 } }, { expression: "playful_teasing", holdMs: 1800, pulse: { earRFlop: 1 } }],
  "ear_left:long_press": [{ expression: "mischievous", holdMs: 2200, pulse: { earLFlop: 1.2 } }],
  "ear_right:long_press": [{ expression: "mischievous", holdMs: 2200, pulse: { earRFlop: 1.2 } }],
  "nose:tap": [{ expression: "surprised", holdMs: 900, nose: true }, { expression: "mischievous", holdMs: 1800, nose: true }, { expression: "laughing", holdMs: 1500, nose: true }],
  "cheek:tap": [{ expression: "in_love", holdMs: 2400, burst: "heart" }, { expression: "caring", holdMs: 2600 }, { expression: "gentle_smile", holdMs: 2200 }],
  "cheek:long_press": [{ expression: "in_love", holdMs: 3200, burst: "heart" }],
  "eye:tap": [{ expression: "surprised", holdMs: 900 }, { expression: "playful_teasing", holdMs: 1600 }],
  "paw_left:tap": [{ expression: "excited", holdMs: 1800, clip: "wave_big" }, { expression: "friendly", holdMs: 1800, clip: "clap" }],
  "paw_right:tap": [{ expression: "excited", holdMs: 1800, clip: "wave_big" }, { expression: "happy", holdMs: 1800, clip: "clap" }],
  "belly:tap": [{ expression: "laughing", holdMs: 2000, pulse: { oscShake: 1 } }, { expression: "surprised", holdMs: 1000 }],
  "belly:long_press": [{ expression: "laughing", holdMs: 2600, pulse: { oscShake: 1.2 } }],
  "feet:tap": [{ expression: "curious", holdMs: 1800 }],
  "tail:tap": [{ expression: "surprised", holdMs: 1100, pulse: { oscWag: 1.2 } }],
  "any:double_tap": [{ expression: "excited", holdMs: 2000, clip: "happy_jump" }, { expression: "happy", holdMs: 2000, clip: "spin" }],
};

const DOUBLE_TAP_MS = 300;
const LONG_PRESS_MS = 600;
const MOVE_PX = 12;

/**
 * The Mini Bunny's rig: drives the drawn mouth, blush, effect icons, heart eyes, the held heart and body-language
 * poses from the blended expression channels every frame, and turns taps on its head, ears, nose, cheeks and paws
 * into reactions. No React state is touched per frame.
 */
export class BunnyRig implements CharacterRig {
  readonly pose: BunnyPose;
  private readonly mouth: BunnyMouth | null;
  private readonly fx: BunnyFx | null;
  private readonly heartEyes: HeartEyes | null;
  private readonly heartProp: HeartProp | null;
  private readonly nose: Mesh | null;
  private readonly pulses: MorphWeights = {};
  private talkUntil = 0;
  private musicOn = false;
  private musicBeat = 0;
  private nosePulse = 0;
  private clock = 0;
  readonly settings: BunnyRigSettings = { intensity: 1, touch: true, effects: true };
  private touchListeners = new Set<(e: TouchEvent) => void>();
  private lastReaction = new Map<string, number>();
  private pokes: number[] = [];
  private canvas: HTMLCanvasElement | null = null;
  private camera: Camera | null = null;
  private detachTouch: (() => void) | null = null;

  constructor(
    private readonly inst: CharacterInstance,
    private readonly look: BunnyLookHandle,
    private readonly anchors: FaceAnchors | null,
  ) {
    this.pose = new BunnyPose(inst.root);
    this.mouth = anchors ? new BunnyMouth(anchors) : null;
    this.fx = anchors ? new BunnyFx(anchors) : null;
    this.heartEyes = anchors ? new HeartEyes(anchors) : null;
    const chest = inst.root.getObjectByName("Chest");
    this.heartProp = anchors && chest ? new HeartProp(chest as never, heartSpot(anchors, chest), anchors.unit * 1.25) : null;
    this.nose = (inst.root.getObjectByName("bunny1_nose") as Mesh | undefined) ?? null;
    inst.expression.closedEyeChannels = BUNNY_CLOSED_EYES;
    // the camera arrives with the first frame the mouth is drawn in (no change needed in the app's 3D stage)
    if (this.mouth) this.mouth.mesh.onBeforeRender = (_r, _s, cam) => (this.camera = cam);
  }

  // ------------------------------------------------------------------ public API

  /** True when this character has the bunny's drawn face (mouth, effects). */
  get hasFace(): boolean {
    return this.mouth !== null;
  }

  /** Mouth moves as if talking for `ms` (used while a chat reply streams in). Not lip-sync. */
  talk(ms = 1200): void {
    this.talkUntil = Math.max(this.talkUntil, this.clock + ms / 1000);
  }

  /** Real Music Corner playback state: the sing-along mouth bobs to a steady beat (not lip-sync). */
  setMusic(playing: boolean, bpm = 96): void {
    this.musicOn = playing;
    this.musicBeat = bpm / 60;
  }

  get musicPlaying(): boolean {
    return this.musicOn;
  }

  /** A short body accent (ear flick, wag, flop …) that decays on its own. */
  pulse(channels: MorphWeights): void {
    for (const [k, v] of Object.entries(channels)) this.pulses[k] = Math.max(this.pulses[k] ?? 0, v);
  }

  burst(kind: FxKind, n = 3): void {
    if (this.settings.effects && !this.inst.reducedMotion) this.fx?.burst(kind, n);
  }

  onTouch(fn: (e: TouchEvent) => void): () => void {
    this.touchListeners.add(fn);
    return () => this.touchListeners.delete(fn);
  }

  /** Run a touch reaction as if the visitor touched `region` (also used by the owner's test buttons). */
  react(region: TouchRegion | "any", gesture: TouchGesture): void {
    if (!this.settings.touch) return;
    const now = performance.now();
    // gentle limit: lots of pokes in a row make the bunny a little cross (cute), then it calms down
    this.pokes = [...this.pokes.filter((t) => now - t < 5000), now];
    let r: Reaction | undefined;
    if (this.pokes.length >= 7 && gesture === "tap") {
      r = { expression: "angry", holdMs: 1800, pulse: { earsBack: 0.8 } };
      this.pokes = [];
    } else {
      const key = REACTIONS[`${region}:${gesture}`] ? `${region}:${gesture}` : REACTIONS[`${region}:tap`] ? `${region}:tap` : "head:tap";
      const opts = REACTIONS[key];
      const last = this.lastReaction.get(key) ?? -1;
      let i = Math.floor(Math.random() * opts.length);
      if (opts.length > 1 && i === last) i = (i + 1) % opts.length;
      this.lastReaction.set(key, i);
      r = opts[i];
    }
    const inst = this.inst;
    if (!inst.moment && !inst.reducedMotion && r.clip && (inst.sm.state === "IDLE" || inst.sm.state === "LISTENING")) inst.playClip(r.clip);
    inst.express(r.expression, { source: "touch", holdMs: r.holdMs });
    if (r.pulse) this.pulse(r.pulse);
    if (r.nose) this.nosePulse = 1;
    if (r.burst) this.burst(r.burst, 3);
    if (gesture !== "stroke") inst.blink.trigger();
    for (const l of this.touchListeners) l({ region: region === "any" ? "head" : region, gesture });
  }

  // ------------------------------------------------------------------ CharacterRig

  restore(): void {
    this.pose.restore();
  }

  update(f: RigFrame): void {
    this.clock = f.time;
    const still = f.reducedMotion || f.paused;
    const w = f.weights;
    const I = this.settings.intensity;
    // decaying accents
    for (const k of Object.keys(this.pulses)) {
      this.pulses[k] *= Math.exp(-f.dt * 2.6);
      if (this.pulses[k] < 0.01) delete this.pulses[k];
    }
    for (const k of Object.keys(this.pose.extra)) delete this.pose.extra[k];
    Object.assign(this.pose.extra, this.pulses);
    this.pose.intensity = I;
    this.pose.apply(f.dt, w, f.clip, f.time, still);

    if (this.mouth) {
      // speech: approximate visemes from the engine (only when it is really speaking), a talk flap while text streams,
      // or a sing-along beat while Music Corner is really playing
      const vis = Math.max(w.viseme_A ?? 0, w.viseme_E ?? 0, w.viseme_I ?? 0, w.viseme_O ?? 0, w.viseme_U ?? 0);
      let extra = vis * 0.55;
      if (!still && this.talkUntil > f.time) extra += 0.12 + 0.22 * Math.abs(Math.sin(f.time * 11)) * (0.6 + 0.4 * Math.sin(f.time * 2.3));
      if (!still && this.musicOn && (w.sing ?? 0) > 0.3) extra += 0.25 * Math.max(0, Math.sin(f.time * Math.PI * 2 * this.musicBeat)) ** 2;
      const p = mouthParams(w, extra);
      // intensity softens or strengthens the mouth's curve
      p.smile *= Math.min(1.2, I);
      p.frown *= Math.min(1.2, I);
      this.mouth.update(p);
    }
    if (this.fx) {
      this.fx.enabled = this.settings.effects;
      this.fx.update(f.dt, w, f.time, still);
    }
    this.heartEyes?.update(w.heartEyes ?? 0, f.time, still);
    this.heartProp?.update(w.heartProp ?? 0, f.dt, f.time, still);
    this.look.blush.value = Math.max(0.15, 0.9 + (0.75 * (w.blushUp ?? 0) - 0.55 * (w.blushDown ?? 0)) * Math.min(1.2, I));
    // nose: a sniff while curious, a scrunch when booped
    if (this.nose?.morphTargetInfluences) {
      this.nosePulse *= Math.exp(-f.dt * 4);
      const sniff = (w.noseTwitch ?? 0) * (still ? 0.4 : 0.5 + 0.5 * Math.sin(f.time * 17));
      this.nose.morphTargetInfluences[0] = Math.min(1, sniff + this.nosePulse * (0.6 + 0.4 * Math.sin(f.time * 30)));
    }
  }

  attachRenderer(renderer: unknown): void {
    const el = (renderer as { domElement?: HTMLCanvasElement }).domElement;
    if (!el || el === this.canvas) return;
    this.detachTouch?.();
    this.canvas = el;
    this.detachTouch = this.installTouch(el);
  }

  dispose(): void {
    this.detachTouch?.();
    this.pose.dispose();
    this.mouth?.dispose();
    this.fx?.dispose();
    this.heartEyes?.dispose();
    this.heartProp?.dispose();
  }

  // ------------------------------------------------------------------ touch

  /** Which part of the bunny is under a screen point (client px), or null. */
  hitTest(clientX: number, clientY: number): TouchRegion | null {
    const el = this.canvas, cam = this.camera, a = this.anchors;
    if (!el || !cam) return null;
    const r = el.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
    const ndc = new Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new Raycaster();
    ray.setFromCamera(ndc, cam);
    const targets: Object3D[] = [];
    this.inst.root.traverse((o) => {
      const m = o as SkinnedMesh;
      if (m.isMesh && !m.userData.furShell && m.visible && /^(bunny1_|mesh00)/.test(m.name)) {
        if (m.isSkinnedMesh) m.computeBoundingSphere();
        targets.push(m);
      }
    });
    const hit = ray.intersectObjects(targets, false)[0];
    if (!hit) return null;
    const name = hit.object.name;
    const local = a ? a.head.worldToLocal(hit.point.clone()) : new Vector3();
    if (name.startsWith("mesh00")) return local.x < 0 ? "ear_left" : "ear_right";
    if (name === "bunny1_nose") return "nose";
    if (name === "bunny1_eyes" || name === "bunny1_eyebrow") return "eye";
    if (name === "bunny1_head") {
      if (a && local.y < a.eyeL.y - a.eyeSize * 0.4 && local.y > a.noseBottom.y - a.unit * 1.2 && Math.abs(local.x - a.noseBottom.x) > a.unit * 0.9) return "cheek";
      return "head";
    }
    if (name.startsWith("bunny1_arms")) {
      const pawL = this.inst.root.getObjectByName("Paw_L"), pawR = this.inst.root.getObjectByName("Paw_R");
      const v = new Vector3();
      const dl = pawL ? pawL.getWorldPosition(v).distanceTo(hit.point) : Infinity;
      const dr = pawR ? pawR.getWorldPosition(v).distanceTo(hit.point) : Infinity;
      return dl < dr ? "paw_left" : "paw_right";
    }
    if (name.startsWith("bunny1_legs")) return "feet";
    if (name === "bunny1_tail") return "tail";
    return "belly";
  }

  /**
   * Listens on the window (passive, never preventDefault) so the page still scrolls and the chat still types; only
   * presses that start on the 3D canvas and land on the bunny count.
   */
  private installTouch(el: HTMLCanvasElement): () => void {
    let down: { id: number; x: number; y: number; t: number; region: TouchRegion; moved: boolean; long: boolean; stroke: number } | null = null;
    let longTimer = 0;
    let tapTimer = 0;
    let lastTap: { t: number; region: TouchRegion } | null = null;
    const onDown = (e: PointerEvent) => {
      if (!this.settings.touch || e.target !== el || (e.pointerType === "mouse" && e.button !== 0)) return;
      const region = this.hitTest(e.clientX, e.clientY);
      if (!region) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), region, moved: false, long: false, stroke: 0 };
      window.clearTimeout(longTimer);
      longTimer = window.setTimeout(() => {
        if (down && !down.moved) {
          down.long = true;
          this.react(down.region, "long_press");
        }
      }, LONG_PRESS_MS);
    };
    const onMove = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const d = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (d > MOVE_PX && !down.moved) {
        down.moved = true;
        window.clearTimeout(longTimer);
      }
      // stroking the head (a slow drag across it) is petting
      if (down.moved && (down.region === "head" || down.region === "cheek") && d > 60 && !down.stroke) {
        if (this.hitTest(e.clientX, e.clientY)) {
          down.stroke = 1;
          this.react("head", "stroke");
        }
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      window.clearTimeout(longTimer);
      const d = down;
      down = null;
      if (d.moved || d.long || performance.now() - d.t > LONG_PRESS_MS) return;
      const now = performance.now();
      if (lastTap && now - lastTap.t < DOUBLE_TAP_MS) {
        window.clearTimeout(tapTimer);
        lastTap = null;
        this.react("any", "double_tap");
        return;
      }
      lastTap = { t: now, region: d.region };
      window.clearTimeout(tapTimer);
      tapTimer = window.setTimeout(() => {
        if (lastTap) this.react(lastTap.region, "tap");
        lastTap = null;
      }, DOUBLE_TAP_MS);
    };
    const onCancel = () => {
      window.clearTimeout(longTimer);
      down = null;
    };
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("pointercancel", onCancel, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.clearTimeout(longTimer);
      window.clearTimeout(tapTimer);
    };
  }
}

/** Where the held heart sits: in front of the chest, under the chin, in the Chest bone's space. */
function heartSpot(a: FaceAnchors, chest: Object3D): Vector3 {
  const p = new Vector3(a.noseBottom.x, a.noseBottom.y - a.unit * 3.4, a.noseBottom.z - a.unit * 0.6);
  a.head.localToWorld(p);
  return chest.worldToLocal(p);
}

/** The bunny's rig, if this instance has one. */
export function bunnyRig(inst: CharacterInstance | null | undefined): BunnyRig | null {
  return inst?.rig instanceof BunnyRig ? inst.rig : null;
}
