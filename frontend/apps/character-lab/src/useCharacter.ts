import { useEffect, useRef, useState } from "react";
import {
  AssetsNotBuiltError,
  createCharacter,
  type CharacterInstance,
  type CharacterSnapshot,
  type LoadProgress,
} from "@smile/character-engine";
import { loadMiniMave } from "@smile/minimave";

export const MANIFEST_URL = `${import.meta.env.BASE_URL}assets/character/manifest.json`;

export type LabPhase = "loading" | "ready" | "missing" | "error";

export interface LabState {
  phase: LabPhase;
  message: string;
  assets: Record<string, LoadProgress>;
  instance: CharacterInstance | null;
  snapshot: CharacterSnapshot | null;
  reload: () => void;
}

/** Loads the character once (StrictMode-safe) and keeps a UI snapshot fresh. */
export function useCharacter(): LabState {
  const [phase, setPhase] = useState<LabPhase>("loading");
  const [message, setMessage] = useState("");
  const [assets, setAssets] = useState<Record<string, LoadProgress>>({});
  const [instance, setInstance] = useState<CharacterInstance | null>(null);
  const [snapshot, setSnapshot] = useState<CharacterSnapshot | null>(null);
  const [attempt, setAttempt] = useState(0);
  const instRef = useRef<CharacterInstance | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPhase("loading");
    setMessage("");
    setAssets({});
    // Mini Mave is built entirely in code (@smile/minimave); no model files are fetched.
    const onProgress = (p: LoadProgress) => !cancelled && setAssets((a) => ({ ...a, [p.asset]: p }));
    // yield one frame so the loading state paints before the (synchronous) build
    // Mini Mave = the owner's Character Creator model (public/assets/character/matt), driven by the Smile engine.
    const timer = window.setTimeout(() => {
      onProgress({ asset: "minimave_matt.glb", status: "loading" });
      loadMiniMave(`${import.meta.env.BASE_URL}assets/character/matt/`)
        .then((src) => {
          onProgress({ asset: "minimave_matt.glb", status: "loaded", progress: 1 });
          const inst = createCharacter(src, { onProgress });
          onProgress({ asset: "build stats", status: "loaded", detail: `${src.stats.meshes} meshes · ${src.stats.triangles.toLocaleString()} tris · ready in ${Math.round(src.stats.buildMs)} ms` });
          if (cancelled) {
            inst.dispose();
            return;
          }
          instRef.current = inst;
          if (import.meta.env.DEV) (window as unknown as { __mm?: CharacterInstance }).__mm = inst; // dev-only test hook
          setInstance(inst);
          setSnapshot(inst.snapshot());
          setPhase("ready");
        })
        .catch((e: unknown) => {
          if (cancelled) return;
          console.error(e);
          onProgress({ asset: "minimave_matt.glb", status: "error", detail: (e as Error).message });
          setPhase(e instanceof AssetsNotBuiltError ? "missing" : "error");
          setMessage((e as Error).message);
        });
    }, 16);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      instRef.current?.dispose();
      instRef.current = null;
      setInstance(null);
    };
  }, [attempt]);

  useEffect(() => {
    if (!instance) return;
    const refresh = () => setSnapshot(instance.snapshot());
    const off = instance.onChange(refresh);
    const id = window.setInterval(refresh, 200);
    return () => {
      off();
      window.clearInterval(id);
    };
  }, [instance]);

  return { phase, message, assets, instance, snapshot, reload: () => setAttempt((n) => n + 1) };
}
