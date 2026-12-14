// Wilmot Thunder scoring engine.
// A game is an ordered log of events. Everything on screen (score, count,
// runners, play-by-play, box score, stats) is rebuilt by replaying that log,
// which makes undo exact and keeps every device in sync.

export const POSITIONS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
export const POS_NUM = { P: 1, C: 2, '1B': 3, '2B': 4, '3B': 5, SS: 6, LF: 7, CF: 8, RF: 9 };
export const NUM_POS = Object.fromEntries(Object.entries(POS_NUM).map(([k, v]) => [v, k]));
export const POS_NAME = {
  P: 'pitcher', C: 'catcher', '1B': 'first base', '2B': 'second base', '3B': 'third base',
  SS: 'shortstop', LF: 'left field', CF: 'center field', RF: 'right field',
};
export const BASE_NAME = ['home', '1st', '2nd', '3rd', 'home'];

export const RESULTS = {
  '1B': { label: 'Single', hit: 1, ab: true },
  '2B': { label: 'Double', hit: 2, ab: true },
  '3B': { label: 'Triple', hit: 3, ab: true },
  HR: { label: 'Home run', hit: 4, ab: true },
  GO: { label: 'Ground out', out: true, ab: true },
  FO: { label: 'Fly out', out: true, ab: true },
  LO: { label: 'Line out', out: true, ab: true },
  PO: { label: 'Pop out', out: true, ab: true },
  FC: { label: "Fielder's choice", ab: true },
  E: { label: 'Reached on error', ab: true },
  DP: { label: 'Double play', out: true, ab: true },
  TP: { label: 'Triple play', out: true, ab: true },
  SAC: { label: 'Sacrifice bunt', out: true, ab: false },
  SF: { label: 'Sacrifice fly', out: true, ab: false },
};

export const RUN_KINDS = {
  SB: 'Stolen base', CS: 'Caught stealing', PK: 'Picked off', WP: 'Wild pitch',
  PB: 'Passed ball', BK: 'Illegal pitch', E: 'Advance on error', DI: 'Defensive indifference',
  ADV: 'Advanced on the play', OUT: 'Runner out',
};

const other = (side) => (side === 'us' ? 'them' : 'us');
export const sidesOf = (game) => {
  const away = game.homeAway === 'home' ? 'them' : 'us';
  return { away, home: other(away) };
};

const blankBat = () => ({
  G: 0, PA: 0, AB: 0, H: 0, '1B': 0, '2B': 0, '3B': 0, HR: 0, RBI: 0, R: 0, BB: 0, IBB: 0, SO: 0, KL: 0,
  HBP: 0, SAC: 0, SF: 0, ROE: 0, FC: 0, SB: 0, CS: 0, PIK: 0, GIDP: 0, PS: 0, QAB: 0,
  GB: 0, LD: 0, FB: 0, PU: 0, BU: 0, BIP: 0,
});
const blankPit = () => ({
  G: 0, GS: 0, OUTS: 0, BF: 0, AB: 0, NP: 0, S: 0, B: 0, H: 0, R: 0, ER: 0, BB: 0, SO: 0, HBP: 0, HR: 0,
  WP: 0, BK: 0, FPS: 0, GB: 0, LD: 0, FB: 0, PU: 0, BU: 0, BIP: 0, '2B': 0, '3B': 0, SAC: 0, SF: 0, SB: 0, CS: 0,
});
const blankFld = () => ({ PO: 0, A: 0, E: 0, PB: 0, SBA: 0, CSC: 0, DP: 0, INN: 0 });

function initState(game, ctx) {
  const { away, home } = sidesOf(game);
  const L = game.lineups || {};
  const D = game.defense || {};
  const s = {
    away, home,
    innings: game.innings || 7,
    runLimit: game.runLimit || 0,
    openLast: game.openLast !== false,
    inning: 1, half: 0, outs: 0, balls: 0, strikes: 0,
    bases: [null, null, null, null],
    lineup: { us: [...(L.us || [])], them: [...(L.them || [])] },
    def: { us: { ...(D.us || {}) }, them: { ...(D.them || {}) } },
    idx: { us: 0, them: 0 },
    line: { us: [], them: [] },
    R: { us: 0, them: 0 }, H: { us: 0, them: 0 }, E: { us: 0, them: 0 }, LOB: { us: 0, them: 0 },
    halfRuns: 0,
    pa: null,
    feed: [],
    stats: { bat: {}, pit: {}, fld: {} },
    pitchers: { us: [], them: [] },
    appeared: new Set(),
    over: false,
    started: false,
    ctx,
  };
  s.line[away][0] = 0;
  return s;
}

