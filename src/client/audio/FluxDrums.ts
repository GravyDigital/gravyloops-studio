import type { DrumParams } from '../../shared/types.js';
import { getSoftClipCurve } from './FluxSynth.js';

const drumNoiseMap = new WeakMap<BaseAudioContext, AudioBuffer>();
// Per-context open hi-hat choke handle so closed/pedal hats cleanly choke open hats!
const openHatChokeMap = new WeakMap<BaseAudioContext, GainNode>();

function getDrumNoise(ctx: BaseAudioContext): AudioBuffer {
  const existing = drumNoiseMap.get(ctx);
  if (existing) return existing;
  const len = ctx.sampleRate * 1.5;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  drumNoiseMap.set(ctx, buf);
  return buf;
}

export function playDrumHit(
  ctx: BaseAudioContext,
  destination: AudioNode,
  params: DrumParams,
  midi: number,
  startTime: number,
  velocity: number
): void {
  const now = Math.max(ctx.currentTime, startTime);
  const padOv = params.padOverrides?.[midi];
  const vel = Math.max(0.05, Math.min(1.5, velocity * (padOv?.gain ?? 1)));
  const tuneRatio = Math.pow(2, ((params.tune || 0) + (padOv?.tune || 0)) / 12);
  const decayScale = Math.max(0.25, Math.min(2.5, (params.decayScale || 1) * (padOv?.decay ?? 1)));
  const tone = Math.max(0.05, Math.min(1, params.tone ?? 0.65));
  const punch = Math.max(0.1, Math.min(1, params.punch ?? 0.8));

  let out: AudioNode = destination;
  if (padOv?.pan && Math.abs(padOv.pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, padOv.pan)), now);
    panner.connect(destination);
    out = panner;
  }

  if (params.drive > 0.05) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = getSoftClipCurve(params.drive * 0.7);
    shaper.connect(out);
    out = shaper;
  }

  switch (midi) {
    case 35:
    case 36:
      triggerKick(ctx, out, params.kit, now, vel, tuneRatio, decayScale, punch, tone);
      break;
    case 37:
      triggerRimshot(ctx, out, now, vel, tuneRatio, tone);
      break;
    case 38:
    case 40:
      triggerSnare(ctx, out, params.kit, now, vel, tuneRatio, decayScale, tone);
      break;
    case 39:
      triggerClap(ctx, out, now, vel, decayScale, tone);
      break;
    case 42:
    case 44:
      triggerHat(ctx, out, params.kit, now, vel, false, decayScale, tone);
      break;
    case 46:
      triggerHat(ctx, out, params.kit, now, vel, true, decayScale, tone);
      break;
    case 41:
    case 43:
      triggerTom(ctx, out, now, vel, 92 * tuneRatio, decayScale);
      break;
    case 45:
    case 47:
      triggerTom(ctx, out, now, vel, 132 * tuneRatio, decayScale);
      break;
    case 48:
    case 50:
      triggerTom(ctx, out, now, vel, 185 * tuneRatio, decayScale);
      break;
    case 49:
      triggerCymbal(ctx, out, now, vel, true, decayScale, tone);
      break;
    case 51:
      triggerCymbal(ctx, out, now, vel, false, decayScale, tone);
      break;
    case 56:
      triggerCowbell(ctx, out, now, vel, tuneRatio, decayScale);
      break;
    case 70:
      triggerShaker(ctx, out, now, vel, tone);
      break;
    default:
      triggerTom(ctx, out, now, vel, 80 * Math.pow(2, (midi - 36) / 12), decayScale * 0.7);
      break;
  }
}

