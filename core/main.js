// Nutty Audiobooks desktop: an unofficial, personal desktop window for https://nutty-audiobooks.app
// It loads the real site (your account, Premium, downloads and read-along all come from the site itself).
const { app, BrowserWindow, Menu, Tray, shell, nativeImage, nativeTheme, session, ipcMain, dialog, screen, net, powerMonitor } = require('electron');
const { DeviceLink } = require('./link');
const { DiscordPresence } = require('./discord');
const os = require('os');
const path = require('path');
const fs = require('fs');

const SITE = process.env.NUTTY_URL || 'https://nutty-audiobooks.app';
const IS_MAC = process.platform === 'darwin';
const START = SITE + '/home';
const SITE_HOST = new URL(SITE).hostname;

// Hosts allowed to open inside the app window (the site itself plus common sign-in / checkout pages).
// Anything else opens in your normal browser.
const INSIDE = [SITE_HOST, 'accounts.google.com', 'discord.com', 'appleid.apple.com', 'checkout.stripe.com', 'billing.stripe.com', 'js.stripe.com', 'hooks.stripe.com', 'www.paypal.com'];
const isInside = (u) => {
  try {
    const { hostname, protocol } = new URL(u);
    if (protocol !== 'https:' && !(protocol === 'http:' && hostname === 'localhost')) return false;
    return INSIDE.some((h) => hostname === h || hostname.endsWith('.' + h));
  } catch { return false; }
};
const isSite = (u) => { try { const h = new URL(u).hostname; return h === SITE_HOST || h.endsWith('.' + SITE_HOST); } catch { return false; } };

// ---------- saved settings ----------
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
let state = { width: 1280, height: 820, maximized: false, lastUrl: START, closeToTray: true, zoom: 0, discord: {} };
const dcfg = () => ({ enabled: false, appId: '', show: 'name', showPaused: false, button: true, ...(state.discord || {}) });
function loadState() { try { state = { ...state, ...JSON.parse(fs.readFileSync(stateFile(), 'utf8')) }; } catch {} }
let saveTimer;
function saveState() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { fs.writeFileSync(stateFile(), JSON.stringify(state)); } catch {} }, 400); }

let win = null, tray = null, quitting = false, playing = false, poller = null, presenceTimer = null;
const ICON = path.join(__dirname, 'assets', 'icon.png');
const img = (n) => nativeImage.createFromPath(path.join(__dirname, 'assets', n));

// ---------- only one copy of the app ----------
if (!app.requestSingleInstanceLock()) { app.quit(); }
else app.on('second-instance', (_e, argv) => { if (!voiceCommand(argv)) showWindow(); });

const AUMID = 'app.nutty-audiobooks.desktop';
app.setAppUserModelId(AUMID);

// Windows only keeps an app's notifications in the notification centre (and lists the app under
// Settings > System > Notifications) when a Start-menu shortcut carries the same app ID. The app
// ships as a plain folder with no installer, so it adds that shortcut itself, and repoints it if the
// folder has moved.
function ensureStartMenuShortcut() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  try {
    const dir = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    const lnk = path.join(dir, 'Nutty Audiobooks.lnk');
    const want = { target: process.execPath, cwd: path.dirname(process.execPath), appUserModelId: AUMID, icon: process.execPath, iconIndex: 0, description: 'Nutty Audiobooks' };
    let cur = null;
    if (fs.existsSync(lnk)) { try { cur = shell.readShortcutLink(lnk); } catch { cur = null; } }
    if (cur && cur.target && cur.target.toLowerCase() === want.target.toLowerCase() && cur.appUserModelId === AUMID) return;
    fs.mkdirSync(dir, { recursive: true });
    shell.writeShortcutLink(lnk, fs.existsSync(lnk) ? 'replace' : 'create', want);
  } catch (e) { console.error('start menu shortcut', e); }
}
app.whenReady().then(ensureStartMenuShortcut);

function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show(); if (pendingMaximize) { pendingMaximize = false; win.maximize(); } win.focus();
}

// ---------- running in the background ----------
// Closing the window keeps the app (and whatever is playing) running in the tray, like Discord and
// Spotify; Quit in the tray menu really closes it. It can also start when you sign in, straight into the tray.
const BG_FLAG = '--background';
let startHidden = process.argv.includes(BG_FLAG), pendingMaximize = false;
const LOGIN_OK = process.platform === 'win32' || IS_MAC;
const loginOpts = () => (IS_MAC ? {} : { path: process.execPath, args: [BG_FLAG] });
function loginOn() { try { return !!app.getLoginItemSettings(loginOpts()).openAtLogin; } catch { return false; } }
function setLogin(on) {
  try { app.setLoginItemSettings({ ...loginOpts(), openAtLogin: !!on }); } catch {}
  state.openAtLogin = !!on; saveState(); buildTray();
}
const loginLabel = IS_MAC ? 'Open at login' : 'Start with Windows (in the tray)';
const loginItem = () => (LOGIN_OK ? [{ label: loginLabel, type: 'checkbox', checked: loginOn(), click: (m) => setLogin(m.checked) }] : []);
const trayItem = () => ({ label: IS_MAC ? 'Keep running when I close the window' : 'Keep running in the tray when I close the window', type: 'checkbox', checked: state.closeToTray, click: (m) => { state.closeToTray = m.checked; saveState(); buildTray(); } });
// restarting for an update always brings the window back, even if the app was started in the tray
function restartApp() { app.relaunch({ args: process.argv.slice(1).filter((a) => a !== BG_FLAG) }); app.exit(0); }

// Small helpers run inside the page to control whatever audio element the site's player uses.
const mediaJS = {
  toggle: `(()=>{const a=[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc);if(!a)return null;a.paused?a.play():a.pause();return !a.paused})()`,
  back: `(()=>{const a=[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc);if(a)a.currentTime=Math.max(0,a.currentTime-10)})()`,
  fwd: `(()=>{const a=[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc);if(a)a.currentTime=a.currentTime+10})()`,
  status: `(()=>{try{window.__nd&&window.__nd.apply&&window.__nd.apply()}catch(e){}const a=[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc);return {has:!!a,playing:!!a&&!a.paused,h:window.__nd&&window.__nd.h,sx:window.__nd&&window.__nd.sx}})()`,
};
const run = (js) => (win && !win.isDestroyed() ? win.webContents.executeJavaScript(js, true).catch(() => null) : Promise.resolve(null));

