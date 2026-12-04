/**
 * CharacterStateMachine — the single source of truth for Mini Mave's behavioural state.
 *
 * Pure logic (no three.js). The CharacterInstance listens to `onEnter` and drives
 * animation + expression from the returned StateDefinition.
 *
 * Priority (highest first):
 *   5 SAFETY        stop / safety commands   — always accepted, always go to IDLE
 *   4 USER          explicit visitor actions — may force any transition (routed via IDLE)
 *   3 AUDIO         audio / lip-sync sync    — SPEAKING / SINGING driven by audio playback
 *   2 CONVERSATION  chat-driven reactions    — only along allowed transitions
 *   1 AMBIENT       idle behaviour           — only from IDLE, never interrupts anything
 *
 * Interruption rule: a request interrupts the current state only if its priority is >= the
 * priority the current state was entered with (its "hold"), or the current state is IDLE.
 *
 * Stuck-state guard: every temporary state has `maxDurationMs`. `tick(now)` forces IDLE when it
 * is exceeded. Clip-driven states also return to IDLE when their once-clip finishes.
 */

export const STATES = [
  "LOADING",
  "IDLE",
  "GREETING",
  "WAVING",
  "LISTENING",
  "THINKING",
  "SPEAKING",
  "TALKING",
  "HAPPY",
  "LAUGHING",
  "CARING",
  "MISCHIEVOUS",
  "SURPRISED",
  "SINGING",
  "DANCING",
  "SLEEPY",
  "RELAXED",
  "GOODNIGHT",
  "MOMENT",
  "SITTING",
  "WALKING",
  "RUNNING",
  "SLEEPING",
  "CELEBRATING",
  "GESTURING",
  "ERROR_FALLBACK",
] as const;
export type CharacterState = (typeof STATES)[number];

export enum Priority {
  AMBIENT = 1,
  CONVERSATION = 2,
  AUDIO = 3,
  USER = 4,
  SAFETY = 5,
}

export interface StateDefinition {
  /** Default clip id (manifest clip). */
  clip: string;
  /** Expression preset name. */
  expression: string;
  /** Return to IDLE when the (once) clip finishes. */
  returnOnClipEnd: boolean;
  /** Stuck-state guard. Undefined = persistent state (IDLE / LOADING handled separately). */
  maxDurationMs?: number;
  /** States reachable directly (IDLE and ERROR_FALLBACK are always reachable). */
  next: CharacterState[];
  description: string;
}

