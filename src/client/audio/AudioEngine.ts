import type { AudioClip, AutomationClip, Channel, Note, Project, TransportState } from '../../shared/types.js';
import { playSynthNote, getSoftClipCurve, type PitchSlideSpec } from './FluxSynth.js';
import { playFmNote } from './FluxFM.js';
import { playDrumHit } from './FluxDrums.js';
import { getCachedSampleBuffer, loadSampleBuffer, playSamplerNote } from './GravySampler.js';
import { encodeStereoPcmToWav } from './AudioRecorder.js';
import { SoundFontEngine } from './SoundFontEngine.js';
import { playheadStore } from './playheadStore.js';

interface MixerStripNodes {
  input: GainNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  djFilter: BiquadFilterNode;
  drive: WaveShaperNode;
  driveDry: GainNode;
  driveWet: GainNode;
  comp: DynamicsCompressorNode;
  fxSum: GainNode;
  delay: DelayNode | null;
  delayFeedback: GainNode | null;
  delayWet: GainNode | null;
  reverb: ConvolverNode | null;
  reverbWet: GainNode | null;
  reverbDecayCached: number;
  chorusDelay: DelayNode | null;
  chorusLfo: OscillatorNode | null;
  chorusWet: GainNode | null;
  sidechainGain: GainNode;
  panner: StereoPannerNode;
  volume: GainNode;
  analyser: AnalyserNode;
  meterData: Float32Array<ArrayBuffer>;
}

interface ChannelBus {
  gain: GainNode;
  pan: StereoPannerNode;
  mixerTrackId: number;
}

function createImpulseResponse(ctx: BaseAudioContext, decaySeconds: number): AudioBuffer {
  const dur = Math.max(0.3, Math.min(4.5, decaySeconds));
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * dur);
  const buffer = ctx.createBuffer(2, length, rate);
  const attackSamples = Math.min(length, Math.floor(rate * 0.015));

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    // Warm studio hall damping (cascaded low-pass that gets darker over time — zero white-noise fizz!)
    let lp1 = 0;
    let lp2 = 0;
    for (let i = 0; i < length; i++) {
      const progress = i / length;
      const attack = i < attackSamples ? i / attackSamples : 1;
      const env = attack * Math.pow(1 - progress, 2.8);
      const raw = (Math.random() * 2 - 1) * env;
      // Progressive HF rolloff from ~3.8 kHz down to ~900 Hz across the tail
      const alpha = 0.24 * (1 - progress * 0.72) + 0.04;
      lp1 += alpha * (raw - lp1);
      lp2 += alpha * (lp1 - lp2);
      data[i] = lp2 * 0.75;
    }
  }
  return buffer;
}

export function evaluateAutomationClip(clip: AutomationClip, absBeat: number): number | null {
  if (absBeat < clip.startBeat || absBeat > clip.startBeat + clip.durationBeats) return null;
  if (!clip.points || clip.points.length === 0) return null;
  const localBeat = absBeat - clip.startBeat;
  const pts = [...clip.points].sort((a, b) => a.beat - b.beat);
  if (localBeat <= pts[0].beat) return pts[0].value;
  if (localBeat >= pts[pts.length - 1].beat) return pts[pts.length - 1].value;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (localBeat >= a.beat && localBeat <= b.beat) {
      const span = Math.max(0.0001, b.beat - a.beat);
      const t = (localBeat - a.beat) / span;
      return a.value + (b.value - a.value) * t;
    }
  }
  return pts[pts.length - 1].value;
}

/**
 * Create an inline Web Worker ticker that fires every 18ms even in background tabs
 * so Chromium never throttles our lookahead audio scheduler!
 */
