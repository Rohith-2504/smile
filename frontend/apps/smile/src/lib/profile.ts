/** The visitor's name (optional, asked once by Maverick). Lives on the server; this is a small shared store for the UI. */
import { useEffect, useState } from "react";
import { api } from "./api";

export interface Profile {
  name: string | null;
  loaded: boolean;
}

let state: Profile = { name: null, loaded: false };
const listeners = new Set<(p: Profile) => void>();
const set = (p: Profile) => {
  state = p;
  for (const l of listeners) l(state);
};

export function useProfile(): Profile {
  const [p, setP] = useState(state);
  useEffect(() => {
    listeners.add(setP);
    setP(state);
    return () => {
      listeners.delete(setP);
    };
  }, []);
  return p;
}

let loading: Promise<void> | null = null;
export function loadProfile(): Promise<void> {
  loading ??= api
    .profile()
    .then((r) => set({ name: r.name, loaded: true }))
    .catch(() => set({ ...state, loaded: true }));
  return loading;
}

export async function saveName(name: string): Promise<string> {
  const r = await api.setName(name);
  set({ name: r.name, loaded: true });
  markAsked();
  return r.name;
}

export async function removeName(): Promise<void> {
  await api.removeName();
  set({ name: null, loaded: true });
}

/** Forget the name locally after "delete all my data" (the server already deleted it). */
export function clearProfile(): void {
  set({ name: null, loaded: true });
}

// Ask once per browser. If storage is blocked (private mode), ask at most once per page load.
const ASKED = "smile.nameAsked";
let askedThisLoad = false;
export function wasAsked(): boolean {
  if (askedThisLoad) return true;
  try {
    return localStorage.getItem(ASKED) === "1";
  } catch {
    return false;
  }
}
export function markAsked(): void {
  askedThisLoad = true;
  try {
    localStorage.setItem(ASKED, "1");
  } catch {
    /* storage blocked: the in-memory flag still stops repeats on this page */
  }
}
