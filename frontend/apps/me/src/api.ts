/** Client for /api/me. Every request carries X-Smile-Admin (CSRF) and the HttpOnly session cookie. Nothing secret
 * lives in this bundle: all data comes from the server after sign-in. */
import type { AdminSession, BunnySettings, Character, Config, Conversations, Features, HealthInfo, Overview, Privacy, Security, SiteInfo, System, Thought, ThoughtCategory, Visitors } from "./types";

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
  const extSignal = init.signal;
  if (extSignal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
  const onExtAbort = () => ctrl.abort();
  extSignal?.addEventListener("abort", onExtAbort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, 15_000);
  let r: Response;
  try {
    r = await fetch(`/api/me${path}`, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json", "X-Smile-Admin": "1", "ngrok-skip-browser-warning": "1", ...(init.headers ?? {}) },
      signal: ctrl.signal,
    });
  } catch (err) {
    if (extSignal?.aborted && !timedOut) {
      throw err instanceof Error ? err : new DOMException("Aborted", "AbortError");
    }
    throw new ApiError(ctrl.signal.aborted ? "The server took too long to answer." : "Can't reach the server.", 0);
  } finally {
    clearTimeout(timer);
    extSignal?.removeEventListener("abort", onExtAbort);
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

export type InboxFilter = "all" | "unread" | "recent" | "active" | "archived";

export interface InboxConversationSummary {
  id: string;
  sessionId: string;
  visitorName: string | null;
  visitorRef: string;
  visitorLabel: string;
  title: string;
  provider: string;
  createdAt: string;
  updatedAt: string;
  messages: number;
  turnCount: number;
  consentGranted: boolean;
  historyAvailable: boolean;
  lastMessagePreview: string | null;
  lastMessageRole: "user" | "assistant" | null;
  lastMessageAt: string | null;
  unread: boolean;
  status: "active" | "archived";
  archived: boolean;
  lastReadAt: string | null;
}

export interface InboxMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  mode: string | null;
  emotion: string | null;
  animation: string | null;
  at: string;
}

export interface InboxConversationDetail {
  id: string;
  sessionId: string;
  visitorName: string | null;
  visitorRef: string;
  visitorLabel: string;
  title: string;
  provider: string;
  status: "active" | "archived";
  archived: boolean;
  consentGranted: boolean;
  historyAvailable: boolean;
  unavailableReason: string | null;
  turnCount: number;
  totalMessages: number;
  hasMore: boolean;
  oldestId: number | null;
  unread: boolean;
  lastReadAt: string | null;
  createdAt: string;
  updatedAt: string;
  messages: InboxMessage[];
}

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

export interface OwnerStatus {
  initialised: boolean;
  lockedUntil: string | null;
  mfa: boolean; // false = password only
  ipGate: boolean;
}

export interface StepUp {
  password: string;
  code?: string;
}
export interface SessionInfo {
  createdAt: string;
  expiresAt: string;
  idleMinutes: number;
  ip: string;
  recoveryCodesLeft: number;
  passwordChangedAt: string | null;
}

export interface BookingSettings {
  enabled: boolean;
  restricted: boolean;
  authorizedName: string;
  authorizedNames: string[];
  chatNotify: boolean;
  restrictedMessage: string;
  unavailableMessage: string;
  ownerName?: string;
  updatedAt: string | null;
  defaults?: { authorizedName: string; restrictedMessage: string; unavailableMessage: string; ownerName?: string };
}
export interface EmailSettings {
  host: string;
  port: number;
  username: string;
  encryption: "starttls" | "ssl" | "none";
  senderEmail: string;
  senderName: string;
  passwordSet: boolean;
  configured: boolean;
  lastTestOkAt: string | null;
  lastError: string | null;
  updatedAt: string | null;
  recipient: string;
}
export interface Booking {
  id: number;
  reference: string;
  name: string;
  email: string;
  contact: string;
  subject: string;
  description: string;
  category: string;
  preferredDate: string;
  preferredTime: string;
  location: string;
  submissionStatus: "sending" | "sent" | "failed";
  ownerStatus: "new" | "reviewed" | "accepted" | "declined";
  ownerNote: string;
  emailError: string | null;
  createdAt: string;
  sentAt: string | null;
  attachments: { id?: number; filename: string; contentType: string; size: number }[];
}
export interface BookingList {
  counts: { total: number; new: number; pending: number; reviewed: number; accepted: number; declined: number };
  items: Booking[];
}

