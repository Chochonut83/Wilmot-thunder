// Reusable UI pieces: icons, sheet + toast chrome, small components.
import { html, svg, nothing } from '../vendor/lit-html/lit-html.js';
import { S, closeSheet, player } from './state.js';

const I = (d) => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const icon = {
  home: I(svg`<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>`),
  cal: I(svg`<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>`),
  diamond: I(svg`<path d="M12 3 21 12l-9 9-9-9z"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>`),
  chart: I(svg`<path d="M5 20V11M12 20V4M19 20v-7"/>`),
  users: I(svg`<path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20"/><circle cx="10" cy="8" r="3.5"/><path d="M20 20v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 4.6a3.5 3.5 0 0 1 0 6.8"/>`),
  gear: I(svg`<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>`),
  plus: I(svg`<path d="M12 5v14M5 12h14"/>`),
  x: I(svg`<path d="M6 6l12 12M18 6 6 18"/>`),
  back: I(svg`<path d="M15 5l-7 7 7 7"/>`),
  chev: I(svg`<path d="M9 5l7 7-7 7"/>`),
  left: I(svg`<path d="M15 6l-6 6 6 6"/>`),
  right: I(svg`<path d="M9 6l6 6-6 6"/>`),
  undo: I(svg`<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>`),
  redo: I(svg`<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>`),
  more: I(svg`<circle cx="12" cy="5" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="19" r="1.3" fill="currentColor"/>`),
  pin: I(svg`<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>`),
  clock: I(svg`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`),
  edit: I(svg`<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>`),
  trash: I(svg`<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>`),
  upload: I(svg`<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>`),
  download: I(svg`<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>`),
  print: I(svg`<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>`),
  msg: I(svg`<path d="M4 5h16v11H9l-5 4z"/>`),
  bolt: I(svg`<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>`),
  swap: I(svg`<path d="M7 4 3 8l4 4"/><path d="M3 8h14M17 20l4-4-4-4"/><path d="M21 16H7"/>`),
  check: I(svg`<path d="m5 12 5 5 9-10"/>`),
  list: I(svg`<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1" fill="currentColor"/><circle cx="3.5" cy="12" r="1" fill="currentColor"/><circle cx="3.5" cy="18" r="1" fill="currentColor"/>`),
  up: I(svg`<path d="m6 15 6-6 6 6"/>`),
  down: I(svg`<path d="m6 9 6 6 6-6"/>`),
  eye: I(svg`<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>`),
  out: I(svg`<path d="M15 4h4v16h-4M10 17l5-5-5-5M15 12H3"/>`),
  bat: I(svg`<path d="M20.5 3.5c-1-1-2.4-.6-3.6.6L8 13l3 3 8.9-8.9c1.2-1.2 1.6-2.6.6-3.6z"/><path d="m8 13-4.5 4.5a1.4 1.4 0 0 0 2 2L10 15"/>`),
  camera: I(svg`<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>`),
  image: I(svg`<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>`),
  bell: I(svg`<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>`),
  link: I(svg`<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>`),
  send: I(svg`<path d="M4 12 20 4l-6 16-3-7z"/><path d="m11 13 9-9"/>`),
  share: I(svg`<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v7h14v-7"/>`),
  runner: I(svg`<circle cx="14" cy="4.5" r="2"/><path d="m7 21 3-6 3 2v5M5 11l3-3h5l3 4 3 1M10 15l2-6"/>`),
};

export const jersey = (num, cls = '') => html`<span class="jersey ${cls}"><span>${num ?? '–'}</span></span>`;

export function chrome() {
  const sh = S.ui.sheet;
  return html`
    ${sh ? html`<div class="scrim" @click=${(e) => { if (e.target === e.currentTarget) closeSheet(); }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label=${sh.title}>
        <div class="sheet-h"><h2><span class="slant">${sh.title}</span></h2>${sh.headExtra ? sh.headExtra() : nothing}<button class="icon-btn" aria-label="Close" @click=${closeSheet}>${icon.x}</button></div>
        <div class="sheet-b">${sh.body()}</div>
        ${sh.foot ? html`<div class="sheet-f">${sh.foot()}</div>` : nothing}
      </div></div>` : nothing}
    ${S.ui.toast ? html`<div class="toast ${S.ui.toast.kind}" role="status">${S.ui.toast.msg}</div>` : nothing}`;
}

export function seg(options, value, onPick, cls = '') {
  return html`<div class="seg ${cls}" role="tablist">${options.map(([v, label]) => html`<button role="tab" aria-selected=${v === value} class=${v === value ? 'on' : ''} @click=${() => onPick(v)}>${label}</button>`)}</div>`;
}

export function appbar(title, { back, actions } = {}) {
  return html`<header class="appbar">
    ${back ? html`<button class="icon-btn back" aria-label="Back" @click=${back}>${icon.back}</button>` : html`<img class="mark" src="assets/logo.png" alt="Wilmot Thunder">`}
    <h1><span class="slant">${title}</span></h1>
    ${actions || nothing}
  </header>`;
}

export function tabbar(active, dark = false) {
  const tabs = [
    ['home', '#/home', 'Home', icon.home],
    ['schedule', '#/schedule', 'Schedule', icon.cal],
    ['games', '#/games', 'Games', icon.diamond],
    ['chat', '#/chat', 'Chat', icon.msg],
    ['stats', '#/stats', 'Stats', icon.chart],
    ['team', '#/team', 'Team', icon.users],
  ];
  const unread = S.ui.unread || 0;
  return html`<nav class="tabbar ${dark ? 'dark' : ''}" aria-label="Main">${tabs.map(([k, href, label, ic]) => html`<a href=${href} class=${active === k ? 'on' : ''} aria-current=${active === k ? 'page' : 'false'}>${ic}<span>${label}</span>${k === 'chat' && unread && active !== 'chat' ? html`<i class="badge" aria-label="${unread} unread">${unread > 99 ? '99+' : unread}</i>` : nothing}</a>`)}</nav>`;
}

export const playerLabel = (id) => { const p = player(id); return p ? `#${p.number ?? ''} ${p.first} ${p.last}` : ''; };