function createWorkerTicker(onTick: () => void): { start: () => void; stop: () => void } {
  let worker: Worker | null = null;
  let fallbackTimer: number | null = null;

  try {
    const blob = new Blob(
      [
        `let id = null;
         self.onmessage = (e) => {
           if (e.data === 'start') {
             if (id !== null) clearInterval(id);
             id = setInterval(() => self.postMessage('tick'), 18);
           } else if (e.data === 'stop') {
             if (id !== null) { clearInterval(id); id = null; }
           }
         };`,
      ],
      { type: 'application/javascript' }
    );
    const url = URL.createObjectURL(blob);
    worker = new Worker(url);
    worker.onmessage = () => onTick();
  } catch {
    worker = null;
  }

  return {
    start() {
      if (worker) {
        worker.postMessage('start');
      } else {
        if (fallbackTimer !== null) clearInterval(fallbackTimer);
        fallbackTimer = window.setInterval(onTick, 18);
      }
    },
    stop() {
      if (worker) {
        worker.postMessage('stop');
      }
      if (fallbackTimer !== null) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    },
  };
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private strips = new Map<number, MixerStripNodes>();
  private channelBuses = new Map<string, ChannelBus>();
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterFreqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));
  private masterWaveData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256));
  public soundfont = new SoundFontEngine();

  private project: Project | null = null;
  private transport: TransportState = {
    isPlaying: false,
    mode: 'pattern',
    currentBeat: 0,
    loopEnabled: false,
    loopStartBeat: 0,
    loopEndBeat: 16,
    metronome: false,
  };

  private ticker: { start: () => void; stop: () => void } | null = null;
  private nextStepBeat = 0;
  private nextStepTime = 0;
  private playheadStartBeat = 0;
  private playheadStartTime = 0;
  private onAudioStateChange: ((state: AudioContextState) => void) | null = null;
  private rafId: number | null = null;

  // Polyphony & CPU load tracking
  private activeVoiceCount = 0;
  private readonly MAX_VOICES = 48;
  private lastStatsPush = 0;
  private smoothedPumpMs = 0;
  private activeAudioClipSources = new Set<AudioBufferSourceNode>();
  private trackFreqBuffers = new Map<number, Uint8Array<ArrayBuffer>>();

  public setAudioStateCallback(cb: (state: AudioContextState) => void): void {
    this.onAudioStateChange = cb;
  }

  public getAudioState(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  public unlockSync(): AudioContext {
    if (!this.ctx) {
      const AudioCtxCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtxCtor({ latencyHint: 'interactive' });
      this.ctx.onstatechange = () => {
        if (this.ctx) {
          this.onAudioStateChange?.(this.ctx.state);
          this.pushStats(true);
        }
      };
      this.buildMixerGraph(this.ctx);
      if (this.project) {
        this.syncChannelBuses(this.ctx, this.project);
        this.applyMixerSettings(this.project);
        this.preloadProjectAssets(this.ctx, this.project);
      }
      this.onAudioStateChange?.(this.ctx.state);
      this.pushStats(true);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().then(() => {
        if (this.ctx) {
          this.onAudioStateChange?.(this.ctx.state);
          this.pushStats(true);
        }
      });
    }
    return this.ctx;
  }

  public playTestChord(): void {
    const ctx = this.unlockSync();
    const now = ctx.currentTime + 0.01;
    const freqs = [261.63, 329.63, 392.0, 523.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.045);
      g.gain.setValueAtTime(0.001, now + idx * 0.045);
      g.gain.linearRampToValueAtTime(0.18, now + idx * 0.045 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.045 + 0.5);
      osc.connect(g);
      g.connect(this.masterLimiter || ctx.destination);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.55);
    });
  }

  private pushStats(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastStatsPush < 250) return;
    this.lastStatsPush = now;
    const cpuPct = Math.min(99, Math.round((this.smoothedPumpMs / 18) * 100 + this.activeVoiceCount * 0.8));
    playheadStore.setStats({
      activeVoices: this.activeVoiceCount,
      cpuLoadPct: cpuPct,
      sampleRate: this.ctx?.sampleRate || 48000,
      state: this.ctx ? this.ctx.state : 'uninitialized',
    });
  }

  private preloadProjectAssets(ctx: AudioContext, project: Project): void {
    for (const ch of project.channels) {
      if (ch.type === 'soundfont' && ch.soundfont) {
        const strip = this.strips.get(ch.mixerTrackId) || this.strips.get(0);
        if (strip) {
          void this.soundfont.ensureLoaded(ctx, ch.soundfont.soundfontFile, strip.input, ch.mixerTrackId);
        }
      } else if (ch.type === 'sampler' && ch.sampler?.sampleFile) {
        void loadSampleBuffer(ctx, ch.sampler.sampleFile);
      }
    }
    for (const ac of project.audioClips || []) {
      if (ac.sampleFile) void loadSampleBuffer(ctx, ac.sampleFile);
    }
  }

  public async auditionSampleFile(sampleFile: string, gainVal = 0.8): Promise<void> {
    const ctx = this.unlockSync();
    const buf = await loadSampleBuffer(ctx, sampleFile);
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = gainVal;
    src.connect(g);
    g.connect(this.masterLimiter || ctx.destination);
    src.start(ctx.currentTime + 0.005);
  }

  private buildMixerGraph(ctx: AudioContext): void {
    this.masterLimiter = ctx.createDynamicsCompressor();
    this.masterLimiter.threshold.value = -1.5;
    this.masterLimiter.knee.value = 3;
    this.masterLimiter.ratio.value = 14;
    this.masterLimiter.attack.value = 0.002;
    this.masterLimiter.release.value = 0.08;
    this.masterLimiter.connect(ctx.destination);

    const masterStrip = this.createStrip(ctx, this.masterLimiter);
    this.strips.set(0, masterStrip);

    for (let i = 1; i <= 16; i++) {
      const strip = this.createStrip(ctx, masterStrip.input);
      this.strips.set(i, strip);
    }
  }

  private createStrip(ctx: AudioContext, destination: AudioNode): MixerStripNodes {
    const input = ctx.createGain();

    const eqLow = ctx.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = 120;

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.frequency.value = 1000;
    eqMid.Q.value = 1.0;

    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.value = 6500;

    const djFilter = ctx.createBiquadFilter();
    djFilter.type = 'lowpass';
    djFilter.frequency.value = 20000;
    djFilter.Q.value = 0.7;

    const drive = ctx.createWaveShaper();
    drive.curve = getSoftClipCurve(0.2);
    const driveDry = ctx.createGain();
    driveDry.gain.value = 1;
    const driveWet = ctx.createGain();
    driveWet.gain.value = 0;

    const postDrive = ctx.createGain();

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = 0;
    comp.ratio.value = 1;

    const fxSum = ctx.createGain();
    const sidechainGain = ctx.createGain();
    sidechainGain.gain.value = 1;

    const panner = ctx.createStereoPanner();
    const volume = ctx.createGain();
    volume.gain.value = 0.85;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;

    input.connect(eqLow);
    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    eqHigh.connect(djFilter);

    djFilter.connect(driveDry);
    djFilter.connect(drive);
    drive.connect(driveWet);
    driveDry.connect(postDrive);
    driveWet.connect(postDrive);

    postDrive.connect(comp);
    comp.connect(fxSum);

    fxSum.connect(sidechainGain);
    sidechainGain.connect(panner);
    panner.connect(volume);
    volume.connect(analyser);
    analyser.connect(destination);

    return {
      input,
      eqLow,
      eqMid,
      eqHigh,
      djFilter,
      drive,
      driveDry,
      driveWet,
      comp,
      fxSum,
      delay: null,
      delayFeedback: null,
      delayWet: null,
      reverb: null,
      reverbWet: null,
      reverbDecayCached: 1.8,
      chorusDelay: null,
      chorusLfo: null,
      chorusWet: null,
      sidechainGain,
      panner,
      volume,
      analyser,
      meterData: new Float32Array(new ArrayBuffer(analyser.fftSize * 4)),
    };
  }

  /**
   * Maintain persistent per-channel Gain + Panner buses (zero node allocation per note, zero graph leaks!).
   */
  private syncChannelBuses(ctx: AudioContext, project: Project): void {
    const now = ctx.currentTime;
    const validIds = new Set(project.channels.map((c) => c.id));

    for (const [id, bus] of this.channelBuses.entries()) {
      if (!validIds.has(id)) {
        try {
          bus.gain.disconnect();
          bus.pan.disconnect();
        } catch {
          // ignore
        }
        this.channelBuses.delete(id);
      }
    }

    for (const ch of project.channels) {
      let bus = this.channelBuses.get(ch.id);
      const targetStrip = this.strips.get(ch.mixerTrackId) || this.strips.get(0);
      if (!targetStrip) continue;

      if (!bus) {
        const gain = ctx.createGain();
        const pan = ctx.createStereoPanner();
        gain.gain.value = ch.volume;
        pan.pan.value = ch.pan;
        gain.connect(pan);
        pan.connect(targetStrip.input);
        bus = { gain, pan, mixerTrackId: ch.mixerTrackId };
        this.channelBuses.set(ch.id, bus);
      } else {
        bus.gain.gain.setTargetAtTime(ch.volume, now, 0.015);
        bus.pan.pan.setTargetAtTime(ch.pan, now, 0.015);
        if (bus.mixerTrackId !== ch.mixerTrackId) {
          try {
            bus.pan.disconnect();
          } catch {
            // ignore
          }
          bus.pan.connect(targetStrip.input);
          bus.mixerTrackId = ch.mixerTrackId;
        }
      }
    }
  }

  private ensureDelaySend(ctx: AudioContext, strip: MixerStripNodes): void {
    if (strip.delay) return;
    const delay = ctx.createDelay(2.5);
    delay.delayTime.value = 0.375;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.35;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0;
    strip.comp.connect(delay);
    delay.connect(delayFeedback);
    delayFeedback.connect(delay);
    delay.connect(delayWet);
    delayWet.connect(strip.fxSum);
    strip.delay = delay;
    strip.delayFeedback = delayFeedback;
    strip.delayWet = delayWet;
  }

  private ensureReverbSend(ctx: AudioContext, strip: MixerStripNodes, decay: number): void {
    if (strip.reverb) return;
    const reverb = ctx.createConvolver();
    reverb.buffer = createImpulseResponse(ctx, decay);
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = 0;
    strip.comp.connect(reverb);
    reverb.connect(reverbWet);
    reverbWet.connect(strip.fxSum);
    strip.reverb = reverb;
    strip.reverbWet = reverbWet;
    strip.reverbDecayCached = decay;
  }

  private ensureChorusSend(ctx: AudioContext, strip: MixerStripNodes): void {
    if (strip.chorusDelay) return;
    const chorusDelay = ctx.createDelay(0.1);
    chorusDelay.delayTime.value = 0.018;
    const chorusLfo = ctx.createOscillator();
    chorusLfo.type = 'sine';
    chorusLfo.frequency.value = 1.3;
    const chorusLfoGain = ctx.createGain();
    chorusLfoGain.gain.value = 0.004;
    chorusLfo.connect(chorusLfoGain);
    chorusLfoGain.connect(chorusDelay.delayTime);
    chorusLfo.start();
    const chorusWet = ctx.createGain();
    chorusWet.gain.value = 0;
    strip.comp.connect(chorusDelay);
    chorusDelay.connect(chorusWet);
    chorusWet.connect(strip.fxSum);
    strip.chorusDelay = chorusDelay;
    strip.chorusLfo = chorusLfo;
    strip.chorusWet = chorusWet;
  }

  public syncProject(project: Project): void {
    this.project = project;
    if (this.ctx) {
      this.syncChannelBuses(this.ctx, project);
      this.applyMixerSettings(project);
      this.preloadProjectAssets(this.ctx, project);
    }
  }

  public syncTransport(transport: TransportState): void {
    const wasPlaying = this.transport.isPlaying;
    const prevMode = this.transport.mode;
    this.transport = { ...transport };
    if (!wasPlaying && transport.isPlaying) {
      this.startPlayback(transport.currentBeat);
    } else if (wasPlaying && !transport.isPlaying) {
      this.stopPlayback(false);
    } else if (wasPlaying && prevMode !== transport.mode) {
      this.startPlayback(0);
    }
  }

  private applyMixerSettings(project: Project): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const secPerBeat = 60 / project.bpm;
    const anySolo = project.mixer.some((m) => m.id !== 0 && m.solo);

    for (const track of project.mixer) {
      const strip = this.strips.get(track.id);
      if (!strip) continue;
      const fx = track.effects;

      const isMuted = track.mute || (track.id !== 0 && anySolo && !track.solo);
      strip.volume.gain.setTargetAtTime(isMuted ? 0 : track.volume, now, 0.015);
      strip.panner.pan.setTargetAtTime(track.pan, now, 0.015);

      strip.eqLow.gain.setTargetAtTime(fx.eqEnabled ? fx.eqLowGain : 0, now, 0.02);
      strip.eqMid.gain.setTargetAtTime(fx.eqEnabled ? fx.eqMidGain : 0, now, 0.02);
      strip.eqHigh.gain.setTargetAtTime(fx.eqEnabled ? fx.eqHighGain : 0, now, 0.02);

      strip.djFilter.type = fx.filterType || 'lowpass';
      const targetCutoff = fx.filterEnabled
        ? Math.max(40, Math.min(18000, fx.filterCutoff ?? 16000))
        : fx.filterType === 'highpass'
        ? 20
        : 20000;
      strip.djFilter.frequency.setTargetAtTime(targetCutoff, now, 0.02);
      strip.djFilter.Q.setTargetAtTime(fx.filterEnabled ? fx.filterResonance ?? 1.0 : 0.7, now, 0.02);

      if (fx.driveEnabled && fx.driveAmount > 0.01) {
        strip.drive.curve = getSoftClipCurve(fx.driveAmount);
        strip.driveDry.gain.setTargetAtTime(1 - fx.driveAmount * 0.5, now, 0.02);
        strip.driveWet.gain.setTargetAtTime(fx.driveAmount * 0.85, now, 0.02);
      } else {
        strip.driveDry.gain.setTargetAtTime(1, now, 0.02);
        strip.driveWet.gain.setTargetAtTime(0, now, 0.02);
      }

      strip.comp.threshold.setTargetAtTime(fx.compEnabled ? fx.compThreshold : 0, now, 0.02);
      strip.comp.ratio.setTargetAtTime(fx.compEnabled ? fx.compRatio : 1, now, 0.02);

      if (fx.delayEnabled) this.ensureDelaySend(this.ctx, strip);
      if (strip.delay && strip.delayFeedback && strip.delayWet) {
        strip.delay.delayTime.setTargetAtTime(Math.max(0.05, Math.min(2.2, fx.delayBeats * secPerBeat)), now, 0.04);
        strip.delayFeedback.gain.setTargetAtTime(fx.delayEnabled ? Math.min(0.85, fx.delayFeedback) : 0, now, 0.02);
        strip.delayWet.gain.setTargetAtTime(fx.delayEnabled ? fx.delayMix : 0, now, 0.02);
      }

      if (fx.reverbEnabled) this.ensureReverbSend(this.ctx, strip, fx.reverbDecay || 1.8);
      if (strip.reverb && strip.reverbWet) {
        if (fx.reverbEnabled && Math.abs(fx.reverbDecay - strip.reverbDecayCached) > 0.35) {
          strip.reverb.buffer = createImpulseResponse(this.ctx, fx.reverbDecay);
          strip.reverbDecayCached = fx.reverbDecay;
        }
        strip.reverbWet.gain.setTargetAtTime(fx.reverbEnabled ? fx.reverbMix : 0, now, 0.02);
      }

      if (fx.chorusEnabled) this.ensureChorusSend(this.ctx, strip);
      if (strip.chorusWet) {
        strip.chorusWet.gain.setTargetAtTime(fx.chorusEnabled ? fx.chorusMix : 0, now, 0.02);
      }

      if (!fx.sidechainEnabled) {
        strip.sidechainGain.gain.setTargetAtTime(1, now, 0.02);
      }
    }
  }

  public triggerPreviewNote(channel: Channel, midi: number, velocity = 0.85, durationSec = 0.45): void {
    const ctx = this.unlockSync();
    if (this.project) this.syncChannelBuses(ctx, this.project);
    this.fireChannelNote(ctx, channel, midi, ctx.currentTime + 0.008, durationSec, velocity, 0);
  }

  private trackVoiceLifetime(durationSec: number): boolean {
    if (this.activeVoiceCount >= this.MAX_VOICES) return false;
    this.activeVoiceCount++;
    const ms = Math.max(80, Math.min(6000, Math.round(durationSec * 1000)));
    window.setTimeout(() => {
      this.activeVoiceCount = Math.max(0, this.activeVoiceCount - 1);
    }, ms);
    return true;
  }

  private fireChannelNote(
    ctx: AudioContext,
    channel: Channel,
    midi: number,
    startTime: number,
    durationSec: number,
    velocity: number,
    notePan: number,
    slideTo?: PitchSlideSpec
  ): void {
    const strip = this.strips.get(channel.mixerTrackId) || this.strips.get(0);
    if (!strip) return;

    const bus = this.channelBuses.get(channel.id);
    const dest = bus ? bus.gain : strip.input;

    if (channel.type === 'soundfont' && channel.soundfont) {
      this.soundfont.triggerNote(
        ctx,
        strip.input,
        channel.mixerTrackId,
        dest,
        channel.id,
        channel.soundfont,
        midi,
        startTime,
        durationSec,
        velocity,
        channel.volume,
        channel.pan
      );
      return;
    }

    if (!this.trackVoiceLifetime(durationSec + 0.4)) return;

    if (channel.type === 'drums' && channel.drums) {
      playDrumHit(ctx, dest, channel.drums, midi, startTime, velocity);
    } else if (channel.type === 'fm' && channel.fm) {
      playFmNote(ctx, dest, channel.fm, midi, startTime, durationSec, velocity, notePan);
    } else if (channel.type === 'synth' && channel.synth) {
      playSynthNote(ctx, dest, channel.synth, midi, startTime, durationSec, velocity, notePan, slideTo);
    } else if (channel.type === 'sampler' && channel.sampler) {
      playSamplerNote(ctx, dest, channel.sampler, midi, startTime, durationSec, velocity, notePan, slideTo);
    }
  }

  private getLoopBounds(): { start: number; end: number } {
    const p = this.project;
    if (!p) return { start: 0, end: 16 };
    if (this.transport.loopEnabled && this.transport.loopEndBeat > this.transport.loopStartBeat) {
      return { start: this.transport.loopStartBeat, end: this.transport.loopEndBeat };
    }
    if (this.transport.mode === 'pattern') {
      const pat = p.patterns.find((x) => x.id === p.activePatternId) || p.patterns[0];
      return { start: 0, end: Math.max(4, pat?.lengthBeats || 16) };
    }
    const maxClipEnd = p.playlistClips.reduce((m, c) => Math.max(m, c.startBeat + c.durationBeats), 0);
    const maxAudioEnd = (p.audioClips || []).reduce((m, c) => Math.max(m, c.startBeat + c.durationBeats), 0);
    const maxAutoEnd = (p.automationClips || []).reduce((m, c) => Math.max(m, c.startBeat + c.durationBeats), 0);
    return { start: 0, end: Math.max(16, Math.ceil(Math.max(maxClipEnd, maxAudioEnd, maxAutoEnd) / 4) * 4) };
  }

  private pumpScheduler = (): void => {
    if (!this.ctx || !this.project || !this.transport.isPlaying) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
      return;
    }

    const t0 = performance.now();
    const p = this.project;
    const secPerBeat = 60 / p.bpm;
    const boundsNow = this.getLoopBounds();
    const STEP_BEATS = 0.0625;
    const LOOKAHEAD_SEC = 0.14;

    if (this.nextStepTime < this.ctx.currentTime - 0.18) {
      this.nextStepTime = this.ctx.currentTime + 0.03;
      this.playheadStartBeat = this.nextStepBeat;
      this.playheadStartTime = this.nextStepTime;
    }

    while (this.nextStepTime < this.ctx.currentTime + LOOKAHEAD_SEC) {
      const winStart = this.nextStepBeat;
      const winEnd = winStart + STEP_BEATS;
      this.scheduleWindow(this.ctx, p, winStart, winEnd, this.nextStepTime, secPerBeat);

      this.nextStepBeat += STEP_BEATS;
      this.nextStepTime += STEP_BEATS * secPerBeat;

      if (this.nextStepBeat >= boundsNow.end - 0.0001) {
        this.nextStepBeat = boundsNow.start;
        this.playheadStartBeat = boundsNow.start;
        this.playheadStartTime = this.nextStepTime;
      }
    }

    const dt = performance.now() - t0;
    this.smoothedPumpMs = this.smoothedPumpMs * 0.8 + dt * 0.2;
    this.pushStats(false);
  };

  public startPlayback(fromBeat?: number): void {
    const ctx = this.unlockSync();
    this.stopPlayback(false);

    const bounds = this.getLoopBounds();
    const startBeat = fromBeat !== undefined ? fromBeat : this.transport.currentBeat;
    const clampedStart = startBeat >= bounds.end ? bounds.start : Math.max(0, startBeat);

    this.transport.isPlaying = true;
    this.nextStepBeat = clampedStart;
    this.nextStepTime = ctx.currentTime + 0.05;
    this.playheadStartBeat = clampedStart;
    this.playheadStartTime = this.nextStepTime;

    if (!this.ticker) {
      this.ticker = createWorkerTicker(this.pumpScheduler);
    }
    this.pumpScheduler();
    this.ticker.start();

    const updatePlayhead = () => {
      if (!this.transport.isPlaying || !this.ctx || !this.project) return;
      if (this.ctx.state === 'running') {
        const secPerBeat = 60 / this.project.bpm;
        const elapsedBeats = Math.max(0, (this.ctx.currentTime - this.playheadStartTime) / secPerBeat);
        const boundsNow = this.getLoopBounds();
        const span = Math.max(1, boundsNow.end - boundsNow.start);
        const current = boundsNow.start + ((this.playheadStartBeat - boundsNow.start + elapsedBeats) % span);
        this.transport.currentBeat = current;
        playheadStore.setBeat(current);
      }
      this.rafId = requestAnimationFrame(updatePlayhead);
    };
    this.rafId = requestAnimationFrame(updatePlayhead);
  }

  public stopPlayback(resetBeat = true): void {
    this.transport.isPlaying = false;
    this.ticker?.stop();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.soundfont.stopAll();
    for (const src of this.activeAudioClipSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeAudioClipSources.clear();
    if (this.ctx && this.project) {
      this.applyMixerSettings(this.project);
    }
    if (resetBeat) {
      const target = this.transport.loopEnabled ? this.transport.loopStartBeat : 0;
      this.transport.currentBeat = target;
      playheadStore.setBeat(target);
    }
    this.pushStats(true);
  }

  public seekTo(beat: number): void {
    const clamped = Math.max(0, beat);
    this.transport.currentBeat = clamped;
    playheadStore.setBeat(clamped);
    if (this.transport.isPlaying) {
      this.startPlayback(clamped);
    }
  }

  private findOverlappingSlide(note: Note, allNotes: Note[], noteAbsStartTime: number, secPerBeat: number): PitchSlideSpec | undefined {
    const noteEnd = note.beat + note.duration;
    const slideNote = allNotes.find(
      (s) => s.slide && s.id !== note.id && s.beat >= note.beat - 0.001 && s.beat < noteEnd - 0.001
    );
    if (!slideNote) return undefined;
    return {
      targetMidi: slideNote.midi,
      slideStartTime: noteAbsStartTime + (slideNote.beat - note.beat) * secPerBeat,
      slideEndTime: noteAbsStartTime + (slideNote.beat - note.beat + slideNote.duration) * secPerBeat,
    };
  }

  private scheduleAutomationAndSidechain(project: Project, winStart: number, winStartTime: number): void {
    for (const track of project.mixer) {
      if (!track.effects.sidechainEnabled) continue;
      const strip = this.strips.get(track.id);
      if (!strip) continue;
      const rate = Math.max(0.25, track.effects.sidechainRateBeats || 1);
      const phase = (winStart % rate) / rate;
      const depth = Math.max(0, Math.min(0.95, track.effects.sidechainDepth ?? 0.65));
      const curve = 1 - depth * Math.pow(1 - phase, 2.2);
      strip.sidechainGain.gain.setTargetAtTime(curve, winStartTime, 0.012);
    }

    if (this.transport.mode !== 'song' || !project.automationClips?.length || !this.ctx) return;
    for (const clip of project.automationClips) {
      const track = project.playlistTracks[clip.trackIndex];
      if (track?.mute) continue;
      const val = evaluateAutomationClip(clip, winStart);
      if (val === null) continue;
      const norm = Math.max(0, Math.min(1, val));

      const trackId = Number(clip.targetId);
      const strip = Number.isFinite(trackId) ? this.strips.get(trackId) : undefined;
      if (!strip) continue;

      if (clip.targetType === 'mixer_volume') {
        strip.volume.gain.setTargetAtTime(norm * 1.2, winStartTime, 0.02);
      } else if (clip.targetType === 'mixer_pan') {
        strip.panner.pan.setTargetAtTime(norm * 2 - 1, winStartTime, 0.02);
      } else if (clip.targetType === 'mixer_reverb') {
        this.ensureReverbSend(this.ctx, strip, 2.0);
        strip.reverbWet?.gain.setTargetAtTime(norm, winStartTime, 0.02);
      } else if (clip.targetType === 'mixer_delay') {
        this.ensureDelaySend(this.ctx, strip);
        strip.delayWet?.gain.setTargetAtTime(norm, winStartTime, 0.02);
      } else if (clip.targetType === 'mixer_filter') {
        const freq = 80 * Math.pow(225, norm);
        strip.djFilter.frequency.setTargetAtTime(freq, winStartTime, 0.02);
      }
    }
  }

  private scheduleWindow(
    ctx: AudioContext,
    project: Project,
    winStart: number,
    winEnd: number,
    winStartTime: number,
    secPerBeat: number
  ): void {
    this.scheduleAutomationAndSidechain(project, winStart, winStartTime);

    if (this.transport.metronome) {
      const nearestBeat = Math.ceil(winStart - 0.0001);
      if (nearestBeat >= winStart && nearestBeat < winEnd) {
        const clickTime = winStartTime + (nearestBeat - winStart) * secPerBeat;
        this.triggerMetronome(ctx, clickTime, nearestBeat % (project.timeSignature[0] || 4) === 0);
      }
    }

    const anyChSolo = project.channels.some((c) => c.solo);
    const isAudible = (ch: Channel) => !ch.mute && (!anyChSolo || ch.solo);

    const scheduleNote = (
      ch: Channel,
      n: Note,
      allNotes: Note[],
      beatOffsetInWindow: number,
      durationBeats: number,
      absBeat: number
    ) => {
      if (n.slide) return;
      const stepIdx = Math.round(absBeat * 4);
      const isOff16th = Math.abs(absBeat * 4 - stepIdx) < 0.08 && stepIdx % 2 === 1;
      const swingDelay = isOff16th ? project.swing * 0.25 * secPerBeat : 0;
      const t = winStartTime + beatOffsetInWindow * secPerBeat + swingDelay;
      const durSec = Math.max(0.03, durationBeats * secPerBeat);
      const slideTo = this.findOverlappingSlide(n, allNotes, t, secPerBeat);
      this.fireChannelNote(ctx, ch, n.midi, t, durSec, n.velocity, n.pan ?? 0, slideTo);
    };

    if (this.transport.mode === 'pattern') {
      const pat = project.patterns.find((p) => p.id === project.activePatternId) || project.patterns[0];
      if (!pat) return;
      for (const ch of project.channels) {
        if (!isAudible(ch)) continue;
        const notes = pat.channelNotes[ch.id];
        if (!notes) continue;
        for (const n of notes) {
          if (n.beat >= winStart - 0.0001 && n.beat < winEnd - 0.0001) {
            scheduleNote(ch, n, notes, n.beat - winStart, n.duration, n.beat);
          }
        }
      }
      return;
    }

    const anyTrackSolo = project.playlistTracks.some((t) => t.solo);

    // Schedule Playlist Audio Clips (risers, impacts, recorded vocals/stems)
    for (const ac of project.audioClips || []) {
      const track = project.playlistTracks[ac.trackIndex];
      if (track?.mute || (anyTrackSolo && !track?.solo)) continue;
      if (ac.startBeat >= winStart - 0.0001 && ac.startBeat < winEnd - 0.0001) {
        this.fireAudioClip(ctx, ac, winStartTime + (ac.startBeat - winStart) * secPerBeat, ac.durationBeats * secPerBeat);
      }
    }

    for (const clip of project.playlistClips) {
      const track = project.playlistTracks[clip.trackIndex];
      if (track?.mute || (anyTrackSolo && !track?.solo)) continue;
      const clipEnd = clip.startBeat + clip.durationBeats;
      if (winEnd <= clip.startBeat || winStart >= clipEnd) continue;

      const pat = project.patterns.find((p) => p.id === clip.patternId);
      if (!pat) continue;
      const patLen = Math.max(1, pat.lengthBeats);

      for (const ch of project.channels) {
        if (!isAudible(ch)) continue;
        const notes = pat.channelNotes[ch.id];
        if (!notes) continue;
        for (const n of notes) {
          const firstLoop = Math.max(0, Math.floor((winStart - clip.startBeat) / patLen));
          const lastLoop = Math.floor((winEnd - clip.startBeat) / patLen);
          for (let l = firstLoop; l <= lastLoop; l++) {
            const absBeat = clip.startBeat + l * patLen + n.beat;
            if (absBeat >= clipEnd - 0.0001) continue;
            if (absBeat >= winStart - 0.0001 && absBeat < winEnd - 0.0001) {
              const dur = Math.min(n.duration, clipEnd - absBeat);
              scheduleNote(ch, n, notes, absBeat - winStart, dur, absBeat);
            }
          }
        }
      }
    }
  }

  private triggerMetronome(ctx: AudioContext, time: number, accent: boolean): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = accent ? 1320 : 880;
    g.gain.setValueAtTime(accent ? 0.25 : 0.14, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.035);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.04);
  }

  public getMeterLevel(mixerTrackId: number): number {
    const strip = this.strips.get(mixerTrackId);
    if (!strip) return 0;
    strip.analyser.getFloatTimeDomainData(strip.meterData);
    let peak = 0;
    for (let i = 0; i < strip.meterData.length; i++) {
      const v = Math.abs(strip.meterData[i]);
      if (v > peak) peak = v;
    }
    return Math.min(1, peak * 1.4);
  }

  private fireAudioClip(ctx: AudioContext, clip: AudioClip, startTime: number, maxDurSec: number): void {
    const buf = getCachedSampleBuffer(clip.sampleFile);
    if (!buf) {
      void loadSampleBuffer(ctx, clip.sampleFile);
      return;
    }
    const strip = this.strips.get(clip.mixerTrackId) || this.strips.get(0);
    if (!strip) return;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (clip.pitchSemitones) {
      src.playbackRate.setValueAtTime(Math.pow(2, clip.pitchSemitones / 12), startTime);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.01, Math.min(1.5, clip.gain ?? 0.85)), startTime);
    src.connect(g);
    g.connect(strip.input);

    const offset = Math.max(0, clip.offsetSec || 0);
    const playDur = Math.max(0.05, Math.min(maxDurSec, buf.duration - offset));
    src.start(startTime, offset, playDur);
    this.activeAudioClipSources.add(src);
    src.onended = () => {
      this.activeAudioClipSources.delete(src);
      try {
        src.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
  }

  /**
   * Real-time HQ Master Mix Bounce to 16-bit Stereo WAV.
   * Captures the exact live master output including SoundFont2/3 instruments,
   * Reverb, Delay, EQ, Sidechain, Automation Clips, and Playlist Audio Clips!
   */
  public async bounceLiveMixToWav(mode: 'pattern' | 'song'): Promise<Blob> {
    const ctx = this.unlockSync();
    if (!this.project || !this.masterLimiter) throw new Error('Audio engine not initialized');

    const prevMode = this.transport.mode;
    this.transport.mode = mode;
    const bounds = this.getLoopBounds();
    const totalBeats = Math.max(4, bounds.end - bounds.start);
    const secPerBeat = 60 / this.project.bpm;
    const totalMs = Math.min(180_000, Math.round((totalBeats * secPerBeat + 1.4) * 1000));

    const leftChunks: Float32Array[] = [];
    const rightChunks: Float32Array[] = [];
    const tap = ctx.createScriptProcessor(4096, 2, 2);
    const silent = ctx.createGain();
    silent.gain.value = 0;

    tap.onaudioprocess = (ev) => {
      leftChunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
      const rCh = ev.inputBuffer.numberOfChannels > 1 ? ev.inputBuffer.getChannelData(1) : ev.inputBuffer.getChannelData(0);
      rightChunks.push(new Float32Array(rCh));
    };

    this.masterLimiter.connect(tap);
    tap.connect(silent);
    silent.connect(ctx.destination);

    this.startPlayback(bounds.start);

    await new Promise<void>((resolve) => setTimeout(resolve, totalMs));

    this.stopPlayback(true);
    this.transport.mode = prevMode;
    try {
      this.masterLimiter.disconnect(tap);
      tap.disconnect();
      silent.disconnect();
    } catch {
      // ignore
    }

    return encodeStereoPcmToWav(leftChunks, rightChunks, ctx.sampleRate);
  }

  public getTrackFrequencyData(mixerTrackId: number): Uint8Array {
    const strip = this.strips.get(mixerTrackId);
    let buf = this.trackFreqBuffers.get(mixerTrackId);
    if (!buf) {
      buf = new Uint8Array(new ArrayBuffer(128));
      this.trackFreqBuffers.set(mixerTrackId, buf);
    }
    if (strip) strip.analyser.getByteFrequencyData(buf);
    return buf;
  }

  public getMasterSpectrum(): Uint8Array {
    const master = this.strips.get(0);
    if (!master) return this.masterFreqData;
    master.analyser.getByteFrequencyData(this.masterFreqData);
    return this.masterFreqData;
  }

  public getMasterWaveform(): Uint8Array {
    const master = this.strips.get(0);
    if (!master) return this.masterWaveData;
    master.analyser.getByteTimeDomainData(this.masterWaveData);
    return this.masterWaveData;
  }
}

export const audioEngine = new AudioEngine();
