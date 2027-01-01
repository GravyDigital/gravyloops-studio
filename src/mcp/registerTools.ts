import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  DRUM_KIT_PRESETS,
  DRUM_MAP,
  FM_PRESETS,
  GM_INSTRUMENTS,
  SYNTH_PRESETS,
  WAVETABLE_PRESETS,
} from '../shared/presets.js';
import { GENRE_BLUEPRINTS } from '../shared/genreBlueprints.js';
import { LEARNED_INSTRUMENT_MODELS } from '../shared/learnedInstruments.js';
import { CC0_SOUNDFONT_CATALOG } from '../shared/cc0Catalog.js';

export interface McpDawBackend {
  call(endpoint: string, method?: 'GET' | 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<unknown>;
}

function ok(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: typeof data === 'string' ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function fail(err: unknown) {
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: `Error: ${err instanceof Error ? err.message : String(err)}`,
      },
    ],
  };
}

export function createGravyMcpServer(backend: McpDawBackend): McpServer {
  const server = new McpServer({
    name: 'gravyloops-studio',
    version: '2.0.0',
  });

  server.tool(
    'get_project_overview',
    'Inspect the entire live GravyLoops Studio DAW project: tempo, key/scale, all channels/instruments, patterns, playlist arrangement, automation clips, song section markers, mixer summary, downloaded CC0/GM SoundFonts, uploaded WAV samples, transport state, and what the user currently has selected or pinned in the editor.',
    {},
    async () => {
      try {
        return ok(await backend.call('/api/overview', 'GET'));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'get_user_selection',
    'Read what the user currently has selected, highlighted, or pinned in the GravyLoops Studio editor (active view, selected pattern, channel, note IDs, bar range, and any user fix note). Always check this when the user asks to fix "this part" or "the selected section".',
    {},
    async () => {
      try {
        return ok(await backend.call('/api/selection', 'GET'));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'get_pattern_notes',
    'Read all notes in a pattern (with readable note names like C4, F#3, beat positions, durations, velocities, and slide flags). Optionally filter by channelId and/or beat range.',
    {
      patternId: z.string().optional(),
      channelId: z.string().optional(),
      startBeat: z.number().optional(),
      endBeat: z.number().optional(),
    },
    async (args) => {
      try {
        const qs = new URLSearchParams();
        if (args.patternId) qs.set('patternId', args.patternId);
        if (args.channelId) qs.set('channelId', args.channelId);
        if (args.startBeat !== undefined) qs.set('startBeat', String(args.startBeat));
        if (args.endBeat !== undefined) qs.set('endBeat', String(args.endBeat));
        return ok(await backend.call(`/api/patterns/notes?${qs.toString()}`, 'GET'));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'list_instruments_and_presets',
    'List all built-in GravySynth analog/wavetable presets, GravyFM presets, GravyDrums kits, Drum MIDI note map, downloadable CC0/open SoundFonts, installed SoundFonts, uploaded WAV samples, and all 128 General MIDI instruments.',
    {
      filter: z.string().optional().describe('Optional search keyword e.g. "piano", "bass", "guitar", "strings", "808"'),
    },
    async ({ filter }) => {
      try {
        const [installedSf, installedSamples] = await Promise.all([
          backend.call('/api/soundfonts', 'GET'),
          backend.call('/api/samples', 'GET'),
        ]);
        const q = filter?.toLowerCase();
        const gmList = GM_INSTRUMENTS.map((name, program) => ({ program, name })).filter(
          (g) => !q || g.name.toLowerCase().includes(q)
        );
        const synthList = Object.keys(SYNTH_PRESETS).filter((k) => !q || k.toLowerCase().includes(q));
        const wtList = Object.keys(WAVETABLE_PRESETS).filter((k) => !q || k.toLowerCase().includes(q));
        const modelerList = LEARNED_INSTRUMENT_MODELS.filter(
          (m) => !q || m.id.includes(q) || m.name.toLowerCase().includes(q) || m.category.includes(q)
        ).map((m) => ({ id: m.id, name: m.name, category: m.category }));
        const fmList = Object.keys(FM_PRESETS).filter((k) => !q || k.toLowerCase().includes(q));
        return ok({
          synthPresets: synthList,
          wavetablePresets: wtList,
          neuralModelerInstruments: modelerList,
          fmPresets: fmList,
          drumKits: Object.keys(DRUM_KIT_PRESETS),
          genreBlueprints: Object.keys(GENRE_BLUEPRINTS),
          drumMidiMap: DRUM_MAP,
          soundfontCatalog: CC0_SOUNDFONT_CATALOG.map((c) => ({
            id: c.id,
            name: c.name,
            filename: c.filename,
            license: c.license,
            cc0Strict: c.cc0Strict,
            sizeApproxMB: c.sizeApproxMB,
            category: c.category,
            recommended: c.recommended,
          })),
          installedSoundFonts: installedSf,
          installedSamples,
          gmInstruments: gmList,
        });
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'create_new_project',
    'Start a brand new empty GravyLoops Studio song project with specified name, BPM, key, and scale. Updates the live browser editor immediately.',
    {
      name: z.string(),
      bpm: z.number().min(40).max(240).optional(),
      key: z.string().optional(),
      scale: z
        .enum([
          'major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian',
          'harmonicMinor', 'melodicMinor', 'pentatonicMajor', 'pentatonicMinor', 'blues',
        ])
        .optional(),
      swing: z.number().min(0).max(0.5).optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/project/new', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'set_project_settings',
    'Update current song title, BPM, musical key, scale, swing, or time signature live.',
    {
      name: z.string().optional(),
      bpm: z.number().min(40).max(240).optional(),
      key: z.string().optional(),
      scale: z
        .enum([
          'major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian',
          'harmonicMinor', 'melodicMinor', 'pentatonicMajor', 'pentatonicMinor', 'blues',
        ])
        .optional(),
      swing: z.number().min(0).max(0.5).optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/project/settings', 'PATCH', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'add_channel',
    'Add a new instrument channel: "modeler" (GravyModeler ZERO-SOUNDPACK GPU-trained Neural DDSP acoustic instruments: grand_piano, concert_harp, steel_guitar, nylon_guitar, tenor_sax, clarinet, solo_violin, solo_cello, string_ensemble, choir_aahs, french_horn, trumpet_brass, concert_flute, electric_bass, acoustic_bass, electric_guitar_clean, electric_guitar_rock, drawbar_organ, kalimba, rhodes_ep, vibraphone, marimba, accordion, sitar_world, timpani — with real-time morphing!), "synth", "wavetable", "fm", "drums", "soundfont", or "sampler".',
    {
      name: z.string(),
      type: z.enum(['synth', 'wavetable', 'modeler', 'fm', 'drums', 'soundfont', 'sampler']),
      preset: z.string().optional(),
      gmProgram: z.number().int().min(0).max(127).optional(),
      gmBank: z.number().int().min(0).max(128).optional(),
      soundfontFile: z.string().optional().describe('Specific .sf2/.sf3 filename or "auto"'),
      sampleFile: z.string().optional().describe('For type="sampler": filename in samples/'),
      drumKit: z
        .enum(['tr808', 'tr909', 'acoustic', 'trap', 'lofi', 'dnb', 'boomBap', 'house', 'rockMetal', 'jazzBrush', 'afrobeat', 'cinematicTaiko'])
        .optional(),
      mixerTrackId: z.number().int().min(0).max(16).optional(),
      volume: z.number().min(0).max(1.25).optional(),
      pan: z.number().min(-1).max(1).optional(),
      color: z.string().optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/channels', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'update_channel',
    'Live-edit a channel: switch preset, tweak synth/wavetable/modeler (including morphModelId & morphAmount!)/FM/drums/soundfont/sampler parameters, volume, pan, mute, solo, or mixer routing.',
    {
      channelId: z.string(),
      name: z.string().optional(),
      volume: z.number().min(0).max(1.25).optional(),
      pan: z.number().min(-1).max(1).optional(),
      mute: z.boolean().optional(),
      solo: z.boolean().optional(),
      mixerTrackId: z.number().int().min(0).max(16).optional(),
      preset: z.string().optional(),
      synth: z.record(z.unknown()).optional(),
      wavetable: z.record(z.unknown()).optional(),
      modeler: z.record(z.unknown()).optional(),
      fm: z.record(z.unknown()).optional(),
      drums: z.record(z.unknown()).optional(),
      soundfont: z.record(z.unknown()).optional(),
      sampler: z.record(z.unknown()).optional(),
    },
    async ({ channelId, ...patch }) => {
      try {
        return ok(await backend.call(`/api/channels/${encodeURIComponent(channelId)}`, 'PATCH', patch));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'delete_channel',
    'Remove a channel and its notes from the project.',
    { channelId: z.string() },
    async ({ channelId }) => {
      try {
        return ok(await backend.call(`/api/channels/${encodeURIComponent(channelId)}`, 'DELETE'));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'create_pattern',
    'Create a new Pattern (e.g. "Intro", "Verse", "Chorus", "Drop", "Bridge") with a length in beats.',
    {
      name: z.string(),
      lengthBeats: z.number().min(4).max(128).optional(),
      color: z.string().optional(),
      setActive: z.boolean().optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/patterns', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'clone_pattern',
    'Duplicate an existing pattern to create variations.',
    { patternId: z.string(), newName: z.string() },
    async (args) => {
      try {
        return ok(await backend.call('/api/patterns/clone', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'delete_pattern',
    'Delete a pattern and any playlist clips referencing it.',
    { patternId: z.string() },
    async ({ patternId }) => {
      try {
        return ok(await backend.call(`/api/patterns/${encodeURIComponent(patternId)}`, 'DELETE'));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'set_notes',
    'Write notes into the Piano Roll for a channel+pattern. Accepts note names ("C4", "Eb5") or MIDI 0-127, velocities, optional per-note pan, and FL Studio pitch-slide notes (slide: true overlaps a normal note to bend pitch smoothly — awesome for 808 glides!).',
    {
      patternId: z.string().optional(),
      channelId: z.string(),
      mode: z.enum(['replace', 'append', 'replace_range']).optional(),
      rangeStartBeat: z.number().optional(),
      rangeEndBeat: z.number().optional(),
      notes: z.array(
        z.object({
          note: z.union([z.string(), z.number()]),
          beat: z.number().min(0),
          duration: z.number().positive(),
          velocity: z.number().min(0.05).max(1).optional(),
          pan: z.number().min(-1).max(1).optional(),
          slide: z.boolean().optional().describe('FL Studio pitch-slide note (glides overlapping note pitch to this target pitch)'),
        })
      ),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/notes', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'add_chord_progression',
    'Generate expressive chords from symbols ("Cm9", "Abmaj7", "G7sus4", "D/F#") with voicings (close, open, drop2, power, strum, arp_up, arp_down).',
    {
      patternId: z.string().optional(),
      channelId: z.string(),
      chords: z.array(
        z.object({
          chord: z.string(),
          beat: z.number().min(0),
          duration: z.number().positive(),
          octave: z.number().int().min(1).max(7).optional(),
          velocity: z.number().min(0.1).max(1).optional(),
        })
      ),
      voicing: z.enum(['close', 'open', 'drop2', 'power', 'arp_up', 'arp_down', 'strum']).optional(),
      octave: z.number().int().min(1).max(7).optional(),
      velocity: z.number().min(0.1).max(1).optional(),
      replace: z.boolean().optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/chords', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'set_drum_pattern',
    'Program drums using step-sequencer strings ("." rest, "x" hit, "X" accent, "o" ghost; spaces/"|" ignored). Lanes: kick, snare, clap, closedHat, openHat, rim, lowTom, midTom, highTom, crash, ride, cowbell, shaker.',
    {
      patternId: z.string().optional(),
      channelId: z.string(),
      lanes: z.record(z.string()),
      stepsPerBeat: z.number().int().min(1).max(8).optional(),
      repeatBars: z.number().int().min(1).max(16).optional(),
      replace: z.boolean().optional(),
      humanizeVelocity: z.number().min(0).max(0.25).optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/drums', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'edit_notes_region',
    'Apply FL Studio Piano Roll tools to a beat range or selected noteIds: transpose, quantize, humanize, scale_velocity, shift_beats, strum, legato, flip_vertical, or delete.',
    {
      patternId: z.string().optional(),
      channelId: z.string().optional(),
      operation: z.enum([
        'transpose', 'quantize', 'humanize', 'scale_velocity', 'shift_beats',
        'strum', 'legato', 'flip_vertical', 'delete',
      ]),
      startBeat: z.number().optional(),
      endBeat: z.number().optional(),
      noteIds: z.array(z.string()).optional(),
      semitones: z.number().int().optional(),
      quantizeGridBeats: z.number().positive().optional(),
      humanizeTiming: z.number().min(0).max(0.15).optional(),
      humanizeVelocity: z.number().min(0).max(0.3).optional(),
      velocityMultiplier: z.number().min(0.1).max(3).optional(),
      shiftBeats: z.number().optional(),
      strumSpreadBeats: z.number().min(0.01).max(0.25).optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/notes/edit', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'arrange_playlist',
    'Place pattern clips onto the Song Playlist timeline (tracks 0-11).',
    {
      replace: z.boolean().optional(),
      clips: z.array(
        z.object({
          patternId: z.string(),
          trackIndex: z.number().int().min(0).max(11),
          startBeat: z.number().min(0),
          durationBeats: z.number().positive().optional(),
        })
      ),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/playlist', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'clear_playlist_region',
    'Remove playlist clips overlapping a beat range and/or specific trackIndex.',
    {
      startBeat: z.number().optional(),
      endBeat: z.number().optional(),
      trackIndex: z.number().int().min(0).max(11).optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/playlist/clear', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'set_automation',
    'Create or edit an FL Studio Automation Clip on the Playlist! Automate mixer_filter (80Hz-18kHz DJ filter sweeps!), mixer_volume (fade-ins/outs), mixer_pan, mixer_reverb (risers/swells), mixer_delay, or bpm (mid-song tempo ramps 40-240 BPM!).',
    {
      id: z.string().optional(),
      name: z.string().describe('Clip label e.g. "Pad Filter Riser" or "Master Fade Out"'),
      targetType: z.enum(['mixer_volume', 'mixer_pan', 'mixer_reverb', 'mixer_delay', 'mixer_filter', 'bpm']),
      targetId: z.string().describe('Mixer track ID as string: "0" for Master, "1".."16" for Inserts'),
      trackIndex: z.number().int().min(0).max(11).optional(),
      startBeat: z.number().min(0),
      durationBeats: z.number().positive(),
      points: z.array(
        z.object({
          beat: z.number().min(0).describe('Beat offset relative to clip startBeat'),
          value: z.number().min(0).max(1).describe('Normalized automation value 0..1'),
        })
      ),
      color: z.string().optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/automation', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'set_playlist_markers',
    'Add FL Studio Time Markers on the Playlist ruler (e.g. Intro at beat 0, Verse at 16, Drop/Chorus at 32, Bridge at 48, Outro at 64).',
    {
      replace: z.boolean().optional(),
      markers: z.array(
        z.object({
          beat: z.number().min(0),
          name: z.string(),
          color: z.string().optional(),
        })
      ),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/markers', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'update_mixer_track',
    'Mix & master: adjust volume, pan, mute, solo, Stereo Separation (stereoWidth -1..+1), rhythmic Sidechain Pumping (sidechainEnabled/sidechainDepth/sidechainRateBeats), DJ Filter, 3-band EQ, Compressor, Drive, Delay, Reverb, and Chorus on Master (0) or Insert tracks (1-16).',
    {
      trackId: z.number().int().min(0).max(16),
      name: z.string().optional(),
      volume: z.number().min(0).max(1.25).optional(),
      pan: z.number().min(-1).max(1).optional(),
      mute: z.boolean().optional(),
      solo: z.boolean().optional(),
      effects: z
        .object({
          eqEnabled: z.boolean().optional(),
          eqLowGain: z.number().min(-12).max(12).optional(),
          eqMidGain: z.number().min(-12).max(12).optional(),
          eqHighGain: z.number().min(-12).max(12).optional(),
          filterEnabled: z.boolean().optional(),
          filterType: z.enum(['lowpass', 'highpass']).optional(),
          filterCutoff: z.number().min(40).max(18000).optional(),
          filterResonance: z.number().min(0.5).max(12).optional(),
          compEnabled: z.boolean().optional(),
          compThreshold: z.number().min(-48).max(0).optional(),
          compRatio: z.number().min(1).max(20).optional(),
          driveEnabled: z.boolean().optional(),
          driveAmount: z.number().min(0).max(1).optional(),
          ampEnabled: z.boolean().optional().describe('Enable GravyAmp Tube Preamp + Cabinet Simulator for real Rock/Metal/Funk guitar & bass!'),
          ampDrive: z.number().min(0).max(1).optional(),
          ampCabinet: z.enum(['clean_twin', 'crunch_brit', 'metal_4x12', 'bass_svt']).optional(),
          ottEnabled: z.boolean().optional().describe('Enable 3-band OTT Multiband Compression for modern EDM/Pop/Hyperpop/Drum smack!'),
          ottDepth: z.number().min(0).max(1).optional(),
          bitcrushEnabled: z.boolean().optional().describe('Enable Bitcrusher for Lo-Fi / Chiptune / Hyperpop grit'),
          bitcrushBits: z.number().int().min(3).max(16).optional(),
          phaserEnabled: z.boolean().optional().describe('Enable 4-Stage Stereo Phaser for Funk/Psychedelic/Rhodes'),
          phaserRate: z.number().min(0.1).max(6).optional(),
          phaserDepth: z.number().min(0).max(1).optional(),
          monoBassEnabled: z.boolean().optional().describe('Sum frequencies below 120Hz to dead-center mono for club/sub clarity'),
          delayEnabled: z.boolean().optional(),
          delayBeats: z.number().min(0.125).max(2).optional(),
          delayFeedback: z.number().min(0).max(0.85).optional(),
          delayMix: z.number().min(0).max(1).optional(),
          reverbEnabled: z.boolean().optional(),
          reverbDecay: z.number().min(0.3).max(6).optional(),
          reverbMix: z.number().min(0).max(1).optional(),
          chorusEnabled: z.boolean().optional(),
          chorusMix: z.number().min(0).max(1).optional(),
          stereoWidth: z.number().min(-1).max(1).optional(),
          sidechainEnabled: z.boolean().optional(),
          sidechainDepth: z.number().min(0).max(0.95).optional(),
          sidechainRateBeats: z.number().min(0.25).max(4).optional(),
        })
        .optional(),
    },
    async ({ trackId, ...patch }) => {
      try {
        return ok(await backend.call(`/api/mixer/${trackId}`, 'PATCH', patch));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'control_transport',
    'Control live playback in the browser DAW: play, pause, stop, switch between "pattern" and "song" mode, seek to a beat, or loop a bar range.',
    {
      command: z.enum(['play', 'pause', 'stop', 'seek']).optional(),
      mode: z.enum(['pattern', 'song']).optional(),
      currentBeat: z.number().min(0).optional(),
      loopEnabled: z.boolean().optional(),
      loopStartBeat: z.number().min(0).optional(),
      loopEndBeat: z.number().positive().optional(),
      metronome: z.boolean().optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/transport', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'ensure_soundfont',
    'Download and install a verified studio CC0 or 128-GM SoundFont (.sf2/.sf3): "musescore-general" (HQ 128 GM + orchestral), "generaluser-gs" (warm 128 GM), "timgm6mb" (6MB 128 GM), "freepats-ydp-piano" (CC0 Grand Piano), "freepats-concert-harp" (CC0 Harp), "freepats-tenor-sax" (CC0 Sax), "freepats-clarinet" (CC0 Clarinet), "freepats-drawbar-organ" (CC0 Organ), "freepats-kalimba" (CC0 Kalimba), "freepats-steel-guitar", "freepats-gm-percussion", "freepats-salamander-piano".',
    {
      catalogId: z.enum([
        'musescore-general',
        'generaluser-gs',
        'timgm6mb',
        'freepats-ydp-piano',
        'freepats-concert-harp',
        'freepats-steel-guitar',
        'freepats-tenor-sax',
        'freepats-clarinet',
        'freepats-drawbar-organ',
        'freepats-kalimba',
        'freepats-gm-percussion',
        'freepats-salamander-piano',
      ]),
    },
    async ({ catalogId }) => {
      try {
        return ok(await backend.call('/api/soundfonts/download', 'POST', { catalogId }));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'add_audio_clip',
    'Place a WAV Audio Clip (riser, sub drop, reverse crash, vinyl crackle, rain ambience, vocal chop, or recorded vocal/guitar stem from samples/) directly on the Playlist timeline routed through any Mixer Insert track!',
    {
      name: z.string().optional(),
      sampleFile: z.string().describe('Filename in samples/ e.g. "riser_white_noise_2bar.wav", "sub_drop_impact.wav", "crash_reverse_swell.wav", "vinyl_crackle_loop.wav"'),
      trackIndex: z.number().int().min(0).max(11),
      startBeat: z.number().min(0),
      durationBeats: z.number().positive().optional(),
      gain: z.number().min(0.05).max(1.5).optional(),
      pitchSemitones: z.number().min(-12).max(12).optional(),
      tempoSync: z.boolean().optional().describe('Auto-match loop tempo to song BPM (great for amen_break_160bpm.wav & funk_break_110bpm.wav)'),
      sourceBpm: z.number().min(40).max(240).optional().describe('Original loop BPM when tempoSync=true (e.g. 160 for amen_break_160bpm.wav)'),
      mixerTrackId: z.number().int().min(0).max(16).optional(),
      color: z.string().optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/audio-clips', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'delete_audio_clip',
    'Remove an Audio Clip from the Playlist by ID.',
    { clipId: z.string() },
    async ({ clipId }) => {
      try {
        return ok(await backend.call(`/api/audio-clips/${encodeURIComponent(clipId)}`, 'DELETE'));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'analyze_mix',
    'AI Mix Self-Listening Diagnostics: analyze estimated peak dBFS, integrated LUFS, clipping risk, 4-band frequency balance (sub/low-mid/mid/high), frequency masking warnings, scale adherence, and concrete mix/arrangement suggestions so you can automatically polish your own song!',
    {
      startBeat: z.number().optional(),
      endBeat: z.number().optional(),
    },
    async ({ startBeat, endBeat }) => {
      try {
        const qs = new URLSearchParams();
        if (startBeat !== undefined) qs.set('startBeat', String(startBeat));
        if (endBeat !== undefined) qs.set('endBeat', String(endBeat));
        return ok(await backend.call(`/api/analyze-mix?${qs.toString()}`, 'GET'));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'set_expression_cc',
    'Write expressive MIDI CC curves onto any channel in a pattern: "sustain" (CC64 pedal >=0.5 holds piano/harp notes!), "expression" (CC11 0..1 swells strings/brass/sax/synth dynamics!), "modWheel" (CC1 0..1 vibrato), or "pitchBend" (-1..+1).',
    {
      patternId: z.string().optional(),
      channelId: z.string(),
      cc: z.enum(['sustain', 'expression', 'modWheel', 'pitchBend']),
      events: z.array(z.object({ beat: z.number().min(0), value: z.number().min(-1).max(1) })),
      replace: z.boolean().optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/expression-cc', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'slice_audio_sample',
    'FL Slicex Beat Slicer: auto-slice a WAV breakbeat or loop (e.g. "amen_break_160bpm.wav", "funk_break_110bpm.wav") on a sampler channel into 4–32 playable slices across MIDI notes (default C3=48 upward) so you can program Jungle/DnB/Hip-Hop chop patterns!',
    {
      channelId: z.string(),
      sampleFile: z.string().optional(),
      sliceCount: z.number().int().min(2).max(32).optional(),
      startMidi: z.number().int().min(24).max(84).optional(),
    },
    async (args) => {
      try {
        return ok(await backend.call('/api/sampler/slice', 'POST', args));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'get_genre_blueprint',
    'Get a studio-grade production blueprint (BPM, key/scale, swing, drum kit, exact instrument combo, Mixer FX like GravyAmp/OTT/MonoBass/Phaser, and arrangement structure) for ANY genre: fantasy_orchestral, rock_metal, dubstep_riddim, edm_house, trap_drill, dnb_jungle, jazz_neosoul, lofi_hiphop, hyperpop, funk_disco, afrobeat, synthwave, chiptune_retro, ambient_cinema (or omit to list all).',
    {
      genre: z.string().optional(),
    },
    async ({ genre }) => {
      try {
        const qs = genre ? `?genre=${encodeURIComponent(genre)}` : '';
        return ok(await backend.call(`/api/genre-blueprint${qs}`, 'GET'));
      } catch (e) {
        return fail(e);
      }
    }
  );

  server.tool(
    'save_or_load_project',
    'Save the current song to projects/<name>.gravy.json, list saved projects, or load a saved project.',
    {
      action: z.enum(['list', 'save', 'load']),
      name: z.string().optional(),
    },
    async ({ action, name }) => {
      try {
        if (action === 'list') return ok(await backend.call('/api/projects', 'GET'));
        if (action === 'save') return ok(await backend.call('/api/projects/save', 'POST', { name: name || 'song' }));
        return ok(await backend.call('/api/projects/load', 'POST', { name }));
      } catch (e) {
        return fail(e);
      }
    }
  );

  return server;
}
