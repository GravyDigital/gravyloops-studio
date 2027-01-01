import fs from 'node:fs';
import path from 'node:path';

/**
 * Multi-Pitch, Multi-Frame SF2 Binary PCM Extractor for RTX 5080 Neural DDSP Training.
 * Parses actual 16-bit PCM sample zones from local CC0 & Studio SoundFont (.sf2) files,
 * extracts pitch-synchronous 32-harmonic Goertzel DFT frames across 8 time slices per
 * pitch zone, measures onset/decay envelopes & residual noise, and writes:
 *   1. `ddsp_dataset.json` (training dataset for `scripts/train_ddsp_gpu.py` on NVIDIA GPU)
 *   2. Baseline metadata for all 25 acoustic/orchestral instruments.
 */

interface Sf2SampleHeader {
  name: string;
  start: number;
  end: number;
  startLoop: number;
  endLoop: number;
  sampleRate: number;
  originalPitch: number;
  pitchCorrection: number;
  sampleType: number;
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

  let smplOffset = -1;
  let smplSize = 0;
  let shdrOffset = -1;
  let shdrSize = 0;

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
        if (listType === 'sdta' && subId === 'smpl') {
          smplOffset = sub + 8;
          smplSize = subSize;
        } else if (listType === 'pdta' && subId === 'shdr') {
          shdrOffset = sub + 8;
          shdrSize = subSize;
        }
        sub += 8 + subSize + (subSize % 2);
      }
    }
    pos += 8 + size + (size % 2);
  }

  if (smplOffset < 0 || shdrOffset < 0) throw new Error(`Missing smpl/shdr in ${filePath}`);
  const pcm = new Int16Array(buf.buffer, buf.byteOffset + smplOffset, Math.floor(smplSize / 2));

  const samples: Sf2SampleHeader[] = [];
  const numRecs = Math.floor(shdrSize / 46);
  for (let i = 0; i < numRecs; i++) {
    const o = shdrOffset + i * 46;
    const rawName = buf.toString('ascii', o, o + 20).replace(/\0.*$/, '').trim();
    if (rawName === 'EOS' || !rawName) continue;
    samples.push({
      name: rawName,
      start: buf.readUInt32LE(o + 20),
      end: buf.readUInt32LE(o + 24),
      startLoop: buf.readUInt32LE(o + 28),
      endLoop: buf.readUInt32LE(o + 32),
      sampleRate: buf.readUInt32LE(o + 36) || 44100,
      originalPitch: buf.readUInt8(o + 40),
      pitchCorrection: buf.readInt8(o + 41),
      sampleType: buf.readUInt16LE(o + 44),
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

function extractFrame(
  pcm: Int16Array,
  startIdx: number,
  endIdx: number,
  sampleRate: number,
  f0: number,
  offsetSec: number,
  peakRms: number,
  numHarmonics = 32
): { harmonics: number[]; ampNorm: number; noiseRatio: number } {
  const winLen = Math.min(Math.floor(sampleRate * 0.065), Math.max(256, endIdx - startIdx));
  const s0 = Math.min(Math.max(startIdx, startIdx + Math.floor(sampleRate * offsetSec)), Math.max(startIdx, endIdx - winLen));
  const slice = new Float32Array(winLen);
  let sumSq = 0;
  for (let i = 0; i < winLen; i++) {
    const v = (pcm[s0 + i] || 0) / 32768;
    slice[i] = v;
    sumSq += v * v;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, winLen));

  let bestF0 = f0;
  let bestMag = 0;
  for (let step = -3; step <= 3; step++) {
    const cand = f0 * Math.pow(2, (step * 10) / 1200);
    const m = goertzelMag(slice, sampleRate, cand) + 0.5 * goertzelMag(slice, sampleRate, cand * 2);
    if (m > bestMag) {
      bestMag = m;
      bestF0 = cand;
    }
  }

  const raw: number[] = [];
  let maxH = 1e-5;
  let harmEnergy = 0;
  for (let k = 1; k <= numHarmonics; k++) {
    const m = goertzelMag(slice, sampleRate, bestF0 * k);
    raw.push(m);
    if (m > maxH) maxH = m;
    harmEnergy += m * m * 0.5;
  }
  const harmonics = raw.map((m) => Number(Math.min(1, m / maxH).toFixed(4)));
  const ampNorm = Number(Math.min(1, rms / Math.max(1e-5, peakRms)).toFixed(4));
  const totalEnergy = Math.max(1e-7, rms * rms);
  const noiseRatio = Number(Math.max(0.01, Math.min(0.6, 1 - Math.min(1, harmEnergy / totalEnergy))).toFixed(3));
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
  // True perceptual attack: first frame reaching 72% of peak RMS (handles steady organs/winds accurately!)
  let atkIdx = 0;
  for (let i = 0; i < curve.length; i++) {
    if (curve[i] >= peakRms * 0.72) {
      atkIdx = i;
      break;
    }
  }
  const attackSec = Number(Math.max(0.004, Math.min(0.55, (atkIdx * hop) / sampleRate)).toFixed(3));
  const midIdx = Math.min(curve.length - 1, atkIdx + Math.floor((0.45 * sampleRate) / hop));
  const sustainRatio = Number(Math.max(0.04, Math.min(0.95, (curve[midIdx] || peakRms * 0.4) / peakRms)).toFixed(3));
  let decIdx = curve.length - 1;
  for (let i = atkIdx + 1; i < curve.length; i++) {
    if (curve[i] <= peakRms * 0.35) {
      decIdx = i;
      break;
    }
  }
  const decaySec = Number(Math.max(0.08, Math.min(2.8, ((decIdx - atkIdx) * hop) / sampleRate)).toFixed(3));
  return { peakRms, attackSec, decaySec, sustainRatio };
}

interface TargetSpec {
  id: string;
  name: string;
  category: 'piano' | 'plucked' | 'strings' | 'brass' | 'woodwind' | 'organ' | 'choir' | 'bass' | 'mallet';
  sf2File: string;
  sampleMatch: RegExp;
  excitation: 'hammer' | 'pluck' | 'bow' | 'reed' | 'brass' | 'air' | 'tonewheel' | 'mallet';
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

const SPECS: TargetSpec[] = [
  { id: 'grand_piano', name: 'Yamaha Grand Piano (Neural CC0)', category: 'piano', sf2File: 'YDP-GrandPiano-20160804.sf2', sampleMatch: /piano/i, excitation: 'hammer', formants: [{ freq: 210, q: 1.4, gainDb: 2.5 }, { freq: 920, q: 1.6, gainDb: 1.5 }, { freq: 2900, q: 2.0, gainDb: -1.5 }], unisonDetuneCents: 3.2, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 950, brightnessCeilHz: 9800, defaultReleaseSec: 0.42, noiseFreqHz: 1100, noiseGain: 0.12, gmPrograms: [0, 1, 2, 3] },
  { id: 'concert_harp', name: 'Concert Harp (Neural CC0)', category: 'plucked', sf2File: 'ConcertHarp-small-20200702.sf2', sampleMatch: /./, excitation: 'pluck', formants: [{ freq: 260, q: 1.8, gainDb: 3.0 }, { freq: 1450, q: 2.0, gainDb: 2.0 }], unisonDetuneCents: 1.4, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1200, brightnessCeilHz: 10500, defaultReleaseSec: 0.95, noiseFreqHz: 2600, noiseGain: 0.14, gmPrograms: [46] },
  { id: 'steel_guitar', name: 'Steel Acoustic Guitar (Neural)', category: 'plucked', sf2File: 'FSS-SteelStringGuitar-small-20200521.sf2', sampleMatch: /./, excitation: 'pluck', formants: [{ freq: 115, q: 2.4, gainDb: 4.0 }, { freq: 245, q: 2.0, gainDb: 2.5 }, { freq: 2800, q: 1.8, gainDb: 1.8 }], unisonDetuneCents: 1.6, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1100, brightnessCeilHz: 9600, defaultReleaseSec: 0.55, noiseFreqHz: 3200, noiseGain: 0.18, gmPrograms: [25, 105] },
  { id: 'nylon_guitar', name: 'Spanish Nylon Guitar (Neural)', category: 'plucked', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Nylon Guitar/i, excitation: 'pluck', formants: [{ freq: 105, q: 2.6, gainDb: 4.5 }, { freq: 220, q: 2.2, gainDb: 3.0 }, { freq: 2100, q: 1.8, gainDb: -1.5 }], unisonDetuneCents: 1.2, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 900, brightnessCeilHz: 6800, defaultReleaseSec: 0.62, noiseFreqHz: 2100, noiseGain: 0.16, gmPrograms: [24] },
  { id: 'tenor_sax', name: 'Tenor Saxophone (Neural CC0)', category: 'woodwind', sf2File: 'TenorSaxophone-small-20200717.sf2', sampleMatch: /./, excitation: 'reed', formants: [{ freq: 580, q: 2.2, gainDb: 4.2 }, { freq: 1480, q: 2.5, gainDb: 3.0 }, { freq: 2900, q: 2.0, gainDb: -2.0 }], unisonDetuneCents: 2.0, vibratoRate: 5.2, vibratoDepthCents: 16, vibratoDelaySec: 0.24, brightnessFloorHz: 750, brightnessCeilHz: 5400, defaultReleaseSec: 0.16, noiseFreqHz: 2100, noiseGain: 0.12, gmPrograms: [64, 65, 66, 67] },
  { id: 'clarinet', name: 'Orchestral Clarinet (Neural CC0)', category: 'woodwind', sf2File: 'Clarinet-20190818.sf2', sampleMatch: /./, excitation: 'reed', formants: [{ freq: 920, q: 2.4, gainDb: 3.2 }, { freq: 2350, q: 2.2, gainDb: 2.2 }], unisonDetuneCents: 1.0, vibratoRate: 4.8, vibratoDepthCents: 9, vibratoDelaySec: 0.28, brightnessFloorHz: 850, brightnessCeilHz: 4800, defaultReleaseSec: 0.14, noiseFreqHz: 2400, noiseGain: 0.09, gmPrograms: [68, 69, 70, 71] },
  { id: 'drawbar_organ', name: 'Hammond Drawbar Organ (Neural CC0)', category: 'organ', sf2File: 'DrawbarOrganEmulation-20190712.sf2', sampleMatch: /./, excitation: 'tonewheel', formants: [{ freq: 420, q: 1.3, gainDb: 2.5 }, { freq: 1850, q: 1.5, gainDb: 2.0 }], unisonDetuneCents: 5.5, vibratoRate: 6.1, vibratoDepthCents: 11, vibratoDelaySec: 0.02, brightnessFloorHz: 2200, brightnessCeilHz: 7400, defaultReleaseSec: 0.09, noiseFreqHz: 3600, noiseGain: 0.05, gmPrograms: [16, 17, 18, 19, 20] },
  { id: 'kalimba', name: 'African Kalimba (Neural CC0)', category: 'mallet', sf2File: 'Kalimba-20190723.sf2', sampleMatch: /./, excitation: 'mallet', formants: [{ freq: 480, q: 3.0, gainDb: 4.5 }, { freq: 1950, q: 2.2, gainDb: 2.0 }], unisonDetuneCents: 1.2, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 1400, brightnessCeilHz: 8600, defaultReleaseSec: 0.55, noiseFreqHz: 3400, noiseGain: 0.12, gmPrograms: [108, 10, 112] },
  { id: 'rhodes_ep', name: 'Electric Piano Rhodes (Neural)', category: 'piano', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^CP-80 EP/i, excitation: 'mallet', formants: [{ freq: 380, q: 1.5, gainDb: 3.0 }, { freq: 2400, q: 2.0, gainDb: 2.2 }], unisonDetuneCents: 4.2, vibratoRate: 4.2, vibratoDepthCents: 5, vibratoDelaySec: 0.05, brightnessFloorHz: 1100, brightnessCeilHz: 7800, defaultReleaseSec: 0.35, noiseFreqHz: 3200, noiseGain: 0.07, gmPrograms: [4, 5, 7] },
  { id: 'harpsichord', name: 'Baroque Harpsichord (Neural)', category: 'plucked', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Harpsi/i, excitation: 'pluck', formants: [{ freq: 950, q: 1.8, gainDb: 2.5 }, { freq: 3600, q: 1.8, gainDb: 3.5 }], unisonDetuneCents: 2.5, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 3000, brightnessCeilHz: 13000, defaultReleaseSec: 0.18, noiseFreqHz: 4600, noiseGain: 0.18, gmPrograms: [6] },
  { id: 'electric_guitar_clean', name: 'Electric Guitar Clean (Neural)', category: 'plucked', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^(Clean Guitar|Jazz Guitar)/i, excitation: 'pluck', formants: [{ freq: 220, q: 1.6, gainDb: 2.0 }, { freq: 1750, q: 2.0, gainDb: 3.2 }, { freq: 3800, q: 1.8, gainDb: -2.0 }], unisonDetuneCents: 1.8, vibratoRate: 5.0, vibratoDepthCents: 8, vibratoDelaySec: 0.32, brightnessFloorHz: 1400, brightnessCeilHz: 7500, defaultReleaseSec: 0.32, noiseFreqHz: 2900, noiseGain: 0.15, gmPrograms: [26, 27, 28, 31] },
  { id: 'electric_guitar_rock', name: 'Electric Guitar Rock (Neural)', category: 'plucked', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Overdrive Guitar/i, excitation: 'pluck', formants: [{ freq: 165, q: 2.0, gainDb: 3.5 }, { freq: 1450, q: 2.4, gainDb: 4.5 }, { freq: 3600, q: 2.2, gainDb: -4.0 }], unisonDetuneCents: 4.5, vibratoRate: 5.4, vibratoDepthCents: 14, vibratoDelaySec: 0.25, brightnessFloorHz: 1800, brightnessCeilHz: 5200, defaultReleaseSec: 0.26, noiseFreqHz: 2200, noiseGain: 0.18, gmPrograms: [29, 30] },
  { id: 'electric_bass', name: 'Electric Finger Bass (Neural)', category: 'bass', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Finger Bass/i, excitation: 'pluck', formants: [{ freq: 95, q: 1.8, gainDb: 4.0 }, { freq: 680, q: 1.8, gainDb: 2.2 }], unisonDetuneCents: 0.8, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 320, brightnessCeilHz: 2400, defaultReleaseSec: 0.16, noiseFreqHz: 950, noiseGain: 0.12, gmPrograms: [33, 34, 35, 36, 37, 38, 39] },
  { id: 'acoustic_bass', name: 'Upright Acoustic Bass (Neural)', category: 'bass', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Double Bass/i, excitation: 'pluck', formants: [{ freq: 88, q: 2.2, gainDb: 4.5 }, { freq: 240, q: 2.0, gainDb: 3.0 }], unisonDetuneCents: 1.0, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 240, brightnessCeilHz: 1500, defaultReleaseSec: 0.24, noiseFreqHz: 680, noiseGain: 0.14, gmPrograms: [32, 43] },
  { id: 'solo_violin', name: 'Solo Expressive Violin (Neural)', category: 'strings', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Violin/i, excitation: 'bow', formants: [{ freq: 480, q: 2.4, gainDb: 3.8 }, { freq: 1150, q: 2.0, gainDb: 2.2 }, { freq: 2750, q: 2.6, gainDb: 3.5 }], unisonDetuneCents: 1.8, vibratoRate: 5.7, vibratoDepthCents: 18, vibratoDelaySec: 0.22, brightnessFloorHz: 1100, brightnessCeilHz: 7800, defaultReleaseSec: 0.24, noiseFreqHz: 3400, noiseGain: 0.09, gmPrograms: [40, 41, 110] },
  { id: 'solo_cello', name: 'Solo Warm Cello (Neural)', category: 'strings', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Cello/i, excitation: 'bow', formants: [{ freq: 210, q: 2.2, gainDb: 4.2 }, { freq: 580, q: 2.0, gainDb: 2.8 }, { freq: 1750, q: 2.2, gainDb: 1.8 }], unisonDetuneCents: 2.2, vibratoRate: 5.1, vibratoDepthCents: 15, vibratoDelaySec: 0.26, brightnessFloorHz: 650, brightnessCeilHz: 4600, defaultReleaseSec: 0.32, noiseFreqHz: 1900, noiseGain: 0.09, gmPrograms: [42] },
  { id: 'string_ensemble', name: 'Orchestral Strings (Neural)', category: 'strings', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^(Violin|Cello|Synth Strings 1)/i, excitation: 'bow', formants: [{ freq: 340, q: 1.5, gainDb: 2.8 }, { freq: 1400, q: 1.6, gainDb: 1.8 }, { freq: 3200, q: 1.8, gainDb: 2.0 }], unisonDetuneCents: 14.0, vibratoRate: 5.2, vibratoDepthCents: 11, vibratoDelaySec: 0.32, brightnessFloorHz: 850, brightnessCeilHz: 6800, defaultReleaseSec: 0.72, noiseFreqHz: 2600, noiseGain: 0.07, gmPrograms: [44, 45, 48, 49, 50, 51] },
  { id: 'choir_aahs', name: 'Cathedral Choir (Neural)', category: 'choir', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Concert Choir/i, excitation: 'air', formants: [{ freq: 720, q: 3.4, gainDb: 6.0 }, { freq: 1150, q: 3.6, gainDb: 4.5 }, { freq: 2650, q: 3.2, gainDb: 2.0 }], unisonDetuneCents: 16.0, vibratoRate: 5.0, vibratoDepthCents: 12, vibratoDelaySec: 0.35, brightnessFloorHz: 950, brightnessCeilHz: 4200, defaultReleaseSec: 0.85, noiseFreqHz: 2200, noiseGain: 0.06, gmPrograms: [52, 53, 54, 55, 85, 91] },
  { id: 'french_horn', name: 'Heroic French Horn (Neural)', category: 'brass', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^FrHorns/i, excitation: 'brass', formants: [{ freq: 340, q: 2.2, gainDb: 4.0 }, { freq: 880, q: 2.0, gainDb: 2.5 }, { freq: 2400, q: 2.0, gainDb: -3.5 }], unisonDetuneCents: 6.5, vibratoRate: 4.6, vibratoDepthCents: 7, vibratoDelaySec: 0.35, brightnessFloorHz: 520, brightnessCeilHz: 3800, defaultReleaseSec: 0.32, noiseFreqHz: 1400, noiseGain: 0.07, gmPrograms: [60, 58] },
  { id: 'trumpet_brass', name: 'Orchestral Trumpet & Brass (Neural)', category: 'brass', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Trumpet/i, excitation: 'brass', formants: [{ freq: 620, q: 2.2, gainDb: 3.5 }, { freq: 1450, q: 2.4, gainDb: 4.2 }, { freq: 3100, q: 2.0, gainDb: 1.5 }], unisonDetuneCents: 7.5, vibratoRate: 5.4, vibratoDepthCents: 11, vibratoDelaySec: 0.28, brightnessFloorHz: 750, brightnessCeilHz: 6600, defaultReleaseSec: 0.22, noiseFreqHz: 2400, noiseGain: 0.09, gmPrograms: [56, 57, 59, 61, 62, 63] },
  { id: 'concert_flute', name: 'Concert Silver Flute (Neural)', category: 'woodwind', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Flute/i, excitation: 'air', formants: [{ freq: 1200, q: 1.8, gainDb: 2.5 }, { freq: 2900, q: 2.0, gainDb: 2.0 }], unisonDetuneCents: 1.2, vibratoRate: 5.3, vibratoDepthCents: 14, vibratoDelaySec: 0.25, brightnessFloorHz: 1400, brightnessCeilHz: 7600, defaultReleaseSec: 0.18, noiseFreqHz: 3400, noiseGain: 0.16, gmPrograms: [72, 73, 74, 75, 76, 77, 78, 79] },
  { id: 'vibraphone', name: 'Studio Vibraphone (Neural)', category: 'mallet', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Vibraphone/i, excitation: 'mallet', formants: [{ freq: 520, q: 2.2, gainDb: 3.0 }, { freq: 2200, q: 2.0, gainDb: 1.8 }], unisonDetuneCents: 1.5, vibratoRate: 4.8, vibratoDepthCents: 4, vibratoDelaySec: 0.04, brightnessFloorHz: 1600, brightnessCeilHz: 8800, defaultReleaseSec: 0.9, noiseFreqHz: 2600, noiseGain: 0.1, gmPrograms: [8, 9, 11, 14, 15, 114] },
  { id: 'marimba', name: 'Wooden Marimba (Neural)', category: 'mallet', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Marimba/i, excitation: 'mallet', formants: [{ freq: 380, q: 2.6, gainDb: 4.0 }, { freq: 1550, q: 2.2, gainDb: 2.0 }], unisonDetuneCents: 1.0, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 950, brightnessCeilHz: 5400, defaultReleaseSec: 0.35, noiseFreqHz: 1800, noiseGain: 0.16, gmPrograms: [12, 13] },
  { id: 'accordion', name: 'Parisian Accordion (Neural)', category: 'organ', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Accordion/i, excitation: 'reed', formants: [{ freq: 640, q: 2.0, gainDb: 3.2 }, { freq: 1850, q: 2.2, gainDb: 3.0 }], unisonDetuneCents: 12.5, vibratoRate: 4.5, vibratoDepthCents: 6, vibratoDelaySec: 0.15, brightnessFloorHz: 1400, brightnessCeilHz: 6400, defaultReleaseSec: 0.14, noiseFreqHz: 2400, noiseGain: 0.07, gmPrograms: [21, 22, 23, 109] },
  { id: 'sitar_world', name: 'Koto & Sitar World (Neural)', category: 'plucked', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^(Koto|Sitar|Shamisen)/i, excitation: 'pluck', formants: [{ freq: 820, q: 3.2, gainDb: 5.0 }, { freq: 2450, q: 3.0, gainDb: 4.5 }], unisonDetuneCents: 8.0, vibratoRate: 5.8, vibratoDepthCents: 22, vibratoDelaySec: 0.12, brightnessFloorHz: 2200, brightnessCeilHz: 11500, defaultReleaseSec: 0.65, noiseFreqHz: 3800, noiseGain: 0.18, gmPrograms: [104, 106, 107, 111] },
  { id: 'timpani', name: 'Orchestral Timpani (Neural)', category: 'mallet', sf2File: 'GeneralUser-GS.sf2', sampleMatch: /^Timpani/i, excitation: 'mallet', formants: [{ freq: 110, q: 2.8, gainDb: 5.0 }, { freq: 240, q: 2.4, gainDb: 3.0 }], unisonDetuneCents: 3.0, vibratoRate: 0, vibratoDepthCents: 0, vibratoDelaySec: 0, brightnessFloorHz: 220, brightnessCeilHz: 1400, defaultReleaseSec: 0.85, noiseFreqHz: 420, noiseGain: 0.2, gmPrograms: [47, 116, 117] },
];

const TIME_PROBES = [0.015, 0.045, 0.1, 0.2, 0.38, 0.68, 1.15, 1.9];

function main() {
  const sfDir = path.join(process.cwd(), 'soundfonts');
  const outArg = process.argv[2] || path.join(process.cwd(), 'ddsp_dataset.json');
  const parsedCache = new Map<string, ParsedSf2>();
  const dataset: Array<{
    spec: TargetSpec;
    measuredEnv: { attack: number; decay: number; sustain: number; release: number };
    zonesCount: number;
    frames: Array<{ pitchNorm: number; timeNorm: number; harmonics: number[]; ampNorm: number; noiseRatio: number }>;
  }> = [];

  for (const spec of SPECS) {
    const fp = path.join(sfDir, spec.sf2File);
    if (!fs.existsSync(fp)) continue;
    let sf2 = parsedCache.get(spec.sf2File);
    if (!sf2) {
      sf2 = parseSf2(fp);
      parsedCache.set(spec.sf2File, sf2);
    }

    // Collect up to 16 evenly spaced pitch zones across the instrument's full range!
    const matched = sf2.samples
      .filter((s) => spec.sampleMatch.test(s.name) && s.end - s.start >= s.sampleRate * 0.15 && s.originalPitch >= 24 && s.originalPitch <= 96)
      .sort((a, b) => a.originalPitch - b.originalPitch);

    // Deduplicate by originalPitch (keep longest sample per pitch)
    const byPitch = new Map<number, Sf2SampleHeader>();
    for (const s of matched) {
      const prev = byPitch.get(s.originalPitch);
      if (!prev || s.end - s.start > prev.end - prev.start) byPitch.set(s.originalPitch, s);
    }
    const allZones = Array.from(byPitch.values());
    const stride = Math.max(1, Math.floor(allZones.length / 16));
    const chosen = allZones.filter((_, idx) => idx % stride === 0).slice(0, 16);
    if (chosen.length === 0) {
      console.warn(`  ! No zones matched for ${spec.id}`);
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
      const pitchNorm = Number(((z.originalPitch - 24) / 72).toFixed(4)); // 0..1 across C1..C7

      for (const tProbe of TIME_PROBES) {
        const tClamped = Math.min(tProbe, Math.max(0.015, durSec - 0.05));
        const fr = extractFrame(sf2.pcm, z.start, z.end, z.sampleRate, f0, tClamped, env.peakRms, 32);
        // Log-time normalized 0..1 across 0.01s .. 2.5s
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

    console.log(`  ✓ ${spec.id.padEnd(22)} | ${String(n).padStart(2)} pitch zones | ${String(frames.length).padStart(3)} DFT frames | Atk ${measuredEnv.attack}s Dec ${measuredEnv.decay}s Sus ${measuredEnv.sustain}`);
    dataset.push({ spec, measuredEnv, zonesCount: n, frames });
  }

  fs.mkdirSync(path.dirname(outArg), { recursive: true });
  fs.writeFileSync(outArg, JSON.stringify(dataset));
  console.log(`\nWrote multi-pitch Neural DDSP training dataset (${dataset.length} instruments, ${dataset.reduce((a, d) => a + d.frames.length, 0)} frames) -> ${outArg}`);
}

main();
