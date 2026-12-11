// Sample data for demo mode only. Real team data lives in Firebase.
import { replay, defaultMoves, POSITIONS } from './engine.js';

const FIRST = ['Liam', 'Noah', 'Owen', 'Ethan', 'Lucas', 'Mason', 'Caleb', 'Jack', 'Ryan', 'Evan', 'Leo', 'Nate'];
const LAST = ['Henhoeffer', 'Martin', 'Brubacher', 'Schmidt', 'Roth', 'Kuepfer', 'Gingerich', 'Bauman', 'Zehr', 'Wagler', 'Erb', 'Jantzi'];
const NUMS = [11, 4, 7, 22, 15, 9, 2, 18, 33, 5, 27, 12];
const OPP = ['New Hamburg Hawks', 'Elmira Eagles', 'Wellesley Wolves', 'Ayr Aces', 'Baden Bombers'];
const OPP_FIRST = ['Sam', 'Ben', 'Max', 'Alex', 'Josh', 'Tyler', 'Cole', 'Luke', 'Dylan', 'Kyle', 'Reid', 'Adam'];
const OPP_LAST = ['Fischer', 'Weber', 'Snyder', 'Hoffman', 'Klein', 'Becker', 'Meyer', 'Wolfe', 'Graf', 'Lang', 'Vogel', 'Kraus'];

function rng(seed) { let x = seed; return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648); }

const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

function simulateGame(game, rand, pitchesMax = 400) {
  const log = game.log;
  let guard = 0;
  while (guard++ < pitchesMax) {
    const s = replay(game);
    if (s.over || s.inning > game.innings + 1) break;
    if (s.inning === game.innings && s.half === 1 && s.R[s.home] > s.R[s.away]) break;
    const r = rand();
    if (r < 0.36) log.push({ t: 'pitch', k: 'B' });
    else if (r < 0.50) log.push({ t: 'pitch', k: 'C' });
    else if (r < 0.60) log.push({ t: 'pitch', k: 'S' });
    else if (r < 0.74) log.push({ t: 'pitch', k: 'F' });
    else if (r < 0.755) log.push({ t: 'pitch', k: 'HBP' });
    else {
      const q = rand();
      const res = q < 0.17 ? '1B' : q < 0.23 ? '2B' : q < 0.245 ? '3B' : q < 0.26 ? 'HR' : q < 0.5 ? 'GO' : q < 0.66 ? 'FO' : q < 0.73 ? 'LO' : q < 0.8 ? 'PO' : q < 0.86 ? 'E' : q < 0.9 && s.bases[1] ? 'FC' : q < 0.93 && s.bases[1] && s.outs < 2 ? 'DP' : 'GO';
      const traj = { '1B': rand() < 0.5 ? 'GB' : 'LD', '2B': 'LD', '3B': 'FB', HR: 'FB', GO: 'GB', FO: 'FB', LO: 'LD', PO: 'PU', E: 'GB', FC: 'GB', DP: 'GB' }[res];
      const fld = { GO: [[6, 3], [4, 3], [5, 3], [3]][Math.floor(rand() * 4)], FO: [[7], [8], [9]][Math.floor(rand() * 3)], LO: [[6], [4], [8]][Math.floor(rand() * 3)], PO: [[4], [6], [2], [5]][Math.floor(rand() * 4)], E: [[6], [5], [4], [9]][Math.floor(rand() * 4)], FC: [6, 4], DP: [6, 4, 3] }[res];
      const ang = (rand() - 0.5) * 1.5;
      const dist = res === 'HR' ? 0.75 : ['GO', 'E', 'FC', 'DP'].includes(res) ? 0.22 + rand() * 0.1 : res === 'PO' ? 0.2 : 0.45 + rand() * 0.2;
      const loc = { x: +(0.5 + Math.sin(ang) * dist).toFixed(3), y: +(0.86 - Math.cos(ang) * dist).toFixed(3) };
      log.push({ t: 'pitch', k: 'X', play: { res, traj, fld: fld || null, err: res === 'E' ? fld[0] : null, loc, moves: defaultMoves(s.bases, res, s.outs) } });
    }
    if (rand() < 0.03) {
      const s2 = replay(game);
      if (s2.bases[1] && !s2.bases[2] && s2.outs < 3) log.push({ t: 'run', kind: rand() < 0.75 ? 'SB' : 'CS', moves: [{ from: 1, to: rand() < 0.75 ? 2 : 0 }] });
    }
  }
}

