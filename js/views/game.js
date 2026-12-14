import { html, nothing, S, render, nav, isStaff, toast, guard, openSheet, closeSheet, roster, player, pName, namer, stateOf, team, fmtDate, fmtTime } from '../state.js';
import { icon, jersey, seg } from '../ui.js';
import { fieldSVG, nearestPos, sprayDots, sprayLegend } from '../field.js';
import { POSITIONS, POS_NUM, NUM_POS, RESULTS, defaultMoves, ordinal, ipStr, batDerived, fmt3 } from '../engine.js';
import { lineScoreTable } from './games.js';
import { newId } from '../store.js';
import { noteGame, closePop, skipPop } from '../fx.js';
import { badgeFor, oppOf, oppColor, inkOn, textTone } from '../teams.js';
import { buildRecap, recapText } from '../recap.js';
import { photoButtons, rosterImportSheet } from './rosterimport.js';
import { postGameUpdate } from './chat.js';
import { repeat } from '../../vendor/lit-html/directives/repeat.js';

const BASE_LABEL = { 0: 'Out', 1: '1B', 2: '2B', 3: '3B', 4: 'Home' };
export const RUN_OPTS = [0, 3, 4, 5, 6, 7, 8, 10];

// ── writes ────────────────────────────────────────────────────────────────
async function saveLog(g, log, extra = {}) {
  const status = extra.status || (g.status === 'scheduled' && log.length ? 'live' : g.status);
  const before = stateOf(g);
  // optimistic local update so the screen responds instantly
  const ng = { ...g, log, status, updatedAt: Date.now(), ...extra };
  S.data.games = S.data.games.map((x) => (x.id === g.id ? ng : x));
  render();
  afterChecks(before, stateOf(ng), ng);
  await guard(() => S.store.put('games', g.id, { log, status, updatedAt: ng.updatedAt, ...extra }));
}
async function push(g, ev) {
  S.ui.redo[g.id] = [];
  await saveLog(g, [...(g.log || []), { ...ev, ts: Date.now(), by: S.session.name || null }]);
}
function undo(g) {
  const log = [...(g.log || [])];
  const ev = log.pop(); if (!ev) return;
  (S.ui.redo[g.id] ||= []).push(ev);
  saveLog(g, log);
  toast(`Undid: ${describeEv(ev)}`);
}
function redo(g) {
  const st = S.ui.redo[g.id] || []; const ev = st.pop(); if (!ev) return;
  saveLog(g, [...(g.log || []), ev]);
}
const describeEv = (ev) => ({ pitch: { B: 'ball', C: 'called strike', S: 'swinging strike', F: 'foul', FT: 'foul tip', X: 'ball in play', HBP: 'hit by pitch', IBB: 'intentional walk', IB: 'intentional ball' }[ev.k] || 'pitch', run: 'runner move', sub: 'substitution', def: 'defensive change', endhalf: 'end of half-inning', note: 'message' }[ev.t] || 'last action');

function afterChecks(before, after, g) {
  const t = team();
  const pid = after.pitcher;
  const pc = after.stats.pit[pid]?.NP || 0;
  const was = before.stats.pit[pid]?.NP || 0;
  const nm = namer(g).short;
  void t; void pc; void was; void nm;
  if (after.feed.slice(before.feed.length).some((f) => f.kind === 'half-end' && /^Run limit/.test(f.text))) toast('Run limit reached. Side retired.');
  if (!before.over && after.over) toast(`${after.innings} innings complete. End the game, or keep playing if there's time.`);
  chatUpdates(before, after, g);
}

// Score updates for the team chat: first pitch, after each full inning, final.
function chatUpdates(before, after, g) {
  const t = team();
  const line = (s) => `${t.name} ${s.R.us}, ${g.opponent} ${s.R.them}`;
  if (!(g.log || []).length) return;
  if (before.feed.length === 0 && after.feed.length > 0 && g.status !== 'final') {
    postGameUpdate(g, 'start', `First pitch! ${t.name} ${g.homeAway === 'away' ? 'at' : 'vs'} ${g.opponent} is under way. Follow along live in the app.`, { title: 'Game on' });
  }
  for (const f of after.feed.slice(before.feed.length)) {
    if (f.kind !== 'half-end' || f.half !== 1) continue;
    const runs = (side) => after.line[side][f.inning - 1] || 0;
    const scoredBits = ['us', 'them'].filter((sd) => runs(sd)).map((sd) => `${sd === 'us' ? 'Thunder' : g.opponent} scored ${runs(sd)}`);
    postGameUpdate(g, `inn${f.inning}`, `After ${f.inning} inning${f.inning === 1 ? '' : 's'}: ${line(after)}.${scoredBits.length ? ` ${scoredBits.join(', ')} in the ${ordinal(f.inning)}.` : ''}`, { title: `End of the ${ordinal(f.inning)}` });
  }
}

// ── page ──────────────────────────────────────────────────────────────────
export function gameView(id, tab) {
  const g = S.data.games.find((x) => x.id === id);
  if (!g) return html`<main class="night"><div class="page" style="padding:40px 20px"><h2>Game not found</h2><p class="muted">It may have been deleted.</p><a class="btn" href="#/games">Back to games</a></div></main>`;
  const s = stateOf(g);
  const staff = isStaff();
  const scoring = staff && g.status !== 'final';
  const tabs = staff
    ? [['score', g.status === 'final' ? 'Field' : 'Score', icon.diamond], ['us', 'My team', icon.users], ['them', 'Opponent', icon.users], ['plays', 'Plays', icon.list], ['box', 'Box score', icon.chart]]
    : [['score', 'Live', icon.diamond], ['plays', 'Plays', icon.list], ['box', 'Box score', icon.chart]];
  const cur = tab || (g.status === 'final' ? 'box' : staff && !(g.log || []).length ? 'us' : 'score');
  noteGame(g, s, { isScorer: scoring && cur === 'score', onField: cur === 'score', num: namer(g).num });
  const body = { score: () => scoreTab(g, s, scoring), us: () => lineupTab(g, s, 'us'), them: () => lineupTab(g, s, 'them'), plays: () => playsTab(g, s), box: () => boxTab(g, s) }[cur] || (() => nothing);
  // Daylight scheme in the opponent's colour while they bat; Thunder navy otherwise.
  const light = g.status === 'live' && (g.log || []).length > 0 && s.batSide === 'them';
  const c = oppColor(oppOf(g));
  const fit = cur === 'score' && scoring;
  return html`<div class="night ${light ? 'light' : ''} ${fit ? 'fit' : ''}" style="--opp:${c};--opp-ink:${inkOn(c)};--opp-text:${textTone(c)};${fit ? '' : 'padding-bottom:calc(var(--tabbar) + 16px)'}">
    ${scoreHeader(g, s, staff)}
    <main class="page">${body()}</main>
    <nav class="tabbar dark" aria-label="Game">${tabs.map(([k, label, ic]) => html`<a href="#/game/${g.id}/${k}" class=${cur === k ? 'on' : ''}>${ic}<span>${label}</span></a>`)}</nav>
    ${halfPopView(g)}
  </div>`;
}

function halfPopView(g) {
  const p = S.ui.halfPop;
  if (!p || p.gameId !== g.id) return nothing;
  const canUndo = isStaff() && g.status !== 'final' && (g.log || []).length === p.logLen;
  const undoBtn = canUndo ? html`<button class="btn ghost sm" style="color:#cfe0ff;border-color:#2d4c7c" @click=${(e) => { e.stopPropagation(); closePop(); undo(g); }}>${icon.undo}Undo last play</button>` : nothing;
  // keyed by id so each pop-up animates in fresh, even two in a row
  return repeat([p], (x) => x.id, (x) => html`<div class="half-pop" role="status" aria-live="polite"><div class="card ${x.kind} ${x.tone || ''}" style="--dur:${x.dur}ms" @click=${skipPop}>
    ${x.kind === 'msg' ? html`
      <h2><span class="slant">${x.title}</span></h2>
      <div class="sub">${x.sub}</div>` : html`
      <h2><span class="slant">${x.title}</span></h2>
      ${x.note ? html`<div class="note">${x.note}</div>` : nothing}
      <div class="sc">${x.score.map(([n, r, side]) => html`<div>${badgeFor(side, g, 26)}<b>${r}</b></div>`)}</div>
      <div class="line">${x.line}</div>`}
    ${undoBtn}
  </div></div>`);
}

