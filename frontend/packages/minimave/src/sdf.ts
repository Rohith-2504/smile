/**
 * Signed-distance-field modelling + Surface Nets meshing.
 *
 * Shapes are blended with smooth minimum, so anatomy (cheekbones, nose, lips, muscles) flows
 * into one continuous surface instead of separate primitives. Meshing is a narrow-band naive
 * Surface Nets pass followed by Newton projection onto the exact surface and analytic normals.
 * Everything runs locally in the browser (no assets, no services).
 */
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from "three";

export type V3 = [number, number, number];
export interface Sdf {
  (x: number, y: number, z: number): number;
  /** Axis-aligned bounds (min, max) used for culling; omit for unbounded fields. */
  bounds?: [V3, V3];
}

// ------------------------------------------------------------------ smooth booleans
export const smin = (a: number, b: number, k: number) => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

// ------------------------------------------------------------------ primitives
function withBounds(f: Sdf, min: V3, max: V3): Sdf {
  f.bounds = [min, max];
  return f;
}

export function sphere(c: V3, r: number): Sdf {
  const [cx, cy, cz] = c;
  return withBounds((x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - r, [cx - r, cy - r, cz - r], [cx + r, cy + r, cz + r]);
}

/** Ellipsoid (iq's bound-corrected approximation), optional rotation matrix (world → local). */
export function ellipsoid(c: V3, r: V3, rot?: Matrix4): Sdf {
  const [cx, cy, cz] = c;
  const [rx, ry, rz] = r;
  const m = rot ? rot.clone().invert().elements : null;
  const R = Math.max(rx, ry, rz);
  return withBounds((x, y, z) => {
    let px = x - cx, py = y - cy, pz = z - cz;
    if (m) {
      const qx = m[0] * px + m[4] * py + m[8] * pz;
      const qy = m[1] * px + m[5] * py + m[9] * pz;
      const qz = m[2] * px + m[6] * py + m[10] * pz;
      px = qx; py = qy; pz = qz;
    }
    const k0 = Math.hypot(px / rx, py / ry, pz / rz);
    const k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz));
    return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  }, [cx - R, cy - R, cz - R], [cx + R, cy + R, cz + R]);
}

/** Round cone (capsule with different end radii) from a (r1) to b (r2). */
export function roundCone(a: V3, b: V3, r1: number, r2: number): Sdf {
  const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l2 = ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2];
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const R = Math.max(r1, r2);
  return withBounds((x, y, z) => {
    const pa0 = x - a[0], pa1 = y - a[1], pa2 = z - a[2];
    const yy = pa0 * ba[0] + pa1 * ba[1] + pa2 * ba[2];
    const zz = yy - l2;
    const xv0 = pa0 * l2 - ba[0] * yy, xv1 = pa1 * l2 - ba[1] * yy, xv2 = pa2 * l2 - ba[2] * yy;
    const x2 = xv0 * xv0 + xv1 * xv1 + xv2 * xv2;
    const y2 = yy * yy * l2;
    const z2 = zz * zz * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
  }, [Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.min(a[2], b[2]) - R], [Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R, Math.max(a[2], b[2]) + R]);
}

export const capsule = (a: V3, b: V3, r: number) => roundCone(a, b, r, r);

/** Rounded box in a local frame (world → local via `rot` and centre `c`). */
export function roundBox(c: V3, half: V3, r: number, rot?: Matrix4): Sdf {
  const m = rot ? rot.clone().invert().elements : null;
  const R = Math.hypot(...half) + r;
  return withBounds((x, y, z) => {
    let px = x - c[0], py = y - c[1], pz = z - c[2];
    if (m) {
      const qx = m[0] * px + m[4] * py + m[8] * pz;
      const qy = m[1] * px + m[5] * py + m[9] * pz;
      const qz = m[2] * px + m[6] * py + m[10] * pz;
      px = qx; py = qy; pz = qz;
    }
    const qx = Math.abs(px) - half[0] + r, qy = Math.abs(py) - half[1] + r, qz = Math.abs(pz) - half[2] + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
  }, [c[0] - R, c[1] - R, c[2] - R], [c[0] + R, c[1] + R, c[2] + R]);
}

