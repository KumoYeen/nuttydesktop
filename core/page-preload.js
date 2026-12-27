// Runs before the site loads: applies your themes (so there's no flash of the default look)
// and gives the app's own menu items a way to reach the app. Nothing else is exposed to the page.
const { contextBridge, ipcRenderer, webFrame } = require('electron');
let key = null;
function setCss(css) {
  try { if (key) webFrame.removeInsertedCSS(key); } catch {}
  key = null;
  if (css) { try { key = webFrame.insertCSS(css, { cssOrigin: 'author' }); } catch {} }
}
try { setCss(ipcRenderer.sendSync('styles:current')); } catch {}
ipcRenderer.on('styles:set', (_e, css) => setCss(css));
const ACTIONS = ['menu', 'themes', 'discord', 'updates', 'mini', 'restart'];
contextBridge.exposeInMainWorld('ndApp', {
  menu: (x, y) => ipcRenderer.send('app-menu', x, y),
  action: (name, x, y) => { if (ACTIONS.includes(name)) ipcRenderer.send('app-action', name, x, y); },
  link: (op, data) => ipcRenderer.send('link', String(op), data), // your other devices (main.js, link.js)
});
