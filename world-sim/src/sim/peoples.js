// Continents, first contact between them, the known world of a nation, and great migrations.
import { L, logEvent, TICKS_PER_YEAR, vary } from './core.js';
import { RNG } from '../core/rng.js';
import { makeLanguage, makeWord } from '../lang/language.js';
import { createNation, govForNewState } from './nations.js';
import { inheritTechs } from './tech.js';
import { declareWar } from './war.js';
import { listJoin, fmtPop, clamp } from '../core/util.js';

/** Land masses (by province adjacency) with stable names derived from the seed. Not saved. */
export function computeContinents(sim) {
  const W = sim.world.provinces;
  const of = new Int32Array(W.length).fill(-1);
  const list = [];
  for (const p of W) {
    if (of[p.id] >= 0) continue;
    const comp = [p.id];
    of[p.id] = list.length;
    for (let h = 0; h < comp.length; h++) for (const nb of W[comp[h]].nbrs) if (of[nb] < 0) { of[nb] = list.length; comp.push(nb); }
    list.push({ id: list.length, provs: comp, size: comp.reduce((s, q) => s + W[q].area, 0) });
  }
  const rng = new RNG('continents:' + sim.world.seed);
  const lang = makeLanguage(rng);
  const sorted = list.slice().sort((a, b) => b.size - a.size);
  for (const c of sorted) {
    const big = c.size >= 250;
    c.major = c.provs.length >= 6;
    const word = makeWord(lang, rng, 2, 3);
    c.name = big ? word : c.provs.length >= 3 ? `the ${word} Isles` : `the isle of ${word}`;
  }
  sim.continentOf = of;
  sim.continents = list;
}

/** Peoples of different land masses meeting for the first time. */
export function yearlyFirstContact(sim) {
  const st = sim.state;
  const W = sim.world.provinces;
  if (!st.flags.contacts) {
    // land masses separated only by a narrow strait have always known each other
    st.flags.contacts = {};
    for (const p of W) {
      const cA = sim.continentOf[p.id];
      for (const sl of p.seaLinks) {
        if (sl.d > 9) break;
        const cB = sim.continentOf[sl.to];
        if (cA !== cB) st.flags.contacts[cA < cB ? `${cA}-${cB}` : `${cB}-${cA}`] = -1;
      }
    }
  }
  const contacts = st.flags.contacts;
  if (Math.floor(st.tick / TICKS_PER_YEAR) % 3 !== 0) return;
  const majors = sim.continents.filter((c) => c.major).map((c) => c.id);
  if (sim._contactsKnown !== Object.keys(contacts).length) {
    sim._contactsKnown = Object.keys(contacts).length;
    sim._contactsDone = majors.every((a) => majors.every((b) => a >= b || contacts[`${a}-${b}`] !== undefined));
  }
  if (sim._contactsDone) return;
  for (const id of sim.aliveNations()) {
    const n = st.nations[id];
    const naval = n.mods ? n.mods.naval : 0;
    if (naval < 14) continue;
    for (const p of n.provs) {
      const cA = sim.continentOf[p];
      if (!sim.continents[cA].major || !W[p].coastal) continue;
      for (const sl of W[p].seaLinks) {
        if (sl.d > naval) break;
        const cB = sim.continentOf[sl.to];
        if (cB === cA || !sim.continents[cB].major) continue;
        const key = cA < cB ? `${cA}-${cB}` : `${cB}-${cA}`;
        if (contacts[key]) continue;
        const target = st.provinces[sl.to];
        if (target.pop < 1000) continue;
        contacts[key] = st.tick;
        const other = target.owner >= 0 ? st.nations[target.owner] : null;
        const first = Object.keys(contacts).length === 1;
        const A = sim.continents[cA], B = sim.continents[cB];
        const text = vary(sim, [
          `Sailors from ${L.nt(n)} crossed the sea and reached ${B.name}, where they met the ${L.c(st.cultures[target.culture])} people${other ? ` of ${L.nt(other)}` : ''}. For the first time, the peoples of ${A.name} and ${B.name} knew of each other.`,
          `A ship of ${L.nt(n)} landed at ${L.v(target)} on the far shore of ${B.name}. ${first ? 'The world was larger than anyone had dreamed: ' : ''}${A.name} and ${B.name} had found each other.`,
        ]);
        logEvent(sim, 'world', first ? 5 : 4, text, { nations: other ? [n.id, other.id] : [n.id], loc: sl.to, k: 'contact' });
        // the newcomers' sicknesses meet people with no defence against them
        if (sim.spawnDisease && sim.rng.chance(0.75)) {
          const d = sim.spawnDisease(sl.to, { kind: sim.rng.pick(['pox', 'pox', 'plague', 'cough']), severity: 2, name: `The Strangers' ${sim.rng.pick(['Pox', 'Fever', 'Death'])}` });
          if (d) { d.I[sl.to] = 0.01; d.beta *= 1.15; }
        }
        return; // at most one contact a year
      }
    }
  }
}

/** Provinces a nation knows about (for the Known World map mode). */
export function knownProvinces(sim, nation) {
  const st = sim.state;
  const W = sim.world.provinces;
  const known = new Uint8Array(W.length);
  if (!nation) return known;
  if (nation.era >= 6) { known.fill(1); return known; }
  const naval = nation.mods ? nation.mods.naval : 0;
  const depth = 3 + nation.era * 2;
  const dist = new Map();
  const q = [];
  for (const p of nation.provs) { dist.set(p, 0); q.push(p); known[p] = 1; }
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    const d = dist.get(c);
    if (d >= depth) continue;
    for (const nb of W[c].nbrs) if (!dist.has(nb)) { dist.set(nb, d + 1); known[nb] = 1; q.push(nb); }
    if (W[c].coastal && naval > 0) for (const sl of W[c].seaLinks) { if (sl.d > naval) break; if (!dist.has(sl.to)) { dist.set(sl.to, d + 2); known[sl.to] = 1; q.push(sl.to); } }
  }
  // trading partners share what they know of their own lands
  for (const p of nation.provs) {
    const tl = sim.tradeLinks[p];
    if (tl) for (const t of tl) { known[t] = 1; for (const nb of W[t].nbrs) known[nb] = 1; }
  }
  return known;
}

