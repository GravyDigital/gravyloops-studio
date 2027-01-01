import { spawn } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import WebSocket from 'ws';
import { LEARNED_INSTRUMENT_MODELS } from '../shared/learnedInstruments.js';

const PORT = 4399;
const BASE_URL = `http://127.0.0.1:${PORT}`;

async function waitForHealth(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${BASE_URL}/api/health`);
      if (r.ok) return await r.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server did not become healthy in time');
}

async function main() {
  const serverProc = spawn('node', ['./node_modules/tsx/dist/cli.mjs', 'src/server/index.ts'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  serverProc.stdout.on('data', (d) => process.stdout.write(`[SERVER] ${d}`));
  serverProc.stderr.on('data', (d) => process.stderr.write(`[SERVER ERR] ${d}`));

  try {
    const health = await waitForHealth();
    console.log('1. Server health:', JSON.stringify(health));

    const wsEvents: Array<{ type: string; activity?: { summary?: string } }> = [];
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => resolve());
      ws.on('error', reject);
    });
    ws.on('message', (data) => {
      wsEvents.push(JSON.parse(data.toString()));
    });
    await new Promise((r) => setTimeout(r, 250));
    console.log('2. WebSocket connected, initial messages:', wsEvents.map((e) => e.type));

    const transport = new StdioClientTransport({
      command: 'node',
      args: ['./node_modules/tsx/dist/cli.mjs', 'src/mcp/index.ts'],
      cwd: process.cwd(),
      env: { ...process.env, GRAVYLOOPS_URL: BASE_URL } as Record<string, string>,
    });
    const client = new Client({ name: 'gravyloops-verifier', version: '2.0.0' });
    await client.connect(transport);

    const tools = await client.listTools();
    console.log(`3. GravyLoops MCP connected! Exposed ${tools.tools.length} tools.`);
    if (tools.tools.length < 30) {
      throw new Error(`Expected at least 30 MCP tools, got ${tools.tools.length}`);
    }

    const samplesRes = await fetch(`${BASE_URL}/api/samples`);
    const samplesData = (await samplesRes.json()) as { installed: Array<{ filename: string }> };
    console.log(`3b. Built-in procedural WAV samples: ${samplesData.installed.length} | Built-in RTX 5080 Neural DDSP models: ${LEARNED_INSTRUMENT_MODELS.length}`);
    if (samplesData.installed.length < 28) {
      throw new Error(`Expected at least 28 built-in WAV samples, got ${samplesData.installed.length}`);
    }
    if (LEARNED_INSTRUMENT_MODELS.length < 60) {
      throw new Error(`Expected at least 60 built-in Neural DDSP models, got ${LEARNED_INSTRUMENT_MODELS.length}`);
    }

    const overviewRes = (await client.callTool({ name: 'get_project_overview', arguments: {} })) as {
      content: Array<{ text: string }>;
    };
    const overview = JSON.parse(overviewRes.content[0].text);
    console.log('4. get_project_overview ->', overview.studio, '|', overview.project.name, `(${overview.channels.length} channels, ${overview.installedSoundFonts.length} SoundFonts)`);

    const addChRes = (await client.callTool({
      name: 'add_channel',
      arguments: { name: 'MCP Test Piano', type: 'soundfont', gmProgram: 0 },
    })) as { content: Array<{ text: string }> };
    const addedCh = JSON.parse(addChRes.content[0].text);
    console.log('5. add_channel ->', addedCh.id, addedCh.name);

    const chordRes = (await client.callTool({
      name: 'add_chord_progression',
      arguments: {
        channelId: addedCh.id,
        voicing: 'strum',
        chords: [
          { chord: 'Cm9', beat: 0, duration: 4 },
          { chord: 'Fm9', beat: 4, duration: 4 },
        ],
      },
    })) as { content: Array<{ text: string }> };
    console.log('6. add_chord_progression ->', chordRes.content[0].text);

    // Test FL Studio Slide Notes + Automation Clip + Playlist Markers via MCP
    await client.callTool({
      name: 'set_notes',
      arguments: {
        channelId: addedCh.id,
        mode: 'append',
        notes: [{ note: 'C5', beat: 2, duration: 1, velocity: 0.9, slide: true }],
      },
    });
    const autoRes = (await client.callTool({
      name: 'set_automation',
      arguments: {
        name: 'Test Filter Sweep',
        targetType: 'mixer_filter',
        targetId: '4',
        startBeat: 0,
        durationBeats: 16,
        points: [
          { beat: 0, value: 0.2 },
          { beat: 16, value: 1.0 },
        ],
      },
    })) as { content: Array<{ text: string }> };
    console.log('7. set_automation ->', JSON.parse(autoRes.content[0].text).name);

    // Test Audio Clip + Self-Listening Mix Diagnostics via MCP
    const clipRes = (await client.callTool({
      name: 'add_audio_clip',
      arguments: {
        name: 'Verify Riser',
        sampleFile: 'riser_white_noise_2bar.wav',
        trackIndex: 6,
        startBeat: 8,
        durationBeats: 8,
        mixerTrackId: 5,
      },
    })) as { content: Array<{ text: string }> };
    const addedClip = JSON.parse(clipRes.content[0].text);
    console.log('7b. add_audio_clip ->', addedClip.id, addedClip.sampleFile);

    const mixRes = (await client.callTool({
      name: 'analyze_mix',
      arguments: {},
    })) as { content: Array<{ text: string }> };
    const mixReport = JSON.parse(mixRes.content[0].text);
    console.log(
      '7c. analyze_mix ->',
      `Peak ${mixReport.estimatedPeakDbfs} dBFS, LUFS ${mixReport.estimatedLufs}, Clipping: ${mixReport.clippingRisk}, Warnings: ${mixReport.warnings.length}`
    );

    // Test v3.0 Genre Blueprint + Wavetable + Expressive CC + Beat Slicer MCP tools
    const bpRes = (await client.callTool({ name: 'get_genre_blueprint', arguments: { genre: 'rock_metal' } })) as {
      content: Array<{ text: string }>;
    };
    console.log('7d. get_genre_blueprint ->', JSON.parse(bpRes.content[0].text).name);

    await client.callTool({
      name: 'set_expression_cc',
      arguments: {
        channelId: addedCh.id,
        cc: 'sustain',
        events: [
          { beat: 0, value: 1 },
          { beat: 4, value: 0 },
        ],
      },
    });

    const wtChRes = (await client.callTool({
      name: 'add_channel',
      arguments: { name: 'Verify Wavetable', type: 'wavetable', preset: 'Dubstep Monster Growl' },
    })) as { content: Array<{ text: string }> };
    const wtCh = JSON.parse(wtChRes.content[0].text);
    const nnChRes = (await client.callTool({
      name: 'add_channel',
      arguments: { name: 'Verify Neural Piano', type: 'modeler', preset: 'grand_piano' },
    })) as { content: Array<{ text: string }> };
    const nnCh = JSON.parse(nnChRes.content[0].text);
    const sampChRes = (await client.callTool({
      name: 'add_channel',
      arguments: { name: 'Verify Amen Slicer', type: 'sampler', sampleFile: 'amen_break_160bpm.wav' },
    })) as { content: Array<{ text: string }> };
    const sampCh = JSON.parse(sampChRes.content[0].text);
    const sliceRes = (await client.callTool({
      name: 'slice_audio_sample',
      arguments: { channelId: sampCh.id, sliceCount: 16 },
    })) as { content: Array<{ text: string }> };
    console.log('7e. slice_audio_sample ->', JSON.parse(sliceRes.content[0].text).sliceCount, 'slices');

    await client.callTool({ name: 'delete_channel', arguments: { channelId: wtCh.id } });
    await client.callTool({ name: 'delete_channel', arguments: { channelId: nnCh.id } });
    await client.callTool({ name: 'delete_channel', arguments: { channelId: sampCh.id } });
    await client.callTool({ name: 'delete_audio_clip', arguments: { clipId: addedClip.id } });
    await client.callTool({ name: 'delete_channel', arguments: { channelId: addedCh.id } });
    await new Promise((r) => setTimeout(r, 250));

    const liveUpdates = wsEvents.filter((e) => e.type === 'project_updated');
    console.log('8. Live WebSocket broadcasts received:', liveUpdates.length);
    for (const u of liveUpdates) {
      console.log('   -', u.activity?.summary);
    }

    await client.close();
    ws.close();
    console.log('ALL GRAVYLOOPS STUDIO E2E CHECKS PASSED!');
  } finally {
    serverProc.kill();
  }
}

main().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
