/**
 * PoseRig — authors poses directly on Mini Mave's Character Creator skeleton (no retargeting).
 *
 * Why: the old library was authored on a toy rig and retargeted by bone *direction* only, which loses
 * twist — wrists, palms and fingers landed in arbitrary orientations. Here every pose is solved on the
 * real skeleton:
 *  - FK body rotations are "body-frame" deltas: Euler degrees about the character's own axes as they
 *    were in the rest pose (+X = his left, +Y = up, +Z = forward; order YXZ), propagated down the chain:
 *    local' = (P_rest⁻¹ · E · P_rest) · L_rest, with P_rest the parent's rest world rotation.
 *  - Arms and legs are two-bone IK with a pole (elbow/knee) and a full orientation solve (direction +
 *    hinge plane), so the elbow and knee always bend on their real hinge.
 *  - Hands are oriented by "fingers point here / palm faces there"; the wrist twist is spread along the
 *    CC forearm twist bones so the forearm skin doesn't candy-wrap.
 *  - Fingers curl about their real hinge axes (measured from the rest hand), five fingers × 3 joints.
 *  - Targets can be given relative to bones or measured landmarks (chin, mouth, forehead, chest …), so a
 *    hand placed "under the chin" stays under the chin when the head moves.
 *  - Feet stay planted (IK) unless a clip moves them, so weight shifts bend the knees instead of sliding.
 */
import { AnimationClip, AnimationMixer, Euler, Matrix3, Matrix4, Mesh, Quaternion, QuaternionKeyframeTrack, Raycaster, Vector3, VectorKeyframeTrack, BufferGeometry, Float32BufferAttribute, type Bone, type Object3D, type SkinnedMesh } from "three";

export type V3 = [number, number, number];
export type Side = 1 | -1; // 1 = character's left (+X), -1 = his right
export type Finger = "Index" | "Middle" | "Ring" | "Pinky";
export const FINGERS: Finger[] = ["Index", "Middle", "Ring", "Pinky"];
const DEG = Math.PI / 180;
export const SN = (s: Side) => (s === 1 ? "Left" : "Right");

/** A point: absolute world [x,y,z], or an offset (metres, body axes) from a bone or landmark ("lm:chin"). */
export type Ref = V3 | { at: string; off?: V3 };
/** A direction: world [x,y,z], or a body-axis direction carried by a bone's rotation. */
export type DirRef = V3 | { in: string; dir: V3 };

export interface HandSpec {
  /** Base curl for the four fingers (deg, + toward the palm). */
  curl?: number;
  /** Per-finger curl (deg) or per-segment [base, middle, tip]. */
  fingers?: Partial<Record<Finger, number | V3>>;
  /** Fan the fingers apart (deg). */
  spread?: number;
  /** Thumb: curl (bend into the palm), across (sweep over the palm toward the little finger), lift (away from the palm). */
  thumb?: { curl?: number; across?: number; lift?: number };
}

export interface ArmSpec {
  wrist: Ref;
  /** Where the elbow points (pole). Default: down, back and out. */
  elbow?: Ref;
  /** Direction the fingers point. Default: continue the forearm. */
  fingers?: DirRef;
  /** Direction the palm faces. Default: toward the body midline. */
  palm?: DirRef;
  /** Allow the wrist inside the torso keep-out (hand on chest, arms crossed). */
  contact?: boolean;
  /** Auto shrug/protract the shoulder when reaching (0..1, default 1). */
  shoulder?: number;
  /** Blend toward another arm spec (0 = this, 1 = `to`): positions lerp, hand directions slerp. */
  blend?: { to: ArmSpec; u: number };
}

export interface LegSpec {
  /** Ankle (Foot bone) target. Default: rest position (planted). */
  foot?: Ref;
  /** Offset added to the target (metres, world). */
  move?: V3;
  /** Knee pole. Default: in front of the knee. */
  knee?: Ref;
  /** Foot rotation (body-frame deg): pitch (+ toes down), yaw, roll. */
  footRot?: V3;
  /** Toe bend (deg, + toes up relative to the foot, for heel-raise). */
  toe?: number;
}

interface Rest {
  lq: Quaternion;
  lp: Vector3;
  wq: Quaternion;
  wp: Vector3;
  pwq: Quaternion;
  /** rest world matrix (for attaching props in rest-pose coordinates) */
  wm: Matrix4;
}

interface Landmark {
  bone: string;
  off: Vector3;
}

interface HandFrame {
  f0: Vector3; // finger direction (rest world)
  p0: Vector3; // palm normal (rest world)
  a0: Vector3; // across, little finger → index (rest world)
  basis0Inv: Quaternion;
  curlAxis: Record<string, Vector3>;
  spreadAxis: Record<string, Vector3>;
  thumbAcross: Vector3;
}

const _q1 = new Quaternion(), _q2 = new Quaternion(), _q3 = new Quaternion();
const _v1 = new Vector3(), _v2 = new Vector3(), _s = new Vector3();
const _m = new Matrix4();

function basisQ(dir: Vector3, n: Vector3): Quaternion {
  const x = dir.clone().normalize();
  const y = n.clone().addScaledVector(x, -n.dot(x)).normalize();
  const z = new Vector3().crossVectors(x, y);
  return new Quaternion().setFromRotationMatrix(_m.makeBasis(x, y, z));
}

/** Bones a clip keys (everything that moves for the body; face is morph-driven). */
const SKIP = /^CC_Base_(Facial|Jaw|Teeth|Tongue|UpperJaw|L_Eye|R_Eye|.*Toe1$|.*Breast|.*ShareBone|BoneRoot|.*RibsTwist)/;

export class PoseRig {
  readonly bones: Record<string, Bone> = {};
  readonly rest: Record<string, Rest> = {};
  readonly driven: string[] = [];
  readonly landmarks: Record<string, Landmark> = {};
  readonly hand: Record<string, HandFrame> = {};
  readonly len: Record<string, number> = {};
  readonly root: Object3D;
  private rootBone: Bone;
  private hipsParentInv = new Matrix3();
  private order: string[] = [];

