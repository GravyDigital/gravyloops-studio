/**
 * Composes "Aethelgard: Dawn of the Crystal Citadel" — an epic 36-bar
 * fantasy game soundtrack in D Dorian (112 BPM) directly into the live
 * GravyLoops Studio server via its REST/MCP API, saves it as a bundled
 * project, and runs AI Mix Self-Listening Diagnostics (analyze_mix).
 */

const BASE_URL = process.env.GRAVYLOOPS_URL || 'http://127.0.0.1:4321';

async function api<T = unknown>(endpoint: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Gravy-Source': 'Antigravity Composer (MCP)',
    },
    body: body !== undefined && method !== 'GET' ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${endpoint} failed: ${JSON.stringify(data)}`);
  return data as T;
}

type NoteInput = { note: string; beat: number; duration: number; velocity: number };

function harpArp(rootMidiNotes: string[], startBeat: number, bars = 1): NoteInput[] {
  const out: NoteInput[] = [];
  const totalSteps = bars * 8; // 8th-note flowing harp arpeggio
  for (let i = 0; i < totalSteps; i++) {
    const idx = i % rootMidiNotes.length;
    const accent = i % 4 === 0 ? 0.78 : i % 2 === 0 ? 0.64 : 0.52;
    out.push({
      note: rootMidiNotes[idx],
      beat: startBeat + i * 0.5,
      duration: 1.25,
      velocity: accent,
    });
  }
  return out;
}

async function main() {
  console.log('Composing Fantasy Game Soundtrack into', BASE_URL);

  // 1. Fresh project in D Dorian @ 112 BPM
  await api('/api/project/new', 'POST', {
    name: 'Aethelgard (Fantasy OST)',
    bpm: 112,
    key: 'D',
    scale: 'dorian',
  });

  // 2. Add 8 Studio CC0 & Orchestral Channels
  const chHarp = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Concert Harp (CC0)',
    type: 'soundfont',
    soundfontFile: 'ConcertHarp-small-20200702.sf2',
    gmProgram: 46,
    mixerTrackId: 1,
    volume: 0.76,
    pan: -0.26,
    color: '#38bdf8',
  });

  const chPiano = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Grand Piano (CC0)',
    type: 'soundfont',
    soundfontFile: 'YDP-GrandPiano-20160804.sf2',
    gmProgram: 0,
    mixerTrackId: 2,
    volume: 0.74,
    pan: 0.14,
    color: '#ffa23a',
  });

  const chStrings = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Orchestral Strings',
    type: 'soundfont',
    soundfontFile: 'MuseScore_General.sf3',
    gmProgram: 48,
    mixerTrackId: 3,
    volume: 0.68,
    pan: 0.0,
    color: '#c084fc',
  });

  const chHorns = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Heroic French Horns',
    type: 'soundfont',
    soundfontFile: 'MuseScore_General.sf3',
    gmProgram: 60,
    mixerTrackId: 4,
    volume: 0.78,
    pan: -0.16,
    color: '#fbbf24',
  });

  const chClarinet = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Woodland Clarinet (CC0)',
    type: 'soundfont',
    soundfontFile: 'Clarinet-20190818.sf2',
    gmProgram: 71,
    mixerTrackId: 5,
    volume: 0.68,
    pan: 0.24,
    color: '#2ee6a6',
  });

  const chChoir = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Citadel Choir Aahs',
    type: 'soundfont',
    soundfontFile: 'MuseScore_General.sf3',
    gmProgram: 52,
    mixerTrackId: 6,
    volume: 0.56,
    pan: 0.0,
    color: '#f472b6',
  });

  const chBass = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Contrabass & Cellos',
    type: 'soundfont',
    soundfontFile: 'MuseScore_General.sf3',
    gmProgram: 43,
    mixerTrackId: 7,
    volume: 0.74,
    pan: 0.0,
    color: '#818cf8',
  });

  const chDrums = await api<{ id: string }>('/api/channels', 'POST', {
    name: 'Citadel War Drums',
    type: 'drums',
    presetName: 'acoustic',
    mixerTrackId: 8,
    volume: 0.76,
    pan: 0.0,
    color: '#ff6b4a',
  });

  // 3. Create 5 Musical Patterns (4–8 bars each)
  const patDawn = await api<{ id: string }>('/api/patterns', 'POST', {
    name: '01 Misty Dawn (Intro)',
    lengthBeats: 16,
    color: '#38bdf8',
  });

  const patGlade = await api<{ id: string }>('/api/patterns', 'POST', {
    name: '02 Woodland Glade (Theme A)',
    lengthBeats: 32,
    color: '#2ee6a6',
  });

  const patBridge = await api<{ id: string }>('/api/patterns', 'POST', {
    name: '03 Rising Citadel (Build)',
    lengthBeats: 16,
    color: '#c084fc',
  });

  const patHeroic = await api<{ id: string }>('/api/patterns', 'POST', {
    name: '04 Heroic Fanfare (Main)',
    lengthBeats: 32,
    color: '#ffa23a',
  });

  const patClimax = await api<{ id: string }>('/api/patterns', 'POST', {
    name: '05 Dragon Summit (Climax)',
    lengthBeats: 32,
    color: '#ff6b4a',
  });

  const patOutro = await api<{ id: string }>('/api/patterns', 'POST', {
    name: '06 Starlight Sanctuary',
    lengthBeats: 16,
    color: '#f472b6',
  });

  // Shared 4-bar D Dorian harmonic arpeggios (Dm9 -> Cmaj7 -> G -> Asus4)
  const harp4Bars: NoteInput[] = [
    ...harpArp(['D4', 'A4', 'E5', 'F5', 'A5', 'F5', 'E5', 'A4'], 0, 1),
    ...harpArp(['C4', 'G4', 'D5', 'E5', 'G5', 'E5', 'D5', 'G4'], 4, 1),
    ...harpArp(['B3', 'G4', 'D5', 'G5', 'B5', 'G5', 'D5', 'G4'], 8, 1),
    ...harpArp(['A3', 'E4', 'A4', 'D5', 'E5', 'D5', 'A4', 'E4'], 12, 1),
  ];

  // --- PATTERN 1: Misty Dawn (16 beats) ---
  await api('/api/notes', 'POST', {
    patternId: patDawn.id,
    channelId: chHarp.id,
    mode: 'replace',
    notes: harp4Bars,
  });
  await api('/api/notes', 'POST', {
    patternId: patDawn.id,
    channelId: chPiano.id,
    mode: 'replace',
    notes: [
      { note: 'D3', beat: 0, duration: 4, velocity: 0.52 },
      { note: 'A4', beat: 1, duration: 2.5, velocity: 0.58 },
      { note: 'C3', beat: 4, duration: 4, velocity: 0.5 },
      { note: 'G4', beat: 5, duration: 2.5, velocity: 0.56 },
      { note: 'G2', beat: 8, duration: 4, velocity: 0.52 },
      { note: 'B4', beat: 9, duration: 2, velocity: 0.6 },
      { note: 'A2', beat: 12, duration: 4, velocity: 0.54 },
      { note: 'E5', beat: 13, duration: 2.5, velocity: 0.62 },
    ],
  });

  // --- PATTERN 2: Woodland Glade (32 beats — Theme A) ---
  const harp8Bars = [
    ...harp4Bars,
    ...harpArp(['D4', 'A4', 'F5', 'A5', 'D6', 'A5', 'F5', 'A4'], 16, 1),
    ...harpArp(['F4', 'C5', 'G5', 'A5', 'C6', 'A5', 'G5', 'C5'], 20, 1),
    ...harpArp(['G4', 'D5', 'G5', 'B5', 'D6', 'B5', 'G5', 'D5'], 24, 1),
    ...harpArp(['A3', 'E4', 'A4', 'C5', 'E5', 'C5', 'A4', 'E4'], 28, 1),
  ];
  await api('/api/notes', 'POST', {
    patternId: patGlade.id,
    channelId: chHarp.id,
    mode: 'replace',
    notes: harp8Bars,
  });

  await api('/api/chords', 'POST', {
    patternId: patGlade.id,
    channelId: chStrings.id,
    voicing: 'open',
    replace: true,
    chords: [
      { chord: 'Dm9', beat: 0, duration: 4, velocity: 0.56 },
      { chord: 'Cmaj7', beat: 4, duration: 4, velocity: 0.54 },
      { chord: 'G', beat: 8, duration: 4, velocity: 0.58 },
      { chord: 'Asus4', beat: 12, duration: 4, velocity: 0.56 },
      { chord: 'Dm7', beat: 16, duration: 4, velocity: 0.62 },
      { chord: 'Fmaj7', beat: 20, duration: 4, velocity: 0.62 },
      { chord: 'G', beat: 24, duration: 4, velocity: 0.66 },
      { chord: 'Am7', beat: 28, duration: 4, velocity: 0.6 },
    ],
  });

  // Lyrical Woodland Clarinet melody (D Dorian!)
  await api('/api/notes', 'POST', {
    patternId: patGlade.id,
    channelId: chClarinet.id,
    mode: 'replace',
    notes: [
      { note: 'A4', beat: 0, duration: 1.5, velocity: 0.72 },
      { note: 'D5', beat: 1.5, duration: 1.5, velocity: 0.78 },
      { note: 'E5', beat: 3, duration: 1, velocity: 0.74 },
      { note: 'F5', beat: 4, duration: 2, velocity: 0.8 },
      { note: 'E5', beat: 6, duration: 1, velocity: 0.72 },
      { note: 'C5', beat: 7, duration: 1, velocity: 0.68 },
      { note: 'D5', beat: 8, duration: 2.5, velocity: 0.78 },
      { note: 'B4', beat: 10.5, duration: 1.5, velocity: 0.7 },
      { note: 'A4', beat: 12, duration: 3.5, velocity: 0.74 },

      { note: 'D5', beat: 16, duration: 1.5, velocity: 0.78 },
      { note: 'F5', beat: 17.5, duration: 1.5, velocity: 0.82 },
      { note: 'G5', beat: 19, duration: 1, velocity: 0.84 },
      { note: 'A5', beat: 20, duration: 2.5, velocity: 0.86 },
      { note: 'G5', beat: 22.5, duration: 1.5, velocity: 0.76 },
      { note: 'F5', beat: 24, duration: 1.5, velocity: 0.78 },
      { note: 'E5', beat: 25.5, duration: 1.5, velocity: 0.76 },
      { note: 'D5', beat: 27, duration: 1, velocity: 0.72 },
      { note: 'E5', beat: 28, duration: 3.5, velocity: 0.78 },
    ],
  });

  // Grounding Contrabass
  await api('/api/notes', 'POST', {
    patternId: patGlade.id,
    channelId: chBass.id,
    mode: 'replace',
    notes: [
      { note: 'D2', beat: 0, duration: 3.9, velocity: 0.68 },
      { note: 'C2', beat: 4, duration: 3.9, velocity: 0.66 },
      { note: 'B1', beat: 8, duration: 3.9, velocity: 0.68 },
      { note: 'A1', beat: 12, duration: 3.9, velocity: 0.66 },
      { note: 'D2', beat: 16, duration: 3.9, velocity: 0.72 },
      { note: 'F2', beat: 20, duration: 3.9, velocity: 0.72 },
      { note: 'G2', beat: 24, duration: 3.9, velocity: 0.74 },
      { note: 'A2', beat: 28, duration: 3.9, velocity: 0.72 },
    ],
  });

  // --- PATTERN 3: Rising Citadel (16 beats — Build into Heroic Theme) ---
  await api('/api/notes', 'POST', {
    patternId: patBridge.id,
    channelId: chHarp.id,
    mode: 'replace',
    notes: harp4Bars,
  });
  await api('/api/chords', 'POST', {
    patternId: patBridge.id,
    channelId: chStrings.id,
    voicing: 'spread',
    replace: true,
    chords: [
      { chord: 'Bb', beat: 0, duration: 4, velocity: 0.68 },
      { chord: 'C', beat: 4, duration: 4, velocity: 0.74 },
      { chord: 'Dm', beat: 8, duration: 4, velocity: 0.8 },
      { chord: 'A', beat: 12, duration: 4, velocity: 0.86 },
    ],
  });
  await api('/api/chords', 'POST', {
    patternId: patBridge.id,
    channelId: chChoir.id,
    voicing: 'open',
    replace: true,
    chords: [
      { chord: 'Bb', beat: 0, duration: 4, velocity: 0.56 },
      { chord: 'C', beat: 4, duration: 4, velocity: 0.64 },
      { chord: 'Dm', beat: 8, duration: 4, velocity: 0.72 },
      { chord: 'A', beat: 12, duration: 4, velocity: 0.78 },
    ],
  });
  await api('/api/drums', 'POST', {
    patternId: patBridge.id,
    channelId: chDrums.id,
    replace: true,
    stepsPerBeat: 4,
    repeatBars: 4,
    humanizeVelocity: 0.08,
    lanes: {
      lowTom: 'x..o x..o x.o. X.x.',
      shaker: 'o.x. o.x. o.x. o.X.',
      kick: 'x... .... x... ..o.',
    },
  });

  // --- PATTERN 4: Heroic Fanfare (32 beats — Full Adventure Theme) ---
  await api('/api/notes', 'POST', {
    patternId: patHeroic.id,
    channelId: chHarp.id,
    mode: 'replace',
    notes: harp8Bars,
  });
  await api('/api/chords', 'POST', {
    patternId: patHeroic.id,
    channelId: chStrings.id,
    voicing: 'spread',
    replace: true,
    chords: [
      { chord: 'Dm9', beat: 0, duration: 4, velocity: 0.74 },
      { chord: 'Fmaj7', beat: 4, duration: 4, velocity: 0.76 },
      { chord: 'C', beat: 8, duration: 4, velocity: 0.76 },
      { chord: 'G', beat: 12, duration: 4, velocity: 0.8 },
      { chord: 'Dm7', beat: 16, duration: 4, velocity: 0.78 },
      { chord: 'Bb', beat: 20, duration: 4, velocity: 0.8 },
      { chord: 'C', beat: 24, duration: 4, velocity: 0.82 },
      { chord: 'Asus4', beat: 28, duration: 4, velocity: 0.84 },
    ],
  });
  await api('/api/chords', 'POST', {
    patternId: patHeroic.id,
    channelId: chPiano.id,
    voicing: 'strum',
    replace: true,
    chords: [
      { chord: 'Dm', beat: 0, duration: 2, velocity: 0.76 },
      { chord: 'Dm', beat: 2, duration: 2, velocity: 0.68 },
      { chord: 'F', beat: 4, duration: 2, velocity: 0.76 },
      { chord: 'F', beat: 6, duration: 2, velocity: 0.68 },
      { chord: 'C', beat: 8, duration: 2, velocity: 0.76 },
      { chord: 'C', beat: 10, duration: 2, velocity: 0.68 },
      { chord: 'G', beat: 12, duration: 4, velocity: 0.8 },
      { chord: 'Dm', beat: 16, duration: 2, velocity: 0.78 },
      { chord: 'Dm', beat: 18, duration: 2, velocity: 0.7 },
      { chord: 'Bb', beat: 20, duration: 4, velocity: 0.78 },
      { chord: 'C', beat: 24, duration: 4, velocity: 0.8 },
      { chord: 'A', beat: 28, duration: 4, velocity: 0.82 },
    ],
  });

  // Bold Noble French Horn Fanfare
  await api('/api/notes', 'POST', {
    patternId: patHeroic.id,
    channelId: chHorns.id,
    mode: 'replace',
    notes: [
      { note: 'D4', beat: 0, duration: 1.5, velocity: 0.86 },
      { note: 'A4', beat: 1.5, duration: 2, velocity: 0.92 },
      { note: 'G4', beat: 3.5, duration: 0.5, velocity: 0.8 },
      { note: 'F4', beat: 4, duration: 1.5, velocity: 0.88 },
      { note: 'G4', beat: 5.5, duration: 1.5, velocity: 0.88 },
      { note: 'A4', beat: 7, duration: 1, velocity: 0.85 },
      { note: 'G4', beat: 8, duration: 2.5, velocity: 0.9 },
      { note: 'E4', beat: 10.5, duration: 1.5, velocity: 0.82 },
      { note: 'D4', beat: 12, duration: 3.5, velocity: 0.88 },

      { note: 'A4', beat: 16, duration: 1.5, velocity: 0.9 },
      { note: 'C5', beat: 17.5, duration: 1.5, velocity: 0.92 },
      { note: 'D5', beat: 19, duration: 1, velocity: 0.95 },
      { note: 'D5', beat: 20, duration: 2, velocity: 0.94 },
      { note: 'C5', beat: 22, duration: 1, velocity: 0.86 },
      { note: 'Bb4', beat: 23, duration: 1, velocity: 0.84 },
      { note: 'C5', beat: 24, duration: 2.5, velocity: 0.92 },
      { note: 'A4', beat: 26.5, duration: 1.5, velocity: 0.86 },
      { note: 'A4', beat: 28, duration: 3.5, velocity: 0.9 },
    ],
  });

  await api('/api/notes', 'POST', {
    patternId: patHeroic.id,
    channelId: chBass.id,
    mode: 'replace',
    notes: [
      { note: 'D2', beat: 0, duration: 3.8, velocity: 0.82 },
      { note: 'F2', beat: 4, duration: 3.8, velocity: 0.82 },
      { note: 'C2', beat: 8, duration: 3.8, velocity: 0.82 },
      { note: 'G2', beat: 12, duration: 3.8, velocity: 0.84 },
      { note: 'D2', beat: 16, duration: 3.8, velocity: 0.84 },
      { note: 'Bb1', beat: 20, duration: 3.8, velocity: 0.84 },
      { note: 'C2', beat: 24, duration: 3.8, velocity: 0.86 },
      { note: 'A1', beat: 28, duration: 3.8, velocity: 0.88 },
    ],
  });

  await api('/api/drums', 'POST', {
    patternId: patHeroic.id,
    channelId: chDrums.id,
    replace: true,
    stepsPerBeat: 4,
    repeatBars: 8,
    humanizeVelocity: 0.08,
    lanes: {
      kick: 'X..o ..x. X... ..o.',
      lowTom: 'x.o. x..o x.o. X.x.',
      midTom: '.... o... ..x. ..o.',
      snare: '.... X... .... X..o',
      shaker: 'x.o. x.o. x.o. x.o.',
      crash: 'X... .... .... ....',
    },
  });

  // --- PATTERN 5: Dragon Summit Climax (32 beats — Full Orchestra + Choir + High Counter-Melody) ---
  await api('/api/notes', 'POST', {
    patternId: patClimax.id,
    channelId: chHarp.id,
    mode: 'replace',
    notes: harp8Bars,
  });
  await api('/api/chords', 'POST', {
    patternId: patClimax.id,
    channelId: chStrings.id,
    voicing: 'spread',
    replace: true,
    chords: [
      { chord: 'Dm9', beat: 0, duration: 4, velocity: 0.84 },
      { chord: 'Bb', beat: 4, duration: 4, velocity: 0.86 },
      { chord: 'Fmaj7', beat: 8, duration: 4, velocity: 0.88 },
      { chord: 'C', beat: 12, duration: 4, velocity: 0.88 },
      { chord: 'Gm7', beat: 16, duration: 4, velocity: 0.86 },
      { chord: 'Dm7', beat: 20, duration: 4, velocity: 0.88 },
      { chord: 'C', beat: 24, duration: 4, velocity: 0.9 },
      { chord: 'Dm9', beat: 28, duration: 4, velocity: 0.92 },
    ],
  });
  await api('/api/chords', 'POST', {
    patternId: patClimax.id,
    channelId: chChoir.id,
    voicing: 'spread',
    replace: true,
    chords: [
      { chord: 'Dm', beat: 0, duration: 4, velocity: 0.78 },
      { chord: 'Bb', beat: 4, duration: 4, velocity: 0.8 },
      { chord: 'F', beat: 8, duration: 4, velocity: 0.84 },
      { chord: 'C', beat: 12, duration: 4, velocity: 0.82 },
      { chord: 'Gm', beat: 16, duration: 4, velocity: 0.8 },
      { chord: 'Dm', beat: 20, duration: 4, velocity: 0.84 },
      { chord: 'C', beat: 24, duration: 4, velocity: 0.86 },
      { chord: 'Dm', beat: 28, duration: 4, velocity: 0.88 },
    ],
  });
  // Soaring Horns + Clarinet counter-theme
  await api('/api/notes', 'POST', {
    patternId: patClimax.id,
    channelId: chHorns.id,
    mode: 'replace',
    notes: [
      { note: 'D5', beat: 0, duration: 2, velocity: 0.94 },
      { note: 'A4', beat: 2, duration: 2, velocity: 0.9 },
      { note: 'Bb4', beat: 4, duration: 1.5, velocity: 0.92 },
      { note: 'C5', beat: 5.5, duration: 1.5, velocity: 0.94 },
      { note: 'D5', beat: 7, duration: 1, velocity: 0.96 },
      { note: 'F5', beat: 8, duration: 2.5, velocity: 0.96 },
      { note: 'E5', beat: 10.5, duration: 1.5, velocity: 0.92 },
      { note: 'C5', beat: 12, duration: 3.5, velocity: 0.92 },
      { note: 'D5', beat: 16, duration: 2, velocity: 0.94 },
      { note: 'Bb4', beat: 18, duration: 2, velocity: 0.9 },
      { note: 'A4', beat: 20, duration: 2, velocity: 0.92 },
      { note: 'F4', beat: 22, duration: 2, velocity: 0.88 },
      { note: 'G4', beat: 24, duration: 2, velocity: 0.92 },
      { note: 'A4', beat: 26, duration: 2, velocity: 0.94 },
      { note: 'D5', beat: 28, duration: 4, velocity: 0.96 },
    ],
  });
  await api('/api/notes', 'POST', {
    patternId: patClimax.id,
    channelId: chBass.id,
    mode: 'replace',
    notes: [
      { note: 'D2', beat: 0, duration: 3.8, velocity: 0.88 },
      { note: 'Bb1', beat: 4, duration: 3.8, velocity: 0.88 },
      { note: 'F2', beat: 8, duration: 3.8, velocity: 0.9 },
      { note: 'C2', beat: 12, duration: 3.8, velocity: 0.88 },
      { note: 'G2', beat: 16, duration: 3.8, velocity: 0.88 },
      { note: 'D2', beat: 20, duration: 3.8, velocity: 0.9 },
      { note: 'C2', beat: 24, duration: 3.8, velocity: 0.9 },
      { note: 'D2', beat: 28, duration: 3.8, velocity: 0.92 },
    ],
  });
  await api('/api/drums', 'POST', {
    patternId: patClimax.id,
    channelId: chDrums.id,
    replace: true,
    stepsPerBeat: 4,
    repeatBars: 8,
    humanizeVelocity: 0.08,
    lanes: {
      kick: 'X..o x.x. X..o x.x.',
      lowTom: 'x.x. x.o. X.x. X.x.',
      midTom: '..o. ..x. ..o. x.x.',
      snare: '.... X..o .... X.o.',
      crash: 'X... .... X... ....',
      ride: 'x.x. x.x. x.x. x.x.',
    },
  });

  // --- PATTERN 6: Starlight Sanctuary (16 beats — Peaceful Outro) ---
  await api('/api/notes', 'POST', {
    patternId: patOutro.id,
    channelId: chHarp.id,
    mode: 'replace',
    notes: [
      ...harpArp(['D4', 'A4', 'E5', 'F5', 'A5', 'F5', 'E5', 'A4'], 0, 1),
      ...harpArp(['C4', 'G4', 'D5', 'E5', 'G5', 'E5', 'D5', 'G4'], 4, 1),
      ...harpArp(['D4', 'A4', 'F5', 'A5', 'D6', 'A5', 'F5', 'A4'], 8, 1),
      { note: 'D4', beat: 12, duration: 4, velocity: 0.62 },
      { note: 'A4', beat: 12.15, duration: 3.85, velocity: 0.58 },
      { note: 'F5', beat: 12.3, duration: 3.7, velocity: 0.55 },
      { note: 'D6', beat: 12.45, duration: 3.55, velocity: 0.52 },
    ],
  });
  await api('/api/chords', 'POST', {
    patternId: patOutro.id,
    channelId: chPiano.id,
    voicing: 'strum',
    replace: true,
    chords: [
      { chord: 'Dm9', beat: 0, duration: 4, velocity: 0.56 },
      { chord: 'Cmaj7', beat: 4, duration: 4, velocity: 0.52 },
      { chord: 'Dm9', beat: 8, duration: 8, velocity: 0.5 },
    ],
  });

  // 4. Arrange the Full 36-Bar Song on the Playlist!
  await api('/api/playlist', 'POST', {
    replace: true,
    clips: [
      { patternId: patDawn.id, trackIndex: 0, startBeat: 0, durationBeats: 16 },
      { patternId: patGlade.id, trackIndex: 1, startBeat: 16, durationBeats: 32 },
      { patternId: patBridge.id, trackIndex: 2, startBeat: 48, durationBeats: 16 },
      { patternId: patHeroic.id, trackIndex: 3, startBeat: 64, durationBeats: 32 },
      { patternId: patClimax.id, trackIndex: 4, startBeat: 96, durationBeats: 32 },
      { patternId: patOutro.id, trackIndex: 0, startBeat: 128, durationBeats: 16 },
    ],
  });

  // 5. Add Song Section Markers
  await api('/api/markers', 'POST', {
    replace: true,
    markers: [
      { beat: 0, name: 'Misty Dawn (Intro)', color: '#38bdf8' },
      { beat: 16, name: 'Woodland Glade', color: '#2ee6a6' },
      { beat: 48, name: 'Rising Citadel', color: '#c084fc' },
      { beat: 64, name: 'Heroic Fanfare', color: '#ffa23a' },
      { beat: 96, name: "Dragon's Summit (Climax)", color: '#ff6b4a' },
      { beat: 128, name: 'Starlight Sanctuary (Outro)', color: '#f472b6' },
    ],
  });

  // 6. Add CC0 Cinematic WAV Audio Clips (Reverse Swells, Cinematic Booms, Starlight Chime)
  await api('/api/audio-clips', 'POST', {
    name: 'Bridge Reverse Swell',
    sampleFile: 'crash_reverse_swell.wav',
    trackIndex: 6,
    startBeat: 56,
    durationBeats: 8,
    gain: 0.62,
    mixerTrackId: 9,
    color: '#c084fc',
  });
  await api('/api/audio-clips', 'POST', {
    name: 'Citadel Gates Boom',
    sampleFile: 'cinematic_boom.wav',
    trackIndex: 7,
    startBeat: 64,
    durationBeats: 8,
    gain: 0.72,
    mixerTrackId: 9,
    color: '#ff6b4a',
  });
  await api('/api/audio-clips', 'POST', {
    name: 'Summit Reverse Swell',
    sampleFile: 'crash_reverse_swell.wav',
    trackIndex: 6,
    startBeat: 88,
    durationBeats: 8,
    gain: 0.68,
    mixerTrackId: 9,
    color: '#c084fc',
  });
  await api('/api/audio-clips', 'POST', {
    name: 'Dragon Summit Boom',
    sampleFile: 'cinematic_boom.wav',
    trackIndex: 7,
    startBeat: 96,
    durationBeats: 8,
    gain: 0.78,
    mixerTrackId: 9,
    color: '#ff6b4a',
  });
  await api('/api/audio-clips', 'POST', {
    name: 'Starlight Chime',
    sampleFile: 'chime_sparkle_C5.wav',
    trackIndex: 6,
    startBeat: 128,
    durationBeats: 8,
    gain: 0.48,
    mixerTrackId: 9,
    color: '#2ee6a6',
  });

  // 7. Add Orchestral Automation Clips (Strings Swell & Outro Fade)
  await api('/api/automation', 'POST', {
    name: 'Strings Bridge Filter Swell',
    targetType: 'mixer_filter',
    targetId: '3',
    trackIndex: 5,
    startBeat: 48,
    durationBeats: 16,
    color: '#c084fc',
    points: [
      { beat: 0, value: 0.35 },
      { beat: 12, value: 0.82 },
      { beat: 16, value: 0.98 },
    ],
  });
  await api('/api/automation', 'POST', {
    name: 'Master Outro Fade',
    targetType: 'mixer_volume',
    targetId: '0',
    trackIndex: 5,
    startBeat: 128,
    durationBeats: 16,
    color: '#f472b6',
    points: [
      { beat: 0, value: 0.74 },
      { beat: 12, value: 0.68 },
      { beat: 16, value: 0.12 },
    ],
  });

  // 8. Studio Orchestral Mix & Mastering Console Setup
  await api('/api/mixer/1', 'PATCH', {
    name: 'Harp',
    volume: 0.74,
    pan: -0.22,
    effects: { eqEnabled: true, eqLowGain: -2.5, eqHighGain: 2.5, reverbEnabled: true, reverbDecay: 2.6, reverbMix: 0.36, delayEnabled: true, delayBeats: 0.75, delayFeedback: 0.22, delayMix: 0.14 },
  });
  await api('/api/mixer/2', 'PATCH', {
    name: 'Piano',
    volume: 0.72,
    pan: 0.12,
    effects: { eqEnabled: true, eqLowGain: -1.5, eqHighGain: 1.5, reverbEnabled: true, reverbDecay: 2.4, reverbMix: 0.3 },
  });
  await api('/api/mixer/3', 'PATCH', {
    name: 'Strings',
    volume: 0.68,
    effects: { eqEnabled: true, eqLowGain: -2.0, eqHighGain: 2.0, stereoWidth: 0.38, reverbEnabled: true, reverbDecay: 3.1, reverbMix: 0.42 },
  });
  await api('/api/mixer/4', 'PATCH', {
    name: 'Horns',
    volume: 0.76,
    pan: -0.14,
    effects: { eqEnabled: true, eqLowGain: -1.5, eqMidGain: 1.5, eqHighGain: 1.0, compEnabled: true, compThreshold: -18, compRatio: 3, reverbEnabled: true, reverbDecay: 2.8, reverbMix: 0.34 },
  });
  await api('/api/mixer/5', 'PATCH', {
    name: 'Clarinet',
    volume: 0.7,
    pan: 0.2,
    effects: { eqEnabled: true, eqLowGain: -3.0, eqMidGain: 1.0, reverbEnabled: true, reverbDecay: 2.5, reverbMix: 0.34 },
  });
  await api('/api/mixer/6', 'PATCH', {
    name: 'Choir',
    volume: 0.58,
    effects: { eqEnabled: true, eqLowGain: -4.0, eqHighGain: 2.5, stereoWidth: 0.5, reverbEnabled: true, reverbDecay: 3.6, reverbMix: 0.48 },
  });
  await api('/api/mixer/7', 'PATCH', {
    name: 'Contrabass',
    volume: 0.74,
    effects: { eqEnabled: true, eqLowGain: 2.0, eqMidGain: -1.5, compEnabled: true, compThreshold: -20, compRatio: 3.5, reverbEnabled: true, reverbDecay: 1.8, reverbMix: 0.16 },
  });
  await api('/api/mixer/8', 'PATCH', {
    name: 'War Drums',
    volume: 0.76,
    effects: { eqEnabled: true, eqLowGain: 2.5, eqHighGain: 1.5, compEnabled: true, compThreshold: -16, compRatio: 4, driveEnabled: true, driveAmount: 0.18, reverbEnabled: true, reverbDecay: 2.2, reverbMix: 0.28 },
  });
  await api('/api/mixer/9', 'PATCH', {
    name: 'Cinematic FX',
    volume: 0.72,
    effects: { reverbEnabled: true, reverbDecay: 3.0, reverbMix: 0.32 },
  });
  await api('/api/mixer/0', 'PATCH', {
    name: 'Master',
    volume: 0.86,
    effects: { eqEnabled: true, eqLowGain: 0.5, eqHighGain: 1.0, compEnabled: true, compThreshold: -14, compRatio: 2.5 },
  });

  // Switch transport to SONG mode ready to play from bar 1
  await api('/api/transport', 'POST', {
    mode: 'song',
    currentBeat: 0,
    loopEnabled: false,
  });

  // Save as a bundled studio showcase project!
  const saved = await api('/api/projects/save', 'POST', { name: 'Aethelgard_Fantasy_OST' });
  console.log('Saved project:', saved);

  // Run AI Mix Self-Listening Diagnostics
  const analysis = await api('/api/analyze-mix', 'GET');
  console.log('AI Mix Analysis:', JSON.stringify(analysis, null, 2));
}

main().catch((err) => {
  console.error('Failed to compose Fantasy OST:', err);
  process.exit(1);
});
