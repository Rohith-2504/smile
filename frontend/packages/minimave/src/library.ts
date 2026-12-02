/**
 * The clip library, authored on Mini Mave's own skeleton with PoseRig.
 *
 * Every clip: a defined start (the idle stance), anticipation into the action, eased motion with
 * follow-through, weight carried by the hips with the feet planted by IK, and a settle back to the
 * idle stance (once-clips end exactly on it, loops are periodic). Hands are placed against measured
 * landmarks (chin, mouth, forehead, chest, belly) so contact poses never pass through the body.
 */
import type { AnimationClip } from "three";
import { type ArmSpec, type DirRef, type HandSpec, type PoseRig, type Ref, type Side, type V3, SN, relaxedArm } from "./rig";
import { GUITAR, HANDS, LAP, SEAT, TAU, blendHand, clamp01, easeIn, easeInOut, easeOut, easeOutBack, env, key, per, relaxedArms, smooth, stance, wave, type MotionMeta } from "./motion";

type Fn = (t: number, r: PoseRig) => void;
const SIDES: Side[] = [1, -1];

// ------------------------------------------------------------------ authoring shorthands
const ARM = (s: Side) => `${SN(s)}Arm`;
/** Offset from the shoulder joint, authored for the left side (x mirrored for the right). */
const sh = (s: Side, o: V3): Ref => ({ at: ARM(s), off: [s * o[0], o[1], o[2]] });
/** Offset from a bone/landmark, x mirrored. */
const rel = (s: Side, at: string, o: V3): Ref => ({ at, off: [s * o[0], o[1], o[2]] });
/** Chest-frame direction, x mirrored. */
const cd = (s: Side, d: V3): DirRef => ({ in: "Spine2", dir: [s * d[0], d[1], d[2]] });
interface AO {
  elbow?: V3;
  f?: V3;
  p?: V3;
  contact?: boolean;
  shoulder?: number;
  at?: string;
}
/** Arm spec: wrist offset (from the shoulder, or from `o.at`), elbow pole (from the shoulder), hand directions (chest frame). */
function A(s: Side, w: V3, o: AO = {}): ArmSpec {
  return {
    wrist: o.at ? rel(s, o.at, w) : sh(s, w),
    elbow: o.elbow ? sh(s, o.elbow) : undefined,
    fingers: o.f ? cd(s, o.f) : undefined,
    palm: o.p ? cd(s, o.p) : undefined,
    contact: o.contact,
    shoulder: o.shoulder,
  };
}
let curRig: PoseRig | null = null;
const idleArm = (s: Side, t: number) => relaxedArm(s, wave(t, curRig ? per(curRig, 4.6) : 4.6));
/** Ease an arm from the idle arm into `to` by u (0..1). */
function reach(r: PoseRig, s: Side, t: number, to: ArmSpec, u: number, from?: ArmSpec): void {
  r.arm(s, { ...(from ?? idleArm(s, t)), blend: { to, u: clamp01(u) } });
}
const hand = (r: PoseRig, s: Side, h: HandSpec) => r.fingers(s, h);
const handMix = (r: PoseRig, s: Side, a: HandSpec, b: HandSpec, u: number) => r.fingers(s, blendHand(a, b, clamp01(u)));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** Beat clock: phase within the beat (0..1) and beat index. */
const beatOf = (t: number, bpm: number) => {
  const b = (t * bpm) / 60;
  return { b, i: Math.floor(b), f: b - Math.floor(b) };
};
/** Smooth "down on the beat" bounce 0..1 (1 at the downbeat). */
const bounce = (f: number) => 0.5 + 0.5 * Math.cos(TAU * f);
const hipsTo = (r: PoseRig, pos: V3, rot?: V3) => r.hips(pos, rot);
/** Continuous "hit" clock: moves land fast (first `snap` of each beat) then hold — never a jump between keys. */
const hit = (b: number, snap = 0.25) => Math.floor(b) + easeOut(clamp01((b % 1) / snap));
/** Alternating 0/1 per beat with a snappy, continuous transition. */
const alt = (b: number, snap = 0.3) => 0.5 - 0.5 * Math.cos(Math.PI * hit(b, snap));
/** Segment weight: ramps in over the first and out over the last `edge` fraction (hand-off through neutral). */
const segW = (u: number, edge = 0.24) => env(u, 0, edge, 1 - edge, 1);
/** Neutral dance arm (bent, at the side) used between segments. */
const danceRest = (s: Side): ArmSpec => A(s, [0.1, -0.33, 0.12], { elbow: [0.25, -0.3, -0.3], f: [0.1, -0.4, 1], p: [-1, 0, 0] });

// ------------------------------------------------------------------ seated helpers
/** Hips offset that puts the pelvis on the armchair cushion. */
const seatOff = (r: PoseRig): V3 => {
  const h = r.rest["Hips"].wp;
  return [0, SEAT.hipsY - h.y, SEAT.hipsZ - h.z];
};
/** Seated base: pelvis on the cushion, feet flat a little apart, torso lean (deg, + forward). */
function seated(r: PoseRig, t: number, lean = 0, k = 1): void {
  const br = wave(t, per(r, 4.8)) * k;
  const o = seatOff(r);
  r.hips([o[0], o[1] + 0.002 * br, o[2]], [-4, 0, 0]);
  r.spine([lean + 0.8 * br + 4, 0.8 * wave(t, per(r, 10)) * k, 0]);
  r.look([-0.5 * br, 1.2 * wave(t, per(r, 12)) * k, 0]);
  for (const s of SIDES) r.leg(s, { move: [s * 0.035, 0, -0.012] });
}
/** Hands resting on the armrests (palms down, fingers forward over the front of the rests). */
const armrest = (s: Side): ArmSpec => ({
  wrist: [s * 0.29, 0.62, SEAT.chairZ + 0.06],
  elbow: sh(s, [0.15, -0.3, -0.35]),
  fingers: cd(s, [0.05, -0.25, 1]),
  palm: cd(s, [0.15, -1, 0]),
  shoulder: 0,
});
/** Hands resting on the thighs. */
const onThigh = (s: Side): ArmSpec => ({
  wrist: rel(s, "Hips", [0.12, 0.09, 0.2]),
  elbow: sh(s, [0.2, -0.3, -0.3]),
  fingers: cd(s, [-0.15, -0.3, 1]),
  palm: cd(s, [0, -1, 0]),
  contact: true,
  shoulder: 0,
});

// ------------------------------------------------------------------ walking / running (in place, treadmill feet)
function gait(r: PoseRig, t: number, period: number, o: { stride: number; lift: number; bob: number; lean: number; arm: number; run?: boolean }): void {
  const ph = (t / period) % 1;
  // feet: stance (planted, sliding back under him) then swing (lifted, forward)
  const duty = o.run ? 0.42 : 0.6;
  let lowest = 0;
  for (const s of SIDES) {
    const p = (ph + (s === 1 ? 0 : 0.5)) % 1;
    let z: number, y: number, pitch: number, toe = 0;
    if (p < duty) {
      const u = p / duty;
      z = o.stride * (0.5 - u);
      y = 0;
      pitch = u < 0.15 ? lerp(-14, 0, u / 0.15) : u > 0.75 ? lerp(0, 18, (u - 0.75) / 0.25) : 0;
      if (u > 0.75) toe = lerp(0, 22, (u - 0.75) / 0.25);
      if (u > 0.75) y = 0.02 * ((u - 0.75) / 0.25);
    } else {
      const u = (p - duty) / (1 - duty);
      z = o.stride * (-0.5 + easeInOut(u));
      y = o.lift * Math.sin(Math.PI * u) + 0.02 * (1 - u);
      pitch = lerp(18, -14, smooth(u));
    }
    lowest = Math.min(lowest, y);
    r.leg(s, { move: [s * 0.01, y, z], footRot: [pitch, 0, 0], toe });
  }
  // hips: two bobs per cycle (low at foot contact), sway over the stance foot, pelvis yaw with the swing leg
  const two = Math.cos(TAU * 2 * ph);
  const flight = o.run ? 0.03 * Math.max(0, -two) : 0;
  // walking: the hips dip only as much as the stride geometry needs at double support (legs nearly straight
  // at mid-stance); running: a lower, springier carriage with a flight phase
  r.hips([0.015 * Math.sin(TAU * ph), -o.bob * (0.5 + 0.5 * two) - (o.run ? 0.05 : 0.004) + flight, 0], [o.lean * 0.5, 5 * Math.sin(TAU * ph), -2.5 * Math.sin(TAU * ph)]);
  r.spine([o.lean, -7 * Math.sin(TAU * ph), 1.5 * Math.sin(TAU * ph)]);
  r.look([-o.lean * 0.6 + 1.5 * two, 2 * Math.sin(TAU * ph), 0]);
  // arms swing opposite to the legs
  for (const s of SIDES) {
    const sw = Math.sin(TAU * (ph + (s === 1 ? 0.5 : 0)));
    if (o.run) r.arm(s, A(s, [0.02, -0.28 + 0.05 * sw, 0.1 + o.arm * sw], { elbow: [0.1, -0.2, -0.4], f: [-0.4, 0.3, 1], p: [-1, 0, 0] }));
    else r.arm(s, A(s, [0.065, -0.445 + 0.02 * Math.abs(sw), 0.09 + o.arm * sw], { elbow: [0.15, -0.3, -0.35], f: [0.05, -1, 0.1 + 0.25 * sw], p: [-1, 0, -0.1], shoulder: 0 }));
    hand(r, s, o.run ? HANDS.grip : HANDS.relaxed);
  }
}

// ------------------------------------------------------------------ dance building blocks
/** Knee bounce + optional side weight shift; feet stay planted unless stepping. */
function groove(r: PoseRig, depth: number, side = 0, rot: V3 = [0, 0, 0]): void {
  r.hips([side, -depth, 0], rot);
}

