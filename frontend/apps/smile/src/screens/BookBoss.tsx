import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { motion, AnimatePresence } from "motion/react";
import { reducedMotion, usePrefs } from "../lib/prefs";
import { onLink } from "../lib/router";
import { track } from "../lib/analytics";

/* Book the Boss for a Day.
   1) name check (the server decides; the result is a short-lived signed pass kept for this browser session)
   2) the booking form (images are shrunk in the browser, checked again on the server)
   3) the confirmation — a submitted REQUEST, never an accepted booking. */

type Status = { enabled: boolean; unavailableMessage: string; ownerName?: string; categories: string[]; limits: { files: number; fileBytes: number; totalBytes: number } };
type Pass = { name: string; token: string };
type Done = { reference: string; subject: string; submittedAt: string };
type Img = { id: string; name: string; type: string; size: number; dataUrl: string; b64: string };

const PASS_KEY = "smile.bookingPass";
const H = { "Content-Type": "application/json", "ngrok-skip-browser-warning": "1" };
const IDEAS = [
  ["🎢", "A fun day out"],
  ["☕", "Coffee or food plans"],
  ["🎉", "A celebration"],
  ["🧭", "An adventure"],
  ["✨", "A special occasion"],
  ["🛠️", "Help with something"],
  ["🎁", "A random surprise"],
  ["🤯", "A completely unexpected plan"],
] as const;
const ACCEPT = ["image/jpeg", "image/png", "image/webp"];

