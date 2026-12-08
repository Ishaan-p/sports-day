/* JC Sports Day: the Captain's Ball match log (league events), like the paper sheet.
   One line per match: Team A v Team B (different houses), A win / Draw / B win, No-show A / B.
   Below it, the live league table (P W D L NS PTS), house totals and the Sports Day points (40/30/20/10). */
window.SD = window.SD || {};
(function (SD) {
  'use strict';
  const J = window.JCSD;
  const { esc, icon } = SD.ui;

  const blankMatch = () => ({ a: 0, b: 0, result: 0, ns: 0 });
  const blankDraft = () => ({ league: true, matches: [blankMatch()], order: [] });
  function draftFrom(config, p) {
    const rows = J.rowsOf(p);
    const matches = J.leagueMatches(rows).map((x) => ({ a: x.a, b: x.b, result: x.result, ns: x.ns }));
    matches.push(blankMatch());
    return { league: true, matches, order: J.leagueOrder(rows) };
  }
  const used = (x) => !!(x.a || x.b || x.result || x.ns);
  const rows = (config, draft) => J.leagueRows((draft.matches || []).filter(used), draft.order || []);

  function houseDot(config, team) { const h = J.teamHouse(config, team); return `<i class="lg-dot h-${esc(h.id)}"></i>`; }
  function matchPts(config, x) {
    const mp = J.leagueOf(config).match;
    const nsA = x.ns & 1, nsB = x.ns & 2;
    if (nsA || nsB) return [nsA ? mp[3] : mp[0], nsB ? mp[3] : mp[0]];
    return x.result === 1 ? [mp[0], mp[2]] : x.result === 2 ? [mp[1], mp[1]] : x.result === 3 ? [mp[2], mp[0]] : null;
  }

  function matchHtml(config, x, i) {
    const teams = J.leagueOf(config).teams;
    const hA = x.a ? J.teamHouse(config, teams[x.a - 1]).id : '';
    const hB = x.b ? J.teamHouse(config, teams[x.b - 1]).id : '';
    const opts = (sel, otherHouse) => `<option value="0">Choose team</option>${teams.map((t, k) => { const h = J.teamHouse(config, t).id; return `<option value="${k + 1}" ${sel === k + 1 ? 'selected' : ''} ${otherHouse && h === otherHouse ? 'disabled' : ''}>${esc(t)} · ${esc(J.houseOf(config, h).name)}</option>`; }).join('')}`;
    const seg = (v, label) => `<button type="button" class="lg-res ${x.result === v ? 'on' : ''}" data-res="${v}" aria-pressed="${x.result === v}">${label}</button>`;
    const pts = matchPts(config, x);
    return `<div class="lg-match" data-m="${i}">
      <div class="lg-num">Match ${i + 1}</div>
      <div class="lg-teams">
        <label class="lg-team h-${esc(hA)}"><span>Team A</span><select data-team="a">${opts(x.a, hB)}</select></label>
        <span class="lg-v">v</span>
        <label class="lg-team h-${esc(hB)}"><span>Team B</span><select data-team="b">${opts(x.b, hA)}</select></label>
      </div>
      <div class="lg-result">${seg(1, 'A win')}${seg(2, 'Draw')}${seg(3, 'B win')}</div>
      <div class="lg-ns"><span>No-show</span><button type="button" class="lg-nsb ${x.ns & 1 ? 'on' : ''}" data-ns="1">A</button><button type="button" class="lg-nsb ${x.ns & 2 ? 'on' : ''}" data-ns="2">B</button></div>
      <div class="lg-pts">${pts ? `<b>${pts[0]}</b> – <b>${pts[1]}</b> <span class="muted sm">team pts</span>` : '<span class="muted sm">Pick the result</span>'}</div>
      <button type="button" class="icon-btn lg-del" data-del="${i}" aria-label="Remove match ${i + 1}">${icon('x')}</button>
    </div>`;
  }

  function tableHtml(config, rws, draftOrder) {
    const lt = J.leagueTable(config, rws);
    const L = J.leagueOf(config);
    const ord = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
    const tieBox = lt.tie || (draftOrder && draftOrder.length) ? `<div class="lg-tie"><b>Tied houses: the organiser decides the order.</b> ${lt.houses.map((h, i) => `<label>${ord[i]} <select data-order="${i}">${config.houses.map((x, k) => `<option value="${k + 1}" ${x.id === h.house ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`).join(' ')} <button type="button" class="btn ghost sm" data-order-clear>Clear</button></div>` : '';
    return `<div class="lg-tables">
      <div class="table-wrap"><table class="data compact lg-table"><thead><tr><th>Form group</th><th class="num">P</th><th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">NS</th><th class="num">PTS</th></tr></thead><tbody>
        ${lt.teams.map((t) => `<tr class="${t.P || t.NS ? '' : 'dim'}"><td>${houseDot(config, t.team)}<b>${esc(t.team)}</b></td><td class="num">${t.P}</td><td class="num">${t.W}</td><td class="num">${t.D}</td><td class="num">${t.L}</td><td class="num">${t.NS}</td><td class="num"><b>${t.PTS}</b></td></tr>`).join('')}
      </tbody></table></div>
      <div class="lg-houses">${lt.houses.map((h) => `<div class="lg-house h-${esc(h.house)}"><span class="lg-place">${h.place ? ord[h.place - 1] : '–'}</span><b>${esc(h.name)}</b><span>${h.total} league pts</span><em>${lt.played ? '+' + h.points + ' Sports Day pts' : ''}</em></div>`).join('')}</div>
      ${tieBox}
      <p class="muted sm">Team points: Win ${L.match[0]} · Draw ${L.match[1]} · Played loss ${L.match[2]} · No-show ${L.match[3]} (the team that turned up gets the win). Sports Day points by house total: ${L.final.map((p, i) => ord[i] + ' ' + p).join(' · ')}.</p>
    </div>`;
  }

  function render(config, ev, draft) {
    return `<div class="lg-log">${(draft.matches || []).map((x, i) => matchHtml(config, x, i)).join('')}
      <button type="button" class="btn ghost block lg-add" data-add>${icon('arrow')}Add a match</button></div>
      <h3 class="sub-h lg-h">League table</h3>
      ${tableHtml(config, rows(config, draft), draft.order)}`;
  }

  // ctx: { config, event, getDraft(), setDraft(d), onChange() }
  function bind(box, ctx) {
    const update = (fn) => {
      const d = JSON.parse(JSON.stringify(ctx.getDraft()));
      fn(d);
      if (!d.matches.length || used(d.matches[d.matches.length - 1])) d.matches.push(blankMatch()); // always one empty line to fill
      ctx.setDraft(d);
      const y = box.scrollTop;
      box.innerHTML = render(ctx.config, ctx.event, d);
      box.scrollTop = y;
      ctx.onChange();
    };
    box.addEventListener('change', (e) => {
      const t = e.target;
      const m = t.closest('[data-m]');
      if (t.dataset.team && m) update((d) => { d.matches[Number(m.dataset.m)][t.dataset.team] = Number(t.value); });
      if (t.dataset.order !== undefined) update((d) => {
        const lt = J.leagueTable(ctx.config, rows(ctx.config, d));
        const cur = d.order && d.order.length ? d.order.slice() : lt.houses.map((h) => ctx.config.houses.findIndex((x) => x.id === h.house) + 1);
        const i = Number(t.dataset.order), v = Number(t.value), j = cur.indexOf(v);
        if (j >= 0) cur[j] = cur[i];
        cur[i] = v;
        d.order = cur;
      });
    });
    box.addEventListener('click', (e) => {
      const t = e.target.closest('button');
      if (!t || !box.contains(t)) return;
      const m = t.closest('[data-m]');
      const i = m ? Number(m.dataset.m) : -1;
      if (t.dataset.res) update((d) => { const x = d.matches[i]; const v = Number(t.dataset.res); x.result = x.result === v ? 0 : v; });
      else if (t.dataset.ns) update((d) => { d.matches[i].ns ^= Number(t.dataset.ns); });
      else if (t.dataset.del !== undefined) update((d) => { d.matches.splice(Number(t.dataset.del), 1); });
      else if (t.dataset.add !== undefined) update((d) => { d.matches.push(blankMatch()); });
      else if (t.dataset.orderClear !== undefined) update((d) => { d.order = []; });
    });
  }

  const sameRows = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  SD.league = { blankDraft, draftFrom, rows, render, bind, tableHtml, sameRows, matchPts };
})(window.SD);