// ---------- Spotify-style title bar ----------
// The Windows title bar is hidden; the site's own top bar becomes the draggable bar and the
// minimise / maximise / close buttons are drawn into its right end.
// LIVE_DIR is where the page code, themes and small windows are read from. It starts as this
// version's folder and moves to a newer one when an update can be applied without restarting.
let LIVE_DIR = __dirname;
let liveVersion = global.__ndBoot ? global.__ndBoot.version : require('./package.json').version;
let BAR_CSS = '', BAR_JS = '';
function loadPageCode() {
  BAR_CSS = fs.readFileSync(path.join(LIVE_DIR, 'page', 'nd.css'), 'utf8');
  BAR_JS = `window.__ndGapFallback=${process.platform === 'win32' ? 140 : 0};window.__ndCodeVer=${JSON.stringify(liveVersion)};` + fs.readFileSync(path.join(LIVE_DIR, 'page', 'nd.js'), 'utf8');
}
loadPageCode();
let barH = 0, barColor = '#000000';
// Window buttons: see-through by default, so Nutty's glass top bar shows behind them.
// 'Solid' paints them the bar's sampled colour instead (fallback if see-through ever looks wrong).
const solidButtons = () => state.buttonsStyle === 'solid';
function applyOverlay() { if (IS_MAC) return; try { win.setTitleBarOverlay({ color: solidButtons() ? barColor : '#00000000', symbolColor: '#e4e4e7', height: barH || 58 }); } catch {} }
function setBarHeight(h) {
  h = Math.max(32, Math.min(90, Math.round(h || 0)));
  if (!win || h === barH) return;
  barH = h; applyOverlay();
}
// paint the button area the same colour as the site's bar right next to it
let sampling = false;
async function matchBarColor(sx) {
  if (!solidButtons()) return;
  if (!win || win.isDestroyed() || sx == null || sampling || !win.isVisible() || win.isMinimized()) return;
  sampling = true;
  try {
    const im = await win.webContents.capturePage({ x: Math.round(sx), y: 3, width: 1, height: 1 });
    const b = im.toBitmap();
    if (b.length >= 4) {
      const hex = '#' + [b[2], b[1], b[0]].map((v) => v.toString(16).padStart(2, '0')).join('');
      if (hex !== barColor) { barColor = hex; applyOverlay(); }
    }
  } catch {} finally { sampling = false; }
}
let barCssKey = null;
function fitTitleBar() {
  if (!win || win.isDestroyed()) return;
  if (!barCssKey) { barCssKey = 'pending'; win.webContents.insertCSS(BAR_CSS).then((k) => { barCssKey = k; }).catch(() => { barCssKey = null; }); }
  if (IS_MAC) run("document.documentElement.classList.add('nd-mac')");
  run(BAR_JS).then((r) => { if (r) { setBarHeight(r.h - 1); matchBarColor(r.sx); } run(`window.__nd&&window.__nd.setWbw(${state.wbw !== false});if(window.__nd)window.__nd.appVersion=${JSON.stringify(liveVersion)};try{window.__nd&&window.__nd.apply&&window.__nd.apply()}catch(e){}`).then(noteUpdateReady); });
}

// ---------- taskbar thumbnail buttons (like Spotify's) ----------
function updateThumbar(has) {
  if (!win || process.platform !== 'win32') return;
  if (!has) { win.setThumbarButtons([]); return; }
  win.setThumbarButtons([
    { tooltip: 'Back 10 seconds', icon: img('back10.png'), click: () => run(mediaJS.back) },
    { tooltip: playing ? 'Pause' : 'Play', icon: img(playing ? 'pause.png' : 'play.png'), click: () => run(mediaJS.toggle).then(pollStatus) },
    { tooltip: 'Forward 10 seconds', icon: img('fwd10.png'), click: () => run(mediaJS.fwd) },
  ]);
}
let lastSig = '';
async function pollStatus() {
  const s = await run(mediaJS.status);
  if (!s) return;
  playing = s.playing;
  if (s.h) setBarHeight(s.h - 1);
  matchBarColor(s.sx);
  const sig = s.has + ':' + s.playing;
  if (sig !== lastSig) { lastSig = sig; updateThumbar(s.has); buildTray(); }
}

