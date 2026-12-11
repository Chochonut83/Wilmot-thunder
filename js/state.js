// Shared app state, rendering, navigation and small UI services.
import { html, render as litRender, nothing } from '../vendor/lit-html/lit-html.js';
import { replay } from './engine.js';
import { TEAM } from './config.js';

export { html, nothing };

export const S = {
  store: null,
  session: null,
  ready: false,
  data: { players: [], events: [], games: [], rsvps: [], opponents: [], members: [], settings: [], messages: [] },
  route: { name: 'home', params: {} },
  ui: { sheet: null, toast: null, redo: {}, view: {} },
};

// ── lookups ────────────────────────────────────────────────────────────────
export const isStaff = () => S.session?.role === 'staff';
export const team = () => ({ ...TEAM, ...(S.data.settings.find((x) => x.id === 'team') || {}) });
const maps = new WeakMap();
function mapOf(arr) { let m = maps.get(arr); if (!m) { m = new Map(arr.map((x) => [x.id, x])); maps.set(arr, m); } return m; }
export const player = (id) => mapOf(S.data.players).get(id);
export const game = (id) => mapOf(S.data.games).get(id);
export const event = (id) => mapOf(S.data.events).get(id);
export const opponent = (id) => mapOf(S.data.opponents).get(id);
export const roster = () => S.data.players.filter((p) => p.active !== false).sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
export const pName = (p) => (p ? `${p.first || ''} ${p.last || ''}`.trim() : '');
export const pShort = (p) => (p ? `${p.first ? p.first[0] + '. ' : ''}${p.last || p.first || ''}` : '');

// Name resolver for a game: our roster plus that game's opponent roster
export function namer(g) {
  const opp = new Map((g?.oppRoster || []).map((o) => [o.id, o]));
  const full = (id) => { const p = player(id); if (p) return pName(p); const o = opp.get(id); return o ? (o.name || `#${o.number}`) : 'Unknown'; };
  const short = (id) => { const p = player(id); if (p) return pShort(p); const o = opp.get(id); if (!o) return 'Unknown'; const parts = (o.name || '').trim().split(/\s+/); return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : (o.name || `#${o.number}`); };
  const num = (id) => { const p = player(id); if (p) return p.number; return opp.get(id)?.number; };
  return { full, short, num };
}

const replays = new WeakMap();
export function stateOf(g) {
  let s = replays.get(g);
  if (!s) { s = replay(g, { name: namer(g).full }); replays.set(g, s); }
  return s;
}

// ── rendering ──────────────────────────────────────────────────────────────
let root = null; let viewFn = null; let queued = false;
const afterQ = [];
export function mount(el, fn) { root = el; viewFn = fn; render(); }
export function render() {
  if (queued) return; queued = true;
  requestAnimationFrame(() => {
    queued = false;
    if (root) litRender(viewFn(), root);
    afterQ.splice(0).forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  });
}
// Run once after the next render (for animations that need the new DOM).
export function afterRender(fn) { afterQ.push(fn); }
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function nav(hash) { if (location.hash !== hash) location.hash = hash; else render(); }

let toastTimer;
export function toast(msg, kind = '') {
  S.ui.toast = { msg, kind }; render();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { S.ui.toast = null; render(); }, kind === 'warn' ? 4200 : 2600);
}

// Sheets: { title, body(): tpl, foot?(): tpl, wide? }
export function openSheet(sheet) { S.ui.sheet = sheet; document.body.style.overflow = 'hidden'; render(); }
export function closeSheet() { const s = S.ui.sheet; S.ui.sheet = null; document.body.style.overflow = ''; s?.onClose?.(); render(); }

export async function guard(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { console.error(e); toast(e.message || 'Something went wrong. Try again.', 'warn'); return null; }
}

// ── formatting ─────────────────────────────────────────────────────────────
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const parseDate = (iso) => { const [y, m, d] = (iso || '').split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const fmtDate = (iso, opts = { weekday: 'short', month: 'short', day: 'numeric' }) => (iso ? parseDate(iso).toLocaleDateString('en-CA', opts) : '');
export const fmtTime = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`;
};
export const daysUntil = (iso) => Math.round((parseDate(iso) - parseDate(today())) / 86400000);
export const relDay = (iso) => {
  const n = daysUntil(iso);
  if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return fmtDate(iso, { weekday: 'long' });
  return fmtDate(iso, { weekday: 'short', month: 'short', day: 'numeric' });
};
export const typeLabel = { game: 'Game', practice: 'Practice', tournament: 'Tournament', other: 'Event' };
export const esc = (s) => String(s ?? '');
