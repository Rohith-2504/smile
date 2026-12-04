import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type AudioCategory =
  | "Telugu Melodies"
  | "Peaceful & Acoustic"
  | "Happy & Feel-Good"
  | "Late Night Telugu"
  | "Boss Original";

export type TeluguCategory = AudioCategory;

export const TELUGU_CATEGORIES: AudioCategory[] = [
  "Telugu Melodies",
  "Peaceful & Acoustic",
  "Happy & Feel-Good",
  "Late Night Telugu",
];

export interface LocalTrack {
  id: string;
  source: "telugu" | "original";
  title: string;
  subtitle: string;
  artist: string;
  language: "te" | "kn" | "hi" | "en" | "instrumental";
  category: AudioCategory;
  mood: string;
  durationSec: number;
  duration: string;
  src: string;
  accent: string;
  description: string;
  availability?: "available" | "awaiting-audio";
  album?: string | null;
  version?: string;
  artwork?: string | null;
  metadataSource?: string;
}

export type TeluguTrack = LocalTrack;

function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export const TELUGU_TRACKS: LocalTrack[] = [
  {
    id: "vellipomake", source: "telugu", title: "Vellipomake", subtitle: "Sahasam Swasaga Sagipo (2016)",
    artist: "Sid Sriram, Dinesh Kanagaratnam", language: "te", category: "Telugu Melodies", mood: "Romantic & Melodic",
    durationSec: 266, duration: fmtDuration(266), src: "/music/vellipomake.mp3", accent: "linear-gradient(135deg, #fbe8dc 0%, #f8c8d8 100%)",
    description: "Telugu original soundtrack version; vocals by Sid Sriram and Dinesh Kanagaratnam.", availability: "awaiting-audio",
    album: "Sahasam Swasaga Sagipo (Original Motion Picture Soundtrack)", version: "2016 Telugu film version", artwork: null,
    metadataSource: "https://music.apple.com/us/song/1440643439",
  },
  {
    id: "gaali-vaaluga", source: "telugu", title: "Gaali Vaaluga", subtitle: "Agnyaathavaasi (2018)",
    artist: "Anirudh Ravichander", language: "te", category: "Telugu Melodies", mood: "Romantic & Breezy",
    durationSec: 0, duration: "—", src: "/music/gaali-vaaluga.mp3", accent: "linear-gradient(135deg, #d8ece8 0%, #e9ddf8 100%)",
    description: "Telugu film soundtrack version, sung and composed by Anirudh Ravichander.", availability: "awaiting-audio",
    album: "Agnyaathavaasi (Original Motion Picture Soundtrack)", version: "2017 Telugu film version", artwork: null,
    metadataSource: "https://music.apple.com/us/song/1327314759",
  },
  {
    id: "maate-vinadhuga", source: "telugu", title: "Maate Vinadhuga", subtitle: "Taxiwaala (2018)",
    artist: "Sid Sriram", language: "te", category: "Telugu Melodies", mood: "Warm & Romantic",
    durationSec: 0, duration: "—", src: "/music/maate-vinadhuga.mp3", accent: "linear-gradient(135deg, #f8c8d8 0%, #fbe8dc 100%)",
    description: "Telugu film soundtrack version, sung by Sid Sriram.", availability: "awaiting-audio",
    album: "Taxiwaala (Original Motion Picture Soundtrack)", version: "2018 Telugu film version", artwork: null,
    metadataSource: "https://music.apple.com/us/song/1441393541",
  },
  {
    id: "innunu-bekagide", source: "telugu", title: "Innunu Bekagide", subtitle: "Mundina Nildana (2019)",
    artist: "Vasuki Vaibhav", language: "kn", category: "Peaceful & Acoustic", mood: "Tender & Melodic",
    durationSec: 207, duration: fmtDuration(207), src: "/music/innunu-bekagide.mp3", accent: "linear-gradient(135deg, #e7effb 0%, #f8d9e6 100%)",
    description: "Kannada film soundtrack version, sung and composed by Vasuki Vaibhav.", availability: "awaiting-audio",
    album: "Mundina Nildana (Original Motion Picture Soundtrack)", version: "2019 Kannada film version", artwork: null,
    metadataSource: "https://www.raaga.com/kannada/songs/innunu-bekagide-630621",
  },
  {
    id: "inkem-inkem-inkem-kaavaale", source: "telugu", title: "Inkem Inkem Inkem Kaavaale", subtitle: "Geetha Govindam (2018)",
    artist: "Sid Sriram", language: "te", category: "Telugu Melodies", mood: "Romantic & Dreamy",
    durationSec: 266, duration: fmtDuration(266), src: "/music/inkem-inkem-inkem-kaavaale.mp3", accent: "linear-gradient(135deg, #ffe4d6 0%, #f2b99a 100%)",
    description: "Telugu film soundtrack version, sung by Sid Sriram; composed by Gopi Sundar.", availability: "awaiting-audio",
    album: "Geetha Govindam (Original Motion Picture Soundtrack)", version: "2018 Telugu film version", artwork: null,
    metadataSource: "https://music.apple.com/us/album/inkem-inkem-inkem-kaavaale-from-geetha-govindam-single/1410298467",
  },
  {
    id: "adento-gaani-vunnapaatuga", source: "telugu", title: "Adento Gaani Vunnapaatuga", subtitle: "Jersey (2019)",
    artist: "Anirudh Ravichander", language: "te", category: "Telugu Melodies", mood: "Gentle & Romantic",
    durationSec: 0, duration: "—", src: "/music/adento-gaani-vunnapaatuga.mp3", accent: "linear-gradient(135deg, #f4ece1 0%, #e7dcc8 100%)",
    description: "Telugu film soundtrack version; composed by Anirudh Ravichander.", availability: "awaiting-audio",
    album: "Jersey (Original Motion Picture Soundtrack)", version: "2019 Telugu film version", artwork: null,
    metadataSource: "https://www.youtube.com/watch?v=U7uYYwHOcmA",
  },
  {
    id: "aankhon-mein-doob-jaane-ko", source: "telugu", title: "Aankhon Mein Doob Jaane Ko", subtitle: "Single (2024)",
    artist: "THE 9TEEN & Sandesh Shandilya", language: "hi", category: "Peaceful & Acoustic", mood: "Dreamy",
    durationSec: 125, duration: fmtDuration(125), src: "/music/aankhon-mein-doob-jaane-ko.mp3", accent: "linear-gradient(135deg, #e9ddf8 0%, #d8e6f8 100%)",
    description: "2024 Hindi single version by THE 9TEEN and Sandesh Shandilya.", availability: "awaiting-audio",
    album: "Aankhon Mein Doob Jaane Ko - Single", version: "2024 Hindi single version", artwork: null,
    metadataSource: "https://music.apple.com/us/album/aankhon-mein-doob-jaane-ko-single/1762032129",
  },
  {
    id: "nannu-palimpa",
    source: "telugu",
    title: "Nannu Palimpa",
    subtitle: "Smile Telugu Studio",
    artist: "Smile Studio",
    language: "te",
    category: "Telugu Melodies",
    mood: "Calm & Melodic",
    durationSec: 32.7,
    duration: fmtDuration(32.7),
    src: "/assets/audio/nannu-palimpa.mp3",
    accent: "linear-gradient(135deg, #fbe8dc 0%, #f8c8d8 100%)",
    description: "Warm Carnatic-inspired acoustic pluck over a gentle tanpura-style drone.",
  },
  {
    id: "vennela-raagam",
    source: "telugu",
    title: "Vennela Raagam",
    subtitle: "Smile Telugu Studio",
    artist: "Smile Studio",
    language: "te",
    category: "Late Night Telugu",
    mood: "Moonlit & Soft",
    durationSec: 37.9,
    duration: fmtDuration(37.9),
    src: "/assets/audio/vennela-raagam.mp3",
    accent: "linear-gradient(135deg, #e9ddf8 0%, #d8e6f8 100%)",
    description: "Moonlit ragam bells and soft evening harmonies.",
  },
  {
    id: "chai-monsoon",
    source: "telugu",
    title: "Chai & Monsoon",
    subtitle: "Smile Telugu Studio",
    artist: "Smile Studio",
    language: "te",
    category: "Peaceful & Acoustic",
    mood: "Rainy & Cozy",
    durationSec: 34.3,
    duration: fmtDuration(34.3),
    src: "/assets/audio/chai-monsoon.mp3",
    accent: "linear-gradient(135deg, #d8ece8 0%, #e9ddf8 100%)",
    description: "Soft monsoon rain texture beneath warm acoustic chords.",
  },
  {
    id: "utsavam-beat",
    source: "telugu",
    title: "Utsavam Beat",
    subtitle: "Smile Telugu Studio",
    artist: "Smile Studio",
    language: "te",
    category: "Happy & Feel-Good",
    mood: "Festive & Bright",
    durationSec: 29.0,
    duration: fmtDuration(29.0),
    src: "/assets/audio/utsavam-beat.mp3",
    accent: "linear-gradient(135deg, #ffe4d6 0%, #f2b99a 100%)",
    description: "Bright festive Telugu-inspired marimba and upbeat rhythm.",
  },
  {
    id: "nidra-lullaby",
    source: "telugu",
    title: "Nidra Lullaby",
    subtitle: "Smile Telugu Studio",
    artist: "Smile Studio",
    language: "te",
    category: "Late Night Telugu",
    mood: "Sleep & Rest",
    durationSec: 35.3,
    duration: fmtDuration(35.3),
    src: "/assets/audio/nidra-lullaby.mp3",
    accent: "linear-gradient(135deg, #f3e4ec 0%, #e3d6f5 100%)",
    description: "Gentle late-night lullaby chimes for winding down.",
  },
  {
    id: "navvu-chime",
    source: "telugu",
    title: "Navvu Chime",
    subtitle: "Smile Telugu Studio",
    artist: "Smile Studio",
    language: "te",
    category: "Telugu Melodies",
    mood: "Cheer-Up",
    durationSec: 28.2,
    duration: fmtDuration(28.2),
    src: "/assets/audio/navvu-chime.mp3",
    accent: "linear-gradient(135deg, #f8c8d8 0%, #fbe8dc 100%)",
    description: "Uplifting kalimba arpeggios written to spark a small smile.",
  },
];