// ---- small helpers -------------------------------------------------------
const batSide = (s) => (s.half === 0 ? s.away : s.home);
const fieldSide = (s) => other(batSide(s));
export const currentBatter = (s) => {
  const side = batSide(s);
  const lu = s.lineup[side];
  return lu.length ? lu[s.idx[side] % lu.length] : null;
};
export const currentPitcher = (s) => s.def[fieldSide(s)].P || null;
export const onDeck = (s, n = 1) => {
  const side = batSide(s);
  const lu = s.lineup[side];
  return lu.length ? lu[(s.idx[side] + n) % lu.length] : null;
};
export { batSide, fieldSide };

function BAT(s, id) { if (!id) return blankBat(); s.appeared.add(id); return (s.stats.bat[id] ||= blankBat()); }
function PIT(s, id, side) {
  if (!id) return blankPit();
  if (!s.stats.pit[id]) {
    s.stats.pit[id] = blankPit();
    s.stats.pit[id].G = 1;
    if (side) {
      if (!s.pitchers[side].length) s.stats.pit[id].GS = 1;
      s.pitchers[side].push(id);
    }
  }
  return s.stats.pit[id];
}
function FLD(s, id) { if (!id) return blankFld(); return (s.stats.fld[id] ||= blankFld()); }
const fielderAt = (s, side, num) => s.def[side][NUM_POS[num]] || null;
const name = (s, id) => (id ? s.ctx.name(id) : 'Unknown');

function ensurePA(s) {
  if (!s.pa) {
    const side = fieldSide(s);
    s.pa = { batter: currentBatter(s), pitcher: currentPitcher(s), seq: [], after2: 0, side: batSide(s) };
    PIT(s, s.pa.pitcher, side);
    s.started = true;
  }
  return s.pa;
}

function forcedMoves(bases) {
  const m = [{ from: 0, to: 1 }];
  if (bases[1]) { m.push({ from: 1, to: 2 }); if (bases[2]) { m.push({ from: 2, to: 3 }); if (bases[3]) m.push({ from: 3, to: 4 }); } }
  return m;
}

function addLine(s, side) {
  const i = s.inning - 1;
  if (s.line[side][i] == null) s.line[side][i] = 0;
}

// Apply runner movements. Returns { scored: [runner], outs, desc: [] }.
function applyMoves(s, moves, opts = {}) {
  const bat = batSide(s);
  const fld = fieldSide(s);
  const nb = [null, s.bases[1], s.bases[2], s.bases[3]];
  const sorted = [...moves].sort((a, b) => b.from - a.from);
  let outs = 0;
  const scored = [];
  const desc = [];
  for (const mv of sorted) {
    let runner;
    if (mv.from === 0) {
      runner = { id: opts.batter, pitcher: opts.pitcher, unearned: !!opts.batterUnearned };
    } else {
      runner = nb[mv.from];
      nb[mv.from] = null;
      if (!runner) continue;
    }
    if (mv.e) runner = { ...runner, unearned: true };
    runner = { ...runner, adv: !!mv.adv };
    if (runner.id && mv.to !== mv.from) (s.lastMoves ||= []).push({ id: runner.id, from: mv.from, to: mv.to });
    if (mv.to === 0) {
      outs++;
      if (mv.from !== 0 || opts.describeBatter) desc.push(`${name(s, runner.id)} out at ${BASE_NAME[Math.min(mv.from + 1, 4)]}`);
    } else if (mv.to === 4) {
      scored.push(runner);
    } else {
      nb[mv.to] = { ...runner, adv: false };
      if (mv.from === 0 && mv.adv) desc.push(`${name(s, runner.id)} takes ${BASE_NAME[mv.to]} on the play`);
      else if (mv.from !== 0 && mv.to !== mv.from) desc.push(mv.adv ? `${name(s, runner.id)} advances to ${BASE_NAME[mv.to]} on the play` : `${name(s, runner.id)} to ${BASE_NAME[mv.to]}`);
    }
  }
  const outsBefore = s.outs;
  s.outs += outs;
  PIT(s, currentPitcher(s), fld).OUTS += outs;
  // Runs don't count when the third out is the batter before reaching first or a force out.
  let counted = scored;
  if (s.outs >= 3 && opts.nullifyOnThird) counted = [];
  if (limitApplies(s)) counted = counted.slice(0, Math.max(0, s.runLimit - s.halfRuns));
  for (const r of counted) {
    BAT(s, r.id).R++;
    const p = PIT(s, r.pitcher || currentPitcher(s));
    p.R++;
    if (!r.unearned) p.ER++;
    s.R[bat]++;
    addLine(s, bat);
    s.line[bat][s.inning - 1]++;
    s.halfRuns++;
    desc.push(r.adv ? `${name(s, r.id)} scores on the play` : `${name(s, r.id)} scores`);
  }
  s.bases = [null, nb[1], nb[2], nb[3]];
  return { scored: counted, outs, desc, outsBefore };
}

