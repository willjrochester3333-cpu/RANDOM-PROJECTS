// Nations: creation, territory changes, stability, unrest, government change,
// expansion into empty land, rebellion, collapse.
import { newId, L, logEvent, TICKS_PER_YEAR, yearOf, rulerTitle, vary, needsArticle } from './core.js';
import { GOVS, TECHS, ERAS } from './data.js';
import { nationName, adjective, landName, placeName } from './naming.js';
import { createPerson, createDynasty, crown, killPerson, traitSum, traitMult, hasTrait, addDeed, newRulerFromNobility } from './people.js';
import { clamp, hsl2rgb, listJoin } from '../core/util.js';
import { recomputeMods, inheritTechs } from './tech.js';
import { updateResources } from './resources.js';

// ---------------------------------------------------------------------------------------
// muted, atlas-like colours that sit well on top of the terrain
const NATION_PALETTE = [
  [214, 160, 126], [196, 146, 92], [226, 196, 112], [170, 196, 120], [128, 176, 126], [108, 168, 162],
  [118, 152, 198], [156, 140, 204], [200, 134, 176], [226, 140, 140], [190, 112, 100], [150, 112, 160],
  [206, 182, 140], [158, 190, 218], [236, 176, 150], [150, 172, 96], [100, 132, 172], [206, 112, 136],
  [182, 148, 104], [130, 204, 178], [240, 206, 136], [172, 104, 136], [96, 160, 136], [204, 168, 212],
  [232, 150, 96], [120, 190, 214], [186, 186, 110], [214, 130, 196],
];
export function pickNationColor(sim, capitalProv) {
  const st = sim.state;
  const rng = sim.rng;
  const near = [];
  const wp = sim.world.provinces[capitalProv];
  for (const id of sim.aliveNations()) {
    const n = st.nations[id];
    const cp = sim.world.provinces[n.capital];
    if (cp && Math.hypot(cp.cx - wp.cx, cp.cy - wp.cy) < 460) near.push(n.color);
  }
  let best = null, bestScore = -1;
  for (const base of NATION_PALETTE) {
    let d = 1e9;
    for (const c of near) {
      const dd = (c[0] - base[0]) ** 2 + (c[1] - base[1]) ** 2 * 1.3 + (c[2] - base[2]) ** 2;
      if (dd < d) d = dd;
    }
    const score = d + rng.next() * 900;
    if (score > bestScore) { bestScore = score; best = base; }
  }
  const color = best.map((v) => clamp(Math.round(v + rng.range(-14, 14)), 30, 245));
  const [r, g, b] = color.map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let hue = 0;
  if (mx !== mn) hue = mx === r ? 60 * (((g - b) / (mx - mn)) % 6) : mx === g ? 60 * ((b - r) / (mx - mn) + 2) : 60 * ((r - g) / (mx - mn) + 4);
  return { hue: (hue + 360) % 360, color };
}

const FLAG_LAYOUTS = ['tricolorV', 'tricolorH', 'bicolorH', 'bicolorV', 'cross', 'saltire', 'canton', 'border', 'diagonal', 'disc', 'chevron', 'stripes', 'quartered', 'plain'];
const FLAG_EMBLEMS = ['none', 'none', 'star', 'disc', 'crescent', 'sun', 'cross', 'diamond', 'tree', 'crown', 'stars3', 'eye'];
const FLAG_PALETTE = [[200, 30, 40], [240, 240, 235], [20, 40, 120], [250, 200, 30], [20, 110, 60], [20, 20, 25], [110, 30, 120], [230, 110, 20], [80, 160, 210], [140, 20, 30]];
export function makeFlag(rng, color) {
  const cols = [color];
  while (cols.length < 3) {
    const c = rng.pick(FLAG_PALETTE);
    if (!cols.some((x) => Math.abs(x[0] - c[0]) + Math.abs(x[1] - c[1]) + Math.abs(x[2] - c[2]) < 120)) cols.push(c);
  }
  rng.shuffle(cols);
  return { layout: rng.pick(FLAG_LAYOUTS), emblem: rng.pick(FLAG_EMBLEMS), colors: cols, ec: rng.pick([[250, 250, 245], [250, 200, 30], [20, 20, 25]]) };
}

/**
 * Create a nation.
 * o: { capital, provs, culture, religion, gov, root?, name?, parent?, techs?, ruler? }
 */
