// Population: carrying capacity, growth, famine, migration, development, cities.
import { L, logEvent, TICKS_PER_YEAR, vary } from './core.js';
import { clamp } from '../core/util.js';

export const KBASE = 40000;

export function carryingCapacity(sim, id) {
  const st = sim.state;
  const pr = st.provinces[id];
  const wp = sim.world.provinces[id];
  const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
  const agri = owner && owner.mods ? owner.mods.agri : sim.tribalAgri;
  let K = (wp.capacity + 0.04 * wp.area) * KBASE * agri;
  const lat = Math.abs(wp.lat);
  const sens = lat > 50 ? 0.16 : lat > 35 ? 0.08 : lat > 20 ? 0.02 : -0.03;
  K *= clamp(1 + st.climate.anomaly * sens, 0.35, 1.5);
  if (pr.drought > 0) K *= 0.55;
  if (pr.blight > 0) K *= 0.6;
  K *= 1 - 0.45 * pr.devast;
  K *= 1 + 0.025 * Math.min(pr.dev, 25);
  K *= 1 + Math.min(0.5, pr.trade * 0.04);
  return Math.max(200, K);
}

function growthRate(era) {
  return [0.02, 0.02, 0.02, 0.02, 0.021, 0.022, 0.026, 0.028, 0.024, 0.014, 0.008][era] || 0.008;
}

export function monthlyDemography(sim) {
  const st = sim.state;
  for (const pr of st.provinces) {
    const K = carryingCapacity(sim, pr.id);
    pr.K = K;
    const P = pr.pop;
    if (P <= 0) continue;
    const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
    const r = growthRate(owner ? owner.era : 0) / 12;
    let dP = r * P * (1 - P / K);
    if (P > K * 1.03) { const sv = (P - K) * 0.025; dP -= sv; sim.deaths.famine += sv; } // starvation
    pr.pop = Math.max(0, P + dP);
    if (pr.devast > 0) pr.devast = Math.max(0, pr.devast * 0.975 - 0.002);
    if (pr.drought > 0) pr.drought--;
    if (pr.blight > 0) pr.blight--;
    if (pr.famine > 0) pr.famine--;
    if (pr.plagueHit > 0) pr.plagueHit = Math.max(0, pr.plagueHit - 0.01);
  }
}

/** yearly: development, urbanisation, migration, famine events */
export function yearlyDemography(sim) {
  const st = sim.state;
  const rng = sim.rng;
  const W = sim.world.provinces;
  const famineProvs = [];
  for (const pr of st.provinces) {
    const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
    const era = owner ? owner.era : 0;
    const isCap = owner && owner.capital === pr.id;
    // development
    let target = 1 + era * 0.9 + (isCap ? 2.5 : 0) + Math.min(4, pr.trade * 0.6) + (owner ? (owner.stability - 50) / 30 : -0.5);
    if (owner && owner.golden > st.tick) target += 1.5;
    target = Math.max(0.5, target);
    pr.dev += (target - pr.dev) * 0.035 - pr.devast * 0.15;
    pr.dev = clamp(pr.dev, 0.3, 40);
    // urbanisation
    let u = 0.035 + 0.011 * era + (owner && owner.mods ? owner.mods.urban : 0) + 0.004 * pr.dev + (isCap ? 0.05 : 0) + Math.min(0.08, pr.trade * 0.012);
    if (!owner) u *= 0.6;
    pr.urb = clamp(u, 0.01, 0.92);
    // famine
    if (pr.pop > pr.K * 1.12 && pr.pop > 20000) {
      pr.famine = 12;
      famineProvs.push(pr);
    }
    // migration of the surplus / refugees
    const wp = W[pr.id];
    const excess = pr.pop - pr.K * 0.95;
    const push = Math.max(0, excess) * 0.06 + pr.pop * pr.devast * 0.02;
    if (push > 50 && wp.nbrs.length) {
      let best = -1, room = 0;
      for (const nb of wp.nbrs) {
        const q = st.provinces[nb];
        const rm = (q.K || 0) * 0.9 - q.pop;
        if (rm > room) { room = rm; best = nb; }
      }
      if (best >= 0) {
        const moved = Math.min(push, room * 0.5);
        pr.pop -= moved;
        const q = st.provinces[best];
        if (q.pop < 500 && moved > 2000) {
          // settlers take their culture and faith along
          q.culture = pr.culture;
          q.religion = pr.religion;
        }
        q.pop += moved;
      }
    }
  }
  // famine events (grouped by nation)
  if (famineProvs.length) {
    const byNation = new Map();
    for (const pr of famineProvs) {
      const key = pr.owner;
      if (!byNation.has(key)) byNation.set(key, []);
      byNation.get(key).push(pr);
    }
    for (const [nid, list] of byNation) {
      if (list.length < 2 && list[0].pop < 4e5) continue;
      const nat = st.nations[nid];
      const where = list.length === 1 ? `the lands around ${L.v(list[0])}` : `${list.length} provinces`;
      const imp = list.length >= 6 ? 4 : 3;
      if (nat) {
        nat.stability = clamp(nat.stability - 3 * Math.min(4, list.length), 0, 100);
        if (nat.lastFamine != null && st.tick - nat.lastFamine < 15 * 12) continue; // one report per long famine
        nat.lastFamine = st.tick;
        logEvent(sim, 'disaster', imp, vary(sim, [
          `Famine struck ${L.nt(nat)}: crops failed across ${where} and the hungry died in their thousands.`,
          `The harvests failed in ${L.nt(nat)}: across ${where} families ate bark and grass, and many starved.`,
          `Hunger stalked ${L.nt(nat)} as famine gripped ${where}.`,
        ]), { nations: [nid], loc: list[0].id, k: 'famine' });
      } else if (list.length >= 3) {
        logEvent(sim, 'disaster', 2, `Famine ravaged the tribal lands around ${L.v(list[0])}.`, { loc: list[0].id });
      }
    }
  }
}

export function cityPop(pr) {
  return pr.pop * pr.urb;
}

export function settlementClass(pr) {
  const c = cityPop(pr);
  if (c >= 1e7) return 'Megacity';
  if (c >= 1e6) return 'Metropolis';
  if (c >= 2e5) return 'Great City';
  if (c >= 5e4) return 'City';
  if (c >= 1e4) return 'Town';
  if (c >= 1000) return 'Village';
  return 'Hamlet';
}
