// node render.js in.svg out.png scale
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [svgPath, pngPath, scale] = process.argv.slice(2);
  const svg = fs.readFileSync(svgPath, 'utf8');
  const w = +svg.match(/width="(\d+)"/)[1], h = +svg.match(/height="(\d+)"/)[1];
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: +(scale || 1) });
  await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: pngPath, clip: { x: 0, y: 0, width: w, height: h } });
  await browser.close();
})();
