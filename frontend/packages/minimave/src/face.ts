/**
 * Anime head + face for Mini Mave: head mesh, ears, nose, and the morph-target face parts
 * (face_eyes, face_brows, face_mouth, face_blush). Shapes are drawn in 2D (x, y) and projected
 * onto the head surface with a raycast, so they sit on the curved face.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, SphereGeometry, Vector3, type Material } from "three";
import { HEAD_CENTER, HEAD_R, flat, morphSkinned, toon, v3, type Rig, type Piece } from "./core";

export const SKIN = "#c98c64";
export const HAIR = "#2e221c";
export const BEARD = "#2a1e18";

export const EYE = { x: 0.046, y: 1.546, w: 0.041, h: 0.047 };
export const BROW_Y = 1.604;
export const MOUTH = { y: 1.462, w: 0.042 };
export const NOSE_Y = 1.506;

// ------------------------------------------------------------------ head shape
export function deformHead(p: Vector3): Vector3 {
  // p is on the unit sphere
  let { x, y, z } = p;
  if (y < -0.12) {
    const t = Math.min(1, (-y - 0.12) / 0.88);
    x *= 1 - 0.40 * Math.pow(t, 1.25);
    z *= z > 0 ? 1 - 0.08 * t : 1 - 0.38 * t;
  }
  if (z > 0) z *= 0.9; else z *= 1.06;
  if (y > -0.4 && y < 0.1) x *= 1.025;
  return v3(x * HEAD_R.x, y * HEAD_R.y, z * HEAD_R.z).add(HEAD_CENTER);
}

export function headGeometry(w = 64, h = 48): BufferGeometry {
  const g = new SphereGeometry(1, w, h);
  const pos = g.getAttribute("position");
  const t = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    t.fromBufferAttribute(pos, i);
    const d = deformHead(t);
    pos.setXYZ(i, d.x, d.y, d.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Projects 2D face coordinates onto the head surface (front), `depth` metres in front of it. */
export class FaceProjector {
  private mesh: Mesh;
  private ray = new Raycaster();
  constructor(geo: BufferGeometry) {
    this.mesh = new Mesh(geo, new MeshBasicMaterial({ side: DoubleSide }));
    this.mesh.updateMatrixWorld(true);
  }
  at(x: number, y: number, depth: number): Vector3 {
    this.ray.set(v3(x, y, 1), v3(0, 0, -1));
    const hit = this.ray.intersectObject(this.mesh, false)[0];
    const z = hit ? hit.point.z : HEAD_CENTER.z + HEAD_R.z * 0.85;
    return v3(x, y, z + depth);
  }
}

// ------------------------------------------------------------------ small mesh builder with morphs
class ShapeBuilder {
  positions: number[] = [];
  index: number[] = [];
  groups: { start: number; count: number; mat: number }[] = [];
  /** per vertex: 2D source point + tag used by morph functions */
  src: { x: number; y: number; depth: number; tag: string; side: number }[] = [];

  addVert(x: number, y: number, depth: number, tag: string, side: number, proj: FaceProjector): number {
    const p = proj.at(x, y, depth);
    this.positions.push(p.x, p.y, p.z);
    this.src.push({ x, y, depth, tag, side });
    return this.src.length - 1;
  }

  tri(a: number, b: number, c: number) {
    this.index.push(a, b, c);
  }

  group(start: number, mat: number) {
    this.groups.push({ start, count: this.index.length - start, mat });
  }

