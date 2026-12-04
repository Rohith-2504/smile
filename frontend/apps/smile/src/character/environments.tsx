import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  LineSegments,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { StageEnv } from "./Stage";
import { GARDEN_SUN, PicnicBackdrop, PicnicRealism, preloadPicnicBackdrop } from "./picnicRealism";

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  return [c, ctx];
}

function finalizeTex(c: HTMLCanvasElement, rx = 1, ry = 1, srgb = true): CanvasTexture {
  const t = new CanvasTexture(c);
  if (srgb) t.colorSpace = SRGBColorSpace;
  if (rx !== 1 || ry !== 1) {
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
    t.repeat.set(rx, ry);
  }
  return t;
}

function createWoodPlanks(): { map: CanvasTexture; bump: CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);
  ctx.fillStyle = "#8a603f";
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = "#999";
  bctx.fillRect(0, 0, 512, 512);

  const plankH = 64;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const shade = (row * 17) % 24 - 12;
    ctx.fillStyle = `rgb(${138 + shade}, ${96 + Math.floor(shade * 0.7)}, ${63 + Math.floor(shade * 0.5)})`;
    ctx.fillRect(0, y + 2, 512, plankH - 3);
    // Fine grain lines
    for (let g = 0; g < 22; g++) {
      const gy = y + 4 + Math.random() * (plankH - 8);
      ctx.fillStyle = g % 2 === 0 ? "rgba(62,38,20,0.14)" : "rgba(215,175,135,0.09)";
      ctx.fillRect(0, gy, 512, 1.5);
      bctx.fillStyle = "rgba(70,70,70,0.22)";
      bctx.fillRect(0, gy, 512, 1.5);
    }
    // Plank seam
    ctx.fillStyle = "#3e2818";
    ctx.fillRect(0, y, 512, 2);
    bctx.fillStyle = "#222";
    bctx.fillRect(0, y, 512, 2);
    const joinX = ((row * 197 + 90) % 440) + 36;
    ctx.fillRect(joinX, y, 2, plankH);
    bctx.fillRect(joinX, y, 2, plankH);
  }
  return { map: finalizeTex(c, 4, 4, true), bump: finalizeTex(bc, 4, 4, false) };
}

function createBrickWall(): { map: CanvasTexture; bump: CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);
  ctx.fillStyle = "#d9d1c7"; // warm lime mortar
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = "#555";
  bctx.fillRect(0, 0, 512, 512);

  const rows = 16;
  const cols = 6;
  const bh = 512 / rows;
  const bw = 512 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw * 0.5;
    for (let k = -1; k <= cols; k++) {
      const x = k * bw + offset;
      const y = r * bh;
      const v = ((r * 31 + k * 17) % 26) - 13;
      // Warm artisanal painted cream-terracotta brick
      ctx.fillStyle = `rgb(${216 + v}, ${196 + v}, ${180 + Math.floor(v * 0.8)})`;
      ctx.fillRect(x + 3, y + 3, bw - 5, bh - 5);
      bctx.fillStyle = `rgb(${180 + v}, ${180 + v}, ${180 + v})`;
      bctx.fillRect(x + 3, y + 3, bw - 5, bh - 5);
    }
  }
  return { map: finalizeTex(c, 3, 2, true), bump: finalizeTex(bc, 3, 2, false) };
}

function createMarble(): CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = "#f4efe8";
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = "rgba(150, 140, 130, 0.22)";
  for (let v = 0; v < 14; v++) {
    ctx.beginPath();
    let x = Math.random() * 512;
    let y = 0;
    ctx.moveTo(x, y);
    ctx.lineWidth = 0.8 + Math.random() * 2.2;
    while (y < 512) {
      y += 24;
      x += (Math.random() - 0.45) * 34;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return finalizeTex(c, 2, 1, true);
}

function createChalkboard(): CanvasTexture {
  const [c, ctx] = makeCanvas(512, 320);
  ctx.fillStyle = "#242a28";
  ctx.fillRect(0, 0, 512, 320);
  // Subtle chalk smudge
  const grad = ctx.createRadialGradient(256, 160, 20, 256, 160, 240);
  grad.addColorStop(0, "rgba(255,255,255,0.06)");
  grad.addColorStop(1, "rgba(0,0,0,0.18)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = "rgba(235, 224, 205, 0.45)";
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 484, 292);

  ctx.fillStyle = "#f3e8d8";
  ctx.font = "italic 600 28px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText("Smile Coffee & Chai", 256, 56);

  ctx.font = "16px system-ui, sans-serif";
  ctx.textAlign = "left";
  const items = [
    ["Irani & Masala Chai", "$3.50"],
    ["South Indian Filter Coffee", "$4.00"],
    ["Iced Espresso Tonic", "$4.75"],
    ["Warm Pistachio Croissant", "$4.25"],
    ["Cardamom Rose Latte", "$4.50"],
  ];
  items.forEach(([name, price], i) => {
    const y = 108 + i * 38;
    ctx.fillStyle = "rgba(243,232,216,0.9)";
    ctx.fillText(name, 48, y);
    ctx.fillStyle = "#e8b88a";
    ctx.textAlign = "right";
    ctx.fillText(price, 464, y);
    ctx.textAlign = "left";
  });
  return finalizeTex(c, 1, 1, true);
}

function createMeadowGround(rainy: boolean): { map: CanvasTexture; bump: CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);
  ctx.fillStyle = rainy ? "#3f5b35" : "#567a42";
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = Math.random();
    if (r < 0.25) ctx.fillStyle = rainy ? "#2c4026" : "#3f5d2f";
    else if (r < 0.7) ctx.fillStyle = rainy ? "#4c6a3d" : "#678d4e";
    else if (r < 0.9) ctx.fillStyle = rainy ? "#4a4335" : "#6b5a42"; // soil fleck
    else ctx.fillStyle = rainy ? "#597b49" : "#7ca35b";
    ctx.fillRect(x, y, 2 + Math.random() * 2, 3 + Math.random() * 4);
    bctx.fillStyle = r < 0.5 ? "#555" : "#bbb";
    bctx.fillRect(x, y, 2, 3);
  }
  return { map: finalizeTex(c, 8, 8, true), bump: finalizeTex(bc, 8, 8, false) };
}

