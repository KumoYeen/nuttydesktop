const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('nd', {
  get: () => ipcRenderer.invoke('discord:get'),
  save: (cfg) => ipcRenderer.invoke('discord:save', cfg),
  open: (url) => ipcRenderer.invoke('open-external', url),
  onStatus: (fn) => ipcRenderer.on('discord:status', (_e, s) => fn(s)),
});
