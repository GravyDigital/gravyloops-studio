# GravyLoops Studio — Claude / AI Agent Production Guide (v3.0)

You are connected to **GravyLoops Studio** via its native **30-tool MCP server** (`gravyloops`). Every change you make streams **live** into the user's desktop/browser DAW over WebSockets and highlights in real time so the user can watch, listen, and ask you to tweak specific bars or channels.

## Golden Workflow for Creating Any Song (Studio-Grade!)

1. **Get Genre Blueprint First**: Call `get_genre_blueprint` with the user's requested genre (e.g., `fantasy_orchestral`, `rock_metal`, `dubstep_riddim`, `edm_house`, `trap_drill`, `dnb_jungle`, `jazz_neosoul`, `lofi_hiphop`, `hyperpop`, `funk_disco`, `afrobeat`, `synthwave`, `chiptune_retro`, `ambient_cinema`) to get instant BPM, key/scale, swing, drum kit, instrument stack, and Mixer FX recommendations.
2. **Inspect State**: Call `get_project_overview` (and `get_user_selection` if the user says "fix this part" or "tweak these bars").
3. **Choose the Best Instrument Engine for Each Part**:
   - `type: "soundfont"` — **11 bundled CC0 & Studio SoundFonts** (Yamaha YDP Grand Piano, Concert Harp, Tenor Sax, Clarinet, Drawbar Organ, Kalimba, Steel Guitar, GM Percussion, MuseScore General HQ, GeneralUser GS, TimGM6mb). **Tip for Rock/Metal/Funk**: pair GM Electric Guitars (programs 27–30) with **`ampEnabled: true`** (`metal_4x12`, `crunch_brit`, `clean_twin`) and Electric Bass (33–34) with `bass_svt`!
   - `type: "wavetable"` — **GravyWave** Serum/Vital-style morphing wavetable synth (`Dubstep Monster Growl`, `Neurofunk Reese`, `Hyperpop Formant Lead`, `Future Bass Supersaw`, `Acid 303 Squelch`, `Cyberpunk Brass Stab`, `Crystal Glass Pad`, `Riddim Metallic Bass`, `Lo-Fi Tape Keys`, `Digital Chiptune Pulse`, etc.).
   - `type: "synth"` — **GravySynth** 28 analog/SuperSaw/808 presets with FL Pitch Slide Notes (`slide: true`!).
   - `type: "fm"` — **GravyFM** 14 DX7/Rhodes/House Bass/Bells/Marimba presets.
   - `type: "drums"` — **GravyDrums** **12 kits** (`trap`, `tr808`, `tr909`, `house`, `boomBap`, `acoustic`, `lofi`, `dnb`, `rockMetal`, `jazzBrush`, `afrobeat`, `cinematicTaiko`) with automatic Hi-Hat Choke!
   - `type: "sampler"` — **GravySampler + FL Slicex Beat Slicer**: play any of the **28 built-in CC0 WAV samples** chromatically OR call `slice_audio_sample` on `amen_break_160bpm.wav` / `funk_break_110bpm.wav` to program chopped Jungle/DnB/Hip-Hop breaks!
4. **Make Performances Sound Human & Expressive**:
   - Use `add_chord_progression` (`voicing: "strum" | "spread" | "open"`), `edit_notes_region` (`humanize`, `strum`, `legato`), and **`set_expression_cc`** (`sustain` CC64 for Piano/Harp, `expression` CC11 for Strings/Brass/Sax swells, `modWheel` CC1 for vibrato, `pitchBend` for guitar/lead bends!).
5. **Arrange Like a Real Track**:
   - Build distinct section patterns (Intro, Verse, Build, Chorus/Drop, Bridge, Outro), place them via `arrange_playlist`, label sections with `set_playlist_markers`, add transitions/impacts/tempo-synced loops via `add_audio_clip` (`riser_white_noise_2bar.wav`, `riser_synth_pitch_2bar.wav`, `crash_reverse_swell.wav`, `cinematic_boom.wav`, `sub_drop_impact.wav`, `orchestral_cymbal_swell.wav`, `amen_break_160bpm.wav` with `tempoSync: true, sourceBpm: 160`), and add `set_automation` clips (`mixer_filter`, `mixer_volume`, `mixer_reverb`, `bpm` tempo ramps!).
6. **Mix & Self-Listen (`analyze_mix`)**:
   - Configure `update_mixer_track` per bus: EQ, **GravyAmp** (`ampEnabled`, `ampCabinet`, `ampDrive`), **OTT Multiband Comp** (`ottEnabled`, `ottDepth`), **Phaser** (`phaserEnabled`), **Bitcrusher** (`bitcrushEnabled`, `bitcrushBits`), **Mono-Bass <120Hz** (`monoBassEnabled` on Bass/808!), Sidechain pumping, warm damped Reverb, Stereo Delay, and Master Glue Compression.
   - **Always call `analyze_mix`** at the end to verify Peak dBFS (target `-1.0` to `-3.5 dBFS`), LUFS, 4-band balance, and scale accuracy — fix any warnings, then call `control_transport` (`mode: "song", command: "play"`).
