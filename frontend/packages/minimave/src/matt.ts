/**
 * Mini Mave = the owner's Character Creator 3+ character ("Matt"), built by character/scripts/build_matt.py
 * into public/assets/character/matt/minimave_matt.glb (contract bone names, baked expression/viseme
 * shape keys, jaw-baked teeth, eye-look eyeballs, PBR textures) plus furniture GLBs.
 *
 * At load: scale and ground the model, build the PoseRig on its skeleton, author every clip on it
 * (motion.ts), add the character's own mocap performance, and register props/accessories/furniture as
 * lazily-created scene objects (objects.ts). Only Mini Mave is in the scene until something is requested.
 */
import { Box3, CanvasTexture, Color, DoubleSide, Group, Matrix4, Mesh, MeshPhysicalMaterial, RepeatWrapping, Vector3, type AnimationClip, type Bone, type Material, type Object3D, type SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { buildClips } from "./clips";
import { analyseTarget, retargetClip } from "./retarget";
import { applyIdentityLook, buildBeard } from "./identity";
import { PoseRig } from "./rig";
import { buildLibrary, buildMotionClips, idleVariants } from "./library";
import { buildObjects } from "./objects";
import { mocapName } from "./mocap";
import { MOCAP_DANCES } from "./dances";
import { EXPRESSIONS } from "./expressions";
import { MOMENTS } from "./moments";
import type { MiniMaveManifest, MiniMaveSource } from "./index";

function load(url: string): Promise<{ scene: Group; animations: AnimationClip[] }> {
  const l = new GLTFLoader();
  l.setMeshoptDecoder(MeshoptDecoder);
  return new Promise((res, rej) => l.load(url, (g) => res(g), undefined, rej));
}

const HEIGHT = 1.74;

export async function loadMiniMave(baseUrl: string): Promise<MiniMaveSource> {
  const t0 = performance.now();
  // Only the character is loaded up front. Props/furniture are registry objects created on first use.
  const base = await load(`${baseUrl}minimave_matt.glb`);
  const scene = new Group();
  scene.name = "minimave";
  const model = base.scene;
  model.traverse((o) => {
    if (!(o as Mesh).isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
    if (o.name.startsWith("Boxers")) o.visible = false; // underwear: hidden under the jeans (pokes through at the fly)
    for (const m of ([] as Material[]).concat((o as Mesh).material as Material)) fixMaterial(m as MeshPhysicalMaterial);
  });
  // hair cards: two passes — an opaque core (alpha-tested, writes depth) plus a blended pass for soft strand edges
  const hairMeshes: Mesh[] = [];
  model.traverse((o) => {
    const mat = (o as Mesh).material as Material | undefined;
    if ((o as Mesh).isMesh && mat && !Array.isArray(mat) && /Hair/i.test(mat.name)) hairMeshes.push(o as Mesh);
  });
  for (const h of hairMeshes) {
    const soft = h.clone();
    const sm = (h.material as MeshPhysicalMaterial).clone();
    sm.alphaTest = 0.02;
    sm.alphaToCoverage = false;
    sm.transparent = true;
    sm.depthWrite = false;
    soft.material = sm;
    soft.name = `${h.name}_soft`;
    soft.renderOrder = 2;
    soft.castShadow = false;
    h.parent?.add(soft);
  }
  scene.add(model);

  // real-world height (the CC export is in metres), shoe soles on the floor (y = 0), centred on the origin.
  // Measured on the skinned rest pose; the rig keeps the feet planted there in every clip.
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(model, true);
  model.scale.multiplyScalar(HEIGHT / (box.max.y - box.min.y));
  scene.updateMatrixWorld(true);
  const b2 = new Box3().setFromObject(model, true);
  model.position.y -= b2.min.y;
  model.position.x -= (b2.min.x + b2.max.x) / 2;
  model.position.z -= (b2.min.z + b2.max.z) / 2;
  scene.updateMatrixWorld(true);

  // pose solver on the real skeleton + contact landmarks from the real meshes
  const rig = new PoseRig(scene);
  const skinned: SkinnedMesh[] = [];
  model.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh && /Body|shirt|Jeans/i.test(o.name) && !/soft/.test(o.name)) skinned.push(o as SkinnedMesh);
  });
  rig.measureLandmarks(skinned);

  // identity pass: reference colours, beard & moustache shell (glasses are the acc_glasses accessory)
  applyIdentityLook(model);
  buildBeard(model, rig);

  // clips: the rig-authored library; any id it doesn't define yet falls back to the retargeted legacy clip
  const motion = buildMotionClips(rig);
  const have = new Set(motion.meta.map((m) => m.id));
  const clips: AnimationClip[] = [...motion.clips];
  const meta: MiniMaveManifest["clips"] = motion.meta.map((m) => (m.id === "sit_down" ? { ...m, next: "sit" } : m));
  const legacy = buildClips();
  const target = analyseTarget(scene);
  legacy.clips.forEach((c, i) => {
    const m = legacy.meta[i];
    if (have.has(m.id) || LEGACY_DROPPED.has(m.id)) return;
    clips.push(retargetClip(c, target));
    meta.push(m);
  });
  rig.reset();

  // motion-capture dances (optional files): retargeted onto this skeleton; missing assets are skipped
  const mocap = await Promise.all(
    MOCAP_DANCES.filter((d) => d.enabled).map(async (d) => {
      try {
        const [g, rest] = await Promise.all([load(`${baseUrl}${d.file}`), d.rest ? load(`${baseUrl}${d.rest}`).catch(() => null) : Promise.resolve(null)]);
        if (!g.animations[0]) return null;
        const clip = rig.retarget(d.id, g.scene, g.animations[0], mocapName, { inPlace: d.inPlace, start: d.start, end: d.end, restFrom: rest?.scene });
        return { d, clip };
      } catch {
        return null; // not downloaded yet
      }
    }),
  );
  for (const r of mocap) {
    if (!r) continue;
    clips.push(r.clip);
    meta.push({ id: r.d.id, label: r.d.label, group: "dance", loop: true, duration: r.clip.duration });
  }
  const mocapCredits = mocap.filter((r) => r).map((r) => r!.d.credit);

  // the character's own performance capture (bones only), shipped inside the GLB
  for (const a of base.animations) {
    if (a.tracks.length === 0) continue;
    a.name = "performance";
    a.tracks = a.tracks.filter((tr) => !tr.name.endsWith(".scale"));
    // keep it in place: lock the hips' horizontal drift to the first frame
    const hp = a.tracks.find((tr) => tr.name === "Hips.position");
    if (hp) {
      const up = upAxisOf(target.bones["Hips"]);
      const v = hp.values;
      const rest = target.hipsRestLocal;
      for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) if (k !== up) v[i + k] = rest.getComponent(k);
    }
    clips.push(a);
    meta.push({ id: "performance", label: "Talking (owner's motion capture)", group: "core", loop: true, duration: a.duration });
    break;
  }

  const objects = buildObjects(baseUrl, scene, rig);
  // dev inspection: the pose solver and library (not used at runtime)
  scene.userData.rig = rig;
  scene.userData.library = buildLibrary;
  scene.userData.retargetUrl = async (url: string, name: string, opts: { restUrl?: string; inPlace?: boolean; start?: number; end?: number } = {}) => {
    const [g, rest] = await Promise.all([load(url), opts.restUrl ? load(opts.restUrl) : Promise.resolve(null)]);
    return rig.retarget(name, g.scene, g.animations[0], mocapName, { inPlace: opts.inPlace, start: opts.start, end: opts.end, restFrom: rest?.scene });
  };
  const morphs = new Set<string>();
  model.traverse((o) => {
    const d = (o as Mesh).morphTargetDictionary;
    if (d) for (const k of Object.keys(d)) morphs.add(k);
  });
  const manifest: MiniMaveManifest = {
    version: "2.0.0-matt",
    character: "minimave",
    glb: "matt/minimave_matt.glb",
    defaultOutfit: "signature",
    outfits: [{ id: "signature", label: "Signature casual — overshirt, light jeans, white sneakers, glasses", family: "A", garments: [], accessories: ["acc_glasses"] }],
    accessories: objects.filter((o) => o.kind === "accessory").map((o) => ({ id: o.id, label: o.label })),
    props: objects.filter((o) => o.kind !== "accessory").map((o) => ({ id: o.id, label: o.label })),
    clips: meta,
    morphs: [...morphs],
    expressions: EXPRESSIONS,
    moments: MOMENTS.filter((m) => meta.some((c) => c.id === m.clip)),
    idleVariants: idleVariants.filter((v) => meta.some((c) => c.id === v)),
    credits: ["Mini Mave character (Character Creator 3+) and performance capture: supplied by the owner.", "Armchair, laptop and JBL headphones: supplied by the owner.", "Poses, gestures, dances and activities: Smile code (PoseRig on the character's own skeleton).", ...mocapCredits],
  };
  let triangles = 0;
  model.traverse((o) => {
    const g = (o as Mesh).geometry;
    if ((o as Mesh).isMesh && g) triangles += (g.index ? g.index.count : g.getAttribute("position").count) / 3;
  });
  return { manifest, scene, animations: clips, objects, stats: { meshes: 1, triangles: Math.round(triangles), buildMs: performance.now() - t0 } };
}

