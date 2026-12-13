// Miniplayer window: receives what's playing from the main window and sends button presses back.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mini', {
  onState: (fn) => ipcRenderer.on('mini:state', (_e, s) => fn(s)),
  act: (a, v) => ipcRenderer.send('mini:act', String(a), v),
});
