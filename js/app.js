/* JC Sports Day website: start-up (HQ sign-in), switching between HQ and Backup station, keeping things fresh. */
window.SD = window.SD || {};
(function (SD) {
  'use strict';
  const { icon, modal, esc } = SD.ui;
  const MODE_KEY = 'jcsd-mode';
  let mode = SD.store.get(MODE_KEY, 'hq');
  let started = false;

  function applyMode() {
    document.getElementById('view-station').hidden = mode !== 'station';
    document.getElementById('view-hq').hidden = mode !== 'hq';
    document.querySelectorAll('[data-mode]').forEach((b) => { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); });
  }
  function rerender() {
    if (!SD.auth.ok('hq')) { showLogin(); return; }
    const a = document.activeElement;
    const id = a && a.id;
    let sel = null;
    try { if (id && typeof a.selectionStart === 'number') sel = [a.selectionStart, a.selectionEnd]; } catch (e) { sel = null; }
    applyMode();
    topbar();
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

  // The whole dashboard is behind an HQ sign-in. (The data itself is protected by the Google Sheet,
  // which refuses every request without a valid HQ session.)
  function showLogin() {
    document.getElementById('view-hq').hidden = true;
    document.getElementById('view-station').hidden = true;
    document.getElementById('topbar').hidden = true;
    let box = document.getElementById('view-login');
    if (!box) { box = document.createElement('main'); box.id = 'view-login'; box.className = 'login-view'; document.body.insertBefore(box, document.getElementById('modal-root')); }
    box.hidden = false;
    if (box.dataset.shown) return;
    box.dataset.shown = '1';
    if (SD.auth.remembered() && !showLogin.tried) {
      showLogin.tried = true;
      box.innerHTML = '<div class="login-card"><div class="login-brand"><span class="brand-mark lg">JC</span><div><div class="eyebrow">JC Sports Day · HQ</div><h1>Signing you in…</h1></div></div></div>';
      SD.cloud.autoLogin('HQ website').then((a) => {
        if (a && a.role === 'hq') { box.hidden = true; box.dataset.shown = ''; box.innerHTML = ''; document.getElementById('topbar').hidden = false; start(); return; }
        SD.auth.clear(); box.dataset.shown = ''; showLogin();
      }, () => { box.dataset.shown = ''; showLogin(); });
      return;
    }
    box.innerHTML = SD.ui.loginHtml({ eyebrow: 'JC Sports Day · HQ', title: 'HQ sign-in', sub: 'For the innovation team. Teachers enter results at <b>entry.html</b> with the results login.', hqOnly: true, placeholder: 'hq' });
    SD.ui.bindLogin(box, { hqOnly: true, device: 'HQ website', onDone: () => { box.hidden = true; box.dataset.shown = ''; box.innerHTML = ''; document.getElementById('topbar').hidden = false; start(); } });
  }
  function topbar() {
    const a = SD.auth.get();
    const r = document.getElementById('tb-right');
    if (r) r.innerHTML = a ? `<span class="tb-user">${icon('shield')}${esc(a.user)}</span><button class="btn ghost sm" data-signout>${icon('logout')}Sign out</button>` : '';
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
      if (e.target.closest('[data-signout]')) {
        modal({ icon: 'logout', title: 'Sign out of HQ?', body: '<p>Results stored on this computer stay here. Sign in again to see them.</p>', actions: [{ label: 'Cancel' }, { label: 'Sign out', kind: 'primary', onClick: () => { SD.auth.signOut(); location.reload(); } }] });
        return;
      }
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      if (b.dataset.mode === 'station' && mode !== 'station' && !SD.store.get('jcsd-station-seen', false)) {
        modal({
          icon: 'ipad', title: 'Backup station', body: '<p>This is the data-entry app inside the HQ dashboard, for typing in a station\'s results from this computer. Teachers normally use entry.html on their own device.</p>',
          actions: [{ label: 'Cancel' }, { label: 'Open the backup station', kind: 'primary', onClick: () => { SD.store.set('jcsd-station-seen', true); setMode('station'); } }],
        });
        return;
      }
      setMode(b.dataset.mode);
    });
    if (/^#join=/.test(location.hash || '')) { try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ } }
    if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => { /* offline use is a bonus */ });
    if (SD.auth.ok('hq')) start(); else showLogin();
  }
  function start() {
    if (started) { rerender(); return; }
    started = true;
    const h = (location.hash || '').replace('#', '');
    if (h === 'station') mode = 'station';
    else if (h) { mode = 'hq'; SD.hq.setPage(h); }
    SD.hq.bind();
    SD.station.bind();
    SD.onChange(() => { if (!busy() || mode === 'hq') rerender(); });
    rerender();
    // Pull from the Google Sheet every 15 seconds while HQ is open.
    const tick = () => {
      if (!SD.cloud.canSend() || mode !== 'hq') return;
      SD.hqdb.pull();
      // The station QR codes never change: fetch them once and keep them on this computer.
      if (!Object.keys(SD.hqdb.state.stationKeys || {}).length && !tick.qr) { tick.qr = true; SD.hqdb.loadStationLinks().catch(() => { tick.qr = false; }); }
    };
    tick();
    setInterval(tick, 15000);
    setInterval(() => { if (!busy() && mode === 'hq' && SD.auth.ok('hq')) SD.hq.render(); }, 30000);
    window.addEventListener('online', tick);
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
