import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { describe, expect, it } from "vitest";
import { ExpressionController, composeLayers, stepWeights } from "../src/expression";
import { BlinkController } from "../src/blink";

function morphMesh(name: string, morphs: string[]): Mesh {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
  g.morphAttributes.position = morphs.map(() => new BufferAttribute(new Float32Array(9), 3));
  const m = new Mesh(g, new MeshBasicMaterial());
  m.name = name;
  m.updateMorphTargets();
  m.morphTargetDictionary = Object.fromEntries(morphs.map((n, i) => [n, i]));
  return m;
}

describe("stepWeights", () => {
  it("moves toward target and converges", () => {
    let w = stepWeights({}, { smile: 1 }, 0.016, 10);
    expect(w.smile).toBeGreaterThan(0);
    expect(w.smile).toBeLessThan(1);
    for (let i = 0; i < 200; i++) w = stepWeights(w, { smile: 1 }, 0.016, 10);
    expect(w.smile).toBeCloseTo(1, 3);
  });

  it("decays weights missing from target", () => {
    let w: Record<string, number> = { frown: 1 };
    for (let i = 0; i < 300; i++) w = stepWeights(w, {}, 0.016, 10);
    expect(w.frown ?? 0).toBeLessThan(0.001);
  });

  it("is frame-rate independent", () => {
    let a: Record<string, number> = {};
    for (let i = 0; i < 10; i++) a = stepWeights(a, { x: 1 }, 0.01, 8);
    const b = stepWeights({}, { x: 1 }, 0.1, 8);
    expect(a.x).toBeCloseTo(b.x, 6);
  });

  it("clamps targets to 0..1", () => {
    let w = {};
    for (let i = 0; i < 300; i++) w = stepWeights(w, { x: 3 }, 0.016, 10);
    expect((w as Record<string, number>).x).toBeLessThanOrEqual(1);
  });
});

describe("composeLayers", () => {
  const mouth = new Set(["smile", "viseme_A"]);
  it("visemes override mouth expression, keep non-mouth morphs", () => {
    const out = composeLayers({ smile: 1, browUp: 0.5 }, {}, { viseme_A: 1 }, mouth, 0.3);
    expect(out.smile).toBeCloseTo(0.3);
    expect(out.browUp).toBe(0.5);
    expect(out.viseme_A).toBe(1);
  });
  it("blink takes the max", () => {
    const out = composeLayers({ blink_L: 0.3 }, { blink_L: 0.9 }, {}, mouth);
    expect(out.blink_L).toBe(0.9);
  });
});

describe("ExpressionController", () => {
  it("sets a morph by name on every mesh that has it", () => {
    const root = new Group();
    const eyes = morphMesh("face_eyes", ["blink_L", "eyeHappy"]);
    const brows = morphMesh("face_brows", ["browUp", "eyeHappy"]);
    const mouth = morphMesh("face_mouth", ["smile", "viseme_A"]);
    root.add(eyes, brows, mouth);
    const ctl = new ExpressionController(root, { neutral: {}, happy: { eyeHappy: 0.5, smile: 0.8 } });
    ctl.setPreset("happy");
    ctl.update(0.016, {}, {}, true);
    expect(eyes.morphTargetInfluences![1]).toBeCloseTo(0.5);
    expect(brows.morphTargetInfluences![1]).toBeCloseTo(0.5);
    expect(mouth.morphTargetInfluences![0]).toBeCloseTo(0.8);
    ctl.update(0.016, {}, { viseme_A: 1 }, true);
    expect(mouth.morphTargetInfluences![1]).toBe(1);
    expect(mouth.morphTargetInfluences![0]).toBeCloseTo(0.24);
  });

  it("falls back to neutral for unknown presets", () => {
    const ctl = new ExpressionController(new Group(), { neutral: {} });
    ctl.setPreset("nope");
    expect(ctl.preset).toBe("neutral");
    expect(ctl.missingPresets.has("nope")).toBe(true);
  });
});

describe("BlinkController", () => {
  it("blinks within 2–6 s and is suppressible", () => {
    const b = new BlinkController(() => 0.5);
    let closed = false;
    for (let t = 0; t < 4.5; t += 0.02) {
      const w = b.update(0.02, false);
      if ((w.blink_L ?? 0) > 0.5) closed = true;
    }
    expect(closed).toBe(true);
    const s = new BlinkController(() => 0);
    for (let t = 0; t < 10; t += 0.02) expect(s.update(0.02, true)).toEqual({});
  });
});
