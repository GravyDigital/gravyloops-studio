/**
 * Composes "Citadel of Shadows (Neural Fantasy Trap)" — a 32-bar Dark Fantasy + Trap
 * fusion track (140 BPM, D Harmonic Minor) using 100% ZERO SOUND PACKS:
 *  - ZERO .sf2 / .sf3 SoundFonts
 *  - ZERO .wav Audio Clips
 *  - Powered purely by our RTX 5080 GPU-trained Neural DDSP `GravyModeler` (5 acoustic
 *    models + live Neural Morphing), `GravyWave` Wavetable, `GravySynth` Slide 808,
 *    and `GravyDrums` Trap kit!
 */

const BASE_URL = process.env.GRAVYLOOPS_URL || 'http://127.0.0.1:4321';

async function api<T = unknown>(endpoint: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Gravy-Source': 'Antigravity Neural Composer (MCP)',
    },
    body: body !== undefined && method !== 'GET' ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${endpoint} failed: ${JSON.stringify(data)}`);
  return data as T;
}

type NoteInput = { note: string; beat: number; duration: number; velocity: number; slide?: boolean };

function darkHarpArp(notes: string[], startBeat: number): NoteInput[] {
  const out: NoteInput[] = [];
  for (let i = 0; i < 8; i++) {
    out.push({
      note: notes[i % notes.length],
      beat: startBeat + i * 0.5,
      duration: 1.1,
      velocity: i % 4 === 0 ? 0.78 : i % 2 === 0 ? 0.64 : 0.52,
    });
  }
  return out;
}

async function main() {
  console.log('Composing ZERO-SOUNDPACK Neural Fantasy Trap track into', BASE_URL);

  // 1. New song @ 140 BPM in D Harmonic Minor (D E F G A Bb C#)
  await api('/api/project/new', 'POST', {
    name: 'Citadel of Shadows (Neural Trap)',
    bpm: 140,
    key: 'D',
    scale: 'harmonicMinor',
    swing: 0.05,
  });

  // 2. Add 8 Channels — 100% Neural DDSP Modeler + Wavetable + Synth + Drums (ZERO SF2 / ZERO WAV!)
  const chHarp = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Neural Harp (DDSP)',
    type: 'modeler',
    preset: 'concert_harp',
    mixerTrackId: 1,
    volume: 0.74,
    pan: -0.25,
    color: '#38bdf8',
  });

  const chPiano = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Haunted Piano x Harpsi',
    type: 'modeler',
    preset: 'grand_piano',
    mixerTrackId: 2,
    volume: 0.7,
    pan: 0.16,
    color: '#ffa23a',
  });
  // Morph Grand Piano 25% with Harpsichord for gothic fantasy sheen!
  await api(`/api/channels/${chPiano.id}`, 'PATCH', {
    modeler: { morphModelId: 'harpsichord', morphAmount: 0.25, brightness: 0.66, attackTransient: 0.8 },
  });

  const chChoir = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Citadel Choir x Strings',
    type: 'modeler',
    preset: 'choir_aahs',
    mixerTrackId: 3,
    volume: 0.62,
    pan: 0.0,
    color: '#c084fc',
  });
  // Morph Cathedral Choir 25% with Orchestral Strings!
  await api(`/api/channels/${chChoir.id}`, 'PATCH', {
    modeler: { morphModelId: 'string_ensemble', morphAmount: 0.25, brightness: 0.56, detuneSpread: 1.3 },
  });

  const chViolin = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Shadow Solo Violin',
    type: 'modeler',
    preset: 'solo_violin',
    mixerTrackId: 4,
    volume: 0.7,
    pan: 0.22,
    color: '#2ee6a6',
  });
  await api(`/api/channels/${chViolin.id}`, 'PATCH', {
    modeler: { brightness: 0.68, vibratoScale: 1.15 },
  });

  const chHorns = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'War French Horns',
    type: 'modeler',
    preset: 'french_horn',
    mixerTrackId: 5,
    volume: 0.74,
    pan: -0.18,
    color: '#fbbf24',
  });

  const ch808 = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Shadow Slide 808',
    type: 'synth',
    preset: 'UK Drill Slide 808',
    mixerTrackId: 6,
    volume: 0.86,
    pan: 0.0,
    color: '#ff4d4f',
  });

  const chBell = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Crystal Bell (GravyWave)',
    type: 'wavetable',
    preset: 'Plucked Bell Arp',
    mixerTrackId: 7,
    volume: 0.58,
    pan: 0.28,
    color: '#f472b6',
  });

  const chDrums = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Citadel Trap Drums',
    type: 'drums',
    drumKit: 'trap',
    mixerTrackId: 8,
    volume: 0.82,
    pan: 0.0,
    color: '#ff6b4a',
  });

  // 3. Create 5 Song Patterns
  const patIntro = await api<{ id: string }>('/api/patterns', 'POST', { name: '01 Dark Citadel (Intro)', lengthBeats: 16, color: '#38bdf8' });
  const patVerse = await api<{ id: string }>('/api/patterns', 'POST', { name: '02 Shadow Walk (Verse)', lengthBeats: 32, color: '#2ee6a6' });
  const patBuild = await api<{ id: string }>('/api/patterns', 'POST', { name: '03 Summoning (Build)', lengthBeats: 16, color: '#c084fc' });
  const patDrop = await api<{ id: string }>('/api/patterns', 'POST', { name: '04 Throne of Ash (Drop)', lengthBeats: 32, color: '#ff4d4f' });
  const patOutro = await api<{ id: string }>('/api/patterns', 'POST', { name: '05 Ember Fade (Outro)', lengthBeats: 16, color: '#f472b6' });

  // D Harmonic Minor Progression (4 bars): Dm -> Bb -> Gm -> A7 (C# leading tone!)
  const harp4: NoteInput[] = [
    ...darkHarpArp(['D4', 'A4', 'D5', 'F5', 'A5', 'F5', 'D5', 'A4'], 0),
    ...darkHarpArp(['Bb3', 'F4', 'Bb4', 'D5', 'F5', 'D5', 'Bb4', 'F4'], 4),
    ...darkHarpArp(['G3', 'D4', 'G4', 'Bb4', 'D5', 'Bb4', 'G4', 'D4'], 8),
    ...darkHarpArp(['A3', 'E4', 'A4', 'C#5', 'E5', 'C#5', 'A4', 'E4'], 12),
  ];
  const harp8: NoteInput[] = [
    ...harp4,
    ...harp4.map((n) => ({ ...n, beat: n.beat + 16 })),
  ];

  // Dark Sliding 808 pattern (8 bars = 32 beats, with FL Slide Notes!)
  const bass808: NoteInput[] = [
    { note: 'D2', beat: 0, duration: 2.5, velocity: 0.94 },
    { note: 'D2', beat: 2.5, duration: 1.5, velocity: 0.88 },
    { note: 'D3', beat: 3.25, duration: 0.5, velocity: 0.9, slide: true },
    { note: 'Bb1', beat: 4, duration: 3.0, velocity: 0.92 },
    { note: 'A1', beat: 7, duration: 1.0, velocity: 0.86 },
    { note: 'G1', beat: 8, duration: 2.5, velocity: 0.92 },
    { note: 'G2', beat: 10.5, duration: 1.5, velocity: 0.88 },
    { note: 'Bb2', beat: 11.25, duration: 0.5, velocity: 0.9, slide: true },
    { note: 'A1', beat: 12, duration: 3.5, velocity: 0.94 },
    { note: 'C#2', beat: 15, duration: 0.75, velocity: 0.88, slide: true },

    { note: 'D2', beat: 16, duration: 2.5, velocity: 0.95 },
    { note: 'F2', beat: 18.5, duration: 1.5, velocity: 0.9 },
    { note: 'Bb1', beat: 20, duration: 2.5, velocity: 0.92 },
    { note: 'Bb2', beat: 22.5, duration: 1.5, velocity: 0.9 },
    { note: 'D3', beat: 23.25, duration: 0.5, velocity: 0.92, slide: true },
    { note: 'G1', beat: 24, duration: 3.0, velocity: 0.92 },
    { note: 'A1', beat: 27, duration: 1.0, velocity: 0.88 },
    { note: 'A1', beat: 28, duration: 2.0, velocity: 0.94 },
    { note: 'E2', beat: 30, duration: 1.75, velocity: 0.92 },
    { note: 'A2', beat: 31, duration: 0.75, velocity: 0.94, slide: true },
  ];

  // --- PATTERN 1: Dark Citadel Intro (16 beats) ---
  await api('/api/notes', 'POST', { patternId: patIntro.id, channelId: chHarp.id, mode: 'replace', notes: harp4 });
  await api('/api/chords', 'POST', {
    patternId: patIntro.id,
    channelId: chPiano.id,
    voicing: 'strum',
    replace: true,
    chords: [
      { chord: 'Dm', beat: 0, duration: 4, velocity: 0.62 },
      { chord: 'Bb', beat: 4, duration: 4, velocity: 0.6 },
      { chord: 'Gm', beat: 8, duration: 4, velocity: 0.62 },
      { chord: 'A', beat: 12, duration: 4, velocity: 0.66 },
    ],
  });
  await api('/api/expression-cc', 'POST', {
    patternId: patIntro.id,
    channelId: chPiano.id,
    cc: 'sustain',
    events: [{ beat: 0, value: 1 }, { beat: 3.9, value: 0 }, { beat: 4, value: 1 }, { beat: 7.9, value: 0 }, { beat: 8, value: 1 }, { beat: 11.9, value: 0 }, { beat: 12, value: 1 }, { beat: 15.9, value: 0 }],
  });
  await api('/api/chords', 'POST', {
    patternId: patIntro.id,
    channelId: chChoir.id,
    voicing: 'open',
    replace: true,
    chords: [
      { chord: 'Dm', beat: 0, duration: 8, velocity: 0.52 },
      { chord: 'Gm', beat: 8, duration: 4, velocity: 0.58 },
      { chord: 'A', beat: 12, duration: 4, velocity: 0.64 },
    ],
  });

  // --- PATTERN 2: Shadow Walk Verse (32 beats) ---
  await api('/api/notes', 'POST', { patternId: patVerse.id, channelId: chHarp.id, mode: 'replace', notes: harp8 });
  await api('/api/notes', 'POST', { patternId: patVerse.id, channelId: ch808.id, mode: 'replace', notes: bass808 });
  // Mournful Solo Violin melody
  await api('/api/notes', 'POST', {
    patternId: patVerse.id,
    channelId: chViolin.id,
    mode: 'replace',
    notes: [
      { note: 'A5', beat: 0, duration: 2.5, velocity: 0.78 },
      { note: 'Bb5', beat: 2.5, duration: 1.5, velocity: 0.82 },
      { note: 'A5', beat: 4, duration: 1.5, velocity: 0.78 },
      { note: 'F5', beat: 5.5, duration: 2.5, velocity: 0.76 },
      { note: 'G5', beat: 8, duration: 2.0, velocity: 0.8 },
      { note: 'F5', beat: 10, duration: 1.0, velocity: 0.74 },
      { note: 'E5', beat: 11, duration: 1.0, velocity: 0.72 },
      { note: 'E5', beat: 12, duration: 2.5, velocity: 0.8 },
      { note: 'C#5', beat: 14.5, duration: 1.5, velocity: 0.82 },

      { note: 'D5', beat: 16, duration: 2.0, velocity: 0.8 },
      { note: 'F5', beat: 18, duration: 2.0, velocity: 0.82 },
      { note: 'A5', beat: 20, duration: 2.5, velocity: 0.86 },
      { note: 'G5', beat: 22.5, duration: 1.5, velocity: 0.8 },
      { note: 'Bb5', beat: 24, duration: 2.5, velocity: 0.86 },
      { note: 'A5', beat: 26.5, duration: 1.5, velocity: 0.82 },
      { note: 'A5', beat: 28, duration: 3.5, velocity: 0.84 },
    ],
  });
  await api('/api/drums', 'POST', {
    patternId: patVerse.id,
    channelId: chDrums.id,
    replace: true,
    stepsPerBeat: 4,
    repeatBars: 8,
    humanizeVelocity: 0.08,
    lanes: {
      kick: 'X... .... ..x. ....',
      snare: '.... .... X... ....',
      clap: '.... .... x... ....',
      closedHat: 'x.x. x.xx x.x. xxxx',
      openHat: '.... .... .... ..o.',
      rim: '.... ..o. .... ..o.',
    },
  });

  // --- PATTERN 3: Summoning Build (16 beats) ---
  await api('/api/notes', 'POST', { patternId: patBuild.id, channelId: chHarp.id, mode: 'replace', notes: harp4 });
  await api('/api/chords', 'POST', {
    patternId: patBuild.id,
    channelId: chChoir.id,
    voicing: 'spread',
    replace: true,
    chords: [
      { chord: 'Dm', beat: 0, duration: 4, velocity: 0.68 },
      { chord: 'Bb', beat: 4, duration: 4, velocity: 0.74 },
      { chord: 'Gm', beat: 8, duration: 4, velocity: 0.8 },
      { chord: 'A', beat: 12, duration: 4, velocity: 0.88 },
    ],
  });
  await api('/api/expression-cc', 'POST', {
    patternId: patBuild.id,
    channelId: chChoir.id,
    cc: 'expression',
    events: [{ beat: 0, value: 0.45 }, { beat: 8, value: 0.75 }, { beat: 15, value: 1.0 }],
  });
  await api('/api/drums', 'POST', {
    patternId: patBuild.id,
    channelId: chDrums.id,
    replace: true,
    stepsPerBeat: 4,
    repeatBars: 4,
    lanes: {
      snare: 'x... x... x.x. xxxx',
      closedHat: 'xxxx xxxx xxxx xxxx',
    },
  });

  // --- PATTERN 4: Throne of Ash Drop (32 beats — Full Fantasy Trap Anthem!) ---
  await api('/api/notes', 'POST', { patternId: patDrop.id, channelId: chHarp.id, mode: 'replace', notes: harp8 });
  await api('/api/notes', 'POST', { patternId: patDrop.id, channelId: ch808.id, mode: 'replace', notes: bass808 });
  await api('/api/chords', 'POST', {
    patternId: patDrop.id,
    channelId: chPiano.id,
    voicing: 'spread',
    replace: true,
    chords: [
      { chord: 'Dm', beat: 0, duration: 4, velocity: 0.76 },
      { chord: 'Bb', beat: 4, duration: 4, velocity: 0.76 },
      { chord: 'Gm', beat: 8, duration: 4, velocity: 0.78 },
      { chord: 'A', beat: 12, duration: 4, velocity: 0.8 },
      { chord: 'Dm', beat: 16, duration: 4, velocity: 0.78 },
      { chord: 'Bb', beat: 20, duration: 4, velocity: 0.78 },
      { chord: 'Gm', beat: 24, duration: 4, velocity: 0.8 },
      { chord: 'A', beat: 28, duration: 4, velocity: 0.82 },
    ],
  });
  await api('/api/chords', 'POST', {
    patternId: patDrop.id,
    channelId: chChoir.id,
    voicing: 'spread',
    replace: true,
    chords: [
      { chord: 'Dm', beat: 0, duration: 4, velocity: 0.76 },
      { chord: 'Bb', beat: 4, duration: 4, velocity: 0.78 },
      { chord: 'Gm', beat: 8, duration: 4, velocity: 0.8 },
      { chord: 'A', beat: 12, duration: 4, velocity: 0.84 },
      { chord: 'Dm', beat: 16, duration: 4, velocity: 0.8 },
      { chord: 'Bb', beat: 20, duration: 4, velocity: 0.8 },
      { chord: 'Gm', beat: 24, duration: 4, velocity: 0.82 },
      { chord: 'A', beat: 28, duration: 4, velocity: 0.86 },
    ],
  });
  // Heroic Dark French Horn brass stabs!
  await api('/api/notes', 'POST', {
    patternId: patDrop.id,
    channelId: chHorns.id,
    mode: 'replace',
    notes: [
      { note: 'D4', beat: 0, duration: 2.0, velocity: 0.9 },
      { note: 'A4', beat: 0, duration: 2.0, velocity: 0.88 },
      { note: 'Bb4', beat: 4, duration: 2.0, velocity: 0.88 },
      { note: 'G4', beat: 8, duration: 2.0, velocity: 0.88 },
      { note: 'A4', beat: 12, duration: 2.5, velocity: 0.92 },
      { note: 'C#5', beat: 14.5, duration: 1.5, velocity: 0.9 },

      { note: 'D5', beat: 16, duration: 2.5, velocity: 0.94 },
      { note: 'F5', beat: 18.5, duration: 1.5, velocity: 0.9 },
      { note: 'D5', beat: 20, duration: 2.0, velocity: 0.9 },
      { note: 'Bb4', beat: 22, duration: 2.0, velocity: 0.88 },
      { note: 'G4', beat: 24, duration: 2.0, velocity: 0.88 },
      { note: 'A4', beat: 28, duration: 3.5, velocity: 0.94 },
    ],
  });
  // High Wavetable Bell Gothic Counter-Hook
  await api('/api/notes', 'POST', {
    patternId: patDrop.id,
    channelId: chBell.id,
    mode: 'replace',
    notes: [
      { note: 'D6', beat: 0, duration: 1, velocity: 0.72 },
      { note: 'A5', beat: 1.5, duration: 1, velocity: 0.65 },
      { note: 'F5', beat: 3, duration: 1, velocity: 0.62 },
      { note: 'Bb5', beat: 4, duration: 1, velocity: 0.72 },
      { note: 'F5', beat: 5.5, duration: 1, velocity: 0.65 },
      { note: 'G5', beat: 8, duration: 1, velocity: 0.72 },
      { note: 'D6', beat: 9.5, duration: 1, velocity: 0.68 },
      { note: 'C#6', beat: 12, duration: 1.5, velocity: 0.76 },
      { note: 'A5', beat: 14, duration: 1.5, velocity: 0.7 },

      { note: 'D6', beat: 16, duration: 1, velocity: 0.74 },
      { note: 'F6', beat: 17.5, duration: 1, velocity: 0.7 },
      { note: 'D6', beat: 20, duration: 1, velocity: 0.74 },
      { note: 'Bb5', beat: 22, duration: 1, velocity: 0.68 },
      { note: 'G5', beat: 24, duration: 1, velocity: 0.72 },
      { note: 'A5', beat: 28, duration: 2, velocity: 0.76 },
    ],
  });
  await api('/api/drums', 'POST', {
    patternId: patDrop.id,
    channelId: chDrums.id,
    replace: true,
    stepsPerBeat: 4,
    repeatBars: 8,
    humanizeVelocity: 0.08,
    lanes: {
      kick: 'X..o ..x. ..x. ..o.',
      snare: '.... .... X... ...o',
      clap: '.... .... X... ....',
      closedHat: 'xxxx x.xx xxxx x.xx',
      openHat: '.... ..x. .... ..x.',
      crash: 'X... .... .... ....',
    },
  });

  // --- PATTERN 5: Ember Fade Outro (16 beats) ---
  await api('/api/notes', 'POST', { patternId: patOutro.id, channelId: chHarp.id, mode: 'replace', notes: harp4 });
  await api('/api/chords', 'POST', {
    patternId: patOutro.id,
    channelId: chPiano.id,
    voicing: 'strum',
    replace: true,
    chords: [
      { chord: 'Dm', beat: 0, duration: 8, velocity: 0.56 },
      { chord: 'Dm', beat: 8, duration: 8, velocity: 0.45 },
    ],
  });

  // 4. Arrange 32-Bar Song on Playlist (0 WAV AudioClips — 100% Generative/Neural!)
  await api('/api/playlist', 'POST', {
    replace: true,
    clips: [
      { patternId: patIntro.id, trackIndex: 0, startBeat: 0, durationBeats: 16 },
      { patternId: patVerse.id, trackIndex: 1, startBeat: 16, durationBeats: 32 },
      { patternId: patBuild.id, trackIndex: 2, startBeat: 48, durationBeats: 16 },
      { patternId: patDrop.id, trackIndex: 3, startBeat: 64, durationBeats: 32 },
      { patternId: patOutro.id, trackIndex: 0, startBeat: 96, durationBeats: 16 },
    ],
  });

  await api('/api/markers', 'POST', {
    replace: true,
    markers: [
      { beat: 0, name: 'Dark Citadel (Intro)', color: '#38bdf8' },
      { beat: 16, name: 'Shadow Walk (Verse)', color: '#2ee6a6' },
      { beat: 48, name: 'Summoning (Build)', color: '#c084fc' },
      { beat: 64, name: 'Throne of Ash (Drop)', color: '#ff4d4f' },
      { beat: 96, name: 'Ember Fade (Outro)', color: '#f472b6' },
    ],
  });

  // Automation Sweeps (Choir Build Filter Swell + Master Outro Fade)
  await api('/api/automation', 'POST', {
    name: 'Choir Build Filter Swell',
    targetType: 'mixer_filter',
    targetId: '3',
    trackIndex: 5,
    startBeat: 48,
    durationBeats: 16,
    color: '#c084fc',
    points: [{ beat: 0, value: 0.25 }, { beat: 12, value: 0.85 }, { beat: 16, value: 1.0 }],
  });
  await api('/api/automation', 'POST', {
    name: 'Master Outro Fade',
    targetType: 'mixer_volume',
    targetId: '0',
    trackIndex: 5,
    startBeat: 96,
    durationBeats: 16,
    color: '#f472b6',
    points: [{ beat: 0, value: 0.72 }, { beat: 11, value: 0.65 }, { beat: 16, value: 0.1 }],
  });

  // 5. Pro Trap + Orchestral Mix Console Setup
  await api('/api/mixer/1', 'PATCH', { name: 'Neural Harp', volume: 0.6, pan: -0.22, effects: { eqEnabled: true, eqLowGain: -3.5, eqHighGain: 2.0, reverbEnabled: true, reverbDecay: 2.8, reverbMix: 0.36, delayEnabled: true, delayBeats: 0.75, delayFeedback: 0.25, delayMix: 0.16 } });
  await api('/api/mixer/2', 'PATCH', { name: 'Haunted Piano', volume: 0.56, pan: 0.14, effects: { eqEnabled: true, eqLowGain: -3.0, eqHighGain: 1.5, reverbEnabled: true, reverbDecay: 2.6, reverbMix: 0.32 } });
  await api('/api/mixer/3', 'PATCH', { name: 'Neural Choir', volume: 0.52, effects: { eqEnabled: true, eqLowGain: -4.5, eqHighGain: 2.0, stereoWidth: 0.5, sidechainEnabled: true, sidechainDepth: 0.45, sidechainRateBeats: 1, reverbEnabled: true, reverbDecay: 3.4, reverbMix: 0.44 } });
  await api('/api/mixer/4', 'PATCH', { name: 'Solo Violin', volume: 0.62, pan: 0.2, effects: { eqEnabled: true, eqLowGain: -3.0, eqMidGain: 1.5, reverbEnabled: true, reverbDecay: 2.6, reverbMix: 0.34 } });
  await api('/api/mixer/5', 'PATCH', { name: 'War Horns', volume: 0.62, pan: -0.16, effects: { eqEnabled: true, eqLowGain: -2.0, eqMidGain: 1.5, compEnabled: true, compThreshold: -18, compRatio: 3, reverbEnabled: true, reverbDecay: 2.8, reverbMix: 0.32 } });
  await api('/api/mixer/6', 'PATCH', { name: 'Slide 808', volume: 0.72, effects: { eqEnabled: true, eqLowGain: 2.5, eqHighGain: -3.0, driveEnabled: true, driveAmount: 0.28, monoBassEnabled: true, compEnabled: true, compThreshold: -16, compRatio: 4 } });
  await api('/api/mixer/7', 'PATCH', { name: 'Crystal Bell', volume: 0.48, pan: 0.26, effects: { eqEnabled: true, eqLowGain: -4.0, delayEnabled: true, delayBeats: 0.375, delayFeedback: 0.32, delayMix: 0.24, reverbEnabled: true, reverbDecay: 2.4, reverbMix: 0.3 } });
  await api('/api/mixer/8', 'PATCH', { name: 'Trap Drums', volume: 0.66, effects: { eqEnabled: true, eqLowGain: 1.5, eqHighGain: 2.0, ottEnabled: true, ottDepth: 0.35, compEnabled: true, compThreshold: -14, compRatio: 4 } });
  await api('/api/mixer/0', 'PATCH', { name: 'Master', volume: 0.76, effects: { eqEnabled: true, eqLowGain: 0.5, eqHighGain: 1.0, compEnabled: true, compThreshold: -14, compRatio: 2.5 } });

  await api('/api/transport', 'POST', { mode: 'song', currentBeat: 0, loopEnabled: false });

  const saved = await api('/api/projects/save', 'POST', { name: 'Citadel_of_Shadows_Neural_Fantasy_Trap' });
  const mix = await api('/api/analyze-mix', 'GET');
  console.log('Saved zero-soundpack Neural Fantasy Trap project:', saved);
  console.log('AI Mix Analysis:', JSON.stringify(mix, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
