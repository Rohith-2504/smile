import { api } from "../api";
import { BarList, Columns, DataTable, SegmentedBar, Stat } from "../charts";
import { fmtBytes, fmtDuration, fmtInt, fmtMs, fmtPct, fmtWhen, pretty } from "../format";
import { Card, HealthBadge, Kv, Loadable, Page, Updated, useData, useStepUp } from "../ui";

export function ConsentPage() {
  const s = useData(() => api.privacy(), []);
  return (
    <Page
      title="Consent & privacy"
      intro="Analytics and memory are opt-in. A visitor record exists only for people who said yes, and anyone can delete everything from Settings."
      actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}
    >
      <Loadable state={s}>
        {(d) => (
          <>
            <div className="stats">
              <Stat label="Visitors on record" value={d.visitorsOnRecord} hint="only people who opted in" />
              <Stat label="Analytics consent" value={d.analyticsConsent} />
              <Stat label="Memory consent" value={d.memoryConsent} />
              <Stat label="Deletion requests" value={d.deletions.total} hint={`${fmtInt(d.deletions.completed)} completed · ${fmtInt(d.deletions.pending)} pending`} />
            </div>
            <div className="grid">
              <Card>
                <BarList title="Consent changes (30 days)" rows={d.consentChanges30d} empty="No changes in the last 30 days." />
              </Card>
              <Card title="Stored data">
                <Kv
                  rows={[
                    ["Interaction events", fmtInt(d.storage.events)],
                    ["Oldest event", fmtWhen(d.storage.oldestEvent)],
                    ["Chat statistics rows", fmtInt(d.storage.chatStats)],
                    ["Events kept for", `${d.retention.event_retention_days} days`],
                    ["API request metrics kept for", `${d.retention.request_log_days} days`],
                  ]}
                />
                <a className="btn ghost small" href="#/config">
                  Change retention
                </a>
              </Card>
              <Card title="What is never collected">
                <ul className="plain">
                  <li>Conversation text — replies are streamed and forgotten.</li>
                  <li>Visitor IP addresses in analytics, or device fingerprints.</li>
                  <li>Anything from browsers that send Global Privacy Control or Do Not Track.</li>
                  <li>Memory contents in this dashboard — they belong to the visitor.</li>
                </ul>
              </Card>
            </div>
          </>
        )}
      </Loadable>
    </Page>
  );
}

export function MemoryPage() {
  const s = useData(() => api.privacy(), []);
  const ask = useStepUp();
  return (
    <Page title="Memory" intro="Mini Mave remembers things only for visitors who turned memory on, and only what they approved." actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}>
      <Loadable state={s}>
        {(d) => {
          const days = Number(d.retention.memory_retention_days);
          return (
            <>
              <div className="stats">
                <Stat label="Remembered items" value={d.memory.items} />
                <Stat label="People with memories" value={d.memory.people} />
                <Stat label="Items per person" value={d.memory.avgPerPerson == null ? null : d.memory.avgPerPerson.toFixed(1)} hint="average" />
                <Stat label="Oldest item" value={d.memory.oldestDays == null ? null : `${d.memory.oldestDays} days`} />
              </div>
              <div className="grid">
                <Card title="Contents stay private">
                  <p>{d.memory.note}</p>
                  <p className="muted">Visitors can review, edit and delete their own memories at any time, or delete all their data in one step.</p>
                </Card>
                <Card title="Automatic clean-up">
                  <p>
                    {days > 0 ? (
                      <>
                        Items not updated for <b>{days} days</b> are deleted automatically.
                      </>
                    ) : (
                      <>Items are kept until the visitor deletes them.</>
                    )}
                  </p>
                  <div className="row">
                    {[0, 90, 180, 365].map((v) => (
                      <button
                        key={v}
                        type="button"
                        className="chip"
                        aria-pressed={days === v}
                        onClick={() =>
                          ask(v ? `delete memories older than ${v} days` : "keep memories until visitors delete them", async (st) => {
                            await api.updateConfig({ ...st, settings: { memory_retention_days: v } });
                            s.reload();
                          })
                        }
                      >
                        {v ? `${v} days` : "Keep"}
                      </button>
                    ))}
                  </div>
                </Card>
              </div>
            </>
          );
        }}
      </Loadable>
    </Page>
  );
}

const STATUS_PARTS = [
  { key: "2xx", label: "Success", cls: "good" },
  { key: "3xx", label: "Redirect", cls: "neutral" },
  { key: "4xx", label: "Client error", cls: "warning" },
  { key: "429", label: "Rate limited", cls: "serious" },
  { key: "5xx", label: "Server error", cls: "critical" },
] as const;

