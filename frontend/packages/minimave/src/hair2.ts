/**
 * Identity features built on the sculpted head:
 *  - hair: a lumpy volume shell (SDF offset of the scalp) plus hundreds of wavy tube locks
 *  - beard + moustache: SDF shell over the lower face with a mouth opening, plus fine strands
 *  - clear-frame glasses (and a sunglasses variant): rounded-square rims, lenses, bridge, temples to the ears
 * Hair/beard detail comes from geometry + a procedural strand shader (no textures, no assets).
 */
import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Raycaster,
  Shape,
  ShapeGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mesh, smax, sstep, type Sdf, type V3 } from "./sdf";
import { HC, L, SurfaceProbe, faceMorphs, withMorphs } from "./head";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function hash3(x: number, y: number, z: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const s = (t: number) => t * t * (3 - 2 * t);
  let v = 0;
  for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) for (let dz = 0; dz < 2; dz++) {
    v += (dx ? s(xf) : 1 - s(xf)) * (dy ? s(yf) : 1 - s(yf)) * (dz ? s(zf) : 1 - s(zf)) * hash3(xi + dx, yi + dy, zi + dz);
  }
  return v * 2 - 1;
}

/** Strand-like shading: fine streaks along a flow direction + darker roots (shader patch, no textures). */
function hairMaterial(base: string, name: string, streakScale = 900): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: base, roughness: 0.48, metalness: 0.0, side: DoubleSide });
  m.name = name;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRest;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec3 vRest;
