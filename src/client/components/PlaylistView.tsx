import React, { useEffect, useRef, useState } from 'react';
import {
  Pencil,
  Paintbrush,
  Scissors,
  Trash2,
  Activity,
  Flag,
  Magnet,
  ZoomIn,
  ZoomOut,
  Layers,
  Plus,
  AudioWaveform,
  Volume2,
  Mic,
} from 'lucide-react';
import type {
  AiActivity,
  AudioClip,
  AutomationClip,
  AutomationTargetType,
  InstalledSample,
  Pattern,
  PlaylistClip,
  Project,
  TransportState,
} from '../../shared/types.js';
import { CHANNEL_COLORS } from '../../shared/presets.js';
import { generateId } from '../../shared/theory.js';
import { audioEngine } from '../audio/AudioEngine.js';
import { getSampleWaveformPeaks, loadSampleBuffer } from '../audio/GravySampler.js';
import { playheadStore } from '../audio/playheadStore.js';

interface PlaylistViewProps {
  project: Project;
  transport: TransportState;
  highlight: AiActivity['highlight'] | null;
  installedSamples: InstalledSample[];
  micRecording: boolean;
  onToggleMicRecord: () => void;
  onUpdateProject: (updater: (p: Project) => Project) => void;
  onUpdateTransport: (patch: Partial<TransportState>, cmd?: 'play' | 'pause' | 'stop' | 'seek') => void;
  onOpenPattern?: (patternId: string) => void;
}

const TOTAL_BARS = 64;
const HEADER_W = 168;

type PlaylistTool = 'draw' | 'paint' | 'slice' | 'delete';
type PickerTab = 'patterns' | 'samples' | 'automation' | 'markers';

