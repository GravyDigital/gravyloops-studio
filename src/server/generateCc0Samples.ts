import fs from 'node:fs';
import path from 'node:path';

const SR = 44100;

function writeWavStereo(filePath: string, left: Float32Array, right: Float32Array): void {
  const numFrames = left.length;
  const dataSize = numFrames * 2 * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  let off = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    buf.writeInt16LE(l < 0 ? Math.round(l * 0x8000) : Math.round(l * 0x7fff), off);
    buf.writeInt16LE(r < 0 ? Math.round(r * 0x8000) : Math.round(r * 0x7fff), off + 2);
    off += 4;
  }
  fs.writeFileSync(filePath, buf);
}

function makeStereo(durSec: number, fn: (t: number, norm: number, i: number) => [number, number]): [Float32Array, Float32Array] {
  const n = Math.floor(SR * durSec);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [l, r] = fn(i / SR, i / Math.max(1, n - 1), i);
    L[i] = l;
    R[i] = r;
  }
  return [L, R];
}

// Simple 1-pole resonant-like smoothing for realistic filtered sweeps
function lowpassFilter(data: Float32Array, cutoffFn: (norm: number) => number): Float32Array {
  const out = new Float32Array(data.length);
  let y = 0;
  for (let i = 0; i < data.length; i++) {
    const fc = Math.max(30, Math.min(SR * 0.45, cutoffFn(i / Math.max(1, data.length - 1))));
    const alpha = (2 * Math.PI * fc) / (2 * Math.PI * fc + SR);
    y += alpha * (data[i] - y);
    out[i] = y;
  }
  return out;
}

/**
 * Generates 18 studio-quality, 100% CC0 Public Domain WAV samples into samples/
 * (transitions, risers, sub impacts, vinyl texture, rain ambience, vocal chop, punchy drum one-shots).
 */