function creditFielders(s, fld, nums, outs) {
  if (!nums || !nums.length || !outs) return;
  const ids = nums.map((n) => fielderAt(s, fld, n));
  for (const id of ids.slice(-outs)) FLD(s, id).PO++;
  for (const id of new Set(ids.slice(0, -1))) FLD(s, id).A++;
  if (outs >= 2) for (const id of new Set(ids)) FLD(s, id).DP++;
}

function pushFeed(s, entry) {
  s.feed.push({
    inning: s.inning, half: s.half, outs: s.outs,
    score: { us: s.R.us, them: s.R.them },
    ...entry,
  });
}

function endPA(s, entry) {
  const pa = s.pa;
  const side = pa ? pa.side : batSide(s);
  if (pa) {
    const b = BAT(s, pa.batter);
    b.PA++;
    b.PS += pa.seq.length;
    const p = PIT(s, pa.pitcher);
    p.BF++;
    if (pa.seq.length && 'SCFTX'.includes(pa.seq[0][0])) p.FPS++;
    const q = entry.qab || pa.seq.length >= 6 || pa.after2 >= 3;
    if (q) b.QAB++;
    pushFeed(s, { kind: 'pa', batter: pa.batter, pitcher: pa.pitcher, seq: pa.seq, side, ...entry, outs: s.outs, score: { us: s.R.us, them: s.R.them } });
  }
  s.idx[side]++;
  s.pa = null;
  s.balls = 0; s.strikes = 0;
}

export const limitApplies = (s) => !!s.runLimit && (s.inning < s.innings || !s.openLast);
function checkHalf(s) {
  s.halfFresh = false;
  const limitHit = limitApplies(s) && s.halfRuns >= s.runLimit;
  if (s.outs >= 3 || limitHit) endHalf(s, limitHit && s.outs < 3 ? `Run limit (${s.runLimit}) reached` : null);
  checkOver(s);
}

function endHalf(s, reason) {
  const bat = batSide(s);
  const lob = [1, 2, 3].filter((i) => s.bases[i]).length;
  s.LOB[bat] += lob;
  // Fielding innings for the defense
  for (const id of Object.values(s.def[fieldSide(s)])) if (id) FLD(s, id).INN++;
  if (s.pa) { s.pa = null; }
  pushFeed(s, { kind: 'half-end', text: reason || `End of the ${s.half === 0 ? 'top' : 'bottom'} of the ${ordinal(s.inning)}`, lob, side: bat });
  s.bases = [null, null, null, null];
  s.outs = 0; s.balls = 0; s.strikes = 0; s.halfRuns = 0;
  if (s.half === 0) s.half = 1; else { s.half = 0; s.inning++; }
  s.halfFresh = true;
  addLine(s, batSide(s));
}