/** Legacy clips that are not carried over (they belonged to the old cartoon rig or to removed pets). */
const LEGACY_DROPPED = new Set(["look_cat", "look_dog", "sleep", "sit", "stand", "laptop_type", "laptop_think", "book_read", "relax_lean_back"]);

let _cottonBump: CanvasTexture | null = null;
let _denimBump: CanvasTexture | null = null;

function fabricBump(kind: "cotton" | "denim"): CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  if (kind === "cotton" && _cottonBump) return _cottonBump;
  if (kind === "denim" && _denimBump) return _denimBump;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (!ctx) return undefined;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 64, 64);
  if (kind === "cotton") {
    for (let y = 0; y < 64; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.12)";
      ctx.fillRect(0, y, 64, 1);
    }
    for (let x = 0; x < 64; x += 2) {
      ctx.fillStyle = x % 4 === 0 ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.1)";
      ctx.fillRect(x, 0, 1, 64);
    }
  } else {
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1;
    for (let i = -64; i < 128; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 64, 64);
      ctx.stroke();
    }
  }
  const t = new CanvasTexture(c);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.repeat.set(kind === "cotton" ? 18 : 24, kind === "cotton" ? 18 : 24);
  if (kind === "cotton") _cottonBump = t;
  else _denimBump = t;
  return t;
}

