import { Priority, type CharacterInstance } from "@smile/character-engine";
import type { Reaction } from "../lib/api";
import { track } from "../lib/analytics";

/** Website actions → Maverick behaviour. Every call is safe when the character isn't loaded (null). */

export function play(inst: CharacterInstance | null, clip: string): void {
  if (!inst) return;
  inst.playClip(clip);
  track("animation_triggered", { clip });
}

export function express(inst: CharacterInstance | null, expression: string | null, holdMs = 0): void {
  if (!inst) return;
  inst.setExpressionOverride(expression);
  if (expression) track("expression_triggered", { expression });
  if (expression && holdMs > 0) window.setTimeout(() => inst.snapshot().expressionOverride === expression && inst.setExpressionOverride(null), holdMs);
}

export function stopAll(inst: CharacterInstance | null): void {
  inst?.stop();
}

/** Visitor is typing → attentive listening (only from idle, never interrupts a gesture). */
export function listening(inst: CharacterInstance | null, on: boolean): void {
  if (!inst || inst.moment) return;
  const st = inst.sm.state;
  if (on && st === "IDLE") inst.requestState("LISTENING", Priority.CONVERSATION);
  if (!on && st === "LISTENING") inst.requestState("IDLE", Priority.CONVERSATION);
}

/** Waiting for the reply. */
export function thinking(inst: CharacterInstance | null): void {
  if (!inst || inst.moment) return;
  const st = inst.sm.state;
  if (st === "IDLE" || st === "LISTENING") inst.requestState("THINKING", Priority.CONVERSATION);
}

/** First words arrive: back to a calm, speaking face. */
export function answering(inst: CharacterInstance | null): void {
  if (!inst || inst.moment) return;
  if (inst.sm.state === "THINKING" || inst.sm.state === "LISTENING") inst.requestState("IDLE", Priority.CONVERSATION);
  inst.express("speaking", { source: "chat", holdMs: 8000 });
}

/**
 * A gentle reaction to the finished reply — subtle, never a claim about the visitor's feelings. The body part (a happy
 * hop, a caring pose) comes from here; when the bunny's brain already chose the face (`faceShown`), only the body moves.
 */
export function react(inst: CharacterInstance | null, r: Reaction, voice: boolean, faceShown = false): void {
  if (!inst) return;
  const face: Partial<Record<Reaction, string>> = { happy: "happy", laughing: "laughing", caring: "caring", mischievous: "mischievous", thinking: "thoughtful", confused: "confused" };
  if (inst.moment || voice) {
    // keep the moment (laptop, armchair…) or the speech; show it on the face only
    if (!faceShown && face[r]) inst.express(face[r]!, { source: "chat", holdMs: 3500 });
    return;
  }
  const state: Partial<Record<Reaction, "HAPPY" | "LAUGHING" | "CARING" | "MISCHIEVOUS">> = { happy: "HAPPY", laughing: "LAUGHING", caring: "CARING", mischievous: "MISCHIEVOUS" };
  const s = state[r];
  if (s) {
    if (inst.sm.state !== "IDLE") inst.requestState("IDLE", Priority.CONVERSATION);
    inst.requestState(s, Priority.CONVERSATION);
    if (s === "CARING") window.setTimeout(() => inst.sm.state === "CARING" && inst.requestState("IDLE", Priority.CONVERSATION), 6000);
  } else if (!faceShown) inst.express(face[r] ?? "friendly", { source: "chat", holdMs: 3000 });
}
