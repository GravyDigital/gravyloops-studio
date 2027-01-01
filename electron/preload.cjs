const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('gravyDesktop', {
  isElectron: true,
  platform: process.platform,
});
