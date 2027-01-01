import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Square,
  Repeat,
  Undo2,
  Redo2,
  Download,
  Sliders,
  Music,
  Grid,
  LayoutList,
  Waves,
  Flame,
  Library,
  FileAudio,
  Timer,
  Volume2,
  FolderOpen,
  Save,
  FilePlus2,
  Cpu,
  Circle,
  Mic,
  Keyboard,
} from 'lucide-react';
import type { PlaybackMode, Project, ScaleName, SelectionContext, TransportState } from '../../shared/types.js';
import { audioEngine } from '../audio/AudioEngine.js';
import { playheadStore } from '../audio/playheadStore.js';

interface TopBarProps {
  project: Project;
  transport: TransportState;
  activeView: SelectionContext['activeView'];
  connected: boolean;
  installedSfCount: number;
  typingOctave: number;
  audioState: AudioContextState | 'uninitialized';
  midiRecording: boolean;
  onToggleMidiRecord: () => void;
  micRecording: boolean;
  onToggleMicRecord: () => void;
  midiDeviceCount: number;
  onTestAudio: () => void;
  onSelectView: (view: SelectionContext['activeView']) => void;
  onUpdateProject: (updater: (p: Project) => Project) => void;
  onUpdateTransport: (patch: Partial<TransportState>, cmd?: 'play' | 'pause' | 'stop' | 'seek') => void;
  onUndo: () => void;
  onRedo: () => void;
  onExportWav: (liveBounce: boolean) => void;
  onExportMidi: () => void;
  onOpenSoundFonts: () => void;
  onOpenClaudeModal: () => void;
  exportingWav: boolean;
}

const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SCALES: ScaleName[] = [
  'minor', 'major', 'dorian', 'phrygian', 'lydian', 'mixolydian',
  'harmonicMinor', 'pentatonicMinor', 'pentatonicMajor', 'blues',
];

