import express from 'express';
import cors from 'cors';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { WsClientMessage } from '../shared/types.js';
import { CC0_SOUNDFONT_CATALOG } from '../shared/cc0Catalog.js';
import { store, SOUNDFONTS_DIR, SAMPLES_DIR, ROOT_DIR } from './store.js';
import * as ops from './dawOperations.js';
import { createGravyMcpServer } from '../mcp/registerTools.js';

const PORT = Number(process.env.PORT || 4321);
const app = express();

app.use(cors());
app.use(express.json({ limit: '25mb' }));

// Serve SoundFonts & Audio Samples statically
app.use('/soundfonts', express.static(SOUNDFONTS_DIR));
app.use('/samples', express.static(SAMPLES_DIR));

function getSource(req: express.Request): string {
  return String(req.headers['x-gravy-source'] || req.headers['x-flux-source'] || 'API / Agent');
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    name: 'GravyLoops Studio Server',
    version: store.project.version,
    soundfonts: store.listInstalledSoundFonts().length,
    samples: store.listInstalledSamples().length,
  });
});

app.get('/api/project', (_req, res) => res.json(store.project));
app.get('/api/overview', (_req, res) => res.json(ops.getProjectOverview()));
app.get('/api/selection', (_req, res) => res.json(store.selection));
app.get('/api/activities', (_req, res) => res.json(store.activities));

