import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "../api";
import type { BunnySettings } from "../types";
import { Card, Loadable, Page, useData } from "../ui";

/**
 * /me → Bunny Character Controls. Settings are saved through the owner API and reach every visitor's bunny.
 * The live preview drives the real 3D bunny on the website open in another tab of this same browser (a
 * BroadcastChannel: it never leaves the browser, and preview changes are not saved until you press Save).
 */

const CHANNEL = "smile-bunny-preview"; // must match apps/smile/src/character/bunnyRemote.ts

export const DEFAULT_BUNNY: BunnySettings = {
  transitionSpeed: 1, idleFrequency: 1, intensity: 1, chatReactions: true, touchReactions: true, musicReactions: true, effects: true,
};

/** The 21 faces, in the order of the reference sheet (same ids as the site and the backend). */
const FACES: [string, string][] = [
  ["neutral", "Neutral"], ["friendly", "Friendly"], ["happy", "Happy"], ["gentle_smile", "Gentle Smile"], ["relaxed", "Relaxed"],
  ["caring", "Caring"], ["singing", "Singing"], ["excited", "Excited"], ["laughing", "Laughing"], ["mischievous", "Mischievous"],
  ["playful_teasing", "Playful Teasing"], ["curious", "Curious"], ["listening", "Listening"], ["thinking", "Thinking"],
  ["surprised", "Surprised"], ["sleepy", "Sleepy"], ["sad", "Sad"], ["disappointed", "Disappointed"], ["angry", "Angry"],
  ["calm", "Calm / Content"], ["in_love", "In Love / Adoring"],
];
const REGIONS: [string, string][] = [
  ["head", "Head"], ["ear_left", "Left ear"], ["ear_right", "Right ear"], ["nose", "Nose"], ["cheek", "Cheek"],
  ["paw_left", "Left paw"], ["paw_right", "Right paw"], ["belly", "Tummy"], ["tail", "Tail"],
];
const GESTURES: [string, string][] = [["tap", "Tap"], ["double_tap", "Double tap"], ["long_press", "Long press"], ["stroke", "Stroke"]];
const MOMENTS: [string, string][] = [
  ["greet", "Greeting"], ["win", "Game won"], ["lose", "Game lost"], ["compliment", "Compliment"], ["surprise", "Surprise"],
  ["world", "Little World trip"], ["goodnight", "Goodnight"],
];

const SLIDERS: { key: "transitionSpeed" | "idleFrequency" | "intensity"; label: string; min: number; max: number; step: number; help: (v: number) => string }[] = [
  { key: "transitionSpeed", label: "Transition speed", min: 0.5, max: 2, step: 0.1, help: (v) => (v < 0.8 ? "slow, soft blends" : v > 1.3 ? "snappy" : "natural") },
  { key: "idleFrequency", label: "Idle mood changes", min: 0, max: 2, step: 0.1, help: (v) => (v === 0 ? "never on its own" : v < 0.7 ? "rarely" : v > 1.4 ? "often" : "now and then") },
  { key: "intensity", label: "Expression intensity", min: 0.3, max: 1.3, step: 0.05, help: (v) => (v < 0.7 ? "subtle" : v > 1.1 ? "big and bouncy" : "normal") },
];
const SWITCHES: { key: "chatReactions" | "touchReactions" | "musicReactions" | "effects"; label: string; help: string }[] = [
  { key: "chatReactions", label: "Chat reactions", help: "Listens, thinks and shows a face that fits each reply." },
  { key: "touchReactions", label: "Touch reactions", help: "Reacts when visitors tap, hold or stroke the bunny." },
  { key: "musicReactions", label: "Music reactions", help: "Sings along and sways while a Music Corner song plays." },
  { key: "effects", label: "Effect icons", help: "Little hearts, notes, zzz and sparkles around the bunny." },
];

type Pong = { ready: boolean; rig: boolean; status: string; expressions: string[]; clips: string[]; state: string | null };

