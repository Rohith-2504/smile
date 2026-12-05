import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";
import { DEFAULT_BUNNY_SETTINGS, normalizeBunnySettings, type BunnySettings } from "./bunnyMoods";

/** Owner-managed site settings (/me → Site & character): greeting, intro and which features are switched on. */
export type Feature = "character" | "chat" | "thoughts" | "moments" | "games" | "surprises" | "music" | "wardrobe" | "reminders";

interface SiteState {
  loaded: boolean;
  greeting: string | null;
  intro: string | null;
  has: (f: Feature) => boolean;
  /** Mini Bunny behaviour set by the owner (always complete and in range). */
  bunny: BunnySettings;
}
const EMPTY: SiteState = { loaded: false, greeting: null, intro: null, has: () => true, bunny: DEFAULT_BUNNY_SETTINGS };
const Ctx = createContext<SiteState>(EMPTY);

const STORE = "smile.site.v1";
type Saved = { greeting: string | null; intro: string | null; disabledFeatures: string[]; bunny?: unknown };
const toState = (s: Saved): SiteState => {
  const off = new Set(s.disabledFeatures);
  return { loaded: true, greeting: s.greeting, intro: s.intro, has: (f) => !off.has(f), bunny: normalizeBunnySettings(s.bunny) };
};
/** Last settings this browser saw: used instantly on the next visit while fresh ones load in the background. */
function saved(): SiteState | null {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? toState(JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

export function SiteProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SiteState>(() => saved() ?? EMPTY);
  useEffect(() => {
    api
      .site()
      .then((s) => {
        const keep: Saved = { greeting: s.greeting, intro: s.intro, disabledFeatures: s.disabledFeatures, bunny: s.bunny };
        try {
          localStorage.setItem(STORE, JSON.stringify(keep));
        } catch {
          /* private mode: fine */
        }
        setState(toState(keep));
      })
      // if the settings can't be read, everything stays on (each feature still handles its own errors)
      .catch(() => setState((cur) => (cur.loaded ? cur : { ...EMPTY, loaded: true })));
  }, []);
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export function useSite(): SiteState {
  return useContext(Ctx);
}