export function createNation(sim, o) {
  const st = sim.state;
  const rng = sim.rng;
  const cul = st.cultures[o.culture];
  const capProv = st.provinces[o.capital];
  const useCity = o.root ? false : rng.chance(0.55);
  const root = o.root || (useCity ? capProv.name : cul.root);
  const adj = o.adj || (useCity ? adjective(root, cul.lang) : cul.adj);
  const { hue, color } = o.color ? { hue: o.hue ?? 0, color: o.color } : pickNationColor(sim, o.capital);
  const nation = {
    id: newId(st, 'nation'),
    root,
    adj,
    name: '',
    gov: o.gov || 'chiefdom',
    hue, color,
    flag: makeFlag(rng, color),
    culture: o.culture,
    religion: o.religion,
    capital: o.capital,
    provs: [],
    founded: st.tick,
    fell: null,
    fellReason: null,
    alive: true,
    parent: o.parent ?? null,
    ruler: null, heir: null, dynasty: null, rulerSince: st.tick,
    techs: o.techs ? o.techs.slice() : new Array(TECHS.length).fill(0),
    research: 0,
    era: 0,
    treasury: 50,
    army: 0,
    stability: 55,
    legitimacy: 60,
    prestige: 0,
    warExh: 0,
    rel: {},
    allies: [],
    overlord: -1,
    vassals: [],
    truce: {},
    wars: [],
    golden: 0,
    hist: [],
    pop: 0,
    peakProvs: 0, peakPop: 0, peakTick: st.tick,
    regnalNames: {},
    lastWar: -9999,
    nameHistory: [],
    mods: null,
    colonies: 0,
    govSince: st.tick,
  };
  nation.name = o.name || nationName(sim, nation.gov, root, cul.lang, adj);
  st.nations[nation.id] = nation;
  ensureUniqueName(sim, nation);
  sim.aliveDirty = true;
  for (const p of o.provs || [o.capital]) setOwner(sim, p, nation.id, { silent: true });
  recomputeMods(sim, nation);
  // ruler
  if (o.ruler) crown(sim, nation, o.ruler, 'found');
  else {
    const dyn = GOVS[nation.gov].succ === 'hereditary' ? createDynasty(sim, nation.culture, nation.id) : null;
    const age = rng.int(22, 50);
    const r = createPerson(sim, {
      nation: nation.id, culture: nation.culture, religion: nation.religion, dynasty: dyn ? dyn.id : null,
      born: st.tick - age * TICKS_PER_YEAR - rng.int(0, 11), role: 'ruler', gender: rng.chance(0.75) ? 'm' : 'f', birthplace: o.capital,
    });
    if (dyn) dyn.founder = r.id;
    crown(sim, nation, r, 'found');
  }
  nation.pop = nationPop(sim, nation);
  nation.army = Math.round(nation.pop * 0.015);
  return nation;
}

export function nationPop(sim, nation) {
  let p = 0;
  for (const id of nation.provs) p += sim.state.provinces[id].pop;
  return p;
}

/** Change a province's owner, keeping nation province lists consistent. */
export function setOwner(sim, provId, nationId, opts = {}) {
  const st = sim.state;
  const pr = st.provinces[provId];
  const old = pr.owner;
  if (old === nationId) return;
  if (old >= 0) {
    const on = st.nations[old];
    if (on) {
      const i = on.provs.indexOf(provId);
      if (i >= 0) on.provs.splice(i, 1);
      if (on.capital === provId && on.provs.length) moveCapital(sim, on);
      if (!on.provs.length && on.alive) sim.pendingDeaths.add(on.id);
    }
  }
  pr.owner = nationId;
  pr.ownerSince = st.tick;
  pr.occ = -1;
  pr.siege = 0;
  pr.sieger = -1;
  if (nationId >= 0) {
    const nn = st.nations[nationId];
    nn.provs.push(provId);
    if (nn.provs.length > nn.peakProvs) { nn.peakProvs = nn.provs.length; nn.peakTick = st.tick; }
    sim.pendingDeaths.delete(nationId);
  }
  sim.ownerVersion++;
  sim.recordOwnerChange(provId, nationId);
}

export function moveCapital(sim, nation) {
  const st = sim.state;
  let best = -1, bp = -1;
  for (const id of nation.provs) {
    const pr = st.provinces[id];
    const score = pr.pop * (pr.culture === nation.culture ? 1.5 : 1) * (pr.occ >= 0 ? 0.2 : 1);
    if (score > bp) { bp = score; best = id; }
  }
  if (best >= 0 && best !== nation.capital) {
    nation.capital = best;
  }
}

export function killNation(sim, nation, reason, killer) {
  const st = sim.state;
  if (!nation.alive) return;
  nation.alive = false;
  nation.fell = st.tick;
  nation.fellReason = reason;
  sim.aliveDirty = true;
  // end ruler's reign
  const r = st.people[nation.ruler];
  if (r && r.died == null) {
    for (const t of r.titles) if (t.to == null) t.to = st.tick;
    r.role = 'deposed';
    r.title = 'Former ' + r.title;
  }
  // release vassals, break alliances
  for (const v of nation.vassals) { const vn = st.nations[v]; if (vn) vn.overlord = -1; }
  nation.vassals = [];
  if (nation.overlord >= 0) { const o = st.nations[nation.overlord]; if (o) o.vassals = o.vassals.filter((x) => x !== nation.id); }
  for (const a of nation.allies) { const an = st.nations[a]; if (an) an.allies = an.allies.filter((x) => x !== nation.id); }
  nation.allies = [];
  // armies disband
  for (const aid in st.armies) if (st.armies[aid].nation === nation.id) sim.removeArmy(+aid);
  const age = Math.round((st.tick - nation.founded) / TICKS_PER_YEAR);
  const big = nation.peakProvs >= 15;
  const imp = big ? 4 : nation.peakProvs >= 6 ? 3 : 2;
  const how = {
    conquest: killer ? `was conquered by ${L.nt(killer)}` : 'was conquered',
    collapse: 'collapsed into warring successor states',
    union: killer ? `was united with ${L.nt(killer)}` : 'was absorbed',
    rebellion: 'was overthrown',
    extinct: 'faded away',
  }[reason] || 'fell';
  const N = L.nt(nation);
  const text = vary(sim, [
    `${N} ${how}, ${age} years after its founding.`,
    `After ${age} years, ${N} was no more: it ${how}.`,
    reason === 'conquest' && killer && `${L.nt(killer)} swallowed ${N}, which had stood for ${age} years.`,
  ]);
  logEvent(sim, 'politics', imp, text + (big ? ` At its height it had held ${nation.peakProvs} provinces.` : ''), { nations: [nation.id].concat(killer ? [killer.id] : []), loc: nation.capital, k: 'nation_fall' });
}