// ---------- Discord Rich Presence ----------
// Reads what the site's player is showing (book, part, current chapter, chapter ticks on the seek bar)
const NOW_JS = `(()=>{const a=[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc);if(!a)return null;
const md=navigator.mediaSession&&navigator.mediaSession.metadata;
const tEl=document.querySelector('.nk-bar__title'),sEl=document.querySelector('.nk-bar__sub');
const part=((tEl&&tEl.textContent)||(md&&md.title)||'').trim();
const book=((md&&md.album)||'').trim();
let chapter=sEl?sEl.textContent.trim():'';if(chapter===book||chapter===part)chapter='';
const d=Number.isFinite(a.duration)?a.duration:0,t=a.currentTime||0;
let ticks=[...document.querySelectorAll('.nk-bar .nk-scrub__tick')];if(!ticks.length)ticks=[...document.querySelectorAll('.nk-scrub__tick')];
const marks=[...new Set(ticks.map(e=>parseFloat(e.style.left)/100*d))].filter(x=>x>0&&x<d).sort((x,y)=>x-y);
let cs=0,ce=d;for(const x of marks){if(x<=t+0.5)cs=x;else{ce=x;break}}
let art=null;if(md&&md.artwork){const l=[...md.artwork].filter(x=>x.src&&x.src.length<=256&&/^https:/.test(x.src)).sort((x,y)=>(parseInt(y.sizes)||0)-(parseInt(x.sizes)||0));art=l.length?l[0].src:null}
return {book,part,chapter,t,d,cs,ce,hasMarks:marks.length>0,rate:a.playbackRate||1,playing:!a.paused&&!a.ended,preview:/\\(preview\\)/i.test(part),art,link:(tEl&&tEl.href)||'',href:tEl&&tEl.href?tEl.href:location.href}})()`;
let discordStatus = 'off', settingsWin = null;
const presence = new DiscordPresence((st) => { discordStatus = st; if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('discord:status', st); buildTray(); });
const clip = (s, n = 128) => { s = String(s || '').trim(); if (s.length > n) s = s.slice(0, n - 1) + '…'; return s.length >= 2 ? s : (s ? s + ' ' : undefined); };
let pausedSince = 0, lastSend = 0, lastKey = '', lastExpect = null, sendTimer = null;
function buildActivity(n) {
  const c = dcfg();
  if (!n || !n.part) return null;
  if (!n.playing) { pausedSince = pausedSince || Date.now(); if (!c.showPaused || Date.now() - pausedSince > 10 * 60000) return null; }
  else pausedSince = 0;
  const book = n.book || n.part;
  const act = {
    type: 2, // "Listening to"
    status_display_type: c.show === 'book' ? 2 : 0,
    details: clip(book),
    state: clip((n.playing ? '' : 'Paused · ') + (n.chapter || (n.book ? n.part : ''))) ,
    assets: {},
    instance: false,
  };
  if (!act.state) delete act.state;
  if (n.art) { act.assets.large_image = n.art; act.assets.large_text = clip(n.part); }
  else { act.assets.large_text = clip(n.part); }
  if (n.playing && n.d > 0) {
    const rate = n.rate || 1, now = Date.now();
    const start = n.hasMarks ? n.cs : 0, end = n.hasMarks ? n.ce : n.d;
    act.timestamps = { start: Math.round(now - ((n.t - start) / rate) * 1000), end: Math.round(now + ((end - n.t) / rate) * 1000) };
  }
  if (c.button && /^https:\/\//.test(n.href || '') && !n.preview) act.buttons = [{ label: 'Listen on Nutty Audiobooks', url: n.href.slice(0, 512) }];
  return act;
}
async function presenceTick() {
  const c = dcfg();
  if (!c.enabled || !c.appId) { if (discordStatus !== 'off' && discordStatus !== 'no-id') presence.stop(); return; }
  presence.start(c.appId);
  const n = await run(NOW_JS);
  const act = buildActivity(n);
  // only resend when something meaningful changed (Discord allows ~5 updates per 20 seconds)
  const key = act ? JSON.stringify([act.details, act.state, act.assets, act.status_display_type, !!act.timestamps, act.buttons]) : 'none';
  let drift = false;
  if (act && act.timestamps && lastExpect) drift = Math.abs(act.timestamps.end - lastExpect) > 4000;
  if (key === lastKey && !drift) return;
  const wait = Math.max(0, 5000 - (Date.now() - lastSend));
  clearTimeout(sendTimer);
  sendTimer = setTimeout(() => {
    lastSend = Date.now(); lastKey = key; lastExpect = act && act.timestamps ? act.timestamps.end : null;
    presence.set(act);
  }, wait);
}
// ---------- your place in each book ----------
// Kept in places.json on this computer only, so other programs here can tell you which chapter you're on.
const placesFile = () => path.join(app.getPath('userData'), 'places.json');
let places = null, placeKey = '', placeTimer = null;
const loadPlaces = () => { if (!places) { try { places = JSON.parse(fs.readFileSync(placesFile(), 'utf8')).books; } catch {} places = places || {}; } return places; };
function writePlaces(nowPlaying) {
  // "can" tells other programs which voice commands (below) this version understands
  fs.writeFileSync(placesFile() + '.tmp', JSON.stringify({ v: 1, can: ['play', 'pause'], playing: nowPlaying || null, books: loadPlaces() }));
  fs.renameSync(placesFile() + '.tmp', placesFile());
}
async function savePlace() {
  const n = await run(NOW_JS);
  if (!n || !n.part || n.preview) return;
  const key = JSON.stringify([n.book, n.part, n.chapter, n.playing, n.link, Math.floor(n.t / 30)]);
  if (key === placeKey) return;
  loadPlaces();
  const book = n.book || n.part, before = places[book];
  // opening a book without playing it doesn't make it the last one you listened to
  places[book] = { part: n.part, chapter: n.chapter, t: Math.round(n.t), d: Math.round(n.d), at: n.playing || !before ? Date.now() : before.at, link: isSite(n.link) ? n.link : (before && before.link) || '' };
  const names = Object.keys(places).sort((x, y) => places[y].at - places[x].at);
  for (const old of names.slice(300)) delete places[old];
  try {
    writePlaces(n.playing ? book : null);
    placeKey = key;
  } catch {} // tried again next time
}

// ---------- voice commands ----------
// Another program on this computer (a voice assistant) can start the app again with
//   --play=<book, as named in places.json, encoded like a web address>   or   --play= for the last one   or   --pause
// It continues the book where you left off, and the window stays as it is.
let voiceTurn = 0;
function voiceCommand(argv) {
  const flag = (argv || []).find((a) => /^--play(=|$)|^--pause$/.test(a));
  if (!flag) return false;
  const turn = ++voiceTurn;
  if (flag === '--pause') {
    run(`(()=>{for(const m of document.querySelectorAll('audio,video'))if(!m.paused)m.pause()})()`).then(savePlace);
    return true;
  }
  const all = loadPlaces();
  let title = ''; try { title = decodeURIComponent(flag.slice(7)); } catch {}
  if (!title) title = Object.keys(all).sort((x, y) => all[y].at - all[x].at)[0] || '';
  const place = Object.prototype.hasOwnProperty.call(all, title) ? all[title] : null;
  if (!place) return true; // only books you've played in the app
  const link = isSite(place.link) ? place.link : '';
  const attempt = async (left) => {
    if (turn !== voiceTurn || left <= 0) return;
    let done = false;
    const n = await run(NOW_JS);
    // without a link, it can only continue the book that is already open
    if (link || (n && (n.book || n.part) === title)) done = await run(`(window.__nd&&window.__nd.siriPlay)?window.__nd.siriPlay(${JSON.stringify(link)},${JSON.stringify(title)}):false`);
    if (done === true) { setTimeout(savePlace, 1500); return; }
    setTimeout(() => attempt(left - 1), 1000);
  };
  attempt(40); // the app or the book's page may still be loading
  return true;
}
// ---------- your other devices ----------
// Shows what's playing on your linked iPhone or computer and moves playback between them. link.js carries
// the (encrypted) messages; page/nd.js decides what to send and show.
let link = null;
function startLink() {
  link = new DeviceLink({
    fetch: (u, o) => net.fetch(u, o), cfg: state.link, name: os.hostname().replace(/\.local$/i, '').slice(0, 40) || 'Computer',
    save: (cfg) => { state.link = cfg; saveState(); },
    toPage: (ev) => { if (win && !win.isDestroyed() && isSite(win.webContents.getURL())) run(`window.__nd&&window.__nd.linkIn&&window.__nd.linkIn(${JSON.stringify(ev)});0`); },
  });
  powerMonitor.on('resume', () => link.wake());
}
ipcMain.on('link', (e, op, data) => { if (link && win && e.sender === win.webContents && e.senderFrame === e.sender.mainFrame && isSite(e.sender.getURL())) link.act(op, data); });
// quitting while a book plays: tell the other devices it stopped (or they'd show it as playing for a while)
let linkBye = false;
app.on('before-quit', (e) => {
  const st = link && link.lastSent; if (linkBye || !st || !st.s || !st.s.playing) return;
  linkBye = true; e.preventDefault();
  const t = st.s.t + ((Date.now() - st.at) / 1000) * (st.s.rate || 1);
  Promise.race([link.send({ k: 'state', s: { ...st.s, t: Math.min(t, st.s.d || t), playing: false } }), new Promise((f) => setTimeout(f, 1500))]).finally(() => app.quit());
});
function openDiscordSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) { settingsWin.show(); settingsWin.focus(); return; }
  settingsWin = new BrowserWindow({
    width: 520, height: 690, useContentSize: true, resizable: false, minimizable: false, maximizable: false, parent: win || undefined,
    title: 'Discord status', backgroundColor: '#0b0b0c', icon: ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'settings-preload.js'), contextIsolation: true, sandbox: true },
  });
  settingsWin.setMenu(null);
  settingsWin.loadFile(path.join(LIVE_DIR, 'settings.html'));
  settingsWin.on('closed', () => { settingsWin = null; });
}
ipcMain.handle('discord:get', () => ({ ...dcfg(), status: discordStatus }));
ipcMain.handle('discord:save', (_e, cfg) => {
  state.discord = { ...dcfg(), ...cfg }; saveState();
  lastKey = ''; // force a fresh update
  if (!state.discord.enabled) presence.stop(); else if (!state.discord.appId) { presence.stop(); presence.setStatus('no-id'); } else presence.start(state.discord.appId);
  presenceTick(); buildTray();
  return discordStatus;
});
ipcMain.handle('open-external', (_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });

