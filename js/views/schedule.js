import { html, nothing, S, render, nav, isStaff, toast, guard, openSheet, closeSheet, event as getEvent, roster, pName, player, fmtDate, fmtTime, relDay, today, parseDate, typeLabel, team, game as getGame } from '../state.js';
import { appbar, tabbar, icon, jersey, seg } from '../ui.js';
import { newId } from '../store.js';
import { startGameFromEvent, ensureOpponent } from './games.js';
import { opponentPicker } from './opponentpicker.js';
import { FUNCTIONS_BASE, TEAM } from '../config.js';

// ── RSVP helpers ──────────────────────────────────────────────────────────
export const rsvpOf = (eventId, playerId) => S.data.rsvps.find((r) => r.eventId === eventId && r.playerId === playerId);
export function availability(eventId) {
  const out = { yes: 0, no: 0, maybe: 0, none: 0 };
  for (const p of roster()) out[rsvpOf(eventId, p.id)?.status || 'none']++;
  return out;
}
export async function setRsvp(eventId, playerId, status, note) {
  const cur = rsvpOf(eventId, playerId);
  const id = `${eventId}_${playerId}`;
  if (cur?.status === status && note === undefined) {
    // Tapping the selected answer again clears it (staff only; parents just keep their answer)
    if (isStaff()) await guard(() => S.store.remove('rsvps', id));
    return;
  }
  await guard(() => S.store.put('rsvps', id, { eventId, playerId, status, note: note ?? cur?.note ?? '', by: S.session.name || (isStaff() ? 'Staff' : 'Parent'), at: Date.now() }));
}
export function rsvpButtons(eventId, playerId) {
  const st = rsvpOf(eventId, playerId)?.status;
  const b = (k, label) => html`<button class="${k} ${st === k ? 'on' : ''}" aria-pressed=${st === k} @click=${(e) => { e.stopPropagation(); setRsvp(eventId, playerId, k); }}>${label}</button>`;
  return html`<div class="rsvp" role="group" aria-label="Availability">${b('yes', 'In')}${b('maybe', 'Maybe')}${b('no', 'Out')}</div>`;
}
export function availBar(a) {
  const total = a.yes + a.no + a.maybe + a.none || 1;
  const w = (n) => `${(n / total) * 100}%`;
  return html`<div class="avail-bar" aria-hidden="true"><i style="width:${w(a.yes)};background:var(--yes)"></i><i style="width:${w(a.maybe)};background:var(--maybe)"></i><i style="width:${w(a.no)};background:var(--no)"></i></div>`;
}
export const availText = (a) => `${a.yes} in, ${a.no} out${a.maybe ? `, ${a.maybe} maybe` : ''}${a.none ? `, ${a.none} no reply` : ''}`;

export const eventTitle = (e) => e.title || (e.type === 'game' ? `${e.homeAway === 'away' ? '@' : 'vs'} ${e.opponent || 'TBD'}` : typeLabel[e.type] || 'Event');
export const sortedEvents = () => [...S.data.events].sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));
export const upcoming = () => sortedEvents().filter((e) => e.date >= today());

export function eventCard(e, { showAvail = true } = {}) {
  const d = parseDate(e.date);
  const a = showAvail && e.type !== 'other' ? availability(e.id) : null;
  const g = e.gameId && getGame(e.gameId);
  return html`<button class="event-card" @click=${() => openEvent(e.id)}>
    <div class="date"><span>${d.toLocaleDateString('en-CA', { month: 'short' })}</span><b>${d.getDate()}</b><span>${d.toLocaleDateString('en-CA', { weekday: 'short' })}</span></div>
    <div class="grow">
      <div class="row" style="gap:8px;margin-bottom:3px"><span class="tag ${e.type}">${typeLabel[e.type]}</span>${g?.status === 'live' ? html`<span class="tag live">Live</span>` : nothing}</div>
      <div style="font-weight:700">${eventTitle(e)}</div>
      <div class="muted small">${e.start ? fmtTime(e.start) : 'Time TBD'}${e.location ? ` at ${e.location}` : ''}</div>
      ${a ? html`<div style="margin-top:8px">${availBar(a)}<div class="tiny muted" style="margin-top:4px">${availText(a)}</div></div>` : nothing}
    </div>
  </button>`;
}

