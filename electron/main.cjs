const { app, BrowserWindow, session, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const PORT = Number(process.env.PORT || 4321);
const SERVER_URL = `http://127.0.0.1:${PORT}`;
const IS_DEV = process.env.GRAVYLOOPS_DEV === '1';

let mainWindow = null;

async function isServerHealthy() {
  try {
    const res = await fetch(`${SERVER_URL}/api/health`);
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isServerHealthy()) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

async function startEmbeddedServer() {
  if (await isServerHealthy()) {
    return;
  }

  const isPackaged = app.isPackaged;
  const appRoot = isPackaged ? process.resourcesPath : path.resolve(__dirname, '..');
  const distDir = isPackaged
    ? path.join(process.resourcesPath, 'app.asar', 'dist')
    : path.join(appRoot, 'dist');
  const userProjectsDir = isPackaged
    ? path.join(app.getPath('userData'), 'projects')
    : path.join(appRoot, 'projects');
  const userSamplesDir = isPackaged
    ? path.join(app.getPath('userData'), 'samples')
    : path.join(appRoot, 'samples');
  const soundfontsDir = isPackaged
    ? path.join(app.getPath('userData'), 'soundfonts')
    : path.join(appRoot, 'soundfonts');

  fs.mkdirSync(userProjectsDir, { recursive: true });
  fs.mkdirSync(userSamplesDir, { recursive: true });
  fs.mkdirSync(soundfontsDir, { recursive: true });

  // Copy bundled starter projects into userData on first run
  if (isPackaged) {
    const bundledProjects = path.join(process.resourcesPath, 'projects');
    if (fs.existsSync(bundledProjects)) {
      for (const f of fs.readdirSync(bundledProjects)) {
        const dst = path.join(userProjectsDir, f);
        if (!fs.existsSync(dst)) {
          fs.copyFileSync(path.join(bundledProjects, f), dst);
        }
      }
    }
  }

  process.env.PORT = String(PORT);
  process.env.GRAVYLOOPS_DIST_DIR = distDir;
  process.env.GRAVYLOOPS_PROJECTS_DIR = userProjectsDir;
  process.env.GRAVYLOOPS_SOUNDFONTS_DIR = soundfontsDir;
  process.env.GRAVYLOOPS_SAMPLES_DIR = userSamplesDir;

  const serverBundlePath = isPackaged
    ? path.join(process.resourcesPath, 'app.asar', 'dist-electron', 'server.mjs')
    : path.join(appRoot, 'dist-electron', 'server.mjs');

  if (!fs.existsSync(serverBundlePath)) {
    throw new Error(`Bundled server not found at ${serverBundlePath}. Run "npm run build:electron-server" first.`);
  }

  await import(pathToFileURL(serverBundlePath).href);
  const ok = await waitForServer(15000);
  if (!ok) {
    throw new Error('Embedded GravyLoops server did not become healthy in time.');
  }
}

async function createWindow() {
  // Auto-grant Microphone, Web MIDI, and Audio permissions for studio workflow
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = ['media', 'audioCapture', 'midi', 'midiSysex', 'clipboard-sanitized-write'];
    callback(allowed.includes(permission));
  });

  const iconPath = path.resolve(__dirname, '..', 'build', 'icon.png');

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 820,
    minHeight: 580,
    title: 'GravyLoops Studio',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#111215',
    show: false,
    autoHideMenuBar: true,
    // Modern Antigravity-style frameless shell with integrated dark native controls
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#1b1d23',
      symbolColor: '#cfd4de',
      height: 44,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // Keep zero-lag Web Audio scheduler alive even if unfocused!
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  const targetUrl = IS_DEV ? 'http://localhost:5173' : SERVER_URL;
  await mainWindow.loadURL(targetUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Ensure Web Audio can play smoothly & disable hardware throttling
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

app.whenReady().then(async () => {
  try {
    await startEmbeddedServer();
    await createWindow();
  } catch (err) {
    console.error('[GravyLoops Desktop] Startup failed:', err);
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