function createStoneTexture(rainy: boolean): { map: CanvasTexture; bump: CanvasTexture } {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);
  ctx.fillStyle = rainy ? "#5e6468" : "#9c9487";
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = "#888";
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const s = 1 + Math.random() * 4;
    ctx.fillStyle = Math.random() > 0.5 ? "rgba(255,255,255,0.08)" : "rgba(35,32,28,0.12)";
    ctx.fillRect(x, y, s, s);
    bctx.fillStyle = Math.random() > 0.5 ? "#aaa" : "#555";
    bctx.fillRect(x, y, s, s);
  }
  return { map: finalizeTex(c, 1, 1, true), bump: finalizeTex(bc, 1, 1, false) };
}

/* The room model's main floor ships with the wrong texture (a magazine photo) and UVs squeezed into a thin
   strip, which rendered as black-and-white streaks. Give it a warm oak plank floor with UVs projected from
   above, so planks keep their real size (one texture tile = FLOOR_TILE_M metres). */
const ROOM_FLOOR_MESH = "i2stay0009";
const FLOOR_TILE_M = 1.8;
let _oakFloor: CanvasTexture | null = null;
function createOakFloor(): CanvasTexture {
  if (_oakFloor) return _oakFloor;
  const S = 1024;
  const [c, ctx] = makeCanvas(S, S);
  const rows = 8; // planks ≈ 22 cm wide at FLOOR_TILE_M
  const h = S / rows;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let r = 0; r < rows; r++) {
    // two staggered boards per row
    const join = Math.floor(S * (0.25 + rnd() * 0.5));
    for (const [x0, x1] of [[0, join], [join, S]] as const) {
      const tone = rnd();
      const base = [176 + tone * 26, 128 + tone * 20, 86 + tone * 14];
      ctx.fillStyle = `rgb(${base[0] | 0},${base[1] | 0},${base[2] | 0})`;
      ctx.fillRect(x0, r * h, x1 - x0, h);
      // long grain streaks
      for (let g = 0; g < 70; g++) {
        const y = r * h + rnd() * h;
        const dark = rnd() > 0.45;
        ctx.strokeStyle = dark ? `rgba(92,58,32,${0.05 + rnd() * 0.12})` : `rgba(236,200,160,${0.04 + rnd() * 0.08})`;
        ctx.lineWidth = 0.6 + rnd() * 1.6;
        ctx.beginPath();
        ctx.moveTo(x0, y);
        const wob = (rnd() - 0.5) * 6;
        ctx.bezierCurveTo(x0 + (x1 - x0) * 0.33, y + wob, x0 + (x1 - x0) * 0.66, y - wob, x1, y + wob * 0.5);
        ctx.stroke();
      }
      // an occasional knot
      if (rnd() > 0.6) {
        const kx = x0 + 30 + rnd() * Math.max(1, x1 - x0 - 60);
        const ky = r * h + h * (0.3 + rnd() * 0.4);
        const grad = ctx.createRadialGradient(kx, ky, 0, kx, ky, 9);
        grad.addColorStop(0, "rgba(80,48,26,0.55)");
        grad.addColorStop(1, "rgba(80,48,26,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(kx, ky, 16, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // board end seam
      ctx.fillStyle = "rgba(70,44,24,0.55)";
      ctx.fillRect(x1 - 1.5, r * h, 1.5, h);
    }
    // long seam between rows
    ctx.fillStyle = "rgba(70,44,24,0.6)";
    ctx.fillRect(0, r * h, S, 2);
  }
  const t = finalizeTex(c, 1, 1, true);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  _oakFloor = t;
  return t;
}

/** Swap the room's broken floor for oak planks (idempotent). `root` must not be parented yet or be at the origin. */
function fixRoomFloor(root: Group): void {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || m.name !== ROOM_FLOOR_MESH || m.userData._oakFloor) return;
    m.userData._oakFloor = true;
    const geo = m.geometry.clone();
    const pos = geo.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    const v = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      uv[i * 2] = v.x / FLOOR_TILE_M;
      uv[i * 2 + 1] = v.z / FLOOR_TILE_M;
    }
    geo.setAttribute("uv", new BufferAttribute(uv, 2));
    m.geometry = geo;
    m.material = new MeshStandardMaterial({ name: "oak_floor", map: createOakFloor(), roughness: 0.5, metalness: 0, envMapIntensity: 0.6 });
    m.receiveShadow = true;
    m.castShadow = false;
  });
}

