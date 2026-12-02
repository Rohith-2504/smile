import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import { DataTable } from "../charts";
import { Card, Loadable, Page, useData, useStepUp } from "../ui";

const FIELDS = [
  { key: "event_retention_days", label: "Keep interaction events and chat statistics for", unit: "days", min: 1, max: 3650 },
  { key: "request_log_days", label: "Keep API request metrics for", unit: "days", min: 1, max: 365 },
  { key: "memory_retention_days", label: "Delete visitor memories not updated for", unit: "days (0 = never)", min: 0, max: 3650 },
] as const;

const ENV_LABELS: Record<string, string> = {
  aiProvider: "Chat engine",
  claudeModel: "Claude model",
  claudeEffort: "Claude effort",
  geminiModel: "Gemini model",
  allowedOrigins: "Website origins",
  adminOrigins: "Dashboard origins",
  trustedProxies: "Trusted proxies",
  cookieSecure: "Secure cookies (HTTPS)",
  chatRatePerMin: "Chat limit per visitor / min",
  apiRatePerMin: "API limit per visitor / min",
  priceInPerMTok: "Input price per M tokens (USD)",
  priceOutPerMTok: "Output price per M tokens (USD)",
};

export function ConfigPage() {
  const s = useData(() => api.config(), []);
  const ask = useStepUp();
  const [form, setForm] = useState<Record<string, string>>({});
  const [breakglass, setBreakglass] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!s.data) return;
    setForm(Object.fromEntries(FIELDS.map((f) => [f.key, s.data!.settings[f.key]])));
    setBreakglass(s.data.settings.breakglass_enabled === "true");
  }, [s.data]);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!s.data) return;
    const changed: Record<string, number | boolean> = {};
    for (const f of FIELDS) if (form[f.key] !== s.data.settings[f.key]) changed[f.key] = Number(form[f.key]);
    if ((s.data.settings.breakglass_enabled === "true") !== breakglass) changed.breakglass_enabled = breakglass;
    if (!Object.keys(changed).length) return setMsg("Nothing changed.");
    ask("save configuration", async (st) => {
      const r = await api.updateConfig({ ...st, settings: changed });
      const purged = Object.entries(r.purged).filter(([, n]) => n > 0);
      setMsg(`Saved.${purged.length ? ` Cleaned up: ${purged.map(([k, n]) => `${n} ${k.replace(/_/g, " ")}`).join(", ")}.` : ""}`);
      s.reload();
    });
  };

  return (
    <Page title="Configuration" intro="Retention and emergency access. Saving asks for your password and a fresh authenticator code, and is recorded in the audit log.">
      {msg && (
        <p className="notice good" role="status">
          {msg}
        </p>
      )}
      <Loadable state={s}>
        {(d) => (
          <div className="grid">
            <Card wide title="Data retention & access">
              <form className="stack" onSubmit={save}>
                {FIELDS.map((f) => (
                  <label key={f.key} className="field-row">
                    <span>{f.label}</span>
                    <span className="with-unit">
                      <input
                        type="number"
                        min={f.min}
                        max={f.max}
                        step={1}
                        required
                        value={form[f.key] ?? ""}
                        onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                      />
                      <span className="muted">{f.unit}</span>
                    </span>
                  </label>
                ))}
                <label className="check">
                  <input type="checkbox" checked={breakglass} onChange={(e) => setBreakglass(e.target.checked)} />
                  <span>
                    Allow emergency unlock from a new address <span className="muted">(needs password + authenticator code + a recovery code; adds that address for 72 hours)</span>
                  </span>
                </label>
                <div className="row">
                  <button type="submit" className="btn primary">
                    Save
                  </button>
                </div>
              </form>
            </Card>
            <Card wide title="Server environment" note="Set on the server (environment variables). Secrets such as API keys are never shown here.">
              <DataTable
                head={["Setting", "Value"]}
                align={["l", "l"]}
                rows={Object.entries(d.environment).map(([k, v]) => [ENV_LABELS[k] ?? k, <code key="v">{Array.isArray(v) ? v.join(", ") || "none" : String(v)}</code>])}
              />
            </Card>
            <Card wide title="If you get locked out">
              <ol className="plain">
                <li>
                  Your internet address changed: on the server run <code>python -m app.admin_cli allow &lt;your-ip&gt;</code>, or use the emergency unlock (see OWNER_ACCESS.md).
                </li>
                <li>
                  Too many wrong attempts: wait, or run <code>python -m app.admin_cli unlock</code>.
                </li>
                <li>Lost your phone: sign in with a recovery code, then make a new set.</li>
                <li>
                  Lost everything: <code>python -m app.admin_cli reset</code> sets a new password, authenticator and recovery codes.
                </li>
              </ol>
            </Card>
          </div>
        )}
      </Loadable>
    </Page>
  );
}
