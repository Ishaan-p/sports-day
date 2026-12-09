/* JC Sports Day core rules.
   One file shared by the HQ website, the browser backup station and the Google Sheets backend
   (tools/build.js copies it into backend/Code.gs). The iPad app implements the same rules in Swift
   (ios/SportsDay/Core); tests/vectors.json is checked by both test suites so they never drift apart.
   Written in plain ES2017 so it also runs inside Google Apps Script. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.JCSD = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SCHEMA = 2;
  var US = '\u001f';
  var RS = '\u001e';
  var STATUSES = ['Main', 'Reserve', 'Saviour', 'None'];
  var FLAGS = ['DNS', 'DNF', 'DQ'];
  var GENDERS = [
    { id: 'girls', label: 'Girls', csv: 'Female' },
    { id: 'boys', label: 'Boys', csv: 'Male' },
    { id: 'mixed', label: 'Mixed', csv: 'Mixed' },
  ];
  var DEFAULT_HOUSES = [
    { id: 'F', name: 'Fihri', color: '#2e8b57' },
    { id: 'G', name: 'Gibran', color: '#2f6fd1' },
    { id: 'M', name: 'Majid', color: '#c99312' },
    { id: 'S', name: 'Sina', color: '#c8413b' },
  ];
  var DEFAULT_FORMS = ['F1', 'F2', 'F3', 'G1', 'G2', 'G3', 'M1', 'M2', 'M3', 'S1', 'S2', 'S3'];
  var DEFAULT_YEARS = [
    { id: '7', label: 'Year 7', short: 'Y7', cls: '7', csv: '7' },
    { id: '8', label: 'Year 8', short: 'Y8', cls: '8', csv: '8' },
    { id: '9', label: 'Year 9', short: 'Y9', cls: '9', csv: '9' },
    { id: '10', label: 'Year 10', short: 'Y10', cls: '10', csv: '10' },
    { id: '11', label: 'Year 11', short: 'Y11', cls: '11', csv: '11' },
    { id: '12', label: 'Years 12–13', short: 'Y12–13', cls: '12/13', csv: 'Sixth Form' },
  ];
  // Points per place, as printed on the results sheets: 1st 8 · 2nd 7 · 3rd 6 · 4th 5 · 5th 4 · 6th 3 · 7th 2 · 8th 1.
  var DEFAULT_TABLE = [8, 7, 6, 5, 4, 3, 2, 1];
  var FIELD_WORDS = ['jump', 'javelin', 'shot', 'discus', 'throw', 'hammer', 'vault'];

  /* ------------------------------------------------------------------ hashing */
  // FNV-1a 32-bit over the UTF-8 bytes of a string, as 8 lowercase hex digits.
  function fnv1a(str) {
    var h = 0x811c9dc5;
    function add(b) { h ^= b; h = Math.imul(h, 0x01000193); }
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var d = str.charCodeAt(i + 1);
        if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
      }
      if (c < 0x80) add(c);
      else if (c < 0x800) { add(0xc0 | (c >> 6)); add(0x80 | (c & 63)); }
      else if (c < 0x10000) { add(0xe0 | (c >> 12)); add(0x80 | ((c >> 6) & 63)); add(0x80 | (c & 63)); }
      else { add(0xf0 | (c >> 18)); add(0x80 | ((c >> 12) & 63)); add(0x80 | ((c >> 6) & 63)); add(0x80 | (c & 63)); }
    }
    return ('0000000' + (h >>> 0).toString(16)).slice(-8);
  }

  /* ------------------------------------------------------------------ marks */
  // A mark is an integer (hundredths of a second for track, centimetres for field),
  // 'X' for a foul (field only), or null for no mark. NaN means "could not read what was typed".
  function twoDigits(h) { return h ? Number((h + '0').slice(0, 2)) : 0; }
  function parseMark(kind, raw) {
    var s = String(raw == null ? '' : raw)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x660); })
      .replace(/[\u06f0-\u06f9]/g, function (d) { return String(d.charCodeAt(0) - 0x6f0); })
      .replace(/[\u066b\u060c]/g, '.')
      .trim().replace(/,/g, '.').replace(/\s*(m|s|sec|secs)$/i, '');
    if (!s) return null;
    if (/^x$/i.test(s)) return kind === 'field' ? 'X' : NaN;
    var m;
    if (kind === 'track') {
      m = s.match(/^(\d{1,2}):(\d{1,2})(?:\.(\d{1,2}))?$/);
      if (m && Number(m[2]) < 60) return (Number(m[1]) * 60 + Number(m[2])) * 100 + twoDigits(m[3]);
      m = s.match(/^(\d{1,2})\.(\d{2})\.(\d{1,2})$/);
      if (m && Number(m[2]) < 60) return (Number(m[1]) * 60 + Number(m[2])) * 100 + twoDigits(m[3]);
      m = s.match(/^(\d{1,4})(?:\.(\d{1,2}))?$/);
      if (m) return Number(m[1]) * 100 + twoDigits(m[2]);
      return NaN;
    }
    m = s.match(/^(\d{1,3})(?:\.(\d{1,2}))?$/);
    return m ? Number(m[1]) * 100 + twoDigits(m[2]) : NaN;
  }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function decimal(v) { return Math.floor(v / 100) + '.' + pad2(v % 100); }
  function clock(v) {
    var mins = Math.floor(v / 6000);
    var rest = v - mins * 6000;
    return mins + ':' + pad2(Math.floor(rest / 100)) + '.' + pad2(rest % 100);
  }
  // For people: "15.01s", "3:07.32", "4.05 m", "✕", "–".
  function formatMark(kind, v) {
    if (v === null || v === undefined) return '–';
    if (v === 'X') return '✕';
    if (!isNum(v)) return '?';
    if (kind === 'track') return v < 6000 ? decimal(v) + 's' : clock(v);
    return decimal(v) + ' m';
  }
  // For an editable text box (parses back to the same value).
  function rawMark(kind, v) {
    if (v === null || v === undefined) return '';
    if (v === 'X') return 'X';
    if (!isNum(v)) return '';
    if (kind === 'track') return v < 6000 ? decimal(v) : clock(v);
    return decimal(v);
  }
  // For CSV cells: seconds or metres with two decimals, "X" for a foul.
  function csvMark(v) {
    if (v === null || v === undefined) return '';
    if (v === 'X') return 'X';
    return isNum(v) ? decimal(v) : '';
  }
  function encMark(v) { return v === null || v === undefined ? '' : v === 'X' ? 'X' : String(v); }

  /* ------------------------------------------------------------------ names */
  function cleanName(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  // "Maya Al Sayed" → first "Maya", surname "Al Sayed" (used when only a full name is known).
  function splitName(s) {
    var n = cleanName(s);
    var i = n.indexOf(' ');
    return i < 0 ? { first: n, last: '' } : { first: n.slice(0, i), last: n.slice(i + 1) };
  }
  // Surname and first name boxes → the one name stored in a result ("First Surname").
  function joinName(first, last) { return cleanName(cleanName(first) + ' ' + cleanName(last)); }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, ''); }

  /* ------------------------------------------------------------------ the boxes on the paper sheets */
  // Track: TIME min | sec | 1/100. Field: each attempt and BEST as metres | cm. High jump: bar heights across the
  // top, and a mark per height for each student (O clear · XO · XXO · XXX · – pass). The website and the Google
  // Sheet entry tabs both use these, so a box typed in either place means the same thing.
  function markParts(kind, v) {
    if (!isNum(v)) return kind === 'track' ? ['', '', ''] : ['', ''];
    if (kind === 'track') {
      var mins = Math.floor(v / 6000);
      var rest = v - mins * 6000;
      var secs = Math.floor(rest / 100);
      return [mins ? String(mins) : '', mins ? pad2(secs) : String(secs), pad2(rest % 100)];
    }
    return [String(Math.floor(v / 100)), pad2(v % 100)];
  }
  // The boxes → the text parseMark reads ("1:02.78", "12.45", "4.12"); '' = empty, 'X' = foul, '?' = cannot be read.
  // A single digit in the 1/100 or cm box means that many hundredths (12 · 5 → 12.05). "–" = no attempt (empty).
  function partsMark(kind, parts) {
    var t = parts.map(function (x) { return String(x == null ? '' : x).replace(/[–—−]/g, '-').trim(); });
    if (kind === 'field' && t.some(function (x) { return /^x$/i.test(x); })) return 'X';
    t = t.map(function (x) { return x === '-' ? '' : x; });
    if (t.every(function (x) { return !x; })) return '';
    if (t.some(function (x) { return x && !/^\d+$/.test(x); })) return '?';
    if (kind === 'track') {
      if (t[2].length > 2 || (t[0] && t[1].length > 2)) return '?';
      var h = t[2] ? (t[2].length === 1 ? '0' + t[2] : t[2]) : '00';
      return t[0] ? t[0] + ':' + (t[1] || '0').padStart(2, '0') + '.' + h : (t[1] || '0') + '.' + h;
    }
    if (t[1].length > 2) return '?';
    return (t[0] || '0') + '.' + (t[1] ? (t[1].length === 1 ? '0' + t[1] : t[1]) : '00');
  }
  function isHighJump(ev) { return !!ev && ev.kind === 'field' && (ev.sport === 'highjump' || norm(ev.sportName) === 'highjump'); }
  var HJ_COLUMNS = 10; // bar heights across the paper sheet
  // One high jump box → 'O', 'XO', 'XXO', 'XXX', '-', 'X-', 'XX-', '' (empty) or null (cannot be read).
  function hjMark(s) {
    var t = String(s == null ? '' : s).toUpperCase().replace(/[–—−_]/g, '-').replace(/0/g, 'O').replace(/[\s.,]/g, '');
    if (!t) return '';
    return /^(X{0,2}O|XXX|X{0,2}-)$/.test(t) ? t : null;
  }
  // heights: centimetres (or null) per column; marks: one string per column. → best height cleared (cm),
  // 'X' if the student jumped but cleared nothing, or null if nothing is written.
  function hjBest(heights, marks) {
    var best = null, any = false;
    for (var i = 0; i < marks.length; i++) {
      var m = hjMark(marks[i]);
      if (!m) continue;
      any = true;
      if (m.indexOf('O') >= 0 && isNum(heights[i]) && (best === null || heights[i] > best)) best = heights[i];
    }
    return best !== null ? best : any ? 'X' : null;
  }
  // The bar heights and marks kept with a result row: [[cm, 'XO'], ...] for every box with a mark in it.
  function hjPairs(heights, marks) {
    var out = [];
    for (var i = 0; i < marks.length; i++) { var m = hjMark(marks[i]); if (m && isNum(heights[i])) out.push([heights[i], m]); }
    return out;
  }
  function cleanHj(hj) {
    if (!Array.isArray(hj)) return null;
    var out = hj.filter(function (p) { return Array.isArray(p) && isNum(p[0]) && p[0] > 0 && hjMark(p[1]); }).map(function (p) { return [Math.round(p[0]), hjMark(p[1])]; });
    return out.length ? out : null;
  }
  // Mistakes in a high jump grid. heightText: what is typed above each column.
  function hjProblems(heightText, rowsMarks, labels) {
    var errors = [], warnings = [];
    var hs = heightText.map(function (h) { return String(h == null ? '' : h).trim() ? parseMark('field', h) : null; });
    var prev = null;
    hs.forEach(function (h, i) {
      if (h === null) return;
      if (!isNum(h) || h <= 0) { errors.push('Bar height ' + (i + 1) + ': write it in metres, like 1.30.'); return; }
      if (h < 50 || h > 300) warnings.push('Bar height ' + (i + 1) + ': ' + decimal(h) + ' m looks unusual. Check it.');
      if (prev !== null && h <= prev) errors.push('Bar heights must go up from left to right (' + decimal(h) + ' m comes after ' + decimal(prev) + ' m).');
      prev = isNum(h) ? h : prev;
    });
    rowsMarks.forEach(function (marks, r) {
      var out = false;
      marks.forEach(function (m, i) {
        if (!String(m == null ? '' : m).trim()) return;
        var k = hjMark(m);
        if (k === null) errors.push(labels[r] + ': "' + m + '" at bar ' + (i + 1) + ' — write O, XO, XXO, XXX or – (pass).');
        else if (hs[i] === null) errors.push(labels[r] + ': write the bar height above column ' + (i + 1) + ' first.');
        else if (out) warnings.push(labels[r] + ': has a mark after XXX (they were already out). Check it.');
        if (k === 'XXX') out = true;
      });
    });
    return { heights: hs, errors: errors, warnings: warnings };
  }
  // Who a typed name is, for a form: the Main or Reserve the tutor entered, or someone else (Saviour).
  // The paper sheets have no "competitor" box, so this is worked out from the name.
  function whoFor(config, event, form, name) {
    var n = cleanName(name);
    var key = n.toLowerCase();
    var e = entryFor(config, event.id, form) || {};
    if (!key) return { status: 'Main', student: null, name: '' };
    if (e.mainName && cleanName(e.mainName).toLowerCase() === key) return { status: 'Main', student: e.main || null, name: cleanName(e.mainName) };
    if (e.reserveName && cleanName(e.reserveName).toLowerCase() === key) return { status: 'Reserve', student: e.reserve || null, name: cleanName(e.reserveName) };
    var hits = candidatesFor(config, event).filter(function (s) { return cleanName(s.name).toLowerCase() === key; });
    var mine = hits.filter(function (s) { return s.form === form; });
    return { status: e.mainName || e.reserveName ? 'Saviour' : 'Main', student: (mine[0] || hits[0] || {}).id || null, name: n };
  }
  // The printed POS column on the track sheet: 1, 2, 3 ... for the places that score, then "–".
  function trackPosLabel(config, i) {
    var sc = config.scoring || {};
    var t = sc.table && sc.table.length ? sc.table : DEFAULT_TABLE;
    return sc.mode === 'entrants' || i < t.length ? String(i + 1) : '–';
  }
  // The Main / Reserve / Saviour picker next to the name boxes (website and Sheet). Main or Reserve writes that
  // student's Surname and Firstname in from the tutor's entries; Saviour leaves the boxes to type; Did not compete
  // empties the row.
  var WHO = ['Main', 'Reserve', 'Saviour', 'None'];
  var WHO_LABEL = { Main: 'Main', Reserve: 'Reserve', Saviour: 'Saviour', None: 'Did not compete' };
  function whoFromLabel(text) {
    var k = norm(text);
    if (!k) return '';
    if (/^(didnotcompete|dnc|none|absent)$/.test(k)) return 'None';
    for (var i = 0; i < 3; i++) if (norm(WHO[i]) === k || (k.length >= 3 && norm(WHO[i]).indexOf(k) === 0)) return WHO[i];
    return '';
  }
  // Surname and Firstname for a student: the Students tab's own columns when the student is known (by ID, or by
  // the full name), otherwise the name split as first word | the rest ("Noor Al Sayed" → Noor | Al Sayed).
  function nameBoxes(config, id, name) {
    var x = ix(config);
    var s = id ? x.students[id] : null;
    if (!s && name) {
      if (!x.byName) { x.byName = {}; config.students.forEach(function (t) { var k = norm(t.name); if (!x.byName[k]) x.byName[k] = t; }); }
      s = x.byName[norm(name)] || null;
    }
    if (s && (s.first || s.last) && (!name || norm(name) === norm(s.name))) return { first: s.first || '', last: s.last || '' };
    return splitName(name || (s ? s.name : ''));
  }
  // The names the picker writes in for a form: who = 'Main' or 'Reserve' (anything else: empty boxes).
  function entryNames(config, event, form, who) {
    var e = (form && entryFor(config, event.id, form)) || {};
    if (who === 'Main' && e.mainName) return nameBoxes(config, e.main, e.mainName);
    if (who === 'Reserve' && e.reserveName) return nameBoxes(config, e.reserve, e.reserveName);
    return { first: '', last: '' };
  }
  // One result row for a form from the name boxes and marks on a sheet. extra: { flag, hj, who }.
  function entryRow(config, event, form, first, last, m, extra) {
    if (extra && extra.who === 'None') return { form: form, status: 'None', student: null, name: '', m: m };
    var typed = joinName(first, last);
    var flag = extra && FLAGS.indexOf(extra.flag) >= 0 ? extra.flag : '';
    var hasMark = m.some(function (v) { return v !== null && v !== undefined; });
    if (!typed && !hasMark && !flag) return { form: form, status: 'None', student: null, name: '', m: m };
    var who = whoFor(config, event, form, typed);
    if (!typed) { var e = entryFor(config, event.id, form) || {}; if (e.mainName) who = { status: 'Main', student: e.main || null, name: cleanName(e.mainName) }; }
    var r = { form: form, status: who.status, student: who.student, name: who.name, m: m };
    if (flag) r.flag = flag;
    if (extra && extra.hj && extra.hj.length) r.hj = extra.hj;
    return r;
  }
  function posName(config, i) { var p = trackPosLabel(config, i); return p === '–' ? 'Row ' + (i + 1) : 'Pos ' + p; }
  // A track sheet, row by row in finishing order: [{ form, first, last, raw, flag, formText }] → one result row per
  // form, plus the mistakes only this layout can have (no form group, a form twice, times out of finishing order).
  function trackLines(config, event, lines) {
    var errors = [], warnings = [], seen = {}, first = {}, prev = null;
    lines.forEach(function (d, i) {
      var P = posName(config, i);
      var name = joinName(d.first, d.last);
      var raw = String(d.raw || '');
      if (d.who === 'None' && !name && !raw && !d.flag) return;
      if (d.formText && !d.form) { errors.push(P + ': "' + d.formText + '" is not a form group. Write it like ' + classLabel(config, event, config.forms[0]) + '.'); return; }
      if ((name || raw || d.flag) && !d.form) { errors.push(P + (name ? ' (' + name + ')' : '') + ': write the form group.'); return; }
      if (!d.form) return;
      var L = classLabel(config, event, d.form);
      if (seen[d.form] !== undefined) { errors.push(L + ' is written on two rows (' + seen[d.form] + ' and ' + P + '). Each form runs once.'); return; }
      seen[d.form] = P; first[d.form] = i;
      if (d.flags > 1) errors.push(P + ' (' + L + '): tick only one of DNS, DNF and DQ.');
      if (d.flag && raw) errors.push(P + ' (' + L + '): ' + d.flag + ' is ticked but a time is written. Clear one of them.');
      if (!d.flag && !raw && name) warnings.push(P + ' (' + L + '): no time, so no place or points. Write the time or tick DNS, DNF or DQ.');
      var t = parseMark('track', raw);
      if (isNum(t) && t > 0) {
        if (prev && t < prev.t) warnings.push(P + ' (' + formatMark('track', t) + ') is faster than ' + prev.P + ' (' + formatMark('track', prev.t) + '). Check the finishing order.');
        prev = { t: t, P: P };
      }
    });
    var rows = config.forms.map(function (form) {
      var i = first[form];
      if (i === undefined) return { form: form, status: 'None', student: null, name: '', m: [null] };
      var d = lines[i];
      return entryRow(config, event, form, d.first, d.last, [parseMark('track', d.raw)], { flag: d.flag, who: d.who });
    });
    return { rows: rows, errors: errors, warnings: warnings, rowOf: first };
  }
  // A high jump sheet: the bar heights typed across the top and [{ form, first, last, marks[] }] → result rows
  // (best height cleared as the mark, every height's O / X / – kept in hj) and the grid's mistakes.
  function hjLines(config, event, heightText, lines) {
    var pr = hjProblems(heightText, lines.map(function (d) { return d.marks; }), lines.map(function (d) { return classLabel(config, event, d.form); }));
    var rows = lines.map(function (d) {
      var marks = d.marks.map(function (x) { return hjMark(x) === null ? '' : x; });
      return entryRow(config, event, d.form, d.first, d.last, [hjBest(pr.heights, marks)], { hj: hjPairs(pr.heights, marks), who: d.who });
    });
    return { rows: rows, errors: pr.errors, warnings: pr.warnings };
  }
  // Result rows → the high jump grid: every bar height anyone jumped (left to right) and each row's marks.
  // A result with no grid (e.g. from an iPad) shows its best height as an O.
  function hjGrid(rows) {
    var set = {};
    var best = function (r) { return bestOf('field', { status: 'Main', m: r.m || [] }); };
    rows.forEach(function (r) {
      if (!r || r.status === 'None') return;
      if (r.hj && r.hj.length) r.hj.forEach(function (p) { set[p[0]] = true; });
      else if (best(r) !== null) set[best(r)] = true;
    });
    var heights = Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
    var marks = rows.map(function (r) {
      var out = heights.map(function () { return ''; });
      if (!r || r.status === 'None') return out;
      if (r.hj && r.hj.length) r.hj.forEach(function (p) { out[heights.indexOf(p[0])] = p[1]; });
      else if (best(r) !== null) out[heights.indexOf(best(r))] = 'O';
      return out;
    });
    return { heights: heights, marks: marks };
  }
  // Result rows (one per form) → the rows of a track sheet in finishing order: placed by place, then anyone
  // else who was written down (no time, DNS / DNF / DQ last).
  function finishOrder(kind, rows) {
    var rk = rank(kind, rows.map(function (r) { return { form: r.form, status: r.status, student: r.student, name: r.name, m: r.m && r.m.length ? r.m : [null] }; }));
    var used = rk.rows.filter(function (r) { var o = rows[r.index]; return r.form && r.status !== 'None' && (r.best !== null || o.flag || cleanName(r.name)); });
    used.sort(function (a, b) { return (a.place || 1e6) - (b.place || 1e6) || (rows[a.index].flag ? 1 : 0) - (rows[b.index].flag ? 1 : 0) || a.index - b.index; });
    return used.map(function (r) { return rows[r.index]; });
  }
  // "7G1", "g1", "7 G1" → the form "G1" for this event (or '' if it is not one of the forms).
  function formFromLabel(config, event, text) {
    var k = norm(text);
    if (!k) return '';
    for (var i = 0; i < config.forms.length; i++) {
      var f = config.forms[i];
      if (norm(classLabel(config, event, f)) === k || norm(f) === k) return f;
    }
    return '';
  }

  /* ------------------------------------------------------------------ ranking */
  function bestOf(kind, row) {
    if (row.status === 'None') return null;
    var best = null;
    for (var i = 0; i < row.m.length; i++) {
      var v = row.m[i];
      if (!isNum(v) || v <= 0) continue;
      if (best === null || (kind === 'track' ? v < best : v > best)) best = v;
    }
    return best;
  }
  // Competition ranking: ties share a place and the next place is skipped (1, 2, 2, 4).
  function rank(kind, rows) {
    var out = rows.map(function (r, i) {
      return { form: r.form, status: r.status, student: r.student || null, name: r.name || '', m: r.m.slice(), best: bestOf(kind, r), place: null, index: i };
    });
    var valid = out.filter(function (r) { return r.best !== null; });
    valid.sort(function (a, b) { return (kind === 'track' ? a.best - b.best : b.best - a.best) || a.index - b.index; });
    for (var i = 0; i < valid.length; i++) {
      valid[i].place = i > 0 && valid[i - 1].best === valid[i].best ? valid[i - 1].place : i + 1;
    }
    return { rows: out, podium: valid, entrants: valid.length };
  }
  function beatsRecord(kind, best, record) {
    if (!record || !isNum(record.value) || !isNum(best)) return false;
    return kind === 'track' ? best < record.value : best > record.value;
  }
  function recordCheck(kind, ranked, record) {
    var w = ranked.podium[0];
    return w && beatsRecord(kind, w.best, record) ? { row: w, old: record } : null;
  }
  // A new record only replaces the old one once a person confirms it (on the iPad, in the Sheet or at HQ).
  // The confirmation travels as a flag on the result file: "New record confirmed: 47.50s by Student Name [4750]".
  var RECORD_FLAG = 'New record confirmed';
  function recordFlag(kind, row) { return RECORD_FLAG + ': ' + formatMark(kind, row.best) + ' by ' + (cleanName(row.name) || row.form) + ' [' + row.best + ']'; }
  function isRecordFlag(f) { return String(f).indexOf(RECORD_FLAG + ':') === 0; }
  function confirmedRecordValues(e) {
    var out = [];
    (e ? (e.byDevice ? payloadsOf(e) : [e]) : []).forEach(function (p) {
      (p.flags || []).forEach(function (f) { var m = /^New record confirmed: .*\[(\d+)\]$/.exec(String(f)); if (m) out.push(Number(m[1])); });
    });
    return out;
  }
  function recordConfirmed(e, rc) { return !!rc && confirmedRecordValues(e).indexOf(rc.row.best) >= 0; }
  function warningFlags(flags) { return (flags || []).filter(function (f) { return !isRecordFlag(f); }); }

  /* ------------------------------------------------------------------ league (Captain's Ball) */
  // A league event is a log of matches between form-group teams instead of marks, scored like the paper
  // Captain's Ball sheets: team points Win 4 · Draw 2 · Played loss 1 · No-show 0, house total = its teams'
  // points, then Sports Day points 1st 40 · 2nd 30 · 3rd 20 · 4th 10 by house total.
  // Each match is one result row: form "M<n>", m = [team A, team B, result, no-show] with teams numbered from 1
  // in the setup's team list, result 1 = A win · 2 = draw · 3 = B win, no-show 1 = A · 2 = B · 3 = both.
  // A team that turns up when the other does not gets the win (walkover). An optional "ORDER" row holds the
  // organiser's order for houses tied on points (house numbers from 1, in the setup's house order).
  var DEFAULT_LEAGUE = {
    teams: ['12G1/13G1', '12G2/12G3/13G2', '12S1/13S1', '12S2/13S2', '12F1/13F1', '12F2/13F2', '12M1/13M1', '12M2/13M2'],
    match: [4, 2, 1, 0], final: [40, 30, 20, 10],
  };
  var RESULT_TEXT = ['', 'A win', 'Draw', 'B win'];
  function numList(raw, fallback) {
    var n = String(raw || '').split(/[,;\s]+/).map(Number).filter(function (x) { return isFinite(x) && x >= 0; });
    return n.length ? n : fallback.slice();
  }
  function isLeague(ev) { return !!ev && ev.kind === 'league'; }
  function leagueOf(config) { return (config && config.league) || DEFAULT_LEAGUE; }
  function teamHouse(config, label) { var m = /[A-Za-z]/.exec(String(label || '')); return houseOf(config, m ? m[0] : ''); }
  function leagueMatches(rows) {
    return (rows || []).filter(function (r) { return /^M\d+$/.test(r.form); }).map(function (r) {
      var n = function (i) { return isNum(r.m[i]) ? r.m[i] : 0; };
      return { n: Number(r.form.slice(1)), a: n(0), b: n(1), result: n(2), ns: n(3) };
    }).filter(function (x) { return x.a || x.b || x.result || x.ns; }).sort(function (x, y) { return x.n - y.n; });
  }
  function leagueOrder(rows) { var r = (rows || []).filter(function (x) { return x.form === 'ORDER'; })[0]; return r ? r.m.filter(isNum) : []; }
  function leagueRows(matches, order) {
    var rows = matches.map(function (x, i) { return { form: 'M' + (i + 1), status: 'Main', student: null, name: '', m: [x.a || 0, x.b || 0, x.result || 0, x.ns || 0] }; });
    if (order && order.length) rows.push({ form: 'ORDER', status: 'Main', student: null, name: '', m: order.slice() });
    return rows;
  }
  function leagueTable(config, rows) {
    var L = leagueOf(config);
    var T = L.teams.map(function (t, i) { return { n: i + 1, team: t, house: teamHouse(config, t).id, P: 0, W: 0, D: 0, L: 0, NS: 0, PTS: 0, place: null }; });
    var played = 0;
    leagueMatches(rows).forEach(function (x) {
      var A = T[x.a - 1], B = T[x.b - 1];
      if (!A || !B || A === B) return;
      var nsA = x.ns & 1, nsB = x.ns & 2;
      if (nsA || nsB) {
        if (nsA) A.NS++;
        if (nsB) B.NS++;
        if (nsA && !nsB) B.W++;
        if (nsB && !nsA) A.W++;
        played++;
        return;
      }
      if (x.result === 1) { A.W++; B.L++; } else if (x.result === 2) { A.D++; B.D++; } else if (x.result === 3) { B.W++; A.L++; } else return;
      played++;
    });
    var mp = L.match;
    T.forEach(function (t) { t.P = t.W + t.D + t.L; t.PTS = t.W * (mp[0] || 0) + t.D * (mp[1] || 0) + t.L * (mp[2] || 0) + t.NS * (mp[3] || 0); });
    var byPts = T.filter(function (t) { return t.P || t.NS; }).sort(function (a, b) { return b.PTS - a.PTS || a.n - b.n; });
    byPts.forEach(function (t, i) { t.place = i > 0 && byPts[i - 1].PTS === t.PTS ? byPts[i - 1].place : i + 1; });
    var H = config.houses.map(function (h) { return { house: h.id, name: h.name, total: 0, place: null, points: 0 }; });
    T.forEach(function (t) { H.forEach(function (h) { if (h.house === t.house) h.total += t.PTS; }); });
    var order = leagueOrder(rows).map(function (i) { return config.houses[i - 1] ? config.houses[i - 1].id : null; }).filter(Boolean);
    var pos = function (id) { var i = order.indexOf(id); return i < 0 ? 99 : i; };
    var sorted = H.slice().sort(function (a, b) { return b.total - a.total || pos(a.house) - pos(b.house); });
    var tie = false;
    sorted.forEach(function (h, i) {
      var prev = sorted[i - 1];
      var tied = prev && prev.total === h.total;
      var settled = tied && pos(prev.house) < 99 && pos(h.house) < 99;
      if (tied && !settled) { h.place = prev.place; tie = true; } else h.place = i + 1;
      h.points = played ? Number(L.final[h.place - 1]) || 0 : 0;
    });
    return { teams: T, houses: sorted, played: played, tie: tie && played > 0, matches: leagueMatches(rows) };
  }
  function validateLeague(config, rows) {
    var teams = leagueOf(config).teams;
    var errors = [];
    var warnings = [];
    var ms = leagueMatches(rows);
    if (!ms.length) errors.push('Add at least one match.');
    ms.forEach(function (x, i) {
      var L = 'Match ' + (i + 1);
      if (!x.a || !x.b) { errors.push(L + ': choose both teams.'); return; }
      if (x.a === x.b) { errors.push(L + ': a team cannot play itself.'); return; }
      var ta = teams[x.a - 1] || '?', tb = teams[x.b - 1] || '?';
      if (teamHouse(config, ta).id === teamHouse(config, tb).id) errors.push(L + ': ' + ta + ' and ' + tb + ' are the same house. Same-house fixtures are not allowed.');
      var nsA = x.ns & 1, nsB = x.ns & 2;
      if (!x.ns && !x.result) errors.push(L + ': tick A win, Draw or B win.');
      if (nsA && !nsB && (x.result === 1 || x.result === 2)) errors.push(L + ': ' + ta + ' did not turn up, so it cannot win or draw.');
      if (nsB && !nsA && (x.result === 3 || x.result === 2)) errors.push(L + ': ' + tb + ' did not turn up, so it cannot win or draw.');
    });
    if (!errors.length && leagueTable(config, rows).tie) warnings.push('Houses are tied on league points. The organiser decides their order: choose it under the table.');
    return { errors: errors, warnings: warnings };
  }
  function pointsFor(place, entrants, scoring) {
    if (!place) return 0;
    var sc = scoring || { mode: 'entrants', table: DEFAULT_TABLE };
    if (sc.mode === 'table') {
      var t = sc.table && sc.table.length ? sc.table : DEFAULT_TABLE;
      return place > t.length ? 0 : Number(t[place - 1]) || 0; // 9th and below score nothing
    }
    return Math.max(0, entrants - place + 1);
  }

  /* ------------------------------------------------------------------ validation */
  // Same messages on the iPad (Swift) and the website. Errors block saving; warnings ask "save anyway?".
  function validate(kind, rows, record, labelFor) {
    var errors = [];
    var warnings = [];
    var seen = {};
    var any = false;
    var rec = record && isNum(record.value) ? record.value : null;
    rows.forEach(function (r, ri) {
      var L = labelFor(r, ri);
      var hasMark = r.m.some(function (v) { return v !== null && v !== undefined; });
      if (r.m.some(function (v) { return typeof v === 'number' && !isFinite(v); })) {
        errors.push(kind === 'track'
          ? L + ': type the time like 15.01 or 3:07.32.'
          : L + ': type the distance in metres, like 4.05, or tap X for a foul.');
      }
      if (r.m.some(function (v) { return v === 0; })) {
        errors.push(kind === 'track' ? L + ': a time of 0 is not possible.' : L + ': 0 is not a distance. Tap X for a foul instead.');
      }
      if (r.status === 'None' && hasMark) errors.push(L + ': marked "did not compete" but has a result. Pick who competed or clear the result.');
      if (r.status === 'Saviour' && !cleanName(r.name) && hasMark) errors.push(L + ': type or pick the name of the student who stood in.');
      else if (r.status !== 'None' && r.status !== 'Saviour' && hasMark && !cleanName(r.name) && !r.student) errors.push(L + ": type the student's name.");
      if (r.status !== 'None' && hasMark) any = true;
      var key = r.student ? 'id:' + r.student : 'nm:' + cleanName(r.name).toLowerCase();
      if (r.status !== 'None' && hasMark && key !== 'nm:') {
        if (seen[key]) errors.push(cleanName(r.name) + ' is entered for both ' + seen[key] + ' and ' + L + '.');
        else seen[key] = L;
      }
      r.m.forEach(function (v) {
        if (!isNum(v) || v <= 0) return;
        if (kind === 'track') {
          if (rec !== null && v < rec * 0.85) warnings.push(L + ': ' + formatMark(kind, v) + ' is far faster than the school record (' + formatMark(kind, rec) + '). Check the time.');
          else if (rec !== null && v > rec * 2.2) warnings.push(L + ': ' + formatMark(kind, v) + ' is very slow for this race. Check the time.');
          else if (rec === null && (v < 500 || v > 120000)) warnings.push(L + ': ' + formatMark(kind, v) + ' looks unusual. Check the time.');
        } else {
          var cm = Math.round(v / 100);
          if (rec !== null && v > rec * 1.3 && cm >= rec * 0.3 && cm <= rec * 1.3) warnings.push(L + ': ' + decimal(v) + ' m looks like centimetres. Did you mean ' + decimal(cm) + ' m?');
          else if (rec !== null && v > rec * 1.25) warnings.push(L + ': ' + formatMark(kind, v) + ' is well past the school record (' + formatMark(kind, rec) + '). Check the measurement.');
          else if (rec !== null && v < rec * 0.15) warnings.push(L + ': ' + formatMark(kind, v) + ' is unusually short. Check the measurement.');
          else if (rec === null && v > 10000) warnings.push(L + ': ' + formatMark(kind, v) + ' looks unusual. Check the measurement.');
        }
      });
    });
    if (!any) errors.push('Enter at least one result before saving.');
    return { errors: errors, warnings: warnings };
  }

  /* ------------------------------------------------------------------ result files (payloads) */
  // A row with no name and no marks (e.g. a form nobody ran for) is stored as "did not compete".
  function hasAnyMark(r) { return r.m.some(function (v) { return v === 'X' || isNum(v); }); }
  function cleanRows(rows) {
    return rows.map(function (r) {
      var none = r.status === 'None' || (r.status === 'Saviour' && !cleanName(r.name) && !r.student && !hasAnyMark(r));
      var out = {
        form: String(r.form),
        status: none ? 'None' : STATUSES.indexOf(r.status) >= 0 ? r.status : 'None',
        student: none ? null : r.student ? String(r.student) : null,
        name: none ? '' : cleanName(r.name),
        m: r.m.map(function (v) { return none ? null : v === 'X' ? 'X' : isNum(v) ? Math.round(v) : null; }),
      };
      // DNS / DNF / DQ ticked on a track sheet: a note on the row (no time, no place). Not part of the checksum.
      if (!none && FLAGS.indexOf(r.flag) >= 0) out.flag = r.flag;
      // High jump: the bar heights and O / X / – marks from the sheet, kept with the row. Not part of the checksum.
      var hj = none ? null : cleanHj(r.hj);
      if (hj) out.hj = hj;
      return out;
    });
  }
  // What the checksum covers: every fact about the result. Names of listed students are display-only.
  function canonical(p) {
    var head = ['JCSD2', p.eventId, String(p.version), p.device, p.teacher || '', String(p.savedAt)].join(US);
    var body = p.rows.map(function (r) {
      return [r.form, r.status, r.student ? 'id:' + r.student : 'nm:' + (r.name || '')].concat(r.m.map(encMark)).join(US);
    }).join(RS);
    return head + RS + body;
  }
  function hashPayload(p) { return fnv1a(canonical(p)); }
  function makePayload(meta, rows) {
    var p = {
      kind: 'jcsd-result',
      schema: SCHEMA,
      id: meta.eventId + '@' + meta.device + '#v' + meta.version,
      eventId: meta.eventId,
      version: meta.version,
      device: meta.device,
      deviceUid: meta.deviceUid || '',
      teacher: meta.teacher || '',
      station: meta.station || '',
      savedAt: Math.round(meta.savedAt),
      configVersion: meta.configVersion || '',
      appVersion: meta.appVersion || '',
      flags: (meta.flags || []).slice(),
      rows: cleanRows(rows),
      hash: '',
    };
    p.hash = hashPayload(p);
    return p;
  }
  function verifyPayload(p) {
    if (!p || typeof p !== 'object') return { ok: false, reason: 'Not a result file.' };
    if (p.kind !== 'jcsd-result') return { ok: false, reason: 'Not a Sports Day result file.' };
    if (typeof p.eventId !== 'string' || !p.eventId) return { ok: false, reason: 'Missing event.' };
    if (!(p.version >= 1) || Math.floor(p.version) !== p.version) return { ok: false, reason: 'Bad version number.' };
    if (typeof p.device !== 'string' || !p.device) return { ok: false, reason: 'Missing device name.' };
    if (!isNum(p.savedAt)) return { ok: false, reason: 'Missing save time.' };
    if (!Array.isArray(p.rows) || !p.rows.length) return { ok: false, reason: 'No result rows.' };
    for (var i = 0; i < p.rows.length; i++) {
      var r = p.rows[i];
      if (!r || STATUSES.indexOf(r.status) < 0 || !Array.isArray(r.m)) return { ok: false, reason: 'Row ' + (i + 1) + ' is damaged.' };
      for (var j = 0; j < r.m.length; j++) {
        var v = r.m[j];
        if (!(v === null || v === 'X' || (isNum(v) && Math.floor(v) === v && v >= 0))) return { ok: false, reason: 'Row ' + (i + 1) + ' has a damaged mark.' };
      }
    }
    if (hashPayload(p) !== p.hash) return { ok: false, reason: 'Checksum does not match. The file was changed or damaged.' };
    return { ok: true, reason: '' };
  }

  /* ------------------------------------------------------------------ merging (the database rule) */
  // Idempotent and order-independent: the newest version of each event wins, exact copies are ignored,
  // and two devices saving the same version number is flagged for review. Nothing is ever thrown away:
  // every accepted version stays in the event's history.
  function histOf(p, source, at) {
    return { id: p.id, version: p.version, device: p.device, teacher: p.teacher, savedAt: p.savedAt, source: source, receivedAt: at, hash: p.hash, flags: p.flags || [], rows: p.rows };
  }
  function entryOf(p, source, at, history, conflict) {
    var e = {};
    for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) e[k] = p[k];
    e.source = source;
    e.receivedAt = at;
    e.conflict = !!conflict;
    e.history = history;
    return e;
  }
  function stripEntry(e) {
    return makePayloadFrom(e);
  }
  function makePayloadFrom(e) {
    return { kind: 'jcsd-result', schema: e.schema || SCHEMA, id: e.id, eventId: e.eventId, version: e.version, device: e.device, deviceUid: e.deviceUid || '', teacher: e.teacher || '', station: e.station || '', savedAt: e.savedAt, configVersion: e.configVersion || '', appVersion: e.appVersion || '', flags: e.flags || [], rows: e.rows, hash: e.hash };
  }
  // Several devices may record the same event (any station can open any event). Each device's newest
  // file is kept, and the event's results are combined row by row: a form (or, in trials, a student)
  // recorded on only one device is simply taken; the same form recorded differently on two devices is a
  // clash, shown for review with every version (the latest save is used meanwhile, an HQ correction settles it).
  function devKey(p) { return (p.deviceUid || '') + '|' + p.device; }
  function newerThan(a, b) { return a.version > b.version || (a.version === b.version && a.savedAt > b.savedAt); }
  function rowKey(r, mode) {
    if (mode !== 'students') return 'f:' + r.form;
    return r.student ? 'id:' + r.student : 'nm:' + norm(r.name) + '|' + r.form;
  }
  function rowSig(r) { return [r.status, r.student ? 'id:' + r.student : 'nm:' + norm(r.name)].concat(r.m.map(encMark)).join(US); }
  function payloadsOf(e) {
    if (!e) return [];
    var by = e.byDevice;
    if (by && Object.keys(by).length) return Object.keys(by).map(function (k) { return by[k]; });
    return [makePayloadFrom(e)];
  }
  function combine(payloads, mode) {
    var order = [], cands = {};
    var list = payloads.slice().sort(function (a, b) { return b.savedAt - a.savedAt; }); // newest first
    list.forEach(function (p) {
      p.rows.forEach(function (r) {
        var k = rowKey(r, mode);
        if (!cands[k]) { cands[k] = []; order.push(k); }
        cands[k].push({ p: p, r: r });
      });
    });
    var rows = [], clashes = [];
    order.forEach(function (k) {
      var all = cands[k];
      var marked = all.filter(function (c) { return hasAnyMark(c.r); });
      if (marked.length <= 1) { rows.push((marked[0] || all[0]).r); return; }
      var sigs = {};
      marked.forEach(function (c) { sigs[rowSig(c.r)] = true; });
      rows.push(marked[0].r); // newest save is used until someone settles it
      if (Object.keys(sigs).length > 1 && !/^HQ/.test(marked[0].p.device)) {
        clashes.push({ key: k, form: marked[0].r.form, options: marked.map(function (c) { return { device: c.p.device, teacher: c.p.teacher || '', savedAt: c.p.savedAt, version: c.p.version, row: c.r }; }) });
      }
    });
    if (mode !== 'students') {
      var pos = {};
      list[0].rows.forEach(function (r, i) { pos[rowKey(r, mode)] = i; });
      rows = rows.map(function (r, i) { return { r: r, i: i }; }).sort(function (a, b) {
        var pa = pos[rowKey(a.r, mode)], pb = pos[rowKey(b.r, mode)];
        return (pa === undefined ? 1e6 + a.i : pa) - (pb === undefined ? 1e6 + b.i : pb);
      }).map(function (x) { return x.r; });
    }
    return { rows: rows, clashes: clashes };
  }
  // The rows to score and show. Several devices: the combined rows. One device: its own file.
  function rowsOf(e) { return e.merged || e.rows; }
  function mergeInto(db, p, source, receivedAt, mode) {
    var v = verifyPayload(p);
    var log = { at: receivedAt, source: source, id: p && p.id || '', eventId: p && p.eventId || '', version: p && p.version || 0, device: p && p.device || '', teacher: p && p.teacher || '', outcome: '', reason: '' };
    var outcome;
    if (!v.ok) {
      outcome = 'rejected';
      log.reason = v.reason;
    } else {
      var cur = db.results[p.eventId];
      if (!cur) {
        var first = entryOf(p, source, receivedAt, [histOf(p, source, receivedAt)], false);
        first.byDevice = {};
        first.byDevice[devKey(p)] = makePayloadFrom(p);
        db.results[p.eventId] = first;
        outcome = 'new';
      } else {
        var by = {};
        payloadsOf(cur).forEach(function (q) { var k = devKey(q), o = by[k]; if (!o || newerThan(q, o)) by[k] = q; });
        var seen = function (h) { return h.hash === p.hash && h.version === p.version; };
        var k = devKey(p);
        if (Object.keys(by).some(function (x) { return seen(by[x]); })) {
          outcome = 'duplicate';
        } else if (cur.history.some(seen) || (by[k] && !newerThan(p, by[k]))) {
          if (!cur.history.some(seen)) cur.history.push(histOf(p, source, receivedAt));
          cur.history.sort(function (a, b) { return a.version - b.version || a.savedAt - b.savedAt; });
          outcome = 'older';
        } else {
          var had = !!by[k];
          by[k] = makePayloadFrom(p);
          var keys = Object.keys(by);
          var top = by[keys[0]];
          keys.forEach(function (x) { if (newerThan(by[x], top)) top = by[x]; });
          var history = cur.history.concat([histOf(p, source, receivedAt)]);
          var topSource = top === by[k] ? source : cur.source;
          var topAt = top === by[k] ? receivedAt : cur.receivedAt;
          var e = entryOf(top, topSource, topAt, history, false);
          e.byDevice = by;
          if (keys.length > 1) {
            var c = combine(keys.map(function (x) { return by[x]; }), mode);
            e.merged = c.rows;
            e.clashes = c.clashes;
            e.conflict = c.clashes.length > 0;
            e.devices = keys.map(function (x) { return { device: by[x].device, teacher: by[x].teacher || '', version: by[x].version, savedAt: by[x].savedAt }; });
            e.receivedAt = receivedAt;
            var mine = c.clashes.some(function (cl) { return cl.options.some(function (o) { return o.device === p.device; }); });
            outcome = mine ? 'conflict' : (had || /^HQ/.test(p.device)) ? 'updated' : 'combined';
          } else outcome = 'updated';
          db.results[p.eventId] = e;
        }
      }
    }
    log.outcome = outcome;
    db.log.unshift(log);
    return outcome;
  }
  var OUTCOME_TEXT = {
    new: 'Added',
    updated: 'Replaced older version',
    combined: 'Combined with another device\'s results',
    duplicate: 'Already had it, ignored',
    older: 'Older version, kept in history',
    conflict: 'Two devices disagree. Review',
    rejected: 'Rejected: damaged or changed',
    'checked-in': 'Checked in',
    'checked-out': 'Checked out',
    'signed-in': 'Signed in',
    'login-failed': 'Wrong user ID or password',
    'login-locked': 'Locked after too many tries',
    'record-confirmed': 'New record confirmed',
  };

  /* ------------------------------------------------------------------ config helpers */
  var cache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  function ix(config) {
    var c = cache && cache.get(config);
    if (c) return c;
    c = { events: {}, students: {}, stations: {}, years: {}, houses: {}, stationByTeacher: {} };
    config.events.forEach(function (e) { c.events[e.id] = e; });
    config.students.forEach(function (s) { c.students[s.id] = s; });
    config.stations.forEach(function (s) { c.stations[s.id] = s; });
    config.years.forEach(function (y) { c.years[y.id] = y; });
    config.houses.forEach(function (h) { c.houses[h.id] = h; });
    if (cache) cache.set(config, c);
    return c;
  }
  function eventOf(config, id) { return ix(config).events[id] || null; }
  function yearOf(config, id) { return ix(config).years[id] || { id: id, label: 'Year ' + id, short: 'Y' + id, cls: id, csv: id }; }
  function houseOf(config, form) {
    var h = ix(config).houses[String(form || '').charAt(0).toUpperCase()];
    return h || { id: '?', name: 'Unknown', color: '#888888' };
  }
  function classLabel(config, event, form) { return yearOf(config, event.year).cls + form; }
  function studentName(config, id) { var s = ix(config).students[id]; return s ? s.name : ''; }
  function entryFor(config, eventId, form) { var e = config.entries[eventId]; return (e && e[form]) || null; }
  // Station ID "All" (stored as '*') puts an event on every station's list.
  // Several stations can share an event: stored as "station-1,station-14".
  var ANY_STATION = '*';
  function stationIdsOf(event) { return String(event.station || '').split(',').filter(Boolean); }
  function stationEvents(config, stationId) { return config.events.filter(function (e) { return e.station === ANY_STATION || stationIdsOf(e).indexOf(stationId) >= 0; }); }
  function parseStations(raw, stations, stationIds) {
    var s = String(raw == null ? '' : raw).trim();
    if (/^(\*|all|any|all stations|any station|)$/i.test(s)) return { value: ANY_STATION };
    if (stationIds[s]) return { value: s };
    var whole = stations.filter(function (x) { return norm(x.name) === norm(s); })[0];
    if (whole) return { value: whole.id };
    var ids = [], bad = '', any = false;
    var one = function (p) {
      if (/^(\*|all|any)$/i.test(p)) { any = true; return true; }
      var id = stationIds[p] ? p : (stations.filter(function (x) { return norm(x.name) === norm(p); })[0] || {}).id;
      if (id && ids.indexOf(id) < 0) ids.push(id);
      return !!id;
    };
    // Commas separate stations; within a piece, a station name may have spaces ("Long Jump"), IDs may not.
    s.split(/[,;|+]+/).map(function (p) { return p.trim(); }).filter(Boolean).forEach(function (piece) {
      if (one(piece)) return;
      piece.split(/\s+/).forEach(function (p) { if (!one(p)) bad = bad || p; });
    });
    if (bad) return { bad: bad };
    return { value: any ? ANY_STATION : ids.join(',') };
  }
  // Students who belong to this event: its group if the setup has groups, otherwise same year and gender.
  function candidatesFor(config, event) {
    var inGroup = event.group ? config.students.filter(function (s) { return s.group && norm(s.group) === norm(event.group); }) : [];
    if (inGroup.length) return inGroup;
    return config.students.filter(function (s) { return (!s.year || s.year === event.year) && (!s.gender || s.gender === event.gender); });
  }
  function rosterFor(config, event) {
    if (!event.group) return [];
    return config.students.filter(function (s) { return s.group && norm(s.group) === norm(event.group); })
      .sort(function (a, b) { return a.name.localeCompare(b.name); });
  }
  var openRows = function (config) { return config.rowMode === 'students'; };

  /* ------------------------------------------------------------------ CSV */
  var CSV_HEAD = ['Name', 'Year', 'Form', 'Gender', 'Sport', 'Status', 'D1', 'D2', 'D3', 'Best D', 'Time (s)', 'Placement', 'Medal Type', 'Points', 'House', 'Event ID', 'Version', 'Device', 'Teacher', 'Saved At', 'Saved At (ms)', 'Student ID', 'Hash'];
  function localStamp(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    // A cell starting with = + @ would run as a formula when the file is opened in Excel or Sheets.
    if (/^[=+@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(rows) { return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n'; }
  function parseCsv(text) {
    text = String(text).replace(/^﻿/, '');
    var rows = [];
    var row = [];
    var f = '';
    var q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(f); rows.push(row); row = []; f = '';
      } else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); });
  }
  function fallbackEvent(eventId) {
    return { id: eventId, sport: '', sportName: eventId, kind: /m$/.test(eventId) ? 'track' : 'field', attempts: 3, year: '', gender: '', station: '', title: eventId, file: eventId };
  }
  // One CSV row per form, in last year's column order plus the fields HQ needs to merge safely.
  function payloadCsvRows(config, p, scoring) {
    var ev = eventOf(config, p.eventId) || fallbackEvent(p.eventId);
    if (isLeague(ev)) {
      var lt = leagueTable(config, rowsOf(p));
      var ly = yearOf(config, ev.year);
      var lg = GENDERS.filter(function (x) { return x.id === ev.gender; })[0];
      return lt.teams.map(function (t) {
        return [t.team, ly.csv, t.team, lg ? lg.csv : '', ev.sportName, 'P' + t.P + ' W' + t.W + ' D' + t.D + ' L' + t.L + ' NS' + t.NS + ' · ' + t.PTS + ' league pts',
          '', '', '', '', '', t.place || '', '', '', houseOf(config, t.house).name,
          p.eventId, p.version, p.device, p.teacher, localStamp(p.savedAt), p.savedAt, '', p.hash];
      });
    }
    var rk = rank(ev.kind, rowsOf(p));
    var field = ev.kind === 'field';
    var y = yearOf(config, ev.year);
    var g = GENDERS.filter(function (x) { return x.id === ev.gender; })[0];
    return rk.rows.map(function (r) {
      return [
        r.name, y.csv, r.form, g ? g.csv : '', ev.sportName, r.status,
        field ? csvMark(r.m[0]) : '', field ? csvMark(r.m[1]) : '', field ? csvMark(r.m[2]) : '',
        field && r.best !== null ? csvMark(r.best) : '', !field && r.best !== null ? csvMark(r.best) : '',
        r.place || '', ['', 'Gold', 'Silver', 'Bronze'][r.place] || '',
        scoring ? pointsFor(r.place, rk.entrants, scoring) : '', houseOf(config, r.form).name,
        p.eventId, p.version, p.device, p.teacher, localStamp(p.savedAt), p.savedAt, r.student || '', p.hash,
      ];
    });
  }
  function payloadCsv(config, p) { return toCsv([CSV_HEAD].concat(payloadCsvRows(config, p, null))); }

  // Read CSV files back into result files. Untouched files from an iPad verify exactly;
  // files edited in Excel or typed up from a photo come back with verified = false.
  function payloadsFromCsv(config, text, now) {
    var rows = parseCsv(text);
    if (rows.length < 2) throw new Error('That file has no result rows.');
    var col = {};
    rows[0].forEach(function (h, i) { col[norm(h)] = i; });
    function get(r, name) { var i = col[norm(name)]; return i === undefined ? '' : String(r[i] == null ? '' : r[i]).trim(); }
    if (col[norm('Event ID')] === undefined) throw new Error('That CSV has no "Event ID" column. Use the template from the website.');
    if (col[norm('Form')] === undefined) throw new Error('That CSV has no "Form" column. Use the template from the website.');
    var groups = {};
    var order = [];
    rows.slice(1).forEach(function (r) {
      var k = [get(r, 'Event ID'), get(r, 'Version') || '1', get(r, 'Device') || 'HQ-manual'].join('|');
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(r);
    });
    return order.map(function (k) {
      var g = groups[k];
      var first = g[0];
      var eventId = get(first, 'Event ID');
      var ev = eventOf(config, eventId);
      var problems = [];
      if (!ev) problems.push('Event "' + eventId + '" is not in the current setup.');
      var kind = ev ? ev.kind : fallbackEvent(eventId).kind;
      var ms = Number(get(first, 'Saved At (ms)'));
      if (!isNum(ms) || ms <= 0) { ms = Date.parse(get(first, 'Saved At').replace(' ', 'T')); }
      if (!isNum(ms)) ms = now;
      var prs = g.map(function (r) {
        var status = get(r, 'Status');
        var st = STATUSES.filter(function (s) { return norm(s) === norm(status); })[0] || (norm(status) === 'didnotcompete' || norm(status) === 'dnc' ? 'None' : get(r, 'Name') ? 'Main' : 'None');
        var marks = kind === 'track' ? [get(r, 'Time (s)') || get(r, 'Time')] : [get(r, 'D1'), get(r, 'D2'), get(r, 'D3')];
        var m = marks.map(function (x) { return parseMark(kind, x); });
        if (m.some(function (x) { return typeof x === 'number' && !isFinite(x); })) problems.push(get(r, 'Form') + ': could not read a mark.');
        return { form: get(r, 'Form').toUpperCase(), status: st, student: get(r, 'Student ID') || null, name: get(r, 'Name'), m: m.map(function (x) { return typeof x === 'number' && !isFinite(x) ? null : x; }) };
      });
      var meta = { eventId: eventId, version: Number(get(first, 'Version')) || 1, device: get(first, 'Device') || 'HQ-manual', teacher: get(first, 'Teacher'), station: ev ? ev.station : '', savedAt: ms, configVersion: config.version, flags: [] };
      var p = makePayload(meta, prs);
      var verified = !!get(first, 'Hash') && get(first, 'Hash') === p.hash;
      if (!verified) {
        p = makePayload({ eventId: meta.eventId, version: meta.version, device: meta.device, teacher: meta.teacher, station: meta.station, savedAt: meta.savedAt, configVersion: meta.configVersion, flags: ['Imported from an edited or hand-typed CSV. Check it against the photo or paper.'] }, prs);
      }
      return { payload: p, verified: verified, problems: problems };
    });
  }

  /* ------------------------------------------------------------------ QR relay */
  // Compact JSON so a full event fits a QR code a phone can photograph from the iPad screen.
  function toQR(p) {
    return JSON.stringify({
      k: 'JCSD2', e: p.eventId, n: p.version, d: p.device, u: p.deviceUid || '', t: p.teacher || '', st: p.station || '',
      s: p.savedAt, c: p.configVersion || '', f: p.flags || [],
      r: p.rows.map(function (r) { return [r.form, STATUSES.indexOf(r.status), r.student || '', r.student ? '' : r.name].concat(r.m); }),
      h: p.hash,
    });
  }
  function fromQR(str, config) {
    var o;
    try { o = JSON.parse(str); } catch (e) { throw new Error("This QR code isn't from the Sports Day app."); }
    if (!o || o.k !== 'JCSD2' || !Array.isArray(o.r)) throw new Error("This QR code isn't from the Sports Day app.");
    var rows = o.r.map(function (a) {
      var id = a[2] || null;
      return { form: a[0], status: STATUSES[a[1]] || 'None', student: id, name: id ? (studentName(config, id) || id) : a[3], m: a.slice(4) };
    });
    var p = {
      kind: 'jcsd-result', schema: SCHEMA, id: o.e + '@' + o.d + '#v' + o.n, eventId: o.e, version: o.n, device: o.d, deviceUid: o.u || '',
      teacher: o.t || '', station: o.st || '', savedAt: o.s, configVersion: o.c || '', appVersion: '', flags: o.f || [], rows: rows, hash: o.h,
    };
    var v = verifyPayload(p);
    if (!v.ok) throw new Error('The QR code was read but its checksum does not match. Retake the photo. (' + v.reason + ')');
    return p;
  }

  /* ------------------------------------------------------------------ setup (config) */
  function table(rows) {
    rows = rows || [];
    var head = (rows[0] || []).map(norm);
    return {
      rows: rows.slice(1).filter(function (r) { return r.some(function (x) { return String(x == null ? '' : x).trim() !== ''; }); }),
      has: function (name) { return head.indexOf(norm(name)) >= 0; },
      get: function (r, names) {
        for (var i = 0; i < names.length; i++) {
          var k = head.indexOf(norm(names[i]));
          if (k >= 0) return String(r[k] == null ? '' : r[k]).trim();
        }
        return '';
      },
    };
  }
  function normYear(v) {
    var s = String(v == null ? '' : v).trim().toLowerCase().replace(/^y(ear)?s?\s*/, '');
    if (['12', '13', '12-13', '12/13', '12–13', '1213', '25', 'sixthform', '6thform', 'sixth form', '6th form'].indexOf(s) >= 0) return '12';
    return ['7', '8', '9', '10', '11'].indexOf(s) >= 0 ? s : null;
  }
  function normGender(v) {
    var s = norm(v);
    if (['f', 'female', 'girl', 'girls', 'g', 'w', 'women'].indexOf(s) >= 0) return 'girls';
    if (['m', 'male', 'boy', 'boys', 'b', 'men'].indexOf(s) >= 0) return 'boys';
    if (['mixed', 'mix', 'x', 'open', 'all', 'coed'].indexOf(s) >= 0) return 'mixed';
    return null;
  }
  function normTime(v) {
    var s = String(v == null ? '' : v).trim();
    var m = s.match(/(\d{1,2})[:.](\d{2})/);
    if (!m) return '';
    var h = Number(m[1]);
    if (/pm/i.test(s) && h < 12) h += 12;
    if (/am/i.test(s) && h === 12) h = 0;
    return pad2(h) + ':' + m[2];
  }
  function toMins(hhmm) { var p = String(hhmm || '00:00').split(':'); return Number(p[0]) * 60 + Number(p[1]); }
  function guessKind(sport) {
    var s = String(sport).toLowerCase();
    return FIELD_WORDS.some(function (w) { return s.indexOf(w) >= 0; }) ? 'field' : 'track';
  }
  function eventIdFor(year, gender, sportName) { return 'y' + year + '-' + gender + '-' + slug(sportName); }

  // Turns the six setup tables (Google Sheet tabs or CSV files) into the config every device loads.
  function buildConfig(t) {
    var errors = [];
    var warnings = [];
    var settings = {};
    (t.settings || []).forEach(function (r, i) {
      if (!r || r[0] === undefined || r[0] === null || String(r[0]).trim() === '') return;
      if (i === 0 && norm(r[0]) === 'key') return;
      settings[norm(r[0])] = String(r[1] == null ? '' : r[1]).trim();
    });
    var forms = settings.forms ? settings.forms.split(/[,;\s]+/).filter(Boolean).map(function (f) { return f.toUpperCase(); }) : DEFAULT_FORMS.slice();
    var tableNums = (settings.pointstable || DEFAULT_TABLE.join(',')).split(/[,;\s]+/).map(Number).filter(function (n) { return isFinite(n) && n >= 0; });
    var scoring = { mode: /entrant/i.test(settings.scoringmethod || '') ? 'entrants' : 'table', table: tableNums.length ? tableNums : DEFAULT_TABLE.slice() };
    // "students" = trials: an open list of students per event. "forms" = Sports Day: one row per form.
    var rowMode = /student|open|trial/i.test(settings.rows || '') ? 'students' : 'forms';

    var stations = [];
    var stationIds = {};
    var st = table(t.stations);
    st.rows.forEach(function (r, i) {
      var name = st.get(r, ['Station name', 'Station', 'Name']);
      var id = st.get(r, ['Station ID', 'ID']) || slug(name);
      var teacher = cleanName(st.get(r, ['Teacher', 'Teacher name']));
      if (!name) { errors.push('Stations row ' + (i + 2) + ': station name is missing.'); return; }
      if (stationIds[id]) { errors.push('Stations: the ID "' + id + '" is used twice.'); return; }
      if (!teacher) warnings.push('Stations: "' + name + '" has no teacher, so nobody can check in to it.');
      stationIds[id] = true;
      stations.push({ id: id, name: name, where: st.get(r, ['Location', 'Where']), teacher: teacher || name });
    });
    if (!stations.length) errors.push('Stations: add at least one station.');

    var events = [];
    var eventIds = {};
    var et = table(t.events);
    et.rows.forEach(function (r, i) {
      var line = 'Events row ' + (i + 2);
      var sportName = cleanName(et.get(r, ['Sport', 'Event']));
      var year = normYear(et.get(r, ['Year']));
      var gender = normGender(et.get(r, ['Gender']));
      var station = et.get(r, ['Station ID', 'Station']);
      if (!sportName) { errors.push(line + ': sport is missing.'); return; }
      if (!year) { errors.push(line + ': year "' + et.get(r, ['Year']) + '" is not 7–11 or 12–13.'); return; }
      if (!gender) { errors.push(line + ': gender "' + et.get(r, ['Gender']) + '" should be Girls or Boys.'); return; }
      // One station ID, several separated by spaces or commas ("station-1 station-14"), a station name, or All.
      var stRes = parseStations(station, stations, stationIds);
      if (stRes.bad) { errors.push(line + ': station "' + stRes.bad + '" is not on the Stations tab.'); return; }
      station = stRes.value;
      var typed = norm(et.get(r, ['Type', 'Kind']));
      var kind = typed === 'field' || typed === 'track' || typed === 'league' ? typed : /captain|league/i.test(sportName) ? 'league' : guessKind(sportName);
      var id = et.get(r, ['Event ID', 'ID']) || eventIdFor(year, gender, sportName);
      if (eventIds[id]) { errors.push(line + ': event "' + id + '" is listed twice.'); return; }
      eventIds[id] = true;
      var y = DEFAULT_YEARS.filter(function (x) { return x.id === year; })[0];
      var g = GENDERS.filter(function (x) { return x.id === gender; })[0];
      var attempts = kind === 'field' ? Math.max(1, Math.min(6, Number(et.get(r, ['Attempts'])) || 3)) : 1;
      var group = cleanName(et.get(r, ['Group']));
      var ev = {
        id: id, sport: slug(sportName), sportName: sportName, kind: kind, attempts: attempts, year: year, gender: gender, station: station,
        time: normTime(et.get(r, ['Time', 'Start'])), duration: 0, order: 0,
        title: group ? y.short + ' ' + group + ' · ' + sportName : y.short + ' ' + g.label + ' ' + sportName,
        file: y.short.replace('–', '-') + '_' + (group || g.label).replace(/[^A-Za-z0-9]+/g, '') + '_' + sportName.replace(/[^A-Za-z0-9]+/g, ''),
      };
      if (group) ev.group = group;
      events.push(ev);
    });
    events.forEach(function (e, i) { e.order = i; });
    events.sort(function (a, b) { return toMins(a.time) - toMins(b.time) || a.order - b.order; });
    events.forEach(function (e, i) {
      e.order = i + 1;
      var next = events.filter(function (x) { return x.station === e.station && toMins(x.time) > toMins(e.time); })[0];
      e.duration = next ? Math.max(3, Math.min(60, toMins(next.time) - toMins(e.time))) : 10;
    });
    if (!events.length) errors.push('Events: add at least one event.');

    var students = [];
    var studentIds = {};
    var byName = {};
    var su = table(t.students);
    su.rows.forEach(function (r, i) {
      // Surname and first name are kept apart (the results sheets have a box for each); Name is "First Surname".
      var last = cleanName(su.get(r, ['Surname', 'Last name', 'Family name']));
      var first = cleanName(su.get(r, ['First name', 'Firstname', 'Given name']));
      var name = cleanName(su.get(r, ['Name', 'Student name', 'Student'])) || cleanName(first + ' ' + last);
      if (!name) return;
      if (!first && !last) { var sp = splitName(name); first = sp.first; last = sp.last; }
      var id = su.get(r, ['Student ID', 'ID']) || 'R' + (i + 2);
      if (studentIds[id]) { errors.push('Students: the ID "' + id + '" is used twice.'); return; }
      var s = { id: id, name: name, first: first, last: last, year: normYear(su.get(r, ['Year'])) || '', form: su.get(r, ['Form']).toUpperCase().replace(/^\d+(\/\d+)?/, ''), gender: normGender(su.get(r, ['Gender'])) || '' };
      var sg = cleanName(su.get(r, ['Group']));
      if (sg) s.group = sg;
      // Years 12 and 13 compete together, but keep each student's real year for display (12F1, 13M3).
      if (s.year === '12') {
        var gm = String(su.get(r, ['Year'])).trim().toLowerCase().replace(/^y(ear)?s?\s*/, '').match(/^(12|13)$/) || su.get(r, ['Form']).match(/^(12|13)(?=[A-Za-z])/);
        if (gm) s.grade = gm[1];
      }
      studentIds[id] = true;
      students.push(s);
      var k = norm(name);
      (byName[k] = byName[k] || []).push(s);
    });

    var entries = {};
    var en = table(t.entries);
    var unresolved = 0;
    function resolve(val, ev, form) {
      var v = cleanName(val);
      if (!v) return null;
      if (studentIds[v]) return { id: v, name: students.filter(function (s) { return s.id === v; })[0].name };
      var list = (byName[norm(v)] || []).filter(function (s) { return !ev || !s.year || s.year === ev.year; });
      var inForm = list.filter(function (s) { return s.form === form; });
      if (inForm.length) list = inForm;
      if (list.length) return { id: list[0].id, name: list[0].name };
      unresolved++;
      return { id: null, name: v };
    }
    en.rows.forEach(function (r, i) {
      var eid = en.get(r, ['Event ID', 'Event']);
      if (!eid && en.has('Sport')) {
        var y = normYear(en.get(r, ['Year'])), g = normGender(en.get(r, ['Gender']));
        if (y && g) eid = eventIdFor(y, g, en.get(r, ['Sport']));
      }
      var form = en.get(r, ['Form']).toUpperCase().replace(/^\d+(\/\d+)?/, '');
      if (!eventIds[eid]) { warnings.push('Entries row ' + (i + 2) + ': event "' + eid + '" is not on the Events tab, so it was skipped.'); return; }
      if (forms.indexOf(form) < 0) { warnings.push('Entries row ' + (i + 2) + ': form "' + form + '" is not one of ' + forms.join(', ') + '.'); return; }
      var ev = events.filter(function (e) { return e.id === eid; })[0];
      var main = resolve(en.get(r, ['Main', 'Main student']), ev, form);
      var reserve = resolve(en.get(r, ['Reserve', 'Reserve student']), ev, form);
      entries[eid] = entries[eid] || {};
      entries[eid][form] = { main: main ? main.id : null, mainName: main ? main.name : '', reserve: reserve ? reserve.id : null, reserveName: reserve ? reserve.name : '' };
    });
    if (unresolved) warnings.push('Entries: ' + unresolved + ' names did not match the Students tab. They will still show on the iPads as typed.');
    var noEntries = events.filter(function (e) { return e.kind !== 'league' && !entries[e.id]; }).length;
    if (noEntries) warnings.push(noEntries + ' events have no entries yet. Teachers can still type names on the day.');

    var records = {};
    var rt = table(t.records);
    rt.rows.forEach(function (r, i) {
      var eid = rt.get(r, ['Event ID', 'Event']);
      var ev = events.filter(function (e) { return e.id === eid; })[0];
      if (!ev) { warnings.push('Records row ' + (i + 2) + ': event "' + eid + '" is not on the Events tab.'); return; }
      var raw = rt.get(r, ['Record', 'Mark', 'Value']);
      if (!raw) return;
      var v = parseMark(ev.kind, raw);
      if (!isNum(v) || v <= 0) { warnings.push('Records row ' + (i + 2) + ': could not read "' + raw + '". Format the column as plain text and type 14.20 or 2:31.50.'); return; }
      records[eid] = { value: v, holder: cleanName(rt.get(r, ['Holder', 'Record holder', 'Name'])), set: rt.get(r, ['Year set', 'Year', 'Set']) };
    });

    var config = {
      kind: 'jcsd-config', schema: SCHEMA, version: '', builtAt: 0,
      title: settings.title || 'Sports Day', date: /^\d{4}-\d{2}-\d{2}$/.test(settings.eventdate || '') ? settings.eventdate : '',
      adminPin: settings.adminpin || '2027',
      league: {
        teams: settings.leagueteams ? settings.leagueteams.split(/[,;\n]+/).map(function (x) { return cleanName(x).toUpperCase(); }).filter(Boolean) : DEFAULT_LEAGUE.teams.slice(),
        match: numList(settings.leaguematchpoints, DEFAULT_LEAGUE.match),
        final: numList(settings.leaguehousepoints, DEFAULT_LEAGUE.final),
      },
      rowMode: rowMode, houses: DEFAULT_HOUSES, forms: forms, years: DEFAULT_YEARS, genders: GENDERS,
      stations: stations, events: events, students: students, entries: entries, records: records, scoring: scoring,
    };
    config.version = 'cfg-' + fnv1a(JSON.stringify(config));
    return { config: config, errors: errors, warnings: warnings };
  }

  /* ------------------------------------------------------------------ practice data */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function seedOf(s) { return parseInt(fnv1a(s), 16); }
  // Practice setup with mock people ("Student 1", "Teacher 1"). Replace with the school's real tabs.
  function mockTables() {
    var stations = [
      ['sprints', 'Track · Sprints', '100m & 200m finish line', 'Teacher 1', '08:30', 6],
      ['longjump', 'Long Jump', 'Sand pit', 'Teacher 2', '08:30', 12],
      ['highjump', 'High Jump', 'Mat area', 'Teacher 3', '08:30', 10],
      ['javelin', 'Javelin', 'Back field', 'Teacher 4', '08:50', 10],
      ['distance', 'Track · Distance', '300m to 1500m', 'Teacher 5', '10:50', 6],
      ['shotput', 'Shot Put', 'Throws circle', 'Teacher 6', '10:50', 10],
      ['discus', 'Discus', 'Throws cage', 'Teacher 7', '11:00', 10],
    ];
    var sports = [
      ['100m', 'track', 'sprints', null, [1310, 1140, 1400, 1290]],
      ['200m', 'track', 'sprints', null, [2720, 2340, 2960, 2680]],
      ['300m', 'track', 'distance', ['7', '8', '9'], [4450, 4000, 4900, 4500]],
      ['400m', 'track', 'distance', ['10', '11', '12'], [6200, 5400, 7000, 6300]],
      ['800m', 'track', 'distance', null, [15200, 12800, 17200, 15000]],
      ['1200m', 'track', 'distance', ['7', '8'], [24500, 21500, 27500, 24500]],
      ['1500m', 'track', 'distance', ['9', '10', '11', '12'], [33000, 27200, 38000, 33000]],
      ['Long Jump', 'field', 'longjump', null, [475, 620, 410, 505]],
      ['High Jump', 'field', 'highjump', null, [142, 178, 132, 152]],
      ['Javelin', 'field', 'javelin', null, [3000, 4600, 2200, 3300]],
      ['Shot Put', 'field', 'shotput', null, [1020, 1380, 800, 1060]],
      ['Discus', 'field', 'discus', null, [2700, 4000, 2000, 3000]],
    ];
    var T = {
      settings: [['Key', 'Value'], ['Title', 'Sports Day (practice data)'], ['Event date', ''], ['Admin PIN', '2027'], ['Scoring method', 'entrants'], ['Points table', DEFAULT_TABLE.join(', ')], ['Forms', DEFAULT_FORMS.join(', ')]],
      stations: [['Station ID', 'Station name', 'Location', 'Teacher']],
      events: [['Event ID', 'Sport', 'Type', 'Year', 'Gender', 'Station ID', 'Time', 'Attempts']],
      students: [['Student ID', 'Name', 'Year', 'Form', 'Gender']],
      entries: [['Event ID', 'Form', 'Main', 'Reserve']],
      records: [['Event ID', 'Record', 'Holder', 'Year set']],
    };
    stations.forEach(function (s) { T.stations.push([s[0], s[1], s[2], s[3]]); });
    var cls = {};
    var n = 0;
    DEFAULT_YEARS.forEach(function (y) {
      DEFAULT_FORMS.forEach(function (f) {
        GENDERS.slice(0, 2).forEach(function (g) {
          var list = [];
          for (var i = 0; i < 8; i++) {
            n++;
            var id = 'S' + ('000' + n).slice(-4);
            T.students.push([id, 'Student ' + n, y.id, f, g.csv]);
            list.push(id);
          }
          cls[y.id + f + g.id] = list;
        });
      });
    });
    stations.forEach(function (stn) {
      var slot = 0;
      sports.filter(function (sp) { return sp[2] === stn[0]; }).forEach(function (sp) {
        DEFAULT_YEARS.filter(function (y) { return !sp[3] || sp[3].indexOf(y.id) >= 0; }).forEach(function (y) {
          GENDERS.slice(0, 2).forEach(function (g) {
            var yi = DEFAULT_YEARS.indexOf(y);
            var mins = toMins(stn[4]) + slot * stn[5];
            slot++;
            var eid = eventIdFor(y.id, g.id, sp[0]);
            T.events.push([eid, sp[0], sp[1], y.csv, g.label, stn[0], pad2(Math.floor(mins / 60)) + ':' + pad2(mins % 60), sp[1] === 'field' ? 3 : '']);
            DEFAULT_FORMS.forEach(function (f) {
              var list = cls[y.id + f + g.id];
              var r = rng(seedOf(eid + f));
              var a = Math.floor(r() * 8);
              var b = Math.floor(r() * 7);
              if (b >= a) b++;
              T.entries.push([eid, f, list[a], list[b]]);
            });
            var lo = g.id === 'boys' ? sp[4][0] : sp[4][2];
            var hi = g.id === 'boys' ? sp[4][1] : sp[4][3];
            var v = Math.round(lo + ((hi - lo) * yi) / 5);
            if (sp[0] === 'High Jump') v = Math.round(v / 5) * 5;
            var h = seedOf(eid);
            T.records.push([eid, rawMark(sp[1], v), 'Former Student ' + (1 + (h % 400)), String(2012 + (h % 14))]);
          });
        });
      });
    });
    return T;
  }
  // Realistic marks for rehearsals and tests.
  function sampleRows(config, event, seed, breakRecord) {
    var r = rng(seed >>> 0);
    if (isLeague(event)) {
      var teams = leagueOf(config).teams, ms = [];
      for (var t = 0; t < 40 && ms.length < 10; t++) {
        var a = 1 + Math.floor(r() * teams.length), b = 1 + Math.floor(r() * teams.length);
        if (a === b || teamHouse(config, teams[a - 1]).id === teamHouse(config, teams[b - 1]).id) continue;
        var x = r();
        ms.push(x < 0.06 ? { a: a, b: b, result: 3, ns: 1 } : { a: a, b: b, result: x < 0.45 ? 1 : x < 0.6 ? 2 : 3, ns: 0 });
      }
      return leagueRows(ms);
    }
    var rec = config.records[event.id];
    var base = rec ? rec.value : event.kind === 'track' ? 3000 : 1000;
    var rows = config.forms.map(function (form, fi) {
      var e = entryFor(config, event.id, form) || {};
      var x = r();
      var status = x < 0.84 ? 'Main' : x < 0.95 ? 'Reserve' : x < 0.98 ? 'Saviour' : 'None';
      if ((status === 'Main' && !e.mainName) || (status === 'Reserve' && !e.reserveName)) status = 'Saviour';
      var row = { form: form, status: status, student: null, name: '', m: [] };
      if (status === 'Main') { row.student = e.main; row.name = e.mainName; }
      if (status === 'Reserve') { row.student = e.reserve; row.name = e.reserveName; }
      if (status === 'Saviour') { row.name = 'Stand-in ' + (fi + 1); }
      var n = event.kind === 'track' ? 1 : event.attempts;
      for (var i = 0; i < n; i++) {
        if (status === 'None') row.m.push(null);
        else if (event.kind === 'track') row.m.push(Math.round(base * (1.03 + r() * 0.32)));
        else row.m.push(r() < 0.12 ? 'X' : Math.round(base * (0.52 + r() * 0.42)));
      }
      return row;
    });
    if (breakRecord) {
      var w = rank(event.kind, rows).podium[0];
      var row = rows[w.index];
      if (event.kind === 'track') row.m[0] = Math.round(base * 0.98);
      else row.m[row.m.indexOf(w.best)] = Math.round(base * 1.02) + 1;
    }
    return rows;
  }

  /* ------------------------------------------------------------------ HQ summaries */
  function eventStart(config, event, now) {
    var d = config.date ? new Date(config.date + 'T00:00:00') : new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime() + toMins(event.time) * 60000;
  }
  // Without an event date in Settings, nothing is called late: that avoids false alarms before the day.
  function eventStatus(config, event, results, now) {
    if (results[event.id]) return 'received';
    if (!event.time || !config.date) return 'upcoming';
    var start = eventStart(config, event, now);
    if (now >= start + (event.duration || 10) * 60000) return 'awaiting';
    if (now >= start) return 'live';
    return 'upcoming';
  }
  function standings(config, results, scoring) {
    var totals = {};
    var byYear = {};
    var byYearSport = {};
    config.houses.forEach(function (h) { totals[h.id] = 0; });
    config.years.forEach(function (y) {
      byYear[y.id] = {};
      config.houses.forEach(function (h) { byYear[y.id][h.id] = 0; });
    });
    Object.keys(results).forEach(function (id) {
      var res = results[id];
      var ev = eventOf(config, id);
      if (!ev) return;
      if (isLeague(ev)) {
        leagueTable(config, rowsOf(res)).houses.forEach(function (h) {
          if (totals[h.house] === undefined || !h.points) return;
          totals[h.house] += h.points;
          if (byYear[ev.year]) byYear[ev.year][h.house] += h.points;
          var lk = h.house + '|' + ev.year + '|' + ev.sportName;
          byYearSport[lk] = (byYearSport[lk] || 0) + h.points;
        });
        return;
      }
      var rk = rank(ev.kind, rowsOf(res));
      rk.rows.forEach(function (r) {
        if (!r.place) return;
        var h = houseOf(config, r.form).id;
        if (totals[h] === undefined) return;
        var p = pointsFor(r.place, rk.entrants, scoring);
        totals[h] += p;
        if (byYear[ev.year]) byYear[ev.year][h] += p;
        var k = h + '|' + ev.year + '|' + ev.sportName;
        byYearSport[k] = (byYearSport[k] || 0) + p;
      });
    });
    return { totals: totals, byYear: byYear, byYearSport: byYearSport };
  }
  function sportNames(config) {
    var out = [];
    config.events.forEach(function (e) { if (out.indexOf(e.sportName) < 0) out.push(e.sportName); });
    return out;
  }
  function masterRows(config, results, scoring) {
    var out = [];
    config.events.forEach(function (e) { if (results[e.id]) out = out.concat(payloadCsvRows(config, results[e.id], scoring)); });
    Object.keys(results).forEach(function (id) { if (!eventOf(config, id)) out = out.concat(payloadCsvRows(config, results[id], scoring)); });
    return out;
  }
  function pointsRows(config, results, scoring) {
    var sp = sportNames(config);
    var s = standings(config, results, scoring);
    var rows = [['House', 'Year'].concat(sp, ['Total'])];
    config.houses.forEach(function (h) {
      config.years.forEach(function (y) {
        var vals = sp.map(function (n) { return s.byYearSport[h.id + '|' + y.id + '|' + n] || 0; });
        rows.push([h.name, y.label].concat(vals, [vals.reduce(function (a, b) { return a + b; }, 0)]));
      });
      rows.push([h.name, 'Total'].concat(sp.map(function (n) {
        return config.years.reduce(function (a, y) { return a + (s.byYearSport[h.id + '|' + y.id + '|' + n] || 0); }, 0);
      }), [s.totals[h.id]]));
    });
    return rows;
  }
  function winnersRows(config, results) {
    var rows = [['Year', 'Gender', 'Medal Type', 'Sport', 'Name', 'Form', 'House', 'Mark', 'Status', 'Record']];
    config.events.forEach(function (e) {
      var res = results[e.id];
      if (!res) return;
      if (isLeague(e)) {
        var lt = leagueTable(config, rowsOf(res));
        var lg = GENDERS.filter(function (x) { return x.id === e.gender; })[0];
        if (lt.played) lt.houses.filter(function (h) { return h.place <= 3; }).forEach(function (h) {
          rows.push([yearOf(config, e.year).csv, lg ? lg.csv : '', ['', 'Gold', 'Silver', 'Bronze'][h.place], e.sportName, h.name, '', h.name, h.total + ' league pts', '', lt.tie ? 'Tie: organiser to decide' : '']);
        });
        return;
      }
      var rk = rank(e.kind, rowsOf(res));
      var rc = recordCheck(e.kind, rk, config.records[e.id]);
      var ok = recordConfirmed(res, rc);
      rk.podium.filter(function (r) { return r.place <= 3; }).forEach(function (r) {
        var g = GENDERS.filter(function (x) { return x.id === e.gender; })[0];
        rows.push([yearOf(config, e.year).csv, g ? g.csv : '', ['', 'Gold', 'Silver', 'Bronze'][r.place], e.sportName, r.name, classLabel(config, e, r.form), houseOf(config, r.form).name, formatMark(e.kind, r.best), r.status, rc && rc.row.index === r.index ? (ok ? 'New record' : 'Possible record (not confirmed)') : '']);
      });
    });
    return rows;
  }
  // Every winner who beats the record. confirmed = someone pressed Confirm (only those replace the record).
  function recordsBroken(config, results) {
    var out = [];
    Object.keys(results).forEach(function (id) {
      var ev = eventOf(config, id);
      if (!ev) return;
      var rc = recordCheck(ev.kind, rank(ev.kind, rowsOf(results[id])), config.records[id]);
      if (rc) out.push({ event: ev, row: rc.row, old: rc.old, result: results[id], confirmed: recordConfirmed(results[id], rc) });
    });
    return out.sort(function (a, b) { return b.result.receivedAt - a.result.receivedAt; });
  }
  // The current record for an event: today's confirmed new record if there is one, otherwise the old one.
  function currentRecord(config, results, eventId) {
    var ev = eventOf(config, eventId);
    var old = config.records[eventId] || null;
    var res = results && results[eventId];
    if (!ev || !res) return old;
    var rc = recordCheck(ev.kind, rank(ev.kind, rowsOf(res)), old);
    if (!rc || !recordConfirmed(res, rc)) return old;
    return { value: rc.row.best, holder: rc.row.name + ' (' + classLabel(config, ev, rc.row.form) + ')', set: String(config.date ? config.date.slice(0, 4) : new Date(res.savedAt || Date.now()).getFullYear()), previous: old };
  }
  function updatedRecordsRows(config, results) {
    var broken = {};
    recordsBroken(config, results).forEach(function (b) { if (b.confirmed) broken[b.event.id] = b; });
    var rows = [['Event ID', 'Record', 'Holder', 'Year set']];
    var year = String(config.date ? config.date.slice(0, 4) : new Date().getFullYear());
    config.events.forEach(function (e) {
      var b = broken[e.id];
      var old = config.records[e.id];
      if (b) rows.push([e.id, rawMark(e.kind, b.row.best), b.row.name + ' (' + classLabel(config, e, b.row.form) + ')', year]);
      else if (old) rows.push([e.id, rawMark(e.kind, old.value), old.holder, old.set]);
    });
    return rows;
  }

  return {
    SCHEMA: SCHEMA, STATUSES: STATUSES, FLAGS: FLAGS, GENDERS: GENDERS, DEFAULT_HOUSES: DEFAULT_HOUSES, DEFAULT_FORMS: DEFAULT_FORMS, DEFAULT_YEARS: DEFAULT_YEARS, DEFAULT_TABLE: DEFAULT_TABLE,
    CSV_HEAD: CSV_HEAD, OUTCOME_TEXT: OUTCOME_TEXT,
    fnv1a: fnv1a, parseMark: parseMark, formatMark: formatMark, rawMark: rawMark, csvMark: csvMark, cleanName: cleanName, slug: slug, norm: norm,
    bestOf: bestOf, rank: rank, recordCheck: recordCheck, beatsRecord: beatsRecord, pointsFor: pointsFor, validate: validate,
    canonical: canonical, hashPayload: hashPayload, makePayload: makePayload, makePayloadFrom: makePayloadFrom, stripEntry: stripEntry, verifyPayload: verifyPayload, mergeInto: mergeInto, rowsOf: rowsOf, payloadsOf: payloadsOf, combine: combine, ANY_STATION: ANY_STATION,
    RECORD_FLAG: RECORD_FLAG, recordFlag: recordFlag, isRecordFlag: isRecordFlag, confirmedRecordValues: confirmedRecordValues, recordConfirmed: recordConfirmed, warningFlags: warningFlags, currentRecord: currentRecord,
    eventOf: eventOf, yearOf: yearOf, houseOf: houseOf, classLabel: classLabel, studentName: studentName, entryFor: entryFor, stationEvents: stationEvents, stationIdsOf: stationIdsOf,
    candidatesFor: candidatesFor, rosterFor: rosterFor, openRows: openRows, splitName: splitName, joinName: joinName,
    markParts: markParts, partsMark: partsMark, isHighJump: isHighJump, HJ_COLUMNS: HJ_COLUMNS, hjMark: hjMark, hjBest: hjBest, hjPairs: hjPairs, hjProblems: hjProblems,
    WHO: WHO, WHO_LABEL: WHO_LABEL, whoFromLabel: whoFromLabel, nameBoxes: nameBoxes, entryNames: entryNames,
    whoFor: whoFor, trackPosLabel: trackPosLabel, formFromLabel: formFromLabel, entryRow: entryRow, posName: posName, trackLines: trackLines, hjLines: hjLines, hjGrid: hjGrid, finishOrder: finishOrder,
    toCsv: toCsv, parseCsv: parseCsv, payloadCsvRows: payloadCsvRows, payloadCsv: payloadCsv, payloadsFromCsv: payloadsFromCsv, localStamp: localStamp,
    toQR: toQR, fromQR: fromQR,
    buildConfig: buildConfig, normYear: normYear, normGender: normGender, normTime: normTime, toMins: toMins, mockTables: mockTables, sampleRows: sampleRows, rng: rng,
    eventStart: eventStart, eventStatus: eventStatus, standings: standings, sportNames: sportNames, masterRows: masterRows, pointsRows: pointsRows, winnersRows: winnersRows,
    recordsBroken: recordsBroken, updatedRecordsRows: updatedRecordsRows,
    DEFAULT_LEAGUE: DEFAULT_LEAGUE, RESULT_TEXT: RESULT_TEXT, isLeague: isLeague, leagueOf: leagueOf, teamHouse: teamHouse, leagueMatches: leagueMatches, leagueOrder: leagueOrder, leagueRows: leagueRows, leagueTable: leagueTable, validateLeague: validateLeague,
  };
});
