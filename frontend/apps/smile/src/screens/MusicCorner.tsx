import { useMemo, useState } from "react";
import { SONGS } from "@smile/character-engine";
import { Stage, reactToPart } from "../character/Stage";
import { useMave } from "../character/MaveProvider";
import { setPrefs, usePrefs } from "../lib/prefs";
import { track } from "../lib/analytics";
import { navigate } from "../lib/router";
import { Icon } from "../ui/Icon";

const JINGLES = [
  { id: "telugish_chai", title: "Chai & Chill (Telugish)", mood: "Silly", duration: "0:24", lyrics: "Arrey chai taagudham, tension vadiley,\nSmile chesthe chaalu, today is okay! ☕🎶" },
  { id: "goodnight_lullaby", title: "Slow Night Lullaby", mood: "Night", duration: "0:30", lyrics: "Stars are quiet, phone goes down,\nBest rest in the whole wide town. 🌙" },
  { id: "hype_jingle", title: "Mini Mave Hype Beat", mood: "Happy", duration: "0:20", lyrics: "Step one, breathe! Step two, grin!\nWhatever happens, you're gonna win! ✨" },
  { id: "encouragement_hum", title: "Gentle Encouragement Hum", mood: "Thoughtful", duration: "0:28", lyrics: "Hmm-mmm-hmm… one tiny step at a time,\nNo rush to finish the climb. 🌿" },
];

const MOOD_FILTERS = [
  { id: "All", label: "All" },
  { id: "Happy", label: "😊 Happy" },
  { id: "Night", label: "🌙 Night" },
  { id: "Thoughtful", label: "💭 Thoughtful" },
  { id: "Silly", label: "😜 Silly" },
] as const;

