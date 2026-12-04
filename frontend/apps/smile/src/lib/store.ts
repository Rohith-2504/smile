import { create } from "zustand";

export type RenderQuality = "high" | "balanced" | "lite";

export interface ToastNotice {
  id: number;
  message: string;
  tone: "neutral" | "ok" | "warn";
}

function detectInitialQuality(): RenderQuality {
  if (typeof navigator === "undefined" || typeof window === "undefined") return "balanced";
  const touch = Boolean(window.matchMedia?.("(pointer: coarse)")?.matches);
  const cores = navigator.hardwareConcurrency ?? 8;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
  if (cores <= 4 || mem <= 4) return "lite";
  if (touch) return "balanced";
  return "high";
}

interface SmileUiStore {
  quality: RenderQuality;
  stageOnScreen: boolean;
  toast: ToastNotice | null;
  activeState: string;
  activeClip: string;
  showToast: (message: string, tone?: ToastNotice["tone"], durationMs?: number) => void;
  dismissToast: () => void;
  setStageOnScreen: (visible: boolean) => void;
  setQuality: (q: RenderQuality) => void;
  syncCharacterStatus: (state: string, clip: string) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
let nextToastId = 1;

export const useSmileStore = create<SmileUiStore>((set) => ({
  quality: detectInitialQuality(),
  stageOnScreen: true,
  toast: null,
  activeState: "IDLE",
  activeClip: "idle_breath",
  showToast: (message, tone = "neutral", durationMs = 4200) => {
    if (toastTimer) clearTimeout(toastTimer);
    const id = nextToastId++;
    set({ toast: { id, message, tone } });
    if (durationMs > 0 && typeof window !== "undefined") {
      toastTimer = setTimeout(() => {
        set((s) => (s.toast?.id === id ? { toast: null } : s));
      }, durationMs);
    }
  },
  dismissToast: () => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: null });
  },
  setStageOnScreen: (stageOnScreen) => set({ stageOnScreen }),
  setQuality: (quality) => set({ quality }),
  syncCharacterStatus: (activeState, activeClip) =>
    set((s) => (s.activeState === activeState && s.activeClip === activeClip ? s : { activeState, activeClip })),
}));
