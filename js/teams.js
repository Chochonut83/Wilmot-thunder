// Team identity helpers: logos, colours, short names for the linescore.
import { html } from '../vendor/lit-html/lit-html.js';
import { S, opponent, team } from './state.js';

export const OPP_COLORS = ['#C8102E', '#E35205', '#F1B434', '#2E8B57', '#006B5E', '#00843D', '#4B2E83', '#7A1F5C', '#5B6B82', '#1D1D1D', '#8B5E34', '#0081C6'];
export const DEFAULT_OPP_COLOR = '#5B6B82';

export const oppOf = (g) => (g?.opponentId && opponent(g.opponentId)) || S.data.opponents.find((o) => o.name === g?.opponent) || null;

function rgb(hex) {
  const h = (hex || '').replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0);
}
const lum = (hex) => {
  const [r, g, b] = rgb(hex).map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
function mix(hex, toward, amt) {
  const a = rgb(hex); const b = rgb(toward);
  return `#${a.map((c, i) => Math.round(c + (b[i] - c) * amt).toString(16).padStart(2, '0')).join('')}`;
}
// Text colour to use on top of a colour
export const inkOn = (hex) => (contrast(hex, '#ffffff') >= 3 ? '#ffffff' : '#0D1A2D');
// The colour darkened until it reads as text on a white background
export function textTone(hex) {
  let c = hex || DEFAULT_OPP_COLOR;
  for (let i = 0; i < 10 && contrast(c, '#ffffff') < 4.5; i++) c = mix(c, '#000000', 0.15);
  return c;
}

export const oppColor = (opp) => opp?.color || DEFAULT_OPP_COLOR;
export function abbrOf(name, opp) {
  if (opp?.abbr) return opp.abbr.toUpperCase();
  const words = (name || 'OPP').replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  return words.map((w) => w[0]).join('').slice(0, 4).toUpperCase();
}
const initials = (name) => (name || '?').replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

// Small team badge. size in px (height).
export function oppBadge(opp, name, size = 28) {
  if (opp?.logo) return html`<img class="tbadge" src=${opp.logo} alt="" style="height:${size}px;width:${size}px">`;
  const c = oppColor(opp);
  return html`<span class="tbadge mono" aria-hidden="true" style="height:${size}px;width:${size}px;background:${c};color:${inkOn(c)};font-size:${Math.round(size * 0.42)}px">${initials(opp?.name || name)}</span>`;
}
export const usBadge = (size = 28) => html`<img class="tbadge us" src="assets/logo.png" alt="" style="height:${size}px">`;
export const badgeFor = (side, g, size) => (side === 'us' ? usBadge(size) : oppBadge(oppOf(g), g.opponent, size));
export const sideName = (side, g) => (side === 'us' ? team().name : g.opponent);

// Shrink an uploaded logo to a small PNG data URL that fits in the team record.
// Optionally turns a plain white background transparent.
export async function processLogo(file, { clearWhite = true, max = 160 } = {}) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale)); const h = Math.max(1, Math.round(bmp.height * scale));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h); const d = img.data;
  const isWhite = (i) => d[i + 3] > 0 && d[i] > 232 && d[i + 1] > 232 && d[i + 2] > 232;
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + w - 1) * 4];
  const whiteBg = corners.filter(isWhite).length >= 3;
  if (clearWhite && whiteBg) {
    // flood fill from the edges so white inside the logo is kept
    const seen = new Uint8Array(w * h); const stack = [];
    for (let x = 0; x < w; x++) { stack.push(x, (h - 1) * w + x); }
    for (let y = 0; y < h; y++) { stack.push(y * w, y * w + w - 1); }
    while (stack.length) {
      const p = stack.pop();
      if (seen[p]) continue; seen[p] = 1;
      if (!isWhite(p * 4)) continue;
      d[p * 4 + 3] = 0;
      const x = p % w; const y = (p / w) | 0;
      if (x > 0) stack.push(p - 1); if (x < w - 1) stack.push(p + 1);
      if (y > 0) stack.push(p - w); if (y < h - 1) stack.push(p + w);
    }
    ctx.putImageData(img, 0, 0);
  }
  // Average colour of the logo (ignoring white/transparent/near-black) to suggest a team colour
  let r = 0; let g = 0; let b = 0; let n = 0;
  for (let i = 0; i < d.length; i += 16) {
    if (d[i + 3] < 200) continue;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]); const mn = Math.min(d[i], d[i + 1], d[i + 2]);
    if (mx - mn < 40) continue; // greys
    r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
  }
  const suggest = n > 20 ? `#${[r, g, b].map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('')}` : null;
  return { dataUrl: c.toDataURL('image/png'), suggest };
}
