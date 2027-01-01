import type {
  AudioClip,
  AutomationClip,
  AutomationPoint,
  AutomationTargetType,
  Channel,
  DrumKitId,
  DrumParams,
  FmParams,
  InstrumentType,
  MidiCcEvent,
  MidiCcType,
  MixerEffects,
  ModelerParams,
  Note,
  Pattern,
  PlaylistClip,
  PlaylistMarker,
  Project,
  SamplerParams,
  ScaleName,
  SoundFontParams,
  SynthParams,
  WavetableParams,
} from '../shared/types.js';
import {
  CHANNEL_COLORS,
  createDefaultSamplerParams,
  DRUM_KIT_PRESETS,
  DRUM_NAME_TO_MIDI,
  FM_PRESETS,
  GM_INSTRUMENTS,
  SYNTH_PRESETS,
  WAVETABLE_PRESETS,
} from '../shared/presets.js';
import { GENRE_BLUEPRINTS } from '../shared/genreBlueprints.js';
import { LEARNED_INSTRUMENT_MODELS, LEARNED_MODEL_BY_ID } from '../shared/learnedInstruments.js';
import {
  buildChordNotes,
  type ChordVoicing,
  generateId,
  midiToNoteName,
  noteNameToMidi,
} from '../shared/theory.js';
import { createDefaultMixer, createDefaultPlaylistTracks } from '../shared/defaultProject.js';
import { analyzeProjectMix } from './mixAnalyzer.js';
import { store } from './store.js';

function cloneProject(): Project {
  return structuredClone(store.project);
}

function findPattern(project: Project, patternId?: string): Pattern {
  const id = patternId || project.activePatternId || project.patterns[0]?.id;
  const pat = project.patterns.find((p) => p.id === id || p.name.toLowerCase() === id?.toLowerCase());
  if (!pat) {
    throw new Error(`Pattern "${id}" not found. Available patterns: ${project.patterns.map((p) => `${p.id} (${p.name})`).join(', ')}`);
  }
  return pat;
}

function findChannel(project: Project, channelId?: string): Channel {
  const id = channelId || project.activeChannelId || project.channels[0]?.id;
  const ch = project.channels.find((c) => c.id === id || c.name.toLowerCase() === id?.toLowerCase());
  if (!ch) {
    throw new Error(`Channel "${id}" not found. Available channels: ${project.channels.map((c) => `${c.id} (${c.name})`).join(', ')}`);
  }
  return ch;
}

export function getProjectOverview() {
  const p = store.project;
  const sel = store.selection;
  const installedSoundFonts = store.listInstalledSoundFonts();
  const installedSamples = store.listInstalledSamples();
  const beatsPerBar = p.timeSignature[0] || 4;

  return {
    studio: 'GravyLoops Studio',
    project: {
      id: p.id,
      name: p.name,
      bpm: p.bpm,
      timeSignature: p.timeSignature,
      key: p.key,
      scale: p.scale,
      swing: p.swing,
      activePatternId: p.activePatternId,
      activeChannelId: p.activeChannelId,
      version: p.version,
    },
    transport: store.transport,
    userSelection: {
      ...sel,
      selectedPatternName: p.patterns.find((pat) => pat.id === sel.selectedPatternId)?.name,
      selectedChannelName: p.channels.find((ch) => ch.id === sel.selectedChannelId)?.name,
      selectedBeatRange: sel.selectedBarRange
        ? [(sel.selectedBarRange[0] - 1) * beatsPerBar, sel.selectedBarRange[1] * beatsPerBar]
        : null,
    },
    channels: p.channels.map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
      preset:
        c.type === 'synth'
          ? c.synth?.presetName
          : c.type === 'wavetable'
          ? c.wavetable?.presetName
          : c.type === 'modeler'
          ? `${c.modeler?.presetName}${c.modeler?.morphModelId && (c.modeler?.morphAmount || 0) > 0.01 ? ` ↔ ${LEARNED_MODEL_BY_ID[c.modeler.morphModelId]?.name || c.modeler.morphModelId}` : ''}`
          : c.type === 'fm'
          ? c.fm?.presetName
          : c.type === 'drums'
          ? c.drums?.kit
          : c.type === 'sampler'
          ? c.sampler?.sampleFile || 'No sample loaded'
          : `${c.soundfont?.presetName} (GM #${c.soundfont?.program}, ${c.soundfont?.soundfontFile})`,
      mixerTrackId: c.mixerTrackId,
      volume: c.volume,
      pan: c.pan,
      mute: c.mute,
      solo: c.solo,
    })),
    patterns: p.patterns.map((pat) => ({
      id: pat.id,
      name: pat.name,
      lengthBeats: pat.lengthBeats,
      bars: pat.lengthBeats / beatsPerBar,
      noteCountsByChannel: Object.fromEntries(
        Object.entries(pat.channelNotes).map(([chId, notes]) => [chId, notes.length])
      ),
    })),
    playlistClips: p.playlistClips.map((clip) => ({
      ...clip,
      patternName: p.patterns.find((pat) => pat.id === clip.patternId)?.name,
      startBar: clip.startBeat / beatsPerBar + 1,
      durationBars: clip.durationBeats / beatsPerBar,
    })),
    audioClips: (p.audioClips || []).map((ac) => ({
      ...ac,
      startBar: ac.startBeat / beatsPerBar + 1,
    })),
    automationClips: (p.automationClips || []).map((a) => ({
      id: a.id,
      name: a.name,
      targetType: a.targetType,
      targetId: a.targetId,
      startBeat: a.startBeat,
      durationBeats: a.durationBeats,
      pointsCount: a.points.length,
    })),
    playlistMarkers: p.playlistMarkers || [],
    mixerSummary: p.mixer
      .filter((m) => m.id === 0 || p.channels.some((c) => c.mixerTrackId === m.id))
      .map((m) => ({
        id: m.id,
        name: m.name,
        volume: m.volume,
        pan: m.pan,
        mute: m.mute,
        stereoWidth: m.effects.stereoWidth,
        activeEffects: [
          m.effects.eqEnabled && (m.effects.eqLowGain || m.effects.eqMidGain || m.effects.eqHighGain) ? 'EQ' : null,
          m.effects.filterEnabled ? `Filter(${Math.round(m.effects.filterCutoff)}Hz)` : null,
          m.effects.compEnabled ? 'Comp' : null,
          m.effects.driveEnabled ? 'Drive' : null,
          m.effects.ampEnabled ? `Amp(${m.effects.ampCabinet})` : null,
          m.effects.ottEnabled ? 'OTT' : null,
          m.effects.bitcrushEnabled ? `Crush(${m.effects.bitcrushBits}b)` : null,
          m.effects.phaserEnabled ? 'Phaser' : null,
          m.effects.monoBassEnabled ? 'MonoBass' : null,
          m.effects.delayEnabled ? 'Delay' : null,
          m.effects.reverbEnabled ? 'Reverb' : null,
          m.effects.chorusEnabled ? 'Chorus' : null,
          m.effects.sidechainEnabled ? `Sidechain(${Math.round(m.effects.sidechainDepth * 100)}%)` : null,
        ].filter(Boolean),
      })),
    installedSoundFonts,
    installedSamples,
  };
}

