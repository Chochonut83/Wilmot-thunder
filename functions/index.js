// Wilmot Thunder server side (Firebase Cloud Functions)
//  • notifyMessage  – push for new chat messages and game updates
//  • notifySchedule – push when a game or practice is added, changed or cancelled
//  • calendar       – live .ics feed that calendar apps subscribe to
const { onDocumentCreated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onRequest } = require('firebase-functions/v2/https');
const { setGlobalOptions, logger } = require('firebase-functions/v2');
const admin = require('firebase-admin');

admin.initializeApp();
setGlobalOptions({ maxInstances: 5, region: 'us-central1' });
const db = admin.firestore();

const SITE = 'https://chochonut83.github.io/Wilmot-thunder/';
const TZ = 'America/Toronto';
// What each person gets unless they change it in Settings
const DEFAULTS = { chat: true, games: true, innings: false, schedule: true };

async function teamName(team) {
  const s = await db.doc(`teamsPublic/${team}`).get();
  return (s.exists && s.data().name) || 'Thunder';
}

// Send to every member who has notifications on for this type.
async function sendToTeam(team, { type, title, body, link, exceptUid, tag }) {
  const snap = await db.collection(`teams/${team}/members`).get();
  const targets = [];
  snap.forEach((d) => {
    if (d.id === exceptUid) return;
    const m = d.data();
    const pref = (m.notify || {})[type];
    if (!(pref === undefined ? DEFAULTS[type] : pref)) return;
    for (const token of m.pushTokens || []) targets.push({ uid: d.id, token });
  });
  if (!targets.length) return 0;
  const url = `${SITE}${link || ''}`;
  const bad = [];
  for (let i = 0; i < targets.length; i += 500) {
    const chunk = targets.slice(i, i + 500);
    const res = await admin.messaging().sendEachForMulticast({
      tokens: chunk.map((x) => x.token),
      data: { title, body: body.slice(0, 300), link: url, tag: tag || type },
      webpush: { headers: { Urgency: 'high', TTL: '86400' }, fcmOptions: { link: url } },
    });
    res.responses.forEach((r, j) => {
      const code = r.error?.code || '';
      if (!r.success && /registration-token-not-registered|invalid-registration-token|invalid-argument/.test(code)) bad.push(chunk[j]);
    });
  }
  // Forget phones that have uninstalled or turned notifications off
  await Promise.all(bad.map((b) => db.doc(`teams/${team}/members/${b.uid}`).update({ pushTokens: admin.firestore.FieldValue.arrayRemove(b.token) }).catch(() => {})));
  return targets.length - bad.length;
}

// Chat messages (people only)
exports.notifyMessage = onDocumentCreated('teams/{team}/messages/{id}', async (event) => {
  const m = event.data?.data();
  if (!m || m.kind === 'game') return;
  await sendToTeam(event.params.team, { type: 'chat', title: `${m.by || 'Team chat'}${m.role === 'staff' ? ' (Coach)' : ''}`, body: m.text, link: '#/chat', exceptUid: m.uid, tag: 'chat' });
});

// Game alerts from the scorer's phone: first pitch, inning scores, final, messages from the game
exports.notifyGame = onDocumentCreated('teams/{team}/gameUpdates/{id}', async (event) => {
  const m = event.data?.data();
  if (!m) return;
  const team = event.params.team;
  const name = await teamName(team);
  const inning = /^End of/.test(m.title || '');
  await sendToTeam(team, {
    type: inning ? 'innings' : 'games',
    title: `${name}: ${m.title || 'Game update'}`,
    body: m.text,
    link: `#/game/${m.gameId}/${m.link || 'score'}`,
    exceptUid: m.uid,
    tag: `game-${m.gameId}`,
  });
});

