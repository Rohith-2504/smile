import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { SONGS, type SongDef } from "@smile/character-engine";

export type TeluguCategory =
  | "Telugu Melodies"
  | "Romantic Classics"
  | "Peaceful & Acoustic"
  | "Happy & Feel-Good"
  | "Dance & Energetic"
  | "Old Is Gold"
  | "Late Night Telugu"
  | "Devotional";

export const TELUGU_CATEGORIES: TeluguCategory[] = [
  "Telugu Melodies",
  "Romantic Classics",
  "Peaceful & Acoustic",
  "Happy & Feel-Good",
  "Dance & Energetic",
  "Old Is Gold",
  "Late Night Telugu",
  "Devotional",
];

export interface TeluguTrack {
  id: string;
  source: "telugu" | "original";
  title: string;
  movie: string;
  singer: string;
  composer: string;
  category: TeluguCategory | "Mini Mave Original";
  mood: string;
  duration: string;
  accent: string;
  youtubeId?: string;
  spotifySearch: string;
  originalSong?: SongDef;
}

export const TELUGU_TRACKS: TeluguTrack[] = [
  {
    id: "tel_samajavaragamana",
    source: "telugu",
    title: "Samajavaragamana",
    movie: "Ala Vaikunthapurramuloo",
    singer: "Sid Sriram",
    composer: "Thaman S",
    category: "Telugu Melodies",
    mood: "Calm & Melodic",
    duration: "3:41",
    accent: "linear-gradient(135deg, #fbe8dc 0%, #f8c8d8 100%)",
    youtubeId: "OCg6BWlAXSw",
    spotifySearch: "Samajavaragamana Sid Sriram",
  },
  {
    id: "tel_inkem",
    source: "telugu",
    title: "Inkem Inkem Inkem Kaavaale",
    movie: "Geetha Govindam",
    singer: "Sid Sriram",
    composer: "Gopi Sundar",
    category: "Romantic Classics",
    mood: "Warm & Sweet",
    duration: "4:27",
    accent: "linear-gradient(135deg, #f8c8d8 0%, #e9ddf8 100%)",
    youtubeId: "q6e_b0NERCA",
    spotifySearch: "Inkem Inkem Inkem Kaavaale",
  },
  {
    id: "tel_buttabomma",
    source: "telugu",
    title: "Butta Bomma",
    movie: "Ala Vaikunthapurramuloo",
    singer: "Armaan Malik",
    composer: "Thaman S",
    category: "Happy & Feel-Good",
    mood: "Cheerful",
    duration: "3:18",
    accent: "linear-gradient(135deg, #ffe4d6 0%, #f2b99a 100%)",
    youtubeId: "2mDCVzruYzQ",
    spotifySearch: "Butta Bomma Armaan Malik",
  },
  {
    id: "tel_naatu",
    source: "telugu",
    title: "Naatu Naatu",
    movie: "RRR",
    singer: "Rahul Sipligunj, Kaala Bhairava",
    composer: "M. M. Keeravani",
    category: "Dance & Energetic",
    mood: "High Energy",
    duration: "3:35",
    accent: "linear-gradient(135deg, #f2b99a 0%, #d98c91 100%)",
    youtubeId: "OsU0CGZoV8E",
    spotifySearch: "Naatu Naatu RRR",
  },
  {
    id: "tel_vellipomaakey",
    source: "telugu",
    title: "Vellipomaakey",
    movie: "Sahasam Swasaga Sagipo",
    singer: "Sid Sriram",
    composer: "A. R. Rahman",
    category: "Late Night Telugu",
    mood: "Late Night",
    duration: "4:23",
    accent: "linear-gradient(135deg, #d7d2e8 0%, #b9a7d8 100%)",
    youtubeId: "G7lM5n-1B2E",
    spotifySearch: "Vellipomaakey Sid Sriram AR Rahman",
  },
  {
    id: "tel_nuvvunte",
    source: "telugu",
    title: "Nuvvunte Naa Jathaga",
    movie: "I (Telugu)",
    singer: "Sid Sriram, Isshrath Quadhri",
    composer: "A. R. Rahman",
    category: "Peaceful & Acoustic",
    mood: "Peaceful",
    duration: "5:50",
    accent: "linear-gradient(135deg, #e9f2e6 0%, #d9ead3 100%)",
    youtubeId: "W6M9gZ8Q-hY",
    spotifySearch: "Nuvvunte Naa Jathaga",
  },
  {
    id: "tel_malli_raava",
    source: "telugu",
    title: "Malli Raava",
    movie: "Malli Raava",
    singer: "Sunitha, Shravan Bharadwaj",
    composer: "Shravan Bharadwaj",
    category: "Old Is Gold",
    mood: "Nostalgic",
    duration: "3:52",
    accent: "linear-gradient(135deg, #f1e8dd 0%, #e4d5c3 100%)",
    youtubeId: "V7jT8N0P4yI",
    spotifySearch: "Malli Raava Shravan Bharadwaj",
  },
  {
    id: "tel_srivalli",
    source: "telugu",
    title: "Srivalli",
    movie: "Pushpa: The Rise",
    singer: "Sid Sriram",
    composer: "Devi Sri Prasad",
    category: "Telugu Melodies",
    mood: "Breezy",
    duration: "3:44",
    accent: "linear-gradient(135deg, #fbe8dc 0%, #e9ddf8 100%)",
    youtubeId: "hcMzwMrr1tE",
    spotifySearch: "Srivalli Sid Sriram",
  },
  {
    id: "tel_om_namo",
    source: "telugu",
    title: "Om Namo Venkatesaya",
    movie: "Annamayya Classic",
    singer: "S. P. Balasubrahmanyam",
    composer: "M. M. Keeravani",
    category: "Devotional",
    mood: "Serene",
    duration: "4:12",
    accent: "linear-gradient(135deg, #fff5e6 0%, #f5dfb8 100%)",
    youtubeId: "mZ7q7p4N5wA",
    spotifySearch: "Om Namo Venkatesaya SPB",
  },
];