export function processPendingDeaths(sim) {
  for (const id of sim.pendingDeaths) {
    const n = sim.state.nations[id];
    if (n && n.alive && n.provs.length === 0) killNation(sim, n, n._deathReason || 'conquest', n._killer != null ? sim.state.nations[n._killer] : null);
  }
  sim.pendingDeaths.clear();
}

// ---------------------------------------------------------------------------------------
export function adminCapacity(sim, nation) {
  const g = GOVS[nation.gov] || GOVS.kingdom;
  const ruler = sim.state.people[nation.ruler];
  return g.admin + (nation.mods ? nation.mods.admin : 0) + (ruler ? ruler.adm * 0.4 : 0) + nation.era * 0.8;
}

export function neighborNations(sim, nation) {
  const st = sim.state;
  const set = new Set();
  for (const id of nation.provs) {
    for (const nb of sim.world.provinces[id].nbrs) {
      const o = st.provinces[nb].owner;
      if (o >= 0 && o !== nation.id) set.add(o);
    }
  }
  return set;
}

/** BFS distance (in provinces) from the capital through own territory (sea hops allowed). */
export function distancesFromCapital(sim, nation) {
  const st = sim.state;
  const dist = new Map();
  const overseas = new Set();
  dist.set(nation.capital, 0);
  dist.overseas = overseas;
  const q = [nation.capital];
  const naval = nation.mods ? nation.mods.naval : 10;
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    const d = dist.get(c);
    const wp = sim.world.provinces[c];
    for (const nb of wp.nbrs) {
      if (st.provinces[nb].owner === nation.id && !dist.has(nb)) { dist.set(nb, d + 1); if (overseas.has(c)) overseas.add(nb); q.push(nb); }
    }
    for (const sl of wp.seaLinks) {
      if (sl.d > naval * 1.5) break;
      if (st.provinces[sl.to].owner === nation.id && !dist.has(sl.to)) { dist.set(sl.to, d + 2 + sl.d / 15); overseas.add(sl.to); q.push(sl.to); }
    }
  }
  // unreachable provinces get a large distance
  for (const id of nation.provs) if (!dist.has(id)) { dist.set(id, 15); overseas.add(id); }
  return dist;
}