/** Talks to the site's bunny in other tabs; `pong` is the last answer (null = no site tab answered). */
function usePreview() {
  const ch = useRef<BroadcastChannel | null>(null);
  const [pong, setPong] = useState<Pong | null>(null);
  const [lastAt, setLastAt] = useState(0);
  const supported = typeof BroadcastChannel !== "undefined";
  useEffect(() => {
    if (!supported) return;
    const c = new BroadcastChannel(CHANNEL);
    ch.current = c;
    c.onmessage = (e: MessageEvent<Pong & { type: string }>) => {
      if (e.data?.type !== "pong") return;
      setPong(e.data);
      setLastAt(Date.now());
    };
    const ping = () => c.postMessage({ type: "ping" });
    ping();
    const t = window.setInterval(ping, 3000);
    return () => {
      window.clearInterval(t);
      c.close();
      ch.current = null;
    };
  }, [supported]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 2000);
    return () => window.clearInterval(t);
  }, []);
  const connected = !!pong && now - lastAt < 7000;
  const send = (msg: Record<string, unknown>) => ch.current?.postMessage(msg);
  return { supported, connected, pong: connected ? pong : null, send };
}

export function BunnyPage() {
  const s = useData(() => api.site(), []);
  return (
    <Page
      title="Bunny Character Controls"
      intro="How Mini Bunny behaves for every visitor, plus a live preview of all 21 faces, animations and touch reactions."
    >
      <Loadable state={s}>{(d) => <BunnyControls saved={{ ...DEFAULT_BUNNY, ...(d.site.bunny ?? {}) }} onSaved={s.reload} />}</Loadable>
    </Page>
  );
}