export const STATE_TABLE: Record<CharacterState, StateDefinition> = {
  LOADING: {
    clip: "idle_breath", expression: "neutral", returnOnClipEnd: false, maxDurationMs: 60_000,
    next: ["IDLE", "ERROR_FALLBACK"],
    description: "Entry: app start or retry. Exit: model ready → IDLE; failure/timeout → ERROR_FALLBACK.",
  },
  IDLE: {
    clip: "idle_breath", expression: "friendly", returnOnClipEnd: false,
    next: ["GREETING", "WAVING", "LISTENING", "THINKING", "SPEAKING", "TALKING", "HAPPY", "LAUGHING", "CARING", "MISCHIEVOUS",
      "SURPRISED", "SINGING", "DANCING", "SLEEPY", "RELAXED", "GOODNIGHT", "MOMENT", "SITTING", "WALKING", "RUNNING", "SLEEPING", "CELEBRATING", "GESTURING"],
    description: "Breathing, blinking, subtle weight shift. Home state every temporary state returns to.",
  },
  GREETING: {
    clip: "greet_wave", expression: "gentle_smile", returnOnClipEnd: true, maxDurationMs: 6_000,
    next: ["LISTENING"], description: "Wave + smile on arrival. Exit: clip end → IDLE.",
  },
  WAVING: {
    clip: "greet_wave", expression: "happy", returnOnClipEnd: true, maxDurationMs: 6_000,
    next: ["LISTENING", "SPEAKING", "TALKING"], description: "Explicit wave greeting. Exit: clip end → IDLE.",
  },
  LISTENING: {
    clip: "listen_nod", expression: "listening", returnOnClipEnd: false, maxDurationMs: 60_000,
    next: ["THINKING", "SPEAKING", "TALKING", "CARING", "HAPPY", "SURPRISED"], description: "Visitor typing/speaking. Attentive, occasional nod.",
  },
  THINKING: {
    clip: "look_around", expression: "thinking", returnOnClipEnd: false, maxDurationMs: 20_000,
    next: ["SPEAKING", "TALKING"], description: "Waiting on the AI response. Exit: response starts → SPEAKING.",
  },
  SPEAKING: {
    clip: "idle_breath", expression: "speaking", returnOnClipEnd: false, maxDurationMs: 300_000,
    next: ["LISTENING", "HAPPY", "LAUGHING", "CARING", "MISCHIEVOUS", "SURPRISED"],
    description: "Voice/text reply with lip-sync. Exit: audio end → IDLE.",
  },
  TALKING: {
    clip: "talk_gesture", expression: "speaking", returnOnClipEnd: false, maxDurationMs: 120_000,
    next: ["LISTENING", "HAPPY", "LAUGHING", "CARING", "MISCHIEVOUS"],
    description: "Expressive talking gestures during active speech or conversational emphasis.",
  },
  HAPPY: {
    clip: "celebrate", expression: "happy", returnOnClipEnd: true, maxDurationMs: 8_000,
    next: ["DANCING", "LAUGHING"], description: "Small celebration. Exit: clip end → IDLE.",
  },
  LAUGHING: {
    clip: "celebrate", expression: "happy", returnOnClipEnd: true, maxDurationMs: 6_000,
    next: [], description: "Warm joyful reaction. Exit: clip end → IDLE.",
  },
  CARING: {
    clip: "idle_breath", expression: "caring", returnOnClipEnd: false, maxDurationMs: 60_000,
    next: ["LISTENING", "SPEAKING"], description: "Visitor shares difficulty. Soft eyes, calm posture.",
  },
  MISCHIEVOUS: {
    clip: "look_around", expression: "mischievous", returnOnClipEnd: true, maxDurationMs: 8_000,
    next: ["LAUGHING"], description: "Friendly teasing. Exit: clip end → IDLE.",
  },
  SURPRISED: {
    clip: "look_around", expression: "surprised", returnOnClipEnd: true, maxDurationMs: 6_000,
    next: ["HAPPY", "LAUGHING", "SPEAKING", "TALKING"], description: "Wide-eyed surprise reaction. Exit: clip end → IDLE.",
  },
  SINGING: {
    clip: "sing_idle", expression: "singing", returnOnClipEnd: false, maxDurationMs: 300_000,
    next: ["DANCING", "CELEBRATING"], description: "Song playback with lip-sync. Exit: song end/stop → IDLE.",
  },
  DANCING: {
    clip: "dance_groove", expression: "excited", returnOnClipEnd: false, maxDurationMs: 180_000,
    next: ["SINGING", "CELEBRATING"], description: "Selected dance loop. Exit: stop or 3-minute guard → IDLE.",
  },
  SLEEPY: {
    clip: "idle_breath", expression: "sleepy", returnOnClipEnd: true, maxDurationMs: 15_000,
    next: ["GOODNIGHT", "RELAXED"], description: "Slow blink, resting stance. Exit: clip end → IDLE.",
  },
  RELAXED: {
    clip: "idle_pocket_one", expression: "relaxed", returnOnClipEnd: false, maxDurationMs: 600_000,
    next: ["IDLE", "LISTENING", "SPEAKING", "SLEEPY", "SINGING"],
    description: "Unhurried relaxed resting stance with calm blinking.",
  },
  GOODNIGHT: {
    clip: "goodbye_wave", expression: "sleepy", returnOnClipEnd: true, maxDurationMs: 8_000,
    next: [], description: "Small wave, sleepy smile. Exit: clip end → IDLE.",
  },
  MOMENT: {
    clip: "laptop_type", expression: "gentle_smile", returnOnClipEnd: false, maxDurationMs: 600_000,
    next: ["SPEAKING", "LISTENING", "THINKING", "HAPPY", "LAUGHING"],
    description: "Conversation moment with props (working at the laptop, relaxing in the armchair). Entry: chat intent or user. Exit: moment ends, stop, or 10-minute guard → IDLE.",
  },
  SITTING: {
    clip: "sit", expression: "friendly", returnOnClipEnd: false, maxDurationMs: 600_000,
    next: ["SPEAKING", "LISTENING", "THINKING", "HAPPY", "LAUGHING", "MOMENT", "SLEEPING"],
    description: "Seated in the armchair (sit down → seated loop). Exit: stand up, stop, or 10-minute guard → IDLE.",
  },
  WALKING: {
    clip: "walk", expression: "friendly", returnOnClipEnd: false, maxDurationMs: 120_000,
    next: ["RUNNING"], description: "Walking in place. Exit: stop or 2-minute guard → IDLE.",
  },
  RUNNING: {
    clip: "run", expression: "excited", returnOnClipEnd: false, maxDurationMs: 60_000,
    next: ["WALKING"], description: "Running in place. Exit: stop or 1-minute guard → IDLE.",
  },
  SLEEPING: {
    clip: "sleep", expression: "sleepy", returnOnClipEnd: false, maxDurationMs: 600_000,
    next: [], description: "Dozing in the armchair. Exit: any user action, stop, or guard → IDLE.",
  },
  CELEBRATING: {
    clip: "celebrate", expression: "excited", returnOnClipEnd: true, maxDurationMs: 8_000,
    next: ["DANCING", "LAUGHING"], description: "A big celebration. Exit: clip end → IDLE.",
  },
  GESTURING: {
    clip: "thumbs_up", expression: "happy", returnOnClipEnd: true, maxDurationMs: 10_000,
    next: ["LISTENING", "SPEAKING"], description: "A hand gesture (wave, point, heart …). Exit: clip end → IDLE.",
  },
  ERROR_FALLBACK: {
    clip: "idle_breath", expression: "neutral", returnOnClipEnd: false,
    next: ["LOADING"], description: "Safe fallback (poster or idle). Exit: retry → LOADING, or IDLE.",
  },
};

