import { html, nothing, S, render, isStaff, toast, guard, openSheet, closeSheet, roster, pName, player } from '../state.js';
import { appbar, tabbar, icon, jersey, seg } from '../ui.js';
import { newId } from '../store.js';
import { POSITIONS } from '../engine.js';

export function playerForm(existing) {
  const st = { first: '', last: '', number: '', bats: 'R', throws: 'R', positions: [], active: true, ...(existing || {}) };
  st.number = st.number ?? '';
  const save = async () => {
    if (!st.first.trim()) return toast('Add a first name.', 'warn');
    const num = String(st.number).trim();
    if (num && S.data.players.some((p) => p.id !== existing?.id && p.active !== false && String(p.number) === num)) {
      if (!confirm(`#${num} is already taken on the roster. Save anyway?`)) return;
    }
    const data = { first: st.first.trim(), last: st.last.trim(), number: num === '' ? null : Number(num), bats: st.bats, throws: st.throws, positions: st.positions, active: st.active };
    await guard(() => S.store.put('players', existing?.id || newId(), data, { merge: !!existing }), existing ? 'Player saved' : `${data.first} added to the roster`);
    closeSheet();
  };
  openSheet({
    title: existing ? 'Edit player' : 'Add player',
    body: () => html`
      <div class="grid2"><label class="field"><span>First name</span><input class="in" .value=${st.first} @input=${(e) => { st.first = e.target.value; }}></label>
      <label class="field"><span>Last name</span><input class="in" .value=${st.last} @input=${(e) => { st.last = e.target.value; }}></label></div>
      <label class="field" style="max-width:140px"><span>Jersey number</span><input class="in" inputmode="numeric" .value=${String(st.number)} @input=${(e) => { st.number = e.target.value.replace(/\D/g, ''); }}></label>
      <div class="grid2" style="margin-bottom:14px">
        <div><h4 style="margin-top:0">Bats</h4>${seg([['R', 'Right'], ['L', 'Left'], ['S', 'Switch']], st.bats, (v) => { st.bats = v; render(); })}</div>
        <div><h4 style="margin-top:0">Throws</h4>${seg([['R', 'Right'], ['L', 'Left']], st.throws, (v) => { st.throws = v; render(); })}</div>
      </div>
      <h4>Positions</h4>
      <div class="chips">${POSITIONS.map((p) => html`<button class="chip sm ${st.positions.includes(p) ? 'on' : ''}" @click=${() => { st.positions = st.positions.includes(p) ? st.positions.filter((x) => x !== p) : [...st.positions, p]; render(); }}>${p}</button>`)}</div>
      ${existing ? html`<h4>Status</h4>${seg([[true, 'Active'], [false, 'Inactive']], st.active, (v) => { st.active = v; render(); })}<p class="tiny muted">Inactive players drop off lineups and availability but keep their stats.</p>` : nothing}
    `,
    foot: () => html`<button class="btn ghost" @click=${closeSheet}>Cancel</button><button class="btn" @click=${save}>${existing ? 'Save player' : 'Add player'}</button>`,
  });
}

export function teamView() {
  const staff = isStaff();
  const players = roster();
  const inactive = S.data.players.filter((p) => p.active === false);
  const mine = new Set(S.session.players || []);
  const toggleMine = async (id) => {
    const next = mine.has(id) ? [...mine].filter((x) => x !== id) : [...mine, id];
    await guard(() => S.store.updateMe({ players: next }));
    render();
  };
  return html`
    ${appbar('Roster')}
    <main class="page">
      <p class="muted" style="margin:0 0 12px">Tap <b>Follow</b> on your own child to mark their availability for games and practices.${staff ? ' Coaches with a child on the team can follow too.' : ''}</p>
      ${players.length ? html`<div class="list">${players.map((p) => html`<div class="item">
        <a href="#/player/${p.id}" class="row grow" style="text-decoration:none;color:inherit;min-width:0">${jersey(p.number)}
          <span class="grow" style="min-width:0"><b>${pName(p)}</b><div class="small muted">${(p.positions || []).join(', ') || 'No positions set'}${p.bats ? `, B/T ${p.bats}/${p.throws || 'R'}` : ''}</div></span></a>
        <button class="chip sm ${mine.has(p.id) ? 'on' : ''}" @click=${() => toggleMine(p.id)}>${mine.has(p.id) ? 'Following' : 'Follow'}</button>
        ${staff ? html`<button class="icon-btn" aria-label="Edit ${pName(p)}" @click=${() => playerForm(p)}>${icon.edit}</button>` : nothing}
      </div>`)}</div>`
      : html`<div class="panel empty"><h3>No players yet</h3><p>${staff ? 'Add your roster to build lineups and track stats.' : 'Your coach hasn’t added the roster yet.'}</p>${staff ? html`<button class="btn" @click=${() => playerForm(null)}>${icon.plus}Add first player</button>` : nothing}</div>`}
      ${staff && inactive.length ? html`<div class="section-h"><h2><span class="slant">Inactive</span></h2></div>
        <div class="list">${inactive.map((p) => html`<button class="item" @click=${() => playerForm(p)}>${jersey(p.number, 'light')}<span class="grow">${pName(p)}</span>${icon.edit}</button>`)}</div>` : nothing}
      ${staff ? html`<p class="tiny muted" style="margin-top:12px">${players.length} active players.</p>` : nothing}
    </main>
    ${staff ? html`<button class="fab" aria-label="Add player" @click=${() => playerForm(null)}>${icon.plus}</button>` : nothing}
    ${tabbar('team')}`;
}
void player;
