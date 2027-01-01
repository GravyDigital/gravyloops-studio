import React, { useEffect, useRef, useState } from 'react';
import { Plus, Copy, Trash2, Music, Sliders, Volume2, VolumeX } from 'lucide-react';
import type { AiActivity, Channel, DrumKitId, InstrumentType, Note, Pattern, Project } from '../../shared/types.js';
import {
  CHANNEL_COLORS,
  createDefaultSamplerParams,
  DRUM_KIT_PRESETS,
  FM_PRESETS,
  GM_INSTRUMENTS,
  SYNTH_PRESETS,
  WAVETABLE_PRESETS,
} from '../../shared/presets.js';
import { LEARNED_INSTRUMENT_MODELS, LEARNED_MODEL_BY_ID } from '../../shared/learnedInstruments.js';
import { generateId } from '../../shared/theory.js';
import { Knob } from './Knob.js';
import { audioEngine } from '../audio/AudioEngine.js';
import { playheadStore } from '../audio/playheadStore.js';

interface ChannelRackProps {
  project: Project;
  isPlaying: boolean;
  highlight: AiActivity['highlight'] | null;
  installedSoundFonts: string[];
  installedSamples: string[];
  onUpdateProject: (updater: (p: Project) => Project) => void;
  onOpenPianoRoll: (channelId: string) => void;
  onOpenSynth: (channelId: string) => void;
  onSelectChannel: (channelId: string) => void;
}

