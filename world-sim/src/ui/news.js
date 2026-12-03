// The news sheet: a front page for any year of the world, written from the chronicle and styled
// for its age — a scribe's chronicle in antiquity and the Middle Ages, a printed gazette from the
// Renaissance, a daily paper in the machine age and a news feed in the information age.
// Headlines, sections, obituaries, the state of the world and period advertisements.
import { esc, markup, link } from './dom.js';
import { yearOf, TICKS_PER_YEAR, needsArticle } from '../sim/core.js';
import { ERAS, TECHS } from '../sim/data.js';
import { RNG } from '../core/rng.js';
import { personName, familyName, makeWord } from '../lang/language.js';
import { fmtPop, fmtInt } from '../core/util.js';

const styleOf = (era) => (era <= 3 ? 'scroll' : era <= 6 ? 'gazette' : era <= 8 ? 'daily' : 'feed');
const PRICE = ['one copper bit', 'two obols', 'a copper penny', 'a silver penny', 'two pence', 'one penny', 'one penny', 'five cents', 'ten cents', 'free with adverts', '0.2 credits'];

const SECTIONS = {
  scroll: { war: 'Of Wars and Battles', politics: 'Of Kings and Courts', disaster: 'Of Calamities', plague: 'Of Calamities', religion: 'Of Gods and Temples', science: 'Of Learning and Works', culture: 'Of Learning and Works', other: 'Other Tidings' },
  gazette: { war: 'From the Wars', politics: 'Affairs of State', disaster: 'Calamities', plague: 'Calamities', religion: 'Church and Faith', science: 'Arts and Sciences', culture: 'Arts and Sciences', other: 'Foreign Intelligence' },
  daily: { war: 'War News', politics: 'Politics', disaster: 'Disasters', plague: 'Health', religion: 'Religion', science: 'Science', culture: 'Culture', other: 'World News' },
  feed: { war: 'Conflict', politics: 'Politics', disaster: 'Disasters', plague: 'Health', religion: 'Faith', science: 'Tech', culture: 'Culture', other: 'World' },
};

const HEAD_K = {
  war_start: 'War!', war_end: 'Peace at last', battle: 'A great battle', plague_start: 'Pestilence!', nation_fall: 'A realm falls',
  nation_new: 'A new realm is born', revolution: 'Revolution!', ruler_death: 'A ruler is dead', succession: 'A new reign begins',
  famine: 'Famine!', fall: 'The Fall', contact: 'New lands discovered', space: 'Into the heavens', orbit: 'Into the heavens',
  stars: 'Towards the stars', nukes: 'The atomic fire', union: 'Two crowns united', migration: 'A great migration',
  omen: 'Portents in the sky', industry: 'The age of machines', ideology: 'A new creed of state', green: 'A greener world', games: 'The great games',
};
const HEAD_CAT = { disaster: 'Catastrophe', science: 'A great discovery', culture: 'A wonder of the age', religion: 'Matters of faith', politics: 'Affairs of state', divine: 'Portents and signs', war: 'News from the front', plague: 'Pestilence!', world: 'News of the world', trade: 'Trade and treasure', people: 'Tidings' };