// ---------------------------------------------------------------------------------------
/** Yearly nation upkeep: stats, stability, unrest, government evolution. */
export function yearlyNation(sim, nation) {
  const st = sim.state;
  const rng = sim.rng;
  if (!nation.alive) return;
  const ruler = st.people[nation.ruler];
  nation.pop = nationPop(sim, nation);
  updateResources(sim, nation);
  if (nation.pop > nation.peakPop) nation.peakPop = nation.pop;
  const yNow = yearOf(st.tick);
  if (!nation.series) nation.series = [];
  const lastS = nation.series[nation.series.length - 1];
  if (!lastS || yNow - lastS[0] >= 5) {
    nation.series.push([yNow, Math.round(nation.pop), nation.provs.length]);
    if (nation.series.length > 360) nation.series = nation.series.filter((_, i) => i % 2 === 0 || i === nation.series.length - 1);
  }
  const cap = adminCapacity(sim, nation);
  const n = nation.provs.length;
  const over = Math.max(0, (n - cap) / cap);
  nation.overext = over;
  const g = GOVS[nation.gov] || GOVS.kingdom;
  const dist = distancesFromCapital(sim, nation);
  const reach = 3 + (nation.mods ? nation.mods.admin * 0.35 : 0) + nation.era * 0.6;

  // ---- unrest per province ----
  let unrestSum = 0;
  const zeal = ruler ? traitMult(ruler, 'zeal') : 1;
  const nationalism = sim.worldEra >= 6 ? 1 + (sim.worldEra - 5) * 0.22 : 1;
  const secular = clamp((sim.worldEra - 4) * 0.15, 0, 0.8);
  for (const id of nation.provs) {
    const pr = st.provinces[id];
    let u = 4;
    if (pr.culture !== nation.culture) {
      const cul = st.cultures[pr.culture], nc = st.cultures[nation.culture];
      const related = cul && nc && (cul.parent === nc.id || nc.parent === cul.id || (cul.parent != null && cul.parent === nc.parent));
      u += (related ? 10 : 22) * nationalism;
      if (dist.overseas.has(id) && nation.era >= 5) u += 10 * nationalism; // colonial grievances
    }
    if (pr.religion !== nation.religion) u += 14 * zeal * (1 - secular);
    u += 32 * over;
    const d = dist.get(id) || 0;
    u += Math.max(0, d - reach) * 3.5;
    u += (50 - nation.stability) * 0.3;
    const sinceConq = (st.tick - pr.ownerSince) / TICKS_PER_YEAR;
    if (sinceConq < 30 && pr.prevOwner >= 0) u += 18 * (1 - sinceConq / 30);
    if (pr.famine > 0) u += 14;
    if (pr.plagueHit > 0) u += 8 * pr.plagueHit;
    u += nation.warExh * 0.18;
    if (ruler) u += traitSum(ruler, 'unrest');
    if (pr.occ >= 0) u += 10;
    if (id === nation.capital) u *= 0.4;
    u = clamp(u, 0, 100);
    pr.unrest += (u - pr.unrest) * 0.25;
    unrestSum += pr.unrest;
  }
  const avgUnrest = n ? unrestSum / n : 0;

  // ---- stability ----
  let target = 50 + (g.stab || 0) + (ruler ? (traitSum(ruler, 'stab') + (ruler.adm - 5) * 1.5) : -10);
  target -= over * 25;
  target -= nation.warExh * 0.25;
  target -= Math.max(0, avgUnrest - 25) * 0.5;
  target += nation.legitimacy * 0.1 - 6;
  if (nation.golden > st.tick) target += 15;
  if (nation.mods && nation.mods.stab) target += nation.mods.stab;
  // regime fatigue: old regimes slowly lose their mandate (reset by revolutions and reforms)
  const regimeYears = (st.tick - (nation.govSince ?? nation.founded)) / TICKS_PER_YEAR;
  target -= Math.min(22, Math.max(0, regimeYears - 150) / 40);
  nation.stability = clamp(nation.stability + (target - nation.stability) * 0.2 + rng.gauss(0, 2), 0, 100);
  nation.legitimacy = clamp(nation.legitimacy + 1.5, 0, 100);
  nation.warExh = Math.max(0, nation.warExh * (nation.wars.length ? 0.97 : 0.8) - (nation.wars.length ? 0 : 2));
  nation.prestige *= 0.98;

  // ---- army size ----
  const mobil = (nation.gov === 'horde' ? 0.05 : nation.gov === 'tribe' ? 0.035 : 0.013) * (nation.era >= 6 ? 1.6 : 1) * (nation.era >= 8 ? 0.7 : 1);
  const targetArmy = nation.pop * mobil * (0.6 + nation.stability / 125);
  if (!nation.wars.length) nation.army += (targetArmy - nation.army) * 0.3;
  else nation.army += Math.max(0, targetArmy * 1.3 - nation.army) * 0.12;
  nation.army = Math.max(0, nation.army);

  // ---- treasury (very abstract) ----
  let income = 0;
  for (const id of nation.provs) {
    const pr = st.provinces[id];
    income += (pr.pop / 1e5) * (0.6 + pr.dev * 0.15) * (pr.occ >= 0 ? 0.2 : 1) + pr.trade * 0.5;
  }
  income *= (nation.mods ? nation.mods.trade : 1) * (g.trade || 1) * (ruler ? traitMult(ruler, 'gold') : 1);
  const upkeep = nation.army / 1e4 * (nation.wars.length ? 1.6 : 1);
  nation.income = income;
  nation.treasury = clamp(nation.treasury + income - upkeep, -500, 1e7);
  if (nation.treasury < 0) nation.stability = clamp(nation.stability - 3, 0, 100);

  // ---- golden age ----
  if (nation.golden < st.tick && nation.stability > 78 && n >= 3 && rng.chance(0.012)) {
    const dur = rng.int(20, 45);
    nation.golden = st.tick + dur * TICKS_PER_YEAR;
    logEvent(sim, 'culture', n >= 10 ? 4 : 3, `A golden age dawned in ${L.nt(nation)} under ${L.p(ruler)}: arts, learning and trade flourished.`, { nations: [nation.id], loc: nation.capital });
    if (ruler) { addDeed(sim, ruler, `Presided over the start of a golden age.`); ruler.fame += 6; }
  }

  evolveGovernment(sim, nation);
}

/** Make sure no two living nations share a name: fall back to the capital's name, then a compass prefix. */
export function ensureUniqueName(sim, nation) {
  const st = sim.state;
  const taken = (nm) => sim.aliveNations().some((id) => id !== nation.id && st.nations[id].name === nm);
  const rootTaken = (r) => sim.aliveNations().some((id) => id !== nation.id && st.nations[id].root === r);
  if (!taken(nation.name) && !rootTaken(nation.root)) return;
  const cul = st.cultures[nation.culture];
  const cap = st.provinces[nation.capital];
  if (cap && cap.name !== nation.root && !rootTaken(cap.name)) {
    const alt = nationName(sim, nation.gov, cap.name, cul.lang, adjective(cap.name, cul.lang));
    if (!taken(alt)) { nation.root = cap.name; nation.adj = adjective(cap.name, cul.lang); nation.name = alt; return; }
  }
  if (!taken(nation.name)) return;
  const W = sim.world;
  const wp = W.provinces[nation.capital];
  const dir = wp.cy < W.H * 0.4 ? 'Northern' : wp.cy > W.H * 0.6 ? 'Southern' : wp.cx < W.W * 0.5 ? 'Western' : 'Eastern';
  for (const pre of [dir, 'Upper', 'Lower', 'New', 'Greater', 'Free']) {
    const alt = `${pre} ${nation.name}`;
    if (!taken(alt)) { nation.name = alt; return; }
  }
}

