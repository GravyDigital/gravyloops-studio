import type { SynthParams } from '../../shared/types.js';
import { midiToFreq } from '../../shared/theory.js';

export interface PitchSlideSpec {
  targetMidi: number;
  slideStartTime: number;
  slideEndTime: number;
}

const cachedNoiseBuffer: WeakMap<BaseAudioContext, AudioBuffer> = new WeakMap();
const cachedDriveCurves: Map<number, Float32Array<ArrayBuffer>> = new Map();

function getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const existing = cachedNoiseBuffer.get(ctx);
  if (existing) return existing;
  const length = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer.set(ctx, buffer);
  return buffer;
}

export function getSoftClipCurve(amount: number): Float32Array<ArrayBuffer> {
  const key = Math.round(amount * 100);
  const cached = cachedDriveCurves.get(key);
  if (cached) return cached;
  const n = 512;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const k = 1 + amount * 18;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  cachedDriveCurves.set(key, curve);
  return curve;
}

export function playSynthNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  params: SynthParams,
  midi: number,
  startTime: number,
  durationSec: number,
  velocity: number,
  notePan = 0,
  slideTo?: PitchSlideSpec
): void {
  const now = Math.max(ctx.currentTime, startTime);
  const freq = midiToFreq(midi);
  const targetFreq = slideTo ? midiToFreq(slideTo.targetMidi) : freq;
  const vel = Math.max(0.05, Math.min(1, velocity));
  const amp = params.ampEnv;
  const filtEnv = params.filterEnv;

  const noteOffTime = now + Math.max(0.03, durationSec);
  const stopTime = noteOffTime + Math.max(0.02, amp.release) + 0.08;

  const oscSum = ctx.createGain();
  oscSum.gain.value = 0.55;

  const filter = ctx.createBiquadFilter();
  filter.type = params.filterType;
  filter.Q.setValueAtTime(Math.max(0.5, Math.min(20, params.filterResonance)), now);

  // Key-tracked + velocity-sensitive filter envelope (clamped to noteOffTime so short notes never overlap ramps)
  const baseCutoff = Math.max(40, Math.min(18000, params.filterCutoff));
  const envAmt = params.filterEnvAmount * (0.4 + 0.6 * vel);
  const peakCutoff = Math.max(40, Math.min(19000, baseCutoff + envAmt));
  const sustainCutoff = Math.max(40, Math.min(19000, baseCutoff + envAmt * filtEnv.sustain));
  const fAtkEnd = Math.min(noteOffTime, now + Math.max(0.002, filtEnv.attack));
  const fDecEnd = Math.min(noteOffTime, fAtkEnd + Math.max(0.005, filtEnv.decay));

  filter.frequency.setValueAtTime(baseCutoff, now);
  filter.frequency.linearRampToValueAtTime(peakCutoff, fAtkEnd);
  if (fDecEnd > fAtkEnd + 0.001) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, sustainCutoff), fDecEnd);
  }
  filter.frequency.setValueAtTime(Math.max(40, fDecEnd < noteOffTime ? sustainCutoff : peakCutoff), noteOffTime);
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(40, baseCutoff),
    noteOffTime + Math.max(0.015, filtEnv.release)
  );

  // Amp ADSR envelope (clamped to noteOffTime)
  const ampGain = ctx.createGain();
  const peakGain = vel * 0.45;
  const sustainGain = Math.max(0.0001, peakGain * Math.max(0.001, amp.sustain));
  const aAtkEnd = Math.min(noteOffTime, now + Math.max(0.002, amp.attack));
  const aDecEnd = Math.min(noteOffTime, aAtkEnd + Math.max(0.008, amp.decay));

  ampGain.gain.setValueAtTime(0.0001, now);
  ampGain.gain.linearRampToValueAtTime(peakGain, aAtkEnd);
  if (aDecEnd > aAtkEnd + 0.001) {
    ampGain.gain.exponentialRampToValueAtTime(sustainGain, aDecEnd);
  }
  ampGain.gain.setValueAtTime(aDecEnd < noteOffTime ? sustainGain : peakGain, noteOffTime);
  ampGain.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + Math.max(0.015, amp.release));

  oscSum.connect(filter);
  let tail: AudioNode = filter;

  if (params.drive > 0.02) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = getSoftClipCurve(params.drive);
    shaper.oversample = '2x';
    tail.connect(shaper);
    tail = shaper;
  }

  tail.connect(ampGain);

  if (Math.abs(notePan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, notePan)), now);
    ampGain.connect(panner);
    panner.connect(destination);
  } else {
    ampGain.connect(destination);
  }

  const oscillators: OscillatorNode[] = [];

  const scheduleFreq = (osc: OscillatorNode, mult: number) => {
    const f0 = Math.max(18, freq * mult);
    osc.frequency.setValueAtTime(f0, now);
    if (slideTo) {
      const f1 = Math.max(18, targetFreq * mult);
      const sStart = Math.max(now, slideTo.slideStartTime);
      const sEnd = Math.max(sStart + 0.015, slideTo.slideEndTime);
      osc.frequency.setValueAtTime(f0, sStart);
      osc.frequency.exponentialRampToValueAtTime(f1, sEnd);
    }
  };

  const addOscLayer = (
    wave: SynthParams['osc1Wave'],
    mult: number,
    baseDetune: number,
    gainVal: number,
    allowUnison: boolean
  ) => {
    if (gainVal <= 0.001) return;
    const isSuperSaw = wave === 'supersaw';
    const voiceCount = allowUnison
      ? Math.max(1, isSuperSaw ? Math.max(3, params.unisonVoices) : params.unisonVoices)
      : 1;
    const spread = isSuperSaw ? Math.max(14, params.unisonSpread) : params.unisonSpread;
    const actualType: OscillatorType = isSuperSaw ? 'sawtooth' : wave;
    const perVoiceGain = gainVal / Math.sqrt(voiceCount);

    for (let i = 0; i < voiceCount; i++) {
      const osc = ctx.createOscillator();
      osc.type = actualType;
      scheduleFreq(osc, mult);
      const norm = voiceCount === 1 ? 0 : (i / (voiceCount - 1)) * 2 - 1;
      osc.detune.setValueAtTime(baseDetune + norm * spread, now);

      const g = ctx.createGain();
      g.gain.value = perVoiceGain;

      if (voiceCount > 1 && typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner();
        p.pan.value = norm * 0.65;
        osc.connect(g);
        g.connect(p);
        p.connect(oscSum);
      } else {
        osc.connect(g);
        g.connect(oscSum);
      }

      osc.start(now);
      osc.stop(stopTime);
      oscillators.push(osc);
    }
  };

  addOscLayer(params.osc1Wave, 1, params.osc1Detune, params.osc1Gain, true);
  addOscLayer(params.osc2Wave, Math.pow(2, params.osc2Octave || 0), params.osc2Detune, params.osc2Gain, false);

  if (params.subOscGain > 0.01) {
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    scheduleFreq(sub, 0.5);
    const subG = ctx.createGain();
    subG.gain.value = params.subOscGain * 0.85;
    sub.connect(subG);
    subG.connect(oscSum);
    sub.start(now);
    sub.stop(stopTime);
    oscillators.push(sub);
  }

  if (params.noiseGain > 0.005) {
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    noise.loop = true;
    const nG = ctx.createGain();
    nG.gain.value = params.noiseGain * 0.45;
    noise.connect(nG);
    nG.connect(oscSum);
    noise.start(now);
    noise.stop(stopTime);
  }

  if (params.lfoTarget !== 'none' && params.lfoDepth > 0.005 && params.lfoRate > 0) {
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(params.lfoRate, now);
    const lfoGain = ctx.createGain();

    if (params.lfoTarget === 'filter') {
      lfoGain.gain.value = params.lfoDepth * 1800;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
    } else if (params.lfoTarget === 'pitch') {
      lfoGain.gain.value = params.lfoDepth * 35;
      lfo.connect(lfoGain);
      for (const osc of oscillators) {
        lfoGain.connect(osc.detune);
      }
    } else if (params.lfoTarget === 'amp') {
      lfoGain.gain.value = params.lfoDepth * peakGain * 0.35;
      lfo.connect(lfoGain);
      lfoGain.connect(ampGain.gain);
    }

    lfo.start(now);
    lfo.stop(stopTime);
  }
}