float h31(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
  float streak = vn(vec3(vRest.x * ${streakScale.toFixed(1)}, vRest.y * 60.0, vRest.z * ${streakScale.toFixed(1)}));
  float clump = vn(vRest * 140.0);
  diffuseColor.rgb *= 0.62 + 0.55 * streak * (0.7 + 0.3 * clump);`);
  };
  return m;
}

// ------------------------------------------------------------------ hair
function hairlineY(x: number, z: number): number {
  // relative to HC; front hairline high on the forehead, temples recede slightly, sides above the ears, low nape
  const ax = Math.abs(x);
  const front = 0.058 - 0.22 * Math.max(0, ax - 0.02) + (ax > 0.045 ? -0.012 : 0);
  const side = 0.012;
  const back = -0.075;
  const tf = sstep(0.0, 0.06, z);             // 0 at the ears, 1 at the forehead
  const tb = sstep(0.0, -0.06, z);            // 1 at the back
  return side + (front - side) * tf + (back - side) * tb;
}

export function buildHair(headField: Sdf, probe: SurfaceProbe): Mesh {
  const rand = rng(21);
  const vol = (x: number, y: number, z: number) => {
    const rx = x - HC.x, ry = y - HC.y, rz = z - HC.z;
    const top = sstep(-0.02, 0.09, ry);
    const front = sstep(0.02, 0.08, rz) * sstep(0.03, 0.09, ry);
    const lump = noise3(x * 70, y * 70, z * 70) * 0.006 + noise3(x * 160, y * 160, z * 160) * 0.0028;
    const side = 1 - sstep(0.01, 0.06, Math.abs(rx)) * (1 - top);
    return 0.008 + 0.028 * top + 0.016 * front - 0.002 * (1 - side) + lump;
  };
  const region = (x: number, y: number, z: number) => hairlineY(x - HC.x, z - HC.z) - (y - HC.y);
  const shellF: Sdf = (x, y, z) => smax(headField(x, y, z) - vol(x, y, z), region(x, y, z), 0.006);
  const shell = mesh(shellF, { min: [HC.x - 0.15, HC.y - 0.13, HC.z - 0.19], max: [HC.x + 0.15, HC.y + 0.19, HC.z + 0.17], step: 0.0045, project: 1 });
  shell.deleteAttribute("normal");
  shell.computeVertexNormals();
  const shellMesh = new Mesh(shell);
  shellMesh.updateMatrixWorld(true);
  const shellProbe = new SurfaceProbe(shellMesh);

  // wavy tube locks that walk ALONG the shell surface (projected with the distance field)
  const grad = (x: number, y: number, z: number) => {
    const e = 0.0008;
    return new Vector3(shellF(x + e, y, z) - shellF(x - e, y, z), shellF(x, y + e, z) - shellF(x, y - e, z), shellF(x, y, z + e) - shellF(x, y, z - e)).normalize();
  };
  const project = (p: Vector3, off: number) => {
    for (let k = 0; k < 3; k++) {
      const d = shellF(p.x, p.y, p.z) - off;
      p.addScaledVector(grad(p.x, p.y, p.z), -d);
    }
    return p;
  };
  const locks: BufferGeometry[] = [];
  let made = 0;
  for (let tries = 0; tries < 4000 && made < 430; tries++) {
    const dir = new Vector3(rand() * 2 - 1, rand() * 1.4 - 0.4, rand() * 2 - 1).normalize();
    const start = HC.clone().addScaledVector(dir, 0.11);
    const rx0 = start.x - HC.x, ry0 = start.y - HC.y, rz0 = start.z - HC.z;
    if (ry0 < hairlineY(rx0, rz0) + 0.012) continue;
    project(start, 0.0);
    const front = rz0 > 0.04 && ry0 > 0.03;
    const top = ry0 > 0.065;
    const L0 = (front ? 0.085 : top ? 0.08 : 0.055) * (0.75 + rand() * 0.5);
    const waves = 0.55 + rand() * 0.5, amp = 0.004 + rand() * 0.004, phase = rand() * 6.28;
    const pts: Vector3[] = [];
    const p = start.clone();
    const N = 12;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const n = grad(p.x, p.y, p.z);
      const rx = p.x - HC.x;
      let flow: Vector3;
      if (front) flow = new Vector3(rx * 1.2, 0.75, -0.75);              // lifted front sweeping back
      else if (top) flow = new Vector3(rx * 1.4, 0.05, -1);
      else flow = new Vector3(rx * 0.8, -1, -0.35);
      const tang = flow.addScaledVector(n, -flow.dot(n)).normalize();
      const bin = new Vector3().crossVectors(n, tang).normalize();
      const lift = (front ? 0.012 : 0.004) * Math.sin(Math.PI * Math.min(1, t * 1.2)) + 0.002;
      const wave = Math.sin(phase + t * waves * Math.PI * 2) * amp;
      pts.push(p.clone().addScaledVector(n, lift).addScaledVector(bin, wave));
      p.addScaledVector(tang, L0 / N);
      project(p, 0.0);
    }
    const curve = new CatmullRomCurve3(pts);
    const TS = 16, RS = 5;
    const tube = new TubeGeometry(curve, TS, 1, RS, false);
    const pos = tube.getAttribute("position");
    const r0 = (front ? 0.0068 : 0.006) * (0.75 + rand() * 0.5);
    for (let i = 0; i < pos.count; i++) {
      const t = Math.floor(i / (RS + 1)) / TS;
      const c = curve.getPointAt(t);
      const v = new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).sub(c);
      v.multiplyScalar(r0 * Math.pow(1 - t, 0.6) + 0.0007);
      pos.setXYZ(i, c.x + v.x, c.y + v.y, c.z + v.z);
    }
    tube.computeVertexNormals();
    locks.push(tube);
    made++;
  }
  const merged = mergeGeometries([shell, ...locks.map((g) => (g.deleteAttribute("uv"), g))], false)!;
  const m = new Mesh(merged, hairMaterial("#1c140f", "hair"));
  m.name = "hair";
  void probe;
  return m;
}

// ------------------------------------------------------------------ beard
function beardTop(x: number, z: number): number {
  const ax = Math.abs(x);
  let top = -0.05 + 0.5 * Math.max(0, ax - 0.022);
  if (ax > 0.064 && z < 0.045) top = Math.max(top, 0.012 - 0.6 * Math.max(0, z - 0.0)); // sideburns up to the hair
  return top;
}

export function buildBeard(headField: Sdf, probe: SurfaceProbe): Mesh {
  const M = L.mouth;
  const region = (x: number, y: number, z: number) => {
    const rx = x - HC.x, ry = y - HC.y, rz = z - HC.z;
    let d = ry - beardTop(rx, rz);                         // below the cheek line
    d = Math.max(d, -(rz + 0.02));                         // not behind the jaw angle
    const jaw = -0.05 - (rz + 0.005) * 0.9;                // jaw line: angle → chin
    d = Math.max(d, (jaw - 0.02) - ry);                    // only a short way under the jaw
    // mouth opening (lips stay bare), keep the moustache above the upper lip
    const mo = Math.hypot(rx / 0.026, (ry - (M.y - 0.002)) / 0.0115) - 1;
    d = Math.max(d, -mo * 0.01);
    return d;
  };
  const thick = (x: number, y: number, z: number) => {
    const ry = y - HC.y;
    return 0.0028 + 0.0022 * sstep(-0.07, -0.12, ry) + noise3(x * 300, y * 300, z * 300) * 0.0007;
  };
  const f: Sdf = (x, y, z) => smax(headField(x, y, z) - thick(x, y, z), region(x, y, z), 0.004);
  const g = mesh(f, { min: [HC.x - 0.1, HC.y - 0.18, HC.z - 0.06], max: [HC.x + 0.1, HC.y + 0.03, HC.z + 0.13], step: 0.0026, project: 1 });
  g.deleteAttribute("normal");
  g.computeVertexNormals();
  // fine strands over the beard for a soft, natural edge
  const bm = new Mesh(g);
  bm.updateMatrixWorld(true);
  const bprobe = new SurfaceProbe(bm);
  const rand = rng(5);
  const P: number[] = [];
  const I: number[] = [];
  for (let k = 0; k < 2600; k++) {
    const dir = new Vector3(rand() * 2 - 1, -0.2 - rand() * 0.9, 0.3 + rand() * 0.9).normalize();
    const guess = HC.clone().addScaledVector(dir, 0.1);
    const hit = bprobe.onSurface(guess, 0.0002);
    if (!hit) continue;
    const ry = hit.point.y - HC.y;
    const flowDown = new Vector3((hit.point.x - HC.x) * 0.4, -1, 0.15);
    const t = flowDown.addScaledVector(hit.normal, -flowDown.dot(hit.normal)).normalize();
    const len = 0.0035 + rand() * 0.004 + (ry < -0.09 ? 0.003 : 0);
    const side = new Vector3().crossVectors(t, hit.normal).normalize().multiplyScalar(0.00035);
    const tip = hit.point.clone().addScaledVector(t, len).addScaledVector(hit.normal, 0.0012);
    const b = P.length / 3;
    for (const q of [hit.point.clone().add(side), hit.point.clone().sub(side), tip]) P.push(q.x, q.y, q.z);
    I.push(b, b + 1, b + 2);
  }
  const strands = new BufferGeometry();
  strands.setAttribute("position", new BufferAttribute(new Float32Array(P), 3));
  strands.setIndex(I);
  strands.computeVertexNormals();
  const merged = mergeGeometries([g, strands], false)!;
  const morphs = faceMorphs(merged);
  const m = withMorphs(new Mesh(merged, hairMaterial("#2a1d16", "beard", 1400)), morphs);
  m.name = "beard";
  void probe;
  return m;
}

// ------------------------------------------------------------------ glasses
function roundedRect(w: number, h: number, r: number, n = 6): Vector2[] {
  const pts: Vector2[] = [];
  const cs: [number, number, number][] = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 90], [-w / 2 + r, -h / 2 + r, 180], [w / 2 - r, -h / 2 + r, 270]];
  for (const [ox, oy, a0] of cs) for (let i = 0; i <= n; i++) {
    const a = ((a0 + (90 * i) / n) * Math.PI) / 180;
    pts.push(new Vector2(ox + r * Math.cos(a), oy + r * Math.sin(a)));
  }
  return pts;
}

export function buildGlasses(probe: SurfaceProbe, sun = false): Mesh {
  const frameMat = sun
    ? new MeshPhysicalMaterial({ color: "#1d1b1c", roughness: 0.25, clearcoat: 0.8 })
    : new MeshPhysicalMaterial({ color: "#e3e9ef", roughness: 0.08, transparent: true, opacity: 0.5, clearcoat: 1, depthWrite: false });
  frameMat.name = sun ? "sunglasses_frame" : "glasses_frame";
  const lensMat = new MeshPhysicalMaterial({ color: sun ? "#2a2420" : "#f2f7fb", roughness: 0.02, transparent: true, opacity: sun ? 0.82 : 0.1, clearcoat: 1, depthWrite: false, side: DoubleSide });
  lensMat.name = sun ? "sunglasses_lens" : "glasses_lens";
  const W = 0.052, H = 0.041, R = 0.013;
  const ez = HC.z + L.eye.z + L.eye.r + 0.0115;
  const frame: BufferGeometry[] = [];
  const lenses: BufferGeometry[] = [];
  for (const s of [1, -1]) {
    const cx = HC.x + (L.eye.x + 0.002) * s, cy = HC.y + L.eye.y - 0.002;
    const rr = roundedRect(W, H, R);
    const pts = rr.map((p) => new Vector3(cx + p.x, cy + p.y, ez - 0.006 * Math.max(0, (p.x * s) / (W / 2)) ** 2));
    frame.push(new TubeGeometry(new CatmullRomCurve3(pts, true), 80, sun ? 0.0028 : 0.0024, 8, true));
    const lg = new ShapeGeometry(new Shape(rr));
    lg.translate(cx, cy, ez - 0.0015);
    lenses.push(lg);
    // temple arm: from the outer rim, along the side of the head, over the ear
    const start = new Vector3(cx + (W / 2) * s, cy + 0.008, ez - 0.006);
    const path: Vector3[] = [start];
    for (const [px, py, pz] of [[0.068, 0.012, 0.055], [0.076, 0.012, 0.02], [0.08, 0.008, -0.01], [0.079, -0.006, -0.028]] as V3[]) {
      const guess = new Vector3(HC.x + px * s, HC.y + py, HC.z + pz);
      const hit = probe.onSurface(guess, 0.0045);
      path.push(hit ? hit.point : guess);
    }
    frame.push(new TubeGeometry(new CatmullRomCurve3(path), 32, 0.0018, 6, false));
  }
  const bridge = [new Vector3(HC.x + L.eye.x - W / 2 + 0.002, HC.y + L.eye.y + 0.006, ez), new Vector3(HC.x, HC.y + L.eye.y + 0.009, ez + 0.003), new Vector3(HC.x - L.eye.x + W / 2 - 0.002, HC.y + L.eye.y + 0.006, ez)];
  frame.push(new TubeGeometry(new CatmullRomCurve3(bridge), 12, 0.0019, 6, false));
  const strip = (g: BufferGeometry) => {
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    return g;
  };
  const fg = mergeGeometries(frame.map(strip), false)!;
  const lgm = mergeGeometries(lenses.map(strip), false)!;
  const g = mergeGeometries([fg, lgm], true)!;
  const m = new Mesh(g, [frameMat, lensMat]);
  m.renderOrder = 2;
  m.name = sun ? "acc_sunglasses" : "acc_glasses";
  return m;
}

export { Color, Raycaster };
