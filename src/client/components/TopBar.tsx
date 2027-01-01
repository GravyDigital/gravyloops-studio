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
  PanelRight,
} from 'lucide-react';
import type { PlaybackMode, Project, ScaleName, SelectionContext, TransportState } from '../../shared/types.js';
import { LEARNED_INSTRUMENT_MODELS } from '../../shared/learnedInstruments.js';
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
  showAiSidebar: boolean;
  onToggleAiSidebar: () => void;
  aiActivityCount: number;
  onTestAudio: () => void;
  onSelectView: (view: SelectionContext['activeView']) => void;
  onUpdateProject: (updater: (p: Project) => Project) => void;
  onUpdateTransport: (patch: Partial<TransportState>, cmd?: 'play' | 'pause' | 'stop' | 'seek') => void;
  onUndo: () => void;
  onRedo: () => void;
  onExportWav: (liveBounce: boolean) => void;
  onExportStems: () => void;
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
  showAiSidebar,
  onToggleAiSidebar,
  aiActivityCount,
  onTestAudio,
  onSelectView,
  onUpdateProject,
  onUpdateTransport,
  onUndo,
  onRedo,
  onExportWav,
  onExportStems,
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

  // Studio Glass Master Spectrum & Oscilloscope
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const canvas = scopeRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.fillStyle = '#08090c';
          ctx.fillRect(0, 0, w, h);

          // Subtle oscilloscope grid
          ctx.strokeStyle = 'rgba(255,255,255,0.05)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
          ctx.stroke();

          const spec = audioEngine.getMasterSpectrum();
          const barCount = 28;
          const step = Math.max(1, Math.floor(spec.length / barCount));
          const barW = w / barCount - 1;
          for (let i = 0; i < barCount; i++) {
            const val = spec[i * step] / 255;
            const barH = Math.max(1, val * (h - 3));
            const grad = ctx.createLinearGradient(0, h, 0, 0);
            grad.addColorStop(0, 'rgba(46, 230, 166, 0.85)');
            grad.addColorStop(0.65, 'rgba(255, 152, 48, 0.9)');
            grad.addColorStop(1, 'rgba(239, 68, 68, 0.95)');
            ctx.fillStyle = grad;
            ctx.fillRect(i * (barW + 1), h - barH, barW, barH);
          }

          const wave = audioEngine.getMasterWaveform();
          ctx.strokeStyle = 'rgba(232, 240, 255, 0.72)';
          ctx.lineWidth = 1.15;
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
      setSaveToast('Saved');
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

  const isElectron =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { gravyDesktop?: { isElectron?: boolean } }).gravyDesktop?.isElectron);

  return (
    <header className="shrink-0 z-40 border-b border-[#0a0b0d] shadow-[0_6px_20px_rgba(0,0,0,0.45)]">
      {/* Row 1: Modern Antigravity-Style Studio Header & Draggable Electron Titlebar */}
      <div
        className={`min-h-11 py-1 px-2.5 daw-toolbar flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 ${
          isElectron ? 'app-drag pr-[142px]' : ''
        }`}
      >
        {/* Brand + File + Editable Project Name */}
        <div className="flex items-center gap-1.5 min-w-0 shrink relative">
          <div className="w-6 h-6 rounded-md bg-gradient-to-br from-[#ffb74d] via-[#ff8826] to-[#c93514] flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.45),0_2px_8px_rgba(255,136,38,0.35)] border border-[#ffad5c]/40 shrink-0">
            <Flame className="w-3.5 h-3.5 text-white fill-white/30" />
          </div>
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="hidden xl:inline text-[11px] font-extrabold tracking-[0.14em] text-[#ffa23a] whitespace-nowrap">
              GRAVYLOOPS
            </span>
            <button
              onClick={() => void openFileMenu()}
              className="daw-btn px-2 py-1 rounded text-[10px] font-semibold text-[#d4d8e2] flex items-center gap-1 shrink-0"
              title="Project File Menu (New / Save / Load)"
            >
              <FolderOpen className="w-3 h-3 text-[#ffa23a]" />
              <span className="hidden sm:inline">File</span>
            </button>
            <input
              value={project.name}
              onChange={(e) => onUpdateProject((p) => ({ ...p, name: e.target.value }))}
              className="bg-transparent text-xs font-semibold text-[#f1f3f7] hover:bg-white/5 focus:outline-none focus:bg-[#0c0d10] focus:ring-1 focus:ring-[#ff9830]/60 rounded px-1.5 py-0.5 w-20 sm:w-28 xl:w-36 truncate transition"
              title="Rename Song"
            />
            <span
              className={`hidden md:flex items-center gap-1 text-[10px] font-semibold whitespace-nowrap px-1.5 py-0.5 rounded-full shrink-0 ${
                connected ? 'bg-[#2ee6a6]/10 text-[#34efb0]' : 'bg-rose-500/10 text-rose-400'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-[#2ee6a6] shadow-[0_0_6px_#2ee6a6]' : 'bg-rose-500'}`} />
              {saveToast || (connected ? 'Live' : 'Offline')}
            </span>
          </div>

          {showFileMenu && (
            <div className="absolute left-0 top-9 w-64 daw-panel rounded-xl shadow-[0_16px_40px_rgba(0,0,0,0.75)] p-2 z-50 space-y-1.5 text-xs">
              <button onClick={() => void handleNewBlank()} className="w-full px-2.5 py-1.5 rounded-lg hover:bg-white/8 flex items-center gap-2 text-[#e4e7ec]">
                <FilePlus2 className="w-3.5 h-3.5 text-[#38bdf8]" /> New Blank Song
              </button>
              <button onClick={() => void handleSaveProject()} className="w-full px-2.5 py-1.5 rounded-lg hover:bg-white/8 flex items-center gap-2 text-[#e4e7ec]">
                <Save className="w-3.5 h-3.5 text-[#2ee6a6]" /> Save "{project.name}"
              </button>
              <button
                onClick={() => {
                  setShowFileMenu(false);
                  onExportStems();
                }}
                disabled={exportingWav}
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-white/8 flex items-center gap-2 text-[#e4e7ec] disabled:opacity-50"
              >
                <FileAudio className="w-3.5 h-3.5 text-[#ffa23a]" /> Export Multi-Track Stems (.wav)
              </button>
              <div className="border-t border-[#2e333d] pt-1.5">
                <div className="px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-[#6f7685]">Saved Projects</div>
                <div className="max-h-36 overflow-y-auto space-y-0.5">
                  {savedProjects.length === 0 ? (
                    <div className="px-2.5 py-1.5 text-[11px] text-[#6f7685]">No saved projects yet</div>
                  ) : (
                    savedProjects.map((sp) => (
                      <button
                        key={sp.filename}
                        onClick={() => void handleLoadProject(sp.name)}
                        className="w-full text-left px-2.5 py-1 rounded hover:bg-white/8 text-[#cfd4de] truncate"
                      >
                        {sp.name}
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Workspace View Switcher (Recessed Hardware Pill Bay) */}
        <nav className="flex items-center gap-0.5 daw-well rounded-lg p-0.5 shrink-0">
          {tabs.map((tab) => {
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onSelectView(tab.id)}
                title={tab.label}
                className={`relative flex items-center gap-1.5 px-2 lg:px-2.5 py-1 rounded-[5px] text-[11px] font-semibold transition whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-b from-[#343945] to-[#262a33] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_1px_3px_rgba(0,0,0,0.6)] border border-[#495060]'
                    : 'text-[#8c93a3] hover:text-[#e4e7ec] hover:bg-white/5 border border-transparent'
                }`}
              >
                <span className={active ? 'text-[#ffa23a]' : 'opacity-75'}>{tab.icon}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Studio Tools */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-0.5">
            <button onClick={onUndo} className="daw-btn p-1.5 rounded-l text-[#c6cbd6]" title="Undo (Ctrl+Z)">
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button onClick={onRedo} className="daw-btn p-1.5 rounded-r text-[#c6cbd6]" title="Redo (Ctrl+Y)">
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={onOpenSoundFonts}
            className="daw-btn flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-[#e4e7ec] whitespace-nowrap"
            title="Built-in Neural Acoustic Instruments + Optional Custom SoundFont2/3 Drop-In"
          >
            <Library className="w-3.5 h-3.5 text-[#34efb0]" />
            <span className="hidden lg:inline">Sounds</span>
            <span className="px-1 rounded bg-[#0c0d10] text-[#34efb0] lcd-font text-[10px] font-bold border border-[#2d323d]">
              {installedSfCount > 0 ? `${LEARNED_INSTRUMENT_MODELS.length}+${installedSfCount}` : `${LEARNED_INSTRUMENT_MODELS.length} NN`}
            </span>
          </button>

          <button
            onClick={() => onExportWav(true)}
            disabled={exportingWav}
            className="daw-btn flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-[#e4e7ec] disabled:opacity-50 whitespace-nowrap"
            title="Live HQ WAV Bounce (100% exact SoundFont2 + Full Mixer FX + AudioClips)"
          >
            <FileAudio className="w-3.5 h-3.5 text-[#ffa23a]" />
            <span className="hidden md:inline">{exportingWav ? 'Bouncing...' : 'WAV'}</span>
          </button>

          <button
            onClick={onExportMidi}
            className="daw-btn hidden sm:flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-[#c6cbd6] whitespace-nowrap"
            title="Export Standard MIDI (.mid)"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">MIDI</span>
          </button>

          <button
            onClick={onOpenClaudeModal}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-gradient-to-b from-[#17362e] to-[#102620] hover:brightness-115 border border-[#2ee6a6]/45 text-[11px] font-bold text-[#34efb0] shadow-[inset_0_1px_0_rgba(46,230,166,0.2)] transition whitespace-nowrap"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#2ee6a6] shadow-[0_0_8px_#2ee6a6]" />
            <span>MCP</span>
          </button>

          <button
            onClick={onToggleAiSidebar}
            className={`daw-btn p-1.5 rounded-md relative ${
              showAiSidebar ? 'text-[#34efb0] border-[#2ee6a6]/45' : 'text-[#9aa1b0]'
            }`}
            title={showAiSidebar ? 'Hide AI Context Panel' : 'Show AI Context Panel'}
          >
            <PanelRight className="w-3.5 h-3.5" />
            {!showAiSidebar && aiActivityCount > 0 && (
              <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#2ee6a6] text-black text-[9px] font-extrabold flex items-center justify-center">
                {Math.min(9, aiActivityCount)}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Row 2: Tactile Hardware Transport Deck + Unified Glass Workstation LCD */}
      <div className="min-h-10 py-1.5 px-2.5 bg-gradient-to-b from-[#181a1f] to-[#131519] flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* PAT / SONG Hardware Rocker */}
          <div className="flex items-center daw-well rounded-md p-0.5 gap-0.5">
            {(['pattern', 'song'] as PlaybackMode[]).map((m) => (
              <button
                key={m}
                onClick={() => onUpdateTransport({ mode: m })}
                className={`px-2 py-0.5 text-[9.5px] font-extrabold uppercase rounded-[4px] tracking-wider transition ${
                  transport.mode === m
                    ? m === 'pattern'
                      ? 'bg-gradient-to-b from-[#ffa944] to-[#e67617] text-black shadow-[0_0_10px_rgba(255,152,48,0.4)]'
                      : 'bg-gradient-to-b from-[#45f5b9] to-[#1ec48b] text-black shadow-[0_0_10px_rgba(46,230,166,0.4)]'
                    : 'text-[#7b8291] hover:text-[#d5dae4]'
                }`}
              >
                {m === 'pattern' ? 'PAT' : 'SONG'}
              </button>
            ))}
          </div>

          {/* Transport Hardware Cluster */}
          <div className="flex items-center gap-1 daw-well rounded-md p-0.5">
            <button
              onClick={() =>
                onUpdateTransport(
                  { isPlaying: !transport.isPlaying },
                  transport.isPlaying ? 'pause' : 'play'
                )
              }
              className={`h-7 px-3 rounded-[4px] flex items-center gap-1.5 text-[11px] font-extrabold transition ${
                transport.isPlaying
                  ? 'bg-gradient-to-b from-[#ffa944] to-[#e67617] text-black shadow-[0_0_14px_rgba(255,152,48,0.45)]'
                  : 'daw-btn text-[#edf0f5]'
              }`}
              title="Play / Pause (Space)"
            >
              {transport.isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{transport.isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <button
              onClick={() => onUpdateTransport({ isPlaying: false }, 'stop')}
              className="daw-btn w-7 h-7 rounded-[4px] text-[#cfd4de] flex items-center justify-center"
              title="Stop & Reset"
            >
              <Square className="w-3 h-3 fill-current" />
            </button>

            <button
              onClick={onToggleMidiRecord}
              className={`h-7 px-2 rounded-[4px] flex items-center gap-1 text-[10px] font-extrabold transition ${
                midiRecording
                  ? 'bg-gradient-to-b from-[#ff5c72] to-[#d92644] text-white shadow-[0_0_14px_rgba(244,63,94,0.55)] animate-pulse'
                  : 'daw-btn text-rose-400'
              }`}
              title="Arm Live MIDI / Keyboard Recording into Active Pattern"
            >
              <Circle className="w-2.5 h-2.5 fill-current" />
              <span>REC</span>
            </button>

            <button
              onClick={onToggleMicRecord}
              className={`w-7 h-7 rounded-[4px] flex items-center justify-center transition ${
                micRecording
                  ? 'bg-gradient-to-b from-[#ff5c72] to-[#d92644] text-white animate-pulse shadow-[0_0_14px_rgba(244,63,94,0.55)]'
                  : 'daw-btn text-[#b8becb]'
              }`}
              title={micRecording ? 'Stop Mic Recording & Drop Audio Clip on Playlist' : 'Record Microphone / Line-In Audio onto Playlist'}
            >
              <Mic className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-5 bg-[#262a33] mx-0.5" />

            <button
              onClick={() => onUpdateTransport({ loopEnabled: !transport.loopEnabled })}
              className={`w-7 h-7 rounded-[4px] flex items-center justify-center transition ${
                transport.loopEnabled
                  ? 'bg-[#2ee6a6]/18 text-[#34efb0] border border-[#2ee6a6]/45 shadow-[0_0_10px_rgba(46,230,166,0.25)]'
                  : 'text-[#7b8291] hover:text-[#e4e7ec] hover:bg-white/5'
              }`}
              title="Toggle Loop Region"
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => onUpdateTransport({ metronome: !transport.metronome })}
              className={`w-7 h-7 rounded-[4px] flex items-center justify-center transition ${
                transport.metronome
                  ? 'bg-[#ff9830]/18 text-[#ffa23a] border border-[#ff9830]/45 shadow-[0_0_10px_rgba(255,152,48,0.25)]'
                  : 'text-[#7b8291] hover:text-[#e4e7ec] hover:bg-white/5'
              }`}
              title="Metronome"
            >
              <Timer className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Unified Recessed Workstation Glass LCD Module (POS • BPM • KEY/SCALE) */}
          <div className="daw-well rounded-md px-2.5 h-7 flex items-center gap-3 relative overflow-hidden">
            {/* Subtle top glass reflection sheen */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[45%] bg-gradient-to-b from-white/[0.04] to-transparent" />

            <div className="flex items-center gap-1.5 relative">
              <span className="text-[8.5px] font-bold uppercase tracking-widest text-[#636a78]">POS</span>
              <span ref={posLcdRef} className="lcd-font lcd-amber text-xs font-bold min-w-[54px]">
                01:1:00
              </span>
            </div>

            <div className="w-px h-4 bg-[#242832]" />

            <div className="flex items-center gap-1 relative">
              <span className="text-[8.5px] font-bold uppercase tracking-widest text-[#636a78]">BPM</span>
              <input
                type="number"
                min={40}
                max={240}
                value={project.bpm}
                onChange={(e) => {
                  const v = Math.max(40, Math.min(240, Number(e.target.value) || 120));
                  onUpdateProject((p) => ({ ...p, bpm: v }));
                }}
                className="w-10 bg-transparent lcd-font text-xs font-bold text-[#f3f5f8] text-center focus:outline-none focus:text-[#ffa23a]"
              />
            </div>

            <div className="w-px h-4 bg-[#242832]" />

            <div className="flex items-center gap-1 relative">
              <span className="text-[8.5px] font-bold uppercase tracking-widest text-[#636a78]">KEY</span>
              <select
                value={project.key}
                onChange={(e) => onUpdateProject((p) => ({ ...p, key: e.target.value }))}
                className="bg-transparent text-xs font-bold text-[#34efb0] focus:outline-none cursor-pointer"
              >
                {KEYS.map((k) => <option key={k} value={k} className="bg-[#181a1f] text-[#e4e7ec]">{k}</option>)}
              </select>
              <select
                value={project.scale}
                onChange={(e) => onUpdateProject((p) => ({ ...p, scale: e.target.value as ScaleName }))}
                className="bg-transparent text-[11px] text-[#9aa1b0] focus:outline-none cursor-pointer"
              >
                {SCALES.map((s) => <option key={s} value={s} className="bg-[#181a1f] text-[#e4e7ec]">{s}</option>)}
              </select>
            </div>
          </div>
        </div>

        {/* Right Hardware Telemetry & Master Scope */}
        <div className="flex items-center gap-2">
          <div
            className="hidden xl:flex items-center gap-1.5 daw-well rounded-md px-2 h-7"
            title="Audio Engine CPU Load & Active Voices"
          >
            <Cpu className="w-3 h-3 text-[#7b8291]" />
            <div className="w-12 h-1.5 bg-[#1b1e25] rounded-full overflow-hidden">
              <div ref={cpuBarRef} className="h-full bg-[#2ee6a6] transition-all duration-150" style={{ width: '4%' }} />
            </div>
            <span ref={cpuTextRef} className="text-[9.5px] lcd-font text-[#9aa1b0] min-w-[48px]">
              0% • 0v
            </span>
          </div>

          {midiDeviceCount > 0 && (
            <span
              className="hidden xl:flex items-center gap-1 px-2 h-7 rounded-md bg-[#2ee6a6]/12 border border-[#2ee6a6]/40 text-[10px] font-bold text-[#34efb0]"
              title="Hardware Web MIDI Controller Connected"
            >
              <Keyboard className="w-3 h-3" /> MIDI ({midiDeviceCount})
            </span>
          )}

          <button
            onClick={onTestAudio}
            className={`flex items-center gap-1 px-2 h-7 rounded-md border text-[10px] font-bold whitespace-nowrap shrink-0 transition ${
              audioState === 'running'
                ? 'bg-[#2ee6a6]/10 border-[#2ee6a6]/35 text-[#34efb0] hover:bg-[#2ee6a6]/18'
                : 'bg-[#ff9830]/15 border-[#ff9830]/50 text-[#ffa23a] hover:bg-[#ff9830]/25'
            }`}
            title="Play a test chord & verify speaker audio"
          >
            <Volume2 className="w-3 h-3 shrink-0" />
            <span>{audioState === 'running' ? 'Audio ON' : 'Test Audio'}</span>
          </button>

          <span className="hidden 2xl:flex items-center px-2 h-7 daw-well rounded-md text-[10px] lcd-font text-[#8c93a3]">
            Keys: C{typingOctave}
          </span>

          <div className="daw-well rounded-md p-[2px] h-7 flex items-center overflow-hidden">
            <canvas ref={scopeRef} width={124} height={22} className="rounded-[3px] block" />
          </div>
        </div>
      </div>
    </header>
  );
};
