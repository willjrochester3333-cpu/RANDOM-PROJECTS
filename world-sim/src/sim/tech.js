// Technology: research, diffusion between neighbours/trade partners, effects.
import { TECHS, TECH_INDEX, TECHS_BY_ERA, ERAS, GOVS } from './data.js';
import { L, logEvent, TICKS_PER_YEAR } from './core.js';
import { createPerson, addDeed, traitMult } from './people.js';
import { clamp } from '../core/util.js';
import { resResearch } from './resources.js';

export function recomputeMods(sim, nation) {
  const m = { agri: 1, mil: 1, admin: 0, naval: 0, med: 1, sanit: 1, research: 1, trade: 1, urban: 0, speed: 0, fort: 0, siege: 1, stab: 0, unlocks: {} };
  for (let i = 0; i < TECHS.length; i++) {
    if (!nation.techs[i]) continue;
    const fx = TECHS[i].fx;
    for (const k in fx) {
      const v = fx[k];
      if (k === 'unlock') m.unlocks[v] = true;
      else if (k === 'agri' || k === 'mil' || k === 'med' || k === 'sanit' || k === 'research' || k === 'trade' || k === 'siege') m[k] *= v;
      else m[k] += v;
    }
  }
  nation.mods = m;
  // era: highest era where at least half of its techs are known
  let era = 0;
  for (let e = 1; e < ERAS.length; e++) {
    const list = TECHS_BY_ERA[e];
    let k = 0;
    for (const i of list) if (nation.techs[i]) k++;
    if (k >= Math.ceil(list.length / 2)) era = e; else break;
  }
  nation.era = era;
}

export function hasTech(nation, key) {
  return !!nation.techs[TECH_INDEX[key]];
}

export function inheritTechs(sim, child, parent, keep) {
  const rng = sim.rng;
  for (let i = 0; i < TECHS.length; i++) {
    child.techs[i] = parent.techs[i] && (TECHS[i].era === 0 || rng.chance(keep)) ? 1 : 0;
  }
  fixPrereqs(child.techs);
  recomputeMods(sim, child);
}

export function fixPrereqs(techs) {
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < TECHS.length; i++) if (techs[i] && TECHS[i].reqIdx.some((r) => !techs[r])) techs[i] = 0;
  }
}

const TECH_COST = [800, 1900, 4400, 10500, 25000, 60000, 165000, 450000, 1200000, 3200000, 8500000];
export function techCost(era) {
  return TECH_COST[era] ?? TECH_COST[TECH_COST.length - 1];
}

export function researchPoints(sim, nation) {
  const st = sim.state;
  let rp = 0;
  for (const id of nation.provs) {
    const pr = st.provinces[id];
    const urban = pr.pop * pr.urb;
    rp += Math.pow(urban / 1e4, 0.8) * (0.6 + 0.08 * pr.dev) * (pr.occ >= 0 ? 0.3 : 1);
  }
  const g = GOVS[nation.gov] || GOVS.kingdom;
  const ruler = st.people[nation.ruler];
  rp *= (nation.mods ? nation.mods.research : 1) * (g.research || 1) * resResearch(nation);
  rp *= 0.45 + nation.stability / 100;
  // after the Fall, schools, presses and laboratories are gone: learning recovers slowly over ~3 centuries
  if (st.flags.lastFall) { const y = (st.tick - st.flags.lastFall) / TICKS_PER_YEAR; if (y < 300) rp *= 0.15 + 0.85 * (y / 300); }
  if (nation.golden > st.tick) rp *= 1.35;
  if (ruler) rp *= 0.85 + ruler.lrn * 0.035;
  if (nation.wars.length) rp *= 0.85;
  return rp;
}

