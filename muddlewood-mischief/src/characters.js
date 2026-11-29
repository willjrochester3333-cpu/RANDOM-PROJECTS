'use strict';
// The Muddlewood cast. Every character is drawn facing RIGHT with feet at (0,0).
// Options: expr (expression), arms / wing (pose), legs, plus props & costumes.
const {
  OUT, getLW, path, ell, circ, rect, line, g, tube, clipTo, blob, sparkle, eye, mix, darken, lighten, n, smoothPath,
} = require('./lib');

const MOUTH_IN = '#6e1f3c';
const TONGUE = '#ff7f9f';
const CHEEK = '#f7a6c3';
const GOLD = '#f6c344', GOLD_SH = '#dc9a20';

// ---------------------------------------------------------------- shared bits
function crown(cx, cy, scale = 1, rot = 0, grey = false) {
  const lw = getLW() / scale;
  const gold = grey ? '#a9a9b3' : GOLD, sh = grey ? '#8d8d98' : GOLD_SH;
  const s =
    path('M -36,-4 L -42,-50 L -18,-22 L 0,-64 L 18,-22 L 42,-50 L 36,-4 Z', gold, { sw: lw }) +
    circ(-42, -52, 7, gold, { sw: lw }) + circ(0, -66, 8, gold, { sw: lw }) + circ(42, -52, 7, gold, { sw: lw }) +
    rect(-38, -8, 76, 24, 5, gold, { sw: lw }) +
    rect(-34, 6, 68, 7, 3, sh, { stroke: false }) +
    circ(-19, 4, 5.5, grey ? '#9a9aa5' : '#e8394a', { sw: lw * 0.6 }) +
    circ(0, 4, 6.5, grey ? '#9a9aa5' : '#3a86ff', { sw: lw * 0.6 }) +
    circ(19, 4, 5.5, grey ? '#9a9aa5' : '#e8394a', { sw: lw * 0.6 }) +
    path('M -26,-2 L 22,-2', 'none', { stroke: '#fff3c4', sw: lw * 0.9 });
  return g(s, `translate(${n(cx)} ${n(cy)}) rotate(${rot}) scale(${scale})`);
}

function partyHat(cx, cy, scale = 1, rot = 0, c1 = '#ff5fa2', c2 = '#ffd23f') {
  const lw = getLW() / scale;
  const cone = 'M -30,0 L 0,-88 L 30,0 Q 0,10 -30,0 Z';
  const stripes = line('M -22,-24 L 22,-24', c2, 12) + line('M -14,-50 L 14,-50', c2, 10);
  const s = path(cone, c1, { sw: lw }) + clipTo(`<path d="${cone}"/>`, stripes) + path(cone, 'none', { sw: lw }) +
    blob([{ cx: 0, cy: -92, r: 12 }, { cx: -8, cy: -98, r: 8 }, { cx: 8, cy: -99, r: 8 }], '#ffffff', { sw: lw });
  return g(s, `translate(${n(cx)} ${n(cy)}) rotate(${rot}) scale(${scale})`);
}

function monocle(cx, cy, r) {
  const lw = getLW();
  return circ(cx, cy, r, 'none', { sw: lw * 2.6 }) + circ(cx, cy, r, 'none', { stroke: GOLD, sw: lw * 1.2 }) +
    line(`M ${n(cx - r * 0.45)},${n(cy - r * 0.55)} Q ${n(cx - r * 0.1)},${n(cy - r * 0.8)} ${n(cx + r * 0.3)},${n(cy - r * 0.62)}`, '#ffffff', lw * 0.7);
}

// little cartoon mouth set used by the friends
function simpleMouth(type, x, y, w, lw) {
  const h = w * 0.5;
  switch (type) {
    case 'smile': return line(`M ${n(x - w / 2)},${n(y - h * 0.2)} Q ${n(x)},${n(y + h * 0.8)} ${n(x + w / 2)},${n(y - h * 0.2)}`, OUT, lw);
    case 'talk':
    case 'laugh':
    case 'cheer': {
      const k = type === 'talk' ? 0.8 : 1.25;
      const d = `M ${n(x - w / 2)},${n(y - h * 0.25)} Q ${n(x)},${n(y - h * 0.05)} ${n(x + w / 2)},${n(y - h * 0.25)} Q ${n(x + w * 0.38)},${n(y + h * k)} ${n(x)},${n(y + h * k)} Q ${n(x - w * 0.38)},${n(y + h * k)} ${n(x - w / 2)},${n(y - h * 0.25)} Z`;
      const tongue = ell(x, y + h * k * 0.85, w * 0.24, h * 0.32, TONGUE, { stroke: false });
      return path(d, MOUTH_IN, { sw: lw }) + clipTo(`<path d="${d}"/>`, tongue) + path(d, 'none', { sw: lw });
    }
    case 'o': return ell(x, y + h * 0.3, w * 0.2, h * 0.42, MOUTH_IN, { sw: lw });
    case 'frown': return line(`M ${n(x - w * 0.4)},${n(y + h * 0.5)} Q ${n(x)},${n(y - h * 0.35)} ${n(x + w * 0.4)},${n(y + h * 0.5)}`, OUT, lw);
    case 'wobble': return line(`M ${n(x - w / 2)},${n(y)} Q ${n(x - w / 4)},${n(y + h * 0.4)} ${n(x)},${n(y)} Q ${n(x + w / 4)},${n(y + h * 0.4)} ${n(x + w / 2)},${n(y)}`, OUT, lw);
    case 'flat': return line(`M ${n(x - w * 0.35)},${n(y + h * 0.1)} L ${n(x + w * 0.35)},${n(y + h * 0.1)}`, OUT, lw);
    case 'sleep': return ell(x, y + h * 0.2, w * 0.12, h * 0.2, MOUTH_IN, { sw: lw * 0.8 });
    default: return line(`M ${n(x - w / 2)},${n(y)} Q ${n(x)},${n(y + h * 0.6)} ${n(x + w / 2)},${n(y)}`, OUT, lw);
  }
}

// expression presets for the friends
const FRIEND_EX = {
  happy: { look: [0.35, 0], mouth: 'smile' },
  talk: { look: [0.4, 0], mouth: 'talk' },
  laugh: { closed: 'happy', mouth: 'laugh' },
  cheer: { closed: 'happy', mouth: 'cheer', brow: 'up' },
  shock: { look: [0, 0], pupil: 0.36, mouth: 'o', brow: 'up' },
  sad: { look: [0, 0.6], mouth: 'frown', brow: 'sad' },
  worried: { look: [0.2, 0.2], mouth: 'wobble', brow: 'sad' },
  sleep: { closed: 'sleep', mouth: 'sleep' },
  wink: { look: [0.3, 0], winkNear: true, mouth: 'smile' },
  proud: { closed: 'happy', mouth: 'smile', brow: 'up' },
  cross: { look: [0.4, 0], mouth: 'frown', brow: 'angry' },
  lookup: { look: [0.3, -0.85], mouth: 'smile' },
  lookleft: { look: [-0.9, 0], mouth: 'smile' },
  lookdown: { look: [0.2, 0.8], mouth: 'smile' },
};

// faces: eyes = [[cx,cy,rx,ry],[cx,cy,rx,ry]] (far, near); mouth = [x,y,w]
function friendFace(exprName, eyes, mouth, opts = {}) {
  const lw = getLW();
  const ex = FRIEND_EX[exprName] || FRIEND_EX.happy;
  let s = '';
  eyes.forEach((e, i) => {
    let closed = ex.closed;
    if (ex.winkNear && i === 1) closed = 'happy';
    s += eye(e[0], e[1], e[2], e[3], { look: opts.look || ex.look, pupil: ex.pupil, closed, lidColor: opts.lidColor });
    // lashes
    if (opts.lashes && !closed) {
      s += line(`M ${n(e[0] + e[2] * 0.7)},${n(e[1] - e[3] * 0.7)} l ${n(e[2] * 0.45)},${n(-e[3] * 0.35)}`, OUT, lw * 0.8);
      s += line(`M ${n(e[0] + e[2] * 0.95)},${n(e[1] - e[3] * 0.25)} l ${n(e[2] * 0.5)},${n(-e[3] * 0.1)}`, OUT, lw * 0.8);
    }
  });
  if (ex.brow && !opts.noBrows) {
    const bc = opts.browColor || OUT;
    eyes.forEach((e, i) => {
      const [x, y, rx, ry] = e;
      const yb = y - ry - Math.max(8, ry * 0.45);
      let d;
      if (ex.brow === 'up') d = `M ${n(x - rx * 0.8)},${n(yb + 2)} Q ${n(x)},${n(yb - ry * 0.4)} ${n(x + rx * 0.8)},${n(yb + 2)}`;
      else if (ex.brow === 'sad') d = i === 0 ? `M ${n(x - rx * 0.8)},${n(yb + ry * 0.2)} L ${n(x + rx * 0.8)},${n(yb - ry * 0.25)}` : `M ${n(x - rx * 0.8)},${n(yb - ry * 0.25)} L ${n(x + rx * 0.8)},${n(yb + ry * 0.2)}`;
      else d = i === 0 ? `M ${n(x - rx * 0.8)},${n(yb - ry * 0.25)} L ${n(x + rx * 0.8)},${n(yb + ry * 0.2)}` : `M ${n(x - rx * 0.8)},${n(yb + ry * 0.2)} L ${n(x + rx * 0.8)},${n(yb - ry * 0.25)}`;
      s += line(d, bc, lw * 1.1);
    });
  }
  if (opts.cheeks) opts.cheeks.forEach(([x, y, r]) => { s += ell(x, y, r, r * 0.6, opts.cheekColor || CHEEK, { stroke: false }); });
  if (mouth) s += simpleMouth(opts.mouth || ex.mouth, mouth[0], mouth[1], mouth[2], lw);
  return s;
}