// ── Event detail sheet ────────────────────────────────────────────────────
export function openEvent(id) {
  openSheet({
    title: 'Event',
    body: () => {
      const e = getEvent(id);
      if (!e) return html`<p class="muted">This event was removed.</p>`;
      const g = e.gameId && getGame(e.gameId);
      const mine = (S.session.players || []).filter((pid) => player(pid));
      const a = availability(e.id);
      const maps = e.location ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.location)}` : null;
      return html`
        <div class="row" style="gap:8px;margin-bottom:8px"><span class="tag ${e.type}">${typeLabel[e.type]}</span>${e.homeAway ? html`<span class="tag">${e.homeAway === 'home' ? 'Home' : 'Away'}</span>` : nothing}</div>
        <h2 style="font-size:28px"><span class="slant">${eventTitle(e)}</span></h2>
        <div class="stack" style="margin-top:12px">
          <div class="row">${icon.clock}<span>${fmtDate(e.date, { weekday: 'long', month: 'long', day: 'numeric' })}${e.start ? `, ${fmtTime(e.start)}` : ''}${e.end ? ` to ${fmtTime(e.end)}` : ''}</span></div>
          ${e.location ? html`<div class="row">${icon.pin}<a href=${maps} target="_blank" rel="noopener">${e.location}</a></div>` : nothing}
          ${e.notes ? html`<p class="muted" style="white-space:pre-wrap;margin:4px 0 0">${e.notes}</p>` : nothing}
        </div>
        ${e.type === 'game' ? html`<div style="margin-top:16px">
          ${g ? html`<button class="btn block ${g.status === 'live' ? '' : 'dark'}" @click=${() => { closeSheet(); nav(`#/game/${g.id}`); }}>${icon.diamond}${g.status === 'live' ? 'Open live game' : g.status === 'final' ? 'View box score' : isStaff() ? 'Open game setup' : 'View game'}</button>`
            : isStaff() ? html`<button class="btn block" @click=${async () => { const gid = await startGameFromEvent(e); if (gid) { closeSheet(); nav(`#/game/${gid}/us`); } }}>${icon.diamond}Set up lineups for this game</button>` : nothing}
        </div>` : nothing}

        ${mine.length ? html`<h4>Your player${mine.length > 1 ? 's' : ''}</h4>
          ${mine.map((pid) => { const p = player(pid); const r = rsvpOf(e.id, pid); return html`<div class="row between" style="padding:6px 0">
            <div class="row">${jersey(p.number)}<b>${p.first}</b></div>${rsvpButtons(e.id, pid)}</div>
            <input class="in" style="margin:4px 0 8px;min-height:40px" placeholder="Add a note for the coach (optional)" .value=${r?.note || ''} @change=${(ev) => setRsvp(e.id, pid, r?.status || 'yes', ev.target.value)}>`; })}` : nothing}
        ${!mine.length && !isStaff() ? html`<div class="demo-note" style="margin-top:16px">Pick your player on the Team tab to mark availability.</div>` : nothing}

        <button class="btn ghost block" style="margin-top:14px" @click=${() => exportSheet()}>${icon.cal}Add the team schedule to my calendar</button>
        <p class="tiny muted" style="margin:6px 2px 0">Keeps itself up to date. Or save a copy of just this event, which won't change if the schedule does:
          <a href=${googleLink(e)} target="_blank" rel="noopener">Google Calendar</a> or <a href="#" @click=${(ev) => { ev.preventDefault(); downloadICS([e], `thunder-${e.date}.ics`); }}>.ics file</a>.</p>
        <h4>Availability</h4>
        ${availBar(a)}<p class="small muted" style="margin:6px 0 10px">${availText(a)}</p>
        ${isStaff() ? html`<div class="list">${roster().map((p) => { const r = rsvpOf(e.id, p.id); return html`<div class="item" style="flex-wrap:wrap">
            ${jersey(p.number, 'light')}<div class="grow"><b>${pName(p)}</b>${r?.note ? html`<div class="tiny muted">${r.note}</div>` : nothing}${r?.by ? html`<div class="tiny muted">by ${r.by}</div>` : nothing}</div>${rsvpButtons(e.id, p.id)}</div>`; })}</div>`
          : html`<div class="chips">${roster().map((p) => { const s = rsvpOf(e.id, p.id)?.status || 'none'; return html`<span class="chip sm" style="display:inline-flex;align-items:center;gap:6px"><i class="dot ${s}"></i>${p.first}</span>`; })}</div>`}
      `;
    },
    foot: isStaff() ? () => html`<button class="btn danger" @click=${() => deleteEvent(id)}>${icon.trash}Delete</button><button class="btn ghost" @click=${() => eventForm(getEvent(id))}>${icon.edit}Edit</button>` : null,
  });
}

async function deleteEvent(id) {
  const e = getEvent(id);
  if (!confirm(`Delete "${eventTitle(e)}" on ${fmtDate(e.date)}? Availability replies for it are removed too.`)) return;
  const ops = [{ col: 'events', id, remove: true }, ...S.data.rsvps.filter((r) => r.eventId === id).map((r) => ({ col: 'rsvps', id: r.id, remove: true }))];
  await guard(() => S.store.batch(ops), 'Event deleted');
  closeSheet();
}

// ── Add / edit form ───────────────────────────────────────────────────────
export function eventForm(existing, preset = {}) {
  const st = { type: 'game', homeAway: 'home', date: S.ui.view.selDay || today(), start: '18:30', end: '20:00', title: '', opponent: '', location: '', notes: '', repeatUntil: '', ...preset, ...(existing || {}) };
  const save = async () => {
    if (!st.date) return toast('Pick a date.', 'warn');
    if (st.type === 'game' && !(st.opponent || '').trim()) return toast('Choose the opponent, or add a new team.', 'warn');
    if (st.type === 'game') await guard(() => ensureOpponent(st.opponent));
    const base = { type: st.type, date: st.date, start: st.start || '', end: st.end || '', location: st.location.trim(), notes: st.notes.trim(), title: st.title.trim() || null, opponent: st.type === 'game' ? st.opponent.trim() : null, homeAway: st.type === 'game' ? st.homeAway : null };
    if (existing) {
      await guard(() => S.store.put('events', existing.id, base), 'Event saved');
    } else {
      const dates = [st.date];
      if (st.repeatUntil && st.repeatUntil > st.date) { const d = parseDate(st.date); const end = parseDate(st.repeatUntil); for (d.setDate(d.getDate() + 7); d <= end; d.setDate(d.getDate() + 7)) dates.push(d.toISOString().slice(0, 10)); }
      await guard(() => S.store.batch(dates.map((date) => ({ col: 'events', id: newId(), data: { ...base, date }, merge: false }))), dates.length > 1 ? `${dates.length} events added` : 'Event added');
    }
    closeSheet();
  };
  const f = (k, label, type = 'text', attrs = {}) => html`<label class="field"><span>${label}</span><input class="in" type=${type} .value=${st[k] || ''} placeholder=${attrs.ph || ''} list=${attrs.list || ''} @input=${(e) => { st[k] = e.target.value; }}></label>`;
  openSheet({
    title: existing ? 'Edit event' : 'New event',
    body: () => html`
      <h4>Type</h4>
      <div class="chips" style="margin-bottom:16px">${['game', 'practice', 'tournament', 'other'].map((t) => html`<button class="chip ${st.type === t ? 'on' : ''}" @click=${() => { st.type = t; render(); }}>${typeLabel[t]}</button>`)}</div>
      ${st.type === 'game' ? html`
        ${opponentPicker(st)}
        <div style="margin-bottom:14px">${seg([['home', 'Home'], ['away', 'Away']], st.homeAway, (v) => { st.homeAway = v; render(); })}</div>`
        : f('title', 'Title', 'text', { ph: st.type === 'practice' ? 'Practice' : 'e.g. Team photos' })}
      ${f('date', 'Date', 'date')}
      <div class="grid2">${f('start', 'Start', 'time')}${f('end', 'End', 'time')}</div>
      ${f('location', 'Location', 'text', { ph: 'e.g. Wilmot Rec Complex – Diamond 1' })}
      <label class="field"><span>Notes</span><textarea class="in" rows="3" .value=${st.notes || ''} @input=${(e) => { st.notes = e.target.value; }} placeholder="Arrival time, uniform, what to bring"></textarea></label>
      ${existing ? nothing : f('repeatUntil', 'Repeat weekly until (optional)', 'date')}
    `,
    foot: () => html`<button class="btn ghost" @click=${closeSheet}>Cancel</button><button class="btn" @click=${save}>${existing ? 'Save event' : 'Add event'}</button>`,
  });
}

// ── Import (CSV / iCal) ───────────────────────────────────────────────────
function parseCSV(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
const pad = (n) => String(n).padStart(2, '0');
function normDate(s) {
  s = (s || '').trim(); if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${pad(m[1])}-${pad(m[2])}`; }
  const d = new Date(s); if (!isNaN(d)) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return null;
}
function normTime(s) {
  s = (s || '').trim().toLowerCase(); if (!s) return '';
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(a|p)?\.?m?\.?$/); if (!m) return '';
  let h = +m[1]; const min = m[2] || '00';
  if (m[3] === 'p' && h < 12) h += 12; if (m[3] === 'a' && h === 12) h = 0;
  return `${pad(h)}:${min}`;
}
function guessType(t) {
  t = (t || '').toLowerCase();
  if (/practi|training|workout|cage/.test(t)) return 'practice';
  if (/tourn|tourney|invitational|classic|playoff/.test(t)) return 'tournament';
  if (/\bvs\.?\b|\bv\.?\b|@|\bgame\b|\bat\b/.test(t)) return 'game';
  if (/game/.test(t)) return 'game';
  return 'other';
}
function oppFrom(t) { const m = (t || '').match(/(?:\bvs\.?|\bv\.?|@|\bat)\s+(.+)$/i); return m ? m[1].trim() : ''; }

