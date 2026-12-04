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
import { applyIdentityLook, applyOutfitStyle, buildBeard, recessOccludedBodySkin } from "./identity";
import { PoseRig } from "./rig";
import { buildLibrary, buildMotionClips, idleVariants } from "./library";
import { buildObjects } from "./objects";
import { mocapName } from "./mocap";
import { MOCAP_DANCES, type MocapDance } from "./dances";
import { EXPRESSIONS } from "./expressions";
import { MOMENTS } from "./moments";
import type { MiniMaveManifest, MiniMaveSource } from "./index";

const _MOCAP_GLTF_CACHE = new Map<string, Promise<{ scene: Group; animations: AnimationClip[] }>>();
function loadCached(url: string): Promise<{ scene: Group; animations: AnimationClip[] }> {
  let hit = _MOCAP_GLTF_CACHE.get(url);
  if (!hit) {
    hit = load(url).catch((e) => {
      _MOCAP_GLTF_CACHE.delete(url);
      throw e;
    });
    _MOCAP_GLTF_CACHE.set(url, hit);
  }
  return hit;
}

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

  // identity pass: reference colours, beard & moustache shell, and garment inner-skin recess preventing elbow/torso clipping
  applyIdentityLook(model);
  recessOccludedBodySkin(model, rig);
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

  const retargetOneMocap = async (d: MocapDance): Promise<{ d: MocapDance; clip: AnimationClip } | null> => {
    try {
      const [g, rest] = await Promise.all([
        loadCached(`${baseUrl}${d.file}`),
        d.rest ? loadCached(`${baseUrl}${d.rest}`).catch(() => null) : Promise.resolve(null),
      ]);
      const srcClip = d.clipName ? g.animations.find((a) => a.name === d.clipName) ?? g.animations[0] : g.animations[0];
      if (!srcClip) return null;
      const restClip = d.restClip ? g.animations.find((a) => a.name === d.restClip) : undefined;
      const clip = rig.retarget(d.id, g.scene, srcClip, mocapName, {
        inPlace: d.inPlace,
        start: d.start,
        end: d.end,
        restFrom: rest?.scene,
        restClip,
      });
      return { d, clip };
    } catch {
      return null;
    }
  };

  // Eagerly load only the hero signature Rocketbox dance + shared rest pose (small & fast) so initial load stays snappy;
  // remaining MIT & CC0 mocap clips warm gently in the background via loadExtendedMocaps().
  const initialIds = new Set(["dance_mocap_neutral"]);
  const eager = await Promise.all(MOCAP_DANCES.filter((d) => d.enabled && initialIds.has(d.id)).map(retargetOneMocap));
  for (const r of eager) {
    if (!r) continue;
    clips.push(r.clip);
    meta.push({ id: r.d.id, label: r.d.label, group: r.d.group, loop: r.d.loop, duration: r.clip.duration });
  }
  const mocapCredits = [...new Set(MOCAP_DANCES.filter((d) => d.enabled).map((d) => d.credit))];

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
  let deferredLoaded = false;
  const loadExtendedMocaps: MiniMaveSource["loadExtendedMocaps"] = async (onClip) => {
    if (deferredLoaded) return;
    deferredLoaded = true;
    const queue = MOCAP_DANCES.filter((d) => d.enabled && !initialIds.has(d.id));
    for (const d of queue) {
      const r = await retargetOneMocap(d);
      if (r) {
        onClip(
          r.clip,
          { id: r.d.id, label: r.d.label, group: r.d.group, loop: r.d.loop, duration: r.clip.duration },
          r.d,
        );
      }
    }
  };

  return {
    manifest,
    scene,
    animations: clips,
    objects,
    applyOutfitStyle: (style) => applyOutfitStyle(model, style),
    loadExtendedMocaps,
    stats: { meshes: 1, triangles: Math.round(triangles), buildMs: performance.now() - t0 },
  };
}

/** Legacy clips that are not carried over (they belonged to the old cartoon rig or to removed pets). */
const LEGACY_DROPPED = new Set(["look_cat", "look_dog", "sleep", "sit", "stand", "laptop_type", "laptop_think", "book_read", "relax_lean_back"]);

const _FABRIC_TEX_CACHE: Partial<Record<"cotton" | "denim", { bump: CanvasTexture; rough: CanvasTexture }>> = {};

