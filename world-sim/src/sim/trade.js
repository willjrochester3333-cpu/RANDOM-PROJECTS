// Trade routes between great cities (recomputed every few years).
import { newId, L, logEvent, TICKS_PER_YEAR } from './core.js';
import { atWarWith } from './war.js';
import { RESOURCES } from '../world/provinces.js';

export function updateTrade(sim) {
  const st = sim.state;
  const W = sim.world.provinces;
  const P = st.provinces.length;
  // candidate cities
  const cities = st.provinces
    .filter((p) => p.pop * p.urb > 4000 && p.owner >= 0)
    .sort((a, b) => b.pop * b.urb - a.pop * a.urb)
    .slice(0, 44);
  const idx = new Map(cities.map((c, i) => [c.id, i]));
  const pairs = [];
  for (let i = 0; i < cities.length; i++) {
    const a = cities[i];
    const na = st.nations[a.owner];
    // land BFS (any terrain, any owner) up to depth 9
    const prev = new Map([[a.id, -1]]);
    let frontier = [a.id];
    for (let depth = 0; depth < 9 && frontier.length; depth++) {
      const next = [];
      for (const c of frontier) {
        for (const nb of W[c].nbrs) {
          if (prev.has(nb)) continue;
          prev.set(nb, c);
          next.push(nb);
          const j = idx.get(nb);
          if (j !== undefined && j > i) {
            const path = [];
            let x = nb;
            while (x !== -1) { path.push(x); x = prev.get(x); }
            pairs.push({ a: a.id, b: nb, dist: depth + 1, path: path.reverse(), sea: false });
          }
        }
      }
      frontier = next;
    }
    // sea
    const naval = na && na.mods ? na.mods.naval : 0;
    if (W[a.id].coastal && naval > 0) {
      for (const sl of W[a.id].seaLinks) {
        const j = idx.get(sl.to);
        if (j === undefined || j <= i) continue;
        const nb = st.nations[st.provinces[sl.to].owner];
        const range = Math.max(naval, nb && nb.mods ? nb.mods.naval : 0);
        if (sl.d > range) continue;
        pairs.push({ a: a.id, b: sl.to, dist: 1 + sl.d / 9, path: [a.id, sl.to], sea: true });
      }
    }
  }
  // value by gravity model
  for (const pr of pairs) {
    const A = st.provinces[pr.a], B = st.provinces[pr.b];
    let v = Math.sqrt(A.pop * A.urb * B.pop * B.urb) / 1e4 / (1 + pr.dist * 0.6);
    // complementary goods make trade sweeter
    const ra = W[pr.a].resources, rb = W[pr.b].resources;
    const diff = ra.filter((r) => !rb.includes(r)).length + rb.filter((r) => !ra.includes(r)).length;
    v *= 1 + diff * 0.08;
    const na = st.nations[A.owner], nb = st.nations[B.owner];
    if (na && nb && na !== nb && atWarWith(sim, na, nb)) v = 0;
    if (pr.sea) v *= 1.15;
    pr.value = v;
  }
  pairs.sort((x, y) => y.value - x.value);
  const degree = new Map();
  const maxRoutes = 10 + sim.worldEra * 4;
  const routes = [];
  for (const pr of pairs) {
    if (routes.length >= maxRoutes || pr.value <= 0) break;
    const da = degree.get(pr.a) || 0, db = degree.get(pr.b) || 0;
    if (da >= 3 || db >= 3) continue;
    degree.set(pr.a, da + 1); degree.set(pr.b, db + 1);
    const old = st.routes.find((r) => (r.a === pr.a && r.b === pr.b) || (r.a === pr.b && r.b === pr.a));
    routes.push({ id: old ? old.id : newId(st, 'route'), a: pr.a, b: pr.b, path: pr.path, sea: pr.sea, value: pr.value, since: old ? old.since : st.tick, goods: tradeGoods(W, pr) });
  }
  // announce notable new routes
  const isNew = routes.filter((r) => !st.routes.some((o) => o.id === r.id));
  st.routes = routes;
  // province trade value
  for (const p of st.provinces) p.trade = 0;
  const maxV = routes.reduce((m, r) => Math.max(m, r.value), 1);
  sim.tradeLinks = new Array(P);
  for (const r of routes) {
    const v = 0.5 + 3 * (r.value / maxV);
    st.provinces[r.a].trade += v;
    st.provinces[r.b].trade += v;
    for (const p of r.path) if (p !== r.a && p !== r.b) st.provinces[p].trade += v * 0.3;
    (sim.tradeLinks[r.a] = sim.tradeLinks[r.a] || []).push(r.b);
    (sim.tradeLinks[r.b] = sim.tradeLinks[r.b] || []).push(r.a);
  }
  if (isNew.length && routes.length) {
    const top = isNew.sort((a, b) => b.value - a.value)[0];
    if (top.value > maxV * 0.6 && sim.rng.chance(0.5)) {
      const A = st.provinces[top.a], B = st.provinces[top.b];
      const goods = top.goods.length ? ` carrying ${top.goods.map((g) => RESOURCES[g].name.toLowerCase()).slice(0, 2).join(' and ')}` : '';
      logEvent(sim, 'trade', 2, `A busy ${top.sea ? 'sea lane' : 'trade road'} opened between ${L.v(A)} and ${L.v(B)}${goods}.`, { loc: top.a, nations: [A.owner, B.owner].filter((x) => x >= 0) });
    }
  }
  sim.routeVersion++;
}

function tradeGoods(W, pr) {
  const g = new Set();
  for (const p of pr.path) for (const r of W[p].resources) if (!['coal', 'oil', 'uranium', 'iron', 'fish', 'timber'].includes(r)) g.add(r);
  return [...g].slice(0, 4);
}

/** nations connected by trade (for tech diffusion) */
export function tradePartners(sim, nation) {
  const st = sim.state;
  const set = new Set();
  for (const p of nation.provs) {
    const tl = sim.tradeLinks[p];
    if (!tl) continue;
    for (const q of tl) { const o = st.provinces[q].owner; if (o >= 0 && o !== nation.id) set.add(o); }
  }
  return set;
}
