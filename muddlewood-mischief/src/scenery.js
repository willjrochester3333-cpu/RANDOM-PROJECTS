'use strict';
// Backgrounds & scenery for Muddlewood Forest. Scene space is 1000 x 1000 (the trimmed page);
// everything that touches an edge is drawn out to -60 / 1060 so it fills the bleed.
const {
  OUT, getLW, setLW, path, ell, circ, rect, line, g, tube, clipTo, blob, star, sparkle, eye, mix, darken, lighten, n, rng,
  wobblyCircle, smoothPath, uid,
} = require('./lib');

const CANOPY = ['#5cbf4a', '#35ad6a', '#2ec4a6', '#ff8fc1', '#ffa94d', '#a27ff0', '#ffd84d', '#7ed957', '#ff6f6f'];
const TRUNK = '#8b5a3c';
const GRASS = '#7fcf68';

function withLW(w, fn) { const o = setLW(w); const r = fn(); setLW(o); return r; }

// ---------------------------------------------------------------- sky
const SKIES = {
  day: ['#74c3ff', '#d9f1ff'],
  morning: ['#ffc9a0', '#fff1d6'],
  night: ['#0f1748', '#33479b'],
  dusk: ['#4b3f9e', '#ff9db0'],
  party: ['#86d3ff', '#fff2c6'],
};
function sky(kind = 'day') {
  const [a, b] = SKIES[kind] || SKIES.day;
  const id = uid('sky');
  return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><rect x="-60" y="-60" width="1120" height="1120" fill="url(#${id})"/>`;
}

function sun(x, y, r = 60, face = true) {
  const lw = getLW();
  let s = '';
  const rays = 12;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    const a1 = a - 0.13, a2 = a + 0.13;
    const r1 = r * 1.18, r2 = r * (i % 2 ? 1.55 : 1.75);
    s += path(`M ${n(x + r1 * Math.cos(a1))},${n(y + r1 * Math.sin(a1))} L ${n(x + r2 * Math.cos(a))},${n(y + r2 * Math.sin(a))} L ${n(x + r1 * Math.cos(a2))},${n(y + r1 * Math.sin(a2))} Z`, '#ffc93c', { sw: lw * 0.7 });
  }
  s += circ(x, y, r, '#ffde59', { sw: lw * 0.9 });
  s += circ(x - r * 0.25, y - r * 0.3, r * 0.42, '#ffe98a', { stroke: false });
  if (face) {
    s += line(`M ${n(x - r * 0.45)},${n(y - r * 0.05)} q ${n(r * 0.15)},${n(-r * 0.2)} ${n(r * 0.3)},0`, OUT, lw * 0.8);
    s += line(`M ${n(x + r * 0.15)},${n(y - r * 0.05)} q ${n(r * 0.15)},${n(-r * 0.2)} ${n(r * 0.3)},0`, OUT, lw * 0.8);
    s += line(`M ${n(x - r * 0.3)},${n(y + r * 0.25)} Q ${n(x)},${n(y + r * 0.55)} ${n(x + r * 0.3)},${n(y + r * 0.25)}`, OUT, lw * 0.8);
    s += ell(x - r * 0.55, y + r * 0.22, r * 0.14, r * 0.09, '#ffab76', { stroke: false }) + ell(x + r * 0.55, y + r * 0.22, r * 0.14, r * 0.09, '#ffab76', { stroke: false });
  }
  return s;
}

function cloud(x, y, s = 1, col = '#ffffff', stroke = '#9cc6ea') {
  const c = [[0, 0, 38], [38, -18, 46], [82, -4, 40], [118, 8, 30], [-34, 10, 28], [44, 16, 36], [82, 18, 30]];
  return blob(c.map(([cx, cy, r]) => ({ cx: x + cx * s, cy: y + cy * s, r: r * s })), col, { stroke, sw: getLW() * 0.7 });
}

// ---------------------------------------------------------------- land
function hills(y, color, amp = 40, seed = 1, stroke = null, bumps = 4) {
  const R = rng(seed);
  const pts = [];
  const N = bumps * 2 + 1;
  for (let i = 0; i <= N; i++) {
    const x = -80 + (i / N) * 1160;
    pts.push([x, y - (i % 2 ? amp * (0.6 + 0.5 * R()) : amp * 0.1 * R())]);
  }
  const d = smoothPath(pts) + ` L 1080,1080 L -80,1080 Z`;
  return path(d, color, stroke ? { stroke, sw: getLW() * 0.8 } : { stroke: false });
}

function ground(y, color = GRASS, seed = 3, flat = false) {
  const R = rng(seed);
  const pts = [];
  for (let i = 0; i <= 8; i++) pts.push([-80 + i * 145, y + (flat ? 0 : (R() - 0.5) * 18)]);
  const d = smoothPath(pts) + ' L 1080,1080 L -80,1080 Z';
  return path(d, color, { sw: getLW() * 0.9 });
}

function dirtPath(x0, y0, x1, y1, w0 = 60, w1 = 260, col = '#f1d398') {
  // winding path from horizon (x0,y0) down to bottom (x1,y1)
  const mx = (x0 + x1) / 2 + 120;
  const d = `M ${x0 - w0 / 2},${y0} C ${mx - 160},${(y0 + y1) / 2 - 40} ${x1 - w1 / 2 - 80},${y1 - 160} ${x1 - w1 / 2},${y1 + 60} L ${x1 + w1 / 2},${y1 + 60} C ${x1 + w1 / 2 - 60},${y1 - 160} ${mx - 40},${(y0 + y1) / 2 - 40} ${x0 + w0 / 2},${y0} Z`;
  return path(d, col, { sw: getLW() * 0.8 }) + clipTo(`<path d="${d}"/>`, [0, 1, 2, 3, 4, 5].map((i) => circ(x0 + i * 30 - 60 + (i % 2) * 80, y0 + 60 + i * 50, 6 + i, darken(col, 0.12), { stroke: false })).join(''));
}

function tuft(x, y, s = 1, col = '#4fa84a') {
  return line(`M ${n(x - 12 * s)},${n(y)} L ${n(x - 16 * s)},${n(y - 18 * s)} M ${n(x)},${n(y)} L ${n(x + 1 * s)},${n(y - 26 * s)} M ${n(x + 12 * s)},${n(y)} L ${n(x + 18 * s)},${n(y - 17 * s)}`, col, getLW() * 0.8);
}

function flower(x, y, s = 1, col = '#ff6fa8', stem = true) {
  const lw = getLW() * 0.75;
  let o = '';
  if (stem) o += line(`M ${n(x)},${n(y)} Q ${n(x - 6 * s)},${n(y - 22 * s)} ${n(x)},${n(y - 40 * s)}`, '#3f9a3a', lw * 1.2) + g(path('M 0,0 C 6,-10 18,-10 20,0 C 14,6 6,6 0,0 Z', '#5cbf4a', { sw: lw * 0.8 }), `translate(${n(x - 2 * s)} ${n(y - 18 * s)}) rotate(-20) scale(${n(s)})`);
  const cy = y - 44 * s;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    o += circ(x + Math.cos(a) * 11 * s, cy + Math.sin(a) * 11 * s, 9 * s, col, { sw: lw });
  }
  o += circ(x, cy, 7 * s, '#ffd23f', { sw: lw });
  return o;
}

function mushroom(x, y, s = 1, cap = '#ff4f5e') {
  const lw = getLW() * 0.85;
  return path(`M ${n(x - 14 * s)},${n(y)} Q ${n(x - 12 * s)},${n(y - 30 * s)} ${n(x - 10 * s)},${n(y - 34 * s)} L ${n(x + 10 * s)},${n(y - 34 * s)} Q ${n(x + 12 * s)},${n(y - 30 * s)} ${n(x + 14 * s)},${n(y)} Z`, '#fff1dc', { sw: lw }) +
    path(`M ${n(x - 40 * s)},${n(y - 30 * s)} C ${n(x - 40 * s)},${n(y - 80 * s)} ${n(x + 40 * s)},${n(y - 80 * s)} ${n(x + 40 * s)},${n(y - 30 * s)} Q ${n(x)},${n(y - 22 * s)} ${n(x - 40 * s)},${n(y - 30 * s)} Z`, cap, { sw: lw }) +
    circ(x - 16 * s, y - 52 * s, 7 * s, '#ffffff', { stroke: false }) + circ(x + 12 * s, y - 58 * s, 6 * s, '#ffffff', { stroke: false }) + circ(x + 26 * s, y - 40 * s, 4 * s, '#ffffff', { stroke: false }) + circ(x - 30 * s, y - 38 * s, 4 * s, '#ffffff', { stroke: false });
}

function bush(x, y, s = 1, col = '#4bb35a', berries = '#ff4f6d', seed = 5) {
  const R = rng(seed);
  const cs = [[-60, -30, 42], [-20, -58, 50], [30, -60, 48], [68, -30, 40], [0, -24, 44]];
  let o = blob(cs.map(([cx, cy, r]) => ({ cx: x + cx * s, cy: y + cy * s, r: r * s })), col, { sw: getLW() * 0.9 });
  o += clipTo(cs.map(([cx, cy, r]) => `<circle cx="${n(x + cx * s)}" cy="${n(y + cy * s)}" r="${n(r * s)}"/>`).join(''), ell(x - 40 * s, y, 70 * s, 34 * s, darken(col, 0.15), { stroke: false }));
  if (berries) for (let i = 0; i < 6; i++) o += circ(x + R.range(-70, 70) * s, y + R.range(-80, -20) * s, 7 * s, berries, { sw: getLW() * 0.5 });
  return o;
}

// ---------------------------------------------------------------- trees
function tree(x, y, s = 1, o = {}) {
  const R = rng(o.seed || Math.round(x * 7 + y));
  const lw = getLW() * (o.far ? 0.7 : 1);
  const stroke = o.far ? (o.night ? '#1d2a66' : '#4b5f8a') : OUT;
  const col = o.col || CANOPY[Math.floor(R() * CANOPY.length)];
  const h = (o.h || 300) * s;
  const tw = 34 * s;
  const trunkCol = o.trunk || TRUNK;
  let out = '';
  if (o.kind === 'pine') {
    out += tube(`M ${x},${y} L ${x},${y - h * 0.3}`, tw * 0.8, trunkCol, { sw: lw, stroke });
    for (let i = 0; i < 3; i++) {
      const yy = y - h * (0.25 + i * 0.25), w = (120 - i * 30) * s;
      out += path(`M ${n(x - w)},${n(yy)} Q ${n(x)},${n(yy + 16 * s)} ${n(x + w)},${n(yy)} L ${n(x)},${n(yy - 150 * s)} Z`, col, { sw: lw, stroke });
    }
    return out;
  }
  // wiggly trunk
  const pts = [];
  const wig = (o.wiggle != null ? o.wiggle : 1) * 26 * s;
  for (let i = 0; i <= 5; i++) pts.push([x + Math.sin(i * 1.3 + R() * 2) * wig * (i / 5 + 0.2), y - (h * i) / 5]);
  const top = pts[pts.length - 1];
  out += tube(smoothPath(pts), tw, trunkCol, { sw: lw, stroke });
  if (!o.far) out += line(smoothPath(pts.map(([px, py]) => [px - tw * 0.18, py])), darken(trunkCol, 0.2), tw * 0.25);
  // a curly branch
  if (o.branch !== false && !o.far) {
    const b = pts[2];
    out += tube(`M ${n(b[0])},${n(b[1])} q ${n(50 * s)},${n(-10 * s)} ${n(60 * s)},${n(-50 * s)} q ${n(2 * s)},${n(-20 * s)} ${n(-14 * s)},${n(-18 * s)}`, tw * 0.4, trunkCol, { sw: lw, stroke });
  }
  // canopy
  const r = (o.r || 120) * s;
  const cx = top[0], cy = top[1] - r * 0.55;
  const N = 7;
  const cs = [{ cx, cy, r: r * 0.85 }];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + R() * 0.4;
    cs.push({ cx: cx + Math.cos(a) * r * 0.62, cy: cy + Math.sin(a) * r * 0.5, r: r * (0.42 + R() * 0.12) });
  }
  out += blob(cs, col, { sw: lw, stroke });
  const clip = cs.map((c) => `<circle cx="${n(c.cx)}" cy="${n(c.cy)}" r="${n(c.r)}"/>`).join('');
  let inner = ell(cx - r * 0.55, cy + r * 0.55, r * 0.9, r * 0.55, darken(col, 0.16), { stroke: false });
  inner += circ(cx + r * 0.35, cy - r * 0.45, r * 0.28, lighten(col, 0.28), { stroke: false });
  if (o.kind === 'swirl') {
    const sp = [];
    for (let t = 0; t <= Math.PI * 4; t += 0.3) { const rr = 6 * s + t * r * 0.06; sp.push([cx + rr * Math.cos(t), cy + rr * Math.sin(t)]); }
    inner += line(smoothPath(sp), lighten(col, 0.45), lw * 1.2);
  }
  out += clipTo(clip, inner);
  if (o.fruit !== false && !o.far) {
    const fc = o.fruit || R.pick(['#ff4f6d', '#ffd23f', '#ffffff', '#ff8a3d', '#b07cff']);
    for (let i = 0; i < 5; i++) out += circ(cx + R.range(-r * 0.7, r * 0.7), cy + R.range(-r * 0.5, r * 0.5), 8 * s, fc, { sw: lw * 0.6 });
  }
  return out;
}

// a row of distant trees along a horizon
function forestRow(y, seed, o = {}) {
  const R = rng(seed);
  let s = '';
  const count = o.count || 9;
  for (let i = 0; i < count; i++) {
    const x = -40 + (i + R() * 0.6) * (1100 / count);
    const sc = (o.scale || 0.42) * (0.8 + R() * 0.4);
    const col = o.night ? R.pick(['#2c3f8f', '#36509f', '#3e3a8c', '#25507a']) : o.cols ? R.pick(o.cols) : mix(R.pick(CANOPY), '#cfe9ff', 0.35);
    s += tree(x, y + R() * 16, sc, { col, far: true, seed: seed * 10 + i, kind: R() < 0.15 ? 'pine' : 'lolly', night: o.night, trunk: o.night ? '#2a2a5a' : mix(TRUNK, '#cfe9ff', 0.35), fruit: false });
  }
  return s;
}

// scatter little things across the ground
function scatter(seed, o = {}) {
  const R = rng(seed);
  let s = '';
  const y0 = o.y0 || 760, y1 = o.y1 || 990;
  const avoid = o.avoid || [];
  const ok = (x) => !avoid.some(([a, b]) => x > a && x < b);
  const cols = o.flowerCols || ['#ff6fa8', '#ffd23f', '#9b5de5', '#ff8a3d', '#4dabf7', '#ffffff', '#ff5d5d'];
  for (let i = 0; i < (o.tufts ?? 14); i++) { const x = R.range(-20, 1020); if (ok(x)) s += tuft(x, R.range(y0, y1), R.range(0.8, 1.4)); }
  for (let i = 0; i < (o.flowers ?? 8); i++) { const x = R.range(10, 990); if (ok(x)) s += flower(x, R.range(y0 + 20, y1), R.range(0.7, 1.15), R.pick(cols)); }
  for (let i = 0; i < (o.mushrooms ?? 2); i++) { const x = R.range(20, 980); if (ok(x)) s += mushroom(x, R.range(y0 + 40, y1), R.range(0.7, 1.1), R.pick(['#ff4f5e', '#ff8a3d', '#9b5de5'])); }
  for (let i = 0; i < (o.pebbles ?? 4); i++) { const x = R.range(0, 1000); if (ok(x)) s += ell(x, R.range(y0 + 30, y1), 10, 6, '#cfc6d8', { sw: getLW() * 0.5 }); }
  return s;
}

// ---------------------------------------------------------------- water
function pond(cx, cy, rx, ry, o = {}) {
  const lw = getLW();
  const water = o.night ? '#2f5fb5' : '#57b6f2';
  let s = ell(cx, cy, rx + 14, ry + 10, o.bank || '#c8a56f', { sw: lw * 0.8 });
  s += ell(cx, cy, rx, ry, water, { sw: lw * 0.8 });
  s += clipTo(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`, ell(cx, cy - ry * 0.75, rx * 1.1, ry * 0.5, darken(water, 0.12), { stroke: false }) +
    [0.2, 0.55, 0.85].map((t, i) => line(`M ${n(cx - rx * 0.6 + i * 40)},${n(cy - ry * 0.3 + t * ry * 0.8)} q 30,-8 60,0`, lighten(water, 0.4), lw * 0.8)).join(''));
  if (o.pads !== false) {
    const pads = o.pads || [[-0.6, 0.2], [0.55, -0.1], [0.3, 0.45]];
    pads.forEach(([px, py], i) => {
      const x = cx + px * rx, y = cy + py * ry;
      s += path(`M ${x},${y} L ${x + 26},${y - 6} A 30 16 0 1 1 ${x + 22},${y + 8} Z`, '#4cb963', { sw: lw * 0.7 });
      if (i === 0) s += flower(x - 8, y + 24, 0.6, '#ff8fc1', false);
    });
  }
  return s;
}
function reeds(x, y, s = 1) {
  let o = '';
  [[-12, 120], [0, 150], [14, 110]].forEach(([dx, h]) => {
    o += line(`M ${x + dx * s},${y} Q ${x + dx * s - 4},${y - h * s * 0.5} ${x + dx * s + 2},${y - h * s}`, '#3f8a3a', getLW() * 0.9);
    o += rect(x + dx * s - 6 * s, y - h * s - 6 * s, 12 * s, 34 * s, 6 * s, '#8b5a3c', { sw: getLW() * 0.6 });
  });
  return o;
}
function ripples(cx, cy, r = 60, col = '#bfe6ff') {
  return [1, 0.7, 0.4].map((k) => ell(cx, cy, r * k * 1.6, r * k * 0.45, 'none', { stroke: col, sw: getLW() * 0.8 })).join('');
}

