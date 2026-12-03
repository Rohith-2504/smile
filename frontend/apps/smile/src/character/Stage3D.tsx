import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  PMREMGenerator,
  PerspectiveCamera,
  Plane,
  Points,
  Raycaster,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  type Bone,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { FOV, fitFrame, measureClipBounds, measurePads, regionBox, type CharacterInstance, type Pads, type Region } from "@smile/character-engine";
import { track } from "../lib/analytics";
import { Portrait, type Framing, type Part, type StageEnv } from "./Stage";

/** The 3D part of the stage (three.js + R3F). Loaded on demand, only when Maverick can actually be shown. */
const DEG = Math.PI / 180;

interface Look {
  point: Vector3 | null;
}

function Character({ instance, look, onPart }: { instance: CharacterInstance; look: MutableRefObject<Look>; onPart?: (p: Part) => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const last = useRef(0);
  const bones = useRef<{ head?: Bone; hands: Bone[] }>({ hands: [] });
  useEffect(() => instance.attachRenderer(gl), [gl, instance]);
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.5;
    const b: { head?: Bone; hands: Bone[] } = { hands: [] };
    instance.root.traverse((o) => {
      if (!(o as Bone).isBone) return;
      if (!b.head && /(^|_)head$/i.test(o.name)) b.head = o as Bone;
      if (/(^|_)(l|r)_hand$|^(left|right)hand$/i.test(o.name)) b.hands.push(o as Bone);
    });
    bones.current = b;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, instance]);
  useFrame((_, dt) => {
    instance.setLookTarget(look.current.point ?? camera.position); // he looks at the visitor, or toward the pointer
    instance.update(Math.min(dt, 0.1));
  });

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const now = performance.now();
    if (!onPart || now - last.current < 1200) return; // no button-mashing animations
    last.current = now;
    const p = e.point;
    const v = new Vector3();
    const head = bones.current.head;
    if (head && head.getWorldPosition(v).distanceTo(p) < 0.2) return onPart("head");
    if (bones.current.hands.some((h) => h.getWorldPosition(v).distanceTo(p) < 0.17)) return onPart("hand");
    onPart("outfit");
  };
  return <primitive object={instance.stage} onClick={click} />;
}

/** Fits the camera to Maverick's real (animated) bounds for the current canvas size. No zoom, no cropping. */
function Framer({ instance, framing }: { instance: CharacterInstance; framing: Framing }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const st = useRef({ bones: [] as Bone[], pads: null as Pads | null, clips: new Map<string, Box3>(), box: new Box3(), smooth: new Box3(), dist: 4, target: new Vector3(0, 0.9, 0), first: true });
  useEffect(() => {
    const s = st.current;
    s.bones = [];
    instance.root.traverse((o) => {
      if ((o as Bone).isBone) s.bones.push(o as Bone);
    });
    s.pads = null;
    s.first = true;
  }, [instance]);
  useEffect(() => {
    st.current.smooth.makeEmpty();
  }, [framing]);
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__stage = { camera, st: st.current };
  }, [camera]);
  useFrame((_, rawDt) => {
    const s = st.current;
    const dt = Math.min(rawDt, 0.1);
    // the canvas can be 0×0 on its first frame (layout still settling): never solve a camera from that
    if (size.width < 2 || size.height < 2) return;
    if (!s.pads || !Number.isFinite(s.pads.top) || !Number.isFinite(s.pads.bottom)) {
      s.pads = measurePads(instance.root, s.bones);
      s.clips = measureClipBounds(instance, s.bones, s.pads);
    }
    const region: Region = framing === "upper" ? "toWaist" : "all";
    regionBox(instance.root, s.bones, s.pads, region, s.box);
    const cb = region === "all" ? s.clips.get(instance.animation.current) : undefined;
    if (cb) s.box.union(cb);
    if (s.smooth.isEmpty()) s.smooth.copy(s.box);
    else {
      const a = s.smooth, b = s.box, grow = 1 - Math.exp(-dt * 12), shrink = 1 - Math.exp(-dt * 1.2);
      a.min.set(a.min.x + (b.min.x - a.min.x) * (b.min.x < a.min.x ? grow : shrink), a.min.y + (b.min.y - a.min.y) * (b.min.y < a.min.y ? grow : shrink), a.min.z + (b.min.z - a.min.z) * (b.min.z < a.min.z ? grow : shrink));
      a.max.set(a.max.x + (b.max.x - a.max.x) * (b.max.x > a.max.x ? grow : shrink), a.max.y + (b.max.y - a.max.y) * (b.max.y > a.max.y ? grow : shrink), a.max.z + (b.max.z - a.max.z) * (b.max.z > a.max.z ? grow : shrink));
    }
    const az = 8 * DEG, el = 4 * DEG;
    const dir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    if (!Number.isFinite(s.smooth.min.y) || !Number.isFinite(s.smooth.max.y)) {
      s.smooth.makeEmpty();
      return;
    }
    const fit = fitFrame(s.smooth, dir, size.width / Math.max(1, size.height), framing === "upper" ? 0.06 : 0.22);
    if (!Number.isFinite(fit.dist) || !Number.isFinite(fit.center.y)) return;
    const k = s.first ? 1 : 1 - Math.exp(-dt * 4);
    s.dist += (fit.dist - s.dist) * k;
    s.target.lerp(fit.center, k);
    s.first = false;
    camera.position.copy(s.target).addScaledVector(dir, s.dist);
    camera.lookAt(s.target);
  });
  return null;
}

