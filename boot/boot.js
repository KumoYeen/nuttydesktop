// Nutty Audiobooks desktop: start-up and self-updater (Discord-style).
// This small file stays the same between updates. It checks the update feed, installs newer
// app code into %APPDATA%\Nutty Audiobooks\updates\<version>\ and then starts the newest good version.
const { app, BrowserWindow, net, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');

const BOOT_VERSION = 2;
const DEV = !app.isPackaged; // only a development run may point at a test feed
const FEED = (DEV && process.env.NUTTY_UPDATE_FEED) || 'https://raw.githubusercontent.com/KumoYeen/nuttydesktop/main/updates/latest.json';
const FEED_HOSTS = DEV ? ['raw.githubusercontent.com', 'localhost', '127.0.0.1'] : ['raw.githubusercontent.com'];
const CHECK_TIMEOUT = 8000;

app.setName('Nutty Audiobooks');
const BUNDLED_DIR = path.join(__dirname, 'core');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const BUNDLED_VERSION = (readJson(path.join(BUNDLED_DIR, 'package.json')) || {}).version || '0.0.0';
const updatesDir = () => path.join(app.getPath('userData'), 'updates');
const stateFile = () => path.join(updatesDir(), 'state.json');

const parse = (v) => String(v).split('.').map((n) => parseInt(n, 10) || 0);
function cmp(a, b) { const x = parse(a), y = parse(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; }
const okVersion = (v) => /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(String(v));

function loadState() { return { ok: [], bad: [], trying: null, ...(readJson(stateFile()) || {}) }; }
function saveState(s) { try { fs.mkdirSync(updatesDir(), { recursive: true }); fs.writeFileSync(stateFile(), JSON.stringify(s)); } catch {} }

// installed versions that look complete and haven't crashed on start before
function installed() {
  const st = loadState(), out = [];
  let names = []; try { names = fs.readdirSync(updatesDir()); } catch {}
  for (const n of names) {
    if (!okVersion(n) || st.bad.includes(n)) continue;
    const d = path.join(updatesDir(), n);
    const pj = readJson(path.join(d, 'package.json'));
    if (pj && pj.version === n && fs.existsSync(path.join(d, 'main.js'))) out.push({ version: n, dir: d });
  }
  return out;
}
function best() {
  let pick = { version: BUNDLED_VERSION, dir: BUNDLED_DIR, bundled: true };
  for (const v of installed()) if (cmp(v.version, pick.version) > 0) pick = v;
  return pick;
}

function fetchWithTimeout(url, ms) {
  return Promise.race([
    net.fetch(url, { cache: 'no-store' }),
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)),
  ]);
}
function allowedUrl(u) { try { const x = new URL(u); return (x.protocol === 'https:' || (DEV && x.protocol === 'http:')) && FEED_HOSTS.includes(x.hostname); } catch { return false; } }

