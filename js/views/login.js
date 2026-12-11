import { html, nothing, S, render, toast, roster, pName } from '../state.js';
import { jersey } from '../ui.js';
import { TEAM } from '../config.js';

const L = () => (S.ui.login ||= { code: '', name: '', err: '', busy: false });

export function loginView(onJoined) {
  const st = L();
  const demo = S.store?.mode === 'demo';
  const submit = async (e) => {
    e.preventDefault();
    if (!st.code.trim()) { st.err = 'Enter the team code from your coach.'; return render(); }
    st.busy = true; st.err = ''; render();
    try {
      S.session = await S.store.join(st.code, { name: st.name.trim() });
      S.ui.login = null;
      onJoined();
      toast(S.session.role === 'staff' ? 'Signed in as staff' : 'Welcome to the Thunder');
    } catch (err) { st.err = err.message; }
    st.busy = false; render();
  };
  return html`<main class="login">
    <div class="top"><img class="app-art" src="assets/app-art.jpg" alt="Wilmot Thunder Stats"></div>
    <form class="card" @submit=${submit}>
      <h2><span class="slant">${TEAM.division} team hub</span></h2>
      <p class="muted small" style="margin:0 0 16px">Live games, stats, the schedule and availability, all in one place.</p>
      ${demo ? html`<div class="demo-note"><b>Demo mode.</b> Try code <b>STAFF</b> to score games, or <b>PARENT</b> to see what families see. Data stays on this device until Firebase is connected.</div>` : nothing}
      <label class="field"><span>Team code</span>
        <input class="in code-in" autocomplete="off" autocapitalize="characters" spellcheck="false" .value=${st.code} @input=${(e) => { st.code = e.target.value; }} placeholder="Code" aria-describedby="code-err"></label>
      <label class="field"><span>Your name</span>
        <input class="in" autocomplete="name" .value=${st.name} @input=${(e) => { st.name = e.target.value; }} placeholder="e.g. Sarah Henhoeffer"></label>
      ${st.err ? html`<p class="err" id="code-err" role="alert">${st.err}</p>` : nothing}
      <button class="btn block" ?disabled=${st.busy}>${st.busy ? 'Joining…' : 'Join the team'}</button>
    </form>
  </main>`;
}

const SU = () => (S.ui.setupForm ||= { name: '', staff: '', parent: '', err: '', busy: false });
const genCode = (prefix) => `${prefix}-${Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('')}`;

export function setupView(onDone) {
  const st = SU();
  if (!st.staff) st.staff = genCode('STAFF');
  if (!st.parent) st.parent = genCode('THUNDER');
  const submit = async (e) => {
    e.preventDefault();
    const staff = st.staff.trim().toUpperCase(); const parent = st.parent.trim().toUpperCase();
    if (staff.length < 6 || parent.length < 6) { st.err = 'Use at least 6 characters for each code.'; return render(); }
    if (staff === parent) { st.err = 'The staff and parent codes must be different.'; return render(); }
    if (!/^[A-Z0-9-]+$/.test(staff + parent)) { st.err = 'Codes can use letters, numbers and dashes only.'; return render(); }
    st.busy = true; st.err = ''; render();
    try {
      S.session = await S.store.setupTeam({ staff, parent, name: st.name.trim() || 'Coach' });
      S.ui.setup = false; onDone();
      toast('Team set up. Share the parent code with families.');
    } catch (err) { console.error(err); st.err = 'Setup failed. Check that Firestore and the security rules are published, then try again.'; }
    st.busy = false; render();
  };
  return html`<main class="login">
    <div class="top"><img class="app-art" src="assets/app-art.jpg" alt="Wilmot Thunder Stats"></div>
    <form class="card" @submit=${submit}>
      <h2><span class="slant">Set up your team</span></h2>
      <p class="muted small" style="margin:0 0 16px">First visit. Choose the two codes. Staff can score and edit everything; parents can follow games, check stats and mark availability. You can change both later in Settings.</p>
      <label class="field"><span>Your name</span><input class="in" .value=${st.name} @input=${(e) => { st.name = e.target.value; }} placeholder="Coach name"></label>
      <label class="field"><span>Staff code</span><input class="in code-in" .value=${st.staff} @input=${(e) => { st.staff = e.target.value; }}></label>
      <label class="field"><span>Parent code</span><input class="in code-in" .value=${st.parent} @input=${(e) => { st.parent = e.target.value; }}></label>
      ${st.err ? html`<p class="err" role="alert">${st.err}</p>` : nothing}
      <button class="btn block" ?disabled=${st.busy}>${st.busy ? 'Setting up…' : 'Create team'}</button>
    </form>
  </main>`;
}

// Parents pick which players they follow (for availability)
export function pickPlayersView(done) {
  const st = (S.ui.pick ||= { sel: new Set(S.session.players || []) });
  const players = roster();
  const save = async () => { await S.store.updateMe({ players: [...st.sel] }); S.ui.pick = null; done(); render(); };
  return html`<main class="page" style="padding-top:28px">
    <img src="assets/logo.png" alt="" style="width:150px;display:block;margin:0 auto 14px;filter:drop-shadow(0 4px 8px rgba(0,0,0,.2))">
    <h1 style="text-align:center"><span class="slant">Who's your player?</span></h1>
    <p class="muted" style="text-align:center;margin:6px 0 18px">Pick your child so you can mark them in or out for games and practices. You can change this later.</p>
    <div class="list">
      ${players.map((p) => html`<button class="item" @click=${() => { st.sel.has(p.id) ? st.sel.delete(p.id) : st.sel.add(p.id); render(); }}>
        ${jersey(p.number, st.sel.has(p.id) ? '' : 'light')}<span class="grow" style="font-weight:600">${pName(p)}</span>
        <span class="chip sm ${st.sel.has(p.id) ? 'on' : ''}">${st.sel.has(p.id) ? 'Following' : 'Follow'}</span></button>`)}
      ${players.length ? nothing : html`<div class="empty">The roster hasn't been added yet. You can pick your player later from the Team tab.</div>`}
    </div>
    <div class="row" style="margin-top:16px"><button class="btn ghost grow" @click=${() => { S.ui.skipPick = true; done(); render(); }}>Skip for now</button><button class="btn grow" ?disabled=${!st.sel.size} @click=${save}>Continue</button></div>
  </main>`;
}
