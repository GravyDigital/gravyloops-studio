import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
  AiActivity,
  InstalledSample,
  InstalledSoundFont,
  Project,
  SelectionContext,
  TransportState,
  WsServerMessage,
} from '../shared/types.js';
import { createDemoProject } from '../shared/defaultProject.js';
import { CC0_SOUNDFONT_CATALOG } from '../shared/cc0Catalog.js';
import { createDefaultMixerEffects } from '../shared/presets.js';
import { generateId } from '../shared/theory.js';
import { ensureCc0SamplesPack } from './generateCc0Samples.js';

const execFileAsync = promisify(execFile);

export const ROOT_DIR = process.cwd();
export const PROJECTS_DIR = process.env.GRAVYLOOPS_PROJECTS_DIR || path.join(ROOT_DIR, 'projects');
export const SOUNDFONTS_DIR = process.env.GRAVYLOOPS_SOUNDFONTS_DIR || path.join(ROOT_DIR, 'soundfonts');
export const SAMPLES_DIR = process.env.GRAVYLOOPS_SAMPLES_DIR || path.join(ROOT_DIR, 'samples');
const CURRENT_PROJECT_PATH = path.join(PROJECTS_DIR, 'current.gravy.json');
const LEGACY_PROJECT_PATH = path.join(PROJECTS_DIR, 'current.flux.json');

type Listener = (msg: WsServerMessage) => void;

function migrateProject(p: Project): Project {
  // Ensure newly added v2 fields always exist even on older saved projects
  const defaults = createDefaultMixerEffects();
  return {
    ...p,
    audioClips: Array.isArray(p.audioClips) ? p.audioClips : [],
    automationClips: Array.isArray(p.automationClips) ? p.automationClips : [],
    playlistMarkers: Array.isArray(p.playlistMarkers) ? p.playlistMarkers : [],
    mixer: (p.mixer || []).map((m) => ({
      ...m,
      effects: { ...defaults, ...(m.effects || {}) },
    })),
  };
}

class DawStore {
  public project: Project;
  public transport: TransportState;
  public selection: SelectionContext;
  public activities: AiActivity[] = [];
  private listeners = new Set<Listener>();
  private saveTimer: NodeJS.Timeout | null = null;
  private activeDownloads = new Set<string>();

  constructor() {
    fs.mkdirSync(PROJECTS_DIR, { recursive: true });
    fs.mkdirSync(SOUNDFONTS_DIR, { recursive: true });
    fs.mkdirSync(SAMPLES_DIR, { recursive: true });
    const generatedSamples = ensureCc0SamplesPack(SAMPLES_DIR);
    if (generatedSamples > 0) {
      console.log(`[GravyLoops] Generated ${generatedSamples} built-in CC0 WAV samples in samples/`);
    }
    this.project = this.loadInitialProject();
    this.transport = {
      isPlaying: false,
      mode: 'pattern',
      currentBeat: 0,
      loopEnabled: false,
      loopStartBeat: 0,
      loopEndBeat: 16,
      metronome: false,
    };
    this.selection = {
      activeView: 'channel-rack',
      selectedPatternId: this.project.activePatternId,
      selectedChannelId: this.project.activeChannelId,
      selectedNoteIds: [],
      selectedClipIds: [],
      selectedBarRange: null,
      userComment: '',
      updatedAt: new Date().toISOString(),
    };
  }

  private loadInitialProject(): Project {
    try {
      const target = fs.existsSync(CURRENT_PROJECT_PATH)
        ? CURRENT_PROJECT_PATH
        : fs.existsSync(LEGACY_PROJECT_PATH)
        ? LEGACY_PROJECT_PATH
        : null;
      if (target) {
        const raw = fs.readFileSync(target, 'utf8');
        const parsed = JSON.parse(raw) as Project;
        if (parsed && Array.isArray(parsed.channels) && Array.isArray(parsed.patterns)) {
          const migrated = migrateProject(parsed);
          if (migrated.name === 'Midnight Neon (Demo)') {
            const fresh = createDemoProject();
            this.persistSync(fresh);
            return fresh;
          }
          return migrated;
        }
      }
    } catch (err) {
      console.error('[GravyLoops] Failed to load saved project, using demo:', err);
    }
    const demo = createDemoProject();
    this.persistSync(demo);
    return demo;
  }

