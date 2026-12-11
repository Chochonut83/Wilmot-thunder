import { html, nothing, S, isStaff, player, stateOf, team, fmtDate, fmtTime, relDay, daysUntil, typeLabel, nav } from '../state.js';
import { appbar, tabbar, icon, jersey } from '../ui.js';
import { upcoming, eventTitle, eventCard, openEvent, availability, availBar, availText, rsvpButtons } from './schedule.js';
import { sortedGames, gameResult } from './games.js';
import { season } from './stats.js';
import { badgeFor } from '../teams.js';
import { buildRecap } from '../recap.js';
import { notifyNudge } from '../push.js';

export function homeView() {
  const t = team();
  const next = upcoming();
  const nextEv = next[0];
  const live = S.data.games.filter((g) => g.status === 'live');
  const recent = sortedGames().filter((g) => g.status === 'final').slice(0, 3);
  const mine = (S.session.players || []).filter((id) => player(id));
  const rec = season().rec;
  const greet = S.session.name ? `Hi, ${S.session.name.split(' ')[0]}` : 'Thunder';

  const hero = nextEv ? (() => {
    const a = availability(nextEv.id);
    const n = daysUntil(nextEv.date);
    return html`<section class="hero" aria-label="Next up">
      <div class="row" style="gap:8px"><span class="tag ${nextEv.type}">${typeLabel[nextEv.type]}</span>${nextEv.homeAway ? html`<span class="tag" style="background:rgba(255,255,255,.12);color:#dbe6f7">${nextEv.homeAway === 'home' ? 'Home' : 'Away'}</span>` : nothing}</div>
      <div class="when" style="margin-top:12px"><span class="slant">${relDay(nextEv.date)}</span></div>
      <div class="what">${eventTitle(nextEv)}</div>
      <div class="meta">${nextEv.start ? fmtTime(nextEv.start) : 'Time TBD'}${nextEv.location ? ` at ${nextEv.location}` : ''}${n > 1 ? `, ${fmtDate(nextEv.date, { month: 'short', day: 'numeric' })}` : ''}</div>
      ${!isStaff() && mine.length ? html`<div style="margin-top:14px;background:rgba(255,255,255,.96);color:var(--ink);border-radius:12px;padding:8px 10px">
        ${mine.map((pid) => html`<div class="row between" style="padding:4px 0"><div class="row">${jersey(player(pid).number)}<b>${player(pid).first}</b></div>${rsvpButtons(nextEv.id, pid)}</div>`)}</div>` : nothing}
      ${isStaff() ? html`<div style="margin-top:14px;max-width:60%">${availBar(a)}<div class="small" style="margin-top:6px;color:#dbe6f7">${availText(a)}</div></div>` : nothing}
      <div class="row" style="margin-top:14px"><button class="btn ghost sm" @click=${() => openEvent(nextEv.id)}>Details${isStaff() ? ' and availability' : ''}</button></div>
    </section>`;
  })() : html`<section class="hero"><div class="when"><span class="slant">Off day</span></div><div class="what">Nothing on the schedule yet.</div>
    ${isStaff() ? html`<div class="row" style="margin-top:14px"><a class="btn ghost sm" href="#/schedule">Add the schedule</a></div>` : nothing}</section>`;

  return html`
    ${appbar(greet, { actions: html`<a class="icon-btn" href="#/settings" aria-label="Settings">${icon.gear}</a>` })}
    <main class="page">
      ${live.map((g) => { const s = stateOf(g); return html`<a class="live-banner" href="#/game/${g.id}" style="margin-bottom:12px">
        <span class="tag live">Live</span>${badgeFor('them', g, 30)}<div class="grow"><b>${g.homeAway === 'away' ? '@' : 'vs'} ${g.opponent}</b><div class="small" style="color:#9fb2d1">${s.half ? 'Bottom' : 'Top'} ${s.inning}, ${s.outs} out${s.outs === 1 ? '' : 's'}</div></div>
        <span class="sc">${s.R.us}–${s.R.them}</span>${icon.chev}</a>`; })}
      ${hero}
      ${notifyNudge()}
      ${!isStaff() && !mine.length ? html`<a class="panel row" href="#/team" style="margin-top:12px;text-decoration:none;color:inherit">${icon.users}<span class="grow"><b>Pick your player</b><div class="small muted">So you can mark them in or out for games and practices.</div></span>${icon.chev}</a>` : nothing}

      <div class="section-h"><h2><span class="slant">${t.division} season</span></h2><a class="small" href="#/stats">Stats</a></div>
      <div class="panel record">
        <div><b>${rec.W}–${rec.L}${rec.T ? `–${rec.T}` : ''}</b><span>Record</span></div>
        <div><b>${rec.RS}</b><span>Runs for</span></div>
        <div><b>${rec.RA}</b><span>Against</span></div>
        <div><b>${next.filter((e) => e.type === 'game').length}</b><span>Games left</span></div>
      </div>

      ${recent[0] && (recent[0].log || []).length ? (() => { const g = recent[0]; const r = buildRecap(g, stateOf(g)); return html`<a class="panel recap-teaser" href="#/game/${g.id}/box" style="display:block;margin-top:12px;text-decoration:none;color:inherit">
        <div class="row" style="gap:8px">${badgeFor('us', g, 22)}<span class="small muted">${g.homeAway === 'away' ? 'at' : 'vs'}</span>${badgeFor('them', g, 22)}<span class="grow"></span><span class="small muted">Latest recap</span></div>
        <h3 style="margin-top:8px;font-size:20px"><span class="slant">${r.headline}</span></h3>
        <p class="small muted" style="margin:6px 0 0;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${r.story[0]}</p></a>`; })() : nothing}
      ${recent.length ? html`<div class="section-h"><h2><span class="slant">Recent results</span></h2><a class="small" href="#/games">All games</a></div>
        <div class="list">${recent.map((g) => { const { us, them, res } = gameResult(g); return html`<a class="item" href="#/game/${g.id}">
          <b class="display" style="font-size:24px;width:24px;color:${res === 'W' ? 'var(--yes)' : res === 'L' ? 'var(--no)' : 'var(--ink-2)'}">${res}</b>
          ${badgeFor('them', g, 30)}<span class="grow"><b>${g.homeAway === 'away' ? '@' : 'vs'} ${g.opponent}</b><div class="small muted">${fmtDate(g.date)}</div></span>
          <b class="display" style="font-size:22px">${us}–${them}</b>${icon.chev}</a>`; })}</div>` : nothing}

      ${next.length > 1 ? html`<div class="section-h"><h2><span class="slant">Coming up</span></h2><a class="small" href="#/schedule">Calendar</a></div>
        ${next.slice(1, 5).map((e) => eventCard(e))}` : nothing}
    </main>
    ${tabbar('home')}`;
}
void nav;