function rename(sim, nation, newGov, reasonText, imp = 3) {
  const st = sim.state;
  const old = nation.name;
  nation.gov = newGov;
  nation.govSince = st.tick;
  const cul = st.cultures[nation.culture];
  nation.name = nationName(sim, newGov, nation.root, cul.lang, nation.adj);
  ensureUniqueName(sim, nation);
  nation.nameHistory.push({ name: old, until: st.tick });
  const ruler = st.people[nation.ruler];
  if (ruler) {
    ruler.title = rulerTitle(nation, ruler);
    ruler.titles.push({ t: `${ruler.title} of ${nation.name}`, nation: nation.id, from: st.tick, to: null });
  }
  sim.nameVersion++;
  const oldRef = (needsArticle(old) ? 'the ' : '') + old;
  // a bare name ("Graegau") reads better as "the kingdom of Graegau" when it is first proclaimed
  const bare = !needsArticle(nation.name);
  const noun = newGov === 'kingdom' || newGov === 'constitutional' ? 'kingdom' : (GOVS[newGov] ? GOVS[newGov].name.toLowerCase() : 'realm');
  const newRef = bare ? `the ${noun} of ${L.n(nation)}` : L.nt(nation);
  if (reasonText) logEvent(sim, 'politics', imp, reasonText.replace('{OLD}', oldRef).replace('the {NEW}', newRef).replace('{NEW}', L.nt(nation)), { nations: [nation.id], loc: nation.capital });
}

function evolveGovernment(sim, nation) {
  const st = sim.state;
  const rng = sim.rng;
  const n = nation.provs.length;
  const ruler = st.people[nation.ruler];
  const gov = nation.gov;
  const has = (k) => sim.hasTech(nation, k);
  const cultures = new Set(nation.provs.map((id) => st.provinces[id].culture));
  if (gov === 'tribe' && (n >= 2 || nation.pop > 150000) && rng.chance(0.2)) {
    rename(sim, nation, 'chiefdom', `{OLD} united into the {NEW}.`, 2);
  } else if (gov === 'chiefdom' && n >= 4 && (has('writing') || nation.era >= 1) && rng.chance(0.15)) {
    rename(sim, nation, 'kingdom', `${L.p(ruler)} proclaimed the {NEW}, replacing {OLD}.`, 3);
  } else if ((gov === 'kingdom' || gov === 'theocracy') && n >= 16 && cultures.size >= 2 && nation.stability > 40 && rng.chance(0.12)) {
    rename(sim, nation, 'empire', `${L.p(ruler)} was crowned ${ruler && ruler.gender === 'f' ? 'Empress' : 'Emperor'}: {OLD} became the {NEW}.`, 4);
    if (ruler) { addDeed(sim, ruler, `Crowned first ${ruler.gender === 'f' ? 'Empress' : 'Emperor'} of ${L.nt(nation)}.`); ruler.fame += 10; }
  } else if (gov === 'empire' && n < 6 && rng.chance(0.2)) {
    rename(sim, nation, 'kingdom', `Shrunken and humbled, {OLD} was reduced to the {NEW}.`, 3);
  } else if (gov === 'citystate' && n >= 4 && rng.chance(0.2)) {
    rename(sim, nation, nation.era >= 1 ? 'republic' : 'kingdom', `{OLD} grew into the {NEW}.`, 3);
  } else if (gov === 'horde' && ((n >= 3 && nation.era >= 1 && rng.chance(0.03)) || ((st.tick - (nation.govSince ?? nation.founded)) / TICKS_PER_YEAR > 150 && rng.chance(0.08)))) {
    rename(sim, nation, n >= 14 ? 'empire' : 'kingdom', `The khans of {OLD} settled down to rule as the {NEW}.`, 3);
  } else if ((gov === 'kingdom' || gov === 'chiefdom') && nation.era >= 1 && n <= 6 && nation.legitimacy < 45 && sim.worldEra >= 1 && rng.chance(0.012)) {
    rename(sim, nation, 'republic', `The nobles of {OLD} abolished the monarchy and founded the {NEW}.`, 3);
    swapLeader(sim, nation, 'deposed');
  } else if ((gov === 'republic' || gov === 'citystate') && nation.era >= 3 && n <= 8 && nation.provs.some((id) => sim.world.provinces[id].coastal) && sumTrade(sim, nation) > 2 && rng.chance(0.02)) {
    rename(sim, nation, 'merchant', `The great trading houses took control, and {OLD} became the {NEW}.`, 3);
  } else if (gov === 'republic' && nation.stability < 25 && rng.chance(0.05)) {
    rename(sim, nation, nation.era >= 5 ? 'junta' : 'kingdom', `A strongman ended the republic: {OLD} became the {NEW}.`, 3);
    swapLeader(sim, nation, 'coup');
  }
  // age of revolutions
  if (sim.hasUnlock(nation, 'revolution') && ['kingdom', 'empire', 'theocracy', 'chiefdom'].includes(nation.gov) && nation.stability < 38 && rng.chance(0.05)) {
    const toConst = nation.legitimacy > 55 && rng.chance(0.5);
    const newGov = toConst ? 'constitutional' : nation.era >= 6 ? 'democracy' : 'republic';
    const fate = toConst ? 'accepted a constitution' : rng.chance(0.4) ? 'was executed' : 'fled into exile';
    const oldRuler = st.people[nation.ruler];
    rename(sim, nation, newGov, `Revolution! ${L.p(oldRuler)} ${fate}, and {OLD} became the {NEW}.`, 4);
    if (!toConst) {
      if (fate === 'was executed' && oldRuler) killPerson(sim, oldRuler, 'executed', { silent: true, noSuccession: true });
      swapLeader(sim, nation, 'revolution');
    }
    nation.stability = 45;
  }
  // ideologies of the industrial age
  if (sim.hasUnlock(nation, 'ideology')) {
    if ((nation.gov === 'democracy' || nation.gov === 'republic') && nation.stability < 22 && rng.chance(0.04)) {
      const socialist = rng.chance(0.45);
      rename(sim, nation, socialist ? 'socialist' : 'dictatorship', socialist ? `Workers' councils seized power: {OLD} became the {NEW}.` : `A nationalist strongman seized power: {OLD} became the {NEW}.`, 4);
      swapLeader(sim, nation, 'coup');
    } else if ((nation.gov === 'dictatorship' || nation.gov === 'junta' || nation.gov === 'socialist') && nation.stability < 25 && rng.chance(0.06)) {
      rename(sim, nation, 'democracy', `The regime collapsed amid mass protests; {OLD} became the {NEW}.`, 4);
      swapLeader(sim, nation, 'revolution');
    } else if (['kingdom', 'empire'].includes(nation.gov) && rng.chance(0.03)) {
      rename(sim, nation, nation.legitimacy > 60 ? 'constitutional' : 'democracy', `Reformers transformed {OLD} into the {NEW}.`, 3);
      if (nation.gov === 'democracy') swapLeader(sim, nation, 'revolution');
    }
  }
}