app.post('/api/project/new', (req, res) => {
  try {
    res.json(ops.createNewProject(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.patch('/api/project/settings', (req, res) => {
  try {
    res.json(ops.updateProjectSettings(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.put('/api/project', (req, res) => {
  try {
    const project = store.commitProject(req.body, {
      source: getSource(req),
      action: 'replace_project',
      summary: 'Updated full project state',
    });
    res.json(project);
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// Channels
app.post('/api/channels', (req, res) => {
  try {
    res.json(ops.addChannel(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.patch('/api/channels/:id', (req, res) => {
  try {
    res.json(ops.updateChannel(req.params.id, req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.delete('/api/channels/:id', (req, res) => {
  try {
    res.json(ops.deleteChannel(req.params.id, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// Patterns & Notes
app.post('/api/patterns', (req, res) => {
  try {
    res.json(ops.createPattern(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post('/api/patterns/clone', (req, res) => {
  try {
    res.json(ops.clonePattern(req.body.patternId, req.body.newName, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.delete('/api/patterns/:id', (req, res) => {
  try {
    res.json(ops.deletePattern(req.params.id, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.get('/api/patterns/notes', (req, res) => {
  try {
    const patternId = req.query.patternId ? String(req.query.patternId) : undefined;
    const channelId = req.query.channelId ? String(req.query.channelId) : undefined;
    const startBeat = req.query.startBeat !== undefined ? Number(req.query.startBeat) : undefined;
    const endBeat = req.query.endBeat !== undefined ? Number(req.query.endBeat) : undefined;
    res.json(ops.getPatternNotes(patternId, channelId, startBeat, endBeat));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post('/api/notes', (req, res) => {
  try {
    res.json(ops.setNotes(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post('/api/notes/edit', (req, res) => {
  try {
    res.json(ops.editNotesRegion(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post('/api/chords', (req, res) => {
  try {
    res.json(ops.addChordProgression(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post('/api/drums', (req, res) => {
  try {
    res.json(ops.setDrumPattern(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// Playlist, Automation & Markers
app.post('/api/playlist', (req, res) => {
  try {
    res.json(ops.arrangePlaylist(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post('/api/playlist/clear', (req, res) => {
  try {
    res.json(ops.clearPlaylistRegion(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post('/api/automation', (req, res) => {
  try {
    res.json(ops.setAutomationClip(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post('/api/markers', (req, res) => {
  try {
    res.json(ops.setPlaylistMarkers(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// Audio Clips on Playlist & AI Mix Self-Listening Analyzer
app.post('/api/audio-clips', (req, res) => {
  try {
    res.json(ops.addAudioClip(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.delete('/api/audio-clips/:id', (req, res) => {
  try {
    res.json(ops.deleteAudioClip(req.params.id, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.get('/api/analyze-mix', (req, res) => {
  try {
    const startBeat = req.query.startBeat !== undefined ? Number(req.query.startBeat) : undefined;
    const endBeat = req.query.endBeat !== undefined ? Number(req.query.endBeat) : undefined;
    res.json(ops.getMixAnalysis(startBeat, endBeat));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// Expressive MIDI CC, Beat Slicer & AI Genre Blueprints
app.post('/api/expression-cc', (req, res) => {
  try {
    res.json(ops.setExpressionCC(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post('/api/sampler/slice', (req, res) => {
  try {
    res.json(ops.sliceAudioSample(req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.get('/api/genre-blueprint', (req, res) => {
  try {
    res.json(ops.getGenreBlueprint(req.query.genre ? String(req.query.genre) : undefined));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// Mixer
app.patch('/api/mixer/:trackId', (req, res) => {
  try {
    res.json(ops.updateMixerTrack(Number(req.params.trackId), req.body, getSource(req)));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// Transport & Selection
app.post('/api/transport', (req, res) => {
  try {
    const { command, ...patch } = req.body || {};
    if (command === 'play') patch.isPlaying = true;
    if (command === 'pause') patch.isPlaying = false;
    if (command === 'stop') {
      patch.isPlaying = false;
      patch.currentBeat = patch.loopEnabled ? (patch.loopStartBeat ?? store.transport.loopStartBeat) : 0;
    }
    res.json(store.updateTransport(patch, command));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post('/api/selection', (req, res) => {
  res.json(store.updateSelection(req.body || {}));
});

// Projects
app.get('/api/projects', (_req, res) => res.json(store.listProjects()));
app.post('/api/projects/save', (req, res) => {
  try {
    const filename = store.saveProjectAs(String(req.body?.name || store.project.name));
    res.json({ saved: filename });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});
app.post('/api/projects/load', (req, res) => {
  try {
    res.json(store.loadProjectByName(String(req.body?.name || '')));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// SoundFonts
app.get('/api/soundfonts', (_req, res) => {
  res.json({
    installed: store.listInstalledSoundFonts(),
    catalog: CC0_SOUNDFONT_CATALOG,
  });
});

app.post('/api/soundfonts/download', async (req, res) => {
  try {
    const catalogId = String(req.body?.catalogId || '');
    const installed = await store.downloadCatalogSoundFont(catalogId);
    res.json({ ok: true, installed });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.post(
  '/api/soundfonts/upload',
  express.raw({ type: 'application/octet-stream', limit: '250mb' }),
  (req, res) => {
    try {
      const rawName = String(req.headers['x-filename'] || 'custom.sf2');
      const safeName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_');
      if (!/\.(sf2|sf3|dls)$/i.test(safeName)) {
        res.status(400).json({ error: 'Only .sf2, .sf3, or .dls SoundFont files are supported' });
        return;
      }
      const target = path.join(SOUNDFONTS_DIR, safeName);
      fs.writeFileSync(target, req.body as Buffer);
      const installed = store.listInstalledSoundFonts();
      store.broadcast({ type: 'soundfonts_updated', installedSoundFonts: installed });
      res.json({ ok: true, filename: safeName, installed });
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
    }
  }
);

// CC0 Audio Samples (.wav / .mp3 / .ogg / .flac)
app.get('/api/samples', (_req, res) => {
  res.json({ installed: store.listInstalledSamples() });
});

app.post(
  '/api/samples/upload',
  express.raw({ type: 'application/octet-stream', limit: '50mb' }),
  (req, res) => {
    try {
      const rawName = String(req.headers['x-filename'] || 'sample.wav');
      const safeName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_');
      if (!/\.(wav|mp3|ogg|flac|webm)$/i.test(safeName)) {
        res.status(400).json({ error: 'Only .wav, .mp3, .ogg, .flac, or .webm samples are supported' });
        return;
      }
      const target = path.join(SAMPLES_DIR, safeName);
      fs.writeFileSync(target, req.body as Buffer);
      const installed = store.listInstalledSamples();
      store.broadcast({ type: 'samples_updated', installedSamples: installed });
      res.json({ ok: true, filename: safeName, installed });
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
    }
  }
);

// Streamable HTTP MCP Endpoint
app.post('/mcp', async (req, res) => {
  try {
    const localBackend = {
      async call(endpoint: string, method = 'GET', body?: unknown) {
        const url = `http://127.0.0.1:${PORT}${endpoint}`;
        const r = await fetch(url, {
          method,
          headers: { 'Content-Type': 'application/json', 'X-Gravy-Source': 'Claude (HTTP MCP)' },
          body: body !== undefined && method !== 'GET' ? JSON.stringify(body) : undefined,
        });
        const data = await r.json();
        if (!r.ok) throw new Error((data as { error?: string }).error || `HTTP ${r.status}`);
        return data;
      },
    };
    const mcpServer = createGravyMcpServer(localBackend);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on('close', () => {
      transport.close().catch(() => {});
      mcpServer.close().catch(() => {});
    });
    await mcpServer.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('[GravyLoops HTTP MCP] Error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  }
});

// Serve built production frontend if dist/ exists
const distDir = process.env.GRAVYLOOPS_DIST_DIR || path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  const clientId = `ws_${Math.random().toString(36).slice(2, 8)}`;

  const send = (data: unknown) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
    }
  };

  send(store.getInitPayload());

  const unsubscribe = store.subscribe((msg) => {
    if (msg.type === 'project_updated' && msg.origin === clientId) {
      return;
    }
    send(msg);
  });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as WsClientMessage;
      if (msg.type === 'update_project' && msg.project) {
        store.commitProject(msg.project, {
          source: 'Editor UI',
          action: 'ui_edit',
          summary: msg.summary,
          origin: clientId,
        });
      } else if (msg.type === 'update_transport') {
        store.updateTransport(msg.transport, msg.command);
      } else if (msg.type === 'update_selection') {
        store.updateSelection(msg.selection);
      }
    } catch (err) {
      console.error('[GravyLoops WS] Malformed message:', err);
    }
  });

  ws.on('close', () => unsubscribe());
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[GravyLoops Studio] Live Sync Server listening on http://127.0.0.1:${PORT}`);
  console.log(`[GravyLoops Studio] WebSocket: ws://127.0.0.1:${PORT}/ws`);
  console.log(`[GravyLoops Studio] HTTP MCP:  http://127.0.0.1:${PORT}/mcp`);
  console.log(`[GravyLoops Studio] Installed SoundFonts: ${store.listInstalledSoundFonts().length}`);
});
