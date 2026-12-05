import { Euler, Group, Quaternion, Vector3, type AnimationClip, type Bone, type Object3D, type WebGLRenderer } from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { AnimationController, IDLE_CLIP } from "./animation";
import { AnimationRegistry, type AnimationRegistryEntry } from "./animationRegistry";
import { AudioController, type AudioStatus, type Caption } from "./audio";
import { detectIntent, type ConversationReaction } from "./conversation";
import { BlinkController } from "./blink";
import { ExpressionController } from "./expression";
import { ExpressionDirector, type ExpressionSource } from "./expressionDirector";
import { textToVisemeTimeline, VisemeScheduler } from "./lipsync";
import { AssetsNotBuiltError, fetchManifest, resolveAssetUrl } from "./manifest";
import { OutfitController } from "./outfit";
import { SceneObjectRegistry, type SceneObjectDef } from "./registry";
import { PerfStats } from "./perf";
import { CharacterStateMachine, Priority, type CharacterState, type EnterInfo, type TransitionResult } from "./stateMachine";
import type { SongDef } from "./songs";
import type { CharacterManifest, CharacterRig, ManifestClip, MorphWeights } from "./types";

export type AssetStatus = "pending" | "loading" | "loaded" | "missing" | "error";

export interface LoadProgress {
  asset: string;
  status: AssetStatus;
  detail?: string;
  progress?: number;
}

export interface LoadOptions {
  onProgress?: (p: LoadProgress) => void;
}

function makeLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

function loadGltf(url: string, onProgress?: (fraction: number) => void): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    makeLoader().load(
      url,
      resolve,
      (e) => {
        if (e.lengthComputable) onProgress?.(e.loaded / e.total);
      },
      (err) => reject(err instanceof Error ? err : new Error(String((err as ErrorEvent)?.message ?? err))),
    );
  });
}

/** Loads manifest + character GLB and returns a ready CharacterInstance. */
export async function loadCharacter(manifestUrl: string, opts: LoadOptions = {}): Promise<CharacterInstance> {
  const report = opts.onProgress ?? (() => {});
  const perf = new PerfStats();
  const t0 = performance.now();
  report({ asset: "manifest.json", status: "loading" });
  let manifest: CharacterManifest;
  try {
    manifest = await fetchManifest(manifestUrl);
  } catch (e) {
    report({ asset: "manifest.json", status: e instanceof AssetsNotBuiltError ? "missing" : "error", detail: (e as Error).message });
    throw e;
  }
  perf.recordLoad("manifest", performance.now() - t0);
  report({ asset: "manifest.json", status: "loaded" });

  const glbUrl = resolveAssetUrl(manifestUrl, manifest.glb);
  report({ asset: manifest.glb, status: "loading", progress: 0 });
  const t1 = performance.now();
  let gltf: GLTF;
  try {
    gltf = await loadGltf(glbUrl, (f) => report({ asset: manifest.glb, status: "loading", progress: f }));
  } catch (e) {
    const msg = (e as Error).message;
    const missing = /404|Unexpected token|not valid JSON|JSON\.parse|Unsupported asset/i.test(msg);
    report({ asset: manifest.glb, status: missing ? "missing" : "error", detail: msg });
    throw missing ? new AssetsNotBuiltError(glbUrl, msg) : e;
  }
  perf.recordLoad("character glb", performance.now() - t1);
  report({ asset: manifest.glb, status: "loaded", progress: 1 });
  return new CharacterInstance(manifestUrl, manifest, gltf, perf, report);
}

/** A character assembled at runtime (code or packaged GLB): same scene contract as a GLB, plus a manifest. */
export interface CharacterSource {
  manifest: CharacterManifest;
  scene: Object3D;
  animations: AnimationClip[];
  /** Props/accessories/furniture, created only when first shown. */
  objects?: SceneObjectDef[];
  applyOutfitStyle?: (style: OutfitStyleSpec) => void;
  /** Character-specific layer (face drawn in code, body language, touch), made once the instance exists. */
  createRig?: (inst: CharacterInstance) => CharacterRig;
}

