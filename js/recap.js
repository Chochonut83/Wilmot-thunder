// Writes a game recap from the play-by-play: headline, story, key innings,
// key plays and standout players. Everything is derived from the log, so it
// always matches the box score.
import { namer, team, player } from './state.js';
import { ordinal, ipStr, NUM_POS, POS_NAME } from './engine.js';

const HIT = { '1B': 'single', '2B': 'double', '3B': 'triple', HR: 'home run' };
const NUMW = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const num = (n) => (n <= 10 ? NUMW[n] : String(n));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
const runsWord = (n) => (n === 1 ? 'a run' : `${num(n)} runs`);
const listJoin = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const halfName = (f) => `${f.half ? 'bottom' : 'top'} of the ${ordinal(f.inning)}`;
const sign = (n) => (n > 0 ? 1 : n < 0 ? -1 : 0);
const OUTN = { GO: 'groundout', FO: 'flyout', LO: 'lineout', PO: 'popout', SF: 'sacrifice fly', SAC: 'sacrifice bunt', FC: "fielder's choice", DP: 'double-play ball', TP: 'triple-play ball', K: 'strikeout', KL: 'strikeout' };
// "M. Kuepfer's three-run homer", "J. Bauman's RBI groundout", "a bases-loaded walk to J. Wolfe"
function playPhrase(f, short) {
  const who = f.batter ? short(f.batter) : null;
  const r = f.runs || 0;
  if (f.kind === 'run') return `${r ? `${runsWord(r)} on ` : ''}a ${f.text.split('.')[0].toLowerCase()}`;
  if (HIT[f.result]) return f.result === 'HR' ? `${who}'s ${r > 1 ? `${num(r)}-run` : 'solo'} homer` : `${who}'s ${r > 1 ? `${num(r)}-run ` : r ? 'RBI ' : ''}${HIT[f.result]}`;
  if (f.result === 'BB' || f.result === 'IBB') return r ? `a bases-loaded walk to ${who}` : `a walk to ${who}`;
  if (f.result === 'HBP') return r ? `${who} being hit by a pitch with the bases loaded` : `${who} being hit by a pitch`;
  if (f.result === 'E') return `${who} reaching on an error${r ? `, which brought in ${runsWord(r)}` : ''}`;
  if (OUTN[f.result]) return `${who}'s ${r ? (r > 1 ? `${num(r)}-run ` : 'RBI ') : ''}${OUTN[f.result]}`;
  return `${who}'s at-bat`;
}
const lead = (sc, us, them) => (sc.us === sc.them ? `${sc.us}–${sc.them}` : sc.us > sc.them ? `${sc.us}–${sc.them} ${us}` : `${sc.them}–${sc.us} ${them}`);

export function statLine(b) {
  const bits = [`${b.H}-for-${b.AB}`];
  if (b.HR) bits.push(b.HR > 1 ? `${b.HR} HR` : 'a homer');
  if (b['3B']) bits.push(b['3B'] > 1 ? `${b['3B']} triples` : 'a triple');
  if (b['2B']) bits.push(b['2B'] > 1 ? `${b['2B']} doubles` : 'a double');
  if (b.RBI) bits.push(`${b.RBI} RBI`);
  if (b.R) bits.push(`${b.R} run${b.R > 1 ? 's' : ''} scored`);
  if (b.SB) bits.push(`${b.SB} steal${b.SB > 1 ? 's' : ''}`);
  if (b.BB) bits.push(`${b.BB} walk${b.BB > 1 ? 's' : ''}`);
  return bits.join(', ');
}
const pitLine = (p) => `${ipStr(p.OUTS)} IP, ${p.H} H, ${p.R} R${p.ER !== p.R ? ` (${p.ER} earned)` : ''}, ${p.BB} BB, ${p.SO} K`;
const batScore = (b) => b.H * 1.0 + b['2B'] * 0.6 + b['3B'] * 1.0 + b.HR * 1.6 + b.RBI * 0.9 + b.R * 0.5 + b.SB * 0.3 + b.BB * 0.35 + b.HBP * 0.2 - b.SO * 0.15;
const pitScore = (p) => (p.OUTS / 3) * 0.75 + p.SO * 0.35 - p.ER * 0.6 - p.BB * 0.2 - p.H * 0.15;

