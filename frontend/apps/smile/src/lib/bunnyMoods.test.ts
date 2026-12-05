import { describe, expect, it } from "vitest";
import { BUNNY_EXPRESSION_IDS, BUNNY_EXPRESSIONS as PRESETS } from "../../../../packages/minimave/src/bunnyExpressions";
import {
  BUNNY_EXPRESSIONS,
  BUNNY_LABELS,
  CLIP_EXPRESSION,
  DEFAULT_BUNNY_SETTINGS,
  PERSONALITY,
  chatExpression,
  isBunnyExpression,
  isCompliment,
  normalizeBunnySettings,
  pickIdleMood,
} from "./bunnyMoods";

/** Deterministic random numbers for the personality checks. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("bunny expressions", () => {
  it("the site's 21 names match the 3D character's presets", () => {
    expect(BUNNY_EXPRESSIONS).toHaveLength(21);
    expect([...BUNNY_EXPRESSIONS]).toEqual([...BUNNY_EXPRESSION_IDS]);
    for (const n of BUNNY_EXPRESSIONS) {
      expect(PRESETS[n], n).toBeTruthy();
      expect(BUNNY_LABELS[n]).toBeTruthy();
    }
  });

  it("every face is visibly different from every other", () => {
    const key = (n: (typeof BUNNY_EXPRESSIONS)[number]) => JSON.stringify(Object.entries(PRESETS[n]).sort());
    expect(new Set(BUNNY_EXPRESSIONS.map(key)).size).toBe(21);
  });

  it("clip faces are all real expressions", () => {
    for (const f of Object.values(CLIP_EXPRESSION)) expect(isBunnyExpression(f)).toBe(true);
  });
});

describe("normalizeBunnySettings", () => {
  it("fills defaults and clamps", () => {
    expect(normalizeBunnySettings(null)).toEqual(DEFAULT_BUNNY_SETTINGS);
    const s = normalizeBunnySettings({ intensity: 5, idleFrequency: -2, transitionSpeed: "x", chatReactions: false, effects: "no" });
    expect(s).toMatchObject({ intensity: 1.3, idleFrequency: 0, transitionSpeed: 1, chatReactions: false, effects: true });
  });
});

describe("personality", () => {
  it("shares add up to 100% and follow the 40/25/20/10/5 mix", () => {
    expect(PERSONALITY.reduce((a, g) => a + g.share, 0)).toBeCloseTo(1);
    const rand = seeded(7);
    const counts: Record<string, number> = {};
    for (let i = 0; i < 20000; i++) {
      const m = pickIdleMood(rand);
      const g = PERSONALITY.findIndex((gr) => gr.moods.includes(m));
      counts[g] = (counts[g] ?? 0) + 1;
    }
    PERSONALITY.forEach((g, i) => expect(counts[i] / 20000).toBeCloseTo(g.share, 1));
  });

  it("never repeats one of the last two moods, and never picks a sad/angry face on its own", () => {
    const rand = seeded(3);
    const recent: string[] = [];
    for (let i = 0; i < 500; i++) {
      const m = pickIdleMood(rand, recent);
      expect(recent.slice(-2)).not.toContain(m);
      expect(["sad", "angry", "disappointed"]).not.toContain(m);
      recent.push(m);
    }
  });

  it("gets sleepier after a long quiet", () => {
    const count = (sleepier: number) => {
      const rand = seeded(11);
      let n = 0;
      for (let i = 0; i < 5000; i++) if (pickIdleMood(rand, [], sleepier) === "sleepy") n++;
      return n;
    };
    expect(count(1)).toBeGreaterThan(count(0) * 3);
  });
});

describe("chatExpression", () => {
  it("prefers the validated expression, then emotion, then reaction", () => {
    expect(chatExpression({ expression: "in_love", emotion: "sad" })).toBe("in_love");
    expect(chatExpression({ expression: "evil", emotion: "tired" })).toBe("sleepy");
    expect(chatExpression({ reaction: "laughing" })).toBe("laughing");
  });
  it("falls back to friendly, never neutral or blank", () => {
    expect(chatExpression({})).toBe("friendly");
    expect(chatExpression({ expression: "neutral" })).toBe("friendly");
    expect(chatExpression({ expression: "<img>" })).toBe("friendly");
  });
  it("avoids showing the same face twice in a row", () => {
    expect(chatExpression({ expression: "happy" }, "happy")).not.toBe("happy");
    expect(isBunnyExpression(chatExpression({ expression: "happy" }, "happy"))).toBe(true);
  });
  it("spots compliments", () => {
    expect(isCompliment("you're so cute")).toBe(true);
    expect(isCompliment("thank you!")).toBe(true);
    expect(isCompliment("what time is it")).toBe(false);
  });
});
