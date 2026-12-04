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

export type Framing = "full" | "upper";
export type Part = "head" | "hand" | "outfit";
export type StageEnv = "room" | "rainy" | "cafe" | "garden";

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

/** Maverick in 2D: shown while the 3D character loads, when it isn't deployed, or when 3D isn't available. */
export function Portrait({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 210" className={`portrait ${className}`} aria-hidden="true">
      <ellipse cx="80" cy="205" rx="50" ry="4.5" fill="#38302E" opacity="0.08" />
      <path d="M16 210c2-36 18-56 50-64l14 4 14-4c32 8 48 28 50 64z" fill="#c9a67b" />
      <path d="M40 178c-3 12-4 22-4 32M120 178c3 12 4 22 4 32" stroke="#b08c61" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M63 148q0-12 17-14 17 2 17 14z" fill="#a98455" />
      <path d="M69 110h22v42q-11 8-22 0z" fill="#a8744f" />
      <path d="M64 146q16 14 32 0l5 4-21 46-21-46z" fill="#26211f" />
      <path d="M64 146q16 14 32 0" stroke="#3d3633" strokeWidth="2.5" fill="none" />
      <path d="M73 181c0-5 3-9 8-10" stroke="#e0782c" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M59 150l21 46 21-46M80 196v14" stroke="#9a774e" strokeWidth="1.4" fill="none" />
      <rect x="78.3" y="193" width="3.4" height="7" rx="1" fill="#7d5f3d" />
      <path d="M67 138c-7 2-13 6-17 12l8 20 10-17c-2-4-2-9-1-15zM93 138c7 2 13 6 17 12l-8 20-10-17c2-4 2-9 1-15z" fill="#b8925f" />
      <circle cx="57" cy="164" r="1.5" fill="#6f5436" />
      <circle cx="103" cy="164" r="1.5" fill="#6f5436" />
      <g transform="translate(0 7)">
        <ellipse cx="51" cy="89" rx="5.5" ry="8.5" fill="#b07a55" />
        <ellipse cx="109" cy="89" rx="5.5" ry="8.5" fill="#b07a55" />
        <circle cx="49.5" cy="96.5" r="1.4" fill="#ece6dc" />
        <path
          d="M53 92Q52 86 50 80C46 82 42 84 38 84C33 80 32 72 36 66C32 66 30 62 30 58C30 48 36 42 44 40C44 34 50 30 56 30Q59 33 62 32C66 20 84 14 100 16C114 16 126 24 128 34C131 38 134 40 138 42C138 52 134 56 128 58C136 62 136 72 130 78C128 82 126 86 121 88C118 84 114 82 110 80Q108 86 107 92L108 70H52z"
          fill="#2d211c"
        />
        <path d="M52 78c0-20 12-32 28-32s28 12 28 32v10c0 20-12 33-28 33S52 108 52 88z" fill="#bf8a66" />
        <circle cx="63" cy="99" r="4.5" fill="#d88f78" opacity="0.3" />
        <circle cx="97" cy="99" r="4.5" fill="#d88f78" opacity="0.3" />
        <path d="M51 90h4V76c0-8 3-14 8-17C70 61 76 58 82 61C88 64 95 62 99 65C103 68 105 72 105 78V90h4V40H51z" fill="#2d211c" />
        <path d="M64 54c2-9 9-15 17-16s13-5 19-11M72 59c6-5 13-6 19-3s10 2 14-1M110 26c8 1 14 6 14 13s4 10 8 11M46 44c-6 3-8 8-6 13s-1 9-5 11" stroke="#5c4134" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <path d="M52 84h3.5v8c1 7 4 12 9.5 15 3-3 9-5 15-4 6-1 12 1 15 4 5.5-3 8.5-8 9.5-15v-8h3.5v4c0 20-12 34-28 34S52 108 52 88z" fill="#533c2d" />
        <path d="M69 110.5Q80 118 91 110.5Q80 114 69 110.5z" fill="#c07a6b" />
        <path d="M76.5 97q3.5 2.5 7 0" stroke="#94603f" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <path d="M58 72.5q7-4.5 15-1.5M87 71q8-3 15 1.5" stroke="#2d211c" strokeWidth="3.2" fill="none" strokeLinecap="round" />
        <ellipse cx="66.5" cy="84.5" rx="2.5" ry="2.8" fill="#2a1f1b" />
        <ellipse cx="93.5" cy="84.5" rx="2.5" ry="2.8" fill="#2a1f1b" />
        <path d="M67.4 83.4h.1M94.4 83.4h.1" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
        <rect x="56" y="77" width="21" height="15" rx="3.5" fill="#ffffff" fillOpacity="0.15" stroke="#d8c9b0" strokeWidth="1.8" />
        <rect x="83" y="77" width="21" height="15" rx="3.5" fill="#ffffff" fillOpacity="0.15" stroke="#d8c9b0" strokeWidth="1.8" />
        <path d="M77 82h6M56 81l-5-1M104 81l5-1" stroke="#d8c9b0" strokeWidth="1.8" strokeLinecap="round" />
      </g>
    </svg>
  );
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
              environment={activeSlot?.environment ?? "room"}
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
  environment = "room",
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