export const ORIGINAL_TRACKS: LocalTrack[] = [
  {
    id: "bangaladumpa-boogie",
    source: "original",
    title: "Bangaladumpa Boogie",
    subtitle: "Boss Original",
    artist: "Boss",
    language: "en",
    category: "Boss Original",
    mood: "Funny & Bouncy",
    durationSec: 28.0,
    duration: fmtDuration(28.0),
    src: "/assets/audio/bangaladumpa-boogie.mp3",
    accent: "linear-gradient(135deg, #ffe6d5 0%, #f7c7b5 100%)",
    description: "Playful potato bounce with bouncy bass and cheeky plucks.",
  },
  {
    id: "chinna-cloud",
    source: "original",
    title: "Chinna Cloud",
    subtitle: "Boss Original",
    artist: "Boss",
    language: "en",
    category: "Boss Original",
    mood: "Cheer-Up",
    durationSec: 30.0,
    duration: fmtDuration(30.0),
    src: "/assets/audio/chinna-cloud.mp3",
    accent: "linear-gradient(135deg, #e7effb 0%, #f8d9e6 100%)",
    description: "Soft floating bells for cloudy afternoons.",
  },
  {
    id: "padukko-lullaby",
    source: "original",
    title: "Padukko Lullaby",
    subtitle: "Boss Original",
    artist: "Boss",
    language: "en",
    category: "Boss Original",
    mood: "Sleep & Calm",
    durationSec: 33.3,
    duration: fmtDuration(33.3),
    src: "/assets/audio/padukko-lullaby.mp3",
    accent: "linear-gradient(135deg, #e9ddf8 0%, #f5e2ec 100%)",
    description: "Chandamama-inspired bedtime melody for deep rest.",
  },
  {
    id: "chai-ready",
    source: "original",
    title: "Chai Ready",
    subtitle: "Boss Original",
    artist: "Boss",
    language: "en",
    category: "Boss Original",
    mood: "Happy Morning",
    durationSec: 30.0,
    duration: fmtDuration(30.0),
    src: "/assets/audio/chai-ready.mp3",
    accent: "linear-gradient(135deg, #fbe8dc 0%, #f5d0a9 100%)",
    description: "Sunny morning acoustic groove to start the day warm.",
  },
  {
    id: "sunlit-desk",
    source: "original",
    title: "Sunlit Desk",
    subtitle: "Smile Instrumental",
    artist: "Smile Studio",
    language: "instrumental",
    category: "Peaceful & Acoustic",
    mood: "Focus & Chill",
    durationSec: 35.1,
    duration: fmtDuration(35.1),
    src: "/assets/audio/sunlit-desk.mp3",
    accent: "linear-gradient(135deg, #f4ece1 0%, #e7dcc8 100%)",
    description: "Warm editorial study keys with soft ambient air.",
  },
  {
    id: "midnight-window",
    source: "original",
    title: "Midnight Window",
    subtitle: "Smile Instrumental",
    artist: "Smile Studio",
    language: "instrumental",
    category: "Late Night Telugu",
    mood: "Night & Quiet",
    durationSec: 34.3,
    duration: fmtDuration(34.3),
    src: "/assets/audio/midnight-window.mp3",
    accent: "linear-gradient(135deg, #dfd9ee 0%, #c9d5e8 100%)",
    description: "Quiet nocturnal harmonics for late-night reading.",
  },
];

