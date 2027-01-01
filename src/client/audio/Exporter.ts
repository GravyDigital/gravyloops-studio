import type { Channel, Note, PlaybackMode, Project } from '../../shared/types.js';
import { playSynthNote } from './FluxSynth.js';
import { playWavetableNote } from './GravyWave.js';
import { createDefaultModelerParams, playModelerNote } from './GravyModeler.js';
import { gmProgramToLearnedModelId } from '../../shared/learnedInstruments.js';
import { playFmNote } from './FluxFM.js';
import { playDrumHit } from './FluxDrums.js';
import { loadSampleBuffer, playSamplerNote } from './GravySampler.js';
import { FM_PRESETS, SYNTH_PRESETS } from '../../shared/presets.js';

interface ScheduledExportNote {
  channel: Channel;
  note: Note;
  allNotes: Note[];
  startBeat: number;
  durationBeats: number;
}

function collectEvents(project: Project, mode: PlaybackMode): { events: ScheduledExportNote[]; totalBeats: number } {
  const events: ScheduledExportNote[] = [];
  const anyChannelSolo = project.channels.some((c) => c.solo);

  const isChannelAudible = (ch: Channel) => {
    if (ch.mute) return false;
    if (anyChannelSolo && !ch.solo) return false;
    const mix = project.mixer.find((m) => m.id === ch.mixerTrackId);
    if (mix?.mute) return false;
    return true;
  };

  if (mode === 'pattern' || project.playlistClips.length === 0) {
    const pat = project.patterns.find((p) => p.id === project.activePatternId) || project.patterns[0];
    if (!pat) return { events: [], totalBeats: 4 };
    for (const ch of project.channels) {
      if (!isChannelAudible(ch)) continue;
      const list = pat.channelNotes[ch.id] || [];
      for (const n of list) {
        if (n.slide) continue;
        events.push({ channel: ch, note: n, allNotes: list, startBeat: n.beat, durationBeats: n.duration });
      }
    }
    return { events, totalBeats: pat.lengthBeats };
  }

  const anyTrackSolo = project.playlistTracks.some((t) => t.solo);
  let maxBeat = 16;
  for (const clip of project.playlistClips) {
    const track = project.playlistTracks[clip.trackIndex];
    if (track?.mute) continue;
    if (anyTrackSolo && !track?.solo) continue;
    const pat = project.patterns.find((p) => p.id === clip.patternId);
    if (!pat) continue;

    maxBeat = Math.max(maxBeat, clip.startBeat + clip.durationBeats);
    const patLen = Math.max(1, pat.lengthBeats);
    const loops = Math.ceil(clip.durationBeats / patLen);

    for (let loopIdx = 0; loopIdx < loops; loopIdx++) {
      const loopOffset = loopIdx * patLen;
      for (const ch of project.channels) {
        if (!isChannelAudible(ch)) continue;
        const list = pat.channelNotes[ch.id] || [];
        for (const n of list) {
          if (n.slide) continue;
          const localBeat = loopOffset + n.beat;
          if (localBeat >= clip.durationBeats - 0.0001) continue;
          const dur = Math.min(n.duration, clip.durationBeats - localBeat);
          events.push({
            channel: ch,
            note: n,
            allNotes: list,
            startBeat: clip.startBeat + localBeat,
            durationBeats: dur,
          });
        }
      }
    }
  }
  return { events, totalBeats: maxBeat };
}

export async function exportProjectToWav(project: Project, mode: PlaybackMode): Promise<Blob> {
  const { events, totalBeats } = collectEvents(project, mode);
  const secPerBeat = 60 / project.bpm;
  const totalSeconds = totalBeats * secPerBeat + 2.5;
  const sampleRate = 44100;

  const offline = new OfflineAudioContext(2, Math.ceil(totalSeconds * sampleRate), sampleRate);

  // Preload sampler buffers into offline context
  for (const ch of project.channels) {
    if (ch.type === 'sampler' && ch.sampler?.sampleFile) {
      await loadSampleBuffer(offline, ch.sampler.sampleFile);
    }
  }

  const master = offline.createGain();
  master.gain.value = project.mixer[0]?.volume ?? 0.9;
  const limiter = offline.createDynamicsCompressor();
  limiter.threshold.value = -2;
  limiter.ratio.value = 12;
  master.connect(limiter);
  limiter.connect(offline.destination);

  const channelGains = new Map<string, GainNode>();
  for (const ch of project.channels) {
    const g = offline.createGain();
    const mixTrack = project.mixer.find((m) => m.id === ch.mixerTrackId);
    g.gain.value = ch.volume * (mixTrack?.volume ?? 0.85);
    const panner = offline.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, ch.pan + (mixTrack?.pan ?? 0)));
    g.connect(panner);
    panner.connect(master);
    channelGains.set(ch.id, g);
  }

  for (const ev of events) {
    const dest = channelGains.get(ev.channel.id);
    if (!dest) continue;
    const t = ev.startBeat * secPerBeat;
    const dur = ev.durationBeats * secPerBeat;
    const slideNote = ev.allNotes.find(
      (s) => s.slide && s.beat >= ev.note.beat - 0.001 && s.beat < ev.note.beat + ev.note.duration - 0.001
    );
    const slideSpec = slideNote
      ? {
          targetMidi: slideNote.midi,
          slideStartTime: t + (slideNote.beat - ev.note.beat) * secPerBeat,
          slideEndTime: t + (slideNote.beat - ev.note.beat + slideNote.duration) * secPerBeat,
        }
      : undefined;

    if (ev.channel.type === 'drums' && ev.channel.drums) {
      playDrumHit(offline, dest, ev.channel.drums, ev.note.midi, t, ev.note.velocity);
    } else if (ev.channel.type === 'fm' && ev.channel.fm) {
      playFmNote(offline, dest, ev.channel.fm, ev.note.midi, t, dur, ev.note.velocity, ev.note.pan ?? 0);
    } else if (ev.channel.type === 'wavetable' && ev.channel.wavetable) {
      playWavetableNote(offline, dest, ev.channel.wavetable, ev.note.midi, t, dur, ev.note.velocity, ev.note.pan ?? 0, slideSpec);
    } else if (ev.channel.type === 'modeler' && ev.channel.modeler) {
      playModelerNote(offline, dest, ev.channel.modeler, ev.note.midi, t, dur, ev.note.velocity, ev.note.pan ?? 0, slideSpec);
    } else if (ev.channel.type === 'synth' && ev.channel.synth) {
      playSynthNote(offline, dest, ev.channel.synth, ev.note.midi, t, dur, ev.note.velocity, ev.note.pan ?? 0, slideSpec);
    } else if (ev.channel.type === 'sampler' && ev.channel.sampler) {
      playSamplerNote(offline, dest, ev.channel.sampler, ev.note.midi, t, dur, ev.note.velocity, ev.note.pan ?? 0, slideSpec);
    } else {
      const modelId = gmProgramToLearnedModelId(ev.channel.soundfont?.program ?? 0);
      playModelerNote(offline, dest, createDefaultModelerParams(modelId), ev.note.midi, t, dur, ev.note.velocity, ev.note.pan ?? 0, slideSpec);
    }
  }

  const rendered = await offline.startRendering();
  return audioBufferToWavBlob(rendered);
}

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numCh = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const dataSize = length * numCh * bytesPerSample;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numCh * bytesPerSample, true);
  view.setUint16(32, numCh * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = Array.from({ length: numCh }, (_, i) => buffer.getChannelData(i));
  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}

