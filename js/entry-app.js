/* Sports Day data entry (entry.html): start-up. Teachers name the device once, sign in, and are checked in
   to their own station. A join link from HQ (#join=…) only changes which Google Sheet the app talks to. */
(function (SD) {
  'use strict';
  const toast = SD.ui.toast;

  const join = /^#join=(.+)$/.exec(location.hash || '');
  if (join) {
    try {
      const j = JSON.parse(decodeURIComponent(join[1]));
      if (j.k === 'JCSD-JOIN' && j.u && /^https:\/\/script\.google(usercontent)?\.com\//.test(j.u)) SD.cloud.save(j.u, '');
      else toast('That link is not from HQ.', 'bad');
    } catch (e) { toast('That link is damaged. Scan the code on HQ\'s Setup page again.', 'bad'); }
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
  }

  SD.station.bind();
  SD.station.render();
  SD.onChange(() => { if (!SD.ui.modalOpen() && !document.querySelector('#station-app input:focus, #station-app select:focus')) SD.station.render(); });
  // Re-check HQ's setup when the page opens signed in and online, but never while checked in (an event in
  // progress is never reshuffled).
  if (SD.auth.ok() && navigator.onLine && !SD.station.state.checkIn) {
    SD.cloud.call('config', {}, 60000).then((r) => SD.cfg.set(r.config, 'Downloaded from HQ')).catch(() => {});
  }
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.addEventListener('beforeunload', (e) => {
    const st = SD.station.state;
    if (Object.keys(st.drafts || {}).length && st.checkIn) { e.preventDefault(); e.returnValue = ''; }
  });
})(window.SD);
