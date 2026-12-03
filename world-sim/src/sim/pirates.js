// Pirates. Where sea trade is rich and no strong hand keeps order, raiders gather in a haven on the
// coast under a captain with a fearsome name. They sack coastal towns and seize cargoes, grow bold
// with plunder, and are hunted by the fleets of the realms they rob, until ships of steam sweep
// them from the sea. Captains are people of the chronicle; a band can outlive its captain when a
// lieutenant takes command.
import { L, logEvent, TICKS_PER_YEAR } from './core.js';
import { clamp } from '../core/util.js';
import { createPerson, killPerson, addDeed } from './people.js';

const EPITHETS = {
  m: ['Redbeard', 'Blackhand', 'the Sea-Wolf', 'One-Eye', 'the Shark', 'Silvertooth', 'Stormcrow', 'the Drowned Man', 'Ironhook', 'the Butcher'],
  f: ['the Sea-Queen', 'Red Hand', 'Blackhair', 'the She-Wolf', 'Silver-Eyes', 'Stormcrow', 'the Widow of the Waves', 'Ironhook'],
};
const BANDS = [
  (h) => `the Brotherhood of the ${h.pick(['Black Sail', 'Red Hand', 'Iron Hook', 'Grey Gull', 'Broken Oar', 'Drowned Moon', 'Bone Flag'])}`,
  (h) => `the ${h.pick(['Black', 'Red', 'Grey', 'Crimson'])} Fleet`,
  (h, haven) => `the Sea-Wolves of ${haven.name}`,
  (h, haven) => `the Corsairs of ${haven.name}`,
  (h) => `the ${h.pick(['Black', 'Red', 'Tattered', 'Bloody'])} Sails`,
];
const RAIDS = [
  (b, c, p) => `${b} under ${c} sacked ${p} and carried off its people to sell as slaves.`,
  (b, c, p) => `${b} under ${c} burned the harbour of ${p}.`,
  (b, c, p) => `${b} under ${c} seized the grain fleet off ${p}; there was hunger in the town that winter.`,
  (b, c, p) => `${c} and ${b} held the merchants of ${p} for ransom.`,
  (b, c, p) => `${b} under ${c} fell on ${p} at night and stripped its temples bare.`,
];

const theBand = (b) => b.name.charAt(0).toUpperCase() + b.name.slice(1);
const was = (b) => (/(Wolves|Corsairs|Sails)$/.test(b.name) ? 'were' : 'was');

function reach(world, haven, range) {
  const W = world.provinces;
  const out = new Set();
  for (const nb of W[haven].nbrs) if (W[nb].coastal) out.add(nb);
  for (const sl of W[haven].seaLinks) { if (sl.d > range) break; out.add(sl.to); }
  out.delete(haven);
  return [...out];
}

function newCaptain(sim, band, haven, successor) {
  const st = sim.state;
  const rng = sim.rng;
  const pr = st.provinces[haven];
  const per = createPerson(sim, {
    nation: -1, culture: pr.culture, religion: pr.religion, born: st.tick - rng.int(successor ? 24 : 28, 42) * TICKS_PER_YEAR,
    role: 'pirate', traits: rng.chance(0.5) ? ['cruel', 'greedy'] : ['brave'], birthplace: haven, fame: 6,
  });
  per.epithet = rng.pick(EPITHETS[per.gender] || EPITHETS.m);
  per.title = 'Captain';
  per.band = band.id;
  band.captain = per.id;
  band.captains.push(per.id);
  return per;
}

function endBand(sim, band, reason) {
  const st = sim.state;
  band.active = false;
  band.ended = st.tick;
  band.endReason = reason;
}

