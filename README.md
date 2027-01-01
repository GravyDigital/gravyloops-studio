# GravyLoops Studio — AI-Controllable FL Studio Desktop & Web DAW

A modern, zero-lag **FL Studio-inspired Digital Audio Workstation** available as a **standalone Windows Desktop App (Electron with frameless Antigravity-style shell)** and local web app — built with **TypeScript, React, Web Audio API, SpessaSynth Multi-SoundFont2/3 (`.sf2`/`.sf3`), Chromatic WAV Sampler, Real-Time Audio Recording, Web MIDI, Fruity Parametric EQ 2, Automation Clips, and 27 native MCP tools** so AI agents like **Claude** can compose full, studio-grade songs and live-edit them in real time.

> **100% Plug-and-Play CC0 Sound Library Included in Repo (Git LFS)**: All **11 CC0 & Studio SoundFonts** (including Yamaha Grand Piano, Concert Harp, Tenor Sax, Clarinet, Drawbar Organ, Kalimba, Steel Guitar, GM Percussion, MuseScore General HQ, GeneralUser GS, and TimGM6mb) plus **28 CC0 WAV Samples** (including Amen/Funk breakbeats, Taiko/Timpani, Guitar power chords, Vocal chops, Risers & Booms) and the **Aethelgard Fantasy Game Soundtrack** demo are bundled directly in this repository!

## Key Features (v3.0 — Any Genre, Full AI Control)

- **Modern Hardware Studio UI & Frameless Desktop Shell**:
  - Tactile matte-gunmetal studio chassis, recessed glowing workstation LCD (`POS / BPM / KEY`), machined 3D rotary knobs, custom 3D Mixer console faders with segmented LED VU meters + peak-hold + **Live Master LUFS / True Peak readout**, authentic FL-style step buttons, collapsible **AI Studio Dock**, and responsive scaling for split-screen and high-DPI windows.
  - **Standalone Desktop App (`Electron`)**: Antigravity-style frameless dark window with integrated native controls (`— □ ×`), embedded server + MCP endpoint, auto-granted Mic/MIDI permissions, and zero terminal windows.
- **7 Studio Instrument Engines (Zero-SoundPack Neural DDSP + Complete CC0 Library)**:
  - **GravyModeler (GPU-Trained Neural DDSP + Physical Modeling — Zero Sound Packs!)**: **26 real PyTorch CUDA Neural DDSP acoustic models** trained on an NVIDIA RTX 5080 from CC0/Studio SoundFonts (Yamaha Grand Piano, Concert Harp, Steel & Nylon Guitars, Tenor Sax, Clarinet, Flute, Solo Violin, Cello, Orchestral Strings, French Horn, Trumpet, Choir, Drawbar Organ, Rhodes, Harpsichord, Electric & Upright Bass, Rock/Clean Guitars, Kalimba, Vibraphone, Marimba, Accordion, Koto/Sitar, Timpani) — Int8-quantized to just **`165 KB` total** (~1,570× smaller than raw `.sf2` packs!) with native `<0.04ms` Web Audio inference, acoustic body formants, hammer/pluck/bow/breath transients, and **real-time Neural Instrument Morphing**!
  - **GravyWave (Serum/Vital-Style Wavetable Synth)**: 8 morphable harmonic wavetable banks (`digital`, `growl`, `vocalFormant`, `acid`, `glass`, `reese`, `organHarmonic`, `cyberBrass`), LFO wavetable morphing, FM crunch, 7-voice stereo unison, resonant filter, FL slides, and **13 modern EDM/Dubstep/Hyperpop/Neuro presets**.
  - **GravySynth (3xOsc / SuperSaw / 808)**: 7-voice stereo unison SuperSaw, dual oscillators + sub + noise, resonant filter + Filter/Amp ADSR, LFO, analog drive, FL Pitch Slide Notes, and **28 presets**.
  - **GravyFM (Sytrus-Style FM)**: 4-op FM engine with **14 presets**.
  - **GravyDrums (FPC 12-Kit Drum Machine + Hi-Hat Choke)**: **12 kits** (`trap`, `tr808`, `tr909`, `house`, `boomBap`, `acoustic`, `lofi`, `dnb`, `rockMetal`, `jazzBrush`, `afrobeat`, `cinematicTaiko`), 13 MPC pads with individual tuning/gain/pan/decay and authentic open/closed hi-hat choking.
  - **GravySampler + FL Slicex Beat Slicer**: Chromatic playback of any `.wav`/`.mp3`/`.ogg` sample OR 1-click **16-slice Beat Slicer** across MIDI keys!
  - **Multi-SoundFont2/3 Engine (`spessasynth_lib`)**: All **11 bundled CC0 & 128-GM SoundFonts** routed directly through the live Mixer FX Rack with full **MIDI CC64 Sustain, CC11 Expression, CC1 ModWheel & Pitch Bend** support.
  - **28 Built-in CC0 WAV Samples**: Amen & Funk breakbeat loops (tempo-syncable!), Taiko, Timpani, Cymbal Swell, Guitar Power Chords & Palm Mutes, Vocal Ah/Ooh chops, Risers, Sub Drops, Cinematic Booms, Kicks/Snares/Claps/Hats, Vinyl Crackle, Rain Ambience, Tape Stop, Laser Zap, and Reese/Bass Growls.
