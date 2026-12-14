// Game-screen effects: runners moving base to base, the ball flying to where it
// was hit, the end-of-half pop-up and vibration. Plays for the scorer and for
// everyone following live, whenever exactly one new event arrives.
import { S, render, afterRender, reducedMotion, team } from './state.js';
import { replay, ordinal, limitApplies } from './engine.js';
import { BASE_XY } from './field.js';

const seen = {}; // gameId -> log length already shown
const SEG = 340; // ms per base

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};
const xy = (b) => BASE_XY[b === 4 ? 0 : b];
const tr = ([x, y], extra = '') => `translate(${x}px, ${y}px)${extra}`;

// Called while rendering a game. Decides whether something new happened.
export function noteGame(g, s, opts) {
  const n = (g.log || []).length;
  const prevLen = seen[g.id];
  seen[g.id] = n;
  if (prevLen == null || n !== prevLen + 1) return;
  const ev = g.log[n - 1];
  const prev = replay({ ...g, log: g.log.slice(0, -1) }, { name: (x) => x });
  const halfEnded = s.feed.slice(prev.feed.length).find((f) => f.kind === 'half-end');
  if (opts.isScorer) buzz(prev, s, !!halfEnded);
  const moves = s.lastMoves || [];
  const loc = ev.t === 'pitch' && ev.k === 'X' ? ev.play?.loc : null;
  const animate = opts.onField && !reducedMotion() && (moves.length || loc);
  let dur = 0;
  if (animate) {
    // Hide runners who end on a base until their ghost arrives
    S.ui.fxHide = { gameId: g.id, bases: new Set(moves.filter((m) => m.to >= 1 && m.to <= 3).map((m) => m.to)) };
    dur = estimate(moves, loc, ev.play?.traj);
    afterRender(() => play(g, moves, loc, ev.play?.traj, opts.num));
    setTimeout(() => { if (S.ui.fxHide?.gameId === g.id) { S.ui.fxHide = null; render(); } }, dur + 30);
  }
  // Pop-ups, shown one after another once the runners have finished moving
  const pops = [];
  const fresh = s.feed.slice(prev.feed.length);
  const k = fresh.find((f) => f.kind === 'pa' && (f.result === 'K' || f.result === 'KL') && !/reaches on a dropped third strike/.test(f.text || ''));
  if (k) pops.push({ kind: 'msg', tone: 'k', title: 'Strike 3', sub: 'Batter Is Out', dur: 2000 });
  if (halfEnded) pops.push(halfPop(g, s, halfEnded));
  else if (!s.over) {
    const rem = limitReminder(prev, s);
    if (rem) pops.push(rem);
  }
  if (pops.length) {
    pops.forEach((p, i) => Object.assign(p, { id: `${g.id}-${n}-${i}`, gameId: g.id, logLen: n }));
    setTimeout(() => showPops(pops), animate ? dur + 150 : 0);
  }
}

// "5th run is on 2nd base": one run short of the inning limit with a runner on.
const leadBase = (s) => [3, 2, 1].find((b) => s.bases[b]) || 0;
const oneShort = (s) => limitApplies(s) && s.halfRuns === s.runLimit - 1 && leadBase(s) > 0;
function limitReminder(prev, s) {
  if (!oneShort(s)) return null;
  const sameHalf = prev.inning === s.inning && prev.half === s.half;
  if (sameHalf && oneShort(prev) && leadBase(prev) === leadBase(s)) return null; // already told
  return { kind: 'msg', tone: 'limit', title: `${ordinal(s.runLimit)} run is on ${ordinal(leadBase(s))} base`, sub: `Run limit is ${s.runLimit} this inning`, dur: 2600 };
}

function buzz(prev, s, halfEnded) {
  if (!navigator.vibrate) return;
  const runs = s.R.us + s.R.them - prev.R.us - prev.R.them;
  const outs = halfEnded || s.outs > prev.outs;
  try {
    if (runs) navigator.vibrate([40, 70, 40, 70, 40].slice(0, Math.min(runs, 3) * 2 - 1));
    else if (halfEnded) navigator.vibrate(160);
    else if (outs) navigator.vibrate(70);
  } catch { /* not allowed */ }
}

const pathOf = (m) => {
  if (m.to === 0) return null;
  const pts = []; for (let b = m.from; b <= m.to; b++) pts.push(xy(b));
  return pts;
};
function ballTime(loc, traj) {
  if (!loc) return 0;
  const d = Math.hypot(loc.x - 0.5, loc.y - 0.86);
  return Math.round((traj === 'GB' || traj === 'BU' ? 260 : 380) + d * (traj === 'GB' || traj === 'BU' ? 650 : 1000));
}
function estimate(moves, loc, traj) {
  const run = Math.max(0, ...moves.map((m) => (m.to === 0 ? SEG * 1.4 : (m.to - m.from) * SEG + (m.to === 4 ? 500 : 0))));
  return Math.max(ballTime(loc, traj) + 500, run + 160);
}

function play(g, moves, loc, traj, num) {
  const fx = document.querySelector('.field-wrap .fx');
  if (!fx) return;
  fx.replaceChildren();
  const bt = ballTime(loc, traj);
  if (loc) flyBall(fx, loc, traj, bt);
  for (const m of moves) runGhost(fx, m, num(m.id), 140);
}

