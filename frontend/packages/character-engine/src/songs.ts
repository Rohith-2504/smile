import { cuesForWord } from "./lipsync";
import type { VisemeCue, VisemeTimeline } from "./types";

/**
 * ORIGINAL demo songs for Mini Mave. Lyrics and melodies were written for this project
 * (Telugu words in Latin script mixed with English). They are synthesised in the browser,
 * so the audio is a simple synth demo, not a sung vocal. Lip-sync is timed from the lyric
 * syllables: APPROXIMATE.
 *
 * Melody token format, one line per lyric line: `syllable:Pitch:beats`, with `r:r:beats` for rest.
 * A syllable starting with `~` continues the previous word (used for captions only),
 * e.g. `Ban:E4:0.5 ~ga:E4:0.5 r:r:1`.
 */
export interface SongDef {
  id: string;
  title: string;
  category: "silly" | "cheer-up" | "goodnight" | "good-morning" | "celebration";
  bpm: number;
  /** One chord per bar (4 beats). */
  chords: string[];
  lines: string[];
}

export const SONGS: SongDef[] = [
  {
    id: "song_bangaladumpa_boogie",
    title: "Bangaladumpa Boogie",
    category: "silly",
    bpm: 120,
    chords: ["C", "F", "C", "G", "C", "F", "G", "C"],
    lines: [
      "Ban:E4:0.5 ~ga:E4:0.5 ~la:G4:0.5 ~dum:G4:0.5 ~pa:A4:1 round:G4:1 and:E4:1 round:C4:2 r:r:1",
      "dance:D4:1 chey:E4:0.5 ~dam:F4:0.5 on:E4:1 the:D4:1 ground:C4:2 r:r:2",
      "a:G4:0.5 ~rey:G4:0.5 a:A4:0.5 ~rey:G4:0.5 wig:E4:0.5 ~gle:E4:0.5 wig:D4:0.5 ~gle:C4:0.5 hoo:C5:2 r:r:2",
      "dum:E4:0.5 ~pa:G4:0.5 nav:A4:0.5 ~vin:G4:0.5 ~di:E4:1 gig:D4:0.5 ~gle:E4:0.5 gig:D4:0.5 ~gle:C4:1.5 r:r:2",
    ],
  },
  {
    id: "song_chinna_cloud",
    title: "Chinna Cloud",
    category: "cheer-up",
    bpm: 96,
    chords: ["G", "D", "Em", "C", "G", "D", "C", "G"],
    lines: [
      "Em:G4:1 kaa:A4:1 ~du:B4:1 it's:B4:0.5 o:A4:0.5 ~kay:G4:2 r:r:2",
      "chin:B4:0.5 ~na:A4:0.5 cloud:G4:1 it'll:E4:0.5 float:G4:1 a:A4:0.5 ~way:G4:2 r:r:2",
      "kon:B4:0.5 ~chem:C5:0.5 nav:D5:1 ~vu:B4:1 one:A4:0.5 small:B4:0.5 smile:G4:2 r:r:2",
      "sar:A4:0.5 ~le:B4:0.5 sar:A4:0.5 ~le:G4:0.5 breathe:E4:1 a:F#4:1 while:G4:2 r:r:2",
    ],
  },
  {
    id: "song_padukko_lullaby",
    title: "Padukko Lullaby",
    category: "goodnight",
    bpm: 72,
    chords: ["F", "Bb", "F", "C", "F", "Bb", "C", "F"],
    lines: [
      "Chan:F4:1 ~da:A4:1 ~ma:C5:1 ~ma:A4:1 soft:G4:1 and:A4:1 bright:F4:2",
      "kal:A4:1 ~lu:Bb4:1 moo:C5:1 ~sko:A4:1 sleep:G4:1 tight:F4:2 r:r:1",
      "re:C5:0.5 ~pu:C5:0.5 mal:D5:0.5 ~li:C5:0.5 sun:A4:1 ~shine:G4:1 va:A4:0.5 ~stun:G4:0.5 ~di:F4:2 r:r:1",
      "good:A4:1 ~night:G4:1 good:G4:1 ~night:F4:1 pa:G4:1 ~duk:A4:1 ~ko:F4:2",
    ],
  },
  {
    id: "song_chai_ready",
    title: "Chai Ready",
    category: "good-morning",
    bpm: 112,
    chords: ["D", "G", "D", "A", "D", "G", "A", "D"],
    lines: [
      "Good:D4:0.5 mor:F#4:0.5 ~ning:A4:1 sur:A4:0.5 ~yu:B4:0.5 ~du:A4:1 va:F#4:0.5 ~cha:G4:0.5 ~du:A4:1 r:r:2",
      "chai:B4:1 rea:A4:0.5 ~dy:F#4:0.5 cof:G4:1 ~fee:E4:0.5 rea:F#4:0.5 ~dy:D4:2 r:r:2",
      "le:A4:0.5 ~chi:A4:0.5 stretch:D5:2 chey:B4:0.5 ~yi:A4:1.5 r:r:3",
      "to:F#4:0.5 ~day:G4:0.5 is:A4:0.5 a:B4:0.5 brand:A4:1 new:F#4:1 day:D4:2 r:r:2",
    ],
  },
];

