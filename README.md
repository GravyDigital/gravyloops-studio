# GravyLoops Studio v4.0 — AI-Controllable FL Studio Desktop & Web DAW

A modern, zero-lag **FL Studio-inspired Digital Audio Workstation** available as a **zero-install Portable Windows Desktop App (Electron with frameless Antigravity-style shell)** and local web app — built with **TypeScript, React, Web Audio API, 68 RTX 5080 Neural DDSP Acoustic Instruments (Zero Sound Packs Required!), Serum-Style Wavetable Synth, GravyAmp Tube/Cab Rig, Chromatic WAV Sampler + Beat Slicer, Real-Time Audio Recording, Web MIDI, Fruity Parametric EQ 2, Automation Clips, and 30 native MCP tools** so AI agents like **Claude** can compose full, studio-grade songs in *any* genre and live-edit them in real time.

> **100% Self-Contained — Zero Sound Packs & No Git LFS Required!**: All **68 acoustic, orchestral, rock, jazz, choir, mallet & world instruments** are neural-trained on an **NVIDIA RTX 5080** from studio recordings (`MuseScore_General`, FreePats CC0 solo instruments & `GeneralUser-GS`) and Int8-quantized directly into the app (**662 KB total** vs **~480 MB** of raw SoundFonts — ~720× smaller!). All **28 procedural WAV samples** (Amen/Funk breakbeats, Taiko/Timpani, Guitar power chords, Vocal chops, Risers & Booms) auto-generate locally on first launch!

## Key Features (v4.0 — 68 Neural Instruments, Any Genre, Full AI Control)

- **Modern Hardware Studio UI & Frameless Desktop Shell**:
  - Tactile matte-gunmetal studio chassis, recessed glowing workstation LCD (`POS / BPM / KEY`), machined 3D rotary knobs, custom 3D Mixer console faders with segmented LED VU meters + peak-hold + **Live Master LUFS / True Peak readout**, authentic FL-style step buttons, collapsible **AI Studio Dock**, and responsive scaling for split-screen and high-DPI windows.
  - **Portable Desktop App (`Electron`)**: Antigravity-style frameless dark window with integrated native controls (`— □ ×`), embedded server + MCP endpoint, auto-granted Mic/MIDI permissions, and zero installer or terminal windows.
