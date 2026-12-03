// The record of the Games: every Games held (or cancelled), where, who topped the table, the star
// champion, and the all-time table of realms.
import { yearOf, needsArticle } from '../sim/core.js';
import { ordinal, fmtInt } from '../core/util.js';
import { esc, link } from './dom.js';

const natLink = (st, id) => (st.nations[id] ? link('n', id, st.nations[id].name) : '<span class="muted">a forgotten realm</span>');
const topOf = (h) => {
  if (h.results) {
    const m = {};
    for (const [, id] of h.results) m[id] = (m[id] || 0) + 1;
    const best = Object.entries(m).sort((a, b) => b[1] - a[1])[0];
    return best ? +best[0] : -1;
  }
  return h.top != null ? h.top : -1;
};

export function gamesSummaryHTML(app) {
  const st = app.sim.state, g = st.games;
  if (!g) return '';
  const last = [...g.held].reverse().find((h) => !h.cancelled);
  let html = `<h3>The ${esc(g.name)}</h3><p class="muted" style="margin:0 0 6px">Held every four years since Year ${fmtInt(yearOf(g.founded))}${g.count ? ` · ${g.count} so far` : ''}.`;
  if (last) {
    const star = st.people[last.star];
    html += ` Last: the ${ordinal(last.n)}, at ${st.provinces[last.city] ? link('v', last.city, st.provinces[last.city].name) : '?'} in Year ${fmtInt(last.y)} — ${natLink(st, topOf(last))} topped the table; star: ${star ? link('p', star.id, last.starName || star.name) : esc(last.starName || '?')}.`;
  }
  html += `</p><div class="ins-actions"><button class="btn small" data-games>🏅 All the Games</button></div>`;
  return html;
}

export function openGames(app) {
  const st = app.sim.state, g = st.games;
  if (!g) return;
  const tot = Object.entries(g.totals).map(([id, w]) => [+id, w]).sort((a, b) => b[1] - a[1]).slice(0, 12);
  const rows = [...g.held].reverse().map((h) => {
    if (h.cancelled) return `<tr class="muted"><td>${ordinal(h.n)}<div class="muted">${fmtInt(h.y)}</div></td><td colspan="3">cancelled${h.war != null && st.wars[h.war] ? ` — ${link('w', h.war, st.wars[h.war].name)}` : ''}</td></tr>`;
    const star = st.people[h.star];
    const starHTML = star ? link('p', star.id, h.starName || star.name) : h.starName ? esc(h.starName) : '<span class="muted">—</span>';
    const events = h.starEvents && h.starEvents.length ? ` <span class="muted">(${esc(h.starEvents.join(', '))})</span>` : '';
    const boy = h.boycott && h.boycott.length ? `<div class="muted" style="font-size:12px">boycotted by ${h.boycott.map((id) => natLink(st, id)).join(', ')}</div>` : '';
    return `<tr><td>${ordinal(h.n)}<div class="muted">${fmtInt(h.y)}</div></td><td>${st.provinces[h.city] ? link('v', h.city, st.provinces[h.city].name) : '?'}${boy}</td><td>${natLink(st, topOf(h))}</td><td>${starHTML}${events}</td></tr>`;
  }).join('');
  const founder = st.nations[g.founder];
  app.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">The ${esc(g.name)}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 8px">Founded in Year ${fmtInt(yearOf(g.founded))} by ${founder ? `${needsArticle(founder.name) ? 'the ' : ''}${natLink(st, founder.id)}` : 'a realm now forgotten'} at ${st.provinces[g.city] ? link('v', g.city, st.provinces[g.city].name) : '?'}, and held every four years unless the world is at war.</p>
    <h3>All-time table <span class="muted" style="font-weight:400">(contests won)</span></h3>
    <ol class="list">${tot.map(([id, w]) => `<li>${natLink(st, id)} <span class="muted">· ${fmtInt(w)} won${g.hosted[id] ? ` · hosted ${g.hosted[id]}×` : ''}</span></li>`).join('')}</ol>
    <h3>Every Games</h3>
    <div class="games-scroll"><table class="games-table"><thead><tr><th>Games</th><th>Host city</th><th>Top of the table</th><th>Star</th></tr></thead><tbody>${rows}</tbody></table></div>`);
  const card = document.getElementById('overlay-card');
  card.style.width = 'min(760px, 100%)';
  card.onclick = (e) => {
    if (e.target.closest('[data-close-overlay]')) { app.hideOverlay(); return; }
    const l = e.target.closest('[data-k][data-id]');
    if (l) { e.preventDefault(); app.hideOverlay(); app.navigate(l.dataset.k, +l.dataset.id); }
  };
}

export function nationGamesRow(app, n) {
  const g = app.sim.state.games;
  if (!g || !(g.totals[n.id] || g.hosted[n.id])) return null;
  return `${fmtInt(g.totals[n.id] || 0)} won${g.hosted[n.id] ? ` · hosted ${g.hosted[n.id]} time${g.hosted[n.id] === 1 ? '' : 's'}` : ''} <a href="#" class="lk" data-games>see all</a>`;
}