/** Torus around the local Y axis. */
export function torus(c: V3, R: number, r: number, rot?: Matrix4): Sdf {
  const m = rot ? rot.clone().invert().elements : null;
  const B = R + r;
  return withBounds((x, y, z) => {
    let px = x - c[0], py = y - c[1], pz = z - c[2];
    if (m) {
      const qx = m[0] * px + m[4] * py + m[8] * pz;
      const qy = m[1] * px + m[5] * py + m[9] * pz;
      const qz = m[2] * px + m[6] * py + m[10] * pz;
      px = qx; py = qy; pz = qz;
    }
    return Math.hypot(Math.hypot(px, pz) - R, py) - r;
  }, [c[0] - B, c[1] - B, c[2] - B], [c[0] + B, c[1] + B, c[2] + B]);
}

// ------------------------------------------------------------------ composition
function boxDist(b: [V3, V3], x: number, y: number, z: number) {
  const dx = Math.max(b[0][0] - x, 0, x - b[1][0]);
  const dy = Math.max(b[0][1] - y, 0, y - b[1][1]);
  const dz = Math.max(b[0][2] - z, 0, z - b[1][2]);
  return Math.hypot(dx, dy, dz);
}

/** Smooth union of many fields with bounding-box culling (fields far outside cannot affect the result). */
export function union(fields: Sdf[], k: number): Sdf {
  const f: Sdf = (x, y, z) => {
    let d = 1e9;
    for (const g of fields) {
      if (g.bounds && boxDist(g.bounds, x, y, z) > d + k) continue;
      d = smin(d, g(x, y, z), k);
    }
    return d;
  };
  const bs = fields.filter((g) => g.bounds).map((g) => g.bounds!);
  if (bs.length === fields.length) {
    f.bounds = [
      [Math.min(...bs.map((b) => b[0][0])) - k, Math.min(...bs.map((b) => b[0][1])) - k, Math.min(...bs.map((b) => b[0][2])) - k],
      [Math.max(...bs.map((b) => b[1][0])) + k, Math.max(...bs.map((b) => b[1][1])) + k, Math.max(...bs.map((b) => b[1][2])) + k],
    ];
  }
  return f;
}

export function subtract(base: Sdf, cut: Sdf, k: number): Sdf {
  const f: Sdf = (x, y, z) => {
    const a = base(x, y, z);
    if (cut.bounds && boxDist(cut.bounds, x, y, z) > Math.abs(a) + k) return a;
    return smax(a, -cut(x, y, z), k);
  };
  f.bounds = base.bounds;
  return f;
}

export function intersect(a: Sdf, b: Sdf, k: number): Sdf {
  const f: Sdf = (x, y, z) => smax(a(x, y, z), b(x, y, z), k);
  f.bounds = a.bounds;
  return f;
}

export function offset(a: Sdf, t: number | ((x: number, y: number, z: number) => number)): Sdf {
  const f: Sdf = typeof t === "number" ? (x, y, z) => a(x, y, z) - t : (x, y, z) => a(x, y, z) - t(x, y, z);
  if (a.bounds) {
    const T = typeof t === "number" ? t : 0.06;
    f.bounds = [[a.bounds[0][0] - T, a.bounds[0][1] - T, a.bounds[0][2] - T], [a.bounds[1][0] + T, a.bounds[1][1] + T, a.bounds[1][2] + T]];
  }
  return f;
}

// ------------------------------------------------------------------ meshing (narrow-band surface nets)
export interface MeshOptions {
  min: V3;
  max: V3;
  /** voxel size in metres */
  step: number;
  /** Newton projection iterations onto the exact surface */
  project?: number;
}

