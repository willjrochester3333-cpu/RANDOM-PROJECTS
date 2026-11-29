'use strict';
// Scene kit: every illustrated page is a function (K) => svg, drawn in a 1000x1000 "trim" space.
const L = require('./lib');
const C = require('./characters');
const S = require('./scenery');
const P = require('./props');

const BASE_LW = 5; // line width for scenery on the page

const CHAR = { rabbit: C.rabbit, magpire: C.magpire, fox: C.fox, frog: C.frog, bee: C.bee, ladybird: C.ladybird, bluebird: C.bluebird, snail: C.snail, sid: C.snail };
const SHADOW_W = { rabbit: 120, magpire: 110, fox: 90, frog: 110, bee: 50, ladybird: 70, bluebird: 70, snail: 100, sid: 100 };
const FLOATERS = new Set(['bee']);

function makeKit() {
  const K = {
    L, C, S, P,
    groundCol: S.GRASS,
    lw: BASE_LW,
  };
  K.at = (svg, x, y, s = 1, rot = 0, flip = false) => `<g transform="${L.T(x, y, s, rot, flip)}">${svg}</g>`;
  K.withLW = (w, fn) => { const o = L.setLW(w); const r = fn(); L.setLW(o); return r; };
  K.scaled = (s, fn) => K.withLW(BASE_LW / Math.pow(s, 0.6), fn);

  // character placement. o: options for the character + x,y,s,flip,rot,shadow
  K.put = (name, o = {}) => {
    const fn = CHAR[name];
    const { x = 500, y = 900, s = 0.7, flip = false, rot = 0, shadow = true } = o;
    const lw = 6 / Math.pow(s, 0.45);
    let out = '';
    if (shadow && !FLOATERS.has(name) && o.legs !== 'fly') {
      out += L.ell(x + (flip ? -1 : 1) * 6 * s, y - 2, (SHADOW_W[name] || 90) * s * 1.15, 16 * s + 4, L.darken(K.groundCol, 0.14), { stroke: false });
    }
    const old = L.setLW(lw);
    const body = fn(o) + (o.extra || '');
    L.setLW(old);
    return out + `<g transform="${L.T(x, y, s, rot, flip)}">${body}</g>`;
  };
  K.hands = (name, arms) => (CHAR[name].hands ? CHAR[name].hands(arms) : null);

  // backgrounds -------------------------------------------------------------
  K.bg = (kind = 'day', o = {}) => K.withLW(BASE_LW, () => {
    const night = kind === 'night';
    let s = S.sky(night ? 'night' : kind === 'party' ? 'party' : kind === 'morning' ? 'morning' : kind === 'dusk' ? 'dusk' : 'day');
    if (night) {
      s += S.stars(o.seed || 7, o.stars ?? 22, [20, 250, 980, (o.horizon || 640) - 80]);
      if (o.moon) s += S.moon(o.moon.x, o.moon.y, o.moon.r || 90, o.moon.face || 'smile');
    } else {
      if (o.sun) s += S.sun(o.sun.x, o.sun.y, o.sun.r || 54, o.sun.face !== false);
      (o.clouds || [[120, 150, 0.8], [760, 230, 0.6]]).forEach(([x, y, sc]) => { s += S.cloud(x, y, sc, night ? '#3c4f9a' : '#ffffff', night ? '#22306e' : '#9cc6ea'); });
    }
    const hz = o.horizon || 640;
    if (o.hills !== false) {
      s += S.hills(hz - 40, night ? '#2b3b86' : '#b6e3a6', 70, (o.seed || 1) + 1, night ? '#1b2766' : '#86bf7e', 3);
      if (o.farTrees !== false) s += S.forestRow(hz - 10, (o.seed || 1) + 5, { night, count: o.farCount || 9, scale: 0.36 });
      s += S.hills(hz + 30, night ? '#23407a' : '#95d585', 40, (o.seed || 1) + 2, night ? '#16285e' : '#6fb45f', 4);
    }
    K.groundCol = o.groundCol || (night ? '#2d6b52' : S.GRASS);
    s += S.ground(o.groundY || hz + 70, K.groundCol, (o.seed || 1) + 3);
    if (o.path) s += S.dirtPath(o.path[0], hz + 80, o.path[1], 1000, 50, 300, night ? '#8a7a72' : '#f1d398');
    if (o.scatter !== false) s += S.scatter((o.seed || 1) + 9, Object.assign({ y0: (o.groundY || hz + 70) + 30, y1: 1000 }, o.scatter || {}));
    if (night && o.fireflies) for (let i = 0; i < o.fireflies; i++) { const R = L.rng(i + 3); s += S.firefly(R.range(40, 960), R.range(hz - 60, hz + 200), '#2d6b52'); }
    return s;
  });

  K.tree = (x, y, s, o = {}) => K.withLW(BASE_LW, () => S.tree(x, y, s, o));
  K.trees = (list) => list.map(([x, y, s, o]) => K.tree(x, y, s, o || {})).join('');
  K.bush = (x, y, s = 1, col, berries, seed) => K.withLW(BASE_LW, () => S.bush(x, y, s, col, berries, seed));
  K.flower = (x, y, s = 1, col) => K.withLW(BASE_LW, () => S.flower(x, y, s, col));
  K.mushroom = (x, y, s = 1, col) => K.withLW(BASE_LW, () => S.mushroom(x, y, s, col));
  K.scatter = (seed, o) => K.withLW(BASE_LW, () => S.scatter(seed, o));
  K.pond = (cx, cy, rx, ry, o) => K.withLW(BASE_LW, () => S.pond(cx, cy, rx, ry, o));
  K.reeds = (x, y, s) => K.withLW(BASE_LW, () => S.reeds(x, y, s));
  K.ripples = (x, y, r, c) => K.withLW(BASE_LW, () => S.ripples(x, y, r, c));
  K.moon = (x, y, r, face) => K.withLW(BASE_LW, () => S.moon(x, y, r, face));
  K.stars = (seed, count, area, col) => K.withLW(BASE_LW, () => S.stars(seed, count, area, col));
  K.sun = (x, y, r, face) => K.withLW(BASE_LW, () => S.sun(x, y, r, face));
  K.cloud = (x, y, s, col, st) => K.withLW(BASE_LW, () => S.cloud(x, y, s, col, st));
  K.nestTree = (x, y, s, o) => K.withLW(BASE_LW, () => S.nestTree(x, y, s, o));
  K.nest = (x, y, s, shiny) => K.withLW(BASE_LW, () => S.nest(x, y, s, shiny));
  K.burrow = (x, y, s, sign) => K.withLW(BASE_LW, () => S.burrow(x, y, s, sign));
  K.signpost = (x, y, s, boards) => K.withLW(BASE_LW, () => S.signpost(x, y, s, boards));
  K.firefly = (x, y, c) => S.firefly(x, y, c);

  // props: K.prop('cake', s, ...args) — s is used for line-width compensation only
  K.prop = (name, s, ...args) => K.scaled(s, () => P[name](...args));
  K.sfx = (text, x, y, size, o) => P.sfx(text, x, y, size, o);
  K.machine = (x, y, s, o) => `<g transform="translate(${x} ${y}) scale(${s})">${K.scaled(s, () => P.machine(o))}</g>`;
  K.crown = (x, y, s = 1, rot = 0, grey = false) => K.withLW(BASE_LW, () => C.crown(x, y, s, rot, grey));
  K.sparkle = (x, y, r, col = '#fff3b0') => L.sparkle(x, y, r, col, { sw: 3 });
  K.bubble = (x, y, w, h, lines, tail, o) => K.withLW(4, () => P.bubble(x, y, w, h, lines, tail, o));
  K.raw = L.raw;
  return K;
}

// Build the art for one page. spec.art is (K) => svg. spec.grey: colour families to drain.
function renderArt(spec) {
  const K = makeKit();
  let svg = spec.art(K);
  if (spec.grey) svg = L.colourFilter(svg, spec.grey);
  return svg;
}

module.exports = { makeKit, renderArt, BASE_LW };
