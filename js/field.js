// The chalk-line diamond. One SVG used for scoring, lineups, spray charts and
// tapping where a ball was hit. Coordinates: 0–100 square, home plate at (50, 86).
import { html, svg, nothing } from '../vendor/lit-html/lit-html.js';

export const HOME = [50, 86];
export const BASE_XY = { 0: [50, 86], 1: [63.4, 72.6], 2: [50, 59.2], 3: [36.6, 72.6] };
export const POS_XY = { P: [50, 77.5], C: [50, 95], '1B': [67, 64.5], '2B': [59.5, 54], SS: [40.5, 54], '3B': [33, 64.5], LF: [21, 36], CF: [50, 25], RF: [79, 36] };

let uidN = 0;

function locFromEvent(e) {
  const el = e.currentTarget.ownerSVGElement || e.currentTarget;
  const pt = el.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(el.getScreenCTM().inverse());
  return { x: +(p.x / 100).toFixed(3), y: +(p.y / 100).toFixed(3) };
}

// Nearest defensive position to a tapped location (for suggesting the fielder).
export function nearestPos(loc) {
  if (!loc) return null;
  let best = null; let bd = 1e9;
  for (const [p, [x, y]] of Object.entries(POS_XY)) {
    const d = (x / 100 - loc.x) ** 2 + (y / 100 - loc.y) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

export const DOT_COLORS = { hit: '#6FB4FF', xbh: '#FFFFFF', out: '#8592A6', err: '#F2B544' };

export function fieldSVG(o = {}) {
  const id = `f${++uidN}`;
  const crop = o.crop || [0, 14, 100, 88]; // viewBox
  const chips = o.positions ? Object.entries(POS_XY) : [];
  return html`<svg class="field-svg" viewBox=${crop.join(' ')} role=${o.onTap ? 'button' : 'img'} aria-label=${o.label || 'Baseball field'}>
    ${svg`
    <defs>
      <pattern id="${id}m" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="3.5" height="7" fill="#ffffff" opacity=".035"/>
      </pattern>
      <radialGradient id="${id}g" cx="50%" cy="86%" r="80%">
        <stop offset="0" stop-color="#6FB4FF" stop-opacity=".16"/>
        <stop offset="1" stop-color="#6FB4FF" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect x="-10" y="0" width="120" height="110" fill="#0B1F3A"/>
    <path d="M50 86 L6.2 42.2 A62 62 0 0 1 93.8 42.2 Z" fill="#0F2B52"/>
    <path d="M50 86 L6.2 42.2 A62 62 0 0 1 93.8 42.2 Z" fill="url(#${id}m)"/>
    <path d="M50 86 L6.2 42.2 A62 62 0 0 1 93.8 42.2 Z" fill="url(#${id}g)"/>
    <path d="M50 86 L29.5 65.5 A21.6 21.6 0 0 1 70.5 65.5 Z" fill="#17396A"/>
    <path d="M50 83 L60.8 72.6 L50 62.2 L39.2 72.6 Z" fill="#0F2B52"/>
    <circle cx="50" cy="74" r="2.6" fill="#17396A"/>
    <circle cx="50" cy="88" r="6" fill="#17396A"/>
    <path class="chalk" d="M50 86 L4 40 M50 86 L96 40" stroke-width=".45"/>
    <path d="M6.2 42.2 A62 62 0 0 1 93.8 42.2" fill="none" stroke="#6FB4FF" stroke-opacity=".55" stroke-width=".7"/>
    <path class="chalk" d="M50 86 L63.4 72.6 L50 59.2 L36.6 72.6 Z" stroke-width=".35" stroke-opacity=".5"/>
    <rect class="chalk" x="45.4" y="84.2" width="2.6" height="4.6" stroke-width=".35"/>
    <rect class="chalk" x="52" y="84.2" width="2.6" height="4.6" stroke-width=".35"/>
    <rect x="49.1" y="73.7" width="1.8" height=".5" fill="#F4F8FF"/>
    <path d="M48.9 85.3 h2.2 v1 l-1.1 1.1 l-1.1 -1.1 z" fill="#F4F8FF"/>
    ${[1, 2, 3].map((b) => svg`<rect x="${BASE_XY[b][0] - 1.15}" y="${BASE_XY[b][1] - 1.15}" width="2.3" height="2.3" fill="${o.runners?.some((r) => r.base === b) ? '#6FB4FF' : '#F4F8FF'}" transform="rotate(45 ${BASE_XY[b][0]} ${BASE_XY[b][1]})"/>`)}
    `}
    ${o.onTap ? svg`<rect x="-10" y="0" width="120" height="110" fill="transparent" style="cursor:crosshair" @click=${(e) => o.onTap(locFromEvent(e))}/>` : nothing}
    ${(o.dots || []).map((d) => svg`<circle cx="${d.x * 100}" cy="${d.y * 100}" r="${d.r || 1.5}" fill="${d.color}" stroke="#06122A" stroke-width=".4" opacity=".95"/>`)}
    ${chips.map(([pos, [x, y]]) => {
      const lab = o.positions(pos);
      const tap = o.onPos ? (e) => { e.stopPropagation(); o.onPos(pos); } : null;
      const w = lab?.wide ? 19 : 13;
      return svg`<g class="pos-chip ${lab?.text ? '' : 'empty'} ${tap ? 'tap' : ''}" @click=${tap || (() => {})} role=${tap ? 'button' : 'presentation'}>
        <rect x="${x - w / 2}" y="${y - 3.8}" width="${w}" height="7.6" rx="1.8" stroke-width=".35" style=${lab?.hl ? 'fill:#1F5FD1;stroke:#6FB4FF' : ''}/>
        <text x="${x}" y="${y + 1.5}" font-size="${lab?.text ? 4.1 : 3.8}" text-anchor="middle">${lab?.text || pos}</text>
      </g>`;
    })}
    ${o.marker ? svg`<g pointer-events="none"><circle cx="${o.marker.x * 100}" cy="${o.marker.y * 100}" r="3.4" fill="none" stroke="#fff" stroke-width=".5" stroke-dasharray="1 1"/><circle cx="${o.marker.x * 100}" cy="${o.marker.y * 100}" r="1.6" fill="#fff"/></g>` : nothing}
    ${(o.runners || []).map((r) => {
      const [x, y] = BASE_XY[r.base];
      const lx = r.base === 1 ? x + 5.2 : r.base === 3 ? x - 5.2 : x;
      const ly = r.base === 2 ? y - 5.6 : y + 1.2;
      const anchor = r.base === 1 ? 'start' : r.base === 3 ? 'end' : 'middle';
      return svg`<g class="runner" @click=${(e) => { e.stopPropagation(); r.onTap?.(); }} role="button" aria-label="Runner on ${r.base}: ${r.label}">
        <circle class="ring" cx="${x}" cy="${y}" r="5.2"/>
        <circle class="core" cx="${x}" cy="${y}" r="3.3" stroke-width=".6"/>
        <text x="${x}" y="${y + 1.4}" font-size="3.8" text-anchor="middle">${r.num ?? ''}</text>
        <text class="lbl" x="${lx}" y="${ly}" font-size="3.1" text-anchor="${anchor}" style="paint-order:stroke;stroke:#06122A;stroke-width:.9px">${r.label}</text>
      </g>`;
    })}
    ${o.batter ? svg`<text x="50" y="${o.batterY || 99}" font-size="3.4" text-anchor="middle" fill="#cfe0ff" style="font-family:Barlow,sans-serif;font-weight:700;paint-order:stroke;stroke:#06122A;stroke-width:.9px">${o.batter}</text>` : nothing}
  </svg>`;
}

export function sprayDots(pas) {
  return pas.filter((p) => p.loc).map((p) => {
    const r = p.result;
    const color = ['2B', '3B', 'HR'].includes(r) ? DOT_COLORS.xbh : r === '1B' ? DOT_COLORS.hit : r === 'E' ? DOT_COLORS.err : DOT_COLORS.out;
    return { ...p.loc, color, r: ['2B', '3B', 'HR'].includes(r) ? 1.9 : 1.5 };
  });
}

export const sprayLegend = () => html`<div class="legend">
  <span><i class="dot" style="background:${DOT_COLORS.hit}"></i>Single</span>
  <span><i class="dot" style="background:${DOT_COLORS.xbh};border:1px solid #8592A6"></i>Extra-base hit</span>
  <span><i class="dot" style="background:${DOT_COLORS.out}"></i>Out</span>
  <span><i class="dot" style="background:${DOT_COLORS.err}"></i>Error</span>
</div>`;
