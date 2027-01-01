export type InstrumentType = 'synth' | 'fm' | 'drums' | 'soundfont' | 'sampler';

export type OscWaveform = 'sine' | 'triangle' | 'sawtooth' | 'square' | 'supersaw';
export type FilterType = 'lowpass' | 'highpass' | 'bandpass' | 'notch';
export type LfoTarget = 'none' | 'pitch' | 'filter' | 'amp';

export interface AdsrEnvelope {
  attack: number;  // seconds 0.001 - 4
  decay: number;   // seconds 0.005 - 4
  sustain: number; // 0 - 1
  release: number; // seconds 0.01 - 5
}

export interface SynthParams {
  presetName: string;
  osc1Wave: OscWaveform;
  osc1Detune: number;     // cents (-50 to 50)
  osc1Gain: number;       // 0 - 1
  osc2Wave: OscWaveform;
  osc2Octave: number;     // -2 to +2
  osc2Detune: number;     // cents
  osc2Gain: number;       // 0 - 1
  subOscGain: number;     // 0 - 1 (sine -1 octave)
  noiseGain: number;      // 0 - 0.5
  unisonVoices: number;   // 1, 3, 5, 7
  unisonSpread: number;   // cents 0 - 60
  filterType: FilterType;
  filterCutoff: number;   // Hz 40 - 18000
  filterResonance: number;// Q 0.5 - 20
  filterEnvAmount: number;// Hz (-8000 to +12000)
  filterEnv: AdsrEnvelope;
  ampEnv: AdsrEnvelope;
  lfoRate: number;        // Hz 0.1 - 20
  lfoDepth: number;       // 0 - 1
  lfoTarget: LfoTarget;
  drive: number;          // 0 - 1 soft saturation
  glide: number;          // seconds 0 - 0.5
}

export interface FmParams {
  presetName: string;
  carrierWave: 'sine' | 'triangle';
  mod1Ratio: number;
  mod1Index: number;
  mod1Decay: number;
  mod2Ratio: number;
  mod2Index: number;
  mod2Decay: number;
  feedback: number;
  filterCutoff: number;
  ampEnv: AdsrEnvelope;
  detune: number;
}

export type DrumKitId = 'tr808' | 'tr909' | 'acoustic' | 'trap' | 'lofi' | 'dnb' | 'boomBap' | 'house';

export interface DrumPadOverride {
  tune?: number;          // semitones -12..+12
  gain?: number;          // 0..1.5
  pan?: number;           // -1..+1
  decay?: number;         // 0.3..2.0
}

export interface DrumParams {
  kit: DrumKitId;
  tune: number;           // global semitones -12 to +12
  punch: number;          // 0 - 1
  decayScale: number;     // 0.3 - 2.0
  tone: number;           // 0 - 1 brightness
  drive: number;          // 0 - 1
  padOverrides?: Record<number, DrumPadOverride>;
}

export interface SoundFontParams {
  soundfontFile: string;  // filename in soundfonts/ e.g. "MuseScore_General.sf3", "TimGM6mb.sf2", or "auto"
  bank: number;           // 0 for melodic, 128 for drums
  program: number;        // 0 - 127 GM program
  presetName: string;
  attackScale?: number;
  releaseScale?: number;
  filterCutoff?: number;
}

export interface SamplerParams {
  sampleFile: string;     // filename in samples/ e.g. "kick_cc0.wav"
  sampleName: string;
  rootMidi: number;       // default 60 (C4)
  trimStart: number;      // 0 - 0.95 normalized
  trimEnd: number;        // 0.05 - 1 normalized
  loop: boolean;
  reverse: boolean;
  tune: number;           // semitones -24 to +24
  filterCutoff: number;   // Hz 80 - 18000
  filterResonance: number;// Q 0.5 - 16
  ampEnv: AdsrEnvelope;
}

