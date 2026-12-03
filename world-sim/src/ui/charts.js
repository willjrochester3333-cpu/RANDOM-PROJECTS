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

/**
 * "Histomap": each great power is a coloured stream whose thickness is its share of the
 * world's people; streams swell, shrink and vanish through time. Returns a hit-test function.
 */
export function histomap(canvas, st, opts = {}) {
  const field = opts.field || 'top';
  const entity = opts.entity || ((id) => st.nations[id]);
  const { ctx, w, h } = setupCanvas(canvas);
  const ink = css('--ink-2', '#555');
  const bg = css('--surface-2', '#eee');
  ctx.clearRect(0, 0, w, h);
  const stats = st.history.stats.filter((r) => Array.isArray(r[field]) && r[field].length);
  if (stats.length < 3) { ctx.fillStyle = ink; ctx.font = '12px Inter, sans-serif'; ctx.fillText('History is too young for this chart yet', 10, h / 2); return () => null; }
  const top = 16, bottom = h - 4, H = bottom - top;
  const cols = Math.min(stats.length, Math.max(40, Math.floor(w / 2)));
  const samples = [];
  for (let i = 0; i < cols; i++) samples.push(stats[Math.round((i * (stats.length - 1)) / (cols - 1))]);
  const y0 = samples[0].y, y1 = samples[samples.length - 1].y;
  const xOf = (i) => (i / (cols - 1)) * w;
  // stable vertical order: by when each nation first appears
  const firstSeen = new Map();
  samples.forEach((s, i) => s[field].forEach(([id]) => { if (!firstSeen.has(id)) firstSeen.set(id, i); }));
  const order = [...firstSeen.keys()].sort((a, b) => firstSeen.get(a) - firstSeen.get(b) || a - b);
  // per column: share of each nation (others = rest)
  const tops = order.map(() => new Float32Array(cols));
  const bots = order.map(() => new Float32Array(cols));
  const othersTop = new Float32Array(cols);
  samples.forEach((s, i) => {
    const total = Math.max(1, s[field].reduce((a, t) => a + t[1], 0));
    const share = new Map(s[field].map(([id, pop]) => [id, pop / total]));
    let yy = top;
    order.forEach((id, k) => {
      const t = (share.get(id) || 0) * H;
      tops[k][i] = yy; bots[k][i] = yy + t; yy += t;
    });
    othersTop[i] = yy;
  });
  // background (everyone else: small realms and tribes)
  ctx.fillStyle = bg;
  ctx.fillRect(0, top, w, H);
  ctx.fillStyle = css('--ink-3', '#999');
  ctx.globalAlpha = 0.18;
  ctx.beginPath();
  for (let i = 0; i < cols; i++) ctx.lineTo(xOf(i), othersTop[i]);
  ctx.lineTo(w, bottom); ctx.lineTo(0, bottom); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  // streams
  order.forEach((id, k) => {
    const n = entity(id);
    const col = n ? n.color : [150, 150, 150];
    ctx.beginPath();
    for (let i = 0; i < cols; i++) ctx.lineTo(xOf(i), tops[k][i]);
    for (let i = cols - 1; i >= 0; i--) ctx.lineTo(xOf(i), bots[k][i]);
    ctx.closePath();
    ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  });
  // labels at each stream's thickest point
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const placed = [];
  order.forEach((id, k) => {
    const n = entity(id);
    if (!n) return;
    let best = -1, bt = 0;
    for (let i = 0; i < cols; i++) { const t = bots[k][i] - tops[k][i]; if (t > bt) { bt = t; best = i; } }
    if (bt < 11) return;
    const name = (opts.shortName ? opts.shortName(n.name) : n.name).toUpperCase();
    const fs = Math.min(opts.big ? 18 : 12, Math.max(8, bt * 0.5));
    ctx.font = `600 ${fs}px Cinzel, Georgia, serif`;
    const tw = ctx.measureText(name).width;
    const x = Math.min(w - tw / 2 - 3, Math.max(tw / 2 + 3, xOf(best)));
    const y = (tops[k][best] + bots[k][best]) / 2;
    if (placed.some((p) => Math.abs(p.x - x) < (p.w + tw) / 2 && Math.abs(p.y - y) < fs)) return;
    placed.push({ x, y, w: tw });
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.strokeText(name, x, y);
    ctx.fillStyle = '#fff'; ctx.fillText(name, x, y);
  });
  // era ticks along the top
  ctx.font = '10px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  for (const e of st.eraHistory) {
    const yr = Math.floor(e.tick / 12) + 1;
    if (yr < y0 || yr > y1) continue;
    const x = ((yr - y0) / Math.max(1, y1 - y0)) * w;
    ctx.fillStyle = ERAS[e.era].color;
    ctx.fillRect(x, 0, 2, top - 2);
    ctx.fillStyle = ink;
    if (x < w - 40) ctx.fillText(ERAS[e.era].short, x + 4, 1);
  }
  // hit test: which nation is under (px, py)?
  return (px, py) => {
    const i = Math.round((px / w) * (cols - 1));
    if (i < 0 || i >= cols) return null;
    for (let k = 0; k < order.length; k++) if (py >= tops[k][i] && py <= bots[k][i] && bots[k][i] - tops[k][i] > 0.5) return { id: order[k], year: samples[i].y };
    return null;
  };
}
