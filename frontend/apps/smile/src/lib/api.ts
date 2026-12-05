/** Typed client for the Smile backend (/api). No secrets here — the AI key lives on the server. */
import { z } from "zod";

const MetaEventSchema = z.object({
  provider: z.string().default("offline"),
  offline: z.boolean().default(false),
  memory: z.boolean().default(false),
  mode: z.enum(["auto", "goofy", "caring", "mischievous", "chill"]).default("auto"),
  conversationId: z.string().nullable().optional().default(null),
  consentState: z.string().optional(),
  archiveActive: z.boolean().optional(),
  pacing: z.string().optional(),
});

const DoneEventSchema = z.object({
  reaction: z.enum(["happy", "laughing", "caring", "mischievous", "thinking", "confused", "neutral"]).default("neutral"),
  safety: z.string().nullable().default(null),
  mode: z.enum(["goofy", "caring", "mischievous", "chill"]).default("goofy"),
  emotion: z.string().optional(),
  expression: z.string().optional(),
  animation: z.string().optional(),
  gesture: z.string().nullable().optional(),
  action: z.enum(["dance", "sing", "celebrate", "wave", "think"]).nullable().default(null),
  actions: z.array(z.string()).optional(),
  suggestions: z.array(z.string()).optional(),
  plan: z
    .object({
      title: z.string(),
      activity: z.string(),
      proposedDate: z.string().optional(),
      proposedTime: z.string().optional(),
      location: z.string().optional(),
      notes: z.string().optional(),
    })
    .nullable()
    .optional(),
  thought: z.any().nullable().default(null),
});

const ErrorEventSchema = z.object({
  message: z.string().default("Something went wrong. Please try again."),
  retryable: z.boolean().default(true),
});

export interface Health {
  ok: boolean;
  version: string;
  provider: string;
  offline: boolean;
}
export interface Consent {
  analytics: boolean;
  memory: boolean;
  history: boolean;
  updatedAt: string | null;
  reference: string | null;
}
export interface MemoryItem {
  id: number;
  text: string;
  createdAt: string;
  updatedAt: string;
}
export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}
export type Reaction = "happy" | "laughing" | "caring" | "mischievous" | "thinking" | "confused" | "neutral";
export type Mode = "goofy" | "caring" | "mischievous" | "chill";
export type Action = "dance" | "sing" | "celebrate" | "wave" | "think";

export interface Thought {
  id: number;
  category: string;
  language: string;
  text: string;
  originalScript: string | null;
  transliteration: string | null;
  translation: string | null;
  author: string | null;
  work: string | null;
  attribution: "verified_quote" | "public_domain" | "original" | "unattributed";
  credit: string;
  moodTags: string[];
  featured: boolean;
}
export interface ThoughtCategory {
  id: string;
  label: string;
  blurb: string;
  count: number;
}
export interface SiteInfo {
  greeting: string;
  intro: string;
  disabledFeatures: string[];
  features: string[];
  /** Mini Bunny settings from /me (normalize with normalizeBunnySettings before use). */
  bunny?: Record<string, unknown>;
}
export interface CatalogItem {
  id: string;
  label: string;
  status: "ready" | "simple" | "planned";
  kind: string;
  enabled: boolean;
  description?: string;
  note?: string;
}
export interface CharacterConfig {
  outfits: CatalogItem[];
  accessories: CatalogItem[];
  props: CatalogItem[];
  bike: CatalogItem;
  disabledClips: string[];
  statusLegend: Record<string, string>;
}
export interface MoodOption {
  id: string;
  label: string;
  emoji: string;
  reply: string;
  expression: string;
  clip?: string;
}
export interface Activities {
  activities: { id: string; title: string; kind: string; blurb: string }[];
  happiness: string[];
  funQuestions: string[];
  compliments: string[];
  challenges: { id: string; title: string; text: string; clip?: string }[];
  kindNotes: string[];
  morning: string[];
  goodnight: string[];
  wouldYouRather: [string, string][];
  emojiRiddles: { emoji: string; answer: string; hint: string }[];
  moods: MoodOption[];
  quiz: { q: string; options: { text: string; score: string }[] }[];
  quizResults: Record<string, { title: string; text: string }>;
  reminders: { id: string; text: string; emoji: string; clip?: string }[];
}
export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: number;
}
export interface SavedMessage {
  role: "user" | "assistant";
  content: string;
  mode: Mode | null;
  reaction: Reaction | null;
  at: string;
}

