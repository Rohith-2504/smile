import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, ApiError, type ThoughtInput } from "../api";
import { DataTable } from "../charts";
import { fmtBytes, fmtWhen } from "../format";
import type { Attribution, CatalogItem, Thought } from "../types";
import { Card, Kv, Loadable, Page, StatusIcon, Updated, useData, useStepUp } from "../ui";

const ATTRIBUTION: Record<Attribution, { label: string; help: string }> = {
  verified_quote: { label: "Verified quote", help: "A real person's words, checked against a reliable source." },
  public_domain: { label: "Public domain", help: "From a public-domain work — author and work known." },
  original: { label: "Original", help: "Written for Smile (by you, or Smile's own writing). Never shown as anyone else's." },
  unattributed: { label: "Unattributed", help: "You can't verify who wrote it, so no author is claimed." },
};
const LANGS = [
  ["en", "English"],
  ["hi", "Hindi"],
  ["ur", "Urdu"],
  ["te", "Telugu"],
  ["te-en", "Telugu-English"],
] as const;
const EMPTY: ThoughtInput = {
  category: "life", language: "en", text: "", originalScript: "", transliteration: "", translation: "", author: "", work: "",
  sourceNote: "", attribution: "original", verified: false, moodTags: "", published: false, featured: false,
};

function toInput(t: Thought): ThoughtInput {
  return {
    category: t.category, language: t.language, text: t.text, originalScript: t.originalScript ?? "", transliteration: t.transliteration ?? "",
    translation: t.translation ?? "", author: t.author ?? "", work: t.work ?? "", sourceNote: t.sourceNote, attribution: t.attribution,
    verified: t.verified, moodTags: t.moodTags, published: t.published, featured: t.featured,
  };
}

function credit(f: ThoughtInput): string {
  if (f.attribution === "original") return f.author ? `Original · by ${f.author}` : "Original · written for Smile";
  if (f.attribution === "unattributed") return "Unattributed";
  return f.work ? `${f.author || "Author needed"}, ${f.work}` : f.author || "Author needed";
}

/** Client-side mirror of the server's rules, so problems show before saving (the server still decides). */
function problem(f: ThoughtInput): string | null {
  if (!f.text.trim()) return "Add the text.";
  if ((f.attribution === "verified_quote" || f.attribution === "public_domain") && !f.author.trim()) return "Name the author — or mark it Unattributed if you can't verify who wrote it.";
  if (f.attribution === "unattributed" && f.author.trim()) return "Unattributed entries can't name an author.";
  if (f.published && (f.attribution === "verified_quote" || f.attribution === "public_domain") && !f.verified) return "Tick Verified (after checking the wording against a source) before publishing someone else's words.";
  return null;
}

function Preview({ f }: { f: ThoughtInput }) {
  return (
    <figure className="thought-preview">
      {f.originalScript && <p className="tp-script">{f.originalScript}</p>}
      <blockquote>{f.text || "Your thought appears here."}</blockquote>
      {f.translation && <p className="tp-meaning">Meaning: {f.translation}</p>}
      <figcaption>— {credit(f)}</figcaption>
    </figure>
  );
}