function flyBall(fx, loc, traj, dur) {
  const end = [loc.x * 100, loc.y * 100];
  const start = xy(0);
  const ground = traj === 'GB' || traj === 'BU';
  const shadow = el('ellipse', { cx: 0, cy: 0, rx: 1.4, ry: 0.7, class: 'fx-shadow' }, fx);
  shadow.animate([{ transform: tr(start) }, { transform: tr(end) }], { duration: dur, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' });
  const g = el('g', {}, fx);
  const inner = el('g', {}, g);
  el('circle', { cx: 0, cy: 0, r: 1.25, class: 'fx-ball' }, inner);
  const lift = ground ? [0, -0.6, 0, -0.4, 0] : [0, -9, -13, -9, 0];
  const scale = ground ? [1, 1, 1, 1, 1] : [1, 1.6, 1.9, 1.6, 1];
  const kf = lift.map((l, i) => {
    const t = i / (lift.length - 1);
    const e = 1 - (1 - t) ** 1.6; // ease-out along the ground track
    return { transform: tr([start[0] + (end[0] - start[0]) * e, start[1] + (end[1] - start[1]) * e + l]) };
  });
  g.animate(kf, { duration: dur, easing: 'linear', fill: 'forwards' });
  inner.animate(scale.map((k) => ({ transform: `scale(${k})` })), { duration: dur, easing: 'linear', fill: 'forwards' });
  // landing ring and spot
  setTimeout(() => {
    const ring = el('circle', { cx: 0, cy: 0, r: 1.5, class: 'fx-ring', style: `transform:${tr(end)}` }, fx);
    ring.animate([{ transform: tr(end, ' scale(1)'), opacity: 1 }, { transform: tr(end, ' scale(4)'), opacity: 0 }], { duration: 600, easing: 'ease-out', fill: 'forwards' });
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, delay: 500, fill: 'forwards' });
    shadow.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' });
  }, dur);
}

function runnerShape(parent, number) {
  const g = el('g', { class: 'runner fx-runner' }, parent);
  el('circle', { class: 'ring', cx: 0, cy: 0, r: 5.2 }, g);
  el('circle', { class: 'core', cx: 0, cy: 0, r: 3.3, 'stroke-width': '.6' }, g);
  const t = el('text', { x: 0, y: 1.4, 'font-size': 3.8, 'text-anchor': 'middle' }, g);
  t.textContent = number ?? '';
  return g;
}

function runGhost(fx, m, number, delay) {
  const g = runnerShape(fx, number);
  const from = xy(m.from);
  g.style.transform = tr(from);
  if (m.to === 0) {
    // out: heads for the next base, then is erased
    const next = xy(Math.min(m.from + 1, 4));
    const mid = [from[0] + (next[0] - from[0]) * 0.55, from[1] + (next[1] - from[1]) * 0.55];
    g.animate([{ transform: tr(from), opacity: 1 }, { transform: tr(mid), opacity: 1, offset: 0.6 }, { transform: tr(mid, ' scale(.6)'), opacity: 0 }], { duration: SEG * 1.4, delay, easing: 'ease-in-out', fill: 'forwards' });
    const x = el('text', { class: 'fx-out', x: 0, y: 1.6, 'font-size': 5, 'text-anchor': 'middle', style: `transform:${tr(mid)};opacity:0` }, fx);
    x.textContent = 'OUT';
    x.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], { duration: 900, delay: delay + SEG * 0.9, fill: 'forwards' });
    return;
  }
  const pts = pathOf(m);
  const kf = pts.map((p, i) => ({ transform: tr(p), offset: i / (pts.length - 1) }));
  const dur = (pts.length - 1) * SEG;
  g.animate(kf, { duration: dur, delay, easing: 'linear', fill: 'forwards' });
  if (m.to === 4) {
    const home = xy(0);
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: delay + dur + 120, fill: 'forwards' });
    const plus = el('text', { class: 'fx-run', x: 0, y: 0, 'font-size': 6, 'text-anchor': 'middle', style: `transform:${tr(home)};opacity:0` }, fx);
    plus.textContent = '+1';
    plus.animate([{ transform: tr([home[0], home[1] - 4]), opacity: 0 }, { transform: tr([home[0], home[1] - 8]), opacity: 1, offset: 0.25 }, { transform: tr([home[0], home[1] - 14]), opacity: 0 }], { duration: 1100, delay: delay + dur - 60, easing: 'ease-out', fill: 'forwards' });
  } else {
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, delay: delay + dur + 40, fill: 'forwards' });
  }
}

// ── end-of-half pop-up ───────────────────────────────────────────────────
function halfPop(g, s, f) {
  const side = f.side; const t = team();
  const inningRuns = s.line[side][f.inning - 1] || 0;
  const hits = s.feed.filter((x) => x.kind === 'pa' && x.inning === f.inning && x.half === f.half && ['1B', '2B', '3B', 'HR'].includes(x.result)).length;
  const limit = /^Run limit/.test(f.text);
  const end = `End of the ${f.half ? 'bottom' : 'top'} of the ${ordinal(f.inning)}`;
  return {
    kind: 'half', dur: 3000, tone: limit ? 'limit' : '',
    title: limit ? 'Inning Run Limit Reached' : end,
    note: limit ? end : '',
    score: [[t.name, s.R.us, 'us'], [g.opponent, s.R.them, 'them']],
    line: `${inningRuns} run${inningRuns === 1 ? '' : 's'}, ${hits} hit${hits === 1 ? '' : 's'}, ${f.lob} left on base`,
  };
}
let popTimer;
let queue = [];
function showPops(list) { queue = list.slice(); nextPop(); }
function nextPop() {
  clearTimeout(popTimer);
  const p = queue.shift() || null;
  S.ui.halfPop = p; render();
  if (p) popTimer = setTimeout(() => { if (S.ui.halfPop === p) nextPop(); }, p.dur);
}
export function closePop() { queue = []; clearTimeout(popTimer); S.ui.halfPop = null; render(); }
export const skipPop = () => nextPop();