function checkOver(s) {
  const { home, away } = s;
  const n = s.innings;
  s.over = false;
  if (s.inning > n || (s.inning === n && s.half === 1)) {
    // Top of final (or extra) inning complete and home leads, or bottom in progress with home ahead (walk-off)
    if (s.half === 1 && s.R[home] > s.R[away]) s.over = true;
    if (s.half === 0 && s.inning > n && s.halfFresh && s.R[home] !== s.R[away]) s.over = true;
  }
}

export const ordinal = (n) => {
  const v = n % 100;
  return n + (['th', 'st', 'nd', 'rd'][(v - 20) % 10] || ['th', 'st', 'nd', 'rd'][v] || 'th');
};

// Default runner advancement for a result, given the base state.
export function defaultMoves(bases, res, outs = 0) {
  const occ = [false, !!bases[1], !!bases[2], !!bases[3]];
  const runners = [3, 2, 1].filter((b) => occ[b]);
  const forced = (b) => { for (let i = 1; i <= b; i++) if (!occ[i]) return false; return true; };
  const m = [];
  const add = (from, to) => m.push({ from, to });
  switch (res) {
    case '1B': case 'E':
      add(0, 1); runners.forEach((b) => add(b, Math.min(b + 1, 4))); break;
    case '2B':
      add(0, 2); runners.forEach((b) => add(b, Math.min(b + 2, 4))); break;
    case '3B':
      add(0, 3); runners.forEach((b) => add(b, 4)); break;
    case 'HR':
      add(0, 4); runners.forEach((b) => add(b, 4)); break;
    case 'BB': case 'HBP': case 'IBB': case 'K3':
      return forcedMoves(bases).map((x) => ({ ...x }));
    case 'GO':
      add(0, 0); runners.forEach((b) => add(b, forced(b) ? b + 1 : b)); break;
    case 'FO': case 'LO': case 'PO':
      add(0, 0); runners.forEach((b) => add(b, b)); break;
    case 'SF':
      add(0, 0); runners.forEach((b) => add(b, b === 3 ? 4 : b)); break;
    case 'SAC':
      add(0, 0); runners.forEach((b) => add(b, Math.min(b + 1, 4))); break;
    case 'FC': {
      add(0, 1);
      // lead forced runner is out
      let lead = 0; for (let b = 1; b <= 3; b++) if (occ[b] && forced(b)) lead = b;
      if (!lead && runners.length) lead = runners[runners.length - 1];
      runners.forEach((b) => add(b, b === lead ? 0 : (forced(b) ? b + 1 : b)));
      break;
    }
    case 'DP': {
      add(0, 0);
      let first = runners.includes(1) ? 1 : runners[runners.length - 1];
      runners.forEach((b) => add(b, b === first ? 0 : (outs >= 1 ? b : (forced(b) ? b + 1 : b))));
      break;
    }
    case 'TP':
      add(0, 0); runners.forEach((b, i) => add(b, i >= runners.length - 2 ? 0 : b)); break;
    default:
      add(0, 1);
  }
  return m;
}

export const RES_FIELD_DEFAULT = {
  GO: [6, 3], FO: [8], LO: [6], PO: [4], FC: [6, 4], DP: [6, 4, 3], TP: [5, 4, 3], SAC: [1, 3], SF: [8], E: [6],
};

function direction(loc) {
  if (!loc) return '';
  const dx = loc.x - 0.5, dy = 0.86 - loc.y;
  const ang = Math.atan2(dx, dy) * 180 / Math.PI; // -45 (LF line) .. 45 (RF line)
  const dist = Math.hypot(dx, dy);
  const infield = dist < 0.3;
  if (Math.abs(ang) > 47) return ang < 0 ? 'down the left-field line' : 'down the right-field line';
  if (infield) {
    if (ang < -22) return 'to third base';
    if (ang < -5) return 'to shortstop';
    if (ang < 8) return 'up the middle';
    if (ang < 25) return 'to second base';
    return 'to first base';
  }
  if (ang < -28) return 'to left field';
  if (ang < -10) return 'to left-center';
  if (ang < 10) return 'to center field';
  if (ang < 28) return 'to right-center';
  return 'to right field';
}
export { direction };

