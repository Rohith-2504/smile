/**
 * Identity pass — bringing the owner's Character Creator model closer to the reference sheet
 * (character/reference/mini_mave_reference_sheet_v1.jpg) with what can be done honestly on the existing model:
 *
 *  - colour: dark brown-black hair, warm medium skin, and the signature look's colours (beige overshirt, light-wash jeans,
 *    white sneakers) — textures are desaturated and re-tinted so the fabric detail is kept;
 *  - glasses: clear rectangular frames built to the measured eyes, nose bridge and ears;
 *  - beard & moustache: a thin shell cut from the head mesh's lower face, sharing its skeleton and all 34 face morphs, so it
 *    moves with smiles, speech and expressions. Density fades toward a natural cheek line; the lips stay clear.
 *
 * What it can't do (and the report says so): change the hair's shape (curly volume needs new hair cards) or the face's
 * underlying bone structure (needs Character Creator / Blender sculpting).
 */
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  Shape,
  SkinnedMesh,
  SRGBColorSpace,
  Vector3,
  BoxGeometry,
  Quaternion,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import type { OutfitStyleSpec } from "@smile/character-engine";
import type { PoseRig } from "./rig";

export const LOOK = {
  hair: "#4a3a33", // multiplies the light ginger hair texture → deep brown-black
  scalp: "#2e221c",
  skin: "#dcb59c", // multiplies the fair albedo → warm medium skin
  nails: "#e6cbb9",
  shirt: { tint: "#d8bf98", lum: 0.85, contrast: 1.08 }, // refined natural cotton beige
  jeans: { tint: "#9eb8d6", lum: 0.78, contrast: 1.15 }, // crisp washed indigo denim
  shoes: { tint: "#f1eee8", lum: 0.92, contrast: 0.85 }, // white canvas sneakers
  beard: "#1d1511",
};

// ---------------------------------------------------------------- materials & live PBR textile styler
function extractLuminanceCanvas(m: MeshStandardMaterial): { canvas: HTMLCanvasElement; tex: Texture } | null {
  if (m.userData._lumCanvas && m.userData._origTex) {
    return { canvas: m.userData._lumCanvas as HTMLCanvasElement, tex: m.userData._origTex as Texture };
  }
  const tex = m.map as (Texture & { image?: { width: number; height: number } }) | null;
  if (!tex?.image || typeof document === "undefined") return null;
  const img = tex.image as unknown as CanvasImageSource & { width: number; height: number };
  const w = Math.min(img.width, 1024);
  const h = Math.max(1, Math.round((img.height * w) / img.width));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h);
  const a = d.data;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i + 3] < 8) continue;
    sum += 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2];
    n++;
  }
  const mean = n ? sum / n / 255 : 0.5;
  const norm = new Float32Array(w * h);
  for (let i = 0, p = 0; i < a.length; i += 4, p++) {
    const l = (0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2]) / 255;
    norm[p] = l - mean;
    const v = Math.max(0, Math.min(1, 0.5 + norm[p])) * 255;
    a[i] = a[i + 1] = a[i + 2] = v;
  }
  g.putImageData(d, 0, 0);
  m.userData._lumCanvas = c;
  m.userData._lumDeltas = norm;
  m.userData._origTex = tex;
  return { canvas: c, tex };
}

function lumRecolor(
  m: MeshStandardMaterial,
  tint: string,
  lum: number,
  contrast: number,
  pattern: OutfitStyleSpec["pattern"] = "solid",
) {
  m.color = new Color(tint);
  const cached = extractLuminanceCanvas(m);
  if (!cached) return;
  const { canvas: src, tex } = cached;
  const deltas = m.userData._lumDeltas as Float32Array | undefined;
  const w = src.width;
  const h = src.height;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return;
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, w, h);
  const a = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const i = p * 4;
      const delta = deltas ? deltas[p] : a[i] / 255 - 0.5;
      let pat = 0;
      if (pattern === "microcheck") {
        const cx = x % 14 < 2 ? -0.045 : 0;
        const cy = y % 14 < 2 ? -0.045 : 0;
        pat = cx + cy;
      } else if (pattern === "stripe") {
        pat = x % 16 < 3 ? -0.055 : 0.01;
      } else if (pattern === "heather") {
        const hash = ((x * 73856093) ^ (y * 19349663)) & 255;
        pat = ((hash / 255) - 0.5) * 0.07;
      }
      const v = Math.max(0, Math.min(1, delta * contrast + lum + pat)) * 255;
      a[i] = a[i + 1] = a[i + 2] = v;
    }
  }
  g.putImageData(img, 0, 0);
  const prevStyled = m.userData._styledTex as CanvasTexture | undefined;
  if (prevStyled) prevStyled.dispose();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.flipY = tex.flipY;
  t.wrapS = tex.wrapS;
  t.wrapT = tex.wrapT;
  t.channel = tex.channel;
  t.anisotropy = Math.max(4, tex.anisotropy);
  t.needsUpdate = true;
  m.userData._styledTex = t;
  m.map = t;
  m.needsUpdate = true;
}

