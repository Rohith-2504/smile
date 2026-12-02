/**
 * Conversation → character reaction. Local, deterministic keyword rules (English + common Telugu-English),
 * so Mini Mave reacts to what is being said: moments bring their props (laptop, armchair) only while the
 * topic lasts; other cues trigger short reactions (greet, laugh, care, think...). Nothing leaves the page.
 */
import type { CharacterState } from "./stateMachine";
import type { ManifestMoment } from "./types";

export type ConversationReaction =
  | { kind: "moment"; id: string; matched: string }
  | { kind: "end"; matched: string }
  | { kind: "state"; state: CharacterState; clip?: string; expression?: string; keepMoment: boolean; matched: string }
  | { kind: "none" };

interface Rule {
  state: CharacterState;
  clip?: string;
  expression?: string;
  keepMoment: boolean;
  words: string[];
}

/** Ending a moment ("done with work", "let's stop") — checked first. */
const END_WORDS = ["done working", "done with work", "finished work", "work is done", "stop working", "get up", "stand up", "enough rest", "back to normal"];

const RULES: Rule[] = [
  { state: "GOODNIGHT", keepMoment: false, words: ["good night", "goodnight", "gn", "bye", "see you", "talk later", "ttyl", "malli kaluddam", "vellosta"] },
  { state: "GREETING", keepMoment: false, words: ["hi", "hello", "hey", "namaste", "good morning", "em chestunnav", "ela unnav", "yo"] },
  { state: "LAUGHING", expression: "laughing", keepMoment: true, words: ["haha", "hahaha", "lol", "lmao", "rofl", "funny", "😂", "🤣"] },
  { state: "CARING", expression: "caring", keepMoment: true, words: ["sad", "upset", "stressed", "bad day", "lonely", "hurt", "crying", "worried", "anxious", "baadha", "edupu"] },
  { state: "HAPPY", clip: "happy_bounce", expression: "happy", keepMoment: true, words: ["yay", "awesome", "great news", "congrats", "congratulations", "i did it", "passed", "super", "superb", "🎉"] },
  { state: "SLEEPY", expression: "sleepy", keepMoment: false, words: ["sleepy", "so tired", "yawn", "nidra", "nidra vastundi"] },
  { state: "DANCING", clip: "dance_happy", expression: "excited", keepMoment: false, words: ["dance", "dancing", "let's dance", "step veyyi"] },
  { state: "SINGING", expression: "singing", keepMoment: false, words: ["sing", "song", "paata", "paduko"] },
  { state: "THINKING", expression: "thinking", keepMoment: true, words: ["hmm", "let me think", "thinking", "not sure", "confused", "what do you think"] },
  { state: "MISCHIEVOUS", clip: "shrug_playful", expression: "playful_teasing", keepMoment: true, words: ["tease", "prank", "naughty", "kidding", "just joking", "arey"] },
];

function contains(text: string, phrase: string): boolean {
  if (/[^\x00-\x7F]/.test(phrase)) return text.includes(phrase); // emoji / non-ASCII
  const re = new RegExp(`(^|[^a-z])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`);
  return re.test(text);
}

export function detectIntent(message: string, moments: readonly ManifestMoment[]): ConversationReaction {
  const text = ` ${message.toLowerCase().trim()} `;
  if (!message.trim()) return { kind: "none" };
  for (const w of END_WORDS) if (contains(text, w)) return { kind: "end", matched: w };
  // goodbye wins over everything else
  const bye = RULES[0];
  for (const w of bye.words) if (contains(text, w)) return { kind: "state", state: bye.state, expression: bye.expression, keepMoment: false, matched: w };
  // a topic that has a moment (props) comes next: "working on my project" → laptop + armchair
  let best: { id: string; matched: string } | null = null;
  for (const m of moments) {
    for (const w of m.keywords) {
      if (contains(text, w) && (!best || w.length > best.matched.length)) best = { id: m.id, matched: w };
    }
  }
  if (best) return { kind: "moment", id: best.id, matched: best.matched };
  for (const r of RULES.slice(1)) {
    for (const w of r.words) {
      if (contains(text, w)) return { kind: "state", state: r.state, clip: r.clip, expression: r.expression, keepMoment: r.keepMoment, matched: w };
    }
  }
  return { kind: "none" };
}