export const TopBar: React.FC<TopBarProps> = ({
  project,
  transport,
  activeView,
  connected,
  installedSfCount,
  typingOctave,
  audioState,
  midiRecording,
  onToggleMidiRecord,
  micRecording,
  onToggleMicRecord,
  midiDeviceCount,
  onTestAudio,
  onSelectView,
  onUpdateProject,
  onUpdateTransport,
  onUndo,
  onRedo,
  onExportWav,
  onExportMidi,
  onOpenSoundFonts,
  onOpenClaudeModal,
  exportingWav,
}) => {
  const scopeRef = useRef<HTMLCanvasElement | null>(null);
  const posLcdRef = useRef<HTMLSpanElement | null>(null);
  const cpuBarRef = useRef<HTMLDivElement | null>(null);
  const cpuTextRef = useRef<HTMLSpanElement | null>(null);
  const [showFileMenu, setShowFileMenu] = useState(false);
  const [savedProjects, setSavedProjects] = useState<Array<{ name: string; filename: string }>>([]);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const beatsPerBar = project.timeSignature[0] || 4;

  // Zero-re-render 60fps LCD position readout
  useEffect(() => {
    return playheadStore.subscribeBeat((beat) => {
      const el = posLcdRef.current;
      if (!el) return;
      const barNum = Math.floor(beat / beatsPerBar) + 1;
      const beatInBar = Math.floor(beat % beatsPerBar) + 1;
      const tick = Math.floor((beat % 1) * 100);
      el.textContent = `${String(barNum).padStart(2, '0')}:${beatInBar}:${String(tick).padStart(2, '0')}`;
    });
  }, [beatsPerBar]);

  // Zero-re-render CPU & Voice telemetry meter
  useEffect(() => {
    return playheadStore.subscribeStats((stats) => {
      if (cpuBarRef.current) {
        cpuBarRef.current.style.width = `${Math.max(4, Math.min(100, stats.cpuLoadPct))}%`;
        cpuBarRef.current.style.backgroundColor =
          stats.cpuLoadPct > 75 ? '#ef4444' : stats.cpuLoadPct > 45 ? '#f5d03b' : '#2ee6a6';
      }
      if (cpuTextRef.current) {
        cpuTextRef.current.textContent = `${stats.cpuLoadPct}% • ${stats.activeVoices}v`;
      }
    });
  }, []);

  // Live Master Spectrum & Oscilloscope Canvas (60fps GPU-friendly, zero React state)
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const canvas = scopeRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.fillStyle = '#0c0f15';
          ctx.fillRect(0, 0, w, h);

          const spec = audioEngine.getMasterSpectrum();
          const barCount = 26;
          const step = Math.max(1, Math.floor(spec.length / barCount));
          const barW = w / barCount - 1;
          for (let i = 0; i < barCount; i++) {
            const val = spec[i * step] / 255;
            const barH = Math.max(1, val * (h - 3));
            ctx.fillStyle = val > 0.8 ? '#ff5555' : val > 0.45 ? '#ff9f2e' : '#2ee6a6';
            ctx.fillRect(i * (barW + 1), h - barH, barW, barH);
          }

          const wave = audioEngine.getMasterWaveform();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          for (let i = 0; i < wave.length; i += 2) {
            const x = (i / wave.length) * w;
            const y = (wave[i] / 255) * h;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const openFileMenu = async () => {
    const next = !showFileMenu;
    setShowFileMenu(next);
    if (next) {
      try {
        const r = await fetch('/api/projects');
        if (r.ok) setSavedProjects(await r.json());
      } catch {
        // ignore
      }
    }
  };

  const handleSaveProject = async () => {
    try {
      await fetch('/api/projects/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: project.name }),
      });
      setSaveToast('Saved!');
      setTimeout(() => setSaveToast(null), 1600);
      setShowFileMenu(false);
    } catch {
      // ignore
    }
  };

  const handleLoadProject = async (name: string) => {
    try {
      await fetch('/api/projects/load', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      setShowFileMenu(false);
    } catch {
      // ignore
    }
  };

  const handleNewBlank = async () => {
    try {
      await fetch('/api/project/new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'New Song', bpm: 120, key: 'C', scale: 'minor' }),
      });
      setShowFileMenu(false);
    } catch {
      // ignore
    }
  };

  const tabs: Array<{ id: SelectionContext['activeView']; label: string; icon: React.ReactNode }> = [
    { id: 'channel-rack', label: 'Channel Rack', icon: <Grid className="w-3.5 h-3.5" /> },
    { id: 'piano-roll', label: 'Piano Roll', icon: <Music className="w-3.5 h-3.5" /> },
    { id: 'playlist', label: 'Playlist', icon: <LayoutList className="w-3.5 h-3.5" /> },
    { id: 'mixer', label: 'Mixer', icon: <Sliders className="w-3.5 h-3.5" /> },
    { id: 'synth', label: 'Instrument', icon: <Waves className="w-3.5 h-3.5" /> },
  ];

  return (
    <header className="bg-gradient-to-b from-[#212734] to-[#181d27] border-b border-[#2f384b] shrink-0 shadow-lg z-40">
      {/* Row 1: Brand + File Menu + Workspace View Tabs + Actions */}
      <div className="h-11 px-3 flex items-center justify-between gap-2 border-b border-[#283042]">
        <div className="flex items-center gap-2 min-w-0 shrink-0 relative">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#ffb347] via-[#ff8c32] to-[#d93d1a] flex items-center justify-center shadow-md shadow-orange-500/25 shrink-0">
            <Flame className="w-4 h-4 text-white fill-white/25" />
          </div>
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-extrabold tracking-wide text-[#ff9f2e] whitespace-nowrap">
              GRAVYLOOPS
            </span>
            <button
              onClick={() => void openFileMenu()}
              className="px-1.5 py-0.5 rounded bg-[#141922] hover:bg-[#242c3e] border border-[#2f384b] text-[10px] font-semibold text-slate-300 flex items-center gap-1"
              title="Project File Menu (New / Save / Load)"
            >
              <FolderOpen className="w-3 h-3 text-[#ff9f2e]" />
              <span>File</span>
            </button>
            <input
              value={project.name}
              onChange={(e) => onUpdateProject((p) => ({ ...p, name: e.target.value }))}
              className="bg-transparent text-xs font-semibold text-slate-100 focus:outline-none focus:bg-[#11141a] rounded px-1 py-0.5 w-28 truncate"
              title="Song Title"
            />
            <span className={`text-[10px] font-semibold whitespace-nowrap ${connected ? 'text-[#2ee6a6]' : 'text-rose-400'}`}>
              • {saveToast || (connected ? 'Live' : 'Sync')}
            </span>
          </div>

          {showFileMenu && (
            <div className="absolute left-0 top-9 w-64 bg-[#1c222e] border border-[#3a465e] rounded-xl shadow-2xl p-2 z-50 space-y-1.5 text-xs">
              <button onClick={() => void handleNewBlank()} className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[#283245] flex items-center gap-2 text-slate-200">
                <FilePlus2 className="w-3.5 h-3.5 text-[#38bdf8]" /> New Blank Song
              </button>
              <button onClick={() => void handleSaveProject()} className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[#283245] flex items-center gap-2 text-slate-200">
                <Save className="w-3.5 h-3.5 text-[#2ee6a6]" /> Save "{project.name}"
              </button>
              <div className="border-t border-[#2c3649] pt-1.5">
                <div className="px-2 py-0.5 text-[10px] font-bold uppercase text-slate-500">Saved Projects</div>
                <div className="max-h-36 overflow-y-auto space-y-0.5">
                  {savedProjects.map((sp) => (
                    <button
                      key={sp.filename}
                      onClick={() => void handleLoadProject(sp.name)}
                      className="w-full text-left px-2.5 py-1 rounded hover:bg-[#283245] text-slate-300 truncate"
                    >
                      {sp.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Workspace View Tabs */}
        <nav className="flex items-center gap-1 bg-[#12161e] border border-[#2a3346] rounded-lg p-0.5 shrink-0">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => onSelectView(tab.id)}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition whitespace-nowrap ${
                activeView === tab.id
                  ? 'bg-gradient-to-b from-[#323d54] to-[#262f42] text-white shadow-inner border border-[#495775]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-[#1b212e]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>

        {/* Right Action Buttons */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button onClick={onUndo} className="p-1.5 rounded bg-[#222836] hover:bg-[#2f374a] text-slate-300" title="Undo (Ctrl+Z)">
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button onClick={onRedo} className="p-1.5 rounded bg-[#222836] hover:bg-[#2f374a] text-slate-300" title="Redo (Ctrl+Y)">
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onOpenSoundFonts}
            className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#222836] hover:bg-[#2d3547] border border-[#343d52] text-[11px] font-semibold text-slate-200 transition whitespace-nowrap"
          >
            <Library className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span>CC0 Sounds</span>
            <span className="px-1.5 rounded-full text-[10px] bg-[#12151c] text-[#38bdf8] font-bold">{installedSfCount}</span>
          </button>

          <button
            onClick={() => onExportWav(true)}
            disabled={exportingWav}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#222836] hover:bg-[#2d3547] text-[11px] font-medium text-slate-200 transition disabled:opacity-50 whitespace-nowrap"
            title="Live HQ WAV Bounce (100% exact SoundFont2 + Full Mixer FX + AudioClips)"
          >
            <FileAudio className="w-3.5 h-3.5 text-[#ff9f2e]" />
            <span>{exportingWav ? 'Bouncing...' : 'WAV'}</span>
          </button>

          <button
            onClick={onExportMidi}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#222836] hover:bg-[#2d3547] text-[11px] font-medium text-slate-200 transition whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-300" />
            <span>MIDI</span>
          </button>

          <button
            onClick={onOpenClaudeModal}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#2ee6a6]/15 hover:bg-[#2ee6a6]/25 border border-[#2ee6a6]/45 text-[11px] font-bold text-[#2ee6a6] transition whitespace-nowrap"
          >
            <span className="w-2 h-2 rounded-full bg-[#2ee6a6] animate-pulse" />
            <span>Claude MCP</span>
          </button>
        </div>
      </div>

      {/* Row 2: FL Studio Transport + Tempo + Key/Scale + CPU Meter + Live Master Oscilloscope */}
      <div className="h-10 px-3 bg-[#131720] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-[#0d1016] border border-[#272e3d] rounded p-0.5 gap-0.5">
            {(['pattern', 'song'] as PlaybackMode[]).map((m) => (
              <button
                key={m}
                onClick={() => onUpdateTransport({ mode: m })}
                className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded tracking-wider transition ${
                  transport.mode === m
                    ? m === 'pattern'
                      ? 'bg-[#ff8c32] text-black'
                      : 'bg-[#2ee6a6] text-black'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m === 'pattern' ? 'PAT' : 'SONG'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() =>
                onUpdateTransport(
                  { isPlaying: !transport.isPlaying },
                  transport.isPlaying ? 'pause' : 'play'
                )
              }
              className={`h-7 px-3 rounded flex items-center gap-1.5 text-xs font-bold transition ${
                transport.isPlaying
                  ? 'bg-[#ff8c32] text-black shadow-md shadow-orange-500/30'
                  : 'bg-[#232a39] text-slate-100 hover:bg-[#2e384c]'
              }`}
              title="Play / Pause (Space)"
            >
              {transport.isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{transport.isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <button
              onClick={() => onUpdateTransport({ isPlaying: false }, 'stop')}
              className="w-7 h-7 rounded bg-[#232a39] text-slate-200 hover:bg-[#2e384c] flex items-center justify-center transition"
              title="Stop & Reset"
            >
              <Square className="w-3 h-3 fill-current" />
            </button>

            <button
              onClick={onToggleMidiRecord}
              className={`h-7 px-2 rounded flex items-center gap-1 text-[10px] font-extrabold transition ${
                midiRecording
                  ? 'bg-rose-500 text-white shadow-md shadow-rose-500/40 animate-pulse'
                  : 'bg-[#232a39] text-rose-400 hover:bg-[#2e384c]'
              }`}
              title="Arm Live MIDI / Keyboard Recording into Active Pattern"
            >
              <Circle className="w-2.5 h-2.5 fill-current" />
              <span>REC</span>
            </button>

            <button
              onClick={onToggleMicRecord}
              className={`w-7 h-7 rounded flex items-center justify-center transition ${
                micRecording
                  ? 'bg-rose-500 text-white animate-pulse shadow-md shadow-rose-500/40'
                  : 'bg-[#232a39] text-slate-300 hover:bg-[#2e384c]'
              }`}
              title={micRecording ? 'Stop Mic Recording & Drop Audio Clip on Playlist' : 'Record Microphone / Line-In Audio onto Playlist'}
            >
              <Mic className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => onUpdateTransport({ loopEnabled: !transport.loopEnabled })}
              className={`w-7 h-7 rounded flex items-center justify-center transition ${
                transport.loopEnabled
                  ? 'bg-[#2ee6a6]/20 text-[#2ee6a6] border border-[#2ee6a6]/40'
                  : 'bg-[#1c212c] text-slate-400 hover:text-slate-200'
              }`}
              title="Toggle Loop Region"
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => onUpdateTransport({ metronome: !transport.metronome })}
              className={`w-7 h-7 rounded flex items-center justify-center transition ${
                transport.metronome
                  ? 'bg-[#ff8c32]/20 text-[#ff9f2e] border border-[#ff8c32]/40'
                  : 'bg-[#1c212c] text-slate-400 hover:text-slate-200'
              }`}
              title="Metronome"
            >
              <Timer className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Zero-Re-Render LCD Position */}
          <div className="bg-[#0a0d12] border border-[#283142] rounded px-2.5 py-0.5 flex items-center gap-1.5 shadow-inner">
            <span className="text-[9px] uppercase text-slate-500">POS</span>
            <span ref={posLcdRef} className="lcd-font text-xs font-bold text-[#ff9f2e] min-w-[54px]">
              01:1:00
            </span>
          </div>

          {/* BPM */}
          <div className="bg-[#0a0d12] border border-[#283142] rounded px-2 py-0.5 flex items-center gap-1 shadow-inner">
            <span className="text-[9px] uppercase text-slate-500">BPM</span>
            <input
              type="number"
              min={40}
              max={240}
              value={project.bpm}
              onChange={(e) => {
                const v = Math.max(40, Math.min(240, Number(e.target.value) || 120));
                onUpdateProject((p) => ({ ...p, bpm: v }));
              }}
              className="w-11 bg-transparent lcd-font text-xs font-bold text-slate-100 text-center focus:outline-none"
            />
          </div>

          {/* Key & Scale */}
          <div className="flex items-center gap-1 bg-[#0a0d12] border border-[#283142] rounded px-2 py-0.5 shadow-inner">
            <span className="text-[9px] uppercase text-slate-500">KEY</span>
            <select
              value={project.key}
              onChange={(e) => onUpdateProject((p) => ({ ...p, key: e.target.value }))}
              className="bg-transparent text-xs font-bold text-slate-200 focus:outline-none cursor-pointer"
            >
              {KEYS.map((k) => <option key={k} value={k} className="bg-[#181c24]">{k}</option>)}
            </select>
            <select
              value={project.scale}
              onChange={(e) => onUpdateProject((p) => ({ ...p, scale: e.target.value as ScaleName }))}
              className="bg-transparent text-[11px] text-slate-400 focus:outline-none cursor-pointer"
            >
              {SCALES.map((s) => <option key={s} value={s} className="bg-[#181c24]">{s}</option>)}
            </select>
          </div>
        </div>

        {/* Right: FL Studio CPU/Voices Meter + Audio Status + Scope */}
        <div className="flex items-center gap-2">
          <div className="hidden xl:flex items-center gap-1.5 bg-[#0a0d12] border border-[#262d3c] rounded px-2 py-0.5" title="Audio Engine CPU Load & Active Voices">
            <Cpu className="w-3 h-3 text-slate-400" />
            <div className="w-12 h-2 bg-[#1a202c] rounded-full overflow-hidden">
              <div ref={cpuBarRef} className="h-full bg-[#2ee6a6] transition-all duration-150" style={{ width: '4%' }} />
            </div>
            <span ref={cpuTextRef} className="text-[10px] lcd-font text-slate-400 min-w-[50px]">
              0% • 0v
            </span>
          </div>

          {midiDeviceCount > 0 && (
            <span
              className="hidden xl:flex items-center gap-1 px-2 py-0.5 rounded bg-[#2ee6a6]/15 border border-[#2ee6a6]/40 text-[10px] font-bold text-[#2ee6a6]"
              title="Hardware Web MIDI Controller Connected"
            >
              <Keyboard className="w-3 h-3" /> MIDI ({midiDeviceCount})
            </span>
          )}

          <button
            onClick={onTestAudio}
            className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold transition ${
              audioState === 'running'
                ? 'bg-[#2ee6a6]/10 border-[#2ee6a6]/40 text-[#2ee6a6] hover:bg-[#2ee6a6]/20'
                : 'bg-[#ff9f2e]/15 border-[#ff9f2e]/50 text-[#ff9f2e] hover:bg-[#ff9f2e]/25'
            }`}
            title="Play a test chord & verify speaker audio"
          >
            <Volume2 className="w-3 h-3" />
            <span>{audioState === 'running' ? 'Audio ON' : 'Test Audio'}</span>
          </button>

          <span className="hidden 2xl:inline-block px-2 py-0.5 rounded bg-[#0e1117] border border-[#262d3c] text-[10px] lcd-font text-slate-400">
            Keys: C{typingOctave} ([/])
          </span>

          <canvas ref={scopeRef} width={116} height={26} className="rounded border border-[#262d3c]" />
        </div>
      </div>
    </header>
  );
};
