export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
}

type NoteOnHandler = (midi: number, velocity: number) => void;
type NoteOffHandler = (midi: number) => void;
type DevicesHandler = (devices: MidiDeviceInfo[]) => void;

/**
 * Hardware Web MIDI API Controller Manager.
 * Auto-detects plugged-in USB MIDI keyboards and drum pads and routes live notes
 * to GravyLoops Studio for both playing and real-time recording!
 */
class MidiInputManager {
  private access: MIDIAccess | null = null;
  private noteOnHandlers = new Set<NoteOnHandler>();
  private noteOffHandlers = new Set<NoteOffHandler>();
  private deviceHandlers = new Set<DevicesHandler>();
  private devices: MidiDeviceInfo[] = [];
  private supported = typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';

  public isSupported(): boolean {
    return this.supported;
  }

  public getDevices(): MidiDeviceInfo[] {
    return this.devices;
  }

  public onNoteOn(fn: NoteOnHandler): () => void {
    this.noteOnHandlers.add(fn);
    return () => this.noteOnHandlers.delete(fn);
  }

  public onNoteOff(fn: NoteOffHandler): () => void {
    this.noteOffHandlers.add(fn);
    return () => this.noteOffHandlers.delete(fn);
  }

  public onDevicesChange(fn: DevicesHandler): () => void {
    this.deviceHandlers.add(fn);
    fn(this.devices);
    return () => this.deviceHandlers.delete(fn);
  }

  public async init(): Promise<MidiDeviceInfo[]> {
    if (!this.supported) return [];
    if (this.access) return this.devices;
    try {
      this.access = await navigator.requestMIDIAccess();
      this.bindInputs();
      this.access.onstatechange = () => this.bindInputs();
      return this.devices;
    } catch {
      return [];
    }
  }

  private bindInputs(): void {
    if (!this.access) return;
    const list: MidiDeviceInfo[] = [];
    for (const input of this.access.inputs.values()) {
      list.push({
        id: input.id,
        name: input.name || 'MIDI Controller',
        manufacturer: input.manufacturer || '',
      });
      input.onmidimessage = (ev: MIDIMessageEvent) => {
        const data = ev.data;
        if (!data || data.length < 3) return;
        const status = data[0] & 0xf0;
        const midi = data[1];
        const velByte = data[2];
        if (status === 0x90 && velByte > 0) {
          const vel = Math.max(0.08, Math.min(1, velByte / 127));
          for (const fn of this.noteOnHandlers) fn(midi, vel);
        } else if (status === 0x80 || (status === 0x90 && velByte === 0)) {
          for (const fn of this.noteOffHandlers) fn(midi);
        }
      };
    }
    this.devices = list;
    for (const fn of this.deviceHandlers) fn(list);
  }
}

export const midiInput = new MidiInputManager();
