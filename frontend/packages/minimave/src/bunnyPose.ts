import { Euler, Quaternion, Vector3, type Bone, type Object3D } from "three";
import type { MorphWeights } from "@smile/character-engine";

/**
 * Body language for the Mini Bunny, added on top of whatever clip is playing: head tilts and nods, ears that perk up,
 * droop or flop, paws to the chest / chin / cheeks / mouth, leaning, slumping, and a few gentle rhythms (a bounce, a
 * sway, a giggle shake, a slow breath).
 *
 * Every pose is a set of rotations in the CHARACTER's own axes (x: the bunny's left, y: up, z: forward), about each
 * bone's own joint. That keeps poses readable no matter how each bone is oriented in the rig. The weights come from
 * the blended expression channels, so poses fade in and out with the face.
 */

type Rot = [number, number, number];
export type BoneName =
  | "Hips" | "Spine" | "Chest" | "Neck" | "Head" | "Ear_L" | "Ear_R"
  | "UpperArm_L" | "Forearm_L" | "Paw_L" | "UpperArm_R" | "Forearm_R" | "Paw_R" | "Tail";
/** Order matters: parents before children. */
const BONES: BoneName[] = ["Hips", "Spine", "Chest", "Neck", "Head", "Ear_L", "Ear_R", "UpperArm_L", "Forearm_L", "Paw_L", "UpperArm_R", "Forearm_R", "Paw_R", "Tail"];

/** Which part of the body a pose moves; arm and body poses step back while a gesture or dance clip moves the body. */
type Group = "head" | "ears" | "arms" | "body";
interface PoseDef {
  group: Group;
  rot: Partial<Record<BoneName, Rot>>;
  /** Hips offset in the character's units (whole-body bob). */
  lift?: number;
}

const D = Math.PI / 180;
const r = (x: number, y: number, z: number): Rot => [x * D, y * D, z * D];

/**
 * Pose library (degrees). Ear_L / UpperArm_L etc. follow the model's bone names; "L" bones sit on the -x side.
 * Tuned by eye on the real model.
 */
export const POSES: Record<string, PoseDef> = {
  headTiltL: { group: "head", rot: { Neck: r(0, 0, 6), Head: r(0, 0, 12) } },
  headTiltR: { group: "head", rot: { Neck: r(0, 0, -6), Head: r(0, 0, -12) } },
  headDown: { group: "head", rot: { Neck: r(8, 0, 0), Head: r(12, 0, 0) } },
  headUp: { group: "head", rot: { Neck: r(-5, 0, 0), Head: r(-10, 0, 0) } },
  headTurnL: { group: "head", rot: { Neck: r(0, -8, 0), Head: r(0, -10, 0) } },
  headTurnR: { group: "head", rot: { Neck: r(0, 8, 0), Head: r(0, 10, 0) } },
  leanFwd: { group: "body", rot: { Spine: r(5, 0, 0), Chest: r(5, 0, 0), Head: r(-3, 0, 0) } },
  leanBack: { group: "body", rot: { Spine: r(-5, 0, 0), Chest: r(-5, 0, 0), Head: r(-4, 0, 0) } },
  slump: { group: "body", rot: { Spine: r(6, 0, 0), Chest: r(8, 0, 0), Neck: r(6, 0, 0) } },
  // ears: L sits at -x; tilting it outward is a positive z turn for R, negative for L
  earsUp: { group: "ears", rot: { Ear_L: r(-4, 0, -10), Ear_R: r(-4, 0, 10) } },
  earsDown: { group: "ears", rot: { Ear_L: r(18, 0, 32), Ear_R: r(18, 0, -32) } },
  earsBack: { group: "ears", rot: { Ear_L: r(-38, 0, 8), Ear_R: r(-38, 0, -8) } },
  earLFlop: { group: "ears", rot: { Ear_L: r(30, 0, 62) } },
  earRFlop: { group: "ears", rot: { Ear_R: r(30, 0, -62) } },
  earLPerk: { group: "ears", rot: { Ear_L: r(-12, 0, -16) } },
  earRPerk: { group: "ears", rot: { Ear_R: r(-12, 0, 16) } },
  // arms (the arms rest angled down and out)
  armsDown: { group: "arms", rot: { UpperArm_L: r(0, 0, 22), UpperArm_R: r(0, 0, -22) } },
  // solved on the real rig so each paw lands on its spot (chest, chin, mouth, cheeks); -x brings an arm forward
  armsChest: { group: "arms", rot: { UpperArm_L: r(-78, 0, 66), Forearm_L: r(-15, 0, 0), UpperArm_R: r(-78, 0, -66), Forearm_R: r(-15, 0, 0) } },
  pawChin: { group: "arms", rot: { UpperArm_R: r(-98, 0, -78), Forearm_R: r(-20, -40, 0) } },
  pawMouth: { group: "arms", rot: { UpperArm_R: r(-102, 0, -80), Forearm_R: r(-38, -10, 0) } },
  pawsCheeks: { group: "arms", rot: { UpperArm_L: r(48, 0, -88), Forearm_L: r(0, 40, 0), UpperArm_R: r(48, 0, 88), Forearm_R: r(0, -40, 0) } },
  armsUp: { group: "arms", rot: { UpperArm_L: r(-20, 0, -62), Forearm_L: r(0, 0, -15), UpperArm_R: r(-20, 0, 62), Forearm_R: r(0, 0, 15) } },
  fists: { group: "arms", rot: { UpperArm_L: r(-15, 0, 26), Forearm_L: r(-25, 0, 0), UpperArm_R: r(-15, 0, -26), Forearm_R: r(-25, 0, 0) } },
  pointFwd: { group: "arms", rot: { UpperArm_R: r(-85, 0, -18) } },
  pawWave: { group: "arms", rot: { UpperArm_R: r(0, 0, 80), Forearm_R: r(0, 0, 30) } },
};

