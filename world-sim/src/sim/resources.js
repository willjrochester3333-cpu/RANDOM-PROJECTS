// Strategic resources: what each age needs, and what lacking it costs.
export const STRATEGIC = [
  { key: 'iron', from: 0, to: 5, name: 'iron mines', mil: 0.88 },
  { key: 'horses', from: 0, to: 4, name: 'horse pastures', mil: 0.94 },
  { key: 'coal', from: 6, to: 8, name: 'coal seams', mil: 0.9, research: 0.85 },
  { key: 'oil', from: 7, to: 10, name: 'oil fields', mil: 0.8 },
  { key: 'uranium', from: 8, to: 10, name: 'uranium mines', mil: 1 },
];

/** recompute which resources a nation controls (yearly) */
export function updateResources(sim, nation) {
  const st = sim.state;
  const W = sim.world.provinces;
  const have = new Set();
  for (const p of nation.provs) if (st.provinces[p].occ < 0) for (const r of W[p].resources) have.add(r);
  nation.res = [...have];
}

export function hasRes(nation, key) {
  return !!(nation && nation.res && nation.res.includes(key));
}

/** strategic resources this nation needs now but lacks */
export function missingStrategic(nation) {
  if (!nation || !nation.res) return [];
  return STRATEGIC.filter((r) => nation.era >= r.from && nation.era <= r.to && !nation.res.includes(r.key));
}

/** military multiplier from strategic resources (trade partners soften shortages) */
export function resMil(nation) {
  let m = 1;
  for (const r of missingStrategic(nation)) m *= r.mil;
  return m;
}

export function resResearch(nation) {
  let m = 1;
  for (const r of missingStrategic(nation)) if (r.research) m *= r.research;
  return m;
}
