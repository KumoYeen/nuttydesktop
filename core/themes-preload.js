const { contextBridge, ipcRenderer } = require('electron');
const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('nd', {
  list: call('styles:list'),
  get: call('styles:get'),
  save: call('styles:save'),
  toggle: call('styles:toggle'),
  remove: call('styles:delete'),
  import: call('styles:import'),
  export: call('styles:export'),
  preview: call('styles:preview'),
  openFolder: call('styles:folder'),
  confirm: call('styles:confirm'),
  vars: call('styles:vars'),
  onChanged: (fn) => ipcRenderer.on('styles:changed', () => fn()),
});
