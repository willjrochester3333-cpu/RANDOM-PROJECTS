'use strict';
// Props: machines, cakes, towers, trophies, speech bubbles and sound effects.
const {
  OUT, getLW, path, ell, circ, rect, line, g, tube, clipTo, blob, star, sparkle, mix, darken, lighten, n, rng, wobblyCircle, smoothPath, raw,
} = require('./lib');

const GOLD = '#f6c344', GOLD_SH = '#d8961e', SILVER = '#d9dee8', METAL = '#aab0bf';
const RAINBOW = ['#ff4d5e', '#ff9a2e', '#ffd93b', '#4cc35b', '#3f8cff', '#9b5de5'];

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------- comic text
function sfx(text, x, y, size = 70, o = {}) {
  const fill = o.fill || '#ffd93b';
  const rot = o.rot || 0;
  const sw = o.sw || size * 0.16;
  return `<text x="${n(x)}" y="${n(y)}" text-anchor="${o.anchor || 'middle'}" font-family="Luckiest Guy" font-size="${n(size)}" fill="${fill}" stroke="${OUT}" stroke-width="${n(sw)}" stroke-linejoin="round" paint-order="stroke" transform="rotate(${rot} ${n(x)} ${n(y)})" letter-spacing="${n(size * 0.02)}">${esc(text)}</text>`;
}
function label(text, x, y, size = 30, o = {}) {
  return `<text x="${n(x)}" y="${n(y)}" text-anchor="${o.anchor || 'middle'}" font-family="${o.font || 'Grandstander'}" font-weight="${o.weight || 800}" font-size="${n(size)}" fill="${o.fill || OUT}"${o.rot ? ` transform="rotate(${o.rot} ${n(x)} ${n(y)})"` : ''}>${esc(text)}</text>`;
}

// speech bubble; lines = array of strings; tail = [tx, ty] point
function bubble(x, y, w, h, lines, tail, o = {}) {
  const lw = getLW();
  const [tx, ty] = tail;
  const cx = x + w / 2, cy = y + h / 2;
  // tail base on the bubble edge nearest the target
  const ang = Math.atan2(ty - cy, tx - cx);
  const bx = cx + Math.cos(ang) * w * 0.32, by = cy + Math.sin(ang) * h * 0.32;
  const px = -Math.sin(ang) * 20, py = Math.cos(ang) * 20;
  const tailD = `M ${n(bx + px)},${n(by + py)} Q ${n((bx + tx) / 2 + px * 0.5)},${n((by + ty) / 2 + py * 0.5)} ${n(tx)},${n(ty)} Q ${n((bx + tx) / 2 - px * 0.2)},${n((by + ty) / 2 - py * 0.2)} ${n(bx - px)},${n(by - py)} Z`;
  const fill = o.fill || '#ffffff';
  let s = '';
  s += path(tailD, OUT, { sw: lw * 2 }) + ell(cx, cy, w / 2, h / 2, OUT, { sw: lw * 2 });
  s += path(tailD, fill, { stroke: false }) + ell(cx, cy, w / 2, h / 2, fill, { stroke: false });
  const size = o.size || 34;
  const lh = size * 1.12;
  const y0 = cy - ((lines.length - 1) * lh) / 2 + size * 0.34;
  lines.forEach((t, i) => { s += label(t, cx, y0 + i * lh, size, { weight: 800 }); });
  return s;
}

