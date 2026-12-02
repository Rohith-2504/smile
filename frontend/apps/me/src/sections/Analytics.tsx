import { api } from "../api";
import { BarList, Columns, Funnel, Stat, TimeSeries } from "../charts";
import { fmtDay, fmtDuration, fmtInt, fmtMs, fmtPct, fmtUsd, pretty } from "../format";
import { Card, HealthBadge, Kv, Loadable, Page, Updated, useData } from "../ui";

const go = (id: string) => () => (location.hash = `#/${id}`);

export function OverviewPage({ days }: { days: number }) {
  const s = useData(() => api.overview(days), [days]);
  return (
    <Page title="Overview" intro={`The last ${days} days at a glance.`} actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}>
      <Loadable state={s}>
        {(d) => (
          <>
            <div className="stats">
              <Stat label="Sessions" value={d.kpis.sessions.value} prev={d.kpis.sessions.prev} />
              <Stat label="Messages sent" value={d.kpis.messages.value} prev={d.kpis.messages.prev} />
              <Stat label="Mini Mave replies" value={d.kpis.aiReplies.value} prev={d.kpis.aiReplies.prev} />
              <Stat label="Songs played" value={d.kpis.songs.value} prev={d.kpis.songs.prev} />
              <Stat label="Errors" value={d.kpis.errors.value} hint="frontend, server and AI" />
              <Stat label="Visitors who opted in" value={d.kpis.consentedVisitors.value} hint="analytics or memory" />
            </div>
            <div className="grid">
              <Card wide>
                <TimeSeries data={d.daily.sessions} label="Sessions per day" valueLabel="sessions" />
              </Card>
              <Card>
                <TimeSeries data={d.daily.messages} label="Messages per day" valueLabel="messages" height={150} />
              </Card>
              <Card title="System">
                <p className="health-line">
                  <HealthBadge h={d.health} />
                </p>
                <Kv
                  rows={[
                    ["Chat engine", d.health.offline ? "Offline replies (free, local)" : pretty(d.health.provider)],
                    ["Database", d.health.db ? "OK" : "Error"],
                    ["AI failures (24 h)", fmtInt(d.health.aiFailures24h)],
                    ["Server errors (24 h)", fmtInt(d.health.serverErrors24h)],
                  ]}
                />
                <button type="button" className="btn ghost small" onClick={go("system")}>
                  System details
                </button>
              </Card>
              <Card wide>
                <BarList title="Most used features" rows={d.topFeatures} />
              </Card>
            </div>
          </>
        )}
      </Loadable>
    </Page>
  );
}

export function VisitorsPage({ days }: { days: number }) {
  const s = useData(() => api.visitors(days), [days]);
  return (
    <Page
      title="Visitors & sessions"
      intro="A session is one visit in one browser tab. Visitors are only counted across visits if they opted into analytics."
      actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}
    >
      <Loadable state={s}>
        {(d) => (
          <>
            <div className="stats">
              <Stat label="Sessions" value={d.sessions} />
              <Stat label="Typical visit" value={fmtDuration(d.session.medianSeconds)} hint={`longest 10%: over ${fmtDuration(d.session.p90Seconds)}`} />
              <Stat label="Actions per visit" value={d.session.avgEvents == null ? null : d.session.avgEvents.toFixed(1)} hint="average" />
              <Stat label="Single-action visits" value={fmtPct(d.session.bounceRate)} hint="left after one action" />
              <Stat label="Opted-in visitors" value={d.consentedVisitors} hint={`${fmtInt(d.returningVisitors)} came back on another day`} />
            </div>
            <div className="grid">
              <Card wide>
                <TimeSeries data={d.dailySessions} label="Sessions per day" valueLabel="sessions" />
              </Card>
              <Card>
                <Funnel title="From welcome to conversation" steps={d.funnel} />
              </Card>
              <Card>
                <BarList title="Sections viewed" rows={d.sections} />
              </Card>
              <Card>
                <BarList title="Devices" rows={d.devices} empty="No sessions yet." />
              </Card>
              <Card>
                <BarList title="Browsers" rows={d.browsers} empty="No sessions yet." />
              </Card>
            </div>
          </>
        )}
      </Loadable>
    </Page>
  );
}

export function FeaturesPage({ days }: { days: number }) {
  const s = useData(() => api.features(days), [days]);
  return (
    <Page title="Features" intro="What people do on Smile. Only event names and a few allow-listed values are recorded." actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}>
      <Loadable state={s}>
        {(d) => (
          <>
            <div className="stats">
              <Stat label="Quizzes finished" value={d.quiz.completed} hint={`${fmtInt(d.quiz.started)} started`} />
              <Stat label="Silly prompts shown" value={d.promptsShown} />
              <Stat label="Voice input used" value={d.voiceInput} />
              <Stat label="Challenges done" value={d.challenges.reduce((a, r) => a + r.n, 0)} />
            </div>
            <div className="grid">
              <Card wide>
                <BarList title="All interactions" rows={d.events} limit={14} />
              </Card>
              <Card>
                <BarList title="Activities picked" rows={d.activities} />
              </Card>
              <Card>
                <BarList title="Moods picked" rows={d.moods} />
              </Card>
              <Card>
                <BarList title="Quiz results" rows={d.quizResults} />
              </Card>
              <Card>
                <BarList title="Surprises" rows={d.surprises} />
              </Card>
              <Card>
                <BarList title="Challenges" rows={d.challenges} />
              </Card>
              <Card>
                <BarList title="Break reminders (minutes)" rows={d.reminders} label={(m) => `${m} min`} />
              </Card>
            </div>
          </>
        )}
      </Loadable>
    </Page>
  );
}

