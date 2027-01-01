import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { AiActivity, MixerEffects, MixerTrack, Project } from '../../shared/types.js';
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
  const peakHold = useRef<Map<number, number>>(new Map());

  // Zero-re-render 60fps Hardware VU Meters (direct DOM mutations — 0 React renders!)
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      for (const [id, el] of meterRefs.current.entries()) {
        const raw = audioEngine.getMeterLevel(id);
        const prev = peakHold.current.get(id) || 0;
        const smoothed = raw > prev ? raw : Math.max(0, prev * 0.88);
        peakHold.current.set(id, smoothed);
        const pct = Math.round(smoothed * 100);
        el.style.height = `${pct}%`;
        el.style.background =
          smoothed > 0.85
            ? 'linear-gradient(to top, #2ee6a6 0%, #f5d03b 70%, #ef4444 100%)'
            : 'linear-gradient(to top, #2ee6a6 0%, #f5d03b 85%)';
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

  return (
    <div className="flex h-full bg-[#13171f] overflow-hidden">
      {/* Mixer Console Strips */}
      <div className="flex-1 overflow-x-auto p-3 flex gap-1.5 items-stretch">
        {project.mixer.map((track) => {
          const isSelected = track.id === selectedTrackId;
          const isAiLit = highlight?.mixerTrackId === track.id;
          const routedChannels = project.channels.filter((c) => c.mixerTrackId === track.id);

          return (
            <div
              key={track.id}
              onClick={() => setSelectedTrackId(track.id)}
              className={`w-[78px] shrink-0 rounded-lg border flex flex-col items-center py-2 px-1.5 cursor-pointer transition ${
                isAiLit
                  ? 'ai-highlight-pulse bg-[#1a262c] border-[#2ee6a6]'
                  : isSelected
                  ? 'bg-gradient-to-b from-[#252d3e] to-[#1b2230] border-[#ff8c32] shadow-lg'
                  : track.id === 0
                  ? 'bg-gradient-to-b from-[#232938] to-[#1a1f2b] border-[#424d66]'
                  : 'bg-[#181d27] border-[#262f40] hover:border-[#3c4861]'
              }`}
            >
              <div
                className="w-full text-center text-[10px] font-extrabold rounded py-0.5 mb-1 truncate text-black"
                style={{ backgroundColor: track.color }}
                title={track.name}
              >
                {track.id === 0 ? 'MASTER' : `${track.id}. ${track.name}`}
              </div>

              <div className="text-[9px] text-slate-400 h-3.5 truncate w-full text-center">
                {track.id === 0 ? 'MAIN BUS' : routedChannels.length > 0 ? routedChannels.map((c) => c.name).join(', ') : '—'}
              </div>

              <div className="flex items-center gap-1 my-1" onClick={(e) => e.stopPropagation()}>
                <Knob value={track.pan} min={-1} max={1} defaultValue={0} size={26} bipolar color="#38bdf8" onChange={(pan) => updateTrack(track.id, { pan })} />
                <Knob value={track.effects.stereoWidth ?? 0} min={-1} max={1} defaultValue={0} size={26} bipolar color="#c084fc" onChange={(stereoWidth) => updateFx(track.id, { stereoWidth })} />
              </div>
              <div className="flex justify-between w-full px-1 text-[8px] text-slate-500 -mt-1 mb-1">
                <span>PAN</span>
                <span>SEP</span>
              </div>

              {/* Hardware VU Meter + dB Scale + Fader */}
              <div className="flex-1 flex items-center justify-center gap-1.5 my-1 w-full min-h-[145px]">
                <div className="flex flex-col justify-between h-[136px] text-[7px] lcd-font text-slate-600 select-none">
                  <span>+6</span>
                  <span>0</span>
                  <span>-6</span>
                  <span>-12</span>
                  <span>-24</span>
                  <span>-∞</span>
                </div>

                {/* Zero-Re-Render VU Meter Bar */}
                <div className="w-3 h-[136px] bg-[#0a0d13] rounded-sm border border-[#283144] overflow-hidden flex flex-col justify-end p-[1px]">
                  <div
                    ref={(el) => {
                      if (el) meterRefs.current.set(track.id, el);
                      else meterRefs.current.delete(track.id);
                    }}
                    className="w-full rounded-t-[1px] will-change-[height]"
                    style={{ height: '0%' }}
                  />
                </div>

                <div className="h-[136px] flex items-center" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="range"
                    min={0}
                    max={1.25}
                    step={0.01}
                    value={track.volume}
                    onChange={(e) => updateTrack(track.id, { volume: Number(e.target.value) })}
                    className="accent-[#ff8c32] cursor-ns-resize"
                    style={{ writingMode: 'vertical-lr', direction: 'rtl', height: '136px', width: '18px' }}
                  />
                </div>
              </div>

              <div className="text-[10px] lcd-font text-slate-300 mb-1.5">{Math.round(track.volume * 100)}%</div>

              <div className="flex items-center gap-1 mb-1.5">
                {[
                  ['EQ', track.effects.eqEnabled && (track.effects.eqLowGain || track.effects.eqMidGain || track.effects.eqHighGain)],
                  ['FLT', track.effects.filterEnabled],
                  ['CMP', track.effects.compEnabled],
                  ['DLY', track.effects.delayEnabled],
                  ['REV', track.effects.reverbEnabled],
                  ['SC', track.effects.sidechainEnabled],
                ].map(([lbl, on]) => (
                  <span key={String(lbl)} className={`w-1.5 h-1.5 rounded-full ${on ? 'bg-[#2ee6a6] shadow-[0_0_5px_#2ee6a6]' : 'bg-[#2a3140]'}`} title={`${lbl}: ${on ? 'Active' : 'Bypass'}`} />
                ))}
              </div>

              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                <button onClick={() => updateTrack(track.id, { mute: !track.mute })} className={`p-1 rounded ${track.mute ? 'bg-[#11141c] text-slate-600' : 'bg-[#2ee6a6]/20 text-[#2ee6a6]'}`}>
                  {track.mute ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                </button>
                {track.id !== 0 && (
                  <button onClick={() => updateTrack(track.id, { solo: !track.solo })} className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${track.solo ? 'bg-[#ff9f2e] text-black' : 'bg-[#11141c] text-slate-500'}`}>
                    S
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Right-Side Pro Effect Rack */}
      <div className="w-80 bg-[#181d27] border-l border-[#2d3648] p-3.5 overflow-y-auto shrink-0 space-y-2.5">
        <div className="flex items-center justify-between border-b border-[#2a3345] pb-2">
          <div>
            <div className="text-xs font-bold text-slate-100">
              {selectedTrack.id === 0 ? 'Master Bus FX Rack' : `Insert ${selectedTrack.id}: ${selectedTrack.name}`}
            </div>
            <div className="text-[10px] text-slate-400">Live DSP • Includes SoundFont2 Channels</div>
          </div>
          <span className="w-3 h-3 rounded-full" style={{ backgroundColor: selectedTrack.color }} />
        </div>

        <FxCard title="Fruity Parametric EQ 2 (Live FFT)" enabled={fx.eqEnabled} onToggle={(eqEnabled) => updateFx(selectedTrack.id, { eqEnabled })}>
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
          <div className="flex justify-around mt-2">
            <Knob label="Low" value={fx.eqLowGain} min={-12} max={12} defaultValue={0} bipolar color="#ff6b4a" displayValue={`${fx.eqLowGain.toFixed(1)}dB`} onChange={(eqLowGain) => updateFx(selectedTrack.id, { eqLowGain })} />
            <Knob label="Mid" value={fx.eqMidGain} min={-12} max={12} defaultValue={0} bipolar color="#f5d03b" displayValue={`${fx.eqMidGain.toFixed(1)}dB`} onChange={(eqMidGain) => updateFx(selectedTrack.id, { eqMidGain })} />
            <Knob label="High" value={fx.eqHighGain} min={-12} max={12} defaultValue={0} bipolar color="#38bdf8" displayValue={`${fx.eqHighGain.toFixed(1)}dB`} onChange={(eqHighGain) => updateFx(selectedTrack.id, { eqHighGain })} />
          </div>
        </FxCard>

        <FxCard title="DJ Filter Sweep (Automatable)" enabled={fx.filterEnabled} onToggle={(filterEnabled) => updateFx(selectedTrack.id, { filterEnabled })}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex gap-1">
              {(['lowpass', 'highpass'] as const).map((ft) => (
                <button key={ft} onClick={() => updateFx(selectedTrack.id, { filterType: ft })} className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${(fx.filterType || 'lowpass') === ft ? 'bg-[#ff8c32] text-black' : 'bg-[#12161e] text-slate-400'}`}>
                  {ft === 'lowpass' ? 'LPF' : 'HPF'}
                </button>
              ))}
            </div>
            <span className="text-[10px] lcd-font text-slate-400">{Math.round(fx.filterCutoff ?? 16000)} Hz</span>
          </div>
          <div className="flex justify-around">
            <Knob label="Cutoff" value={fx.filterCutoff ?? 16000} min={60} max={18000} defaultValue={16000} color="#ff8c32" displayValue={`${Math.round(fx.filterCutoff ?? 16000)}Hz`} onChange={(filterCutoff) => updateFx(selectedTrack.id, { filterCutoff })} />
            <Knob label="Res" value={fx.filterResonance ?? 1} min={0.5} max={12} defaultValue={1} color="#ff8c32" displayValue={(fx.filterResonance ?? 1).toFixed(1)} onChange={(filterResonance) => updateFx(selectedTrack.id, { filterResonance })} />
          </div>
        </FxCard>

        <FxCard title="Rhythmic Sidechain (Gross Beat)" enabled={fx.sidechainEnabled} onToggle={(sidechainEnabled) => updateFx(selectedTrack.id, { sidechainEnabled })}>
          <div className="flex items-center justify-around">
            <Knob label="Depth" value={fx.sidechainDepth ?? 0.65} min={0} max={0.95} defaultValue={0.65} color="#f472b6" displayValue={`${Math.round((fx.sidechainDepth ?? 0.65) * 100)}%`} onChange={(sidechainDepth) => updateFx(selectedTrack.id, { sidechainDepth })} />
            <div className="flex flex-col items-center gap-1">
              <span className="text-[10px] text-slate-400">Rate</span>
              <div className="flex gap-1">
                {[0.5, 1, 2].map((r) => (
                  <button key={r} onClick={() => updateFx(selectedTrack.id, { sidechainRateBeats: r })} className={`px-2 py-1 rounded text-[10px] font-bold ${(fx.sidechainRateBeats ?? 1) === r ? 'bg-[#f472b6] text-black' : 'bg-[#12161e] text-slate-400'}`}>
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

        <FxCard title="Analog Saturation / Drive" enabled={fx.driveEnabled} onToggle={(driveEnabled) => updateFx(selectedTrack.id, { driveEnabled })}>
          <div className="flex justify-around">
            <Knob label="Drive" value={fx.driveAmount} min={0} max={1} defaultValue={0.25} color="#fb7185" displayValue={`${Math.round(fx.driveAmount * 100)}%`} onChange={(driveAmount) => updateFx(selectedTrack.id, { driveAmount })} />
            <Knob label="Width" value={fx.stereoWidth ?? 0} min={-1} max={1} defaultValue={0} bipolar color="#c084fc" displayValue={`${Math.round((fx.stereoWidth ?? 0) * 100)}%`} onChange={(stereoWidth) => updateFx(selectedTrack.id, { stereoWidth })} />
          </div>
        </FxCard>

        <FxCard title="Stereo Tempo Delay" enabled={fx.delayEnabled} onToggle={(delayEnabled) => updateFx(selectedTrack.id, { delayEnabled })}>
          <div className="flex justify-around">
            <Knob label="Beats" value={fx.delayBeats} min={0.125} max={1.5} defaultValue={0.75} color="#c084fc" displayValue={`${fx.delayBeats.toFixed(2)}bt`} onChange={(delayBeats) => updateFx(selectedTrack.id, { delayBeats })} />
            <Knob label="Fdbk" value={fx.delayFeedback} min={0} max={0.85} defaultValue={0.35} color="#c084fc" displayValue={`${Math.round(fx.delayFeedback * 100)}%`} onChange={(delayFeedback) => updateFx(selectedTrack.id, { delayFeedback })} />
            <Knob label="Mix" value={fx.delayMix} min={0} max={1} defaultValue={0.25} color="#c084fc" displayValue={`${Math.round(fx.delayMix * 100)}%`} onChange={(delayMix) => updateFx(selectedTrack.id, { delayMix })} />
          </div>
        </FxCard>

        <FxCard title="Studio Convolution Reverb" enabled={fx.reverbEnabled} onToggle={(reverbEnabled) => updateFx(selectedTrack.id, { reverbEnabled })}>
          <div className="flex justify-around">
            <Knob label="Decay" value={fx.reverbDecay} min={0.3} max={4.5} defaultValue={2.0} color="#2ee6a6" displayValue={`${fx.reverbDecay.toFixed(1)}s`} onChange={(reverbDecay) => updateFx(selectedTrack.id, { reverbDecay })} />
            <Knob label="Mix" value={fx.reverbMix} min={0} max={1} defaultValue={0.25} color="#2ee6a6" displayValue={`${Math.round(fx.reverbMix * 100)}%`} onChange={(reverbMix) => updateFx(selectedTrack.id, { reverbMix })} />
          </div>
        </FxCard>

        <FxCard title="Stereo Chorus" enabled={fx.chorusEnabled} onToggle={(chorusEnabled) => updateFx(selectedTrack.id, { chorusEnabled })}>
          <div className="flex justify-around">
            <Knob label="Depth" value={fx.chorusMix} min={0} max={1} defaultValue={0.25} color="#f5d03b" displayValue={`${Math.round(fx.chorusMix * 100)}%`} onChange={(chorusMix) => updateFx(selectedTrack.id, { chorusMix })} />
          </div>
        </FxCard>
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
  const w = 264;
  const h = 76;

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0c1018';
          ctx.fillRect(0, 0, w, h);
          const data = audioEngine.getTrackFrequencyData(trackId);
          const bars = 44;
          const barW = w / bars;
          for (let i = 0; i < bars; i++) {
            const idx = Math.min(data.length - 1, Math.floor(Math.pow(i / bars, 1.6) * data.length));
            const v = data[idx] / 255;
            const bh = v * (h - 4);
            ctx.fillStyle = `rgba(255, 140, 50, ${0.15 + v * 0.45})`;
            ctx.fillRect(i * barW, h - bh, Math.max(1, barW - 1), bh);
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [trackId]);

  const dbToY = (db: number) => h / 2 - (db / 12) * (h * 0.38);
  const lx = 46, mx = 132, hx = 218;
  const ly = dbToY(low), my = dbToY(mid), hy = dbToY(high);
  const curve = `M 0 ${ly.toFixed(1)} L ${lx} ${ly.toFixed(1)} C ${lx + 38} ${ly.toFixed(1)} ${mx - 38} ${my.toFixed(1)} ${mx} ${my.toFixed(1)} C ${mx + 38} ${my.toFixed(1)} ${hx - 38} ${hy.toFixed(1)} ${hx} ${hy.toFixed(1)} L ${w} ${hy.toFixed(1)}`;

  const dragBand = (band: 'low' | 'mid' | 'high', e: React.MouseEvent) => {
    e.stopPropagation();
    const box = (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect();
    const updateY = (clientY: number) => {
      const rel = (clientY - box.top) / box.height; // 0..1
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
    <div className="relative rounded-md overflow-hidden border border-[#2c374c] select-none" style={{ height: h }}>
      <canvas ref={canvasRef} width={w} height={h} className="w-full h-full block" />
      <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 w-full h-full pointer-events-none">
        <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="#2a3447" strokeDasharray="3 3" />
        <path d={`${curve} L ${w} ${h / 2} L 0 ${h / 2} Z`} fill="#ff9f2e" fillOpacity={0.14} />
        <path d={curve} fill="none" stroke="#ff9f2e" strokeWidth={2} />
      </svg>
      {(
        [
          ['low', lx, ly, '#ff6b4a', 'L'],
          ['mid', mx, my, '#f5d03b', 'M'],
          ['high', hx, hy, '#38bdf8', 'H'],
        ] as const
      ).map(([band, x, y, col, lbl]) => (
        <div
          key={band}
          onMouseDown={(e) => dragBand(band, e)}
          style={{ left: `${(x / w) * 100}%`, top: `${(y / h) * 100}%`, backgroundColor: col }}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 border-[#0e121a] flex items-center justify-center text-[8px] font-extrabold text-black cursor-ns-resize shadow hover:scale-125 transition"
          title={`Drag ${band.toUpperCase()} EQ band vertically`}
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
  <div className={`rounded-lg border p-2.5 transition ${enabled ? 'bg-[#1f2636] border-[#3a465f]' : 'bg-[#141923] border-[#252d3e] opacity-70'}`}>
    <div className="flex items-center justify-between mb-2">
      <span className="text-[11px] font-bold text-slate-200">{title}</span>
      <button onClick={() => onToggle(!enabled)} className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider transition ${enabled ? 'bg-[#2ee6a6] text-black' : 'bg-[#262d3c] text-slate-400'}`}>
        {enabled ? 'ON' : 'OFF'}
      </button>
    </div>
    {children}
  </div>
);
