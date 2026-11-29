'use strict';
// Tiny SVG toolkit used by every illustration.
// Rules that keep the art KDP-safe: solid fills, gradients and clip paths only.
// No opacity, no filters, no blend modes (so nothing needs "flattening").

const OUT = '#2a1f3d'; // the ink-line colour used for every outline

let LW = 6; // current line width (local units)
const setLW = (v) => { const old = LW; LW = v; return old; };
const getLW = () => LW;

let _uid = 0;
const uid = (p = 'u') => `${p}${(++_uid).toString(36)}`;
const n = (v) => Math.round(v * 100) / 100;

// ---------- colour helpers ----------
function hexToRgb(h) {
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const v = parseInt(h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function rgbToHex(rgb) {
  return '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
}
const darken = (c, t = 0.15) => mix(c, '#1d1233', t);
const lighten = (c, t = 0.2) => mix(c, '#ffffff', t);

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0; const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

// Which colour family a hex belongs to (used by the "colours get slurped" pages).
function hueFamily(hex) {
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  if (s < 0.16 || l > 0.95 || l < 0.08) return 'neutral';
  if (h >= 320 || h < 14) return 'red'; // reds + pinks
  if (h < 42) return 'orange'; // oranges + browns
  if (h < 68) return 'yellow'; // yellows + golds
  if (h < 165) return 'green';
  if (h < 252) return 'blue';
  return 'purple';
}
function toGrey(hex) {
  const [r, g, b] = hexToRgb(hex);
  const L = 0.3 * r + 0.59 * g + 0.11 * b;
  const v = 40 + L * 0.72; // compress contrast a little so it reads "dull"
  return rgbToHex([v - 2, v, v + 6]);
}
// Replace colours of the given families with grey, except inside <!--RAW-->...<!--/RAW--> blocks.
function colourFilter(svg, families) {
  if (!families || !families.length) return svg;
  const all = families.includes('all');
  const parts = svg.split(/(<!--RAW-->[\s\S]*?<!--\/RAW-->)/);
  return parts.map((p) => {
    if (p.startsWith('<!--RAW-->')) return p;
    return p.replace(/#[0-9a-fA-F]{6}\b/g, (m) => {
      const fam = hueFamily(m);
      if (fam === 'neutral') return m;
      return all || families.includes(fam) ? toGrey(m) : m;
    });
  }).join('');
}
const raw = (s) => `<!--RAW-->${s}<!--/RAW-->`;

// ---------- primitive shapes ----------
function strokeAttr(o) {
  if (o && o.stroke === false) return '';
  const sw = o && o.sw != null ? o.sw : LW;
  return ` stroke="${(o && o.stroke) || OUT}" stroke-width="${n(sw)}" stroke-linejoin="round" stroke-linecap="round"`;
}
const extra = (o) => (o && o.attrs ? ' ' + o.attrs : '');
const path = (d, fill, o) => `<path d="${d}" fill="${fill}"${strokeAttr(o)}${extra(o)}/>`;
const ell = (cx, cy, rx, ry, fill, o) => `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}"${strokeAttr(o)}${extra(o)}/>`;
const circ = (cx, cy, r, fill, o) => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${fill}"${strokeAttr(o)}${extra(o)}/>`;
const rect = (x, y, w, h, rx, fill, o) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(rx)}" fill="${fill}"${strokeAttr(o)}${extra(o)}/>`;
const line = (d, color = OUT, w = LW, o) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(w)}" stroke-linecap="round" stroke-linejoin="round"${extra(o)}/>`;
const g = (content, transform) => (transform ? `<g transform="${transform}">${content}</g>` : content);
const T = (x, y, s = 1, rot = 0, flip = false) =>
  `translate(${n(x)} ${n(y)})${rot ? ` rotate(${n(rot)})` : ''}${s !== 1 || flip ? ` scale(${n(flip ? -s : s)} ${n(s)})` : ''}`;

// outlined stroke = limb / tube
function tube(d, w, fill, o = {}) {
  const sw = o.sw != null ? o.sw : LW;
  return line(d, o.stroke || OUT, w + 2 * sw) + line(d, fill, w);
}

