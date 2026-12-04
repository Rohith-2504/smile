import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import {
  Box3,
  CanvasTexture,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PMREMGenerator,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
  type Bone,
  type Mesh,
  type MeshBasicMaterial,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  ENVIRONMENT_STAGING,
  FOV,
  characterForward,
  fitFrame,
  measureClipBounds,
  measurePads,
  regionBox,
  resolveEnvironmentPlacement,
  type CharacterInstance,
  type Pads,
  type Region,
} from "@smile/character-engine";
import { track } from "../lib/analytics";
import { useSmileStore, type RenderQuality } from "../lib/store";
import { applyPicnicCamera, clearPicnicCamera, isBackdropEnv, PICNIC_CHARACTER_SCALE } from "./picnicRealism";
import { Portrait, type Framing, type Part, type StageEnv } from "./Stage";
import { disposeEnvironmentCaches, EnvironmentScene } from "./environments";

/** The 3D part of the stage (three.js + R3F). Loaded on demand, only when Boss can actually be shown. */
const DEG = Math.PI / 180;

interface Look {
  point: Vector3 | null;
}

function createContactShadowTexture(): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(28, 22, 18, 0.52)");
  grad.addColorStop(0.42, "rgba(34, 27, 22, 0.24)");
  grad.addColorStop(0.78, "rgba(38, 30, 24, 0.06)");
  grad.addColorStop(1, "rgba(38, 30, 24, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function Character({
  instance,
  environment,
  look,
  onPart,
}: {
  instance: CharacterInstance;
  environment: StageEnv;
  look: MutableRefObject<Look>;
  onPart?: (p: Part) => void;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const last = useRef(0);
  const shadowMesh = useRef<Mesh>(null);
  const shadowTex = useMemo(() => createContactShadowTexture(), []);
  const placement = useMemo(() => resolveEnvironmentPlacement(environment), [environment]);
  const targetPos = useRef(new Vector3(...placement.position));
  const targetYaw = useRef(placement.yaw);
  const firstPlace = useRef(true);
  const bones = useRef<{ head?: Bone; hands: Bone[] }>({ hands: [] });

  useEffect(() => () => shadowTex?.dispose(), [shadowTex]);
  useEffect(() => instance.attachRenderer(gl), [gl, instance]);

  // Environment-aware staging & ambient default stance sync (never overrides an active song/moment)
  useEffect(() => {
    targetPos.current.set(...placement.position);
    targetYaw.current = placement.yaw;
    if (firstPlace.current) {
      firstPlace.current = false;
      instance.stage.position.copy(targetPos.current);
      instance.stage.rotation.y = targetYaw.current;
    }
    const spec = ENVIRONMENT_STAGING[environment];
    if (!instance.moment) instance.setAmbientPose(spec.defaultPose);
  }, [environment, placement, instance]);

  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.52;
    const b: { head?: Bone; hands: Bone[] } = { hands: [] };
    instance.root.traverse((o) => {
      if (!(o as Bone).isBone) return;
      if (!b.head && /(^|_)head$/i.test(o.name)) b.head = o as Bone;
      if (/(^|_)(l|r)_hand$|^(left|right)hand$/i.test(o.name) || /^Paw_[LR]$/i.test(o.name)) b.hands.push(o as Bone);
    });
    bones.current = b;
    instance.root.traverse((o) => {
      if ((o as Mesh).isMesh) (o as Mesh).castShadow = true;
    });
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, instance]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const k = 1 - Math.exp(-dt * 7);
    instance.stage.position.lerp(targetPos.current, k);
    let dy = targetYaw.current - instance.stage.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    instance.stage.rotation.y += dy * k;
    const wantScale = isBackdropEnv(environment) ? PICNIC_CHARACTER_SCALE : 1;
    const sc = instance.stage.scale.x + (wantScale - instance.stage.scale.x) * k;
    if (Math.abs(sc - instance.stage.scale.x) > 1e-4) instance.stage.scale.setScalar(sc);

    if (shadowMesh.current) {
      // the photo glade uses a real sun shadow instead of the soft blob
      shadowMesh.current.visible = !isBackdropEnv(environment);
      shadowMesh.current.position.set(instance.stage.position.x, placement.floorY + 0.002, instance.stage.position.z);
      const lift = Math.max(0, instance.root.position.y);
      const scale = 1 + lift * 1.4;
      shadowMesh.current.scale.set(0.68 * scale, 0.54 * scale, 1);
      const mat = shadowMesh.current.material as MeshBasicMaterial;
      mat.opacity = Math.max(0.18, 0.56 - lift * 0.9);
    }

    instance.setLookTarget(look.current.point ?? camera.position);
    instance.update(dt);
  });

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const now = performance.now();
    if (!onPart || now - last.current < 1200) return;
    last.current = now;
    const p = e.point;
    const v = new Vector3();
    const head = bones.current.head;
    if (head && head.getWorldPosition(v).distanceTo(p) < 0.2) return onPart("head");
    if (bones.current.hands.some((h) => h.getWorldPosition(v).distanceTo(p) < 0.17)) return onPart("hand");
    onPart("outfit");
  };

  return (
    <>
      <primitive object={instance.stage} onClick={click} />
      {shadowTex && (
        <mesh ref={shadowMesh} rotation-x={-Math.PI / 2} position={[placement.position[0], placement.floorY + 0.002, placement.position[2]]} renderOrder={0}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={shadowTex} transparent depthWrite={false} opacity={0.56} />
        </mesh>
      )}
    </>
  );
}