export interface YouTubeResult {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  official: boolean;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const responseCache = new Map<string, { expires: number; data: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = responseCache.get(key);
  if (hit && hit.expires > now) return Promise.resolve(hit.data as T);
  const active = inflight.get(key);
  if (active) return active as Promise<T>;
  const p = loader()
    .then((data) => {
      responseCache.set(key, { expires: Date.now() + ttlMs, data });
      inflight.delete(key);
      return data;
    })
    .catch((err) => {
      inflight.delete(key);
      throw err;
    });
  inflight.set(key, p);
  return p;
}

export function invalidateApiCache(prefix?: string): void {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const k of responseCache.keys()) {
    if (k.startsWith(prefix)) responseCache.delete(k);
  }
}

async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 10_000): Promise<T> {
  const ctrl = new AbortController();
  const ext = init.signal;
  if (ext?.aborted) throw new ApiError("Request cancelled.", 0);
  const onExtAbort = () => ctrl.abort();
  ext?.addEventListener("abort", onExtAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(path, {
      ...init,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "1", ...(init.headers ?? {}) },
      signal: ctrl.signal,
    });
    if (r.status === 204) return undefined as T;
    const body = await r.json().catch(() => ({}));
    if (!r.ok) {
      const detail = typeof body?.detail === "string" ? body.detail : r.status === 429 ? "Too many requests — please wait a moment." : "Something went wrong. Please try again.";
      throw new ApiError(detail, r.status);
    }
    return body as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const msg = ext?.aborted
      ? "Request cancelled."
      : ctrl.signal.aborted
        ? "The server took too long to answer. Please try again."
        : "Can't reach Smile's server right now.";
    throw new ApiError(msg, 0);
  } finally {
    ext?.removeEventListener("abort", onExtAbort);
    clearTimeout(timer);
  }
}

