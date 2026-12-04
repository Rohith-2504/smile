import { lazy } from "react";
import { api } from "./api";
import type { Page } from "./router";

export const loaders = {
  play: () => import("../screens/Play").then((m) => ({ default: m.Play })),
  mave: () => import("../screens/MiniMave").then((m) => ({ default: m.MiniMave })),
  moments: () => import("../screens/Moments").then((m) => ({ default: m.Moments })),
  thoughts: () => import("../screens/Thoughts").then((m) => ({ default: m.Thoughts })),
  surprises: () => import("../screens/Surprises").then((m) => ({ default: m.Surprises })),
  music: () => import("../screens/MusicCorner").then((m) => ({ default: m.MusicCorner })),
  world: () => import("../screens/LittleWorld").then((m) => ({ default: m.LittleWorld })),
  settings: () => import("../screens/Settings").then((m) => ({ default: m.Settings })),
  about: () => import("../screens/About").then((m) => ({ default: m.About })),
  "book-boss": () => import("../screens/BookBoss").then((m) => ({ default: m.BookBoss })),
} as const;

export const PlayLazy = lazy(loaders.play);
export const MiniMaveLazy = lazy(loaders.mave);
export const MomentsLazy = lazy(loaders.moments);
export const ThoughtsLazy = lazy(loaders.thoughts);
export const SurprisesLazy = lazy(loaders.surprises);
export const MusicCornerLazy = lazy(loaders.music);
export const LittleWorldLazy = lazy(loaders.world);
export const SettingsLazy = lazy(loaders.settings);
export const AboutLazy = lazy(loaders.about);
export const BookBossLazy = lazy(loaders["book-boss"]);

const prefetched = new Set<string>();

function pathToPage(to: string): Page | null {
  const clean = to.split("#")[0].split("?")[0].replace(/\/+$/, "") || "/";
  if (clean === "/") return "home";
  if (clean.startsWith("/mave")) return "mave";
  const first = clean.slice(1).split("/")[0] as Page;
  return first in loaders ? first : null;
}

/** Prefetch a route's code chunk and key initial data cleanly on hover/focus or idle. */
export function prefetchRoute(to: string): void {
  const page = pathToPage(to);
  if (!page || page === "home" || prefetched.has(page)) return;
  prefetched.add(page);
  const loader = loaders[page as keyof typeof loaders];
  if (loader) void loader().catch(() => prefetched.delete(page));

  if (page === "thoughts") {
    void api.thoughtCategories().catch(() => undefined);
    void api.thoughts().catch(() => undefined);
  } else if (page === "mave") {
    void api.characterConfig().catch(() => undefined);
  } else if (page === "surprises" || page === "moments") {
    void api.activities().catch(() => undefined);
  } else if (page === "world") {
    void import("../character/environments").then((m) => {
      void m.preloadEnvironment("garden");
      void m.preloadEnvironment("cafe");
    });
  }
}

let warmed = false;
export function warmLikelyRoutes(): void {
  if (warmed || typeof window === "undefined") return;
  warmed = true;
  const run = () => {
    // every page's code is small: fetch it all while idle so moving between pages never waits on a download
    for (const p of ["/play", "/mave", "/thoughts", "/music", "/surprises", "/moments", "/world", "/settings", "/about", "/book-boss"]) prefetchRoute(p);
  };
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback;
  if (ric) ric(run, { timeout: 3000 });
  else window.setTimeout(run, 1800);
}
