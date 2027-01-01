import type { MixerTrack, PlaylistTrack, Project } from './types.js';
import {
  CHANNEL_COLORS,
  createDefaultMixerEffects,
  DRUM_KIT_PRESETS,
  FM_PRESETS,
  SYNTH_PRESETS,
} from './presets.js';
import { buildChordNotes } from './theory.js';

export function createDefaultMixer(): MixerTrack[] {
  const tracks: MixerTrack[] = [
    {
      id: 0,
      name: 'Master',
      color: '#ff8c32',
      volume: 0.9,
      pan: 0,
      mute: false,
      solo: false,
      effects: {
        ...createDefaultMixerEffects(),
        compEnabled: true,
        compThreshold: -10,
        compRatio: 3,
      },
    },
  ];
  const defaultNames = [
    'Drums', 'Bass', 'Keys', 'Pad', 'Lead', 'Neural Piano', 'Strings', 'Guitar',
    'Brass', 'Perc', 'Vox / FX', 'Bus 12', 'Bus 13', 'Bus 14', 'Bus 15', 'Bus 16',
  ];
  for (let i = 1; i <= 16; i++) {
    tracks.push({
      id: i,
      name: defaultNames[i - 1],
      color: CHANNEL_COLORS[(i - 1) % CHANNEL_COLORS.length],
      volume: 0.85,
      pan: 0,
      mute: false,
      solo: false,
      effects: createDefaultMixerEffects(),
    });
  }
  return tracks;
}

export function createDefaultPlaylistTracks(): PlaylistTrack[] {
  return Array.from({ length: 12 }, (_, index) => ({
    index,
    name: index === 5 ? 'Automation' : `Track ${index + 1}`,
    mute: false,
    solo: false,
    color: CHANNEL_COLORS[index % CHANNEL_COLORS.length],
  }));
}

