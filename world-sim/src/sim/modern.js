// Late-history and special events: steppe hordes, space-age milestones, great wars, nuclear weapons.
import { L, logEvent, TICKS_PER_YEAR, newId } from './core.js';
import { createPerson, addDeed, killPerson } from './people.js';
import { createNation, setOwner, collapseNation } from './nations.js';
import { inheritTechs, recomputeMods } from './tech.js';
import { TECHS, ERAS } from './data.js';
import { declareWar, endWar, atWarWith, power } from './war.js';
import { makeWord } from '../lang/language.js';
import { clamp, fmtPop, ordinalWord } from '../core/util.js';
import { BIOME } from '../world/biomes.js';
import { hasRes } from './resources.js';

// ---------------------------------------------------------------------------------------
/** A great khan unites the riders of the steppe (early eras only). */
export function yearlySteppe(sim) {
  const st = sim.state;
  const rng = sim.rng;
  if (sim.worldEra > 4 || !rng.chance(0.006)) return;
  const W = sim.world.provinces;
  const cands = st.provinces.filter((p) => {
    const wp = W[p.id];
    if (p.pop < 20000 || wp.wasteland) return false;
    const steppe = ((wp.biomeCounts[BIOME.steppe] || 0) + (wp.biomeCounts[BIOME.grassland] || 0) * 0.5 + (wp.biomeCounts[BIOME.colddesert] || 0) * 0.5) / wp.area;
    return steppe > 0.4 || (wp.resources.includes('horses') && steppe > 0.2);
  });
  if (!cands.length) return;
  const seed = rng.pick(cands);
  const owner = seed.owner >= 0 ? st.nations[seed.owner] : null;
  if (owner && owner.gov === 'horde') return;
  if (owner && owner.capital === seed.id) return;
  // gather nearby steppe provinces not belonging to strong capitals
  const group = [seed.id];
  for (const nb of W[seed.id].nbrs) {
    const q = st.provinces[nb];
    const qo = q.owner >= 0 ? st.nations[q.owner] : null;
    if (group.length < 4 && q.culture === seed.culture && (!qo || qo.capital !== nb) && rng.chance(0.7)) group.push(nb);
  }
  const prevOwners = new Set(group.map((p) => st.provinces[p].owner).filter((o) => o >= 0));
  const horde = createNation(sim, { capital: seed.id, provs: group, culture: seed.culture, religion: seed.religion, gov: 'horde', techs: owner ? owner.techs : undefined });
  if (owner) inheritTechs(sim, horde, owner, 0.9);
  let pop = 0;
  for (const p of group) pop += st.provinces[p].pop;
  horde.army = pop * 0.09;
  horde.stability = 75;
  const khan = st.people[horde.ruler];
  if (khan) {
    khan.traits = ['ambitious', 'warlike', khan.traits[0] === 'craven' ? 'brave' : khan.traits[0] || 'brave'].filter((v, i, a) => a.indexOf(v) === i);
    khan.mil = Math.max(khan.mil, 9);
    khan.fame += 10;
    addDeed(sim, khan, `United the riders of the steppe into ${L.nt(horde)}.`);
  }
  logEvent(sim, 'war', 4, `A great khan arose among the ${L.c(st.cultures[seed.culture])} riders: ${L.p(khan)} united the clans into ${L.nt(horde)}, and the settled lands trembled.`, { nations: [horde.id, ...prevOwners], loc: seed.id });
  // immediately ride against a former master or the richest neighbour
  let target = null, best = 0;
  for (const p of group) for (const nb of W[p].nbrs) {
    const o = st.provinces[nb].owner;
    if (o < 0 || o === horde.id) continue;
    const n = st.nations[o];
    const v = n.pop / Math.max(1, power(sim, n)) * (prevOwners.has(o) ? 2 : 1);
    if (v > best) { best = v; target = n; }
  }
  if (target) declareWar(sim, horde, target, 'horde', target.capital);
}