let status = { state: 'idle', latest: null, installed: null, needsFullDownload: false, error: null };
// Check the feed; if there's a newer version, download, verify and install it (does not switch to it).
async function checkAndInstall(onProgress) {
  status = { ...status, state: 'checking', error: null };
  try {
    if (FEED.includes('__' + 'OWNER__')) { status.state = 'not-configured'; return status; }
    const res = await fetchWithTimeout(FEED + (FEED.includes('?') ? '&' : '?') + 't=' + Date.now(), CHECK_TIMEOUT);
    if (!res.ok) throw new Error('feed ' + res.status);
    const m = await res.json();
    if (!okVersion(m.version) || !/^[a-f0-9]{64}$/.test(m.sha256 || '') || !/^[\w.-]+$/.test(m.bundle || '')) throw new Error('bad feed');
    status.latest = m.version;
    if (m.minBoot && m.minBoot > BOOT_VERSION) { status.needsFullDownload = true; status.state = 'full-download-needed'; status.page = typeof m.page === 'string' && /^https:\/\/github\.com\//.test(m.page) ? m.page : null; return status; }
    const cur = best();
    if (cmp(m.version, cur.version) <= 0) { status.state = 'up-to-date'; return status; }
    if (loadState().bad.includes(m.version)) { status.state = 'up-to-date'; return status; }
    const target = path.join(updatesDir(), m.version);
    if (!installed().some((v) => v.version === m.version)) {
      onProgress && onProgress('Downloading update ' + m.version + '…', 0);
      const url = new URL(m.bundle, FEED).toString();
      if (!allowedUrl(url)) throw new Error('bad bundle url');
      const r = await fetchWithTimeout(url, 60000);
      if (!r.ok) throw new Error('bundle ' + r.status);
      const total = parseInt(r.headers.get('content-length') || '0', 10);
      const chunks = []; let got = 0;
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(Buffer.from(value)); got += value.length;
        if (total && onProgress) onProgress('Downloading update ' + m.version + '…', got / total);
      }
      const buf = Buffer.concat(chunks);
      if (crypto.createHash('sha256').update(buf).digest('hex') !== m.sha256) throw new Error('checksum mismatch');
      const pack = JSON.parse(zlib.gunzipSync(buf).toString('utf8'));
      if (pack.version !== m.version || typeof pack.files !== 'object') throw new Error('bad bundle');
      onProgress && onProgress('Installing update ' + m.version + '…', 1);
      const tmp = target + '.tmp-' + process.pid;
      fs.rmSync(tmp, { recursive: true, force: true });
      for (const [rel, b64] of Object.entries(pack.files)) {
        const norm = path.normalize(rel);
        if (path.isAbsolute(norm) || norm.startsWith('..') || norm.includes(':')) throw new Error('bad path in bundle');
        const dest = path.join(tmp, norm);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, Buffer.from(String(b64), 'base64'));
      }
      if (!fs.existsSync(path.join(tmp, 'main.js'))) throw new Error('bundle has no main.js');
      fs.rmSync(target, { recursive: true, force: true });
      fs.renameSync(tmp, target);
      cleanup(m.version);
    }
    status.installed = m.version; status.state = 'installed';
    return status;
  } catch (e) {
    status.state = 'error'; status.error = String(e && e.message || e);
    return status;
  }
}
// keep the running version, the newest one and one fallback
function cleanup(keepNew) {
  const keep = new Set([keepNew, running && running.version]);
  const list = installed().sort((a, b) => cmp(b.version, a.version));
  let kept = 0;
  for (const v of list) { if (keep.has(v.version)) continue; if (kept++ >= 1) fs.rmSync(v.dir, { recursive: true, force: true }); }
}

