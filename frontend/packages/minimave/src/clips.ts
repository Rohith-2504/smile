/**
 * Mini Mave animation library, authored in code.
 *
 * Pose conventions (every bone's rest rotation is identity, so these read as world axes in rest pose):
 *   +X  bends forward/down (head nods, spine leans forward, knee bends). Negative X swings an arm or thigh forward.
 *   +Z  on an arm/thigh (left-side semantics) raises it outward. On the head it tilts toward the right shoulder.
 *   +Y  turns to the character's left.
 * Side helpers take left-side values and mirror them for the right side (x, −y, −z).
 * Every clip drives every bone (so crossfades never leave a bone stranded); constant tracks collapse to 2 keys.
 */
import { AnimationClip, Euler, Quaternion, QuaternionKeyframeTrack, VectorKeyframeTrack } from "three";
import { JOINT, JOINTS } from "./core";

export type Rot = [number, number, number];
export type Pose = Record<string, Rot>;
type S = 1 | -1;
const SIDE_NAME = (s: S) => (s === 1 ? "Left" : "Right");
const mir = (r: Rot, s: S): Rot => (s === 1 ? r : [r[0], -r[1], -r[2]]);

export function limb(s: S, parts: Record<string, Rot>): Pose {
  const out: Pose = {};
  for (const [k, r] of Object.entries(parts)) out[`${SIDE_NAME(s)}${k}`] = mir(r, s);
  return out;
}
export const both = (parts: Record<string, Rot>): Pose => ({ ...limb(1, parts), ...limb(-1, parts) });

/** Finger curl (degrees, + = flex toward the palm) for one hand; `thumb` curls across the palm. */
export function hand(s: S, curl: number, thumb = curl * 0.5, spread = 0): Pose {
  const out: Pose = {};
  const fingers = ["Index", "Middle", "Ring", "Pinky"];
  fingers.forEach((f, fi) => {
    for (let i = 1; i <= 3; i++) {
      const c = curl * (i === 1 ? 0.9 : i === 2 ? 1.1 : 0.8);
      out[`${SIDE_NAME(s)}Hand${f}${i}`] = mir([i === 1 ? spread * (1.5 - fi) : 0, 0, -c], s);
    }
  });
  for (let i = 1; i <= 3; i++) out[`${SIDE_NAME(s)}HandThumb${i}`] = mir([0, -thumb * (i === 1 ? 0.6 : 1), 0], s);
  return out;
}
export const fist = (s: S) => hand(s, 85, 40);
export const thumbUp = (s: S) => ({ ...hand(s, 90, -10) });
export const open = (s: S) => hand(s, 4, 0, 6);
export const point = (s: S) => {
  const h = hand(s, 85, 35);
  for (let i = 1; i <= 3; i++) h[`${SIDE_NAME(s)}HandIndex${i}`] = [0, 0, 0];
  return h;
};

export const STAND: Pose = {
  ...both({ Arm: [2, 0, 6], ForeArm: [-12, 0, 0], Hand: [0, 0, -4] }),
  ...hand(1, 18, 8),
  ...hand(-1, 18, 8),
};

// ------------------------------------------------------------------ clip construction
export interface ClipMeta {
  id: string;
  label: string;
  group: "core" | "gesture" | "dance" | "activity" | "sing" | "moment";
  loop: boolean;
  duration: number;
  props?: string[];
}

export interface Frame {
  pose: Pose;
  hips?: Rot; // metres offset from rest
}

type Key = [number, Pose, Rot?];

const BONES = JOINTS.map((j) => j.name);
const FPS = 20;
const ease = (t: number) => t * t * (3 - 2 * t);

function mergePose(a: Pose, b: Pose): Pose {
  return { ...a, ...b };
}

/** Discrete keyframes (eased in/out), merged over STAND. */
export function keyed(keys: Key[], base: Pose = STAND): (t: number) => Frame {
  const full = keys.map(([t, p, h]) => [t, mergePose(base, p), h ?? [0, 0, 0]] as [number, Pose, Rot]);
  return (t: number) => {
    if (t <= full[0][0]) return { pose: full[0][1], hips: full[0][2] };
    for (let i = 0; i < full.length - 1; i++) {
      const [t0, p0, h0] = full[i];
      const [t1, p1, h1] = full[i + 1];
      if (t <= t1) {
        const f = ease((t - t0) / Math.max(1e-6, t1 - t0));
        return { pose: lerpPose(p0, p1, f), hips: lerp3(h0, h1, f) };
      }
    }
    const last = full[full.length - 1];
    return { pose: last[1], hips: last[2] };
  };
}

function lerp3(a: Rot, b: Rot, f: number): Rot {
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
function lerpPose(a: Pose, b: Pose, f: number): Pose {
  const out: Pose = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) out[k] = lerp3(a[k] ?? [0, 0, 0], b[k] ?? [0, 0, 0], f);
  return out;
}