/** Wraps a code-built character (e.g. @smile/minimave) in a CharacterInstance. */
export function createCharacter(source: CharacterSource, opts: LoadOptions = {}): CharacterInstance {
  const report = opts.onProgress ?? (() => {});
  const perf = new PerfStats();
  report({ asset: "character", status: "loaded", progress: 1 });
  return new CharacterInstance(
    "code:",
    source.manifest,
    { scene: source.scene, animations: source.animations, objects: source.objects, applyOutfitStyle: source.applyOutfitStyle, createRig: source.createRig },
    perf,
    report,
  );
}

export interface OutfitStyleSpec {
  id: string;
  shirtTint?: string;
  jeansTint?: string;
  shoesTint?: string;
  shirtContrast?: number;
  shirtLum?: number;
  weave?: "oxford" | "denim" | "knit" | "linen";
  pattern?: "solid" | "microcheck" | "heather" | "stripe";
}

export interface CharacterSceneSource {
  scene: Object3D;
  animations: AnimationClip[];
  objects?: SceneObjectDef[];
  applyOutfitStyle?: (style: OutfitStyleSpec) => void;
  createRig?: (inst: CharacterInstance) => CharacterRig;
}

export interface CharacterSnapshot {
  state: CharacterState;
  holdPriority: string;
  clip: string;
  outfit: string;
  expression: string;
  expressionOverride: string | null;
  /** Who asked for the face on show (state, idle, chat, touch, music, user, preview ...). */
  expressionSource: ExpressionSource;
  audio: AudioStatus;
  caption: Caption | null;
  lipSyncApproximate: boolean;
  /** Active conversation moment (e.g. "working", "relaxing"), or null. */
  moment: string | null;
  lastReaction: ConversationReaction | null;
  reducedMotion: boolean;
  animationPaused: boolean;
  missingClips: string[];
  missingNodes: string[];
  lastTransition: EnterInfo | null;
  lastRejection: string | null;
}

/**
 * CharacterInstance: one character on stage. Owns every controller and keeps them independent:
 * - outfit state (OutfitController)        — node visibility only
 * - animation state (AnimationController)  — driven by the state machine
 * - expression state (ExpressionController) — preset from state, or a user override
 * - audio state (AudioController)          — songs/speech, lip-sync layer
 * The CharacterStateMachine is the single controller deciding which state/clip is active.
 */
export class CharacterInstance {
  /** Add this to your scene. Contains the character. */
  readonly stage = new Group();
  /** The character's own root. */
  readonly root: Object3D;
  readonly outfit: OutfitController;
  /** Every non-character scene object (props, accessories, furniture) — nothing else may be added. */
  readonly objects: SceneObjectRegistry;
  readonly expression: ExpressionController;
  readonly blink = new BlinkController();
  readonly animation: AnimationController;
  readonly animRegistry: AnimationRegistry;
  readonly sm = new CharacterStateMachine();
  readonly audio = new AudioController();
  readonly lipSync = new VisemeScheduler({ approximate: true, source: "none", cues: [] });
  readonly hipsRest = new Vector3();
  private externalAudioPlaying = false;
  private externalAudioTime = 0;
  private externalLipSync = new VisemeScheduler({ approximate: true, source: "none", cues: [] });
  private requestedSpeed = 1;
  private _moment: string | null = null;
  private _lastReaction: ConversationReaction | null = null;
  /** Layered face requests (chat, touch, music, owner preview ...) over the face the behaviour state asks for. */
  readonly director = new ExpressionDirector();
  private stateExpression = "friendly";
  private shownSource: ExpressionSource = "state";
  /** Optional character-specific layer (see CharacterRig). */
  readonly rig: CharacterRig | null = null;
  private clock = 0;
  private _reducedMotion = false;
  private lastTransition: EnterInfo | null = null;
  private lastRejection: string | null = null;
  private changeListeners = new Set<() => void>();
  /** A clip to play when the current once-clip ends (e.g. sit down → the seated moment). */
  private chain: string | null = null;
  // idle behaviour (variations with cooldowns)
  private idleNextMs = 11000;
  /** 1 = default; 0.5 = calm (idle variations half as often); 0 = no idle variations at all. */
  idleLiveliness = 1;
  private idleRecent: string[] = [];
  private _ambientPose: string | null = null;
  private footBones: Bone[] = [];
  private restFootY = 0;
  private baseRootY = 0;
  // look-at layer (head + eyes toward the viewer)
  private lookTarget: Vector3 | null = null;
  private lookOn = true;
  private look = { yaw: 0, pitch: 0, sx: 0, sy: 0, sNext: 0, t: 0 };
  private headBone: Bone | null = null;
  private neckBone: Bone | null = null;
  private chestBone: Bone | null = null;
  /** Pose of each look bone before/after the look turn was added last frame (see applyLook). */
  private lookPose = new Map<Bone, { base: Quaternion; applied: Quaternion }>();
  private headRestFwd = new Quaternion();
  private outfitStyler: ((style: OutfitStyleSpec) => void) | null = null;

