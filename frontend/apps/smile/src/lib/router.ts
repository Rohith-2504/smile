import { useEffect, useState } from "react";

/**
 * Visitor routes. `/me` (the owner dashboard) is a separate, server-protected app and is never linked from here.
 * Old URLs from the first version of the site redirect to their new homes.
 */
export const MAVE_TABS = ["chat", "wardrobe", "expressions", "animations", "activities", "bike"] as const;
export type MaveTab = (typeof MAVE_TABS)[number];

export type Page = "home" | "play" | "mave" | "moments" | "thoughts" | "surprises" | "music" | "world" | "settings" | "about" | "book-boss";
export interface Location {
  page: Page;
  tab?: MaveTab;
  path: string;
  query: URLSearchParams;
  hash: string;
}

const REDIRECTS: Record<string, string> = {
  "/home": "/",
  "/chat": "/mave/chat",
  "/reminders": "/moments#reminders",
  "/surprise": "/surprises",
  "/wardrobe": "/mave/wardrobe",
  "/book-rohith": "/book-boss",
};

function parse(): Location {
  let path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (REDIRECTS[path]) {
    const [p, h] = REDIRECTS[path].split("#");
    history.replaceState(null, "", p + (h ? `#${h}` : ""));
    path = p;
  }
  const query = new URLSearchParams(window.location.search);
  const hash = window.location.hash.slice(1);
  const parts = path.split("/").filter(Boolean);
  const first = parts[0] ?? "";
  if (first === "mave") {
    const tab = (MAVE_TABS as readonly string[]).includes(parts[1] ?? "") ? (parts[1] as MaveTab) : "chat";
    return { page: "mave", tab, path, query, hash };
  }
  const pages: Page[] = ["play", "moments", "thoughts", "surprises", "music", "world", "settings", "about", "book-boss"];
  const page = (pages as string[]).includes(first) ? (first as Page) : "home";
  return { page, path, query, hash };
}

const listeners = new Set<() => void>();

export function navigate(to: string, opts: { replace?: boolean; keepScroll?: boolean } = {}): void {
  const here = window.location.pathname + window.location.search + window.location.hash;
  if (here === to) return;
  if (opts.replace) history.replaceState(null, "", to);
  else history.pushState(null, "", to);
  for (const l of listeners) l();
  if (!opts.keepScroll) {
    const hash = to.split("#")[1];
    if (hash) requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    else window.scrollTo({ top: 0 });
  }
}

export function useLocation(): Location {
  const [loc, setLoc] = useState<Location>(parse);
  useEffect(() => {
    const on = () => setLoc(parse());
    listeners.add(on);
    window.addEventListener("popstate", on);
    return () => {
      listeners.delete(on);
      window.removeEventListener("popstate", on);
    };
  }, []);
  return loc;
}

/** Internal link: plain <a> for accessibility (open in new tab works), client-side navigation on normal clicks. */
export function onLink(e: { preventDefault: () => void; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; button?: number }, to: string): void {
  if (e.metaKey || e.ctrlKey || e.shiftKey || (e.button ?? 0) !== 0) return;
  e.preventDefault();
  navigate(to);
}
