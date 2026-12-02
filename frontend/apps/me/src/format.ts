const nf = new Intl.NumberFormat("en");
const compactNf = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export const fmtInt = (n: number | null | undefined) => (n == null ? "–" : nf.format(Math.round(n)));
export const fmtCompact = (n: number | null | undefined) => (n == null ? "–" : Math.abs(n) < 10_000 ? nf.format(Math.round(n)) : compactNf.format(n));
export const fmtPct = (r: number | null | undefined, digits = 0) => (r == null ? "–" : `${(r * 100).toFixed(digits)}%`);
export const fmtMs = (ms: number | null | undefined) => (ms == null ? "–" : ms >= 1000 ? `${(ms / 1000).toFixed(ms >= 10_000 ? 0 : 1)} s` : `${Math.round(ms)} ms`);
export const fmtUsd = (n: number) => (n < 0.01 && n > 0 ? "< $0.01" : `$${n.toFixed(2)}`);

export function fmtDuration(seconds: number | null | undefined): string {
  if (seconds == null) return "–";
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export function fmtBytes(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 ** 2) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}

/** "2026-12-02" → "2 Dec" */
export function fmtDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** ISO timestamp → local "2 Dec, 14:05" */
export function fmtWhen(iso: string | null | undefined): string {
  if (!iso) return "–";
  const d = new Date(iso);
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function fmtAgo(iso: string | null | undefined): string {
  if (!iso) return "–";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 0) return `in ${fmtDuration(-s)}`;
  if (s < 45) return "just now";
  return `${fmtDuration(s).split(" ")[0]} ago`;
}

/** "message_sent" → "Message sent"; "dance_groove" → "Dance groove" */
export function pretty(label: string): string {
  if (!label) return label;
  const t = label.replace(/[_:]+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function delta(value: number, prev: number | undefined): number | null {
  if (prev == null) return null;
  if (prev === 0) return value === 0 ? 0 : null;
  return (value - prev) / prev;
}
