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
      intro="Plans visitors explicitly chose to share via 'Notify Boss about this plan'."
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
                <input value={invMsg} onChange={(e) => setInvMsg(e.target.value)} placeholder="Message (e.g. Oiii madammm! Boss has planned something for you 👀)" />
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
  const [namespace, setNamespace] = useState<"public_character_knowledge" | "private_owner_notes">("public_character_knowledge");
  const [confidence, setConfidence] = useState<"USER_CONFIRMED" | "USER_PREFERENCE" | "PROJECT_CONTEXT" | "VISITOR_SHARED">("USER_CONFIRMED");
  const [tags, setTags] = useState("");
  const [content, setContent] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const [subjectKey, setSubjectKey] = useState("anitha");
  const [sourceLabel, setSourceLabel] = useState("");
  const [sourceType, setSourceType] = useState<"curated_summary" | "conversation_export" | "transcript">("curated_summary");
  const [dateRange, setDateRange] = useState("");
  const [curatedSummary, setCuratedSummary] = useState("");
  const [visitorNotice, setVisitorNotice] = useState(
    "A curated summary from an authorized conversation export is available for this session if you choose to enable it.",
  );
  const [permissionConfirmed, setPermissionConfirmed] = useState(false);
  const [issuedLink, setIssuedLink] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    await api.addKnowledge({
      title: title.trim(),
      category,
      tags: tags.trim(),
      content: content.trim(),
      namespace,
      confidence,
      expiresAt: expiresAt.trim() || null,
    });
    setTitle("");
    setTags("");
    setContent("");
    setExpiresAt("");
    setMsg(
      namespace === "private_owner_notes"
        ? "Saved under Private Owner Notes (excluded from visitor chat)."
        : "Added document and re-indexed RAG knowledge base.",
    );
    s.reload();
  };

  const reindex = async () => {
    const r = await api.reindexKnowledge();
    setMsg(`Re-indexed ${r.indexedChunks} public knowledge chunks.`);
    s.reload();
  };

  const remove = async (id: number) => {
    await api.deleteKnowledge(id);
    setMsg("Document removed and RAG index updated.");
    s.reload();
  };

  const addArchive = async (e: FormEvent) => {
    e.preventDefault();
    if (!sourceLabel.trim() || !curatedSummary.trim() || !permissionConfirmed) return;
    const res = await api.createArchive({
      subjectKey: subjectKey.trim().toLowerCase() || "anitha",
      sourceLabel: sourceLabel.trim(),
      sourceType,
      dateRange: dateRange.trim(),
      permissionConfirmed,
      curatedSummary: curatedSummary.trim(),
      visitorNotice: visitorNotice.trim(),
    });
    setIssuedLink(res.sharePath);
    setSourceLabel("");
    setDateRange("");
    setCuratedSummary("");
    setPermissionConfirmed(false);
    setMsg("Authorized archive summary created. Only accessible with the share link AND explicit visitor opt-in.");
    s.reload();
  };

  const doRevokeArchive = async (id: number) => {
    await api.revokeArchive(id);
    setMsg("Archive access revoked immediately.");
    s.reload();
  };

  const doDeleteArchive = async (id: number) => {
    await api.deleteArchive(id);
    setMsg("Archive deleted permanently.");
    s.reload();
  };

  return (
    <Page
      title="Knowledge Base (RAG)"
      intro="Structured knowledge retrieved by Boss during conversations, with namespace isolation, confidence rules, and owner-controlled archives."
      actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}
    >
      {msg && (
        <p className="notice good" role="status">
          {msg}
        </p>
      )}
      {issuedLink && (
        <div className="notice warn" role="status">
          <strong>One-time authorized archive link (save now — never unlocked by name):</strong>{" "}
          <code>{issuedLink}</code>
        </div>
      )}
      <Loadable state={s}>
        {(d) => (
          <>
            <div className="stats">
              <Stat label="Public chunks" value={d.status.indexedChunks} />
              <Stat label="Private owner notes" value={d.status.namespaces?.private_owner_notes ?? 0} hint="never in visitor chat" />
              <Stat label="Authorized archives" value={d.archives?.filter((a) => a.enabled && !a.revokedAt).length ?? 0} />
              {Object.entries(d.status.categories).map(([cat, count]) => (
                <Stat key={cat} label={`Category: ${cat}`} value={count} />
              ))}
            </div>
            <div className="grid">
              <Card wide title="Add knowledge document">
                <form className="stack" onSubmit={add}>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <label style={{ flex: "2 1 200px" }}>
                      Title
                      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Boss's favorite chai spots" required />
                    </label>
                    <label style={{ flex: "1 1 180px" }}>
                      Namespace
                      <select
                        value={namespace}
                        onChange={(e) => setNamespace(e.target.value as "public_character_knowledge" | "private_owner_notes")}
                      >
                        <option value="public_character_knowledge">public_character_knowledge</option>
                        <option value="private_owner_notes">private_owner_notes (owner only)</option>
                      </select>
                    </label>
                    <label style={{ flex: "1 1 150px" }}>
                      Confidence
                      <select
                        value={confidence}
                        onChange={(e) =>
                          setConfidence(e.target.value as "USER_CONFIRMED" | "USER_PREFERENCE" | "PROJECT_CONTEXT" | "VISITOR_SHARED")
                        }
                      >
                        <option value="USER_CONFIRMED">USER_CONFIRMED</option>
                        <option value="USER_PREFERENCE">USER_PREFERENCE</option>
                        <option value="PROJECT_CONTEXT">PROJECT_CONTEXT</option>
                        <option value="VISITOR_SHARED">VISITOR_SHARED</option>
                      </select>
                    </label>
                    <label style={{ flex: "1 1 130px" }}>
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
                  </div>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <label style={{ flex: "2 1 200px" }}>
                      Tags (comma-separated)
                      <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="chai, snacks, bengaluru" />
                    </label>
                    <label style={{ flex: "1 1 180px" }}>
                      Expires at (optional ISO)
                      <input value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} placeholder="e.g. 2027-01-01" />
                    </label>
                  </div>
                  <label>
                    Content (split sections with ## and ### headings)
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

              <Card
                wide
                title="Custom & private knowledge documents"
                note="Built-in markdown specs in backend/app/content/knowledge/ are auto-synced cleanly without duplicates. Items in private_owner_notes are never retrieved into visitor chats."
              >
                {d.docs.length === 0 ? (
                  <p className="muted">No custom documents added yet.</p>
                ) : (
                  <DataTable
                    head={["Title", "Namespace", "Confidence", "Tags", "Updated", ""]}
                    align={["l", "l", "l", "l", "l", "r"]}
                    rows={d.docs.map((doc) => [
                      doc.title,
                      <code key="ns">{doc.namespace || "public_character_knowledge"}</code>,
                      <code key="cf">{doc.confidence || "USER_CONFIRMED"}</code>,
                      doc.tags || "–",
                      fmtWhen(doc.updatedAt),
                      <button key="del" type="button" className="btn ghost small" onClick={() => remove(doc.id)}>
                        Remove
                      </button>,
                    ])}
                  />
                )}
              </Card>

              <Card
                wide
                title="Authorized Archive Imports (relationship_archive)"
                note="Typing a name like Anitha never unlocks archives. Only curated minimal summaries with confirmed participant permission, a unique access link, and visitor opt-in consent can be used."
              >
                <form className="stack" onSubmit={addArchive}>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <label style={{ flex: "1 1 130px" }}>
                      Subject key
                      <input value={subjectKey} onChange={(e) => setSubjectKey(e.target.value)} placeholder="anitha" required />
                    </label>
                    <label style={{ flex: "2 1 200px" }}>
                      Source label
                      <input value={sourceLabel} onChange={(e) => setSourceLabel(e.target.value)} placeholder="e.g. Approved 2025 export summary" required />
                    </label>
                    <label style={{ flex: "1 1 150px" }}>
                      Source type
                      <select
                        value={sourceType}
                        onChange={(e) => setSourceType(e.target.value as "curated_summary" | "conversation_export" | "transcript")}
                      >
                        <option value="curated_summary">Curated summary</option>
                        <option value="conversation_export">Conversation export</option>
                        <option value="transcript">Transcript summary</option>
                      </select>
                    </label>
                    <label style={{ flex: "1 1 140px" }}>
                      Date range
                      <input value={dateRange} onChange={(e) => setDateRange(e.target.value)} placeholder="e.g. Jan–Mar 2025" />
                    </label>
                  </div>
                  <label>
                    Curated minimal summary (never paste raw private logs or unapproved audio)
                    <textarea
                      rows={3}
                      value={curatedSummary}
                      onChange={(e) => setCuratedSummary(e.target.value)}
                      required
                      placeholder="Short factual curated points permitted for this context..."
                    />
                  </label>
                  <label>
                    Visitor notice (shown clearly before opt-in consent)
                    <input value={visitorNotice} onChange={(e) => setVisitorNotice(e.target.value)} required />
                  </label>
                  <label className="check">
                    <input type="checkbox" checked={permissionConfirmed} onChange={(e) => setPermissionConfirmed(e.target.checked)} />
                    <span>
                      I confirm participants whose words or transcripts are summarized here granted permission, and unrelated conversations are excluded.
                    </span>
                  </label>
                  <div>
                    <button type="submit" className="btn primary" disabled={!permissionConfirmed}>
                      Create authorized archive &amp; issue link
                    </button>
                  </div>
                </form>

                {d.archives && d.archives.length > 0 && (
                  <div className="stack" style={{ marginTop: 14 }}>
                    <DataTable
                      head={["Source", "Subject", "Range", "Status", "Created", ""]}
                      align={["l", "l", "l", "l", "l", "r"]}
                      rows={d.archives.map((a) => [
                        a.sourceLabel,
                        <code key="s">{a.subjectKey}</code>,
                        a.dateRange || "–",
                        a.revokedAt ? "Revoked" : a.enabled ? "Active (token + opt-in required)" : "Disabled",
                        fmtWhen(a.createdAt),
                        <div key="act" className="row end" style={{ gap: 6 }}>
                          {!a.revokedAt && (
                            <button type="button" className="btn ghost small" onClick={() => doRevokeArchive(a.id)}>
                              Revoke
                            </button>
                          )}
                          <button type="button" className="btn ghost small" onClick={() => doDeleteArchive(a.id)}>
                            Delete
                          </button>
                        </div>,
                      ])}
                    />
                  </div>
                )}
              </Card>
            </div>
          </>
        )}
      </Loadable>
    </Page>
  );
}
