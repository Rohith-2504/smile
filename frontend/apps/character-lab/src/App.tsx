import { useState } from "react";
import { Viewport, type CameraPreset } from "./components/Viewport";
import {
  AccessoriesPanel,
  AnimationPanel,
  AssetList,
  AudioPanel,
  ChatPanel,
  DEFAULT_SCENE,
  ExportPanel,
  ExpressionPanel,
  ScenePanel,
  SettingsPanel,
  StatePanel,
  type SceneSettings,
  StatusPanel,
  WardrobePanel,
} from "./components/Panels";
import { MANIFEST_URL, useCharacter } from "./useCharacter";

const TABS = ["Chat", "Animations", "Expressions", "Wardrobe", "Accessories", "Scene", "Settings", "Audio", "State", "Status", "Export"] as const;
type Tab = (typeof TABS)[number];

const CAMERA_BUTTONS: [CameraPreset, string][] = [
  ["full", "Full body"],
  ["face", "Face"],
  ["threeQuarter", "¾ body"],
  ["upper", "Upper body"],
  ["front", "Front"],
  ["back", "Back"],
  ["left", "Left"],
  ["right", "Right"],
  ["turntable", "360°"],
];

export function App() {
  const lab = useCharacter();
  const [tab, setTab] = useState<Tab>("Chat");
  const [preset, setPreset] = useState<CameraPreset>("full");
  const [nonce, setNonce] = useState(0);
  const [scene, setScene] = useState<SceneSettings>(DEFAULT_SCENE);
  const { instance: inst, snapshot: snap } = lab;

  const camera = (p: CameraPreset) => {
    setPreset(p);
    setNonce((n) => n + 1);
  };
  const reset = () => {
    if (!inst) return;
    inst.stop();
    inst.setOutfit(inst.manifest.defaultOutfit);
    for (const a of inst.manifest.accessories) inst.setAccessory(a.id, Boolean(a.default));
    for (const p of inst.manifest.props) inst.setProp(p.id, false);
    inst.setExpressionOverride(null);
    setScene(DEFAULT_SCENE);
    camera("full");
  };

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="flower" aria-hidden>
            ✿
          </span>{" "}
          Mini Mave <span className="muted">Character Lab</span>
        </div>
        <div className="top-right">
          {snap && <span className="badge">{snap.state}</span>}
          {inst && (
            <button onClick={reset} aria-label="Reset character, camera and lighting">
              ↺ Reset
            </button>
          )}
          {inst && (
            <button className="danger" onClick={() => inst.stop()} aria-label="Stop everything">
              ■ Stop all
            </button>
          )}
        </div>
      </header>

      <main className="layout">
        <div className="viewport">
          {/* camera bar sits above the 3D view (never over the character) */}
          <div className="viewbar">
            {inst && snap ? (
              <>
                <PerfHud inst={inst} />
                <div className="cam-buttons" role="group" aria-label="Camera">
                  {CAMERA_BUTTONS.map(([p, label]) => (
                    <button key={p} className={preset === p ? "on" : ""} aria-pressed={preset === p} onClick={() => camera(p)}>
                      {label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <span className="muted small">Loading…</span>
            )}
          </div>
          <div className="stage">
            <Viewport instance={inst} preset={preset} presetNonce={nonce} scene={scene} />
            {lab.phase !== "ready" && <Overlay phase={lab.phase} message={lab.message} onRetry={lab.reload} assets={lab.assets} />}
            {inst && snap?.caption && snap.audio.state !== "idle" && <div className="subtitle">{snap.caption.line}</div>}
          </div>
        </div>

        <aside className="panel">
          <nav className="tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "tab on" : "tab"} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </nav>
          <div className="panel-body">
            {!inst || !snap ? (
              <section>
                <p className="muted">Controls become available once the character has loaded.</p>
                <AssetList assets={lab.assets} />
              </section>
            ) : (
              <>
                {tab === "Wardrobe" && <WardrobePanel inst={inst} snap={snap} />}
                {tab === "Accessories" && <AccessoriesPanel inst={inst} snap={snap} />}
                {tab === "Settings" && <SettingsPanel inst={inst} snap={snap} />}
                {tab === "Expressions" && <ExpressionPanel inst={inst} snap={snap} />}
                {tab === "Animations" && <AnimationPanel inst={inst} snap={snap} />}
                {tab === "Chat" && <ChatPanel inst={inst} snap={snap} />}
                {tab === "State" && <StatePanel inst={inst} snap={snap} />}
                {tab === "Audio" && <AudioPanel inst={inst} snap={snap} />}
                {tab === "Status" && <StatusPanel inst={inst} snap={snap} assets={lab.assets} />}
                {tab === "Scene" && <ScenePanel scene={scene} onChange={setScene} />}
                {tab === "Export" && <ExportPanel inst={inst} />}
              </>
            )}
            {inst && snap && (
              <footer className="settings">
                <label className="toggle">
                  <input type="checkbox" checked={snap.reducedMotion} onChange={(e) => inst.setReducedMotion(e.target.checked)} />
                  Reduced motion
                </label>
              </footer>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}

function Overlay({
  phase,
  message,
  onRetry,
  assets,
}: {
  phase: string;
  message: string;
  onRetry: () => void;
  assets: Record<string, import("@smile/character-engine").LoadProgress>;
}) {
  if (phase === "loading") {
    return (
      <div className="overlay">
        <div className="card">
          <div className="spinner" aria-hidden />
          <p>Loading Mini Mave…</p>
          <AssetList assets={assets} />
        </div>
      </div>
    );
  }
  return (
    <div className="overlay">
      <div className="card">
        <h2>{phase === "missing" ? "Character assets not built yet" : "Couldn't load the character"}</h2>
        <p className="muted small">{message}</p>
        {phase === "missing" && (
          <p className="small">
            Expected <code>{MANIFEST_URL}</code> and the GLB it lists. Build it with <code>character/scripts/build_matt.py</code> (Blender) and <code>character/tools/gltf.mjs optimize</code> into{" "}
            <code>frontend/apps/character-lab/public/assets/character/matt/</code>. This lab never substitutes a placeholder model.
          </p>
        )}
        <button onClick={onRetry}>Retry</button>
      </div>
    </div>
  );
}

function PerfHud({ inst }: { inst: import("@smile/character-engine").CharacterInstance }) {
  const p = inst.perf.snapshot();
  return (
    <div className="hud" aria-label="Performance">
      {p.fps} fps · {p.drawCalls} calls · {(p.triangles / 1000).toFixed(1)}k tris
    </div>
  );
}