export function exportProjectToMidi(project: Project, mode: PlaybackMode): Blob {
  const { events } = collectEvents(project, mode);
  const ppq = 480;

  const encodeVarLen = (val: number): number[] => {
    let buffer = val & 0x7f;
    const out: number[] = [];
    while ((val >>= 7)) {
      buffer <<= 8;
      buffer |= (val & 0x7f) | 0x80;
    }
    while (true) {
      out.push(buffer & 0xff);
      if (buffer & 0x80) buffer >>= 8;
      else break;
    }
    return out;
  };

  const makeTrackChunk = (bytes: number[]): number[] => {
    const len = bytes.length;
    return [
      0x4d, 0x54, 0x72, 0x6b,
      (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff,
      ...bytes,
    ];
  };

  const tracks: number[][] = [];
  const usPerBeat = Math.round(60_000_000 / project.bpm);
  const tempoTrack = [
    0x00, 0xff, 0x51, 0x03, (usPerBeat >> 16) & 0xff, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff,
    0x00, 0xff, 0x58, 0x04, project.timeSignature[0], 0x02, 24, 8,
    0x00, 0xff, 0x2f, 0x00,
  ];
  tracks.push(makeTrackChunk(tempoTrack));

  let nextMidiCh = 0;
  for (const ch of project.channels) {
    const chEvents = events.filter((e) => e.channel.id === ch.id);
    if (chEvents.length === 0) continue;
    const midiCh = ch.type === 'drums' ? 9 : nextMidiCh === 9 ? ++nextMidiCh % 16 : nextMidiCh++ % 16;

    const raw: Array<{ tick: number; bytes: number[] }> = [];
    const nameBytes = Array.from(new TextEncoder().encode(ch.name));
    raw.push({ tick: 0, bytes: [0xff, 0x03, nameBytes.length, ...nameBytes] });

    if (ch.type === 'soundfont' && ch.soundfont) {
      raw.push({ tick: 0, bytes: [0xc0 | midiCh, ch.soundfont.program & 0x7f] });
    }

    for (const ev of chEvents) {
      const startTick = Math.round(ev.startBeat * ppq);
      const endTick = Math.max(startTick + 1, Math.round((ev.startBeat + ev.durationBeats) * ppq));
      const vel = Math.max(1, Math.min(127, Math.round(ev.note.velocity * 127)));
      raw.push({ tick: startTick, bytes: [0x90 | midiCh, ev.note.midi & 0x7f, vel] });
      raw.push({ tick: endTick, bytes: [0x80 | midiCh, ev.note.midi & 0x7f, 0] });
    }

    raw.sort((a, b) => a.tick - b.tick);
    const bytes: number[] = [];
    let lastTick = 0;
    for (const ev of raw) {
      const delta = Math.max(0, ev.tick - lastTick);
      lastTick = ev.tick;
      bytes.push(...encodeVarLen(delta), ...ev.bytes);
    }
    bytes.push(0x00, 0xff, 0x2f, 0x00);
    tracks.push(makeTrackChunk(bytes));
  }

  const numTracks = tracks.length;
  const header = [
    0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06,
    0x00, 0x01,
    (numTracks >> 8) & 0xff, numTracks & 0xff,
    (ppq >> 8) & 0xff, ppq & 0xff,
  ];

  const all = new Uint8Array([...header, ...tracks.flat()]);
  return new Blob([all], { type: 'audio/midi' });
}