/** Recolours the model's materials toward the reference look. Safe to call once, after load. */
export function applyIdentityLook(model: Object3D): void {
  const done = new Set<Material>();
  model.traverse((o) => {
    if (!(o as Mesh).isMesh) return;
    for (const mat of ([] as Material[]).concat((o as Mesh).material as Material)) {
      if (done.has(mat)) continue;
      done.add(mat);
      const m = mat as MeshPhysicalMaterial;
      const name = m.name || "";
      if (/^Hair/i.test(name)) {
        m.color = new Color(LOOK.hair);
        if ("sheen" in m) {
          m.sheen = 0.35;
          m.sheenRoughness = 0.4;
          m.sheenColor = new Color("#8f6f5c");
        }
      } else if (/Scalp/i.test(name)) m.color = new Color(LOOK.scalp);
      else if (/Std_Skin/i.test(name)) m.color = new Color(LOOK.skin);
      else if (/Nails/i.test(name)) m.color = new Color(LOOK.nails);
      else if (/shirt/i.test(name)) lumRecolor(m, LOOK.shirt.tint, LOOK.shirt.lum, LOOK.shirt.contrast);
      else if (/Jeans/i.test(name)) lumRecolor(m, LOOK.jeans.tint, LOOK.jeans.lum, LOOK.jeans.contrast);
      else if (/shoes/i.test(name)) lumRecolor(m, LOOK.shoes.tint, LOOK.shoes.lum, LOOK.shoes.contrast);
      m.needsUpdate = true;
    }
  });
}

/** Applies live PBR textile & color styling onto the rigged garment meshes without changing identity/proportions. */
export function applyOutfitStyle(model: Object3D, style: OutfitStyleSpec): void {
  const done = new Set<Material>();
  model.traverse((o) => {
    if (!(o as Mesh).isMesh) return;
    for (const mat of ([] as Material[]).concat((o as Mesh).material as Material)) {
      if (done.has(mat)) continue;
      done.add(mat);
      const m = mat as MeshPhysicalMaterial;
      const name = m.name || "";
      if (/shirt/i.test(name)) {
        lumRecolor(
          m,
          style.shirtTint ?? LOOK.shirt.tint,
          style.shirtLum ?? LOOK.shirt.lum,
          style.shirtContrast ?? LOOK.shirt.contrast,
          style.pattern ?? "solid",
        );
        const isLinen = style.weave === "linen";
        const isKnit = style.weave === "knit";
        m.roughness = isLinen ? 0.94 : isKnit ? 0.96 : 0.9;
        if ("sheen" in m) {
          m.sheen = isKnit ? 0.32 : 0.22;
          m.sheenRoughness = 0.88;
        }
      } else if (/Jeans/i.test(name)) {
        lumRecolor(m, style.jeansTint ?? LOOK.jeans.tint, LOOK.jeans.lum, LOOK.jeans.contrast);
      } else if (/shoes/i.test(name)) {
        lumRecolor(m, style.shoesTint ?? LOOK.shoes.tint, LOOK.shoes.lum, LOOK.shoes.contrast);
      }
      m.needsUpdate = true;
    }
  });
}

/**
 * Removes strictly interior Character Creator skin triangles covered by opaque long sleeves,
 * torso shirt, or slim jeans (`geometry.index` filter only — never mutates quantized vertex
 * coordinates or morph targets). Eliminates elbow-crease, shoulder, back, and thigh skin clipping
 * across all poses while keeping exposed neck/collarbone V, wrists, hands, ankles, and head intact.
 */