const _GLB_CACHE = new Map<string, Promise<Group | null>>();

function loadNormalizedGlb(url: string, targetSize: number | null, groundAtZero?: boolean): Promise<Group | null> {
  const key = `${url}|${targetSize ?? "raw"}|${groundAtZero ? 1 : 0}`;
  const hit = _GLB_CACHE.get(key);
  if (hit) return hit;

  const p = new Promise<Group | null>((resolve) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        const box = new Box3().setFromObject(root);
        const size = new Vector3();
        const center = new Vector3();
        box.getSize(size);
        box.getCenter(center);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const scale = targetSize ? targetSize / maxDim : 1;
        root.scale.setScalar(scale);
        if (targetSize) {
          root.position.set(-center.x * scale, groundAtZero ? -box.min.y * scale : 0, -center.z * scale);
        }
        root.traverse((obj) => {
          if ((obj as Mesh).isMesh) {
            const m = obj as Mesh;
            m.receiveShadow = true;
            m.castShadow = true;
            if (m.material && !Array.isArray(m.material)) {
              const mat = m.material as MeshStandardMaterial;
              if (mat.map) {
                mat.map.colorSpace = SRGBColorSpace;
                mat.map.wrapS = RepeatWrapping;
                mat.map.wrapT = RepeatWrapping;
              }
              if (mat.color) mat.userData._baseColor = mat.color.clone();
              mat.roughness = Math.max(mat.roughness ?? 0.72, 0.58);
            }
          }
        });
        if (url.endsWith("/room.glb")) fixRoomFloor(root);
        resolve(root);
      },
      undefined,
      () => resolve(null),
    );
  });
  _GLB_CACHE.set(key, p);
  return p;
}

let _CAFE_CACHE: { wood: { map: CanvasTexture; bump: CanvasTexture }; brick: { map: CanvasTexture; bump: CanvasTexture }; marble: CanvasTexture; chalk: CanvasTexture } | null = null;
function getCafeAssets() {
  if (!_CAFE_CACHE) {
    _CAFE_CACHE = {
      wood: createWoodPlanks(),
      brick: createBrickWall(),
      marble: createMarble(),
      chalk: createChalkboard(),
    };
  }
  return _CAFE_CACHE;
}

const _GARDEN_CACHE: Record<"dry" | "rainy", { lawn: { map: CanvasTexture; bump: CanvasTexture }; stone: { map: CanvasTexture; bump: CanvasTexture }; wood: { map: CanvasTexture; bump: CanvasTexture } } | null> = {
  dry: null,
  rainy: null,
};
function getGardenAssets(rainy: boolean) {
  const k = rainy ? "rainy" : "dry";
  if (!_GARDEN_CACHE[k]) {
    _GARDEN_CACHE[k] = {
      lawn: createMeadowGround(rainy),
      stone: createStoneTexture(rainy),
      wood: getCafeAssets().wood,
    };
  }
  return _GARDEN_CACHE[k]!;
}

/** Releases cached procedural textures and GLB scene GPU allocations safely on context loss or teardown. */
export function disposeEnvironmentCaches(): void {
  if (_CAFE_CACHE) {
    _CAFE_CACHE.wood.map.dispose();
    _CAFE_CACHE.wood.bump.dispose();
    _CAFE_CACHE.brick.map.dispose();
    _CAFE_CACHE.brick.bump.dispose();
    _CAFE_CACHE.marble.dispose();
    _CAFE_CACHE.chalk.dispose();
    _CAFE_CACHE = null;
  }
  for (const k of ["dry", "rainy"] as const) {
    const g = _GARDEN_CACHE[k];
    if (!g) continue;
    g.lawn.map.dispose();
    g.lawn.bump.dispose();
    g.stone.map.dispose();
    g.stone.bump.dispose();
    _GARDEN_CACHE[k] = null;
  }
  for (const p of _GLB_CACHE.values()) {
    void p.then((root) => {
      if (!root) return;
      root.traverse((obj) => {
        if ((obj as Mesh).isMesh) {
          const m = obj as Mesh;
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (!mat) continue;
            const sm = mat as MeshStandardMaterial;
            sm.map?.dispose();
            sm.normalMap?.dispose();
            sm.roughnessMap?.dispose();
            sm.bumpMap?.dispose();
            sm.dispose();
          }
        }
      });
    });
  }
  _GLB_CACHE.clear();
}

/** Preloads assets for a specific environment once and keeps them warm in memory. */
export async function preloadEnvironment(env: StageEnv): Promise<void> {
  if (typeof window === "undefined") return;
  if (env === "room") {
    await loadNormalizedGlb("/assets/environments/room.glb", null, false);
  } else if (env === "garden") {
    preloadPicnicBackdrop("garden");
  } else if (env === "rainy") {
    preloadPicnicBackdrop("rainy");
  } else if (env === "picnic") {
    preloadPicnicBackdrop();
  } else if (env === "cafe") {
    getCafeAssets();
  }
}

