import { Float32BufferAttribute, type BufferGeometry, type Mesh } from "three";

/**
 * Face shapes for the Mini Bunny, made in code from the model's own eye, eyebrow and nose meshes.
 *
 * The supplied model has no mouth, no brow shapes and only three (broken) eye shapes, which is why every mood used to
 * look the same. Each face part here is a pair of small islands (left and right) in the meshes' shared object space
 * (y up, x to the bunny's left, z forward). A shape moves each vertex by an offset computed from where it sits in its
 * island: `u` across (-1 inner … +1 outer), `v` up (-1 bottom … +1 top). Shapes are relative morph targets, so they
 * blend with each other and with the engine's expression weights.
 */

export type Side = "L" | "R";
/** Offset (dx, dy, dz) for a vertex at (u, v) in an island of half-width `w` and half-height `h`. */
type ShapeFn = (u: number, v: number, w: number, h: number) => [number, number, number];

interface Island {
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** +1 when outward is +x (the bunny's left), -1 otherwise. */
  out: number;
}

/** Splits the vertices into the two islands (left = +x) and measures each. */
export function measureIslands(geo: BufferGeometry): { side: Uint8Array; islands: [Island, Island] } {
  const pos = geo.getAttribute("position");
  const n = pos.count;
  const xs: number[] = [];
  for (let i = 0; i < n; i++) xs.push(pos.getX(i));
  // the two islands mirror each other about the face's middle line
  let lo = Infinity, hi = -Infinity;
  for (const x of xs) {
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  }
  const split = (lo + hi) / 2;
  const side = new Uint8Array(n);
  const box = [
    [Infinity, -Infinity, Infinity, -Infinity],
    [Infinity, -Infinity, Infinity, -Infinity],
  ];
  for (let i = 0; i < n; i++) {
    const k = xs[i] >= split ? 0 : 1;
    side[i] = k;
    const b = box[k];
    b[0] = Math.min(b[0], xs[i]);
    b[1] = Math.max(b[1], xs[i]);
    b[2] = Math.min(b[2], pos.getY(i));
    b[3] = Math.max(b[3], pos.getY(i));
  }
  const island = (k: number): Island => {
    const b = box[k];
    return { cx: (b[0] + b[1]) / 2, cy: (b[2] + b[3]) / 2, w: Math.max(1e-6, (b[1] - b[0]) / 2), h: Math.max(1e-6, (b[3] - b[2]) / 2), out: k === 0 ? 1 : -1 };
  };
  return { side, islands: [island(0), island(1)] };
}

/** Builds one relative morph target; `which` limits it to one side. */
function shape(geo: BufferGeometry, m: ReturnType<typeof measureIslands>, fn: ShapeFn, which?: Side): Float32BufferAttribute {
  const pos = geo.getAttribute("position");
  const n = pos.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = m.side[i];
    if (which && (which === "L") !== (k === 0)) continue;
    const isl = m.islands[k];
    const u = ((pos.getX(i) - isl.cx) / isl.w) * isl.out; // +1 = outer edge
    const v = (pos.getY(i) - isl.cy) / isl.h;
    const [dx, dy, dz] = fn(u, v, isl.w, isl.h);
    a[i * 3] = dx * isl.out;
    a[i * 3 + 1] = dy;
    a[i * 3 + 2] = dz;
  }
  return new Float32BufferAttribute(a, 3);
}

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

/** Eye shapes, per side unless noted. Closed shapes keep a thin band (`t`) so the line stays visible. */
const EYE: Record<string, ShapeFn> = {
  // squashed shut onto a slightly curved line
  blink: (u, v, _w, h) => [0, -v * h * 0.93 - h * 0.04 * (1 - u * u), 0],
  // happy "^" arc: the whole eye becomes an upturned arc
  happy: (u, v, _w, h) => {
    const y = h * (0.42 * (1 - u * u) - 0.14) + v * h * 0.16;
    return [0, y - v * h, 0];
  },
  // content "‿" arc: closed, curving down (relaxed, calm, sleepy)
  relax: (u, v, _w, h) => {
    const y = -h * (0.32 * (1 - u * u) - 0.1) + v * h * 0.15;
    return [0, y - v * h, 0];
  },
  // laughing "> <": two strokes meeting at the inner corner
  laugh: (u, v, w, h) => {
    // the eye's width is laid along a ">" path (outer-top → inner apex → outer-bottom); its height becomes the
    // stroke's thickness, so the result is a thin chevron, not a filled wedge
    const ut = -0.75 + 1.35 * Math.abs(u);
    const y = -u * h * 0.55 + v * h * 0.17;
    return [(ut - u) * w, y - v * h, 0];
  },
  wide: (u, v, w, h) => [u * w * 0.3, v * h * 0.36 + h * 0.05, 0],
  squint: (_u, v, _w, h) => [0, -v * h * 0.48, 0],
  // droopy sad lid: the top of the eye falls away towards the outer corner
  sad: (u, v, _w, h) => [0, v > 0 ? -v * h * 0.62 * clamp(0.35 + 0.65 * (u + 1) / 2, 0, 1) : 0, 0],
  // cross (never scary): the top falls towards the inner corner
  angry: (u, v, _w, h) => [0, v > 0 ? -v * h * 0.62 * clamp(0.35 + 0.65 * (1 - u) / 2, 0, 1) : 0, 0],
  // heavy lid: the top half flattens (sleepy, mischievous half-closed eye)
  heavy: (_u, v, _w, h) => [0, v > 0.05 ? -(v - 0.05) * h * 0.9 : 0, 0],
};
/** Both-eye shapes. */
const EYES_BOTH: Record<string, ShapeFn> = {
  eyeHide: (u, v, w, h) => [-u * w * 0.95, -v * h * 0.95, -0.02 * h],
  eyeLookUp: (_u, _v, _w, h) => [0, h * 0.16, 0],
  eyeLookDown: (_u, _v, _w, h) => [0, -h * 0.16, 0],
};

