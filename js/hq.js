/* JC Sports Day website: the HQ dashboard (innovation team). */
window.SD = window.SD || {};
(function (SD) {
  'use strict';
  const J = window.JCSD;
  const { esc, icon, sportIcon, modal, toast, houseTag, medal, clock, list } = SD.ui;

  const PAGES = [
    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
    { id: 'events', label: 'Events', icon: 'events' },
    { id: 'inbox', label: 'Sync inbox', icon: 'inbox' },
    { id: 'review', label: 'Review', icon: 'check2' },
    { id: 'results', label: 'Results & exports', icon: 'sheet' },
    { id: 'records', label: 'Records', icon: 'trophy' },
    { id: 'scoring', label: 'Scoring', icon: 'sliders' },
    { id: 'setup', label: 'Setup', icon: 'gear' },
  ];
  const STATUS_CHIP = {
    received: '<span class="chip ok">Received</span>',
    live: '<span class="chip live"><i></i>Now</span>',
    awaiting: '<span class="chip warn">Awaiting results</span>',
    upcoming: '<span class="chip">Upcoming</span>',
  };
  const OUT_STYLE = { new: 'ok', updated: 'info', combined: 'info', duplicate: '', older: '', conflict: 'warn', rejected: 'bad', skipped: 'warn' };
  const outcomeChip = (o) => `<span class="chip ${OUT_STYLE[o] || ''}">${esc(J.OUTCOME_TEXT[o] || (o === 'skipped' ? 'Not imported' : o))}</span>`;
  const sourceIcon = (src) => icon(/QR/.test(src) ? 'qr' : /CSV|Backup/.test(src) ? 'file' : /HQ/.test(src) ? 'edit' : 'wifi');
  const ui = { page: 'dashboard', evTab: 'live', filters: { station: '', year: '', gender: '', status: '' }, q: '', recBroken: false };
  let stopCamera = null;

  const C = () => SD.cfg.get();
  const R = () => SD.hqdb.results();
  const now = () => Date.now();
  const statusOf = (e) => J.eventStatus(C(), e, R(), now());
  const pagesFor = (id) => PAGES.some((p) => p.id === id);

  function render() {
    if (stopCamera && ui.page !== 'inbox') { stopCamera(); stopCamera = null; }
    document.getElementById('hq-nav').innerHTML = navHtml();
    if (ui.page === 'inbox' && stopCamera && document.getElementById('inbox-log')) {
      document.getElementById('inbox-log').innerHTML = inboxLog();
      return;
    }
    const main = document.getElementById('hq-main');
    const pages = { dashboard, events, inbox, review, results, records, scoring, setup };
    main.innerHTML = pages[ui.page]();
    if (ui.page === 'results') renderMasterTable();
  }

  function navHtml() {
    const s = SD.hqdb.state;
    const got = Object.keys(R()).length;
    const issues = reviewCounts().total;
    return `<div class="side-brand"><span class="brand-mark">JC</span><div><b>Sports Day</b><span>HQ · ${esc(C().title)}</span></div></div>
      <ul class="side-nav">${PAGES.map((p) => `<li><button class="side-link ${ui.page === p.id ? 'is-on' : ''}" data-page="${p.id}" ${ui.page === p.id ? 'aria-current="page"' : ''}>
        ${icon(p.icon)}<span>${p.label}</span>${p.id === 'review' && issues ? `<em class="badge">${issues}</em>` : ''}${p.id === 'setup' && !SD.cloud.configured() ? '<em class="badge">!</em>' : ''}</button></li>`).join('')}</ul>
      <div class="side-foot">
        <div>${SD.cloud.configured() ? (s.lastError ? `<span class="dot bad"></span>Sheet problem` : `<span class="dot ok"></span>Sheet synced ${clock(s.lastPull)}`) : '<span class="dot warn"></span>Not connected to the Sheet'}</div>
        <div>${got} of ${C().events.length} events in${s.queue.length ? ` · ${s.queue.length} to upload` : ''}</div>
      </div>`;
  }

  function head(title, sub, right) {
    const s = SD.hqdb.state;
    const rs = SD.cloud.state();
    const stateChip = rs === 'live' ? '' : `<button class="chip ${rs === 'stopped' ? 'bad' : 'warn'}" data-page="setup">${icon('lock')}Results ${rs === 'stopped' ? 'stopped' : 'paused'}</button>`;
    right = stateChip + (right || '');
    const conn = SD.cloud.configured()
      ? (s.lastError ? `<button class="chip bad" data-page="setup">${icon('alert')}${esc(s.lastError.slice(0, 60))}</button>` : `<span class="chip ok">${icon('cloud')}Google Sheet · ${clock(s.lastPull)}</span>`)
      : `<button class="chip warn" data-page="setup">${icon('wifiOff')}This computer only</button>`;
    return `<header class="hq-head"><div><h1>${title}</h1><p>${sub}</p></div><div class="head-right">${right || ''}${conn}</div></header>`;
  }
  function counts() {
    const c = { received: 0, live: 0, awaiting: 0, upcoming: 0 };
    C().events.forEach((e) => { c[statusOf(e)]++; });
    return c;
  }

  /* ---------- dashboard ---------- */
  function dashboard() {
    const sc = SD.hqdb.scoring();
    const st = J.standings(C(), R(), sc);
    const c = counts();
    const recs = J.recordsBroken(C(), R());
    const rv = reviewCounts();
    return `${head('Sports Day Scoring', 'Results arrive from every station, merge automatically and score the houses live.')}
      <div class="stats">
        <button class="stat" data-page="events"><span class="stat-k">${icon('flag')}Events received</span><span class="stat-v">${c.received}<small>/ ${C().events.length}</small></span></button>
        <button class="stat ${c.awaiting ? 'is-warn' : ''}" data-page="review"><span class="stat-k">${icon('alert')}Awaiting results</span><span class="stat-v">${c.awaiting}</span><span class="stat-s">${c.awaiting ? 'Finished, not received yet' : 'Nothing missing'}</span></button>
        <button class="stat ${recs.length ? 'is-gold' : ''}" data-page="records"><span class="stat-k">${icon('trophy')}New records</span><span class="stat-v">${recs.filter((r) => r.confirmed).length}</span><span class="stat-s">${recs.filter((r) => !r.confirmed).length ? recs.filter((r) => !r.confirmed).length + ' to confirm' : 'Confirmed on the iPads or here'}</span></button>
        <button class="stat ${rv.total ? 'is-info' : ''}" data-page="review"><span class="stat-k">${icon('check2')}Things to review</span><span class="stat-v">${rv.total}</span></button>
      </div>
      <div class="dash">
        <section class="card d-lb">${leaderboard(st.totals)}</section>
        <section class="card d-ev">${eventsCard()}</section>
        <section class="card d-latest">${latestCard(sc)}</section>
        <section class="card d-st">${stationsCard()}</section>
        <section class="card d-year">${yearCard(st.byYear, st.totals)}</section>
        <section class="card d-rec">${recordsCard(recs)}</section>
        <section class="card d-strip">${scoringStrip(sc)}</section>
      </div>`;
  }
  function leaderboard(totals) {
    const hs = C().houses.map((h) => Object.assign({ pts: totals[h.id] || 0 }, h)).sort((a, b) => b.pts - a.pts);
    const max = hs[0].pts || 1;
    return `<div class="card-h"><h3>House leaderboard</h3><span class="muted sm">Live</span></div>
      <ol class="lb-list">${hs.map((h, i) => `<li class="lb-row h-${esc(h.id)}"><span class="lb-rank">${i + 1}</span><span class="lb-crest">${esc(h.id)}</span>
        <div class="lb-main"><div class="lb-name">${esc(h.name)}</div><div class="lb-bar"><i style="width:${Math.round((h.pts / max) * 100)}%"></i></div></div><span class="lb-pts">${h.pts}<small>pts</small></span></li>`).join('')}</ol>
      <div class="lb-foot">${hs[0].pts === 0 ? 'No points yet' : hs[0].pts === hs[1].pts ? 'Tied at the top' : `${esc(hs[0].name)} lead by ${hs[0].pts - hs[1].pts} points`}</div>`;
  }
  function eventsCard() {
    const tabs = [['live', 'Now'], ['awaiting', 'Awaiting'], ['upcoming', 'Up next'], ['received', 'Received']];
    let evs = C().events.filter((e) => statusOf(e) === ui.evTab);
    if (ui.evTab === 'received') evs = evs.sort((a, b) => R()[b.id].receivedAt - R()[a.id].receivedAt);
    return `<div class="card-h"><h3>Events</h3><button class="link" data-page="events">View all</button></div>
      <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${ui.evTab === k}" class="tab ${ui.evTab === k ? 'on' : ''}" data-tab="${k}">${l}<em>${C().events.filter((e) => statusOf(e) === k).length}</em></button>`).join('')}</div>
      ${evs.length ? `<ul class="ev-rows">${evs.slice(0, 7).map((e) => `<li><button class="ev-row" data-open-ev="${esc(e.id)}"><span class="ev-t">${esc(e.time || '')}</span><span class="ev-n">${sportIcon(e.sportName, 'sm')}<span><b>${esc(e.title)}</b><span>${esc(stationName(e.station))}</span></span></span>${STATUS_CHIP[statusOf(e)]}</button></li>`).join('')}</ul>`
        : `<p class="empty">${ui.evTab === 'awaiting' ? 'Every finished event has reached HQ.' : 'Nothing here right now.'}</p>`}`;
  }
  const stationName = (id) => {
    if (id === J.ANY_STATION) return 'Any station';
    const names = String(id || '').split(',').filter(Boolean).map((x) => (C().stations.find((s) => s.id === x) || { name: x }).name);
    return names.length > 2 ? names[0] + ' +' + (names.length - 1) + ' more' : names.join(' + ');
  };
  const teacherOf = (ev) => J.stationIdsOf(ev).map((x) => (C().stations.find((s) => s.id === x) || {}).teacher).filter(Boolean).join(', ');
  // Which stations have sent results for this event (several teachers may record the same event).
  const savedBy = (res) => J.payloadsOf(res).map((p) => p.station);
  function latestCard(sc) {
    const res = Object.values(R()).sort((a, b) => b.receivedAt - a.receivedAt)[0];
    if (!res) return '<div class="card-h"><h3>Latest result</h3></div><p class="empty">No results yet. They appear here as stations sync.</p>';
    const ev = J.eventOf(C(), res.eventId);
    if (!ev) return '<div class="card-h"><h3>Latest result</h3></div><p class="empty">The latest result is for an event not in the current setup.</p>';
    if (J.isLeague(ev)) {
      const lt = J.leagueTable(C(), J.rowsOf(res));
      return `<div class="card-h"><h3>Latest result</h3><button class="link" data-open-ev="${esc(ev.id)}">Open</button></div>
        <div class="latest-meta">${sportIcon(ev.sportName)}<b>${esc(ev.title)}</b><span class="chip">${sourceIcon(res.source)}${esc(res.source)} · v${res.version} · ${clock(res.receivedAt)}</span></div>
        <div class="lg-houses">${lt.houses.map((h) => `<div class="lg-house h-${esc(h.house)}"><span class="lg-place">${['1st', '2nd', '3rd', '4th'][h.place - 1] || '–'}</span><b>${esc(h.name)}</b><span>${h.total} league pts</span><em>+${h.points}</em></div>`).join('')}</div>`;
    }
    const rk = J.rank(ev.kind, J.rowsOf(res));
    return `<div class="card-h"><h3>Latest result</h3><button class="link" data-open-ev="${esc(ev.id)}">Open</button></div>
      <div class="latest-meta">${sportIcon(ev.sportName)}<b>${esc(ev.title)}</b><span class="chip">${sourceIcon(res.source)}${esc(res.source)} · v${res.version} · ${clock(res.receivedAt)}</span></div>
      <div class="table-wrap"><table class="data compact"><thead><tr><th>Pos</th><th>Competitor</th><th>Form</th><th class="num">Mark</th><th class="num">Pts</th></tr></thead>
      <tbody>${rk.podium.slice(0, 6).map((r) => `<tr><td>${medal(r.place)}</td><td>${esc(r.name)}</td><td>${houseTag(J.classLabel(C(), ev, r.form), r.form)}</td><td class="num">${J.formatMark(ev.kind, r.best)}</td><td class="num"><b>${J.pointsFor(r.place, rk.entrants, sc)}</b></td></tr>`).join('')}</tbody></table></div>`;
  }
  function stationsCard() {
    const s = SD.hqdb.state;
    return `<div class="card-h"><h3>Stations</h3><span class="muted sm">${SD.cloud.canSend() ? 'Check-ins and devices, live from the Sheet' : 'Connect the Sheet to see check-ins'}</span></div>
      <div class="table-wrap"><table class="data compact"><thead><tr><th>Station</th><th>Teacher</th><th>QR</th><th>Device</th><th class="num">Received</th><th>Last seen</th></tr></thead><tbody>
      ${C().stations.map((stn) => {
        const ci = s.checkins[stn.id];
        const dev = ci ? s.devices.find((d) => d.deviceUid === ci.deviceUid) : null;
        const out = ci ? null : s.devices.filter((d) => d.station === stn.id && !d.checkedIn).sort((a, b) => b.lastSeen - a.lastSeen)[0];
        const evs = J.stationEvents(C(), stn.id);
        const all = evs.length === C().events.length && evs.some((e) => e.station === J.ANY_STATION);
        const got = all ? Object.values(R()).filter((res) => savedBy(res).indexOf(stn.id) >= 0).length : evs.filter((e) => R()[e.id]).length;
        const due = all ? 0 : evs.filter((e) => statusOf(e) === 'awaiting').length;
        const stale = dev && dev.configVersion && dev.configVersion !== C().version;
        return `<tr><td><b>${esc(stn.name)}</b></td><td>${esc(stn.teacher)}</td>
          <td><button class="btn ghost sm qr-btn" data-station-qr="${esc(stn.id)}" title="Show the QR code the teacher scans">${icon('qr')}<span>QR</span></button></td>
          <td>${ci ? `<span class="chip ok">${icon('ipad')}${esc(ci.device)}</span>${dev && dev.pending ? ` <span class="chip warn">${dev.pending} waiting</span>` : ''}${stale ? ' <span class="chip warn" title="This iPad has different setup data">Old setup</span>' : ''}` : (out ? `<span class="chip warn">${icon('logout')}Checked out · ${esc(out.device)} · ${clock(out.lastSeen)}</span>${out.pending ? ` <span class="chip warn">${out.pending} waiting</span>` : ''}` : '<span class="chip">Not checked in</span>')}</td>
          <td class="num">${all ? `${got} event${got === 1 ? '' : 's'}` : `${got}/${evs.length}`}${due ? ` <span class="chip warn">${due} due</span>` : ''}</td>
          <td>${dev ? clock(dev.lastSeen) : out ? clock(out.lastSeen) : '–'}</td></tr>`;
      }).join('')}
      ${Object.keys(s.checkins || {}).filter((id) => !C().stations.some((x) => x.id === id)).map((id) => `<tr><td><b>${esc(id)}</b> <span class="chip warn" title="This station is not in this computer's setup. Setup › Load from the Google Sheet.">Not in this setup</span></td><td>${esc(s.checkins[id].teacher)}</td><td></td><td><span class="chip ok">${icon('ipad')}${esc(s.checkins[id].device)}</span></td><td class="num">–</td><td>${clock(s.checkins[id].since)}</td></tr>`).join('')}</tbody></table></div>
      <div class="demo-row"><button class="btn ghost sm" data-act="print-qr">${icon('qr')}Print all station QR codes</button></div>`;
  }
  function recordsCard(recs) {
    return `<div class="card-h"><h3>New school records</h3><button class="link" data-page="records">All records</button></div>
      ${recs.length ? `<ul class="rec-list">${recs.slice(0, 4).map((r) => `<li><button class="rec-item ${r.confirmed ? '' : 'maybe'}" data-open-ev="${esc(r.event.id)}">${icon('star')}<div><b>${esc(r.event.title)}</b> ${r.confirmed ? '<span class="chip gold">Confirmed</span>' : '<span class="chip warn">Confirm?</span>'}<span>${esc(r.row.name)} · ${esc(J.classLabel(C(), r.event, r.row.form))} · <b>${J.formatMark(r.event.kind, r.row.best)}</b> (was ${J.formatMark(r.event.kind, r.old.value)})</span></div></button></li>`).join('')}</ul>` : '<p class="empty">No records broken yet.</p>'}`;
  }
  function yearCard(byYear, totals) {
    return `<div class="card-h"><h3>Points by year</h3><span class="muted sm">Replaces last year's Points tab</span></div>
      <div class="table-wrap"><table class="data year-table"><thead><tr><th>Year</th>${C().houses.map((h) => `<th class="num h-${esc(h.id)}"><span class="hh">${esc(h.name)}</span></th>`).join('')}</tr></thead><tbody>
      ${C().years.map((y) => { const row = byYear[y.id] || {}; const top = Math.max.apply(null, C().houses.map((h) => row[h.id] || 0)); return `<tr><td>${esc(y.label)}</td>${C().houses.map((h) => `<td class="num ${top && row[h.id] === top ? 'lead h-' + esc(h.id) : ''}">${row[h.id] || 0}</td>`).join('')}</tr>`; }).join('')}
      <tr class="total"><td>Total</td>${C().houses.map((h) => `<td class="num">${totals[h.id] || 0}</td>`).join('')}</tr></tbody></table></div>`;
  }
  function scoringStrip(sc) {
    const table = sc.mode === 'entrants' ? Array.from({ length: 12 }, (_, i) => 12 - i) : sc.table.concat([0]);
    const label = (i) => (sc.mode === 'table' && i === table.length - 1 ? `${i + 1}+` : `${i + 1}`);
    return `<div class="card-h"><h3>Points allocation</h3><button class="btn ghost sm" data-page="scoring">${icon('sliders')}Edit scoring</button></div>
      <div class="table-wrap"><table class="data strip"><thead><tr><th>Place</th>${table.map((_, i) => `<th class="num">${label(i)}</th>`).join('')}</tr></thead><tbody><tr><td>Points</td>${table.map((p) => `<td class="num"><b>${p}</b></td>`).join('')}</tr></tbody></table></div>
      <p class="muted sm">${sc.mode === 'entrants' ? 'Entrants minus place, plus 1 (shown for 12 finishers).' : 'As printed on the results sheets.'} Ties share the higher place. Captain\'s Ball: 40 / 30 / 20 / 10 to the houses by league total.</p>`;
  }

  /* ---------- events ---------- */
  function events() {
    const f = ui.filters;
    const opts = (id, label, items, val) => `<label class="filter"><span>${label}</span><select id="${id}" data-filter="${id.replace('f-', '')}"><option value="">All</option>${items.map(([v, l]) => `<option value="${esc(v)}" ${val === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    const evs = C().events.filter((e) => (!f.station || J.stationIdsOf(e).indexOf(f.station) >= 0 || e.station === J.ANY_STATION) && (!f.year || e.year === f.year) && (!f.gender || e.gender === f.gender) && (!f.status || statusOf(e) === f.status));
    return `${head('Events', `${C().events.length} events across ${C().stations.length} stations. Open an event to see its results and history, correct it, or type in results from a photo.`)}
      <div class="filters">
        ${opts('f-station', 'Station', C().stations.map((s) => [s.id, s.name]), f.station)}
        ${opts('f-year', 'Year', C().years.map((y) => [y.id, y.label]), f.year)}
        ${opts('f-gender', 'Gender', J.GENDERS.map((g) => [g.id, g.label]), f.gender)}
        ${opts('f-status', 'Status', [['received', 'Received'], ['live', 'Now'], ['awaiting', 'Awaiting results'], ['upcoming', 'Upcoming']], f.status)}
        <span class="muted sm filter-count">${evs.length} shown</span>
      </div>
      <section class="card flush"><div class="table-wrap"><table class="data rows-click"><thead><tr><th>Time</th><th>Event</th><th>Station</th><th>Status</th><th>Winner</th><th>Version</th><th>Arrived via</th></tr></thead><tbody>
        ${evs.map((e) => {
          const res = R()[e.id];
          const lgTop = res && J.isLeague(e) ? J.leagueTable(C(), J.rowsOf(res)).houses[0] : null;
          const rk = res && !J.isLeague(e) ? J.rank(e.kind, J.rowsOf(res)) : null;
          const win = rk ? rk.podium[0] : null;
          const rc = rk ? J.recordCheck(e.kind, rk, C().records[e.id]) : null;
          return `<tr data-open-ev="${esc(e.id)}" tabindex="0"><td class="num">${esc(e.time || '')}</td><td><span class="ev-cell">${sportIcon(e.sportName, 'sm')}<b>${esc(e.title)}</b></span>${rc ? ` <span class="chip gold">${icon('star')}${J.recordConfirmed(res, rc) ? 'New record' : 'Record?'}</span>` : ''}</td><td>${esc(stationName(e.station))}</td>
            <td>${STATUS_CHIP[statusOf(e)]}${res && res.conflict ? ' <span class="chip warn">Review</span>' : ''}</td>
            <td>${lgTop ? `<span class="form-tag h-${esc(lgTop.house)}"><i></i>${esc(lgTop.name)}</span> ${lgTop.total} league pts` : win ? `${houseTag(J.classLabel(C(), e, win.form), win.form)} ${esc(win.name)}` : '–'}</td><td>${res ? 'v' + res.version : '–'}</td><td>${res ? `${sourceIcon(res.source)} ${esc(res.source)}` : '–'}</td></tr>`;
        }).join('')}</tbody></table></div></section>`;
  }

  function openEvent(id) {
    const ev = J.eventOf(C(), id);
    const res = R()[id];
    if (!ev) { toast('That event is not in the current setup data.', 'bad'); return; }
    if (!res) {
      modal({
        icon: 'events', eyebrow: `${ev.time || ''} · ${stationName(ev.station)}`, title: ev.title,
        body: `<p>${statusOf(ev) === 'awaiting' ? '<b>This event has finished but its results have not reached HQ.</b> Radio the station, send a runner for the QR code, or check the photos.' : 'No results yet.'}</p>
          <ul class="facts"><li>Stations: ${esc(stationName(ev.station))}${teacherOf(ev) ? ` (${esc(teacherOf(ev))})` : ''}</li>${C().records[ev.id] ? `<li>School record: ${J.formatMark(ev.kind, C().records[ev.id].value)}, ${esc(C().records[ev.id].holder)}</li>` : ''}</ul>`,
        actions: [{ label: 'Close' }, { label: 'Type in results from paper or a photo', kind: 'primary', icon: 'edit', onClick: () => { openEditor(ev); return true; } }],
      });
      return;
    }
    if (J.isLeague(ev)) { openLeague(ev, res); return; }
    const sc = SD.hqdb.scoring();
    const rk = J.rank(ev.kind, J.rowsOf(res));
    const rc = J.recordCheck(ev.kind, rk, C().records[ev.id]);
    const recOk = J.recordConfirmed(res, rc);
    const field = ev.kind === 'field';
    const sorted = rk.rows.slice().sort((a, b) => (a.place || 99) - (b.place || 99));
    const csv = J.payloadCsv(C(), res);
    modal({
      icon: 'events', wide: true, eyebrow: `${ev.time || ''} · ${stationName(ev.station)}`, title: ev.title,
      body: `<div class="meta-chips"><span class="chip">v${res.version}</span><span class="chip">${icon('ipad')}${esc(res.device)}</span><span class="chip">${esc(res.teacher || '')}</span><span class="chip">Saved ${clock(res.savedAt)}</span><span class="chip">${sourceIcon(res.source)}${esc(res.source)} ${clock(res.receivedAt)}</span><span class="chip">Checksum ${esc(res.hash)}</span></div>
        ${res.devices ? `<div class="note info">Recorded on ${res.devices.length} devices: ${res.devices.map((d) => `<b>${esc(d.teacher || '?')}</b> on ${esc(d.device)} (v${d.version}, ${clock(d.savedAt)})`).join(', ')}. Their results are combined form by form.</div>` : ''}
        ${(res.clashes || []).length ? `<div class="note warn"><b>${res.clashes.length} form${res.clashes.length === 1 ? '' : 's'} recorded differently on two devices.</b> The latest save is used for now. Check with the teachers, then press <b>Correct these results</b> and save the right marks: an HQ correction settles it.<ul class="clash-list">${res.clashes.map((c) => `<li><b>${esc(J.classLabel(C(), ev, c.form))}</b>: ${c.options.map((o) => `${esc(o.row.name || (o.row.student ? J.studentName(C(), o.row.student) : '') || '–')} ${esc(o.row.m.map((v) => J.formatMark(ev.kind, v)).join(' / '))} <span class="muted">(${esc(o.teacher || o.device)}, ${clock(o.savedAt)})</span>`).join(' <i>vs</i> ')}</li>`).join('')}</ul></div>` : (res.conflict ? '<div class="note warn">Two devices sent different results. The later save is shown. Check with the station before finalising.</div>' : '')}
        ${J.warningFlags(res.flags).length ? `<div class="note warn">${J.warningFlags(res.flags).map(esc).join('<br>')}</div>` : ''}
        ${rc ? `<div class="record-banner ${recOk ? '' : 'maybe'}">${icon('star')}<div><div class="rb-k">${recOk ? 'New school record · confirmed' : 'Possible new school record · not confirmed yet'}</div><div class="rb-main">${esc(rc.row.name)} · ${esc(J.classLabel(C(), ev, rc.row.form))} · ${J.formatMark(ev.kind, rc.row.best)}</div><div class="rb-sub">Previous: ${J.formatMark(ev.kind, rc.old.value)}, ${esc(rc.old.holder)} ${rc.old.set ? '(' + esc(rc.old.set) + ')' : ''}${recOk ? '. It replaces the old record on the New records tab.' : '. Check it with the station, then press Confirm record. Until then the old record stands.'}</div></div></div>` : ''}
        <div class="table-wrap"><table class="data compact"><thead><tr><th>Pos</th><th>Form</th><th>Competitor</th><th>Status</th>${field ? J.rowsOf(res)[0].m.map((_, k) => `<th class="num">D${k + 1}</th>`).join('') : ''}<th class="num">${field ? 'Best' : 'Time'}</th><th class="num">Pts</th></tr></thead><tbody>
          ${sorted.map((r) => `<tr class="${r.status === 'None' ? 'dim' : ''}"><td>${medal(r.place)}</td><td>${houseTag(J.classLabel(C(), ev, r.form), r.form)}</td><td>${esc(r.name || '–')}</td><td>${r.status === 'None' ? 'Did not compete' : r.status}</td>
            ${field ? r.m.map((v) => `<td class="num">${J.formatMark(ev.kind, v).replace(' m', '')}</td>`).join('') : ''}<td class="num"><b>${J.formatMark(ev.kind, r.best)}</b></td><td class="num">${J.pointsFor(r.place, rk.entrants, sc)}</td></tr>`).join('')}
        </tbody></table></div>
        <h4 class="sub-h">Version history</h4>
        <ol class="history">${((inUse) => res.history.slice().sort((a, b) => b.version - a.version || b.savedAt - a.savedAt).map((h) => `<li class="${inUse[h.hash] ? 'cur' : ''}"><b>v${h.version}</b> saved ${clock(h.savedAt)} on ${esc(h.device)}${h.teacher ? ` (${esc(h.teacher)})` : ''} · arrived ${clock(h.receivedAt)} via ${esc(h.source)}${inUse[h.hash] ? ' · <span class="chip ok">In use</span>' : ''}</li>`).join(''))(Object.fromEntries(J.payloadsOf(res).map((p) => [p.hash, true])))}</ol>`,
      actions: [
        { label: 'Copy CSV', icon: 'copy', onClick: () => { SD.ui.copyText(csv); return true; } },
        { label: 'Download CSV', icon: 'download', onClick: () => { SD.ui.download(`${ev.file}_v${res.version}.csv`, csv); return true; } },
        ...(rc && !recOk ? [{ label: 'Confirm record', icon: 'trophy', onClick: () => { setTimeout(() => confirmRecord(ev), 0); } }] : []),
        { label: 'Correct these results', icon: 'edit', kind: 'primary', onClick: () => { openEditor(ev); return true; } },
      ],
    });
  }
  // HQ confirms a record: the same results are saved again from HQ with the confirmation attached.
  function confirmRecord(ev) {
    const res = R()[ev.id];
    const rc = res && J.recordCheck(ev.kind, J.rank(ev.kind, J.rowsOf(res)), C().records[ev.id]);
    if (!rc) return;
    modal({
      tone: 'gold', icon: 'trophy', eyebrow: ev.title, title: 'Confirm the new school record?',
      body: `<div class="rec-compare"><div class="rc-new"><span class="eyebrow">Today</span><b>${J.formatMark(ev.kind, rc.row.best)}</b><span>${esc(rc.row.name)} · ${esc(J.classLabel(C(), ev, rc.row.form))}</span></div><div class="rc-vs">beats</div><div class="rc-old"><span class="eyebrow">Record</span><b>${J.formatMark(ev.kind, rc.old.value)}</b><span>${esc(rc.old.holder)}${rc.old.set ? ' · ' + esc(rc.old.set) : ''}</span></div></div><p>Only confirm after checking the mark with the station. The results are not changed; HQ saves the same results again with the confirmation.</p>`,
      actions: [{ label: 'Cancel' }, { label: 'Confirm new record', kind: 'primary', icon: 'trophy', onClick: () => {
        const rows = J.rowsOf(res).map((r) => Object.assign({}, r, { m: r.m.slice() }));
        const out = SD.hqdb.saveFromHQ(ev, rows, [J.recordFlag(ev.kind, rc.row)]);
        toast(`${ev.title}: record confirmed (${J.OUTCOME_TEXT[out.outcome] || out.outcome})`, 'gold');
      } }],
    });
  }

  // Captain's Ball: the league table, house points and every match, like page 2 of the paper sheet.
  function openLeague(ev, res) {
    const lt = J.leagueTable(C(), J.rowsOf(res));
    const teams = J.leagueOf(C()).teams;
    modal({
      icon: 'events', wide: true, eyebrow: `${stationName(ev.station)} · v${res.version} · ${esc(res.device)} · ${clock(res.receivedAt)}`, title: ev.title,
      body: `${lt.tie ? '<div class="note warn"><b>Houses are tied on league points.</b> The organiser decides the order: press Correct and choose it under the table.</div>' : ''}
        ${SD.league.tableHtml(C(), J.rowsOf(res), null).replace(/<select data-order[\s\S]*?<\/select>/g, '').replace(/<button type="button" class="btn ghost sm" data-order-clear>Clear<\/button>/, '')}
        <h4 class="sub-h">Matches (${lt.matches.length})</h4>
        <div class="table-wrap"><table class="data compact"><thead><tr><th>#</th><th>Team A</th><th>Team B</th><th>Result</th><th>No-show</th></tr></thead><tbody>
        ${lt.matches.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(teams[x.a - 1] || '?')}</td><td>${esc(teams[x.b - 1] || '?')}</td><td>${esc(J.RESULT_TEXT[x.result] || '–')}</td><td>${x.ns ? esc(['', 'A', 'B', 'Both'][x.ns]) : ''}</td></tr>`).join('')}</tbody></table></div>`,
      actions: [{ label: 'Close' }, { label: 'Correct these matches', icon: 'edit', kind: 'primary', onClick: () => { openEditor(ev); return true; } }],
    });
  }

  // HQ corrections and typing in results from paper/photos: the same table the stations use.
  function openEditor(ev) {
    const res = R()[ev.id];
    if (J.isLeague(ev)) { openLeagueEditor(ev, res); return; }
    let draft = res ? SD.entry.draftFrom(C(), ev, res) : SD.entry.blankDraft(C(), ev);
    const m = modal({
      icon: 'edit', xwide: true, sticky: true, noFocus: true, eyebrow: res ? `Correcting v${res.version} · saves as v${res.version + 1}` : 'Typing in results at HQ', title: ev.title,
      body: `${res ? '<div class="note warn">Corrections are saved as a new version from "HQ". The station\'s original stays in the history. Tell the station so it does not send an older edit.</div>' : '<p class="muted">Use this for results written on paper or photographed when an iPad failed.</p>'}
        <div id="hq-entry-box">${SD.entry.render(C(), ev, draft, 'hq')}</div><p class="muted sm" id="hq-entry-info"></p>`,
      actions: [{ label: 'Cancel' }, { label: res ? `Save as v${res.version + 1}` : 'Save results', kind: 'primary', onClick: () => saveEditor(ev, draft) }],
    });
    const box = m.querySelector('#hq-entry-box');
    const refresh = () => {
      const r = SD.entry.patch(box, C(), ev, draft);
      m.querySelector('#hq-entry-info').innerHTML = `${r.ranked.entrants} ${SD.entry.open(C()) ? 'results' : `of ${C().forms.length} forms have a result`}${r.record ? ' · <b>new record on screen</b>' : ''}`;
    };
    SD.entry.bind(box, { config: C(), event: ev, getDraft: () => draft, setDraft: (d) => { draft = d; }, onChange: refresh });
    refresh();
  }
  function openLeagueEditor(ev, res) {
    let draft = res ? SD.league.draftFrom(C(), res) : SD.league.blankDraft();
    const m = modal({
      icon: 'edit', xwide: true, sticky: true, noFocus: true, eyebrow: res ? `Correcting v${res.version} · saves as v${res.version + 1}` : 'Typing in matches at HQ', title: ev.title,
      body: `<div id="hq-league-box">${SD.league.render(C(), ev, draft)}</div>`,
      actions: [{ label: 'Cancel' }, { label: res ? `Save as v${res.version + 1}` : 'Save matches', kind: 'primary', onClick: () => {
        const rows = SD.league.rows(C(), draft);
        const v = J.validateLeague(C(), rows);
        if (v.errors.length) { toast(v.errors[0], 'bad'); return true; }
        const r = SD.hqdb.saveFromHQ(ev, rows, []);
        SD.ui.closeModal();
        toast(`${ev.title}: ${J.OUTCOME_TEXT[r.outcome]}`);
        return true;
      } }],
    });
    SD.league.bind(m.querySelector('#hq-league-box'), { config: C(), event: ev, getDraft: () => draft, setDraft: (d) => { draft = d; }, onChange: () => {} });
  }
  function saveEditor(ev, draft) {
    const rows = SD.entry.rows(C(), ev, draft);
    const v = J.validate(ev.kind, rows, C().records[ev.id], SD.entry.labelFor(C(), ev));
    const c = SD.entry.check(C(), ev, draft); v.errors = c.errors.concat(v.errors); v.warnings = c.warnings.concat(v.warnings);
    if (v.errors.length) { toast(v.errors[0], 'bad'); return true; }
    const go = () => {
      const r = SD.hqdb.saveFromHQ(ev, rows, v.warnings.map((w) => 'Saved despite warning: ' + w));
      SD.ui.closeModal();
      toast(`${ev.title}: ${J.OUTCOME_TEXT[r.outcome]}`);
    };
    if (v.warnings.length) {
      modal({ tone: 'warn', icon: 'alert', title: 'Check these results', body: list(v.warnings), actions: [{ label: 'Go back' }, { label: 'Save anyway', kind: 'primary', onClick: go }] });
      return true;
    }
    go();
    return true;
  }

  /* ---------- sync inbox ---------- */
  function inboxLog() {
    const s = SD.hqdb.state;
    const log = s.db.log.map((l) => Object.assign({ where: 'This computer' }, l)).concat(s.cloudLog.map((l) => Object.assign({ where: 'Google Sheet' }, l))).sort((a, b) => b.at - a.at).slice(0, 60);
    return inboxLogBody(log);
  }
  function inbox() {
    return `${head('Sync inbox', 'Every route into the database. Each file is checked, versioned and merged, so receiving the same results twice does no harm.')}
      <div class="routes">
        <section class="card route">
          <div class="route-h">${icon('wifi')}<h3>Wi-Fi sync</h3><span class="chip ${SD.cloud.configured() ? 'ok' : 'warn'}">${SD.cloud.configured() ? 'Automatic' : 'Not connected'}</span></div>
          <p>When a volunteer brings an iPad to HQ Wi-Fi, its waiting files go to the Google Sheet by themselves and appear here within 15 seconds.</p>
          ${SD.cloud.configured() ? `<button class="btn ghost sm" data-act="pull">${icon('refresh')}Check now</button>` : `<button class="btn primary sm" data-page="setup">Connect the Google Sheet</button>`}
        </section>
        <section class="card route">
          <div class="route-h">${icon('qr')}<h3>Runner QR codes</h3></div>
          <p>Scan the code on the iPad (or on the runner's phone photo) with this computer's camera, or upload the photos.</p>
          <div class="cam-box" id="cam-box" ${stopCamera ? '' : 'hidden'}><video id="cam-video" muted playsinline></video><span class="cam-hint">Hold the QR code steady in front of the camera</span></div>
          <div class="demo-row"><button class="btn ${stopCamera ? 'ghost' : 'primary'} sm" data-act="camera">${icon('camera')}${stopCamera ? 'Stop camera' : 'Scan with camera'}</button></div>
          <label class="upload" for="qr-files">${icon('upload')}<span>Upload QR photos (several at once is fine)</span><input type="file" accept="image/*" multiple id="qr-files"></label>
        </section>
        <section class="card route">
          <div class="route-h">${icon('file')}<h3>CSV files</h3></div>
          <p>Files AirDropped or emailed from an iPad import exactly. Hand-typed files (use the template) are only used for events HQ has no results for.</p>
          <label class="upload" for="csv-files">${icon('upload')}<span>Choose CSV files</span><input type="file" accept=".csv,text/csv" multiple id="csv-files"></label>
          <details class="paste"><summary>Or paste CSV text</summary><textarea id="csv-paste" rows="4" placeholder="Name,Year,Form,…"></textarea><button class="btn ghost sm" data-act="csv-paste">Import pasted CSV</button></details>
        </section>
      </div>
      <section class="card flush" id="inbox-log">${inboxLog()}</section>`;
  }
  function inboxLogBody(log) {
    return `<div class="card-h pad"><h3>Activity</h3><span class="muted sm">Latest first</span></div>
        ${log.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>Time</th><th>Where</th><th>Route</th><th>Event</th><th>Version</th><th>From</th><th>Result</th></tr></thead><tbody>
          ${log.map((l) => { const ev = J.eventOf(C(), l.eventId); if (l.source === 'Login') return `<tr><td class="num">${clock(l.at)}</td><td>${esc(l.where)}</td><td>${icon('key')} Sign-in</td><td>${esc(l.reason || '–')}</td><td>–</td><td>${esc(l.device || '–')}</td><td><span class="chip ${l.outcome === 'signed-in' ? 'ok' : 'bad'}">${esc(J.OUTCOME_TEXT[l.outcome] || l.outcome)}</span></td></tr>`;
          if (l.source === 'Check-in') return `<tr><td class="num">${clock(l.at)}</td><td>${esc(l.where)}</td><td>${icon('ipad')} Check-in</td><td>${esc(stationName(l.reason))}</td><td>–</td><td>${esc(l.device || '–')}</td><td><span class="chip ${l.outcome === 'checked-out' ? 'warn' : 'ok'}">${esc(J.OUTCOME_TEXT[l.outcome] || l.outcome)}</span></td></tr>`; return `<tr><td class="num">${clock(l.at)}</td><td>${esc(l.where)}</td><td>${sourceIcon(l.source)} ${esc(l.source)}</td><td>${ev ? `<button class="link" data-open-ev="${esc(l.eventId)}">${esc(ev.title)}</button>` : esc(l.eventId || '–')}</td><td>${l.version ? 'v' + l.version : '–'}</td><td>${esc(l.device || '–')}</td><td>${outcomeChip(l.outcome)}${l.reason ? `<div class="muted sm">${esc(l.reason)}</div>` : ''}</td></tr>`; }).join('')}
        </tbody></table></div>` : '<p class="empty pad">Nothing received yet.</p>'}`;
  }
  function showImport(before, results) {
    const after = J.standings(C(), R(), SD.hqdb.scoring()).totals;
    const deltas = C().houses.map((h) => ({ h, d: (after[h.id] || 0) - (before[h.id] || 0) })).filter((x) => x.d);
    const recs = results.filter((r) => r.outcome === 'new' || r.outcome === 'updated').map((r) => {
      const ev = J.eventOf(C(), r.p.eventId);
      const rc = ev && R()[ev.id] ? J.recordCheck(ev.kind, J.rank(ev.kind, J.rowsOf(R()[ev.id])), C().records[ev.id]) : null;
      return rc ? { ev, rc } : null;
    }).filter(Boolean);
    const good = results.some((r) => r.outcome === 'new' || r.outcome === 'updated');
    modal({
      tone: good ? 'ok' : 'plain', icon: 'inbox', eyebrow: 'Imported', title: results.length === 1 ? ((J.eventOf(C(), results[0].p.eventId) || {}).title || results[0].p.eventId) + ' · v' + results[0].p.version : `${results.length} files`,
      body: `<ul class="import-list">${results.map((r) => `<li><span>${esc((J.eventOf(C(), r.p.eventId) || {}).title || r.p.eventId)} · v${r.p.version} · ${esc(r.p.device)}</span>${outcomeChip(r.outcome)}</li>${r.reason ? `<li class="muted sm">${esc(r.reason)}</li>` : ''}${(r.problems || []).map((p) => `<li class="muted sm">${esc(p)}</li>`).join('')}`).join('')}</ul>
        ${recs.map((x) => `<div class="record-banner">${icon('star')}<div><div class="rb-k">New school record</div><div class="rb-main">${esc(x.ev.title)}: ${esc(x.rc.row.name)} · ${J.formatMark(x.ev.kind, x.rc.row.best)}</div><div class="rb-sub">Tell the event managers so it can be announced.</div></div></div>`).join('')}
        ${deltas.length ? `<div class="deltas">${deltas.map((x) => `<span class="delta h-${esc(x.h.id)}"><i></i>${esc(x.h.name)} ${x.d > 0 ? '+' : ''}${x.d}</span>`).join('')}</div>` : '<p class="muted">House points did not change.</p>'}`,
      actions: [{ label: 'Done', kind: 'primary' }],
    });
  }
  function importQRTexts(texts, errors) {
    const before = J.standings(C(), R(), SD.hqdb.scoring()).totals;
    const out = [];
    texts.forEach((t) => { try { out.push(SD.hqdb.importQR(t, 'QR relay')); } catch (e) { errors.push(e.message); } });
    errors.forEach((e) => toast(e, 'bad'));
    if (out.length) showImport(before, out);
  }
  async function importCsvTexts(named) {
    const before = J.standings(C(), R(), SD.hqdb.scoring()).totals;
    const out = [];
    for (const { name, text } of named) {
      try { out.push(...SD.hqdb.importCsv(text)); } catch (e) { toast(`${name}: ${e.message}`, 'bad'); }
    }
    if (out.length) showImport(before, out);
  }

  /* ---------- review (Stage 3) ---------- */
  function reviewCounts() {
    const res = Object.values(R());
    const s = SD.hqdb.state;
    const awaiting = C().events.filter((e) => statusOf(e) === 'awaiting');
    const conflicts = res.filter((r) => r.conflict);
    const flagged = res.filter((r) => J.payloadsOf(r).some((p) => J.warningFlags(p.flags).length));
    const toConfirm = J.recordsBroken(C(), R()).filter((b) => !b.confirmed);
    const leagueTies = C().events.filter((e) => J.isLeague(e) && R()[e.id] && J.leagueTable(C(), J.rowsOf(R()[e.id])).tie);
    const badLogins = s.cloudLog.filter((l) => l.source === 'Login' && l.outcome !== 'signed-in' && Date.now() - l.at < 3600000);
    const rejected = s.db.log.concat(s.cloudLog).filter((l) => l.outcome === 'rejected');
    const names = {};
    s.devices.forEach((d) => { (names[d.device] = names[d.device] || []).push(d.deviceUid); });
    const clashes = Object.keys(names).filter((n) => names[n].length > 1);
    const oldSetup = s.devices.filter((d) => d.checkedIn && d.configVersion && d.configVersion !== C().version);
    const unknown = res.filter((r) => !J.eventOf(C(), r.eventId));
    return { awaiting, conflicts, flagged, rejected, clashes, oldSetup, unknown, toConfirm, badLogins, leagueTies, total: awaiting.length + conflicts.length + flagged.length + rejected.length + clashes.length + oldSetup.length + unknown.length + toConfirm.length + leagueTies.length };
  }
  function review() {
    const r = reviewCounts();
    const dnc = Object.values(R()).reduce((n, x) => n + J.rowsOf(x).filter((row) => row.status === 'None').length, 0);
    const box = (tone, title, items, empty, n) => `<section class="card rv ${n ? tone : 'clear'}"><div class="check-h"><span class="check-n">${n}</span><h3>${title}</h3></div>${n ? `<ul>${items}</ul>` : `<p class="muted sm">${empty}</p>`}</section>`;
    const evLink = (id) => { const e = J.eventOf(C(), id); return e ? `<button class="link" data-open-ev="${esc(id)}">${esc(e.title)}</button>` : esc(id); };
    return `${head('Review', 'Stage 3: check nothing is missing, damaged or disputed before the points are announced.')}
      ${C().date ? '' : '<div class="note warn">No event date is set, so the site cannot tell which events are late. Add "Event date" (like 2027-05-24) on the Settings tab of the Google Sheet and load the setup again.</div>'}
      <div class="checks">
        ${box('warn', 'Captain\'s Ball: tied houses to order', r.leagueTies.map((e) => `<li>${evLink(e.id)} <span class="muted">the organiser decides: open it › Correct › choose the order</span></li>`).join(''), 'No ties.', r.leagueTies.length)}
        ${box('gold', 'Records to confirm', r.toConfirm.map((b) => `<li>${evLink(b.event.id)} <span class="muted">${esc(b.row.name)} · ${J.formatMark(b.event.kind, b.row.best)}</span></li>`).join(''), 'No unconfirmed records.', r.toConfirm.length)}
        ${box('warn', 'Events awaiting results', r.awaiting.map((e) => `<li>${evLink(e.id)} <span class="muted">${esc(stationName(e.station))} · due ${esc(e.time)}</span></li>`).join(''), 'Every finished event is in.', r.awaiting.length)}
        ${box('warn', 'Conflicts to check', r.conflicts.map((x) => `<li>${evLink(x.eventId)}</li>`).join(''), 'No two devices disagree.', r.conflicts.length)}
        ${box('info', 'Saved despite a warning or from an edited file', r.flagged.map((x) => `<li>${evLink(x.eventId)} <span class="muted">v${x.version}</span></li>`).join(''), 'Nothing was overridden.', r.flagged.length)}
        ${box('warn', 'Damaged files refused', r.rejected.map((l) => `<li>${evLink(l.eventId)} <span class="muted">${esc(l.device)} · ${esc(l.reason || '')}</span></li>`).join(''), 'No damaged files.', r.rejected.length)}
        ${box('warn', 'iPads sharing a name', r.clashes.map((n) => `<li>${esc(n)}: rename one in its Settings</li>`).join(''), 'Every iPad has its own name.', r.clashes.length)}
        ${box('warn', 'iPads with old setup data', r.oldSetup.map((d) => `<li>${esc(d.device)} (${esc(d.station)}): Settings › Download setup from HQ</li>`).join(''), 'All checked-in iPads match.', r.oldSetup.length)}
        ${box('warn', 'Results for events not in the setup', r.unknown.map((x) => `<li>${esc(x.eventId)} from ${esc(x.device)}</li>`).join(''), 'None.', r.unknown.length)}
        ${box('warn', 'Wrong passwords in the last hour', r.badLogins.slice(0, 12).map((l) => `<li>${esc(l.reason || '?')} <span class="muted">${clock(l.at)}${l.device ? ' · ' + esc(l.device) : ''} · ${esc(J.OUTCOME_TEXT[l.outcome] || l.outcome)}</span></li>`).join(''), 'No failed sign-ins.', r.badLogins.length)}
        ${box('plain', 'Did not compete', `<li class="muted">${dnc} form entries had no competitor. They score 0.</li>`, 'Every form had a competitor.', dnc)}
      </div>`;
  }

  /* ---------- results & exports (Stage 3–4) ---------- */
  function results() {
    const sc = SD.hqdb.scoring();
    const st = J.standings(C(), R(), sc);
    const hs = C().houses.map((h) => Object.assign({ pts: st.totals[h.id] || 0 }, h)).sort((a, b) => b.pts - a.pts);
    const done = Object.keys(R()).length;
    const recs = J.recordsBroken(C(), R());
    const highlights = [
      `${C().title}: ${hs[0].pts ? hs[0].name + ' lead with ' + hs[0].pts + ' points' : 'no points yet'}${hs[1] && hs[0].pts ? ', ahead of ' + hs[1].name + ' (' + hs[1].pts + ')' : ''}.`,
      `${done} of ${C().events.length} events completed.`,
      recs.filter((r) => r.confirmed).length ? `${recs.filter((r) => r.confirmed).length} school record${recs.filter((r) => r.confirmed).length === 1 ? '' : 's'} broken: ` + recs.filter((r) => r.confirmed).map((r) => `${r.row.name} (${J.classLabel(C(), r.event, r.row.form)}), ${r.event.title}, ${J.formatMark(r.event.kind, r.row.best)}`).join('; ') + '.' : 'No school records broken.',
    ].join('\n');
    const dl = (act, label, sub) => `<button class="export" data-act="${act}">${icon('download')}<span><b>${label}</b><small>${sub}</small></span></button>`;
    return `${head('Results & exports', 'Final standings and every file for Excel, Google Sheets, socials and next year.', `<button class="btn danger-solid" data-act="end-event">${icon('alert')}End event</button>`)}
      <section class="card winner-card">
        <div class="eyebrow">${done < C().events.length ? `Standings after ${done} of ${C().events.length} events` : 'Final standings'}</div>
        <div class="winner-row">${hs.map((h, i) => `<div class="winner h-${esc(h.id)} ${i === 0 ? 'first' : ''}"><span class="lb-crest">${esc(h.id)}</span><b>${i + 1}. ${esc(h.name)}</b><span>${h.pts} pts</span></div>`).join('')}</div>
      </section>
      <div class="exports">
        ${dl('x-master', 'Master sheet (CSV)', 'Every result, last year\'s columns plus points')}
        ${dl('x-winners', 'Winners (CSV)', 'Gold, silver, bronze per event, like the old Winner tab')}
        ${dl('x-points', 'House points (CSV)', 'Per house, per year, per sport, like the old Points tab')}
        ${dl('x-records', 'Updated records list (CSV)', 'Next year\'s Records tab with today\'s new records')}
        ${dl('x-backup', 'Full backup (JSON)', 'Everything on this computer, can be restored on Setup')}
      </div>
      <section class="card"><div class="card-h"><h3>Highlights for socials and the website</h3><button class="btn ghost sm" data-act="copy-highlights">${icon('copy')}Copy</button></div><pre class="csv" id="highlights">${esc(highlights)}</pre></section>
      <section class="card flush">
        <div class="card-h pad"><h3>All results</h3><label class="search"><span class="sr">Search</span><input id="master-q" type="search" placeholder="Search name, form, sport…" value="${esc(ui.q)}"></label></div>
        <div id="master-table"></div>
      </section>`;
  }
  function renderMasterTable() {
    const box = document.getElementById('master-table');
    if (!box) return;
    const q = ui.q.trim().toLowerCase();
    const all = J.masterRows(C(), R(), SD.hqdb.scoring());
    const rows = q ? all.filter((r) => r.join(' ').toLowerCase().includes(q)) : all;
    const shown = rows.slice(0, 150);
    const cols = J.CSV_HEAD.slice(0, 19);
    box.innerHTML = `<div class="table-wrap"><table class="data sheet"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${shown.map((r) => `<tr>${r.slice(0, 19).map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="muted sm pad">Showing ${shown.length} of ${rows.length} rows${rows.length > shown.length ? '. Download the master sheet for all of them' : ''}.</p>`;
  }

  /* ---------- records ---------- */
  function records() {
    const broken = {};
    J.recordsBroken(C(), R()).forEach((b) => { broken[b.event.id] = b; });
    const nb = Object.keys(broken).length;
    const evs = C().events.filter((e) => !J.isLeague(e)).sort((a, b) => a.sportName.localeCompare(b.sportName) || Number(a.year) - Number(b.year) || a.gender.localeCompare(b.gender)).filter((e) => !ui.recBroken || broken[e.id]);
    return `${head('Records', `${Object.keys(C().records).length} school records are built into every device, so a broken record is spotted the moment results are saved, even offline. A new record only replaces the old one once someone presses <b>Confirm</b> (on the iPad, in the Sheet or here).`,
      `<div class="seg"><button class="${ui.recBroken ? '' : 'on'}" data-rec="all">All events</button><button class="${ui.recBroken ? 'on' : ''}" data-rec="broken">Broken today (${nb})</button></div>`)}
      <section class="card flush"><div class="table-wrap"><table class="data rows-click"><thead><tr><th>Event</th><th class="num">Record</th><th>Holder</th><th class="num">Set</th><th>Today</th></tr></thead><tbody>
        ${evs.map((e) => { const b = broken[e.id]; const rec = C().records[e.id]; return `<tr data-open-ev="${esc(e.id)}" tabindex="0" class="${b ? (b.confirmed ? 'gold-row' : 'maybe-row') : ''}"><td><span class="ev-cell">${sportIcon(e.sportName, 'sm')}<b>${esc(e.title)}</b></span></td><td class="num">${rec ? J.formatMark(e.kind, rec.value) : '–'}</td><td>${rec ? esc(rec.holder) : '<span class="muted">No record on file</span>'}</td><td class="num">${rec ? esc(rec.set) : ''}</td>
          <td>${b ? `<span class="chip ${b.confirmed ? 'gold' : 'warn'}">${icon('star')}${J.formatMark(e.kind, b.row.best)} · ${esc(b.row.name)} (${esc(J.classLabel(C(), e, b.row.form))}) · ${b.confirmed ? 'New record' : 'Confirm?'}</span>` : '<span class="muted">–</span>'}</td></tr>`; }).join('')}
      </tbody></table></div></section>
      <p class="muted sm">Confirmed new records go onto the <b>New records</b> tab of the Google Sheet (and the "Updated records list" export), ready to become next year's Records tab. To add a missing record, type it on the Sheet's Records tab and load the setup again.</p>`;
  }

  /* ---------- scoring ---------- */
  function scoring() {
    const sc = SD.hqdb.scoring();
    const table = sc.table && sc.table.length ? sc.table : J.DEFAULT_TABLE;
    const st = J.standings(C(), R(), sc);
    const hs = C().houses.map((h) => Object.assign({ pts: st.totals[h.id] || 0 }, h)).sort((a, b) => b.pts - a.pts);
    const ord = (n) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
    return `${head('Scoring', `Choose how places turn into house points. Every event recalculates straight away${SD.cloud.configured() ? ', and the Google Sheet\'s Points tab updates too' : ''}.`)}
      <div class="scoring">
        <section class="card">
          <div class="card-h"><h3>Method</h3></div>
          <label class="radio-card ${sc.mode === 'entrants' ? 'on' : ''}"><input type="radio" name="sc-mode" value="entrants" ${sc.mode === 'entrants' ? 'checked' : ''}><div><b>Entrants minus place, plus 1</b><span>Older method. With 12 finishers, 1st gets 12 and 12th gets 1.</span></div></label>
          <label class="radio-card ${sc.mode === 'table' ? 'on' : ''}"><input type="radio" name="sc-mode" value="table" ${sc.mode === 'table' ? 'checked' : ''}><div><b>Points table (results sheets)</b><span>1st 8 · 2nd 7 · 3rd 6 · 4th 5 · 5th 4 · 6th 3 · 7th 2 · 8th 1, 9th and below 0. Captain's Ball scores separately: 40 / 30 / 20 / 10 by house.</span></div></label>
        </section>
        <section class="card ${sc.mode === 'table' ? '' : 'is-muted'}">
          <div class="card-h"><h3>Points table</h3><button class="btn ghost sm" data-act="sc-reset">Reset</button></div>
          <div class="pts-grid">${table.map((p, i) => `<label class="pts-cell"><span>${ord(i + 1)}${i === table.length - 1 ? '+' : ''}</span><input id="pt-${i}" type="number" min="0" max="99" data-pt="${i}" value="${p}"></label>`).join('')}</div>
          <p class="muted sm">${sc.mode === 'table' ? 'In use now.' : 'Used only when "Fixed points table" is selected.'}</p>
        </section>
        <section class="card"><div class="card-h"><h3>Standings with this method</h3></div>
          <ol class="lb-list small">${hs.map((h, i) => `<li class="lb-row h-${esc(h.id)}"><span class="lb-rank">${i + 1}</span><span class="lb-crest">${esc(h.id)}</span><div class="lb-main"><div class="lb-name">${esc(h.name)}</div></div><span class="lb-pts">${h.pts}<small>pts</small></span></li>`).join('')}</ol>
        </section>
      </div>`;
  }

  /* ---------- setup (Stage 0) ---------- */
  function setup() {
    const s = SD.hqdb.state;
    const cs = SD.cloud.settings();
    const c = C();
    const locks = Object.keys(s.checkins);
    return `${head('Setup', 'Stage 0: connect the Google Sheet, load the names and events, and connect each iPad.')}
      <div class="setup-grid">
        <section class="card">
          <div class="card-h"><h3>1 · Google Sheet and sign-in</h3>${SD.cloud.canSend() ? (s.lastError ? '<span class="chip bad">Problem</span>' : '<span class="chip ok">Connected</span>') : '<span class="chip warn">Not connected</span>'}</div>
          <div class="conn on">${icon('shield')}<div><b>Signed in as ${esc((SD.auth.get() || {}).user || '–')}</b><span>${esc((SD.auth.get() || {}).name || '')}${SD.auth.get() ? ' · until ' + clock(SD.auth.get().expires) : ''}</span></div></div>
          <label class="field-label" for="cl-url">Web app URL</label><input id="cl-url" class="text-in" value="${esc(cs.url)}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off">
          <label class="field-label" for="cl-token">Access code <span class="muted">(optional: only for the native iPad app's setup QR)</span></label><input id="cl-token" class="text-in" type="password" value="${esc(cs.token)}" autocomplete="off">
          <div class="demo-row"><button class="btn primary" data-act="cl-save">Save and test</button></div>
          ${s.lastError ? `<div class="note warn">${esc(s.lastError)}</div>` : SD.cloud.canSend() ? `<p class="muted sm">Last synced ${clock(s.lastPull)}${s.queue.length ? ` · ${s.queue.length} files waiting to upload` : ''}.</p>` : ''}
          <p class="muted sm">Logins: user IDs and passwords are in <code>private/Sports-Day-logins.md</code> on the laptop that built the site. In Apps Script: <code>showLogins</code>, <code>signOutEveryone</code>, <code>resetAllPasswords</code>.</p>
        </section>
        <section class="card span2 switch-card">
          <div class="card-h"><h3>Results switch</h3>${resultsChip()}</div>
          <p class="muted sm">The Google Sheet stays connected all day. <b>Pause</b> or <b>Stop</b> freezes the results: nothing new is written, everything stays visible here and in the Sheet, and devices keep what they save and send it by themselves when you go live again. Stop also closes check-in. Neither erases anything.</p>
          <div class="seg switch">${['live', 'paused', 'stopped'].map((k) => `<button class="${SD.cloud.state() === k ? 'on' : ''}" data-state="${k}">${icon(k === 'live' ? 'wifi' : 'lock')}${k === 'live' ? 'Live' : k === 'paused' ? 'Pause' : 'Stop'}</button>`).join('')}</div>
          <div class="demo-row"><button class="btn ghost danger" data-act="end-event">${icon('alert')}Erase all results…</button><span class="muted sm">Separate from Pause and Stop. Asks you to confirm and download a backup first.</span></div>
        </section>
        <section class="card span2">
          <div class="card-h"><h3>2 · Station QR codes</h3><button class="btn ghost sm" data-act="print-qr">${icon('qr')}Print all</button></div>
          <p class="muted sm">Each station has its own QR code. The teacher opens the iPad's <b>Camera</b>, points it at their station's code and taps the link: the iPad signs in, names itself and checks in to that station. Nothing to type. The codes never change (unless someone runs <code>newStationQRCodes</code> in Apps Script). Print them or show them from this page.</p>
          ${stationQrGrid()}
          <details class="paste"><summary>Other ways in</summary>
          ${!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) ? `<div class="qr-wrap join-wrap"><div class="qr-box">${SD.ui.qrSvg(location.origin + location.pathname.replace(/[^/]*$/, '') + 'entry.html')}<div class="qr-cap">Data entry</div></div><div class="qr-side"><p><b>General data-entry link:</b> teachers sign in with the <code>results</code> login and choose their station.</p><button class="btn ghost sm" data-act="copy-join">${icon('copy')}Copy link</button></div></div>` : ''}
          ${!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) ? `<div class="qr-wrap join-wrap"><div class="qr-box">${SD.ui.qrSvg(location.origin + location.pathname.replace(/[^/]*$/, '') + 'entry.html')}<div class="qr-cap">Data entry</div></div><div class="qr-side"><p><b>Teachers:</b> open the Camera, point it at this code, tap the link. Name the device, then sign in with their own user ID and password. They are checked in to their station straight away.</p><p class="muted sm">The link holds no password. Keep the Safari tab open all day: once loaded, it works with no connection.</p><button class="btn ghost sm" data-act="copy-join">${icon('copy')}Copy link</button></div></div>` : '<p class="muted sm">Open this dashboard on its https address to show the data-entry QR code.</p>'}
          ${cs.token ? `<details class="paste"><summary>Native iPad app (TestFlight) setup code</summary><div class="qr-wrap"><div class="qr-box">${SD.ui.qrSvg(SD.cloud.setupText())}<div class="qr-cap">HQ setup code</div></div><div class="qr-side"><p>On each iPad app: <b>Settings</b> (admin PIN) › <b>Scan the HQ setup QR code</b>, then <b>Download setup from HQ</b>.</p><p class="muted sm"><b>This code contains the HQ access code.</b> Never post it or leave it on screen.</p><button class="btn ghost sm" data-act="copy-setup">${icon('copy')}Copy setup text</button></div></div></details>` : ''}
          </details>
        </section>
        <section class="card span2">
          <div class="card-h"><h3>3 · Setup data (names, events, records)</h3><span class="chip">${esc(c.version)}</span></div>
          <p><b>${esc(c.title)}</b> · ${c.stations.length} stations · ${c.events.length} events · ${c.students.length} students · ${Object.keys(c.records).length} records · from <b>${esc(SD.cfg.source())}</b>${s.cloudConfigVersion && s.cloudConfigVersion !== c.version ? ' · <span class="chip warn">The Sheet has a different version: load it</span>' : ''}</p>
          <p class="muted sm">Edit the Settings, Stations, Events, Students, Entries and Records tabs in the Google Sheet, then load them here and on every iPad. Saved results are never affected.</p>
          <div class="demo-row">
            <button class="btn primary" data-act="cfg-cloud" ${SD.cloud.configured() ? '' : 'disabled'}>${icon('cloud')}Load from the Google Sheet</button>
            <label class="btn ghost" for="cfg-csv">${icon('upload')}Load from 6 CSV files<input type="file" id="cfg-csv" accept=".csv" multiple hidden></label>
            <label class="btn ghost" for="cfg-json">${icon('upload')}Load a setup file<input type="file" id="cfg-json" accept=".json,application/json" hidden></label>
            <button class="btn ghost" data-act="cfg-download">${icon('download')}Download setup file for iPads</button>
            <button class="btn ghost" data-act="cfg-reset">Use built-in setup</button>
          </div>
          <p class="muted sm">Templates: the <code>config/</code> folder has one CSV per tab in the right columns (<code>config/sports-day</code> is the full launch template, <code>config/trial-y9</code> the Y9 trial). "Download setup file for iPads" makes a file you can AirDrop to an iPad if there is no Wi-Fi during setup.</p>
        </section>
        <section class="card">
          <div class="card-h"><h3>4 · Check-in locks</h3></div>
          ${SD.cloud.configured() ? (locks.length ? `<ul class="lock-list">${locks.map((id) => `<li><span><b>${esc(stationName(id))}</b> · ${esc(s.checkins[id].teacher)} on ${esc(s.checkins[id].device)} since ${clock(s.checkins[id].since)}</span><button class="btn ghost sm" data-release="${esc(id)}">${icon('lock')}Release</button></li>`).join('')}</ul>` : '<p class="muted">No stations checked in.</p>') : '<p class="muted">Locks need the Google Sheet connection.</p>'}
          <p class="muted sm">Release a station if its iPad broke and another iPad must take over.</p>
        </section>
        <section class="card">
          <div class="card-h"><h3>5 · This computer's data</h3></div>
          <p class="muted sm">${Object.keys(R()).length} events stored in this browser.</p>
          <div class="demo-row">
            <button class="btn ghost" data-act="x-backup">${icon('download')}Download backup</button>
            <label class="btn ghost" for="restore-file">${icon('upload')}Restore a backup<input type="file" id="restore-file" accept=".json" hidden></label>
            <button class="btn danger-solid" data-act="end-event">${icon('alert')}End event</button>
            <button class="btn ghost danger" data-act="clear-local">Clear this computer</button>
          </div>
        </section>
      </div>`;
  }
  function resultsChip() {
    const rs = SD.cloud.state();
    return rs === 'live' ? '<span class="chip ok">Live</span>' : `<span class="chip ${rs === 'stopped' ? 'bad' : 'warn'}">${rs === 'stopped' ? 'Stopped' : 'Paused'} · frozen</span>`;
  }
  function stationQrGrid() {
    const keys = SD.hqdb.state.stationKeys || {};
    if (!Object.keys(keys).length) return `<div class="note info">The QR codes come from the Google Sheet. <button class="btn ghost sm" data-act="load-qr">${icon('refresh')}Load station QR codes</button> <span class="muted sm">(needs the newest Code.gs deployed)</span></div>`;
    return `<div class="qr-grid">${C().stations.map((st) => { const link = SD.hqdb.stationLink(st.id); return `<button class="qr-tile" data-station-qr="${esc(st.id)}">${link ? SD.ui.qrSvg(link) : '<div class="qr-missing">No code yet</div>'}<b>${esc(st.name)}</b><span>${esc(st.teacher)}</span></button>`; }).join('')}</div>`;
  }
  async function showStationQR(id) {
    const st = C().stations.find((x) => x.id === id);
    if (!st) return;
    if (!SD.hqdb.stationLink(id)) { try { await SD.hqdb.loadStationLinks(); } catch (e) { toast('Could not load the QR codes: ' + e.message, 'bad'); return; } }
    const link = SD.hqdb.stationLink(id);
    if (!link) { toast('No QR code for this station yet. Load the setup from the Google Sheet, then try again.', 'bad'); return; }
    const ci = SD.hqdb.state.checkins[id];
    modal({
      icon: 'qr', wide: true, eyebrow: st.teacher, title: st.name,
      body: `<div class="qr-wrap station-qr"><div class="qr-box big">${SD.ui.qrSvg(link)}</div><div class="qr-side">
        <ol class="steps"><li>Open the iPad's <b>Camera</b>.</li><li>Point it at this code and tap the link.</li><li>That's it: the iPad signs in, names itself and checks in to <b>${esc(st.name)}</b>.</li></ol>
        <p class="muted sm">Keep the Safari tab open all day. It works offline once loaded. This code never changes.</p>
        ${ci ? `<div class="note info">Checked in now on <b>${esc(ci.device)}</b> since ${clock(ci.since)}. Another iPad can only take over after <b>Release</b>.</div>` : ''}
      </div></div>`,
      actions: [...(ci ? [{ label: 'Release station', icon: 'lock', onClick: () => { SD.hqdb.releaseStation(id).then(() => toast('Station released'), (e) => toast(e.message, 'bad')); } }] : []), { label: 'Copy link', icon: 'copy', onClick: () => { SD.ui.copyText(link); return true; } }, { label: 'Done', kind: 'primary' }],
    });
  }
  async function printStationQRs() {
    if (!Object.keys(SD.hqdb.state.stationKeys || {}).length) { try { await SD.hqdb.loadStationLinks(); } catch (e) { toast('Could not load the QR codes: ' + e.message, 'bad'); return; } }
    let sheet = document.getElementById('qr-print');
    if (!sheet) { sheet = document.createElement('div'); sheet.id = 'qr-print'; document.body.appendChild(sheet); }
    sheet.innerHTML = C().stations.map((st) => `<div class="qp-card"><div class="qp-qr">${SD.ui.qrSvg(SD.hqdb.stationLink(st.id))}</div><div class="qp-text"><div class="qp-k">${esc(C().title)} · Station QR</div><b>${esc(st.name)}</b><span>${esc(st.teacher)}</span><p>iPad Camera → point at the code → tap the link. Signs in and checks in by itself.</p></div></div>`).join('');
    document.body.classList.add('print-qr');
    setTimeout(() => { window.print(); setTimeout(() => document.body.classList.remove('print-qr'), 500); }, 100);
  }
  function setResultsState(k) {
    if (k === SD.cloud.state()) return;
    const go = async () => { try { await SD.hqdb.setResultsState(k); toast(k === 'live' ? 'Results are live again. Devices send what they kept.' : `Results ${k}. Nothing was erased.`); render(); } catch (e) { toast(e.message, 'bad'); } };
    if (k === 'live') { go(); return; }
    modal({
      tone: 'warn', icon: 'lock', title: k === 'paused' ? 'Pause results?' : 'Stop results entry?',
      body: `<p>${k === 'paused' ? 'New results are held on the devices and in this dashboard\'s queue, and sent by themselves when you press <b>Live</b>.' : 'Stations cannot check in or send results until you press <b>Live</b>. Anything they save stays on the device.'}</p><p><b>Nothing is erased.</b> All results stay visible here and in the Google Sheet.</p>`,
      actions: [{ label: 'Cancel' }, { label: k === 'paused' ? 'Pause' : 'Stop', kind: 'primary', onClick: go }],
    });
  }
  function showConfigResult(res, source) {
    const ok = !res.errors.length;
    modal({
      tone: ok ? 'ok' : 'bad', icon: ok ? 'check' : 'alert', eyebrow: source, title: ok ? `Setup ${res.config.version} is ready` : 'The setup has problems',
      body: `${ok ? `<p>${res.config.stations.length} stations · ${res.config.events.length} events · ${res.config.students.length} students · ${Object.keys(res.config.records).length} records.</p>` : list(res.errors.slice(0, 30))}
        ${res.warnings.length ? `<h4 class="sub-h">Notes</h4>${list(res.warnings.slice(0, 30))}` : ''}`,
      actions: ok ? [{ label: 'Cancel' }, { label: 'Use this setup', kind: 'primary', onClick: () => { SD.cfg.set(res.config, source); toast('Setup loaded. Load it on every iPad too.'); } }] : [{ label: 'Close', kind: 'primary' }],
    });
  }

  /* ---------- end event ---------- */
  // Wipes all results so a new event (or demo) can start. Warns about anything not exported or not finished first.
  function endEvent() {
    const s = SD.hqdb.state;
    const n = Object.keys(R()).length;
    const rv = reviewCounts();
    const latest = Object.values(R()).reduce((m, r) => Math.max(m, r.receivedAt || 0), 0);
    const exported = !n || (s.lastExportAt && s.lastExportAt >= latest);
    const backedUp = !n || (s.lastBackupAt && s.lastBackupAt >= latest);
    const warn = [];
    if (!exported) warn.push('You have NOT downloaded the Master sheet since the last result arrived.');
    if (!backedUp) warn.push('You have NOT downloaded a backup since the last result arrived.');
    if (rv.awaiting.length) warn.push(rv.awaiting.length + ' events are still awaiting results.');
    if (rv.total - rv.awaiting.length) warn.push((rv.total - rv.awaiting.length) + ' items on the Review page have not been checked.');
    if (s.queue.length) warn.push(s.queue.length + ' files on this computer have not reached the Google Sheet. They will be lost.');
    const checkedIn = Object.keys(s.checkins).length;
    if (checkedIn) warn.push(checkedIn + ' iPads are still checked in.');
    modal({
      tone: 'bad', icon: 'alert', eyebrow: 'Danger', title: 'Erase all results?', wide: true,
      body: `<p>This deletes <b>all ${n} results</b>${SD.cloud.configured() ? ', the Log, and every check-in from the Google Sheet' : ' stored on this computer'}, so a new event can start. Names, events and records (the setup) are kept.</p>
        ${warn.length ? `<div class="note warn"><b>Before you end it</b>${list(warn)}</div>` : '<div class="note ok"><b>Everything is exported and backed up.</b></div>'}
        <div class="note info"><b>Also do this on every iPad</b>Settings › End event on this iPad. Otherwise any unsent files on an iPad will arrive in the next event.</div>
        <label class="check"><input type="checkbox" id="end-ok"> I have downloaded the exports and a backup, and I want to delete all results.</label>
        <label class="field-label" for="end-type">Type END to confirm</label><input id="end-type" class="text-in" autocomplete="off" placeholder="END">`,
      actions: [
        { label: 'Cancel' },
        { label: 'Download everything now', icon: 'download', onClick: () => { downloadAll(); setTimeout(endEvent, 1500); return true; } },
        { label: 'End event', kind: 'danger-solid', onClick: (m) => {
          if (!m.querySelector('#end-ok').checked || m.querySelector('#end-type').value.trim().toUpperCase() !== 'END') { toast('Tick the box and type END to confirm.', 'bad'); return true; }
          (async () => {
            try {
              if (SD.cloud.configured()) await SD.cloud.call('endEvent', {}, 60000);
              SD.hqdb.clear();
              SD.ui.closeModal();
              go('dashboard');
              toast('Event ended. Ready for a new one.');
            } catch (e) { toast('Could not end the event: ' + e.message, 'bad'); }
          })();
          return true;
        } },
      ],
    });
  }
  function downloadAll() {
    const sc = SD.hqdb.scoring();
    const files = [
      ['SportsDay_Master.csv', J.toCsv([J.CSV_HEAD].concat(J.masterRows(C(), R(), sc)))],
      ['SportsDay_Winners.csv', J.toCsv(J.winnersRows(C(), R()))],
      ['SportsDay_HousePoints.csv', J.toCsv(J.pointsRows(C(), R(), sc))],
      ['Records_updated.csv', J.toCsv(J.updatedRecordsRows(C(), R()))],
      [`SportsDay_backup_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, SD.hqdb.backup()],
    ];
    files.forEach((f, i) => setTimeout(() => SD.ui.download(f[0], f[1]), i * 300));
    SD.hqdb.state.lastExportAt = SD.hqdb.state.lastBackupAt = Date.now();
    SD.hqdb.save();
  }

  /* ---------- events ---------- */
  function bind() {
    const root = document.getElementById('view-hq');
    root.addEventListener('click', async (e) => {
      const t = e.target;
      const p = t.closest('[data-page]');
      if (p && pagesFor(p.dataset.page)) { go(p.dataset.page); return; }
      const ev = t.closest('[data-open-ev]');
      if (ev) { openEvent(ev.dataset.openEv); return; }
      const tab = t.closest('[data-tab]');
      if (tab) { ui.evTab = tab.dataset.tab; render(); return; }
      const rec = t.closest('[data-rec]');
      if (rec) { ui.recBroken = rec.dataset.rec === 'broken'; render(); return; }
      const sq = t.closest('[data-station-qr]');
      if (sq) { showStationQR(sq.dataset.stationQr); return; }
      const stt = t.closest('[data-state]');
      if (stt) { setResultsState(stt.dataset.state); return; }
      const rel = t.closest('[data-release]');
      if (rel) {
        try { await SD.hqdb.releaseStation(rel.dataset.release); toast('Station released'); } catch (err) { toast(err.message, 'bad'); }
        return;
      }
      const a = t.closest('[data-act]');
      if (!a) return;
      const act = a.dataset.act;
      const sc = SD.hqdb.scoring();
      try {
        if (act === 'end-event') { endEvent(); return; }
        if (act === 'print-qr') { printStationQRs(); return; }
        if (act === 'load-qr') { await SD.hqdb.loadStationLinks(); toast('Station QR codes loaded'); render(); return; }
        if (act === 'x-master' || act === 'x-backup') { SD.hqdb.state[act === 'x-master' ? 'lastExportAt' : 'lastBackupAt'] = Date.now(); SD.hqdb.save(); }
        if (act === 'pull') { await SD.hqdb.pull(); toast(SD.hqdb.state.lastError || 'Up to date'); }
        if (act === 'camera') {
          if (stopCamera) { stopCamera(); stopCamera = null; render(); return; }
          document.getElementById('cam-box').hidden = false;
          stopCamera = await SD.ui.startCamera(document.getElementById('cam-video'), (text) => {
            if (SD.ui.modalOpen()) return;
            importQRTexts([text], []);
          });
          a.innerHTML = icon('camera') + 'Stop camera';
        }
        if (act === 'csv-paste') await importCsvTexts([{ name: 'Pasted text', text: document.getElementById('csv-paste').value }]);
        if (act === 'x-master') SD.ui.download('SportsDay_Master.csv', J.toCsv([J.CSV_HEAD].concat(J.masterRows(C(), R(), sc))));
        if (act === 'x-winners') SD.ui.download('SportsDay_Winners.csv', J.toCsv(J.winnersRows(C(), R())));
        if (act === 'x-points') SD.ui.download('SportsDay_HousePoints.csv', J.toCsv(J.pointsRows(C(), R(), sc)));
        if (act === 'x-records') SD.ui.download('Records_updated.csv', J.toCsv(J.updatedRecordsRows(C(), R())));
        if (act === 'x-backup') SD.ui.download(`SportsDay_backup_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, SD.hqdb.backup(), 'json');
        if (act === 'copy-highlights') SD.ui.copyText(document.getElementById('highlights').textContent);
        if (act === 'sc-reset') await SD.hqdb.setScoring({ mode: sc.mode, table: J.DEFAULT_TABLE.slice() });
        if (act === 'cl-save') {
          SD.cloud.save(document.getElementById('cl-url').value, document.getElementById('cl-token').value);
          if (!SD.cloud.configured()) { toast('Fill in the web app URL.', 'bad'); return; }
          await SD.cloud.call('hello', {}, 20000);
          toast('Connected to the Google Sheet');
          await SD.hqdb.pull();
        }
        if (act === 'cl-forget') { SD.cloud.save('', ''); toast('Disconnected. This computer keeps its copy of the results.'); }
        if (act === 'copy-setup') SD.ui.copyText(SD.cloud.setupText());
        if (act === 'copy-join') SD.ui.copyText(location.origin + location.pathname.replace(/[^/]*$/, '') + 'entry.html');
        if (act === 'cfg-cloud') {
          try {
            const r = await SD.cloud.call('config', {}, 60000);
            showConfigResult({ config: r.config, errors: [], warnings: r.warnings || [] }, 'Loaded from the Google Sheet');
          } catch (err) {
            if (err.info && err.info.errors) showConfigResult({ config: null, errors: err.info.errors, warnings: err.info.warnings || [] }, 'Google Sheet');
            else throw err;
          }
        }
        if (act === 'cfg-download') SD.ui.download(`SportsDay_setup_${C().version}.json`, JSON.stringify(C()), 'json');
        if (act === 'cfg-reset') {
          modal({ icon: 'alert', title: 'Use the built-in setup?', body: '<p>Names, events and records go back to the built-in launch template (no names or records). Results are not touched.</p>', actions: [{ label: 'Cancel' }, { label: 'Use built-in setup', kind: 'primary', onClick: () => SD.cfg.reset() }] });
        }
        if (act === 'clear-local') {
          modal({ tone: 'bad', icon: 'alert', title: 'Clear this computer?', body: `<p>Removes the ${Object.keys(R()).length} events stored in this browser. ${SD.cloud.configured() ? 'The Google Sheet keeps its copy, and it comes back on the next sync.' : '<b>This computer is not connected to the Sheet, so download a backup first.</b>'}</p>`, actions: [{ label: 'Cancel' }, { label: 'Clear', kind: 'primary', onClick: () => { SD.hqdb.clear(); toast('Cleared'); } }] });
        }
      } catch (err) {
        toast(err.message, 'bad');
      }
    });
    root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('tr[data-open-ev]')) openEvent(e.target.dataset.openEv); });
    root.addEventListener('change', async (e) => {
      const t = e.target;
      try {
        if (t.dataset.filter) { ui.filters[t.dataset.filter] = t.value; render(); }
        if (t.name === 'sc-mode') await SD.hqdb.setScoring({ mode: t.value, table: SD.hqdb.scoring().table });
        if (t.dataset.pt !== undefined) {
          const table = (SD.hqdb.scoring().table || J.DEFAULT_TABLE).slice();
          table[Number(t.dataset.pt)] = Math.max(0, Math.min(99, Number(t.value) || 0));
          await SD.hqdb.setScoring({ mode: SD.hqdb.scoring().mode, table });
        }
        if (t.id === 'qr-files' && t.files.length) {
          const texts = [];
          const errors = [];
          for (const f of Array.from(t.files)) { try { texts.push(await SD.ui.decodeQrFile(f)); } catch (err) { errors.push(err.message); } }
          importQRTexts(texts, errors);
        }
        if (t.id === 'csv-files' && t.files.length) {
          const named = [];
          for (const f of Array.from(t.files)) named.push({ name: f.name, text: await SD.ui.readFile(f) });
          await importCsvTexts(named);
        }
        if (t.id === 'cfg-csv' && t.files.length) showConfigResult(await SD.cfg.fromCsvFiles(Array.from(t.files)), 'Loaded from CSV files');
        if (t.id === 'cfg-json' && t.files.length) { const c = JSON.parse(await SD.ui.readFile(t.files[0])); SD.cfg.set(c, 'Loaded from ' + t.files[0].name); toast('Setup loaded'); }
        if (t.id === 'restore-file' && t.files.length) { const out = SD.hqdb.restore(await SD.ui.readFile(t.files[0])); toast(`Restored ${out.length} events`); }
      } catch (err) { toast(err.message, 'bad'); }
      if (t.type === 'file') t.value = '';
    });
    root.addEventListener('input', (e) => { if (e.target.id === 'master-q') { ui.q = e.target.value; renderMasterTable(); } });
    root.addEventListener('dragover', (e) => { if (ui.page === 'inbox') e.preventDefault(); });
    root.addEventListener('drop', async (e) => {
      if (ui.page !== 'inbox') return;
      e.preventDefault();
      const files = Array.from(e.dataTransfer.files || []);
      const csv = [];
      const texts = [];
      const errors = [];
      for (const f of files) {
        if (/\.csv$/i.test(f.name)) csv.push({ name: f.name, text: await SD.ui.readFile(f) });
        else if (/^image\//.test(f.type)) { try { texts.push(await SD.ui.decodeQrFile(f)); } catch (err) { errors.push(err.message); } }
      }
      if (csv.length) await importCsvTexts(csv);
      if (texts.length || errors.length) importQRTexts(texts, errors);
    });
  }
  function go(page) {
    ui.page = page;
    try { history.replaceState(null, '', '#' + page); } catch (e) { /* ignore */ }
    render();
    window.scrollTo(0, 0);
  }

  SD.hq = { render, bind, go, setPage: (p) => { if (pagesFor(p)) ui.page = p; }, page: () => ui.page };
})(window.SD);
