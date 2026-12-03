// The Simulation: owns the state, runs the monthly tick, keeps derived caches.
import { RNG } from '../core/rng.js';
import { clamp, hsl2rgb, MinHeap } from '../core/util.js';
import { TICKS_PER_YEAR, yearOf, L, logEvent, pruneEvents, newId } from './core.js';
import { TECHS, TECH_INDEX, ERAS } from './data.js';
import { makeLanguage, makeWord, placeName } from '../lang/language.js';
import { cultureNames, folkReligionName } from './naming.js';
import { carryingCapacity, monthlyDemography, yearlyDemography } from './demography.js';
import { createNation, yearlyNation, expandNation, formNewStates, checkRebellions, processPendingDeaths, neighborNations, baseTechsFor } from './nations.js';
import { yearlyPeople, prunePeople, createPerson, ageOf, yearlyOrphans } from './people.js';
import { yearlyResearch, recomputeMods } from './tech.js';
import { monthlyWars, yearlyDiplomacy, startRevolt, startSuccessionWar, removeArmy } from './war.js';
import { monthlyDisease, armyDisease, spawnDisease } from './disease.js';
import { monthlyDisasters, yearlyClimate } from './disasters.js';
import { yearlyReligion, yearlyCulture, maybeFoundReligion, maybeSchism, yearlyGreatPeople } from './society.js';
import { updateTrade, tradePartners } from './trade.js';
import { yearlyPlaceNames } from './placenames.js';
import { yearlyHolyCities } from './holy.js';
import { yearlyPirates } from './pirates.js';
import { yearlyGames } from './games.js';
import { initHistory, takeKeyframe, yearlyHistory } from './history.js';
import { yearlySteppe, yearlySpace, techMilestone, maybeGreatWar, monthlyNuclear, yearlyCrisis, yearlyFall, yearlyOmens } from './modern.js';
import { computeContinents, yearlyFirstContact, yearlyMigrations } from './peoples.js';
import { BIOME } from '../world/biomes.js';

export const SAVE_VERSION = 1;

/** Bring saves from older versions up to date (fill in fields added later). */
export function migrateState(state) {
  state.version = state.version || 1;
  state.flags = state.flags || {};
  state.interventions = state.interventions || [];
  state.warCounts = state.warCounts || {};
  state.eraHistory = state.eraHistory || [{ era: 0, tick: 0 }];
  for (const pr of state.provinces) {
    if (pr.blight == null) pr.blight = 0;
    if (pr.wonders == null) pr.wonders = [];
    if (pr.prevOwner == null) pr.prevOwner = -1;
  }
  for (const id in state.nations) {
    const n = state.nations[id];
    if (n.colonies == null) n.colonies = 0;
    if (n.nameHistory == null) n.nameHistory = [];
    if (n.hist == null) n.hist = [];
    if (n.govSince == null) n.govSince = n.founded;
    if (Array.isArray(n.allies)) n.allies = [...new Set(n.allies)].filter((a) => state.nations[a] && state.nations[a].alive);
  }
  return state;
}

