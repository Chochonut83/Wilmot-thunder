import { html, nothing, S, render, nav, player, pName, roster, stateOf, team, fmtDate } from '../state.js';
import { appbar, tabbar, seg, jersey, icon } from '../ui.js';
import { blankBat, blankPit, blankFld, sumInto, batDerived, pitDerived, fldDerived, fmt3, fmt2, fmtPct, ipStr } from '../engine.js';
import { fieldSVG, sprayDots, sprayLegend } from '../field.js';

// ── season aggregation ────────────────────────────────────────────────────
export function season() {
  const bat = {}; const pit = {}; const fld = {}; const games = [];
  const rec = { W: 0, L: 0, T: 0, RS: 0, RA: 0 };
  for (const g of S.data.games) {
    if (!(g.log || []).length) continue;
    const s = stateOf(g);
    games.push({ g, s });
    for (const [id, v] of Object.entries(s.stats.bat)) if (player(id)) sumInto(bat[id] ||= blankBat(), v);
    for (const [id, v] of Object.entries(s.stats.pit)) if (player(id)) sumInto(pit[id] ||= blankPit(), v);
    for (const [id, v] of Object.entries(s.stats.fld)) if (player(id)) sumInto(fld[id] ||= blankFld(), v);
    if (g.status === 'final') {
      rec.RS += s.R.us; rec.RA += s.R.them;
      if (s.R.us > s.R.them) rec.W++; else if (s.R.us < s.R.them) rec.L++; else rec.T++;
    }
  }
  return { bat, pit, fld, rec, games };
}