/** Pointer → a point in front of Maverick for his eyes and head to follow (pointer devices only). */
function PointerLook({ look, enabled }: { look: MutableRefObject<Look>; enabled: boolean }) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const el = gl.domElement;
    const ray = new Raycaster();
    const plane = new Plane(new Vector3(0, 0, 1), -0.45); // z = 0.45 m, just in front of his face
    const ndc = new Vector2();
    const hit = new Vector3();
    const move = (e: PointerEvent) => {
      if (!enabled || e.pointerType === "touch") return;
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(plane, hit)) look.current.point = hit.clone();
    };
    const leave = () => (look.current.point = null);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      look.current.point = null;
    };
  }, [camera, gl, enabled, look]);
  return null;
}


function GlbEnvironment({
  url,
  targetSize,
  groundAtZero,
  position,
  tint,
}: {
  url: string;
  targetSize: number | null;
  groundAtZero?: boolean;
  position: [number, number, number];
  tint?: string;
}) {
  const [sceneObj, setSceneObj] = useState<Group | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(
      url,
      (gltf) => {
        if (cancelled) return;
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
        const tintColor = tint ? new Color(tint) : null;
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
              } else if (tintColor && mat.color) {
                mat.color.lerp(tintColor, 0.35);
              }
              mat.roughness = Math.max(mat.roughness ?? 0.72, 0.55);
            }
          }
        });
        setSceneObj(root);
      },
      undefined,
      () => {
        if (!cancelled) setSceneObj(null);
      },
    );
    return () => {
      cancelled = true;
      setSceneObj((prev) => {
        prev?.traverse((o) => {
          if ((o as Mesh).isMesh) {
            (o as Mesh).geometry?.dispose();
          }
        });
        return null;
      });
    };
  }, [url, targetSize, groundAtZero, tint]);

  if (!sceneObj) return null;
  return (
    <group position={position}>
      <primitive object={sceneObj} />
    </group>
  );
}

function useCafeTextures() {
  const [tex, setTex] = useState<Record<string, Texture>>({});
  useEffect(() => {
    let cancelled = false;
    const loader = new TextureLoader();
    const entries: [string, string, boolean][] = [
      ["floor", "/assets/environments/cafe_tex/floor material.png", true],
      ["wall1", "/assets/environments/cafe_tex/wall1.png", true],
      ["wall2", "/assets/environments/cafe_tex/wall2.png", true],
      ["foods", "/assets/environments/cafe_tex/foods.png", false],
      ["drinks", "/assets/environments/cafe_tex/drinks.png", false],
      ["jars", "/assets/environments/cafe_tex/jar skins.png", false],
      ["leather", "/assets/environments/cafe_tex/grey leather (adobe stock).jpg", true],
    ];
    const loaded: Record<string, Texture> = {};
    let pending = entries.length;
    for (const [k, url, repeat] of entries) {
      loader.load(
        url,
        (t) => {
          if (cancelled) {
            t.dispose();
            return;
          }
          t.colorSpace = SRGBColorSpace;
          if (repeat) {
            t.wrapS = RepeatWrapping;
            t.wrapT = RepeatWrapping;
            t.repeat.set(k === "floor" ? 4 : 2, k === "floor" ? 4 : 1);
          }
          loaded[k] = t;
          pending -= 1;
          if (pending === 0) setTex({ ...loaded });
        },
        undefined,
        () => {
          pending -= 1;
          if (pending === 0 && !cancelled) setTex({ ...loaded });
        },
      );
    }
    return () => {
      cancelled = true;
      Object.values(loaded).forEach((t) => t.dispose());
    };
  }, []);
  return tex;
}