export const ALL_TRACKS: LocalTrack[] = [...TELUGU_TRACKS, ...ORIGINAL_TRACKS];
export const FEATURED_SONGS = TELUGU_TRACKS.slice(0, 7);

interface MusicContextValue {
  current: LocalTrack | null;
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  audioError: string | null;
  shuffle: boolean;
  repeat: boolean;
  danceSync: boolean;
  favorites: string[];
  recent: string[];
  playTrack: (t: LocalTrack) => void;
  togglePlay: () => void;
  seek: (seconds: number) => void;
  setVolume: (v: number) => void;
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
  const [current, setCurrent] = useState<LocalTrack | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [danceSync, setDanceSync] = useState(true);
  const [favorites, setFavorites] = useState<string[]>(() => loadList("smile.music.favs"));
  const [recent, setRecent] = useState<string[]>(() => loadList("smile.music.recent"));

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const repeatRef = useRef(repeat);
  const shuffleRef = useRef(shuffle);
  const currentRef = useRef(current);

  repeatRef.current = repeat;
  shuffleRef.current = shuffle;
  currentRef.current = current;

  useEffect(() => {
    try { localStorage.setItem("smile.music.favs", JSON.stringify(favorites)); } catch { /* ignore */ }
  }, [favorites]);
  useEffect(() => {
    try { localStorage.setItem("smile.music.recent", JSON.stringify(recent)); } catch { /* ignore */ }
  }, [recent]);

