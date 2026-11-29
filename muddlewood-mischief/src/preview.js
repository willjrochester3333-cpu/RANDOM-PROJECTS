'use strict';
// Quick review renders: node src/preview.js <bookNo> <outDir> [pages e.g. 1-5,9] [scale]
const path = require('path');
const fs = require('fs');
const { css, storyPage } = require('./pages');
const { fontFaceCSS, htmlToPngs, close } = require('./render');

(async () => {
  const [bookNo, outDir, sel = '1-15', scale = '0.5'] = process.argv.slice(2);
  const book = require(`./books/book${bookNo}.js`);
  fs.mkdirSync(outDir, { recursive: true });
  const want = new Set();
  sel.split(',').forEach((r) => { const [a, b] = r.split('-').map(Number); for (let i = a; i <= (b || a); i++) want.add(i); });
  const list = book.pages.map((p, i) => [i + 1, p]).filter(([i]) => want.has(i));
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css(fontFaceCSS())} .page{margin:0 0 20px 0}</style></head><body>${list.map(([i, p]) => storyPage('ebook', i + 3, p)).join('')}</body></html>`;
  const names = list.map(([i]) => path.join(outDir, `b${bookNo}-p${String(i).padStart(2, '0')}.png`));
  await htmlToPngs(html, outDir, 'section.page', names, { width: 820, height: 820, scale: Number(scale) });
  await close();
  console.log(names.join('\n'));
})();