// paint splats (Book 1 finale) – clipped later by caller
const SPLAT_COLS = ['#ff4d5e', '#ff9a2e', '#ffd93b', '#4cc35b', '#3f8cff', '#9b5de5', '#ff6fb5'];
function splat(cx, cy, r, col, lw, seed = 1) {
  const { splatPath } = require('./lib');
  return path(splatPath(cx, cy, r, seed), col, { sw: lw * 0.7 }) + circ(cx + r * 1.25, cy - r * 0.5, r * 0.16, col, { sw: lw * 0.5 });
}

// ---------------------------------------------------------------- THE EVIL RABBIT
const RABBIT_EX = {
  evil: { lid: 0.42, tilt: 5, look: [0.75, 0.15], brow: 'evil', mouth: 'evilgrin' },
  smug: { lid: 0.5, tilt: 0, look: [0.4, 0], brow: 'smug', mouth: 'smirk' },
  sneaky: { lid: 0.38, tilt: 4, look: [1, 0.1], brow: 'evil', mouth: 'smirk' },
  happy: { lid: 0, look: [0.35, 0], brow: 'up', mouth: 'smile' },
  shock: { lid: 0, look: [0, 0], pupil: 0.34, brow: 'high', mouth: 'o' },
  sad: { lid: 0.16, tilt: -4, look: [0, 0.4], brow: 'sad', mouth: 'frown' },
  grumpy: { lid: 0.48, tilt: 4, look: [0.3, 0.25], brow: 'angry', mouth: 'frown' },
  angry: { lid: 0.3, tilt: 6, look: [0.5, 0], brow: 'angry', mouth: 'grit' },
  laugh: { closed: 'happy', brow: 'up', mouth: 'laugh' },
  evillaugh: { closed: 'squeeze', brow: 'evil', mouth: 'laugh' },
  sleep: { closed: 'sleep', brow: 'flat', mouth: 'sleep' },
  blush: { closed: 'happy', brow: 'sad', mouth: 'wobble', bigCheeks: true },
  wow: { lid: 0, look: [0.2, -0.1], pupil: 0.5, brow: 'high', mouth: 'laugh' },
  dizzy: { closed: 'squeeze', brow: 'sad', mouth: 'wobble' },
  thankyou: { closed: 'happy', brow: 'up', mouth: 'smile', bigCheeks: true },
};

const RABBIT_ARMS = {
  down: { b: 'M -46,-170 Q -74,-132 -66,-98', bh: [-66, -98], f: 'M 58,-166 Q 86,-130 78,-98', fh: [78, -98] },
  scheme: { b: 'M -46,-170 Q -52,-118 8,-134', bh: [8, -134], f: 'M 58,-166 Q 76,-120 34,-134', fh: [34, -134], steeple: true },
  up: { b: 'M -46,-170 Q -98,-200 -102,-262', bh: [-102, -262], f: 'M 58,-166 Q 114,-196 120,-262', fh: [120, -262] },
  point: { b: 'M -46,-170 Q -74,-132 -66,-98', bh: [-66, -98], f: 'M 58,-166 Q 104,-170 152,-196', fh: [152, -196], pointF: true },
  hold: { b: 'M -46,-170 Q -16,-118 46,-136', bh: [46, -136], f: 'M 58,-166 Q 106,-150 114,-144', fh: [114, -144] },
  holdup: { b: 'M -46,-170 Q -40,-230 12,-262', bh: [12, -262], f: 'M 58,-166 Q 118,-200 104,-262', fh: [104, -262] },
  hips: { b: 'M -46,-170 Q -106,-140 -68,-108', bh: [-68, -108], f: 'M 58,-166 Q 120,-136 82,-104', fh: [82, -104] },
  wave: { b: 'M -46,-170 Q -74,-132 -66,-98', bh: [-66, -98], f: 'M 58,-166 Q 110,-206 106,-268', fh: [106, -268], open: true },
  shrug: { b: 'M -46,-170 Q -94,-150 -114,-180', bh: [-114, -180], f: 'M 58,-166 Q 106,-150 130,-182', fh: [130, -182], open: true },
  run: { b: 'M -46,-170 Q -94,-150 -118,-118', bh: [-118, -118], f: 'M 58,-166 Q 106,-176 128,-214', fh: [128, -214] },
  sneak: { b: 'M -46,-170 Q -36,-206 0,-212', bh: [0, -212], f: 'M 58,-166 Q 96,-186 92,-214', fh: [92, -214] },
  cheer: { b: 'M -46,-170 Q -104,-212 -92,-284', bh: [-92, -284], f: 'M 58,-166 Q 120,-208 108,-286', fh: [108, -286], open: true },
  hug: { b: 'M -46,-170 Q -40,-110 24,-118', bh: [24, -118], f: 'M 58,-166 Q 70,-110 2,-112', fh: [2, -112] },
  cover: { b: 'M -46,-170 Q -40,-200 4,-216', bh: [4, -216], f: 'M 58,-166 Q 80,-190 52,-214', fh: [52, -214] },
};