// ---------- splash (shown on every launch, like Discord's updater) ----------
function splashHtml() {
  let logo = '';
  try { logo = 'data:image/png;base64,' + fs.readFileSync(path.join(BUNDLED_DIR, 'assets', 'almond.png')).toString('base64'); } catch {}
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:transparent;color:#e4e4e7;font:13px "Segoe UI",system-ui,sans-serif;-webkit-app-region:drag;user-select:none;cursor:default}
.box{position:absolute;inset:0;background:#0a0a0a;border:1px solid #1f1f1f;border-radius:14px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0}
img{width:92px;height:92px;animation:p 1.4s ease-in-out infinite}
@keyframes p{0%,100%{transform:scale(1) rotate(0)}50%{transform:scale(.92) rotate(-6deg)}}
b{margin-top:20px;font-size:15px;color:#fff;font-weight:600}
#t{margin-top:6px;color:#a1a1aa;min-height:18px}
.bar{width:170px;height:4px;border-radius:2px;background:#27272a;margin-top:14px;overflow:hidden;visibility:hidden}
.bar i{display:block;height:100%;width:0;background:#fff;border-radius:2px;transition:width .15s}
@media (prefers-reduced-motion:reduce){img{animation:none}}
</style></head><body><div class="box"><img src="${logo}" alt=""><b>Nutty Audiobooks</b><div id="t">Checking for updates…</div><div class="bar" id="bar"><i id="fill"></i></div></div>
<script>window.setStatus=(t,p)=>{document.getElementById('t').textContent=t;const b=document.getElementById('bar');if(typeof p==='number'){b.style.visibility='visible';document.getElementById('fill').style.width=Math.round(p*100)+'%'}else b.style.visibility='hidden'}</script>
</body></html>`);
}
function showSplash() {
  const w = new BrowserWindow({
    width: 300, height: 330, frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false,
    show: false, center: true, alwaysOnTop: true, backgroundColor: '#00000000', title: 'Nutty Audiobooks',
    icon: path.join(BUNDLED_DIR, 'assets', 'icon.png'),
  });
  w.loadURL(splashHtml());
  w.once('ready-to-show', () => w.show());
  return w;
}
function setSplash(w, text, p) {
  if (!w || w.isDestroyed()) return;
  w.webContents.executeJavaScript(`window.setStatus&&window.setStatus(${JSON.stringify(text)},${typeof p === 'number' ? p : 'undefined'})`).catch(() => {});
}

// ---------- start ----------
let running = null;
const boot = {
  get version() { return running && running.version; },
  get status() { return { ...status, running: running && running.version } ; },
  check: () => checkAndInstall(),
  restart: () => { app.relaunch(); app.exit(0); },
  markGood: () => { const s = loadState(); if (running && !s.ok.includes(running.version)) s.ok.push(running.version); s.trying = null; saveState(s); },
  notify: (title, body, onClick) => { try { const n = new Notification({ title, body, icon: path.join(BUNDLED_DIR, 'assets', 'icon.png') }); if (onClick) n.on('click', onClick); n.show(); } catch {} },
};
global.__ndBoot = boot;

if (!app.requestSingleInstanceLock()) { app.quit(); }
else {
  // stay alive while only the splash is open
  const keepAlive = () => {};
  app.on('window-all-closed', keepAlive);
  app.whenReady().then(async () => {
    // a version that didn't finish starting last time is marked bad and skipped
    const st = loadState();
    if (st.trying && !st.ok.includes(st.trying) && !st.bad.includes(st.trying)) { st.bad.push(st.trying); }
    st.trying = null; saveState(st);

    const splash = showSplash();
    const shownAt = Date.now();
    await new Promise((r) => { splash.webContents.once('did-finish-load', r); setTimeout(r, 1500); });
    const result = await checkAndInstall((msg, p) => setSplash(splash, msg, p));
    if (result.state === 'error' && /timeout|ERR_|fetch|network/i.test(result.error || '')) setSplash(splash, "Couldn't reach the update server");
    else if (result.state === 'installed') setSplash(splash, 'Updated to ' + result.installed);
    else setSplash(splash, 'Starting…');
    // keep the splash up long enough to read, like Discord's
    const wait = Math.max(0, 1100 - (Date.now() - shownAt));
    await new Promise((r) => setTimeout(r, wait));

    running = best();
    if (!running.bundled) { const s = loadState(); s.trying = running.version; saveState(s); }
    try {
      require(path.join(running.dir, 'main.js'));
    } catch (e) {
      // the new version failed to load: mark it bad and fall back to the bundled one
      if (!running.bundled) { const s = loadState(); s.bad.push(running.version); s.trying = null; saveState(s); }
      running = { version: BUNDLED_VERSION, dir: BUNDLED_DIR, bundled: true };
      require(path.join(BUNDLED_DIR, 'main.js'));
    }
    // close the splash once the main window is up
    const started = Date.now();
    const iv = setInterval(() => {
      const others = BrowserWindow.getAllWindows().filter((w) => w !== splash && !w.isDestroyed() && w.isVisible());
      if (others.length || Date.now() - started > 15000) {
        clearInterval(iv);
        app.removeListener('window-all-closed', keepAlive);
        if (splash && !splash.isDestroyed()) setTimeout(() => splash.destroy(), 250);
      }
    }, 100);
  });
}