  constructor(
    readonly manifestUrl: string,
    readonly manifest: CharacterManifest,
    readonly gltf: CharacterSceneSource,
    readonly perf: PerfStats,
    private readonly report: (p: LoadProgress) => void = () => {},
  ) {
    this.stage.name = "character_stage";
    this.root = gltf.scene;
    this.root.traverse((o) => {
      o.frustumCulled = false; // skinned meshes move outside their bind-pose bounds
      if ((o as { isMesh?: boolean }).isMesh) {
        // fur layers only receive light: casting from every layer would cost N shadow passes and puff up the shadow
        o.castShadow = !o.userData.furShell;
        o.receiveShadow = true;
      }
    });
    this.stage.add(this.root);
    this.root.updateMatrixWorld(true);
    this.root.getObjectByName("Hips")?.getWorldPosition(this.hipsRest);

    this.objects = new SceneObjectRegistry(this.root, gltf.objects ?? []);
    this.objects.onChange(() => this.emitChange());
    this.outfit = new OutfitController(this.root, manifest, this.objects);
    this.expression = new ExpressionController(this.root, manifest.expressions);
    this.animation = new AnimationController(this.root, gltf.animations, manifest.clips);
    this.animRegistry = new AnimationRegistry(manifest.clips);

    this.animation.onProps((props) => this.outfit.setClipProps(props));
    this.animation.onFinished((id) => this.handleClipFinished(id));
    this.sm.onEnter((info) => this.handleEnter(info));
    this.audio.onEnd((reason) => {
      if (reason === "ended") this.sm.audioEnded();
      else if (this.sm.state === "SINGING" || this.sm.state === "SPEAKING") this.sm.stop("audio stopped");
      this.emitChange();
    });
    this.audio.onChange(() => this.emitChange());

    if (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches) this._reducedMotion = true;
    this.root.traverse((o) => {
      if ((o as Bone).isBone && o.name === "Head") this.headBone = o as Bone;
      if ((o as Bone).isBone && o.name === "Neck") this.neckBone = o as Bone;
      if ((o as Bone).isBone && (o.name === "Chest" || o.name === "Spine2") && !this.chestBone) this.chestBone = o as Bone;
      if ((o as Bone).isBone && /^(Left|Right)(Foot|ToeBase)$/.test(o.name)) this.footBones.push(o as Bone);
    });
    if (this.headBone) this.headBone.getWorldQuaternion(this.headRestFwd);
    this.baseRootY = this.root.position.y;
    this.restFootY = this.measureFootLocalY();
    this.outfitStyler = gltf.applyOutfitStyle ?? null;
    this.sm.loaded();
    (this as { rig: CharacterRig | null }).rig = gltf.createRig ? gltf.createRig(this) : null;
  }

  // ---------- public API ----------

  onChange(fn: () => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }

  attachRenderer(renderer: WebGLRenderer): void {
    this.perf.attach(renderer);
    this.rig?.attachRenderer?.(renderer);
  }

  setOutfit(id: string): void {
    this.outfit.setOutfit(id);
    this.emitChange();
  }

  applyOutfitStyle(style: OutfitStyleSpec): boolean {
    if (!this.outfitStyler) return false;
    this.outfitStyler(style);
    this.emitChange();
    return true;
  }