function scoreHeader(g, s, staff) {
  const t = team();
  const name = (side) => (side === 'us' ? 'Thunder' : g.opponent);
  const sub = (side) => (side === 'us' ? t.division : (side === s.away ? 'Away' : 'Home'));
  const final = g.status === 'final';
  const dots = (n, max, cls) => Array.from({ length: max }, (_, i) => html`<i class=${i < n ? cls : ''}></i>`);
  return html`
    <div class="scorebar">
      <button class="icon-btn" aria-label="Back to games" @click=${() => nav('#/games')}>${icon.back}</button>
      ${final ? html`<div class="inn">Final${(s.half === 0 ? s.inning - 1 : s.inning) > s.innings ? html`<sup>/${s.half === 0 ? s.inning - 1 : s.inning}</sup>` : nothing}</div>`
        : (g.log || []).length ? html`<div class="inn" aria-label="${s.half ? 'Bottom' : 'Top'} of the ${ordinal(s.inning)}">
            <svg viewBox="0 0 10 10" style="transform:${s.half ? 'rotate(180deg)' : 'none'}"><path d="M5 1 9.5 9h-9z" fill="currentColor"/></svg>${s.inning}<sup>${ordinal(s.inning).replace(/\d+/, '')}</sup></div>
          <div class="count" aria-label="${s.balls} balls, ${s.strikes} strikes, ${s.outs} outs">
            <span class="c">B ${dots(s.balls, 3, 'b')}</span><span class="c">S ${dots(s.strikes, 2, 's')}</span><span class="c">O ${dots(s.outs, 2, 'o')}</span></div>`
        : html`<div class="inn" style="font-size:22px">${fmtDate(g.date, { month: 'short', day: 'numeric' })}${g.time ? html`<span class="muted" style="font-size:16px;margin-left:8px">${fmtTime(g.time)}</span>` : nothing}</div>`}
      <span class="grow"></span>
      ${g.status === 'live' ? html`<span class="tag live">Live</span>` : nothing}
      ${staff ? html`<button class="icon-btn" aria-label="Game menu" @click=${() => gameMenu(g, s)}>${icon.more}</button>` : nothing}
    </div>
    <div class="teams">
      <div class="t ${s.batSide === s.away && !final && (g.log || []).length ? 'bat' : ''}"><span class="sc">${s.R[s.away]}</span>${badgeFor(s.away, g, 28)}<span class="nm">${name(s.away)}<small>${sub(s.away)}</small></span></div>
      <div class="mid">–</div>
      <div class="t r ${s.batSide === s.home && !final && (g.log || []).length ? 'bat' : ''}"><span class="nm">${name(s.home)}<small>${sub(s.home)}</small></span>${badgeFor(s.home, g, 28)}<span class="sc">${s.R[s.home]}</span></div>
    </div>`;
}

function todayLine(s, id) {
  const b = s.stats.bat[id]; if (!b || !b.PA) return 'First at-bat today';
  const bits = [`${b.H}-for-${b.AB}`];
  for (const k of ['HR', '3B', '2B']) if (b[k]) bits.push(b[k] > 1 ? `${b[k]} ${k}` : k);
  if (b.RBI) bits.push(`${b.RBI} RBI`);
  if (b.BB) bits.push(b.BB > 1 ? `${b.BB} BB` : 'BB');
  if (b.SO) bits.push(b.SO > 1 ? `${b.SO} K` : 'K');
  return bits.join(', ');
}