const D2R = Math.PI / 180;

export function buildClip(meta: ClipMeta, fn: (t: number) => Frame): AnimationClip {
  const n = Math.max(2, Math.round(meta.duration * FPS) + 1);
  const times = new Float32Array(n);
  const quats: Record<string, Float32Array> = Object.fromEntries(BONES.map((b) => [b, new Float32Array(n * 4)]));
  const hips = new Float32Array(n * 3);
  const e = new Euler();
  const q = new Quaternion();
  const prev: Record<string, Quaternion> = {};
  const rest = JOINT["Hips"].pos;
  for (let i = 0; i < n; i++) {
    let t = (meta.duration * i) / (n - 1);
    if (meta.loop && i === n - 1) t = 0; // seamless loop
    times[i] = (meta.duration * i) / (n - 1);
    const fr = fn(t);
    for (const b of BONES) {
      const r = fr.pose[b] ?? [0, 0, 0];
      e.set(r[0] * D2R, r[1] * D2R, r[2] * D2R, "XYZ");
      q.setFromEuler(e);
      if (prev[b] && prev[b].dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      prev[b] = q.clone();
      quats[b].set([q.x, q.y, q.z, q.w], i * 4);
    }
    const h = fr.hips ?? [0, 0, 0];
    hips.set([h[0], rest.y + h[1], h[2]], i * 3);
  }
  const tracks = BONES.map((b) => compactQuat(`${b}.quaternion`, times, quats[b]));
  tracks.push(compactVec("Hips.position", times, hips));
  return new AnimationClip(meta.id, meta.duration, tracks);
}

function compactQuat(name: string, times: Float32Array, v: Float32Array) {
  const constant = v.every((x, i) => Math.abs(x - v[i % 4]) < 1e-5);
  if (constant) return new QuaternionKeyframeTrack(name, [0, times[times.length - 1]], [...v.slice(0, 4), ...v.slice(0, 4)]);
  return new QuaternionKeyframeTrack(name, times, v);
}
function compactVec(name: string, times: Float32Array, v: Float32Array) {
  const constant = v.every((x, i) => Math.abs(x - v[i % 3]) < 1e-6);
  if (constant) return new VectorKeyframeTrack(name, [0, times[times.length - 1]], [...v.slice(0, 3), ...v.slice(0, 3)]);
  return new VectorKeyframeTrack(name, times, v);
}

// ------------------------------------------------------------------ reusable poses
const SIN = (t: number, period: number, phase = 0) => Math.sin(((t / period) + phase) * Math.PI * 2);

const ARMS_DOWN = STAND;
const HAND_CHIN: Pose = {
  ...limb(-1, { Arm: [-30, 0, -12], ForeArm: [-128, -10, 0], Hand: [-10, 0, -10] }),
  ...hand(-1, 55, 20),
  ...limb(1, { Arm: [-12, 0, -18], ForeArm: [-95, 55, 0] }), // left arm across the belly supporting the elbow
  Head: [-6, -12, 6],
};
const ARMS_CROSSED: Pose = {
  ...both({ Arm: [-22, 0, -8], ForeArm: [-100, -72, 0], Hand: [0, 0, 0] }),
  ...hand(1, 50), ...hand(-1, 50),
};
const SEAT_DROP: Rot = [0, -0.43, 0.02];
const SITTING: Pose = { ...both({ UpLeg: [-88, 0, 4], Leg: [88, 0, 0], Foot: [0, 0, 0] }), Spine: [4, 0, 0] };
const WAVE_UP = (s: S, swing: number): Pose => ({
  ...limb(s, { Arm: [-8, 0, 150], ForeArm: [0, 0, -30 + swing], Hand: [0, 0, 0] }),
  ...open(s),
});

// ------------------------------------------------------------------ the library
type Def = [ClipMeta, (t: number) => Frame];
const defs: Def[] = [];
const add = (meta: ClipMeta, fn: (t: number) => Frame) => defs.push([meta, fn]);
const C = (id: string, label: string, group: ClipMeta["group"], loop: boolean, duration: number, props?: string[]): ClipMeta => ({ id, label, group, loop, duration, props });

// ---- core
add(C("idle_breath", "Idle breathing", "core", true, 5), (t) => {
  const b = SIN(t, 5), w = SIN(t, 5, 0.25);
  return {
    pose: mergePose(STAND, {
      Spine1: [1.2 * b, 0, 0], Spine2: [0.8 * b, 0, 0.4 * w], Neck: [-0.6 * b, 0, 0], Head: [0.8 * b, 2 * w, -0.8 * w],
      ...both({ Shoulder: [0, 0, 1.2 * b], Arm: [2, 0, 6 + 0.8 * b], ForeArm: [-12 - 1.5 * b, 0, 0] }),
      Hips: [0, 0, 0.8 * w],
      ...both({ UpLeg: [0, 0, -0.8 * w] }),
    }),
    hips: [0.004 * w, 0.0015 * b, 0],
  };
});
add(C("look_around", "Looking around", "gesture", false, 4.5), keyed([
  [0, {}], [0.8, { Head: [-4, 32, 0], Neck: [0, 8, 0], Spine2: [0, 6, 0] }], [1.8, { Head: [-4, 32, 0], Neck: [0, 8, 0], Spine2: [0, 6, 0] }],
  [2.6, { Head: [-2, -30, 0], Neck: [0, -8, 0], Spine2: [0, -6, 0] }], [3.6, { Head: [-2, -30, 0], Neck: [0, -8, 0] }], [4.5, {}],
]));
add(C("look_visitor", "Look toward the visitor", "gesture", false, 2), keyed([[0, {}], [0.6, { Head: [-4, 0, -6], Spine2: [-2, 0, 0] }], [1.5, { Head: [-4, 0, -6] }], [2, {}]]));
add(C("listen_nod", "Listening nod", "gesture", true, 3), (t) => ({
  pose: mergePose(STAND, { Head: [5 + 5 * Math.max(0, SIN(t, 1.5)), 0, 4], Neck: [2, 0, 0], Spine2: [1, 0, 0] }),
}));
add(C("head_shake", "Shaking head", "gesture", false, 1.8), (t) => ({
  pose: mergePose(STAND, { Head: [2, 16 * Math.sin(t * Math.PI * 3.3) * Math.sin((t / 1.8) * Math.PI), 0] }),
}));
add(C("think_glance", "Thinking glance", "gesture", false, 3), keyed([[0, {}], [0.7, HAND_CHIN], [2.4, { ...HAND_CHIN, Head: [-10, -18, 8] }], [3, {}]]));
add(C("hand_chin", "Hand on chin", "gesture", true, 4), (t) => ({ pose: mergePose(STAND, { ...HAND_CHIN, Head: [-6 + 2 * SIN(t, 4), -12, 6] }) }));
add(C("shrug_playful", "Playful shrug", "gesture", false, 1.6), keyed([
  [0, {}], [0.5, { ...both({ Shoulder: [0, 0, 12], Arm: [-10, 0, 22], ForeArm: [-80, 40, 0] }), ...open(1), ...open(-1), Head: [0, 0, 10] }],
  [1.0, { ...both({ Shoulder: [0, 0, 12], Arm: [-10, 0, 22], ForeArm: [-80, 40, 0] }), ...open(1), ...open(-1), Head: [0, 0, 10] }], [1.6, {}],
]));
add(C("point_side", "Pointing", "gesture", false, 1.8), keyed([
  [0, {}], [0.5, { ...limb(-1, { Arm: [-40, 0, 55], ForeArm: [-15, 0, 0] }), ...point(-1), Head: [0, -15, 0], Spine2: [0, -8, 0] }],
  [1.3, { ...limb(-1, { Arm: [-40, 0, 55], ForeArm: [-15, 0, 0] }), ...point(-1), Head: [0, -15, 0], Spine2: [0, -8, 0] }], [1.8, {}],
]));
add(C("greet_wave", "Greeting wave", "gesture", false, 2.4), (t) => {
  const env = Math.min(1, t / 0.4) * Math.min(1, (2.4 - t) / 0.45);
  const p = mergePose(STAND, { ...WAVE_UP(-1, 22 * SIN(t, 0.55)), Head: [-3, 0, -5], Spine2: [0, 0, -2] });
  return { pose: lerpPose(STAND, p, ease(env)) };
});
add(C("goodbye_wave", "Saying goodbye", "gesture", false, 3), (t) => {
  const env = Math.min(1, t / 0.5) * Math.min(1, (3 - t) / 0.6);
  const p = mergePose(STAND, { ...WAVE_UP(-1, 14 * SIN(t, 0.8)), Head: [6, 0, -4] });
  return { pose: lerpPose(STAND, p, ease(env)) };
});
add(C("greet_namaste", "Namaste greeting", "gesture", false, 2.6), keyed([
  [0, {}], [0.7, { ...both({ Arm: [-28, 0, -10], ForeArm: [-118, -55, 0], Hand: [0, 0, 0] }), ...open(1), ...open(-1) }],
  [1.3, { ...both({ Arm: [-28, 0, -10], ForeArm: [-118, -55, 0] }), ...open(1), ...open(-1), Spine1: [8, 0, 0], Spine2: [6, 0, 0], Head: [12, 0, 0] }],
  [2.0, { ...both({ Arm: [-28, 0, -10], ForeArm: [-118, -55, 0] }), ...open(1), ...open(-1) }], [2.6, {}],
]));
add(C("thumbs_up", "Thumbs up", "gesture", false, 1.8), keyed([
  [0, {}], [0.45, { ...limb(-1, { Arm: [-38, 0, 12], ForeArm: [-75, 0, 0], Hand: [0, 0, 0] }), ...thumbUp(-1), Head: [0, 0, -5] }],
  [1.3, { ...limb(-1, { Arm: [-38, 0, 12], ForeArm: [-75, 0, 0] }), ...thumbUp(-1), Head: [0, 0, -5] }], [1.8, {}],
]));
add(C("heart_hands", "Heart hands", "gesture", false, 2.6), keyed([
  [0, {}], [0.6, { ...both({ Arm: [-55, 0, -18], ForeArm: [-75, -40, 0], Hand: [20, 0, 0] }), ...hand(1, 45, 10), ...hand(-1, 45, 10), Head: [0, 0, 6] }],
  [2.0, { ...both({ Arm: [-55, 0, -18], ForeArm: [-75, -40, 0], Hand: [20, 0, 0] }), ...hand(1, 45, 10), ...hand(-1, 45, 10), Head: [0, 0, 6] }], [2.6, {}],
]));
add(C("arms_crossed", "Arms crossed", "gesture", true, 4), (t) => ({ pose: mergePose(STAND, { ...ARMS_CROSSED, Head: [0, 4 * SIN(t, 4), 0], Spine1: [-1, 0, 0] }) }));
add(C("hands_pockets", "Hands in pockets", "gesture", true, 4), (t) => ({
  pose: mergePose(STAND, { ...both({ Arm: [10, 0, 10], ForeArm: [-22, 0, 0], Hand: [0, 0, -12] }), ...hand(1, 60), ...hand(-1, 60), Head: [0, 3 * SIN(t, 4), 0] }),
  hips: [0.006 * SIN(t, 4), 0, 0],
}));
add(C("sit", "Sitting", "core", true, 4, ["prop_seat"]), (t) => ({
  pose: mergePose(STAND, { ...SITTING, ...both({ Arm: [-20, 0, 4], ForeArm: [-40, 0, 0] }), Spine1: [1 * SIN(t, 4), 0, 0] }),
  hips: SEAT_DROP,
}));
add(C("stand", "Standing up", "core", false, 1.4, ["prop_seat"]), keyed([[0, SITTING, SEAT_DROP], [0.7, { ...both({ UpLeg: [-45, 0, 4], Leg: [50, 0, 0] }), Spine: [25, 0, 0] }, [0, -0.2, 0.04]], [1.4, {}]]));
add(C("lean", "Leaning", "gesture", true, 4), (t) => ({
  pose: mergePose(STAND, { ...ARMS_CROSSED, Hips: [0, 0, 4], Spine: [-4, 0, -4], Spine2: [-3, 0, -2], Head: [0, 6, 4 + SIN(t, 4)], ...limb(-1, { UpLeg: [-6, 0, -8], Leg: [12, 0, 0] }), ...limb(1, { UpLeg: [0, 0, 5] }) }),
  hips: [0.03, -0.01, -0.01],
}));
add(C("laugh_soft", "Laughing", "gesture", false, 2.2), (t) => {
  const env = Math.min(1, t / 0.3) * Math.min(1, (2.2 - t) / 0.4);
  const k = SIN(t, 0.28);
  return {
    pose: lerpPose(STAND, mergePose(STAND, { Spine1: [-4 + 2 * k, 0, 0], Spine2: [-3, 0, 0], Head: [-12 + 3 * k, 0, 4], ...both({ Shoulder: [0, 0, 4 + 3 * k] }), ...limb(1, { Arm: [-20, 0, -6], ForeArm: [-70, 30, 0] }) }), ease(env)),
    hips: [0, 0.004 * k * env, 0],
  };
});
add(C("clap", "Clapping", "gesture", false, 2.4), (t) => {
  const env = Math.min(1, t / 0.35) * Math.min(1, (2.4 - t) / 0.35);
  const c = Math.abs(SIN(t, 0.5));
  const p = mergePose(STAND, { ...both({ Arm: [-42, 0, -4 - 14 * (1 - c)], ForeArm: [-62, -35, 0], Hand: [0, 0, 0] }), ...open(1), ...open(-1), Head: [-3, 0, 0] });
  return { pose: lerpPose(STAND, p, ease(env)) };
});
add(C("celebrate", "Celebrating", "gesture", false, 2.6), (t) => {
  const env = Math.min(1, t / 0.35) * Math.min(1, (2.6 - t) / 0.4);
  const k = Math.max(0, SIN(t, 0.55));
  const p = mergePose(STAND, { ...both({ Arm: [-10, 0, 140 + 15 * k], ForeArm: [0, 0, -20] }), ...fist(1), ...fist(-1), Head: [-10, 0, 0], Spine2: [-4, 0, 0] });
  return { pose: lerpPose(STAND, p, ease(env)), hips: [0, 0.05 * k * env, 0] };
});
add(C("happy_bounce", "Happy bounce", "gesture", false, 1.8), (t) => {
  const env = Math.min(1, t / 0.25) * Math.min(1, (1.8 - t) / 0.3);
  const k = Math.max(0, SIN(t, 0.45));
  return {
    pose: lerpPose(STAND, mergePose(STAND, { ...both({ Arm: [-10, 0, 25 + 10 * k], ForeArm: [-50, 0, 0], UpLeg: [-6 * k, 0, 0], Leg: [10 * k, 0, 0] }), ...open(1), ...open(-1), Head: [-5, 0, 0] }), env),
    hips: [0, 0.035 * k * env, 0],
  };
});
add(C("goodnight_yawn", "Yawn & settle", "gesture", false, 3.6), keyed([
  [0, {}], [1.0, { ...both({ Arm: [-15, 0, 155], ForeArm: [0, 0, -35] }), ...hand(1, 40), ...hand(-1, 40), Head: [-18, 0, 0], Spine2: [-8, 0, 0], Spine1: [-4, 0, 0] }],
  [1.8, { ...both({ Arm: [-15, 0, 155], ForeArm: [0, 0, -35] }), Head: [-18, 0, 0], Spine2: [-8, 0, 0] }],
  [2.8, { Head: [10, 0, 8], Spine2: [4, 0, 0], ...both({ Shoulder: [0, 0, -4] }) }], [3.6, { Head: [6, 0, 6] }],
]));
add(C("sleep", "Sleeping (hugging a pillow)", "activity", true, 4, ["prop_pillow"]), (t) => ({
  pose: mergePose(STAND, { ...both({ Arm: [-30, 0, -18], ForeArm: [-80, -40, 0] }), ...hand(1, 30), ...hand(-1, 30), Head: [16, 0, 18 + 1.5 * SIN(t, 4)], Spine1: [5 + SIN(t, 4), 0, 0], Neck: [6, 0, 6] }),
}));
add(C("stretch", "Stretching", "gesture", false, 3.2), keyed([
  [0, {}], [0.8, { ...both({ Arm: [-5, 0, 165], ForeArm: [0, 0, -20] }), ...open(1), ...open(-1), Spine2: [-6, 0, 0] }],
  [1.6, { ...both({ Arm: [-5, 0, 165], ForeArm: [0, 0, -20] }), Spine1: [0, 0, -10], Spine2: [0, 0, -8], Head: [0, 0, -6] }],
  [2.4, { ...both({ Arm: [-5, 0, 165], ForeArm: [0, 0, -20] }), Spine1: [0, 0, 10], Spine2: [0, 0, 8], Head: [0, 0, 6] }], [3.2, {}],
]));
const walkFrame = (t: number, period: number, amp = 1): Frame => {
  const p = SIN(t, period), q = SIN(t, period, 0.25);
  return {
    pose: mergePose(STAND, {
      LeftUpLeg: [-26 * p * amp, 0, 2], RightUpLeg: [26 * p * amp, 0, -2],
      LeftLeg: [Math.max(0, 40 * -SIN(t, period, 0.1)) * amp + 6, 0, 0], RightLeg: [Math.max(0, 40 * SIN(t, period, 0.1)) * amp + 6, 0, 0],
      LeftFoot: [8 * p * amp, 0, 0], RightFoot: [-8 * p * amp, 0, 0],
      LeftArm: [20 * p * amp, 0, 6], RightArm: [-20 * p * amp, 0, -6], LeftForeArm: [-18, 0, 0], RightForeArm: [-18, 0, 0],
      Spine: [3, 6 * p * amp, 0], Spine2: [0, -8 * p * amp, 0], Head: [0, 2 * p, 0], Hips: [0, -5 * p * amp, 0],
    }),
    hips: [0, 0.02 * Math.abs(q) * amp - 0.01, 0],
  };
};
add(C("walk", "Walking (in place)", "core", true, 1.1), (t) => walkFrame(t, 1.1));
add(C("turn", "Turning around", "core", false, 1.8), (t) => {
  const f = ease(t / 1.8);
  const w = walkFrame(t, 0.6, 0.5);
  return { pose: mergePose(w.pose, { Hips: [0, 360 * f, 0] }), hips: w.hips };
});
add(C("talk_gesture", "Talking gestures", "gesture", true, 4), (t) => ({
  pose: mergePose(STAND, {
    ...limb(-1, { Arm: [-18 - 6 * SIN(t, 2), 0, 10], ForeArm: [-70 + 12 * SIN(t, 1.3), 25, 0] }), ...open(-1),
    ...limb(1, { Arm: [-10, 0, 8], ForeArm: [-40 - 10 * SIN(t, 2.6, 0.3), 15, 0] }), ...open(1),
    Head: [2 * SIN(t, 1.7), 6 * SIN(t, 4), 3 * SIN(t, 2.2)], Spine2: [0, 3 * SIN(t, 4), 0],
  }),
}));

// ---- dances (≈120 bpm, 0.5 s per beat)
add(C("dance_goofy", "Goofy dance", "dance", true, 2), (t) => {
  const b = SIN(t, 0.5), s = SIN(t, 2);
  return {
    pose: mergePose(STAND, {
      ...both({ Shoulder: [0, 0, 8 * Math.abs(b)] }), LeftArm: [-20, 0, 40 + 25 * s], RightArm: [-20, 0, -40 + 25 * s], LeftForeArm: [-60 - 20 * b, 0, 0], RightForeArm: [-60 + 20 * b, 0, 0],
      ...open(1), ...open(-1), Spine: [0, 0, 6 * s], Spine2: [0, 10 * s, -4 * s], Head: [0, -12 * s, 10 * b],
      LeftUpLeg: [-10 * Math.max(0, s), 0, 6], RightUpLeg: [-10 * Math.max(0, -s), 0, -6], LeftLeg: [18 * Math.max(0, s), 0, 0], RightLeg: [18 * Math.max(0, -s), 0, 0],
    }),
    hips: [0.05 * s, 0.02 * Math.abs(b) - 0.02, 0],
  };
});
add(C("dance_happy", "Happy dance", "dance", true, 2), (t) => {
  const b = Math.abs(SIN(t, 1)), c = Math.abs(SIN(t, 0.5));
  return {
    pose: mergePose(STAND, { ...both({ Arm: [-45, 0, -6 - 12 * (1 - c)], ForeArm: [-60, -30, 0], UpLeg: [-10 * b, 0, 0], Leg: [20 * b, 0, 0] }), ...open(1), ...open(-1), Head: [-6, 0, 6 * SIN(t, 2)] }),
    hips: [0, 0.05 * b - 0.01, 0],
  };
});
add(C("dance_celebration", "Celebration dance", "dance", true, 2.4), (t) => {
  const s = SIN(t, 1.2), b = Math.abs(SIN(t, 0.6));
  return {
    pose: mergePose(STAND, { LeftArm: [-10, 0, 140 + 15 * s], RightArm: [-10, 0, -140 + 15 * s], ...both({ ForeArm: [0, 0, -20] }), ...fist(1), ...fist(-1), Hips: [0, 25 * s, 0], Spine2: [-5, -10 * s, 0], Head: [-8, 0, 0], LeftUpLeg: [-15 * Math.max(0, s), 0, 4], RightUpLeg: [-15 * Math.max(0, -s), 0, -4], LeftLeg: [25 * Math.max(0, s), 0, 0], RightLeg: [25 * Math.max(0, -s), 0, 0] }),
    hips: [0.04 * s, 0.03 * b - 0.015, 0],
  };
});
add(C("dance_sway", "Relaxed sway", "dance", true, 4), (t) => {
  const s = SIN(t, 4);
  return { pose: mergePose(STAND, { Hips: [0, 0, 4 * s], Spine: [0, 0, -3 * s], Spine2: [0, 4 * s, -2 * s], Head: [0, 6 * s, 5 * s], ...both({ Arm: [0, 0, 8], ForeArm: [-25, 0, 0] }), LeftUpLeg: [0, 0, -4 * s], RightUpLeg: [0, 0, -4 * s] }), hips: [0.025 * s, 0, 0] };
});
add(C("dance_bhangra_inspired", "Bhangra-inspired", "dance", true, 2), (t) => {
  // respectful, simplified: raised arms, shoulder bounce, alternating knee lifts
  const b = SIN(t, 0.5), s = SIN(t, 1);
  return {
    pose: mergePose(STAND, {
      ...both({ Arm: [-10, 0, 130], ForeArm: [0, 0, -45], Shoulder: [0, 0, 10 * Math.abs(b)] }), ...hand(1, 10, 0, 8), ...hand(-1, 10, 0, 8), LeftHandIndex1: [0, 0, 0], RightHandIndex1: [0, 0, 0],
      LeftUpLeg: [-45 * Math.max(0, s), 0, 6], RightUpLeg: [-45 * Math.max(0, -s), 0, -6], LeftLeg: [70 * Math.max(0, s), 0, 0], RightLeg: [70 * Math.max(0, -s), 0, 0],
      Head: [-6, 0, 8 * b], Spine2: [-4, 0, 0],
    }),
    hips: [0, 0.03 * Math.abs(s) - 0.01, 0],
  };
});
add(C("dance_sing_along", "Sing-along dance", "dance", true, 4), (t) => {
  const s = SIN(t, 2);
  return { pose: mergePose(STAND, { Hips: [0, 0, 3 * s], Spine2: [0, 6 * s, 0], Head: [-3, -8 * s, 6 * s], ...limb(-1, { Arm: [-30, 0, 30 + 20 * s], ForeArm: [-50, 0, 0] }), ...open(-1), ...limb(1, { Arm: [-10, 0, 10], ForeArm: [-60, 30, 0] }) }), hips: [0.02 * s, 0.01 * Math.abs(SIN(t, 1)), 0] };
});
add(C("dance_random", "Random mix (medley)", "dance", true, 8), (t) => {
  const parts = ["dance_goofy", "dance_happy", "dance_bhangra_inspired", "dance_celebration"];
  const fn = defs.find(([m]) => m.id === parts[Math.min(3, Math.floor(t / 2))])![1];
  return fn(t % 2);
});

// ---- singing
add(C("sing_idle", "Singing", "sing", true, 4), (t) => {
  const s = SIN(t, 2);
  return { pose: mergePose(STAND, { Head: [-4 + 3 * SIN(t, 1), 8 * s, 4 * s], Spine2: [-2, 4 * s, 0], ...limb(1, { Arm: [-25, 0, -10], ForeArm: [-95, 40, 0] }), ...open(1), ...limb(-1, { Arm: [-20 - 10 * Math.max(0, s), 0, 25 + 15 * Math.max(0, s)], ForeArm: [-45, 0, 0] }), ...open(-1) }) };
});
add(C("sing_mic", "Singing with microphone", "sing", true, 4, ["prop_microphone"]), (t) => {
  const s = SIN(t, 2);
  return { pose: mergePose(STAND, { ...limb(-1, { Arm: [-28, 0, -14], ForeArm: [-125, -25, 0], Hand: [10, 0, 0] }), ...fist(-1), ...limb(1, { Arm: [-25, 0, 30 + 20 * s], ForeArm: [-40, 0, 0] }), ...open(1), Head: [-6, 5 * s, 5 * s], Spine2: [-3, 3 * s, 0] }) };
});
add(C("sing_gesture", "Expressive singing", "sing", true, 4), (t) => {
  const s = SIN(t, 4), k = SIN(t, 2);
  return { pose: mergePose(STAND, { ...both({ Arm: [-30, 0, 35 + 20 * Math.max(0, k)], ForeArm: [-35, 20, 0] }), ...open(1), ...open(-1), Head: [-10, 10 * s, 0], Spine2: [-5, 0, 0], Spine1: [-2, 0, 0] }) };
});

// ---- activities
add(C("guitar_play", "Playing guitar", "activity", true, 2, ["prop_guitar"]), (t) => {
  const strum = SIN(t, 0.5);
  return {
    pose: mergePose(STAND, {
      ...limb(1, { Arm: [-30, 0, 30], ForeArm: [-75, -20, 0], Hand: [0, 0, -20] }), ...hand(1, 55, 30),
      ...limb(-1, { Arm: [-18, 0, -8], ForeArm: [-95 + 12 * strum, 35, 0], Hand: [0, 0, 0] }), ...hand(-1, 40, 20),
      Head: [12, 10, -6 + 3 * SIN(t, 1)], Spine2: [3, 0, 0],
    }),
  };
});
add(C("headphones_listen", "Listening to music", "activity", true, 4, ["prop_headphones"]), (t) => {
  const b = Math.max(0, SIN(t, 0.5));
  return { pose: mergePose(STAND, { Head: [4 + 6 * b, 0, 4 * SIN(t, 2)], Neck: [2 * b, 0, 0], Spine2: [1 * b, 0, 0] }), hips: [0, 0.006 * b, 0] };
});
const LAPTOP_SIT: Pose = { ...SITTING, ...both({ Arm: [12, 0, -8], ForeArm: [-80, -68, 0], Hand: [10, 0, 0] }), Head: [16, 0, 0], Spine2: [5, 0, 0] };
add(C("laptop_type", "Working on a laptop", "activity", true, 2, ["prop_laptop", "prop_seat"]), (t) => ({
  pose: mergePose(STAND, { ...LAPTOP_SIT, ...hand(1, 25 + 15 * Math.max(0, SIN(t, 0.25)), 10), ...hand(-1, 25 + 15 * Math.max(0, SIN(t, 0.25, 0.5)), 10), Head: [16, 3 * SIN(t, 2), 0] }),
  hips: SEAT_DROP,
}));
add(C("laptop_think", "Thinking while working", "activity", true, 4, ["prop_laptop", "prop_seat"]), (t) => ({
  pose: mergePose(STAND, { ...LAPTOP_SIT, ...limb(-1, { Arm: [-34, -40, -32], ForeArm: [-130, -20, 0], Hand: [20, 0, 0] }), ...hand(-1, 55, 20), Head: [6, -8, 6 + 2 * SIN(t, 4)] }),
  hips: SEAT_DROP,
}));
add(C("book_read", "Reading a book", "activity", true, 6, ["prop_book", "prop_seat"]), (t) => {
  // seated in the armchair, the open book on his lap held at its edges; eyes follow the lines, a page turn at ~4.5 s
  const turn = Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 4.2) / 0.8))));
  return {
    pose: mergePose(STAND, {
      ...LAPTOP_SIT,
      ...hand(1, 20, 8), ...hand(-1, 20 + 25 * turn, 8),
      ...limb(-1, { Arm: [12 - 10 * turn, 0, -8], ForeArm: [-80 - 15 * turn, -68 + 20 * turn, 0], Hand: [10, 0, 0] }),
      Head: [22, 4 * Math.sin(t * 1.3), 0], Neck: [4, 0, 0],
    }),
    hips: SEAT_DROP,
  };
});
add(C("coffee_sip", "Drinking coffee", "activity", false, 3.4, ["prop_coffee_cup"]), keyed([
  [0, { ...limb(-1, { Arm: [-15, 0, 4], ForeArm: [-80, 0, 0] }), ...hand(-1, 60, 30) }],
  [1.0, { ...limb(-1, { Arm: [-30, 0, -8], ForeArm: [-140, -20, 0], Hand: [-10, 0, 0] }), ...hand(-1, 60, 30), Head: [-8, 0, 0] }],
  [2.0, { ...limb(-1, { Arm: [-30, 0, -8], ForeArm: [-140, -20, 0], Hand: [-10, 0, 0] }), ...hand(-1, 60, 30), Head: [-12, 0, 0] }],
  [3.4, { ...limb(-1, { Arm: [-15, 0, 4], ForeArm: [-80, 0, 0] }), ...hand(-1, 60, 30) }],
]));
add(C("relax_lean_back", "Relaxing (leaning back)", "activity", true, 4, ["prop_seat"]), (t) => ({
  pose: mergePose(STAND, { ...SITTING, ...both({ UpLeg: [-80, 0, 8], Leg: [60, 0, 0], Arm: [10, 0, -6], ForeArm: [-50, -30, 0], Hand: [-5, 0, 0] }), Spine: [-10, 0, 0], Spine1: [-6 + SIN(t, 4), 0, 0], Head: [-4, 6 * SIN(t, 8), 5] }),
  hips: SEAT_DROP,
}));
add(C("travel_look_map", "Checking the map", "activity", true, 4, ["prop_map"]), (t) => ({
  pose: mergePose(STAND, { ...limb(1, { Arm: [-28, 0, -4], ForeArm: [-70, -25, 0] }), ...hand(1, 30, 10), ...limb(-1, { Arm: [-30, 0, -10], ForeArm: [-75, 25, 0] }), ...hand(-1, 30, 10), Head: [16, 8 * SIN(t, 4), 0] }),
}));
add(C("phone_look", "Looking at the phone", "activity", true, 3, ["prop_phone"]), (t) => ({
  pose: mergePose(STAND, { ...limb(-1, { Arm: [-25, 0, -6], ForeArm: [-105, -30, 0], Hand: [0, 0, 0] }), ...hand(-1, 45, 15), Head: [14, 0, 0], ...hand(1, 20) }),
}));