export function mesh(f: Sdf, o: MeshOptions): BufferGeometry {
  const h = o.step;
  const nx = Math.ceil((o.max[0] - o.min[0]) / h) + 1;
  const ny = Math.ceil((o.max[1] - o.min[1]) / h) + 1;
  const nz = Math.ceil((o.max[2] - o.min[2]) / h) + 1;
  const [ox, oy, oz] = o.min;
  const N = nx * ny * nz;
  const grid = new Float32Array(N);
  // coarse pass (every 4th sample) to find the narrow band
  const C = 4;
  const cx = Math.ceil(nx / C) + 1, cy = Math.ceil(ny / C) + 1, cz = Math.ceil(nz / C) + 1;
  const coarse = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
    coarse[i + cx * (j + cy * k)] = f(ox + i * C * h, oy + j * C * h, oz + k * C * h);
  }
  const band = C * h * 1.8;
  for (let k = 0; k < nz; k++) {
    const kc = Math.round(k / C);
    for (let j = 0; j < ny; j++) {
      const jc = Math.round(j / C);
      for (let i = 0; i < nx; i++) {
        const ic = Math.round(i / C);
        const cv = coarse[ic + cx * (jc + cy * kc)];
        const idx = i + nx * (j + ny * k);
        grid[idx] = Math.abs(cv) > band ? cv : f(ox + i * h, oy + j * h, oz + k * h);
      }
    }
  }
  // vertices: one per sign-changing cell
  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const pos: number[] = [];
  const E: [number, number][] = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const corner = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const v = grid[(i + (c & 1)) + nx * ((j + ((c >> 1) & 1)) + ny * (k + ((c >> 2) & 1)))];
      corner[c] = v;
      if (v < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      const va = corner[a], vb = corner[b];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t;
      sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
      sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
      n++;
    }
    cellVert[i + (nx - 1) * (j + (ny - 1) * k)] = pos.length / 3;
    pos.push(ox + (i + sx / n) * h, oy + (j + sy / n) * h, oz + (k + sz / n) * h);
  }
  // faces: one quad per sign-changing grid edge
  const idx: number[] = [];
  const cell = (i: number, j: number, k: number) => cellVert[i + (nx - 1) * (j + (ny - 1) * k)];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v0 = grid[i + nx * (j + ny * k)] < 0;
    // x edge
    if (i < nx - 1 && (grid[i + 1 + nx * (j + ny * k)] < 0) !== v0) {
      const a = cell(i, j - 1, k - 1), b = cell(i, j, k - 1), c = cell(i, j, k), d = cell(i, j - 1, k);
      if (a >= 0 && b >= 0 && c >= 0 && d >= 0) quad(idx, a, b, c, d, v0);
    }
    if ((grid[i + nx * (j + 1 + ny * k)] < 0) !== v0) {
      const a = cell(i - 1, j, k - 1), b = cell(i - 1, j, k), c = cell(i, j, k), d = cell(i, j, k - 1);
      if (a >= 0 && b >= 0 && c >= 0 && d >= 0) quad(idx, a, b, c, d, v0);
    }
    if ((grid[i + nx * (j + ny * (k + 1))] < 0) !== v0) {
      const a = cell(i - 1, j - 1, k), b = cell(i, j - 1, k), c = cell(i, j, k), d = cell(i - 1, j, k);
      if (a >= 0 && b >= 0 && c >= 0 && d >= 0) quad(idx, a, b, c, d, v0);
    }
  }
  // project onto the exact surface + analytic normals
  const nrm = new Float32Array(pos.length);
  const e = h * 0.25;
  for (let v = 0; v < pos.length; v += 3) {
    let x = pos[v], y = pos[v + 1], z = pos[v + 2];
    let gx = 0, gy = 0, gz = 0;
    for (let it = 0; it <= (o.project ?? 2); it++) {
      const d = f(x, y, z);
      gx = f(x + e, y, z) - f(x - e, y, z);
      gy = f(x, y + e, z) - f(x, y - e, z);
      gz = f(x, y, z + e) - f(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1;
      gx /= gl; gy /= gl; gz /= gl;
      if (it < (o.project ?? 2)) {
        const s = Math.max(-h, Math.min(h, d));
        x -= gx * s; y -= gy * s; z -= gz * s;
      }
    }
    pos[v] = x; pos[v + 1] = y; pos[v + 2] = z;
    nrm[v] = gx; nrm[v + 1] = gy; nrm[v + 2] = gz;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(nrm, 3));
  g.setIndex(idx.length > 65535 * 3 ? idx : idx);
  return g;
}

function quad(idx: number[], a: number, b: number, c: number, d: number, flip: boolean) {
  if (flip) idx.push(a, b, c, a, c, d);
  else idx.push(a, c, b, a, d, c);
}

/** Apply a displacement field to geometry positions (used for morph targets). */
export function displaced(g: BufferGeometry, fn: (p: Vector3, out: Vector3) => void): Float32Array {
  const pos = g.getAttribute("position");
  const out = new Float32Array(pos.count * 3);
  const p = new Vector3(), d = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    d.set(0, 0, 0);
    fn(p, d);
    out[i * 3] = p.x + d.x; out[i * 3 + 1] = p.y + d.y; out[i * 3 + 2] = p.z + d.z;
  }
  return out;
}

/** Gaussian falloff helper. */
export const gauss = (p: Vector3, c: V3, r: number) => Math.exp(-((p.x - c[0]) ** 2 + (p.y - c[1]) ** 2 + (p.z - c[2]) ** 2) / (r * r));
export const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
