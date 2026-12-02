// Small canvas charts for the statistics panel.
import { fmtPop } from '../core/util.js';
import { ERAS } from '../sim/data.js';

function setupCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const r = canvas.getBoundingClientRect();
  const w = Math.max(100, r.width), h = Math.max(60, r.height);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function css(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/**
 * Line chart.
 * series: [{ values: [[x,y]...], color, label, fill }]
 */
export function lineChart(canvas, series, opts = {}) {
  const { ctx, w, h } = setupCanvas(canvas);
  const pad = { l: 44, r: 10, t: 10, b: 20 };
  const ink = css('--ink-2', '#555');
  const grid = css('--rule', '#ddd');
  ctx.clearRect(0, 0, w, h);
  let x0 = Infinity, x1 = -Infinity, y1 = -Infinity, y0 = opts.log ? Infinity : (opts.yMin ?? 0);
  for (const s of series) for (const [x, y] of s.values) { if (y == null) continue; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y > y1) y1 = y; if (y < y0) y0 = y; }
  if (opts.log) y0 = Math.max(1, y0 * 0.8);
  if (!isFinite(y1)) y1 = y0 + 1;
  if (!isFinite(x0) || x1 <= x0) { ctx.fillStyle = ink; ctx.font = '12px Inter, sans-serif'; ctx.fillText('Not enough history yet', pad.l, h / 2); return; }
  if (y1 <= y0) y1 = y0 + 1;
  const log = opts.log && y0 > 0;
  const ty = (y) => (log ? Math.log10(Math.max(y, 1)) : y);
  const Y0 = ty(Math.max(y0, log ? 1 : y0)), Y1 = ty(y1) * 1.02;
  const sx = (x) => pad.l + ((x - x0) / (x1 - x0)) * (w - pad.l - pad.r);
  const sy = (y) => h - pad.b - ((ty(y) - Y0) / (Y1 - Y0 || 1)) * (h - pad.t - pad.b);
  // era bands
  if (opts.eras) {
    for (let i = 0; i < opts.eras.length; i++) {
      const e = opts.eras[i];
      const ex0 = Math.max(x0, e.y), ex1 = Math.min(x1, i + 1 < opts.eras.length ? opts.eras[i + 1].y : x1);
      if (ex1 <= ex0) continue;
      ctx.fillStyle = ERAS[e.era].color + '22';
      ctx.fillRect(sx(ex0), pad.t, sx(ex1) - sx(ex0), h - pad.t - pad.b);
    }
  }
  // grid
  ctx.strokeStyle = grid; ctx.lineWidth = 1;
  ctx.fillStyle = ink; ctx.font = '10px Inter, system-ui, sans-serif';
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let i = 0; i <= 3; i++) {
    const Yv = Y0 + ((Y1 - Y0) * i) / 3;
    const yv = log ? Math.pow(10, Yv) : Yv;
    const yy = h - pad.b - (i / 3) * (h - pad.t - pad.b);
    ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(w - pad.r, yy); ctx.stroke();
    ctx.fillText(opts.fmt ? opts.fmt(yv) : fmtPop(yv), pad.l - 4, yy);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let i = 0; i <= 4; i++) {
    const xv = x0 + ((x1 - x0) * i) / 4;
    ctx.fillText('Y' + Math.round(xv), sx(xv), h - pad.b + 4);
  }
  for (const s of series) {
    if (!s.values.length) continue;
    if (s.values.some((v) => v[1] == null)) {
      // gappy series: draw segments only
      ctx.beginPath();
      let pen = false;
      for (const [x, y] of s.values) {
        if (y == null) { pen = false; continue; }
        if (pen) ctx.lineTo(sx(x), sy(y)); else ctx.moveTo(sx(x), sy(y));
        pen = true;
      }
      ctx.strokeStyle = s.color; ctx.lineWidth = s.width || 1.8; ctx.stroke();
      continue;
    }
    ctx.beginPath();
    s.values.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
    if (s.fill) {
      ctx.lineTo(sx(s.values[s.values.length - 1][0]), h - pad.b);
      ctx.lineTo(sx(s.values[0][0]), h - pad.b);
      ctx.closePath();
      ctx.fillStyle = s.fill;
      ctx.fill();
      ctx.beginPath();
      s.values.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
    }
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width || 1.8;
    ctx.stroke();
  }
}

/** Thinned [x,y] series from yearly stats (at most ~maxPts points). */
export function seriesFrom(stats, fn, maxPts = 400) {
  const step = Math.max(1, Math.ceil(stats.length / maxPts));
  const out = [];
  for (let i = 0; i < stats.length; i += step) out.push([stats[i].y, fn(stats[i])]);
  if (stats.length && (stats.length - 1) % step) out.push([stats[stats.length - 1].y, fn(stats[stats.length - 1])]);
  return out;
}