/**
 * Fits the camera to Boss's real live-staged & animated bounds in the active environment,
 * smoothly adapting azimuth/elevation/margins for desktop, tablet, and mobile viewports.
 */
function Framer({ instance, framing, environment }: { instance: CharacterInstance; framing: Framing; environment: StageEnv }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const scene = useThree((s) => s.scene);
  const st = useRef({
    bones: [] as Bone[],
    pads: null as Pads | null,
    clips: new Map<string, Box3>(),
    clipOrigin: new Vector3(),
    box: new Box3(),
    smooth: new Box3(),
    dist: 4,
    target: new Vector3(0, 0.9, 0),
    first: true,
    dir: new Vector3(0, 0, 1),
  });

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
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__stage = { camera, scene, st: st.current };
  }, [camera, scene]);

  useFrame((_, rawDt) => {
    const s = st.current;
    const dt = Math.min(rawDt, 0.1);
    if (size.width < 2 || size.height < 2) return;
    if (!s.pads || !Number.isFinite(s.pads.top) || !Number.isFinite(s.pads.bottom)) {
      s.clipOrigin.copy(instance.stage.position);
      s.pads = measurePads(instance.root, s.bones);
      s.clips = measureClipBounds(instance, s.bones, s.pads);
    }

    if (framing === "world" && isBackdropEnv(environment)) {
      // The picnic glade and the garden are photos rendered in Blender; the camera must match that render
      // exactly so the character stands on the rendered ground in the right perspective (see picnicRealism.tsx).
      applyPicnicCamera(camera, size.width / Math.max(1, size.height), environment);
      s.target.set(camera.position.x, camera.position.y, camera.position.z + 3);
      s.first = false;
      return;
    }
    clearPicnicCamera(camera);

    const region: Region = framing === "upper" ? "toWaist" : "all";
    regionBox(instance.root, s.bones, s.pads, region, s.box);
    if (framing === "world" && environment === "picnic") {
      // Keep the bunny in the same composition as the picnic surface and nearby chair/trees.
      // A character-only fit puts the blanket outside the view because the supplied scene spans
      // a much wider area than the existing compact environments.
      s.box.min.x = Math.min(s.box.min.x, -1.25);
      s.box.max.x = Math.max(s.box.max.x, 3.2);
      s.box.min.z = Math.min(s.box.min.z, -0.8);
      s.box.max.z = Math.max(s.box.max.z, 1.6);
      s.box.max.y = Math.max(s.box.max.y, 1.65);
    }
    const cb = region === "all" ? s.clips.get(instance.animation.current) : undefined;
    if (cb) {
      // Shift measured clip bounds by delta from measurement origin so camera tracks environment moves cleanly
      const delta = instance.stage.position.clone().sub(s.clipOrigin);
      s.box.union(cb.clone().translate(delta));
    }

    if (s.smooth.isEmpty()) s.smooth.copy(s.box);
    else {
      const a = s.smooth;
      const b = s.box;
      const grow = 1 - Math.exp(-dt * 10);
      const shrink = 1 - Math.exp(-dt * 3);
      a.min.set(
        a.min.x + (b.min.x - a.min.x) * (b.min.x < a.min.x ? grow : shrink),
        a.min.y + (b.min.y - a.min.y) * (b.min.y < a.min.y ? grow : shrink),
        a.min.z + (b.min.z - a.min.z) * (b.min.z < a.min.z ? grow : shrink),
      );
      a.max.set(
        a.max.x + (b.max.x - a.max.x) * (b.max.x > a.max.x ? grow : shrink),
        a.max.y + (b.max.y - a.max.y) * (b.max.y > a.max.y ? grow : shrink),
        a.max.z + (b.max.z - a.max.z) * (b.max.z > a.max.z ? grow : shrink),
      );
    }

    const camSpec = ENVIRONMENT_STAGING[environment].camera;
    const az = (framing === "upper" ? camSpec.upperAzimuthDeg : camSpec.azimuthDeg) * DEG;
    const el = (framing === "upper" ? camSpec.upperElevationDeg : camSpec.elevationDeg) * DEG;
    const wantDir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
    if (s.first) s.dir.copy(wantDir);
    else s.dir.lerp(wantDir, 1 - Math.exp(-dt * 5)).normalize();

    if (!Number.isFinite(s.smooth.min.y) || !Number.isFinite(s.smooth.max.y)) {
      s.smooth.makeEmpty();
      return;
    }

    const aspect = size.width / Math.max(1, size.height);
    const margin = framing === "upper"
      ? camSpec.upperMargin
      : framing === "world"
        ? environment === "picnic" ? 0.3 : 0.42
        : aspect < 0.85 ? camSpec.mobileMargin : camSpec.desktopMargin;
    const targetFov = framing === "world" ? 42 : FOV;
    const nextFov = camera.fov + (targetFov - camera.fov) * (s.first ? 1 : 1 - Math.exp(-dt * 4));
    if (Math.abs(camera.fov - nextFov) > 0.01) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    const fit = fitFrame(s.smooth, s.dir, aspect, margin, camera.fov);
    if (!Number.isFinite(fit.dist) || !Number.isFinite(fit.center.y)) return;
    const k = s.first ? 1 : 1 - Math.exp(-dt * 4.5);
    s.dist += (fit.dist - s.dist) * k;
    s.target.lerp(fit.center, k);
    s.first = false;
    camera.position.copy(s.target).addScaledVector(s.dir, s.dist);
    camera.lookAt(s.target);
  });
  return null;
}