export function SystemPage() {
  const s = useData(() => api.system(), []);
  return (
    <Page title="System & API" intro="Health, request volume and latency for the last 24 hours." actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}>
      <Loadable state={s}>
        {(d) => (
          <>
            <div className="stats">
              <div className="stat">
                <span className="stat-label">Status</span>
                <span className="stat-value small">
                  <HealthBadge h={d.health} />
                </span>
                <span className="stat-hint">up {fmtDuration(d.uptimeSeconds)}</span>
              </div>
              <Stat label="Requests (24 h)" value={d.requests24h.total} />
              <Stat label="Typical response" value={fmtMs(d.requests24h.p50ms)} hint={`slowest 5%: over ${fmtMs(d.requests24h.p95ms)}`} />
              <Stat label="Rate-limited" value={d.requests24h.status["429"]} />
              <Stat label="Server errors" value={d.requests24h.status["5xx"]} />
            </div>
            <div className="grid">
              <Card wide>
                <Columns title="Requests per hour (UTC)" series={[{ label: "Requests", cls: "s1" }]} rows={d.requests24h.hourly.map((h) => ({ key: h.hour, values: [h.n] }))} xLabel={(k) => `${k.slice(11, 13)}:00`} every={6} />
              </Card>
              <Card wide>
                <SegmentedBar title="Responses by outcome" parts={STATUS_PARTS.map((p) => ({ label: p.label, n: d.requests24h.status[p.key], cls: p.cls }))} />
              </Card>
              <Card wide title="Busiest endpoints">
                {d.requests24h.routes.length ? (
                  <DataTable
                    head={["Endpoint", "Requests", "Server errors", "Slowest 5%"]}
                    rows={d.requests24h.routes.map((r) => [<code key="r">{r.route}</code>, fmtInt(r.n), fmtInt(r.errors), fmtMs(r.p95ms)])}
                  />
                ) : (
                  <p className="empty">No requests yet.</p>
                )}
              </Card>
              <Card title="Service">
                <Kv
                  rows={[
                    ["Version", d.version],
                    ["Chat engine", d.health.offline ? "Offline replies" : `${pretty(d.health.provider)}${d.model ? ` · ${d.model}` : ""}`],
                    ["Python", d.python],
                    ["Platform", d.platform],
                    ["Database size", fmtBytes(d.db.bytes)],
                  ]}
                />
              </Card>
              <Card title="Table sizes">
                <DataTable head={["Table", "Rows"]} rows={Object.entries(d.db.rows).map(([t, n]) => [<code key="t">{t}</code>, fmtInt(n)])} />
              </Card>
            </div>
          </>
        )}
      </Loadable>
    </Page>
  );
}

export function ErrorsPage() {
  const s = useData(() => api.system(), []);
  return (
    <Page title="Errors" intro="Problems from the last 7 days, grouped by kind. No personal data is attached to error reports." actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}>
      <Loadable state={s}>
        {(d) => {
          const fe = d.errors7d.frontend.reduce((a, r) => a + r.n, 0);
          const ai = d.errors7d.ai.reduce((a, r) => a + r.n, 0);
          const sv = d.errors7d.server.reduce((a, r) => a + r.n, 0);
          return (
            <>
              <div className="stats">
                <Stat label="Website errors" value={fe} />
                <Stat label="AI reply failures" value={ai} />
                <Stat label="Server errors" value={sv} />
                <Stat label="Character load failures" value={d.errors7d.assets} />
              </div>
              <div className="grid">
                <Card>
                  <BarList title="Website (browser) errors" rows={d.errors7d.frontend} empty="No website errors." />
                </Card>
                <Card note={ai ? "Rate limits and timeouts usually clear on their own; authentication errors mean the server's API key needs attention." : undefined}>
                  <BarList title="AI reply failures" rows={d.errors7d.ai} empty="No AI failures." />
                </Card>
                <Card>
                  <BarList title="Server errors by endpoint" rows={d.errors7d.server} label={(x) => x} empty="No server errors." />
                </Card>
                <Card title="Rates">
                  <Kv
                    rows={[
                      ["Server error rate (24 h)", d.requests24h.total ? fmtPct(d.requests24h.status["5xx"] / d.requests24h.total, 2) : "–"],
                      ["Rate-limited (24 h)", fmtInt(d.requests24h.status["429"])],
                    ]}
                  />
                </Card>
              </div>
            </>
          );
        }}
      </Loadable>
    </Page>
  );
}
