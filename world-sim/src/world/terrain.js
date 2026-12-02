// Heightmap: tectonic plates (for mountain ranges, volcanoes, earthquakes)
// blended with domain-warped fractal noise (for organic continent shapes).
import { makeSimplex2, fbm, ridged } from '../core/noise.js';
import { MinHeap, clamp } from '../core/util.js';

export function generateTerrain(mesh, rng, params) {
  const { n, px, py, W, H, nStart, nbrs } = mesh;
  const noise = makeSimplex2(rng);
  const noise2 = makeSimplex2(rng);
  const noise3 = makeSimplex2(rng);

  // ---- 1. plates -------------------------------------------------------
  const nPlates = rng.int(params.platesMin ?? 9, params.platesMax ?? 16);
  const plate = new Int16Array(n).fill(-1);
  const heap = new MinHeap();
  const plates = [];
  for (let p = 0; p < nPlates; p++) {
    let seed;
    do { seed = rng.int(0, n - 1); } while (plate[seed] !== -1);
    plate[seed] = p;
    const ang = rng.range(0, Math.PI * 2);
    const spd = rng.range(0.25, 1);
    plates.push({
      seed,
      continental: false,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      base: 0,
      roughness: rng.range(0.6, 1.4),
    });
    heap.push(seed, 0);
  }
  const cost = new Float32Array(n).fill(Infinity);
  for (const p of plates) cost[p.seed] = 0;
  const growRand = new Float32Array(n);
  for (let i = 0; i < n; i++) growRand[i] = 0.4 + rng.next() * 1.6 + (noise3(px[i] / 180, py[i] / 180) + 1) * 0.6;
  while (heap.size) {
    const c = heap.pop();
    const cc = cost[c];
    for (let k = nStart[c]; k < nStart[c + 1]; k++) {
      const j = nbrs[k];
      const nc = cc + growRand[j];
      if (nc < cost[j]) {
        cost[j] = nc;
        plate[j] = plate[c];
        heap.push(j, nc);
      }
    }
  }

  // Choose continental plates to approximately hit land fraction
  const plateSize = new Float32Array(nPlates);
  for (let i = 0; i < n; i++) plateSize[plate[i]]++;
  const order = rng.shuffle([...Array(nPlates).keys()]);
  let contArea = 0;
  const targetCont = (params.landFraction ?? 0.4) * n * 1.05;
  for (const p of order) {
    if (contArea < targetCont) {
      plates[p].continental = true;
      contArea += plateSize[p];
    }
  }
  for (const p of plates) p.base = p.continental ? rng.range(0.18, 0.32) : rng.range(-0.55, -0.35);

  // ---- 2. boundary stress ---------------------------------------------
  const boundaryConv = new Float32Array(n); // convergence at boundary cells
  const isBoundary = new Uint8Array(n);
  const boundaryType = new Uint8Array(n); // 0 none, 1 cont-cont, 2 ocean-cont (cont side), 3 ocean-cont (ocean side), 4 ocean-ocean
  for (let i = 0; i < n; i++) {
    const pi = plate[i];
    let best = 0, bestType = 0, found = false;
    for (let k = nStart[i]; k < nStart[i + 1]; k++) {
      const j = nbrs[k];
      const pj = plate[j];
      if (pj === pi) continue;
      found = true;
      const dx = px[j] - px[i], dy = py[j] - py[i];
      const len = Math.hypot(dx, dy) || 1;
      const a = plates[pi], b = plates[pj];
      const conv = ((a.vx - b.vx) * dx + (a.vy - b.vy) * dy) / len;
      if (Math.abs(conv) > Math.abs(best)) {
        best = conv;
        const ac = a.continental, bc = b.continental;
        bestType = ac && bc ? 1 : ac && !bc ? 2 : !ac && bc ? 3 : 4;
      }
    }
    if (found) {
      isBoundary[i] = 1;
      boundaryConv[i] = best;
      boundaryType[i] = bestType;
    }
  }

  // distance from boundary (graph BFS) with nearest boundary's data
  const bdist = new Float32Array(n).fill(Infinity);
  const bsrc = new Int32Array(n).fill(-1);
  const q = [];
  for (let i = 0; i < n; i++) if (isBoundary[i]) { bdist[i] = 0; bsrc[i] = i; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    for (let k = nStart[c]; k < nStart[c + 1]; k++) {
      const j = nbrs[k];
      if (bdist[j] === Infinity) {
        bdist[j] = bdist[c] + 1;
        bsrc[j] = bsrc[c];
        q.push(j);
      }
    }
  }

  // ---- 3. elevation -----------------------------------------------------
  const elev = new Float32Array(n);
  const tectonic = new Float32Array(n); // earthquake/volcanic activity 0..1
  const mScale = params.mountainScale ?? 1;
  const warpS = 1 / 260;
  const contS = 1 / 520;
  const nContBlobs = rng.int(3, 6);
  const blobs = [];
  for (let b = 0; b < nContBlobs; b++) {
    blobs.push({
      x: rng.range(0.22, 0.78) * W,
      y: rng.range(0.28, 0.72) * H,
      r: rng.range(0.14, 0.3) * W,
      s: rng.range(0.6, 1.0),
    });
  }
  for (let i = 0; i < n; i++) {
    const x = px[i], y = py[i];
    // domain warp
    const wx = x + 90 * noise2(x * warpS, y * warpS);
    const wy = y + 90 * noise2(x * warpS + 31.7, y * warpS - 11.3);
    const pl = plates[plate[i]];
    let h = pl.base * 0.9;
    // continental noise
    h += 0.42 * fbm(noise, wx * contS, wy * contS, 4);
    // blobs pull continents toward centers
    let blob = 0;
    for (const b of blobs) {
      const d = Math.hypot(wx - b.x, (wy - b.y) * 1.3) / b.r;
      blob = Math.max(blob, b.s * Math.exp(-d * d));
    }
    h += 0.32 * blob - 0.1;
    // tectonics
    const d = bdist[i];
    const src = bsrc[i];
    if (src >= 0) {
      const conv = boundaryConv[src];
      const type = boundaryType[src];
      const width = type === 1 ? 4.5 : 3;
      const fall = Math.exp(-(d * d) / (width * width));
      let up = 0;
      if (conv > 0) {
        if (type === 1) up = 0.75 * conv;
        else if (type === 2) up = 0.55 * conv;
        else if (type === 3) up = -0.15 * conv; // trench
        else up = 0.35 * conv; // island arc
      } else {
        up = type === 1 ? 0.12 * conv : 0.06 * conv;
      }
      const rough = ridged(noise3, x / 95, y / 95, 4);
      h += up * fall * (0.55 + 0.9 * rough) * mScale * pl.roughness;
      tectonic[i] = clamp(Math.abs(conv) * Math.exp(-(d * d) / 16), 0, 1);
    }
    // detail
    h += 0.15 * fbm(noise2, x / 60, y / 60, 5);
    // edge falloff (keep the map ringed by ocean), wobbly so coasts aren't straight
    const wob = 0.035 * noise3(x / 150 + 7.1, y / 150 - 3.3);
    const ex = Math.min(x, W - x) / W + wob, ey = Math.min(y, H - y) / H + wob * 1.5;
    const m = params.edgeMargin ?? 0.12;
    const fx = ex < m ? (1 - ex / m) : 0, fy = ey < m * 1.6 ? (1 - ey / (m * 1.6)) : 0;
    h -= 1.1 * Math.max(fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy));
    elev[i] = h;
  }

  // smoothing (2 passes)
  const tmp = new Float32Array(n);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let k = nStart[i]; k < nStart[i + 1]; k++) { s += elev[nbrs[k]]; c++; }
      tmp[i] = c ? elev[i] * 0.55 + (s / c) * 0.45 : elev[i];
    }
    elev.set(tmp);
  }

  // ---- 4. normalise: sea level at land-fraction quantile ---------------
  const sorted = Float32Array.from(elev).sort();
  const landFrac = params.landFraction ?? 0.4;
  const seaLevel = sorted[Math.floor((1 - landFrac) * (n - 1))];
  const landIdx = [], seaIdx = [];
  for (let i = 0; i < n; i++) (elev[i] > seaLevel ? landIdx : seaIdx).push(i);
  landIdx.sort((a, b) => elev[a] - elev[b]);
  seaIdx.sort((a, b) => elev[a] - elev[b]);
  const out = new Float32Array(n);
  for (let r = 0; r < landIdx.length; r++) {
    const t = (r + 0.5) / landIdx.length;
    out[landIdx[r]] = 0.01 + 0.99 * (1 - Math.sqrt(1 - t)); // mostly lowland, few peaks
  }
  // distance (in cells) from land, for continental shelves
  const landDist = new Float32Array(n).fill(Infinity);
  const lq = [];
  for (const i of landIdx) { landDist[i] = 0; lq.push(i); }
  for (let h = 0; h < lq.length; h++) {
    const c = lq[h];
    for (let k = nStart[c]; k < nStart[c + 1]; k++) {
      const j = nbrs[k];
      if (landDist[j] === Infinity) { landDist[j] = landDist[c] + 1; lq.push(j); }
    }
  }
  for (let r = 0; r < seaIdx.length; r++) {
    const t = (r + 0.5) / seaIdx.length; // 0 = deepest
    const i = seaIdx[r];
    const rankDepth = Math.pow(1 - t, 1.3);
    const shelf = clamp((landDist[i] - 1) / 7, 0, 1);
    out[i] = -0.02 - 0.98 * clamp(0.65 * shelf + 0.35 * rankDepth, 0, 1);
  }

  // volcano candidates: convergent boundaries involving ocean crust, on land
  const volcanoes = [];
  const cand = [];
  for (let i = 0; i < n; i++) {
    const src = bsrc[i];
    if (src < 0 || out[i] <= 0.05) continue;
    const type = boundaryType[src];
    if ((type === 2 || type === 4) && boundaryConv[src] > 0.15 && bdist[i] <= 3) cand.push(i);
    else if (type === 1 && boundaryConv[src] > 0.6 && bdist[i] <= 1 && rng.chance(0.15)) cand.push(i);
  }
  rng.shuffle(cand);
  const maxV = rng.int(8, 18);
  for (const c of cand) {
    if (volcanoes.length >= maxV) break;
    if (volcanoes.every((v) => (px[v] - px[c]) ** 2 + (py[v] - py[c]) ** 2 > 60 * 60)) {
      volcanoes.push(c);
      out[c] = Math.max(out[c], 0.55 + rng.next() * 0.3);
    }
  }

  return { elev: out, plate, plates, tectonic, volcanoes };
}
