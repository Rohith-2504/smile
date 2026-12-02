import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { AnimationMixer, Box3, PerspectiveCamera, PMREMGenerator, Vector2, Vector3, type AnimationClip, type Bone, type Mesh, type Object3D } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { FOV, fitFrame, measureClipBounds, measurePads, regionBox, type CharacterInstance, type Pads } from "@smile/character-engine";
import type { SceneSettings } from "./Panels";

export type CameraPreset = "full" | "face" | "threeQuarter" | "upper" | "front" | "back" | "left" | "right" | "turntable";

/**
 * Camera presets are framings of the character's measured bounds, not fixed positions.
 * - Bounds come from the live skeleton plus pads measured once from the real meshes (hair top, shoe soles,
 *   clothing), plus any visible prop, so hair, shoes, hands and props are never cropped.
 * - Distance is solved so the region's projected box fits the viewport (any aspect) with a margin.
 * - Transitions ease azimuth/elevation/distance/target together (no cuts, no passing through the body).
 * - The visitor can orbit; zoom and pan stay off so the framing is never broken.
 */
type Region = import("@smile/character-engine").Region;
const DEG = Math.PI / 180;
interface Framing { az: number; el: number; region: Region; margin: number; spin?: boolean }
export const FRAMINGS: Record<CameraPreset, Framing> = {
  full: { az: 10, el: 4, region: "all", margin: 0.1 },
  face: { az: 0, el: 2, region: "head", margin: 0.16 },
  threeQuarter: { az: 32, el: 5, region: "toKnees", margin: 0.08 },
  upper: { az: 0, el: 3, region: "toWaist", margin: 0.08 },
  front: { az: 0, el: 2, region: "all", margin: 0.1 },
  back: { az: 180, el: 4, region: "all", margin: 0.1 },
  left: { az: 90, el: 3, region: "all", margin: 0.1 },
  right: { az: -90, el: 3, region: "all", margin: 0.1 },
  turntable: { az: 25, el: 6, region: "all", margin: 0.12, spin: true },
};