function BunnyControls({ saved, onSaved }: { saved: BunnySettings; onSaved: () => void }) {
  const [form, setForm] = useState<BunnySettings>(saved);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const p = usePreview();
  useEffect(() => setForm(saved), [saved]);
  const dirty = useMemo(() => (Object.keys(DEFAULT_BUNNY) as (keyof BunnySettings)[]).some((k) => form[k] !== saved[k]), [form, saved]);

  const change = (next: BunnySettings) => {
    setForm(next);
    p.send({ type: "settings", settings: next }); // preview at once in the site tab (not saved yet)
  };
  const save = async () => {
    setBusy(true);
    try {
      await api.updateSite({ bunny: form });
      setMsg({ ok: true, text: "Saved. Visitors get the new settings on their next visit." });
      onSaved();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't save." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid">
      <Card wide title="Behaviour" note={dirty ? <span className="tag">Not saved</span> : undefined}>
        {msg && (
          <p className={`notice ${msg.ok ? "good" : "bad"}`} role="status">
            {msg.text}
          </p>
        )}
        <div className="bunny-sliders">
          {SLIDERS.map((sl) => (
            <label key={sl.key}>
              <span>
                {sl.label} <span className="muted small">— {form[sl.key].toFixed(sl.step < 0.1 ? 2 : 1)} ({sl.help(form[sl.key])})</span>
              </span>
              <input
                type="range"
                min={sl.min}
                max={sl.max}
                step={sl.step}
                value={form[sl.key]}
                onChange={(e) => change({ ...form, [sl.key]: Number(e.target.value) })}
              />
            </label>
          ))}
        </div>
        <div className="bunny-switches">
          {SWITCHES.map((sw) => (
            <label key={sw.key} className="check">
              <input type="checkbox" checked={form[sw.key]} onChange={(e) => change({ ...form, [sw.key]: e.target.checked })} />
              <span>
                {sw.label}
                <br />
                <span className="muted small">{sw.help}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn primary" disabled={!dirty || busy} onClick={save}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button className="btn" disabled={!dirty} onClick={() => (change(saved), p.send({ type: "reset" }))}>
            Undo changes
          </button>
          <button className="btn ghost" onClick={() => change(DEFAULT_BUNNY)}>
            Reset to defaults
          </button>
        </div>
      </Card>

      <Card wide title="Live preview">
        <PreviewStatus p={p} />
        <h3 className="bunny-h">Expressions (21)</h3>
        <div className="row">
          {FACES.map(([id, label]) => (
            <button key={id} className="chip" disabled={!p.connected} onClick={() => p.send({ type: "expression", name: id })}>
              {label}
            </button>
          ))}
          <button className="btn small" disabled={!p.connected} onClick={() => p.send({ type: "expression", name: null })}>
            Back to normal
          </button>
        </div>

        <h3 className="bunny-h">Touch tests</h3>
        <TouchTester p={p} />

        <h3 className="bunny-h">Special moments & music</h3>
        <div className="row">
          {MOMENTS.map(([id, label]) => (
            <button key={id} className="chip" disabled={!p.connected} onClick={() => p.send({ type: "moment", kind: id })}>
              {label}
            </button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="chip" disabled={!p.connected} onClick={() => p.send({ type: "music", playing: true, upbeat: true })}>
            Music: upbeat song
          </button>
          <button className="chip" disabled={!p.connected} onClick={() => p.send({ type: "music", playing: true, upbeat: false })}>
            Music: calm song
          </button>
          <button className="chip" disabled={!p.connected} onClick={() => p.send({ type: "music", playing: false })}>
            Music stops
          </button>
        </div>
        <p className="muted small">The music test only shows the reaction; it plays no sound. Singing is a sing-along beat, not lip-sync.</p>

        <h3 className="bunny-h">Animations</h3>
        <ClipList p={p} />
      </Card>
    </div>
  );
}

function PreviewStatus({ p }: { p: ReturnType<typeof usePreview> }) {
  if (!p.supported) return <p className="notice warn">This browser can't run the live preview.</p>;
  if (!p.connected)
    return (
      <p className="notice warn" role="status">
        Open the website in another tab of this browser to watch the bunny react.{" "}
        <a href="/" target="_blank" rel="noopener">
          Open the website
        </a>
      </p>
    );
  return (
    <p className={`notice ${p.pong?.ready ? "good" : "warn"}`} role="status">
      {p.pong?.ready ? `Connected to the website tab. The bunny is ${String(p.pong.state ?? "idle").toLowerCase()}.` : "Website tab found: open a page that shows the bunny."}
      {p.pong?.status && p.pong.status !== "ok" ? ` ${p.pong.status}` : ""}
    </p>
  );
}

function TouchTester({ p }: { p: ReturnType<typeof usePreview> }) {
  const [gesture, setGesture] = useState("tap");
  return (
    <>
      <div className="row" role="radiogroup" aria-label="Gesture">
        {GESTURES.map(([id, label]) => (
          <button key={id} className="chip" role="radio" aria-checked={gesture === id} aria-pressed={gesture === id} onClick={() => setGesture(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        {REGIONS.map(([id, label]) => (
          <button key={id} className="btn small" disabled={!p.connected || !p.pong?.rig} onClick={() => p.send({ type: "touch", region: id, gesture })}>
            {label}
          </button>
        ))}
      </div>
      <p className="muted small">Visitors do the same by touching the bunny. Touch reactions must be switched on.</p>
    </>
  );
}

function ClipList({ p }: { p: ReturnType<typeof usePreview> }) {
  const [q, setQ] = useState("");
  const clips = (p.pong?.clips ?? []).filter((c) => c.includes(q.trim().toLowerCase().replace(/\s+/g, "_")));
  if (!p.connected) return <p className="muted small">The list of animations appears when the website tab is connected.</p>;
  return (
    <>
      <input placeholder={`Filter ${p.pong?.clips.length ?? 0} animations`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter animations" />
      <div className="row bunny-clips">
        {clips.map((c) => (
          <button key={c} className="chip" onClick={() => p.send({ type: "clip", id: c })}>
            {c.replace(/_/g, " ")}
          </button>
        ))}
        {!clips.length && <span className="muted small">No animation matches.</span>}
      </div>
    </>
  );
}
