/* JC Sports Day website: Backup station. The iPad app's flow in a browser, for any device whose app fails.
   Saves in the browser, downloads a CSV for every save, shows the same QR code, and sends to the
   Google Sheet when online (or straight into this computer's HQ dashboard). */
window.SD = window.SD || {};
(function (SD) {
  'use strict';
  const J = window.JCSD;
  const { esc, icon, modal, toast, houseTag, medal, qrSvg, clock, list } = SD.ui;
  const KEY = 'jcsd-station-v2';
  // entry.html: the data-entry app in a browser (same flow as the iPad app). index.html: HQ's backup station.
  const APP = !!window.SD_ENTRY_APP;
  const APP_VERSION = APP ? 'web app' : 'web backup';

  const fresh = () => ({ deviceName: '', deviceUid: 'web-' + Math.random().toString(36).slice(2, 10), checkIn: null, files: {}, payloads: {}, drafts: {}, current: null, autoCsv: !APP, lockedStation: null, pendingCheckout: null });
  const st = Object.assign(fresh(), SD.store.get(KEY, {}));
  let selStation = null;
  let syncing = false;
  const save = () => SD.store.set(KEY, st);
  const root = () => document.getElementById('station-app');
  const config = () => SD.cfg.get();
  const station = () => (st.checkIn ? config().stations.find((s) => s.id === st.checkIn.station) : null);
  let sportFilter = '';
  const events = () => (station() ? J.stationEvents(config(), station().id) : []);
  const nextUp = () => events().find((e) => !st.files[e.id]) || events()[events().length - 1];
  const curEv = () => events().find((e) => e.id === st.current) || nextUp();
  const pending = () => Object.values(st.files).filter((f) => f.sync !== 'sent').sort((a, b) => a.savedAt - b.savedAt);
  const draftOf = (ev) => st.drafts[ev.id] || (st.payloads[ev.id] ? SD.entry.draftFrom(config(), ev, st.payloads[ev.id]) : SD.entry.blankDraft(config(), ev));
  function isDirty(ev) {
    if (!st.drafts[ev.id]) return false;
    const rs = SD.entry.rows(config(), ev, st.drafts[ev.id]);
    if (rs.some((r) => r.m.some((v) => typeof v === 'number' && !isFinite(v)))) return true;
    const p = st.payloads[ev.id];
    if (p) return J.makePayload({ eventId: ev.id, version: 0, device: 'x', savedAt: 0 }, rs).rows.map((r) => JSON.stringify(r)).join() !== p.rows.map((r) => JSON.stringify(r)).join();
    return !SD.entry.sameDraft(st.drafts[ev.id], SD.entry.blankDraft(config(), ev));
  }

  function render() {
    if (!st.deviceName) root().innerHTML = nameHtml();
    else if (!st.checkIn) root().innerHTML = checkInHtml();
    else if (!station()) root().innerHTML = `<div class="checkin"><div class="checkin-card"><h1>This station is not in the current setup</h1><p class="muted">The setup changed after you checked in. Your saved results are safe.</p><button class="btn primary big" data-act="checkout">Check out</button></div></div>`;
    else { root().innerHTML = mainHtml(); mountEntry(); }
  }

  function nameHtml() {
    return `<div class="checkin"><div class="checkin-card">
      <div class="brand-mark lg">JC</div>
      <div class="eyebrow">${APP ? 'Sports Day · first-time setup' : 'Backup station · first-time setup'}</div>
      <h1>Name this device</h1>
      <p class="muted">${APP ? 'Use the name on its label, like <b>iPad-01</b>. It is saved with every result so HQ knows where it came from.' : 'Use something HQ will recognise, like <b>Laptop-Javelin</b> or <b>iPad-06 (browser)</b>. It is saved with every result. Use this page only if the iPad app is not working.'}</p>
      <input id="st-name" class="big-input" placeholder="${APP ? 'iPad-01' : 'Laptop-Javelin'}" autocomplete="off">
      <button class="btn primary big block" data-act="name">Continue</button>
    </div></div>`;
  }

  function checkInHtml() {
    const locks = SD.hqdb.state.checkins || {};
    const locked = st.lockedStation && config().stations.find((x) => x.id === st.lockedStation);
    const choices = locked ? [locked] : config().stations;
    return `<div class="checkin"><div class="checkin-card">
      ${APP ? `<button class="btn ghost sm gear" data-act="settings" aria-label="Settings">${icon('gear')}Settings</button>` : ''}
      <div class="brand-mark lg">JC</div>
      <div class="eyebrow">${esc(config().title)} · ${APP ? 'Check in' : 'Backup station check-in'}</div>
      <h1>Who is running this station?</h1>
      <p class="muted">This device is <b>${esc(st.deviceName)}</b>. A station can only be open on one device at a time${SD.cloud.configured() ? ', checked with the Google Sheet' : ''}.</p>
      <label class="field-label" for="st-station">Your name</label>
      <select id="st-station" class="big-select">
        <option value="">Choose your name</option>
        ${choices.map((s) => `<option value="${esc(s.id)}" ${selStation === s.id ? 'selected' : ''}>${esc(s.teacher)} · ${esc(s.name)}${locks[s.id] ? ` (in use on ${esc(locks[s.id].device)})` : ''}</option>`).join('')}
      </select>
      <button class="btn primary big block" data-act="checkin" ${selStation ? '' : 'disabled'}>Check in</button>
      <p class="muted sm">${SD.cloud.configured() ? icon('cloud') + ' Connected to the Google Sheet.' : icon('wifiOff') + ' Not connected to the Google Sheet. Results still save here and can be sent by QR code or CSV.'} · ${config().stations.length} stations · ${config().events.length} events${locked ? ` · <b>Locked to ${esc(locked.name)}</b>` : ''}</p>
    </div></div>`;
  }

  function chip(ev) {
    const f = st.files[ev.id];
    if (isDirty(ev)) return '<span class="chip warn">Unsaved</span>';
    if (f && f.sync === 'sent') return `<span class="chip ok">Sent${f.version > 1 ? ' · v' + f.version : ''}</span>`;
    if (f) return `<span class="chip info">Saved here${f.version > 1 ? ' · v' + f.version : ''}</span>`;
    if (ev.id === (nextUp() || {}).id) return '<span class="chip gold">Up next</span>';
    return '';
  }

  function mainHtml() {
    const s = station();
    const ev = curEv();
    const n = pending().length;
    return `<header class="st-head">
        <div class="st-brand"><span class="brand-mark">JC</span><div><div class="st-title">${esc(s.name)}</div><div class="st-sub">${esc(s.teacher)} · ${esc(st.deviceName)}${APP ? '' : ' · backup station'}</div></div></div>
        <div class="st-head-actions">
          <button class="net-chip ${n ? 'off' : 'on'}" data-act="outbox">${icon(navigator.onLine ? 'wifi' : 'wifiOff')}<span>${n ? n + ' waiting' : Object.keys(st.files).length ? 'All sent' : 'Nothing to send'}</span></button>
          ${APP ? `<button class="btn on-dark" data-act="settings" aria-label="Settings">${icon('gear')}<span>Settings</span></button>` : ''}
          <button class="btn on-dark" data-act="checkout">${icon('logout')}<span>Check out</span></button>
        </div>
      </header>
      ${st.lastError && SD.cloud.configured() ? `<div class="st-note bad">${icon('alert')}<span><b>Not reaching HQ:</b> ${esc(st.lastError)} Results are safe on this ${APP ? 'device' : 'browser'} and send by themselves once it works.</span><button class="btn ghost sm" data-act="retry">Try now</button></div>` : ''}
      ${st.checkIn.note && !st.checkIn.confirmed ? `<div class="st-note">${icon('radio')} ${esc(st.checkIn.note)}${st.lastError ? '' : ' Retrying by itself.'}</div>` : ''}
      <div class="st-body">
        <nav class="st-rail" aria-label="Station events">
          <div class="rail-h">${esc(s.where)} · ${events().length} events</div>
          ${events().length > 16 ? `<select id="st-sport" class="rail-filter" aria-label="Show sport"><option value="">All sports</option>${[...new Set(events().map((e) => e.sportName))].map((n) => `<option ${n === sportFilter ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}
          <ol class="ev-list">${events().filter((e) => !sportFilter || events().length <= 16 || e.sportName === sportFilter || e.id === ev.id).map((e) => `<li><button class="ev-item ${e.id === ev.id ? 'is-active' : ''}" data-ev="${esc(e.id)}"><span class="ev-time">${esc(e.time || '--:--')}</span><span class="ev-name">${esc(e.title)}</span><span class="ev-chip">${chip(e)}</span></button></li>`).join('')}</ol>
        </nav>
        <section class="st-entry" aria-label="Results entry">
          <div class="entry-head">
            <div>
              <div class="eyebrow">${esc(ev.time || '')} · ${esc(s.where)}</div>
              <h2>${esc(ev.title)}</h2>
              ${config().records[ev.id] ? `<div class="rec-line">${icon('trophy')}School record <b>${J.formatMark(ev.kind, config().records[ev.id].value)}</b> · ${esc(config().records[ev.id].holder)} ${config().records[ev.id].set ? '(' + esc(config().records[ev.id].set) + ')' : ''}</div>` : ''}
            </div>
            <div class="file-state">${fileState(ev)}</div>
          </div>
          <p class="hint">${ev.kind === 'field' ? 'Type metres, like 4.05. Tap X for a foul. The best attempt counts.' : 'Type times like 15.01 or 3:07.32. Leave it blank if they did not finish.'}</p>
          <div id="st-entry-box">${SD.entry.render(config(), ev, draftOf(ev), 'st')}</div>
          <div class="entry-foot">
            <div class="foot-info" id="st-foot"></div>
            <div class="foot-actions"><button class="btn ghost" data-act="discard" id="st-discard" hidden>Undo changes</button><button class="btn primary big" data-act="save" id="st-save">Save results</button></div>
          </div>
        </section>
      </div>`;
  }

  function fileState(ev) {
    const f = st.files[ev.id];
    if (!f) return '<span class="chip">Not saved yet</span>';
    return `<div class="fs-line">Saved v${f.version} at ${clock(f.savedAt)}</div>${f.sync === 'sent' ? `<span class="chip ok">${icon('check')}Sent ${clock(f.sentAt)}</span>` : `<span class="chip info">Saved on this ${APP ? 'device' : 'browser'}</span>`}`;
  }

  function mountEntry() {
    const ev = curEv();
    const box = document.getElementById('st-entry-box');
    const refresh = () => {
      const r = SD.entry.patch(box, config(), ev, draftOf(ev));
      const dirty = isDirty(ev);
      const f = st.files[ev.id];
      document.getElementById('st-foot').innerHTML = `<b>${r.ranked.entrants}</b> ${SD.entry.open(config()) ? (r.ranked.entrants === 1 ? 'result' : 'results') : `of ${config().forms.length} forms have a result`}${r.record ? ` · <span class="rec-flag">${icon('star')}New record on screen</span>` : ''}${dirty ? ' · <span class="unsaved">Unsaved changes</span>' : ''}`;
      const btn = document.getElementById('st-save');
      btn.disabled = !!f && !dirty;
      btn.textContent = f ? (dirty ? `Save changes as v${f.version + 1}` : `Saved as v${f.version}`) : 'Save results';
      document.getElementById('st-discard').hidden = !(dirty && f);
      const c = root().querySelector(`[data-ev="${ev.id}"] .ev-chip`);
      if (c) c.innerHTML = chip(ev);
    };
    SD.entry.bind(box, { config: config(), event: ev, getDraft: () => draftOf(ev), setDraft: (d) => { st.drafts[ev.id] = d; save(); }, onChange: refresh });
    refresh();
  }

  /* ---------- saving ---------- */
  function onSave() {
    const ev = curEv();
    const rows = SD.entry.rows(config(), ev, draftOf(ev));
    const v = J.validate(ev.kind, rows, config().records[ev.id], SD.entry.labelFor(config(), ev));
    if (v.errors.length) { modal({ tone: 'bad', icon: 'alert', eyebrow: 'Not saved', title: 'Fix these before saving', body: list(v.errors), actions: [{ label: 'Go back and fix', kind: 'primary' }] }); return; }
    const f = st.files[ev.id];
    if (v.warnings.length || f) {
      modal({
        tone: 'warn', icon: 'alert', eyebrow: 'Not saved yet', title: v.warnings.length ? 'Check these results' : 'Replace the saved results?',
        body: (f ? `<div class="note warn">This replaces version ${f.version} with version ${f.version + 1}. HQ keeps both, but changing results after an event is not recommended. Tell HQ by radio.</div>` : '') + (v.warnings.length ? '<p>These look unusual. Check them with the officials, then save.</p>' + list(v.warnings) : ''),
        actions: [{ label: 'Go back and check' }, { label: f ? `Save version ${f.version + 1}` : 'Save anyway', kind: 'primary', onClick: () => { doSave(ev, rows, v.warnings.map((w) => 'Saved despite warning: ' + w)); return true; } }],
      });
      return;
    }
    doSave(ev, rows, []);
  }

  function doSave(ev, rows, flags) {
    const prev = st.files[ev.id];
    const p = J.makePayload({ eventId: ev.id, version: prev ? prev.version + 1 : 1, device: st.deviceName, deviceUid: st.deviceUid, teacher: st.checkIn.teacher, station: st.checkIn.station, savedAt: Date.now(), configVersion: config().version, appVersion: APP_VERSION, flags }, rows);
    const before = JSON.stringify(st);
    st.payloads[ev.id] = p;
    st.files[ev.id] = { eventId: ev.id, version: p.version, savedAt: p.savedAt, sync: 'pending', sentAt: 0 };
    delete st.drafts[ev.id];
    const ok = save() && (SD.store.get(KEY, {}).payloads || {})[ev.id] && SD.store.get(KEY, {}).payloads[ev.id].hash === p.hash;
    if (!ok) {
      Object.assign(st, JSON.parse(before));
      showFailed(ev, p);
      return;
    }
    if (st.autoCsv) SD.ui.download(`${ev.file}_v${p.version}.csv`, J.payloadCsv(config(), p));
    const rk = J.rank(ev.kind, p.rows);
    const rc = J.recordCheck(ev.kind, rk, config().records[ev.id]);
    render();
    showSaved(ev, p, rk, rc);
    if (rc) toast('New school record. Radio HQ now.', 'gold');
    sync(true);
  }

  function showSaved(ev, p, rk, rc) {
    const evs = events();
    const next = evs[evs.findIndex((e) => e.id === ev.id) + 1];
    modal({
      tone: 'ok', icon: 'check', eyebrow: 'Saved', title: 'Results saved',
      body: `${rc ? `<div class="record-banner">${icon('star')}<div><div class="rb-k">New school record</div><div class="rb-main">${esc(rc.row.name)} · ${esc(J.classLabel(config(), ev, rc.row.form))} · ${J.formatMark(ev.kind, rc.row.best)}</div><div class="rb-sub">Beats ${J.formatMark(ev.kind, rc.old.value)} set by ${esc(rc.old.holder)}. Radio HQ now so it can be announced.</div></div></div>` : ''}
        <div class="saved-file">${icon('file')}<div><b>${esc(ev.file)}_v${p.version}.csv</b><span>${rk.entrants} results · saved ${clock(p.savedAt)} · kept on this ${APP ? "device" : "browser"}${st.autoCsv ? ' and downloaded as a CSV' : ''}</span></div></div>
        <ol class="podium">${rk.podium.slice(0, 3).map((r) => `<li>${medal(r.place)}<span class="pn">${esc(r.name)}</span>${houseTag(J.classLabel(config(), ev, r.form), r.form)}<b>${J.formatMark(ev.kind, r.best)}</b></li>`).join('')}</ol>
        <div class="radio-line">${icon('radio')}<div><b>Radio HQ:</b> “${esc(ev.title)} saved${rc ? ', with a new school record' : ''}.” Then wait for the green light.</div></div>`,
      actions: [
        { label: 'QR for runner', icon: 'qr', onClick: () => { showQR(p); return true; } },
        next ? { label: 'Next: ' + next.title, kind: 'primary', icon: 'arrow', onClick: () => { st.current = next.id; save(); render(); } } : { label: 'Done', kind: 'primary' },
      ],
    });
  }

  function showFailed(ev, p) {
    modal({
      tone: 'bad', icon: 'alert', eyebrow: 'Save failed', title: "This browser couldn't save", wide: true, sticky: true,
      body: `<p>The browser storage is full or blocked. <b>Take a photo of this screen now.</b> HQ scans the code from the photo.</p>
        <div class="fail-grid"><div class="qr-box">${qrSvg(J.toQR(p))}<div class="qr-cap">${esc(ev.title)} · v${p.version}</div></div>
        <div class="table-wrap"><table class="mini-table"><thead><tr><th>Place</th><th>Form</th><th>Name</th><th>Mark</th></tr></thead><tbody>${J.rank(ev.kind, p.rows).rows.slice().sort((a, b) => (a.place || 99) - (b.place || 99)).map((r) => `<tr><td>${r.place || '–'}</td><td>${esc(J.classLabel(config(), ev, r.form))}</td><td>${esc(r.name || 'Did not compete')}</td><td>${J.formatMark(ev.kind, r.best)}</td></tr>`).join('')}</tbody></table></div></div>`,
      actions: [
        { label: 'Download CSV instead', icon: 'download', onClick: () => { SD.ui.download(`${ev.file}_v${p.version}.csv`, J.payloadCsv(config(), p)); return true; } },
        { label: 'Photo taken, close', kind: 'primary' },
      ],
    });
  }

  function showQR(p) {
    const ev = J.eventOf(config(), p.eventId);
    modal({
      icon: 'qr', eyebrow: 'Runner handoff', title: `${ev ? ev.title : p.eventId} · v${p.version}`,
      body: `<div class="qr-wrap"><div class="qr-box">${qrSvg(J.toQR(p))}</div><div class="qr-side"><p><b>Runner:</b> take a photo of this code and bring it to HQ.</p><ul class="facts"><li>All ${p.rows.length} rows are inside the code</li><li>Checksum ${esc(p.hash)}: a bad photo is refused, never half-imported</li><li>Safe to send twice</li></ul></div></div>`,
      actions: [{ label: 'Done', kind: 'primary' }],
    });
  }

  /* ---------- sending ---------- */
  // A check-out made with no connection is reported to HQ at the next contact (as the app does).
  async function sendCheckout() {
    const pc = st.pendingCheckout;
    if (!pc || !SD.cloud.configured()) return;
    try {
      await SD.cloud.call('checkout', { station: pc.station, teacher: pc.teacher, deviceUid: st.deviceUid, device: st.deviceName, pending: pending().length, configVersion: config().version, appVersion: APP_VERSION }, 15000);
      if (st.pendingCheckout === pc) { st.pendingCheckout = null; save(); }
    } catch (e) { /* tried again at the next sync */ }
  }
  // While someone is typing or a dialog is open, background syncing must not redraw the screen.
  const busy = () => SD.ui.modalOpen() || (!!document.activeElement && root().contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName));
  let lastBeat = 0;
  // A check-in made while HQ could not be reached is confirmed as soon as it can (as the app does).
  async function confirmCheckin() {
    const ci = st.checkIn;
    try {
      await SD.cloud.call('checkin', { station: ci.station, teacher: ci.teacher, device: st.deviceName, deviceUid: st.deviceUid, pending: pending().length, configVersion: config().version, appVersion: APP_VERSION }, 15000);
      if (st.checkIn === ci) { ci.confirmed = true; ci.note = ''; }
    } catch (err) {
      if (err.info && err.info.held) { ci.note = err.message; return; }
      throw err;
    }
  }
  // One pass: report a pending check-out, confirm the check-in, send waiting files, say "still here".
  async function sync(quiet) {
    if (syncing) return;
    if (!SD.cloud.configured()) { if (!quiet) toast('Not connected to the Google Sheet. Settings › Connection to HQ, or use the QR code.', 'bad'); return; }
    syncing = true;
    try {
      if (st.pendingCheckout) await sendCheckout();
      if (st.checkIn && !st.checkIn.confirmed) await confirmCheckin();
      const files = pending().map((f) => st.payloads[f.eventId]).filter(Boolean);
      if (files.length) {
        const r = await SD.cloud.call('submit', { files, source: APP ? 'Wi-Fi sync' : 'Backup station', device: st.deviceName, deviceUid: st.deviceUid, teacher: st.checkIn ? st.checkIn.teacher : '', station: st.checkIn ? st.checkIn.station : '', pending: files.length, configVersion: config().version, appVersion: APP_VERSION });
        r.results.forEach((x, i) => {
          const f = st.files[files[i].eventId];
          if (f && f.version === files[i].version && x.outcome !== 'rejected') { f.sync = 'sent'; f.sentAt = Date.now(); }
        });
        toast(`Sent ${files.length} file${files.length === 1 ? '' : 's'} to HQ`);
      } else if (st.checkIn && st.checkIn.confirmed && Date.now() - lastBeat > 55000) {
        await SD.cloud.call('heartbeat', { device: st.deviceName, deviceUid: st.deviceUid, teacher: st.checkIn.teacher, station: st.checkIn.station, pending: 0, configVersion: config().version, appVersion: APP_VERSION }, 15000);
        lastBeat = Date.now();
      }
      st.lastError = '';
    } catch (e) {
      st.lastError = e.message;
      st.lastErrorAt = Date.now();
      if (!quiet) toast(e.message, 'bad');
    } finally {
      syncing = false;
      save();
      if (st.checkIn && !busy()) render();
      refreshOutbox();
    }
  }
  function sendToLocalHQ() {
    const files = pending().map((f) => st.payloads[f.eventId]);
    const out = SD.hqdb.importPayloads(files, 'Backup station');
    out.forEach((x) => { if (x.outcome !== 'rejected') { st.files[x.p.eventId].sync = 'sent'; st.files[x.p.eventId].sentAt = Date.now(); } });
    save();
    render();
    toast(`Added ${files.length} file${files.length === 1 ? '' : 's'} to this computer's HQ dashboard`);
  }

  function outboxInner() {
    const files = Object.values(st.files).sort((a, b) => b.savedAt - a.savedAt);
    return `<div class="conn ${SD.cloud.configured() && navigator.onLine ? 'on' : 'off'}">${icon(SD.cloud.configured() ? 'cloud' : 'wifiOff')}<div><b>${SD.cloud.configured() ? 'Connected to the Google Sheet' : 'Not connected to the Google Sheet'}</b><span>${SD.cloud.configured() ? 'Waiting files send when you save or press Send.' : 'Send by QR code or CSV, or add them to this computer\'s HQ dashboard if HQ uses this computer.'}</span></div></div>
      ${files.length ? `<ul class="file-list">${files.map((f) => { const ev = J.eventOf(config(), f.eventId); return `<li><div class="fl-main"><b>${esc(ev ? ev.file : f.eventId)}_v${f.version}.csv</b><span>saved ${clock(f.savedAt)}</span></div>${f.sync === 'sent' ? `<span class="chip ok">Sent ${clock(f.sentAt)}</span>` : '<span class="chip warn">Waiting</span>'}<div class="fl-act"><button class="btn ghost sm" data-qr="${esc(f.eventId)}">${icon('qr')}QR</button><button class="btn ghost sm" data-csv="${esc(f.eventId)}">${icon('download')}CSV</button></div></li>`; }).join('')}</ul>` : '<p class="empty">Nothing saved yet.</p>'}
      <label class="check"><input type="checkbox" id="st-autocsv" ${st.autoCsv ? 'checked' : ''}> Download a CSV file every time I save</label>`;
  }
  function refreshOutbox() { const b = document.getElementById('st-outbox'); if (b) b.innerHTML = outboxInner(); }
  function openOutbox() {
    modal({
      icon: 'inbox', eyebrow: st.deviceName, title: 'Saved results', wide: true,
      body: `<div id="st-outbox">${outboxInner()}</div>`,
      actions: [
        ...(SD.cloud.configured() || APP ? [] : [{ label: "Add to this computer's HQ dashboard", onClick: () => { sendToLocalHQ(); refreshOutbox(); return true; } }]),
        { label: 'Send waiting files now', kind: 'primary', icon: 'refresh', onClick: () => { sync(false); return true; } },
      ],
      onOpen: (m) => {
        m.addEventListener('click', (e) => {
          const q = e.target.closest('[data-qr]');
          const c = e.target.closest('[data-csv]');
          if (q) showQR(st.payloads[q.dataset.qr]);
          if (c) { const p = st.payloads[c.dataset.csv]; const ev = J.eventOf(config(), p.eventId); SD.ui.download(`${ev ? ev.file : p.eventId}_v${p.version}.csv`, J.payloadCsv(config(), p)); }
        });
        m.addEventListener('change', (e) => { if (e.target.id === 'st-autocsv') { st.autoCsv = e.target.checked; save(); } });
      },
    });
  }

  /* ---------- settings (entry app): the same options as the iPad app's Settings ---------- */
  function askPin() {
    modal({
      icon: 'lock', eyebrow: st.deviceName, title: 'Admin PIN',
      body: '<p class="muted">Settings are for HQ staff. Type the admin PIN.</p><input id="st-pin" class="big-input" type="password" inputmode="numeric" autocomplete="off">',
      actions: [{ label: 'Cancel' }, { label: 'Open settings', kind: 'primary', onClick: () => {
        const v = (document.getElementById('st-pin') || {}).value || '';
        if (v !== String(config().adminPin || '2027')) { toast('Wrong PIN', 'bad'); return true; }
        setTimeout(openSettings, 0);
      } }],
      onOpen: (m) => { const i = m.querySelector('#st-pin'); if (i) { i.focus(); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') m.querySelector('.modal-actions .btn.primary').click(); }); } },
    });
  }
  function settingsInner() {
    const c = config();
    const n = pending().length;
    return `<section class="set-sec"><h4>This device</h4>
        <div class="set-row"><input id="set-name" class="big-input" value="${esc(st.deviceName)}" autocomplete="off"><button class="btn ghost" data-set="name">Rename</button></div></section>
      <section class="set-sec"><h4>Connection to HQ</h4>
        <div class="conn ${SD.cloud.configured() && navigator.onLine ? 'on' : 'off'}">${icon(SD.cloud.configured() ? 'cloud' : 'wifiOff')}<div><b>${SD.cloud.configured() ? 'Connected to the Google Sheet' : 'Not connected'}</b><span>${SD.cloud.configured() ? 'Results send by themselves whenever there is internet.' : 'Scan HQ\'s "iPads without the app" code with the Camera, or paste the setup text below.'}</span></div></div>
        <textarea id="set-join" rows="2" placeholder="Paste the setup text from HQ (Setup › Copy setup text) or the join link"></textarea>
        <div class="set-row"><button class="btn ghost" data-set="join">Connect</button>${SD.cloud.configured() ? '<button class="btn ghost" data-set="disconnect">Disconnect</button>' : ''}</div></section>
      <section class="set-sec"><h4>Setup</h4>
        <p><b>${esc(c.title)}</b> · ${c.stations.length} stations · ${c.events.length} events · ${c.students.length} students · <span class="muted">${esc(SD.cfg.source())}</span></p>
        <button class="btn primary" data-set="download" ${SD.cloud.configured() ? '' : 'disabled'}>${icon('download')}Download setup from HQ</button></section>
      <section class="set-sec"><h4>Lock this device to a station</h4>
        <select id="set-lock" class="big-select"><option value="">Not locked (any teacher can check in)</option>${c.stations.map((x) => `<option value="${esc(x.id)}" ${st.lockedStation === x.id ? 'selected' : ''}>${esc(x.name)} · ${esc(x.teacher)}</option>`).join('')}</select></section>
      <section class="set-sec"><h4>Saving</h4>
        <label class="check"><input type="checkbox" id="set-csv" ${st.autoCsv ? 'checked' : ''}> Also download a CSV file every time results are saved</label>
        <p class="muted sm">Results are always kept on this device and sent to HQ. Saved files and QR codes: tap the Wi-Fi chip at the top.</p></section>
      <section class="set-sec danger"><h4>End event on this device</h4>
        <p class="muted sm">Clears this device's saved results and checks it out, ready for a new event. ${n ? `<b>${n} result file${n === 1 ? ' has' : 's have'} not been sent to HQ yet.</b>` : 'Everything has been sent to HQ.'}</p>
        <button class="btn danger" data-set="end">End event on this device…</button></section>`;
  }
  function openSettings() {
    modal({
      icon: 'gear', eyebrow: st.deviceName, title: 'Settings', wide: true,
      body: `<div id="st-settings">${settingsInner()}</div>`,
      actions: [{ label: 'Close', kind: 'primary', onClick: () => { render(); } }],
      onOpen: (m) => {
        const again = () => { const b = m.querySelector('#st-settings'); if (b) b.innerHTML = settingsInner(); };
        m.addEventListener('change', (e) => {
          if (e.target.id === 'set-lock') {
            st.lockedStation = e.target.value || null;
            if (st.lockedStation && st.checkIn && st.checkIn.station !== st.lockedStation) toast('Locked. Check out and back in to move to that station.');
            save(); toast(st.lockedStation ? 'Locked to this station' : 'Unlocked');
          }
          if (e.target.id === 'set-csv') { st.autoCsv = e.target.checked; save(); }
        });
        m.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-set]');
          if (!b) return;
          const k = b.dataset.set;
          try {
            if (k === 'name') {
              const v = J.cleanName(m.querySelector('#set-name').value);
              if (v.length < 3) { toast('Type a name of at least 3 characters.', 'bad'); return; }
              st.deviceName = v; save(); toast('Renamed'); again();
            }
            if (k === 'join') {
              const raw = m.querySelector('#set-join').value.trim();
              let j = null;
              try { j = JSON.parse(raw); } catch (err) { const h = /#join=(.+)$/.exec(raw); if (h) j = JSON.parse(decodeURIComponent(h[1])); }
              const url = j && (j.url || j.u), token = j && (j.token || j.t);
              if (!url || !token) { toast('That is not HQ setup text or a join link.', 'bad'); return; }
              SD.cloud.save(url, token);
              await SD.cloud.call('hello', { deviceUid: st.deviceUid, device: st.deviceName, appVersion: APP_VERSION }, 20000);
              toast('Connected to HQ'); again();
            }
            if (k === 'disconnect') { SD.cloud.save('', ''); toast('Disconnected. Results stay on this device.'); again(); }
            if (k === 'download') {
              b.disabled = true; b.textContent = 'Downloading…';
              const r = await SD.cloud.call('config', {}, 60000);
              SD.cfg.set(r.config, 'Downloaded from HQ');
              if (st.lockedStation && !r.config.stations.some((x) => x.id === st.lockedStation)) st.lockedStation = null;
              save(); toast(`Setup downloaded: ${r.config.stations.length} stations · ${r.config.events.length} events`); again();
            }
            if (k === 'end') endOnDevice();
          } catch (err) { toast(err.message, 'bad'); again(); }
        });
      },
    });
  }
  function endOnDevice() {
    const n = pending().length;
    modal({
      tone: 'bad', icon: 'alert', title: 'End event on this device?',
      body: `${n ? `<div class="note warn"><b>${n} result file${n === 1 ? ' is' : 's are'} not at HQ yet.</b> Send them first (tap the Wi-Fi chip › Send), or show HQ the QR codes. Ending deletes them from this device.</div>` : '<p>Everything saved here has reached HQ.</p>'}<p>This deletes the saved results on this device and checks it out. The setup and the device name are kept.</p>`,
      actions: [{ label: 'Cancel' }, { label: n ? `Delete ${n} unsent and end` : 'End event', kind: 'primary', onClick: () => {
        if (st.checkIn) st.pendingCheckout = { station: st.checkIn.station, teacher: st.checkIn.teacher, at: Date.now() };
        Object.assign(st, { checkIn: null, files: {}, payloads: {}, drafts: {}, current: null });
        save(); render(); sendCheckout(); toast('Event ended on this device');
      } }],
    });
  }

  /* ---------- events ---------- */
  function bind() {
    root().addEventListener('change', (e) => { if (e.target.id === 'st-station') { selStation = e.target.value || null; render(); } if (e.target.id === 'st-sport') { sportFilter = e.target.value; render(); } });
    root().addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'st-name') root().querySelector('[data-act="name"]').click(); });
    root().addEventListener('click', async (e) => {
      const evBtn = e.target.closest('[data-ev]');
      if (evBtn) { st.current = evBtn.dataset.ev; save(); render(); return; }
      const a = e.target.closest('[data-act]');
      if (!a) return;
      const act = a.dataset.act;
      if (act === 'name') {
        const v = J.cleanName(document.getElementById('st-name').value);
        if (v.length < 3) { toast('Type a name of at least 3 characters.', 'bad'); return; }
        st.deviceName = v; save(); render();
      }
      if (act === 'checkin') {
        const s = config().stations.find((x) => x.id === selStation);
        if (!s) return;
        let confirmed = false;
        let note = '';
        if (SD.cloud.configured()) {
          try {
            if (st.pendingCheckout) await sendCheckout();
            await SD.cloud.call('checkin', { station: s.id, teacher: s.teacher, device: st.deviceName, deviceUid: st.deviceUid, configVersion: config().version, appVersion: APP_VERSION }, 15000);
            confirmed = true;
          } catch (err) {
            if (err.info && err.info.held) { modal({ tone: 'warn', icon: 'lock', title: 'Station already in use', body: `<p>${esc(err.message)}</p>`, actions: [{ label: 'OK', kind: 'primary' }] }); return; }
            note = 'Not confirmed with HQ (' + err.message + '). Radio HQ to say you are checked in.';
          }
        } else note = 'Not connected to the Google Sheet, so the check-in could not be confirmed. Radio HQ.';
        st.checkIn = { station: s.id, teacher: s.teacher, at: Date.now(), confirmed, note };
        st.current = null;
        selStation = null;
        save(); render();
        if (confirmed) sync(true);
      }
      if (act === 'checkout') {
        const n = pending().length;
        modal({
          icon: 'logout', title: 'Check out?', body: `<p>Saved results stay in this browser${n ? `, including <b>${n} not yet sent to HQ</b>` : ''}.</p>`,
          actions: [{ label: 'Stay checked in' }, { label: 'Check out', kind: 'primary', onClick: () => {
            if (st.checkIn) st.pendingCheckout = { station: st.checkIn.station, teacher: st.checkIn.teacher, at: Date.now() };
            st.checkIn = null; save(); render();
            sendCheckout();
          } }],
        });
      }
      if (act === 'save') onSave();
      if (act === 'discard') { delete st.drafts[curEv().id]; save(); render(); }
      if (act === 'outbox') openOutbox();
      if (act === 'settings') askPin();
      if (act === 'retry') sync(false);
    });
    window.addEventListener('online', () => sync(true));
    setInterval(() => { if (navigator.onLine) sync(true); }, 30000);
    setTimeout(() => sync(true), 1500);
  }

  SD.station = { render, bind, state: st };
})(window.SD);
