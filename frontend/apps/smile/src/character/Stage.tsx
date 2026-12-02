import { lazy, Suspense, useEffect, useRef } from "react";
import type { CharacterInstance } from "@smile/character-engine";
import { track } from "../lib/analytics";
import { reducedMotion, usePrefs } from "../lib/prefs";
import { useMave } from "./MaveProvider";

export type Framing = "full" | "upper";
export type Part = "head" | "hand" | "outfit";

// three.js, React Three Fiber and the character engine load only when the 3D stage is actually shown
const Stage3D = lazy(() => import("./Stage3D"));

/** Mini Mave in 2D: shown while the 3D character loads, when it isn't deployed, or when 3D isn't available. */
export function Portrait({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 210" className={`portrait ${className}`} aria-hidden="true">
      <ellipse cx="80" cy="204" rx="46" ry="5" fill="#38302E" opacity="0.08" />
      {/* overshirt + tee */}
      <path d="M24 206c2-44 20-66 56-68 36 2 54 24 56 68z" fill="#d8bf98" />
      <path d="M62 140l18 34 18-34c-6-2-12-3-18-3s-12 1-18 3z" fill="#2c2624" />
      <path d="M62 140l-8 6 14 22zM98 140l8 6-14 22z" fill="#c9ad84" />
      {/* neck + head */}
      <rect x="70" y="112" width="20" height="26" rx="9" fill="#c48e6c" />
      <ellipse cx="80" cy="86" rx="31" ry="35" fill="#cf9a77" />
      <ellipse cx="49" cy="90" rx="5" ry="8" fill="#c48e6c" />
      <ellipse cx="111" cy="90" rx="5" ry="8" fill="#c48e6c" />
      {/* beard + moustache */}
      <path d="M50 92c0 22 12 37 30 37s30-15 30-37c-4 10-10 15-15 15-5-3-10-4-15-4s-10 1-15 4c-5 0-11-5-15-15z" fill="#2a1e18" />
      <path d="M68 103c4-3 8-4 12-4s8 1 12 4c-4 1-8 2-12 2s-8-1-12-2z" fill="#2a1e18" />
      <path d="M72 109q8 5 16 0" stroke="#7a4636" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      {/* hair: dark, curly, voluminous */}
      <path
        d="M46 82c-6-18 2-38 18-45 4-9 16-13 26-9 12-3 24 4 27 15 10 6 13 20 8 34-3-8-8-13-14-15 2-6-1-11-6-13-6 5-15 7-24 6-9-1-17 1-22 7-6 2-10 9-13 20z"
        fill="#2b1f1a"
      />
      {[[54, 42], [66, 33], [80, 29], [94, 32], [106, 40], [113, 52], [47, 55]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="8" fill="#2b1f1a" />
      ))}
      {/* eyes + clear glasses */}
      <circle cx="68" cy="88" r="2.8" fill="#2c2321" />
      <circle cx="92" cy="88" r="2.8" fill="#2c2321" />
      <rect x="56" y="79" width="22" height="17" rx="5" fill="#ffffff" fillOpacity="0.18" stroke="#d9d0c4" strokeWidth="2.2" />
      <rect x="82" y="79" width="22" height="17" rx="5" fill="#ffffff" fillOpacity="0.18" stroke="#d9d0c4" strokeWidth="2.2" />
      <path d="M78 85h4M56 84l-7-2M104 84l7-2" stroke="#d9d0c4" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M62 76q6-3 12 0M86 76q6-3 12 0" stroke="#2b1f1a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

function Poster({ text, onRetry, onCancel }: { text: string; onRetry?: () => void; onCancel?: () => void }) {
  return (
    <div className="poster" role="img" aria-label={`Mini Mave. ${text}`}>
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
 * The stage. When the 3D character is deployed and switched on, it loads him on first use (one model per visit, shared by
 * every page). Otherwise — or while loading, or without WebGL — it shows his 2D portrait. The scene holds only Mini Mave,
 * his floor and whatever props the visitor turns on.
 */
export function Stage({ framing = "full", caption, onPart, className = "" }: { framing?: Framing; caption?: string | null; onPart?: (p: Part) => void; className?: string }) {
  const { phase, available, instance, error, load, cancel } = useMave();
  const prefs = usePrefs();
  const gl = useRef<boolean | null>(null);
  if (gl.current === null) gl.current = webglAvailable();
  useEffect(() => {
    if (phase === "idle" && available === "yes" && gl.current) load();
  }, [phase, available, load]);

  let body;
  if (available === "no") body = <Poster text="Hi! My 3D self is still getting ready — chat with me meanwhile ✿" />;
  else if (!gl.current) body = <Poster text="Your browser can't show 3D right now, so here's Mini Mave in 2D. Everything else works." />;
  else if (instance && phase === "ready")
    body = (
      <Suspense fallback={<Poster text="Mini Mave is getting ready…" />}>
        <Stage3D instance={instance} framing={framing} onPart={onPart} lookEnabled={prefs.lookAtCursor && !reducedMotion(prefs)} />
      </Suspense>
    );
  else if (phase === "failed") body = <Poster text={`${error} Everything else still works.`} onRetry={load} />;
  else body = <Poster text="Mini Mave is getting ready…" onCancel={phase === "loading" ? cancel : undefined} />;

  return (
    <div className={`stage ${className}`}>
      {body}
      {caption && (
        <div className="caption" aria-live="polite">
          {caption}
        </div>
      )}
    </div>
  );
}

/** What a click on each part of Mini Mave does. Returns false when the stage was busy (cooldown / moment). */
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
