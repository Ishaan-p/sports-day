/* JC Sports Day website: setup data, the Google Sheet connection, and HQ's local copy of the database.
   HQ keeps its own copy in the browser, so the dashboard, QR imports and exports keep working
   even if the internet at HQ drops. When connected, everything is also sent to the Google Sheet. */
window.SD = window.SD || {};
(function (SD) {
  'use strict';
  const J = window.JCSD;

  /* ---------- browser storage (never throws) ---------- */
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) {
        if (!store.warned) { store.warned = true; setTimeout(() => SD.ui && SD.ui.toast('This browser could not save data. Download a backup from the Results page now.', 'bad'), 0); }
        return false;
      }
    },
  };
  const listeners = [];
  const emit = () => listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });

  /* ---------- setup data (config) ---------- */
  const cfgState = store.get('jcsd-config', null);
  let config = cfgState && cfgState.config && cfgState.config.kind === 'jcsd-config' ? cfgState.config : window.JCSD_DEFAULT_CONFIG;
  let configSource = cfgState && cfgState.config ? cfgState.source : 'Built-in setup';
  const cfg = {
    get: () => config,
    source: () => configSource,
    set(c, source) {
      if (!c || c.kind !== 'jcsd-config' || !Array.isArray(c.events) || !c.events.length) throw new Error('That is not a Sports Day setup file.');
      config = c;
      configSource = source;
      store.set('jcsd-config', { config: c, source });
      emit();
    },
    reset() {
      config = window.JCSD_DEFAULT_CONFIG;
      configSource = 'Built-in setup';
      try { localStorage.removeItem('jcsd-config'); } catch (e) { /* ignore */ }
      emit();
    },
    // Six CSV files (any order) → setup. Files are recognised by name or by their first row.
    async fromCsvFiles(files) {
      const tables = { settings: [], stations: [], events: [], students: [], entries: [], records: [] };
      const found = [];
      for (const f of files) {
        const rows = J.parseCsv(await SD.ui.readFile(f));
        const head = (rows[0] || []).map(J.norm).join(',');
        const name = f.name.toLowerCase();
        let key = Object.keys(tables).find((k) => name.indexOf(k) >= 0);
        if (!key) {
          if (head.indexOf('key') === 0) key = 'settings';
          else if (head.indexOf('teacher') >= 0) key = 'stations';
          else if (head.indexOf('attempts') >= 0 || (head.indexOf('sport') >= 0 && head.indexOf('time') >= 0)) key = 'events';
          else if (head.indexOf('main') >= 0) key = 'entries';
          else if (head.indexOf('holder') >= 0) key = 'records';
          else if (head.indexOf('name') >= 0 && head.indexOf('form') >= 0) key = 'students';
        }
        if (!key) throw new Error(`Could not tell which tab "${f.name}" is. Name it Settings.csv, Stations.csv, Events.csv, Students.csv, Entries.csv or Records.csv.`);
        tables[key] = rows;
        found.push(key);
      }
      return Object.assign(J.buildConfig(tables), { found });
    },
  };

  /* ---------- sign-in ---------- */
  // Everyone signs in with a user ID and password. The Sheet checks the password and hands back a signed
  // session (valid about 20 hours) that this browser sends with every request. Nothing works without it.
  let auth = store.get('jcsd-auth', null);
  // Sign-in link: ...#signin=<user and password, base64>. Read once, remembered on this device, then removed
  // from the address bar. The part after # never leaves the browser, and the website's code holds no passwords.
  (function takeSignInLink() {
    // Station QR code: ...entry.html#station=k1.<station>.<signature>. Signs in for that one station, checks in.
    const q = /[#&]station=(k1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/.exec(location.hash || '');
    if (q) {
      store.set('jcsd-remember', { k: q[1] });
      store.set('jcsd-auth', null); auth = null;
      try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
      return;
    }
    const m = /[#&]signin=([^&]+)/.exec(location.hash || '');
    if (!m) return;
    try {
      const o = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))));
      if (o && o.u && o.p) { store.set('jcsd-remember', { u: String(o.u), p: String(o.p) }); store.set('jcsd-auth', null); auth = null; }
    } catch (e) { /* a damaged link is ignored: the normal sign-in form shows */ }
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
  })();
  const authApi = {
    get: () => (auth && auth.expires > Date.now() ? auth : null),
    ok: (role) => { const a = authApi.get(); return !!a && (!role || a.role === role); },
    set(a) { auth = a; store.set('jcsd-auth', a); emit(); },
    clear() { auth = null; try { localStorage.removeItem('jcsd-auth'); } catch (e) { /* ignore */ } emit(); },
    // A device opened from a sign-in link remembers it and signs itself in again whenever needed, until Sign out.
    remembered: () => store.get('jcsd-remember', null),
    signOut() { try { localStorage.removeItem('jcsd-remember'); } catch (e) { /* ignore */ } authApi.clear(); },
  };

  /* ---------- starting fresh ---------- */
  // HQ starting fresh (startFresh in Apps Script, or End event) changes the Sheet's data "epoch". A device that
  // sees a different epoch clears the results it holds (they belong to the old data), so test results never return.
  const resetFns = [];
  function checkEpoch(ep) {
    if (ep === undefined || ep === null || ep === '') return;
    ep = String(ep);
    const cur = store.get('jcsd-epoch', null);
    if (cur === ep) return;
    store.set('jcsd-epoch', ep);
    resetFns.forEach((fn) => { try { fn(cur); } catch (e) { console.error(e); } });
  }

  /* ---------- Google Sheet connection ---------- */
  // The web app URL is built in (data/connection.js); it is useless without a login. HQ can also keep the
  // access code from setup(), only to make the setup QR code for the native iPad app.
  const builtin = window.JCSD_CONNECTION && window.JCSD_CONNECTION.url ? window.JCSD_CONNECTION : null;
  // A URL saved on this device is used only if it was saved while this same built-in URL was current. When the
  // website ships a new web app URL (a new deployment), every device moves to it by itself.
  let cloudCfg = Object.assign({ url: builtin ? builtin.url : '', token: '' }, store.get('jcsd-cloud', null) || {});
  if (builtin && (!cloudCfg.url || cloudCfg.base !== builtin.url)) cloudCfg.url = builtin.url;
  if (/^st-/.test(cloudCfg.token || '')) cloudCfg.token = ''; // the old public station code is no longer accepted
  const cloud = {
    configured: () => !!cloudCfg.url,
    canSend: () => !!cloudCfg.url && (authApi.ok() || !!cloudCfg.token),
    settings: () => Object.assign({}, cloudCfg),
    save(url, token) {
      cloudCfg = { url: String(url || '').trim(), token: String(token == null ? cloudCfg.token : token).trim(), base: builtin ? builtin.url : '' };
      store.set('jcsd-cloud', cloudCfg);
      hq.state.cursor = 0;
      hq.save();
      emit();
    },
    setupText: () => JSON.stringify({ k: 'JCSD-SETUP', url: cloudCfg.url, token: cloudCfg.token }),
    // A link that opens the data-entry app on this website (no password inside: teachers sign in).
    joinLink: () => location.origin + location.pathname.replace(/[^/]*$/, '') + 'entry.html#join=' + encodeURIComponent(JSON.stringify({ k: 'JCSD-JOIN', u: cloudCfg.url })),
    async post(body, timeoutMs) {
      if (!cloudCfg.url) throw new Error('Not connected to the Google Sheet.');
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = setTimeout(() => ctrl && ctrl.abort(), timeoutMs || 30000);
      let res;
      try {
        res = await fetch(cloudCfg.url, {
          method: 'POST', redirect: 'follow', cache: 'no-store', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined,
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(body),
        });
      } catch (e) {
        throw new Error(e.name === 'AbortError' ? 'The Google Sheet took too long to answer.' : 'Could not reach the Google Sheet. Check the internet connection.');
      } finally { clearTimeout(timer); }
      let data;
      try { data = await res.json(); } catch (e) { throw new Error('The web app answered with a page instead of data. Deploy it with "Who has access: Anyone" and copy the URL that ends in /exec.'); }
      checkEpoch(data.epoch);
      if (data.state && data.state !== store.get('jcsd-state', 'live')) { store.set('jcsd-state', data.state); setTimeout(emit, 0); }
      if (!data.ok) {
        const err = new Error(data.error || 'The Google Sheet refused the request.');
        err.info = data;
        err.auth = !!data.auth;
        throw err;
      }
      return data;
    },
    epoch: () => store.get('jcsd-epoch', null),
    async loginStation(key, device) {
      const d = await cloud.post({ action: 'login', stationKey: key, device: device || '' }, 30000);
      authApi.set({ session: d.session, user: d.user, role: d.role, station: d.station, name: d.name, expires: Date.now() + (d.expires - d.serverTime) - 60000 });
      return authApi.get();
    },
    // The station a remembered QR code is for (null for a password sign-in).
    linkStation: () => { const r = authApi.remembered(); const m = r && r.k ? /^k1\.([^.]+)\./.exec(r.k) : null; return m ? m[1] : null; },
    // Results switch at HQ: live, paused or stopped (paused and stopped freeze results without erasing them).
    state: () => store.get('jcsd-state', 'live'),
    async login(user, password, device) {
      let d;
      try {
        d = await cloud.post({ action: 'login', user: String(user || '').trim().toLowerCase(), password: String(password || ''), device: device || '' }, 30000);
      } catch (e) {
        // The old backend has no sign-in and answers every request with this message.
        if (/Scan the setup QR code/.test(e.message)) throw new Error('The Google Sheet is still running the old code, so nobody can sign in yet. In Apps Script: paste the new Code.gs, Save, then Deploy › Manage deployments › ✏️ › Version: New version › Deploy.');
        throw e;
      }
      // The session is valid for about 20 hours from the Sheet's clock; use this device's clock for the same length.
      authApi.set({ session: d.session, user: d.user, role: d.role, station: d.station, name: d.name, expires: Date.now() + (d.expires - d.serverTime) - 60000 });
      return authApi.get();
    },
    // Signs in with the remembered sign-in link, if this device has one. Returns the session or null.
    async autoLogin(device) {
      const r = authApi.remembered();
      if (!r) return null;
      try { return r.k ? await cloud.loginStation(r.k, device || 'Station QR') : await cloud.login(r.u, r.p, device || 'Sign-in link'); } catch (e) {
        if (r.k && /not valid any more/.test(e.message)) { try { localStorage.removeItem('jcsd-remember'); } catch (x) { /* ignore */ } }
        if (!e.auth && /Wrong user ID or password/.test(e.message)) { try { localStorage.removeItem('jcsd-remember'); } catch (x) { /* ignore */ } }
        throw e;
      }
    },
    async call(action, body, timeoutMs, retried) {
      if (!cloudCfg.url) throw new Error('Not connected to the Google Sheet.');
      if (!authApi.get() && authApi.remembered()) { try { await cloud.autoLogin(); } catch (e) { /* falls through to "Sign in" */ } }
      const a = authApi.get();
      if (!a && !cloudCfg.token) { const e = new Error('Sign in to send to HQ. Saved results are safe on this device.'); e.auth = true; throw e; }
      try {
        return await cloud.post(Object.assign({ action }, a ? { session: a.session } : { token: cloudCfg.token }, body || {}), timeoutMs);
      } catch (e) {
        if (e.auth && a) {
          authApi.clear();
          if (!retried && authApi.remembered()) return cloud.call(action, body, timeoutMs, true); // expired: sign in again by itself
        }
        throw e;
      }
    },
  };

  /* ---------- HQ database (local copy + sync) ---------- */
  const blank = () => ({ db: { results: {}, log: [] }, cloudLog: [], queue: [], cursor: 0, lastPull: 0, lastPush: 0, lastError: '', devices: [], checkins: {}, cloudConfigVersion: '', scoring: null, pulling: false, stationKeys: {} });
  const hq = {
    state: Object.assign(blank(), store.get('jcsd-hq-v2', {})),
    save() {
      const s = hq.state;
      if (s.db.log.length > 600) s.db.log.length = 600;
      if (s.cloudLog.length > 600) s.cloudLog.length = 600;
      store.set('jcsd-hq-v2', Object.assign({}, s, { pulling: false }));
    },
    results: () => hq.state.db.results,
    scoring: () => hq.state.scoring || config.scoring,

    // Merge result files into the local copy and queue them for the Google Sheet.
    importPayloads(payloads, source) {
      const out = payloads.map((p) => {
        const outcome = J.mergeInto(hq.state.db, p, source, Date.now(), config.rowMode);
        if (outcome !== 'rejected' && outcome !== 'duplicate' && cloud.configured()) hq.state.queue.push({ p, source });
        return { p, outcome, reason: hq.state.db.log[0].reason };
      });
      hq.save();
      emit();
      if (cloud.configured()) hq.push();
      return out;
    },
    importQR(text, source) {
      const p = J.fromQR(text, config);
      return hq.importPayloads([p], source || 'QR relay')[0];
    },
    // Untouched CSVs from an iPad merge exactly. Edited or hand-typed ones are only used for events HQ has no results for yet.
    importCsv(text) {
      const parsed = J.payloadsFromCsv(config, text, Date.now());
      return parsed.map((x) => {
        if (!x.verified && hq.state.db.results[x.payload.eventId]) {
          return { p: x.payload, outcome: 'skipped', reason: 'HQ already has checked results for this event. To change them, use Correct results on the Events page.', problems: x.problems };
        }
        const r = hq.importPayloads([x.payload], x.verified ? 'CSV import' : 'CSV import (edited)')[0];
        return Object.assign(r, { problems: x.problems, verified: x.verified });
      });
    },
    // A correction or a manual entry made at HQ becomes the next version of the event.
    saveFromHQ(event, rows, flags) {
      const cur = hq.state.db.results[event.id];
      const p = J.makePayload({ eventId: event.id, version: cur ? cur.version + 1 : 1, device: 'HQ', teacher: 'HQ', station: event.station, savedAt: Date.now(), configVersion: config.version, appVersion: 'web', flags }, rows);
      return hq.importPayloads([p], cur ? 'HQ correction' : 'HQ manual entry')[0];
    },

    async push() {
      const s = hq.state;
      if (!cloud.canSend() || !s.queue.length || hq.pushing) return;
      hq.pushing = true;
      try {
        while (s.queue.length) {
          const batch = s.queue.slice(0, 8);
          const bySource = {};
          batch.forEach((q) => { (bySource[q.source] = bySource[q.source] || []).push(q.p); });
          for (const src of Object.keys(bySource)) await cloud.call('submit', { source: src, files: bySource[src], device: 'HQ website' }, 45000);
          s.queue.splice(0, batch.length);
          s.lastPush = Date.now();
          s.lastError = '';
          hq.save();
        }
      } catch (e) {
        s.lastError = e.info && e.info.frozen ? '' : e.message; // paused: corrections wait on this computer and go up on resume
        hq.save();
      } finally {
        hq.pushing = false;
        emit();
      }
    },
    async pull() {
      const s = hq.state;
      if (!cloud.canSend() || hq.pullingNow) return;
      hq.pullingNow = true;
      try {
        const d = await cloud.call('dump', { since: s.cursor }, 45000);
        if (d.full) {
          // First contact: anything this computer has that the Sheet does not (e.g. imported while offline) is sent up.
          const inCloud = {};
          (d.results || []).forEach((e) => { inCloud[e.eventId] = true; });
          Object.keys(s.db.results).forEach((id) => {
            if (!inCloud[id] && !s.queue.some((q) => q.p.eventId === id)) J.payloadsOf(s.db.results[id]).forEach((p) => s.queue.push({ p, source: s.db.results[id].source }));
          });
        }
        // The Sheet's copy is the shared one. Any file only this computer has (e.g. scanned while offline)
        // is merged back on top and sent up, so nothing from any device is lost.
        (d.results || []).forEach((e) => {
          const cur = s.db.results[e.eventId];
          const known = {};
          J.payloadsOf(e).concat(e.history || []).forEach((h) => { known[h.hash + '#' + h.version] = true; });
          const missing = cur ? J.payloadsOf(cur).filter((p) => !known[p.hash + '#' + p.version]) : [];
          s.db.results[e.eventId] = e;
          missing.forEach((p) => {
            J.mergeInto(s.db, p, cur.source, Date.now(), config.rowMode);
            if (!s.queue.some((q) => q.p.id === p.id && q.p.hash === p.hash)) s.queue.push({ p, source: cur.source });
          });
        });
        const seen = {};
        s.cloudLog.forEach((l) => { seen[l.at + '|' + l.id + '|' + l.outcome] = true; });
        (d.log || []).forEach((l) => { if (!seen[l.at + '|' + l.id + '|' + l.outcome]) s.cloudLog.unshift(l); });
        s.cloudLog.sort((a, b) => b.at - a.at);
        s.devices = d.devices || [];
        s.checkins = d.checkins || {};
        s.scoring = d.scoring || null;
        s.cloudConfigVersion = d.configVersion || '';
        s.cursor = Math.max(0, (d.serverTime || Date.now()) - 1000);
        s.lastPull = Date.now();
        s.lastError = '';
        hq.save();
        emit();
        if (s.queue.length) hq.push();
      } catch (e) {
        s.lastError = e.message;
        hq.save();
        emit();
      } finally {
        hq.pullingNow = false;
      }
    },
    async setScoring(sc) {
      if (cloud.configured()) {
        const r = await cloud.call('setScoring', sc);
        hq.state.scoring = r.scoring;
      } else {
        hq.state.scoring = sc;
      }
      hq.save();
      emit();
    },
    // Fixed QR codes for each station (HQ only). Kept on this computer so they show even offline.
    async loadStationLinks() {
      const r = await cloud.call('stationLinks', {}, 45000);
      hq.state.stationKeys = r.keys || {};
      hq.save();
      emit();
      return hq.state.stationKeys;
    },
    stationLink(stationId) {
      const k = (hq.state.stationKeys || {})[stationId];
      return k ? location.origin + location.pathname.replace(/[^/]*$/, '') + 'entry.html#station=' + k : '';
    },
    async setResultsState(state) {
      const r = await cloud.call('setState', { state, device: 'HQ website' }, 30000);
      store.set('jcsd-state', r.state);
      emit();
      return r.state;
    },
    async releaseStation(stationId) {
      await cloud.call('release', { station: stationId });
      delete hq.state.checkins[stationId];
      hq.save();
      emit();
      hq.pull();
    },
    clear() {
      const keys = hq.state.stationKeys;
      hq.state = blank();
      hq.state.stationKeys = keys || {}; // the station QR codes never change, so keep them
      hq.save();
      emit();
    },
    backup: () => JSON.stringify({ kind: 'jcsd-backup', at: Date.now(), config, hq: hq.state }, null, 1),
    restore(text) {
      const b = JSON.parse(text);
      if (!b || b.kind !== 'jcsd-backup') throw new Error('That is not a Sports Day backup file.');
      const payloads = [].concat(...Object.keys(b.hq.db.results).map((id) => J.payloadsOf(b.hq.db.results[id])));
      return hq.importPayloads(payloads, 'Backup restore');
    },
  };

  // HQ's own copy is cleared too (the Sheet's copy is the shared one).
  resetFns.push(() => { if (Object.keys(hq.state.db.results).length || hq.state.queue.length || hq.state.cloudLog.length) hq.clear(); });

  SD.store = store;
  SD.onReset = (fn) => resetFns.push(fn);
  SD.auth = authApi;
  SD.cfg = cfg;
  SD.cloud = cloud;
  SD.hqdb = hq;
  SD.onChange = (fn) => listeners.push(fn);
  SD.emit = emit;
})(window.SD);
