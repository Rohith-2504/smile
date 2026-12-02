/**
 * Retargets Mini Mave's procedural clip library (authored on an identity-rest, arms-down rig) onto any
 * humanoid skeleton with the same bone names (e.g. the Character Creator model "Matt").
 *
 * For every bone: W_tgt(t) = W_src(t) · swing(d_tgt_rest → d_src_rest) · R_tgt_rest_world
 * then local = W_tgt(parent)⁻¹ · W_tgt(bone). Hips translation is scaled by leg length.
 */
import { AnimationClip, Bone, Matrix3, Matrix4, Object3D, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack, type KeyframeTrack } from "three";
import { JOINT, JOINTS, childOf } from "./core";

const SRC_PARENT: Record<string, string | null> = Object.fromEntries(JOINTS.map((j) => [j.name, j.parent]));

/** Rest direction of a source bone (identity rig, arms down). */
function srcDir(name: string): Vector3 {
  const c = childOf(name);
  const a = JOINT[name].pos;
  if (!c) return new Vector3(0, 1, 0);
  return c.pos.clone().sub(a).normalize();
}

export interface TargetInfo {
  bones: Record<string, Bone>;
  restWorld: Record<string, Quaternion>;
  parentWorld: Record<string, Quaternion>;
  align: Record<string, Quaternion>;
  order: string[];
  hipsRestLocal: Vector3;
  hipsParentInv: Matrix4;
  /** metres in the source rig → target hips-parent local units */
  hipScale: number;
}

export function analyseTarget(root: Object3D): TargetInfo {
  root.updateMatrixWorld(true);
  const bones: Record<string, Bone> = {};
  root.traverse((o) => {
    if ((o as Bone).isBone) bones[o.name] = o as Bone;
  });
  const restWorld: Record<string, Quaternion> = {};
  const parentWorld: Record<string, Quaternion> = {};
  const align: Record<string, Quaternion> = {};
  const wp = new Vector3(), cp = new Vector3();
  for (const [name, b] of Object.entries(bones)) {
    restWorld[name] = b.getWorldQuaternion(new Quaternion());
    parentWorld[name] = b.parent ? b.parent.getWorldQuaternion(new Quaternion()) : new Quaternion();
    if (!JOINT[name]) continue;
    // target rest direction: toward the child bone that the source also uses
    const sc = childOf(name);
    const tc = (sc && bones[sc.name]) || (b.children.find((c) => (c as Bone).isBone) as Bone | undefined);
    b.getWorldPosition(wp);
    let dT = new Vector3(0, 1, 0);
    if (tc) dT = tc.getWorldPosition(cp).sub(wp).normalize();
    align[name] = new Quaternion().setFromUnitVectors(dT, srcDir(name));
  }
  // hierarchy order (parents first)
  const order: string[] = [];
  const visit = (o: Object3D) => {
    if ((o as Bone).isBone && JOINT[o.name]) order.push(o.name);
    o.children.forEach(visit);
  };
  visit(root);
  const hips = bones["Hips"];
  const hipsParentInv = hips.parent ? hips.parent.matrixWorld.clone().invert() : new Matrix4();
  const hw = hips.getWorldPosition(new Vector3());
  const footW = bones["LeftFoot"]?.getWorldPosition(new Vector3()) ?? new Vector3();
  const hipScale = (hw.y - footW.y) / (JOINT["Hips"].pos.y - JOINT["LeftFoot"].pos.y);
  return { bones, restWorld, parentWorld, align, order, hipsRestLocal: hips.position.clone(), hipsParentInv, hipScale };
}

export function retargetClip(src: AnimationClip, t: TargetInfo, fps = 20): AnimationClip {
  const tracks = new Map<string, KeyframeTrack>();
  for (const tr of src.tracks) tracks.set(tr.name, tr);
  const interp = new Map<string, ReturnType<KeyframeTrack["createInterpolant"]>>();
  for (const [k, tr] of tracks) interp.set(k, tr.createInterpolant());
  const n = Math.max(2, Math.round(src.duration * fps) + 1);
  const times = new Float32Array(n);
  const out: Record<string, Float32Array> = {};
  for (const b of t.order) out[b] = new Float32Array(n * 4);
  const hipsPos = new Float32Array(n * 3);
  const srcLocal: Record<string, Quaternion> = {};
  const srcWorld: Record<string, Quaternion> = {};
  const tgtWorld: Record<string, Quaternion> = {};
  const prev: Record<string, Quaternion> = {};
  for (let i = 0; i < n; i++) {
    const time = (src.duration * i) / (n - 1);
    times[i] = time;
    // source world rotations (identity rests → product down the chain)
    for (const j of JOINTS) {
      const ip = interp.get(`${j.name}.quaternion`);
      const q = ip ? new Quaternion().fromArray(ip.evaluate(time) as unknown as number[]) : new Quaternion();
      srcLocal[j.name] = q;
      const par = SRC_PARENT[j.name];
      srcWorld[j.name] = par ? srcWorld[par].clone().multiply(q) : q.clone();
    }
    for (const name of t.order) {
      const w = srcWorld[name].clone().multiply(t.align[name]).multiply(t.restWorld[name]);
      tgtWorld[name] = w;
      const b = t.bones[name];
      // posed world rotation of the parent: walk up through unmapped in-between bones (e.g. CC Pelvis,
      // NeckTwist02) to the nearest animated ancestor and carry their rest offsets along
      let pw = t.parentWorld[name];
      let anc = b.parent as Bone | null;
      while (anc && (anc as Bone).isBone) {
        if (tgtWorld[anc.name]) {
          const parentRest = b.parent && t.restWorld[b.parent.name] ? t.restWorld[b.parent.name] : t.parentWorld[name];
          pw = tgtWorld[anc.name].clone().multiply(t.restWorld[anc.name].clone().invert()).multiply(parentRest);
          break;
        }
        anc = anc.parent as Bone | null;
      }
      const local = pw.clone().invert().multiply(w).normalize();
      if (prev[name] && prev[name].dot(local) < 0) local.set(-local.x, -local.y, -local.z, -local.w);
      prev[name] = local;
      out[name].set([local.x, local.y, local.z, local.w], i * 4);
    }
    // hips translation (offset from the source rest, scaled, into the target hips' parent space)
    const hp = interp.get("Hips.position");
    const sp = hp ? new Vector3().fromArray(hp.evaluate(time) as unknown as number[]) : JOINT["Hips"].pos.clone();
    const delta = sp.sub(JOINT["Hips"].pos).multiplyScalar(t.hipScale).applyMatrix3(new Matrix3().setFromMatrix4(t.hipsParentInv));
    const local = t.hipsRestLocal.clone().add(delta);
    hipsPos.set([local.x, local.y, local.z], i * 3);
  }
  const outTracks: KeyframeTrack[] = t.order.map((b) => new QuaternionKeyframeTrack(`${b}.quaternion`, times, out[b]));
  outTracks.push(new VectorKeyframeTrack("Hips.position", times, hipsPos));
  return new AnimationClip(src.name, src.duration, outTracks);
}
