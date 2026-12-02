/**
 * Core building blocks for the code-built Mini Mave:
 * skeleton definition, toon materials, geometry generators and the rigid/blended skinning helper.
 *
 * Space: three.js, metres, +Y up, character faces +Z, character's left = +X.
 * All bones have identity rest rotation, so a bone's local Euler rotation reads as a rotation
 * about world axes in rest pose (see clips.ts for the pose conventions).
 */
import {
  Bone,
  CanvasTexture,
  RepeatWrapping,
  SRGBColorSpace,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  FrontSide,
  LatheGeometry,
  LinearFilter,
  Material,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  NearestFilter,
  Quaternion,
  RedFormat,
  Skeleton,
  SkinnedMesh,
  Vector2,
  Vector3,
  type Side,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

// ------------------------------------------------------------------ skeleton (world rest positions)
export interface JointDef {
  name: string;
  parent: string | null;
  pos: Vector3;
}

export const HEAD_CENTER = v3(0, 1.588, -0.008);
export const HEAD_R = v3(0.118, 0.132, 0.116);

function sideJoints(s: 1 | -1, P: "Left" | "Right"): JointDef[] {
  const x = (n: number) => n * s;
  const out: JointDef[] = [
    { name: `${P}Shoulder`, parent: "Spine2", pos: v3(x(0.035), 1.335, -0.005) },
    { name: `${P}Arm`, parent: `${P}Shoulder`, pos: v3(x(0.165), 1.325, -0.01) },
    { name: `${P}ForeArm`, parent: `${P}Arm`, pos: v3(x(0.19), 1.065, -0.02) },
    { name: `${P}Hand`, parent: `${P}ForeArm`, pos: v3(x(0.205), 0.83, 0.0) },
    { name: `${P}UpLeg`, parent: "Hips", pos: v3(x(0.088), 0.895, 0.0) },
    { name: `${P}Leg`, parent: `${P}UpLeg`, pos: v3(x(0.092), 0.49, 0.008) },
    { name: `${P}Foot`, parent: `${P}Leg`, pos: v3(x(0.094), 0.085, -0.005) },
    { name: `${P}ToeBase`, parent: `${P}Foot`, pos: v3(x(0.097), 0.025, 0.105) },
  ];
  // fingers hang along -Y, palm faces the thigh (−X on the left), thumb points forward (+Z)
  const fingers: [string, number, number[]][] = [
    ["Index", 0.020, [0.030, 0.021, 0.017]],
    ["Middle", 0.006, [0.033, 0.023, 0.018]],
    ["Ring", -0.008, [0.031, 0.021, 0.017]],
    ["Pinky", -0.021, [0.025, 0.017, 0.015]],
  ];
  const hand = out[3].pos;
  for (const [f, dz, lens] of fingers) {
    let y = hand.y - 0.085;
    let parent = `${P}Hand`;
    for (let i = 0; i < 3; i++) {
      const name = `${P}Hand${f}${i + 1}`;
      out.push({ name, parent, pos: v3(hand.x + x(0.002), y, hand.z + dz) });
      parent = name;
      y -= lens[i];
    }
  }
  let tp = v3(hand.x - x(0.004), hand.y - 0.028, hand.z + 0.022);
  let parent = `${P}Hand`;
  for (let i = 0; i < 3; i++) {
    const name = `${P}HandThumb${i + 1}`;
    out.push({ name, parent, pos: tp.clone() });
    parent = name;
    tp = tp.clone().add(v3(-x(0.004), -0.02, 0.014));
  }
  return out;
}

export const JOINTS: JointDef[] = [
  { name: "Hips", parent: null, pos: v3(0, 0.92, 0) },
  { name: "Spine", parent: "Hips", pos: v3(0, 0.995, 0) },
  { name: "Spine1", parent: "Spine", pos: v3(0, 1.085, 0) },
  { name: "Spine2", parent: "Spine1", pos: v3(0, 1.18, 0) },
  { name: "Neck", parent: "Spine2", pos: v3(0, 1.365, 0.0) },
  { name: "Head", parent: "Neck", pos: v3(0, 1.435, 0.005) },
  ...sideJoints(1, "Left"),
  ...sideJoints(-1, "Right"),
];

export const JOINT = Object.fromEntries(JOINTS.map((j) => [j.name, j])) as Record<string, JointDef>;
/** First child joint (for limb directions). */
export function childOf(name: string): JointDef | undefined {
  const prefer: Record<string, string> = {
    Hips: "Spine", Spine2: "Neck", LeftHand: "LeftHandMiddle1", RightHand: "RightHandMiddle1",
  };
  if (prefer[name]) return JOINT[prefer[name]];
  return JOINTS.find((j) => j.parent === name);
}

export interface Rig {
  root: Bone;
  bones: Record<string, Bone>;
  skeleton: Skeleton;
  index: Record<string, number>;
}

export function buildRig(): Rig {
  const bones: Record<string, Bone> = {};
  const list: Bone[] = [];
  for (const j of JOINTS) {
    const b = new Bone();
    b.name = j.name;
    const parent = j.parent ? JOINT[j.parent].pos : v3(0, 0, 0);
    b.position.copy(j.pos).sub(parent);
    if (j.parent) bones[j.parent].add(b);
    bones[j.name] = b;
    list.push(b);
  }
  const root = bones["Hips"];
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton(list);
  const index = Object.fromEntries(list.map((b, i) => [b.name, i]));
  return { root, bones, skeleton, index };
}

// ------------------------------------------------------------------ materials
let gradient: DataTexture | null = null;
function toonGradient(): DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array([90, 170, 230, 255]);
  gradient = new DataTexture(data, data.length, 1, RedFormat);
  gradient.minFilter = NearestFilter;
  gradient.magFilter = NearestFilter;
  gradient.needsUpdate = true;
  return gradient;
}