/** A short fingerprint of the generated geometry, to detect a map that no longer matches a save. */
export function worldFingerprint(world) {
  let h = 2166136261;
  for (const p of world.provinces) { h ^= p.cells.length + p.seat * 7; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + ':' + world.provinces.length;
}

export class Simulation {
  constructor(world, state) {
    this.world = world;
    this.state = migrateState(state);
    this.rng = new RNG(state.rng);
    this.living = new Set();
    this.activeWars = new Set();
    this.activeDiseases = new Set();
    this.pendingDeaths = new Set();
    this.ownerChanges = new Map();
    this.ownerVersion = 1;
    this.nameVersion = 1;
    this.routeVersion = 1;
    this.recentBattles = [];
    this.tradeLinks = [];
    this.aliveDirty = true;
    this._alive = [];
    this.onEvent = null;
    this.deaths = { plague: 0, famine: 0, disaster: 0, war: 0 };
    this.nbrCache = new Map();
    this.startRevolt = (n, provs, type) => startRevolt(this, n, provs, type);
    this.startSuccessionWar = (n) => startSuccessionWar(this, n);
    this.removeArmy = (id) => removeArmy(this, id);
    this.armyDisease = (a) => armyDisease(this, a);
    this.techMilestone = (n, k) => techMilestone(this, n, k);
    this.maybeGreatWar = (w) => maybeGreatWar(this, w);
    this.spawnDisease = (p, o) => spawnDisease(this, p, o);
    this.tribalAgri = 0.92;
    const W = world.provinces;
    this.tectonicProvs = W.filter((p) => p.tectonic > 0.15 && !p.wasteland).map((p) => p.id);
    this.volcanoProvs = W.filter((p) => p.volcano >= 0).map((p) => p.id);
    this.riverProvs = W.filter((p) => p.river >= 2).map((p) => p.id);
    this.stormProvs = W.filter((p) => p.coastal && Math.abs(p.lat) > 8 && Math.abs(p.lat) < 32).map((p) => p.id);
    computeContinents(this);
    this.rebuildCaches();
  }

  get worldEra() { return this.state.worldEra || 0; }
  get worldPop() { return this.state.worldPop || 0; }
  set worldPop(v) { this.state.worldPop = v; }
  get worldUrban() { return this.state.worldUrban ?? 0.05; }
  set worldUrban(v) { this.state.worldUrban = v; }
  set worldEra(v) { this.state.worldEra = v; }
  get bigBattle() { return [6000, 12000, 15000, 20000, 30000, 50000, 120000, 250000, 300000, 300000, 300000][this.worldEra] || 300000; }
  get bigWarPop() { return Math.max(2e6, this.worldPop * 0.12); }

  rebuildCaches() {
    const st = this.state;
    this.living.clear();
    for (const id in st.people) if (st.people[id].died == null) this.living.add(+id);
    this.activeWars.clear();
    for (const id in st.wars) if (st.wars[id].active) this.activeWars.add(+id);
    this.activeDiseases.clear();
    for (const id in st.diseases) if (st.diseases[id].active) this.activeDiseases.add(+id);
    // province lists from owners (keep the saved order when it is consistent, for determinism)
    const owned = new Map();
    for (const pr of st.provinces) if (pr.owner >= 0) { if (!owned.has(pr.owner)) owned.set(pr.owner, []); owned.get(pr.owner).push(pr.id); }
    for (const id in st.nations) {
      const n = st.nations[id];
      const want = owned.get(+id) || [];
      const ok = Array.isArray(n.provs) && n.provs.length === want.length && n.provs.every((p) => st.provinces[p] && st.provinces[p].owner === +id);
      if (!ok) n.provs = want;
    }
    for (const id in st.nations) {
      const n = st.nations[id];
      if (n.alive) recomputeMods(this, n);
    }
    // trade links
    this.tradeLinks = new Array(st.provinces.length);
    for (const r of st.routes) {
      (this.tradeLinks[r.a] = this.tradeLinks[r.a] || []).push(r.b);
      (this.tradeLinks[r.b] = this.tradeLinks[r.b] || []).push(r.a);
    }
    if (st.worldPop == null) {
      let pop = 0, urb = 0;
      for (const p of st.provinces) { pop += p.pop; urb += p.pop * p.urb; }
      st.worldPop = pop;
      st.worldUrban = pop ? urb / pop : 0.05;
    }
    this.ownerChanges = new Map(Object.entries(st.pendingOwnerChanges || {}).map(([k, v]) => [+k, v]));
    this.aliveDirty = true;
  }

  aliveNations() {
    if (this.aliveDirty) {
      this._alive = [];
      for (const id in this.state.nations) if (this.state.nations[id].alive) this._alive.push(+id);
      this.aliveDirty = false;
    }
    return this._alive;
  }

  /** living people affiliated with a nation (index rebuilt once per tick) */
  peopleOf(nid) {
    if (this._pIdxTick !== this.state.tick) {
      this._pIdx = new Map();
      for (const id of this.living) {
        const p = this.state.people[id];
        if (!p) continue;
        let arr = this._pIdx.get(p.nation);
        if (!arr) { arr = []; this._pIdx.set(p.nation, arr); }
        arr.push(p);
      }
      this._pIdxTick = this.state.tick;
    }
    return this._pIdx.get(nid) || [];
  }

  /** shrink long-finished records so saves stay small */
  compactHistory() {
    const st = this.state;
    const old = st.tick - 150 * TICKS_PER_YEAR;
    const ancient = st.tick - 300 * TICKS_PER_YEAR;
    for (const id in st.nations) {
      const n = st.nations[id];
      if (n.alive || n.fell == null || n.fell > old) continue;
      // tiny, short-lived realms are forgotten entirely after three centuries
      if (n.fell < ancient && n.peakProvs <= 3 && n.fell - n.founded < 80 * TICKS_PER_YEAR) { delete st.nations[id]; this.aliveDirty = true; continue; }
      if (n.compact) continue;
      n.compact = true;
      n.rel = {}; n.truce = {}; n.allies = []; n.vassals = []; n.wars = [];
      n.hist = n.hist.slice(-25);
      n.techs = []; // its era is kept
      n.regnalNames = {};
      n.nameHistory = n.nameHistory.slice(-4);
      delete n.mods;
      if (n.series && n.series.length > 60) { const k = Math.ceil(n.series.length / 60); n.series = n.series.filter((_, i) => i % k === 0 || i === n.series.length - 1); }
    }
    const oldWar = st.tick - 300 * TICKS_PER_YEAR;
    const ended = [];
    for (const id in st.wars) {
      const w = st.wars[id];
      if (w.active || w.end == null || w.end > oldWar) continue;
      const dead = w.attLoss + w.defLoss;
      if (!w.great && dead < this.bigBattle * 4 && w.att.length + w.def.length <= 3) { delete st.wars[id]; continue; }
      if (w.battles.length > 2) w.battles = w.battles.slice(0, 2);
      ended.push(w);
    }
    if (ended.length > 1200) {
      ended.sort((a, b) => (a.great ? 1e12 : 0) + a.attLoss + a.defLoss - ((b.great ? 1e12 : 0) + b.attLoss + b.defLoss));
      for (let i = 0; i < ended.length - 1200; i++) delete st.wars[ended[i].id];
    }
    for (const id in st.diseases) {
      const d = st.diseases[id];
      if (d.active || d.end == null || d.end > oldWar) continue;
      if (d.deaths < 50000 && !d.divine) { delete st.diseases[id]; continue; }
      // the great pandemics are remembered in full; lesser outbreaks only where they began
      if (d.footprint && d.footprint.length > 40 && d.deaths < 1e6 && !d.divine) {
        d.footprint = d.footprint.slice(0, 40);
        if (d.arrive) d.arrive = d.arrive.slice(0, 40);
        d.partial = 1;
      }
      if (d.nationsHit.length > 12) d.nationsHit = d.nationsHit.slice(0, 12);
    }
    // thin old yearly statistics to one row per 5 years
    const stats = st.history.stats;
    const cut = yearOf(st.tick) - 500;
    if (stats.length > 1200) st.history.stats = stats.filter((r) => r.y >= cut || r.y % 5 === 0);
  }

  hasTech(n, key) { return !!n.techs[TECH_INDEX[key]]; }
  hasUnlock(n, flag) { return !!(n.mods && n.mods.unlocks[flag]); }
  recordOwnerChange(p, o) {
    this.ownerChanges.set(p, o);
    (this.state.pendingOwnerChanges = this.state.pendingOwnerChanges || {})[p] = o;
  }

  volcanoName(provId) {
    const st = this.state;
    st.flags.volcanoNames = st.flags.volcanoNames || {};
    if (!st.flags.volcanoNames[provId]) {
      const cul = st.cultures[st.provinces[provId].culture];
      st.flags.volcanoNames[provId] = 'Mount ' + makeWord(cul.lang, this.rng, 2, 3);
    }
    return st.flags.volcanoNames[provId];
  }

  get year() { return yearOf(this.state.tick); }

  /** advance one month */
  step() {
    const st = this.state;
    st.tick++;
    const month = st.tick % TICKS_PER_YEAR;
    monthlyDemography(this);
    monthlyDisease(this);
    monthlyWars(this);
    monthlyDisasters(this);
    if (this.worldEra >= 8) monthlyNuclear(this);
    processPendingDeaths(this);
    const alive = this.aliveNations().slice();
    for (const id of alive) {
      if ((id + st.tick) % TICKS_PER_YEAR !== 0) continue;
      const n = st.nations[id];
      if (!n || !n.alive || !n.provs.length) continue;
      yearlyNation(this, n);
      yearlyPeople(this, n);
      if (!n.alive) continue;
      const partners = new Set([...neighborNations(this, n), ...tradePartners(this, n)]);
      yearlyResearch(this, n, [...partners].map((x) => st.nations[x]).filter((x) => x && x.alive));
      yearlyDiplomacy(this, n);
      expandNation(this, n);
      checkRebellions(this, n);
      yearlyGreatPeople(this, n);
      processPendingDeaths(this);
    }
    if (month === 0) {
      const y = yearOf(st.tick);
      yearlyDemography(this);
      yearlyOrphans(this);
      yearlyClimate(this);
      yearlyReligion(this);
      yearlyCulture(this);
      yearlyPlaceNames(this);
      yearlyHolyCities(this);
      yearlyPirates(this);
      yearlyGames(this);
      maybeFoundReligion(this);
      maybeSchism(this);
      formNewStates(this);
      yearlySteppe(this);
      yearlySpace(this);
      yearlyCrisis(this);
      yearlyFall(this);
      yearlyFirstContact(this);
      yearlyOmens(this);
      yearlyMigrations(this);
      if (y % 5 === 0) updateTrade(this);
      processPendingDeaths(this);
      yearlyHistory(this);
      if (y % 20 === 0) { pruneEvents(st); prunePeople(this); this.compactHistory(); }
    }
    if (this.recentBattles.length > 40) this.recentBattles.splice(0, this.recentBattles.length - 40);
  }
}

// ---------------------------------------------------------------------------------------
export function createInitialState(world, opts = {}) {
  const state = {
    version: SAVE_VERSION,
    tick: 0,
    rng: new RNG('sim:' + world.seed + ':' + (opts.simSeed || '')).s,
    nextId: {},
    provinces: [],
    nations: {}, people: {}, dynasties: {}, cultures: {}, religions: {}, wars: {}, diseases: {}, armies: {}, wonders: {},
    routes: [],
    events: [],
    climate: { natural: 0, volcanic: 0, warming: 0, anomaly: 0, spell: null },
    worldEra: 0,
    eraHistory: [{ era: 0, tick: 0 }],
    firstTech: {},
    warCounts: {},
    flags: {},
    interventions: [],
    worldName: '',
  };
  initHistory(state);
  const sim = new Simulation(world, state);
  seedWorld(sim, opts);
  sim.rebuildCaches();
  updateTrade(sim);
  takeKeyframe(sim);
  yearlyHistory(sim);
  return sim;
}

function seedWorld(sim, opts) {
  const st = sim.state;
  const rng = sim.rng;
  const W = sim.world.provinces;
  const P = W.length;
  for (const wp of W) {
    st.provinces.push({
      id: wp.id, name: '', owner: -1, pop: 0, K: 0, culture: -1, religion: -1, dev: 1, urb: 0.03,
      unrest: 0, devast: 0, fort: 0, occ: -1, siege: 0, sieger: -1, famine: 0, drought: 0, blight: 0, plagueHit: 0,
      trade: 0, prevOwner: -1, ownerSince: 0, convP: 0, convTo: -1, assimP: 0, assimTo: -1, holy: -1, wonders: [],
    });
  }
  const habitable = W.filter((p) => !p.wasteland).length;

  // ---- cultures ---------------------------------------------------------------------
  const nC = clamp(Math.round(habitable / 20), 6, 18);
  const seeds = [];
  const order = W.filter((p) => !p.wasteland).sort(() => 0);
  const scored = order.map((p) => [p.id, (p.capacity + 1) * rng.range(0.3, 1.7)]).sort((a, b) => b[1] - a[1]);
  const tooClose = (a, b) => Math.hypot(W[a].cx - W[b].cx, W[a].cy - W[b].cy) < 170;
  for (const [id] of scored) {
    if (seeds.length >= nC) break;
    if (seeds.every((s) => !tooClose(s, id))) seeds.push(id);
  }
  const cul = new Int32Array(P).fill(-1);
  const cost = new Float32Array(P).fill(Infinity);
  const heap = new MinHeap();
  const cultures = [];
  const usedHues = [];
  seeds.forEach((s, i) => {
    const lang = makeLanguage(rng);
    const nm = cultureNames(rng, lang);
    let hue = rng.range(0, 360);
    for (let k = 0; k < 10 && usedHues.some((h) => Math.abs(((h - hue + 540) % 360) - 180) < 25); k++) hue = rng.range(0, 360);
    usedHues.push(hue);
    const c = {
      id: newId(st, 'culture'),
      name: nm.name, adj: nm.adj, root: nm.root,
      lang,
      color: hsl2rgb(hue, rng.range(0.32, 0.52), rng.range(0.5, 0.64)),
      parent: null,
      born: 0,
      martial: rng.chance(0.3),
      seafaring: false,
      succLaw: rng.weighted(['cognatic', 'agnatic', 'absolute'], [0.5, 0.35, 0.15]),
      alive: true,
      seed: s,
    };
    st.cultures[c.id] = c;
    cultures.push(c);
    cul[s] = c.id;
    cost[s] = 0;
    heap.push(s, 0);
  });
  while (heap.size) {
    const c = heap.pop();
    const cc = cost[c];
    const step = (nb, extra) => {
      const nc = cc + 1 + W[nb].mountainFrac * 4 + (W[nb].wasteland ? 1.5 : 0) + extra + rng.next() * 0.8;
      if (nc < cost[nb]) { cost[nb] = nc; cul[nb] = cul[c]; heap.push(nb, nc); }
    };
    for (const nb of W[c].nbrs) step(nb, 0);
    for (const sl of W[c].seaLinks) { if (sl.d > 10) break; step(sl.to, 2 + sl.d / 3); }
  }
  for (let p = 0; p < P; p++) {
    if (cul[p] < 0) cul[p] = cultures[0].id; // isolated islands fall back to the first culture
    st.provinces[p].culture = cul[p];
  }
  for (const c of cultures) {
    const provs = st.provinces.filter((p) => p.culture === c.id);
    const coastal = provs.filter((p) => W[p.id].coastal).length;
    c.seafaring = provs.length && coastal / provs.length > 0.5 && rng.chance(0.6);
    const steppe = provs.filter((p) => (W[p.id].biomeCounts[BIOME.steppe] || 0) / W[p.id].area > 0.3).length;
    if (steppe / Math.max(1, provs.length) > 0.3) c.martial = true;
  }

  // ---- province names -------------------------------------------------------------------
  const used = new Set();
  for (const pr of st.provinces) {
    const c = st.cultures[pr.culture];
    let name = '';
    for (let k = 0; k < 12; k++) { name = placeName(c.lang, rng); if (!used.has(name) && name.length >= 3) break; }
    used.add(name);
    pr.name = name;
  }

  // ---- folk religions ----------------------------------------------------------------------
  for (const c of cultures) {
    const nm = folkReligionName(rng, c.lang, c.adj);
    const rel = {
      id: newId(st, 'religion'),
      name: nm.name, deity: nm.deity, type: rng.chance(0.4) ? 'polytheist' : 'folk',
      tenets: [rng.pick(['tolerant', 'militant', 'ascetic', 'mercantile', 'scholarly', 'monastic'])],
      color: hsl2rgb(rng.range(0, 360), rng.range(0.35, 0.6), rng.range(0.46, 0.62)),
      parent: null, founder: null, founded: 0, holy: c.seed, alive: true, extinct: null, culture: c.id,
    };
    st.religions[rel.id] = rel;
    c.religion = rel.id;
    st.provinces[c.seed].holy = rel.id;
  }
  for (const pr of st.provinces) pr.religion = st.cultures[pr.culture].religion;

  // ---- population ----------------------------------------------------------------------------
  for (const pr of st.provinces) {
    pr.K = carryingCapacity(sim, pr.id);
    pr.pop = pr.K * rng.range(0.3, 0.55);
  }

  // ---- first states -----------------------------------------------------------------------------
  const nN = clamp(Math.round(habitable / 15), 8, opts.maxStartNations || 26);
  const civ = W.filter((p) => !p.wasteland).map((p) => [p.id, (p.capacity + 0.5) * (p.river ? 1.6 + p.river * 0.15 : 1) * (p.coastal ? 1.15 : 1) * rng.range(0.55, 1.45)]).sort((a, b) => b[1] - a[1]);
  const capitals = [];
  for (const [id] of civ) {
    if (capitals.length >= nN) break;
    if (capitals.some((c) => Math.hypot(W[c].cx - W[id].cx, W[c].cy - W[id].cy) < 120)) continue;
    capitals.push(id);
  }
  const ironIdx = TECH_INDEX.iron, writingIdx = TECH_INDEX.writing, sailIdx = TECH_INDEX.sailing, horseIdx = TECH_INDEX.horseback;
  for (const cap of capitals) {
    if (st.provinces[cap].owner !== -1) continue;
    const provs = [cap];
    const want = rng.int(0, 3);
    for (const nb of W[cap].nbrs) {
      if (provs.length > want) break;
      const q = st.provinces[nb];
      if (q.owner === -1 && !W[nb].wasteland && q.culture === st.provinces[cap].culture && !capitals.includes(nb)) provs.push(nb);
    }
    const techs = new Array(TECHS.length).fill(0);
    for (let i = 0; i < TECHS.length; i++) if (TECHS[i].era === 0 && ![ironIdx, writingIdx, sailIdx, horseIdx].includes(i)) techs[i] = 1;
    if (rng.chance(0.85)) techs[ironIdx] = 1;
    if (rng.chance(0.45)) techs[writingIdx] = 1;
    if (W[cap].coastal || provs.some((p) => W[p].coastal)) techs[sailIdx] = 1;
    if (provs.some((p) => W[p].resources.includes('horses')) || rng.chance(0.3)) techs[horseIdx] = 1;
    const gov = provs.length === 1 && W[cap].coastal && rng.chance(0.3) ? 'citystate' : provs.length >= 3 && rng.chance(0.5) ? 'kingdom' : 'chiefdom';
    const nat = createNation(sim, { capital: cap, provs, culture: st.provinces[cap].culture, religion: st.provinces[cap].religion, gov, techs });
    for (const p of provs) {
      const pr = st.provinces[p];
      pr.K = carryingCapacity(sim, p);
      pr.pop = pr.K * rng.range(0.5, 0.75);
      pr.dev = p === cap ? 3 : 1.5;
    }
    nat.army = Math.round(provs.reduce((s, p) => s + st.provinces[p].pop, 0) * 0.015);
    // royal family
    const ruler = st.people[nat.ruler];
    const age = ageOf(sim, ruler);
    if (age >= 24) {
      const sp = createPerson(sim, { nation: nat.id, culture: nat.culture, religion: nat.religion, gender: ruler.gender === 'm' ? 'f' : 'm', born: ruler.born + rng.int(-6, 6) * 12, role: 'consort', birthplace: cap });
      sp.spouse = ruler.id; ruler.spouse = sp.id;
      const kids = rng.int(0, 3);
      for (let k = 0; k < kids; k++) {
        const kidAge = rng.int(0, Math.max(0, age - 19));
        const father = ruler.gender === 'm' ? ruler : sp, mother = ruler.gender === 'm' ? sp : ruler;
        const ch = createPerson(sim, { nation: nat.id, culture: nat.culture, religion: nat.religion, dynasty: ruler.dynasty, father: father.id, mother: mother.id, born: -kidAge * 12 - rng.int(0, 11), role: 'child', birthplace: cap });
        father.children.push(ch.id); mother.children.push(ch.id);
      }
    }
  }
  for (const pr of st.provinces) pr.urb = pr.owner >= 0 ? 0.06 : 0.02;

  // world name and opening chronicle entry
  const lang0 = cultures[0].lang;
  st.worldName = opts.worldName || makeWord(lang0, rng, 2, 3);
  const nations = sim.aliveNations().map((id) => st.nations[id]).sort((a, b) => b.provs.length - a.provs.length);
  const first = nations.slice(0, 3).map((n) => L.nt(n));
  logEvent(sim, 'world', 5, `The chronicle of ${st.worldName} begins. The age of iron has dawned: ${cultures.length} peoples dwell across the land, and the first states — ${first.join(', ')} and ${nations.length - 3} others — have risen in the fertile river valleys.`, { nations: nations.slice(0, 3).map((n) => n.id) });
}