function rowsFromCSV(text) {
  const rows = parseCSV(text); if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names) => head.findIndex((h) => names.some((n) => h === n || h.includes(n)));
  const ci = { date: col('date'), start: col('start', 'time'), end: col('end'), type: col('type', 'category'), opp: col('opponent', 'vs'), title: col('title', 'event', 'name', 'summary', 'description'), loc: col('location', 'venue', 'field', 'diamond', 'park'), ha: col('home/away', 'home', 'h/a'), notes: col('notes', 'note', 'details') };
  return rows.slice(1).map((r) => {
    const g = (k) => (ci[k] >= 0 ? (r[ci[k]] || '').trim() : '');
    const title = g('title'); const opp = g('opp') || oppFrom(title);
    let type = (g('type') || '').toLowerCase(); type = ['game', 'practice', 'tournament', 'other'].find((t) => type.startsWith(t.slice(0, 4))) || (opp ? 'game' : guessType(title));
    const haRaw = g('ha').toLowerCase();
    const homeAway = type === 'game' ? (haRaw.startsWith('a') || /^@|\bat\b/i.test(title) ? 'away' : 'home') : null;
    return { type, date: normDate(g('date')), start: normTime(g('start')), end: normTime(g('end')), opponent: type === 'game' ? opp || 'TBD' : null, title: type === 'game' ? null : title || null, location: g('loc'), homeAway, notes: g('notes') };
  }).filter((e) => e.date);
}
function rowsFromICS(text) {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const out = [];
  for (const block of unfolded.split('BEGIN:VEVENT').slice(1)) {
    const get = (k) => { const m = block.match(new RegExp(`^${k}(?:;[^:]*)?:(.*)$`, 'm')); return m ? m[1].trim().replace(/\\,/g, ',').replace(/\\n/g, '\n').replace(/\\;/g, ';') : ''; };
    const dt = (v) => {
      const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(?:\d{2})?)?(Z)?/); if (!m) return [null, ''];
      if (m[6]) { const d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5])); return [`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, `${pad(d.getHours())}:${pad(d.getMinutes())}`]; }
      return [`${m[1]}-${m[2]}-${m[3]}`, m[4] ? `${m[4]}:${m[5]}` : ''];
    };
    const [date, start] = dt(get('DTSTART')); const [, end] = dt(get('DTEND'));
    const summary = get('SUMMARY'); const type = guessType(summary); const opp = oppFrom(summary);
    if (date) out.push({ type, date, start, end, title: type === 'game' ? null : summary || null, opponent: type === 'game' ? (opp || summary) : null, homeAway: type === 'game' ? (/^@|\bat\b/i.test(summary) ? 'away' : 'home') : null, location: get('LOCATION'), notes: get('DESCRIPTION') });
  }
  return out;
}

export function openImport() {
  const st = { rows: null, err: '', file: '' };
  const onFile = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    const text = await file.text(); st.file = file.name;
    try { st.rows = /\.ics$/i.test(file.name) || text.includes('BEGIN:VCALENDAR') ? rowsFromICS(text) : rowsFromCSV(text); st.err = st.rows.length ? '' : 'No events found. Check the file has a header row with at least a Date column.'; }
    catch (err) { st.err = "That file couldn't be read. Use a .csv or .ics file."; }
    render();
  };
  const dupKey = (e) => `${e.date}|${e.start}|${eventTitle(e)}`;
  const doImport = async () => {
    const existing = new Set(S.data.events.map(dupKey));
    const fresh = st.rows.filter((r) => !existing.has(dupKey(r)));
    await guard(() => S.store.batch(fresh.map((r) => ({ col: 'events', id: newId(), data: r, merge: false }))), `${fresh.length} event${fresh.length === 1 ? '' : 's'} imported${fresh.length < st.rows.length ? `, ${st.rows.length - fresh.length} already on the schedule` : ''}`);
    closeSheet();
  };
  openSheet({
    title: 'Import schedule',
    body: () => html`
      <p class="muted" style="margin-top:0">Upload a spreadsheet saved as <b>.csv</b>, or a calendar file (<b>.ics</b>) exported from Google Calendar, Outlook, TeamSnap or your league site.</p>
      <label class="btn ghost block" style="margin-bottom:10px">${icon.upload}${st.file || 'Choose file'}<input type="file" accept=".csv,.ics,text/csv,text/calendar" hidden @change=${onFile}></label>
      <button class="btn ghost sm" @click=${downloadTemplate}>${icon.download}Download a CSV template</button>
      ${st.err ? html`<p class="err" style="margin-top:12px">${st.err}</p>` : nothing}
      ${st.rows?.length ? html`<h4>${st.rows.length} events found</h4><div class="stack">${st.rows.slice(0, 60).map((r) => eventCard({ ...r, id: '' }, { showAvail: false }))}</div>` : nothing}
    `,
    foot: () => html`<button class="btn ghost" @click=${closeSheet}>Cancel</button><button class="btn" ?disabled=${!st.rows?.length} @click=${doImport}>Import ${st.rows?.length || ''} events</button>`,
  });
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove();
}
function downloadTemplate() {
  download('thunder-schedule-template.csv', 'Date,Start,End,Type,Opponent,Home/Away,Title,Location,Notes\n2027-05-04,18:30,20:30,Game,Elmira Eagles,Home,,Wilmot Rec Complex - Diamond 1,Arrive 45 min early\n2027-05-06,18:00,19:30,Practice,,,Practice,Wilmot Rec Complex - Diamond 2,\n', 'text/csv');
}
// ── Calendar export: .ics files and Google Calendar links ────────────────
const TZ = 'America/Toronto';
const icsEsc = (s) => String(s || '').replace(/[,;\\]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');
const nextDay = (iso) => { const d = parseDate(iso); d.setDate(d.getDate() + 1); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
const evSummary = (e) => `${team().name}: ${eventTitle(e)}`;
export function icsFor(events) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const t = team();
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${t.name}//Team Hub//EN`, 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${t.name} ${t.division}`, `X-WR-TIMEZONE:${TZ}`];
  for (const e of events) {
    const d = e.date.replace(/-/g, '');
    lines.push('BEGIN:VEVENT', `UID:${e.id}@wilmot-thunder`, `DTSTAMP:${stamp}`);
    if (e.start) {
      lines.push(`DTSTART;TZID=${TZ}:${d}T${e.start.replace(':', '')}00`);
      lines.push(`DTEND;TZID=${TZ}:${d}T${(e.end && e.end > e.start ? e.end : e.start).replace(':', '')}00`);
    } else { lines.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${nextDay(e.date)}`); }
    lines.push(`SUMMARY:${icsEsc(evSummary(e))}`);
    if (e.location) lines.push(`LOCATION:${icsEsc(e.location)}`);
    if (e.notes) lines.push(`DESCRIPTION:${icsEsc(e.notes)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
export function downloadICS(events, name = 'wilmot-thunder-schedule.ics') {
  if (!events.length) return toast('No events to export.', 'warn');
  download(name, icsFor(events), 'text/calendar');
}
// Opens Google Calendar with the event filled in, ready to save.
export function googleLink(e) {
  const d = e.date.replace(/-/g, '');
  const dates = e.start ? `${d}T${e.start.replace(':', '')}00/${d}T${(e.end && e.end > e.start ? e.end : e.start).replace(':', '')}00` : `${d}/${nextDay(e.date)}`;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: evSummary(e), dates, ctz: TZ });
  if (e.location) q.set('location', e.location);
  if (e.notes) q.set('details', e.notes);
  return `https://calendar.google.com/calendar/render?${q}`;
}
// Live calendar subscription (served by the team's Firebase function)
const calConf = () => S.data.settings.find((x) => x.id === 'calendar');
const randToken = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 28);
export const calendarLink = () => (calConf()?.token ? `${FUNCTIONS_BASE}/calendar?team=${TEAM.id}&t=${calConf().token}` : null);
export async function ensureCalendarLink() {
  if (calendarLink() || !isStaff() || S.store.mode === 'demo') return;
  await S.store.put('settings', 'calendar', { token: randToken(), createdAt: Date.now() });
}
export const resetCalendarLink = () => guard(() => S.store.put('settings', 'calendar', { token: randToken(), createdAt: Date.now() }), 'New calendar link made');
const webcal = (url) => url.replace(/^https:/, 'webcal:');

