// Run the simulation headless for testing & balancing.
//   node tools/headless.mjs [seed] [years] [--events=N] [--min-imp=3]
import { generateWorld } from '../src/world/generate.js';
import { createInitialState } from '../src/sim/sim.js';
import { stripMarkup, yearOf } from '../src/sim/core.js';
import { ERAS } from '../src/sim/data.js';
import { fmtPop } from '../src/core/util.js';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const pos = args.filter((a) => !a.startsWith('--'));
const seed = pos[0] || 'test';
const years = +(pos[1] || 500);
const minImp = +(flags['min-imp'] || 4);
const showEvents = flags.events !== undefined ? +flags.events : 60;

let t0 = performance.now();
const world = generateWorld(seed, {});
console.log(`world gen ${Math.round(performance.now() - t0)}ms, ${world.provinces.length} provinces`);
t0 = performance.now();
const sim = createInitialState(world, {});
console.log(`init ${Math.round(performance.now() - t0)}ms, nations ${sim.aliveNations().length}, world "${sim.state.worldName}"`);

const st = sim.state;
let printed = 0;
const evLog = [];
sim.onEvent = (ev) => { if (ev.imp >= minImp) evLog.push(ev); };
t0 = performance.now();
let lastReport = 0;
for (let m = 0; m < years * 12; m++) {
  sim.step();
  const y = yearOf(st.tick);
  if (st.tick % 12 === 0 && (y % Math.max(50, Math.floor(years / 20)) === 0)) {
    let pop = 0;
    for (const p of st.provinces) pop += p.pop;
    const alive = sim.aliveNations();
    const big = alive.map((id) => st.nations[id]).sort((a, b) => b.provs.length - a.provs.length).slice(0, 3);
    const owned = st.provinces.filter((p) => p.owner >= 0).length;
    const D = sim.deaths; const dstr = `deaths p${fmtPop(D.plague)} f${fmtPop(D.famine)} d${fmtPop(D.disaster)}`; sim.deaths = { plague: 0, famine: 0, disaster: 0, war: 0 };
    let K = 0; for (const p of st.provinces) K += p.K;
    console.log(`${dstr} K ${fmtPop(K)}`);
    console.log(`Y${y} ${ERAS[sim.worldEra].short.padEnd(12)} pop ${fmtPop(pop).padStart(6)} nations ${String(alive.length).padStart(3)} owned ${owned}/${st.provinces.length} wars ${sim.activeWars.size} dis ${sim.activeDiseases.size} people ${sim.living.size}/${Object.keys(st.people).length} rel ${Object.values(st.religions).filter((r) => r.alive).length} cul ${Object.keys(st.cultures).length} ev ${st.events.length} clim ${st.climate.anomaly.toFixed(2)} | ${big.map((n) => `${n.name}(${n.provs.length},e${n.era})`).join(', ')}`);
  }
}
const dt = performance.now() - t0;
console.log(`\n${years} years in ${Math.round(dt)}ms = ${(dt / (years * 12)).toFixed(3)} ms/tick`);
const sizeJSON = JSON.stringify(st).length;
console.log(`state JSON size ${(sizeJSON / 1e6).toFixed(2)} MB`);
const parts = Object.keys(st).map((k) => [k, JSON.stringify(st[k]).length]).sort((a, b) => b[1] - a[1]).slice(0, 6);
console.log('largest parts: ' + parts.map(([k, v]) => `${k} ${(v / 1e6).toFixed(2)}MB`).join(', '));
console.log(`people records ${Object.keys(st.people).length}, wars ${Object.keys(st.wars).length}, nations ${Object.keys(st.nations).length}, events ${st.events.length}`);
console.log(`\n--- chronicle (imp>=${minImp}, last ${showEvents}) ---`);
for (const ev of evLog.slice(-showEvents)) console.log(`Y${yearOf(ev.t)} [${ev.cat}/${ev.imp}] ${stripMarkup(ev.text)}`);
// sanity checks
let bad = 0;
for (const p of st.provinces) if (!isFinite(p.pop) || p.pop < 0) { bad++; }
for (const id in st.nations) { const n = st.nations[id]; if (n.alive && !n.provs.length) bad++; if (!isFinite(n.army) || !isFinite(n.stability)) bad++; }
console.log(bad ? `\n!!! ${bad} invariant violations` : '\ninvariants ok');