let _idlePreloaded = false;
/** Gently preloads idle environment assets after main character stage is interactive. */
export function preloadIdleEnvironments(): void {
  if (_idlePreloaded || typeof window === "undefined") return;
  _idlePreloaded = true;
  // On Data Saver or a slow connection, keep the visitor's data for what they actually open: the big room
  // model (~4 MB) is only fetched when they pick it.
  const conn = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  const thrifty = !!conn && (conn.saveData === true || /(^|-)(2g|3g)$/.test(conn.effectiveType ?? ""));
  const run = () => {
    void preloadEnvironment("picnic");
    void preloadEnvironment("garden");
    void preloadEnvironment("cafe");
    if (!thrifty) void preloadEnvironment("room");
  };
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback;
  if (ric) ric(run, { timeout: 2500 });
  else window.setTimeout(run, 1200);
}

export function GlbEnvironment({
  url,
  targetSize,
  groundAtZero,
  position,
  scale,
  tint,
  onLoaded,
}: {
  url: string;
  targetSize: number | null;
  groundAtZero?: boolean;
  position: [number, number, number];
  scale?: [number, number, number];
  tint?: string;
  onLoaded?: (root: Group) => void;
}) {
  const [sceneObj, setSceneObj] = useState<Group | null>(null);
  const loadedCb = useRef(onLoaded);
  loadedCb.current = onLoaded;
  useEffect(() => {
    if (sceneObj) loadedCb.current?.(sceneObj);
  }, [sceneObj]);

  useEffect(() => {
    let live = true;
    void loadNormalizedGlb(url, targetSize, groundAtZero).then((root) => {
      if (live) setSceneObj(root);
    });
    return () => {
      live = false;
    };
  }, [url, targetSize, groundAtZero]);

  useEffect(() => {
    if (!sceneObj) return;
    const tintColor = tint ? new Color(tint) : null;
    sceneObj.traverse((obj) => {
      if ((obj as Mesh).isMesh) {
        const m = obj as Mesh;
        if (m.material && !Array.isArray(m.material)) {
          const mat = m.material as MeshStandardMaterial;
          if (!mat.map && mat.color) {
            const base = mat.userData._baseColor as Color | undefined;
            if (base) mat.color.copy(base);
            if (tintColor) mat.color.lerp(tintColor, 0.35);
          }
        }
      }
    });
  }, [sceneObj, tint]);

  if (!sceneObj) return null;
  return (
    <group position={position} scale={scale}>
      <primitive object={sceneObj} />
    </group>
  );
}

