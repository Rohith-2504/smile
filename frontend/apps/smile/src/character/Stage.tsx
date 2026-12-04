import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { CharacterInstance } from "@smile/character-engine";
import { track } from "../lib/analytics";
import { useExperience } from "../lib/experience";
import { reducedMotion, usePrefs } from "../lib/prefs";
import { useProfile } from "../lib/profile";
import { useSmileStore } from "../lib/store";
import { useMave } from "./MaveProvider";

export type Framing = "full" | "upper" | "world";
export type Part = "head" | "hand" | "outfit";
export type StageEnv = "room" | "rainy" | "cafe" | "garden" | "picnic";

// three.js, React Three Fiber and the character engine load only when the 3D stage is actually needed
const Stage3D = lazy(() => import("./Stage3D"));

interface SlotEntry {
  id: symbol;
  el: HTMLDivElement;
  framing: Framing;
  environment: StageEnv;
  onPart?: (p: Part) => void;
}

interface StageHostCtx {
  mountSlot: (entry: SlotEntry) => void;
  unmountSlot: (id: symbol) => void;
}

const HostCtx = createContext<StageHostCtx | null>(null);

/** Bunny portrait from the supplied character asset while the 3D stage loads. */
export function Portrait({ className = "" }: { className?: string }) {
  return <img src={`${import.meta.env.BASE_URL}assets/character/bunny/mini_bunny.png`} className={`portrait ${className}`} aria-hidden="true" alt="" />;
}