  /** Set the environment-matched ambient resting pose (e.g. "idle_breath", "idle_casual_forward", "idle_pocket_one"). */
  setAmbientPose(clip: string | null): void {
    const prevIdle = this.activeIdleClip;
    this._ambientPose = clip && this.animation.has(clip) ? clip : null;
    const nextIdle = this.activeIdleClip;
    if (this.sm.state === "IDLE" && (this.animation.current === prevIdle || this.animation.current === IDLE_CLIP)) {
      this.animation.play(nextIdle, { fade: 0.58 });
      this.emitChange();
    }
  }

  get activeIdleClip(): string {
    return this._ambientPose && this.animation.has(this._ambientPose) ? this._ambientPose : IDLE_CLIP;
  }

  setAccessory(id: string, visible: boolean): void {
    this.outfit.setAccessory(id, visible);
    this.emitChange();
  }

  setProp(id: string, visible: boolean): void {
    this.outfit.setUserProp(id, visible);
    this.emitChange();
  }

  /** User expression override (independent of body animation). `null` returns to state-driven. */
  setExpressionOverride(name: string | null): void {
    this.express(name, { source: "user" });
  }

  /**
   * Ask for a face from a source (chat, touch, music, idle mood, owner preview ...), optionally for `holdMs`.
   * Higher sources win; when a request ends the next one shows, down to the behaviour state's face. Unknown names
   * are ignored (the face stays as it is). `null` clears that source.
   */
  express(name: string | null, opts: { source?: ExpressionSource; holdMs?: number } = {}): boolean {
    if (name && !(name in this.manifest.expressions)) return false;
    this.director.set(opts.source ?? "user", name, opts.holdMs ?? 0);
    this.applyExpression();
    this.emitChange();
    return true;
  }

  /** Re-resolve which face to show; switches the blend target only when it changes. */
  private applyExpression(): void {
    const r = this.director.resolve(this.stateExpression);
    if (r.source !== this.shownSource) {
      this.shownSource = r.source;
      this.emitChange();
    }
    if (r.name !== this.expression.preset) this.expression.setPreset(r.name);
  }

  private get _expressionOverride(): string | null {
    return this.shownSource === "state" ? null : this.expression.preset;
  }

  /** Request a state (UI buttons, chat reactions). */
  requestState(state: CharacterState, priority: Priority = Priority.USER, clip?: string, speed?: number): TransitionResult {
    if (state !== "MOMENT" && priority >= Priority.USER) this._moment = null;
    this.requestedSpeed = speed ?? this.animRegistry.get(clip ?? "")?.transition.speed ?? 1;
    const r = this.sm.request(state, { priority, clip });
    this.lastRejection = r.accepted ? null : r.reason;
    this.emitChange();
    return r;
  }

  /** Play any manifest clip as a user action, routed through the state machine. */
  playClip(id: string, opts: { speed?: number } = {}): TransitionResult {
    const meta = this.clipMeta(id);
    if (meta?.group === "dance") return this.requestState("DANCING", Priority.USER, id, opts.speed);
    if (meta?.group === "sing") return this.requestState("SINGING", Priority.USER, id, opts.speed);
    // seated clips: sit down into the armchair first when standing
    if (this.needsSitDown(id)) {
      const r = this.requestState(CLIP_STATE[id] ?? "SITTING", Priority.USER, "sit_down", opts.speed);
      if (r.accepted) this.chain = id;
      return r;
    }
    const mapped = CLIP_STATE[id] ?? (meta?.group === "gesture" ? "GESTURING" : undefined);
    if (mapped) return this.requestState(mapped, Priority.USER, id, opts.speed);
    // Other gestures/activities play under IDLE, held at USER priority until they finish or stop().
    return this.requestState("IDLE", Priority.USER, id, opts.speed);
  }

  /** Register a lazy-loaded motion-capture clip into animation controller, manifest, and AnimationRegistry. */
  registerMocapClip(clip: AnimationClip, meta: ManifestClip, extra: Partial<AnimationRegistryEntry> = {}): void {
    this.animation.registerClip(clip, meta);
    if (!this.manifest.clips.some((c) => c.id === meta.id)) {
      this.manifest.clips.push(meta);
    }
    this.animRegistry.registerManifestClip(meta, extra.assetPath ?? "/assets/character/matt/mocap/", extra);
    this.emitChange();
  }