/** Character Creator materials → clean real-time materials (cut-out hair/lashes, soft woven fabrics, no stray metal). */
function fixMaterial(m: MeshPhysicalMaterial) {
  const n = m.name || "";
  if ("metalness" in m) m.metalness = 0;
  if (/Fit_shirts/i.test(n)) {
    m.roughness = Math.max(m.roughness ?? 0.7, 0.88);
    const bump = fabricBump("cotton");
    if (bump && !m.bumpMap) {
      m.bumpMap = bump;
      m.bumpScale = 0.008;
    }
    if ("sheen" in m) {
      m.sheen = 0.35;
      m.sheenRoughness = 0.85;
      m.sheenColor = new Color("#f7efe4");
    }
  }
  if (/Slim_Jeans/i.test(n)) {
    m.roughness = Math.max(m.roughness ?? 0.7, 0.9);
    const bump = fabricBump("denim");
    if (bump && !m.bumpMap) {
      m.bumpMap = bump;
      m.bumpScale = 0.012;
    }
    if ("sheen" in m) {
      m.sheen = 0.22;
      m.sheenRoughness = 0.9;
      m.sheenColor = new Color("#dce6f2");
    }
  }
  if (/Canvas_shoes/i.test(n)) {
    m.roughness = Math.max(m.roughness ?? 0.6, 0.76);
  }
  if (/Hair|Eyelash/i.test(n)) {
    m.transparent = false;
    m.alphaTest = /Hair/i.test(n) ? 0.6 : 0.4; // hair: solid core only; the soft pass adds the strand edges
    m.alphaToCoverage = true;
    m.depthWrite = true;
    m.side = DoubleSide;
    m.roughness = 0.5;
    if (/Hair/i.test(n)) {
      m.color = new Color("#b08a72"); // deepen the washed-out ginger albedo toward a natural light brown
      if ("sheen" in m) {
        m.sheen = 0.5;
        m.sheenRoughness = 0.35;
        m.sheenColor = new Color("#ffe2c8");
      }
    }
  }
  if (/Scalp/i.test(n)) {
    m.transparent = false;
    m.alphaTest = 0.5;
    m.depthWrite = true;
    m.roughness = 1;
    m.color = new Color("#8a5a3c");
  }
  if (/Skin/i.test(n)) {
    m.roughness = Math.max(m.roughness, 0.55);
    if ("sheen" in m) {
      m.sheen = 0.25;
      m.sheenColor = new Color("#ff9e80");
    }
  }
  m.needsUpdate = true;
}

function upAxisOf(hips: Bone | undefined): number {
  const p = hips?.parent;
  if (!p) return 1;
  const u = new Vector3(0, 1, 0).applyMatrix4(new Matrix4().extractRotation(p.matrixWorld).invert());
  const a = [Math.abs(u.x), Math.abs(u.y), Math.abs(u.z)];
  return a.indexOf(Math.max(...a));
}

export type { Object3D };
