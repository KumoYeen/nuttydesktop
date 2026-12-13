{
const $ = (s) => document.querySelector(s);
const api = window.nd;
let styles = [], cur = null, saved = '', previewTimer = null;

const VARS = [
  ['--paper-0', 'page background'], ['--paper-1', 'panels'], ['--paper-2', 'cards'], ['--paper-3', 'raised'],
  ['--paper-4', 'hover'], ['--paper-5', 'highest'], ['--ink-0', 'main text'], ['--ink-2', 'secondary text'],
  ['--ink-3', 'muted text'], ['--rule-hair', 'thin lines'], ['--rule-edge', 'borders'], ['--accent', 'accent'],
  ['--on-accent', 'text on accent'], ['--readalong', 'read-along text'], ['--readalong-bright', 'read-along current line'],
  ['--r-md', 'corner radius'], ['--card-radius', 'card corners'], ['--cover-radius', 'cover corners'],
  ['--font-display', 'heading font'], ['--sidebar-size', 'sidebar width'], ['--np-size', 'side panel width'],
  ['--bar-size', 'player height'], ['--topbar-size', 'top bar height'],
];

function drawList() {
  $('#list').innerHTML = '';
  for (const s of styles) {
    const row = document.createElement('div');
    row.className = 'it' + (cur && cur.id === s.id ? ' sel' : '');
    row.setAttribute('role', 'listitem');
    const nm = document.createElement('div'); nm.className = 'nm';
    nm.textContent = s.name;
    const sub = document.createElement('small'); sub.textContent = s.builtin ? 'Built-in' : 'Your style'; nm.appendChild(sub);
    const sw = document.createElement('label'); sw.className = 'sw'; sw.title = s.enabled ? 'On' : 'Off';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = s.enabled; cb.setAttribute('aria-label', 'Turn ' + s.name + ' on or off');
    cb.addEventListener('click', (e) => e.stopPropagation());
    cb.addEventListener('change', async () => { styles = await api.toggle(s.id, cb.checked); drawList(); });
    sw.appendChild(cb);
    row.append(nm, sw);
    row.addEventListener('click', () => open(s.id));
    $('#list').appendChild(row);
  }
}
async function refresh(keepId) {
  styles = await api.list();
  if (!styles.length) { cur = null; drawEditor(); drawList(); return; }
  const id = keepId && styles.some((s) => s.id === keepId) ? keepId : (cur && styles.some((s) => s.id === cur.id) ? cur.id : styles[0].id);
  await open(id, true);
}
async function open(id, quiet) {
  if (!quiet && cur && !cur.builtin && $('#css').value !== saved) {
    if (!(await api.confirm('You have unsaved changes to "' + cur.name + '". Discard them?'))) return;
  }
  api.preview(null);
  cur = await api.get(id); saved = cur.css;
  drawEditor(); drawList();
}
function drawEditor() {
  const has = !!cur;
  for (const id of ['name', 'css', 'dup', 'export', 'del', 'save', 'revert']) $('#' + id).disabled = !has;
  if (!has) { $('#name').value = ''; $('#css').value = ''; return; }
  $('#name').value = cur.name; $('#css').value = cur.css;
  $('#name').readOnly = $('#css').readOnly = !!cur.builtin;
  $('#del').disabled = $('#save').disabled = $('#revert').disabled = !!cur.builtin;
  $('#note').classList.toggle('show', !!cur.builtin);
  msg('');
}
function msg(t) { $('#msg').textContent = t; }
function dirty() { return cur && !cur.builtin && ($('#css').value !== saved || $('#name').value.trim() !== cur.name); }

// live preview
$('#css').addEventListener('input', () => {
  msg(dirty() ? 'Unsaved changes' : '');
  if (!$('#live').checked || !cur) return;
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => api.preview({ id: cur.id, css: $('#css').value }), 250);
});
$('#name').addEventListener('input', () => msg(dirty() ? 'Unsaved changes' : ''));
$('#live').addEventListener('change', () => { if (!$('#live').checked) api.preview(null); else if (cur) api.preview({ id: cur.id, css: $('#css').value }); });

// editor niceties: Tab indents, Ctrl+S saves
$('#css').addEventListener('keydown', (e) => {
  if (e.key === 'Tab' && !$('#css').readOnly) {
    e.preventDefault();
    const t = e.target, a = t.selectionStart, b = t.selectionEnd;
    t.setRangeText('  ', a, b, 'end');
    t.dispatchEvent(new Event('input'));
  }
});
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
});

async function save() {
  if (!cur || cur.builtin) return;
  const r = await api.save({ id: cur.id, name: $('#name').value.trim() || 'Untitled style', css: $('#css').value });
  saved = $('#css').value; cur.name = r.name; api.preview(null);
  styles = await api.list(); drawList(); msg('Saved');
}
$('#save').onclick = save;
$('#revert').onclick = () => { if (!cur) return; $('#css').value = saved; $('#name').value = cur.name; api.preview(null); msg('Reverted'); };
$('#new').onclick = async () => {
  const r = await api.save({ name: 'My style', css: '/* Your CSS here. Example: */\n:root {\n  --paper-0: #000;\n  --accent: #fff;\n}\n', enabled: true });
  await refresh(r.id); $('#css').focus();
};
$('#dup').onclick = async () => {
  if (!cur) return;
  const r = await api.save({ name: cur.name + ' (copy)', css: $('#css').value, enabled: false });
  await refresh(r.id); msg('Copy created. Switch it on in the list, and switch the original off.');
};
$('#del').onclick = async () => {
  if (!cur || cur.builtin) return;
  if (!(await api.confirm('Delete "' + cur.name + '"? This can\'t be undone.'))) return;
  await api.remove(cur.id); cur = null; await refresh();
};
$('#import').onclick = async () => { const ids = await api.import(); if (ids && ids.length) { await refresh(ids[0]); msg('Imported ' + ids.length + (ids.length > 1 ? ' styles' : ' style')); } };
$('#export').onclick = async () => { if (cur) { const ok = await api.export(cur.id, $('#css').value, $('#name').value); if (ok) msg('Exported'); } };
$('#folder').onclick = () => api.openFolder();

// handy variables
for (const [v, label] of VARS) {
  const b = document.createElement('button'); b.type = 'button';
  const sw = document.createElement('i');
  const t = document.createElement('span'); t.textContent = v + '  ' + label;
  b.append(sw, t); b.title = 'Insert ' + v;
  b.onclick = () => {
    const ta = $('#css'); if (ta.readOnly) return;
    ta.setRangeText('  ' + v + ': ;\n', ta.selectionStart, ta.selectionEnd, 'end');
    ta.selectionStart = ta.selectionEnd = ta.selectionStart - 2; ta.focus(); ta.dispatchEvent(new Event('input'));
  };
  $('#vars').appendChild(b);
}
api.vars(VARS.map((v) => v[0])).then((vals) => {
  [...document.querySelectorAll('#vars button')].forEach((b, i) => {
    const v = (vals && vals[i]) || ''; const sw = b.querySelector('i');
    sw.style.background = v && CSS.supports('color', v) ? v : 'transparent';
    b.title = VARS[i][0] + ': ' + (v || '(not set)');
  });
});
api.onChanged(() => api.list().then((l) => { styles = l; drawList(); }));
window.addEventListener('beforeunload', () => api.preview(null));
refresh();
}