export function CafeScene({ active = true }: { active?: boolean }) {
  const assets = useMemo(() => getCafeAssets(), []);

  return (
    <group position={[0, 0, 0]}>
      {active && (
        <>
          <pointLight position={[-3.1, 2.3, -0.5]} intensity={1.9} distance={9} color="#ffe7c2" />
          <pointLight position={[0.4, 2.7, -1.3]} intensity={1.45} distance={9} color="#fff1dc" />
        </>
      )}

      {/* Warm oak plank floor flush at y = 0.000 */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[14, 12]} />
        <meshStandardMaterial map={assets.wood.map} bumpMap={assets.wood.bump} bumpScale={0.015} roughness={0.65} />
      </mesh>

      {/* Cozy brick back wall & timber wainscoting */}
      <mesh position={[0, 2.1, -3.4]} receiveShadow>
        <boxGeometry args={[12, 4.2, 0.16]} />
        <meshStandardMaterial map={assets.brick.map} bumpMap={assets.brick.bump} bumpScale={0.025} roughness={0.88} />
      </mesh>
      <mesh position={[0, 0.55, -3.3]} receiveShadow>
        <boxGeometry args={[12, 1.1, 0.06]} />
        <meshStandardMaterial map={assets.wood.map} color="#7c563a" roughness={0.7} />
      </mesh>
      {/* Molding rail & warm baseboard trim */}
      <mesh position={[0, 1.12, -3.28]} receiveShadow>
        <boxGeometry args={[12, 0.05, 0.08]} />
        <meshStandardMaterial color="#593c28" roughness={0.62} />
      </mesh>

      {/* Left sunlit window wall with mullion frame */}
      <mesh position={[-4.2, 2.1, -0.4]} rotation-y={Math.PI / 2} receiveShadow>
        <boxGeometry args={[7, 4.2, 0.16]} />
        <meshStandardMaterial color="#efe4d6" roughness={0.9} />
      </mesh>
      <mesh position={[-4.08, 1.9, -1.1]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[2.2, 2.0]} />
        <meshBasicMaterial color="#fff3dc" />
      </mesh>
      {/* Dark bronze window mullions */}
      <mesh position={[-4.06, 1.9, -1.1]} rotation-y={Math.PI / 2}>
        <boxGeometry args={[0.04, 2.04, 0.03]} />
        <meshStandardMaterial color="#3c2c22" roughness={0.5} />
      </mesh>
      <mesh position={[-4.06, 1.9, -1.1]} rotation-y={Math.PI / 2}>
        <boxGeometry args={[2.24, 0.04, 0.03]} />
        <meshStandardMaterial color="#3c2c22" roughness={0.5} />
      </mesh>

      {/* Hand-lettered chalkboard menu */}
      <group position={[0, 2.35, -3.29]}>
        <mesh castShadow>
          <boxGeometry args={[2.32, 1.46, 0.05]} />
          <meshStandardMaterial color="#593c28" roughness={0.65} />
        </mesh>
        <mesh position={[0, 0, 0.03]}>
          <planeGeometry args={[2.16, 1.3]} />
          <meshStandardMaterial map={assets.chalk} roughness={0.85} />
        </mesh>
      </group>

      {/* Floating walnut back shelf + coffee jars */}
      <mesh position={[0, 1.42, -3.12]} castShadow receiveShadow>
        <boxGeometry args={[3.4, 0.05, 0.34]} />
        <meshStandardMaterial color="#6a462c" roughness={0.6} />
      </mesh>
      {[-1.1, -0.65, -0.25, 0.35, 0.8, 1.2].map((x, idx) => (
        <mesh key={idx} position={[x, 1.57, -3.12]} castShadow>
          <cylinderGeometry args={[0.075, 0.075, 0.24, 16]} />
          <meshStandardMaterial
            color={idx % 2 === 0 ? "#c89b6e" : "#4b382c"}
            roughness={0.34}
            metalness={0.08}
          />
        </mesh>
      ))}

      {/* Artisan fluted walnut & Carrara marble espresso counter */}
      <group position={[0, 0, -2.25]}>
        <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.9, 1.0, 0.72]} />
          <meshStandardMaterial color="#68452c" roughness={0.7} />
        </mesh>
        {/* Brass kick-plate */}
        <mesh position={[0, 0.04, 0.365]}>
          <boxGeometry args={[3.92, 0.08, 0.02]} />
          <meshStandardMaterial color="#8f7248" metalness={0.65} roughness={0.35} />
        </mesh>
        {/* Fluted wooden slats along front apron */}
        {Array.from({ length: 24 }, (_, i) => -1.84 + i * 0.16).map((x, i) => (
          <mesh key={i} position={[x, 0.52, 0.37]} castShadow>
            <boxGeometry args={[0.06, 0.92, 0.03]} />
            <meshStandardMaterial color="#83593a" roughness={0.65} />
          </mesh>
        ))}
        {/* Thick Carrara marble countertop */}
        <mesh position={[0, 1.035, 0]} castShadow receiveShadow>
          <boxGeometry args={[4.06, 0.07, 0.84]} />
          <meshStandardMaterial map={assets.marble} roughness={0.22} metalness={0.05} />
        </mesh>
        {/* Brushed steel espresso machine */}
        <group position={[-0.95, 1.07, -0.05]}>
          <mesh position={[0, 0.24, 0]} castShadow>
            <boxGeometry args={[0.68, 0.48, 0.42]} />
            <meshStandardMaterial color="#3c3734" metalness={0.75} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.18, 0.22]}>
            <boxGeometry args={[0.56, 0.18, 0.04]} />
            <meshStandardMaterial color="#c8c2ba" metalness={0.85} roughness={0.2} />
          </mesh>
          {[-0.14, 0.14].map((gx) => (
            <mesh key={gx} position={[gx, 0.08, 0.24]} castShadow>
              <cylinderGeometry args={[0.045, 0.04, 0.08, 12]} />
              <meshStandardMaterial color="#f8f2ea" roughness={0.25} />
            </mesh>
          ))}
        </group>
        {/* Brass pour-over kettle & ceramic cups */}
        <group position={[0.15, 1.07, 0.05]}>
          <mesh position={[0, 0.08, 0]} castShadow>
            <cylinderGeometry args={[0.055, 0.075, 0.16, 16]} />
            <meshStandardMaterial color="#b98b4e" metalness={0.75} roughness={0.26} />
          </mesh>
        </group>
        {/* Golden pastries under glass cloche dome */}
        <group position={[0.85, 1.07, 0.08]}>
          <mesh position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.24, 0.24, 0.04, 24]} />
            <meshStandardMaterial color="#e8dfd4" roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.09, 0]}>
            <sphereGeometry args={[0.09, 12, 10]} />
            <meshStandardMaterial color="#c9843e" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.14, 0]}>
            <sphereGeometry args={[0.21, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
            <meshStandardMaterial color="#ffffff" transparent opacity={0.25} roughness={0.08} metalness={0.1} />
          </mesh>
        </group>
      </group>

      {/* Warm brass & opal-glass globe pendant lamps */}
      {[-1.15, 0, 1.15].map((x) => (
        <group key={x} position={[x, 2.8, -2.1]}>
          <mesh position={[0, 0.5, 0]}>
            <cylinderGeometry args={[0.01, 0.01, 1.0, 8]} />
            <meshStandardMaterial color="#2a2420" />
          </mesh>
          <mesh position={[0, 0.08, 0]}>
            <cylinderGeometry args={[0.035, 0.045, 0.09, 14]} />
            <meshStandardMaterial color="#c89a56" metalness={0.75} roughness={0.25} />
          </mesh>
          <mesh position={[0, -0.06, 0]}>
            <sphereGeometry args={[0.14, 20, 20]} />
            <meshStandardMaterial color="#fff4df" emissive="#ffd59e" emissiveIntensity={0.95} roughness={0.2} />
          </mesh>
          {active && <pointLight position={[0, -0.25, 0]} intensity={0.9} distance={5} color="#ffd7a3" />}
        </group>
      ))}

      {/* Marble bistro tables + grounded dark walnut & brass cafe stools on left & right (leaving center clear) */}
      {[-1.95, 1.95].map((tx) => (
        <group key={tx} position={[tx, 0, -0.65]}>
          <mesh position={[0, 0.02, 0]} receiveShadow>
            <cylinderGeometry args={[0.24, 0.26, 0.04, 20]} />
            <meshStandardMaterial color="#2f2a27" metalness={0.5} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.39, 0]} castShadow>
            <cylinderGeometry args={[0.035, 0.04, 0.74, 12]} />
            <meshStandardMaterial color="#2f2a27" metalness={0.5} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.77, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.42, 0.42, 0.04, 28]} />
            <meshStandardMaterial map={assets.marble} roughness={0.22} />
          </mesh>
          <mesh position={[tx < 0 ? 0.14 : -0.14, 0.84, 0.05]} castShadow>
            <cylinderGeometry args={[0.045, 0.038, 0.1, 14]} />
            <meshStandardMaterial color="#f9f3eb" roughness={0.25} />
          </mesh>
          {/* Paired cafe stool tucked cleanly outside the table */}
          <group position={[tx < 0 ? -0.48 : 0.48, 0, 0.1]}>
            <mesh position={[0, 0.02, 0]} receiveShadow>
              <cylinderGeometry args={[0.15, 0.17, 0.03, 18]} />
              <meshStandardMaterial color="#2a2523" metalness={0.45} roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.25, 0]} castShadow>
              <cylinderGeometry args={[0.026, 0.03, 0.45, 12]} />
              <meshStandardMaterial color="#2a2523" metalness={0.45} roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.49, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.17, 0.16, 0.045, 22]} />
              <meshStandardMaterial map={assets.wood.map} color="#6b442a" roughness={0.58} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
}

