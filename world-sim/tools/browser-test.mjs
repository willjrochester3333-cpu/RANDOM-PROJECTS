// Headless browser smoke test + screenshots.
//   node tools/browser-test.mjs [outDir] [--days=10] [--keep]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outDir = args.find((a) => !a.startsWith('--')) || path.join(root, 'test-output');
const days = +(args.find((a) => a.startsWith('--days=')) || '--days=10').split('=')[1];
const width = +(args.find((a) => a.startsWith('--w=')) || '--w=1440').split('=')[1];
const height = +(args.find((a) => a.startsWith('--h=')) || '--h=900').split('=')[1];
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message + '\n' + e.stack));
const url = 'file://' + path.join(root, 'dist/living-world.html');
await page.goto(url);
await page.waitForSelector('#nw-go', { timeout: 20000 });
await page.screenshot({ path: path.join(outDir, '01-start.png') });
await page.fill('#nw-seed', 'browser-test');
const t0 = Date.now();
await page.click('#nw-go');
await page.waitForFunction(() => document.getElementById('overlay').hidden, null, { timeout: 60000 });
console.log('world created in', Date.now() - t0, 'ms');
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(outDir, '02-new-world.png') });
// pretend we were away
await page.evaluate((d) => { const app = window.__livingWorld; app.meta.lastSeenReal = Date.now() - d * 86400000; for (const s of app.meta.clock.segments) s.real -= d * 86400000; }, days);
const t1 = Date.now();
await page.waitForTimeout(2500);
await page.screenshot({ path: path.join(outDir, '03-catchup.png') });
await page.waitForFunction(() => !window.__livingWorld.catchup, null, { timeout: 240000 });
console.log(`caught up ${days * 10} years in`, Date.now() - t1, 'ms');
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(outDir, '04-after.png') });
// chronicle tab
await page.click('.tabs [data-tab="chronicle"]');
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(outDir, '05-chronicle.png') });
// click the biggest nation
const nid = await page.evaluate(() => { const app = window.__livingWorld; const st = app.sim.state; const n = app.sim.aliveNations().map((i) => st.nations[i]).sort((a, b) => b.provs.length - a.provs.length)[0]; app.navigate('n', n.id); return n.id; });
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(outDir, '06-nation.png') });
for (const mode of ['culture', 'religion', 'population', 'era']) {
  await page.click(`#modes [data-mode="${mode}"]`);
  await page.waitForTimeout(500);
}
await page.screenshot({ path: path.join(outDir, '07-era-mode.png') });
await page.click('#modes [data-mode="political"]');
await page.click('.tabs [data-tab="stats"]');
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(outDir, '08-stats.png') });
// zoom in for detail raster
await page.evaluate(() => { const m = window.__livingWorld.map; m.centerOn(m.cam.x, m.cam.y, 4); });
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(outDir, '09-zoomed.png') });
// reload: the world should persist
await page.reload();
await page.waitForFunction(() => window.__livingWorld && window.__livingWorld.sim && document.getElementById('overlay').hidden, null, { timeout: 60000 });
const yr = await page.evaluate(() => window.__livingWorld.sim.state.tick / 12);
console.log('after reload, year', yr.toFixed(1));
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(outDir, '10-reloaded.png') });
console.log(errors.length ? 'CONSOLE ERRORS:\n' + errors.slice(0, 20).join('\n') : 'no console errors');
await browser.close();
