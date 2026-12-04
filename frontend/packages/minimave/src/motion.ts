/**
 * Mini Mave's motion library, authored on the real skeleton through PoseRig (see rig.ts).
 *
 * Conventions: the character faces +Z, his left is +X. `s` = side (1 left, −1 right).
 * Angles are degrees. Every clip has a defined start pose, eased motion with anticipation/settle,
 * weight carried through the hips with feet planted by IK, and returns to the idle stance.
 */
import { PoseRig, SN, relaxedArm, type HandSpec, type Side, type V3 } from "./rig";

export interface MotionMeta {
  id: string;
  label: string;
  group: "core" | "gesture" | "dance" | "activity" | "sing" | "moment";
  loop: boolean;
  duration: number;
  props?: string[];
}

// ------------------------------------------------------------------ shared placements (also used by objects.ts)
/**
 * Seated pose ↔ the owner's armchair (armchair.glb, measured: cushion ≈ 0.447 m in the seating area,
 * backrest from chair-local z ≈ −0.15, front edge ≈ +0.33). The chair stands just behind his heels; sitting
 * moves the hips back and down onto the cushion; hips joint ≈ 9 cm above the surface, 2.5 cm cushion sink.
 */
export const SEAT = { chairZ: -0.47, hipsZ: -0.5, hipsY: 0.512, sink: 0.065 };
/** Lap placements relative to the (unrotated) seated hips. */
export const LAP = { top: 0.068, laptopZ: 0.27, bookZ: 0.24 };
/** Guitar on a strap, relative to the Spine bone's rest position (rest-world axes): body centre, neck tilt (rad). */
export const GUITAR = { body: [-0.1, -0.08, 0.19] as V3, tilt: 0.5 };

// ------------------------------------------------------------------ timing helpers
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
export const easeInOut = (x: number) => {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
};
export const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
export const easeIn = (x: number) => clamp01(x) ** 3;
/**
 * Follow-through: eases in from rest (zero velocity — no jolt at the start), overshoots ~7 %, settles.
 * Both halves have zero slope at the join, so the motion stays smooth.
 */
export const easeOutBack = (x: number, over = 0.07) => {
  const t = clamp01(x);
  return t < 0.72 ? (1 + over) * smooth(t / 0.72) : 1 + over - over * smooth((t - 0.72) / 0.28);
};
type Ease = (x: number) => number;
export const TAU = Math.PI * 2;
export const wave = (t: number, period: number, phase = 0) => Math.sin(TAU * (t / period + phase));
/** A period near `nominal` that fits a whole number of cycles into the clip being built (seamless loops). */
export const per = (r: { clipDuration: number }, nominal: number) => r.clipDuration / Math.max(1, Math.round(r.clipDuration / nominal));

/** Piecewise keyframes: [time, value, ease-into-this-key?]. Values are numbers or V3. */
export function key(t: number, keys: [number, number, Ease?][]): number;
export function key(t: number, keys: [number, V3, Ease?][]): V3;
export function key(t: number, keys: [number, number | V3, Ease?][]): number | V3 {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1, e] = keys[i];
    if (t <= t1) {
      const [t0, v0] = keys[i - 1];
      const u = (e ?? easeInOut)((t - t0) / Math.max(1e-6, t1 - t0));
      if (typeof v0 === "number") return v0 + ((v1 as number) - v0) * u;
      const a = v0 as V3, b = v1 as V3;
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    }
  }
  return keys[keys.length - 1][1];
}
/** Envelope: 0 → 1 over [a,b], hold, 1 → 0 over [c,d]. */
export const env = (t: number, a: number, b: number, c: number, d: number, e: Ease = easeInOut) => (t < b ? e((t - a) / (b - a)) : t < c ? 1 : 1 - e((t - c) / (d - c)));
const mix3 = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sc3 = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

