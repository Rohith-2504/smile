/** Hair (wavy, voluminous, lifted front), beard + moustache, and the signature glasses. */
import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Matrix4,
  Quaternion,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HEAD_CENTER, HEAD_R, SIDE, glassy, skinnedMesh, toon, v3, type Rig } from "./core";
import { BEARD, EYE, HAIR, MOUTH, deformHead, headGeometry, type FaceProjector } from "./face";

// deterministic pseudo-random + value noise (so the hair is identical every load)
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function hash3(x: number, y: number, z: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise3(p: Vector3, f: number) {
  const x = p.x * f, y = p.y * f, z = p.z * f;
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const s = (t: number) => t * t * (3 - 2 * t);
  let v = 0;
  for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) for (let dz = 0; dz < 2; dz++) {
    const w = (dx ? s(xf) : 1 - s(xf)) * (dy ? s(yf) : 1 - s(yf)) * (dz ? s(zf) : 1 - s(zf));
    v += w * hash3(xi + dx, yi + dy, zi + dz);
  }
  return v * 2 - 1;
}

/** Unit-sphere direction → is this scalp (hair-covered)? */
function isScalp(u: Vector3): boolean {
  if (u.z > 0.45) return u.y > 0.60 - 0.22 * Math.abs(u.x);   // forehead hairline
  if (u.z > -0.1) return u.y > (Math.abs(u.x) > 0.75 ? -0.05 : 0.30); // sides (above/around ears)
  return u.y > -0.62; // back, down to the nape
}

function volumeAt(u: Vector3, p: Vector3): number {
  const top = Math.min(1, Math.max(0, (u.y - 0.2) / 0.6));
  const front = Math.min(1, Math.max(0, (u.z - 0.2) / 0.6));
  return 0.016 + 0.026 * top + 0.02 * front * top + noise3(p, 60) * 0.006 + noise3(p, 140) * 0.003;
}

export function buildHair(rig: Rig) {
  const rand = rng(7);
  const geos: BufferGeometry[] = [];
  // ---- lumpy volume shell (head surface pushed out by a region-dependent amount)
  const shell = new SphereGeometry(1, 56, 40);
  const pos = shell.getAttribute("position");
  const u = new Vector3();
  const keepV: boolean[] = [];
  for (let i = 0; i < pos.count; i++) {
    u.fromBufferAttribute(pos, i).normalize();
    const p = deformHead(u);
    const n = p.clone().sub(HEAD_CENTER).normalize();
    const vol = volumeAt(u, p);
    let q = p.clone().addScaledVector(n, vol);
    if (u.z > 0.35 && u.y > 0.45) q.add(v3(0, 0.012, 0.004)); // lifted front
    pos.setXYZ(i, q.x, q.y, q.z);
    keepV.push(isScalp(u));
  }
  const idx = shell.getIndex()!;
  const kept: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
    if (keepV[a] && keepV[b] && keepV[c]) kept.push(a, b, c);
  }
  shell.setIndex(kept);
  shell.computeVertexNormals();
  geos.push(shell);

  // ---- clumps and curls on the surface for the dense wavy texture
  const up = v3(0, 1, 0);
  for (let k = 0; k < 150; k++) {
    // sample a scalp direction
    let dir = v3(0, 1, 0);
    for (let tries = 0; tries < 30; tries++) {
      dir = v3(rand() * 2 - 1, rand() * 1.6 - 0.6, rand() * 2 - 1).normalize();
      if (isScalp(dir)) break;
    }
    const base = deformHead(dir);
    const n = base.clone().sub(HEAD_CENTER).normalize();
    const surf = base.clone().addScaledVector(n, volumeAt(dir, base) - 0.004);
    // flow: front lifts up/back, top sweeps back, sides/back fall down
    let flow: Vector3;
    if (dir.z > 0.3) flow = v3(dir.x * 0.3, 0.8, -0.55); // front: lifted up and back
    else if (dir.y > 0.55) flow = v3(dir.x * 0.4, 0.15, -1);
    else flow = v3(dir.x * 0.25, -1, -0.25);
    const tang = flow.clone().addScaledVector(n, -flow.dot(n)).normalize();
    if (k % 3 === 0) {
      // curl: partial torus lying on the surface
      const t = new TorusGeometry(0.014 + rand() * 0.008, 0.0065 + rand() * 0.003, 6, 14, Math.PI * (1.1 + rand() * 0.6));
      const m = new Matrix4().makeBasis(tang, tang.clone().cross(n).normalize(), n.clone());
      t.applyMatrix4(m);
      t.rotateX(0); // keep
      const off = surf.clone().addScaledVector(n, 0.004);
      t.translate(off.x, off.y, off.z);
      geos.push(t);
    } else {
      const s = new SphereGeometry(1, 10, 7);
      const L = 0.022 + rand() * 0.018;
      s.scale(0.011 + rand() * 0.006, L, 0.009 + rand() * 0.004);
      const q = new Quaternion().setFromUnitVectors(up, tang);
      s.applyQuaternion(q);
      const off = surf.clone().addScaledVector(tang, L * 0.4);
      s.translate(off.x, off.y, off.z);
      geos.push(s);
    }
  }
  const merged = mergeGeometries(geos.map((g) => (g.index ? g : g)).map(stripToPositionNormal), false)!;
  return skinnedMesh("hair", [{ geo: merged, bone: "Head", material: toon(HAIR, { name: "hair", side: SIDE }) }], rig);
}

