'use strict';
// Front & back matter: title page, copyright, cast, The End, activities, series page, endpaper.
const CFG = require('./config');
const L = require('./lib');
const { customPage, frame, svgWrap, box, toLineArt, markup, INK, COLOURS } = require('./pages');
const { renderArt, makeKit } = require('./scene');
const P = require('./props');

const esc = P.esc;
const ALL = () => [1, 2, 3, 4, 5].map((i) => require(`./books/book${i}.js`));

// ---------------------------------------------------------------- the cover/title lettering (SVG, reused everywhere)
const RAINBOW = ['#ff3b4e', '#ff8a1f', '#ffd21f', '#38c24a', '#2f7dff', '#9b4fe0'];
function titleSVG(lines, o = {}) {
  // lines: [[ [text, fill], [text, fill] ], ...]  fill may be 'rainbow'
  const cx = o.cx || 500;
  const maxW = o.maxW || 880;
  const maxSize = o.maxSize || 118;
  let y = o.y || 175;
  let s = '';
  lines.forEach((segs) => {
    const textAll = segs.map((sg) => sg[0]).join('');
    const chars = textAll.length;
    const natural = chars * 0.54;
    let size = Math.min(maxSize, maxW / natural);
    const width = natural * size;
    const attrs = `x="${cx}" y="${L.n(y)}" text-anchor="middle" font-family="Luckiest Guy" font-size="${L.n(size)}" textLength="${L.n(width)}" lengthAdjust="spacingAndGlyphs"`;
    const sw = size * 0.2;
    s += `<text ${attrs} transform="translate(0 ${L.n(size * 0.07)})" fill="${INK}" stroke="${INK}" stroke-width="${L.n(sw)}" stroke-linejoin="round">${esc(textAll)}</text>`;
    s += `<text ${attrs} fill="${INK}" stroke="${INK}" stroke-width="${L.n(sw)}" stroke-linejoin="round">${esc(textAll)}</text>`;
    let tsp = '';
    let k = 0;
    segs.forEach(([t, fill]) => {
      if (fill === 'rainbow') [...t].forEach((ch) => { tsp += `<tspan fill="${ch === ' ' ? '#ffffff' : RAINBOW[k++ % 6]}">${esc(ch)}</tspan>`; });
      else tsp += `<tspan fill="${fill || '#ffffff'}">${esc(t)}</tspan>`;
    });
    s += `<text ${attrs}>${tsp}</text>`;
    y += size * (o.lineGap || 1.02);
  });
  return { svg: s, bottom: y };
}
function pill(cx, cy, text, o = {}) {
  const size = o.size || 26;
  const w = text.length * size * 0.62 + size * 1.6;
  const h = size * 1.7;
  return L.rect(cx - w / 2, cy - h / 2, w, h, h / 2, o.fill || '#ffffff', { sw: o.sw || 5 }) +
    `<text x="${cx}" y="${L.n(cy + size * 0.36)}" text-anchor="middle" font-family="Luckiest Guy" font-size="${size}" fill="${o.color || INK}" letter-spacing="${size * 0.06}">${esc(text)}</text>`;
}
function bookBadge(cx, cy, n, col) {
  return L.circ(cx, cy, 58, col, { sw: 6 }) + L.circ(cx, cy, 46, 'none', { stroke: '#ffffff', sw: 3 }) +
    `<text x="${cx}" y="${cy - 8}" text-anchor="middle" font-family="Luckiest Guy" font-size="22" fill="#ffffff">BOOK</text>` +
    `<text x="${cx}" y="${cy + 34}" text-anchor="middle" font-family="Luckiest Guy" font-size="50" fill="#ffffff" stroke="${INK}" stroke-width="7" paint-order="stroke">${n}</text>`;
}

