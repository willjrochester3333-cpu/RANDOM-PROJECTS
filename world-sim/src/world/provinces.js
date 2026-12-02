// Partition land into provinces (the places where people live and states rule).
// Seeds are denser in fertile land; regions grow along easy terrain so borders
// tend to follow mountains and rivers.
import { BIOMES, BIOME } from './biomes.js';
import { MinHeap } from '../core/util.js';

export function cellHabitability(i, terrain, climate, hydro, biome) {
  const b = BIOMES[biome[i]];
  let h = b.fert;
  if (hydro.isRiver[i]) h += 0.35 + Math.min(0.5, Math.sqrt(hydro.flux[i] / (hydro.riverThresh * 30)));
  return h;
}

export function generateProvinces(mesh, terrain, climate, hydro, biome, rng, params) {
  const { n, px, py, nStart, nbrs, spacing } = mesh;
  const elev = terrain.elev;
  const isLand = new Uint8Array(n);
  const isCoast = new Uint8Array(n); // land touching ocean
  for (let i = 0; i < n; i++) isLand[i] = elev[i] > 0 && !hydro.isLake[i] ? 1 : 0;
  for (let i = 0; i < n; i++) {
    if (!isLand[i]) continue;
    for (let k = nStart[i]; k < nStart[i + 1]; k++) if (elev[nbrs[k]] <= 0) { isCoast[i] = 1; break; }
  }
  const hab = new Float32Array(n);
  let landCount = 0;
  for (let i = 0; i < n; i++) {
    if (!isLand[i]) continue;
    landCount++;
    hab[i] = cellHabitability(i, terrain, climate, hydro, biome) + (isCoast[i] ? 0.15 : 0);
  }

  // ---- seeds ------------------------------------------------------------
  const avgSize = params.provinceSize ?? 13;
  const target = Math.max(8, Math.round(landCount / avgSize));
  const cand = [];
  for (let i = 0; i < n; i++) {
    if (!isLand[i]) continue;
    const w = 0.12 + hab[i];
    cand.push([i, Math.pow(rng.next(), 1 / w)]);
  }
  cand.sort((a, b) => b[1] - a[1]);
  const gs = spacing * 3;
  const gw = Math.ceil(mesh.W / gs) + 1;
  const grid = new Map();
  const seeds = [];
  const minDist = (i) => spacing * (2.1 + 2.6 * Math.max(0, 1 - hab[i]));
  const ok = (i) => {
    const r = minDist(i);
    const gx = Math.floor(px[i] / gs), gy = Math.floor(py[i] / gs);
    const rr = Math.ceil(r / gs);
    for (let y = gy - rr; y <= gy + rr; y++) {
      for (let x = gx - rr; x <= gx + rr; x++) {
        const b = grid.get(y * gw + x);
        if (!b) continue;
        for (const s of b) if ((px[s] - px[i]) ** 2 + (py[s] - py[i]) ** 2 < r * r) return false;
      }
    }
    return true;
  };
  const addSeed = (i) => {
    seeds.push(i);
    const key = Math.floor(py[i] / gs) * gw + Math.floor(px[i] / gs);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  };
  for (const [i] of cand) {
    if (seeds.length >= target) break;
    if (ok(i)) addSeed(i);
  }

  // ensure each land component has at least one seed
  const comp = new Int32Array(n).fill(-1);
  let nComp = 0;
  const compCells = [];
  for (let i = 0; i < n; i++) {
    if (!isLand[i] || comp[i] !== -1) continue;
    const list = [i];
    comp[i] = nComp;
    for (let h = 0; h < list.length; h++) {
      const c = list[h];
      for (let k = nStart[c]; k < nStart[c + 1]; k++) {
        const j = nbrs[k];
        if (isLand[j] && comp[j] === -1) { comp[j] = nComp; list.push(j); }
      }
    }
    compCells.push(list);
    nComp++;
  }
  const hasSeed = new Uint8Array(nComp);
  for (const s of seeds) hasSeed[comp[s]] = 1;
  for (let c = 0; c < nComp; c++) {
    if (hasSeed[c]) continue;
    let best = compCells[c][0];
    for (const i of compCells[c]) if (hab[i] > hab[best]) best = i;
    addSeed(best);
  }

  // ---- growth -------------------------------------------------------------
  const prov = new Int32Array(n).fill(-1);
  const cost = new Float32Array(n).fill(Infinity);
  const heap = new MinHeap();
  const jitter = new Float32Array(n);
  for (let i = 0; i < n; i++) jitter[i] = 0.75 + rng.next() * 0.5;
  seeds.forEach((s, p) => { prov[s] = p; cost[s] = 0; heap.push(s, 0); });
  while (heap.size) {
    const c = heap.pop();
    const cc = cost[c];
    for (let k = nStart[c]; k < nStart[c + 1]; k++) {
      const j = nbrs[k];
      if (!isLand[j]) continue;
      const dh = Math.abs(climate.meters[j] - climate.meters[c]) / 400;
      const riverCross = hydro.isRiver[j] !== hydro.isRiver[c] ? 0.25 : 0;
      const nc = cc + BIOMES[biome[j]].move * jitter[j] + dh + riverCross;
      if (nc < cost[j]) { cost[j] = nc; prov[j] = prov[c]; heap.push(j, nc); }
    }
  }

  // ---- province records ----------------------------------------------------
  const P = seeds.length;
  const provinces = [];
  for (let p = 0; p < P; p++) {
    provinces.push({
      id: p, cells: [], seat: seeds[p], cx: 0, cy: 0,
      area: 0, coastal: false, river: 0, nbrs: [], borderLen: {}, seaLinks: [],
      biomeCounts: {}, mainBiome: 0, mountainFrac: 0, forestFrac: 0,
      capacity: 0, avgTemp: 0, avgElev: 0, tectonic: 0, volcano: -1,
      resources: [], wasteland: false, lat: 0,
    });
  }
  for (let i = 0; i < n; i++) if (prov[i] >= 0) provinces[prov[i]].cells.push(i);

  const volcanoSet = new Set(terrain.volcanoes);
  for (const pr of provinces) {
    let sx = 0, sy = 0, cap = 0, t = 0, el = 0, mtn = 0, forest = 0, tect = 0, maxFlux = 0;
    const bc = {};
    for (const i of pr.cells) {
      sx += px[i]; sy += py[i];
      const b = biome[i];
      bc[b] = (bc[b] || 0) + 1;
      cap += hab[i];
      t += climate.temp[i];
      el += elev[i];
      if (b === BIOME.mountain || b === BIOME.alpine) mtn++;
      if (b === BIOME.forest || b === BIOME.taiga || b === BIOME.jungle || b === BIOME.wetforest || b === BIOME.dryforest) forest++;
      if (isCoast[i]) pr.coastal = true;
      if (hydro.isRiver[i]) maxFlux = Math.max(maxFlux, hydro.flux[i]);
      tect = Math.max(tect, terrain.tectonic[i]);
      if (volcanoSet.has(i)) pr.volcano = i;
    }
    const m = pr.cells.length;
    pr.area = m;
    pr.cx = sx / m; pr.cy = sy / m;
    pr.capacity = cap;
    pr.avgTemp = t / m;
    pr.avgElev = el / m;
    pr.mountainFrac = mtn / m;
    pr.forestFrac = forest / m;
    pr.tectonic = tect;
    pr.river = maxFlux > 0 ? Math.min(3, Math.round(Math.log2(1 + maxFlux / hydro.riverThresh))) + 1 : 0;
    pr.biomeCounts = bc;
    let best = -1, bestC = -1;
    for (const k in bc) if (bc[k] > bestC) { bestC = bc[k]; best = +k; }
    pr.mainBiome = best;
    pr.lat = climate.lat[pr.seat];
    pr.wasteland = cap / m < 0.08;

    // settlement site: habitable, prefer river/coast, near centre
    let bs = -Infinity, seat = pr.cells[0];
    const r2 = (spacing * 4) ** 2;
    for (const i of pr.cells) {
      const d2 = (px[i] - pr.cx) ** 2 + (py[i] - pr.cy) ** 2;
      const s = hab[i] + (hydro.isRiver[i] ? 0.6 : 0) + (isCoast[i] ? 0.45 : 0) - 0.6 * Math.min(1.5, d2 / r2) + rng.next() * 0.15;
      if (s > bs) { bs = s; seat = i; }
    }
    pr.seat = seat;
    pr.sx = px[seat]; pr.sy = py[seat];
  }

  // ---- land adjacency ------------------------------------------------------
  for (let i = 0; i < n; i++) {
    const a = prov[i];
    if (a < 0) continue;
    for (let k = nStart[i]; k < nStart[i + 1]; k++) {
      const b = prov[nbrs[k]];
      if (b >= 0 && b !== a) {
        const bl = provinces[a].borderLen;
        bl[b] = (bl[b] || 0) + 1;
      }
    }
  }
  for (const pr of provinces) pr.nbrs = Object.keys(pr.borderLen).map(Number);

  // ---- sea links between coastal provinces (water paths) --------------------
  const ocean = new Uint8Array(n);
  for (let i = 0; i < n; i++) ocean[i] = elev[i] <= 0 ? 1 : 0;
  const maxSea = params.maxSeaLink ?? 70; // in cells
  const dist = new Float32Array(n);
  const touched = [];
  for (const pr of provinces) {
    if (!pr.coastal) continue;
    const h = new MinHeap();
    for (const i of pr.cells) {
      if (!isCoast[i]) continue;
      for (let k = nStart[i]; k < nStart[i + 1]; k++) {
        const j = nbrs[k];
        if (ocean[j] && dist[j] === 0) { dist[j] = 1; touched.push(j); h.push(j, 1); }
      }
    }
    const found = new Map();
    while (h.size) {
      const c = h.pop();
      const dc = dist[c];
      if (dc > maxSea) break;
      for (let k = nStart[c]; k < nStart[c + 1]; k++) {
        const j = nbrs[k];
        if (ocean[j]) {
          if (dist[j] === 0 || dc + 1 < dist[j]) {
            if (dist[j] === 0) touched.push(j);
            dist[j] = dc + 1;
            h.push(j, dc + 1);
          }
        } else if (prov[j] >= 0 && prov[j] !== pr.id) {
          const q = prov[j];
          if (!found.has(q) || found.get(q) > dc) found.set(q, dc);
        }
      }
    }
    for (const t of touched) dist[t] = 0;
    touched.length = 0;
    pr.seaLinks = [...found.entries()].map(([to, d]) => ({ to, d })).sort((a, b) => a.d - b.d);
  }

  // ---- resources -------------------------------------------------------------
  assignResources(provinces, biome, rng);

  return { prov, provinces, isLand, isCoast, hab, landCount };
}

