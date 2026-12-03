import { useEffect, useMemo, useState } from "react";
import { Stage, reactToPart } from "../character/Stage";
import { useMave } from "../character/MaveProvider";
import { useExperience } from "../lib/experience";
import {
  ALL_TRACKS,
  ORIGINAL_TRACKS,
  TELUGU_CATEGORIES,
  TELUGU_TRACKS,
  useMusic,
  type LocalTrack,
} from "../lib/musicContext";
import { track } from "../lib/analytics";
import { navigate } from "../lib/router";
import { Icon } from "../ui/Icon";

const PLAYLISTS = [
  { id: "rainy", title: "Rainy Chai & Melodies", mood: "Calm & Melodic", cats: ["Telugu Melodies", "Peaceful & Acoustic"] },
  { id: "hype", title: "Feel-Good & Festive", mood: "Upbeat", cats: ["Happy & Feel-Good"] },
  { id: "midnight", title: "Late Night & Sleep", mood: "Quiet & Soft", cats: ["Late Night Telugu"] },
  { id: "originals", title: "Mini Mave Originals", mood: "Smile Studio", cats: ["Mini Mave Original"] },
];

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export function MusicCorner() {
  const { instance, controller } = useMave();
  const { environment } = useExperience();
  const {
    current,
    playing,
    currentTime,
    duration,
    volume,
    audioError,
    shuffle,
    repeat,
    danceSync,
    favorites,
    recent,
    playTrack,
    togglePlay,
    seek,
    setVolume,
    next,
    prev,
    toggleShuffle,
    toggleRepeat,
    toggleDanceSync,
    toggleFavorite,
  } = useMusic();

  const [category, setCategory] = useState<string>("All");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"browse" | "favorites" | "recent" | "playlists">("browse");
  const [activePlaylist, setActivePlaylist] = useState<string | null>(null);

  // Sync Mini Mave reaction when playing local audio
  useEffect(() => {
    if (!playing || !current || !controller) return;
    if (danceSync) {
      const clip =
        current.category === "Happy & Feel-Good" || current.mood.includes("Bouncy")
          ? "dance_happy"
          : "sing_gesture";
      controller.playAnimation(clip, { forMs: 8000 });
    }
  }, [playing, current?.id, danceSync, controller]);

  const filterTracks = (list: LocalTrack[]) => {
    let base = list;
    if (viewMode === "favorites") base = ALL_TRACKS.filter((t) => favorites.includes(t.id));
    else if (viewMode === "recent")
      base = recent.map((id) => ALL_TRACKS.find((t) => t.id === id)).filter(Boolean) as LocalTrack[];
    else if (activePlaylist) {
      const pl = PLAYLISTS.find((p) => p.id === activePlaylist);
      if (pl) base = ALL_TRACKS.filter((t) => pl.cats.includes(t.category));
    } else if (category !== "All") {
      base = list.filter((t) => t.category === category);
    }
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((t) =>
      `${t.title} ${t.subtitle} ${t.artist} ${t.mood} ${t.category} ${t.description}`.toLowerCase().includes(q),
    );
  };

  const teluguList = useMemo(
    () => filterTracks(TELUGU_TRACKS),
    [category, search, viewMode, activePlaylist, favorites, recent],
  );
  const originalList = useMemo(
    () => filterTracks(ORIGINAL_TRACKS),
    [category, search, viewMode, activePlaylist, favorites, recent],
  );

  const start = (t: LocalTrack) => {
    playTrack(t);
    track("song_played", { song: t.id });
  };

  const effectiveDuration = duration > 0 ? duration : current?.durationSec || 1;

  return (
    <div className="page music">
      <header className="page-hero">
        <p className="eyebrow">Music Corner ♫</p>
        <h1 className="display">Telugu-inspired melodies &amp; Mini Mave originals.</h1>
        <p className="lede">
          100% locally hosted Smile Studio tracks — instant playback with zero ads, zero external embeds, and Mini Mave dance sync.
        </p>
      </header>

      {/* Search + View Switcher */}
      <div
        className="row"
        style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}
      >
        <div className="chips">
          <button
            type="button"
            className={viewMode === "browse" && !activePlaylist ? "chip on" : "chip"}
            onClick={() => {
              setViewMode("browse");
              setActivePlaylist(null);
            }}
          >
            All Music
          </button>
          <button
            type="button"
            className={viewMode === "playlists" ? "chip on" : "chip"}
            onClick={() => {
              setViewMode("playlists");
              setActivePlaylist(null);
            }}
          >
            Mood Playlists
          </button>
          <button
            type="button"
            className={viewMode === "favorites" ? "chip on" : "chip"}
            onClick={() => {
              setViewMode("favorites");
              setActivePlaylist(null);
            }}
          >
            ❤️ Favorites ({favorites.length})
          </button>
          <button
            type="button"
            className={viewMode === "recent" ? "chip on" : "chip"}
            onClick={() => {
              setViewMode("recent");
              setActivePlaylist(null);
            }}
          >
            🕒 Recently Played ({recent.length})
          </button>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search track, mood, or style…"
          aria-label="Search local music library"
          style={{
            padding: "8px 14px",
            borderRadius: 999,
            border: "1px solid var(--line)",
            background: "var(--card)",
            minWidth: 240,
            flex: "0 1 300px",
          }}
        />
      </div>

      {/* Category Pills */}
      {viewMode === "browse" && !activePlaylist && (
        <div className="chips" style={{ marginBottom: 18 }}>
          <button type="button" className={category === "All" ? "chip on" : "chip"} onClick={() => setCategory("All")}>
            All Categories
          </button>
          {TELUGU_CATEGORIES.map((c) => (
            <button key={c} type="button" className={category === c ? "chip on" : "chip"} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
          <button
            type="button"
            className={category === "Mini Mave Original" ? "chip on" : "chip"}
            onClick={() => setCategory("Mini Mave Original")}
          >
            Mini Mave Originals
          </button>
        </div>
      )}

      {/* Mood Playlists View */}
      {viewMode === "playlists" && !activePlaylist && (
        <div className="mosaic" style={{ marginBottom: 22 }}>
          {PLAYLISTS.map((pl) => (
            <button
              key={pl.id}
              type="button"
              className="tile tone-lavender"
              style={{ textAlign: "left" }}
              onClick={() => {
                setActivePlaylist(pl.id);
                setViewMode("browse");
              }}
            >
              <span className="tile-icon">🎧</span>
              <span className="tile-title">{pl.title}</span>
              <span className="tile-text">
                {pl.mood} · {ALL_TRACKS.filter((t) => pl.cats.includes(t.category)).length} tracks
              </span>
            </button>
          ))}
        </div>
      )}

      {activePlaylist && (
        <div className="callout" style={{ marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>
            Playlist: <strong>{PLAYLISTS.find((p) => p.id === activePlaylist)?.title}</strong>
          </span>
          <button type="button" className="btn small ghost" onClick={() => setActivePlaylist(null)}>
            Back to all
          </button>
        </div>
      )}

      <div className="music-studio">
        {/* Left: Now Playing + Local Audio Controls */}
        <div className="studio-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong className="serif" style={{ fontSize: "1.1em" }}>
              {current ? current.title : "Pick a track"}
            </strong>
            <span className="pill soft">{playing ? "Playing ♫" : current ? "Paused" : "Idle"}</span>
          </div>
          {current ? (
            <>
              <div style={{ borderRadius: 16, padding: 14, background: current.accent, border: "1px solid var(--line)" }}>
                <div style={{ fontWeight: 600 }}>{current.subtitle}</div>
                <div className="muted small">
                  {current.artist} · {current.mood}
                </div>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {current.description}
                </div>
              </div>

              {audioError && (
                <div className="callout small" role="alert">
                  {audioError}
                </div>
              )}

              {/* Seek Bar */}
              <div style={{ display: "grid", gap: 4 }}>
                <input
                  type="range"
                  min={0}
                  max={effectiveDuration}
                  step={0.1}
                  value={Math.min(currentTime, effectiveDuration)}
                  onChange={(e) => seek(Number(e.target.value))}
                  aria-label="Seek track position"
                  style={{ width: "100%", accentColor: "var(--rose)" }}
                />
                <div style={{ display: "flex", justifyContent: "space-between" }} className="muted small">
                  <span>{fmtTime(currentTime)}</span>
                  <span>{fmtTime(effectiveDuration)}</span>
                </div>
              </div>

              {/* Transport Controls */}
              <div className="row tight" style={{ justifyContent: "center", gap: 8, paddingTop: 4 }}>
                <button
                  type="button"
                  className={shuffle ? "icon-btn on" : "icon-btn"}
                  onClick={toggleShuffle}
                  aria-label="Shuffle"
                >
                  <Icon name="shuffle" size={16} />
                </button>
                <button type="button" className="icon-btn" onClick={prev} aria-label="Previous">
                  <Icon name="prev" size={16} />
                </button>
                <button type="button" className="btn small primary" onClick={togglePlay}>
                  {playing ? "Pause" : "Play"}
                </button>
                <button type="button" className="icon-btn" onClick={next} aria-label="Next">
                  <Icon name="forward" size={16} />
                </button>
                <button
                  type="button"
                  className={repeat ? "icon-btn on" : "icon-btn"}
                  onClick={toggleRepeat}
                  aria-label="Repeat"
                >
                  🔁
                </button>
                <button
                  type="button"
                  className={favorites.includes(current.id) ? "icon-btn on" : "icon-btn"}
                  onClick={() => toggleFavorite(current.id)}
                  aria-label="Favorite"
                >
                  <Icon name="heart" size={16} filled={favorites.includes(current.id)} />
                </button>
              </div>

              {/* Volume */}
              <label style={{ display: "flex", alignItems: "center", gap: 8 }} className="small muted">
                <span>🔊</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  aria-label="Volume"
                  style={{ flex: 1, accentColor: "var(--rose)" }}
                />
                <span>{Math.round(volume * 100)}%</span>
              </label>
            </>
          ) : (
            <p className="muted small">Select any Telugu-inspired melody or Mini Mave original from the library.</p>
          )}
          <label className="toggle small">
            <input type="checkbox" checked={danceSync} onChange={toggleDanceSync} />
            Sync Mini Mave dance/singing reactions
          </label>
        </div>

        {/* Center: Live Mini Mave Stage */}
        <div className="studio-center env-cafe" style={{ minHeight: 400 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", zIndex: 2 }}>
            <span className="pill soft">● Mini Mave's Music Corner ♡</span>
          </div>
          <div className="studio-stage-box" style={{ minHeight: 310 }}>
            <Stage framing="full" environment={environment} onPart={(p) => controller && reactToPart(p, instance, (c) => controller.playAnimation(c))} />
          </div>
          <div className="studio-dock">
            <button type="button" className="dock-pill" onClick={() => controller?.playAnimation("dance_happy", { forMs: 7000 })}>
              💃 Dance
            </button>
            <button type="button" className="dock-pill blush" onClick={() => navigate("/mave/chat")}>
              Request a Song ♫
            </button>
          </div>
        </div>

        {/* Right: Separated Local Libraries */}
        <div className="studio-panel" style={{ maxHeight: 620, overflowY: "auto" }}>
          {viewMode === "favorites" || viewMode === "recent" ? (
            <>
              <div style={{ fontWeight: 600 }}>{viewMode === "favorites" ? "❤️ Favorites" : "🕒 Recently Played"}</div>
              {teluguList.length === 0 && originalList.length === 0 ? (
                <p className="muted small">Nothing here yet.</p>
              ) : (
                <div className="stack" style={{ gap: 8 }}>
                  {ALL_TRACKS.filter((t) =>
                    viewMode === "favorites" ? favorites.includes(t.id) : recent.includes(t.id),
                  ).map((t) => (
                    <TrackRow
                      key={t.id}
                      t={t}
                      active={current?.id === t.id}
                      fav={favorites.includes(t.id)}
                      onPlay={() => start(t)}
                      onFav={() => toggleFavorite(t.id)}
                    />
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div style={{ fontWeight: 600 }}>🎵 Telugu-Inspired Melodies (Local)</div>
              <div className="stack" style={{ gap: 8 }}>
                {teluguList.length === 0 ? (
                  <p className="muted small">No matching Telugu tracks.</p>
                ) : (
                  teluguList.map((t) => (
                    <TrackRow
                      key={t.id}
                      t={t}
                      active={current?.id === t.id}
                      fav={favorites.includes(t.id)}
                      onPlay={() => start(t)}
                      onFav={() => toggleFavorite(t.id)}
                    />
                  ))
                )}
              </div>
              <div style={{ fontWeight: 600, marginTop: 10 }}>🎶 Mini Mave Originals &amp; Instrumentals</div>
              <div className="stack" style={{ gap: 8 }}>
                {originalList.length === 0 ? (
                  <p className="muted small">No matching original tracks.</p>
                ) : (
                  originalList.map((t) => (
                    <TrackRow
                      key={t.id}
                      t={t}
                      active={current?.id === t.id}
                      fav={favorites.includes(t.id)}
                      onPlay={() => start(t)}
                      onFav={() => toggleFavorite(t.id)}
                    />
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function TrackRow({
  t,
  active,
  fav,
  onPlay,
  onFav,
}: {
  t: LocalTrack;
  active: boolean;
  fav: boolean;
  onPlay: () => void;
  onFav: () => void;
}) {
  return (
    <div
      className="callout"
      style={{
        padding: "8px 10px",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 8,
        borderColor: active ? "var(--rose)" : undefined,
        background: active ? "var(--rose-wash)" : undefined,
      }}
    >
      <button
        type="button"
        onClick={onPlay}
        style={{ background: "none", border: 0, textAlign: "left", cursor: "pointer", flex: 1, minWidth: 0, padding: 0 }}
      >
        <strong style={{ display: "block", fontSize: "0.9rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {t.title}
        </strong>
        <span className="muted small" style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {t.mood} · {t.duration}
        </span>
      </button>
      <button type="button" className={fav ? "icon-btn on" : "icon-btn"} onClick={onFav} aria-label="Toggle favorite">
        <Icon name="heart" size={14} filled={fav} />
      </button>
    </div>
  );
}
