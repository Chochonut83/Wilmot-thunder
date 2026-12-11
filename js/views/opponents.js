// Opponent teams: logo, colour, saved roster and lineup, head-to-head results.
import { html, nothing, S, render, nav, isStaff, toast, guard, openSheet, closeSheet, opponent, fmtDate } from '../state.js';
import { appbar, tabbar, icon, jersey } from '../ui.js';
import { newId } from '../store.js';
import { POSITIONS } from '../engine.js';
import { oppBadge, oppColor, OPP_COLORS, processLogo, abbrOf, inkOn } from '../teams.js';
import { photoButtons, rosterImportSheet } from './rosterimport.js';
import { gameResult } from './games.js';

const gamesVs = (o) => S.data.games.filter((g) => g.opponentId === o.id || (!g.opponentId && g.opponent === o.name)).sort((a, b) => b.date.localeCompare(a.date));
function record(o) {
  const r = { W: 0, L: 0, T: 0 };
  for (const g of gamesVs(o)) if (g.status === 'final') r[gameResult(g).res]++;
  return r;
}
const recStr = (r) => `${r.W}–${r.L}${r.T ? `–${r.T}` : ''}`;

export function opponentForm(existing) {
  const st = { name: '', abbr: '', color: OPP_COLORS[0], logo: null, clearWhite: true, ...(existing || {}) };
  const onLogo = async (file) => {
    try {
      const { dataUrl, suggest } = await processLogo(file, { clearWhite: st.clearWhite });
      st.logo = dataUrl;
      if (suggest && (!existing?.color || st.color === existing?.color)) st.color = suggest;
      render();
    } catch (e) { console.error(e); toast("That image couldn't be read. Try a PNG or JPG.", 'warn'); }
  };
  const save = async () => {
    const name = st.name.trim();
    if (!name) return toast('Add the team name.', 'warn');
    if (S.data.opponents.some((o) => o.id !== existing?.id && o.name.toLowerCase() === name.toLowerCase())) return toast(`${name} is already in your list.`, 'warn');
    const data = { name, abbr: (st.abbr || '').trim().toUpperCase().slice(0, 4) || null, color: st.color, logo: st.logo || null };
    const id = existing?.id || newId();
    const ops = [{ col: 'opponents', id, data: existing ? data : { ...data, players: [], lineup: null }, merge: !!existing }];
    // keep the name on existing games in step
    if (existing && existing.name !== name) for (const g of S.data.games.filter((x) => x.opponentId === id)) ops.push({ col: 'games', id: g.id, data: { opponent: name } });
    await guard(() => S.store.batch(ops), existing ? 'Team saved' : `${name} added`);
    closeSheet();
    if (!existing) nav(`#/opponent/${id}`);
  };
  openSheet({
    title: existing ? 'Edit team' : 'New team',
    body: () => html`
      <div class="row" style="gap:14px;margin-bottom:16px">
        ${oppBadge({ ...st }, st.name, 64)}
        <div class="grow"><b>${st.name || 'Team name'}</b><div class="small muted">${abbrOf(st.name, st)} on the scoreboard</div></div>
      </div>
      <label class="field"><span>Team name</span><input class="in" .value=${st.name} @input=${(e) => { st.name = e.target.value; render(); }} placeholder="e.g. Elmira Eagles"></label>
      <label class="field" style="max-width:180px"><span>Scoreboard short name</span><input class="in" maxlength="4" .value=${st.abbr || ''} @input=${(e) => { st.abbr = e.target.value; render(); }} placeholder=${abbrOf(st.name)}></label>
      <h4>Logo</h4>
      ${photoButtons(onLogo, { takeLabel: 'Take photo', chooseLabel: st.logo ? 'Replace logo' : 'Upload logo' })}
      <label class="row small" style="margin-top:10px"><input type="checkbox" .checked=${st.clearWhite} @change=${(e) => { st.clearWhite = e.target.checked; }}> Remove a plain white background</label>
      ${st.logo ? html`<button class="btn ghost sm" style="margin-top:8px" @click=${() => { st.logo = null; render(); }}>${icon.trash}Remove logo</button>` : nothing}
      <h4>Team colour</h4>
      <div class="swatches">${OPP_COLORS.map((c) => html`<button class="swatch ${st.color?.toLowerCase() === c.toLowerCase() ? 'on' : ''}" style="background:${c};color:${inkOn(c)}" aria-label="Colour ${c}" @click=${() => { st.color = c; render(); }}>${st.color?.toLowerCase() === c.toLowerCase() ? icon.check : nothing}</button>`)}
        <label class="swatch custom" aria-label="Custom colour" style="background:${st.color}"><input type="color" .value=${st.color} @input=${(e) => { st.color = e.target.value; render(); }}></label></div>
      <p class="tiny muted">Used for their badge and as the accent colour while they're batting.</p>
    `,
    foot: () => html`<button class="btn ghost" @click=${closeSheet}>Cancel</button><button class="btn" @click=${save}>${existing ? 'Save team' : 'Add team'}</button>`,
  });
}