function Poster({ text, onRetry, onCancel }: { text: string; onRetry?: () => void; onCancel?: () => void }) {
  return (
    <div className="poster" role="img" aria-label={`Boss. ${text}`}>
      <Portrait className="poster-art" />
      <p>{text}</p>
      {(onRetry || onCancel) && (
        <div className="row center">
          {onRetry && (
            <button className="btn" onClick={onRetry}>
              Try again
            </button>
          )}
          {onCancel && (
            <button className="btn ghost" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * Keeps ONE single persistent WebGL `<Canvas>` + Three.js scene warm across the entire SPA lifecycle.
 * Routes mount `<Stage />` anchor slots; `stageEl` moves synchronously into the active slot (or parks cleanly
 * with `frameloop="never"` on pages without 3D), eliminating WebGL context teardown and GLB re-parsing.
 */
export function PersistentStageHost({ children }: { children: ReactNode }) {
  const { phase, available, instance, load } = useMave();
  const prefs = usePrefs();
  const glOk = useMemo(() => (typeof document !== "undefined" ? webglAvailable() : false), []);
  const slotsRef = useRef<SlotEntry[]>([]);
  const [activeSlot, setActiveSlot] = useState<SlotEntry | null>(null);

  const stageEl = useMemo(() => {
    if (typeof document === "undefined") return null;
    const d = document.createElement("div");
    d.className = "persistent-stage-layer";
    return d;
  }, []);

  const parkingRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (phase === "idle" && available === "yes" && glOk) load();
  }, [phase, available, glOk, load]);

  const syncDom = useCallback((nextSlot: SlotEntry | null) => {
    if (!stageEl) return;
    const target = nextSlot?.el ?? parkingRef.current;
    if (target && stageEl.parentElement !== target) {
      target.appendChild(stageEl);
    }
    setActiveSlot((prev) => {
      if (
        prev === nextSlot ||
        (prev &&
          nextSlot &&
          prev.id === nextSlot.id &&
          prev.el === nextSlot.el &&
          prev.framing === nextSlot.framing &&
          prev.environment === nextSlot.environment)
      ) {
        return prev;
      }
      return nextSlot;
    });
  }, [stageEl]);

  const mountSlot = useCallback(
    (entry: SlotEntry) => {
      slotsRef.current = [...slotsRef.current.filter((s) => s.id !== entry.id), entry];
      syncDom(entry);
    },
    [syncDom],
  );

  const unmountSlot = useCallback(
    (id: symbol) => {
      slotsRef.current = slotsRef.current.filter((s) => s.id !== id);
      const top = slotsRef.current[slotsRef.current.length - 1] ?? null;
      syncDom(top);
    },
    [syncDom],
  );

  const hostCtx = useMemo(() => ({ mountSlot, unmountSlot }), [mountSlot, unmountSlot]);

  useLayoutEffect(() => {
    if (stageEl && !stageEl.parentElement && parkingRef.current) {
      parkingRef.current.appendChild(stageEl);
    }
  }, [stageEl]);

  const canRender3D = Boolean(stageEl && glOk && available === "yes" && instance && phase === "ready");

  return (
    <HostCtx.Provider value={hostCtx}>
      {children}
      <div
        ref={parkingRef}
        aria-hidden="true"
        style={{ position: "fixed", left: -9999, top: -9999, width: 4, height: 4, visibility: "hidden", pointerEvents: "none", overflow: "hidden" }}
      />
      {canRender3D &&
        stageEl &&
        createPortal(
          <Suspense fallback={null}>
            <Stage3D
              instance={instance!}
              framing={activeSlot?.framing ?? "full"}
              environment={activeSlot?.environment ?? "picnic"}
              onPart={activeSlot?.onPart}
              lookEnabled={prefs.lookAtCursor && !reducedMotion(prefs)}
              envAnimate={prefs.envMotion && !reducedMotion(prefs)}
              active={Boolean(activeSlot)}
            />
          </Suspense>,
          stageEl,
        )}
    </HostCtx.Provider>
  );
}

export function Stage({
  framing = "full",
  environment = "picnic",
  caption,
  onPart,
  className = "",
}: {
  framing?: Framing;
  environment?: StageEnv;
  caption?: string | null;
  onPart?: (p: Part) => void;
  className?: string;
}) {
  const host = useContext(HostCtx);
  const { phase, available, instance, error, load, cancel } = useMave();
  const { transitioning } = useExperience();
  const { name } = useProfile();
  const glOk = useMemo(() => (typeof document !== "undefined" ? webglAvailable() : false), []);
  const slotRef = useRef<HTMLDivElement>(null);
  const idRef = useRef<symbol>(Symbol("stage-slot"));
  const onPartRef = useRef(onPart);
  onPartRef.current = onPart;

  const onPartForward = useCallback((p: Part) => onPartRef.current?.(p), []);

  useLayoutEffect(() => {
    const el = slotRef.current;
    if (!host || !el) return;
    host.mountSlot({
      id: idRef.current,
      el,
      framing,
      environment,
      onPart: onPartForward,
    });
  }, [host, framing, environment, onPartForward]);

  useLayoutEffect(() => {
    const id = idRef.current;
    return () => {
      useSmileStore.getState().setStageOnScreen(true);
      host?.unmountSlot(id);
    };
  }, [host]);

  useEffect(() => {
    const el = slotRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.boundingClientRect.height > 0) {
          useSmileStore.getState().setStageOnScreen(entry.isIntersecting);
        }
      },
      { rootMargin: "80px 0px", threshold: 0.01 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      useSmileStore.getState().setStageOnScreen(true);
    };
  }, []);

  const ready3D = Boolean(host && glOk && available === "yes" && instance && phase === "ready");
  let fallback = null;
  if (!ready3D) {
    if (available === "no") fallback = <Poster text={`Hi${name ? ` ${name}` : ""}! My 3D self is still getting ready — chat with me meanwhile ✿`} />;
    else if (!glOk) fallback = <Poster text="Your browser can't show 3D right now, so here's Boss in 2D. Everything else works." />;
    else if (phase === "failed") fallback = <Poster text={`${error} Everything else still works.`} onRetry={load} />;
    else fallback = <Poster text="Boss is getting ready…" onCancel={phase === "loading" ? cancel : undefined} />;
  }

  return (
    <div className={`stage ${className}`}>
      <div ref={slotRef} className="stage-slot" />
      {fallback && <div className="stage-fallback">{fallback}</div>}
      <div className={`stage-env-veil${transitioning ? " active" : ""}`} aria-hidden="true" />
      {caption && (
        <div className="caption" aria-live="polite">
          {caption}
        </div>
      )}
    </div>
  );
}

/** What a click on each part of Maverick does. Returns false when the stage was busy (cooldown / moment). */
export function reactToPart(part: Part, inst: CharacterInstance | null, play: (clip: string) => boolean): boolean {
  if (!inst || inst.moment) return false;
  track("character_clicked", { part });
  if (part === "head") {
    inst.setExpressionOverride("laughing");
    window.setTimeout(() => inst.snapshot().expressionOverride === "laughing" && inst.setExpressionOverride(null), 2200);
    return play(Math.random() < 0.5 ? "scratch_head" : "laugh");
  }
  if (part === "hand") return play("wave");
  return play("look_visitor");
}