  // per-sample intent
  private delta: Record<string, Quaternion> = {};
  private hipsOff = new Vector3();
  private arms: Partial<Record<Side, ArmSpec>> = {};
  private legs: Partial<Record<Side, LegSpec>> = {};
  private hands: Partial<Record<Side, HandSpec>> = {};
  private extra: (() => void)[] = [];
  private lastTwist: Partial<Record<Side, number>> = {};
  /** Previous hinge-plane normal per limb: limits how fast the elbow/knee plane may turn (no flips). */
  private lastPlane: Record<string, Vector3> = {};
  /** Dev: when set, solver internals are recorded here. */
  debug: Record<string, unknown>[] | null = null;
  /** Duration of the clip being built (lets loops fit their cycles to it). */
  clipDuration = 1;

  constructor(root: Object3D) {
    this.root = root;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!(o as Bone).isBone) return;
      const b = o as Bone;
      this.bones[b.name] = b;
      this.order.push(b.name);
      const wp = new Vector3(), wq = new Quaternion();
      b.matrixWorld.decompose(wp, wq, _s);
      const pwq = new Quaternion();
      if (b.parent) b.parent.matrixWorld.decompose(_v1, pwq, _s);
      this.rest[b.name] = { lq: b.quaternion.clone(), lp: b.position.clone(), wq, wp, pwq, wm: b.matrixWorld.clone() };
      if (!SKIP.test(b.name)) this.driven.push(b.name);
    });
    const hips = this.bones["Hips"];
    this.rootBone = (hips.parent as Bone) ?? hips;
    this.hipsParentInv.setFromMatrix4(hips.parent!.matrixWorld).invert();
    const L = (a: string, b: string) => this.rest[a].wp.distanceTo(this.rest[b].wp);
    for (const s of [1, -1] as Side[]) {
      const n = SN(s);
      this.len[`${n}Upper`] = L(`${n}Arm`, `${n}ForeArm`);
      this.len[`${n}Fore`] = L(`${n}ForeArm`, `${n}Hand`);
      this.len[`${n}Thigh`] = L(`${n}UpLeg`, `${n}Leg`);
      this.len[`${n}Shin`] = L(`${n}Leg`, `${n}Foot`);
      this.hand[n] = this.measureHand(s);
    }
  }

  // ------------------------------------------------------------------ rest-pose measurements

  private measureHand(s: Side): HandFrame {
    const n = SN(s);
    const R = (b: string) => this.rest[`${n}${b}`].wp;
    const f0 = R("HandMiddle1").clone().sub(R("Hand")).normalize();
    const a0 = R("HandIndex1").clone().sub(R("HandPinky1")).normalize();
    a0.addScaledVector(f0, -a0.dot(f0)).normalize();
    let p0 = new Vector3().crossVectors(f0, a0).normalize();
    // the palm is the side the resting fingers curl toward
    const tip = R("HandMiddle3").clone().sub(R("HandMiddle1"));
    if (tip.dot(p0) < 0) p0.negate();
    // thumb sits on the palm side in a relaxed hand: cross-check
    const th = R("HandThumb2").clone().sub(R("Hand"));
    if (Math.abs(tip.dot(p0)) < 0.002 && th.dot(p0) < 0) p0 = p0.negate();
    const curlAxis: Record<string, Vector3> = {};
    const spreadAxis: Record<string, Vector3> = {};
    for (const f of [...FINGERS, "Thumb"]) {
      for (let i = 1; i <= 3; i++) {
        const name = `${n}Hand${f}${i}`;
        const child = i < 3 ? `${n}Hand${f}${i + 1}` : null;
        const d = child ? this.rest[child].wp.clone().sub(this.rest[name].wp).normalize() : this.rest[name].wp.clone().sub(this.rest[`${n}Hand${f}${i - 1}`].wp).normalize();
        // rotating d about (d × p0) moves it toward the palm
        curlAxis[name] = new Vector3().crossVectors(d, p0).normalize();
        // rotating about ±p0 fans toward the index side
        const fan = new Vector3().crossVectors(p0, d);
        spreadAxis[name] = p0.clone().multiplyScalar(fan.dot(a0) >= 0 ? 1 : -1);
      }
    }
    const t1 = R("HandThumb2").clone().sub(R("HandThumb1")).normalize();
    const thumbAcross = new Vector3().crossVectors(t1, a0.clone().negate()).normalize();
    const basis0Inv = basisQ(f0, p0).invert();
    return { f0, p0, a0, basis0Inv, curlAxis, spreadAxis, thumbAcross };
  }

  /**
   * Contact landmarks measured from the real meshes in the rest pose (rays against a skinned snapshot):
   * face profile (forehead, nose tip, mouth, chin), ears, crown, chest and belly fronts.
   */
  measureLandmarks(meshes: SkinnedMesh[]): void {
    // skinned snapshot: plain geometry with rest-pose world positions (fast to raycast)
    const snaps: Mesh[] = [];
    for (const sm of meshes) {
      const pos = sm.geometry.getAttribute("position");
      const out = new Float32Array(pos.count * 3);
      const v = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        sm.getVertexPosition(i, v);
        v.applyMatrix4(sm.matrixWorld);
        out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(out, 3));
      if (sm.geometry.index) g.setIndex(sm.geometry.index);
      const m = new Mesh(g);
      m.updateMatrixWorld(true);
      (m as unknown as { _body: boolean })._body = /Body/.test(sm.name);
      snaps.push(m);
    }
    const body = snaps.filter((m) => (m as unknown as { _body: boolean })._body);
    const ray = new Raycaster();
    const hit = (from: Vector3, dir: Vector3, set: Mesh[]) => {
      ray.set(from, dir.clone().normalize());
      return ray.intersectObjects(set, false)[0]?.point ?? null;
    };
    const eyeL = this.bones["CC_Base_L_Eye"], eyeR = this.bones["CC_Base_R_Eye"];
    const head = this.rest["Head"].wp;
    const eye = eyeL && eyeR ? this.rest[eyeL.name].wp.clone().add(this.rest[eyeR.name].wp).multiplyScalar(0.5) : head.clone().add(new Vector3(0, 0.09, 0.08));
    const prof: { y: number; z: number }[] = [];
    for (let y = eye.y + 0.09; y >= eye.y - 0.17; y -= 0.003) {
      const p = hit(new Vector3(0, y, eye.z + 0.5), new Vector3(0, 0, -1), body);
      if (p) prof.push({ y, z: p.z });
    }
    const best = (lo: number, hi: number) => prof.filter((p) => p.y >= eye.y + lo && p.y <= eye.y + hi).sort((a, b) => b.z - a.z)[0];
    const nose = best(-0.07, -0.015) ?? { y: eye.y - 0.045, z: eye.z + 0.03 };
    const chin = best(-0.17, nose.y - eye.y - 0.06) ?? { y: eye.y - 0.115, z: eye.z };
    const mouthBand = prof.filter((p) => p.y < nose.y - 0.018 && p.y > chin.y + 0.025);
    const mouth = mouthBand.sort((a, b) => b.z - a.z)[0] ?? { y: (nose.y + chin.y) / 2, z: (nose.z + chin.z) / 2 - 0.01 };
    const fore = prof.filter((p) => p.y > eye.y + 0.04 && p.y < eye.y + 0.07).sort((a, b) => b.z - a.z)[0] ?? { y: eye.y + 0.055, z: eye.z + 0.005 };
    const set = (name: string, bone: string, p: Vector3) => (this.landmarks[name] = { bone, off: p.clone().sub(this.rest[bone].wp) });
    set("nose", "Head", new Vector3(0, nose.y, nose.z));
    set("mouth", "Head", new Vector3(0, mouth.y, mouth.z));
    set("chin", "Head", new Vector3(0, chin.y, chin.z));
    // under the chin: a little below and behind the chin point (where knuckles rest when thinking)
    set("underChin", "Head", new Vector3(0, chin.y - 0.03, chin.z - 0.035));
    set("forehead", "Head", new Vector3(0, fore.y, fore.z));
    set("eyes", "Head", eye.clone());
    for (const s of [1, -1] as Side[]) {
      const p = hit(new Vector3(s * 0.4, eye.y - 0.02, eye.z - 0.085), new Vector3(-s, 0, 0), body) ?? new Vector3(s * 0.075, eye.y - 0.02, eye.z - 0.085);
      set(s === 1 ? "earL" : "earR", "Head", p);
    }
    const crown = hit(new Vector3(0, eye.y + 0.5, eye.z - 0.06), new Vector3(0, -1, 0), body) ?? new Vector3(0, eye.y + 0.11, eye.z - 0.06);
    set("crown", "Head", crown);
    const sp2 = this.rest["Spine2"].wp, sp1 = this.rest["Spine1"].wp, hips = this.rest["Hips"].wp;
    const chestY = sp2.y + 0.04;
    const chest = hit(new Vector3(0, chestY, sp2.z + 0.6), new Vector3(0, 0, -1), snaps) ?? new Vector3(0, chestY, sp2.z + 0.11);
    set("chest", "Spine2", chest);
    for (const s of [1, -1] as Side[]) {
      const hc = hit(new Vector3(s * 0.09, chestY, sp2.z + 0.6), new Vector3(0, 0, -1), snaps) ?? new Vector3(s * 0.09, chestY, chest.z - 0.01);
      set(s === 1 ? "heartL" : "heartR", "Spine2", hc);
    }
    const bellyY = (sp1.y + hips.y) / 2;
    const belly = hit(new Vector3(0, bellyY, hips.z + 0.6), new Vector3(0, 0, -1), snaps) ?? new Vector3(0, bellyY, hips.z + 0.12);
    set("belly", "Spine", belly);
    for (const g of snaps) g.geometry.dispose();
  }

  // ------------------------------------------------------------------ helpers

  wq(name: string, out = new Quaternion()): Quaternion {
    this.bones[name].matrixWorld.decompose(_v2, out, _s);
    return out;
  }
  wp(name: string, out = new Vector3()): Vector3 {
    return out.setFromMatrixPosition(this.bones[name].matrixWorld);
  }
  /** Rotation a bone has made relative to its rest (world). */
  dq(name: string, out = new Quaternion()): Quaternion {
    return this.wq(name, out).multiply(_q3.copy(this.rest[name].wq).invert());
  }
  resolve(r: Ref): Vector3 {
    if (Array.isArray(r)) return new Vector3(r[0], r[1], r[2]);
    const lm = r.at.startsWith("lm:") ? this.landmarks[r.at.slice(3)] : null;
    const bone = lm ? lm.bone : r.at;
    const off = new Vector3();
    if (lm) off.copy(lm.off);
    if (r.off) off.add(new Vector3(r.off[0], r.off[1], r.off[2]));
    return this.wp(bone).add(off.applyQuaternion(this.dq(bone)));
  }
  resolveDir(d: DirRef): Vector3 {
    if (Array.isArray(d)) return new Vector3(d[0], d[1], d[2]).normalize();
    return new Vector3(d.dir[0], d.dir[1], d.dir[2]).applyQuaternion(this.dq(d.in)).normalize();
  }

  // ------------------------------------------------------------------ authoring API (per sample)

  begin(): void {
    this.delta = {};
    this.hipsOff.set(0, 0, 0);
    this.arms = {};
    this.legs = {};
    this.hands = {};
    this.extra = [];
  }

  /** Body-frame rotation (deg) on one bone, composed after any earlier rotation this sample. */
  rot(name: string, r: V3): this {
    if (!this.bones[name]) return this;
    const e = new Quaternion().setFromEuler(new Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG, "YXZ"));
    this.delta[name] = this.delta[name] ? e.multiply(this.delta[name]) : e;
    return this;
  }
  /** Hips: translation (metres, world) and rotation (deg). */
  hips(pos?: V3, r?: V3): this {
    if (pos) this.hipsOff.set(pos[0], pos[1], pos[2]);
    if (r) this.rot("Hips", r);
    return this;
  }
  /** Bend/turn the spine, spread over the three spine bones. */
  spine(r: V3, w: V3 = [0.3, 0.35, 0.35]): this {
    ["Spine", "Spine1", "Spine2"].forEach((b, i) => this.rot(b, [r[0] * w[i], r[1] * w[i], r[2] * w[i]]));
    return this;
  }
  /** Head direction spread over neck (35 %) and head (65 %). */
  look(r: V3): this {
    this.rot("Neck", [r[0] * 0.35, r[1] * 0.35, r[2] * 0.35]);
    this.rot("Head", [r[0] * 0.65, r[1] * 0.65, r[2] * 0.65]);
    return this;
  }
  /** Clavicle: elevate (+) / depress and protract (+) / retract (deg). */
  shoulder(s: Side, up: number, fwd = 0): this {
    return this.rot(`${SN(s)}Shoulder`, [0, -s * fwd, s * up]);
  }
  arm(s: Side, spec: ArmSpec): this {
    this.arms[s] = spec;
    return this;
  }
  leg(s: Side, spec: LegSpec): this {
    this.legs[s] = { ...this.legs[s], ...spec };
    return this;
  }
  fingers(s: Side, spec: HandSpec): this {
    this.hands[s] = spec;
    return this;
  }
  /** Run custom code after the solve (e.g. extra bone tweaks). */
  after(fn: () => void): this {
    this.extra.push(fn);
    return this;
  }

  /** Shoulder position (world, current). */
  shoulderPos(s: Side): Vector3 {
    return this.wp(`${SN(s)}Arm`);
  }

  // ------------------------------------------------------------------ solve

  private writeFK(names: string[] = this.order): void {
    for (const n of names) {
      const b = this.bones[n];
      const r = this.rest[n];
      const d = this.delta[n];
      if (d) b.quaternion.copy(r.pwq).invert().multiply(d).multiply(r.pwq).multiply(r.lq);
      else b.quaternion.copy(r.lq);
      b.position.copy(r.lp);
    }
    const hips = this.bones["Hips"];
    hips.position.add(this.hipsOff.clone().applyMatrix3(this.hipsParentInv));
  }

  private setWorld(name: string, w: Quaternion): void {
    const b = this.bones[name];
    const parentQ = _q1;
    b.parent!.matrixWorld.decompose(_v2, parentQ, _s);
    b.quaternion.copy(parentQ.invert().multiply(w));
    b.updateMatrixWorld(true);
  }

  private twoBone(upper: string, lower: string, end: string, T: Vector3, P: Vector3, restPole: Vector3): { E: Vector3; T: Vector3 } {
    const S = this.wp(upper);
    const a = this.rest[upper].wp.distanceTo(this.rest[lower].wp);
    const b = this.rest[lower].wp.distanceTo(this.rest[end].wp);
    const toT = T.clone().sub(S);
    let d = toT.length();
    const dClamped = Math.min(Math.max(d, Math.abs(a - b) + 0.01), (a + b) * 0.9995);
    const axis = d > 1e-6 ? toT.divideScalar(d) : new Vector3(0, -1, 0);
    d = dClamped;
    const Tc = S.clone().addScaledVector(axis, d);
    const cosA = (a * a + d * d - b * b) / (2 * a * d);
    const along = a * cosA;
    const h = Math.sqrt(Math.max(0, a * a - along * along));
    const pv = P.clone().sub(S);
    pv.addScaledVector(axis, -pv.dot(axis));
    if (pv.lengthSq() < 1e-8) pv.set(0, 0, -1).addScaledVector(axis, -axis.z);
    pv.normalize();
    const E = S.clone().addScaledVector(axis, along).addScaledVector(pv, h);
    // rest frame of the same construction
    const S0 = this.rest[upper].wp, E0 = this.rest[lower].wp, T0 = this.rest[end].wp;
    const n0 = new Vector3().crossVectors(T0.clone().sub(S0), restPole.clone().sub(S0)).normalize();
    const n = new Vector3().crossVectors(Tc.clone().sub(S), P.clone().sub(S));
    const prevN = this.lastPlane[upper];
    if (n.lengthSq() < 1e-10) n.copy(prevN ?? n0);
    n.normalize();
    if (prevN) {
      // the pole crossing the shoulder→wrist line would flip the elbow 180° in one frame: turn at most 12°/sample
      const ang = prevN.angleTo(n);
      const max = (12 * Math.PI) / 180;
      if (ang > max) {
        const ax = new Vector3().crossVectors(prevN, n);
        if (ax.lengthSq() < 1e-10) ax.copy(Tc.clone().sub(S)).normalize();
        else ax.normalize();
        n.copy(prevN).applyAxisAngle(ax, max);
      }
      // keep it perpendicular to the current limb axis
      const axis = Tc.clone().sub(S).normalize();
      n.addScaledVector(axis, -n.dot(axis)).normalize();
    }
    this.lastPlane[upper] = n.clone();
    if (this.debug) this.debug.push({ upper, n: n.toArray(), pole: P.toArray(), T: Tc.toArray(), S: S.toArray() });
    // the elbow/knee point must lie in that (possibly limited) plane
    const inPlane = new Vector3().crossVectors(n, axis).normalize();
    E.copy(S).addScaledVector(axis, along).addScaledVector(inPlane, h);
    const d0u = E0.clone().sub(S0), du = E.clone().sub(S);
    const Ru = basisQ(du, n).multiply(basisQ(d0u, n0).invert());
    this.setWorld(upper, Ru.multiply(this.rest[upper].wq.clone()));
    const d0l = T0.clone().sub(E0), dl = Tc.clone().sub(E);
    const Rl = basisQ(dl, n).multiply(basisQ(d0l, n0).invert());
    this.setWorld(lower, Rl.multiply(this.rest[lower].wq.clone()));
    return { E, T: Tc };
  }

  private solveLeg(s: Side): void {
    const n = SN(s);
    const spec = this.legs[s] ?? {};
    const T = spec.foot ? this.resolve(spec.foot) : this.rest[`${n}Foot`].wp.clone();
    if (spec.move) T.add(new Vector3(...spec.move));
    const kneeRest = this.rest[`${n}Leg`].wp;
    const restPole = kneeRest.clone().add(new Vector3(s * 0.04, 0, 0.6));
    const hipYaw = this.dq("Hips");
    const P = spec.knee ? this.resolve(spec.knee) : this.wp(`${n}Leg`).add(new Vector3(s * 0.04, 0, 0.6).applyQuaternion(hipYaw));
    this.twoBone(`${n}UpLeg`, `${n}Leg`, `${n}Foot`, T, P, restPole);
    // foot: flat on the floor (rest world rotation) unless rotated
    const fr = spec.footRot ?? [0, 0, 0];
    const e = new Quaternion().setFromEuler(new Euler(fr[0] * DEG, fr[1] * DEG, fr[2] * DEG, "YXZ"));
    this.setWorld(`${n}Foot`, e.clone().multiply(this.rest[`${n}Foot`].wq));
    if (this.bones[`${n}ToeBase`] && spec.toe) {
      // toes bend up about the foot's own side axis (rest-world X carried by the foot rotation)
      const ax = new Vector3(1, 0, 0).applyQuaternion(e);
      const tq = new Quaternion().setFromAxisAngle(ax, -spec.toe * DEG);
      this.setWorld(`${n}ToeBase`, tq.multiply(e).multiply(this.rest[`${n}ToeBase`].wq));
    }
  }

  /** Torso keep-out (chest-frame ellipsoid) so hands never pass through the body. */
  private keepOut(T: Vector3): Vector3 {
    const c = this.resolve({ at: "Spine1", off: [0, 0.02, 0.0] });
    const q = this.dq("Spine1");
    const local = T.clone().sub(c).applyQuaternion(q.clone().invert());
    const r = new Vector3(0.2, 0.36, 0.15);
    const k = Math.hypot(local.x / r.x, local.y / r.y, local.z / r.z);
    if (k >= 1) return T;
    local.multiplyScalar(1.02 / Math.max(k, 1e-3));
    return local.applyQuaternion(q).add(c);
  }

  /** Resolve an arm spec (and any nested blend) to positions; the wrist blends along an arc about the shoulder. */
  private armTargets(s: Side, spec: ArmSpec, S: Vector3, defPole: Vector3): { T: Vector3; P: Vector3; contact: boolean; shoulder: number } {
    const own = {
      T: this.resolve(spec.wrist),
      P: spec.elbow ? this.resolve(spec.elbow) : defPole.clone(),
      contact: Boolean(spec.contact),
      shoulder: spec.shoulder ?? 1,
    };
    const bl = spec.blend;
    if (!bl || bl.u <= 1e-4) return own;
    const other = this.armTargets(s, bl.to, S, defPole);
    const u = Math.min(1, bl.u);
    const va = own.T.clone().sub(S), vb = other.T.clone().sub(S);
    const la = va.length(), lb = vb.length();
    va.normalize();
    vb.normalize();
    const arc = (a: Vector3, b: Vector3, k: number) => a.clone().applyQuaternion(new Quaternion().slerp(new Quaternion().setFromUnitVectors(a, b), k));
    let dir: Vector3;
    if (va.angleTo(vb) > (100 * Math.PI) / 180) {
      // big reaches (down ↔ overhead, side ↔ across) travel out to the side and front, like a real arm raise —
      // never the ambiguous shortest arc through the body
      const pref = new Vector3(s * 0.75, 0, 0.65).applyQuaternion(this.dq("Spine2"));
      const way = va.clone().add(vb);
      way.addScaledVector(pref, Math.max(0, 1.2 - way.dot(pref))).normalize();
      dir = u < 0.5 ? arc(va, way, u * 2) : arc(way, vb, u * 2 - 1);
    } else dir = arc(va, vb, u);
    return {
      T: S.clone().addScaledVector(dir, la + (lb - la) * u),
      P: own.P.lerp(other.P, u),
      contact: own.contact || other.contact,
      shoulder: own.shoulder + (other.shoulder - own.shoulder) * u,
    };
  }

  /** Hand world orientation for a spec (and nested blends), slerped as rotations so it never flips. */
  private handOrientation(s: Side, spec: ArmSpec, def: Quaternion): Quaternion {
    const n = SN(s);
    const hf = this.hand[n];
    let q = def.clone();
    if (spec.fingers || spec.palm) {
      const fd = spec.fingers ? this.resolveDir(spec.fingers) : hf.f0.clone().applyQuaternion(def.clone().multiply(this.rest[`${n}Hand`].wq.clone().invert()));
      const pd = spec.palm ? this.resolveDir(spec.palm) : hf.p0.clone().applyQuaternion(def.clone().multiply(this.rest[`${n}Hand`].wq.clone().invert()));
      pd.addScaledVector(fd, -pd.dot(fd));
      if (pd.lengthSq() < 1e-6) pd.copy(hf.p0);
      q = basisQ(fd, pd).multiply(hf.basis0Inv).multiply(this.rest[`${n}Hand`].wq.clone());
    }
    const bl = spec.blend;
    if (!bl || bl.u <= 1e-4) return q;
    const other = this.handOrientation(s, bl.to, def);
    const u = Math.min(1, bl.u);
    // near-opposite orientations make "shortest path" ambiguous (the hand could flip mid-blend):
    // route through the forearm-following orientation, which is how a real wrist travels as the arm moves
    if (q.angleTo(other) > (120 * Math.PI) / 180) {
      return u < 0.5 ? q.slerp(def, u * 2) : def.clone().slerp(other, u * 2 - 1);
    }
    return q.slerp(other, u);
  }

  private solveArm(s: Side): void {
    const n = SN(s);
    const spec = this.arms[s];
    if (!spec) return;
    let S = this.shoulderPos(s);
    let chestQ = this.dq("Spine2");
    let defPole = S.clone().add(new Vector3(s * 0.22, -0.32, -0.32).applyQuaternion(chestQ));
    let tg = this.armTargets(s, spec, S, defPole);
    let T = tg.contact ? tg.T : this.keepOut(tg.T);
    // shoulder follows big reaches (elevation for overhead, protraction for forward)
    const k = tg.shoulder;
    if (k > 0) {
      const v = T.clone().sub(S).applyQuaternion(chestQ.clone().invert());
      const elev = Math.atan2(v.y, Math.hypot(v.x, v.z)) / DEG;
      const up = Math.min(22, Math.max(0, (elev + 10) * 0.28)) * k;
      const fwd = Math.min(12, Math.max(-4, (v.z / Math.max(0.05, v.length())) * 12)) * k;
      if (up > 0.01 || Math.abs(fwd) > 0.01) {
        this.shoulder(s, up, fwd);
        this.writeFK([`${n}Shoulder`]);
        this.bones[`${n}Shoulder`].updateMatrixWorld(true);
        S = this.shoulderPos(s);
        chestQ = this.dq("Spine2");
        defPole = S.clone().add(new Vector3(s * 0.22, -0.32, -0.32).applyQuaternion(chestQ));
        tg = this.armTargets(s, spec, S, defPole);
        T = tg.contact ? tg.T : this.keepOut(tg.T);
      }
    }
    const restPole = this.rest[`${n}ForeArm`].wp.clone().add(new Vector3(0, -0.05, -0.4));
    const { T: Tc } = this.twoBone(`${n}Arm`, `${n}ForeArm`, `${n}Hand`, T, tg.P, restPole);
    // default hand: carried rigidly by the forearm (rest wrist relation) — always continuous, never degenerate
    void Tc;
    const def = this.wq(`${n}ForeArm`).multiply(this.rest[`${n}ForeArm`].wq.clone().invert()).multiply(this.rest[`${n}Hand`].wq);
    this.setWorld(`${n}Hand`, this.handOrientation(s, spec, def));
    this.spreadTwist(s);
  }

  /** Spread the wrist twist over the CC forearm twist bones (fraction by position along the forearm). */
  private spreadTwist(s: Side): void {
    const n = SN(s);
    const L = s === 1 ? "L" : "R";
    const hand = this.bones[`${n}Hand`];
    const fa = `${n}ForeArm`;
    const rel = hand.quaternion.clone().multiply(this.rest[`${n}Hand`].lq.clone().invert());
    if (rel.w < 0) rel.set(-rel.x, -rel.y, -rel.z, -rel.w); // q and −q are the same rotation: use the short one
    const axis = this.rest[`${n}Hand`].lp.clone().normalize();
    const proj = new Vector3(rel.x, rel.y, rel.z).projectOnVector(axis);
    let ang = 2 * Math.atan2(proj.dot(axis), rel.w); // signed twist about the forearm axis
    const prev = this.lastTwist[s];
    if (prev !== undefined) {
      while (ang - prev > Math.PI) ang -= 2 * Math.PI;
      while (ang - prev < -Math.PI) ang += 2 * Math.PI;
    }
    // anatomical range: the forearm skin can carry about ±110° of pronation/supination; the hand keeps the rest
    ang = Math.max(-1.9, Math.min(1.9, ang));
    this.lastTwist[s] = ang;
    const total = this.rest[fa].wp.distanceTo(this.rest[`${n}Hand`].wp);
    for (const tw of [`CC_Base_${L}_ForearmTwist01`, `CC_Base_${L}_ForearmTwist02`]) {
      const b = this.bones[tw];
      if (!b) continue;
      const frac = Math.max(0.15, Math.min(1, this.rest[fa].wp.distanceTo(this.rest[tw].wp) / total));
      const part = new Quaternion().setFromAxisAngle(axis, ang * frac);
      b.quaternion.copy(part.multiply(this.rest[tw].lq));
      b.updateMatrixWorld(true);
    }
  }

  private solveFingers(s: Side): void {
    const n = SN(s);
    const spec: HandSpec = this.hands[s] ?? { curl: 18, thumb: { curl: 12 } };
    const hf = this.hand[n];
    const base = spec.curl ?? 18;
    const seg: V3 = [0.8, 1.1, 0.75];
    const spreadW: Record<Finger, number> = { Index: 1, Middle: 0.15, Ring: -0.6, Pinky: -1.15 };
    for (const f of FINGERS) {
      const v = spec.fingers?.[f];
      const c: V3 = v === undefined ? [base * seg[0], base * seg[1], base * seg[2]] : typeof v === "number" ? [v * seg[0], v * seg[1], v * seg[2]] : v;
      for (let i = 1; i <= 3; i++) {
        const name = `${n}Hand${f}${i}`;
        let e = new Quaternion().setFromAxisAngle(hf.curlAxis[name], c[i - 1] * DEG);
        if (i === 1 && spec.spread) e = new Quaternion().setFromAxisAngle(hf.spreadAxis[name], spec.spread * spreadW[f] * DEG).multiply(e);
        this.delta[name] = e;
      }
    }
    const th = spec.thumb ?? { curl: 12 };
    const tc = th.curl ?? 12;
    for (let i = 1; i <= 3; i++) {
      const name = `${n}HandThumb${i}`;
      let e = new Quaternion().setFromAxisAngle(hf.curlAxis[name], tc * [0.25, 0.8, 1][i - 1] * DEG);
      if (i === 1) {
        if (th.across) e = new Quaternion().setFromAxisAngle(hf.thumbAcross, th.across * DEG).multiply(e);
        if (th.lift) e = new Quaternion().setFromAxisAngle(hf.curlAxis[name], -th.lift * DEG).multiply(e);
      }
      this.delta[name] = e;
    }
    const names = [...FINGERS, "Thumb"].flatMap((f) => [1, 2, 3].map((i) => `${n}Hand${f}${i}`));
    for (const nm of names) {
      const b = this.bones[nm];
      const r = this.rest[nm];
      b.quaternion.copy(r.pwq).invert().multiply(this.delta[nm]).multiply(r.pwq).multiply(r.lq);
    }
    this.bones[`${n}Hand`].updateMatrixWorld(true);
  }

  /** Solve the sample: FK body → legs (planted) → arms (IK) → hands → fingers. */
  solve(): void {
    // default arms: relaxed hang beside the thighs
    for (const s of [1, -1] as Side[]) if (!this.arms[s]) this.arms[s] = relaxedArm(s);
    this.writeFK();
    this.rootBone.updateMatrixWorld(true);
    this.solveLeg(1);
    this.solveLeg(-1);
    this.solveArm(1);
    this.solveArm(-1);
    this.solveFingers(1);
    this.solveFingers(-1);
    for (const fn of this.extra) fn();
  }

  /** Restore the rest pose (after clip building). */
  reset(): void {
    for (const n of this.order) {
      this.bones[n].quaternion.copy(this.rest[n].lq);
      this.bones[n].position.copy(this.rest[n].lp);
    }
    this.rootBone.updateMatrixWorld(true);
  }

  /** Sample `fn` over the duration into an AnimationClip keyed on every driven bone. */
  clip(name: string, duration: number, fn: (t: number, rig: PoseRig) => void, fps = 30): AnimationClip {
    const n = Math.max(2, Math.round(duration * fps) + 1);
    const times = new Float32Array(n);
    const q: Record<string, Float32Array> = {};
    for (const b of this.driven) q[b] = new Float32Array(n * 4);
    const hp = new Float32Array(n * 3);
    const prev: Record<string, Quaternion> = {};
    this.lastTwist = {};
    this.lastPlane = {};
    this.clipDuration = duration;
    for (let i = 0; i < n; i++) {
      const t = (duration * i) / (n - 1);
      times[i] = t;
      this.begin();
      fn(t, this);
      this.solve();
      for (const b of this.driven) {
        const bq = this.bones[b].quaternion;
        if (prev[b] && prev[b].dot(bq) < 0) bq.set(-bq.x, -bq.y, -bq.z, -bq.w);
        (prev[b] ??= new Quaternion()).copy(bq);
        q[b].set([bq.x, bq.y, bq.z, bq.w], i * 4);
      }
      const p = this.bones["Hips"].position;
      hp.set([p.x, p.y, p.z], i * 3);
    }
    const tracks = this.driven.map((b) => compactQ(`${b}.quaternion`, times, q[b]));
    tracks.push(new VectorKeyframeTrack("Hips.position", times, hp));
    this.reset();
    return new AnimationClip(name, duration, tracks);
  }
  /**
   * Retarget a motion-capture clip (any humanoid skeleton: Mixamo, MotionBuilder/HumanIK, Unreal mannequin)
   * onto this skeleton.
   *  - Joints map by name (see `mocapName`); unmapped CC helper bones keep their rest.
   *  - A global frame change F turns the source's facing/up into ours (+Z forward, +Y up).
   *  - Per bone, the source's rest→animated world rotation (twist included) is applied to our rest bone
   *    after aligning rest directions (T-pose ↔ A-pose): W = F·(Ws·Rs⁻¹)·F⁻¹ · swing(dir_ours→dir_src) · R_ours.
   *  - Hips travel is scaled by leg length; `inPlace` removes horizontal drift so loops stay on the spot.
   *  - Feet never go through the floor: frames whose lowest foot would sink are lifted at the hips.
   *  - Fingers the source doesn't animate get a relaxed hand; forearm twist spreads over the CC twist bones.
   */
  retarget(name: string, src: Object3D, srcClip: AnimationClip, mapName: (n: string) => string | null, opts: { fps?: number; inPlace?: boolean; start?: number; end?: number; restFrom?: Object3D; restClip?: AnimationClip } = {}): AnimationClip {
    src.updateMatrixWorld(true);
    opts.restFrom?.updateMatrixWorld(true);
    // source joints → our names (rest pose = the source scene as loaded)
    const sb: Record<string, Object3D> = {};
    // joints: bones in skinned files, plain nodes in skeleton-only exports (convert_mocap.py)
    src.traverse((o) => {
      if ((o as Mesh).isMesh) return;
      const m = mapName(o.name);
      if (m && this.bones[m] && !sb[m]) sb[m] = o;
    });
    const need = ["Hips", "Spine", "LeftUpLeg", "RightUpLeg", "LeftLeg", "LeftFoot", "Head", "LeftArm", "RightArm"];
    const missing = need.filter((n) => !sb[n]);
    if (missing.length) throw new Error(`mocap "${name}": source skeleton lacks ${missing.join(", ")}`);
    // rest reference: a separate T-pose file or clip when given (an animated file's first frame isn't its rest pose)
    const restRoot = opts.restFrom ?? src;
    const restBones: Record<string, Object3D> = {};
    restRoot.traverse((o) => {
      const m = (o as Mesh).isMesh ? null : mapName(o.name);
      if (m && sb[m] && !restBones[m]) restBones[m] = o;
    });
    let restMixer: AnimationMixer | null = null;
    if (opts.restClip) {
      restMixer = new AnimationMixer(restRoot);
      restMixer.clipAction(opts.restClip).play();
      restMixer.setTime(0);
      restRoot.updateMatrixWorld(true);
    }
    const Rs: Record<string, Quaternion> = {}, Ps: Record<string, Vector3> = {};
    for (const [n, o] of Object.entries(sb)) {
      const r = restBones[n] ?? o;
      Rs[n] = r.getWorldQuaternion(new Quaternion());
      Ps[n] = r.getWorldPosition(new Vector3());
    }
    if (restMixer) {
      restMixer.stopAllAction();
      restMixer.uncacheRoot(restRoot);
    }
    // global frame: source (up, left) → ours
    const basis = (up: Vector3, left: Vector3) => {
      const u = up.clone().normalize();
      const l = left.clone().addScaledVector(u, -left.dot(u)).normalize();
      const f = new Vector3().crossVectors(l, u);
      return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(l, u, f));
    };
    const Bs = basis(Ps["Head"].clone().sub(Ps["Hips"]), Ps["LeftUpLeg"].clone().sub(Ps["RightUpLeg"]));
    const Bt = basis(this.rest["Head"].wp.clone().sub(this.rest["Hips"].wp), this.rest["LeftUpLeg"].wp.clone().sub(this.rest["RightUpLeg"].wp));
    const F = Bt.clone().multiply(Bs.clone().invert());
    const Finv = F.clone().invert();
    // child used for each bone's direction
    const CHILD: Record<string, string> = {};
    for (const n of Object.keys(sb)) {
      const kids = this.bones[n].children.filter((c) => (c as Bone).isBone && sb[c.name]).map((c) => c.name);
      const pref = kids.find((k) => /Spine|Neck|Head|ForeArm|Hand$|Leg$|Foot|ToeBase|Arm$|2$|3$/.test(k)) ?? kids[0];
      if (pref) CHILD[n] = pref;
      else {
        // walk down through unmapped helper bones (e.g. CC twist / share bones)
        let found: string | undefined;
        this.bones[n].traverse((d) => {
          if (!found && d !== this.bones[n] && (d as Bone).isBone && sb[d.name]) found = d.name;
        });
        if (found) CHILD[n] = found;
      }
    }
    const align: Record<string, Quaternion> = {};
    for (const n of Object.keys(sb)) {
      const c = CHILD[n];
      if (!c) {
        align[n] = new Quaternion();
        continue;
      }
      const ds = Ps[c].clone().sub(Ps[n]).applyQuaternion(F).normalize();
      const dt = this.rest[c].wp.clone().sub(this.rest[n].wp).normalize();
      align[n] = new Quaternion().setFromUnitVectors(dt, ds);
    }
    align["Hips"] = new Quaternion(); // the pelvis orientation comes from F alone
    // scale: leg length ratio (hip joint → ankle)
    const legT = this.rest["LeftUpLeg"].wp.distanceTo(this.rest["LeftLeg"].wp) + this.rest["LeftLeg"].wp.distanceTo(this.rest["LeftFoot"].wp);
    const legS = Ps["LeftUpLeg"].distanceTo(Ps["LeftLeg"]) + Ps["LeftLeg"].distanceTo(Ps["LeftFoot"]);
    const scale = legT / Math.max(1e-6, legS);
    // order: parents first, mapped bones only
    const mapped = this.order.filter((n) => sb[n]);
    const mixer = new AnimationMixer(src);
    const action = mixer.clipAction(srcClip);
    action.play();
    const t0 = opts.start ?? 0, t1 = Math.min(opts.end ?? srcClip.duration, srcClip.duration);
    const fps = opts.fps ?? 30;
    const n = Math.max(2, Math.round((t1 - t0) * fps) + 1);
    const times = new Float32Array(n);
    const q: Record<string, Float32Array> = {};
    for (const b of this.driven) q[b] = new Float32Array(n * 4);
    const hp = new Float32Array(n * 3);
    const footMin = new Float32Array(n);
    const prev: Record<string, Quaternion> = {};
    const feet = ["LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase"].filter((f) => this.bones[f]);
    const restFootMin = Math.min(...feet.map((f) => this.rest[f].wp.y));
    const hipsRestW = this.rest["Hips"].wp;
    // hips height comes from the source's own floor (its lowest foot over the clip), so files whose T-pose
    // sits at a different root offset can't make him float or sink
    const srcFeet = ["LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase"].filter((f) => sb[f]);
    let srcFloor = Infinity;
    const srcHips0 = new Vector3();
    for (let i = 0; i < n; i++) {
      mixer.setTime(t0 + ((t1 - t0) * i) / (n - 1));
      src.updateMatrixWorld(true);
      for (const f of srcFeet) srcFloor = Math.min(srcFloor, sb[f].getWorldPosition(new Vector3()).applyQuaternion(F).y);
      if (i === 0) srcHips0.copy(sb["Hips"].getWorldPosition(new Vector3()).applyQuaternion(F));
    }
    this.lastTwist = {};
    const fingerSrc = ["Left", "Right"].map((side) => Boolean(sb[`${side}HandIndex1`]));
    const Wt: Record<string, Quaternion> = {};
    for (let i = 0; i < n; i++) {
      const t = t0 + ((t1 - t0) * i) / (n - 1);
      times[i] = t - t0;
      mixer.setTime(t);
      src.updateMatrixWorld(true);
      // our world rotations for every mapped bone
      for (const b of mapped) {
        const ws = sb[b].getWorldQuaternion(new Quaternion());
        const d = F.clone().multiply(ws).multiply(Rs[b].clone().invert()).multiply(Finv);
        Wt[b] = d.multiply(align[b]).multiply(this.rest[b].wq);
      }
      // write: rest baseline, then hips position, then mapped locals parents-first
      this.begin();
      this.writeFK();
      const sh = sb["Hips"].getWorldPosition(new Vector3()).applyQuaternion(F);
      const sp = new Vector3((sh.x - srcHips0.x) * scale, restFootMin + (sh.y - srcFloor) * scale - hipsRestW.y, (sh.z - srcHips0.z) * scale);
      this.bones["Hips"].position.copy(this.rest["Hips"].lp).add(sp.clone().applyMatrix3(this.hipsParentInv));
      this.rootBone.updateMatrixWorld(true);
      for (const b of mapped) this.setWorld(b, Wt[b]);
      // hands the source doesn't articulate: a relaxed hand; then spread wrist twist along the forearm
      for (const [k, s] of [[0, 1], [1, -1]] as [number, Side][]) {
        if (!fingerSrc[k]) {
          this.hands[s] = { curl: 16, fingers: { Index: 10, Middle: 16, Ring: 21, Pinky: 26 }, spread: 3, thumb: { curl: 10, across: 6 } };
          this.solveFingers(s);
        }
        this.spreadTwist(s);
      }
      this.rootBone.updateMatrixWorld(true);
      footMin[i] = Math.min(...feet.map((f) => this.wp(f).y));
      for (const b of this.driven) {
        const bq = this.bones[b].quaternion;
        if (prev[b] && prev[b].dot(bq) < 0) bq.set(-bq.x, -bq.y, -bq.z, -bq.w);
        (prev[b] ??= new Quaternion()).copy(bq);
        q[b].set([bq.x, bq.y, bq.z, bq.w], i * 4);
      }
      const p = this.bones["Hips"].position;
      hp.set([p.x, p.y, p.z], i * 3);
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(src);
    // ground contact (world) → hips-parent space; in-place: remove horizontal drift (keeps sway, loops close)
    const up = new Vector3(0, 1, 0).applyMatrix3(this.hipsParentInv);
    const first = new Vector3(hp[0], hp[1], hp[2]), last = new Vector3(hp[(n - 1) * 3], hp[(n - 1) * 3 + 1], hp[(n - 1) * 3 + 2]);
    const restLocal = this.rest["Hips"].lp;
    const upN = up.clone().normalize();
    for (let i = 0; i < n; i++) {
      const v = new Vector3(hp[i * 3], hp[i * 3 + 1], hp[i * 3 + 2]);
      if (opts.inPlace !== false) {
        const trend = first.clone().lerp(last, i / (n - 1));
        const drift = trend.sub(restLocal);
        drift.addScaledVector(upN, -drift.dot(upN)); // horizontal part only
        v.sub(drift);
      }
      const sink = restFootMin - footMin[i];
      if (sink > 0) v.addScaledVector(up, sink); // never through the floor
      hp.set([v.x, v.y, v.z], i * 3);
    }
    void hipsRestW;
    const tracks = this.driven.map((b) => compactQ(`${b}.quaternion`, times, q[b]));
    tracks.push(new VectorKeyframeTrack("Hips.position", times, hp));
    this.reset();
    return new AnimationClip(name, t1 - t0, tracks);
  }
}

