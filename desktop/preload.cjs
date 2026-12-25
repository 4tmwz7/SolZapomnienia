/** Most dla `src/ui/UpdateController.ts`. Stan wraca do strony przez `window.solUpdate(stan)`. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('SolUpdate', {
  version: () => ipcRenderer.sendSync('update-version'),
  check: () => ipcRenderer.send('update', 'check'),
  download: () => ipcRenderer.send('update', 'download'),
  install: () => ipcRenderer.send('update', 'install'),
});