export interface SongNote {
  t: number;
  dur: number;
  freq: number;
  midi: number;
  syllable: string;
  line: number;
}

export interface CaptionLine {
  text: string;
  start: number;
  end: number;
  syllables: { text: string; t: number; dur: number }[];
}

export interface RenderedSong {
  def: SongDef;
  duration: number;
  beat: number;
  notes: SongNote[];
  captions: CaptionLine[];
  chords: { t: number; dur: number; midis: number[] }[];
  visemes: VisemeTimeline;
}

const NOTE_INDEX: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function noteToMidi(note: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(note);
  if (!m) throw new Error(`bad note "${note}"`);
  const acc = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + NOTE_INDEX[m[1]] + acc;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Triad MIDI notes for chord symbols like "C", "Em", "F#", "Bb" (root in octave 3). */
export function chordToMidis(chord: string): number[] {
  const m = /^([A-G][#b]?)(m?)$/.exec(chord);
  if (!m) throw new Error(`bad chord "${chord}"`);
  const root = noteToMidi(`${m[1]}3`);
  return [root, root + (m[2] ? 3 : 4), root + 7];
}

/** Turns a song definition into absolute timings, captions and an approximate viseme timeline. */
export function renderSong(def: SongDef): RenderedSong {
  const beat = 60 / def.bpm;
  const notes: SongNote[] = [];
  const captions: CaptionLine[] = [];
  const cues: VisemeCue[] = [];
  let t = 0;
  def.lines.forEach((line, li) => {
    const cap: CaptionLine = { text: "", start: t, end: t, syllables: [] };
    const words: string[] = [];
    for (const tok of line.trim().split(/\s+/)) {
      const [rawSyl, pitch, beatsStr] = tok.split(":");
      const cont = rawSyl.startsWith("~");
      const syl = cont ? rawSyl.slice(1) : rawSyl;
      const dur = Number(beatsStr) * beat;
      if (!Number.isFinite(dur) || dur <= 0) throw new Error(`bad token "${tok}" in ${def.id}`);
      if (pitch !== "r") {
        const midi = noteToMidi(pitch);
        notes.push({ t, dur, freq: midiToFreq(midi), midi, syllable: syl, line: li });
        cap.syllables.push({ text: syl, t, dur });
        words.push(cont && words.length ? words.pop()! + syl : syl);
        cues.push(...cuesForWord(syl, t, t + dur * 0.85));
      }
      t += dur;
    }
    cap.end = t;
    cap.text = words.join(" ");
    captions.push(cap);
  });
  const bar = beat * 4;
  const chords = def.chords.map((c, i) => ({ t: i * bar, dur: bar, midis: chordToMidis(c) })).filter((c) => c.t < t);
  return {
    def,
    duration: t,
    beat,
    notes,
    captions,
    chords,
    visemes: { approximate: true, source: "lyric syllable timing", cues },
  };
}
