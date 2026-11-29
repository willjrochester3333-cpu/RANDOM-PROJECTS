'use strict';
// Shared Playwright helpers: SVG/HTML -> PNG / PDF
const path = require('path');
const fs = require('fs');

let _browser = null;
async function browser() {
  if (!_browser) {
    const { chromium } = require('playwright');
    _browser = await chromium.launch();
  }
  return _browser;
}
async function close() { if (_browser) { await _browser.close(); _browser = null; } }

const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
function fontFaceCSS(base = null) {
  const url = (f) => (base ? `${base}/${f}` : 'file://' + path.join(FONT_DIR, f));
  return `
@font-face{font-family:'Grandstander';font-weight:500;src:url('${url('grandstander-latin-500-normal.woff2')}') format('woff2')}
@font-face{font-family:'Grandstander';font-weight:700;src:url('${url('grandstander-latin-700-normal.woff2')}') format('woff2')}
@font-face{font-family:'Grandstander';font-weight:800;src:url('${url('grandstander-latin-800-normal.woff2')}') format('woff2')}
@font-face{font-family:'Grandstander';font-weight:900;src:url('${url('grandstander-latin-900-normal.woff2')}') format('woff2')}
@font-face{font-family:'Luckiest Guy';font-weight:400;src:url('${url('luckiest-guy-latin-400-normal.woff2')}') format('woff2')}
`;
}

async function htmlToPng(html, outFile, { width, height, scale = 1, selector = null } = {}) {
  const b = await browser();
  const page = await b.newPage({ viewport: { width: Math.ceil(width), height: Math.ceil(height) }, deviceScaleFactor: scale });
  const tmp = path.resolve(outFile + '.tmp.html');
  fs.writeFileSync(tmp, html);
  await page.goto('file://' + tmp);
  await page.evaluate(() => document.fonts.ready);
  const opts = /\.jpe?g$/i.test(outFile) ? { type: 'jpeg', quality: 92 } : {};
  if (selector) await (await page.$(selector)).screenshot({ path: outFile, ...opts });
  else await page.screenshot({ path: outFile, fullPage: true, ...opts });
  await page.close();
  fs.unlinkSync(tmp);
}

async function htmlToPdf(html, outFile, { widthIn, heightIn }) {
  const b = await browser();
  const page = await b.newPage();
  const tmp = path.resolve(outFile + '.tmp.html');
  fs.writeFileSync(tmp, html);
  await page.goto('file://' + tmp);
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: outFile, width: `${widthIn}in`, height: `${heightIn}in`, printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await page.close();
  fs.unlinkSync(tmp);
}

// screenshot each element matching selector to its own file
async function htmlToPngs(html, tmpDir, selector, names, { width, height, scale = 1 }) {
  const b = await browser();
  const page = await b.newPage({ viewport: { width: Math.ceil(width), height: Math.ceil(height) }, deviceScaleFactor: scale });
  const tmp = path.join(tmpDir, '_render.tmp.html');
  fs.writeFileSync(tmp, html);
  await page.goto('file://' + tmp);
  await page.evaluate(() => document.fonts.ready);
  const els = await page.$$(selector);
  for (let i = 0; i < els.length && i < names.length; i++) await els[i].screenshot({ path: names[i], ...(/\.jpe?g$/i.test(names[i]) ? { type: 'jpeg', quality: 85 } : {}) });
  await page.close();
  fs.unlinkSync(tmp);
}

module.exports = { browser, close, fontFaceCSS, htmlToPng, htmlToPdf, htmlToPngs, FONT_DIR };
