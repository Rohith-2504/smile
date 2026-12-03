import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Box3, Color, DirectionalLight, Fog, HemisphereLight, PMREMGenerator, PerspectiveCamera, Plane, Raycaster, Vector2, Vector3, type Bone } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { FOV, fitFrame, measureClipBounds, measurePads, regionBox, type CharacterInstance, type Pads, type Region } from "@smile/character-engine";
import { track } from "../lib/analytics";
import { Portrait, type Framing, type Part, type StageEnv } from "./Stage";
import { EnvironmentScene } from "./environments";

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
    const aspect = size.width / Math.max(1, size.height);
    const margin = framing === "upper" ? 0.08 : aspect < 0.85 ? 0.25 : 0.22;
    const fit = fitFrame(s.smooth, dir, aspect, margin);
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


const ATMOS: Record<StageEnv, { hemiTop: Color; hemiBot: Color; hemiInt: number; keyCol: Color; keyInt: number; fogCol: Color; fogNear: number; fogFar: number }> = {
  room: { hemiTop: new Color("#fff6ec"), hemiBot: new Color("#e4d9ee"), hemiInt: 0.68, keyCol: new Color("#fff0dd"), keyInt: 1.4, fogCol: new Color("#f6ece0"), fogNear: 12, fogFar: 28 },
  cafe: { hemiTop: new Color("#ffe8ce"), hemiBot: new Color("#9f7c5d"), hemiInt: 0.66, keyCol: new Color("#ffe2be"), keyInt: 1.35, fogCol: new Color("#ead8c3"), fogNear: 6, fogFar: 17 },
  garden: { hemiTop: new Color("#d8ecff"), hemiBot: new Color("#5c7d48"), hemiInt: 0.78, keyCol: new Color("#fff5de"), keyInt: 1.55, fogCol: new Color("#dce8d6"), fogNear: 7, fogFar: 19 },
  rainy: { hemiTop: new Color("#b7cde0"), hemiBot: new Color("#4d6152"), hemiInt: 0.72, keyCol: new Color("#cfe0f2"), keyInt: 0.95, fogCol: new Color("#9ab0c4"), fogNear: 4.5, fogFar: 14 },
};

/** Smoothly interpolates scene hemisphere light, directional key light, and depth fog across environment switches. */
function SmoothAtmosphere({ environment }: { environment: StageEnv }) {
  const scene = useThree((s) => s.scene);
  const hemi = useRef<HemisphereLight>(null);
  const key = useRef<DirectionalLight>(null);
  const fog = useRef<Fog>(new Fog("#f6ece0", 12, 28));

  useEffect(() => {
    scene.fog = fog.current;
    return () => {
      if (scene.fog === fog.current) scene.fog = null;
    };
  }, [scene]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const k = 1 - Math.exp(-dt * 8);
    const target = ATMOS[environment];
    if (hemi.current) {
      hemi.current.color.lerp(target.hemiTop, k);
      hemi.current.groundColor.lerp(target.hemiBot, k);
      hemi.current.intensity += (target.hemiInt - hemi.current.intensity) * k;
    }
    if (key.current) {
      key.current.color.lerp(target.keyCol, k);
      key.current.intensity += (target.keyInt - key.current.intensity) * k;
    }
    fog.current.color.lerp(target.fogCol, k);
    fog.current.near += (target.fogNear - fog.current.near) * k;
    fog.current.far += (target.fogFar - fog.current.far) * k;
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={["#fff6ec", "#e4d9ee", 0.68]} />
      <directionalLight
        ref={key}
        position={[2, 4, 3.4]}
        intensity={1.4}
        color="#fff0dd"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-1.6}
        shadow-camera-right={1.6}
        shadow-camera-top={2.2}
        shadow-camera-bottom={-1.2}
      />
    </>
  );
}

export default function Stage3D({
  instance,
  framing,
  environment = "room",
  onPart,
  lookEnabled,
  envAnimate = true,
  active = true,
}: {
  instance: CharacterInstance;
  framing: Framing;
  environment?: StageEnv;
  onPart?: (p: Part) => void;
  lookEnabled: boolean;
  envAnimate?: boolean;
  active?: boolean;
}) {
  const look = useRef<Look>({ point: null });
  const [visible, setVisible] = useState(() => (typeof document === "undefined" ? true : document.visibilityState === "visible"));
  const [contextLost, setContextLost] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const isTouchDevice = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)")?.matches;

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
          frameloop={visible && active ? "always" : "never"}
          dpr={isTouchDevice ? [1, 1.35] : [1, 1.65]}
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
          <SmoothAtmosphere environment={environment} />
          <directionalLight position={[-3, 2, 1]} intensity={0.3} color="#e6dcff" />
          <directionalLight position={[0, 3, -4]} intensity={0.8} color="#ffe3ea" />
          <mesh rotation-x={-Math.PI / 2} position-y={0.001} receiveShadow>
            <circleGeometry args={[1.6, 48]} />
            <shadowMaterial opacity={0.16} />
          </mesh>
          <EnvironmentScene environment={environment} animate={envAnimate && active} />
          <Character instance={instance} look={look} onPart={onPart} />
          <Framer instance={instance} framing={framing} />
          <PointerLook look={look} enabled={lookEnabled} />
        </Canvas>
  );
}
