import {
  ACESFilmicToneMapping,
  Box3,
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createCharacter, type CharacterInstance } from "@smile/character-engine";
import { loadBunny } from "./bunny";

export type ViewerFraming = "face" | "upper" | "full";

/**
 * A small stand-alone 3D view of the Mini Bunny (plain three.js, no React renderer): used by the owner's
 * "Bunny Character Controls" preview. It pauses when hidden, survives a lost WebGL context, and renders only while
 * on screen.
 */
export class BunnyViewer {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(30, 1, 0.05, 50);
  inst: CharacterInstance | null = null;
  private raf = 0;
  private last = 0;
  private framing: ViewerFraming = "upper";
  private target = new Vector3(0, 1, 0);
  private dist = 4;
  private lost = false;
  private readonly ro: ResizeObserver | null;
  private readonly onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
    cancelAnimationFrame(this.raf);
  };
  private readonly onRestored = () => {
    this.lost = false;
    this.start();
  };
  private readonly onVis = () => (document.hidden ? cancelAnimationFrame(this.raf) : this.start());

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    const pm = new PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.add(new HemisphereLight(new Color("#fff6ec"), new Color("#d9e4cf"), 0.9));
    const key = new DirectionalLight(new Color("#fff0dd"), 1.6);
    key.position.set(2, 4, 5);
    this.scene.add(key);
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onRestored);
    document.addEventListener("visibilitychange", this.onVis);
    this.ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => this.resize()) : null;
    this.ro?.observe(canvas);
    this.resize();
  }

  /** Loads the bunny from `base` (the folder holding mini_bunny.glb). */
  async load(base: string): Promise<CharacterInstance> {
    const src = await loadBunny(base, "blue");
    const inst = createCharacter(src);
    this.inst = inst;
    this.scene.add(inst.stage);
    inst.attachRenderer(this.renderer);
    this.setFraming(this.framing);
    this.start();
    return inst;
  }

  setFraming(f: ViewerFraming): void {
    this.framing = f;
    if (!this.inst) return;
    const box = new Box3().setFromObject(this.inst.root, true);
    const h = box.max.y - box.min.y;
    const centre = box.getCenter(new Vector3());
    if (f === "face") {
      this.target.set(centre.x, box.min.y + h * 0.64, centre.z);
      this.dist = h * 1.05;
    } else if (f === "upper") {
      this.target.set(centre.x, box.min.y + h * 0.62, centre.z);
      this.dist = h * 2.1;
    } else {
      this.target.set(centre.x, box.min.y + h * 0.5, centre.z);
      this.dist = h * 3.3;
    }
  }

  /** Puts the camera in front of the bunny for the current framing. */
  placeCamera(): void {
    this.camera.position.set(this.target.x, this.target.y + this.dist * 0.04, this.target.z + this.dist);
    this.camera.lookAt(this.target);
  }

  private resize(): void {
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private start(): void {
    cancelAnimationFrame(this.raf);
    if (this.lost || document.hidden) return;
    this.last = performance.now();
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.placeCamera();
      if (this.inst) {
        this.inst.setLookTarget(this.camera.position);
        this.inst.update(dt);
      }
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(tick);
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    document.removeEventListener("visibilitychange", this.onVis);
    this.inst?.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
