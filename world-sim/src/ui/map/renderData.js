// Precomputed, render-only data derived from the static world geometry.
import { BIOMES, BIOME } from '../../world/biomes.js';
import { clamp, mixRgb } from '../../core/util.js';

export function prepareRenderData(world) {
  const { mesh, terrain, hydro, biome } = world;
  const { n, nAll, px, py, tx, ty, nStart, nbrs } = mesh;
  const elev = terrain.elev;

  // ---- per-point attributes for the raster ----------------------------
  // landness: >0 land, <0 water (lakes slightly negative)
  const L = new Float32Array(nAll);
  const cr = new Uint8ClampedArray(nAll), cg = new Uint8ClampedArray(nAll), cb = new Uint8ClampedArray(nAll);
  const shade = new Float32Array(nAll);
  const lake = new Float32Array(nAll);
  const highland = [150, 136, 112];
  const rock = [128, 122, 116];
  for (let i = 0; i < nAll; i++) {
    if (i >= n) { L[i] = -0.6; shade[i] = 1; continue; }
    const e = elev[i];
    if (hydro.isLake[i]) { L[i] = -0.06; lake[i] = 1; shade[i] = 1; continue; }
    L[i] = e;
    if (e <= 0) { shade[i] = 1; continue; }
    const b = BIOMES[biome[i]];
    let c = b.color;
    if (biome[i] !== BIOME.alpine && biome[i] !== BIOME.ice) {
      if (e > 0.52) c = mixRgb(c, highland, clamp((e - 0.52) / 0.3, 0, 0.7));
      if (e > 0.66 && biome[i] === BIOME.mountain) c = mixRgb(c, rock, clamp((e - 0.66) / 0.2, 0, 0.7));
    }
    cr[i] = c[0]; cg[i] = c[1]; cb[i] = c[2];
  }
  // smooth land colours a little so biome edges blend
  const r2 = new Float32Array(n), g2 = new Float32Array(n), b2 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (L[i] <= 0) continue;
    let sr = cr[i] * 2, sg = cg[i] * 2, sb = cb[i] * 2, w = 2;
    for (let k = nStart[i]; k < nStart[i + 1]; k++) {
      const j = nbrs[k];
      if (L[j] > 0) { sr += cr[j]; sg += cg[j]; sb += cb[j]; w++; }
    }
    r2[i] = sr / w; g2[i] = sg / w; b2[i] = sb / w;
  }
  for (let i = 0; i < n; i++) if (L[i] > 0) { cr[i] = r2[i]; cg[i] = g2[i]; cb[i] = b2[i]; }

  // hillshade from neighbour gradient (light from north-west)
  const lx = -0.6, ly = -0.6, lz = 0.53;
  const flat = lz;
  const meters = world.climate.meters;
  for (let i = 0; i < n; i++) {
    if (L[i] <= 0) continue;
    let gx = 0, gy = 0, w = 0;
    for (let k = nStart[i]; k < nStart[i + 1]; k++) {
      const j = nbrs[k];
      const dx = px[j] - px[i], dy = py[j] - py[i];
      const d2 = dx * dx + dy * dy;
      const hj = Math.max(0, meters[j]);
      const dh = (hj - meters[i]) / 1000;
      gx += (dh * dx) / d2; gy += (dh * dy) / d2; w++;
    }
    const k = 9.0 * mesh.spacing / Math.max(1, w);
    const nx = -gx * k, ny = -gy * k, nz = 1;
    const nl = Math.hypot(nx, ny, nz);
    const s = (nx * lx + ny * ly + nz * lz) / nl;
    shade[i] = clamp(1 + (s - flat) * 0.9, 0.68, 1.25);
  }

  // ---- cell -> triangles fan for polygons with edge midpoints ------------
  // poly for cell i: for each fan step k: centroid(T_k), then midpoint of edge (i, nbr_{k+1})
  const { polyStart, polyTri, nbrAll } = mesh;
  const polys = new Array(n);
  for (let i = 0; i < n; i++) {
    const a0 = polyStart[i], a1 = polyStart[i + 1];
    const m = a1 - a0;
    const pts = new Float32Array(m * 4);
    for (let k = 0; k < m; k++) {
      const t = polyTri[a0 + k];
      pts[4 * k] = tx[t];
      pts[4 * k + 1] = ty[t];
      const nb = nbrAll[a0 + ((k + 1) % m)];
      pts[4 * k + 2] = (px[i] + px[nb]) / 2;
      pts[4 * k + 3] = (py[i] + py[nb]) / 2;
    }
    polys[i] = pts;
  }

  // ---- river polylines ---------------------------------------------------
  const rivers = buildRivers(world);

  return { L, cr, cg, cb, shade, lake, polys, rivers };
}

function buildRivers(world) {
  const { mesh, hydro, terrain } = world;
  const { n, px, py } = mesh;
  const { isRiver, downhill, flux, isLake } = hydro;
  const upCount = new Int32Array(n);
  for (let i = 0; i < n; i++) if (isRiver[i] && downhill[i] >= 0 && isRiver[downhill[i]]) upCount[downhill[i]]++;
  const visited = new Uint8Array(n);
  const lines = [];
  const thresh = hydro.riverThresh;
  for (let i = 0; i < n; i++) {
    if (!isRiver[i] || upCount[i] > 0) continue;
    // source: follow downstream
    const pts = [];
    let c = i;
    let guard = 0;
    while (c >= 0 && guard++ < 5000) {
      const w = Math.min(4.2, 0.55 + Math.sqrt(flux[c] / thresh) * 0.42);
      pts.push(px[c], py[c], w);
      if (visited[c]) break; // joined an existing river
      visited[c] = 1;
      const d = downhill[c];
      if (d < 0) break;
      if (terrain.elev[d] <= 0 || isLake[d]) {
        // end at the shore
        pts.push((px[c] + px[d]) / 2, (py[c] + py[d]) / 2, w);
        break;
      }
      if (!isRiver[d]) { pts.push(px[d], py[d], w); break; }
      c = d;
    }
    if (pts.length >= 6) lines.push(Float32Array.from(pts));
  }
  // also connect rivers draining *out of* lakes
  return lines;
}