function swapLeader(sim, nation, how) {
  const st = sim.state;
  const old = st.people[nation.ruler];
  if (old && old.died == null) {
    for (const t of old.titles) if (t.to == null) t.to = st.tick;
    old.role = 'deposed';
    old.title = 'Former ' + (old.title || '');
    old.reignStart = nation.rulerSince; old.reignEnd = st.tick;
  }
  const r = newRulerFromNobility(sim, nation, false);
  crown(sim, nation, r, how);
}

function sumTrade(sim, nation) {
  let t = 0;
  for (const id of nation.provs) t += sim.state.provinces[id].trade;
  return t;
}

// ---------------------------------------------------------------------------------------
/** Expansion into unclaimed neighbouring land (and later, overseas). */
export function expandNation(sim, nation) {
  const st = sim.state;
  const rng = sim.rng;
  if (!nation.alive || nation.provs.length === 0) return;
  const cap = adminCapacity(sim, nation);
  const room = cap - nation.provs.length;
  const ruler = st.people[nation.ruler];
  const aggr = traitMult(ruler, 'aggr');
  let chance = 0.22 * (room > 0 ? 1 : 0.25) * Math.min(1.6, aggr) * (nation.gov === 'tribe' ? 0.5 : 1);
  if (!rng.chance(chance)) return;
  // candidate unowned neighbours
  let best = -1, bs = 0;
  for (const id of nation.provs) {
    for (const nb of sim.world.provinces[id].nbrs) {
      const pr = st.provinces[nb];
      if (pr.owner !== -1) continue;
      const wp = sim.world.provinces[nb];
      if (wp.wasteland && rng.chance(0.7)) continue;
      const s = (wp.capacity + 1) * (pr.culture === nation.culture ? 1.6 : 1) * rng.range(0.6, 1.4) / (1 + pr.pop / 3e5);
      if (s > bs) { bs = s; best = nb; }
    }
  }
  // overseas colonisation once ships can cross oceans
  const naval = nation.mods ? nation.mods.naval : 0;
  if (best < 0 && naval >= 40 && rng.chance(naval >= 90 ? 0.5 : 0.2)) {
    for (const id of nation.provs) {
      const wp = sim.world.provinces[id];
      if (!wp.coastal) continue;
      for (const sl of wp.seaLinks) {
        if (sl.d > naval) break;
        const pr = st.provinces[sl.to];
        if (pr.owner !== -1 || sim.world.provinces[sl.to].wasteland) continue;
        const s = (sim.world.provinces[sl.to].capacity + 1) * rng.range(0.5, 1.5) / (1 + sl.d / 30);
        if (s > bs) { bs = s; best = sl.to; }
      }
    }
    if (best >= 0) {
      const pr = st.provinces[best];
      setOwner(sim, best, nation.id);
      pr.prevOwner = -1;
      nation.colonies++;
      const native = pr.pop > 20000;
      logEvent(sim, 'politics', nation.colonies <= 3 || pr.pop > 2e5 ? 3 : 2,
        `Settlers from ${L.nt(nation)} founded a colony at ${L.v(pr)}${native ? `, among the ${L.c(st.cultures[pr.culture])} natives` : ''}.`, { nations: [nation.id], loc: best });
      return;
    }
  }
  if (best < 0) return;
  const pr = st.provinces[best];
  const native = pr.pop > 40000 && pr.culture !== nation.culture;
  setOwner(sim, best, nation.id);
  pr.prevOwner = -1;
  if (native) {
    pr.pop *= 0.92;
    if (pr.pop > 150000 || nation.provs.length <= 3) {
      logEvent(sim, 'politics', 2, `${L.nt(nation)} subdued the ${L.c(st.cultures[pr.culture])} tribes of ${L.v(pr)}.`, { nations: [nation.id], loc: best });
    }
  }
  if (ruler) ruler.provsGained = (ruler.provsGained || 0) + 1;
}

