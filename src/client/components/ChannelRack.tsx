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
} from '../../shared/presets.js';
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

  // Zero-re-render 60fps playhead sweep across all Channel Rack mini previews & step LED bar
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
    <div className="flex flex-col h-full bg-[#151a23] overflow-hidden">
      {/* Pattern Toolbar */}
      <div className="px-4 py-2.5 bg-gradient-to-b from-[#202634] to-[#1a202c] border-b border-[#2e384b] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Pattern</span>
          <select
            value={activePattern.id}
            onChange={(e) => onUpdateProject((p) => ({ ...p, activePatternId: e.target.value }))}
            className="bg-[#11151d] border border-[#343f56] rounded-md px-2.5 py-1 text-xs font-bold text-slate-100 focus:outline-none focus:border-[#ff8c32]"
          >
            {project.patterns.map((pat) => (
              <option key={pat.id} value={pat.id}>
                {pat.name} ({pat.lengthBeats / 4} bars)
              </option>
            ))}
          </select>

          <button onClick={createNewPattern} className="flex items-center gap-1 px-2 py-1 rounded bg-[#262e40] hover:bg-[#333e56] text-xs font-medium text-slate-200 transition">
            <Plus className="w-3.5 h-3.5 text-[#ff9f2e]" />
            <span>New</span>
          </button>

          <button onClick={cloneActivePattern} className="flex items-center gap-1 px-2 py-1 rounded bg-[#262e40] hover:bg-[#333e56] text-xs font-medium text-slate-200 transition">
            <Copy className="w-3.5 h-3.5" />
            <span>Clone</span>
          </button>

          <div className="flex items-center gap-1.5 ml-2">
            <span className="text-[11px] text-slate-400">Length:</span>
            <select
              value={activePattern.lengthBeats}
              onChange={(e) => {
                const len = Number(e.target.value);
                onUpdateProject((p) => ({
                  ...p,
                  patterns: p.patterns.map((pat) => (pat.id === activePattern.id ? { ...pat, lengthBeats: len } : pat)),
                }));
              }}
              className="bg-[#11151d] border border-[#343f56] rounded px-2 py-1 text-xs text-slate-200"
            >
              {[4, 8, 16, 32, 64].map((b) => (
                <option key={b} value={b}>
                  {b / 4} {b === 4 ? 'Bar' : 'Bars'} ({b} beats)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <span className="font-medium">Swing</span>
            <input
              type="range"
              min={0}
              max={0.5}
              step={0.01}
              value={project.swing}
              onChange={(e) => onUpdateProject((p) => ({ ...p, swing: Number(e.target.value) }))}
              className="w-20 accent-[#ff8c32]"
            />
            <span className="lcd-font text-[11px] w-8 text-slate-200">{Math.round(project.swing * 100)}%</span>
          </div>

          <div className="relative">
            <button
              onClick={() => setShowAddMenu((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-gradient-to-b from-[#ff9f43] to-[#ff7b1c] hover:brightness-110 text-black font-extrabold text-xs shadow-md shadow-orange-500/20 transition"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Add Instrument</span>
            </button>

            {showAddMenu && (
              <div className="absolute right-0 mt-1.5 w-[390px] bg-[#1c222e] border border-[#3b4760] rounded-xl shadow-2xl p-3 z-50 space-y-2.5 max-h-[70vh] overflow-y-auto">
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#ff9f2e] px-1.5 pb-1">
                    GravySynth (Analog • SuperSaw • 808 • World)
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      'SuperSaw Anthem', 'UK Drill Slide 808', 'SpinZ Trap 808', 'Reese Bass',
                      'Phonk Cowbell Lead', 'M1 House Organ Bass', 'Blade Runner CS-80 Brass', 'Trance Gate Supersaw',
                      'Lush Cinema Pad', 'Hyperpop Detuned Lead', 'Pluck Arp', 'Koto Asian Pluck',
                      'Synth Flute', 'Cello Bow Solo',
                    ].map((p) => (
                      <button key={p} onClick={() => addNewChannel('synth', p)} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346] truncate">
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="border-t border-[#2d374b] pt-2">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#c084fc] px-1.5 pb-1">
                    GravyFM (Sytrus) • FPC Drums • DirectWave WAV Sampler
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button onClick={() => addNewChannel('fm', 'DX7 Electric Piano')} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">DX7 E-Piano (FM)</button>
                    <button onClick={() => addNewChannel('fm', 'Lately House Bass')} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">Lately House Bass (FM)</button>
                    <button onClick={() => addNewChannel('fm', 'Tubular Bells')} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">Tubular Bells (FM)</button>
                    <button onClick={() => addNewChannel('fm', 'FM Clean Guitar')} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">FM Clean Guitar</button>
                    <button onClick={() => addNewChannel('drums', 'trap')} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">Trap / 808 Drums</button>
                    <button onClick={() => addNewChannel('drums', 'boomBap')} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">Boom-Bap Drums</button>
                    <button onClick={() => addNewChannel('drums', 'house')} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">House 909 Drums</button>
                    <button onClick={() => addNewChannel('sampler', 'GravySampler (WAV)')} className="text-left px-2 py-1.5 rounded text-xs text-[#2ee6a6] hover:bg-[#2a3346] font-bold">WAV Sample Player</button>
                  </div>
                </div>
                <div className="border-t border-[#2d374b] pt-2">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#38bdf8] px-1.5 pb-1">
                    CC0 & Studio SoundFont2/3 (All 128 GM Instruments)
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button onClick={() => addNewChannel('soundfont', 'Acoustic Grand Piano', 0)} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">Grand Piano (SF2)</button>
                    <button onClick={() => addNewChannel('soundfont', 'Acoustic Guitar (Steel)', 25)} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">Steel Guitar (SF2)</button>
                    <button onClick={() => addNewChannel('soundfont', 'Electric Bass (Finger)', 33)} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">Electric Bass (SF2)</button>
                    <button onClick={() => addNewChannel('soundfont', 'String Ensemble 1', 48)} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">Orchestral Strings</button>
                    <button onClick={() => addNewChannel('soundfont', 'Orchestral Harp', 46)} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">Concert Harp (CC0)</button>
                    <button onClick={() => addNewChannel('soundfont', 'Tenor Sax', 66)} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">Tenor Sax (CC0)</button>
                    <button onClick={() => addNewChannel('soundfont', 'Brass Section', 61)} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">Brass Section (SF2)</button>
                    <button onClick={() => addNewChannel('soundfont', 'Choir Aahs', 52)} className="text-left px-2 py-1.5 rounded text-xs text-slate-200 hover:bg-[#2a3346]">Choir Aahs (SF2)</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Column Headers + Live Step Playhead Track */}
      <div className="px-4 pt-2.5 pb-1 flex items-center gap-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
        <div className="w-6 text-center">M/S</div>
        <div className="w-[60px] text-center">Pan / Vol</div>
        <div className="w-11 text-center">FX</div>
        <div className="w-48">Instrument Channel</div>
        <div className="flex-1 relative h-3 bg-[#10141c] rounded-full border border-[#252e3f] overflow-hidden">
          <div ref={stepLedRef} className="absolute top-0 bottom-0 bg-[#ff8c32] rounded-full transition-opacity duration-150" style={{ opacity: 0, width: '6%' }} />
        </div>
        <div className="w-7" />
      </div>

      {/* Channel Rows */}
      <div className="flex-1 overflow-auto px-4 pb-4 space-y-1.5">
        {project.channels.length === 0 && (
          <div className="h-48 flex flex-col items-center justify-center border border-dashed border-[#30384a] rounded-xl text-slate-400 text-sm">
            <p>No instruments yet. Click "Add Instrument" or ask Claude to cook up a beat!</p>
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
              className={`flex items-center gap-2.5 p-2 rounded-lg border transition shadow-sm ${
                isAiLit
                  ? 'ai-highlight-pulse bg-[#1b242a] border-[#2ee6a6]'
                  : isSelected
                  ? 'bg-gradient-to-r from-[#222938] to-[#1c2230] border-[#4e5d7b]'
                  : 'bg-[#1a202b] border-[#283142] hover:border-[#39455e]'
              }`}
            >
              {/* FL Mute LED & Solo */}
              <div className="flex flex-col items-center gap-1 shrink-0 w-6">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    updateChannel(ch.id, { mute: !ch.mute });
                  }}
                  className={`w-6 h-5 rounded flex items-center justify-center transition ${
                    ch.mute
                      ? 'bg-[#12161e] text-slate-600'
                      : 'bg-[#2ee6a6]/20 text-[#2ee6a6] border border-[#2ee6a6]/50 shadow-[0_0_8px_rgba(46,230,166,0.25)]'
                  }`}
                >
                  {ch.mute ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    updateChannel(ch.id, { solo: !ch.solo });
                  }}
                  className={`w-6 h-4 rounded text-[9px] font-extrabold transition ${
                    ch.solo ? 'bg-[#ff9f2e] text-black' : 'bg-[#12161e] text-slate-500 hover:text-slate-300'
                  }`}
                >
                  S
                </button>
              </div>

              <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                <Knob value={ch.pan} min={-1} max={1} defaultValue={0} size={28} bipolar color="#38bdf8" onChange={(pan) => updateChannel(ch.id, { pan })} />
                <Knob value={ch.volume} min={0} max={1.25} defaultValue={0.8} size={28} color={ch.color} onChange={(volume) => updateChannel(ch.id, { volume })} />
              </div>

              <div onClick={(e) => e.stopPropagation()} className="flex flex-col items-center shrink-0">
                <select
                  value={ch.mixerTrackId}
                  onChange={(e) => updateChannel(ch.id, { mixerTrackId: Number(e.target.value) })}
                  className="bg-[#0f131b] border border-[#2f384b] rounded px-1 py-1 text-[11px] lcd-font text-[#ff9f2e] w-11 text-center focus:outline-none cursor-pointer shadow-inner"
                >
                  <option value={0}>M</option>
                  {Array.from({ length: 16 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>

              <div className="w-48 shrink-0 flex items-center gap-1.5">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenSynth(ch.id);
                  }}
                  className="flex-1 text-left px-2.5 py-2 rounded-md bg-gradient-to-b from-[#293142] to-[#212838] hover:brightness-110 border border-[#3a455d] border-l-4 transition truncate shadow-sm"
                  style={{ borderLeftColor: ch.color }}
                >
                  <div className="text-xs font-bold text-slate-100 truncate">{ch.name}</div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-[9px] uppercase font-extrabold px-1 rounded bg-[#12161f] text-slate-300">
                      {ch.type === 'soundfont' ? 'SF2' : ch.type === 'sampler' ? 'WAV' : ch.type}
                    </span>
                    <span className="text-[10px] text-slate-400 truncate">
                      {ch.type === 'synth'
                        ? ch.synth?.presetName
                        : ch.type === 'fm'
                        ? ch.fm?.presetName
                        : ch.type === 'drums'
                        ? ch.drums?.kit.toUpperCase()
                        : ch.type === 'sampler'
                        ? ch.sampler?.sampleFile || 'No WAV'
                        : ch.soundfont?.presetName}
                    </span>
                  </div>
                </button>

                <div className="flex flex-col gap-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPianoRoll(ch.id);
                    }}
                    className="p-1 rounded bg-[#252d3e] hover:bg-[#ff8c32] hover:text-black text-slate-300 transition"
                    title="Open Piano Roll"
                  >
                    <Music className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenSynth(ch.id);
                    }}
                    className="p-1 rounded bg-[#252d3e] hover:bg-[#38bdf8] hover:text-black text-slate-300 transition"
                    title="Open Instrument Rack"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 min-w-[320px] overflow-x-auto">
                {showMiniPiano ? (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPianoRoll(ch.id);
                    }}
                    className="h-11 bg-[#10141c] border border-[#2a3346] rounded-md relative overflow-hidden cursor-pointer hover:border-[#ff8c32]/70 transition shadow-inner"
                  >
                    {Array.from({ length: Math.ceil(activePattern.lengthBeats) }, (_, b) => (
                      <div
                        key={b}
                        className={`absolute top-0 bottom-0 ${b % 4 === 0 ? 'border-l border-[#37435c]' : 'border-l border-[#1d2433]'}`}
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
                          className="absolute h-[4px] rounded-[1px]"
                          style={{
                            left: `${(n.beat / activePattern.lengthBeats) * 100}%`,
                            width: `${Math.max(0.9, (n.duration / activePattern.lengthBeats) * 100)}%`,
                            top: `${((maxMidi - n.midi) / span) * 80 + 6}%`,
                            backgroundColor: n.slide ? '#2ee6a6' : ch.color,
                            opacity: 0.6 + n.velocity * 0.4,
                          }}
                        />
                      ));
                    })()}
                    <div
                      ref={(el) => {
                        if (el) playheadRefs.current.set(ch.id, el);
                        else playheadRefs.current.delete(ch.id);
                      }}
                      className="absolute top-0 bottom-0 w-[2px] bg-[#ff8c32] shadow-[0_0_8px_#ff8c32] pointer-events-none"
                      style={{ left: '0%', opacity: 0 }}
                    />
                    <span className="absolute right-1.5 bottom-0.5 text-[9px] text-slate-500 lcd-font bg-[#10141c]/80 px-1 rounded">
                      {notes.length} notes
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-[3px]">
                    {Array.from({ length: totalSteps }, (_, stepIdx) => {
                      const beat = stepIdx / stepsPerBeat;
                      const hasNote = notes.some((n) => Math.abs(n.beat - beat) < 0.04);
                      const isGroupB = Math.floor(stepIdx / 4) % 2 === 1;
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
                          className={`h-9 flex-1 min-w-[14px] rounded-[4px] border transition ${
                            hasNote
                              ? 'border-white/40 shadow-[inset_0_1px_2px_rgba(255,255,255,0.45)]'
                              : isGroupB
                              ? 'bg-[#2c2430] border-[#403447] hover:bg-[#3a3040]'
                              : 'bg-[#212836] border-[#313b4f] hover:bg-[#2c3649]'
                          }`}
                          style={hasNote ? { backgroundColor: ch.color } : undefined}
                        />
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
                className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0"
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