export function opponentsView() {
  const list = [...S.data.opponents].sort((a, b) => a.name.localeCompare(b.name));
  return html`
    ${appbar('Opponents', { back: () => nav('#/games') })}
    <main class="page">
      <p class="muted" style="margin:0 0 12px">Each team's logo, colour, roster and last lineup are saved here and fill in automatically when you set up a game against them.</p>
      ${list.length ? html`<div class="list">${list.map((o) => { const r = record(o); const n = gamesVs(o).length; return html`<a class="item" href="#/opponent/${o.id}">
        ${oppBadge(o, o.name, 40)}<span class="grow"><b>${o.name}</b><div class="small muted">${(o.players || []).length} players${o.lineup?.order?.length ? ', lineup saved' : ''}${n ? `, ${recStr(r)} against them` : ''}</div></span>${icon.chev}</a>`; })}</div>`
        : html`<div class="panel empty"><h3>No teams yet</h3><p>${isStaff() ? 'Add the teams in your league, or they’ll be added when you create a game.' : 'Teams appear here once games are set up.'}</p></div>`}
    </main>
    ${isStaff() ? html`<button class="fab" aria-label="Add team" @click=${() => opponentForm(null)}>${icon.plus}</button>` : nothing}
    ${tabbar('games')}`;
}

