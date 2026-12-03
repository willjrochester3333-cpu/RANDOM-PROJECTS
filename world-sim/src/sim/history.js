// Compact history: yearly ownership deltas + periodic keyframes (for the map
// time-machine), and yearly world statistics (for charts).
import { yearOf, TICKS_PER_YEAR } from './core.js';

const KEYFRAME_YEARS = 50;

export function initHistory(state) {
  state.history = {
    keyframes: [], // { y, owner: [], culture: [], religion: [] }
    deltas: [], // { y, ch: [p, owner, p, owner, ...] }
    stats: [], // { y, pop, nations, wars, deaths(plague), era, cities, anomaly, top: [[id,pop,provs]] }
  };
}

export function takeKeyframe(sim) {
  const st = sim.state;
  st.history.keyframes.push({
    y: yearOf(st.tick),
    owner: st.provinces.map((p) => p.owner),
    culture: st.provinces.map((p) => p.culture),
    religion: st.provinces.map((p) => p.religion),
  });
}

export function yearlyHistory(sim) {
  const st = sim.state;
  const y = yearOf(st.tick);
  // deltas
  if (sim.ownerChanges.size) {
    const ch = [];
    for (const [p, o] of sim.ownerChanges) ch.push(p, o);
    st.history.deltas.push({ y, ch });
    sim.ownerChanges.clear();
  }
  st.pendingOwnerChanges = {};
  if (y % KEYFRAME_YEARS === 0) takeKeyframe(sim);
  // stats
  let pop = 0, cities = 0;
  const faith = new Map();
  for (const p of st.provinces) { pop += p.pop; cities += p.pop * p.urb; faith.set(p.religion, (faith.get(p.religion) || 0) + p.pop); }
  const rel = [...faith.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, n]) => [id, Math.round(n)]);
  const alive = sim.aliveNations();
  const top = alive.map((id) => st.nations[id]).sort((a, b) => b.pop - a.pop).slice(0, 12).map((n) => [n.id, Math.round(n.pop), n.provs.length]);
  let plagueDeaths = 0;
  for (const did of sim.activeDiseases) plagueDeaths += st.diseases[did].deaths;
  st.history.stats.push({
    y, pop: Math.round(pop), nations: alive.length, wars: sim.activeWars.size, plague: Math.round(plagueDeaths),
    era: sim.worldEra, urban: Math.round(cities), anomaly: +st.climate.anomaly.toFixed(2), top, rel,
  });
  sim.worldPop = pop;
  sim.worldUrban = pop > 0 ? cities / pop : 0;
}

/** owners at a past year (for the time machine) */
export function ownersAt(state, year) {
  const h = state.history;
  let kf = null;
  for (const k of h.keyframes) { if (k.y <= year) kf = k; else break; }
  if (!kf) kf = h.keyframes[0];
  if (!kf) return null;
  const owner = kf.owner.slice();
  for (const d of h.deltas) {
    if (d.y <= kf.y) continue;
    if (d.y > year) break;
    for (let i = 0; i < d.ch.length; i += 2) owner[d.ch[i]] = d.ch[i + 1];
  }
  return owner;
}

export function keyframeAt(state, year) {
  let kf = null;
  for (const k of state.history.keyframes) { if (k.y <= year) kf = k; else break; }
  return kf || state.history.keyframes[0] || null;
}

export { TICKS_PER_YEAR };