export function createDemoProject(): Project {
  const mixer = createDefaultMixer();
  mixer[3].effects.reverbEnabled = true;
  mixer[3].effects.reverbMix = 0.28;
  mixer[3].effects.reverbDecay = 2.0;

  mixer[4].effects.reverbEnabled = true;
  mixer[4].effects.reverbMix = 0.42;
  mixer[4].effects.reverbDecay = 3.2;
  mixer[4].effects.filterEnabled = true;
  mixer[4].effects.filterCutoff = 4200;
  mixer[4].effects.sidechainEnabled = true;
  mixer[4].effects.sidechainDepth = 0.45;
  mixer[4].effects.sidechainRateBeats = 1;

  mixer[5].effects.delayEnabled = true;
  mixer[5].effects.delayBeats = 0.75;
  mixer[5].effects.delayFeedback = 0.35;
  mixer[5].effects.delayMix = 0.25;
  mixer[5].effects.reverbEnabled = true;
  mixer[5].effects.reverbMix = 0.25;

  mixer[6].effects.reverbEnabled = true;
  mixer[6].effects.reverbMix = 0.3;
  mixer[6].effects.reverbDecay = 2.2;

  const chDrums = 'ch_drums';
  const chBass = 'ch_bass';
  const chKeys = 'ch_keys';
  const chPad = 'ch_pad';
  const chLead = 'ch_lead';
  const chPiano = 'ch_piano';

  const drumNotes = [
    ...[0, 4, 8, 12].flatMap((bar) => [
      { id: `d_k1_${bar}`, midi: 36, beat: bar + 0, duration: 0.5, velocity: 0.96 },
      { id: `d_k2_${bar}`, midi: 36, beat: bar + 1.75, duration: 0.5, velocity: 0.76 },
      { id: `d_k3_${bar}`, midi: 36, beat: bar + 2.5, duration: 0.5, velocity: 0.92 },
      { id: `d_s1_${bar}`, midi: 38, beat: bar + 1, duration: 0.5, velocity: 0.88 },
      { id: `d_c1_${bar}`, midi: 39, beat: bar + 1, duration: 0.5, velocity: 0.62 },
      { id: `d_s2_${bar}`, midi: 38, beat: bar + 3, duration: 0.5, velocity: 0.92 },
      { id: `d_c2_${bar}`, midi: 39, beat: bar + 3, duration: 0.5, velocity: 0.68 },
      { id: `d_oh_${bar}`, midi: 46, beat: bar + 3.5, duration: 0.5, velocity: 0.65 },
      ...[0, 0.5, 1, 1.5, 2, 2.5, 3].map((step, idx) => ({
        id: `d_hh_${bar}_${idx}`,
        midi: 42,
        beat: bar + step,
        duration: 0.25,
        velocity: idx % 2 === 0 ? 0.72 : 0.45,
      })),
    ]),
  ];

  const chordNotes = [
    ...buildChordNotes('Cm9', 0, 3.75, 4, 'strum', 0.74, 'k1'),
    ...buildChordNotes('Abmaj7', 4, 3.75, 3, 'strum', 0.72, 'k2'),
    ...buildChordNotes('Fm9', 8, 3.75, 3, 'strum', 0.74, 'k3'),
    ...buildChordNotes('G7sus4', 12, 2, 3, 'strum', 0.72, 'k4'),
    ...buildChordNotes('G7', 14, 1.75, 3, 'strum', 0.76, 'k5'),
  ];

  const pianoArpNotes = [
    ...buildChordNotes('Cm9', 0, 4, 4, 'arp_up', 0.68, 'pa1'),
    ...buildChordNotes('Abmaj7', 4, 4, 3, 'arp_up', 0.65, 'pa2'),
    ...buildChordNotes('Fm9', 8, 4, 3, 'arp_up', 0.68, 'pa3'),
    ...buildChordNotes('G7', 12, 4, 3, 'arp_up', 0.7, 'pa4'),
  ];

  const padNotes = [
    ...buildChordNotes('Cm7', 0, 4, 4, 'open', 0.52, 'p1'),
    ...buildChordNotes('Abmaj7', 4, 4, 4, 'open', 0.5, 'p2'),
    ...buildChordNotes('Fm7', 8, 4, 4, 'open', 0.52, 'p3'),
    ...buildChordNotes('G7', 12, 4, 4, 'open', 0.54, 'p4'),
  ];

  // Bassline featuring an iconic FL Studio pitch-slide note on bar 4!
  const bassNotes = [
    { id: 'b1', midi: 36, beat: 0, duration: 1.5, velocity: 0.9 },
    { id: 'b2', midi: 36, beat: 1.75, duration: 0.75, velocity: 0.78 },
    { id: 'b3', midi: 39, beat: 2.5, duration: 1.25, velocity: 0.84 },
    { id: 'b4', midi: 32, beat: 4, duration: 1.5, velocity: 0.9 },
    { id: 'b5', midi: 32, beat: 5.75, duration: 0.75, velocity: 0.76 },
    { id: 'b6', midi: 34, beat: 6.5, duration: 1.25, velocity: 0.82 },
    { id: 'b7', midi: 29, beat: 8, duration: 1.5, velocity: 0.9 },
    { id: 'b8', midi: 36, beat: 9.75, duration: 0.75, velocity: 0.78 },
    { id: 'b9', midi: 34, beat: 10.5, duration: 1.25, velocity: 0.82 },
    { id: 'b10', midi: 31, beat: 12, duration: 2.25, velocity: 0.9 },
    { id: 'b10_slide', midi: 43, beat: 13.5, duration: 0.65, velocity: 0.85, slide: true },
    { id: 'b11', midi: 31, beat: 14.5, duration: 1.25, velocity: 0.86 },
  ];

  const leadNotes = [
    { id: 'l1', midi: 79, beat: 0.5, duration: 1.0, velocity: 0.82 },
    { id: 'l2', midi: 75, beat: 1.5, duration: 0.5, velocity: 0.76 },
    { id: 'l3', midi: 74, beat: 2.0, duration: 1.5, velocity: 0.84 },
    { id: 'l4', midi: 72, beat: 4.5, duration: 1.0, velocity: 0.8 },
    { id: 'l5', midi: 75, beat: 5.5, duration: 0.5, velocity: 0.78 },
    { id: 'l6', midi: 79, beat: 6.0, duration: 1.75, velocity: 0.86 },
    { id: 'l7', midi: 77, beat: 8.5, duration: 1.0, velocity: 0.82 },
    { id: 'l8', midi: 75, beat: 9.5, duration: 0.5, velocity: 0.76 },
    { id: 'l9', midi: 72, beat: 10.0, duration: 1.5, velocity: 0.8 },
    { id: 'l10', midi: 74, beat: 12.5, duration: 1.5, velocity: 0.85 },
    { id: 'l11', midi: 71, beat: 14.5, duration: 1.25, velocity: 0.8 },
  ];

  return {
    id: 'proj_demo',
    name: 'Midnight Gravy (Demo)',
    bpm: 112,
    timeSignature: [4, 4],
    key: 'C',
    scale: 'minor',
    swing: 0.08,
    channels: [
      {
        id: chDrums,
        name: 'Studio 808 Kit',
        color: '#ff6b4a',
        type: 'drums',
        mixerTrackId: 1,
        volume: 0.9,
        pan: 0,
        mute: false,
        solo: false,
        drums: { ...DRUM_KIT_PRESETS.trap },
      },
      {
        id: chBass,
        name: 'Deep 808 Sub',
        color: '#ff9f2e',
        type: 'synth',
        mixerTrackId: 2,
        volume: 0.84,
        pan: 0,
        mute: false,
        solo: false,
        synth: { ...SYNTH_PRESETS['Deep 808 Sub'] },
      },
      {
        id: chKeys,
        name: 'Warm Rhodes EP',
        color: '#38bdf8',
        type: 'fm',
        mixerTrackId: 3,
        volume: 0.74,
        pan: -0.14,
        mute: false,
        solo: false,
        fm: { ...FM_PRESETS['Warm Rhodes'] },
      },
      {
        id: chPad,
        name: 'Lush Cinema Pad',
        color: '#c084fc',
        type: 'synth',
        mixerTrackId: 4,
        volume: 0.56,
        pan: 0.14,
        mute: false,
        solo: false,
        synth: { ...SYNTH_PRESETS['Lush Cinema Pad'] },
      },
      {
        id: chLead,
        name: 'Pluck Arp Lead',
        color: '#4ade80',
        type: 'synth',
        mixerTrackId: 5,
        volume: 0.66,
        pan: 0.08,
        mute: false,
        solo: false,
        synth: { ...SYNTH_PRESETS['Pluck Arp'] },
      },
      {
        id: chPiano,
        name: 'Yamaha Grand Piano (Neural)',
        color: '#f5d03b',
        type: 'modeler',
        mixerTrackId: 6,
        volume: 0.72,
        pan: -0.06,
        mute: false,
        solo: false,
        modeler: {
          modelId: 'grand_piano',
          presetName: 'Yamaha Grand Piano',
          morphModelId: '',
          morphAmount: 0,
          brightness: 0.64,
          bodyResonance: 0.75,
          attackTransient: 0.65,
          vibratoScale: 1.0,
          releaseScale: 1.0,
          detuneSpread: 1.0,
        },
      },
    ],
    patterns: [
      {
        id: 'pat_intro',
        name: 'Intro Chords',
        color: '#38bdf8',
        lengthBeats: 16,
        channelNotes: {
          [chKeys]: chordNotes,
          [chPad]: padNotes,
          [chPiano]: pianoArpNotes,
        },
      },
      {
        id: 'pat_main',
        name: 'Main Groove',
        color: '#ff8c32',
        lengthBeats: 16,
        channelNotes: {
          [chDrums]: drumNotes,
          [chBass]: bassNotes,
          [chKeys]: chordNotes,
          [chPad]: padNotes,
          [chLead]: leadNotes,
        },
      },
      {
        id: 'pat_chorus',
        name: 'Full Chorus',
        color: '#2ee6a6',
        lengthBeats: 16,
        channelNotes: {
          [chDrums]: drumNotes,
          [chBass]: bassNotes,
          [chKeys]: chordNotes,
          [chPad]: padNotes,
          [chLead]: leadNotes,
          [chPiano]: pianoArpNotes,
        },
      },
    ],
    playlistTracks: createDefaultPlaylistTracks(),
    playlistClips: [
      { id: 'clip_1', patternId: 'pat_intro', trackIndex: 0, startBeat: 0, durationBeats: 16 },
      { id: 'clip_2', patternId: 'pat_main', trackIndex: 1, startBeat: 16, durationBeats: 16 },
      { id: 'clip_3', patternId: 'pat_chorus', trackIndex: 2, startBeat: 32, durationBeats: 16 },
    ],
    audioClips: [
      {
        id: 'aclip_riser_1',
        name: 'White Noise Riser',
        sampleFile: 'riser_white_noise_2bar.wav',
        trackIndex: 4,
        startBeat: 8,
        durationBeats: 8,
        gain: 0.55,
        mixerTrackId: 11,
        color: '#38bdf8',
      },
      {
        id: 'aclip_impact_1',
        name: 'Sub Drop Impact',
        sampleFile: 'sub_drop_impact.wav',
        trackIndex: 4,
        startBeat: 16,
        durationBeats: 4,
        gain: 0.78,
        mixerTrackId: 11,
        color: '#ff6b4a',
      },
    ],
    automationClips: [
      {
        id: 'auto_pad_filter',
        name: 'Pad Filter Sweep',
        color: '#c084fc',
        targetType: 'mixer_filter',
        targetId: '4',
        trackIndex: 5,
        startBeat: 0,
        durationBeats: 48,
        points: [
          { beat: 0, value: 0.15 },
          { beat: 14, value: 0.55 },
          { beat: 16, value: 0.85 },
          { beat: 32, value: 1.0 },
          { beat: 48, value: 0.35 },
        ],
      },
    ],
    playlistMarkers: [
      { id: 'mk_intro', beat: 0, name: 'Intro', color: '#38bdf8' },
      { id: 'mk_verse', beat: 16, name: 'Main Groove', color: '#ff9f2e' },
      { id: 'mk_chorus', beat: 32, name: 'Full Chorus', color: '#2ee6a6' },
    ],
    mixer,
    activePatternId: 'pat_main',
    activeChannelId: chKeys,
    version: 1,
    updatedAt: new Date().toISOString(),
  };
}
