/** Lightweight zero-download environmental ambience via Web Audio API. Strictly gated by visitor sound preference. */
import type { StageEnv } from "../character/Stage";

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let noiseSource: AudioBufferSourceNode | null = null;
let filterNode: BiquadFilterNode | null = null;
let currentEnv: StageEnv | null = null;

function ensureGraph() {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    ctx = new AC();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    filterNode = ctx.createBiquadFilter();
    filterNode.type = "bandpass";
    filterNode.frequency.value = 900;
    filterNode.Q.value = 0.7;

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 1.4;
    }
    noiseSource = ctx.createBufferSource();
    noiseSource.buffer = buf;
    noiseSource.loop = true;
    noiseSource.connect(filterNode);
    filterNode.connect(masterGain);
    masterGain.connect(ctx.destination);
    noiseSource.start();
  }
  return { ctx, masterGain: masterGain!, filterNode: filterNode! };
}

const ENV_AUDIO: Record<StageEnv, { gain: number; freq: number; type: BiquadFilterType }> = {
  room: { gain: 0.012, freq: 380, type: "lowpass" },
  cafe: { gain: 0.022, freq: 520, type: "lowpass" },
  garden: { gain: 0.024, freq: 720, type: "bandpass" },
  rainy: { gain: 0.055, freq: 1450, type: "bandpass" },
  picnic: { gain: 0.025, freq: 820, type: "bandpass" },
};

export function syncEnvironmentAudio(env: StageEnv, enabled: boolean) {
  currentEnv = env;
  if (!enabled) {
    if (ctx && masterGain) {
      try {
        masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      } catch {
        /* ignore closed audio context */
      }
    }
    return;
  }
  const graph = ensureGraph();
  if (!graph) return;
  if (graph.ctx.state === "suspended") {
    void graph.ctx.resume().catch(() => undefined);
  }
  const profile = ENV_AUDIO[currentEnv];
  try {
    graph.filterNode.type = profile.type;
    graph.filterNode.frequency.setTargetAtTime(profile.freq, graph.ctx.currentTime, 0.2);
    graph.masterGain.gain.setTargetAtTime(profile.gain, graph.ctx.currentTime, 0.25);
  } catch {
    /* ignore transient */
  }
}