// ── score / live tab ──────────────────────────────────────────────────────
function scoreTab(g, s, scoring) {
  const nm = namer(g);
  const t = team();
  const batter = s.batter; const pitcher = s.pitcher;
  const pc = pitcher ? s.stats.pit[pitcher]?.NP || 0 : 0;
  const pcCls = '';
  const final = g.status === 'final';
  const fld = s.fieldSide;
  const last = [...s.feed].reverse().find((f) => ['pa', 'run', 'note', 'def', 'sub'].includes(f.kind));
  const inPA = s.pa;
  const lineupMissing = !s.lineup[s.batSide].length;
  const canPitch = scoring && batter && pitcher && !final;
  const runners = [1, 2, 3].filter((b) => s.bases[b]).map((b) => ({ base: b, num: nm.num(s.bases[b].id), label: nm.short(s.bases[b].id), onTap: scoring ? () => runnerSheet(g, s, b) : null }));
  const k = (key, sym, label, cls = '', mirror = false) => html`<button class=${cls} ?disabled=${!canPitch} @click=${() => (key === 'X' ? bipSheet(g, s) : push(g, { t: 'pitch', k: key }))}><span class="k ${mirror ? 'mirror' : ''}">${sym}</span>${label}</button>`;

  return html`
    ${final ? nothing : html`<div class="matchup">
      <button ?disabled=${!scoring} @click=${() => batterSheet(g, s)} aria-label="Current batter">
        <span class="role">AB</span>
        ${batter ? html`<span class="who"><b>#${nm.num(batter) ?? ''} ${nm.short(batter)}</b><span>${todayLine(s, batter)}</span></span>`
          : html`<span class="set">${lineupMissing ? 'Set batting order' : 'Set batter'}</span>`}
      </button>
      <button ?disabled=${!scoring} @click=${() => pitcherSheet(g, s)} aria-label="Current pitcher">
        <span class="role">P</span>
        ${pitcher ? html`<span class="who"><b>#${nm.num(pitcher) ?? ''} ${nm.short(pitcher)}</b><span>${ipStr(s.stats.pit[pitcher]?.OUTS || 0)} IP, ${s.stats.pit[pitcher]?.SO || 0} K</span></span><span class="pc ${pcCls}" title="Pitch count">${pc}</span>`
          : html`<span class="set">Set pitcher</span>`}
      </button>
    </div>`}
    <div class="field-wrap">
      ${inPA && inPA.seq.length && !final ? html`<div class="pitch-seq" aria-label="Pitches this at-bat">${inPA.seq.map((p) => html`<i class=${p}>${p === 'C' || p === 'S' ? 'K' : p === 'HBP' ? 'H' : p}</i>`)}</div>` : nothing}
      ${fieldSVG({
        positions: (pos) => { const id = s.def[fld][pos]; return id ? { text: `${nm.num(id) ?? '?'}` } : null; },
        onPos: scoring ? (pos) => assignSheet(g, s, fld, pos, true) : null,
        runners,
        fx: true,
        hide: S.ui.fxHide?.gameId === g.id ? S.ui.fxHide.bases : null,
        batter: batter && !final ? `#${nm.num(batter) ?? ''} ${nm.short(batter)}` : '',
        crop: [0, 18, 100, 84],
        label: 'Field with fielders and base runners',
      })}
    </div>
    ${s.over && !final && !(S.ui.keepPlaying || {})[g.id] ? html`<div class="over-note">${icon.bolt}<span class="grow">${s.innings} innings done${s.R.us > s.R.them ? ', Thunder ahead' : ''}. End it, or keep playing if there's time.</span>${scoring ? html`<button class="btn ghost sm" style="color:#FFD98A;border-color:#6b5420" @click=${() => { (S.ui.keepPlaying ||= {})[g.id] = true; render(); }}>Keep playing</button><button class="btn sm" @click=${() => endGame(g)}>End game</button>` : nothing}</div>` : nothing}
    ${last ? html`<div class="last-play" aria-live="polite">${last.batter ? html`<b>${nm.short(last.batter)}</b>` : nothing}<span>${last.text}</span></div>` : html`<div class="last-play"><span>${scoring ? (lineupMissing ? 'Add both batting orders, set your fielders, then start scoring.' : 'Tap a button below to record the first pitch.') : 'Waiting for the first pitch.'}</span></div>`}
    ${scoring ? html`
      <div class="toolrow">
        <button class="tool" ?disabled=${!(g.log || []).length} @click=${() => undo(g)}>${icon.undo}Undo</button>
        <button class="tool" ?disabled=${!runners.length} @click=${() => allRunnersSheet(g, s)}>${icon.runner}Runners</button>
        <button class="tool" ?disabled=${!scoring} @click=${() => morePitchSheet(g, s)}>More</button>
        <button class="tool" ?disabled=${!(S.ui.redo[g.id] || []).length} @click=${() => redo(g)}>${icon.redo}Redo</button>
      </div>
      <div class="quick">
        ${k('B', 'B', 'Ball', 'b')}${k('C', 'K', 'Called strike', 's', true)}${k('S', 'K', 'Swing & miss', 's')}${k('F', 'F', 'Foul ball')}${k('X', icon.bat, 'Ball in play', 'x')}
      </div>
`
    : html`
      <div class="panel" style="margin:12px">${lineScoreTable(g, s)}</div>
      <div class="section-h" style="margin:16px 12px 4px"><h2><span class="slant">Latest plays</span></h2><a class="small" style="color:var(--g-accent)" href="#/game/${g.id}/plays">All plays</a></div>
      ${feedList(g, s, 6)}`}
  `;
}

// ── sheets: pitches ───────────────────────────────────────────────────────
function morePitchSheet(g, s) {
  const two = s.strikes === 2;
  const item = (sym, label, ev, note) => html`<button @click=${() => { closeSheet(); ev(); }}><span class="ico">${sym}</span><span class="grow">${label}${note ? html`<div class="tiny muted">${note}</div>` : nothing}</span></button>`;
  openSheet({
    title: 'More',
    body: () => html`${s.batter && s.pitcher ? html`<h4>Pitch</h4><div class="menu">
      ${item('P', 'Hit by pitch', () => push(g, { t: 'pitch', k: 'HBP' }))}
      ${item('IB', 'Intentional ball', () => push(g, { t: 'pitch', k: 'IB' }))}
      ${item('IBB', 'Intentional walk', () => push(g, { t: 'pitch', k: 'IBB' }), 'No pitches thrown')}
      ${item('FT', 'Foul tip caught', () => push(g, { t: 'pitch', k: 'FT' }), two ? 'Strike three' : 'Counts as a strike')}
      ${two ? item('K3', 'Dropped third strike', () => dropped3Sheet(g, s), 'Batter runs to first') : nothing}
      ${item(html`${icon.out}`, 'End half-inning', () => { if (confirm('End this half-inning now? Use this for time limits or the mercy rule.')) push(g, { t: 'endhalf', reason: 'Half-inning ended by scorer' }); })}
    </div>` : nothing}
    <h4>Game</h4>
    <div class="menu">
      ${item(html`${icon.check}`, 'End game', () => { if (confirm(`End the game at ${team().abbr} ${s.R.us}, ${g.opponent} ${s.R.them}?`)) endGame(g); }, 'Final score is saved and the recap is written')}
      ${item(html`${icon.more}`, 'More game options', () => gameMenu(g, s), 'Message, edit details, scorebook, delete')}
    </div>`,
  });
}

function dropped3Sheet(g, s) {
  const nm = namer(g);
  const st = { looking: false, moves: defaultMoves(s.bases, 'K3', s.outs) };
  openSheet({
    title: 'Dropped third strike',
    body: () => html`
      <div style="margin-bottom:12px">${seg([[false, 'Swinging'], [true, 'Looking']], st.looking, (v) => { st.looking = v; render(); })}</div>
      ${runnerRows(s, nm, st, true)}`,
    foot: () => html`<button class="btn block" @click=${() => { closeSheet(); push(g, { t: 'pitch', k: st.looking ? 'C' : 'S', d3: true, moves: st.moves }); }}>Save</button>`,
  });
}

// Runner destination rows used by several sheets
function runnerRows(s, nm, st, includeBatter, std = null) {
  const rows = [];
  if (includeBatter) rows.push({ from: 0, id: s.batter });
  for (const b of [1, 2, 3]) if (s.bases[b]) rows.push({ from: b, id: s.bases[b].id });
  const get = (from) => st.moves.find((m) => m.from === from);
  const set = (from, to) => { const m = get(from); if (m) m.to = to; else st.moves.push({ from, to }); render(); };
  return html`${rows.map((r) => {
    const cur = get(r.from)?.to ?? r.from;
    const opts = [...[1, 2, 3, 4].filter((b) => b >= Math.max(r.from, 1)), 0];
    const usual = std?.find((m) => m.from === r.from)?.to;
    const extra = std && cur !== 0 && usual != null && usual !== 0 && cur > usual;
    return html`<div class="runner-row"><div class="who">${nm.short(r.id)}<small>${r.from === 0 ? 'Batter' : `On ${BASE_LABEL[r.from]}`}${extra ? html` · <span style="color:var(--royal)">advanced on the play</span>` : ''}</small></div>
      <div class="dest" role="group">${opts.map((b) => html`<button class="${b === 0 ? 'out' : ''} ${cur === b ? 'on' : ''}" @click=${() => set(r.from, b)}>${b === r.from && b ? 'Stay' : BASE_LABEL[b]}</button>`)}</div></div>`;
  })}`;
}

// Fielder chips: show who is playing each position, so the scorer taps a player.
function fielderChip(s, nm, side, p, on, onTap) {
  const id = s.def[side][p];
  return html`<button class="fchip ${on ? 'on' : ''}" @click=${onTap}><b>${p}</b><span>${id ? `#${nm.num(id) ?? ''} ${nm.short(id)}` : 'Not set'}</span></button>`;
}
function fielderSeq(s, nm, side, seq) {
  if (!seq.length) return html`<span class="muted small">Tap the fielders in order</span>`;
  return html`${seq.map((n, i) => { const p = NUM_POS[n]; const id = s.def[side][p]; return html`${i ? html`<span class="muted">→</span>` : nothing}<span class="fseq-p"><b>${p}</b> ${id ? nm.short(id) : ''}</span>`; })}`;
}
// Sequence builder (who fielded it, who threw to whom) + error picker
function fieldingPicker(s, nm, side, st, { seqLabel = 'Who made the play?', hint = 'Tap in order: who fielded it, then who they threw to.', showSeq = true, showErr = true } = {}) {
  return html`
    ${showSeq ? html`<h4>${seqLabel}</h4><p class="tiny muted" style="margin:-4px 0 6px">${hint}</p>
      <div class="fseq">${fielderSeq(s, nm, side, st.fld)}<span class="grow"></span>
        ${st.fld.length ? html`<button class="chip sm" @click=${() => { st.fld = st.fld.slice(0, -1); render(); }}>Back</button><button class="chip sm" @click=${() => { st.fld = []; render(); }}>Clear</button>` : nothing}</div>
      <div class="fgrid">${POSITIONS.map((p) => fielderChip(s, nm, side, p, st.fld.includes(POS_NUM[p]), () => { st.fld = [...st.fld, POS_NUM[p]]; render(); }))}</div>` : nothing}
    ${showErr ? html`<h4>Error</h4>
      <div class="fgrid"><button class="fchip ${!st.err ? 'on' : ''}" @click=${() => { st.err = null; render(); }}><b>None</b><span>No error</span></button>
        ${POSITIONS.map((p) => fielderChip(s, nm, side, p, st.err === POS_NUM[p], () => { st.err = st.err === POS_NUM[p] ? null : POS_NUM[p]; render(); }))}</div>` : nothing}`;
}

const RES_GROUPS = [
  ['Hits', ['1B', '2B', '3B', 'HR']],
  ['Outs', ['GO', 'FO', 'LO', 'PO']],
  ['Other', ['FC', 'E', 'SAC', 'SF', 'DP', 'TP']],
];
const RES_SHORT = { '1B': 'Single', '2B': 'Double', '3B': 'Triple', HR: 'Homer', GO: 'Ground out', FO: 'Fly out', LO: 'Line out', PO: 'Pop out', FC: 'Fielder’s choice', E: 'Error', SAC: 'Sac bunt', SF: 'Sac fly', DP: 'Double play', TP: 'Triple play' };
const RES_CODE = { GO: 'GO', FO: 'FO', LO: 'LO', PO: 'PO', FC: 'FC', E: 'E', SAC: 'SAC', SF: 'SF', DP: 'DP', TP: 'TP', '1B': '1B', '2B': '2B', '3B': '3B', HR: 'HR' };
const TRAJ_DEF = { '1B': 'GB', '2B': 'LD', '3B': 'FB', HR: 'FB', GO: 'GB', FO: 'FB', LO: 'LD', PO: 'PU', FC: 'GB', E: 'GB', SAC: 'BU', SF: 'FB', DP: 'GB', TP: 'LD' };

function suggestFielders(res, loc) {
  const near = nearestPos(loc);
  const n = near ? POS_NUM[near] : null;
  switch (res) {
    case 'GO': return n && n !== 3 && n <= 6 ? [n, 3] : [n && n <= 6 ? n : 6, 3].filter((x, i, a) => a.indexOf(x) === i);
    case 'FO': case 'LO': case 'PO': case 'SF': return [n || 8];
    case 'E': return [n || 6];
    case 'FC': return [n && n <= 6 ? n : 6, 4];
    case 'DP': return [6, 4, 3];
    case 'TP': return [5, 4, 3];
    case 'SAC': return [1, 3];
    default: return [];
  }
}

function bipSheet(g, s) {
  const nm = namer(g);
  const st = { loc: null, res: null, traj: null, fld: [], err: null, hard: false, moves: [], inside: false };
  const pick = (res) => { st.res = res; st.traj = TRAJ_DEF[res]; st.moves = defaultMoves(s.bases, res, s.outs); st.fld = suggestFielders(res, st.loc); st.err = res === 'E' ? st.fld[0] : null; render(); };
  // On an error, the player who fielded it is charged unless the scorer picks someone else
  const fixErr = () => { if (st.res === 'E' && st.fld.length && !st.err) st.err = st.fld[st.fld.length - 1]; };
  const needsFld = () => st.res && !RESULTS[st.res]?.hit;
  const save = () => {
    if (!st.res) return toast('Pick what happened.', 'warn');
    fixErr();
    if (st.res === 'E' && !st.err) return toast('Pick who made the error.', 'warn');
    closeSheet();
    push(g, { t: 'pitch', k: 'X', play: { res: st.res, traj: st.traj, fld: st.fld.length ? st.fld : null, err: st.err, loc: st.loc, hard: st.hard || null, inside: st.inside || null, moves: st.moves } });
  };
  openSheet({
    title: 'Ball in play',
    body: () => html`
      <h4>Where did it go? <span style="font-weight:500">(tap the field)</span></h4>
      <div class="mini-field">${fieldSVG({ onTap: (loc) => { st.loc = loc; if (st.res) st.fld = suggestFielders(st.res, loc); render(); }, marker: st.loc, crop: [0, 18, 100, 82], label: 'Tap where the ball went' })}</div>
      ${RES_GROUPS.map(([label, list]) => html`<h4>${label}</h4><div class="res-grid">${list.map((r) => html`<button class="${RESULTS[r].hit ? 'hit' : ''} ${st.res === r ? 'on' : ''}" @click=${() => pick(r)}><b>${RES_CODE[r]}</b><span>${RES_SHORT[r]}</span></button>`)}</div>`)}
      ${st.res && (s.bases[1] || s.bases[2] || s.bases[3] || RESULTS[st.res]?.hit) ? html`
        <h4>Where did the runners end up?</h4>
        <p class="tiny muted" style="margin:-4px 0 6px">Tap a base to move a runner further. Extra bases count as advanced on the play, with no error charged.</p>
        ${runnerRows(s, nm, st, true, defaultMoves(s.bases, st.res, s.outs))}` : nothing}
      ${st.res ? html`
        <h4>Type of hit</h4>
        <div class="chips">${[['GB', 'Ground ball'], ['LD', 'Line drive'], ['FB', 'Fly ball'], ['PU', 'Pop up'], ['BU', 'Bunt']].map(([k, l]) => html`<button class="chip sm ${st.traj === k ? 'on' : ''}" @click=${() => { st.traj = k; render(); }}>${l}</button>`)}
          <button class="chip sm ${st.hard ? 'on' : ''}" @click=${() => { st.hard = !st.hard; render(); }}>Hard hit</button>
          ${st.res === 'HR' ? html`<button class="chip sm ${st.inside ? 'on' : ''}" @click=${() => { st.inside = !st.inside; render(); }}>Inside the park</button>` : nothing}</div>
        ${fieldingPicker(s, nm, s.fieldSide, st, {
          showSeq: needsFld(),
          seqLabel: st.res === 'E' ? 'Who fielded it?' : 'Who made the out?',
          hint: ['FO', 'LO', 'PO', 'SF'].includes(st.res) ? 'Tap the player who caught it.' : 'Tap in order: who fielded it, then who they threw to. The last player gets the putout.',
        })}
      ` : nothing}`,
    foot: () => html`<button class="btn ghost" @click=${closeSheet}>Cancel</button><button class="btn" ?disabled=${!st.res} @click=${save}>Save play</button>`,
  });
}

// ── sheets: runners ───────────────────────────────────────────────────────
function runnerSheet(g, s, base) {
  const nm = namer(g);
  const r = s.bases[base];
  const st = { to: Math.min(base + 1, 4), err: 2 };
  const go = (kind, to, extra = {}) => { closeSheet(); push(g, { t: 'run', kind, moves: [{ from: base, to }], ...extra }); };
  const item = (sym, label, fn, note) => html`<button @click=${fn}><span class="ico">${sym}</span><span class="grow">${label}${note ? html`<div class="tiny muted">${note}</div>` : nothing}</span></button>`;
  openSheet({
    title: `${nm.short(r.id)} on ${BASE_LABEL[base]}`,
    body: () => html`
      <h4>Advances to</h4>
      <div class="dest" style="margin-bottom:6px">${[2, 3, 4].filter((b) => b > base).map((b) => html`<button class=${st.to === b ? 'on' : ''} @click=${() => { st.to = b; render(); }}>${BASE_LABEL[b]}</button>`)}</div>
      <div class="menu">
        ${item('SB', 'Stolen base', () => go('SB', st.to))}
        ${item('WP', 'Wild pitch', () => go('WP', st.to))}
        ${item('PB', 'Passed ball', () => go('PB', st.to))}
        ${item('IL', 'Illegal pitch', () => go('BK', st.to))}
        ${item('E', 'Error', () => runnerFieldSheet(g, s, base, 'E', st.to), 'Pick who made the error')}
        ${item('DI', 'Defensive indifference', () => go('DI', st.to))}
        ${item('ADV', 'Advanced on the play', () => go('ADV', st.to), 'Took the extra base on a throw or a play elsewhere, no error')}
      </div>
      <h4>Out</h4>
      <div class="menu">
        ${item('CS', 'Caught stealing', () => runnerFieldSheet(g, s, base, 'CS', 0), 'Pick who threw and who tagged')}
        ${item('PK', 'Picked off', () => runnerFieldSheet(g, s, base, 'PK', 0), 'Pick who threw and who tagged')}
        ${item('OUT', 'Out on the bases', () => runnerFieldSheet(g, s, base, 'OUT', 0), 'Thrown or tagged out, passed a runner, missed base')}
      </div>
      <h4>Substitute</h4>
      <div class="menu">${item(html`${icon.swap}`, 'Pinch runner', () => subSheet(g, s, s.batSide, s.lineup[s.batSide].indexOf(r.id), true))}</div>
    `,
  });
}

// Outs and errors on the bases: who threw, who tagged, or who made the error
function runnerFieldSheet(g, s, base, kind, to) {
  const nm = namer(g);
  const side = s.fieldSide;
  const r = s.bases[base];
  const cover = [0, 4, 6, 5, 2][Math.min(base + 1, 4)]; // usual fielder covering the next base
  const suggest = { CS: base === 3 ? [1, 2] : [2, cover], PK: [1, [3, 4, 5][base - 1] || 3], OUT: [] }[kind] || [];
  const st = { fld: kind === 'E' ? [] : suggest, err: null };
  const title = { CS: 'Caught stealing', PK: 'Picked off', OUT: 'Out on the bases', E: 'Error' }[kind];
  openSheet({
    title,
    body: () => html`<p class="muted small" style="margin-top:0">${nm.full(r.id)} ${kind === 'E' ? `to ${BASE_LABEL[to]} on an error.` : `out, from ${BASE_LABEL[base]}.`}</p>
      ${fieldingPicker(s, nm, side, st, kind === 'E'
        ? { showSeq: false }
        : { showErr: false, seqLabel: 'Who made the out?', hint: 'Tap in order: who threw it, then who made the tag. Skip if nobody touched the ball.' })}`,
    foot: () => html`<button class="btn ghost" @click=${closeSheet}>Cancel</button><button class="btn" @click=${() => {
      if (kind === 'E' && !st.err) return toast('Pick who made the error.', 'warn');
      closeSheet();
      push(g, { t: 'run', kind, moves: [{ from: base, to }], fld: st.fld.length ? st.fld : null, err: st.err });
    }}>Save</button>`,
  });
}

function allRunnersSheet(g, s) {
  const nm = namer(g);
  const st = { moves: [1, 2, 3].filter((b) => s.bases[b]).map((b) => ({ from: b, to: Math.min(b + 1, 4) })), kind: 'WP', err: 2 };
  openSheet({
    title: 'Move runners',
    body: () => html`
      <h4>Why</h4>
      <div class="chips">${[['WP', 'Wild pitch'], ['PB', 'Passed ball'], ['BK', 'Illegal pitch'], ['SB', 'Double steal'], ['E', 'Error'], ['ADV', 'Other']].map(([k, l]) => html`<button class="chip sm ${st.kind === k ? 'on' : ''}" @click=${() => { st.kind = k; render(); }}>${l}</button>`)}</div>
      ${st.kind === 'E' ? fieldingPicker(s, nm, s.fieldSide, st, { showSeq: false }) : nothing}
      <h4>Runners</h4>${runnerRows(s, nm, st, false)}`,
    foot: () => html`<button class="btn block" @click=${() => { closeSheet(); push(g, { t: 'run', kind: st.kind, moves: st.moves.filter((m) => m.to !== m.from), err: st.kind === 'E' ? st.err : null }); }}>Save</button>`,
  });
}

// ── sheets: people ────────────────────────────────────────────────────────
function sidePool(g, side) {
  if (side === 'us') return roster().map((p) => p.id);
  return (g.oppRoster || []).map((o) => o.id);
}

function batterSheet(g, s) {
  const side = s.batSide;
  if (!s.lineup[side].length) { nav(`#/game/${g.id}/${side}`); return; }
  const nm = namer(g);
  const idx = s.idx[side] % s.lineup[side].length;
  openSheet({
    title: 'At bat',
    body: () => html`
      <div class="list">${s.lineup[side].map((id, i) => html`<div class="item ${i === idx ? '' : ''}" style=${i === idx ? 'background:#EAF2FF' : ''}>
        <b class="display" style="width:20px">${i + 1}</b>${jersey(nm.num(id), side === 'us' ? '' : 'opp')}<span class="grow"><b>${nm.full(id)}</b><div class="tiny muted">${todayLine(s, id)}</div></span>
        ${i === idx ? html`<span class="tag game">Up now</span>` : nothing}</div>`)}</div>
      <button class="btn ghost block" style="margin-top:12px" @click=${() => subSheet(g, s, side, idx, false)}>${icon.swap}Pinch hitter for ${nm.short(s.lineup[side][idx])}</button>`,
  });
}

