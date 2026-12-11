// Turning push notifications on for this phone, and choosing what to hear about.
import { html, nothing, S, render, toast, guard } from './state.js';
import { VAPID_KEY } from './config.js';
import { icon } from './ui.js';

export const NOTIFY_TYPES = [
  ['chat', 'Team chat', 'New messages from coaches and parents'],
  ['games', 'Game start and final', 'First pitch, the final score and recap, messages from the game'],
  ['innings', 'Score after each inning', 'An update at the end of every inning'],
  ['schedule', 'Schedule changes', 'Games and practices added, moved or cancelled'],
];
export const NOTIFY_DEFAULTS = { chat: true, games: true, innings: false, schedule: true };
const TOKEN_KEY = 'wt-push-token';

export function pushStatus() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let token = null; try { token = localStorage.getItem(TOKEN_KEY); } catch { /* blocked */ }
  const permission = 'Notification' in window ? Notification.permission : 'unsupported';
  const on = !!token && permission === 'granted' && (S.session?.pushTokens || []).includes(token);
  return { ios, standalone, supported, permission, on, token, needsHomeScreen: ios && !standalone };
}

export async function enablePush() {
  const st = pushStatus();
  if (st.needsHomeScreen) throw new Error('On iPhone, add the app to your home screen first, then open it from there.');
  if (!st.supported) throw new Error("This browser can't receive notifications. Try Chrome on Android or the home-screen app on iPhone.");
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notifications are blocked for this site. Allow them in your browser or phone settings, then try again.');
  const reg = await navigator.serviceWorker.register('sw.js');
  await navigator.serviceWorker.ready;
  const token = await S.store.pushToken(VAPID_KEY, reg);
  if (!token) throw new Error("Couldn't set up notifications. Try again in a moment.");
  await S.store.addPushToken(token);
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* blocked */ }
  if (!S.session.notify) await S.store.updateMe({ notify: { ...NOTIFY_DEFAULTS } });
}

export async function disablePush() {
  const { token } = pushStatus();
  if (token) await S.store.removePushToken(token);
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* blocked */ }
}

// Settings panel
export function notifyPanel() {
  const st = pushStatus();
  const prefs = { ...NOTIFY_DEFAULTS, ...(S.session.notify || {}) };
  const setPref = (k, v) => guard(() => S.store.updateMe({ notify: { ...prefs, [k]: v } }));
  const turnOn = async () => {
    S.ui.pushBusy = true; render();
    await guard(enablePush, 'Notifications are on for this phone');
    S.ui.pushBusy = false; render();
  };
  return html`<div class="panel">
    ${st.on ? html`<div class="row between"><span><b>On for this phone</b><div class="small muted">Choose what you hear about below.</div></span>
        <button class="btn ghost sm" @click=${() => guard(disablePush, 'Notifications off for this phone').then(render)}>Turn off</button></div>`
      : st.needsHomeScreen ? html`<b>On iPhone, notifications need the home-screen app</b>
        <ol class="small" style="margin:8px 0 0;padding-left:20px;line-height:1.6">
          <li>In Safari, tap the Share button ${icon.share}</li>
          <li>Choose <b>Add to Home Screen</b>, then <b>Add</b></li>
          <li>Open Thunder Stats from your home screen and come back here</li></ol>
        <p class="tiny muted" style="margin-bottom:0">You'll need to enter the team code once more in the home-screen app.</p>`
      : st.permission === 'denied' ? html`<b>Notifications are blocked</b><p class="small muted" style="margin:6px 0 0">Allow notifications for this site in your browser or phone settings, then come back and turn them on.</p>`
      : html`<div class="row between"><span><b>Get notified</b><div class="small muted">Chat messages, game updates and schedule changes.</div></span>
        <button class="btn sm" ?disabled=${S.ui.pushBusy} @click=${turnOn}>${S.ui.pushBusy ? 'Turning on…' : 'Turn on'}</button></div>`}
    <div class="stack" style="margin-top:14px">
      ${NOTIFY_TYPES.map(([k, label, note]) => html`<label class="row between"><span><b>${label}</b><div class="small muted">${note}</div></span>
        <input type="checkbox" class="switch" .checked=${!!prefs[k]} @change=${(e) => setPref(k, e.target.checked)}></label>`)}
    </div>
    ${S.store.mode === 'demo' ? html`<p class="tiny muted" style="margin:10px 0 0">Demo mode: notifications only work on the real team app.</p>` : nothing}
  </div>`;
}

// A one-time nudge on the home screen
export function notifyNudge() {
  const st = pushStatus();
  let dismissed = false; try { dismissed = !!localStorage.getItem('wt-push-nudge'); } catch { /* blocked */ }
  if (st.on || dismissed || !st.supported && !st.needsHomeScreen || st.permission === 'denied' || S.store.mode === 'demo') return nothing;
  return html`<div class="panel row" style="margin-top:12px;gap:12px">${icon.bell}<span class="grow"><b>Get game and schedule alerts</b>
    <div class="small muted">${st.needsHomeScreen ? 'Add the app to your home screen to get notifications on iPhone.' : 'Chat messages, final scores and schedule changes.'}</div></span>
    <a class="btn sm" href="#/settings">Set up</a>
    <button class="icon-btn" aria-label="Dismiss" @click=${() => { try { localStorage.setItem('wt-push-nudge', '1'); } catch { /* blocked */ } render(); }}>${icon.x}</button></div>`;
}
void toast;
