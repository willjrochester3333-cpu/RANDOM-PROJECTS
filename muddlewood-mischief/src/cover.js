'use strict';
// Full-wrap paperback cover (back + spine + front) for Amazon KDP, plus the eBook front cover.
const CFG = require('./config');
const L = require('./lib');
const P = require('./props');
const { renderArt } = require('./scene');
const { frontArt, pill } = require('./matter');
const { css, INK } = require('./pages');

const UNIT = CFG.trim / 1000; // inches per scene unit

function dims(pageCount) {
  const spine = pageCount * CFG.paperPerPage;
  return {
    spine,
    W: CFG.bleed * 2 + CFG.trim * 2 + spine,
    H: CFG.bleed * 2 + CFG.trim,
  };
}

function backArt(book) {
  return (K) => {
    let s = L.rect(-60, -60, 1120, 1120, 0, book.theme, { stroke: false });
    const R = L.rng(book.id * 31);
    for (let i = 0; i < 70; i++) s += L.circ(R.range(-40, 1040), R.range(-40, 1040), R.range(6, 18), L.lighten(book.theme, 0.22), { stroke: false });
    // blurb panel
    s += L.rect(70, 150, 860, 400, 40, '#fffaf0', { sw: 6 });
    s += pill(500, 150, 'MUDDLEWOOD MISCHIEF · BOOK ' + book.id, { size: 22, fill: '#ffd21f' });
    // mini covers of the whole series
    const books = [1, 2, 3, 4, 5].map((i) => require(`./books/book${i}.js`));
    books.forEach((b, i) => {
      const size = 118, x = 140 + i * 145, y = 600;
      s += L.rect(x + 5, y + 6, size, size, 6, L.darken(book.theme, 0.35), { stroke: false });
      s += `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 1000 1000" overflow="hidden">${renderArt({ art: frontArt(b, { author: false }) })}</svg>`;
      s += L.rect(x, y, size, size, 4, 'none', { stroke: b.id === book.id ? '#ffd21f' : '#ffffff', sw: b.id === book.id ? 7 : 4 });
    });
    // characters (bottom-left; the bottom-right is kept clear for Amazon's barcode)
    s += K.put('rabbit', { x: 150, y: 985, s: 0.4, expr: 'evil', arms: 'scheme' });
    s += K.put('magpire', { x: 380, y: 990, s: 0.36, expr: 'pompous' });
    s += K.put('sid', { x: 570, y: 990, s: 0.26, shadow: false });
    // age badge
    s += L.circ(110, 90, 62, '#ffd21f', { sw: 6 }) + `<text x="110" y="82" text-anchor="middle" font-family="Luckiest Guy" font-size="26" fill="${INK}">AGES</text><text x="110" y="118" text-anchor="middle" font-family="Luckiest Guy" font-size="34" fill="${INK}">2-6</text>`;
    return s;
  };
}

function coverHTML(book, pageCount, fontCSS) {
  const d = dims(pageCount);
  const Wu = d.W / UNIT, Hu = d.H / UNIT;
  const b = CFG.bleed / UNIT; // bleed in units
  const spineU = d.spine / UNIT;
  const backX = b, frontX = b + 1000 + spineU, top = b;
  const mid = b + 1000 + spineU / 2;
  const id = (k) => `cv${book.id}${k}`;
  const back = renderArt({ art: backArt(book) });
  const front = renderArt({ art: frontArt(book) });
  const svg = `<svg class="art" xmlns="http://www.w3.org/2000/svg" width="${d.W}in" height="${d.H}in" viewBox="0 0 ${L.n(Wu)} ${L.n(Hu)}" preserveAspectRatio="none">
    <clipPath id="${id('b')}"><rect x="0" y="0" width="${L.n(mid)}" height="${L.n(Hu)}"/></clipPath>
    <clipPath id="${id('f')}"><rect x="${L.n(mid)}" y="0" width="${L.n(Wu - mid)}" height="${L.n(Hu)}"/></clipPath>
    <g clip-path="url(#${id('b')})"><g transform="translate(${L.n(backX)} ${L.n(top)})">${back}</g></g>
    <g clip-path="url(#${id('f')})"><g transform="translate(${L.n(frontX)} ${L.n(top)})">${front}</g></g>
  </svg>`;
  const inch = (u) => (u * UNIT).toFixed(4) + 'in';
  const blurb = `<div class="small" style="left:${inch(backX + 110)};top:${inch(top + 205)};width:${inch(780)};font-size:14.5pt;line-height:1.38;text-align:center">${P.esc(book.blurb)}</div>`;
  const extras = `<div class="small" style="left:${inch(backX + 110)};top:${inch(top + 455)};width:${inch(780)};font-size:11.5pt;line-height:1.3;color:${INK}"><b>Inside:</b> a rhyming story, colours on every page, a colour hunt, a colouring page, and a little snail hiding on every page!</div>`;
  const collect = `<div class="small" style="left:${inch(backX + 60)};top:${inch(top + 735)};width:${inch(880)};font-size:11pt;color:#ffffff;-webkit-text-stroke:0"><b>Collect all five Muddlewood Mischief books!</b></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css(fontCSS)} @page { size: ${d.W}in ${d.H}in; margin: 0 }</style></head><body>
    <section class="page" style="width:${d.W}in;height:${d.H}in">${svg}${blurb}${extras}${collect}</section></body></html>`;
}

// eBook / marketing front cover (trim only, no bleed)
function frontHTML(book, fontCSS, px) {
  const art = renderArt({ art: frontArt(book) });
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css(fontCSS)} body{margin:0} svg{display:block}</style></head><body>
    <svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 1000 1000">${art}</svg></body></html>`;
}

module.exports = { dims, coverHTML, frontHTML, backArt };