  /** Drive musical lip-sync & expressive singing pose when playing local Music Corner tracks. */
  driveExternalMusicSync(active: boolean, currentTimeSec: number, durationSec: number, lyricsHint = "la la na na raagam smile"): void {
    if (!active) {
      if (this.externalAudioPlaying) {
        this.externalAudioPlaying = false;
        if (this.sm.state === "SINGING" && this.audio.state === "idle") {
          this.sm.stop("music ended");
        }
      }
      return;
    }
    if (!this.externalAudioPlaying) {
      this.externalAudioPlaying = true;
      const phrase = Array.from({ length: 16 }, () => lyricsHint).join(" ");
      this.externalLipSync.setTimeline(textToVisemeTimeline(phrase, { duration: Math.max(8, durationSec || 32) }));
      if (this.sm.state !== "SINGING" && this.sm.state !== "DANCING") {
        this.requestState("SINGING", Priority.AUDIO, "sing_gesture");
      }
    }
    this.externalAudioTime = currentTimeSec;
  }

  async playSong(def: SongDef): Promise<void> {
    const r = this.requestState("SINGING", Priority.USER);
    if (!r.accepted) return;
    await this.audio.playSong(def);
    this.emitChange();
  }

  speak(text: string): boolean {
    const r = this.requestState("SPEAKING", Priority.USER);
    if (!r.accepted) return false;
    const ok = this.audio.speak(text);
    if (!ok) this.sm.stop("speech synthesis unavailable");
    return ok;
  }

  /** Stop / safety: silence audio, leave scenes, return to IDLE. Always works. */
  stop(): void {
    this.audio.stop();
    this._moment = null;
    this.chain = null;
    this.sm.stop("user stop");
    this.animation.paused = false;
    this.emitChange();
  }

  setAnimationPaused(paused: boolean): void {
    this.animation.paused = paused;
    this.emitChange();
  }

  setReducedMotion(on: boolean): void {
    this._reducedMotion = on;
    this.emitChange();
  }

  get reducedMotion(): boolean {
    return this._reducedMotion;
  }

  // ---------- conversation moments ----------

  /** Start a conversation moment from the manifest (props + clip + expression), e.g. "working". */
  startMoment(id: string): TransitionResult {
    const m = this.manifest.moments?.find((x) => x.id === id);
    if (!m) return { accepted: false, reason: `unknown moment "${id}"` };
    // a visitor's message (or a deliberate tap) is a user action: it may interrupt held gestures
    const sitFirst = this.needsSitDown(m.clip);
    const r = this.sm.request("MOMENT", { priority: Priority.USER, clip: sitFirst ? "sit_down" : m.clip });
    if (r.accepted) {
      if (sitFirst) this.chain = m.clip;
      this._moment = id;
      if (m.expression) this.director.set("moment", m.expression);
      this.applyExpression();
    }
    this.lastRejection = r.accepted ? null : r.reason;
    this.emitChange();
    return r;
  }

  endMoment(): void {
    if (this._moment === null) return;
    this._moment = null;
    this.director.set("moment", null);
    if (this.sm.state === "MOMENT") {
      // seated moments end by standing up out of the chair, not by sliding back to idle
      if (this.isSeated() && this.animation.has("stand_up")) this.sm.request("IDLE", { priority: Priority.USER, clip: "stand_up", reason: "moment ended" });
      else this.sm.stop("moment ended");
    }
    this.emitChange();
  }

