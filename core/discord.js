// Minimal Discord Rich Presence client: talks to the Discord desktop app over its local IPC pipe.
// No Discord login or token is involved; Discord only needs an Application ID to label the status.
const net = require('net');
const path = require('path');
const { randomUUID } = require('crypto');

function pipePath(i) {
  if (process.platform === 'win32') return `\\\\?\\pipe\\discord-ipc-${i}`;
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || process.env.TEMP || '/tmp';
  return path.join(base, `discord-ipc-${i}`);
}
function encode(op, data) {
  const json = Buffer.from(JSON.stringify(data), 'utf8');
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0); head.writeInt32LE(json.length, 4);
  return Buffer.concat([head, json]);
}

class DiscordPresence {
  constructor(onStatus) {
    this.appId = ''; this.sock = null; this.ready = false; this.want = null; this.sent = null;
    this.retry = null; this.onStatus = onStatus || (() => {}); this.status = 'off';
    this.useDisplayType = true;
  }
  setStatus(s) { if (s !== this.status) { this.status = s; this.onStatus(s); } }
  start(appId) {
    appId = String(appId || '').trim();
    if (appId === this.appId && (this.sock || this.retry)) return;
    this.stop(); this.appId = appId;
    if (!/^\d{15,22}$/.test(appId)) { this.setStatus('no-id'); return; }
    this.connect(0);
  }
  stop() {
    clearTimeout(this.retry); this.retry = null;
    if (this.sock) { try { if (this.ready) this.sock.write(encode(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: null }, nonce: randomUUID() })); } catch {} try { this.sock.destroy(); } catch {} }
    this.sock = null; this.ready = false; this.sent = null; this.appId = ''; this.setStatus('off');
  }
  later() { clearTimeout(this.retry); this.retry = setTimeout(() => { this.retry = null; this.connect(0); }, 15000); }
  connect(i) {
    if (!this.appId) return;
    if (i > 9) { this.setStatus('no-discord'); this.later(); return; }
    const s = net.createConnection(pipePath(i));
    let buf = Buffer.alloc(0), opened = false;
    s.once('connect', () => {
      opened = true; this.sock = s;
      s.write(encode(0, { v: 1, client_id: this.appId }));
    });
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8) {
        const op = buf.readInt32LE(0), len = buf.readInt32LE(4);
        if (buf.length < 8 + len) break;
        let msg = null; try { msg = JSON.parse(buf.slice(8, 8 + len).toString('utf8')); } catch {}
        buf = buf.slice(8 + len);
        this.handle(op, msg);
      }
    });
    s.on('error', () => {});
    s.on('close', () => {
      if (!opened) { this.connect(i + 1); return; }
      if (this.sock === s) { this.sock = null; this.ready = false; this.sent = null; if (this.appId) { this.setStatus('no-discord'); this.later(); } }
    });
  }
  handle(op, msg) {
    if (op === 3 && this.sock) { this.sock.write(encode(4, msg)); return; } // ping -> pong
    if (op === 2) { this.setStatus('bad-id'); return; }                       // Discord closed: usually a wrong Application ID
    if (!msg) return;
    if (msg.evt === 'READY') { this.ready = true; this.setStatus('connected'); this.flush(); return; }
    if (msg.evt === 'ERROR' && msg.cmd === 'SET_ACTIVITY') {
      // older Discord builds reject newer fields: retry once without them
      if (this.useDisplayType) { this.useDisplayType = false; this.sent = null; this.flush(); }
      return;
    }
  }
  set(activity) { this.want = activity; this.flush(); }
  flush() {
    if (!this.ready || !this.sock) return;
    const key = JSON.stringify(this.want ?? null);
    if (key === this.sent || (this.sent === null && key === 'null')) return;
    let act = this.want;
    if (act && !this.useDisplayType) { act = { ...act }; delete act.status_display_type; }
    try { this.sock.write(encode(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: act }, nonce: randomUUID() })); this.sent = key; } catch {}
  }
}
module.exports = { DiscordPresence };
