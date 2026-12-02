// Simulates claude.ai's db/user capabilities to test cloud saves across two "devices".
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = 'file://' + path.join(root, 'dist/living-world.html');

const mock = (dump) => {
  const store = new Map(Object.entries(JSON.parse(dump || '{}')));
  const snap = (p) => ({ id: p.split('/').pop(), exists: store.has(p), data: () => (store.has(p) ? JSON.parse(store.get(p)) : undefined), metadata: {} });
  const db = {
    doc: (p) => ({
      id: p.split('/').pop(), path: p,
      get: async () => snap(p),
      set: async (data) => { const j = JSON.stringify(data); if (j.length > 262144) { const e = new Error('too big'); e.code = 'invalid_argument'; throw e; } store.set(p, j); },
      delete: async () => { store.delete(p); },
    }),
    collection: (c) => ({
      where: (f, op, v) => ({
        get: async () => {
          const docs = [...store.keys()].filter((k) => k.startsWith(c + '/') && k.split('/').length === c.split('/').length + 1 && JSON.parse(store.get(k))[f] === v).map(snap);
          return { docs, size: docs.length, empty: !docs.length };
        },
      }),
    }),
  };
  window.__mockStore = store;
  window.claude = { use: async (name) => (name === 'db' ? db : name === 'user' ? { id: async () => 'user123' } : null) };
};

const browser = await chromium.launch();
// device A
const a = await browser.newContext();
const pa = await a.newPage();
const errs = [];
pa.on('pageerror', (e) => errs.push('A: ' + e.message));
await pa.addInitScript(mock, '{}');
await pa.goto(url);
await pa.waitForSelector('#nw-go', { timeout: 30000 });
await pa.fill('#nw-seed', 'cloud-test');
await pa.click('#nw-go');
await pa.waitForFunction(() => document.getElementById('overlay').hidden, null, { timeout: 60000 });
await pa.evaluate(() => { const app = window.__livingWorld; for (const s of app.meta.clock.segments) s.real -= 15 * 86400000; });
await pa.waitForFunction(() => !window.__livingWorld.catchup && window.__livingWorld.sim.state.tick >= 1790, null, { timeout: 120000 });
await pa.evaluate(() => window.__livingWorld.cloudPush(true));
await pa.waitForFunction(() => !window.__livingWorld.cloudBusy && window.__livingWorld.cloudStatus === 'on', null, { timeout: 60000 });
const infoA = await pa.evaluate(() => ({ name: window.__livingWorld.meta.name, tick: window.__livingWorld.sim.state.tick, docs: window.__mockStore.size, bytes: [...window.__mockStore.values()].reduce((s, v) => s + v.length, 0) }));
const dump = await pa.evaluate(() => JSON.stringify(Object.fromEntries(window.__mockStore)));
console.log('device A saved', infoA);
// device B: empty browser storage, same cloud
const b = await browser.newContext();
const pb = await b.newPage();
pb.on('pageerror', (e) => errs.push('B: ' + e.message));
await pb.addInitScript(mock, dump);
await pb.goto(url);
await pb.waitForFunction(() => window.__livingWorld && window.__livingWorld.sim && document.getElementById('overlay').hidden, null, { timeout: 60000 });
const infoB = await pb.evaluate(() => ({ name: window.__livingWorld.meta.name, tick: window.__livingWorld.sim.state.tick, cloud: window.__livingWorld.cloudStatus }));
console.log('device B opened', infoB);
console.log(infoB.name === infoA.name && infoB.tick >= infoA.tick ? 'CLOUD SYNC OK' : 'CLOUD SYNC FAILED');
console.log(errs.length ? errs.join('\n') : 'no page errors');
await browser.close();
