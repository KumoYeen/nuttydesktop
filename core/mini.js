// Nutty miniplayer: a small always-on-top window, like Spotify's.
const $ = (id) => document.getElementById(id);
const PLAY = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>';
$('art').addEventListener('error', () => { if (!$('art').src.endsWith('assets/almond.png')) $('art').src = 'assets/almond.png'; });
let s = null, recv = 0, drag = null, lastArt = null, lastLine = null;
// Same word timing as the main window's word-by-word highlight: each word gets time by its length,
// with small pauses after commas and full stops.
function wordsOf(text) {
  const w = []; let tot = 0, i = 0; const L = text.length;
  while (i < L) {
    while (i < L && text.charCodeAt(i) <= 32) i++; if (i >= L) break;
    const st = i; while (i < L && text.charCodeAt(i) > 32) i++;
    const tok = text.slice(st, i), last = tok.charAt(tok.length - 1); let wt = tok.length + 1.2;
    if (',;:'.includes(last) || last === '—') wt += 3; else if ('.!?…'.includes(last)) wt += 5;
    w.push({ s: st, e: i, a: tot }); tot += wt; w[w.length - 1].b = tot;
  }
  w.total = tot; return w;
}
let words = [], spans = [], curK = -2;
function setLine(text) {
  const cur = $('cur'); cur.textContent = ''; spans = []; curK = -2;
  words = wordsOf(text); let pos = 0;
  for (const wd of words) {
    if (wd.s > pos) cur.appendChild(document.createTextNode(text.slice(pos, wd.s)));
    const sp = document.createElement('span'); sp.className = 'w'; sp.textContent = text.slice(wd.s, wd.e); cur.appendChild(sp); spans.push(sp); pos = wd.e;
  }
  if (pos < text.length) cur.appendChild(document.createTextNode(text.slice(pos)));
}
function paintWords(t) {
  const on = !!(s && s.wbw && s.cueE > s.cueS && words.length);
  $('cur').classList.toggle('wbw', on);
  if (!on) return;
  const f = Math.max(0, Math.min(1, (t - s.cueS) / (s.cueE - s.cueS))), target = f * words.total;
  let k = 0; while (k < words.length - 1 && words[k].b <= target) k++;
  if (k === curK) return; curK = k;
  spans.forEach((sp, i) => { sp.classList.toggle('done', i < k); sp.classList.toggle('now', i === k); });
  // long sentence in a small window: keep the spoken word in view
  const box = $('lines'), sp = spans[k];
  if (sp && box.scrollHeight > box.clientHeight + 1) {
    const top = sp.offsetTop - box.offsetTop;
    if (top < box.scrollTop + 4 || top + sp.offsetHeight > box.scrollTop + box.clientHeight - 4) box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: 'smooth' });
  }
}
// show the whole sentence: shrink the text (and drop the next-line preview) until it fits
function fit() {
  const box = $('lines'), cur = $('cur'), nxt = $('nxt');
  const base = innerHeight >= 340 ? 22 : innerHeight >= 260 ? 18 : 16;
  cur.style.fontSize = base + 'px'; nxt.hidden = !nxt.textContent; box.scrollTop = 0;
  if (box.classList.contains('empty')) return;
  if (box.scrollHeight > box.clientHeight + 1) nxt.hidden = true;
  let size = base;
  while (box.scrollHeight > box.clientHeight + 1 && size > 12) { size -= 1; cur.style.fontSize = size + 'px'; }
}
addEventListener('resize', () => { fit(); curK = -2; });
const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const now = () => (!s || !s.has ? 0 : Math.min(s.d || Infinity, s.t + (s.playing ? ((performance.now() - recv) / 1000) * (s.rate || 1) : 0)));
// show the chapter's progress when the book has chapter marks, otherwise the whole part
const span = () => { if (!s || !s.has) return [0, 1]; const a = s.hasMarks ? s.cs : 0, b = s.hasMarks ? s.ce : s.d; return [a, Math.max(a + 0.001, b || 0)]; };
function render() {
  $('pin').classList.toggle('on', !!(s && s.onTop));
  $('pin').title = s && s.onTop ? 'Keep on top: on' : 'Keep on top: off';
  const has = !!(s && s.has);
  $('player').hidden = !has; $('empty').hidden = has;
  if (!has) { document.title = 'Nutty Miniplayer'; return; }
  $('book').textContent = s.book || s.part || 'Nutty Audiobooks';
  $('chap').textContent = s.chapter || (s.book && s.part && s.part !== s.book ? s.part : '');
  document.title = `${s.book || s.part} · Nutty`;
  if (s.art !== lastArt) {
    lastArt = s.art;
    if (s.art) { $('art').src = s.art; $('bg').style.backgroundImage = `url("${s.art.replace(/"/g, '%22')}")`; }
    else { $('art').src = 'assets/almond.png'; $('bg').style.backgroundImage = 'none'; }
  }
  $('play').innerHTML = s.playing ? PAUSE : PLAY; $('play').title = s.playing ? 'Pause' : 'Play'; $('play').setAttribute('aria-label', $('play').title);
  const line = s.line || '';
  if (line !== lastLine) {
    lastLine = line;
    $('lines').classList.toggle('empty', !line);
    setLine(line); $('nxt').textContent = s.next || '';
    fit();
  }
  const sl = s.sleep || {};
  $('sleep').classList.toggle('on', !!sl.on); $('sl').textContent = sl.badge || '';
  $('sleep').title = sl.on ? (sl.mode === 'min' ? `Sleep timer · stops in ${sl.label}` : 'Sleep timer · end of chapter') : 'Sleep timer';
}
function frame() {
  if (s && s.has) {
    const [a, b] = span(); const t = drag ? drag.t : now();
    const f = Math.max(0, Math.min(1, (t - a) / (b - a)));
    $('fill').style.width = `${f * 100}%`; $('knob').style.left = `${f * 100}%`;
    $('tcur').textContent = fmt(t - a); $('tdur').textContent = fmt(b - a);
    paintWords(now());
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.mini.onState((x) => { s = x; recv = performance.now(); render(); });
const act = (a, v) => window.mini.act(a, v);
window.mini.onHover((on) => document.body.classList.toggle('hover', on));
$('play').onclick = () => { act('toggle'); if (s) { s.playing = !s.playing; s.t = now(); recv = performance.now(); render(); } };
$('back').onclick = () => act('back');
$('fwd').onclick = () => act('fwd');
for (const id of ['open', 'open2', 'open3']) $(id).onclick = () => act('open');
$('close').onclick = () => act('close');
$('pin').onclick = () => act('pin');
$('sleep').onclick = () => { const r = $('sleep').getBoundingClientRect(); act('sleep', [Math.round(r.left), Math.round(r.top)]); };
const tAt = (x) => { const r = $('track').getBoundingClientRect(), [a, b] = span(); return a + Math.max(0, Math.min(1, (x - r.left) / r.width)) * (b - a); };
$('track').addEventListener('pointerdown', (e) => { $('track').setPointerCapture(e.pointerId); $('track').classList.add('drag'); drag = { t: tAt(e.clientX) }; });
$('track').addEventListener('pointermove', (e) => { if (drag) drag.t = tAt(e.clientX); });
const end = () => { if (!drag) return; const t = drag.t; drag = null; $('track').classList.remove('drag'); act('seek', t); if (s) { s.t = t; recv = performance.now(); } };
$('track').addEventListener('pointerup', end); $('track').addEventListener('pointercancel', end);
addEventListener('keydown', (e) => {
  if (e.key === ' ' || e.key === 'k') { e.preventDefault(); $('play').click(); }
  else if (e.key === 'ArrowLeft') act('back');
  else if (e.key === 'ArrowRight') act('fwd');
});
render();