// ---------- themes (user styles, like the Stylus extension) ----------
const BUILTIN_STYLES = [
  { id: 'builtin:almond-logo', name: 'Almond logo', defaultOn: true, css: () => {
    let uri = ''; try { uri = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'assets', 'icon-128.png')).toString('base64'); } catch {}
    return uri ? `/* Replaces Nutty's logo with the app's almond icon */\nimg[src$="/almond.png"], img[src*="/almond.png?"], .nk-sidebar__logo {\n  content: url("${uri}");\n  object-fit: contain;\n  border-radius: 22%;\n}\n` : '';
  } },
  { id: 'builtin:spotify-style', name: 'Spotify-style', get file() { return path.join(LIVE_DIR, 'themes', 'spotify-style.css'); } },
  { id: 'builtin:translucent', name: 'Translucent (Windows 11)', get file() { return path.join(LIVE_DIR, 'themes', 'translucent.css'); }, material: true },
];
const stylesDir = () => path.join(app.getPath('userData'), 'styles');
function sState() {
  if (!state.styles) state.styles = { user: [], enabled: {} };
  state.styles.user = state.styles.user || []; state.styles.enabled = state.styles.enabled || {};
  // built-in styles added in an update start in their default state once
  state.styles.seen = state.styles.seen || [];
  for (const b of BUILTIN_STYLES) if (!state.styles.seen.includes(b.id)) { state.styles.seen.push(b.id); if (b.defaultOn) state.styles.enabled[b.id] = true; }
  return state.styles;
}
function allStyles() {
  const s = sState();
  return [
    ...BUILTIN_STYLES.map((b) => ({ id: b.id, name: b.name, builtin: true, enabled: !!s.enabled[b.id] })),
    ...s.user.map((u) => ({ id: u.id, name: u.name, builtin: false, enabled: !!s.enabled[u.id] })),
  ];
}
const safeId = (id) => /^u[a-z0-9]+$/.test(String(id));
function readCss(id) {
  const b = BUILTIN_STYLES.find((x) => x.id === id);
  if (b && b.css) return b.css();
  try { return fs.readFileSync(b ? b.file : path.join(stylesDir(), (safeId(id) ? id : 'x') + '.css'), 'utf8'); } catch { return ''; }
}
// Stylus/Stylish exports wrap rules in @-moz-document, which Chromium ignores: unwrap them
function unwrapMoz(css) {
  let out = '', i = 0; const re = /@-moz-document[^{]*\{/g; let m;
  while ((m = re.exec(css))) {
    out += css.slice(i, m.index);
    let depth = 1, j = re.lastIndex;
    while (j < css.length && depth) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
    out += css.slice(re.lastIndex, j - 1); i = j; re.lastIndex = j;
  }
  return out + css.slice(i);
}
let previewOverride = null, themesWin = null;
function combinedCss() {
  let out = '';
  for (const st of allStyles()) {
    const css = previewOverride && previewOverride.id === st.id ? previewOverride.css : (st.enabled ? readCss(st.id) : '');
    if (css && css.trim()) out += `\n/* ${st.name.replace(/\*\//g, '')} */\n` + unwrapMoz(css);
  }
  return out;
}
// Windows 11 acrylic / mica backdrop behind the page, used by the Translucent theme
function applyBackdrop() {
  if (!win || win.isDestroyed()) return;
  const on = allStyles().some((st) => st.enabled && BUILTIN_STYLES.find((b) => b.id === st.id && b.material));
  if (IS_MAC) { try { win.setVibrancy(on ? 'under-window' : null); win.setBackgroundColor(on ? '#00000000' : '#000000'); } catch {} return; }
  if (process.platform !== 'win32' || typeof win.setBackgroundMaterial !== 'function') return;
  try {
    win.setBackgroundMaterial(on ? (state.backdrop === 'mica' ? 'mica' : 'acrylic') : 'none');
    win.setBackgroundColor(on ? '#00000000' : '#000000');
  } catch {}
}
function pushStyles() {
  if (win && !win.isDestroyed()) { applyBackdrop(); win.webContents.send('styles:set', combinedCss()); setTimeout(fitTitleBar, 250); }
}
function stylesChanged() { saveState(); pushStyles(); if (themesWin && !themesWin.isDestroyed()) themesWin.webContents.send('styles:changed'); buildTray(); }
function setStyleOn(id, on) { sState().enabled[id] = !!on; stylesChanged(); }
function openThemes() {
  if (themesWin && !themesWin.isDestroyed()) { themesWin.show(); themesWin.focus(); return; }
  themesWin = new BrowserWindow({
    width: 1000, height: 700, minWidth: 760, minHeight: 520, title: 'Themes', backgroundColor: '#0b0b0c', icon: ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'themes-preload.js'), contextIsolation: true, sandbox: true },
  });
  themesWin.setMenu(null);
  themesWin.loadFile(path.join(LIVE_DIR, 'themes.html'));
  themesWin.on('closed', () => { themesWin = null; if (previewOverride) { previewOverride = null; pushStyles(); } });
}
ipcMain.on('styles:current', (e) => { e.returnValue = win && e.sender === win.webContents ? combinedCss() : ''; });
const fromThemes = (e) => themesWin && !themesWin.isDestroyed() && e.sender === themesWin.webContents;
ipcMain.handle('styles:list', (e) => (fromThemes(e) ? allStyles() : []));
ipcMain.handle('styles:get', (e, id) => {
  if (!fromThemes(e)) return null;
  const st = allStyles().find((x) => x.id === id); if (!st) return null;
  return { ...st, css: readCss(id) };
});
ipcMain.handle('styles:save', (e, { id, name, css, enabled }) => {
  if (!fromThemes(e)) return null;
  const s = sState(); fs.mkdirSync(stylesDir(), { recursive: true });
  name = String(name || 'Untitled style').slice(0, 80);
  let u = id && s.user.find((x) => x.id === id);
  if (!u) { u = { id: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name }; s.user.push(u); if (enabled !== undefined) s.enabled[u.id] = !!enabled; }
  u.name = name;
  fs.writeFileSync(path.join(stylesDir(), u.id + '.css'), String(css || ''), 'utf8');
  stylesChanged();
  return { id: u.id, name: u.name };
});
ipcMain.handle('styles:toggle', (e, id, on) => { if (!fromThemes(e)) return []; setStyleOn(id, on); return allStyles(); });
ipcMain.handle('styles:delete', (e, id) => {
  if (!fromThemes(e) || !safeId(id)) return false;
  const s = sState(); s.user = s.user.filter((x) => x.id !== id); delete s.enabled[id];
  try { fs.unlinkSync(path.join(stylesDir(), id + '.css')); } catch {}
  stylesChanged(); return true;
});
ipcMain.handle('styles:import', async (e) => {
  if (!fromThemes(e)) return [];
  const r = await dialog.showOpenDialog(themesWin, { title: 'Import styles', properties: ['openFile', 'multiSelections'], filters: [{ name: 'CSS styles', extensions: ['css', 'user.css'] }, { name: 'All files', extensions: ['*'] }] });
  if (r.canceled) return [];
  const s = sState(), ids = []; fs.mkdirSync(stylesDir(), { recursive: true });
  for (const f of r.filePaths) {
    let css = ''; try { css = fs.readFileSync(f, 'utf8'); } catch { continue; }
    const nm = (css.match(/@name\s+([^\r\n]+)/) || [])[1] || path.basename(f).replace(/(\.user)?\.css$/i, '');
    const id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    fs.writeFileSync(path.join(stylesDir(), id + '.css'), css, 'utf8');
    s.user.push({ id, name: nm.trim().slice(0, 80) }); s.enabled[id] = true; ids.push(id);
  }
  stylesChanged(); return ids;
});
ipcMain.handle('styles:export', async (e, id, css, name) => {
  if (!fromThemes(e)) return false;
  const r = await dialog.showSaveDialog(themesWin, { title: 'Export style', defaultPath: String(name || 'style').replace(/[^\w .-]+/g, '').trim() + '.css', filters: [{ name: 'CSS', extensions: ['css'] }] });
  if (r.canceled || !r.filePath) return false;
  try { fs.writeFileSync(r.filePath, String(css || ''), 'utf8'); return true; } catch { return false; }
});
ipcMain.handle('styles:preview', (e, p) => {
  if (!fromThemes(e)) return;
  previewOverride = p && p.id ? { id: String(p.id), css: String(p.css || '') } : null;
  pushStyles();
});
ipcMain.handle('styles:folder', (e) => { if (!fromThemes(e)) return; fs.mkdirSync(stylesDir(), { recursive: true }); shell.openPath(stylesDir()); });
ipcMain.handle('styles:confirm', async (e, message) => {
  if (!fromThemes(e)) return false;
  const r = await dialog.showMessageBox(themesWin, { type: 'question', buttons: ['OK', 'Cancel'], defaultId: 1, cancelId: 1, message: String(message).slice(0, 300) });
  return r.response === 0;
});
ipcMain.handle('styles:vars', async (e, names) => {
  if (!fromThemes(e) || !Array.isArray(names)) return [];
  const list = names.filter((n) => /^--[\w-]+$/.test(n)).slice(0, 60);
  return (await run(`(()=>{const c=getComputedStyle(document.documentElement);return ${JSON.stringify(list)}.map(n=>c.getPropertyValue(n).trim())})()`)) || [];
});

