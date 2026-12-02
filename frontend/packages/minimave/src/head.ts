/**
 * Sculpted (SDF) head for Mini Mave: skull, forehead, cheekbones, jaw, chin, eye sockets,
 * nose bridge/tip/alae with nostrils, separate lips with a real mouth slit, ears and neck.
 * Real eyeballs (iris/pupil texture + glossy cornea), eyelids that close over the eyes,
 * strand eyebrows, teeth. All facial motion comes from procedural deformation fields that
 * are baked into morph targets (the same fields move skin, lips, teeth, brows and beard).
 */
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Raycaster,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type Material,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ellipsoid, gauss, mesh, roundCone, sphere, sstep, subtract, union, capsule, type Sdf, type V3 } from "./sdf";
import type { Rig } from "./core";

/** Head centre (world, bind pose). Everything below is relative to it. */
export const HC = new Vector3(0, 1.578, 0.0);
const P = (x: number, y: number, z: number): V3 => [HC.x + x, HC.y + y, HC.z + z];

export const SKIN_HEX = "#a86c4b";
export const LIP_HEX = "#8a4e42";

// key landmarks (relative to HC)
export const L = {
  eye: { x: 0.0318, y: 0.008, z: 0.0712, r: 0.0124 },
  mouth: { x: 0, y: -0.068, z: 0.101 },
  jawPivot: { x: 0, y: -0.028, z: -0.018 },
  brow: { y: 0.03, z: 0.08 },
};

// ------------------------------------------------------------------ the head field
export function headField(): Sdf {
  const rotY = (a: number) => new Matrix4().makeRotationY(a);
  const big = union([
    ellipsoid(P(0, 0.028, -0.022), [0.078, 0.094, 0.098]),            // cranium
    ellipsoid(P(0, 0.04, 0.03), [0.066, 0.06, 0.066]),                // forehead
    ellipsoid(P(0, -0.012, 0.03), [0.061, 0.072, 0.064]),             // midface
    ellipsoid(P(0, -0.062, 0.07), [0.034, 0.03, 0.03]),               // muzzle (maxilla/teeth support)
    ellipsoid(P(0.041, -0.038, 0.055), [0.027, 0.026, 0.024]),        // cheeks
    ellipsoid(P(-0.041, -0.038, 0.055), [0.027, 0.026, 0.024]),
    roundCone(P(0.056, -0.03, -0.004), P(0.02, -0.094, 0.066), 0.02, 0.016), // jaw
    roundCone(P(-0.056, -0.03, -0.004), P(-0.02, -0.094, 0.066), 0.02, 0.016),
    ellipsoid(P(0, -0.098, 0.076), [0.025, 0.02, 0.02]),              // chin
    ellipsoid(P(0.046, -0.015, 0.058), [0.021, 0.014, 0.018]),        // cheekbones
    ellipsoid(P(-0.046, -0.015, 0.058), [0.021, 0.014, 0.018]),
    capsule(P(-0.043, 0.027, 0.079), P(0.043, 0.027, 0.079), 0.0095), // brow ridge
    roundCone(P(0, -0.21, -0.015), P(0, -0.07, -0.022), 0.05, 0.046), // neck
  ], 0.018);
  // fine features blend with a tight radius so they keep their shape
  const skull = union([
    big,
    roundCone(P(0, 0.012, 0.087), P(0, -0.03, 0.115), 0.0062, 0.0082),  // nose bridge
    sphere(P(0, -0.0365, 0.1135), 0.0105),                               // nose tip
    sphere(P(0.0122, -0.042, 0.1015), 0.0078),                           // alae
    sphere(P(-0.0122, -0.042, 0.1015), 0.0078),
    ellipsoid(P(0, -0.0625, 0.0985), [0.0235, 0.0066, 0.0115]),         // upper lip
    ellipsoid(P(0, -0.0742, 0.0958), [0.021, 0.0074, 0.0115]),          // lower lip
    ellipsoid(P(0.079, -0.006, -0.008), [0.011, 0.03, 0.019], rotY(-0.3)), // ears
    ellipsoid(P(-0.079, -0.006, -0.008), [0.011, 0.03, 0.019], rotY(0.3)),
  ], 0.006);
  let f = skull;
  for (const s of [1, -1]) {
    f = subtract(f, ellipsoid(P(L.eye.x * s, L.eye.y, 0.084), [0.0205, 0.0138, 0.016]), 0.009); // eye socket
    f = subtract(f, ellipsoid(P(0.0068 * s, -0.047, 0.1055), [0.004, 0.0027, 0.0056]), 0.0015);   // nostril
    f = subtract(f, ellipsoid(P(0.088 * s, -0.008, -0.006), [0.006, 0.018, 0.011], rotY(-0.3 * s)), 0.004); // concha
  }
  f = subtract(f, ellipsoid(P(0, L.mouth.y, 0.1), [0.025, 0.00065, 0.024]), 0.0009); // mouth slit
  return f;
}

