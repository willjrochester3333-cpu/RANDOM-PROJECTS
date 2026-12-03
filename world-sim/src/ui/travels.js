// A traveller's account: a realm as a foreign visitor from a neighbouring people describes it —
// the road there, the size of its capital beside the traveller's own, its ruler, its gods, its
// writing and tongue (and whether it is kin to the traveller's), its houses and food, its wealth
// and arms, the wars, plagues, wonders and pirates of the moment — coloured by how the two realms
// get on. Everything in it comes from the world's record; only the opinions are the traveller's.
import { RNG } from '../core/rng.js';
import { yearOf, needsArticle, faithArticle, personTitleName } from '../sim/core.js';
import { cityPop } from '../sim/demography.js';
import { fmtPop, fmtInt } from '../core/util.js';
import { personName } from '../lang/language.js';
import { esc, link } from './dom.js';
import { cropsFor } from './lives.js';
import { scriptOf } from './scripts.js';
import { wordsOf, lineage } from './tongues.js';

const theN = (n) => `${needsArticle(n.name) ? 'the ' : ''}${link('n', n.id, n.name)}`;
const plainN = (n) => `${needsArticle(n.name) ? 'the ' : ''}${esc(n.name)}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const HOUSES = { dry: 'flat-roofed houses of whitewashed mud brick, cool inside even at noon', temperate: 'houses of timber and plaster under tiled or thatched roofs', cold: 'low timber houses with steep roofs, half buried against the snow', tropic: 'houses raised on stilts under great roofs of thatch' };
const GOV = {
  tribe: 'The tribes meet in council and choose a chief among them.', chiefdom: 'A high chief rules them, and the office passes from father to son.',
  kingdom: 'Their king\'s word is law.', empire: 'Their emperor rules many peoples, and expects every one of them to kneel.',
  citystate: 'Their archons are chosen by the citizens and rule for a term of years.', republic: 'They have no king; consuls chosen by the great families rule for a term.',
  merchant: 'The merchants rule here: the doge is elected from among the richest houses.', theocracy: 'The priests rule, and the high priest speaks for the gods.',
  horde: 'They follow their khan wherever the grass is greenest.', constitutional: 'Their king reigns, but a parliament makes the laws.',
  democracy: 'Every citizen has a vote, and the president must answer to them.', dictatorship: 'One leader rules, and it is unwise to speak against the leader in the street.',
  socialist: 'The state owns the fields and the factories, and the party rules the state.', junta: 'The generals rule, and soldiers stand at every corner.',
};
const TRAIT_WORDS = {
  pious: 'more often with the priests than with the generals', cynical: 'said to laugh at the priests behind their backs', cruel: 'feared for cruelty; heads hang over the gate',
  kind: 'loved by the common people for kindness', wise: 'praised for wisdom even by enemies', foolish: 'mocked in the taverns for foolishness',
  brave: 'known for courage in battle', craven: 'said to have fled a battlefield once', ambitious: 'hungry for more land', just: 'known for fair judgements',
  arbitrary: 'known for judgements no one can predict', diligent: 'up before dawn over the accounts', lazy: 'seldom seen before noon', greedy: 'said to tax even the beggars',
};

function travellerOrigin(st, n, rng, world) {
  // a neighbour of another people, else any realm of another people
  const near = new Map();
  for (const p of n.provs) for (const q of world.provinces[p].nbrs || []) {
    const o = st.provinces[q] && st.provinces[q].owner;
    if (o >= 0 && o !== n.id && st.nations[o] && st.nations[o].alive) near.set(o, (near.get(o) || 0) + 1);
  }
  const cands = [...near.keys()].map((id) => st.nations[id]);
  const foreign = cands.filter((x) => x.culture !== n.culture);
  const pool = foreign.length ? foreign : cands.length ? cands : Object.values(st.nations).filter((x) => x.alive && x.id !== n.id);
  return pool.length ? rng.pick(pool) : null;
}

export function travellersAccount(app, n) {
  const st = app.sim.state, world = app.world;
  const rng = new RNG(`travel:${n.id}:${Math.floor(yearOf(st.tick) / 25)}`);
  const home = travellerOrigin(st, n, rng, world);
  if (!home || !st.provinces[n.capital]) return null;
  const hc = st.cultures[home.culture], tc = st.cultures[n.culture];
  const gender = rng.chance(0.5) ? 'm' : 'f';
  let name = 'a traveller';
  try { name = personName(hc.lang, rng, gender); } catch (e) { /* fall back */ }
  name = cap(name);
  const homeCap = st.provinces[home.capital];
  const cap0 = st.provinces[n.capital], wpc = world.provinces[n.capital];
  const rel = (n.rel && n.rel[home.id]) || 0;
  const war = n.wars.map((w) => st.wars[w]).find((w) => w && w.active && ((w.att.includes(n.id) && w.def.includes(home.id)) || (w.def.includes(n.id) && w.att.includes(home.id))));
  const allied = (n.allies || []).includes(home.id);
  const mood = war ? 'hostile' : allied || rel >= 15 ? 'warm' : rel <= -15 ? 'cold' : 'fair';
  const P = [];
  // arrival
  const seaRoute = wpc.coastal && world.provinces[home.capital] && world.provinces[home.capital].coastal && rng.chance(0.6);
  const days = Math.max(3, Math.round(Math.hypot(wpc.cx - world.provinces[home.capital].cx, wpc.cy - world.provinces[home.capital].cy) / (seaRoute ? 60 : 30)));
  const a = cityPop(cap0), b = homeCap ? cityPop(homeCap) : 0;
  const cmp = !b ? '' : a > b * 1.8 ? `, more than twice the size of our own ${esc(homeCap.name)}` : a > b * 1.1 ? `, larger than our ${esc(homeCap.name)}` : a < b * 0.5 ? `; a village beside our ${esc(homeCap.name)}` : `, about the size of our ${esc(homeCap.name)}`;
  P.push(`I came to ${theN(n)} in the ${rng.pick(SEASONS)} of Year ${fmtInt(yearOf(st.tick))}, ${seaRoute ? 'by sea' : 'by road'}, ${days} days from ${homeCap ? esc(homeCap.name) : 'home'}. Their capital, ${link('v', cap0.id, cap0.name)}, is a city of perhaps ${fmtPop(a)} souls${wpc.coastal ? ' on the shore' : wpc.river ? ' on a river' : ''}${cmp}.`);
  // ruler and government
  const r = st.people[n.ruler];
  if (r) {
    const age = Math.max(16, Math.floor((st.tick - r.born) / 12));
    const t = (r.traits || []).find((k) => TRAIT_WORDS[k]);
    P.push(`They are ruled by ${link('p', r.id, personTitleName(r))}, ${age} years old${t ? `, ${TRAIT_WORDS[t]}` : ''}. ${GOV[n.gov] || ''}`);
  } else P.push(GOV[n.gov] || '');
  // faith
  const nr = st.religions[n.religion], hr = st.religions[home.religion];
  if (nr) {
    const gods = { folk: `the spirits of every hill and spring`, polytheist: `${esc(nr.deity)} and a crowd of lesser gods`, monotheist: `${esc(nr.deity)} alone`, dualist: `${esc(nr.deity)}, lord of light, against the darkness`, philosophy: `no god at all, but follow the teaching of their sages`, mystic: `the hidden light that they say is in all things` }[nr.type] || esc(nr.deity);
    const same = hr && hr.id === nr.id;
    const kin = hr && !same && (nr.parent === hr.id || hr.parent === nr.id || (nr.parent != null && nr.parent === hr.parent));
    P.push(`They worship ${gods} — ${faithArticle(nr.name) ? 'the ' : ''}${link('r', nr.id, nr.name)}. ${same ? 'It is our own faith, though they keep it in their own way.' : kin ? 'Their faith is a cousin of ours, which makes them argue with us all the more.' : mood === 'hostile' || mood === 'cold' ? 'A dark superstition; I kept my distance from their temples.' : 'I could not share their faith, but their temples are beautiful.'}`);
  }
  // writing and tongue
  if (tc) {
    let s = '';
    try {
      const sc = scriptOf(st, tc);
      const kind = { alphabet: 'an alphabet', abjad: 'only the consonants, with dots for the vowels', syllabary: 'one sign for every syllable' }[sc.style.kind] || 'a script of their own';
      s = `They write ${kind}${sc.style.rtl ? ', from right to left' : ''}. `;
    } catch (e) { s = ''; }
    try {
      if (hc && hc.id !== tc.id) {
        const kinT = lineage(st, tc)[0] && lineage(st, hc)[0] && lineage(st, tc)[0].id === lineage(st, hc)[0].id;
        const m = rng.pick(['dog', 'fish', 'tree', 'woman', 'man', 'name', 'eye']);
        const w1 = wordsOf(st, tc)[m], w2 = wordsOf(st, hc)[m];
        if (w1 && w2) s += kinT ? `Their tongue is kin to ours: for “${m}” they say <i>${esc(w1)}</i>, where we say <i>${esc(w2)}</i>.` : `Their tongue is nothing like ours: for “${m}” they say <i>${esc(w1)}</i>, where we say <i>${esc(w2)}</i>.`;
      } else if (hc) s += 'They speak our own tongue, with an accent that makes our children laugh.';
    } catch (e) { /* no words */ }
    if (s) P.push(s);
  }
  // land, houses and food
  const clim = wpc.avgTemp < 3 ? 'cold' : wpc.avgTemp > 20 && (wpc.forestFrac || 0) > 0.4 ? 'tropic' : wpc.avgTemp > 16 ? 'dry' : 'temperate';
  const houses = n.era >= 8 ? 'towers of glass and concrete, and ride to work under the ground' : n.era >= 6 ? 'crowded brick terraces under the smoke of the factories' : HOUSES[clim];
  P.push(`They live in ${houses}, and their land gives them ${cropsFor(wpc)}${n.era >= 6 ? ', with whatever else the railways bring' : ''}.`);
  // wealth and arms
  const doubt = mood === 'hostile' || mood === 'cold' ? ', though I think they lie' : '';
  P.push(`Their treasury is said to hold ${fmtInt(Math.round(n.treasury))} talents, and they boast that they can put ${fmtPop(Math.max(1000, n.pop * (n.era >= 6 ? 0.03 : 0.015)))} soldiers in the field${doubt}.`);
  // the news of the moment
  const news = [];
  const wars = n.wars.map((w) => st.wars[w]).filter((w) => w && w.active);
  if (war) news.push(`Our two realms were at war (${link('w', war.id, war.name)}), and I was watched day and night.`);
  else if (wars.length) news.push(`They were at war with ${wars.map((w) => { const foe = w.att.includes(n.id) ? st.nations[w.defLeader] : st.nations[w.attLeader]; return foe ? theN(foe) : 'their enemies'; }).slice(0, 2).join(' and ')}, and the streets were full of soldiers.`);
  for (const did of app.sim.activeDiseases || []) { const d = st.diseases[did]; if (d && d.I && n.provs.some((p) => d.I[p] > 0.002)) { news.push(`A sickness, ${link('d', d.id, d.name)}, was in the land, and I did not linger.`); break; } }
  const won = Object.values(st.wonders).filter((w) => w.nation === n.id && !w.destroyed);
  if (won.length) news.push(`I saw the ${esc(rng.pick(won).name)}, and it is all they say.`);
  const band = st.pirates && Object.values(st.pirates).find((x) => x.active && n.provs.includes(x.haven));
  if (band) news.push(`Their coasts are haunted by ${esc(band.name)}, and no ship sails alone.`);
  const g = st.games;
  if (g && g.totals[n.id] >= 5) news.push(`They talk of nothing but their champions at the ${esc(g.name)}.`);
  if (news.length) P.push(news.join(' '));
  // farewell
  P.push({ hostile: `They are a proud and treacherous people, and I thanked our gods when I saw our own border again.`, cold: `I found them proud and suspicious of strangers, and I was glad to go home.`, warm: `I found them generous hosts, and I left with gifts and a heavy heart.`, fair: `I found them much like us: kind at home and hard in the market.` }[mood]);
  const author = `${esc(name)} of ${homeCap ? esc(homeCap.name) : esc(home.name)}`;
  return { author, home, mood, paras: P.filter(Boolean) };
}

export function openTravels(app, nid) {
  const st = app.sim.state, n = st.nations[nid];
  if (!n) return;
  const t = travellersAccount(app, n);
  if (!t) return;
  app.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">A journey to ${plainN(n)}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 8px">From the travels of <b>${t.author}</b>, a subject of ${theN(t.home)}. The facts are the world's; the opinions are the traveller's own.</p>
    <div class="travel">${t.paras.map((p) => `<p>${p}</p>`).join('')}</div>`);
  const card = document.getElementById('overlay-card');
  card.style.width = 'min(680px, 100%)';
  card.onclick = (e) => {
    if (e.target.closest('[data-close-overlay]')) { app.hideOverlay(); return; }
    const l = e.target.closest('[data-k][data-id]');
    if (l) { e.preventDefault(); app.hideOverlay(); app.navigate(l.dataset.k, +l.dataset.id); }
  };
}