  /** Point the head and eyes toward a world position (e.g. the camera). `null` = forward. */
  setLookTarget(p: Vector3 | null): void {
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)) (this.lookTarget ??= new Vector3()).copy(p);
    else this.lookTarget = null; // a non-finite target (e.g. a camera not solved yet) must never reach the skeleton
  }
  /** Enable/disable the look-at layer. */
  setLookAt(on: boolean): void {
    this.lookOn = on;
    this.emitChange();
  }
  get lookAtEnabled(): boolean {
    return this.lookOn;
  }

  get moment(): string | null {
    return this._moment;
  }

  /**
   * React to a chat message: picks a conversation moment or a short reaction from keywords.
   * Props appear only while the moment lasts. Pure local keyword rules; no data leaves the page.
   */
  reactToMessage(text: string): ConversationReaction {
    const reaction = detectIntent(text, this.manifest.moments ?? []);
    this._lastReaction = reaction;
    if (reaction.kind === "moment") this.startMoment(reaction.id);
    else if (reaction.kind === "end") this.endMoment();
    else if (reaction.kind === "state") {
      if (this._moment && reaction.keepMoment) {
        if (reaction.expression) this.express(reaction.expression, { source: "chat", holdMs: 5000 });
      } else {
        this._moment = null;
        this.sm.request(reaction.state, { priority: Priority.USER, clip: reaction.clip });
      }
    }
    this.emitChange();
    return reaction;
  }

  // ---------- frame update ----------

  update(dt: number): void {
    this.perf.frame(dt);
    this.clock += dt;
    this.audio.update();
    this.sm.tick();
    this.applyExpression();
    // undo last frame's additive layers (look turn first, then the rig's body language) before the clip writes
    this.undoLook();
    this.rig?.restore();

    // Reduced motion: freeze the ambient idle loop once the crossfade has settled.
    const freezeIdle = this._reducedMotion && this.sm.state === "IDLE" && this.animation.current === this.activeIdleClip && this.sm.timeInState() > 500;
    this.animation.setTimeScale(freezeIdle ? 0 : 1);
    this.animation.update(dt);
    this.enforceFootGrounding(dt);
    this.idleBehaviour();

    let visemes: MorphWeights = {};
    if (this.audio.state !== "idle") {
      if (this.lipSync.timeline !== this.audio.timeline) this.lipSync.setTimeline(this.audio.timeline);
      visemes = this.lipSync.sample(this.audio.currentTime());
    } else if (this.externalAudioPlaying) {
      visemes = this.externalLipSync.sample(this.externalAudioTime);
    }
    if (this.animation.paused || !this.lookOn) this.expression.gaze = { x: 0, y: 0 };
    const blink = this.blink.update(dt, this.expression.eyesClosed());
    this.expression.update(dt, blink, visemes, this._reducedMotion);
    this.rig?.update({
      dt,
      time: this.clock,
      state: this.sm.state,
      clip: this.animation.current,
      expression: this.expression.preset,
      weights: this.expression.output,
      reducedMotion: this._reducedMotion,
      paused: this.animation.paused,
    });
    if (!this.animation.paused) this.applyLook(dt);
  }

  snapshot(): CharacterSnapshot {
    return {
      state: this.sm.state,
      holdPriority: Priority[this.sm.holdPriority],
      clip: this.animation.current,
      outfit: this.outfit.outfit,
      expression: this.expression.preset,
      expressionOverride: this._expressionOverride,
      expressionSource: this.shownSource,
      audio: this.audio.status(),
      caption: this.audio.caption(),
      lipSyncApproximate: this.audio.timeline.approximate,
      moment: this._moment,
      lastReaction: this._lastReaction,
      reducedMotion: this._reducedMotion,
      animationPaused: this.animation.paused,
      missingClips: [...this.animation.missing],
      missingNodes: [...this.outfit.missingNodes],
      lastTransition: this.lastTransition,
      lastRejection: this.lastRejection,
    };
  }

  dispose(): void {
    this.rig?.dispose?.();
    this.audio.dispose();
    this.animation.stopAll();
    this.animation.mixer.uncacheRoot(this.root);
    this.objects.dispose();
    this.stage.removeFromParent();
  }

  // ---------- internals ----------

  private clipMeta(id: string): ManifestClip | undefined {
    return this.manifest.clips.find((c) => c.id === id);
  }

  private clipSeated(id: string): boolean {
    return Boolean(this.clipMeta(id)?.props?.includes("prop_seat"));
  }
  private isSeated(): boolean {
    const cur = this.animation.current;
    return this.clipSeated(cur) && cur !== "stand_up";
  }
  private needsSitDown(id: string): boolean {
    return this.clipSeated(id) && id !== "sit_down" && id !== "stand_up" && !this.isSeated() && this.animation.has("sit_down");
  }

  private measureFootLocalY(): number {
    if (!this.footBones.length) return 0;
    this.stage.updateMatrixWorld(true);
    const v = new Vector3();
    let minY = Infinity;
    for (const f of this.footBones) {
      f.getWorldPosition(v);
      const y = v.y - this.stage.position.y;
      if (Number.isFinite(y)) minY = Math.min(minY, y);
    }
    return Number.isFinite(minY) ? minY : 0;
  }

  /** Prevents mid-crossfade or minor joint blends from sinking shoe soles below the stage floor. */
  private enforceFootGrounding(dt: number): void {
    if (!this.footBones.length || this.isSeated()) {
      this.root.position.y += (this.baseRootY - this.root.position.y) * Math.min(1, dt * 12);
      return;
    }
    const lift = this.root.position.y - this.baseRootY;
    const unshiftedMinY = this.measureFootLocalY() - lift;
    const sink = this.restFootY - unshiftedMinY;
    const targetY = sink > 0.002 ? this.baseRootY + sink : this.baseRootY;
    this.root.position.y += (targetY - this.root.position.y) * Math.min(1, dt * 18);
  }

  /** Idle variations: every 10–18 s of plain idling, one calm short variation (never the same twice in a row). */
  private idleBehaviour(): void {
    if (this.sm.state !== "IDLE" || this.animation.current !== this.activeIdleClip || this._reducedMotion || this.animation.paused) return;
    if (this.idleLiveliness <= 0 || this.sm.timeInState() < this.idleNextMs / Math.max(0.05, this.idleLiveliness)) return;
    const pool = (this.manifest.idleVariants ?? []).filter((v) => this.animation.has(v) && !this.idleRecent.includes(v));
    if (!pool.length) {
      this.idleRecent = [];
      return;
    }
    const v = pool[Math.floor(Math.random() * pool.length)];
    this.idleRecent = [...this.idleRecent.slice(-1), v];
    this.sm.request("IDLE", { priority: Priority.AMBIENT, clip: v, reason: "idle variation" });
  }

  /** A bone the current clip does not animate keeps last frame's look turn; undo it first, or the turn would pile up
   *  every frame and spin the body round. */
  private undoLook(): void {
    for (const [bone, pose] of this.lookPose) if (bone.quaternion.equals(pose.applied)) bone.quaternion.copy(pose.base);
  }

  /** Look-at: turn chest (when the rig has one), neck and head toward the target within limits; the eyes cover the rest. */
  private applyLook(dt: number): void {
    const head = this.headBone, neck = this.neckBone;
    if (!head || !neck) return;
    const W: Partial<Record<CharacterState, number>> = {
      IDLE: 1, LISTENING: 1, SPEAKING: 1, THINKING: 0.4, GREETING: 0.9, HAPPY: 0.7, LAUGHING: 0.5, CARING: 1, MISCHIEVOUS: 0.8,
      SINGING: 0.6, DANCING: 0.35, SLEEPY: 0.3, GOODNIGHT: 0.7, MOMENT: 0.25, SITTING: 0.9, WALKING: 0.6, RUNNING: 0.4,
      SLEEPING: 0, CELEBRATING: 0.4, GESTURING: 0.7,
    };
    let w = this.lookOn && this.lookTarget ? (W[this.sm.state] ?? 0) : 0;
    const cur = this.animation.current;
    if (cur === "look_around" || cur === "look_visitor") w *= 0.2; // these clips direct the head themselves
    this.root.updateMatrixWorld(true);
    const hp = head.getWorldPosition(new Vector3());
    const headQ = head.getWorldQuaternion(new Quaternion());
    // current facing of the animated head (rest forward = +Z of the character)
    const rootQ = this.root.getWorldQuaternion(new Quaternion());
    const fwd = new Vector3(0, 0, 1).applyQuaternion(headQ.clone().multiply(this.headRestFwd.clone().invert()).premultiply(rootQ.clone().invert()));
    const curYaw = Math.atan2(fwd.x, fwd.z), curPitch = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
    let wantYaw = curYaw, wantPitch = curPitch;
    if (w > 0 && this.lookTarget) {
      const d = this.lookTarget.clone().sub(hp).applyQuaternion(rootQ.clone().invert());
      wantYaw = Math.atan2(d.x, d.z);
      wantPitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    }
    const lim = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    const DEG = Math.PI / 180;
    const dy = lim(wantYaw - curYaw, 40 * DEG) * w, dp = lim(wantPitch - curPitch, 20 * DEG) * w;
    if (!Number.isFinite(dy) || !Number.isFinite(dp)) return;
    // critically damped follow (no snapping when the camera or the clip moves)
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 6.5);
    this.look.yaw += (dy - this.look.yaw) * k;
    this.look.pitch += (dp - this.look.pitch) * k;
    const up = new Vector3(0, 1, 0).applyQuaternion(rootQ);
    const chest = this.chestBone;
    const shares: [Bone, number, number][] = chest
      ? [[chest, 0.2, 0.1], [neck, 0.35, 0.35], [head, 0.45, 0.55]]
      : [[neck, 0.4, 0.4], [head, 0.6, 0.6]];
    for (const [bone, share, pitchShare] of shares) {
      const base = bone.quaternion.clone();
      const bq = bone.getWorldQuaternion(new Quaternion());
      const right = new Vector3(1, 0, 0).applyQuaternion(rootQ).applyAxisAngle(up, this.look.yaw * share);
      const add = new Quaternion().setFromAxisAngle(up, this.look.yaw * share).multiply(new Quaternion().setFromAxisAngle(right, -this.look.pitch * pitchShare));
      const pq = bone.parent!.getWorldQuaternion(new Quaternion());
      bone.quaternion.copy(pq.invert().multiply(add.multiply(bq)));
      bone.updateMatrixWorld(true);
      this.lookPose.set(bone, { base, applied: bone.quaternion.clone() });
    }
    // eyes: the remaining angle, plus small saccades every 0.6–2.5 s
    this.look.t += dt;
    if (this.look.t > this.look.sNext) {
      this.look.t = 0;
      this.look.sNext = 0.6 + Math.random() * 1.9;
      this.look.sx = (Math.random() - 0.5) * 0.12;
      this.look.sy = (Math.random() - 0.5) * 0.08;
    }
    const remYaw = (wantYaw - curYaw) * w - this.look.yaw, remPitch = (wantPitch - curPitch) * w - this.look.pitch;
    this.expression.gaze = w > 0 ? { x: lim(remYaw / (25 * DEG), 0.8) + this.look.sx, y: lim(remPitch / (18 * DEG), 0.6) + this.look.sy } : { x: this.look.sx * 0.5, y: this.look.sy * 0.5 };
    void Euler;
  }

  private handleEnter(info: EnterInfo): void {
    this.lastTransition = info;
    const targetClip = info.state === "IDLE" && info.clip === IDLE_CLIP ? this.activeIdleClip : info.clip;
    if (info.state === "IDLE" && targetClip === this.activeIdleClip) this.idleNextMs = 10000 + Math.random() * 8000;
    if (info.state !== "MOMENT") this._moment = null;
    const res = this.animation.play(targetClip, { speed: this.requestedSpeed });
    this.requestedSpeed = 1;
    if (res.fallback) this.lastRejection = `clip "${targetClip}" missing — playing ${res.played || "nothing"}`;
    this.stateExpression = info.expression;
    this.applyExpression();
    if (info.state === "SLEEPY" || info.state === "GOODNIGHT") this.blink.trigger();
    this.emitChange();
  }

  private handleClipFinished(id: string): void {
    // chained clips continue in the same state (sit down → seated loop / seated moment)
    const next = this.chain ?? this.clipMeta(id)?.next;
    if (next && this.animation.current === id && this.animation.has(next)) {
      this.chain = null;
      this.animation.play(next, { fade: 0.25 });
      this.emitChange();
      return;
    }
    this.sm.clipFinished(id);
  }

  private emitChange(): void {
    for (const l of this.changeListeners) l();
  }
}

/** Default state for clips that correspond to a behavioural state. */
const CLIP_STATE: Record<string, CharacterState> = {
  sit_down: "SITTING",
  sit: "SITTING",
  walk: "WALKING",
  run: "RUNNING",
  sleep: "SLEEPING",
  celebrate: "CELEBRATING",
  mocap_cheer: "CELEBRATING",
  greet_wave: "WAVING",
  mocap_wave: "WAVING",
  listen_nod: "LISTENING",
  mocap_think: "THINKING",
  mocap_clap: "HAPPY",
  talk_gesture: "TALKING",
  mocap_talk: "TALKING",
  idle_pocket_one: "RELAXED",
  goodbye_wave: "GOODNIGHT",
};