export function headBounds(): { min: V3; max: V3 } {
  return { min: P(-0.11, -0.215, -0.13), max: P(0.11, 0.15, 0.13) };
}

// ------------------------------------------------------------------ deformation fields (relative coords)
type Field = (p: Vector3, d: Vector3) => void;
const rel = (p: Vector3) => [p.x - HC.x, p.y - HC.y, p.z - HC.z] as const;
const M = L.mouth;

function jawWeight(p: Vector3): number {
  const [x, y, z] = rel(p);
  const nearMouth = Math.exp(-((x / 0.035) ** 2 + ((y - M.y) / 0.03) ** 2));
  const sharp = sstep(M.y + 0.0016, M.y - 0.0016, y);
  const soft = sstep(M.y + 0.012, M.y - 0.03, y);
  let w = soft + (sharp - soft) * nearMouth;
  w *= sstep(-0.07, -0.02, z) * sstep(-0.2, -0.13, y); // not the back of the head / lower neck
  return w;
}

export const FIELDS: Record<string, Field> = {
  jawOpen: (p, d) => {
    const w = jawWeight(p);
    if (w <= 0) return;
    const a = 0.3 * w;
    const [x, y, z] = rel(p);
    const py = y - L.jawPivot.y, pz = z - L.jawPivot.z;
    const ny = py * Math.cos(a) + pz * Math.sin(a);
    const nz = -py * Math.sin(a) + pz * Math.cos(a);
    d.set(0, ny - py, nz - pz);
    void x;
  },
  smile_L: (p, d) => corner(p, d, 1, [0.0045, 0.0058, -0.0032]),
  smile_R: (p, d) => corner(p, d, -1, [0.0045, 0.0058, -0.0032]),
  frown: (p, d) => {
    corner(p, d, 1, [0.0005, -0.0048, -0.0008]);
    const e = new Vector3();
    corner(p, e, -1, [0.0005, -0.0048, -0.0008]);
    d.add(e);
  },
  mouthWide: (p, d) => {
    corner(p, d, 1, [0.0055, 0.0004, -0.0024]);
    const e = new Vector3();
    corner(p, e, -1, [0.0055, 0.0004, -0.0024]);
    d.add(e);
  },
  pucker: (p, d) => {
    const [x, y, z] = rel(p);
    const g = Math.exp(-((x / 0.028) ** 2 + ((y - M.y) / 0.018) ** 2 + ((z - M.z) / 0.03) ** 2));
    d.set(-x * 0.45 * g, 0, 0.0065 * g);
  },
  press: (p, d) => {
    const [x, y, z] = rel(p);
    const g = Math.exp(-((x / 0.026) ** 2 + ((y - M.y) / 0.012) ** 2 + ((z - M.z) / 0.03) ** 2));
    d.set(0, (y > M.y ? -0.0013 : 0.0016) * g, -0.0012 * g);
  },
  lowerLipIn: (p, d) => {
    const g = gaussR(p, [0, M.y - 0.007, M.z - 0.002], 0.013);
    d.set(0, 0.0022 * g, -0.0055 * g);
  },
  upperLipUp: (p, d) => {
    const g = gaussR(p, [0, M.y + 0.006, M.z], 0.013);
    d.set(0, 0.0028 * g, -0.0006 * g);
  },
  cheekRaise: (p, d) => {
    const g = gaussR(p, [0.042, -0.04, 0.082], 0.022) + gaussR(p, [-0.042, -0.04, 0.082], 0.022);
    d.set(0, 0.003 * g, 0.0022 * g);
  },
  browUp_L: (p, d) => brow(p, d, 1, [0, 0.0048, 0.0006]),
  browUp_R: (p, d) => brow(p, d, -1, [0, 0.0048, 0.0006]),
  browDown: (p, d) => {
    brow(p, d, 1, [-0.0015, -0.0032, 0.0016]);
    const e = new Vector3();
    brow(p, e, -1, [-0.0015, -0.0032, 0.0016]);
    d.add(e);
  },
  browInnerUp: (p, d) => {
    const g = gaussR(p, [0.016, L.brow.y, L.brow.z + 0.004], 0.016) + gaussR(p, [-0.016, L.brow.y, L.brow.z + 0.004], 0.016);
    d.set(0, 0.0045 * g, 0);
  },
  noseSneer: (p, d) => {
    const g = gaussR(p, [0.012, -0.037, 0.102], 0.012) + gaussR(p, [-0.012, -0.037, 0.102], 0.012);
    d.set(0, 0.0018 * g, 0);
  },
};