/** Brows: lifted, lowered, worried (inner end up), cross (inner end down), and a happy arch. */
const BROW: Record<string, ShapeFn> = {
  browUp: (_u, _v, w) => [0, w * 0.75, w * 0.1],
  browDown: (u, _v, w) => [-0.06 * w * (1 - u), -w * 0.38, w * 0.03],
  browSad: (u, _v, w) => [0.04 * w * (1 - u), w * (0.95 * (1 - u) / 2 - 0.2 * (1 + u) / 2), w * 0.08],
  browAngry: (u, _v, w) => [-0.12 * w * (1 - u) / 2, w * (-0.7 * (1 - u) / 2 + 0.3 * (1 + u) / 2), w * 0.03],
  browArch: (u, _v, w) => [0, w * 0.3 * (1 - u * u), w * 0.04],
};

/** Names of every shape this module adds (and their order on each mesh). */
export const EYE_MORPHS = [
  ...Object.keys(EYE).flatMap((k) => (k === "blink" ? ["blink_L", "blink_R"] : [`${eyeName(k)}_L`, `${eyeName(k)}_R`])),
  "eyeHappy",
  ...Object.keys(EYES_BOTH),
  "eyeLookLeft",
  "eyeLookRight",
];
export const BROW_MORPHS = Object.keys(BROW).flatMap((k) => [`${k}_L`, `${k}_R`]);
export const NOSE_MORPHS = ["noseTwitch"];

function eyeName(k: string): string {
  return `eye${k[0].toUpperCase()}${k.slice(1)}`;
}

/** Replaces the eye mesh's shapes with the full set (blink_L/R and eyeHappy keep their old names). */
export function buildEyeMorphs(geo: BufferGeometry): string[] {
  const m = measureIslands(geo);
  const targets: Float32BufferAttribute[] = [];
  const names: string[] = [];
  for (const [k, fn] of Object.entries(EYE)) {
    for (const s of ["L", "R"] as Side[]) {
      names.push(k === "blink" ? `blink_${s}` : `${eyeName(k)}_${s}`);
      targets.push(shape(geo, m, fn, s));
    }
  }
  names.push("eyeHappy");
  targets.push(shape(geo, m, EYE.happy));
  for (const [k, fn] of Object.entries(EYES_BOTH)) {
    names.push(k);
    targets.push(shape(geo, m, fn));
  }
  // sideways gaze: both eyes slide the same way, in x (the bunny's left)
  const pos = geo.getAttribute("position");
  const slide = (dir: number) => {
    const a = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) a[i * 3] = dir * m.islands[m.side[i]].w * 0.14;
    return new Float32BufferAttribute(a, 3);
  };
  names.push("eyeLookLeft", "eyeLookRight");
  targets.push(slide(1), slide(-1));
  geo.morphAttributes.position = targets;
  geo.morphTargetsRelative = true;
  delete geo.morphAttributes.normal;
  return names;
}

export function buildBrowMorphs(geo: BufferGeometry): string[] {
  const m = measureIslands(geo);
  const names: string[] = [];
  const targets: Float32BufferAttribute[] = [];
  for (const [k, fn] of Object.entries(BROW)) {
    for (const s of ["L", "R"] as Side[]) {
      names.push(`${k}_${s}`);
      targets.push(shape(geo, m, fn, s));
    }
  }
  geo.morphAttributes.position = targets;
  geo.morphTargetsRelative = true;
  delete geo.morphAttributes.normal;
  return names;
}

/** A little upward scrunch of the nose (sniffing, a boop on the nose). */
export function buildNoseMorphs(geo: BufferGeometry): string[] {
  const pos = geo.getAttribute("position");
  geo.computeBoundingBox();
  const b = geo.boundingBox!;
  const cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2, h = (b.max.y - b.min.y) / 2;
  const a = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    a[i * 3] = (pos.getX(i) - cx) * 0.12;
    a[i * 3 + 1] = (cy - pos.getY(i)) * 0.14 + h * 0.18;
  }
  geo.morphAttributes.position = [new Float32BufferAttribute(a, 3)];
  geo.morphTargetsRelative = true;
  delete geo.morphAttributes.normal;
  return NOSE_MORPHS;
}

/** Points a mesh's morph dictionary at the new target names. */
export function bindMorphNames(mesh: Mesh, names: string[]): void {
  mesh.morphTargetDictionary = Object.fromEntries(names.map((n, i) => [n, i]));
  mesh.morphTargetInfluences = names.map(() => 0);
}