function triggerKick(
  ctx: BaseAudioContext,
  out: AudioNode,
  kit: DrumParams['kit'],
  now: number,
  vel: number,
  tune: number,
  decayScale: number,
  punch: number,
  tone: number
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = kit === 'lofi' ? 'triangle' : 'sine';

  const startFreq =
    (kit === 'tr909' || kit === 'dnb'
      ? 210
      : kit === 'rockMetal'
      ? 185
      : kit === 'cinematicTaiko'
      ? 125
      : kit === 'jazzBrush'
      ? 135
      : kit === 'acoustic'
      ? 145
      : 165) * tune;
  const endFreq =
    (kit === 'tr808' || kit === 'trap'
      ? 42
      : kit === 'cinematicTaiko'
      ? 36
      : kit === 'dnb' || kit === 'rockMetal'
      ? 60
      : kit === 'afrobeat'
      ? 58
      : kit === 'lofi'
      ? 48
      : 54) * tune;
  const decay =
    (kit === 'tr808' || kit === 'trap'
      ? 0.52
      : kit === 'cinematicTaiko'
      ? 0.72
      : kit === 'dnb' || kit === 'rockMetal'
      ? 0.22
      : kit === 'acoustic' || kit === 'jazzBrush'
      ? 0.24
      : 0.34) * decayScale;

  osc.frequency.setValueAtTime(startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(endFreq * 1.4, now + 0.028);
  osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + decay * 0.65);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(vel * 0.95, now + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + decay);

  osc.connect(gain);
  gain.connect(out);
  osc.start(now);
  osc.stop(now + decay + 0.04);

  const click = ctx.createBufferSource();
  click.buffer = getDrumNoise(ctx);
  const clickFilter = ctx.createBiquadFilter();
  clickFilter.type = 'bandpass';
  clickFilter.frequency.value = 1800 + tone * 2600;
  clickFilter.Q.value = 1.4;
  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(vel * punch * 0.35, now);
  clickGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.018);

  click.connect(clickFilter);
  clickFilter.connect(clickGain);
  clickGain.connect(out);
  click.start(now);
  click.stop(now + 0.03);
}

function triggerSnare(
  ctx: BaseAudioContext,
  out: AudioNode,
  kit: DrumParams['kit'],
  now: number,
  vel: number,
  tune: number,
  decayScale: number,
  tone: number
) {
  const body = ctx.createOscillator();
  body.type = 'triangle';
  const basePitch =
    (kit === 'dnb'
      ? 235
      : kit === 'rockMetal'
      ? 220
      : kit === 'afrobeat'
      ? 245
      : kit === 'cinematicTaiko'
      ? 130
      : kit === 'tr909'
      ? 210
      : kit === 'lofi' || kit === 'jazzBrush'
      ? 165
      : 185) * tune;
  body.frequency.setValueAtTime(basePitch * 1.45, now);
  body.frequency.exponentialRampToValueAtTime(basePitch, now + 0.04);

  const bodyGain = ctx.createGain();
  bodyGain.gain.setValueAtTime(vel * 0.62, now);
  bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14 * decayScale);
  body.connect(bodyGain);
  bodyGain.connect(out);
  body.start(now);
  body.stop(now + 0.18 * decayScale);

  const noise = ctx.createBufferSource();
  noise.buffer = getDrumNoise(ctx);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 900 + tone * 1400;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = kit === 'lofi' ? 4200 : 8000 + tone * 6000;

  const noiseGain = ctx.createGain();
  const nDecay = (kit === 'dnb' ? 0.16 : kit === 'trap' ? 0.2 : kit === 'acoustic' ? 0.26 : 0.22) * decayScale;
  noiseGain.gain.setValueAtTime(vel * 0.68, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, now + nDecay);

  noise.connect(hp);
  hp.connect(lp);
  lp.connect(noiseGain);
  noiseGain.connect(out);
  noise.start(now);
  noise.stop(now + nDecay + 0.04);
}

function triggerClap(ctx: BaseAudioContext, out: AudioNode, now: number, vel: number, decayScale: number, tone: number) {
  const bursts = [0, 0.011, 0.022, 0.034];
  for (let i = 0; i < bursts.length; i++) {
    const t = now + bursts[i];
    const isLast = i === bursts.length - 1;
    const src = ctx.createBufferSource();
    src.buffer = getDrumNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100 + tone * 1200;
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    const dur = isLast ? 0.22 * decayScale : 0.018;
    g.gain.setValueAtTime(vel * (isLast ? 0.65 : 0.45), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + dur + 0.03);
  }
}