function rabbit(o = {}) {
  const lw = getLW();
  const ex = RABBIT_EX[o.expr || 'evil'] || RABBIT_EX.evil;
  const A = RABBIT_ARMS[o.arms || 'down'] || RABBIT_ARMS.down;
  const legs = o.legs || 'stand';
  const fur = '#c2bcd8';
  const headFur = o.pink ? '#f8a9c8' : fur;
  const furSh = darken(fur, 0.14);
  const headSh = darken(headFur, 0.14);
  const furLt = '#f2f0f8';
  const capeOut = '#5b2b89', capeIn = '#d8344f';
  const costume = o.costume; // 'granny' | 'magpie'
  const up = legs === 'sit' ? 22 : legs === 'tiptoe' ? -16 : legs === 'run' ? -44 : legs === 'jump' ? -70 : 0;
  const tilt = legs === 'run' ? 10 : o.tilt || 0;
  const splats = o.splats ? SPLAT_COLS : null;

  // ---- upper body group (cape, tail, ears, body, head, arms)
  let U = '';
  // cape
  if (o.cape !== false && costume !== 'granny' && costume !== 'magpie') {
    U += path('M -50,-205 C -96,-170 -130,-92 -138,-20 Q -112,-4 -90,-16 Q -64,-2 -40,-14 L 42,-14 Q 66,-2 92,-16 Q 114,-4 142,-20 C 134,-92 102,-170 58,-205 Z', capeOut);
    U += path('M -44,-196 C -84,-160 -112,-92 -120,-30 Q -100,-20 -86,-28 Q -62,-16 -42,-26 L 46,-26 Q 68,-16 90,-28 Q 106,-20 124,-30 C 116,-92 92,-160 52,-196 Z', capeIn, { sw: lw * 0.6 });
    U += path('M -40,-205 L -116,-292 Q -70,-266 -18,-246 Z', capeOut);
    U += path('M -36,-213 L -100,-280 Q -66,-262 -26,-246 Z', capeIn, { sw: lw * 0.5 });
    U += path('M 54,-205 L 136,-296 Q 90,-268 40,-246 Z', capeOut);
    U += path('M 52,-213 L 120,-284 Q 86,-264 46,-246 Z', capeIn, { sw: lw * 0.5 });
  }
  if (costume === 'magpie') {
    // fake tail made of card + feathers (he trips on it!)
    U += path('M -40,-120 C -110,-110 -180,-60 -236,-22 C -246,-12 -238,2 -224,-2 C -160,-24 -96,-58 -30,-80 Z', '#2b2840');
    U += path('M -70,-104 C -130,-84 -180,-50 -222,-14', 'none', { stroke: '#1fa596', sw: lw * 2.2 });
    U += path('M -40,-120 C -110,-110 -180,-60 -236,-22 C -246,-12 -238,2 -224,-2 C -160,-24 -96,-58 -30,-80 Z', 'none');
    U += rect(-52, -114, 30, 16, 3, '#f3e9c6', { sw: lw * 0.6, attrs: 'transform="rotate(-18 -37 -106)"' }); // sticky tape
  }
  // tail
  U += blob([{ cx: -86, cy: -66, r: 24 }, { cx: -100, cy: -82, r: 18 }, { cx: -76, cy: -88, r: 18 }, { cx: -98, cy: -58, r: 16 }], furLt);
  // ears (behind head)
  const earBack = 'M -25,0 C -31,-60 -22,-150 0,-152 C 22,-150 31,-60 25,0 Z';
  const earBackIn = 'M -12,-14 C -15,-62 -11,-128 0,-130 C 11,-128 15,-62 12,-14 Z';
  const earFront = 'M -26,0 C -32,-50 -30,-96 -14,-120 C 4,-146 52,-140 84,-108 C 96,-96 88,-80 72,-84 C 50,-90 34,-96 24,-80 C 26,-50 28,-20 26,0 Z';
  const earFrontIn = 'M -13,-14 C -18,-52 -16,-90 -4,-108 C 10,-126 44,-122 68,-100 C 52,-102 32,-106 16,-90 C 12,-62 13,-32 12,-14 Z';
  const earPink = '#f4a8c4';
  let eb = path(earBack, headFur) + path(earBackIn, earPink, { stroke: false });
  let ef = path(earFront, headFur) + path(earFrontIn, earPink, { stroke: false }) + line('M 24,-82 Q 8,-98 -8,-112', darken(headFur, 0.2), lw * 0.7);
  if (splats) {
    eb += clipTo(`<path d="${earBack}"/>`, splat(4, -110, 20, splats[1], lw, 3));
    ef += clipTo(`<path d="${earFront}"/>`, splat(50, -112, 18, splats[5], lw, 4));
  }
  if (o.wet) { eb = g(eb, 'rotate(-30)'); ef = g(ef, 'rotate(28) translate(0 10)'); }
  if (costume === 'granny') {
    U += g(eb, 'translate(-30 -318) rotate(-4) scale(0.82 0.78)');
    U += g(ef, 'translate(40 -324) rotate(4) scale(0.82 0.78)');
  } else {
    U += g(eb, 'translate(-36 -318) rotate(-13)');
    U += g(ef, 'translate(44 -322) rotate(6)');
  }
  // body
  const bodyD = 'M -48,-200 C -92,-170 -100,-60 -66,-26 C -40,-6 50,-6 74,-26 C 106,-60 100,-170 56,-200 Z';
  U += path(bodyD, fur);
  let bodyIn = ell(12, -92, 50, 62, furLt, { stroke: false }) + ell(-92, -96, 56, 130, furSh, { stroke: false });
  if (splats) bodyIn += splat(-20, -120, 24, splats[4], lw, 5) + splat(46, -60, 20, splats[3], lw, 6) + splat(60, -150, 14, splats[0], lw, 7);
  if (o.sash) bodyIn += line('M -80,-190 L 100,-40', o.sash, 26) + line('M -80,-190 L 100,-40', darken(o.sash, 0.2), 4, { attrs: 'transform="translate(0 11)"' });
  U += clipTo(`<path d="${bodyD}"/>`, bodyIn) + path(bodyD, 'none');
  // costume: granny dress & shawl over body
  if (costume === 'granny') {
    const dress = 'M -60,-196 C -110,-120 -130,-50 -118,-14 Q -60,4 0,-6 Q 60,4 128,-14 C 136,-50 116,-120 68,-196 Z';
    U += path(dress, '#ff8fb8');
    U += clipTo(`<path d="${dress}"/>`, [[-80, -60], [-30, -110], [30, -40], [70, -130], [-60, -160], [10, -170], [95, -70], [-10, -60]]
      .map(([x, y]) => circ(x, y, 9, '#ffe066', { sw: lw * 0.5 }) + circ(x, y, 3.5, '#ff5d8f', { stroke: false })).join(''));
    U += path('M -118,-14 Q -60,4 0,-6 Q 60,4 128,-14 L 128,-6 Q 60,14 0,4 Q -60,14 -118,-6 Z', '#ffffff', { sw: lw * 0.6 });
    U += path('M -66,-200 C -40,-160 60,-160 76,-200 L 40,-120 Q 6,-96 -30,-120 Z', '#8e5bd1');
    U += line('M -40,-170 L -30,-140 M 0,-160 L 4,-128 M 40,-170 L 34,-138', darken('#8e5bd1', 0.25), lw * 0.6);
  }
  if (costume === 'magpie') {
    // card wings strapped to the body
    U += path('M -40,-190 C -120,-210 -170,-160 -176,-100 C -150,-118 -130,-112 -116,-96 C -100,-120 -80,-116 -66,-100 C -60,-140 -50,-170 -40,-190 Z', '#2b2840');
    U += path('M -60,-178 C -100,-186 -130,-170 -140,-150 C -116,-160 -90,-156 -70,-150 Z', '#f8f7fc', { sw: lw * 0.6 });
    U += line('M -60,-150 L 70,-150', '#c99a5b', lw * 1.3);
  }
  // legs / feet
  let F = '';
  if (legs === 'sit') {
    F += ell(-36, -16, 28, 24, fur) + ell(-36, -12, 12, 10, earPink, { stroke: false }) + circ(-48, -30, 5, earPink, { stroke: false }) + circ(-36, -34, 5, earPink, { stroke: false }) + circ(-24, -30, 5, earPink, { stroke: false });
    F += ell(56, -16, 30, 25, fur) + ell(56, -12, 13, 10, earPink, { stroke: false }) + circ(43, -31, 5, earPink, { stroke: false }) + circ(56, -35, 5, earPink, { stroke: false }) + circ(69, -31, 5, earPink, { stroke: false });
  } else if (legs === 'run') {
    F += tube('M -22,-66 Q -64,-62 -96,-92', 28, fur) + g(ell(0, 0, 38, 15, fur), 'translate(-110 -104) rotate(-48)');
    F += tube('M 30,-66 Q 58,-44 70,-16', 28, fur) + ell(86, -12, 42, 15, fur);
  } else if (legs === 'jump') {
    F += tube('M -22,-90 Q -40,-60 -46,-40', 28, fur) + g(ell(0, 0, 36, 14, fur), 'translate(-52 -34) rotate(40)');
    F += tube('M 36,-90 Q 50,-60 56,-40', 28, fur) + g(ell(0, 0, 38, 14, fur), 'translate(66 -34) rotate(34)');
  } else if (legs === 'tiptoe') {
    F += g(ell(0, 0, 40, 15, fur) + line('M 26,-6 l 8,6 M 18,-10 l 8,6', OUT, lw * 0.6), 'translate(-28 -18) rotate(30)');
    F += g(ell(0, 0, 46, 16, fur) + line('M 30,-6 l 8,6 M 22,-10 l 8,6', OUT, lw * 0.6), 'translate(46 -18) rotate(26)');
  } else if (legs === 'lie') {
    // (unused) placeholder
  } else {
    F += ell(-30, -13, 40, 16, fur) + line('M 2,-18 q 6,6 0,12 M -8,-20 q 6,6 0,13', OUT, lw * 0.55);
    F += ell(46, -12, 47, 17, fur) + line('M 82,-17 q 6,6 0,12 M 72,-19 q 6,6 0,13', OUT, lw * 0.55);
  }
  if (costume === 'granny' && legs !== 'sit') {
    // little shoes
    F = ell(-30, -12, 36, 14, '#6b4a3a') + ell(48, -11, 42, 15, '#6b4a3a') + rect(-50, -22, 34, 8, 3, '#8d6b56', { stroke: false });
  }

  // head
  const HX = 10, HY = -262;
  const headD = `M ${HX - 92},${HY} A 92 80 0 1 1 ${HX + 92},${HY} A 92 80 0 1 1 ${HX - 92},${HY} Z`;
  let H = '';
  // cheek tufts
  H += path('M -76,-232 L -96,-226 L -80,-216 L -94,-204 L -70,-204 Z', headFur, { sw: lw * 0.8 });
  H += path('M 96,-236 L 116,-230 L 100,-220 L 112,-208 L 90,-206 Z', headFur, { sw: lw * 0.8 });
  H += path(headD, headFur);
  let headIn = ell(-70, -232, 56, 96, headSh, { stroke: false });
  if (splats) headIn += splat(-36, -318, 22, splats[0], lw, 8) + splat(78, -306, 16, splats[2], lw, 9) + splat(-58, -246, 14, splats[6], lw, 10);
  H += clipTo(`<path d="${headD}"/>`, headIn) + path(headD, 'none');
  if (costume === 'granny') {
    // headscarf framing the face, knotted under chin
    const scarf = 'M -100,-250 C -112,-330 -40,-372 18,-370 C 80,-370 128,-320 116,-250 C 112,-226 100,-206 92,-196 C 96,-240 90,-300 18,-318 C -54,-316 -84,-262 -78,-196 C -90,-210 -98,-230 -100,-250 Z';
    H += path(scarf, '#ffd23f');
    H += clipTo(`<path d="${scarf}"/>`, [[-70, -300], [-20, -350], [40, -350], [90, -310], [-88, -240], [104, -246]].map(([x, y]) => circ(x, y, 7, '#ff5d5d', { stroke: false })).join(''));
    H += path(scarf, 'none');
    H += path('M 80,-196 L 120,-176 L 106,-200 L 128,-206 Z', '#ffd23f', { sw: lw * 0.8 });
  }
  // muzzle & cheeks
  const bigCheeks = ex.bigCheeks;
  const cheekCol = o.pink ? '#ff6f9f' : CHEEK;
  H += ell(-36, -238, bigCheeks ? 22 : 14, bigCheeks ? 13 : 8, cheekCol, { stroke: false });
  H += ell(90, -240, bigCheeks ? 18 : 11, bigCheeks ? 12 : 7, cheekCol, { stroke: false });
  H += ell(26, -226, 46, 31, o.pink ? '#ffd3e3' : furLt, { sw: lw * 0.7 });
  // whiskers
  const wc = OUT, ww = lw * 0.5;
  H += line('M -14,-236 Q -44,-254 -72,-246 Q -84,-240 -78,-254', wc, ww) + line('M -14,-228 L -76,-230', wc, ww) + line('M -14,-220 Q -44,-212 -72,-206', wc, ww);
  H += line('M 66,-236 Q 96,-254 122,-246 Q 134,-240 128,-254', wc, ww) + line('M 66,-228 L 126,-230', wc, ww) + line('M 66,-220 Q 96,-212 122,-206', wc, ww);
  // eyes
  const lidColor = headFur;
  const eyeOpts = (side) => ({
    look: ex.look, pupil: ex.pupil, closed: ex.closed === 'squeeze' ? (side === 0 ? 'squeeze' : 'squeezeR') : ex.closed,
    lid: ex.lid, lidTilt: ex.tilt ? (side === 0 ? ex.tilt : -ex.tilt) : 0, lidColor,
  });
  H += eye(-22, -276, 19, 24, eyeOpts(0));
  H += eye(44, -278, 22, 27, eyeOpts(1));
  if (costume === 'granny') {
    H += circ(-22, -276, 27, 'none', { sw: lw * 1.6 }) + circ(44, -278, 30, 'none', { sw: lw * 1.6 }) + line('M 5,-280 Q 10,-286 14,-282', OUT, lw * 1.4);
    H += circ(-22, -276, 27, 'none', { stroke: '#c79b45', sw: lw * 0.6 }) + circ(44, -278, 30, 'none', { stroke: '#c79b45', sw: lw * 0.6 });
  }
  // brows
  const BROWS = {
    evil: ['M -48,-312 Q -26,-306 -4,-294', 'M 26,-296 Q 48,-310 72,-320'],
    smug: ['M -46,-310 L -4,-306', 'M 26,-308 Q 48,-326 72,-318'],
    up: ['M -46,-310 Q -24,-320 -4,-314', 'M 26,-318 Q 48,-326 72,-316'],
    high: ['M -46,-324 Q -24,-336 -4,-330', 'M 26,-334 Q 48,-344 72,-332'],
    sad: ['M -48,-302 Q -26,-308 -6,-320', 'M 24,-322 Q 46,-312 72,-304'],
    angry: ['M -48,-318 L -4,-292', 'M 24,-292 L 72,-322'],
    flat: ['M -44,-304 L -4,-304', 'M 26,-306 L 68,-306'],
  };
  if (costume !== 'granny') (BROWS[ex.brow] || BROWS.flat).forEach((d) => { H += line(d, OUT, lw * 1.9); });
  // nose
  H += path('M 12,-250 Q 26,-262 40,-250 Q 37,-237 26,-235 Q 15,-237 12,-250 Z', '#ff86ad', { sw: lw * 0.7 });
  H += ell(22, -251, 5, 3, '#ffd0e0', { stroke: false });
  // mouth
  const mouth = ex.mouth;
  const teeth = (y0, y1) => rect(14, y0, 11, y1 - y0, 3, '#ffffff', { sw: lw * 0.55 }) + rect(26, y0, 11, y1 - y0, 3, '#ffffff', { sw: lw * 0.55 });
  if (mouth === 'evilgrin' || mouth === 'laugh') {
    const d = mouth === 'evilgrin'
      ? 'M -6,-226 Q 26,-214 70,-238 Q 64,-196 28,-192 Q 0,-194 -6,-226 Z'
      : 'M -6,-230 Q 26,-220 66,-236 Q 60,-182 26,-180 Q -4,-184 -6,-230 Z';
    H += path(d, MOUTH_IN, { sw: lw * 0.9 });
    H += clipTo(`<path d="${d}"/>`, ell(30, mouth === 'laugh' ? -186 : -196, 20, 9, TONGUE, { stroke: false }) + teeth(-232, -208));
    H += path(d, 'none', { sw: lw * 0.9 });
  } else if (mouth === 'smirk') {
    H += line('M 0,-224 Q 32,-212 64,-240', OUT, lw);
    H += rect(26, -218, 11, 12, 3, '#ffffff', { sw: lw * 0.55 });
  } else if (mouth === 'smile') {
    H += line('M 0,-224 Q 28,-204 58,-226', OUT, lw);
    H += teeth(-216, -206);
  } else if (mouth === 'o') {
    H += ell(28, -206, 13, 16, MOUTH_IN, { sw: lw * 0.8 }) + rect(21, -222, 14, 8, 2, '#ffffff', { sw: lw * 0.5 });
  } else if (mouth === 'frown') {
    H += line('M 2,-206 Q 28,-226 54,-206', OUT, lw) + teeth(-219, -209);
  } else if (mouth === 'grit') {
    H += rect(0, -230, 56, 22, 7, '#ffffff', { sw: lw * 0.8 }) + line('M 2,-219 L 54,-219 M 14,-230 L 14,-208 M 28,-230 L 28,-208 M 42,-230 L 42,-208', OUT, lw * 0.5);
  } else if (mouth === 'sleep') {
    H += ell(28, -212, 7, 8, MOUTH_IN, { sw: lw * 0.6 });
  } else if (mouth === 'wobble') {
    H += line('M 2,-222 Q 10,-212 18,-220 Q 26,-210 34,-220 Q 42,-210 52,-222', OUT, lw);
  }
  // nose-to-mouth line
  if (mouth !== 'grit') H += line('M 26,-235 L 26,-226', OUT, lw * 0.7);
  if (costume === 'magpie') {
    // card beak strapped over the muzzle + paper crown
    H += path('M 30,-250 L 120,-226 L 30,-204 Z', '#d9a35f');
    H += line('M 30,-227 L 112,-226', darken('#d9a35f', 0.3), lw * 0.6);
    H += line('M 30,-246 Q -40,-262 -88,-242', '#f3f0f8', lw * 0.8);
    H += crown(4, -334, 0.9, -8, false).replace(new RegExp(GOLD, 'g'), '#ffe27a');
  }
  // extras on head
  if (o.caked) {
    const ic = [['#ffffff', -10, -214, 24], ['#ff8fc1', 48, -214, 22], ['#b28bf0', 18, -196, 18], ['#ffe066', -40, -246, 14], ['#7ad0ff', 76, -252, 13]];
    ic.forEach(([c, x, y, r], i) => { H += splat(x, y, r, c, lw, 30 + i); });
    [[-4, -220, '#ff4d5e'], [10, -204, '#4cc35b'], [36, -210, '#3f8cff'], [60, -222, '#ffd93b'], [-26, -236, '#9b5de5']].forEach(([x, y, c]) => { H += rect(x, y, 10, 4, 2, c, { stroke: false, attrs: `transform="rotate(${(x * 7) % 90} ${x} ${y})"` }); });
    H += circ(10, -356, 14, '#e8394a') + line('M 10,-370 Q 16,-392 30,-398', OUT, lw * 0.8) + circ(5, -360, 4, '#ffb3b3', { stroke: false });
  }
  if (o.wet) {
    H += path('M -40,-344 C -10,-380 50,-380 70,-344 C 40,-352 0,-352 -40,-344 Z', '#4cb963', { sw: lw * 0.8 });
    H += line('M 15,-366 L 15,-350', darken('#4cb963', 0.3), lw * 0.6);
    [[-80, -200], [104, -196], [26, -176]].forEach(([x, y]) => { H += path(`M ${x},${y} q 8,14 0,20 q -8,-6 0,-20 Z`, '#7cc6ff', { sw: lw * 0.6 }); });
  }
  if (o.hat === 'party') H += partyHat(12, -332, 0.9, -6, '#7b61ff', '#ffd23f');

  // arms
  let AR = '';
  const armFill = costume === 'granny' ? '#ff8fb8' : costume === 'magpie' ? '#2b2840' : fur;
  const paw = (x, y, extra = '') => circ(x, y, 15, furLt) + extra;
  AR += tube(A.b, 24, armFill);
  if (o.held) AR += o.held;
  AR += tube(A.f, 24, armFill);
  if (A.steeple) {
    AR += ell(12, -134, 15, 13, furLt) + ell(30, -134, 15, 13, furLt);
    AR += line('M 18,-146 L 24,-152 M 20,-140 L 26,-148', OUT, lw * 0.6);
  } else {
    AR += paw(A.bh[0], A.bh[1]);
    if (A.pointF) AR += tube(`M ${A.fh[0]},${A.fh[1]} L ${A.fh[0] + 26},${A.fh[1] - 10}`, 9, furLt, { sw: lw * 0.8 }) + paw(A.fh[0], A.fh[1]);
    else AR += paw(A.fh[0], A.fh[1]);
    if (A.open) AR += line(`M ${A.fh[0] - 8},${A.fh[1] - 12} l -4,-10 M ${A.fh[0]},${A.fh[1] - 15} l 0,-11 M ${A.fh[0] + 8},${A.fh[1] - 12} l 4,-10`, OUT, lw * 0.5);
  }
  if (costume === 'granny' && o.bag !== false) {
    // handbag on the back arm
    AR += line(`M ${A.bh[0] - 16},${A.bh[1] + 4} Q ${A.bh[0]},${A.bh[1] - 22} ${A.bh[0] + 16},${A.bh[1] + 4}`, OUT, lw * 1.2);
    AR += rect(A.bh[0] - 26, A.bh[1] + 2, 52, 40, 10, '#3fb59a') + circ(A.bh[0], A.bh[1] + 14, 5, GOLD, { sw: lw * 0.5 });
  }
  if (o.cape !== false && !costume) AR += circ(14, -190, 11, GOLD) + circ(11, -193, 3.5, '#fff3c4', { stroke: false }); // cape clasp
  if (o.splats) AR += clipTo(`<path d="${A.f}" stroke-width="30" stroke="#000" fill="none"/>`, '');

  const upper = U + (costume === 'granny' ? '' : '') + H + AR;
  let s = g(upper, `translate(0 ${up}) rotate(${tilt} 0 -100)`) + F;
  // feet go in front of the cape but the sitting body should cover their tops a bit
  if (legs === 'sit') s = g(U, `translate(0 ${up}) rotate(${tilt} 0 -100)`) + F + g(H + AR, `translate(0 ${up}) rotate(${tilt} 0 -100)`);
  return s;
}
rabbit.hands = (arms) => { const A = RABBIT_ARMS[arms || 'down']; return [A.bh, A.fh]; };
rabbit.height = 470;