/* Presence: the character notices the visitor.
   - Head (with a little chest turn) follows the mouse anywhere over the stage, even over the overlaid UI,
     and follows a finger while it is down on touch screens; with no pointer it looks back at the viewer.
   - Greets when the visitor arrives (pointer comes onto the stage after being away a while).
   - Reacts when the pointer rests on the character, and giggles at a quick wiggle over it.
   Reactions only start from a calm idle and have cool-downs, so they never interrupt chat, songs or taps. */
const GREET_AWAY_MS = 25_000;
const HOVER_REACT_MS = 650;
const HOVER_COOLDOWN_MS = 7_000;
const WIGGLE_COOLDOWN_MS = 9_000;
const TOUCH_HOLD_MS = 1_400;
const HOVER_CLIPS = ["happy", "ear_wiggle", "shy", "wave_big", "clap"] as const;

function PointerLook({ instance, look, enabled }: { instance: CharacterInstance; look: MutableRefObject<Look>; enabled: boolean }) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const el = gl.domElement;
    const ray = new Raycaster();
    const plane = new Plane();
    const ndc = new Vector2();
    const hit = new Vector3();
    const targetPt = new Vector3();
    const box = new Box3();
    let inside = false;
    let lastSeen = 0; // last time the pointer was over the stage
    let hoverSince = 0;
    let lastHoverReact = 0;
    let lastWiggle = 0;
    let wiggleTurns = 0;
    let lastDx = 0;
    let lastX = 0;
    let touchTimer = 0;
    let hoverIdx = 0;

    const calm = () => {
      const snap = instance.snapshot();
      return snap.state === "IDLE" && !snap.animationPaused && !snap.reducedMotion && document.visibilityState === "visible";
    };
    const react = (clip: string) => calm() && instance.playClip(clip).accepted;

    const aim = (clientX: number, clientY: number): boolean => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return false;
      const fwd = characterForward(instance.stage.rotation.y);
      targetPt.copy(instance.stage.position).addScaledVector(fwd, 0.45 * instance.stage.scale.x);
      plane.setFromNormalAndCoplanarPoint(fwd, targetPt);
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(plane, hit)) look.current.point = hit.clone();
      return true;
    };
    const overCharacter = () => {
      box.setFromObject(instance.stage);
      box.expandByScalar(-0.04 * instance.stage.scale.x);
      return ray.ray.intersectsBox(box);
    };

    const move = (e: PointerEvent) => {
      if (!enabled || e.pointerType === "touch") return; // fingers are handled by `touch` below
      const now = performance.now();
      if (!aim(e.clientX, e.clientY)) {
        if (inside) look.current.point = null;
        inside = false;
        hoverSince = 0;
        return;
      }
      if (!inside && (lastSeen === 0 || now - lastSeen > GREET_AWAY_MS)) react("greet_wave");
      inside = true;
      lastSeen = now;

      if (overCharacter()) {
        if (!hoverSince) hoverSince = now;
        if (now - hoverSince > HOVER_REACT_MS && now - lastHoverReact > HOVER_COOLDOWN_MS) {
          if (react(HOVER_CLIPS[hoverIdx % HOVER_CLIPS.length])) hoverIdx++;
          lastHoverReact = now; // even when busy, wait for the next calm hover
        }
        // a quick side-to-side wiggle over the character tickles it
        const dx = e.clientX - lastX;
        if (Math.abs(dx) > 6) {
          if (Math.sign(dx) !== Math.sign(lastDx)) wiggleTurns++;
          lastDx = dx;
        }
        if (wiggleTurns >= 5 && now - lastWiggle > WIGGLE_COOLDOWN_MS) {
          if (react("laugh")) lastWiggle = now;
          wiggleTurns = 0;
        }
      } else {
        hoverSince = 0;
        wiggleTurns = 0;
      }
      lastX = e.clientX;
    };
    const touch = (e: PointerEvent) => {
      if (!enabled || e.pointerType !== "touch") return;
      if (e.type === "pointermove" && e.buttons === 0) return;
      if (!aim(e.clientX, e.clientY)) return;
      window.clearTimeout(touchTimer);
      touchTimer = window.setTimeout(() => (look.current.point = null), TOUCH_HOLD_MS);
    };
    const leaveWindow = (e: PointerEvent) => {
      if (e.relatedTarget) return;
      inside = false;
      hoverSince = 0;
      look.current.point = null;
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", touch, { passive: true });
    window.addEventListener("pointermove", touch, { passive: true });
    document.addEventListener("pointerout", leaveWindow);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("pointermove", touch);
      document.removeEventListener("pointerout", leaveWindow);
      window.clearTimeout(touchTimer);
      look.current.point = null;
    };
  }, [instance, camera, gl, enabled, look]);
  return null;
}