export interface Channel {
  id: string;
  name: string;
  color: string;
  type: InstrumentType;
  mixerTrackId: number;   // 1 - 16 (0 = Master)
  volume: number;         // 0 - 1.25 (default 0.8)
  pan: number;            // -1 to +1
  mute: boolean;
  solo: boolean;
  synth?: SynthParams;
  fm?: FmParams;
  drums?: DrumParams;
  soundfont?: SoundFontParams;
  sampler?: SamplerParams;
}

export interface Note {
  id: string;
  midi: number;           // 0 - 127 (C4 = 60)
  beat: number;           // start position in beats (quarter notes), 0-indexed
  duration: number;       // length in beats
  velocity: number;       // 0 - 1 (default 0.8)
  pan?: number;           // -1 to +1 optional per-note pan
  slide?: boolean;        // FL Studio pitch-slide note!
  finePitch?: number;     // cents (-100..+100)
}

export interface Pattern {
  id: string;
  name: string;
  color: string;
  lengthBeats: number;    // e.g. 16 = 4 bars in 4/4
  channelNotes: Record<string, Note[]>; // channelId -> Note[]
}

export interface PlaylistClip {
  id: string;
  patternId: string;
  trackIndex: number;     // 0 - 11
  startBeat: number;      // beat position on song timeline
  durationBeats: number;  // clip length (loops pattern if > pattern.lengthBeats)
  offsetBeats?: number;
  color?: string;
}

export type AutomationTargetType =
  | 'mixer_volume'
  | 'mixer_pan'
  | 'mixer_reverb'
  | 'mixer_delay'
  | 'mixer_filter'
  | 'synth_cutoff'
  | 'bpm';

export interface AutomationPoint {
  beat: number;           // relative to clip startBeat
  value: number;          // normalized 0..1
}

export interface AutomationClip {
  id: string;
  name: string;
  color: string;
  targetType: AutomationTargetType;
  targetId: string;       // mixerTrackId as string ("0".."16") or channelId or "master"
  trackIndex: number;     // playlist lane 0..11
  startBeat: number;
  durationBeats: number;
  points: AutomationPoint[];
}

export interface PlaylistMarker {
  id: string;
  beat: number;
  name: string;
  color: string;
}

export interface AudioClip {
  id: string;
  name: string;
  sampleFile: string;     // filename in samples/
  trackIndex: number;     // playlist lane 0..11
  startBeat: number;
  durationBeats: number;
  offsetSec?: number;
  gain: number;           // 0..1.5
  pitchSemitones?: number;// -12..+12
  mixerTrackId: number;   // 0..16
  color: string;
}

export interface PlaylistTrack {
  index: number;
  name: string;
  mute: boolean;
  solo: boolean;
  color: string;
}

export interface MixerEffects {
  eqEnabled: boolean;
  eqLowGain: number;      // dB -12 to +12 (120Hz)
  eqMidGain: number;      // dB -12 to +12 (1000Hz)
  eqHighGain: number;     // dB -12 to +12 (6500Hz)
  filterEnabled: boolean;
  filterType: 'lowpass' | 'highpass';
  filterCutoff: number;   // Hz 40 - 18000
  filterResonance: number;// Q 0.5 - 12
  compEnabled: boolean;
  compThreshold: number;  // dB -48 to 0
  compRatio: number;      // 1 to 20
  driveEnabled: boolean;
  driveAmount: number;    // 0 - 1
  delayEnabled: boolean;
  delayBeats: number;     // e.g. 0.5, 0.75, 0.375
  delayFeedback: number;  // 0 - 0.85
  delayMix: number;       // 0 - 1
  reverbEnabled: boolean;
  reverbDecay: number;    // seconds 0.3 - 6
  reverbMix: number;      // 0 - 1
  chorusEnabled: boolean;
  chorusMix: number;      // 0 - 1
  stereoWidth: number;    // -1 (mono) .. 0 (normal) .. +1 (wide)
  sidechainEnabled: boolean;
  sidechainDepth: number; // 0 - 0.95 rhythmic pumping depth
  sidechainRateBeats: number; // default 1 (every quarter note / kick)
}