/** yearly research step for one nation */
export function yearlyResearch(sim, nation, partners) {
  const st = sim.state;
  const rng = sim.rng;
  nation.research += researchPoints(sim, nation);
  let guard = 0;
  while (guard++ < 4) {
    // available techs
    const avail = [];
    for (let i = 0; i < TECHS.length; i++) {
      if (nation.techs[i]) continue;
      const t = TECHS[i];
      if (t.reqIdx.every((r) => nation.techs[r])) avail.push(i);
    }
    if (!avail.length) { nation.research = Math.min(nation.research, techCost(10)); return; }
    // effective cost with diffusion discounts
    let bestI = -1, bestCost = Infinity, bestScore = Infinity;
    for (const i of avail) {
      const t = TECHS[i];
      let known = 0;
      for (const p of partners) if (p.techs[i]) known++;
      let cost = techCost(t.era) * (1 - 0.55 * Math.min(1, known / 2));
      if (st.firstTech[i]) cost *= 0.85;
      else if (st.lostTech && st.lostTech[i]) cost *= 0.8; // ruins and old books
      // pursue cheaper ones first, with some noise and a lean towards the nation's era
      const score = cost * rng.range(0.7, 1.3);
      if (score < bestScore) { bestScore = score; bestCost = cost; bestI = i; }
    }
    if (nation.research < bestCost) return;
    nation.research -= bestCost;
    learnTech(sim, nation, bestI);
  }
}

export function learnTech(sim, nation, i, opts = {}) {
  const st = sim.state;
  const rng = sim.rng;
  if (nation.techs[i]) return;
  nation.techs[i] = 1;
  const oldEra = nation.era;
  recomputeMods(sim, nation);
  const t = TECHS[i];
  if (!st.firstTech[i] && st.lostTech && st.lostTech[i]) {
    // knowledge lost in the Fall, found again
    st.firstTech[i] = { nation: nation.id, tick: st.tick };
    delete st.lostTech[i];
    logEvent(sim, 'science', t.era >= 5 ? 3 : 2, `${L.nt(nation)} rediscovered ${L.t(i, t.name)}, lost since the Fall.`, { nations: [nation.id], loc: nation.capital });
    if (sim.techMilestone) sim.techMilestone(nation, t.key);
  } else if (!st.firstTech[i]) {
    st.firstTech[i] = { nation: nation.id, tick: st.tick };
    // credit a named inventor/scholar for notable firsts
    let who = null;
    if (t.era >= 1 && rng.chance(0.65)) {
      const age = rng.int(28, 60);
      who = createPerson(sim, {
        nation: nation.id, culture: nation.culture, religion: nation.religion,
        born: st.tick - age * TICKS_PER_YEAR, role: 'great', great: t.era >= 6 ? 'inventor' : 'scholar',
        traits: rng.chance(0.4) ? ['genius'] : ['wise'], birthplace: rng.pick(nation.provs), fame: 8,
      });
      who.lrn = Math.max(who.lrn, 8);
      addDeed(sim, who, `Pioneered ${L.t(i, t.name)} in ${L.nt(nation)}.`);
    }
    const imp = t.era >= 4 ? 4 : 3;
    const text = who
      ? `${L.pn(who)} of ${L.nt(nation)} pioneered ${L.t(i, t.name)} — the first in the world. ${t.desc}`
      : `${L.nt(nation)} became the first nation to master ${L.t(i, t.name)}. ${t.desc}`;
    logEvent(sim, 'science', imp, text, { nations: [nation.id], loc: nation.capital });
    if (sim.techMilestone) sim.techMilestone(nation, t.key);
  }
  if (nation.era > oldEra && nation.era > sim.worldEra) {
    // the world enters a new era
    sim.worldEra = nation.era;
    st.worldEra = nation.era;
    const again = st.eraHistory.some((e) => e.era === nation.era && !e.fall);
    st.eraHistory.push({ era: nation.era, tick: st.tick, nation: nation.id });
    logEvent(sim, 'world', 5, `A new age begins: ${L.nt(nation)} leads the world ${again ? 'back ' : ''}into the ${ERAS[nation.era].name}.`, { nations: [nation.id], loc: nation.capital });
  }
}

export { TECHS, TECH_INDEX };
