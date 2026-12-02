import { describe, expect, it, vi } from "vitest";
import { CharacterController } from "../src/controller";
import type { CharacterInstance } from "../src/instance";

/** A stand-in instance with only the parts the controller touches. */
function fakeInstance(clips: string[], expressions: string[], outfits = ["signature"], objects = ["acc_watch"]) {
  const played: string[] = [];
  let override: string | null = null;
  const inst = {
    animation: { has: (id: string) => clips.includes(id), available: clips, current: "idle_breath" },
    manifest: { expressions: Object.fromEntries(expressions.map((e) => [e, {}])), outfits: outfits.map((id) => ({ id })) },
    objects: { has: (id: string) => objects.includes(id), list: () => objects.map((id) => ({ id })) },
    expression: { hasMorph: (n: string) => n === "smile" },
    blink: { trigger: vi.fn() },
    moment: null,
    playClip: (id: string) => {
      played.push(id);
      return { accepted: true };
    },
    setExpressionOverride: (n: string | null) => (override = n),
    snapshot: () => ({ expressionOverride: override }),
    setOutfit: vi.fn(),
    setAccessory: vi.fn(),
    setLookTarget: vi.fn(),
    speak: () => false,
    stop: vi.fn(),
  };
  return { inst: inst as unknown as CharacterInstance, played, raw: inst };
}

describe("CharacterController", () => {
  it("plays clips the model has and substitutes the closest one when it doesn't", () => {
    const { inst, played } = fakeInstance(["wave", "dance_groove", "sing_idle"], ["happy"]);
    const events: string[] = [];
    const c = new CharacterController(inst, (name) => events.push(name));
    expect(c.playAnimation("wave")).toBe(true);
    expect(c.playAnimation("dance_bhangra_inspired")).toBe(true); // → dance_groove
    expect(c.playAnimation("sing_mic")).toBe(true); // → sing_idle
    expect(c.playAnimation("backflip")).toBe(false); // nothing close: refuse, don't fake it
    expect(played).toEqual(["wave", "dance_groove", "sing_idle"]);
    expect(events).toEqual(["animation_triggered", "animation_triggered", "animation_triggered"]);
  });

  it("only applies expressions, outfits and accessories that exist", () => {
    const { inst, raw } = fakeInstance(["idle_breath"], ["happy", "caring"]);
    const c = new CharacterController(inst);
    expect(c.setExpression("happy")).toBe(true);
    expect(c.setExpression("smug")).toBe(false);
    expect(c.setOutfit("signature")).toBe(true);
    expect(c.setOutfit("hoodie")).toBe(false);
    expect(c.setAccessory("acc_watch", true)).toBe(true);
    expect(c.setAccessory("acc_helmet", true)).toBe(false);
    expect(raw.setAccessory).toHaveBeenCalledTimes(1);
  });

  it("reports capabilities honestly", () => {
    const { inst } = fakeInstance(["wave"], ["happy"]);
    const caps = new CharacterController(inst).capabilities();
    expect(caps.clips).toEqual(["wave"]);
    expect(caps.morphs.smile).toBe(true);
    expect(caps.morphs.visemes).toBe(false);
  });
});
