import { useState, type FormEvent } from "react";
import { api } from "../api";
import { DataTable, Stat } from "../charts";
import { fmtWhen } from "../format";
import { Card, Loadable, Page, Updated, useData } from "../ui";

const PLAN_STATUSES = ["proposed", "accepted", "rescheduled", "discussed", "completed", "declined"] as const;

export function PlansPage() {
  const s = useData(() => api.plans(), []);
  const invs = useData(() => api.invitations(), []);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [invTitle, setInvTitle] = useState("");
  const [invMsg, setInvMsg] = useState("");
  const [invDesc, setInvDesc] = useState("");
  const [invDest, setInvDest] = useState("/surprises");
  const [invDate, setInvDate] = useState("");

  const update = async (id: number, status: string, fallbackNote: string) => {
    const ownerNote = notes[id] ?? fallbackNote;
    await api.updatePlan(id, { status, ownerNote });
    setMsg(`Plan #${id} marked as ${status}.`);
    s.reload();
  };

  const createInv = async (e: FormEvent) => {
    e.preventDefault();
    if (!invTitle.trim()) return;
    await api.createInvitation({
      title: invTitle.trim(),
      message: invMsg.trim(),
      description: invDesc.trim(),
      destination: invDest,
      scheduledDate: invDate.trim(),
      scheduledTime: "",
      activityType: "surprise",
      active: true,
    });
    setInvTitle("");
    setInvMsg("");
    setInvDesc("");
    setInvDate("");
    setMsg("Created surprise invitation.");
    invs.reload();
  };

  return (
    <Page
      title="Plans"
      intro="Plans visitors explicitly chose to share via 'Notify Mave about this plan'."
      actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}
    >
      {msg && (
        <p className="notice good" role="status">
          {msg}
        </p>
      )}
      <Loadable state={s}>
        {(items) => (
          <div className="grid">
            <Card wide title="Received plans">
              {items.length === 0 ? (
                <p className="muted">No plans shared yet.</p>
              ) : (
                <div className="stack">
                  {items.map((p) => (
                    <div key={p.id} style={{ border: "1px solid var(--border, #e2e2e2)", borderRadius: 10, padding: 12 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <strong>{p.title}</strong>
                        <span className="tag">{p.status}</span>
                      </div>
                      <p className="muted" style={{ margin: "4px 0" }}>
                        {p.activity}
                        {p.proposedDate ? ` · ${p.proposedDate}` : ""}
                        {p.proposedTime ? ` · ${p.proposedTime}` : ""}
                        {p.location ? ` · ${p.location}` : ""}
                      </p>
                      {p.notes && <p style={{ margin: "4px 0" }}>Notes: {p.notes}</p>}
                      {p.visitorMessage && <p style={{ margin: "4px 0" }}>Message: “{p.visitorMessage}”</p>}
                      <p className="muted" style={{ fontSize: "0.82em" }}>
                        Submitted {fmtWhen(p.createdAt)}
                      </p>
                      <div className="row" style={{ marginTop: 8, flexWrap: "wrap", gap: 6 }}>
                        <input
                          placeholder="Optional note to visitor…"
                          value={notes[p.id] ?? p.ownerNote}
                          onChange={(e) => setNotes({ ...notes, [p.id]: e.target.value })}
                          style={{ flex: "1 1 200px" }}
                        />
                        {PLAN_STATUSES.map((st) => (
                          <button
                            key={st}
                            type="button"
                            className={st === "accepted" ? "btn primary small" : "btn ghost small"}
                            onClick={() => update(p.id, st, p.ownerNote)}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <Card wide title="Owner surprise invitations" note="Optional activity invitations shown gently on the Home page.">
              <form className="stack" onSubmit={createInv} style={{ marginBottom: 14 }}>
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <input style={{ flex: "1 1 180px" }} value={invTitle} onChange={(e) => setInvTitle(e.target.value)} placeholder="Title (e.g. A tiny surprise)" required />
                  <input style={{ flex: "1 1 140px" }} value={invDate} onChange={(e) => setInvDate(e.target.value)} placeholder="Date (optional)" />
                  <select value={invDest} onChange={(e) => setInvDest(e.target.value)}>
                    <option value="/surprises">Destination: /surprises</option>
                    <option value="/play">Destination: /play</option>
                    <option value="/music">Destination: /music</option>
                    <option value="/thoughts">Destination: /thoughts</option>
                    <option value="/world">Destination: /world</option>
                  </select>
                </div>
                <input value={invMsg} onChange={(e) => setInvMsg(e.target.value)} placeholder="Message (e.g. Oiii madammm! Mave has planned something for you 👀)" />
                <input value={invDesc} onChange={(e) => setInvDesc(e.target.value)} placeholder="Short description (optional)" />
                <div>
                  <button type="submit" className="btn primary small">Publish invitation</button>
                </div>
              </form>
              <Loadable state={invs}>
                {(list) =>
                  list.length === 0 ? (
                    <p className="muted">No invitations created yet.</p>
                  ) : (
                    <div className="stack">
                      {list.map((inv) => (
                        <div key={inv.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "8px 10px", border: "1px solid var(--border, #e2e2e2)", borderRadius: 8 }}>
                          <div>
                            <strong>{inv.title}</strong>{" "}
                            <span className="tag">{inv.active ? "active" : "paused"}</span>
                            <div className="muted" style={{ fontSize: "0.85em" }}>
                              {inv.destination} · Accepted: {inv.responses.accepted ?? 0} · Declined: {inv.responses.declined ?? 0}
                            </div>
                          </div>
                          <div className="row tight" style={{ gap: 6 }}>
                            <button type="button" className="btn ghost small" onClick={async () => { await api.toggleInvitation(inv.id); invs.reload(); }}>
                              {inv.active ? "Pause" : "Activate"}
                            </button>
                            <button type="button" className="btn ghost small" onClick={async () => { await api.deleteInvitation(inv.id); invs.reload(); }}>
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                }
              </Loadable>
            </Card>
          </div>
        )}
      </Loadable>
    </Page>
  );
}

export function KnowledgePage() {
  const s = useData(() => api.knowledge(), []);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("general");
  const [tags, setTags] = useState("");
  const [content, setContent] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    await api.addKnowledge({ title: title.trim(), category, tags: tags.trim(), content: content.trim() });
    setTitle("");
    setTags("");
    setContent("");
    setMsg("Added document and re-indexed RAG knowledge base.");
    s.reload();
  };

  const reindex = async () => {
    const r = await api.reindexKnowledge();
    setMsg(`Re-indexed ${r.indexedChunks} knowledge chunks.`);
    s.reload();
  };

  const remove = async (id: number) => {
    await api.deleteKnowledge(id);
    setMsg("Document removed and RAG index updated.");
    s.reload();
  };

  return (
    <Page
      title="Knowledge Base (RAG)"
      intro="Structured knowledge retrieved by Mini Mave during conversations. Separate from his personality prompt."
      actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}
    >
      {msg && (
        <p className="notice good" role="status">
          {msg}
        </p>
      )}
      <Loadable state={s}>
        {(d) => (
          <>
            <div className="stats">
              <Stat label="Indexed chunks" value={d.status.indexedChunks} />
              {Object.entries(d.status.categories).map(([cat, count]) => (
                <Stat key={cat} label={`Category: ${cat}`} value={count} />
              ))}
            </div>
            <div className="grid">
              <Card wide title="Add knowledge document">
                <form className="stack" onSubmit={add}>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <label style={{ flex: "2 1 220px" }}>
                      Title
                      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Mave's favorite chai spots" required />
                    </label>
                    <label style={{ flex: "1 1 140px" }}>
                      Category
                      <select value={category} onChange={(e) => setCategory(e.target.value)}>
                        <option value="personality">personality</option>
                        <option value="style">style</option>
                        <option value="identity">identity</option>
                        <option value="activities">activities</option>
                        <option value="website">website</option>
                        <option value="general">general</option>
                      </select>
                    </label>
                    <label style={{ flex: "1 1 160px" }}>
                      Tags (comma-separated)
                      <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="chai, snacks, hyderabad" />
                    </label>
                  </div>
                  <label>
                    Content (use ## headings to split into chunks)
                    <textarea rows={5} value={content} onChange={(e) => setContent(e.target.value)} required placeholder="Write facts, stories, or guidelines..." />
                  </label>
                  <div className="row" style={{ gap: 8 }}>
                    <button type="submit" className="btn primary">
                      Add &amp; index
                    </button>
                    <button type="button" className="btn ghost" onClick={reindex}>
                      Re-index all
                    </button>
                  </div>
                </form>
              </Card>
              <Card wide title="Custom knowledge documents" note="Built-in markdown docs in backend/app/content/knowledge/ are always indexed too.">
                {d.docs.length === 0 ? (
                  <p className="muted">No custom documents added yet.</p>
                ) : (
                  <DataTable
                    head={["Title", "Category", "Tags", "Updated", ""]}
                    align={["l", "l", "l", "l", "r"]}
                    rows={d.docs.map((doc) => [
                      doc.title,
                      <code key="c">{doc.category}</code>,
                      doc.tags || "–",
                      fmtWhen(doc.updatedAt),
                      <button key="del" type="button" className="btn ghost small" onClick={() => remove(doc.id)}>
                        Remove
                      </button>,
                    ])}
                  />
                )}
              </Card>
            </div>
          </>
        )}
      </Loadable>
    </Page>
  );
}
