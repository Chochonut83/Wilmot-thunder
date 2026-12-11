import { html, nothing, S, render, nav, isStaff, toast, guard, openSheet, closeSheet, roster, stateOf, team, today, fmtDate, fmtTime, relDay, typeLabel } from '../state.js';
import { appbar, tabbar, icon, seg } from '../ui.js';
import { newId } from '../store.js';
import { lineScore } from '../engine.js';
import { badgeFor, abbrOf, oppOf, OPP_COLORS } from '../teams.js';

export const sortedGames = () => [...S.data.games].sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));

export function gameResult(g) {
  const s = stateOf(g);
  const us = s.R.us; const them = s.R.them;
  const res = us > them ? 'W' : us < them ? 'L' : 'T';
  return { us, them, res, s };
}

async function ensureOpponent(name) {
  const n = (name || '').trim();
  let o = S.data.opponents.find((x) => x.name.toLowerCase() === n.toLowerCase());
  if (o) return o;
  const id = newId();
  const color = OPP_COLORS[S.data.opponents.length % OPP_COLORS.length];
  o = { id, name: n, players: [], color, lineup: null };
  await S.store.put('opponents', id, { name: n, players: [], color, lineup: null, logo: null }, { merge: false });
  return o;
}

function lastGameSetup() {
  const prev = sortedGames().find((g) => (g.lineups?.us || []).length);
  const active = new Set(roster().map((p) => p.id));
  if (prev) {
    return {
      us: prev.lineups.us.filter((id) => active.has(id)),
      def: Object.fromEntries(Object.entries(prev.defense?.us || {}).filter(([, id]) => active.has(id))),
    };
  }
  return { us: roster().map((p) => p.id), def: {} };
}

const savedOrder = (opp, roster) => {
  const ids = new Set(roster.map((p) => p.id));
  const order = (opp.lineup?.order || []).filter((id) => ids.has(id));
  return order.length ? order : roster.map((p) => p.id);
};
const savedDef = (opp, roster) => {
  const ids = new Set(roster.map((p) => p.id));
  return Object.fromEntries(Object.entries(opp.lineup?.def || {}).filter(([, id]) => ids.has(id)));
};

export async function createGame(d) {
  const opp = await ensureOpponent(d.opponent || 'Opponent');
  const base = lastGameSetup();
  const oppRoster = (opp.players || []).map((p) => ({ ...p }));
  const id = newId();
  const t = team();
  const g = {
    eventId: d.eventId || null, opponentId: opp.id, opponent: opp.name, date: d.date || today(), time: d.time || '', location: d.location || '',
    homeAway: d.homeAway || 'home', innings: Number(d.innings) || t.innings || 7, runLimit: Number(d.runLimit ?? t.runLimit) || 0, openLast: d.openLast ?? t.openLast !== false, status: 'scheduled',
    // Their saved lineup and positions from the last game, or the whole roster in order
    lineups: { us: base.us, them: savedOrder(opp, oppRoster) },
    defense: { us: base.def, them: savedDef(opp, oppRoster) },
    oppRoster, log: [], createdAt: Date.now(), updatedAt: Date.now(),
  };
  const ops = [{ col: 'games', id, data: g, merge: false }];
  if (d.eventId) ops.push({ col: 'events', id: d.eventId, data: { gameId: id } });
  await S.store.batch(ops);
  return id;
}

export async function startGameFromEvent(e) {
  if (e.gameId && S.data.games.some((g) => g.id === e.gameId)) return e.gameId;
  return guard(() => createGame({ eventId: e.id, opponent: e.opponent || 'Opponent', date: e.date, time: e.start, location: e.location, homeAway: e.homeAway || 'home' }));
}