// front-cover art + lettering (used for the cover, title-page thumbnails and the series page)
function frontArt(book, { author = true } = {}) {
  return (K) => {
    let s = book.cover.art(K);
    s += pill(500, 62, CFG.series.toUpperCase(), { size: 24, fill: '#ffffff' });
    s += bookBadge(905, 92, book.id, book.theme);
    const t = titleSVG(book.cover.lines, { y: 205, maxSize: 112 });
    s += t.svg;
    if (author) s += `<text x="500" y="${L.n(t.bottom - 34)}" text-anchor="middle" font-family="Grandstander" font-weight="800" font-size="36" fill="#ffffff" stroke="${INK}" stroke-width="8" stroke-linejoin="round" paint-order="stroke">by ${esc(CFG.author)}</text>`;
    return s;
  };
}

// ---------------------------------------------------------------- pages
function titlePage(mode, n, book) {
  const art = (K) => K.bg(book.night ? 'night' : 'day', { seed: 700 + book.id, horizon: 760, clouds: [[60, 470, 0.5], [800, 500, 0.45]], stars: 16, scatter: { flowers: 6, mushrooms: 1, tufts: 10 } }) +
    titleSVG(book.cover.lines, { y: 250, maxSize: 104 }).svg +
    pill(500, 110, CFG.series.toUpperCase() + ' · BOOK ' + book.id, { size: 22 }) +
    K.put('rabbit', { x: 210, y: 990, s: 0.44, expr: 'sneaky', arms: 'scheme' }) +
    K.put('magpire', { x: 800, y: 995, s: 0.4, expr: 'pompous', flip: true }) +
    K.put('sid', { x: 520, y: 995, s: 0.3, shadow: false }) +
    L.rect(250, 600, 500, 170, 26, '#fffaf0', { sw: 6 }) + L.rect(266, 616, 468, 138, 18, 'none', { stroke: book.theme, sw: 4 }) +
    L.line('M 300,730 L 700,730', INK, 3, { attrs: 'stroke-dasharray="2 12"' });
  const ov = [
    { cls: 'small', x: 250, y: 630, w: 500, size: 15, html: '<b>This book belongs to:</b>' },
    { cls: 'small', x: 100, y: 440, w: 800, size: 17, html: `by <b>${esc(CFG.author)}</b>`, style: book.night ? 'color:#ffffff' : '' },
  ];
  return customPage(mode, n, art, ov);
}

function copyrightPage(mode, n, book) {
  const art = (K) => L.rect(-60, -60, 1120, 1120, 0, '#fffaf0', { stroke: false }) +
    K.put('sid', { x: 500, y: 880, s: 0.5, shadow: false, expr: 'happy' }) +
    K.withLW(4, () => K.flower(420, 885, 0.9, '#ff6fa8') + K.flower(590, 885, 0.8, '#ffd23f'));
  const pub = CFG.publisher ? `<br>Published by ${esc(CFG.publisher)}` : '';
  const html = `<b>${esc(book.title)}</b><br>${esc(CFG.series)} · Book ${book.id}<br><br>
    Text and illustrations copyright © ${CFG.year} ${esc(CFG.author)}.<br>All rights reserved.<br><br>
    No part of this book may be reproduced, stored in a retrieval system or transmitted in any form or by any means without the prior written permission of the copyright owner.${pub}<br><br>
    First edition ${CFG.year}<br><br><i>${esc(CFG.dedication)}</i>`;
  return customPage(mode, n, art, [{ cls: 'small', x: 160, y: 190, w: 680, size: 11.5, html, style: 'line-height:1.45' }]);
}

