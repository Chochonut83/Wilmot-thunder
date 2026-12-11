// Opponent drop-down: saved teams, or "Add a new team…" which opens a name box.
import { html, nothing, S, render } from '../state.js';
import { oppBadge } from '../teams.js';

const NEW = '__new__';

// st.opponent holds the chosen team's name; st._newOpp is true while typing a new one.
export function opponentPicker(st, { label = 'Opponent' } = {}) {
  const list = [...S.data.opponents].sort((a, b) => a.name.localeCompare(b.name));
  const known = list.find((o) => o.name.toLowerCase() === (st.opponent || '').trim().toLowerCase());
  if (st._newOpp == null) st._newOpp = !list.length || (!!st.opponent && !known);
  const adding = st._newOpp;
  const onPick = (e) => {
    if (e.target.value === NEW) { st._newOpp = true; st.opponent = ''; render(); setTimeout(() => document.querySelector('.opp-new')?.focus(), 50); return; }
    st._newOpp = false; st.opponent = e.target.value; render();
  };
  return html`<div class="field">
    <span class="flabel">${label}</span>
    <div class="opp-select">
      ${known && !adding ? oppBadge(known, known.name, 34) : nothing}
      <select class="in grow" aria-label=${label} @change=${onPick}>
        <option value="" ?selected=${!adding && !known} disabled>Choose a team</option>
        ${list.map((o) => html`<option value=${o.name} ?selected=${!adding && known?.id === o.id}>${o.name}</option>`)}
        <option value=${NEW} ?selected=${adding}>Add a new team…</option>
      </select>
    </div>
    ${adding ? html`<input class="in opp-new" style="margin-top:8px" placeholder="New team name, e.g. Elmira Heat" .value=${st.opponent || ''} @input=${(e) => { st.opponent = e.target.value; }}>
      <span class="tiny muted" style="display:block;margin-top:4px">It's saved to Opponents, where you can add their logo, colour and roster.</span>` : nothing}
  </div>`;
}