export function getPatternNotes(patternId?: string, channelId?: string, startBeat?: number, endBeat?: number) {
  const p = store.project;
  const pat = findPattern(p, patternId);
  const channelsToRead = channelId ? [findChannel(p, channelId)] : p.channels;

  const data: Record<string, { channelName: string; notes: Array<Note & { noteName: string }> }> = {};
  for (const ch of channelsToRead) {
    let notes = pat.channelNotes[ch.id] || [];
    if (startBeat !== undefined) notes = notes.filter((n) => n.beat >= startBeat - 0.0001);
    if (endBeat !== undefined) notes = notes.filter((n) => n.beat < endBeat - 0.0001);
    if (notes.length > 0 || channelId) {
      data[ch.id] = {
        channelName: ch.name,
        notes: [...notes]
          .sort((a, b) => a.beat - b.beat || a.midi - b.midi)
          .map((n) => ({ ...n, noteName: midiToNoteName(n.midi) })),
      };
    }
  }
  return {
    patternId: pat.id,
    patternName: pat.name,
    lengthBeats: pat.lengthBeats,
    channels: data,
  };
}

export function createNewProject(
  params: {
    name: string;
    bpm?: number;
    key?: string;
    scale?: ScaleName;
    timeSignature?: [number, number];
    swing?: number;
  },
  source = 'AI Agent'
) {
  const patId = generateId('pat');
  const project: Project = {
    id: generateId('proj'),
    name: params.name || 'Untitled Gravy',
    bpm: Math.max(40, Math.min(240, params.bpm ?? 120)),
    timeSignature: params.timeSignature ?? [4, 4],
    key: params.key ?? 'C',
    scale: params.scale ?? 'minor',
    swing: params.swing ?? 0,
    channels: [],
    patterns: [
      {
        id: patId,
        name: 'Pattern 1',
        color: '#ff8c32',
        lengthBeats: 16,
        channelNotes: {},
      },
    ],
    playlistTracks: createDefaultPlaylistTracks(),
    playlistClips: [],
    audioClips: [],
    automationClips: [],
    playlistMarkers: [],
    mixer: createDefaultMixer(),
    activePatternId: patId,
    activeChannelId: '',
    version: 1,
    updatedAt: new Date().toISOString(),
  };

  store.updateSelection({
    selectedPatternId: patId,
    selectedChannelId: '',
    selectedNoteIds: [],
    selectedClipIds: [],
    selectedBarRange: null,
  });

  return store.commitProject(project, {
    source,
    action: 'create_new_project',
    summary: `Created new project "${project.name}" (${project.bpm} BPM, ${project.key} ${project.scale})`,
  });
}