function gaussR(p: Vector3, c: V3, r: number) {
  return gauss(p, [HC.x + c[0], HC.y + c[1], HC.z + c[2]], r);
}
function corner(p: Vector3, d: Vector3, s: number, v: V3) {
  const g = gaussR(p, [0.024 * s, M.y + 0.001, M.z - 0.007], 0.017);
  const cheek = gaussR(p, [0.042 * s, -0.045, 0.08], 0.024) * 0.5;
  d.set(v[0] * s * g, v[1] * g + 0.004 * cheek, v[2] * g + 0.003 * cheek);
}
function brow(p: Vector3, d: Vector3, s: number, v: V3) {
  const [x, y] = rel(p);
  const g = gaussR(p, [0.034 * s, L.brow.y, L.brow.z], 0.026) * sstep(-0.01, 0.01, y) * (x * s > -0.005 ? 1 : 0.3);
  d.set(v[0] * s * g, v[1] * g, v[2] * g);
}

/** Morph targets on face-surface meshes = combos of the fields above. */
export const FACE_MORPHS: Record<string, [string, number][]> = {
  jawOpen: [["jawOpen", 1]],
  mouthOpen: [["jawOpen", 0.55]],
  smile: [["smile_L", 1], ["smile_R", 1], ["cheekRaise", 0.6]],
  smileOpen: [["smile_L", 1], ["smile_R", 1], ["jawOpen", 0.4], ["upperLipUp", 0.6], ["cheekRaise", 0.8]],
  smile_L: [["smile_L", 1]],
  smile_R: [["smile_R", 1]],
  smirk_L: [["smile_L", 0.9], ["press", 0.3]],
  frown: [["frown", 1]],
  pout: [["pucker", 0.55], ["frown", 0.3]],
  mouthWide: [["mouthWide", 1]],
  press: [["press", 1]],
  cheekRaise: [["cheekRaise", 1]],
  browUp: [["browUp_L", 1], ["browUp_R", 1]],
  browUp_L: [["browUp_L", 1]],
  browUp_R: [["browUp_R", 1]],
  browDown: [["browDown", 1]],
  browInnerUp: [["browInnerUp", 1]],
  noseSneer: [["noseSneer", 1]],
  viseme_A: [["jawOpen", 0.75], ["mouthWide", 0.15]],
  viseme_E: [["jawOpen", 0.3], ["mouthWide", 0.65], ["upperLipUp", 0.35]],
  viseme_I: [["jawOpen", 0.15], ["mouthWide", 0.75], ["smile_L", 0.2], ["smile_R", 0.2]],
  viseme_O: [["jawOpen", 0.5], ["pucker", 0.7]],
  viseme_U: [["jawOpen", 0.18], ["pucker", 1]],
  viseme_MBP: [["press", 1]],
  viseme_FV: [["jawOpen", 0.1], ["lowerLipIn", 1]],
  viseme_L: [["jawOpen", 0.4], ["mouthWide", 0.2], ["upperLipUp", 0.2]],
};

export function faceMorphs(g: BufferGeometry, names = Object.keys(FACE_MORPHS)): Record<string, Float32Array> {
  const out: Record<string, Float32Array> = {};
  const tmp = new Vector3();
  for (const name of names) {
    const combo = FACE_MORPHS[name];
    out[name] = displacedCombo(g, combo, tmp);
  }
  return out;
}

function displacedCombo(g: BufferGeometry, combo: [string, number][], tmp: Vector3): Float32Array {
  const pos = g.getAttribute("position");
  const out = new Float32Array(pos.count * 3);
  const p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    let dx = 0, dy = 0, dz = 0;
    for (const [f, w] of combo) {
      tmp.set(0, 0, 0);
      FIELDS[f](p, tmp);
      dx += tmp.x * w; dy += tmp.y * w; dz += tmp.z * w;
    }
    out[i * 3] = p.x + dx; out[i * 3 + 1] = p.y + dy; out[i * 3 + 2] = p.z + dz;
  }
  return out;
}