// ---------------------------------------------------------------- LORD MAGPIRE
const MAG_EX = {
  pompous: { lid: 0.5, look: [0.7, -0.35], brow: 'raised', beak: 'closed', headRot: -7 },
  proud: { closed: 'happy', brow: 'raised', beak: 'closed', headRot: -10 },
  shock: { lid: 0, look: [0.1, 0], pupil: 0.34, brow: 'high', beak: 'open' },
  shiny: { sparkle: true, brow: 'high', beak: 'open', blush: true },
  happy: { closed: 'happy', brow: 'raised', beak: 'open' },
  laugh: { closed: 'happy', brow: 'high', beak: 'wide', headRot: -6 },
  sad: { lid: 0.24, look: [0, 0.55], brow: 'sad', beak: 'closed' },
  angry: { lid: 0.32, look: [0.6, 0], brow: 'angry', beak: 'open' },
  squawk: { lid: 0, look: [0.7, -0.1], pupil: 0.42, brow: 'angry', beak: 'wide', headRot: -5 },
  glum: { lid: 0.52, look: [0, 0.7], brow: 'flat', beak: 'closed' },
  sneaky: { lid: 0.42, look: [1, 0], brow: 'flat', beak: 'closed' },
  lookup: { lid: 0, look: [0.4, -0.9], brow: 'high', beak: 'open', headRot: -16 },
  sleep: { closed: 'sleep', brow: 'flat', beak: 'closed' },
  talk: { lid: 0.2, look: [0.6, 0], brow: 'raised', beak: 'open' },
};