const CAST = [
  ['rabbit', 'The Evil Rabbit', 'Grumpy, {grey} and full of naughty plans. Mwa-ha-ha!', { expr: 'evil', arms: 'scheme' }, 0.34, '#a3a1b3'],
  ['magpire', 'Lord Magpire', 'Very grand. LOVES anything shiny!', { expr: 'pompous' }, 0.36, '#2a1f3d'],
  ['fox', 'Flo the Fox', '{Orange}, fluffy and always knitting.', { expr: 'happy', arms: 'wave' }, 0.44, '#ff8a1f'],
  ['frog', 'Freddie the Frog', '{Green}, giggly and plays the cello.', { expr: 'laugh' }, 0.7, '#38c24a'],
  ['bee', 'Bea the Bee', '{Yellow} and black and buzzy.', { expr: 'happy' }, 0.72, '#ffd21f'],
  ['ladybird', 'Lottie the Ladybird', '{Red} with seven spots. (She counted.)', { expr: 'happy', arms: 'wave' }, 0.6, '#ff3b4e'],
  ['bluebird', 'Bluebell the Bluebird', '{Blue} as the sky. Bakes lovely pies.', { expr: 'happy' }, 0.72, '#2f7dff'],
  ['sid', 'Sid the Snail', '{Pink} shell. Very slow. Hiding on every page!', { expr: 'happy' }, 0.72, '#ff5fa8'],
];
function castPage(mode, n, book) {
  const cells = CAST.map((c, i) => ({ c, x: 160 + (i % 4) * 227, cy: 330 + Math.floor(i / 4) * 345 }));
  const art = (K) => {
    let s = L.rect(-60, -60, 1120, 1120, 0, '#fff6e5', { stroke: false }) + K.prop('bunting', 1, -40, 40, 1040, 40, 20);
    cells.forEach(({ c, x, cy }) => {
      s += L.circ(x, cy, 98, '#ffffff', { sw: 4 }) + L.circ(x, cy, 98, 'none', { stroke: c[5] === '#2a1f3d' ? '#9aa3b5' : c[5], sw: 7 });
      s += K.put(c[0], Object.assign({ x: x + (c[0] === 'magpire' ? 20 : c[0] === 'sid' ? -6 : 0), y: cy + 82 + (c[0] === 'bee' ? 10 : 0), s: c[4] * 0.92, shadow: false }, c[3]));
    });
    return s;
  };
  const ov = [{ cls: 'head', x: 60, y: 92, w: 880, size: 34, html: 'Meet the Muddlewood Gang!' }];
  cells.forEach(({ c, x, cy }) => {
    ov.push({ cls: 'small', x: x - 100, y: cy + 106, w: 200, size: 11, html: `<b style="font-family:'Luckiest Guy';font-weight:400;font-size:13.5pt;letter-spacing:0.02em;color:${c[5]};-webkit-text-stroke:0.09em ${INK};paint-order:stroke fill">${esc(c[1])}</b><br><span style="line-height:1.25;display:inline-block;margin-top:2px">${markupSmall(c[2])}</span>`, style: 'line-height:1.2' });
  });
  return customPage(mode, n, art, ov);
}
function markupSmall(t) {
  return esc(t).replace(/\{([^}]+)\}/g, (m, w) => `<b style="color:${COLOURS[w.toLowerCase()] || INK};-webkit-text-stroke:0.07em ${INK};paint-order:stroke fill">${w}</b>`);
}

function endPage(mode, n, book) {
  const spec = book.end;
  const ov = [];
  if (spec.heading) {
    ov.push({ cls: 'head', x: 50, y: 40, w: 900, size: 64, html: spec.heading, style: 'color:#ffd21f' });
    ov.push({ cls: 'head', x: 50, y: 175, w: 900, size: 30, html: 'The End', style: 'color:#ffffff' });
  } else {
    ov.push({ cls: 'head', x: 50, y: 50, w: 900, size: 58, html: 'The End', style: `color:${spec.textLight ? '#ffd21f' : '#ffffff'}` });
  }
  return customPage(mode, n, spec.art, ov);
}

