// Runs before the site loads: applies your themes (so there's no flash of the default look)
// and gives the injected ⋯ button a way to open the app menu. Nothing else is exposed to the page.
const { contextBridge, ipcRenderer, webFrame } = require('electron');
let key = null;
function setCss(css) {
  try { if (key) webFrame.removeInsertedCSS(key); } catch {}
  key = null;
  if (css) { try { key = webFrame.insertCSS(css, { cssOrigin: 'author' }); } catch {} }
}
try { setCss(ipcRenderer.sendSync('styles:current')); } catch {}
ipcRenderer.on('styles:set', (_e, css) => setCss(css));
contextBridge.exposeInMainWorld('ndApp', { menu: (x, y) => ipcRenderer.send('app-menu', x, y) });