  /** Filled polygon (rings toward the centre). */
  disc(pts: [number, number][], depth: number, tag: string, side: number, proj: FaceProjector, mat: number, rings = 2) {
    const start = this.index.length;
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const rows: number[][] = [];
    for (let r = rings; r >= 1; r--) {
      const f = r / rings;
      rows.push(pts.map(([x, y]) => this.addVert(cx + (x - cx) * f, cy + (y - cy) * f, depth, tag, side, proj)));
    }
    const c = this.addVert(cx, cy, depth, tag, side, proj);
    const n = pts.length;
    for (let k = 0; k < rows.length - 1; k++) {
      for (let i = 0; i < n; i++) {
        const a = rows[k][i], b = rows[k][(i + 1) % n], c2 = rows[k + 1][(i + 1) % n], d = rows[k + 1][i];
        this.tri(a, b, c2); this.tri(a, c2, d);
      }
    }
    const last = rows[rows.length - 1];
    for (let i = 0; i < n; i++) this.tri(last[i], last[(i + 1) % n], c);
    this.group(start, mat);
  }

  /** Thick stroke along a polyline. */
  stroke(line: [number, number][], thick: (t: number) => number, depth: number, tag: string, side: number, proj: FaceProjector, mat: number) {
    const start = this.index.length;
    const top: number[] = [], bot: number[] = [];
    line.forEach(([x, y], i) => {
      const t = i / (line.length - 1);
      const w = thick(t);
      top.push(this.addVert(x, y + w / 2, depth, tag + ":top", side, proj));
      bot.push(this.addVert(x, y - w / 2, depth, tag + ":bot", side, proj));
    });
    for (let i = 0; i < line.length - 1; i++) {
      this.tri(bot[i], bot[i + 1], top[i + 1]);
      this.tri(bot[i], top[i + 1], top[i]);
    }
    this.group(start, mat);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    g.setIndex(this.index);
    for (const gr of this.groups) g.addGroup(gr.start, gr.count, gr.mat);
    g.computeVertexNormals();
    return g;
  }

  morph(proj: FaceProjector, fn: (s: { x: number; y: number; depth: number; tag: string; side: number }) => [number, number, number?] | null): Float32Array {
    const out = new Float32Array(this.positions.length);
    this.src.forEach((s, i) => {
      const r = fn(s);
      if (!r) {
        out[i * 3] = this.positions[i * 3];
        out[i * 3 + 1] = this.positions[i * 3 + 1];
        out[i * 3 + 2] = this.positions[i * 3 + 2];
        return;
      }
      const p = proj.at(r[0], r[1], r[2] ?? s.depth);
      out[i * 3] = p.x; out[i * 3 + 1] = p.y; out[i * 3 + 2] = p.z;
    });
    return out;
  }
}

const ellipse = (cx: number, cy: number, rx: number, ry: number, n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as [number, number];
  });