function fabricTextures(kind: "cotton" | "denim"): { bump: CanvasTexture; rough: CanvasTexture } | undefined {
  if (typeof document === "undefined") return undefined;
  const hit = _FABRIC_TEX_CACHE[kind];
  if (hit) return hit;

  const S = 128;
  const bc = document.createElement("canvas");
  const rc = document.createElement("canvas");
  bc.width = bc.height = S;
  rc.width = rc.height = S;
  const bctx = bc.getContext("2d");
  const rctx = rc.getContext("2d");
  if (!bctx || !rctx) return undefined;

  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, S, S);
  rctx.fillStyle = kind === "cotton" ? "#e2e2e2" : "#ececec";
  rctx.fillRect(0, 0, S, S);

  if (kind === "cotton") {
    // Fine Oxford basketweave normal/bump + subtle micro-thread matte variation
    for (let y = 0; y < S; y += 2) {
      bctx.fillStyle = y % 4 === 0 ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.14)";
      bctx.fillRect(0, y, S, 1);
      rctx.fillStyle = y % 4 === 0 ? "rgba(255,255,255,0.08)" : "rgba(180,180,180,0.08)";
      rctx.fillRect(0, y, S, 1);
    }
    for (let x = 0; x < S; x += 2) {
      bctx.fillStyle = x % 4 === 0 ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.12)";
      bctx.fillRect(x, 0, 1, S);
    }
  } else {
    // 3x1 diagonal warp denim twill
    bctx.strokeStyle = "rgba(255,255,255,0.22)";
    bctx.lineWidth = 1.2;
    rctx.strokeStyle = "rgba(210,210,210,0.14)";
    rctx.lineWidth = 1.2;
    for (let i = -S; i < S * 2; i += 4) {
      bctx.beginPath();
      bctx.moveTo(i, 0);
      bctx.lineTo(i + S, S);
      bctx.stroke();
      rctx.beginPath();
      rctx.moveTo(i, 0);
      rctx.lineTo(i + S, S);
      rctx.stroke();
    }
  }

  const setup = (c: HTMLCanvasElement, rep: number) => {
    const t = new CanvasTexture(c);
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
    t.repeat.set(rep, rep);
    return t;
  };
  const rep = kind === "cotton" ? 22 : 28;
  const pair = { bump: setup(bc, rep), rough: setup(rc, rep) };
  _FABRIC_TEX_CACHE[kind] = pair;
  return pair;
}

/** Character Creator materials → crisp matte real-time cotton/denim, lifelike cornea catchlight, clean hair alpha. */
function fixMaterial(m: MeshPhysicalMaterial) {
  const n = m.name || "";
  if ("metalness" in m) m.metalness = 0;
  if (/Fit_shirts/i.test(n)) {
    m.roughness = Math.max(m.roughness ?? 0.7, 0.91);
    const tex = fabricTextures("cotton");
    if (tex) {
      if (!m.bumpMap) {
        m.bumpMap = tex.bump;
        m.bumpScale = 0.009;
      }
      if (!m.roughnessMap) m.roughnessMap = tex.rough;
    }
    if ("specularIntensity" in m) m.specularIntensity = 0.22;
    if ("sheen" in m) {
      m.sheen = 0.24;
      m.sheenRoughness = 0.88;
      m.sheenColor = new Color("#f5ecdf");
    }
  }
  if (/Slim_Jeans/i.test(n)) {
    m.roughness = Math.max(m.roughness ?? 0.75, 0.94);
    const tex = fabricTextures("denim");
    if (tex) {
      if (!m.bumpMap) {
        m.bumpMap = tex.bump;
        m.bumpScale = 0.014;
      }
      if (!m.roughnessMap) m.roughnessMap = tex.rough;
    }
    if ("specularIntensity" in m) m.specularIntensity = 0.18;
    if ("sheen" in m) {
      m.sheen = 0.14;
      m.sheenRoughness = 0.92;
      m.sheenColor = new Color("#dce6f2");
    }
  }
  if (/Canvas_shoes/i.test(n)) {
    m.roughness = Math.max(m.roughness ?? 0.65, 0.8);
    if ("specularIntensity" in m) m.specularIntensity = 0.28;
  }
  if (/Std_Cornea/i.test(n)) {
    m.roughness = 0.05;
    if ("clearcoat" in m) {
      m.clearcoat = 1;
      m.clearcoatRoughness = 0.04;
    }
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
