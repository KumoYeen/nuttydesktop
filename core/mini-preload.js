// Miniplayer window: receives what's playing from the main window and sends button presses back.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mini', {
  onState: (fn) => ipcRenderer.on('mini:state', (_e, s) => fn(s)),
  onHover: (fn) => ipcRenderer.on('mini:hover', (_e, on) => fn(!!on)),
  act: (a, v) => ipcRenderer.send('mini:act', String(a), v),
});