export function MusicCorner() {
  const { instance, controller, snapshot } = useMave();
  const prefs = usePrefs();
  const [mood, setMood] = useState("All");
  const [nowTitle, setNowTitle] = useState(SONGS[0]?.title ?? "Original Song");
  const [nowSub, setNowSub] = useState("by Mini Mave · Original");
  const [activeLyrics, setActiveLyrics] = useState<string | null>(null);
  const [favSongs, setFavSongs] = useState<string[]>([]);

  const playNotes = () => {
    try {
      const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const notes = [523.25, 587.33, 659.25, 783.99, 659.25];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.06, ctx.currentTime + i * 0.18);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.18 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.18);
        osc.stop(ctx.currentTime + i * 0.18 + 0.24);
      });
    } catch {
      /* AudioContext unavailable */
    }
  };

  const filteredJingles = useMemo(
    () => (mood === "All" ? JINGLES : JINGLES.filter((j) => j.mood === mood)),
    [mood],
  );
  const playing = snapshot && snapshot.audio.state !== "idle";

  const playSong = (s: (typeof SONGS)[number]) => {
    setNowTitle(s.title);
    setNowSub(`by Mini Mave · ${s.category} · ${s.bpm} bpm`);
    setActiveLyrics(null);
    if (!prefs.sound) setPrefs({ sound: true });
    if (instance) {
      void instance.audio.playSong(s);
      controller?.playAnimation("sing_gesture", { forMs: 8000 });
    } else {
      playNotes();
    }
    track("song_played", { song: s.id });
  };

  return (
    <div className="page music">
      <header className="page-hero">
        <p className="eyebrow">Music Corner ♫</p>
        <h1 className="display">Music Corner ♫</h1>
        <p className="lede">Some original songs, silly jingles, and music for every mood.</p>
      </header>

      <div className="music-studio">
        {/* Left: Now Playing + Choose a mood */}
        <div className="studio-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong className="serif" style={{ fontSize: "1.1em" }}>{nowTitle}</strong>
            <span className="pill soft">{playing ? "Playing now ♫" : "Ready"}</span>
          </div>
          <p className="muted small" style={{ margin: 0 }}>{nowSub}</p>
          <div className="row tight" style={{ justifyContent: "center", gap: 10, padding: "8px 0" }}>
            <button
              type="button"
              className="btn small"
              onClick={() => {
                const pick = SONGS[Math.floor(Math.random() * SONGS.length)];
                if (pick) playSong(pick);
              }}
            >
              🔀 Shuffle
            </button>
            {playing ? (
              <button type="button" className="btn small primary" onClick={() => { instance?.audio.stop(); track("song_stopped"); }}>
                <Icon name="stop" size={16} /> Stop
              </button>
            ) : (
              <button type="button" className="btn small primary" onClick={() => SONGS[0] && playSong(SONGS[0])}>
                ▶ Play
              </button>
            )}
            <button
              type="button"
              className="btn small ghost"
              onClick={() => {
                const next = !prefs.sound;
                setPrefs({ sound: next });
                if (!next) instance?.audio.stop();
              }}
            >
              <Icon name={prefs.sound ? "soundOn" : "soundOff"} size={16} />
            </button>
          </div>
          {activeLyrics && (
            <p className="callout serif fade-in" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{activeLyrics}</p>
          )}
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
            <div style={{ fontWeight: 600, fontSize: "0.88rem", marginBottom: 8 }}>Choose a mood ♡</div>
            <div className="chips">
              {MOOD_FILTERS.map((m) => (
                <button key={m.id} type="button" className={mood === m.id ? "chip on" : "chip"} onClick={() => setMood(m.id)}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Center: Live from Mini Mave's Corner */}
        <div className="studio-center env-cafe" style={{ minHeight: 380 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", zIndex: 2 }}>
            <span className="pill soft">● Live from Mini Mave's Corner ♡</span>
          </div>
          <div className="studio-stage-box" style={{ minHeight: 300 }}>
            <Stage framing="upper" onPart={(p) => controller && reactToPart(p, instance, (c) => controller.playAnimation(c))} />
          </div>
          <div className="studio-dock">
            <button
              type="button"
              className="dock-pill"
              onClick={() => setFavSongs((f) => (f.includes(nowTitle) ? f : [...f, nowTitle]))}
            >
              {favSongs.includes(nowTitle) ? "❤️ Saved" : "🤍 Save to Favorites"}
            </button>
            <button type="button" className="dock-pill" onClick={() => controller?.playAnimation("dance_happy", { forMs: 7000 })}>
              💃 Dance along
            </button>
          </div>
        </div>

        {/* Right: My Songs + Jingles */}
        <div className="studio-panel">
          <div style={{ fontWeight: 600 }}>🎶 My Songs</div>
          <div className="stack" style={{ gap: 8 }}>
            {SONGS.map((s) => (
              <button
                key={s.id}
                type="button"
                className="callout"
                style={{ textAlign: "left", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px" }}
                onClick={() => playSong(s)}
              >
                <span>
                  <strong style={{ display: "block", fontSize: "0.92rem" }}>{s.title}</strong>
                  <span className="muted small">{s.category} · {s.bpm} bpm</span>
                </span>
                <span>▶</span>
              </button>
            ))}
            {filteredJingles.map((j) => (
              <button
                key={j.id}
                type="button"
                className="callout"
                style={{ textAlign: "left", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px" }}
                onClick={() => {
                  setNowTitle(j.title);
                  setNowSub(`by Mini Mave · ${j.mood} Jingle`);
                  setActiveLyrics(j.lyrics);
                  if (!prefs.sound) setPrefs({ sound: true });
                  playNotes();
                  controller?.playAnimation("sing_gesture", { forMs: 5000 });
                  track("song_played", { song: j.id });
                }}
              >
                <span>
                  <strong style={{ display: "block", fontSize: "0.92rem" }}>{j.title}</strong>
                  <span className="muted small">{j.mood} · {j.duration}</span>
                </span>
                <span>🎶</span>
              </button>
            ))}
          </div>
          <button type="button" className="btn small blush" onClick={() => navigate("/mave/chat")}>
            Request a Song ♫
          </button>
        </div>
      </div>
    </div>
  );
}
