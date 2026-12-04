import {
  Color,
  Float32BufferAttribute,
  MeshPhysicalMaterial,
  SkinnedMesh,
  Vector3,
  type BufferGeometry,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
} from "three";

/**
 * Makes the toon bunny read as a soft, real plush: velvety fur (shell layers that follow the skeleton),
 * glossy eyes that catch the light, and a gentle sheen. Pure material work: geometry, rig and clips are untouched.
 *
 * Fur is drawn as `shells` extra copies of each furry mesh, pushed out along the skinned normal and cut into
 * strands in the fragment shader. 0 shells = no fur (low-power devices).
 */
export interface BunnyLookOptions {
  shells?: number;
}

const FURRY = /^(bunny1_(head|body|arms|arms001|legs|legs001|tail)|mesh00[24](_1)?)$/;
// Fur length in skinned object space (the bunny is ~8 units tall before scaling), and strands per UV unit.
const FUR_LEN = { head: 0.022, tail: 0.05, ear: 0.014, body: 0.026 };
const DENSITY = 900;

function furLength(name: string): number {
  if (name.includes("head")) return FUR_LEN.head;
  if (name.includes("tail")) return FUR_LEN.tail;
  if (name.startsWith("mesh00")) return FUR_LEN.ear;
  return FUR_LEN.body;
}

function plush(src: MeshStandardMaterial): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    name: src.name,
    map: src.map,
    color: src.color.clone(),
    normalMap: src.normalMap,
    roughness: 0.92,
    metalness: 0,
    sheen: 1,
    sheenRoughness: 0.55,
    sheenColor: new Color("#fff4ec"),
    transparent: src.transparent,
    side: src.side,
  });
}

/** Skinned-space eye centres, refreshed every frame, so the head's fur parts around the eyes. */
interface EyeClear {
  a: { value: Vector3 };
  b: { value: Vector3 };
  r: { value: number };
}

const FAR = { value: new Vector3(1e4, 1e4, 1e4) };
const ZERO = { value: 0 };

// Rosy cheeks: a soft pink glow just below and outside each eye (skinned object space, so it follows the head).
const BLUSH_FN = /* glsl */ `
uniform vec3 uEyeA;
uniform vec3 uEyeB;
uniform float uEyeR;
uniform float uBlush;
varying vec3 vSkinPos;
vec3 cheekBlush(vec3 col) {
  if (uBlush <= 0.0) return col;
  vec3 mid = 0.5 * (uEyeA + uEyeB);
  vec3 outA = normalize(uEyeA - mid), outB = normalize(uEyeB - mid);
  vec3 down = vec3(0.0, -1.0, 0.0);
  vec3 cA = uEyeA + outA * uEyeR * 1.1 + down * uEyeR * 2.3;
  vec3 cB = uEyeB + outB * uEyeR * 1.1 + down * uEyeR * 2.3;
  float d = min(distance(vSkinPos, cA), distance(vSkinPos, cB));
  float k = uBlush * (1.0 - smoothstep(uEyeR * 0.5, uEyeR * 2.8, d));
  return mix(col, col * vec3(1.18, 0.74, 0.78) + vec3(0.06, 0.0, 0.01), k);
}`;

const VERT_HEAD = /* glsl */ `#include <common>
uniform float uShell;
uniform float uFurLen;
uniform vec3 uEyeA;
uniform vec3 uEyeB;
uniform float uEyeR;
varying vec2 vFurUv;
varying float vFurMask;
varying vec3 vSkinPos;`;

const VERT_PUSH = /* glsl */ `#include <skinning_vertex>
vFurUv = uv;
vSkinPos = transformed;
// no fur over the eyes: it shortens to nothing near them so they stay bright and visible
float eyeD = min(distance(transformed, uEyeA), distance(transformed, uEyeB));
vFurMask = smoothstep(uEyeR * 1.15, uEyeR * 2.0, eyeD);
// push the shell out along the (skinned) normal, with a little droop at the tips
transformed += normalize(objectNormal) * uShell * uFurLen * vFurMask;
transformed.y -= uShell * uShell * uFurLen * 0.35 * vFurMask;`;

const FRAG_HEAD = /* glsl */ `#include <common>
${BLUSH_FN}
uniform float uShell;
uniform float uDensity;
varying vec2 vFurUv;
varying float vFurMask;
float furHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`;

const FRAG_CUT = /* glsl */ `#include <map_fragment>
{
  vec2 g = vFurUv * uDensity;
  vec2 cell = floor(g);
  vec2 jitter = vec2(furHash(cell), furHash(cell + 17.0)) - 0.5;
  vec2 f = fract(g) - 0.5 - jitter * 0.35;
  float strand = 0.55 + 0.45 * furHash(cell + 3.1);   // each strand has its own length
  float radius = 0.6 * (1.0 - uShell / strand);      // and tapers to a point
  if (uShell > strand * vFurMask || length(f) > radius) discard;
  // light falls off towards the roots (fur self-shadowing); tips catch a touch more light
  diffuseColor.rgb *= mix(0.78, 1.05, uShell);
  diffuseColor.rgb = cheekBlush(diffuseColor.rgb);
}`;

