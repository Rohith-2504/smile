import type { Viseme, VisemeCue, VisemeTimeline } from "./types";

/**
 * Lip-sync utilities.
 *
 * HONESTY NOTE: `textToVisemeTimeline` produces an APPROXIMATE timeline from spelling, not from
 * phonemes in the audio. Timelines it returns always carry `approximate: true`. Only timelines built
 * from real phoneme/viseme timestamps (e.g. a TTS alignment or Rhubarb Lip Sync output) may set
 * `approximate: false`.
 */

const VOWELS: Record<string, Viseme> = { a: "A", e: "E", i: "I", o: "O", u: "U", y: "I" };

/** Spelling-based grapheme → viseme mapping. Handles a few common English/Telugu-Latin digraphs. */
export function wordToVisemes(word: string): Viseme[] {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  const out: Viseme[] = [];
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    const pair = w.slice(i, i + 2);
    let v: Viseme | null = null;
    if (pair === "oo" || pair === "ou") { v = "U"; i++; }
    else if (pair === "ee") { v = "I"; i++; }
    else if (pair === "ph") { v = "FV"; i++; }
    else if (pair === "th") { v = null; i++; }
    else if (c in VOWELS) v = VOWELS[c];
    else if (c === "m" || c === "b" || c === "p") v = "MBP";
    else if (c === "f" || c === "v" || c === "w") v = c === "w" ? "U" : "FV";
    else if (c === "l") v = "L";
    if (v && out[out.length - 1] !== v) out.push(v);
  }
  return out;
}

/** Weight of consonant visemes relative to vowels when distributing time inside a word. */
const SHARE: Record<Viseme, number> = { A: 1, E: 1, I: 1, O: 1, U: 1, MBP: 0.45, FV: 0.45, L: 0.5, rest: 0.5 };

/** Distributes visemes of one word over [start, end). */
export function cuesForWord(word: string, start: number, end: number): VisemeCue[] {
  const vs = wordToVisemes(word);
  if (!vs.length || end <= start) return [];
  const total = vs.reduce((s, v) => s + SHARE[v], 0);
  const span = end - start;
  const cues: VisemeCue[] = [];
  let t = start;
  for (const v of vs) {
    const dur = (SHARE[v] / total) * span;
    cues.push({ t, dur, viseme: v });
    t += dur;
  }
  return cues;
}

export interface WordTiming {
  word: string;
  start: number;
  end: number;
}

/**
 * Builds an APPROXIMATE viseme timeline from text.
 * - With `duration`: words are spread evenly by letter count, with short gaps between words.
 * - With `words`: uses the given per-word timings (still approximate inside each word).
 */
export function textToVisemeTimeline(
  text: string,
  timing: { duration: number; startAt?: number } | { words: WordTiming[] },
): VisemeTimeline {
  const cues: VisemeCue[] = [];
  if ("words" in timing) {
    for (const w of timing.words) cues.push(...cuesForWord(w.word, w.start, w.end));
  } else {
    const words = text.split(/\s+/).filter((w) => /[a-z]/i.test(w));
    const letters = words.reduce((s, w) => s + w.replace(/[^a-z]/gi, "").length, 0);
    const gap = 0.06;
    const speakTime = Math.max(0, timing.duration - gap * Math.max(0, words.length - 1));
    let t = timing.startAt ?? 0;
    for (const w of words) {
      const len = (w.replace(/[^a-z]/gi, "").length / Math.max(1, letters)) * speakTime;
      cues.push(...cuesForWord(w, t, t + len));
      t += len + gap;
    }
  }
  return { approximate: true, source: "text (spelling-based)", cues };
}

/**
 * Samples a timeline at time `t` and returns morph weights keyed by `viseme_<X>`.
 * Uses a short attack/release so shapes blend instead of snapping.
 */
export class VisemeScheduler {
  private idx = 0;
  constructor(
    public timeline: VisemeTimeline,
    private readonly attack = 0.04,
    private readonly release = 0.06,
    private readonly peak = 0.85,
  ) {}

  setTimeline(tl: VisemeTimeline): void {
    this.timeline = tl;
    this.idx = 0;
  }

  get approximate(): boolean {
    return this.timeline.approximate;
  }

  /** True while `t` lies inside the timeline span. */
  isActive(t: number): boolean {
    const c = this.timeline.cues;
    return c.length > 0 && t >= c[0].t - this.attack && t <= c[c.length - 1].t + c[c.length - 1].dur + this.release;
  }

  sample(t: number): Record<string, number> {
    const cues = this.timeline.cues;
    const out: Record<string, number> = {};
    if (!cues.length) return out;
    // Move the cursor (supports seeking backwards).
    if (this.idx >= cues.length || cues[this.idx].t > t) this.idx = 0;
    while (this.idx < cues.length - 1 && cues[this.idx].t + cues[this.idx].dur < t - this.release) this.idx++;
    for (let i = Math.max(0, this.idx - 1); i < Math.min(cues.length, this.idx + 3); i++) {
      const c = cues[i];
      if (c.viseme === "rest") continue;
      const w = envelope(t, c.t, c.t + c.dur, this.attack, this.release) * this.peak;
      if (w <= 0) continue;
      const key = `viseme_${c.viseme}`;
      out[key] = Math.max(out[key] ?? 0, w);
    }
    return out;
  }
}

/** Smooth trapezoid envelope: ramps up over `attack` before start and down over `release` after end. */
export function envelope(t: number, start: number, end: number, attack: number, release: number): number {
  if (t < start - attack || t > end + release) return 0;
  if (t < start) return smooth((t - (start - attack)) / attack);
  if (t <= end) return 1;
  return smooth(1 - (t - end) / release);
}

function smooth(x: number): number {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
}