export const ORIGINAL_TRACKS: TeluguTrack[] = SONGS.map((s) => ({
  id: `orig_${s.id}`,
  source: "original",
  title: s.title,
  movie: "Smile Original",
  singer: "Mini Mave",
  composer: "Smile Studio",
  category: "Mini Mave Original",
  mood: s.category,
  duration: `${s.bpm} bpm`,
  accent: "linear-gradient(135deg, #ece6f6 0%, #f6e1e0 100%)",
  spotifySearch: s.title,
  originalSong: s,
}));

export const ALL_TRACKS: TeluguTrack[] = [...TELUGU_TRACKS, ...ORIGINAL_TRACKS];

interface MusicContextValue {
  current: TeluguTrack | null;
  playing: boolean;
  shuffle: boolean;
  repeat: boolean;
  danceSync: boolean;
  favorites: string[];
  recent: string[];
  playTrack: (t: TeluguTrack) => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  toggleDanceSync: () => void;
  toggleFavorite: (id: string) => void;
  closePlayer: () => void;
}

const MusicCtx = createContext<MusicContextValue | null>(null);

function loadList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function MusicProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<TeluguTrack | null>(null);
  const [playing, setPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [danceSync, setDanceSync] = useState(true);
  const [favorites, setFavorites] = useState<string[]>(() => loadList("smile.music.favs"));
  const [recent, setRecent] = useState<string[]>(() => loadList("smile.music.recent"));

  useEffect(() => {
    try { localStorage.setItem("smile.music.favs", JSON.stringify(favorites)); } catch { /* ignore */ }
  }, [favorites]);
  useEffect(() => {
    try { localStorage.setItem("smile.music.recent", JSON.stringify(recent)); } catch { /* ignore */ }
  }, [recent]);

  const playTrack = useCallback((t: TeluguTrack) => {
    setCurrent(t);
    setPlaying(true);
    setRecent((prev) => [t.id, ...prev.filter((x) => x !== t.id)].slice(0, 12));
  }, []);

  const next = useCallback(() => {
    if (!current) return playTrack(ALL_TRACKS[0]);
    if (repeat) return playTrack(current);
    if (shuffle) {
      const pick = ALL_TRACKS[Math.floor(Math.random() * ALL_TRACKS.length)];
      return playTrack(pick);
    }
    const idx = ALL_TRACKS.findIndex((x) => x.id === current.id);
    playTrack(ALL_TRACKS[(idx + 1) % ALL_TRACKS.length]);
  }, [current, repeat, shuffle, playTrack]);

  const prev = useCallback(() => {
    if (!current) return playTrack(ALL_TRACKS[0]);
    const idx = ALL_TRACKS.findIndex((x) => x.id === current.id);
    playTrack(ALL_TRACKS[(idx - 1 + ALL_TRACKS.length) % ALL_TRACKS.length]);
  }, [current, playTrack]);

  const value = useMemo<MusicContextValue>(
    () => ({
      current,
      playing,
      shuffle,
      repeat,
      danceSync,
      favorites,
      recent,
      playTrack,
      togglePlay: () => setPlaying((p) => !p),
      next,
      prev,
      toggleShuffle: () => setShuffle((s) => !s),
      toggleRepeat: () => setRepeat((r) => !r),
      toggleDanceSync: () => setDanceSync((d) => !d),
      toggleFavorite: (id) => setFavorites((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id])),
      closePlayer: () => { setPlaying(false); setCurrent(null); },
    }),
    [current, playing, shuffle, repeat, danceSync, favorites, recent, playTrack, next, prev],
  );

  return <MusicCtx.Provider value={value}>{children}</MusicCtx.Provider>;
}

export function useMusic(): MusicContextValue {
  const ctx = useContext(MusicCtx);
  if (!ctx) throw new Error("useMusic must be used within MusicProvider");
  return ctx;
}