const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export const api = {
  health: () => call<Health>("/api/health", {}, 5000),
  /** Music Corner: search YouTube for a song (server-side key; embeddable videos, official uploads first). */
  youtubeSearch: (q: string) =>
    call<{ query: string; items: YouTubeResult[] }>(`/api/music/youtube-search?q=${encodeURIComponent(q)}`, {}, 12_000),
  site: () => cached("site", 120_000, () => call<SiteInfo>("/api/site")),
  consent: () => call<Consent>("/api/consent"),
  setConsent: (c: Partial<Pick<Consent, "analytics" | "memory" | "history">>) => call<Consent>("/api/consent", json("PUT", c)),
  archiveConsent: (token: string) =>
    call<{ available: boolean; sourceLabel?: string; dateRange?: string; visitorNotice?: string; consented?: boolean }>(
      `/api/archive-consent?token=${encodeURIComponent(token)}`,
    ),
  setArchiveConsent: (token: string, consented: boolean) =>
    call<{ available: boolean; sourceLabel?: string; dateRange?: string; visitorNotice?: string; consented?: boolean }>(
      "/api/archive-consent",
      json("PUT", { token, consented }),
    ),
  memory: () => call<{ enabled: boolean; items: MemoryItem[] }>("/api/memory"),
  addMemory: (text: string) => call<MemoryItem>("/api/memory", json("POST", { text })),
  editMemory: (id: number, text: string) => call<MemoryItem>(`/api/memory/${id}`, json("PATCH", { text })),
  deleteMemory: (id: number) => call<void>(`/api/memory/${id}`, json("DELETE")),
  clearMemory: () => call<void>("/api/memory", json("DELETE")),
  deleteAllData: () => call<void>("/api/data", json("DELETE")),
  profile: () => cached("profile", 60_000, () => call<{ name: string | null }>("/api/profile")),
  setName: (name: string) => {
    invalidateApiCache("profile");
    return call<{ name: string }>("/api/profile", json("PUT", { name }));
  },
  removeName: () => {
    invalidateApiCache("profile");
    return call<void>("/api/profile/name", json("DELETE"));
  },

  activities: () => cached("activities", 300_000, () => call<Activities>("/api/activities")),
  activity: (sessionId: string, activity: string, phase: "start" | "complete", result?: string) =>
    call<void>(`/api/activities/${phase}`, json("POST", { sessionId, activity, ...(result ? { result } : {}) })).catch(() => undefined),
  characterConfig: () => cached("characterConfig", 300_000, () => call<CharacterConfig>("/api/character/config")),

  thoughtCategories: () => cached("thoughtCategories", 300_000, () => call<ThoughtCategory[]>("/api/thoughts/categories")),
  thoughts: (category?: string) =>
    cached(`thoughts:${category || "all"}`, 300_000, () => call<Thought[]>(`/api/thoughts${category ? `?category=${encodeURIComponent(category)}` : ""}`)),
  thoughtToday: () => cached("thoughtToday", 120_000, () => call<Thought>("/api/thoughts/today")),
  thoughtRandom: (opts: { category?: string; mood?: string; exclude?: number[] } = {}) => {
    const q = new URLSearchParams();
    if (opts.category) q.set("category", opts.category);
    if (opts.mood) q.set("mood", opts.mood);
    if (opts.exclude?.length) q.set("exclude", opts.exclude.slice(-60).join(","));
    return call<Thought>(`/api/thoughts/random?${q}`);
  },

  conversations: () => call<{ enabled: boolean; items: ConversationSummary[] }>("/api/chat/conversations"),
  conversation: (id: string) => call<{ id: string; title: string; messages: SavedMessage[] }>(`/api/chat/conversations/${id}`),
  deleteConversation: (id: string) => call<void>(`/api/chat/conversations/${id}`, json("DELETE")),
  deleteAllConversations: () => call<void>("/api/chat/conversations", json("DELETE")),
  notifyBoss: (b: { sessionId: string; question: string; recent: string[] }) =>
    call<{ ok: boolean; already?: boolean; message: string }>("/api/boss/notify", json("POST", b)),
  createPlan: (b: {
    sessionId: string;
    title: string;
    activity: string;
    proposedDate?: string;
    proposedTime?: string;
    location?: string;
    notes?: string;
    visitorMessage?: string;
    confirmed: boolean;
  }) => call<PlanRecord>("/api/plans", json("POST", b)),
  plans: (sessionId: string) => call<PlanRecord[]>(`/api/plans?sessionId=${encodeURIComponent(sessionId)}`),
  invitations: (sessionId: string) => cached(`invitations:${sessionId}`, 60_000, () => call<Invitation[]>(`/api/invitations?sessionId=${encodeURIComponent(sessionId)}`)),
  respondInvitation: (id: number, sessionId: string, response: "accepted" | "declined" | "ignored") => {
    invalidateApiCache("invitations:");
    return call<{ ok: boolean; id: number; response: string }>(`/api/invitations/${id}/respond`, json("POST", { sessionId, response }));
  },

  librarySummary: () => cached("librarySummary", 300_000, () => call<LibraryCollectionSummary[]>("/api/library/summary")),
  libraryList: (
    collection: string,
    opts: { category?: string; mood?: string; q?: string; page?: number; limit?: number; signal?: AbortSignal } = {},
  ) => {
    const q = new URLSearchParams();
    if (opts.category && opts.category !== "all") q.set("category", opts.category);
    if (opts.mood && opts.mood !== "all") q.set("mood", opts.mood);
    if (opts.q?.trim()) q.set("q", opts.q.trim());
    if (opts.page) q.set("page", String(opts.page));
    if (opts.limit) q.set("limit", String(opts.limit));
    const qs = q.toString();
    const url = `/api/library/${encodeURIComponent(collection)}${qs ? `?${qs}` : ""}`;
    if (!opts.q?.trim() && (!opts.category || opts.category === "all") && (opts.page ?? 1) <= 2) {
      // Never wire StrictMode/component-unmount AbortSignal into shared inflight cache entries
      return cached(`libList:${url}`, 180_000, () => call<LibraryPage>(url));
    }
    return call<LibraryPage>(url, { signal: opts.signal });
  },
  libraryRandom: (
    collection: string,
    opts: { category?: string; mood?: string; count?: number; exclude?: string[] } = {},
  ) => {
    const q = new URLSearchParams();
    if (opts.category && opts.category !== "all") q.set("category", opts.category);
    if (opts.mood && opts.mood !== "all") q.set("mood", opts.mood);
    if (opts.count) q.set("count", String(opts.count));
    if (opts.exclude?.length) q.set("exclude", opts.exclude.slice(-15).join(","));
    const qs = q.toString();
    return call<{ collection: string; items: LibraryEntry[]; item: LibraryEntry | null }>(
      `/api/library/${encodeURIComponent(collection)}/random${qs ? `?${qs}` : ""}`,
    );
  },
};

export interface LibraryEntry {
  id: string;
  collection: string;
  title: string;
  category: string;
  body: string;
  tags: string[];
  mood: string;
  difficulty: string;
  meta: Record<string, unknown>;
}
export interface LibraryCategory {
  id: string;
  label: string;
  count: number;
}
export interface LibraryCollectionSummary {
  id: string;
  label: string;
  description: string;
  route: string;
  count: number;
}
export interface LibraryPage {
  collection: string;
  label: string;
  description: string;
  route: string;
  total: number;
  page: number;
  limit: number;
  pages: number;
  categories: LibraryCategory[];
  items: LibraryEntry[];
}