/** Rhythms, as functions of time; their channel weight scales them. */
const OSC: Record<string, (t: number) => { rot: Partial<Record<BoneName, Rot>>; lift?: number; group: Group }> = {
  oscBounce: (t) => ({ group: "body", lift: Math.abs(Math.sin(t * Math.PI * 2.2)) * 0.22, rot: { Ear_L: r(Math.sin(t * 13.8) * 6, 0, 0), Ear_R: r(Math.sin(t * 13.8 + 1) * 6, 0, 0) } }),
  oscBob: (t) => ({ group: "body", lift: Math.abs(Math.sin(t * Math.PI * 1.6)) * 0.08, rot: { Head: r(0, 0, Math.sin(t * Math.PI * 1.6) * 3) } }),
  oscSway: (t) => ({ group: "body", rot: { Spine: r(0, 0, Math.sin(t * 2.1) * 4), Chest: r(0, 0, Math.sin(t * 2.1 - 0.4) * 3), Head: r(0, 0, Math.sin(t * 2.1 - 0.9) * 5) } }),
  oscShake: (t) => ({ group: "body", lift: Math.abs(Math.sin(t * 17)) * 0.04, rot: { Chest: r(Math.sin(t * 17) * 2.5, 0, Math.sin(t * 8.5) * 2), Head: r(Math.sin(t * 17 + 0.5) * 3, 0, 0) } }),
  oscNod: (t) => ({ group: "head", rot: { Head: r(Math.max(0, Math.sin(t * 2.6)) ** 3 * 9, 0, 0) } }),
  oscBreath: (t) => ({ group: "body", rot: { Chest: r(-Math.sin(t * 1.3) * 2.2, 0, 0), Head: r(Math.sin(t * 1.3) * 3, 0, 0) } }),
  oscTremble: (t) => ({ group: "body", rot: { Chest: r(0, 0, Math.sin(t * 31) * 0.9), Head: r(0, Math.sin(t * 29) * 0.8, 0), Ear_L: r(Math.sin(t * 23) * 2, 0, 0), Ear_R: r(Math.sin(t * 23 + 2) * 2, 0, 0) } }),
  oscWag: (t) => ({ group: "body", rot: { Tail: r(0, Math.sin(t * 9) * 18, 0) } }),
  oscEarFlick: (t) => ({ group: "ears", rot: { Ear_L: r(Math.max(0, Math.sin(t * 9)) * 22, 0, 0), Ear_R: r(Math.max(0, Math.sin(t * 9 + 1.6)) * 22, 0, 0) } }),
};

export const POSE_CHANNELS = Object.keys(POSES);
export const OSC_CHANNELS = Object.keys(OSC);

/** Clips during which the bunny's arms and body are free for poses (resting / breathing clips). */
const FREE_CLIPS = /^(idle_breath|idle_casual_forward|idle_pocket_one|listen_nod|talk_gesture|stretch|sitting|sit|laptop_type)$/;

const qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), qd = new Quaternion();
const e = new Euler();

interface Saved {
  base: Quaternion;
  applied: Quaternion;
}

