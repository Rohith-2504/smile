import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";

/** Owner-managed site settings (/me → Site & character): greeting, intro and which features are switched on. */
export type Feature = "character" | "chat" | "thoughts" | "moments" | "games" | "surprises" | "music" | "wardrobe" | "reminders";

interface SiteState {
  loaded: boolean;
  greeting: string | null;
  intro: string | null;
  has: (f: Feature) => boolean;
}
const Ctx = createContext<SiteState>({ loaded: false, greeting: null, intro: null, has: () => true });

export function SiteProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SiteState>({ loaded: false, greeting: null, intro: null, has: () => true });
  useEffect(() => {
    api
      .site()
      .then((s) => {
        const off = new Set(s.disabledFeatures);
        setState({ loaded: true, greeting: s.greeting, intro: s.intro, has: (f) => !off.has(f) });
      })
      // if the settings can't be read, everything stays on (each feature still handles its own errors)
      .catch(() => setState({ loaded: true, greeting: null, intro: null, has: () => true }));
  }, []);
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export function useSite(): SiteState {
  return useContext(Ctx);
}
