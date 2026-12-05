import type { CharacterInstance } from "@smile/character-engine";
import type { BunnyRig, BunnyTouchEvent as TouchEvent } from "@smile/minimave";

type FxKind = Parameters<BunnyRig["burst"]>[0];
import { track } from "../lib/analytics";
import {
  CLIP_EXPRESSION,
  DEFAULT_BUNNY_SETTINGS,
  chatExpression,
  isCompliment,
  pickIdleMood,
  type BunnyExpression,
  type BunnySettings,
} from "../lib/bunnyMoods";

/**
 * Mini Bunny's "brain": decides which of the 21 faces to show and when, from what is really happening on the site:
 *  - idle moods from the personality mix (rare, gentle, never constant motion),
 *  - chat: listening while the visitor types → thinking while waiting → a face chosen from the reply → back to idle,
 *  - body clips bring their matching face (a dance smiles, a celebration gets excited),
 *  - touches (the rig handles hit-testing and reactions; this only notes the activity),
 *  - the Music Corner's real playback state,
 *  - special moments: greeting, game wins, compliments, surprises, Little World trips.
 * Faces go through the engine's ExpressionDirector, so a higher-priority layer (touch > chat > music > idle) always
 * wins and every layer falls back on its own. Nothing here re-renders React: it is plain timers on the instance.
 *
 * The 3D code is loaded lazily, so this file only *types* the rig (never imports @smile/minimave at runtime).
 */

const rigOf = (inst: CharacterInstance | null): BunnyRig | null => {
  const r = inst?.rig as unknown as Partial<BunnyRig> | null | undefined;
  return r && typeof r.talk === "function" && typeof r.onTouch === "function" ? (r as BunnyRig) : null;
};

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

export type BunnyMoment = "greet" | "win" | "lose" | "compliment" | "surprise" | "world" | "goodnight";

export class BunnyBrain {
  private inst: CharacterInstance | null = null;
  private settings: BunnySettings = DEFAULT_BUNNY_SETTINGS;
  private idleTimer = 0;
  private clipTimer = 0;
  private lastClip = "";
  private recent: string[] = [];
  private lastChatFace: string | null = null;
  private lastActivity = Date.now();
  private lastSent = "";
  private musicOn = false;
  private greeted = false;
  private offTouch: (() => void) | null = null;

  get instance(): CharacterInstance | null {
    return this.inst;
  }

  get rig(): BunnyRig | null {
    return rigOf(this.inst);
  }

  attach(inst: CharacterInstance | null): void {
    if (inst === this.inst) return;
    this.detach();
    this.inst = inst;
    if (!inst) return;
    this.applySettings(this.settings);
    this.offTouch = this.rig?.onTouch((e: TouchEvent) => this.touched(e)) ?? null;
    this.clipTimer = window.setInterval(() => this.watchClip(), 250);
    this.scheduleIdle(true);
    if (!this.greeted) {
      this.greeted = true;
      window.setTimeout(() => this.moment("greet"), 900);
    }
  }

  detach(): void {
    window.clearTimeout(this.idleTimer);
    window.clearInterval(this.clipTimer);
    this.offTouch?.();
    this.offTouch = null;
    this.inst = null;
    this.musicOn = false;
  }

  applySettings(s: BunnySettings): void {
    this.settings = s;
    const inst = this.inst;
    if (!inst) return;
    inst.expression.rate = 10 * s.transitionSpeed;
    const rig = this.rig;
    if (rig) {
      rig.settings.intensity = s.intensity;
      rig.settings.touch = s.touchReactions;
      rig.settings.effects = s.effects;
      if (!s.musicReactions && this.musicOn) this.music(false);
    }
    this.scheduleIdle(true);
  }

  get currentSettings(): BunnySettings {
    return this.settings;
  }

  /** Shows a face from `source` (false if the name isn't one the character knows). */
  show(name: string | null, source: "idle" | "gesture" | "music" | "chat" | "moment" | "touch" | "user" | "preview", holdMs = 0): boolean {
    return this.inst?.express(name, { source, holdMs }) ?? false;
  }

  // ------------------------------------------------------------------ idle personality

  private scheduleIdle(reset = false): void {
    window.clearTimeout(this.idleTimer);
    const f = this.settings.idleFrequency;
    if (!this.inst || f <= 0) return;
    const wait = (rand(15, 35) * 1000) / f + (reset ? 4000 : 0);
    this.idleTimer = window.setTimeout(() => {
      this.idleMood();
      this.scheduleIdle();
    }, wait);
  }