function magWing(fill, white, blue, lw) {
  const outer = 'M -8,-24 C 40,-42 112,-38 168,-16 C 188,-8 190,6 176,10 C 186,18 178,30 162,26 C 168,38 152,44 140,34 C 98,42 36,38 -8,26 C -28,18 -28,-16 -8,-24 Z';
  const inner = ell(38, -8, 34, 15, white, { stroke: false }) + `<rect x="100" y="-60" width="120" height="120" fill="${blue}"/>` +
    line('M 104,-30 Q 120,0 108,34 M 126,-28 Q 142,0 130,34 M 148,-22 Q 160,0 150,30', darken(blue, 0.35), lw * 0.6);
  return path(outer, fill) + clipTo(`<path d="${outer}"/>`, inner) + path(outer, 'none');
}
const MAG_WINGS = {
  fold: 'translate(-8 -214) rotate(136) scale(0.95 -0.95)',
  point: 'translate(-2 -196) rotate(8)',
  up: 'translate(-6 -214) rotate(-122) scale(1 -1)',
  hold: 'translate(-4 -200) rotate(28)',
  hips: 'translate(-8 -214) rotate(100) scale(0.85 -0.85)',
  flap: 'translate(-6 -214) rotate(-148) scale(1 -1)',
  wave: 'translate(-14 -210) rotate(-132) scale(1 -1)',
  reach: 'translate(-2 -200) rotate(-8)',
};

function magpire(o = {}) {
  const lw = getLW();
  const ex = MAG_EX[o.expr || 'pompous'] || MAG_EX.pompous;
  const wingPose = o.wing || 'fold';
  const legs = o.legs || 'stand';
  const BLK = '#26233b', SHEEN = '#3c3864', WHT = '#f9f8fd', WSH = '#dcd8ea';
  const BLUE = '#2f6fd6', TEAL = '#17a091', PURP = '#6c50c8';
  const BEAK = '#403c58', BEAKH = '#6c6890', LEG = '#4b4762';
  const CAPE = '#c4182f';
  let s = '';
  // far wing (raised poses only)
  if (wingPose === 'up' || wingPose === 'flap' || o.farWing) {
    s += g(magWing(darken(BLK, 0.1), WSH, darken(BLUE, 0.15), lw), wingPose === 'flap' ? 'translate(16 -222) rotate(-42) scale(1 -1)' : 'translate(14 -222) rotate(-64) scale(0.95 -0.95)');
  }
  // cape
  if (o.cape !== false) {
    const capeD = 'M -30,-250 C -104,-214 -152,-110 -160,-22 Q -130,-8 -106,-22 Q -82,-6 -58,-20 Q -34,-6 -10,-22 L 40,-80 C 52,-150 42,-222 22,-252 Z';
    s += path(capeD, CAPE) + clipTo(`<path d="${capeD}"/>`, ell(-120, -120, 40, 140, darken(CAPE, 0.18), { stroke: false })) + path(capeD, 'none');
    const hem = [];
    for (let i = 0; i <= 7; i++) { const t = i / 7; hem.push({ cx: -156 + t * 150, cy: -20 + Math.sin(t * Math.PI * 3.5) * 5, r: 12 }); }
    s += blob(hem, '#ffffff', { sw: lw * 0.8 });
    hem.filter((_, i) => i % 2 === 1).forEach((h) => { s += path(`M ${n(h.cx)},${n(h.cy - 6)} q 4,8 0,12 q -4,-4 0,-12 Z`, OUT, { stroke: false }); });
  }
  // tail
  const tailD = 'M -38,-150 C -110,-130 -190,-86 -240,-58 C -254,-50 -248,-28 -232,-32 C -172,-48 -100,-80 -34,-106 Z';
  s += path(tailD, BLUE) + clipTo(`<path d="${tailD}"/>`, line('M -60,-130 C -120,-106 -180,-74 -232,-46', TEAL, 16) + ell(-238, -44, 30, 20, PURP, { stroke: false })) + path(tailD, 'none');
  // legs
  const toe = (x, y, dir = 1) => tube(`M ${x},${y} l ${24 * dir},2`, 6, LEG, { sw: lw * 0.7 }) + tube(`M ${x},${y} l ${18 * dir},-8`, 6, LEG, { sw: lw * 0.7 }) + tube(`M ${x},${y} l ${-14 * dir},2`, 6, LEG, { sw: lw * 0.7 });
  if (legs === 'fly') {
    s += tube('M -16,-80 Q -40,-60 -66,-56', 9, LEG) + tube('M 18,-76 Q -4,-50 -30,-44', 9, LEG);
  } else if (legs === 'walk') {
    s += tube('M -14,-78 L -34,-6', 9, LEG) + toe(-34, -6) + tube('M 22,-74 L 42,-6', 9, LEG) + toe(42, -6);
  } else {
    s += tube('M -14,-78 L -18,-6', 9, LEG) + toe(-18, -6) + tube('M 22,-74 L 28,-6', 9, LEG) + toe(28, -6);
  }
  // body
  const bodyEl = '<ellipse cx="0" cy="-165" rx="78" ry="98" transform="rotate(-14 0 -165)"/>';
  s += ell(0, -165, 78, 98, BLK, { attrs: 'transform="rotate(-14 0 -165)"' });
  s += clipTo(bodyEl, ell(36, -110, 58, 66, WHT, { stroke: false }) + ell(36, -70, 62, 30, WSH, { stroke: false }) + line('M -62,-196 Q -40,-238 4,-252', SHEEN, 12) +
    (o.sash ? line('M -90,-230 L 90,-60', o.sash, 26) : ''));
  s += ell(0, -165, 78, 98, 'none', { attrs: 'transform="rotate(-14 0 -165)"' });
  // ermine collar
  if (o.cape !== false) {
    const col = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6; col.push({ cx: -46 + t * 124, cy: -226 + Math.sin(t * Math.PI) * 18, r: 19 }); }
    s += blob(col, '#ffffff', { sw: lw * 0.9 });
    [1, 3, 5].forEach((i) => { const c = col[i]; s += path(`M ${n(c.cx)},${n(c.cy - 6)} q 4,8 0,12 q -4,-4 0,-12 Z`, OUT, { stroke: false }); });
  }
  // head
  const hx = 54, hy = -290;
  let H = '';
  H += circ(hx, hy, 62, BLK);
  H += clipTo(`<circle cx="${hx}" cy="${hy}" r="62"/>`, line('M 4,-300 Q 14,-342 56,-350', SHEEN, 10));
  H += circ(hx, hy, 62, 'none');
  if (ex.blush || o.blush) H += ell(80, -258, 14, 8, '#ef8db4', { stroke: false });
  else H += ell(80, -258, 12, 7, '#b0567f', { stroke: false });
  // eye
  H += eye(80, -300, 21, 25, { look: ex.look, pupil: ex.pupil, closed: ex.closed, lid: ex.lid, lidColor: BLK, sparkle: ex.sparkle });
  if (ex.sparkle) H += sparkle(124, -350, 12, '#ffe066', { sw: lw * 0.6 }) + sparkle(28, -352, 8, '#ffe066', { sw: lw * 0.5 });
  // brow (light, because his head is black)
  const BR = {
    raised: 'M 58,-334 Q 80,-346 102,-334', high: 'M 58,-342 Q 80,-356 102,-344',
    sad: 'M 58,-326 L 102,-342', angry: 'M 58,-344 L 104,-324', flat: 'M 58,-332 L 102,-332',
  };
  H += line(BR[ex.brow] || BR.flat, WSH, lw * 1.4);
  if (o.monocle !== false && !ex.closed) H += monocle(80, -300, 31) + line('M 80,-269 C 76,-246 58,-238 44,-218', GOLD, lw * 0.6, { attrs: `stroke-dasharray="${n(lw * 0.2)} ${n(lw * 1.1)}"` });
  // beak
  const upperB = 'M 106,-316 Q 150,-308 186,-286 Q 150,-286 108,-284 Z';
  const lowerB = 'M 108,-284 Q 140,-282 170,-284 Q 140,-270 110,-272 Z';
  if (ex.beak === 'closed') {
    H += path(lowerB, BEAK) + path(upperB, BEAK) + line('M 116,-308 Q 146,-302 172,-290', BEAKH, lw * 0.8);
  } else {
    const k = ex.beak === 'wide' ? 1.7 : 1;
    H += path(`M 108,-298 L 176,${-290 + 4 * k} L ${160},${-262 + 16 * (k - 1)} Z`, MOUTH_IN, { sw: lw * 0.8 });
    H += g(path(lowerB, BEAK), `rotate(${16 * k} 108 -282)`);
    H += g(path(upperB, BEAK) + line('M 116,-308 Q 146,-302 172,-290', BEAKH, lw * 0.8), `rotate(${-7 * k} 108 -300)`);
  }
  if (o.crown !== false) H += crown(44, -348, 0.95, -12, !!o.greyCrown);
  if (o.wet) {
    H += path('M 0,-344 C 30,-380 90,-380 110,-344 C 80,-352 40,-352 0,-344 Z', '#4cb963', { sw: lw * 0.8 });
    [[10, -230], [120, -250], [-40, -150]].forEach(([x, y]) => { H += path(`M ${x},${y} q 8,14 0,20 q -8,-6 0,-20 Z`, '#7cc6ff', { sw: lw * 0.6 }); });
  }
  if (o.hat === 'party') H += partyHat(40, -344, 0.85, -12, '#2ec4b6', '#ff5fa2');
  if (o.hat === 'nightcap') H += g(path('M -50,0 C -50,-60 30,-90 80,-40 Q 96,-20 90,10 C 70,-30 30,-40 40,0 Z', '#7fb8ff') + rect(-56, -8, 104, 20, 8, '#ffffff') + circ(92, 12, 14, '#ffffff') + [[-20, -40], [10, -56], [40, -40]].map(([a, b]) => path(require('./lib').star(a, b, 8, 5, 0.5), '#ffe066', { stroke: false })).join(''), 'translate(40 -340) rotate(-14) scale(0.95)');
  if (ex.headRot) H = g(H, `rotate(${ex.headRot} 40 -240)`);
  s += H;
  // near wing + held item
  if (o.held) s += o.held;
  s += g(magWing(BLK, WHT, BLUE, lw), MAG_WINGS[wingPose] || MAG_WINGS.fold);
  return s;
}
magpire.height = 420;