/** Great migrations of peoples (early eras): a people leaves its homeland and settles elsewhere. */
export function yearlyMigrations(sim) {
  const st = sim.state;
  const rng = sim.rng;
  if (sim.worldEra > 3 || !rng.chance(0.012)) return;
  const W = sim.world.provinces;
  const cold = st.climate.anomaly < -0.3;
  // a crowded or freezing homeland
  const src = rng.weighted(st.provinces, (p) => {
    if (p.pop < 30000) return 0;
    const pressure = Math.max(0, p.pop / Math.max(1, p.K) - 0.85);
    const north = cold && Math.abs(W[p.id].lat) > 42 ? 1 : 0;
    const steppe = W[p.id].resources.includes('horses') ? 0.5 : 0;
    return p.pop * (pressure + north + steppe);
  });
  if (!src || src.pop < 30000) return;
  const culture = st.cultures[src.culture];
  // look up to five provinces away for thinly peopled, fertile land of other peoples
  const moversEst = src.pop * 0.28;
  const prev = new Map([[src.id, -1]]);
  let frontier = [src.id];
  let dest = -1, bestScore = 0;
  for (let depth = 1; depth <= 5 && frontier.length; depth++) {
    const next = [];
    for (const c of frontier) for (const nb of W[c].nbrs) {
      if (prev.has(nb) || W[nb].wasteland) continue;
      prev.set(nb, c);
      next.push(nb);
      const q = st.provinces[nb];
      if (q.culture === src.culture || depth < 2) continue;
      const score = (W[nb].capacity + 0.5) / (q.pop / moversEst + 0.3) * rng.range(0.6, 1.4);
      if (score > bestScore) { bestScore = score; dest = nb; }
    }
    frontier = next;
  }
  if (dest < 0) return;
  const path = [];
  for (let x = dest; x !== src.id && x !== -1; x = prev.get(x)) path.push(x);
  path.reverse();
  if (path.length < 2) return;
  const movers = src.pop * rng.range(0.2, 0.35);
  src.pop -= movers;
  const settled = [];
  // most settle at the end of the road, a few along the way
  const weights = path.map((_, i) => (i === path.length - 1 ? 3 : i === path.length - 2 ? 1.5 : 0.5));
  const wsum = weights.reduce((a, b) => a + b, 0);
  path.forEach((id, i) => {
    const q = st.provinces[id];
    const share = (movers * weights[i]) / wsum;
    if (q.culture !== src.culture) q.pop *= 0.85; // locals killed, enslaved or driven off
    const before = q.pop;
    q.pop += share;
    if (share > before * 0.2 && q.culture !== src.culture) { q.culture = src.culture; q.religion = src.religion; settled.push(q); }
  });
  if (!settled.length) return;
  const cause = cold && Math.abs(W[src.id].lat) > 42 ? 'by cold and failing harvests'
    : src.pop > src.K * 0.95 ? rng.pick(['by hunger and crowding', 'by too many mouths and too little land'])
    : W[src.id].resources.includes('horses') ? rng.pick(['by rival clans of the steppe', 'by the pressure of other riders', 'by a great khan\'s wars'])
    : rng.pick(['by restlessness and the hope of better land', 'by a prophecy of a promised land', 'by feuds among their chiefs', 'by tales of rich lands beyond the hills']);
  let text = `Driven ${cause}, ${fmtPop(movers)} of the ${L.c(culture)} people left ${L.v(src)} and migrated into ${listJoin(settled.slice(0, 4).map((q) => L.v(q)))}, where their tongue and gods took root.`;
  // the newcomers may carve out a kingdom of their own
  const last = settled[settled.length - 1];
  const owner = last.owner >= 0 ? st.nations[last.owner] : null;
  if (rng.chance(owner ? 0.25 : 0.6) && (!owner || owner.capital !== last.id)) {
    const provs = settled.filter((q) => !q.owner || q.owner < 0 || !st.nations[q.owner] || st.nations[q.owner].capital !== q.id).map((q) => q.id).slice(0, 3);
    if (provs.length) {
      const nat = createNation(sim, { capital: provs[provs.length - 1], provs, culture: src.culture, religion: src.religion, gov: govForNewState(sim, provs.length, sim.worldEra) });
      const srcOwner = src.owner >= 0 ? st.nations[src.owner] : null;
      if (srcOwner) inheritTechs(sim, nat, srcOwner, 0.85);
      nat.army = movers * 0.04;
      text += ` Their war-leader ${L.p(st.people[nat.ruler])} founded ${L.nt(nat)} in the new land.`;
      logEvent(sim, 'culture', 4, text, { nations: owner ? [owner.id, nat.id] : [nat.id], loc: path[0], k: 'migration' });
      if (owner && owner.alive && rng.chance(0.6)) declareWar(sim, owner, nat, 'reconquest', provs[0]);
      return;
    }
  }
  logEvent(sim, 'culture', 4, text, { nations: owner ? [owner.id] : [], loc: path[0], k: 'migration' });
}