// ---------------------------------------------------------------------------------------
const SAT_NAMES = ['Herald', 'First Light', 'Little Star', 'Spark', 'Messenger', 'Dawn', 'Pathfinder', 'Wanderer'];
/** special narrative for world firsts of the space age */
export function techMilestone(sim, nation, key) {
  const st = sim.state;
  const rng = sim.rng;
  const cul = st.cultures[nation.culture];
  const mk = () => makeWord(cul.lang, rng, 2, 3);
  if (key === 'satellites') {
    const name = rng.chance(0.5) ? rng.pick(SAT_NAMES) : mk();
    logEvent(sim, 'science', 5, `${L.nt(nation)} launched "${name}", the first artificial moon, into orbit. For the first time, a made thing circled the world.`, { nations: [nation.id], loc: nation.capital });
    st.flags.spaceRace = st.tick;
  } else if (key === 'rocketry' && !st.flags.firstFlightNoted) {
    st.flags.firstFlightNoted = true;
  } else if (key === 'spacecolonies') {
    const moon = mk();
    const age = rng.int(30, 45);
    const pioneer = createPerson(sim, { nation: nation.id, culture: nation.culture, religion: nation.religion, born: st.tick - age * TICKS_PER_YEAR, role: 'great', great: 'explorer', traits: ['brave', 'diligent'], birthplace: nation.capital, fame: 25 });
    addDeed(sim, pioneer, `Led the founding of ${moon} Station, the first settlement beyond the world.`);
    st.flags.colonyName = moon;
    logEvent(sim, 'science', 5, `${L.pn(pioneer)} of ${L.nt(nation)} led the first settlers to the moon ${moon}: humanity now lives beyond the world.`, { nations: [nation.id], loc: nation.capital });
  } else if (key === 'starships') {
    const ship = mk();
    logEvent(sim, 'science', 5, `The generation ship "${ship}" departed from orbit above ${L.nt(nation)}, carrying ten thousand souls toward a distant star. They will not arrive for centuries.`, { nations: [nation.id], loc: nation.capital });
    st.flags.starships = (st.flags.starships || 0) + 1;
  } else if (key === 'fission') {
    logEvent(sim, 'science', 4, `${L.nt(nation)} tested the first atomic bomb. A new sun briefly rose over its deserts; the world would never be quite safe again.`, { nations: [nation.id], loc: nation.capital });
  } else if (key === 'internet') {
    logEvent(sim, 'science', 4, `A web of linked thinking-machines spread out from ${L.nt(nation)}: soon anyone could speak to anyone, anywhere in the world.`, { nations: [nation.id], loc: nation.capital });
  } else if (key === 'ai') {
    logEvent(sim, 'science', 5, `In ${L.nt(nation)}, a machine first spoke with a mind of its own. Scholars argued whether it was alive.`, { nations: [nation.id], loc: nation.capital });
  }
}

/** yearly flavour once space colonies exist; also a chance of a new space milestone */
export function yearlySpace(sim) {
  const st = sim.state;
  const rng = sim.rng;
  if (!st.flags.colonyName || !rng.chance(0.02)) return;
  const spacefarers = sim.aliveNations().map((id) => st.nations[id]).filter((n) => n.mods && n.mods.unlocks.space);
  if (!spacefarers.length) return;
  const n = rng.pick(spacefarers);
  const cul = st.cultures[n.culture];
  const place = makeWord(cul.lang, rng, 2, 3);
  const texts = [
    `${L.nt(n)} founded a mining outpost on the asteroid ${place}.`,
    `A city of glass domes, ${place}, was raised by ${L.nt(n)} on a red and dusty world.`,
    `The colony of ${st.flags.colonyName} grew past a million people; its children had never seen a sky with clouds.`,
    `Explorers from ${L.nt(n)} landed on the frozen moon ${place} and found oceans beneath the ice.`,
  ];
  logEvent(sim, 'science', 3, rng.pick(texts), { nations: [n.id], loc: n.capital });
}