// ---------------------------------------------------------------- FLO THE FOX
const FOX_ARMS = {
  down: { b: 'M -36,-156 Q -60,-120 -52,-90', bh: [-52, -90], f: 'M 46,-154 Q 72,-120 64,-90', fh: [64, -90] },
  wave: { b: 'M -36,-156 Q -60,-120 -52,-90', bh: [-52, -90], f: 'M 46,-154 Q 92,-190 90,-236', fh: [90, -236] },
  cheer: { b: 'M -36,-156 Q -86,-190 -78,-246', bh: [-78, -246], f: 'M 46,-154 Q 100,-190 94,-246', fh: [94, -246] },
  point: { b: 'M -36,-156 Q -60,-120 -52,-90', bh: [-52, -90], f: 'M 46,-154 Q 90,-162 128,-182', fh: [128, -182] },
  knit: { b: 'M -36,-156 Q -20,-112 34,-124', bh: [34, -124], f: 'M 46,-154 Q 96,-130 86,-128', fh: [86, -128] },
  hold: { b: 'M -36,-156 Q -14,-112 40,-128', bh: [40, -128], f: 'M 46,-154 Q 96,-140 100,-136', fh: [100, -136] },
  hips: { b: 'M -36,-156 Q -88,-130 -56,-100', bh: [-56, -100], f: 'M 46,-154 Q 100,-128 70,-98', fh: [70, -98] },
  run: { b: 'M -36,-156 Q -80,-140 -100,-112', bh: [-100, -112], f: 'M 46,-154 Q 92,-166 112,-200', fh: [112, -200] },
  tangled: { b: 'M -36,-156 Q -90,-180 -90,-226', bh: [-90, -226], f: 'M 46,-154 Q 100,-120 120,-140', fh: [120, -140] },
};
function fox(o = {}) {
  const lw = getLW();
  const ORANGE = '#f27f2b', OSH = darken('#f27f2b', 0.16), CREAM = '#fff2dc', DARK = '#5a3428';
  const A = FOX_ARMS[o.arms || 'down'] || FOX_ARMS.down;
  const run = o.legs === 'run';
  let s = '';
  // tail
  const tailD = 'M -46,-70 C -124,-60 -172,-142 -140,-228 C -128,-262 -88,-262 -92,-226 C -98,-176 -78,-128 -30,-112 Z';
  s += path(tailD, ORANGE) + clipTo(`<path d="${tailD}"/>`, circ(-124, -240, 42, CREAM, { stroke: false }) + ell(-150, -150, 30, 80, OSH, { stroke: false })) + path(tailD, 'none');
  // legs
  if (run) {
    s += tube('M -20,-50 Q -50,-40 -70,-58', 26, DARK) + ell(-80, -60, 20, 11, DARK) + tube('M 26,-50 Q 50,-30 64,-14', 26, DARK) + ell(74, -12, 22, 11, DARK);
  } else {
    s += tube('M -22,-50 L -24,-14', 26, DARK) + tube('M 28,-50 L 32,-14', 26, DARK) + ell(-24, -10, 22, 11, DARK) + ell(36, -10, 24, 11, DARK);
  }
  // body
  const bodyD = 'M -52,-150 C -70,-100 -64,-50 -34,-36 C -10,-26 30,-26 52,-36 C 78,-56 76,-110 54,-156 C 30,-190 -30,-190 -52,-150 Z';
  s += path(bodyD, ORANGE) + clipTo(`<path d="${bodyD}"/>`, ell(22, -100, 30, 54, CREAM, { stroke: false }) + ell(-60, -100, 30, 80, OSH, { stroke: false }) +
    (o.sash ? line('M -70,-170 L 80,-40', o.sash, 22) : '')) + path(bodyD, 'none');
  // ears
  const earD = 'M -24,4 L -6,-72 Q 0,-82 6,-72 L 26,4 Z';
  const ear = path(earD, ORANGE) + clipTo(`<path d="${earD}"/>`, `<rect x="-40" y="-100" width="80" height="54" fill="${DARK}"/>`) + path(earD, 'none') + path('M -11,-2 L -1,-44 L 11,-2 Z', CREAM, { stroke: false });
  s += g(ear, 'translate(-24 -286) rotate(-20)') + g(ear, 'translate(36 -294) rotate(10)');
  // head
  const headD = 'M -54,-248 C -58,-290 -20,-308 18,-306 C 58,-304 84,-284 94,-258 L 128,-238 C 138,-232 136,-216 124,-214 C 100,-204 70,-194 40,-190 C 0,-184 -40,-196 -60,-212 C -68,-224 -62,-240 -54,-248 Z';
  s += path(headD, ORANGE) + clipTo(`<path d="${headD}"/>`, path('M -64,-212 C -30,-234 20,-244 60,-236 C 90,-230 115,-230 142,-234 L 142,-160 L -80,-160 Z', CREAM, { stroke: false }) + ell(-56, -260, 26, 50, OSH, { stroke: false })) + path(headD, 'none');
  // cheek fluff
  s += path('M -58,-214 L -80,-206 L -62,-198 L -74,-186 L -46,-192 Z', CREAM, { sw: lw * 0.8 });
  s += ell(128, -228, 10, 8, DARK, { sw: lw * 0.6 }) + ell(125, -231, 3, 2, '#ffffff', { stroke: false });
  s += friendFace(o.expr || 'happy', [[8, -262, 13, 16], [52, -262, 15, 18]], [96, -212, 28], { lashes: true, cheeks: [[-10, -230, 12], [74, -230, 10]], lidColor: ORANGE });
  if (o.hat === 'party') s += partyHat(16, -306, 0.85, 8, '#3f8cff', '#ffffff');
  // arms + props
  let AR = tube(A.b, 22, ORANGE);
  if (o.arms === 'knit') {
    // knitting needles and a long orange-and-cream scarf
    AR += path('M 30,-120 L 92,-130 L 96,-70 Q 80,-40 92,-10 L 62,-8 Q 52,-40 60,-74 Z', '#ff9f43', { sw: lw * 0.8 });
    AR += clipTo('<path d="M 30,-120 L 92,-130 L 96,-70 Q 80,-40 92,-10 L 62,-8 Q 52,-40 60,-74 Z"/>', line('M 20,-96 L 110,-104 M 40,-50 L 110,-56', CREAM, 12));
    AR += line('M 18,-150 L 74,-104', '#c9cfd8', lw * 1.1) + line('M 102,-160 L 54,-108', '#c9cfd8', lw * 1.1) + circ(18, -150, 6, '#ff5d8f', { sw: lw * 0.5 }) + circ(102, -160, 6, '#ff5d8f', { sw: lw * 0.5 });
  }
  if (o.held) AR += o.held;
  AR += tube(A.f, 22, ORANGE) + circ(A.bh[0], A.bh[1], 13, DARK) + circ(A.fh[0], A.fh[1], 13, DARK);
  if (o.tangled) {
    AR += line('M -90,-260 C -20,-210 80,-240 130,-170 C 150,-140 60,-100 -20,-130 C -90,-150 -100,-60 -30,-50', '#3d9a3a', lw * 1.5);
    [[-60, -232], [40, -222], [110, -160], [0, -120], [-70, -90]].forEach(([x, y], i) => { s += ''; AR += g(path('M 0,0 C 6,-14 22,-14 26,0 C 18,10 6,10 0,0 Z', '#5cbf4a', { sw: lw * 0.6 }), `translate(${x} ${y}) rotate(${i * 50})`); });
  }
  return s + AR;
}
fox.height = 370;

