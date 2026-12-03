// The Games: once the Classical age has come, a great realm at peace may found games at its capital,
// held every four years. Each time a host is chosen among the realms at peace; the realms it is not
// at war with send their best, those at war with it stay away, and a world war cancels the Games
// altogether. The contests change with the age — footraces, wrestling and chariots, then jousts
// and archery, then rowing and fencing, then marathons and football — and each Games leaves a
// medal table and a star champion who joins the world's record of people.
import { L, logEvent, TICKS_PER_YEAR, yearOf } from './core.js';
import { createPerson, addDeed } from './people.js';
import { clamp, ordinal } from '../core/util.js';
import { cityPop } from './demography.js';

const EVENTS = [
  ['footrace', 'wrestling', 'stone throw'],
  ['footrace', 'wrestling', 'chariot race', 'javelin', 'boxing', 'pentathlon'],
  ['footrace', 'wrestling', 'horse race', 'archery', 'boxing'],
  ['joust', 'archery', 'horse race', 'wrestling', 'swordplay'],
  ['fencing', 'archery', 'horse race', 'footrace', 'rowing'],
  ['fencing', 'footrace', 'rowing', 'shooting', 'swimming'],
  ['marathon', 'cycling', 'rowing', 'boxing', 'football', 'swimming'],
  ['marathon', 'sprint', 'football', 'cycling', 'swimming', 'gymnastics'],
  ['marathon', 'sprint', 'football', 'swimming', 'gymnastics', 'high jump'],
  ['marathon', 'sprint', 'football', 'swimming', 'gymnastics', 'cycling'],
  ['marathon', 'sprint', 'football', 'swimming', 'gymnastics', 'zero-gravity relay'],
];
const TEAM = new Set(['football', 'rowing', 'zero-gravity relay', 'chariot race']);
const EPITHETS = {
  m: ['the Swift', 'the Bull', 'Iron-Legs', 'the Unbeaten', 'the Hare', 'the Lion', 'Strongarm', 'the Arrow', 'the Tireless'],
  f: ['the Swift', 'the Unbeaten', 'the Hare', 'the Arrow', 'Fleetfoot', 'the Falcon', 'the Lioness', 'the Tireless'],
};
export const prizeWord = (era) => (era <= 3 ? 'crowns' : era <= 5 ? 'prizes' : 'gold medals');

const atWar = (sim, n) => n.wars.some((w) => sim.state.wars[w] && sim.state.wars[w].active);
const enemies = (sim, a, b) => a.wars.some((w) => { const x = sim.state.wars[w]; return x && x.active && ((x.att.includes(a.id) && x.def.includes(b.id)) || (x.def.includes(a.id) && x.att.includes(b.id))); });

function weightedPick(rng, items, w) {
  let tot = 0;
  for (const it of items) tot += w(it);
  let r = rng.next() * tot;
  for (const it of items) { r -= w(it); if (r <= 0) return it; }
  return items[items.length - 1];
}

