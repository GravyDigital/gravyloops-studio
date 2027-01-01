import fs from 'node:fs';
import path from 'node:path';

/**
 * Multi-Pitch, Multi-Frame SF2 Binary PCM Extractor for RTX 5080 Neural DDSP v4.0 Training.
 * Extracts 62 distinct acoustic, orchestral, jazz, rock, choir, mallet, and world instruments
 * (36 pitch-synchronous Goertzel harmonics × 10 log-time slices × up to 20 pitch zones each)
 * directly from local CC0 & Studio SoundFont (.sf2) files!
 */

interface Sf2SampleHeader {
  name: string;
  start: number;
  end: number;
  sampleRate: number;
  originalPitch: number;
  pitchCorrection: number;
}

interface ParsedSf2 {
  samples: Sf2SampleHeader[];
  pcm: Int16Array;
}

function parseSf2(filePath: string): ParsedSf2 {
  const buf = fs.readFileSync(filePath);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'sfbk') {
    throw new Error(`Not a valid SF2 RIFF/sfbk file: ${filePath}`);
  }
  let smplOffset = -1, smplSize = 0, shdrOffset = -1, shdrSize = 0;
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === 'LIST') {
      const listType = buf.toString('ascii', pos + 8, pos + 12);
      let sub = pos + 12;
      const listEnd = Math.min(buf.length, pos + 8 + size);
      while (sub + 8 <= listEnd) {
        const subId = buf.toString('ascii', sub, sub + 4);
        const subSize = buf.readUInt32LE(sub + 4);
        if (listType === 'sdta' && subId === 'smpl') { smplOffset = sub + 8; smplSize = subSize; }
        else if (listType === 'pdta' && subId === 'shdr') { shdrOffset = sub + 8; shdrSize = subSize; }
        sub += 8 + subSize + (subSize % 2);
      }
    }
    pos += 8 + size + (size % 2);
  }
  if (smplOffset < 0 || shdrOffset < 0) throw new Error(`Missing smpl/shdr in ${filePath}`);
  const pcm = new Int16Array(buf.buffer, buf.byteOffset + smplOffset, Math.floor(smplSize / 2));
  const samples: Sf2SampleHeader[] = [];
  for (let i = 0; i < Math.floor(shdrSize / 46); i++) {
    const o = shdrOffset + i * 46;
    const rawName = buf.toString('ascii', o, o + 20).replace(/\0.*$/, '').trim();
    if (rawName === 'EOS' || !rawName) continue;
    samples.push({
      name: rawName,
      start: buf.readUInt32LE(o + 20),
      end: buf.readUInt32LE(o + 24),
      sampleRate: buf.readUInt32LE(o + 36) || 44100,
      originalPitch: buf.readUInt8(o + 40),
      pitchCorrection: buf.readInt8(o + 41),
    });
  }
  return { samples, pcm };
}

function goertzelMag(samples: Float32Array, sampleRate: number, freq: number): number {
  const N = samples.length;
  if (freq <= 18 || freq >= sampleRate * 0.46 || N < 64) return 0;
  const omega = (2 * Math.PI * freq) / sampleRate;
  const cos = Math.cos(omega);
  const sin = Math.sin(omega);
  const coeff = 2 * cos;
  let q0 = 0, q1 = 0, q2 = 0;
  for (let i = 0; i < N; i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
    q0 = coeff * q1 - q2 + samples[i] * w;
    q2 = q1;
    q1 = q0;
  }
  return (2 * Math.hypot(q1 - q2 * cos, q2 * sin)) / N;
}

const NUM_HARMONICS = 36;

function extractFrame(
  pcm: Int16Array,
  startIdx: number,
  endIdx: number,
  sampleRate: number,
  f0: number,
  offsetSec: number,
  peakRms: number
): { harmonics: number[]; ampNorm: number; noiseRatio: number } {
  const winLen = Math.min(Math.floor(sampleRate * 0.06), Math.max(256, endIdx - startIdx));
  const s0 = Math.min(Math.max(startIdx, startIdx + Math.floor(sampleRate * offsetSec)), Math.max(startIdx, endIdx - winLen));
  const slice = new Float32Array(winLen);
  let sumSq = 0;
  for (let i = 0; i < winLen; i++) {
    const v = (pcm[s0 + i] || 0) / 32768;
    slice[i] = v;
    sumSq += v * v;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, winLen));

  let bestF0 = f0, bestMag = 0;
  for (let step = -3; step <= 3; step++) {
    const cand = f0 * Math.pow(2, (step * 10) / 1200);
    const m = goertzelMag(slice, sampleRate, cand) + 0.5 * goertzelMag(slice, sampleRate, cand * 2);
    if (m > bestMag) { bestMag = m; bestF0 = cand; }
  }

  const raw: number[] = [];
  let maxH = 1e-5, harmEnergy = 0;
  for (let k = 1; k <= NUM_HARMONICS; k++) {
    const m = goertzelMag(slice, sampleRate, bestF0 * k);
    raw.push(m);
    if (m > maxH) maxH = m;
    harmEnergy += m * m * 0.5;
  }
  const harmonics = raw.map((m) => Number(Math.min(1, m / maxH).toFixed(4)));
  const ampNorm = Number(Math.min(1, rms / Math.max(1e-5, peakRms)).toFixed(4));
  const noiseRatio = Number(Math.max(0.01, Math.min(0.6, 1 - Math.min(1, harmEnergy / Math.max(1e-7, rms * rms)))).toFixed(3));
  return { harmonics, ampNorm, noiseRatio };
}

function measureOnsetAndPeak(pcm: Int16Array, startIdx: number, endIdx: number, sampleRate: number) {
  const len = Math.max(1, endIdx - startIdx);
  const hop = Math.max(64, Math.floor(sampleRate * 0.005));
  const curve: number[] = [];
  let peakRms = 1e-5;
  for (let i = 0; i + hop <= len && curve.length < 360; i += hop) {
    let s = 0;
    for (let j = 0; j < hop; j++) {
      const v = (pcm[startIdx + i + j] || 0) / 32768;
      s += v * v;
    }
    const r = Math.sqrt(s / hop);
    curve.push(r);
    if (r > peakRms) peakRms = r;
  }
  let atkIdx = 0;
  for (let i = 0; i < curve.length; i++) {
    if (curve[i] >= peakRms * 0.72) { atkIdx = i; break; }
  }
  const attackSec = Number(Math.max(0.004, Math.min(0.55, (atkIdx * hop) / sampleRate)).toFixed(3));
  const midIdx = Math.min(curve.length - 1, atkIdx + Math.floor((0.45 * sampleRate) / hop));
  const sustainRatio = Number(Math.max(0.04, Math.min(0.95, (curve[midIdx] || peakRms * 0.4) / peakRms)).toFixed(3));
  let decIdx = curve.length - 1;
  for (let i = atkIdx + 1; i < curve.length; i++) {
    if (curve[i] <= peakRms * 0.35) { decIdx = i; break; }
  }
  const decaySec = Number(Math.max(0.08, Math.min(2.8, ((decIdx - atkIdx) * hop) / sampleRate)).toFixed(3));
  return { peakRms, attackSec, decaySec, sustainRatio };
}

