import type { SamplerParams } from '../../shared/types.js';

const bufferCache = new Map<string, AudioBuffer>();
const reversedCache = new Map<string, AudioBuffer>();
const pendingLoads = new Map<string, Promise<AudioBuffer | null>>();

export function getCachedSampleBuffer(filename: string): AudioBuffer | undefined {
  return bufferCache.get(filename);
}

const peakCache = new Map<string, number[]>();

export function getSampleWaveformPeaks(filename: string, bars = 64): number[] | null {
  const key = `${filename}::${bars}`;
  const cached = peakCache.get(key);
  if (cached) return cached;
  const buf = bufferCache.get(filename);
  if (!buf) return null;
  const data = buf.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / bars));
  const peaks: number[] = [];
  for (let i = 0; i < bars; i++) {
    let max = 0;
    const start = i * step;
    const end = Math.min(data.length, start + step);
    for (let j = start; j < end; j += Math.max(1, Math.floor(step / 32))) {
      const v = Math.abs(data[j]);
      if (v > max) max = v;
    }
    peaks.push(Math.min(1, max));
  }
  peakCache.set(key, peaks);
  return peaks;
}

export async function loadSampleBuffer(
  ctx: BaseAudioContext,
  filename: string
): Promise<AudioBuffer | null> {
  if (!filename) return null;
  const cached = bufferCache.get(filename);
  if (cached) return cached;

  const inflight = pendingLoads.get(filename);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const resp = await fetch(`/samples/${encodeURIComponent(filename)}`);
      if (!resp.ok) return null;
      const arr = await resp.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      bufferCache.set(filename, decoded);
      return decoded;
    } catch (err) {
      console.warn(`[GravySampler] Failed to decode sample "${filename}":`, err);
      return null;
    } finally {
      pendingLoads.delete(filename);
    }
  })();

  pendingLoads.set(filename, promise);
  return promise;
}

function getReversedBuffer(ctx: BaseAudioContext, filename: string, original: AudioBuffer): AudioBuffer {
  const existing = reversedCache.get(filename);
  if (existing) return existing;
  const rev = ctx.createBuffer(original.numberOfChannels, original.length, original.sampleRate);
  for (let ch = 0; ch < original.numberOfChannels; ch++) {
    const src = original.getChannelData(ch);
    const dst = rev.getChannelData(ch);
    for (let i = 0; i < src.length; i++) {
      dst[i] = src[src.length - 1 - i];
    }
  }
  reversedCache.set(filename, rev);
  return rev;
}

export function playSamplerNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  params: SamplerParams,
  midi: number,
  startTime: number,
  durationSec: number,
  velocity: number,
  notePan = 0,
  slideTo?: { targetMidi: number; slideStartTime: number; slideEndTime: number }
): void {
  const buf = bufferCache.get(params.sampleFile);
  if (!buf) {
    // Trigger background load so subsequent notes play immediately
    if (params.sampleFile) void loadSampleBuffer(ctx, params.sampleFile);
    return;
  }

  const now = Math.max(ctx.currentTime, startTime);
  const vel = Math.max(0.05, Math.min(1, velocity));
  const activeBuf = params.reverse ? getReversedBuffer(ctx, params.sampleFile, buf) : buf;

  const src = ctx.createBufferSource();
  src.buffer = activeBuf;

  // Beat Slicer (Slicex) mode: map MIDI keys directly to independent audio slices at unity pitch!
  const matchedSlice = params.sliceMode && params.slices?.length
    ? params.slices.find((s) => s.midi === midi) || params.slices[Math.abs(midi - 48) % params.slices.length]
    : null;

  const baseRate = matchedSlice
    ? Math.pow(2, (params.tune || 0) / 12)
    : Math.pow(2, (midi - (params.rootMidi ?? 60) + (params.tune || 0)) / 12);
  src.playbackRate.setValueAtTime(Math.max(0.05, Math.min(8, baseRate)), now);

  if (slideTo && !matchedSlice) {
    const targetRate = Math.pow(2, (slideTo.targetMidi - (params.rootMidi ?? 60) + (params.tune || 0)) / 12);
    const sStart = Math.max(now, slideTo.slideStartTime);
    const sEnd = Math.max(sStart + 0.015, slideTo.slideEndTime);
    src.playbackRate.setValueAtTime(Math.max(0.05, Math.min(8, baseRate)), sStart);
    src.playbackRate.exponentialRampToValueAtTime(Math.max(0.05, Math.min(8, targetRate)), sEnd);
  }

  const trimStartNorm = matchedSlice ? matchedSlice.start : params.trimStart || 0;
  const trimEndNorm = matchedSlice ? matchedSlice.end : params.trimEnd || 1;
  const trimStartSec = Math.max(0, Math.min(0.95, trimStartNorm)) * activeBuf.duration;
  const trimEndSec = Math.max(trimStartSec + 0.02, Math.min(1, trimEndNorm) * activeBuf.duration);

  if (params.loop) {
    src.loop = true;
    src.loopStart = trimStartSec;
    src.loopEnd = trimEndSec;
  }

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(Math.max(80, Math.min(18000, params.filterCutoff || 16000)), now);
  filter.Q.setValueAtTime(Math.max(0.5, Math.min(16, params.filterResonance || 0.8)), now);

  const env = params.ampEnv;
  const amp = ctx.createGain();
  const noteOff = now + Math.max(0.03, durationSec);
  const stopTime = noteOff + Math.max(0.02, env.release) + 0.05;
  const peak = vel * 0.9;
  const sustain = Math.max(0.0001, peak * Math.max(0.001, env.sustain));

  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(peak, now + Math.max(0.002, env.attack));
  amp.gain.exponentialRampToValueAtTime(sustain, now + Math.max(0.002, env.attack) + Math.max(0.008, env.decay));
  amp.gain.setValueAtTime(sustain, noteOff);
  amp.gain.exponentialRampToValueAtTime(0.0001, noteOff + Math.max(0.015, env.release));

  src.connect(filter);
  filter.connect(amp);

  if (Math.abs(notePan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, notePan)), now);
    amp.connect(panner);
    panner.connect(destination);
  } else {
    amp.connect(destination);
  }

  if (params.loop) {
    src.start(now, trimStartSec);
    src.stop(stopTime);
  } else {
    const maxSampleDur = (trimEndSec - trimStartSec) / Math.max(0.05, baseRate);
    src.start(now, trimStartSec, trimEndSec - trimStartSec);
    src.stop(Math.min(stopTime, now + maxSampleDur + 0.08));
  }
}