export const ChannelRack: React.FC<ChannelRackProps> = ({
  project,
  isPlaying,
  highlight,
  installedSamples,
  onUpdateProject,
  onOpenPianoRoll,
  onOpenSynth,
  onSelectChannel,
}) => {
  const [showAddMenu, setShowAddMenu] = useState(false);
  const playheadRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const stepLedRef = useRef<HTMLDivElement | null>(null);

  const activePattern: Pattern =
    project.patterns.find((p) => p.id === project.activePatternId) || project.patterns[0];

  const stepsPerBeat = 4;
  const totalSteps = Math.min(32, Math.max(16, Math.round(activePattern.lengthBeats * stepsPerBeat)));

  useEffect(() => {
    return playheadStore.subscribeBeat((beat) => {
      const patLen = Math.max(1, activePattern.lengthBeats);
      const pct = ((beat % patLen) / patLen) * 100;
      for (const el of playheadRefs.current.values()) {
        el.style.left = `${pct}%`;
        el.style.opacity = isPlaying ? '1' : '0';
      }
      if (stepLedRef.current) {
        const stepIdx = Math.floor(beat * stepsPerBeat) % totalSteps;
        stepLedRef.current.style.left = `${(stepIdx / totalSteps) * 100}%`;
        stepLedRef.current.style.width = `${100 / totalSteps}%`;
        stepLedRef.current.style.opacity = isPlaying ? '1' : '0';
      }
    });
  }, [activePattern.lengthBeats, isPlaying, totalSteps]);

  const updateChannel = (channelId: string, patch: Partial<Channel>) => {
    onUpdateProject((p) => ({
      ...p,
      channels: p.channels.map((c) => (c.id === channelId ? { ...c, ...patch } : c)),
    }));
  };

  const toggleStep = (ch: Channel, stepIdx: number, removeOnly = false) => {
    const beat = stepIdx / stepsPerBeat;
    const defaultMidi = ch.type === 'drums' ? 36 : 60;
    onUpdateProject((p) => ({
      ...p,
      patterns: p.patterns.map((pat) => {
        if (pat.id !== activePattern.id) return pat;
        const notes = pat.channelNotes[ch.id] || [];
        const existingIdx = notes.findIndex((n) => Math.abs(n.beat - beat) < 0.04);
        let nextNotes: Note[];
        if (existingIdx >= 0) {
          nextNotes = notes.filter((_, i) => i !== existingIdx);
        } else if (removeOnly) {
          return pat;
        } else {
          const newNote: Note = {
            id: generateId('st'),
            midi: defaultMidi,
            beat,
            duration: 0.25,
            velocity: 0.85,
          };
          nextNotes = [...notes, newNote];
          audioEngine.triggerPreviewNote(ch, defaultMidi, 0.85, 0.25);
        }
        return {
          ...pat,
          channelNotes: { ...pat.channelNotes, [ch.id]: nextNotes },
        };
      }),
    }));
  };

  const addNewChannel = (type: InstrumentType, presetName?: string, gmProgram?: number) => {
    const id = generateId('ch');
    const idx = project.channels.length;
    const color = CHANNEL_COLORS[idx % CHANNEL_COLORS.length];
    const mixerTrackId = Math.min(16, idx + 1);

    const newCh: Channel = {
      id,
      name:
        presetName ||
        (type === 'soundfont' && gmProgram !== undefined
          ? GM_INSTRUMENTS[gmProgram]
          : type === 'sampler'
          ? 'GravySampler'
          : type === 'drums'
          ? 'Drum Kit'
          : type === 'fm'
          ? 'GravyFM Synth'
          : 'GravySynth'),
      color,
      type,
      mixerTrackId,
      volume: 0.8,
      pan: 0,
      mute: false,
      solo: false,
    };

    if (type === 'synth') {
      const key = presetName && SYNTH_PRESETS[presetName] ? presetName : 'SuperSaw Anthem';
      newCh.synth = { ...SYNTH_PRESETS[key] };
    } else if (type === 'wavetable') {
      const key = presetName && WAVETABLE_PRESETS[presetName] ? presetName : 'Dubstep Monster Growl';
      newCh.wavetable = { ...WAVETABLE_PRESETS[key] };
    } else if (type === 'modeler') {
      const m = (presetName && LEARNED_MODEL_BY_ID[presetName]) || LEARNED_INSTRUMENT_MODELS[0];
      newCh.name = m.name.replace(/\s*\(Neural[^)]*\)/i, '');
      newCh.modeler = {
        modelId: m.id,
        presetName: m.name,
        morphModelId: '',
        morphAmount: 0,
        brightness: 0.62,
        bodyResonance: 0.72,
        attackTransient: 0.65,
        vibratoScale: 1.0,
        releaseScale: 1.0,
        detuneSpread: 1.0,
      };
    } else if (type === 'fm') {
      const key = presetName && FM_PRESETS[presetName] ? presetName : 'DX7 Electric Piano';
      newCh.fm = { ...FM_PRESETS[key] };
    } else if (type === 'drums') {
      const kit = (presetName as DrumKitId) || 'trap';
      newCh.drums = { ...(DRUM_KIT_PRESETS[kit] || DRUM_KIT_PRESETS.trap) };
    } else if (type === 'soundfont') {
      const prog = gmProgram ?? 0;
      newCh.soundfont = {
        soundfontFile: 'auto',
        bank: 0,
        program: prog,
        presetName: GM_INSTRUMENTS[prog] || 'Acoustic Grand Piano',
      };
    } else if (type === 'sampler') {
      const firstSample = installedSamples[0] || '';
      newCh.sampler = createDefaultSamplerParams(firstSample, firstSample || 'Upload .wav sample');
    }

    onUpdateProject((p) => ({
      ...p,
      channels: [...p.channels, newCh],
      activeChannelId: id,
    }));
    setShowAddMenu(false);
  };

  const createNewPattern = () => {
    const id = generateId('pat');
    const num = project.patterns.length + 1;
    const pat: Pattern = {
      id,
      name: `Pattern ${num}`,
      color: CHANNEL_COLORS[(num - 1) % CHANNEL_COLORS.length],
      lengthBeats: 16,
      channelNotes: {},
    };
    onUpdateProject((p) => ({
      ...p,
      patterns: [...p.patterns, pat],
      activePatternId: id,
    }));
  };

  const cloneActivePattern = () => {
    const id = generateId('pat');
    const clonedNotes: Record<string, Note[]> = {};
    for (const [chId, list] of Object.entries(activePattern.channelNotes)) {
      clonedNotes[chId] = list.map((n) => ({ ...n, id: generateId('n') }));
    }
    const copy: Pattern = {
      id,
      name: `${activePattern.name} (Copy)`,
      color: CHANNEL_COLORS[project.patterns.length % CHANNEL_COLORS.length],
      lengthBeats: activePattern.lengthBeats,
      channelNotes: clonedNotes,
    };
    onUpdateProject((p) => ({
      ...p,
      patterns: [...p.patterns, copy],
      activePatternId: id,
    }));
  };

  return (
    <div className="flex flex-col h-full bg-[#141519] overflow-hidden">
      {/* Hardware Pattern Toolbar */}
      <div className="px-4 py-2 daw-toolbar flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-[0.12em] text-[#7b8291] font-extrabold">Pattern</span>
          <select
            value={activePattern.id}
            onChange={(e) => onUpdateProject((p) => ({ ...p, activePatternId: e.target.value }))}
            className="daw-select px-2.5 py-1 text-xs font-bold"
          >
            {project.patterns.map((pat) => (
              <option key={pat.id} value={pat.id}>
                {pat.name} ({pat.lengthBeats / 4} bars)
              </option>
            ))}
          </select>

          <button onClick={createNewPattern} className="daw-btn flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold text-[#e4e7ec]">
            <Plus className="w-3.5 h-3.5 text-[#ffa23a]" />
            <span>New</span>
          </button>

          <button onClick={cloneActivePattern} className="daw-btn flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold text-[#c6cbd6]">
            <Copy className="w-3.5 h-3.5" />
            <span>Clone</span>
          </button>

          <div className="w-px h-4 bg-[#2e333d] mx-1" />

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider font-bold text-[#7b8291]">Bars</span>
            <select
              value={activePattern.lengthBeats}
              onChange={(e) => {
                const len = Number(e.target.value);
                onUpdateProject((p) => ({
                  ...p,
                  patterns: p.patterns.map((pat) => (pat.id === activePattern.id ? { ...pat, lengthBeats: len } : pat)),
                }));
              }}
              className="daw-select px-2 py-1 text-xs"
            >
              {[4, 8, 16, 32, 64].map((b) => (
                <option key={b} value={b}>
                  {b / 4} {b === 4 ? 'Bar' : 'Bars'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 daw-well px-2.5 py-1 rounded-md text-xs">
            <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-[#7b8291]">Swing</span>
            <input
              type="range"
              min={0}
              max={0.5}
              step={0.01}
              value={project.swing}
              onChange={(e) => onUpdateProject((p) => ({ ...p, swing: Number(e.target.value) }))}
              className="daw-slider w-20"
            />
            <span className="lcd-font text-[10.5px] w-7 text-right text-[#ffa23a] font-bold">
              {Math.round(project.swing * 100)}%
            </span>
          </div>

          <div className="relative">
            <button
              onClick={() => setShowAddMenu((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-gradient-to-b from-[#ffa944] to-[#e67617] hover:brightness-110 text-black font-extrabold text-xs shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_2px_10px_rgba(255,152,48,0.28)] transition"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.6]" />
              <span>Add Instrument</span>
            </button>

            {showAddMenu && (
              <div className="absolute right-0 mt-1.5 w-[410px] daw-panel rounded-xl shadow-[0_20px_50px_rgba(0,0,0,0.85)] p-3 z-50 space-y-2.5 max-h-[70vh] overflow-y-auto">
                <div>
                  <div className="text-[9.5px] font-extrabold uppercase tracking-widest text-[#ffa23a] px-1.5 pb-1">
                    GravySynth — Analog • SuperSaw • 808 • World
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      'SuperSaw Anthem', 'UK Drill Slide 808', 'SpinZ Trap 808', 'Reese Bass',
                      'Phonk Cowbell Lead', 'M1 House Organ Bass', 'Blade Runner CS-80 Brass', 'Trance Gate Supersaw',
                      'Lush Cinema Pad', 'Hyperpop Detuned Lead', 'Pluck Arp', 'Koto Asian Pluck',
                      'Synth Flute', 'Cello Bow Solo',
                    ].map((p) => (
                      <button key={p} onClick={() => addNewChannel('synth', p)} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8 hover:text-white truncate transition">
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="border-t border-[#2d323c] pt-2">
                  <div className="text-[9.5px] font-extrabold uppercase tracking-widest text-[#34efb0] px-1.5 pb-1">
                    GravyModeler — {LEARNED_INSTRUMENT_MODELS.length} RTX 5080 Neural Acoustic Instruments (Zero Sound Packs!)
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      ['grand_piano', 'Yamaha Grand Piano'],
                      ['rhodes_ep', 'Fender Rhodes Mk1'],
                      ['concert_harp', 'Concert Harp'],
                      ['steel_guitar', 'Steel Acoustic Guitar'],
                      ['nylon_guitar', 'Spanish Nylon Guitar'],
                      ['electric_guitar_clean', 'Clean Strat Guitar'],
                      ['metal_distortion_guitar', 'Metal Distortion Guitar'],
                      ['electric_bass', 'Electric P-Bass'],
                      ['slap_bass', 'Funk Slap Bass'],
                      ['solo_violin', 'Solo Violin'],
                      ['solo_cello', 'Solo Cello'],
                      ['string_ensemble', 'Orchestral Strings'],
                      ['pizzicato_strings', 'Pizzicato Strings'],
                      ['french_horn', 'Heroic French Horn'],
                      ['brass_section', 'Symphonic Brass'],
                      ['tenor_sax', 'Tenor Saxophone'],
                      ['clarinet', 'Orchestral Clarinet'],
                      ['concert_flute', 'Concert Flute'],
                      ['choir_aahs', 'Cathedral Choir'],
                      ['pipe_organ', 'Cathedral Pipe Organ'],
                      ['marimba', 'Concert Marimba'],
                      ['sitar_world', 'Indian Sitar'],
                    ].map(([id, label]) => (
                      <button key={id} onClick={() => addNewChannel('modeler', id)} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8 hover:text-white truncate transition">
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="text-[10px] text-[#7b8291] px-1.5 pt-1">
                    All {LEARNED_INSTRUMENT_MODELS.length} models (piano, guitar, bass, strings, brass, reeds, choir, organ, mallets & world) selectable in Instrument tab!
                  </div>
                </div>
                <div className="border-t border-[#2d323c] pt-2">
                  <div className="text-[9.5px] font-extrabold uppercase tracking-widest text-[#f472b6] px-1.5 pb-1">
                    GravyWave — Serum-Style Wavetable Synth (EDM • Dubstep • Hyperpop)
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      'Dubstep Monster Growl', 'Neurofunk Reese', 'Hyperpop Formant Lead', 'Future Bass Supersaw',
                      'Acid 303 Squelch', 'Cyberpunk Brass Stab', 'Crystal Glass Pad', 'Riddim Metallic Bass',
                      'Plucked Bell Arp', 'Ambient Evolving Drone', 'Lo-Fi Tape Keys', 'Digital Chiptune Pulse',
                    ].map((p) => (
                      <button key={p} onClick={() => addNewChannel('wavetable', p)} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8 hover:text-white truncate transition">
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="border-t border-[#2d323c] pt-2">
                  <div className="text-[9.5px] font-extrabold uppercase tracking-widest text-[#c084fc] px-1.5 pb-1">
                    GravyFM • FPC 12-Kit Drums • DirectWave WAV & Slicer
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button onClick={() => addNewChannel('fm', 'DX7 Electric Piano')} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">DX7 E-Piano (FM)</button>
                    <button onClick={() => addNewChannel('fm', 'Lately House Bass')} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Lately House Bass (FM)</button>
                    <button onClick={() => addNewChannel('drums', 'trap')} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Trap / 808 Drums</button>
                    <button onClick={() => addNewChannel('drums', 'rockMetal')} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Rock / Metal Drums</button>
                    <button onClick={() => addNewChannel('drums', 'jazzBrush')} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Jazz Brush Drums</button>
                    <button onClick={() => addNewChannel('drums', 'afrobeat')} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Afrobeat Drums</button>
                    <button onClick={() => addNewChannel('drums', 'cinematicTaiko')} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Cinematic Taiko</button>
                    <button onClick={() => addNewChannel('sampler', 'GravySampler (WAV)')} className="text-left px-2 py-1.5 rounded text-xs text-[#34efb0] hover:bg-white/8 font-bold">WAV Sampler / Slicer</button>
                  </div>
                </div>
                <div className="border-t border-[#2d323c] pt-2">
                  <div className="text-[9.5px] font-extrabold uppercase tracking-widest text-[#38bdf8] px-1.5 pb-1">
                    CC0 & Studio SoundFont2/3 (All 128 GM)
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button onClick={() => addNewChannel('soundfont', 'Acoustic Grand Piano', 0)} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Grand Piano (CC0)</button>
                    <button onClick={() => addNewChannel('soundfont', 'Acoustic Guitar (Steel)', 25)} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Steel Guitar (SF2)</button>
                    <button onClick={() => addNewChannel('soundfont', 'Electric Bass (Finger)', 33)} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Electric Bass (SF2)</button>
                    <button onClick={() => addNewChannel('soundfont', 'String Ensemble 1', 48)} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Orchestral Strings</button>
                    <button onClick={() => addNewChannel('soundfont', 'Orchestral Harp', 46)} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Concert Harp (CC0)</button>
                    <button onClick={() => addNewChannel('soundfont', 'Tenor Sax', 66)} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Tenor Sax (CC0)</button>
                    <button onClick={() => addNewChannel('soundfont', 'Brass Section', 61)} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Brass Section (SF2)</button>
                    <button onClick={() => addNewChannel('soundfont', 'Choir Aahs', 52)} className="text-left px-2 py-1.5 rounded text-xs text-[#d6dbe5] hover:bg-white/8">Choir Aahs (SF2)</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Column Headers + Hardware Step Playhead Rail */}
      <div className="px-4 pt-2.5 pb-1.5 flex items-center gap-2.5 text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-[#636a78] shrink-0">
        <div className="w-7 text-center">M/S</div>
        <div className="w-[64px] text-center">Pan / Vol</div>
        <div className="w-11 text-center">FX</div>
        <div className="w-52">Channel Strip</div>
        <div className="flex-1 relative h-2.5 daw-well rounded-full overflow-hidden">
          <div
            ref={stepLedRef}
            className="absolute top-0 bottom-0 bg-gradient-to-r from-[#ff9830] to-[#ffbe55] rounded-full shadow-[0_0_10px_#ff9830] transition-opacity duration-150"
            style={{ opacity: 0, width: '6%' }}
          />
        </div>
        <div className="w-7" />
      </div>

      {/* Channel Strips */}
      <div className="flex-1 overflow-auto px-4 pb-5 space-y-1.5">
        {project.channels.length === 0 && (
          <div className="h-48 daw-well flex flex-col items-center justify-center rounded-xl text-[#8c93a3] text-sm">
            <p>No instruments yet. Click "Add Instrument" or ask Claude to cook up a track.</p>
          </div>
        )}

        {project.channels.map((ch) => {
          const notes = activePattern.channelNotes[ch.id] || [];
          const isSelected = project.activeChannelId === ch.id;
          const isAiLit = highlight?.channelId === ch.id;
          const uniquePitches = new Set(notes.map((n) => n.midi));
          const showMiniPiano = notes.length > 0 && (uniquePitches.size > 1 || ch.type !== 'drums');

          return (
            <div
              key={ch.id}
              onClick={() => onSelectChannel(ch.id)}
              className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg border transition ${
                isAiLit
                  ? 'ai-highlight-pulse bg-[#1b2421] border-[#2ee6a6]'
                  : isSelected
                  ? 'bg-gradient-to-b from-[#282c35] to-[#20232b] border-[#525a6c] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_3px_10px_rgba(0,0,0,0.45)]'
                  : 'daw-panel hover:border-[#424857]'
              }`}
            >
              {/* FL Hardware Mute LED & Solo */}
              <div className="flex flex-col items-center gap-1 shrink-0 w-7">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    updateChannel(ch.id, { mute: !ch.mute });
                  }}
                  className={`w-6 h-4 rounded-full flex items-center justify-center border transition ${
                    ch.mute
                      ? 'bg-[#0e1014] border-[#282c35] text-[#4c525f]'
                      : 'bg-[#17362b] border-[#2ee6a6]/60 text-[#34efb0] shadow-[0_0_9px_rgba(46,230,166,0.35)]'
                  }`}
                  title={ch.mute ? 'Unmute Channel' : 'Mute Channel'}
                >
                  {ch.mute ? <VolumeX className="w-2.5 h-2.5" /> : <Volume2 className="w-2.5 h-2.5" />}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    updateChannel(ch.id, { solo: !ch.solo });
                  }}
                  className={`w-6 h-4 rounded text-[9px] font-extrabold border transition ${
                    ch.solo
                      ? 'bg-[#ff9830] border-[#ffbd70] text-black shadow-[0_0_8px_rgba(255,152,48,0.5)]'
                      : 'bg-[#121418] border-[#292d37] text-[#636a78] hover:text-[#cfd4de]'
                  }`}
                  title="Solo Channel"
                >
                  S
                </button>
              </div>

              {/* Pan / Vol 3D Hardware Knobs */}
              <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                <Knob value={ch.pan} min={-1} max={1} defaultValue={0} size={30} bipolar color="#38bdf8" onChange={(pan) => updateChannel(ch.id, { pan })} />
                <Knob value={ch.volume} min={0} max={1.25} defaultValue={0.8} size={30} color={ch.color} onChange={(volume) => updateChannel(ch.id, { volume })} />
              </div>

              {/* Recessed LCD Mixer Routing Number */}
              <div onClick={(e) => e.stopPropagation()} className="flex flex-col items-center shrink-0">
                <select
                  value={ch.mixerTrackId}
                  onChange={(e) => updateChannel(ch.id, { mixerTrackId: Number(e.target.value) })}
                  className="daw-well rounded px-1 py-1 text-[11px] lcd-font lcd-amber font-bold w-11 text-center focus:outline-none cursor-pointer"
                  title="Route to Mixer Insert Track"
                >
                  <option value={0} className="bg-[#181a1f] text-[#e4e7ec]">M</option>
                  {Array.from({ length: 16 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n} className="bg-[#181a1f] text-[#e4e7ec]">{String(n).padStart(2, '0')}</option>
                  ))}
                </select>
              </div>

              {/* Iconic FL Channel Button */}
              <div className="w-52 shrink-0 flex items-center gap-1.5">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenSynth(ch.id);
                  }}
                  className="flex-1 text-left px-2.5 py-1.5 rounded-md bg-gradient-to-b from-[#323641] to-[#252831] hover:brightness-110 border border-[#424857] shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_1px_3px_rgba(0,0,0,0.45)] transition truncate relative overflow-hidden"
                >
                  <span
                    className="absolute left-0 top-0 bottom-0 w-1"
                    style={{ backgroundColor: ch.color, boxShadow: `0 0 8px ${ch.color}` }}
                  />
                  <div className="pl-1">
                    <div className="text-xs font-bold text-[#f1f3f7] truncate">{ch.name}</div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[8.5px] uppercase font-extrabold px-1 py-[1px] rounded bg-[#0e1014] border border-[#2d323c] text-[#9aa1b0] tracking-wider">
                        {ch.type === 'soundfont' ? 'SF2' : ch.type === 'sampler' ? 'WAV' : ch.type === 'wavetable' ? 'WT' : ch.type === 'modeler' ? 'NN' : ch.type}
                      </span>
                      <span className="text-[10px] text-[#8c93a3] truncate">
                        {ch.type === 'synth'
                          ? ch.synth?.presetName
                          : ch.type === 'wavetable'
                          ? ch.wavetable?.presetName
                          : ch.type === 'modeler'
                          ? ch.modeler?.presetName
                          : ch.type === 'fm'
                          ? ch.fm?.presetName
                          : ch.type === 'drums'
                          ? ch.drums?.kit.toUpperCase()
                          : ch.type === 'sampler'
                          ? ch.sampler?.sampleFile || 'No WAV'
                          : ch.soundfont?.presetName}
                      </span>
                    </div>
                  </div>
                </button>

                <div className="flex flex-col gap-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPianoRoll(ch.id);
                    }}
                    className="daw-btn p-1 rounded text-[#b8becb] hover:text-[#ffa23a]"
                    title="Open Piano Roll"
                  >
                    <Music className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenSynth(ch.id);
                    }}
                    className="daw-btn p-1 rounded text-[#b8becb] hover:text-[#38bdf8]"
                    title="Open Instrument Rack"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Step Sequencer Buttons OR Recessed Mini Piano Roll */}
              <div className="flex-1 min-w-[320px] overflow-x-auto">
                {showMiniPiano ? (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPianoRoll(ch.id);
                    }}
                    className="h-11 daw-well rounded-md relative overflow-hidden cursor-pointer hover:border-[#ff9830]/60 transition"
                    title="Click to edit in Piano Roll"
                  >
                    {Array.from({ length: Math.ceil(activePattern.lengthBeats) }, (_, b) => (
                      <div
                        key={b}
                        className={`absolute top-0 bottom-0 ${b % 4 === 0 ? 'border-l border-[#343946]' : 'border-l border-[#1c1f26]'}`}
                        style={{ left: `${(b / activePattern.lengthBeats) * 100}%` }}
                      />
                    ))}
                    {(() => {
                      const minMidi = Math.min(...notes.map((n) => n.midi)) - 2;
                      const maxMidi = Math.max(...notes.map((n) => n.midi)) + 2;
                      const span = Math.max(12, maxMidi - minMidi);
                      return notes.map((n) => (
                        <div
                          key={n.id}
                          className="absolute h-[4px] rounded-[1.5px] shadow-xs"
                          style={{
                            left: `${(n.beat / activePattern.lengthBeats) * 100}%`,
                            width: `${Math.max(1.0, (n.duration / activePattern.lengthBeats) * 100)}%`,
                            top: `${((maxMidi - n.midi) / span) * 78 + 7}%`,
                            backgroundColor: n.slide ? '#2ee6a6' : ch.color,
                            opacity: 0.65 + n.velocity * 0.35,
                          }}
                        />
                      ));
                    })()}
                    <div
                      ref={(el) => {
                        if (el) playheadRefs.current.set(ch.id, el);
                        else playheadRefs.current.delete(ch.id);
                      }}
                      className="absolute top-0 bottom-0 w-[2px] bg-[#ff9830] shadow-[0_0_8px_#ff9830] pointer-events-none"
                      style={{ left: '0%', opacity: 0 }}
                    />
                    <span className="absolute right-1.5 bottom-0.5 text-[9px] text-[#7b8291] lcd-font bg-[#0a0b0e]/85 px-1.5 rounded">
                      {notes.length} notes
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-[3px]">
                    {Array.from({ length: totalSteps }, (_, stepIdx) => {
                      const beat = stepIdx / stepsPerBeat;
                      const hasNote = notes.some((n) => Math.abs(n.beat - beat) < 0.04);
                      const isGroupB = Math.floor(stepIdx / 4) % 2 === 1;
                      const isBarGap = stepIdx > 0 && stepIdx % 4 === 0;
                      return (
                        <button
                          key={stepIdx}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleStep(ch, stepIdx);
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleStep(ch, stepIdx, true);
                          }}
                          className={`relative h-9 flex-1 min-w-[14px] rounded-[4px] border transition ${
                            isBarGap ? 'ml-[3px]' : ''
                          } ${
                            hasNote
                              ? 'border-white/45 shadow-[inset_0_1px_1px_rgba(255,255,255,0.5),0_0_8px_rgba(255,255,255,0.18)]'
                              : isGroupB
                              ? 'bg-gradient-to-b from-[#3b2933] to-[#2b1e25] border-[#4e3844] hover:brightness-120 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                              : 'bg-gradient-to-b from-[#2f333d] to-[#23262e] border-[#3d424f] hover:brightness-120 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                          }`}
                          style={hasNote ? { backgroundColor: ch.color } : undefined}
                        >
                          <span
                            className={`absolute left-1 right-1 bottom-1 h-[2.5px] rounded-full ${
                              hasNote ? 'bg-white/85' : 'bg-black/45'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateProject((p) => ({
                    ...p,
                    channels: p.channels.filter((x) => x.id !== ch.id),
                    activeChannelId:
                      p.activeChannelId === ch.id ? p.channels.find((x) => x.id !== ch.id)?.id || '' : p.activeChannelId,
                  }));
                }}
                className="p-1.5 rounded text-[#5f6675] hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0"
                title="Delete Channel"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