// ---------------------------------------------------------------------------------------
/** Is this war big enough to be remembered as a Great War? Called after declaration. */
export function maybeGreatWar(sim, war) {
  const st = sim.state;
  if (!war || sim.worldEra < 6) return;
  const n = war.att.length + war.def.length;
  const top = sim.aliveNations().map((id) => st.nations[id]).sort((a, b) => power(sim, b) - power(sim, a)).slice(0, 3).map((x) => x.id);
  const greats = [...war.att, ...war.def].filter((id) => top.includes(id)).length;
  let pop = 0;
  for (const id of [...war.att, ...war.def]) pop += st.nations[id] ? st.nations[id].pop : 0;
  const share = pop / Math.max(1, sim.worldPop);
  if (n >= 6 && greats >= 2 && share > 0.4) {
    st.flags.greatWars = (st.flags.greatWars || 0) + 1;
    const k = st.flags.greatWars;
    war.oldName = war.name;
    war.name = k === 1 ? 'The Great War' : `The ${ordinalWord(k)} World War`;
    war.great = true;
    logEvent(sim, 'war', 5, `The world went to war: ${L.w(war)} engulfed ${n} nations, from ${L.nt(st.nations[war.attLeader])} to ${L.nt(st.nations[war.defLeader])}.`, { nations: [...war.att, ...war.def], loc: st.nations[war.defLeader]?.capital ?? -1 });
  }
}

/** Nuclear powers losing a war may use the bomb; deterrence keeps it rare. */
export function monthlyNuclear(sim) {
  const st = sim.state;
  const rng = sim.rng;
  if (sim.worldEra < 8) return;
  for (const wid of sim.activeWars) {
    const war = st.wars[wid];
    if (!war || !war.active) continue;
    const A = st.nations[war.attLeader], D = st.nations[war.defLeader];
    if (!A || !D) continue;
    const aNuke = A.mods && A.mods.unlocks.nukes && hasRes(A, 'uranium'), dNuke = D.mods && D.mods.unlocks.nukes && hasRes(D, 'uranium');
    if (!aNuke && !dNuke) continue;
    // the desperate side
    let user = null, victim = null;
    if (dNuke && war.score > 55) { user = D; victim = A; }
    else if (aNuke && war.score < -55) { user = A; victim = D; }
    if (!user) continue;
    const taboo = st.flags.nukesUsed ? 0.5 : 1;
    const deterred = victim.mods && victim.mods.unlocks.nukes ? 0.35 : 1;
    if (!rng.chance(0.012 * taboo * deterred)) continue;
    nuclearStrike(sim, war, user, victim);
    if (victim.mods && victim.mods.unlocks.nukes && rng.chance(0.6)) nuclearStrike(sim, war, victim, user, true);
  }
}

function nuclearStrike(sim, war, user, victim, retaliation = false) {
  const st = sim.state;
  const W = sim.world.provinces;
  const targets = victim.provs.slice().sort((a, b) => st.provinces[b].pop * st.provinces[b].urb - st.provinces[a].pop * st.provinces[a].urb).slice(0, retaliation ? 2 : 1 + (sim.rng.chance(0.4) ? 1 : 0));
  let dead = 0;
  for (const p of targets) {
    const pr = st.provinces[p];
    const k = pr.pop * 0.35;
    pr.pop -= k; dead += k;
    pr.devast = 1; pr.dev = Math.max(0.3, pr.dev * 0.3);
    for (const nb of W[p].nbrs) { const q = st.provinces[nb]; const kk = q.pop * 0.05; q.pop -= kk; dead += kk; q.devast = Math.min(1, q.devast + 0.4); }
    if (pr.wonders) for (const wid of pr.wonders) { const w = st.wonders[wid]; if (w && !w.destroyed) w.destroyed = st.tick; }
    pr.wonders = [];
  }
  sim.deaths.war += dead;
  st.flags.nukesUsed = (st.flags.nukesUsed || 0) + targets.length;
  st.climate.volcanic = Math.max(st.climate.volcanic, Math.min(2.5, 0.4 * st.flags.nukesUsed));
  victim.stability = clamp(victim.stability - 30, 0, 100);
  user.stability = clamp(user.stability - 10, 0, 100);
  const names = targets.map((p) => L.v(st.provinces[p])).join(' and ');
  const first = st.flags.nukesUsed <= targets.length;
  logEvent(sim, 'war', 5, `${retaliation ? 'In retaliation, ' : ''}${L.nt(user)} unleashed atomic fire on ${names}${first ? ' — the first time such weapons were used in war' : ''}. ${fmtPop(dead)} people died, and the cities burned for days (${L.w(war)}).`, { nations: [user.id, victim.id], loc: targets[0] });
  if (st.flags.nukesUsed >= 6 && !st.flags.nuclearWinter) {
    st.flags.nuclearWinter = st.tick;
    st.climate.volcanic = 2.5;
    logEvent(sim, 'world', 5, `Smoke from burning cities blotted out the sun. A nuclear winter fell upon the whole world; harvests failed everywhere.`, {});
  }
  // a horrified world forces peace
  if (sim.rng.chance(0.5)) endWar(sim, war, 'white');
}