export function ThoughtsPage() {
  const s = useData(() => api.thoughts(), []);
  const [filter, setFilter] = useState<"all" | "published" | "drafts" | "check">("all");
  const [cat, setCat] = useState("all");
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [form, setForm] = useState<ThoughtInput>(EMPTY);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const items = useMemo(() => {
    const all = s.data?.items ?? [];
    return all.filter(
      (t) =>
        (cat === "all" || t.category === cat) &&
        (filter === "all" ||
          (filter === "published" && t.published) ||
          (filter === "drafts" && !t.published) ||
          (filter === "check" && !t.verified && (t.attribution === "verified_quote" || t.attribution === "public_domain"))),
    );
  }, [s.data, filter, cat]);

  const open = (t: Thought | null) => {
    setEditing(t ? t.id : "new");
    setForm(t ? toInput(t) : EMPTY);
    setMsg(null);
    requestAnimationFrame(() => document.getElementById("thought-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const set = <K extends keyof ThoughtInput>(k: K, v: ThoughtInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const issue = problem(form);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (issue) return setMsg({ ok: false, text: issue });
    setBusy(true);
    try {
      if (editing === "new") await api.createThought(form);
      else if (typeof editing === "number") await api.updateThought(editing, form);
      setMsg({ ok: true, text: form.published ? "Saved and live on the website." : "Saved as a draft." });
      setEditing(null);
      s.reload();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't save." });
    } finally {
      setBusy(false);
    }
  };
  const remove = async (t: Thought) => {
    if (!confirm(`Delete this ${t.published ? "published " : ""}thought? This can't be undone.`)) return;
    await api.deleteThought(t.id).catch(() => {});
    setEditing(null);
    s.reload();
  };
  const pinToday = async (t: Thought) => {
    try {
      await api.pinDaily(t.id, new Date().toISOString().slice(0, 10));
      setMsg({ ok: true, text: "Pinned as today's thought." });
      s.reload();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't pin." });
    }
  };

  const catLabel = (id: string) => s.data?.categories.find((c) => c.id === id)?.label ?? id;
  const needCheck = (s.data?.items ?? []).filter((t) => !t.verified && (t.attribution === "verified_quote" || t.attribution === "public_domain")).length;

  return (
    <Page
      title="Thoughts & shayari"
      intro="“Little Things to Remember” on the website. Real authors only for real words; anything unchecked stays a draft."
      actions={
        <>
          <Updated at={s.at} onRefresh={s.reload} loading={s.loading} />
          <button type="button" className="btn primary" onClick={() => open(null)}>
            New thought
          </button>
        </>
      }
    >
      {msg && (
        <p className={msg.ok ? "notice good" : "notice bad"} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </p>
      )}
      <Loadable state={s}>
        {(d) => (
          <div className="grid">
            {editing !== null && (
              <Card wide>
                <form id="thought-editor" className="editor" onSubmit={save}>
                  <div className="editor-form">
                    <h2 className="card-title">{editing === "new" ? "New thought" : "Edit thought"}</h2>
                    <div className="two">
                      <label>
                        Category
                        <select value={form.category} onChange={(e) => set("category", e.target.value)}>
                          {d.categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Language
                        <select value={form.language} onChange={(e) => set("language", e.target.value)}>
                          {LANGS.map(([v, l]) => (
                            <option key={v} value={v}>
                              {l}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label>
                      Text <span className="muted">(as shown — for Urdu/Hindi/Telugu, the readable Roman version)</span>
                      <textarea rows={3} maxLength={600} value={form.text} onChange={(e) => set("text", e.target.value)} required />
                    </label>
                    <label>
                      Original script <span className="muted">(optional — Devanagari, Telugu…)</span>
                      <textarea rows={2} maxLength={600} value={form.originalScript} onChange={(e) => set("originalScript", e.target.value)} />
                    </label>
                    <label>
                      Meaning / translation <span className="muted">(shown as “Meaning”)</span>
                      <textarea rows={2} maxLength={600} value={form.translation} onChange={(e) => set("translation", e.target.value)} />
                    </label>
                    <fieldset className="attrib">
                      <legend>Attribution</legend>
                      {(Object.keys(ATTRIBUTION) as Attribution[]).map((a) => (
                        <label key={a} className="check">
                          <input type="radio" name="attribution" checked={form.attribution === a} onChange={() => set("attribution", a)} />
                          <span>
                            <b>{ATTRIBUTION[a].label}</b> <span className="muted">— {ATTRIBUTION[a].help}</span>
                          </span>
                        </label>
                      ))}
                    </fieldset>
                    {form.attribution !== "unattributed" && (
                      <div className="two">
                        <label>
                          Author {form.attribution === "original" && <span className="muted">(optional)</span>}
                          <input value={form.author} maxLength={80} onChange={(e) => set("author", e.target.value)} />
                        </label>
                        <label>
                          Work / source
                          <input value={form.work} maxLength={160} onChange={(e) => set("work", e.target.value)} placeholder="Stray Birds (1916), no. 6" />
                        </label>
                      </div>
                    )}
                    <label>
                      Where you checked it <span className="muted">(private note)</span>
                      <input value={form.sourceNote} maxLength={300} onChange={(e) => set("sourceNote", e.target.value)} placeholder="Checked: Project Gutenberg #6524" />
                    </label>
                    <label>
                      Moods it suits <span className="muted">(comma-separated: calm, happy, tired, overwhelmed, thoughtful, bored, playful)</span>
                      <input value={form.moodTags} onChange={(e) => set("moodTags", e.target.value.toLowerCase().replace(/[^a-z_,]/g, ""))} />
                    </label>
                    <div className="row">
                      {(form.attribution === "verified_quote" || form.attribution === "public_domain") && (
                        <label className="check">
                          <input type="checkbox" checked={form.verified} onChange={(e) => set("verified", e.target.checked)} /> Verified — I checked the wording against a source
                        </label>
                      )}
                      <label className="check">
                        <input type="checkbox" checked={form.published} onChange={(e) => set("published", e.target.checked)} /> Published
                      </label>
                      <label className="check">
                        <input type="checkbox" checked={form.featured} onChange={(e) => set("featured", e.target.checked)} /> Featured (can be picked as the daily thought)
                      </label>
                    </div>
                    {issue && <p className="notice warn">{issue}</p>}
                    <div className="row">
                      <button type="submit" className="btn primary" disabled={busy}>
                        {busy ? "Saving…" : "Save"}
                      </button>
                      <button type="button" className="btn ghost" onClick={() => setEditing(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                  <div className="editor-preview">
                    <p className="nav-label">Preview on the website</p>
                    <Preview f={form} />
                  </div>
                </form>
              </Card>
            )}
            <Card wide>
              <div className="viz-head">
                <div className="row" role="group" aria-label="Filter">
                  {(
                    [
                      ["all", "All"],
                      ["published", "Published"],
                      ["drafts", "Drafts"],
                      ["check", `Needs checking (${needCheck})`],
                    ] as const
                  ).map(([v, l]) => (
                    <button key={v} type="button" className="chip" aria-pressed={filter === v} onClick={() => setFilter(v)}>
                      {l}
                    </button>
                  ))}
                </div>
                <label className="inline-select">
                  <span className="muted">Category</span>
                  <select value={cat} onChange={(e) => setCat(e.target.value)}>
                    <option value="all">All</option>
                    {d.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {items.length ? (
                <ul className="thought-list">
                  {items.map((t) => (
                    <li key={t.id} className={t.published ? "" : "draft"}>
                      <div className="tl-main">
                        <p className="tl-text">{t.text}</p>
                        <p className="tl-meta">
                          {catLabel(t.category)} · {t.credit}
                          {t.dailyDate && <span className="tag">daily {t.dailyDate}</span>}
                          {t.featured && <span className="tag">featured</span>}
                        </p>
                      </div>
                      <div className="tl-status">
                        {t.published ? (
                          <span className="result good">
                            <StatusIcon kind="good" /> Live
                          </span>
                        ) : (
                          <span className="result">Draft</span>
                        )}
                        {(t.attribution === "verified_quote" || t.attribution === "public_domain") &&
                          (t.verified ? (
                            <span className="muted small">verified</span>
                          ) : (
                            <span className="result warning">
                              <StatusIcon kind="warning" /> check wording
                            </span>
                          ))}
                      </div>
                      <div className="row tl-actions">
                        <button type="button" className="btn ghost small" onClick={() => open(t)}>
                          Edit
                        </button>
                        {t.published && (
                          <button type="button" className="btn ghost small" onClick={() => pinToday(t)}>
                            Today's thought
                          </button>
                        )}
                        <button type="button" className="btn ghost small" onClick={() => remove(t)}>
                          Delete
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty">Nothing here.</p>
              )}
            </Card>
            <LibraryInventoryCard />
          </div>
        )}
      </Loadable>
    </Page>
  );
}

function LibraryInventoryCard() {
  const lib = useData(async () => {
    const r = await fetch("/api/library/summary", { credentials: "same-origin" });
    if (!r.ok) throw new Error("Could not load content library summary.");
    return (await r.json()) as { id: string; label: string; description: string; count: number }[];
  }, []);
  return (
    <Card wide title="Expanded Content Library (18 Collections)">
      <Loadable state={lib}>
        {(rows) => (
          <DataTable
            head={["Collection", "Description", "Entries"]}
            align={["l", "l", "r"]}
            rows={rows.map((r) => [r.label, r.description, r.count.toLocaleString()])}
          />
        )}
      </Loadable>
    </Card>
  );
}

const STATUS_LABEL = { ready: "Ready", simple: "Simple model", planned: "Not made yet" } as const;

export function SitePage() {
  const s = useData(() => api.site(), []);
  const h = useData(() => api.health(), []);
  const [greeting, setGreeting] = useState("");
  const [intro, setIntro] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (s.data) {
      setGreeting(s.data.site.greeting);
      setIntro(s.data.site.intro);
    }
  }, [s.data]);

  const update = async (b: Parameters<typeof api.updateSite>[0], text: string) => {
    try {
      await api.updateSite(b);
      setMsg(text);
      s.reload();
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : "Couldn't save.");
    }
  };
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const itemRows = (items: CatalogItem[], hidden: string[]) =>
    items.map((i) => [
      i.label,
      <span key="s" className={`result ${i.status === "planned" ? "" : "good"}`}>
        {i.status !== "planned" && <StatusIcon kind="good" />} {STATUS_LABEL[i.status]}
      </span>,
      i.status === "planned" ? (
        <span key="e" className="muted small">
          —
        </span>
      ) : (
        <label key="e" className="check">
          <input
            type="checkbox"
            checked={!hidden.includes(i.id)}
            onChange={() => update({ disabledItems: toggle(hidden, i.id) }, `${i.label} ${hidden.includes(i.id) ? "shown" : "hidden"} on the website.`)}
          />{" "}
          Visible
        </label>
      ),
    ]);

  return (
    <Page title="Site & character" intro="What visitors see: the greeting, which features are on, and which outfits, props and animations Maverick offers.">
      {msg && (
        <p className="notice good" role="status">
          {msg}
        </p>
      )}
      <Loadable state={s}>
        {(d) => (
          <div className="grid">
            <Card wide title="Home page words">
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  update({ greeting, intro }, "Home page updated.");
                }}
              >
                <label>
                  Greeting
                  <input value={greeting} maxLength={80} onChange={(e) => setGreeting(e.target.value)} required />
                </label>
                <label>
                  Introduction
                  <textarea rows={2} maxLength={240} value={intro} onChange={(e) => setIntro(e.target.value)} required />
                </label>
                <div className="row">
                  <button type="submit" className="btn primary">
                    Save
                  </button>
                </div>
              </form>
            </Card>
            <Card wide title="Features">
              <div className="row">
                {d.features.map((f) => (
                  <label key={f} className="check chip-check">
                    <input
                      type="checkbox"
                      checked={!d.site.disabledFeatures.includes(f)}
                      onChange={() => update({ disabledFeatures: toggle(d.site.disabledFeatures, f) }, `Feature “${f}” ${d.site.disabledFeatures.includes(f) ? "switched on" : "switched off"}.`)}
                    />{" "}
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </label>
                ))}
              </div>
            </Card>
            <Card title="Outfits" note="Only implemented outfits can be shown. The rest are listed honestly as not made yet.">
              <DataTable head={["Outfit", "Status", ""]} align={["l", "l", "r"]} rows={itemRows(d.character.outfits, d.site.disabledItems)} />
            </Card>
            <Card title="Accessories & props">
              <DataTable
                head={["Item", "Status", ""]}
                align={["l", "l", "r"]}
                rows={itemRows([...d.character.accessories, ...d.character.props], d.site.disabledItems)}
              />
              <p className="card-note">
                <b>Motorcycle:</b> {d.character.bike.note}
              </p>
            </Card>
            <Card wide title="Animations" note="Hidden animations don't appear in the website's controls. The resting idle can't be hidden.">
              <div className="clip-grid">
                {d.clips.map((c) => (
                  <label key={c.id} className="check">
                    <input
                      type="checkbox"
                      disabled={c.id === "idle_breath"}
                      checked={!d.site.disabledClips.includes(c.id)}
                      onChange={() => update({ disabledClips: toggle(d.site.disabledClips, c.id) }, `“${c.label}” ${d.site.disabledClips.includes(c.id) ? "shown" : "hidden"}.`)}
                    />{" "}
                    {c.label} <span className="muted small">{c.group}</span>
                  </label>
                ))}
              </div>
            </Card>
            <Card wide title="Services & assets">
              <Loadable state={h}>
                {(hh) => (
                  <>
                    <Kv
                      rows={[
                        ["Backend", `${hh.backend.status} · v${hh.backend.version}`],
                        ["Database", hh.database.status],
                        ["AI replies", `${hh.ai.status} — ${hh.ai.detail} (${hh.ai.replies24h} in 24 h, ${hh.ai.failed24h} failed)`],
                        ["Website", `${hh.frontend.status} — ${hh.frontend.errors24h} errors, ${hh.frontend.characterLoads24h} character loads (${hh.frontend.failedLoads24h} failed) in 24 h`],
                        ["Thoughts", `${hh.thoughts.published} published, ${hh.thoughts.drafts} drafts, ${hh.thoughts.unverifiedQuotes} need checking`],
                        ["Extra dance files", hh.mocapFiles.length ? hh.mocapFiles.join(", ") : "none yet"],
                      ]}
                    />
                    <DataTable
                      head={["Asset", "Status", "Size", "Updated"]}
                      align={["l", "l", "r", "l"]}
                      rows={Object.entries(hh.assets).map(([name, a]) => [
                        name,
                        <span key="s" className={`result ${a.ok ? "good" : "critical"}`}>
                          <StatusIcon kind={a.ok ? "good" : "critical"} /> {a.ok ? "Found" : "Missing"}
                        </span>,
                        a.ok ? fmtBytes(a.bytes) : "–",
                        fmtWhen(a.modified),
                      ])}
                    />
                  </>
                )}
              </Loadable>
            </Card>
          </div>
        )}
      </Loadable>
    </Page>
  );
}

export function DataPage() {
  const ask = useStepUp();
  const [ref, setRef] = useState("");
  const [days, setDays] = useState(30);
  const [before, setBefore] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <Page title="Data management" intro="Export aggregate analytics, delete a visitor's data when they ask, and clear test data. Every action is audited.">
      {msg && (
        <p className={msg.ok ? "notice good" : "notice bad"} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </p>
      )}
      <div className="grid">
        <Card title="Export analytics" note="Daily counts per event (CSV). No session ids, visitor ids or devices — nothing that points to a person.">
          <div className="row">
            <label className="inline-select">
              <span className="muted">Period</span>
              <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {[7, 30, 90, 365].map((d) => (
                  <option key={d} value={d}>
                    Last {d} days
                  </option>
                ))}
              </select>
            </label>
            <a className="btn" href={`/api/me/export/analytics.csv?days=${days}`} download>
              Download CSV
            </a>
          </div>
        </Card>
        <Card title="Delete a visitor's data" note="Visitors find their reference code in Settings → Privacy. They can also delete everything themselves, any time.">
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const r = ref.trim().toUpperCase();
              ask(`delete all data for ${r}`, async (st) => {
                await api.deleteVisitor({ ...st, reference: r });
                setRef("");
                setMsg({ ok: true, text: `Deleted everything linked to ${r}.` });
              });
            }}
          >
            <label>
              Reference code
              <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="ABCDE-12345" pattern="[A-Za-z0-9]{5}-?[A-Za-z0-9]{5}" required spellCheck={false} />
            </label>
            <div className="row">
              <button type="submit" className="btn">
                Delete their data
              </button>
            </div>
          </form>
        </Card>
        <Card wide title="Clear analytics (test data)" note="Removes interaction events, chat statistics and request metrics. Consent records, memories and the audit log are not touched.">
          <div className="row">
            <label className="inline-select">
              <span className="muted">Everything before</span>
              <input type="date" value={before} onChange={(e) => setBefore(e.target.value)} />
            </label>
            <button
              type="button"
              className="btn"
              disabled={!before}
              onClick={() =>
                ask(`clear analytics before ${before}`, async (st) => {
                  const r = await api.clearAnalytics({ ...st, scope: "before", before });
                  setMsg({ ok: true, text: `Cleared ${Object.values(r.deleted).reduce((a, b) => a + b, 0)} rows.` });
                })
              }
            >
              Clear before date
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                ask("clear ALL analytics", async (st) => {
                  const r = await api.clearAnalytics({ ...st, scope: "all" });
                  setMsg({ ok: true, text: `Cleared ${Object.values(r.deleted).reduce((a, b) => a + b, 0)} rows.` });
                })
              }
            >
              Clear everything
            </button>
          </div>
        </Card>
      </div>
    </Page>
  );
}
