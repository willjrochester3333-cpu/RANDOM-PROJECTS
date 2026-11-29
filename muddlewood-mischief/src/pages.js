'use strict';
// Page assembly: turns book data into print (bleed) or ebook (trim-only) page HTML.
const CFG = require('./config');
const L = require('./lib');
const { renderArt, makeKit } = require('./scene');
const P = require('./props');

const TRIM = CFG.trim, BLEED = CFG.bleed;
const B = (1000 * BLEED) / TRIM; // bleed in scene units (~14.7)
const U = TRIM / 1000; // inches per scene unit

const INK = '#2a1f3d';
const COLOURS = {
  red: '#ff3b4e', orange: '#ff8a1f', yellow: '#ffd21f', green: '#38c24a', blue: '#2f7dff', purple: '#9b4fe0', pink: '#ff5fa8',
  grey: '#a3a1b3', gold: '#f3b51b', silver: '#d3dae6', white: '#ffffff', black: '#2a1f3d', brown: '#a0663a',
};
const RAINBOW_LETTERS = ['#ff3b4e', '#ff8a1f', '#ffd21f', '#38c24a', '#2f7dff', '#9b4fe0'];

// geometry of a page. Printed books: odd pages are right-hand (binding on the left, bleed on the right).
function frame(mode, pageNum) {
  if (mode === 'ebook') return { w: TRIM, h: TRIM, tx: 0, ty: 0, vb: '0 0 1000 1000' };
  const odd = pageNum % 2 === 1;
  return {
    w: TRIM + BLEED, h: TRIM + 2 * BLEED, tx: odd ? 0 : BLEED, ty: BLEED,
    vb: `${odd ? 0 : L.n(-B)} ${L.n(-B)} ${L.n(1000 + B)} ${L.n(1000 + 2 * B)}`,
  };
}

// ---------------------------------------------------------------- text markup
function smartQuotes(t) {
  return t.replace(/(^|[\s(\[—–-])"/g, '$1“').replace(/"/g, '”').replace(/(^|[\s(\[—–-])'/g, '$1‘').replace(/'/g, '’');
}
// {word}  {text|colour}  {text|rainbow}  *SFX*
function markup(text) {
  let t = P.esc(smartQuotes(text));
  t = t.replace(/\{([^}|]+)(?:\|([^}]+))?\}/g, (m, word, col) => {
    const c = (col || word).toLowerCase().replace(/[^a-z]/g, '');
    if (c === 'rainbow') return `<span class="cw">${[...word].map((ch, i) => `<span style="color:${RAINBOW_LETTERS[i % 6]}">${ch}</span>`).join('')}</span>`;
    return `<span class="cw" style="color:${COLOURS[c] || INK}">${word}</span>`;
  });
  t = t.replace(/\*([^*]+)\*/g, '<span class="sfx">$1</span>');
  return t;
}
const plain = (text) => smartQuotes(text).replace(/\{([^}|]+)(?:\|[^}]+)?\}/g, '$1').replace(/\*([^*]+)\*/g, '$1');

// ---------------------------------------------------------------- CSS
function css(fontCSS) {
  return `${fontCSS}
@page { margin: 0; }
html, body { margin: 0; padding: 0; background: #ffffff; }
.page { position: relative; overflow: hidden; break-after: page; page-break-after: always; background: #ffffff; }
.page:last-child { break-after: auto; page-break-after: auto; }
.page svg.art { position: absolute; left: 0; top: 0; display: block; }
.txt { position: absolute; font-family: 'Grandstander', sans-serif; font-weight: 800; color: ${INK}; text-align: center;
  line-height: 1.16; -webkit-text-stroke: 0.09em #ffffff; paint-order: stroke fill; letter-spacing: 0.005em; }
.txt.light { color: #ffffff; -webkit-text-stroke-color: ${INK}; }
.txt .cw { -webkit-text-stroke: 0.1em ${INK}; paint-order: stroke fill; white-space: nowrap; }
.txt .sfx { font-family: 'Luckiest Guy', sans-serif; font-weight: 400; color: #ffd21f; -webkit-text-stroke: 0.12em ${INK}; letter-spacing: 0.03em; }
.txt.plainbox { -webkit-text-stroke: 0; }
.small { font-family: 'Grandstander', sans-serif; font-weight: 500; color: ${INK}; position: absolute; text-align: center; }
.small b { font-weight: 800; }
.head { font-family: 'Luckiest Guy', sans-serif; color: #ffd21f; -webkit-text-stroke: 0.11em ${INK}; paint-order: stroke fill; position: absolute; text-align: center; letter-spacing: 0.02em; line-height: 1.02; }
`;
}

// position helper (scene units -> inches inside the page)
function box(f, x, y, w, h) {
  return `left:${(f.tx + x * U).toFixed(4)}in;top:${(f.ty + y * U).toFixed(4)}in;width:${(w * U).toFixed(4)}in;${h ? `height:${(h * U).toFixed(4)}in;` : ''}`;
}

function svgWrap(f, inner) {
  return `<svg class="art" xmlns="http://www.w3.org/2000/svg" width="${f.w}in" height="${f.h}in" viewBox="${f.vb}" preserveAspectRatio="none">${inner}</svg>`;
}

// ---------------------------------------------------------------- page kinds
function storyPage(mode, pageNum, spec) {
  const f = frame(mode, pageNum);
  const art = renderArt(spec);
  const pos = spec.textPos || 'top';
  const size = spec.textSize || 30;
  let txt = '';
  if (spec.text && pos !== 'none') {
    let x = 55, y = 44, w = 890;
    if (pos === 'bottom') y = spec.textY || 820;
    if (typeof pos === 'object') ({ x, y, w } = Object.assign({ x, y, w }, pos));
    txt = `<div class="txt ${spec.textLight ? 'light' : ''}" style="${box(f, x, y, w)}font-size:${size}pt;">${markup(spec.text)}</div>`;
  }
  return `<section class="page" style="width:${f.w}in;height:${f.h}in">${svgWrap(f, art)}${txt}</section>`;
}

// generic page where art is supplied and extra HTML overlays are positioned in scene units
function customPage(mode, pageNum, artFn, overlays = [], greyFamilies) {
  const f = frame(mode, pageNum);
  const art = renderArt({ art: artFn, grey: greyFamilies });
  const ov = overlays.map((o) => `<div class="${o.cls}" style="${box(f, o.x, o.y, o.w, o.h)}font-size:${o.size}pt;${o.style || ''}">${o.html}</div>`).join('');
  return `<section class="page" style="width:${f.w}in;height:${f.h}in">${svgWrap(f, art)}${ov}</section>`;
}

// line-art version of any art (for the colouring page): fills -> white, ink -> black
function toLineArt(svg) {
  return svg.replace(/#[0-9a-fA-F]{6}\b/g, (m) => (m.toLowerCase() === INK ? '#1a1a1a' : '#ffffff')).replace(/url\(#sky[^)]*\)/g, '#ffffff');
}

module.exports = { frame, markup, plain, css, box, svgWrap, storyPage, customPage, toLineArt, COLOURS, INK, U, B, TRIM, BLEED };