// clip content to a shape
function clipTo(shapeEl, content) {
  const id = uid('c');
  return `<clipPath id="${id}">${shapeEl}</clipPath><g clip-path="url(#${id})">${content}</g>`;
}

// Union of shapes with ONE clean outline (clouds, bushes, fluffy tails, tree canopies)
function blob(shapes, fill, o = {}) {
  const sw = o.sw != null ? o.sw : LW;
  const oc = o.stroke || OUT;
  let a = '', b = '';
  for (const s of shapes) {
    const f = s.fill || fill;
    if (s.d) {
      a += `<path d="${s.d}" fill="${oc}" stroke="${oc}" stroke-width="${n(sw * 2)}" stroke-linejoin="round"/>`;
      b += `<path d="${s.d}" fill="${f}"/>`;
    } else if (s.rx != null) {
      const tr = s.rot ? ` transform="rotate(${s.rot} ${s.cx} ${s.cy})"` : '';
      a += `<ellipse cx="${n(s.cx)}" cy="${n(s.cy)}" rx="${n(s.rx + sw)}" ry="${n(s.ry + sw)}" fill="${oc}"${tr}/>`;
      b += `<ellipse cx="${n(s.cx)}" cy="${n(s.cy)}" rx="${n(s.rx)}" ry="${n(s.ry)}" fill="${f}"${tr}/>`;
    } else {
      a += `<circle cx="${n(s.cx)}" cy="${n(s.cy)}" r="${n(s.r + sw)}" fill="${oc}"/>`;
      b += `<circle cx="${n(s.cx)}" cy="${n(s.cy)}" r="${n(s.r)}" fill="${f}"/>`;
    }
  }
  return a + b;
}

function star(cx, cy, r, points = 5, inner = 0.48, rot = -90) {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 ? r * inner : r;
    const a = ((rot + (i * 180) / points) * Math.PI) / 180;
    d += `${i ? 'L' : 'M'} ${n(cx + rr * Math.cos(a))},${n(cy + rr * Math.sin(a))} `;
  }
  return d + 'Z';
}
// 4-point sparkle
function sparkle(cx, cy, r, fill = '#ffd84a', o) {
  const k = r * 0.22;
  const d = `M ${cx},${cy - r} Q ${cx + k},${cy - k} ${cx + r},${cy} Q ${cx + k},${cy + k} ${cx},${cy + r} Q ${cx - k},${cy + k} ${cx - r},${cy} Q ${cx - k},${cy - k} ${cx},${cy - r} Z`;
  return path(d, fill, o);
}