function Stage({ instance, env }: { instance: CharacterInstance; env: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => instance.attachRenderer(gl), [gl, instance]);
  // local studio environment for PBR reflections (generated in code, no HDR download)
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    return () => {
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  useEffect(() => {
    scene.environmentIntensity = env;
  }, [scene, env]);
  const camera = useThree((s) => s.camera);
  useFrame((_, dt) => {
    instance.setLookTarget(camera.position); // he looks at the viewer
    instance.update(Math.min(dt, 0.1));
  });
  return <primitive object={instance.stage} />;
}

function CameraRig({ preset, nonce, instance }: { preset: CameraPreset; nonce: number; instance: CharacterInstance | null }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const st = useRef({
    bones: [] as Bone[],
    pads: null as Pads | null,
    clipBoxes: new Map<string, Box3>(),
    box: new Box3(),
    smooth: new Box3(),
    az: FRAMINGS.full.az * DEG,
    el: FRAMINGS.full.el * DEG,
    dist: 4,
    target: new Vector3(0, 0.9, 0),
    transition: 1, // 0 -> 1 while easing to a preset direction
    fromAz: 0,
    fromEl: 0,
    manual: false,
    dragging: false,
    first: true,
  });

  useEffect(() => {
    const s = st.current;
    s.bones = [];
    s.pads = null;
    s.first = true;
    s.smooth.makeEmpty();
    instance?.root.traverse((o) => {
      if ((o as Bone).isBone) s.bones.push(o as Bone);
    });
  }, [instance]);

  // a preset eases the direction (shortest way round) and re-frames
  useEffect(() => {
    const s = st.current;
    s.manual = false;
    s.fromAz = s.az;
    s.fromEl = s.el;
    if (s.first) {
      s.az = FRAMINGS[preset].az * DEG;
      s.el = FRAMINGS[preset].el * DEG;
      s.transition = 1;
    } else s.transition = 0;
    s.smooth.makeEmpty(); // new region: re-measure immediately
  }, [preset, nonce]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const start = () => (st.current.dragging = true);
    const end = () => (st.current.dragging = false);
    c.addEventListener("start", start);
    c.addEventListener("end", end);
    return () => {
      c.removeEventListener("start", start);
      c.removeEventListener("end", end);
    };
  }, []);

  useFrame((_, rawDt) => {
    const c = controls.current;
    const s = st.current;
    if (!c || s.manual) return;
    const dt = Math.min(rawDt, 0.1);
    if (size.width < 2 || size.height < 2) return; // canvas not laid out yet
    const f = FRAMINGS[preset];
    c.autoRotate = Boolean(f.spin);
    if (instance && !s.pads && s.bones.length) {
      s.pads = measurePads(instance.root, s.bones);
      s.clipBoxes = measureClipBounds(instance, s.bones, s.pads);
    }
    if (instance && s.pads) {
      regionBox(instance.root, s.bones, s.pads, f.region, s.box);
      // full-body framings cover the playing clip's whole animated range (known in advance)
      const cb = f.region === "all" ? s.clipBoxes.get(instance.animation.current) : undefined;
      if (cb) s.box.union(cb);
      // stable framing: grow quickly (never crop), shrink slowly (no pumping during dances)
      if (s.smooth.isEmpty()) s.smooth.copy(s.box);
      else {
        const grow = 1 - Math.exp(-dt * 12), shrink = 1 - Math.exp(-dt * 1.2);
        const a = s.smooth, b = s.box;
        a.min.x += (b.min.x - a.min.x) * (b.min.x < a.min.x ? grow : shrink);
        a.min.y += (b.min.y - a.min.y) * (b.min.y < a.min.y ? grow : shrink);
        a.min.z += (b.min.z - a.min.z) * (b.min.z < a.min.z ? grow : shrink);
        a.max.x += (b.max.x - a.max.x) * (b.max.x > a.max.x ? grow : shrink);
        a.max.y += (b.max.y - a.max.y) * (b.max.y > a.max.y ? grow : shrink);
        a.max.z += (b.max.z - a.max.z) * (b.max.z > a.max.z ? grow : shrink);
      }
    } else if (s.smooth.isEmpty()) s.smooth.set(new Vector3(-0.4, 0, -0.3), new Vector3(0.4, 1.8, 0.3));

    // direction: eased preset transition, otherwise whatever the visitor orbited to
    if (s.transition < 1 && !s.dragging) {
      s.transition = Math.min(1, s.transition + dt / 0.9);
      const t = s.transition;
      const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      let dAz = f.az * DEG - s.fromAz;
      dAz = Math.atan2(Math.sin(dAz), Math.cos(dAz));
      s.az = s.fromAz + dAz * e;
      s.el = s.fromEl + (f.el * DEG - s.fromEl) * e;
    } else {
      const off = camera.position.clone().sub(c.target);
      if (off.lengthSq() > 1e-6) {
        s.az = Math.atan2(off.x, off.z);
        s.el = Math.asin(Math.max(-1, Math.min(1, off.y / off.length())));
      }
      if (s.dragging) s.transition = 1;
    }
    const dir = new Vector3(Math.sin(s.az) * Math.cos(s.el), Math.sin(s.el), Math.cos(s.az) * Math.cos(s.el));
    const aspect = size.width / Math.max(1, size.height);
    const fit = fitFrame(s.smooth, dir, aspect, f.margin);
    const wantDist = fit.dist;
    const wantTarget = fit.center;
    const k = s.first ? 1 : 1 - Math.exp(-dt * 5);
    s.dist += (wantDist - s.dist) * k;
    s.target.lerp(wantTarget, k);
    s.first = false;
    c.target.copy(s.target);
    camera.position.copy(s.target).addScaledVector(dir, s.dist);
    camera.lookAt(s.target);
  });

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // dev-only inspection hook: __cam([x,y,z],[tx,ty,tz]) - freezes the framing until the next preset
    (window as unknown as { __cam?: unknown }).__cam = (pos: [number, number, number], target: [number, number, number]) => {
      st.current.manual = true;
      camera.position.set(...pos);
      controls.current?.target.set(...target);
      controls.current?.update();
    };
  }, [camera]);
  return <OrbitControls ref={controls} makeDefault enableDamping enableZoom={false} enablePan={false} autoRotateSpeed={1.6} minPolarAngle={Math.PI * 0.18} maxPolarAngle={Math.PI * 0.62} target={[0, 0.9, 0]} />;
}

