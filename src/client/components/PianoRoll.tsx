import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pencil,
  Eraser,
  MousePointer2,
  Sparkles,
  ArrowUp,
  ArrowDown,
  Wand2,
  Pin,
  CopyPlus,
  TrendingUp,
} from 'lucide-react';
import type { AiActivity, Channel, MidiCcEvent, MidiCcType, Note, Pattern, Project, SelectionContext } from '../../shared/types.js';
import { DRUM_MAP } from '../../shared/presets.js';
import { generateId, isMidiInScale, midiToNoteName } from '../../shared/theory.js';
import { audioEngine } from '../audio/AudioEngine.js';
import { playheadStore } from '../audio/playheadStore.js';

interface PianoRollProps {
  project: Project;
  selection: SelectionContext;
  highlight: AiActivity['highlight'] | null;
  onUpdateProject: (updater: (p: Project) => Project) => void;
  onUpdateSelection: (patch: Partial<SelectionContext>) => void;
  onSetLoopRange: (startBeat: number, endBeat: number) => void;
}

const MIN_MIDI = 24;
const MAX_MIDI = 96;
const ROW_H = 19;
const KEY_W = 74;

const CHORD_STAMPS: Record<string, number[]> = {
  none: [0],
  Major: [0, 4, 7],
  Minor: [0, 3, 7],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 10, 14],
  sus4: [0, 5, 7],
  dim: [0, 3, 6],
  Power5: [0, 7, 12],
};

