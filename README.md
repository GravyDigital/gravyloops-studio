# GravyLoops Studio — AI-Controllable FL Studio Desktop & Web DAW

A modern, zero-lag **FL Studio-inspired Digital Audio Workstation** available as a **standalone Windows Desktop App (Electron with frameless Antigravity-style shell)** and local web app — built with **TypeScript, React, Web Audio API, SpessaSynth Multi-SoundFont2/3 (`.sf2`/`.sf3`), Chromatic WAV Sampler, Real-Time Audio Recording, Web MIDI, Fruity Parametric EQ 2, Automation Clips, and 27 native MCP tools** so AI agents like **Claude** can compose full, studio-grade songs and live-edit them in real time.

> **100% Plug-and-Play CC0 Sound Library Included in Repo (Git LFS)**: All **11 CC0 & Studio SoundFonts** (including Yamaha Grand Piano, Concert Harp, Tenor Sax, Clarinet, Drawbar Organ, Kalimba, Steel Guitar, GM Percussion, MuseScore General HQ, GeneralUser GS, and TimGM6mb) plus **18 CC0 WAV Samples** and the **Aethelgard Fantasy Game Soundtrack** demo are bundled directly in this repository!

## Key Features

- **Modern Hardware Studio UI & Frameless Desktop Shell**:
  - Tactile matte-gunmetal studio chassis, recessed glowing workstation LCD (`POS / BPM / KEY`), machined 3D rotary knobs, custom 3D Mixer console faders with segmented LED VU meters + peak-hold, authentic FL-style step buttons, collapsible **AI Studio Dock**, and fully responsive scaling for split-screen and high-DPI windows.
  - **Standalone Desktop App (`Electron`)**: Antigravity-style frameless dark window with integrated native controls (`— □ ×`), embedded server + MCP endpoint, auto-granted Mic/MIDI permissions, and zero terminal windows.
- **Complete Studio Instrument & CC0 Sound Suite**:
  - **GravySynth (3xOsc / SuperSaw / 808)**: 7-voice stereo unison SuperSaw, dual oscillators + sub + noise, resonant filter + Filter/Amp ADSR, LFO, analog drive, FL Pitch Slide Notes, and **28 presets**.
  - **GravyFM (Sytrus-Style FM)**: 4-op FM engine with **14 presets**.
  - **GravyDrums (FPC Drum Machine)**: **8 kits** (`trap`, `tr808`, `tr909`, `house`, `boomBap`, `acoustic`, `lofi`, `dnb`), 13 MPC pads with individual tuning/gain/pan/decay.
  - **GravySampler (DirectWave WAV Player)**: Chromatic playback of any `.wav`/`.mp3`/`.ogg` sample with trim, loop, reverse, filter & ADSR.
  - **Multi-SoundFont2/3 Engine (`spessasynth_lib`)**: All **11 bundled CC0 & 128-GM SoundFonts** routed directly through the live Mixer FX Rack.
  - **18 Built-in CC0 WAV Samples**: Risers, sub drops, cinematic booms, reverse crashes, punchy kicks/snares/claps/hats, vinyl crackle, rain ambience, vocal chop, chime sparkle, tape stop, laser zap, and bass growl.
- **Full FL Studio Workflow**:
  - **Channel Rack & Step Sequencer**, **Pro Piano Roll** (marquee multi-select, multi-note drag/resize, `Ctrl+C`/`V`/`A`/`B`, Slide Notes, Chord Stamp, Strum/Legato/Quantize/Humanize), **Playlist** (Pattern clips + real-waveform WAV AudioClips + Mic Recording + Time Markers + draggable Automation Clips), **17-Channel Mixer & Fruity Parametric EQ 2 (Live 60fps FFT)**, **Web MIDI live recording**, and **Exact Live-Mix WAV Bounce + MIDI Export**.
- **Native Claude / AI Control (27 MCP Tools + `analyze_mix`)**:
  - Pre-configured [.mcp.json](.mcp.json) + [CLAUDE.md](CLAUDE.md) for **Claude Code**, [claude_desktop_config.example.json](claude_desktop_config.example.json) for **Claude Desktop**, and Streamable HTTP MCP at `http://127.0.0.1:4321/mcp`.
  - Includes **`Aethelgard_Fantasy_OST.gravy.json`** — a 36-bar orchestral Fantasy Game Soundtrack composed via GravyLoops's AI API using CC0 Concert Harp, Yamaha Grand Piano, Orchestral Strings, French Horns, Woodland Clarinet, Choir, Contrabass, War Drums, Cinematic WAV clips, and Automation swells.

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
npm run desktop:package
```

Outputs a Windows installer (`release/GravyLoops-Studio-2.1.0-Windows-Setup.exe`) plus an instant-launch desktop build (`release/win-unpacked/GravyLoops Studio.exe`) with every CC0 SoundFont, WAV sample, and demo project bundled inside.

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
