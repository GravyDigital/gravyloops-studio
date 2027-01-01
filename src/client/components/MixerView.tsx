import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { AiActivity, AmpCabinetType, MixerEffects, MixerTrack, Project } from '../../shared/types.js';
import { audioEngine } from '../audio/AudioEngine.js';
import { Knob } from './Knob.js';

interface MixerViewProps {
  project: Project;
  highlight: AiActivity['highlight'] | null;
  onUpdateProject: (updater: (p: Project) => Project) => void;
}

export const MixerView: React.FC<MixerViewProps> = ({ project, highlight, onUpdateProject }) => {
  const [selectedTrackId, setSelectedTrackId] = useState<number>(1);
  const meterRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const peakRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const lufsRef = useRef<HTMLDivElement | null>(null);
  const peakDbRef = useRef<HTMLDivElement | null>(null);
  const peakHold = useRef<Map<number, number>>(new Map());
  const peakCap = useRef<Map<number, { val: number; holdFrames: number }>>(new Map());

  // Zero-re-render 60fps Hardware Segmented LED VU Meters + Master LUFS Readout
  useEffect(() => {
    let raf = 0;
    let frame = 0;
    const tick = () => {
      for (const [id, el] of meterRefs.current.entries()) {
        const raw = audioEngine.getMeterLevel(id);
        const prev = peakHold.current.get(id) || 0;
        const smoothed = raw > prev ? raw : Math.max(0, prev * 0.87);
        peakHold.current.set(id, smoothed);
        const pct = Math.min(100, Math.round(smoothed * 100));
        el.style.height = `${pct}%`;

        const cap = peakCap.current.get(id) || { val: 0, holdFrames: 0 };
        if (smoothed >= cap.val) {
          cap.val = smoothed;
          cap.holdFrames = 24;
        } else if (cap.holdFrames > 0) {
          cap.holdFrames -= 1;
        } else {
          cap.val = Math.max(0, cap.val - 0.025);
        }
        peakCap.current.set(id, cap);

        const capEl = peakRefs.current.get(id);
        if (capEl) {
          capEl.style.bottom = `${Math.min(98, Math.round(cap.val * 100))}%`;
          capEl.style.opacity = cap.val > 0.02 ? '1' : '0';
          capEl.style.backgroundColor = cap.val > 0.86 ? '#ff4d4f' : cap.val > 0.65 ? '#fbbf24' : '#34efb0';
        }
      }
      if (frame++ % 6 === 0 && (lufsRef.current || peakDbRef.current)) {
        const m = audioEngine.getMasterLoudness();
        if (lufsRef.current) lufsRef.current.textContent = m.lufs <= -58 ? '-∞ LUFS' : `${m.lufs.toFixed(1)} LUFS`;
        if (peakDbRef.current) {
          peakDbRef.current.textContent = m.peakDb <= -58 ? '-∞ dB' : `${m.peakDb.toFixed(1)} dB`;
          peakDbRef.current.style.color = m.peakDb > -0.8 ? '#ff4d4f' : m.peakDb > -4 ? '#fbbf24' : '#34efb0';
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const selectedTrack: MixerTrack =
    project.mixer.find((m) => m.id === selectedTrackId) || project.mixer[0];

  const updateTrack = (id: number, patch: Partial<MixerTrack>) => {
    onUpdateProject((p) => ({
      ...p,
      mixer: p.mixer.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const updateFx = (id: number, fxPatch: Partial<MixerEffects>) => {
    onUpdateProject((p) => ({
      ...p,
      mixer: p.mixer.map((m) => (m.id === id ? { ...m, effects: { ...m.effects, ...fxPatch } } : m)),
    }));
  };

  const fx = selectedTrack.effects;

  const volToDbLabel = (vol: number) => {
    if (vol <= 0.001) return '-∞ dB';
    const db = 20 * Math.log10(vol / 0.8);
    return `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
  };

  return (
    <div className="flex h-full bg-[#121317] overflow-hidden">
      {/* Studio Mixing Console Strips */}
      <div className="flex-1 overflow-x-auto p-3 flex gap-1.5 items-stretch">
        {project.mixer.map((track) => {
          const isSelected = track.id === selectedTrackId;
          const isAiLit = highlight?.mixerTrackId === track.id;
          const routedChannels = project.channels.filter((c) => c.mixerTrackId === track.id);

          return (
            <div
              key={track.id}
              onClick={() => setSelectedTrackId(track.id)}
              className={`w-[84px] shrink-0 rounded-lg border flex flex-col items-center py-2 px-1.5 cursor-pointer transition ${
                isAiLit
                  ? 'ai-highlight-pulse bg-[#1b2421] border-[#2ee6a6]'
                  : isSelected
                  ? 'bg-gradient-to-b from-[#2b2f39] to-[#1e2128] border-[#ff9830] shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_4px_16px_rgba(0,0,0,0.55)]'
                  : track.id === 0
                  ? 'bg-gradient-to-b from-[#262a33] to-[#1b1d23] border-[#484f60]'
                  : 'daw-panel hover:border-[#424857]'
              }`}
            >
              {/* Scribble Strip Header */}
              <div
                className="w-full text-center text-[10px] font-extrabold rounded-[4px] py-0.5 px-1 mb-1 truncate text-black shadow-xs"
                style={{ background: `linear-gradient(180deg, ${track.color} 0%, ${track.color}cc 100%)` }}
                title={track.name}
              >
                {track.id === 0 ? 'MASTER' : `${String(track.id).padStart(2, '0')} ${track.name}`}
              </div>

              <div className="text-[9px] text-[#7b8291] h-3.5 truncate w-full text-center">
                {track.id === 0
                  ? 'MAIN OUT'
                  : routedChannels.length > 0
                  ? routedChannels.map((c) => c.name).join(', ')
                  : '—'}
              </div>

              {/* Pan & Stereo Separation Hardware Knobs */}
              <div className="flex items-center gap-1 my-1" onClick={(e) => e.stopPropagation()}>
                <Knob value={track.pan} min={-1} max={1} defaultValue={0} size={27} bipolar color="#38bdf8" onChange={(pan) => updateTrack(track.id, { pan })} />
                <Knob value={track.effects.stereoWidth ?? 0} min={-1} max={1} defaultValue={0} size={27} bipolar color="#c084fc" onChange={(stereoWidth) => updateFx(track.id, { stereoWidth })} />
              </div>
              <div className="flex justify-between w-full px-1.5 text-[8px] font-bold tracking-wider text-[#636a78] -mt-1 mb-1.5">
                <span>PAN</span>
                <span>SEP</span>
              </div>

              {/* Segmented LED VU Meter + dB Ticks + Custom 3D Hardware Fader */}
              <div className="flex-1 flex items-center justify-center gap-1.5 my-1 w-full min-h-[164px]">
                <div className="flex flex-col justify-between h-[152px] text-[7.5px] lcd-font text-[#585f6d] select-none text-right w-4">
                  <span>+4</span>
                  <span>0</span>
                  <span>-6</span>
                  <span>-12</span>
                  <span>-24</span>
                  <span>-∞</span>
                </div>

                {/* Recessed Segmented LED VU Meter */}
                <div className="w-3.5 h-[152px] daw-well rounded-[3px] overflow-hidden relative flex flex-col justify-end p-[1px]">
                  <div
                    ref={(el) => {
                      if (el) meterRefs.current.set(track.id, el);
                      else meterRefs.current.delete(track.id);
                    }}
                    className="w-full will-change-[height]"
                    style={{
                      height: '0%',
                      background: 'linear-gradient(to top, #18c98e 0%, #2ee6a6 52%, #fbbf24 78%, #ff4d4f 96%)',
                    }}
                  />
                  {/* Segmented dark LED mask */}
                  <div className="absolute inset-0 vu-segments pointer-events-none" />
                  {/* Peak Hold LED */}
                  <div
                    ref={(el) => {
                      if (el) peakRefs.current.set(track.id, el);
                      else peakRefs.current.delete(track.id);
                    }}
                    className="absolute left-[1px] right-[1px] h-[2px] pointer-events-none transition-opacity"
                    style={{ bottom: '0%', opacity: 0 }}
                  />
                </div>

                {/* Custom Machined 3D Studio Fader */}
                <StudioFader
                  value={track.volume}
                  min={0}
                  max={1.25}
                  defaultValue={track.id === 0 ? 0.92 : 0.8}
                  height={152}
                  accent={isSelected ? '#ff9830' : '#cfd4de'}
                  onChange={(volume) => updateTrack(track.id, { volume })}
                />
              </div>

              {/* Recessed dB Readout */}
              <div className="daw-well rounded px-1.5 py-0.5 text-[9px] lcd-font text-[#cfd4de] mb-1.5 w-full text-center">
                {volToDbLabel(track.volume)}
              </div>

              {/* Active Insert FX LED Bank */}
              <div className="flex items-center gap-1 mb-1.5">
                {[
                  ['EQ', track.effects.eqEnabled && (track.effects.eqLowGain || track.effects.eqMidGain || track.effects.eqHighGain)],
                  ['FLT', track.effects.filterEnabled],
                  ['CMP', track.effects.compEnabled],
                  ['DLY', track.effects.delayEnabled],
                  ['REV', track.effects.reverbEnabled],
                  ['SC', track.effects.sidechainEnabled],
                ].map(([lbl, on]) => (
                  <span
                    key={String(lbl)}
                    className={`w-1.5 h-1.5 rounded-full ${
                      on ? 'bg-[#34efb0] shadow-[0_0_6px_#2ee6a6]' : 'bg-[#2a2f3a]'
                    }`}
                    title={`${lbl}: ${on ? 'Active' : 'Bypass'}`}
                  />
                ))}
              </div>

              {/* Mute / Solo Hardware Buttons */}
              <div className="flex items-center gap-1 w-full justify-center" onClick={(e) => e.stopPropagation()}>
                <button
                  onClick={() => updateTrack(track.id, { mute: !track.mute })}
                  className={`flex-1 py-1 rounded border flex items-center justify-center transition ${
                    track.mute
                      ? 'bg-[#0e1014] border-[#262a33] text-[#4c525f]'
                      : 'bg-[#17362b] border-[#2ee6a6]/55 text-[#34efb0] shadow-[0_0_8px_rgba(46,230,166,0.25)]'
                  }`}
                  title="Mute Track"
                >
                  {track.mute ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                </button>
                {track.id !== 0 && (
                  <button
                    onClick={() => updateTrack(track.id, { solo: !track.solo })}
                    className={`px-2 py-1 rounded border text-[9.5px] font-extrabold transition ${
                      track.solo
                        ? 'bg-[#ff9830] border-[#ffbd70] text-black shadow-[0_0_8px_rgba(255,152,48,0.45)]'
                        : 'bg-[#0e1014] border-[#262a33] text-[#636a78] hover:text-[#cfd4de]'
                    }`}
                    title="Solo Track"
                  >
                    S
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Right-Side Insert FX Rack */}
      <div className="w-[268px] xl:w-[330px] bg-[#16181d] border-l border-[#0a0b0d] p-3 overflow-y-auto shrink-0 space-y-2.5 shadow-[-4px_0_16px_rgba(0,0,0,0.35)]">
        <div className="flex items-center justify-between border-b border-[#282d37] pb-2.5">
          <div>
            <div className="text-xs font-extrabold tracking-wide text-[#f1f3f7]">
              {selectedTrack.id === 0 ? 'Master Bus FX Rack' : `Insert ${String(selectedTrack.id).padStart(2, '0')} — ${selectedTrack.name}`}
            </div>
            <div className="text-[10px] text-[#7b8291] mt-0.5">Live Web Audio DSP • SoundFont2 + Synths + AudioClips</div>
          </div>
          <div className="daw-well rounded px-2 py-1 text-right shrink-0">
            <div ref={lufsRef} className="text-[9.5px] lcd-font lcd-amber font-bold leading-tight">-∞ LUFS</div>
            <div ref={peakDbRef} className="text-[9px] lcd-font text-[#34efb0] leading-tight">-∞ dB</div>
          </div>
        </div>

        <FxCard title="Parametric EQ 2 (Live FFT)" enabled={fx.eqEnabled} onToggle={(eqEnabled) => updateFx(selectedTrack.id, { eqEnabled })}>
          <ParametricEq2Graph
            trackId={selectedTrack.id}
            low={fx.eqLowGain}
            mid={fx.eqMidGain}
            high={fx.eqHighGain}
            onChange={(band, val) => {
              if (band === 'low') updateFx(selectedTrack.id, { eqLowGain: val });
              else if (band === 'mid') updateFx(selectedTrack.id, { eqMidGain: val });
              else updateFx(selectedTrack.id, { eqHighGain: val });
            }}
          />
          <div className="flex justify-around mt-2.5">
            <Knob label="Low" value={fx.eqLowGain} min={-12} max={12} defaultValue={0} bipolar color="#ff6b4a" displayValue={`${fx.eqLowGain.toFixed(1)}dB`} onChange={(eqLowGain) => updateFx(selectedTrack.id, { eqLowGain })} />
            <Knob label="Mid" value={fx.eqMidGain} min={-12} max={12} defaultValue={0} bipolar color="#fbbf24" displayValue={`${fx.eqMidGain.toFixed(1)}dB`} onChange={(eqMidGain) => updateFx(selectedTrack.id, { eqMidGain })} />
            <Knob label="High" value={fx.eqHighGain} min={-12} max={12} defaultValue={0} bipolar color="#38bdf8" displayValue={`${fx.eqHighGain.toFixed(1)}dB`} onChange={(eqHighGain) => updateFx(selectedTrack.id, { eqHighGain })} />
          </div>
        </FxCard>

        <FxCard title="DJ Filter Sweep" enabled={fx.filterEnabled} onToggle={(filterEnabled) => updateFx(selectedTrack.id, { filterEnabled })}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex gap-1 daw-well p-0.5 rounded">
              {(['lowpass', 'highpass'] as const).map((ft) => (
                <button
                  key={ft}
                  onClick={() => updateFx(selectedTrack.id, { filterType: ft })}
                  className={`px-2 py-0.5 rounded text-[9.5px] font-extrabold uppercase transition ${
                    (fx.filterType || 'lowpass') === ft ? 'bg-[#ff9830] text-black' : 'text-[#8c93a3] hover:text-white'
                  }`}
                >
                  {ft === 'lowpass' ? 'LPF' : 'HPF'}
                </button>
              ))}
            </div>
            <span className="text-[10px] lcd-font lcd-amber">{Math.round(fx.filterCutoff ?? 16000)} Hz</span>
          </div>
          <div className="flex justify-around">
            <Knob label="Cutoff" value={fx.filterCutoff ?? 16000} min={60} max={18000} defaultValue={16000} color="#ff9830" displayValue={`${Math.round(fx.filterCutoff ?? 16000)}Hz`} onChange={(filterCutoff) => updateFx(selectedTrack.id, { filterCutoff })} />
            <Knob label="Res" value={fx.filterResonance ?? 1} min={0.5} max={12} defaultValue={1} color="#ff9830" displayValue={(fx.filterResonance ?? 1).toFixed(1)} onChange={(filterResonance) => updateFx(selectedTrack.id, { filterResonance })} />
          </div>
        </FxCard>

        <FxCard title="Rhythmic Sidechain" enabled={fx.sidechainEnabled} onToggle={(sidechainEnabled) => updateFx(selectedTrack.id, { sidechainEnabled })}>
          <div className="flex items-center justify-around">
            <Knob label="Depth" value={fx.sidechainDepth ?? 0.65} min={0} max={0.95} defaultValue={0.65} color="#f472b6" displayValue={`${Math.round((fx.sidechainDepth ?? 0.65) * 100)}%`} onChange={(sidechainDepth) => updateFx(selectedTrack.id, { sidechainDepth })} />
            <div className="flex flex-col items-center gap-1.5">
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#8c93a3]">Rate</span>
              <div className="flex gap-1 daw-well p-0.5 rounded">
                {[0.5, 1, 2].map((r) => (
                  <button
                    key={r}
                    onClick={() => updateFx(selectedTrack.id, { sidechainRateBeats: r })}
                    className={`px-2 py-1 rounded text-[10px] font-extrabold transition ${
                      (fx.sidechainRateBeats ?? 1) === r ? 'bg-[#f472b6] text-black' : 'text-[#8c93a3] hover:text-white'
                    }`}
                  >
                    {r === 0.5 ? '1/8' : r === 1 ? '1/4' : '1/2'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </FxCard>

        <FxCard title="Dynamics Compressor" enabled={fx.compEnabled} onToggle={(compEnabled) => updateFx(selectedTrack.id, { compEnabled })}>
          <div className="flex justify-around">
            <Knob label="Thresh" value={fx.compThreshold} min={-48} max={0} defaultValue={-18} color="#38bdf8" displayValue={`${Math.round(fx.compThreshold)}dB`} onChange={(compThreshold) => updateFx(selectedTrack.id, { compThreshold })} />
            <Knob label="Ratio" value={fx.compRatio} min={1} max={20} defaultValue={4} color="#38bdf8" displayValue={`${fx.compRatio.toFixed(1)}:1`} onChange={(compRatio) => updateFx(selectedTrack.id, { compRatio })} />
          </div>
        </FxCard>

        <FxCard title="Analog Drive & Mono-Bass" enabled={fx.driveEnabled || fx.monoBassEnabled} onToggle={(driveEnabled) => updateFx(selectedTrack.id, { driveEnabled })}>
          <div className="flex justify-around items-center">
            <Knob label="Drive" value={fx.driveAmount} min={0} max={1} defaultValue={0.25} color="#fb7185" displayValue={`${Math.round(fx.driveAmount * 100)}%`} onChange={(driveAmount) => updateFx(selectedTrack.id, { driveAmount })} />
            <Knob label="Width" value={fx.stereoWidth ?? 0} min={-1} max={1} defaultValue={0} bipolar color="#c084fc" displayValue={`${Math.round((fx.stereoWidth ?? 0) * 100)}%`} onChange={(stereoWidth) => updateFx(selectedTrack.id, { stereoWidth })} />
            <button
              onClick={() => updateFx(selectedTrack.id, { monoBassEnabled: !fx.monoBassEnabled })}
              className={`px-2 py-1.5 rounded text-[9.5px] font-extrabold border transition ${
                fx.monoBassEnabled ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#38bdf8]' : 'daw-btn text-[#8c93a3]'
              }`}
              title="Sum sub-bass below 120 Hz to mono for club & mix clarity"
            >
              Mono &lt;120Hz
            </button>
          </div>
        </FxCard>

        <FxCard title="GravyAmp Guitar / Bass Rig" enabled={Boolean(fx.ampEnabled)} onToggle={(ampEnabled) => updateFx(selectedTrack.id, { ampEnabled })}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <select
              value={fx.ampCabinet || 'crunch_brit'}
              onChange={(e) => updateFx(selectedTrack.id, { ampCabinet: e.target.value as AmpCabinetType })}
              className="daw-select px-2 py-1 text-[10.5px] font-bold flex-1"
            >
              <option value="clean_twin">Clean Twin Combo</option>
              <option value="crunch_brit">Brit Rock Crunch</option>
              <option value="metal_4x12">Metal 4x12 High-Gain</option>
              <option value="bass_svt">Bass SVT 8x10 Stack</option>
            </select>
            <Knob label="Gain" value={fx.ampDrive ?? 0.55} min={0} max={1} defaultValue={0.55} size={30} color="#ff6b4a" displayValue={`${Math.round((fx.ampDrive ?? 0.55) * 100)}%`} onChange={(ampDrive) => updateFx(selectedTrack.id, { ampDrive })} />
          </div>
        </FxCard>

        <FxCard title="OTT Multiband Comp" enabled={Boolean(fx.ottEnabled)} onToggle={(ottEnabled) => updateFx(selectedTrack.id, { ottEnabled })}>
          <div className="flex justify-around items-center">
            <Knob label="Depth" value={fx.ottDepth ?? 0.5} min={0} max={1} defaultValue={0.5} color="#2ee6a6" displayValue={`${Math.round((fx.ottDepth ?? 0.5) * 100)}%`} onChange={(ottDepth) => updateFx(selectedTrack.id, { ottDepth })} />
            <div className="text-[10px] text-[#8c93a3] max-w-[140px] leading-snug">
              3-band upward/downward smack for EDM, Hyperpop, Drums & Synths.
            </div>
          </div>
        </FxCard>

        <FxCard title="Phaser & Bitcrusher" enabled={Boolean(fx.phaserEnabled || fx.bitcrushEnabled)} onToggle={(v) => updateFx(selectedTrack.id, { phaserEnabled: v })}>
          <div className="flex justify-around items-center">
            <Knob label="Phsr Hz" value={fx.phaserRate ?? 0.8} min={0.1} max={6} defaultValue={0.8} color="#f472b6" displayValue={`${(fx.phaserRate ?? 0.8).toFixed(1)}Hz`} onChange={(phaserRate) => updateFx(selectedTrack.id, { phaserRate, phaserEnabled: true })} />
            <Knob label="Phsr Mix" value={fx.phaserDepth ?? 0.5} min={0} max={1} defaultValue={0.5} color="#f472b6" displayValue={`${Math.round((fx.phaserDepth ?? 0.5) * 100)}%`} onChange={(phaserDepth) => updateFx(selectedTrack.id, { phaserDepth, phaserEnabled: true })} />
            <div className="flex flex-col items-center gap-1">
              <Knob label="Crush" value={fx.bitcrushBits ?? 8} min={3} max={16} defaultValue={8} color="#fbbf24" displayValue={`${Math.round(fx.bitcrushBits ?? 8)}b`} onChange={(v) => updateFx(selectedTrack.id, { bitcrushBits: Math.round(v), bitcrushEnabled: true })} />
              <button
                onClick={() => updateFx(selectedTrack.id, { bitcrushEnabled: !fx.bitcrushEnabled })}
                className={`px-1.5 py-0.5 rounded text-[8.5px] font-extrabold ${fx.bitcrushEnabled ? 'bg-[#fbbf24] text-black' : 'bg-[#0e1014] text-[#636a78]'}`}
              >
                {fx.bitcrushEnabled ? 'BIT ON' : 'BIT OFF'}
              </button>
            </div>
          </div>
        </FxCard>

        <FxCard title="Stereo Tempo Delay" enabled={fx.delayEnabled} onToggle={(delayEnabled) => updateFx(selectedTrack.id, { delayEnabled })}>
          <div className="flex justify-around">
            <Knob label="Beats" value={fx.delayBeats} min={0.125} max={1.5} defaultValue={0.75} color="#c084fc" displayValue={`${fx.delayBeats.toFixed(2)}bt`} onChange={(delayBeats) => updateFx(selectedTrack.id, { delayBeats })} />
            <Knob label="Fdbk" value={fx.delayFeedback} min={0} max={0.85} defaultValue={0.35} color="#c084fc" displayValue={`${Math.round(fx.delayFeedback * 100)}%`} onChange={(delayFeedback) => updateFx(selectedTrack.id, { delayFeedback })} />
            <Knob label="Mix" value={fx.delayMix} min={0} max={1} defaultValue={0.25} color="#c084fc" displayValue={`${Math.round(fx.delayMix * 100)}%`} onChange={(delayMix) => updateFx(selectedTrack.id, { delayMix })} />
          </div>
        </FxCard>

        <FxCard title="Convolution Reverb" enabled={fx.reverbEnabled} onToggle={(reverbEnabled) => updateFx(selectedTrack.id, { reverbEnabled })}>
          <div className="flex justify-around">
            <Knob label="Decay" value={fx.reverbDecay} min={0.3} max={4.5} defaultValue={2.0} color="#2ee6a6" displayValue={`${fx.reverbDecay.toFixed(1)}s`} onChange={(reverbDecay) => updateFx(selectedTrack.id, { reverbDecay })} />
            <Knob label="Mix" value={fx.reverbMix} min={0} max={1} defaultValue={0.25} color="#2ee6a6" displayValue={`${Math.round(fx.reverbMix * 100)}%`} onChange={(reverbMix) => updateFx(selectedTrack.id, { reverbMix })} />
          </div>
        </FxCard>

        <FxCard title="Stereo Chorus" enabled={fx.chorusEnabled} onToggle={(chorusEnabled) => updateFx(selectedTrack.id, { chorusEnabled })}>
          <div className="flex justify-around">
            <Knob label="Depth" value={fx.chorusMix} min={0} max={1} defaultValue={0.25} color="#fbbf24" displayValue={`${Math.round(fx.chorusMix * 100)}%`} onChange={(chorusMix) => updateFx(selectedTrack.id, { chorusMix })} />
          </div>
        </FxCard>
      </div>
    </div>
  );
};

/* Custom Machined 3D Studio Fader — zero browser range-input ugliness */
const StudioFader: React.FC<{
  value: number;
  min: number;
  max: number;
  defaultValue: number;
  height: number;
  accent: string;
  onChange: (val: number) => void;
}> = ({ value, min, max, defaultValue, height, accent, onChange }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const norm = Math.max(0, Math.min(1, (value - min) / Math.max(0.0001, max - min)));
  const capH = 26;
  const travel = height - capH;
  const topPx = (1 - norm) * travel;
  const unityNorm = (0.8 - min) / (max - min);
  const unityTop = (1 - unityNorm) * travel + capH / 2;

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const rel = 1 - (clientY - rect.top - capH / 2) / travel;
    const clamped = Math.max(0, Math.min(1, rel));
    const next = min + clamped * (max - min);
    onChange(Number(next.toFixed(3)));
  };

  return (
    <div
      ref={trackRef}
      style={{ height }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onChange(defaultValue);
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        updateFromClientY(e.clientY);
      }}
      onPointerMove={(e) => {
        if (!e.buttons) return;
        updateFromClientY(e.clientY);
      }}
      className="relative w-7 flex items-center justify-center cursor-ns-resize select-none"
      title="Drag fader vertically (double-click for unity 0dB)"
    >
      {/* Unity 0dB tick mark */}
      <div style={{ top: unityTop }} className="absolute left-0 right-0 h-[1px] bg-[#ff9830]/45 pointer-events-none" />

      {/* Recessed physical fader slot */}
      <div className="w-[5px] h-full rounded-full bg-[#090a0d] border border-[#2b303a] shadow-[inset_0_2px_5px_rgba(0,0,0,0.95)] relative overflow-hidden">
        <div
          className="absolute bottom-0 left-0 right-0 rounded-full opacity-55"
          style={{ height: `${Math.round(norm * 100)}%`, backgroundColor: accent }}
        />
      </div>

      {/* Machined 3D Fader Cap */}
      <div
        style={{ top: topPx, height: capH }}
        className="absolute left-0.5 right-0.5 rounded-[4px] bg-gradient-to-b from-[#555c6c] via-[#343945] to-[#1e2129] border border-[#0b0c0e] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_3px_6px_rgba(0,0,0,0.75)] flex flex-col items-center justify-center gap-[2px] pointer-events-none"
      >
        <div className="w-3.5 h-[1px] bg-black/50" />
        <div className="w-4 h-[2px] rounded-full shadow-[0_0_5px_rgba(255,255,255,0.5)]" style={{ backgroundColor: accent }} />
        <div className="w-3.5 h-[1px] bg-black/50" />
      </div>
    </div>
  );
};

const ParametricEq2Graph: React.FC<{
  trackId: number;
  low: number;
  mid: number;
  high: number;
  onChange: (band: 'low' | 'mid' | 'high', db: number) => void;
}> = ({ trackId, low, mid, high, onChange }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const w = 280;
  const h = 92;

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#08090c';
          ctx.fillRect(0, 0, w, h);

          // Subtle studio frequency grid lines
          ctx.strokeStyle = 'rgba(255,255,255,0.045)';
          ctx.lineWidth = 1;
          for (const gx of [46, 102, 160, 218]) {
            ctx.beginPath();
            ctx.moveTo(gx, 0);
            ctx.lineTo(gx, h);
            ctx.stroke();
          }

          const data = audioEngine.getTrackFrequencyData(trackId);
          const bars = 48;
          const barW = w / bars;
          for (let i = 0; i < bars; i++) {
            const idx = Math.min(data.length - 1, Math.floor(Math.pow(i / bars, 1.6) * data.length));
            const v = data[idx] / 255;
            const bh = v * (h - 6);
            ctx.fillStyle = `rgba(255, 152, 48, ${0.14 + v * 0.5})`;
            ctx.fillRect(i * barW, h - bh, Math.max(1, barW - 1), bh);
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [trackId]);

  const dbToY = (db: number) => h / 2 - (db / 12) * (h * 0.36);
  const lx = 48, mx = 140, hx = 232;
  const ly = dbToY(low), my = dbToY(mid), hy = dbToY(high);
  const curve = `M 0 ${ly.toFixed(1)} L ${lx} ${ly.toFixed(1)} C ${lx + 42} ${ly.toFixed(1)} ${mx - 42} ${my.toFixed(1)} ${mx} ${my.toFixed(1)} C ${mx + 42} ${my.toFixed(1)} ${hx - 42} ${hy.toFixed(1)} ${hx} ${hy.toFixed(1)} L ${w} ${hy.toFixed(1)}`;

  const dragBand = (band: 'low' | 'mid' | 'high', e: React.MouseEvent) => {
    e.stopPropagation();
    const box = (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect();
    const updateY = (clientY: number) => {
      const rel = (clientY - box.top) / box.height;
      const db = Math.max(-12, Math.min(12, Number(((0.5 - rel) * 26).toFixed(1))));
      onChange(band, db);
    };
    updateY(e.clientY);
    const onMove = (me: MouseEvent) => updateY(me.clientY);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div className="relative daw-well rounded-md overflow-hidden select-none" style={{ height: h }}>
      <canvas ref={canvasRef} width={w} height={h} className="w-full h-full block" />
      <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 w-full h-full pointer-events-none">
        <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
        <path d={`${curve} L ${w} ${h / 2} L 0 ${h / 2} Z`} fill="#ff9830" fillOpacity={0.16} />
        <path d={curve} fill="none" stroke="#ffa23a" strokeWidth={2} />
      </svg>
      <div className="absolute bottom-0.5 inset-x-1.5 flex justify-between text-[7.5px] lcd-font text-[#585f6d] pointer-events-none">
        <span>60Hz</span>
        <span>250Hz</span>
        <span>1kHz</span>
        <span>4kHz</span>
        <span>16kHz</span>
      </div>
      {(
        [
          ['low', lx, ly, '#ff6b4a', '1'],
          ['mid', mx, my, '#fbbf24', '2'],
          ['high', hx, hy, '#38bdf8', '3'],
        ] as const
      ).map(([band, x, y, col, lbl]) => (
        <div
          key={band}
          onMouseDown={(e) => dragBand(band, e)}
          style={{ left: `${(x / w) * 100}%`, top: `${(y / h) * 100}%`, borderColor: col, boxShadow: `0 0 8px ${col}66` }}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-4.5 h-4.5 rounded-full bg-[#111215] border-2 flex items-center justify-center text-[8px] font-extrabold text-white cursor-ns-resize hover:scale-125 transition"
          title={`Drag Band ${lbl} vertically`}
        >
          {lbl}
        </div>
      ))}
    </div>
  );
};

const FxCard: React.FC<{
  title: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  children: React.ReactNode;
}> = ({ title, enabled, onToggle, children }) => (
  <div className={`rounded-xl border p-3 transition ${enabled ? 'daw-panel' : 'bg-[#14161a] border-[#22252d] opacity-65'}`}>
    <div className="flex items-center justify-between mb-2.5 pb-1.5 border-b border-[#282d37]">
      <div className="flex items-center gap-2">
        <button
          onClick={() => onToggle(!enabled)}
          className={`w-2.5 h-2.5 rounded-full border transition ${
            enabled
              ? 'bg-[#34efb0] border-[#a7ffdf] shadow-[0_0_8px_#2ee6a6]'
              : 'bg-[#1a1d24] border-[#3d4352]'
          }`}
          title={enabled ? 'Bypass Effect' : 'Enable Effect'}
        />
        <span className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#d6dbe5]">{title}</span>
      </div>
      <button
        onClick={() => onToggle(!enabled)}
        className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider transition ${
          enabled ? 'bg-[#2ee6a6]/15 text-[#34efb0]' : 'bg-[#0e1014] text-[#636a78]'
        }`}
      >
        {enabled ? 'ON' : 'OFF'}
      </button>
    </div>
    {children}
  </div>
);