export const PianoRoll: React.FC<PianoRollProps> = ({
  project,
  selection,
  highlight,
  onUpdateProject,
  onUpdateSelection,
  onSetLoopRange,
}) => {
  const [tool, setTool] = useState<'draw' | 'select' | 'erase'>('draw');
  const [snap, setSnap] = useState<number>(0.25);
  const [showGhost, setShowGhost] = useState(true);
  const [highlightScale, setHighlightScale] = useState(true);
  const [lastDuration, setLastDuration] = useState(0.5);
  const [slideMode, setSlideMode] = useState(false);
  const [chordStamp, setChordStamp] = useState<string>('none');
  const [beatWidth, setBeatWidth] = useState<number>(84);
  const [laneMode, setLaneMode] = useState<'velocity' | 'pan' | MidiCcType>('velocity');

  const gridRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const clipboardRef = useRef<Note[]>([]);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const dragState = useRef<{
    type: 'move' | 'resize' | 'ruler' | null;
    noteId?: string;
    startX: number;
    startY: number;
    origNotes: Array<{ id: string; beat: number; midi: number; duration: number }>;
    rulerStartBar?: number;
  }>({ type: null, startX: 0, startY: 0, origNotes: [] });

  const activePattern: Pattern =
    project.patterns.find((p) => p.id === project.activePatternId) || project.patterns[0];
  const activeChannel: Channel | undefined =
    project.channels.find((c) => c.id === project.activeChannelId) || project.channels[0];

  const notes: Note[] = activeChannel ? activePattern.channelNotes[activeChannel.id] || [] : [];
  const beatsPerBar = project.timeSignature[0] || 4;
  const totalBeats = Math.max(16, activePattern.lengthBeats);
  const totalBars = Math.ceil(totalBeats / beatsPerBar);

  // Zero-re-render 60fps playhead
  useEffect(() => {
    return playheadStore.subscribeBeat((beat) => {
      if (playheadRef.current) {
        const x = (beat % totalBeats) * beatWidth;
        playheadRef.current.style.transform = `translateX(${x.toFixed(1)}px)`;
      }
    });
  }, [beatWidth, totalBeats]);

  const rows = useMemo(() => {
    if (activeChannel?.type === 'drums') {
      return [...DRUM_MAP].reverse().map((d) => ({ midi: d.midi, label: d.name, isBlack: false, isC: d.midi === 36 }));
    }
    const list: Array<{ midi: number; label: string; isBlack: boolean; isC: boolean }> = [];
    for (let m = MAX_MIDI; m >= MIN_MIDI; m--) {
      const pc = m % 12;
      const isBlack = [1, 3, 6, 8, 10].includes(pc);
      list.push({ midi: m, label: midiToNoteName(m), isBlack, isC: pc === 0 });
    }
    return list;
  }, [activeChannel?.type]);

  const midiToRowIndex = (midi: number) => rows.findIndex((r) => r.midi === midi);

  const commitNotes = (updater: (prev: Note[]) => Note[]) => {
    if (!activeChannel) return;
    onUpdateProject((p) => ({
      ...p,
      patterns: p.patterns.map((pat) => {
        if (pat.id !== activePattern.id) return pat;
        const cur = pat.channelNotes[activeChannel.id] || [];
        return {
          ...pat,
          channelNotes: { ...pat.channelNotes, [activeChannel.id]: updater(cur) },
        };
      }),
    }));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selection.selectedNoteIds.length > 0) {
        e.preventDefault();
        const delSet = new Set(selection.selectedNoteIds);
        commitNotes((prev) => prev.filter((n) => !delSet.has(n.id)));
        onUpdateSelection({ selectedNoteIds: [] });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        onUpdateSelection({ selectedNoteIds: notes.map((n) => n.id) });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selection.selectedNoteIds.length > 0) {
        e.preventDefault();
        const selSet = new Set(selection.selectedNoteIds);
        clipboardRef.current = notes.filter((n) => selSet.has(n.id)).map((n) => ({ ...n }));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboardRef.current.length > 0) {
        e.preventDefault();
        const src = clipboardRef.current;
        const minB = Math.min(...src.map((n) => n.beat));
        const targetBar = Math.floor(playheadStore.getBeat() / beatsPerBar) * beatsPerBar;
        const offset = targetBar === minB ? beatsPerBar : targetBar - minB;
        const pasted: Note[] = src.map((n) => ({
          ...n,
          id: generateId('n'),
          beat: Math.max(0, Number((n.beat + offset).toFixed(4))),
        }));
        commitNotes((prev) => [...prev, ...pasted]);
        onUpdateSelection({ selectedNoteIds: pasted.map((n) => n.id) });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        duplicateNotes();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const duplicateNotes = () => {
    if (notes.length === 0) return;
    const targets =
      selection.selectedNoteIds.length > 0
        ? notes.filter((n) => selection.selectedNoteIds.includes(n.id))
        : notes;
    if (targets.length === 0) return;
    const minBeat = Math.min(...targets.map((n) => n.beat));
    const maxEnd = Math.max(...targets.map((n) => n.beat + n.duration));
    const span = Math.max(beatsPerBar, Math.ceil((maxEnd - minBeat) / beatsPerBar) * beatsPerBar);
    const copies: Note[] = targets.map((n) => ({
      ...n,
      id: generateId('n'),
      beat: Number((n.beat + span).toFixed(4)),
    }));
    commitNotes((prev) => [...prev, ...copies]);
    onUpdateSelection({ selectedNoteIds: copies.map((c) => c.id) });
  };

  const snapBeat = (raw: number) => (snap > 0 ? Math.max(0, Math.floor(raw / snap) * snap) : Math.max(0, raw));
  const snapRound = (raw: number) => (snap > 0 ? Math.max(0, Math.round(raw / snap) * snap) : Math.max(0, raw));

  const handleGridMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!activeChannel || !gridRef.current || e.button === 2) return;
    const rect = gridRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Marquee rubber-band selection in Select mode OR Shift/Ctrl+drag in Draw mode!
    if (tool === 'select' || e.shiftKey || e.ctrlKey) {
      setMarquee({ x1: x, y1: y, x2: x, y2: y });
      const onMove = (me: MouseEvent) => {
        const cx = me.clientX - rect.left;
        const cy = me.clientY - rect.top;
        setMarquee({ x1: x, y1: y, x2: cx, y2: cy });
      };
      const onUp = (ue: MouseEvent) => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        const cx = ue.clientX - rect.left;
        const cy = ue.clientY - rect.top;
        const left = Math.min(x, cx);
        const right = Math.max(x, cx);
        const top = Math.min(y, cy);
        const bottom = Math.max(y, cy);
        setMarquee(null);
        if (right - left < 4 && bottom - top < 4) {
          onUpdateSelection({ selectedNoteIds: [] });
          return;
        }
        const hitIds: string[] = [];
        for (const n of notes) {
          const rIdx = midiToRowIndex(n.midi);
          if (rIdx < 0) continue;
          const nL = n.beat * beatWidth;
          const nR = (n.beat + n.duration) * beatWidth;
          const nT = rIdx * ROW_H;
          const nB = nT + ROW_H;
          if (nR >= left && nL <= right && nB >= top && nT <= bottom) {
            hitIds.push(n.id);
          }
        }
        onUpdateSelection({ selectedNoteIds: hitIds });
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    const rowIdx = Math.floor(y / ROW_H);
    const row = rows[rowIdx];
    if (!row) return;

    const beat = snapBeat(x / beatWidth);
    if (tool === 'draw') {
      const intervals = activeChannel.type === 'drums' ? [0] : CHORD_STAMPS[chordStamp] || [0];
      const created: Note[] = intervals.map((semi) => ({
        id: generateId('n'),
        midi: Math.min(127, row.midi + semi),
        beat,
        duration: activeChannel.type === 'drums' ? 0.25 : Math.max(snap || 0.25, lastDuration),
        velocity: 0.82,
        slide: slideMode ? true : undefined,
      }));
      commitNotes((prev) => [...prev, ...created]);
      onUpdateSelection({ selectedNoteIds: created.map((c) => c.id) });
      for (const n of created) {
        audioEngine.triggerPreviewNote(activeChannel, n.midi, 0.82, 0.35);
      }
    }
  };

  const handleNoteMouseDown = (e: React.MouseEvent, note: Note, mode: 'move' | 'resize') => {
    e.stopPropagation();
    if (!activeChannel) return;

    if (e.button === 2 || tool === 'erase') {
      e.preventDefault();
      commitNotes((prev) => prev.filter((n) => n.id !== note.id));
      return;
    }

    const alreadySelected = selection.selectedNoteIds.includes(note.id);
    const activeIds = e.shiftKey
      ? Array.from(new Set([...selection.selectedNoteIds, note.id]))
      : alreadySelected && selection.selectedNoteIds.length > 1
      ? selection.selectedNoteIds
      : [note.id];

    onUpdateSelection({ selectedNoteIds: activeIds });
    audioEngine.triggerPreviewNote(activeChannel, note.midi, note.velocity, 0.3);

    const activeIdSet = new Set(activeIds);
    const origNotes = notes
      .filter((n) => activeIdSet.has(n.id))
      .map((n) => ({ id: n.id, beat: n.beat, midi: n.midi, duration: n.duration }));

    dragState.current = {
      type: mode,
      noteId: note.id,
      startX: e.clientX,
      startY: e.clientY,
      origNotes,
    };

    const onMove = (me: MouseEvent) => {
      const st = dragState.current;
      if (!st.type || st.origNotes.length === 0) return;
      const dxBeats = (me.clientX - st.startX) / beatWidth;
      const dyRows = Math.round((me.clientY - st.startY) / ROW_H);
      const mapById = new Map(st.origNotes.map((o) => [o.id, o]));

      if (st.type === 'move') {
        commitNotes((prev) =>
          prev.map((n) => {
            const orig = mapById.get(n.id);
            if (!orig) return n;
            const nextBeat = snapRound(orig.beat + dxBeats);
            const origRowIdx = midiToRowIndex(orig.midi);
            const targetRow = rows[Math.max(0, Math.min(rows.length - 1, origRowIdx + dyRows))];
            const nextMidi = targetRow ? targetRow.midi : orig.midi;
            return { ...n, beat: nextBeat, midi: nextMidi };
          })
        );
      } else if (st.type === 'resize') {
        commitNotes((prev) =>
          prev.map((n) => {
            const orig = mapById.get(n.id);
            if (!orig) return n;
            const nextDur = Math.max(snap || 0.125, snapRound(orig.duration + dxBeats));
            if (n.id === st.noteId) setLastDuration(nextDur);
            return { ...n, duration: nextDur };
          })
        );
      }
    };

    const onUp = () => {
      dragState.current.type = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleRulerMouseDown = (barNum: number) => {
    onUpdateSelection({ selectedBarRange: [barNum, barNum] });
    dragState.current.type = 'ruler';
    dragState.current.rulerStartBar = barNum;
    const onUp = () => {
      dragState.current.type = null;
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mouseup', onUp);
  };

  const handleRulerMouseEnter = (barNum: number) => {
    if (dragState.current.type === 'ruler' && dragState.current.rulerStartBar !== undefined) {
      const a = Math.min(dragState.current.rulerStartBar, barNum);
      const b = Math.max(dragState.current.rulerStartBar, barNum);
      onUpdateSelection({ selectedBarRange: [a, b] });
    }
  };

  const quickTransform = (op: 'quantize' | 'humanize' | 'strum' | 'legato' | 'up' | 'down') => {
    commitNotes((prev) => {
      if (op === 'strum') {
        const byBeat = new Map<number, Note[]>();
        for (const n of prev) {
          const b = Math.round(n.beat * 16) / 16;
          const arr = byBeat.get(b) || [];
          arr.push(n);
          byBeat.set(b, arr);
        }
        const upd = new Map<string, Partial<Note>>();
        for (const grp of byBeat.values()) {
          grp.sort((a, b) => a.midi - b.midi);
          grp.forEach((n, idx) => {
            const off = idx * 0.045;
            upd.set(n.id, { beat: Number((n.beat + off).toFixed(4)), duration: Math.max(0.1, Number((n.duration - off).toFixed(4))) });
          });
        }
        return prev.map((n) => (upd.has(n.id) ? { ...n, ...upd.get(n.id)! } : n));
      }
      if (op === 'legato') {
        const sorted = [...prev].sort((a, b) => a.beat - b.beat);
        const upd = new Map<string, number>();
        for (const n of sorted) {
          const next = sorted.find((x) => x.beat > n.beat + 0.02);
          if (next) upd.set(n.id, Math.max(0.125, Number((next.beat - n.beat).toFixed(4))));
        }
        return prev.map((n) => (upd.has(n.id) ? { ...n, duration: upd.get(n.id)! } : n));
      }
      return prev.map((n) => {
        if (op === 'quantize') return { ...n, beat: Math.round(n.beat / (snap || 0.25)) * (snap || 0.25) };
        if (op === 'humanize') {
          return {
            ...n,
            beat: Math.max(0, Number((n.beat + (Math.random() * 2 - 1) * 0.02).toFixed(4))),
            velocity: Math.max(0.2, Math.min(1, Number((n.velocity + (Math.random() * 2 - 1) * 0.1).toFixed(3)))),
          };
        }
        if (op === 'up') return { ...n, midi: Math.min(127, n.midi + 12) };
        return { ...n, midi: Math.max(0, n.midi - 12) };
      });
    });
  };

  const ghostNotes = useMemo(() => {
    if (!showGhost || !activeChannel || activeChannel.type === 'drums') return [];
    const list: Array<{ note: Note; color: string }> = [];
    for (const ch of project.channels) {
      if (ch.id === activeChannel.id || ch.type === 'drums') continue;
      for (const n of activePattern.channelNotes[ch.id] || []) {
        list.push({ note: n, color: ch.color });
      }
    }
    return list;
  }, [activeChannel, activePattern, project.channels, showGhost]);

  if (!activeChannel) {
    return (
      <div className="h-full flex items-center justify-center text-slate-400 text-sm">
        Add an instrument in the Channel Rack to open the Piano Roll.
      </div>
    );
  }

  const gridWidth = totalBeats * beatWidth;
  const gridHeight = rows.length * ROW_H;
  const barPx = beatsPerBar * beatWidth;
  const stepPx = beatWidth / 4;

  // Pure GPU CSS vertical grid lines (crisp matte charcoal grid)
  const gridLinesBg = `
    repeating-linear-gradient(to right, rgba(110,118,136,0.42) 0, rgba(110,118,136,0.42) 1px, transparent 1px, transparent ${barPx}px),
    repeating-linear-gradient(to right, rgba(66,72,86,0.45) 0, rgba(66,72,86,0.45) 1px, transparent 1px, transparent ${beatWidth}px),
    repeating-linear-gradient(to right, rgba(42,46,56,0.45) 0, rgba(42,46,56,0.45) 1px, transparent 1px, transparent ${stepPx}px)
  `;

  return (
    <div className="flex flex-col h-full bg-[#131418] overflow-hidden">
      {/* Studio Piano Roll Toolbar */}
      <div className="px-3 py-2 daw-toolbar flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <select
            value={activeChannel.id}
            onChange={(e) => {
              onUpdateProject((p) => ({ ...p, activeChannelId: e.target.value }));
              onUpdateSelection({ selectedChannelId: e.target.value });
            }}
            className="daw-select px-2 py-1 text-xs font-bold"
          >
            {project.channels.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.type})</option>
            ))}
          </select>

          <select
            value={activePattern.id}
            onChange={(e) => {
              onUpdateProject((p) => ({ ...p, activePatternId: e.target.value }));
              onUpdateSelection({ selectedPatternId: e.target.value });
            }}
            className="daw-select px-2 py-1 text-xs text-[#cfd4de]"
          >
            {project.patterns.map((pat) => (
              <option key={pat.id} value={pat.id}>{pat.name}</option>
            ))}
          </select>

          <div className="flex items-center daw-well rounded-md p-0.5 gap-0.5">
            {(
              [
                ['draw', <Pencil className="w-3.5 h-3.5" />, 'Draw Notes (Right-click to erase)'],
                ['select', <MousePointer2 className="w-3.5 h-3.5" />, 'Marquee Select Notes'],
                ['erase', <Eraser className="w-3.5 h-3.5" />, 'Erase Notes'],
              ] as const
            ).map(([id, icon, title]) => (
              <button
                key={id}
                onClick={() => setTool(id)}
                className={`p-1.5 rounded-[4px] transition ${tool === id ? 'bg-[#ff9830] text-black shadow-xs' : 'text-[#8c93a3] hover:text-white hover:bg-white/5'}`}
                title={title}
              >
                {icon}
              </button>
            ))}
          </div>

          {activeChannel.type !== 'drums' && (
            <button
              onClick={() => setSlideMode((s) => !s)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-bold border transition ${
                slideMode
                  ? 'bg-[#2ee6a6]/18 border-[#2ee6a6] text-[#34efb0]'
                  : 'daw-btn text-[#9aa1b0]'
              }`}
              title="FL Studio Slide Note mode — overlap a sustained note to glide pitch!"
            >
              <TrendingUp className="w-3.5 h-3.5" /> Slide
            </button>
          )}

          {activeChannel.type !== 'drums' && (
            <select
              value={chordStamp}
              onChange={(e) => setChordStamp(e.target.value)}
              className="daw-select px-2 py-1 text-xs"
            >
              <option value="none">Stamp: Single</option>
              {Object.keys(CHORD_STAMPS).filter((k) => k !== 'none').map((k) => (
                <option key={k} value={k}>Stamp: {k}</option>
              ))}
            </select>
          )}

          <select
            value={snap}
            onChange={(e) => setSnap(Number(e.target.value))}
            className="daw-select px-2 py-1 text-xs"
          >
            <option value={1}>1/4</option>
            <option value={0.5}>1/8</option>
            <option value={0.25}>1/16</option>
            <option value={0.125}>1/32</option>
            <option value={1 / 3}>1/8T</option>
            <option value={0}>Off</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button onClick={() => quickTransform('quantize')} className="daw-btn px-2 py-1 rounded text-[11px] text-[#e4e7ec] flex items-center gap-1">
            <Wand2 className="w-3 h-3 text-[#38bdf8]" /> Quantize
          </button>
          <button onClick={() => quickTransform('strum')} className="daw-btn px-2 py-1 rounded text-[11px] text-[#cfd4de]">Strum</button>
          <button onClick={() => quickTransform('legato')} className="daw-btn px-2 py-1 rounded text-[11px] text-[#cfd4de]">Legato</button>
          <button onClick={() => quickTransform('humanize')} className="daw-btn px-2 py-1 rounded text-[11px] text-[#e4e7ec] flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-[#34efb0]" /> Humanize
          </button>
          <button onClick={duplicateNotes} className="daw-btn px-2 py-1 rounded text-[11px] text-[#e4e7ec] flex items-center gap-1" title="Ctrl+B">
            <CopyPlus className="w-3 h-3 text-[#ffa23a]" /> Dup
          </button>
          <button onClick={() => quickTransform('down')} className="daw-btn px-1.5 py-1 rounded text-[11px] text-[#cfd4de]"><ArrowDown className="w-3 h-3 inline" /></button>
          <button onClick={() => quickTransform('up')} className="daw-btn px-1.5 py-1 rounded text-[11px] text-[#cfd4de]"><ArrowUp className="w-3 h-3 inline" /></button>
          <input type="range" min={44} max={148} value={beatWidth} onChange={(e) => setBeatWidth(Number(e.target.value))} className="daw-slider w-16" title="Horizontal Zoom" />
          <label className="flex items-center gap-1 text-[11px] text-[#9aa1b0] cursor-pointer">
            <input type="checkbox" checked={highlightScale} onChange={(e) => setHighlightScale(e.target.checked)} className="accent-[#ff9830]" /> Scale
          </label>
          <label className="flex items-center gap-1 text-[11px] text-[#9aa1b0] cursor-pointer">
            <input type="checkbox" checked={showGhost} onChange={(e) => setShowGhost(e.target.checked)} className="accent-[#ff9830]" /> Ghost
          </label>
          {selection.selectedBarRange && (
            <button
              onClick={() => onSetLoopRange((selection.selectedBarRange![0] - 1) * beatsPerBar, selection.selectedBarRange![1] * beatsPerBar)}
              className="px-2 py-1 rounded bg-[#2ee6a6]/15 border border-[#2ee6a6]/45 text-[11px] font-bold text-[#34efb0] flex items-center gap-1"
            >
              <Pin className="w-3 h-3" /> Loop {selection.selectedBarRange[0]}–{selection.selectedBarRange[1]}
            </button>
          )}
        </div>
      </div>

      {/* Main Scrollable Piano Roll */}
      <div className="flex-1 overflow-auto relative">
        <div style={{ width: KEY_W + gridWidth }} className="relative">
          {/* Sticky Bar Ruler */}
          <div className="sticky top-0 z-30 flex bg-[#1b1d23] border-b border-[#0a0b0d] shadow-md h-7">
            <div style={{ width: KEY_W }} className="sticky left-0 z-40 bg-[#1b1d23] border-r border-[#0a0b0d] flex items-center justify-center text-[9.5px] tracking-widest text-[#8c93a3] font-extrabold">
              {activeChannel.type === 'drums' ? 'PADS' : 'KEYS'}
            </div>
            <div className="flex relative" style={{ width: gridWidth }}>
              {Array.from({ length: totalBars }, (_, idx) => {
                const barNum = idx + 1;
                const isSelectedBar =
                  selection.selectedBarRange && barNum >= selection.selectedBarRange[0] && barNum <= selection.selectedBarRange[1];
                return (
                  <div
                    key={barNum}
                    onMouseDown={() => handleRulerMouseDown(barNum)}
                    onMouseEnter={() => handleRulerMouseEnter(barNum)}
                    style={{ width: barPx }}
                    className={`h-full border-r border-[#2d323c] px-2 flex items-center text-[11px] lcd-font cursor-pointer select-none transition ${
                      isSelectedBar ? 'bg-[#2ee6a6]/22 text-[#34efb0] font-bold' : idx % 2 === 0 ? 'bg-[#20232b] text-[#e4e7ec] font-bold' : 'bg-[#181a1f] text-[#7b8291]'
                    }`}
                  >
                    {barNum}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex relative">
            {/* Realistic 3D Piano Keys */}
            <div style={{ width: KEY_W, height: gridHeight }} className="sticky left-0 z-20 bg-[#111215] border-r border-[#0a0b0d] shadow-[2px_0_8px_rgba(0,0,0,0.5)] shrink-0">
              {rows.map((r) => (
                <div
                  key={r.midi}
                  onMouseDown={() => audioEngine.triggerPreviewNote(activeChannel, r.midi, 0.85, 0.45)}
                  style={{ height: ROW_H }}
                  className={`flex items-center justify-end pr-2 text-[10px] border-b cursor-pointer active:brightness-125 select-none transition-colors ${
                    activeChannel.type === 'drums'
                      ? 'bg-gradient-to-b from-[#252831] to-[#1e2128] hover:brightness-115 text-[#e4e7ec] border-[#111215] font-semibold'
                      : r.isBlack
                      ? 'bg-gradient-to-r from-[#23262e] via-[#14161b] to-[#0a0b0e] text-[#8c93a3] border-[#0a0b0e] w-[72%] rounded-r-sm shadow-[2px_1px_4px_rgba(0,0,0,0.7)]'
                      : r.isC
                      ? 'bg-gradient-to-r from-[#dce2ec] to-[#f8fafc] text-[#0f172a] border-[#94a3b8] font-extrabold'
                      : 'bg-gradient-to-r from-[#cbd2de] to-[#e8edf5] text-[#334155] border-[#94a3b8]/60 hover:bg-white'
                  }`}
                >
                  <span className="truncate">{r.label}</span>
                </div>
              ))}
            </div>

            {/* GPU-Optimized Note Grid */}
            <div
              ref={gridRef}
              onMouseDown={handleGridMouseDown}
              onContextMenu={(e) => e.preventDefault()}
              style={{ width: gridWidth, height: gridHeight, backgroundImage: gridLinesBg }}
              className="relative cursor-crosshair"
            >
              {/* Pitch Rows */}
              {rows.map((r, idx) => {
                const inScale =
                  !highlightScale || activeChannel.type === 'drums' || isMidiInScale(r.midi, project.key, project.scale);
                return (
                  <div
                    key={r.midi}
                    style={{ top: idx * ROW_H, height: ROW_H }}
                    className={`absolute left-0 right-0 border-b pointer-events-none ${
                      r.isC ? 'border-[#3d4352]' : 'border-[#1d2027]'
                    } ${r.isBlack ? 'bg-[#111216]/85' : inScale ? 'bg-[#1d2028]/70' : 'bg-[#15171c]/80'}`}
                  />
                );
              })}

              {selection.selectedBarRange && (
                <div
                  className="absolute top-0 bottom-0 bg-[#2ee6a6]/10 border-x border-[#2ee6a6]/50 pointer-events-none"
                  style={{
                    left: (selection.selectedBarRange[0] - 1) * barPx,
                    width: (selection.selectedBarRange[1] - selection.selectedBarRange[0] + 1) * barPx,
                  }}
                />
              )}

              {ghostNotes.map(({ note, color }) => {
                const rIdx = midiToRowIndex(note.midi);
                if (rIdx < 0) return null;
                return (
                  <div
                    key={`g_${note.id}`}
                    style={{
                      left: note.beat * beatWidth,
                      top: rIdx * ROW_H + 2,
                      width: Math.max(6, note.duration * beatWidth - 1),
                      height: ROW_H - 4,
                      backgroundColor: color,
                    }}
                    className="absolute rounded-[2px] opacity-18 pointer-events-none"
                  />
                );
              })}

              {notes.map((note) => {
                const rIdx = midiToRowIndex(note.midi);
                if (rIdx < 0) return null;
                const isSel = selection.selectedNoteIds.includes(note.id);
                const isAiNew = highlight?.noteIds?.includes(note.id);
                return (
                  <div
                    key={note.id}
                    onMouseDown={(e) => handleNoteMouseDown(e, note, 'move')}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      commitNotes((prev) => prev.map((x) => (x.id === note.id ? { ...x, slide: !x.slide } : x)));
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      commitNotes((prev) => prev.filter((x) => x.id !== note.id));
                    }}
                    style={{
                      left: note.beat * beatWidth,
                      top: rIdx * ROW_H + 1,
                      width: Math.max(11, note.duration * beatWidth - 1),
                      height: ROW_H - 2,
                      backgroundColor: note.slide ? '#2ee6a6' : activeChannel.color,
                      opacity: 0.6 + note.velocity * 0.4,
                    }}
                    className={`absolute rounded-[4px] cursor-grab active:cursor-grabbing flex items-center justify-between px-1 overflow-hidden select-none border shadow-sm ${
                      isAiNew
                        ? 'border-[#2ee6a6] ring-2 ring-[#2ee6a6]/80'
                        : isSel
                        ? 'border-white ring-1 ring-white'
                        : 'border-black/45'
                    }`}
                  >
                    <span className="text-[9px] font-extrabold text-black/90 truncate pointer-events-none">
                      {note.slide ? '◿ ' : ''}
                      {midiToNoteName(note.midi)}
                    </span>
                    <div onMouseDown={(e) => handleNoteMouseDown(e, note, 'resize')} className="w-2 h-full cursor-ew-resize hover:bg-white/40 -mr-1 shrink-0" />
                  </div>
                );
              })}

              {/* Marquee Rubber-Band Selection Box */}
              {marquee && (
                <div
                  style={{
                    left: Math.min(marquee.x1, marquee.x2),
                    top: Math.min(marquee.y1, marquee.y2),
                    width: Math.abs(marquee.x2 - marquee.x1),
                    height: Math.abs(marquee.y2 - marquee.y1),
                  }}
                  className="absolute bg-[#38bdf8]/20 border border-[#38bdf8] rounded-xs pointer-events-none z-30"
                />
              )}

              {/* Zero-re-render Playhead */}
              <div
                ref={playheadRef}
                className="absolute top-0 bottom-0 left-0 w-[2px] bg-[#2ee6a6] shadow-[0_0_8px_#2ee6a6] pointer-events-none z-20 will-change-transform"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Expressive Velocity / Pan / MIDI CC64 Sustain / CC11 Expression / CC1 Mod / PitchBend Lane */}
      <div className="h-24 bg-[#121317] border-t border-[#0a0b0d] flex shrink-0 overflow-hidden">
        <div style={{ width: KEY_W }} className="bg-[#181a1f] border-r border-[#0a0b0d] grid grid-cols-2 gap-0.5 p-1 shrink-0 content-center">
          {(
            [
              ['velocity', 'VEL', '#ff9830'],
              ['pan', 'PAN', '#38bdf8'],
              ['sustain', 'SUS', '#2ee6a6'],
              ['expression', 'EXP', '#c084fc'],
              ['modWheel', 'MOD', '#f472b6'],
              ['pitchBend', 'BND', '#fbbf24'],
            ] as const
          ).map(([mode, lbl, col]) => (
            <button
              key={mode}
              onClick={() => setLaneMode(mode)}
              style={laneMode === mode ? { backgroundColor: col, color: '#000' } : undefined}
              className={`py-0.5 rounded text-[8.5px] font-extrabold tracking-wider transition ${
                laneMode === mode ? '' : 'text-[#7b8291] hover:text-white bg-[#111215]'
              }`}
              title={mode === 'sustain' ? 'Sustain Pedal (CC64)' : mode === 'expression' ? 'Expression Dynamics (CC11)' : mode === 'modWheel' ? 'Mod Wheel Vibrato (CC1)' : mode === 'pitchBend' ? 'Pitch Bend (-1..+1)' : lbl}
            >
              {lbl}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-x-auto relative">
          {laneMode === 'velocity' || laneMode === 'pan' ? (
            <div style={{ width: gridWidth }} className="h-full relative">
              {laneMode === 'pan' && <div className="absolute left-0 right-0 top-1/2 border-t border-dashed border-[#344058]" />}
              {notes.map((n) => {
                const heightPct = laneMode === 'velocity' ? Math.round(n.velocity * 84) : Math.round(((n.pan ?? 0) + 1) * 42);
                const col = laneMode === 'pan' ? '#38bdf8' : activeChannel.color;
                return (
                  <div
                    key={`v_${n.id}`}
                    onMouseDown={(e) => {
                      const rect = e.currentTarget.parentElement!.getBoundingClientRect();
                      const updateFromY = (clientY: number) => {
                        const rel = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
                        if (laneMode === 'velocity') {
                          const vel = Math.max(0.1, Math.min(1, Number(rel.toFixed(2))));
                          commitNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, velocity: vel } : x)));
                        } else {
                          const pan = Number((rel * 2 - 1).toFixed(2));
                          commitNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, pan } : x)));
                        }
                      };
                      updateFromY(e.clientY);
                      const onMove = (me: MouseEvent) => updateFromY(me.clientY);
                      const onUp = () => {
                        window.removeEventListener('mousemove', onMove);
                        window.removeEventListener('mouseup', onUp);
                      };
                      window.addEventListener('mousemove', onMove);
                      window.addEventListener('mouseup', onUp);
                    }}
                    style={{ left: n.beat * beatWidth + 4, height: `${Math.max(10, heightPct)}%` }}
                    className="absolute bottom-1 w-2 flex flex-col items-center cursor-ns-resize group"
                  >
                    <div className="w-2.5 h-2.5 rounded-full border border-black/50 -mt-1 shrink-0 group-hover:scale-125 transition" style={{ backgroundColor: col }} />
                    <div className="w-[2px] flex-1 opacity-80" style={{ backgroundColor: col }} />
                  </div>
                );
              })}
            </div>
          ) : (
            (() => {
              const ccType = laneMode as MidiCcType;
              const ccColor = ccType === 'sustain' ? '#2ee6a6' : ccType === 'expression' ? '#c084fc' : ccType === 'modWheel' ? '#f472b6' : '#fbbf24';
              const ccEvents: MidiCcEvent[] = (activePattern.channelCC?.[activeChannel.id] || [])
                .filter((ev) => ev.cc === ccType)
                .sort((a, b) => a.beat - b.beat);
              const laneH = 92;
              const valToY = (v: number) =>
                ccType === 'pitchBend' ? (1 - (v + 1) / 2) * (laneH - 12) + 6 : (1 - v) * (laneH - 12) + 6;
              const pathD = ccEvents
                .map((ev, i) => `${i === 0 ? 'M' : 'L'} ${(ev.beat * beatWidth).toFixed(1)} ${valToY(ev.value).toFixed(1)}`)
                .join(' ');
              const drawCcPoint = (clientX: number, clientY: number, rect: DOMRect) => {
                const rawBeat = Math.max(0, (clientX - rect.left) / beatWidth);
                const beat = snap > 0 ? Math.round(rawBeat / snap) * snap : Number(rawBeat.toFixed(2));
                const relY = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
                const value =
                  ccType === 'sustain'
                    ? relY >= 0.45 ? 1 : 0
                    : ccType === 'pitchBend'
                    ? Number((relY * 2 - 1).toFixed(2))
                    : Number(relY.toFixed(2));
                onUpdateProject((p) => ({
                  ...p,
                  patterns: p.patterns.map((pat) => {
                    if (pat.id !== activePattern.id) return pat;
                    const cur = pat.channelCC?.[activeChannel.id] || [];
                    const filtered = cur.filter((x) => !(x.cc === ccType && Math.abs(x.beat - beat) < Math.max(0.12, snap * 0.5)));
                    const nextEv: MidiCcEvent = { id: generateId('cc'), cc: ccType, beat, value };
                    return {
                      ...pat,
                      channelCC: {
                        ...(pat.channelCC || {}),
                        [activeChannel.id]: [...filtered, nextEv].sort((a, b) => a.beat - b.beat),
                      },
                    };
                  }),
                }));
              };
              return (
                <div
                  style={{ width: gridWidth, height: laneH }}
                  className="relative cursor-crosshair select-none"
                  onMouseDown={(e) => {
                    if (e.button === 2) {
                      e.preventDefault();
                      onUpdateProject((p) => ({
                        ...p,
                        patterns: p.patterns.map((pat) =>
                          pat.id === activePattern.id
                            ? { ...pat, channelCC: { ...(pat.channelCC || {}), [activeChannel.id]: (pat.channelCC?.[activeChannel.id] || []).filter((x) => x.cc !== ccType) } }
                            : pat
                        ),
                      }));
                      return;
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    drawCcPoint(e.clientX, e.clientY, rect);
                    const onMove = (me: MouseEvent) => drawCcPoint(me.clientX, me.clientY, rect);
                    const onUp = () => {
                      window.removeEventListener('mousemove', onMove);
                      window.removeEventListener('mouseup', onUp);
                    };
                    window.addEventListener('mousemove', onMove);
                    window.addEventListener('mouseup', onUp);
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  title={`Click/drag to draw ${ccType} curve • Right-click to clear ${ccType} lane`}
                >
                  {ccType === 'pitchBend' && <div className="absolute left-0 right-0 top-1/2 border-t border-dashed border-[#344058]" />}
                  <svg width={gridWidth} height={laneH} className="absolute inset-0 pointer-events-none">
                    {pathD && <path d={pathD} fill="none" stroke={ccColor} strokeWidth={2} />}
                    {ccEvents.map((ev) => (
                      <circle key={ev.id} cx={ev.beat * beatWidth} cy={valToY(ev.value)} r={3.5} fill={ccColor} stroke="#0b0c0e" strokeWidth={1.2} />
                    ))}
                  </svg>
                  {ccEvents.length === 0 && (
                    <span className="absolute left-3 top-2 text-[10px] text-[#636a78] pointer-events-none">
                      Click & drag to draw {ccType === 'sustain' ? 'Sustain Pedal (ON/OFF)' : ccType} • Right-click to clear
                    </span>
                  )}
                </div>
              );
            })()
          )}
        </div>
      </div>
    </div>
  );
};
