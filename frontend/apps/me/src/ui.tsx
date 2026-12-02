import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError, type StepUp } from "./api";
import type { Health } from "./types";

// ---------------------------------------------------------------- data loading
export function useData<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [at, setAt] = useState<Date | null>(null);
  useEffect(() => {
    let live = true;
    setLoading(true);
    load()
      .then((d) => {
        if (!live) return;
        setData(d);
        setError(null);
        setAt(new Date());
      })
      .catch((e: unknown) => live && setError(e instanceof ApiError ? e.message : "Couldn't load this section."))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [...deps, tick]); // callers pass the inputs of load() as deps
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload, at };
}

// ---------------------------------------------------------------- layout pieces
export function Page({ title, intro, actions, children }: { title: string; intro?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="page" aria-labelledby="page-title">
      <header className="page-head">
        <div>
          <h1 id="page-title">{title}</h1>
          {intro && <p className="intro">{intro}</p>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function Card({ title, children, wide, note }: { title?: string; children: ReactNode; wide?: boolean; note?: ReactNode }) {
  return (
    <div className={wide ? "card wide" : "card"}>
      {title && <h2 className="card-title">{title}</h2>}
      {children}
      {note && <p className="card-note">{note}</p>}
    </div>
  );
}

export function Loadable<T>({ state, children }: { state: { data: T | null; error: string | null; loading: boolean; reload: () => void }; children: (d: T) => ReactNode }) {
  if (state.error && !state.data)
    return (
      <div className="notice bad" role="alert">
        {state.error}{" "}
        <button type="button" className="btn small" onClick={state.reload}>
          Try again
        </button>
      </div>
    );
  if (!state.data) return <div className="skeleton" aria-busy="true" aria-label="Loading" />;
  return <>{children(state.data)}</>;
}

const STATUS_TEXT = { ok: "Healthy", degraded: "Degraded", down: "Down" } as const;
export function StatusIcon({ kind }: { kind: "good" | "warning" | "serious" | "critical" }) {
  const p = {
    good: <path d="M4.5 8.2l2.3 2.3 4.7-5" />,
    warning: <path d="M8 4.5v4M8 11.2v.1" />,
    serious: <path d="M8 4.5v4M8 11.2v.1" />,
    critical: <path d="M5.2 5.2l5.6 5.6M10.8 5.2l-5.6 5.6" />,
  }[kind];
  return (
    <svg className={`sicon ${kind}`} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <circle cx="8" cy="8" r="7.5" />
      <g>{p}</g>
    </svg>
  );
}
export function HealthBadge({ h }: { h: Health }) {
  const kind = h.status === "ok" ? "good" : h.status === "degraded" ? "warning" : "critical";
  return (
    <span className={`badge ${kind}`}>
      <StatusIcon kind={kind} /> {STATUS_TEXT[h.status]}
    </span>
  );
}

export function Kv({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="kv">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Updated({ at, onRefresh, loading }: { at: Date | null; onRefresh: () => void; loading: boolean }) {
  return (
    <span className="updated">
      {at && <span>Updated {at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>}
      <button type="button" className="btn ghost small" onClick={onRefresh} disabled={loading}>
        {loading ? "Refreshing…" : "Refresh"}
      </button>
    </span>
  );
}

// ---------------------------------------------------------------- step-up confirmation (password + fresh code for every change)
type Ask = (action: string, run: (s: StepUp) => Promise<void>) => void;
const StepUpCtx = createContext<Ask>(() => {});
export const useStepUp = () => useContext(StepUpCtx);

export function StepUpProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<{ action: string; run: (s: StepUp) => Promise<void> } | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [mfa, setMfa] = useState(true);
  useEffect(() => {
    api.status().then((st) => setMfa(st.mfa)).catch(() => undefined);
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const ask: Ask = useCallback((action, run) => {
    setReq({ action, run });
    setPassword("");
    setCode("");
    setError(null);
  }, []);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (req && !d.open) d.showModal();
    if (!req && d.open) d.close();
  }, [req]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!req) return;
    setBusy(true);
    setError(null);
    try {
      await req.run(mfa ? { password, code: code.replace(/\s/g, "") } : { password });
      setReq(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work.");
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <StepUpCtx.Provider value={ask}>
      {children}
      <dialog ref={dialog} className="modal" onClose={() => setReq(null)} aria-labelledby="stepup-title">
        <form onSubmit={submit}>
          <h2 id="stepup-title">Confirm: {req?.action}</h2>
          <p className="muted">{mfa ? "Every change needs your password and a fresh code from your authenticator app." : "Every change needs your password."}</p>
          <label>
            Password
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
          </label>
          {mfa && (
            <label>
              Authenticator code
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9 ]{6,8}"
                maxLength={8}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                placeholder="123 456"
              />
            </label>
          )}
          {error && (
            <p className="notice bad" role="alert">
              {error}
            </p>
          )}
          <div className="row end">
            <button type="button" className="btn ghost" onClick={() => setReq(null)} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={busy}>
              {busy ? "Checking…" : "Confirm"}
            </button>
          </div>
        </form>
      </dialog>
    </StepUpCtx.Provider>
  );
}