const ATMOS: Record<StageEnv, { hemiTop: Color; hemiBot: Color; hemiInt: number; keyCol: Color; keyInt: number; fogCol: Color; fogNear: number; fogFar: number }> = {
  room: { hemiTop: new Color("#fff6ec"), hemiBot: new Color("#e4d9ee"), hemiInt: 0.68, keyCol: new Color("#fff0dd"), keyInt: 1.45, fogCol: new Color("#f6ece0"), fogNear: 12, fogFar: 28 },
  cafe: { hemiTop: new Color("#ffe8ce"), hemiBot: new Color("#9f7c5d"), hemiInt: 0.68, keyCol: new Color("#ffe2be"), keyInt: 1.4, fogCol: new Color("#ead8c3"), fogNear: 7, fogFar: 18 },
  garden: { hemiTop: new Color("#e3f1ff"), hemiBot: new Color("#56763a"), hemiInt: 0.4, keyCol: new Color("#fff2d6"), keyInt: 0.5, fogCol: new Color("#d6e4dc"), fogNear: 20, fogFar: 75 },
  rainy: { hemiTop: new Color("#c9d6e3"), hemiBot: new Color("#46553f"), hemiInt: 0.38, keyCol: new Color("#dfe8f2"), keyInt: 0.3, fogCol: new Color("#aebbc6"), fogNear: 20, fogFar: 75 },
  picnic: { hemiTop: new Color("#e6f3ff"), hemiBot: new Color("#5d7a3c"), hemiInt: 0.4, keyCol: new Color("#fff0cf"), keyInt: 0.5, fogCol: new Color("#d3e0e6"), fogNear: 20, fogFar: 75 },
};

