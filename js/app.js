import { createStore, COLLECTIONS } from './store.js';
import { S, html, mount, render, isStaff } from './state.js';
import { chrome } from './ui.js';
import { loginView, setupView, pickPlayersView } from './views/login.js';
import { homeView } from './views/home.js';
import { scheduleView } from './views/schedule.js';
import { gamesView } from './views/games.js';
import { gameView } from './views/game.js';
import { statsView, playerView } from './views/stats.js';
import { teamView } from './views/team.js';
import { settingsView } from './views/settings.js';
import { opponentsView, opponentView } from './views/opponents.js';
import { chatView, onMessages, chatBanner, resetChat } from './views/chat.js';

let unsubs = [];
function subscribe() {
  unsubs.forEach((u) => u());
  unsubs = COLLECTIONS.filter((c) => c !== 'members' || isStaff()).map((c) => S.store.watch(c, (list) => { S.data[c] = list; render(); }));
  resetChat();
  unsubs.push(S.store.watchRecent('messages', 'at', 300, onMessages));
}
function onJoined() { S.ui.view = {}; subscribe(); if (!location.hash) location.hash = '#/home'; render(); }
async function signOut() {
  if (!confirm('Sign out? You will need the team code to get back in.')) return;
  unsubs.forEach((u) => u()); unsubs = [];
  await S.store.signOut();
  S.session = null;
  for (const k of Object.keys(S.data)) S.data[k] = [];
  location.hash = '';
  render();
}

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  S.route = { name: parts[0] || 'home', params: parts.slice(1) };
}
window.addEventListener('hashchange', () => {
  const prev = S.route;
  parseRoute();
  if (prev.name !== S.route.name || prev.params[0] !== S.route.params[0]) { S.ui.view = {}; window.scrollTo(0, 0); }
  render();
});

function page() {
  const r = S.route;
  switch (r.name) {
    case 'schedule': return scheduleView();
    case 'games': return gamesView();
    case 'game': return gameView(r.params[0], r.params[1]);
    case 'stats': return statsView();
    case 'player': return playerView(r.params[0]);
    case 'team': return teamView();
    case 'settings': return settingsView(signOut);
    case 'opponents': return opponentsView();
    case 'chat': return chatView();
    case 'opponent': return opponentView(r.params[0]);
    default: return homeView();
  }
}

function updateBar() {
  if (!S.ui.updateReady) return '';
  return html`<button class="update-bar" @click=${() => location.reload()}>A new version of the app is ready. <b>Tap to update</b></button>`;
}

function view() {
  if (!S.ready) return html`<div class="login" style="justify-content:center;align-items:center"><img class="app-art" src="assets/app-art.jpg" alt="Loading Wilmot Thunder Stats" style="width:240px;position:relative;z-index:1"></div>${chrome()}`;
  if (S.fatal) return html`<main class="page" style="padding-top:60px"><h1>Can't connect</h1><p class="muted">${S.fatal}</p><button class="btn" @click=${() => location.reload()}>Try again</button></main>`;
  if (!S.session) return html`${S.ui.setup ? setupView(onJoined) : loginView(onJoined)}${chrome()}`;
  const needsPick = !isStaff() && !(S.session.players || []).length && !S.ui.skipPick && S.data.players.length && !localStorage.getItem('wt-skip-pick');
  if (needsPick) return html`${pickPlayersView(() => { localStorage.setItem('wt-skip-pick', '1'); })}${chrome()}`;
  return html`<div class="shell">${page()}</div>${chatBanner()}${updateBar()}${chrome()}`;
}

async function start() {
  parseRoute();
  mount(document.getElementById('app'), view);
  try {
    S.store = await createStore();
    S.session = await S.store.init();
    if (S.session) subscribe();
    else if (await S.store.needsSetup()) S.ui.setup = true;
  } catch (e) {
    console.error(e);
    S.fatal = 'The team database could not be reached. Check your connection and try again.';
  }
  S.ready = true;
  render();
}
start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Spot a newer version of the app (each GitHub publish writes version.json) and offer a refresh.
let loadedVersion = null;
async function checkVersion() {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const { v } = await r.json();
    if (!loadedVersion) { loadedVersion = v; return; }
    if (v !== loadedVersion && !S.ui.updateReady) {
      S.ui.updateReady = true;
      navigator.serviceWorker?.getRegistration().then((reg) => reg?.update()).catch(() => {});
      render();
    }
  } catch { /* offline */ }
}
checkVersion();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkVersion(); });
setInterval(checkVersion, 5 * 60 * 1000);
