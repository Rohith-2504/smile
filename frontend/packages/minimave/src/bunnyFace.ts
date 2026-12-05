import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ExtrudeGeometry,
  Mesh,
  Quaternion,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Raycaster,
  Shape,
  SkinnedMesh,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type Bone,
  type Object3D,
} from "three";
import type { MorphWeights } from "@smile/character-engine";

/**
 * The parts of the bunny's face that the model does not have, drawn in code and fixed to its head bone so they follow
 * every animation: a mouth that changes shape with the mood, little effects (hearts, music notes, zzz, a question mark,
 * a tear …), a heart it can hold, and heart eyes. Nothing here allocates per frame; the mouth geometry is rebuilt only
 * when its shape actually changes.
 */

/** Head-bone-local positions measured once from the model at rest. */
export interface FaceAnchors {
  head: Bone;
  /** Nose underside (where the mouth hangs from). */
  noseBottom: Vector3;
  /** Nose width (the unit the mouth is sized in). */
  unit: number;
  eyeL: Vector3;
  eyeR: Vector3;
  eyeSize: number;
  /** Top of the head (between the ears' roots). */
  crown: Vector3;
  /** Surface depth (head-local z) at a head-local (x, y), from a small grid sampled on the real head mesh. */
  surfaceZ: (x: number, y: number) => number;
}

const tmp = new Vector3();

/** Samples the head surface in front of the face so drawn parts sit on it (plus a hair above the fur). */
export function measureFace(root: Object3D): FaceAnchors | null {
  const head = root.getObjectByName("Head") as Bone | undefined;
  const headMesh = root.getObjectByName("bunny1_head") as SkinnedMesh | undefined;
  const nose = root.getObjectByName("bunny1_nose") as SkinnedMesh | undefined;
  const eyes = root.getObjectByName("bunny1_eyes") as SkinnedMesh | undefined;
  if (!head || !headMesh || !nose || !eyes) return null;
  root.updateMatrixWorld(true);
  const localBox = (m: SkinnedMesh, filter?: (p: Vector3) => boolean) => {
    const box = new Box3();
    const pos = m.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      m.getVertexPosition(i, tmp);
      tmp.applyMatrix4(m.matrixWorld);
      head.worldToLocal(tmp);
      if (!filter || filter(tmp)) box.expandByPoint(tmp);
    }
    return box;
  };
  const nb = localBox(nose);
  const midX = (nb.min.x + nb.max.x) / 2;
  const eL = localBox(eyes, (p) => p.x >= midX);
  const eR = localBox(eyes, (p) => p.x < midX);
  const hb = localBox(headMesh);
  const unit = nb.max.x - nb.min.x;

  // a grid of rays straight at the face, in head space
  const ray = new Raycaster();
  const gx = 13, gy = 13;
  const x0 = midX - unit * 2.2, x1 = midX + unit * 2.2;
  const y0 = nb.min.y - unit * 2, y1 = eL.max.y + unit * 0.5;
  const grid = new Float32Array(gx * gy);
  const origin = new Vector3(), dir = new Vector3(), hitL = new Vector3();
  const headQ = head.getWorldQuaternion(new Quaternion());
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      const x = x0 + ((x1 - x0) * i) / (gx - 1), y = y0 + ((y1 - y0) * j) / (gy - 1);
      origin.set(x, y, hb.max.z + 2);
      head.localToWorld(origin);
      dir.set(0, 0, -1).applyQuaternion(headQ).normalize();
      ray.set(origin, dir);
      const hit = ray.intersectObject(headMesh, false)[0];
      if (hit) {
        hitL.copy(hit.point);
        head.worldToLocal(hitL);
        grid[j * gx + i] = hitL.z;
      } else grid[j * gx + i] = NaN;
    }
  }
  // fill misses from neighbours (edges of the head)
  for (let k = 0; k < grid.length; k++) if (Number.isNaN(grid[k])) grid[k] = hb.max.z * 0.8;
  const surfaceZ = (x: number, y: number) => {
    const fx = Math.max(0, Math.min(gx - 1.001, ((x - x0) / (x1 - x0)) * (gx - 1)));
    const fy = Math.max(0, Math.min(gy - 1.001, ((y - y0) / (y1 - y0)) * (gy - 1)));
    const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
    const a = grid[j * gx + i], b = grid[j * gx + i + 1], c = grid[(j + 1) * gx + i], d = grid[(j + 1) * gx + i + 1];
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };
  return {
    head,
    noseBottom: new Vector3(midX, nb.min.y, nb.max.z),
    unit,
    eyeL: eL.getCenter(new Vector3()).setZ(eL.max.z),
    eyeR: eR.getCenter(new Vector3()).setZ(eR.max.z),
    eyeSize: eL.max.y - eL.min.y,
    crown: new Vector3(midX, hb.max.y, (hb.min.z + hb.max.z) / 2),
    surfaceZ,
  };
}