// ------------------------------------------------------------------ hand shapes (anatomical presets)
export const HANDS = {
  relaxed: { curl: 22, fingers: { Index: 15, Middle: 21, Ring: 27, Pinky: 33 }, spread: 4, thumb: { curl: 14, across: 9 } } as HandSpec,
  open: { curl: 3, spread: 9, thumb: { curl: 0, lift: 8 } } as HandSpec,
  wave: { curl: 2, spread: 7, thumb: { curl: 0, lift: 12 } } as HandSpec,
  fist: { curl: 88, fingers: { Index: [80, 95, 60], Middle: [85, 95, 60], Ring: [88, 95, 60], Pinky: [90, 95, 60] }, thumb: { curl: 45, across: 30 } } as HandSpec,
  thumbsUp: { curl: 88, fingers: { Index: [80, 95, 60], Middle: [85, 95, 60], Ring: [88, 95, 60], Pinky: [90, 95, 60] }, thumb: { curl: -18, lift: 30 } } as HandSpec,
  point: { curl: 85, fingers: { Index: [2, 2, 2], Middle: [80, 95, 60], Ring: [85, 95, 60], Pinky: [88, 95, 60] }, thumb: { curl: 35, across: 25 } } as HandSpec,
  peace: { curl: 85, spread: 14, fingers: { Index: [0, 2, 2], Middle: [0, 2, 2], Ring: [85, 95, 65], Pinky: [88, 95, 65] }, thumb: { curl: 45, across: 32 } } as HandSpec,
  cup: { curl: 55, fingers: { Index: [45, 50, 30], Middle: [50, 55, 30], Ring: [55, 55, 30], Pinky: [58, 55, 30] }, spread: 2, thumb: { curl: 15, across: 8 } } as HandSpec,
  grip: { curl: 70, fingers: { Index: [60, 70, 40], Middle: [65, 75, 45], Ring: [68, 75, 45], Pinky: [70, 75, 45] }, thumb: { curl: 30, across: 18 } } as HandSpec,
  heart: { curl: 40, fingers: { Index: [30, 55, 35], Middle: [35, 55, 35], Ring: [40, 55, 35], Pinky: [45, 55, 35] }, thumb: { curl: 25, lift: 4 } } as HandSpec,
  flat: { curl: 4, spread: 2, thumb: { curl: 4, across: 4 } } as HandSpec,
  phone: { curl: 30, fingers: { Index: [25, 35, 20], Middle: [30, 40, 25], Ring: [35, 40, 25], Pinky: [40, 40, 25] }, thumb: { curl: 12, lift: 2 } } as HandSpec,
};
export const blendHand = (a: HandSpec, b: HandSpec, u: number): HandSpec => {
  const n = (x: number | undefined, y: number | undefined) => (x ?? 0) + ((y ?? 0) - (x ?? 0)) * u;
  const fingers: HandSpec["fingers"] = {};
  for (const f of ["Index", "Middle", "Ring", "Pinky"] as const) {
    const fa = a.fingers?.[f] ?? a.curl ?? 16, fb = b.fingers?.[f] ?? b.curl ?? 16;
    const A: V3 = typeof fa === "number" ? [fa * 0.8, fa * 1.1, fa * 0.75] : fa;
    const B: V3 = typeof fb === "number" ? [fb * 0.8, fb * 1.1, fb * 0.75] : fb;
    fingers[f] = mix3(A, B, u);
  }
  return {
    curl: n(a.curl, b.curl),
    fingers,
    spread: n(a.spread, b.spread),
    thumb: { curl: n(a.thumb?.curl, b.thumb?.curl), across: n(a.thumb?.across, b.thumb?.across), lift: n(a.thumb?.lift, b.thumb?.lift) },
  };
};

// ------------------------------------------------------------------ shared body layers
/** Living stance: breathing, gentle contrapposto weight shift, natural sloped shoulders. `k` scales motion. */
export function stance(r: PoseRig, t: number, k = 1, weight = 0): void {
  const br = wave(t, per(r, 4.6)) * k; // breath
  const sway = wave(t, per(r, 9.2), 0.25) * k;
  const effW = weight === 0 ? 0.34 * k + 0.1 * sway : weight;
  r.hips([0.008 * sway + effW * 0.026, -0.004 * Math.abs(effW) + 0.002 * br, 0], [0, 1.0 * sway + effW * 1.4, -1.2 * sway - effW * 2.5]);
  r.spine([0.85 * br - 0.8, -0.8 * sway - effW * 0.9, 1.1 * sway + effW * 2.8]);
  r.look([-0.55 * br + 0.4 * wave(t, per(r, 6.9), 0.1) * k, 1.4 * wave(t, per(r, 11.5)) * k, -0.7 * sway - effW * 1.3]);
  // Natural relaxed shoulder slope (-4.2 deg) eliminating squared mannequin cap look
  r.shoulder(1, -4.2 + 0.45 * (br + 1) * 0.5, 0.4);
  r.shoulder(-1, -4.0 + 0.45 * (br + 1) * 0.5, 0.4);
  // Softly unlocked knee & natural external foot turn on the lighter leg
  if (effW) {
    const s: Side = effW > 0 ? -1 : 1;
    r.leg(s, { move: [s * 0.012, 0.004 * Math.abs(effW), 0.026 * Math.abs(effW)], footRot: [0, -s * 6 * Math.abs(effW), 0] });
    r.leg(-s as Side, { footRot: [0, s * 2.5 * Math.abs(effW), 0] });
  }
}
export function relaxedArms(r: PoseRig, t: number, k = 1): void {
  const br = wave(t, per(r, 4.6)) * k;
  for (const s of [1, -1] as Side[]) {
    const a = relaxedArm(s, br);
    r.arm(s, a);
    r.fingers(s, HANDS.relaxed);
  }
}

export { SN, mix3, add3, sc3 };