export function yearlyGames(sim) {
  const st = sim.state;
  const rng = sim.rng;
  const y = yearOf(st.tick);
  if (!st.games) {
    if (sim.worldEra < 1 || !rng.chance(0.03)) return;
    const cands = sim.aliveNations().map((id) => st.nations[id]).filter((n) => n.era >= 1 && n.provs.length >= 4 && !atWar(sim, n) && st.provinces[n.capital]);
    if (!cands.length) return;
    const n = weightedPick(rng, cands.sort((a, b) => b.pop - a.pop).slice(0, 4), (x) => Math.sqrt(x.pop));
    const city = st.provinces[n.capital];
    st.games = { name: `${city.name} Games`, founded: st.tick, founder: n.id, city: city.id, held: [], next: y + 1, count: 0, totals: {}, hosted: {} };
    logEvent(sim, 'culture', 3, `${L.ntc(n)} founded the ${st.games.name} at ${L.v(city)}: every four years the realms of the world would be invited to send their best runners, wrestlers and charioteers.`, { nations: [n.id], loc: city.id });
    return;
  }
  const g = st.games;
  if (y < g.next) return;
  g.next = y + 4;
  const k = ++g.count;
  const great = [...sim.activeWars].map((id) => st.wars[id]).find((w) => w && w.great);
  if (great) {
    g.held.push({ n: k, y, cancelled: true, war: great.id });
    logEvent(sim, 'culture', 3, `The ${ordinal(k)} ${g.name} were cancelled: the world was at war (${L.w(great)}).`, {});
    return;
  }
  const realms = sim.aliveNations().map((id) => st.nations[id]).filter((n) => n.era >= 1 && n.provs.length >= 2 && st.provinces[n.capital]);
  const recent = g.held.slice(-2).map((h) => h.host);
  let hosts = realms.filter((n) => !atWar(sim, n) && n.provs.length >= 3 && !recent.includes(n.id));
  if (k === 1 && st.nations[g.founder] && st.nations[g.founder].alive) hosts = [st.nations[g.founder]];
  if (!hosts.length) {
    g.held.push({ n: k, y, cancelled: true });
    logEvent(sim, 'culture', 2, `The ${ordinal(k)} ${g.name} could not be held: no realm was at peace to host them.`, {});
    return;
  }
  const host = weightedPick(rng, hosts.sort((a, b) => b.pop - a.pop).slice(0, 10), (n) => Math.pow(n.pop, 0.7));
  const cityId = host.provs.map((p) => st.provinces[p]).sort((a, b) => cityPop(b) - cityPop(a))[0].id;
  const top = realms.sort((a, b) => b.pop - a.pop).slice(0, 24);
  const boycott = top.filter((n) => n.id !== host.id && enemies(sim, n, host)).slice(0, 4);
  const field = top.filter((n) => !boycott.includes(n));
  if (!field.includes(host)) field.push(host);
  const evs = EVENTS[clamp(sim.worldEra, 0, EVENTS.length - 1)];
  const strength = new Map(field.map((n) => [n.id, Math.pow(Math.max(1, n.pop), 0.45) * (1 + n.era * 0.12) * (n.id === host.id ? 1.6 : 1)]));
  const results = evs.map((ev) => {
    let best = null, bs = -1;
    for (const n of field) { const s = strength.get(n.id) * rng.range(0.25, 1.75); if (s > bs) { bs = s; best = n; } }
    return [ev, best.id];
  });
  const wins = {};
  for (const [, id] of results) wins[id] = (wins[id] || 0) + 1;
  const table = Object.entries(wins).map(([id, w]) => [+id, w]).sort((a, b) => b[1] - a[1]);
  for (const [id, w] of table) g.totals[id] = (g.totals[id] || 0) + w;
  g.hosted[host.id] = (g.hosted[host.id] || 0) + 1;
  // the star of the Games: a champion of the realm that won most of the contests for one person
  const solo = results.filter(([ev]) => !TEAM.has(ev));
  const soloWins = {};
  for (const [, id] of solo) soloWins[id] = (soloWins[id] || 0) + 1;
  const starNat = st.nations[+Object.entries(soloWins).sort((a, b) => b[1] - a[1])[0]?.[0]] || st.nations[table[0][0]];
  const starEvents = solo.filter(([, id]) => id === starNat.id).map(([ev]) => ev).slice(0, rng.int(1, 3));
  if (!starEvents.length) starEvents.push(results.find(([, id]) => id === starNat.id)[0]);
  const star = createPerson(sim, {
    nation: starNat.id, culture: starNat.culture, religion: starNat.religion, born: st.tick - rng.int(18, 29) * TICKS_PER_YEAR,
    role: 'athlete', traits: ['brave'], birthplace: starNat.capital, fame: 5 + starEvents.length,
  });
  star.epithet = rng.pick(EPITHETS[star.gender] || EPITHETS.m);
  const the = starEvents.map((e) => `the ${e}`);
  const list = the.length > 1 ? `${the.slice(0, -1).join(', ')} and ${the[the.length - 1]}` : the[0];
  addDeed(sim, star, `won ${list} at the ${ordinal(k)} ${g.name}`);
  const rec = { n: k, y, host: host.id, city: cityId, results, boycott: boycott.map((n) => n.id), star: star.id, starName: `${star.name} ${star.epithet}`, starEvents, era: sim.worldEra };
  g.held.push(rec);
  star.games = k;
  // keep the full results of the last forty Games only
  if (g.held.length > 150) for (const h of g.held.slice(-160, -150)) delete h.starName;
  if (g.held.length > 40) for (const h of g.held.slice(0, -40)) if (h.results) { h.top = h.results.length ? +Object.entries(h.results.reduce((m, [, id]) => ((m[id] = (m[id] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1])[0][0] : -1; delete h.results; delete h.boycott; delete h.starEvents; delete h.era; }
  const lead = st.nations[table[0][0]];
  g.topped = g.topped || [];
  const firstTop = !g.topped.includes(lead.id);
  if (firstTop) g.topped.push(lead.id);
  const imp = k === 1 || k % 25 === 0 || (firstTop && lead.pop > sim.worldPop * 0.05) || boycott.length >= 2 ? 3 : 2;
  const prize = prizeWord(sim.worldEra);
  let text = `The ${ordinal(k)} ${g.name} were held at ${L.v(st.provinces[cityId])} in ${L.nt(host)}. ${L.ntc(lead)} won the most ${prize} (${table[0][1]} of ${evs.length})`;
  text += `; the star of the Games was ${L.p(star)}, who won ${list}.`;
  if (boycott.length) {
    const names = boycott.map((n, i) => (i ? L.nt(n) : L.ntc(n)));
    text += ` ${names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0]} stayed away, being at war with the hosts.`;
  }
  logEvent(sim, 'culture', imp, text, { nations: [host.id, lead.id], loc: cityId });
}