// ------------------------------------------------------------------ the library
export function buildLibrary(): [MotionMeta, Fn][] {
  const L: [MotionMeta, Fn][] = [];
  const add = (id: string, label: string, group: MotionMeta["group"], loop: boolean, duration: number, fn: Fn, props?: string[]) =>
    L.push([{ id, label, group, loop, duration, props }, fn]);

  // ===================================================================== idle + idle variations
  add("idle_breath", "Idle (breathing)", "core", true, 9.2, (t, r) => {
    stance(r, t, 1);
    relaxedArms(r, t);
  });
  add("idle_weight_shift", "Idle: shift weight", "core", false, 6, (t, r) => {
    const w = env(t, 0.4, 1.8, 4.2, 5.6);
    stance(r, t, 1, 0.9 * w);
    relaxedArms(r, t);
  });
  add("idle_adjust", "Idle: adjust cuff", "core", false, 4.4, (t, r) => {
    stance(r, t, 1, 0.3 * env(t, 0.2, 1, 3.4, 4.2));
    const u = env(t, 0.3, 1.2, 3.0, 4.0);
    // right hand tugs the left cuff while the left forearm lifts a little
    reach(r, 1, t, A(1, [0.02, -0.33, 0.24], { f: [-0.6, -0.15, 0.8], p: [0, -0.2, -1] }), u);
    const cuff: Ref = { at: "LeftHand", off: [-0.045, 0.055, 0.0] };
    const tug = 0.008 * Math.sin(TAU * 2.2 * t) * env(t, 1.3, 1.6, 2.6, 2.9);
    reach(r, -1, t, { wrist: cuff, elbow: sh(-1, [0.15, -0.3, -0.25]), fingers: cd(-1, [-1, 0.1, 0.4]), palm: cd(-1, [0, 0.3, -1]), contact: true }, u);
    r.after(() => undefined);
    r.look([10 * u, 8 * u + tug * 100, 0]);
    hand(r, 1, HANDS.relaxed);
    handMix(r, -1, HANDS.relaxed, { curl: 45, thumb: { curl: 30 } }, u);
  });
  add("look_around", "Looking around", "gesture", false, 5, (t, r) => {
    stance(r, t, 1);
    relaxedArms(r, t);
    const yaw = key(t, [[0, 0], [0.4, 0], [1.2, 34, easeInOut], [2.0, 34], [2.9, -30, easeInOut], [3.7, -30], [4.6, 0, easeInOut]]);
    r.look([-3 * Math.abs(yaw) / 34, yaw * 0.75, 0]);
    r.spine([0, yaw * 0.25, 0]);
  });
  add("look_visitor", "Look toward the visitor", "gesture", false, 2.4, (t, r) => {
    const u = env(t, 0.2, 0.8, 1.6, 2.3);
    stance(r, t, 1);
    relaxedArms(r, t);
    r.look([-3 * u, 0, -7 * u]);
    r.spine([2 * u, 0, 0]);
  });

  // ===================================================================== greetings & gestures
  const waveArm = (s: Side, ph: number, amp: number): ArmSpec =>
    A(s, [0.2 + 0.075 * amp * Math.sin(ph), 0.2 - 0.012 * amp * (1 - Math.cos(2 * ph)), 0.1], { elbow: [0.45, -0.12, -0.05], f: [0.1 + 0.32 * amp * Math.sin(ph), 1, 0.08], p: [0, 0, 1] });
  add("greet_wave", "Waving hello", "gesture", false, 2.8, (t, r) => {
    const s: Side = -1;
    const up = key(t, [[0, 0], [0.18, -0.08, easeOut], [0.72, 1, easeOutBack], [2.15, 1], [2.75, 0, easeInOut]]);
    const amp = env(t, 0.6, 0.8, 1.9, 2.2);
    stance(r, t, 1, 0.35 * clamp01(up));
    reach(r, s, t, waveArm(s, TAU * (t - 0.6) / 0.46, amp), Math.max(0, up));
    hand(r, s, blendHand(HANDS.relaxed, HANDS.wave, clamp01(up)));
    r.arm(1, idleArm(1, t));
    hand(r, 1, HANDS.relaxed);
    r.look([-2 * clamp01(up), -4 * clamp01(up), -6 * clamp01(up)]);
  });
  add("goodbye_wave", "Waving goodbye", "gesture", false, 3.4, (t, r) => {
    const s: Side = -1;
    const up = key(t, [[0, 0], [0.25, -0.06, easeOut], [0.8, 1, easeOutBack], [2.6, 1], [3.3, 0, easeInOut]]);
    const amp = env(t, 0.75, 0.95, 2.3, 2.6);
    stance(r, t, 1, -0.3 * clamp01(up));
    // slower, bigger goodbye wave with a small nod at the end
    reach(r, s, t, waveArm(s, TAU * (t - 0.8) / 0.62, amp * 1.25), Math.max(0, up));
    hand(r, s, blendHand(HANDS.relaxed, HANDS.wave, clamp01(up)));
    r.arm(1, idleArm(1, t));
    hand(r, 1, HANDS.relaxed);
    const nod = 6 * env(t, 2.4, 2.7, 2.8, 3.2);
    r.look([nod - 2 * clamp01(up), -5 * clamp01(up), -5 * clamp01(up)]);
  });
  add("thumbs_up", "Thumbs up", "gesture", false, 2.2, (t, r) => {
    const s: Side = -1;
    const u = key(t, [[0, 0], [0.15, -0.1, easeOut], [0.68, 1, easeOutBack], [1.65, 1], [2.15, 0, easeInOut]]);
    const pump = 0.02 * Math.max(0, Math.sin(TAU * (t - 0.6) / 0.35)) * env(t, 0.6, 0.7, 1.0, 1.1);
    stance(r, t, 1);
    reach(r, s, t, A(s, [-0.03, -0.17 + pump, 0.34], { elbow: [0.25, -0.35, -0.1], f: [-0.35, 0, 1], p: [-1, 0, 0.1] }), Math.max(0, u));
    handMix(r, s, HANDS.relaxed, HANDS.thumbsUp, Math.min(1, Math.max(0, u) * 1.6));
    r.arm(1, idleArm(1, t));
    hand(r, 1, HANDS.relaxed);
    r.spine([3 * clamp01(u), -6 * clamp01(u), 0]);
    r.look([4 * pump * 50, 0, -5 * clamp01(u)]);
  });
  add("point_user", "Pointing at you", "gesture", false, 2.2, (t, r) => {
    const s: Side = -1;
    const u = key(t, [[0, 0], [0.2, -0.08, easeOut], [0.72, 1, easeOutBack], [1.6, 1], [2.15, 0, easeInOut]]);
    stance(r, t, 1, 0.3 * clamp01(u));
    reach(r, s, t, A(s, [-0.02, -0.08, 0.43], { elbow: [0.32, -0.3, -0.05], f: [-0.15, 0.03, 1], p: [-1, -0.4, 0] }), Math.max(0, u));
    handMix(r, s, HANDS.relaxed, HANDS.point, Math.min(1, Math.max(0, u) * 1.5));
    r.arm(1, idleArm(1, t));
    hand(r, 1, HANDS.relaxed);
    r.spine([4 * clamp01(u), -5 * clamp01(u), 0]);
    r.look([-2 * clamp01(u), 0, -6 * clamp01(u)]);
  });
  add("point_side", "Pointing to the side", "gesture", false, 2.2, (t, r) => {
    const s: Side = -1;
    const u = key(t, [[0, 0], [0.2, -0.08, easeOut], [0.72, 1, easeOutBack], [1.6, 1], [2.15, 0, easeInOut]]);
    stance(r, t, 1);
    reach(r, s, t, A(s, [0.44, -0.04, 0.12], { elbow: [0.3, -0.35, -0.2], f: [1, 0.05, 0.2], p: [0, -0.4, 1] }), Math.max(0, u));
    handMix(r, s, HANDS.relaxed, HANDS.point, Math.min(1, Math.max(0, u) * 1.5));
    r.arm(1, idleArm(1, t));
    hand(r, 1, HANDS.relaxed);
    r.look([0, -22 * clamp01(u), 0]);
    r.spine([0, -6 * clamp01(u), 0]);
  });
  add("open_palm", "Open palms", "gesture", false, 2.4, (t, r) => {
    const u = key(t, [[0, 0], [0.2, -0.05, easeOut], [0.8, 1, easeOutBack], [1.8, 1], [2.35, 0, easeInOut]]);
    stance(r, t, 1);
    for (const s of SIDES) {
      reach(r, s, t, A(s, [0.08, -0.27, 0.33], { elbow: [0.25, -0.35, -0.15], f: [0.3, 0.05, 1], p: [0.15, 1, 0.1] }), Math.max(0, u));
      handMix(r, s, HANDS.relaxed, HANDS.open, clamp01(u));
    }
    r.spine([3 * clamp01(u), 0, 0]);
    r.look([-3 * clamp01(u), 0, -4 * clamp01(u)]);
  });
  add("shrug_playful", "Shrug", "gesture", false, 2, (t, r) => {
    const u = key(t, [[0, 0], [0.15, -0.05, easeOut], [0.7, 1, easeOutBack], [1.35, 1], [1.95, 0, easeInOut]]);
    const k = clamp01(u);
    stance(r, t, 1);
    for (const s of SIDES) {
      reach(r, s, t, A(s, [0.2, -0.33, 0.22], { elbow: [0.1, -0.32, -0.25], f: [0.6, 0.1, 1], p: [0.1, 1, 0], shoulder: 0 }), Math.max(0, u));
      r.shoulder(s, 12 * k);
      handMix(r, s, HANDS.relaxed, HANDS.open, k);
    }
    r.look([-4 * k, 0, 11 * k]);
    r.spine([-2 * k, 0, 2 * k]);
  });
  add("clap", "Clapping", "gesture", false, 2.6, (t, r) => {
    const u = env(t, 0.05, 0.45, 2.1, 2.55);
    // five claps, slightly accelerating; hands meet in front of the chest
    const ph = t < 0.45 ? 0 : (t - 0.45) / 0.33;
    const open = u >= 1 ? 0.5 - 0.5 * Math.cos(TAU * ph) : 1;
    stance(r, t, 1);
    for (const s of SIDES) {
      const gap = 0.012 + 0.11 * open;
      reach(r, s, t, A(s, [-gap, -0.02, 0.25], { at: "lm:chest", elbow: [0.3, -0.35, -0.15], f: [-0.3, 0.55, 1], p: [-1, 0, 0] }), u);
      handMix(r, s, HANDS.relaxed, HANDS.flat, u);
    }
    r.look([2 * Math.sin(TAU * ph) * u, 0, 0]);
  });
  add("heart_hands", "Heart hands", "gesture", false, 3, (t, r) => {
    const u = key(t, [[0, 0], [0.85, 1, easeOutBack], [2.3, 1], [2.95, 0, easeInOut]]);
    const k = clamp01(u);
    stance(r, t, 1);
    for (const s of SIDES) {
      reach(r, s, t, A(s, [0.05, 0.11, 0.25], { at: "lm:chest", elbow: [0.35, -0.3, -0.05], f: [-0.62, 0.72, 0.15], p: [0, 0.1, -1] }), Math.max(0, u));
      handMix(r, s, HANDS.relaxed, HANDS.heart, k);
    }
    r.look([-2 * k, 0, -9 * k * (0.7 + 0.3 * Math.sin(TAU * t / 1.6))]);
  });
  add("peace_sign", "Peace sign", "gesture", false, 2.4, (t, r) => {
    const s: Side = -1;
    const u = key(t, [[0, 0], [0.2, -0.06, easeOut], [0.78, 1, easeOutBack], [1.8, 1], [2.35, 0, easeInOut]]);
    const k = clamp01(u);
    stance(r, t, 1, 0.4 * k);
    reach(r, s, t, A(s, [0.17, -0.02, 0.07], { at: "lm:chin", elbow: [0.35, -0.35, 0.0], f: [0.15, 1, 0.12], p: [0, 0, 1] }), Math.max(0, u));
    handMix(r, s, HANDS.relaxed, HANDS.peace, Math.min(1, k * 1.5));
    r.arm(1, idleArm(1, t));
    hand(r, 1, HANDS.relaxed);
    r.look([-2 * k, -3 * k, -9 * k]);
  });
  add("hand_on_chest", "Hand on heart", "gesture", false, 2.8, (t, r) => {
    const u = key(t, [[0, 0], [0.75, 1, easeInOut], [2.1, 1], [2.75, 0, easeInOut]]);
    const k = clamp01(u);
    stance(r, t, 1);
    // right palm flat over the heart (left chest)
    reach(r, -1, t, { wrist: { at: "lm:heartL", off: [-0.055, -0.065, 0.032] }, elbow: sh(-1, [0.2, -0.32, 0.05]), fingers: cd(1, [0.55, 0.8, 0.05]), palm: cd(1, [0, 0, -1]), contact: true }, k);
    handMix(r, -1, HANDS.relaxed, HANDS.flat, k);
    r.arm(1, idleArm(1, t));
    hand(r, 1, HANDS.relaxed);
    r.look([7 * k, 0, -5 * k]);
    r.spine([5 * k, 0, 0]);
  });
  add("greet_namaste", "Namaste", "gesture", false, 2.8, (t, r) => {
    const u = key(t, [[0, 0], [0.6, 1, easeInOut], [2.1, 1], [2.75, 0, easeInOut]]);
    const bow = env(t, 0.9, 1.3, 1.6, 2.1);
    const k = clamp01(u);
    stance(r, t, 1);
    for (const s of SIDES) {
      reach(r, s, t, A(s, [0.018, -0.07, 0.17], { at: "lm:chest", elbow: [0.32, -0.3, -0.1], f: [-0.12, 1, 0.25], p: [-1, 0, 0], contact: true }), k);
      handMix(r, s, HANDS.relaxed, HANDS.flat, k);
    }
    r.spine([12 * bow, 0, 0]);
    r.look([10 * bow, 0, 0]);
  });
  add("arms_crossed", "Arms crossed", "gesture", true, 4, (t, r) => {
    stance(r, t, 1, 0.5);
    r.arm(1, { wrist: { at: "lm:chest", off: [-0.15, -0.13, 0.1] }, elbow: sh(1, [0.12, -0.3, 0.15]), fingers: cd(1, [-1, 0.15, -0.2]), palm: cd(1, [0, 0, -1]), contact: true, shoulder: 0 });
    r.arm(-1, { wrist: { at: "lm:chest", off: [0.14, -0.1, 0.06] }, elbow: sh(-1, [0.12, -0.32, 0.12]), fingers: cd(-1, [-1, 0.2, -0.3]), palm: cd(-1, [0, 0, -1]), contact: true, shoulder: 0 });
    hand(r, 1, { curl: 30, thumb: { curl: 20 } });
    hand(r, -1, { curl: 45, thumb: { curl: 30 } });
    r.look([-2, 4 * wave(t, 4), -3]);
  });
  add("hands_pockets", "Thumbs in pockets", "gesture", true, 4, (t, r) => {
    stance(r, t, 1, 0.4);
    for (const s of SIDES) {
      r.arm(s, { wrist: rel(s, "Hips", [0.135, -0.075, 0.085]), elbow: sh(s, [0.25, -0.3, -0.25]), fingers: cd(s, [-0.15, -1, 0.35]), palm: cd(s, [-0.4, 0, -1]), contact: true, shoulder: 0 });
      hand(r, s, { curl: 38, thumb: { curl: -5, lift: 10 } });
    }
  });
  add("lean", "Casual lean (hand on hip)", "gesture", true, 4, (t, r) => {
    stance(r, t, 0.8, 1);
    r.hips([0.035, -0.006, 0], [0, 0, -4]);
    r.arm(-1, { wrist: rel(-1, "Hips", [0.185, 0.04, 0.02]), elbow: sh(-1, [0.4, -0.2, -0.1]), fingers: cd(-1, [-0.2, -0.5, 1]), palm: cd(-1, [-1, 0, 0]), contact: true });
    hand(r, -1, { curl: 25, thumb: { curl: 0, lift: 10 } });
    r.arm(1, idleArm(1, t));
    hand(r, 1, HANDS.relaxed);
    r.look([-2, -4, -4]);
  });
  add("think_glance", "Thinking (glance up)", "gesture", true, 4, (t, r) => {
    stance(r, t, 0.7);
    relaxedArms(r, t);
    const g = env(t % 4, 0.3, 0.9, 2.6, 3.4);
    r.look([-9 * g, 12 * g, 4 * g]);
  });
  add("hand_chin", "Thinking (hand on chin)", "gesture", true, 4, (t, r) => {
    stance(r, t, 0.7, 0.3);
    // knuckles under the chin, the other forearm across the belly supporting the elbow
    r.arm(-1, { wrist: { at: "lm:underChin", off: [-0.012, -0.075, 0.03] }, elbow: sh(-1, [0.02, -0.35, 0.2]), fingers: cd(1, [0.1, 0.92, 0.35]), palm: cd(1, [0.9, 0.1, -0.4]), contact: true });
    r.fingers(-1, { curl: 62, fingers: { Index: [70, 80, 45] }, thumb: { curl: 20, across: 12 } });
    r.arm(1, { wrist: { at: "lm:belly", off: [-0.07, 0.07, 0.075] }, elbow: sh(1, [0.15, -0.3, -0.1]), fingers: cd(1, [-1, 0.15, 0.1]), palm: cd(1, [0, 0.7, -0.6]), contact: true, shoulder: 0 });
    hand(r, 1, { curl: 30, thumb: { curl: 15 } });
    r.look([-6 + 1.5 * wave(t, 4), 9 + 3 * wave(t, 4, 0.2), 6]);
  });
  add("scratch_head", "Scratching head", "gesture", false, 2.8, (t, r) => {
    const u = key(t, [[0, 0], [0.55, 1, easeInOut], [2.15, 1], [2.75, 0, easeInOut]]);
    const k = clamp01(u);
    stance(r, t, 1, -0.3 * k);
    const sc = Math.sin(TAU * 4.5 * t) * env(t, 0.6, 0.75, 1.9, 2.1);
    reach(r, -1, t, { wrist: { at: "lm:earR", off: [-0.05, 0.075 + 0.006 * sc, -0.03] }, elbow: sh(-1, [0.4, 0.05, 0.05]), fingers: cd(-1, [-0.25, 1, -0.35]), palm: cd(-1, [-1, 0, 0]), contact: true }, k);
    handMix(r, -1, HANDS.relaxed, { curl: 35 + 18 * sc, spread: 6, thumb: { curl: 10, lift: 5 } }, k);
    r.arm(1, idleArm(1, t));
    hand(r, 1, HANDS.relaxed);
    r.look([-4 * k, -6 * k, 9 * k]);
  });
  add("facepalm", "Facepalm", "gesture", false, 3.2, (t, r) => {
    const u = key(t, [[0, 0], [0.55, 1, easeIn], [2.4, 1], [3.15, 0, easeInOut]]);
    const k = clamp01(u);
    const shake = 5 * Math.sin(TAU * 1.6 * t) * env(t, 0.9, 1.2, 2.0, 2.3);
    stance(r, t, 1);
    reach(r, -1, t, { wrist: { at: "lm:forehead", off: [0.0, -0.085, 0.032] }, elbow: sh(-1, [0.1, -0.3, 0.3]), fingers: { in: "Head", dir: [0.08, 1, 0.1] }, palm: { in: "Head", dir: [0, 0, -1] }, contact: true }, k);
    handMix(r, -1, HANDS.relaxed, HANDS.flat, k);
    r.arm(1, idleArm(1, t));
    hand(r, 1, HANDS.relaxed);
    r.look([13 * k, shake, 0]);
    r.spine([6 * k, 0, 0]);
  });
  add("laugh_soft", "Laughing", "gesture", false, 2.6, (t, r) => {
    const k = env(t, 0.05, 0.35, 1.9, 2.55);
    const pulse = Math.max(0, Math.sin(TAU * 4.2 * t)) * env(t, 0.25, 0.4, 1.6, 2.0);
    stance(r, t, 1);
    r.spine([-5 * k + 4 * pulse, 0, 2 * k]);
    r.look([-8 * k + 3 * pulse, 0, 5 * k]);
    for (const s of SIDES) r.shoulder(s, 3 * pulse);
    // left hand to the belly, right hand loose and lifted a little
    reach(r, 1, t, { wrist: { at: "lm:belly", off: [0.03, 0.0, 0.055] }, elbow: sh(1, [0.25, -0.3, -0.2]), fingers: cd(1, [-0.9, -0.2, 0.2]), palm: cd(1, [0, 0, -1]), contact: true }, k);
    hand(r, 1, HANDS.relaxed);
    reach(r, -1, t, A(-1, [0.1, -0.36, 0.17], { f: [0.1, -0.6, 1], p: [-1, 0.3, 0] }), k * 0.8);
    hand(r, -1, HANDS.relaxed);
  });
  add("head_shake", "Shaking head", "gesture", false, 2, (t, r) => {
    const k = env(t, 0.1, 0.3, 1.4, 1.9);
    stance(r, t, 1);
    relaxedArms(r, t);
    r.look([2 * k, 16 * Math.sin(TAU * 1.6 * t) * k, 0]);
  });
  add("listen_nod", "Listening", "gesture", true, 3, (t, r) => {
    stance(r, t, 0.7);
    r.spine([4, 0, 0]);
    const nod = Math.max(0, Math.sin(TAU * t / 1.5)) ** 2;
    r.look([3 + 7 * nod, 0, -6]);
    // hands loosely clasped in front of the hips
    for (const s of SIDES) {
      r.arm(s, { wrist: rel(s, "Hips", [0.04, -0.03, 0.17]), elbow: sh(s, [0.25, -0.35, -0.25]), fingers: cd(s, [-0.65, -0.75, 0.2]), palm: cd(s, [-0.6, 0.3, -0.7]), contact: true, shoulder: 0 });
      hand(r, s, { curl: 40, thumb: { curl: 15 } });
    }
  });
  add("celebrate", "Celebrating", "gesture", false, 2.8, (t, r) => {
    const up = key(t, [[0, 0], [0.25, -0.15, easeOut], [0.75, 1, easeOutBack], [2.1, 1], [2.75, 0, easeInOut]]);
    const k = clamp01(up);
    // little hop: crouch, lift off, land soft
    const hop = key(t, [[0, 0], [0.25, -0.06, easeOut], [0.45, 0.05, easeOut], [0.65, 0, easeIn], [0.8, -0.04, easeOut], [1.1, 0]]);
    r.hips([0, hop, 0], [0, 0, 0]);
    const air = Math.max(0, hop);
    for (const s of SIDES) r.leg(s, { move: [0, air, 0], footRot: [air * 200, 0, 0] });
    r.spine([-4 * k, 0, 0]);
    const pump = 0.04 * Math.sin(TAU * 2.4 * t) * env(t, 1.0, 1.2, 1.9, 2.1);
    for (const s of SIDES) {
      reach(r, s, t, A(s, [0.12, 0.42 + (s === 1 ? pump : -pump), 0.08], { elbow: [0.4, 0.1, -0.1], f: [0.05, 1, 0.1], p: [-0.6, 0, 1] }), Math.max(0, up));
      handMix(r, s, HANDS.relaxed, HANDS.fist, k);
    }
    r.look([-10 * k, 0, 0]);
  });
  add("happy_bounce", "Happy bounce", "gesture", false, 2, (t, r) => {
    const k = env(t, 0.05, 0.3, 1.5, 1.95);
    const b = Math.abs(Math.sin(TAU * 1.25 * t));
    r.hips([0, -0.035 * b * k, 0], [0, 0, 3 * Math.sin(TAU * 0.625 * t) * k]);
    r.spine([2 * k, 0, -3 * Math.sin(TAU * 0.625 * t) * k]);
    r.look([-2 * k, 0, 5 * Math.sin(TAU * 0.625 * t) * k]);
    for (const s of SIDES) {
      reach(r, s, t, A(s, [0.12, -0.3 + 0.03 * b, 0.12], { elbow: [0.25, -0.3, -0.3], f: [0.2, -0.3, 1], p: [-1, 0, 0] }), k);
      handMix(r, s, HANDS.relaxed, { curl: 55, thumb: { curl: 30 } }, k);
    }
  });
  add("stretch", "Stretching", "gesture", false, 4, (t, r) => {
    const up = key(t, [[0, 0], [0.9, 1, easeInOut], [2.9, 1], [3.9, 0, easeInOut]]);
    const k = clamp01(up);
    const side = 9 * Math.sin(TAU * (t - 1.0) / 1.9) * env(t, 1.0, 1.4, 2.5, 2.9);
    stance(r, t, 0.5);
    r.spine([-4 * k, 0, side]);
    r.look([-6 * k, 0, side * 0.5]);
    for (const s of SIDES) {
      reach(r, s, t, { wrist: rel(s, "lm:crown", [0.025, 0.2, 0.02]), elbow: sh(s, [0.35, 0.25, -0.05]), fingers: cd(s, [-1, 0.2, 0]), palm: cd(s, [0, 1, 0]), contact: true }, k);
      handMix(r, s, HANDS.relaxed, { curl: 50, spread: 0, thumb: { curl: 20 } }, k);
      r.leg(s, { footRot: [8 * k, 0, 0], toe: 10 * k, move: [0, 0.015 * k, 0] });
    }
    r.hips([0, 0.012 * k, 0]);
  });
  add("goodnight_yawn", "Yawning", "gesture", false, 3.8, (t, r) => {
    const u = key(t, [[0, 0], [0.7, 1, easeInOut], [2.4, 1], [3.6, 0, easeInOut]]);
    const k = clamp01(u);
    stance(r, t, 0.6);
    reach(r, -1, t, { wrist: { at: "lm:mouth", off: [-0.015, -0.085, 0.07] }, elbow: sh(-1, [0.15, -0.3, 0.25]), fingers: { in: "Head", dir: [0.05, 1, 0.15] }, palm: { in: "Head", dir: [0, 0, -1] }, contact: true }, k);
    handMix(r, -1, HANDS.relaxed, HANDS.flat, k);
    reach(r, 1, t, A(1, [0.22, -0.42, 0.02], { f: [0.4, -1, 0], p: [-0.5, 0, 1] }), k * env(t, 0.5, 1.0, 2.0, 2.6));
    hand(r, 1, HANDS.open);
    r.look([-12 * k, 0, 4 * k]);
    r.spine([-4 * k, 0, 0]);
  });
  add("talk_gesture", "Talking gestures", "gesture", true, 6, (t, r) => {
    stance(r, t, 0.8);
    // phrase-timed beats: hands rise, open, settle — alternating which hand leads
    const ph = (t % 3) / 3;
    const lead: Side = t < 3 ? -1 : 1;
    const g = env(ph, 0.05, 0.25, 0.65, 0.95);
    for (const s of SIDES) {
      const amt = s === lead ? g : g * 0.45;
      const beat = 0.02 * Math.sin(TAU * t * 1.4) * amt;
      reach(r, s, t, A(s, [0.05, -0.32 + beat, 0.24], { elbow: [0.2, -0.35, -0.2], f: [0.25, 0.1, 1], p: [-0.5, 0.85, 0] }), amt);
      handMix(r, s, HANDS.relaxed, HANDS.open, amt);
    }
    r.look([2 * wave(t, 1.5), 5 * wave(t, 6), -3 * wave(t, 6, 0.25)]);
  });
  add("turn", "Turning around", "core", false, 3.2, (t, r) => {
    // pivot 150° to the left and back in small steps; feet step in place as the body turns
    const yaw = key(t, [[0, 0], [1.3, 150, easeInOut], [1.7, 150], [3.0, 0, easeInOut]]);
    const steps = 6;
    r.hips([0, -0.015 * Math.abs(Math.sin(Math.PI * yaw / 50)), 0], [0, yaw, 0]);
    const stepDeg = 150 / steps;
    for (const s of SIDES) {
      // each foot lifts and pivots in its own half-step, then plants (continuous)
      const c = yaw / stepDeg + (s === 1 ? 0.5 : 0);
      const frac = c - Math.floor(c);
      const q = (Math.floor(c) + smooth(frac)) * stepDeg - (s === 1 ? 0.5 * stepDeg : 0);
      const a = (q * Math.PI) / 180;
      const f = r.rest[`${SN(s)}Foot`].wp;
      const x = f.x * Math.cos(a) + f.z * Math.sin(a), z = -f.x * Math.sin(a) + f.z * Math.cos(a);
      const moving = Math.abs(yaw - 75) < 74.9 ? 1 : 0;
      const lift = 0.035 * Math.sin(Math.PI * frac) * moving;
      r.leg(s, { foot: [x, f.y + lift, z], footRot: [0, q, 0], knee: { at: "Hips", off: [s * 0.1, -0.45, 0.5] } });
    }
    relaxedArms(r, t);
  });

  // ===================================================================== locomotion (in place)
  add("walk", "Walking", "core", true, 1.1, (t, r) => gait(r, t, 1.1, { stride: 0.3, lift: 0.07, bob: 0.014, lean: 2, arm: 0.1 }));
  add("run", "Running", "core", true, 0.72, (t, r) => gait(r, t, 0.72, { stride: 0.46, lift: 0.16, bob: 0.03, lean: 10, arm: 0.16, run: true }));

  // ===================================================================== sitting (owner's armchair)
  const seatedRest = (r: PoseRig, t: number) => {
    seated(r, t, -2);
    for (const s of SIDES) {
      r.arm(s, armrest(s));
      hand(r, s, { curl: 22, spread: 3, thumb: { curl: 10 } });
    }
  };
  add("sit_down", "Sitting down", "core", false, 2.4, (t, r) => {
    const glance = env(t, 0.05, 0.4, 0.6, 0.9);
    const u = key(t, [[0, 0], [0.5, 0], [1.7, 1, easeInOut], [2.4, 1]]);
    const back = smooth(clamp01(u * 1.25)), down = easeInOut(clamp01((u - 0.1) / 0.9));
    const o = seatOff(r);
    const lean = 32 * Math.sin(Math.PI * clamp01(u * 1.05)) - 2 * u;
    r.hips([0, o[1] * down, o[2] * back], [-4 * u, 0, 0]);
    r.spine([lean + 4 * u, 0, 0]);
    r.look([-lean * 0.5, -20 * glance, 0]);
    for (const s of SIDES) {
      r.leg(s, { move: [s * 0.035 * u, 0, -0.012 * u] });
      r.arm(s, { ...idleArm(s, t), blend: { to: armrest(s), u: smooth(clamp01((u - 0.2) / 0.7)) } });
      hand(r, s, blendHand(HANDS.relaxed, { curl: 22, spread: 3, thumb: { curl: 10 } }, u));
    }
    if (t > 1.7) seatedRest(r, t);
  }, ["prop_seat"]);
  add("sit", "Sitting (armchair)", "core", true, 9.6, (t, r) => seatedRest(r, t), ["prop_seat"]);
  add("stand_up", "Standing up", "core", false, 2.2, (t, r) => {
    const u = key(t, [[0, 1], [0.3, 1], [1.6, 0, easeInOut], [2.2, 0]]);
    const back = smooth(clamp01(u * 1.25)), down = easeInOut(clamp01((u - 0.1) / 0.9));
    const o = seatOff(r);
    const lean = 34 * Math.sin(Math.PI * clamp01(u * 1.05));
    r.hips([0, o[1] * down, o[2] * back], [-4 * u, 0, 0]);
    r.spine([lean + 4 * u, 0, 0]);
    r.look([-lean * 0.5, 0, 0]);
    for (const s of SIDES) {
      r.leg(s, { move: [s * 0.035 * u, 0, -0.012 * u] });
      // push off the thighs, then hands settle at the sides
      const toThigh = smooth(clamp01((t - 0.15) / 0.4));
      const toSide = smooth(clamp01((t - 1.0) / 0.7));
      r.arm(s, { ...armrest(s), blend: { to: { ...onThigh(s), blend: { to: idleArm(s, t), u: toSide } }, u: toThigh } });
      hand(r, s, blendHand(HANDS.relaxed, { curl: 22, spread: 3, thumb: { curl: 10 } }, u));
    }
  }, ["prop_seat"]);
  add("sleep", "Sleeping (armchair)", "activity", true, 6, (t, r) => {
    const br = wave(t, 6);
    const o = seatOff(r);
    r.hips([o[0], o[1] - 0.012, o[2] + 0.03], [-8, 0, 0]);
    r.spine([-6 + 1.5 * br, 0, 3]);
    r.look([14 + 1.2 * br, -10, 16]);
    for (const s of SIDES) {
      r.leg(s, { move: [s * 0.05, 0, 0.04] });
      r.arm(s, { wrist: rel(s, "Hips", [0.05, 0.12, 0.17]), elbow: sh(s, [0.25, -0.3, -0.2]), fingers: cd(s, [-0.6, -0.4, 0.6]), palm: cd(s, [-0.3, -0.5, -0.8]), contact: true, shoulder: 0 });
      hand(r, s, { curl: 30, thumb: { curl: 15 } });
    }
  }, ["prop_seat"]);
  add("relax_lean_back", "Relaxing (armchair)", "activity", true, 8, (t, r) => {
    const br = wave(t, 5.5);
    const o = seatOff(r);
    r.hips([o[0], o[1] - 0.01, o[2] + 0.035], [-9, 0, 0]);
    r.spine([-7 + br, 1.5 * wave(t, 8), 0]);
    r.look([4 - 0.8 * br, 5 * wave(t, 16), 4]);
    for (const s of SIDES) {
      r.leg(s, { move: [s * 0.06, 0, 0.06] });
      // fingers loosely laced on the belly
      r.arm(s, { wrist: { at: "lm:belly", off: [s * 0.07, 0.0, 0.09] }, elbow: sh(s, [0.28, -0.3, -0.2]), fingers: cd(s, [-1, -0.1, 0.15]), palm: cd(s, [0, 0.1, -1]), contact: true, shoulder: 0 });
      hand(r, s, { curl: 35, spread: 4, thumb: { curl: 12 } });
    }
  }, ["prop_seat"]);
  add("laptop_type", "Working on the laptop", "activity", true, 4, (t, r) => {
    seated(r, t, 8, 0.6);
    r.look([20 + 1.5 * wave(t, 2), 3 * wave(t, 4), 0]);
    for (const s of SIDES) {
      const jit = 0.004 * Math.sin(TAU * (t * 1.75 + (s === 1 ? 0.3 : 0)));
      r.arm(s, { wrist: rel(s, "Hips", [0.095, LAP.top + 0.055 + jit, LAP.laptopZ - 0.115]), elbow: sh(s, [0.18, -0.3, -0.2]), fingers: cd(s, [-0.2, -0.35, 1]), palm: cd(s, [0.05, -1, 0]), contact: true, shoulder: 0 });
      // typing: each finger taps on its own rhythm
      const tap = (ph: number) => 8 * Math.max(0, Math.sin(TAU * (t * 2.5 + ph)));
      r.fingers(s, { curl: 22, fingers: { Index: 18 + tap(0), Middle: 22 + tap(0.37 + s * 0.1), Ring: 26 + tap(0.71), Pinky: 30 + tap(0.19) }, spread: 4, thumb: { curl: 8, across: 6 } });
    }
  }, ["prop_laptop", "prop_seat"]);
  add("laptop_think", "Thinking at the laptop", "activity", true, 5, (t, r) => {
    seated(r, t, 3, 0.6);
    r.look([4 + 2 * wave(t, 5), -6, 8]);
    r.arm(1, { wrist: rel(1, "Hips", [0.095, LAP.top + 0.055, LAP.laptopZ - 0.115]), elbow: sh(1, [0.18, -0.3, -0.2]), fingers: cd(1, [-0.2, -0.35, 1]), palm: cd(1, [0.05, -1, 0]), contact: true, shoulder: 0 });
    hand(r, 1, { curl: 24, spread: 3, thumb: { curl: 8 } });
    r.arm(-1, { wrist: { at: "lm:underChin", off: [-0.012, -0.075, 0.03] }, elbow: sh(-1, [0.0, -0.35, 0.3]), fingers: cd(1, [0.1, 0.92, 0.35]), palm: cd(1, [0.9, 0.1, -0.4]), contact: true });
    r.fingers(-1, { curl: 62, fingers: { Index: [70, 80, 45] }, thumb: { curl: 20, across: 12 } });
  }, ["prop_laptop", "prop_seat"]);
  add("book_read", "Reading a book", "activity", true, 7, (t, r) => {
    seated(r, t, 6, 0.6);
    // eyes travel the lines; a page turn at ~4.4 s
    r.look([24 + 1.2 * Math.sin(TAU * t / 1.75), 3 * Math.sin(TAU * t / 3.5), 0]);
    const turn = env(t, 4.1, 4.5, 4.7, 5.2);
    for (const s of SIDES) {
      const across = s === -1 ? turn : 0;
      r.arm(s, { wrist: rel(s, "Hips", [0.165 - 0.2 * across, LAP.top + 0.06 + 0.05 * Math.sin(Math.PI * across), LAP.bookZ - 0.03]), elbow: sh(s, [0.22, -0.3, -0.2]), fingers: cd(s, [-0.7, -0.2, 0.7]), palm: cd(s, [-0.2, -1, -0.1]), contact: true, shoulder: 0 });
      r.fingers(s, { curl: 18, spread: 2, thumb: { curl: 6, lift: 8 } });
    }
  }, ["prop_book", "prop_seat"]);

  // ===================================================================== activities (standing)
  add("headphones_listen", "Listening to music", "activity", true, 5.2174, (t, r) => {
    const { f } = beatOf(t, 92);
    const nod = bounce(f);
    stance(r, t, 0.6, 0.4);
    r.look([4 * nod - 2, 3 * wave(t, 5.2), 6 * wave(t, 2.6)]);
    for (const s of SIDES) r.shoulder(s, 2 * nod);
    // right hand rests on the ear cup for the first bars, then drops
    const cup = env(t, 0, 0.6, 2.0, 2.6);
    reach(r, -1, t, { wrist: { at: "lm:earR", off: [-0.075, -0.075, 0.02] }, elbow: sh(-1, [0.35, -0.2, 0]), fingers: { in: "Head", dir: [0.2, 1, 0.1] }, palm: { in: "Head", dir: [1, 0, 0] }, contact: true }, cup);
    handMix(r, -1, HANDS.relaxed, HANDS.flat, cup);
    r.arm(1, idleArm(1, t));
    hand(r, 1, HANDS.relaxed);
    r.leg(-1, { footRot: [-14 * nod, 0, 0], toe: 0 });
  }, ["prop_headphones"]);
  add("phone_look", "Checking the phone", "activity", true, 5, (t, r) => {
    stance(r, t, 0.6, 0.3);
    r.look([24, 0, 2]);
    r.arm(-1, { wrist: { at: "lm:chest", off: [-0.04, -0.07, 0.26] }, elbow: sh(-1, [0.1, -0.35, -0.1]), fingers: cd(1, [0.35, 0.35, 1]), palm: cd(1, [0, 0.8, -0.6]), shoulder: 0.5 });
    r.fingers(-1, HANDS.phone);
    const scroll = Math.sin(TAU * t / 1.25);
    r.arm(1, { wrist: { at: "lm:chest", off: [0.06, -0.1, 0.23] }, elbow: sh(1, [0.15, -0.35, -0.15]), fingers: cd(1, [-0.7, 0.3, 0.7]), palm: cd(1, [-0.4, 0.6, -0.5]), shoulder: 0.4 });
    r.fingers(1, { curl: 45, thumb: { curl: 20 + 18 * scroll, lift: 4 } });
  }, ["prop_phone"]);
  add("coffee_sip", "Drinking coffee", "activity", false, 3.6, (t, r) => {
    const hold = key(t, [[0, 0], [0.5, 1, easeInOut], [3.0, 1], [3.55, 0, easeInOut]]);
    const lift = key(t, [[0, 0], [0.8, 0], [1.4, 1, easeInOut], [2.3, 1], [2.85, 0, easeInOut]]);
    stance(r, t, 0.8);
    const low: ArmSpec = { wrist: { at: "lm:chest", off: [-0.09, -0.1, 0.22] }, elbow: sh(-1, [0.15, -0.35, -0.2]), fingers: cd(1, [0.15, 0, 1]), palm: cd(1, [1, 0, 0]) };
    const sip: ArmSpec = { wrist: { at: "lm:mouth", off: [-0.07, -0.08, 0.1] }, elbow: sh(-1, [0.25, -0.3, 0.1]), fingers: cd(1, [0.45, 0.35, 1]), palm: cd(1, [1, -0.2, 0]), contact: true };
    r.arm(-1, { ...idleArm(-1, t), blend: { to: { ...low, blend: { to: sip, u: lift } }, u: hold } });
    r.fingers(-1, blendHand(HANDS.relaxed, HANDS.cup, clamp01(hold * 1.4)));
    r.arm(1, idleArm(1, t));
    hand(r, 1, HANDS.relaxed);
    r.look([-6 * lift + 6 * hold * (1 - lift), 0, 0]);
  }, ["prop_coffee_cup"]);
  add("guitar_play", "Playing guitar", "activity", true, 2, (t, r) => {
    const { f } = beatOf(t, 120);
    stance(r, t, 0.6, 0.3);
    r.spine([5, -6, 0]);
    r.look([16, -12, 5 * Math.sin(TAU * t / 2)]);
    const c = GUITAR.body;
    const a: V3 = [Math.cos(GUITAR.tilt), Math.sin(GUITAR.tilt), 0];
    // strumming hand over the sound hole: down on the beat, up on the off-beat
    const strum = Math.cos(TAU * f);
    const hole: V3 = [c[0] + a[0] * 0.1 - 0.05, c[1] + a[1] * 0.1 + 0.07 + 0.045 * strum, c[2] + 0.085];
    r.arm(-1, { wrist: { at: "Spine", off: hole }, elbow: sh(-1, [0.2, -0.3, -0.05]), fingers: cd(1, [0.35, -0.85, 0.25]), palm: cd(1, [0.2, 0, -1]), contact: true, shoulder: 0 });
    r.fingers(-1, { curl: 30, fingers: { Index: [25, 35, 20] }, thumb: { curl: 20, across: 10 } });
    // fretting hand around the neck; chord changes every 2 beats
    const fret: V3 = [c[0] + a[0] * 0.56, c[1] + a[1] * 0.56 - 0.055, c[2] + 0.0];
    r.arm(1, { wrist: { at: "Spine", off: fret }, elbow: sh(1, [0.1, -0.35, 0.05]), fingers: cd(1, [-0.15, 0.7, 0.7]), palm: cd(1, [-0.3, 0.6, 0.75]), contact: true });
    const chordU = 0.5 - 0.5 * Math.cos(Math.PI * hit(t, 0.15)); // a quick finger change each second
    const G: HandSpec = { curl: 55, fingers: { Index: [40, 70, 30], Middle: [55, 75, 40], Ring: [65, 70, 40], Pinky: [30, 30, 20] }, thumb: { curl: 25, across: 15 } };
    const C: HandSpec = { curl: 55, fingers: { Index: [55, 70, 40], Middle: [45, 75, 40], Ring: [70, 70, 40], Pinky: [70, 60, 30] }, thumb: { curl: 25, across: 15 } };
    r.fingers(1, blendHand(G, C, chordU));
    r.leg(-1, { footRot: [-12 * bounce(f), 0, 0] });
  }, ["prop_guitar"]);
  add("travel_look_map", "Checking the map", "activity", true, 5, (t, r) => {
    stance(r, t, 0.6, 0.2);
    r.look([22, 6 * Math.sin(TAU * t / 5), 0]);
    r.arm(1, { wrist: { at: "lm:chest", off: [0.14, -0.13, 0.24] }, elbow: sh(1, [0.2, -0.35, -0.1]), fingers: cd(1, [-0.2, 0.85, 0.4]), palm: cd(1, [0, 0.35, -1]), shoulder: 0.4 });
    r.arm(-1, { wrist: { at: "lm:chest", off: [-0.14, -0.13, 0.24] }, elbow: sh(-1, [0.2, -0.35, -0.1]), fingers: cd(-1, [-0.2, 0.85, 0.4]), palm: cd(-1, [0, 0.35, -1]), shoulder: 0.4 });
    for (const s of SIDES) r.fingers(s, { curl: 35, thumb: { curl: 5, lift: 10 } });
  }, ["prop_map"]);

  // ===================================================================== dances (each its own choreography)
  add("dance_groove", "Casual groove", "dance", true, 4.8, (t, r) => {
    const { b, f } = beatOf(t, 100);
    const side = Math.sin(TAU * b / 4); // weight travels side to side over 4 beats
    groove(r, 0.03 * bounce(f) + 0.01, 0.03 * side, [0, 4 * side, -3 * side]);
    r.spine([3 + 2 * bounce(f), -5 * side, 4 * side]);
    r.look([3 * bounce(f) - 2, 6 * side, -5 * side]);
    for (const s of SIDES) {
      r.shoulder(s, 4 * Math.max(0, Math.sin(TAU * (b / 2 + (s === 1 ? 0 : 0.5)))));
      const sw = Math.sin(TAU * (b / 2 + (s === 1 ? 0.25 : 0.75)));
      r.arm(s, A(s, [0.1, -0.33 + 0.03 * bounce(f), 0.12 + 0.07 * sw], { elbow: [0.25, -0.3, -0.3], f: [0.1, -0.4, 1], p: [-1, 0, 0] }));
      hand(r, s, { curl: 40, thumb: { curl: 20 } });
      r.leg(s, { footRot: [0, -s * 4, 0] });
    }
  });
  add("dance_happy", "Happy celebration dance", "dance", true, 4, (t, r) => {
    const { b, i, f } = beatOf(t, 120);
    // step-touch R, L with claps on 2 and 4; arms up in a V on beats 7–8
    const dir = i % 4 < 2 ? -1 : 1;
    const stepU = smooth(clamp01((b % 2) / 1));
    const x = 0.075 * (i % 4 < 2 ? lerp(1, -1, stepU) : lerp(-1, 1, stepU));
    groove(r, 0.035 * bounce(f) + 0.01, x, [0, 0, 5 * dir]);
    r.spine([2, 0, -4 * dir]);
    r.look([-2, 8 * dir, 6 * dir]);
    for (const s of SIDES) {
      const lifting = (i % 2 === 1) && ((s === 1) === (dir === 1));
      const fx = (s === 1) === (x > 0) ? x * 1.6 : x * 0.4; // the leading foot steps out, the other closes
      r.leg(s, { move: [s * 0.02 + fx, lifting ? 0.05 * Math.sin(Math.PI * f) : 0, 0], footRot: lifting ? [-10 * Math.sin(Math.PI * f), 0, 0] : [0, 0, 0] });
    }
    const vW = env(b % 8, 5.5, 6.4, 7.2, 7.98);
    const clap = 1 - bounce(f) * (i % 2 === 1 ? 1 : 0);
    for (const s of SIDES) {
      const clapArm = A(s, [-(0.015 + 0.1 * clap), -0.03, 0.26], { at: "lm:chest", elbow: [0.3, -0.35, -0.15], f: [-0.3, 0.6, 1], p: [-1, 0, 0] });
      const vArm = A(s, [0.35, 0.38, 0.1], { elbow: [0.5, 0.1, -0.1], f: [0.6, 1, 0.1], p: [0, 0, 1] });
      r.arm(s, { ...clapArm, blend: { to: vArm, u: vW } });
      hand(r, s, blendHand(HANDS.flat, HANDS.open, vW));
    }
  });
  add("dance_goofy", "Goofy dance", "dance", true, 4.3636, (t, r) => {
    const { b, f } = beatOf(t, 110);
    // chicken wings: fists at the armpits, elbows flapping; knees knock in and out; head pecks
    const flap = Math.sin(TAU * b);
    const knock = Math.sin(TAU * b / 2);
    groove(r, 0.06 + 0.02 * bounce(f), 0, [0, 0, 0]);
    r.spine([8, 0, 0]);
    r.look([-6 + 10 * Math.max(0, Math.sin(TAU * b)), 0, 0]);
    r.hips([0, -0.06 - 0.02 * bounce(f), 0.02 * Math.max(0, Math.sin(TAU * b))]);
    for (const s of SIDES) {
      r.arm(s, { wrist: rel(s, "Spine2", [0.15, 0.06, 0.06]), elbow: sh(s, [0.45, -0.05 + 0.18 * flap, -0.2]), fingers: cd(s, [-0.3, 0.2, 1]), palm: cd(s, [-1, 0, 0]), contact: true });
      hand(r, s, HANDS.fist);
      r.leg(s, { knee: { at: `${SN(s)}Leg`, off: [s * 0.35 * knock - s * 0.05, 0, 0.4] }, footRot: [0, -s * 18 * knock, 0] });
    }
  });
  add("dance_random", "Funny random dance", "dance", true, 8, (t, r) => {
    const seg = Math.floor(t / 2) % 4, u = (t % 2) / 2;
    const { f, b } = beatOf(t, 120);
    if (seg === 0) {
      // the robot: stiff 90° arms, moves land on the beat with a hard stop
      const w = segW(u);
      const turn = Math.sin((Math.PI / 2) * hit(b, 0.2)); // 0, 1, 0, -1 … landing hard on each beat
      groove(r, 0.02 * w, 0, [0, 15 * turn * w, 0]);
      r.look([0, 25 * turn * w, 0]);
      const a = alt(b, 0.2);
      for (const s of SIDES) {
        const up = s === 1 ? 1 - a : a;
        const low = A(s, [0.06, -0.24, 0.24], { elbow: [0.1, -0.25, -0.2], f: [0, 0, 1], p: [-1, 0, 0] });
        const robot: ArmSpec = { ...low, blend: { to: A(s, [0.06, -0.02, 0.24], { elbow: [0.1, -0.25, -0.2], f: [0, 1, 0], p: [-1, 0, 0] }), u: up } };
        reach(r, s, t, robot, w, danceRest(s));
        hand(r, s, HANDS.flat);
      }
    } else if (seg === 1) {
      // the sprinkler: left hand behind the head, right arm sweeps out in clicks
      const w = segW(u);
      const c = hit(b * 2, 0.3) % 8;
      const sweep = c < 6 ? c / 5 : 1 - (c - 6) / 2;
      groove(r, 0.02 + 0.015 * bounce(f), 0, [0, (-20 + 40 * sweep) * w, 0]);
      reach(r, 1, t, { wrist: { at: "lm:earL", off: [0.02, 0.05, -0.08] }, elbow: sh(1, [0.35, 0.15, 0.0]), fingers: cd(1, [-0.3, 0.6, -0.7]), palm: cd(1, [-1, 0, 0]), contact: true }, w, danceRest(1));
      hand(r, 1, HANDS.relaxed);
      reach(r, -1, t, A(-1, [0.4, -0.02, 0.2], { elbow: [0.35, -0.2, -0.2], f: [1, 0, 0.3], p: [0, -1, 0] }), w, danceRest(-1));
      hand(r, -1, HANDS.flat);
      r.look([0, (-20 + 40 * sweep) * w, 0]);
    } else if (seg === 2) {
      // the swim: pinch the nose with one hand, swim the other arm, wiggle down and up
      const w = segW(u);
      const down = Math.sin(Math.PI * u);
      groove(r, 0.12 * down, 0.03 * Math.sin(TAU * b) * w, [0, 0, 6 * Math.sin(TAU * b) * w]);
      r.spine([0, 0, -6 * Math.sin(TAU * b) * w]);
      reach(r, 1, t, { wrist: { at: "lm:nose", off: [0.03, -0.075, 0.06] }, elbow: sh(1, [0.3, -0.2, 0.1]), fingers: { in: "Head", dir: [-0.3, 0.9, 0.3] }, palm: { in: "Head", dir: [-1, 0, 0] }, contact: true }, w, danceRest(1));
      r.fingers(1, blendHand(HANDS.relaxed, HANDS.point, w));
      const sw = TAU * b / 2;
      reach(r, -1, t, A(-1, [0.15 + 0.15 * Math.cos(sw), 0.15 * Math.sin(sw) + 0.05, 0.25], { elbow: [0.3, 0.0, -0.2], f: [0.2, 0.9, 0.2], p: [0, 0, 1] }), w, danceRest(-1));
      hand(r, -1, HANDS.flat);
      r.look([-4 * w, 0, 8 * Math.sin(TAU * b) * w]);
    } else {
      // disco: point up-diagonal then down across the body, hip sway
      const w = segW(u);
      const up = 1 - alt(b, 0.65); // 1 on even beats: point up-diagonal; 0: down across the body
      const sgn = 2 * up - 1;
      groove(r, 0.02 + 0.02 * bounce(f), 0.04 * sgn * w, [0, -10 * sgn * w, 5 * sgn * w]);
      const disco: ArmSpec = { ...A(-1, [-0.25, -0.38, 0.22], { elbow: [0.2, -0.3, -0.2], f: [-0.7, -0.6, 0.3], p: [0.3, -0.3, -1] }), blend: { to: A(-1, [0.32, 0.34, 0.12], { elbow: [0.45, 0.0, -0.1], f: [0.6, 1, 0.1], p: [0, 0, 1] }), u: up } };
      reach(r, -1, t, disco, w, danceRest(-1));
      r.fingers(-1, blendHand(HANDS.relaxed, HANDS.point, w));
      reach(r, 1, t, { wrist: rel(1, "Hips", [0.17, 0.05, 0.02]), elbow: sh(1, [0.4, -0.2, -0.1]), fingers: cd(1, [-0.2, -0.5, 1]), palm: cd(1, [-1, 0, 0]), contact: true }, w, danceRest(1));
      hand(r, 1, { curl: 25, thumb: { curl: 0, lift: 10 } });
      r.look([(-8 + 14 * (1 - up)) * w, (-15 + 25 * (1 - up)) * w, 0]);
    }
  });
  add("dance_energetic", "Energetic dance", "dance", true, 3.75, (t, r) => {
    const { b, i, f } = beatOf(t, 128);
    // jump on every beat, alternate fist pumps overhead
    const air = Math.max(0, Math.sin(Math.PI * f)) * 0.05;
    const crouch = 0.05 * (1 - Math.sin(Math.PI * f));
    r.hips([0, air - crouch, 0], [3, 0, 0]);
    for (const s of SIDES) r.leg(s, { move: [s * 0.04, air * 0.9, 0], footRot: [air * 250, 0, 0], toe: air * 300 });
    r.spine([6 - 6 * air * 10, 0, 0]);
    r.look([6 * bounce(f) - 4, 0, 0]);
    const a = alt(b, 0.62);
    for (const s of SIDES) {
      const h = s === -1 ? 1 - a : a;
      const down = A(s, [0.12, -0.1, 0.16], { elbow: [0.35, -0.3, -0.2], f: [0, 0.6, 1], p: [-1, 0, 0] });
      r.arm(s, { ...down, blend: { to: A(s, [0.08, 0.42, 0.1], { elbow: [0.45, 0.1, -0.1], f: [0, 1, 0.1], p: [-1, 0, 0.5] }), u: h } });
      hand(r, s, HANDS.fist);
    }
    void i;
  });
  add("dance_sway", "Side-to-side dance", "dance", true, 5, (t, r) => {
    const { b, i, f } = beatOf(t, 96);
    // two-step: step out, close; travel right then left; arms swing across the body
    const bar = i % 4;
    const dir = bar < 2 ? -1 : 1;
    const travel = 0.12 * (bar === 0 ? -smooth(f) : bar === 1 ? -1 + smooth(f) : bar === 2 ? smooth(f) : 1 - smooth(f)) * 0.5;
    groove(r, 0.03 * bounce(f) + 0.015, travel, [0, 6 * dir, -4 * dir]);
    r.spine([2, -4 * dir, 4 * dir]);
    r.look([-2, 10 * dir, -4 * dir]);
    for (const s of SIDES) {
      const leading = (s === 1) === (dir === 1);
      const moving = bar % 2 === 0 ? leading : !leading;
      r.leg(s, { move: [s * 0.03 + travel * 1.6 * (moving ? 1 : 0.4), moving ? 0.05 * Math.sin(Math.PI * f) : 0, 0] });
      const across = Math.sin(TAU * b / 4 + (s === 1 ? 0 : Math.PI));
      r.arm(s, A(s, [0.08 - 0.12 * across, -0.3, 0.2], { elbow: [0.25, -0.3, -0.3], f: [-0.4 * across, -0.3, 1], p: [-1, 0.3, 0] }));
      hand(r, s, HANDS.relaxed);
    }
  });
  add("dance_shoulder", "Shoulder groove", "dance", true, 4.8, (t, r) => {
    const { b, f } = beatOf(t, 100);
    groove(r, 0.02 * bounce(f) + 0.015, 0.015 * Math.sin(TAU * b / 2), [0, 3 * Math.sin(TAU * b / 2), 0]);
    r.spine([3, 6 * Math.sin(TAU * b / 2), 0]);
    r.look([2 * bounce(f), -4 * Math.sin(TAU * b / 2), 7 * Math.sin(TAU * b / 2)]);
    for (const s of SIDES) {
      const ph = TAU * (b / 2 + (s === 1 ? 0 : 0.5));
      r.shoulder(s, 9 * Math.max(0, Math.sin(ph)), 7 * Math.cos(ph));
      r.arm(s, A(s, [0.1, -0.35 + 0.04 * Math.max(0, Math.sin(ph)), 0.13], { elbow: [0.25, -0.3, -0.3], f: [0.1, -0.5, 1], p: [-1, 0, 0] }));
      hand(r, s, { curl: 35, thumb: { curl: 15 } });
    }
  });
  add("dance_rhythm", "Full-body rhythmic dance", "dance", true, 4.6154, (t, r) => {
    const { b, f } = beatOf(t, 104);
    // body wave: a ripple from the hips up through the spine to the head, once per beat; arms wave too
    const w = (lag: number) => Math.sin(TAU * (b - lag));
    r.hips([0, -0.03 - 0.02 * bounce(f), 0.03 * w(0)], [-6 * w(0), 0, 0]);
    r.rot("Spine", [8 * w(0.15), 0, 0]);
    r.rot("Spine1", [8 * w(0.3), 0, 0]);
    r.rot("Spine2", [7 * w(0.45), 0, 0]);
    r.look([-10 * w(0.6), 4 * Math.sin(TAU * b / 4), 0]);
    const leadL = 1 - (0.5 - 0.5 * Math.cos(Math.PI * hit(b / 2, 0.5))); // 1 → 0 → 1 every two beats, eased
    for (const s of SIDES) {
      const on = 0.3 + 0.7 * (s === 1 ? leadL : 1 - leadL);
      r.arm(s, A(s, [0.32 * on + 0.08, 0.05 * on - 0.25 * (1 - on) + 0.06 * w(0.5) * on, 0.15], { elbow: [0.4, -0.1 - 0.15 * w(0.4), -0.1], f: [1, 0.25 * w(0.75), 0.2], p: [0, -1 + 0.6 * w(0.8), 0.3] }));
      hand(r, s, blendHand(HANDS.relaxed, HANDS.open, (on - 0.3) / 0.7));
    }
  });
  add("dance_cute", "Cute playful dance", "dance", true, 4.1379, (t, r) => {
    const { b, i, f } = beatOf(t, 116);
    // paw hands by the cheeks, head tilts side to side, little hops on the toes, hip pops
    const tilt = Math.sin(Math.PI * (hit(b, 0.35) - 0.5)) * (i % 2 === 0 ? 1 : 1); // −1 … 1 alternating per beat
    const hop = 0.025 * Math.max(0, Math.sin(Math.PI * f));
    r.hips([0.03 * tilt, hop - 0.015, 0], [0, 0, 6 * tilt]);
    for (const s of SIDES) r.leg(s, { move: [0, hop, 0], footRot: [12 + 120 * hop, 0, 0], toe: 15 + 150 * hop });
    r.spine([0, 0, -5 * tilt]);
    r.look([-4, 6 * tilt, 13 * tilt]);
    for (const s of SIDES) {
      r.arm(s, { wrist: rel(s, "lm:chin", [0.11, -0.05, 0.13]), elbow: sh(s, [0.15, -0.35, 0.05]), fingers: cd(s, [-0.3, 0.7, 0.7]), palm: cd(s, [0, -0.2, 1]), contact: true });
      hand(r, s, { curl: 70, fingers: { Index: [55, 70, 50], Middle: [60, 70, 50], Ring: [65, 70, 50], Pinky: [70, 70, 50] }, thumb: { curl: 30, across: 15 } });
    }
    void b;
  });
  add("dance_celebration", "Victory dance", "dance", true, 6, (t, r) => {
    const { b, i, f } = beatOf(t, 120);
    const part = Math.floor(b / 4) % 3;
    const w = segW((b % 4) / 4, 0.24);
    groove(r, 0.03 * bounce(f) + 0.015, 0.025 * Math.sin(TAU * b / 2), [0, 0, 4 * Math.sin(TAU * b / 2)]);
    r.look([-6, 0, 5 * Math.sin(TAU * b / 2)]);
    for (const s of SIDES) {
      if (part === 0) {
        // fist pumps overhead, both arms, on every beat
        reach(r, s, t, A(s, [0.12, 0.36 + 0.07 * bounce(f), 0.08], { elbow: [0.45, 0.1, -0.1], f: [0.05, 1, 0.1], p: [-0.6, 0, 1] }), w, danceRest(s));
        hand(r, s, blendHand(HANDS.relaxed, HANDS.fist, w));
      } else if (part === 1) {
        // raise the roof: palms up pushing toward the sky on the beat
        reach(r, s, t, A(s, [0.16, 0.13 + 0.14 * (1 - bounce(f)), 0.06], { elbow: [0.45, -0.1, -0.1], f: [-0.3, 0.1, 1], p: [0, 1, 0] }), w, danceRest(s));
        hand(r, s, blendHand(HANDS.relaxed, HANDS.flat, w));
      } else {
        // hip shake with hands on the hips, then the V
        const v = smooth(clamp01((b % 4 - 2.3) / 1.0)); // into the V for the last beat
        const hip: ArmSpec = { wrist: rel(s, "Hips", [0.18, 0.05, 0.0]), elbow: sh(s, [0.4, -0.2, -0.1]), fingers: cd(s, [-0.2, -0.5, 1]), palm: cd(s, [-1, 0, 0]), contact: true };
        reach(r, s, t, { ...hip, blend: { to: A(s, [0.33, 0.38, 0.1], { elbow: [0.5, 0.1, -0.1], f: [0.6, 1, 0.1], p: [0, 0, 1] }), u: v } }, w, danceRest(s));
        hand(r, s, blendHand({ curl: 25, thumb: { curl: 0, lift: 10 } }, HANDS.open, v));
        r.hips([0.04 * Math.sin(TAU * b * 2) * w * (1 - v), -0.02, 0], [0, 0, 6 * Math.sin(TAU * b * 2) * w * (1 - v)]);
      }
    }
    void i;
  });
  add("dance_bhangra_inspired", "Bhangra-inspired", "dance", true, 4, (t, r) => {
    const { b, i, f } = beatOf(t, 120);
    // shoulders bounce, one arm up one out (swapping each bar), hop-step
    const sw = 0.5 - 0.5 * Math.cos(Math.PI * hit(b / 2, 0.4)); // 0 → 1 → 0 … every two beats, eased
    const swap = sw > 0.5 ? -1 : 1;
    const hop = 0.03 * Math.max(0, Math.sin(Math.PI * f));
    r.hips([0, hop - 0.03, 0], [0, 0, 0]);
    const lift: Side = (i % 2 === 0 ? 1 : -1) as Side;
    for (const s of SIDES) r.leg(s, { move: [s * 0.03, s === lift ? hop * 2.5 : 0, s === lift ? 0.04 : 0], footRot: s === lift ? [-12, 0, 0] : [0, 0, 0] });
    for (const s of SIDES) {
      r.shoulder(s, 8 * bounce(f * 2 % 1));
      const upW = s === 1 ? 1 - sw : sw;
      const out = A(s, [0.45, 0.02, 0.12], { elbow: [0.35, -0.2, -0.2], f: [1, 0.15, 0.1], p: [0, -0.3, 1] });
      r.arm(s, { ...out, blend: { to: A(s, [0.14, 0.42, 0.06], { elbow: [0.45, 0.15, -0.1], f: [0.05, 1, 0.1], p: [0, 0, 1] }), u: upW } });
      hand(r, s, { curl: 10, fingers: { Index: 0 }, spread: 4, thumb: { curl: 0, lift: 10 } });
    }
    r.look([-4, 6 * (1 - 2 * sw), 0]);
    void swap;
  });
  add("dance_sing_along", "Sing-along sway", "dance", true, 5.7143, (t, r) => {
    const { b, f } = beatOf(t, 84);
    const sway = Math.sin(TAU * b / 2);
    groove(r, 0.02 * bounce(f) + 0.01, 0.03 * sway, [0, 0, 4 * sway]);
    r.spine([0, 0, -5 * sway]);
    r.look([-6, 0, 8 * sway]);
    reach(r, -1, t, { wrist: { at: "lm:heartL", off: [-0.055, -0.065, 0.032] }, elbow: sh(-1, [0.2, -0.32, 0.05]), fingers: cd(1, [0.55, 0.8, 0.05]), palm: cd(1, [0, 0, -1]), contact: true }, 1);
    hand(r, -1, HANDS.flat);
    r.arm(1, A(1, [0.38, 0.22, 0.15], { elbow: [0.45, 0.0, -0.1], f: [0.7, 0.8, 0.2], p: [0, -0.3, 1] }));
    hand(r, 1, HANDS.open);
  });

  // ===================================================================== singing
  add("sing_idle", "Singing", "sing", true, 10.6667, (t, r) => {
    const { b, f } = beatOf(t, 90);
    // phrase breathing (chest rises before each 2-bar phrase), head follows the rhythm, one hand shapes the phrase
    const phrase = (b % 8) / 8;
    const inhale = env(phrase, 0, 0.08, 0.1, 0.25);
    stance(r, t, 0.5, 0.25);
    r.spine([-2 * inhale, 2 * Math.sin(TAU * b / 4), 2.5 * Math.sin(TAU * b / 2)]);
    r.look([-4 + 3 * bounce(f) - 4 * inhale, 5 * Math.sin(TAU * b / 8), 6 * Math.sin(TAU * b / 2)]);
    for (const s of SIDES) r.shoulder(s, 3 * inhale);
    const g = env(phrase, 0.15, 0.4, 0.75, 0.98);
    const leadR = 0.5 + 0.5 * Math.cos(Math.PI * b / 8); // right hand leads phrase 1, left phrase 2 (blended)
    for (const s of SIDES) {
      const amt = g * (s === -1 ? leadR : 1 - leadR);
      reach(r, s, t, A(s, [0.12 + 0.08 * amt, -0.25 + 0.05 * Math.sin(Math.PI * phrase), 0.25], { elbow: [0.3, -0.3, -0.2], f: [0.35, 0.25, 1], p: [-0.3, 0.9, 0.2] }), amt);
      handMix(r, s, HANDS.relaxed, HANDS.open, amt);
    }
  });
  add("sing_mic", "Singing with microphone", "sing", true, 10.6667, (t, r) => {
    const { b, f } = beatOf(t, 90);
    const phrase = (b % 8) / 8;
    stance(r, t, 0.5, 0.3);
    r.spine([2, 3 * Math.sin(TAU * b / 4), 2 * Math.sin(TAU * b / 2)]);
    r.look([-3 + 3 * bounce(f), 4 * Math.sin(TAU * b / 8), 5 * Math.sin(TAU * b / 2)]);
    // mic just below the lips, tilted toward the mouth
    r.arm(-1, { wrist: { at: "lm:mouth", off: [-0.03, -0.12, 0.085] }, elbow: sh(-1, [0.2, -0.35, 0.0]), fingers: cd(1, [0.35, 0.3, 1]), palm: cd(1, [1, 0, 0]), contact: true });
    r.fingers(-1, HANDS.grip);
    const g = env(phrase, 0.2, 0.45, 0.75, 0.98);
    reach(r, 1, t, A(1, [0.3, -0.05 + 0.06 * Math.sin(Math.PI * phrase), 0.2], { elbow: [0.45, -0.15, -0.15], f: [0.8, 0.3, 0.4], p: [0, 0.6, 0.8] }), g);
    handMix(r, 1, HANDS.relaxed, HANDS.open, g);
  }, ["prop_microphone"]);
  add("sing_gesture", "Expressive singing", "sing", true, 12.0000, (t, r) => {
    const { b, f } = beatOf(t, 80);
    const phrase = (b % 8) / 8;
    const big = env(phrase, 0.2, 0.5, 0.8, 0.98);
    stance(r, t, 0.5, 0.2);
    r.spine([-3 * big, 0, 2 * Math.sin(TAU * b / 2)]);
    r.look([-9 * big + 2 * bounce(f), 0, 5 * Math.sin(TAU * b / 2)]);
    if (Math.floor(b / 8) % 2 === 0) {
      // long note: arms open wide
      for (const s of SIDES) {
        reach(r, s, t, A(s, [0.38, 0.05, 0.18], { elbow: [0.45, -0.1, -0.1], f: [0.85, 0.25, 0.4], p: [0, 0.6, 0.8] }), big);
        handMix(r, s, HANDS.relaxed, HANDS.open, big);
      }
    } else {
      // tender line: hand on heart, the other reaching out
      reach(r, -1, t, { wrist: { at: "lm:heartL", off: [-0.055, -0.065, 0.032] }, elbow: sh(-1, [0.2, -0.32, 0.05]), fingers: cd(1, [0.55, 0.8, 0.05]), palm: cd(1, [0, 0, -1]), contact: true }, big);
      handMix(r, -1, HANDS.relaxed, HANDS.flat, big);
      reach(r, 1, t, A(1, [0.15, -0.1, 0.4], { elbow: [0.3, -0.3, -0.1], f: [0.3, 0.1, 1], p: [0, 0.7, 0.4] }), big);
      handMix(r, 1, HANDS.relaxed, HANDS.open, big);
    }
  });

  return L;
}

export function buildMotionClips(rig: PoseRig): { clips: AnimationClip[]; meta: MotionMeta[]; ms: number } {
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  const clips: AnimationClip[] = [];
  const meta: MotionMeta[] = [];
  curRig = rig;
  for (const [m, fn] of buildLibrary()) {
    clips.push(rig.clip(m.id, m.duration, fn, m.duration > 6 ? 24 : 30));
    meta.push(m);
  }
  const ms = (typeof performance !== "undefined" ? performance.now() : 0) - t0;
  return { clips, meta, ms };
}

export const idleVariants = ["idle_weight_shift", "idle_adjust", "look_around", "look_visitor"];
