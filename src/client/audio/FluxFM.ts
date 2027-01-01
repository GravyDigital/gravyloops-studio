import type { FmParams } from '../../shared/types.js';
import { midiToFreq } from '../../shared/theory.js';

export function playFmNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  params: FmParams,
  midi: number,
  startTime: number,
  durationSec: number,
  velocity: number,
  notePan = 0
): void {
  const now = Math.max(ctx.currentTime, startTime);
  const freq = midiToFreq(midi);
  const vel = Math.max(0.05, Math.min(1, velocity));
  const amp = params.ampEnv;
  const noteOff = now + Math.max(0.03, durationSec);
  const stopTime = noteOff + Math.max(0.02, amp.release) + 0.08;

  // Carrier pair (subtle stereo width if detune > 0)
  const carrierL = ctx.createOscillator();
  carrierL.type = params.carrierWave || 'sine';
  carrierL.frequency.setValueAtTime(freq, now);
  carrierL.detune.setValueAtTime(-(params.detune || 0), now);

  const carrierR = ctx.createOscillator();
  carrierR.type = params.carrierWave || 'sine';
  carrierR.frequency.setValueAtTime(freq, now);
  carrierR.detune.setValueAtTime(params.detune || 0, now);

  // Modulator 1 -> Carrier frequency
  const mod1 = ctx.createOscillator();
  mod1.type = 'sine';
  mod1.frequency.setValueAtTime(freq * params.mod1Ratio, now);

  const mod1Gain = ctx.createGain();
  const m1Peak = Math.max(0.01, params.mod1Index * (0.35 + 0.65 * vel) * (freq / 261.63));
  mod1Gain.gain.setValueAtTime(m1Peak, now);
  mod1Gain.gain.exponentialRampToValueAtTime(
    Math.max(0.01, m1Peak * 0.06),
    now + Math.max(0.02, params.mod1Decay)
  );

  // Modulator 2 -> Carrier frequency (adds tine/bell/harmonic shimmer)
  const mod2 = ctx.createOscillator();
  mod2.type = params.feedback > 0.25 ? 'triangle' : 'sine';
  mod2.frequency.setValueAtTime(freq * params.mod2Ratio, now);

  const mod2Gain = ctx.createGain();
  const m2Peak = Math.max(0.01, params.mod2Index * (0.3 + 0.7 * vel) * (freq / 261.63));
  mod2Gain.gain.setValueAtTime(m2Peak, now);
  mod2Gain.gain.exponentialRampToValueAtTime(
    Math.max(0.01, m2Peak * 0.04),
    now + Math.max(0.02, params.mod2Decay)
  );

  mod1.connect(mod1Gain);
  mod2.connect(mod2Gain);
  mod1Gain.connect(carrierL.frequency);
  mod1Gain.connect(carrierR.frequency);
  mod2Gain.connect(carrierL.frequency);
  mod2Gain.connect(carrierR.frequency);

  // Gentle tone-shaping lowpass filter
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(Math.max(250, Math.min(18000, params.filterCutoff || 8000)), now);
  filter.Q.value = 0.8;

  // Amp ADSR (clamped to noteOff so short notes never glitch)
  const ampGain = ctx.createGain();
  const peakGain = vel * 0.4;
  const sustainGain = Math.max(0.0001, peakGain * Math.max(0.001, amp.sustain));
  const atkEnd = Math.min(noteOff, now + Math.max(0.002, amp.attack));
  const decEnd = Math.min(noteOff, atkEnd + Math.max(0.01, amp.decay));

  ampGain.gain.setValueAtTime(0.0001, now);
  ampGain.gain.linearRampToValueAtTime(peakGain, atkEnd);
  if (decEnd > atkEnd + 0.001) {
    ampGain.gain.exponentialRampToValueAtTime(sustainGain, decEnd);
  }
  ampGain.gain.setValueAtTime(decEnd < noteOff ? sustainGain : peakGain, noteOff);
  ampGain.gain.exponentialRampToValueAtTime(0.0001, noteOff + Math.max(0.02, amp.release));

  const sumGain = ctx.createGain();
  sumGain.gain.value = 0.65;
  carrierL.connect(sumGain);
  carrierR.connect(sumGain);
  sumGain.connect(filter);
  filter.connect(ampGain);

  if (Math.abs(notePan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, notePan)), now);
    ampGain.connect(panner);
    panner.connect(destination);
  } else {
    ampGain.connect(destination);
  }

  carrierL.start(now);
  carrierR.start(now);
  mod1.start(now);
  mod2.start(now);

  carrierL.stop(stopTime);
  carrierR.stop(stopTime);
  mod1.stop(stopTime);
  mod2.stop(stopTime);
}
