import React, { useState } from 'react';
import { Library, Search, Upload } from 'lucide-react';
import type {
  AdsrEnvelope,
  Channel,
  DrumKitId,
  DrumPadOverride,
  DrumParams,
  FilterType,
  FmParams,
  InstalledSample,
  InstalledSoundFont,
  LfoTarget,
  ModelerParams,
  OscWaveform,
  Project,
  SamplerParams,
  SynthParams,
  WavetableBankId,
  WavetableParams,
} from '../../shared/types.js';
import {
  DRUM_KIT_PRESETS,
  DRUM_MAP,
  FM_PRESETS,
  GM_FAMILIES,
  GM_INSTRUMENTS,
  SYNTH_PRESETS,
  WAVETABLE_PRESETS,
} from '../../shared/presets.js';
import { midiToNoteName } from '../../shared/theory.js';
import { Knob } from './Knob.js';
import { audioEngine } from '../audio/AudioEngine.js';
import { computeWavetablePreviewPoints } from '../audio/GravyWave.js';
import { inferNeuralHarmonicsPreview } from '../audio/GravyModeler.js';
import { LEARNED_INSTRUMENT_MODELS, LEARNED_MODEL_BY_ID } from '../../shared/learnedInstruments.js';

interface InstrumentRackProps {
  project: Project;
  installedSoundFonts: InstalledSoundFont[];
  installedSamples: InstalledSample[];
  onUpdateProject: (updater: (p: Project) => Project) => void;
  onOpenSoundFontModal: () => void;
}

const WHITE_KEYS = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84];
const BLACK_KEYS: Array<{ midi: number; leftPct: number }> = [
  { midi: 49, leftPct: 0.65 }, { midi: 51, leftPct: 1.65 },
  { midi: 54, leftPct: 3.65 }, { midi: 56, leftPct: 4.65 }, { midi: 58, leftPct: 5.65 },
  { midi: 61, leftPct: 7.65 }, { midi: 63, leftPct: 8.65 },
  { midi: 66, leftPct: 10.65 }, { midi: 68, leftPct: 11.65 }, { midi: 70, leftPct: 12.65 },
  { midi: 73, leftPct: 14.65 }, { midi: 75, leftPct: 15.65 },
  { midi: 78, leftPct: 17.65 }, { midi: 80, leftPct: 18.65 }, { midi: 82, leftPct: 19.65 },
];