- **7 Studio Instrument Engines (100% Zero Sound Packs Required!)**:
  - **GravyModeler v4.0 (GPU-Trained Neural DDSP + Physical Modeling)**: **68 real PyTorch CUDA Neural DDSP acoustic models** (`2→64→64→38` SiLU MLPs, 36 harmonics, 7,410 pitch×time studio frames) trained on an NVIDIA RTX 5080 across **Pianos & Keys** (Yamaha Grand, Bright Concert Piano, CP-80, Fender Rhodes, Harpsichord, Clavinet, Celesta, Dulcimer), **Organs** (Hammond Drawbar, Jazz B3, Rotary Rock, Cathedral Pipe, Accordion), **Guitars & Plucked** (Spanish Nylon, Steel Acoustic, Hollowbody Jazz, Clean Strat, Palm-Muted Funk, Overdriven Rock, High-Gain Metal, Harmonics, Concert Harp, Banjo, Indian Sitar, Shamisen/Koto), **Basses** (Upright Jazz, Finger P-Bass, Pick Bass, Fretless, Slap Bass, Analog Synth Bass), **Orchestral Strings** (Solo Violin, Viola, Cello, Pizzicato, Symphonic Ensemble, Synth Strings), **Choir & Vocals** (Cathedral Choir Aahs, Ethereal Oohs, Solo Vocalist), **Brass** (Trumpet, Trombone, Tuba, Muted Trumpet, French Horn, Symphonic Brass), **Woodwinds** (Soprano/Alto/Tenor/Baritone Sax, Oboe, English Horn, Bassoon, Clarinet, Piccolo, Flute, Recorder, Pan Flute/Ocarina, Harmonica, Bagpipe/Shenai), and **Mallets & World** (Glockenspiel, Vibraphone, Marimba, Xylophone, Tubular Bells, Kalimba, Steel Pan Drums, Timpani) — with native `<0.05ms` Web Audio inference and **real-time Neural Instrument Morphing**!
  - **GravyWave (Serum/Vital-Style Wavetable Synth)**: 8 morphable harmonic wavetable banks (`digital`, `growl`, `vocalFormant`, `acid`, `glass`, `reese`, `organHarmonic`, `cyberBrass`), LFO wavetable morphing, FM crunch, 7-voice stereo unison, resonant filter, FL slides, and **13 modern EDM/Dubstep/Hyperpop/Neuro presets**.
  - **GravySynth (3xOsc / SuperSaw / 808)**: 7-voice stereo unison SuperSaw, dual oscillators + sub + noise, resonant filter + Filter/Amp ADSR, LFO, analog drive, FL Pitch Slide Notes, and **28 presets**.
  - **GravyFM (Sytrus-Style FM)**: 4-op FM engine with **14 presets**.
  - **GravyDrums (FPC 12-Kit Drum Machine + Hi-Hat Choke)**: **12 kits** (`trap`, `tr808`, `tr909`, `house`, `boomBap`, `acoustic`, `lofi`, `dnb`, `rockMetal`, `jazzBrush`, `afrobeat`, `cinematicTaiko`), 13 MPC pads with individual tuning/gain/pan/decay and authentic open/closed hi-hat choking.
  - **GravySampler + FL Slicex Beat Slicer**: Chromatic playback of any `.wav`/`.mp3`/`.ogg` sample OR 1-click **16-slice Beat Slicer** across MIDI keys — auto-generates **28 procedural WAV samples** locally on startup!
  - **Optional Custom SoundFont2/3 Engine (`spessasynth_lib`)**: Automatically routes all 128 GM programs to the 68 built-in `GravyModeler` neural models with zero setup, while still allowing users to drop in custom `.sf2`/`.sf3` banks anytime.
- **Full FL Studio Workflow & Pro Mastering Rack**:
  - **Pro Piano Roll**: Marquee multi-select, multi-note drag/resize, Slide Notes, Chord Stamp, Strum/Legato/Quantize/Humanize, plus interactive **Velocity, Pan, Sustain Pedal (CC64), Expression (CC11), Mod Wheel (CC1), and Pitch Bend** lanes.
  - **Playlist**: Pattern clips + real-waveform **Tempo-Synced WAV AudioClips** + Live Mic Recording + Time Markers + draggable Automation Clips (including **Mid-Song BPM Tempo Ramps**!).
  - **17-Channel Mixer & Pro Creative FX Rack**: **Parametric EQ 2 (Live 60fps FFT)**, **`GravyAmp` Tube Preamp & 4×12 Cabinet Simulator** (`clean_twin`, `crunch_brit`, `metal_4x12`, `bass_svt`), **3-Band OTT Multiband Compressor**, **4-Stage Stereo Phaser**, **Bitcrusher**, **Mono-Bass (<120 Hz) Crossover**, Sidechain Pumping, DJ Filter, Tempo Delay, Warm Damped Convolution Reverb, Chorus, and **Multi-Track Stem WAV Export**.
- **Native Claude / AI Control (30 MCP Tools + Genre Blueprints + `analyze_mix`)**:
  - Includes **`get_genre_blueprint`** (14 studio genre blueprints), **`set_expression_cc`**, **`slice_audio_sample`**, and **`analyze_mix`** so AI agents can nail *any* genre on the first try.

## Quick Start (Plug & Play — No Git LFS Needed!)

### Option 1: Launch as Native Desktop App (Electron)

```bash
npm install
npm run desktop
```

### Option 2: Build Portable Windows `.exe` (No Installer Needed)

```bash
npm install
npm run desktop:package
```

Outputs a single self-contained, zero-install portable executable (`release/GravyLoops-Studio-4.0.0-Portable.exe`) powered by all **68 RTX 5080 Neural DDSP acoustic instruments** + auto-generated procedural WAV samples + starter songs (`Citadel of Shadows — Neural Fantasy Trap` & `Aethelgard Fantasy OST`) — **0 MB of external sound packs required**!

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
