import { useEffect, useMemo, useState, type FormEvent } from "react";
import { SONGS } from "@smile/character-engine";
import { Stage, reactToPart } from "../character/Stage";
import { useMave } from "../character/MaveProvider";
import { useExperience } from "../lib/experience";
import { CollectionBrowser } from "../ui/CollectionBrowser";
import { setPrefs, usePrefs } from "../lib/prefs";
import {
  ALL_TRACKS,
  ORIGINAL_TRACKS,
  TELUGU_CATEGORIES,
  TELUGU_TRACKS,
  FEATURED_SONGS,
  useMusic,
  type LocalTrack,
} from "../lib/musicContext";
import { track } from "../lib/analytics";
import { navigate } from "../lib/router";
import { Icon } from "../ui/Icon";
import { YOUTUBE_SONGS, youtubeEmbedUrl } from "../lib/youtubeTracks";
import { api, type YouTubeResult } from "../lib/api";

const PLAYLISTS = [
  { id: "classics", title: "Telugu Golden Classics", mood: "1935–1957", cats: ["Telugu Classics"] },
  { id: "regional", title: "Kannada & Hindi Songs", mood: "Folk & Devotional", cats: ["Kannada Songs", "Hindi Songs"] },
  { id: "rainy", title: "Rainy Chai & Melodies", mood: "Calm & Melodic", cats: ["Telugu Melodies", "Peaceful & Acoustic"] },
  { id: "hype", title: "Feel-Good & Festive", mood: "Upbeat", cats: ["Happy & Feel-Good"] },
  { id: "midnight", title: "Late Night & Sleep", mood: "Quiet & Soft", cats: ["Late Night Telugu"] },
  { id: "originals", title: "Boss Originals", mood: "Smile Studio", cats: ["Boss Original"] },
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
  const prefs = usePrefs();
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
  // The YouTube player shows one video at a time: a "Songs we love" card or a search result.
  const [yt, setYt] = useState<{ key: string; videoId: string; title: string; detail: string } | null>(null);
  const ytSong = yt?.key ?? null;
  const setYtSong = (id: string | null) => {
    if (!id) return setYt(null);
    const song = YOUTUBE_SONGS.find((x) => x.id === id);
    if (song) setYt({ key: song.id, videoId: song.youtubeId, title: song.title, detail: `${song.subtitle} · official video by ${song.channel}` });
  };
  const playYouTube = (id: string) => {
    if (playing) togglePlay(); // one song at a time: pause the local player
    setYtSong(id);
    track("song_played", { song: id, via: "youtube" });
  };
  const playResult = (r: YouTubeResult) => {
    if (playing) togglePlay();
    setYt({ key: `search:${r.videoId}`, videoId: r.videoId, title: r.title, detail: `${r.official ? "Official upload · " : ""}${r.channel}` });
    track("song_played", { song: r.videoId, via: "youtube-search" });
  };
  // Starting a local song closes the YouTube player.
  useEffect(() => {
    if (playing) setYt(null);
  }, [playing]);

  // Search YouTube and play the best match straight away (official label uploads are ranked first by the API).
  const [ytQuery, setYtQuery] = useState("");
  const [ytResults, setYtResults] = useState<YouTubeResult[]>([]);
  const [ytBusy, setYtBusy] = useState(false);
  const [ytError, setYtError] = useState("");
  const searchYouTube = async (e: FormEvent) => {
    e.preventDefault();
    const q = ytQuery.trim();
    if (!q || ytBusy) return;
    setYtBusy(true);
    setYtError("");
    try {
      const { items } = await api.youtubeSearch(q);
      setYtResults(items);
      if (items[0]) playResult(items[0]);
      else setYtError(`No playable songs found for "${q}".`);
    } catch (err) {
      setYtResults([]);
      setYtError((err as Error).message || "Search isn't working right now.");
    } finally {
      setYtBusy(false);
    }
  };

  // Synchronize Mini Mave singing lip-sync, expressions, and rhythmic movement during local track playback
  useEffect(() => {
    if (!instance || !controller) return;
    if (!playing || !current || !danceSync) {
      instance.driveExternalMusicSync(false, 0, 0);
      return;
    }
    const lyricsHint = `${current.title} ${current.mood} la la na na saa ri ga ma`;
    instance.driveExternalMusicSync(true, currentTime, duration || current.durationSec, lyricsHint);
  }, [playing, current?.id, currentTime, duration, danceSync, instance, controller]);

  useEffect(() => {
    if (!playing || !current || !controller || !danceSync) return;
    const isUpbeat = current.category === "Happy & Feel-Good" || /bouncy|festive|sunny/i.test(current.mood);
    const clip = isUpbeat ? "dance_sing_along" : "sing_gesture";
    controller.playAnimation(clip, { forMs: 14_000 });
    return () => {
      instance?.driveExternalMusicSync(false, 0, 0);
    };
  }, [playing, current?.id, danceSync, controller, instance]);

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
        <p className="eyebrow">Music Corner</p>
        <h1 className="display">Songs across Telugu, Kannada &amp; Hindi.</h1>
        <p className="lede">
          Golden-era Telugu film songs, Kannada and Hindi songs, and Smile Studio tracks, with Boss dance &amp; singing sync.
        </p>
      </header>

      <div className="music-toolbar">
        <div className="chips" role="tablist" aria-label="Music library views">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "browse" && !activePlaylist}
            className={viewMode === "browse" && !activePlaylist ? "chip on" : "chip"}
            onClick={() => {
              setViewMode("browse");
              setActivePlaylist(null);
            }}
          >
            <Icon name="music" size={14} /> All Music
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "playlists"}
            className={viewMode === "playlists" ? "chip on" : "chip"}
            onClick={() => {
              setViewMode("playlists");
              setActivePlaylist(null);
            }}
          >
            <Icon name="headphones" size={14} /> Mood Playlists
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "favorites"}
            className={viewMode === "favorites" ? "chip on" : "chip"}
            onClick={() => {
              setViewMode("favorites");
              setActivePlaylist(null);
            }}
          >
            <Icon name="heart" size={14} filled={viewMode === "favorites"} /> Favorites ({favorites.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "recent"}
            className={viewMode === "recent" ? "chip on" : "chip"}
            onClick={() => {
              setViewMode("recent");
              setActivePlaylist(null);
            }}
          >
            <Icon name="clock" size={14} /> Recently Played ({recent.length})
          </button>
        </div>
        <input
          type="search"
          className="music-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search track, mood, or style…"
          aria-label="Search local music library"
        />
      </div>

      <section className="music-added-section" aria-labelledby="music-yt-title">
        <div className="music-added-heading">
          <div><p className="eyebrow">Film favourites</p><h2 id="music-yt-title" className="serif">Songs we love</h2></div>
          <span className="muted small">{YOUTUBE_SONGS.length} songs · official videos on YouTube</span>
        </div>
        <form className="music-yt-search" role="search" onSubmit={searchYouTube}>
          <Icon name="search" size={16} />
          <input
            type="search"
            value={ytQuery}
            onChange={(e) => setYtQuery(e.target.value)}
            placeholder="Search any song on YouTube and it plays right away"
            aria-label="Search YouTube for a song"
            maxLength={100}
          />
          <button type="submit" className="btn small" disabled={ytBusy || !ytQuery.trim()}>
            {ytBusy ? "Searching…" : "Play"}
          </button>
        </form>
        {ytError && <p className="muted small music-yt-error" role="status">{ytError}</p>}
        {yt && (
          <div className="music-yt-player">
            <div className="music-yt-frame">
              <iframe
                key={yt.videoId}
                src={youtubeEmbedUrl(yt.videoId)}
                title={`${yt.title} on YouTube`}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
            <div className="music-yt-meta">
              <div><strong>{yt.title}</strong><span className="muted small">{yt.detail}</span></div>
              <button type="button" className="btn small" onClick={() => setYt(null)} aria-label="Close video player">
                <Icon name="close" size={14} /> Close
              </button>
            </div>
          </div>
        )}
        {ytResults.length > 0 && (
          <ul className="music-yt-results" aria-label="YouTube search results">
            {ytResults.map((r) => {
              const on = yt?.key === `search:${r.videoId}`;
              return (
                <li key={r.videoId}>
                  <button type="button" className={on ? "music-yt-result on" : "music-yt-result"} onClick={() => playResult(r)} aria-pressed={on}>
                    <Icon name={on ? "music" : "play"} size={14} />
                    <span className="music-yt-result-title">{r.title}</span>
                    <span className="muted small">{r.channel}</span>
                    {r.official && <span className="pill soft">Official</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="music-song-grid">
          {YOUTUBE_SONGS.map((song) => {
            const active = ytSong === song.id;
            return (
              <article className="music-song-card" key={song.id}>
                <div className="music-song-art" style={{ background: song.accent }} aria-hidden="true">
                  <Icon name="music" size={25} /><span className="music-song-language">{song.language.toUpperCase()}</span>
                </div>
                <div className="music-song-info"><h3>{song.title}</h3><p>{song.artist}</p><span className="muted small">{song.subtitle}</span></div>
                <div className="music-song-footer"><span className="music-awaiting">{active ? "Playing on YouTube" : `YouTube · ${song.channel}`}</span>
                  <button type="button" className="btn small" onClick={() => (active ? setYtSong(null) : playYouTube(song.id))} aria-label={`${active ? "Stop" : "Play"} ${song.title}`}>
                    <Icon name={active ? "pause" : "play"} size={14} /> {active ? "Stop" : "Play"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {FEATURED_SONGS.length > 0 && (
      <section className="music-added-section" aria-labelledby="music-added-title">
        <div className="music-added-heading">
          <div><p className="eyebrow">New in the library</p><h2 id="music-added-title" className="serif">Golden classics &amp; folk</h2></div>
          <span className="muted small">{FEATURED_SONGS.length} songs · free to play here</span>
        </div>
        <div className="music-song-grid">
          {FEATURED_SONGS.map((song) => {
            const unavailable = song.availability === "awaiting-audio";
            const active = current?.id === song.id;
            return (
            <article className="music-song-card" key={song.id}>
              <div className="music-song-art" style={{ background: song.accent }} aria-hidden="true">
                <Icon name="music" size={25} /><span className="music-song-language">{song.language.toUpperCase()}</span>
              </div>
              <div className="music-song-info"><h3>{song.title}</h3><p>{song.artist}</p><span className="muted small">{song.subtitle}{song.license ? ` · ${song.license}` : ""}</span></div>
              <div className="music-song-footer"><span className="music-awaiting">{unavailable ? `Awaiting audio · ${song.durationSec > 0 ? song.duration : "duration unverified"}` : active && playing ? "Now playing" : song.duration}</span>
                <button type="button" className="btn small" disabled={unavailable} onClick={() => active ? togglePlay() : start(song)} aria-label={`${active && playing ? "Pause" : "Play"} ${song.title}`}>
                  <Icon name={active && playing ? "pause" : "play"} size={14} /> {active && playing ? "Pause" : "Play"}
                </button>
              </div>
            </article>
            );
          })}
        </div>
      </section>
      )}

      {viewMode === "browse" && !activePlaylist && (
        <div className="chips music-cats" role="group" aria-label="Filter by music category">
          <button type="button" aria-pressed={category === "All"} className={category === "All" ? "chip on" : "chip"} onClick={() => setCategory("All")}>
            All Categories
          </button>
          {TELUGU_CATEGORIES.map((c) => (
            <button key={c} type="button" aria-pressed={category === c} className={category === c ? "chip on" : "chip"} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={category === "Boss Original"}
            className={category === "Boss Original" ? "chip on" : "chip"}
            onClick={() => setCategory("Boss Original")}
          >
            Boss Originals
          </button>
        </div>
      )}

      {viewMode === "playlists" && !activePlaylist && (
        <div className="mosaic music-playlists">
          {PLAYLISTS.map((pl) => (
            <button
              key={pl.id}
              type="button"
              className="tile tone-lavender music-playlist-tile"
              onClick={() => {
                setActivePlaylist(pl.id);
                setViewMode("browse");
              }}
            >
              <span className="tile-icon">
                <Icon name="headphones" size={20} />
              </span>
              <span className="tile-title">{pl.title}</span>
              <span className="tile-text">
                {pl.mood} · {ALL_TRACKS.filter((t) => pl.cats.includes(t.category)).length} tracks
              </span>
            </button>
          ))}
        </div>
      )}

      {activePlaylist && (
        <div className="callout music-playlist-banner">
          <span>
            Playlist: <strong>{PLAYLISTS.find((p) => p.id === activePlaylist)?.title}</strong>
          </span>
          <button type="button" className="btn small ghost" onClick={() => setActivePlaylist(null)}>
            Back to all
          </button>
        </div>
      )}

      <div className="music-studio">
        <div className="studio-panel">
          <div className="music-np-head">
            <strong className="serif music-np-title">{current ? current.title : "Pick a track"}</strong>
            <span className="pill soft">{playing ? "Playing" : current ? "Paused" : "Idle"}</span>
          </div>
          {current ? (
            <>
              <div className="music-np-card" style={{ background: current.accent }}>
                <div className="music-np-sub">{current.subtitle}</div>
                <div className="muted small">
                  {current.artist} · {current.mood}
                </div>
                <div className="muted small music-np-desc">{current.description}</div>
              </div>

              {audioError && (
                <div className="callout small" role="alert">
                  {audioError}
                </div>
              )}

              <div className="music-seek-wrap">
                <input
                  type="range"
                  className="music-range"
                  min={0}
                  max={effectiveDuration}
                  step={0.1}
                  value={Math.min(currentTime, effectiveDuration)}
                  onChange={(e) => seek(Number(e.target.value))}
                  aria-label="Seek track position"
                />
                <div className="music-seek-times muted small ui-num">
                  <span>{fmtTime(currentTime)}</span>
                  <span>{fmtTime(effectiveDuration)}</span>
                </div>
              </div>

              <div className="row tight music-transport">
                <button
                  type="button"
                  className={shuffle ? "icon-btn on" : "icon-btn"}
                  onClick={toggleShuffle}
                  aria-label="Shuffle"
                  aria-pressed={shuffle}
                >
                  <Icon name="shuffle" size={16} />
                </button>
                <button type="button" className="icon-btn" onClick={prev} aria-label="Previous">
                  <Icon name="prev" size={16} />
                </button>
                <button type="button" className="btn small primary" onClick={togglePlay}>
                  <Icon name={playing ? "pause" : "play"} size={14} />
                  <span>{playing ? "Pause" : "Play"}</span>
                </button>
                <button type="button" className="icon-btn" onClick={next} aria-label="Next">
                  <Icon name="forward" size={16} />
                </button>
                <button
                  type="button"
                  className={repeat ? "icon-btn on" : "icon-btn"}
                  onClick={toggleRepeat}
                  aria-label="Repeat"
                  aria-pressed={repeat}
                >
                  <Icon name="repeat" size={16} />
                </button>
                <button
                  type="button"
                  className={favorites.includes(current.id) ? "icon-btn on" : "icon-btn"}
                  onClick={() => toggleFavorite(current.id)}
                  aria-label="Favorite"
                  aria-pressed={favorites.includes(current.id)}
                >
                  <Icon name="heart" size={16} filled={favorites.includes(current.id)} />
                </button>
              </div>

              <label className="music-vol-row small muted ui-num">
                <Icon name="soundOn" size={15} />
                <input
                  type="range"
                  className="music-range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  aria-label="Volume"
                />
                <span>{Math.round(volume * 100)}%</span>
              </label>
            </>
          ) : (
            <p className="muted small">Select any Telugu-inspired melody or Boss original from the library.</p>
          )}
          <label className="toggle small">
            <input type="checkbox" checked={danceSync} onChange={toggleDanceSync} />
            Sync Boss dance &amp; singing expressions
          </label>
        </div>

        <div className="studio-center env-cafe music-center-stage">
          <div className="music-stage-badge">
            <span className="pill soft">Boss&apos;s Music Corner</span>
          </div>
          <div className="studio-stage-box music-stage-box">
            <Stage framing="full" environment={environment} onPart={(p) => controller && reactToPart(p, instance, (c) => controller.playAnimation(c))} />
          </div>
          <div className="studio-dock">
            <button type="button" className="dock-pill" onClick={() => controller?.playAnimation("dance_happy", { forMs: 7000 })}>
              <Icon name="sparkles" size={15} /> Dance
            </button>
            <button type="button" className="dock-pill blush" onClick={() => navigate("/mave/chat")}>
              <Icon name="music" size={15} /> Request a Song
            </button>
          </div>
        </div>

        <div className="studio-panel music-track-list">
          {viewMode === "favorites" || viewMode === "recent" ? (
            <>
              <div className="music-list-heading">
                <Icon name={viewMode === "favorites" ? "heart" : "clock"} size={15} />
                <span>{viewMode === "favorites" ? "Favorites" : "Recently Played"}</span>
              </div>
              {teluguList.length === 0 && originalList.length === 0 ? (
                <p className="muted small">Nothing here yet.</p>
              ) : (
                <div className="stack-tight">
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
              <div className="music-list-heading">
                <Icon name="music" size={15} />
                <span>Telugu, Kannada &amp; Hindi Songs</span>
              </div>
              <div className="stack-tight">
                {teluguList.length === 0 ? (
                  <p className="muted small">No matching songs.</p>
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
              <div className="music-list-heading music-list-heading-gap">
                <Icon name="sparkles" size={15} />
                <span>Boss Originals &amp; Instrumentals</span>
              </div>
              <div className="stack-tight">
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

      <section className="band band-spaced">
        <CollectionBrowser
          collection="singing_performances"
          title="Singing Performances & Jingles (110)"
          subtitle="Pick any acoustic chorus, Telugu motif, or silly studio song for Boss to perform live with lip-sync."
          actionLabel="Sing Now"
          initialLimit={9}
          onAction={(item) => {
            const songId = typeof item.meta?.songId === "string" ? item.meta.songId : null;
            const clip = typeof item.meta?.clip === "string" ? item.meta.clip : "sing_gesture";
            const song = songId ? SONGS.find((s) => s.id === songId) : null;
            if (song && instance) {
              if (!prefs.sound) setPrefs({ sound: true });
              instance.audio.setMuted(false);
              void instance.playSong(song);
            } else {
              controller?.playAnimation(clip, { forMs: 9000 });
              instance?.driveExternalMusicSync(true, 0, 12, item.title);
              window.setTimeout(() => instance?.driveExternalMusicSync(false, 0, 0), 9000);
            }
          }}
        />
      </section>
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
  const unavailable = t.availability === "awaiting-audio";
  return (
    <div className={active ? "music-track-row active" : "music-track-row"}>
      <button type="button" onClick={onPlay} className="music-track-btn" disabled={unavailable}>
        <strong className="music-track-title">{t.title}</strong>
        <span className="muted small music-track-sub ui-num">
          {t.artist} · {t.duration === "0:00" ? "Duration pending" : t.duration}
        </span>
      </button>
      {t.license && (
        <a className="music-credit muted small" href={t.sourceUrl ?? t.licenseUrl} target="_blank" rel="noopener noreferrer"
          title={`${t.title} by ${t.artist}, ${t.license}`}>
          {t.license}
        </a>
      )}
      {unavailable && <span className="music-awaiting">Audio pending</span>}
      {!unavailable && active && <span className="pill soft">Now playing</span>}
      <button type="button" className={fav ? "icon-btn on" : "icon-btn"} onClick={onFav} aria-label="Toggle favorite" aria-pressed={fav}>
        <Icon name="heart" size={14} filled={fav} />
      </button>
    </div>
  );
}