const TRAJ = { GB: 'ground ball', LD: 'line drive', FB: 'fly ball', PU: 'pop up', BU: 'bunt' };
const fieldStr = (nums) => (nums || []).join('-');
const posStr = (n) => (NUM_POS[n] ? POS_NAME[NUM_POS[n]] : '');

function describeBIP(s, play) {
  const r = play.res;
  const dir = direction(play.loc) || (play.fld?.length ? `to ${posStr(play.fld[0])}` : '');
  const traj = TRAJ[play.traj];
  const on = traj ? ` on a ${traj}` : '';
  switch (r) {
    case '1B': return `Singles${on} ${dir}`.trim();
    case '2B': return `Doubles${on} ${dir}`.trim();
    case '3B': return `Triples${on} ${dir}`.trim();
    case 'HR': return play.inside ? `Inside-the-park home run ${dir}` : `Homers ${dir}`.trim();
    case 'GO': return play.fld?.length > 1 ? `Grounds out, ${play.fld.map((n) => NUM_POS[n]).join(' to ')}` : `Grounds out to ${posStr(play.fld?.[0] || 3)} unassisted`;
    case 'FO': return `Flies out to ${posStr(play.fld?.[0] || 8)}`;
    case 'LO': return `Lines out to ${posStr(play.fld?.[0] || 6)}`;
    case 'PO': return `Pops out to ${posStr(play.fld?.[0] || 4)}`;
    case 'FC': return `Reaches on a fielder's choice, ${fieldStr(play.fld)}`;
    case 'E': return `Reaches on an error by the ${posStr(play.err || play.fld?.[0] || 6)}`;
    case 'DP': return `Grounds into a double play, ${fieldStr(play.fld)}`;
    case 'TP': return `Hits into a triple play, ${fieldStr(play.fld)}`;
    case 'SAC': return `Sacrifice bunt, ${fieldStr(play.fld)}`;
    case 'SF': return `Sacrifice fly to ${posStr(play.fld?.[0] || 8)}`;
    default: return r;
  }
}

// ---- event handlers -----------------------------------------------------
function doPitch(s, ev) {
  const bat = batSide(s);
  const fld = fieldSide(s);
  const pa = ensurePA(s);
  const pid = pa.pitcher;
  const p = PIT(s, pid, fld);
  const k = ev.k;
  if (k !== 'IBB') p.NP++;
  if (s.strikes === 2 && k !== 'IBB') pa.after2++;
  const code = k === 'IB' ? 'B' : k;
  pa.seq.push(code);

  if (k === 'B' || k === 'IB') {
    p.B++; s.balls++;
    if (s.balls >= 4) return walk(s, k === 'IB' ? 'IBB' : 'BB', ev);
    return;
  }
  if (k === 'IBB') { pa.seq.pop(); return walk(s, 'IBB', ev); }
  if (k === 'HBP') {
    p.B++;
    const b = BAT(s, pa.batter); b.HBP++; PIT(s, pid).HBP++;
    const r = applyMoves(s, ev.moves || forcedMoves(s.bases), { batter: pa.batter, pitcher: pid });
    rbi(s, pa.batter, r.scored);
    endPA(s, { result: 'HBP', text: joinText('Hit by pitch', r.desc), runs: r.scored.length, qab: true });
    return checkHalf(s);
  }
  p.S++;
  if (k === 'C' || k === 'S' || k === 'FT') {
    s.strikes++;
    if (s.strikes >= 3) return strikeout(s, k === 'C', ev);
    return;
  }
  if (k === 'F') { if (s.strikes < 2) s.strikes++; return; }
  if (k === 'X') return ballInPlay(s, ev.play || {});
}

function rbi(s, batter, scored, allowed = true) {
  if (!allowed) return;
  BAT(s, batter).RBI += scored.length;
}

function walk(s, type, ev) {
  const pa = s.pa;
  const b = BAT(s, pa.batter);
  b.BB++; if (type === 'IBB') b.IBB++;
  PIT(s, pa.pitcher).BB++;
  const r = applyMoves(s, ev.moves || forcedMoves(s.bases), { batter: pa.batter, pitcher: pa.pitcher });
  rbi(s, pa.batter, r.scored);
  endPA(s, { result: type, text: joinText(type === 'IBB' ? 'Intentionally walked' : 'Walks', r.desc), runs: r.scored.length, qab: true });
  checkHalf(s);
}

