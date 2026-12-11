// Team chat: messages from staff and parents, plus automatic game updates.
import { html, nothing, S, render, isStaff, toast, guard, team, game as getGame, afterRender, nav, openSheet, closeSheet } from '../state.js';
import { appbar, tabbar, icon } from '../ui.js';
import { newId } from '../store.js';
import { badgeFor } from '../teams.js';

const READ_KEY = () => `wt-chat-read-${S.session?.uid || ''}`;
const lastRead = () => { try { return +localStorage.getItem(READ_KEY()) || 0; } catch { return 0; } };
function markRead() {
  const last = S.data.messages.at(-1)?.at || 0;
  try { localStorage.setItem(READ_KEY(), String(Math.max(last, lastRead()))); } catch { /* storage blocked */ }
  S.ui.unread = 0;
}
export const parentsCanPost = () => team().parentsCanPost !== false;
export const gameUpdatesOn = () => team().chatGameUpdates !== false;

// Called whenever the message list changes (from the live subscription).
let firstLoad = true;
export function onMessages(list) {
  const prevIds = new Set(S.data.messages.map((m) => m.id));
  S.data.messages = list;
  const me = S.session?.uid;
  if (S.route.name === 'chat') markRead();
  else S.ui.unread = list.filter((m) => m.at > lastRead() && m.uid !== me).length;
  if (!firstLoad && S.route.name !== 'chat') {
    const fresh = list.filter((m) => !prevIds.has(m.id) && m.uid !== me);
    const m = fresh.at(-1);
    if (m) {
      S.ui.chatBanner = { m, until: Date.now() + 4500 };
      setTimeout(() => { if (S.ui.chatBanner?.m === m) { S.ui.chatBanner = null; render(); } }, 4600);
    }
  }
  firstLoad = false;
  render();
}
export function resetChat() { firstLoad = true; }

export async function postMessage(text, extra = {}) {
  const t = text.trim();
  if (!t) return;
  const msg = { text: t.slice(0, 2000), uid: S.session.uid, by: S.session.name || (isStaff() ? 'Coach' : 'Parent'), role: S.session.role, at: Date.now(), kind: 'user', ...extra };
  await S.store.put('messages', extra.id || newId(), msg, { merge: false });
}

// Game updates from the scorer's phone. They are NOT shown in the team chat (the chat
// is for people talking); they only trigger phone notifications for people who want
// game alerts. Fixed ids so a second scorer or a redo never sends the same alert twice.
export function postGameUpdate(g, key, text, { force = false, ...extra } = {}) {
  if (!isStaff() || S.store.mode === 'demo') return;
  void force;
  const id = `g_${g.id}_${key}`;
  S.store.put('gameUpdates', id, { text, uid: S.session.uid, by: S.session.name || 'Scorekeeper', role: 'staff', at: Date.now(), kind: 'game', gameId: g.id, ...extra }, { merge: false }).catch((e) => console.warn('chat update', e));
}

export function chatBanner() {
  const b = S.ui.chatBanner;
  if (!b || S.route.name === 'chat') return nothing;
  const m = b.m;
  return html`<a class="chat-banner" href="#/chat" @click=${() => { S.ui.chatBanner = null; }}>
    ${icon.msg}<span class="grow"><b>${m.kind === 'game' ? 'Game update' : m.by}</b><span>${m.text}</span></span></a>`;
}

// Staff: clear the chat, or just part of it
function clearSheet() {
  const DAY = 86400000;
  const run = async (label, match) => {
    if (!confirm(`${label}? This removes them for everyone and can't be undone.`)) return;
    closeSheet();
    const n = await guard(() => S.store.clear('messages', match));
    if (n != null) toast(n ? `${n} message${n === 1 ? '' : 's'} deleted` : 'Nothing to delete');
  };
  const item = (label, note, fn, cls = '') => html`<button class=${cls} @click=${fn}><span class="ico">${icon.trash}</span><span class="grow">${label}<div class="tiny muted">${note}</div></span></button>`;
  openSheet({
    title: 'Clear chat',
    body: () => html`<div class="menu">
      ${item('Delete game updates', 'First pitch, inning scores and finals. People\'s messages stay.', () => run('Delete all game updates', (m) => m.kind === 'game'))}
      ${item('Delete messages older than 30 days', 'Keeps the last month of conversation.', () => run('Delete messages older than 30 days', (m) => (m.at || 0) < Date.now() - 30 * DAY))}
      ${item('Delete everything', 'Empties the team chat for everyone.', () => run('Delete every message in the team chat', () => true), 'accent')}
    </div>
    <p class="tiny muted" style="margin-bottom:0">To delete one message, tap it in the chat, then tap Delete.</p>`,
  });
}

const dayLabel = (ts) => {
  const d = new Date(ts); const t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - t) / 86400000);
  if (diff === 0) return 'Today'; if (diff === -1) return 'Yesterday';
  return d.toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' });
};
const timeLabel = (ts) => new Date(ts).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
const linkify = (text) => text.split(/(https?:\/\/\S+)/g).map((part, i) => (i % 2 ? html`<a href=${part} target="_blank" rel="noopener">${part}</a>` : part));