// ---------------------------------------------------------------------------------------
/** Global crises of the industrial and later ages keep history from freezing. */
export function yearlyCrisis(sim) {
  const st = sim.state;
  const rng = sim.rng;
  const era = sim.worldEra;
  if (era < 6) return;
  if (st.flags.crisisUntil && st.tick < st.flags.crisisUntil) {
    // ongoing crisis keeps weighing on every government
    for (const id of sim.aliveNations()) { const n = st.nations[id]; n.stability = clamp(n.stability - rng.range(1, 4), 0, 100); }
    return;
  }
  if (!rng.chance(0.006 + (era >= 9 ? 0.003 : 0))) return;
  const kinds = ['depression', 'depression', 'pandemic'];
  if (era >= 7 && !st.flags.energyDone) kinds.push('energy');
  if (st.climate.warming > 0.8 && (!st.flags.lastClimateCrisis || st.tick - st.flags.lastClimateCrisis > 400 * TICKS_PER_YEAR)) kinds.push('climate');
  if (era >= 10) kinds.push('automation');
  const kind = rng.pick(kinds);
  const years = rng.int(6, 16);
  st.flags.crisisUntil = st.tick + years * TICKS_PER_YEAR;
  st.flags.crisisKind = kind;
  const alive = sim.aliveNations().map((id) => st.nations[id]);
  const hit = (n, s, u) => { n.stability = clamp(n.stability - s, 0, 100); for (const p of n.provs) st.provinces[p].unrest = clamp(st.provinces[p].unrest + u, 0, 100); };
  if (kind === 'depression') {
    if (st.flags.lastDepression && st.tick - st.flags.lastDepression < 150 * TICKS_PER_YEAR) { st.flags.crisisUntil = 0; return; }
    st.flags.lastDepression = st.tick;
    st.flags.depressions = (st.flags.depressions || 0) + 1;
    for (const n of alive) { hit(n, rng.range(12, 28), rng.range(5, 15)); n.treasury *= 0.6; }
    const lead = rng.pick(alive.filter((n) => n.provs.length >= 8)) || alive[0];
    const texts = [
      `The great markets crashed: a world depression began. Factories fell silent, savings vanished and angry crowds filled the squares of every capital.`,
      `A banking panic that started in ${L.nt(lead)} spread around the world: trade collapsed, and millions lost their work and their homes.`,
      `The ${st.flags.depressions === 1 ? 'first' : 'latest'} great depression struck: prices tumbled, farms were abandoned and strongmen promised easy answers to desperate people.`,
    ];
    logEvent(sim, 'world', 5, rng.pick(texts), { nations: lead ? [lead.id] : [] });
  } else if (kind === 'energy') {
    st.flags.energyDone = st.tick;
    for (const n of alive) hit(n, n.mods && n.mods.unlocks.green ? 4 : rng.range(10, 22), rng.range(3, 10));
    logEvent(sim, 'world', 4, `The old oil fields ran dry and fuel prices soared: an energy crisis shook the world's economies.`, {});
  } else if (kind === 'climate') {
    st.flags.lastClimateCrisis = st.tick;
    let moved = 0;
    for (const pr of st.provinces) {
      const wp = sim.world.provinces[pr.id];
      if ((wp.coastal && wp.avgElev < 0.06) || wp.avgTemp > 24) { const k = pr.pop * rng.range(0.03, 0.08); pr.pop -= k; moved += k; pr.unrest = clamp(pr.unrest + 15, 0, 100); }
    }
    for (const n of alive) hit(n, rng.range(6, 14), 4);
    logEvent(sim, 'world', 5, rng.pick([
      `Rising seas and scorching summers drove ${fmtPop(moved)} climate refugees from the coasts and the tropics; borders strained under the flood of the displaced.`,
      `The heat became unbearable in the lowlands and the tropics: ${fmtPop(moved)} people abandoned their homes, and drowned harbour towns were left to the sea.`,
    ]), {});
  } else if (kind === 'pandemic') {
    const origin = rng.weighted(st.provinces, (p) => p.pop * (p.urb + 0.05));
    if (origin && sim.spawnDisease) {
      const d = sim.spawnDisease(origin.id, { kind: 'cough', severity: 2 });
      if (d) { d.cfr = Math.max(d.cfr, 0.25); d.beta = Math.max(d.beta, 2.6); }
    }
    for (const n of alive) hit(n, rng.range(5, 12), 5);
    st.flags.crisisUntil = st.tick + 3 * TICKS_PER_YEAR;
  } else if (kind === 'automation') {
    for (const n of alive) hit(n, rng.range(10, 20), rng.range(6, 14));
    logEvent(sim, 'world', 4, `Thinking machines took over most of the world's work. Millions found themselves without purpose, and old political orders shook.`, {});
  }
}