// ------------------------------------------------------------------ head mesh
export interface HeadBuild {
  geometry: BufferGeometry;
  raycastMesh: Mesh;
  field: Sdf;
}

export function buildHeadGeometry(step = 0.003): HeadBuild {
  const field = headField();
  const { min, max } = headBounds();
  const g = mesh(field, { min, max, step, project: 2 });
  // vertex colours: skin, lips, mouth interior
  const pos = g.getAttribute("position");
  const col = new Float32Array(pos.count * 3);
  const skin = new Color(SKIN_HEX), lip = new Color(LIP_HEX), inner = new Color("#3a1414"), c = new Color();
  const cheek = new Color("#c0705a");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - HC.x, y = pos.getY(i) - HC.y, z = pos.getZ(i) - HC.z;
    c.copy(skin);
    // lips
    const lipW = Math.exp(-((x / 0.022) ** 2 + ((y - (M.y - 0.0005)) / 0.0105) ** 2)) * sstep(0.083, 0.096, z);
    c.lerp(lip, Math.min(1, lipW * 1.4));
    // warmer cheeks / nose tip
    c.lerp(cheek, 0.12 * (Math.exp(-(((Math.abs(x) - 0.045) / 0.02) ** 2 + ((y + 0.03) / 0.02) ** 2)) + Math.exp(-((x / 0.012) ** 2 + ((y + 0.037) / 0.01) ** 2))));
    void 0;
    // mouth interior (inside the slit)
    const inside = Math.abs(y - M.y) < 0.0055 && Math.abs(x) < 0.026 && z < 0.1;
    if (inside) c.copy(inner);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  const raycastMesh = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }));
  raycastMesh.updateMatrixWorld(true);
  return { geometry: g, raycastMesh, field };
}

export function skinMaterial(): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.52, sheen: 0.35, sheenColor: new Color("#ff9a7a"), sheenRoughness: 0.6, clearcoat: 0.05 });
  m.name = "skin";
  return m;
}

// ------------------------------------------------------------------ eyes
function irisTexture(): CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const g = c.getContext("2d")!;
  // v = 0 (top of canvas) is the pole that faces forward after rotation
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, "#050302");
  grad.addColorStop(0.085, "#0a0604");   // pupil
  grad.addColorStop(0.095, "#3b2313");
  grad.addColorStop(0.2, "#5c3a20");    // iris
  grad.addColorStop(0.235, "#2a170c");   // limbal ring
  grad.addColorStop(0.255, "#f3ece6");   // sclera
  grad.addColorStop(0.6, "#efe2dc");
  grad.addColorStop(1.0, "#d9b9ad");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 256);
  // iris fibres
  g.globalAlpha = 0.25;
  for (let i = 0; i < 64; i += 2) {
    g.fillStyle = i % 4 ? "#7a5130" : "#2d1a0d";
    g.fillRect(i, 24, 1, 22);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export interface EyeBuild {
  eyes: Mesh;
  lids: Mesh;
}

const LOOK = 0.26; // radians for eyeLook morphs

function rotateAbout(p: Vector3, c: Vector3, ax: "x" | "y", a: number): Vector3 {
  const q = p.clone().sub(c);
  if (ax === "y") q.set(q.x * Math.cos(a) + q.z * Math.sin(a), q.y, -q.x * Math.sin(a) + q.z * Math.cos(a));
  else q.set(q.x, q.y * Math.cos(a) - q.z * Math.sin(a), q.y * Math.sin(a) + q.z * Math.cos(a));
  return q.add(c);
}

export function buildEyes(): EyeBuild {
  const balls: BufferGeometry[] = [];
  const corneas: BufferGeometry[] = [];
  const centers: Vector3[] = [];
  for (const s of [1, -1]) {
    const c = new Vector3(HC.x + L.eye.x * s, HC.y + L.eye.y, HC.z + L.eye.z);
    centers.push(c);
    const b = new SphereGeometry(L.eye.r, 32, 24);
    b.rotateX(Math.PI / 2); // north pole (v=1 → texture top) faces +Z
    b.rotateY(-0.06 * s);   // slight natural outward gaze
    b.translate(c.x, c.y, c.z);
    balls.push(b);
    const co = new SphereGeometry(L.eye.r * 0.62, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.32);
    co.rotateX(Math.PI / 2);
    co.translate(c.x, c.y, c.z + L.eye.r * 0.42);
    corneas.push(co);
  }
  const g = mergeGeometries([...balls, ...corneas], true)!;
  // eyeLook morphs rotate each eye about its own centre
  const pos = g.getAttribute("position");
  const morph = (ax: "x" | "y", a: number) => {
    const out = new Float32Array(pos.count * 3);
    const p = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const c = p.x >= HC.x ? centers[0] : centers[1];
      const r = rotateAbout(p, c, ax, a);
      out.set([r.x, r.y, r.z], i * 3);
    }
    return out;
  };
  const morphs = { eyeLookLeft: morph("y", LOOK), eyeLookRight: morph("y", -LOOK), eyeLookUp: morph("x", -LOOK * 0.7), eyeLookDown: morph("x", LOOK * 0.7) };
  const ballMat = new MeshStandardMaterial({ color: "#ffffff", map: irisTexture() ?? null, roughness: 0.35 });
  ballMat.name = "eyeball";
  const corneaMat = new MeshPhysicalMaterial({ color: "#ffffff", transparent: true, opacity: 0.18, roughness: 0.02, clearcoat: 1, depthWrite: false });
  corneaMat.name = "cornea";
  const eyes = withMorphs(new Mesh(g, [ballMat, ballMat, corneaMat, corneaMat]), morphs);
  eyes.name = "face_eyes";
  return { eyes, lids: buildLids(centers) };
}