// ------------------------------------------------------------------ eyes
export function buildEyes(proj: FaceProjector, rig: Rig) {
  const sb = new ShapeBuilder();
  const { w, h, y: ey } = EYE;
  for (const s of [1, -1]) {
    const cx = EYE.x * s;
    // sclera: soft anime almond (outer top corner slightly lower)
    const white: [number, number][] = Array.from({ length: 28 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2;
      const x = Math.cos(a) * w / 2;
      let y = Math.sin(a) * h / 2;
      if (y > 0) y *= 0.93 - 0.12 * ((x * s) / (w / 2));
      return [cx + x, ey + y];
    });
    sb.disc(white, 0.0012, "white", s, proj, 0, 2);
    const icx = cx - 0.001 * s, icy = ey - 0.003;
    sb.disc(ellipse(icx, icy, 0.0145, 0.0175, 24), 0.0022, "iris", s, proj, 1, 2);
    sb.disc(ellipse(icx, icy - 0.003, 0.0098, 0.0115, 20), 0.0026, "iris2", s, proj, 2, 1);
    sb.disc(ellipse(icx, icy, 0.0058, 0.0068, 16), 0.003, "pupil", s, proj, 3, 1);
    sb.disc(ellipse(icx - 0.005 * s + 0.002, icy + 0.0068, 0.0042, 0.0042, 12), 0.0036, "hl", s, proj, 4, 1);
    sb.disc(ellipse(icx + 0.005 * s, icy - 0.0075, 0.0018, 0.0018, 10), 0.0036, "hl", s, proj, 4, 1);
    // thick upper lash line (anime) + flick at the outer corner, small lower lash
    const top: [number, number][] = Array.from({ length: 17 }, (_, i) => {
      const a = Math.PI * (1 - i / 16);
      const x = cx + Math.cos(a) * w * 0.57;
      let y = ey + Math.sin(a) * h * 0.47 + 0.0015;
      if ((x - cx) * s > 0) y -= 0.002 * ((x - cx) * s) / (w / 2);
      return [x, y];
    });
    top.push([cx + s * w * 0.66, ey + h * 0.05]);
    sb.stroke(top, (t) => 0.0034 + 0.0026 * Math.sin(Math.PI * Math.min(1, t * 1.1)), 0.0042, "lash", s, proj, 5);
    const low: [number, number][] = Array.from({ length: 7 }, (_, i) => [cx + (i / 6 - 0.35) * w * 0.55 * s, ey - h * 0.47]);
    sb.stroke(low, () => 0.0013, 0.0038, "lowlash", s, proj, 5);
  }
  const geo = sb.geometry();
  const mats: Material[] = [
    flat("#fffaf6", { name: "eye_white", offset: 1 }),
    flat("#4a2c1c", { name: "eye_iris", offset: 2 }),
    flat("#2a170e", { name: "eye_iris_dark", offset: 3 }),
    flat("#0d0806", { name: "eye_pupil", offset: 4 }),
    flat("#ffffff", { name: "eye_highlight", offset: 5 }),
    flat("#120c09", { name: "eye_lash", offset: 6 }),
  ];
  const closedY = ey - h * 0.16;
  const close = (which: number | null, arc: number) => (s: { x: number; y: number; tag: string; side: number }) => {
    if (which !== null && s.side !== which) return null;
    const cx = EYE.x * s.side;
    const dx = (s.x - cx) / (w / 2);
    const lift = arc * Math.max(0, 1 - dx * dx) * h;
    if (s.tag.startsWith("lash")) return [s.x, closedY + lift + (s.y - (ey + h * 0.47)) * 0.55] as [number, number];
    if (s.tag.startsWith("lowlash")) return [s.x, closedY + lift - 0.0012] as [number, number];
    return [s.x, closedY + lift + (s.y - ey) * 0.02] as [number, number];
  };
  const morphs: Record<string, Float32Array> = {
    blink_L: sb.morph(proj, close(1, 0)),
    blink_R: sb.morph(proj, close(-1, 0)),
    eyeHappy: sb.morph(proj, close(null, 0.3)),
    eyeWide: sb.morph(proj, (s) => {
      const cx = EYE.x * s.side;
      const outer = !["iris", "iris2", "pupil", "hl"].includes(s.tag);
      const f = outer ? 1.14 : 0.9;
      return [cx + (s.x - cx) * (outer ? 1.05 : 0.9), ey + (s.y - ey) * f];
    }),
    eyeSquint: sb.morph(proj, (s) => {
      const lo = ey - h * 0.5;
      if (s.tag.startsWith("lowlash")) return [s.x, s.y + h * 0.16];
      return [s.x, lo + (s.y - lo) * 0.6 + h * 0.08];
    }),
  };
  for (const [name, dx, dy] of [["eyeLookLeft", 0.007, 0], ["eyeLookRight", -0.007, 0], ["eyeLookUp", 0, 0.005], ["eyeLookDown", 0, -0.005]] as const) {
    morphs[name] = sb.morph(proj, (s) => (["iris", "iris2", "pupil", "hl"].includes(s.tag) ? [s.x + dx, s.y + dy] : null));
  }
  return morphSkinned("face_eyes", geo, morphs, mats, rig, "Head");
}