// ---- companion moment: looking down at the cat beside him
add(C("look_cat", "Looking at the cat", "moment", true, 5, ["prop_cat"]), (t) => ({
  pose: mergePose(STAND, {
    Head: [22 + 3 * SIN(t, 5), 28 + 4 * SIN(t, 5, 0.3), 4], Neck: [6, 8, 0], Spine2: [6, 10, 0], Spine1: [3, 4, 0],
    ...limb(1, { Arm: [-10, 0, 18], ForeArm: [-30, 0, 0] }), ...open(1),
  }),
  hips: [0.01, 0, 0],
}));

// ---- companion moment: the dog standing at his right side
add(C("look_dog", "With the dog", "moment", true, 5, ["prop_dog"]), (t) => ({
  pose: mergePose(STAND, {
    Head: [12 + 3 * SIN(t, 5), -26 - 4 * SIN(t, 5, 0.3), -3], Neck: [4, -8, 0], Spine2: [4, -10, 0], Spine1: [2, -4, 0],
    ...limb(-1, { Arm: [-10, 0, -18], ForeArm: [-30, 0, 0] }), ...open(-1),
  }),
  hips: [-0.01, 0, 0],
}));

export const CLIP_DEFS = defs;
export function buildClips(): { clips: AnimationClip[]; meta: ClipMeta[] } {
  return { clips: defs.map(([m, fn]) => buildClip(m, fn)), meta: defs.map(([m]) => m) };
}

export { ARMS_DOWN };
