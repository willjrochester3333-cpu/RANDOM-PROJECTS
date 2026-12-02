// Irregular cell mesh: jittered points -> Delaunay triangulation -> dual polygons.
// Cells are "barycentric dual" polygons (vertices = triangle centroids), which gives
// round, natural-looking cells. A frame of extra points around the map keeps every
// real cell closed.
import Delaunator from 'delaunator';

const nextHE = (e) => (e % 3 === 2 ? e - 2 : e + 1);

export function buildMesh(rng, W, H, nCellsTarget) {
  const spacing = Math.sqrt((W * H) / nCellsTarget);
  const cols = Math.max(4, Math.round(W / spacing));
  const rows = Math.max(4, Math.round(H / spacing));
  const sx = W / cols, sy = H / rows;
  const pts = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      pts.push((c + 0.5 + (rng.next() - 0.5) * 0.9) * sx, (r + 0.5 + (rng.next() - 0.5) * 0.9) * sy);
    }
  }
  const n = pts.length / 2;
  const pad = Math.max(sx, sy);
  for (let c = -1; c <= cols; c++) {
    pts.push((c + 0.5) * sx, -pad);
    pts.push((c + 0.5) * sx, H + pad);
  }
  for (let r = 0; r < rows; r++) {
    pts.push(-pad, (r + 0.5) * sy);
    pts.push(W + pad, (r + 0.5) * sy);
  }
  pts.push(-2 * pad, -2 * pad, W + 2 * pad, -2 * pad, -2 * pad, H + 2 * pad, W + 2 * pad, H + 2 * pad);
  const nAll = pts.length / 2;
  const coords = Float64Array.from(pts);
  const del = new Delaunator(coords);
  const tris = del.triangles;
  const half = del.halfedges;
  const nTri = tris.length / 3;

  const px = new Float32Array(nAll), py = new Float32Array(nAll);
  for (let i = 0; i < nAll; i++) { px[i] = coords[2 * i]; py[i] = coords[2 * i + 1]; }

  // Triangle centroids (polygon vertices)
  const tx = new Float32Array(nTri), ty = new Float32Array(nTri);
  for (let t = 0; t < nTri; t++) {
    const a = tris[3 * t], b = tris[3 * t + 1], c = tris[3 * t + 2];
    tx[t] = (px[a] + px[b] + px[c]) / 3;
    ty[t] = (py[a] + py[b] + py[c]) / 3;
  }

  // incoming half-edge index per point (prefer hull edges)
  const inc = new Int32Array(nAll).fill(-1);
  for (let e = 0; e < tris.length; e++) {
    const p = tris[nextHE(e)];
    if (inc[p] === -1 || half[e] === -1) inc[p] = e;
  }

  // Walk the fan around each real cell.
  // polyTri[k] = triangle id of polygon vertex k
  // nbrAll[k]   = neighbour separated from the cell by segment (polyTri[k-1], polyTri[k])
  const start = new Int32Array(n + 1);
  const polyTri = [];
  const nbrAll = [];
  for (let i = 0; i < n; i++) {
    start[i] = polyTri.length;
    const e0 = inc[i];
    let e = e0;
    let guard = 0;
    do {
      polyTri.push((e / 3) | 0);
      nbrAll.push(tris[e]);
      const out = nextHE(e);
      e = half[out];
      if (++guard > 64) break;
    } while (e !== -1 && e !== e0);
  }
  start[n] = polyTri.length;

  // Real-neighbour CSR (excludes frame points)
  const nStart = new Int32Array(n + 1);
  const nbrs = [];
  for (let i = 0; i < n; i++) {
    nStart[i] = nbrs.length;
    for (let k = start[i]; k < start[i + 1]; k++) if (nbrAll[k] < n) nbrs.push(nbrAll[k]);
  }
  nStart[n] = nbrs.length;

  // Cell area (shoelace on polygon)
  const area = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const a0 = start[i], a1 = start[i + 1];
    for (let k = a0; k < a1; k++) {
      const t1 = polyTri[k], t2 = polyTri[k + 1 < a1 ? k + 1 : a0];
      s += tx[t1] * ty[t2] - tx[t2] * ty[t1];
    }
    area[i] = Math.abs(s) / 2;
  }

  return {
    W, H, n, nAll, nTri, spacing,
    px, py, tx, ty,
    tris, half,
    polyStart: start,
    polyTri: Int32Array.from(polyTri),
    nbrAll: Int32Array.from(nbrAll),
    nStart,
    nbrs: Int32Array.from(nbrs),
    area,
  };
}

/** iterate real neighbours of cell i */
export function forNeighbors(mesh, i, fn) {
  const { nStart, nbrs } = mesh;
  for (let k = nStart[i], e = nStart[i + 1]; k < e; k++) fn(nbrs[k]);
}

/** Find the cell containing (x,y) using a coarse grid of cell indices (built lazily). */
export function buildCellLocator(mesh) {
  const { W, H, n, px, py, spacing } = mesh;
  const gs = spacing * 2;
  const gw = Math.ceil(W / gs) + 1, gh = Math.ceil(H / gs) + 1;
  const buckets = Array.from({ length: gw * gh }, () => []);
  for (let i = 0; i < n; i++) {
    const gx = Math.min(gw - 1, Math.max(0, Math.floor(px[i] / gs)));
    const gy = Math.min(gh - 1, Math.max(0, Math.floor(py[i] / gs)));
    buckets[gy * gw + gx].push(i);
  }
  return function find(x, y) {
    const gx = Math.floor(x / gs), gy = Math.floor(y / gs);
    let best = -1, bd = Infinity;
    for (let r = 1; r <= 3 && best === -1; r++) {
      for (let yy = gy - r; yy <= gy + r; yy++) {
        if (yy < 0 || yy >= gh) continue;
        for (let xx = gx - r; xx <= gx + r; xx++) {
          if (xx < 0 || xx >= gw) continue;
          for (const i of buckets[yy * gw + xx]) {
            const d = (px[i] - x) ** 2 + (py[i] - y) ** 2;
            if (d < bd) { bd = d; best = i; }
          }
        }
      }
    }
    return best;
  };
}