export function Viewport({
  instance,
  preset,
  presetNonce,
  scene,
}: {
  instance: CharacterInstance | null;
  preset: CameraPreset;
  presetNonce: number;
  scene: SceneSettings;
}) {
  const a = (scene.keyAngle * Math.PI) / 180;
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ position: [0.7, 1.0, 4.2], fov: FOV, near: 0.05, far: 100 }}>
      <color attach="background" args={[scene.background]} />
      <fog attach="fog" args={[scene.background, 12, 30]} />
      <hemisphereLight args={["#fff6ec", "#d9cfe8", scene.fill]} />
      <directionalLight
        position={[Math.sin(a) * 4, 4, Math.cos(a) * 4]}
        intensity={scene.key}
        color="#fff0dd"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-1.6}
        shadow-camera-right={1.6}
        shadow-camera-top={2.2}
        shadow-camera-bottom={-1.2}
      />
      <directionalLight position={[-3, 2, 1]} intensity={0.45 * scene.fill} color="#e6dcff" />
      <directionalLight position={[0, 3, -4]} intensity={0.8} color="#ffe3ea" />
      {scene.floor && (
        <>
          <mesh rotation-x={-Math.PI / 2} receiveShadow>
            <circleGeometry args={[14, 64]} />
            <meshStandardMaterial color={scene.background} roughness={1} />
          </mesh>
        </>
      )}
      {instance && <Stage instance={instance} env={scene.env} />}
      <CameraRig preset={preset} nonce={presetNonce} instance={instance} />
      {import.meta.env.DEV && <DevTools instance={instance} />}
    </Canvas>
  );
}

/**
 * Dev-only QA: `__sheet(["greet_wave", "clap"], { frames: 6, view: "full" })` renders evenly spaced frames of
 * each clip (with its props) into one contact-sheet image shown over the page; click it (or __sheetClose())
 * to dismiss. Uses a private mixer so the live state machine is untouched.
 */
