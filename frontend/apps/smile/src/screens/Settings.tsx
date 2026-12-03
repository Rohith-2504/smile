import { useEffect, useState, type FormEvent } from "react";
import { useMave } from "../character/MaveProvider";
import { api, ApiError, type MemoryItem } from "../lib/api";
import { track } from "../lib/analytics";
import { setPrefs, usePrefs } from "../lib/prefs";
import { loadProfile, removeName, saveName, useProfile } from "../lib/profile";
import { Icon } from "../ui/Icon";
import { ConfirmDialog } from "../ui/Overlays";

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} className={value === v ? "seg-btn on" : "seg-btn"} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Settings() {
  const prefs = usePrefs();
  const { instance } = useMave();
  useEffect(() => {
    track("settings_opened");
  }, []);
  return (
    <div className="page settings">
      <header className="page-hero compact">
        <p className="eyebrow">Settings & privacy</p>
        <h1 className="display">Your choices, in one place.</h1>
        <p className="lede">Everything here is optional and can be changed any time.</p>
      </header>
      <nav className="settings-toc" aria-label="Sections">
        {[["name", "Your name"], ["sound", "Sound"], ["motion", "Motion & Boss"], ["chat", "Chat"], ["memory", "Memory"], ["privacy", "Analytics"], ["access", "Accessibility"], ["data", "Your data"]].map(([id, l]) => (
          <a key={id} href={`#${id}`} className="chip">
            {l}
          </a>
        ))}
      </nav>
      <div className="settings-grid">
        <NameSettings />
        <section id="sound" className="card">
          <h2>Sound & voice</h2>
          <label className="toggle">
            <input type="checkbox" checked={prefs.sound} onChange={(e) => { setPrefs({ sound: e.target.checked }); if (!e.target.checked) instance?.audio.stop(); }} />
            Sound on <span className="muted small">(off by default — nothing ever plays on its own)</span>
          </label>
          <label className="field">
            <span>Volume</span>
            <input type="range" min={0} max={1} step={0.05} value={prefs.volume} onChange={(e) => setPrefs({ volume: Number(e.target.value) })} />
          </label>
          <label className="toggle">
            <input type="checkbox" checked={prefs.voiceReplies} onChange={(e) => setPrefs({ voiceReplies: e.target.checked })} />
            Boss reads chat replies aloud <span className="muted small">(your browser's voice; captions always shown)</span>
          </label>
        </section>

        <section id="motion" className="card">
          <h2>Motion & Boss</h2>
          <Seg label="Motion" value={prefs.motion} onChange={(v) => setPrefs({ motion: v })} options={[["system", "Follow my device"], ["reduced", "Reduced"], ["full", "Full"]] as const} />
          <p className="muted small">Reduced motion keeps Boss still while idle and turns off decorative effects.</p>
          <Seg label="Idle liveliness" value={prefs.liveliness} onChange={(v) => setPrefs({ liveliness: v })} options={[["lively", "Lively idle"], ["calm", "Calm idle"]] as const} />
          <label className="toggle">
            <input type="checkbox" checked={prefs.lookAtCursor} onChange={(e) => setPrefs({ lookAtCursor: e.target.checked })} />
            His eyes follow my pointer
          </label>
          <label className="toggle">
            <input type="checkbox" checked={prefs.envMotion} onChange={(e) => setPrefs({ envMotion: e.target.checked })} />
            Subtle environment motion <span className="muted small">(gentle grass breeze &amp; rain; paused under reduced motion)</span>
          </label>
          <button className="btn small" disabled={!instance} onClick={() => instance?.stop()}>
            <Icon name="stop" size={15} /> Stop his animation now
          </button>
        </section>

        <ChatSettings />
        <MemorySettings />
        <AnalyticsSettings />

        <section id="access" className="card">
          <h2>Accessibility</h2>
          <Seg label="Text size" value={prefs.textSize} onChange={(v) => setPrefs({ textSize: v })} options={[["normal", "Normal text"], ["large", "Large text"]] as const} />
          <label className="toggle">
            <input type="checkbox" checked={prefs.contrast} onChange={(e) => setPrefs({ contrast: e.target.checked })} />
            Higher contrast
          </label>
        </section>

        <DataSettings />
      </div>
    </div>
  );
}

/** Where chat messages go, by the server's chat engine (from /api/health). */
const ENGINE_NOTE: Record<string, string> = {
  offline: "Replies are made on Smile's own server — nothing you type is sent to an outside AI service.",
  gemini:
    "Replies are written by Google's Gemini AI: what you type in chat is sent to Google to create the reply, under Google's terms " +
    "(on Google's free tier, Google may keep messages and have people review them to improve its products). Please don't share private details.",
  claude: "Replies are written by Anthropic's Claude AI: what you type in chat is sent to Anthropic to create the reply. Please don't share private details.",
  other: "Replies are written by an outside AI service: what you type in chat is sent to it to create the reply. Please don't share private details.",
};

function NameSettings() {
  const profile = useProfile();
  const [draft, setDraft] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    void loadProfile();
  }, []);
  useEffect(() => {
    setDraft(profile.name ?? "");
  }, [profile.name]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const n = await saveName(draft);
      setMsg(`Saved — Boss will call you ${n}.`);
    } catch (err) {
      setError((err as ApiError).message);
    }
  };
  return (
    <section id="name" className="card">
      <h2>Your name</h2>
      <p className="muted small">
        Optional. Boss uses it to greet you. It's kept on Smile's server with a random ID (no account), and the site owner — who runs Smile — can see the
        names people share.
      </p>
      <form className="row" onSubmit={save}>
        <label className="sr-only" htmlFor="name-edit">
          Your name or nickname
        </label>
        <input id="name-edit" className="input grow" maxLength={40} autoComplete="given-name" placeholder="Your name or nickname" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="btn small primary" type="submit" disabled={!draft.trim() || draft.trim() === profile.name}>
          Save
        </button>
        {profile.name && (
          <button
            className="btn small ghost"
            type="button"
            onClick={async () => {
              try {
                await removeName();
                setMsg("Your name was removed.");
              } catch (err) {
                setError((err as ApiError).message);
              }
            }}
          >
            Remove
          </button>
        )}
      </form>
      {msg && !error && <p className="ok" role="status">{msg}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

function ChatSettings() {
  const prefs = usePrefs();
  const [history, setHistory] = useState(false);
  const [count, setCount] = useState(0);
  const [msg, setMsg] = useState("");
  const [askOff, setAskOff] = useState(false);
  const [askClear, setAskClear] = useState(false);

  const toggleHistory = async (on: boolean) => {
    try {
      const c = await api.setConsent({ history: on });
      setHistory(c.history);
      track("history_toggled", { on });
      setMsg(on ? "New chats will be saved for you." : "Saving is off, and saved chats were deleted.");
      await refresh();
    } catch (err) {
      setMsg((err as ApiError).message);
    }
  };
  const [engine, setEngine] = useState<string | null>(null);
  const refresh = () =>
    api
      .conversations()
      .then((r) => { setHistory(r.enabled); setCount(r.items.length); })
      .catch(() => undefined);
  useEffect(() => {
    void refresh();
    api.health().then((h) => setEngine(h.offline ? "offline" : h.provider)).catch(() => undefined);
  }, []);
  return (
    <section id="chat" className="card">
      <h2>Chat</h2>
      {engine && <p className="small">{ENGINE_NOTE[engine] ?? ENGINE_NOTE.other}</p>}
      <p className="muted small">Which side of Boss leads by default. “Auto” lets him follow the conversation.</p>
      <Seg
        label="Default mode"
        value={prefs.chatMode}
        onChange={(v) => setPrefs({ chatMode: v })}
        options={[["auto", "Auto"], ["goofy", "Goofy"], ["caring", "Caring"], ["mischievous", "Mischievous"], ["chill", "Chill"]] as const}
      />
      <label className="toggle">
        <input
          type="checkbox"
          checked={history}
          onChange={async (e) => {
            const on = e.target.checked;
            if (!on && count > 0) {
              setAskOff(true);
              return;
            }
            await toggleHistory(on);
          }}
        />
        Save my conversations so I can come back to them
      </label>
      <p className="muted small">
        <b>Off by default.</b> Temporary chats stay private and are never saved or shown in the owner inbox. When on,
        your saved chats are kept on Smile&apos;s server and available in both your history and the owner inbox. Turning
        it off or clearing history deletes them everywhere.
      </p>
      {history && (
        <div className="row">
          <span className="pill soft">
            {count} saved chat{count === 1 ? "" : "s"}
          </span>
          {count > 0 && (
            <button
              className="btn small ghost"
              onClick={() => setAskClear(true)}
            >
              <Icon name="trash" size={15} /> Clear conversation history
            </button>
          )}
        </div>
      )}
      <ConfirmDialog
        open={askOff}
        title="Turn off saved conversations?"
        message={`Turning this off deletes your ${count} saved conversation${count === 1 ? "" : "s"}. Continue?`}
        confirmLabel="Turn off & delete"
        danger
        onCancel={() => setAskOff(false)}
        onConfirm={async () => {
          setAskOff(false);
          await toggleHistory(false);
        }}
      />
      <ConfirmDialog
        open={askClear}
        title="Delete all saved conversations?"
        message="This removes all saved chats from your browser history. This can't be undone."
        confirmLabel="Delete all"
        danger
        onCancel={() => setAskClear(false)}
        onConfirm={async () => {
          setAskClear(false);
          await api.deleteAllConversations().catch(() => undefined);
          await refresh();
          setMsg("All saved conversations deleted.");
        }}
      />
      {msg && (
        <p className="ok" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}

function MemorySettings() {
  const [enabled, setEnabled] = useState(false);
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const [error, setError] = useState("");
  const [offerClear, setOfferClear] = useState(false);
  const refresh = () =>
    api
      .memory()
      .then((m) => { setEnabled(m.enabled); setItems(m.items); setError(""); })
      .catch((e: ApiError) => setError(e.message));
  useEffect(() => {
    void refresh();
  }, []);
  const toggle = async (on: boolean) => {
    try {
      const c = await api.setConsent({ memory: on });
      setEnabled(c.memory);
      track("memory_toggled", { on });
      setOfferClear(!on && items.length > 0);
      await refresh();
    } catch (e) {
      setError((e as ApiError).message);
    }
  };
  const add = async () => {
    if (!draft.trim()) return;
    try {
      await api.addMemory(draft.trim());
      setDraft("");
      await refresh();
    } catch (e) {
      setError((e as ApiError).message);
    }
  };
  return (
    <section id="memory" className="card">
      <h2>Memory</h2>
      <p className="muted small">
        <b>Off by default.</b> When on, Boss remembers only the things <i>you</i> save here (like “I love filter coffee”) and uses them in later
        chats. He never saves things on his own, never guesses things about you, and you can see, edit or delete every item.
      </p>
      <ul className="plain small muted memory-kinds">
        <li><b>This conversation</b> — what you've said in the open chat; gone when you start a new one (unless you save chats).</li>
        <li><b>Saved memory</b> — only the items listed below.</li>
        <li><b>Guesses</b> — never stored, never treated as facts.</li>
      </ul>
      <label className="toggle">
        <input type="checkbox" checked={enabled} onChange={(e) => void toggle(e.target.checked)} />
        Let Boss remember what I save
      </label>
      {offerClear && (
        <div className="callout">
          Memory is off — saved items won't be used. Delete them too?
          <div className="row">
            <button className="btn small" onClick={async () => { await api.clearMemory(); setOfferClear(false); await refresh(); }}>
              Delete saved items
            </button>
            <button className="btn ghost small" onClick={() => setOfferClear(false)}>
              Keep them
            </button>
          </div>
        </div>
      )}
      {enabled && (
        <>
          <form className="row" onSubmit={(e) => { e.preventDefault(); void add(); }}>
            <label className="sr-only" htmlFor="mem-new">
              Something to remember
            </label>
            <input id="mem-new" className="input grow" maxLength={300} placeholder="Something Boss should remember" value={draft} onChange={(e) => setDraft(e.target.value)} />
            <button className="btn primary small" type="submit" disabled={!draft.trim()}>
              Save
            </button>
          </form>
          <ul className="list compact">
            {items.length === 0 && <li className="muted small">Nothing saved yet.</li>}
            {items.map((m) => (
              <li key={m.id} className="item">
                {editing?.id === m.id ? (
                  <form className="row grow" onSubmit={async (e) => { e.preventDefault(); await api.editMemory(m.id, editing.text); setEditing(null); await refresh(); }}>
                    <input className="input grow" aria-label="Edit memory" maxLength={300} value={editing.text} onChange={(e) => setEditing({ id: m.id, text: e.target.value })} />
                    <button className="btn primary small" type="submit">Save</button>
                    <button className="btn ghost small" type="button" onClick={() => setEditing(null)}>Cancel</button>
                  </form>
                ) : (
                  <>
                    <span>
                      {m.text}
                      <small className="muted block">Saved {new Date(m.createdAt).toLocaleString()}</small>
                    </span>
                    <span className="row tight">
                      <button className="icon-btn" aria-label={`Edit “${m.text}”`} onClick={() => setEditing({ id: m.id, text: m.text })}>
                        <Icon name="edit" size={16} />
                      </button>
                      <button className="icon-btn" aria-label={`Delete “${m.text}”`} onClick={async () => { await api.deleteMemory(m.id); await refresh(); }}>
                        <Icon name="trash" size={16} />
                      </button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
          {items.length > 0 && (
            <ClearMemoryButton onCleared={refresh} />
          )}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

function ClearMemoryButton({ onCleared }: { onCleared: () => Promise<void> }) {
  const [ask, setAsk] = useState(false);
  return (
    <>
      <button type="button" className="btn ghost small" onClick={() => setAsk(true)}>
        <Icon name="trash" size={15} /> Clear all memory
      </button>
      <ConfirmDialog
        open={ask}
        title="Delete all saved memory?"
        message="This deletes every memory item Boss kept for you. This can't be undone."
        confirmLabel="Clear memory"
        danger
        onCancel={() => setAsk(false)}
        onConfirm={async () => {
          setAsk(false);
          await api.clearMemory();
          await onCleared();
        }}
      />
    </>
  );
}

function AnalyticsSettings() {
  const prefs = usePrefs();
  const [returning, setReturning] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api.consent().then((c) => setReturning(c.analytics)).catch(() => undefined);
  }, []);
  return (
    <section id="privacy" className="card">
      <h2>Analytics</h2>
      <p className="muted small">
        Smile counts simple, anonymous events — like “a song was played” or which outfit was picked — so the site can be improved. It never collects
        what you type or say, your location, your IP address, or a device fingerprint, and it respects your browser's Do Not Track / Global Privacy Control.
      </p>
      <Seg label="Analytics" value={prefs.analytics} onChange={(v) => setPrefs({ analytics: v })} options={[["anonymous", "Anonymous counts"], ["off", "Off"]] as const} />
      <label className="toggle">
        <input
          type="checkbox"
          checked={returning}
          disabled={prefs.analytics === "off"}
          onChange={async (e) => {
            try {
              const c = await api.setConsent({ analytics: e.target.checked });
              setReturning(c.analytics);
            } catch (err) {
              setError((err as ApiError).message);
            }
          }}
        />
        Also count return visits <span className="muted small">(sets a random, anonymous ID cookie)</span>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

function DataSettings() {
  const [ref, setRef] = useState<string | null>(null);
  useEffect(() => {
    api.consent().then((c) => setRef(c.reference)).catch(() => undefined);
  }, []);
  return (
    <section id="data" className="card wide">
      <h2>Your data</h2>
      <p className="muted small">
        Download everything Smile keeps that's linked to your browser.
      </p>
      <div className="row">
        <span className="pill soft">Reference: {ref ?? "none — nothing is linked to you"}</span>
        <a className="btn small" href="/api/memory/export" download>
          <Icon name="download" size={15} /> Download my data
        </a>
      </div>
    </section>
  );
}
