import type { WavetableBankId, WavetableParams } from '../../shared/types.js';
import { midiToFreq } from '../../shared/theory.js';
import { getSoftClipCurve, type PitchSlideSpec } from './FluxSynth.js';

const HARMONICS = 48;
const FRAMES_PER_BANK = 8;

// Cache generated PeriodicWave frames per AudioContext + bank so voice startup is instant (<0.1ms)
const bankCache = new WeakMap<BaseAudioContext, Map<WavetableBankId, PeriodicWave[]>>();

function buildBankHarmonics(bank: WavetableBankId, pos: number): { real: Float32Array; imag: Float32Array } {
  const real = new Float32Array(HARMONICS);
  const imag = new Float32Array(HARMONICS);

  for (let k = 1; k < HARMONICS; k++) {
    let amp = 0;
    if (bank === 'digital') {
      // Morph from clean sine -> square -> rich digital sawtooth with spectral notches
      const saw = 1 / k;
      const sq = k % 2 === 1 ? 1.2 / k : 0;
      const notch = 0.65 + 0.35 * Math.cos(k * (0.4 + pos * 2.4));
      amp = (sq * (1 - pos) + saw * pos) * notch;
    } else if (bank === 'growl') {
      // Dubstep / Monster formant growl: moving twin spectral peaks + metallic odd harmonics
      const f1 = 2 + pos * 9;
      const f2 = 8 + pos * 18;
      const peak1 = Math.exp(-Math.pow((k - f1) / 2.2, 2));
      const peak2 = Math.exp(-Math.pow((k - f2) / 3.4, 2));
      amp = (k === 1 ? 0.9 : 0) + (peak1 * 0.85 + peak2 * 0.6) / Math.pow(k, 0.35);
    } else if (bank === 'vocalFormant') {
      // Vowel morph: OO -> AH -> EE -> AI
      const f1 = 2.5 + pos * 4.5;
      const f2 = 6 + Math.sin(pos * Math.PI) * 14 + pos * 8;
      const p1 = Math.exp(-Math.pow((k - f1) / 1.8, 2));
      const p2 = Math.exp(-Math.pow((k - f2) / 2.6, 2));
      amp = (k === 1 ? 0.85 : 0) + (p1 * 0.9 + p2 * 0.65) / Math.pow(k, 0.45);
    } else if (bank === 'acid') {
      // Squelchy 303-like resonant harmonic bump sweeping upward
      const center = 3 + pos * 22;
      const resPeak = Math.exp(-Math.pow((k - center) / 2.4, 2)) * 1.1;
      amp = (1 / Math.pow(k, 0.85)) * (0.55 + resPeak);
    } else if (bank === 'glass') {
      // Bell / crystal sparse upper-harmonic shimmer
      const sparse = k === 1 || k === 2 || k === 3 || k === 5 || k === 7 || k === 11 || k === 15 || k === 21;
      amp = sparse ? (1 / Math.pow(k, 0.65)) * (k <= 3 ? 1 : 0.25 + pos * 0.95) : 0.04 * pos / k;
    } else if (bank === 'reese') {
      // Thick detuned neuro bass with phased hollow mids
      const comb = Math.abs(Math.sin(k * (0.35 + pos * 1.6)));
      amp = (1 / Math.pow(k, 0.72)) * (0.4 + 0.85 * comb);
    } else if (bank === 'organHarmonic') {
      // Drawbar additive harmonics morphing from mellow jazz to full gospel/synth organ
      const drawbars: Record<number, number> = { 1: 1.0, 2: 0.75, 3: 0.6 * pos + 0.2, 4: 0.55 * pos + 0.15, 6: 0.45 * pos, 8: 0.5 * pos, 12: 0.3 * pos };
      amp = drawbars[k] || 0;
    } else {
      // cyberBrass: bold brassy saw/pulse hybrid with bright upper bite
      const bright = Math.pow(k, -(0.95 - pos * 0.45));
      const pulse = Math.sin(k * Math.PI * (0.25 + pos * 0.25));
      amp = bright * (0.65 + 0.35 * Math.abs(pulse));
    }
    imag[k] = amp;
  }

  return { real, imag };
}

function getWavetableFrames(ctx: BaseAudioContext, bank: WavetableBankId): PeriodicWave[] {
  let ctxMap = bankCache.get(ctx);
  if (!ctxMap) {
    ctxMap = new Map();
    bankCache.set(ctx, ctxMap);
  }
  let frames = ctxMap.get(bank);
  if (!frames) {
    frames = [];
    for (let f = 0; f < FRAMES_PER_BANK; f++) {
      const pos = f / (FRAMES_PER_BANK - 1);
      const { real, imag } = buildBankHarmonics(bank, pos);
      frames.push(ctx.createPeriodicWave(real, imag, { disableNormalization: false }));
    }
    ctxMap.set(bank, frames);
  }
  return frames;
}

/**
 * Generates normalized preview waveform points for the InstrumentRack SVG Wavetable Display.
 */
export function computeWavetablePreviewPoints(bank: WavetableBankId, pos: number, samples = 96): number[] {
  const { imag } = buildBankHarmonics(bank, Math.max(0, Math.min(1, pos)));
  const pts: number[] = [];
  let maxAbs = 0.001;
  for (let i = 0; i < samples; i++) {
    const theta = (i / (samples - 1)) * Math.PI * 2;
    let sum = 0;
    for (let k = 1; k < HARMONICS; k++) {
      if (imag[k] !== 0) sum += imag[k] * Math.sin(k * theta);
    }
    pts.push(sum);
    if (Math.abs(sum) > maxAbs) maxAbs = Math.abs(sum);
  }
  return pts.map((v) => v / maxAbs);
}

