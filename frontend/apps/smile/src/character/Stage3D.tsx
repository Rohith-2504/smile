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
  position,
  tint,
}: {
  url: string;
  targetSize: number;
  position: [number, number, number];
  tint: string;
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
        const scale = targetSize / maxDim;
        root.scale.setScalar(scale);
        root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        const tintColor = new Color(tint);
        root.traverse((obj) => {
          if ((obj as Mesh).isMesh) {
            const m = obj as Mesh;
            m.receiveShadow = true;
            m.castShadow = true;
            if (m.material && !Array.isArray(m.material)) {
              const mat = m.material as MeshStandardMaterial;
              if (!mat.map && mat.color) {
                mat.color.lerp(tintColor, 0.45);
              }
              mat.roughness = Math.max(mat.roughness ?? 0.75, 0.65);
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
  }, [url, targetSize, tint]);

  if (!sceneObj) return null;
  return (
    <group position={position}>
      <primitive object={sceneObj} />
    </group>
  );
}

function CafeEnvironment() {
  return (
    <group position={[0, 0, -1.6]}>
      {/* Warm wood floor */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.002, 0.8]} receiveShadow>
        <circleGeometry args={[5.5, 48]} />
        <meshStandardMaterial color="#d8bfa4" roughness={0.85} />
      </mesh>
      {/* Espresso counter */}
      <mesh position={[0, 0.55, -0.8]} castShadow receiveShadow>
        <boxGeometry args={[3.6, 1.1, 0.7]} />
        <meshStandardMaterial color="#9c7253" roughness={0.75} />
      </mesh>
      <mesh position={[0, 1.12, -0.8]} castShadow receiveShadow>
        <boxGeometry args={[3.72, 0.06, 0.78]} />
        <meshStandardMaterial color="#f5ebe0" roughness={0.4} />
      </mesh>
      {/* Espresso machine + cups */}
      <mesh position={[-0.7, 1.38, -0.8]} castShadow>
        <boxGeometry args={[0.55, 0.46, 0.4]} />
        <meshStandardMaterial color="#4a423e" metalness={0.45} roughness={0.35} />
      </mesh>
      <mesh position={[0.45, 1.24, -0.75]} castShadow>
        <cylinderGeometry args={[0.07, 0.06, 0.16, 16]} />
        <meshStandardMaterial color="#fff8f2" roughness={0.3} />
      </mesh>
      {/* Back café wall + glowing menu board */}
      <mesh position={[0, 1.8, -1.8]} receiveShadow>
        <boxGeometry args={[6.4, 3.6, 0.15]} />
        <meshStandardMaterial color="#efe1d1" roughness={0.9} />
      </mesh>
      <mesh position={[0, 2.2, -1.7]}>
        <boxGeometry args={[2.1, 0.9, 0.04]} />
        <meshStandardMaterial color="#3c3330" roughness={0.7} />
      </mesh>
      {/* Pendant lamps */}
      {[-1.1, 0, 1.1].map((x) => (
        <group key={x} position={[x, 2.55, -0.75]}>
          <mesh>
            <coneGeometry args={[0.16, 0.2, 20]} />
            <meshStandardMaterial color="#e09f67" roughness={0.4} />
          </mesh>
          <pointLight position={[0, -0.15, 0]} intensity={0.45} distance={3.5} color="#ffd7a8" />
        </group>
      ))}
      {/* Bistro side table */}
      <group position={[-1.65, 0, 0.45]}>
        <mesh position={[0, 0.4, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.06, 0.8, 12]} />
          <meshStandardMaterial color="#4a423e" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.8, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.38, 0.38, 0.04, 24]} />
          <meshStandardMaterial color="#c9a581" roughness={0.6} />
        </mesh>
      </group>
    </group>
  );
}

function RainParticles() {
  const ref = useRef<Points>(null);
  const count = 360;
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 8;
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
    const step = Math.min(dt, 0.05) * 5.4;
    for (let i = 0; i < count; i++) {
      arr[i * 3 + 1] -= step;
      if (arr[i * 3 + 1] < 0) arr[i * 3 + 1] = 5.5;
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial color="#b9d6f4" size={0.045} transparent opacity={0.68} sizeAttenuation />
    </points>
  );
}

function EnvironmentBackdrop({ environment }: { environment: StageEnv }) {
  if (environment === "cafe") return <CafeEnvironment />;
  if (environment === "garden") {
    return (
      <>
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
          <circleGeometry args={[6, 48]} />
          <meshStandardMaterial color="#cfe3c4" roughness={0.95} />
        </mesh>
        <GlbEnvironment url="/assets/environments/garden.glb" targetSize={4.4} position={[1.4, -0.02, -2.2]} tint="#7da36b" />
      </>
    );
  }
  return (
    <>
      <GlbEnvironment
        url="/assets/environments/room.glb"
        targetSize={6.2}
        position={[0, -0.06, -1.8]}
        tint={environment === "rainy" ? "#b7c6d8" : "#e8d7c5"}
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