const matCache = new Map<string, Material>();

export function toon(color: string, opts: { map?: Texture; side?: Side; name?: string; emissive?: string } = {}): MeshToonMaterial {
  const key = `toon:${color}:${opts.map?.uuid ?? ""}:${opts.side ?? FrontSide}:${opts.emissive ?? ""}`;
  const hit = matCache.get(key);
  if (hit) return hit as MeshToonMaterial;
  const m = new MeshToonMaterial({ color: new Color(color), gradientMap: toonGradient(), map: opts.map ?? null, side: opts.side ?? FrontSide });
  if (opts.emissive) m.emissive = new Color(opts.emissive);
  m.name = opts.name ?? color;
  matCache.set(key, m);
  return m;
}

export function flat(color: string, opts: { transparent?: boolean; opacity?: number; name?: string; offset?: number } = {}): MeshBasicMaterial {
  const m = new MeshBasicMaterial({
    color: new Color(color),
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    depthWrite: !(opts.transparent ?? false),
    side: DoubleSide, // mirrored face strokes flip winding
    polygonOffset: true,
    polygonOffsetFactor: -(opts.offset ?? 1),
    polygonOffsetUnits: -(opts.offset ?? 1) * 4,
  });
  m.name = opts.name ?? color;
  return m;
}

export function glassy(color: string, opacity: number, name: string): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: new Color(color), transparent: true, opacity, roughness: 0.15, metalness: 0.1, depthWrite: false, side: DoubleSide });
  m.name = name;
  return m;
}

export function standard(color: string, name: string, opts: { emissive?: string; metalness?: number; roughness?: number } = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: new Color(color), roughness: opts.roughness ?? 0.55, metalness: opts.metalness ?? 0.1 });
  if (opts.emissive) m.emissive = new Color(opts.emissive);
  m.name = name;
  return m;
}

