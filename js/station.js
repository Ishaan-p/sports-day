/* JC Sports Day: the data-entry app (entry.html) and HQ's backup station (index.html).
   Sign in → checked in to your own station → pick the event with three dropdowns → fill the sheet → Save.
   Results are saved on the device first and sent to the Google Sheet whenever there is internet. */
window.SD = window.SD || {};
(function (SD) {
  'use strict';
  const J = window.JCSD;
  const { esc, icon, sportIcon, modal, toast, houseTag, medal, qrSvg, clock, list } = SD.ui;
  const KEY = 'jcsd-station-v2';
  // entry.html: the data-entry app in a browser (same flow as the iPad app). index.html: HQ's backup station.
  const APP = !!window.SD_ENTRY_APP;
  const APP_VERSION = APP ? 'web app 2' : 'web backup 2';

  const fresh = () => ({ deviceName: '', deviceUid: 'web-' + Math.random().toString(36).slice(2, 10), checkIn: null, files: {}, payloads: {}, drafts: {}, current: null, autoCsv: !APP, pendingCheckout: null });
  const st = Object.assign(fresh(), SD.store.get(KEY, {}));
  let selStation = null;
  let syncing = false;
  let formIdx = 0;
  let autoTried = false;
  const save = () => SD.store.set(KEY, st);
  const root = () => document.getElementById('station-app');
  const config = () => SD.cfg.get();
  const station = () => (st.checkIn ? config().stations.find((s) => s.id === st.checkIn.station) : null);
  const events = () => (station() ? J.stationEvents(config(), station().id) : []);
  const nextUp = () => events().find((e) => !st.files[e.id]) || events()[events().length - 1];
  const curEv = () => events().find((e) => e.id === st.current) || nextUp();
  const pending = () => Object.values(st.files).filter((f) => f.sync !== 'sent').sort((a, b) => a.savedAt - b.savedAt);
  const isLg = (ev) => J.isLeague(ev);
  const draftOf = (ev) => st.drafts[ev.id] || (isLg(ev)
    ? (st.payloads[ev.id] ? SD.league.draftFrom(config(), st.payloads[ev.id]) : SD.league.blankDraft())
    : (st.payloads[ev.id] ? SD.entry.draftFrom(config(), ev, st.payloads[ev.id]) : SD.entry.blankDraft(config(), ev)));
  const rowsFor = (ev, draft) => (isLg(ev) ? SD.league.rows(config(), draft) : SD.entry.rows(config(), ev, draft));
  const phone = () => window.matchMedia && window.matchMedia('(max-width: 720px)').matches;
  function isDirty(ev) {
    if (!st.drafts[ev.id]) return false;
    if (isLg(ev)) {
      const now = SD.league.rows(config(), st.drafts[ev.id]);
      const p = st.payloads[ev.id];
      return p ? !SD.league.sameRows(J.makePayload({ eventId: ev.id, version: 0, device: 'x', savedAt: 0 }, now).rows, p.rows) : now.length > 0;
    }
    const rs = SD.entry.rows(config(), ev, st.drafts[ev.id]);
    if (rs.some((r) => r.m.some((v) => typeof v === 'number' && !isFinite(v)))) return true;
    const p = st.payloads[ev.id];
    if (p) return J.makePayload({ eventId: ev.id, version: 0, device: 'x', savedAt: 0 }, rs).rows.map((r) => JSON.stringify(r)).join() !== p.rows.map((r) => JSON.stringify(r)).join();
    return !SD.entry.sameDraft(st.drafts[ev.id], SD.entry.blankDraft(config(), ev));
  }

  // The data-entry app names itself (rename it in Settings if you like): nothing to type before scanning.
  if (APP && !st.deviceName) { st.deviceName = 'iPad-' + Math.random().toString(36).slice(2, 6).toUpperCase(); save(); }
  // A station QR code was just scanned: if this device is checked in somewhere else, check out of there first
  // (anything not yet sent still goes to HQ), then the QR code signs in and checks in to the new station.
  (function followStationLink() {
    const want = SD.cloud.linkStation();
    if (!APP || !want || !st.checkIn || st.checkIn.station === want) return;
    st.pendingCheckout = { station: st.checkIn.station, teacher: st.checkIn.teacher, at: Date.now() };
    st.checkIn = null; st.current = null;
    save();
  })();

  function render() {
    const r = root();
    if (!r) return;
    if (!st.deviceName) r.innerHTML = nameHtml();
    else if (APP && !st.checkIn && !SD.auth.ok() && SD.auth.remembered() && !autoTried) { autoTried = true; r.innerHTML = `<div class="checkin"><div class="checkin-card"><div class="brand-mark lg">JC</div><h1>${SD.cloud.linkStation() ? 'Setting up your station…' : 'Signing you in…'}</h1><p class="muted">${SD.cloud.linkStation() ? 'Signing in and checking in from the station QR code.' : 'Using the sign-in link on this device.'}</p></div></div>`; SD.cloud.autoLogin(st.deviceName).then(afterLogin, (e) => { toast(e.message, 'bad'); render(); }); }
    else if (APP && !st.checkIn && !SD.auth.ok()) { r.innerHTML = `<div class="checkin">${loginBox()}</div>`; bindLoginBox(r); }
    else if (!st.checkIn) r.innerHTML = checkInHtml();
    else if (!station()) r.innerHTML = `<div class="checkin"><div class="checkin-card"><h1>This station is not in the current setup</h1><p class="muted">The setup changed after you checked in. Your saved results are safe.</p><button class="btn primary big" data-act="checkout">Check out</button></div></div>`;
    else { r.innerHTML = mainHtml(); mountEntry(); }
  }

  /* ---------- first screens ---------- */
  function nameHtml() {
    return `<div class="checkin"><div class="checkin-card">
      <div class="brand-mark lg">JC</div>
      <div class="eyebrow">${APP ? 'Sports Day · first-time setup' : 'Backup station · first-time setup'}</div>
      <h1>Name this device</h1>
      <p class="muted">${APP ? 'Use the name on its label, like <b>iPad-01</b>. It is saved with every result so HQ knows where it came from.' : 'Use something HQ will recognise, like <b>Laptop-Javelin</b>. It is saved with every result.'}</p>
      <input id="st-name" class="big-input" placeholder="${APP ? 'iPad-01' : 'Laptop-Javelin'}" autocomplete="off">
      <button class="btn primary big block" data-act="name">Continue</button>
    </div></div>`;
  }
  function loginBox() {
    return SD.ui.loginHtml({ eyebrow: `${config().title} · ${st.deviceName}`, title: 'Sign in', sub: 'Use the results login from HQ, then choose your station.', placeholder: 'results' })
      + `<button class="btn ghost sm gear" data-act="settings" aria-label="Settings">${icon('gear')}Settings</button>`;
  }
  function bindLoginBox(r) {
    SD.ui.bindLogin(r, { device: st.deviceName, onDone: afterLogin });
  }
  async function afterLogin(a) {
    toast(`Signed in as ${a.name.split(' · ')[0]}`);
    await refreshSetup(true);
    if (a.role !== 'hq' && a.station && a.station !== '*') {
      const s = config().stations.find((x) => x.id === a.station);
      if (s) { await checkIn(s); return; }
      toast('Your station is not in the setup on this device. Choose it below or ask HQ.', 'bad');
    }
    render();
  }
  async function refreshSetup(quiet) {
    try {
      const r = await SD.cloud.call('config', {}, 60000);
      SD.cfg.set(r.config, 'Downloaded from HQ');
    } catch (e) { if (!quiet) toast('Setup not downloaded: ' + e.message, 'bad'); }
  }

  // HQ logins and the HQ backup station choose any station.
  function checkInHtml() {
    const locks = SD.hqdb.state.checkins || {};
    const a = SD.auth.get();
    const choices = a && a.role !== 'hq' && a.station && a.station !== '*' ? config().stations.filter((s) => s.id === a.station) : config().stations;
    return `<div class="checkin"><div class="checkin-card">
      ${APP ? `<button class="btn ghost sm gear" data-act="settings" aria-label="Settings">${icon('gear')}Settings</button>` : ''}
      <div class="brand-mark lg">JC</div>
      <div class="eyebrow">${esc(config().title)} · ${APP ? 'Check in' : 'Backup station check-in'}</div>
      <h1>Which station are you?</h1>
      <p class="muted">This device is <b>${esc(st.deviceName)}</b>${a ? `, signed in as <b>${esc(a.name)}</b>` : ''}. A station can only be open on one device at a time.</p>
      <label class="field-label" for="st-station">Station</label>
      <select id="st-station" class="big-select">
        <option value="">Choose the station</option>
        ${choices.map((s) => `<option value="${esc(s.id)}" ${selStation === s.id ? 'selected' : ''}>${esc(s.teacher)} · ${esc(s.name)}${locks[s.id] ? ` (in use on ${esc(locks[s.id].device)})` : ''}</option>`).join('')}
      </select>
      <button class="btn primary big block" data-act="checkin" ${selStation ? '' : 'disabled'}>Check in</button>
      ${APP ? `<button class="btn ghost block" data-act="signout">${icon('logout')}Sign out</button>` : ''}
      <p class="muted sm">${SD.cloud.canSend() ? icon('cloud') + ' Connected to the Google Sheet.' : icon('wifiOff') + ' Not connected. Results still save here and can be sent by QR code or CSV.'} · ${config().stations.length} stations · ${config().events.length} events</p>
    </div></div>`;
  }

  async function checkIn(s) {
    let confirmed = false;
    let note = '';
    if (SD.cloud.canSend()) {
      try {
        if (st.pendingCheckout) await sendCheckout();
        await SD.cloud.call('checkin', { station: s.id, teacher: s.teacher, device: st.deviceName, deviceUid: st.deviceUid, configVersion: config().version, appVersion: APP_VERSION }, 15000);
        confirmed = true;
      } catch (err) {
        if (err.info && err.info.held) { modal({ tone: 'warn', icon: 'lock', title: 'Station already in use', body: `<p>${esc(err.message)}</p><p class="muted sm">If that iPad is broken, ask HQ to release the station (HQ › Setup › Check-in locks).</p>`, actions: [{ label: 'OK', kind: 'primary' }] }); render(); return; }
        if (err.auth) { toast(err.message, 'bad'); render(); return; }
        if (err.info && err.info.frozen) { modal({ tone: 'warn', icon: 'lock', title: 'Results entry is closed', body: `<p>${esc(err.message)}</p>`, actions: [{ label: 'OK', kind: 'primary' }] }); render(); return; }
        note = 'Not confirmed with HQ (' + err.message + '). Radio HQ to say you are checked in.';
      }
    } else note = 'Not connected to the Google Sheet, so the check-in could not be confirmed. Radio HQ.';
    st.checkIn = { station: s.id, teacher: s.teacher, at: Date.now(), confirmed, note };
    st.current = null;
    selStation = null;
    formIdx = 0;
    save(); render();
    if (confirmed) sync(true);
  }

  /* ---------- the event picker (three dropdowns, like the top of the paper sheet) ---------- */
  function evMark(e) {
    const f = st.files[e.id];
    return isDirty(e) ? ' ✎' : f && f.sync === 'sent' ? ' ✓' : f ? ' •' : '';
  }
  function pickerHtml(ev) {
    const evs = events();
    const sports = [...new Set(evs.map((e) => e.sportName))];
    const count = (fn) => { const l = evs.filter(fn); return `${l.filter((e) => st.files[e.id]).length}/${l.length}`; };
    const years = config().years.filter((y) => evs.some((e) => e.sportName === ev.sportName && e.year === y.id));
    const gens = J.GENDERS.filter((g) => evs.some((e) => e.sportName === ev.sportName && e.year === ev.year && e.gender === g.id));
    const find = (y, g) => evs.find((e) => e.sportName === ev.sportName && e.year === y && e.gender === g);
    const i = evs.indexOf(ev);
    const done = evs.filter((e) => st.files[e.id]).length;
    return `<div class="st-picker">
      ${sportIcon(ev.sportName, 'pick-ic')}
      <label class="pick"><span>Sport</span><select id="pk-sport" ${sports.length < 2 ? 'disabled' : ''}>${sports.map((n) => `<option value="${esc(n)}" ${n === ev.sportName ? 'selected' : ''}>${esc(n)}${sports.length > 1 ? ` (${count((e) => e.sportName === n)})` : ''}</option>`).join('')}</select></label>
      <label class="pick"><span>Year</span><select id="pk-year">${years.map((y) => `<option value="${esc(y.id)}" ${y.id === ev.year ? 'selected' : ''}>${esc(y.label)}${gens.length ? ` (${count((e) => e.sportName === ev.sportName && e.year === y.id)})` : ''}</option>`).join('')}</select></label>
      <label class="pick"><span>Category</span><select id="pk-gender">${gens.map((g) => { const e = find(ev.year, g.id); return `<option value="${g.id}" ${g.id === ev.gender ? 'selected' : ''}>${esc(g.label)}${e ? evMark(e) : ''}</option>`; }).join('')}</select></label>
      <div class="pick-nav">
        <button class="btn ghost sq" data-act="prev-ev" ${i <= 0 ? 'disabled' : ''} aria-label="Previous event">${icon('left')}</button>
        <button class="btn ghost" data-act="evlist" aria-label="All events">${icon('list')}<span>${done}/${evs.length}</span></button>
        <button class="btn ghost sq" data-act="next-ev" ${i >= evs.length - 1 ? 'disabled' : ''} aria-label="Next event">${icon('right')}</button>
      </div>
    </div>`;
  }
  function pickFrom(sport, year, gender) {
    const evs = events();
    const score = (e) => (e.sportName === sport ? 4 : 0) + (e.year === year ? 2 : 0) + (e.gender === gender ? 1 : 0);
    const best = evs.filter((e) => e.sportName === sport).sort((a, b) => score(b) - score(a))[0];
    if (best) selectEvent(best.id);
  }
  function selectEvent(id) { st.current = id; formIdx = 0; save(); render(); }
  function openEventList() {
    const evs = events();
    const sports = [...new Set(evs.map((e) => e.sportName))];
    modal({
      icon: 'list', eyebrow: station().name, title: 'Events at this station', wide: true,
      body: sports.map((n) => `<h4 class="sub-h ev-group">${sportIcon(n)}${esc(n)}</h4><div class="ev-grid">${evs.filter((e) => e.sportName === n).map((e) => `<button class="ev-tile ${e.id === curEv().id ? 'on' : ''}" data-pick="${esc(e.id)}"><b>${esc(J.yearOf(config(), e.year).label)} · ${esc((J.GENDERS.find((g) => g.id === e.gender) || {}).label || '')}</b>${chip(e) || '<span class="chip">Not saved</span>'}</button>`).join('')}</div>`).join(''),
      actions: [{ label: 'Close', kind: 'primary' }],
      onOpen: (m) => m.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) { SD.ui.closeModal(); selectEvent(b.dataset.pick); } }),
    });
  }

  function chip(ev) {
    const f = st.files[ev.id];
    if (isDirty(ev)) return '<span class="chip warn">Unsaved</span>';
    if (f && f.sync === 'sent') return `<span class="chip ok">${icon('check')}Sent${f.version > 1 ? ' · v' + f.version : ''}</span>`;
    if (f) return `<span class="chip info">Saved here${f.version > 1 ? ' · v' + f.version : ''}</span>`;
    if (ev.id === (nextUp() || {}).id) return '<span class="chip gold">Up next</span>';
    return '';
  }

  /* ---------- main screen ---------- */
  function recordLine(ev) {
    if (isLg(ev)) return `<div class="rec-line">${icon('trophy')}Sports Day points by house: ${J.leagueOf(config()).final.join(' / ')}</div>`;
    const rec = config().records[ev.id];
    const p = st.payloads[ev.id];
    const mine = p ? J.recordCheck(ev.kind, J.rank(ev.kind, p.rows), rec) : null;
    if (mine && J.recordConfirmed(p, mine)) return `<div class="rec-line new">${icon('trophy')}New school record <b>${J.formatMark(ev.kind, mine.row.best)}</b> · ${esc(mine.row.name)} <span class="muted">(was ${J.formatMark(ev.kind, rec.value)})</span></div>`;
    if (rec) return `<div class="rec-line">${icon('trophy')}School record <b>${J.formatMark(ev.kind, rec.value)}</b> · ${esc(rec.holder)}${rec.set ? ' (' + esc(rec.set) + ')' : ''}</div>`;
    return `<div class="rec-line none">${icon('trophy')}No school record on file</div>`;
  }
  function banners() {
    const n = pending().length;
    const a = SD.auth.get();
    let out = '';
    if (APP && !a && n) out += `<div class="st-note bad">${icon('lock')}<span><b>Signed out.</b> ${n} saved result${n === 1 ? ' is' : 's are'} waiting on this device. Sign in to send ${n === 1 ? 'it' : 'them'}.</span><button class="btn primary sm" data-act="relogin">Sign in</button></div>`;
    else if (st.lastError && SD.cloud.canSend()) out += `<div class="st-note bad">${icon('alert')}<span><b>Not reaching HQ:</b> ${esc(st.lastError)} Results are safe on this ${APP ? 'device' : 'browser'} and send by themselves once it works.</span><button class="btn ghost sm" data-act="retry">Try now</button></div>`;
    const rs = SD.cloud.state();
    if (rs !== 'live') out += `<div class="st-note frozen">${icon('lock')}<span><b>${rs === 'stopped' ? 'HQ has stopped results entry.' : 'HQ has paused results.'}</b> Keep saving as normal: everything stays on this device and sends by itself when HQ ${rs === 'stopped' ? 'reopens it' : 'resumes'}.</span></div>`;
    if (st.checkIn.note && !st.checkIn.confirmed) out += `<div class="st-note">${icon('radio')}<span>${esc(st.checkIn.note)}${st.lastError ? '' : ' Retrying by itself.'}</span></div>`;
    return out;
  }
  function mainHtml() {
    const s = station();
    const ev = curEv();
    const n = pending().length;
    const a = SD.auth.get();
    return `<header class="st-head">
        <div class="st-brand"><span class="brand-mark">JC</span><div><div class="st-title">${esc(s.name)}</div><div class="st-sub">${esc(s.teacher)} · ${esc(st.deviceName)}${APP ? '' : ' · backup station'}</div></div></div>
        <div class="st-head-actions">
          <button class="net-chip ${n ? 'off' : 'on'}" data-act="outbox" aria-label="Saved results">${icon(navigator.onLine && (SD.cloud.canSend() || !APP) ? 'wifi' : 'wifiOff')}<span>${n ? n + ' waiting' : Object.keys(st.files).length ? 'All sent' : 'Nothing to send'}</span></button>
          ${APP ? `<button class="btn on-dark sq" data-act="settings" aria-label="Settings" title="Settings">${icon('gear')}</button>` : ''}
          <button class="btn on-dark" data-act="checkout" title="${a ? 'Signed in as ' + esc(a.user) : ''}">${icon('logout')}<span>${APP ? 'Sign out' : 'Check out'}</span></button>
        </div>
      </header>
      ${banners()}
      ${pickerHtml(ev)}
      <section class="st-entry" aria-label="Results entry">
        <div class="sheet-head">
          <div class="sh-main"><div class="eyebrow">${esc(s.where || '')}${ev.time ? ' · ' + esc(ev.time) : ''} · ${isLg(ev) ? 'Match log · teams from different houses' : ev.kind === 'field' ? `Best of ${ev.attempts} · metres . cm · X = foul` : 'Time: min : sec . 1/100'}</div>
            <h2>${esc(ev.title)}</h2>${recordLine(ev)}</div>
          <div class="file-state">${fileState(ev)}</div>
        </div>
        <div id="st-entry-box">${isLg(ev) ? SD.league.render(config(), ev, draftOf(ev)) : SD.entry.render(config(), ev, draftOf(ev), 'st', { cards: phone(), form: formIdx })}</div>
      </section>
      <footer class="entry-foot">
        <div class="foot-info" id="st-foot"></div>
        <div class="foot-actions"><button class="btn ghost" data-act="discard" id="st-discard" hidden>Undo</button><button class="btn primary big" data-act="save" id="st-save">${icon('check')}Save results</button></div>
      </footer>`;
  }

  function fileState(ev) {
    const f = st.files[ev.id];
    if (!f) return '<span class="chip">Not saved yet</span>';
    return `<div class="fs-line">Saved v${f.version} at ${clock(f.savedAt)}</div>${f.sync === 'sent' ? `<span class="chip ok">${icon('check')}At HQ ${clock(f.sentAt)}</span>` : `<span class="chip info">On this ${APP ? 'device' : 'browser'}</span>`}`;
  }

  function mountEntry() {
    const ev = curEv();
    const box = document.getElementById('st-entry-box');
    if (isLg(ev)) { mountLeague(ev, box); return; }
    const refresh = () => {
      const r = SD.entry.patch(box, config(), ev, draftOf(ev));
      const dirty = isDirty(ev);
      const f = st.files[ev.id];
      document.getElementById('st-foot').innerHTML = `<b>${r.ranked.entrants}</b> ${SD.entry.open(config()) ? (r.ranked.entrants === 1 ? 'result' : 'results') : `of ${config().forms.length} forms`}${r.record ? ` · <span class="rec-flag">${icon('star')}Record?</span>` : ''}${dirty ? ' · <span class="unsaved">Unsaved</span>' : ''}`;
      const btn = document.getElementById('st-save');
      btn.disabled = !!f && !dirty;
      btn.innerHTML = icon('check') + (f ? (dirty ? `Save v${f.version + 1}` : `Saved v${f.version}`) : 'Save results');
      document.getElementById('st-discard').hidden = !(dirty && f);
    };
    const showForm = (i, focus) => {
      formIdx = Math.max(0, Math.min(config().forms.length - 1, i));
      box.innerHTML = SD.entry.render(config(), ev, draftOf(ev), 'st', { cards: true, form: formIdx });
      refresh();
      if (focus) { const inp = box.querySelector('.form-card input[data-f=m]:not([disabled]), .form-card select'); if (inp) inp.focus(); }
    };
    SD.entry.bind(box, {
      config: config(), event: ev, getDraft: () => draftOf(ev), setDraft: (d) => { st.drafts[ev.id] = d; save(); }, onChange: refresh,
      onGoForm: (i) => showForm(i, false),
      onLastEnter: () => { if (box.querySelector('.form-card') && formIdx < config().forms.length - 1) showForm(formIdx + 1, true); else document.getElementById('st-save').focus(); },
    });
    refresh();
  }

  function mountLeague(ev, box) {
    const refresh = () => {
      const dirty = isDirty(ev);
      const f = st.files[ev.id];
      const lt = J.leagueTable(config(), SD.league.rows(config(), draftOf(ev)));
      document.getElementById('st-foot').innerHTML = `<b>${lt.played}</b> match${lt.played === 1 ? '' : 'es'}${lt.tie ? ' · <span class="unsaved">Tie: choose the order</span>' : ''}${dirty ? ' · <span class="unsaved">Unsaved</span>' : ''}`;
      const btn = document.getElementById('st-save');
      btn.disabled = !!f && !dirty;
      btn.innerHTML = icon('check') + (f ? (dirty ? `Save v${f.version + 1}` : `Saved v${f.version}`) : 'Save matches');
      document.getElementById('st-discard').hidden = !(dirty && f);
    };
    SD.league.bind(box, { config: config(), event: ev, getDraft: () => draftOf(ev), setDraft: (d) => { st.drafts[ev.id] = d; save(); }, onChange: refresh });
    refresh();
  }

  /* ---------- saving: checks → new-record confirmation → save ---------- */
  function onSave() {
    const ev = curEv();
    const rows = rowsFor(ev, draftOf(ev));
    const v = isLg(ev) ? J.validateLeague(config(), rows) : J.validate(ev.kind, rows, config().records[ev.id], SD.entry.labelFor(config(), ev));
    if (!isLg(ev)) { const c = SD.entry.check(config(), ev, draftOf(ev)); v.errors = c.errors.concat(v.errors); v.warnings = c.warnings.concat(v.warnings); }
    if (v.errors.length) { modal({ tone: 'bad', icon: 'alert', eyebrow: 'Not saved', title: 'Fix these before saving', body: list(v.errors), actions: [{ label: 'Go back and fix', kind: 'primary' }] }); return; }
    const f = st.files[ev.id];
    const warnFlags = v.warnings.map((w) => 'Saved despite warning: ' + w);
    if (v.warnings.length || f) {
      modal({
        tone: 'warn', icon: 'alert', eyebrow: 'Not saved yet', title: v.warnings.length ? 'Check these results' : 'Replace the saved results?',
        body: (f ? `<div class="note warn">This replaces version ${f.version} with version ${f.version + 1}. HQ keeps both. Tell HQ by radio.</div>` : '') + (v.warnings.length ? '<p>These look unusual. Check them with the officials, then save.</p>' + list(v.warnings) : ''),
        actions: [{ label: 'Go back and check' }, { label: f ? `Save version ${f.version + 1}` : 'Save anyway', kind: 'primary', onClick: () => { setTimeout(() => askRecord(ev, rows, warnFlags), 0); } }],
      });
      return;
    }
    askRecord(ev, rows, []);
  }
  // A mark that beats the school record must be confirmed by the teacher before it can replace the record.
  function askRecord(ev, rows, flags) {
    if (isLg(ev)) { doSave(ev, rows, flags); return; }
    const rec = config().records[ev.id];
    const rc = J.recordCheck(ev.kind, J.rank(ev.kind, rows), rec);
    if (!rc) { doSave(ev, rows, flags); return; }
    modal({
      tone: 'gold', icon: 'trophy', eyebrow: 'Check before saving', title: 'New school record?', sticky: true,
      body: `<div class="rec-compare">
          <div class="rc-new"><span class="eyebrow">Today</span><b>${J.formatMark(ev.kind, rc.row.best)}</b><span>${esc(rc.row.name || '–')} · ${esc(J.classLabel(config(), ev, rc.row.form))}</span></div>
          <div class="rc-vs">beats</div>
          <div class="rc-old"><span class="eyebrow">School record</span><b>${J.formatMark(ev.kind, rec.value)}</b><span>${esc(rec.holder)}${rec.set ? ' · ' + esc(rec.set) : ''}</span></div>
        </div>
        <p>Check the ${ev.kind === 'field' ? 'measurement' : 'time'} with the official now. <b>Only confirm if it is definitely right</b>: a confirmed mark becomes the new school record. If you are not sure, save without confirming and HQ will check it.</p>`,
      actions: [
        { label: 'Go back and check' },
        // doSave opens the "Saved" dialog, which replaces this one; return true so it is not closed straight after.
        { label: 'Save, HQ will check', onClick: () => { doSave(ev, rows, flags); return true; } },
        { label: 'Confirm new record', kind: 'primary', icon: 'trophy', onClick: () => { doSave(ev, rows, flags.concat([J.recordFlag(ev.kind, rc.row)])); return true; } },
      ],
    });
  }

  function doSave(ev, rows, flags) {
    SD.ui.closeModal();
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
    if (isLg(ev)) { render(); showLeagueSaved(ev, p); sync(true); return; }
    const rk = J.rank(ev.kind, p.rows);
    const rc = J.recordCheck(ev.kind, rk, config().records[ev.id]);
    render();
    showSaved(ev, p, rk, rc);
    if (rc && J.recordConfirmed(p, rc)) toast('New school record confirmed. Radio HQ now.', 'gold');
    sync(true);
  }

  function showSaved(ev, p, rk, rc) {
    const evs = events();
    const next = evs[evs.findIndex((e) => e.id === ev.id) + 1];
    const confirmed = rc && J.recordConfirmed(p, rc);
    modal({
      tone: 'ok', icon: 'check', eyebrow: 'Saved', title: 'Results saved',
      body: `${rc ? `<div class="record-banner ${confirmed ? '' : 'maybe'}">${icon('star')}<div><div class="rb-k">${confirmed ? 'New school record (confirmed)' : 'Possible record: HQ will check it'}</div><div class="rb-main">${esc(rc.row.name)} · ${esc(J.classLabel(config(), ev, rc.row.form))} · ${J.formatMark(ev.kind, rc.row.best)}</div><div class="rb-sub">Old record ${J.formatMark(ev.kind, rc.old.value)}, ${esc(rc.old.holder)}. Radio HQ now.</div></div></div>` : ''}
        <ol class="podium">${rk.podium.slice(0, 3).map((r) => `<li>${medal(r.place)}<span class="pn">${esc(r.name)}</span>${houseTag(J.classLabel(config(), ev, r.form), r.form)}<b>${J.formatMark(ev.kind, r.best)}</b></li>`).join('')}</ol>
        <div class="saved-file">${icon('file')}<div><b>${esc(ev.title)} · v${p.version}</b><span>${rk.entrants} results · saved ${clock(p.savedAt)} on this ${APP ? 'device' : 'browser'}${st.autoCsv ? ' and downloaded as a CSV' : ''} · sends to HQ by itself</span></div></div>`,
      actions: [
        { label: 'QR for runner', icon: 'qr', onClick: () => { showQR(p); return true; } },
        next ? { label: 'Next: ' + next.title, kind: 'primary', icon: 'arrow', onClick: () => { selectEvent(next.id); } } : { label: 'Done', kind: 'primary' },
      ],
      // Sending may have finished while this was open: redraw so the Wi-Fi chip is up to date.
      onClose: () => setTimeout(() => { if (st.checkIn && !busy()) render(); }, 0),
    });
  }

  function showLeagueSaved(ev, p) {
    const lt = J.leagueTable(config(), p.rows);
    modal({
      tone: 'ok', icon: 'check', eyebrow: 'Saved', title: 'Matches saved',
      body: `<div class="lg-houses">${lt.houses.map((h) => `<div class="lg-house h-${esc(h.house)}"><span class="lg-place">${['1st', '2nd', '3rd', '4th'][h.place - 1] || '–'}</span><b>${esc(h.name)}</b><span>${h.total} league pts</span><em>+${h.points}</em></div>`).join('')}</div>
        <div class="saved-file">${icon('file')}<div><b>${esc(ev.title)} · v${p.version}</b><span>${lt.played} matches · saved ${clock(p.savedAt)} on this ${APP ? 'device' : 'browser'} · sends to HQ by itself</span></div></div>`,
      actions: [{ label: 'QR for runner', icon: 'qr', onClick: () => { showQR(p); return true; } }, { label: 'Done', kind: 'primary' }],
      onClose: () => setTimeout(() => { if (st.checkIn && !busy()) render(); }, 0),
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
  async function sendCheckout() {
    const pc = st.pendingCheckout;
    if (!pc || !SD.cloud.canSend()) return;
    try {
      await SD.cloud.call('checkout', { station: pc.station, teacher: pc.teacher, deviceUid: st.deviceUid, device: st.deviceName, pending: pending().length, configVersion: config().version, appVersion: APP_VERSION }, 15000);
      if (st.pendingCheckout === pc) { st.pendingCheckout = null; save(); }
    } catch (e) { /* tried again at the next sync */ }
  }
  // While someone is typing or a dialog is open, background syncing must not redraw the screen.
  const busy = () => SD.ui.modalOpen() || (!!document.activeElement && !!root() && root().contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName));
  let lastBeat = 0;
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
    if (!SD.cloud.canSend()) {
      if (!quiet) toast(APP ? 'Signed out: sign in to send. Results are safe on this device.' : 'Not connected to the Google Sheet. Use the QR code or CSV.', 'bad');
      if (st.checkIn && !busy()) render();
      return;
    }
    syncing = true;
    try {
      if (st.pendingCheckout) await sendCheckout();
      if (st.checkIn && !st.checkIn.confirmed) await confirmCheckin();
      const files = pending().map((f) => st.payloads[f.eventId]).filter(Boolean);
      if (files.length) {
        const r = await SD.cloud.call('submit', { epoch: SD.cloud.epoch(), files, source: APP ? 'Wi-Fi sync' : 'Backup station', device: st.deviceName, deviceUid: st.deviceUid, teacher: st.checkIn ? st.checkIn.teacher : '', station: st.checkIn ? st.checkIn.station : '', pending: files.length, configVersion: config().version, appVersion: APP_VERSION });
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
      st.lastError = e.auth || (e.info && (e.info.reset || e.info.frozen)) ? '' : e.message;
      st.lastErrorAt = Date.now();
      if (!quiet) toast(e.message, e.info && e.info.frozen ? '' : 'bad');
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
  function relogin() {
    const a = SD.auth.get();
    modal({
      icon: 'lock', title: 'Sign in to send results', body: SD.ui.loginHtml({ eyebrow: st.deviceName, title: 'Sign in', user: a ? a.user : (st.lastUser || '') }),
      onOpen: (m) => SD.ui.bindLogin(m, { device: st.deviceName, onDone: (x) => { st.lastUser = x.user; save(); SD.ui.closeModal(); toast('Signed in'); sync(false); } }),
    });
  }

  function outboxInner() {
    const files = Object.values(st.files).sort((a, b) => b.savedAt - a.savedAt);
    return `<div class="conn ${SD.cloud.canSend() && navigator.onLine ? 'on' : 'off'}">${icon(SD.cloud.canSend() ? 'cloud' : 'wifiOff')}<div><b>${SD.cloud.canSend() ? 'Connected to the Google Sheet' : APP ? 'Signed out' : 'Not connected to the Google Sheet'}</b><span>${SD.cloud.canSend() ? 'Waiting files send by themselves whenever there is internet.' : 'Results stay here. Sign in to send them, or show HQ the QR codes.'}</span></div></div>
      ${files.length ? `<ul class="file-list">${files.map((f) => { const ev = J.eventOf(config(), f.eventId); return `<li><div class="fl-main"><b>${esc(ev ? ev.title : f.eventId)} · v${f.version}</b><span>saved ${clock(f.savedAt)}</span></div>${f.sync === 'sent' ? `<span class="chip ok">At HQ ${clock(f.sentAt)}</span>` : '<span class="chip warn">Waiting</span>'}<div class="fl-act"><button class="btn ghost sm" data-qr="${esc(f.eventId)}">${icon('qr')}QR</button><button class="btn ghost sm" data-csv="${esc(f.eventId)}">${icon('download')}CSV</button></div></li>`; }).join('')}</ul>` : '<p class="empty">Nothing saved yet.</p>'}
      <label class="check"><input type="checkbox" id="st-autocsv" ${st.autoCsv ? 'checked' : ''}> Download a CSV file every time I save</label>`;
  }
  function refreshOutbox() { const b = document.getElementById('st-outbox'); if (b) b.innerHTML = outboxInner(); }
  function openOutbox() {
    modal({
      icon: 'inbox', eyebrow: st.deviceName, title: 'Saved results', wide: true,
      body: `<div id="st-outbox">${outboxInner()}</div>`,
      actions: [
        ...(SD.cloud.canSend() || APP ? [] : [{ label: "Add to this computer's HQ dashboard", onClick: () => { sendToLocalHQ(); refreshOutbox(); return true; } }]),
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

  /* ---------- settings (entry app) ---------- */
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
    const a = SD.auth.get();
    return `<section class="set-sec"><h4>This device</h4>
        <div class="set-row"><input id="set-name" class="big-input" value="${esc(st.deviceName)}" autocomplete="off"><button class="btn ghost" data-set="name">Rename</button></div></section>
      <section class="set-sec"><h4>Sign-in and connection</h4>
        <div class="conn ${SD.cloud.canSend() && navigator.onLine ? 'on' : 'off'}">${icon(a ? 'shield' : 'lock')}<div><b>${a ? 'Signed in as ' + esc(a.user) : 'Not signed in'}</b><span>${a ? esc(a.name) + ' · until ' + clock(a.expires) : 'Sign in from the first screen.'}</span></div></div>
        <textarea id="set-join" rows="2" placeholder="Only if HQ asks: paste a new join link from HQ (Setup page)"></textarea>
        <div class="set-row"><button class="btn ghost" data-set="join">Use this link</button>${a ? '<button class="btn ghost" data-set="signout">Sign out</button>' : ''}</div></section>
      <section class="set-sec"><h4>Setup</h4>
        <p><b>${esc(c.title)}</b> · ${c.stations.length} stations · ${c.events.length} events · ${Object.keys(c.records).length} records · <span class="muted">${esc(SD.cfg.source())}</span></p>
        <button class="btn primary" data-set="download" ${SD.cloud.canSend() ? '' : 'disabled'}>${icon('download')}Download setup from HQ</button></section>
      <section class="set-sec"><h4>Saving</h4>
        <label class="check"><input type="checkbox" id="set-csv" ${st.autoCsv ? 'checked' : ''}> Also download a CSV file every time results are saved</label>
        <p class="muted sm">Results are always kept on this device and sent to HQ. Saved files and QR codes: tap the Wi-Fi chip at the top.</p></section>
      <section class="set-sec danger"><h4>End event on this device</h4>
        <p class="muted sm">Clears this device's saved results and signs out, ready for a new event. ${n ? `<b>${n} result file${n === 1 ? ' has' : 's have'} not been sent to HQ yet.</b>` : 'Everything has been sent to HQ.'}</p>
        <button class="btn danger" data-set="end">End event on this device…</button></section>`;
  }
  function openSettings() {
    modal({
      icon: 'gear', eyebrow: st.deviceName, title: 'Settings', wide: true,
      body: `<div id="st-settings">${settingsInner()}</div>`,
      actions: [{ label: 'Close', kind: 'primary', onClick: () => { render(); } }],
      onOpen: (m) => {
        const again = () => { const b = m.querySelector('#st-settings'); if (b) b.innerHTML = settingsInner(); };
        m.addEventListener('change', (e) => { if (e.target.id === 'set-csv') { st.autoCsv = e.target.checked; save(); } });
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
              const h = /#join=(.+)$/.exec(raw);
              let j = null;
              try { j = JSON.parse(h ? decodeURIComponent(h[1]) : raw); } catch (err) { j = null; }
              const url = j && (j.url || j.u);
              if (!url || !/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { toast('That is not a join link from HQ.', 'bad'); return; }
              SD.cloud.save(url, '');
              toast('Connection updated. Sign in again if asked.'); again();
            }
            if (k === 'signout') { SD.auth.signOut(); toast('Signed out. Results stay on this device.'); again(); }
            if (k === 'download') {
              b.disabled = true; b.textContent = 'Downloading…';
              const r = await SD.cloud.call('config', {}, 60000);
              SD.cfg.set(r.config, 'Downloaded from HQ');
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
      body: `${n ? `<div class="note warn"><b>${n} result file${n === 1 ? ' is' : 's are'} not at HQ yet.</b> Send them first (tap the Wi-Fi chip › Send), or show HQ the QR codes. Ending deletes them from this device.</div>` : '<p>Everything saved here has reached HQ.</p>'}<p>This deletes the saved results on this device and signs out. The setup and the device name are kept.</p>`,
      actions: [{ label: 'Cancel' }, { label: n ? `Delete ${n} unsent and end` : 'End event', kind: 'primary', onClick: () => {
        if (st.checkIn) st.pendingCheckout = { station: st.checkIn.station, teacher: st.checkIn.teacher, at: Date.now() };
        Object.assign(st, { checkIn: null, files: {}, payloads: {}, drafts: {}, current: null });
        save();
        sendCheckout().finally(() => { if (APP) SD.auth.signOut(); render(); });
        toast('Event ended on this device');
      } }],
    });
  }

  function checkOut() {
    const n = pending().length;
    modal({
      icon: 'logout', title: APP ? 'Sign out and check out?' : 'Check out?',
      body: `<p>Saved results stay on this ${APP ? 'device' : 'browser'}${n ? `, including <b>${n} not yet sent to HQ</b>. They send the next time anyone signs in on this device` : ''}.</p>${APP ? '<p class="muted sm">Sign out when you hand this device to someone else or at the end of your events.</p>' : ''}`,
      actions: [{ label: 'Stay' }, { label: APP ? 'Sign out' : 'Check out', kind: 'primary', onClick: () => {
        if (st.checkIn) st.pendingCheckout = { station: st.checkIn.station, teacher: st.checkIn.teacher, at: Date.now() };
        st.checkIn = null; save();
        sendCheckout().finally(() => { if (APP) SD.auth.signOut(); render(); });
      } }],
    });
  }

  /* ---------- events ---------- */
  function bind() {
    root().addEventListener('change', (e) => {
      const t = e.target;
      if (t.id === 'st-station') { selStation = t.value || null; render(); }
      const ev = st.checkIn && station() ? curEv() : null;
      if (!ev) return;
      if (t.id === 'pk-sport') pickFrom(t.value, ev.year, ev.gender);
      if (t.id === 'pk-year') pickFrom(ev.sportName, t.value, ev.gender);
      if (t.id === 'pk-gender') pickFrom(ev.sportName, ev.year, t.value);
    });
    root().addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'st-name') root().querySelector('[data-act="name"]').click(); });
    root().addEventListener('click', async (e) => {
      const a = e.target.closest('[data-act]');
      if (!a) return;
      const act = a.dataset.act;
      if (act === 'name') {
        const v = J.cleanName(document.getElementById('st-name').value);
        if (v.length < 3) { toast('Type a name of at least 3 characters.', 'bad'); return; }
        st.deviceName = v; save(); render();
      }
      if (act === 'checkin') { const s = config().stations.find((x) => x.id === selStation); if (s) await checkIn(s); }
      if (act === 'checkout') checkOut();
      if (act === 'signout') { SD.auth.signOut(); render(); }
      if (act === 'save') onSave();
      if (act === 'discard') { delete st.drafts[curEv().id]; save(); render(); }
      if (act === 'outbox') openOutbox();
      if (act === 'settings') askPin();
      if (act === 'retry') sync(false);
      if (act === 'relogin') relogin();
      if (act === 'evlist') openEventList();
      if (act === 'prev-ev' || act === 'next-ev') { const evs = events(); const i = evs.indexOf(curEv()) + (act === 'next-ev' ? 1 : -1); if (evs[i]) selectEvent(evs[i].id); }
    });
    window.addEventListener('online', () => sync(true));
    if (window.matchMedia) { const mq = window.matchMedia('(max-width: 720px)'); const re = () => { if (st.checkIn && !busy()) render(); }; if (mq.addEventListener) mq.addEventListener('change', re); }
    setInterval(() => { if (navigator.onLine) sync(true); }, 30000);
    setTimeout(() => sync(true), 1500);
  }

  // HQ started fresh: results on this device belong to the old data, so they are cleared (device name kept).
  SD.onReset((prev) => {
    const had = Object.keys(st.files).length || Object.keys(st.drafts).length || st.checkIn;
    Object.assign(st, { checkIn: null, files: {}, payloads: {}, drafts: {}, current: null, pendingCheckout: null, lastError: '' });
    save();
    if (had && prev) setTimeout(() => toast('HQ started fresh: old results on this device were cleared.'), 0);
    setTimeout(() => { if (!busy()) render(); }, 0);
  });

  SD.station = { render, bind, state: st };
})(window.SD);
