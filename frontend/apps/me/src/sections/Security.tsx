import { useState, type FormEvent } from "react";
import { api, ApiError } from "../api";
import { DataTable, Stat } from "../charts";
import { fmtAgo, fmtWhen, pretty } from "../format";
import type { AuditRow } from "../types";
import { Card, Kv, Loadable, Page, StatusIcon, Updated, useData, useStepUp } from "../ui";

function agentName(ua: string): string {
  const u = ua.toLowerCase();
  const b = u.includes("edg/") ? "Edge" : u.includes("firefox") ? "Firefox" : u.includes("chrome") ? "Chrome" : u.includes("safari") ? "Safari" : "Browser";
  const os = u.includes("windows") ? "Windows" : u.includes("android") ? "Android" : u.includes("iphone") || u.includes("ipad") ? "iOS" : u.includes("mac os") ? "macOS" : u.includes("linux") ? "Linux" : "";
  return os ? `${b} on ${os}` : b;
}

function detailText(r: AuditRow): string {
  try {
    const d = JSON.parse(r.detail) as Record<string, unknown>;
    return Object.entries(d)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(" → ") : String(v)}`)
      .join(", ");
  } catch {
    return r.detail;
  }
}

export function SecurityPage() {
  const s = useData(() => api.security(), []);
  const ask = useStepUp();
  const [codes, setCodes] = useState<string[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [cidr, setCidr] = useState("");
  const [label, setLabel] = useState("");
  const [temp, setTemp] = useState(false);
  const [failuresOnly, setFailuresOnly] = useState(false);
  const [pw, setPw] = useState({ next: "", again: "" });

  const done = (text: string) => {
    setMsg({ ok: true, text });
    s.reload();
  };
  const fail = (e: unknown) => setMsg({ ok: false, text: e instanceof ApiError ? e.message : "That didn't work." });

  const addAllow = (e: FormEvent) => {
    e.preventDefault();
    const entry = cidr.trim();
    ask(`allow ${entry}`, async (st) => {
      const r = await api.addAllow({ ...st, cidr: entry, label: label.trim(), hours: temp ? 24 : null });
      setCidr("");
      setLabel("");
      done(`Allowed ${r.cidr}.`);
    });
  };

  const changePassword = (e: FormEvent) => {
    e.preventDefault();
    if (pw.next !== pw.again) return setMsg({ ok: false, text: "The new passwords don't match." });
    ask("change password", async (st) => {
      const r = await api.changePassword({ ...st, newPassword: pw.next });
      setPw({ next: "", again: "" });
      done(`Password changed.${r.otherSessionsRevoked ? ` ${r.otherSessionsRevoked} other session(s) signed out.` : ""}`);
    });
  };

  const download = () => {
    if (!codes) return;
    const blob = new Blob([`Smile owner recovery codes (${new Date().toISOString().slice(0, 10)})\nEach code works once.\n\n${codes.join("\n")}\n`], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "smile-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Page
      title="Security & audit"
      intro="Who can reach /me, active sign-ins, recovery codes and the record of every sign-in and change."
      actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}
    >
      {msg && (
        <p className={msg.ok ? "notice good" : "notice bad"} role={msg.ok ? "status" : "alert"}>
          {msg.text}{" "}
          <button type="button" className="linkish" onClick={() => setMsg(null)}>
            Dismiss
          </button>
        </p>
      )}
      <Loadable state={s}>
        {(d) => {
          const audit = failuresOnly ? d.audit.filter((r) => !r.ok) : d.audit;
          const low = d.account.recoveryCodesLeft <= 3;
          return (
            <>
              <div className="stats">
                <Stat label="Sign-ins (7 days)" value={d.counts7d.loginOk} />
                <Stat label="Failed sign-ins (7 days)" value={d.counts7d.loginFailed} />
                <Stat label="Blocked addresses (7 days)" value={d.counts7d.gateDenied} hint="tried /me from outside the allowlist" />
                <div className="stat">
                  <span className="stat-label">Recovery codes left</span>
                  <span className="stat-value">{d.account.recoveryCodesLeft}</span>
                  {low && (
                    <span className="stat-delta bad">
                      <StatusIcon kind="warning" /> make a new set
                    </span>
                  )}
                </div>
              </div>

              <div className="grid">
                <Card wide title="Who can reach /me">
                  <p className="muted">
                    Everyone else gets a plain "not found". Your current address is <code>{d.currentIp}</code>.
                  </p>
                  <DataTable
                    head={["Address / range", "Label", "Added", "Expires", ""]}
                    align={["l", "l", "l", "l", "r"]}
                    rows={d.allowlist.map((e) => [
                      <code key="c">{e.cidr}</code>,
                      e.label || "–",
                      `${fmtWhen(e.added_at)} · ${e.added_by}`,
                      e.expires_at ? fmtWhen(e.expires_at) : "never",
                      <button
                        key="b"
                        type="button"
                        className="btn ghost small"
                        onClick={() =>
                          ask(`remove ${e.cidr}`, async (st) => {
                            await api.removeAllow(e.id, st);
                            done(`Removed ${e.cidr}.`);
                          })
                        }
                      >
                        Remove
                      </button>,
                    ])}
                  />
                  <form className="inline-form" onSubmit={addAllow}>
                    <label>
                      Address or range
                      <input value={cidr} onChange={(e) => setCidr(e.target.value)} placeholder="203.0.113.7 or 100.64.0.0/10" required spellCheck={false} />
                    </label>
                    <label>
                      Label
                      <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Laptop at home" maxLength={60} />
                    </label>
                    <label className="check">
                      <input type="checkbox" checked={temp} onChange={(e) => setTemp(e.target.checked)} /> Only for 24 hours
                    </label>
                    <div className="row">
                      <button type="button" className="btn ghost" onClick={() => setCidr(d.currentIp)}>
                        Use my current address
                      </button>
                      <button type="submit" className="btn primary">
                        Add
                      </button>
                    </div>
                  </form>
                </Card>

                <Card wide title="Signed-in sessions">
                  <DataTable
                    head={["Device", "Address", "Signed in", "Last active", ""]}
                    align={["l", "l", "l", "l", "r"]}
                    rows={d.sessions.map((x) => [
                      <span key="a">
                        {agentName(x.agent)} {x.current && <span className="tag">this one</span>}
                      </span>,
                      <code key="i">{x.ip}</code>,
                      fmtWhen(x.created_at),
                      fmtAgo(x.last_seen),
                      x.current ? (
                        ""
                      ) : (
                        <button
                          key="r"
                          type="button"
                          className="btn ghost small"
                          onClick={() =>
                            api
                              .revokeSession(x.id)
                              .then(() => done("Session signed out."))
                              .catch(fail)
                          }
                        >
                          Sign out
                        </button>
                      ),
                    ])}
                  />
                  {d.sessions.length > 1 && (
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() =>
                        api
                          .revokeOthers()
                          .then((r) => done(`Signed out ${r.revoked} other session(s).`))
                          .catch(fail)
                      }
                    >
                      Sign out everywhere else
                    </button>
                  )}
                </Card>

                <Card title="Recovery codes">
                  <p className="muted">Each code works once, instead of an authenticator code — for when your phone is lost. Making a new set cancels the old one.</p>
                  {codes ? (
                    <>
                      <p className="notice good" role="status">
                        Save these now — they won't be shown again.
                      </p>
                      <ol className="codes">
                        {codes.map((c) => (
                          <li key={c}>
                            <code>{c}</code>
                          </li>
                        ))}
                      </ol>
                      <div className="row">
                        <button type="button" className="btn ghost" onClick={() => navigator.clipboard?.writeText(codes.join("\n"))}>
                          Copy
                        </button>
                        <button type="button" className="btn ghost" onClick={download}>
                          Download .txt
                        </button>
                        <button type="button" className="btn" onClick={() => setCodes(null)}>
                          I've saved them
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        ask("make new recovery codes", async (st) => {
                          const r = await api.regenerateCodes(st);
                          setCodes(r.codes);
                          s.reload();
                        })
                      }
                    >
                      Make a new set
                    </button>
                  )}
                </Card>

                <Card title="Password">
                  <Kv
                    rows={[
                      ["Last changed", fmtWhen(d.account.passwordChangedAt)],
                      ["Account created", fmtWhen(d.account.createdAt)],
                      ["Failed attempts in a row", String(d.account.failedAttempts)],
                    ]}
                  />
                  <form className="stack" onSubmit={changePassword}>
                    <label>
                      New password <span className="muted">(12+ characters)</span>
                      <input type="password" autoComplete="new-password" minLength={12} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required />
                    </label>
                    <label>
                      Repeat new password
                      <input type="password" autoComplete="new-password" minLength={12} value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} required />
                    </label>
                    <button type="submit" className="btn">
                      Change password
                    </button>
                  </form>
                </Card>

                <Card wide>
                  <div className="viz-head">
                    <h2 className="card-title">Audit log</h2>
                    <button type="button" className="chip" aria-pressed={failuresOnly} onClick={() => setFailuresOnly((v) => !v)}>
                      Failures only
                    </button>
                  </div>
                  {audit.length ? (
                    <DataTable
                      head={["When", "Result", "Action", "From", "Details"]}
                      align={["l", "l", "l", "l", "l"]}
                      rows={audit.map((r) => [
                        fmtWhen(r.at),
                        <span key="o" className={`result ${r.ok ? "good" : "critical"}`}>
                          <StatusIcon kind={r.ok ? "good" : "critical"} /> {r.ok ? "OK" : "Refused"}
                        </span>,
                        pretty(r.action),
                        <code key="ip">{r.ip}</code>,
                        <span key="d" className="detail">
                          {detailText(r)}
                        </span>,
                      ])}
                    />
                  ) : (
                    <p className="empty">Nothing to show.</p>
                  )}
                </Card>
              </div>
            </>
          );
        }}
      </Loadable>
    </Page>
  );
}