export function CharacterPage({ days }: { days: number }) {
  const s = useData(() => api.character(days), [days]);
  return (
    <Page title="Character & animation" intro="How Mini Mave is used and how quickly he loads." actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}>
      <Loadable state={s}>
        {(d) => (
          <>
            <div className="stats">
              <Stat label="Character loads" value={d.assetLoad.count} />
              <Stat label="Typical load time" value={fmtMs(d.assetLoad.p50ms)} hint={`slowest 5%: over ${fmtMs(d.assetLoad.p95ms)}`} />
              <Stat label="Failed loads" value={d.assetLoad.failed} hint={d.assetLoad.count ? fmtPct(d.assetLoad.failed / d.assetLoad.count, 1) + " of loads" : undefined} />
              <Stat label="3D render errors" value={d.renderErrors.reduce((a, r) => a + r.n, 0)} />
            </div>
            <div className="grid">
              <Card wide>
                <BarList title="Animations played" rows={d.animations} limit={12} />
              </Card>
              <Card>
                <BarList title="Expressions" rows={d.expressions} />
              </Card>
              <Card>
                <BarList title="Render errors by area" rows={d.renderErrors} empty="No render errors." />
              </Card>
            </div>
          </>
        )}
      </Loadable>
    </Page>
  );
}

export function WardrobePage({ days }: { days: number }) {
  const s = useData(() => api.character(days), [days]);
  return (
    <Page title="Wardrobe" intro="Outfits and accessories visitors choose for Mini Mave." actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}>
      <Loadable state={s}>
        {(d) => (
          <>
            <div className="stats">
              <Stat label="Wardrobe opened" value={d.wardrobeOpened} />
              <Stat label="Outfit changes" value={d.outfits.reduce((a, r) => a + r.n, 0)} />
              <Stat label="Accessories switched on" value={d.accessories.reduce((a, r) => a + r.n, 0)} />
            </div>
            <div className="grid">
              <Card>
                <BarList title="Outfits" rows={d.outfits} />
              </Card>
              <Card>
                <BarList title="Accessories switched on" rows={d.accessories} />
              </Card>
            </div>
          </>
        )}
      </Loadable>
    </Page>
  );
}

export function AudioPage({ days }: { days: number }) {
  const s = useData(() => api.character(days), [days]);
  return (
    <Page title="Audio & music" intro="Songs and sound settings. Sound is off until a visitor turns it on." actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}>
      <Loadable state={s}>
        {(d) => {
          const played = d.songs.reduce((a, r) => a + r.n, 0);
          const muted = d.muted.find((m) => m.label === "1" || m.label === "true")?.n ?? 0;
          const unmuted = d.muted.find((m) => m.label === "0" || m.label === "false")?.n ?? 0;
          return (
            <>
              <div className="stats">
                <Stat label="Songs played" value={played} />
                <Stat label="Stopped early" value={d.songsStopped} hint={played ? fmtPct(Math.min(1, d.songsStopped / played)) + " of plays" : undefined} />
                <Stat label="Sound turned on" value={unmuted} />
                <Stat label="Sound turned off" value={muted} />
              </div>
              <div className="grid">
                <Card wide>
                  <BarList title="Songs" rows={d.songs} />
                </Card>
              </div>
            </>
          );
        }}
      </Loadable>
    </Page>
  );
}

export function ConversationsPage({ days }: { days: number }) {
  const s = useData(() => api.conversations(days), [days]);
  return (
    <Page
      title="Conversations & AI"
      intro="Counts, timings and cost only. Conversations are never stored, so there is nothing to read here — by design."
      actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}
    >
      <Loadable state={s}>
        {(d) => (
          <>
            <div className="stats">
              <Stat label="Replies" value={d.replies} hint={`${fmtInt(d.ok)} answered`} />
              <Stat label="Failure rate" value={fmtPct(d.failureRate, 1)} />
              <Stat label="Typical reply time" value={fmtMs(d.latency.p50ms)} hint={`slowest 5%: over ${fmtMs(d.latency.p95ms)}`} />
              <Stat label="Tokens" value={d.tokens.input + d.tokens.output} hint={`${fmtInt(d.tokens.input)} in · ${fmtInt(d.tokens.output)} out`} />
              <Stat label="Estimated cost" value={fmtUsd(d.cost.usd)} hint={`at $${d.cost.inPerMTok}/$${d.cost.outPerMTok} per M tokens`} />
            </div>
            <div className="grid">
              <Card wide>
                <Columns
                  title="Replies per day"
                  series={[
                    { label: "Answered", cls: "s1" },
                    { label: "Failed", cls: "critical" },
                  ]}
                  rows={d.dailyOk.map((r, i) => ({ key: r.day, values: [r.n, d.dailyFailed[i]?.n ?? 0] }))}
                  xLabel={fmtDay}
                />
              </Card>
              <Card>
                <BarList
                  title="Chat actions"
                  rows={[
                    { label: "Chat opened", n: d.actions.opened },
                    { label: "Message sent", n: d.actions.sent },
                    { label: "Reply stopped", n: d.actions.stopped },
                    { label: "Retried", n: d.actions.retried },
                    { label: "Cleared", n: d.actions.cleared },
                  ].filter((r) => r.n > 0)}
                />
              </Card>
              <Card>
                <BarList title="Failures by kind" rows={d.errors} empty="No failed replies." />
              </Card>
              <Card note="Support messages with helplines are shown before any AI reply when one of these is detected.">
                <BarList title="Safety support shown" rows={d.safety} empty="None in this period." />
              </Card>
              <Card>
                <BarList title="Chat engine" rows={d.providers} label={(p) => (p === "offline" ? "Offline replies" : pretty(p))} />
              </Card>
            </div>
          </>
        )}
      </Loadable>
    </Page>
  );
}
