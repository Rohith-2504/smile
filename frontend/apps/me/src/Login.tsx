import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError, type OwnerStatus } from "./api";
import { fmtWhen } from "./format";

export function Login({ onSignedIn, notice }: { onSignedIn: (r: { method: string; recoveryCodesLeft: number }) => void; notice?: string | null }) {
  const [status, setStatus] = useState<OwnerStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [statusLoading, setStatusLoading] = useState(true);

  const loadStatus = () => {
    setStatusLoading(true);
    setStatusError(null);
    api
      .status()
      .then(setStatus)
      .catch((e) => {
        if (e instanceof ApiError && e.status >= 500) {
          setStatusError("The owner service is temporarily unavailable (database connection or server error).");
        } else {
          setStatusError(e instanceof ApiError ? e.message : "Can't reach the server.");
        }
      })
      .finally(() => setStatusLoading(false));
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.login(
        !status?.mfa ? { password } : useRecovery ? { password, recoveryCode: recovery.trim() } : { password, code: code.replace(/\s/g, "") },
      );
      setPassword("");
      onSignedIn(r);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign-in failed.");
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login">
      <div className="login-card">
        <p className="brand">
          <span aria-hidden="true">✿</span> Smile <span className="brand-sub">owner</span>
        </p>
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        {statusLoading ? (
          <p className="muted" role="status">
            Checking owner status…
          </p>
        ) : statusError ? (
          <div className="stack">
            <p className="notice bad" role="alert">
              {statusError}
            </p>
            <button type="button" className="btn primary block" onClick={loadStatus}>
              Retry
            </button>
          </div>
        ) : status && !status.initialised ? (
          <div className="setup">
            <h1>Set up the owner account</h1>
            <p>There's no owner account yet. From the <code>backend</code> folder (with the same <code>DATABASE_URL</code> as the site), run:</p>
            <pre>
              <code>.venv\Scripts\python -m app.admin_cli init</code>
            </pre>
            <p className="muted">It asks you to choose a password. Then reload this page.</p>
          </div>
        ) : (
          <form onSubmit={submit} aria-describedby={error ? "login-error" : undefined}>
            <h1>Sign in</h1>
            {status?.lockedUntil && (
              <p className="notice bad" role="alert">
                Too many failed attempts — locked until {fmtWhen(status.lockedUntil)}. The server CLI can unlock it (<code>admin_cli unlock</code>).
              </p>
            )}
            <label>
              Password
              <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
            </label>
            {!status?.mfa ? null : useRecovery ? (
              <label>
                Recovery code
                <input
                  autoComplete="off"
                  spellCheck={false}
                  value={recovery}
                  onChange={(e) => setRecovery(e.target.value)}
                  placeholder="ABCDE-FGHJK"
                  required
                  maxLength={24}
                />
              </label>
            ) : (
              <label>
                Authenticator code
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9 ]{6,8}"
                  maxLength={8}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123 456"
                  required
                />
              </label>
            )}
            {error && (
              <p id="login-error" className="notice bad" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn primary block" disabled={busy}>
              {busy ? "Checking…" : "Sign in"}
            </button>
            {status?.mfa && (
              <button type="button" className="linkish" onClick={() => setUseRecovery((v) => !v)}>
                {useRecovery ? "Use my authenticator app instead" : "Lost your phone? Use a recovery code"}
              </button>
            )}
          </form>
        )}
        <p className="fine">Private area. Every sign-in and change is recorded in the audit log.</p>
      </div>
    </main>
  );
}
