/* JC Sports Day website: start-up, switching between HQ and Backup station, keeping things fresh. */
window.SD = window.SD || {};
(function (SD) {
  'use strict';
  const { icon, modal } = SD.ui;
  const MODE_KEY = 'jcsd-mode';
  let mode = SD.store.get(MODE_KEY, 'hq');

  function applyMode() {
    document.getElementById('view-station').hidden = mode !== 'station';
    document.getElementById('view-hq').hidden = mode !== 'hq';
    document.querySelectorAll('[data-mode]').forEach((b) => { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); });
  }
  function rerender() {
    const a = document.activeElement;
    const id = a && a.id;
    let sel = null;
    try { if (id && typeof a.selectionStart === 'number') sel = [a.selectionStart, a.selectionEnd]; } catch (e) { sel = null; }
    applyMode();
    if (mode === 'station') SD.station.render(); else SD.hq.render();
    if (id) {
      const n = document.getElementById(id);
      if (n && n !== document.activeElement && !SD.ui.modalOpen()) { n.focus({ preventScroll: true }); try { if (sel) n.setSelectionRange(sel[0], sel[1]); } catch (e) { /* not text */ } }
    }
  }
  function busy() {
    const a = document.activeElement;
    return SD.ui.modalOpen() || (a && /INPUT|SELECT|TEXTAREA/.test(a.tagName));
  }

  function boot() {
    document.getElementById('topbar').innerHTML = `
      <div class="tb-brand"><span class="brand-mark sm">JC</span><b>Sports Day</b></div>
      <div class="seg view-switch" role="group" aria-label="Choose a view">
        <button data-mode="hq">${icon('dashboard')}<span>HQ dashboard</span></button>
        <button data-mode="station">${icon('ipad')}<span>Backup station</span></button>
      </div>
      <span class="tb-right" id="tb-right"></span>`;
    document.getElementById('topbar').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      if (b.dataset.mode === 'station' && mode !== 'station' && !SD.store.get('jcsd-station-seen', false)) {
        modal({
          icon: 'ipad', title: 'Backup station', body: '<p>This is the browser version of the iPad app, for a device whose app is not working. Results are saved in this browser and downloaded as CSV files. Stations should normally use the iPad app.</p>',
          actions: [{ label: 'Cancel' }, { label: 'Open the backup station', kind: 'primary', onClick: () => { SD.store.set('jcsd-station-seen', true); setMode('station'); } }],
        });
        return;
      }
      setMode(b.dataset.mode);
    });
    // "Join" link from HQ's Setup page (scanned with an iPad camera): connect to the Sheet, open the backup station.
    const join = /^#join=(.+)$/.exec(location.hash || '');
    if (join) {
      try {
        const j = JSON.parse(decodeURIComponent(join[1]));
        if (j.k === 'JCSD-JOIN' && j.u && j.t) {
          SD.cloud.save(j.u, j.t);
          SD.store.set('jcsd-station-seen', true);
          SD.store.set(MODE_KEY, 'station');
          mode = 'station';
          SD.cloud.call('config', {}, 60000)
            .then((r) => { SD.cfg.set(r.config, 'Loaded from the Google Sheet'); SD.ui.toast('Connected to HQ. Setup downloaded.'); })
            .catch((e) => SD.ui.toast('Connected, but the setup could not be downloaded: ' + e.message + ' Scan the code again on Wi-Fi.', 'bad'));
        }
      } catch (e) { SD.ui.toast('That link is damaged. Scan the code on HQ\'s Setup page again.', 'bad'); }
      try { history.replaceState(null, '', '#station'); } catch (e) { /* ignore */ }
    }
    const h = (location.hash || '').replace('#', '');
    if (h === 'station') mode = 'station';
    else if (h) { mode = 'hq'; SD.hq.setPage(h); }
    SD.hq.bind();
    SD.station.bind();
    SD.onChange(() => { if (!busy() || mode === 'hq') rerender(); });
    rerender();
    // Pull from the Google Sheet every 15 seconds while HQ is open.
    const tick = () => { if (SD.cloud.configured() && mode === 'hq') SD.hqdb.pull(); };
    tick();
    setInterval(tick, 15000);
    setInterval(() => { if (!busy() && mode === 'hq') SD.hq.render(); }, 30000);
    window.addEventListener('online', tick);
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch(() => { /* offline use is a bonus */ });
    }
  }
  function setMode(m) {
    mode = m;
    SD.store.set(MODE_KEY, m);
    try { history.replaceState(null, '', m === 'station' ? '#station' : '#' + SD.hq.page()); } catch (e) { /* ignore */ }
    rerender();
    window.scrollTo(0, 0);
  }

  SD.app = { rerender, setMode };
  boot();
})(window.SD);