const HUNT_FILL = { white: '#ffffff', silver: '#d3dae6', gold: '#f3b51b', grey: '#a3a1b3' };
function huntPage(mode, n, book) {
  const rows = book.hunt.map((h, i) => ({ h, x: i % 2 ? 500 : 70, y: 270 + Math.floor(i / 2) * 170 }));
  const art = (K) => {
    let s = L.rect(-60, -60, 1120, 1120, 0, '#fff6e5', { stroke: false });
    rows.forEach(({ h, x, y }, i) => {
      const col = COLOURS[h[0]] || HUNT_FILL[h[0]] || '#cccccc';
      s += K.withLW(5, () => P.splatShape(x + 60, y + 50, 50, col, 40 + i));
      s += L.rect(x + 140, y + 112, 30, 30, 6, '#ffffff', { sw: 4 });
    });
    s += K.put('sid', { x: 880, y: 985, s: 0.36, shadow: false, expr: 'happy', flip: true, extra: K.prop('magnifier', 1, -70, -170, 0.6, -20) });
    return s;
  };
  const ov = [
    { cls: 'head', x: 60, y: 70, w: 880, size: 40, html: 'Colour Hunt!' },
    { cls: 'small', x: 100, y: 190, w: 800, size: 15, html: 'Go back through the story. Can you find…' },
  ];
  rows.forEach(({ h, x, y }) => {
    const col = COLOURS[h[0]] || HUNT_FILL[h[0]] || INK;
    ov.push({ cls: 'small', x: x + 140, y: y + 6, w: 280, size: 14, style: 'text-align:left;line-height:1.15', html: `<b style="font-family:'Luckiest Guy';font-weight:400;font-size:19pt;color:${col};-webkit-text-stroke:0.09em ${INK};paint-order:stroke fill;letter-spacing:0.03em">${h[0].toUpperCase()}</b><br>${esc(h[1])}?` });
    ov.push({ cls: 'small', x: x + 180, y: y + 114, w: 200, size: 10, style: 'text-align:left;color:#7a6f8f', html: 'Found it!' });
  });
  return customPage(mode, n, art, ov);
}

function colouringPage(mode, n, book) {
  const art = (K) => {
    const line = toLineArt(book.colouring(K));
    return L.rect(-60, -60, 1120, 1120, 0, '#ffffff', { stroke: false }) + L.rect(40, 230, 920, 730, 30, 'none', { stroke: '#1a1a1a', sw: 4 }) + line;
  };
  return customPage(mode, n, art, [
    { cls: 'head', x: 60, y: 70, w: 880, size: 40, html: 'Colour Me In!' },
    { cls: 'small', x: 100, y: 170, w: 800, size: 14, html: 'Use any colours you like — even the {purpliest|purple} purple!'.replace('{purpliest|purple}', 'purpliest') },
  ]);
}

function spotPage(mode, n, book) {
  const art = (K) => K.bg(book.night ? 'night' : 'day', { seed: 800 + book.id, horizon: 700, clouds: [[80, 330, 0.5], [760, 360, 0.45]], stars: 18, fireflies: book.night ? 4 : 0, moon: book.night ? { x: 820, y: 400, r: 70, face: 'sleep' } : null, scatter: { flowers: 8, mushrooms: 2 } }) +
    K.put('sid', Object.assign({ x: 560, y: 960, s: 1.3, expr: 'laugh', shadow: true }, book.id === 2 ? { crown: true } : book.id === 5 ? { sash: '#ff3b4e' } : {})) +
    K.prop('magnifier', 1, 290, 650, 1.7, -24) + K.sparkle(800, 520, 22) + K.sparkle(860, 640, 14);
  const msg = {
    1: ['Did you spot Sid?', 'Sid the Snail is very, very slow, so he’s always late… but he’s hiding on EVERY page of this story! Go back and find him.'],
    2: ['Did you spot the crown?', 'Sid had it the whole time! Go back and find Sid (and the crown) on every page.'],
    3: ['Did you spot Sid?', 'He’s on every page! And did you see the friends hiding in the bushes, wearing party hats? Go back and look!'],
    4: ['Did you spot Sid?', 'Even at night-time, Sid is hiding on every single page. Can you find him in the dark?'],
    5: ['Slow and steady Sid!', 'Sid is on every page of the race. Go back and cheer him on, all the way to the finish line!'],
  }[book.id];
  return customPage(mode, n, art, [
    { cls: 'head', x: 60, y: 70, w: 880, size: 42, html: msg[0] },
    { cls: book.night ? 'txt light' : 'txt', x: 90, y: 200, w: 820, size: 19, html: esc(msg[1]) },
  ]);
}