/** Tribal peoples organising into new states. */
export function formNewStates(sim) {
  const st = sim.state;
  const rng = sim.rng;
  const era = sim.worldEra;
  for (const pr of st.provinces) {
    if (pr.owner !== -1 || pr.pop < 35000) continue;
    const wp = sim.world.provinces[pr.id];
    if (wp.wasteland) continue;
    // states form faster next to other states (secondary state formation)
    let organisedNbrs = 0;
    for (const nb of wp.nbrs) if (st.provinces[nb].owner >= 0) organisedNbrs++;
    const p = 0.0035 * (1 + organisedNbrs * 0.6) * Math.min(3, pr.pop / 8e4) * (1 + era * 0.3);
    if (!rng.chance(p)) continue;
    // nomad horde?
    const steppe = (wp.biomeCounts[5] || 0) / wp.area > 0.35 || wp.resources.includes('horses');
    const isHorde = steppe && rng.chance(0.25);
    const provs = [pr.id];
    for (const nb of wp.nbrs) {
      const q = st.provinces[nb];
      if (q.owner === -1 && q.culture === pr.culture && !sim.world.provinces[nb].wasteland && provs.length < (isHorde ? 4 : 3) && rng.chance(0.6)) provs.push(nb);
    }
    const nat = createNation(sim, {
      capital: pr.id, provs, culture: pr.culture, religion: pr.religion,
      gov: isHorde ? 'horde' : provs.length === 1 && wp.coastal && rng.chance(0.3) ? 'citystate' : 'chiefdom',
      techs: baseTechsFor(sim, pr.id),
    });
    const ruler = st.people[nat.ruler];
    if (isHorde) {
      nat.army *= 2.5;
      logEvent(sim, 'war', 3, `${L.p(ruler)} united the riders of the steppe: ${L.nt(nat)} was born.`, { nations: [nat.id], loc: pr.id, k: 'nation_new' });
    } else {
      const C = L.c(st.cultures[pr.culture]);
      logEvent(sim, 'politics', provs.length > 1 ? 3 : 2, vary(sim, [
        `The ${C} people of ${L.v(pr)} organised into ${L.nt(nat)} under ${L.p(ruler)}.`,
        `${L.p(ruler)} gathered the ${C} clans around ${L.v(pr)} into a new realm: ${L.nt(nat)}.`,
        `A new state was born at ${L.v(pr)}: ${L.p(ruler)} founded ${L.nt(nat)}.`,
      ]), { nations: [nat.id], loc: pr.id, k: 'nation_new' });
    }
  }
}

/** A fitting form of government for a newly founded state of a given size in a given era. */
export function govForNewState(sim, size, era, rebel = false) {
  const rng = sim.rng;
  if (era >= 6) return rng.pick(rebel ? ['republic', 'democracy', 'democracy', 'socialist', 'junta'] : ['republic', 'democracy']);
  if (era >= 5) return rng.chance(0.5) ? 'republic' : size >= 4 ? 'kingdom' : 'republic';
  if (era >= 2) return size >= 4 ? 'kingdom' : rng.chance(0.25) ? 'republic' : 'kingdom';
  return size >= 4 ? 'kingdom' : 'chiefdom';
}

/** Techs a new state inherits from its surroundings (knowledge diffuses). */
export function baseTechsFor(sim, provId) {
  const st = sim.state;
  const t = new Array(TECHS.length).fill(0);
  for (let i = 0; i < TECHS.length; i++) if (TECHS[i].era === 0 && !['writing', 'sailing', 'horseback'].includes(TECHS[i].key)) t[i] = 1;
  const wp = sim.world.provinces[provId];
  if (wp.coastal) t[TECHS.findIndex((x) => x.key === 'sailing')] = 1;
  // copy most common knowledge of neighbouring nations
  const nbrNations = new Set();
  for (const nb of wp.nbrs) { const o = st.provinces[nb].owner; if (o >= 0) nbrNations.add(o); }
  for (const o of nbrNations) {
    const n = st.nations[o];
    for (let i = 0; i < TECHS.length; i++) if (n.techs[i] && sim.rng.chance(0.5)) t[i] = 1;
  }
  // ensure prerequisites
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < TECHS.length; i++) if (t[i] && TECHS[i].reqIdx.some((r) => !t[r])) t[i] = 0;
  return t;
}

