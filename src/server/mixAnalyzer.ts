import type { Channel, Note, Project } from '../shared/types.js';
import { isMidiInScale, midiToFreq, midiToNoteName } from '../shared/theory.js';

export interface MixAnalysisReport {
  projectName: string;
  bpm: number;
  keyScale: string;
  analyzedScope: string;
  estimatedPeakDbfs: number;
  estimatedLufs: number;
  clippingRisk: 'none' | 'moderate' | 'high';
  frequencyBalancePct: {
    sub_20_80Hz: number;
    lowMid_80_350Hz: number;
    mid_350_2500Hz: number;
    high_2500_16000Hz: number;
  };
  outOfScaleNotesCount: number;
  outOfScaleSample: Array<{ channel: string; note: string; beat: number }>;
  channelBreakdown: Array<{
    channelId: string;
    name: string;
    type: string;
    mixerTrackId: number;
    noteCount: number;
    avgVelocity: number;
    pitchRange: string;
    dominantBand: string;
  }>;
  warnings: string[];
  suggestions: string[];
}

/**
 * Deterministic Spectral, Loudness, Masking & Musical Mix Analyzer for AI Agents.
 * Allows Claude to inspect its own composition and automatically polish EQ, levels,
 * stereo width, risers/transitions, and out-of-key notes!
 */