const _GRASS_M = new Matrix4();
const _GRASS_R = new Matrix4();
const _GRASS_S = new Matrix4();

function GrassTufts({ rainy, animate }: { rainy: boolean; animate: boolean }) {
  const ref = useRef<InstancedMesh>(null);
  const count = 720;

  const { geo, baseTransforms } = useMemo(() => {
    const g = new BufferGeometry();
    const verts = new Float32Array([
      -0.025, 0, 0,
       0.025, 0, 0,
       0.014, 0.16, 0.015,
      -0.014, 0.16, 0.015,
       0.0, 0.32, 0.04,
    ]);
    g.setAttribute("position", new BufferAttribute(verts, 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4]);
    g.computeVertexNormals();

    const list: { x: number; z: number; rotY: number; scaleY: number }[] = [];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const rad = 0.75 + Math.random() * 5.2;
      const x = Math.cos(angle) * rad;
      const z = Math.sin(angle) * rad - 1.2;
      if (Math.abs(x) < 0.6 && z > -2.2 && z < 0.9) continue;
      list.push({ x, z, rotY: Math.random() * Math.PI, scaleY: 0.65 + Math.random() * 0.85 });
    }
    return { geo: g, baseTransforms: list };
  }, []);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = 0; i < baseTransforms.length; i++) {
      const b = baseTransforms[i];
      _GRASS_M.makeTranslation(b.x, 0, b.z);
      _GRASS_R.makeRotationY(b.rotY);
      _GRASS_S.makeScale(1, b.scaleY, 1);
      _GRASS_M.multiply(_GRASS_R).multiply(_GRASS_S);
      mesh.setMatrixAt(i, _GRASS_M);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [baseTransforms]);

  useEffect(() => () => geo.dispose(), [geo]);

  useFrame(({ clock }) => {
    if (!animate) return;
    const mesh = ref.current;
    if (!mesh) return;
    const t = clock.getElapsedTime();
    for (let i = 0; i < baseTransforms.length; i++) {
      const b = baseTransforms[i];
      const sway = Math.sin(t * (rainy ? 1.25 : 0.75) + b.x * 0.8 + b.z * 0.6) * (rainy ? 0.045 : 0.028);
      _GRASS_M.makeTranslation(b.x, 0, b.z);
      _GRASS_R.makeRotationY(b.rotY + sway);
      _GRASS_S.makeScale(1, b.scaleY, 1);
      _GRASS_M.multiply(_GRASS_R).multiply(_GRASS_S);
      mesh.setMatrixAt(i, _GRASS_M);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[geo, undefined, baseTransforms.length]} receiveShadow>
      <meshStandardMaterial color={rainy ? "#3a5c32" : "#56823e"} roughness={rainy ? 0.45 : 0.82} side={DoubleSide} />
    </instancedMesh>
  );
}

