import { useEffect, useState } from "react";

/**
 * Harmless interface preferences, kept only in this browser (spec 6.1). No personal data here.
 * Consent for memory/analytics lives on the server (and is mirrored for instant UI).
 */
export interface Prefs {
  sound: boolean; // off by default — no autoplay
  volume: number;
  motion: "system" | "reduced" | "full";
  textSize: "normal" | "large";
  contrast: boolean;
  voiceReplies: boolean; // Maverick reads replies aloud (only after a user gesture)
  analytics: "anonymous" | "off"; // anonymous counts by default (disclosed); return-visit counts need consent
  introSeen: boolean;
  chatMode: "auto" | "goofy" | "caring" | "mischievous"; // which side of Maverick leads (auto = he picks from context)
  liveliness: "lively" | "calm"; // calm = fewer idle gestures
  lookAtCursor: boolean; // his eyes follow the pointer on the stage
  envMotion: boolean; // restrained ambient environment motion (grass breeze, rain)
  favorites: number[]; // saved thoughts (ids), this browser only
}

const DEFAULTS: Prefs = {
  sound: false,
  volume: 0.8,
  motion: "system",
  textSize: "normal",
  contrast: false,
  voiceReplies: false,
  analytics: "anonymous",
  introSeen: false,
  chatMode: "auto",
  liveliness: "lively",
  lookAtCursor: true,
  envMotion: true,
  favorites: [],
};
const KEY = "smile.prefs.v1";

function read(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

let state = read();
const listeners = new Set<(p: Prefs) => void>();

export function getPrefs(): Prefs {
  return state;
}

export function setPrefs(patch: Partial<Prefs>): void {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode: preferences last for this visit only */
  }
  for (const l of listeners) l(state);
}

export function resetPrefs(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  state = { ...DEFAULTS };
  for (const l of listeners) l(state);
}

export function usePrefs(): Prefs {
  const [p, setP] = useState(state);
  useEffect(() => {
    listeners.add(setP);
    return () => {
      listeners.delete(setP);
    };
  }, []);
  return p;
}

/** Reduced motion: the in-app choice wins; "system" follows the OS setting. */
export function reducedMotion(p: Prefs): boolean {
  if (p.motion === "reduced") return true;
  if (p.motion === "full") return false;
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}
