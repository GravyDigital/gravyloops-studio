import type { SoundFontParams } from '../../shared/types.js';
import { FM_PRESETS, SYNTH_PRESETS } from '../../shared/presets.js';
import { playFmNote } from './FluxFM.js';
import { playSynthNote } from './FluxSynth.js';

interface SynthPoolEntry {
  synth: any;
  soundfontFile: string;
  mixerTrackId: number;
  ready: boolean;
  channelMap: Map<string, number>;
  nextMidiCh: number;
}

/**
 * Multi-SoundFont2/3 Engine powered by SpessaSynth (AudioWorklet).
 * - Loads MULTIPLE CC0 / GM SoundFonts simultaneously (e.g. MuseScore_General.sf3 + FreePats CC0 Piano + Guitar + Bass!)
 * - Routes EACH SoundFont directly into its assigned Mixer Insert Strip so SF2 instruments
 *   get full live EQ, DJ Filter, Sidechain, Reverb, Delay, Compression, Stereo Width, and VU meters!
 * - Caches downloaded ArrayBuffers in memory so opening the same SF2 on multiple mixer tracks is instant.
 */
export class SoundFontEngine {
  private workletLoadedCtx: AudioContext | null = null;
  private workletLoadPromise: Promise<void> | null = null;
  private spessaModule: any = null;
  private fileBuffers = new Map<string, Promise<ArrayBuffer>>();
  private pool = new Map<string, SynthPoolEntry>();
  private loadingPoolKeys = new Map<string, Promise<SynthPoolEntry | null>>();
  private availableFiles: string[] = [];

  public setAvailableFiles(files: string[]): void {
    this.availableFiles = files;
  }

  public pickBestSoundFont(preferred?: string): string | null {
    if (preferred && preferred !== 'auto') {
      const exact = this.availableFiles.find((f) => f.toLowerCase() === preferred.toLowerCase());
      if (exact) return exact;
    }
    // Prefer studio-grade GM banks in order of realism
    return (
      this.availableFiles.find((f) => /musescore_general/i.test(f)) ||
      this.availableFiles.find((f) => /generaluser/i.test(f)) ||
      this.availableFiles.find((f) => /timgm/i.test(f)) ||
      this.availableFiles[0] ||
      null
    );
  }

  public getStatus(): { ready: boolean; loadedFiles: string[]; availableCount: number } {
    const loadedFiles = Array.from(
      new Set(Array.from(this.pool.values()).filter((e) => e.ready).map((e) => e.soundfontFile))
    );
    return {
      ready: loadedFiles.length > 0,
      loadedFiles,
      availableCount: this.availableFiles.length,
    };
  }

  private async ensureWorklet(ctx: AudioContext): Promise<void> {
    if (this.workletLoadedCtx === ctx && this.spessaModule) return;
    if (this.workletLoadPromise) return this.workletLoadPromise;

    this.workletLoadPromise = (async () => {
      this.spessaModule = await import('spessasynth_lib');
      await ctx.audioWorklet.addModule('/spessasynth_processor.min.js');
      this.workletLoadedCtx = ctx;
    })();

    try {
      await this.workletLoadPromise;
    } finally {
      this.workletLoadPromise = null;
    }
  }