// ---------------------------------------------------------------------------------------
/** Omens and spectacles: comets, eclipses, great games. Pure flavour, read differently by each age. */
export function yearlyOmens(sim) {
  const st = sim.state;
  const rng = sim.rng;
  const era = sim.worldEra;
  const alive = sim.aliveNations().map((id) => st.nations[id]);
  if (!alive.length) return;
  if (rng.chance(1 / 160)) {
    const n = rng.weighted(alive, (x) => x.provs.length);
    const r = st.people[n.ruler];
    const text = era <= 4
      ? rng.pick([
        `A great comet blazed across the sky for forty nights. The priests of ${L.nt(n)} called it ${rng.pick(['an omen of war', 'a sign of the gods\' favour', 'a warning of plague', 'the herald of a new age'])}.`,
        `A fiery star with a long tail hung over ${L.nt(n)}; ${L.p(r)} ordered sacrifices to avert its curse.`,
      ])
      : `Astronomers of ${L.nt(n)} predicted the return of a great comet, and it appeared on the very night they foretold.`;
    logEvent(sim, 'world', 2, text, { nations: [n.id], loc: n.capital, k: 'omen' });
  }
  if (rng.chance(1 / 120)) {
    const n = rng.weighted(alive, (x) => x.pop);
    const text = era <= 3
      ? `The sun went dark at midday over ${L.nt(n)}. ${rng.pick(['Panic filled the streets until the light returned.', 'The people beat drums to frighten away the beast devouring the sun.', `${L.p(st.people[n.ruler])} feared for the throne and gave great gifts to the temples.`])}`
      : `A total eclipse of the sun darkened ${L.nt(n)}; crowds gathered to watch ${era >= 6 ? 'through smoked glass' : 'in wonder'}.`;
    logEvent(sim, 'world', 2, text, { nations: [n.id], loc: n.capital, k: 'omen' });
  }
  const golden = alive.filter((x) => x.golden > st.tick && x.provs.length >= 5);
  if (golden.length && rng.chance(0.012)) {
    const n = rng.pick(golden);
    const cap = st.provinces[n.capital];
    const games = era >= 6 ? 'the World Games' : `the Great Games of ${cap.name}`;
    logEvent(sim, 'culture', 2, `${L.nt(n)} held ${games}: athletes and poets came from every land, and for a season old enemies feasted together.`, { nations: [n.id], loc: n.capital, k: 'games' });
  }
}

// ---------------------------------------------------------------------------------------
/**
 * The Fall: very rarely, long after the world has reached its highest ages, the global order
 * unravels — nuclear war, a broken climate, a pandemic or a cascade of failures. Most people die,
 * empires shatter and centuries of knowledge are lost; the survivors must find it again.
 * Keeps very old worlds from standing still.
 */