function strikeout(s, looking, ev) {
  const pa = s.pa;
  const fld = fieldSide(s);
  const b = BAT(s, pa.batter);
  b.AB++; b.SO++; if (looking) b.KL++;
  const p = PIT(s, pa.pitcher); p.SO++; p.AB++;
  if (ev.d3) {
    const moves = ev.moves || [{ from: 0, to: 1 }];
    const r = applyMoves(s, moves, { batter: pa.batter, pitcher: pa.pitcher, describeBatter: true });
    const reached = moves.find((m) => m.from === 0)?.to > 0;
    if (!reached) FLD(s, fielderAt(s, fld, 2)).PO++;
    endPA(s, { result: looking ? 'KL' : 'K', text: joinText(`Strikes out ${looking ? 'looking' : 'swinging'}${reached ? ', reaches on a dropped third strike' : ''}`, r.desc), runs: r.scored.length });
    return checkHalf(s);
  }
  s.outs++; p.OUTS++;
  FLD(s, fielderAt(s, fld, 2)).PO++;
  endPA(s, { result: looking ? 'KL' : 'K', text: `Strikes out ${looking ? 'looking' : 'swinging'}.`, runs: 0 });
  checkHalf(s);
}

function ballInPlay(s, play) {
  const pa = s.pa;
  const bat = batSide(s);
  const fld = fieldSide(s);
  const res = play.res || '1B';
  const meta = RESULTS[res] || {};
  const b = BAT(s, pa.batter);
  const p = PIT(s, pa.pitcher);
  if (meta.ab) { b.AB++; p.AB++; }
  if (play.traj && b[play.traj] != null) { b[play.traj]++; p[play.traj]++; }
  b.BIP++; p.BIP++;
  if (meta.hit) {
    b.H++; b[res]++; p.H++; s.H[bat]++;
    if (res === 'HR') p.HR++;
    if (res === '2B' || res === '3B') p[res]++;
  }
  if (res === 'SAC') { b.SAC++; p.SAC++; }
  if (res === 'SF') { b.SF++; p.SF++; }
  if (res === 'FC') b.FC++;
  if (res === 'E') b.ROE++;
  if (res === 'DP') b.GIDP++;
  const errNum = play.err || (res === 'E' ? (play.fld?.[0] || 6) : null);
  if (errNum) { FLD(s, fielderAt(s, fld, errNum)).E++; s.E[fld]++; }

  const fldNums = play.fld?.length ? play.fld : (RES_FIELD_DEFAULT[res] || null);
  if (fldNums && !play.fld?.length && (meta.out || res === 'FC')) play = { ...play, fld: fldNums };
  // Extra bases beyond the usual advance for this result are "advanced on the play" (no error)
  const std = defaultMoves(s.bases, res, s.outs);
  const moves = (play.moves || std).map((m) => {
    const d = std.find((x) => x.from === m.from);
    return { ...m, adv: !m.e && !!d && m.to !== 0 && d.to !== 0 && m.to > d.to && !(res === 'HR' && m.to === 4) };
  });
  const batterMove = moves.find((m) => m.from === 0);
  const batterOut = !batterMove || batterMove.to === 0;
  const r = applyMoves(s, moves, {
    batter: pa.batter, pitcher: pa.pitcher, batterUnearned: res === 'E',
    nullifyOnThird: batterOut || ['FC', 'DP', 'TP', 'GO'].includes(res),
    describeBatter: meta.hit && batterOut,
  });
  const allowRbi = !['DP', 'E'].includes(res);
  rbi(s, pa.batter, r.scored.filter((x) => !x.unearned || res !== 'E'), allowRbi);
  creditFielders(s, fld, play.fld, r.outs);
  const qab = (meta.hit && meta.hit > 1) || res === 'SAC' || res === 'SF' || play.hard;
  endPA(s, { result: res, text: joinText(describeBIP(s, play), r.desc), runs: r.scored.length, loc: play.loc, traj: play.traj, qab, hard: !!play.hard });
  checkHalf(s);
}