function RainStreaks({ animate }: { animate: boolean }) {
  const ref = useRef<LineSegments>(null);
  const count = 900;
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    const pos = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 10;
      const y = Math.random() * 6.5;
      const z = (Math.random() - 0.5) * 8 - 0.5;
      const streak = 0.18 + Math.random() * 0.12;
      pos[i * 6] = x;
      pos[i * 6 + 1] = y;
      pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x - 0.018;
      pos[i * 6 + 4] = y + streak;
      pos[i * 6 + 5] = z;
    }
    g.setAttribute("position", new BufferAttribute(pos, 3));
    return g;
  }, []);

  useEffect(() => () => geo.dispose(), [geo]);

  useFrame((_, dt) => {
    if (!animate) return;
    const lines = ref.current;
    if (!lines) return;
    const attr = lines.geometry.getAttribute("position") as BufferAttribute;
    const arr = attr.array as Float32Array;
    const fall = Math.min(dt, 0.05) * 6.8;
    const wind = -Math.min(dt, 0.05) * 0.35;
    for (let i = 0; i < count; i++) {
      arr[i * 6] += wind;
      arr[i * 6 + 3] += wind;
      arr[i * 6 + 1] -= fall;
      arr[i * 6 + 4] -= fall;
      if (arr[i * 6 + 1] < 0) {
        const len = arr[i * 6 + 4] - arr[i * 6 + 1];
        const x = (Math.random() - 0.5) * 10;
        arr[i * 6] = x;
        arr[i * 6 + 3] = x - 0.018;
        arr[i * 6 + 1] = 6.5;
        arr[i * 6 + 4] = 6.5 + len;
      }
    }
    attr.needsUpdate = true;
  });

  return (
    <lineSegments ref={ref} geometry={geo}>
      <lineBasicMaterial color="#e4eef8" transparent opacity={0.55} />
    </lineSegments>
  );
}

export function GardenScene({ rainy, animate = true, active = true }: { rainy: boolean; animate?: boolean; active?: boolean }) {
  const assets = useMemo(() => getGardenAssets(rainy), [rainy]);

  return (
    <group position={[0, 0, 0]}>
      {/* Textured lush meadow lawn seated softly below pathway flagstones */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.015, -1]} receiveShadow>
        <circleGeometry args={[14, 64]} />
        <meshStandardMaterial
          map={assets.lawn.map}
          bumpMap={assets.lawn.bump}
          bumpScale={0.03}
          roughness={rainy ? 0.38 : 0.92}
          metalness={rainy ? 0.12 : 0}
        />
      </mesh>

      {/* Swaying 3D grass blades (paused when offscreen or motion reduced) */}
      <GrassTufts rainy={rainy} animate={animate && active} />

      {/* Natural slate flagstone courtyard stones flush at y = 0.000 */}
      {[
        [-0.36, -0.009, -0.45, 0.78, 0.56, 0.12],
        [0.32, -0.009, -0.56, 0.62, 0.48, -0.16],
        [-0.14, -0.009, 0.25, 0.52, 0.40, 0.18],
        [-0.22, -0.009, -1.25, 0.48, 0.38, -0.2],
        [0.18, -0.009, -1.92, 0.5, 0.36, 0.26],
      ].map(([x, y, z, rx, rz, rot], i) => (
        <mesh key={i} position={[x, y, z]} rotation-y={rot} scale={[rx, 1, rz]} receiveShadow>
          <cylinderGeometry args={[1, 1.04, 0.018, 11]} />
          <meshStandardMaterial
            map={assets.stone.map}
            bumpMap={assets.stone.bump}
            bumpScale={0.018}
            roughness={rainy ? 0.16 : 0.86}
            metalness={rainy ? 0.2 : 0.02}
          />
        </mesh>
      ))}

      {/* Rain puddles glistening cleanly beside (never underneath) Boss's standing path */}
      {rainy &&
        [
          [-0.95, -0.005, 0.34, 0.4],
          [-1.12, -0.005, -0.82, 0.35],
          [1.15, -0.005, -1.25, 0.44],
        ].map(([x, y, z, r], i) => (
          <mesh key={i} rotation-x={-Math.PI / 2} position={[x, y, z]} receiveShadow>
            <circleGeometry args={[r, 24]} />
            <meshStandardMaterial color="#6f8da8" roughness={0.05} metalness={0.5} transparent opacity={0.72} />
          </mesh>
        ))}

      {/* Low timber & fieldstone courtyard fence in background */}
      <group position={[0, 0, -4.1]}>
        <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
          <boxGeometry args={[12, 0.56, 0.38]} />
          <meshStandardMaterial map={assets.stone.map} bumpMap={assets.stone.bump} roughness={0.92} />
        </mesh>
        {[-4, -2.4, -0.8, 0.8, 2.4, 4].map((x) => (
          <mesh key={x} position={[x, 0.85, 0]} castShadow>
            <boxGeometry args={[0.1, 1.15, 0.1]} />
            <meshStandardMaterial map={assets.wood.map} color="#6b4e38" roughness={0.85} />
          </mesh>
        ))}
        <mesh position={[0, 1.25, 0]} castShadow>
          <boxGeometry args={[10, 0.08, 0.07]} />
          <meshStandardMaterial map={assets.wood.map} color="#6b4e38" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.92, 0]} castShadow>
          <boxGeometry args={[10, 0.08, 0.07]} />
          <meshStandardMaterial map={assets.wood.map} color="#6b4e38" roughness={0.85} />
        </mesh>
      </group>

      {/* Slatted oak & wrought-iron garden bench behind left */}
      <group position={[-1.85, 0, -2.1]} rotation-y={0.38}>
        {[-0.14, 0, 0.14].map((zOff) => (
          <mesh key={zOff} position={[0, 0.44, zOff]} castShadow receiveShadow>
            <boxGeometry args={[1.45, 0.04, 0.11]} />
            <meshStandardMaterial map={assets.wood.map} color="#8a5e3d" roughness={0.78} />
          </mesh>
        ))}
        {[0.65, 0.82].map((yOff) => (
          <mesh key={yOff} position={[0, yOff, -0.22]} rotation-x={-0.12} castShadow>
            <boxGeometry args={[1.45, 0.12, 0.035]} />
            <meshStandardMaterial map={assets.wood.map} color="#8a5e3d" roughness={0.78} />
          </mesh>
        ))}
        {[-0.6, 0.6].map((xOff) => (
          <mesh key={xOff} position={[xOff, 0.36, -0.02]} castShadow>
            <boxGeometry args={[0.055, 0.72, 0.44]} />
            <meshStandardMaterial color="#2a2b29" metalness={0.5} roughness={0.45} />
          </mesh>
        ))}
      </group>

      {/* Warm bronze garden lantern */}
      <group position={[-1.05, 0, -2.2]}>
        <mesh position={[0, 0.4, 0]} castShadow>
          <cylinderGeometry args={[0.035, 0.055, 0.8, 12]} />
          <meshStandardMaterial color="#2b2825" metalness={0.5} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.88, 0]}>
          <cylinderGeometry args={[0.09, 0.07, 0.18, 6]} />
          <meshStandardMaterial color="#ffe5b4" emissive="#ffb964" emissiveIntensity={rainy ? 1.5 : 0.45} roughness={0.25} />
        </mesh>
        {active && <pointLight position={[0, 0.9, 0]} intensity={rainy ? 1.4 : 0.4} distance={5} color="#ffc982" />}
      </group>

      {/* Real 3D Japanese Walnut Tree from B:\smile\character\environments\garden */}
      <GlbEnvironment
        url="/assets/environments/garden.glb"
        targetSize={5.2}
        groundAtZero
        position={[1.7, 0, -2.45]}
        tint={rainy ? "#4d6b47" : undefined}
      />

      {rainy && active && <RainStreaks animate={animate} />}
    </group>
  );
}