function stripToPositionNormal(g: BufferGeometry): BufferGeometry {
  const out = g.index ? g : g;
  for (const k of Object.keys(out.attributes)) if (k !== "position" && k !== "normal") out.deleteAttribute(k);
  if (!out.index) {
    const n = out.getAttribute("position").count;
    out.setIndex(Array.from({ length: n }, (_, i) => i));
  }
  return out;
}

// ------------------------------------------------------------------ beard
export function buildBeard(rig: Rig) {
  const head = headGeometry(160, 120);
  const pos = head.getAttribute("position");
  const nor = head.getAttribute("normal");
  const idx = head.getIndex()!;
  const c = new Vector3();
  const pa = new Vector3(), pb = new Vector3(), pc = new Vector3();
  const inBeard = (p: Vector3) => {
    const ax = Math.abs(p.x);
    if (p.z < HEAD_CENTER.z - 0.025) return false;
    let line = 1.482 + 0.30 * Math.max(0, ax - 0.014);
    if (ax > 0.094) line = Math.max(line, 1.565 - 1.6 * Math.max(0, p.z - HEAD_CENTER.z - 0.02)); // sideburns
    if (p.y > line) return false;
    const mx = p.x / 0.0235, my = (p.y - (MOUTH.y - 0.0015)) / 0.0105;
    if (mx * mx + my * my < 1) return false; // mouth opening
    return true;
  };
  const tris: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    pa.fromBufferAttribute(pos, idx.getX(i));
    pb.fromBufferAttribute(pos, idx.getX(i + 1));
    pc.fromBufferAttribute(pos, idx.getX(i + 2));
    c.copy(pa).add(pb).add(pc).multiplyScalar(1 / 3);
    if (inBeard(c)) tris.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
  }
  // re-index used vertices
  const remap = new Map<number, number>();
  const P: number[] = [];
  const N: Vector3[] = [];
  const I: number[] = [];
  for (const v of tris) {
    if (!remap.has(v)) {
      remap.set(v, P.length / 3);
      P.push(pos.getX(v), pos.getY(v), pos.getZ(v));
      N.push(new Vector3().fromBufferAttribute(nor, v));
    }
    I.push(remap.get(v)!);
  }
  // smooth the staircase boundary
  const edgeCount = new Map<string, number>();
  const key = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  for (let i = 0; i < I.length; i += 3) for (const [a, b] of [[I[i], I[i + 1]], [I[i + 1], I[i + 2]], [I[i + 2], I[i]]]) edgeCount.set(key(a, b), (edgeCount.get(key(a, b)) ?? 0) + 1);
  const nb = new Map<number, number[]>();
  for (const [k, cnt] of edgeCount) if (cnt === 1) {
    const [a, b] = k.split("_").map(Number);
    nb.set(a, [...(nb.get(a) ?? []), b]);
    nb.set(b, [...(nb.get(b) ?? []), a]);
  }
  for (let it = 0; it < 18; it++) {
    const next = new Map<number, [number, number, number]>();
    for (const [v, list] of nb) if (list.length === 2) {
      const [a, b] = list;
      next.set(v, [0, 1, 2].map((k2) => P[v * 3 + k2] * 0.4 + (P[a * 3 + k2] + P[b * 3 + k2]) * 0.3) as [number, number, number]);
    }
    for (const [v, p] of next) { P[v * 3] = p[0]; P[v * 3 + 1] = p[1]; P[v * 3 + 2] = p[2]; }
  }
  // push out along normals (fuller at the chin, thinner at the edges)
  for (let v = 0; v < N.length; v++) {
    const p = v3(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    const edge = nb.has(v) ? 0.0025 : 0.0055 + Math.max(0, (1.47 - p.y)) * 0.12 + noise3(p, 150) * 0.0012;
    P[v * 3] += N[v].x * edge; P[v * 3 + 1] += N[v].y * edge; P[v * 3 + 2] += N[v].z * edge;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(P), 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return skinnedMesh("beard", [{ geo: g, bone: "Head", material: toon(BEARD, { name: "beard", side: SIDE }) }], rig);
}

// ------------------------------------------------------------------ glasses
function roundedRect(cx: number, cy: number, w: number, h: number, r: number, n = 6): [number, number][] {
  const pts: [number, number][] = [];
  const corners: [number, number, number][] = [[cx + w / 2 - r, cy + h / 2 - r, 0], [cx - w / 2 + r, cy + h / 2 - r, 90], [cx - w / 2 + r, cy - h / 2 + r, 180], [cx + w / 2 - r, cy - h / 2 + r, 270]];
  for (const [ox, oy, a0] of corners) for (let i = 0; i <= n; i++) {
    const a = ((a0 + (90 * i) / n) * Math.PI) / 180;
    pts.push([ox + r * Math.cos(a), oy + r * Math.sin(a)]);
  }
  return pts;
}

export function buildGlasses(proj: FaceProjector, rig: Rig) {
  const frame = glassy("#c3cad3", 0.62, "glasses_frame");
  const lens = glassy("#eef6ff", 0.12, "glasses_lens");
  const geosFrame: BufferGeometry[] = [];
  const geosLens: BufferGeometry[] = [];
  const fz = proj.at(EYE.x, EYE.y, 0).z + 0.019;
  for (const s of [1, -1]) {
    const cx = (EYE.x + 0.003) * s;
    const rr = roundedRect(cx, EYE.y - 0.001, 0.060, 0.051, 0.015);
    const pts3 = rr.map(([x, y]) => v3(x, y, fz - 0.004 * Math.abs((x - cx) / 0.03) * (x * s > cx * s ? 1 : 0.3)));
    geosFrame.push(new TubeGeometry(new CatmullRomCurve3(pts3, true), 64, 0.0023, 6, true));
    const lg = new ShapeGeometry(new Shape(rr.map(([x, y]) => new Vector2(x, y))));
    lg.translate(0, 0, fz - 0.001);
    geosLens.push(lg);
    // temple arm back to the ear
    const ox = cx + 0.030 * s;
    const temple = [v3(ox, EYE.y + 0.01, fz - 0.003), v3(0.108 * s, EYE.y + 0.012, HEAD_CENTER.z + 0.03), v3(0.122 * s, EYE.y + 0.006, HEAD_CENTER.z - 0.02), v3(0.118 * s, EYE.y - 0.02, HEAD_CENTER.z - 0.05)];
    geosFrame.push(new TubeGeometry(new CatmullRomCurve3(temple), 24, 0.0019, 5, false));
  }
  const bridge = [v3(EYE.x - 0.027, EYE.y + 0.008, fz), v3(0, EYE.y + 0.011, fz + 0.002), v3(-EYE.x + 0.027, EYE.y + 0.008, fz)];
  geosFrame.push(new TubeGeometry(new CatmullRomCurve3(bridge), 12, 0.0019, 5, false));
  const fr = mergeGeometries(geosFrame.map(stripToPositionNormal), false)!;
  const ln = mergeGeometries(geosLens.map(stripToPositionNormal), false)!;
  return skinnedMesh("acc_glasses", [
    { geo: fr, bone: "Head", material: frame },
    { geo: ln, bone: "Head", material: lens },
  ], rig);
}
