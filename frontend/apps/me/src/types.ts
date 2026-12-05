/** Shapes returned by /api/me (backend/app/admin/stats.py). Aggregates only. */
export type Pair = { label: string; n: number };
export type Day = { day: string; n: number };

export interface Health {
  status: "ok" | "degraded" | "down";
  db: boolean;
  provider: string;
  offline: boolean;
  aiFailures24h: number;
  serverErrors24h: number;
}
export interface Kpi {
  value: number;
  prev?: number;
}
export interface Overview {
  days: number;
  kpis: { sessions: Kpi; messages: Kpi; aiReplies: Kpi; songs: Kpi; errors: Kpi; consentedVisitors: Kpi };
  daily: { sessions: Day[]; messages: Day[] };
  topFeatures: Pair[];
  health: Health;
}
export interface Visitors {
  days: number;
  sessions: number;
  dailySessions: Day[];
  consentedVisitors: number;
  returningVisitors: number;
  devices: Pair[];
  browsers: Pair[];
  sections: Pair[];
  session: { medianSeconds: number | null; p90Seconds: number | null; avgEvents: number | null; bounceRate: number | null };
  funnel: Pair[];
}
export interface Features {
  days: number;
  events: Pair[];
  activities: Pair[];
  moods: Pair[];
  quizResults: Pair[];
  quiz: { started: number; completed: number };
  challenges: Pair[];
  surprises: Pair[];
  reminders: Pair[];
  promptsShown: number;
  voiceInput: number;
  memoryToggles: Pair[];
}
export interface Character {
  days: number;
  animations: Pair[];
  expressions: Pair[];
  outfits: Pair[];
  accessories: Pair[];
  wardrobeOpened: number;
  songs: Pair[];
  songsStopped: number;
  muted: Pair[];
  assetLoad: { count: number; failed: number; p50ms: number | null; p95ms: number | null };
  renderErrors: Pair[];
}
export interface Conversations {
  days: number;
  note: string;
  replies: number;
  ok: number;
  failureRate: number | null;
  latency: { p50ms: number | null; p95ms: number | null };
  providers: Pair[];
  errors: Pair[];
  safety: Pair[];
  tokens: { input: number; output: number };
  cost: { usd: number; inPerMTok: number; outPerMTok: number };
  dailyOk: Day[];
  dailyFailed: Day[];
  actions: { opened: number; sent: number; stopped: number; retried: number; cleared: number };
}
export interface Privacy {
  visitorsOnRecord: number;
  analyticsConsent: number;
  memoryConsent: number;
  consentChanges30d: Pair[];
  deletions: { total: number; completed: number; pending: number; last30d: number };
  memory: { note: string; items: number; people: number; avgPerPerson: number | null; oldestDays: number | null };
  storage: { events: number; oldestEvent: string | null; chatStats: number };
  retention: Record<string, string>;
}
export interface RouteStat {
  route: string;
  n: number;
  errors: number;
  p95ms: number | null;
}
export interface System {
  health: Health;
  version: string;
  python: string;
  platform: string;
  uptimeSeconds: number;
  model: string | null;
  db: { bytes: number; rows: Record<string, number> };
  requests24h: {
    total: number;
    p50ms: number | null;
    p95ms: number | null;
    status: Record<"2xx" | "3xx" | "4xx" | "429" | "5xx", number>;
    routes: RouteStat[];
    hourly: { hour: string; n: number }[];
  };
  errors7d: { ai: Pair[]; frontend: Pair[]; assets: number; server: Pair[] };
}
export interface AdminSession {
  id: number;
  created_at: string;
  last_seen: string;
  expires_at: string;
  ip: string;
  agent: string;
  current: boolean;
}
export interface AllowEntry {
  id: number;
  cidr: string;
  label: string;
  added_at: string;
  added_by: string;
  expires_at: string | null;
}
export interface AuditRow {
  id: number;
  at: string;
  ip: string;
  action: string;
  detail: string;
  ok: number;
}
export interface Security {
  currentIp: string;
  account: { createdAt: string | null; passwordChangedAt: string | null; recoveryCodesLeft: number; mfa: boolean; failedAttempts: number; lockedUntil: string | null };
  sessions: AdminSession[];
  allowlist: AllowEntry[];
  ipGate: boolean;
  counts7d: { loginOk: number; loginFailed: number; gateDenied: number };
  audit: AuditRow[];
}
export interface Config {
  settings: Record<string, string>;
  environment: Record<string, string | number | boolean | string[] | null>;
  today: string;
}

// ---------------------------------------------------------------- content & site management
export type Attribution = "verified_quote" | "public_domain" | "original" | "unattributed";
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
  attribution: Attribution;
  credit: string;
  moodTags: string;
  featured: boolean;
  sourceNote: string;
  verified: boolean;
  published: boolean;
  dailyDate: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}
export interface ThoughtCategory {
  id: string;
  label: string;
  blurb: string;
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
export interface SiteInfo {
  site: { greeting: string; intro: string; disabledClips: string[]; disabledItems: string[]; disabledFeatures: string[]; bunny?: BunnySettings };
  features: string[];
  character: { outfits: CatalogItem[]; accessories: CatalogItem[]; props: CatalogItem[]; bike: CatalogItem; disabledClips: string[]; statusLegend: Record<string, string> };
  clips: { id: string; label: string; group: string }[];
}
export interface HealthInfo {
  backend: { status: string; version: string };
  database: { status: string };
  ai: { status: string; detail: string; provider: string; replies24h: number; failed24h: number };
  frontend: { status: string; errors24h: number; characterLoads24h: number; failedLoads24h: number };
  assets: Record<string, { ok: boolean; bytes: number; modified: string | null }>;
  mocapFiles: string[];
  thoughts: { published: number; drafts: number; unverifiedQuotes: number };
}

/** Mini Bunny behaviour (the server clamps every value; see backend app/site_config.py BUNNY_DEFAULTS). */
export interface BunnySettings {
  transitionSpeed: number;
  idleFrequency: number;
  intensity: number;
  chatReactions: boolean;
  touchReactions: boolean;
  musicReactions: boolean;
  effects: boolean;
}