// ------------------------------------------------------------------------------------------------ mouth

/** Shape parameters read from the blended expression channels. */
export interface MouthParams {
  smile: number;
  frown: number;
  open: number;
  wide: number;
  narrow: number;
  w: number;
  skew: number;
  round: number;
  tongue: number;
  tongueOut: number;
  wavy: number;
}

export function mouthParams(w: MorphWeights, extraOpen = 0): MouthParams {
  const g = (k: string) => w[k] ?? 0;
  return {
    smile: g("mouthSmile"),
    frown: g("mouthFrown"),
    open: Math.min(1, g("mouthOpen") + extraOpen),
    wide: g("mouthWide"),
    narrow: g("mouthNarrow"),
    w: g("mouthW"),
    skew: g("mouthSkewL") - g("mouthSkewR"),
    round: g("mouthRound"),
    tongue: g("mouthTongue"),
    tongueOut: g("mouthTongueOut"),
    wavy: g("mouthWavy"),
  };
}

const LINE = new Color("#3a2219");
const INSIDE = new Color("#6b2430");
const TONGUE = new Color("#f08a98");
const N = 24; // samples across the mouth

/**
 * The mouth: a curve under the nose (with the little line down from the nose), which opens into a filled shape with a
 * tongue. One mesh, one draw call, vertex colours; z follows the real head surface.
 */
export class BunnyMouth {
  readonly mesh: Mesh;
  private readonly geo = new BufferGeometry();
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private count = 0;
  private last = "";
  private readonly up: number[] = new Array(N + 1).fill(0);
  private readonly lo: number[] = new Array(N + 1).fill(0);
  private readonly xs: number[] = new Array(N + 1).fill(0);