const n = (v) => v;
const COLS = {
  bat: {
    std: [
      ['G', 'GP', (b) => b.G, n, 'Games played'], ['PA', 'PA', (b) => b.PA, n, 'Plate appearances'], ['AB', 'AB', (b) => b.AB, n, 'At bats'],
      ['AVG', 'AVG', (b, d) => d.AVG, fmt3, 'Batting average'], ['H', 'H', (b) => b.H, n, 'Hits'], ['1B', '1B', (b) => b['1B'], n, 'Singles'],
      ['2B', '2B', (b) => b['2B'], n, 'Doubles'], ['3B', '3B', (b) => b['3B'], n, 'Triples'], ['HR', 'HR', (b) => b.HR, n, 'Home runs'],
      ['RBI', 'RBI', (b) => b.RBI, n, 'Runs batted in'], ['R', 'R', (b) => b.R, n, 'Runs scored'], ['BB', 'BB', (b) => b.BB, n, 'Walks'],
      ['SO', 'SO', (b) => b.SO, n, 'Strikeouts'], ['KL', 'K-L', (b) => b.KL, n, 'Strikeouts looking'], ['HBP', 'HBP', (b) => b.HBP, n, 'Hit by pitch'],
      ['SAC', 'SAC', (b) => b.SAC, n, 'Sacrifice bunts'], ['SF', 'SF', (b) => b.SF, n, 'Sacrifice flies'], ['ROE', 'ROE', (b) => b.ROE, n, 'Reached on error'],
      ['FC', 'FC', (b) => b.FC, n, "Hit into fielder's choice"], ['SB', 'SB', (b) => b.SB, n, 'Stolen bases'], ['CS', 'CS', (b) => b.CS, n, 'Caught stealing'], ['PIK', 'PIK', (b) => b.PIK, n, 'Picked off'],
    ],
    adv: [
      ['OBP', 'OBP', (b, d) => d.OBP, fmt3, 'On-base percentage'], ['SLG', 'SLG', (b, d) => d.SLG, fmt3, 'Slugging percentage'], ['OPS', 'OPS', (b, d) => d.OPS, fmt3, 'On-base plus slugging'],
      ['BABIP', 'BABIP', (b, d) => d.BABIP, fmt3, 'Average on balls in play (not counting homers)'], ['QAB', 'QAB', (b) => b.QAB, n, 'Quality at-bats: 6+ pitches, 3+ pitches after two strikes, extra-base hit, hard hit, walk, HBP or sacrifice'],
      ['QABP', 'QAB%', (b, d) => d.QABP, fmtPct, 'Quality at-bats per plate appearance'], ['PS', 'PS', (b) => b.PS, n, 'Pitches seen'], ['PPA', 'P/PA', (b, d) => d.PPA, fmt2, 'Pitches seen per plate appearance'],
      ['KP', 'K%', (b, d) => d.KP, fmtPct, 'Strikeout rate'], ['BBP', 'BB%', (b, d) => d.BBP, fmtPct, 'Walk rate'], ['XBH', 'XBH', (b, d) => d.XBH, n, 'Extra-base hits'], ['TB', 'TB', (b, d) => d.TB, n, 'Total bases'],
      ['GBP', 'GB%', (b, d) => d.GBP, fmtPct, 'Ground ball rate'], ['LDP', 'LD%', (b, d) => d.LDP, fmtPct, 'Line drive rate'], ['FBP', 'FB%', (b, d) => d.FBP, fmtPct, 'Fly ball and pop-up rate'], ['SBP', 'SB%', (b, d) => d.SBP, fmtPct, 'Stolen base success rate'],
    ],
  },
  pit: {
    std: [
      ['G', 'GP', (p) => p.G, n, 'Games pitched'], ['GS', 'GS', (p) => p.GS, n, 'Games started'], ['OUTS', 'IP', (p) => p.OUTS, (v) => ipStr(v), 'Innings pitched'],
      ['ERA', 'ERA', (p, d) => d.ERA, fmt2, 'Earned runs per full game'], ['WHIP', 'WHIP', (p, d) => d.WHIP, fmt2, 'Walks plus hits per inning'], ['BF', 'BF', (p) => p.BF, n, 'Batters faced'],
      ['NP', '#P', (p) => p.NP, n, 'Total pitches'], ['SP', 'S%', (p, d) => d.SP, fmtPct, 'Strike percentage'], ['H', 'H', (p) => p.H, n, 'Hits allowed'], ['R', 'R', (p) => p.R, n, 'Runs allowed'],
      ['ER', 'ER', (p) => p.ER, n, 'Earned runs'], ['BB', 'BB', (p) => p.BB, n, 'Walks'], ['SO', 'SO', (p) => p.SO, n, 'Strikeouts'], ['HBP', 'HBP', (p) => p.HBP, n, 'Hit batters'],
      ['HR', 'HR', (p) => p.HR, n, 'Home runs allowed'], ['WP', 'WP', (p) => p.WP, n, 'Wild pitches'], ['BK', 'BK', (p) => p.BK, n, 'Balks'],
    ],
    adv: [
      ['KBB', 'K/BB', (p, d) => d.KBB, fmt2, 'Strikeouts per walk'], ['KP', 'K%', (p, d) => d.KP, fmtPct, 'Strikeouts per batter faced'], ['FPSP', 'FPS%', (p, d) => d.FPSP, fmtPct, 'First-pitch strike rate'],
      ['PIP', 'P/IP', (p, d) => d.PIP, fmt2, 'Pitches per inning'], ['BAA', 'BAA', (p, d) => d.BAA, fmt3, 'Opponent batting average'], ['K9', 'K/G', (p, d) => d.K9, fmt2, 'Strikeouts per full game'],
      ['BB9', 'BB/G', (p, d) => d.BB9, fmt2, 'Walks per full game'], ['GBP', 'GB%', (p, d) => d.GBP, fmtPct, 'Ground ball rate'], ['SB', 'SB', (p) => p.SB, n, 'Stolen bases allowed'], ['CS', 'CS', (p) => p.CS, n, 'Runners caught stealing'],
    ],
  },
  fld: {
    std: [
      ['TC', 'TC', (f, d) => d.TC, n, 'Total chances'], ['PO', 'PO', (f) => f.PO, n, 'Putouts'], ['A', 'A', (f) => f.A, n, 'Assists'], ['E', 'E', (f) => f.E, n, 'Errors'],
      ['FPCT', 'FPCT', (f, d) => d.FPCT, fmt3, 'Fielding percentage'], ['DP', 'DP', (f) => f.DP, n, 'Double plays turned'], ['INN', 'INN', (f) => f.INN, n, 'Half-innings in the field'],
    ],
    adv: [
      ['PB', 'PB', (f) => f.PB, n, 'Passed balls (catchers)'], ['SBA', 'SB', (f) => f.SBA, n, 'Stolen bases allowed (catchers)'], ['CSC', 'CS', (f) => f.CSC, n, 'Runners caught stealing (catchers)'], ['CSP', 'CS%', (f, d) => d.CSP, fmtPct, 'Caught stealing rate (catchers)'],
    ],
  },
};
const LOWER_BETTER = new Set(['ERA', 'WHIP', 'BB', 'BB9', 'BAA', 'E', 'PIP', 'SO_bat']);

