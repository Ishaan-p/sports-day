/* Sports Day data entry (entry.html): start-up. A join link from HQ (#join=…) connects this browser to the
   Google Sheet and downloads the setup, exactly like scanning the HQ setup code in the iPad app. */
(function (SD) {
  'use strict';
  const toast = SD.ui.toast;

  async function downloadSetup(quiet) {
    try {
      const r = await SD.cloud.call('config', {}, 60000);
      SD.cfg.set(r.config, 'Downloaded from HQ');
      if (!quiet) toast(`Connected to HQ. Setup downloaded: ${r.config.stations.length} stations · ${r.config.events.length} events.`);
    } catch (e) {
      if (!quiet) toast('Connected, but the setup could not be downloaded: ' + e.message + ' Try Settings › Download setup from HQ on Wi-Fi.', 'bad');
    }
  }

  const join = /^#join=(.+)$/.exec(location.hash || '');
  if (join) {
    try {
      const j = JSON.parse(decodeURIComponent(join[1]));
      if (j.k === 'JCSD-JOIN' && j.u && j.t) { SD.cloud.save(j.u, j.t); downloadSetup(false); }
      else toast('That link is not from HQ.', 'bad');
    } catch (e) { toast('That link is damaged. Scan the code on HQ\'s Setup page again.', 'bad'); }
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
  }

  SD.station.bind();
  SD.station.render();
  SD.onChange(() => { if (!SD.ui.modalOpen() && !document.querySelector('#station-app input:focus, #station-app select:focus')) SD.station.render(); });
  // Re-check HQ's setup when the page opens with a connection, so devices pick up a changed Sheet (setup changes
  // are only applied when nobody is checked in, so an event in progress is never reshuffled).
  if (!join && SD.cloud.configured() && navigator.onLine && !SD.station.state.checkIn) downloadSetup(true);
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.addEventListener('beforeunload', (e) => {
    const st = SD.station.state;
    if (Object.keys(st.drafts || {}).length && st.checkIn) { e.preventDefault(); e.returnValue = ''; }
  });
})(window.SD);