export const PlaylistView: React.FC<PlaylistViewProps> = ({
  project,
  transport,
  highlight,
  installedSamples,
  micRecording,
  onToggleMicRecord,
  onUpdateProject,
  onUpdateTransport,
  onOpenPattern,
}) => {
  const [brushPatternId, setBrushPatternId] = useState<string>(project.activePatternId || project.patterns[0]?.id);
  const [brushSampleFile, setBrushSampleFile] = useState<string | null>(null);
  const [, setWaveTick] = useState(0);
  const [tool, setTool] = useState<PlaylistTool>('paint');
  const [pickerTab, setPickerTab] = useState<PickerTab>('patterns');
  const [snapBeats, setSnapBeats] = useState<number>(4);
  const [beatW, setBeatW] = useState<number>(28);
  const [trackH, setTrackH] = useState<number>(62);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [newAutoTarget, setNewAutoTarget] = useState<AutomationTargetType>('mixer_filter');
  const [newAutoTrack, setNewAutoTrack] = useState<string>('4');

  const rulerTriRef = useRef<HTMLDivElement | null>(null);
  const playheadBeamRef = useRef<HTMLDivElement | null>(null);

  const beatsPerBar = project.timeSignature[0] || 4;
  const totalBeats = TOTAL_BARS * beatsPerBar;
  const timelineW = totalBeats * beatW;
  const barPx = beatsPerBar * beatW;
  const phrasePx = barPx * 4;

  // Zero-re-render 60fps Playhead Triangle + Full-Height Beam
  useEffect(() => {
    return playheadStore.subscribeBeat((beat) => {
      const x = beat * beatW;
      if (rulerTriRef.current) rulerTriRef.current.style.transform = `translateX(${x.toFixed(1)}px)`;
      if (playheadBeamRef.current) playheadBeamRef.current.style.transform = `translateX(${x.toFixed(1)}px)`;
    });
  }, [beatW]);

  const dragRef = useRef<{
    type: 'move' | 'resize' | null;
    clipId?: string;
    startX: number;
    startY: number;
    origStartBeat: number;
    origTrackIndex: number;
    origDuration: number;
  }>({ type: null, startX: 0, startY: 0, origStartBeat: 0, origTrackIndex: 0, origDuration: 16 });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'p') setTool('draw');
      else if (k === 'b') setTool('paint');
      else if (k === 'c') setTool('slice');
      else if (k === 'd') setTool('delete');
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedClipId) {
        onUpdateProject((p) => ({
          ...p,
          playlistClips: p.playlistClips.filter((c) => c.id !== selectedClipId),
        }));
        setSelectedClipId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onUpdateProject, selectedClipId]);

  const selectedBrushPat: Pattern | undefined =
    project.patterns.find((p) => p.id === brushPatternId) || project.patterns[0];

  const snapFloor = (beat: number) =>
    snapBeats > 0 ? Math.max(0, Math.floor(beat / snapBeats) * snapBeats) : Math.max(0, Number(beat.toFixed(2)));
  const snapRound = (beat: number) =>
    snapBeats > 0 ? Math.max(0, Math.round(beat / snapBeats) * snapBeats) : Math.max(0, Number(beat.toFixed(2)));

  // Preload AudioClip waveforms for crisp visual display
  useEffect(() => {
    const clips = project.audioClips || [];
    if (clips.length === 0) return;
    let active = true;
    const ctx = new OfflineAudioContext(1, 1, 44100);
    Promise.all(clips.map((c) => loadSampleBuffer(ctx, c.sampleFile))).then(() => {
      if (active) setWaveTick((t) => t + 1);
    });
    return () => { active = false; };
  }, [project.audioClips]);

  const handleTrackMouseDown = (trackIndex: number, e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 2 || tool === 'delete' || tool === 'slice') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const startBeat = snapFloor((e.clientX - rect.left) / beatW);

    // If user picked a CC0 WAV Sample in the Samples tab, paint an Audio Clip!
    if (pickerTab === 'samples' && brushSampleFile) {
      const newAudioClip: AudioClip = {
        id: generateId('aclip'),
        name: brushSampleFile.replace(/\.[^.]+$/, ''),
        sampleFile: brushSampleFile,
        trackIndex,
        startBeat,
        durationBeats: 8,
        gain: 0.85,
        mixerTrackId: 11,
        color: '#38bdf8',
      };
      onUpdateProject((p) => ({ ...p, audioClips: [...(p.audioClips || []), newAudioClip] }));
      return;
    }

    if (!selectedBrushPat) return;

    const placeAt = (b: number) => {
      const exists = project.playlistClips.some(
        (c) => c.trackIndex === trackIndex && Math.abs(c.startBeat - b) < 0.05
      );
      if (exists) return;
      const newClip: PlaylistClip = {
        id: generateId('clip'),
        patternId: selectedBrushPat.id,
        trackIndex,
        startBeat: b,
        durationBeats: selectedBrushPat.lengthBeats,
      };
      setSelectedClipId(newClip.id);
      onUpdateProject((p) => ({
        ...p,
        playlistClips: [...p.playlistClips, newClip],
      }));
    };

    placeAt(startBeat);

    if (tool === 'paint') {
      const paintedBeats = new Set<number>([startBeat]);
      const step = Math.max(4, selectedBrushPat.lengthBeats);
      const onMove = (me: MouseEvent) => {
        const curBeat = Math.max(0, Math.floor(((me.clientX - rect.left) / beatW) / step) * step);
        if (!paintedBeats.has(curBeat)) {
          paintedBeats.add(curBeat);
          const newClip: PlaylistClip = {
            id: generateId('clip'),
            patternId: selectedBrushPat.id,
            trackIndex,
            startBeat: curBeat,
            durationBeats: selectedBrushPat.lengthBeats,
          };
          onUpdateProject((p) => ({ ...p, playlistClips: [...p.playlistClips, newClip] }));
        }
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }
  };

  const handleClipMouseDown = (e: React.MouseEvent, clip: PlaylistClip, mode: 'move' | 'resize') => {
    e.stopPropagation();

    if (e.button === 2 || tool === 'delete') {
      e.preventDefault();
      onUpdateProject((p) => ({ ...p, playlistClips: p.playlistClips.filter((c) => c.id !== clip.id) }));
      if (selectedClipId === clip.id) setSelectedClipId(null);
      return;
    }

    if (tool === 'slice') {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const relBeat = snapRound((e.clientX - rect.left) / beatW);
      if (relBeat > 0.5 && relBeat < clip.durationBeats - 0.5) {
        const rightClip: PlaylistClip = {
          ...clip,
          id: generateId('clip'),
          startBeat: clip.startBeat + relBeat,
          durationBeats: clip.durationBeats - relBeat,
        };
        onUpdateProject((p) => ({
          ...p,
          playlistClips: [
            ...p.playlistClips.map((c) => (c.id === clip.id ? { ...c, durationBeats: relBeat } : c)),
            rightClip,
          ],
        }));
      }
      return;
    }

    setSelectedClipId(clip.id);
    dragRef.current = {
      type: mode,
      clipId: clip.id,
      startX: e.clientX,
      startY: e.clientY,
      origStartBeat: clip.startBeat,
      origTrackIndex: clip.trackIndex,
      origDuration: clip.durationBeats,
    };

    const onMove = (me: MouseEvent) => {
      const st = dragRef.current;
      if (!st.type || !st.clipId) return;
      const dxBeats = (me.clientX - st.startX) / beatW;
      const dyTracks = Math.round((me.clientY - st.startY) / trackH);

      if (st.type === 'move') {
        const nextBeat = snapRound(st.origStartBeat + dxBeats);
        const nextTrack = Math.max(0, Math.min(project.playlistTracks.length - 1, st.origTrackIndex + dyTracks));
        onUpdateProject((p) => ({
          ...p,
          playlistClips: p.playlistClips.map((c) =>
            c.id === st.clipId ? { ...c, startBeat: nextBeat, trackIndex: nextTrack } : c
          ),
        }));
      } else if (st.type === 'resize') {
        const minDur = Math.max(1, snapBeats || 1);
        const nextDur = Math.max(minDur, snapRound(st.origDuration + dxBeats));
        onUpdateProject((p) => ({
          ...p,
          playlistClips: p.playlistClips.map((c) => (c.id === st.clipId ? { ...c, durationBeats: nextDur } : c)),
        }));
      }
    };

    const onUp = () => {
      dragRef.current.type = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickBeat = Math.max(0, Math.floor((e.clientX - rect.left) / beatW / beatsPerBar) * beatsPerBar);

    if (e.button === 2) {
      e.preventDefault();
      onUpdateTransport({ loopEnabled: false });
      return;
    }

    onUpdateTransport({ currentBeat: clickBeat, mode: 'song' }, 'seek');
    const onMove = (me: MouseEvent) => {
      const curBeat = Math.max(0, Math.ceil((me.clientX - rect.left) / beatW / beatsPerBar) * beatsPerBar);
      if (Math.abs(curBeat - clickBeat) >= beatsPerBar) {
        const a = Math.min(clickBeat, curBeat);
        const b = Math.max(clickBeat + beatsPerBar, curBeat);
        onUpdateTransport({ loopEnabled: true, loopStartBeat: a, loopEndBeat: b });
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const addAutomationClip = () => {
    const labelMap: Record<AutomationTargetType, string> = {
      mixer_filter: 'Filter Sweep',
      mixer_volume: 'Volume Fade',
      mixer_pan: 'Auto Pan',
      mixer_reverb: 'Reverb Swell',
      mixer_delay: 'Delay Throw',
      synth_cutoff: 'Synth Cutoff',
      bpm: 'Tempo Ramp',
    };
    const trackName = project.mixer.find((m) => String(m.id) === newAutoTrack)?.name || `FX ${newAutoTrack}`;
    const clip: AutomationClip = {
      id: generateId('auto'),
      name: `${trackName} — ${labelMap[newAutoTarget]}`,
      color: '#c084fc',
      targetType: newAutoTarget,
      targetId: newAutoTrack,
      trackIndex: 5,
      startBeat: 0,
      durationBeats: 32,
      points: [
        { beat: 0, value: 0.15 },
        { beat: 16, value: 0.92 },
        { beat: 32, value: 0.35 },
      ],
    };
    onUpdateProject((p) => ({
      ...p,
      mixer:
        newAutoTarget === 'mixer_filter'
          ? p.mixer.map((m) =>
              String(m.id) === newAutoTrack ? { ...m, effects: { ...m.effects, filterEnabled: true } } : m
            )
          : p.mixer,
      automationClips: [...(p.automationClips || []), clip],
    }));
  };

  const addMarkerAtPlayhead = () => {
    const bar = Math.floor(playheadStore.getBeat() / beatsPerBar);
    const beat = bar * beatsPerBar;
    const names = ['Intro', 'Verse', 'Pre-Chorus', 'Drop / Chorus', 'Bridge', 'Outro'];
    const name = names[(project.playlistMarkers || []).length % names.length];
    onUpdateProject((p) => ({
      ...p,
      playlistMarkers: [
        ...(p.playlistMarkers || []),
        { id: generateId('mk'), beat, name, color: CHANNEL_COLORS[(p.playlistMarkers?.length || 0) % CHANNEL_COLORS.length] },
      ].sort((a, b) => a.beat - b.beat),
    }));
  };

  const dragAutomationPoint = (e: React.MouseEvent, clip: AutomationClip, ptIdx: number) => {
    e.stopPropagation();
    const container = (e.currentTarget as HTMLElement).closest('[data-auto-body]') as HTMLElement | null;
    if (!container) return;
    const rect = container.getBoundingClientRect();

    const onMove = (me: MouseEvent) => {
      const relX = Math.max(0, Math.min(1, (me.clientX - rect.left) / rect.width));
      const relY = Math.max(0, Math.min(1, 1 - (me.clientY - rect.top) / rect.height));
      const nextBeat = Number((Math.round(relX * clip.durationBeats * 2) / 2).toFixed(2));
      const nextVal = Number(relY.toFixed(3));
      onUpdateProject((p) => ({
        ...p,
        automationClips: (p.automationClips || []).map((a) => {
          if (a.id !== clip.id) return a;
          const pts = a.points.map((pt, i) => (i === ptIdx ? { beat: nextBeat, value: nextVal } : pt));
          pts.sort((x, y) => x.beat - y.beat);
          return { ...a, points: pts };
        }),
      }));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const channelColorMap = new Map(project.channels.map((c) => [c.id, c.color]));

  // Pure GPU CSS 4-bar alternating phrase shading + crisp bar & beat lines (zero extra DOM nodes!)
  const makeLaneGridBg = (oddRow: boolean) => {
    const a = oddRow ? '#1d2431' : '#212937';
    const b = oddRow ? '#161c26' : '#19202b';
    const beatLine = beatW >= 22 ? `repeating-linear-gradient(to right, rgba(46,58,80,0.45) 0, rgba(46,58,80,0.45) 1px, transparent 1px, transparent ${beatW}px),` : '';
    return `
      repeating-linear-gradient(to right, rgba(78,96,128,0.75) 0, rgba(78,96,128,0.75) 1px, transparent 1px, transparent ${phrasePx}px),
      repeating-linear-gradient(to right, rgba(50,63,86,0.7) 0, rgba(50,63,86,0.7) 1px, transparent 1px, transparent ${barPx}px),
      ${beatLine}
      repeating-linear-gradient(to right, ${a} 0, ${a} ${phrasePx}px, ${b} ${phrasePx}px, ${b} ${phrasePx * 2}px)
    `;
  };

  const totalTracksHeight = project.playlistTracks.length * trackH;

  return (
    <div className="flex flex-col h-full bg-[#181e27] overflow-hidden">
      {/* FL Studio Playlist Toolbar */}
      <div className="h-10 px-3 bg-gradient-to-b from-[#232b3a] to-[#1c222e] border-b border-[#323c4e] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-[#141922] border border-[#2f384a] rounded-md p-0.5 gap-0.5">
            {(
              [
                ['draw', <Pencil className="w-3.5 h-3.5" />, 'Draw (P)'],
                ['paint', <Paintbrush className="w-3.5 h-3.5" />, 'Paint Brush (B)'],
                ['slice', <Scissors className="w-3.5 h-3.5" />, 'Slice Clip (C)'],
                ['delete', <Trash2 className="w-3.5 h-3.5" />, 'Delete Clip (D)'],
              ] as const
            ).map(([id, icon, label]) => (
              <button
                key={id}
                onClick={() => setTool(id)}
                className={`px-2 py-1 rounded flex items-center gap-1 text-[11px] font-semibold transition ${
                  tool === id ? 'bg-[#ff8c32] text-black shadow-sm' : 'text-slate-400 hover:text-slate-100 hover:bg-[#1e2532]'
                }`}
                title={label}
              >
                {icon}
                <span className="hidden lg:inline">{label.split(' ')[0]}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-[#141922] border border-[#2f384a] rounded-md px-2 py-1">
            <Magnet className="w-3.5 h-3.5 text-[#38bdf8]" />
            <select value={snapBeats} onChange={(e) => setSnapBeats(Number(e.target.value))} className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer">
              <option value={4} className="bg-[#181e27]">Snap: Bar</option>
              <option value={2} className="bg-[#181e27]">Snap: 1/2 Bar</option>
              <option value={1} className="bg-[#181e27]">Snap: Beat</option>
              <option value={0.5} className="bg-[#181e27]">Snap: 1/2 Beat</option>
              <option value={0} className="bg-[#181e27]">Snap: None</option>
            </select>
          </div>

          <button onClick={addMarkerAtPlayhead} className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#262f40] hover:bg-[#313d52] border border-[#38445c] text-[11px] font-medium text-slate-200 transition">
            <Flag className="w-3 h-3 text-[#2ee6a6]" /> <span>+ Marker</span>
          </button>

          <button onClick={addAutomationClip} className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#c084fc]/15 hover:bg-[#c084fc]/25 border border-[#c084fc]/45 text-[11px] font-semibold text-[#dfb8ff] transition">
            <Activity className="w-3 h-3" /> <span>+ Automation</span>
          </button>

          <button
            onClick={onToggleMicRecord}
            className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-bold transition ${
              micRecording
                ? 'bg-rose-500 border-rose-400 text-white animate-pulse'
                : 'bg-[#262f40] hover:bg-[#313d52] border-[#38445c] text-rose-300'
            }`}
            title="Record live Microphone / Line-In WAV directly onto Playlist"
          >
            <Mic className="w-3 h-3" />
            <span>{micRecording ? 'Stop Mic' : 'Rec Audio'}</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <button onClick={() => setBeatW((w) => Math.max(14, w - 6))} className="p-1 rounded hover:bg-[#2a3345]"><ZoomOut className="w-3.5 h-3.5" /></button>
            <input type="range" min={14} max={60} value={beatW} onChange={(e) => setBeatW(Number(e.target.value))} className="w-20 accent-[#ff8c32]" />
            <button onClick={() => setBeatW((w) => Math.min(60, w + 6))} className="p-1 rounded hover:bg-[#2a3345]"><ZoomIn className="w-3.5 h-3.5" /></button>
          </div>

          <div className="hidden sm:flex items-center bg-[#141922] border border-[#2f384a] rounded-md p-0.5 text-[10px]">
            {([[46, 'S'], [62, 'M'], [80, 'L']] as const).map(([h, lbl]) => (
              <button key={lbl} onClick={() => setTrackH(h)} className={`px-1.5 py-0.5 rounded font-bold ${trackH === h ? 'bg-[#333f55] text-white' : 'text-slate-400 hover:text-slate-200'}`}>
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Split: FL Picker + GPU-Optimized Timeline */}
      <div className="flex-1 flex overflow-hidden">
        <div className="w-52 bg-[#1c222d] border-r border-[#313b4d] flex flex-col shrink-0">
          <div className="grid grid-cols-4 border-b border-[#2e384a] bg-[#161b24]">
            {(
              [
                ['patterns', <Layers className="w-3.5 h-3.5" />, 'Pat'],
                ['samples', <AudioWaveform className="w-3.5 h-3.5" />, 'WAV'],
                ['automation', <Activity className="w-3.5 h-3.5" />, 'Auto'],
                ['markers', <Flag className="w-3.5 h-3.5" />, 'Mark'],
              ] as const
            ).map(([id, icon, label]) => (
              <button
                key={id}
                onClick={() => setPickerTab(id)}
                className={`py-2 flex flex-col items-center gap-0.5 text-[9px] font-bold border-b-2 transition ${
                  pickerTab === id ? 'border-[#ff8c32] text-white bg-[#202734]' : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {icon}
                <span>{label}</span>
              </button>
            ))}
          </div>

          {pickerTab === 'patterns' && (
            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {project.patterns.map((pat) => {
                const totalNotes = Object.values(pat.channelNotes).reduce((a, b) => a + b.length, 0);
                const active = selectedBrushPat?.id === pat.id;
                const activeChannels = project.channels.filter((c) => (pat.channelNotes[c.id]?.length || 0) > 0);
                return (
                  <button
                    key={pat.id}
                    onClick={() => {
                      setBrushPatternId(pat.id);
                      onUpdateProject((p) => ({ ...p, activePatternId: pat.id }));
                    }}
                    onDoubleClick={() => onOpenPattern?.(pat.id)}
                    className={`w-full text-left rounded-md overflow-hidden border transition ${
                      active ? 'bg-[#283244] border-[#ff8c32] shadow-md' : 'bg-[#202735] border-[#2e384b] hover:border-[#43516c]'
                    }`}
                  >
                    <div className="px-2 py-1 text-[11px] font-bold text-black flex items-center justify-between" style={{ backgroundColor: pat.color }}>
                      <span className="truncate">{pat.name}</span>
                      <span className="text-[9px] opacity-80">{pat.lengthBeats / beatsPerBar}b</span>
                    </div>
                    <div className="px-2 py-1.5 flex items-center justify-between text-[10px] text-slate-400">
                      <div className="flex items-center gap-1">
                        {activeChannels.slice(0, 5).map((c) => (
                          <span key={c.id} className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} title={c.name} />
                        ))}
                      </div>
                      <span className="lcd-font">{totalNotes} notes</span>
                    </div>
                  </button>
                );
              })}

              <button
                onClick={() => {
                  const id = generateId('pat');
                  const num = project.patterns.length + 1;
                  const pat: Pattern = {
                    id,
                    name: `Pattern ${num}`,
                    color: CHANNEL_COLORS[(num - 1) % CHANNEL_COLORS.length],
                    lengthBeats: 16,
                    channelNotes: {},
                  };
                  setBrushPatternId(id);
                  onUpdateProject((p) => ({ ...p, patterns: [...p.patterns, pat], activePatternId: id }));
                }}
                className="w-full py-1.5 rounded-md border border-dashed border-[#3b475f] hover:border-[#ff8c32] text-xs text-slate-400 hover:text-slate-100 flex items-center justify-center gap-1 transition"
              >
                <Plus className="w-3.5 h-3.5" /> New Pattern
              </button>
            </div>
          )}

          {pickerTab === 'samples' && (
            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              <div className="text-[10px] text-slate-400 px-1 pb-1">
                Click a CC0 sample, then click any Playlist track to place it as an Audio Clip!
              </div>
              {installedSamples.map((s) => {
                const selected = brushSampleFile === s.filename;
                return (
                  <div
                    key={s.filename}
                    onClick={() => setBrushSampleFile(s.filename)}
                    className={`p-2 rounded-md border flex items-center justify-between gap-1.5 cursor-pointer transition text-xs ${
                      selected
                        ? 'bg-[#1c2f42] border-[#38bdf8] text-white font-bold'
                        : 'bg-[#202735] border-[#2e384b] text-slate-300 hover:border-[#465673]'
                    }`}
                  >
                    <span className="truncate text-[11px]">{s.name}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void audioEngine.auditionSampleFile(s.filename, 0.85);
                      }}
                      className="p-1 rounded bg-[#141923] hover:bg-[#38bdf8] hover:text-black text-[#38bdf8] shrink-0"
                      title="Audition WAV sample"
                    >
                      <Volume2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {pickerTab === 'automation' && (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
              <div className="space-y-1.5 bg-[#151a23] border border-[#2c3648] rounded-lg p-2">
                <div className="text-[10px] font-bold uppercase text-[#c084fc]">Create Automation Clip</div>
                <select value={newAutoTrack} onChange={(e) => setNewAutoTrack(e.target.value)} className="w-full bg-[#0f131a] border border-[#2c3648] rounded px-2 py-1 text-xs text-slate-200">
                  {project.mixer.slice(0, 12).map((m) => (
                    <option key={m.id} value={String(m.id)}>{m.id === 0 ? 'Master Bus' : `FX ${m.id}: ${m.name}`}</option>
                  ))}
                </select>
                <select value={newAutoTarget} onChange={(e) => setNewAutoTarget(e.target.value as AutomationTargetType)} className="w-full bg-[#0f131a] border border-[#2c3648] rounded px-2 py-1 text-xs text-slate-200">
                  <option value="mixer_filter">DJ Filter Sweep (LPF)</option>
                  <option value="mixer_volume">Track Volume Fade</option>
                  <option value="mixer_reverb">Reverb Wet Swell</option>
                  <option value="mixer_delay">Delay Throw Mix</option>
                  <option value="mixer_pan">Stereo Auto-Pan</option>
                </select>
                <button onClick={addAutomationClip} className="w-full py-1.5 rounded bg-[#c084fc] hover:bg-[#d2a3ff] text-black font-bold text-xs transition">
                  + Add to Timeline
                </button>
              </div>
              <div className="space-y-1">
                {(project.automationClips || []).map((a) => (
                  <div key={a.id} className="p-2 rounded bg-[#202735] border border-[#343f56] text-xs flex items-center justify-between">
                    <span className="truncate text-slate-200">{a.name}</span>
                    <button onClick={() => onUpdateProject((p) => ({ ...p, automationClips: (p.automationClips || []).filter((x) => x.id !== a.id) }))} className="text-slate-500 hover:text-rose-400">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {pickerTab === 'markers' && (
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              <button onClick={addMarkerAtPlayhead} className="w-full py-1.5 rounded bg-[#2ee6a6]/20 hover:bg-[#2ee6a6]/30 border border-[#2ee6a6]/50 text-[#2ee6a6] font-bold text-xs">
                + Marker at Playhead
              </button>
              {(project.playlistMarkers || []).map((mk) => (
                <div key={mk.id} onClick={() => onUpdateTransport({ currentBeat: mk.beat, mode: 'song' }, 'seek')} className="p-2 rounded bg-[#202735] hover:bg-[#2a3346] border border-[#323e54] flex items-center justify-between cursor-pointer text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: mk.color }} />
                    <span className="truncate font-semibold text-slate-100">{mk.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] lcd-font text-slate-400">Bar {Math.floor(mk.beat / beatsPerBar) + 1}</span>
                    <button onClick={(e) => { e.stopPropagation(); onUpdateProject((p) => ({ ...p, playlistMarkers: (p.playlistMarkers || []).filter((x) => x.id !== mk.id) })); }} className="text-slate-500 hover:text-rose-400">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="p-2 border-t border-[#2e384a] bg-[#151a23] text-[10px] text-slate-400 leading-snug">
            <strong className="text-slate-200">FL Tips:</strong> Drag ruler to loop bars • Right-click clip to erase • Double-click clip to open Piano Roll.
          </div>
        </div>

        {/* Multi-Track Timeline Grid */}
        <div className="flex-1 overflow-auto relative bg-[#1a202a]">
          <div style={{ width: HEADER_W + timelineW }} className="relative">
            {/* Sticky 2-Row FL Header */}
            <div className="sticky top-0 z-30 flex flex-col border-b-2 border-[#39465e] shadow-md">
              <div className="flex h-5 bg-[#151a22] border-b border-[#273040]">
                <div style={{ width: HEADER_W }} className="sticky left-0 z-40 bg-[#151a22] border-r border-[#354156] px-2.5 flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  <span>SECTIONS</span>
                  <span className="text-[#ff9f2e]">{project.playlistClips.length} clips</span>
                </div>
                <div className="relative" style={{ width: timelineW }}>
                  {(project.playlistMarkers || []).map((mk) => (
                    <div
                      key={mk.id}
                      onClick={() => onUpdateTransport({ currentBeat: mk.beat, mode: 'song' }, 'seek')}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onUpdateProject((p) => ({ ...p, playlistMarkers: (p.playlistMarkers || []).filter((x) => x.id !== mk.id) }));
                      }}
                      style={{ left: mk.beat * beatW, borderLeftColor: mk.color }}
                      className="absolute top-0 bottom-0 pl-1.5 pr-2 border-l-[3px] bg-[#232b3a] hover:bg-[#2d384c] flex items-center text-[10px] font-bold text-slate-100 cursor-pointer select-none rounded-r-sm"
                    >
                      <span className="w-1.5 h-1.5 rounded-full mr-1" style={{ backgroundColor: mk.color }} />
                      {mk.name}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex h-7 bg-[#1d2430]">
                <div style={{ width: HEADER_W }} className="sticky left-0 z-40 bg-[#1d2430] border-r border-[#354156] px-2.5 flex items-center justify-between text-[10px] font-bold text-slate-300">
                  <span>TRACKS</span>
                  <button onClick={() => onUpdateProject((p) => ({ ...p, playlistClips: [], automationClips: [] }))} className="text-slate-500 hover:text-rose-400" title="Clear Playlist">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>

                <div
                  className="flex relative cursor-pointer select-none"
                  style={{ width: timelineW }}
                  onMouseDown={handleRulerMouseDown}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  {Array.from({ length: TOTAL_BARS }, (_, i) => {
                    const barNum = i + 1;
                    const isPhraseStart = i % 4 === 0;
                    const isAltPhrase = Math.floor(i / 4) % 2 === 1;
                    return (
                      <div
                        key={i}
                        style={{ width: barPx }}
                        className={`h-full relative border-r flex items-center px-1.5 ${
                          isPhraseStart ? 'border-l border-l-[#495975]' : ''
                        } ${isAltPhrase ? 'bg-[#19202b] border-r-[#2b3547]' : 'bg-[#212937] border-r-[#323d52]'}`}
                      >
                        <span className={`lcd-font text-[11px] leading-none ${isPhraseStart ? 'font-extrabold text-slate-100' : 'font-medium text-slate-400'}`}>
                          {barNum}
                        </span>
                      </div>
                    );
                  })}

                  {transport.loopEnabled && (
                    <div
                      className="absolute top-0 bottom-0 bg-[#ef4444]/25 border-x-2 border-t-2 border-[#ff5f56] pointer-events-none"
                      style={{
                        left: transport.loopStartBeat * beatW,
                        width: Math.max(12, (transport.loopEndBeat - transport.loopStartBeat) * beatW),
                      }}
                    />
                  )}

                  {/* Zero-re-render Playhead Triangle */}
                  <div ref={rulerTriRef} className="absolute bottom-0 left-0 -ml-[6px] pointer-events-none z-30 will-change-transform">
                    <div className="w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[9px] border-t-[#2ee6a6] drop-shadow-[0_0_4px_#2ee6a6]" />
                  </div>
                </div>
              </div>
            </div>

            {/* Track Rows + Single Full-Height Zero-Re-Render Playhead Beam */}
            <div className="relative">
              {project.playlistTracks.map((track) => {
                const trackClips = project.playlistClips.filter((c) => c.trackIndex === track.index);
                const trackAudioClips = (project.audioClips || []).filter((a) => a.trackIndex === track.index);
                const trackAutos = (project.automationClips || []).filter((a) => a.trackIndex === track.index);

                return (
                  <div key={track.index} className="flex border-b border-[#2a3446]" style={{ height: trackH }}>
                    <div className="sticky left-0 z-20 bg-[#202734] border-r-2 border-[#354156] px-2 flex items-center justify-between gap-1.5 shrink-0" style={{ width: HEADER_W }}>
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-1.5 h-8 rounded-full shrink-0" style={{ backgroundColor: track.color }} />
                        <div className="flex flex-col min-w-0">
                          <input
                            value={track.name}
                            onChange={(e) =>
                              onUpdateProject((p) => ({
                                ...p,
                                playlistTracks: p.playlistTracks.map((t) =>
                                  t.index === track.index ? { ...t, name: e.target.value } : t
                                ),
                              }))
                            }
                            className="bg-transparent text-xs font-semibold text-slate-100 w-24 truncate focus:outline-none focus:bg-[#141922] rounded px-1 -ml-1"
                          />
                          <span className="text-[9px] text-slate-500">
                            {trackClips.length > 0 ? `${trackClips.length} clip${trackClips.length > 1 ? 's' : ''}` : trackAutos.length > 0 ? `${trackAutos.length} auto` : `Lane ${track.index + 1}`}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => onUpdateProject((p) => ({ ...p, playlistTracks: p.playlistTracks.map((t) => (t.index === track.index ? { ...t, mute: !t.mute } : t)) }))}
                          className={`w-4 h-4 rounded-full border transition ${
                            track.mute ? 'bg-[#141922] border-[#384459]' : 'bg-[#2ee6a6] border-[#96ffda] shadow-[0_0_8px_rgba(46,230,166,0.7)]'
                          }`}
                        />
                        <button
                          onClick={() => onUpdateProject((p) => ({ ...p, playlistTracks: p.playlistTracks.map((t) => (t.index === track.index ? { ...t, solo: !t.solo } : t)) }))}
                          className={`w-4 h-4 rounded text-[9px] font-extrabold flex items-center justify-center transition ${
                            track.solo ? 'bg-[#ff9f2e] text-black' : 'bg-[#161c26] text-slate-500 hover:text-slate-200'
                          }`}
                        >
                          S
                        </button>
                      </div>
                    </div>

                    {/* Pure GPU CSS 4-Bar Phrase Grid */}
                    <div
                      onMouseDown={(e) => handleTrackMouseDown(track.index, e)}
                      onContextMenu={(e) => e.preventDefault()}
                      style={{ width: timelineW, backgroundImage: makeLaneGridBg(track.index % 2 === 1) }}
                      className={`relative ${tool === 'slice' ? 'cursor-col-resize' : tool === 'delete' ? 'cursor-not-allowed' : 'cursor-crosshair'} ${track.mute ? 'opacity-45' : ''}`}
                    >
                      {trackClips.map((clip) => {
                        const pat = project.patterns.find((p) => p.id === clip.patternId);
                        if (!pat) return null;
                        const isAiNew = highlight?.clipIds?.includes(clip.id);
                        const isSel = selectedClipId === clip.id;
                        const patLen = Math.max(1, pat.lengthBeats);
                        const loops = Math.ceil(clip.durationBeats / patLen);

                        const previewEntries: Array<{ id: string; beat: number; dur: number; midi: number; color: string }> = [];
                        for (const [chId, list] of Object.entries(pat.channelNotes)) {
                          const col = channelColorMap.get(chId) || pat.color;
                          for (const n of list) {
                            previewEntries.push({ id: n.id, beat: n.beat, dur: n.duration, midi: n.midi, color: col });
                          }
                        }
                        const minM = previewEntries.length ? Math.min(...previewEntries.map((x) => x.midi)) - 2 : 36;
                        const maxM = previewEntries.length ? Math.max(...previewEntries.map((x) => x.midi)) + 2 : 84;
                        const spanM = Math.max(14, maxM - minM);

                        return (
                          <div
                            key={clip.id}
                            onMouseDown={(e) => handleClipMouseDown(e, clip, 'move')}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              onOpenPattern?.(pat.id);
                            }}
                            onContextMenu={(e) => handleClipMouseDown(e, clip, 'move')}
                            style={{
                              left: clip.startBeat * beatW + 1,
                              width: Math.max(24, clip.durationBeats * beatW - 2),
                              top: 2,
                              height: trackH - 4,
                              borderColor: isSel ? '#ffffff' : pat.color,
                            }}
                            className={`absolute rounded-[5px] overflow-hidden border bg-[#141a24]/95 cursor-grab active:cursor-grabbing flex flex-col select-none shadow-lg ${
                              isAiNew ? 'ai-highlight-pulse ring-2 ring-[#2ee6a6]' : isSel ? 'ring-1 ring-white/80' : ''
                            }`}
                          >
                            <div className="h-[18px] px-1.5 flex items-center justify-between text-[10px] font-extrabold text-black shrink-0" style={{ background: `linear-gradient(180deg, ${pat.color} 0%, ${pat.color}dd 100%)` }}>
                              <span className="truncate">{pat.name}</span>
                              <span className="text-[9px] font-bold opacity-75 ml-1 shrink-0">{(clip.durationBeats / beatsPerBar).toFixed(clip.durationBeats % beatsPerBar === 0 ? 0 : 1)}b</span>
                            </div>
                            <div className="flex-1 relative overflow-hidden">
                              {Array.from({ length: loops }, (_, loopIdx) => {
                                const loopStart = loopIdx * patLen;
                                return (
                                  <React.Fragment key={loopIdx}>
                                    {loopIdx > 0 && (
                                      <div style={{ left: `${(loopStart / clip.durationBeats) * 100}%` }} className="absolute top-0 bottom-0 border-l border-dashed border-white/25 pointer-events-none" />
                                    )}
                                    {previewEntries.slice(0, 90).map((n) => {
                                      const abs = loopStart + n.beat;
                                      if (abs >= clip.durationBeats) return null;
                                      return (
                                        <div
                                          key={`${loopIdx}_${n.id}`}
                                          style={{
                                            left: `${(abs / clip.durationBeats) * 100}%`,
                                            width: `${Math.max(1.2, (Math.min(n.dur, clip.durationBeats - abs) / clip.durationBeats) * 100)}%`,
                                            top: `${Math.max(8, Math.min(86, ((maxM - n.midi) / spanM) * 82 + 6))}%`,
                                            backgroundColor: n.color,
                                          }}
                                          className="absolute h-[3px] rounded-[1px] opacity-90 pointer-events-none"
                                        />
                                      );
                                    })}
                                  </React.Fragment>
                                );
                              })}
                            </div>
                            <div onMouseDown={(e) => handleClipMouseDown(e, clip, 'resize')} className="absolute top-0 right-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/35" />
                          </div>
                        );
                      })}

                      {/* Real Waveform Audio Clips (Risers, Drops, Recorded Vocals, Stems) */}
                      {trackAudioClips.map((ac) => {
                        const clipW = Math.max(36, ac.durationBeats * beatW - 2);
                        const peaks = getSampleWaveformPeaks(ac.sampleFile, 48);
                        return (
                          <div
                            key={ac.id}
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              if (e.button === 2 || tool === 'delete') {
                                e.preventDefault();
                                onUpdateProject((p) => ({ ...p, audioClips: (p.audioClips || []).filter((x) => x.id !== ac.id) }));
                                return;
                              }
                              const sx = e.clientX, sy = e.clientY;
                              const origBeat = ac.startBeat, origTr = ac.trackIndex;
                              const onMove = (me: MouseEvent) => {
                                const nb = snapRound(origBeat + (me.clientX - sx) / beatW);
                                const nt = Math.max(0, Math.min(project.playlistTracks.length - 1, origTr + Math.round((me.clientY - sy) / trackH)));
                                onUpdateProject((p) => ({
                                  ...p,
                                  audioClips: (p.audioClips || []).map((x) => (x.id === ac.id ? { ...x, startBeat: nb, trackIndex: nt } : x)),
                                }));
                              };
                              const onUp = () => {
                                window.removeEventListener('mousemove', onMove);
                                window.removeEventListener('mouseup', onUp);
                              };
                              window.addEventListener('mousemove', onMove);
                              window.addEventListener('mouseup', onUp);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              onUpdateProject((p) => ({ ...p, audioClips: (p.audioClips || []).filter((x) => x.id !== ac.id) }));
                            }}
                            style={{ left: ac.startBeat * beatW + 1, width: clipW, top: 2, height: trackH - 4, borderColor: ac.color }}
                            className={`absolute rounded-[5px] overflow-hidden border bg-[#11202e]/95 cursor-grab active:cursor-grabbing flex flex-col select-none shadow-lg ${
                              highlight?.audioClipId === ac.id ? 'ai-highlight-pulse' : ''
                            }`}
                          >
                            <div className="h-[18px] px-1.5 flex items-center justify-between text-[10px] font-extrabold text-black shrink-0" style={{ backgroundColor: ac.color }}>
                              <span className="truncate">♪ {ac.name}</span>
                              <span className="text-[8px] opacity-80">WAV</span>
                            </div>
                            <div className="flex-1 flex items-center gap-[1px] px-1 overflow-hidden">
                              {(peaks || Array.from({ length: 32 }, (_, i) => 0.25 + 0.5 * Math.abs(Math.sin(i * 0.45)))).map((pk, idx) => (
                                <div
                                  key={idx}
                                  className="flex-1 rounded-full opacity-85"
                                  style={{
                                    height: `${Math.max(12, Math.round(pk * 92))}%`,
                                    backgroundColor: ac.color,
                                  }}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}

                      {trackAutos.map((auto) => {
                        const clipW = Math.max(48, auto.durationBeats * beatW - 2);
                        const bodyH = trackH - 22;
                        const pts = [...auto.points].sort((a, b) => a.beat - b.beat);
                        const svgPath = pts
                          .map((pt, i) => {
                            const px = (pt.beat / Math.max(1, auto.durationBeats)) * clipW;
                            const py = (1 - pt.value) * bodyH;
                            return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
                          })
                          .join(' ');
                        const areaPath =
                          pts.length > 0
                            ? `${svgPath} L ${((pts[pts.length - 1].beat / Math.max(1, auto.durationBeats)) * clipW).toFixed(1)} ${bodyH} L ${((pts[0].beat / Math.max(1, auto.durationBeats)) * clipW).toFixed(1)} ${bodyH} Z`
                            : '';

                        return (
                          <div
                            key={auto.id}
                            onMouseDown={(e) => e.stopPropagation()}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              onUpdateProject((p) => ({ ...p, automationClips: (p.automationClips || []).filter((a) => a.id !== auto.id) }));
                            }}
                            style={{ left: auto.startBeat * beatW + 1, width: clipW, top: 2, height: trackH - 4, borderColor: auto.color }}
                            className={`absolute rounded-[5px] overflow-hidden border bg-[#1c1629]/92 flex flex-col select-none shadow-lg ${highlight?.automationClipId === auto.id ? 'ai-highlight-pulse' : ''}`}
                          >
                            <div className="h-[18px] px-1.5 flex items-center justify-between text-[10px] font-extrabold text-black shrink-0" style={{ backgroundColor: auto.color }}>
                              <span className="truncate">∿ {auto.name}</span>
                              <span className="text-[8px] opacity-80">Dbl-Click +Pt</span>
                            </div>
                            <div
                              data-auto-body
                              className="flex-1 relative cursor-crosshair"
                              onDoubleClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                const relX = (e.clientX - rect.left) / rect.width;
                                const relY = 1 - (e.clientY - rect.top) / rect.height;
                                const beat = Number((relX * auto.durationBeats).toFixed(2));
                                const value = Number(Math.max(0, Math.min(1, relY)).toFixed(3));
                                onUpdateProject((p) => ({
                                  ...p,
                                  automationClips: (p.automationClips || []).map((a) =>
                                    a.id === auto.id ? { ...a, points: [...a.points, { beat, value }].sort((x, y) => x.beat - y.beat) } : a
                                  ),
                                }));
                              }}
                            >
                              <svg width={clipW} height={bodyH} className="absolute inset-0 pointer-events-none">
                                {areaPath && <path d={areaPath} fill={auto.color} fillOpacity={0.22} />}
                                {svgPath && <path d={svgPath} fill="none" stroke={auto.color} strokeWidth={2.2} />}
                              </svg>
                              {pts.map((pt, idx) => (
                                <div
                                  key={idx}
                                  onMouseDown={(e) => dragAutomationPoint(e, auto, idx)}
                                  style={{ left: `${(pt.beat / Math.max(1, auto.durationBeats)) * 100}%`, top: `${(1 - pt.value) * 100}%` }}
                                  className="absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-[#12151d] border-2 border-white cursor-grab hover:scale-125 transition shadow"
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Single Full-Height Zero-Re-Render Playhead Beam */}
              <div
                ref={playheadBeamRef}
                style={{ left: HEADER_W, height: totalTracksHeight }}
                className="absolute top-0 w-[2px] bg-[#2ee6a6] shadow-[0_0_8px_#2ee6a6] pointer-events-none z-20 will-change-transform"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
