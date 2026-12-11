import { html, nothing, S, render, isStaff, toast, guard, player, pName, team } from '../state.js';
import { appbar, tabbar, icon } from '../ui.js';
import { notifyPanel } from '../push.js';
import { calendarLink, resetCalendarLink } from './schedule.js';

export function settingsView(onSignOut) {
  const staff = isStaff();
  const v = S.ui.view;
  const t = team();
  if (staff && !v.codesLoaded) {
    v.codesLoaded = true;
    S.store.getCodes().then((c) => { v.codes = c; v.newCodes = { ...c }; render(); }).catch(() => {});
  }
  v.teamForm ||= { innings: t.innings || 7, runLimit: t.runLimit || 0, openLast: t.openLast !== false };
  const tf = v.teamForm;
  const saveCodes = async () => {
    const staffC = (v.newCodes.staff || '').trim().toUpperCase(); const parentC = (v.newCodes.parent || '').trim().toUpperCase();
    if (staffC.length < 6 || parentC.length < 6) return toast('Use at least 6 characters for each code.', 'warn');
    if (staffC === parentC) return toast('The two codes must be different.', 'warn');
    if (!/^[A-Z0-9-]+$/.test(staffC + parentC)) return toast('Codes can use letters, numbers and dashes only.', 'warn');
    await guard(() => S.store.setCodes({ staff: staffC, parent: parentC }), 'Codes updated. Share the new ones with your team.');
    v.codes = { staff: staffC, parent: parentC }; render();
  };
  const share = async (code, who) => {
    const text = `Join the ${t.name} ${t.division} team hub: ${location.origin}${location.pathname}\nTeam code for ${who}: ${code}`;
    if (navigator.share) { try { await navigator.share({ text }); return; } catch { /* cancelled */ } }
    try { await navigator.clipboard.writeText(text); toast('Invite copied. Paste it into a text or email.'); } catch { prompt('Copy this invite:', text); }
  };
  const members = [...S.data.members].sort((a, b) => (a.role === b.role ? (a.name || '').localeCompare(b.name || '') : a.role === 'staff' ? -1 : 1));

  return html`
    ${appbar('Settings', { back: () => history.back() })}
    <main class="page">
      <div class="panel">
        <div class="row between"><div><b>${S.session.name || 'You'}</b><div class="small muted">${staff ? 'Staff, full access' : 'Parent, view and availability'}${S.store.mode === 'demo' ? ', demo mode' : ''}</div></div>
        <button class="btn ghost sm" @click=${onSignOut}>${icon.out}Sign out</button></div>
        <label class="field" style="margin:14px 0 0"><span>Your name</span><input class="in" .value=${S.session.name || ''} @change=${(e) => guard(() => S.store.updateMe({ name: e.target.value.trim() }), 'Name saved')}></label>
      </div>

      <div class="section-h"><h2><span class="slant">Notifications</span></h2></div>
      ${notifyPanel()}

      ${staff ? html`
        <div class="section-h"><h2><span class="slant">Team codes</span></h2></div>
        <div class="panel">
          <p class="small muted" style="margin-top:0">Anyone with the staff code can score games and change everything. Give the parent code to families. Changing a code stops it working for new sign-ins; people already signed in stay signed in.</p>
          ${v.newCodes ? html`
            <label class="field"><span>Staff code</span><div class="row"><input class="in code-in grow" style="font-size:20px" .value=${v.newCodes.staff || ''} @input=${(e) => { v.newCodes.staff = e.target.value; }}><button class="icon-btn" aria-label="Share staff code" @click=${() => share(v.codes.staff, 'coaches')}>${icon.msg}</button></div></label>
            <label class="field"><span>Parent code</span><div class="row"><input class="in code-in grow" style="font-size:20px" .value=${v.newCodes.parent || ''} @input=${(e) => { v.newCodes.parent = e.target.value; }}><button class="icon-btn" aria-label="Share parent code" @click=${() => share(v.codes.parent, 'parents')}>${icon.msg}</button></div></label>
            <button class="btn" ?disabled=${v.newCodes.staff === v.codes?.staff && v.newCodes.parent === v.codes?.parent} @click=${saveCodes}>Save codes</button>` : html`<p class="muted">Loading…</p>`}
        </div>

        <div class="section-h"><h2><span class="slant">Team chat</span></h2></div>
        <div class="panel stack">
          <label class="row between"><span><b>Parents can post</b><div class="small muted">Off means only coaches post; parents can still read.</div></span>
            <input type="checkbox" class="switch" .checked=${t.parentsCanPost !== false} @change=${(e) => guard(() => S.store.put('settings', 'team', { parentsCanPost: e.target.checked }), e.target.checked ? 'Parents can post' : 'Only coaches can post')}></label>
          <label class="row between"><span><b>Game updates in chat</b><div class="small muted">First pitch, the score after each inning, and the final with the recap headline.</div></span>
            <input type="checkbox" class="switch" .checked=${t.chatGameUpdates !== false} @change=${(e) => guard(() => S.store.put('settings', 'team', { chatGameUpdates: e.target.checked }), 'Saved')}></label>
        </div>

        <div class="section-h"><h2><span class="slant">Calendar link</span></h2></div>
        <div class="panel">
          <p class="small muted" style="margin-top:0">Families subscribe once from Schedule, and their calendar follows every change. Make a new link if the old one was shared outside the team; the old one stops working.</p>
          ${calendarLink() ? html`<button class="btn ghost sm" @click=${() => { if (confirm('Make a new calendar link? Everyone subscribed to the old one will need to subscribe again.')) resetCalendarLink(); }}>${icon.link}Make a new link</button>` : html`<p class="small muted" style="margin:0">A link is created the first time a coach opens Schedule → Add to your calendar.</p>`}
        </div>

        <div class="section-h"><h2><span class="slant">Game defaults</span></h2></div>
        <div class="panel">
          <div class="grid2">
            <label class="field"><span>Innings</span><select class="in" @change=${(e) => { tf.innings = +e.target.value; }}>${[3, 4, 5, 6, 7, 8, 9].map((n) => html`<option ?selected=${n === tf.innings}>${n}</option>`)}</select></label>
            <label class="field"><span>Max runs per inning</span><select class="in" @change=${(e) => { tf.runLimit = +e.target.value; render(); }}>${[0, 3, 4, 5, 6, 7, 8, 10].map((n) => html`<option value=${n} ?selected=${n === tf.runLimit}>${n || 'No limit'}</option>`)}</select></label>
          </div>
          ${tf.runLimit ? html`<label class="row small" style="margin:-4px 0 12px"><input type="checkbox" .checked=${tf.openLast} @change=${(e) => { tf.openLast = e.target.checked; }}> No limit in the last inning and extra innings</label>` : nothing}
          <p class="tiny muted" style="margin-top:0">When a team reaches the run limit, the half-inning ends and extra runs on that play don't count. Games can run past the set innings; staff end them from the game menu. These apply to new games; you can still change them for a single game.</p>
          <button class="btn" @click=${() => guard(() => S.store.put('settings', 'team', { innings: tf.innings || 7, runLimit: tf.runLimit || 0, openLast: tf.openLast }), 'Defaults saved')}>Save defaults</button>
        </div>

        <div class="section-h"><h2><span class="slant">Who's joined</span></h2><span class="small muted">${members.length}</span></div>
        <div class="list">${members.length ? members.map((m) => html`<div class="item">
          <span class="grow"><b>${m.name || 'No name'}</b>${m.id === S.session.uid ? html` <span class="tag">You</span>` : nothing}
            <div class="small muted">${m.role === 'staff' ? 'Staff' : 'Parent'}${(m.players || []).length ? `, follows ${(m.players || []).map((id) => player(id)).filter(Boolean).map((p) => p.first).join(', ')}` : ''}</div></span>
          ${m.id !== S.session.uid ? html`<button class="icon-btn" aria-label="Remove ${m.name}" @click=${() => { if (confirm(`Remove ${m.name || 'this person'}? They'll need a code to get back in.`)) guard(() => S.store.remove('members', m.id), 'Removed'); }}>${icon.trash}</button>` : nothing}
        </div>`) : html`<div class="empty">Nobody else yet. Share the codes above.</div>`}</div>
      ` : nothing}

      <div class="section-h"><h2><span class="slant">Install on your phone</span></h2></div>
      <div class="panel small">
        <p style="margin-top:0"><b>iPhone:</b> open this site in Safari, tap Share, then Add to Home Screen.</p>
        <p style="margin-bottom:0"><b>Android:</b> open it in Chrome, tap the ⋮ menu, then Add to Home screen or Install app.</p>
      </div>

      ${S.store.mode === 'demo' ? html`<div class="section-h"><h2><span class="slant">Demo data</span></h2></div>
        <div class="panel"><p class="small muted" style="margin-top:0">You're using sample data stored on this device.</p>
        <button class="btn ghost" @click=${async () => { if (confirm('Reset all demo data?')) { await S.store.resetDemo(); toast('Demo data reset'); } }}>Reset demo data</button></div>` : nothing}
      <p class="tiny muted" style="text-align:center;margin-top:24px">${t.name} ${t.division}</p>
    </main>
    ${tabbar('')}`;
}
void pName;