// ---------- faces ----------
// Eye with optional lid, gaze, closed states and sparkle pupils.
function eye(cx, cy, rx, ry, o = {}) {
  const lw = LW;
  if (o.closed === 'happy') return line(`M ${n(cx - rx)},${n(cy + ry * 0.3)} Q ${n(cx)},${n(cy - ry * 0.85)} ${n(cx + rx)},${n(cy + ry * 0.3)}`, OUT, lw * 1.15);
  if (o.closed === 'sleep') return line(`M ${n(cx - rx)},${n(cy - ry * 0.05)} Q ${n(cx)},${n(cy + ry * 0.75)} ${n(cx + rx)},${n(cy - ry * 0.05)}`, OUT, lw * 1.15);
  if (o.closed === 'squeeze') return line(`M ${n(cx - rx)},${n(cy - ry * 0.5)} L ${n(cx + rx * 0.6)},${n(cy)} L ${n(cx - rx)},${n(cy + ry * 0.5)}`, OUT, lw * 1.1);
  if (o.closed === 'squeezeR') return line(`M ${n(cx + rx)},${n(cy - ry * 0.5)} L ${n(cx - rx * 0.6)},${n(cy)} L ${n(cx + rx)},${n(cy + ry * 0.5)}`, OUT, lw * 1.1);
  const [lx, ly] = o.look || [0, 0];
  const pr = Math.min(rx, ry) * (o.pupil || 0.6);
  const px = cx + lx * Math.max(0, rx - pr * 1.05);
  const py = cy + ly * Math.max(0, ry - pr * 1.05);
  let inner = '';
  if (o.sparkle) {
    inner += sparkle(px, py, pr * 1.55, '#ffcf3a', { sw: lw * 0.6 });
  } else {
    inner += ell(px, py, pr * 0.9, pr, o.pupilColor || OUT, { stroke: false });
    inner += circ(px + pr * 0.32, py - pr * 0.38, pr * 0.34, '#ffffff', { stroke: false });
    inner += circ(px - pr * 0.3, py + pr * 0.36, pr * 0.15, '#ffffff', { stroke: false });
  }
  if (o.lid) {
    const top = cy - ry - 4;
    const yl = cy - ry + 2 * ry * o.lid;
    const t = o.lidTilt || 0; // + => outer (right) end lower
    inner += `<path d="M ${n(cx - rx - 6)},${n(top)} L ${n(cx + rx + 6)},${n(top)} L ${n(cx + rx + 6)},${n(yl + t)} L ${n(cx - rx - 6)},${n(yl - t)} Z" fill="${o.lidColor || '#cfcfe0'}"/>`;
    inner += line(`M ${n(cx - rx - 6)},${n(yl - t)} L ${n(cx + rx + 6)},${n(yl + t)}`, OUT, lw);
  }
  if (o.lower) { // lower lid (smug / squint)
    const yl = cy + ry - 2 * ry * o.lower;
    inner += `<path d="M ${n(cx - rx - 6)},${n(cy + ry + 4)} L ${n(cx + rx + 6)},${n(cy + ry + 4)} L ${n(cx + rx + 6)},${n(yl)} L ${n(cx - rx - 6)},${n(yl)} Z" fill="${o.lidColor || '#cfcfe0'}"/>`;
    inner += line(`M ${n(cx - rx - 6)},${n(yl)} L ${n(cx + rx + 6)},${n(yl)}`, OUT, lw * 0.8);
  }
  const shape = `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}"/>`;
  return ell(cx, cy, rx, ry, '#ffffff', { stroke: false }) + clipTo(shape, inner) + ell(cx, cy, rx, ry, 'none');
}

// ---------- seeded randomness ----------
function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * f());
  return f;
}

// wavy/organic closed blob path around a centre
function wobblyCircle(cx, cy, r, bumps, amp, seed = 1) {
  const R = rng(seed);
  const pts = [];
  const N = bumps * 2;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const rr = r + (i % 2 ? -amp : amp) * (0.6 + 0.4 * R());
    pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  // smooth closed curve through points (Catmull-Rom -> Bezier)
  let d = `M ${n(pts[0][0])},${n(pts[0][1])} `;
  for (let i = 0; i < N; i++) {
    const p0 = pts[(i - 1 + N) % N], p1 = pts[i], p2 = pts[(i + 1) % N], p3 = pts[(i + 2) % N];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C ${n(c1[0])},${n(c1[1])} ${n(c2[0])},${n(c2[1])} ${n(p2[0])},${n(p2[1])} `;
  }
  return d + 'Z';
}

// irregular paint-splat outline (random radii, smoothed)
function splatPath(cx, cy, r, seed = 1, N = 11) {
  const R = rng(seed * 97 + 13);
  const pts = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + R() * 0.25;
    const rr = r * (R() < 0.25 ? 1.12 + R() * 0.2 : 0.78 + R() * 0.24);
    pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  let d = `M ${n(pts[0][0])},${n(pts[0][1])} `;
  for (let i = 0; i < N; i++) {
    const p0 = pts[(i - 1 + N) % N], p1 = pts[i], p2 = pts[(i + 1) % N], p3 = pts[(i + 2) % N];
    d += `C ${n(p1[0] + (p2[0] - p0[0]) / 6)},${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)},${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])},${n(p2[1])} `;
  }
  return d + 'Z';
}

// smooth open curve through points
function smoothPath(pts) {
  let d = `M ${n(pts[0][0])},${n(pts[0][1])} `;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C ${n(c1[0])},${n(c1[1])} ${n(c2[0])},${n(c2[1])} ${n(p2[0])},${n(p2[1])} `;
  }
  return d;
}

module.exports = {
  OUT, setLW, getLW, uid, n, hexToRgb, rgbToHex, mix, darken, lighten, hueFamily, toGrey, colourFilter, raw,
  path, ell, circ, rect, line, g, T, tube, clipTo, blob, star, sparkle, eye, rng, wobblyCircle, smoothPath, splatPath,
};
