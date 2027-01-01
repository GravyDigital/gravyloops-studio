type BeatListener = (beat: number) => void;
type StatsListener = (stats: AudioStats) => void;

export interface AudioStats {
  activeVoices: number;
  cpuLoadPct: number;
  sampleRate: number;
  state: AudioContextState | 'uninitialized';
}

/**
 * Zero-re-render pub/sub store for 60fps playhead position and live audio stats.
 * Components subscribe to beat updates and mutate tiny DOM refs (transform/textContent)
 * directly instead of triggering 60fps React reconciliation across the entire DAW!
 */
class PlayheadStore {
  private beat = 0;
  private beatListeners = new Set<BeatListener>();
  private stats: AudioStats = {
    activeVoices: 0,
    cpuLoadPct: 0,
    sampleRate: 48000,
    state: 'uninitialized',
  };
  private statsListeners = new Set<StatsListener>();

  public getBeat(): number {
    return this.beat;
  }

  public setBeat(next: number): void {
    this.beat = next;
    for (const fn of this.beatListeners) fn(next);
  }

  public subscribeBeat(fn: BeatListener): () => void {
    this.beatListeners.add(fn);
    fn(this.beat);
    return () => this.beatListeners.delete(fn);
  }

  public getStats(): AudioStats {
    return this.stats;
  }

  public setStats(next: AudioStats): void {
    this.stats = next;
    for (const fn of this.statsListeners) fn(next);
  }

  public subscribeStats(fn: StatsListener): () => void {
    this.statsListeners.add(fn);
    fn(this.stats);
    return () => this.statsListeners.delete(fn);
  }
}

export const playheadStore = new PlayheadStore();