  private persistSync(project: Project): void {
    try {
      fs.writeFileSync(CURRENT_PROJECT_PATH, JSON.stringify(project, null, 2), 'utf8');
    } catch (err) {
      console.error('[GravyLoops] Failed to save project:', err);
    }
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.persistSync(this.project);
    }, 300);
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public broadcast(msg: WsServerMessage): void {
    for (const listener of this.listeners) {
      try {
        listener(msg);
      } catch {
        // ignore broken client listeners
      }
    }
  }

  public getInitPayload(): WsServerMessage {
    return {
      type: 'init',
      project: this.project,
      transport: this.transport,
      selection: this.selection,
      activities: this.activities,
      installedSoundFonts: this.listInstalledSoundFonts(),
      installedSamples: this.listInstalledSamples(),
    };
  }

  public commitProject(
    next: Project,
    options?: {
      source?: string;
      action?: string;
      summary?: string;
      highlight?: AiActivity['highlight'];
      origin?: string;
    }
  ): Project {
    const clean = migrateProject(next);
    clean.version = (this.project.version || 0) + 1;
    clean.updatedAt = new Date().toISOString();
    this.project = clean;
    this.scheduleSave();

    let activity: AiActivity | undefined;
    if (options?.summary) {
      activity = {
        id: generateId('act'),
        timestamp: new Date().toISOString(),
        source: options.source || 'AI Agent',
        action: options.action || 'edit',
        summary: options.summary,
        highlight: options.highlight,
      };
      this.activities = [activity, ...this.activities].slice(0, 60);
    }

    this.broadcast({
      type: 'project_updated',
      project: this.project,
      activity,
      origin: options?.origin,
    });

    return this.project;
  }

  public updateTransport(
    patch: Partial<TransportState>,
    command?: 'play' | 'pause' | 'stop' | 'seek'
  ): TransportState {
    this.transport = { ...this.transport, ...patch };
    this.broadcast({
      type: 'transport_updated',
      transport: this.transport,
      command,
    });
    return this.transport;
  }

  public updateSelection(patch: Partial<SelectionContext>): SelectionContext {
    this.selection = {
      ...this.selection,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.broadcast({
      type: 'selection_updated',
      selection: this.selection,
    });
    return this.selection;
  }

  public listProjects(): { name: string; filename: string; updatedAt: string; sizeBytes: number }[] {
    fs.mkdirSync(PROJECTS_DIR, { recursive: true });
    const files = fs.readdirSync(PROJECTS_DIR).filter((f) => /\.(gravy|flux)\.json$/i.test(f));
    return files.map((filename) => {
      const fullPath = path.join(PROJECTS_DIR, filename);
      const stat = fs.statSync(fullPath);
      return {
        name: filename.replace(/\.(gravy|flux)\.json$/i, ''),
        filename,
        updatedAt: stat.mtime.toISOString(),
        sizeBytes: stat.size,
      };
    });
  }

  public saveProjectAs(name: string): string {
    const safeName = name.replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'untitled';
    const filename = `${safeName}.gravy.json`;
    const target = path.join(PROJECTS_DIR, filename);
    fs.writeFileSync(target, JSON.stringify(this.project, null, 2), 'utf8');
    return filename;
  }

  public loadProjectByName(name: string): Project {
    const candidates = [
      name,
      `${name}.gravy.json`,
      `${name}.flux.json`,
    ].map((c) => path.join(PROJECTS_DIR, path.basename(c)));
    const target = candidates.find((p) => fs.existsSync(p));
    if (!target) {
      throw new Error(`Project "${name}" not found in projects/`);
    }
    const parsed = JSON.parse(fs.readFileSync(target, 'utf8')) as Project;
    return this.commitProject(parsed, {
      source: 'System',
      action: 'load_project',
      summary: `Loaded project "${parsed.name}"`,
    });
  }

  public listInstalledSoundFonts(): InstalledSoundFont[] {
    fs.mkdirSync(SOUNDFONTS_DIR, { recursive: true });
    const files = fs.readdirSync(SOUNDFONTS_DIR).filter((f) => /\.(sf2|sf3|dls)$/i.test(f));
    return files.map((filename) => {
      const stat = fs.statSync(path.join(SOUNDFONTS_DIR, filename));
      const catalogMatch = CC0_SOUNDFONT_CATALOG.find(
        (c) => c.filename.toLowerCase() === filename.toLowerCase()
      );
      return {
        filename,
        sizeBytes: stat.size,
        catalogId: catalogMatch?.id,
        name: catalogMatch?.name || filename.replace(/\.(sf2|sf3|dls)$/i, ''),
        license: catalogMatch?.license || 'Local SoundFont',
        cc0Strict: catalogMatch?.cc0Strict ?? false,
      };
    });
  }

  public listInstalledSamples(): InstalledSample[] {
    fs.mkdirSync(SAMPLES_DIR, { recursive: true });
    const files = fs.readdirSync(SAMPLES_DIR).filter((f) => /\.(wav|mp3|ogg|flac|webm)$/i.test(f));
    return files.map((filename) => {
      const stat = fs.statSync(path.join(SAMPLES_DIR, filename));
      return {
        filename,
        sizeBytes: stat.size,
        name: filename.replace(/\.(wav|mp3|ogg|flac|webm)$/i, ''),
      };
    });
  }

  public async downloadCatalogSoundFont(catalogId: string): Promise<InstalledSoundFont> {
    const item = CC0_SOUNDFONT_CATALOG.find((c) => c.id === catalogId);
    if (!item) {
      throw new Error(`Unknown SoundFont catalog id "${catalogId}"`);
    }

    const existingPath = path.join(SOUNDFONTS_DIR, item.filename);
    if (fs.existsSync(existingPath) && fs.statSync(existingPath).size > 1024) {
      const list = this.listInstalledSoundFonts();
      const found = list.find((s) => s.filename === item.filename);
      if (found) return found;
    }

    if (this.activeDownloads.has(catalogId)) {
      throw new Error(`SoundFont "${item.name}" is already downloading`);
    }

    this.activeDownloads.add(catalogId);
    const urls = [item.url, ...(item.fallbackUrls || [])];
    let lastError: Error | null = null;

    try {
      for (const url of urls) {
        try {
          const archiveMatch = /\.(tar\.xz|tar\.bz2|tgz|zip)$/i.exec(url);
          const isArchive = Boolean(archiveMatch);
          const tempPath = path.join(
            SOUNDFONTS_DIR,
            isArchive ? `${catalogId}.download.${archiveMatch![1]}` : `${item.filename}.part`
          );

          const res = await fetch(url, {
            redirect: 'follow',
            headers: { 'User-Agent': 'GravyLoops-Studio/2.0' },
          });
          if (!res.ok || !res.body) {
            throw new Error(`HTTP ${res.status} downloading ${url}`);
          }

          const totalBytes = Number(res.headers.get('content-length') || 0);
          let receivedBytes = 0;
          let lastBroadcast = 0;

          const fileStream = fs.createWriteStream(tempPath);
          const reader = res.body.getReader();

          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                receivedBytes += value.byteLength;
                fileStream.write(Buffer.from(value));
                const now = Date.now();
                if (now - lastBroadcast > 250) {
                  lastBroadcast = now;
                  this.broadcast({
                    type: 'download_progress',
                    catalogId,
                    filename: item.filename,
                    receivedBytes,
                    totalBytes,
                    status: 'downloading',
                  });
                }
              }
            }
          } finally {
            await new Promise<void>((resolve) => fileStream.end(() => resolve()));
          }

          if (isArchive) {
            const extractDir = path.join(SOUNDFONTS_DIR, `_extract_${catalogId}`);
            fs.mkdirSync(extractDir, { recursive: true });
            try {
              await execFileAsync('tar', ['-xf', tempPath, '-C', extractDir]);
              const sf2File = findFirstSf2(extractDir);
              if (!sf2File) {
                throw new Error('Archive extracted but no .sf2/.sf3 file was found inside');
              }
              fs.renameSync(sf2File, existingPath);
            } finally {
              fs.rmSync(extractDir, { recursive: true, force: true });
              fs.rmSync(tempPath, { force: true });
            }
          } else {
            fs.renameSync(tempPath, existingPath);
          }

          const installed = this.listInstalledSoundFonts();
          this.broadcast({
            type: 'download_progress',
            catalogId,
            filename: item.filename,
            receivedBytes,
            totalBytes: totalBytes || receivedBytes,
            status: 'done',
          });
          this.broadcast({
            type: 'soundfonts_updated',
            installedSoundFonts: installed,
          });

          const match = installed.find((s) => s.filename === item.filename);
          if (!match) throw new Error('Downloaded file missing after completion');
          return match;
        } catch (err) {
          lastError = err instanceof Error ? err : new Error(String(err));
        }
      }

      this.broadcast({
        type: 'download_progress',
        catalogId,
        filename: item.filename,
        receivedBytes: 0,
        totalBytes: 0,
        status: 'error',
        error: lastError?.message || 'Download failed',
      });
      throw lastError || new Error('Download failed');
    } finally {
      this.activeDownloads.delete(catalogId);
    }
  }
}

function findFirstSf2(dir: string): string | null {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = findFirstSf2(full);
      if (nested) return nested;
    } else if (/\.(sf2|sf3)$/i.test(entry.name)) {
      return full;
    }
  }
  return null;
}

export const store = new DawStore();