function runnerEvent(s, ev) {
  const fld = fieldSide(s);
  const pid = currentPitcher(s);
  const kind = ev.kind;
  const moves = (ev.moves || []).map((m) => ({ ...m, e: m.e || kind === 'E' }));
  const catcher = fielderAt(s, fld, 2);
  for (const mv of moves) {
    const runner = s.bases[mv.from];
    if (!runner) continue;
    const b = BAT(s, runner.id);
    if (kind === 'SB' && mv.to > mv.from) { b.SB++; FLD(s, catcher).SBA++; PIT(s, pid).SB++; }
    if (kind === 'CS' && mv.to === 0) { b.CS++; FLD(s, catcher).CSC++; PIT(s, pid).CS++; }
    if (kind === 'PK' && mv.to === 0) b.PIK++;
  }
  if (kind === 'WP') PIT(s, pid).WP++;
  if (kind === 'BK') PIT(s, pid).BK++;
  if (kind === 'PB') FLD(s, catcher).PB++;
  if (ev.err) { FLD(s, fielderAt(s, fld, ev.err)).E++; s.E[fld]++; }
  const r = applyMoves(s, moves, { nullifyOnThird: false });
  const outs = moves.filter((m) => m.to === 0).length;
  const defaultFld = kind === 'CS' ? [2, moves[0]?.from === 2 ? 5 : 6] : kind === 'PK' ? [1, [3, 6, 5][moves[0]?.from - 1] || 3] : null;
  creditFielders(s, fld, ev.fld || defaultFld, outs);
  const label = RUN_KINDS[kind] || 'Runner';
  pushFeed(s, { kind: 'run', text: joinText(label, r.desc), runs: r.scored.length, side: batSide(s) });
  checkHalf(s);
}

function subEvent(s, ev) {
  const side = ev.side;
  const old = s.lineup[side][ev.slot];
  s.lineup[side][ev.slot] = ev.id;
  let pos = null;
  for (const [p, id] of Object.entries(s.def[side])) if (id === old) { pos = p; }
  if (ev.keepPos !== false && pos) s.def[side][pos] = ev.id;
  if (ev.runner) for (let i = 1; i <= 3; i++) if (s.bases[i]?.id === old) s.bases[i] = { ...s.bases[i], id: ev.id };
  const kindLabel = ev.runner ? 'Pinch runner' : (side === batSide(s) ? 'Pinch hitter' : 'Substitution');
  pushFeed(s, { kind: 'sub', side, text: `${kindLabel}: ${name(s, ev.id)} replaces ${name(s, old)}${pos && ev.keepPos !== false ? ` (${pos})` : ''}` });
}

function defEvent(s, ev) {
  const side = ev.side;
  const before = s.def[side];
  const after = { ...ev.map };
  const changes = [];
  if (before.P !== after.P && after.P) changes.push(`Pitching change: ${name(s, after.P)} now pitching${before.P ? ` for ${name(s, before.P)}` : ''}`);
  for (const p of POSITIONS) if (p !== 'P' && before[p] !== after[p] && after[p]) changes.push(`${name(s, after[p])} to ${p}`);
  s.def[side] = after;
  if (s.pa && side === fieldSide(s) && after.P !== s.pa.pitcher) {
    // Mid-at-bat pitching change: new pitcher owns the rest of this at-bat
    s.pa.pitcher = after.P;
    PIT(s, after.P, side);
  }
  if (changes.length) pushFeed(s, { kind: 'def', side, text: changes.join('. ') });
}

function joinText(main, desc) {
  return desc && desc.length ? `${main}. ${desc.join('. ')}.` : `${main}.`;
}

