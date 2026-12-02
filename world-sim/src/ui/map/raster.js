// Software rasterizer for the terrain: interpolates per-point attributes across
// the Delaunay triangles, which gives smooth coastlines and soft biome blends.
// Also writes a cell-id buffer so map-mode overlays can be recoloured instantly.

const OCEAN_DEEP = [22, 48, 82];
const OCEAN_MID = [38, 78, 118];
const OCEAN_SHALLOW = [86, 140, 166];
const LAKE = [78, 128, 156];
const COAST_LINE = [52, 54, 50];

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) & 255) / 255;
}

/**
 * @param world   generated world
 * @param rd      prepareRenderData() output
 * @param x0,y0,x1,y1  world-space rectangle to render
 * @param outW,outH    output pixel size
 * @returns {{image: ImageData|{data,width,height}, cellId: Int32Array, landMask: Uint8Array}}
 */
export function rasterizeTerrain(world, rd, x0, y0, x1, y1, outW, outH, makeImage) {
  const { mesh } = world;
  const { px, py, tris, nTri, n } = mesh;
  const { L, cr, cg, cb, shade, lake } = rd;
  const img = makeImage ? makeImage(outW, outH) : { data: new Uint8ClampedArray(outW * outH * 4), width: outW, height: outH };
  const data = img.data;
  const cellId = new Int32Array(outW * outH).fill(-1);
  const sx = outW / (x1 - x0), sy = outH / (y1 - y0);
  const pixelsPerUnit = sx;
  const halo = Math.max(2.5, Math.min(10, 4 * Math.sqrt(pixelsPerUnit)));
  const noiseAmp = 7;

  // fill background with deep ocean
  for (let p = 0, q = 0; p < outW * outH; p++, q += 4) {
    data[q] = OCEAN_DEEP[0]; data[q + 1] = OCEAN_DEEP[1]; data[q + 2] = OCEAN_DEEP[2]; data[q + 3] = 255;
  }

  for (let t = 0; t < nTri; t++) {
    const a = tris[3 * t], b = tris[3 * t + 1], c = tris[3 * t + 2];
    const ax = (px[a] - x0) * sx, ay = (py[a] - y0) * sy;
    const bx = (px[b] - x0) * sx, by = (py[b] - y0) * sy;
    const cx = (px[c] - x0) * sx, cy = (py[c] - y0) * sy;
    let minX = Math.floor(Math.min(ax, bx, cx)), maxX = Math.ceil(Math.max(ax, bx, cx));
    let minY = Math.floor(Math.min(ay, by, cy)), maxY = Math.ceil(Math.max(ay, by, cy));
    if (maxX < 0 || maxY < 0 || minX >= outW || minY >= outH) continue;
    if (minX < 0) minX = 0; if (minY < 0) minY = 0;
    if (maxX > outW - 1) maxX = outW - 1; if (maxY > outH - 1) maxY = outH - 1;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const inv = 1 / area;
    const La = L[a], Lb = L[b], Lc = L[c];
    // gradient of L in pixel space (constant per triangle)
    const dLdx = ((Lb - La) * (cy - ay) - (Lc - La) * (by - ay)) * inv;
    const dLdy = ((Lc - La) * (bx - ax) - (Lb - La) * (cx - ax)) * inv;
    const gradL = Math.hypot(dLdx, dLdy) || 1e-6;
    const allWater = La <= 0 && Lb <= 0 && Lc <= 0;
    const realA = a < n, realB = b < n, realC = c < n;

    for (let y = minY; y <= maxY; y++) {
      const pyy = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const pxx = x + 0.5;
        const w0 = ((bx - pxx) * (cy - pyy) - (by - pyy) * (cx - pxx)) * inv;
        const w1 = ((cx - pxx) * (ay - pyy) - (cy - pyy) * (ax - pxx)) * inv;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-5 || w1 < -1e-5 || w2 < -1e-5) continue;
        const lv = w0 * La + w1 * Lb + w2 * Lc;
        const o = (y * outW + x) * 4;
        const dCoast = Math.abs(lv) / gradL; // distance to coastline in pixels
        const nz = (hash2(Math.floor((x / sx) * 3 + x0 * 3), Math.floor((y / sy) * 3 + y0 * 3)) - 0.5) * noiseAmp;
        let r, g, bl;
        if (lv > 0 && !allWater) {
          const s = w0 * shade[a] + w1 * shade[b] + w2 * shade[c];
          r = (w0 * cr[a] + w1 * cr[b] + w2 * cr[c]) * s + nz;
          g = (w0 * cg[a] + w1 * cg[b] + w2 * cg[c]) * s + nz;
          bl = (w0 * cb[a] + w1 * cb[b] + w2 * cb[c]) * s + nz * 0.8;
          // cell id: vertex with the largest weight
          let id = w0 >= w1 && w0 >= w2 ? a : w1 >= w2 ? b : c;
          if (id >= n) id = realA ? a : realB ? b : realC ? c : -1;
          cellId[y * outW + x] = id;
          if (dCoast < 1.6) {
            const k = Math.max(0, Math.min(1, 1.6 - dCoast)) * 0.85;
            r += (COAST_LINE[0] - r) * k; g += (COAST_LINE[1] - g) * k; bl += (COAST_LINE[2] - bl) * k;
          } else if (dCoast < 5) {
            const k = (1 - (dCoast - 1.6) / 3.4) * 0.12;
            r *= 1 - k; g *= 1 - k; bl *= 1 - k;
          }
        } else {
          const lk = w0 * lake[a] + w1 * lake[b] + w2 * lake[c];
          const depth = Math.min(1, -lv / 0.55);
          let c0, c1, tt;
          if (depth < 0.25) { c0 = OCEAN_SHALLOW; c1 = OCEAN_MID; tt = depth / 0.25; } else { c0 = OCEAN_MID; c1 = OCEAN_DEEP; tt = (depth - 0.25) / 0.75; }
          r = c0[0] + (c1[0] - c0[0]) * tt; g = c0[1] + (c1[1] - c0[1]) * tt; bl = c0[2] + (c1[2] - c0[2]) * tt;
          if (lk > 0.3) { r = LAKE[0]; g = LAKE[1]; bl = LAKE[2]; }
          // shallow halo along coasts
          if (!allWater || dCoast < halo) {
            if (dCoast < halo) {
              const k = (1 - dCoast / halo) * 0.35;
              r += (150 - r) * k; g += (196 - g) * k; bl += (206 - bl) * k;
            }
          }
          if (dCoast < 1.6 && (La > 0 || Lb > 0 || Lc > 0)) {
            const k = Math.max(0, Math.min(1, 1.6 - dCoast)) * 0.85;
            r += (COAST_LINE[0] - r) * k; g += (COAST_LINE[1] - g) * k; bl += (COAST_LINE[2] - bl) * k;
          }
          r += nz * 0.4; g += nz * 0.4; bl += nz * 0.5;
        }
        data[o] = r; data[o + 1] = g; data[o + 2] = bl; data[o + 3] = 255;
      }
    }
  }
  return { image: img, cellId, width: outW, height: outH, x0, y0, x1, y1 };
}

/**
 * Colour an overlay image from a cell-id buffer.
 * cellColor: Uint8ClampedArray(n*4) RGBA per cell (alpha 0 = transparent)
 */
export function paintOverlay(raster, cellColor, target) {
  const { cellId, width, height } = raster;
  const out = target.data;
  const N = width * height;
  for (let p = 0, q = 0; p < N; p++, q += 4) {
    const id = cellId[p];
    if (id < 0) { out[q + 3] = 0; continue; }
    const k = id * 4;
    out[q] = cellColor[k]; out[q + 1] = cellColor[k + 1]; out[q + 2] = cellColor[k + 2]; out[q + 3] = cellColor[k + 3];
  }
}