export function yearlyPirates(sim) {
  const st = sim.state;
  const rng = sim.rng;
  const world = sim.world;
  if (!st.pirates) st.pirates = {};
  const era = sim.worldEra;
  const active = Object.values(st.pirates).filter((b) => b.active);
  // ---- new bands, from the Classical Age until steam
  if (era >= 1 && era <= 5 && active.length < 4 && rng.chance(0.035)) {
    const W = world.provinces;
    const busy = (p) => (sim.tradeLinks[p] ? sim.tradeLinks[p].length : 0);
    let best = null, bestScore = 0;
    for (let k = 0; k < 40; k++) {
      const p = rng.int(0, st.provinces.length - 1);
      const pr = st.provinces[p];
      if (!W[p].coastal || pr.pop < 800 || active.some((b) => b.haven === p)) continue;
      let trade = busy(p);
      for (const q of reach(world, p, 80)) trade += busy(q);
      if (trade < 3) continue;
      const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
      const weak = !owner ? 2 : (owner.stability < 45 ? 1.5 : 1) * (owner.provs.length <= 3 ? 1.4 : 1) * (owner.capital === p ? 0.3 : 1);
      const score = trade * weak * (1 + pr.unrest / 40) * rng.range(0.6, 1.4);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    if (best != null) {
      const pr = st.provinces[best];
      const band = { id: (st.nextPirate = (st.nextPirate || 0) + 1), name: '', haven: best, ships: rng.int(4, 12), raids: 0, loot: 0, born: st.tick, active: true, ended: null, endReason: null, captain: null, captains: [], lastLog: -999, raided: {} };
      band.name = rng.pick(BANDS)(rng, pr);
      st.pirates[band.id] = band;
      const cap = newCaptain(sim, band, best, false);
      const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
      logEvent(sim, 'war', 2, `${L.v(pr)}${owner ? ` in ${L.nt(owner)}` : ''} became a nest of pirates: ${L.p(cap)} and ${band.name} began to prey on the ships and coasts of the sea around it.`, { nations: owner ? [owner.id] : [], loc: best });
      addDeed(sim, cap, `Gathered ${band.name} at ${pr.name}`);
    }
  }
  // ---- the bands at work
  for (const band of active) {
    const haven = st.provinces[band.haven];
    let cap = st.people[band.captain];
    // a dead captain: a lieutenant takes over, or the crews scatter
    if (!cap || cap.died != null) {
      if (era <= 5 && rng.chance(0.6)) {
        const old = cap;
        cap = newCaptain(sim, band, band.haven, true);
        if (old) logEvent(sim, 'war', 1, `After the death of ${L.p(old)}, ${L.p(cap)} took command of ${band.name}.`, { loc: band.haven });
      } else {
        endBand(sim, band, 'scattered');
        logEvent(sim, 'war', 1, `${theBand(band)} broke up after the death of ${cap ? L.p(cap) : 'its captain'}.`, { loc: band.haven });
        continue;
      }
    }
    // steam ends the age of sail and its pirates
    if (era >= 6 && rng.chance(0.3)) {
      const hunter = sim.aliveNations().map((id) => st.nations[id]).filter((n) => n.mods && n.mods.naval > 0).sort((a, b) => b.mods.naval - a.mods.naval)[0];
      endBand(sim, band, 'steam');
      killPerson(sim, cap, 'executed', { silent: true, noSuccession: true });
      logEvent(sim, 'war', 2, `${hunter ? `The steam warships of ${L.nt(hunter)}` : 'Warships of steam and iron'} hunted down the last of ${band.name}; ${L.p(cap)} was hanged at the harbour mouth.`, { nations: hunter ? [hunter.id] : [], loc: band.haven });
      continue;
    }
    // raids
    const targets = reach(world, band.haven, 60 + band.ships * 2).filter((p) => st.provinces[p].pop > 300);
    const nRaids = Math.min(4, 1 + Math.floor(band.ships / 20));
    const raidedBy = new Set();
    for (let r = 0; r < nRaids && targets.length; r++) {
      // the richest towns draw them
      let t = targets[0], tw = -1;
      for (let k = 0; k < 5; k++) { const q = rng.pick(targets); const w = st.provinces[q].pop * (st.provinces[q].dev || 1) * rng.range(0.5, 1.5); if (w > tw) { tw = w; t = q; } }
      const pr = st.provinces[t];
      const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
      const guard = (pr.fort || 0) * 0.1 + (owner && owner.mods ? owner.mods.naval / 220 : 0);
      if (!rng.chance(clamp(0.75 - guard, 0.15, 0.85))) continue;
      const loss = pr.pop * rng.range(0.002, 0.012);
      pr.pop -= loss;
      pr.devast = Math.min(1, pr.devast + 0.05);
      pr.unrest = clamp(pr.unrest + 3, 0, 100);
      const loot = Math.round(pr.pop * 0.002 * (pr.dev || 1));
      band.loot += loot;
      band.raids++;
      band.ships = Math.min(80, band.ships + rng.int(0, 2));
      if (owner) { owner.treasury -= Math.min(owner.treasury > 0 ? owner.treasury * 0.02 : 0, loot * 0.05); raidedBy.add(owner.id); band.raided[owner.id] = (band.raided[owner.id] || 0) + 1; }
      cap.fame = Math.min(60, cap.fame + 0.6);
      const big = owner && owner.capital === t;
      if (band.raids === 1 || big || st.tick - band.lastLog > 6 * TICKS_PER_YEAR) {
        band.lastLog = st.tick;
        logEvent(sim, 'war', big ? 3 : 2, rng.pick(RAIDS)(theBand(band), L.p(cap), L.v(pr)), { nations: owner ? [owner.id] : [], loc: t });
        if (band.raids === 1 || big) addDeed(sim, cap, `Raided ${pr.name}`);
      }
    }
    // the robbed strike back
    for (const nid of raidedBy) {
      const n = st.nations[nid];
      if (!n || !n.alive || !n.mods || n.mods.naval < 12 || n.provs.length < 4 || !rng.chance(0.12)) continue;
      const fleet = n.mods.naval * Math.sqrt(n.provs.length) * rng.range(0.5, 1.5);
      const pirates = band.ships * 3 * rng.range(0.6, 1.4);
      const ruler = st.people[n.ruler];
      if (fleet > pirates) {
        endBand(sim, band, 'destroyed');
        const fate = rng.next();
        if (fate < 0.6) {
          killPerson(sim, cap, 'executed', { silent: true, noSuccession: true });
          logEvent(sim, 'war', 3, `The fleet of ${L.nt(n)} burned the pirate haven of ${L.v(haven)}. ${L.p(cap)} was taken and hanged, and ${band.name} ${was(band)} no more.`, { nations: [n.id], loc: band.haven });
        } else if (fate < 0.85) {
          killPerson(sim, cap, 'battle', { silent: true, noSuccession: true });
          logEvent(sim, 'war', 3, `${L.p(cap)} went down fighting when the warships of ${L.nt(n)} caught ${band.name} off ${L.v(haven)}.`, { nations: [n.id], loc: band.haven });
        } else {
          logEvent(sim, 'war', 3, `The fleet of ${L.nt(n)} destroyed ${band.name} at ${L.v(haven)}, but ${L.p(cap)} escaped with a single ship and was never seen again.`, { nations: [n.id], loc: band.haven });
          cap.vanished = true;
        }
        if (ruler) addDeed(sim, ruler, `Destroyed the pirates of ${haven.name}`);
        break;
      } else {
        band.ships = Math.max(3, Math.round(band.ships * 0.8));
        n.treasury -= Math.max(0, n.treasury * 0.03);
        logEvent(sim, 'war', 2, `An expedition sent by ${L.nt(n)} against ${band.name} was beaten off; ${L.p(cap)} grew more famous than ever.`, { nations: [n.id], loc: band.haven });
        cap.fame = Math.min(60, cap.fame + 3);
      }
    }
    if (!band.active) continue;
    // a captain grown rich may buy a pardon
    if (band.raids > 12 && rng.chance(0.02)) {
      const owner = haven.owner >= 0 ? st.nations[haven.owner] : null;
      endBand(sim, band, 'pardoned');
      cap.role = 'noble';
      cap.title = '';
      if (owner) { cap.nation = owner.id; }
      logEvent(sim, 'war', 2, `${L.p(cap)} bought a royal pardon${owner ? ` from ${L.nt(owner)}` : ''} with plunder and settled down as a respectable landowner; ${band.name} melted away.`, { nations: owner ? [owner.id] : [], loc: band.haven });
    }
  }
}

/** for the map and panels */
export function activeBands(st) {
  return st.pirates ? Object.values(st.pirates).filter((b) => b.active) : [];
}
