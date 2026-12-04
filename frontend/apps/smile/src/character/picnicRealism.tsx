/* Picnic Grove realism layer: outdoor sky lighting, sun shadows, moving water and a light breeze.
   Everything is generated in the browser (no extra downloads), and all of it is removed again when the
   visitor leaves the picnic scene. */
import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BackSide,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  PMREMGenerator,
  SRGBColorSpace,
  TextureLoader,
  type PerspectiveCamera,
  Scene,
  Texture,
  Vector3,
  type Material,
} from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { useSmileStore } from "../lib/store";

// Late-morning sun behind the glade (the waterfall side), a little to the left — like the reference photo.
const SUN_ELEVATION = 38;
const SUN_AZIMUTH = 200;

function sunDirection(): Vector3 {
  const phi = ((90 - SUN_ELEVATION) * Math.PI) / 180;
  const theta = (SUN_AZIMUTH * Math.PI) / 180;
  return new Vector3().setFromSphericalCoords(1, phi, theta);
}

function makeSky(scale: number): Sky {
  const sky = new Sky();
  sky.scale.setScalar(scale);
  const u = sky.material.uniforms;
  u.turbidity.value = 4.5;
  u.rayleigh.value = 1.4;
  u.mieCoefficient.value = 0.004;
  u.mieDirectionalG.value = 0.82;
  u.sunPosition.value.copy(sunDirection());
  sky.material.side = BackSide;
  sky.material.depthWrite = false;
  return sky;
}

type Shaded = MeshStandardMaterial & { userData: { breeze?: { value: number } } };

