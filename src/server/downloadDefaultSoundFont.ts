import { store } from './store.js';

async function main() {
  const ids = process.argv.slice(2);
  const targets =
    ids.length > 0
      ? ids
      : ['musescore-general', 'freepats-ydp-piano', 'freepats-concert-harp', 'freepats-tenor-sax', 'freepats-drawbar-organ', 'freepats-kalimba'];
  for (const id of targets) {
    console.log(`[GravyLoops Studio] Downloading SoundFont "${id}"...`);
    try {
      const installed = await store.downloadCatalogSoundFont(id);
      console.log(`[GravyLoops Studio] Ready: ${installed.filename} (${(installed.sizeBytes / 1024 / 1024).toFixed(2)} MB)`);
    } catch (err) {
      console.error(`[GravyLoops Studio] Failed "${id}":`, err instanceof Error ? err.message : err);
    }
  }
}

main().catch((err) => {
  console.error('[GravyLoops Studio] Download failed:', err);
  process.exit(1);
});