function subSheet(g, s, side, slot, runner) {
  if (slot < 0) return toast('That runner isn’t in the batting order.', 'warn');
  const nm = namer(g);
  const inLineup = new Set(s.lineup[side]);
  const bench = sidePool(g, side).filter((id) => !inLineup.has(id));
  openSheet({
    title: runner ? 'Pinch runner' : 'Pinch hitter',
    body: () => html`<p class="muted" style="margin-top:0">Replaces ${nm.full(s.lineup[side][slot])} in the batting order${runner ? ' and on the bases' : ''}. They take over that player's fielding position too.</p>
      ${bench.length ? html`<div class="list">${bench.map((id) => html`<button class="item" @click=${() => { closeSheet(); push(g, { t: 'sub', side, slot, id, runner }); }}>${jersey(nm.num(id), side === 'us' ? '' : 'opp')}<b class="grow">${nm.full(id)}</b>${icon.chev}</button>`)}</div>`
        : html`<div class="empty">Everyone on the roster is already in the batting order.${side === 'them' ? ' Add more players on the Opponent tab.' : ''}</div>`}`,
  });
}

function pitcherSheet(g, s) {
  const side = s.fieldSide;
  assignSheet(g, s, side, 'P', true);
}

function applyAssign(def, pos, id) {
  const map = { ...def };
  const prevPos = Object.keys(map).find((p) => map[p] === id);
  const displaced = map[pos];
  if (prevPos) { if (displaced) map[prevPos] = displaced; else delete map[prevPos]; }
  if (id) map[pos] = id; else delete map[pos];
  return map;
}