export function recessOccludedBodySkin(model: Object3D, rig: PoseRig): number {
  let shirtMesh: SkinnedMesh | null = null;
  let jeansMesh: SkinnedMesh | null = null;
  const targets: { mesh: SkinnedMesh; kind: "body" | "arm" | "leg" }[] = [];

  model.traverse((o) => {
    const sm = o as SkinnedMesh;
    if (!sm.isSkinnedMesh || Array.isArray(sm.material)) return;
    const mn = (sm.material as Material).name || "";
    if (/Fit_shirts/i.test(mn)) shirtMesh = sm;
    else if (/Slim_Jeans/i.test(mn)) jeansMesh = sm;
    else if (/Std_Skin_Body/i.test(mn)) targets.push({ mesh: sm, kind: "body" });
    else if (/Std_Skin_Arm/i.test(mn)) targets.push({ mesh: sm, kind: "arm" });
    else if (/Std_Skin_Leg/i.test(mn)) targets.push({ mesh: sm, kind: "leg" });
  });

  if (!targets.length || (!shirtMesh && !jeansMesh)) return 0;

  const cellSize = 0.036;
  const key = (x: number, y: number, z: number) => `${Math.round(x / cellSize)},${Math.round(y / cellSize)},${Math.round(z / cellSize)}`;
  const buildHash = (sm: SkinnedMesh | null) => {
    const set = new Set<string>();
    if (!sm) return set;
    const p = sm.geometry.getAttribute("position");
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      sm.getVertexPosition(i, v);
      v.applyMatrix4(sm.matrixWorld);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            set.add(`${Math.round(v.x / cellSize) + dx},${Math.round(v.y / cellSize) + dy},${Math.round(v.z / cellSize) + dz}`);
          }
        }
      }
    }
    return set;
  };

  const shirtCells = buildHash(shirtMesh);
  const jeansCells = buildHash(jeansMesh);
  const spine2 = rig.rest["Spine2"]?.wp ?? new Vector3(0, 1.35, 0);
  const neck = rig.rest["Neck"]?.wp ?? new Vector3(0, 1.5, 0);
  const handL = rig.rest["LeftHand"]?.wp ?? new Vector3(0.45, 0.9, 0);
  const handR = rig.rest["RightHand"]?.wp ?? new Vector3(-0.45, 0.9, 0);
  const footY = Math.min(rig.rest["LeftFoot"]?.wp.y ?? 0.08, rig.rest["RightFoot"]?.wp.y ?? 0.08);
  const collarCutY = spine2.y + (neck.y - spine2.y) * 0.36;

  let removedTris = 0;
  const v = new Vector3();
  for (const { mesh, kind } of targets) {
    const pos = mesh.geometry.getAttribute("position") as BufferAttribute | undefined;
    const index = mesh.geometry.index;
    if (!pos || !index) continue;

    const covered = new Uint8Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      mesh.getVertexPosition(i, v);
      v.applyMatrix4(mesh.matrixWorld);
      const cell = key(v.x, v.y, v.z);
      if (kind === "arm") {
        // Leave hands and lower 8.5 cm above wrist joints completely untouched
        if (shirtCells.has(cell) && v.distanceTo(handL) > 0.085 && v.distanceTo(handR) > 0.085) covered[i] = 1;
      } else if (kind === "body") {
        // Leave exposed neck, trapezius top, and unbuttoned shirt V-collar skin 100% intact
        const inOpenCollarV = Math.abs(v.x) < 0.09 && v.z > spine2.z + 0.015 && v.y > spine2.y - 0.06;
        if (!inOpenCollarV && (shirtCells.has(cell) || jeansCells.has(cell)) && (v.y < collarCutY || v.z < neck.z - 0.02)) covered[i] = 1;
      } else if (kind === "leg") {
        if (jeansCells.has(cell) && v.y > footY + 0.08) covered[i] = 1;
      }
    }

    const src = index.array;
    const keep: number[] = [];
    for (let t = 0; t < src.length; t += 3) {
      const a = src[t], b = src[t + 1], c = src[t + 2];
      if (covered[a] && covered[b] && covered[c]) {
        removedTris++;
        continue;
      }
      keep.push(a, b, c);
    }
    if (keep.length > 0 && removedTris > 0) {
      mesh.geometry.setIndex(keep);
    }
  }
  return removedTris;
}

// ---------------------------------------------------------------- landmarks
function lm(rig: PoseRig, name: string): Vector3 {
  const l = rig.landmarks[name];
  return rig.rest[l.bone].wp.clone().add(l.off);
}
function eyeCentres(rig: PoseRig): { L: Vector3; R: Vector3 } {
  const L = rig.bones["CC_Base_L_Eye"], R = rig.bones["CC_Base_R_Eye"];
  const mid = lm(rig, "eyes");
  return {
    L: L ? rig.rest[L.name].wp.clone() : mid.clone().add(new Vector3(0.032, 0, 0)),
    R: R ? rig.rest[R.name].wp.clone() : mid.clone().add(new Vector3(-0.032, 0, 0)),
  };
}

