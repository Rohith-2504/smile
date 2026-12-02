import { useMusic } from "../lib/musicContext";
import { navigate } from "../lib/router";
import { Icon } from "./Icon";

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export function MiniPlayer() {
  const {
    current,
    playing,
    currentTime,
    duration,
    shuffle,
    repeat,
    favorites,
    togglePlay,
    next,
    prev,
    toggleShuffle,
    toggleRepeat,
    toggleFavorite,
    closePlayer,
  } = useMusic();
  if (!current) return null;
  const isFav = favorites.includes(current.id);
  const total = duration > 0 ? duration : current.durationSec;

  return (
    <aside className="mini-player" aria-label="Music mini-player">
      <div className="mini-player-info" onClick={() => navigate("/music")} style={{ cursor: "pointer" }}>
        <div className="mini-art" style={{ background: current.accent }}>
          {current.source === "telugu" ? "🎵" : "🎶"}
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="mini-title">{current.title}</div>
          <div className="muted small" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {current.mood} · {fmtTime(currentTime)} / {fmtTime(total)}
          </div>
        </div>
      </div>
      <div className="mini-controls">
        <button type="button" className={shuffle ? "icon-btn on" : "icon-btn"} onClick={toggleShuffle} aria-label="Shuffle">
          <Icon name="shuffle" size={15} />
        </button>
        <button type="button" className="icon-btn" onClick={prev} aria-label="Previous track">
          <Icon name="prev" size={16} />
        </button>
        <button type="button" className="btn small primary" onClick={togglePlay} aria-label={playing ? "Pause" : "Play"}>
          {playing ? "Pause" : "Play"}
        </button>
        <button type="button" className="icon-btn" onClick={next} aria-label="Next track">
          <Icon name="forward" size={16} />
        </button>
        <button type="button" className={repeat ? "icon-btn on" : "icon-btn"} onClick={toggleRepeat} aria-label="Repeat">
          🔁
        </button>
        <button type="button" className={isFav ? "icon-btn on" : "icon-btn"} onClick={() => toggleFavorite(current.id)} aria-label="Favorite">
          <Icon name="heart" size={15} filled={isFav} />
        </button>
        <button type="button" className="icon-btn" onClick={closePlayer} aria-label="Close player">
          <Icon name="close" size={15} />
        </button>
      </div>
    </aside>
  );
}
