/* JC Sports Day website: the results-entry sheet, shared by the stations and HQ corrections.
   Laid out box for box like the printed JC results sheets:
   - TRACK (JC-TRACK-V1): POS · PTS (auto) · STUDENT NAME (Surname | Firstname) · FORM GROUP · TIME (min : sec . 1/100) ·
     STATUS (DNS | DNF | DQ). One row per finishing place, written in finishing order.
   - FIELD (JC-FIELD-V1): FORM GROUP · STUDENT NAME (Surname | Firstname) · ATTEMPT 1-3 (metres . cm, X = foul,
     – = no attempt) · BEST (auto) · POSITION (auto). One row per form.
   - HIGH JUMP (JC-HIGHJUMP-V1): FORM GROUP · STUDENT NAME · BAR HEIGHT columns (heights written across the top,
     a mark under each: O clear · X fail · – pass) · BEST (auto) · POSITION (auto). One row per form.
   There is no "competitor" box on paper: Main, Reserve or Saviour is worked out from the name (JCSD.whoFor).
   Trials (student-list mode) keep their own open list. */
window.SD = window.SD || {};
(function (SD) {
  'use strict';
  const J = window.JCSD;
  const { esc, medal } = SD.ui;

  const isTrack = (ev) => ev.kind === 'track';
  const open = (config) => J.openRows(config);
  const layoutOf = (config, ev) => (open(config) ? 'open' : isTrack(ev) ? 'track' : J.isHighJump(ev) ? 'hj' : 'field');
  const markCount = (ev) => (isTrack(ev) ? 1 : Math.max(1, ev.attempts || 3));
  const partCount = (ev) => (isTrack(ev) ? 3 : 2);
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const partsOf = (ev, v) => J.markParts(ev.kind, v);
  const rawOf = (ev, parts, foul) => (foul ? 'X' : J.partsMark(ev.kind, parts));

  /* ---------- marks in boxes ---------- */
  const emptyParts = (ev) => Array.from({ length: markCount(ev) }, () => Array(partCount(ev)).fill(''));
  const fromMarks = (ev, m) => {
    const parts = emptyParts(ev);
    const raw = Array(markCount(ev)).fill('');
    (m || []).slice(0, markCount(ev)).forEach((v, k) => { if (v === 'X') raw[k] = 'X'; else { parts[k] = partsOf(ev, v); raw[k] = rawOf(ev, parts[k]); } });
    return { parts, raw };
  };

  /* ---------- names ---------- */
  // Surname and Firstname for a student ID or a stored full name: the Students tab's own columns, else split.
  const nameParts = (config, id, name) => J.nameBoxes(config, id, name);
  // The Main / Reserve / Saviour picker: Main or Reserve writes the tutor's entry in; Saviour leaves the boxes empty.
  const whoNames = (config, ev, form, who) => J.entryNames(config, ev, form, who);
  const mainParts = (config, ev, form) => whoNames(config, ev, form, 'Main');
  const whoOf = (r) => (r && J.WHO.indexOf(r.status) >= 0 ? r.status : 'Main');
  const candidates = (config, ev) => J.candidatesFor(config, ev);
  const lastOf = (s) => s.last || J.splitName(s.name).last;
  const firstOf = (s) => (s.last || s.first ? s.first || '' : J.splitName(s.name).first);
  // Picking from the Surname list fills both boxes: the list's values are "Surname, First name".
  const pickValue = (s) => (lastOf(s) ? `${lastOf(s)}, ${firstOf(s)}` : firstOf(s));

  /* ---------- drafts (what is on screen) ---------- */
  // field: { form, first, last, parts[][], raw[] }                                one per form
  // track: { pos: 1, form, first, last, parts[[min, sec, 1/100]], raw[1], flag }   one per finishing place
  // hj:    { form, first, last, hts[], hj[] }    one per form; hts = the bar heights (the same on every row)
  // open:  { form, student, name, parts, raw, flag }                              trials
  const blankField = (ev, form) => Object.assign({ form, who: 'Main', first: '', last: '', flag: '' }, fromMarks(ev, []));
  const blankPos = (ev) => Object.assign({ pos: 1, form: '', who: 'Main', first: '', last: '', flag: '' }, fromMarks(ev, []));
  const blankOpen = (ev) => Object.assign({ form: '', status: 'Main', student: null, name: '', first: '', last: '', flag: '' }, fromMarks(ev, []));
  const blankHJ = (form, hts) => ({ form, who: 'Main', first: '', last: '', hts: hts.slice(), hj: Array(hts.length).fill('') });

  function fixOpen(ev, d) {
    const o = Object.assign({ form: '', status: 'Main', student: null, name: '', flag: '' }, d);
    if (!o.parts || !o.raw) {
      const m = (o.raw || []).map((r) => J.parseMark(ev.kind, r));
      Object.assign(o, fromMarks(ev, m.map((v) => (isNum(v) || v === 'X' ? v : null))));
    }
    if (o.first === undefined) { const sp = J.splitName(o.name); o.first = sp.first; o.last = sp.last; }
    o.flag = o.flag || '';
    return o;
  }
  // An older draft (saved before this layout) as result rows, so it can be laid out again.
  function legacyRows(ev, draft) {
    return draft.map((d) => {
      const name = d.first !== undefined || d.last !== undefined ? J.joinName(d.first, d.last) : d.name || '';
      const m = (d.raw || []).map((r) => J.parseMark(ev.kind, r));
      return { form: d.form || '', status: J.WHO.indexOf(d.status) >= 0 ? d.status : 'Main', student: d.student || null, name, m: m.length ? m : [null], flag: d.flag || '' };
    });
  }
  // Brings any draft into the shape the current layout uses.
  function norm(config, ev, draft) {
    const lay = layoutOf(config, ev);
    const list = Array.isArray(draft) ? draft : [];
    if (lay === 'open') return list.map((d) => fixOpen(ev, d));
    if (lay === 'track') {
      if (list.length && list.every((d) => d && d.pos && d.parts && d.raw)) return list;
      return posRows(config, ev, legacyRows(ev, list));
    }
    if (lay === 'hj') {
      if (list.length === config.forms.length && list.every((d) => d && Array.isArray(d.hj) && Array.isArray(d.hts))) return list;
      return hjRows(config, ev, legacyRows(ev, list));
    }
    if (list.length === config.forms.length && list.every((d) => d && d.parts && d.raw && d.first !== undefined && d.status === undefined)) return list;
    return config.forms.map((form) => {
      const d = list.find((x) => x && x.form === form);
      if (!d) return Object.assign(blankField(ev, form), mainParts(config, ev, form));
      const r = legacyRows(ev, [d])[0];
      return Object.assign(blankField(ev, form), { who: whoOf(r) }, r.status === 'None' ? {} : nameParts(config, r.student, r.name), fromMarks(ev, r.m));
    });
  }
  // Result rows (one per form) → track rows in finishing order (JCSD.finishOrder), then blank rows.
  function posRows(config, ev, formRows) {
    const out = J.finishOrder(ev.kind, formRows).map((r) => Object.assign(blankPos(ev), { form: r.form, who: whoOf(r), flag: r.flag || '' }, nameParts(config, r.student, r.name), fromMarks(ev, r.m)));
    while (out.length < config.forms.length) out.push(blankPos(ev));
    return out;
  }
  // Result rows → high jump rows: every bar height anyone jumped, left to right (JCSD.hjGrid), and each student's marks.
  function hjRows(config, ev, formRows) {
    const byForm = config.forms.map((form) => formRows.find((x) => x.form === form) || null);
    const g = J.hjGrid(byForm);
    const hts = g.heights.map((h) => J.rawMark('field', h));
    while (hts.length < J.HJ_COLUMNS) hts.push('');
    return config.forms.map((form, i) => {
      const r = byForm[i];
      const d = blankHJ(form, hts);
      if (!r) return Object.assign(d, mainParts(config, ev, form));
      d.who = whoOf(r);
      if (r.status === 'None') return d;
      g.marks[i].forEach((m, k) => { d.hj[k] = m; });
      return Object.assign(d, nameParts(config, r.student, r.name));
    });
  }

  function blankDraft(config, ev) {
    const lay = layoutOf(config, ev);
    if (lay === 'open') {
      const roster = J.rosterFor(config, ev);
      return roster.length ? roster.map((s) => Object.assign(blankOpen(ev), { form: s.form, student: s.id, name: s.name })) : [blankOpen(ev), blankOpen(ev), blankOpen(ev)];
    }
    if (lay === 'track') return config.forms.map(() => blankPos(ev)); // like the blank paper: names written in finishing order
    if (lay === 'hj') { const hts = Array(J.HJ_COLUMNS).fill(''); return config.forms.map((form) => Object.assign(blankHJ(form, hts), mainParts(config, ev, form))); }
    return config.forms.map((form) => Object.assign(blankField(ev, form), mainParts(config, ev, form)));
  }
  function draftFrom(config, ev, p) {
    const lay = layoutOf(config, ev);
    if (lay === 'open') {
      const rows = J.rowsOf(p).map((r) => Object.assign(blankOpen(ev), { form: r.form, student: r.student, name: r.name, flag: r.flag || '' }, fromMarks(ev, r.m)));
      J.rosterFor(config, ev).forEach((s) => { if (!rows.some((r) => r.student === s.id)) rows.push(Object.assign(blankOpen(ev), { form: s.form, student: s.id, name: s.name })); });
      rows.push(blankOpen(ev));
      return rows;
    }
    const got = J.rowsOf(p);
    if (lay === 'track') return posRows(config, ev, got);
    if (lay === 'hj') return hjRows(config, ev, got);
    return config.forms.map((form) => {
      const r = got.find((x) => x.form === form);
      if (!r) return Object.assign(blankField(ev, form), mainParts(config, ev, form));
      return Object.assign(blankField(ev, form), { who: whoOf(r) }, r.status === 'None' ? {} : nameParts(config, r.student, r.name), fromMarks(ev, r.m));
    });
  }

  const hjHeights = (list) => ((list[0] && list[0].hts) || []).map((h) => (String(h || '').trim() ? J.parseMark('field', h) : null));
  // The paper layouts read by the shared rules (the Google Sheet entry tabs use the same ones).
  function read(config, ev, list) {
    const lay = layoutOf(config, ev);
    if (lay === 'track') return J.trackLines(config, ev, list.map((d) => ({ form: d.form, who: d.who, first: d.first, last: d.last, raw: d.raw[0], flag: d.flag })));
    if (lay === 'hj') return J.hjLines(config, ev, list[0] ? list[0].hts : [], list.map((d) => ({ form: d.form, who: d.who, first: d.first, last: d.last, marks: d.hj })));
    return { rows: list.map((d) => J.entryRow(config, ev, d.form, d.first, d.last, d.raw.map((v) => J.parseMark(ev.kind, v)), { who: d.who })), errors: [], warnings: [] };
  }

  // The result rows to save: one per form (a form not written on the track sheet "did not compete").
  // all = keep empty rows (trials: for the live table).
  function rows(config, ev, draft, all) {
    const list = norm(config, ev, draft);
    if (layoutOf(config, ev) === 'open') {
      const out = list.map((d, i) => Object.assign({ form: d.form || '', status: 'Main', student: d.student || null, name: d.name || '', m: d.raw.map((v) => J.parseMark(ev.kind, v)), _i: i }, d.flag ? { flag: d.flag } : {}));
      return all ? out : out.filter((r) => r.m.some((v) => v !== null) || r.flag);
    }
    return read(config, ev, list).rows;
  }

  // Checks that belong to the paper layout (on top of JCSD.validate): a track row with no form group, a form on
  // two rows, finishing order against the times; high jump heights and marks.
  function check(config, ev, draft) {
    if (layoutOf(config, ev) === 'open') return { errors: [], warnings: [] };
    const r = read(config, ev, norm(config, ev, draft));
    return { errors: r.errors, warnings: r.warnings };
  }
  const sameDraft = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /* ---------- boxes ---------- */
  const markLabel = (ev, k) => (isTrack(ev) ? 'Time' : `Attempt ${k + 1}`);
  function markHtml(ev, d, i, k, uid, off, who) {
    const foul = d.raw[k] === 'X';
    const box = (j, ph, w) => `<input class="pt pt-${w}" id="${uid}-m-${i}-${k}-${j}" data-f="p" data-k="${k}" data-j="${j}" inputmode="${isTrack(ev) ? 'numeric' : 'text'}" enterkeyhint="next" autocomplete="off" spellcheck="false" maxlength="8"
      aria-label="${esc(markLabel(ev, k))} ${isTrack(ev) ? ['minutes', 'seconds', 'hundredths'][j] : ['metres', 'centimetres'][j]} for ${esc(who)}" placeholder="${ph}" value="${esc(foul ? '' : d.parts[k][j])}" ${off || foul ? 'disabled' : ''}>`;
    const inner = isTrack(ev)
      ? `${box(0, 'min', 'min')}<span class="sep colon">:</span>${box(1, 'sec', 'sec')}<span class="sep dot">.</span>${box(2, '1/100', 'h')}`
      : `${box(0, 'm', 'm')}<span class="sep dot">.</span>${box(1, 'cm', 'cm')}<button type="button" class="foul ${foul ? 'on' : ''}" data-foul="${k}" aria-label="Foul on attempt ${k + 1} for ${esc(who)}" aria-pressed="${foul}" ${off ? 'disabled' : ''}>X</button>`;
    return `<div class="mk ${foul ? 'is-foul' : ''}" data-mk="${k}">${inner}</div>`;
  }
  function flagsHtml(d, off, who) {
    return J.FLAGS.map((f) => `<button type="button" class="tick ${d.flag === f ? 'on' : ''}" data-flag="${f}" aria-pressed="${d.flag === f}" aria-label="${f} for ${esc(who)}" title="${{ DNS: 'Did not start', DNF: 'Did not finish', DQ: 'Disqualified' }[f]}" ${off ? 'disabled' : ''}><span>${f}</span></button>`).join('');
  }
  function nameBoxes(d, i, uid, label, cls) {
    const off = d.who === 'None' ? 'disabled' : '';
    return [`<input class="name-in nm-last ${cls || ''}" id="${uid}-last-${i}" data-f="last" list="${uid}-students" placeholder="Surname" aria-label="Surname for ${esc(label)}" value="${esc(d.last)}" autocomplete="off" autocapitalize="characters" spellcheck="false" ${off}>`,
      `<input class="name-in nm-first ${cls || ''}" id="${uid}-first-${i}" data-f="first" placeholder="Firstname" aria-label="First name for ${esc(label)}" value="${esc(d.first)}" autocomplete="off" autocapitalize="characters" spellcheck="false" ${off}>`];
  }
  // Main / Reserve / Saviour / Did not compete. Main and Reserve show the tutor's names for the row's form.
  function whoSelect(config, ev, d, i, uid, cls) {
    const e = (d.form && J.entryFor(config, ev.id, d.form)) || {};
    const who = d.who || 'Main';
    const opt = (v, text) => `<option value="${v}" ${who === v ? 'selected' : ''}>${esc(text)}</option>`;
    return `<select class="who-sel ${cls || ''}" id="${uid}-who-${i}" data-f="who" aria-label="Main, Reserve or Saviour for row ${i + 1}">
        ${opt('Main', e.mainName ? 'Main · ' + e.mainName : 'Main')}
        ${opt('Reserve', e.reserveName ? 'Reserve · ' + e.reserveName : 'Reserve')}
        ${opt('Saviour', 'Saviour')}
        ${opt('None', 'Did not compete')}
      </select>`;
  }
  function formSelect(config, ev, d, i, uid, cls) {
    return `<select class="${cls || ''}" id="${uid}-form-${i}" data-f="form" aria-label="Form group for row ${i + 1}"><option value="">–</option>${config.forms.map((f) => `<option value="${f}" ${d.form === f ? 'selected' : ''}>${esc(J.classLabel(config, ev, f))}</option>`).join('')}</select>`;
  }
  const hjBox = (d, i, k, uid, label) => `<input class="hj-in" id="${uid}-hj-${i}-${k}" data-f="hj" data-k="${k}" ${d.who === 'None' ? 'disabled' : ''} maxlength="3" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="next" aria-label="${esc(label)} at bar ${k + 1}${d.hts[k] ? ' (' + esc(d.hts[k]) + ' m)' : ''}" value="${esc(d.hj[k] || '')}">`;

  /* ---------- rows ---------- */
  function trackRowHtml(config, ev, d, i, uid) {
    const P = J.trackPosLabel(config, i);
    const label = (P === '–' ? 'Row ' + (i + 1) : 'Pos ' + P) + (d.form ? ' ' + J.classLabel(config, ev, d.form) : '');
    const none = d.who === 'None';
    return `<tr data-i="${i}" class="${d.flag ? 'is-flag' : ''} ${none ? 'is-none' : ''}">
      <td class="pos">${esc(P)}</td>
      <td class="num pts" data-c="pts"></td>
      <td class="who">${whoSelect(config, ev, d, i, uid)}</td>
      ${nameBoxes(d, i, uid, label).map((b) => `<td class="nm">${b}</td>`).join('')}
      <td class="fg fg-sel ${d.form ? 'h-' + esc(d.form.charAt(0)) : ''}">${formSelect(config, ev, d, i, uid, 'fg-select')}</td>
      <td class="att">${markHtml(ev, d, i, 0, uid, !!d.flag || none, label)}</td>
      <td class="flags">${flagsHtml(d, none, label)}</td>
    </tr>`;
  }
  function fieldRowHtml(config, ev, d, i, uid) {
    const label = J.classLabel(config, ev, d.form);
    const none = d.who === 'None';
    return `<tr data-i="${i}" class="h-${esc(d.form.charAt(0))} ${none ? 'is-none' : ''}">
      <td class="fg">${esc(label)}</td>
      <td class="who">${whoSelect(config, ev, d, i, uid)}</td>
      ${nameBoxes(d, i, uid, label).map((b) => `<td class="nm">${b}</td>`).join('')}
      ${Array.from({ length: markCount(ev) }, (_, k) => `<td class="att">${markHtml(ev, d, i, k, uid, none, label)}</td>`).join('')}
      <td class="best num" data-c="best">–</td>
      <td class="num pos" data-c="place">–</td>
    </tr>`;
  }
  function hjRowHtml(config, ev, d, i, uid) {
    const label = J.classLabel(config, ev, d.form);
    return `<tr data-i="${i}" class="h-${esc(d.form.charAt(0))} ${d.who === 'None' ? 'is-none' : ''}">
      <td class="fg">${esc(label)}</td>
      <td class="who">${whoSelect(config, ev, d, i, uid)}</td>
      ${nameBoxes(d, i, uid, label).map((b) => `<td class="nm">${b}</td>`).join('')}
      ${d.hj.map((_, k) => `<td class="hj">${hjBox(d, i, k, uid, label)}</td>`).join('')}
      <td class="best num" data-c="best">–</td>
      <td class="num pos" data-c="place">–</td>
    </tr>`;
  }
  function openRowHtml(config, ev, d, i, uid) {
    const label = d.name || 'Row ' + (i + 1);
    return `<tr data-i="${i}" class="${d.flag ? 'is-flag' : ''}">
      <td class="who"><input class="name-in" id="${uid}-name-${i}" data-f="name" list="${uid}-names" placeholder="${ev.sport === 'relay' ? 'Team name' : 'Student name'}" value="${esc(d.name)}" autocomplete="off"></td>
      <td><select id="${uid}-form-${i}" data-f="form" aria-label="Form for ${esc(label)}"><option value="">–</option>${config.forms.map((f) => `<option value="${f}" ${d.form === f ? 'selected' : ''}>${esc(J.yearOf(config, ev.year).cls + f)}</option>`).join('')}</select></td>
      ${Array.from({ length: markCount(ev) }, (_, k) => `<td class="att">${markHtml(ev, d, i, k, uid, isTrack(ev) && d.flag, label)}</td>`).join('')}
      ${isTrack(ev) ? `<td class="flags">${flagsHtml(d, '', label)}</td>` : '<td class="best num" data-c="best">–</td>'}
      <td class="num pos" data-c="place">–</td>
      <td><button type="button" class="icon-btn" data-del-row="${i}" aria-label="Remove ${esc(label)}">✕</button></td>
    </tr>`;
  }
  function rowHtml(config, ev, d, i, uid) {
    const lay = layoutOf(config, ev);
    if (lay === 'open') return openRowHtml(config, ev, fixOpen(ev, d), i, uid);
    if (lay === 'track') return trackRowHtml(config, ev, d, i, uid);
    if (lay === 'hj') return hjRowHtml(config, ev, d, i, uid);
    return fieldRowHtml(config, ev, d, i, uid);
  }

  /* ---------- phone layout: one row of the sheet at a time ---------- */
  function cardHtml(config, ev, d, i, uid, n) {
    const track = isTrack(ev);
    const P = J.trackPosLabel(config, i);
    const label = track ? (P === '–' ? 'Row ' + (i + 1) : 'Pos ' + P) : J.classLabel(config, ev, d.form);
    const house = d.form ? J.houseOf(config, d.form) : { name: '' };
    const marks = track
      ? `<div class="fc-time"><span class="fc-label">Time <small>min : sec . 1/100</small></span>${markHtml(ev, d, i, 0, uid, !!d.flag || d.who === 'None', label)}<span class="fc-label">Status</span><div class="fc-flags">${flagsHtml(d, d.who === 'None', label)}</div></div>`
      : `<div class="fc-marks n${markCount(ev)}">${Array.from({ length: markCount(ev) }, (_, k) => `<div class="fc-mark"><span>${markLabel(ev, k)} <small>metres . cm</small></span>${markHtml(ev, d, i, k, uid, d.who === 'None', label)}</div>`).join('')}</div>`;
    const nav = (k) => (track ? (J.trackPosLabel(config, k) === '–' ? 'Row ' + (k + 1) : 'Pos ' + J.trackPosLabel(config, k)) : J.classLabel(config, ev, config.forms[k]));
    return `<div class="form-card ${d.form ? 'h-' + esc(d.form.charAt(0)) : ''} ${d.flag ? 'is-flag' : ''} ${d.who === 'None' ? 'is-none' : ''}" data-i="${i}">
      <div class="fc-head"><span class="fc-form">${esc(label)}</span><span class="fc-house">${esc(house.name)}</span>
        ${track ? '<span class="fc-place"><small>Pts</small><b data-c="pts">–</b></span>' : '<span class="fc-place"><small>Position</small><b data-c="place">–</b></span>'}</div>
      ${track ? `<label class="fc-label" for="${uid}-form-${i}">Form group</label>${formSelect(config, ev, d, i, uid, 'fc-select')}` : ''}
      <label class="fc-label" for="${uid}-who-${i}">Student name <small>Main · Reserve · Saviour</small></label>
      ${whoSelect(config, ev, d, i, uid, 'fc-select')}
      <div class="fc-names">${nameBoxes(d, i, uid, label, 'fc-name').join('')}</div>
      ${marks}
      ${track ? '' : '<div class="fc-best">Best <b data-c="best">–</b></div>'}
      <div class="fc-nav"><button type="button" class="btn ghost" data-goform="${i - 1}" ${i === 0 ? 'disabled' : ''}>${SD.ui.icon('left')}${i > 0 ? esc(nav(i - 1)) : ''}</button><span class="muted sm">${i + 1} of ${n}</span><button type="button" class="btn ghost" data-goform="${i + 1}" ${i >= n - 1 ? 'disabled' : ''}>${i < n - 1 ? esc(nav(i + 1)) : ''}${SD.ui.icon('right')}</button></div>
    </div>`;
  }

  const lists = (config, ev, uid) => {
    const c = candidates(config, ev).slice(0, 900);
    return `<datalist id="${uid}-students">${c.map((s) => `<option value="${esc(pickValue(s))}">${esc((s.grade || J.yearOf(config, ev.year).cls) + s.form)}</option>`).join('')}</datalist>
      <datalist id="${uid}-names">${c.map((s) => `<option value="${esc(s.name)}">${esc((s.grade || J.yearOf(config, ev.year).cls) + s.form)}</option>`).join('')}</datalist>`;
  };

  // The strip across the top of the printed sheet: event, year group, category.
  function paperHead(config, ev) {
    const y = J.yearOf(config, ev.year);
    const tick = (g, text) => `<span class="ph-tick ${ev.gender === g ? 'on' : ''}">${text}</span>`;
    const title = isTrack(ev) ? 'Track results' : J.isHighJump(ev) ? 'High jump results' : 'Field results';
    return `<div class="paper-head">
      <div class="ph-title"><small>Jumeirah College · Sports Day</small><b>${title}</b></div>
      <div class="ph-box grow"><span class="ph-lab">Event</span><b>${esc(ev.sportName)}</b></div>
      <div class="ph-box"><span class="ph-lab">Year group</span><b>${esc(y.id === '12' ? 'Sixth Form' : 'Year ' + y.id)}</b></div>
      <div class="ph-box"><span class="ph-lab">Category</span><div class="ph-ticks">${tick('boys', 'Boys')}${tick('girls', 'Girls')}${tick('mixed', 'Mixed')}</div></div>
    </div>`;
  }
  function paperFoot(config, ev) {
    const t = (config.scoring && config.scoring.table) || J.DEFAULT_TABLE;
    const ord = (k) => ['1st', '2nd', '3rd'][k] || k + 1 + 'th';
    const pts = config.scoring && config.scoring.mode === 'entrants' ? 'one point per competitor beaten, plus one' : t.map((p, k) => ord(k) + ' ' + p).join(' · ');
    const rule = isTrack(ev) ? 'Time format: min : sec . hundredths — e.g. 12.45 · 1:02.78 · 5:15.34 &nbsp;·&nbsp; <b>DNS</b> = Did Not Start · <b>DNF</b> = Did Not Finish · <b>DQ</b> = Disqualified'
      : J.isHighJump(ev) ? '<b>O</b> = clear · <b>X</b> = fail · <b>–</b> = pass · <b>BEST</b> = highest height cleared'
        : 'Distances in METRES · <b>X</b> = foul · <b>–</b> = no attempt · ties: =3';
    return `<div class="paper-foot"><span><b>Points</b> ${esc(pts)} — added automatically</span><span>${rule}</span></div>`;
  }

  function renderCards(config, ev, draft, uid, idx) {
    const i = Math.max(0, Math.min(draft.length - 1, idx || 0));
    const track = isTrack(ev);
    const chip = (d, k) => (track ? (J.trackPosLabel(config, k) === '–' ? '–' : 'Pos ' + J.trackPosLabel(config, k)) : J.classLabel(config, ev, d.form));
    return `<div class="sheet-wrap" data-uid="${uid}">${lists(config, ev, uid)}<div class="form-chips" role="tablist" aria-label="${track ? 'Places' : 'Forms'}">${draft.map((d, k) => `<button type="button" role="tab" aria-selected="${k === i}" class="fchip ${d.form ? 'h-' + esc(d.form.charAt(0)) : ''} ${k === i ? 'on' : ''}" data-goform="${k}"><b>${esc(chip(d, k))}</b><i class="fchip-s"></i></button>`).join('')}</div>
      <div class="cards-one">${cardHtml(config, ev, draft[i], i, uid, draft.length)}</div></div>`;
  }

  // Returns the sheet HTML. `uid` keeps element ids unique when two sheets exist on a page.
  // opts.cards: phone layout (one row at a time) with opts.form = which row is showing. High jump always uses the grid.
  function render(config, ev, draftIn, uid, opts) {
    const lay = layoutOf(config, ev);
    const draft = norm(config, ev, draftIn);
    if (opts && opts.cards && (lay === 'track' || lay === 'field')) return renderCards(config, ev, draft, uid, opts.form);
    const field = !isTrack(ev);
    if (lay === 'open') {
      const head = field ? Array.from({ length: markCount(ev) }, (_, k) => `<th class="att">Attempt ${k + 1}<small>metres</small></th>`).join('') + '<th class="num">Best</th>' : '<th class="att">Time<small class="tsub"><i>min</i><i>sec</i><i>1/100</i></small></th><th class="flags">Status<small class="tsub"><i>DNS</i><i>DNF</i><i>DQ</i></small></th>';
      return `<div class="sheet-wrap" data-uid="${uid}">${lists(config, ev, uid)}<div class="table-wrap">
        <table class="entry-table paper ${field ? 'is-field' : 'is-track'} is-open">
          <thead><tr><th>${ev.sport === 'relay' ? 'Team' : 'Student'}</th><th>Form</th>${head}<th class="num">Position</th><th></th></tr></thead>
          <tbody>${draft.map((d, i) => rowHtml(config, ev, d, i, uid)).join('')}</tbody>
        </table></div>
        <div class="demo-row add-rows"><button type="button" class="btn ghost sm" data-add-row="1">+ Add a row</button><button type="button" class="btn ghost sm" data-add-row="5">+ Add 5 rows</button><span class="muted sm">Rows with no mark are not saved.</span></div></div>`;
    }
    let thead;
    if (lay === 'track') {
      thead = `<tr><th class="pos" rowspan="2">Pos</th><th class="num" rowspan="2">Pts<small>auto</small></th><th class="sn" colspan="3">Student name</th><th class="fg" rowspan="2">Form group<small>e.g. 7G1 · 10S3</small></th><th class="att" rowspan="2">Time<small class="tsub"><i>min</i><i>sec</i><i>1/100</i></small></th><th class="flags" rowspan="2">Status<small class="tsub"><i>DNS</i><i>DNF</i><i>DQ</i></small></th></tr>
        <tr class="sub"><th class="who">Main / Reserve<br>/ Saviour</th><th>Surname</th><th>Firstname</th></tr>`;
    } else if (lay === 'hj') {
      const hts = draft[0] ? draft[0].hts : [];
      thead = `<tr><th class="fg" rowspan="2">Form<br>group</th><th class="sn" colspan="3">Student name</th><th class="hj-bar" colspan="${hts.length}">Bar height (metres) — write each new height left to right · marks: O clear · X fail · – pass</th><th class="num" rowspan="2">Best<small>metres</small></th><th class="num" rowspan="2">Position<small>ties: =3 · auto</small></th></tr>
        <tr class="sub"><th class="who">Main / Reserve<br>/ Saviour</th><th>Surname</th><th>Firstname</th>${hts.map((h, k) => `<th class="hj-h"><input class="hj-ht" id="${uid}-ht-${k}" data-f="ht" data-k="${k}" inputmode="decimal" maxlength="5" placeholder="${k === 0 ? '1.30' : ''}" aria-label="Bar height ${k + 1} in metres" value="${esc(h)}" autocomplete="off"></th>`).join('')}</tr>`;
    } else {
      thead = `<tr><th class="fg" rowspan="2">Form<br>group</th><th class="sn" colspan="3">Student name</th>${Array.from({ length: markCount(ev) }, (_, k) => `<th class="att" rowspan="2">Attempt ${k + 1}<small>metres</small></th>`).join('')}<th class="num" rowspan="2">Best<small>metres</small></th><th class="num" rowspan="2">Position<small>ties: =3 · auto</small></th></tr>
        <tr class="sub"><th class="who">Main / Reserve<br>/ Saviour</th><th>Surname</th><th>Firstname</th></tr>`;
    }
    return `<div class="sheet-wrap" data-uid="${uid}">${lists(config, ev, uid)}${paperHead(config, ev)}<div class="table-wrap">
        <table class="entry-table paper ${lay === 'track' ? 'is-track is-pos' : lay === 'hj' ? 'is-field is-hj' : 'is-field'}">
          <thead>${thead}</thead>
          <tbody>${draft.map((d, i) => rowHtml(config, ev, d, i, uid)).join('')}</tbody>
        </table>
      </div>${paperFoot(config, ev)}</div>`;
  }

  // Which result row each row on screen is (a track row maps to its form; a form's second row maps to nothing).
  function scored(config, ev, draft) {
    const lay = layoutOf(config, ev);
    const list = norm(config, ev, draft);
    const rk = J.rank(ev.kind, rows(config, ev, list, true));
    let at;
    if (lay === 'track') {
      const first = {};
      list.forEach((d, i) => { if (d.form && first[d.form] === undefined) first[d.form] = i; });
      at = list.map((d, i) => (d.form && first[d.form] === i ? rk.rows[config.forms.indexOf(d.form)] : null));
    } else at = list.map((_, i) => rk.rows[i]);
    return { list, rk, at };
  }

  // Updates best, place, points, red boxes and the record highlight without redrawing (keeps typing focus).
  function patch(box, config, ev, draft) {
    const lay = layoutOf(config, ev);
    const { list, rk, at } = scored(config, ev, draft);
    const rc = J.recordCheck(ev.kind, rk, config.records[ev.id]);
    const isRec = (r) => !!(rc && r && rc.row.index === r.index);
    box.querySelectorAll('.fchip[data-goform]').forEach((b) => {
      const k = Number(b.dataset.goform);
      const r = at[k];
      const d = list[k];
      b.classList.toggle('done', !!r && (r.best !== null || r.m.some((v) => v === 'X') || !!(d && d.flag)));
      b.classList.toggle('dnc', lay !== 'track' && !!r && r.status === 'None');
      b.classList.toggle('bad', !!r && r.m.some((v) => typeof v === 'number' && !isFinite(v)));
      b.classList.toggle('rec', isRec(r));
      b.querySelector('.fchip-s').textContent = lay === 'track' ? (d && d.form ? J.classLabel(config, ev, d.form) : '') : r && r.place ? '#' + r.place : '';
    });
    box.querySelectorAll('.entry-table tbody tr, .form-card[data-i]').forEach((tr) => {
      const i = Number(tr.dataset.i);
      const r = at[i];
      const d = list[i];
      const best = tr.querySelector('[data-c=best]');
      if (best) best.textContent = r && r.best !== null ? (lay === 'open' ? J.formatMark(ev.kind, r.best) : J.rawMark(ev.kind, r.best).replace('.', ' . ')) : r && r.m.some((v) => v === 'X') ? '✕' : '–';
      const place = tr.querySelector('[data-c=place]');
      if (place) place.innerHTML = r && r.place ? (lay === 'open' ? medal(r.place) : esc(String(r.place))) : d && d.flag ? `<span class="place-n">${d.flag}</span>` : '–';
      const pts = tr.querySelector('[data-c=pts]');
      if (pts) pts.textContent = r && r.place ? J.pointsFor(r.place, rk.entrants, config.scoring) : d && d.flag ? d.flag : '';
      if (lay === 'track') tr.classList.toggle('is-order', !!(r && r.place && r.place !== i + 1));
      tr.querySelectorAll('.mk[data-mk]').forEach((mk) => {
        const v = r ? r.m[Number(mk.dataset.mk)] : null;
        mk.classList.toggle('is-bad', typeof v === 'number' && !isFinite(v));
      });
      tr.querySelectorAll('input[data-f=hj]').forEach((inp) => { inp.classList.toggle('is-bad', J.hjMark(inp.value) === null); });
      tr.classList.toggle('is-record', isRec(r));
    });
    if (lay === 'hj') {
      const hs = hjHeights(list);
      box.querySelectorAll('input[data-f=ht]').forEach((inp, k) => { inp.classList.toggle('is-bad', inp.value.trim() !== '' && !(isNum(hs[k]) && hs[k] > 0)); });
    }
    return { ranked: rk, record: rc };
  }

  // Wires up a sheet inside `box`. ctx: { config, event, getDraft(), setDraft(draft), onChange() }
  function bind(box, ctx) {
    const ev = ctx.event;
    const lay = layoutOf(ctx.config, ev);
    const uidOf = () => { const w = box.querySelector('[data-uid]'); return w ? w.dataset.uid : 'x'; };
    const current = () => norm(ctx.config, ev, ctx.getDraft());
    const redraw = (draft) => { box.innerHTML = render(ctx.config, ev, draft, uidOf()); ctx.onChange(); };
    const copy = (d) => Object.assign({}, d, d.raw ? { raw: d.raw.slice(), parts: d.parts.map((p) => p.slice()) } : {}, d.hj ? { hj: d.hj.slice(), hts: d.hts.slice() } : {});
    const update = (el, fn) => {
      const draft = current().map(copy);
      const tr = el.closest('[data-i]');
      const i = Number(tr.dataset.i);
      fn(draft[i], draft, i);
      ctx.setDraft(draft);
      return { draft, i, tr };
    };
    const redrawRow = (tr, d, i) => {
      const uid = uidOf();
      tr.outerHTML = tr.classList.contains('form-card') ? cardHtml(ctx.config, ev, d, i, uid, current().length) : rowHtml(ctx.config, ev, d, i, uid);
      return box.querySelector(`[data-i="${i}"]`);
    };
    // A form group chosen on a track row: the picker (Main / Reserve) writes that form's student in, unless
    // someone else's name has already been typed.
    const refill = (d, form) => {
      const old = whoNames(ctx.config, ev, d.form, d.who);
      const had = J.joinName(d.first, d.last);
      d.form = form;
      if ((d.who === 'Main' || d.who === 'Reserve') && (!had || J.norm(had) === J.norm(J.joinName(old.first, old.last)))) Object.assign(d, whoNames(ctx.config, ev, d.form, d.who));
    };
    // After a name is typed or picked: set the picker to Main or Reserve if it is that student, otherwise Saviour.
    const matchWho = (d, row) => {
      const nm = J.norm(J.joinName(d.first, d.last));
      if (!nm || d.who === 'None') return;
      const e = (d.form && J.entryFor(ctx.config, ev.id, d.form)) || {};
      const w = e.mainName && J.norm(e.mainName) === nm ? 'Main' : e.reserveName && J.norm(e.reserveName) === nm ? 'Reserve' : 'Saviour';
      if (w === d.who) return;
      d.who = w;
      const ws = row && row.querySelector('select[data-f=who]');
      if (ws) ws.value = w;
    };

    box.addEventListener('click', (e) => {
      const add = e.target.closest('[data-add-row]');
      if (add && box.contains(add)) {
        const n = Number(add.dataset.addRow);
        const d = current().concat(Array.from({ length: n }, () => blankOpen(ev)));
        ctx.setDraft(d); redraw(d);
        const inp = box.querySelector(`#${uidOf()}-name-${d.length - n}`);
        if (inp) inp.focus();
        return;
      }
      const del = e.target.closest('[data-del-row]');
      if (del && box.contains(del)) {
        const d = current().filter((_, i) => i !== Number(del.dataset.delRow));
        ctx.setDraft(d.length ? d : [blankOpen(ev)]); redraw(ctx.getDraft());
        return;
      }
      const go = e.target.closest('[data-goform]');
      if (go && box.contains(go) && ctx.onGoForm) { ctx.onGoForm(Number(go.dataset.goform)); return; }
      const foul = e.target.closest('[data-foul]');
      if (foul && box.contains(foul)) {
        const k = Number(foul.dataset.foul);
        const { draft, i, tr } = update(foul, (d) => { d.raw[k] = d.raw[k] === 'X' ? '' : 'X'; d.parts[k] = d.parts[k].map(() => ''); });
        const mk = tr.querySelector(`.mk[data-mk="${k}"]`);
        const on = draft[i].raw[k] === 'X';
        mk.classList.toggle('is-foul', on);
        mk.querySelectorAll('input').forEach((inp) => { inp.value = ''; inp.disabled = on; });
        foul.classList.toggle('on', on);
        foul.setAttribute('aria-pressed', on);
        if (!on) mk.querySelector('input').focus();
        ctx.onChange();
        return;
      }
      const flag = e.target.closest('[data-flag]');
      if (flag && box.contains(flag)) {
        const f = flag.dataset.flag;
        const { draft, i, tr } = update(flag, (d) => {
          d.flag = d.flag === f ? '' : f;
          if (d.flag) { d.raw = d.raw.map(() => ''); d.parts = d.parts.map((p) => p.map(() => '')); }
        });
        redrawRow(tr, draft[i], i);
        ctx.onChange();
      }
    });

    box.addEventListener('input', (e) => {
      const t = e.target;
      const f = t.dataset.f;
      if (f === 'ht') { // a bar height across the top of the high jump sheet: the same on every row
        const k = Number(t.dataset.k);
        ctx.setDraft(current().map((d) => { const c = copy(d); c.hts[k] = t.value; return c; }));
        ctx.onChange();
        return;
      }
      if (!t.closest('[data-i]') || ['p', 'name', 'last', 'first', 'hj'].indexOf(f) < 0) return;
      update(t, (d, draft, i) => {
        if (f === 'hj') {
          const up = t.value.toUpperCase().replace(/0/g, 'O').replace(/[–—]/g, '-');
          if (up !== t.value) t.value = up;
          d.hj[Number(t.dataset.k)] = up;
          return;
        }
        if (f === 'p') {
          const k = Number(t.dataset.k), j = Number(t.dataset.j);
          const mk = t.closest('.mk');
          const val = t.value.trim();
          if (!isTrack(ev) && /^x$/i.test(val)) { // typed X: a foul
            d.raw[k] = 'X'; d.parts[k] = d.parts[k].map(() => '');
            mk.classList.add('is-foul');
            mk.querySelectorAll('input').forEach((inp) => { inp.value = ''; inp.disabled = true; });
            const fb = mk.querySelector('[data-foul]'); if (fb) { fb.classList.add('on'); fb.setAttribute('aria-pressed', 'true'); }
            return;
          }
          if (/[:.,]/.test(val)) { // a whole mark typed or pasted into one box: share it out
            const v = J.parseMark(ev.kind, val);
            if (isNum(v)) {
              d.parts[k] = partsOf(ev, v);
              mk.querySelectorAll('input[data-f=p]').forEach((inp, jj) => { inp.value = d.parts[k][jj]; });
            } else d.parts[k][j] = val.replace(/[^0-9]/g, '');
          } else d.parts[k][j] = t.value;
          d.raw[k] = rawOf(ev, d.parts[k], false);
          // Seconds typed in full (2 digits after minutes): jump to the hundredths box.
          if (isTrack(ev) && j === 1 && d.parts[k][0] && /^\d{2}$/.test(val)) { const nx = mk.querySelector('[data-j="2"]'); if (nx) nx.focus(); }
          return;
        }
        if (f === 'name') {
          d.name = t.value;
          const match = candidates(ctx.config, ev).find((s) => s.name.toLowerCase() === J.cleanName(t.value).toLowerCase());
          d.student = match ? match.id : null;
          if (match && !d.form && match.form) {
            d.form = match.form;
            const sel = t.closest('[data-i]').querySelector('select[data-f="form"]');
            if (sel) sel.value = match.form;
          }
          return;
        }
        d[f] = t.value;
        // Picked "Surname, First name" from the list: split it into the two boxes (track: and fill the form group).
        if (f === 'last' && t.value.indexOf(',') > 0) {
          const hit = candidates(ctx.config, ev).find((s) => pickValue(s).toLowerCase() === J.cleanName(t.value).toLowerCase());
          if (hit) {
            d.last = lastOf(hit); d.first = firstOf(hit);
            t.value = d.last;
            const fi = document.getElementById(`${uidOf()}-first-${i}`);
            if (fi) fi.value = d.first;
            const row = t.closest('[data-i]');
            if (lay === 'track' && !d.form && hit.form && ctx.config.forms.indexOf(hit.form) >= 0) {
              d.form = hit.form;
              const sel = row.querySelector('select[data-f="form"]');
              if (sel) { sel.value = hit.form; (sel.closest('td') || sel).classList.add('h-' + hit.form.charAt(0)); }
            }
            const nx = row.querySelector('input[data-f=p]:not([disabled]), input[data-f=hj]');
            if (nx) nx.focus();
          }
        }
        matchWho(d, t.closest('[data-i]'));
      });
      ctx.onChange();
    });

    box.addEventListener('change', (e) => {
      const t = e.target;
      // Leaving a box: write hundredths / centimetres (and seconds after minutes) with two digits, as on paper.
      if (t.dataset.f === 'p' && /^\d$/.test(t.value.trim())) {
        const j = Number(t.dataset.j);
        const mk = t.closest('.mk');
        const hasMin = isTrack(ev) && mk.querySelector('[data-j="0"]').value.trim();
        if (j === partCount(ev) - 1 || (isTrack(ev) && j === 1 && hasMin)) {
          t.value = '0' + t.value.trim();
          update(t, (d) => { const k = Number(t.dataset.k); d.parts[k][j] = t.value; d.raw[k] = rawOf(ev, d.parts[k], false); });
          ctx.onChange();
        }
        return;
      }
      if (t.dataset.f === 'ht') { // tidy a bar height: 1.3 → 1.30, 130 (cm) → 1.30
        const v = J.parseMark('field', t.value);
        const h = isNum(v) && v > 0 ? J.rawMark('field', v >= 1000 ? Math.round(v / 100) : v) : null;
        if (h && h !== t.value) {
          t.value = h;
          const k = Number(t.dataset.k);
          ctx.setDraft(current().map((d) => { const c = copy(d); c.hts[k] = h; return c; }));
          ctx.onChange();
        }
        return;
      }
      if (t.dataset.f === 'who') { // Main / Reserve write the tutor's names in; Saviour empties the boxes to type
        const { draft, i, tr } = update(t, (d) => {
          d.who = t.value;
          if (d.who === 'Main' || d.who === 'Reserve') Object.assign(d, whoNames(ctx.config, ev, d.form, d.who));
          else { d.first = ''; d.last = ''; }
          if (d.who === 'None') {
            d.flag = '';
            if (d.raw) { d.raw = d.raw.map(() => ''); d.parts = d.parts.map((p) => p.map(() => '')); }
            if (d.hj) d.hj = d.hj.map(() => '');
          }
        });
        const row = redrawRow(tr, draft[i], i);
        ctx.onChange();
        const nx = row && (t.value === 'Saviour' || !J.joinName(draft[i].first, draft[i].last) ? row.querySelector('input[data-f=last]:not([disabled])') : row.querySelector('input[data-f=p]:not([disabled]), input[data-f=hj]:not([disabled])'));
        if (nx) nx.focus();
        return;
      }
      if (t.dataset.f !== 'form') return;
      if (lay === 'open') { update(t, (d) => { d.form = t.value; }); ctx.onChange(); return; }
      const { draft, i, tr } = update(t, (d) => { refill(d, t.value); matchWho(d, null); });
      const row = redrawRow(tr, draft[i], i);
      ctx.onChange();
      const nx = row && row.querySelector('input[data-f=p]:not([disabled])');
      if (nx) nx.focus();
    });

    box.addEventListener('keydown', (e) => {
      const t = e.target;
      if (t.dataset.f === 'hj' || t.dataset.f === 'ht') { // Enter and the arrow keys move around the grid like a spreadsheet
        const k = Number(t.dataset.k);
        const tr = t.closest('[data-i]');
        const i = tr ? Number(tr.dataset.i) : -1;
        const uid = uidOf();
        const at = (r, c) => (r < 0 ? document.getElementById(`${uid}-ht-${c}`) : document.getElementById(`${uid}-hj-${r}-${c}`));
        const go = { Enter: [i + 1, k], ArrowDown: [i + 1, k], ArrowUp: [i - 1, k], ArrowRight: [i, k + 1], ArrowLeft: [i, k - 1] }[e.key];
        if (!go || ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && t.value && t.selectionStart !== (e.key === 'ArrowRight' ? t.value.length : 0))) return;
        const nx = at(go[0], go[1]);
        if (nx) { e.preventDefault(); nx.focus(); nx.select(); }
        return;
      }
      if (t.dataset.f !== 'p') return;
      const mk = t.closest('.mk');
      const parts = Array.from(mk.querySelectorAll('input[data-f=p]'));
      const j = parts.indexOf(t);
      // ":" "." "," or space moves to the next box, like the dots printed on the sheet.
      if ([':', '.', ',', ' '].indexOf(e.key) >= 0 && j < parts.length - 1 && t.value) { e.preventDefault(); parts[j + 1].focus(); parts[j + 1].select(); return; }
      if (e.key === 'Backspace' && !t.value && j > 0) { e.preventDefault(); parts[j - 1].focus(); return; }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const groups = Array.from(box.querySelectorAll('.mk')).filter((g) => g.querySelector('input:not([disabled])'));
      const n = groups[groups.indexOf(mk) + 1];
      if (n) n.querySelector('input:not([disabled])').focus();
      else if (ctx.onLastEnter) ctx.onLastEnter();
    });
  }

  // Label used in check messages: the form (Sports Day) or the student's name / row number (trials).
  const labelFor = (config, ev) => (r, i) => (open(config) ? (J.cleanName(r.name) || 'Row ' + ((r._i !== undefined ? r._i : i) + 1)) : J.classLabel(config, ev, r.form));
  SD.entry = { markCount, blankDraft, draftFrom, rows, check, sameDraft, render, patch, bind, labelFor, open, partsOf, rawOf, layoutOf };
})(window.SD);
