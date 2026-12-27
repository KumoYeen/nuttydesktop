// Links your own devices, so each one can show what's playing on the others and take over (see the
// "devices" part of page/nd.js, and ios/Sources/DeviceLink.swift, which does the same on iPhone).
//
// Devices share a 12-character code. The code makes an encryption key and a mailbox name on ntfy.sh, a
// free message service; everything is encrypted before it leaves the device, so ntfy.sh only sees noise.
// Nothing is sent until a code is made or entered.
const crypto = require('crypto');

const SERVER = process.env.NUTTY_LINK_SERVER || 'https://ntfy.sh';
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // no look-alikes (0/O, 1/I/L)
const LENGTH = 12, KEEP_MIN = 30;

const makeCode = () => Array.from({ length: LENGTH }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
function cleanCode(s) {
  const c = String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  return c.length === LENGTH && [...c].every((x) => ALPHABET.includes(x)) ? c : '';
}
function keysOf(code) {
  const b = crypto.pbkdf2Sync(code, 'nutty-link-v1', 300000, 48, 'sha256');
  return { key: b.subarray(0, 32), topic: 'nl' + b.subarray(32).toString('hex') };
}
// nonce (12) + ciphertext + tag (16), base64. The mailbox name is authenticated too.
function seal(k, obj) {
  const nonce = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k.key, nonce);
  c.setAAD(Buffer.from(k.topic));
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([nonce, body, c.getAuthTag()]).toString('base64');
}
function unseal(k, text) {
  try {
    const b = Buffer.from(String(text), 'base64');
    if (b.length < 29) return null;
    const d = crypto.createDecipheriv('aes-256-gcm', k.key, b.subarray(0, 12));
    d.setAAD(Buffer.from(k.topic)); d.setAuthTag(b.subarray(b.length - 16));
    const o = JSON.parse(Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]).toString('utf8'));
    return o && typeof o === 'object' ? o : null;
  } catch { return null; }
}

class DeviceLink {
  // cfg: { id, code, name } as saved; save(cfg) stores it; toPage(event) hands an event to the page
  constructor({ fetch, cfg, name, save, toPage }) {
    this.fetch = fetch; this.name = name; this.save = save; this.toPage = toPage;
    this.id = (cfg && cfg.id) || crypto.randomBytes(8).toString('hex');
    this.code = cleanCode(cfg && cfg.code);
    this.state = 'off'; this.turn = 0; this.last = new Map(); this.seen = new Set(); this.lastTime = 0; this.skew = 0; this.k = null; this.abort = null;
    if (this.code) this.open();
  }
  status() { return { type: 'status', on: !!this.code, id: this.id, name: this.name, state: this.state }; }
  setState(s) { if (this.state === s) return; this.state = s; this.toPage(this.status()); }
  keep() { this.save({ id: this.id, code: this.code }); }

  // requests from the page
  act(op, data) {
    if (op === 'sync') { this.toPage(this.status()); for (const m of this.last.values()) this.toPage(m); }
    else if (op === 'start') { if (!this.code) this.use(makeCode()); this.act('code'); }
    else if (op === 'code') this.toPage({ type: 'code', code: this.code });
    else if (op === 'join') { const c = cleanCode(data); if (c) this.use(c); else this.toPage({ type: 'badcode' }); }
    else if (op === 'leave') { if (this.code) { this.send({ k: 'bye' }); this.close(); this.code = ''; this.keep(); this.state = ''; this.setState('off'); } }
    else if (op === 'send' && data && typeof data === 'object') return this.send(data);
    return undefined;
  }
  use(code) { this.close(); this.code = code; this.keep(); this.open(); this.toPage(this.status()); }
  close() { this.turn++; if (this.abort) this.abort.abort(); this.abort = null; this.last.clear(); this.seen.clear(); this.lastTime = 0; this.k = null; }
  // the computer woke up: don't wait for the old connection to time out
  wake() { if (this.code) { this.turn++; if (this.abort) this.abort.abort(); this.open(); } }

  async send(data) {
    const k = this.k; if (!k) return false;
    if (data.k === 'state') this.lastSent = { s: data.s, at: Date.now() };
    const body = seal(k, { ...data, d: this.id, n: this.name, q: Date.now() });
    if (body.length > 4000) return false;
    // only "what's playing" is kept (for 12 hours, encrypted) so a device you open later can show it
    const headers = { Firebase: 'no', ...(data.k === 'state' ? {} : { Cache: 'no' }) };
    for (let i = 0; i < 2; i++) {
      try {
        const r = await this.fetch(`${SERVER}/${k.topic}`, { method: 'POST', body, headers, signal: AbortSignal.timeout(10000) });
        if (r.ok) return true;
        if (r.status === 429) { this.toPage({ type: 'limit' }); return false; }
      } catch {}
      await new Promise((f) => setTimeout(f, 1500));
      if (this.k !== k) return false;
    }
    return false;
  }

  async open() {
    const turn = ++this.turn; const k = this.k = this.k || keysOf(this.code);
    this.setState('connecting');
    for (let wait = 1000; turn === this.turn; wait = Math.min(wait * 2, 60000)) {
      const ac = this.abort = new AbortController(); let dog = null;
      const pet = () => { clearTimeout(dog); dog = setTimeout(() => ac.abort(), 100000); }; // ntfy says something every 45 seconds
      try {
        pet();
        const since = Math.max(Math.floor((Date.now() + this.skew) / 1000) - KEEP_MIN * 60, this.lastTime);
        const r = await this.fetch(`${SERVER}/${k.topic}/json?since=${since}`, { signal: ac.signal, cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const dec = new TextDecoder(); let buf = '';
        for await (const chunk of r.body) {
          if (turn !== this.turn) break;
          pet(); buf += dec.decode(chunk, { stream: true });
          let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line) { this.line(k, line); wait = 1000; } }
          if (buf.length > 100000) throw new Error('too long');
        }
      } catch {} finally { clearTimeout(dog); ac.abort(); }
      if (turn !== this.turn) return;
      this.setState('offline');
      await new Promise((f) => setTimeout(f, wait));
    }
  }
  line(k, text) {
    let m; try { m = JSON.parse(text); } catch { return; }
    if (m.event === 'open') { this.skew = m.time * 1000 - Date.now(); this.setState('online'); return; }
    if (m.event !== 'message' || this.seen.has(m.id)) return;
    this.seen.add(m.id); if (this.seen.size > 500) this.seen.delete(this.seen.values().next().value);
    this.lastTime = Math.max(this.lastTime, m.time);
    const data = unseal(k, m.message);
    if (!data || data.d === this.id) return;
    // when it was sent, on this device's clock (ntfy only says to the second, so treat fresh ones as "now")
    const now = Date.now(), at = m.time * 1000 - this.skew;
    const ev = { type: 'msg', at: now - at < 2500 ? now : at, data };
    if (data.k === 'state') this.last.set(data.d, ev); else if (data.k === 'bye') this.last.delete(data.d);
    this.toPage(ev);
  }
}
module.exports = { DeviceLink, makeCode, cleanCode, keysOf, seal, unseal };
