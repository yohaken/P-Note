/* anatomy.html theme: read-only. ?theme=light|dark wins, else the app's saved setting, else light (app default). */
(function anatomyTheme() {
  var theme = 'light';
  try {
    var q = new URLSearchParams(location.search).get('theme');
    if (q === 'light' || q === 'dark') {
      theme = q;
    } else {
      var space = String(localStorage.getItem('pnote_active_space') || '').trim();
      var key = (!space || space === 'sp-pnote-shared') ? 'pnote_settings' : ('pnote_settings::' + space);
      var raw = localStorage.getItem(key);
      var saved = raw ? JSON.parse(raw) : null;
      if (saved && saved.theme === 'dark') theme = 'dark';
    }
  } catch (e) { /* storage blocked: keep light */ }
  document.body.classList.toggle('light', theme === 'light');
  document.documentElement.dataset.theme = theme;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#ECF3EE' : '#0B100D');
})();