export function newGameSheet() {
  const t = team();
  const todays = S.data.events.filter((e) => e.type === 'game' && !e.gameId && e.date >= today()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  const st = { opponent: '', homeAway: 'home', date: today(), time: '', location: '', innings: t.innings || 7, runLimit: t.runLimit || 0, openLast: t.openLast !== false };
  const go = async (d) => {
    if (!d.opponent?.trim()) return toast('Add the opponent name.', 'warn');
    const id = await guard(() => createGame(d));
    if (id) { closeSheet(); nav(`#/game/${id}/us`); }
  };
  openSheet({
    title: 'New game',
    body: () => html`
      ${todays.length ? html`<h4>From the schedule</h4><div class="list" style="margin-bottom:8px">${todays.map((e) => html`<button class="item" @click=${() => go({ eventId: e.id, opponent: e.opponent, date: e.date, time: e.start, location: e.location, homeAway: e.homeAway, innings: st.innings, runLimit: st.runLimit, openLast: st.openLast })}>
        <div class="grow"><b>${e.homeAway === 'away' ? '@' : 'vs'} ${e.opponent}</b><div class="small muted">${relDay(e.date)}${e.start ? `, ${fmtTime(e.start)}` : ''}</div></div>${icon.chev}</button>`)}</div><h4>Or set one up</h4>` : nothing}
      <label class="field"><span>Opponent</span><input class="in" list="opp-list2" .value=${st.opponent} @input=${(e) => { st.opponent = e.target.value; }} placeholder="e.g. Elmira Eagles"></label>
      <datalist id="opp-list2">${S.data.opponents.map((o) => html`<option value=${o.name}></option>`)}</datalist>
      <div style="margin-bottom:14px">${seg([['home', 'We’re home'], ['away', 'We’re away']], st.homeAway, (v) => { st.homeAway = v; render(); })}</div>
      <div class="grid2"><label class="field"><span>Date</span><input class="in" type="date" .value=${st.date} @input=${(e) => { st.date = e.target.value; }}></label>
      <label class="field"><span>Start</span><input class="in" type="time" .value=${st.time} @input=${(e) => { st.time = e.target.value; }}></label></div>
      <label class="field"><span>Location</span><input class="in" .value=${st.location} @input=${(e) => { st.location = e.target.value; }}></label>
      <div class="grid2"><label class="field"><span>Innings</span><select class="in" @change=${(e) => { st.innings = +e.target.value; }}>${[3, 4, 5, 6, 7, 8, 9].map((n) => html`<option ?selected=${n === st.innings}>${n}</option>`)}</select></label>
      <label class="field"><span>Max runs per inning</span><select class="in" @change=${(e) => { st.runLimit = +e.target.value; render(); }}>${[0, 3, 4, 5, 6, 7, 8, 10].map((n) => html`<option value=${n} ?selected=${n === st.runLimit}>${n ? n : 'No limit'}</option>`)}</select></label></div>
      ${st.runLimit ? html`<label class="row small" style="margin-top:-4px"><input type="checkbox" .checked=${st.openLast} @change=${(e) => { st.openLast = e.target.checked; }}> No limit in the last inning and extra innings</label>` : nothing}
      <p class="tiny muted">Defaults come from Settings. Games can always go past ${st.innings} innings; you end them yourself.</p>
    `,
    foot: () => html`<button class="btn ghost" @click=${closeSheet}>Cancel</button><button class="btn" @click=${() => go(st)}>Create game</button>`,
  });
}

function gameRow(g) {
  const { us, them, res, s } = gameResult(g);
  const live = g.status === 'live';
  const started = (g.log || []).length > 0;
  return html`<a class="item" href="#/game/${g.id}">
    <div style="width:42px;text-align:center;flex:none">
      ${g.status === 'final' ? html`<b class="display" style="font-size:24px;color:${res === 'W' ? 'var(--yes)' : res === 'L' ? 'var(--no)' : 'var(--ink-2)'}">${res}</b>` : live ? html`<span class="tag live">Live</span>` : html`<span class="muted small">${fmtDate(g.date, { month: 'short', day: 'numeric' })}</span>`}
    </div>
    ${badgeFor('them', g, 32)}<div class="grow"><b>${g.homeAway === 'away' ? '@' : 'vs'} ${g.opponent}</b>
      <div class="small muted">${fmtDate(g.date)}${live ? `, ${s.half ? 'bottom' : 'top'} ${s.inning}` : g.time && !started ? `, ${fmtTime(g.time)}` : ''}</div></div>
    ${started || g.status === 'final' ? html`<b class="display" style="font-size:24px">${us}–${them}</b>` : html`<span class="muted small">${isStaff() ? 'Set lineup' : 'Not started'}</span>`}
    ${icon.chev}</a>`;
}

export function gamesView() {
  const games = sortedGames();
  const live = games.filter((g) => g.status === 'live');
  const sched = games.filter((g) => g.status === 'scheduled').reverse();
  const fin = games.filter((g) => g.status === 'final');
  return html`
    ${appbar('Games', { actions: html`<a class="icon-btn" href="#/opponents" aria-label="Opponents" title="Opponents">${icon.users}</a>` })}
    <main class="page">
      <a class="panel row" href="#/opponents" style="text-decoration:none;color:inherit;margin-bottom:6px">${icon.users}<span class="grow"><b>Opponents</b><div class="small muted">${S.data.opponents.length} team${S.data.opponents.length === 1 ? '' : 's'}: logos, colours, rosters and saved lineups</div></span>${icon.chev}</a>
      ${live.length ? html`<div class="section-h" style="margin-top:4px"><h2><span class="slant">Live now</span></h2></div><div class="list">${live.map(gameRow)}</div>` : nothing}
      ${sched.length ? html`<div class="section-h"><h2><span class="slant">Ready to play</span></h2></div><div class="list">${sched.map(gameRow)}</div>` : nothing}
      <div class="section-h"><h2><span class="slant">Results</span></h2><span class="small muted">${fin.length} game${fin.length === 1 ? '' : 's'}</span></div>
      ${fin.length ? html`<div class="list">${fin.map(gameRow)}</div>` : html`<div class="panel empty"><h3>No results yet</h3><p>${isStaff() ? 'Create a game, set your lineup, then score it pitch by pitch.' : 'Finished games and box scores show up here.'}</p></div>`}
    </main>
    ${isStaff() ? html`<button class="fab" aria-label="New game" @click=${newGameSheet}>${icon.plus}</button>` : nothing}
    ${tabbar('games')}`;
}

export function lineScoreTable(g, s, { short = true } = {}) {
  const ls = lineScore(s);
  const nameOf = (side) => (side === 'us' ? team().abbr : abbrOf(g.opponent, oppOf(g)));
  const cols = Array.from({ length: ls.cols }, (_, i) => i);
  const live = g.status !== 'final' && !s.over;
  return html`<table class="linescore num"><thead><tr><th></th>${cols.map((i) => html`<th>${i + 1}</th>`)}<th>R</th><th>H</th><th>E</th></tr></thead>
    <tbody>${[s.away, s.home].map((side) => html`<tr><td>${badgeFor(side, g, 20)}${short ? nameOf(side) : (side === 'us' ? team().name : g.opponent)}</td>
      ${cols.map((i) => { const v = ls.rows[side][i]; const cur = live && i === s.inning - 1 && side === s.batSide; return html`<td class=${cur ? 'cur' : ''}>${v ?? ''}</td>`; })}
      <td class="rhe">${s.R[side]}</td><td class="rhe">${s.H[side]}</td><td class="rhe">${s.E[side]}</td></tr>`)}</tbody></table>`;
}
void typeLabel;