function furShellMaterial(base: MeshPhysicalMaterial, t: number, len: number, eyes: EyeClear | null): MeshPhysicalMaterial {
  const m = base.clone();
  m.name = `${base.name}_fur`;
  m.sheenRoughness = 0.45;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uShell = { value: t };
    shader.uniforms.uFurLen = { value: len };
    shader.uniforms.uDensity = { value: DENSITY };
    shader.uniforms.uEyeA = eyes ? eyes.a : FAR;
    shader.uniforms.uEyeB = eyes ? eyes.b : FAR;
    shader.uniforms.uEyeR = eyes ? eyes.r : ZERO;
    shader.uniforms.uBlush = { value: eyes ? 0.9 : 0 };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", VERT_HEAD).replace("#include <skinning_vertex>", VERT_PUSH);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", FRAG_HEAD).replace("#include <map_fragment>", FRAG_CUT);
  };
  m.customProgramCacheKey = () => `bunny_fur_${t.toFixed(3)}_${len}_${eyes ? 1 : 0}`;
  return m;
}

/** The bare head (under the fur) gets the same blush so the cheeks glow through the strands. */
function blushHead(base: MeshPhysicalMaterial, eyes: EyeClear): MeshPhysicalMaterial {
  const m = base.clone();
  m.name = `${base.name}_head`;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uEyeA = eyes.a;
    shader.uniforms.uEyeB = eyes.b;
    shader.uniforms.uEyeR = eyes.r;
    shader.uniforms.uBlush = { value: 0.9 };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSkinPos;")
      .replace("#include <skinning_vertex>", "#include <skinning_vertex>\nvSkinPos = transformed;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${BLUSH_FN}`)
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = cheekBlush(diffuseColor.rgb);");
  };
  m.customProgramCacheKey = () => "bunny_head_blush";
  return m;
}

/** A tiny bright catchlight in each glossy eye (upper left), like light reflecting off a real wet eye. */
function sparkleEyes(m: MeshPhysicalMaterial): void {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <dithering_fragment>",
      `#include <dithering_fragment>
       {
         vec3 nv = normalize(vNormal);
         float s1 = pow(max(dot(nv, normalize(vec3(-0.42, 0.5, 1.0))), 0.0), 260.0);
         float s2 = pow(max(dot(nv, normalize(vec3(0.3, -0.3, 1.0))), 0.0), 700.0);
         gl_FragColor.rgb += vec3(1.0) * (s1 * 1.4 + s2 * 0.6);
       }`,
    );
  };
  m.customProgramCacheKey = () => "bunny_eyes_sparkle";
}

/**
 * The model's own eye shapes are broken: blink_L, blink_R and eyeHappy each slide BOTH eyes straight down by about
 * ten eye-heights, so on every blink the eyes vanish into the head and leave bare patches in the fur (the "glitching"
 * eyes). Rebuild them in place: a blink squashes that eye shut onto a thin line at its middle; happy eyes push the
 * lower half up into a smiling arc. Same target names and order, so the expression driver needs no change.
 */
export function fixEyeShapes(geo: BufferGeometry, dict?: Record<string, number>): void {
  const pos = geo.getAttribute("position");
  const morphs = geo.morphAttributes.position;
  if (!pos || !morphs?.length) return;
  const n = pos.count;
  const xs: number[] = [];
  for (let i = 0; i < n; i++) xs.push(pos.getX(i));
  const mid = [...xs].sort((a, b) => a - b)[n >> 1];
  // per-eye vertical middle and height
  const side = (i: number) => (xs[i] >= mid ? 0 : 1); // 0: the bunny's left (+x), 1: its right
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i), k = side(i);
    lo[k] = Math.min(lo[k], y);
    hi[k] = Math.max(hi[k], y);
  }
  const make = (fn: (i: number, y: number, cy: number, h: number) => number) => {
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const k = side(i), cy = (lo[k] + hi[k]) / 2;
      a[i * 3 + 1] = fn(i, pos.getY(i), cy, hi[k] - lo[k]);
    }
    return new Float32BufferAttribute(a, 3);
  };
  const blink = (which: 0 | 1) => make((i, y, cy) => (side(i) === which ? (cy - y) * 0.94 : 0));
  // happy: lower half rises towards the top (an upturned arc), the top stays put
  const happy = make((_i, y, cy, h) => (y < cy ? (cy - y) * 0.9 + h * 0.05 : (cy + h / 2 - y) * 0.12));
  const byName: Record<string, Float32BufferAttribute> = { blink_L: blink(0), blink_R: blink(1), eyeHappy: happy };
  const nameAt = (idx: number) => (dict ? Object.keys(dict).find((k) => dict[k] === idx) : undefined) ?? ["blink_L", "blink_R", "eyeHappy"][idx];
  geo.morphAttributes.position = morphs.map((m, idx) => byName[nameAt(idx)] ?? m);
  geo.morphTargetsRelative = true;
  delete geo.morphAttributes.normal; // the old normals went with the old shapes
}

