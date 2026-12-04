/**
 * Film songs played through the official YouTube player (the rights holder's own upload), never hosted by Smile.
 * Each video id was checked against YouTube's oEmbed data so the uploader is the label or production house.
 * Playback uses youtube-nocookie.com and only starts after the visitor presses Play.
 */
export interface YouTubeSong {
  id: string;
  title: string;
  subtitle: string;
  artist: string;
  language: "te" | "kn" | "hi";
  youtubeId: string;
  /** The official channel that uploaded the video. */
  channel: string;
  accent: string;
}

export const YOUTUBE_SONGS: YouTubeSong[] = [
  { id: "vellipomake", title: "Vellipomaake", subtitle: "Saahasam Swaasaga Saagipo (2016)", artist: "Sid Sriram, Dinesh Kanagaratnam · A.R. Rahman",
    language: "te", youtubeId: "-GydnFPTgus", channel: "Aditya Music", accent: "linear-gradient(135deg, #fbe8dc 0%, #f8c8d8 100%)" },
  { id: "gaali-vaaluga", title: "Gaali Vaaluga", subtitle: "Agnyaathavaasi (2018)", artist: "Anirudh Ravichander",
    language: "te", youtubeId: "yUNMH9KaTjA", channel: "Aditya Music", accent: "linear-gradient(135deg, #d8ece8 0%, #e9ddf8 100%)" },
  { id: "maate-vinadhuga", title: "Maate Vinadhuga", subtitle: "Taxiwaala (2018)", artist: "Sid Sriram · Jakes Bejoy",
    language: "te", youtubeId: "HMh6W8oxmyc", channel: "UV Creations", accent: "linear-gradient(135deg, #f8c8d8 0%, #fbe8dc 100%)" },
  { id: "innunu-bekagide", title: "Innunu Bekagide", subtitle: "Mundina Nildana (2019)", artist: "Vasuki Vaibhav",
    language: "kn", youtubeId: "S8kmV1oCNfI", channel: "PRK Audio", accent: "linear-gradient(135deg, #e7effb 0%, #f8d9e6 100%)" },
  { id: "inkem-inkem-inkem-kaavaale", title: "Inkem Inkem Inkem Kaavaale", subtitle: "Geetha Govindam (2018)", artist: "Sid Sriram · Gopi Sundar",
    language: "te", youtubeId: "cC8AmhPUJPA", channel: "Aditya Music", accent: "linear-gradient(135deg, #ffe4d6 0%, #f2b99a 100%)" },
  { id: "adento-gaani-vunnapaatuga", title: "Adhento Gaani Vunnapaatuga", subtitle: "Jersey (2019)", artist: "Anirudh Ravichander",
    language: "te", youtubeId: "-t5b7MrWENk", channel: "Zee Music South", accent: "linear-gradient(135deg, #f4ece1 0%, #e7dcc8 100%)" },
  { id: "aankhon-mein-doob-jaane-ko", title: "Aankhon Mein Doob Jaane Ko", subtitle: "Single (2024)", artist: "THE 9TEEN & Sandesh Shandilya",
    language: "hi", youtubeId: "0GkDsQsjsDw", channel: "THE 9TEEN", accent: "linear-gradient(135deg, #e9ddf8 0%, #d8e6f8 100%)" },
];

export const youtubeEmbedUrl = (videoId: string): string =>
  `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