// ── schedule changes ──────────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, '0');
function todayIso() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}
const fmtDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const fmtTime = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`; };
const LABEL = { game: 'Game', practice: 'Practice', tournament: 'Tournament', other: 'Event' };
const evTitle = (e) => e.title || (e.type === 'game' ? `${e.homeAway === 'away' ? '@' : 'vs'} ${e.opponent || 'TBD'}` : LABEL[e.type] || 'Event');
const when = (e) => `${fmtDate(e.date)}${e.start ? `, ${fmtTime(e.start)}` : ''}`;

// At most 3 schedule pushes per 2 minutes per team, then one summary, so a
// schedule import doesn't buzz everyone's phone 30 times.
async function allowScheduleNotice(team) {
  const ref = db.doc(`teams/${team}/private/notify`);
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const now = Date.now();
    let { start = 0, count = 0 } = s.exists ? s.data() : {};
    if (now - start > 120000) { start = now; count = 0; }
    count++;
    tx.set(ref, { start, count }, { merge: true });
    return count <= 3 ? 'one' : count === 4 ? 'summary' : 'skip';
  });
}

exports.notifySchedule = onDocumentWritten('teams/{team}/events/{id}', async (event) => {
  const before = event.data?.before?.exists ? event.data.before.data() : null;
  const after = event.data?.after?.exists ? event.data.after.data() : null;
  const team = event.params.team;
  const today = todayIso();
  const e = after || before;
  if (!e || (e.date || '') < today) return; // past events don't matter
  let title; let body;
  if (!before) { title = `New ${(LABEL[e.type] || 'event').toLowerCase()} added`; body = `${evTitle(e)}, ${when(e)}${e.location ? ` at ${e.location}` : ''}`; }
  else if (!after) { title = `Cancelled: ${evTitle(before)}`; body = `${when(before)} is off the schedule.`; }
  else {
    const changed = ['date', 'start', 'end', 'location', 'type', 'opponent', 'title', 'homeAway'].filter((k) => (before[k] || '') !== (after[k] || ''));
    if (!changed.length) return; // e.g. a game being linked, notes edited
    title = `Schedule change: ${evTitle(after)}`;
    const bits = [];
    if (changed.includes('date') || changed.includes('start')) bits.push(`now ${when(after)} (was ${when(before)})`);
    if (changed.includes('location')) bits.push(`at ${after.location || 'a location to be confirmed'}`);
    body = bits.length ? `${cap(bits.join(', '))}.` : `Updated: ${when(after)}${after.location ? ` at ${after.location}` : ''}.`;
  }
  const ok = await allowScheduleNotice(team);
  if (ok === 'skip') return;
  if (ok === 'summary') { title = 'Schedule updated'; body = 'Several games and practices were changed. Open the app for the full schedule.'; }
  await sendToTeam(team, { type: 'schedule', title, body, link: '#/schedule', tag: ok === 'summary' ? 'schedule' : `event-${event.params.id}` });
});
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ── live calendar feed ────────────────────────────────────────────────────
const icsEsc = (s) => String(s || '').replace(/[,;\\]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');
const fold = (line) => { const out = []; let l = line; while (l.length > 74) { out.push(l.slice(0, 74)); l = ` ${l.slice(74)}`; } out.push(l); return out.join('\r\n'); };
const nextDay = (iso) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`; };
const VTZ = ['BEGIN:VTIMEZONE', `TZID:${TZ}`, 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'TZNAME:EDT', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'TZNAME:EST', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD', 'END:VTIMEZONE'];

exports.calendar = onRequest({ cors: true }, async (req, res) => {
  const team = String(req.query.team || '').replace(/[^a-z0-9-]/gi, '');
  const token = String(req.query.t || '');
  if (!team || token.length < 16) { res.status(400).send('Missing calendar link details.'); return; }
  const conf = await db.doc(`teams/${team}/settings/calendar`).get();
  if (!conf.exists || conf.data().token !== token) { res.status(404).send('This calendar link is no longer valid. Get a new one from the team app.'); return; }
  const pub = await db.doc(`teamsPublic/${team}`).get();
  const name = (pub.exists && pub.data().name) || 'Thunder';
  const division = (pub.exists && pub.data().division) || '';
  const from = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  const evs = (await db.collection(`teams/${team}/events`).where('date', '>=', from).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${name}//Team Hub//EN`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEsc(`${name} ${division}`.trim())}`, `X-WR-TIMEZONE:${TZ}`, 'X-PUBLISHED-TTL:PT1H', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', ...VTZ];
  for (const e of evs.sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')))) {
    const d = e.date.replace(/-/g, '');
    lines.push('BEGIN:VEVENT', `UID:${e.id}@wilmot-thunder`, `DTSTAMP:${stamp}`);
    if (e.start) {
      const end = e.end && e.end > e.start ? e.end : e.start;
      lines.push(`DTSTART;TZID=${TZ}:${d}T${e.start.replace(':', '')}00`, `DTEND;TZID=${TZ}:${d}T${end.replace(':', '')}00`);
    } else lines.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${nextDay(e.date)}`);
    lines.push(fold(`SUMMARY:${icsEsc(`${name}: ${evTitle(e)}`)}`));
    if (e.location) lines.push(fold(`LOCATION:${icsEsc(e.location)}`));
    if (e.notes) lines.push(fold(`DESCRIPTION:${icsEsc(e.notes)}`));
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  res.set('Content-Type', 'text/calendar; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=300');
  res.set('Content-Disposition', 'inline; filename="wilmot-thunder.ics"');
  res.send(lines.join('\r\n'));
});

logger.debug('Wilmot Thunder functions loaded');