/** Keeps previously visited environments warm in GPU memory (`visible` toggle), preventing reloads and flicker. */
export function EnvironmentScene({ environment, animate = true }: { environment: StageEnv; animate?: boolean }) {
  const [visited, setVisited] = useState<Set<string>>(() => new Set([environment]));

  useEffect(() => {
    const key = environment === "rainy" ? "garden" : environment;
    setVisited((prev) => {
      if (prev.has(key) && prev.has(environment)) return prev;
      const next = new Set(prev);
      next.add(key);
      next.add(environment);
      return next;
    });
  }, [environment]);

  const showRoom = environment === "room";
  const showCafe = environment === "cafe";
  const showPhotoGarden = environment === "garden";
  const showPicnic = environment === "picnic";
  const showRainy = environment === "rainy";

  return (
    <>
      {visited.has("room") && (
        <group visible={showRoom}>
          {showRoom && (
            <>
              <pointLight position={[0.42, 3.0, -1.0]} intensity={2.2} distance={10} color="#fff1dc" />
              <pointLight position={[-0.6, 2.2, 1.8]} intensity={1.45} distance={9} color="#fff7ec" />
            </>
          )}
          <GlbEnvironment url="/assets/environments/room.glb" targetSize={null} position={[0.42, -0.01, -1.75]} />
        </group>
      )}
      {(visited.has("cafe") || showCafe) && (
        <group visible={showCafe}>
          <CafeScene active={showCafe} />
        </group>
      )}
      {showPicnic && (
        <group>
          {/* the glade is a photo rendered in Blender (fast + realistic); the character is live in front of it */}
          <PicnicBackdrop />
          <PicnicRealism root={null} dome={false} />
          <hemisphereLight args={["#e6f3ff", "#5d7a3c", 0.22]} />
        </group>
      )}
      {showPhotoGarden && (
        <group>
          {/* photoreal garden rendered in Blender from CC0 Poly Haven assets; the character is live in front */}
          <PicnicBackdrop id="garden" />
          <PicnicRealism root={null} dome={false} sunDir={GARDEN_SUN} focus={[0.2, 0, 0.55]} />
          <hemisphereLight args={["#e3f1ff", "#56763a", 0.24]} />
        </group>
      )}
      {showRainy && (
        <group>
          {/* the same garden on a wet, overcast day; the light is soft and cool, and rain falls in front */}
          <PicnicBackdrop id="rainy" />
          <PicnicRealism root={null} dome={false} sunDir={[-0.15, 1, -0.25]} focus={[0.2, 0, 0.55]} sunIntensity={0.9} sunColor="#dfe8f2" softness={14} envIntensity={0.26} />
          <hemisphereLight args={["#c9d6e3", "#46553f", 0.32]} />
          <RainStreaks animate={animate} />
        </group>
      )}
    </>
  );
}
