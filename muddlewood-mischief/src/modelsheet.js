'use strict';
// Character model sheet: renders every character in several poses/expressions.
// Usage: node src/modelsheet.js [out.png]
const C = require('./characters');
const { setLW, T, n } = require('./lib');
const { htmlToPng, close, fontFaceCSS } = require('./render');

function put(fn, opts, x, y, s, flip = false) {
  const old = setLW(6 / Math.pow(s, 0.45));
  const out = `<g transform="${T(x, y, s, 0, flip)}">${fn(opts)}</g>`;
  setLW(old);
  return out;
}

const rows = [
  ['rabbit', C.rabbit, 0.62, [
    { expr: 'evil', arms: 'scheme' }, { expr: 'happy', arms: 'wave' }, { expr: 'shock', arms: 'up' }, { expr: 'laugh', arms: 'cheer' },
    { expr: 'sad', arms: 'down' }, { expr: 'angry', arms: 'point' }, { expr: 'sneaky', arms: 'sneak', legs: 'tiptoe' }, { expr: 'evillaugh', arms: 'hips' },
  ]],
  ['rabbit2', C.rabbit, 0.62, [
    { expr: 'sleep', legs: 'sit', arms: 'hug' }, { expr: 'wow', arms: 'shrug', splats: true }, { expr: 'blush', pink: true, arms: 'cover' }, { expr: 'smug', costume: 'granny' },
    { expr: 'sneaky', costume: 'magpie', arms: 'point' }, { expr: 'happy', caked: true, arms: 'shrug' }, { expr: 'grumpy', wet: true }, { expr: 'evil', legs: 'run', arms: 'run' },
  ]],
  ['magpire', C.magpire, 0.6, [
    { expr: 'pompous' }, { expr: 'shock', wing: 'up' }, { expr: 'shiny', wing: 'point' }, { expr: 'squawk', wing: 'hips' },
    { expr: 'sad', crown: false }, { expr: 'happy', wing: 'flap', legs: 'fly' }, { expr: 'laugh', wing: 'wave' }, { expr: 'glum', wet: true, wing: 'hold' },
  ]],
  ['friends', null, 0.75, null],
];

(async () => {
  let svg = '';
  let y = 340;
  for (const [name, fn, s, list] of rows) {
    if (!fn) continue;
    list.forEach((o, i) => { svg += put(fn, o, 150 + i * 260, y, s); });
    y += 360;
  }
  // friends row
  const fr = [
    [C.fox, { expr: 'happy' }, 0.8], [C.fox, { expr: 'laugh', arms: 'knit' }, 0.8], [C.frog, { expr: 'happy' }, 0.9], [C.frog, { expr: 'cheer', arms: 'cheer' }, 0.9],
    [C.bee, { expr: 'happy' }, 0.9], [C.ladybird, { expr: 'happy', arms: 'count' }, 0.9], [C.bluebird, { expr: 'talk', wing: 'up' }, 0.9], [C.snail, { crown: true, scarf: true }, 0.9],
  ];
  fr.forEach(([fn, o, s], i) => { svg += put(fn, o, 150 + i * 260, y, s); });
  y += 300;
  const fr2 = [
    [C.fox, { expr: 'shock', arms: 'cheer' }, 0.8], [C.fox, { expr: 'sad', tangled: true, arms: 'tangled' }, 0.8], [C.frog, { expr: 'sad' }, 0.9], [C.bee, { expr: 'laugh', arms: 'cheer' }, 0.9],
    [C.ladybird, { expr: 'shock', arms: 'cheer' }, 0.9], [C.bluebird, { expr: 'sad' }, 0.9], [C.snail, { expr: 'laugh', hat: 'party' }, 0.9], [C.snail, { expr: 'shock', monocle: true }, 0.9],
  ];
  fr2.forEach(([fn, o, s], i) => { svg += put(fn, o, 150 + i * 260, y, s); });
  y += 60;
  const W = 2140, H = y;
  const html = `<!doctype html><html><head><style>${fontFaceCSS()}body{margin:0;background:#fff}</style></head><body>
  <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#eaf6ff"/>${svg}</svg></body></html>`;
  await htmlToPng(html, process.argv[2] || 'modelsheet.png', { width: W, height: H, scale: 1 });
  await close();
})();