export const exportICS = () => exportSheet();
export function exportSheet() {
  const st = { kind: 'all' };
  const list = () => upcoming().filter((e) => st.kind === 'all' || (st.kind === 'game' ? e.type === 'game' || e.type === 'tournament' : e.type === st.kind));
  ensureCalendarLink().catch((e) => console.warn(e));
  const copy = async (url) => { try { await navigator.clipboard.writeText(url); toast('Calendar link copied'); } catch { prompt('Copy this calendar link:', url); } };
  openSheet({
    title: 'Add to your calendar',
    body: () => html`
      <h4>Subscribe, and it updates itself</h4>
      ${calendarLink() ? html`
        <p class="small muted" style="margin-top:0">Subscribe once and new games, changes and cancellations show up in your calendar automatically. Google Calendar picks up changes within about a day (Google decides when); Apple Calendar is quicker. It appears as its own calendar called ${TEAM.name} ${TEAM.division}.</p>
        <div class="stack">
          <a class="btn block" href=${`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal(calendarLink()))}`} target="_blank" rel="noopener">${icon.cal}Subscribe in Google Calendar</a>
          <a class="btn ghost block" href=${webcal(calendarLink())}>${icon.cal}Subscribe on iPhone, iPad or Mac</a>
          <button class="btn ghost block" @click=${() => copy(calendarLink())}>${icon.link}Copy link for Outlook or other apps</button>
        </div>`
        : html`<p class="small muted" style="margin-top:0">${S.store.mode === 'demo' ? 'Subscription links work on the real team app.' : isStaff() ? 'Making your team calendar link…' : 'Ask a coach to open this screen once to switch on the team calendar link.'}</p>`}
      <h4 style="margin-top:22px">Or add a copy (doesn't update)</h4>
      <h4>Which events</h4>
      <div class="chips">${[['all', 'Everything'], ['game', 'Games'], ['practice', 'Practices']].map(([k, l]) => html`<button class="chip sm ${st.kind === k ? 'on' : ''}" @click=${() => { st.kind = k; render(); }}>${l}</button>`)}</div>
      <p class="small muted">${list().length} upcoming event${list().length === 1 ? '' : 's'}</p>
      <h4>Calendar file (.ics)</h4>
      <button class="btn block" @click=${() => downloadICS(list())}>${icon.download}Download .ics file</button>
      <p class="tiny muted">Opens in Apple Calendar and Outlook. In Google Calendar, use Settings, then Import & export, then choose this file to add them all at once.</p>
      <a class="btn ghost block" href="https://calendar.google.com/calendar/r/settings/export" target="_blank" rel="noopener" style="margin-top:6px">Open Google Calendar import</a>
      <h4>Google Calendar, one event at a time</h4>
      <div class="list">${list().slice(0, 40).map((e) => html`<a class="item" href=${googleLink(e)} target="_blank" rel="noopener">
        <span class="grow"><b>${eventTitle(e)}</b><div class="small muted">${fmtDate(e.date)}${e.start ? `, ${fmtTime(e.start)}` : ''}</div></span><span class="chip sm">${icon.plus} Google</span></a>`)}</div>
      <p class="tiny muted" style="margin-top:8px">Saved copies don't update on their own. If the schedule changes or a game is cancelled, you'll need to change or delete the copy yourself.</p>`,
  });
}