// ---------------------------------------------------------------- FREDDIE THE FROG
const FROG_ARMS = {
  down: { b: 'M -46,-66 Q -62,-36 -54,-10', bh: [-54, -10], f: 'M 50,-66 Q 68,-36 60,-10', fh: [60, -10] },
  cheer: { b: 'M -70,-80 Q -118,-110 -110,-170', bh: [-110, -170], f: 'M 74,-82 Q 122,-112 114,-172', fh: [114, -172] },
  wave: { b: 'M -46,-66 Q -62,-36 -54,-10', bh: [-54, -10], f: 'M 74,-82 Q 120,-110 116,-170', fh: [116, -170] },
  point: { b: 'M -46,-66 Q -62,-36 -54,-10', bh: [-54, -10], f: 'M 74,-82 Q 116,-92 146,-110', fh: [146, -110] },
  hold: { b: 'M -46,-70 Q -20,-50 20,-64', bh: [20, -64], f: 'M 60,-74 Q 90,-60 84,-66', fh: [84, -66] },
  cello: { b: 'M -46,-70 Q -10,-80 24,-94', bh: [24, -94], f: 'M 60,-74 Q 110,-70 120,-92', fh: [120, -92] },
  shout: { b: 'M -46,-66 Q -62,-36 -54,-10', bh: [-54, -10], f: 'M 74,-82 Q 116,-116 108,-176', fh: [108, -176] },
};
function frog(o = {}) {
  const lw = getLW();
  const GREEN = '#5dbb46', GSH = darken('#5dbb46', 0.16), BELLY = '#d4f09a';
  const A = FROG_ARMS[o.arms || 'down'] || FROG_ARMS.down;
  let s = '';
  // back feet
  const foot = (x, y, dir) => path(`M ${x},${y} q ${22 * dir},-6 ${30 * dir},2 q ${-6 * dir},6 ${-2 * dir},10 q ${-14 * dir},-2 ${-18 * dir},2 q ${-10 * dir},4 ${-10 * dir},-14 Z`, GREEN, { sw: lw * 0.8 });
  if (o.legs === 'jump') {
    s += tube('M -50,-40 Q -80,-10 -90,30', 30, GREEN) + tube('M 54,-40 Q 84,-10 94,30', 30, GREEN) + foot(-96, 34, -1) + foot(100, 34, 1);
  }
  const bodyD = 'M -92,-22 C -104,-96 -66,-152 0,-152 C 66,-152 104,-96 92,-22 C 62,0 -62,0 -92,-22 Z';
  s += blob([{ d: bodyD }, { cx: -42, cy: -148, r: 34 }, { cx: 46, cy: -150, r: 36 }], GREEN);
  s += clipTo(`<path d="${bodyD}"/>`, ell(4, -48, 58, 42, BELLY, { stroke: false }) + ell(-100, -60, 40, 90, GSH, { stroke: false }) + (o.sash ? line('M -100,-120 L 100,-10', o.sash, 22) : ''));
  if (o.legs !== 'jump') {
    s += ell(-82, -30, 30, 22, GREEN) + ell(86, -30, 30, 22, GREEN) + foot(-96, -6, -1) + foot(100, -6, 1);
  }
  s += friendFace(o.expr || 'happy', [[-42, -152, 21, 23], [46, -154, 23, 25]], [4, -96, 82], { cheeks: [[-66, -92, 14], [72, -94, 14]], lidColor: GREEN });
  if (o.hat === 'party') s += partyHat(0, -176, 0.8, 0, '#ff9f1c', '#3f8cff');
  if (o.bowtie) s += path('M -18,-34 L 0,-26 L -18,-18 Z M 22,-34 L 4,-26 L 22,-18 Z', o.bowtie, { sw: lw * 0.7 }) + circ(2, -26, 6, o.bowtie, { sw: lw * 0.7 });
  let AR = tube(A.b, 20, GREEN);
  if (o.held) AR += o.held;
  AR += tube(A.f, 20, GREEN);
  const hand = (x, y) => blob([{ cx: x, cy: y, r: 10 }, { cx: x - 9, cy: y - 7, r: 6 }, { cx: x + 9, cy: y - 7, r: 6 }, { cx: x, cy: y - 11, r: 6 }], GREEN, { sw: lw * 0.8 });
  AR += hand(A.bh[0], A.bh[1]) + hand(A.fh[0], A.fh[1]);
  return s + AR;
}
frog.height = 200;

// ---------------------------------------------------------------- BEA THE BEE
function bee(o = {}) {
  const lw = getLW();
  const Y = '#ffcf2e', YSH = darken('#ffcf2e', 0.12), WING = '#e9f5ff';
  const arms = o.arms || 'down';
  let s = '';
  // wings (behind)
  s += ell(-10, -146, 24, 40, WING, { sw: lw * 0.8, attrs: 'transform="rotate(-22 -10 -146)"' }) + ell(-38, -138, 19, 34, WING, { sw: lw * 0.8, attrs: 'transform="rotate(-44 -38 -138)"' });
  s += line('M -14,-170 Q -6,-150 -10,-128', '#ffffff', lw * 0.9);
  // stinger
  s += path('M -60,-88 L -88,-80 L -60,-70 Z', OUT, { sw: lw * 0.6 });
  // legs dangling
  s += line('M -14,-36 Q -18,-24 -22,-16 M 12,-34 Q 10,-22 8,-14', OUT, lw * 1.4);
  const bodyEl = '<ellipse cx="0" cy="-82" rx="64" ry="54"/>';
  s += ell(0, -82, 64, 54, Y);
  s += clipTo(bodyEl, `<rect x="-50" y="-150" width="18" height="140" fill="${OUT}"/><rect x="-14" y="-150" width="18" height="140" fill="${OUT}"/>` + ell(-10, -40, 70, 20, YSH, { stroke: false }));
  s += ell(0, -82, 64, 54, 'none');
  // antennae
  s += line('M 22,-130 Q 16,-160 4,-176', OUT, lw) + circ(4, -178, 7, OUT, { stroke: false }) + line('M 44,-128 Q 52,-160 64,-172', OUT, lw) + circ(65, -174, 7, OUT, { stroke: false });
  s += friendFace(o.expr || 'happy', [[24, -94, 11, 14], [50, -92, 12, 15]], [38, -64, 30], { cheeks: [[14, -70, 9], [60, -70, 8]], lashes: true, lidColor: Y });
  if (o.hat === 'party') s += partyHat(30, -132, 0.6, 10, '#9b5de5', '#ffd23f');
  const ARMS = {
    down: ['M 6,-44 Q 4,-30 10,-24', 'M 40,-42 Q 50,-30 56,-26'],
    hold: ['M 6,-50 Q 30,-40 46,-46', 'M 40,-46 Q 70,-44 80,-54'],
    cheer: ['M 0,-70 Q -24,-100 -20,-122', 'M 56,-70 Q 84,-96 84,-120'],
    bow: ['M 10,-50 Q 40,-30 60,-40', 'M 50,-60 Q 80,-70 96,-88'],
    wave: ['M 6,-44 Q 4,-30 10,-24', 'M 56,-70 Q 84,-96 84,-120'],
  };
  const [a1, a2] = ARMS[arms] || ARMS.down;
  s += line(a1, OUT, lw * 1.6);
  if (o.held) s += o.held;
  s += line(a2, OUT, lw * 1.6);
  return s;
}
bee.height = 190;