/** Repeating textile pattern drawn on a canvas (kurtas, shirts, scarf). */
export function patternTexture(base: string, ink: string, ink2: string | null, style: "flower" | "diamond" | "dots" | "plaid" | "hibiscus" | "stripes", cells = 8): Texture | undefined {
  if (typeof document === "undefined") return undefined;
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return undefined;
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  const step = size / cells;
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const cx = col * step + step / 2 + (row % 2 ? step / 2 : 0);
      const cy = row * step + step / 2;
      g.fillStyle = ink;
      g.strokeStyle = ink;
      if (style === "flower" || style === "hibiscus") {
        const petals = style === "flower" ? 5 : 5;
        const pr = step * (style === "flower" ? 0.16 : 0.22);
        for (let p = 0; p < petals; p++) {
          const a = (p / petals) * Math.PI * 2;
          g.beginPath();
          g.ellipse(cx + Math.cos(a) * pr, cy + Math.sin(a) * pr, pr * 0.75, pr * 0.5, a, 0, Math.PI * 2);
          g.fill();
        }
        if (ink2) {
          g.fillStyle = ink2;
          g.beginPath();
          g.arc(cx, cy, pr * 0.45, 0, Math.PI * 2);
          g.fill();
        }
      } else if (style === "diamond") {
        const r = step * 0.28;
        g.lineWidth = step * 0.07;
        g.beginPath();
        g.moveTo(cx, cy - r); g.lineTo(cx + r, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r, cy); g.closePath();
        g.stroke();
        if (ink2) {
          g.fillStyle = ink2;
          g.beginPath();
          g.arc(cx, cy, r * 0.25, 0, Math.PI * 2);
          g.fill();
        }
      } else if (style === "dots") {
        g.beginPath();
        g.arc(cx, cy, step * 0.12, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  if (style === "plaid" || style === "stripes") {
    g.globalAlpha = 0.85;
    for (let i = 0; i < cells; i++) {
      g.fillStyle = ink;
      g.fillRect(i * step, 0, step * 0.22, size);
      if (style === "plaid") g.fillRect(0, i * step, size, step * 0.22);
      if (ink2) {
        g.fillStyle = ink2;
        g.fillRect(i * step + step * 0.5, 0, step * 0.06, size);
        if (style === "plaid") g.fillRect(0, i * step + step * 0.5, size, step * 0.06);
      }
    }
    g.globalAlpha = 1;
  }
  // three's CanvasTexture without importing (keeps this file DOM-optional)
  const tex = new DataTextureFromCanvas(c);
  return tex;
}

class DataTextureFromCanvas extends CanvasTexture {
  constructor(c: HTMLCanvasElement) {
    super(c);
    this.wrapS = this.wrapT = RepeatWrapping;
    this.colorSpace = SRGBColorSpace;
    this.minFilter = LinearFilter;
    this.repeat.set(3, 3);
  }
}

// ------------------------------------------------------------------ geometry generators
/** Profile points [radius, y] from bottom (y small) to top. */
export function latheProfile(points: [number, number][], segments = 24, phiStart = 0, phiLength = Math.PI * 2): BufferGeometry {
  return new LatheGeometry(points.map(([r, y]) => new Vector2(Math.max(0.0001, r), y)), segments, phiStart, phiLength);
}

/** Tapered capsule from a to b (radii r0 at a, r1 at b). Optional elliptical squash (x/z of the local frame). */
export function limb(a: Vector3, b: Vector3, r0: number, r1: number, opts: { segments?: number; sx?: number; sz?: number; rings?: number; phiStart?: number; phiLength?: number; capA?: boolean; capB?: boolean } = {}): BufferGeometry {
  const L = a.distanceTo(b);
  const pts: [number, number][] = [];
  const capN = 6;
  const capA = opts.capA ?? true;
  const capB = opts.capB ?? true;
  if (capA) for (let i = 0; i <= capN; i++) {
    const t = (i / capN) * (Math.PI / 2);
    pts.push([Math.sin(t) * r0, -Math.cos(t) * r0]);
  } else pts.push([r0, 0]);
  const rings = opts.rings ?? 6;
  for (let i = 1; i < rings; i++) {
    const t = i / rings;
    const s = t * t * (3 - 2 * t);
    pts.push([r0 + (r1 - r0) * s, L * t]);
  }
  if (capB) for (let i = 0; i <= capN; i++) {
    const t = (i / capN) * (Math.PI / 2);
    pts.push([Math.cos(t) * r1, L + Math.sin(t) * r1]);
  } else pts.push([r1, L]);
  const g = latheProfile(pts, opts.segments ?? 20, opts.phiStart ?? 0, opts.phiLength ?? Math.PI * 2);
  g.scale(opts.sx ?? 1, 1, opts.sz ?? 1);
  orient(g, a, b);
  return g;
}

/** Rotate geometry built along +Y (origin at 0) so it spans a→b. */
export function orient(g: BufferGeometry, a: Vector3, b: Vector3): BufferGeometry {
  const dir = b.clone().sub(a).normalize();
  const q = new Quaternion().setFromUnitVectors(v3(0, 1, 0), dir);
  g.applyQuaternion(q);
  g.translate(a.x, a.y, a.z);
  return g;
}

// ------------------------------------------------------------------ skinning
export interface Piece {
  geo: BufferGeometry;
  bone: string;
  /** Blend the first `blend` fraction (0..1 along a→b) toward `parentBone` for smooth joints. */
  parentBone?: string;
  blend?: number;
  a?: Vector3;
  b?: Vector3;
  material: Material;
}

function ensureAttributes(g: BufferGeometry): BufferGeometry {
  let geo = g.index ? g : g;
  if (!geo.index) {
    const n = geo.getAttribute("position").count;
    const idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    geo.setIndex(new BufferAttribute(idx, 1));
  }
  if (!geo.getAttribute("normal")) geo.computeVertexNormals();
  if (!geo.getAttribute("uv")) geo.setAttribute("uv", new BufferAttribute(new Float32Array(geo.getAttribute("position").count * 2), 2));
  for (const k of Object.keys(geo.attributes)) if (!["position", "normal", "uv", "skinIndex", "skinWeight"].includes(k)) geo.deleteAttribute(k);
  geo.morphAttributes = {};
  return geo;
}

export function skinPiece(p: Piece, rig: Rig): BufferGeometry {
  const g = ensureAttributes(p.geo);
  const pos = g.getAttribute("position");
  const n = pos.count;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  const bi = rig.index[p.bone];
  if (bi === undefined) throw new Error(`unknown bone ${p.bone}`);
  const pi = p.parentBone ? rig.index[p.parentBone] : undefined;
  const a = p.a ?? JOINT[p.bone].pos;
  const child = childOf(p.bone);
  const b = p.b ?? (child ? child.pos : a.clone().add(v3(0, 0.1, 0)));
  const ab = b.clone().sub(a);
  const L2 = Math.max(1e-6, ab.lengthSq());
  const tmp = new Vector3();
  for (let i = 0; i < n; i++) {
    tmp.fromBufferAttribute(pos, i);
    let wParent = 0;
    if (pi !== undefined && p.blend) {
      const t = tmp.clone().sub(a).dot(ab) / L2;
      const s = Math.min(1, Math.max(0, t / p.blend));
      wParent = 0.5 * (1 - s * s * (3 - 2 * s));
    }
    si[i * 4] = bi;
    sw[i * 4] = 1 - wParent;
    si[i * 4 + 1] = pi ?? 0;
    sw[i * 4 + 1] = wParent;
  }
  g.setAttribute("skinIndex", new BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new BufferAttribute(sw, 4));
  return g;
}

/** Merge pieces into one SkinnedMesh bound to the shared skeleton (one node per garment/part). */
export function skinnedMesh(name: string, pieces: Piece[], rig: Rig): SkinnedMesh {
  const geos = pieces.map((p) => skinPiece(p, rig));
  const merged = mergeGeometries(geos, true);
  if (!merged) throw new Error(`merge failed for ${name}`);
  const mats = pieces.map((p) => p.material);
  const mesh = new SkinnedMesh(merged, mats.length === 1 ? mats[0] : mats);
  mesh.name = name;
  mesh.bind(rig.skeleton, rig.root.matrixWorld.clone().identity());
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** Single geometry with morph targets, rigidly skinned to one bone. */
export function morphSkinned(name: string, geo: BufferGeometry, morphs: Record<string, Float32Array>, material: Material | Material[], rig: Rig, bone: string): SkinnedMesh {
  const n = geo.getAttribute("position").count;
  const si = new Uint16Array(n * 4).fill(0);
  const sw = new Float32Array(n * 4).fill(0);
  const bi = rig.index[bone];
  for (let i = 0; i < n; i++) {
    si[i * 4] = bi;
    sw[i * 4] = 1;
  }
  geo.setAttribute("skinIndex", new BufferAttribute(si, 4));
  geo.setAttribute("skinWeight", new BufferAttribute(sw, 4));
  const names = Object.keys(morphs);
  geo.morphAttributes.position = names.map((k) => new BufferAttribute(morphs[k], 3));
  geo.morphTargetsRelative = false;
  const mesh = new SkinnedMesh(geo, material);
  mesh.name = name;
  mesh.morphTargetDictionary = Object.fromEntries(names.map((k, i) => [k, i]));
  mesh.morphTargetInfluences = names.map(() => 0);
  mesh.bind(rig.skeleton, rig.root.matrixWorld.clone().identity());
  mesh.frustumCulled = false;
  return mesh;
}

export const SIDE = DoubleSide;
