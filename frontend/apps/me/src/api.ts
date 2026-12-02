/** Client for /api/me. Every request carries X-Smile-Admin (CSRF) and the HttpOnly session cookie. Nothing secret
 * lives in this bundle: all data comes from the server after sign-in. */
import type { AdminSession, Character, Config, Conversations, Features, HealthInfo, Overview, Privacy, Security, SiteInfo, System, Thought, ThoughtCategory, Visitors } from "./types";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function call<T>(path: string, init: RequestInit = {}, quiet401 = false): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  let r: Response;
  try {
    r = await fetch(`/api/me${path}`, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json", "X-Smile-Admin": "1", ...(init.headers ?? {}) },
      signal: ctrl.signal,
    });
  } catch {
    throw new ApiError(ctrl.signal.aborted ? "The server took too long to answer." : "Can't reach the server.", 0);
  } finally {
    clearTimeout(timer);
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && !quiet401) onUnauthorized();
    const detail = typeof body?.detail === "string" ? body.detail : r.status === 404 ? "Not available from this network." : `Request failed (${r.status}).`;
    throw new ApiError(detail, r.status);
  }
  return body as T;
}

const post = <T>(path: string, body?: unknown, quiet401 = false) =>
  call<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }, quiet401);

export interface ThoughtInput {
  category: string;
  language: string;
  text: string;
  originalScript: string;
  transliteration: string;
  translation: string;
  author: string;
  work: string;
  sourceNote: string;
  attribution: "verified_quote" | "public_domain" | "original" | "unattributed";
  verified: boolean;
  moodTags: string;
  published: boolean;
  featured: boolean;
}

export interface VisitorNames {
  total: number;
  withoutName: number;
  items: { reference: string; name: string; nameSetAt: string; firstSeen: string; lastSeen: string | null }[];
}

export interface StepUp {
  password: string;
  code: string;
}
export interface SessionInfo {
  createdAt: string;
  expiresAt: string;
  idleMinutes: number;
  ip: string;
  recoveryCodesLeft: number;
  passwordChangedAt: string | null;
}

export const api = {
  status: () => call<{ initialised: boolean; lockedUntil: string | null }>("/status", {}, true),
  login: (b: { password: string; code?: string; recoveryCode?: string }) =>
    post<{ ok: true; method: "totp" | "recovery_code"; recoveryCodesLeft: number }>("/login", b, true),
  logout: () => post<{ ok: true }>("/logout", undefined, true),
  session: () => call<SessionInfo>("/session", {}, true),

  overview: (days: number) => call<Overview>(`/overview?days=${days}`),
  visitors: (days: number) => call<Visitors>(`/visitors?days=${days}`),
  features: (days: number) => call<Features>(`/features?days=${days}`),
  character: (days: number) => call<Character>(`/character?days=${days}`),
  conversations: (days: number) => call<Conversations>(`/conversations?days=${days}`),
  privacy: () => call<Privacy>("/privacy"),
  system: () => call<System>("/system"),
  security: () => call<Security>("/security"),
  config: () => call<Config>("/config"),

  sessions: () => call<AdminSession[]>("/sessions"),
  revokeSession: (id: number) => post<{ ok: true }>(`/sessions/${id}/revoke`),
  revokeOthers: () => post<{ ok: true; revoked: number }>("/sessions/revoke-others"),
  addAllow: (b: StepUp & { cidr: string; label: string; hours?: number | null }) => post<{ ok: true; id: number; cidr: string }>("/allowlist", b),
  removeAllow: (id: number, s: StepUp) => post<{ ok: true }>(`/allowlist/${id}/remove`, s),
  regenerateCodes: (s: StepUp) => post<{ codes: string[] }>("/recovery-codes", s),
  changePassword: (b: StepUp & { newPassword: string }) => post<{ ok: true; otherSessionsRevoked: number }>("/password", b),
  thoughts: () => call<{ items: Thought[]; categories: ThoughtCategory[] }>("/thoughts"),
  createThought: (b: ThoughtInput) => post<Thought>("/thoughts", b),
  updateThought: (id: number, b: ThoughtInput) => call<Thought>(`/thoughts/${id}`, { method: "PUT", body: JSON.stringify(b) }),
  deleteThought: (id: number) => post<{ ok: true }>(`/thoughts/${id}/delete`),
  pinDaily: (id: number, day: string | null) => post<{ ok: true }>(`/thoughts/${id}/daily`, { day }),
  site: () => call<SiteInfo>("/site"),
  updateSite: (b: Partial<{ greeting: string; intro: string; disabledClips: string[]; disabledItems: string[]; disabledFeatures: string[] }>) =>
    call<SiteInfo>("/site", { method: "PUT", body: JSON.stringify(b) }),
  health: () => call<HealthInfo>("/health"),
  deleteVisitor: (b: StepUp & { reference: string }) => post<{ ok: true }>("/visitor-data/delete", b),
  names: () => call<VisitorNames>("/names?limit=1000"),
  removeName: (reference: string) => post<{ ok: true }>(`/names/${encodeURIComponent(reference)}/remove`),
  clearAnalytics: (b: StepUp & { scope: "all" | "before"; before?: string }) => post<{ ok: true; deleted: Record<string, number> }>("/analytics/clear", b),
  updateConfig: (b: StepUp & { settings: Record<string, string | number | boolean> }) =>
    call<{ ok: true; settings: Record<string, string>; purged: Record<string, number> }>("/config", { method: "PUT", body: JSON.stringify(b) }),
};
