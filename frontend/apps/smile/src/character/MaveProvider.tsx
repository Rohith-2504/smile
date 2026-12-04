import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { CharacterController, CharacterInstance, CharacterSnapshot } from "@smile/character-engine";
import { track } from "../lib/analytics";
import { getPrefs, reducedMotion, usePrefs } from "../lib/prefs";
import { useSite } from "../lib/site";

type Phase = "idle" | "loading" | "ready" | "failed" | "unavailable";
/** Whether the 3D character can be shown on this deployment: the model file is present and the feature is on. */
export type Availability = "checking" | "yes" | "no";
interface MaveState {
  phase: Phase;
  available: Availability;
  instance: CharacterInstance | null;
  controller: CharacterController | null;
  snapshot: CharacterSnapshot | null;
  error: string;
  load: () => void;
  cancel: () => void;
}
const Ctx = createContext<MaveState | null>(null);

const TIMEOUT_MS = 45_000;
const BASE = `${import.meta.env.BASE_URL}assets/character/matt/`;

let _modelPresentPromise: Promise<boolean> | null = null;
/** Is the character model deployed? Cached once per session (HTTP cache allowed) to eliminate repeat HEAD requests. */
function modelPresent(): Promise<boolean> {
  if (_modelPresentPromise) return _modelPresentPromise;
  _modelPresentPromise = fetch(`${BASE}minimave_matt.glb`, { method: "HEAD" })
    .then((r) => r.ok && !(r.headers.get("content-type") ?? "").includes("text/html"))
    .catch(() => false);
  return _modelPresentPromise;
}

/**
 * Loads Maverick once (lazily) and keeps one instance for the whole site — routes never reload the model.
 * The 3D code (three.js, the engine, the character) is only downloaded when he's actually shown, and the site works
 * fully without him: if the model isn't deployed or the owner switched the feature off, pages show his 2D portrait.
 */
export function MaveProvider({ children }: { children: ReactNode }) {
  const site = useSite();
  const [phase, setPhase] = useState<Phase>("idle");
  const [available, setAvailable] = useState<Availability>("checking");
  const [instance, setInstance] = useState<CharacterInstance | null>(null);
  const [controller, setController] = useState<CharacterController | null>(null);
  const [snapshot, setSnapshot] = useState<CharacterSnapshot | null>(null);
  const [error, setError] = useState("");
  const attempt = useRef(0);
  const prefs = usePrefs();

  useEffect(() => {
    if (!site.loaded) return;
    if (!site.has("character")) {
      setAvailable("no");
      return;
    }
    let live = true;
    void modelPresent().then((ok) => live && setAvailable(ok ? "yes" : "no"));
    return () => {
      live = false;
    };
  }, [site]);
  useEffect(() => {
    if (available === "no") setPhase("unavailable");
  }, [available]);

  const load = useCallback(() => {
    if (available !== "yes") return;
    const my = ++attempt.current;
    setPhase("loading");
    setError("");
    const t0 = performance.now();
    const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), TIMEOUT_MS));
    const work = Promise.all([import("@smile/minimave"), import("@smile/character-engine")]).then(async ([mm, engine]) => ({
      src: await mm.loadMiniMave(BASE),
      engine,
    }));
    Promise.race([work, timeout])
      .then(({ src, engine }) => {
        if (my !== attempt.current) return; // cancelled or superseded
        const inst = engine.createCharacter(src);
        const p = getPrefs();
        inst.setReducedMotion(reducedMotion(p));
        inst.audio.setMuted(!p.sound);
        inst.audio.setVolume(p.volume);
        inst.idleLiveliness = p.liveliness === "calm" ? 0.5 : 1;
        setInstance(inst);
        setController(new engine.CharacterController(inst, (name, props) => track(name, props)));
        setSnapshot(inst.snapshot());
        setPhase("ready");
        track("asset_load", { ms: Math.round(performance.now() - t0), ok: true });
        void import("./environments").then((m) => m.preloadIdleEnvironments());
        if (src.loadExtendedMocaps) {
          const warmMocap = () => {
            void src.loadExtendedMocaps?.((clip, meta, info) => {
              inst.registerMocapClip(clip, meta, {
                assetPath: `${BASE}${info.file}`,
                compatibleRig: info.rig,
                requiredMood: info.moods,
                license: info.license,
              });
            });
          };
          const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback;
          if (ric) ric(warmMocap, { timeout: 2200 });
          else window.setTimeout(warmMocap, 900);
        }
        if (import.meta.env.DEV) (window as unknown as { __mave?: CharacterInstance }).__mave = inst;
      })
      .catch((e: unknown) => {
        if (my !== attempt.current) return;
        console.error(e);
        setPhase("failed");
        setError((e as Error)?.message === "timeout" ? "Boss is taking too long to load (slow connection?)." : "Boss couldn't load.");
        track("asset_load", { ms: Math.round(performance.now() - t0), ok: false });
      });
  }, [available]);

  const cancel = useCallback(() => {
    attempt.current++;
    setPhase("failed");
    setError("Loading cancelled.");
  }, []);

  // keep the snapshot fresh for the UI
  useEffect(() => {
    if (!instance) return;
    const refresh = () => setSnapshot(instance.snapshot());
    const off = instance.onChange(refresh);
    const id = window.setInterval(refresh, 250);
    return () => {
      off();
      window.clearInterval(id);
    };
  }, [instance]);

  // visitor preferences → character (sound, motion)
  useEffect(() => {
    if (!instance) return;
    instance.setReducedMotion(reducedMotion(prefs));
    instance.audio.setMuted(!prefs.sound);
    instance.audio.setVolume(prefs.volume);
    instance.idleLiveliness = prefs.liveliness === "calm" ? 0.5 : 1;
    if (!prefs.lookAtCursor) instance.setLookTarget(null);
  }, [instance, prefs]);

  useEffect(() => () => instance?.dispose(), [instance]);

  return <Ctx.Provider value={{ phase, available, instance, controller, snapshot, error, load, cancel }}>{children}</Ctx.Provider>;
}

export function useMave(): MaveState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useMave outside MaveProvider");
  return v;
}

/** True once we know the 3D character can be shown here (false while checking). */
export function useHasCharacter(): boolean {
  return useMave().available === "yes";
}