// ---------------------------------------------------------------- night
function moon(x, y, r = 90, face = 'smile') {
  const lw = getLW();
  let s = '';
  // glow rings (solid colours, no transparency)
  s += circ(x, y, r * 1.5, '#2b3f93', { stroke: false }) + circ(x, y, r * 1.28, '#3e57ad', { stroke: false }) + circ(x, y, r * 1.12, '#5a74c4', { stroke: false });
  s += circ(x, y, r, '#fff4cf', { sw: lw });
  s += clipTo(`<circle cx="${x}" cy="${y}" r="${r}"/>`, circ(x + r * 0.55, y + r * 0.45, r * 0.75, '#f3e0a6', { stroke: false }) + circ(x - r * 0.5, y - r * 0.45, r * 0.13, '#f0dca0', { stroke: false }) + circ(x + r * 0.5, y - r * 0.55, r * 0.09, '#f0dca0', { stroke: false }) + circ(x - r * 0.62, y + r * 0.3, r * 0.08, '#f0dca0', { stroke: false }));
  s += circ(x, y, r, 'none', { sw: lw });
  if (face) {
    const ex = x - r * 0.3, ex2 = x + r * 0.3, ey = y - r * 0.1;
    const closedL = face === 'laugh' || face === 'sleep' || face === 'wink';
    const closedR = face === 'laugh' || face === 'sleep';
    const eyeLine = (cx, sleepy) => line(sleepy ? `M ${n(cx - r * 0.13)},${n(ey)} Q ${n(cx)},${n(ey + r * 0.12)} ${n(cx + r * 0.13)},${n(ey)}` : `M ${n(cx - r * 0.13)},${n(ey + r * 0.03)} Q ${n(cx)},${n(ey - r * 0.12)} ${n(cx + r * 0.13)},${n(ey + r * 0.03)}`, OUT, lw);
    s += closedL ? eyeLine(ex, face === 'sleep') : circ(ex, ey, r * 0.08, OUT, { stroke: false }) + circ(ex + r * 0.03, ey - r * 0.03, r * 0.03, '#ffffff', { stroke: false });
    s += closedR ? eyeLine(ex2, face === 'sleep') : circ(ex2, ey, r * 0.08, OUT, { stroke: false }) + circ(ex2 + r * 0.03, ey - r * 0.03, r * 0.03, '#ffffff', { stroke: false });
    if (face === 'laugh') {
      const d = `M ${n(x - r * 0.35)},${n(y + r * 0.15)} Q ${n(x)},${n(y + r * 0.22)} ${n(x + r * 0.35)},${n(y + r * 0.15)} Q ${n(x + r * 0.3)},${n(y + r * 0.6)} ${n(x)},${n(y + r * 0.6)} Q ${n(x - r * 0.3)},${n(y + r * 0.6)} ${n(x - r * 0.35)},${n(y + r * 0.15)} Z`;
      s += path(d, '#7a2a44', { sw: lw }) + clipTo(`<path d="${d}"/>`, ell(x, y + r * 0.58, r * 0.18, r * 0.12, '#ff8fa8', { stroke: false }));
      // happy tears
      s += path(`M ${n(x - r * 0.5)},${n(y)} q ${n(-r * 0.12)},${n(r * 0.22)} 0,${n(r * 0.26)} q ${n(r * 0.12)},${n(-r * 0.04)} 0,${n(-r * 0.26)} Z`, '#8fd3ff', { sw: lw * 0.7 });
      s += path(`M ${n(x + r * 0.5)},${n(y)} q ${n(-r * 0.12)},${n(r * 0.22)} 0,${n(r * 0.26)} q ${n(r * 0.12)},${n(-r * 0.04)} 0,${n(-r * 0.26)} Z`, '#8fd3ff', { sw: lw * 0.7 });
    } else if (face === 'o') {
      s += ell(x, y + r * 0.3, r * 0.1, r * 0.13, '#7a2a44', { sw: lw });
    } else {
      s += line(`M ${n(x - r * 0.25)},${n(y + r * 0.22)} Q ${n(x)},${n(y + r * 0.42)} ${n(x + r * 0.25)},${n(y + r * 0.22)}`, OUT, lw);
    }
    s += ell(x - r * 0.52, y + r * 0.18, r * 0.12, r * 0.07, '#ffb3a8', { stroke: false }) + ell(x + r * 0.52, y + r * 0.18, r * 0.12, r * 0.07, '#ffb3a8', { stroke: false });
  }
  return s;
}
function stars(seed, count = 18, area = [0, 0, 1000, 500], col = '#ffd84a') {
  const R = rng(seed);
  let s = '';
  for (let i = 0; i < count; i++) {
    const x = R.range(area[0], area[2]), y = R.range(area[1], area[3]);
    if (R() < 0.5) s += path(star(x, y, R.range(10, 18), 5, 0.45), col, { sw: getLW() * 0.6 });
    else s += sparkle(x, y, R.range(6, 12), '#fff3b0', { stroke: false });
  }
  return s;
}
function firefly(x, y, sky = '#2b3f93') {
  return circ(x, y, 16, mix('#fff27a', sky, 0.7), { stroke: false }) + circ(x, y, 10, mix('#fff27a', sky, 0.4), { stroke: false }) + circ(x, y, 5, '#fff7a8', { stroke: false });
}