export const api = {
  bookingSettings: () => call<BookingSettings>("/settings/booking"),
  saveBookingSettings: (b: Pick<BookingSettings, "enabled" | "restricted" | "chatNotify" | "authorizedName" | "authorizedNames" | "restrictedMessage" | "unavailableMessage" | "ownerName">) =>
    call<BookingSettings>("/settings/booking", { method: "PUT", body: JSON.stringify(b) }),
  emailSettings: () => call<EmailSettings>("/settings/email"),
  saveEmailSettings: (b: Omit<EmailSettings, "passwordSet" | "configured" | "lastTestOkAt" | "lastError" | "updatedAt" | "recipient"> & { password: string }) =>
    call<EmailSettings>("/settings/email", { method: "PUT", body: JSON.stringify(b) }),
  testEmailConnection: () => post<EmailSettings & { ok: true }>("/settings/email/test-connection"),
  sendTestEmail: () => post<EmailSettings & { ok: true; sentTo: string }>("/settings/email/send-test"),
  sendCustomEmail: (b: { toEmail: string; subject: string; body: string; templateId?: string }) =>
    post<EmailSettings & { ok: true; sentTo: string }>("/settings/email/send-custom", b),
  bookings: (status = "") => call<BookingList>(`/bookings${status ? `?status=${status}` : ""}`),
  booking: (id: number) => call<Booking>(`/bookings/${id}`),
  updateBooking: (id: number, b: { ownerStatus?: Booking["ownerStatus"]; ownerNote?: string }) => post<Booking>(`/bookings/${id}`, b),
  resendBooking: (id: number) => post<Booking>(`/bookings/${id}/resend`),
  boot: () => call<OwnerStatus & { authenticated: boolean }>("/boot", {}, true),
  status: () => call<OwnerStatus>("/status", {}, true),
  login: (b: { password: string; code?: string; recoveryCode?: string }) =>
    post<{ ok: true; method: "password" | "totp" | "recovery_code"; recoveryCodesLeft: number }>("/login", b, true),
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
  updateSite: (b: Partial<{ greeting: string; intro: string; disabledClips: string[]; disabledItems: string[]; disabledFeatures: string[]; bunny: Partial<BunnySettings> }>) =>
    call<SiteInfo>("/site", { method: "PUT", body: JSON.stringify(b) }),
  health: () => call<HealthInfo>("/health"),

  conversationLogs: (opts?: { filter?: InboxFilter; q?: string; signal?: AbortSignal }) => {
    const params = new URLSearchParams();
    if (opts?.filter) params.set("filter", opts.filter);
    if (opts?.q?.trim()) params.set("q", opts.q.trim());
    const qs = params.toString();
    return call<InboxConversationSummary[]>(`/conversation-logs${qs ? `?${qs}` : ""}`, { signal: opts?.signal });
  },
  conversationLog: (
    id: string,
    opts?: { limit?: number; beforeId?: number; q?: string; markRead?: boolean; signal?: AbortSignal },
  ) => {
    const params = new URLSearchParams();
    if (opts?.limit != null) params.set("limit", String(opts.limit));
    if (opts?.beforeId != null) params.set("beforeId", String(opts.beforeId));
    if (opts?.q?.trim()) params.set("q", opts.q.trim());
    if (opts?.markRead === false) params.set("markRead", "false");
    const qs = params.toString();
    return call<InboxConversationDetail>(`/conversation-logs/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`, { signal: opts?.signal });
  },
  archiveConversationLog: (id: string, archived: boolean) =>
    post<{ id: string; status: "active" | "archived"; archived: boolean }>(`/conversation-logs/${encodeURIComponent(id)}/archive`, { archived }),
  markConversationRead: (id: string) =>
    post<{ id: string; lastReadAt: string | null; unread: boolean }>(`/conversation-logs/${encodeURIComponent(id)}/read`),
  deleteConversationLog: (id: string) => call<void>(`/conversation-logs/${encodeURIComponent(id)}`, { method: "DELETE" }),

  plans: () =>
    call<
      {
        id: number;
        sessionId: string;
        title: string;
        activity: string;
        proposedDate: string;
        proposedTime: string;
        location: string;
        notes: string;
        visitorMessage: string;
        status: string;
        ownerNote: string;
        createdAt: string;
        updatedAt: string;
      }[]
    >("/plans"),
  updatePlan: (id: number, b: { status: string; ownerNote: string }) =>
    call<{ ok: boolean; id: number; status: string; ownerNote: string }>(`/plans/${id}`, { method: "PUT", body: JSON.stringify(b) }),

  invitations: () =>
    call<
      {
        id: number;
        title: string;
        description: string;
        scheduledDate: string;
        scheduledTime: string;
        activityType: string;
        destination: string;
        message: string;
        active: boolean;
        responses: Record<string, number>;
        createdAt: string;
      }[]
    >("/invitations"),
  createInvitation: (b: {
    title: string;
    description: string;
    scheduledDate: string;
    scheduledTime: string;
    activityType: string;
    destination: string;
    message: string;
    active: boolean;
  }) => post<{ ok: boolean; id: number }>("/invitations", b),
  toggleInvitation: (id: number) => call<{ ok: boolean; active: boolean }>(`/invitations/${id}/toggle`, { method: "PUT" }),
  deleteInvitation: (id: number) => call<void>(`/invitations/${id}`, { method: "DELETE" }),

  knowledge: () =>
    call<{
      status: {
        indexedChunks: number;
        categories: Record<string, number>;
        namespaces?: Record<string, number>;
        confidences?: Record<string, number>;
      };
      docs: {
        id: number;
        title: string;
        category: string;
        tags: string;
        content: string;
        source: string;
        permissionLevel: string;
        namespace?: string;
        confidence?: string;
        ownerOrSubject?: string;
        consentScope?: string;
        sensitivity?: string;
        expiresAt?: string | null;
        version: number;
        enabled: boolean;
        createdAt: string;
        updatedAt: string;
      }[];
      archives?: {
        id: number;
        subjectKey: string;
        sourceLabel: string;
        sourceType: string;
        dateRange: string;
        permissionConfirmed: boolean;
        curatedSummary: string;
        visitorNotice: string;
        consentScope: string;
        enabled: boolean;
        expiresAt: string | null;
        revokedAt: string | null;
        createdAt: string;
        updatedAt: string;
      }[];
    }>("/knowledge"),
  addKnowledge: (b: {
    title: string;
    category: string;
    tags: string;
    content: string;
    namespace?: "public_character_knowledge" | "private_owner_notes";
    confidence?: "USER_CONFIRMED" | "USER_PREFERENCE" | "PROJECT_CONTEXT" | "VISITOR_SHARED";
    ownerOrSubject?: string;
    expiresAt?: string | null;
  }) =>
    post<{ ok: boolean; id: number; status: { indexedChunks: number; categories: Record<string, number> } }>("/knowledge", b),
  deleteKnowledge: (id: number) => call<void>(`/knowledge/${id}`, { method: "DELETE" }),
  reindexKnowledge: () => post<{ ok: boolean; indexedChunks: number; status: { indexedChunks: number; categories: Record<string, number> } }>("/knowledge/reindex"),
  createArchive: (b: {
    subjectKey: string;
    sourceLabel: string;
    sourceType: "curated_summary" | "conversation_export" | "transcript";
    dateRange: string;
    permissionConfirmed: boolean;
    curatedSummary: string;
    visitorNotice: string;
    expiresAt?: string | null;
  }) => post<{ ok: boolean; id: number; accessToken: string; sharePath: string }>("/archives", b),
  revokeArchive: (id: number) => post<{ ok: boolean; id: number; revoked: boolean }>(`/archives/${id}/revoke`),
  deleteArchive: (id: number) => call<void>(`/archives/${id}`, { method: "DELETE" }),
  deleteVisitor: (b: StepUp & { reference: string }) => post<{ ok: true }>("/visitor-data/delete", b),
  names: () => call<VisitorNames>("/names?limit=1000"),
  removeName: (reference: string) => post<{ ok: true }>(`/names/${encodeURIComponent(reference)}/remove`),
  clearAnalytics: (b: StepUp & { scope: "all" | "before"; before?: string }) => post<{ ok: true; deleted: Record<string, number> }>("/analytics/clear", b),
  updateConfig: (b: StepUp & { settings: Record<string, string | number | boolean> }) =>
    call<{ ok: true; settings: Record<string, string>; purged: Record<string, number> }>("/config", { method: "PUT", body: JSON.stringify(b) }),
};