export interface TransitionRequest {
  priority: Priority;
  /** Override the default clip (e.g. a specific dance). */
  clip?: string;
  /** Override the default expression. */
  expression?: string;
  reason?: string;
}

export interface EnterInfo {
  state: CharacterState;
  previous: CharacterState;
  clip: string;
  expression: string;
  priority: Priority;
  reason?: string;
  /** True when a USER request was routed through IDLE because no direct transition exists. */
  routedViaIdle: boolean;
}

export type TransitionResult = { accepted: true; info: EnterInfo } | { accepted: false; reason: string };

export function canTransition(from: CharacterState, to: CharacterState): boolean {
  if (to === "IDLE" || to === "ERROR_FALLBACK") return from !== to || to === "IDLE";
  return STATE_TABLE[from].next.includes(to);
}

export class CharacterStateMachine {
  private _state: CharacterState = "LOADING";
  private hold: Priority = Priority.SAFETY;
  private enteredAt: number;
  private listeners = new Set<(info: EnterInfo) => void>();
  private history: EnterInfo[] = [];

  constructor(private readonly now: () => number = () => Date.now()) {
    this.enteredAt = now();
  }

  get state(): CharacterState {
    return this._state;
  }
  get holdPriority(): Priority {
    return this.hold;
  }
  get recentHistory(): readonly EnterInfo[] {
    return this.history;
  }