/** Constant quaternion tracks collapse to two keys (crossfades still see every bone). */
function compactQ(name: string, times: Float32Array, v: Float32Array): QuaternionKeyframeTrack {
  let constant = true;
  for (let i = 4; i < v.length && constant; i++) if (Math.abs(v[i] - v[i % 4]) > 1e-5) constant = false;
  if (constant) return new QuaternionKeyframeTrack(name, [times[0], times[times.length - 1]], [...v.slice(0, 4), ...v.slice(0, 4)]);
  return new QuaternionKeyframeTrack(name, times, v);
}

/** Relaxed hanging arm: natural torso clearance, gentle elbow hang without stiff wings, soft asymmetric wrist pose. */
export function relaxedArm(s: Side, breath = 0): ArmSpec {
  const drop = s === 1 ? -0.474 : -0.464;
  const side = s === 1 ? 0.056 : 0.064;
  const fwd = s === 1 ? 0.038 : 0.062;
  return {
    wrist: { at: `${SN(s)}Arm`, off: [s * side, drop + breath * 0.003, fwd] },
    elbow: { at: `${SN(s)}Arm`, off: [s * 0.138, -0.29, -0.18] },
    fingers: { in: "Spine2", dir: [s * 0.04, -1, 0.15] },
    palm: { in: "Spine2", dir: [-s, 0, -0.18] },
    shoulder: 0,
  };
}

/** Mirror an x-component for the given side (author for the left, s flips). */
export const mx = (s: Side, v: V3): V3 => [s * v[0], v[1], v[2]];