// ------------------------------------------------------------------ brows
export function buildBrows(proj: FaceProjector, rig: Rig) {
  const sb = new ShapeBuilder();
  for (const s of [1, -1]) {
    const line: [number, number][] = Array.from({ length: 12 }, (_, i) => {
      const t = i / 11;
      return [(0.019 + t * 0.050) * s, BROW_Y + Math.sin(Math.PI * t * 0.85) * 0.0075 - t * 0.003];
    });
    sb.stroke(line, (t) => 0.0085 * (1 - 0.55 * t), 0.0026, "brow", s, proj, 0);
  }
  const geo = sb.geometry();
  const inner = (x: number) => Math.min(1, Math.max(0, (Math.abs(x) - 0.019) / 0.05));
  const morphs: Record<string, Float32Array> = {
    browUp: sb.morph(proj, (s) => [s.x, s.y + 0.008]),
    browUp_L: sb.morph(proj, (s) => (s.side === 1 ? [s.x, s.y + 0.009] : null)),
    browUp_R: sb.morph(proj, (s) => (s.side === -1 ? [s.x, s.y + 0.009] : null)),
    browDown: sb.morph(proj, (s) => {
      const t = inner(s.x);
      return [s.x - 0.002 * s.side * (1 - t), s.y - 0.005 * (1 - 0.6 * t)];
    }),
    browInnerUp: sb.morph(proj, (s) => {
      const t = inner(s.x);
      return [s.x, s.y + 0.008 * Math.pow(1 - t, 1.5) - 0.002 * t];
    }),
  };
  return morphSkinned("face_brows", geo, morphs, flat(HAIR, { name: "brow", offset: 3 }), rig, "Head");
}

// ------------------------------------------------------------------ mouth
type MouthParams = { width?: number; smile?: number; frown?: number; smirk?: number; open?: number; roundness?: number; dshape?: number; teeth?: number; topCurve?: number };

export const MOUTH_SHAPES: Record<string, MouthParams> = {
  mouthOpen: { open: 0.6, smile: 0.1 },
  smile: { smile: 1.0, width: 1.12 },
  smileOpen: { smile: 1.0, open: 0.55, width: 1.15, dshape: 0.6, roundness: 3.0 },
  frown: { frown: 1.0, width: 0.9 },
  smirk_L: { smirk: 1.0, smile: 0.1 },
  pout: { width: 0.55, open: 0.08, roundness: 2 },
  viseme_A: { open: 0.85, width: 1.0, roundness: 2.5 },
  viseme_E: { open: 0.4, width: 1.28, roundness: 4.0, smile: 0.25 },
  viseme_I: { open: 0.22, width: 1.18, roundness: 5.0, smile: 0.35 },
  viseme_O: { open: 0.65, width: 0.62, roundness: 2.0, teeth: 0.3 },
  viseme_U: { open: 0.3, width: 0.46, roundness: 2.0, teeth: 0 },
  viseme_MBP: { open: 0.0, width: 0.88, smile: 0 },
  viseme_FV: { open: 0.16, width: 0.95, topCurve: -0.5, roundness: 6.0 },
  viseme_L: { open: 0.45, width: 0.86, roundness: 2.5 },
};

function mouthPoint(u: number, v: number, p: MouthParams, part: "cavity" | "teeth"): [number, number] {
  const w = (MOUTH.w / 2) * (p.width ?? 1);
  const x = u * w;
  let corner = (p.smile ?? 0) * 0.0065 * u * u - (p.frown ?? 0) * 0.005 * u * u + (p.smirk ?? 0) * 0.006 * Math.max(0, u) ** 2;
  let top = MOUTH.y + corner + (p.topCurve ?? 0) * 0.0025 * (1 - u * u);
  const openH = 0.0024 + (p.open ?? 0) * 0.02;
  const shape = Math.pow(Math.max(0, 1 - Math.abs(u) ** (p.roundness ?? 2)), 0.5);
  let bottom = top - openH * shape - (p.dshape ?? 0) * 0.007 * (1 - u * u);
  if (part === "teeth") {
    bottom = top - (top - bottom) * 0.28 * (p.teeth ?? 1);
    top -= 0.0003;
  }
  return [x, top + (bottom - top) * v];
}