type SheetView = "full" | "face" | "upper" | "side" | "threeQuarter" | "back";
const SHEET_DIR: Record<SheetView, [number, number, Region]> = {
  full: [10, 4, "all"], face: [0, 2, "head"], upper: [0, 3, "toWaist"], side: [90, 3, "all"], threeQuarter: [35, 5, "all"], back: [180, 4, "all"],
};
function DevTools({ instance }: { instance: CharacterInstance | null }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    if (!instance) return;
    const w = window as unknown as Record<string, unknown>;
    w.__r3f = { gl, scene, camera };
    // projected extents of every visible skinned vertex (NDC; inside the view = all within ±1)
    w.__extent = () => {
      camera.updateMatrixWorld();
      const v = new Vector3();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      instance.root.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        for (let p: Object3D | null = m; p; p = p.parent) if (!p.visible) return;
        const pos = m.geometry.getAttribute("position");
        for (let i = 0; i < pos.count; i += 7) {
          m.getVertexPosition(i, v);
          v.applyMatrix4(m.matrixWorld).project(camera);
          x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
        }
      });
      const r = (n: number) => Math.round(n * 1000) / 1000;
      const size = gl.getSize(new Vector2());
      return { x: [r(x0), r(x1)], y: [r(y0), r(y1)], inside: x0 > -1 && x1 < 1 && y0 > -1 && y1 < 1, canvas: [size.x, size.y], heightShare: r((y1 - y0) / 2) };
    };
    const close = () => {
      document.getElementById("__sheet")?.remove();
    };
    w.__sheetClose = close;
    w.__sheet = (ids: string | string[], opts: { frames?: number; view?: SheetView; expr?: string; times?: number[]; cell?: [number, number] } = {}) => {
      close();
      const list = Array.isArray(ids) ? ids : [ids];
      const n = opts.times?.length ?? opts.frames ?? 6;
      const view = opts.view ?? "full";
      const [cw, ch] = opts.cell ?? (view === "face" ? [220, 240] : view === "upper" ? [240, 260] : [200, 330]);
      const pad = 18;
      const canvas = document.createElement("canvas");
      canvas.width = n * cw;
      canvas.height = list.length * (ch + pad);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = "13px sans-serif";
      const anim = instance.animation as unknown as { clips: Map<string, AnimationClip>; paused: boolean };
      const wasPaused = anim.paused;
      anim.paused = true;
      const mixer = new AnimationMixer(instance.root);
      const bones: Bone[] = [];
      instance.root.traverse((o) => {
        if ((o as Bone).isBone) bones.push(o as Bone);
      });
      const pads = measurePads(instance.root, bones);
      const cam = new PerspectiveCamera(FOV, cw / ch, 0.05, 100);
      const pr = gl.getPixelRatio();
      const size = gl.getSize(new Vector2());
      const [az, el, region] = SHEET_DIR[view];
      const dir = new Vector3(Math.sin(az * DEG) * Math.cos(el * DEG), Math.sin(el * DEG), Math.cos(az * DEG) * Math.cos(el * DEG));
      if (opts.expr) {
        instance.expression.setPreset(opts.expr);
        for (let i = 0; i < 30; i++) instance.expression.update(0.1, {}, {}, false);
      }
      list.forEach((id, row) => {
        const clip = anim.clips.get(id);
        const meta = instance.manifest.clips.find((c) => c.id === id);
        instance.outfit.setClipProps(meta?.props ?? []);
        ctx.fillStyle = "#333";
        ctx.fillText(`${id}${clip ? ` (${clip.duration.toFixed(1)}s)` : " — MISSING"}`, 4, row * (ch + pad) + 13);
        if (!clip) return;
        mixer.stopAllAction();
        const action = mixer.clipAction(clip);
        action.reset().play();
        // one shared framing per clip row (union over its frames) so poses compare at one scale
        const times = opts.times ?? Array.from({ length: n }, (_, i) => (clip.duration * i) / Math.max(1, n - (meta?.loop ? 0 : 1)));
        const union = new Box3();
        const tmp = new Box3();
        for (const t of times) {
          action.time = Math.min(t, clip.duration - 1e-3);
          mixer.update(0);
          instance.root.updateMatrixWorld(true);
          union.union(regionBox(instance.root, bones, pads, region, tmp));
        }
        const fit = fitFrame(union, dir, cw / ch, 0.06);
        cam.position.copy(fit.center).addScaledVector(dir, fit.dist);
        cam.lookAt(fit.center);
        times.forEach((t, col) => {
          action.time = Math.min(t, clip.duration - 1e-3);
          mixer.update(0);
          instance.root.updateMatrixWorld(true);
          gl.setScissorTest(true);
          gl.setViewport(0, 0, cw, ch);
          gl.setScissor(0, 0, cw, ch);
          gl.render(scene, cam);
          ctx.drawImage(gl.domElement, 0, gl.domElement.height - ch * pr, cw * pr, ch * pr, col * cw, row * (ch + pad) + pad, cw, ch);
          ctx.fillStyle = "#777";
          ctx.fillText(`${t.toFixed(2)}s`, col * cw + 4, row * (ch + pad) + pad + 14);
        });
      });
      gl.setScissorTest(false);
      gl.setViewport(0, 0, size.x, size.y);
      mixer.stopAllAction();
      mixer.uncacheRoot(instance.root);
      instance.outfit.setClipProps([]);
      anim.paused = wasPaused;
      const div = document.createElement("div");
      div.id = "__sheet";
      div.style.cssText = "position:fixed;inset:0;background:#fff;z-index:9999;display:flex;align-items:flex-start;justify-content:center;overflow:auto;cursor:pointer";
      const img = document.createElement("img");
      img.src = canvas.toDataURL("image/png");
      img.style.cssText = "max-width:100%;max-height:100%;object-fit:contain";
      div.appendChild(img);
      div.onclick = close;
      document.body.appendChild(div);
      return `${list.length} clip(s) × ${n} frames`;
    };
  }, [gl, scene, camera, instance]);
  return null;
}
