import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AiActivity,
  InstalledSample,
  InstalledSoundFont,
  Project,
  SelectionContext,
  TransportState,
  WsClientMessage,
  WsServerMessage,
} from '../../shared/types.js';
import { createDemoProject } from '../../shared/defaultProject.js';
import { generateId } from '../../shared/theory.js';
import { audioEngine } from '../audio/AudioEngine.js';
import { playheadStore } from '../audio/playheadStore.js';
import { midiInput, type MidiDeviceInfo } from '../audio/MidiInput.js';
import { micRecorder } from '../audio/AudioRecorder.js';

export interface DownloadProgressState {
  catalogId: string;
  filename: string;
  receivedBytes: number;
  totalBytes: number;
  status: 'downloading' | 'done' | 'error';
  error?: string;
}

export function useDawSync() {
  const [project, setProject] = useState<Project>(() => createDemoProject());
  const [transport, setTransport] = useState<TransportState>({
    isPlaying: false,
    mode: 'pattern',
    currentBeat: 0,
    loopEnabled: false,
    loopStartBeat: 0,
    loopEndBeat: 16,
    metronome: false,
  });
  const [selection, setSelection] = useState<SelectionContext>({
    activeView: 'channel-rack',
    selectedPatternId: 'pat_main',
    selectedChannelId: 'ch_keys',
    selectedNoteIds: [],
    selectedClipIds: [],
    selectedBarRange: null,
    userComment: '',
    updatedAt: new Date().toISOString(),
  });
  const [activities, setActivities] = useState<AiActivity[]>([]);
  const [installedSoundFonts, setInstalledSoundFonts] = useState<InstalledSoundFont[]>([]);
  const [installedSamples, setInstalledSamples] = useState<InstalledSample[]>([]);
  const [downloadProgress, setDownloadProgress] = useState<Record<string, DownloadProgressState>>({});
  const [connected, setConnected] = useState(false);
  const [activeHighlight, setActiveHighlight] = useState<AiActivity['highlight'] | null>(null);
  const [typingOctave, setTypingOctave] = useState(3);
  const [audioState, setAudioState] = useState<AudioContextState | 'uninitialized'>('uninitialized');
  const [midiRecording, setMidiRecording] = useState(false);
  const [micRecording, setMicRecording] = useState(false);
  const [midiDevices, setMidiDevices] = useState<MidiDeviceInfo[]>([]);
  const midiRecordingRef = useRef(false);
  midiRecordingRef.current = midiRecording;
  const micStartBeatRef = useRef(0);

  const wsRef = useRef<WebSocket | null>(null);
  const undoStack = useRef<Project[]>([]);
  const redoStack = useRef<Project[]>([]);
  const projectRef = useRef(project);
  projectRef.current = project;
  const transportRef = useRef(transport);
  transportRef.current = transport;
  const typingOctRef = useRef(typingOctave);
  typingOctRef.current = typingOctave;
  const highlightTimer = useRef<number | null>(null);

  const sendWs = useCallback((msg: WsClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  // Global first-gesture Web Audio unlock (ensures Chromium never stays suspended!)
  useEffect(() => {
    audioEngine.setAudioStateCallback((st) => setAudioState(st));
    const unlock = () => {
      const ctx = audioEngine.unlockSync();
      setAudioState(ctx.state);
    };
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
    };
  }, []);

  useEffect(() => {
    audioEngine.syncProject(project);
  }, [project]);

  useEffect(() => {
    audioEngine.soundfont.setAvailableFiles(installedSoundFonts.map((s) => s.filename));
  }, [installedSoundFonts]);

  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => setConnected(true);
      ws.onclose = () => {
        setConnected(false);
        if (!closed) reconnectTimer = window.setTimeout(connect, 1800);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as WsServerMessage;
          if (msg.type === 'init') {
            setProject(msg.project);
            setTransport(msg.transport);
            setSelection(msg.selection);
            setActivities(msg.activities);
            setInstalledSoundFonts(msg.installedSoundFonts);
            setInstalledSamples(msg.installedSamples || []);
            audioEngine.syncProject(msg.project);
          } else if (msg.type === 'project_updated') {
            setProject(msg.project);
            if (msg.activity) {
              setActivities((prev) => [msg.activity!, ...prev].slice(0, 60));
              if (msg.activity.highlight) {
                setActiveHighlight(msg.activity.highlight);
                if (highlightTimer.current) clearTimeout(highlightTimer.current);
                highlightTimer.current = window.setTimeout(() => setActiveHighlight(null), 4000);
              }
            }
          } else if (msg.type === 'transport_updated') {
            setTransport(msg.transport);
            if (msg.command === 'seek') {
              audioEngine.seekTo(msg.transport.currentBeat);
            } else {
              audioEngine.syncTransport(msg.transport);
            }
          } else if (msg.type === 'selection_updated') {
            setSelection(msg.selection);
          } else if (msg.type === 'soundfonts_updated') {
            setInstalledSoundFonts(msg.installedSoundFonts);
          } else if (msg.type === 'samples_updated') {
            setInstalledSamples(msg.installedSamples);
          } else if (msg.type === 'download_progress') {
            setDownloadProgress((prev) => ({
              ...prev,
              [msg.catalogId]: {
                catalogId: msg.catalogId,
                filename: msg.filename,
                receivedBytes: msg.receivedBytes,
                totalBytes: msg.totalBytes,
                status: msg.status,
                error: msg.error,
              },
            }));
          }
        } catch (err) {
          console.error('[GravyLoops] WS parse error:', err);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const updateProject = useCallback(
    (updater: (prev: Project) => Project, options?: { recordUndo?: boolean; summary?: string }) => {
      const prev = projectRef.current;
      if (options?.recordUndo !== false) {
        undoStack.current.push(prev);
        if (undoStack.current.length > 50) undoStack.current.shift();
        redoStack.current = [];
      }
      const next = updater(prev);
      projectRef.current = next;
      setProject(next);
      sendWs({ type: 'update_project', project: next, summary: options?.summary });
    },
    [sendWs]
  );

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(projectRef.current);
    projectRef.current = prev;
    setProject(prev);
    sendWs({ type: 'update_project', project: prev });
  }, [sendWs]);

  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(projectRef.current);
    projectRef.current = next;
    setProject(next);
    sendWs({ type: 'update_project', project: next });
  }, [sendWs]);

  /**
   * Synchronous transport control — NEVER invokes audio side effects inside React state updaters!
   * Guarantees Chromium user-gesture unlock and zero StrictMode double-triggers.
   */
  const updateTransport = useCallback(
    (patch: Partial<TransportState>, command?: 'play' | 'pause' | 'stop' | 'seek') => {
      const prev = transportRef.current;
      const next: TransportState = { ...prev, ...patch };

      if (command === 'play') {
        next.isPlaying = true;
        audioEngine.syncProject(projectRef.current);
        audioEngine.startPlayback(patch.currentBeat ?? prev.currentBeat);
      } else if (command === 'pause') {
        next.isPlaying = false;
        audioEngine.stopPlayback(false);
      } else if (command === 'stop') {
        next.isPlaying = false;
        const resetBeat = next.loopEnabled ? next.loopStartBeat : 0;
        next.currentBeat = resetBeat;
        audioEngine.stopPlayback(true);
      } else if (command === 'seek' && patch.currentBeat !== undefined) {
        audioEngine.seekTo(patch.currentBeat);
      } else {
        audioEngine.syncTransport(next);
      }

      transportRef.current = next;
      setTransport(next);
      sendWs({ type: 'update_transport', transport: next, command });
    },
    [sendWs]
  );

  const updateSelection = useCallback(
    (patch: Partial<SelectionContext>) => {
      setSelection((prev) => ({ ...prev, ...patch, updatedAt: new Date().toISOString() }));
      sendWs({ type: 'update_selection', selection: patch });
    },
    [sendWs]
  );

  const testAudio = useCallback(() => {
    audioEngine.playTestChord();
    setAudioState(audioEngine.getAudioState());
  }, []);

  const recordIncomingNote = useCallback(
    (midi: number, velocity = 0.85) => {
      const p = projectRef.current;
      const ch = p.channels.find((c) => c.id === p.activeChannelId);
      if (!ch) return;
      audioEngine.triggerPreviewNote(ch, midi, velocity, 0.45);

      if (midiRecordingRef.current && transportRef.current.isPlaying) {
        const activePat = p.patterns.find((pat) => pat.id === p.activePatternId) || p.patterns[0];
        if (!activePat) return;
        const rawBeat = playheadStore.getBeat() % Math.max(4, activePat.lengthBeats);
        const snapped = Math.max(0, Math.round(rawBeat * 4) / 4);
        const newNote = {
          id: generateId('rec'),
          midi,
          beat: snapped,
          duration: ch.type === 'drums' ? 0.25 : 0.5,
          velocity: Number(velocity.toFixed(2)),
        };
        updateProject(
          (prev) => ({
            ...prev,
            patterns: prev.patterns.map((pat) =>
              pat.id === activePat.id
                ? { ...pat, channelNotes: { ...pat.channelNotes, [ch.id]: [...(pat.channelNotes[ch.id] || []), newNote] } }
                : pat
            ),
          }),
          { recordUndo: false }
        );
      }
    },
    [updateProject]
  );

  // Connect Web MIDI Hardware Controllers automatically
  useEffect(() => {
    void midiInput.init();
    const unsubDev = midiInput.onDevicesChange((devs) => setMidiDevices(devs));
    const unsubNote = midiInput.onNoteOn((midi, vel) => recordIncomingNote(midi, vel));
    return () => {
      unsubDev();
      unsubNote();
    };
  }, [recordIncomingNote]);

  const toggleMicRecording = useCallback(async () => {
    if (!micRecording) {
      try {
        micStartBeatRef.current = Math.floor(playheadStore.getBeat() / 4) * 4;
        await micRecorder.start();
        setMicRecording(true);
        if (!transportRef.current.isPlaying) {
          updateTransport({ mode: 'song', isPlaying: true }, 'play');
        }
      } catch (err) {
        console.error('[GravyLoops] Mic recording failed:', err);
        alert(`Microphone access failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    } else {
      try {
        const res = await micRecorder.stopAndUpload('vocal_take');
        setMicRecording(false);
        if (res) {
          const beats = Math.max(2, Math.ceil((res.durationSec * projectRef.current.bpm) / 60));
          updateProject((p) => ({
            ...p,
            audioClips: [
              ...(p.audioClips || []),
              {
                id: generateId('aclip'),
                name: res.filename.replace(/\.wav$/i, ''),
                sampleFile: res.filename,
                trackIndex: 6,
                startBeat: micStartBeatRef.current,
                durationBeats: beats,
                gain: 0.95,
                mixerTrackId: 11,
                color: '#f472b6',
              },
            ],
          }));
        }
      } catch (err) {
        setMicRecording(false);
        console.error('[GravyLoops] Mic upload failed:', err);
      }
    }
  }, [micRecording, updateProject, updateTransport]);

  useEffect(() => {
    const KEY_TO_SEMI: Record<string, number> = {
      z: 0, s: 1, x: 2, d: 3, c: 4, v: 5, g: 6, b: 7, h: 8, n: 9, j: 10, m: 11,
      q: 12, '2': 13, w: 14, '3': 15, e: 16, r: 17, '5': 18, t: 19, '6': 20, y: 21, '7': 22, u: 23, i: 24,
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        const cur = transportRef.current;
        updateTransport({ isPlaying: !cur.isPlaying }, cur.isPlaying ? 'pause' : 'play');
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redo();
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '[') {
          setTypingOctave((o) => Math.max(1, o - 1));
          return;
        }
        if (e.key === ']') {
          setTypingOctave((o) => Math.min(6, o + 1));
          return;
        }
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
        const semi = KEY_TO_SEMI[e.key.toLowerCase()];
        if (semi !== undefined) {
          const ch = projectRef.current.channels.find((c) => c.id === projectRef.current.activeChannelId);
          if (ch) {
            const baseMidi = ch.type === 'drums' ? 36 : (typingOctRef.current + 1) * 12;
            recordIncomingNote(Math.min(127, baseMidi + semi), 0.85);
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [recordIncomingNote, redo, undo, updateTransport]);

  return {
    project,
    transport,
    selection,
    activities,
    installedSoundFonts,
    installedSamples,
    downloadProgress,
    connected,
    activeHighlight,
    typingOctave,
    audioState,
    midiRecording,
    setMidiRecording,
    micRecording,
    toggleMicRecording,
    midiDevices,
    testAudio,
    updateProject,
    updateTransport,
    updateSelection,
    undo,
    redo,
  };
}