// ---------------------------------------------------------------- special places
function nestTree(x, y, s = 1, o = {}) {
  // a big old oak with Lord Magpire's nest on a branch
  const lw = getLW();
  let out = '';
  out += tube(`M ${x},${y} C ${x - 20},${y - 200 * s} ${x + 30},${y - 380 * s} ${x - 10},${y - 560 * s}`, 90 * s, TRUNK);
  out += tube(`M ${x - 10},${y - 330 * s} C ${x + 120 * s},${y - 360 * s} ${x + 220 * s},${y - 330 * s} ${x + 330 * s},${y - 380 * s}`, 36 * s, TRUNK);
  out += line(`M ${x - 26},${y - 40 * s} C ${x - 40},${y - 200 * s} ${x},${y - 360 * s} ${x - 30},${y - 520 * s}`, darken(TRUNK, 0.2), 14 * s);
  out += blob([[-160, -600, 140], [0, -680, 160], [170, -600, 140], [-60, -520, 120], [100, -520, 120], [280, -560, 110], [360, -480, 90]].map(([cx, cy, r]) => ({ cx: x + cx * s, cy: y + cy * s, r: r * s })), o.col || '#4cb963', { sw: lw });
  out += circ(x + 40 * s, y - 700 * s, 50 * s, '#7ed957', { stroke: false });
  return out;
}
function nest(x, y, s = 1, shiny = true) {
  const lw = getLW();
  let o = '';
  if (shiny) {
    o += circ(x - 40 * s, y - 40 * s, 14 * s, '#d8dde6', { sw: lw * 0.6 }) + circ(x + 10 * s, y - 48 * s, 12 * s, GOLDC, { sw: lw * 0.6 }) + circ(x + 50 * s, y - 40 * s, 13 * s, '#8fd3ff', { sw: lw * 0.6 });
    o += sparkle(x - 6 * s, y - 70 * s, 12 * s, '#fff3b0', { sw: lw * 0.5 });
  }
  o += path(`M ${x - 110 * s},${y - 40 * s} Q ${x},${y + 60 * s} ${x + 110 * s},${y - 40 * s} Q ${x},${y - 10 * s} ${x - 110 * s},${y - 40 * s} Z`, '#a8733f', { sw: lw });
  for (let i = 0; i < 9; i++) o += line(`M ${n(x - 100 * s + i * 24 * s)},${n(y - 30 * s)} q ${n(20 * s)},${n(20 * s)} ${n(40 * s)},${n(6 * s)}`, '#7a4f2a', lw * 0.8);
  o += line(`M ${x - 120 * s},${y - 40 * s} l -20,${-10 * s} M ${x + 120 * s},${y - 42 * s} l 24,${-14 * s}`, '#7a4f2a', lw);
  return o;
}
const GOLDC = '#f6c344';