export interface MixerTrack {
  id: number;             // 0 = Master, 1..16 = Inserts
  name: string;
  color: string;
  volume: number;         // 0 - 1.25 (default 0.85)
  pan: number;            // -1 to +1
  mute: boolean;
  solo: boolean;
  effects: MixerEffects;
}

export type ScaleName =
  | 'major'
  | 'minor'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'harmonicMinor'
  | 'melodicMinor'
  | 'pentatonicMajor'
  | 'pentatonicMinor'
  | 'blues';

export interface Project {
  id: string;
  name: string;
  bpm: number;
  timeSignature: [number, number];
  key: string;            // e.g. "C", "F#", "Bb"
  scale: ScaleName;
  swing: number;          // 0 - 0.5
  channels: Channel[];
  patterns: Pattern[];
  playlistTracks: PlaylistTrack[];
  playlistClips: PlaylistClip[];
  audioClips: AudioClip[];
  automationClips: AutomationClip[];
  playlistMarkers: PlaylistMarker[];
  mixer: MixerTrack[];
  activePatternId: string;
  activeChannelId: string;
  version: number;
  updatedAt: string;
}

export type PlaybackMode = 'pattern' | 'song';

export interface TransportState {
  isPlaying: boolean;
  mode: PlaybackMode;
  currentBeat: number;
  loopEnabled: boolean;
  loopStartBeat: number;
  loopEndBeat: number;
  metronome: boolean;
}

export interface SelectionContext {
  activeView: 'channel-rack' | 'piano-roll' | 'playlist' | 'mixer' | 'synth';
  selectedPatternId: string;
  selectedChannelId: string;
  selectedNoteIds: string[];
  selectedClipIds: string[];
  selectedBarRange: [number, number] | null; // 1-indexed bars [startBar, endBar]
  userComment: string;
  updatedAt: string;
}

export interface AiActivity {
  id: string;
  timestamp: string;
  source: string;
  action: string;
  summary: string;
  highlight?: {
    channelId?: string;
    patternId?: string;
    noteIds?: string[];
    clipIds?: string[];
    audioClipId?: string;
    automationClipId?: string;
    mixerTrackId?: number;
  };
}

export interface SoundFontCatalogItem {
  id: string;
  name: string;
  filename: string;
  license: string;
  cc0Strict: boolean;
  sizeApproxMB: number;
  description: string;
  category: 'gm-complete' | 'piano' | 'guitar' | 'bass' | 'strings' | 'orchestral' | 'percussion';
  url: string;
  fallbackUrls?: string[];
  defaultProgram?: number;
  defaultBank?: number;
  recommended?: boolean;
}

export interface InstalledSoundFont {
  filename: string;
  sizeBytes: number;
  catalogId?: string;
  name: string;
  license?: string;
  cc0Strict?: boolean;
}

export interface InstalledSample {
  filename: string;
  sizeBytes: number;
  name: string;
}

export type WsServerMessage =
  | {
      type: 'init';
      project: Project;
      transport: TransportState;
      selection: SelectionContext;
      activities: AiActivity[];
      installedSoundFonts: InstalledSoundFont[];
      installedSamples: InstalledSample[];
    }
  | {
      type: 'project_updated';
      project: Project;
      activity?: AiActivity;
      origin?: string;
    }
  | {
      type: 'transport_updated';
      transport: TransportState;
      command?: 'play' | 'pause' | 'stop' | 'seek';
    }
  | {
      type: 'selection_updated';
      selection: SelectionContext;
    }
  | {
      type: 'soundfonts_updated';
      installedSoundFonts: InstalledSoundFont[];
    }
  | {
      type: 'samples_updated';
      installedSamples: InstalledSample[];
    }
  | {
      type: 'download_progress';
      catalogId: string;
      filename: string;
      receivedBytes: number;
      totalBytes: number;
      status: 'downloading' | 'done' | 'error';
      error?: string;
    };

export type WsClientMessage =
  | { type: 'update_project'; project: Project; summary?: string }
  | { type: 'update_transport'; transport: Partial<TransportState>; command?: 'play' | 'pause' | 'stop' | 'seek' }
  | { type: 'update_selection'; selection: Partial<SelectionContext> };