// ---------------------------------------------------------------- Book 1: the Slurp-o-Matic 3000
function machine(o = {}) {
  // origin: ground centre. Nozzle mouth ends up at approx (300,-420) unless o.nozzle angle changes
  const lw = getLW();
  let s = '';
  const tank = o.tank || 'empty'; // empty | half | full | broken
  // hose to nozzle (drawn first so tank covers its start)
  if (tank !== 'broken') {
    const hoseD = 'M 70,-330 C 150,-320 170,-420 240,-430';
    s += tube(hoseD, 38, METAL);
    for (let i = 1; i < 8; i++) {
      const t = i / 8;
      const p = bez([70, -330], [150, -320], [170, -420], [240, -430], t);
      s += line(`M ${n(p[0] - 4)},${n(p[1] - 17)} L ${n(p[0] + 4)},${n(p[1] + 17)}`, darken(METAL, 0.25), lw * 0.6);
    }
    // trumpet nozzle
    s += path('M 228,-452 L 268,-460 C 300,-500 340,-500 352,-480 L 352,-370 C 340,-352 300,-356 268,-396 L 228,-406 Z', '#c9ced9');
    s += ell(352, -425, 22, 56, '#3b3550', { sw: lw });
    s += ell(352, -425, 12, 40, '#1d1830', { stroke: false });
    s += line('M 274,-446 C 300,-474 330,-480 344,-470', '#ffffff', lw * 0.9);
  }
  // wheels
  [-110, 110].forEach((wx) => { s += circ(wx, -46, 46, '#4a4460') + circ(wx, -46, 20, METAL) + circ(wx, -46, 6, OUT, { stroke: false }); });
  // body
  s += rect(-170, -230, 340, 170, 28, METAL);
  s += clipTo('<rect x="-170" y="-230" width="340" height="170" rx="28"/>', `<rect x="-180" y="-110" width="360" height="60" fill="${darken(METAL, 0.18)}"/>` + `<rect x="-160" y="-226" width="320" height="14" fill="${lighten(METAL, 0.45)}"/>`);
  s += rect(-170, -230, 340, 170, 28, 'none');
  for (let i = 0; i < 8; i++) s += circ(-150 + i * 43, -214, 4, darken(METAL, 0.35), { stroke: false });
  // gauge
  s += circ(-100, -150, 40, '#fff8e6') + line('M -130,-150 L -70,-150', '#e9dcc0', lw * 0.6);
  for (let i = 0; i <= 6; i++) { const a = Math.PI + (i / 6) * Math.PI; s += line(`M ${n(-100 + 30 * Math.cos(a))},${n(-150 + 30 * Math.sin(a))} L ${n(-100 + 36 * Math.cos(a))},${n(-150 + 36 * Math.sin(a))}`, OUT, lw * 0.6); }
  const needle = tank === 'full' ? -20 : tank === 'half' ? -90 : -160;
  s += line(`M -100,-150 L ${n(-100 + 30 * Math.cos((needle * Math.PI) / 180))},${n(-150 + 30 * Math.sin((needle * Math.PI) / 180))}`, '#e8394a', lw * 1.1) + circ(-100, -150, 6, OUT, { stroke: false });
  // buttons and lever
  s += circ(-20, -170, 16, '#ff4d5e') + circ(-20, -120, 16, '#4cc35b') + circ(24, -146, 12, '#ffd93b');
  s += line('M 120,-150 L 160,-260', '#5a5470', lw * 2.6) + circ(160, -262, 16, '#ff4d5e');
  // plaque
  s += rect(46, -132, 104, 44, 8, GOLD) + `<text x="98" y="-114" text-anchor="middle" font-family="Luckiest Guy" font-size="15" fill="${OUT}">SLURP-O-MATIC</text><text x="98" y="-96" text-anchor="middle" font-family="Luckiest Guy" font-size="15" fill="${OUT}">3000</text>`;
  // tank
  if (tank === 'broken') {
    s += path('M -110,-230 L -96,-300 L -60,-262 L -30,-330 L 6,-270 L 40,-340 L 70,-270 L 110,-300 L 110,-230 Z', '#dff4ff');
    s += line('M -96,-300 L -60,-262 L -30,-330 L 6,-270 L 40,-340 L 70,-270 L 110,-300', OUT, lw);
  } else {
    s += rect(-40, -470, 80, 30, 10, METAL) + rect(-24, -500, 48, 36, 10, darken(METAL, 0.1));
    s += circ(0, -340, 118, '#dff4ff');
    if (tank === 'full' || tank === 'half') {
      const top = tank === 'full' ? -460 : -350;
      let swirl = '';
      RAINBOW.forEach((c, i) => {
        const yy = top + i * ((tank === 'full' ? 240 : 130) / 6);
        swirl += path(`M -130,${n(yy)} C -60,${n(yy - 30)} 0,${n(yy + 30)} 60,${n(yy)} S 130,${n(yy - 20)} 140,${n(yy)} L 140,${n(yy + 60)} L -130,${n(yy + 60)} Z`, c, { stroke: false });
      });
      swirl += sparkle(-40, -380, 18, '#ffffff', { stroke: false }) + sparkle(50, -300, 12, '#ffffff', { stroke: false }) + sparkle(-60, -280, 9, '#ffffff', { stroke: false });
      s += raw(clipTo('<circle cx="0" cy="-340" r="118"/>', swirl));
    }
    s += path('M -70,-420 C -40,-448 0,-452 30,-444', 'none', { stroke: '#ffffff', sw: lw * 2 });
    s += circ(0, -340, 118, 'none');
  }
  if (o.shake) s += line('M -200,-300 q -14,10 0,20 q 14,10 0,20 M 200,-300 q 14,10 0,20 q -14,10 0,20', OUT, lw * 0.8);
  return s;
}
function bez(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]);
}

// rainbow ribbons flowing from sources into a point (all RAW so they stay coloured on grey pages)
function streams(sources, to, o = {}) {
  const lw = getLW();
  let s = '';
  sources.forEach(([x, y, col], i) => {
    const mx = (x + to[0]) / 2 + (i % 2 ? 60 : -60), my = (y + to[1]) / 2 - 80 - i * 10;
    const d = `M ${n(x)},${n(y)} Q ${n(mx)},${n(my)} ${n(to[0])},${n(to[1])}`;
    s += tube(d, o.w || 22, col, { sw: lw * 0.8 });
    s += sparkle(x + (to[0] - x) * 0.35, y + (to[1] - y) * 0.35 - 30, 10, '#ffffff', { sw: lw * 0.4 });
  });
  return raw(s);
}

// explosion of colour
function burst(cx, cy, r = 300, seed = 9) {
  const R = rng(seed);
  const lw = getLW();
  let s = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI * 0.05 - (i / 9) * Math.PI * 0.9 + (R() - 0.5) * 0.15; // fan out upwards
    const d = r * (0.6 + R() * 0.4);
    const col = RAINBOW[i % RAINBOW.length];
    s += tube(`M ${n(cx)},${n(cy)} Q ${n(cx + Math.cos(a + 0.25) * d * 0.55)},${n(cy + Math.sin(a + 0.25) * d * 0.55)} ${n(cx + Math.cos(a) * d)},${n(cy + Math.sin(a) * d)}`, 22, col, { sw: lw * 0.8 });
    const rr = 24 + R() * 14;
    s += path(require('./lib').splatPath(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rr, seed + i), col, { sw: lw * 0.8 });
  }
  for (let i = 0; i < 26; i++) {
    const a = R() * Math.PI * 2, d = r * (0.3 + R() * 0.9);
    s += circ(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 5 + R() * 9, RAINBOW[i % 6], { sw: lw * 0.5 });
  }
  return raw(s);
}
function splatShape(x, y, r, col, seed = 1) {
  const lw = getLW();
  return path(require('./lib').splatPath(x, y, r, seed), col, { sw: lw * 0.8 }) + circ(x + r * 1.3, y - r * 0.4, r * 0.18, col, { sw: lw * 0.5 }) + circ(x - r * 1.2, y + r * 0.5, r * 0.14, col, { sw: lw * 0.5 });
}

