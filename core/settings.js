{
const $ = (s) => document.querySelector(s);
const TEXT = {
  off: ['', 'Off'],
  'no-id': ['warn', 'Paste an Application ID to turn it on.'],
  'no-discord': ['warn', "Can't find Discord. Make sure the Discord desktop app is open (not just the website)."],
  'bad-id': ['bad', "Discord didn't accept that Application ID. Check it's copied correctly."],
  connected: ['ok', 'Connected to Discord. Your status updates while you listen.'],
};
function showStatus(s) { const [c, t] = TEXT[s] || TEXT.off; $('#dot').className = 'dot ' + c; $('#st').textContent = t; }
window.nd.get().then((c) => {
  $('#on').checked = !!c.enabled; $('#id').value = c.appId || '';
  (document.querySelector(`input[name=show][value="${c.show === 'book' ? 'book' : 'name'}"]`)).checked = true;
  $('#paused').checked = !!c.showPaused; $('#button').checked = c.button !== false;
  showStatus(c.status);
});
window.nd.onStatus(showStatus);
$('#portal').onclick = () => window.nd.open('https://discord.com/developers/applications');
$('#save').onclick = () => {
  window.nd.save({
    enabled: $('#on').checked, appId: $('#id').value.replace(/\D/g, ''),
    show: document.querySelector('input[name=show]:checked').value,
    showPaused: $('#paused').checked, button: $('#button').checked,
  }).then((st) => { showStatus(st); const b = $('#save'); b.textContent = 'Saved'; setTimeout(() => { b.textContent = 'Save'; }, 1500); });
};
$('#close').onclick = () => window.close();
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.close(); if (e.key === 'Enter') $('#save').click(); });
}