type Category = 'piano' | 'plucked' | 'strings' | 'brass' | 'woodwind' | 'organ' | 'choir' | 'bass' | 'mallet';
type Excitation = 'hammer' | 'pluck' | 'bow' | 'reed' | 'brass' | 'air' | 'tonewheel' | 'mallet';

interface TargetSpec {
  id: string;
  name: string;
  category: Category;
  sf2File: string;
  sampleMatch: RegExp;
  excitation: Excitation;
  formants: Array<{ freq: number; q: number; gainDb: number }>;
  unisonDetuneCents: number;
  vibratoRate: number;
  vibratoDepthCents: number;
  vibratoDelaySec: number;
  brightnessFloorHz: number;
  brightnessCeilHz: number;
  defaultReleaseSec: number;
  noiseFreqHz: number;
  noiseGain: number;
  gmPrograms: number[];
}

const GU = 'GeneralUser-GS.sf2';
const MS = 'MuseScore_General.sf2';

const SPECS: TargetSpec[] = [
  // === PIANOS & KEYS (8) ===
  { id: 'grand_piano', name: 'Yamaha Grand Piano', category: 'piano', sf2File: 'YDP-GrandPiano-20160804.sf2', sampleMatch: /piano/i, excitation: 'hammer', formants: [{ freq: 210, q: 1.4, gainDb: 2.5 }, { freq: 920, q: 1.6, gainDb: 1.5 }, { freq: 2900, q: 2.0, gainDb: -1.5 }], unisonDetuneCents: 3.2, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 950, brightnessCeilHz: 9800, defaultReleaseSec: 0.42, noiseFreqHz: 1100, noiseGain: 0.12, gmPrograms: [0] },
  { id: 'bright_piano', name: 'Bright Concert Piano', category: 'piano', sf2File: GU, sampleMatch: /^Grand Piano/i, excitation: 'hammer', formants: [{ freq: 240, q: 1.4, gainDb: 2.0 }, { freq: 1850, q: 1.6, gainDb: 2.8 }], unisonDetuneCents: 3.8, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1300, brightnessCeilHz: 11800, defaultReleaseSec: 0.38, noiseFreqHz: 1600, noiseGain: 0.13, gmPrograms: [1, 3] },
  { id: 'cp80_electric_grand', name: 'CP-80 Electric Grand', category: 'piano', sf2File: MS, sampleMatch: /^Electric Piano/i, excitation: 'hammer', formants: [{ freq: 340, q: 1.6, gainDb: 2.5 }, { freq: 2200, q: 1.8, gainDb: 2.5 }], unisonDetuneCents: 4.5, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1200, brightnessCeilHz: 9600, defaultReleaseSec: 0.36, noiseFreqHz: 2400, noiseGain: 0.11, gmPrograms: [2] },
  { id: 'rhodes_ep', name: 'Fender Rhodes Mk1', category: 'piano', sf2File: MS, sampleMatch: /^Rhodes/i, excitation: 'mallet', formants: [{ freq: 360, q: 1.5, gainDb: 3.2 }, { freq: 2350, q: 2.0, gainDb: 2.4 }], unisonDetuneCents: 4.0, vibratoRate: 4.2, vibratoDepthCents: 5, vibratoDelaySec: 0.05, brightnessFloorHz: 950, brightnessCeilHz: 7600, defaultReleaseSec: 0.38, noiseFreqHz: 3100, noiseGain: 0.07, gmPrograms: [4, 5] },
  { id: 'harpsichord', name: 'Baroque Harpsichord', category: 'plucked', sf2File: MS, sampleMatch: /^Harpsichord/i, excitation: 'pluck', formants: [{ freq: 950, q: 1.8, gainDb: 2.5 }, { freq: 3600, q: 1.8, gainDb: 3.5 }], unisonDetuneCents: 2.5, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 3000, brightnessCeilHz: 13000, defaultReleaseSec: 0.18, noiseFreqHz: 4600, noiseGain: 0.18, gmPrograms: [6] },
  { id: 'clavinet', name: 'Funk Clavinet D6', category: 'plucked', sf2File: MS, sampleMatch: /^Clavinet/i, excitation: 'pluck', formants: [{ freq: 620, q: 2.0, gainDb: 3.5 }, { freq: 2450, q: 2.2, gainDb: 4.0 }], unisonDetuneCents: 1.5, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1800, brightnessCeilHz: 10200, defaultReleaseSec: 0.12, noiseFreqHz: 3400, noiseGain: 0.18, gmPrograms: [7] },
  { id: 'celesta', name: 'Fantasy Celesta', category: 'mallet', sf2File: MS, sampleMatch: /^Celest/i, excitation: 'mallet', formants: [{ freq: 920, q: 2.0, gainDb: 2.5 }, { freq: 3400, q: 2.2, gainDb: 2.2 }], unisonDetuneCents: 1.4, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 2400, brightnessCeilHz: 12000, defaultReleaseSec: 0.72, noiseFreqHz: 3800, noiseGain: 0.1, gmPrograms: [8, 10] },
  { id: 'dulcimer', name: 'Hammered Dulcimer', category: 'plucked', sf2File: GU, sampleMatch: /^Dulcimer/i, excitation: 'mallet', formants: [{ freq: 540, q: 2.2, gainDb: 3.0 }, { freq: 2600, q: 2.0, gainDb: 2.8 }], unisonDetuneCents: 4.2, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1800, brightnessCeilHz: 10800, defaultReleaseSec: 0.65, noiseFreqHz: 3600, noiseGain: 0.16, gmPrograms: [15] },

  // === ORGANS & ACCORDIONS (6) ===
  { id: 'drawbar_organ', name: 'Hammond Drawbar Organ', category: 'organ', sf2File: 'DrawbarOrganEmulation-20190712.sf2', sampleMatch: /./, excitation: 'tonewheel', formants: [{ freq: 420, q: 1.3, gainDb: 2.5 }, { freq: 1850, q: 1.5, gainDb: 2.0 }], unisonDetuneCents: 5.5, vibratoRate: 6.1, vibratoDepthCents: 11, vibratoDelaySec: 0.02, brightnessFloorHz: 2200, brightnessCeilHz: 7400, defaultReleaseSec: 0.09, noiseFreqHz: 3600, noiseGain: 0.05, gmPrograms: [16] },
  { id: 'percussive_organ', name: 'Jazz Percussive Organ', category: 'organ', sf2File: MS, sampleMatch: /^B3/i, excitation: 'tonewheel', formants: [{ freq: 520, q: 1.5, gainDb: 2.8 }, { freq: 2400, q: 1.6, gainDb: 2.5 }], unisonDetuneCents: 4.8, vibratoRate: 6.4, vibratoDepthCents: 12, vibratoDelaySec: 0.02, brightnessFloorHz: 2400, brightnessCeilHz: 8600, defaultReleaseSec: 0.08, noiseFreqHz: 4200, noiseGain: 0.08, gmPrograms: [17] },
  { id: 'rock_organ', name: 'Rotary Rock Organ', category: 'organ', sf2File: MS, sampleMatch: /^Rock Organ/i, excitation: 'tonewheel', formants: [{ freq: 480, q: 1.5, gainDb: 3.5 }, { freq: 2100, q: 1.8, gainDb: 3.2 }], unisonDetuneCents: 7.2, vibratoRate: 6.8, vibratoDepthCents: 16, vibratoDelaySec: 0.02, brightnessFloorHz: 2600, brightnessCeilHz: 9000, defaultReleaseSec: 0.1, noiseFreqHz: 3800, noiseGain: 0.07, gmPrograms: [18] },
  { id: 'pipe_organ', name: 'Cathedral Pipe Organ', category: 'organ', sf2File: MS, sampleMatch: /^Church Organ/i, excitation: 'air', formants: [{ freq: 260, q: 1.4, gainDb: 3.8 }, { freq: 1450, q: 1.6, gainDb: 2.4 }, { freq: 3800, q: 1.8, gainDb: 2.2 }], unisonDetuneCents: 8.5, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1800, brightnessCeilHz: 10500, defaultReleaseSec: 0.36, noiseFreqHz: 2400, noiseGain: 0.08, gmPrograms: [19, 20] },
  { id: 'accordion', name: 'Parisian Accordion', category: 'organ', sf2File: GU, sampleMatch: /^Accordion/i, excitation: 'reed', formants: [{ freq: 640, q: 2.0, gainDb: 3.2 }, { freq: 1850, q: 2.2, gainDb: 3.0 }], unisonDetuneCents: 12.5, vibratoRate: 4.5, vibratoDepthCents: 6, vibratoDelaySec: 0.15, brightnessFloorHz: 1400, brightnessCeilHz: 6400, defaultReleaseSec: 0.14, noiseFreqHz: 2400, noiseGain: 0.07, gmPrograms: [21, 23] },
  { id: 'harmonica', name: 'Blues Harmonica', category: 'woodwind', sf2File: GU, sampleMatch: /^Harmonica/i, excitation: 'reed', formants: [{ freq: 920, q: 2.5, gainDb: 4.2 }, { freq: 2650, q: 2.4, gainDb: 3.5 }], unisonDetuneCents: 3.5, vibratoRate: 5.8, vibratoDepthCents: 20, vibratoDelaySec: 0.16, brightnessFloorHz: 1600, brightnessCeilHz: 7200, defaultReleaseSec: 0.14, noiseFreqHz: 2800, noiseGain: 0.12, gmPrograms: [22] },

  // === GUITARS & PLUCKED STRINGS (11) ===
  { id: 'nylon_guitar', name: 'Spanish Nylon Guitar', category: 'plucked', sf2File: GU, sampleMatch: /^Nylon Guitar/i, excitation: 'pluck', formants: [{ freq: 105, q: 2.6, gainDb: 4.5 }, { freq: 220, q: 2.2, gainDb: 3.0 }, { freq: 2100, q: 1.8, gainDb: -1.5 }], unisonDetuneCents: 1.2, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 900, brightnessCeilHz: 6800, defaultReleaseSec: 0.62, noiseFreqHz: 2100, noiseGain: 0.16, gmPrograms: [24] },
  { id: 'steel_guitar', name: 'Acoustic Steel Guitar', category: 'plucked', sf2File: 'FSS-SteelStringGuitar-small-20200521.sf2', sampleMatch: /./, excitation: 'pluck', formants: [{ freq: 115, q: 2.4, gainDb: 4.0 }, { freq: 245, q: 2.0, gainDb: 2.5 }, { freq: 2800, q: 1.8, gainDb: 1.8 }], unisonDetuneCents: 1.6, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1100, brightnessCeilHz: 9600, defaultReleaseSec: 0.55, noiseFreqHz: 3200, noiseGain: 0.18, gmPrograms: [25] },
  { id: 'jazz_guitar', name: 'Hollowbody Jazz Guitar', category: 'plucked', sf2File: GU, sampleMatch: /^Jazz Guitar/i, excitation: 'pluck', formants: [{ freq: 195, q: 2.0, gainDb: 3.8 }, { freq: 980, q: 1.8, gainDb: 2.2 }, { freq: 3200, q: 1.8, gainDb: -3.0 }], unisonDetuneCents: 1.4, vibratoRate: 4.8, vibratoDepthCents: 7, vibratoDelaySec: 0.34, brightnessFloorHz: 850, brightnessCeilHz: 4600, defaultReleaseSec: 0.38, noiseFreqHz: 2200, noiseGain: 0.12, gmPrograms: [26] },
  { id: 'electric_guitar_clean', name: 'Clean Strat Electric Guitar', category: 'plucked', sf2File: MS, sampleMatch: /^Clean F/i, excitation: 'pluck', formants: [{ freq: 220, q: 1.6, gainDb: 2.0 }, { freq: 1750, q: 2.0, gainDb: 3.2 }, { freq: 3800, q: 1.8, gainDb: -1.5 }], unisonDetuneCents: 1.8, vibratoRate: 5.0, vibratoDepthCents: 8, vibratoDelaySec: 0.32, brightnessFloorHz: 1400, brightnessCeilHz: 7800, defaultReleaseSec: 0.34, noiseFreqHz: 2900, noiseGain: 0.15, gmPrograms: [27] },
  { id: 'muted_guitar', name: 'Funk Palm-Muted Guitar', category: 'plucked', sf2File: MS, sampleMatch: /^PalmMuted Gtr/i, excitation: 'pluck', formants: [{ freq: 260, q: 2.2, gainDb: 3.5 }, { freq: 1450, q: 2.2, gainDb: 3.0 }], unisonDetuneCents: 1.2, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 900, brightnessCeilHz: 4200, defaultReleaseSec: 0.09, noiseFreqHz: 2400, noiseGain: 0.22, gmPrograms: [28] },
  { id: 'electric_guitar_rock', name: 'Overdriven Rock Guitar', category: 'plucked', sf2File: GU, sampleMatch: /^Overdrive Guitar/i, excitation: 'pluck', formants: [{ freq: 165, q: 2.0, gainDb: 3.5 }, { freq: 1450, q: 2.4, gainDb: 4.5 }, { freq: 3600, q: 2.2, gainDb: -4.0 }], unisonDetuneCents: 4.5, vibratoRate: 5.4, vibratoDepthCents: 14, vibratoDelaySec: 0.25, brightnessFloorHz: 1800, brightnessCeilHz: 5400, defaultReleaseSec: 0.26, noiseFreqHz: 2200, noiseGain: 0.18, gmPrograms: [29] },
  { id: 'metal_distortion_guitar', name: 'High-Gain Metal Guitar', category: 'plucked', sf2File: MS, sampleMatch: /^Distortion/i, excitation: 'pluck', formants: [{ freq: 140, q: 2.2, gainDb: 4.2 }, { freq: 1650, q: 2.5, gainDb: 5.0 }, { freq: 3800, q: 2.4, gainDb: -4.5 }], unisonDetuneCents: 6.2, vibratoRate: 5.6, vibratoDepthCents: 16, vibratoDelaySec: 0.22, brightnessFloorHz: 2100, brightnessCeilHz: 5600, defaultReleaseSec: 0.24, noiseFreqHz: 2400, noiseGain: 0.2, gmPrograms: [30] },
  { id: 'guitar_harmonics', name: 'Bell Guitar Harmonics', category: 'plucked', sf2File: MS, sampleMatch: /^Harmonics/i, excitation: 'pluck', formants: [{ freq: 1200, q: 2.4, gainDb: 3.2 }, { freq: 3400, q: 2.2, gainDb: 2.5 }], unisonDetuneCents: 1.0, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 2200, brightnessCeilHz: 11000, defaultReleaseSec: 0.8, noiseFreqHz: 3800, noiseGain: 0.12, gmPrograms: [31] },
  { id: 'concert_harp', name: 'Orchestral Concert Harp', category: 'plucked', sf2File: 'ConcertHarp-small-20200702.sf2', sampleMatch: /./, excitation: 'pluck', formants: [{ freq: 260, q: 1.8, gainDb: 3.0 }, { freq: 1450, q: 2.0, gainDb: 2.0 }], unisonDetuneCents: 1.4, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1200, brightnessCeilHz: 10500, defaultReleaseSec: 0.95, noiseFreqHz: 2600, noiseGain: 0.14, gmPrograms: [46] },
  { id: 'banjo', name: 'Bluegrass 5-String Banjo', category: 'plucked', sf2File: MS, sampleMatch: /^Banjo/i, excitation: 'pluck', formants: [{ freq: 480, q: 2.6, gainDb: 4.5 }, { freq: 2150, q: 2.4, gainDb: 4.2 }], unisonDetuneCents: 1.8, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1900, brightnessCeilHz: 9800, defaultReleaseSec: 0.22, noiseFreqHz: 3500, noiseGain: 0.22, gmPrograms: [105] },
  { id: 'sitar_world', name: 'Indian Sitar', category: 'plucked', sf2File: MS, sampleMatch: /^Sitar/i, excitation: 'pluck', formants: [{ freq: 820, q: 3.2, gainDb: 5.0 }, { freq: 2450, q: 3.0, gainDb: 4.5 }], unisonDetuneCents: 8.5, vibratoRate: 5.8, vibratoDepthCents: 22, vibratoDelaySec: 0.12, brightnessFloorHz: 2200, brightnessCeilHz: 11500, defaultReleaseSec: 0.65, noiseFreqHz: 3800, noiseGain: 0.18, gmPrograms: [104] },

  // === BASSES (6) ===
  { id: 'acoustic_bass', name: 'Upright Jazz Double Bass', category: 'bass', sf2File: GU, sampleMatch: /^(Double Bass|Acoustic Bass)/i, excitation: 'pluck', formants: [{ freq: 88, q: 2.2, gainDb: 4.5 }, { freq: 240, q: 2.0, gainDb: 3.0 }], unisonDetuneCents: 1.0, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 240, brightnessCeilHz: 1500, defaultReleaseSec: 0.24, noiseFreqHz: 680, noiseGain: 0.14, gmPrograms: [32, 43] },
  { id: 'electric_bass', name: 'Electric Finger P-Bass', category: 'bass', sf2File: MS, sampleMatch: /^Finger Bass/i, excitation: 'pluck', formants: [{ freq: 95, q: 1.8, gainDb: 4.0 }, { freq: 680, q: 1.8, gainDb: 2.2 }], unisonDetuneCents: 0.8, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 320, brightnessCeilHz: 2400, defaultReleaseSec: 0.16, noiseFreqHz: 950, noiseGain: 0.12, gmPrograms: [33] },
  { id: 'pick_bass', name: 'Rock Picked Electric Bass', category: 'bass', sf2File: MS, sampleMatch: /^Picked Bass/i, excitation: 'pluck', formants: [{ freq: 105, q: 1.8, gainDb: 3.8 }, { freq: 1150, q: 2.0, gainDb: 3.2 }], unisonDetuneCents: 1.0, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 480, brightnessCeilHz: 3600, defaultReleaseSec: 0.15, noiseFreqHz: 1800, noiseGain: 0.18, gmPrograms: [34] },
  { id: 'fretless_bass', name: 'Smooth Fretless Bass', category: 'bass', sf2File: MS, sampleMatch: /^Fretless/i, excitation: 'pluck', formants: [{ freq: 115, q: 2.0, gainDb: 3.8 }, { freq: 540, q: 2.2, gainDb: 3.5 }], unisonDetuneCents: 1.2, vibratoRate: 4.8, vibratoDepthCents: 14, vibratoDelaySec: 0.25, brightnessFloorHz: 360, brightnessCeilHz: 2200, defaultReleaseSec: 0.28, noiseFreqHz: 880, noiseGain: 0.1, gmPrograms: [35] },
  { id: 'slap_bass', name: 'Funk Slap & Pop Bass', category: 'bass', sf2File: MS, sampleMatch: /^Slap Bass/i, excitation: 'pluck', formants: [{ freq: 92, q: 1.8, gainDb: 4.2 }, { freq: 1650, q: 2.2, gainDb: 4.5 }], unisonDetuneCents: 1.0, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 750, brightnessCeilHz: 5400, defaultReleaseSec: 0.14, noiseFreqHz: 2600, noiseGain: 0.22, gmPrograms: [36, 37] },
  { id: 'analog_synth_bass', name: 'Classic Analog Synth Bass', category: 'bass', sf2File: GU, sampleMatch: /^Synth Bass/i, excitation: 'pluck', formants: [{ freq: 85, q: 1.6, gainDb: 4.0 }, { freq: 580, q: 2.0, gainDb: 2.8 }], unisonDetuneCents: 4.5, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 280, brightnessCeilHz: 3400, defaultReleaseSec: 0.14, noiseFreqHz: 900, noiseGain: 0.04, gmPrograms: [38, 39] },

  // === ORCHESTRAL STRINGS (6) ===
  { id: 'solo_violin', name: 'Solo Expressive Violin', category: 'strings', sf2File: MS, sampleMatch: /^Violin/i, excitation: 'bow', formants: [{ freq: 480, q: 2.4, gainDb: 3.8 }, { freq: 1150, q: 2.0, gainDb: 2.2 }, { freq: 2750, q: 2.6, gainDb: 3.5 }], unisonDetuneCents: 1.8, vibratoRate: 5.7, vibratoDepthCents: 18, vibratoDelaySec: 0.22, brightnessFloorHz: 1100, brightnessCeilHz: 7800, defaultReleaseSec: 0.24, noiseFreqHz: 3400, noiseGain: 0.09, gmPrograms: [40, 110] },
  { id: 'solo_viola', name: 'Solo Concert Viola', category: 'strings', sf2File: MS, sampleMatch: /^Viola/i, excitation: 'bow', formants: [{ freq: 340, q: 2.4, gainDb: 4.0 }, { freq: 880, q: 2.0, gainDb: 2.5 }, { freq: 2200, q: 2.4, gainDb: 2.2 }], unisonDetuneCents: 1.8, vibratoRate: 5.4, vibratoDepthCents: 16, vibratoDelaySec: 0.24, brightnessFloorHz: 850, brightnessCeilHz: 6200, defaultReleaseSec: 0.26, noiseFreqHz: 2600, noiseGain: 0.09, gmPrograms: [41] },
  { id: 'solo_cello', name: 'Solo Warm Cello', category: 'strings', sf2File: MS, sampleMatch: /^Cello\s/i, excitation: 'bow', formants: [{ freq: 210, q: 2.2, gainDb: 4.2 }, { freq: 580, q: 2.0, gainDb: 2.8 }, { freq: 1750, q: 2.2, gainDb: 1.8 }], unisonDetuneCents: 2.2, vibratoRate: 5.1, vibratoDepthCents: 15, vibratoDelaySec: 0.26, brightnessFloorHz: 650, brightnessCeilHz: 4600, defaultReleaseSec: 0.32, noiseFreqHz: 1900, noiseGain: 0.09, gmPrograms: [42] },
  { id: 'pizzicato_strings', name: 'Orchestral Pizzicato Strings', category: 'plucked', sf2File: MS, sampleMatch: /^Pizz\s/i, excitation: 'pluck', formants: [{ freq: 240, q: 2.0, gainDb: 3.5 }, { freq: 1150, q: 2.0, gainDb: 2.4 }], unisonDetuneCents: 5.5, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 950, brightnessCeilHz: 5200, defaultReleaseSec: 0.24, noiseFreqHz: 2200, noiseGain: 0.16, gmPrograms: [45] },
  { id: 'string_ensemble', name: 'Symphonic String Ensemble', category: 'strings', sf2File: GU, sampleMatch: /^StrLoop/i, excitation: 'bow', formants: [{ freq: 340, q: 1.5, gainDb: 2.8 }, { freq: 1400, q: 1.6, gainDb: 1.8 }, { freq: 3200, q: 1.8, gainDb: 2.0 }], unisonDetuneCents: 14.0, vibratoRate: 5.2, vibratoDepthCents: 11, vibratoDelaySec: 0.32, brightnessFloorHz: 850, brightnessCeilHz: 6800, defaultReleaseSec: 0.72, noiseFreqHz: 2600, noiseGain: 0.07, gmPrograms: [44, 48, 49] },
  { id: 'synth_strings', name: 'Warm Analog Synth Strings', category: 'strings', sf2File: GU, sampleMatch: /^Synth Strings/i, excitation: 'bow', formants: [{ freq: 420, q: 1.4, gainDb: 2.5 }, { freq: 2400, q: 1.6, gainDb: 2.2 }], unisonDetuneCents: 18.0, vibratoRate: 4.8, vibratoDepthCents: 9, vibratoDelaySec: 0.15, brightnessFloorHz: 1100, brightnessCeilHz: 7800, defaultReleaseSec: 0.85, noiseFreqHz: 2400, noiseGain: 0.04, gmPrograms: [50, 51] },

  // === CHOIR & VOCALS (3) ===
  { id: 'choir_aahs', name: 'Cathedral Choir Aahs', category: 'choir', sf2File: MS, sampleMatch: /^Ahh Choir/i, excitation: 'air', formants: [{ freq: 720, q: 3.4, gainDb: 6.0 }, { freq: 1150, q: 3.6, gainDb: 4.5 }, { freq: 2650, q: 3.2, gainDb: 2.0 }], unisonDetuneCents: 16.0, vibratoRate: 5.0, vibratoDepthCents: 12, vibratoDelaySec: 0.35, brightnessFloorHz: 950, brightnessCeilHz: 4200, defaultReleaseSec: 0.85, noiseFreqHz: 2200, noiseGain: 0.06, gmPrograms: [52, 54, 55, 91] },
  { id: 'voice_oohs', name: 'Ethereal Choir Oohs', category: 'choir', sf2File: MS, sampleMatch: /^Ohh Voices/i, excitation: 'air', formants: [{ freq: 380, q: 3.5, gainDb: 5.5 }, { freq: 780, q: 3.4, gainDb: 4.0 }, { freq: 2400, q: 2.8, gainDb: -2.0 }], unisonDetuneCents: 14.0, vibratoRate: 4.8, vibratoDepthCents: 11, vibratoDelaySec: 0.32, brightnessFloorHz: 750, brightnessCeilHz: 3200, defaultReleaseSec: 0.8, noiseFreqHz: 1800, noiseGain: 0.06, gmPrograms: [53] },
  { id: 'solo_vox', name: 'Fantasy Solo Vocalist', category: 'choir', sf2File: GU, sampleMatch: /^Solo Vox/i, excitation: 'air', formants: [{ freq: 620, q: 3.0, gainDb: 4.5 }, { freq: 1450, q: 3.2, gainDb: 3.8 }, { freq: 2900, q: 2.8, gainDb: 2.5 }], unisonDetuneCents: 3.0, vibratoRate: 5.4, vibratoDepthCents: 18, vibratoDelaySec: 0.25, brightnessFloorHz: 950, brightnessCeilHz: 5200, defaultReleaseSec: 0.45, noiseFreqHz: 2400, noiseGain: 0.08, gmPrograms: [85] },

  // === BRASS (6) ===
  { id: 'trumpet_brass', name: 'Solo Concert Trumpet', category: 'brass', sf2File: GU, sampleMatch: /^Trumpet/i, excitation: 'brass', formants: [{ freq: 620, q: 2.2, gainDb: 3.5 }, { freq: 1450, q: 2.4, gainDb: 4.2 }, { freq: 3100, q: 2.0, gainDb: 1.5 }], unisonDetuneCents: 2.2, vibratoRate: 5.4, vibratoDepthCents: 12, vibratoDelaySec: 0.28, brightnessFloorHz: 850, brightnessCeilHz: 7200, defaultReleaseSec: 0.18, noiseFreqHz: 2400, noiseGain: 0.09, gmPrograms: [56] },
  { id: 'trombone', name: 'Orchestral Trombone', category: 'brass', sf2File: MS, sampleMatch: /^Trombone/i, excitation: 'brass', formants: [{ freq: 380, q: 2.2, gainDb: 4.2 }, { freq: 960, q: 2.2, gainDb: 3.0 }, { freq: 2400, q: 2.0, gainDb: -2.0 }], unisonDetuneCents: 2.5, vibratoRate: 4.9, vibratoDepthCents: 9, vibratoDelaySec: 0.32, brightnessFloorHz: 580, brightnessCeilHz: 4600, defaultReleaseSec: 0.22, noiseFreqHz: 1600, noiseGain: 0.08, gmPrograms: [57] },
  { id: 'tuba', name: 'Deep Concert Tuba', category: 'brass', sf2File: MS, sampleMatch: /^Tuba/i, excitation: 'brass', formants: [{ freq: 145, q: 2.4, gainDb: 5.0 }, { freq: 420, q: 2.0, gainDb: 3.0 }], unisonDetuneCents: 1.8, vibratoRate: 4.2, vibratoDepthCents: 5, vibratoDelaySec: 0.35, brightnessFloorHz: 260, brightnessCeilHz: 1850, defaultReleaseSec: 0.26, noiseFreqHz: 680, noiseGain: 0.07, gmPrograms: [58] },
  { id: 'muted_trumpet', name: 'Jazz Harmon Muted Trumpet', category: 'brass', sf2File: MS, sampleMatch: /^Muted Trumpet/i, excitation: 'brass', formants: [{ freq: 1150, q: 3.6, gainDb: 5.5 }, { freq: 2650, q: 3.2, gainDb: 4.2 }], unisonDetuneCents: 1.6, vibratoRate: 5.6, vibratoDepthCents: 16, vibratoDelaySec: 0.22, brightnessFloorHz: 1400, brightnessCeilHz: 7800, defaultReleaseSec: 0.14, noiseFreqHz: 3200, noiseGain: 0.12, gmPrograms: [59] },
  { id: 'french_horn', name: 'Heroic French Horn', category: 'brass', sf2File: GU, sampleMatch: /^(FrHorns_|French Horn)/i, excitation: 'brass', formants: [{ freq: 340, q: 2.2, gainDb: 4.0 }, { freq: 880, q: 2.0, gainDb: 2.5 }, { freq: 2400, q: 2.0, gainDb: -3.5 }], unisonDetuneCents: 6.5, vibratoRate: 4.6, vibratoDepthCents: 7, vibratoDelaySec: 0.35, brightnessFloorHz: 520, brightnessCeilHz: 3800, defaultReleaseSec: 0.32, noiseFreqHz: 1400, noiseGain: 0.07, gmPrograms: [60] },
  { id: 'brass_section', name: 'Epic Symphonic Brass Section', category: 'brass', sf2File: MS, sampleMatch: /^Brass Section/i, excitation: 'brass', formants: [{ freq: 480, q: 1.8, gainDb: 3.8 }, { freq: 1350, q: 2.0, gainDb: 4.0 }, { freq: 2950, q: 2.0, gainDb: 1.5 }], unisonDetuneCents: 11.5, vibratoRate: 4.8, vibratoDepthCents: 8, vibratoDelaySec: 0.35, brightnessFloorHz: 680, brightnessCeilHz: 6400, defaultReleaseSec: 0.28, noiseFreqHz: 2100, noiseGain: 0.08, gmPrograms: [61, 62, 63] },

  // === WOODWINDS & REEDS (12) ===
  { id: 'soprano_sax', name: 'Soprano Saxophone', category: 'woodwind', sf2File: MS, sampleMatch: /^Sax-Soprano/i, excitation: 'reed', formants: [{ freq: 860, q: 2.4, gainDb: 4.0 }, { freq: 2150, q: 2.4, gainDb: 3.2 }], unisonDetuneCents: 1.5, vibratoRate: 5.6, vibratoDepthCents: 18, vibratoDelaySec: 0.2, brightnessFloorHz: 1100, brightnessCeilHz: 6800, defaultReleaseSec: 0.14, noiseFreqHz: 2800, noiseGain: 0.11, gmPrograms: [64] },
  { id: 'alto_sax', name: 'Jazz Alto Saxophone', category: 'woodwind', sf2File: MS, sampleMatch: /^Sax-Alto/i, excitation: 'reed', formants: [{ freq: 720, q: 2.4, gainDb: 4.2 }, { freq: 1780, q: 2.4, gainDb: 3.4 }], unisonDetuneCents: 1.8, vibratoRate: 5.4, vibratoDepthCents: 17, vibratoDelaySec: 0.22, brightnessFloorHz: 900, brightnessCeilHz: 6200, defaultReleaseSec: 0.15, noiseFreqHz: 2400, noiseGain: 0.12, gmPrograms: [65] },
  { id: 'tenor_sax', name: 'Warm Tenor Saxophone', category: 'woodwind', sf2File: 'TenorSaxophone-small-20200717.sf2', sampleMatch: /./, excitation: 'reed', formants: [{ freq: 580, q: 2.2, gainDb: 4.2 }, { freq: 1480, q: 2.5, gainDb: 3.0 }, { freq: 2900, q: 2.0, gainDb: -2.0 }], unisonDetuneCents: 2.0, vibratoRate: 5.2, vibratoDepthCents: 16, vibratoDelaySec: 0.24, brightnessFloorHz: 750, brightnessCeilHz: 5400, defaultReleaseSec: 0.16, noiseFreqHz: 2100, noiseGain: 0.12, gmPrograms: [66] },
  { id: 'baritone_sax', name: 'Deep Baritone Saxophone', category: 'woodwind', sf2File: MS, sampleMatch: /^Sax-Baritone/i, excitation: 'reed', formants: [{ freq: 380, q: 2.2, gainDb: 4.5 }, { freq: 1050, q: 2.2, gainDb: 3.2 }], unisonDetuneCents: 2.2, vibratoRate: 4.8, vibratoDepthCents: 13, vibratoDelaySec: 0.26, brightnessFloorHz: 520, brightnessCeilHz: 3900, defaultReleaseSec: 0.18, noiseFreqHz: 1500, noiseGain: 0.12, gmPrograms: [67] },
  { id: 'oboe', name: 'Orchestral Oboe', category: 'woodwind', sf2File: MS, sampleMatch: /^Oboe/i, excitation: 'reed', formants: [{ freq: 1120, q: 2.8, gainDb: 5.0 }, { freq: 2750, q: 2.6, gainDb: 3.5 }], unisonDetuneCents: 1.0, vibratoRate: 5.3, vibratoDepthCents: 14, vibratoDelaySec: 0.24, brightnessFloorHz: 1200, brightnessCeilHz: 6400, defaultReleaseSec: 0.14, noiseFreqHz: 2900, noiseGain: 0.08, gmPrograms: [68] },
  { id: 'english_horn', name: 'Pastoral English Horn', category: 'woodwind', sf2File: MS, sampleMatch: /^English Horn/i, excitation: 'reed', formants: [{ freq: 820, q: 2.6, gainDb: 4.8 }, { freq: 1950, q: 2.4, gainDb: 2.8 }], unisonDetuneCents: 1.2, vibratoRate: 5.1, vibratoDepthCents: 12, vibratoDelaySec: 0.26, brightnessFloorHz: 950, brightnessCeilHz: 5200, defaultReleaseSec: 0.16, noiseFreqHz: 2200, noiseGain: 0.09, gmPrograms: [69] },
  { id: 'bassoon', name: 'Orchestral Bassoon', category: 'woodwind', sf2File: GU, sampleMatch: /^Bassoon/i, excitation: 'reed', formants: [{ freq: 440, q: 2.4, gainDb: 4.5 }, { freq: 1180, q: 2.4, gainDb: 3.2 }], unisonDetuneCents: 1.2, vibratoRate: 4.9, vibratoDepthCents: 10, vibratoDelaySec: 0.28, brightnessFloorHz: 520, brightnessCeilHz: 3600, defaultReleaseSec: 0.18, noiseFreqHz: 1450, noiseGain: 0.09, gmPrograms: [70] },
  { id: 'clarinet', name: 'Orchestral Clarinet', category: 'woodwind', sf2File: 'Clarinet-20190818.sf2', sampleMatch: /./, excitation: 'reed', formants: [{ freq: 920, q: 2.4, gainDb: 3.2 }, { freq: 2350, q: 2.2, gainDb: 2.2 }], unisonDetuneCents: 1.0, vibratoRate: 4.8, vibratoDepthCents: 9, vibratoDelaySec: 0.28, brightnessFloorHz: 850, brightnessCeilHz: 4800, defaultReleaseSec: 0.14, noiseFreqHz: 2400, noiseGain: 0.09, gmPrograms: [71] },
  { id: 'piccolo', name: 'Concert Piccolo', category: 'woodwind', sf2File: MS, sampleMatch: /^Piccolo\s/i, excitation: 'air', formants: [{ freq: 2100, q: 2.0, gainDb: 3.0 }, { freq: 4400, q: 2.0, gainDb: 2.5 }], unisonDetuneCents: 1.0, vibratoRate: 5.8, vibratoDepthCents: 15, vibratoDelaySec: 0.2, brightnessFloorHz: 2400, brightnessCeilHz: 11000, defaultReleaseSec: 0.14, noiseFreqHz: 4800, noiseGain: 0.18, gmPrograms: [72] },
  { id: 'concert_flute', name: 'Concert Silver Flute', category: 'woodwind', sf2File: GU, sampleMatch: /^Flute/i, excitation: 'air', formants: [{ freq: 1200, q: 1.8, gainDb: 2.5 }, { freq: 2900, q: 2.0, gainDb: 2.0 }], unisonDetuneCents: 1.2, vibratoRate: 5.3, vibratoDepthCents: 14, vibratoDelaySec: 0.25, brightnessFloorHz: 1400, brightnessCeilHz: 7600, defaultReleaseSec: 0.18, noiseFreqHz: 3400, noiseGain: 0.16, gmPrograms: [73, 76, 78] },
  { id: 'recorder_wood', name: 'Medieval Wood Recorder', category: 'woodwind', sf2File: MS, sampleMatch: /^Recorder/i, excitation: 'air', formants: [{ freq: 1100, q: 2.2, gainDb: 3.0 }, { freq: 2400, q: 2.0, gainDb: 1.8 }], unisonDetuneCents: 0.8, vibratoRate: 5.0, vibratoDepthCents: 10, vibratoDelaySec: 0.26, brightnessFloorHz: 1300, brightnessCeilHz: 6200, defaultReleaseSec: 0.15, noiseFreqHz: 3100, noiseGain: 0.14, gmPrograms: [74] },
  { id: 'pan_flute_ocarina', name: 'Pan Flute & Fantasy Ocarina', category: 'woodwind', sf2File: MS, sampleMatch: /^(Pan Flute|Ocar)/i, excitation: 'air', formants: [{ freq: 950, q: 2.2, gainDb: 3.5 }, { freq: 2650, q: 2.0, gainDb: 2.2 }], unisonDetuneCents: 1.5, vibratoRate: 5.2, vibratoDepthCents: 14, vibratoDelaySec: 0.22, brightnessFloorHz: 1200, brightnessCeilHz: 6800, defaultReleaseSec: 0.22, noiseFreqHz: 3600, noiseGain: 0.22, gmPrograms: [75, 77, 79] },

  // === MALLETS, BELLS & WORLD (10) ===
  { id: 'glockenspiel', name: 'Orchestral Glockenspiel', category: 'mallet', sf2File: MS, sampleMatch: /^Glocken/i, excitation: 'mallet', formants: [{ freq: 2200, q: 2.4, gainDb: 3.5 }, { freq: 5200, q: 2.2, gainDb: 3.0 }], unisonDetuneCents: 1.0, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 3200, brightnessCeilHz: 14000, defaultReleaseSec: 0.85, noiseFreqHz: 5400, noiseGain: 0.14, gmPrograms: [9] },
  { id: 'vibraphone', name: 'Studio Vibraphone', category: 'mallet', sf2File: MS, sampleMatch: /^Vibraphone/i, excitation: 'mallet', formants: [{ freq: 520, q: 2.2, gainDb: 3.0 }, { freq: 2200, q: 2.0, gainDb: 1.8 }], unisonDetuneCents: 1.5, vibratoRate: 4.8, vibratoDepthCents: 4, vibratoDelaySec: 0.04, brightnessFloorHz: 1600, brightnessCeilHz: 8800, defaultReleaseSec: 0.9, noiseFreqHz: 2600, noiseGain: 0.1, gmPrograms: [11] },
  { id: 'marimba', name: 'Wooden Concert Marimba', category: 'mallet', sf2File: MS, sampleMatch: /^Marimba/i, excitation: 'mallet', formants: [{ freq: 380, q: 2.6, gainDb: 4.0 }, { freq: 1550, q: 2.2, gainDb: 2.0 }], unisonDetuneCents: 1.0, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 950, brightnessCeilHz: 5400, defaultReleaseSec: 0.35, noiseFreqHz: 1800, noiseGain: 0.16, gmPrograms: [12] },
  { id: 'xylophone', name: 'Bright Orchestral Xylophone', category: 'mallet', sf2File: MS, sampleMatch: /^Xylophone/i, excitation: 'mallet', formants: [{ freq: 880, q: 2.4, gainDb: 3.8 }, { freq: 3100, q: 2.2, gainDb: 3.2 }], unisonDetuneCents: 1.0, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 2200, brightnessCeilHz: 11500, defaultReleaseSec: 0.22, noiseFreqHz: 3900, noiseGain: 0.2, gmPrograms: [13] },
  { id: 'tubular_bells', name: 'Cathedral Tubular Bells', category: 'mallet', sf2File: GU, sampleMatch: /^Tubular Bells/i, excitation: 'mallet', formants: [{ freq: 640, q: 2.6, gainDb: 4.0 }, { freq: 2450, q: 2.4, gainDb: 3.2 }], unisonDetuneCents: 3.6, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 2000, brightnessCeilHz: 11000, defaultReleaseSec: 1.65, noiseFreqHz: 3600, noiseGain: 0.14, gmPrograms: [14, 112] },
  { id: 'kalimba', name: 'African Thumb Kalimba', category: 'mallet', sf2File: 'Kalimba-20190723.sf2', sampleMatch: /./, excitation: 'mallet', formants: [{ freq: 480, q: 3.0, gainDb: 4.5 }, { freq: 1950, q: 2.2, gainDb: 2.0 }], unisonDetuneCents: 1.2, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1400, brightnessCeilHz: 8600, defaultReleaseSec: 0.55, noiseFreqHz: 3400, noiseGain: 0.12, gmPrograms: [108] },
  { id: 'shamisen_koto', name: 'Japanese Shamisen & Koto', category: 'plucked', sf2File: MS, sampleMatch: /^(Shamisen|Koto)/i, excitation: 'pluck', formants: [{ freq: 580, q: 2.6, gainDb: 4.2 }, { freq: 2350, q: 2.6, gainDb: 3.8 }], unisonDetuneCents: 3.2, vibratoRate: 5.5, vibratoDepthCents: 16, vibratoDelaySec: 0.15, brightnessFloorHz: 1800, brightnessCeilHz: 10500, defaultReleaseSec: 0.45, noiseFreqHz: 3400, noiseGain: 0.2, gmPrograms: [106, 107] },
  { id: 'shenai_bagpipe', name: 'Celtic Bagpipe & Shenai', category: 'woodwind', sf2File: MS, sampleMatch: /^(Shenai|Bagpipe)/i, excitation: 'reed', formants: [{ freq: 950, q: 3.0, gainDb: 5.2 }, { freq: 2550, q: 2.8, gainDb: 4.2 }], unisonDetuneCents: 9.5, vibratoRate: 5.4, vibratoDepthCents: 15, vibratoDelaySec: 0.14, brightnessFloorHz: 1800, brightnessCeilHz: 7800, defaultReleaseSec: 0.18, noiseFreqHz: 2900, noiseGain: 0.11, gmPrograms: [109, 111] },
  { id: 'steel_drums', name: 'Caribbean Steel Pan Drums', category: 'mallet', sf2File: MS, sampleMatch: /^Steel Drum/i, excitation: 'mallet', formants: [{ freq: 720, q: 2.6, gainDb: 4.2 }, { freq: 2150, q: 2.2, gainDb: 2.8 }], unisonDetuneCents: 4.2, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1600, brightnessCeilHz: 9400, defaultReleaseSec: 0.42, noiseFreqHz: 3100, noiseGain: 0.16, gmPrograms: [114] },
  { id: 'timpani', name: 'Orchestral Timpani', category: 'mallet', sf2File: MS, sampleMatch: /^Timpani/i, excitation: 'mallet', formants: [{ freq: 110, q: 2.8, gainDb: 5.0 }, { freq: 240, q: 2.4, gainDb: 3.0 }], unisonDetuneCents: 3.0, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 220, brightnessCeilHz: 1400, defaultReleaseSec: 0.85, noiseFreqHz: 420, noiseGain: 0.2, gmPrograms: [47, 116, 117] },
];