export const InstrumentRack: React.FC<InstrumentRackProps> = ({
  project,
  installedSoundFonts,
  installedSamples,
  onUpdateProject,
  onOpenSoundFontModal,
}) => {
  const [gmSearch, setGmSearch] = useState('');
  const [gmFamily, setGmFamily] = useState<string>('All');
  const [modelerCategory, setModelerCategory] = useState<string>('all');
  const [selectedPadMidi, setSelectedPadMidi] = useState<number>(36);
  const [uploadingSample, setUploadingSample] = useState(false);
  const [pressedMidi, setPressedMidi] = useState<number | null>(null);
  const [activePadHit, setActivePadHit] = useState<number | null>(null);

  const channel: Channel | undefined =
    project.channels.find((c) => c.id === project.activeChannelId) || project.channels[0];

  if (!channel) {
    return (
      <div className="h-full flex items-center justify-center bg-[#141519] text-[#8c93a3] text-sm">
        Select or add a channel in the Channel Rack to customize its sound.
      </div>
    );
  }

  const patchChannel = (patch: Partial<Channel>) => {
    onUpdateProject((p) => ({
      ...p,
      channels: p.channels.map((c) => (c.id === channel.id ? { ...c, ...patch } : c)),
    }));
  };

  const patchSynth = (patch: Partial<SynthParams>) => {
    if (!channel.synth) return;
    patchChannel({ synth: { ...channel.synth, ...patch } });
  };

  const patchWavetable = (patch: Partial<WavetableParams>) => {
    if (!channel.wavetable) return;
    patchChannel({ wavetable: { ...channel.wavetable, ...patch } });
  };

  const patchModeler = (patch: Partial<ModelerParams>) => {
    if (!channel.modeler) return;
    patchChannel({ modeler: { ...channel.modeler, ...patch } });
  };

  const patchFm = (patch: Partial<FmParams>) => {
    if (!channel.fm) return;
    patchChannel({ fm: { ...channel.fm, ...patch } });
  };

  const patchDrums = (patch: Partial<DrumParams>) => {
    if (!channel.drums) return;
    patchChannel({ drums: { ...channel.drums, ...patch } });
  };

  const patchDrumPad = (midi: number, padPatch: Partial<DrumPadOverride>) => {
    if (!channel.drums) return;
    const prevMap = channel.drums.padOverrides || {};
    patchDrums({
      padOverrides: {
        ...prevMap,
        [midi]: { ...(prevMap[midi] || {}), ...padPatch },
      },
    });
  };

  const patchSampler = (patch: Partial<SamplerParams>) => {
    if (!channel.sampler) return;
    patchChannel({ sampler: { ...channel.sampler, ...patch } });
  };

  const handleSampleUpload = async (file: File) => {
    setUploadingSample(true);
    try {
      const buf = await file.arrayBuffer();
      const res = await fetch('/api/samples/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': file.name },
        body: buf,
      });
      const data = await res.json();
      if (res.ok && data.filename) {
        patchSampler({ sampleFile: data.filename, sampleName: file.name });
      }
    } finally {
      setUploadingSample(false);
    }
  };

  const playKey = (midi: number) => {
    setPressedMidi(midi);
    audioEngine.triggerPreviewNote(channel, midi, 0.88, 0.65);
    setTimeout(() => setPressedMidi((cur) => (cur === midi ? null : cur)), 200);
  };

  const sfStatus = audioEngine.soundfont.getStatus();
  const activePadMeta = DRUM_MAP.find((d) => d.midi === selectedPadMidi) || DRUM_MAP[0];
  const activePadOv = channel.drums?.padOverrides?.[selectedPadMidi] || {};

  return (
    <div className="flex flex-col h-full bg-[#131418] overflow-hidden">
      {/* Brushed Hardware Rack Selector Header */}
      <div className="px-4 py-2 daw-toolbar flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <span
            className="w-2.5 h-6 rounded-sm"
            style={{ backgroundColor: channel.color, boxShadow: `0 0 10px ${channel.color}88` }}
          />
          <select
            value={channel.id}
            onChange={(e) => onUpdateProject((p) => ({ ...p, activeChannelId: e.target.value }))}
            className="daw-select px-2.5 py-1 text-xs font-bold"
          >
            {project.channels.map((c) => (
              <option key={c.id} value={c.id}>{c.name} [{c.type.toUpperCase()}]</option>
            ))}
          </select>

          <input
            value={channel.name}
            onChange={(e) => patchChannel({ name: e.target.value })}
            className="daw-well rounded px-2.5 py-1 text-xs text-[#e4e7ec] w-44 focus:outline-none focus:border-[#ff9830]"
            placeholder="Rename instrument"
          />
        </div>

        <div className="daw-well px-2.5 py-1 rounded-md text-[11px] text-[#8c93a3]">
          Routed to <strong className="lcd-font lcd-amber ml-1">FX {channel.mixerTrackId || 'MASTER'}</strong>
        </div>
      </div>

      {/* Main Rack Faceplate */}
      <div className="flex-1 overflow-y-auto p-4">
        {channel.type === 'synth' && channel.synth && (
          <div className="max-w-5xl mx-auto space-y-3.5">
            <div className="daw-panel rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 relative overflow-hidden">
              <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-[#ffb74d] to-[#ff7b1c]" />
              <div className="pl-2">
                <div className="text-xs font-extrabold text-[#ffa23a] uppercase tracking-[0.12em]">
                  GravySynth — Analog / SuperSaw / 808 Engine
                </div>
                <div className="text-[11px] text-[#8c93a3] mt-0.5">
                  28 Genre Presets • 7-Voice Stereo Unison • Resonant Filter • FL Pitch Slides
                </div>
              </div>
              <select
                value={channel.synth.presetName}
                onChange={(e) => {
                  const preset = SYNTH_PRESETS[e.target.value];
                  if (preset) patchChannel({ synth: { ...preset } });
                }}
                className="daw-select px-3 py-1.5 text-xs font-bold"
              >
                {Object.keys(SYNTH_PRESETS).map((name) => (
                  <option key={name} value={name}>Preset: {name}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <HardwareModule title="Oscillator 1 & SuperSaw">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-[#7b8291]">Wave</span>
                  <select value={channel.synth.osc1Wave} onChange={(e) => patchSynth({ osc1Wave: e.target.value as OscWaveform })} className="daw-select px-2 py-1 text-xs">
                    {['supersaw', 'sawtooth', 'square', 'triangle', 'sine'].map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                </div>
                <div className="flex justify-around pt-1">
                  <Knob label="Gain" value={channel.synth.osc1Gain} min={0} max={1} defaultValue={0.8} displayValue={`${Math.round(channel.synth.osc1Gain * 100)}%`} onChange={(osc1Gain) => patchSynth({ osc1Gain })} />
                  <Knob label="Voices" value={channel.synth.unisonVoices} min={1} max={7} defaultValue={3} displayValue={`${Math.round(channel.synth.unisonVoices)}`} onChange={(v) => patchSynth({ unisonVoices: Math.round(v) })} />
                  <Knob label="Spread" value={channel.synth.unisonSpread} min={0} max={60} defaultValue={16} displayValue={`${Math.round(channel.synth.unisonSpread)}ct`} onChange={(unisonSpread) => patchSynth({ unisonSpread })} />
                </div>
              </HardwareModule>

              <HardwareModule title="Oscillator 2 + Sub & Noise">
                <div className="flex items-center justify-between mb-3">
                  <select value={channel.synth.osc2Wave} onChange={(e) => patchSynth({ osc2Wave: e.target.value as OscWaveform })} className="daw-select px-2 py-1 text-xs">
                    {['sawtooth', 'square', 'triangle', 'sine', 'supersaw'].map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                  <select value={channel.synth.osc2Octave} onChange={(e) => patchSynth({ osc2Octave: Number(e.target.value) })} className="daw-select px-2 py-1 text-xs">
                    {[-2, -1, 0, 1, 2].map((o) => <option key={o} value={o}>Oct {o >= 0 ? `+${o}` : o}</option>)}
                  </select>
                </div>
                <div className="flex justify-around pt-1">
                  <Knob label="Osc2" value={channel.synth.osc2Gain} min={0} max={1} defaultValue={0.4} displayValue={`${Math.round(channel.synth.osc2Gain * 100)}%`} onChange={(osc2Gain) => patchSynth({ osc2Gain })} />
                  <Knob label="Sub" value={channel.synth.subOscGain} min={0} max={1} defaultValue={0.2} color="#38bdf8" displayValue={`${Math.round(channel.synth.subOscGain * 100)}%`} onChange={(subOscGain) => patchSynth({ subOscGain })} />
                  <Knob label="Noise" value={channel.synth.noiseGain} min={0} max={0.4} defaultValue={0.02} color="#94a3b8" displayValue={`${Math.round(channel.synth.noiseGain * 250)}%`} onChange={(noiseGain) => patchSynth({ noiseGain })} />
                </div>
              </HardwareModule>

              <HardwareModule title="Resonant Filter">
                <div className="flex items-center justify-between mb-2">
                  <select value={channel.synth.filterType} onChange={(e) => patchSynth({ filterType: e.target.value as FilterType })} className="daw-select px-2 py-0.5 text-xs">
                    {['lowpass', 'highpass', 'bandpass', 'notch'].map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <span className="text-[10.5px] lcd-font lcd-mint font-bold">{Math.round(channel.synth.filterCutoff)} Hz</span>
                </div>
                <FilterCurveSvg cutoff={channel.synth.filterCutoff} resonance={channel.synth.filterResonance} type={channel.synth.filterType} />
                <div className="flex justify-around mt-2.5">
                  <Knob label="Cutoff" value={channel.synth.filterCutoff} min={60} max={16000} defaultValue={1600} color="#2ee6a6" displayValue={`${Math.round(channel.synth.filterCutoff)}`} onChange={(filterCutoff) => patchSynth({ filterCutoff })} />
                  <Knob label="Res" value={channel.synth.filterResonance} min={0.5} max={18} defaultValue={1.8} color="#2ee6a6" displayValue={channel.synth.filterResonance.toFixed(1)} onChange={(filterResonance) => patchSynth({ filterResonance })} />
                  <Knob label="Env" value={channel.synth.filterEnvAmount} min={-4000} max={10000} defaultValue={2500} bipolar color="#38bdf8" displayValue={`${Math.round(channel.synth.filterEnvAmount)}`} onChange={(filterEnvAmount) => patchSynth({ filterEnvAmount })} />
                  <Knob label="Drive" value={channel.synth.drive} min={0} max={1} defaultValue={0.15} color="#fb7185" displayValue={`${Math.round(channel.synth.drive * 100)}%`} onChange={(drive) => patchSynth({ drive })} />
                </div>
              </HardwareModule>

              <HardwareModule title="Amp Envelope (ADSR)">
                <AdsrCurveSvg env={channel.synth.ampEnv} color="#ff9830" />
                <div className="flex justify-around mt-2.5">
                  <Knob label="Atk" value={channel.synth.ampEnv.attack} min={0.002} max={2.5} defaultValue={0.01} displayValue={`${channel.synth.ampEnv.attack.toFixed(2)}s`} onChange={(attack) => patchSynth({ ampEnv: { ...channel.synth!.ampEnv, attack } })} />
                  <Knob label="Dec" value={channel.synth.ampEnv.decay} min={0.01} max={3} defaultValue={0.4} displayValue={`${channel.synth.ampEnv.decay.toFixed(2)}s`} onChange={(decay) => patchSynth({ ampEnv: { ...channel.synth!.ampEnv, decay } })} />
                  <Knob label="Sus" value={channel.synth.ampEnv.sustain} min={0} max={1} defaultValue={0.7} displayValue={`${Math.round(channel.synth.ampEnv.sustain * 100)}%`} onChange={(sustain) => patchSynth({ ampEnv: { ...channel.synth!.ampEnv, sustain } })} />
                  <Knob label="Rel" value={channel.synth.ampEnv.release} min={0.02} max={3.5} defaultValue={0.35} displayValue={`${channel.synth.ampEnv.release.toFixed(2)}s`} onChange={(release) => patchSynth({ ampEnv: { ...channel.synth!.ampEnv, release } })} />
                </div>
              </HardwareModule>

              <HardwareModule title="Filter Envelope (ADSR)">
                <AdsrCurveSvg env={channel.synth.filterEnv} color="#2ee6a6" />
                <div className="flex justify-around mt-2.5">
                  <Knob label="Atk" value={channel.synth.filterEnv.attack} min={0.002} max={2.5} defaultValue={0.01} color="#2ee6a6" displayValue={`${channel.synth.filterEnv.attack.toFixed(2)}s`} onChange={(attack) => patchSynth({ filterEnv: { ...channel.synth!.filterEnv, attack } })} />
                  <Knob label="Dec" value={channel.synth.filterEnv.decay} min={0.01} max={3} defaultValue={0.4} color="#2ee6a6" displayValue={`${channel.synth.filterEnv.decay.toFixed(2)}s`} onChange={(decay) => patchSynth({ filterEnv: { ...channel.synth!.filterEnv, decay } })} />
                  <Knob label="Sus" value={channel.synth.filterEnv.sustain} min={0} max={1} defaultValue={0.3} color="#2ee6a6" displayValue={`${Math.round(channel.synth.filterEnv.sustain * 100)}%`} onChange={(sustain) => patchSynth({ filterEnv: { ...channel.synth!.filterEnv, sustain } })} />
                  <Knob label="Rel" value={channel.synth.filterEnv.release} min={0.02} max={3} defaultValue={0.3} color="#2ee6a6" displayValue={`${channel.synth.filterEnv.release.toFixed(2)}s`} onChange={(release) => patchSynth({ filterEnv: { ...channel.synth!.filterEnv, release } })} />
                </div>
              </HardwareModule>

              <HardwareModule title="Modulation LFO">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-[#7b8291]">Target</span>
                  <select value={channel.synth.lfoTarget} onChange={(e) => patchSynth({ lfoTarget: e.target.value as LfoTarget })} className="daw-select px-2 py-1 text-xs">
                    {['none', 'filter', 'pitch', 'amp'].map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="flex justify-around mt-6">
                  <Knob label="Rate" value={channel.synth.lfoRate} min={0.1} max={16} defaultValue={2} color="#c084fc" displayValue={`${channel.synth.lfoRate.toFixed(1)}Hz`} onChange={(lfoRate) => patchSynth({ lfoRate })} />
                  <Knob label="Depth" value={channel.synth.lfoDepth} min={0} max={1} defaultValue={0.1} color="#c084fc" displayValue={`${Math.round(channel.synth.lfoDepth * 100)}%`} onChange={(lfoDepth) => patchSynth({ lfoDepth })} />
                </div>
              </HardwareModule>
            </div>
          </div>
        )}

        {channel.type === 'wavetable' && channel.wavetable && (
          <div className="max-w-5xl mx-auto space-y-3.5">
            <div className="daw-panel rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 relative overflow-hidden">
              <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-[#f472b6] to-[#a855f7]" />
              <div className="pl-2">
                <div className="text-xs font-extrabold text-[#f472b6] uppercase tracking-[0.12em]">
                  GravyWave — Serum / Vital-Style Morphing Wavetable Synth
                </div>
                <div className="text-[11px] text-[#8c93a3] mt-0.5">
                  8 Harmonic Wavetable Banks • Real-Time LFO Morph • FM Crunch • 7-Voice Unison • FL Slides
                </div>
              </div>
              <select
                value={channel.wavetable.presetName}
                onChange={(e) => {
                  const preset = WAVETABLE_PRESETS[e.target.value];
                  if (preset) patchChannel({ wavetable: { ...preset } });
                }}
                className="daw-select px-3 py-1.5 text-xs font-bold"
              >
                {Object.keys(WAVETABLE_PRESETS).map((name) => (
                  <option key={name} value={name}>Preset: {name}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <HardwareModule title="Wavetable Oscillator & Morph">
                <div className="flex items-center justify-between mb-2">
                  <select
                    value={channel.wavetable.bank}
                    onChange={(e) => patchWavetable({ bank: e.target.value as WavetableBankId })}
                    className="daw-select px-2 py-0.5 text-xs font-bold"
                  >
                    {(['digital', 'growl', 'vocalFormant', 'acid', 'glass', 'reese', 'organHarmonic', 'cyberBrass'] as WavetableBankId[]).map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                  <span className="text-[10px] lcd-font text-[#f472b6]">POS {Math.round(channel.wavetable.position * 100)}%</span>
                </div>
                <WavetablePreviewSvg bank={channel.wavetable.bank} pos={channel.wavetable.position} />
                <div className="flex justify-around mt-2.5">
                  <Knob label="Pos" value={channel.wavetable.position} min={0} max={1} defaultValue={0.5} color="#f472b6" displayValue={`${Math.round(channel.wavetable.position * 100)}%`} onChange={(position) => patchWavetable({ position })} />
                  <Knob label="LFO Hz" value={channel.wavetable.morphLfoRate} min={0.05} max={12} defaultValue={1.5} color="#c084fc" displayValue={`${channel.wavetable.morphLfoRate.toFixed(1)}Hz`} onChange={(morphLfoRate) => patchWavetable({ morphLfoRate })} />
                  <Knob label="Morph" value={channel.wavetable.morphLfoDepth} min={0} max={1} defaultValue={0.4} color="#c084fc" displayValue={`${Math.round(channel.wavetable.morphLfoDepth * 100)}%`} onChange={(morphLfoDepth) => patchWavetable({ morphLfoDepth })} />
                </div>
              </HardwareModule>

              <HardwareModule title="FM Crunch, Sub & Unison">
                <div className="flex justify-around mt-3">
                  <Knob label="FM" value={channel.wavetable.fmAmount} min={0} max={1} defaultValue={0.15} color="#fb7185" displayValue={`${Math.round(channel.wavetable.fmAmount * 100)}%`} onChange={(fmAmount) => patchWavetable({ fmAmount })} />
                  <Knob label="Sub" value={channel.wavetable.subGain} min={0} max={1} defaultValue={0.3} color="#38bdf8" displayValue={`${Math.round(channel.wavetable.subGain * 100)}%`} onChange={(subGain) => patchWavetable({ subGain })} />
                  <Knob label="Voices" value={channel.wavetable.unisonVoices} min={1} max={7} defaultValue={3} displayValue={`${Math.round(channel.wavetable.unisonVoices)}`} onChange={(v) => patchWavetable({ unisonVoices: Math.round(v) })} />
                  <Knob label="Spread" value={channel.wavetable.unisonSpread} min={0} max={60} defaultValue={22} displayValue={`${Math.round(channel.wavetable.unisonSpread)}ct`} onChange={(unisonSpread) => patchWavetable({ unisonSpread })} />
                </div>
              </HardwareModule>

              <HardwareModule title="Resonant Filter & Drive">
                <div className="flex items-center justify-between mb-2">
                  <select value={channel.wavetable.filterType} onChange={(e) => patchWavetable({ filterType: e.target.value as FilterType })} className="daw-select px-2 py-0.5 text-xs">
                    {['lowpass', 'highpass', 'bandpass', 'notch'].map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <span className="text-[10.5px] lcd-font lcd-mint font-bold">{Math.round(channel.wavetable.filterCutoff)} Hz</span>
                </div>
                <FilterCurveSvg cutoff={channel.wavetable.filterCutoff} resonance={channel.wavetable.filterResonance} type={channel.wavetable.filterType} />
                <div className="flex justify-around mt-2.5">
                  <Knob label="Cutoff" value={channel.wavetable.filterCutoff} min={60} max={16000} defaultValue={1200} color="#2ee6a6" displayValue={`${Math.round(channel.wavetable.filterCutoff)}`} onChange={(filterCutoff) => patchWavetable({ filterCutoff })} />
                  <Knob label="Res" value={channel.wavetable.filterResonance} min={0.5} max={18} defaultValue={2.5} color="#2ee6a6" displayValue={channel.wavetable.filterResonance.toFixed(1)} onChange={(filterResonance) => patchWavetable({ filterResonance })} />
                  <Knob label="Env" value={channel.wavetable.filterEnvAmount} min={-4000} max={10000} defaultValue={2500} bipolar color="#38bdf8" displayValue={`${Math.round(channel.wavetable.filterEnvAmount)}`} onChange={(filterEnvAmount) => patchWavetable({ filterEnvAmount })} />
                  <Knob label="Drive" value={channel.wavetable.drive} min={0} max={1} defaultValue={0.3} color="#fb7185" displayValue={`${Math.round(channel.wavetable.drive * 100)}%`} onChange={(drive) => patchWavetable({ drive })} />
                </div>
              </HardwareModule>

              <HardwareModule title="Amp Envelope">
                <AdsrCurveSvg env={channel.wavetable.ampEnv} color="#f472b6" />
                <div className="flex justify-around mt-2.5">
                  <Knob label="Atk" value={channel.wavetable.ampEnv.attack} min={0.002} max={2.5} defaultValue={0.01} color="#f472b6" displayValue={`${channel.wavetable.ampEnv.attack.toFixed(2)}s`} onChange={(attack) => patchWavetable({ ampEnv: { ...channel.wavetable!.ampEnv, attack } })} />
                  <Knob label="Dec" value={channel.wavetable.ampEnv.decay} min={0.01} max={3} defaultValue={0.3} color="#f472b6" displayValue={`${channel.wavetable.ampEnv.decay.toFixed(2)}s`} onChange={(decay) => patchWavetable({ ampEnv: { ...channel.wavetable!.ampEnv, decay } })} />
                  <Knob label="Sus" value={channel.wavetable.ampEnv.sustain} min={0} max={1} defaultValue={0.8} color="#f472b6" displayValue={`${Math.round(channel.wavetable.ampEnv.sustain * 100)}%`} onChange={(sustain) => patchWavetable({ ampEnv: { ...channel.wavetable!.ampEnv, sustain } })} />
                  <Knob label="Rel" value={channel.wavetable.ampEnv.release} min={0.02} max={3.5} defaultValue={0.25} color="#f472b6" displayValue={`${channel.wavetable.ampEnv.release.toFixed(2)}s`} onChange={(release) => patchWavetable({ ampEnv: { ...channel.wavetable!.ampEnv, release } })} />
                </div>
              </HardwareModule>

              <HardwareModule title="Filter Envelope">
                <AdsrCurveSvg env={channel.wavetable.filterEnv} color="#2ee6a6" />
                <div className="flex justify-around mt-2.5">
                  <Knob label="Atk" value={channel.wavetable.filterEnv.attack} min={0.002} max={2.5} defaultValue={0.02} color="#2ee6a6" displayValue={`${channel.wavetable.filterEnv.attack.toFixed(2)}s`} onChange={(attack) => patchWavetable({ filterEnv: { ...channel.wavetable!.filterEnv, attack } })} />
                  <Knob label="Dec" value={channel.wavetable.filterEnv.decay} min={0.01} max={3} defaultValue={0.3} color="#2ee6a6" displayValue={`${channel.wavetable.filterEnv.decay.toFixed(2)}s`} onChange={(decay) => patchWavetable({ filterEnv: { ...channel.wavetable!.filterEnv, decay } })} />
                  <Knob label="Sus" value={channel.wavetable.filterEnv.sustain} min={0} max={1} defaultValue={0.4} color="#2ee6a6" displayValue={`${Math.round(channel.wavetable.filterEnv.sustain * 100)}%`} onChange={(sustain) => patchWavetable({ filterEnv: { ...channel.wavetable!.filterEnv, sustain } })} />
                  <Knob label="Rel" value={channel.wavetable.filterEnv.release} min={0.02} max={3.5} defaultValue={0.25} color="#2ee6a6" displayValue={`${channel.wavetable.filterEnv.release.toFixed(2)}s`} onChange={(release) => patchWavetable({ filterEnv: { ...channel.wavetable!.filterEnv, release } })} />
                </div>
              </HardwareModule>
            </div>
          </div>
        )}

        {channel.type === 'modeler' && channel.modeler && (
          <div className="max-w-5xl mx-auto space-y-3.5">
            <div className="daw-panel rounded-xl p-3.5 space-y-2.5 relative overflow-hidden">
              <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-[#34efb0] to-[#38bdf8]" />
              <div className="pl-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-[#34efb0] uppercase tracking-[0.12em]">
                    GravyModeler v4.0 — Neural DDSP + Physical Acoustic Synthesizer (Zero Sound Packs!)
                  </div>
                  <div className="text-[11px] text-[#8c93a3] mt-0.5">
                    Trained on NVIDIA RTX 5080 • {LEARNED_INSTRUMENT_MODELS.length} Studio Acoustic Instruments • 36 Harmonics • Live Neural Morphing
                  </div>
                </div>
                <select
                  value={channel.modeler.modelId}
                  onChange={(e) => {
                    const m = LEARNED_MODEL_BY_ID[e.target.value];
                    if (m) patchModeler({ modelId: m.id, presetName: m.name });
                  }}
                  className="daw-select px-3 py-1.5 text-xs font-bold"
                >
                  {LEARNED_INSTRUMENT_MODELS.filter((m) => modelerCategory === 'all' || m.category === modelerCategory).map((m) => (
                    <option key={m.id} value={m.id}>{m.name} [{m.category.toUpperCase()}]</option>
                  ))}
                </select>
              </div>
              <div className="pl-2 flex flex-wrap items-center gap-1">
                {(['all', 'piano', 'plucked', 'bass', 'strings', 'brass', 'woodwind', 'choir', 'organ', 'mallet'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setModelerCategory(cat)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider transition ${
                      modelerCategory === cat
                        ? 'bg-[#34efb0] text-black shadow-[0_0_8px_rgba(52,239,176,0.4)]'
                        : 'daw-well text-[#8c93a3] hover:text-white'
                    }`}
                  >
                    {cat === 'all' ? `All (${LEARNED_INSTRUMENT_MODELS.length})` : cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <HardwareModule title="Neural 36-Harmonic DNA Spectrum">
                <NeuralSpectrumSvg
                  modelId={channel.modeler.modelId}
                  morphModelId={channel.modeler.morphModelId}
                  morphAmount={channel.modeler.morphAmount}
                />
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#7b8291]">Morph With</span>
                  <select
                    value={channel.modeler.morphModelId || ''}
                    onChange={(e) => patchModeler({ morphModelId: e.target.value, morphAmount: e.target.value ? Math.max(0.35, channel.modeler!.morphAmount) : 0 })}
                    className="daw-select px-2 py-1 text-[11px] flex-1"
                  >
                    <option value="">None (Pure Model)</option>
                    {LEARNED_INSTRUMENT_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-around mt-2.5">
                  <Knob label="Morph" value={channel.modeler.morphAmount} min={0} max={1} defaultValue={0} color="#34efb0" displayValue={`${Math.round(channel.modeler.morphAmount * 100)}%`} onChange={(morphAmount) => patchModeler({ morphAmount })} />
                  <Knob label="Bright" value={channel.modeler.brightness} min={0.05} max={1} defaultValue={0.62} color="#38bdf8" displayValue={`${Math.round(channel.modeler.brightness * 100)}%`} onChange={(brightness) => patchModeler({ brightness })} />
                </div>
              </HardwareModule>

              <HardwareModule title="Physical Body & Articulation">
                <div className="flex justify-around mt-4">
                  <Knob label="Body" value={channel.modeler.bodyResonance} min={0} max={1.5} defaultValue={0.72} color="#ffa23a" displayValue={`${Math.round(channel.modeler.bodyResonance * 100)}%`} onChange={(bodyResonance) => patchModeler({ bodyResonance })} />
                  <Knob label="Attack" value={channel.modeler.attackTransient} min={0} max={1.5} defaultValue={0.65} color="#ff6b4a" displayValue={`${Math.round(channel.modeler.attackTransient * 100)}%`} onChange={(attackTransient) => patchModeler({ attackTransient })} />
                  <Knob label="Spread" value={channel.modeler.detuneSpread} min={0} max={2} defaultValue={1} color="#c084fc" displayValue={`${channel.modeler.detuneSpread.toFixed(1)}x`} onChange={(detuneSpread) => patchModeler({ detuneSpread })} />
                </div>
              </HardwareModule>

              <HardwareModule title="Expression, Vibrato & Tail">
                <div className="flex justify-around mt-4">
                  <Knob label="Vibrato" value={channel.modeler.vibratoScale} min={0} max={2} defaultValue={1} color="#f472b6" displayValue={`${channel.modeler.vibratoScale.toFixed(1)}x`} onChange={(vibratoScale) => patchModeler({ vibratoScale })} />
                  <Knob label="Release" value={channel.modeler.releaseScale} min={0.2} max={2.5} defaultValue={1} color="#2ee6a6" displayValue={`${channel.modeler.releaseScale.toFixed(1)}x`} onChange={(releaseScale) => patchModeler({ releaseScale })} />
                </div>
                <div className="mt-4 daw-well rounded px-2.5 py-1.5 text-[10px] text-[#8c93a3] flex items-center justify-between">
                  <span>Excitation: <strong className="text-[#e4e7ec] uppercase">{LEARNED_MODEL_BY_ID[channel.modeler.modelId]?.excitation}</strong></span>
                  <span className="lcd-font text-[#34efb0]">MAE {LEARNED_MODEL_BY_ID[channel.modeler.modelId]?.harmonicMae}</span>
                </div>
              </HardwareModule>
            </div>
          </div>
        )}

        {channel.type === 'fm' && channel.fm && (
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="daw-panel rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 relative overflow-hidden">
              <div className="absolute left-0 top-0 bottom-0 w-1 bg-[#c084fc]" />
              <div className="pl-2">
                <div className="text-xs font-extrabold text-[#c084fc] uppercase tracking-[0.12em]">GravyFM — Sytrus-Style FM Synthesizer</div>
                <div className="text-[11px] text-[#8c93a3] mt-0.5">14 Studio Presets • DX7 E-Pianos, Rhodes, House Bass, Vibraphone, Tubular Bells & FM Guitar</div>
              </div>
              <select
                value={channel.fm.presetName}
                onChange={(e) => {
                  const preset = FM_PRESETS[e.target.value];
                  if (preset) patchChannel({ fm: { ...preset } });
                }}
                className="daw-select px-3 py-1.5 text-xs font-bold"
              >
                {Object.keys(FM_PRESETS).map((name) => <option key={name} value={name}>Preset: {name}</option>)}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <HardwareModule title="Operator 1 (Primary Mod)">
                <div className="flex justify-around mt-4">
                  <Knob label="Ratio" value={channel.fm.mod1Ratio} min={0.5} max={16} defaultValue={2} color="#38bdf8" displayValue={channel.fm.mod1Ratio.toFixed(1)} onChange={(mod1Ratio) => patchFm({ mod1Ratio })} />
                  <Knob label="Index" value={channel.fm.mod1Index} min={0} max={900} defaultValue={200} color="#38bdf8" displayValue={`${Math.round(channel.fm.mod1Index)}`} onChange={(mod1Index) => patchFm({ mod1Index })} />
                  <Knob label="Decay" value={channel.fm.mod1Decay} min={0.02} max={3} defaultValue={0.5} color="#38bdf8" displayValue={`${channel.fm.mod1Decay.toFixed(2)}s`} onChange={(mod1Decay) => patchFm({ mod1Decay })} />
                </div>
              </HardwareModule>
              <HardwareModule title="Operator 2 (Harmonic Tine)">
                <div className="flex justify-around mt-4">
                  <Knob label="Ratio" value={channel.fm.mod2Ratio} min={0.5} max={16} defaultValue={7} color="#c084fc" displayValue={channel.fm.mod2Ratio.toFixed(1)} onChange={(mod2Ratio) => patchFm({ mod2Ratio })} />
                  <Knob label="Index" value={channel.fm.mod2Index} min={0} max={700} defaultValue={100} color="#c084fc" displayValue={`${Math.round(channel.fm.mod2Index)}`} onChange={(mod2Index) => patchFm({ mod2Index })} />
                  <Knob label="Cutoff" value={channel.fm.filterCutoff} min={500} max={18000} defaultValue={8000} color="#2ee6a6" displayValue={`${Math.round(channel.fm.filterCutoff)}Hz`} onChange={(filterCutoff) => patchFm({ filterCutoff })} />
                </div>
              </HardwareModule>
              <HardwareModule title="Amp Envelope">
                <AdsrCurveSvg env={channel.fm.ampEnv} color="#c084fc" />
                <div className="flex justify-around mt-2.5">
                  <Knob label="Atk" value={channel.fm.ampEnv.attack} min={0.002} max={1.5} defaultValue={0.005} displayValue={`${channel.fm.ampEnv.attack.toFixed(2)}s`} onChange={(attack) => patchFm({ ampEnv: { ...channel.fm!.ampEnv, attack } })} />
                  <Knob label="Dec" value={channel.fm.ampEnv.decay} min={0.05} max={3} defaultValue={1.2} displayValue={`${channel.fm.ampEnv.decay.toFixed(2)}s`} onChange={(decay) => patchFm({ ampEnv: { ...channel.fm!.ampEnv, decay } })} />
                  <Knob label="Sus" value={channel.fm.ampEnv.sustain} min={0} max={1} defaultValue={0.3} displayValue={`${Math.round(channel.fm.ampEnv.sustain * 100)}%`} onChange={(sustain) => patchFm({ ampEnv: { ...channel.fm!.ampEnv, sustain } })} />
                  <Knob label="Rel" value={channel.fm.ampEnv.release} min={0.05} max={2.5} defaultValue={0.5} displayValue={`${channel.fm.ampEnv.release.toFixed(2)}s`} onChange={(release) => patchFm({ ampEnv: { ...channel.fm!.ampEnv, release } })} />
                </div>
              </HardwareModule>
            </div>
          </div>
        )}

        {channel.type === 'drums' && channel.drums && (
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="daw-panel rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 relative overflow-hidden">
              <div className="absolute left-0 top-0 bottom-0 w-1 bg-[#ff6b4a]" />
              <div className="pl-2">
                <div className="text-xs font-extrabold text-[#ff6b4a] uppercase tracking-[0.12em]">GravyDrums — FPC 8-Kit Drum Machine</div>
                <div className="text-[11px] text-[#8c93a3] mt-0.5">Click any MPC pad to audition and tune individually</div>
              </div>
              <div className="flex flex-wrap gap-1 daw-well p-1 rounded-lg">
                {(['trap', 'tr808', 'tr909', 'house', 'boomBap', 'acoustic', 'lofi', 'dnb', 'rockMetal', 'jazzBrush', 'afrobeat', 'cinematicTaiko'] as DrumKitId[]).map((kit) => (
                  <button
                    key={kit}
                    onClick={() => patchChannel({ drums: { ...DRUM_KIT_PRESETS[kit], padOverrides: channel.drums?.padOverrides } })}
                    className={`px-2 py-1 rounded text-[10.5px] font-extrabold uppercase transition ${
                      channel.drums!.kit === kit
                        ? 'bg-[#ff6b4a] text-black shadow-[0_0_10px_rgba(255,107,74,0.45)]'
                        : 'text-[#8c93a3] hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {kit}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <HardwareModule title="Global Kit Tone & Dynamics">
                <div className="flex justify-around py-1">
                  <Knob label="Tune" value={channel.drums.tune} min={-12} max={12} defaultValue={0} bipolar displayValue={`${Math.round(channel.drums.tune)}st`} onChange={(tune) => patchDrums({ tune })} />
                  <Knob label="Punch" value={channel.drums.punch} min={0} max={1} defaultValue={0.8} displayValue={`${Math.round(channel.drums.punch * 100)}%`} onChange={(punch) => patchDrums({ punch })} />
                  <Knob label="Decay" value={channel.drums.decayScale} min={0.3} max={2} defaultValue={1} displayValue={`${channel.drums.decayScale.toFixed(2)}x`} onChange={(decayScale) => patchDrums({ decayScale })} />
                  <Knob label="Tone" value={channel.drums.tone} min={0} max={1} defaultValue={0.65} color="#38bdf8" displayValue={`${Math.round(channel.drums.tone * 100)}%`} onChange={(tone) => patchDrums({ tone })} />
                  <Knob label="Drive" value={channel.drums.drive} min={0} max={1} defaultValue={0.2} color="#fb7185" displayValue={`${Math.round(channel.drums.drive * 100)}%`} onChange={(drive) => patchDrums({ drive })} />
                </div>
              </HardwareModule>

              <HardwareModule title={`Selected Pad — ${activePadMeta.name} (MIDI ${activePadMeta.midi})`}>
                <div className="flex justify-around py-1">
                  <Knob label="Tune" value={activePadOv.tune ?? 0} min={-12} max={12} defaultValue={0} bipolar color="#2ee6a6" displayValue={`${Math.round(activePadOv.tune ?? 0)}st`} onChange={(tune) => patchDrumPad(selectedPadMidi, { tune })} />
                  <Knob label="Gain" value={activePadOv.gain ?? 1} min={0} max={1.5} defaultValue={1} color="#2ee6a6" displayValue={`${Math.round((activePadOv.gain ?? 1) * 100)}%`} onChange={(gain) => patchDrumPad(selectedPadMidi, { gain })} />
                  <Knob label="Pan" value={activePadOv.pan ?? 0} min={-1} max={1} defaultValue={0} bipolar color="#38bdf8" displayValue={`${Math.round((activePadOv.pan ?? 0) * 100)}`} onChange={(pan) => patchDrumPad(selectedPadMidi, { pan })} />
                  <Knob label="Decay" value={activePadOv.decay ?? 1} min={0.3} max={2} defaultValue={1} color="#ff9830" displayValue={`${(activePadOv.decay ?? 1).toFixed(2)}x`} onChange={(decay) => patchDrumPad(selectedPadMidi, { decay })} />
                </div>
              </HardwareModule>
            </div>

            {/* Tactile MPC-Style Illuminated Drum Pad Bank */}
            <div className="daw-well p-3 rounded-xl grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
              {DRUM_MAP.map((d) => {
                const isSel = selectedPadMidi === d.midi;
                const isHit = activePadHit === d.midi;
                return (
                  <button
                    key={d.midi}
                    onMouseDown={() => {
                      setSelectedPadMidi(d.midi);
                      setActivePadHit(d.midi);
                      audioEngine.triggerPreviewNote(channel, d.midi, 0.9, 0.5);
                      setTimeout(() => setActivePadHit((cur) => (cur === d.midi ? null : cur)), 160);
                    }}
                    className={`relative h-20 rounded-lg border flex flex-col items-center justify-center gap-1 transition-all select-none overflow-hidden ${
                      isHit
                        ? 'bg-gradient-to-b from-[#ff8a6b] to-[#ff5b36] border-[#ffcab8] text-black scale-[0.98] shadow-[0_0_20px_rgba(255,107,74,0.65)]'
                        : isSel
                        ? 'bg-gradient-to-b from-[#343945] to-[#262a33] border-[#ff6b4a] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_12px_rgba(255,107,74,0.22)]'
                        : 'bg-gradient-to-b from-[#292d37] to-[#1e2129] hover:brightness-110 border-[#393e4c] text-[#d6dbe5] shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_3px_6px_rgba(0,0,0,0.45)]'
                    }`}
                  >
                    <span
                      className={`absolute top-1.5 left-1.5 right-1.5 h-[2px] rounded-full ${
                        isHit ? 'bg-white' : isSel ? 'bg-[#ff6b4a] shadow-[0_0_6px_#ff6b4a]' : 'bg-white/10'
                      }`}
                    />
                    <span className="text-xs font-extrabold tracking-tight">{d.name}</span>
                    <span className="text-[9.5px] lcd-font opacity-60">MIDI {d.midi}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {channel.type === 'sampler' && channel.sampler && (
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="daw-panel rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 relative overflow-hidden">
              <div className="absolute left-0 top-0 bottom-0 w-1 bg-[#2ee6a6]" />
              <div className="pl-2">
                <div className="text-xs font-extrabold text-[#34efb0] uppercase tracking-[0.12em]">GravySampler — Chromatic WAV Player</div>
                <div className="text-[11px] text-[#8c93a3] mt-0.5">Play any CC0 .wav / .mp3 / .ogg sample chromatically with trim, loop, reverse & ADSR</div>
              </div>
              <div className="flex items-center gap-2">
                {installedSamples.length > 0 && (
                  <select value={channel.sampler.sampleFile} onChange={(e) => patchSampler({ sampleFile: e.target.value, sampleName: e.target.value })} className="daw-select px-2.5 py-1.5 text-xs">
                    <option value="">Select Sample...</option>
                    {installedSamples.map((s) => <option key={s.filename} value={s.filename}>{s.filename}</option>)}
                  </select>
                )}
                <label className="cursor-pointer flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-gradient-to-b from-[#45f5b9] to-[#1ec48b] hover:brightness-110 text-black font-extrabold text-xs">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingSample ? 'Uploading...' : 'Load WAV / MP3'}</span>
                  <input type="file" accept=".wav,.mp3,.ogg,.flac,.webm" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleSampleUpload(f); }} />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <HardwareModule title="Sample Playback & Trim">
                <div className="flex justify-around mb-3">
                  <Knob label="Root" value={channel.sampler.rootMidi} min={24} max={84} defaultValue={60} displayValue={midiToNoteName(channel.sampler.rootMidi)} onChange={(v) => patchSampler({ rootMidi: Math.round(v) })} />
                  <Knob label="Tune" value={channel.sampler.tune} min={-24} max={24} defaultValue={0} bipolar displayValue={`${Math.round(channel.sampler.tune)}st`} onChange={(tune) => patchSampler({ tune })} />
                  <Knob label="Start" value={channel.sampler.trimStart} min={0} max={0.9} defaultValue={0} color="#38bdf8" displayValue={`${Math.round(channel.sampler.trimStart * 100)}%`} onChange={(trimStart) => patchSampler({ trimStart })} />
                  <Knob label="End" value={channel.sampler.trimEnd} min={0.1} max={1} defaultValue={1} color="#38bdf8" displayValue={`${Math.round(channel.sampler.trimEnd * 100)}%`} onChange={(trimEnd) => patchSampler({ trimEnd })} />
                </div>
                <div className="flex items-center justify-center flex-wrap gap-3 pt-1">
                  <label className="flex items-center gap-1.5 text-xs text-[#cfd4de] cursor-pointer">
                    <input type="checkbox" checked={channel.sampler.loop} onChange={(e) => patchSampler({ loop: e.target.checked })} className="accent-[#2ee6a6]" /> Loop
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-[#cfd4de] cursor-pointer">
                    <input type="checkbox" checked={channel.sampler.reverse} onChange={(e) => patchSampler({ reverse: e.target.checked })} className="accent-[#ff9830]" /> Reverse
                  </label>
                  <button
                    onClick={() => {
                      const slices = Array.from({ length: 16 }, (_, i) => ({ midi: 48 + i, start: i / 16, end: (i + 1) / 16 }));
                      patchSampler({ sliceMode: !channel.sampler!.sliceMode, slices });
                    }}
                    className={`px-2 py-1 rounded text-[10px] font-extrabold border transition ${
                      channel.sampler.sliceMode
                        ? 'bg-[#2ee6a6]/20 border-[#2ee6a6] text-[#34efb0]'
                        : 'daw-btn text-[#cfd4de]'
                    }`}
                    title="Auto-slice WAV breakbeat into 16 playable MIDI keys (C3–D#4)"
                  >
                    {channel.sampler.sliceMode ? `Slicex ON (${channel.sampler.slices?.length || 16} chops)` : 'Auto-Slice 16 (Slicex)'}
                  </button>
                </div>
              </HardwareModule>

              <HardwareModule title="Filter & Amp Envelope">
                <AdsrCurveSvg env={channel.sampler.ampEnv} color="#2ee6a6" />
                <div className="flex justify-around mt-2.5">
                  <Knob label="Cutoff" value={channel.sampler.filterCutoff} min={100} max={18000} defaultValue={16000} color="#2ee6a6" displayValue={`${Math.round(channel.sampler.filterCutoff)}Hz`} onChange={(filterCutoff) => patchSampler({ filterCutoff })} />
                  <Knob label="Atk" value={channel.sampler.ampEnv.attack} min={0.002} max={1.5} defaultValue={0.004} displayValue={`${channel.sampler.ampEnv.attack.toFixed(2)}s`} onChange={(attack) => patchSampler({ ampEnv: { ...channel.sampler!.ampEnv, attack } })} />
                  <Knob label="Sus" value={channel.sampler.ampEnv.sustain} min={0} max={1} defaultValue={1} displayValue={`${Math.round(channel.sampler.ampEnv.sustain * 100)}%`} onChange={(sustain) => patchSampler({ ampEnv: { ...channel.sampler!.ampEnv, sustain } })} />
                  <Knob label="Rel" value={channel.sampler.ampEnv.release} min={0.02} max={2.5} defaultValue={0.2} displayValue={`${channel.sampler.ampEnv.release.toFixed(2)}s`} onChange={(release) => patchSampler({ ampEnv: { ...channel.sampler!.ampEnv, release } })} />
                </div>
              </HardwareModule>
            </div>
          </div>
        )}

        {channel.type === 'soundfont' && channel.soundfont && (
          <div className="max-w-5xl mx-auto space-y-4">
            <div className="daw-panel rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 relative overflow-hidden">
              <div className="absolute left-0 top-0 bottom-0 w-1 bg-[#38bdf8]" />
              <div className="pl-2">
                <div className="text-xs font-extrabold text-[#38bdf8] uppercase tracking-[0.12em]">
                  Multi-SoundFont2/3 Engine (CC0 + 128 GM)
                </div>
                <div className="text-[11px] text-[#8c93a3] mt-0.5">
                  Installed Banks:{' '}
                  <span className="text-[#34efb0] font-semibold">
                    {installedSoundFonts.length} ready ({sfStatus.loadedFiles.length} mounted live)
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {installedSoundFonts.length > 0 && (
                  <select
                    value={channel.soundfont.soundfontFile}
                    onChange={(e) => patchChannel({ soundfont: { ...channel.soundfont!, soundfontFile: e.target.value } })}
                    className="daw-select px-2.5 py-1.5 text-xs"
                  >
                    <option value="auto">Auto Best Studio Bank</option>
                    {installedSoundFonts.map((sf) => (
                      <option key={sf.filename} value={sf.filename}>
                        {sf.name} {sf.cc0Strict ? '[CC0]' : ''}
                      </option>
                    ))}
                  </select>
                )}
                <button onClick={onOpenSoundFontModal} className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-gradient-to-b from-[#55cbfc] to-[#239cd4] hover:brightness-110 text-black font-extrabold text-xs">
                  <Library className="w-3.5 h-3.5" /> <span>CC0 Library</span>
                </button>
              </div>
            </div>

            <div className="daw-panel rounded-xl p-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-[#6f7685] absolute left-2.5 top-2" />
                  <input
                    value={gmSearch}
                    onChange={(e) => setGmSearch(e.target.value)}
                    placeholder="Search all 128 General MIDI instruments..."
                    className="w-full daw-well rounded-md pl-8 pr-3 py-1.5 text-xs text-[#e4e7ec] focus:outline-none focus:border-[#38bdf8]"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {['All', ...GM_FAMILIES.map((f) => f.name)].map((fam) => (
                    <button
                      key={fam}
                      onClick={() => setGmFamily(fam)}
                      className={`px-2 py-1 rounded text-[10px] font-bold transition ${
                        gmFamily === fam ? 'bg-[#38bdf8] text-black' : 'daw-well text-[#8c93a3] hover:text-white'
                      }`}
                    >
                      {fam}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-[300px] overflow-y-auto pr-1">
                {GM_INSTRUMENTS.map((name, program) => {
                  const fam = GM_FAMILIES.find((f) => program >= f.start && program <= f.end);
                  if (gmFamily !== 'All' && fam?.name !== gmFamily) return null;
                  if (gmSearch && !name.toLowerCase().includes(gmSearch.toLowerCase())) return null;
                  const selected = channel.soundfont!.program === program;
                  return (
                    <button
                      key={program}
                      onClick={() => {
                        patchChannel({ name, soundfont: { ...channel.soundfont!, program, presetName: name } });
                        audioEngine.triggerPreviewNote({ ...channel, soundfont: { ...channel.soundfont!, program, presetName: name } }, 60, 0.85, 0.65);
                      }}
                      className={`text-left px-2.5 py-2 rounded-md border text-xs transition ${
                        selected
                          ? 'bg-[#38bdf8]/18 border-[#38bdf8] text-white font-bold shadow-[0_0_10px_rgba(56,189,248,0.2)]'
                          : 'bg-[#15171c] border-[#262a33] text-[#c6cbd6] hover:border-[#434a58] hover:text-white'
                      }`}
                    >
                      <span className="text-[10px] lcd-font text-[#636a78] mr-1.5">{String(program).padStart(3, '0')}</span>
                      <span className="truncate">{name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Weighted 2-Octave Hardware MIDI Controller Keyboard */}
      {channel.type !== 'drums' && (
        <div className="h-24 bg-gradient-to-b from-[#17191e] to-[#0f1014] border-t border-[#090a0d] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] px-4 py-2 shrink-0 flex items-center justify-center">
          <div className="relative h-full w-full max-w-4xl flex select-none rounded-b-md overflow-hidden shadow-[0_6px_18px_rgba(0,0,0,0.65)] border border-[#2c313b]">
            {WHITE_KEYS.map((midi) => {
              const isC = midi % 12 === 0;
              const active = pressedMidi === midi;
              return (
                <button
                  key={midi}
                  onMouseDown={() => playKey(midi)}
                  onMouseEnter={(e) => { if (e.buttons === 1) playKey(midi); }}
                  className={`flex-1 h-full border-r border-[#94a3b8]/70 last:border-r-0 flex items-end justify-center pb-1 text-[9px] font-extrabold transition ${
                    active
                      ? 'bg-gradient-to-b from-[#ffb454] to-[#ff8c24] text-black shadow-[inset_0_3px_6px_rgba(0,0,0,0.3)]'
                      : 'bg-gradient-to-b from-[#dde2ea] via-[#f4f6f9] to-[#ffffff] hover:brightness-105 text-[#475569] shadow-[inset_0_-3px_4px_rgba(0,0,0,0.12)]'
                  }`}
                >
                  {isC ? midiToNoteName(midi) : ''}
                </button>
              );
            })}
            {BLACK_KEYS.map(({ midi, leftPct }) => {
              const active = pressedMidi === midi;
              return (
                <button
                  key={midi}
                  onMouseDown={(e) => { e.stopPropagation(); playKey(midi); }}
                  onMouseEnter={(e) => { if (e.buttons === 1) { e.stopPropagation(); playKey(midi); } }}
                  style={{ left: `${(leftPct / WHITE_KEYS.length) * 100}%`, width: `${(0.68 / WHITE_KEYS.length) * 100}%` }}
                  className={`absolute top-0 h-[62%] rounded-b-[4px] border border-black z-10 shadow-[0_4px_8px_rgba(0,0,0,0.75)] transition ${
                    active
                      ? 'bg-gradient-to-b from-[#ffa944] to-[#e67617]'
                      : 'bg-gradient-to-b from-[#2f343f] via-[#17191f] to-[#0a0b0e] hover:from-[#3d4350]'
                  }`}
                  title={midiToNoteName(midi)}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const AdsrCurveSvg: React.FC<{ env: AdsrEnvelope; color: string }> = ({ env, color }) => {
  const w = 220;
  const h = 46;
  const aX = Math.min(w * 0.35, Math.max(8, (env.attack / 2.5) * w * 0.4));
  const dX = aX + Math.min(w * 0.3, Math.max(10, (env.decay / 3) * w * 0.35));
  const sY = h - 4 - Math.max(0, Math.min(1, env.sustain)) * (h - 10);
  const rStart = Math.max(dX + 18, w * 0.72);
  const rEnd = Math.min(w - 4, rStart + Math.max(10, (env.release / 3.5) * (w - rStart)));
  const path = `M 4 ${h - 4} L ${aX.toFixed(1)} 6 L ${dX.toFixed(1)} ${sY.toFixed(1)} L ${rStart.toFixed(1)} ${sY.toFixed(1)} L ${rEnd.toFixed(1)} ${h - 4}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-11 daw-well rounded-md">
      <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" />
      <path d={`${path} Z`} fill={color} fillOpacity={0.18} />
      <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
      <circle cx={aX} cy={6} r={2.3} fill={color} />
      <circle cx={dX} cy={sY} r={2.3} fill={color} />
      <circle cx={rStart} cy={sY} r={2.3} fill={color} />
    </svg>
  );
};

const FilterCurveSvg: React.FC<{ cutoff: number; resonance: number; type: FilterType }> = ({ cutoff, resonance, type }) => {
  const w = 220;
  const h = 46;
  const normX = Math.max(0.08, Math.min(0.92, Math.log10(Math.max(40, cutoff) / 40) / Math.log10(18000 / 40)));
  const cx = normX * w;
  const peakY = Math.max(4, 23 - Math.min(16, resonance * 1.1));
  let path = '';
  if (type === 'lowpass') {
    path = `M 0 23 L ${Math.max(0, cx - 18)} 23 Q ${cx - 4} ${peakY} ${cx + 4} 23 L ${Math.min(w, cx + 28)} ${h - 2} L ${w} ${h - 2}`;
  } else if (type === 'highpass') {
    path = `M 0 ${h - 2} L ${Math.max(0, cx - 28)} ${h - 2} L ${cx - 4} 23 Q ${cx + 4} ${peakY} ${Math.min(w, cx + 18)} 23 L ${w} 23`;
  } else {
    path = `M 0 ${h - 4} L ${Math.max(0, cx - 26)} ${h - 4} Q ${cx} ${peakY} ${Math.min(w, cx + 26)} ${h - 4} L ${w} ${h - 4}`;
  }
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-11 daw-well rounded-md">
      <line x1={0} y1={23} x2={w} y2={23} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
      <path d={`${path} L ${w} ${h} L 0 ${h} Z`} fill="#2ee6a6" fillOpacity={0.14} />
      <path d={path} fill="none" stroke="#2ee6a6" strokeWidth={2} />
    </svg>
  );
};

const WavetablePreviewSvg: React.FC<{ bank: WavetableBankId; pos: number }> = ({ bank, pos }) => {
  const w = 220;
  const h = 46;
  const pts = computeWavetablePreviewPoints(bank, pos, 88);
  const path = pts
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${((i / (pts.length - 1)) * w).toFixed(1)} ${(h / 2 - v * (h * 0.4)).toFixed(1)}`)
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-11 daw-well rounded-md">
      <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
      <path d={path} fill="none" stroke="#f472b6" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
};

const NeuralSpectrumSvg: React.FC<{ modelId: string; morphModelId?: string; morphAmount: number }> = ({
  modelId,
  morphModelId,
  morphAmount,
}) => {
  const w = 220;
  const h = 48;
  const bars = inferNeuralHarmonicsPreview(modelId, morphModelId, morphAmount, 60, 0.08);
  const bw = w / bars.length;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-12 daw-well rounded-md">
      {bars.map((v, i) => {
        const bh = Math.max(2, v * (h - 6));
        return (
          <rect
            key={i}
            x={i * bw + 1}
            y={h - bh - 2}
            width={Math.max(2, bw - 2)}
            height={bh}
            rx={1}
            fill={i < 4 ? '#34efb0' : i < 12 ? '#38bdf8' : '#c084fc'}
            fillOpacity={0.85}
          />
        );
      })}
    </svg>
  );
};

const HardwareModule: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="daw-panel rounded-xl p-3 relative">
    <div className="flex items-center justify-between mb-2.5 pb-1.5 border-b border-[#2b303a]">
      <span className="text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-[#9aa1b0]">{title}</span>
      <span className="w-1.5 h-1.5 rounded-full bg-[#363c48] shadow-[inset_0_1px_1px_rgba(0,0,0,0.9)]" />
    </div>
    {children}
  </div>
);