// ── Schedule page ─────────────────────────────────────────────────────────
export function scheduleView() {
  const v = S.ui.view;
  v.mode ||= 'month';
  v.selDay ||= today();
  const sel = parseDate(v.selDay);
  v.month ||= `${sel.getFullYear()}-${sel.getMonth()}`;
  const [y, m] = v.month.split('-').map(Number);
  const first = new Date(y, m, 1);
  const startPad = first.getDay();
  const days = [];
  for (let i = 0; i < 42; i++) { const d = new Date(y, m, 1 - startPad + i); days.push(d); }
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const byDay = {};
  for (const e of S.data.events) (byDay[e.date] ||= []).push(e);
  const shift = (n) => { const d = new Date(y, m + n, 1); v.month = `${d.getFullYear()}-${d.getMonth()}`; render(); };
  const weeks = days.slice(35).every((d) => d.getMonth() !== m) ? days.slice(0, 35) : days;
  const dayEvents = (byDay[v.selDay] || []).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  const list = upcoming();

  return html`
    ${appbar('Schedule', { actions: html`${isStaff() ? html`<button class="icon-btn" aria-label="Import schedule" title="Import schedule" @click=${openImport}>${icon.upload}</button>` : nothing}<button class="icon-btn" aria-label="Add to my calendar" title="Add to my calendar" @click=${exportSheet}>${icon.download}</button>` })}
    <main class="page">
      ${seg([['month', 'Calendar'], ['list', 'Upcoming']], v.mode, (k) => { v.mode = k; render(); })}
      ${v.mode === 'month' ? html`
        <div class="panel" style="margin-top:14px;padding:12px">
          <div class="cal-head"><button class="icon-btn" aria-label="Previous month" @click=${() => shift(-1)}>${icon.left}</button>
            <h2><span class="slant">${first.toLocaleDateString('en-CA', { month: 'long', year: 'numeric' })}</span></h2>
            <button class="icon-btn" aria-label="Next month" @click=${() => shift(1)}>${icon.right}</button></div>
          <div class="cal" role="grid">
            ${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => html`<div class="dow">${d}</div>`)}
            ${weeks.map((d) => { const k = iso(d); const evs = byDay[k] || []; return html`<button class="day ${d.getMonth() !== m ? 'out' : ''} ${k === today() ? 'today' : ''} ${k === v.selDay ? 'sel' : ''}" aria-label="${d.toDateString()}, ${evs.length} events" @click=${() => { v.selDay = k; render(); }}>
              ${d.getDate()}<span class="dots">${evs.slice(0, 3).map((e) => html`<i class="ev-${e.type}"></i>`)}</span></button>`; })}
          </div>
        </div>
        <div class="section-h"><h2><span class="slant">${relDay(v.selDay)}</span></h2><span class="muted small">${fmtDate(v.selDay, { month: 'long', day: 'numeric' })}</span></div>
        ${dayEvents.length ? html`<div>${dayEvents.map((e) => eventCard(e))}</div>` : html`<div class="panel empty"><p style="margin:0">Nothing scheduled.</p>${isStaff() ? html`<button class="btn ghost sm" style="margin-top:10px" @click=${() => eventForm(null, { date: v.selDay })}>${icon.plus}Add event on this day</button>` : nothing}</div>`}
      ` : html`
        <div style="margin-top:14px">${list.length ? list.map((e) => eventCard(e)) : html`<div class="panel empty"><h3>No upcoming events</h3><p>${isStaff() ? 'Add games and practices, or import your league schedule.' : 'Your coach hasn’t posted the schedule yet.'}</p></div>`}</div>
      `}
    </main>
    ${isStaff() ? html`<button class="fab" aria-label="Add event" @click=${() => eventForm(null)}>${icon.plus}</button>` : nothing}
    ${tabbar('schedule')}`;
}