/** Smoothly interpolates scene hemisphere light, directional key light, and depth fog across environment switches. */
function SmoothAtmosphere({ environment, quality }: { environment: StageEnv; quality: RenderQuality }) {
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

  const shadowRes = quality === "lite" ? 512 : quality === "balanced" ? 1024 : 2048;

  return (
    <>
      <hemisphereLight ref={hemi} args={["#fff6ec", "#e4d9ee", 0.68]} />
      <directionalLight
        ref={key}
        position={[2.2, 4.2, 3.2]}
        intensity={1.45}
        color="#fff0dd"
        castShadow
        shadow-mapSize={[shadowRes, shadowRes]}
        shadow-bias={-0.00025}
        shadow-normalBias={0.018}
        shadow-camera-left={-2.6}
        shadow-camera-right={2.6}
        shadow-camera-top={2.8}
        shadow-camera-bottom={-2.0}
      />
    </>
  );
}

export default function Stage3D({
  instance,
  framing,
  environment = "picnic",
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
  const stageOnScreen = useSmileStore((s) => s.stageOnScreen);
  const quality = useSmileStore((s) => s.quality);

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
      <div className="poster" role="img" aria-label="Boss 2D fallback while 3D context restores.">
        <Portrait className="poster-art" />
        <p>3D stage paused — restoring view…</p>
        <button type="button" className="btn small" onClick={() => setContextLost(false)}>
          Reload 3D
        </button>
      </div>
    );
  }

  const dprRange: [number, number] = quality === "lite" ? [1, 1.15] : quality === "balanced" ? [1, 1.35] : [1, 1.75];

  return (
    <Canvas
      shadows
      frameloop={visible && active && stageOnScreen ? "always" : "never"}
      dpr={dprRange}
      gl={{ alpha: true, antialias: quality !== "lite", powerPreference: "default" }}
      camera={{ fov: FOV, near: 0.05, far: 60, position: [0.5, 1, 4.2] }}
      onCreated={({ gl: r }) => {
        const el = r.domElement;
        const onLost = (e: Event) => {
          e.preventDefault();
          disposeEnvironmentCaches();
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
      aria-label="Boss, an animated 3D character. Click his head, hands or outfit for a reaction."
    >
      <SmoothAtmosphere environment={environment} quality={quality} />
      <directionalLight position={[-3, 2.2, 1]} intensity={0.32} color="#e6dcff" />
      <directionalLight position={[0, 3, -4]} intensity={0.78} color="#ffe3ea" />
      <mesh rotation-x={-Math.PI / 2} position-y={0.001} receiveShadow>
        <circleGeometry args={[3.2, 48]} />
        <shadowMaterial opacity={0.14} />
      </mesh>
      <EnvironmentScene environment={environment} animate={envAnimate && active} />
      <Character instance={instance} environment={environment} look={look} onPart={onPart} />
      <Framer instance={instance} framing={framing} environment={environment} />
      <PointerLook instance={instance} look={look} enabled={lookEnabled} />
    </Canvas>
  );
}
