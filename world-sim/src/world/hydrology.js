// Rivers and lakes: depression filling (priority flood), flow directions,
// flow accumulation weighted by rainfall.
import { MinHeap } from '../core/util.js';

export function generateHydrology(mesh, terrain, climate, rng, params) {
  const { n, nStart, nbrs, area } = mesh;
  const elev = terrain.elev;
  const filled = Float32Array.from(elev);
  const downhill = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const heap = new MinHeap();
  const EPS = 1e-4;

  for (let i = 0; i < n; i++) {
    if (elev[i] <= 0) { done[i] = 1; heap.push(i, elev[i]); }
  }
  // If a land mass has no ocean (impossible due to edge falloff) it stays undrained.
  while (heap.size) {
    const c = heap.pop();
    for (let k = nStart[c]; k < nStart[c + 1]; k++) {
      const j = nbrs[k];
      if (done[j]) continue;
      done[j] = 1;
      filled[j] = Math.max(elev[j], filled[c] + EPS);
      downhill[j] = c;
      heap.push(j, filled[j]);
    }
  }

  // ---- lakes: significant depressions -----------------------------------
  const isLake = new Uint8Array(n);
  const lakeThresh = params.lakeDepth ?? 0.035;
  const visited = new Uint8Array(n);
  const lakes = [];
  for (let i = 0; i < n; i++) {
    if (elev[i] <= 0 || visited[i] || filled[i] - elev[i] < lakeThresh) continue;
    // flood the depression component
    const comp = [i];
    visited[i] = 1;
    for (let h = 0; h < comp.length; h++) {
      const c = comp[h];
      for (let k = nStart[c]; k < nStart[c + 1]; k++) {
        const j = nbrs[k];
        if (!visited[j] && elev[j] > 0 && filled[j] - elev[j] >= lakeThresh * 0.5) {
          visited[j] = 1;
          comp.push(j);
        }
      }
    }
    if (comp.length >= 2 && comp.length <= 60) {
      for (const c of comp) isLake[c] = 1;
      lakes.push(comp);
    }
  }

  // ---- flow accumulation -------------------------------------------------
  const flux = new Float32Array(n);
  const landOrder = [];
  for (let i = 0; i < n; i++) if (elev[i] > 0) { flux[i] = (climate.precip[i] / 1000) * (area[i] / 100); landOrder.push(i); }
  landOrder.sort((a, b) => filled[b] - filled[a]);
  for (const i of landOrder) {
    const d = downhill[i];
    if (d >= 0) flux[d] += flux[i];
  }

  // river threshold: flux quantile of land cells
  const fl = landOrder.map((i) => flux[i]).sort((a, b) => a - b);
  const q = params.riverQuantile ?? 0.9;
  const riverThresh = fl[Math.floor(q * (fl.length - 1))] || 1;
  const isRiver = new Uint8Array(n);
  for (const i of landOrder) if (flux[i] >= riverThresh && !isLake[i]) isRiver[i] = 1;

  return { filled, downhill, flux, isRiver, isLake, lakes, riverThresh };
}