function seriesPage(mode, n, book) {
  const books = ALL();
  const pos = [[190, 330], [500, 330], [810, 330], [345, 640], [655, 640]];
  const art = (K) => {
    let s = L.rect(-60, -60, 1120, 1120, 0, book.theme, { stroke: false }) + L.rect(-60, -60, 1120, 1120, 0, 'none', { stroke: false });
    // polka dots
    for (let i = 0; i < 60; i++) { const R = L.rng(i * 7 + 3); s += L.circ(R.range(-40, 1040), R.range(-40, 1040), R.range(6, 16), L.lighten(book.theme, 0.25), { stroke: false }); }
    books.forEach((b, i) => {
      const [cx, cy] = pos[i];
      const size = 250;
      const inner = renderArt({ art: frontArt(b, { author: false }) });
      s += L.rect(cx - size / 2 + 8, cy - size / 2 + 10, size, size, 8, L.darken(book.theme, 0.35), { stroke: false });
      s += `<svg x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" viewBox="0 0 1000 1000" overflow="hidden">${inner}</svg>`;
      s += L.rect(cx - size / 2, cy - size / 2, size, size, 6, 'none', { stroke: b.id === book.id ? '#ffd21f' : '#ffffff', sw: b.id === book.id ? 10 : 6 });
    });
    s += K.put('rabbit', { x: 130, y: 1000, s: 0.36, expr: 'happy', arms: 'wave', shadow: false });
    s += K.put('sid', { x: 880, y: 995, s: 0.34, expr: 'laugh', shadow: false, flip: true });
    return s;
  };
  const ov = [{ cls: 'head', x: 40, y: 60, w: 920, size: 30, html: 'Collect all 5 Muddlewood Mischief books!', style: 'color:#ffffff' }];
  books.forEach((b, i) => {
    const [cx, cy] = pos[i];
    ov.push({ cls: 'small', x: cx - 145, y: cy + 136, w: 290, size: 10.5, style: 'color:#ffffff;line-height:1.15', html: `<b>${b.id}. ${esc(b.title)}</b>` });
  });
  return customPage(mode, n, art, ov);
}

function endpaper(mode, n, book) {
  const art = (K) => {
    let s = L.rect(-60, -60, 1120, 1120, 0, L.lighten(book.theme, 0.72), { stroke: false });
    const icons = [
      (x, y) => K.crown(x, y, 0.5, -10),
      (x, y) => K.withLW(4, () => P.splatShape(x, y - 20, 22, L.lighten(book.theme, 0.1), x + y)),
      (x, y) => K.put('sid', { x, y: y + 10, s: 0.22, shadow: false }),
      (x, y) => K.sparkle(x, y - 20, 18, '#ffd21f'),
      (x, y) => K.withLW(4, () => P.button(x, y - 20, 18, '#ff6fa8')),
    ];
    let k = 0;
    for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
      const x = 40 + c * 155 + (r % 2) * 77, y = 70 + r * 150;
      s += icons[k++ % icons.length](x, y);
    }
    return s;
  };
  return customPage(mode, n, art, []);
}

module.exports = { titleSVG, frontArt, pill, bookBadge, titlePage, copyrightPage, castPage, endPage, huntPage, colouringPage, spotPage, seriesPage, endpaper, CAST };