export function ensureCc0SamplesPack(samplesDir: string): number {
  fs.mkdirSync(samplesDir, { recursive: true });
  let created = 0;

  const emit = (filename: string, build: () => [Float32Array, Float32Array]) => {
    const target = path.join(samplesDir, filename);
    if (fs.existsSync(target) && fs.statSync(target).size > 1000) return;
    const [l, r] = build();
    writeWavStereo(target, l, r);
    created++;
  };

  // 1. White Noise Riser (2 bars @ 120bpm = 4.0s)
  emit('riser_white_noise_2bar.wav', () => {
    const dur = 4.0;
    const n = Math.floor(SR * dur);
    const rawL = new Float32Array(n);
    const rawR = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      rawL[i] = Math.random() * 2 - 1;
      rawR[i] = Math.random() * 2 - 1;
    }
    const fL = lowpassFilter(rawL, (u) => 180 * Math.pow(70, u));
    const fR = lowpassFilter(rawR, (u) => 200 * Math.pow(65, u));
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const env = Math.pow(u, 1.8) * (u > 0.97 ? (1 - u) / 0.03 : 1);
      fL[i] *= env * 0.85;
      fR[i] *= env * 0.85;
    }
    return [fL, fR];
  });

  // 2. Synth Pitch Riser (4.0s euphoric EDM sweep)
  emit('riser_synth_pitch_2bar.wav', () => {
    let p1 = 0, p2 = 0, p3 = 0;
    return makeStereo(4.0, (_t, u) => {
      const f = 110 * Math.pow(12, u * u);
      p1 += (f / SR) * Math.PI * 2;
      p2 += ((f * 1.007) / SR) * Math.PI * 2;
      p3 += ((f * 1.995) / SR) * Math.PI * 2;
      const env = Math.pow(u, 1.4) * (u > 0.96 ? (1 - u) / 0.04 : 1);
      const l = (Math.sin(p1) + 0.5 * Math.sin(p2) + 0.35 * Math.sin(p3)) * env * 0.38;
      const r = (Math.sin(p2) + 0.5 * Math.sin(p1) + 0.35 * Math.sin(p3 + 0.5)) * env * 0.38;
      return [l, r];
    });
  });

  // 3. Sub Drop Impact (2.2s cinematic boom)
  emit('sub_drop_impact.wav', () => {
    let ph = 0;
    return makeStereo(2.2, (t, u) => {
      const f = 120 * Math.exp(-t * 4.5) + 36;
      ph += (f / SR) * Math.PI * 2;
      const punch = Math.exp(-t * 24) * (Math.random() * 2 - 1) * 0.45;
      const sub = Math.tanh(Math.sin(ph) * 2.2) * Math.exp(-t * 1.65) * 0.82;
      const tail = u > 0.9 ? (1 - u) / 0.1 : 1;
      const v = (sub + punch) * tail;
      return [v, v];
    });
  });

  // 4. Reverse Crash Swell (2.0s)
  emit('crash_reverse_swell.wav', () => {
    const dur = 2.0;
    const n = Math.floor(SR * dur);
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const env = Math.pow(u, 3.0) * (u > 0.98 ? (1 - u) / 0.02 : 1);
      const metal = Math.sin(i * 0.23) * Math.sin(i * 0.67) * 0.35;
      L[i] = ((Math.random() * 2 - 1) * 0.65 + metal) * env * 0.65;
      R[i] = ((Math.random() * 2 - 1) * 0.65 - metal) * env * 0.65;
    }
    return [L, R];
  });

  // 5. Cinematic Boom (2.8s)
  emit('cinematic_boom.wav', () => {
    let ph = 0;
    return makeStereo(2.8, (t) => {
      const f = 95 * Math.exp(-t * 2.2) + 32;
      ph += (f / SR) * Math.PI * 2;
      const body = Math.tanh(Math.sin(ph) * 2.8) * Math.exp(-t * 1.15) * 0.78;
      const air = (Math.random() * 2 - 1) * Math.exp(-t * 4.5) * 0.25;
      return [body + air, body - air * 0.8];
    });
  });

  // 6. Punchy 808 Kick One-Shot
  emit('kick_punchy_808.wav', () => {
    let ph = 0;
    return makeStereo(0.65, (t) => {
      const f = 180 * Math.exp(-t * 36) + 44;
      ph += (f / SR) * Math.PI * 2;
      const click = Math.exp(-t * 180) * (Math.random() * 2 - 1) * 0.35;
      const v = Math.tanh(Math.sin(ph) * 1.8) * Math.exp(-t * 5.2) * 0.9 + click;
      return [v, v];
    });
  });

  // 7. Tight House Kick
  emit('kick_tight_house.wav', () => {
    let ph = 0;
    return makeStereo(0.32, (t) => {
      const f = 220 * Math.exp(-t * 48) + 52;
      ph += (f / SR) * Math.PI * 2;
      const v = Math.tanh(Math.sin(ph) * 1.5) * Math.exp(-t * 11) * 0.92;
      return [v, v];
    });
  });

  // 8. Crisp Trap Snare
  emit('snare_crisp_trap.wav', () => {
    let ph = 0;
    return makeStereo(0.28, (t) => {
      const f = 230 * Math.exp(-t * 28) + 175;
      ph += (f / SR) * Math.PI * 2;
      const body = Math.sin(ph) * Math.exp(-t * 18) * 0.55;
      const snapL = (Math.random() * 2 - 1) * Math.exp(-t * 14) * 0.65;
      const snapR = (Math.random() * 2 - 1) * Math.exp(-t * 14) * 0.65;
      return [body + snapL, body + snapR];
    });
  });

  // 9. Wide Studio Clap
  emit('clap_wide_studio.wav', () => {
    return makeStereo(0.32, (t) => {
      let env = 0;
      for (const b of [0, 0.01, 0.021, 0.032]) {
        if (t >= b) env += Math.exp(-(t - b) * (b === 0.032 ? 12 : 95)) * (b === 0.032 ? 0.8 : 0.45);
      }
      return [(Math.random() * 2 - 1) * env * 0.7, (Math.random() * 2 - 1) * env * 0.7];
    });
  });

  // 10. Crispy Closed Hat
  emit('hat_crispy_closed.wav', () => {
    return makeStereo(0.08, (t) => {
      const env = Math.exp(-t * 62);
      const metal = Math.sin(t * 9400) * Math.sin(t * 14200) * 0.35;
      const nL = (Math.random() * 2 - 1) * 0.65;
      const nR = (Math.random() * 2 - 1) * 0.65;
      return [(nL + metal) * env * 0.6, (nR - metal) * env * 0.6];
    });
  });

  // 11. Sizzle Open Hat
  emit('hat_sizzle_open.wav', () => {
    return makeStereo(0.45, (t) => {
      const env = Math.exp(-t * 8.5);
      const metal = Math.sin(t * 8200) * Math.sin(t * 12900) * 0.3;
      return [((Math.random() * 2 - 1) * 0.7 + metal) * env * 0.55, ((Math.random() * 2 - 1) * 0.7 - metal) * env * 0.55];
    });
  });

  // 12. Lo-Fi Vinyl Crackle Loop (4.0s)
  emit('vinyl_crackle_loop.wav', () => {
    return makeStereo(4.0, () => {
      const hiss = (Math.random() * 2 - 1) * 0.025;
      const pop = Math.random() < 0.0012 ? (Math.random() * 2 - 1) * 0.45 : 0;
      const crackle = Math.random() < 0.005 ? (Math.random() * 2 - 1) * 0.14 : 0;
      return [hiss + pop + crackle, hiss + pop * 0.8 + crackle];
    });
  });

  // 13. Soft Warm Rain Ambience Loop (4.0s — deeply low-passed so it never sounds like harsh white noise)
  emit('rain_ambience_loop.wav', () => {
    const n = Math.floor(SR * 4.0);
    const rawL = new Float32Array(n);
    const rawR = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const swell = 0.75 + 0.25 * Math.sin(2 * Math.PI * 0.25 * t);
      rawL[i] = (Math.random() * 2 - 1) * 0.16 * swell;
      rawR[i] = (Math.random() * 2 - 1) * 0.16 * swell;
    }
    const pass1L = lowpassFilter(rawL, () => 850);
    const pass1R = lowpassFilter(rawR, () => 920);
    return [lowpassFilter(pass1L, () => 780), lowpassFilter(pass1R, () => 840)];
  });

  // 14. Vocal "Ah" Formant Chop (C4 = 261.63Hz — plays chromatically in GravySampler!)
  emit('vocal_ah_chop_C4.wav', () => {
    const f0 = 261.63;
    return makeStereo(1.2, (t) => {
      const vib = 1 + 0.006 * Math.sin(2 * Math.PI * 5.2 * t);
      const env = Math.min(1, t / 0.04) * Math.exp(-t * 1.4);
      // Formant harmonic synthesis approximating warm "Ah" choir/vocal vowel
      const s =
        0.55 * Math.sin(2 * Math.PI * f0 * vib * t) +
        0.42 * Math.sin(2 * Math.PI * f0 * 2 * vib * t) +
        0.38 * Math.sin(2 * Math.PI * f0 * 3 * vib * t) +
        0.25 * Math.sin(2 * Math.PI * f0 * 4 * vib * t) +
        0.15 * Math.sin(2 * Math.PI * f0 * 5 * vib * t);
      const breath = (Math.random() * 2 - 1) * 0.04;
      const v = (s * 0.45 + breath) * env;
      return [v, v * 0.96];
    });
  });

  // 15. Sparkle Bell Chime (C5 = 523.25Hz)
  emit('chime_sparkle_C5.wav', () => {
    const f0 = 523.25;
    return makeStereo(1.8, (t) => {
      const env = Math.exp(-t * 2.4);
      const l = (Math.sin(2 * Math.PI * f0 * t) + 0.45 * Math.sin(2 * Math.PI * f0 * 2.756 * t) + 0.25 * Math.sin(2 * Math.PI * f0 * 5.4 * t)) * env * 0.42;
      const r = (Math.sin(2 * Math.PI * (f0 * 1.003) * t) + 0.45 * Math.sin(2 * Math.PI * f0 * 2.76 * t) + 0.25 * Math.sin(2 * Math.PI * f0 * 5.42 * t)) * env * 0.42;
      return [l, r];
    });
  });

  // 16. Tape Stop FX (0.9s)
  emit('tape_stop_fx.wav', () => {
    let ph = 0;
    return makeStereo(0.9, (t, u) => {
      const f = Math.max(22, 440 * Math.pow(1 - u, 2.2));
      ph += (f / SR) * Math.PI * 2;
      const env = (1 - u) * Math.min(1, t / 0.01);
      const v = Math.tanh(Math.sin(ph) * 2.2 + 0.5 * Math.sin(ph * 2)) * env * 0.65;
      return [v, v];
    });
  });

  // 17. Laser Zap FX (0.45s)
  emit('laser_zap_fx.wav', () => {
    let ph = 0;
    return makeStereo(0.45, (t) => {
      const f = 2800 * Math.exp(-t * 14) + 80;
      ph += (f / SR) * Math.PI * 2;
      const v = Math.sin(ph) * Math.exp(-t * 6.5) * 0.72;
      return [v, v];
    });
  });

  // 18. Bass Growl One-Shot (C2 = 65.41Hz)
  emit('bass_growl_C2.wav', () => {
    const f0 = 65.41;
    return makeStereo(1.0, (t) => {
      const mod = Math.sin(2 * Math.PI * f0 * 2 * t) * 4.5 * Math.exp(-t * 2.5);
      const env = Math.min(1, t / 0.015) * Math.exp(-t * 1.8);
      const v = Math.tanh(Math.sin(2 * Math.PI * f0 * t + mod) * 2.4) * env * 0.78;
      return [v, v];
    });
  });

  // 19. Classic Breakbeat Loop 160 BPM (1.5s = 1 bar @ 160 BPM — ready for Beat Slicer / Jungle / DnB!)
  emit('amen_break_160bpm.wav', () => {
    const barDur = (60 / 160) * 4;
    const steps = 16;
    const stepDur = barDur / steps;
    return makeStereo(barDur, (t) => {
      const st = Math.floor(t / stepDur);
      const lt = t - st * stepDur;
      let l = 0, r = 0;
      if (st === 0 || st === 2 || st === 10 || st === 11) {
        const k = Math.tanh(Math.sin(2 * Math.PI * (145 * Math.exp(-lt * 34) + 52) * lt) * 2.2) * Math.exp(-lt * 12) * 0.85;
        l += k; r += k;
      }
      if (st === 4 || st === 12 || st === 7 || st === 9 || st === 15) {
        const g = st === 4 || st === 12 ? 0.82 : 0.36;
        const body = Math.sin(2 * Math.PI * (215 - lt * 180) * lt) * Math.exp(-lt * 22) * 0.5;
        const wire = (Math.random() * 2 - 1) * Math.exp(-lt * 18) * 0.65;
        l += (body + wire) * g; r += (body + wire * 0.9) * g;
      }
      if (st % 2 === 0) {
        const h = (Math.random() * 2 - 1) * Math.exp(-lt * 28) * 0.24;
        l += h; r += h * 0.85;
      }
      return [Math.tanh(l * 1.15), Math.tanh(r * 1.15)];
    });
  });

  // 20. Funk Breakbeat Loop 110 BPM (1 bar @ 110 BPM — ready for Beat Slicer / Hip-Hop / Funk!)
  emit('funk_break_110bpm.wav', () => {
    const barDur = (60 / 110) * 4;
    const steps = 16;
    const stepDur = barDur / steps;
    return makeStereo(barDur, (t) => {
      const st = Math.floor(t / stepDur);
      const lt = t - st * stepDur;
      let l = 0, r = 0;
      if (st === 0 || st === 6 || st === 10) {
        const k = Math.tanh(Math.sin(2 * Math.PI * (155 * Math.exp(-lt * 32) + 48) * lt) * 1.8) * Math.exp(-lt * 10) * 0.86;
        l += k; r += k;
      }
      if (st === 4 || st === 12 || st === 9 || st === 15) {
        const g = st === 4 || st === 12 ? 0.78 : 0.28;
        const s = (Math.sin(2 * Math.PI * 195 * lt) * 0.45 + (Math.random() * 2 - 1) * 0.55) * Math.exp(-lt * 16) * g;
        l += s; r += s * 0.92;
      }
      const hat = (Math.random() * 2 - 1) * Math.exp(-lt * (st === 14 ? 9 : 45)) * (st % 2 === 0 ? 0.26 : 0.14);
      return [Math.tanh(l + hat), Math.tanh(r + hat * 0.9)];
    });
  });

  // 21. Epic Cinematic Taiko Ensemble Hit (2.2s)
  emit('taiko_ensemble_hit.wav', () => {
    let ph = 0;
    return makeStereo(2.2, (t) => {
      const f = 130 * Math.exp(-t * 14) + 54;
      ph += (f / SR) * Math.PI * 2;
      const skin = Math.tanh(Math.sin(ph) * 2.4 + Math.sin(ph * 1.52) * 0.6) * Math.exp(-t * 2.1) * 0.82;
      const stick = (Math.random() * 2 - 1) * Math.exp(-t * 48) * 0.42;
      const room = Math.sin(ph * 0.99) * Math.exp(-t * 1.4) * 0.22;
      return [skin + stick + room, skin * 0.96 - stick * 0.7 + room];
    });
  });

  // 22. Orchestral Timpani Hit (D2 = 73.42Hz)
  emit('orchestral_timpani_D2.wav', () => {
    return makeStereo(2.0, (t) => {
      const f = 73.42 * (1 + 0.08 * Math.exp(-t * 18));
      const env = Math.min(1, t / 0.008) * Math.exp(-t * 1.85);
      const v = (Math.sin(2 * Math.PI * f * t) + 0.42 * Math.sin(2 * Math.PI * f * 1.5 * t) + 0.18 * Math.sin(2 * Math.PI * f * 2.0 * t)) * env * 0.65;
      return [v, v * 0.97];
    });
  });

  // 23. Orchestral Cymbal Swell (3.2s)
  emit('orchestral_cymbal_swell.wav', () => {
    const n = Math.floor(SR * 3.2);
    const rawL = new Float32Array(n);
    const rawR = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const env = t < 2.2 ? Math.pow(t / 2.2, 2.5) : Math.exp(-(t - 2.2) * 3.2);
      const shimmer = 0.5 + 0.5 * Math.sin(2 * Math.PI * 6200 * t) * Math.sin(2 * Math.PI * 8740 * t);
      rawL[i] = (Math.random() * 2 - 1) * (0.65 + shimmer * 0.35) * env * 0.42;
      rawR[i] = (Math.random() * 2 - 1) * (0.65 + shimmer * 0.35) * env * 0.42;
    }
    return [lowpassFilter(rawL, (t) => 1800 + Math.min(1, t / 2.2) * 7500), lowpassFilter(rawR, (t) => 1900 + Math.min(1, t / 2.2) * 7500)];
  });

  // 24. Distorted Rock/Metal Power Chord E2 (1.8s — playable chromatically in GravySampler!)
  emit('guitar_power_chord_E2.wav', () => {
    const freqs = [82.41, 123.47, 164.81, 246.94];
    const n = Math.floor(SR * 1.8);
    const rawL = new Float32Array(n);
    const rawR = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      let sL = 0, sR = 0;
      freqs.forEach((f, idx) => {
        const pickDelay = idx * 0.008;
        if (t < pickDelay) return;
        const lt = t - pickDelay;
        const env = Math.min(1, lt / 0.005) * Math.exp(-lt * 1.15);
        const saw = (2 * ((lt * f) % 1) - 1) * 0.65 + Math.sin(2 * Math.PI * f * lt) * 0.45;
        const sawR = (2 * ((lt * f * 1.003) % 1) - 1) * 0.65 + Math.sin(2 * Math.PI * f * 1.003 * lt) * 0.45;
        sL += saw * env;
        sR += sawR * env;
      });
      rawL[i] = Math.tanh(sL * 3.4) * 0.58;
      rawR[i] = Math.tanh(sR * 3.4) * 0.58;
    }
    return [lowpassFilter(rawL, () => 4200), lowpassFilter(rawR, () => 4400)];
  });

  // 25. Heavy Metal Palm-Mute Chug E2 (0.35s)
  emit('guitar_palm_mute_E2.wav', () => {
    const freqs = [82.41, 123.47];
    const n = Math.floor(SR * 0.35);
    const rawL = new Float32Array(n);
    const rawR = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const env = Math.min(1, t / 0.004) * Math.exp(-t * 14);
      let s = 0;
      for (const f of freqs) s += (2 * ((t * f) % 1) - 1) * 0.7 + Math.sin(2 * Math.PI * f * t) * 0.6;
      const v = Math.tanh(s * 4.2) * env * 0.72;
      rawL[i] = v; rawR[i] = v * 0.96;
    }
    return [lowpassFilter(rawL, () => 1600), lowpassFilter(rawR, () => 1650)];
  });

  // 26. Ethereal Vocal "Ooh" Choir Pad Chop (C4 = 261.63Hz)
  emit('vocal_ooh_choir_C4.wav', () => {
    const f0 = 261.63;
    return makeStereo(2.0, (t) => {
      const vib = 1 + 0.005 * Math.sin(2 * Math.PI * 5.0 * t);
      const env = Math.min(1, t / 0.18) * Math.exp(-t * 0.85);
      const sL = 0.68 * Math.sin(2 * Math.PI * f0 * vib * t) + 0.28 * Math.sin(2 * Math.PI * f0 * 2 * vib * t) + 0.1 * Math.sin(2 * Math.PI * f0 * 3 * vib * t);
      const sR = 0.68 * Math.sin(2 * Math.PI * f0 * 1.004 * vib * t) + 0.28 * Math.sin(2 * Math.PI * f0 * 2 * 0.996 * vib * t) + 0.1 * Math.sin(2 * Math.PI * f0 * 3 * vib * t);
      return [sL * env * 0.52, sR * env * 0.52];
    });
  });

  // 27. Neurofunk 808 Reese Growl One-Shot (C2 = 65.4Hz)
  emit('808_reese_growl_C2.wav', () => {
    const f0 = 65.41;
    return makeStereo(1.4, (t) => {
      const env = Math.min(1, t / 0.02) * Math.exp(-t * 1.35);
      const mod = Math.sin(2 * Math.PI * (2.5 * t)) * 3.5;
      const a = Math.sin(2 * Math.PI * f0 * t + mod);
      const b = Math.sin(2 * Math.PI * f0 * 1.011 * t - mod);
      return [Math.tanh((a + b) * 1.9) * env * 0.62, Math.tanh((a - b * 0.6) * 1.9) * env * 0.62];
    });
  });

  // 28. Lo-Fi Dusty Dm9 Piano Chord Stab (1.8s)
  emit('vinyl_piano_chord_Dm9.wav', () => {
    const freqs = [146.83, 220.0, 261.63, 329.63, 349.23];
    return makeStereo(1.8, (t) => {
      const wobble = 1 + 0.0025 * Math.sin(2 * Math.PI * 1.8 * t);
      let sL = 0, sR = 0;
      freqs.forEach((f, idx) => {
        const dt = Math.max(0, t - idx * 0.018);
        if (t < idx * 0.018) return;
        const env = Math.min(1, dt / 0.01) * Math.exp(-dt * 1.6);
        const tone = Math.sin(2 * Math.PI * f * wobble * dt) * 0.65 + Math.sin(2 * Math.PI * f * 2 * wobble * dt) * 0.22;
        sL += tone * env * (idx % 2 === 0 ? 0.26 : 0.2);
        sR += tone * env * (idx % 2 === 1 ? 0.26 : 0.2);
      });
      return [sL, sR];
    });
  });

  return created;
}
