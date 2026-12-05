import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, ApiError, type Booking, type BookingSettings, type EmailSettings } from "../api";
import { Stat } from "../charts";
import { fmtBytes, fmtWhen } from "../format";
import { Card, Kv, Loadable, Page, Updated, useData } from "../ui";
import { EMAIL_TEMPLATES, type EmailTemplate, type EmailTemplateCategory } from "./emailTemplates";

const STATUS_LABEL: Record<Booking["ownerStatus"], string> = { new: "New", reviewed: "Reviewed", accepted: "Accepted", declined: "Declined" };
const errText = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong.");

/* ---------------------------------------------------------------- booking requests */
/** One-click switch: is "Book the Boss" open to visitors? (Same setting as Booking settings → Availability.) */
function AvailabilitySwitch() {
  const cfg = useData(() => api.bookingSettings(), []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const d = cfg.data;
  if (!d) return null;
  const toggle = async () => {
    setBusy(true);
    setErr("");
    try {
      await api.saveBookingSettings({ enabled: !d.enabled, restricted: d.restricted, chatNotify: d.chatNotify, authorizedName: d.authorizedName, authorizedNames: d.authorizedNames, restrictedMessage: d.restrictedMessage, unavailableMessage: d.unavailableMessage });
      cfg.reload();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="row">
      <span className={`pill ${d.enabled ? "status-accepted" : "status-declined"}`}>{d.enabled ? "Book the Boss: available" : "Book the Boss: unavailable"}</span>
      <button type="button" className={`btn small ${d.enabled ? "" : "primary"}`} disabled={busy} onClick={toggle} aria-pressed={d.enabled}>
        {busy ? "Saving…" : d.enabled ? "Make unavailable" : "Make available"}
      </button>
      {err && <span className="small bad" role="alert">{err}</span>}
    </div>
  );
}

export function BookingsPage() {
  const [filter, setFilter] = useState("");
  const s = useData(() => api.bookings(filter), [filter]);
  const [openId, setOpenId] = useState<number | null>(null);
  return (
    <Page
      title="Bookings"
      intro="Booking requests from “Book the Boss for a Day”. Each was emailed to you; nothing is confirmed until you decide. Notes are private — visitors never see them."
      actions={
        <>
          <AvailabilitySwitch />
          <Updated at={s.at} onRefresh={s.reload} loading={s.loading} />
        </>
      }
    >
      <Loadable state={s}>
        {(d) => (
          <>
            <div className="stats">
              <Stat label="Total requests" value={d.counts.total} />
              <Stat label="New" value={d.counts.new} />
              <Stat label="Pending" value={d.counts.pending} hint="new + reviewed" />
              <Stat label="Accepted" value={d.counts.accepted} />
              <Stat label="Declined" value={d.counts.declined} />
            </div>
            <div className="row" role="group" aria-label="Filter">
              {[["", "All"], ["new", "New"], ["reviewed", "Reviewed"], ["accepted", "Accepted"], ["declined", "Declined"]].map(([v, l]) => (
                <button key={v} type="button" className={`btn small ${filter === v ? "primary" : "ghost"}`} aria-pressed={filter === v} onClick={() => setFilter(v)}>
                  {l}
                </button>
              ))}
            </div>
            {d.items.length === 0 ? (
              <Card>
                <p className="muted">No booking requests{filter ? ` marked “${STATUS_LABEL[filter as Booking["ownerStatus"]]}”` : ""} yet.</p>
              </Card>
            ) : (
              <div className="booking-list">
                {d.items.map((b) => (
                  <BookingRow key={b.id} b={b} open={openId === b.id} onToggle={() => setOpenId(openId === b.id ? null : b.id)} onChanged={s.reload} />
                ))}
              </div>
            )}
          </>
        )}
      </Loadable>
    </Page>
  );
}

function BookingRow({ b, open, onToggle, onChanged }: { b: Booking; open: boolean; onToggle: () => void; onChanged: () => void }) {
  return (
    <Card>
      <button type="button" className="booking-head" aria-expanded={open} onClick={onToggle}>
        <span className={`pill status-${b.ownerStatus}`}>{STATUS_LABEL[b.ownerStatus]}</span>
        <span className="booking-title">{b.subject}</span>
        <span className="muted small">
          {b.name} · {fmtWhen(b.createdAt)}
          {b.attachments.length ? ` · 📎 ${b.attachments.length}` : ""}
          {b.submissionStatus === "failed" ? " · ⚠ email failed" : ""}
        </span>
      </button>
      {open && <BookingDetail id={b.id} onChanged={onChanged} />}
    </Card>
  );
}

function BookingDetail({ id, onChanged }: { id: number; onChanged: () => void }) {
  const s = useData(() => api.booking(id), [id]);
  const [note, setNote] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<Booking>, done: string) => {
    setBusy(true);
    setMsg("");
    try {
      await fn();
      setMsg(done);
      s.reload();
      onChanged();
    } catch (e) {
      setMsg(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Loadable state={s}>
      {(b) => (
        <div className="booking-detail">
          <Kv
            rows={[
              ["Reference", <code key="r">{b.reference}</code>],
              ["From", `${b.name} · ${b.email}`],
              ["Other contact", b.contact || "–"],
              ["Category", b.category || "–"],
              ["Preferred", [b.preferredDate, b.preferredTime].filter(Boolean).join(" · ") || "–"],
              ["Location", b.location || "–"],
              ["Email", b.submissionStatus === "sent" ? `Sent ${fmtWhen(b.sentAt)}` : b.submissionStatus === "failed" ? `Failed: ${b.emailError ?? ""}` : "Sending…"],
            ]}
          />
          <p className="booking-desc">{b.description}</p>
          {b.attachments.length > 0 && (
            <div className="booking-files">
              {b.attachments.map((a) => (
                <figure key={a.id}>
                  <a href={`/api/me/bookings/${b.id}/attachments/${a.id}`} target="_blank" rel="noreferrer">
                    <img src={`/api/me/bookings/${b.id}/attachments/${a.id}`} alt={a.filename} loading="lazy" />
                  </a>
                  <figcaption>
                    {a.filename} · {fmtBytes(a.size)} ·{" "}
                    <a href={`/api/me/bookings/${b.id}/attachments/${a.id}?download=true`}>Download</a>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
          <div className="row">
            {(["reviewed", "accepted", "declined", "new"] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`btn small ${b.ownerStatus === st ? "primary" : ""}`}
                disabled={busy || b.ownerStatus === st}
                onClick={() => act(() => api.updateBooking(b.id, { ownerStatus: st }), `Marked as ${STATUS_LABEL[st].toLowerCase()}.`)}
              >
                {st === "new" ? "Mark as new" : `Mark ${STATUS_LABEL[st].toLowerCase()}`}
              </button>
            ))}
            {b.submissionStatus !== "sent" && (
              <button type="button" className="btn small ghost" disabled={busy} onClick={() => act(() => api.resendBooking(b.id), "Email sent.")}>
                Retry email
              </button>
            )}
            <a className="btn small ghost" href={`mailto:${encodeURIComponent(b.email)}?subject=${encodeURIComponent(`Re: ${b.subject}`)}`}>
              Reply by email
            </a>
          </div>
          <label className="field">
            <span>Private note (only you see this)</span>
            <textarea className="input" rows={3} maxLength={4000} value={note ?? b.ownerNote} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="row">
            <button type="button" className="btn small" disabled={busy || note === null || note === b.ownerNote} onClick={() => act(() => api.updateBooking(b.id, { ownerNote: note ?? "" }), "Note saved.")}>
              Save note
            </button>
            {msg && (
              <span className="small" role="status">
                {msg}
              </span>
            )}
          </div>
          <p className="muted small">Accepting here only records your decision — no email is sent to the visitor unless you reply yourself.</p>
        </div>
      )}
    </Loadable>
  );
}

/* ---------------------------------------------------------------- booking settings */
/** The authorized names as removable chips, plus a box to add more (Enter or comma adds; pasting "A, B, C" adds all). */
function NamesField({ names, onChange }: { names: string[]; onChange: (n: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const next = [...names];
    for (const part of raw.split(/[,\n]/)) {
      const n = part.trim().replace(/\s+/g, " ");
      if (n && !next.some((x) => x.toLowerCase() === n.toLowerCase())) next.push(n);
    }
    onChange(next.slice(0, 25));
    setDraft("");
  };
  return (
    <div className="field">
      <span>Authorized names (letters; case and extra spaces don't matter) — up to 25</span>
      <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
        {names.map((n) => (
          <span key={n} className="pill">
            {n}{" "}
            <button type="button" className="linkish small" aria-label={`Remove ${n}`} disabled={names.length === 1} onClick={() => onChange(names.filter((x) => x !== n))}>
              ✕
            </button>
          </span>
        ))}
      </div>
      <div className="row" style={{ gap: 6 }}>
        <input
          className="input"
          maxLength={200}
          value={draft}
          placeholder="Add a name"
          aria-label="Add an authorized name"
          onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : setDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(draft);
            }
          }}
          onBlur={() => draft.trim() && add(draft)}
        />
        <button type="button" className="btn small" disabled={!draft.trim()} onClick={() => add(draft)}>
          Add
        </button>
      </div>
    </div>
  );
}

export function BookingSettingsPage() {
  const s = useData(() => api.bookingSettings(), []);
  return (
    <Page title="Booking settings" intro="Who can use “Book the Boss for a Day”. These are checked on the server for every request — the name check is an eligibility rule, not proof of identity.">
      <Loadable state={s}>{(d) => <BookingSettingsForm d={d} onSaved={s.reload} />}</Loadable>
    </Page>
  );
}

function BookingSettingsForm({ d, onSaved }: { d: BookingSettings; onSaved: () => void }) {
  const [f, setF] = useState(d);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setF(d), [d]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.saveBookingSettings(f);
      setF(r);
      setMsg({ ok: true, text: "Saved." });
      onSaved();
    } catch (err) {
      setMsg({ ok: false, text: errText(err) });
    } finally {
      setBusy(false);
    }
  };
  const def = d.defaults;
  return (
    <form onSubmit={save} className="grid">
      <Card title="Current status">
        <Kv
          rows={[
            ["Booking page", d.enabled ? "✅ Open" : "⛔ Closed"],
            ["Notify from the chat", d.chatNotify ? "✅ On" : "⛔ Off"],
            ["Name restriction", d.restricted ? `On — only ${d.authorizedNames.map((n) => `“${n}”`).join(", ")}` : "Off — anyone can book"],
            ["Last change", fmtWhen(d.updatedAt)],
          ]}
        />
      </Card>
      <Card title="Your name on the site">
        <label className="field">
          <span>Shown on the booking page and in booking emails (“Book the Boss for a Day”, “Hey Boss!”)</span>
          <input className="input" maxLength={40} value={f.ownerName ?? ""} placeholder="Boss" onChange={(e) => setF({ ...f, ownerName: e.target.value })} />
        </label>
        {def?.ownerName && (
          <button type="button" className="linkish small" onClick={() => setF({ ...f, ownerName: def.ownerName })}>
            Reset to default
          </button>
        )}
      </Card>
      <Card title="Availability">
        <label className="check">
          <input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />
          <span>
            <b>Booking page</b> —{" "}
            {f.enabled ? "open: new booking requests are accepted" : "closed: new requests are turned away (existing ones are kept)"}
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={f.chatNotify} onChange={(e) => setF({ ...f, chatNotify: e.target.checked })} />
          <span>
            <b>From the chat</b> —{" "}
            {f.chatNotify
              ? "on: people on your list can tap “Notify Boss” or send a plan in the chat, and you get an email"
              : "off: the chat never offers to notify you or send plans"}
          </span>
        </label>
        <label className="field">
          <span>Message when unavailable</span>
          <input className="input" maxLength={300} value={f.unavailableMessage} onChange={(e) => setF({ ...f, unavailableMessage: e.target.value })} />
        </label>
        {def && (
          <button type="button" className="linkish small" onClick={() => setF({ ...f, unavailableMessage: def.unavailableMessage })}>
            Reset to default
          </button>
        )}
      </Card>
      <Card title="Name restriction">
        <label className="check">
          <input type="checkbox" checked={f.restricted} onChange={(e) => setF({ ...f, restricted: e.target.checked })} />
          {f.restricted ? "On — only the names below can submit" : "Off — any visitor can submit"}
        </label>
        <NamesField names={f.authorizedNames} onChange={(authorizedNames) => setF({ ...f, authorizedNames, authorizedName: authorizedNames[0] ?? "" })} />
        <p className="small muted">
          When bookings are unavailable and someone on this list asks the bunny about your schedule, it offers to let you know — and if they say
          yes, you get an email with who asked and what they said.
        </p>
        <label className="field">
          <span>Message for names not on the list</span>
          <input className="input" maxLength={300} value={f.restrictedMessage} onChange={(e) => setF({ ...f, restrictedMessage: e.target.value })} />
        </label>
        {def && (
          <button type="button" className="linkish small" onClick={() => setF({ ...f, restrictedMessage: def.restrictedMessage })}>
            Reset to default
          </button>
        )}
      </Card>
      <div className="row">
        <button className="btn primary" disabled={busy}>
          {busy ? "Saving…" : "Save booking settings"}
        </button>
        {msg && (
          <span className={msg.ok ? "small good" : "small bad"} role={msg.ok ? "status" : "alert"}>
            {msg.text}
          </span>
        )}
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------- email (SMTP) settings */
export function EmailSettingsPage() {
  const s = useData(() => api.emailSettings(), []);
  return (
    <Page
      title="Email (SMTP)"
      intro="The account that sends booking requests to you. The password is stored encrypted on the server and is never shown again — leave it blank to keep the saved one."
    >
      <Loadable state={s}>{(d) => <EmailForm d={d} onSaved={s.reload} />}</Loadable>
    </Page>
  );
}

function EmailForm({ d, onSaved }: { d: EmailSettings; onSaved: () => void }) {
  const [f, setF] = useState({ host: d.host, port: d.port, username: d.username, encryption: d.encryption, senderEmail: d.senderEmail, senderName: d.senderName, password: "" });
  const [state, setState] = useState(d);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (what: string, fn: () => Promise<EmailSettings>, ok: string) => {
    setBusy(what);
    setMsg(null);
    try {
      const r = await fn();
      setState(r);
      setMsg({ ok: true, text: ok });
      setF((x) => ({ ...x, password: "" }));
      onSaved();
    } catch (err) {
      setMsg({ ok: false, text: errText(err) });
      api.emailSettings().then(setState).catch(() => undefined);
    } finally {
      setBusy(null);
    }
  };
  const status = !state.configured ? "Not set up" : state.lastError ? "Last test failed" : state.lastTestOkAt ? "Working" : "Saved — not tested yet";
  return (
    <div className="stack">
      <div className="grid">
        <Card title="Status">
          <Kv
            rows={[
              ["Connection", status],
              ["Last successful test", fmtWhen(state.lastTestOkAt)],
              ["Last error", state.lastError ?? "–"],
              ["Booking requests sent to", state.recipient],
              ["Password", state.passwordSet ? "Saved (encrypted)" : "Not set"],
            ]}
          />
        </Card>
        <Card title="Mail server" note="For Gmail: host smtp.gmail.com, port 587, TLS, your Gmail address as username, and a Google App Password (not your normal password).">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run("save", () => api.saveEmailSettings(f), "Saved.");
            }}
          >
            <label className="field">
              <span>SMTP host</span>
              <input className="input" required value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} placeholder="smtp.gmail.com" />
            </label>
            <div className="row">
              <label className="field">
                <span>Port</span>
                <input className="input" type="number" min={1} max={65535} required value={f.port} onChange={(e) => setF({ ...f, port: Number(e.target.value) })} />
              </label>
              <label className="field">
                <span>Encryption</span>
                <select className="input" value={f.encryption} onChange={(e) => setF({ ...f, encryption: e.target.value as EmailSettings["encryption"] })}>
                  <option value="starttls">TLS (STARTTLS, usually 587)</option>
                  <option value="ssl">SSL (usually 465)</option>
                  <option value="none">None (only a mail server on this machine)</option>
                </select>
              </label>
            </div>
            <label className="field">
              <span>Username</span>
              <input className="input" autoComplete="off" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} placeholder="you@gmail.com" />
            </label>
            <label className="field">
              <span>Password / app password {state.passwordSet ? "(leave blank to keep the saved one)" : ""}</span>
              <input className="input" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
            </label>
            <label className="field">
              <span>Sender email</span>
              <input className="input" type="email" required value={f.senderEmail} onChange={(e) => setF({ ...f, senderEmail: e.target.value })} />
            </label>
            <label className="field">
              <span>Sender display name</span>
              <input className="input" maxLength={80} value={f.senderName} onChange={(e) => setF({ ...f, senderName: e.target.value })} />
            </label>
            <div className="row">
              <button className="btn primary" disabled={!!busy}>
                {busy === "save" ? "Saving…" : "Save configuration"}
              </button>
              <button type="button" className="btn" disabled={!!busy || !state.configured} onClick={() => run("test", api.testEmailConnection, "Connected to the mail server.")}>
                {busy === "test" ? "Testing…" : "Test connection"}
              </button>
              <button type="button" className="btn" disabled={!!busy || !state.configured} onClick={() => run("send", api.sendTestEmail, `Test email sent to ${state.recipient}.`)}>
                {busy === "send" ? "Sending…" : "Send test email"}
              </button>
            </div>
            {msg && (
              <p className={msg.ok ? "notice good" : "notice bad"} role={msg.ok ? "status" : "alert"}>
                {msg.text}
              </p>
            )}
          </form>
        </Card>
      </div>
      <EmailComposerCard configured={state.configured} onSent={(next) => { setState(next); onSaved(); }} />
    </div>
  );
}

function applyTemplateTokens(text: string, recipientName: string, senderName: string): string {
  const toName = recipientName.trim() || "friend";
  const fromName = senderName.trim() || "Boss";
  return text.replace(/\{name\}/g, toName).replace(/\{myName\}/g, fromName);
}

function EmailComposerCard({ configured, onSent }: { configured: boolean; onSent: (s: EmailSettings) => void }) {
  const [cat, setCat] = useState<"all" | EmailTemplateCategory>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>(EMAIL_TEMPLATES[0].id);
  const [toEmail, setToEmail] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [senderName, setSenderName] = useState("Boss");
  const [subject, setSubject] = useState(() => applyTemplateTokens(EMAIL_TEMPLATES[0].subject, "", "Boss"));
  const [body, setBody] = useState(() => applyTemplateTokens(EMAIL_TEMPLATES[0].body, "", "Boss"));
  const [previewMode, setPreviewMode] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return EMAIL_TEMPLATES.filter((t) => {
      if (cat !== "all" && t.category !== cat) return false;
      if (!q) return true;
      return `${t.title} ${t.tone} ${t.subject} ${t.body}`.toLowerCase().includes(q);
    });
  }, [cat, search]);

  const pickTemplate = (t: EmailTemplate) => {
    setSelectedId(t.id);
    setSubject(applyTemplateTokens(t.subject, recipientName, senderName));
    setBody(applyTemplateTokens(t.body, recipientName, senderName));
    setNotice(null);
  };

  const reApplyNames = () => {
    const current = EMAIL_TEMPLATES.find((t) => t.id === selectedId);
    if (!current) return;
    setSubject(applyTemplateTokens(current.subject, recipientName, senderName));
    setBody(applyTemplateTokens(current.body, recipientName, senderName));
  };

  const sendMail = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setNotice(null);
    try {
      const r = await api.sendCustomEmail({
        toEmail: toEmail.trim(),
        subject: subject.trim(),
        body: body.trim(),
        templateId: selectedId,
      });
      onSent(r);
      setNotice({ ok: true, text: `Email delivered to ${r.sentTo}.` });
    } catch (err) {
      setNotice({ ok: false, text: errText(err) });
    } finally {
      setSending(false);
    }
  };

  return (
    <Card
      title="Compose & Send Email"
      note="Send to any email ID using your configured SMTP server. Pick from 26 friendship & love templates, fill in names, and edit every word freely."
    >
      <div className="mail-studio">
        <aside className="mail-templates" aria-label="Email templates">
          <div className="mail-tpl-head">
            <div className="inbox-chips" role="tablist" aria-label="Template category">
              <button type="button" role="tab" aria-selected={cat === "all"} className={`inbox-chip ${cat === "all" ? "on" : ""}`} onClick={() => setCat("all")}>
                All ({EMAIL_TEMPLATES.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={cat === "friendship"}
                className={`inbox-chip ${cat === "friendship" ? "on" : ""}`}
                onClick={() => setCat("friendship")}
              >
                Friendship (13)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={cat === "love"}
                className={`inbox-chip ${cat === "love" ? "on" : ""}`}
                onClick={() => setCat("love")}
              >
                Love (13)
              </button>
            </div>
            <input
              type="search"
              className="input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search templates…"
              aria-label="Search email templates"
            />
          </div>
          <div className="mail-tpl-list">
            {filtered.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`mail-tpl-item ${selectedId === t.id ? "on" : ""}`}
                onClick={() => pickTemplate(t)}
              >
                <div className="mail-tpl-top">
                  <strong>{t.title}</strong>
                  <span className="inbox-mini-tag">{t.category === "love" ? "Love" : "Friendship"}</span>
                </div>
                <span className="muted small">{t.tone}</span>
              </button>
            ))}
            {filtered.length === 0 && <p className="muted small">No templates match that search.</p>}
          </div>
        </aside>

        <form className="mail-composer" onSubmit={sendMail}>
          <div className="mail-meta-grid">
            <label className="field">
              <span>Recipient Email ID</span>
              <input
                className="input"
                type="email"
                required
                value={toEmail}
                onChange={(e) => setToEmail(e.target.value)}
                placeholder="someone@example.com"
              />
            </label>
            <label className="field">
              <span>Recipient Name ({"{name}"})</span>
              <input
                className="input"
                maxLength={60}
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="e.g. Ananya"
              />
            </label>
            <label className="field">
              <span>Your Sign-off Name ({"{myName}"})</span>
              <input
                className="input"
                maxLength={60}
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Boss"
              />
            </label>
          </div>

          <div className="row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div className="row tight">
              <button type="button" className="btn small" onClick={reApplyNames}>
                Apply Names to Template
              </button>
              <button type="button" className="btn ghost small" onClick={() => setPreviewMode((p) => !p)}>
                {previewMode ? "Edit Text" : "Preview Letter"}
              </button>
            </div>
            <span className="muted small">{body.length} chars · fully editable</span>
          </div>

          <label className="field">
            <span>Subject</span>
            <input
              className="input"
              required
              maxLength={200}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Write a subject line…"
            />
          </label>

          {previewMode ? (
            <div className="mail-preview" aria-label="Email preview">
              <div className="mail-preview-head">
                <span className="muted small">To: {toEmail || "(enter recipient email)"}</span>
                <strong>{subject}</strong>
              </div>
              <div className="mail-preview-body">{body}</div>
            </div>
          ) : (
            <label className="field">
              <span>Message</span>
              <textarea
                className="input mail-textarea"
                required
                rows={11}
                maxLength={8000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write or customize your message…"
              />
            </label>
          )}

          <div className="row">
            <button type="submit" className="btn primary" disabled={sending || !configured || !toEmail.trim() || !subject.trim() || !body.trim()}>
              {sending ? "Sending…" : "Send Email"}
            </button>
            {!configured && <span className="muted small">Save your SMTP mail server details above first.</span>}
          </div>

          {notice && (
            <p className={notice.ok ? "notice good" : "notice bad"} role={notice.ok ? "status" : "alert"}>
              {notice.text}
            </p>
          )}
        </form>
      </div>
    </Card>
  );
}
