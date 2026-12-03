import { TAB_SESSION } from "./api";
import { getPrefs } from "./prefs";

/**
 * First-party, privacy-conscious analytics (disclosed in Settings → Privacy and on About).
 * - Only event names + a few allow-listed values (e.g. which outfit). Never message contents.
 * - No IP stored, no fingerprinting, coarse device/browser category only (decided server-side).
 * - "Off" in Settings stops all events; Global Privacy Control / Do Not Track are honoured.
 * - Return-visit counts only if the visitor opts in (server-side consent).
 */
const SESSION = TAB_SESSION; // per tab, never persisted
let queue: { name: string; props: Record<string, string | number | boolean> }[] = [];
let timer: number | undefined;

export function blocked(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return getPrefs().analytics === "off" || nav.globalPrivacyControl === true || navigator.doNotTrack === "1";
}

function flush(beacon = false): void {
  if (!queue.length) return;
  const body = JSON.stringify({ sessionId: SESSION, events: queue.splice(0, 20) });
  void beacon; // fetch with keepalive also survives page unload, and (unlike sendBeacon) can send the tunnel header
  fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "1" },
    body,
    credentials: "same-origin",
    keepalive: true,
  }).catch(() => {
    /* analytics must never break the experience */
  });
}

export function track(name: string, props: Record<string, string | number | boolean> = {}): void {
  if (blocked()) return;
  queue.push({ name, props });
  if (queue.length >= 15) flush();
  if (timer === undefined) timer = window.setTimeout(() => {
    timer = undefined;
    flush();
  }, 4000);
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => flush(true));
  // count (never describe) script errors, for the owner's error monitor; at most 5 per visit
  let errors = 0;
  const report = (kind: string) => errors++ < 5 && track("client_error", { kind });
  window.addEventListener("error", () => report("error"));
  window.addEventListener("unhandledrejection", () => report("rejection"));
}
