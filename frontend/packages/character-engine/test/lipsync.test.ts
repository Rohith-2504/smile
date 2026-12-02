import { describe, expect, it } from "vitest";
import { VisemeScheduler, cuesForWord, envelope, textToVisemeTimeline, wordToVisemes } from "../src/lipsync";
import { SONGS, noteToMidi, renderSong, chordToMidis } from "../src/songs";
import { songCaption } from "../src/audio";

describe("wordToVisemes", () => {
  it("maps vowels and consonant groups", () => {
    expect(wordToVisemes("mama")).toEqual(["MBP", "A", "MBP", "A"]);
    expect(wordToVisemes("love")).toEqual(["L", "O", "FV", "E"]);
    expect(wordToVisemes("moon")).toEqual(["MBP", "U"]);
    expect(wordToVisemes("feel")).toEqual(["FV", "I", "L"]);
    expect(wordToVisemes("...")).toEqual([]);
  });

  it("collapses repeated visemes", () => {
    expect(wordToVisemes("pmb")).toEqual(["MBP"]);
  });
});

describe("textToVisemeTimeline", () => {
  it("is always labelled approximate", () => {
    expect(textToVisemeTimeline("hello there", { duration: 1 }).approximate).toBe(true);
    expect(textToVisemeTimeline("x", { words: [{ word: "hi", start: 0, end: 0.3 }] }).approximate).toBe(true);
  });

  it("fits cues inside the given duration, in order", () => {
    const tl = textToVisemeTimeline("arey em le sarle", { duration: 2 });
    expect(tl.cues.length).toBeGreaterThan(4);
    let prev = -1;
    for (const c of tl.cues) {
      expect(c.t).toBeGreaterThanOrEqual(prev);
      prev = c.t;
    }
    const last = tl.cues[tl.cues.length - 1];
    expect(last.t + last.dur).toBeLessThanOrEqual(2 + 1e-9);
  });

  it("uses word timings when given", () => {
    const tl = textToVisemeTimeline("", { words: [{ word: "ma", start: 1, end: 1.4 }] });
    expect(tl.cues[0].t).toBeCloseTo(1);
    expect(tl.cues[tl.cues.length - 1].t + tl.cues[tl.cues.length - 1].dur).toBeCloseTo(1.4);
  });

  it("gives vowels more time than consonants", () => {
    const [m, a] = cuesForWord("ma", 0, 1);
    expect(a.dur).toBeGreaterThan(m.dur);
  });
});

describe("VisemeScheduler", () => {
  const tl = { approximate: true, source: "test", cues: [
    { t: 0, dur: 0.2, viseme: "A" as const },
    { t: 0.2, dur: 0.2, viseme: "O" as const },
    { t: 1, dur: 0.2, viseme: "MBP" as const },
  ] };

  it("samples the active viseme at full peak inside a cue", () => {
    const s = new VisemeScheduler(tl, 0.04, 0.06, 0.85);
    expect(s.sample(0.1).viseme_A).toBeCloseTo(0.85);
    expect(s.sample(0.3).viseme_O).toBeCloseTo(0.85);
  });

  it("returns silence between cues and outside the timeline", () => {
    const s = new VisemeScheduler(tl);
    expect(Object.keys(s.sample(0.7))).toHaveLength(0);
    expect(s.isActive(5)).toBe(false);
    expect(s.isActive(0.5)).toBe(true);
  });

  it("supports seeking backwards", () => {
    const s = new VisemeScheduler(tl);
    expect(s.sample(1.1).viseme_MBP).toBeGreaterThan(0);
    expect(s.sample(0.1).viseme_A).toBeGreaterThan(0);
  });

  it("envelope ramps smoothly", () => {
    expect(envelope(-0.02, 0, 1, 0.04, 0.06)).toBeGreaterThan(0);
    expect(envelope(-0.02, 0, 1, 0.04, 0.06)).toBeLessThan(1);
    expect(envelope(0.5, 0, 1, 0.04, 0.06)).toBe(1);
    expect(envelope(1.1, 0, 1, 0.04, 0.06)).toBe(0);
  });
});

describe("original songs", () => {
  it("has at least silly, cheer-up and goodnight songs", () => {
    const cats = new Set(SONGS.map((s) => s.category));
    for (const c of ["silly", "cheer-up", "goodnight"]) expect(cats.has(c as never)).toBe(true);
  });

  it("renders every song with captions, notes and approximate visemes", () => {
    for (const def of SONGS) {
      const r = renderSong(def);
      expect(r.duration).toBeGreaterThan(5);
      expect(r.notes.length).toBeGreaterThan(10);
      expect(r.captions).toHaveLength(def.lines.length);
      expect(r.visemes.approximate).toBe(true);
      expect(r.visemes.cues.length).toBeGreaterThan(10);
      for (const c of r.captions) expect(c.text).not.toMatch(/~/);
    }
  });

  it("joins syllables into words for captions", () => {
    const r = renderSong(SONGS[0]);
    expect(r.captions[0].text).toBe("Bangaladumpa round and round");
  });

  it("finds the active caption syllable", () => {
    const r = renderSong(SONGS[0]);
    const cap = songCaption(r.captions, r.notes[2].t + 0.01)!;
    expect(cap.line).toBe(r.captions[0].text);
    expect(cap.active).toBe(2);
  });

  it("parses notes and chords", () => {
    expect(noteToMidi("A4")).toBe(69);
    expect(noteToMidi("C4")).toBe(60);
    expect(noteToMidi("Bb4")).toBe(70);
    expect(chordToMidis("Em")).toEqual([52, 55, 59]);
  });
});