function scrollToEnd(smooth) {
  const go = () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  afterRender(() => { go(); setTimeout(go, 120); });
}

export function chatView() {
  markRead();
  const v = S.ui.view;
  v.draft ??= '';
  const me = S.session.uid;
  const canPost = isStaff() || parentsCanPost();
  const msgs = S.data.messages;
  if (!v.scrolled || v.count !== msgs.length) { scrollToEnd(v.scrolled); v.scrolled = true; v.count = msgs.length; }
  const send = async (e) => {
    e?.preventDefault();
    const text = v.draft; if (!text.trim()) return;
    v.draft = ''; render();
    const ta = document.querySelector('.composer textarea'); if (ta) ta.style.height = '';
    await guard(() => postMessage(text));
  };
  const remove = async (m) => { if (confirm('Delete this message for everyone?')) await guard(() => S.store.remove('messages', m.id), 'Message deleted'); };
  let lastDay = '';
  let lastBy = null;
  return html`
    ${appbar('Team chat', { actions: isStaff() && msgs.length ? html`<button class="icon-btn" aria-label="Clear chat" title="Clear chat" @click=${clearSheet}>${icon.trash}</button>` : nothing })}
    ${isStaff() && msgs.length && !v.hintSeen ? html`<p class="tiny muted chat-hint">Coaches can tap any message to delete it.</p>` : nothing}
    <main class="page chat-page">
      ${msgs.length ? nothing : html`<div class="panel empty"><h3>Say hi to the team</h3><p>Messages here go to everyone on the team. Game updates post here automatically.</p></div>`}
      <div class="chat-list">
        ${msgs.map((m) => {
          const day = dayLabel(m.at); const showDay = day !== lastDay; lastDay = day;
          const mine = m.uid === me && m.kind !== 'game';
          const cont = !showDay && lastBy === `${m.uid}|${m.kind}`; lastBy = `${m.uid}|${m.kind}`;
          const canDel = isStaff() || m.uid === me;
          const sel = v.sel === m.id;
          if (m.kind === 'game') {
            const g = getGame(m.gameId);
            return html`${showDay ? html`<div class="chat-day">${day}</div>` : nothing}
              <div class="chat-game ${sel ? 'sel' : ''}" @click=${() => { v.sel = sel ? null : m.id; render(); }}>
                <div class="row" style="gap:8px">${g ? html`${badgeFor('us', g, 20)}<span class="muted tiny">${g.homeAway === 'away' ? 'at' : 'vs'}</span>${badgeFor('them', g, 20)}` : icon.diamond}<span class="grow tiny muted">${m.title || 'Game update'}</span><span class="tiny muted">${timeLabel(m.at)}</span></div>
                <p>${linkify(m.text)}</p>
                ${g ? html`<a class="small" href="#/game/${g.id}/${m.link || (g.status === 'final' ? 'box' : 'score')}" @click=${(e) => e.stopPropagation()}>${g.status === 'final' ? 'Open the game summary' : 'Follow the game live'}</a>` : nothing}
                ${sel && canDel ? html`<button class="btn danger sm" style="margin-top:8px" @click=${(e) => { e.stopPropagation(); remove(m); }}>${icon.trash}Delete</button>` : nothing}
              </div>`;
          }
          return html`${showDay ? html`<div class="chat-day">${day}</div>` : nothing}
            <div class="msg ${mine ? 'mine' : ''} ${cont ? 'cont' : ''}" @click=${() => { v.sel = sel ? null : m.id; render(); }}>
              ${!mine && !cont ? html`<div class="who">${m.by}${m.role === 'staff' ? html`<span class="role">Coach</span>` : nothing}</div>` : nothing}
              <div class="bubble">${linkify(m.text)}</div>
              ${sel ? html`<div class="meta">${timeLabel(m.at)}${canDel ? html`<button class="del-pill" @click=${(e) => { e.stopPropagation(); remove(m); }}>${icon.trash}Delete</button>` : nothing}</div>` : nothing}
            </div>`;
        })}
        <div class="chat-end"></div>
      </div>
    </main>
    ${canPost ? html`<form class="composer" @submit=${send}>
      <textarea class="in" rows="1" placeholder="Message the team" .value=${v.draft} maxlength="2000"
        @input=${(e) => { const was = !!v.draft.trim(); v.draft = e.target.value; if (was !== !!v.draft.trim()) render(); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`; }}
        @keydown=${(e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); send(); } }}></textarea>
      <button class="btn" aria-label="Send" ?disabled=${!v.draft.trim()}>${icon.send}</button>
    </form>` : html`<div class="composer muted small" style="justify-content:center">Only coaches can post right now.</div>`}
    ${tabbar('chat')}`;
}
void nav; void toast;