function loadPass(): Pass | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(PASS_KEY) || "null");
    return p && typeof p.token === "string" && typeof p.name === "string" ? p : null;
  } catch {
    return null;
  }
}
function savePass(p: Pass | null) {
  try {
    if (p) sessionStorage.setItem(PASS_KEY, JSON.stringify(p));
    else sessionStorage.removeItem(PASS_KEY);
  } catch {
    /* storage blocked: the pass lasts for this page only */
  }
}
const newKey = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : Math.random().toString(36).slice(2) + Date.now().toString(36));
const fmtSize = (b: number) => (b < 1024 ? `${b} B` : b < 1_048_576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1_048_576).toFixed(1)} MB`);

/** Shrink a photo in the browser (max 1600 px, WebP/JPEG) so uploads stay small and fast. */
async function shrink(file: File): Promise<{ blob: Blob; type: string }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  if (file.type !== "image/png") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const type = file.type === "image/png" && w * h < 800_000 ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.82));
  if (!blob) throw new Error("shrink failed");
  return { blob, type };
}
const blobToDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

export function BookBoss() {
  const prefs = usePrefs();
  const calm = reducedMotion(prefs);
  const [status, setStatus] = useState<Status | null>(null);
  const [statusErr, setStatusErr] = useState("");
  const [pass, setPass] = useState<Pass | null>(loadPass);
  const [done, setDone] = useState<Done | null>(null);

  useEffect(() => {
    fetch("/api/bookings/status", { headers: H })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setStatus)
      .catch(() => setStatusErr("The booking desk can't be reached right now. Please try again in a moment."));
    track("booking_opened");
  }, []);

  const owner = status?.ownerName?.trim() || "Boss";
  const step = done ? "done" : !status ? "loading" : !status.enabled ? "closed" : pass ? "form" : "name";
  const anim = calm ? {} : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 }, transition: { duration: 0.28 } };

  return (
    <div className="page book">
      <header className="book-hero">
        <p className="book-badge">
          Official booking desk <span aria-hidden="true">👑</span>
        </p>
        <h1 className="book-title">
          Book {owner === "Boss" ? "the " : ""}<span className="book-boss">{owner}</span> for a Day
        </h1>
        <p className="book-sub">Every great plan needs the right person. Tell us what you've got in mind.</p>
        <p className="book-wink">Official applications only. Serious plans, silly plans, random plans — sab accept chestham. 😂</p>
      </header>

      <ul className="book-ideas" aria-label="Ideas for a booking">
        {IDEAS.map(([e, t], i) => (
          <motion.li key={t} className="book-idea" initial={calm ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: calm ? 0 : 0.04 * i }}>
            <span className="book-idea-icon" aria-hidden="true">{e}</span>
            <span>{t}</span>
          </motion.li>
        ))}
      </ul>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} {...anim}>
          {statusErr && step === "loading" ? (
            <div className="book-card"><p className="error" role="alert">{statusErr}</p></div>
          ) : step === "loading" ? (
            <div className="book-card book-skeleton" aria-busy="true" />
          ) : step === "closed" ? (
            <Closed message={status!.unavailableMessage} />
          ) : step === "name" ? (
            <NameGate
              onPass={(p) => {
                savePass(p);
                setPass(p);
              }}
              onClosed={(m) => setStatus((s) => (s ? { ...s, enabled: false, unavailableMessage: m } : s))}
            />
          ) : step === "form" ? (
            <BookingForm
              status={status!}
              pass={pass!}
              onDone={(d) => {
                setDone(d);
                track("booking_submitted");
              }}
              onLostPass={() => {
                savePass(null);
                setPass(null);
              }}
            />
          ) : (
            <Confirmation owner={owner} d={done!} onAnother={() => setDone(null)} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function Closed({ message }: { message: string }) {
  return (
    <div className="book-card book-closed" role="status">
      <div className="book-emoji" aria-hidden="true">🚪</div>
      <h2 className="section-title">The desk is closed for now</h2>
      <p>{message}</p>
      <a className="btn" href="/" onClick={(e) => onLink(e, "/")}>Back to Smile</a>
    </div>
  );
}

function NameGate({ onPass, onClosed }: { onPass: (p: Pass) => void; onClosed: (msg: string) => void }) {
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/bookings/access", { method: "POST", headers: H, body: JSON.stringify({ name }) });
      const body = await r.json().catch(() => ({}));
      if (r.ok) onPass({ name: body.name, token: body.token });
      else if (r.status === 503) onClosed(body.detail);
      else setMsg(body.detail || "That didn't work — please try again.");
    } catch {
      setMsg("Can't reach the booking desk. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="book-card book-gate" onSubmit={submit} aria-describedby={msg ? "gate-msg" : undefined}>
      <PaperHead sub="Let's make it official! Tell us who's asking, then fill in the details and send your booking request." />
      <label className="book-field">
        <Lbl icon="👤">Who's making this official?</Lbl>
        <input className="input" autoComplete="given-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoFocus required />
      </label>
      {msg && (
        <p id="gate-msg" className="book-nope" role="alert">
          {msg}
        </p>
      )}
      <button className="book-submit" disabled={busy || !name.trim()}>{busy ? "Checking the guest list…" : "Open the booking desk"}</button>
    </form>
  );
}

function PaperHead({ sub }: { sub: string }) {
  return (
    <div className="book-paper-head">
      <span className="book-ticket" aria-hidden="true">🎟️</span>
      <div>
        <h2 className="book-h2">First things first</h2>
        <p className="book-paper-sub">{sub}</p>
      </div>
      <div className="book-heart-rule" aria-hidden="true"><span>♡</span></div>
    </div>
  );
}

/** Field label with a small round icon (the icon is decoration only). */
function Lbl({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <span className="book-label">
      <i aria-hidden="true">{icon}</i>
      {children}
    </span>
  );
}

type Fields = { email: string; contact: string; subject: string; description: string; category: string; preferredDate: string; preferredTime: string; location: string };
const EMPTY: Fields = { email: "", contact: "", subject: "", description: "", category: "", preferredDate: "", preferredTime: "", location: "" };

function BookingForm({ status, pass, onDone, onLostPass }: { status: Status; pass: Pass; onDone: (d: Done) => void; onLostPass: () => void }) {
  const owner = status.ownerName?.trim() || "Boss";
  const [f, setF] = useState<Fields>(EMPTY);
  const [imgs, setImgs] = useState<Img[]>([]);
  const [fileMsg, setFileMsg] = useState("");
  const [errors, setErrors] = useState<Partial<Record<keyof Fields | "attachments", string>>>({});
  const [banner, setBanner] = useState<{ kind: "bad" | "warn"; text: string; retry?: boolean } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [honey, setHoney] = useState("");
  const key = useRef(newKey()); // same key for retries of this request → no duplicates
  const started = useRef(Date.now());
  const fileInput = useRef<HTMLInputElement>(null);
  const total = useMemo(() => imgs.reduce((n, i) => n + i.size, 0), [imgs]);
  const set = (k: keyof Fields) => (e: { target: { value: string } }) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setFileMsg("");
    const next = [...imgs];
    for (const file of Array.from(list)) {
      if (next.length >= status.limits.files) {
        setFileMsg(`Up to ${status.limits.files} images.`);
        break;
      }
      if (!ACCEPT.includes(file.type)) {
        setFileMsg(`“${file.name}” isn't a JPG, PNG or WebP image.`);
        continue;
      }
      if (file.size > 20 * 1_048_576) {
        setFileMsg(`“${file.name}” is too big (20 MB max before upload).`);
        continue;
      }
      try {
        const { blob, type } = await shrink(file);
        if (blob.size > status.limits.fileBytes) {
          setFileMsg(`“${file.name}” is still too big after shrinking.`);
          continue;
        }
        if (next.reduce((n, i) => n + i.size, 0) + blob.size > status.limits.totalBytes) {
          setFileMsg("That's all the space for images — remove one to add another.");
          break;
        }
        const dataUrl = await blobToDataUrl(blob);
        const base = file.name.replace(/\.[^.]+$/, "");
        next.push({ id: newKey(), name: `${base}.${type === "image/png" ? "png" : "jpg"}`, type, size: blob.size, dataUrl, b64: dataUrl.split(",")[1] });
      } catch {
        setFileMsg(`“${file.name}” couldn't be read as an image.`);
      }
    }
    setImgs(next);
    setErrors((x) => ({ ...x, attachments: undefined }));
    if (fileInput.current) fileInput.current.value = "";
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) errs.email = "Please enter a valid email so the Boss can reply.";
    if (!f.subject.trim()) errs.subject = "Give your mission a name.";
    if (!f.description.trim()) errs.description = "Tell us the master plan.";
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.querySelector<HTMLElement>(".book-form [aria-invalid='true']")?.focus();
      return;
    }
    setBanner(null);
    setProgress(0);
    const body = JSON.stringify({
      ...f,
      token: pass.token,
      name: pass.name,
      idempotencyKey: key.current,
      attachments: imgs.map((i) => ({ filename: i.name, contentType: i.type, dataBase64: i.b64 })),
      website: honey,
      elapsedMs: Date.now() - started.current,
    });
    const xhr = new XMLHttpRequest(); // XHR (not fetch) for upload progress
    xhr.open("POST", "/api/bookings");
    Object.entries(H).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.upload.onprogress = (ev) => ev.lengthComputable && setProgress(Math.round((ev.loaded / ev.total) * 100));
    xhr.timeout = 60_000;
    const fail = (text: string) => {
      setProgress(null);
      setBanner({ kind: "bad", text, retry: true });
    };
    xhr.onerror = () => fail("Couldn't reach the booking desk. Your details are still here — try again.");
    xhr.ontimeout = () => fail("That took too long. Your details are still here — try again (it won't send twice).");
    xhr.onload = () => {
      setProgress(null);
      let r: { code?: string; detail?: string; field?: string; reference?: string; subject?: string; submittedAt?: string } = {};
      try {
        r = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON */
      }
      if (xhr.status === 200 || xhr.status === 201) {
        key.current = newKey();
        onDone({ reference: r.reference!, subject: r.subject!, submittedAt: r.submittedAt! });
      } else if (xhr.status === 403) {
        onLostPass(); // eligibility changed or the pass expired: back to the name check
      } else if (xhr.status === 503 && r.code === "unavailable") {
        setBanner({ kind: "warn", text: `${r.detail} Your details are still here.`, retry: true });
      } else if (xhr.status === 422 && r.field) {
        setErrors((x) => ({ ...x, [r.field as keyof Fields]: r.detail }));
      } else if (xhr.status === 409) {
        setBanner({ kind: "warn", text: r.detail || "Still sending — give it a moment.", retry: true });
      } else {
        fail(r.detail || "Something went wrong. Your details are still here — try again.");
      }
    };
    xhr.send(body);
  };

  const busy = progress !== null;
  return (
    <form className="book-card book-form" onSubmit={submit} noValidate>
      <PaperHead sub="Let's make it official! Fill in the details below and send your booking request." />

      <div className="book-cols">
        <div className="book-col">
          <label className="book-field">
            <Lbl icon="👤">Your name</Lbl>
            <input className="input" value={pass.name} readOnly />
          </label>
          <p className="book-hello small">
            Welcome, <b>{pass.name}</b> ✿ <button type="button" className="linkish small" onClick={onLostPass}>Not you?</button>
          </p>
          <label className="book-field">
            <Lbl icon="✉️">Email address *</Lbl>
            <input className="input" type="email" autoComplete="email" maxLength={254} value={f.email} onChange={set("email")} aria-invalid={!!errors.email} placeholder="so the Boss can reply" />
            {errors.email && <em className="error small">{errors.email}</em>}
          </label>
          <label className="book-field">
            <Lbl icon="📞">Other contact (optional)</Lbl>
            <input className="input" maxLength={200} value={f.contact} onChange={set("contact")} placeholder="phone, Insta… anything" />
          </label>
        </div>
        <div className="book-col">
          <label className="book-field">
            <Lbl icon="🎯">What's the mission, boss? *</Lbl>
            <input className="input" maxLength={150} value={f.subject} onChange={set("subject")} aria-invalid={!!errors.subject} placeholder="e.g. Operation Biryani" />
            {errors.subject && <em className="error small">{errors.subject}</em>}
          </label>
          <label className="book-field grow">
            <Lbl icon="📝">Explain your master plan… *</Lbl>
            <textarea className="input" rows={6} maxLength={4000} value={f.description} onChange={set("description")} aria-invalid={!!errors.description} placeholder="Tell me everything… what's the plan, why, and how it's going to be fun? 😊" />
            <small className="muted book-count">{f.description.length}/4000</small>
            {errors.description && <em className="error small">{errors.description}</em>}
          </label>
        </div>
      </div>

      <div className="book-row4">
        <label className="book-field">
          <Lbl icon="🏷️">Category</Lbl>
          <select className="input" value={f.category} onChange={set("category")}>
            <option value="">Select a category</option>
            {status.categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="book-field">
          <Lbl icon="📅">When are we stealing the day?</Lbl>
          <input className="input" type="date" value={f.preferredDate} onChange={set("preferredDate")} />
        </label>
        <label className="book-field">
          <Lbl icon="⏰">Preferred time</Lbl>
          <input className="input" type="time" value={f.preferredTime} onChange={set("preferredTime")} />
        </label>
        <label className="book-field">
          <Lbl icon="📍">Where's the operation happening?</Lbl>
          <input className="input" maxLength={200} value={f.location} onChange={set("location")} placeholder="Location (optional)" />
        </label>
      </div>

      <section
        className="book-drop"
        aria-label="Attachments"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void addFiles(e.dataTransfer.files);
        }}
      >
        <span className="book-drop-icon" aria-hidden="true">📎</span>
        <div className="book-drop-text">
          <span><b>Got evidence? Attach it here.</b> <span className="muted">(Optional)</span></span>
          <span className="muted small">Photos, screenshots, maps — JPG, PNG or WebP · up to {status.limits.files} · we shrink big photos for you</span>
        </div>
        <input ref={fileInput} id="book-files" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" multiple onChange={(e) => void addFiles(e.target.files)} />
        <label htmlFor="book-files" className="book-choose">Choose Images</label>
      </section>
      {fileMsg && <p className="error small" role="alert">{fileMsg}</p>}
      {imgs.length > 0 && (
        <ul className="book-thumbs" aria-label="Attached images">
          {imgs.map((i) => (
            <li key={i.id}>
              <img src={i.dataUrl} alt="" />
              <span className="small">{i.name}</span>
              <span className="muted small">{fmtSize(i.size)}</span>
              <button type="button" className="icon-btn" aria-label={`Remove ${i.name}`} onClick={() => setImgs((x) => x.filter((y) => y.id !== i.id))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {imgs.length > 0 && <p className="muted small">{fmtSize(total)} of {fmtSize(status.limits.totalBytes)}</p>}

      {/* honeypot: hidden from people, tempting for bots */}
      <label className="book-hp" aria-hidden="true">
        Website <input tabIndex={-1} autoComplete="off" value={honey} onChange={(e) => setHoney(e.target.value)} />
      </label>

      {banner && (
        <p className={banner.kind === "bad" ? "error" : "book-warn"} role="alert">
          {banner.text}
        </p>
      )}
      {busy && (
        <div className="book-progress" role="progressbar" aria-valuenow={progress ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="Sending">
          <span style={{ width: `${progress ?? 0}%` }} />
        </div>
      )}
      <button className="book-submit" disabled={busy}>
        {busy ? (progress !== null && progress < 100 ? `Uploading… ${progress}%` : "Sending to the Boss…") : banner?.retry ? "Try again" : "Send My Official Booking Request"}
        {!busy && !banner?.retry && <span aria-hidden="true"> ♡</span>}
      </button>
      <p className="muted small book-privacy">🔒 Your details and attachments will be shared with {owner} by email solely to review this booking request.</p>
    </form>
  );
}

function Confirmation({ d, owner, onAnother }: { d: Done; owner: string; onAnother: () => void }) {
  return (
    <div className="book-card book-done" role="status">
      <div className="book-emoji big" aria-hidden="true">🎉</div>
      <h2 className="display small">APPLICATION SUBMITTED!</h2>
      <p>Your booking request has officially reached the Boss. Now we wait for the verdict. 😂</p>
      <dl className="book-receipt">
        <div><dt>Reference</dt><dd><code>{d.reference}</code></dd></div>
        <div><dt>Booking</dt><dd>{d.subject}</dd></div>
        <div><dt>Submitted</dt><dd>{new Date(d.submittedAt).toLocaleString()}</dd></div>
        <div><dt>Status</dt><dd>Request sent — <b>not confirmed yet</b>. {owner} will reply if it's a yes.</dd></div>
      </dl>
      <div className="row center">
        <a className="btn primary" href="/" onClick={(e) => onLink(e, "/")}>Back to Smile</a>
        <button type="button" className="btn ghost" onClick={onAnother}>Send another request</button>
      </div>
    </div>
  );
}