// ---------------------------------------------------------------- shiny things
function spoon(x, y, s = 1, rot = 0, shine = true) {
  const lw = getLW();
  let o = rect(-5, 0, 10, 90, 5, SILVER) + ell(0, -16, 20, 28, SILVER) + ell(-5, -24, 6, 11, '#ffffff', { stroke: false });
  if (shine) o += sparkle(22, -40, 12, '#fff3b0', { sw: lw * 0.5 });
  return g(o, `translate(${n(x)} ${n(y)}) rotate(${rot}) scale(${s})`);
}
function button(x, y, r = 16, col = '#ff6fa8') {
  const lw = getLW();
  return circ(x, y, r, col, { sw: lw * 0.7 }) + circ(x, y, r * 0.68, 'none', { stroke: darken(col, 0.25), sw: lw * 0.4 }) +
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dy]) => circ(x + dx * r * 0.25, y + dy * r * 0.25, r * 0.1, OUT, { stroke: false })).join('');
}
function coin(x, y, r = 16) {
  return circ(x, y, r, GOLD, { sw: getLW() * 0.7 }) + circ(x, y, r * 0.65, 'none', { stroke: GOLD_SH, sw: getLW() * 0.5 }) + path(star(x, y, r * 0.42, 5, 0.5), GOLD_SH, { stroke: false });
}
function key(x, y, s = 1, rot = 0) {
  const o = circ(0, 0, 16, GOLD) + circ(0, 0, 6, '#fff8e0') + rect(12, -5, 50, 10, 4, GOLD) + rect(46, 4, 8, 12, 2, GOLD) + rect(56, 4, 6, 9, 2, GOLD);
  return g(o, `translate(${n(x)} ${n(y)}) rotate(${rot}) scale(${s})`);
}
function shinyPile(x, y, s = 1) {
  return g(coin(-40, -10, 16) + button(-10, -18, 14, '#4dabf7') + spoon(20, -10, 0.6, 60, false) + coin(40, -6, 14) + key(-70, -30, 0.6, -20) + button(10, 4, 12, '#ff6fa8') + sparkle(-20, -50, 12, '#fff3b0', { sw: getLW() * 0.5 }) + sparkle(50, -40, 9, '#fff3b0', { sw: getLW() * 0.5 }), `translate(${n(x)} ${n(y)}) scale(${s})`);
}
function magnifier(x, y, s = 1, rot = 0) {
  const lw = getLW();
  const o = rect(-8, 40, 16, 90, 8, '#8b5a3c') + circ(0, 0, 46, '#dff4ff') + circ(0, 0, 46, 'none', { sw: lw * 2.4 }) + circ(0, 0, 46, 'none', { stroke: GOLD, sw: lw * 1.1 }) + path('M -26,-18 Q -14,-32 4,-34', 'none', { stroke: '#ffffff', sw: lw });
  return g(o, `translate(${n(x)} ${n(y)}) rotate(${rot}) scale(${s})`);
}
function nightcap(x, y, s = 1, rot = 0) {
  const o = path('M -50,0 C -50,-60 30,-90 80,-40 Q 96,-20 90,10 C 70,-30 30,-40 40,0 Z', '#7fb8ff') + path('M -56,-6 L 46,-6 L 46,10 L -56,10 Z', '#ffffff') + circ(92, 12, 14, '#ffffff') +
    [[-20, -40], [10, -56], [40, -40], [-30, -18]].map(([a, b]) => path(star(a, b, 7, 5, 0.5), '#ffe066', { stroke: false })).join('');
  return g(o, `translate(${n(x)} ${n(y)}) rotate(${rot}) scale(${s})`);
}

// ---------------------------------------------------------------- Book 2 props
function cello(x, y, s = 1, rot = 0) {
  const lw = getLW();
  const body = 'M 0,-60 C -40,-60 -50,-20 -34,0 C -60,20 -66,90 0,96 C 66,90 60,20 34,0 C 50,-20 40,-60 0,-60 Z';
  let o = rect(-7, -190, 14, 150, 5, '#3b2a2a') + path('M -10,-196 C -24,-206 -18,-226 0,-224 C 14,-222 10,-206 2,-200 Z', '#8b4a2b');
  o += path(body, '#c0662f') + clipTo(`<path d="${body}"/>`, ell(-30, 40, 30, 70, darken('#c0662f', 0.2), { stroke: false })) + path(body, 'none');
  o += path('M -12,-2 Q -18,10 -12,22 M 12,-2 Q 18,10 12,22', 'none', { sw: lw * 0.7 });
  o += rect(-16, 50, 32, 10, 3, '#3b2a2a');
  o += line('M -4,-190 L -4,56 M 4,-190 L 4,56', '#f4e2c1', lw * 0.35);
  o += line('M 0,96 L 0,124', '#9aa0aa', lw);
  return g(o, `translate(${n(x)} ${n(y)}) rotate(${rot}) scale(${s})`);
}
function bow(x1, y1, x2, y2) {
  return line(`M ${x1},${y1} L ${x2},${y2}`, '#5a3a2a', getLW() * 1.1) + line(`M ${x1 + 4},${y1 + 6} L ${x2 + 4},${y2 + 6}`, '#f4e2c1', getLW() * 0.5);
}
function notes(x, y, s = 1, col = '#7b61ff') {
  const lw = getLW();
  const nt = (a, b, k) => ell(a, b, 11 * k, 8 * k, col, { sw: lw * 0.6, attrs: `transform="rotate(-20 ${a} ${b})"` }) + line(`M ${a + 9 * k},${b - 3 * k} L ${a + 9 * k},${b - 40 * k} q 10,6 16,16`, OUT, lw * 0.8);
  return g(nt(0, 0, 1) + nt(50, -40, 0.85) + nt(100, -10, 0.9), `translate(${n(x)} ${n(y)}) scale(${s})`);
}
function pie(x, y, s = 1, steam = true) {
  const lw = getLW();
  let o = path('M -80,0 L -66,34 L 66,34 L 80,0 Z', '#c9ced9') + ell(0, 0, 82, 22, '#e2a65a');
  o += clipTo('<ellipse cx="0" cy="0" rx="74" ry="17"/>', [[-40, -4], [-14, -8], [14, -4], [40, -2], [-26, 6], [4, 6], [30, 8], [-52, 4], [56, 4]].map(([a, b]) => circ(a, b, 9, '#4b5fd6', { sw: lw * 0.4 })).join(''));
  o += ell(0, 0, 74, 17, 'none', { sw: lw * 0.6 });
  if (steam) o += line('M -30,-30 q -12,-20 0,-40 q 12,-20 0,-40 M 10,-26 q -12,-20 0,-40 q 12,-20 0,-40 M 46,-30 q -12,-20 0,-40', '#ffffff', lw * 1.1);
  return g(o, `translate(${n(x)} ${n(y)}) scale(${s})`);
}
function numbers(x, y, list, size = 34) {
  return list.map((t, i) => `<text x="${n(x + i * size * 0.9)}" y="${n(y - (i % 2) * size * 0.6)}" font-family="Luckiest Guy" font-size="${size}" fill="#ffffff" stroke="${OUT}" stroke-width="${n(size * 0.14)}" paint-order="stroke">${t}</text>`).join('');
}