export function replay(game, ctx = {}) {
  const c = { name: ctx.name || ((id) => id) };
  const s = initState(game, c);
  for (const ev of game.log || []) {
    s.lastMoves = [];
    switch (ev.t) {
      case 'pitch': s.halfFresh = false; doPitch(s, ev); break;
      case 'run': runnerEvent(s, ev); break;
      case 'sub': subEvent(s, ev); break;
      case 'def': defEvent(s, ev); break;
      case 'endhalf': endHalf(s, ev.reason || 'Half-inning ended by scorer'); checkOver(s); break;
      case 'note': pushFeed(s, { kind: 'note', text: ev.text, by: ev.by }); break;
      default: break;
    }
  }
  // Players who appeared get a game played
  for (const id of s.appeared) s.stats.bat[id].G = 1;
  // Starting lineup players count as appearing even if they never batted
  for (const side of ['us', 'them']) for (const id of (game.lineups?.[side] || [])) { const b = (s.stats.bat[id] ||= blankBat()); b.G = 1; }
  // Fielding innings for a half in progress don't count until it ends.
  if (s.pa) {
    s.pa.count = { b: s.balls, s: s.strikes };
  }
  s.batSide = batSide(s);
  s.fieldSide = fieldSide(s);
  s.batter = currentBatter(s);
  s.pitcher = currentPitcher(s);
  s.pitchCount = (id) => s.stats.pit[id]?.NP || 0;
  return s;
}

// ---- derived stat helpers ----------------------------------------------
const div = (a, b) => (b ? a / b : null);
export const fmt3 = (v) => (v == null ? '-' : v.toFixed(3).replace(/^0\./, '.'));
export const fmt2 = (v) => (v == null ? '-' : v.toFixed(2));
export const fmtPct = (v) => (v == null ? '-' : `${Math.round(v * 100)}%`);
export const ipStr = (outs) => `${Math.floor(outs / 3)}.${outs % 3}`;

export function batDerived(b) {
  const TB = b['1B'] + 2 * b['2B'] + 3 * b['3B'] + 4 * b.HR;
  const obpDen = b.AB + b.BB + b.HBP + b.SF;
  const AVG = div(b.H, b.AB);
  const OBP = div(b.H + b.BB + b.HBP, obpDen);
  const SLG = div(TB, b.AB);
  return {
    TB, AVG, OBP, SLG,
    OPS: OBP == null || SLG == null ? null : OBP + SLG,
    BABIP: div(b.H - b.HR, b.AB - b.SO - b.HR + b.SF),
    KP: div(b.SO, b.PA), BBP: div(b.BB, b.PA), PPA: div(b.PS, b.PA),
    QABP: div(b.QAB, b.PA), XBH: b['2B'] + b['3B'] + b.HR,
    SBP: div(b.SB, b.SB + b.CS),
    GBP: div(b.GB, b.BIP), LDP: div(b.LD, b.BIP), FBP: div(b.FB + b.PU, b.BIP),
  };
}
export function pitDerived(p, innings = 7) {
  const ip = p.OUTS / 3;
  return {
    IP: ipStr(p.OUTS),
    ERA: div(p.ER * innings, ip),
    WHIP: div(p.BB + p.H, ip),
    KBB: div(p.SO, p.BB),
    SP: div(p.S, p.NP),
    FPSP: div(p.FPS, p.BF),
    PIP: div(p.NP, ip),
    BAA: div(p.H, p.AB),
    K9: div(p.SO * innings, ip),
    BB9: div(p.BB * innings, ip),
    KP: div(p.SO, p.BF),
    GBP: div(p.GB, p.BIP),
  };
}
export function fldDerived(f) {
  const TC = f.PO + f.A + f.E;
  return { TC, FPCT: div(f.PO + f.A, TC), CSP: div(f.CSC, f.CSC + f.SBA) };
}

// Linescore columns with unplayed half-innings trimmed and 'X' for an unneeded bottom half.
export function lineScore(s) {
  const away = [...s.line[s.away]];
  const home = [...s.line[s.home]];
  if (s.over && s.half === 0 && s.halfFresh) { away.length = Math.min(away.length, s.inning - 1); home.length = Math.min(home.length, s.inning - 1); }
  if (s.over && s.half === 1 && s.halfFresh) home[s.inning - 1] = 'X';
  const cols = Math.max(s.innings, away.length, home.length);
  return { cols, rows: { [s.away]: away, [s.home]: home } };
}

export function sumInto(target, src) {
  for (const [k, v] of Object.entries(src)) if (typeof v === 'number') target[k] = (target[k] || 0) + v;
  return target;
}
export { blankBat, blankPit, blankFld };
