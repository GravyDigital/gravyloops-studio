# GravyLoops Studio — AI Composition Guide for Claude

You are connected to **GravyLoops Studio**, a live FL Studio-style DAW with an MCP server (`gravyloops`). Every tool call you make updates the user's open browser editor in real time and highlights the changed tracks, notes, automation curves, and mixer strips!

## Sound Palette & Best Practices

1. **Multi-SoundFont2/3 Engine (CC0 + Studio 128 GM)** — Routed through Mixer FX!
   - Call `list_instruments_and_presets` to inspect installed SoundFonts.
   - Use `type: "soundfont"` for ultra-realistic acoustic & orchestral instruments:
     - **Grand / Upright Piano**: `gmProgram: 0` (or `soundfontFile: "UprightPianoKW-small-20190703.sf2"` for strictly CC0 Kawai upright!)
     - **Nylon / Classical Guitar**: `gmProgram: 24` (or `soundfontFile: "SpanishClassicalGuitar-20190618.sf2"` CC0!)
     - **Clean Electric Bass**: `gmProgram: 33` (or `soundfontFile: "CleanElectricBass-20200604.sf2"` CC0!)
     - **Orchestral Strings, Violin, Cello, Brass, Sax, Flute, Choir, Harp**: `gmProgram: 40–79` using `MuseScore_General.sf3` or `GeneralUser-GS.sf2` (`soundfontFile: "auto"` automatically picks the highest-quality installed GM bank!).
   - If a SoundFont isn't installed yet, call `ensure_soundfont` (`"musescore-general"`, `"generaluser-gs"`, `"freepats-upright-piano"`, `"freepats-spanish-guitar"`, `"freepats-electric-bass"`).
2. **Built-in Pro Synths, FM, Drums & Chromatic Sampler**:
   - **GravySynth** (`type: "synth"`): 20 presets (`SpinZ Trap 808`, `Deep 808 Sub`, `SuperSaw Anthem`, `Hyperpop Detuned Lead`, `Juno Chorus Pad`, `Lush Cinema Pad`, `Reese Bass`, `Acid 303 Bass`, `Pluck Arp`, `Analog Brass`, `Gospel Organ`, `Ethereal Choir`, `Acoustic Harp Pluck`, etc.).
   - **GravyFM** (`type: "fm"`): 11 presets (`DX7 Electric Piano`, `Warm Rhodes`, `Funk Clavinet`, `Crystal Bells`, `FM Slap Bass`, `Wooden Marimba`, `Jazz Vibraphone`, `Kalimba Pluck`, `Steel Pan`, `FM Brass Stab`, `Jazz Organ`).
   - **GravyDrums** (`type: "drums"`): 6 kits (`trap`, `tr808`, `tr909`, `acoustic`, `lofi`, `dnb`) with per-pad tuning.
   - **GravySampler** (`type: "sampler"`): Plays any CC0 `.wav`/`.mp3`/`.ogg` uploaded to `samples/` chromatically!

## Pro FL Studio Techniques Available via MCP

- **808 & Synth Pitch Slides**: Add a note with `slide: true` overlapping a sustained note in `set_notes` — GravyLoops glides the pitch smoothly over the slide note's duration!
- **Automation Clips (`set_automation`)**: Build tension and movement with `mixer_filter` (80Hz–18kHz DJ filter sweeps), `mixer_volume` (fade-ins/outs), `mixer_reverb` (risers/swells), `mixer_delay`, and `mixer_pan`!
- **Rhythmic Sidechain Pumping (`update_mixer_track`)**: Enable `sidechainEnabled: true, sidechainDepth: 0.55, sidechainRateBeats: 1` on pads, chords, or basses for instant modern club/pop bounce!
- **Stereo Separation (`stereoWidth`)**: Keep kick/bass centered (`stereoWidth: -0.5` to `0`), widen pads/leads (`stereoWidth: 0.4` to `0.8`)!
- **Transition FX & Audio Clips (`add_audio_clip` / `delete_audio_clip`)**: Place any of the 18 built-in CC0 WAV samples directly on the Playlist routed through any Mixer track! Examples: `riser_white_noise_2bar.wav`, `riser_synth_pitch_2bar.wav`, `sub_drop_impact.wav`, `crash_reverse_swell.wav`, `cinematic_boom.wav`, `vinyl_crackle_loop.wav`, `rain_ambience_loop.wav`, `vocal_ah_chop_C4.wav`, `chime_sparkle_C5.wav`, `tape_stop_fx.wav`, `laser_zap_fx.wav`.
- **Self-Listening Mix Diagnostics (`analyze_mix`)**: ALWAYS call `analyze_mix` after composing or mixing! It returns estimated Peak dBFS, LUFS, clipping risk, 4-band frequency balance (sub/low-mid/mid/high), out-of-scale notes, and concrete EQ/arrangement recommendations so you can polish your own track like a mastering engineer!
- **Song Structure (`set_playlist_markers` + `arrange_playlist`)**: Create distinct patterns (`Intro`, `Verse`, `Pre-Chorus`, `Chorus`, `Bridge`, `Outro`), arrange them across tracks `0..11`, add section markers, and switch transport to `mode: "song"` + `command: "play"`.

## Fixing Specific Parts the User Points Out

Whenever the user asks to fix *"this part"*, *"the selected bars"*, or *"check my note"*:
1. Call `get_user_selection` and `get_project_overview` first to read `selectedPatternId`, `selectedChannelId`, `selectedBarRange` (1-indexed bars → `startBeat = (startBar - 1) * 4`, `endBeat = endBar * 4`), `selectedNoteIds`, and `userComment`.
2. Call `get_pattern_notes` for that range, apply surgical edits (`set_notes` with `mode: "replace_range"` or `edit_notes_region`), and loop that section with `control_transport`.
