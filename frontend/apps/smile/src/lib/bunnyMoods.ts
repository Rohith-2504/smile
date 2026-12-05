/**
 * Pure rules for Mini Bunny's moods (no three.js here, so it stays in the main bundle and is unit-tested):
 * the 21 expression names, owner settings, the personality mix for idle moods, and how chat replies pick a face.
 */

/** The 21 expressions (must match @smile/minimave BUNNY_EXPRESSION_IDS; a test checks). */
export const BUNNY_EXPRESSIONS = [
  "neutral", "friendly", "happy", "gentle_smile", "relaxed", "caring", "singing",
  "excited", "laughing", "mischievous", "playful_teasing", "curious", "listening", "thinking",
  "surprised", "sleepy", "sad", "disappointed", "angry", "calm", "in_love",
] as const;
export type BunnyExpression = (typeof BUNNY_EXPRESSIONS)[number];

export const BUNNY_LABELS: Record<BunnyExpression, string> = {
  neutral: "Neutral", friendly: "Friendly", happy: "Happy", gentle_smile: "Gentle Smile", relaxed: "Relaxed",
  caring: "Caring", singing: "Singing", excited: "Excited", laughing: "Laughing", mischievous: "Mischievous",
  playful_teasing: "Playful Teasing", curious: "Curious", listening: "Listening", thinking: "Thinking",
  surprised: "Surprised", sleepy: "Sleepy", sad: "Sad", disappointed: "Disappointed", angry: "Angry",
  calm: "Calm / Content", in_love: "In Love / Adoring",
};

export function isBunnyExpression(x: unknown): x is BunnyExpression {
  return typeof x === "string" && (BUNNY_EXPRESSIONS as readonly string[]).includes(x);
}

// ------------------------------------------------------------------ owner settings

export interface BunnySettings {
  /** 0.5 (slow, soft) … 2 (snappy) — how fast one face blends into the next. */
  transitionSpeed: number;
  /** 0 (never) … 2 (often) — how often the bunny changes mood on its own while idle. */
  idleFrequency: number;
  /** 0.3 … 1.3 — size of poses, blush, effects. */
  intensity: number;
  chatReactions: boolean;
  touchReactions: boolean;
  musicReactions: boolean;
  /** Little effect icons (hearts, notes, zzz …). */
  effects: boolean;
}

export const DEFAULT_BUNNY_SETTINGS: BunnySettings = {
  transitionSpeed: 1,
  idleFrequency: 1,
  intensity: 1,
  chatReactions: true,
  touchReactions: true,
  musicReactions: true,
  effects: true,
};

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);

/** Anything (server JSON, old saves) → valid settings; unknown or broken values fall back to the defaults. */
export function normalizeBunnySettings(raw: unknown): BunnySettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_BUNNY_SETTINGS;
  return {
    transitionSpeed: num(r.transitionSpeed, 0.5, 2, d.transitionSpeed),
    idleFrequency: num(r.idleFrequency, 0, 2, d.idleFrequency),
    intensity: num(r.intensity, 0.3, 1.3, d.intensity),
    chatReactions: bool(r.chatReactions, d.chatReactions),
    touchReactions: bool(r.touchReactions, d.touchReactions),
    musicReactions: bool(r.musicReactions, d.musicReactions),
    effects: bool(r.effects, d.effects),
  };
}

// ------------------------------------------------------------------ personality

/**
 * Personality mix for moods the bunny shows on its own: ~40% friendly/caring, 25% playful, 20% calm, 10% curious,
 * 5% sleepy. (Sad, angry and the like never come up on their own.)
 */
export const PERSONALITY: { share: number; moods: BunnyExpression[] }[] = [
  { share: 0.4, moods: ["friendly", "gentle_smile", "caring"] },
  { share: 0.25, moods: ["playful_teasing", "mischievous", "happy"] },
  { share: 0.2, moods: ["calm", "relaxed"] },
  { share: 0.1, moods: ["curious"] },
  { share: 0.05, moods: ["sleepy"] },
];

/** Picks the next idle mood, never one of the last two. `sleepier` (0…1) raises the sleepy share after a long quiet. */
export function pickIdleMood(rand: () => number, recent: string[] = [], sleepier = 0): BunnyExpression {
  const groups = PERSONALITY.map((g) => ({ ...g, share: g.moods.includes("sleepy") ? g.share + sleepier * 0.25 : g.share }));
  for (let attempt = 0; attempt < 8; attempt++) {
    const total = groups.reduce((s, g) => s + g.share, 0);
    let x = rand() * total;
    const g = groups.find((gr) => (x -= gr.share) < 0) ?? groups[0];
    const m = g.moods[Math.floor(rand() * g.moods.length) % g.moods.length];
    if (!recent.slice(-2).includes(m)) return m;
  }
  return "friendly";
}

