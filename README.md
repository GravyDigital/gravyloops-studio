# GravyLoops Studio — AI-Controllable FL Studio DAW

A local, browser-based FL Studio-inspired Digital Audio Workstation built with **TypeScript, React, Web Audio API, SpessaSynth Multi-SoundFont2/3 (`.sf2`/`.sf3`), Chromatic WAV Sampler, Real-Time Audio Recording, Web MIDI, Fruity Parametric EQ 2, Automation Clips, and native MCP (Model Context Protocol)** so AI agents like **Claude** can compose full, studio-grade songs and live-edit them in real time while you watch and listen.

## Key Features

- **All Core FL Studio Instruments + Studio CC0 Sound Library**:
  - **GravySynth (3xOsc / SuperSaw / 808)**: 7-voice stereo unison SuperSaw, dual oscillators + sub + noise, resonant filter + Filter/Amp ADSR, LFO, analog drive, **FL-style Pitch Slide Notes**, and **28 genre presets**.
  - **GravyFM (Sytrus-Style FM)**: 4-op FM engine with **14 presets** (DX7 E-Piano, Warm Rhodes, Clavinet, Vibraphone, Marimba, Kalimba, Steel Pan, FM Slap Bass, Crystal Bells, and more).
  - **GravyDrums (FPC Drum Machine)**: **8 kits** (`trap`, `tr808`, `tr909`, `acoustic`, `lofi`, `dnb`, `drill`, `afrobeat`), 13 GM percussion pads, and per-pad tuning/gain/pan/decay.
  - **GravySampler (DirectWave WAV Player)**: Load any CC0 `.wav`/`.mp3`/`.ogg` sample and play it chromatically with root note, trim, loop, reverse, filter, ADSR, and slide notes.
  - **Multi-SoundFont2/3 Engine (`spessasynth_lib`)**: Load multiple CC0 & General MIDI banks simultaneously (MuseScore General HQ, GeneralUser GS, TimGM6mb, plus FreePats CC0 Grand Piano, Concert Harp, Tenor Saxophone, Clarinet, Drawbar Organ, Kalimba, Steel String Guitar, and GM Percussion) — routed directly through the live **Mixer FX Rack**.
  - **18 Built-in CC0 WAV Samples**: Automatically generated on first startup into `samples/` (risers, sub drops, cinematic booms, reverse crashes, punchy kicks, snares, claps, hats, vinyl crackle, rain ambience, vocal chop, chime sparkle, tape stop, laser zap, bass growl).
- **Full FL Studio Editor (Zero-Lag Optimized)**:
  - **Web Worker Audio Clock + Persistent Mixer Buses**: 18ms lookahead scheduler with zero per-note node leaks and 60fps direct-DOM playheads & VU meters.
  - **Channel Rack & Step Sequencer** with inline mini piano-roll previews, solo/mute, and live mixer routing.
  - **Pro Piano Roll**: Marquee rubber-band multi-select, multi-note drag/resize, `Ctrl+C`/`Ctrl+V`/`Ctrl+A`/`Ctrl+B`, FL Studio **Slide Notes**, **Chord Stamp tool**, Strum / Legato / Quantize / Humanize, scale highlighting, ghost notes, zoom, and switchable Velocity/Pan lanes.
  - **Playlist, Audio Clips & Automation Clips**: Multi-track pattern arrangement, draggable real-waveform **WAV Audio Clips**, **Microphone / Line-In Live Recording**, Song Section Time Markers, and interactive draggable **Automation Clips** (Filter Sweeps, Volume Fades, Reverb Swells, Auto-Pan, Delay Throws).
  - **Hardware Web MIDI + Live Recording (`REC`)**: Plug in any USB/Bluetooth MIDI keyboard or use your computer keyboard to record notes live into the active pattern.
  - **17-Channel Mixer & Fruity Parametric EQ 2**: Live 60fps FFT spectrum analyzer with 3 draggable EQ band nodes, Stereo Separation, Rhythmic Sidechain Pumping, DJ Filter Sweep, Compressor, Saturation Drive, Tempo-Synced Stereo Delay, Convolution Reverb, and Chorus.
  - **Exact Live-Mix WAV Bounce & Standard MIDI (`.mid`) Export**: Captures SoundFonts, synths, drums, audio clips, and the entire mixer FX chain directly off the master bus.
- **Native Claude / AI Control (27 MCP Tools + Self-Listening Mix Diagnostics + Live WebSocket Sync)**:
  - Pre-configured [.mcp.json](.mcp.json) + [CLAUDE.md](CLAUDE.md) for **Claude Code**, copy-paste config for **Claude Desktop** ([claude_desktop_config.example.json](claude_desktop_config.example.json)), and Streamable HTTP MCP at `http://127.0.0.1:4321/mcp`.
  - Includes **`analyze_mix`** so AI agents can inspect estimated LUFS, peak headroom, clipping risk, 4-band spectral balance, bass/mid masking, and out-of-scale notes, then automatically fix the mix.

## Quick Start

### 1. Install & Launch (Development)

```bash
npm install
npm run download-soundfont   # Downloads General MIDI SoundFont (or click "CC0 Sounds" in the app for all 11 banks)
npm run dev
```

Open **http://localhost:5173** in your browser.

### 2. One-Click Windows Launcher (Production Build)

```powershell
npm.cmd run build
```

Then double-click **`Launch GravyLoops Studio.bat`** — it starts the local server on **http://localhost:4321** and opens GravyLoops Studio in your browser automatically.

### 3. Connect Claude / AI Agents

- **Claude Code**: Open this folder in Claude Code — `.mcp.json` and `CLAUDE.md` auto-register all **27 GravyLoops MCP tools**.
- **Claude Desktop / Other MCP Clients**: Use `claude_desktop_config.example.json` or connect to Streamable HTTP MCP at `http://127.0.0.1:4321/mcp`.
- **Example prompt**: *"Create a 128 BPM euphoric progressive house anthem in F minor with a 4-bar riser intro, super-saw drop with sidechain pumping, piano chords, automation filter sweep, and run `analyze_mix` to master it cleanly."*

## Verification

```bash
npm run build
npm run verify
```
