// Side panel content (HTML builders).
import { esc, markup, link, swatch } from './dom.js';
import { flagSVG } from './flags.js';
import { fmtPop, fmtInt, fmtPct, clamp, roman, plural } from '../core/util.js';
import { ERAS, TECHS, GOVS, TRAITS, MONTHS } from '../sim/data.js';
import { yearOf, TICKS_PER_YEAR, fullName, personTitleName, needsArticle } from '../sim/core.js';
import { BIOMES } from '../world/biomes.js';
import { RESOURCES } from '../world/provinces.js';
import { cityPop, settlementClass } from '../sim/demography.js';
import { ageOf } from '../sim/people.js';
import { TENET_TEXT } from '../sim/society.js';
import { STRATEGIC } from '../sim/resources.js';
import { power } from '../sim/war.js';
import { lineage, wordTable, soundChanges, sinceLabel } from './tongues.js';
import { faithLoreHTML } from './faithlore.js';
import { writeSVG, scriptHTML } from './scripts.js';
import { RNG } from '../core/rng.js';
import { personName, placeName } from '../lang/language.js';
import { dynastyTreeHTML } from './narrative.js';
import { ordinaryLives } from './lives.js';
import { familySaga } from './saga.js';
import { historyPeriods } from './periods.js';
import { coinSVG } from './coins.js';
import { glossName, glossParts, wordList } from '../lang/etymology.js';
import { realmStory } from './realmstory.js';
import { gamesSummaryHTML, nationGamesRow } from './gamesview.js';
import { milestoneCount } from './milestones.js';
import { legendsHTML } from './legends.js';
import { skyHTML } from './sky.js';
import { reckoningHTML, theirDateShort } from './reckoning.js';
import { ELECTIVE } from './elections.js';
import { sayingsHTML } from './sayings.js';
import { exonym } from './exonyms.js';
import { campaignButton } from './campaign.js';
import { houseArmsHTML, personArms, realmArms, coatSVG, blazon, sealText } from './heraldry.js';

/** world era around a moment (people are drawn as they would have looked in their prime) */
function eraAround(st, tick) {
  let e = 0;
  for (const h of st.eraHistory) if (h.tick <= tick) e = h.era;
  return e;
}
function personCoin(st, p, size) {
  if (!p) return '';
  const t = p.titles && p.titles.length ? p.titles[p.titles.length - 1] : null;
  const n = st.nations[t ? t.nation : p.nation];
  return coinSVG(p, n, eraAround(st, Math.min(st.tick, p.born + 35 * 12)), size);
}

export const CATS = {
  war: { name: 'War', icon: '⚔' },
  plague: { name: 'Plague', icon: '☣' },
  politics: { name: 'Politics', icon: '♛' },
  religion: { name: 'Religion', icon: '☀' },
  science: { name: 'Science', icon: '⚗' },
  disaster: { name: 'Disaster', icon: '☄' },
  culture: { name: 'Culture', icon: '❦' },
  people: { name: 'People', icon: '☺' },
  trade: { name: 'Trade', icon: '⇄' },
  world: { name: 'World', icon: '◎' },
  divine: { name: 'Divine', icon: '✦' },
};

const yr = (t) => `Y${yearOf(t)}`;
const yspan = (a, b) => (b == null ? `${yr(a)}–` : `${yr(a)}–${yearOf(b)}`);

export function nationLink(st, id, withFlag = true) {
  const n = st.nations[id];
  if (!n) return '<span class="muted">a forgotten realm</span>';
  return `${withFlag ? flagSVG(n.flag, 18, 12, 'flag mini') : ''}${link('n', n.id, n.name, n.alive ? '' : 'dead')}`;
}
export function personLink(st, id, withTitle = false) {
  const p = st.people[id];
  if (!p) return '<span class="muted">lost to history</span>';
  return link('p', p.id, withTitle ? personTitleName(p) : fullName(p), p.died != null ? 'dead' : '');
}
const provLink = (st, id) => (st.provinces[id] ? link('v', id, st.provinces[id].name) : '?');

function stat(label, value, cls = '') {
  return `<div class="stat ${cls}"><div class="stat-v">${value}</div><div class="stat-l">${label}</div></div>`;
}
function tongueOf(st, cid) {
  const c = st.cultures[cid];
  if (!c) return 'an old tongue';
  return `the ${st.provinces.some((p) => p.culture === c.id) ? '' : 'old '}${esc(c.name)} tongue`;
}
function meaningRow(g, where) {
  return g ? row('Name means', `“${esc(g.meaning)}”${where ? ` in ${where}` : ''} <span class="muted">(${esc(glossParts(g))})</span>`) : '';
}

function row(label, value) {
  return `<div class="kv"><span class="k">${label}</span><span class="v">${value}</span></div>`;
}

export function eventHTML(st, ev, opts = {}) {
  const c = CATS[ev.cat] || CATS.world;
  const loc = ev.loc >= 0 ? ` data-loc="${ev.loc}"` : '';
  return `<li class="ev imp${ev.imp} cat-${ev.cat}"${loc}><span class="ev-ic" title="${c.name}">${c.icon}</span><div class="ev-body"><span class="ev-date">${opts.noYear ? '' : `Year ${yearOf(ev.t)}`}</span> ${markup(ev.text)}</div></li>`;
}