// ---------------------------------------------------------------- glasses
function roundedRect(w: number, h: number, r: number, cx = 0, cy = 0): Shape {
  const s = new Shape();
  const x = cx - w / 2, y = cy - h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/**
 * Clear rectangular frames in world space (rest pose), fitted to the measured eyes, nose bridge and ears.
 * Attach with the Head bone (see objects.ts `acc_glasses`).
 */
export function buildGlasses(rig: PoseRig): Group {
  const { L, R } = eyeCentres(rig);
  const earL = lm(rig, "earL"), earR = lm(rig, "earR");
  const nose = lm(rig, "nose");
  const eyeY = (L.y + R.y) / 2 + 0.002;
  const eyeZ = Math.max(L.z, R.z);
  const frontZ = Math.min(eyeZ + 0.026, nose.z - 0.012); // in front of the eyes, behind the nose tip
  const lensW = 0.05, lensH = 0.036, rim = 0.0032, depth = 0.003, r = 0.009;
  const half = Math.max(0.03, Math.abs(L.x - R.x) / 2 + 0.003);

  const frameMat = new MeshPhysicalMaterial({ color: "#e9e2d8", roughness: 0.18, transparent: true, opacity: 0.62, clearcoat: 1, clearcoatRoughness: 0.1, metalness: 0 });
  const lensMat = new MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.04, transparent: true, opacity: 0.07, depthWrite: false, metalness: 0 });
  const g = new Group();
  g.name = "glasses";
  for (const s of [1, -1]) {
    const cx = s * half;
    const outer = roundedRect(lensW + rim * 2, lensH + rim * 2, r + rim, cx, eyeY);
    outer.holes.push(roundedRect(lensW, lensH, r, cx, eyeY));
    const rimGeo = new ExtrudeGeometry(outer, { depth, bevelEnabled: false, curveSegments: 6 });
    rimGeo.translate(0, 0, frontZ - depth);
    const rimMesh = new Mesh(rimGeo, frameMat);
    rimMesh.renderOrder = 3;
    g.add(rimMesh);
    const lens = new Mesh(new ExtrudeGeometry(roundedRect(lensW, lensH, r, cx, eyeY), { depth: 0.0008, bevelEnabled: false }), lensMat);
    lens.position.z = frontZ - depth / 2;
    lens.renderOrder = 4;
    g.add(lens);
    // temple arm: from the outer top corner of the rim back to just above the ear
    const ear = s === 1 ? earL : earR;
    const start = new Vector3(cx + s * (lensW / 2 + rim), eyeY + lensH / 2 - 0.006, frontZ - depth);
    const end = new Vector3(ear.x - s * 0.004, ear.y + 0.012, ear.z + 0.004);
    const dir = end.clone().sub(start);
    const arm = new Mesh(new BoxGeometry(0.0028, 0.004, dir.length()), frameMat);
    arm.position.copy(start).addScaledVector(dir, 0.5);
    arm.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), dir.clone().normalize()));
    g.add(arm);
  }
  // bridge over the nose
  const bridge = new Mesh(new BoxGeometry(half * 2 - lensW - rim * 2 + 0.002, 0.0035, depth), frameMat);
  bridge.position.set(0, eyeY + 0.006, frontZ - depth / 2);
  g.add(bridge);
  return g;
}

// ---------------------------------------------------------------- beard
function smooth(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function stubbleTexture(): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgb(150,150,150)"; // some coverage everywhere: reads as beard shadow, not dots
  g.fillRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 4200; i++) {
    const x = rnd() * S, y = rnd() * S, len = 2 + rnd() * 4, ang = Math.PI / 2 + (rnd() - 0.5) * 1.2, v = 180 + rnd() * 75;
    g.strokeStyle = `rgb(${v},${v},${v})`;
    g.lineWidth = 0.8 + rnd() * 0.7;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(14, 14);
  return t;
}

/**
 * Beard & moustache shell: the head mesh's lower-face triangles, pushed out ~1.6 mm along their normals, sharing the
 * skeleton and morph targets. Returns null if the head mesh or landmarks aren't found.
 */
