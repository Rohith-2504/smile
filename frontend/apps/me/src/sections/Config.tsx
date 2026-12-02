import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import { DataTable } from "../charts";
import { Card, Loadable, Page, useData, useStepUp } from "../ui";

const RETENTION_FIELDS = [
  { key: "event_retention_days", label: "Keep interaction events and chat statistics for", unit: "days", min: 1, max: 3650 },
  { key: "request_log_days", label: "Keep API request metrics for", unit: "days", min: 1, max: 365 },
  { key: "memory_retention_days", label: "Delete visitor memories not updated for", unit: "days (0 = never)", min: 0, max: 3650 },
] as const;

const CALIBRATION_SLIDERS = [
  { key: "persona_playfulness", label: "Playfulness", hint: "How often Mini Mave leads with playful energy" },
  { key: "persona_humor", label: "Humor & teasing", hint: "Light teasing, jokes, and witty comebacks" },
  { key: "persona_telugish_mix", label: "Telugu-English mixing", hint: "How naturally he mixes Telugu expressions into English" },
  { key: "persona_emotional_sensitivity", label: "Emotional sensitivity", hint: "How gently he responds when someone feels low" },
] as const;

const ENV_LABELS: Record<string, string> = {
  aiProvider: "Chat engine",
  claudeModel: "Claude model",
  claudeEffort: "Claude effort",
  geminiModel: "Gemini model",
  geminiTemperature: "Gemini temperature",
  geminiMaxOutputTokens: "Gemini max output tokens",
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
  const [cal, setCal] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!s.data) return;
    setForm(Object.fromEntries(RETENTION_FIELDS.map((f) => [f.key, s.data!.settings[f.key]])));
    setCal({
      persona_playfulness: s.data.settings.persona_playfulness ?? "7",
      persona_humor: s.data.settings.persona_humor ?? "7",
      persona_telugish_mix: s.data.settings.persona_telugish_mix ?? "6",
      persona_emotional_sensitivity: s.data.settings.persona_emotional_sensitivity ?? "8",
      persona_response_length: s.data.settings.persona_response_length ?? "balanced",
    });
  }, [s.data]);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!s.data) return;
    const changed: Record<string, number | string | boolean> = {};
    for (const f of RETENTION_FIELDS) if (form[f.key] !== s.data.settings[f.key]) changed[f.key] = Number(form[f.key]);
    for (const sl of CALIBRATION_SLIDERS) if (cal[sl.key] !== s.data.settings[sl.key]) changed[sl.key] = Number(cal[sl.key]);
    if (cal.persona_response_length !== (s.data.settings.persona_response_length ?? "balanced")) {
      changed.persona_response_length = cal.persona_response_length;
    }
    if (!Object.keys(changed).length) return setMsg("Nothing changed.");
    ask("save configuration", async (st) => {
      const r = await api.updateConfig({ ...st, settings: changed });
      const purged = Object.entries(r.purged).filter(([, n]) => n > 0);
      setMsg(`Saved.${purged.length ? ` Cleaned up: ${purged.map(([k, n]) => `${n} ${k.replace(/_/g, " ")}`).join(", ")}.` : ""}`);
      s.reload();
    });
  };

  return (
    <Page title="Configuration" intro="Mini Mave personality calibration, retention, and server settings. Saving asks for your password.">
      {msg && (
        <p className="notice good" role="status">
          {msg}
        </p>
      )}
      <Loadable state={s}>
        {(d) => (
          <div className="grid">
            <Card wide title="Mini Mave personality calibration" note="Tune how Mini Mave sounds without rewriting the system prompt.">
              <form className="stack" onSubmit={save}>
                {CALIBRATION_SLIDERS.map((sl) => (
                  <label key={sl.key} className="field-row">
                    <span>
                      <strong>{sl.label}</strong>
                      <span className="muted" style={{ display: "block", fontSize: "0.85em" }}>
                        {sl.hint}
                      </span>
                    </span>
                    <span className="with-unit">
                      <input
                        type="range"
                        min={1}
                        max={10}
                        step={1}
                        value={cal[sl.key] ?? "7"}
                        onChange={(e) => setCal({ ...cal, [sl.key]: e.target.value })}
                      />
                      <span className="muted">{cal[sl.key] ?? "7"}/10</span>
                    </span>
                  </label>
                ))}
                <label className="field-row">
                  <span>
                    <strong>Response length</strong>
                    <span className="muted" style={{ display: "block", fontSize: "0.85em" }}>
                      Default length for casual and emotional replies
                    </span>
                  </span>
                  <select
                    value={cal.persona_response_length ?? "balanced"}
                    onChange={(e) => setCal({ ...cal, persona_response_length: e.target.value })}
                  >
                    <option value="short">Short (1–2 punchy lines)</option>
                    <option value="balanced">Balanced (adapts to topic)</option>
                    <option value="thoughtful">Thoughtful (slightly warmer &amp; fuller)</option>
                  </select>
                </label>
                <div className="row">
                  <button type="submit" className="btn primary">
                    Save calibration &amp; settings
                  </button>
                </div>
              </form>
            </Card>

            <Card wide title="Data retention">
              <form className="stack" onSubmit={save}>
                {RETENTION_FIELDS.map((f) => (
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
                  Too many wrong attempts: wait, or run <code>python -m app.admin_cli unlock</code>.
                </li>
                <li>
                  Lost your password: <code>python -m app.admin_cli reset</code> sets a new password.
                </li>
              </ol>
            </Card>
          </div>
        )}
      </Loadable>
    </Page>
  );
}