function assignSheet(g, s, side, pos, live) {
  const nm = namer(g);
  const started = (g.log || []).length > 0;
  const def = started ? s.def[side] : (g.defense?.[side] || {});
  const lineupSet = new Set(started ? s.lineup[side] : (g.lineups?.[side] || []));
  const pool = sidePool(g, side);
  const sorted = [...pool.filter((id) => lineupSet.has(id)), ...pool.filter((id) => !lineupSet.has(id))];
  const posOf = (id) => Object.keys(def).find((p) => def[p] === id);
  const choose = async (id) => {
    closeSheet();
    const map = applyAssign(def, pos, id);
    if (started) await push(g, { t: 'def', side, map });
    else {
      await guard(() => S.store.put('games', g.id, { defense: { ...(g.defense || {}), [side]: map } }));
      if (side === 'them') saveOppLineup(g, g.lineups?.them || [], map);
    }
  };
  openSheet({
    title: pos === 'P' ? 'Pitcher' : `Who's at ${pos}?`,
    body: () => html`
      ${started && live ? html`<p class="muted small" style="margin-top:0">Changes are recorded in the play-by-play. If the player is already in the field, the two swap positions.</p>` : nothing}
      ${sorted.length ? html`<div class="list">${sorted.map((id) => { const p = posOf(id); const pc = s.stats.pit[id]?.NP; return html`<button class="item" @click=${() => choose(id)}>
        ${jersey(nm.num(id), def[pos] === id ? '' : 'light')}<span class="grow"><b>${nm.full(id)}</b><div class="tiny muted">${lineupSet.has(id) ? 'In batting order' : 'Bench'}${p ? `, playing ${p}` : ''}${pc ? `, ${pc} pitches today` : ''}${side === 'us' && player(id)?.positions?.length ? `, plays ${player(id).positions.join('/')}` : ''}</div></span>
        ${def[pos] === id ? icon.check : nothing}</button>`; })}</div>`
        : html`<div class="empty">${side === 'us' ? 'Add players on the Team tab first.' : html`Add the opponent's players on the <a href="#/game/${g.id}/them" @click=${closeSheet}>Opponent tab</a>.`}</div>`}
      ${def[pos] && !started ? html`<button class="btn ghost block" style="margin-top:12px" @click=${() => choose(null)}>Clear ${pos}</button>` : nothing}`,
  });
}