/**
 * Pick a centre vertex and a rim vertex for each eye, then keep their skinned positions (in the meshes' shared
 * object space) up to date every frame the eyes are drawn.
 */
function trackEyes(eye: SkinnedMesh): EyeClear {
  const pos = eye.geometry.getAttribute("position");
  const pts: Vector3[] = [];
  for (let i = 0; i < pos.count; i++) pts.push(new Vector3().fromBufferAttribute(pos, i));
  const xs = pts.map((p) => p.x).sort((a, b) => a - b);
  const mid = xs[xs.length >> 1];
  const pick = (side: (p: Vector3) => boolean) => {
    const idx = pts.map((_, i) => i).filter((i) => side(pts[i]));
    const c = idx.reduce((acc, i) => acc.add(pts[i]), new Vector3()).divideScalar(Math.max(1, idx.length));
    let centre = idx[0], rim = idx[0], best = Infinity, far = -1;
    for (const i of idx) {
      const d = pts[i].distanceTo(c);
      if (d < best) { best = d; centre = i; }
      if (d > far) { far = d; rim = i; }
    }
    return { centre, rim };
  };
  const A = pick((p) => p.x < mid);
  const B = pick((p) => p.x >= mid);
  const clear: EyeClear = { a: { value: new Vector3() }, b: { value: new Vector3() }, r: { value: 0 } };
  const tmp = new Vector3();
  const skinned = (i: number, out: Vector3) => eye.applyBoneTransform(i, out.fromBufferAttribute(pos, i));
  const update = () => {
    skinned(A.centre, clear.a.value);
    skinned(B.centre, clear.b.value);
    clear.r.value = Math.max(skinned(A.rim, tmp).distanceTo(clear.a.value), 1e-4);
  };
  update();
  const prev = eye.onBeforeRender;
  eye.onBeforeRender = function (...args) {
    update();
    prev.apply(this, args);
  };
  return clear;
}

export function applyBunnyLook(root: Object3D, opts: BunnyLookOptions = {}): void {
  const shells = Math.max(0, Math.round(opts.shells ?? 12));
  const plushCache = new Map<Material, MeshPhysicalMaterial>();
  const furry: SkinnedMesh[] = [];
  let eyeMesh: SkinnedMesh | null = null;

  root.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as MeshStandardMaterial;
    if (Array.isArray(mat)) return;
    if (mesh.name === "bunny1_eyes") {
      eyeMesh = mesh;
      fixEyeShapes(mesh.geometry, mesh.morphTargetDictionary);
      // glossy, wet-looking eyes: the sky and lights show as little catchlights
      mesh.material = new MeshPhysicalMaterial({
        name: "bunny_eyes_glossy",
        color: new Color("#140d0b"),
        roughness: 0.12,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        envMapIntensity: 2.2,
      });
      sparkleEyes(mesh.material as MeshPhysicalMaterial);
      return;
    }
    if (mesh.name === "bunny1_nose") {
      mesh.material = new MeshPhysicalMaterial({ name: "bunny_nose", color: mat.color.clone(), roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 });
      return;
    }
    if (!FURRY.test(mesh.name)) return;
    let p = plushCache.get(mat);
    if (!p) {
      p = plush(mat);
      plushCache.set(mat, p);
    }
    mesh.material = p;
    furry.push(mesh);
  });

  const eyes = eyeMesh ? trackEyes(eyeMesh) : null;
  const head = furry.find((m) => m.name === "bunny1_head");
  if (head && eyes) head.material = blushHead(head.material as MeshPhysicalMaterial, eyes);
  if (!shells) return;
  for (const mesh of furry) {
    if (!mesh.isSkinnedMesh || !mesh.parent) continue;
    const len = furLength(mesh.name);
    const base = mesh.material as MeshPhysicalMaterial;
    const clearEyes = mesh.name === "bunny1_head" ? eyes : null;
    for (let i = 1; i <= shells; i++) {
      const t = i / shells;
      const shell = new SkinnedMesh(mesh.geometry, furShellMaterial(base, t, len, clearEyes));
      shell.name = `${mesh.name}_fur${i}`;
      shell.position.copy(mesh.position);
      shell.quaternion.copy(mesh.quaternion);
      shell.scale.copy(mesh.scale);
      shell.bind(mesh.skeleton, mesh.bindMatrix);
      shell.castShadow = false;
      shell.receiveShadow = true;
      shell.frustumCulled = false;
      shell.renderOrder = i;
      shell.userData.furShell = true;
      mesh.parent.add(shell);
    }
  }
}

/** How many fur layers this device can afford. */
export function furShellsForDevice(): number {
  if (typeof navigator === "undefined") return 12;
  const cores = navigator.hardwareConcurrency ?? 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4;
  const phone = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
  if (cores <= 4 || mem <= 2) return 6;
  return phone ? 8 : 12;
}
