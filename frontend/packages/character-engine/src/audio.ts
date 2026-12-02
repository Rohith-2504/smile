import { cuesForWord } from "./lipsync";
import { renderSong, type CaptionLine, type RenderedSong, type SongDef } from "./songs";
import type { VisemeTimeline } from "./types";

export type AudioState = "idle" | "playing" | "paused";
export type AudioKind = "song" | "speech";

export interface AudioStatus {
  state: AudioState;
  kind: AudioKind | null;
  id: string | null;
  title: string | null;
  time: number;
  duration: number | null;
  volume: number;
  muted: boolean;
  /** Always present while playing: describes how lip-sync timing was obtained. */
  lipSyncLabel: string | null;
}

export interface Caption {
  line: string;
  /** Index of the active syllable inside `syllables`, or -1. */
  active: number;
  syllables: string[];
}

export type AudioEndReason = "ended" | "stopped";

export const SONG_AUDIO_LABEL = "Synth demo audio · lyric-timed approximate lip-sync";
export const SPEECH_AUDIO_LABEL = "Browser speech · word-boundary approximate lip-sync";

/**
 * AudioController: one playback at a time (a synthesised original song or browser speech).
 * Never autoplays. Every playback starts from an explicit call (a user gesture in the UI).
 * `stop()` silences immediately and notifies listeners so the character can return to IDLE.
 */
export class AudioController {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sources: AudioScheduledSourceNode[] = [];
  private song: RenderedSong | null = null;
  private t0 = 0;
  private _state: AudioState = "idle";
  private _kind: AudioKind | null = null;
  private _volume = 0.8;
  private _muted = false;
  private endListeners = new Set<(reason: AudioEndReason, kind: AudioKind) => void>();
  private changeListeners = new Set<() => void>();
  private _timeline: VisemeTimeline = { approximate: true, source: "none", cues: [] };

  // speech clock
  private speechText = "";
  private speechStart = 0;
  private speechPausedAt = 0;
  private speechPausedTotal = 0;
  private utterance: SpeechSynthesisUtterance | null = null;

  get state(): AudioState {
    return this._state;
  }
  get timeline(): VisemeTimeline {
    return this._timeline;
  }

  onEnd(fn: (reason: AudioEndReason, kind: AudioKind) => void): () => void {
    this.endListeners.add(fn);
    return () => this.endListeners.delete(fn);
  }
  onChange(fn: () => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }

  setVolume(v: number): void {
    this._volume = Math.min(1, Math.max(0, v));
    this.applyGain();
    this.emitChange();
  }
  setMuted(m: boolean): void {
    this._muted = m;
    this.applyGain();
    if (m && this._kind === "speech") speechSynthesis.cancel();
    this.emitChange();
  }
  get volume(): number {
    return this._volume;
  }
  get muted(): boolean {
    return this._muted;
  }

  /** Seconds since playback start on the audio clock (pauses excluded). */
  currentTime(): number {
    if (this._kind === "song" && this.ctx) return Math.max(0, this.ctx.currentTime - this.t0);
    if (this._kind === "speech") {
      const now = this._state === "paused" ? this.speechPausedAt : performance.now();
      return Math.max(0, (now - this.speechStart - this.speechPausedTotal) / 1000);
    }
    return 0;
  }

  status(): AudioStatus {
    return {
      state: this._state,
      kind: this._kind,
      id: this._kind === "song" ? this.song?.def.id ?? null : this._kind === "speech" ? "speech" : null,
      title: this._kind === "song" ? this.song?.def.title ?? null : this._kind === "speech" ? this.speechText.slice(0, 40) : null,
      time: this.currentTime(),
      duration: this._kind === "song" ? this.song?.duration ?? null : null,
      volume: this._volume,
      muted: this._muted,
      lipSyncLabel: this._kind === "song" ? SONG_AUDIO_LABEL : this._kind === "speech" ? SPEECH_AUDIO_LABEL : null,
    };
  }

  caption(): Caption | null {
    if (this._kind === "song" && this.song) return songCaption(this.song.captions, this.currentTime());
    if (this._kind === "speech") return { line: this.speechText, active: -1, syllables: [] };
    return null;
  }

  async playSong(def: SongDef): Promise<RenderedSong> {
    this.stop();
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") await ctx.resume();
    const song = renderSong(def);
    this.song = song;
    this._kind = "song";
    this._timeline = song.visemes;
    this.t0 = ctx.currentTime + 0.12;
    this.scheduleSong(ctx, song, this.t0);
    this._state = "playing";
    this.emitChange();
    return song;
  }