/** Eyelids: spherical shells hugging the eyeball; edge elevation is what blink/squint/wide change. */
function buildLids(centers: Vector3[]): Mesh {
  const R = L.eye.r * 1.09;
  const NU = 22, NV = 9;
  const UP_OPEN = 0.54, UP_CLOSED = -0.42, LOW_OPEN = -0.56, LOW_SQUINT = -0.2;
  const positions: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  const params: { s: number; upper: boolean; u: number; v: number }[] = [];
  const skin = new Color(SKIN_HEX).multiplyScalar(0.92), lash = new Color("#150c08");
  const point = (c: Vector3, s: number, az: number, el: number) => {
    // az: around Y (0 = forward); el: elevation
    const x = Math.sin(az) * Math.cos(el), y = Math.sin(el), z = Math.cos(az) * Math.cos(el);
    return new Vector3(c.x + x * R * (1 + 0.15 * Math.abs(Math.sin(az))), c.y + y * R, c.z + z * R);
  };
  const edge = (upper: boolean, az: number, open: number) => (upper ? open + 0.12 * Math.cos(az * 1.2) - 0.12 : open - 0.08 * Math.cos(az * 1.2) + 0.08);
  centers.forEach((c, ci) => {
    const s = ci === 0 ? 1 : -1;
    for (const upper of [true, false]) {
      const base = positions.length / 3;
      for (let j = 0; j <= NV; j++) {
        for (let i = 0; i <= NU; i++) {
          const u = i / NU, v = j / NV;
          const az = (u - 0.5) * 2.3 + 0.05 * s;
          const e0 = edge(upper, az, upper ? UP_OPEN : LOW_OPEN);
          const far = upper ? 1.45 : -1.45;
          const el = e0 + (far - e0) * v;
          const p = point(c, s, az, el);
          positions.push(p.x, p.y, p.z);
          const col = v < 0.12 ? lash : skin;
          colors.push(col.r, col.g, col.b);
          params.push({ s, upper, u, v });
        }
      }
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
        const a = base + j * (NU + 1) + i, b = a + 1, cc = a + NU + 1, d = cc + 1;
        index.push(a, cc, b, b, cc, d);
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const build = (upOpen: (s: number) => number, lowOpen: (s: number) => number) => {
    const out = new Float32Array(positions.length);
    params.forEach((pr, k) => {
      const c = centers[pr.s === 1 ? 0 : 1];
      const az = (pr.u - 0.5) * 2.3 + 0.05 * pr.s;
      const e0 = edge(pr.upper, az, pr.upper ? upOpen(pr.s) : lowOpen(pr.s));
      const far = pr.upper ? 1.45 : -1.45;
      const p = point(c, pr.s, az, e0 + (far - e0) * pr.v);
      out.set([p.x, p.y, p.z], k * 3);
    });
    return out;
  };
  const morphs = {
    blink_L: build((s) => (s === 1 ? UP_CLOSED : UP_OPEN), () => LOW_OPEN),
    blink_R: build((s) => (s === -1 ? UP_CLOSED : UP_OPEN), () => LOW_OPEN),
    eyeHappy: build(() => -0.12, () => -0.1),
    eyeWide: build(() => 0.62, () => -0.62),
    eyeSquint: build(() => 0.22, () => LOW_SQUINT),
  };
  const mat = new MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.6, side: DoubleSide });
  mat.name = "eyelids";
  const m = withMorphs(new Mesh(g, mat), morphs);
  m.name = "face_lids";
  return m;
}

export function withMorphs<T extends Mesh>(m: T, morphs: Record<string, Float32Array>): T {
  const names = Object.keys(morphs);
  m.geometry.morphAttributes.position = names.map((k) => new BufferAttribute(morphs[k], 3));
  m.geometry.morphTargetsRelative = false;
  m.morphTargetDictionary = Object.fromEntries(names.map((k, i) => [k, i]));
  m.morphTargetInfluences = names.map(() => 0);
  return m;
}

// ------------------------------------------------------------------ surface placement helpers
export class SurfaceProbe {
  private ray = new Raycaster();
  constructor(private target: Mesh) {}
  /** Project a point toward the head surface along the direction from the head centre. */
  onSurface(p: Vector3, lift = 0): { point: Vector3; normal: Vector3 } | null {
    const dir = p.clone().sub(HC).normalize();
    this.ray.set(HC.clone().addScaledVector(dir, 0.3), dir.clone().negate());
    const hit = this.ray.intersectObject(this.target, false)[0];
    if (!hit) return null;
    const n = hit.face ? hit.face.normal.clone() : dir;
    return { point: hit.point.clone().addScaledVector(n, lift), normal: n };
  }
}

// ------------------------------------------------------------------ eyebrows (strand ribbons)
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function buildBrows(probe: SurfaceProbe): Mesh {
  const rand = rng(11);
  const positions: number[] = [];
  const index: number[] = [];
  for (const s of [1, -1]) {
    for (let k = 0; k < 340; k++) {
      const t = rand();                               // 0 inner .. 1 outer
      const x = (0.012 + t * 0.047) * s;
      const ymid = L.brow.y - 0.002 + Math.sin(Math.PI * Math.min(1, t * 1.15)) * 0.0055 - t * 0.003;
      const thick = 0.0085 * (1 - 0.55 * t);
      const y = ymid + (rand() - 0.5) * thick;
      const root = probe.onSurface(new Vector3(HC.x + x, HC.y + y, HC.z + 0.09), 0.0007);
      if (!root) continue;
      // strands point outward along the brow, lifted slightly; inner hairs point more upward
      const dir = new Vector3(s * (0.4 + 0.6 * t), 0.55 - 0.45 * t + (rand() - 0.5) * 0.3, 0.05).normalize();
      const len = 0.0055 + rand() * 0.0035;
      const side = new Vector3().crossVectors(dir, root.normal).normalize().multiplyScalar(0.00045);
      const tip = root.point.clone().addScaledVector(dir, len).addScaledVector(root.normal, 0.0006);
      const base = positions.length / 3;
      for (const q of [root.point.clone().add(side), root.point.clone().sub(side), tip]) positions.push(q.x, q.y, q.z);
      index.push(base, base + 1, base + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const morphs = faceMorphs(g, ["browUp", "browUp_L", "browUp_R", "browDown", "browInnerUp"]);
  const mat = new MeshStandardMaterial({ color: "#140d09", roughness: 0.8, side: DoubleSide });
  mat.name = "brows";
  const m = withMorphs(new Mesh(g, mat), morphs);
  m.name = "face_brows";
  return m;
}

// ------------------------------------------------------------------ teeth (upper fixed, lower follows the jaw)
export function buildTeeth(): Mesh {
  const parts: BufferGeometry[] = [];
  for (const [dy, dz, w] of [[0.0062, -0.017, 0.0185], [-0.0072, -0.018, 0.0165]] as const) {
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8 - 0.5) * 1.9;
      const t = new SphereGeometry(1, 10, 8);
      t.scale(0.0032, 0.0042, 0.0022);
      t.rotateY(a);
      t.translate(HC.x + Math.sin(a) * w, HC.y + M.y + dy, HC.z + M.z + dz - (1 - Math.cos(a)) * w * 0.9);
      parts.push(t);
    }
  }
  const g = mergeGeometries(parts, false)!;
  const morphs = faceMorphs(g, Object.keys(FACE_MORPHS));
  const mat = new MeshStandardMaterial({ color: "#f4efe6", roughness: 0.3 });
  mat.name = "teeth";
  const m = withMorphs(new Mesh(g, mat), morphs);
  m.name = "face_teeth";
  return m;
}

export type { Material };