export function yearlyFall(sim) {
  const st = sim.state;
  const rng = sim.rng;
  const f = st.flags;
  if (sim.worldEra < 9) return;
  if (!f.highSince || (f.lastFall && f.highSince < f.lastFall)) f.highSince = st.tick;
  const years = (st.tick - f.highSince) / TICKS_PER_YEAR;
  if (years < 250) return;
  let p = 0.0014;
  if (f.nukesUsed) p *= 1 + Math.min(3, f.nukesUsed / 4);
  if (st.climate.anomaly > 1.2) p *= 1.8;
  if (!rng.chance(p)) return;

  const causes = ['pandemic', 'unraveling'];
  if (f.nukesUsed || sim.activeWars.size > 2) causes.push('nuclear', 'nuclear');
  if (st.climate.anomaly > 0.8) causes.push('climate', 'climate');
  const cause = rng.pick(causes);
  const target = rng.int(2, 5); // the age the survivors fall back to
  f.lastFall = st.tick;
  f.falls = (f.falls || 0) + 1;
  st.lostTech = st.lostTech || {};
  // people
  const loss = { nuclear: 0.62, climate: 0.5, pandemic: 0.45, unraveling: 0.48 }[cause];
  let dead = 0, before = 0;
  for (const pr of st.provinces) {
    before += pr.pop;
    const d = pr.pop * clamp(loss * rng.range(0.55, 1.4), 0.08, 0.92);
    pr.pop -= d; dead += d;
    pr.urb *= 0.45;
    pr.dev = Math.max(1, pr.dev * 0.5);
    pr.unrest = Math.max(pr.unrest, 40);
  }
  for (const id in st.armies) st.armies[id].soldiers = Math.max(50, Math.round(st.armies[id].soldiers * 0.25));
  // knowledge
  let lost = 0;
  for (let i = 0; i < TECHS.length; i++) if (TECHS[i].era > target && st.firstTech[i]) { st.lostTech[i] = st.firstTech[i]; delete st.firstTech[i]; lost++; }
  for (const id of sim.aliveNations()) {
    const n = st.nations[id];
    const keep = target + (n.provs.length <= 3 && rng.chance(0.1) ? 1 : 0);
    for (let i = 0; i < TECHS.length; i++) if (n.techs[i] && TECHS[i].era > keep) n.techs[i] = 0;
    recomputeMods(sim, n);
    n.stability = Math.min(n.stability, rng.range(8, 30));
    n.treasury = Math.min(n.treasury, 40);
    n.research = 0;
    n.army = Math.round(n.army * 0.25);
  }
  // the great states shatter
  const big = sim.aliveNations().map((id) => st.nations[id]).filter((n) => n.provs.length >= 12);
  for (const n of big) if (n.alive && rng.chance(0.65)) collapseNation(sim, n);
  let maxEra = 0;
  for (const id of sim.aliveNations()) maxEra = Math.max(maxEra, st.nations[id].era);
  sim.worldEra = maxEra;
  st.worldEra = maxEra;
  st.eraHistory.push({ era: maxEra, tick: st.tick, nation: null, fall: true });
  const share = dead / Math.max(1, before);
  const text = {
    nuclear: 'The Fall: at last the great powers emptied their arsenals. Cities burned, the sky stayed dark for years and the harvests failed everywhere.',
    climate: 'The Fall: the climate broke. Harvests failed on every continent, the coasts drowned and the great cities emptied as their people fled.',
    pandemic: 'The Fall: a new sickness spread around the world faster than any before it, and the systems that fed, healed and governed people collapsed with it.',
    unraveling: 'The Fall: one failure led to the next — power, money, trade and food — until the whole web of the world tore apart.',
  }[cause];
  logEvent(sim, 'world', 5, `${text} About ${Math.round(share * 100)}% of humanity (${fmtPop(dead)} people) died, the great states shattered, and the knowledge of ${lost} inventions was lost. The survivors lived as people of the ${ERAS[maxEra].name} again.${f.colonyName ? ' Far above, the colonies fell silent.' : ''}`, { nations: [], loc: -1, k: 'fall' });
  f.colonyName = null;
}