  constructor(private readonly a: FaceAnchors) {
    const max = 6000;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.geo.setAttribute("position", new BufferAttribute(this.pos, 3));
    this.geo.setAttribute("color", new BufferAttribute(this.col, 3));
    // the mouth lies on the face: light it as facing forward (head space +z)
    const nrm = new Float32Array(max * 3);
    for (let i = 0; i < max; i++) nrm[i * 3 + 2] = 1;
    this.geo.setAttribute("normal", new BufferAttribute(nrm, 3));
    this.geo.setDrawRange(0, 0);
    const mat = new MeshStandardMaterial({
      name: "bunny_mouth",
      vertexColors: true,
      roughness: 0.6,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.mesh = new Mesh(this.geo, mat);
    this.mesh.name = "bunny_mouth";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 40; // after the fur layers
    this.mesh.castShadow = false;
    a.head.add(this.mesh);
  }

  /** Rebuilds the mouth if its shape changed noticeably. */
  update(p: MouthParams): void {
    const key = Object.values(p).map((v) => Math.round(v * 60)).join(",");
    if (key === this.last) return;
    this.last = key;
    this.build(p);
  }

  private build(p: MouthParams): void {
    const U = this.a.unit;
    this.count = 0;
    const top = this.a.noseBottom.y - U * 0.02; // where the line from the nose meets the mouth
    const y0 = top - U * 0.2;
    const hw = U * 0.44 * (1 + 0.55 * p.wide - 0.4 * p.narrow - 0.45 * p.round) * (1 + 0.25 * p.open);
    const cx = this.a.noseBottom.x + p.skew * U * 0.12;
    const curve = (p.smile - p.frown) * U * 0.2;
    const H = p.open * U * (0.62 + 0.25 * p.round);
    for (let i = 0; i <= N; i++) {
      const s = (i / N) * 2 - 1;
      const as = Math.abs(s);
      let y = y0 + curve * (s * s) - curve * 0.15;
      y += p.w * U * 0.1 * -Math.sin(Math.PI * as) * (1 - p.open); // the cat "ω"
      y += p.wavy * U * 0.05 * Math.sin(3 * Math.PI * s);
      y += p.skew * U * 0.13 * s;
      // open: a rounded upper lip for "o", a deep rounded lower lip for smiles and shouts
      const ell = Math.sqrt(Math.max(0, 1 - s * s));
      const upper = y + p.round * H * 0.45 * ell + (1 - p.round) * H * 0.08 * ell;
      const lower = y - H * (p.round * 0.55 * ell + (1 - p.round) * Math.pow(Math.max(0, 1 - s * s), 0.6));
      this.xs[i] = cx + s * hw;
      this.up[i] = upper;
      this.lo[i] = lower;
    }
    const T = U * 0.05;
    const open = H > U * 0.03;
    if (open) {
      // inside of the mouth, then the tongue resting in the lower half
      this.band(this.up, this.lo, INSIDE, 0.004);
      const tongueTop = this.lo.map((l, i) => {
        const s = (i / N) * 2 - 1;
        const k = Math.max(0, 1 - (s / 0.72) ** 2);
        return Math.min(this.up[i] - T * 0.6, l + H * (0.22 + 0.25 * p.tongue) * k);
      });
      if (p.tongue > 0.02 || p.open > 0.3) this.band(tongueTop, this.lo, TONGUE, 0.008, (i) => Math.abs((i / N) * 2 - 1) < 0.72);
      this.line(this.up, T, 0.012);
      this.line(this.lo, T, 0.012);
    } else {
      this.line(this.up, T * (1 - 0.2 * p.w), 0.012);
    }
    // the little line from the nose down to the mouth (shorter as the mouth opens)
    const stemBottom = this.up[N / 2];
    if (top - stemBottom > T * 0.8) this.segment(this.a.noseBottom.x, top + U * 0.06, this.a.noseBottom.x + p.skew * U * 0.04, stemBottom, T * 0.9, LINE, 0.012);
    // tongue out (a playful "bleh")
    if (p.tongueOut > 0.02) {
      const L = p.tongueOut * U * 0.42;
      const tTop: number[] = [], tBot: number[] = [];
      for (let i = 0; i <= N; i++) {
        const s = (i / N) * 2 - 1;
        const k = Math.max(0, 1 - (s / 0.42) ** 2);
        tTop[i] = this.lo[i] + T * 0.3;
        tBot[i] = this.lo[i] - L * Math.sqrt(k);
      }
      this.band(tTop, tBot, TONGUE, 0.02, (i) => Math.abs((i / N) * 2 - 1) < 0.42);
      this.line(tBot, T * 0.7, 0.024, (i) => Math.abs((i / N) * 2 - 1) < 0.4);
    }
    this.geo.setDrawRange(0, this.count);
    (this.geo.getAttribute("position") as BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute("color") as BufferAttribute).needsUpdate = true;
    this.geo.computeBoundingSphere();
  }

  private z(x: number, y: number, lift: number): number {
    // sits just above the fur tips (the fur is ~0.022 units long here)
    return this.a.surfaceZ(x, y) + this.a.unit * (0.13 + lift);
  }

  private vert(x: number, y: number, lift: number, c: Color): void {
    if (this.count * 3 + 3 > this.pos.length) return;
    const k = this.count * 3;
    this.pos[k] = x;
    this.pos[k + 1] = y;
    this.pos[k + 2] = this.z(x, y, lift);
    this.col[k] = c.r;
    this.col[k + 1] = c.g;
    this.col[k + 2] = c.b;
    this.count++;
  }

  private quad(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, lift: number, c: Color): void {
    // counter-clockwise seen from the front (callers pass top-left, top-right, bottom-right, bottom-left)
    this.vert(ax, ay, lift, c);
    this.vert(cx, cy, lift, c);
    this.vert(bx, by, lift, c);
    this.vert(ax, ay, lift, c);
    this.vert(dx, dy, lift, c);
    this.vert(cx, cy, lift, c);
  }

  /** Fills between two curves. */
  private band(a: number[], b: number[], c: Color, lift: number, keep: (i: number) => boolean = () => true): void {
    for (let i = 0; i < N; i++) {
      if (!keep(i) || !keep(i + 1)) continue;
      this.quad(this.xs[i], a[i], this.xs[i + 1], a[i + 1], this.xs[i + 1], b[i + 1], this.xs[i], b[i], lift, c);
    }
  }

  /** A stroke along a curve, tapering at the ends. */
  private line(ys: number[], t: number, lift: number, keep: (i: number) => boolean = () => true): void {
    for (let i = 0; i < N; i++) {
      if (!keep(i) || !keep(i + 1)) continue;
      const s0 = (i / N) * 2 - 1, s1 = ((i + 1) / N) * 2 - 1;
      const w0 = t * (0.55 + 0.45 * Math.sqrt(Math.max(0, 1 - s0 * s0 * 0.92)));
      const w1 = t * (0.55 + 0.45 * Math.sqrt(Math.max(0, 1 - s1 * s1 * 0.92)));
      const dx = this.xs[i + 1] - this.xs[i], dy = ys[i + 1] - ys[i];
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      this.quad(
        this.xs[i] + (nx * w0) / 2, ys[i] + (ny * w0) / 2,
        this.xs[i + 1] + (nx * w1) / 2, ys[i + 1] + (ny * w1) / 2,
        this.xs[i + 1] - (nx * w1) / 2, ys[i + 1] - (ny * w1) / 2,
        this.xs[i] - (nx * w0) / 2, ys[i] - (ny * w0) / 2,
        lift, LINE,
      );
    }
  }

  private segment(x0: number, y0: number, x1: number, y1: number, t: number, c: Color, lift: number): void {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * t * 0.5, ny = (dx / len) * t * 0.5;
    this.quad(x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny, lift, c);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
  }
}

// ------------------------------------------------------------------------------------------------ effects

export type FxKind = "heart" | "note" | "zzz" | "question" | "sparkle" | "anger" | "tear" | "sweat" | "dots" | "listen" | "exclaim";

/** Little icons drawn once on a canvas (no image files, nothing to download). */
function drawIcon(kind: FxKind): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (!g) return null;
  g.lineCap = "round";
  g.lineJoin = "round";
  const heart = (x: number, y: number, s: number, fill: string) => {
    g.beginPath();
    g.moveTo(x, y + s * 0.35);
    g.bezierCurveTo(x - s * 0.9, y - s * 0.25, x - s * 0.45, y - s * 0.95, x, y - s * 0.45);
    g.bezierCurveTo(x + s * 0.45, y - s * 0.95, x + s * 0.9, y - s * 0.25, x, y + s * 0.35);
    g.fillStyle = fill;
    g.fill();
  };
  switch (kind) {
    case "heart":
      heart(64, 70, 64, "#ff5f7e");
      g.fillStyle = "rgba(255,255,255,0.65)";
      g.beginPath();
      g.ellipse(46, 48, 9, 6, -0.6, 0, Math.PI * 2);
      g.fill();
      break;
    case "note":
      g.fillStyle = "#3b3a52";
      g.strokeStyle = "#3b3a52";
      g.lineWidth = 9;
      g.beginPath();
      g.ellipse(46, 92, 18, 13, -0.4, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(62, 90);
      g.lineTo(62, 22);
      g.quadraticCurveTo(84, 34, 96, 52);
      g.stroke();
      break;
    case "zzz":
      g.strokeStyle = "#5b6aa8";
      g.lineWidth = 9;
      for (const [x, y, s] of [[30, 92, 26], [64, 60, 20], [92, 32, 15]] as const) {
        g.beginPath();
        g.moveTo(x - s, y - s);
        g.lineTo(x + s, y - s);
        g.lineTo(x - s, y + s);
        g.lineTo(x + s, y + s);
        g.stroke();
      }
      break;
    case "question":
      g.strokeStyle = "#4a4a5e";
      g.lineWidth = 13;
      g.beginPath();
      g.arc(64, 44, 24, Math.PI * 1.05, Math.PI * 2.35);
      g.quadraticCurveTo(64, 72, 64, 82);
      g.stroke();
      g.fillStyle = "#4a4a5e";
      g.beginPath();
      g.arc(64, 106, 8, 0, Math.PI * 2);
      g.fill();
      break;
    case "exclaim":
      g.strokeStyle = "#ffcf33";
      g.lineWidth = 11;
      for (const [x0, y0, x1, y1] of [[24, 40, 44, 62], [64, 18, 64, 48], [104, 40, 84, 62]] as const) {
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
      }
      break;
    case "sparkle":
      g.fillStyle = "#ffd84a";
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? 14 : 54, a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
      break;
    case "anger":
      // a small cartoon "cross" mark: cute, not scary
      g.strokeStyle = "#ef4d5a";
      g.lineWidth = 12;
      for (const r of [0, 1, 2, 3]) {
        const a = (r * Math.PI) / 2 + Math.PI / 4;
        const cx = 64 + Math.cos(a) * 30, cy = 64 + Math.sin(a) * 30;
        g.beginPath();
        g.arc(cx, cy, 20, a + Math.PI * 0.6, a + Math.PI * 1.4);
        g.stroke();
      }
      break;
    case "tear":
      g.fillStyle = "#6fb7f2";
      g.beginPath();
      g.moveTo(64, 14);
      g.bezierCurveTo(90, 56, 98, 74, 92, 90);
      g.arc(64, 86, 30, 0.15, Math.PI - 0.15);
      g.bezierCurveTo(30, 74, 38, 56, 64, 14);
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.7)";
      g.beginPath();
      g.ellipse(54, 80, 6, 10, 0.3, 0, Math.PI * 2);
      g.fill();
      break;
    case "sweat":
      g.strokeStyle = "#555a6e";
      g.lineWidth = 6;
      g.beginPath();
      for (let i = 0; i < 60; i++) {
        const a = i * 0.55, r = 16 + (i % 7) * 4;
        g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r * 0.8);
      }
      g.stroke();
      break;
    case "dots":
      g.fillStyle = "#ffffff";
      g.strokeStyle = "#5a5a6e";
      g.lineWidth = 6;
      g.beginPath();
      g.ellipse(70, 52, 50, 36, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.beginPath();
      g.arc(26, 102, 9, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = "#5a5a6e";
      for (const x of [48, 70, 92]) {
        g.beginPath();
        g.arc(x, 52, 7, 0, Math.PI * 2);
        g.fill();
      }
      break;
    case "listen":
      g.strokeStyle = "#4a4a5e";
      g.lineWidth = 9;
      for (const [x0, y0, x1, y1] of [[30, 30, 48, 52], [64, 18, 64, 46], [98, 30, 80, 52]] as const) {
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
      }
      break;
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

interface Particle {
  sprite: Sprite;
  kind: FxKind;
  age: number;
  life: number;
  from: Vector3;
  drift: Vector3;
  size: number;
  /** Fixed (held while its channel is on) rather than floating away. */
  held: boolean;
}

/** Which channel spawns which effect, where (in head units around the crown/face), and how. */
interface Emitter {
  channel: string;
  kind: FxKind;
  every: number; // seconds between floating particles (0 = one held icon)
  at: (a: FaceAnchors, i: number) => Vector3;
  drift?: (i: number) => Vector3;
  size: number;
  life?: number;
}

const EMITTERS: Emitter[] = [
  { channel: "fxHearts", kind: "heart", every: 0.75, size: 0.55, life: 2.2,
    at: (a, i) => new Vector3(a.crown.x + (i % 2 ? 1 : -1) * a.unit * (2 + (i % 3) * 0.6), a.eyeL.y + a.unit * 1.2, a.eyeL.z),
    drift: (i) => new Vector3((i % 2 ? 1 : -1) * 0.2, 1.3, 0) },
  { channel: "fxNotes", kind: "note", every: 0.9, size: 0.5, life: 2.4,
    at: (a, i) => new Vector3(a.crown.x + (i % 2 ? 1 : -1) * a.unit * 2.6, a.noseBottom.y + a.unit * 0.5, a.eyeL.z),
    drift: (i) => new Vector3((i % 2 ? 1 : -1) * 0.5, 1.1, 0) },
  { channel: "fxZzz", kind: "zzz", every: 1.6, size: 0.6, life: 3,
    at: (a) => new Vector3(a.crown.x + a.unit * 2.4, a.eyeL.y + a.unit * 2.2, a.eyeL.z * 0.6),
    drift: () => new Vector3(0.35, 0.9, 0) },
  { channel: "fxQuestion", kind: "question", every: 0, size: 0.6, at: (a) => new Vector3(a.crown.x + a.unit * 3, a.eyeL.y + a.unit * 2.4, a.eyeL.z * 0.5) },
  { channel: "fxAnger", kind: "anger", every: 0, size: 0.5, at: (a) => new Vector3(a.crown.x + a.unit * 2.8, a.eyeL.y + a.unit * 2.6, a.eyeL.z * 0.6) },
  { channel: "fxSweat", kind: "sweat", every: 0, size: 0.6, at: (a) => new Vector3(a.crown.x - a.unit * 3, a.eyeL.y + a.unit * 2.6, a.eyeL.z * 0.5) },
  { channel: "fxDots", kind: "dots", every: 0, size: 0.75, at: (a) => new Vector3(a.crown.x + a.unit * 3.4, a.eyeL.y + a.unit * 2.8, a.eyeL.z * 0.5) },
  { channel: "fxListen", kind: "listen", every: 0, size: 0.5, at: (a) => new Vector3(a.crown.x + a.unit * 3.2, a.eyeL.y + a.unit * 2.2, a.eyeL.z * 0.5) },
  { channel: "fxExclaim", kind: "exclaim", every: 0, size: 0.6, at: (a) => new Vector3(a.crown.x, a.eyeL.y + a.unit * 3.4, a.eyeL.z * 0.5) },
  { channel: "fxTear", kind: "tear", every: 2.4, size: 0.22, life: 2.2,
    at: (a) => new Vector3(a.eyeR.x - a.unit * 0.15, a.eyeR.y - a.eyeSize * 0.45, a.eyeR.z + a.unit * 0.1),
    drift: () => new Vector3(-0.05, -0.55, 0.05) },
  { channel: "fxSparkle", kind: "sparkle", every: 0.6, size: 0.32, life: 1.1,
    at: (a, i) => new Vector3(a.crown.x + (i % 2 ? 1 : -1) * a.unit * (2.6 + (i % 3) * 0.5), a.eyeL.y + a.unit * (0.6 + (i % 4) * 0.6), a.eyeL.z * 0.8),
    drift: () => new Vector3(0, 0.15, 0) },
];

/** Floating and held effect icons, parented to the head bone. */
export class BunnyFx {
  private readonly textures = new Map<FxKind, CanvasTexture | null>();
  private readonly particles: Particle[] = [];
  private readonly timers = new Map<string, number>();
  private readonly held = new Map<string, Particle>();
  private spawnIndex = 0;
  enabled = true;

  constructor(private readonly a: FaceAnchors) {}

  private texture(kind: FxKind): CanvasTexture | null {
    if (!this.textures.has(kind)) this.textures.set(kind, drawIcon(kind));
    return this.textures.get(kind) ?? null;
  }

  private make(kind: FxKind, size: number, at: Vector3, held: boolean, drift = new Vector3(), life = 1): Particle | null {
    const map = this.texture(kind);
    if (!map) return null;
    const sprite = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
    sprite.name = `bunny_fx_${kind}`;
    sprite.renderOrder = 50;
    sprite.frustumCulled = false;
    sprite.position.copy(at);
    const s = size * this.a.unit * 2;
    sprite.scale.set(s, s, s);
    this.a.head.add(sprite);
    const p: Particle = { sprite, kind, age: 0, life, from: at.clone(), drift: drift.multiplyScalar(this.a.unit * 2), size: s, held };
    return p;
  }

  /** One-off burst (e.g. hearts when patted). */
  burst(kind: FxKind, n = 3): void {
    const e = EMITTERS.find((x) => x.kind === kind);
    if (!e || !this.enabled) return;
    for (let i = 0; i < n; i++) {
      const p = this.make(kind, e.size, e.at(this.a, this.spawnIndex++), false, e.drift?.(this.spawnIndex) ?? new Vector3(0, 1, 0), e.life ?? 1.6);
      if (p) {
        p.age = -i * 0.18;
        this.particles.push(p);
      }
    }
  }

  update(dt: number, w: MorphWeights, time: number, still: boolean): void {
    for (const e of EMITTERS) {
      const v = this.enabled ? (w[e.channel] ?? 0) : 0;
      if (e.every === 0) {
        let p = this.held.get(e.channel);
        if (v > 0.05 && !p) {
          p = this.make(e.kind, e.size, e.at(this.a, 0), true) ?? undefined;
          if (p) this.held.set(e.channel, p);
        }
        if (p) {
          const m = p.sprite.material as SpriteMaterial;
          m.opacity = Math.min(1, v * 1.4);
          const bob = still ? 0 : Math.sin(time * 2.4) * 0.04 * this.a.unit;
          const pulse = e.kind === "anger" && !still ? 1 + 0.12 * Math.sin(time * 7) : 1;
          p.sprite.position.set(p.from.x, p.from.y + bob, p.from.z);
          p.sprite.scale.setScalar(p.size * (0.6 + 0.4 * Math.min(1, v * 1.5)) * pulse);
          if (v <= 0.02) {
            this.dispose1(p);
            this.held.delete(e.channel);
          }
        }
      } else if (v > 0.3 && !still) {
        const t = (this.timers.get(e.channel) ?? 0) - dt;
        if (t <= 0 && this.particles.length < 14) {
          const i = this.spawnIndex++;
          const p = this.make(e.kind, e.size * (0.75 + 0.25 * v), e.at(this.a, i), false, e.drift?.(i) ?? new Vector3(0, 1, 0), e.life ?? 1.6);
          if (p) this.particles.push(p);
          this.timers.set(e.channel, e.every / Math.max(0.5, v));
        } else this.timers.set(e.channel, t);
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      const k = Math.max(0, p.age) / p.life;
      if (k >= 1) {
        this.dispose1(p);
        this.particles.splice(i, 1);
        continue;
      }
      const m = p.sprite.material as SpriteMaterial;
      m.opacity = p.age < 0 ? 0 : Math.min(1, k * 6) * (1 - Math.max(0, (k - 0.6) / 0.4));
      p.sprite.position.copy(p.from).addScaledVector(p.drift, Math.max(0, p.age));
      if (p.kind === "heart" || p.kind === "note") p.sprite.position.x += Math.sin(p.age * 4 + i) * 0.05 * this.a.unit;
      const grow = p.kind === "zzz" ? 0.6 + k * 0.8 : p.kind === "sparkle" ? Math.sin(k * Math.PI) : 0.8 + 0.2 * Math.min(1, k * 5);
      p.sprite.scale.setScalar(p.size * grow);
    }
  }

  private dispose1(p: Particle): void {
    p.sprite.removeFromParent();
    (p.sprite.material as SpriteMaterial).dispose();
  }

  clear(): void {
    for (const p of this.particles) this.dispose1(p);
    this.particles.length = 0;
    for (const p of this.held.values()) this.dispose1(p);
    this.held.clear();
  }

  dispose(): void {
    this.clear();
    for (const t of this.textures.values()) t?.dispose();
  }
}

// ------------------------------------------------------------------------------------------------ hearts

function heartShape(): Shape {
  const s = new Shape();
  s.moveTo(0, -0.35);
  s.bezierCurveTo(-0.9, 0.25, -0.45, 0.95, 0, 0.45);
  s.bezierCurveTo(0.45, 0.95, 0.9, 0.25, 0, -0.35);
  return s;
}

function heartGeometry(depth: number): ExtrudeGeometry {
  const g = new ExtrudeGeometry(heartShape(), { depth, bevelEnabled: true, bevelThickness: depth * 0.6, bevelSize: 0.08, bevelSegments: 3, curveSegments: 10 });
  g.center();
  return g;
}

const HEART_RED = () => new MeshPhysicalMaterial({ name: "bunny_heart", color: new Color("#e8333f"), roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15, sheen: 0.4 });

/** Two heart-shaped eyes over the real ones (which shrink away underneath while these show). */
export class HeartEyes {
  private readonly meshes: Mesh[] = [];
  constructor(private readonly a: FaceAnchors) {
    const geo = heartGeometry(0.25);
    const mat = HEART_RED();
    for (const e of [a.eyeL, a.eyeR]) {
      const m = new Mesh(geo, mat);
      m.name = "bunny_heart_eye";
      m.position.set(e.x, e.y, e.z + a.unit * 0.12);
      m.visible = false;
      m.renderOrder = 41;
      m.castShadow = false;
      a.head.add(m);
      this.meshes.push(m);
    }
  }
  update(w: number, time: number, still: boolean): void {
    const s = this.a.eyeSize * 1.25 * Math.min(1, w * 1.3) * (still ? 1 : 1 + 0.08 * Math.sin(time * 6));
    for (const m of this.meshes) {
      m.visible = w > 0.04;
      m.scale.setScalar(Math.max(1e-4, s));
    }
  }
  dispose(): void {
    for (const m of this.meshes) {
      m.removeFromParent();
    }
    this.meshes[0]?.geometry.dispose();
    (this.meshes[0]?.material as MeshPhysicalMaterial | undefined)?.dispose();
  }
}

/** A small red heart the bunny holds against its chest (Caring). */
export class HeartProp {
  readonly mesh: Mesh;
  private shown = 0;
  constructor(private readonly chest: Bone, at: Vector3, private readonly size: number) {
    this.mesh = new Mesh(heartGeometry(0.35), HEART_RED());
    this.mesh.name = "bunny_heart_prop";
    this.mesh.position.copy(at);
    this.mesh.visible = false;
    this.mesh.castShadow = true;
    chest.add(this.mesh);
  }
  update(w: number, dt: number, time: number, still: boolean): void {
    // pops in with a little overshoot, then beats softly
    this.shown += (w - this.shown) * (1 - Math.exp(-dt * 9));
    const k = this.shown;
    const pop = k < 0.98 ? k * (1 + 0.25 * Math.sin(k * Math.PI)) : 1;
    const beat = still ? 1 : 1 + 0.06 * Math.max(0, Math.sin(time * 5.5)) ** 8;
    this.mesh.visible = k > 0.03;
    this.mesh.scale.setScalar(Math.max(1e-4, this.size * pop * beat));
  }
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshPhysicalMaterial).dispose();
  }
}