  /** Browser speech synthesis with approximate word-boundary visemes. Optional feature. */
  speak(text: string, lang = "en-IN"): boolean {
    if (typeof speechSynthesis === "undefined") return false;
    this.stop();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.volume = this._muted ? 0 : this._volume;
    this.utterance = u;
    this.speechText = text;
    this._kind = "speech";
    this._timeline = { approximate: true, source: "speech boundary events", cues: [] };
    this.speechStart = performance.now();
    this.speechPausedTotal = 0;
    u.onstart = () => {
      this.speechStart = performance.now();
    };
    u.onboundary = (e) => {
      if (e.name && e.name !== "word") return;
      const word = /^\S+/.exec(text.slice(e.charIndex))?.[0] ?? "";
      const t = this.currentTime();
      const dur = Math.max(0.15, word.replace(/[^a-z]/gi, "").length * 0.07);
      this._timeline.cues.push(...cuesForWord(word, t, t + dur));
    };
    u.onend = () => {
      if (this.utterance === u) this.finish("ended");
    };
    u.onerror = () => {
      if (this.utterance === u) this.finish("stopped");
    };
    speechSynthesis.speak(u);
    this._state = "playing";
    this.emitChange();
    return true;
  }

  async pause(): Promise<void> {
    if (this._state !== "playing") return;
    if (this._kind === "song" && this.ctx) await this.ctx.suspend();
    if (this._kind === "speech") {
      speechSynthesis.pause();
      this.speechPausedAt = performance.now();
    }
    this._state = "paused";
    this.emitChange();
  }

  async resume(): Promise<void> {
    if (this._state !== "paused") return;
    if (this._kind === "song" && this.ctx) await this.ctx.resume();
    if (this._kind === "speech") {
      speechSynthesis.resume();
      this.speechPausedTotal += performance.now() - this.speechPausedAt;
    }
    this._state = "playing";
    this.emitChange();
  }

  /** Immediately silences everything. */
  stop(): void {
    if (this._state === "idle") return;
    this.finish("stopped");
  }

  /** Call once per frame. Detects natural end of a song. */
  update(): void {
    if (this._kind === "song" && this._state === "playing" && this.song && this.currentTime() > this.song.duration + 0.4) {
      this.finish("ended");
    }
  }

  dispose(): void {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }

  private finish(reason: AudioEndReason): void {
    const kind = this._kind;
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
      s.disconnect();
    }
    this.sources = [];
    if (kind === "song" && this.ctx?.state === "suspended") void this.ctx.resume();
    if (kind === "speech") {
      this.utterance = null;
      speechSynthesis.cancel();
    }
    this._state = "idle";
    this._kind = null;
    this.song = null;
    this._timeline = { approximate: true, source: "none", cues: [] };
    if (kind) for (const l of this.endListeners) l(reason, kind);
    this.emitChange();
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.applyGain();
    }
    return this.ctx;
  }

  private applyGain(): void {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this._muted ? 0 : this._volume, this.ctx.currentTime, 0.01);
  }

  private scheduleSong(ctx: AudioContext, song: RenderedSong, t0: number): void {
    const out = this.master!;
    // Lead "voice": triangle + gentle vibrato.
    for (const n of song.notes) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const vib = ctx.createOscillator();
      const vibGain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = n.freq;
      vib.frequency.value = 5.5;
      vibGain.gain.value = n.freq * 0.006;
      vib.connect(vibGain).connect(osc.frequency);
      const start = t0 + n.t;
      const end = start + n.dur * 0.92;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(0.22, start + 0.03);
      g.gain.setTargetAtTime(0.15, start + 0.05, 0.15);
      g.gain.setTargetAtTime(0, end - 0.02, 0.04);
      osc.connect(g).connect(out);
      osc.start(start);
      osc.stop(end + 0.25);
      vib.start(start);
      vib.stop(end + 0.25);
      this.sources.push(osc, vib);
    }
    // Soft backing pad + bass on beats.
    for (const c of song.chords) {
      for (const midi of c.midis) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
        const s = t0 + c.t;
        g.gain.setValueAtTime(0, s);
        g.gain.linearRampToValueAtTime(0.045, s + 0.2);
        g.gain.setTargetAtTime(0, s + c.dur - 0.15, 0.08);
        osc.connect(g).connect(out);
        osc.start(s);
        osc.stop(s + c.dur + 0.3);
        this.sources.push(osc);
      }
      for (let b = 0; b < 4; b++) {
        const s = t0 + c.t + b * song.beat;
        if (s - t0 >= song.duration) break;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 440 * Math.pow(2, (c.midis[0] - 12 - 69) / 12);
        g.gain.setValueAtTime(0.12, s);
        g.gain.exponentialRampToValueAtTime(0.001, s + song.beat * 0.8);
        osc.connect(g).connect(out);
        osc.start(s);
        osc.stop(s + song.beat);
        this.sources.push(osc);
      }
    }
  }

  private emitChange(): void {
    for (const l of this.changeListeners) l();
  }
}

/** Finds the caption line and active syllable for time `t`. Pure, exported for tests. */
export function songCaption(lines: CaptionLine[], t: number): Caption | null {
  if (!lines.length) return null;
  let line = lines.find((l) => t >= l.start && t < l.end) ?? (t < lines[0].start ? lines[0] : lines[lines.length - 1]);
  const active = line.syllables.findIndex((s) => t >= s.t && t < s.t + s.dur);
  return { line: line.text, active, syllables: line.syllables.map((s) => s.text) };
}
