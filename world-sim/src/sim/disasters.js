// Natural disasters and climate.
import { L, logEvent, TICKS_PER_YEAR } from './core.js';
import { killPerson } from './people.js';
import { clamp, fmtPop } from '../core/util.js';
import { BIOME } from '../world/biomes.js';

export function yearlyClimate(sim) {
  const st = sim.state;
  const rng = sim.rng;
  const c = st.climate;
  // slow natural oscillation (Ornstein-Uhlenbeck)
  c.natural += -0.08 * c.natural + rng.gauss(0, 0.09);
  if (c.volcanic > 0) c.volcanic = Math.max(0, c.volcanic - 0.35);
  // human warming once industry spreads
  let industry = 0;
  for (const id of sim.aliveNations()) {
    const n = st.nations[id];
    if (n.mods && n.mods.unlocks.industry) industry += n.pop / 1e9 * (n.mods.unlocks.green ? 0.3 : 1) * (n.era >= 8 ? 2 : 1);
  }
  c.warming = Math.min(4, c.warming + industry * 0.004);
  if (industry < 0.01) c.warming *= 0.98;
  c.anomaly = c.natural - c.volcanic + c.warming * 0.35;
  // long cold/warm spells get a name in the chronicle
  if (!c.spell && c.natural < -0.45) { c.spell = 'cold'; logEvent(sim, 'world', 3, `A long cold spell gripped the world: harvests shrank in the north and winters grew bitter.`, {}); }
  else if (!c.spell && c.natural > 0.45) { c.spell = 'warm'; logEvent(sim, 'world', 3, `A warm age began: northern lands bloomed while the south baked.`, {}); }
  else if (c.spell && Math.abs(c.natural) < 0.15) c.spell = null;
  if (c.warming > 1 && !st.flags.warmingNoted) {
    st.flags.warmingNoted = true;
    logEvent(sim, 'world', 4, `Scientists warned that smoke from factories was warming the world: droughts and storms grew fiercer.`, {});
  }
}

function hitProvince(sim, pr, deathFrac, devLoss) {
  const dead = pr.pop * deathFrac;
  pr.pop -= dead;
  sim.deaths.disaster += dead;
  pr.dev = Math.max(0.3, pr.dev * (1 - devLoss));
  return dead;
}