// ---------- app menu (the ⋯ button) ----------
function appMenu() {
  const wc = win && win.webContents;
  const zoom = (d) => { if (!wc) return; state.zoom = d === 0 ? 0 : Math.max(-3, Math.min(4, wc.getZoomLevel() + d)); wc.setZoomLevel(state.zoom); saveState(); };
  return Menu.buildFromTemplate([
    ...(pendingUpdate ? [{ label: `Restart to update (${pendingUpdate})`, click: () => restartApp() }, { type: 'separator' }] : []),
    { label: 'Themes', submenu: [
      ...allStyles().map((st) => ({ label: st.name, type: 'checkbox', checked: st.enabled, click: (m) => setStyleOn(st.id, m.checked) })),
      { type: 'separator' },
      { label: 'Manage themes…', accelerator: 'CmdOrCtrl+Shift+T', click: openThemes },
    ] },
    { label: 'Window buttons', submenu: [
      { label: 'See-through (blend with the top bar)', type: 'radio', checked: !solidButtons(), click: () => { state.buttonsStyle = 'clear'; saveState(); applyOverlay(); } },
      { label: 'Solid', type: 'radio', checked: solidButtons(), click: () => { state.buttonsStyle = 'solid'; saveState(); barColor = '#000000'; applyOverlay(); fitTitleBar(); } },
    ] },
    { label: 'Translucent backdrop (Windows 11)', submenu: [
      { label: 'Acrylic (frosted)', type: 'radio', checked: state.backdrop !== 'mica', click: () => { state.backdrop = 'acrylic'; saveState(); applyBackdrop(); } },
      { label: 'Mica (subtle)', type: 'radio', checked: state.backdrop === 'mica', click: () => { state.backdrop = 'mica'; saveState(); applyBackdrop(); } },
      { type: 'separator' },
      { label: 'Used by the "Translucent (Windows 11)" theme', enabled: false },
    ] },
    { label: 'Read-along full window', accelerator: 'F10', click: () => run('window.__nd&&window.__nd.toggleRaFull()') },
    { label: 'Find in read-along', accelerator: 'CmdOrCtrl+F', registerAccelerator: false, click: () => run('window.__nd&&window.__nd.openFind()') },
    { label: 'Miniplayer', accelerator: 'CmdOrCtrl+Shift+M', registerAccelerator: false, click: toggleMini },
    { label: 'Sleep timer', submenu: sleepItems() },
    { label: 'Listening stats', click: () => run('window.__nd&&window.__nd.openStats()') },
    { label: 'Keyboard shortcuts', accelerator: 'CmdOrCtrl+/', registerAccelerator: false, click: () => run('window.__nd&&window.__nd.openShortcuts()') },
    { label: 'Word-by-word read-along highlight', type: 'checkbox', checked: state.wbw !== false, click: (m) => { state.wbw = m.checked; saveState(); run(`window.__nd&&window.__nd.setWbw(${m.checked})`); } },
    { label: 'Side panel width', submenu: [
      { label: 'Normal', click: () => run('window.__nd&&window.__nd.setNpFrac(0)') },
      { label: 'Wide', click: () => run('window.__nd&&window.__nd.setNpFrac(0.45)') },
      { label: 'Extra wide', click: () => run('window.__nd&&window.__nd.setNpFrac(0.62)') },
      { type: 'separator' },
      { label: 'Tip: drag the panel\'s left edge, or double-click it', enabled: false },
    ] },
    { type: 'separator' },
    { label: 'Discord status settings…', accelerator: 'CmdOrCtrl+,', click: openDiscordSettings },
    { label: 'Show on Discord', type: 'checkbox', checked: dcfg().enabled && !!dcfg().appId, click: (m) => { if (!dcfg().appId) { openDiscordSettings(); return; } state.discord = { ...dcfg(), enabled: m.checked }; saveState(); if (!m.checked) presence.stop(); lastKey = ''; presenceTick(); buildTray(); } },
    { type: 'separator' },
    { label: 'Home', accelerator: 'Alt+Home', click: () => win && win.loadURL(START) },
    { label: 'Reload', accelerator: 'F5', click: () => wc && wc.reload() },
    { type: 'separator' },
    { label: 'Zoom in', accelerator: 'CmdOrCtrl+=', click: () => zoom(0.5) },
    { label: 'Zoom out', accelerator: 'CmdOrCtrl+-', click: () => zoom(-0.5) },
    { label: 'Actual size', accelerator: 'CmdOrCtrl+0', click: () => zoom(0) },
    { label: 'Full screen', accelerator: 'F11', click: () => win && win.setFullScreen(!win.isFullScreen()) },
    { type: 'separator' },
    trayItem(),
    ...loginItem(),
    { type: 'separator' },
    { type: 'separator' },
    ...updateMenuItems().filter((i) => !String(i.label).startsWith('Restart to update')),
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]);
}
ipcMain.on('app-action', (e, name, x, y) => {
  if (!win || e.sender !== win.webContents || !(isSite(e.sender.getURL()) || e.sender.getURL().startsWith('file:'))) return;
  if (name === 'menu') appMenu().popup({ window: win, x: Math.round(Number(x) || 0), y: Math.round(Number(y) || 0) });
  else if (name === 'themes') openThemes();
  else if (name === 'discord') openDiscordSettings();
  else if (name === 'updates') checkUpdates(true);
  else if (name === 'mini') toggleMini();
  else if (name === 'restart') { if (pendingUpdate && BOOT) restartApp(); else checkUpdates(true); }
});
ipcMain.on('app-menu', (e, x, y) => {
  if (!win || e.sender !== win.webContents || !(isSite(e.sender.getURL()) || e.sender.getURL().startsWith('file:'))) return;
  appMenu().popup({ window: win, x: Math.round(Number(x) || 0), y: Math.round(Number(y) || 0) });
});

