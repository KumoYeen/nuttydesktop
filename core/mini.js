// Nutty miniplayer: a small always-on-top window, like Spotify's.
const $ = (id) => document.getElementById(id);
const PLAY = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>';
$('art').addEventListener('error', () => { if (!$('art').src.endsWith('assets/almond.png')) $('art').src = 'assets/almond.png'; });
let s = null, recv = 0, drag = null, lastArt = null, lastLine = null;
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
    $('cur').textContent = line; $('nxt').textContent = s.next || '';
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
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.mini.onState((x) => { s = x; recv = performance.now(); render(); });
const act = (a, v) => window.mini.act(a, v);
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
