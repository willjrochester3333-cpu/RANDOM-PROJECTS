// Precomputed, render-only data derived from the static world geometry.
import { BIOMES, BIOME } from '../../world/biomes.js';
import { clamp, mixRgb } from '../../core/util.js';
import { RNG } from '../../core/rng.js';
import { makeLanguage, makeWord } from '../../lang/language.js';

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
  // water points take the colour of the neighbouring land, so shores don't blend towards black
  for (let i = 0; i < n; i++) {
    if (L[i] > 0) continue;
    let sr = 0, sg = 0, sb = 0, w = 0;
    for (let k = nStart[i]; k < nStart[i + 1]; k++) {
      const j = nbrs[k];
      if (L[j] > 0) { sr += cr[j]; sg += cg[j]; sb += cb[j]; w++; }
    }
    if (w) { cr[i] = sr / w * 0.9; cg[i] = sg / w * 0.9; cb[i] = sb / w * 0.9; shade[i] = 0.92; }
  }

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

  // ---- atlas glyphs: mountains and forests --------------------------------
  const mountains = [], forests = [];
  for (let i = 0; i < n; i++) {
    const b = biome[i];
    const h = ((i * 2654435761) >>> 0) / 4294967296;
    if (b === BIOME.mountain || b === BIOME.alpine) mountains.push({ x: px[i] + (h - 0.5) * 3, y: py[i], s: 0.75 + elev[i] * 0.6, snow: b === BIOME.alpine, h });
    else if ((b === BIOME.forest || b === BIOME.taiga || b === BIOME.jungle || b === BIOME.wetforest || b === BIOME.dryforest) && h < 0.6) forests.push({ x: px[i] + (h - 0.3) * 6, y: py[i] + (h - 0.3) * 4, conifer: b === BIOME.taiga, h });
  }
  mountains.sort((a, b) => a.y - b.y);
  forests.sort((a, b) => a.y - b.y);

  return { L, cr, cg, cb, shade, lake, polys, rivers, mountains, forests, seas: nameSeas(world), geo: nameFeatures(world) };
}

/** Find the great bodies of water and give them names (deterministic from the seed). */
function nameSeas(world) {
  const { mesh, terrain } = world;
  const { n, px, py, nStart, nbrs } = mesh;
  const elev = terrain.elev;
  const dist = new Float32Array(n).fill(-1);
  const q = [];
  for (let i = 0; i < n; i++) if (elev[i] > 0) { dist[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    for (let k = nStart[c]; k < nStart[c + 1]; k++) { const j = nbrs[k]; if (dist[j] < 0) { dist[j] = dist[c] + 1; q.push(j); } }
  }
  const rng = new RNG('seas:' + world.seed);
  const lang = makeLanguage(rng);
  const seeds = [];
  const cand = [];
  // prefer open water that is surrounded by land on several sides (seas between continents) over the empty rim
  for (let i = 0; i < n; i++) if (elev[i] <= 0 && dist[i] >= 3 && px[i] > 170 && px[i] < world.W - 170 && py[i] > 110 && py[i] < world.H - 110) cand.push(i);
  const centre = (i) => 1 - Math.hypot((px[i] - world.W / 2) / world.W, (py[i] - world.H / 2) / world.H);
  cand.sort((a, b) => dist[b] * centre(b) - dist[a] * centre(a));
  for (const c of cand) {
    if (seeds.length >= 5) break;
    if (seeds.every((s) => Math.hypot(px[s] - px[c], py[s] - py[c]) > 480)) seeds.push(c);
  }
  return seeds.map((c, k) => {
    const d = dist[c];
    const word = makeWord(lang, rng, 2, 3);
    const kind = d >= 9 ? 'ocean' : d >= 5 ? 'sea' : 'gulf';
    const forms = kind === 'ocean' ? [`The ${word} Ocean`, `The Great ${word} Ocean`] : kind === 'sea' ? [`The ${word} Sea`, `The Sea of ${word}`] : [`Gulf of ${word}`, `Bay of ${word}`];
    return { x: px[c], y: py[c], name: rng.pick(forms), size: kind === 'ocean' ? 22 : kind === 'sea' ? 16 : 12, kind };
  });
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

/** Name the great natural features: mountain ranges, deserts, forests, lakes (deterministic). */
function nameFeatures(world) {
  const { mesh, biome, hydro } = world;
  const { n, px, py, nStart, nbrs } = mesh;
  const rng = new RNG('features:' + world.seed);
  const lang = makeLanguage(rng);
  const kinds = [
    { kind: 'mountains', test: (b) => b === BIOME.mountain || b === BIOME.alpine, min: 14, forms: (w) => [`The ${w} Mountains`, `The ${w} Range`, `The ${w} Peaks`] },
    { kind: 'desert', test: (b) => b === BIOME.desert || b === BIOME.colddesert, min: 22, forms: (w) => [`The ${w} Desert`, `The ${w} Wastes`, `The Sands of ${w}`] },
    { kind: 'forest', test: (b) => b === BIOME.forest || b === BIOME.taiga || b === BIOME.jungle || b === BIOME.wetforest, min: 20, forms: (w) => [`The ${w} Forest`, `The ${w} Woods`, `The ${w} Wildwood`] },
    { kind: 'steppe', test: (b) => b === BIOME.steppe, min: 22, forms: (w) => [`The ${w} Steppe`, `The ${w} Plains`] },
    { kind: 'lake', test: (b, i) => hydro.isLake[i] === 1, min: 4, forms: (w) => [`Lake ${w}`] },
  ];
  const seen = new Uint8Array(n);
  const out = [];
  for (const K of kinds) {
    seen.fill(0);
    for (let i = 0; i < n; i++) {
      if (seen[i] || !K.test(biome[i], i)) continue;
      const comp = [i];
      seen[i] = 1;
      for (let h = 0; h < comp.length; h++) {
        const c = comp[h];
        for (let k = nStart[c]; k < nStart[c + 1]; k++) { const j = nbrs[k]; if (!seen[j] && K.test(biome[j], j)) { seen[j] = 1; comp.push(j); } }
      }
      if (comp.length < K.min) continue;
      let sx = 0, sy = 0;
      for (const c of comp) { sx += px[c]; sy += py[c]; }
      const cx = sx / comp.length, cy = sy / comp.length;
      let sxx = 0, syy = 0, sxy = 0;
      for (const c of comp) { const dx = px[c] - cx, dy = py[c] - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
      const ang = Math.max(-0.6, Math.min(0.6, 0.5 * Math.atan2(2 * sxy, sxx - syy)));
      // put the label on the feature cell nearest the centre
      let best = comp[0], bd = Infinity;
      for (const c of comp) { const d = (px[c] - cx) ** 2 + (py[c] - cy) ** 2; if (d < bd) { bd = d; best = c; } }
      const word = makeWord(lang, rng, 2, 3);
      const forms = K.forms(word);
      out.push({ kind: K.kind, name: forms[Math.floor(rng.next() * forms.length)], x: px[best], y: py[best], ang: K.kind === 'lake' ? 0 : ang, size: Math.min(20, 7 + Math.sqrt(comp.length) * 1.1), cells: comp.length });
    }
  }
  out.sort((a, b) => b.cells - a.cells);
  return out;
}
