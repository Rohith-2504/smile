/**
 * Camera framing from the character's real bounds (shared by the Character Lab and the Smile website).
 * - Bounds: the live skeleton + pads measured once from the real meshes (hair top, shoe soles, clothing),
 *   plus any visible prop — hair, shoes, hands and props are never cropped.
 * - fitFrame: camera distance + aim so a box fits a perspective view of any aspect, with the projected
 *   extents centred (perspective makes the near-bottom corner dominate otherwise).
 * - measureClipBounds: each clip's whole animated range, so jumps and overhead stretches are framed up front.
 */
import { AnimationMixer, Box3, Vector3, type AnimationClip, type Bone, type Mesh, type Object3D } from "three";
import type { CharacterInstance } from "./instance";

export const FOV = 30;
export type Region = "all" | "head" | "toKnees" | "toWaist";
export interface Pads { top: number; bottom: number; side: number }


const DEG = Math.PI / 180;

const isPropName = (n: string) => /^(prop|acc)_/.test(n);
function visibleChain(o: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}
function underProp(o: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (isPropName(p.name)) return true;
  return false;
}

/** Measures the character once (precise skinned bounds of visible meshes) to get pads beyond the bones. */
export function measurePads(root: Object3D, bones: Bone[]): Pads {
  root.updateMatrixWorld(true);
  const box = new Box3();
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || !visibleChain(m) || underProp(m)) return;
    box.union(new Box3().setFromObject(m, true));
  });
  const head = bones.find((b) => b.name === "Head");
  const feet = bones.filter((b) => /Foot|Toe/.test(b.name));
  const headY = head ? head.getWorldPosition(new Vector3()).y : box.max.y - 0.2;
  const footY = feet.length ? Math.min(...feet.map((b) => b.getWorldPosition(new Vector3()).y)) : box.min.y;
  return { top: Math.max(0.15, box.max.y - headY), bottom: Math.max(0, footY - box.min.y) + 0.01, side: 0.07 };
}

const _v = new Vector3();
const SKIP_BONE = /^CC_Base_(Facial|Teeth|Tongue|Upper|Jaw|.*Eye)/;
/** Current bounds of a region, from the live skeleton + pads + visible props. */
export function regionBox(root: Object3D, bones: Bone[], pads: Pads, region: Region, out: Box3, withProps = true): Box3 {
  out.makeEmpty();
  let head: Bone | undefined, hips: Bone | undefined, knee: Bone | undefined;
  let handLow = Infinity;
  for (const b of bones) {
    if (b.name === "Head") head = b;
    else if (b.name === "Hips") hips = b;
    else if (b.name === "LeftLeg") knee = b;
    else if (/^(Left|Right)Hand(Middle3)?$/.test(b.name)) handLow = Math.min(handLow, b.getWorldPosition(_v).y);
    if (SKIP_BONE.test(b.name)) continue;
    out.expandByPoint(b.getWorldPosition(_v));
  }
  out.min.x -= pads.side; out.max.x += pads.side;
  out.min.z -= pads.side; out.max.z += pads.side;
  out.min.y -= pads.bottom;
  if (head) out.max.y = Math.max(out.max.y, head.getWorldPosition(_v).y + pads.top);
  if (region === "all") {
    if (!withProps) return out;
    // visible props (laptop, armchair, cat, dog, guitar ...) stay in frame too
    root.traverse((o) => {
      if (!isPropName(o.name) || !visibleChain(o)) return;
      const pb = new Box3().setFromObject(o);
      if (!pb.isEmpty()) out.union(pb);
    });
    return out;
  }
  if (!head) return out;
  const hp = head.getWorldPosition(new Vector3());
  if (region === "head") {
    out.set(new Vector3(hp.x - 0.13, hp.y - 0.12, hp.z - 0.12), new Vector3(hp.x + 0.13, hp.y + pads.top, hp.z + 0.16));
    return out;
  }
  const cut = region === "toWaist" ? hips : knee;
  // never crop the hands: the cut goes below them when they hang lower than the waist/knee line
  if (cut) out.min.y = Math.max(out.min.y, Math.min(cut.getWorldPosition(_v).y - (region === "toWaist" ? 0.12 : 0.1), handLow - 0.06));
  return out;
}

/**
 * Animated bounds of every clip (sampled once with a private mixer): the framing covers the whole clip from
 * its first frame, so a jump or an overhead stretch is never cropped while the camera catches up.
 */
export function measureClipBounds(instance: CharacterInstance, bones: Bone[], pads: Pads): Map<string, Box3> {
  const out = new Map<string, Box3>();
  const clips = (instance.animation as unknown as { clips: Map<string, AnimationClip> }).clips;
  const mixer = new AnimationMixer(instance.root);
  const tmp = new Box3();
  for (const [id, clip] of clips) {
    mixer.stopAllAction();
    const a = mixer.clipAction(clip);
    a.reset().play();
    const box = new Box3();
    const n = Math.max(8, Math.min(24, Math.round(clip.duration * 6)));
    for (let i = 0; i <= n; i++) {
      a.time = (clip.duration * i) / n - (i === n ? 1e-3 : 0);
      mixer.update(0);
      instance.root.updateMatrixWorld(true);
      box.union(regionBox(instance.root, bones, pads, "all", tmp, false));
    }
    out.set(id, box);
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(instance.root);
  instance.animation.mixer.update(0); // restore the live pose
  return out;
}

/**
 * Camera distance + aim point so `box` fits a camera placed along `dir`, with the *projected* extents
 * centred (perspective makes the near-bottom corner dominate, so the box centre alone frames off-centre).
 */
export function fitFrame(box: Box3, dir: Vector3, aspect: number, margin: number, fov = FOV): { dist: number; center: Vector3 } {
  const fwd = dir.clone().negate();
  const right = new Vector3().crossVectors(fwd, new Vector3(0, 1, 0)).normalize();
  const up = new Vector3().crossVectors(right, fwd).normalize();
  const tv = Math.tan((fov / 2) * DEG) * (1 - margin);
  const th = tv * aspect;
  const corners = Array.from({ length: 8 }, (_, i) => new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
  const center = box.getCenter(new Vector3());
  let dist = 1;
  for (let pass = 0; pass < 3; pass++) {
    dist = 0.3;
    for (const k of corners) {
      const p = k.clone().sub(center);
      const x = Math.abs(p.dot(right)), y = Math.abs(p.dot(up)), z = p.dot(dir);
      dist = Math.max(dist, x / th + z, y / tv + z);
    }
    // re-centre on the projected extents
    let xl = Infinity, xh = -Infinity, yl = Infinity, yh = -Infinity;
    for (const k of corners) {
      const p = k.clone().sub(center);
      const depth = dist - p.dot(dir);
      const sx = p.dot(right) / depth, sy = p.dot(up) / depth;
      xl = Math.min(xl, sx); xh = Math.max(xh, sx); yl = Math.min(yl, sy); yh = Math.max(yh, sy);
    }
    center.addScaledVector(right, ((xl + xh) / 2) * dist).addScaledVector(up, ((yl + yh) / 2) * dist);
  }
  return { dist, center };
}