export interface Invitation {
  id: number;
  title: string;
  description: string;
  scheduledDate: string;
  scheduledTime: string;
  activityType: string;
  destination: string;
  message: string;
  myResponse: "accepted" | "declined" | "ignored" | null;
}

export interface PlanProposal {
  title: string;
  activity: string;
  proposedDate?: string;
  proposedTime?: string;
  location?: string;
  notes?: string;
}

export interface PlanRecord extends PlanProposal {
  id: number;
  visitorMessage: string;
  status: string;
  ownerNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatOptions {
  sessionId: string;
  messages: ChatMessage[];
  useMemory: boolean;
  mood?: string | null;
  mode?: "auto" | Mode;
  conversationId?: string | null;
  saveHistory?: boolean;
  archiveToken?: string | null;
}
export interface ChatHandlers {
  onMeta?: (m: {
    provider: string;
    offline: boolean;
    memory: boolean;
    mode: Mode;
    conversationId: string | null;
    consentState?: string;
    archiveActive?: boolean;
    pacing?: string;
  }) => void;
  onSupport?: (s: { category: string; text: string }) => void;
  onDelta: (text: string) => void;
  onDone: (d: {
    reaction: Reaction;
    safety: string | null;
    mode: Mode;
    emotion?: string;
    /** Validated bunny face (one of the 21) chosen for this reply. */
    expression?: string;
    animation?: string;
    gesture?: string | null;
    action: Action | null;
    actions?: string[];
    suggestions?: string[];
    plan?: PlanProposal | null;
    thought: Thought | null;
    notify?: { question: string } | null;
  }) => void;
  onError: (e: { message: string; retryable: boolean }) => void;
}

/** Streams a reply (Server-Sent Events over fetch). Abort the signal to stop generation. */
export async function streamChat(o: ChatOptions, h: ChatHandlers, signal: AbortSignal): Promise<void> {
  let r: Response;
  try {
    r = await fetch("/api/chat", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "1" },
      body: JSON.stringify({
        sessionId: o.sessionId,
        messages: o.messages,
        useMemory: o.useMemory,
        mode: o.mode ?? "auto",
        ...(o.mood ? { mood: o.mood } : {}),
        ...(o.conversationId ? { conversationId: o.conversationId } : {}),
        saveHistory: !!o.saveHistory,
        ...(o.archiveToken ? { archiveToken: o.archiveToken } : {}),
      }),
      signal,
    });
  } catch {
    if (!signal.aborted) h.onError({ message: "Can't reach Boss right now. Check your connection and try again.", retryable: true });
    return;
  }
  if (!r.ok || !r.body) {
    const body = await r.json().catch(() => ({}));
    const msg =
      r.status === 429
        ? "Boss needs a tiny breather — try again in a moment."
        : r.status === 422
          ? "That message couldn't be sent (it may be too long). Try a shorter one, or start a new chat."
          : typeof body?.detail === "string"
            ? body.detail
            : "Something went wrong. Please try again.";
    h.onError({ message: msg, retryable: r.status !== 422 });
    return;
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, i);
        buf = buf.slice(i + 2);
        let ev = "message",
          data = "";
        for (const line of block.split("\n")) {
          if (line.startsWith("event: ")) ev = line.slice(7);
          else if (line.startsWith("data: ")) data += line.slice(6);
        }
        if (!data) continue;
        const parsed = JSON.parse(data);
        if (ev === "meta") {
          const safe = MetaEventSchema.safeParse(parsed);
          if (safe.success) h.onMeta?.(safe.data as Parameters<NonNullable<ChatHandlers["onMeta"]>>[0]);
          else h.onMeta?.(parsed);
        } else if (ev === "support") {
          h.onSupport?.(parsed);
        } else if (ev === "delta" && typeof parsed?.text === "string") {
          h.onDelta(parsed.text);
        } else if (ev === "done") {
          const safe = DoneEventSchema.safeParse(parsed);
          if (safe.success) h.onDone(safe.data as Parameters<ChatHandlers["onDone"]>[0]);
          else h.onDone(parsed);
        } else if (ev === "error") {
          const safe = ErrorEventSchema.safeParse(parsed);
          h.onError(safe.success ? safe.data : { message: "Something went wrong.", retryable: true });
        }
      }
    }
  } catch {
    if (!signal.aborted) h.onError({ message: "The connection dropped. Please try again.", retryable: true });
  }
}

export function newSessionId(): string {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** One id per browser tab, shared by chat and activity events (never sent anywhere else). */
export const TAB_SESSION = newSessionId();