  const playTrack = useCallback((t: LocalTrack) => {
    if (t.availability === "awaiting-audio") return;
    setAudioError(null);
    setCurrent(t);
    setCurrentTime(0);
    setDuration(t.durationSec);
    setPlaying(true);
    setRecent((prev) => [t.id, ...prev.filter((x) => x !== t.id)].slice(0, 12));
  }, []);

  const next = useCallback(() => {
    const playable = ALL_TRACKS.filter((t) => t.availability !== "awaiting-audio");
    if (playable.length === 0) return;
    const cur = currentRef.current;
    if (!cur) return playTrack(playable[0]);
    if (shuffleRef.current) {
      const pool = playable.filter((x) => x.id !== cur.id);
      const pick = pool[Math.floor(Math.random() * pool.length)] || playable[0];
      return playTrack(pick);
    }
    const idx = playable.findIndex((x) => x.id === cur.id);
    playTrack(playable[(idx + 1) % playable.length]);
  }, [playTrack]);

  const prev = useCallback(() => {
    const playable = ALL_TRACKS.filter((t) => t.availability !== "awaiting-audio");
    if (playable.length === 0) return;
    const cur = currentRef.current;
    if (!cur) return playTrack(playable[0]);
    const idx = playable.findIndex((x) => x.id === cur.id);
    playTrack(playable[(idx - 1 + playable.length) % playable.length]);
  }, [playTrack]);

  // Initialize single shared HTMLAudioElement
  useEffect(() => {
    const audio = new Audio();
    audio.preload = "metadata";
    audio.volume = volume;
    audioRef.current = audio;

    const onTime = () => setCurrentTime(audio.currentTime || 0);
    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onEnded = () => {
      if (repeatRef.current) {
        audio.currentTime = 0;
        void audio.play().catch(() => setPlaying(false));
      } else {
        next();
      }
    };
    const onError = () => {
      setAudioError("Could not load local audio track.");
      setPlaying(false);
    };

    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    return () => {
      audio.pause();
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      audio.src = "";
      audioRef.current = null;
    };
  }, [next]);

  // Load new track src when current changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!current) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      return;
    }
    if (!audio.src.endsWith(current.src)) {
      audio.src = current.src;
      audio.load();
    }
    if (playing) {
      void audio.play().catch(() => {
        setPlaying(false);
      });
    }
  }, [current?.id]);

  // Sync play/pause state
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !current) return;
    if (playing) {
      void audio.play().catch(() => setPlaying(false));
    } else {
      audio.pause();
    }
  }, [playing, current]);

  // Sync volume
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const clamped = Math.max(0, Math.min(seconds, duration || current?.durationSec || 0));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, [duration, current]);

  const setVolume = useCallback((v: number) => {
    setVolumeState(Math.max(0, Math.min(1, v)));
  }, []);

  const closePlayer = useCallback(() => {
    setPlaying(false);
    setCurrent(null);
    setCurrentTime(0);
    setAudioError(null);
  }, []);

  const value = useMemo<MusicContextValue>(
    () => ({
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
      togglePlay: () => {
        if (!current) playTrack(ALL_TRACKS.find((t) => t.availability !== "awaiting-audio") || ALL_TRACKS[0]);
        else setPlaying((p) => !p);
      },
      seek,
      setVolume,
      next,
      prev,
      toggleShuffle: () => setShuffle((s) => !s),
      toggleRepeat: () => setRepeat((r) => !r),
      toggleDanceSync: () => setDanceSync((d) => !d),
      toggleFavorite: (id) => setFavorites((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id])),
      closePlayer,
    }),
    [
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
      seek,
      setVolume,
      next,
      prev,
      closePlayer,
    ],
  );

  return <MusicCtx.Provider value={value}>{children}</MusicCtx.Provider>;
}

export function useMusic(): MusicContextValue {
  const ctx = useContext(MusicCtx);
  if (!ctx) throw new Error("useMusic must be used within MusicProvider");
  return ctx;
}