// ---------------------------------------------------------------- Book 3 props
function cake(x, y, s = 1, o = {}) {
  // origin = bottom centre of the cake plate
  const lw = getLW();
  let out = ell(0, 0, 190, 26, '#ffffff') ;
  const layers = ['#ff4d5e', '#ff9a2e', '#ffd93b', '#4cc35b', '#3f8cff'];
  const lh = 52, w = 150;
  if (o.squashed) {
    out += path('M -170,-4 C -150,-70 -60,-90 0,-80 C 70,-90 160,-60 172,-4 Z', '#b07cff');
    layers.forEach((c, i) => { out += path(require('./lib').splatPath(-110 + i * 55, -36 - (i % 2) * 18, 28, i + 3), c, { sw: lw * 0.8 }); });
    out += circ(30, -96, 16, '#e8394a');
    return g(out, `translate(${n(x)} ${n(y)}) scale(${s})`);
  }
  layers.forEach((c, i) => {
    const yy = -lh * (i + 1) - 10;
    const ww = w - i * 10;
    out += rect(-ww, yy, ww * 2, lh, 10, c);
    out += rect(-ww + 8, yy + 6, ww * 2 - 16, 8, 4, lighten(c, 0.35), { stroke: false });
  });
  // purple icing with drips
  const top = -lh * 5 - 10, tw = w - 40;
  out += path(`M ${-tw - 6},${top + 6} C ${-tw},${top - 40} ${tw},${top - 40} ${tw + 6},${top + 6} L ${tw + 6},${top + 26} q -12,30 -24,0 q -18,22 -36,0 q -14,36 -30,0 q -20,24 -40,0 q -14,34 -30,0 q -18,22 -36,0 q -16,30 -32,0 q -14,24 -28,0 L ${-tw - 6},${top + 26} Z`, '#9b5de5');
  out += path(`M ${-tw + 20},${top - 14} Q 0,${top - 30} ${tw - 30},${top - 16}`, 'none', { stroke: '#d4b8ff', sw: lw * 1.2 });
  // sprinkles
  [[-60, -18], [-20, -24], [30, -20], [70, -14], [0, -10], [-80, -8]].forEach(([a, b], i) => { out += rect(a, top + b, 14, 5, 2.5, ['#ffffff', '#ffd93b', '#ff8fc1', '#4cc35b'][i % 4], { stroke: false, attrs: `transform="rotate(${i * 40} ${a} ${top + b})"` }); });
  // candles
  if (o.candles !== false) {
    [-60, -20, 20, 60].forEach((cx, i) => {
      const c = ['#ff8fc1', '#4dabf7', '#ffd93b', '#7ed957'][i];
      out += rect(cx - 7, top - 86, 14, 64, 4, c) + line(`M ${cx - 6},${top - 70} L ${cx + 6},${top - 60} M ${cx - 6},${top - 50} L ${cx + 6},${top - 40}`, '#ffffff', lw * 0.6);
      out += path(`M ${cx},${top - 120} C ${cx + 14},${top - 100} ${cx + 10},${top - 86} ${cx},${top - 86} C ${cx - 10},${top - 86} ${cx - 14},${top - 100} ${cx},${top - 120} Z`, '#ffb020', { sw: lw * 0.6 });
      out += path(`M ${cx},${top - 108} C ${cx + 6},${top - 98} ${cx + 4},${top - 92} ${cx},${top - 92} C ${cx - 4},${top - 92} ${cx - 6},${top - 98} ${cx},${top - 108} Z`, '#fff3b0', { stroke: false });
    });
  }
  if (o.text) out += `<text x="0" y="${-lh * 2.4}" text-anchor="middle" font-family="Luckiest Guy" font-size="26" fill="#ffffff" stroke="${OUT}" stroke-width="5" paint-order="stroke">${esc(o.text)}</text>`;
  return g(out, `translate(${n(x)} ${n(y)}) scale(${s})`);
}
function table(x, y, w = 420, s = 1) {
  const lw = getLW();
  let o = rect(-w / 2 + 30, 0, 22, 150, 6, '#8b5a3c') + rect(w / 2 - 52, 0, 22, 150, 6, '#8b5a3c');
  const cloth = `M ${-w / 2 - 20},-10 L ${w / 2 + 20},-10 L ${w / 2 + 34},90 L ${-w / 2 - 34},90 Z`;
  o += path(cloth, '#ffffff');
  let checks = '';
  for (let i = -12; i < 12; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) checks += `<rect x="${i * 25 + j * 3}" y="${-10 + j * 25}" width="25" height="25" fill="#ff6f7a"/>`;
  o += clipTo(`<path d="${cloth}"/>`, checks) + path(cloth, 'none');
  return g(o, `translate(${n(x)} ${n(y)}) scale(${s})`);
}
function bowl(x, y, s = 1, col = '#4dabf7', batter = '#fff1c2') {
  const lw = getLW();
  const o = ell(0, -60, 90, 20, batter) + path('M -90,-60 Q -84,10 0,12 Q 84,10 90,-60 Q 0,-40 -90,-60 Z', col) + line('M -70,-36 Q 0,-14 70,-36', lighten(col, 0.4), lw) + line('M 40,-70 L 100,-150', '#c9ced9', lw * 1.6) + path('M 92,-150 C 70,-190 140,-200 120,-150 Z', 'none', { stroke: '#c9ced9', sw: lw * 0.9 });
  return g(o, `translate(${n(x)} ${n(y)}) scale(${s})`);
}
function balloons(x, y, s = 1, cols = ['#ff4d5e', '#ffd93b', '#3f8cff', '#4cc35b', '#9b5de5'], seed = 2) {
  const R = rng(seed);
  const lw = getLW();
  let o = '';
  cols.forEach((c, i) => {
    const bx = (i - (cols.length - 1) / 2) * 56 + R.range(-10, 10), by = -220 - R.range(0, 90);
    o += line(`M 0,0 Q ${n(bx * 0.6)},${n(by * 0.5)} ${n(bx)},${n(by + 50)}`, OUT, lw * 0.6);
    o += ell(bx, by, 40, 50, c) + path(`M ${bx - 7},${by + 52} L ${bx + 7},${by + 52} L ${bx},${by + 44} Z`, c, { sw: lw * 0.6 }) + ell(bx - 14, by - 18, 8, 14, lighten(c, 0.5), { stroke: false, attrs: `transform="rotate(25 ${bx - 14} ${by - 18})"` });
  });
  return g(o, `translate(${n(x)} ${n(y)}) scale(${s})`);
}
function bunting(x1, y1, x2, y2, sag = 60, cols = ['#ff4d5e', '#ff9a2e', '#ffd93b', '#4cc35b', '#3f8cff', '#9b5de5']) {
  const lw = getLW();
  let o = line(`M ${x1},${y1} Q ${(x1 + x2) / 2},${(y1 + y2) / 2 + sag * 2} ${x2},${y2}`, OUT, lw * 0.6);
  const N = Math.max(4, Math.round(Math.hypot(x2 - x1, y2 - y1) / 70));
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N;
    const px = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * ((x1 + x2) / 2) + t * t * x2;
    const py = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * ((y1 + y2) / 2 + sag * 2) + t * t * y2;
    o += path(`M ${n(px - 24)},${n(py)} L ${n(px + 24)},${n(py)} L ${n(px)},${n(py + 48)} Z`, cols[i % cols.length], { sw: lw * 0.6 });
  }
  return o;
}
function banner(x, y, w, h, text, col = '#ff8fc1', size = 40, o = {}) {
  const lw = getLW();
  let s = '';
  s += path(`M ${x - w / 2 - 50},${y + 10} L ${x - w / 2},${y} L ${x - w / 2},${y + h} L ${x - w / 2 - 50},${y + h + 10} L ${x - w / 2 - 30},${y + h / 2 + 5} Z`, darken(col, 0.2));
  s += path(`M ${x + w / 2 + 50},${y + 10} L ${x + w / 2},${y} L ${x + w / 2},${y + h} L ${x + w / 2 + 50},${y + h + 10} L ${x + w / 2 + 30},${y + h / 2 + 5} Z`, darken(col, 0.2));
  s += path(`M ${x - w / 2},${y} Q ${x},${y + 16} ${x + w / 2},${y} L ${x + w / 2},${y + h} Q ${x},${y + h + 16} ${x - w / 2},${y + h} Z`, col);
  s += `<text x="${x}" y="${y + h / 2 + size * 0.36 + 6}" text-anchor="middle" font-family="Luckiest Guy" font-size="${size}" fill="${o.textFill || '#ffffff'}" stroke="${OUT}" stroke-width="${n(size * 0.14)}" paint-order="stroke">${esc(text)}</text>`;
  return s;
}
function present(x, y, s = 1, col = '#3f8cff', rib = '#ffd93b') {
  const o = rect(-40, -70, 80, 70, 6, col) + rect(-8, -70, 16, 70, 2, rib, { stroke: false }) + rect(-46, -86, 92, 22, 6, col) + rect(-8, -86, 16, 22, 2, rib, { stroke: false }) +
    path('M 0,-86 C -30,-120 -50,-96 -20,-86 Z M 0,-86 C 30,-120 50,-96 20,-86 Z', rib, { sw: getLW() * 0.7 });
  return g(o, `translate(${n(x)} ${n(y)}) scale(${s})`);
}
function confetti(seed, count = 40, area = [0, 0, 1000, 600]) {
  const R = rng(seed);
  let s = '';
  for (let i = 0; i < count; i++) {
    const x = R.range(area[0], area[2]), y = R.range(area[1], area[3]);
    const c = R.pick(['#ff4d5e', '#ff9a2e', '#ffd93b', '#4cc35b', '#3f8cff', '#9b5de5', '#ff6fb5']);
    s += R() < 0.6 ? rect(x, y, 16, 8, 3, c, { sw: getLW() * 0.35, attrs: `transform="rotate(${R.int(0, 180)} ${n(x)} ${n(y)})"` }) : circ(x, y, 6, c, { sw: getLW() * 0.35 });
  }
  return s;
}
function bushDisguise(x, y, s = 1, o = {}) {
  // rabbit hiding in a bush: ears poke through the top, eyes peek out, tiptoe feet below
  const lw = getLW();
  let out = '';
  const fur = '#c2bcd8';
  const ear = (tx, ty, rot) => g(path('M -22,0 C -27,-50 -19,-120 0,-122 C 19,-120 27,-50 22,0 Z', fur) + path('M -10,-12 C -13,-50 -9,-100 0,-102 C 9,-100 13,-50 10,-12 Z', '#f4a8c4', { stroke: false }), `translate(${tx} ${ty}) rotate(${rot})`);
  out += ear(-30, -230, -12) + ear(30, -232, 10);
  out += g(ell(0, 0, 36, 14, fur), 'translate(-40 -12) rotate(24)') + g(ell(0, 0, 40, 15, fur), 'translate(50 -12) rotate(20)');
  const cs = [[-90, -80, 60], [-40, -150, 72], [40, -150, 72], [90, -80, 60], [0, -70, 70], [-60, -40, 40], [60, -40, 40]];
  out += blob(cs.map(([cx, cy, r]) => ({ cx, cy, r })), '#4bb35a');
  out += clipTo(cs.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`).join(''), ell(-60, -30, 110, 50, darken('#4bb35a', 0.15), { stroke: false }) + [[-70, -170], [60, -190], [100, -100], [-110, -100], [0, -40]].map(([a, b], i) => g(path('M 0,0 C 6,-14 22,-14 26,0 C 18,10 6,10 0,0 Z', '#7ed957', { sw: lw * 0.5 }), `translate(${a} ${b}) rotate(${i * 70})`)).join(''));
  // peeking face gap
  out += ell(8, -150, 66, 34, '#2d6b3a', { sw: lw * 0.8 });
  const { eye: E } = require('./lib');
  out += E(-14, -152, 16, 18, { look: o.look || [0.8, 0], lid: 0.4, lidTilt: 4, lidColor: fur }) + E(34, -152, 17, 19, { look: o.look || [0.8, 0], lid: 0.4, lidTilt: -4, lidColor: fur });
  out += line('M -34,-178 L 2,-168 M 18,-168 L 56,-180', OUT, lw * 1.6);
  return g(out, `translate(${n(x)} ${n(y)}) scale(${s})`);
}

// ---------------------------------------------------------------- Book 4 props
function box(x, y, w = 160, h = 120, col = '#e8394a') {
  const lw = getLW();
  return rect(x - w / 2, y - h, w, h, 6, col) + line(`M ${x - w / 2 + 8},${y - h * 0.5} L ${x + w / 2 - 8},${y - h * 0.5}`, darken(col, 0.25), lw * 0.7) +
    line(`M ${x - w / 2 + 10},${y - h + 10} L ${x + w / 2 - 10},${y - 10} M ${x + w / 2 - 10},${y - h + 10} L ${x - w / 2 + 10},${y - 10}`, darken(col, 0.2), lw * 0.7) + rect(x - w / 2, y - h, w, h, 6, 'none');
}
function bucket(x, y, w = 110, h = 100, col = '#3f8cff') {
  // upside down bucket: wide at bottom
  const lw = getLW();
  return path(`M ${x - w / 2},${y} L ${x - w * 0.36},${y - h} L ${x + w * 0.36},${y - h} L ${x + w / 2},${y} Z`, col) + line(`M ${x - w * 0.45},${y - h * 0.25} L ${x + w * 0.45},${y - h * 0.25}`, darken(col, 0.25), lw * 0.7) +
    line(`M ${x - w * 0.5},${y - 8} C ${x - w * 0.9},${y + 30} ${x + w * 0.9},${y + 30} ${x + w * 0.5},${y - 8}`, '#9aa0aa', lw * 0.8);
}
function teapot(x, y, s = 1, col = '#ffd93b') {
  const lw = getLW();
  const o = path('M 50,-40 C 90,-46 96,-80 116,-92 C 112,-70 100,-30 60,-16 Z', col) + path('M -56,-60 C -100,-70 -100,-10 -56,-20', 'none', { sw: lw * 3.2 }) + path('M -56,-60 C -100,-70 -100,-10 -56,-20', 'none', { stroke: col, sw: lw * 1.6 }) +
    path('M -62,0 C -80,-60 -50,-100 0,-100 C 50,-100 80,-60 62,0 Z', col) + ell(0, -100, 40, 10, darken(col, 0.1)) + circ(0, -114, 10, darken(col, 0.1)) + circ(-20, -56, 9, '#ff6fa8', { stroke: false }) + circ(14, -46, 7, '#ffffff', { stroke: false });
  return g(o, `translate(${n(x)} ${n(y)}) scale(${s})`);
}
function bobbleHat(x, y, s = 1, col = '#4cc35b', rot = 0) {
  const o = path('M -56,0 C -60,-70 60,-70 56,0 Z', col) + rect(-62, -8, 124, 22, 10, lighten(col, 0.3)) + blob([{ cx: 0, cy: -66, r: 18 }, { cx: -10, cy: -60, r: 12 }, { cx: 10, cy: -60, r: 12 }], '#ffffff') + line('M -30,-40 L -24,-10 M 0,-50 L 0,-12 M 30,-40 L 24,-10', darken(col, 0.2), getLW() * 0.6);
  return g(o, `translate(${n(x)} ${n(y)}) rotate(${rot}) scale(${s})`);
}
function net(x, y, s = 1, rot = 0) {
  const lw = getLW();
  let o = rect(-6, 0, 12, 200, 5, '#8b5a3c') + circ(0, -60, 58, 'none', { sw: lw * 1.4 });
  let mesh = '';
  for (let i = -60; i <= 60; i += 20) mesh += line(`M ${i},-120 L ${i + 30},40 M ${i},-120 L ${i - 30},40`, '#ffffff', lw * 0.4);
  o += clipTo('<path d="M -58,-60 A 58 58 0 0 0 58,-60 Q 30,40 0,50 Q -30,40 -58,-60 Z"/>', mesh) + path('M -58,-60 Q -30,40 0,50 Q 30,40 58,-60', 'none', { sw: lw * 0.6 });
  return g(o, `translate(${n(x)} ${n(y)}) rotate(${rot}) scale(${s})`);
}
function splash(x, y, s = 1, col = '#8fd3ff') {
  const lw = getLW();
  let o = path('M -130,0 C -120,-30 -104,-24 -96,-62 C -84,-30 -70,-26 -56,-80 C -44,-34 -30,-30 -14,-70 C -2,-30 10,-28 26,-86 C 40,-34 54,-30 70,-66 C 82,-30 96,-28 106,-56 C 112,-24 124,-20 130,0 Z', col, { sw: lw });
  [[-130, -150, 12], [-60, -190, 14], [40, -210, 12], [120, -160, 13], [150, -80, 9], [-160, -70, 10]].forEach(([a, b, r]) => { o += path(`M ${a},${b - r * 1.4} C ${a + r},${b - r * 0.2} ${a + r},${b + r} ${a},${b + r} C ${a - r},${b + r} ${a - r},${b - r * 0.2} ${a},${b - r * 1.4} Z`, col, { sw: lw * 0.7 }); });
  o += line('M -80,-40 Q -60,-70 -50,-90 M 30,-50 Q 40,-90 46,-110', '#ffffff', lw * 0.9);
  return g(o, `translate(${n(x)} ${n(y)}) scale(${s})`);
}
function towel(x, y, s = 1, col = '#ff8fc1') {
  const o = path('M -60,0 C -70,-80 70,-80 60,0 L 70,40 L -70,40 Z', col) + line('M -60,20 L 64,20', '#ffffff', getLW() * 1.2);
  return g(o, `translate(${n(x)} ${n(y)}) scale(${s})`);
}

// ---------------------------------------------------------------- Book 5 props
function raceBanner(x, y, w, text, col = '#ff4d5e', o = {}) {
  const lw = getLW();
  const h = o.h || 300;
  let s = rect(x - w / 2 - 14, y - h, 28, h, 10, '#f4e2c1') + rect(x + w / 2 - 14, y - h, 28, h, 10, '#f4e2c1');
  s += circ(x - w / 2, y - h - 8, 16, col) + circ(x + w / 2, y - h - 8, 16, col);
  s += banner(x, y - h + 10, w - 60, 80, text, col, 52, o);
  if (o.tape) s += path(`M ${x - w / 2},${y - 120} Q ${x},${y - 100} ${x + w / 2},${y - 120} L ${x + w / 2},${y - 104} Q ${x},${y - 84} ${x - w / 2},${y - 104} Z`, o.tapeCol || '#ffd93b', { sw: lw * 0.6 });
  return s;
}
function trophy(x, y, s = 1, shine = true) {
  const lw = getLW();
  let o = rect(-60, -40, 120, 40, 8, '#8b5a3c') + rect(-44, -70, 88, 32, 6, GOLD) + rect(-12, -120, 24, 54, 6, GOLD);
  o += path('M -80,-260 L 80,-260 C 80,-170 40,-130 0,-124 C -40,-130 -80,-170 -80,-260 Z', GOLD);
  o += path('M -80,-240 C -140,-240 -130,-160 -60,-160', 'none', { sw: lw * 3 }) + path('M -80,-240 C -140,-240 -130,-160 -60,-160', 'none', { stroke: GOLD, sw: lw * 1.4 });
  o += path('M 80,-240 C 140,-240 130,-160 60,-160', 'none', { sw: lw * 3 }) + path('M 80,-240 C 140,-240 130,-160 60,-160', 'none', { stroke: GOLD, sw: lw * 1.4 });
  o += clipTo('<path d="M -80,-260 L 80,-260 C 80,-170 40,-130 0,-124 C -40,-130 -80,-170 -80,-260 Z"/>', ell(-50, -180, 30, 90, GOLD_SH, { stroke: false }) + path('M 30,-246 C 40,-200 30,-170 14,-150', 'none', { stroke: '#fff3c4', sw: lw * 1.8 }));
  o += ell(0, -260, 80, 14, darken(GOLD, 0.1)) + path(star(0, -196, 26, 5, 0.48), '#ffe98a', { sw: lw * 0.6 });
  if (shine) o += sparkle(70, -290, 20, '#fff3b0', { sw: lw * 0.6 }) + sparkle(-90, -120, 13, '#fff3b0', { sw: lw * 0.5 });
  return g(o, `translate(${n(x)} ${n(y)}) scale(${s})`);
}
function vines(x, y, w, h, seed = 4) {
  const R = rng(seed);
  const lw = getLW();
  let s = '';
  for (let k = 0; k < 4; k++) {
    const pts = [];
    for (let i = 0; i <= 6; i++) pts.push([x + (i / 6) * w, y + R.range(-h / 2, h / 2)]);
    s += line(smoothPath(pts), '#3d9a3a', lw * 1.5);
    pts.slice(1, -1).forEach(([px, py], i) => { s += g(path('M 0,0 C 6,-14 22,-14 26,0 C 18,10 6,10 0,0 Z', '#5cbf4a', { sw: lw * 0.6 }), `translate(${n(px)} ${n(py)}) rotate(${R.int(0, 360)})`); });
  }
  return s;
}
function zzz(x, y, size = 40) {
  return [0, 1, 2].map((i) => `<text x="${n(x + i * size * 0.7)}" y="${n(y - i * size * 0.8)}" font-family="Luckiest Guy" font-size="${n(size * (1 + i * 0.25))}" fill="#bfe3ff" stroke="${OUT}" stroke-width="${n(size * 0.12)}" paint-order="stroke">Z</text>`).join('');
}
function speedLines(x, y, len = 120, count = 4, dir = -1) {
  let s = '';
  for (let i = 0; i < count; i++) s += line(`M ${n(x)},${n(y + i * 26)} l ${n(dir * (len - i * 18))},0`, '#ffffff', getLW() * 1.2);
  return s;
}
function flagPole(x, y, s = 1, col = '#ff4d5e') {
  return g(rect(-5, -200, 10, 200, 4, '#f4e2c1') + path('M 5,-196 L 90,-170 L 5,-140 Z', col), `translate(${n(x)} ${n(y)}) scale(${s})`);
}

// ---------------------------------------------------------------- extra bits
function rainbowArc(cx, cy, r, w = 26, cols = RAINBOW) {
  const lw = getLW();
  const arc = (rr) => `M ${n(cx - rr)},${n(cy)} A ${n(rr)} ${n(rr)} 0 0 1 ${n(cx + rr)},${n(cy)}`;
  let s = line(arc(r - (w * (cols.length - 1)) / 2), OUT, w * cols.length + lw * 2);
  cols.forEach((c, i) => { s += line(arc(r - i * w), c, w + 0.6); });
  return s.replace(/stroke-linecap="round"/g, 'stroke-linecap="butt"');
}
function spanner(x, y, s = 1, rot = 0) {
  const o = rect(-8, 0, 16, 110, 7, '#9aa3b5') + path('M -26,-10 C -30,-40 -10,-50 -6,-34 L -6,-12 L 6,-12 L 6,-34 C 10,-50 30,-40 26,-10 C 20,6 -20,6 -26,-10 Z', '#9aa3b5');
  return g(o, `translate(${n(x)} ${n(y)}) rotate(${rot}) scale(${s})`);
}
function rainCloud(x, y, s = 1) {
  const lw = getLW();
  const c = [[0, 0, 38], [38, -18, 46], [82, -4, 40], [-30, 8, 28], [44, 14, 34], [86, 16, 28]];
  let o = blob(c.map(([cx, cy, r]) => ({ cx: x + cx * s, cy: y + cy * s, r: r * s })), '#9aa0b5', { stroke: '#5d6078', sw: lw * 0.8 });
  [[-10, 60], [30, 80], [70, 58], [50, 120], [0, 118], [90, 104]].forEach(([dx, dy]) => { o += path(`M ${n(x + dx * s)},${n(y + dy * s)} q ${n(6 * s)},${n(12 * s)} 0,${n(18 * s)} q ${n(-6 * s)},${n(-6 * s)} 0,${n(-18 * s)} Z`, '#7cc6ff', { sw: lw * 0.6 }); });
  return o;
}
function tear(x, y, s = 1) {
  return path(`M ${n(x)},${n(y)} q ${n(9 * s)},${n(16 * s)} 0,${n(24 * s)} q ${n(-9 * s)},${n(-8 * s)} 0,${n(-24 * s)} Z`, '#8fd3ff', { sw: getLW() * 0.6 });
}
function steam(x, y, s = 1) {
  const lw = getLW();
  return line(`M ${n(x)},${n(y)} l ${n(-14 * s)},${n(-16 * s)} l ${n(14 * s)},${n(-8 * s)} l ${n(-14 * s)},${n(-18 * s)} M ${n(x + 34 * s)},${n(y - 6 * s)} l ${n(-8 * s)},${n(-20 * s)} l ${n(16 * s)},${n(-6 * s)} l ${n(-8 * s)},${n(-22 * s)}`, OUT, lw);
}
function cracks(x, y, s = 1) {
  return line(`M ${n(x)},${n(y)} l ${n(30 * s)},${n(-20 * s)} l ${n(10 * s)},${n(24 * s)} l ${n(34 * s)},${n(-10 * s)} M ${n(x + 30 * s)},${n(y - 20 * s)} l ${n(6 * s)},${n(-30 * s)} M ${n(x + 40 * s)},${n(y + 4 * s)} l ${n(-8 * s)},${n(30 * s)}`, OUT, getLW() * 0.9);
}
function motion(x, y, s = 1, dir = 1) {
  const lw = getLW();
  return line(`M ${n(x)},${n(y)} q ${n(dir * 20 * s)},${n(-10 * s)} ${n(dir * 30 * s)},0 M ${n(x - dir * 6 * s)},${n(y + 20 * s)} q ${n(dir * 20 * s)},${n(-10 * s)} ${n(dir * 30 * s)},0`, OUT, lw * 0.8);
}
function puddle(x, y, rx = 120, ry = 26, col = '#8fd3ff') {
  return ell(x, y, rx, ry, col, { sw: getLW() * 0.8 }) + line(`M ${n(x - rx * 0.5)},${n(y - ry * 0.2)} q ${n(rx * 0.2)},${n(-ry * 0.3)} ${n(rx * 0.4)},0`, '#ffffff', getLW() * 0.8);
}
function log(x, y, w = 300, s = 1) {
  const lw = getLW();
  return rect(x - w / 2, y - 60 * s, w, 60 * s, 30 * s, '#a0663a') + ell(x + w / 2 - 26 * s, y - 30 * s, 24 * s, 30 * s, '#e0b483') + ell(x + w / 2 - 26 * s, y - 30 * s, 12 * s, 16 * s, 'none', { stroke: '#a0663a', sw: lw * 0.6 }) + line(`M ${n(x - w / 2 + 30)},${n(y - 40 * s)} l 80,0 M ${n(x - 40)},${n(y - 20 * s)} l 90,0`, darken('#a0663a', 0.25), lw * 0.7);
}

module.exports = {
  rainbowArc, spanner, rainCloud, tear, steam, cracks, motion, puddle, log,
  GOLD, SILVER, RAINBOW, esc, sfx, label, bubble, machine, streams, burst, splatShape, spoon, button, coin, key, shinyPile, magnifier, nightcap,
  cello, bow, notes, pie, numbers, cake, table, bowl, balloons, bunting, banner, present, confetti, bushDisguise,
  box, bucket, teapot, bobbleHat, net, splash, towel, raceBanner, trophy, vines, zzz, speedLines, flagPole,
};