// adverts, by the technology that makes them possible: [tech, headline, by-line]
const ADS = [
  ['iron', 'Iron ploughshares, sickles and fine blades', 'at the forge of {name} the smith, by the gate of {place}'],
  ['husbandry', 'Strong oxen and sound mules for sale', 'ask for {name} at the cattle fair of {place}'],
  ['writing', 'Letters written and read for a fair price', 'the scribe {name} sits daily at the well of {place}'],
  ['currency', 'Money changed at honest rates', '{fam} & Sons, by the temple steps in {place}'],
  ['herbalism', 'Remedies for fevers, coughs and the flux', 'the herb-wife {fname}, market of {place}'],
  ['astronomy', 'Your fate read in the stars', 'consult {name} the star-reader, {place}'],
  ['watermill', 'Corn ground fine at the new water mill', 'the mill of {fam}, on the {place} stream'],
  ['paper', 'Paper and ink of the finest quality', '{name} the stationer, {place}'],
  ['banking', 'Loans to princes and merchants alike', 'the Bank of {fam}, {place}'],
  ['compass', 'Passage to distant shores: sound ships, skilled pilots', 'enquire at the harbour of {place}'],
  ['printing', 'Printed books! Prayers, almanacs and tales of chivalry', 'at the press of {fam}, {place}'],
  ['firearms', 'Arquebuses and powder for the defence of your house', '{fam}, gunsmiths, {place}'],
  ['cartography', 'New maps of the known world, engraved and coloured', '{fam} & Co., {place}'],
  ['inoculation', 'Inoculation against the pox: safe and certain', 'Dr {fam}, {place}'],
  ['jointstock', 'Shares in the {place} Trading Company', 'apply at the counting-house of {fam}'],
  ['steam', 'Steam engines for mines and mills', '{fam} Engine Works, {place}'],
  ['railways', 'Daily trains to {place2}: first, second and third class', 'the {place} Railway Company'],
  ['telegraph', 'Telegrams sent to any city in the realm', 'the {place} Telegraph Office'],
  ['steamships', 'Steam passage to the colonies, weekly sailings', '{fam} Line, {place} docks'],
  ['electricity', 'Electric light in every home!', '{fam} Electric Co., {place}'],
  ['combustion', 'The new motor-car: reliable, swift, modern', '{fam} Motors, {place}'],
  ['radio', 'Wireless sets: hear the world from your parlour', '{fam} Radio Company'],
  ['flight', 'Fly to {place2} in a single day', '{fam} Air Lines'],
  ['antibiotics', 'Doctors recommend {word}cillin', 'sold at every chemist'],
  ['television', 'Television: the theatre in your living room', '{fam} Electronics'],
  ['computers', 'Electronic computing machines for business', '{fam} Business Machines, {place}'],
  ['jets', 'Jet travel to {place2}, twice daily', '{fam} Airways'],
  ['internet', 'Faster connections, lower prices', '{fam}Net'],
  ['genetics', 'Know your ancestry: one test, a thousand years of family', '{fam} Genomics'],
  ['renewables', 'Clean power from sun and wind', '{fam} Energy'],
  ['satellites', 'Call anyone, anywhere on {world}', '{fam} Orbital'],
  ['ai', 'A tireless assistant for every home', '{fam} Minds'],
  ['spacecolonies', 'New homes on the colony worlds: apply now', 'the {fam} Colonial Office'],
  ['longevity', 'Live to 150. Ask about our treatments', '{fam} Life Sciences'],
  ['starships', 'Book your berth on the next ark', '{fam} Interstellar'],
];

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** the nation whose paper this is: the one followed, else the greatest of that year */
function homeNation(app, year) {
  const st = app.sim.state;
  const f = app.meta && app.meta.follow && app.meta.follow.find((id) => st.nations[id] && st.nations[id].founded <= year * TICKS_PER_YEAR && (st.nations[id].alive || yearOf(st.nations[id].fell) >= year));
  if (f != null) return st.nations[f];
  const s = st.history.stats.find((x) => x.y === year) || st.history.stats[st.history.stats.length - 1];
  const id = s && s.top && s.top[0] ? s.top[0][0] : -1;
  return st.nations[id] || st.nations[app.sim.aliveNations()[0]];
}

function paperName(rng, style, n, capital, worldName) {
  const adj = n ? n.adj || n.name : worldName;
  const root = n && n.root ? n.root : adj;
  const opts = {
    scroll: [`The ${adj} Chronicle`, `The Annals of ${capital}`, `The Tablets of ${capital}`, `The Book of Days of ${root}`],
    gazette: [`The ${capital} Gazette`, `The ${adj} Intelligencer`, `The ${capital} Courant`, `The ${adj} Mercury`],
    daily: [`The ${capital} Times`, `The Daily ${root}`, `The ${adj} Herald`, `The Evening ${capital}`],
    feed: [`${root} News Network`, `The ${adj} Wire`, `${capital} Now`, `${root}Feed`],
  }[style];
  return rng.pick(opts);
}

function headline(st, e) {
  let h = HEAD_K[e.k] || HEAD_CAT[e.cat] || 'News of the world';
  if (e.k === 'battle' && e.loc >= 0 && st.provinces[e.loc]) h = `Battle at ${st.provinces[e.loc].name}`;
  return h;
}

/** tech index → known in that year (by the home nation now, or by the world's first discovery) */
function knownTechs(st, n, year) {
  const t = year * TICKS_PER_YEAR;
  const known = [];
  for (let i = 0; i < TECHS.length; i++) {
    const f = st.firstTech[i];
    if (f ? f.tick <= t : (n && n.techs[i] && yearOf(st.tick) <= year)) known.push(TECHS[i].key);
  }
  return new Set(known);
}