function burrow(x, y, s = 1, sign = 'KEEP OUT!') {
  const lw = getLW();
  let o = path(`M ${x - 220 * s},${y} C ${x - 200 * s},${y - 220 * s} ${x + 200 * s},${y - 220 * s} ${x + 220 * s},${y} Z`, '#9b7a5a', { sw: lw });
  o += clipTo(`<path d="M ${x - 220 * s},${y} C ${x - 200 * s},${y - 220 * s} ${x + 200 * s},${y - 220 * s} ${x + 220 * s},${y} Z"/>`, ell(x - 120 * s, y, 140 * s, 80 * s, darken('#9b7a5a', 0.15), { stroke: false }) + blob([[-180, -110, 40], [-120, -150, 46], [-40, -170, 46], [50, -168, 46], [130, -148, 44], [190, -100, 38]].map(([cx, cy, r]) => ({ cx: x + cx * s, cy: y + cy * s, r: r * s })), '#5cbf4a', { sw: lw }));
  o += path(`M ${x - 70 * s},${y} L ${x - 70 * s},${y - 80 * s} A ${70 * s} ${70 * s} 0 0 1 ${x + 70 * s},${y - 80 * s} L ${x + 70 * s},${y} Z`, '#4a2f63', { sw: lw });
  o += path(`M ${x - 56 * s},${y} L ${x - 56 * s},${y - 78 * s} A ${56 * s} ${56 * s} 0 0 1 ${x + 56 * s},${y - 78 * s} L ${x + 56 * s},${y} Z`, '#6b3fa0', { sw: lw * 0.7 });
  o += circ(x + 36 * s, y - 60 * s, 7 * s, GOLDC, { sw: lw * 0.6 });
  if (sign) o += signpost(x + 250 * s, y, s * 0.9, [{ text: sign, dir: 0, col: '#f4e2c1' }]);
  return o;
}

