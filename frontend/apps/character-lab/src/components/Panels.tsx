import { useMemo, useState } from "react";
import {
  Priority,
  SONGS,
  STATES,
  STATE_TABLE,
  type CharacterInstance,
  type CharacterSnapshot,
  type ClipGroup,
  type LoadProgress,
} from "@smile/character-engine";

type P = { inst: CharacterInstance; snap: CharacterSnapshot };

const GROUP_LABEL: Record<ClipGroup, string> = {
  core: "Core & idle",
  gesture: "Gestures",
  dance: "Dances",
  activity: "Activities",
  sing: "Singing",
  moment: "Moments",
};

export function WardrobePanel({ inst, snap }: P) {
  const m = inst.manifest;
  return (
    <section>
      <h3>Outfits</h3>
      <div className="chips">
        {m.outfits.map((o) => (
          <button key={o.id} className={snap.outfit === o.id ? "chip on" : "chip"} onClick={() => inst.setOutfit(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
      {m.outfits.length === 1 && (
        <p className="muted small">
          This model ships with one outfit (shirt, jeans, canvas shoes). More outfits need garment meshes rigged to the same skeleton; the
          wardrobe swaps them without reloading the character.
        </p>
      )}
    </section>
  );
}

/** Accessories and props: nothing is created or downloaded until it is switched on here (or a clip needs it). */
export function AccessoriesPanel({ inst }: P) {
  const m = inst.manifest;
  const status = (id: string) => {
    const s = inst.objects.statusOf(id);
    return s === "loading" ? " (loading…)" : s === "failed" ? " (unavailable)" : "";
  };
  return (
    <section>
      <p className="muted small">Only Mini Mave is in the scene by default. Anything below is created only when you switch it on.</p>
      <h3>Accessories</h3>
      <div className="toggles">
        {m.accessories.map((a) => (
          <label key={a.id} className="toggle">
            <input type="checkbox" checked={inst.outfit.isAccessoryVisible(a.id)} onChange={(e) => inst.setAccessory(a.id, e.target.checked)} />
            {a.label}
            <span className="muted">{status(a.id)}</span>
          </label>
        ))}
      </div>
      <h3>Props</h3>
      <div className="toggles">
        {m.props.map((p) => (
          <label key={p.id} className="toggle">
            <input type="checkbox" checked={inst.outfit.userPropIds.includes(p.id)} onChange={(e) => inst.setProp(p.id, e.target.checked)} />
            {p.label}
            <span className="muted">{status(p.id)}</span>
          </label>
        ))}
        {m.props.length === 0 && <p className="muted">No props in manifest.</p>}
      </div>
      <p className="muted small">Loaded so far: {inst.objects.loaded().join(", ") || "nothing"}</p>
    </section>
  );
}

/** Character settings: behaviour layers that are independent of any single animation. */
export function SettingsPanel({ inst, snap }: P) {
  return (
    <section>
      <h3>Behaviour</h3>
      <div className="toggles single">
        <label className="toggle">
          <input type="checkbox" checked={inst.lookAtEnabled} onChange={(e) => inst.setLookAt(e.target.checked)} />
          Look at the viewer (head + eyes)
        </label>
        <label className="toggle">
          <input type="checkbox" checked={snap.reducedMotion} onChange={(e) => inst.setReducedMotion(e.target.checked)} />
          Reduced motion (no idle variations; idle holds still)
        </label>
      </div>
      <p className="muted small">
        Idle behaviour: every 8–16 s of idling he does one short variation (weight shift, cuff adjust, look around, glance at you),
        never the same twice in a row. Reduced motion turns this off and follows the system setting by default.
      </p>
      <h3>Diagnostics</h3>
      <p className="muted small">
        Running actions: {inst.animation.runningActions} · scene objects loaded: {inst.objects.loaded().length} · clip: {snap.clip || "—"}
      </p>
    </section>
  );
}

export function ExpressionPanel({ inst, snap }: P) {
  const names = Object.keys(inst.manifest.expressions);
  if (inst.expression.morphNames.length === 0) {
    return (
      <section>
        <h3>Expression</h3>
        <p className="muted">
          This model has no facial blend shapes (its face is painted into the texture), so facial expressions can't be shown. Head pose and
          body language in the animations still convey mood. To enable expressions, the model needs face shape keys (e.g. ARKit blendshapes)
          added in Blender.
        </p>
      </section>
    );
  }
  return (
    <section>
      <h3>Expression</h3>
      <p className="muted">
        Independent of outfit and body animation. "Auto" follows the state machine. Showing: <b>{snap.expression}</b>
      </p>
      <div className="chips">
        <button className={snap.expressionOverride === null ? "chip on" : "chip"} onClick={() => inst.setExpressionOverride(null)}>
          Auto
        </button>
        {names.map((n) => (
          <button key={n} className={snap.expressionOverride === n ? "chip on" : "chip"} onClick={() => inst.setExpressionOverride(n)}>
            {n.replace(/_/g, " ")}
          </button>
        ))}
      </div>
      <details>
        <summary>Live morph weights</summary>
        <MorphTable inst={inst} />
      </details>
    </section>
  );
}

function MorphTable({ inst }: { inst: CharacterInstance }) {
  const out = inst.expression.output;
  const morphs = inst.manifest.morphs;
  return (
    <table className="morphs">
      <tbody>
        {morphs.map((m) => (
          <tr key={m} className={inst.expression.hasMorph(m) ? "" : "warn"}>
            <td>{m}</td>
            <td>
              <meter min={0} max={1} value={out[m] ?? 0} />
            </td>
            <td>{inst.expression.hasMorph(m) ? (out[m] ?? 0).toFixed(2) : "missing"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function AnimationPanel({ inst, snap }: P) {
  // (props appear automatically while a clip needs them; seated clips sit down into the armchair first)
  const groups = useMemo(() => {
    const g = new Map<ClipGroup, typeof inst.manifest.clips>();
    for (const c of inst.manifest.clips) {
      g.set(c.group, [...(g.get(c.group) ?? []), c]);
    }
    return [...g.entries()];
  }, [inst]);
  const missing = new Set(snap.missingClips);
  return (
    <section>
      <div className="row">
        <button onClick={() => inst.setAnimationPaused(!snap.animationPaused)}>{snap.animationPaused ? "▶ Play" : "⏸ Pause"}</button>
        <button className="danger" onClick={() => inst.stop()}>
          ■ Stop
        </button>
        <span className="muted">Playing: {snap.clip || "—"}</span>
      </div>
      {groups.map(([group, clips]) => (
        <div key={group}>
          <h3>{GROUP_LABEL[group] ?? group}</h3>
          <div className="chips">
            {clips.map((c) => (
              <button
                key={c.id}
                className={snap.clip === c.id ? "chip on" : missing.has(c.id) ? "chip missing" : "chip"}
                title={missing.has(c.id) ? "Clip not present in GLB: falls back to idle" : `${c.duration.toFixed(1)}s ${c.loop ? "loop" : "once"}`}
                onClick={() => inst.playClip(c.id)}
              >
                {c.label}
                {c.loop ? " ↻" : ""}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

export function ChatPanel({ inst, snap }: P) {
  const [text, setText] = useState("");
  const [log, setLog] = useState<{ text: string; result: string }[]>([]);
  const moments = inst.manifest.moments ?? [];
  const send = () => {
    const t = text.trim();
    if (!t) return;
    const r = inst.reactToMessage(t);
    const result =
      r.kind === "moment" ? `moment: ${moments.find((m) => m.id === r.id)?.label ?? r.id} (heard "${r.matched}")`
      : r.kind === "end" ? `moment ended (heard "${r.matched}")`
      : r.kind === "state" ? `${r.state.toLowerCase()}${r.keepMoment && snap.moment ? " (kept the moment)" : ""} (heard "${r.matched}")`
      : "no reaction (nothing matched)";
    setLog((l) => [{ text: t, result }, ...l].slice(0, 8));
    setText("");
  };
  return (
    <section>
      <h3>Conversation preview</h3>
      <p className="muted small">
        Type what a visitor (or Mini Mave) says. Topics start <b>moments</b> whose props appear only while the topic lasts. For example:
        "working on my project" brings out the laptop and armchair; "let's chill" sits him in the armchair; "done with work" ends it.
        Short cues (hi, haha, bad day, hmm, bye) trigger reactions. AI replies arrive with the website's chat backend; this panel only
        tests the character's reactions, locally.
      </p>
      <div className="row">
        <input
          className="chat-input"
          value={text}
          placeholder="e.g. I'm working on my assignment"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          aria-label="Message"
        />
        <button onClick={send}>Send</button>
      </div>
      <p className="small">
        Now: <b>{snap.state}</b>
        {snap.moment && <> · moment <b>{moments.find((m) => m.id === snap.moment)?.label}</b> <button className="chip" onClick={() => inst.endMoment()}>End moment</button></>}
      </p>
      <h3>Moments</h3>
      <div className="chips">
        {moments.map((m) => (
          <button key={m.id} className={snap.moment === m.id ? "chip on" : "chip"} onClick={() => inst.startMoment(m.id)} title={`Keywords: ${m.keywords.join(", ")}`}>
            {m.label}
          </button>
        ))}
      </div>
      {log.length > 0 && (
        <ul className="chat-log">
          {log.map((l, i) => (
            <li key={i}><span className="muted">“{l.text}”</span> → {l.result}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function StatePanel({ inst, snap }: P) {
  const [priority, setPriority] = useState<Priority>(Priority.USER);
  return (
    <section>
      <p>
        State <b>{snap.state}</b> · held at {snap.holdPriority} · clip {snap.clip || "—"}
      </p>
      {snap.lastRejection && <p className="warn">Last request: {snap.lastRejection}</p>}
      <label className="muted">
        Request priority{" "}
        <select value={priority} onChange={(e) => setPriority(Number(e.target.value) as Priority)}>
          <option value={Priority.USER}>USER (visitor action)</option>
          <option value={Priority.AUDIO}>AUDIO</option>
          <option value={Priority.CONVERSATION}>CONVERSATION (chat reaction)</option>
          <option value={Priority.AMBIENT}>AMBIENT</option>
        </select>
      </label>
      <div className="chips">
        {STATES.filter((s) => s !== "LOADING" && s !== "ERROR_FALLBACK").map((s) => (
          <button
            key={s}
            title={STATE_TABLE[s].description}
            className={snap.state === s ? "chip on" : "chip"}
            onClick={() => inst.requestState(s, priority)}
          >
            {s}
          </button>
        ))}
        <button className="chip danger" onClick={() => inst.stop()}>
          STOP (safety)
        </button>
      </div>
      <h3>Recent transitions</h3>
      <ol className="history">
        {[...inst.sm.recentHistory].slice(-8).reverse().map((h, i) => (
          <li key={i}>
            {h.previous} → <b>{h.state}</b> ({h.clip}, {Priority[h.priority]}
            {h.routedViaIdle ? ", via IDLE" : ""}){h.reason ? ` · ${h.reason}` : ""}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function AudioPanel({ inst, snap }: P) {
  const [text, setText] = useState("Arey, em chestunnav? Sarle, let's have some fun!");
  const a = snap.audio;
  const speechAvailable = typeof window !== "undefined" && "speechSynthesis" in window;
  return (
    <section>
      <p className="muted">Nothing plays until you press a button. Stop silences immediately.</p>
      <div className="row">
        <button disabled={a.state === "idle"} onClick={() => void (a.state === "paused" ? inst.audio.resume() : inst.audio.pause())}>
          {a.state === "paused" ? "▶ Resume" : "⏸ Pause"}
        </button>
        <button className="danger" disabled={a.state === "idle"} onClick={() => inst.stop()}>
          ■ Stop
        </button>
        <label className="toggle">
          <input type="checkbox" checked={a.muted} onChange={(e) => inst.audio.setMuted(e.target.checked)} /> Mute
        </label>
        <label className="vol">
          Volume
          <input type="range" min={0} max={1} step={0.05} value={a.volume} onChange={(e) => inst.audio.setVolume(Number(e.target.value))} />
        </label>
      </div>
      <h3>Original songs</h3>
      <div className="chips">
        {SONGS.map((s) => (
          <button key={s.id} className={a.id === s.id ? "chip on" : "chip"} onClick={() => void inst.playSong(s)}>
            {s.title} <span className="muted">· {s.category}</span>
          </button>
        ))}
      </div>
      {a.state !== "idle" && (
        <div className="nowplaying" aria-live="polite">
          <div>
            <b>{a.title}</b> · {a.time.toFixed(1)}s{a.duration ? ` / ${a.duration.toFixed(1)}s` : ""} · {a.state}
          </div>
          <div className="label">{a.lipSyncLabel}</div>
          {snap.caption && (
            <p className="caption">
              {snap.caption.syllables.length
                ? snap.caption.syllables.map((s, i) => (
                    <span key={i} className={i === snap.caption!.active ? "syl active" : "syl"}>
                      {s}
                    </span>
                  ))
                : snap.caption.line}
            </p>
          )}
        </div>
      )}
      <h3>Speech test (browser voice)</h3>
      {speechAvailable ? (
        <div className="row">
          <input className="text" value={text} onChange={(e) => setText(e.target.value)} aria-label="Text to speak" />
          <button onClick={() => inst.speak(text)}>Speak</button>
        </div>
      ) : (
        <p className="muted">speechSynthesis not available in this browser.</p>
      )}
    </section>
  );
}

export function StatusPanel({ inst, snap, assets }: P & { assets: Record<string, LoadProgress> }) {
  const perf = inst.perf.snapshot();
  return (
    <section>
      <h3>Assets</h3>
      <AssetList assets={assets} />
      <h3>Performance</h3>
      <table className="kv">
        <tbody>
          <tr><td>FPS</td><td>{perf.fps} ({perf.frameMs} ms)</td></tr>
          <tr><td>Draw calls</td><td>{perf.drawCalls}</td></tr>
          <tr><td>Triangles</td><td>{perf.triangles.toLocaleString()}</td></tr>
          <tr><td>Geometries / textures</td><td>{perf.geometries} / {perf.textures}</td></tr>
          {Object.entries(perf.loadTimes).map(([k, v]) => (
            <tr key={k}><td>Load: {k}</td><td>{v} ms</td></tr>
          ))}
        </tbody>
      </table>
      <h3>Contract check</h3>
      <p className={snap.missingClips.length ? "warn" : "ok"}>
        Missing clips ({snap.missingClips.length}): {snap.missingClips.join(", ") || "none"}
      </p>
      <p className={snap.missingNodes.length ? "warn" : "ok"}>
        Missing nodes ({snap.missingNodes.length}): {snap.missingNodes.join(", ") || "none"}
      </p>
      <p className="muted">
        Manifest v{inst.manifest.version} · {inst.manifest.outfits.length} outfits · {inst.manifest.clips.length} clips ·{" "}
        {inst.manifest.morphs.length} morphs · {Object.keys(inst.manifest.expressions).length} expressions
      </p>
    </section>
  );
}

export function AssetList({ assets }: { assets: Record<string, LoadProgress> }) {
  const entries = Object.values(assets);
  if (!entries.length) return <p className="muted">No assets requested yet.</p>;
  return (
    <ul className="assets">
      {entries.map((a) => (
        <li key={a.asset} className={`asset ${a.status}`}>
          <span className="dot" /> <b>{a.asset}</b> — {a.status}
          {a.status === "loading" && a.progress !== undefined ? ` ${Math.round(a.progress * 100)}%` : ""}
          {a.detail ? <div className="muted small">{a.detail}</div> : null}
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ scene (lighting + background)
export interface SceneSettings {
  key: number;
  keyAngle: number;
  fill: number;
  env: number;
  background: string;
  floor: boolean;
}
export const DEFAULT_SCENE: SceneSettings = { key: 1.4, keyAngle: 30, fill: 0.6, env: 0.5, background: "#f6efe6", floor: true };
const BACKGROUNDS: [string, string][] = [
  ["#f6efe6", "Cream"],
  ["#efe7f6", "Lavender"],
  ["#f6e4e6", "Blush"],
  ["#e9eef2", "Studio grey"],
  ["#1f2230", "Night"],
];

export function ScenePanel({ scene, onChange }: { scene: SceneSettings; onChange: (s: SceneSettings) => void }) {
  const set = (k: keyof SceneSettings, v: number | string | boolean) => onChange({ ...scene, [k]: v });
  const slider = (k: "key" | "keyAngle" | "fill" | "env", label: string, min: number, max: number, step: number) => (
    <label className="slider">
      {label} <b>{scene[k]}</b>
      <input type="range" min={min} max={max} step={step} value={scene[k]} onChange={(e) => set(k, Number(e.target.value))} />
    </label>
  );
  return (
    <section>
      <h3>Lighting</h3>
      {slider("key", "Key light", 0, 4, 0.1)}
      {slider("keyAngle", "Key angle (°)", -180, 180, 5)}
      {slider("fill", "Fill / sky", 0, 2, 0.05)}
      {slider("env", "Reflections", 0, 1.5, 0.05)}
      <h3>Background</h3>
      <div className="chips">
        {BACKGROUNDS.map(([c, label]) => (
          <button key={c} className={scene.background === c ? "chip on" : "chip"} onClick={() => set("background", c)}>
            <span className="swatch" style={{ background: c }} /> {label}
          </button>
        ))}
      </div>
      <label className="toggle">
        <input type="checkbox" checked={scene.floor} onChange={(e) => set("floor", e.target.checked)} /> Floor & shadow
      </label>
      <button onClick={() => onChange(DEFAULT_SCENE)}>Reset lighting</button>
    </section>
  );
}

// ------------------------------------------------------------------ export
export function ExportPanel({ inst }: { inst: CharacterInstance }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const download = (blob: Blob, name: string) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const exportGlb = async () => {
    setBusy(true);
    setMsg("Exporting…");
    try {
      const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
      inst.stop();
      inst.update(0);
      const glb = (await new GLTFExporter().parseAsync(inst.root, { binary: true, animations: inst.gltf.animations, onlyVisible: false })) as ArrayBuffer;
      download(new Blob([glb], { type: "model/gltf-binary" }), "minimave.glb");
      setMsg(`Exported minimave.glb (${(glb.byteLength / 1048576).toFixed(1)} MB, ${inst.gltf.animations.length} clips).`);
    } catch (e) {
      setMsg(`Export failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  const exportManifest = () => {
    download(new Blob([JSON.stringify(inst.manifest, null, 2)], { type: "application/json" }), "minimave.manifest.json");
    setMsg("Exported minimave.manifest.json (outfits, accessories, props, clips, expressions).");
  };
  return (
    <section>
      <h3>Export for the Smile website</h3>
      <p className="muted small">
        The GLB contains the model, skeleton, accessories, props and every animation clip by name. The manifest lists outfits, accessories,
        props, clip metadata and expression presets. Together they load in the main site without this lab.
      </p>
      <div className="row">
        <button disabled={busy} onClick={() => void exportGlb()}>⬇ Character GLB</button>
        <button disabled={busy} onClick={exportManifest}>⬇ Manifest JSON</button>
      </div>
      {msg && <p className="small">{msg}</p>}
    </section>
  );
}