// ---------------------------------------------------------------------------------------------
export function worldPanel(app) {
  const sim = app.sim, st = sim.state;
  const alive = sim.aliveNations().map((id) => st.nations[id]);
  const pop = st.provinces.reduce((s, p) => s + p.pop, 0);
  const wars = [...sim.activeWars].map((id) => st.wars[id]).filter(Boolean);
  const dis = [...sim.activeDiseases].map((id) => st.diseases[id]).filter(Boolean);
  const top = alive.slice().sort((a, b) => b.pop - a.pop).slice(0, 8);
  const religions = new Map();
  for (const p of st.provinces) religions.set(p.religion, (religions.get(p.religion) || 0) + p.pop);
  const topRel = [...religions.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const cities = st.provinces.filter((p) => p.pop > 0).sort((a, b) => cityPop(b) - cityPop(a)).slice(0, 5);
  let html = '';
  if (app.awaySummary) html += app.awaySummary;
  { const c0 = Object.values(st.cultures).sort((a, b) => a.id - b.id)[0]; const g = c0 && glossName(st.worldName, c0.lang, 'root');
    if (g) html += `<p class="muted" style="margin:2px 0 8px">In the oldest tongue, <b>${esc(st.worldName)}</b> means “${esc(g.meaning)}”.</p>`; }
  html += `<div class="stats">${stat('People', fmtPop(pop))}${stat('Nations', alive.length)}${stat('Wars', wars.length, wars.length ? 'hot' : '')}${stat('Plagues', dis.length, dis.length ? 'sick' : '')}</div>`;
  const periods = historyPeriods(st);
  const cur = periods[periods.length - 1];
  if (cur && periods.length > 1) html += `<p class="period-now pc-${cur.cls}">This is <b>${esc(cur.name)}</b> <span class="muted">(since Year ${cur.y0})</span>. ${markup(cur.desc)} <a href="#" data-tab-go="stats">All periods →</a></p>`;
  html += `<div class="ins-actions"><button class="btn small" data-ms>🏆 Milestones ${milestoneCount(app).got}/${milestoneCount(app).all}</button><button class="btn small" data-quiz>❓ History quiz</button><button class="btn small" data-atlas>🗺 Atlas page</button><button class="btn small" data-tongues="">🌳 Tree of peoples</button><button class="btn small" data-news="${app.history ? app.history.year : Math.max(1, yearOf(st.tick) - (st.tick % TICKS_PER_YEAR < 3 ? 1 : 0))}">📰 Read the news of the year</button></div>`;
  const follow = (app.meta.follow || []).map((id) => st.nations[id]).filter(Boolean);
  if (follow.length) {
    html += `<h3>Realms you follow</h3><ul class="list">${follow.map((n) => {
      if (!n.alive) return `<li>${nationLink(st, n.id)} <span class="muted">fell in Year ${yearOf(n.fell)}</span></li>`;
      const r = st.people[n.ruler];
      const atWar = n.wars.some((w) => st.wars[w] && st.wars[w].active);
      return `<li>${nationLink(st, n.id)} <span class="muted">${fmtPop(n.pop)} · ${n.provs.length} prov.${r ? ` · ${esc(personTitleName(r))}` : ''}${atWar ? ' · <span class="hot">at war</span>' : ''}</span></li>`;
    }).join('')}</ul>`;
  }
  html += `<h3>Great powers</h3><ol class="list">${top.map((n) => `<li>${nationLink(st, n.id)} <span class="muted">${fmtPop(n.pop)} · ${n.provs.length} prov. · ${ERAS[n.era].short}</span></li>`).join('')}</ol>`;
  if (wars.length) {
    html += `<h3>Wars raging</h3><ul class="list">${wars.slice(0, 10).map((w) => `<li>${link('w', w.id, w.name)} <span class="muted">since ${yr(w.start)} · score ${w.score > 0 ? '+' : ''}${Math.round(w.score)}</span></li>`).join('')}</ul>`;
  }
  if (dis.length) {
    html += `<h3>Epidemics</h3><ul class="list">${dis.map((d) => `<li>${link('d', d.id, d.name)} <span class="muted">${fmtPop(d.deaths)} dead · ${d.provsHit} provinces</span></li>`).join('')}</ul>`;
  }
  { const bands = st.pirates ? Object.values(st.pirates).filter((b) => b.active) : [];
    if (bands.length) html += `<h3>Pirates</h3><ul class="list">${bands.map((b) => `<li>${esc(b.name.charAt(0).toUpperCase() + b.name.slice(1))} <span class="muted">under</span> ${st.people[b.captain] ? personLink(st, b.captain) : '?'} <span class="muted">· ${b.ships} ships · ${b.raids} raids · haven</span> ${provLink(st, b.haven)}</li>`).join('')}</ul>`; }
  html += gamesSummaryHTML(app);
  { const all = [];
    for (const w of Object.values(st.wars)) w.battles.forEach((b, i) => all.push({ w, b, i, dead: b.attLoss + b.defLoss }));
    const top5 = all.sort((a, b) => b.dead - a.dead).slice(0, 5);
    if (top5.length) html += `<h3>Bloodiest battles</h3><ol class="list">${top5.map(({ w, b, i, dead }) => `<li><a class="lk" href="#" data-battle="${w.id}:${i}">${esc(b.name)}</a> <span class="muted">Y${yearOf(b.t)} · ${fmtInt(dead)} fell</span></li>`).join('')}</ol>`; }
  html += `<h3>Largest cities</h3><ol class="list">${cities.map((p) => `<li>${provLink(st, p.id)} <span class="muted">${fmtPop(cityPop(p))} · ${p.owner >= 0 ? esc(st.nations[p.owner].name) : 'tribal'}</span></li>`).join('')}</ol>`;
  html += `<h3>Faiths</h3><ul class="list">${topRel.map(([rid, n]) => { const r = st.religions[rid]; return r ? `<li>${swatch(r.color)}${link('r', r.id, r.name)} <span class="muted">${fmtPct(n / pop)}</span></li>` : ''; }).join('')}</ul>`;
  const c = st.climate;
  const climText = c.anomaly < -0.4 ? 'A cold age grips the world.' : c.anomaly > 0.6 ? 'The world is unusually warm.' : 'The climate is mild.';
  html += `<h3>Climate</h3><p class="muted">${climText} Temperature anomaly ${c.anomaly >= 0 ? '+' : ''}${c.anomaly.toFixed(2)}°.${c.volcanic > 0.1 ? ' Volcanic ash still dims the sun.' : ''}${c.warming > 0.3 ? ` Industrial warming: +${(c.warming * 0.35).toFixed(2)}°.` : ''}</p>`;
  html += `<h3>Ages of the world</h3><ol class="eras">${st.eraHistory.map((e) => `<li><span class="era-dot" style="background:${ERAS[e.era].color}"></span>${ERAS[e.era].name} <span class="muted">from Year ${yearOf(e.tick)}${e.fall ? ' · after the Fall' : e.nation != null && st.nations[e.nation] ? ` · led by ${nationLink(st, e.nation, false)}` : ''}</span></li>`).join('')}</ol>`;
  const recent = st.events.filter((e) => e.imp >= 3).slice(-12).reverse();
  html += `<h3>Latest notable events</h3><ul class="chron">${recent.map((e) => eventHTML(st, e)).join('')}</ul>`;
  return html;
}

// ---------------------------------------------------------------------------------------------
/** Find anything by name: realms (incl. former names), places, people, faiths, peoples, houses, wars, plagues. */
export function findResults(app, q) {
  const st = app.sim.state;
  q = (q || '').trim().toLowerCase();
  if (q.length < 2) return '';
  const out = [];
  const sc = (name) => { const n = String(name || '').toLowerCase(); const i = n.indexOf(q); return i < 0 ? -1 : (i === 0 || n[i - 1] === ' ' ? 0 : 1) + n.length / 200; };
  const kind = (t) => ` <span class="muted">· ${t}</span>`;
  for (const n of Object.values(st.nations)) {
    let s = sc(n.name), extra = '';
    if (s < 0 && n.nameHistory) for (const h of n.nameHistory) if (sc(h.name) >= 0) { s = 1.5; extra = ` (once ${esc(h.name)})`; break; }
    if (s >= 0) out.push([s - (n.alive ? 0.4 : 0), `${nationLink(st, n.id)}${extra}${kind(n.alive ? 'realm' : `fallen realm, ${yspan(n.founded, n.fell)}`)}`]);
  }
  st.provinces.forEach((p, i) => {
    let s = sc(p.name), was = '';
    if (s < 0 && p.oldNames) for (const o of p.oldNames) { const so = sc(o.name); if (so >= 0) { s = so - 0.2; was = o.name; break; } }
    if (s >= 0) out.push([s + 0.1, `${provLink(st, i)}${kind(`place${was ? ', once called ' + esc(was) : ''}${p.owner >= 0 && st.nations[p.owner] ? ' in ' + esc(st.nations[p.owner].name) : ''}`)}`]);
  });
  for (const p of Object.values(st.people)) { const s = sc(fullName(p)); if (s >= 0) out.push([s + 0.3 - Math.min(0.25, (p.fame || 0) / 200), `${personLink(st, p.id, true)}${kind(p.died == null ? 'living' : yspan(p.born, p.died))}`]); }
  for (const r of Object.values(st.religions)) { const s = sc(r.name); if (s >= 0) out.push([s + 0.2, `${link('r', r.id, r.name)}${kind(r.alive === false ? 'vanished faith' : 'faith')}`]); }
  for (const c of Object.values(st.cultures)) { const s = sc(c.name); if (s >= 0) out.push([s + 0.2, `${link('c', c.id, c.name)}${kind('people')}`]); }
  for (const d of Object.values(st.dynasties)) { const s = sc(d.name); if (s >= 0) out.push([s + 0.35, `${link('y', d.id, 'House ' + d.name)}${kind('dynasty')}`]); }
  for (const w of Object.values(st.wars)) { const s = sc(w.name); if (s >= 0) out.push([s + 0.3, `${link('w', w.id, w.name)}${kind(w.active ? 'war, ongoing' : `war, ${yspan(w.start, w.end)}`)}`]); }
  for (const d of Object.values(st.diseases)) { const s = sc(d.name); if (s >= 0) out.push([s + 0.3, `${link('d', d.id, d.name)}${kind(`epidemic, ${yr(d.start)}`)}`]); }
  if (!out.length) return '<p class="muted">Nothing by that name.</p>';
  out.sort((a, b) => a[0] - b[0]);
  return `<ul class="list find-res">${out.slice(0, 40).map((x) => `<li>${x[1]}</li>`).join('')}</ul>${out.length > 40 ? `<p class="muted">…and ${out.length - 40} more. Type more letters to narrow it down.</p>` : ''}`;
}

export function nationsPanel(app, sortKey = 'pop', showDead = false) {
  const st = app.sim.state;
  const list = Object.values(st.nations).filter((n) => (showDead ? !n.alive : n.alive));
  const key = {
    pop: (n) => -(n.alive ? n.pop : n.peakPop),
    provs: (n) => -(n.alive ? n.provs.length : n.peakProvs),
    name: (n) => n.name,
    age: (n) => n.founded,
    era: (n) => -n.era,
  }[sortKey] || ((n) => -n.pop);
  list.sort((a, b) => { const ka = key(a), kb = key(b); return ka < kb ? -1 : ka > kb ? 1 : 0; });
  const rows = list.slice(0, 300).map((n) => {
    const ruler = st.people[n.ruler];
    return `<tr><td>${nationLink(st, n.id)}</td><td class="num">${n.alive ? n.provs.length : n.peakProvs}</td><td class="num">${fmtPop(n.alive ? n.pop : n.peakPop)}</td><td>${ERAS[n.era].short}</td><td class="muted">${n.alive ? (GOVS[n.gov] || {}).name || n.gov : `fell ${yr(n.fell)}`}</td></tr>`;
  }).join('');
  return `<div class="find"><input type="search" id="find-q" placeholder="Find a realm, person, place, faith, people or war…" value="${esc(app.findQ || '')}" aria-label="Find by name"><div id="find-res">${findResults(app, app.findQ)}</div></div>
    <div class="seg">
      <button data-nsort="pop" class="${sortKey === 'pop' ? 'on' : ''}">Population</button>
      <button data-nsort="provs" class="${sortKey === 'provs' ? 'on' : ''}">Size</button>
      <button data-nsort="age" class="${sortKey === 'age' ? 'on' : ''}">Oldest</button>
      <button data-nsort="era" class="${sortKey === 'era' ? 'on' : ''}">Tech</button>
      <button data-nsort="name" class="${sortKey === 'name' ? 'on' : ''}">A–Z</button>
    </div>
    <label class="chk"><input type="checkbox" data-ndead ${showDead ? 'checked' : ''}> Show fallen realms (${Object.values(st.nations).filter((n) => !n.alive).length})</label>
    <table class="tbl"><thead><tr><th>Realm</th><th class="num">Prov.</th><th class="num">${showDead ? 'Peak pop.' : 'People'}</th><th>Era</th><th>${showDead ? 'Fate' : 'Government'}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// ---------------------------------------------------------------------------------------------
export function inspector(app, kind, id) {
  const st = app.sim.state;
  switch (kind) {
    case 'v': return provinceView(app, st.provinces[id]);
    case 'n': return nationView(app, st.nations[id]);
    case 'p': return personView(app, st.people[id]);
    case 'w': return warView(app, st.wars[id]);
    case 'd': return diseaseView(app, st.diseases[id]);
    case 'r': return religionView(app, st.religions[id]);
    case 'c': return cultureView(app, st.cultures[id]);
    case 'y': return dynastyView(app, st.dynasties[id]);
    case 't': return techView(app, +id);
    case 'f': return sagaView(app, +id);
    default: return '<p class="muted">Nothing selected.</p>';
  }
}

function provinceView(app, pr) {
  if (!pr) return lost();
  const sim = app.sim, st = sim.state;
  const wp = app.world.provinces[pr.id];
  const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
  const cul = st.cultures[pr.culture], rel = st.religions[pr.religion];
  const biomeCounts = Object.entries(wp.biomeCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([b, c]) => `${BIOMES[b].name} ${Math.round((c / wp.area) * 100)}%`);
  let html = `<div class="ins-head"><div class="ins-kicker">${settlementClass(pr)}${owner && owner.capital === pr.id ? ' · capital' : ''}</div><h2>${esc(pr.name)}</h2>
    <div class="ins-sub">${owner ? nationLink(st, owner.id) : '<span class="muted">Tribal lands (no state)</span>'}</div></div>`;
  html += `<div class="stats">${stat('People', fmtPop(pr.pop))}${stat('City', fmtPop(cityPop(pr)))}${stat('Develop.', pr.dev.toFixed(1))}${stat('Unrest', Math.round(pr.unrest), pr.unrest > 55 ? 'hot' : '')}</div>`;
  if (pr.pop >= 50) html += `<div class="ins-actions"><button class="btn small" data-cityview="${pr.id}">🏙 A view of ${esc(pr.name)}</button><button class="btn small" data-dig="${pr.id}">⛏ Dig here</button></div>`;
  if (pr.namedFor != null) html += row('Named after', personLink(st, pr.namedFor));
  else { const k0 = st.history.keyframes[0]; const oc = pr.nameCul != null ? pr.nameCul : k0 ? k0.culture[pr.id] : pr.culture; const c0 = st.cultures[oc]; html += meaningRow(c0 && glossName(pr.name, c0.lang, 'place'), tongueOf(st, oc)); }
  if (pr.oldNames && pr.oldNames.length) html += row('Formerly', pr.oldNames.slice().reverse().map((o) => `${esc(o.name)} <span class="muted">(until Year ${yearOf(o.until)})</span>`).join(', '));
  { const band = st.pirates && Object.values(st.pirates).find((b) => b.active && b.haven === pr.id);
    if (band) html += row('Pirate haven', `<span class="hot">${esc(band.name.charAt(0).toUpperCase() + band.name.slice(1))}</span> under ${st.people[band.captain] ? personLink(st, band.captain) : '?'} · ${band.ships} ships`); }
  html += row('People', cul ? `${swatch(cul.color)}${link('c', cul.id, cul.name)}` : '?');
  html += row('Faith', rel ? `${swatch(rel.color)}${link('r', rel.id, rel.name)}` : '?');
  html += row('Land', esc(biomeCounts.join(', ')));
  html += row('Climate', `${wp.avgTemp.toFixed(0)}°C average · latitude ${Math.abs(wp.lat).toFixed(0)}°${wp.lat >= 0 ? 'N' : 'S'}`);
  if (wp.river) html += row('River', ['', 'stream', 'river', 'great river', 'mighty river'][Math.min(4, wp.river)]);
  if (wp.coastal) html += row('Coast', 'yes — harbour and fisheries');
  html += row('Resources', wp.resources.length ? wp.resources.map((r) => `<span class="res" title="${esc(RESOURCES[r].name)}">${RESOURCES[r].icon} ${esc(RESOURCES[r].name)}</span>`).join(' ') : '<span class="muted">none of note</span>');
  html += row('Land can feed', fmtPop(pr.K));
  if (pr.trade > 0.05) html += row('Trade', `${pr.trade.toFixed(1)} (on ${st.routes.filter((r) => r.a === pr.id || r.b === pr.id || r.path.includes(pr.id)).length} routes)`);
  if (pr.occ >= 0) html += row('Occupied by', nationLink(st, pr.occ));
  if (pr.famine > 0) html += row('Famine', '<span class="hot">people are starving</span>');
  if (pr.drought > 0) html += row('Drought', `${Math.ceil(pr.drought / 12)} more year(s)`);
  if (pr.devast > 0.05) html += row('War damage', fmtPct(pr.devast));
  const holy = Object.values(st.religions).filter((r) => r.holy === pr.id);
  if (holy.length) html += row('Holy site of', holy.map((r) => link('r', r.id, r.name)).join(', '));
  if (pr.wonders && pr.wonders.length) html += row('Wonders', pr.wonders.map((w) => esc(st.wonders[w].name)).join(', '));
  const ruinedWonders = Object.values(st.wonders).filter((w) => w.prov === pr.id && w.destroyed);
  if (ruinedWonders.length) html += row('Ruins', ruinedWonders.map((w) => `<span class="muted">${esc(w.name)}</span>`).join(', '));
  for (const did of sim.activeDiseases) {
    const d = st.diseases[did];
    if (d && d.I && d.I[pr.id] > 0.0005) html += row('Disease', `${link('d', d.id, d.name)} — ${fmtPct(d.I[pr.id], 1)} sick`);
  }
  const lives = ordinaryLives(sim, app.world, pr.id, 2);
  if (lives) html += `<h3>Ordinary lives</h3><div class="lives">${lives}</div>`;
  if (pr.pop >= 50) html += `<div class="ins-actions"><button class="btn small" data-saga="${pr.id}" data-saga-k="0">👪 Follow a family of ${esc(pr.name)} through the ages</button></div>`;
  const evs = st.events.filter((e) => e.loc === pr.id).slice(-15).reverse();
  if (evs.length) html += `<h3>History of ${esc(pr.name)}</h3><ul class="chron">${evs.map((e) => eventHTML(st, e)).join('')}</ul>`;
  if (app.powersEnabled) html += `<div class="ins-actions"><button class="btn small" data-power-target="${pr.id}">✦ Use a divine power here</button></div>`;
  return html;
}

// what the neighbouring peoples call a realm, in their own sounds
function knownAbroad(app, n) {
  const st = app.sim.state, W = app.world.provinces;
  const cnt = new Map();
  for (const p of n.provs) for (const nb of W[p].nbrs) {
    const o = st.provinces[nb].owner;
    const on = o >= 0 && o !== n.id ? st.nations[o] : null;
    if (on && on.alive && on.culture !== n.culture) cnt.set(on.culture, (cnt.get(on.culture) || 0) + 1);
  }
  const own = n.root || n.name;
  const seen = new Set([own]);
  const out = [];
  for (const [cid] of [...cnt.entries()].sort((a, b) => b[1] - a[1])) {
    const c = st.cultures[cid];
    if (!c) continue;
    const w = exonym(c, own);
    if (seen.has(w)) continue;
    seen.add(w);
    out.push(`<i>${esc(w)}</i> to the ${link('c', c.id, c.name)}`);
    if (out.length >= 3) break;
  }
  return out.join('; ');
}

function nationView(app, n) {
  if (!n) return lost();
  const sim = app.sim, st = sim.state;
  const ruler = st.people[n.ruler];
  const heir = st.people[n.heir];
  const cul = st.cultures[n.culture], rel = st.religions[n.religion];
  const g = GOVS[n.gov] || {};
  const age = Math.round(((n.alive ? st.tick : n.fell) - n.founded) / TICKS_PER_YEAR);
  let html = `<div class="ins-head nation-head">${flagSVG(n.flag, 66, 44, 'flag big')}<div><div class="ins-kicker">${n.alive ? esc(g.name || n.gov) : 'Fallen realm'} · founded Year ${yearOf(n.founded)}</div><h2>${esc(n.name)}</h2>${st.cultures[n.culture] ? `<div class="ins-script">${writeSVG(st, st.cultures[n.culture], n.root || n.name, 24, `${n.name} in the ${st.cultures[n.culture].name} script`)}</div>` : ''}
    <div class="ins-sub">${n.alive ? `${age} years old` : `Fell in Year ${yearOf(n.fell)} after ${age} years`}${n.parent && st.nations[n.parent] ? ` · split from ${nationLink(st, n.parent, false)}` : ''}</div></div></div>`;
  if (n.alive) {
    html += `<div class="stats">${stat('People', fmtPop(n.pop))}${stat('Provinces', n.provs.length)}${stat('Army', fmtPop(n.army + Object.values(st.armies).filter((a) => a.nation === n.id).reduce((s, a) => s + a.soldiers, 0)))}${stat('Stability', Math.round(n.stability), n.stability < 30 ? 'hot' : '')}</div>`;
    html += row('Ruler', ruler ? `<span class="coin-inline">${personCoin(st, ruler, 26)}</span>${personLink(st, ruler.id, true)} <span class="muted">age ${ageOf(sim, ruler)}, since Y${yearOf(n.rulerSince)}</span>` : '<span class="muted">interregnum</span>');
    if (heir) html += row('Heir', `${personLink(st, heir.id)} <span class="muted">age ${ageOf(sim, heir)}</span>`);
    if (n.dynasty && st.dynasties[n.dynasty]) html += row('Dynasty', link('y', n.dynasty, 'House ' + st.dynasties[n.dynasty].name));
  if (n.era >= 3) { try { const ra = realmArms(app, n); if (ra) { const bz = blazon(ra); html += row('Arms', `<span class="arms-inline">${coatSVG(ra, 30, bz)}<i>${esc(bz)}</i></span>`); } } catch (e) { console.error(e); } }
    html += row('Capital', provLink(st, n.capital));
    html += row('People', cul ? `${swatch(cul.color)}${link('c', cul.id, cul.name)}` : '?');
    if (cul) html += meaningRow(glossName(n.root, cul.lang, 'root'), tongueOf(st, cul.id));
    if (cul && n.alive) { try { html += row('Their date', `${esc(theirDateShort(app, cul))} <span class="muted">(${link('c', cul.id, 'their reckoning')})</span>`); } catch (e) { console.error(e); } }
    if (n.alive) { try { const ab = knownAbroad(app, n); if (ab) html += row('Known abroad as', ab); } catch (e) { console.error(e); } }
    html += row('State faith', rel ? `${swatch(rel.color)}${link('r', rel.id, rel.name)}` : '?');
    html += row('Technology', `${ERAS[n.era].name} · ${n.techs.filter(Boolean).length}/${TECHS.length} known`);
    const needs = STRATEGIC.filter((r) => n.era >= r.from && n.era <= r.to);
    if (needs.length) html += row('Strategic', needs.map((r) => `<span class="res ${n.res && n.res.includes(r.key) ? '' : 'lack'}" title="${n.res && n.res.includes(r.key) ? 'has' : 'lacks'} ${esc(r.name)}">${RESOURCES[r.key].icon} ${esc(RESOURCES[r.key].name)} ${n.res && n.res.includes(r.key) ? '✓' : '✗'}</span>`).join(' '));
    html += row('Treasury', `${fmtInt(n.treasury)} talents <span class="muted">(+${n.income ? n.income.toFixed(0) : 0}/yr)</span>`);
    html += row('Military power', fmtPop(power(sim, n)));
    if (n.golden > st.tick) html += row('Golden age', `until Year ${yearOf(n.golden)}`);
    { const gr = nationGamesRow(app, n); if (gr) html += row('At the Games', gr); }
    if (n.overlord >= 0) html += row('Overlord', nationLink(st, n.overlord));
    if (n.vassals.length) html += row('Vassals', n.vassals.map((v) => nationLink(st, v)).join(', '));
    if (n.allies.length) html += row('Allies', n.allies.map((v) => nationLink(st, v)).join(', '));
    const wars = n.wars.map((w) => st.wars[w]).filter((w) => w && w.active);
    if (wars.length) html += row('At war', wars.map((w) => link('w', w.id, w.name)).join(', '));
    const rivals = Object.entries(n.rel).filter(([k, v]) => v < -40 && st.nations[k] && st.nations[k].alive).sort((a, b) => a[1] - b[1]).slice(0, 4);
    if (rivals.length) html += row('Hostile to', rivals.map(([k]) => nationLink(st, +k)).join(', '));
  } else {
    html += `<div class="stats">${stat('Peak provinces', n.peakProvs)}${stat('Peak people', fmtPop(n.peakPop))}${stat('Lasted', age + ' yrs')}</div>`;
    html += row('Fate', esc({ conquest: 'Conquered', collapse: 'Collapsed', union: 'United with another realm', rebellion: 'Overthrown', extinct: 'Faded away' }[n.fellReason] || 'Fell'));
    if (cul) html += row('People', `${swatch(cul.color)}${link('c', cul.id, cul.name)}`);
  }
  html += `<h3>Its story</h3><p class="realm-story">${markup(realmStory(st, n))}</p>`;
  if (n.alive) html += `<div class="ins-actions"><button class="btn small" data-travel="${n.id}">🧳 A traveller's account of ${needsArticle(n.name) ? 'the ' : ''}${esc(n.name)}</button><button class="btn small" data-letters="${n.id}">✉ Letters</button><button class="btn small" data-census="${n.id}">📊 Census</button>${ELECTIVE.has(n.gov) ? `<button class="btn small" data-elections="${n.id}">🗳 Elections</button>` : ''}${n.era >= 5 && st.cultures[n.culture] ? `<button class="btn small" data-anthem="${n.id}">🎺 Anthem</button>` : ''}</div>`;
  if (n.series && n.series.length >= 3) {
    const peakY = n.peakTick != null ? yearOf(n.peakTick) : null;
    html += `<h3>Rise and fall</h3><canvas class="chart" id="ch-nation" data-nid="${n.id}"></canvas><div class="chart-legend"><span><span class="sw" style="background:#9c3d1f"></span>people</span><span><span class="sw" style="background:#3f6c8f"></span>provinces</span></div>`;
    if (peakY && (!n.alive || yearOf(st.tick) - peakY > 20)) html += `<div class="ins-actions"><button class="btn small" data-peak-year="${peakY}" data-peak-nation="${n.id}">🗺 Show it at its height (Year ${peakY})</button></div>`;
  }
  if (n.nameHistory && n.nameHistory.length) html += row('Formerly', n.nameHistory.slice(-4).map((x) => `${esc(x.name)} <span class="muted">(to Y${yearOf(x.until)})</span>`).join(', '));
  // rulers
  const rulers = Object.values(st.people).filter((p) => p.titles.some((t) => t.nation === n.id)).sort((a, b) => {
    const ta = a.titles.find((t) => t.nation === n.id).from, tb = b.titles.find((t) => t.nation === n.id).from;
    return tb - ta;
  }).slice(0, 14);
  if (rulers.length) {
    html += `<h3>Rulers</h3><ol class="list rulers">${rulers.map((p) => { const t = p.titles.filter((x) => x.nation === n.id).pop(); return `<li><span class="coin-inline">${personCoin(st, p, 22)}</span>${personLink(st, p.id, true)} <span class="muted">${yspan(t.from, t.to)}</span></li>`; }).join('')}</ol>`;
  }
  const hist = n.hist.map((id) => st.events.find((e) => e.id === id)).filter(Boolean).slice(-25).reverse();
  if (hist.length) html += `<h3>Chronicle of ${needsArticle(n.name) ? 'the ' : ''}${esc(n.name)}</h3><ul class="chron">${hist.map((e) => eventHTML(st, e)).join('')}</ul>`;
  const followed = (app.meta.follow || []).includes(n.id);
  html += `<div class="ins-actions">${n.alive ? `<button class="btn small ${followed ? 'primary' : ''}" data-follow="${n.id}">${followed ? '★ Following' : '☆ Follow this realm'}</button>` : ''}<button class="btn small" data-chron-nation="${n.id}">📜 Full chronicle of this realm</button>${n.alive ? `<button class="btn small" data-mapmode="diplomacy">⚭ Relations on the map</button>` : ''}${n.alive && app.powersEnabled ? `<button class="btn small" data-power-nation="${n.id}">✦ Divine powers</button>` : ''}</div>`;
  return html;
}

function personView(app, p) {
  if (!p) return lost();
  const sim = app.sim, st = sim.state;
  const alive = p.died == null;
  const age = alive ? ageOf(sim, p) : Math.floor((p.died - p.born) / TICKS_PER_YEAR);
  const role = p.great ? { prophet: 'Prophet', scholar: 'Scholar', inventor: 'Inventor', artist: 'Artist', architect: 'Architect', explorer: 'Explorer', philosopher: 'Philosopher', reformer: 'Reformer' }[p.great] || 'Great figure' : { ruler: 'Ruler', heir: 'Heir', consort: 'Consort', child: 'Royal child', general: 'General', veteran: 'General (retired)', pirate: 'Pirate captain', athlete: 'Champion of the Games', noble: 'Noble', deposed: 'Deposed ruler', former: 'Former leader' }[p.role] || 'Notable';
  const cause = { old_age: 'old age', illness: 'illness', plague: 'plague', battle: 'killed in battle', assassinated: 'assassinated', executed: 'executed', accident: 'an accident', childbirth: 'childbirth', disaster: 'a disaster', deposed: 'in exile' }[p.cause] || p.cause;
  let html = `<div class="ins-head person-head"><div class="coin-wrap">${personCoin(st, p, 78)}</div><div class="ins-kicker">${role}${p.gender === 'f' ? ' · woman' : ' · man'}</div><h2>${esc(personTitleName(p))}</h2>
    <div class="ins-sub">${alive ? `Age ${age}, born Year ${yearOf(p.born)}` : `Year ${yearOf(p.born)} – ${yearOf(p.died)} (aged ${age}), died of ${esc(cause)}`}</div></div>`;
  if (p.nation >= 0 && st.nations[p.nation]) html += row('Realm', nationLink(st, p.nation));
  if (p.birthplace >= 0) html += row('Born in', provLink(st, p.birthplace));
  if (p.dynasty && st.dynasties[p.dynasty]) {
    html += row('House', link('y', p.dynasty, st.dynasties[p.dynasty].name));
    try { const pa = personArms(app, p); if (pa) { const bz = pa.spec.seal ? sealText(pa.spec) : blazon(pa.spec); html += row(pa.spec.seal ? 'Seal' : 'Arms', `<span class="arms-inline">${coatSVG(pa.spec, 30, bz)}<span><i>${esc(bz)}</i> <span class="muted">— ${esc(pa.note)}</span></span></span>`); } } catch (e) { console.error(e); }
  }
  const cul = st.cultures[p.culture], rel = st.religions[p.religion];
  if (cul) html += row('People', link('c', cul.id, cul.name));
  if (cul) html += meaningRow(glossName(p.name, cul.lang, 'person', p.gender), '');
  if (rel) html += row('Faith', link('r', rel.id, rel.name));
  html += row('Traits', p.traits.map((t) => `<span class="tag">${esc(TRAITS[t] ? TRAITS[t].name : t)}</span>`).join(' ') || '—');
  html += row('Skills', `War ${p.mil} · Diplomacy ${p.dip} · Rule ${p.adm} · Learning ${p.lrn}`);
  if (p.band != null && st.pirates && st.pirates[p.band]) {
    const b = st.pirates[p.band];
    html += row('Pirate band', `${esc(b.name.charAt(0).toUpperCase() + b.name.slice(1))} · haven ${provLink(st, b.haven)} · ${b.raids} raids${b.active ? ` · ${b.ships} ships` : { destroyed: ' · destroyed', scattered: ' · scattered', pardoned: ' · disbanded', steam: ' · hunted down' }[b.endReason] || ''}`);
  }
  if (p.wins || p.losses) {
    html += row('Battles', `${p.wins} won · ${p.losses} lost`);
    const fought = [];
    for (const w of Object.values(st.wars)) w.battles.forEach((b, i) => { if (b.wGen === p.id || b.lGen === p.id) fought.push({ w, b, i }); });
    if (fought.length) html += `<ul class="list battles">${fought.sort((a, b) => a.b.t - b.b.t).slice(-8).map(({ w, b, i }) => `<li>${b.wGen === p.id ? '<span class="won">won</span>' : '<span class="hot">lost</span>'} <a class="lk" href="#" data-battle="${w.id}:${i}">${esc(b.name)}</a> <span class="muted">Y${yearOf(b.t)}</span></li>`).join('')}</ul>`;
  }
  if (p.titles.length) html += row('Titles', p.titles.map((t) => `${esc(t.t)} <span class="muted">(${yspan(t.from, t.to)})</span>`).join('<br>'));
  const fam = [];
  if (p.father) fam.push(`Father: ${personLink(st, p.father)}`);
  if (p.mother) fam.push(`Mother: ${personLink(st, p.mother)}`);
  if (p.spouse) fam.push(`Spouse: ${personLink(st, p.spouse)}`);
  if (p.children.length) fam.push(`Children: ${p.children.map((c) => personLink(st, c)).join(', ')}`);
  if (fam.length) html += `<h3>Family</h3><p>${fam.join('<br>')}</p>`;
  if (p.deeds.length) html += `<h3>Deeds</h3><ul class="deeds">${p.deeds.map((d) => `<li>${markup(d)}</li>`).join('')}</ul>`;
  return html;
}

function sagaView(app, id) {
  const st = app.sim.state;
  const provId = Math.floor(id / 100), k = id % 100;
  const s = familySaga(app.sim, app.world, provId, k, app.sagaShow || 8);
  if (!s) return lost();
  let html = `<div class="ins-head"><div class="ins-kicker">A family through the ages</div><h2>The ${esc(s.family)} family</h2>
    <div class="ins-sub">of ${provLink(st, provId)} · ${s.total} generations since the first years of the world</div></div>`;
  html += `<p class="muted" style="font-size:12.5px">Ordinary people, followed from parent to child. Their lives are shaped by what really happened here: the battles, plagues, famines and conquests in the chronicle.</p>`;
  if (s.shownFrom > 0) html += `<div class="ins-actions"><button class="btn small" data-saga-more="${id}">↑ Show ${Math.min(12, s.shownFrom)} earlier generation${Math.min(12, s.shownFrom) === 1 ? '' : 's'}</button></div>`;
  html += `<ol class="saga">${s.gens.map((g) => `<li class="${g.alive ? 'alive' : ''}"><div class="saga-y">${g.years}</div><div class="saga-b"><b>${esc(g.name)}</b> <span class="muted">· ${esc(g.job)}${g.alive ? ' · living' : ''}</span><p>${markup(g.html)}</p></div></li>`).join('')}</ol>`;
  html += `<div class="ins-actions"><button class="btn small" data-saga="${provId}" data-saga-k="${(k + 1) % 100}">👪 Follow another family of ${esc(s.prov.name)}</button></div>`;
  return html;
}

function warView(app, w) {
  if (!w) return lost();
  const st = app.sim.state;
  const years = Math.max(0, Math.round(((w.end ?? st.tick) - w.start) / TICKS_PER_YEAR));
  const cbText = { resources: 'War for resources', colonial: 'Colonial war', conquest: 'War of conquest', holy: 'Holy war', reconquest: 'War of reconquest', horde: 'Nomad invasion', independence: 'War of independence', revolt: 'Rebellion', civil: 'Civil war', succession: 'War of succession', vengeance: 'War of vengeance' }[w.cb] || 'War';
  let html = `<div class="ins-head"><div class="ins-kicker">${cbText} · ${w.active ? 'ongoing' : 'ended'}</div><h2>${esc(w.name)}</h2>
    <div class="ins-sub">Year ${yearOf(w.start)}${w.end ? ` – ${yearOf(w.end)}` : ' – today'} (${years} year${years === 1 ? '' : 's'})${w.oldName ? ` · first called ${esc(w.oldName)}` : ''}</div></div>`;
  const side = (ids, lead) => ids.map((id) => `<div>${nationLink(st, id)}${id === lead ? ' <span class="muted">(leader)</span>' : ''}</div>`).join('');
  if (w.active) html += `<p class="muted" style="font-size:12px;margin:4px 0">On the map: <span style="color:#be1e1e">■</span> attackers, <span style="color:#285abe">■</span> defenders.</p>`;
  html += `<div class="sides"><div class="side"><h4>Attackers</h4>${side(w.att, w.attLeader)}<div class="muted">${fmtInt(w.attLoss)} dead</div></div><div class="vs">vs</div><div class="side"><h4>Defenders</h4>${side(w.def, w.defLeader)}<div class="muted">${fmtInt(w.defLoss)} dead</div></div></div>`;
  if (w.active) {
    const sc = clamp(w.score, -100, 100);
    html += `<div class="score"><div class="score-bar"><span style="left:${50 + sc / 2}%"></span></div><div class="muted">War score ${sc > 0 ? '+' : ''}${Math.round(sc)} (${sc > 20 ? 'attackers winning' : sc < -20 ? 'defenders winning' : 'in the balance'})</div></div>`;
    const armies = Object.values(st.armies).filter((a) => a.war === w.id);
    if (armies.length) html += `<h3>Armies in the field</h3><ul class="list">${armies.map((a) => `<li>${nationLink(st, a.nation)} — ${fmtInt(a.soldiers)} soldiers under ${personLink(st, a.general)} at ${provLink(st, a.prov)}${a.state === 'retreat' ? ' <span class="muted">(retreating)</span>' : ''}</li>`).join('')}</ul>`;
  } else {
    const res = w.outcome === 'attacker' ? 'Victory for the attackers' : w.outcome === 'defender' ? 'Victory for the defenders' : 'Stalemate';
    html += row('Outcome', `<b>${res}</b>`);
    if (w.treaty) html += row('Peace', `${esc(w.treaty)}: ${markup(w.terms)}`);
  }
  if (w.goal >= 0) html += row('War goal', provLink(st, w.goal));
  if (w.battles.length) {
    html += `<div class="ins-actions">${campaignButton(w)}</div>`;
    html += `<h3>Battles</h3><p class="muted" style="font-size:12px;margin:-2px 0 4px">Click a battle to see its plan.</p><ul class="list battles">${w.battles.map((b, i) => [b, i]).reverse().map(([b, i]) => `<li><a class="lk" href="#" data-battle="${w.id}:${i}"><b>${esc(b.name)}</b></a> <span class="muted">Y${yearOf(b.t)}</span><br>${b.wNat != null ? nationLink(st, b.wNat, false) : '?'} won${b.wGen ? ` under ${personLink(st, b.wGen)}` : ''}; ${fmtInt(b.attLoss + b.defLoss)} of ${fmtInt(b.attN + b.defN)} soldiers fell</li>`).join('')}</ul>`;
  }
  return html;
}

function diseaseView(app, d) {
  if (!d) return lost();
  const st = app.sim.state;
  const years = Math.max(1, Math.round(((d.end ?? st.tick) - d.start) / TICKS_PER_YEAR));
  let sick = 0;
  if (d.I) for (let p = 0; p < d.I.length; p++) sick += d.I[p] * st.provinces[p].pop;
  let html = `<div class="ins-head"><div class="ins-kicker">${['Outbreak', 'Epidemic', 'Pandemic'][d.severity]} · ${d.active ? 'spreading' : 'over'}${d.divine ? ' · divine wrath' : ''}</div><h2>${esc(d.name)}</h2>
    <div class="ins-sub">First seen at ${provLink(st, d.origin)}, Year ${yearOf(d.start)}${d.end ? `; burned out Year ${yearOf(d.end)}` : ''} (${years} year${years === 1 ? '' : 's'})${d.oldName ? ` · first called ${esc(d.oldName)}` : ''}</div></div>`;
  html += `<div class="stats">${stat('Dead', fmtPop(d.deaths), 'hot')}${stat('Sick now', fmtPop(sick))}${stat('Provinces', d.provsHit)}${stat('Fatality', fmtPct(d.cfr))}</div>`;
  html += row('Type', esc({ plague: 'Plague (fleas and rats)', pox: 'Pox', fever: 'Fever (warm climates)', flux: 'Flux (foul water)', cough: 'Cough (airborne)' }[d.kind] || d.kind));
  html += row('Contagiousness', d.beta > 2.2 ? 'extreme' : d.beta > 1.7 ? 'high' : 'moderate');
  if (d.nationsHit.length) html += row('Realms struck', d.nationsHit.slice(0, 20).map((n) => nationLink(st, n)).join(', '));
  const spread = d.provsHit > 1 || (d.footprint && d.footprint.length > 1);
  html += `<div class="ins-actions"><button class="btn small" data-mapmode="plague">☣ Show on map</button>${spread ? `<button class="btn small" data-plaguemap="${d.id}">🗺 How it spread</button>` : ''}</div>`;
  return html;
}

function religionView(app, r) {
  if (!r) return lost();
  const st = app.sim.state;
  let followers = 0, provs = 0, total = 0;
  for (const p of st.provinces) { total += p.pop; if (p.religion === r.id) { followers += p.pop; provs++; } }
  const nats = app.sim.aliveNations().map((id) => st.nations[id]).filter((n) => n.religion === r.id);
  const typeName = { folk: 'Folk religion', polytheist: 'Polytheism', monotheist: 'Monotheism', dualist: 'Dualism', philosophy: 'Philosophy', mystic: 'Mysticism' }[r.type] || r.type;
  let html = `<div class="ins-head"><div class="ins-kicker">${swatch(r.color)}${typeName}${r.alive ? '' : ' · extinct'}</div><h2>${esc(r.name)}</h2>
    <div class="ins-sub">${r.founded ? `Founded Year ${yearOf(r.founded)}` : 'An ancient faith'}${r.founder ? ` by ${personLink(st, r.founder)}` : ''}</div></div>`;
  html += `<div class="stats">${stat('Followers', fmtPop(followers))}${stat('Share', fmtPct(followers / Math.max(1, total)))}${stat('Provinces', provs)}${stat('States', nats.length)}</div>`;
  if (r.deity) html += row('Worships', esc(r.type === 'philosophy' ? 'the Way' : r.deity));
  html += row('Teachings', r.tenets.map((t) => esc(TENET_TEXT[t] || t)).join('; '));
  { const hp = st.provinces[r.holy]; const h = hp && hp.owner >= 0 ? st.nations[hp.owner] : null;
    html += row('Holy city', `${provLink(st, r.holy)}${h ? ` <span class="muted">held by</span> ${nationLink(st, h.id)}${h.religion !== r.id ? ` <span class="hot">(unbelievers${r.holyLost ? ` since Year ${yearOf(r.holyLost)}` : ''})</span>` : ''}` : ''}`); }
  if (r.parent && st.religions[r.parent]) html += row('Branch of', link('r', r.parent, st.religions[r.parent].name));
  const branches = Object.values(st.religions).filter((x) => x.parent === r.id);
  if (branches.length) html += row('Branches', branches.map((b) => link('r', b.id, b.name)).join(', '));
  if (nats.length) html += row('State faith of', nats.slice(0, 15).map((n) => nationLink(st, n.id)).join(', '));
  try { html += faithLoreHTML(app, r); } catch (e) { console.error(e); }
  html += `<div class="ins-actions"><button class="btn small" data-mapmode="religion">☀ Show faiths on map</button></div>`;
  return html;
}

function cultureView(app, c) {
  if (!c) return lost();
  const st = app.sim.state;
  let people = 0, provs = 0;
  for (const p of st.provinces) if (p.culture === c.id) { people += p.pop; provs++; }
  const nats = app.sim.aliveNations().map((id) => st.nations[id]).filter((n) => n.culture === c.id);
  let html = `<div class="ins-head"><div class="ins-kicker">${swatch(c.color)}People${c.parent ? ' · descended from ' + esc(st.cultures[c.parent]?.name || '?') : ''}</div><h2>The ${esc(c.name)}</h2>
    <div class="ins-sub">${c.born ? `Emerged as a distinct people in Year ${yearOf(c.born)}` : 'One of the first peoples of the world'}</div></div>`;
  html += `<div class="stats">${stat('Population', fmtPop(people))}${stat('Provinces', provs)}${stat('States', nats.length)}</div>`;
  const traits = [];
  if (c.martial) traits.push('warlike');
  if (c.seafaring) traits.push('seafaring');
  html += row('Character', traits.length ? traits.join(', ') : 'settled farmers');
  html += row('Inheritance', { agnatic: 'only sons inherit', cognatic: 'sons first, then daughters', absolute: 'eldest child inherits' }[c.succLaw] || '—');
  html += row('Sample names', esc(sampleNames(c)));
  { const rng = new RNG('words:' + c.id + ':' + c.name); const names = []; for (let i = 0; i < 30; i++) names.push(placeName(c.lang, rng));
    const ws = wordList(c.lang, names, 12); if (ws.length) html += row('Some words', ws.map((w) => `<i>${esc(w.m)}</i> ‘${esc(w.gloss)}’`).join(', ')); }
  if (c.parent && st.cultures[c.parent]) html += row('Parent people', link('c', c.parent, st.cultures[c.parent].name));
  const kids = Object.values(st.cultures).filter((x) => x.parent === c.id);
  if (kids.length) html += row('Daughter peoples', kids.map((k) => link('c', k.id, k.name)).join(', '));
  if (nats.length) html += row('Their states', nats.map((n) => nationLink(st, n.id)).join(', '));
  html += `<div class="ins-actions"><button class="btn small" data-mappa="${c.id}">🗺 Their map of the world</button><button class="btn small" data-songs="${c.id}">🎵 Their songs</button><button class="btn small" data-roll="${c.id}">🛡 Roll of arms</button></div>`;
  try { html += `<h3>Their writing</h3>${scriptHTML(st, c)}`; } catch (e) { console.error(e); }
  try { html += `<h3>Legends</h3>${legendsHTML(app, c)}`; } catch (e) { console.error(e); }
  try { const sky = skyHTML(app, c); if (sky) html += `<h3>Their sky</h3>${sky}`; } catch (e) { console.error(e); }
  try { html += `<h3>Their reckoning</h3>${reckoningHTML(app, c)}`; } catch (e) { console.error(e); }
  try { const say = sayingsHTML(app, c); if (say) html += `<h3>Sayings</h3>${say}`; } catch (e) { console.error(e); }
  { const lin = lineage(st, c);
    const cols = lin.length > 1 ? (lin.length > 4 ? [lin[0], ...lin.slice(-3)] : lin) : kids.length ? [c, ...kids.slice(0, 4)] : null;
    if (cols) {
      html += `<h3>${lin.length > 1 ? 'Words through time' : 'Its daughter tongues'}</h3>` + wordTable(st, cols.map((x) => ({ c: x, label: sinceLabel(x) })));
      const ch = soundChanges(st, c);
      if (ch.length) html += `<p class="muted tt-note">Since they parted from the ${esc(st.cultures[c.parent].name)}: ${ch.join('; ')}.</p>`;
    } }
  html += `<div class="ins-actions"><button class="btn small" data-mapmode="culture">☺ Show peoples on map</button><button class="btn small" data-tongues="${c.id}">🌳 Tree of peoples</button></div>`;
  return html;
}

function sampleNames(c) {
  const rng = new RNG('names:' + c.id + ':' + c.name);
  const m = [0, 1, 2].map(() => personName(c.lang, rng, 'm'));
  const f = [0, 1].map(() => personName(c.lang, rng, 'f'));
  const pl = [0, 1].map(() => placeName(c.lang, rng));
  return `${m.join(', ')}, ${f.join(', ')} · places like ${pl.join(', ')}`;
}

function dynastyView(app, d) {
  if (!d) return lost();
  const st = app.sim.state;
  const rulers = d.rulers.map((id) => st.people[id]).filter(Boolean);
  let html = `<div class="ins-head"><div class="ins-kicker">Dynasty${d.extinct ? ` · extinct Year ${yearOf(d.extinct)}` : ''}</div><h2>House ${esc(d.name)}</h2>
    <div class="ins-sub">Founded Year ${yearOf(d.founded)}${d.founder ? ` by ${personLink(st, d.founder)}` : ''}</div></div>`;
  try { html += houseArmsHTML(app, d); } catch (e) { console.error(e); }
  if (d.nations.length) html += row('Ruled', d.nations.map((n) => nationLink(st, n)).join(', '));
  html += row('Rulers', String(d.rulers.length));
  if (rulers.length) html += `<h3>Rulers of the house</h3><ol class="list">${rulers.map((p) => `<li>${personLink(st, p.id, true)} <span class="muted">${p.titles.length ? yspan(p.titles[0].from, p.titles[p.titles.length - 1].to) : ''}</span></li>`).join('')}</ol>`;
  html += `<h3>Family tree</h3>${dynastyTreeHTML(app, d)}`;
  return html;
}

function techView(app, i) {
  const t = TECHS[i];
  if (!t) return lost();
  const st = app.sim.state;
  const first = st.firstTech[i];
  const knowers = app.sim.aliveNations().map((id) => st.nations[id]).filter((n) => n.techs[i]);
  let html = `<div class="ins-head"><div class="ins-kicker">Technology · ${ERAS[t.era].name}</div><h2>${esc(t.name)}</h2><div class="ins-sub">${esc(t.desc)}</div></div>`;
  html += row('First mastered', first ? `${nationLink(st, first.nation)} in Year ${yearOf(first.tick)}` : '<span class="muted">not yet discovered</span>');
  html += row('Requires', t.req.length ? t.req.map((k) => { const j = TECHS.findIndex((x) => x.key === k); return link('t', j, TECHS[j].name); }).join(', ') : 'nothing');
  const leads = TECHS.map((x, j) => (x.req.includes(t.key) ? j : -1)).filter((j) => j >= 0);
  if (leads.length) html += row('Leads to', leads.map((j) => link('t', j, TECHS[j].name)).join(', '));
  html += row('Known by', `${knowers.length} of ${app.sim.aliveNations().length} nations`);
  return html;
}

function lost() {
  return '<p class="muted">This has been lost to history: the chronicles only remember so much.</p>';
}

// ---------------------------------------------------------------------------------------------
export function chroniclePanel(app, f) {
  const st = app.sim.state;
  const q = (f.q || '').toLowerCase();
  const out = [];
  for (let i = st.events.length - 1; i >= 0 && out.length < f.limit; i--) {
    const e = st.events[i];
    if (e.imp < f.minImp) continue;
    if (f.cats && !f.cats.has(e.cat)) continue;
    if (f.nation != null && !e.n.includes(f.nation)) continue;
    if (q && !e.text.toLowerCase().includes(q)) continue;
    out.push(e);
  }
  let lastYear = null;
  const items = out.map((e) => {
    const y = yearOf(e.t);
    let head = '';
    if (y !== lastYear) { head = `<li class="yr" data-year="${y}" title="Show the map in Year ${y}">Year ${y}</li>`; lastYear = y; }
    return head + eventHTML(st, e, { noYear: true });
  }).join('');
  return `<ul class="chron">${items || '<li class="muted">No events match.</li>'}</ul>${out.length >= f.limit ? '<button class="btn small more" data-more>Show older events</button>' : ''}`;
}

export function monthName(m) { return MONTHS[m]; }