// ---------- updates (handled by boot.js, Discord-style) ----------
const BOOT = global.__ndBoot || null;
let pendingUpdate = null, lastCheckMsg = '';
async function checkUpdates(manual) {
  if (!BOOT) { lastCheckMsg = 'Updates are off in this build'; return; }
  const r = await BOOT.check();
  if (r.state === 'installed' && r.installed && r.installed !== BOOT.version && r.installed !== liveVersion) {
    if (pendingUpdate !== r.installed && !pendingUpdate && hotApply(r.installed)) {
      lastCheckMsg = `Updated to ${r.installed}`;
      if (manual) run(`window.__nd&&window.__nd.toast&&window.__nd.toast(${JSON.stringify(`Updated to ${r.installed}. No restart needed.`)})`);
      buildTray();
      return;
    }
    if (pendingUpdate !== r.installed) {
      pendingUpdate = r.installed;
      noteUpdateReady();
      // only pop up on the desktop when you're not looking at the app
      if (!win || !win.isVisible() || !win.isFocused()) BOOT.notify('Update ready', `Nutty Audiobooks ${r.installed} is ready. Click to restart now, or it'll apply next time you open the app.`, () => restartApp());
    }
    lastCheckMsg = `Version ${r.installed} is ready`;
  } else if (r.state === 'full-download-needed') {
    lastCheckMsg = `Version ${r.latest} needs a full download`;
    if (manual && r.page) shell.openExternal(r.page);
  } else if (r.state === 'up-to-date') lastCheckMsg = 'You have the latest version';
  else if (r.state === 'not-configured') lastCheckMsg = 'No update source set';
  else if (r.state === 'error') lastCheckMsg = "Couldn't check for updates";
  if (manual && BOOT && !pendingUpdate) {
    if (win && win.isVisible()) run(`window.__nd&&window.__nd.toast&&window.__nd.toast(${JSON.stringify(lastCheckMsg)})`);
    else BOOT.notify('Nutty Audiobooks', lastCheckMsg);
  }
  buildTray();
}
// "Update ready" goes into Nutty's own notifications panel (see page/nd.js)
// ---------- updates that don't need a restart ----------
// Most updates only change what's drawn inside the page (page/nd.js, page/nd.css), the themes or the
// small windows. Those are switched over live: the new page code takes over from the old one and the
// book keeps playing. Anything else (this file, the preloads, Discord) still needs a restart.
const HOT_FILES = /^(page\/|themes\/|assets\/|mini\.(html|css|js)$|settings\.(html|js)$|themes\.(html|js)$|offline\.html$)/;
function listFiles(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listFiles(dir, rel)); else out.push(rel);
  }
  return out;
}
function changedFiles(a, b) {
  const files = new Set([...listFiles(a), ...listFiles(b)]), out = [];
  for (const rel of files) {
    let x = null, y = null;
    try { x = fs.readFileSync(path.join(a, rel)); } catch {}
    try { y = fs.readFileSync(path.join(b, rel)); } catch {}
    if (!x || !y || !x.equals(y)) out.push(rel);
  }
  return out;
}
function hotApply(version) {
  try {
    const dir = path.join(app.getPath('userData'), 'updates', version);
    if (!fs.existsSync(path.join(dir, 'package.json'))) return false;
    const changed = changedFiles(LIVE_DIR, dir);
    const ok = changed.every((rel) => {
      if (HOT_FILES.test(rel)) return true;
      if (rel === 'package.json') { // fine if only the version number moved
        try { const x = JSON.parse(fs.readFileSync(path.join(LIVE_DIR, rel), 'utf8')), y = JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8')); delete x.version; delete y.version; return JSON.stringify(x) === JSON.stringify(y); } catch { return false; }
      }
      return false;
    });
    if (!ok) return false;
    LIVE_DIR = dir; liveVersion = version;
    loadPageCode();
    if (win && !win.isDestroyed()) {
      const k = barCssKey; barCssKey = null;
      if (k && k !== 'pending') win.webContents.removeInsertedCSS(k).catch(() => {});
      fitTitleBar(); // the page code then posts a "Desktop app updated" note itself
    }
    if (changed.some((r) => r.startsWith('themes/'))) pushStyles();
    const reloadIf = (w, re) => { if (w && !w.isDestroyed() && changed.some((r) => re.test(r))) w.webContents.reload(); };
    reloadIf(miniWin, /^mini\./); reloadIf(settingsWin, /^settings\./); reloadIf(themesWin, /^themes\.(html|js)$/);
    return true;
  } catch (e) { console.error('hot update', e); return false; }
}
function noteUpdateReady() {
  if (!pendingUpdate) return;
  const n = { id: 'update-ready', ver: pendingUpdate, title: `Update ready: version ${pendingUpdate}`, text: "Click to restart and finish updating, or it'll apply next time you open the app.", act: 'restart' };
  run(`window.__nd&&window.__nd.notes&&window.__nd.notes.add(${JSON.stringify(n)})`);
}
function updateMenuItems() {
  const items = [];
  if (pendingUpdate) items.push({ label: `Restart to update (${pendingUpdate})`, click: () => restartApp() });
  items.push({ label: 'Check for updates', click: () => checkUpdates(true) });
  items.push({ label: `Version ${liveVersion}${lastCheckMsg ? ' · ' + lastCheckMsg : ''}`, enabled: false });
  return items;
}
if (BOOT) {
  app.whenReady().then(() => {
    const st = BOOT.status;
    setTimeout(() => checkUpdates(false), 60 * 1000);
    setInterval(() => checkUpdates(false), 60 * 60 * 1000);
  });
}

// ---------- miniplayer (like Spotify's) ----------
// A small always-on-top window. It reads what's playing from the main window a few times a second
// and sends its button presses back; the site itself keeps doing all the playing.
let miniWin = null, miniTimer = null, miniHoverTimer = null, miniHover = null;
const NOWSTATE_JS = `(()=>{try{return window.__nd&&window.__nd.nowState?window.__nd.nowState():{has:false}}catch(e){return {has:false}}})()`;
async function pushMini() {
  if (!miniWin || miniWin.isDestroyed()) return;
  const st = (await run(NOWSTATE_JS)) || { has: false };
  if (miniWin && !miniWin.isDestroyed()) miniWin.webContents.send('mini:state', { ...st, onTop: miniWin.isAlwaysOnTop() });
}
function openMini() {
  if (miniWin && !miniWin.isDestroyed()) { miniWin.show(); miniWin.focus(); return; }
  const b = state.mini || {};
  const onTop = b.onTop !== false;
  const opts = {
    width: b.width || 360, height: b.height || 236, minWidth: 260, minHeight: 112, maxWidth: 900, maxHeight: 900,
    frame: false, resizable: true, maximizable: false, fullscreenable: false, alwaysOnTop: onTop,
    backgroundColor: '#121212', title: 'Nutty Miniplayer', icon: ICON, show: false,
    webPreferences: { preload: path.join(__dirname, 'mini-preload.js'), contextIsolation: true, sandbox: true, partition: 'persist:nutty' },
  };
  if (Number.isFinite(b.x) && Number.isFinite(b.y) && screen.getAllDisplays().some((d) => { const a = d.workArea; return b.x >= a.x - 40 && b.y >= a.y - 40 && b.x < a.x + a.width - 60 && b.y < a.y + a.height - 60; })) { opts.x = b.x; opts.y = b.y; }
  miniWin = new BrowserWindow(opts);
  if (onTop) miniWin.setAlwaysOnTop(true, 'floating');
  miniWin.setMenu(null);
  miniWin.webContents.on('will-navigate', (e) => e.preventDefault());
  miniWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  miniWin.loadFile(path.join(LIVE_DIR, 'mini.html'));
  miniWin.once('ready-to-show', () => { miniWin.show(); pushMini(); });
  const save = () => { if (!miniWin || miniWin.isDestroyed()) return; state.mini = { ...(state.mini || {}), ...miniWin.getBounds() }; saveState(); };
  miniWin.on('moved', save); miniWin.on('resized', save);
  miniWin.on('closed', () => { miniWin = null; clearInterval(miniTimer); miniTimer = null; clearInterval(miniHoverTimer); miniHoverTimer = null; buildTray(); });
  clearInterval(miniTimer); miniTimer = setInterval(pushMini, 400);
  // The miniplayer's background is a drag area, and the OS doesn't send mouse-over events there,
  // so the window buttons can't rely on CSS :hover. Watch the cursor from here instead.
  miniHover = null; clearInterval(miniHoverTimer);
  miniHoverTimer = setInterval(() => {
    if (!miniWin || miniWin.isDestroyed() || !miniWin.isVisible()) return;
    const p = screen.getCursorScreenPoint(), b = miniWin.getBounds();
    const over = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
    if (over !== miniHover) { miniHover = over; miniWin.webContents.send('mini:hover', over); }
  }, 100);
  buildTray();
}
function toggleMini() { if (miniWin && !miniWin.isDestroyed()) miniWin.close(); else openMini(); }
const sleepRun = (js) => run(`window.__nd&&window.__nd.sleep&&window.__nd.sleep.${js}`).then(() => { pushMini(); buildTray(); });
function sleepItems() {
  return [
    ...[5, 10, 15, 30, 45, 60].map((n) => ({ label: n === 60 ? '1 hour' : `${n} minutes`, click: () => sleepRun(`set('min',${n})`) })),
    { label: 'End of chapter', click: () => sleepRun(`set('chapter')`) },
    { type: 'separator' },
    { label: 'Turn off timer', click: () => sleepRun('off()') },
  ];
}
ipcMain.on('mini:act', (e, a, v) => {
  if (!miniWin || miniWin.isDestroyed() || e.sender !== miniWin.webContents) return;
  if (a === 'toggle') run(mediaJS.toggle).then(pollStatus);
  else if (a === 'back') run(mediaJS.back);
  else if (a === 'fwd') run(mediaJS.fwd);
  else if (a === 'seek' && Number.isFinite(Number(v))) run(`(()=>{const a=[...document.querySelectorAll('audio,video')].find(m=>m.currentSrc);if(a)a.currentTime=${Math.max(0, Number(v))}})()`);
  else if (a === 'open') showWindow();
  else if (a === 'close') miniWin.close();
  else if (a === 'pin') { const on = !miniWin.isAlwaysOnTop(); miniWin.setAlwaysOnTop(on, 'floating'); state.mini = { ...(state.mini || {}), onTop: on }; saveState(); }
  else if (a === 'sleep') { const p = Array.isArray(v) ? v : []; Menu.buildFromTemplate([{ label: 'Sleep timer', enabled: false }, ...sleepItems()]).popup({ window: miniWin, x: Math.round(Number(p[0]) || 0), y: Math.round(Number(p[1]) || 0) }); }
  setTimeout(pushMini, 120);
});

// ---------- tray ----------
function buildTray() {
  try { buildDockMenu(); } catch {}
  if (!tray) return;
  tray.setToolTip(playing ? 'Nutty Audiobooks (playing)' : 'Nutty Audiobooks');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show Nutty Audiobooks', click: showWindow },
    { type: 'separator' },
    { label: playing ? 'Pause' : 'Play', click: () => run(mediaJS.toggle).then(pollStatus) },
    { label: 'Back 10 seconds', click: () => run(mediaJS.back) },
    { label: 'Forward 10 seconds', click: () => run(mediaJS.fwd) },
    { label: 'Sleep timer', submenu: sleepItems() },
    { label: 'Miniplayer', type: 'checkbox', checked: !!(miniWin && !miniWin.isDestroyed()), click: toggleMini },
    { type: 'separator' },
    { label: 'Show on Discord', type: 'checkbox', checked: dcfg().enabled && !!dcfg().appId, click: (m) => { if (!dcfg().appId) { openDiscordSettings(); buildTray(); return; } state.discord = { ...dcfg(), enabled: m.checked }; saveState(); if (!m.checked) presence.stop(); lastKey = ''; presenceTick(); } },
    { label: 'Discord status settings…', click: openDiscordSettings },
    { type: 'separator' },
    trayItem(),
    ...loginItem(),
    { type: 'separator' },
    ...updateMenuItems(),
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}

// ---------- window ----------
function createWindow() {
  win = new BrowserWindow({
    width: state.width, height: state.height, x: state.x, y: state.y,
    minWidth: 760, minHeight: 520,
    backgroundColor: '#000000',
    title: 'Nutty Audiobooks',
    icon: ICON,
    show: false,
    autoHideMenuBar: true,
    ...(IS_MAC
      // macOS: the traffic-light buttons sit at the top-left over the sidebar
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 20 }, titleBarOverlay: true }
      : { titleBarStyle: 'hidden', titleBarOverlay: { color: state.buttonsStyle === 'solid' ? '#000000' : '#00000000', symbolColor: '#e4e4e7', height: 58 } }),
    webPreferences: {
      partition: 'persist:nutty',      // keeps you signed in between launches
      preload: path.join(__dirname, 'page-preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,     // smooth playback while minimised
      spellcheck: false,
    },
  });
  if (!IS_MAC) win.setMenu(null);
  if (state.maximized) { if (startHidden) pendingMaximize = true; else win.maximize(); }
  applyBackdrop();
  win.once('ready-to-show', () => { if (startHidden) { startHidden = false; for (const w of BrowserWindow.getAllWindows()) if (w !== win && !w.isDestroyed() && w.webContents.getURL().startsWith('data:text/html')) w.destroy(); } else win.show(); try { global.__ndBoot && global.__ndBoot.markGood(); } catch {} });

  const wc = win.webContents;
  wc.on('dom-ready', () => { barCssKey = null; fitTitleBar(); });
  wc.on('did-navigate-in-page', () => setTimeout(fitTitleBar, 200));
  win.on('leave-full-screen', fitTitleBar);
  if (state.zoom) wc.on('did-finish-load', () => wc.setZoomLevel(state.zoom));

  const first = isSite(state.lastUrl) ? state.lastUrl : START;
  win.loadURL(first);

  // remember size/position
  const rememberBounds = () => {
    if (!win || win.isDestroyed()) return;
    state.maximized = win.isMaximized();
    if (!state.maximized && !win.isMinimized() && !win.isFullScreen()) Object.assign(state, win.getBounds());
    saveState();
  };
  win.on('resize', rememberBounds); win.on('move', rememberBounds);
  win.on('maximize', rememberBounds); win.on('unmaximize', rememberBounds);

  // remember the page you were on (the site is a single-page app, so watch in-page navigation too)
  const rememberUrl = (_e, url) => { if (isSite(url) && !/\/(login|signup|logout)/.test(url)) { state.lastUrl = url; saveState(); } };
  wc.on('did-navigate', rememberUrl);
  wc.on('did-navigate-in-page', rememberUrl);

  // links: the site stays inside, everything else (Discord invite, outside articles) opens in your browser
  wc.setWindowOpenHandler(({ url }) => {
    if (isSite(url)) { win.loadURL(url); return { action: 'deny' }; }
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (!isInside(url)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });

  // offline / can't reach the site
  wc.on('did-fail-load', (_e, code, desc, url, isMain) => {
    if (!isMain || code === -3) return; // -3 = navigation aborted, harmless
    win.loadFile(path.join(LIVE_DIR, 'offline.html'), { query: { url: url || START, why: desc } });
  });

  // keyboard shortcuts
  wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const k = i.key, ctrl = i.control || i.meta;
    const act = (fn) => { e.preventDefault(); fn(); };
    if (i.alt && k === 'ArrowLeft') return act(() => wc.navigationHistory.canGoBack() && wc.navigationHistory.goBack());
    if (i.alt && k === 'ArrowRight') return act(() => wc.navigationHistory.canGoForward() && wc.navigationHistory.goForward());
    if (i.alt && k === 'Home') return act(() => win.loadURL(START));
    if (k === 'F5' || (ctrl && k.toLowerCase() === 'r')) return act(() => wc.reload());
    if (k === 'F11') return act(() => win.setFullScreen(!win.isFullScreen()));
    if (k === 'F10') return act(() => run('window.__nd&&window.__nd.toggleRaFull()'));
    if (ctrl && i.shift && k.toLowerCase() === 'm') return act(toggleMini);
    if (ctrl && (k === '=' || k === '+')) return act(() => { state.zoom = Math.min(4, wc.getZoomLevel() + 0.5); wc.setZoomLevel(state.zoom); saveState(); });
    if (ctrl && k === '-') return act(() => { state.zoom = Math.max(-3, wc.getZoomLevel() - 0.5); wc.setZoomLevel(state.zoom); saveState(); });
    if (ctrl && k === '0') return act(() => { state.zoom = 0; wc.setZoomLevel(0); saveState(); });
    if (ctrl && i.shift && k.toLowerCase() === 'i') return act(() => wc.toggleDevTools());
    if (ctrl && k === ',') return act(openDiscordSettings);
    if (ctrl && i.shift && k.toLowerCase() === 't') return act(openThemes);
  });
  // mouse back/forward side buttons
  win.on('app-command', (_e, cmd) => {
    if (cmd === 'browser-backward' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    if (cmd === 'browser-forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  });

  // closing: keep running in the tray (like Discord and Spotify); Quit in the tray menu closes it for real
  win.on('close', async (e) => {
    if (quitting) return;
    if (IS_MAC) { e.preventDefault(); if (win.isFullScreen()) { win.once('leave-full-screen', () => win.hide()); win.setFullScreen(false); } else win.hide(); return; }
    if (state.closeToTray && tray) {
      e.preventDefault(); win.hide();
      if (!state.trayHintShown) {
        state.trayHintShown = true; saveState();
        if (BOOT) BOOT.notify('Still running in the tray', 'Nutty Audiobooks keeps running (and playing) in the background. Click the almond in the tray to open it, or right-click it and choose Quit.', showWindow);
      }
      return;
    }
  });
  // never hold up Windows shutting down or signing out
  win.on('query-session-end', () => { quitting = true; });
  win.on('session-end', () => { quitting = true; });
  win.on('closed', () => { win = null; if (!quitting) app.quit(); });

  if (!poller) poller = setInterval(pollStatus, 800);
  if (!presenceTimer) presenceTimer = setInterval(presenceTick, 2000);
  if (!placeTimer) placeTimer = setInterval(savePlace, 5000);
}

app.whenReady().then(() => {
  nativeTheme.themeSource = 'dark'; // dark title bar to match the site
  loadState();

  const ses = session.fromPartition('persist:nutty');
  // Present as a normal Chrome browser so the site treats this window like any other browser
  ses.setUserAgent(ses.getUserAgent().replace(/\s(Electron|nutty-audiobooks-desktop)\/\S+/g, ''));
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(['fullscreen', 'clipboard-sanitized-write', 'notifications', 'media', 'mediaKeySystem'].includes(perm)));

  try {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png')).resize({ width: IS_MAC ? 18 : 16, height: IS_MAC ? 18 : 16 }));
    tray.on('click', showWindow);
    buildTray();
  } catch {}

  if (LOGIN_OK && state.openAtLogin && process.platform === 'win32' && !loginOn()) setLogin(true);
  startLink();
  createWindow();
  try { writePlaces(null); } catch {}
  voiceCommand(process.argv);
});

// ---------- macOS menu bar and Dock ----------
function buildMacMenus() {
  if (!IS_MAC) return;
  const wc = () => win && win.webContents;
  const zoom = (d) => { const c = wc(); if (!c) return; state.zoom = d === 0 ? 0 : Math.max(-3, Math.min(4, c.getZoomLevel() + d)); c.setZoomLevel(state.zoom); saveState(); };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [
      { role: 'about' },
      { label: 'Check for Updates…', click: () => checkUpdates(true) },
      { type: 'separator' },
      { label: 'Settings…', accelerator: 'Cmd+,', click: (_m, w) => appMenu().popup(w ? { window: w } : undefined) },
      { label: 'Themes…', accelerator: 'Cmd+Shift+T', click: openThemes },
      { label: 'Discord Status…', click: openDiscordSettings },
      { type: 'separator' },
      ...loginItem(),
      { type: 'separator' }, { role: 'services' }, { type: 'separator' },
      { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' },
      { label: 'Quit Nutty Audiobooks', accelerator: 'Cmd+Q', click: () => { quitting = true; app.quit(); } },
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Home', accelerator: 'Cmd+Shift+H', click: () => win && win.loadURL(START) },
      { label: 'Back', accelerator: 'Cmd+[', click: () => { const c = wc(); if (c && c.navigationHistory.canGoBack()) c.navigationHistory.goBack(); } },
      { label: 'Forward', accelerator: 'Cmd+]', click: () => { const c = wc(); if (c && c.navigationHistory.canGoForward()) c.navigationHistory.goForward(); } },
      { label: 'Reload', accelerator: 'Cmd+R', click: () => wc() && wc().reload() },
      { type: 'separator' },
      { label: 'Find in Read-along', accelerator: 'Cmd+F', click: () => run('window.__nd&&window.__nd.openFind()') },
      { label: 'Miniplayer', accelerator: 'Cmd+Shift+M', click: toggleMini },
      { label: 'Sleep Timer', submenu: sleepItems() },
      { label: 'Listening Stats', click: () => run('window.__nd&&window.__nd.openStats()') },
      { label: 'Keyboard Shortcuts', accelerator: 'Cmd+/', click: () => run('window.__nd&&window.__nd.openShortcuts()') },
      { label: 'Read-along Full Window', accelerator: 'Cmd+Shift+F', click: () => run('window.__nd&&window.__nd.toggleRaFull()') },
      { type: 'separator' },
      { label: 'Zoom In', accelerator: 'Cmd+=', click: () => zoom(0.5) },
      { label: 'Zoom Out', accelerator: 'Cmd+-', click: () => zoom(-0.5) },
      { label: 'Actual Size', accelerator: 'Cmd+0', click: () => zoom(0) },
      { type: 'separator' },
      { role: 'togglefullscreen' },
    ] },
    { label: 'Playback', submenu: [
      { label: 'Play / Pause', click: () => run(mediaJS.toggle).then(pollStatus) },
      { label: 'Back 10 Seconds', click: () => run(mediaJS.back) },
      { label: 'Forward 10 Seconds', click: () => run(mediaJS.fwd) },
    ] },
    { role: 'windowMenu' },
  ]));
}
function buildDockMenu() {
  if (!IS_MAC || !app.dock) return;
  app.dock.setMenu(Menu.buildFromTemplate([
    { label: playing ? 'Pause' : 'Play', click: () => run(mediaJS.toggle).then(pollStatus) },
    { label: 'Back 10 seconds', click: () => run(mediaJS.back) },
    { label: 'Forward 10 seconds', click: () => run(mediaJS.fwd) },
    { label: 'Sleep Timer', submenu: sleepItems() },
    { label: 'Miniplayer', click: toggleMini },
  ]));
}
if (IS_MAC) {
  app.whenReady().then(() => { buildMacMenus(); buildDockMenu(); });
  app.on('activate', () => showWindow());
}

global.__ndTest = { openThemes: () => openThemes(), openDiscordSettings: () => openDiscordSettings() };
app.on('before-quit', () => { quitting = true; try { presence.stop(); } catch {} });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
