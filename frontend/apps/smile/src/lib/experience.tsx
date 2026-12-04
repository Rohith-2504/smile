import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { StageEnv } from "../character/Stage";
import { syncEnvironmentAudio } from "./ambience";
import { reducedMotion, usePrefs } from "./prefs";

export interface ExperienceState {
  environment: StageEnv;
  pendingEnvironment: StageEnv | null;
  transitioning: boolean;
  mood: string;
  outfit: string;
  switchEnvironment: (next: StageEnv) => void;
  setMoodState: (mood: string) => void;
  setOutfitState: (outfit: string) => void;
}

const Ctx = createContext<ExperienceState | null>(null);

const VALID_ENVS: readonly StageEnv[] = ["room", "cafe", "garden", "rainy", "picnic"];

/** The scene this tab will open with (the last one chosen in this tab, else the default). */
export function initialEnv(): StageEnv {
  try {
    const saved = sessionStorage.getItem("smile.env") as StageEnv | null;
    if (saved && VALID_ENVS.includes(saved)) return saved;
  } catch {
    /* ignore */
  }
  return "picnic"; // Picnic Grove is the default scene
}

function initialMood(): string {
  try {
    return sessionStorage.getItem("smile.mood") || "happy";
  } catch {
    return "happy";
  }
}

/**
 * Central state manager for environment transitions, mood, outfit, and coordinated ambience.
 * Supersedes in-flight transitions cleanly if a user taps multiple environments rapidly.
 */
export function ExperienceProvider({ children }: { children: ReactNode }) {
  const prefs = usePrefs();
  const [environment, setEnvironment] = useState<StageEnv>(initialEnv);
  const [pendingEnvironment, setPendingEnvironment] = useState<StageEnv | null>(null);
  const [transitioning, setTransitioning] = useState(false);
  const [mood, setMood] = useState<string>(initialMood);
  const [outfit, setOutfit] = useState<string>("signature");
  const transitionSeq = useRef(0);
  const timers = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  };

  useEffect(() => clearTimers, []);

  // Keep subtle Web Audio environmental ambience synced cleanly to prefs.sound
  useEffect(() => {
    syncEnvironmentAudio(environment, prefs.sound);
  }, [environment, prefs.sound]);

  // Listen to legacy custom event if any nested component dispatches smile:set-env
  const switchEnvironment = useCallback(
    (next: StageEnv) => {
      if (next === environment && !pendingEnvironment) return;
      clearTimers();
      const seq = ++transitionSeq.current;
      const instant = reducedMotion(prefs);

      if (instant) {
        setPendingEnvironment(null);
        setTransitioning(false);
        setEnvironment(next);
        try {
          sessionStorage.setItem("smile.env", next);
        } catch {
          /* ignore */
        }
        return;
      }

      setPendingEnvironment(next);
      setTransitioning(true);

      // Warm destination GLB / procedural assets lazily so main entry bundle stays minimal
      void import("../character/environments")
        .then((m) => m.preloadEnvironment(next))
        .catch(() => undefined)
        .then(() => {
          if (seq !== transitionSeq.current) return;
          const swapId = window.setTimeout(() => {
            if (seq !== transitionSeq.current) return;
            setEnvironment(next);
            try {
              sessionStorage.setItem("smile.env", next);
            } catch {
              /* ignore */
            }
            const settleId = window.setTimeout(() => {
              if (seq !== transitionSeq.current) return;
              setPendingEnvironment(null);
              setTransitioning(false);
            }, 220);
            timers.current.push(settleId);
          }, 120);
          timers.current.push(swapId);
        });
    },
    [environment, pendingEnvironment, prefs],
  );

  const setMoodState = useCallback((nextMood: string) => {
    setMood(nextMood);
    try {
      sessionStorage.setItem("smile.mood", nextMood);
    } catch {
      /* ignore */
    }
  }, []);

  const setOutfitState = useCallback((nextOutfit: string) => {
    setOutfit(nextOutfit);
  }, []);

  return (
    <Ctx.Provider
      value={{
        environment,
        pendingEnvironment,
        transitioning,
        mood,
        outfit,
        switchEnvironment,
        setMoodState,
        setOutfitState,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useExperience(): ExperienceState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useExperience must be used inside ExperienceProvider");
  return ctx;
}