export function analyzeProjectMix(project: Project, startBeat?: number, endBeat?: number): MixAnalysisReport {
  const activePat = project.patterns.find((p) => p.id === project.activePatternId) || project.patterns[0];
  const hasSongClips = project.playlistClips.length > 0;
  const scopeLabel =
    startBeat !== undefined || endBeat !== undefined
      ? `Beats ${startBeat ?? 0}–${endBeat ?? 'end'}`
      : hasSongClips
      ? `Full Song Arrangement (${project.playlistClips.length} clips, ${project.audioClips?.length || 0} audio clips)`
      : `Active Pattern "${activePat?.name || 'None'}"`;

  // Gather note events per channel
  const channelEvents = new Map<string, Note[]>();
  for (const ch of project.channels) channelEvents.set(ch.id, []);

  if (hasSongClips && startBeat === undefined && endBeat === undefined) {
    for (const clip of project.playlistClips) {
      const pat = project.patterns.find((p) => p.id === clip.patternId);
      if (!pat) continue;
      for (const ch of project.channels) {
        const list = pat.channelNotes[ch.id] || [];
        const bucket = channelEvents.get(ch.id)!;
        for (const n of list) {
          bucket.push({ ...n, beat: clip.startBeat + n.beat });
        }
      }
    }
  } else if (activePat) {
    for (const ch of project.channels) {
      const list = (activePat.channelNotes[ch.id] || []).filter(
        (n) => (startBeat === undefined || n.beat >= startBeat) && (endBeat === undefined || n.beat < endBeat)
      );
      channelEvents.set(ch.id, list);
    }
  }

  let subE = 0, lowMidE = 0, midE = 0, highE = 0;
  let totalGainEnergy = 0;
  let peakSim = 0;
  let outOfScaleCount = 0;
  const outOfScaleSample: Array<{ channel: string; note: string; beat: number }> = [];
  const lowMidChannels: string[] = [];
  const breakdown: MixAnalysisReport['channelBreakdown'] = [];

  const masterTrack = project.mixer.find((m) => m.id === 0);
  const masterVol = masterTrack?.volume ?? 0.9;

  for (const ch of project.channels) {
    if (ch.mute) continue;
    const notes = channelEvents.get(ch.id) || [];
    const mix = project.mixer.find((m) => m.id === ch.mixerTrackId);
    if (mix?.mute) continue;

    const effVol = ch.volume * (mix?.volume ?? 0.85) * masterVol;
    const eqLowMult = mix?.effects.eqEnabled ? Math.pow(10, (mix.effects.eqLowGain || 0) / 20) : 1;
    const eqMidMult = mix?.effects.eqEnabled ? Math.pow(10, (mix.effects.eqMidGain || 0) / 20) : 1;
    const eqHighMult = mix?.effects.eqEnabled ? Math.pow(10, (mix.effects.eqHighGain || 0) / 20) : 1;

    let chSub = 0, chLowMid = 0, chMid = 0, chHigh = 0;
    let velSum = 0;
    let minMidi = 127, maxMidi = 0;

    for (const n of notes) {
      if (n.slide) continue;
      velSum += n.velocity;
      minMidi = Math.min(minMidi, n.midi);
      maxMidi = Math.max(maxMidi, n.midi);

      const weight = n.velocity * effVol * Math.min(2, Math.max(0.25, n.duration));

      if (ch.type === 'drums') {
        if (n.midi <= 36) chSub += weight * 1.4 * eqLowMult;
        else if (n.midi === 38 || n.midi === 39 || n.midi === 40) {
          chLowMid += weight * 0.5 * eqLowMult;
          chMid += weight * 0.8 * eqMidMult;
          chHigh += weight * 0.5 * eqHighMult;
        } else if (n.midi === 42 || n.midi === 46 || n.midi === 49 || n.midi === 51 || n.midi === 70) {
          chHigh += weight * 0.9 * eqHighMult;
        } else {
          chLowMid += weight * 0.8 * eqLowMult;
        }
      } else {
        // Check scale adherence for melodic channels
        if (!isMidiInScale(n.midi, project.key, project.scale)) {
          outOfScaleCount++;
          if (outOfScaleSample.length < 8) {
            outOfScaleSample.push({ channel: ch.name, note: midiToNoteName(n.midi), beat: n.beat });
          }
        }
        const f = midiToFreq(n.midi);
        const cutoff =
          ch.type === 'synth'
            ? ch.synth?.filterCutoff ?? 3000
            : ch.type === 'fm'
            ? ch.fm?.filterCutoff ?? 6000
            : 8000;
        const bright = Math.min(1, cutoff / 6000);

        if (f < 85) {
          chSub += weight * 1.15 * eqLowMult;
          chLowMid += weight * 0.35 * eqLowMult;
        } else if (f < 350) {
          chLowMid += weight * 0.95 * eqLowMult;
          chMid += weight * 0.45 * bright * eqMidMult;
        } else if (f < 2500) {
          chMid += weight * 0.9 * eqMidMult;
          chHigh += weight * 0.35 * bright * eqHighMult;
        } else {
          chHigh += weight * 0.95 * eqHighMult;
        }
      }
    }

    subE += chSub;
    lowMidE += chLowMid;
    midE += chMid;
    highE += chHigh;

    if (notes.length > 0) {
      const avgV = velSum / notes.length;
      peakSim += effVol * avgV * 0.42;
      totalGainEnergy += chSub + chLowMid + chMid + chHigh;
      if (chLowMid > 1.8 && ch.type !== 'drums') lowMidChannels.push(`${ch.name} (FX ${ch.mixerTrackId})`);
    }

    const domBand =
      chSub >= chLowMid && chSub >= chMid && chSub >= chHigh
        ? 'Sub (20-80Hz)'
        : chLowMid >= chMid && chLowMid >= chHigh
        ? 'Low-Mid (80-350Hz)'
        : chMid >= chHigh
        ? 'Mid (350-2.5kHz)'
        : 'High (2.5k-16kHz)';

    breakdown.push({
      channelId: ch.id,
      name: ch.name,
      type: ch.type,
      mixerTrackId: ch.mixerTrackId,
      noteCount: notes.length,
      avgVelocity: notes.length ? Number((velSum / notes.length).toFixed(2)) : 0,
      pitchRange: notes.length ? `${midiToNoteName(minMidi)}–${midiToNoteName(maxMidi)}` : 'empty',
      dominantBand: notes.length ? domBand : 'silent',
    });
  }

  const sumBands = Math.max(0.0001, subE + lowMidE + midE + highE);
  const subPct = Math.round((subE / sumBands) * 100);
  const lowMidPct = Math.round((lowMidE / sumBands) * 100);
  const midPct = Math.round((midE / sumBands) * 100);
  const highPct = Math.max(0, 100 - subPct - lowMidPct - midPct);

  const estPeak = Number(Math.min(2.5, 20 * Math.log10(Math.max(0.01, peakSim))).toFixed(1));
  const estLufs = Number(Math.max(-36, Math.min(-4, estPeak - 8.5 + (masterTrack?.effects.compEnabled ? 2.2 : 0))).toFixed(1));
  const clippingRisk: MixAnalysisReport['clippingRisk'] =
    estPeak > -0.5 ? 'high' : estPeak > -3.0 ? 'moderate' : 'none';

  const warnings: string[] = [];
  const suggestions: string[] = [];

  if (clippingRisk === 'high') {
    warnings.push(`Estimated peak (${estPeak} dBFS) is very hot — risk of limiter pumping or distortion.`);
    suggestions.push('Lower channel volumes slightly (around 0.70–0.85) or enable Master Compressor (trackId 0).');
  }
  if (lowMidChannels.length >= 3 && lowMidPct > 38) {
    warnings.push(`Low-mid buildup (${lowMidPct}%) across ${lowMidChannels.join(', ')}.`);
    suggestions.push('Roll off Low EQ (-3dB to -6dB) on non-bass chord/pad/lead mixer tracks so the bass & kick breathe cleanly.');
  }
  if (subPct < 10 && project.channels.length >= 3) {
    suggestions.push('Sub-bass energy is light (<10%) — consider adding a Deep 808 Sub or boosting Low EQ on your bass channel.');
  }
  if (highPct < 10 && project.channels.length >= 3) {
    suggestions.push('High-end air is dark (<10%) — consider adding crispy hi-hats/shakers or boosting High EQ (+2dB) on leads/keys.');
  }
  if (outOfScaleCount > 0) {
    warnings.push(`${outOfScaleCount} melodic notes fall outside ${project.key} ${project.scale} (could be intentional chromatic/jazz tension, or accidental).`);
  }
  if (project.playlistClips.length >= 2 && (!project.audioClips || project.audioClips.length === 0)) {
    suggestions.push('No transition FX Audio Clips placed yet — add "riser_white_noise_2bar.wav" and "sub_drop_impact.wav" via add_audio_clip before section changes!');
  }
  if (!project.automationClips || project.automationClips.length === 0) {
    suggestions.push('No Automation Clips yet — add a mixer_filter sweep or mixer_reverb swell via set_automation for dynamic movement!');
  }
  if (totalGainEnergy < 0.01) {
    warnings.push('No audible notes detected in the analyzed scope.');
  }

  return {
    projectName: project.name,
    bpm: project.bpm,
    keyScale: `${project.key} ${project.scale}`,
    analyzedScope: scopeLabel,
    estimatedPeakDbfs: estPeak,
    estimatedLufs: estLufs,
    clippingRisk,
    frequencyBalancePct: {
      sub_20_80Hz: subPct,
      lowMid_80_350Hz: lowMidPct,
      mid_350_2500Hz: midPct,
      high_2500_16000Hz: highPct,
    },
    outOfScaleNotesCount: outOfScaleCount,
    outOfScaleSample,
    channelBreakdown: breakdown,
    warnings,
    suggestions,
  };
}