export function newsSheetHTML(app, year) {
  const sim = app.sim, st = sim.state;
  const s = st.history.stats.find((x) => x.y === year) || null;
  const era = s ? s.era || 0 : sim.worldEra;
  const style = styleOf(era);
  const rng = new RNG(`news:${st.worldName}:${year}`);
  const n = homeNation(app, year);
  const cul = n ? st.cultures[n.culture] : Object.values(st.cultures)[0];
  const capProv = n && st.provinces[n.capital];
  const capital = capProv ? capProv.name : st.worldName;
  const name = paperName(rng, style, n, capital, st.worldName);
  // the year's events
  const evs = st.events.filter((e) => yearOf(e.t) === year && (e.cat !== 'divine' || e.imp >= 3));
  evs.sort((a, b) => b.imp - a.imp || a.t - b.t);
  const lead = evs[0];
  const rest = evs.slice(1, 16);
  const sec = SECTIONS[style];
  const groups = new Map();
  for (const e of rest) {
    const key = sec[e.cat] ? e.cat : 'other';
    const title = sec[key];
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(e);
  }
  // obituaries
  const obits = Object.values(st.people).filter((p) => p.died != null && yearOf(p.died) === year && (p.role === 'ruler' || p.role === 'deposed' || p.great || (p.fame || 0) >= 6))
    .sort((a, b) => (b.fame || 0) - (a.fame || 0)).slice(0, 5);
  const causes = { old_age: 'in old age', illness: 'after an illness', plague: 'of the plague', battle: 'in battle', assassinated: 'by an assassin\'s hand', executed: 'by execution', accident: 'in an accident', childbirth: 'in childbirth', disaster: 'in a disaster', deposed: 'in exile' };
  // adverts
  const known = knownTechs(st, n, year);
  const avail = ADS.filter((a) => known.has(a[0]));
  const ads = [];
  const lang = cul ? cul.lang : null;
  const others = n ? n.provs.filter((id) => id !== n.capital) : [];
  for (let k = 0; k < 3 && avail.length; k++) {
    // lean towards the newest inventions of the day
    const i = Math.max(0, avail.length - 1 - Math.floor(Math.pow(rng.next(), 2.2) * avail.length));
    const a = avail.splice(i, 1)[0];
    const fill = (t) => t.replace(/\{name\}/g, lang ? personName(lang, rng, 'm') : 'Arno').replace(/\{fname\}/g, lang ? personName(lang, rng, 'f') : 'Ama')
      .replace(/\{fam\}/g, lang ? familyName(lang, rng) : 'Orlo').replace(/\{place2\}/g, others.length ? st.provinces[rng.pick(others)].name : capital)
      .replace(/\{place\}/g, capital).replace(/\{word\}/g, lang ? makeWord(lang, rng, 1, 2) : 'Peni').replace(/\{world\}/g, st.worldName);
    ads.push({ h: fill(a[1]), by: fill(a[2]) });
  }
  // the page
  const ears = style === 'feed' ? ['LIVE', `${fmtPop(s ? s.pop : sim.worldPop)} readers worldwide`] : [style === 'scroll' ? 'Set down by the scribes' : 'Established in the reign of good sense', `No. ${fmtInt(year * 7 + 113)}`];
  let html = `<article class="news news-${style}">
    <header class="news-mast"><div class="news-ears"><span>${esc(ears[0])}</span><span>${esc(ears[1])}</span></div>
      <h1>${esc(name)}</h1>
      <div class="news-dateline"><span>${esc(capital)}</span><span>Year ${fmtInt(year)} · ${esc((ERAS[era] || ERAS[0]).name)}</span><span>Price: ${esc(PRICE[era] || PRICE[0])}</span></div></header>`;
  if (lead) {
    html += `<section class="news-lead"><h2>${esc(headline(st, lead))}</h2><p class="news-deck">${markup(lead.text)}</p></section>`;
  } else {
    html += `<section class="news-lead"><h2>A quiet year</h2><p class="news-deck">No great news reached ${esc(capital)} this year. The harvest was brought in, and the world went about its business.</p></section>`;
  }
  html += '<div class="news-cols">';
  for (const [title, list] of groups) {
    const more = list.length - 5;
    html += `<section class="news-sec"><h3>${esc(title)}</h3>${list.slice(0, 5).map((e) => `<p>${markup(e.text)}</p>`).join('')}${more > 0 ? `<p class="news-more">…and ${more} more report${more > 1 ? 's' : ''}.</p>` : ''}</section>`;
  }
  if (s) {
    const anom = s.anomaly || 0;
    const weather = anom < -0.45 ? 'A cold year: late frosts and poor harvests in the north.' : anom > 0.6 ? 'A hot year: dry fields and low rivers.' : anom > 0.25 ? 'A mild year, kind to the fields.' : 'Seasonable weather across the world.';
    html += `<section class="news-sec news-box"><h3>${style === 'scroll' ? 'The State of the World' : 'The World in Figures'}</h3>
      <p>${fmtPop(s.pop)} souls · ${fmtInt(s.nations)} realms · ${s.wars ? `${s.wars} war${s.wars > 1 ? 's' : ''} raging` : 'no wars'}${s.plague ? ` · ${fmtPop(s.plague)} dead of sickness` : ''}.</p><p><i>Weather.</i> ${esc(weather)}</p></section>`;
  }
  if (obits.length) {
    html += `<section class="news-sec news-obits"><h3>${style === 'scroll' ? 'Those Who Passed' : 'Obituaries'}</h3>${obits.map((p) => {
      const role = (p.role === 'ruler' || p.role === 'deposed' ? (p.titles && p.titles.length ? p.titles[p.titles.length - 1].t : 'Ruler') : p.great ? cap(p.great) : 'Notable')
        .replace(/ of (.+)$/, (m, nm) => ` of ${needsArticle(nm) ? 'the ' : ''}${nm}`);
      const nn = p.nation >= 0 && st.nations[p.nation] ? st.nations[p.nation].name : '';
      const nat = nn && !/ of /.test(role) ? ` of ${needsArticle(nn) ? 'the ' : ''}${nn}` : '';
      return `<p>${link('p', p.id, `${p.name}${p.sur ? ' ' + p.sur : ''}`)}, ${esc(role)}${esc(nat)}, died ${esc(causes[p.cause] || '')}, aged ${Math.floor((p.died - p.born) / TICKS_PER_YEAR)}.</p>`;
    }).join('')}</section>`;
  }
  if (ads.length) html += `<section class="news-sec news-ads">${ads.map((a) => `<div class="news-ad"><b>${esc(a.h)}</b><span>${esc(a.by)}</span></div>`).join('')}</section>`;
  html += `</div><footer class="news-foot">${style === 'scroll' ? `Copied by hand in ${esc(capital)}` : style === 'feed' ? 'Updated continuously' : `Printed and published in ${esc(capital)}`} · ${evs.length} report${evs.length === 1 ? '' : 's'} this year</footer></article>`;
  return html;
}

