// Test suite:  npm test
// - world generation is deterministic
// - the simulation is deterministic
// - saving and loading mid-run continues exactly like an uninterrupted run
// - invariants hold over a few centuries
import { generateWorld } from '../src/world/generate.js';
import { createInitialState, Simulation, worldFingerprint } from '../src/sim/sim.js';
import { hashString } from '../src/core/rng.js';

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) failed++; };
const digest = (state) => hashString(JSON.stringify(state)).map((x) => x.toString(16)).join('');

// 1. world generation
const w1 = generateWorld('test-seed', {});
const w2 = generateWorld('test-seed', {});
ok(worldFingerprint(w1) === worldFingerprint(w2), 'world generation is deterministic');
ok(w1.provinces.length > 150, `world has provinces (${w1.provinces.length})`);
ok(w1.provinces.every((p) => p.cells.length > 0), 'every province has cells');

// 2. sim determinism
const a = createInitialState(w1, {});
const b = createInitialState(w2, {});
for (let i = 0; i < 12 * 60; i++) { a.step(); b.step(); }
ok(digest(a.state) === digest(b.state), 'simulation is deterministic over 60 years');

// 3. save/load round trip continues identically
const saved = JSON.parse(JSON.stringify(a.state));
const c = new Simulation(generateWorld('test-seed', {}), saved);
for (let i = 0; i < 12 * 40; i++) { a.step(); c.step(); }
ok(digest(a.state) === digest(c.state), 'save + load continues exactly like an uninterrupted run (40 years)');

// 4. invariants over a few centuries
for (let i = 0; i < 12 * 300; i++) a.step();
const st = a.state;
let bad = [];
for (const p of st.provinces) if (!isFinite(p.pop) || p.pop < 0) bad.push(`province ${p.id} pop ${p.pop}`);
for (const id in st.nations) {
  const n = st.nations[id];
  if (n.alive && !n.provs.length) bad.push(`alive nation ${id} without provinces`);
  if (n.alive && !st.people[n.ruler]) bad.push(`nation ${id} without ruler record`);
  if (!isFinite(n.army) || !isFinite(n.stability) || !isFinite(n.treasury)) bad.push(`nation ${id} non-finite stats`);
  for (const p of n.provs) if (st.provinces[p].owner !== +id) bad.push(`nation ${id} lists province ${p} it does not own`);
}
for (const pr of st.provinces) if (pr.owner >= 0 && (!st.nations[pr.owner] || !st.nations[pr.owner].alive)) bad.push(`province ${pr.id} owned by dead nation`);
for (const aid in st.armies) { const ar = st.armies[aid]; if (!st.wars[ar.war] || !st.wars[ar.war].active) bad.push(`army ${aid} in inactive war`); }
ok(bad.length === 0, `invariants hold after ${Math.floor(st.tick / 12)} years${bad.length ? ': ' + bad.slice(0, 5).join('; ') : ''}`);
ok(JSON.stringify(st).length < 15e6, `save size reasonable (${(JSON.stringify(st).length / 1e6).toFixed(2)} MB)`);
ok(st.events.length > 100, `chronicle has events (${st.events.length})`);

console.log(failed ? `\n${failed} test(s) FAILED` : '\nall tests passed');
process.exit(failed ? 1 : 0);