  onEnter(fn: (info: EnterInfo) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  request(to: CharacterState, req: TransitionRequest): TransitionResult {
    const from = this._state;
    if (to === "LOADING" && from !== "ERROR_FALLBACK") return { accepted: false, reason: "LOADING only reachable from ERROR_FALLBACK" };
    if (from === "LOADING" && to !== "IDLE" && to !== "ERROR_FALLBACK") {
      return { accepted: false, reason: "still loading" };
    }
    if (req.priority < this.hold && to !== "ERROR_FALLBACK") {
      return { accepted: false, reason: `current state ${from} held at priority ${Priority[this.hold]}` };
    }
    if (req.priority === Priority.AMBIENT && from !== "IDLE") {
      return { accepted: false, reason: "ambient behaviour only runs from IDLE" };
    }
    let routedViaIdle = false;
    if (!canTransition(from, to) && from !== to) {
      if (req.priority >= Priority.USER) routedViaIdle = from !== "IDLE";
      else return { accepted: false, reason: `transition ${from} → ${to} not allowed` };
    }
    return { accepted: true, info: this.enter(to, req, routedViaIdle) };
  }

  /** Stop / safety command: always accepted, always returns to IDLE. */
  stop(reason = "stop"): EnterInfo {
    return this.enter("IDLE", { priority: Priority.SAFETY, reason }, false, Priority.AMBIENT);
  }

  /** Model loaded. */
  loaded(): TransitionResult {
    return this.request("IDLE", { priority: Priority.SAFETY, reason: "loaded" });
  }

  fail(reason: string): EnterInfo {
    return this.enter("ERROR_FALLBACK", { priority: Priority.SAFETY, reason }, false, Priority.AMBIENT);
  }

  retry(): TransitionResult {
    return this.request("LOADING", { priority: Priority.SAFETY, reason: "retry" });
  }

  /** Called when the current state's once-clip has finished. */
  clipFinished(clipId: string): EnterInfo | null {
    const def = STATE_TABLE[this._state];
    const current = this.history[this.history.length - 1];
    if (this._state === "IDLE" && current && current.clip !== def.clip && current.clip === clipId) {
      // A once-activity clip played in IDLE finished: back to the ambient idle loop.
      return this.enter("IDLE", { priority: Priority.SAFETY, reason: `clip ${clipId} finished` }, false, Priority.AMBIENT);
    }
    if (!def.returnOnClipEnd) return null;
    if (current && current.clip !== clipId) return null;
    return this.enter("IDLE", { priority: Priority.SAFETY, reason: `clip ${clipId} finished` }, false, Priority.AMBIENT);
  }

  /** Audio for SPEAKING/TALKING/SINGING ended. */
  audioEnded(): EnterInfo | null {
    if (this._state !== "SPEAKING" && this._state !== "TALKING" && this._state !== "SINGING") return null;
    return this.enter("IDLE", { priority: Priority.SAFETY, reason: "audio ended" }, false, Priority.AMBIENT);
  }

  /** Stuck-state guard. Call every frame or on an interval. */
  tick(): EnterInfo | null {
    const def = STATE_TABLE[this._state];
    if (def.maxDurationMs === undefined) return null;
    if (this.now() - this.enteredAt < def.maxDurationMs) return null;
    if (this._state === "LOADING") return this.fail("loading timeout");
    return this.enter("IDLE", { priority: Priority.SAFETY, reason: `${this._state} timeout guard` }, false, Priority.AMBIENT);
  }

  timeInState(): number {
    return this.now() - this.enteredAt;
  }

  private enter(to: CharacterState, req: TransitionRequest, routedViaIdle: boolean, holdOverride?: Priority): EnterInfo {
    const def = STATE_TABLE[to];
    const info: EnterInfo = {
      state: to,
      previous: this._state,
      clip: req.clip ?? def.clip,
      expression: req.expression ?? def.expression,
      priority: req.priority,
      reason: req.reason,
      routedViaIdle,
    };
    this._state = to;
    // IDLE normally holds nothing. A user-chosen activity clip in IDLE (e.g. guitar loop) is held at
    // USER priority so chat reactions do not cut it off; stop() always clears it.
    const userActivity = to === "IDLE" && req.clip !== undefined && req.clip !== def.clip && req.priority >= Priority.USER;
    this.hold = to === "IDLE" ? (userActivity ? Priority.USER : Priority.AMBIENT) : (holdOverride ?? req.priority);
    this.enteredAt = this.now();
    this.history.push(info);
    if (this.history.length > 50) this.history.shift();
    for (const l of this.listeners) l(info);
    return info;
  }
}