// ------------------------------------------------------------------ chat

/** What the chat's `emotion` (or old `reaction`) words mean as a bunny face. */
const EMOTION_TO_EXPRESSION: Record<string, BunnyExpression> = {
  happy: "happy", joy: "happy", glad: "happy", excited: "excited", laughing: "laughing", laugh: "laughing", funny: "laughing",
  goofy: "laughing", caring: "caring", gentle: "gentle_smile", warm: "friendly", friendly: "friendly", kind: "caring",
  supportive: "caring", sad: "sad", sorry: "sad", disappointed: "disappointed", mischievous: "mischievous", playful: "playful_teasing",
  teasing: "playful_teasing", cheeky: "mischievous", thinking: "thinking", thoughtful: "thinking", confused: "curious",
  curious: "curious", surprised: "surprised", wow: "surprised", relaxed: "relaxed", chill: "relaxed", calm: "calm",
  content: "calm", sleepy: "sleepy", tired: "sleepy", love: "in_love", adoring: "in_love", grateful: "in_love",
  angry: "angry", annoyed: "angry", neutral: "friendly", listening: "listening", singing: "singing",
};

/** Close cousins, used so the same face doesn't show twice in a row. */
const SIBLINGS: Partial<Record<BunnyExpression, BunnyExpression[]>> = {
  happy: ["excited", "gentle_smile"], friendly: ["gentle_smile", "happy"], gentle_smile: ["friendly", "calm"],
  laughing: ["happy", "playful_teasing"], caring: ["gentle_smile", "calm"], mischievous: ["playful_teasing"],
  playful_teasing: ["mischievous", "happy"], thinking: ["curious"], curious: ["thinking", "surprised"],
  calm: ["relaxed", "gentle_smile"], relaxed: ["calm"], excited: ["happy"], surprised: ["curious", "excited"],
  in_love: ["caring", "happy"], sad: ["caring"], disappointed: ["sad"],
};

/**
 * The face for a finished chat reply. Prefers the validated `expression` from the server, then its `emotion`, then the
 * older `reaction`; anything unknown becomes "friendly" (never a blank or a random face). Avoids repeating `last`.
 * Strong negative faces are softened in replies: the bunny may look sad or cross with you, never at you.
 */
export function chatExpression(meta: { expression?: string | null; emotion?: string | null; reaction?: string | null }, last?: string | null): BunnyExpression {
  const pick = (w?: string | null): BunnyExpression | null => {
    if (!w) return null;
    const k = w.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (isBunnyExpression(k)) return k;
    return EMOTION_TO_EXPRESSION[k] ?? null;
  };
  let face = pick(meta.expression) ?? pick(meta.emotion) ?? pick(meta.reaction) ?? "friendly";
  if (face === "neutral") face = "friendly";
  if (face === last) {
    const alt = SIBLINGS[face]?.find((s) => s !== last);
    if (alt) face = alt;
  }
  return face;
}

/** A visitor's message that is a compliment or thanks (for a shy, blushing "aww"). */
export function isCompliment(text: string): boolean {
  return /\b(cute|adorable|sweet|so nice|love (you|u|this)|you'?re (the )?best|awesome|thank(s| you)|amazing|lovely|beautiful|good (bunny|boy|girl))\b/i.test(text);
}

/** Which face a body clip brings with it (gestures, games, music). */
export const CLIP_EXPRESSION: Record<string, BunnyExpression> = {
  celebrate: "excited", cheer: "excited", happy_jump: "excited", spin: "happy", clap: "happy", thumbs_up: "happy", happy: "happy",
  laugh: "laughing", ear_wiggle: "playful_teasing", think_chin: "thinking", head_nod: "listening", look_visitor: "curious",
  curious: "curious", greeting: "friendly", greet_wave: "friendly", wave: "friendly", wave_big: "happy", goodbye_wave: "gentle_smile",
  bow: "gentle_smile", shy: "gentle_smile", sad: "sad", sleep: "sleepy", dance: "happy", dance_hop: "excited",
  dance_shuffle: "happy", dance_wiggle: "playful_teasing", dance_groove: "happy", dance_bounce: "excited", dance_happy: "excited",
  dance_sing_along: "singing", sway_sing: "singing", sing_gesture: "singing", sing_idle: "singing", sing_sway: "singing",
  excited: "excited", shrug: "curious", scratch_head: "curious",
};