// ── game menu ─────────────────────────────────────────────────────────────
function endGame(g) {
  saveLog(g, g.log || [], { status: 'final' });
  try {
    const r = buildRecap({ ...g, status: 'final' }, stateOf(g));
    postGameUpdate(g, 'final', `${r.headline}. ${r.story[0]}`, { title: 'Final', link: 'box' });
  } catch (e) { console.warn(e); }
  toast('Game final. Your recap is ready.');
  nav(`#/game/${g.id}/box`);
}
function gameMenu(g, s) {
  const item = (ic, label, fn, cls = '') => html`<button class=${cls} @click=${() => { closeSheet(); fn(); }}><span class="ico">${ic}</span><span class="grow">${label}</span></button>`;
  openSheet({
    title: 'Game',
    body: () => html`<div class="menu">
      ${item(icon.msg, 'Post a message to the play-by-play', () => noteSheet(g))}
      ${item(icon.edit, 'Edit game details', () => editGameSheet(g))}
      ${g.status !== 'final' ? item(icon.check, 'End game now', () => { if (confirm(`End the game at ${team().abbr} ${s.R.us}, ${g.opponent} ${s.R.them}?`)) endGame(g); })
        : item(icon.undo, 'Reopen game for scoring', () => saveLog(g, g.log || [], { status: 'live' }))}
      ${item(icon.print, 'Print scorebook', () => { nav(`#/game/${g.id}/box`); setTimeout(() => window.print(), 400); })}
      ${item(icon.trash, 'Delete game', async () => {
        if (!confirm(`Delete the game vs ${g.opponent} and all of its plays? This can't be undone.`)) return;
        const ops = [{ col: 'games', id: g.id, remove: true }];
        if (g.eventId && S.data.events.some((e) => e.id === g.eventId)) ops.push({ col: 'events', id: g.eventId, data: { gameId: null } });
        await guard(() => S.store.batch(ops), 'Game deleted'); nav('#/games');
      }, 'accent')}
    </div>`,
  });
}
function noteSheet(g) {
  const st = { text: '' };
  openSheet({
    title: 'Post message',
    body: () => html`<label class="field"><span>Shows in the play-by-play, and as a notification for people with game alerts on</span><textarea class="in" rows="3" .value=${st.text} @input=${(e) => { st.text = e.target.value; }} placeholder="e.g. Rain delay, resuming in 20 minutes"></textarea></label>`,
    foot: () => html`<button class="btn block" @click=${() => {
      if (!st.text.trim()) return; closeSheet();
      const at = Date.now();
      push(g, { t: 'note', text: st.text.trim() });
      postGameUpdate(g, `note${at}`, st.text.trim(), { title: 'Message from the game', force: true });
    }}>Post</button>`,
  });
}
function editGameSheet(g) {
  const started = (g.log || []).length > 0;
  const st = { opponent: g.opponent, date: g.date, time: g.time || '', location: g.location || '', homeAway: g.homeAway, innings: g.innings || 7, runLimit: g.runLimit || 0, openLast: g.openLast !== false };
  openSheet({
    title: 'Game details',
    body: () => html`
      <label class="field"><span>Opponent</span><input class="in" .value=${st.opponent} @input=${(e) => { st.opponent = e.target.value; }}></label>
      ${started ? html`<p class="tiny muted">Home and away can’t change once scoring has started.</p>` : html`<div style="margin-bottom:14px">${seg([['home', 'We’re home'], ['away', 'We’re away']], st.homeAway, (v) => { st.homeAway = v; render(); })}</div>`}
      <div class="grid2"><label class="field"><span>Date</span><input class="in" type="date" .value=${st.date} @input=${(e) => { st.date = e.target.value; }}></label>
      <label class="field"><span>Start</span><input class="in" type="time" .value=${st.time} @input=${(e) => { st.time = e.target.value; }}></label></div>
      <label class="field"><span>Location</span><input class="in" .value=${st.location} @input=${(e) => { st.location = e.target.value; }}></label>
      <div class="grid2"><label class="field"><span>Innings</span><select class="in" @change=${(e) => { st.innings = +e.target.value; }}>${[3, 4, 5, 6, 7, 8, 9].map((n) => html`<option ?selected=${n === st.innings}>${n}</option>`)}</select></label>
      <label class="field"><span>Max runs per inning</span><select class="in" @change=${(e) => { st.runLimit = +e.target.value; render(); }}>${RUN_OPTS.map((n) => html`<option value=${n} ?selected=${n === st.runLimit}>${n || 'No limit'}</option>`)}</select></label></div>
      ${st.runLimit ? html`<label class="row small" style="margin-top:-4px"><input type="checkbox" .checked=${st.openLast !== false} @change=${(e) => { st.openLast = e.target.checked; }}> No limit in the last inning and extra innings</label>` : nothing}`,
    foot: () => html`<button class="btn block" @click=${async () => { closeSheet(); await guard(() => S.store.put('games', g.id, { ...st, opponent: st.opponent.trim() || g.opponent }), 'Game updated'); }}>Save</button>`,
  });
}

// ── lineup tabs ───────────────────────────────────────────────────────────
function lineupTab(g, s, side) {
  const staff = isStaff();
  const nm = namer(g);
  const started = (g.log || []).length > 0;
  const order = started ? s.lineup[side] : (g.lineups?.[side] || []);
  const def = started ? s.def[side] : (g.defense?.[side] || {});
  const posOf = (id) => Object.keys(def).find((p) => def[p] === id);
  const pool = sidePool(g, side);
  const bench = pool.filter((id) => !order.includes(id));
  const nowIdx = started && s.batSide === side && order.length ? s.idx[side] % order.length : -1;
  const setOrder = async (next) => {
    await guard(() => S.store.put('games', g.id, { lineups: { ...(g.lineups || {}), [side]: next } }));
    if (side === 'them') saveOppLineup(g, next, g.defense?.them || {});
  };
  const move = (i, d) => { const n = [...order]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; setOrder(n); };
  const missing = POSITIONS.filter((p) => !def[p]);
  const title = side === 'us' ? team().name : g.opponent;

  return html`
    <div style="padding:14px 12px 0">
      <h2 style="font-size:24px"><span class="slant">${title}</span></h2>
      <p class="muted small" style="margin:4px 0 0">${started ? 'Game in progress. Use substitutions and position changes; they’re recorded in the play-by-play.' : 'Set the batting order and tap a position on the field to put a player there.'}</p>
    </div>
    ${side === 'them' && staff ? oppRosterTools(g) : nothing}
    <div class="section-h" style="margin:16px 12px 8px"><h2><span class="slant">Defense</span></h2><span class="small muted">${missing.length ? `${missing.length} open` : 'All set'}</span></div>
    <div class="field-wrap" style="margin:0 12px;border-radius:14px;overflow:hidden">
      ${fieldSVG({ positions: (pos) => { const id = def[pos]; return id ? { text: `${nm.num(id) ?? '?'} ${nm.short(id).split(' ').pop().slice(0, 7)}`, wide: true } : null; }, onPos: staff ? (pos) => assignSheet(g, s, side, pos, started) : null, crop: [0, 18, 100, 84], label: 'Defensive positions' })}
    </div>
    <div class="section-h" style="margin:18px 12px 8px"><h2><span class="slant">Batting order</span></h2><span class="small muted">${order.length} batting</span></div>
    <div class="list" style="margin:0 12px">
      ${order.length ? order.map((id, i) => html`<div class="lu-row ${i === nowIdx ? 'now' : ''}">
        <span class="ord">${i + 1}</span>${jersey(nm.num(id), side === 'us' ? '' : 'opp')}<span class="nm">${nm.full(id)}</span><span class="pos">${posOf(id) || ''}</span>
        ${staff && !started ? html`<button class="icon-btn dim" aria-label="Move up" @click=${() => move(i, -1)}>${icon.up}</button><button class="icon-btn dim" aria-label="Move down" @click=${() => move(i, 1)}>${icon.down}</button><button class="icon-btn dim" aria-label="Remove from lineup" @click=${() => setOrder(order.filter((x) => x !== id))}>${icon.x}</button>` : nothing}
        ${staff && started ? html`<button class="icon-btn dim" aria-label="Substitute" @click=${() => subSheet(g, s, side, i, false)}>${icon.swap}</button>` : nothing}
      </div>`) : html`<div class="empty">No batting order yet.${staff ? ' Add players from the list below.' : ''}</div>`}
    </div>
    ${staff && !started && bench.length ? html`
      <div class="section-h" style="margin:18px 12px 8px"><h2><span class="slant">Not batting</span></h2>${bench.length > 1 ? html`<button class="btn ghost sm" @click=${() => setOrder([...order, ...bench])}>Add all</button>` : nothing}</div>
      <div class="list" style="margin:0 12px">${bench.map((id) => html`<button class="item" @click=${() => setOrder([...order, id])}>${jersey(nm.num(id), side === 'us' ? '' : 'opp')}<span class="grow" style="font-weight:600">${nm.full(id)}</span><span class="chip sm">${icon.plus} Add</span></button>`)}</div>` : nothing}
    ${staff && !started && order.length && !missing.length ? html`<div style="padding:16px 12px"><a class="btn block" href="#/game/${g.id}/score">Lineups set. Go to scoring</a></div>` : nothing}
  `;
}

function oppRosterTools(g) {
  const st = (S.ui.view.opp ||= { name: '', number: '' });
  const saveRoster = async (list, alsoLineup) => {
    const patch = { oppRoster: list };
    const order = alsoLineup ? [...(g.lineups?.them || []), ...alsoLineup] : null;
    if (order) patch.lineups = { ...(g.lineups || {}), them: order };
    await guard(() => S.store.batch([
      { col: 'games', id: g.id, data: patch },
      ...(g.opponentId ? [{ col: 'opponents', id: g.opponentId, data: { name: g.opponent, players: list, ...(order ? { lineup: { order, def: g.defense?.them || {} } } : {}) } }] : []),
    ]));
  };
  const add = async () => {
    if (!st.name.trim() && !st.number) return toast('Add a name or number.', 'warn');
    const p = { id: `o_${newId()}`, name: st.name.trim() || `#${st.number}`, number: st.number ? +st.number : null };
    st.name = ''; st.number = '';
    await saveRoster([...(g.oppRoster || []), p], (g.log || []).length ? null : [p.id]);
  };
  const quick = async () => {
    const n = (g.oppRoster || []).filter((p) => /^Batter \d+$/.test(p.name)).length;
    const ps = Array.from({ length: 9 }, (_, i) => ({ id: `o_${newId()}`, name: `Batter ${n + i + 1}`, number: null }));
    await saveRoster([...(g.oppRoster || []), ...ps], (g.log || []).length ? null : ps.map((p) => p.id));
  };
  const rename = (p) => {
    const name = prompt('Player name', p.name); if (name == null) return;
    const number = prompt('Jersey number', p.number ?? ''); if (number == null) return;
    saveRoster((g.oppRoster || []).map((x) => (x.id === p.id ? { ...x, name: name.trim() || x.name, number: number === '' ? null : +number } : x)));
  };
  return html`<div class="panel" style="margin:14px 12px 0">
    <h3 style="margin-bottom:10px">Add opponent players</h3>
    <div class="row"><input class="in" style="width:76px;flex:none" inputmode="numeric" placeholder="#" .value=${st.number} @input=${(e) => { st.number = e.target.value.replace(/\D/g, ''); }}>
      <input class="in grow" placeholder="Name (optional)" .value=${st.name} @input=${(e) => { st.name = e.target.value; }} @keydown=${(e) => { if (e.key === 'Enter') add(); }}>
      <button class="btn" aria-label="Add player" @click=${add}>${icon.plus}</button></div>
    <div style="margin-top:12px">${photoButtons((f) => photoImportSheet(g, f), { takeLabel: 'Photo of roster', chooseLabel: 'Choose image' })}</div>
    <div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="btn ghost sm" @click=${quick}>Add 9 unnamed batters</button>
    <span class="tiny muted grow">Don’t know their names? Start with placeholders and rename later. Rosters are saved for the next time you play them.</span></div>
    ${(g.oppRoster || []).length ? html`<div class="chips" style="margin-top:12px">${g.oppRoster.map((p) => html`<button class="chip sm opp-p" @click=${() => rename(p)}>${p.number != null ? `#${p.number} ` : ''}${p.name}</button>`)}</div><p class="tiny muted" style="margin:6px 0 0">Tap a player to rename them.</p>` : nothing}
  </div>`;
}

// ── import opponent roster from a photo ───────────────────────────────────
function saveOppLineup(g, order, def) {
  if (!g.opponentId || (g.log || []).length) return;
  S.store.put('opponents', g.opponentId, { lineup: { order, def } }).catch(() => {});
}
function photoImportSheet(g, file) {
  const started = (g.log || []).length > 0;
  rosterImportSheet(file, {
    current: g.oppRoster || [],
    canOrder: !started,
    note: started ? 'The game has started, so new players are added to the roster for substitutions. Players whose number is already listed get their name updated.' : '',
    apply: async ({ roster, ids, rows, asOrder, setDef }) => {
      const patch = { oppRoster: roster };
      let lineup = null;
      if (!started) {
        const keepIds = new Set(roster.map((p) => p.id));
        const prevOrder = (g.lineups?.them || []).filter((id) => keepIds.has(id) && !ids.includes(id));
        const order = asOrder ? [...ids, ...prevOrder] : [...prevOrder, ...ids];
        const def = Object.fromEntries(Object.entries(g.defense?.them || {}).filter(([, id]) => keepIds.has(id)));
        if (setDef) rows.forEach((r, i) => { if (r.pos) def[r.pos] = ids[i]; });
        patch.lineups = { ...(g.lineups || {}), them: order };
        patch.defense = { ...(g.defense || {}), them: def };
        lineup = { order, def };
      }
      await S.store.batch([
        { col: 'games', id: g.id, data: patch },
        ...(g.opponentId ? [{ col: 'opponents', id: g.opponentId, data: { name: g.opponent, players: roster, ...(lineup ? { lineup } : {}) } }] : []),
      ]);
    },
  });
}

// ── plays tab ─────────────────────────────────────────────────────────────
const resBadge = (f) => {
  if (f.kind === 'note') return ['note', icon.msg];
  if (f.kind === 'sub' || f.kind === 'def') return ['', icon.swap];
  if (f.kind === 'run') return [f.runs ? 'run' : '', icon.runner];
  const r = f.result;
  return [['1B', '2B', '3B', 'HR'].includes(r) ? 'hit' : f.runs ? 'run' : '', r === 'KL' ? html`<span style="display:inline-block;transform:scaleX(-1)">K</span>` : r];
};
export function feedList(g, s, limit = 0) {
  const nm = namer(g);
  const items = s.feed.filter((f) => f.kind !== 'half-end');
  const list = [...items].reverse().slice(0, limit || undefined);
  if (!list.length) return html`<div class="empty">No plays yet.</div>`;
  let lastKey = null;
  const t = team();
  return html`${list.map((f) => {
    const key = `${f.inning}-${f.half}`;
    const header = !limit && key !== lastKey;
    lastKey = key;
    const [cls, sym] = resBadge(f);
    const battingName = f.side === 'us' ? t.name : g.opponent;
    return html`${header ? html`<div class="feed-half">${f.half ? 'Bottom' : 'Top'} ${ordinal(f.inning)}<span>${battingName} batting</span></div>` : nothing}
      <div class="play"><span class="res ${cls}">${sym}</span><div class="body">
        ${f.batter ? html`<b>${nm.full(f.batter)}</b>` : f.kind === 'note' ? html`<b>Message</b>` : nothing}
        <p>${f.text}</p>
        ${f.seq?.length ? html`<div class="seq" aria-label="Pitches">${f.seq.map((p) => html`<i class=${p}>${p === 'C' ? 'K' : p === 'S' ? 'K' : p === 'HBP' ? 'H' : p}</i>`)}</div>` : nothing}
      </div><span class="score num">${f.score.us}–${f.score.them}</span></div>`;
  })}`;
}

function playsTab(g, s) {
  return html`
    <div class="panel" style="margin:12px;padding:8px 0">${lineScoreTable(g, s)}</div>
    <div class="row no-print" style="padding:0 12px;gap:10px">
      <button class="btn ghost grow" @click=${() => { nav(`#/game/${g.id}/box`); setTimeout(() => window.print(), 400); }}>${icon.print}Scorebook</button>
      ${isStaff() ? html`<button class="btn grow" @click=${() => noteSheet(g)}>${icon.msg}Post message</button>` : nothing}
    </div>
    ${feedList(g, s)}`;
}

// ── recap ─────────────────────────────────────────────────────────────────
function recapView(g, s) {
  const r = buildRecap(g, s);
  const share = async () => {
    const text = recapText(g, r);
    if (navigator.share) { try { await navigator.share({ title: r.headline, text }); return; } catch { /* cancelled */ } }
    try { await navigator.clipboard.writeText(text); toast('Recap copied. Paste it into your team chat.'); } catch { prompt('Copy the recap:', text); }
  };
  return html`<section class="panel recap" aria-label="Game recap">
    <div class="head"><span class="grow"><span class="tag ${r.res === 'W' ? 'practice' : r.res === 'L' ? 'live' : ''}" style=${r.res === 'L' ? 'background:var(--no)' : ''}>${{ W: 'Win', L: 'Loss', T: 'Tie' }[r.res]}</span>
      <h2 style="margin-top:8px"><span class="slant">${r.headline}</span></h2></span></div>
    <div class="story">${r.story.map((p) => html`<p>${p}</p>`)}</div>
    ${r.pog ? html`<div class="pog">${jersey(namer(g).num(r.pog.id))}<div><div class="lab">Player of the game</div><b>${r.pog.name}</b><div class="small muted">${r.pog.line}</div></div></div>` : nothing}
    ${r.keyPlays.length ? html`<h3>Key plays</h3>${r.keyPlays.map((k) => html`<div class="kp"><span class="inn">${k.inning}</span><div class="grow">
      <b>${k.who || (k.side === 'us' ? team().name : g.opponent)}</b>${k.tag ? html`<span class="tg">${k.tag}</span>` : nothing}<p>${k.text}</p></div><span class="score num muted">${k.score}</span></div>`)}` : nothing}
    ${r.innings.length ? html`<h3>Big innings</h3>${r.innings.map((i) => html`<div class="kp"><span class="inn">${i.label.split(' ')[0]}</span><div class="grow"><b>${i.side === 'us' ? team().name : g.opponent}: ${i.runs} run${i.runs === 1 ? '' : 's'}</b>${i.how.length ? html`<p>${i.how.join('; ')}</p>` : nothing}</div></div>`)}` : nothing}
    ${r.standouts.length ? html`<h3>Standouts</h3>${r.standouts.map((p) => html`<div class="kp"><div class="grow"><b>${p.name}</b><p>${p.line}</p></div></div>`)}` : nothing}
    <button class="btn ghost block no-print" style="margin-top:14px" @click=${share}>${icon.share}Share recap</button>
  </section>`;
}

// ── box score tab ─────────────────────────────────────────────────────────
function boxTab(g, s) {
  const nm = namer(g);
  const t = team();
  const sides = [s.away, s.home];
  const battersFor = (side) => {
    const ids = [...(g.lineups?.[side] || [])];
    for (const f of s.feed) if (f.kind === 'pa' && f.side === side && !ids.includes(f.batter)) ids.push(f.batter);
    for (const id of s.lineup[side]) if (!ids.includes(id)) ids.push(id);
    return ids.filter((id) => s.stats.bat[id]);
  };
  const batTable = (side) => {
    const ids = battersFor(side);
    const tot = { AB: 0, R: 0, H: 0, RBI: 0, BB: 0, SO: 0 };
    ids.forEach((id) => { for (const k in tot) tot[k] += s.stats.bat[id][k]; });
    const notes = [['2B', 'Doubles'], ['3B', 'Triples'], ['HR', 'Home runs'], ['SB', 'Stolen bases'], ['HBP', 'Hit by pitch'], ['SF', 'Sac flies'], ['SAC', 'Sac bunts']]
      .map(([k, label]) => { const who = ids.filter((id) => s.stats.bat[id][k]); return who.length ? html`<div><b>${label}:</b> ${who.map((id) => `${nm.short(id)}${s.stats.bat[id][k] > 1 ? ` ${s.stats.bat[id][k]}` : ''}`).join(', ')}</div>` : null; }).filter(Boolean);
    const def = s.def[side];
    const posOf = (id) => Object.keys(def).find((p) => def[p] === id) || '';
    return html`<div class="table-wrap"><table class="stats"><thead><tr><th>${side === 'us' ? t.name : g.opponent}</th><th>AB</th><th>R</th><th>H</th><th>RBI</th><th>BB</th><th>SO</th><th>AVG</th></tr></thead>
      <tbody>${ids.map((id) => { const b = s.stats.bat[id]; return html`<tr><td>${nm.short(id)} <span class="muted tiny">${posOf(id)}</span></td><td>${b.AB}</td><td>${b.R}</td><td>${b.H}</td><td>${b.RBI}</td><td>${b.BB}</td><td>${b.SO}</td><td>${fmt3(batDerived(b).AVG)}</td></tr>`; })}
      <tr class="total"><td>Team</td><td>${tot.AB}</td><td>${tot.R}</td><td>${tot.H}</td><td>${tot.RBI}</td><td>${tot.BB}</td><td>${tot.SO}</td><td></td></tr></tbody></table></div>
      ${notes.length ? html`<div class="small muted" style="padding:8px 4px 0">${notes}</div>` : nothing}<div class="small muted" style="padding:4px 4px 0">LOB: ${s.LOB[side]}</div>`;
  };
  const pitTable = (side) => {
    const ids = s.pitchers[side];
    if (!ids.length) return nothing;
    return html`<div class="table-wrap" style="margin-top:10px"><table class="stats"><thead><tr><th>Pitching</th><th>IP</th><th>H</th><th>R</th><th>ER</th><th>BB</th><th>SO</th><th>HR</th><th>Pitches</th><th>Strikes</th></tr></thead>
      <tbody>${ids.map((id) => { const p = s.stats.pit[id]; return html`<tr><td>${nm.short(id)}</td><td>${ipStr(p.OUTS)}</td><td>${p.H}</td><td>${p.R}</td><td>${p.ER}</td><td>${p.BB}</td><td>${p.SO}</td><td>${p.HR}</td><td>${p.NP}</td><td>${p.S}</td></tr>`; })}</tbody></table></div>`;
  };
  const fldTable = (side) => {
    const ids = Object.keys(s.stats.fld).filter((id) => (side === 'us' ? !!player(id) : !player(id)));
    const rows = ids.map((id) => ({ id, f: s.stats.fld[id] })).filter(({ f }) => f.PO + f.A + f.E + f.DP + f.PB);
    if (!rows.length) return nothing;
    const pos = (id) => { const p = []; for (const sd of [s.def[side], g.defense?.[side] || {}]) for (const [k, v] of Object.entries(sd)) if (v === id && !p.includes(k)) p.push(k); return p.join('/'); };
    return html`<div class="table-wrap" style="margin-top:10px"><table class="stats"><thead><tr><th>Fielding</th><th>PO</th><th>A</th><th>E</th><th>DP</th>${side === 'us' ? html`<th>PB</th><th>CS</th>` : nothing}</tr></thead>
      <tbody>${rows.sort((a, b) => (b.f.PO + b.f.A) - (a.f.PO + a.f.A)).map(({ id, f }) => html`<tr><td>${nm.short(id)} <span class="muted tiny">${pos(id)}</span></td><td>${f.PO}</td><td>${f.A}</td><td>${f.E}</td><td>${f.DP}</td>${side === 'us' ? html`<td>${f.PB}</td><td>${f.CSC}</td>` : nothing}</tr>`)}</tbody></table></div>`;
  };
  const dots = sprayDots(s.feed.filter((f) => f.kind === 'pa' && f.side === 'us'));
  const final = g.status === 'final';
  return html`
    <div style="padding:14px 12px 0" class="print-head">
      <div class="row" style="gap:10px;margin-bottom:6px">${badgeFor('us', g, 30)}<span class="muted small">${g.homeAway === 'away' ? 'at' : 'vs'}</span>${badgeFor('them', g, 30)}</div>
      <h2 style="font-size:24px"><span class="slant">${t.name} ${g.homeAway === 'away' ? 'at' : 'vs'} ${g.opponent}</span></h2>
      <p class="muted small" style="margin:4px 0 0">${fmtDate(g.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}${g.location ? `, ${g.location}` : ''}</p>
    </div>
    ${final && (g.log || []).length ? recapView(g, s) : nothing}
    <div class="panel" style="margin:12px;padding:8px 0">${lineScoreTable(g, s, { short: false })}</div>
    ${sides.map((side) => html`<div style="margin:16px 12px">${batTable(side)}${pitTable(side === 'us' ? 'them' : 'us')}${fldTable(side === 'us' ? 'them' : 'us')}</div>`)}
    ${dots.length ? html`<div class="section-h" style="margin:20px 12px 8px"><h2><span class="slant">Thunder spray chart</span></h2></div>
      <div style="margin:0 12px;border-radius:14px;overflow:hidden">${fieldSVG({ dots, crop: [0, 18, 100, 76] })}</div>${sprayLegend()}` : nothing}
    <div class="section-h no-print" style="margin:24px 12px 8px"><h2><span class="slant">Play-by-play</span></h2></div>
    <div class="no-print-feed">${feedList(g, s)}</div>`;
}
void NUM_POS; void pName;