/** Lighting + atmosphere for the picnic scene. `root` is the loaded picnic model (null while loading). */
export function PicnicRealism({
  root,
  dome = true,
  sunDir,
  focus = [0.2, 0, 3],
  sunIntensity = 3.4,
  sunColor = "#fff1d6",
  softness = 4,
  envIntensity = 0.5,
}: {
  root: Group | null;
  dome?: boolean;
  /** direction towards the sun (web space); defaults to the picnic glade's late-morning sun */
  sunDir?: [number, number, number];
  /** centre of the area the sun's shadow covers */
  focus?: [number, number, number];
  /** key light strength and colour (an overcast day wants a dim, cool, very soft light) */
  sunIntensity?: number;
  sunColor?: string;
  /** shadow blur radius */
  softness?: number;
  /** strength of the sky's image-based light on the character */
  envIntensity?: number;
}) {
  const quality = useSmileStore((s) => s.quality);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const sun = useRef<DirectionalLight>(null);
  const waterfall = useRef<Texture | null>(null);
  const breeze = useRef<{ value: number }[]>([]);

  // 1) outdoor image-based lighting from a physically based sky (replaces the indoor studio light here)
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const skyScene = new Scene();
    skyScene.add(makeSky(1000));
    const env = pmrem.fromScene(skyScene, 0).texture;
    const prevEnv = scene.environment;
    const prevIntensity = scene.environmentIntensity;
    const prevExposure = gl.toneMappingExposure;
    scene.environment = env;
    scene.environmentIntensity = envIntensity;
    gl.toneMappingExposure = 0.95;
    return () => {
      if (scene.environment === env) scene.environment = prevEnv;
      scene.environmentIntensity = prevIntensity;
      gl.toneMappingExposure = prevExposure;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, envIntensity]);

  // 2) shadows, waterfall texture and grass breeze on the loaded model
  useEffect(() => {
    if (!root) return;
    const touched: Mesh[] = [];
    const swayed: Shaded[] = [];
    root.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const mats = (Array.isArray(m.material) ? m.material : [m.material]) as Material[];
      const names = mats.map((x) => x?.name?.trim() ?? "");
      const isGround = names.includes("Terrain");
      const isWater = names.includes("Water") || names.includes("WaterFall");
      const isGrass = names.includes("Grass");
      m.receiveShadow = !isWater;
      // grass is dense and instanced: let it receive but not cast (cheap); everything solid casts
      m.castShadow = !isGround && !isWater && !isGrass;
      touched.push(m);
      for (const mat of mats as Shaded[]) {
        if (!mat) continue;
        if (mat.name?.trim() === "WaterFall" && mat.map) waterfall.current = mat.map;
        if (isGrass && !mat.userData.breeze) {
          const uTime = { value: 0 };
          mat.userData.breeze = uTime;
          mat.onBeforeCompile = (shader) => {
            shader.uniforms.uBreeze = uTime;
            shader.vertexShader = shader.vertexShader
              .replace("#include <common>", "#include <common>\nuniform float uBreeze;")
              .replace(
                "#include <begin_vertex>",
                `#include <begin_vertex>
                 float bend = clamp(position.y, 0.0, 1.0);
                 #ifdef USE_INSTANCING
                   vec2 seed = instanceMatrix[3].xz;
                 #else
                   vec2 seed = vec2(0.0);
                 #endif
                 float gust = sin(uBreeze * 1.3 + seed.x * 0.9 + seed.y * 0.6) * 0.6 + sin(uBreeze * 2.7 + seed.x * 2.1) * 0.25;
                 transformed.x += gust * 0.045 * bend * bend;
                 transformed.z += gust * 0.02 * bend * bend;`,
              );
          };
          mat.needsUpdate = true;
          swayed.push(mat);
          breeze.current.push(uTime);
        }
      }
    });
    return () => {
      for (const m of touched) {
        m.castShadow = false;
        m.receiveShadow = false;
      }
      for (const mat of swayed) {
        mat.onBeforeCompile = () => {};
        delete mat.userData.breeze;
        mat.needsUpdate = true;
      }
      breeze.current = [];
      waterfall.current = null;
    };
  }, [root]);

  // the sun's shadow camera covers the meadow, blanket and the foot of the waterfall
  useEffect(() => {
    const l = sun.current;
    if (!l) return;
    l.target.position.set(...focus);
    l.target.updateMatrixWorld();
    const c = l.shadow.camera;
    c.left = -7;
    c.right = 7;
    c.top = 9;
    c.bottom = -5;
    c.near = 0.5;
    c.far = 40;
    c.updateProjectionMatrix();
  }, [focus[0], focus[1], focus[2]]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const fall = waterfall.current;
    if (fall) fall.offset.y -= dt * 0.55; // water streams downward
    for (const u of breeze.current) u.value += dt;
  });

  const mapSize = quality === "lite" ? 512 : 2048;
  const sunPos = (sunDir ? new Vector3(...sunDir).normalize() : sunDirection()).multiplyScalar(18).add(new Vector3(...focus));
  return (
    <>
      {dome && <primitive object={useSkyDome()} />}
      <directionalLight
        ref={sun}
        position={sunPos.toArray()}
        intensity={sunIntensity}
        color={new Color(sunColor)}
        castShadow={quality !== "lite"}
        shadow-mapSize={[mapSize, mapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={softness}
      />
      {/* soft sky bounce from the front so faces toward the camera aren't flat-black */}
      <directionalLight position={[1, 3, -8]} intensity={0.35} color="#dbe8ff" />
    </>
  );
}

// A visible sky dome sized to sit inside the camera's far plane.
let _dome: Sky | null = null;
function useSkyDome(): Sky {
  if (!_dome) _dome = makeSky(55);
  return _dome;
}

/* ------------------------------------------------------------------------------------------------
   Photo backdrop: the glade rendered offline in Blender (Cycles) from the scene's own camera, shown
   behind the live character. The web camera copies Blender's camera exactly (Blender Z-up → three Y-up:
   (x, y, z) → (x, z, −y)), so the character stands on the rendered grass in the right perspective.
   Rendered by character/tools/render_picnic_backdrop.py. */
/** The character's size in the photo glade (the model is ≈2 m tall; ≈1.1 m reads right next to the blanket). */
export const PICNIC_CHARACTER_SCALE = 0.55;

/** `focusX`: where (0 = left edge, 1 = right edge of the render) a narrower screen centres its crop, so the
    character beside the blanket stays in view instead of being cut off by a centred crop. */
export type PicnicShot = { url: string; aspect: number; tanHalfV: number; focusX: number; pos: [number, number, number]; fwd: [number, number, number] };
const PHONE_POS: [number, number, number] = [0.7654, 0.9914, -3.3808]; // same camera, 0.75 m to its left
const LENS_HALF = 18 / 31; // 36 mm sensor, 31 mm lens: tan(half the angle across the sensor's long side)
export const PICNIC_SHOTS: { wide: PicnicShot; tall: PicnicShot } = {
  wide: { url: "/assets/environments/picnic_backdrop_16x9.webp", aspect: 16 / 9, tanHalfV: LENS_HALF * (9 / 16), focusX: 0.4, pos: [0.0177, 0.9909, -3.439], fwd: [-0.0767, -0.1442, 0.9866] },
  tall: { url: "/assets/environments/picnic_backdrop_9x16.webp", aspect: 9 / 16, tanHalfV: LENS_HALF, focusX: 0.38, pos: PHONE_POS, fwd: [-0.0767, -0.1442, 0.9866] },
};
/* Green Garden: built from CC0 Poly Haven assets and rendered by character/tools/render_garden_backdrop.py
   (35 mm lens; camera at Blender (0, −4.6, 0.98) looking down the stone path). */
const GARDEN_LENS_HALF = 18 / 35;
const GARDEN_POS: [number, number, number] = [0, 0.98, 4.6];
const GARDEN_FWD: [number, number, number] = [0.0241, -0.074, -0.997];
/** Direction towards the sun in the garden photo (from the HDRI), web space. */
export const GARDEN_SUN: [number, number, number] = [-0.2428, 0.9003, -0.3611];
export type BackdropId = "picnic" | "garden" | "rainy";
export const BACKDROPS: Record<BackdropId, { wide: PicnicShot; tall: PicnicShot }> = {
  picnic: PICNIC_SHOTS,
  garden: {
    wide: { url: "/assets/environments/garden2_backdrop_16x9.webp", aspect: 16 / 9, tanHalfV: GARDEN_LENS_HALF * (9 / 16), focusX: 0.5, pos: GARDEN_POS, fwd: GARDEN_FWD },
    tall: { url: "/assets/environments/garden2_backdrop_9x16.webp", aspect: 9 / 16, tanHalfV: GARDEN_LENS_HALF, focusX: 0.52, pos: GARDEN_POS, fwd: GARDEN_FWD },
  },
  // the same garden on a wet, overcast day (GARDEN_WEATHER=rain render_garden_backdrop.py); live rain falls in front
  rainy: {
    wide: { url: "/assets/environments/garden_rain_backdrop_16x9.webp", aspect: 16 / 9, tanHalfV: GARDEN_LENS_HALF * (9 / 16), focusX: 0.5, pos: GARDEN_POS, fwd: GARDEN_FWD },
    tall: { url: "/assets/environments/garden_rain_backdrop_9x16.webp", aspect: 9 / 16, tanHalfV: GARDEN_LENS_HALF, focusX: 0.52, pos: GARDEN_POS, fwd: GARDEN_FWD },
  },
};
/** Environments shown as a rendered photo with the live character in front. */
export const isBackdropEnv = (env: string): env is BackdropId => env in BACKDROPS;
export const backdropShotFor = (id: BackdropId, viewAspect: number): PicnicShot =>
  viewAspect < 0.85 ? BACKDROPS[id].tall : BACKDROPS[id].wide;
export const picnicShotFor = (viewAspect: number): PicnicShot => backdropShotFor("picnic", viewAspect);

/** The part of the render a viewport shows (cover-fit, never stretched). Wider screens crop top and bottom
    evenly; narrower screens crop the sides around the shot's `focusX`. All values are fractions of the render. */
export function picnicCrop(shot: PicnicShot, viewAspect: number): { x: number; y: number; w: number; h: number } {
  if (viewAspect >= shot.aspect) {
    const h = shot.aspect / viewAspect;
    return { x: 0, y: (1 - h) / 2, w: 1, h };
  }
  const w = viewAspect / shot.aspect;
  const x = Math.min(1 - w, Math.max(0, shot.focusX - w / 2));
  return { x, y: 0, w, h: 1 };
}

/** Point the camera exactly like the Blender render, showing the same crop as the backdrop. */
export function applyPicnicCamera(camera: PerspectiveCamera, viewAspect: number, id: BackdropId = "picnic"): void {
  const shot = backdropShotFor(id, viewAspect);
  const crop = picnicCrop(shot, viewAspect);
  const fov = (2 * Math.atan(shot.tanHalfV) * 180) / Math.PI;
  const fullH = 1000;
  const fullW = fullH * shot.aspect;
  const v = camera.view;
  const ox = crop.x * fullW;
  const oy = crop.y * fullH;
  const w = crop.w * fullW;
  const h = crop.h * fullH;
  const same =
    v?.enabled && Math.abs(camera.fov - fov) < 1e-4 && Math.abs(v.fullWidth - fullW) < 1e-3 &&
    Math.abs(v.offsetX - ox) < 1e-3 && Math.abs(v.offsetY - oy) < 1e-3 && Math.abs(v.width - w) < 1e-3 && Math.abs(v.height - h) < 1e-3;
  if (!same) {
    camera.fov = fov;
    camera.setViewOffset(fullW, fullH, ox, oy, w, h); // also updates the projection
  }
  camera.position.set(...shot.pos);
  camera.lookAt(shot.pos[0] + shot.fwd[0], shot.pos[1] + shot.fwd[1], shot.pos[2] + shot.fwd[2]);
}

/** Undo the picnic crop when another environment takes over the camera. */
export function clearPicnicCamera(camera: PerspectiveCamera): void {
  if (camera.view?.enabled) camera.clearViewOffset();
}

const _preloaded = new Set<string>();
export function preloadPicnicBackdrop(id: BackdropId = "picnic"): void {
  if (typeof window === "undefined") return;
  const url = backdropShotFor(id, window.innerWidth / Math.max(1, window.innerHeight)).url;
  if (_preloaded.has(url)) return; // one request per photo, however many callers ask
  _preloaded.add(url);
  const img = new Image();
  img.src = url;
}

/** Sets the rendered photo as the scene background (cover-fit) and adds a ground that only shows shadows. */
export function PicnicBackdrop({ id = "picnic" }: { id?: BackdropId }) {
  const scene = useThree((s) => s.scene);
  const size = useThree((s) => s.size);
  const aspect = size.width / Math.max(1, size.height);
  const shot = backdropShotFor(id, aspect);
  const [tex, setTex] = useState<Texture | null>(null);

  useEffect(() => {
    let live = true;
    new TextureLoader().load(shot.url, (t) => {
      if (!live) return t.dispose();
      t.colorSpace = SRGBColorSpace;
      setTex(t);
    });
    return () => {
      live = false;
    };
  }, [shot.url]);

  useEffect(() => {
    if (!tex) return;
    // the same crop as the camera (texture v runs bottom-up)
    const crop = picnicCrop(shot, aspect);
    tex.repeat.set(crop.w, crop.h);
    tex.offset.set(crop.x, 1 - crop.y - crop.h);
    tex.needsUpdate = true;
    const prev = scene.background;
    scene.background = tex;
    return () => {
      if (scene.background === tex) scene.background = prev;
    };
  }, [tex, aspect, shot, scene]);

  useEffect(() => () => tex?.dispose(), [tex]);

  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0.001, 0]} receiveShadow>
      <planeGeometry args={[30, 30]} />
      <shadowMaterial transparent opacity={0.32} depthWrite={false} />
    </mesh>
  );
}