// ---------------------------------------------------------------- LOTTIE THE LADYBIRD
const LADY_ARMS = {
  down: ['M -58,-104 Q -82,-80 -76,-56', [-76, -56], 'M 58,-104 Q 82,-80 76,-56', [76, -56]],
  wave: ['M -58,-104 Q -82,-80 -76,-56', [-76, -56], 'M 58,-104 Q 96,-130 92,-174', [92, -174]],
  cheer: ['M -58,-104 Q -98,-130 -92,-176', [-92, -176], 'M 58,-104 Q 98,-130 92,-176', [92, -176]],
  count: ['M -58,-104 Q -82,-80 -76,-56', [-76, -56], 'M 58,-104 Q 96,-126 92,-170', [92, -170]],
  hold: ['M -58,-104 Q -40,-60 0,-64', [0, -64], 'M 58,-104 Q 70,-60 40,-62', [40, -62]],
  hips: ['M -58,-104 Q -96,-80 -66,-62', [-66, -62], 'M 58,-104 Q 96,-80 66,-62', [66, -62]],
};
function ladybird(o = {}) {
  const lw = getLW();
  const RED = '#e8333c', RSH = darken('#e8333c', 0.15), HEAD = '#2c2844';
  const A = LADY_ARMS[o.arms || 'down'] || LADY_ARMS.down;
  let s = '';
  s += tube('M -18,-30 L -22,-8', 12, HEAD) + tube('M 20,-30 L 24,-8', 12, HEAD) + ell(-26, -6, 14, 8, HEAD) + ell(28, -6, 14, 8, HEAD);
  s += tube(A[0], 11, HEAD);
  const shell = '<circle cx="0" cy="-88" r="66"/>';
  s += circ(0, -88, 66, RED);
  let spots = [[-34, -118, 12], [36, -116, 12], [-46, -78, 11], [44, -76, 11], [-22, -46, 10], [24, -46, 10], [0, -146, 12]]
    .map(([x, y, r]) => circ(x, y, r, OUT, { stroke: false })).join('');
  s += clipTo(shell, ell(-46, -60, 40, 60, RSH, { stroke: false }) + spots + ell(-28, -132, 15, 7, '#ff8f95', { stroke: false, attrs: 'transform="rotate(-32 -28 -132)"' }) + (o.sash ? line('M -80,-150 L 80,-20', o.sash, 20) : ''));
  s += circ(0, -88, 66, 'none') + line('M 0,-152 L 0,-24', OUT, lw);
  // head
  s += line('M -14,-202 Q -24,-232 -36,-242', OUT, lw) + circ(-37, -244, 6, OUT, { stroke: false }) + line('M 14,-202 Q 24,-232 36,-242', OUT, lw) + circ(37, -244, 6, OUT, { stroke: false });
  s += circ(0, -168, 40, HEAD);
  s += friendFace(o.expr || 'happy', [[-15, -174, 12, 15], [16, -174, 12, 15]], [0, -152, 22], { cheeks: [[-26, -156, 8], [27, -156, 8]], lidColor: HEAD, browColor: '#c9c3e6', lashes: true });
  if (o.hat === 'party') s += partyHat(0, -204, 0.6, 6, '#3fb59a', '#ffffff');
  if (o.held) s += o.held;
  s += tube(A[2], 11, HEAD) + circ(A[1][0], A[1][1], 9, HEAD) + circ(A[3][0], A[3][1], 9, HEAD);
  return s;
}
ladybird.height = 250;

// ---------------------------------------------------------------- BLUEBELL THE BLUEBIRD
const BIRD_WINGS = {
  fold: 'translate(-6 -104) rotate(146) scale(0.85 -0.85)', up: 'translate(-40 -100) rotate(-150) scale(0.9 -0.9)', hold: 'translate(-10 -92) rotate(18) scale(0.85)',
  wave: 'translate(-40 -100) rotate(-120) scale(0.9 -0.9)', cheer: 'translate(-40 -100) rotate(-150) scale(0.9 -0.9)',
};
function bluebird(o = {}) {
  const lw = getLW();
  const BLUE = '#3d8ef0', BSH = darken('#3d8ef0', 0.18), BELLY = '#d9edff', BEAKC = '#ffa62b';
  const wing = o.wing || 'fold';
  let s = '';
  s += path('M -50,-62 L -104,-98 Q -114,-84 -104,-74 L -112,-60 Q -106,-46 -94,-50 L -50,-40 Z', BSH);
  s += tube('M -16,-18 L -18,-2', 7, BEAKC, { sw: lw * 0.7 }) + tube('M 16,-18 L 18,-2', 7, BEAKC, { sw: lw * 0.7 });
  s += line('M -30,-2 L -6,-2 M 6,-2 L 30,-2', BEAKC, lw * 1.2);
  if (wing === 'cheer' || wing === 'up') s += g(path('M 0,-14 C 30,-30 70,-24 96,-6 C 70,0 60,8 74,18 C 50,20 20,16 0,14 Z', BSH), 'translate(50 -100) rotate(-30) scale(0.9)');
  // crest
  s += g(path('M 0,0 C -6,-16 2,-30 10,-34 C 14,-20 10,-8 0,0 Z', BLUE, { sw: lw * 0.8 }), 'translate(-8 -152) rotate(-30)');
  s += g(path('M 0,0 C -6,-16 2,-30 10,-34 C 14,-20 10,-8 0,0 Z', BLUE, { sw: lw * 0.8 }), 'translate(0 -154) rotate(5)');
  const bodyEl = '<circle cx="0" cy="-86" r="72"/>';
  s += circ(0, -86, 72, BLUE) + clipTo(bodyEl, ell(18, -58, 50, 46, BELLY, { stroke: false }) + ell(-70, -80, 30, 70, BSH, { stroke: false }) + (o.sash ? line('M -80,-150 L 80,-20', o.sash, 20) : '')) + circ(0, -86, 72, 'none');
  s += friendFace(o.expr || 'happy', [[10, -110, 13, 16], [44, -112, 14, 17]], null, { cheeks: [[-8, -86, 11], [62, -90, 10]], lidColor: BLUE, lashes: true });
  // beak (open when talking/laughing/cheering)
  const ex = FRIEND_EX[o.expr || 'happy'] || FRIEND_EX.happy;
  if (['talk', 'laugh', 'cheer', 'shock'].includes(ex.mouth)) {
    s += path('M 62,-106 L 96,-102 L 64,-96 Z', BEAKC, { sw: lw * 0.8 }) + path('M 64,-94 L 90,-86 L 62,-82 Z', BEAKC, { sw: lw * 0.8 });
  } else {
    s += path('M 62,-110 L 98,-98 L 62,-86 Z', BEAKC, { sw: lw * 0.8 }) + line('M 64,-98 L 90,-98', darken(BEAKC, 0.3), lw * 0.5);
  }
  if (o.hat === 'party') s += partyHat(-2, -150, 0.7, -8, '#ff5fa2', '#ffd23f');
  if (o.held) s += o.held;
  s += g(path('M 0,-14 C 30,-30 70,-24 96,-6 C 70,0 60,8 74,18 C 50,20 20,16 0,14 Z', BSH), BIRD_WINGS[wing] || BIRD_WINGS.fold);
  return s;
}
bluebird.height = 200;

// ---------------------------------------------------------------- SID THE SNAIL
function snail(o = {}) {
  const lw = getLW();
  const BODY = '#c3e38f', BSH = darken('#c3e38f', 0.14), SHELL = '#ff72b0', SSH = darken('#ff72b0', 0.15), SWIRL = '#bf3d80';
  let s = '';
  const bodyD = 'M -92,0 C -96,-14 -76,-22 -40,-22 L 34,-24 C 46,-30 50,-58 58,-80 C 64,-100 92,-106 104,-88 C 114,-70 106,-34 98,-12 C 96,-2 90,2 80,2 L -84,2 C -88,2 -92,1 -92,0 Z';
  // eye stalks
  const stalk = (x0, y0, x1, y1) => tube(`M ${x0},${y0} L ${x1},${y1}`, 10, BODY);
  s += stalk(80, -92, 70, -142) + stalk(96, -90, 110, -138);
  s += path(bodyD, BODY) + clipTo(`<path d="${bodyD}"/>`, ell(0, 4, 120, 10, BSH, { stroke: false })) + path(bodyD, 'none');
  // shell + spiral
  s += circ(-18, -70, 60, SHELL) + clipTo('<circle cx="-18" cy="-70" r="60"/>', ell(-50, -40, 50, 50, SSH, { stroke: false }) + ell(-30, -112, 18, 9, '#ffb3d6', { stroke: false, attrs: 'transform="rotate(-20 -30 -112)"' })) + circ(-18, -70, 60, 'none');
  const sashLine = o.sash ? clipTo('<circle cx="-18" cy="-70" r="60"/>', line('M -90,-10 L 50,-130', OUT, 30) + line('M -90,-10 L 50,-130', o.sash, 22)) : '';
  const pts = [];
  for (let t = 0; t <= Math.PI * 4.2; t += 0.25) { const r = 4 + t * 3.6; pts.push([-14 + r * Math.cos(t), -66 + r * Math.sin(t)]); }
  s += line(smoothPath(pts), SWIRL, lw * 1.1) + sashLine;
  // face
  s += eye(70, -146, 14, 14, { look: o.look || [0.4, 0], closed: o.expr === 'laugh' || o.expr === 'proud' ? 'happy' : o.expr === 'sleep' ? 'sleep' : null, pupil: o.expr === 'shock' ? 0.4 : 0.6 });
  s += eye(110, -142, 14, 14, { look: o.look || [0.4, 0], closed: o.expr === 'laugh' || o.expr === 'proud' ? 'happy' : o.expr === 'sleep' ? 'sleep' : null, pupil: o.expr === 'shock' ? 0.4 : 0.6 });
  if (o.monocle) s += monocle(110, -142, 19);
  s += ell(86, -58, 9, 5, CHEEK, { stroke: false });
  const mouth = o.expr === 'shock' || o.expr === 'wow' ? 'o' : o.expr === 'laugh' || o.expr === 'talk' || o.expr === 'cheer' ? 'talk' : 'smile';
  s += simpleMouth(mouth, 100, -66, 18, lw * 0.9);
  if (o.scarf) {
    s += path('M 50,-66 Q 80,-52 106,-62 L 108,-46 Q 80,-36 48,-50 Z', '#ff9f43', { sw: lw * 0.8 });
    s += path('M 56,-56 L 44,-20 L 60,-18 L 66,-52 Z', '#ff9f43', { sw: lw * 0.8 }) + line('M 46,-26 L 58,-24', '#fff2dc', lw * 1.2);
  }
  if (o.crown) s += crown(-14, -134, 0.75, 8, false);
  if (o.hat === 'party') s += partyHat(92, -100, 0.55, 12, '#3f8cff', '#ffd23f');
  if (o.held) s += o.held;
  return s;
}
snail.height = 160;

module.exports = { rabbit, magpire, fox, frog, bee, ladybird, bluebird, snail, crown, partyHat, monocle, splat, SPLAT_COLS, simpleMouth };
