import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { CharacterController, CharacterInstance, CharacterSnapshot } from "@smile/character-engine";
import { track } from "../lib/analytics";
import { getPrefs, reducedMotion, usePrefs } from "../lib/prefs";
import { initialEnv } from "../lib/experience";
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
const BASE = `${import.meta.env.BASE_URL}assets/character/bunny/`;

let _model: Promise<ArrayBuffer | undefined> | null = null;
/** The character model, downloaded once (it's preloaded by index.html, so this picks up that same download).
 *  Undefined if it isn't deployed (a missing file comes back as the site's HTML page). */
function modelData(): Promise<ArrayBuffer | undefined> {
  if (_model) return _model;
  _model = fetch(`${BASE}mini_bunny.glb`)
    .then((r) => (r.ok && !(r.headers.get("content-type") ?? "").includes("text/html") ? r.arrayBuffer() : undefined))
    .catch(() => undefined);
  void _model.then((d) => {
    if (!d) _model = null; // let a later attempt retry
  });
  return _model;
}
const modelPresent = () => modelData().then((d) => !!d);

/**
 * Loads Mini Bunny once (lazily) and keeps one instance for the whole site — routes never reload the model.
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

  // Check for the model right away — not after the site settings arrive — so the 3D bunny starts loading at once.
  // If the owner has switched the character off, the settings (when they arrive) turn it off again.
  useEffect(() => {
    if (site.loaded && !site.has("character")) {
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
    // Download the model at the same time as the 3D code (not after it); if this fetch fails the loader retries.
    const glb = modelData();
    // …and the opening scene's backdrop too, so the first frame has everything it needs at once.
    void import("./environments").then((m) => m.preloadEnvironment(initialEnv())).catch(() => undefined);
    const work = Promise.all([import("@smile/minimave"), import("@smile/character-engine"), glb]).then(async ([mm, engine, data]) => ({
      src: await mm.loadBunny(BASE, "blue", data),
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
        const characterController = new engine.CharacterController(inst, (name, props) => track(name, props));
        characterController.playAnimation("greet_wave");
        setController(characterController);
        setSnapshot(inst.snapshot());
        setPhase("ready");
        track("asset_load", { ms: Math.round(performance.now() - t0), ok: true });
        void import("./environments").then((m) => m.preloadIdleEnvironments());
        if (import.meta.env.DEV) (window as unknown as { __mave?: CharacterInstance }).__mave = inst;
      })
      .catch((e: unknown) => {
        if (my !== attempt.current) return;
        console.error(e);
        setPhase("failed");
        setError((e as Error)?.message === "timeout" ? "Bunny is taking too long to load (slow connection?)." : "Bunny couldn't load.");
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