export const RESOURCES = {
  iron: { name: 'Iron', icon: '⚒' },
  copper: { name: 'Copper', icon: '◒' },
  tin: { name: 'Tin', icon: '◓' },
  gold: { name: 'Gold', icon: '◆' },
  silver: { name: 'Silver', icon: '◇' },
  gems: { name: 'Gems', icon: '✦' },
  salt: { name: 'Salt', icon: '▫' },
  horses: { name: 'Horses', icon: '♞' },
  timber: { name: 'Timber', icon: '♣' },
  marble: { name: 'Marble', icon: '▭' },
  spices: { name: 'Spices', icon: '❀' },
  silk: { name: 'Silk', icon: '§' },
  wine: { name: 'Wine', icon: '♢' },
  fish: { name: 'Fish', icon: '≈' },
  furs: { name: 'Furs', icon: '❦' },
  ivory: { name: 'Ivory', icon: '⌒' },
  incense: { name: 'Incense', icon: '♨' },
  dyes: { name: 'Dyes', icon: '◉' },
  coal: { name: 'Coal', icon: '●' },
  oil: { name: 'Oil', icon: '▲' },
  uranium: { name: 'Uranium', icon: '☢' },
};

function assignResources(provinces, biome, rng) {
  for (const pr of provinces) {
    const res = new Set();
    const bc = pr.biomeCounts;
    const frac = (key) => (bc[BIOME[key]] || 0) / pr.area;
    const mtn = pr.mountainFrac + frac('tundra') * 0.3;
    if (mtn > 0.05 && rng.chance(0.25 + mtn)) res.add('iron');
    if (mtn > 0.05 && rng.chance(0.12 + mtn * 0.5)) res.add('copper');
    if (mtn > 0.1 && rng.chance(0.08)) res.add('tin');
    if (mtn > 0.1 && rng.chance(0.07)) res.add('gold');
    if (mtn > 0.1 && rng.chance(0.08)) res.add('silver');
    if (mtn > 0.2 && rng.chance(0.06)) res.add('gems');
    if (rng.chance(0.06)) res.add('iron');
    if ((pr.coastal && rng.chance(0.08)) || (frac('desert') > 0.3 && rng.chance(0.25))) res.add('salt');
    if ((frac('steppe') + frac('grassland') * 0.4) > 0.3 && rng.chance(0.45)) res.add('horses');
    if (pr.forestFrac > 0.35 && rng.chance(0.5)) res.add('timber');
    if (mtn > 0.05 && rng.chance(0.08)) res.add('marble');
    if ((frac('jungle') + frac('dryforest')) > 0.3 && rng.chance(0.4)) res.add('spices');
    if (frac('forest') + frac('grassland') > 0.4 && pr.avgTemp > 12 && rng.chance(0.07)) res.add('silk');
    if (frac('mediterranean') > 0.2 && rng.chance(0.5)) res.add('wine');
    if (pr.coastal && rng.chance(0.35)) res.add('fish');
    if ((frac('taiga') + frac('tundra')) > 0.3 && rng.chance(0.45)) res.add('furs');
    if (frac('savanna') > 0.3 && rng.chance(0.3)) res.add('ivory');
    if ((frac('desert') + frac('savanna')) > 0.25 && pr.avgTemp > 18 && rng.chance(0.1)) res.add('incense');
    if (pr.avgTemp > 15 && rng.chance(0.05)) res.add('dyes');
    // deep-time resources, only useful later
    if (rng.chance(0.1 + pr.forestFrac * 0.1 + (pr.mountainFrac > 0 ? 0.08 : 0))) res.add('coal');
    if (rng.chance((frac('desert') > 0.3 ? 0.22 : 0.05) + (frac('wetland') > 0.1 ? 0.12 : 0) + (pr.coastal ? 0.03 : 0))) res.add('oil');
    if (mtn > 0.1 && rng.chance(0.05)) res.add('uranium');
    pr.resources = [...res];
  }
}