/** open the news sheet for a year in a modal, with ◀ ▶ to leaf through the years */
export function openNewsSheet(app, year) {
  const st = app.sim.state;
  const lastY = yearOf(st.tick);
  let y = Math.max(1, Math.min(lastY, year));
  const el = document.createElement('div');
  el.className = 'news-modal';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'News sheet');
  el.innerHTML = `<div class="news-wrap"><div class="news-nav"><button data-ny="-1" aria-label="Previous year">◀ Year before</button><button data-ny="close" aria-label="Close">✕ Close</button><button data-ny="1" aria-label="Next year">Year after ▶</button></div><div class="news-page"></div></div>`;
  document.body.appendChild(el);
  const page = el.querySelector('.news-page');
  const render = () => {
    page.innerHTML = newsSheetHTML(app, y);
    el.querySelector('[data-ny="-1"]').disabled = y <= 1;
    el.querySelector('[data-ny="1"]').disabled = y >= lastY;
    page.scrollTop = 0;
  };
  const close = () => { el.remove(); window.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'ArrowLeft' && y > 1) { y--; render(); }
    if (e.key === 'ArrowRight' && y < lastY) { y++; render(); }
  };
  window.addEventListener('keydown', onKey, true);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ny]');
    if (b) { if (b.dataset.ny === 'close') close(); else { y = Math.max(1, Math.min(lastY, y + +b.dataset.ny)); render(); } return; }
    const a = e.target.closest('a.lk');
    if (a) { e.preventDefault(); close(); app.navigate(a.dataset.k, +a.dataset.id); return; }
    if (e.target === el) close();
  });
  render();
}