function CafeEnvironment() {
  const tex = useCafeTextures();
  return (
    <group position={[0, -0.02, -1.6]}>
      {/* Textured café floor */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.002, 1.0]} receiveShadow>
        <planeGeometry args={[11, 9]} />
        <meshStandardMaterial map={tex.floor ?? null} color={tex.floor ? "#ffffff" : "#c8a98a"} roughness={0.78} />
      </mesh>
      {/* Back café wall & side walls with extracted wall textures */}
      <mesh position={[0, 2.0, -2.0]} receiveShadow>
        <boxGeometry args={[10, 4.2, 0.16]} />
        <meshStandardMaterial map={tex.wall1 ?? null} color={tex.wall1 ? "#f7eee5" : "#ead8c7"} roughness={0.85} />
      </mesh>
      <mesh position={[-3.8, 2.0, 0.5]} rotation-y={Math.PI / 2} receiveShadow>
        <boxGeometry args={[6, 4.2, 0.16]} />
        <meshStandardMaterial map={tex.wall2 ?? null} color={tex.wall2 ? "#f7eee5" : "#e3ceb8"} roughness={0.85} />
      </mesh>
      {/* Espresso counter */}
      <mesh position={[0, 0.52, -0.95]} castShadow receiveShadow>
        <boxGeometry args={[3.9, 1.04, 0.72]} />
        <meshStandardMaterial map={tex.leather ?? null} color={tex.leather ? "#d8c8b8" : "#785741"} roughness={0.68} />
      </mesh>
      <mesh position={[0, 1.07, -0.95]} castShadow receiveShadow>
        <boxGeometry args={[4.05, 0.07, 0.82]} />
        <meshStandardMaterial color="#f8f1e9" roughness={0.28} metalness={0.05} />
      </mesh>
      {/* Menu boards & display panels with real foods/drinks art */}
      <mesh position={[-0.9, 2.25, -1.9]}>
        <planeGeometry args={[1.5, 0.95]} />
        <meshStandardMaterial map={tex.drinks ?? null} color={tex.drinks ? "#ffffff" : "#3a312e"} roughness={0.45} />
      </mesh>
      <mesh position={[0.9, 2.25, -1.9]}>
        <planeGeometry args={[1.5, 0.95]} />
        <meshStandardMaterial map={tex.foods ?? null} color={tex.foods ? "#ffffff" : "#3a312e"} roughness={0.45} />
      </mesh>
      {/* Espresso machine + coffee jars on counter */}
      <mesh position={[-0.95, 1.35, -0.95]} castShadow>
        <boxGeometry args={[0.62, 0.5, 0.42]} />
        <meshStandardMaterial color="#3c3532" metalness={0.55} roughness={0.3} />
      </mesh>
      {[0.25, 0.55, 0.85].map((x, idx) => (
        <mesh key={idx} position={[x, 1.24, -0.92]} castShadow>
          <cylinderGeometry args={[0.085, 0.085, 0.28, 16]} />
          <meshStandardMaterial map={tex.jars ?? null} color={tex.jars ? "#ffffff" : "#e8d6c2"} roughness={0.25} />
        </mesh>
      ))}
      {/* Warm pendant lights */}
      {[-1.2, 0, 1.2].map((x) => (
        <group key={x} position={[x, 2.75, -0.9]}>
          <mesh>
            <coneGeometry args={[0.17, 0.22, 20]} />
            <meshStandardMaterial color="#c97f4d" roughness={0.35} metalness={0.25} />
          </mesh>
          <pointLight position={[0, -0.2, 0]} intensity={0.75} distance={5} color="#ffd7a8" />
        </group>
      ))}
      {/* Bistro side table + leather stools */}
      <group position={[-1.75, 0, 0.4]}>
        <mesh position={[0, 0.38, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.06, 0.76, 12]} />
          <meshStandardMaterial color="#3c3532" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.77, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.42, 0.42, 0.04, 24]} />
          <meshStandardMaterial color="#b98f69" roughness={0.55} />
        </mesh>
      </group>
      {[-0.8, 0.4, 1.3].map((x) => (
        <group key={x} position={[x, 0, -0.28]}>
          <mesh position={[0, 0.35, 0]} castShadow>
            <cylinderGeometry args={[0.035, 0.04, 0.7, 10]} />
            <meshStandardMaterial color="#3c3532" />
          </mesh>
          <mesh position={[0, 0.71, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.16, 0.07, 16]} />
            <meshStandardMaterial map={tex.leather ?? null} color={tex.leather ? "#9b8c80" : "#6c5f56"} roughness={0.65} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function GardenEnvironment() {
  return (
    <group position={[0, -0.02, 0]}>
      {/* Warm meadow lawn */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow>
        <circleGeometry args={[10, 64]} />
        <meshStandardMaterial color="#779f5d" roughness={0.95} />
      </mesh>
      {/* Stone courtyard path under Maverick */}
      {[
        [0, 0.008, 0.35, 0.55],
        [-0.25, 0.008, -0.55, 0.42],
        [0.2, 0.008, -1.25, 0.4],
        [-0.1, 0.008, -1.95, 0.38],
      ].map(([x, y, z, r], i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} position={[x, y, z]} receiveShadow>
          <circleGeometry args={[r, 20]} />
          <meshStandardMaterial color="#c9c2b2" roughness={0.9} />
        </mesh>
      ))}
      {/* Wooden garden bench behind left */}
      <group position={[-1.7, 0, -2.0]} rotation-y={0.35}>
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.4, 0.08, 0.48]} />
          <meshStandardMaterial color="#8f6343" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.72, -0.2]} castShadow>
          <boxGeometry args={[1.4, 0.38, 0.06]} />
          <meshStandardMaterial color="#7d5336" roughness={0.8} />
        </mesh>
        <mesh position={[-0.55, 0.21, 0]} castShadow>
          <boxGeometry args={[0.08, 0.42, 0.42]} />
          <meshStandardMaterial color="#3c3a37" />
        </mesh>
        <mesh position={[0.55, 0.21, 0]} castShadow>
          <boxGeometry args={[0.08, 0.42, 0.42]} />
          <meshStandardMaterial color="#3c3a37" />
        </mesh>
      </group>
      {/* Japanese Walnut tree from B:\smile\character\environments\garden */}
      <GlbEnvironment url="/assets/environments/garden.glb" targetSize={4.8} groundAtZero position={[1.55, 0, -2.35]} />
      {/* Sunlit shrubs & flower clusters */}
      {[
        [-1.9, -1.2, "#598042", "#f6a5b8"],
        [1.8, -1.1, "#4f773b", "#f8df8c"],
        [-2.4, -2.6, "#618a49", "#d6b4f0"],
      ].map(([x, z, bushCol, flCol], i) => (
        <group key={i} position={[x as number, 0.22, z as number]}>
          <mesh castShadow receiveShadow>
            <dodecahedronGeometry args={[0.38, 1]} />
            <meshStandardMaterial color={bushCol as string} roughness={0.9} />
          </mesh>
          <mesh position={[0.12, 0.22, 0.1]}>
            <sphereGeometry args={[0.07, 10, 10]} />
            <meshStandardMaterial color={flCol as string} roughness={0.6} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function RainParticles() {
  const ref = useRef<Points>(null);
  const count = 420;
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 9;
      pos[i * 3 + 1] = Math.random() * 5.5;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 6 - 0.5;
    }
    g.setAttribute("position", new BufferAttribute(pos, 3));
    return g;
  }, []);

  useEffect(() => () => geo.dispose(), [geo]);

  useFrame((_, dt) => {
    const pts = ref.current;
    if (!pts) return;
    const attr = pts.geometry.getAttribute("position") as BufferAttribute;
    const arr = attr.array as Float32Array;
    const step = Math.min(dt, 0.05) * 5.6;
    for (let i = 0; i < count; i++) {
      arr[i * 3 + 1] -= step;
      if (arr[i * 3 + 1] < 0) arr[i * 3 + 1] = 5.5;
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial color="#b9d6f4" size={0.045} transparent opacity={0.72} sizeAttenuation />
    </points>
  );
}

function EnvironmentBackdrop({ environment }: { environment: StageEnv }) {
  if (environment === "cafe") return <CafeEnvironment />;
  if (environment === "garden") return <GardenEnvironment />;
  return (
    <>
      <pointLight position={[0.15, 3.0, -1.0]} intensity={environment === "rainy" ? 1.1 : 2.2} distance={10} color={environment === "rainy" ? "#d5e4f5" : "#fff1dc"} />
      <pointLight position={[0.0, 2.2, 1.8]} intensity={environment === "rainy" ? 0.8 : 1.4} distance={9} color="#fff7ec" />
      <GlbEnvironment
        url="/assets/environments/room.glb"
        targetSize={null}
        position={[0.15, -0.02, -1.75]}
        tint={environment === "rainy" ? "#b7c6d8" : undefined}
      />
      {environment === "rainy" && <RainParticles />}
    </>
  );
}

export default function Stage3D({
  instance,
  framing,
  environment = "room",
  onPart,
  lookEnabled,
}: {
  instance: CharacterInstance;
  framing: Framing;
  environment?: StageEnv;
  onPart?: (p: Part) => void;
  lookEnabled: boolean;
}) {
  const look = useRef<Look>({ point: null });
  const [visible, setVisible] = useState(() => (typeof document === "undefined" ? true : document.visibilityState === "visible"));
  const [contextLost, setContextLost] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  if (contextLost) {
    return (
      <div className="poster" role="img" aria-label="Maverick 2D fallback while 3D context restores.">
        <Portrait className="poster-art" />
        <p>3D stage paused — restoring view…</p>
        <button type="button" className="btn small" onClick={() => setContextLost(false)}>
          Reload 3D
        </button>
      </div>
    );
  }

  return (
        <Canvas
          shadows
          frameloop={visible ? "always" : "never"}
          dpr={[1, 1.5]}
          gl={{ alpha: true, antialias: true, powerPreference: "default" }}
          camera={{ fov: FOV, near: 0.05, far: 60, position: [0.5, 1, 4.2] }}
          onCreated={({ gl: r }) => {
            const el = r.domElement;
            const onLost = (e: Event) => {
              e.preventDefault();
              if (el.isConnected) {
                track("render_error", { kind: "context_lost" });
                setContextLost(true);
              }
            };
            const onRestored = () => setContextLost(false);
            el.addEventListener("webglcontextlost", onLost);
            el.addEventListener("webglcontextrestored", onRestored);
            cleanupRef.current?.();
            cleanupRef.current = () => {
              el.removeEventListener("webglcontextlost", onLost);
              el.removeEventListener("webglcontextrestored", onRestored);
            };
          }}
          aria-label="Maverick, an animated 3D character. Click his head, hands or outfit for a reaction."
        >
          <hemisphereLight args={environment === "rainy" ? ["#cddcf0", "#7f92ab", 0.7] : ["#fff6ec", "#e4d9ee", 0.65]} />
          <directionalLight position={[2, 4, 3.4]} intensity={environment === "rainy" ? 1.05 : 1.4} color={environment === "rainy" ? "#dce8f8" : "#fff0dd"} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004} shadow-normalBias={0.02} shadow-camera-left={-1.6} shadow-camera-right={1.6} shadow-camera-top={2.2} shadow-camera-bottom={-1.2} />
          <directionalLight position={[-3, 2, 1]} intensity={0.3} color="#e6dcff" />
          <directionalLight position={[0, 3, -4]} intensity={0.8} color="#ffe3ea" />
          <mesh rotation-x={-Math.PI / 2} position-y={0.001} receiveShadow>
            <circleGeometry args={[1.6, 48]} />
            <shadowMaterial opacity={0.16} />
          </mesh>
          <EnvironmentBackdrop environment={environment} />
          <Character instance={instance} look={look} onPart={onPart} />
          <Framer instance={instance} framing={framing} />
          <PointerLook look={look} enabled={lookEnabled} />
        </Canvas>
  );
}