export function buildRecap(g, s) {
  const nm = namer(g);
  const t = team();
  const us = t.name; const them = g.opponent;
  const nameOf = (side) => (side === 'us' ? us : them);
  const R = s.R;
  const res = R.us > R.them ? 'W' : R.us < R.them ? 'L' : 'T';
  const margin = Math.abs(R.us - R.them);
  const pas = s.feed.filter((f) => f.kind === 'pa' || f.kind === 'run');
  const innPlayed = s.half === 0 ? s.inning - 1 : s.inning;
  const extras = innPlayed > s.innings;

  // ── lead tracking for key moments
  let prevScore = { us: 0, them: 0 };
  let maxDeficit = { us: 0, them: 0 };
  let leadChanges = 0; let ties = 0;
  let decisive = null; // play that put the winner ahead for good
  const scored = [];
  for (const f of pas) {
    const before = sign(prevScore.us - prevScore.them);
    const after = sign(f.score.us - f.score.them);
    maxDeficit.us = Math.max(maxDeficit.us, f.score.them - f.score.us);
    maxDeficit.them = Math.max(maxDeficit.them, f.score.us - f.score.them);
    f._before = { ...prevScore };
    f._lead = before !== after ? (after === 0 ? 'tie' : before === 0 ? 'ahead' : 'flip') : null;
    if (f._lead === 'flip') leadChanges++;
    if (f._lead === 'tie') ties++;
    if (res !== 'T' && f._lead && after === (res === 'W' ? 1 : -1)) decisive = f;
    if (f.runs) scored.push(f);
    prevScore = f.score;
  }
  if (res !== 'T' && decisive && sign(decisive._before.us - decisive._before.them) === (res === 'W' ? 1 : -1)) decisive = null;
  const winner = res === 'W' ? 'us' : res === 'L' ? 'them' : null;
  const comeback = winner ? maxDeficit[winner] : 0;
  const lastScore = scored[scored.length - 1];
  const walkoff = winner && g.homeAway === (winner === 'us' ? 'home' : 'away') && lastScore && lastScore === decisive && lastScore.half === 1 && lastScore.inning >= s.innings;

  // ── innings with the most damage
  const halves = [];
  for (const side of ['us', 'them']) (s.line[side] || []).forEach((r, i) => { if (typeof r === 'number' && r > 0) halves.push({ side, inning: i + 1, runs: r }); });
  halves.sort((a, b) => b.runs - a.runs || a.inning - b.inning);
  const bigHalves = halves.filter((h) => h.runs >= 3 || (decisive && h.side === decisive.side && h.inning === decisive.inning)).slice(0, 3).sort((a, b) => a.inning - b.inning);

  // ── how a half-inning's runs came in
  const howScored = (side, inning) => {
    const plays = pas.filter((f) => f.side === side && f.inning === inning && f.runs);
    return plays.map((f) => playPhrase(f, nm.short));
  };

  // ── key plays: weighted, then shown in game order
  const weight = (f) => {
    let w = (f.runs || 0) * 2;
    if (f._lead === 'flip' || f._lead === 'ahead') w += 4;
    if (f._lead === 'tie') w += 3;
    if (f === decisive) w += 3;
    if (f.result === 'HR') w += 3;
    if (['2B', '3B'].includes(f.result)) w += 1;
    if ((f.result === 'DP' || f.result === 'TP') && f.side === 'them') w += 3;
    if ((f.result === 'K' || f.result === 'KL') && f.outs === 3 && f.side === 'them' && /scores|to 3rd|to 2nd/.test(f.text) === false && f.inning >= s.innings - 1 && Math.abs(f.score.us - f.score.them) <= 2) w += 3;
    if (f.inning >= s.innings) w += 1;
    return w;
  };
  const keyPlays = pas.filter((f) => weight(f) >= 4).sort((a, b) => weight(b) - weight(a)).slice(0, 5)
    .sort((a, b) => pas.indexOf(a) - pas.indexOf(b))
    .map((f) => {
      const who = f.batter ? nm.full(f.batter) : '';
      let tag = '';
      if (f === decisive) tag = walkoff ? 'Walk-off' : 'Go-ahead';
      else if (f._lead === 'tie') tag = 'Tying';
      else if (f._lead === 'flip' || f._lead === 'ahead') tag = 'Lead';
      else if (f.result === 'DP' || f.result === 'TP') tag = 'Defense';
      // drop "X scores" for the batter's own home run
      const text = f.result === 'HR' && who ? f.text.replace(` ${who} scores.`, '') : f.text;
      return { inning: `${f.half ? 'Bot' : 'Top'} ${f.inning}`, side: f.side, who, text, tag, score: `${f.score.us}–${f.score.them}` };
    });

  // ── standouts
  const hitters = (side) => Object.entries(s.stats.bat)
    .filter(([id, b]) => b.PA && (side === 'us' ? !!player(id) : !player(id)))
    .map(([id, b]) => ({ id, b, score: batScore(b) }))
    .sort((a, b) => b.score - a.score);
  const ourHitters = hitters('us');
  const theirHitters = hitters('them');
  const ourPitchers = (s.pitchers.us || []).map((id) => ({ id, p: s.stats.pit[id], score: pitScore(s.stats.pit[id]) }));
  const bestHit = ourHitters[0];
  const bestPit = [...ourPitchers].sort((a, b) => b.score - a.score)[0];
  let pog = null;
  if (bestHit && bestHit.score >= 1.5 && (!bestPit || bestHit.score >= bestPit.score * 0.9)) pog = { id: bestHit.id, line: statLine(bestHit.b), kind: 'bat' };
  else if (bestPit && bestPit.score > 1) pog = { id: bestPit.id, line: pitLine(bestPit.p), kind: 'pit' };
  else if (bestHit && bestHit.score > 0.8) pog = { id: bestHit.id, line: statLine(bestHit.b), kind: 'bat' };

  const standouts = ourHitters.filter((h) => h.score >= 1.2).slice(0, 4).map((h) => ({ id: h.id, name: nm.full(h.id), line: statLine(h.b) }));
  const pitching = ourPitchers.map((x) => ({ id: x.id, name: nm.full(x.id), line: pitLine(x.p), pitches: x.p.NP }));
  const oppStar = theirHitters[0] && theirHitters[0].score >= 1.6 ? { name: nm.full(theirHitters[0].id), line: statLine(theirHitters[0].b) } : null;

  // ── defence notes
  const ourErr = s.E.us; const theirErr = s.E.them;
  const ourDP = pas.filter((f) => f.side === 'them' && (f.result === 'DP' || f.result === 'TP')).length;

  // ── headline
  const score = winner ? `${Math.max(R.us, R.them)}–${Math.min(R.us, R.them)}` : `${R.us}–${R.them}`;
  let headline;
  if (res === 'W') {
    if (walkoff) headline = `Walk-off win! Thunder beat ${them} ${score}`;
    else if (comeback >= 3) headline = `Thunder rally from ${num(comeback)} down to beat ${them} ${score}`;
    else if (margin >= 8) headline = `Thunder roll past ${them} ${score}`;
    else if (R.them === 0) headline = `Thunder blank ${them} ${score}`;
    else if (margin === 1) headline = `Thunder edge ${them} ${score}`;
    else headline = `Thunder beat ${them} ${score}`;
  } else if (res === 'L') {
    if (walkoff) headline = `${them} walk it off against the Thunder, ${score}`;
    else if (margin === 1) headline = `Thunder fall just short against ${them}, ${score}`;
    else headline = `${them} top the Thunder ${score}`;
  } else headline = `Thunder and ${them} play to a ${score} tie`;
  if (extras) headline += ` in ${innPlayed} innings`;

  // ── story paragraphs
  const story = [];
  const where = g.location ? ` at ${g.location}` : '';
  const when = new Date(`${g.date}T12:00`).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });
  let lede;
  if (res === 'W') lede = `${us} ${margin >= 6 ? 'cruised past' : 'beat'} ${them} ${score} on ${when}${where}.`;
  else if (res === 'L') lede = `${us} lost ${score} to ${them} on ${when}${where}.`;
  else lede = `${us} and ${them} finished tied ${score} on ${when}${where}.`;
  if (extras) lede += ` It took ${num(innPlayed)} innings to settle.`;
  if (pog && res !== 'L') lede += ` ${nm.full(pog.id)} led the way${pog.kind === 'bat' ? ` at the plate, going ${pog.line}` : ` in the circle: ${pog.line}`}.`;
  story.push(lede);

  if (decisive) {
    const dWhat = playPhrase(decisive, nm.short);
    story.push(walkoff
      ? `It ended in the ${halfName(decisive)} on ${dWhat}, which brought home the winning run.`
      : `${decisive.side === 'us' ? 'The Thunder' : them} went ahead for good in the ${halfName(decisive)} on ${dWhat}, making it ${lead(decisive.score, 'Thunder', them)}.`);
  }
  for (const h of bigHalves) {
    const how = howScored(h.side, h.inning);
    if (decisive && h.side === decisive.side && h.inning === decisive.inning && (h.runs < 3 || how.length <= 1)) continue;
    const who = h.side === 'us' ? 'The Thunder' : them;
    story.push(`${who} put up ${runsWord(h.runs)} in the ${ordinal(h.inning)}${how.length ? `, keyed by ${listJoin(how.slice(0, 3))}` : ''}.`);
  }
  if (comeback >= 2 && winner) story.push(`${winner === 'us' ? 'The Thunder' : them} came back from ${num(comeback)} runs down.`);
  if (leadChanges + ties >= 3) story.push(`The lead changed hands ${plural(leadChanges, 'time')}, with the game tied ${plural(ties, 'time')}.`);
  const pitchLines = pitching.map((p) => `${p.name} (${p.line}${p.pitches ? `, ${p.pitches} pitches` : ''})`);
  if (pitchLines.length) story.push(`In the circle: ${listJoin(pitchLines)}.`);
  const defense = [];
  if (ourDP) defense.push(`turned ${plural(ourDP, 'double play')}`);
  if (ourErr === 0) defense.push('played error-free');
  else if (ourErr >= 3) defense.push(`were charged with ${plural(ourErr, 'error')}`);
  if (defense.length) story.push(`In the field the Thunder ${listJoin(defense)}.`);
  if (oppStar) story.push(`For ${them}, ${oppStar.name} went ${oppStar.line}.`);
  if (theirErr >= 3) story.push(`${them} made ${plural(theirErr, 'error')}.`);

  return {
    headline, story, keyPlays, standouts, pitching, pog: pog ? { name: nm.full(pog.id), line: pog.line, id: pog.id } : null,
    innings: bigHalves.map((h) => ({ label: `${cap(ordinal(h.inning))} inning`, side: h.side, runs: h.runs, how: howScored(h.side, h.inning) })),
    res, score,
  };
}

export function recapText(g, r) {
  const t = team();
  const lines = [r.headline, '', ...r.story];
  if (r.keyPlays.length) { lines.push('', 'Key plays:'); for (const k of r.keyPlays) lines.push(`• ${k.inning}: ${k.who ? `${k.who}. ` : ''}${k.text} (${t.abbr} ${k.score.replace('–', '-')})`); }
  if (r.standouts.length) { lines.push('', 'Standouts:'); for (const p of r.standouts) lines.push(`• ${p.name}: ${p.line}`); }
  return lines.join('\n');
}
void NUM_POS; void POS_NAME;
