import type { Note, ScaleName } from './types.js';

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0, 'B#': 0,
  'C#': 1, Db: 1,
  D: 2,
  'D#': 3, Eb: 3,
  E: 4, Fb: 4,
  F: 5, 'E#': 5,
  'F#': 6, Gb: 6,
  G: 7,
  'G#': 8, Ab: 8,
  A: 9,
  'A#': 10, Bb: 10,
  B: 11, Cb: 11,
};

export const SCALE_INTERVALS: Record<ScaleName, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  melodicMinor: [0, 2, 3, 5, 7, 9, 11],
  pentatonicMajor: [0, 2, 4, 7, 9],
  pentatonicMinor: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
};

export function midiToNoteName(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  return `${NOTE_NAMES_SHARP[clamped % 12]}${octave}`;
}

export function noteNameToMidi(note: string | number): number {
  if (typeof note === 'number') {
    return Math.max(0, Math.min(127, Math.round(note)));
  }
  const trimmed = note.trim();
  if (/^\d+$/.test(trimmed)) {
    return Math.max(0, Math.min(127, parseInt(trimmed, 10)));
  }
  const match = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid note name "${note}". Expected format like C4, F#3, Bb5, or MIDI 0-127.`);
  }
  const letter = match[1].toUpperCase();
  const accidental = match[2];
  const octave = parseInt(match[3], 10);
  const key = `${letter}${accidental}`;
  const semitone = NOTE_TO_SEMITONE[key];
  if (semitone === undefined) {
    throw new Error(`Unknown pitch class "${key}"`);
  }
  return Math.max(0, Math.min(127, (octave + 1) * 12 + semitone));
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function isMidiInScale(midi: number, rootKey: string, scale: ScaleName): boolean {
  const rootSemi = NOTE_TO_SEMITONE[rootKey] ?? 0;
  const intervals = SCALE_INTERVALS[scale] ?? SCALE_INTERVALS.minor;
  const pc = ((midi % 12) - rootSemi + 12) % 12;
  return intervals.includes(pc);
}

const CHORD_QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7],
  maj: [0, 4, 7],
  M: [0, 4, 7],
  m: [0, 3, 7],
  min: [0, 3, 7],
  '-': [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  '+': [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  sus: [0, 5, 7],
  '5': [0, 7],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '7': [0, 4, 7, 10],
  dom7: [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  M7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  min7: [0, 3, 7, 10],
  '-7': [0, 3, 7, 10],
  mMaj7: [0, 3, 7, 11],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  '7sus4': [0, 5, 7, 10],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  '9': [0, 4, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
  M9: [0, 4, 7, 11, 14],
  m9: [0, 3, 7, 10, 14],
  min9: [0, 3, 7, 10, 14],
  '11': [0, 4, 7, 10, 14, 17],
  m11: [0, 3, 7, 10, 14, 17],
  maj11: [0, 4, 7, 11, 14, 17],
  '13': [0, 4, 7, 10, 14, 21],
  maj13: [0, 4, 7, 11, 14, 21],
  m13: [0, 3, 7, 10, 14, 21],
};

export type ChordVoicing = 'close' | 'open' | 'drop2' | 'power' | 'arp_up' | 'arp_down' | 'strum';

/**
 * Parses a chord symbol like "Cm9", "F#maj7", "Bb7sus4", "G/B" into MIDI notes.
 */
export function parseChordSymbol(symbol: string, octave = 4): number[] {
  const cleaned = symbol.trim();
  const [chordPart, bassPart] = cleaned.split('/');
  const match = /^([A-Ga-g])([#b]?)(.*)$/.exec(chordPart);
  if (!match) {
    throw new Error(`Invalid chord symbol "${symbol}"`);
  }
  const rootName = `${match[1].toUpperCase()}${match[2]}`;
  const quality = match[3] || '';
  const rootSemi = NOTE_TO_SEMITONE[rootName];
  if (rootSemi === undefined) {
    throw new Error(`Unknown chord root "${rootName}"`);
  }
  const intervals = CHORD_QUALITIES[quality];
  if (!intervals) {
    // Graceful fallback: check minor vs major
    const fallback = quality.startsWith('m') && !quality.startsWith('maj') ? [0, 3, 7] : [0, 4, 7];
    const rootMidi = (octave + 1) * 12 + rootSemi;
    return fallback.map((i) => rootMidi + i);
  }
  const rootMidi = (octave + 1) * 12 + rootSemi;
  const notes = intervals.map((i) => rootMidi + i);

  if (bassPart) {
    const bassMatch = /^([A-Ga-g])([#b]?)$/.exec(bassPart.trim());
    if (bassMatch) {
      const bassSemi = NOTE_TO_SEMITONE[`${bassMatch[1].toUpperCase()}${bassMatch[2]}`];
      if (bassSemi !== undefined) {
        let bassMidi = octave * 12 + bassSemi;
        if (bassMidi >= notes[0]) bassMidi -= 12;
        notes.unshift(bassMidi);
      }
    }
  }
  return notes.map((m) => Math.max(12, Math.min(115, m)));
}

export function buildChordNotes(
  symbol: string,
  startBeat: number,
  duration: number,
  octave = 4,
  voicing: ChordVoicing = 'close',
  velocity = 0.78,
  idPrefix = 'ch'
): Note[] {
  let midis = parseChordSymbol(symbol, octave);

  if (voicing === 'open' && midis.length >= 3) {
    // Raise the 2nd voice an octave for wide cinema / piano spread
    midis = [midis[0], ...midis.slice(2), midis[1] + 12].sort((a, b) => a - b);
  } else if (voicing === 'drop2' && midis.length >= 4) {
    const idx = midis.length - 2;
    midis[idx] -= 12;
    midis.sort((a, b) => a - b);
  } else if (voicing === 'power') {
    midis = [midis[0], midis[0] + 7, midis[0] + 12];
  }

  if (voicing === 'arp_up' || voicing === 'arp_down') {
    const seq = voicing === 'arp_down' ? [...midis].reverse() : midis;
    const step = Math.min(0.25, duration / Math.max(seq.length, 1));
    const result: Note[] = [];
    let t = startBeat;
    let i = 0;
    while (t < startBeat + duration - 0.001) {
      const midi = seq[i % seq.length];
      const rem = startBeat + duration - t;
      result.push({
        id: `${idPrefix}_${Math.random().toString(36).slice(2, 9)}`,
        midi,
        beat: Number(t.toFixed(4)),
        duration: Number(Math.min(step * 0.92, rem).toFixed(4)),
        velocity: Number(Math.min(1, Math.max(0.2, velocity * (i % seq.length === 0 ? 1.05 : 0.9))).toFixed(3)),
      });
      t += step;
      i++;
    }
    return result;
  }

  if (voicing === 'strum') {
    const strumGap = Math.min(0.06, duration * 0.05);
    return midis.map((midi, idx) => {
      const offset = idx * strumGap;
      return {
        id: `${idPrefix}_${Math.random().toString(36).slice(2, 9)}`,
        midi,
        beat: Number((startBeat + offset).toFixed(4)),
        duration: Number(Math.max(0.1, duration - offset).toFixed(4)),
        velocity: Number(Math.min(1, Math.max(0.25, velocity - idx * 0.03)).toFixed(3)),
      };
    });
  }

  return midis.map((midi) => ({
    id: `${idPrefix}_${Math.random().toString(36).slice(2, 9)}`,
    midi,
    beat: Number(startBeat.toFixed(4)),
    duration: Number(duration.toFixed(4)),
    velocity: Number(velocity.toFixed(3)),
  }));
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