const TIME_PROBES = [0.012, 0.032, 0.068, 0.13, 0.24, 0.42, 0.72, 1.15, 1.75, 2.4];

function main() {
  const sfDirs = [path.join(process.cwd(), 'soundfonts')];
  if (process.argv[3]) sfDirs.push(process.argv[3]);
  const outArg = process.argv[2] || path.join(process.cwd(), 'ddsp_dataset.json');
  const parsedCache = new Map<string, ParsedSf2>();
  const dataset: Array<{
    spec: TargetSpec;
    measuredEnv: { attack: number; decay: number; sustain: number; release: number };
    zonesCount: number;
    frames: Array<{ pitchNorm: number; timeNorm: number; harmonics: number[]; ampNorm: number; noiseRatio: number }>;
  }> = [];

  for (const spec of SPECS) {
    const fp = sfDirs.map((d) => path.join(d, spec.sf2File)).find((p) => fs.existsSync(p));
    if (!fp) {
      console.warn(`  ! Missing ${spec.sf2File} for ${spec.id}`);
      continue;
    }
    let sf2 = parsedCache.get(spec.sf2File);
    if (!sf2) {
      sf2 = parseSf2(fp);
      parsedCache.set(spec.sf2File, sf2);
    }

    const matched = sf2.samples
      .filter((s) => spec.sampleMatch.test(s.name) && s.end - s.start >= s.sampleRate * 0.1 && s.originalPitch >= 21 && s.originalPitch <= 108)
      .sort((a, b) => a.originalPitch - b.originalPitch);

    const byPitch = new Map<number, Sf2SampleHeader>();
    for (const s of matched) {
      const prev = byPitch.get(s.originalPitch);
      if (!prev || s.end - s.start > prev.end - prev.start) byPitch.set(s.originalPitch, s);
    }
    const allZones = Array.from(byPitch.values());
    const stride = Math.max(1, Math.floor(allZones.length / 20));
    const chosen = allZones.filter((_, idx) => idx % stride === 0).slice(0, 20);
    if (chosen.length === 0) {
      console.warn(`  ! No zones matched for ${spec.id} (${spec.sampleMatch})`);
      continue;
    }

    const frames: Array<{ pitchNorm: number; timeNorm: number; harmonics: number[]; ampNorm: number; noiseRatio: number }> = [];
    let atkSum = 0, decSum = 0, susSum = 0;

    for (const z of chosen) {
      const f0 = 440 * Math.pow(2, (z.originalPitch - 69 + z.pitchCorrection / 100) / 12);
      const durSec = (z.end - z.start) / z.sampleRate;
      const env = measureOnsetAndPeak(sf2.pcm, z.start, z.end, z.sampleRate);
      atkSum += env.attackSec;
      decSum += env.decaySec;
      susSum += env.sustainRatio;
      const pitchNorm = Number(Math.max(0, Math.min(1, (z.originalPitch - 24) / 72)).toFixed(4));

      for (const tProbe of TIME_PROBES) {
        const tClamped = Math.min(tProbe, Math.max(0.012, durSec - 0.04));
        const fr = extractFrame(sf2.pcm, z.start, z.end, z.sampleRate, f0, tClamped, env.peakRms);
        const timeNorm = Number((Math.log(1 + tProbe * 5) / Math.log(1 + 2.5 * 5)).toFixed(4));
        frames.push({ pitchNorm, timeNorm, harmonics: fr.harmonics, ampNorm: fr.ampNorm, noiseRatio: fr.noiseRatio });
      }
    }

    const n = chosen.length;
    const measuredEnv = {
      attack: Number((atkSum / n).toFixed(3)),
      decay: Number((decSum / n).toFixed(3)),
      sustain: Number((susSum / n).toFixed(3)),
      release: spec.defaultReleaseSec,
    };

    console.log(`  ✓ ${spec.id.padEnd(24)} | ${String(n).padStart(2)} zones | ${String(frames.length).padStart(3)} frames | Atk ${measuredEnv.attack}s Dec ${measuredEnv.decay}s Sus ${measuredEnv.sustain}`);
    dataset.push({ spec, measuredEnv, zonesCount: n, frames });
  }

  fs.mkdirSync(path.dirname(outArg), { recursive: true });
  fs.writeFileSync(outArg, JSON.stringify(dataset));
  console.log(`\nWrote v4.0 Neural DDSP dataset (${dataset.length} instruments, ${dataset.reduce((a, d) => a + d.frames.length, 0)} frames) -> ${outArg}`);
}

main();