/**
 * GravyWave — Serum / Vital-Style Polyphonic Wavetable Synthesizer
 * Supports dual-frame real-time wavetable crossfade morphing (position + LFO),
 * FM-from-Mod crunch, stereo unison, resonant filter + ADSR, drive, and FL Pitch Slides!
 */
export function playWavetableNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  params: WavetableParams,
  midi: number,
  startTime: number,
  durationSec: number,
  velocity: number,
  notePan = 0,
  slideTo?: PitchSlideSpec
): void {
  const now = Math.max(ctx.currentTime, startTime);
  const vel = Math.max(0.05, Math.min(1, velocity));
  const freq = midiToFreq(midi);
  const targetFreq = slideTo ? midiToFreq(slideTo.targetMidi) : freq;

  const amp = params.ampEnv;
  const filtEnv = params.filterEnv;
  const noteOffTime = now + Math.max(0.03, durationSec);
  const stopTime = noteOffTime + Math.max(0.02, amp.release) + 0.08;

  const frames = getWavetableFrames(ctx, params.bank || 'digital');
  const posClamped = Math.max(0, Math.min(1, params.position ?? 0.5));
  const scaledPos = posClamped * (FRAMES_PER_BANK - 1);
  const idxA = Math.min(FRAMES_PER_BANK - 2, Math.floor(scaledPos));
  const idxB = idxA + 1;
  const baseFrac = scaledPos - idxA;

  const oscSum = ctx.createGain();
  oscSum.gain.value = 0.58;

  // Dual-frame crossfade buses for real-time wavetable morphing
  const busA = ctx.createGain();
  const busB = ctx.createGain();
  busA.gain.setValueAtTime(1 - baseFrac, now);
  busB.gain.setValueAtTime(baseFrac, now);
  busA.connect(oscSum);
  busB.connect(oscSum);

  // Morph LFO modulates crossfade between frame A and frame B!
  let morphLfo: OscillatorNode | null = null;
  if (params.morphLfoDepth > 0.01 && params.morphLfoRate > 0.02) {
    morphLfo = ctx.createOscillator();
    morphLfo.type = 'sine';
    morphLfo.frequency.setValueAtTime(params.morphLfoRate, now);
    const lfoPos = ctx.createGain();
    const lfoNeg = ctx.createGain();
    const depth = Math.min(0.48, params.morphLfoDepth * 0.48);
    lfoPos.gain.value = depth;
    lfoNeg.gain.value = -depth;
    morphLfo.connect(lfoPos);
    morphLfo.connect(lfoNeg);
    lfoPos.connect(busB.gain);
    lfoNeg.connect(busA.gain);
    morphLfo.start(now);
    morphLfo.stop(stopTime);
  }

  // Resonant filter + clamped Filter ADSR
  const filter = ctx.createBiquadFilter();
  filter.type = params.filterType || 'lowpass';
  filter.Q.setValueAtTime(Math.max(0.5, Math.min(20, params.filterResonance)), now);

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

  // Clamped Amp ADSR
  const ampGain = ctx.createGain();
  const peakGain = vel * 0.46;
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

  // Optional FM-from-Mod oscillator for dubstep/metallic/hyperpop bite
  let fmGain: GainNode | null = null;
  if (params.fmAmount > 0.02) {
    const fmOsc = ctx.createOscillator();
    fmOsc.type = 'sine';
    scheduleFreq(fmOsc, 2.0);
    fmGain = ctx.createGain();
    fmGain.gain.setValueAtTime(freq * params.fmAmount * 2.4, now);
    fmOsc.connect(fmGain);
    fmOsc.start(now);
    fmOsc.stop(stopTime);
  }

  // Unison Wavetable Voices (crossfaded across frames[idxA] & frames[idxB])
  const voices = Math.max(1, Math.min(7, Math.round(params.unisonVoices || 1)));
  const spread = params.unisonSpread || 0;
  const perVoice = 0.85 / Math.sqrt(voices);

  for (let i = 0; i < voices; i++) {
    const norm = voices === 1 ? 0 : (i / (voices - 1)) * 2 - 1;
    const detune = norm * spread;

    const oscA = ctx.createOscillator();
    oscA.setPeriodicWave(frames[idxA]);
    scheduleFreq(oscA, 1);
    oscA.detune.setValueAtTime(detune, now);
    if (fmGain) fmGain.connect(oscA.frequency);

    const oscB = ctx.createOscillator();
    oscB.setPeriodicWave(frames[idxB]);
    scheduleFreq(oscB, 1);
    oscB.detune.setValueAtTime(detune, now);
    if (fmGain) fmGain.connect(oscB.frequency);

    const gA = ctx.createGain();
    const gB = ctx.createGain();
    gA.gain.value = perVoice;
    gB.gain.value = perVoice;

    if (voices > 1 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(norm * 0.72, now);
      oscA.connect(gA);
      gA.connect(p);
      p.connect(busA);

      const pB = ctx.createStereoPanner();
      pB.pan.setValueAtTime(norm * 0.72, now);
      oscB.connect(gB);
      gB.connect(pB);
      pB.connect(busB);
    } else {
      oscA.connect(gA);
      gA.connect(busA);
      oscB.connect(gB);
      gB.connect(busB);
    }

    oscA.start(now);
    oscA.stop(stopTime);
    oscB.start(now);
    oscB.stop(stopTime);
  }

  // Sub Oscillator (-1 octave pure sine foundation)
  if (params.subGain > 0.01) {
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    scheduleFreq(sub, 0.5);
    const subG = ctx.createGain();
    subG.gain.value = params.subGain * 0.65;
    sub.connect(subG);
    subG.connect(oscSum);
    sub.start(now);
    sub.stop(stopTime);
  }
}