// ---------------------------------------------------------------------------------------
/** Rebellions in restless provinces; break-up of overextended realms. */
export function checkRebellions(sim, nation) {
  const st = sim.state;
  const rng = sim.rng;
  if (!nation.alive || nation.provs.length < 2) return;
  // modern democracies may let restless foreign provinces go peacefully
  if (nation.era >= 7 && ['democracy', 'constitutional', 'republic'].includes(nation.gov) && rng.chance(0.08)) {
    const restless = nation.provs.filter((p) => st.provinces[p].culture !== nation.culture && st.provinces[p].unrest > 40 && p !== nation.capital);
    if (restless.length) {
      const seed = rng.pick(restless);
      const cul = st.provinces[seed].culture;
      const group = restless.filter((p) => st.provinces[p].culture === cul).slice(0, 8);
      grantIndependence(sim, nation, group);
      return;
    }
  }
  // collapse of a huge, unstable realm
  const regimeYears = (st.tick - (nation.govSince ?? nation.founded)) / TICKS_PER_YEAR;
  if (nation.provs.length >= 12 && nation.stability < 18 && (nation.overext > 0.3 || (regimeYears > 400 && nation.provs.length >= 25)) && rng.chance(0.06 + nation.overext * 0.05)) {
    collapseNation(sim, nation);
    return;
  }
  for (const id of nation.provs.slice()) {
    const pr = st.provinces[id];
    if (pr.unrest < 58 || id === nation.capital || pr.occ >= 0) continue;
    if (!rng.chance((pr.unrest - 62) / 420)) continue;
    // gather neighbouring restless provinces of the same culture
    const group = [id];
    for (const nb of sim.world.provinces[id].nbrs) {
      const q = st.provinces[nb];
      if (q.owner === nation.id && nb !== nation.capital && q.unrest > 45 && q.culture === pr.culture && group.length < 6) group.push(nb);
    }
    if (pr.culture !== nation.culture || nation.provs.length > 8) {
      if (sim.startRevolt) sim.startRevolt(nation, group, pr.culture !== nation.culture ? 'independence' : 'revolt');
    } else {
      // peasant uprising crushed
      pr.pop *= 0.96;
      pr.unrest *= 0.5;
      nation.stability = clamp(nation.stability - 5, 0, 100);
      logEvent(sim, 'politics', 2, `A peasant uprising in ${L.v(pr)} was bloodily suppressed by ${L.nt(nation)}.`, { nations: [nation.id], loc: id });
    }
    return; // at most one per year
  }
}

export function grantIndependence(sim, nation, provs) {
  const st = sim.state;
  const capital = provs.reduce((a, b) => (st.provinces[a].pop > st.provinces[b].pop ? a : b));
  const pr = st.provinces[capital];
  const nn = createNation(sim, { capital, provs, culture: pr.culture, religion: pr.religion, gov: 'democracy', techs: nation.techs, parent: nation.id });
  inheritTechs(sim, nn, nation, 0.97);
  for (const p of provs) { st.provinces[p].unrest = 5; st.provinces[p].prevOwner = nation.id; }
  nn.rel[nation.id] = 20; nation.rel[nn.id] = 10;
  logEvent(sim, 'politics', 3, `${L.nt(nation)} granted independence to ${provs.length === 1 ? L.v(pr) : `${provs.length} provinces`}, which became ${L.nt(nn)}.`, { nations: [nation.id, nn.id], loc: capital, k: 'nation_new' });
}

export function collapseNation(sim, nation) {
  const st = sim.state;
  const rng = sim.rng;
  const provs = nation.provs.filter((id) => id !== nation.capital);
  if (provs.length < 4) return;
  // seed successor states at distant/high-unrest provinces of different cultures
  const nSucc = clamp(Math.round(provs.length / 7), 2, 6);
  const seeds = [];
  const dist = distancesFromCapital(sim, nation);
  const cands = provs.slice().sort((a, b) => (dist.get(b) + st.provinces[b].unrest / 20) - (dist.get(a) + st.provinces[a].unrest / 20));
  for (const c of cands) {
    if (seeds.length >= nSucc) break;
    if (seeds.every((s) => !sim.world.provinces[s].nbrs.includes(c))) seeds.push(c);
  }
  // grow successor regions over the realm (not the capital)
  const assign = new Map();
  const q = [];
  seeds.forEach((s, i) => { assign.set(s, i); q.push(s); });
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    for (const nb of sim.world.provinces[c].nbrs) {
      if (st.provinces[nb].owner === nation.id && nb !== nation.capital && !assign.has(nb) && rng.chance(0.85)) {
        assign.set(nb, assign.get(c));
        q.push(nb);
      }
    }
  }
  // keep the core around the capital with the old nation
  for (const nb of sim.world.provinces[nation.capital].nbrs) assign.delete(nb);
  const groups = seeds.map(() => []);
  for (const [p, g] of assign) groups[g].push(p);
  const created = [];
  for (const g of groups) {
    if (!g.length) continue;
    const capital = g.reduce((a, b) => (st.provinces[a].pop > st.provinces[b].pop ? a : b));
    const cul = st.provinces[capital].culture;
    const succ = createNation(sim, {
      capital, provs: g, culture: cul, religion: st.provinces[capital].religion,
      gov: govForNewState(sim, g.length, nation.era), techs: nation.techs, parent: nation.id,
    });
    inheritTechs(sim, succ, nation, 0.9);
    created.push(succ);
  }
  nation.stability = 35;
  nation.overext = 0;
  logEvent(sim, 'politics', nation.peakProvs >= 20 ? 5 : 4,
    `${L.ntc(nation)} collapsed! ${created.length ? `${listJoin(created.map((c) => L.nt(c)))} broke away from the old realm.` : 'Its lands fell into chaos.'}`, { nations: [nation.id, ...created.map((c) => c.id)], loc: nation.capital });
}

export { yearOf, ERAS };