export function updateProjectSettings(
  params: {
    name?: string;
    bpm?: number;
    key?: string;
    scale?: ScaleName;
    swing?: number;
    timeSignature?: [number, number];
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  if (params.name !== undefined) next.name = params.name;
  if (params.bpm !== undefined) next.bpm = Math.max(40, Math.min(240, params.bpm));
  if (params.key !== undefined) next.key = params.key;
  if (params.scale !== undefined) next.scale = params.scale;
  if (params.swing !== undefined) next.swing = Math.max(0, Math.min(0.5, params.swing));
  if (params.timeSignature !== undefined) next.timeSignature = params.timeSignature;

  return store.commitProject(next, {
    source,
    action: 'set_project_settings',
    summary: `Updated project settings (${next.name}, ${next.bpm} BPM, ${next.key} ${next.scale})`,
  });
}

export function addChannel(
  params: {
    name: string;
    type: InstrumentType;
    preset?: string;
    gmProgram?: number;
    gmBank?: number;
    soundfontFile?: string;
    sampleFile?: string;
    drumKit?: DrumKitId;
    color?: string;
    mixerTrackId?: number;
    volume?: number;
    pan?: number;
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const id = generateId('ch');
  const idx = next.channels.length;
  const color = params.color || CHANNEL_COLORS[idx % CHANNEL_COLORS.length];
  const mixerTrackId = params.mixerTrackId ?? Math.min(16, idx + 1);

  const channel: Channel = {
    id,
    name: params.name,
    color,
    type: params.type,
    mixerTrackId,
    volume: params.volume ?? 0.8,
    pan: params.pan ?? 0,
    mute: false,
    solo: false,
  };

  if (params.type === 'synth') {
    const presetKey =
      (params.preset && Object.keys(SYNTH_PRESETS).find((k) => k.toLowerCase() === params.preset!.toLowerCase())) ||
      'Warm Analog Keys';
    channel.synth = { ...SYNTH_PRESETS[presetKey] };
  } else if (params.type === 'wavetable') {
    const presetKey =
      (params.preset && Object.keys(WAVETABLE_PRESETS).find((k) => k.toLowerCase() === params.preset!.toLowerCase())) ||
      'Dubstep Monster Growl';
    channel.wavetable = { ...WAVETABLE_PRESETS[presetKey] };
  } else if (params.type === 'modeler') {
    const q = (params.preset || 'grand_piano').toLowerCase();
    const matched =
      LEARNED_MODEL_BY_ID[q] ||
      LEARNED_INSTRUMENT_MODELS.find((m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)) ||
      LEARNED_INSTRUMENT_MODELS[0];
    channel.modeler = {
      modelId: matched.id,
      presetName: matched.name,
      morphModelId: '',
      morphAmount: 0,
      brightness: 0.62,
      bodyResonance: 0.72,
      attackTransient: 0.65,
      vibratoScale: 1.0,
      releaseScale: 1.0,
      detuneSpread: 1.0,
    };
  } else if (params.type === 'fm') {
    const presetKey =
      (params.preset && Object.keys(FM_PRESETS).find((k) => k.toLowerCase() === params.preset!.toLowerCase())) ||
      'DX7 Electric Piano';
    channel.fm = { ...FM_PRESETS[presetKey] };
  } else if (params.type === 'drums') {
    const kit: DrumKitId =
      params.drumKit ||
      (params.preset && (params.preset.toLowerCase() as DrumKitId) in DRUM_KIT_PRESETS
        ? (params.preset.toLowerCase() as DrumKitId)
        : 'trap');
    channel.drums = { ...DRUM_KIT_PRESETS[kit] };
  } else if (params.type === 'soundfont') {
    const installed = store.listInstalledSoundFonts();
    let program = params.gmProgram ?? 0;
    if (params.preset && params.gmProgram === undefined) {
      const idxMatch = GM_INSTRUMENTS.findIndex((g) => g.toLowerCase().includes(params.preset!.toLowerCase()));
      if (idxMatch >= 0) program = idxMatch;
    }
    const sfFile =
      params.soundfontFile ||
      installed.find((s) => /musescore_general/i.test(s.filename))?.filename ||
      installed.find((s) => /generaluser|timgm/i.test(s.filename))?.filename ||
      installed[0]?.filename ||
      'auto';
    channel.soundfont = {
      soundfontFile: sfFile,
      bank: params.gmBank ?? 0,
      program: Math.max(0, Math.min(127, program)),
      presetName: GM_INSTRUMENTS[program] || `GM Program ${program}`,
    };
  } else if (params.type === 'sampler') {
    const samples = store.listInstalledSamples();
    const file = params.sampleFile || samples[0]?.filename || '';
    channel.sampler = createDefaultSamplerParams(file, file || 'Drop .wav sample');
  }

  next.channels.push(channel);
  if (!next.activeChannelId) next.activeChannelId = id;

  const mixerTrack = next.mixer.find((m) => m.id === mixerTrackId);
  if (mixerTrack && /^Bus \d+$/.test(mixerTrack.name)) {
    mixerTrack.name = channel.name.slice(0, 14);
    mixerTrack.color = color;
  }

  store.commitProject(next, {
    source,
    action: 'add_channel',
    summary: `Added ${params.type} channel "${channel.name}"`,
    highlight: { channelId: id },
  });

  return channel;
}

export function updateChannel(
  channelId: string,
  patch: {
    name?: string;
    color?: string;
    volume?: number;
    pan?: number;
    mute?: boolean;
    solo?: boolean;
    mixerTrackId?: number;
    preset?: string;
    synth?: Partial<SynthParams>;
    wavetable?: Partial<WavetableParams>;
    modeler?: Partial<ModelerParams>;
    fm?: Partial<FmParams>;
    drums?: Partial<DrumParams>;
    soundfont?: Partial<SoundFontParams>;
    sampler?: Partial<SamplerParams>;
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const ch = findChannel(next, channelId);

  if (patch.name !== undefined) ch.name = patch.name;
  if (patch.color !== undefined) ch.color = patch.color;
  if (patch.volume !== undefined) ch.volume = Math.max(0, Math.min(1.25, patch.volume));
  if (patch.pan !== undefined) ch.pan = Math.max(-1, Math.min(1, patch.pan));
  if (patch.mute !== undefined) ch.mute = patch.mute;
  if (patch.solo !== undefined) ch.solo = patch.solo;
  if (patch.mixerTrackId !== undefined) ch.mixerTrackId = Math.max(0, Math.min(16, patch.mixerTrackId));

  if (patch.preset) {
    if (ch.type === 'synth') {
      const k = Object.keys(SYNTH_PRESETS).find((p) => p.toLowerCase() === patch.preset!.toLowerCase());
      if (k) ch.synth = { ...SYNTH_PRESETS[k] };
    } else if (ch.type === 'wavetable') {
      const k = Object.keys(WAVETABLE_PRESETS).find((p) => p.toLowerCase() === patch.preset!.toLowerCase());
      if (k) ch.wavetable = { ...WAVETABLE_PRESETS[k] };
    } else if (ch.type === 'modeler') {
      const q = patch.preset.toLowerCase();
      const m = LEARNED_MODEL_BY_ID[q] || LEARNED_INSTRUMENT_MODELS.find((x) => x.id.includes(q) || x.name.toLowerCase().includes(q));
      if (m && ch.modeler) {
        ch.modeler.modelId = m.id;
        ch.modeler.presetName = m.name;
      }
    } else if (ch.type === 'fm') {
      const k = Object.keys(FM_PRESETS).find((p) => p.toLowerCase() === patch.preset!.toLowerCase());
      if (k) ch.fm = { ...FM_PRESETS[k] };
    } else if (ch.type === 'drums' && patch.preset.toLowerCase() in DRUM_KIT_PRESETS) {
      ch.drums = { ...DRUM_KIT_PRESETS[patch.preset.toLowerCase() as DrumKitId] };
    } else if (ch.type === 'soundfont') {
      const idx = GM_INSTRUMENTS.findIndex((g) => g.toLowerCase().includes(patch.preset!.toLowerCase()));
      if (idx >= 0 && ch.soundfont) {
        ch.soundfont.program = idx;
        ch.soundfont.presetName = GM_INSTRUMENTS[idx];
      }
    }
  }

  if (patch.synth && ch.synth) ch.synth = { ...ch.synth, ...patch.synth };
  if (patch.wavetable && ch.wavetable) ch.wavetable = { ...ch.wavetable, ...patch.wavetable };
  if (patch.modeler && ch.modeler) ch.modeler = { ...ch.modeler, ...patch.modeler };
  if (patch.fm && ch.fm) ch.fm = { ...ch.fm, ...patch.fm };
  if (patch.drums && ch.drums) ch.drums = { ...ch.drums, ...patch.drums };
  if (patch.sampler && ch.sampler) ch.sampler = { ...ch.sampler, ...patch.sampler };
  if (patch.soundfont && ch.soundfont) {
    ch.soundfont = { ...ch.soundfont, ...patch.soundfont };
    if (patch.soundfont.program !== undefined && !patch.soundfont.presetName) {
      ch.soundfont.presetName = GM_INSTRUMENTS[ch.soundfont.program] || ch.soundfont.presetName;
    }
  }

  store.commitProject(next, {
    source,
    action: 'update_channel',
    summary: `Updated channel "${ch.name}"`,
    highlight: { channelId: ch.id },
  });
  return ch;
}

export function deleteChannel(channelId: string, source = 'AI Agent') {
  const next = cloneProject();
  const ch = findChannel(next, channelId);
  next.channels = next.channels.filter((c) => c.id !== ch.id);
  for (const pat of next.patterns) {
    delete pat.channelNotes[ch.id];
  }
  if (next.activeChannelId === ch.id) {
    next.activeChannelId = next.channels[0]?.id || '';
  }
  store.commitProject(next, {
    source,
    action: 'delete_channel',
    summary: `Deleted channel "${ch.name}"`,
  });
  return { deletedChannelId: ch.id };
}

export function createPattern(
  params: { name: string; lengthBeats?: number; color?: string; setActive?: boolean },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const id = generateId('pat');
  const pattern: Pattern = {
    id,
    name: params.name,
    color: params.color || CHANNEL_COLORS[next.patterns.length % CHANNEL_COLORS.length],
    lengthBeats: Math.max(4, Math.min(128, params.lengthBeats ?? 16)),
    channelNotes: {},
  };
  next.patterns.push(pattern);
  if (params.setActive !== false) {
    next.activePatternId = id;
  }
  store.commitProject(next, {
    source,
    action: 'create_pattern',
    summary: `Created pattern "${pattern.name}" (${pattern.lengthBeats} beats)`,
    highlight: { patternId: id },
  });
  return pattern;
}

export function clonePattern(patternId: string, newName: string, source = 'AI Agent') {
  const next = cloneProject();
  const src = findPattern(next, patternId);
  const id = generateId('pat');
  const clonedNotes: Record<string, Note[]> = {};
  for (const [chId, notes] of Object.entries(src.channelNotes)) {
    clonedNotes[chId] = notes.map((n) => ({ ...n, id: generateId('n') }));
  }
  const copy: Pattern = {
    id,
    name: newName || `${src.name} (Copy)`,
    color: CHANNEL_COLORS[next.patterns.length % CHANNEL_COLORS.length],
    lengthBeats: src.lengthBeats,
    channelNotes: clonedNotes,
  };
  next.patterns.push(copy);
  next.activePatternId = id;
  store.commitProject(next, {
    source,
    action: 'clone_pattern',
    summary: `Cloned "${src.name}" -> "${copy.name}"`,
    highlight: { patternId: id },
  });
  return copy;
}

export function deletePattern(patternId: string, source = 'AI Agent') {
  const next = cloneProject();
  if (next.patterns.length <= 1) {
    throw new Error('Cannot delete the only remaining pattern.');
  }
  const pat = findPattern(next, patternId);
  next.patterns = next.patterns.filter((p) => p.id !== pat.id);
  next.playlistClips = next.playlistClips.filter((c) => c.patternId !== pat.id);
  if (next.activePatternId === pat.id) {
    next.activePatternId = next.patterns[0].id;
  }
  store.commitProject(next, {
    source,
    action: 'delete_pattern',
    summary: `Deleted pattern "${pat.name}"`,
  });
  return { deletedPatternId: pat.id };
}

export interface NoteInput {
  note: string | number;
  beat: number;
  duration: number;
  velocity?: number;
  pan?: number;
  slide?: boolean;
}

export function setNotes(
  params: {
    patternId?: string;
    channelId: string;
    notes: NoteInput[];
    mode?: 'replace' | 'append' | 'replace_range';
    rangeStartBeat?: number;
    rangeEndBeat?: number;
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const pat = findPattern(next, params.patternId);
  const ch = findChannel(next, params.channelId);

  const createdNotes: Note[] = params.notes.map((n) => ({
    id: generateId('n'),
    midi: noteNameToMidi(n.note),
    beat: Math.max(0, Number(n.beat)),
    duration: Math.max(0.0625, Number(n.duration)),
    velocity: Math.max(0.05, Math.min(1, n.velocity ?? 0.82)),
    pan: n.pan,
    slide: n.slide ? true : undefined,
  }));

  const existing = pat.channelNotes[ch.id] || [];
  const mode = params.mode || 'replace';

  if (mode === 'replace') {
    pat.channelNotes[ch.id] = createdNotes;
  } else if (mode === 'append') {
    pat.channelNotes[ch.id] = [...existing, ...createdNotes];
  } else if (mode === 'replace_range') {
    const start = params.rangeStartBeat ?? Math.min(...createdNotes.map((n) => n.beat), 0);
    const end =
      params.rangeEndBeat ??
      Math.max(...createdNotes.map((n) => n.beat + n.duration), start + 4);
    const kept = existing.filter((n) => n.beat < start - 0.0001 || n.beat >= end - 0.0001);
    pat.channelNotes[ch.id] = [...kept, ...createdNotes];
  }

  const maxEnd = Math.max(0, ...pat.channelNotes[ch.id].map((n) => n.beat + n.duration));
  const beatsPerBar = next.timeSignature[0] || 4;
  if (maxEnd > pat.lengthBeats) {
    pat.lengthBeats = Math.ceil(maxEnd / beatsPerBar) * beatsPerBar;
  }

  next.activePatternId = pat.id;
  next.activeChannelId = ch.id;

  store.commitProject(next, {
    source,
    action: 'set_notes',
    summary: `Wrote ${createdNotes.length} notes to "${ch.name}" in "${pat.name}" (${mode})`,
    highlight: {
      patternId: pat.id,
      channelId: ch.id,
      noteIds: createdNotes.map((n) => n.id),
    },
  });

  return {
    patternId: pat.id,
    channelId: ch.id,
    totalNotes: pat.channelNotes[ch.id].length,
    writtenNoteIds: createdNotes.map((n) => n.id),
  };
}

export function addChordProgression(
  params: {
    patternId?: string;
    channelId: string;
    chords: Array<{ chord: string; beat: number; duration: number; octave?: number; velocity?: number }>;
    voicing?: ChordVoicing;
    octave?: number;
    velocity?: number;
    replace?: boolean;
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const pat = findPattern(next, params.patternId);
  const ch = findChannel(next, params.channelId);

  const generated: Note[] = [];
  for (const item of params.chords) {
    const notes = buildChordNotes(
      item.chord,
      item.beat,
      item.duration,
      item.octave ?? params.octave ?? 4,
      params.voicing ?? 'close',
      item.velocity ?? params.velocity ?? 0.76,
      'ch'
    );
    generated.push(...notes);
  }

  const existing = pat.channelNotes[ch.id] || [];
  pat.channelNotes[ch.id] = params.replace === false ? [...existing, ...generated] : generated;

  const maxEnd = Math.max(0, ...pat.channelNotes[ch.id].map((n) => n.beat + n.duration));
  const beatsPerBar = next.timeSignature[0] || 4;
  if (maxEnd > pat.lengthBeats) {
    pat.lengthBeats = Math.ceil(maxEnd / beatsPerBar) * beatsPerBar;
  }

  next.activePatternId = pat.id;
  next.activeChannelId = ch.id;

  const progNames = params.chords.map((c) => c.chord).join(' → ');
  store.commitProject(next, {
    source,
    action: 'add_chord_progression',
    summary: `Wrote chords (${progNames}) to "${ch.name}" in "${pat.name}"`,
    highlight: {
      patternId: pat.id,
      channelId: ch.id,
      noteIds: generated.map((n) => n.id),
    },
  });

  return {
    patternId: pat.id,
    channelId: ch.id,
    chordCount: params.chords.length,
    notesCreated: generated.length,
  };
}

export function setDrumPattern(
  params: {
    patternId?: string;
    channelId: string;
    lanes: Record<string, string>;
    stepsPerBeat?: number;
    repeatBars?: number;
    replace?: boolean;
    humanizeVelocity?: number;
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const pat = findPattern(next, params.patternId);
  const ch = findChannel(next, params.channelId);

  const stepsPerBeat = params.stepsPerBeat ?? 4;
  const stepLen = 1 / stepsPerBeat;
  const generated: Note[] = [];
  let maxSteps = 0;

  for (const stepStrRaw of Object.values(params.lanes)) {
    const cleanStr = stepStrRaw.replace(/[\s|_-]+/g, '');
    maxSteps = Math.max(maxSteps, cleanStr.length);
  }

  const repeat = Math.max(1, params.repeatBars ?? 1);
  const humanize = Math.max(0, Math.min(0.25, params.humanizeVelocity ?? 0.04));

  for (let rep = 0; rep < repeat; rep++) {
    const repBeatOffset = rep * maxSteps * stepLen;
    for (const [drumKey, stepStrRaw] of Object.entries(params.lanes)) {
      const midi =
        DRUM_NAME_TO_MIDI[drumKey.toLowerCase()] ??
        (/^\d+$/.test(drumKey) ? parseInt(drumKey, 10) : 36);
      const cleanStr = stepStrRaw.replace(/[\s|_-]+/g, '');
      for (let i = 0; i < cleanStr.length; i++) {
        const chChar = cleanStr[i];
        if (chChar === '.' || chChar === '0') continue;
        let vel = 0.84;
        if (chChar === 'X' || chChar === '9') vel = 0.98;
        else if (chChar === 'o' || chChar === 'g') vel = 0.44;
        else if (/[1-8]/.test(chChar)) vel = parseInt(chChar, 10) / 9;

        if (humanize > 0) {
          vel = Math.max(0.15, Math.min(1, vel + (Math.random() * 2 - 1) * humanize));
        }

        generated.push({
          id: generateId('dr'),
          midi,
          beat: Number((repBeatOffset + i * stepLen).toFixed(4)),
          duration: Number(Math.max(0.25, stepLen).toFixed(4)),
          velocity: Number(vel.toFixed(3)),
        });
      }
    }
  }

  const existing = pat.channelNotes[ch.id] || [];
  pat.channelNotes[ch.id] = params.replace === false ? [...existing, ...generated] : generated;

  const totalBeats = maxSteps * stepLen * repeat;
  const beatsPerBar = next.timeSignature[0] || 4;
  if (totalBeats > pat.lengthBeats) {
    pat.lengthBeats = Math.ceil(totalBeats / beatsPerBar) * beatsPerBar;
  }

  next.activePatternId = pat.id;
  next.activeChannelId = ch.id;

  store.commitProject(next, {
    source,
    action: 'set_drum_pattern',
    summary: `Programmed ${Object.keys(params.lanes).join(', ')} (${generated.length} hits) in "${pat.name}"`,
    highlight: {
      patternId: pat.id,
      channelId: ch.id,
      noteIds: generated.map((n) => n.id),
    },
  });

  return {
    patternId: pat.id,
    channelId: ch.id,
    hitsCreated: generated.length,
    patternLengthBeats: pat.lengthBeats,
  };
}

export function editNotesRegion(
  params: {
    patternId?: string;
    channelId?: string;
    operation:
      | 'transpose'
      | 'quantize'
      | 'humanize'
      | 'scale_velocity'
      | 'shift_beats'
      | 'strum'
      | 'legato'
      | 'flip_vertical'
      | 'delete';
    startBeat?: number;
    endBeat?: number;
    noteIds?: string[];
    semitones?: number;
    quantizeGridBeats?: number;
    humanizeTiming?: number;
    humanizeVelocity?: number;
    velocityMultiplier?: number;
    shiftBeats?: number;
    strumSpreadBeats?: number;
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const pat = findPattern(next, params.patternId);
  const ch = findChannel(next, params.channelId);
  const notes = pat.channelNotes[ch.id] || [];

  const matchesTarget = (n: Note) => {
    if (params.noteIds && params.noteIds.length > 0) return params.noteIds.includes(n.id);
    const afterStart = params.startBeat === undefined || n.beat >= params.startBeat - 0.0001;
    const beforeEnd = params.endBeat === undefined || n.beat < params.endBeat - 0.0001;
    return afterStart && beforeEnd;
  };

  const affectedIds: string[] = [];

  if (params.operation === 'delete') {
    const kept: Note[] = [];
    for (const n of notes) {
      if (matchesTarget(n)) affectedIds.push(n.id);
      else kept.push(n);
    }
    pat.channelNotes[ch.id] = kept;
  } else if (params.operation === 'strum') {
    const spread = params.strumSpreadBeats ?? 0.05;
    const matched = notes.filter(matchesTarget);
    const byBeat = new Map<number, Note[]>();
    for (const n of matched) {
      const bucket = Math.round(n.beat * 16) / 16;
      const arr = byBeat.get(bucket) || [];
      arr.push(n);
      byBeat.set(bucket, arr);
    }
    const updates = new Map<string, Partial<Note>>();
    for (const group of byBeat.values()) {
      group.sort((a, b) => a.midi - b.midi);
      group.forEach((n, idx) => {
        const off = idx * spread;
        updates.set(n.id, {
          beat: Number((n.beat + off).toFixed(4)),
          duration: Math.max(0.1, Number((n.duration - off).toFixed(4))),
        });
        affectedIds.push(n.id);
      });
    }
    pat.channelNotes[ch.id] = notes.map((n) => (updates.has(n.id) ? { ...n, ...updates.get(n.id)! } : n));
  } else if (params.operation === 'legato') {
    const sorted = [...notes].sort((a, b) => a.beat - b.beat || a.midi - b.midi);
    const updates = new Map<string, number>();
    for (let i = 0; i < sorted.length; i++) {
      if (!matchesTarget(sorted[i])) continue;
      const nextDifferentBeat = sorted.find((x) => x.beat > sorted[i].beat + 0.02);
      if (nextDifferentBeat) {
        updates.set(sorted[i].id, Number(Math.max(0.125, nextDifferentBeat.beat - sorted[i].beat).toFixed(4)));
        affectedIds.push(sorted[i].id);
      }
    }
    pat.channelNotes[ch.id] = notes.map((n) => (updates.has(n.id) ? { ...n, duration: updates.get(n.id)! } : n));
  } else if (params.operation === 'flip_vertical') {
    const matched = notes.filter(matchesTarget);
    if (matched.length > 0) {
      const minM = Math.min(...matched.map((n) => n.midi));
      const maxM = Math.max(...matched.map((n) => n.midi));
      pat.channelNotes[ch.id] = notes.map((n) => {
        if (!matchesTarget(n)) return n;
        affectedIds.push(n.id);
        return { ...n, midi: Math.max(0, Math.min(127, maxM - (n.midi - minM))) };
      });
    }
  } else {
    pat.channelNotes[ch.id] = notes.map((n) => {
      if (!matchesTarget(n)) return n;
      affectedIds.push(n.id);
      const copy = { ...n };
      if (params.operation === 'transpose') {
        copy.midi = Math.max(0, Math.min(127, copy.midi + (params.semitones ?? 0)));
      } else if (params.operation === 'quantize') {
        const grid = params.quantizeGridBeats ?? 0.25;
        copy.beat = Math.max(0, Math.round(copy.beat / grid) * grid);
      } else if (params.operation === 'humanize') {
        const tAmt = params.humanizeTiming ?? 0.025;
        const vAmt = params.humanizeVelocity ?? 0.1;
        copy.beat = Math.max(0, Number((copy.beat + (Math.random() * 2 - 1) * tAmt).toFixed(4)));
        copy.velocity = Math.max(0.15, Math.min(1, Number((copy.velocity + (Math.random() * 2 - 1) * vAmt).toFixed(3))));
      } else if (params.operation === 'scale_velocity') {
        copy.velocity = Math.max(0.08, Math.min(1, Number((copy.velocity * (params.velocityMultiplier ?? 1)).toFixed(3))));
      } else if (params.operation === 'shift_beats') {
        copy.beat = Math.max(0, Number((copy.beat + (params.shiftBeats ?? 0)).toFixed(4)));
      }
      return copy;
    });
  }

  store.commitProject(next, {
    source,
    action: 'edit_notes_region',
    summary: `Applied ${params.operation} to ${affectedIds.length} notes in "${ch.name}"`,
    highlight: {
      patternId: pat.id,
      channelId: ch.id,
      noteIds: affectedIds,
    },
  });

  return { affectedCount: affectedIds.length };
}

export function arrangePlaylist(
  params: {
    clips: Array<{ patternId: string; trackIndex: number; startBeat: number; durationBeats?: number }>;
    replace?: boolean;
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const created: PlaylistClip[] = params.clips.map((c) => {
    const pat = findPattern(next, c.patternId);
    return {
      id: generateId('clip'),
      patternId: pat.id,
      trackIndex: Math.max(0, Math.min(next.playlistTracks.length - 1, c.trackIndex)),
      startBeat: Math.max(0, c.startBeat),
      durationBeats: Math.max(1, c.durationBeats ?? pat.lengthBeats),
    };
  });

  next.playlistClips = params.replace ? created : [...next.playlistClips, ...created];

  store.commitProject(next, {
    source,
    action: 'arrange_playlist',
    summary: `${params.replace ? 'Arranged' : 'Added'} ${created.length} clips on Playlist`,
    highlight: { clipIds: created.map((c) => c.id) },
  });

  return { totalClips: next.playlistClips.length, createdClipIds: created.map((c) => c.id) };
}

export function clearPlaylistRegion(
  params: { startBeat?: number; endBeat?: number; trackIndex?: number },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const before = next.playlistClips.length;
  next.playlistClips = next.playlistClips.filter((clip) => {
    if (params.trackIndex !== undefined && clip.trackIndex !== params.trackIndex) return true;
    const clipEnd = clip.startBeat + clip.durationBeats;
    const overlapsStart = params.startBeat === undefined || clipEnd > params.startBeat + 0.001;
    const overlapsEnd = params.endBeat === undefined || clip.startBeat < params.endBeat - 0.001;
    return !(overlapsStart && overlapsEnd);
  });
  const removed = before - next.playlistClips.length;
  store.commitProject(next, {
    source,
    action: 'clear_playlist_region',
    summary: `Removed ${removed} playlist clips`,
  });
  return { removedCount: removed };
}

export function setAutomationClip(
  params: {
    id?: string;
    name: string;
    targetType: AutomationTargetType;
    targetId: string;
    trackIndex?: number;
    startBeat: number;
    durationBeats: number;
    points: AutomationPoint[];
    color?: string;
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const clip: AutomationClip = {
    id: params.id || generateId('auto'),
    name: params.name,
    color: params.color || '#c084fc',
    targetType: params.targetType,
    targetId: String(params.targetId),
    trackIndex: Math.max(0, Math.min(next.playlistTracks.length - 1, params.trackIndex ?? 5)),
    startBeat: Math.max(0, params.startBeat),
    durationBeats: Math.max(1, params.durationBeats),
    points: params.points
      .map((pt) => ({ beat: Math.max(0, pt.beat), value: Math.max(0, Math.min(1, pt.value)) }))
      .sort((a, b) => a.beat - b.beat),
  };

  // Auto-enable DJ filter on target mixer track if automating mixer_filter
  if (params.targetType === 'mixer_filter') {
    const tId = Number(params.targetId);
    const mt = next.mixer.find((m) => m.id === tId);
    if (mt) mt.effects.filterEnabled = true;
  }

  const existingIdx = (next.automationClips || []).findIndex((a) => a.id === clip.id);
  if (existingIdx >= 0) next.automationClips[existingIdx] = clip;
  else next.automationClips = [...(next.automationClips || []), clip];

  store.commitProject(next, {
    source,
    action: 'set_automation',
    summary: `Set automation "${clip.name}" (${clip.targetType} on track ${clip.targetId})`,
    highlight: { automationClipId: clip.id },
  });
  return clip;
}

export function setPlaylistMarkers(
  params: { markers: Array<{ beat: number; name: string; color?: string }>; replace?: boolean },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const created: PlaylistMarker[] = params.markers.map((m, idx) => ({
    id: generateId('mk'),
    beat: Math.max(0, m.beat),
    name: m.name,
    color: m.color || CHANNEL_COLORS[idx % CHANNEL_COLORS.length],
  }));
  next.playlistMarkers = params.replace !== false ? created : [...(next.playlistMarkers || []), ...created];
  next.playlistMarkers.sort((a, b) => a.beat - b.beat);

  store.commitProject(next, {
    source,
    action: 'set_playlist_markers',
    summary: `Set ${created.length} song section markers (${created.map((m) => m.name).join(', ')})`,
  });
  return next.playlistMarkers;
}

export function updateMixerTrack(
  trackId: number,
  patch: {
    name?: string;
    volume?: number;
    pan?: number;
    mute?: boolean;
    solo?: boolean;
    effects?: Partial<MixerEffects>;
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const track = next.mixer.find((m) => m.id === trackId);
  if (!track) {
    throw new Error(`Mixer track ${trackId} not found (valid: 0 = Master, 1..16 = Inserts)`);
  }
  if (patch.name !== undefined) track.name = patch.name;
  if (patch.volume !== undefined) track.volume = Math.max(0, Math.min(1.25, patch.volume));
  if (patch.pan !== undefined) track.pan = Math.max(-1, Math.min(1, patch.pan));
  if (patch.mute !== undefined) track.mute = patch.mute;
  if (patch.solo !== undefined) track.solo = patch.solo;
  if (patch.effects) {
    track.effects = { ...track.effects, ...patch.effects };
  }

  store.commitProject(next, {
    source,
    action: 'update_mixer_track',
    summary: `Adjusted mixer "${track.name}" (FX ${trackId})`,
    highlight: { mixerTrackId: trackId },
  });
  return track;
}

export function addAudioClip(
  params: {
    name?: string;
    sampleFile: string;
    trackIndex: number;
    startBeat: number;
    durationBeats?: number;
    gain?: number;
    pitchSemitones?: number;
    tempoSync?: boolean;
    sourceBpm?: number;
    mixerTrackId?: number;
    color?: string;
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const clip: AudioClip = {
    id: generateId('aclip'),
    name: params.name || params.sampleFile.replace(/\.[^.]+$/, ''),
    sampleFile: params.sampleFile,
    trackIndex: Math.max(0, Math.min(next.playlistTracks.length - 1, params.trackIndex)),
    startBeat: Math.max(0, params.startBeat),
    durationBeats: Math.max(0.5, params.durationBeats ?? 8),
    gain: Math.max(0.05, Math.min(1.5, params.gain ?? 0.85)),
    pitchSemitones: params.pitchSemitones ?? 0,
    tempoSync: params.tempoSync,
    sourceBpm: params.sourceBpm,
    mixerTrackId: Math.max(0, Math.min(16, params.mixerTrackId ?? 11)),
    color: params.color || '#38bdf8',
  };
  next.audioClips = [...(next.audioClips || []), clip];
  store.commitProject(next, {
    source,
    action: 'add_audio_clip',
    summary: `Placed audio clip "${clip.name}" (${clip.sampleFile}) at beat ${clip.startBeat}`,
    highlight: { audioClipId: clip.id },
  });
  return clip;
}

export function deleteAudioClip(clipId: string, source = 'AI Agent') {
  const next = cloneProject();
  const existing = (next.audioClips || []).find((a) => a.id === clipId);
  if (!existing) throw new Error(`Audio clip "${clipId}" not found`);
  next.audioClips = (next.audioClips || []).filter((a) => a.id !== clipId);
  store.commitProject(next, {
    source,
    action: 'delete_audio_clip',
    summary: `Removed audio clip "${existing.name}"`,
  });
  return { deletedAudioClipId: clipId };
}

export function getMixAnalysis(startBeat?: number, endBeat?: number) {
  return analyzeProjectMix(store.project, startBeat, endBeat);
}

export function setExpressionCC(
  params: {
    patternId?: string;
    channelId: string;
    cc: MidiCcType;
    events: Array<{ beat: number; value: number }>;
    replace?: boolean;
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const pat = findPattern(next, params.patternId);
  const ch = findChannel(next, params.channelId);
  if (!pat.channelCC) pat.channelCC = {};
  const existing = pat.channelCC[ch.id] || [];
  const kept = params.replace !== false ? existing.filter((e) => e.cc !== params.cc) : existing;
  const created: MidiCcEvent[] = params.events.map((ev) => ({
    id: generateId('cc'),
    cc: params.cc,
    beat: Math.max(0, Number(ev.beat)),
    value: params.cc === 'pitchBend' ? Math.max(-1, Math.min(1, ev.value)) : Math.max(0, Math.min(1, ev.value)),
  }));
  pat.channelCC[ch.id] = [...kept, ...created].sort((a, b) => a.beat - b.beat);

  store.commitProject(next, {
    source,
    action: 'set_expression_cc',
    summary: `Wrote ${created.length} ${params.cc} CC events to "${ch.name}" in "${pat.name}"`,
    highlight: { patternId: pat.id, channelId: ch.id },
  });
  return { patternId: pat.id, channelId: ch.id, cc: params.cc, eventCount: created.length };
}

export function sliceAudioSample(
  params: {
    channelId: string;
    sampleFile?: string;
    sliceCount?: number;
    startMidi?: number;
  },
  source = 'AI Agent'
) {
  const next = cloneProject();
  const ch = findChannel(next, params.channelId);
  if (ch.type !== 'sampler') {
    throw new Error(`Channel "${ch.name}" is type "${ch.type}" — Beat Slicer requires a "sampler" channel.`);
  }
  const file = params.sampleFile || ch.sampler?.sampleFile || 'amen_break_160bpm.wav';
  const count = Math.max(2, Math.min(32, Math.round(params.sliceCount ?? 16)));
  const startMidi = Math.max(24, Math.min(84, Math.round(params.startMidi ?? 48)));
  const slices = Array.from({ length: count }, (_, i) => ({
    midi: startMidi + i,
    start: Number((i / count).toFixed(4)),
    end: Number(((i + 1) / count).toFixed(4)),
  }));
  ch.sampler = {
    ...(ch.sampler || createDefaultSamplerParams(file, file)),
    sampleFile: file,
    sampleName: file,
    sliceMode: true,
    slices,
  };

  store.commitProject(next, {
    source,
    action: 'slice_audio_sample',
    summary: `Sliced "${file}" into ${count} beats on "${ch.name}" (MIDI ${startMidi}–${startMidi + count - 1})`,
    highlight: { channelId: ch.id },
  });
  return { channelId: ch.id, sampleFile: file, sliceCount: count, midiRange: [startMidi, startMidi + count - 1] };
}

export function getGenreBlueprint(genre?: string) {
  if (!genre || genre.toLowerCase() === 'list') {
    return {
      availableGenres: Object.values(GENRE_BLUEPRINTS).map((g) => ({
        id: g.id,
        name: g.name,
        recommendedBpm: g.recommendedBpm,
        key: `${g.recommendedKey} ${g.recommendedScale}`,
      })),
    };
  }
  const q = genre.toLowerCase().replace(/[^a-z0-9]/g, '');
  const exact = GENRE_BLUEPRINTS[genre.toLowerCase()];
  if (exact) return exact;
  const fuzzy = Object.values(GENRE_BLUEPRINTS).find(
    (g) =>
      g.id.replace(/[^a-z0-9]/g, '').includes(q) ||
      g.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(q)
  );
  if (fuzzy) return fuzzy;
  return {
    error: `Unknown genre "${genre}".`,
    availableGenres: Object.keys(GENRE_BLUEPRINTS),
  };
}