export function seedDemo() {
  const rand = rng(7);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const players = {};
  const ids = [];
  FIRST.forEach((f, i) => {
    const id = `p${i + 1}`;
    ids.push(id);
    players[id] = {
      first: f, last: LAST[i], number: NUMS[i],
      bats: i % 4 === 1 ? 'L' : 'R', throws: i % 5 === 2 ? 'L' : 'R',
      positions: [['P', 'SS'], ['C'], ['1B', 'P'], ['2B'], ['3B', 'P'], ['SS'], ['LF'], ['CF'], ['RF'], ['2B', 'LF'], ['C', '1B'], ['CF', 'P']][i],
      active: true,
    };
  });
  const opponents = {};
  OPP.forEach((name, i) => {
    opponents[`o${i + 1}`] = {
      name,
      color: ['#C8102E', '#00843D', '#4B2E83', '#E35205', '#1D1D1D'][i],
      abbr: null, logo: null,
      players: OPP_FIRST.slice(0, 11).map((f, j) => ({ id: `o_${i + 1}_${j + 1}`, name: `${f} ${OPP_LAST[(j + i) % OPP_LAST.length]}`, number: (j * 7 + i * 3) % 40 + 1 })),
    };
  });

  const events = {};
  const games = {};
  const rsvps = {};
  const mk = (n, d) => (events[`e${n}`] = d);
  let n = 1;
  // Past games with full play-by-play (so stats have something in them)
  const past = [-24, -17, -10, -3];
  past.forEach((off, i) => {
    const oppKey = `o${i + 1}`;
    const opp = opponents[oppKey];
    const date = iso(addDays(today, off));
    const evId = `e${n++}`;
    const home = i % 2 === 0;
    const order = [...ids.slice(0, 9)];
    if (i % 2) order.push(order.shift());
    const defUs = {};
    const fieldIds = ids.slice(0, 9);
    const pitcher = [ids[0], ids[2], ids[4], ids[11]][i];
    defUs.P = pitcher;
    const rest = fieldIds.filter((x) => x !== pitcher);
    if (!fieldIds.includes(pitcher)) { order[8] = pitcher; }
    POSITIONS.slice(1).forEach((p, j) => { defUs[p] = rest[j] || ids[9]; });
    const oppIds = opp.players.slice(0, 9).map((p) => p.id);
    const defThem = Object.fromEntries(POSITIONS.map((p, j) => [p, oppIds[j]]));
    const game = {
      eventId: evId, opponentId: oppKey, opponent: opp.name, date, time: '18:30', location: home ? 'Wilmot Rec Complex – Diamond 1' : `${opp.name.split(' ')[0]} Park`,
      homeAway: home ? 'home' : 'away', innings: 7, status: 'final',
      lineups: { us: order, them: oppIds }, defense: { us: defUs, them: defThem },
      oppRoster: opp.players, log: [], createdAt: Date.now(),
    };
    simulateGame(game, rand);
    games[`g${i + 1}`] = game;
    opp.lineup = { order: oppIds, def: defThem };
    events[evId] = { type: 'game', title: `vs ${opp.name}`, opponent: opp.name, date, start: '18:30', end: '20:30', location: game.location, homeAway: game.homeAway, gameId: `g${i + 1}` };
  });
  // Upcoming schedule
  const upcoming = [
    [1, 'practice', '18:00', '19:30', 'Wilmot Rec Complex – Diamond 2'],
    [4, 'game', '18:30', '20:30', 'Wilmot Rec Complex – Diamond 1', OPP[4], 'home'],
    [6, 'practice', '10:00', '11:30', 'Wilmot Rec Complex – Diamond 2'],
    [8, 'practice', '18:00', '19:30', 'Wilmot Rec Complex – Diamond 2'],
    [11, 'game', '19:00', '21:00', 'Elmira Lions Park', OPP[1], 'away'],
    [13, 'practice', '10:00', '11:30', 'Wilmot Rec Complex – Diamond 2'],
    [18, 'game', '18:30', '20:30', 'Wilmot Rec Complex – Diamond 1', OPP[2], 'home'],
    [20, 'tournament', '08:00', '18:00', 'Baden Community Centre', null, null, 'Thunder Invitational'],
  ];
  upcoming.forEach(([off, type, start, end, location, opponent, homeAway, title]) => {
    const id = `e${n++}`;
    events[id] = { type, date: iso(addDays(today, off)), start, end, location, opponent: opponent || null, homeAway: homeAway || null, title: title || (type === 'practice' ? 'Practice' : `${homeAway === 'home' ? 'vs' : '@'} ${opponent}`) };
  });
  // A few RSVPs on the next two events
  ['e5', 'e6'].forEach((ev) => ids.forEach((pid, i) => {
    if (i % 5 === 4) return;
    rsvps[`${ev}_${pid}`] = { eventId: ev, playerId: pid, status: i % 7 === 3 ? 'no' : i % 6 === 5 ? 'maybe' : 'yes', note: i % 7 === 3 ? 'Away for the weekend' : '', by: 'demo', at: Date.now() };
  }));

  return {
    codes: { staff: 'STAFF', parent: 'PARENT' },
    team: {},
    players, opponents, events, games, rsvps, members: {}, settings: {},
    messages: {
      m1: { text: 'Great hustle tonight, everyone. Practice Saturday at 10, bring water and your gloves.', uid: 'demo-coach', by: 'Coach Dave', role: 'staff', kind: 'user', at: Date.now() - 86400000 * 2 },
      m2: { text: 'Thanks coach! Liam will be there.', uid: 'demo-p1', by: 'Sarah Henhoeffer', role: 'parent', kind: 'user', at: Date.now() - 86400000 * 2 + 600000 },
      m3: { text: 'Anyone able to drive to Elmira next week? We have room for one more.', uid: 'demo-p2', by: 'Mike Martin', role: 'parent', kind: 'user', at: Date.now() - 3600000 * 5 },
    },
  };
}