function triggerHat(
  ctx: BaseAudioContext,
  out: AudioNode,
  kit: DrumParams['kit'],
  now: number,
  vel: number,
  open: boolean,
  decayScale: number,
  tone: number
) {
  // Real drum-kit Hi-Hat Choke Group: closed hat immediately chokes ringing open hat!
  if (!open) {
    const prevOpen = openHatChokeMap.get(ctx);
    if (prevOpen) {
      try {
        prevOpen.gain.cancelScheduledValues(now);
        prevOpen.gain.setTargetAtTime(0.0001, now, 0.008);
      } catch {
        // ignore
      }
    }
  }

  const dur = (open ? (kit === 'jazzBrush' ? 0.45 : 0.36) : kit === 'jazzBrush' ? 0.09 : 0.062) * decayScale;
  const master = ctx.createGain();
  master.gain.setValueAtTime(vel * (open ? 0.34 : 0.3), now);
  master.gain.exponentialRampToValueAtTime(0.0008, now + dur);
  if (open) openHatChokeMap.set(ctx, master);

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = kit === 'lofi' ? 4200 : 6200 + tone * 2600;
  hp.connect(master);
  master.connect(out);

  const freqs = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];
  for (const f of freqs) {
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = f * 3.1;
    const g = ctx.createGain();
    g.gain.value = 0.14;
    osc.connect(g);
    g.connect(hp);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  const noise = ctx.createBufferSource();
  noise.buffer = getDrumNoise(ctx);
  const ng = ctx.createGain();
  ng.gain.value = 0.55;
  noise.connect(ng);
  ng.connect(hp);
  noise.start(now);
  noise.stop(now + dur + 0.02);
}

function triggerTom(ctx: BaseAudioContext, out: AudioNode, now: number, vel: number, baseFreq: number, decayScale: number) {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(baseFreq * 1.5, now);
  osc.frequency.exponentialRampToValueAtTime(baseFreq, now + 0.06);
  osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.78, now + 0.28 * decayScale);

  const g = ctx.createGain();
  g.gain.setValueAtTime(vel * 0.72, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.32 * decayScale);

  osc.connect(g);
  g.connect(out);
  osc.start(now);
  osc.stop(now + 0.36 * decayScale);
}

function triggerRimshot(ctx: BaseAudioContext, out: AudioNode, now: number, vel: number, tune: number, tone: number) {
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime((480 + tone * 260) * tune, now);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vel * 0.55, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
  osc.connect(g);
  g.connect(out);
  osc.start(now);
  osc.stop(now + 0.06);
}

function triggerCymbal(ctx: BaseAudioContext, out: AudioNode, now: number, vel: number, isCrash: boolean, decayScale: number, tone: number) {
  const dur = (isCrash ? 1.45 : 0.72) * decayScale;
  const master = ctx.createGain();
  master.gain.setValueAtTime(vel * (isCrash ? 0.36 : 0.28), now);
  master.gain.exponentialRampToValueAtTime(0.0008, now + dur);

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = isCrash ? 3200 + tone * 1800 : 5200 + tone * 2000;
  hp.connect(master);
  master.connect(out);

  const noise = ctx.createBufferSource();
  noise.buffer = getDrumNoise(ctx);
  noise.connect(hp);
  noise.start(now);
  noise.stop(now + dur + 0.05);

  const metalFreqs = isCrash ? [320, 487, 712, 1089] : [412, 623, 945, 1340];
  for (const f of metalFreqs) {
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = f * 2.4;
    const g = ctx.createGain();
    g.gain.value = 0.08;
    osc.connect(g);
    g.connect(hp);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }
}

function triggerCowbell(ctx: BaseAudioContext, out: AudioNode, now: number, vel: number, tune: number, decayScale: number) {
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 900 * tune;
  bp.Q.value = 2.5;
  const g = ctx.createGain();
  const dur = 0.22 * decayScale;
  g.gain.setValueAtTime(vel * 0.45, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + dur);
  bp.connect(g);
  g.connect(out);

  for (const f of [540 * tune, 800 * tune]) {
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = f;
    osc.connect(bp);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }
}

function triggerShaker(ctx: BaseAudioContext, out: AudioNode, now: number, vel: number, tone: number) {
  const src = ctx.createBufferSource();
  src.buffer = getDrumNoise(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 5000 + tone * 3500;
  bp.Q.value = 1.4;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(vel * 0.26, now + 0.014);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
  src.connect(bp);
  bp.connect(g);
  g.connect(out);
  src.start(now);
  src.stop(now + 0.1);
}