export function monthlyDisasters(sim) {
  const st = sim.state;
  const rng = sim.rng;
  const W = sim.world.provinces;
  const era = sim.worldEra;
  // earthquakes along fault lines
  if (rng.chance(0.018)) {
    const cands = sim.tectonicProvs;
    if (cands.length) {
      const id = rng.weighted(cands, (p) => W[p].tectonic + 0.05);
      const pr = st.provinces[id];
      const mag = clamp(5.8 - Math.log10(1 - rng.next() * 0.9999) * (0.75 + 0.5 * W[id].tectonic), 5, 9.5);
      const sev = Math.pow((mag - 5) / 4.5, 2);
      if (pr.pop > 1000 && mag > 6.3) {
        let dead = hitProvince(sim, pr, 0.08 * sev * (era >= 8 ? 0.2 : 1), 0.25 * sev);
        for (const nb of W[id].nbrs) dead += hitProvince(sim, st.provinces[nb], 0.02 * sev, 0.05 * sev);
        let tsunami = '';
        if (W[id].coastal && mag > 8 && rng.chance(0.5)) {
          for (const sl of W[id].seaLinks.slice(0, 6)) if (sl.d < 12) dead += hitProvince(sim, st.provinces[sl.to], 0.03, 0.08);
          tsunami = ' A great wave swept the coasts.';
        }
        const owner = st.nations[pr.owner];
        const imp = dead > 1e5 ? 4 : dead > 5000 ? 3 : 2;
        logEvent(sim, 'disaster', imp, `A magnitude ${mag.toFixed(1)} earthquake struck ${L.v(pr)}${owner ? ` in ${L.nt(owner)}` : ''}, killing ${fmtPop(dead)}.${tsunami}`, { nations: owner ? [owner.id] : [], loc: id });
        destroyWonders(sim, pr, 0.25 * sev);
      }
    }
  }
  // volcanoes
  if (rng.chance(0.004) && sim.volcanoProvs.length) {
    const id = rng.pick(sim.volcanoProvs);
    const pr = st.provinces[id];
    const vei = rng.chance(0.06) ? 7 : rng.chance(0.15) ? 6 : rng.int(3, 5);
    const sev = (vei - 2) / 5;
    let dead = hitProvince(sim, pr, 0.12 * sev * sev, 0.3 * sev);
    if (vei >= 6) for (const nb of W[id].nbrs) dead += hitProvince(sim, st.provinces[nb], 0.03 * sev, 0.1 * sev);
    const owner = st.nations[pr.owner];
    const mt = sim.volcanoName(id);
    if (vei >= 6) {
      st.climate.volcanic = Math.max(st.climate.volcanic, vei === 7 ? 1.6 : 0.9);
      logEvent(sim, 'disaster', vei === 7 ? 5 : 4, `${mt} exploded in a cataclysmic eruption near ${L.v(pr)}! Ash darkened the skies across the world, and a volcanic winter followed. ${fmtPop(dead)} died in the blast.`, { nations: owner ? [owner.id] : [], loc: id });
    } else if (pr.pop > 2000) {
      logEvent(sim, 'disaster', dead > 5000 ? 3 : 2, `${mt} erupted, burying farms around ${L.v(pr)} under ash (${fmtPop(dead)} dead).`, { nations: owner ? [owner.id] : [], loc: id });
    }
  }
  // river floods
  if (rng.chance(0.02) && sim.riverProvs.length) {
    const id = rng.pick(sim.riverProvs);
    const pr = st.provinces[id];
    if (pr.pop > 20000) {
      const dead = hitProvince(sim, pr, rng.range(0.002, 0.02) * (era >= 7 ? 0.2 : 1), 0.06);
      const owner = st.nations[pr.owner];
      logEvent(sim, 'disaster', dead > 10000 ? 3 : 2, `Floods swept down the river at ${L.v(pr)}, drowning ${fmtPop(dead)}.`, { nations: owner ? [owner.id] : [], loc: id });
    }
  }
  // droughts (regional)
  const warming = st.climate.warming;
  if (rng.chance(0.007 * (1 + warming * 0.5))) {
    const center = rng.pick(st.provinces);
    if (center.pop > 10000) {
      const region = [center.id];
      for (const nb of W[center.id].nbrs) if (rng.chance(0.7)) region.push(nb);
      const months = rng.int(14, 48);
      for (const id of region) st.provinces[id].drought = Math.max(st.provinces[id].drought, months);
      const owner = st.nations[center.owner];
      logEvent(sim, 'disaster', 3, `A great drought began around ${L.v(center)}${owner ? ` in ${L.nt(owner)}` : ''}; the rains failed for ${Math.round(months / 12) <= 1 ? 'a year' : Math.round(months / 12) + ' years'}.`, { nations: owner ? [owner.id] : [], loc: center.id });
    }
  }
  // tropical storms
  if (rng.chance(0.01 * (1 + warming * 0.4)) && sim.stormProvs.length) {
    const id = rng.pick(sim.stormProvs);
    const pr = st.provinces[id];
    if (pr.pop > 30000) {
      const dead = hitProvince(sim, pr, rng.range(0.002, 0.012) * (era >= 8 ? 0.15 : 1), 0.05);
      const owner = st.nations[pr.owner];
      logEvent(sim, 'disaster', dead > 20000 ? 3 : 2, `A terrible ${era >= 6 ? 'hurricane' : 'storm'} battered ${L.v(pr)}, killing ${fmtPop(dead)}.`, { nations: owner ? [owner.id] : [], loc: id });
    }
  }
  // locusts / crop blight
  if (rng.chance(0.004)) {
    const id = rng.pick(st.provinces).id;
    const pr = st.provinces[id];
    if (pr.pop > 50000 && era < 8) {
      const region = [id, ...W[id].nbrs.filter(() => rng.chance(0.5))];
      for (const r of region) st.provinces[r].blight = 12;
      const owner = st.nations[pr.owner];
      logEvent(sim, 'disaster', 2, `${W[id].avgTemp > 15 ? 'Swarms of locusts' : 'A crop blight'} destroyed the harvest around ${L.v(pr)}.`, { nations: owner ? [owner.id] : [], loc: id });
    }
  }
  // great fires in cities
  if (rng.chance(0.006) && era < 8) {
    const pr = rng.weighted(st.provinces, (p) => p.pop * p.urb);
    if (pr && pr.pop * pr.urb > 50000) {
      hitProvince(sim, pr, 0.003, 0.08);
      const owner = st.nations[pr.owner];
      logEvent(sim, 'disaster', 2, `The Great Fire of ${L.v(pr)} burned for days and destroyed much of the city.`, { nations: owner ? [owner.id] : [], loc: pr.id });
      destroyWonders(sim, pr, 0.15);
    }
  }
  // industrial-era accidents
  if (era >= 8 && rng.chance(0.002)) {
    const pr = rng.weighted(st.provinces, (p) => (p.owner >= 0 && st.nations[p.owner].mods.unlocks.nukes ? p.pop * p.urb : 0));
    if (pr && pr.pop > 1e5) {
      const dead = hitProvince(sim, pr, 0.002, 0.1);
      pr.devast = Math.min(1, pr.devast + 0.4);
      const owner = st.nations[pr.owner];
      logEvent(sim, 'disaster', 4, `A reactor meltdown poisoned the land around ${L.v(pr)}${owner ? ` in ${L.nt(owner)}` : ''}; ${fmtPop(dead)} died and thousands fled.`, { nations: owner ? [owner.id] : [], loc: pr.id });
    }
  }
  // meteor impact: the rarest of all
  if (rng.chance(1 / (12 * 6000))) {
    const pr = rng.pick(st.provinces);
    const dead = hitProvince(sim, pr, 0.6, 0.8);
    for (const nb of W[pr.id].nbrs) hitProvince(sim, st.provinces[nb], 0.2, 0.4);
    st.climate.volcanic = Math.max(st.climate.volcanic, 1.2);
    logEvent(sim, 'disaster', 5, `A fireball fell from the heavens and struck ${L.v(pr)}! The impact killed ${fmtPop(dead)} and dust choked the sky for years.`, { loc: pr.id });
  }
}

export function destroyWonders(sim, pr, chance) {
  const st = sim.state;
  if (!pr.wonders || !pr.wonders.length) return;
  for (const wid of pr.wonders.slice()) {
    const w = st.wonders[wid];
    if (!w || w.destroyed) continue;
    if (sim.rng.chance(chance)) {
      w.destroyed = st.tick;
      pr.wonders = pr.wonders.filter((x) => x !== wid);
      logEvent(sim, 'culture', 3, `The ${w.name} at ${L.v(pr)} was destroyed, ${Math.round((st.tick - w.built) / 12)} years after it was built.`, { loc: pr.id });
    }
  }
}
