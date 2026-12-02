// Climate: latitude, temperature (with altitude lapse), prevailing winds and
// rainfall (moisture carried from the oceans, orographic rain, rain shadows).
import { makeSimplex2, fbm } from '../core/noise.js';
import { clamp } from '../core/util.js';

export const elevToMeters = (e) => (e <= 0 ? e * 5000 : Math.pow(e, 1.8) * 5500);

/** Prevailing wind direction (unit vector, map coords: +x east, +y south) */
export function windAt(lat) {
  const a = Math.abs(lat);
  const towardEquatorY = lat >= 0 ? 1 : -1; // north hemisphere: equator is +y
  if (a < 30) return norm(-1, 0.35 * towardEquatorY); // trade winds (easterlies)
  if (a < 60) return norm(1, -0.25 * towardEquatorY); // westerlies
  return norm(-1, 0.3 * towardEquatorY); // polar easterlies
}
function norm(x, y) { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }

export function generateClimate(mesh, terrain, rng, params) {
  const { n, px, py, H, nStart, nbrs } = mesh;
  const elev = terrain.elev;
  const noise = makeSimplex2(rng);
  const latTop = params.latTop ?? rng.range(60, 76);
  const latBottom = params.latBottom ?? -rng.range(44, 72);

  const lat = new Float32Array(n);
  const temp = new Float32Array(n);
  const meters = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    lat[i] = latTop + (latBottom - latTop) * (py[i] / H);
    meters[i] = elevToMeters(elev[i]);
    const a = Math.abs(lat[i]) / 90;
    let t = 28 - 55 * Math.pow(a, 1.6);
    if (elev[i] > 0) t -= (meters[i] / 1000) * 6.0;
    else t += 1.5; // oceans slightly milder
    t += 2.2 * fbm(noise, px[i] / 300, py[i] / 300, 3);
    temp[i] = t;
  }

  // ---- moisture transport --------------------------------------------
  const wind = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const w = windAt(lat[i]);
    wind[2 * i] = w[0]; wind[2 * i + 1] = w[1];
  }
  const carried = new Float32Array(n);
  const rain = new Float32Array(n);
  for (let i = 0; i < n; i++) if (elev[i] <= 0) carried[i] = clamp(0.35 + temp[i] / 32, 0.15, 1.25);

  const byX = [...Array(n).keys()].filter((i) => elev[i] > 0).sort((a, b) => px[a] - px[b]);
  const byXr = byX.slice().reverse();
  for (let pass = 0; pass < 8; pass++) {
    const order = pass % 2 === 0 ? byX : byXr;
    for (const i of order) {
      const wx = wind[2 * i], wy = wind[2 * i + 1];
      let sum = 0, wsum = 0, upElev = 0;
      for (let k = nStart[i]; k < nStart[i + 1]; k++) {
        const j = nbrs[k];
        const dx = px[i] - px[j], dy = py[i] - py[j];
        const d = (dx * wx + dy * wy) / (Math.hypot(dx, dy) || 1);
        if (d > 0.15) {
          sum += d * carried[j];
          upElev += d * Math.max(0, meters[j]);
          wsum += d;
        }
      }
      if (wsum <= 0) continue;
      const mIn = sum / wsum;
      const rise = Math.max(0, meters[i] - upElev / wsum);
      const rate = clamp(0.065 + (rise / 1000) * 0.3 + (temp[i] > 22 ? 0.03 : 0), 0, 0.7);
      const r = mIn * rate;
      rain[i] = r;
      carried[i] = Math.max(0, mIn - r * 0.42); // part of the rain re-evaporates (recycling)
    }
  }

  const precip = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.abs(lat[i]);
    let lf = 0.75 + 0.9 * Math.exp(-((lat[i] / 11) ** 2)) - 0.4 * Math.exp(-(((a - 26) / 8) ** 2)) + 0.3 * Math.exp(-(((a - 55) / 12) ** 2));
    lf *= 1 - 0.6 * clamp((a - 62) / 22, 0, 1);
    const nz = 1 + 0.25 * fbm(noise, px[i] / 220 + 50, py[i] / 220 - 20, 3);
    if (elev[i] > 0) {
      precip[i] = clamp(rain[i] * 16500 * lf * nz + (temp[i] > 18 ? (temp[i] - 18) * 15 : 0), 20, 4500);
    } else {
      precip[i] = clamp(900 * lf * nz, 50, 3500);
    }
  }

  return { lat, temp, precip, meters, latTop, latBottom };
}