export function buildBeard(model: Object3D, rig: PoseRig): SkinnedMesh | null {
  let head: SkinnedMesh | null = null;
  model.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!head && m.isSkinnedMesh && !Array.isArray(m.material) && /Std_Skin_Head/.test((m.material as Material).name)) head = m;
  });
  if (!head || !rig.landmarks.nose || !rig.landmarks.earL) return null;
  const h = head as SkinnedMesh;
  const src = h.geometry;
  const pos = src.getAttribute("position");
  const nor = src.getAttribute("normal");
  const index = src.index;
  if (!nor || !index) return null;

  const nose = lm(rig, "nose"), mouth = lm(rig, "mouth"), under = lm(rig, "underChin");
  const earL = lm(rig, "earL"), earR = lm(rig, "earR");
  const cx = (earL.x + earR.x) / 2;
  const earHalf = Math.abs(earL.x - earR.x) / 2;
  const earY = (earL.y + earR.y) / 2;
  const earZ = (earL.z + earR.z) / 2;

  // density per vertex from its rest-pose world position
  const dens = new Float32Array(pos.count);
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    h.getVertexPosition(i, v);
    v.applyMatrix4(h.matrixWorld);
    const ax = Math.abs(v.x - cx);
    const front = smooth(earZ - 0.004, earZ + 0.018, v.z);
    const t = smooth(0.022, earHalf * 0.95, ax);
    const top = nose.y - 0.007 + (earY + 0.004 - (nose.y - 0.007)) * t * t;
    const up = 1 - smooth(top - 0.005, top + 0.004, v.y);
    const bottom = smooth(under.y - 0.024, under.y - 0.01, v.y);
    const lat = 1 - smooth(earHalf * 0.9, earHalf * 1.0, ax);
    const lx = ax / 0.027, ly = (v.y - mouth.y) / 0.0095;
    const lips = v.z > mouth.z - 0.022 ? smooth(0.75, 1.2, lx * lx + ly * ly) : 1;
    // fuller at the chin and moustache, softer toward the cheeks
    const full = 0.75 + 0.25 * (1 - smooth(0.02, earHalf * 0.8, ax));
    dens[i] = front * up * bottom * lat * lips * full;
  }

  // keep triangles that are (at least partly) beard
  const keep: number[] = [];
  const remap = new Map<number, number>();
  const idx = index.array;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (dens[a] + dens[b] + dens[c] < 0.06) continue;
    for (const k of [a, b, c]) {
      if (!remap.has(k)) remap.set(k, remap.size);
      keep.push(remap.get(k)!);
    }
  }
  if (!keep.length) return null;
  const n = remap.size;
  const order = [...remap.entries()].sort((p, q) => p[1] - q[1]).map((e) => e[0]);
  const scale = new Vector3().setFromMatrixScale(h.matrixWorld).x || 1;
  const off = 0.0016 / scale;

  const g = new BufferGeometry();
  const subset = (attr: BufferAttribute, item: number, push = 0): BufferAttribute => {
    const Arr = (attr.array as unknown as { constructor: new (n: number) => ArrayLike<number> & { [i: number]: number } }).constructor;
    const out = new Arr(n * item);
    order.forEach((src, i) => {
      for (let k = 0; k < item; k++) out[i * item + k] = attr.getComponent(src, k);
      if (push) for (let k = 0; k < 3; k++) out[i * item + k] += nor.getComponent(src, k) * push;
    });
    return new BufferAttribute(out as unknown as Float32Array, item, attr.normalized);
  };
  g.setAttribute("position", subset(pos as BufferAttribute, 3, off));
  g.setAttribute("normal", subset(nor as BufferAttribute, 3));
  for (const name of ["uv", "skinIndex", "skinWeight"]) {
    const a = src.getAttribute(name) as BufferAttribute | undefined;
    if (a) g.setAttribute(name, subset(a, a.itemSize));
  }
  const col = new Float32Array(n * 4);
  order.forEach((src, i) => {
    col[i * 4] = col[i * 4 + 1] = col[i * 4 + 2] = 1;
    col[i * 4 + 3] = Math.min(1, dens[src] * 1.15);
  });
  g.setAttribute("color", new Float32BufferAttribute(col, 4));
  g.setIndex(keep);
  // the same morph targets (relative deltas), so the beard follows smiles, speech and expressions
  for (const key of Object.keys(src.morphAttributes)) {
    g.morphAttributes[key] = (src.morphAttributes[key] as BufferAttribute[]).map((a) => subset(a, a.itemSize));
  }
  g.morphTargetsRelative = src.morphTargetsRelative;

  const mat = new MeshStandardMaterial({
    name: "Beard",
    color: LOOK.beard,
    roughness: 0.92,
    metalness: 0,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    alphaMap: stubbleTexture(),
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const beard = new SkinnedMesh(g, mat);
  beard.name = "Beard";
  beard.frustumCulled = false;
  beard.renderOrder = 1;
  beard.receiveShadow = true;
  beard.morphTargetDictionary = { ...h.morphTargetDictionary };
  beard.morphTargetInfluences = new Array((h.morphTargetInfluences ?? []).length).fill(0);
  beard.bind(h.skeleton, h.bindMatrix);
  h.parent?.add(beard);
  beard.position.copy(h.position);
  beard.quaternion.copy(h.quaternion);
  beard.scale.copy(h.scale);
  beard.updateMatrixWorld(true);
  return beard;
}