  private getFileBuffer(filename: string): Promise<ArrayBuffer> {
    const cached = this.fileBuffers.get(filename);
    if (cached) return cached;
    const p = fetch(`/soundfonts/${encodeURIComponent(filename)}`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status} fetching ${filename}`);
      return r.arrayBuffer();
    });
    this.fileBuffers.set(filename, p);
    p.catch(() => this.fileBuffers.delete(filename));
    return p;
  }

  public async ensureLoaded(
    ctx: AudioContext,
    preferredFile?: string,
    destination?: AudioNode,
    mixerTrackId = 0
  ): Promise<boolean> {
    const targetFile = this.pickBestSoundFont(preferredFile);
    if (!targetFile) return false;
    const entry = await this.getOrCreateEntry(ctx, targetFile, destination || ctx.destination, mixerTrackId);
    return Boolean(entry?.ready);
  }

  private async getOrCreateEntry(
    ctx: AudioContext,
    soundfontFile: string,
    destination: AudioNode,
    mixerTrackId: number
  ): Promise<SynthPoolEntry | null> {
    const key = `${soundfontFile}::${mixerTrackId}`;
    const existing = this.pool.get(key);
    if (existing?.ready) return existing;

    const inflight = this.loadingPoolKeys.get(key);
    if (inflight) return inflight;

    const promise = (async (): Promise<SynthPoolEntry | null> => {
      try {
        await this.ensureWorklet(ctx);
        const WorkletSynthCtor = this.spessaModule.WorkletSynthesizer || this.spessaModule.Synthetizer;
        if (!WorkletSynthCtor) throw new Error('WorkletSynthesizer export not found');

        const rawBuf = await this.getFileBuffer(soundfontFile);
        // Clone buffer because posting to AudioWorklet transfers ownership!
        const clonedBuf = rawBuf.slice(0);

        const synth = new WorkletSynthCtor(ctx);
        if (synth.soundBankManager?.addSoundBank) {
          await synth.soundBankManager.addSoundBank(clonedBuf, 'main');
        } else if (typeof synth.addSoundBank === 'function') {
          await synth.addSoundBank(clonedBuf);
        }
        if (typeof synth.isReady?.then === 'function') {
          await synth.isReady;
        } else if (typeof synth.isReady === 'function') {
          await synth.isReady();
        }
        synth.connect(destination);

        const entry: SynthPoolEntry = {
          synth,
          soundfontFile,
          mixerTrackId,
          ready: true,
          channelMap: new Map(),
          nextMidiCh: 0,
        };
        this.pool.set(key, entry);
        console.log(`[GravyLoops SF2] Mounted "${soundfontFile}" -> Mixer Track ${mixerTrackId}`);
        return entry;
      } catch (err) {
        console.warn(`[GravyLoops SF2] Failed to mount ${soundfontFile}:`, err);
        return null;
      } finally {
        this.loadingPoolKeys.delete(key);
      }
    })();

    this.loadingPoolKeys.set(key, promise);
    return promise;
  }

  private getMidiChannel(entry: SynthPoolEntry, channelId: string, bank: number): number {
    if (bank === 128) return 9;
    let ch = entry.channelMap.get(channelId);
    if (ch === undefined) {
      ch = entry.nextMidiCh;
      entry.nextMidiCh = (entry.nextMidiCh + 1) % 16;
      if (entry.nextMidiCh === 9) entry.nextMidiCh = 10;
      entry.channelMap.set(channelId, ch);
    }
    return ch;
  }

  public triggerNote(
    ctx: AudioContext,
    mixerStripInput: AudioNode,
    mixerTrackId: number,
    fallbackDest: AudioNode,
    channelId: string,
    params: SoundFontParams,
    midi: number,
    startTime: number,
    durationSec: number,
    velocity: number,
    channelGain: number,
    channelPan: number
  ): void {
    const targetFile = this.pickBestSoundFont(params.soundfontFile);
    if (targetFile) {
      const key = `${targetFile}::${mixerTrackId}`;
      const entry = this.pool.get(key);

      if (!entry) {
        // Trigger background mount directly into the Mixer strip input!
        void this.getOrCreateEntry(ctx, targetFile, mixerStripInput, mixerTrackId);
      } else if (entry.ready) {
        const midiCh = this.getMidiChannel(entry, channelId, params.bank || 0);
        const delayMs = Math.max(0, (startTime - ctx.currentTime) * 1000);
        const durMs = Math.max(35, durationSec * 1000);
        const midiVel = Math.max(1, Math.min(127, Math.round(velocity * 127)));
        const volCC = Math.max(0, Math.min(127, Math.round(channelGain * 112)));
        const panCC = Math.max(0, Math.min(127, Math.round((channelPan + 1) * 63.5)));

        const fire = () => {
          try {
            if (typeof entry.synth.controllerChange === 'function') {
              entry.synth.controllerChange(midiCh, 0, params.bank || 0);
              entry.synth.controllerChange(midiCh, 7, volCC);
              entry.synth.controllerChange(midiCh, 10, panCC);
            }
            if (typeof entry.synth.programChange === 'function') {
              entry.synth.programChange(midiCh, params.program || 0);
            }
            entry.synth.noteOn(midiCh, midi, midiVel);
            window.setTimeout(() => {
              try {
                entry.synth?.noteOff(midiCh, midi);
              } catch {
                // ignore
              }
            }, durMs);
          } catch {
            // ignore
          }
        };

        if (delayMs <= 4) fire();
        else window.setTimeout(fire, delayMs);
        return;
      }
    }

    // Smart synth/FM fallback while SF2 mounts or before download
    const prog = params.program || 0;
    if (prog <= 15) {
      const preset = prog >= 8 && prog <= 15 ? FM_PRESETS['Wooden Marimba'] : FM_PRESETS['DX7 Electric Piano'];
      playFmNote(ctx, fallbackDest, preset, midi, startTime, durationSec, velocity, channelPan);
    } else if (prog >= 32 && prog <= 39) {
      playSynthNote(ctx, fallbackDest, SYNTH_PRESETS['Moog Funk Bass'], midi, startTime, durationSec, velocity, channelPan);
    } else if (prog >= 40 && prog <= 55) {
      playSynthNote(ctx, fallbackDest, SYNTH_PRESETS['Strings Ensemble'], midi, startTime, durationSec, velocity, channelPan);
    } else if (prog >= 56 && prog <= 63) {
      playSynthNote(ctx, fallbackDest, SYNTH_PRESETS['Analog Brass'], midi, startTime, durationSec, velocity, channelPan);
    } else if (prog >= 24 && prog <= 31) {
      playSynthNote(ctx, fallbackDest, SYNTH_PRESETS['Acoustic Harp Pluck'], midi, startTime, durationSec, velocity, channelPan);
    } else {
      playSynthNote(ctx, fallbackDest, SYNTH_PRESETS['Warm Analog Keys'], midi, startTime, durationSec, velocity, channelPan);
    }
  }

  /**
   * Send expressive MIDI CC (Sustain CC64, Expression CC11, ModWheel CC1) or Pitch Bend (-1..+1)
   * directly to the mounted SoundFont synthesizer for realistic acoustic performances!
   */
  public sendExpressionCC(
    channelId: string,
    params: SoundFontParams,
    mixerTrackId: number,
    cc: 'sustain' | 'expression' | 'modWheel' | 'pitchBend',
    value: number,
    delayMs = 0
  ): void {
    const targetFile = this.pickBestSoundFont(params.soundfontFile);
    if (!targetFile) return;
    const entry = this.pool.get(`${targetFile}::${mixerTrackId}`);
    if (!entry?.ready) return;
    const midiCh = this.getMidiChannel(entry, channelId, params.bank || 0);

    const exec = () => {
      try {
        if (cc === 'pitchBend') {
          const bend14 = Math.max(0, Math.min(16383, Math.round((value + 1) * 8191.5)));
          const msb = (bend14 >> 7) & 0x7f;
          const lsb = bend14 & 0x7f;
          if (typeof entry.synth.pitchWheel === 'function') {
            entry.synth.pitchWheel(midiCh, msb, lsb);
          }
          return;
        }
        const ccNum = cc === 'sustain' ? 64 : cc === 'expression' ? 11 : 1;
        const ccVal = cc === 'sustain' ? (value >= 0.5 ? 127 : 0) : Math.max(0, Math.min(127, Math.round(value * 127)));
        entry.synth.controllerChange?.(midiCh, ccNum, ccVal);
      } catch {
        // ignore
      }
    };

    if (delayMs <= 4) exec();
    else window.setTimeout(exec, delayMs);
  }

  public stopAll(): void {
    for (const entry of this.pool.values()) {
      try {
        // Release sustain pedal on all 16 MIDI channels before stopping
        for (let ch = 0; ch < 16; ch++) {
          entry.synth?.controllerChange?.(ch, 64, 0);
          entry.synth?.controllerChange?.(ch, 11, 127);
          entry.synth?.controllerChange?.(ch, 1, 0);
        }
        entry.synth?.stopAll?.(true);
      } catch {
        // ignore
      }
    }
  }
}