export function statsView() {
  const v = S.ui.view;
  v.kind ||= 'bat'; v.adv ||= false;
  const sea = season();
  const t = team();
  const src = { bat: sea.bat, pit: sea.pit, fld: sea.fld }[v.kind];
  const derive = { bat: batDerived, pit: (p) => pitDerived(p, t.innings), fld: fldDerived }[v.kind];
  const cols = COLS[v.kind][v.adv ? 'adv' : 'std'];
  const defaultSort = { bat: v.adv ? 'OPS' : 'AVG', pit: v.adv ? 'KBB' : 'OUTS', fld: v.adv ? 'CSC' : 'TC' }[v.kind];
  const sortKey = v.sort && cols.some((c) => c[0] === v.sort) ? v.sort : defaultSort;
  const col = cols.find((c) => c[0] === sortKey);
  const desc = v.dir != null ? v.dir : !LOWER_BETTER.has(sortKey);
  const rows = Object.entries(src).filter(([id, r]) => (v.kind === 'pit' ? r.BF || r.OUTS : v.kind === 'fld' ? r.PO + r.A + r.E + r.INN : r.PA || r.G))
    .map(([id, r]) => ({ id, r, d: derive(r) }))
    .sort((a, b) => { const x = col[2](a.r, a.d); const y = col[2](b.r, b.d); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return desc ? y - x : x - y; });
  const tot = Object.values(src).reduce((acc, r) => sumInto(acc, r), { bat: blankBat, pit: blankPit, fld: blankFld }[v.kind]());
  const totD = derive(tot);
  const setSort = (k) => { if (sortKey === k) v.dir = !desc; else { v.sort = k; v.dir = null; } render(); };
  const rec = sea.rec;

  return html`
    ${appbar('Season stats')}
    <main class="page">
      <div class="panel record" style="margin-bottom:14px">
        <div><b>${rec.W}–${rec.L}${rec.T ? `–${rec.T}` : ''}</b><span>Record</span></div>
        <div><b>${rec.RS}</b><span>Runs scored</span></div>
        <div><b>${rec.RA}</b><span>Runs allowed</span></div>
        <div><b>${rec.RS - rec.RA > 0 ? '+' : ''}${rec.RS - rec.RA}</b><span>Run diff</span></div>
      </div>
      ${seg([['bat', 'Batting'], ['pit', 'Pitching'], ['fld', 'Fielding']], v.kind, (k) => { v.kind = k; v.sort = null; render(); })}
      <div class="row" style="justify-content:center;margin:12px 0">${[[false, 'Standard'], [true, 'Advanced']].map(([a, l]) => html`<button class="chip ${v.adv === a ? 'on' : ''}" @click=${() => { v.adv = a; v.sort = null; render(); }}>${l}</button>`)}</div>
      ${rows.length ? html`<div class="table-wrap"><table class="stats">
        <thead><tr><th>Player</th>${cols.map((c) => html`<th class=${c[0] === sortKey ? 'sorted' : ''} title=${c[4]} @click=${() => setSort(c[0])} aria-sort=${c[0] === sortKey ? (desc ? 'descending' : 'ascending') : 'none'}>${c[1]}</th>`)}</tr></thead>
        <tbody>${rows.map(({ id, r, d }) => { const p = player(id); return html`<tr><td><a href="#/player/${id}">${p.number != null ? html`<span class="muted">#${p.number}</span> ` : nothing}${p.first} ${p.last?.[0] || ''}.</a></td>${cols.map((c) => html`<td>${c[3](c[2](r, d))}</td>`)}</tr>`; })}
          <tr class="total"><td>Team</td>${cols.map((c) => html`<td>${c[0] === 'G' ? sea.games.length : c[3](c[2](tot, totD))}</td>`)}</tr></tbody>
      </table></div>
      <p class="tiny muted" style="margin:8px 2px 0">Tap a column to sort, or a player for their game log and spray chart. Includes games in progress.${v.kind === 'pit' ? ` ERA and per-game rates use ${t.innings}-inning games.` : ''}</p>
      <div class="glossary">${cols.map((c) => html`<div><b>${c[1]}</b> ${c[4]}</div>`)}</div>`
      : html`<div class="panel empty"><h3>No stats yet</h3><p>Stats fill in automatically as games are scored.</p></div>`}
    </main>
    ${tabbar('stats')}`;
}

// ── player page ───────────────────────────────────────────────────────────
export function playerView(id) {
  const p = player(id);
  if (!p) return html`${appbar('Player', { back: () => history.back() })}<main class="page"><div class="panel empty">Player not found.</div></main>${tabbar('stats')}`;
  const t = team();
  const sea = season();
  const b = sea.bat[id] || blankBat(); const bd = batDerived(b);
  const pi = sea.pit[id]; const pd = pi ? pitDerived(pi, t.innings) : null;
  const f = sea.fld[id] || blankFld(); const fd = fldDerived(f);
  const pas = []; const log = []; const outings = [];
  for (const { g, s } of [...sea.games].sort((a, c) => c.g.date.localeCompare(a.g.date))) {
    const bb = s.stats.bat[id];
    if (bb && (bb.PA || bb.G)) log.push({ g, b: bb });
    for (const fe of s.feed) if (fe.kind === 'pa' && fe.batter === id) pas.push(fe);
    if (s.stats.pit[id]?.BF) outings.push({ g, p: s.stats.pit[id] });
  }
  const dots = sprayDots(pas);
  const kpi = (val, label) => html`<div><b>${val}</b><span>${label}</span></div>`;
  return html`
    ${appbar(pName(p), { back: () => history.back() })}
    <main class="page">
      <div class="panel">
        <div class="player-head">${jersey(p.number)}<div><h2 style="font-size:28px"><span class="slant">${pName(p)}</span></h2>
          <div class="muted small">${(p.positions || []).join(', ') || 'Utility'}${p.bats ? `, bats ${p.bats}` : ''}${p.throws ? `, throws ${p.throws}` : ''}</div></div></div>
        <div class="kpis">${kpi(fmt3(bd.AVG), 'AVG')}${kpi(fmt3(bd.OBP), 'OBP')}${kpi(fmt3(bd.OPS), 'OPS')}${kpi(b.RBI, 'RBI')}</div>
        <div class="kpis" style="margin-top:8px">${kpi(b.H, 'Hits')}${kpi(bd.XBH, 'XBH')}${kpi(b.SB, 'Steals')}${kpi(fmtPct(bd.QABP), 'QAB%')}</div>
        ${pi ? html`<div class="kpis" style="margin-top:8px">${kpi(pd.IP, 'IP')}${kpi(fmt2(pd.ERA), 'ERA')}${kpi(pi.SO, 'K')}${kpi(fmtPct(pd.SP), 'Strike%')}</div>` : nothing}
        ${f.PO + f.A + f.E ? html`<p class="small muted" style="margin:12px 0 0">Fielding: ${f.PO} PO, ${f.A} A, ${f.E} E, ${fmt3(fd.FPCT)} FPCT</p>` : nothing}
      </div>
      ${dots.length ? html`<div class="section-h"><h2><span class="slant">Spray chart</span></h2><span class="small muted">${dots.length} balls in play</span></div>
        <div style="border-radius:14px;overflow:hidden">${fieldSVG({ dots, crop: [0, 18, 100, 76] })}</div>${sprayLegend()}` : nothing}
      ${outings.length ? html`<div class="section-h"><h2><span class="slant">Pitching outings</span></h2></div>
        <div class="table-wrap"><table class="stats"><thead><tr><th>Date</th><th>Opp</th><th>IP</th><th>#P</th><th>H</th><th>ER</th><th>BB</th><th>SO</th></tr></thead>
        <tbody>${outings.map(({ g, p: o }) => html`<tr><td><a href="#/game/${g.id}">${fmtDate(g.date, { month: 'short', day: 'numeric' })}</a></td><td>${g.opponent.split(' ')[0]}</td><td>${ipStr(o.OUTS)}</td><td><b>${o.NP}</b></td><td>${o.H}</td><td>${o.ER}</td><td>${o.BB}</td><td>${o.SO}</td></tr>`)}</tbody></table></div>
        <p class="tiny muted" style="margin:6px 2px 0">Pitch counts by date, for checking rest days.</p>` : nothing}
      <div class="section-h"><h2><span class="slant">Game log</span></h2></div>
      ${log.length ? html`<div class="table-wrap"><table class="stats"><thead><tr><th>Date</th><th>Opp</th><th>AB</th><th>H</th><th>R</th><th>RBI</th><th>BB</th><th>SO</th><th>SB</th></tr></thead>
        <tbody>${log.map(({ g, b: x }) => html`<tr><td><a href="#/game/${g.id}">${fmtDate(g.date, { month: 'short', day: 'numeric' })}</a></td><td>${g.opponent.split(' ')[0]}</td><td>${x.AB}</td><td>${x.H}</td><td>${x.R}</td><td>${x.RBI}</td><td>${x.BB}</td><td>${x.SO}</td><td>${x.SB}</td></tr>`)}</tbody></table></div>`
        : html`<div class="panel empty">No games yet.</div>`}
    </main>
    ${tabbar('stats')}`;
}
void nav; void roster; void icon;
