export function encodeStereoPcmToWav(
  leftChunks: Float32Array[],
  rightChunks: Float32Array[],
  sampleRate: number
): Blob {
  const totalFrames = leftChunks.reduce((sum, c) => sum + c.length, 0);
  const dataSize = totalFrames * 2 * 2;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let c = 0; c < leftChunks.length; c++) {
    const lArr = leftChunks[c];
    const rArr = rightChunks[c] || lArr;
    for (let i = 0; i < lArr.length; i++) {
      const l = Math.max(-1, Math.min(1, lArr[i]));
      const r = Math.max(-1, Math.min(1, rArr[i]));
      view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
      view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
      offset += 4;
    }
  }

  return new Blob([ab], { type: 'audio/wav' });
}

/**
 * Microphone / Line-In WAV Recorder.
 * Captures real audio input from the user's mic, encodes to crisp 16-bit WAV,
 * and uploads to /api/samples/upload so it drops straight onto the Playlist!
 */
export class MicWavRecorder {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private leftChunks: Float32Array[] = [];
  private rightChunks: Float32Array[] = [];
  private recording = false;
  private startTimeMs = 0;

  public isRecording(): boolean {
    return this.recording;
  }

  public async start(): Promise<void> {
    if (this.recording) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.ctx = new AudioContext();
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.processor = this.ctx.createScriptProcessor(4096, 2, 2);
    this.leftChunks = [];
    this.rightChunks = [];
    this.startTimeMs = performance.now();
    this.recording = true;

    this.processor.onaudioprocess = (ev) => {
      if (!this.recording) return;
      const inL = ev.inputBuffer.getChannelData(0);
      const inR = ev.inputBuffer.numberOfChannels > 1 ? ev.inputBuffer.getChannelData(1) : inL;
      this.leftChunks.push(new Float32Array(inL));
      this.rightChunks.push(new Float32Array(inR));
    };

    this.source.connect(this.processor);
    // Keep processor alive with silent gain sink
    const silent = this.ctx.createGain();
    silent.gain.value = 0;
    this.processor.connect(silent);
    silent.connect(this.ctx.destination);
  }

  public async stopAndUpload(prefix = 'mic_recording'): Promise<{ filename: string; durationSec: number } | null> {
    if (!this.recording) return null;
    this.recording = false;
    const durationSec = Math.max(0.25, (performance.now() - this.startTimeMs) / 1000);
    const sr = this.ctx?.sampleRate || 44100;

    try {
      this.processor?.disconnect();
      this.source?.disconnect();
      this.stream?.getTracks().forEach((t) => t.stop());
      await this.ctx?.close();
    } catch {
      // ignore
    }

    if (this.leftChunks.length === 0) return null;
    const wavBlob = encodeStereoPcmToWav(this.leftChunks, this.rightChunks, sr);
    const filename = `${prefix}_${Date.now().toString(36)}.wav`;

    const res = await fetch('/api/samples/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Filename': filename,
      },
      body: await wavBlob.arrayBuffer(),
    });
    if (!res.ok) throw new Error(`Failed to upload recorded WAV (HTTP ${res.status})`);
    return { filename, durationSec };
  }
}

export const micRecorder = new MicWavRecorder();
