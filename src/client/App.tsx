import React, { useState } from 'react';
import type { AiActivity, SelectionContext } from '../shared/types.js';
import { useDawSync } from './hooks/useDawSync.js';
import { TopBar } from './components/TopBar.js';
import { ChannelRack } from './components/ChannelRack.js';
import { PianoRoll } from './components/PianoRoll.js';
import { PlaylistView } from './components/PlaylistView.js';
import { MixerView } from './components/MixerView.js';
import { InstrumentRack } from './components/InstrumentRack.js';
import { AiSidebar } from './components/AiSidebar.js';
import { SoundFontModal } from './components/SoundFontModal.js';
import { ConnectClaudeModal } from './components/ConnectClaudeModal.js';
import { exportProjectToMidi, exportProjectToWav } from './audio/Exporter.js';
import { audioEngine } from './audio/AudioEngine.js';

export default function App() {
  const {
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
  } = useDawSync();

  const [activeView, setActiveView] = useState<SelectionContext['activeView']>('channel-rack');
  const [showAiSidebar, setShowAiSidebar] = useState(false);
  const [showSoundFonts, setShowSoundFonts] = useState(false);
  const [showClaudeModal, setShowClaudeModal] = useState(false);
  const [exportingWav, setExportingWav] = useState(false);

  const selectView = (view: SelectionContext['activeView']) => {
    setActiveView(view);
    updateSelection({ activeView: view });
  };

  const handleOpenPianoRoll = (channelId: string) => {
    updateProject((p) => ({ ...p, activeChannelId: channelId }), { recordUndo: false });
    updateSelection({ selectedChannelId: channelId, activeView: 'piano-roll' });
    setActiveView('piano-roll');
  };

  const handleOpenSynth = (channelId: string) => {
    updateProject((p) => ({ ...p, activeChannelId: channelId }), { recordUndo: false });
    updateSelection({ selectedChannelId: channelId, activeView: 'synth' });
    setActiveView('synth');
  };

  const handleSelectChannel = (channelId: string) => {
    updateProject((p) => ({ ...p, activeChannelId: channelId }), { recordUndo: false });
    updateSelection({ selectedChannelId: channelId });
  };

  const handleJumpToActivity = (act: AiActivity) => {
    const h = act.highlight;
    if (!h) return;
    if (h.patternId || h.channelId) {
      updateProject(
        (p) => ({
          ...p,
          activePatternId: h.patternId || p.activePatternId,
          activeChannelId: h.channelId || p.activeChannelId,
        }),
        { recordUndo: false }
      );
    }
    if (h.noteIds && h.noteIds.length > 0) {
      selectView('piano-roll');
    } else if ((h.clipIds && h.clipIds.length > 0) || h.automationClipId) {
      selectView('playlist');
    } else if (h.mixerTrackId !== undefined) {
      selectView('mixer');
    } else if (h.channelId) {
      selectView('channel-rack');
    }
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportWav = async (liveBounce = true) => {
    setExportingWav(true);
    try {
      const blob = liveBounce
        ? await audioEngine.bounceLiveMixToWav(transport.mode)
        : await exportProjectToWav(project, transport.mode);
      const safe = project.name.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase() || 'gravyloops_song';
      downloadBlob(blob, `${safe}.wav`);
    } catch (err) {
      console.error('WAV export failed, falling back to offline render:', err);
      try {
        const blob = await exportProjectToWav(project, transport.mode);
        downloadBlob(blob, 'gravyloops_song.wav');
      } catch {
        // ignore
      }
    } finally {
      setExportingWav(false);
    }
  };

  const handleExportMidi = () => {
    const blob = exportProjectToMidi(project, transport.mode);
    const safe = project.name.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase() || 'gravyloops_song';
    downloadBlob(blob, `${safe}.mid`);
  };

  const handleExportStems = async () => {
    setExportingWav(true);
    try {
      const stems = await audioEngine.bounceStemsToWavs(transport.mode);
      const safe = project.name.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase() || 'gravyloops';
      stems.forEach((s, idx) => {
        setTimeout(() => downloadBlob(s.blob, `${safe}_stem_${s.name}.wav`), idx * 250);
      });
    } catch (err) {
      console.error('Stem export failed:', err);
    } finally {
      setExportingWav(false);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#111215] text-[#e4e7ec] overflow-hidden">
      <TopBar
        project={project}
        transport={transport}
        activeView={activeView}
        connected={connected}
        installedSfCount={installedSoundFonts.length}
        typingOctave={typingOctave}
        audioState={audioState}
        midiRecording={midiRecording}
        onToggleMidiRecord={() => setMidiRecording((v) => !v)}
        micRecording={micRecording}
        onToggleMicRecord={() => void toggleMicRecording()}
        midiDeviceCount={midiDevices.length}
        showAiSidebar={showAiSidebar}
        onToggleAiSidebar={() => setShowAiSidebar((v) => !v)}
        aiActivityCount={activities.length}
        onTestAudio={testAudio}
        onSelectView={selectView}
        onUpdateProject={updateProject}
        onUpdateTransport={updateTransport}
        onUndo={undo}
        onRedo={redo}
        onExportWav={handleExportWav}
        onExportStems={handleExportStems}
        onExportMidi={handleExportMidi}
        onOpenSoundFonts={() => setShowSoundFonts(true)}
        onOpenClaudeModal={() => setShowClaudeModal(true)}
        exportingWav={exportingWav}
      />

      <div className="flex-1 flex overflow-hidden">
        <main className="flex-1 overflow-hidden">
          {activeView === 'channel-rack' && (
            <ChannelRack
              project={project}
              isPlaying={transport.isPlaying}
              highlight={activeHighlight}
              installedSoundFonts={installedSoundFonts.map((s) => s.filename)}
              installedSamples={installedSamples.map((s) => s.filename)}
              onUpdateProject={updateProject}
              onOpenPianoRoll={handleOpenPianoRoll}
              onOpenSynth={handleOpenSynth}
              onSelectChannel={handleSelectChannel}
            />
          )}

          {activeView === 'piano-roll' && (
            <PianoRoll
              project={project}
              selection={selection}
              highlight={activeHighlight}
              onUpdateProject={updateProject}
              onUpdateSelection={updateSelection}
              onSetLoopRange={(loopStartBeat, loopEndBeat) =>
                updateTransport({ loopEnabled: true, loopStartBeat, loopEndBeat })
              }
            />
          )}

          {activeView === 'playlist' && (
            <PlaylistView
              project={project}
              transport={transport}
              highlight={activeHighlight}
              installedSamples={installedSamples}
              micRecording={micRecording}
              onToggleMicRecord={() => void toggleMicRecording()}
              onUpdateProject={updateProject}
              onUpdateTransport={updateTransport}
              onOpenPattern={(patternId) => {
                updateProject((p) => ({ ...p, activePatternId: patternId }), { recordUndo: false });
                selectView('piano-roll');
              }}
            />
          )}

          {activeView === 'mixer' && (
            <MixerView
              project={project}
              highlight={activeHighlight}
              onUpdateProject={updateProject}
            />
          )}

          {activeView === 'synth' && (
            <InstrumentRack
              project={project}
              installedSoundFonts={installedSoundFonts}
              installedSamples={installedSamples}
              onUpdateProject={updateProject}
              onOpenSoundFontModal={() => setShowSoundFonts(true)}
            />
          )}
        </main>

        {showAiSidebar && (
          <AiSidebar
            project={project}
            selection={selection}
            activities={activities}
            onUpdateSelection={updateSelection}
            onJumpToActivity={handleJumpToActivity}
            onCollapse={() => setShowAiSidebar(false)}
          />
        )}
      </div>

      {showSoundFonts && (
        <SoundFontModal
          installed={installedSoundFonts}
          progress={downloadProgress}
          onClose={() => setShowSoundFonts(false)}
        />
      )}

      {showClaudeModal && <ConnectClaudeModal onClose={() => setShowClaudeModal(false)} />}
    </div>
  );
}