  private idleMood(): void {
    const inst = this.inst;
    if (!inst || document.hidden || inst.moment || inst.sm.state !== "IDLE" || this.musicOn) return;
    const quietFor = Date.now() - this.lastActivity;
    const sleepier = Math.min(1, Math.max(0, (quietFor - 120_000) / 300_000));
    const mood = pickIdleMood(Math.random, this.recent, sleepier);
    this.recent = [...this.recent.slice(-3), mood];
    this.show(mood, "idle", rand(4000, 8000));
    const rig = this.rig;
    if (rig && mood === "curious") rig.pulse({ earLPerk: 0.8 });
    if (rig && (mood === "playful_teasing" || mood === "happy")) rig.pulse({ oscWag: 0.8 });
  }

  // ------------------------------------------------------------------ body clips → faces

  private watchClip(): void {
    const inst = this.inst;
    if (!inst) return;
    const clip = inst.animation.current ?? "";
    if (clip === this.lastClip) return;
    this.lastClip = clip;
    // a celebration (game won, story finished …) is a special moment: excited face and sparkles
    if (clip === "celebrate" || clip === "cheer" || clip === "happy_jump") return this.moment("win");
    const face = CLIP_EXPRESSION[clip];
    if (face) this.show(face, "gesture", 3500);
  }

  // ------------------------------------------------------------------ chat

  /** Visitor typing (the state machine already shows the listening pose and face). */
  typing(): void {
    this.lastActivity = Date.now();
    if (this.settings.chatReactions) this.rig?.pulse({ earsUp: 0.6 });
  }

  /** A message went out; the reply is on its way (thinking comes from the state machine). */
  sent(text: string): void {
    this.lastActivity = Date.now();
    this.lastSent = text;
    this.show(null, "idle");
  }

  /** Reply text arriving: the mouth moves while it streams (a talking flap, not lip-sync). */
  delta(): void {
    if (this.settings.chatReactions) this.rig?.talk(700);
  }

  /** The reply finished: show the face the server picked (validated, never repeated twice in a row). */
  done(meta: { expression?: string | null; emotion?: string | null; reaction?: string | null; safety?: string | null }): BunnyExpression | null {
    this.lastActivity = Date.now();
    if (!this.settings.chatReactions || !this.inst) return null;
    let face = chatExpression(meta, this.lastChatFace);
    if (meta.safety) face = "caring";
    else if (isCompliment(this.lastSent) && face !== "sad" && face !== "disappointed") face = this.lastChatFace === "in_love" ? "gentle_smile" : "in_love";
    this.lastChatFace = face;
    this.show(face, "chat", face === "caring" ? 6000 : 4500);
    if (face === "in_love") this.burst("heart", 4);
    return face;
  }

  error(): void {
    this.show("disappointed", "chat", 1800);
  }

  // ------------------------------------------------------------------ music

  /** Real Music Corner playback state (only reacts when the owner left music reactions on). */
  music(playing: boolean, upbeat = false): void {
    const on = playing && this.settings.musicReactions;
    this.musicOn = on;
    this.rig?.setMusic(on, upbeat ? 118 : 84);
    this.show(on ? (upbeat ? "excited" : "singing") : null, "music");
    if (on) this.burst("note", 3);
    // after the first bars, an upbeat song settles into the sing-along face
    if (on && upbeat) window.setTimeout(() => this.musicOn && this.show("singing", "music"), 3500);
  }

  // ------------------------------------------------------------------ special moments

  moment(kind: BunnyMoment): void {
    this.lastActivity = Date.now();
    const rig = this.rig;
    switch (kind) {
      case "greet":
        this.show("happy", "moment", 2600);
        rig?.pulse({ earsUp: 1, oscWag: 1 });
        break;
      case "win":
        this.show("excited", "moment", 3200);
        this.burst("sparkle", 5);
        break;
      case "lose":
        this.show("disappointed", "moment", 2000);
        window.setTimeout(() => this.show("friendly", "moment", 2000), 2100);
        break;
      case "compliment":
        this.show("in_love", "moment", 3200);
        this.burst("heart", 4);
        break;
      case "surprise":
        this.show("surprised", "moment", 1300);
        window.setTimeout(() => this.show("happy", "moment", 2400), 1350);
        break;
      case "world":
        this.show("curious", "moment", 2400);
        rig?.pulse({ earLPerk: 1, noseTwitch: 1 });
        break;
      case "goodnight":
        this.show("sleepy", "moment", 4000);
        break;
    }
  }

  burst(kind: FxKind, n = 3): void {
    this.rig?.burst(kind, n);
  }

  private touched(e: TouchEvent): void {
    this.lastActivity = Date.now();
    track("character_clicked", { part: e.region });
  }
}

let _brain: BunnyBrain | null = null;
/** The one brain for the whole site (the character instance is shared across routes too). */
export function bunnyBrain(): BunnyBrain {
  return (_brain ??= new BunnyBrain());
}