/** Applies poses each frame (after the clip) and undoes them before the next clip frame. */
export class BunnyPose {
  private readonly bones = new Map<BoneName, Bone>();
  private readonly saved = new Map<Bone, Saved>();
  private hipsBase = new Vector3();
  private hipsApplied = new Vector3();
  private hipsSaved = false;
  private readonly sum = new Map<BoneName, Rot>();
  private readonly charQ = new Map<BoneName, Quaternion>();
  /** 1 while the clip leaves the body free, eased towards 0 during gestures and dances. */
  private free = 1;
  /** Overall strength (owner setting "intensity"). */
  intensity = 1;
  /** Extra channels set directly (independent of the face), e.g. a touch reaction or the owner preview. */
  readonly extra: MorphWeights = {};
  /** Body-only override: when set, the expression's pose channels are ignored and these are used. */
  override: MorphWeights | null = null;

  constructor(private readonly root: Object3D) {
    root.traverse((o) => {
      if ((o as Bone).isBone && (BONES as string[]).includes(o.name)) this.bones.set(o.name as BoneName, o as Bone);
    });
    for (const b of BONES) {
      this.sum.set(b, [0, 0, 0]);
      this.charQ.set(b, new Quaternion());
    }
  }

  restore(): void {
    for (const [bone, s] of this.saved) if (bone.quaternion.equals(s.applied)) bone.quaternion.copy(s.base);
    const hips = this.bones.get("Hips");
    if (hips && this.hipsSaved && hips.position.equals(this.hipsApplied)) hips.position.copy(this.hipsBase);
  }

  apply(dt: number, w: MorphWeights, clip: string, time: number, still: boolean): void {
    const wantFree = FREE_CLIPS.test(clip) ? 1 : 0;
    this.free += (wantFree - this.free) * (1 - Math.exp(-dt * 6));
    const groupScale = (g: Group) => (g === "arms" || g === "body" ? this.free : g === "head" ? 0.45 + 0.55 * this.free : 0.6 + 0.4 * this.free) * this.intensity;
    for (const v of this.sum.values()) v[0] = v[1] = v[2] = 0;
    let lift = 0;
    const src = this.override ?? w;
    const add = (rot: Partial<Record<BoneName, Rot>>, k: number) => {
      for (const [b, v] of Object.entries(rot) as [BoneName, Rot][]) {
        const s = this.sum.get(b)!;
        s[0] += v[0] * k;
        s[1] += v[1] * k;
        s[2] += v[2] * k;
      }
    };
    for (const [name, def] of Object.entries(POSES)) {
      const k = Math.min(1.2, (src[name] ?? 0) + (this.extra[name] ?? 0)) * groupScale(def.group);
      if (k > 1e-3) add(def.rot, k);
      if (k > 1e-3 && def.lift) lift += def.lift * k;
    }
    if (!still) {
      for (const [name, fn] of Object.entries(OSC)) {
        const k0 = Math.min(1.2, (src[name] ?? 0) + (this.extra[name] ?? 0));
        if (k0 < 1e-3) continue;
        const o = fn(time);
        const k = k0 * groupScale(o.group);
        add(o.rot, k);
        if (o.lift) lift += o.lift * k;
      }
    }
    // character-space rotation about each joint: local' = P⁻¹ · R · P · local, with P the parent's character rotation
    const rootInv = this.root.getWorldQuaternion(qc).invert();
    for (const name of BONES) {
      const bone = this.bones.get(name);
      if (!bone) continue;
      const parentName = bone.parent?.name as BoneName | undefined;
      const P = parentName && this.charQ.has(parentName) && this.bones.get(parentName) === bone.parent
        ? qa.copy(this.charQ.get(parentName)!)
        : bone.parent ? bone.parent.getWorldQuaternion(qa).premultiply(rootInv) : qa.identity();
      const s = this.sum.get(name)!;
      if (Math.abs(s[0]) + Math.abs(s[1]) + Math.abs(s[2]) > 1e-5) {
        let sv = this.saved.get(bone);
        if (!sv) this.saved.set(bone, (sv = { base: new Quaternion(), applied: new Quaternion() }));
        sv.base.copy(bone.quaternion);
        const R = qb.setFromEuler(e.set(s[0], s[1], s[2], "YXZ"));
        bone.quaternion.premultiply(P).premultiply(R).premultiply(qd.copy(P).invert());
        sv.applied.copy(bone.quaternion);
      } else this.saved.delete(bone);
      this.charQ.get(name)!.copy(P).multiply(bone.quaternion);
    }
    const hips = this.bones.get("Hips");
    if (hips) {
      if (lift > 1e-4) {
        this.hipsBase.copy(hips.position);
        hips.position.y += lift;
        this.hipsApplied.copy(hips.position);
        this.hipsSaved = true;
      } else this.hipsSaved = false;
    }
  }

  dispose(): void {
    this.restore();
    this.saved.clear();
  }
}
