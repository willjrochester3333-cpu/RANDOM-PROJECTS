// Stress test: many seeds, long runs, catch crashes.  node tools/stress.mjs [nSeeds] [years] [size]
import { generateWorld } from '../src/world/generate.js';
import { createInitialState, Simulation } from '../src/sim/sim.js';

const nSeeds = +(process.argv[2] || 6), years = +(process.argv[3] || 2000), size = process.argv[4] || 'medium';
let crashes = 0;
for (let k = 0; k < nSeeds; k++) {
  const seed = 'stress-' + k + '-' + size;
  const t0 = Date.now();
  let sim;
  try {
    const world = generateWorld(seed, { size, landFraction: [0.3, 0.4, 0.5][k % 3] });
    sim = createInitialState(world, {});
    for (let m = 0; m < years * 12; m++) {
      sim.step();
      // occasional save/load round trip, like a browser reload
      if (m % (12 * 700) === 12 * 350) sim = new Simulation(world, JSON.parse(JSON.stringify(sim.state)));
    }
    const st = sim.state;
    const pop = st.provinces.reduce((s, p) => s + p.pop, 0);
    const bad = st.provinces.filter((p) => !isFinite(p.pop) || p.pop < 0).length + Object.values(st.nations).filter((n) => n.alive && !n.provs.length).length;
    console.log(`${seed}: OK Y${Math.floor(st.tick / 12)} era ${st.worldEra} pop ${(pop / 1e6).toFixed(0)}M nations ${sim.aliveNations().length} size ${(JSON.stringify(st).length / 1e6).toFixed(1)}MB ${bad ? 'BAD ' + bad : ''} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  } catch (e) {
    crashes++;
    console.log(`${seed}: CRASH at tick ${sim ? sim.state.tick : '?'}: ${e.stack}`);
  }
}
console.log(crashes ? `${crashes} CRASHES` : 'no crashes');