// wooden signpost with arrow boards: boards [{text, dir:-1|0|1, col}]
function signpost(x, y, s = 1, boards = []) {
  const lw = getLW();
  let o = rect(x - 10 * s, y - 230 * s, 20 * s, 230 * s, 6 * s, '#8b5a3c', { sw: lw });
  boards.forEach((b, i) => {
    const by = y - 220 * s + i * 70 * s;
    const w = 190 * s, h = 54 * s;
    const x0 = x - w / 2;
    let d;
    if (b.dir === 1) d = `M ${x0},${by} L ${x0 + w - 24 * s},${by} L ${x0 + w + 6 * s},${by + h / 2} L ${x0 + w - 24 * s},${by + h} L ${x0},${by + h} Z`;
    else if (b.dir === -1) d = `M ${x0 + 24 * s},${by} L ${x0 + w},${by} L ${x0 + w},${by + h} L ${x0 + 24 * s},${by + h} L ${x0 - 6 * s},${by + h / 2} Z`;
    else d = `M ${x0},${by} L ${x0 + w},${by} L ${x0 + w},${by + h} L ${x0},${by + h} Z`;
    o += g(path(d, b.col || '#f4e2c1', { sw: lw }) + `<text x="${n(x + (b.dir || 0) * 6 * s)}" y="${n(by + h * 0.68)}" text-anchor="middle" font-family="Luckiest Guy" font-size="${n(26 * s)}" fill="${OUT}">${b.text}</text>`, b.rot ? `rotate(${b.rot} ${x} ${by + h / 2})` : '');
  });
  return o;
}

module.exports = {
  CANOPY, TRUNK, GRASS, withLW, sky, sun, cloud, hills, ground, dirtPath, tuft, flower, mushroom, bush, tree, forestRow, scatter,
  pond, reeds, ripples, moon, stars, firefly, nestTree, nest, burrow, signpost,
};
