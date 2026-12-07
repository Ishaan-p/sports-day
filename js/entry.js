/* JC Sports Day website: the results-entry table, shared by the backup station and HQ corrections.
   Same layout and rules as the iPad app: competitor dropdown per form, marks, live best and place. */
window.SD = window.SD || {};
(function (SD) {
  'use strict';
  const J = window.JCSD;
  const { esc, houseTag, medal } = SD.ui;

  const markCount = (ev) => (ev.kind === 'track' ? 1 : Math.max(1, ev.attempts || 3));

  const open = (config) => J.openRows(config);
  const blankRow = (ev) => ({ form: '', status: 'Main', student: null, name: '', raw: Array(markCount(ev)).fill('') });
  function blankDraft(config, ev) {
    if (open(config)) {
      const roster = J.rosterFor(config, ev);
      return roster.length ? roster.map((s) => ({ form: s.form, status: 'Main', student: s.id, name: s.name, raw: Array(markCount(ev)).fill('') })) : [blankRow(ev), blankRow(ev), blankRow(ev)];
    }
    return config.forms.map((form) => {
      const e = J.entryFor(config, ev.id, form);
      return { form, status: e && e.mainName ? 'Main' : 'Saviour', student: null, name: '', raw: Array(markCount(ev)).fill('') };
    });
  }
  function draftFrom(config, ev, p) {
    if (open(config)) {
      const rows = J.rowsOf(p).map((r) => {
        const raw = r.m.map((v) => J.rawMark(ev.kind, v));
        while (raw.length < markCount(ev)) raw.push('');
        return { form: r.form, status: 'Main', student: r.student, name: r.name, raw: raw.slice(0, markCount(ev)) };
      });
      J.rosterFor(config, ev).forEach((s) => { if (!rows.some((r) => r.student === s.id)) rows.push({ form: s.form, status: 'Main', student: s.id, name: s.name, raw: Array(markCount(ev)).fill('') }); });
      rows.push(blankRow(ev));
      return rows;
    }
    return config.forms.map((form) => {
      const r = J.rowsOf(p).find((x) => x.form === form);
      if (!r) return blankDraft(config, ev).find((x) => x.form === form);
      const raw = r.m.map((v) => J.rawMark(ev.kind, v));
      while (raw.length < markCount(ev)) raw.push('');
      return { form, status: r.status, student: r.status === 'Saviour' ? r.student : null, name: r.status === 'Saviour' ? r.name : '', raw: raw.slice(0, markCount(ev)) };
    });
  }
  // all = keep empty rows (for the live table); otherwise only rows with a mark are saved in student-list mode.
  function rows(config, ev, draft, all) {
    if (open(config)) {
      const out = draft.map((d, i) => ({ form: d.form || '', status: 'Main', student: d.student || null, name: d.name || '', m: d.raw.map((v) => J.parseMark(ev.kind, v)), _i: i }));
      return all ? out : out.filter((r) => r.m.some((v) => v !== null));
    }
    return draft.map((d) => {
      const e = J.entryFor(config, ev.id, d.form) || {};
      const m = d.raw.map((v) => J.parseMark(ev.kind, v));
      if (d.status === 'Main') return { form: d.form, status: 'Main', student: e.main || null, name: e.mainName || '', m };
      if (d.status === 'Reserve') return { form: d.form, status: 'Reserve', student: e.reserve || null, name: e.reserveName || '', m };
      if (d.status === 'Saviour') return { form: d.form, status: 'Saviour', student: d.student || null, name: d.name || '', m };
      return { form: d.form, status: 'None', student: null, name: '', m };
    });
  }
  const sameDraft = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function candidates(config, ev) {
    return config.students.filter((s) => (!s.year || s.year === ev.year) && (!s.gender || s.gender === ev.gender));
  }

  function openRowHtml(config, ev, d, i, uid) {
    const label = d.name || 'Row ' + (i + 1);
    const mark = (k) => `<td class="att"><div class="att-box">
        <input id="${uid}-m-${i}-${k}" data-f="m" data-k="${k}" inputmode="decimal" autocomplete="off" spellcheck="false" aria-label="${ev.kind === 'field' ? 'Attempt ' + (k + 1) : 'Time'} for ${esc(label)}" placeholder="${ev.kind === 'field' ? '0.00' : '00.00'}" value="${esc(d.raw[k])}">
        ${ev.kind === 'field' ? `<button type="button" class="foul ${d.raw[k] === 'X' ? 'on' : ''}" data-foul="${k}" aria-label="Foul on attempt ${k + 1}" aria-pressed="${d.raw[k] === 'X'}">X</button>` : ''}
      </div></td>`;
    return `<tr data-i="${i}">
      <td class="who"><input class="name-in" id="${uid}-name-${i}" data-f="name" list="${uid}-students" placeholder="${ev.sport === 'relay' ? 'Team name' : 'Student name'}" value="${esc(d.name)}" autocomplete="off"></td>
      <td><select id="${uid}-form-${i}" data-f="form" aria-label="Form for ${esc(label)}"><option value="">–</option>${config.forms.map((f) => `<option value="${f}" ${d.form === f ? 'selected' : ''}>${esc(J.yearOf(config, ev.year).cls + f)}</option>`).join('')}</select></td>
      ${Array.from({ length: markCount(ev) }, (_, k) => mark(k)).join('')}
      ${ev.kind === 'field' ? '<td class="best num" data-c="best">–</td>' : ''}
      <td class="num" data-c="place">–</td>
      <td><button type="button" class="icon-btn" data-del-row="${i}" aria-label="Remove ${esc(label)}">✕</button></td>
    </tr>`;
  }

  function rowHtml(config, ev, d, i, uid) {
    if (open(config)) return openRowHtml(config, ev, d, i, uid);
    const e = J.entryFor(config, ev.id, d.form) || {};
    const off = d.status === 'None' ? 'disabled' : '';
    const label = J.classLabel(config, ev, d.form);
    const opt = (v, text) => `<option value="${v}" ${d.status === v ? 'selected' : ''}>${esc(text)}</option>`;
    const mark = (k) => `<td class="att"><div class="att-box">
        <input id="${uid}-m-${i}-${k}" data-f="m" data-k="${k}" inputmode="decimal" autocomplete="off" spellcheck="false"
          aria-label="${ev.kind === 'field' ? 'Attempt ' + (k + 1) : 'Time'} for ${esc(label)}" placeholder="${ev.kind === 'field' ? '0.00' : '00.00'}" value="${esc(d.raw[k])}" ${off}>
        ${ev.kind === 'field' ? `<button type="button" class="foul ${d.raw[k] === 'X' ? 'on' : ''}" data-foul="${k}" aria-label="Foul on attempt ${k + 1}" aria-pressed="${d.raw[k] === 'X'}" ${off}>X</button>` : ''}
      </div></td>`;
    return `<tr data-i="${i}" class="${d.status === 'None' ? 'is-none' : ''}">
      <td>${houseTag(label, d.form)}</td>
      <td class="who"><div class="who-row">
        <select id="${uid}-who-${i}" data-f="status" aria-label="Competitor for ${esc(label)}">
          ${e.mainName ? opt('Main', 'Main · ' + e.mainName) : ''}
          ${e.reserveName ? opt('Reserve', 'Reserve · ' + e.reserveName) : ''}
          ${opt('Saviour', e.mainName || e.reserveName ? 'Saviour…' : 'Competed')}
          ${opt('None', 'Did not compete')}
        </select>
        <input class="name-in" id="${uid}-name-${i}" data-f="name" list="${uid}-students" placeholder="Student's name" aria-label="Student's name for ${esc(label)}" value="${esc(d.name)}" autocomplete="off" ${d.status === 'Saviour' ? '' : 'hidden'}>
      </div></td>
      ${Array.from({ length: markCount(ev) }, (_, k) => mark(k)).join('')}
      ${ev.kind === 'field' ? '<td class="best num" data-c="best">–</td>' : ''}
      <td class="num" data-c="place">–</td>
    </tr>`;
  }

  /* ---------- phone layout: one form at a time, no scrolling ---------- */
  const markLabel = (ev, k) => (ev.kind === 'field' ? `Attempt ${k + 1}` : 'Time');
  function cardHtml(config, ev, d, i, uid) {
    const e = J.entryFor(config, ev.id, d.form) || {};
    const off = d.status === 'None' ? 'disabled' : '';
    const label = J.classLabel(config, ev, d.form);
    const house = J.houseOf(config, d.form);
    const opt = (v, text) => `<option value="${v}" ${d.status === v ? 'selected' : ''}>${esc(text)}</option>`;
    const n = config.forms.length;
    return `<div class="form-card h-${esc(d.form.charAt(0))} ${d.status === 'None' ? 'is-none' : ''}" data-i="${i}">
      <div class="fc-head"><span class="fc-form">${esc(label)}</span><span class="fc-house">${esc(house.name)}</span><span class="fc-place"><small>Position</small><b data-c="place">–</b></span></div>
      <label class="fc-label" for="${uid}-who-${i}">Competitor</label>
      <select id="${uid}-who-${i}" class="fc-select" data-f="status">
        ${e.mainName ? opt('Main', 'Main · ' + e.mainName) : ''}
        ${e.reserveName ? opt('Reserve', 'Reserve · ' + e.reserveName) : ''}
        ${opt('Saviour', e.mainName || e.reserveName ? 'Saviour (someone else)…' : 'Student (type the name)')}
        ${opt('None', 'Did not compete')}
      </select>
      <input class="name-in fc-name" id="${uid}-name-${i}" data-f="name" list="${uid}-students" placeholder="Student's name" value="${esc(d.name)}" autocomplete="off" ${d.status === 'Saviour' ? '' : 'hidden'}>
      <div class="fc-marks n${markCount(ev)}">${Array.from({ length: markCount(ev) }, (_, k) => `<label class="fc-mark"><span>${markLabel(ev, k)}</span><div class="att-box">
          <input id="${uid}-m-${i}-${k}" data-f="m" data-k="${k}" inputmode="decimal" enterkeyhint="next" autocomplete="off" spellcheck="false" placeholder="${ev.kind === 'field' ? '0.00' : '00.00'}" value="${esc(d.raw[k])}" ${off}>
          ${ev.kind === 'field' ? `<button type="button" class="foul ${d.raw[k] === 'X' ? 'on' : ''}" data-foul="${k}" aria-label="Foul on attempt ${k + 1}" aria-pressed="${d.raw[k] === 'X'}" ${off}>X</button>` : ''}
        </div></label>`).join('')}</div>
      ${ev.kind === 'field' ? '<div class="fc-best">Best <b data-c="best">–</b></div>' : ''}
      <div class="fc-nav"><button type="button" class="btn ghost" data-goform="${i - 1}" ${i === 0 ? 'disabled' : ''}>${SD.ui.icon('left')}${i > 0 ? esc(J.classLabel(config, ev, config.forms[i - 1])) : ''}</button><span class="muted sm">${i + 1} of ${n}</span><button type="button" class="btn ghost" data-goform="${i + 1}" ${i >= n - 1 ? 'disabled' : ''}>${i < n - 1 ? esc(J.classLabel(config, ev, config.forms[i + 1])) : ''}${SD.ui.icon('right')}</button></div>
    </div>`;
  }
  function renderCards(config, ev, draft, uid, idx) {
    const i = Math.max(0, Math.min(draft.length - 1, idx || 0));
    const list = `<datalist id="${uid}-students">${candidates(config, ev).slice(0, 600).map((s) => `<option value="${esc(s.name)}">${esc((s.grade || J.yearOf(config, s.year).cls) + s.form)}</option>`).join('')}</datalist>`;
    return `${list}<div class="form-chips" role="tablist" aria-label="Forms">${draft.map((d, k) => `<button type="button" role="tab" aria-selected="${k === i}" class="fchip h-${esc(d.form.charAt(0))} ${k === i ? 'on' : ''}" data-goform="${k}"><b>${esc(J.classLabel(config, ev, d.form))}</b><i class="fchip-s"></i></button>`).join('')}</div>
      <div class="cards-one">${cardHtml(config, ev, draft[i], i, uid)}</div>`;
  }

  // Returns the table HTML. `uid` keeps element ids unique when two tables exist on a page.
  // opts.cards: phone layout (one form at a time) with opts.form = which form is showing.
  function render(config, ev, draft, uid, opts) {
    if (opts && opts.cards && !open(config)) return renderCards(config, ev, draft, uid, opts.form);
    const field = ev.kind === 'field';
    const marksHead = field ? Array.from({ length: markCount(ev) }, (_, k) => `<th>Attempt ${k + 1}</th>`).join('') + '<th class="num">Best</th>' : '<th>Time</th>';
    const list = `<datalist id="${uid}-students">${candidates(config, ev).slice(0, 600).map((s) => `<option value="${esc(s.name)}">${esc((s.grade || J.yearOf(config, s.year).cls) + s.form)}</option>`).join('')}</datalist>`;
    if (open(config)) {
      return `${list}<div class="table-wrap">
        <table class="entry-table ${field ? 'is-field' : 'is-track'} is-open">
          <thead><tr><th>${ev.sport === 'relay' ? 'Team' : 'Student'}</th><th>Form</th>${marksHead}<th class="num">Place</th><th></th></tr></thead>
          <tbody>${draft.map((d, i) => rowHtml(config, ev, d, i, uid)).join('')}</tbody>
        </table></div>
        <div class="demo-row add-rows"><button type="button" class="btn ghost sm" data-add-row="1">+ Add a row</button><button type="button" class="btn ghost sm" data-add-row="5">+ Add 5 rows</button><span class="muted sm">Rows with no mark are not saved.</span></div>`;
    }
    return `${list}<div class="table-wrap">
        <table class="entry-table ${field ? 'is-field' : 'is-track'}">
          <thead><tr><th>Form</th><th>Competitor</th>${marksHead}<th class="num">Place</th></tr></thead>
          <tbody>${draft.map((d, i) => rowHtml(config, ev, d, i, uid)).join('')}</tbody>
        </table>
      </div>`;
  }

  // Updates best, place, red boxes and the record highlight without redrawing (keeps typing focus).
  function patch(box, config, ev, draft) {
    const rk = J.rank(ev.kind, rows(config, ev, draft, true));
    const rc = J.recordCheck(ev.kind, rk, config.records[ev.id]);
    box.querySelectorAll('.fchip[data-goform]').forEach((b) => {
      const r = rk.rows[Number(b.dataset.goform)];
      if (!r) return;
      b.classList.toggle('done', r.best !== null || r.m.some((v) => v === 'X'));
      b.classList.toggle('dnc', r.status === 'None');
      b.classList.toggle('bad', r.m.some((v) => typeof v === 'number' && !isFinite(v)));
      b.classList.toggle('rec', !!(rc && rc.row.index === Number(b.dataset.goform)));
      b.querySelector('.fchip-s').textContent = r.place ? '#' + r.place : r.status === 'None' ? 'DNC' : '';
    });
    box.querySelectorAll('.entry-table tbody tr, .form-card[data-i]').forEach((tr) => {
      const i = Number(tr.dataset.i);
      const r = rk.rows[i];
      if (!r) return;
      const best = tr.querySelector('[data-c=best]');
      if (best) best.textContent = r.best !== null ? J.formatMark(ev.kind, r.best) : '–';
      tr.querySelector('[data-c=place]').innerHTML = medal(r.place);
      tr.querySelectorAll('input[data-f=m]').forEach((inp, k) => inp.classList.toggle('is-bad', typeof r.m[k] === 'number' && !isFinite(r.m[k])));
      tr.classList.toggle('is-record', !!(rc && rc.row.index === i));
    });
    return { ranked: rk, record: rc };
  }

  // Wires up a table inside `box`. ctx: { config, event, getDraft(), setDraft(draft), onChange() }
  function bind(box, ctx) {
    const uidOf = () => { const el = box.querySelector('[id*="-m-"], [id*="-name-"], [id*="-who-"]'); return el ? el.id.split(/-(m|name|who|form)-/)[0] : 'x'; };
    const redraw = (draft) => { box.innerHTML = render(ctx.config, ctx.event, draft, uidOf.cached || (uidOf.cached = uidOf())); ctx.onChange(); };
    const update = (tr, fn) => {
      const draft = ctx.getDraft().map((d) => Object.assign({}, d, { raw: d.raw.slice() }));
      const i = Number(tr.dataset.i);
      fn(draft[i], draft, i);
      ctx.setDraft(draft);
      return { draft, i };
    };
    box.addEventListener('click', (e) => {
      const add = e.target.closest('[data-add-row]');
      if (add && box.contains(add)) {
        uidOf.cached = uidOf.cached || uidOf();
        const d = ctx.getDraft().concat(Array.from({ length: Number(add.dataset.addRow) }, () => blankRow(ctx.event)));
        ctx.setDraft(d); redraw(d);
        const inp = box.querySelector(`#${uidOf.cached}-name-${d.length - Number(add.dataset.addRow)}`);
        if (inp) inp.focus();
        return;
      }
      const del = e.target.closest('[data-del-row]');
      if (del && box.contains(del)) {
        uidOf.cached = uidOf.cached || uidOf();
        const d = ctx.getDraft().filter((_, i) => i !== Number(del.dataset.delRow));
        ctx.setDraft(d.length ? d : [blankRow(ctx.event)]); redraw(ctx.getDraft());
        return;
      }
      const go = e.target.closest('[data-goform]');
      if (go && box.contains(go) && ctx.onGoForm) { ctx.onGoForm(Number(go.dataset.goform)); return; }
      const foul = e.target.closest('[data-foul]');
      if (!foul || !box.contains(foul)) return;
      const tr = foul.closest('[data-i]');
      const k = Number(foul.dataset.foul);
      const { draft, i } = update(tr, (d) => { d.raw[k] = d.raw[k] === 'X' ? '' : 'X'; });
      tr.querySelector(`input[data-k="${k}"]`).value = draft[i].raw[k];
      foul.classList.toggle('on', draft[i].raw[k] === 'X');
      foul.setAttribute('aria-pressed', draft[i].raw[k] === 'X');
      ctx.onChange();
    });
    box.addEventListener('input', (e) => {
      const t = e.target;
      const tr = t.closest('[data-i]');
      if (!tr || (t.dataset.f !== 'm' && t.dataset.f !== 'name')) return;
      update(tr, (d) => {
        if (t.dataset.f === 'm') {
          const k = Number(t.dataset.k);
          d.raw[k] = /^x$/i.test(t.value.trim()) ? 'X' : t.value;
          const fb = tr.querySelector(`[data-foul="${k}"]`);
          if (fb) fb.classList.toggle('on', d.raw[k] === 'X');
        } else {
          d.name = t.value;
          const match = candidates(ctx.config, ctx.event).find((s) => s.name.toLowerCase() === J.cleanName(t.value).toLowerCase());
          d.student = match ? match.id : null;
          if (match && open(ctx.config) && !d.form && match.form) {
            d.form = match.form;
            const sel = tr.querySelector('select[data-f="form"]');
            if (sel) sel.value = match.form;
          }
        }
      });
      ctx.onChange();
    });
    box.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.f === 'form') { update(t.closest('[data-i]'), (d) => { d.form = t.value; }); ctx.onChange(); return; }
      if (t.dataset.f !== 'status') return;
      const tr = t.closest('[data-i]');
      const { draft, i } = update(tr, (d) => {
        d.status = t.value;
        if (t.value !== 'Saviour') { d.student = null; d.name = ''; }
        if (t.value === 'None') d.raw = d.raw.map(() => '');
      });
      const uid = t.id.split('-who-')[0];
      tr.outerHTML = tr.classList.contains('form-card') ? cardHtml(ctx.config, ctx.event, draft[i], i, uid) : rowHtml(ctx.config, ctx.event, draft[i], i, uid);
      ctx.onChange();
      const next = document.getElementById(t.value === 'Saviour' ? `${uid}-name-${i}` : `${uid}-who-${i}`);
      if (next) next.focus();
    });
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.target.dataset.f !== 'm') return;
      e.preventDefault();
      const all = Array.from(box.querySelectorAll('input[data-f=m]:not([disabled])'));
      const n = all[all.indexOf(e.target) + 1];
      if (n) n.focus();
      else if (ctx.onLastEnter) ctx.onLastEnter();
    });
  }

  // Label used in check messages: the form (Sports Day) or the student's name / row number (trials).
  const labelFor = (config, ev) => (r, i) => (open(config) ? (J.cleanName(r.name) || 'Row ' + ((r._i !== undefined ? r._i : i) + 1)) : J.classLabel(config, ev, r.form));
  SD.entry = { markCount, blankDraft, draftFrom, rows, sameDraft, render, patch, bind, labelFor, open };
})(window.SD);