- **Full FL Studio Workflow & Pro Mastering Rack**:
  - **Pro Piano Roll**: Marquee multi-select, multi-note drag/resize, Slide Notes, Chord Stamp, Strum/Legato/Quantize/Humanize, plus interactive **Velocity, Pan, Sustain Pedal (CC64), Expression (CC11), Mod Wheel (CC1), and Pitch Bend** lanes.
  - **Playlist**: Pattern clips + real-waveform **Tempo-Synced WAV AudioClips** + Live Mic Recording + Time Markers + draggable Automation Clips (including **Mid-Song BPM Tempo Ramps**!).
  - **17-Channel Mixer & Pro Creative FX Rack**: **Parametric EQ 2 (Live 60fps FFT)**, **`GravyAmp` Tube Preamp & 4×12 Cabinet Simulator** (`clean_twin`, `crunch_brit`, `metal_4x12`, `bass_svt`), **3-Band OTT Multiband Compressor**, **4-Stage Stereo Phaser**, **Bitcrusher**, **Mono-Bass (<120 Hz) Crossover**, Sidechain Pumping, DJ Filter, Tempo Delay, Warm Damped Convolution Reverb, Chorus, and **Multi-Track Stem WAV Export**.
- **Native Claude / AI Control (30 MCP Tools + Genre Blueprints + `analyze_mix`)**:
  - Includes **`get_genre_blueprint`** (14 studio genre blueprints), **`set_expression_cc`**, **`slice_audio_sample`**, and **`analyze_mix`** so AI agents can nail *any* genre on the first try.

## Quick Start (Plug & Play)

> Make sure [Git LFS](https://git-lfs.com/) is installed (`git lfs install`) when cloning so all 11 SoundFonts and 18 WAV samples pull automatically.

### Option 1: Launch as Native Desktop App (Electron)

```bash
npm install
npm run desktop
```

### Option 2: Build Windows Desktop Installer (`.exe`)

```bash
npm install
npm run desktop:package:lite   # Compact Zero-SoundPack build (~165 KB Neural DDSP models, no 260 MB SF2 packs!)
npm run desktop:package        # Full Studio build (includes all 11 SoundFonts + 28 WAVs + Neural DDSP)
```

Outputs a compact zero-pack Windows installer (`release-lite/GravyLoops-Studio-3.1.0-Lite-ZeroPack-Setup.exe`) or full studio installer (`release/GravyLoops-Studio-3.1.0-Windows-Setup.exe`) plus instant-launch `.exe` builds.

### Retraining Neural DDSP Models on Your Own NVIDIA GPU

```bash
npm run train:ddsp-extract
python scripts/train_ddsp_gpu.py ddsp_dataset.json src/shared/learnedInstruments.ts
```

### Option 3: Browser Dev Mode

```bash
npm install
npm run dev
```

Open **http://localhost:5173** in your browser (or run `Launch GravyLoops Studio.bat` after `npm run build`).

## Verification

```bash
npm run build
npm run verify
```