export function opponentView(id) {
  const o = opponent(id);
  if (!o) return html`${appbar('Team', { back: () => nav('#/opponents') })}<main class="page"><div class="panel empty">This team was removed.</div></main>${tabbar('games')}`;
  const staff = isStaff();
  const players = o.players || [];
  const pmap = new Map(players.map((p) => [p.id, p]));
  const order = (o.lineup?.order || []).filter((pid) => pmap.has(pid));
  const def = o.lineup?.def || {};
  const posOf = (pid) => Object.keys(def).find((p) => def[p] === pid);
  const games = gamesVs(o);
  const r = record(o);
  const st = (S.ui.view.addP ||= { name: '', number: '' });
  const saveRoster = (list, lineup) => guard(() => S.store.put('opponents', o.id, { players: list, ...(lineup !== undefined ? { lineup } : {}) }));
  const add = async () => {
    if (!st.name.trim() && !st.number) return toast('Add a name or number.', 'warn');
    const p = { id: `o_${newId()}`, name: st.name.trim() || `#${st.number}`, number: st.number ? +st.number : null };
    st.name = ''; st.number = '';
    await saveRoster([...players, p]);
  };
  const edit = (p) => {
    const name = prompt('Player name', p.name); if (name == null) return;
    const number = prompt('Jersey number', p.number ?? ''); if (number == null) return;
    saveRoster(players.map((x) => (x.id === p.id ? { ...x, name: name.trim() || x.name, number: number === '' ? null : +number } : x)));
  };
  const remove = (p) => {
    if (!confirm(`Remove ${p.name} from ${o.name}'s roster?`)) return;
    const lineup = o.lineup ? { order: (o.lineup.order || []).filter((x) => x !== p.id), def: Object.fromEntries(Object.entries(o.lineup.def || {}).filter(([, v]) => v !== p.id)) } : undefined;
    saveRoster(players.filter((x) => x.id !== p.id), lineup);
  };
  const fromPhoto = (file) => rosterImportSheet(file, {
    current: players, canOrder: true,
    apply: async ({ roster, ids, rows, asOrder, setDef }) => {
      const lineup = { order: asOrder ? ids : (o.lineup?.order || []), def: { ...(setDef ? {} : o.lineup?.def || {}) } };
      if (setDef) rows.forEach((row, i) => { if (row.pos) lineup.def[row.pos] = ids[i]; });
      await S.store.put('opponents', o.id, { players: roster, lineup });
    },
  });
  const c = oppColor(o);
  return html`
    ${appbar(o.name, { back: () => nav('#/opponents'), actions: staff ? html`<button class="icon-btn" aria-label="Edit team" @click=${() => opponentForm(o)}>${icon.edit}</button>` : nothing })}
    <main class="page">
      <section class="opp-hero" style="--c:${c};--ci:${inkOn(c)}">
        ${oppBadge(o, o.name, 76)}
        <div class="grow"><h2 style="font-size:28px"><span class="slant">${o.name}</span></h2>
          <div class="small" style="opacity:.85">${games.length ? `Thunder are ${recStr(r)} against them` : 'Not played yet'}</div></div>
      </section>

      <div class="section-h"><h2><span class="slant">Saved lineup</span></h2>${staff && order.length ? html`<button class="btn ghost sm" @click=${() => { if (confirm('Clear the saved lineup? The roster stays.')) guard(() => S.store.put('opponents', o.id, { lineup: null })); }}>Clear</button>` : nothing}</div>
      ${order.length ? html`<div class="list">${order.map((pid, i) => { const p = pmap.get(pid); return html`<div class="lu-row"><span class="ord">${i + 1}</span>${jersey(p.number, 'opp')}<span class="nm">${p.name}</span><span class="pos">${posOf(pid) || ''}</span></div>`; })}</div>
        <p class="tiny muted" style="margin:6px 2px 0">Updated whenever you set their lineup before a game. Used to fill in the next game against them.</p>`
        : html`<div class="panel empty" style="padding:20px">No lineup saved yet. It's saved the first time you enter their batting order for a game.</div>`}

      <div class="section-h"><h2><span class="slant">Roster</span></h2><span class="small muted">${players.length}</span></div>
      ${staff ? html`<div class="panel">
        ${photoButtons(fromPhoto, { takeLabel: 'Photo of roster', chooseLabel: 'Choose image' })}
        <div class="row" style="margin-top:10px"><input class="in" style="width:76px;flex:none" inputmode="numeric" placeholder="#" .value=${st.number} @input=${(e) => { st.number = e.target.value.replace(/\D/g, ''); }}>
          <input class="in grow" placeholder="Name" .value=${st.name} @input=${(e) => { st.name = e.target.value; }} @keydown=${(e) => { if (e.key === 'Enter') add(); }}>
          <button class="btn" aria-label="Add player" @click=${add}>${icon.plus}</button></div>
      </div>` : nothing}
      ${players.length ? html`<div class="list" style="margin-top:10px">${[...players].sort((a, b) => (a.number ?? 999) - (b.number ?? 999)).map((p) => html`<div class="item">
        ${jersey(p.number, 'opp')}<span class="grow"><b>${p.name}</b>${posOf(p.id) ? html`<div class="tiny muted">${posOf(p.id)}</div>` : nothing}</span>
        ${staff ? html`<button class="icon-btn" aria-label="Edit ${p.name}" @click=${() => edit(p)}>${icon.edit}</button><button class="icon-btn" aria-label="Remove ${p.name}" @click=${() => remove(p)}>${icon.x}</button>` : nothing}</div>`)}</div>`
        : html`<div class="panel empty" style="margin-top:10px;padding:20px">No players yet.</div>`}

      ${games.length ? html`<div class="section-h"><h2><span class="slant">Games</span></h2></div>
        <div class="list">${games.map((g) => { const gr = gameResult(g); return html`<a class="item" href="#/game/${g.id}">
          ${g.status === 'final' ? html`<b class="display" style="font-size:22px;width:22px;color:${gr.res === 'W' ? 'var(--yes)' : gr.res === 'L' ? 'var(--no)' : 'var(--ink-2)'}">${gr.res}</b>` : html`<span class="tag ${g.status === 'live' ? 'live' : ''}">${g.status === 'live' ? 'Live' : 'Next'}</span>`}
          <span class="grow"><b>${g.homeAway === 'away' ? '@' : 'vs'} ${o.name}</b><div class="small muted">${fmtDate(g.date)}</div></span>
          ${(g.log || []).length ? html`<b class="display" style="font-size:20px">${gr.us}–${gr.them}</b>` : nothing}${icon.chev}</a>`; })}</div>` : nothing}

      ${staff ? html`<button class="btn danger block" style="margin-top:24px" @click=${async () => {
        if (games.length) return toast('This team has games on record. Delete those games first.', 'warn');
        if (!confirm(`Delete ${o.name}?`)) return;
        await guard(() => S.store.remove('opponents', o.id), 'Team deleted'); nav('#/opponents');
      }}>${icon.trash}Delete team</button>` : nothing}
    </main>
    ${tabbar('games')}`;
}
void POSITIONS;