export function buildMouth(proj: FaceProjector, rig: Rig) {
  const sb = new ShapeBuilder();
  const NU = 17, NV = 4;
  const base: MouthParams = { smile: 0.2 };
  const parts: ["cavity" | "teeth", number, number][] = [["cavity", 0.0068, 0], ["teeth", 0.0076, 1]];
  const meta: { part: "cavity" | "teeth"; u: number; v: number }[] = [];
  for (const [part, depth, mat] of parts) {
    const start = sb.index.length;
    const rows: number[][] = [];
    for (let j = 0; j < NV; j++) {
      const row: number[] = [];
      for (let i = 0; i < NU; i++) {
        const u = -1 + (2 * i) / (NU - 1), v = j / (NV - 1);
        const [x, y] = mouthPoint(u, v, base, part);
        row.push(sb.addVert(x, y, depth, part, 1, proj));
        meta.push({ part, u, v });
      }
      rows.push(row);
    }
    for (let j = 0; j < NV - 1; j++) for (let i = 0; i < NU - 1; i++) {
      sb.tri(rows[j][i], rows[j + 1][i], rows[j + 1][i + 1]);
      sb.tri(rows[j][i], rows[j + 1][i + 1], rows[j][i + 1]);
    }
    sb.group(start, mat);
  }
  const geo = sb.geometry();
  const morphs: Record<string, Float32Array> = {};
  for (const [name, params] of Object.entries(MOUTH_SHAPES)) {
    let k = 0;
    morphs[name] = sb.morph(proj, () => {
      const m = meta[k++];
      return mouthPoint(m.u, m.v, params, m.part);
    });
  }
  const mats = [flat("#5a1f22", { name: "mouth_inner", offset: 6 }), flat("#fbf7f1", { name: "teeth", offset: 7 })];
  return morphSkinned("face_mouth", geo, morphs, mats, rig, "Head");
}

// ------------------------------------------------------------------ blush (hidden until morph "blush")
export function buildBlush(proj: FaceProjector, rig: Rig) {
  const sb = new ShapeBuilder();
  for (const s of [1, -1]) sb.disc(ellipse(0.068 * s, 1.508, 0.017, 0.008, 18), 0.0016, "blush", s, proj, 0, 2);
  const geo = sb.geometry();
  const full = new Float32Array(sb.positions);
  // base = collapsed to each cheek centre (invisible); morph = full ellipse
  const pos = geo.getAttribute("position") as BufferAttribute;
  sb.src.forEach((s, i) => {
    const c = proj.at(0.068 * s.side, 1.508, 0.0016);
    pos.setXYZ(i, c.x, c.y, c.z);
  });
  return morphSkinned("face_blush", geo, { blush: full }, flat("#e88a8a", { transparent: true, opacity: 0.45, name: "blush", offset: 2 }), rig, "Head");
}

// ------------------------------------------------------------------ head pieces (skin)
export function headPieces(headGeo: BufferGeometry, proj: FaceProjector): Piece[] {
  const skin = toon(SKIN, { name: "skin" });
  const pieces: Piece[] = [{ geo: headGeo, bone: "Head", material: skin }];
  // nose: small soft bump
  const nose = new SphereGeometry(1, 12, 8);
  nose.scale(0.0085, 0.013, 0.010);
  const np = proj.at(0, NOSE_Y, 0.002);
  nose.translate(np.x, np.y, np.z);
  pieces.push({ geo: nose, bone: "Head", material: skin });
  for (const s of [1, -1]) {
    const ear = new SphereGeometry(1, 14, 10);
    ear.scale(0.011, 0.034, 0.022);
    ear.rotateY(-0.25 * s);
    ear.translate(0.113 * s, 1.54, 0.0);
    pieces.push({ geo: ear, bone: "Head", material: skin });
  }
  return pieces;
}
