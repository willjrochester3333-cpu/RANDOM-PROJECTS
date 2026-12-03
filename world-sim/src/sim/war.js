// War and diplomacy: declarations, alliances, armies, battles, sieges, peace.
import { newId, L, logEvent, TICKS_PER_YEAR, yearOf, vary, arms } from './core.js';
import { BIOMES } from '../world/biomes.js';
import { GOVS } from './data.js';
import { createPerson, killPerson, addDeed, traitMult, hasTrait, crown, newRulerFromNobility, createDynasty } from './people.js';
import { setOwner, createNation, killNation, nationPop, neighborNations, adminCapacity, govForNewState } from './nations.js';
import { inheritTechs } from './tech.js';
import { resMil, missingStrategic } from './resources.js';
import { warName, battleName, treatyName } from './naming.js';
import { clamp, listJoin, fmtInt, ordinalWord } from '../core/util.js';

// ---------------------------------------------------------------------------------------
export function power(sim, nation) {
  if (!nation || !nation.alive) return 0;
  if (sim._powTick !== sim.state.tick) { sim._powCache = new Map(); sim._powTick = sim.state.tick; }
  const cached = sim._powCache.get(nation.id);
  if (cached !== undefined) return cached;
  const v = powerNow(sim, nation);
  sim._powCache.set(nation.id, v);
  return v;
}

function powerNow(sim, nation) {
  const g = GOVS[nation.gov] || GOVS.kingdom;
  let q = (nation.mods ? nation.mods.mil : 1) * resMil(nation);
  if (nation.gov === 'horde' && nation.era <= 3) q *= 1.35;
  const ruler = sim.state.people[nation.ruler];
  if (ruler) q *= 0.9 + ruler.mil * 0.02;
  return Math.max(1, nation.army) * q * (0.7 + nation.stability / 170);
}

function sidePower(sim, ids) {
  let s = 0;
  for (const id of ids) s += power(sim, sim.state.nations[id]);
  return s;
}

export function atWarWith(sim, a, b) {
  for (const wid of a.wars) {
    const w = sim.state.wars[wid];
    if (!w || !w.active) continue;
    if ((w.att.includes(a.id) && w.def.includes(b.id)) || (w.def.includes(a.id) && w.att.includes(b.id))) return w;
  }
  return null;
}

function opinion(a, b) { return a.rel[b.id] || 0; }
function bumpOpinion(a, b, v) { a.rel[b.id] = clamp((a.rel[b.id] || 0) + v, -200, 200); }

// ---------------------------------------------------------------------------------------
export function declareWar(sim, attacker, defender, cb, goal) {
  const st = sim.state;
  const rng = sim.rng;
  if (!attacker.alive || !defender.alive || attacker.id === defender.id) return null;
  if (atWarWith(sim, attacker, defender)) return null;
  const war = {
    id: newId(st, 'war'),
    name: '',
    cb,
    goal: goal ?? -1,
    att: [attacker.id],
    def: [defender.id],
    attLeader: attacker.id,
    defLeader: defender.id,
    start: st.tick,
    end: null,
    score: 0,
    battleScore: 0,
    battles: [],
    attLoss: 0,
    defLoss: 0,
    outcome: null,
    terms: '',
    active: true,
    sieges: 0,
  };
  war.name = warName(sim, war, attacker, defender, goal >= 0 ? st.provinces[goal] : null, cb);
  st.wars[war.id] = war;
  sim.activeWars.add(war.id);
  attacker.wars.push(war.id);
  defender.wars.push(war.id);
  attacker.lastWar = st.tick;
  // allies
  const joined = [];
  if (!['civil', 'revolt', 'independence'].includes(cb)) {
    for (const aid of defender.allies.slice()) {
      const al = st.nations[aid];
      if (!al || !al.alive || al.id === attacker.id || atWarWith(sim, al, attacker)) continue;
      if (attacker.allies.includes(al.id)) continue;
      if (opinion(al, defender) > -10 && rng.chance(0.65)) { joinWar(sim, war, al, 'def'); joined.push(al); }
    }
    for (const v of defender.vassals) { const vn = st.nations[v]; if (vn && vn.alive && !war.att.includes(v)) { joinWar(sim, war, vn, 'def'); joined.push(vn); } }
    for (const aid of attacker.allies.slice()) {
      const al = st.nations[aid];
      if (!al || !al.alive || war.def.includes(al.id) || war.att.includes(al.id)) continue;
      if (opinion(al, attacker) > 40 && rng.chance(0.35)) { joinWar(sim, war, al, 'att'); joined.push(al); }
    }
    for (const v of attacker.vassals) { const vn = st.nations[v]; if (vn && vn.alive && !war.def.includes(v) && !war.att.includes(v)) { joinWar(sim, war, vn, 'att'); joined.push(vn); } }
  }
  bumpOpinion(defender, attacker, -60);
  bumpOpinion(attacker, defender, -30);
  // armies
  for (const id of war.att) raiseArmies(sim, war, st.nations[id], 'att');
  for (const id of war.def) raiseArmies(sim, war, st.nations[id], 'def');
  const ruler = st.people[attacker.ruler];
  const cbText = {
    conquest: goal >= 0 ? `seeking to seize ${L.v(st.provinces[goal])}` : 'seeking new lands',
    holy: `in the name of ${L.r(st.religions[attacker.religion])}`,
    reconquest: goal >= 0 ? `to reclaim ${L.v(st.provinces[goal])}` : 'to reclaim lost lands',
    horde: 'sweeping out of the steppe',
    vengeance: 'to avenge past defeats',
    independence: 'to win their freedom',
    revolt: 'in open revolt',
    civil: 'to claim the throne',
    succession: 'over the disputed succession',
    colonial: goal >= 0 ? `to carve out a colony at ${L.v(st.provinces[goal])}` : 'to win an overseas empire',
    resources: goal >= 0 ? `to seize the ${resWord(sim, attacker, goal)} of ${L.v(st.provinces[goal])}` : 'for the riches of the earth',
  }[cb] || 'for reasons of state';
  const big = nationPop(sim, attacker) + nationPop(sim, defender) > sim.bigWarPop || war.att.length + war.def.length >= 5;
  const A = L.nt(attacker), D = L.nt(defender), W = L.w(war);
  let text = vary(sim, [
    `${W}: ${A}${ruler ? ` under ${L.p(ruler)}` : ''} went to war against ${D}, ${cbText}.`,
    ruler && `${L.p(ruler)} of ${A} declared war on ${D}, ${cbText}: ${W} had begun.`,
    `War! ${A} marched against ${D}, ${cbText} (${W}).`,
    `${W} broke out when ${A} invaded ${D}, ${cbText}.`,
  ]);
  if (joined.length) text += ` ${listJoin(joined.map((j) => L.nt(j)))} ${joined.length === 1 ? 'was' : 'were'} drawn into the fighting.`;
  const small = attacker.provs.length + defender.provs.length <= 5 && war.att.length + war.def.length <= 2;
  logEvent(sim, 'war', big ? 4 : small ? 2 : 3, text, { nations: [...war.att, ...war.def], loc: goal >= 0 ? goal : defender.capital, k: 'war_start' });
  if (sim.maybeGreatWar) sim.maybeGreatWar(war);
  return war;
}

function joinWar(sim, war, nation, side) {
  (side === 'att' ? war.att : war.def).push(nation.id);
  nation.wars.push(war.id);
  if (sim.activeWars.has(war.id) && war.start !== sim.state.tick) raiseArmies(sim, war, nation, side);
}

function raiseArmies(sim, war, nation, side) {
  const st = sim.state;
  const rng = sim.rng;
  if (!nation.alive || !nation.provs.length) return;
  const avail = Math.max(300, nation.army * 0.85);
  const n = clamp(Math.round(avail / (8000 * (1 + nation.era * 0.6))), 1, 3);
  for (let k = 0; k < n; k++) {
    const age = rng.int(25, 55);
    const gen = createPerson(sim, {
      nation: nation.id, culture: nation.culture, religion: nation.religion,
      born: st.tick - age * TICKS_PER_YEAR, role: 'general', gender: nation.era >= 7 ? (rng.chance(0.3) ? 'f' : 'm') : (rng.chance(0.06) ? 'f' : 'm'),
      birthplace: rng.pick(nation.provs),
    });
    gen.mil = Math.max(gen.mil, rng.int(3, 10));
    gen.title = nation.era >= 6 ? 'General' : 'Commander';
    const army = {
      id: newId(st, 'army'),
      nation: nation.id,
      war: war.id,
      side,
      general: gen.id,
      prov: nation.capital,
      path: [],
      target: -1,
      soldiers: Math.round(avail / n),
      morale: 1,
      state: 'march',
      moveAcc: 0,
      fromX: 0, fromY: 0, movedAt: st.tick,
    };
    st.armies[army.id] = army;
    nation.army = Math.max(0, nation.army - army.soldiers);
  }
}

export function removeArmy(sim, id) {
  const st = sim.state;
  const a = st.armies[id];
  if (!a) return;
  const nat = st.nations[a.nation];
  if (nat && nat.alive) nat.army += a.soldiers * 0.9;
  const gen = st.people[a.general];
  if (gen && gen.died == null) { gen.role = 'veteran'; gen.title = ''; }
  if (sim._armyAt) { const l = sim._armyAt.get(a.prov); if (l) { const i = l.indexOf(a); if (i >= 0) l.splice(i, 1); } }
  delete st.armies[id];
}

// ---------------------------------------------------------------------------------------
function enemiesOf(war, nationId) {
  return war.att.includes(nationId) ? war.def : war.att;
}
function sideOf(war, nationId) {
  return war.att.includes(nationId) ? 'att' : war.def.includes(nationId) ? 'def' : null;
}

/** BFS path through passable provinces (own side, enemy side, unowned). */
function findPath(sim, army, war, goalFn, maxDepth = 40) {
  const st = sim.state;
  const W = sim.world.provinces;
  const mySide = sideOf(war, army.nation) === 'att' ? war.att : war.def;
  const enemy = enemiesOf(war, army.nation);
  const nat = st.nations[army.nation];
  const naval = nat && nat.mods ? nat.mods.naval : 0;
  const P = W.length;
  if (!sim._bfsSeen || sim._bfsSeen.length !== P) { sim._bfsSeen = new Int32Array(P); sim._bfsPrev = new Int32Array(P); sim._bfsGen = 0; }
  const seen = sim._bfsSeen, prevA = sim._bfsPrev;
  let gen = ++sim._bfsGen;
  if (gen > 2e9) { seen.fill(0); sim._bfsGen = gen = 1; }
  seen[army.prov] = gen; prevA[army.prov] = -1;
  let frontier = [army.prov];
  let depth = 0;
  const passable = (p) => {
    const o = st.provinces[p].owner;
    return o === -1 || mySide.includes(o) || enemy.includes(o);
  };
  while (frontier.length && depth < maxDepth) {
    const next = [];
    for (const c of frontier) {
      if (c !== army.prov && goalFn(c)) {
        const path = [];
        let x = c;
        while (x !== army.prov && x !== -1) { path.push(x); x = prevA[x]; }
        path.reverse();
        return path;
      }
      for (const nb of W[c].nbrs) {
        if (seen[nb] === gen || !passable(nb)) continue;
        seen[nb] = gen; prevA[nb] = c;
        next.push(nb);
      }
      if (naval > 0 && W[c].coastal) {
        for (const sl of W[c].seaLinks) {
          if (sl.d > naval) break;
          if (seen[sl.to] === gen || !passable(sl.to)) continue;
          seen[sl.to] = gen; prevA[sl.to] = c;
          next.push(sl.to);
        }
      }
    }
    frontier = next;
    depth++;
  }
  return null;
}

/** armies standing in a province (index rebuilt each month, kept current as armies move) */
function armiesAt(sim, prov) {
  return (sim._armyAt && sim._armyAt.get(prov)) || EMPTY;
}
const EMPTY = [];
function indexArmies(sim) {
  const m = new Map();
  for (const id in sim.state.armies) {
    const a = sim.state.armies[id];
    let l = m.get(a.prov);
    if (!l) { l = []; m.set(a.prov, l); }
    l.push(a);
  }
  sim._armyAt = m;
}
function moveIndexed(sim, army, from, to) {
  if (!sim._armyAt) return;
  const l = sim._armyAt.get(from);
  if (l) { const i = l.indexOf(army); if (i >= 0) l.splice(i, 1); }
  let t = sim._armyAt.get(to);
  if (!t) { t = []; sim._armyAt.set(to, t); }
  t.push(army);
}

function armyStrength(sim, army, war, provId, defending) {
  const st = sim.state;
  const nat = st.nations[army.nation];
  const gen = st.people[army.general];
  let q = (nat && nat.mods ? nat.mods.mil : 1) * resMil(nat);
  if (nat && nat.gov === 'horde' && nat.era <= 3) q *= 1.35;
  const gm = gen ? 0.75 + gen.mil * 0.05 + (hasTrait(gen, 'strategist') ? 0.15 : 0) : 0.8;
  let s = army.soldiers * q * (0.35 + 0.65 * army.morale) * gm;
  if (defending) {
    const wp = sim.world.provinces[provId];
    s *= 1 + (BIOMES[wp.mainBiome].def - 1) * 0.7 + (st.provinces[provId].fort || 0) * 0.08 + (wp.river ? 0.08 : 0);
  }
  return s;
}

export function monthlyWars(sim) {
  const st = sim.state;
  const rng = sim.rng;
  // --- move armies ---
  indexArmies(sim);
  const armies = Object.values(st.armies);
  for (const army of armies) {
    if (!st.armies[army.id]) continue;
    const war = st.wars[army.war];
    const nat = st.nations[army.nation];
    if (!war || !war.active || !nat || !nat.alive) { removeArmy(sim, army.id); continue; }
    armyMonth(sim, army, war, nat);
  }
  // --- battles: hostile armies sharing a province ---
  const byProv = new Map();
  for (const id in st.armies) {
    const a = st.armies[id];
    if (!byProv.has(a.prov)) byProv.set(a.prov, []);
    byProv.get(a.prov).push(a);
  }
  for (const [prov, list] of byProv) {
    if (list.length < 2) continue;
    // group by war and side
    const wars = new Set(list.map((a) => a.war));
    for (const wid of wars) {
      const war = st.wars[wid];
      if (!war || !war.active) continue;
      const att = list.filter((a) => a.war === wid && sideOf(war, a.nation) === 'att' && st.armies[a.id]);
      const def = list.filter((a) => a.war === wid && sideOf(war, a.nation) === 'def' && st.armies[a.id]);
      if (att.length && def.length) battle(sim, war, att, def, prov);
    }
  }
  // --- war scores & peace ---
  for (const wid of [...sim.activeWars]) {
    const war = st.wars[wid];
    if (!war || !war.active) { sim.activeWars.delete(wid); continue; }
    updateScore(sim, war);
    checkPeace(sim, war);
  }
}

function armyMonth(sim, army, war, nat) {
  const st = sim.state;
  const rng = sim.rng;
  const W = sim.world.provinces;
  const pr = st.provinces[army.prov];
  const wp = W[army.prov];
  const enemy = enemiesOf(war, army.nation);
  const mySide = sideOf(war, army.nation) === 'att' ? war.att : war.def;
  const friendly = mySide.includes(pr.owner) && (pr.occ < 0 || mySide.includes(pr.occ));
  // attrition & supply
  const winter = (Math.abs(wp.lat) > 38 && [10, 11, 0, 1].includes(st.tick % 12)) ? 0.012 : 0;
  const terrain = (BIOMES[wp.mainBiome].move - 1) * 0.004;
  const loss = army.soldiers * (0.003 + terrain + winter + (friendly ? 0 : 0.004));
  army.soldiers -= loss;
  if (sideOf(war, army.nation) === 'att') war.attLoss += loss; else war.defLoss += loss;
  // carry disease
  sim.armyDisease && sim.armyDisease(army);
  // reinforce / recover
  if (friendly) {
    army.morale = Math.min(1, army.morale + 0.12);
    const reinf = Math.min(nat.army * 0.15, army.soldiers * 0.08);
    if (reinf > 0) { army.soldiers += reinf; nat.army -= reinf; }
  } else army.morale = Math.min(1, army.morale + 0.04);
  if (army.soldiers < 150) { removeArmy(sim, army.id); return; }
  // devastation
  if (!friendly || pr.occ >= 0) pr.devast = Math.min(1, pr.devast + 0.02);

  // retreating?
  if (army.state === 'retreat') {
    if (friendly && army.morale > 0.7) army.state = 'march';
    else {
      if (!army.path.length) army.path = findPath(sim, army, war, (p) => mySide.includes(st.provinces[p].owner) && st.provinces[p].occ < 0, 12) || [];
      stepAlong(sim, army, nat);
      return;
    }
  }

  // siege if standing in an enemy-held province
  const enemyHeld = enemy.includes(pr.owner) && !(pr.occ >= 0 && mySide.includes(pr.occ));
  const ourOccupied = mySide.includes(pr.owner) && pr.occ >= 0 && enemy.includes(pr.occ);
  const enemyArmyHere = armiesAt(sim, army.prov).some((a) => a.war === war.id && enemy.includes(a.nation));
  if ((enemyHeld || ourOccupied) && !enemyArmyHere) {
    const fort = (pr.fort || 0) + (st.nations[pr.owner]?.mods?.fort || 0) * 0.5;
    const need = (2500 + pr.pop / 40) * (1 + fort * 0.6) * (ourOccupied ? 0.4 : 1);
    const siegePow = army.soldiers * (nat.mods ? nat.mods.siege : 1) * (0.5 + army.morale * 0.5);
    if (pr.sieger !== army.nation) { pr.siege = 0; pr.sieger = army.nation; }
    pr.siege += siegePow / need * 0.35 * rng.range(0.6, 1.4);
    pr.devast = Math.min(1, pr.devast + 0.03);
    if (pr.siege >= 1) {
      pr.siege = 0; pr.sieger = -1;
      if (ourOccupied) {
        pr.occ = -1;
      } else {
        pr.occ = army.nation;
        war.sieges++;
        const defNat = st.nations[pr.owner];
        const isCap = defNat && defNat.capital === pr.id;
        // sack
        if (rng.chance(isCap ? 0.35 : 0.15)) {
          pr.pop *= rng.range(0.85, 0.95);
          pr.dev = Math.max(0.5, pr.dev * 0.85);
          nat.treasury += pr.pop / 2e5;
          if (isCap || pr.pop > 3e5) {
            logEvent(sim, 'war', isCap && defNat.provs.length >= 6 ? 3 : 2, `${L.nt(nat)} sacked ${L.v(pr)}${isCap ? `, capital of ${L.nt(defNat)}` : ''}, during ${L.w(war)}.`, { nations: [nat.id, pr.owner], loc: pr.id });
          }
        } else if (isCap) {
          logEvent(sim, 'war', defNat.provs.length >= 6 ? 3 : 2, `${L.nt(nat)} captured ${L.v(pr)}, the capital of ${L.nt(defNat)}.`, { nations: [nat.id, pr.owner], loc: pr.id });
        }
        const gen = st.people[army.general];
        if (gen && isCap) { addDeed(sim, gen, `Captured ${L.v(pr)}.`); gen.fame += 3; }
      }
      sim.ownerVersion++;
    }
    return;
  }

  // choose a target
  if (!army.path.length || army.target < 0 || rng.chance(0.08)) {
    army.target = -1;
    const goalProv = war.goal;
    // hunt weaker enemy armies nearby
    let path = null;
    const myStr = army.soldiers * (nat.mods ? nat.mods.mil : 1);
    path = findPath(sim, army, war, (p) => {
      for (const e of armiesAt(sim, p)) {
        if (e.war === war.id && enemy.includes(e.nation)) {
          const en = st.nations[e.nation];
          return e.soldiers * (en && en.mods ? en.mods.mil : 1) < myStr * 0.9;
        }
      }
      return false;
    }, 4);
    if (!path) {
      // liberate our occupied land first if close
      path = findPath(sim, army, war, (p) => mySide.includes(st.provinces[p].owner) && st.provinces[p].occ >= 0 && enemy.includes(st.provinces[p].occ), 3);
    }
    if (!path && goalProv >= 0) {
      const g = st.provinces[goalProv];
      if (enemy.includes(g.owner) && !(g.occ >= 0 && mySide.includes(g.occ))) path = findPath(sim, army, war, (p) => p === goalProv, 30);
    }
    if (!path) {
      // nearest enemy province, prefer capitals
      const caps = new Set(enemy.map((id) => st.nations[id] && st.nations[id].capital));
      path = findPath(sim, army, war, (p) => caps.has(p) && !(st.provinces[p].occ >= 0 && mySide.includes(st.provinces[p].occ)), 6)
        || findPath(sim, army, war, (p) => enemy.includes(st.provinces[p].owner) && !(st.provinces[p].occ >= 0 && mySide.includes(st.provinces[p].occ)), 40);
    }
    army.path = path || [];
    army.target = army.path.length ? army.path[army.path.length - 1] : -1;
  }
  stepAlong(sim, army, nat);
}

function stepAlong(sim, army, nat) {
  const st = sim.state;
  const W = sim.world.provinces;
  if (!army.path.length) return;
  const speed = 1 + (nat.mods ? nat.mods.speed : 0);
  const next = army.path[0];
  const isSea = !W[army.prov].nbrs.includes(next);
  const cost = isSea ? 2.5 : BIOMES[W[next].mainBiome].move * 0.55 + 0.45;
  army.moveAcc += speed / cost;
  let steps = 0;
  while (army.moveAcc >= 1 && army.path.length && steps < 4) {
    army.moveAcc -= 1;
    army.fromProv = army.prov;
    army.prov = army.path.shift();
    moveIndexed(sim, army, army.fromProv, army.prov);
    army.movedAt = st.tick;
    steps++;
    // stop when entering a province with enemies
    const enemyHere = armiesAt(sim, army.prov).some((a) => a.war === army.war && a.nation !== army.nation && a.side !== army.side);
    if (enemyHere) { army.moveAcc = 0; break; }
  }
}

function battle(sim, war, att, def, provId) {
  const st = sim.state;
  const rng = sim.rng;
  const pr = st.provinces[provId];
  const defIsHome = war.def.includes(pr.owner);
  let sA = 0, sD = 0, nA = 0, nD = 0;
  for (const a of att) { sA += armyStrength(sim, a, war, provId, !defIsHome && war.att.includes(pr.owner)); nA += a.soldiers; }
  for (const d of def) { sD += armyStrength(sim, d, war, provId, defIsHome); nD += d.soldiers; }
  sA *= rng.range(0.8, 1.25); sD *= rng.range(0.8, 1.25);
  const pA = (sA * sA) / (sA * sA + sD * sD);
  const attWins = rng.next() < pA;
  const ratio = attWins ? sA / Math.max(1, sD) : sD / Math.max(1, sA);
  const loserFrac = clamp(0.14 + 0.08 * Math.log(1 + ratio) + rng.range(0, 0.12), 0.1, 0.65);
  const winnerFrac = clamp((0.05 + rng.range(0, 0.08)) / Math.sqrt(ratio), 0.02, 0.25);
  const W = attWins ? att : def, Ls = attWins ? def : att;
  let wLoss = 0, lLoss = 0;
  for (const a of W) { const l = a.soldiers * winnerFrac; a.soldiers -= l; wLoss += l; a.morale = Math.max(0.3, a.morale - 0.1); }
  for (const a of Ls) { const l = a.soldiers * loserFrac; a.soldiers -= l; lLoss += l; a.morale = 0.15; a.state = 'retreat'; a.path = []; }
  const aLoss = attWins ? wLoss : lLoss, dLoss = attWins ? lLoss : wLoss;
  war.attLoss += aLoss; war.defLoss += dLoss;
  const swing = (6 + 14 * loserFrac) * Math.min(1.5, (nA + nD) / Math.max(1, (nA + nD + 20000) / 2));
  war.battleScore = clamp(war.battleScore + (attWins ? swing : -swing), -45, 45);
  // population hit (soldiers come from somewhere)
  pr.devast = Math.min(1, pr.devast + 0.08);
  for (const a of [...att, ...def]) {
    const n = st.nations[a.nation];
    if (n) n.warExh = Math.min(100, n.warExh + ((a.side === 'att' ? aLoss : dLoss) / Math.max(1, n.pop)) * 2500);
  }
  // generals
  const wGen = st.people[W[0].general], lGen = st.people[Ls[0].general];
  if (wGen) { wGen.wins++; wGen.fame += 1.5; }
  if (lGen) { lGen.losses++; }
  const winNat = st.nations[W[0].nation], loseNat = st.nations[Ls[0].nation];
  const total = nA + nD;
  const nth = war.battles.filter((b) => b.prov === provId).length;
  const bName = (nth ? ordinalWord(nth + 1) + ' ' : '') + battleName(pr);
  const record = {
    t: st.tick, prov: provId, name: bName,
    winner: attWins ? 'att' : 'def', attN: Math.round(nA), defN: Math.round(nD), attLoss: Math.round(aLoss), defLoss: Math.round(dLoss),
    wGen: wGen ? wGen.id : null, lGen: lGen ? lGen.id : null, wNat: winNat ? winNat.id : null, lNat: loseNat ? loseNat.id : null,
  };
  war.battles.push(record);
  if (war.battles.length > 60) war.battles.splice(0, war.battles.length - 60);
  sim.recentBattles.push({ prov: provId, t: st.tick, size: total });
  let genDied = null;
  if (lGen && rng.chance(0.08)) { genDied = lGen; killPerson(sim, lGen, 'battle'); }
  else if (wGen && rng.chance(0.02)) { genDied = wGen; killPerson(sim, wGen, 'battle'); }
  const bigBattle = total > sim.bigBattle;
  if (wGen && bigBattle) addDeed(sim, wGen, `Won the ${bName} against ${L.nt(loseNat)}.`);
  const imp = total > sim.bigBattle * 15 ? 4 : total > sim.bigBattle * 3 ? 3 : 2;
  if (imp >= 2) {
    const wp = sim.world.provinces[provId];
    const where = wp.mountainFrac > 0.3 ? 'in the mountain passes near' : wp.river >= 2 ? 'at the river crossing of' : wp.forestFrac > 0.4 ? 'in the forests of' : (BIOMES[wp.mainBiome].key === 'desert' ? 'in the desert outside' : 'at');
    const wN = attWins ? nA : nD, lN = attWins ? nD : nA;
    const verb = loserFrac > 0.4 ? vary(sim, ['crushed', 'annihilated', 'shattered']) : vary(sim, ['defeated', 'routed', 'beat', 'drove off']);
    const Wn = L.nt(winNat), Ln = L.nt(loseNat), Bn = bName, Wr = L.w(war), dead = fmtInt(aLoss + dLoss);
    let text;
    if (wN < lN * 0.75 && wGen) text = `Outnumbered almost two to one, ${L.pn(wGen)} of ${Wn} ${verb} ${Ln} ${where} ${L.v(pr)} (the ${Bn}, ${Wr}); ${dead} soldiers fell.`;
    else text = vary(sim, [
      `${Wn}${wGen ? ` under ${L.pn(wGen)}` : ''} ${verb} ${Ln} at the ${Bn} (${Wr}). ${dead} soldiers fell.`,
      `At the ${Bn}, ${where === 'at' ? '' : where.replace(/ (near|of|outside)$/, '') + ', '}${Wn} ${verb} ${Ln}; ${dead} soldiers lay dead when the ${arms(winNat.era)} fell silent (${Wr}).`,
      `The ${Bn}: ${wGen ? `${L.pn(wGen)} led ${Wn} to victory` : `${Wn} triumphed`} over ${Ln} ${where} ${L.v(pr)}, at the cost of ${dead} lives (${Wr}).`,
    ]);
    if (genDied) text += ` ${L.pn(genDied)} was killed in the fighting.`;
    logEvent(sim, 'war', imp, text, { nations: [winNat.id, loseNat.id], loc: provId, k: 'battle' });
  }
}

// ---------------------------------------------------------------------------------------
function provValue(sim, p) {
  const st = sim.state;
  const pr = st.provinces[p];
  const n = st.nations[pr.owner];
  return Math.sqrt(pr.pop / 1e4 + 1) * (n && n.capital === p ? 3 : 1);
}

function updateScore(sim, war) {
  const st = sim.state;
  let attOcc = 0, defTotal = 0, defOcc = 0, attTotal = 0;
  for (const id of war.def) {
    const n = st.nations[id];
    if (!n || !n.alive) continue;
    for (const p of n.provs) {
      const v = provValue(sim, p);
      if (id === war.defLeader) defTotal += v;
      const o = st.provinces[p].occ;
      if (o >= 0 && war.att.includes(o)) attOcc += id === war.defLeader ? v : v * 0.3;
    }
  }
  for (const id of war.att) {
    const n = st.nations[id];
    if (!n || !n.alive) continue;
    for (const p of n.provs) {
      const v = provValue(sim, p);
      if (id === war.attLeader) attTotal += v;
      const o = st.provinces[p].occ;
      if (o >= 0 && war.def.includes(o)) defOcc += id === war.attLeader ? v : v * 0.3;
    }
  }
  let s = 100 * (attOcc / Math.max(1, defTotal)) - 100 * (defOcc / Math.max(1, attTotal));
  s = s * 0.9 + war.battleScore;
  if (war.goal >= 0) {
    const g = st.provinces[war.goal];
    if (g.occ >= 0 && war.att.includes(g.occ)) s += 15;
  }
  war.score = clamp(s, -100, 100);
}

function checkPeace(sim, war) {
  const st = sim.state;
  const rng = sim.rng;
  const A = st.nations[war.attLeader], D = st.nations[war.defLeader];
  const years = (st.tick - war.start) / TICKS_PER_YEAR;
  if (!A || !A.alive) { endWar(sim, war, 'defender'); return; }
  if (!D || !D.alive) { endWar(sim, war, 'attacker'); return; }
  // all of the defender's land occupied?
  const defAllOcc = D.provs.every((p) => st.provinces[p].occ >= 0 && war.att.includes(st.provinces[p].occ));
  const attAllOcc = A.provs.every((p) => st.provinces[p].occ >= 0 && war.def.includes(st.provinces[p].occ));
  if (defAllOcc) return endWar(sim, war, 'attacker');
  if (attAllOcc) return endWar(sim, war, 'defender');
  if (war.score >= 75 && years >= 0.5) return endWar(sim, war, 'attacker');
  if (war.score <= -55 && years >= 0.5) return endWar(sim, war, 'defender');
  const exh = Math.max(A.warExh, D.warExh);
  const attArmies = Object.values(st.armies).some((a) => a.war === war.id && a.side === 'att');
  if (!attArmies && years > 1 && war.score < 10) return endWar(sim, war, war.score < -15 ? 'defender' : 'white');
  const p = 0.004 + Math.max(0, years - 3) * 0.004 + exh / 3000 + (Math.abs(war.score) > 40 ? 0.03 : 0);
  if (years >= 1 && rng.chance(p)) {
    endWar(sim, war, war.score > 25 ? 'attacker' : war.score < -25 ? 'defender' : 'white');
  }
}

export function endWar(sim, war, outcome) {
  const st = sim.state;
  const rng = sim.rng;
  if (!war.active) return;
  war.active = false;
  war.end = st.tick;
  war.outcome = outcome;
  sim.activeWars.delete(war.id);
  const A = st.nations[war.attLeader], D = st.nations[war.defLeader];
  const winner = outcome === 'attacker' ? A : outcome === 'defender' ? D : null;
  const loser = outcome === 'attacker' ? D : outcome === 'defender' ? A : null;
  const terms = [];
  const transfers = [];
  const years = (st.tick - war.start) / TICKS_PER_YEAR;

  if (war.cb === 'civil' || war.cb === 'succession') {
    // pretender (attacker) vs loyalists (defender)
    if (outcome === 'attacker' && A && A.alive && D && D.alive) {
      // the pretender takes the whole realm
      for (const p of D.provs.slice()) transfers.push([p, A.id]);
      terms.push(`${L.nt(A)} won the throne and reunited the realm`);
      D._deathReason = 'rebellion';
      D._killer = A.id;
    } else if (outcome === 'defender' && A && A.alive && D && D.alive) {
      for (const p of A.provs.slice()) transfers.push([p, D.id]);
      terms.push(`the pretender's cause was crushed`);
      A._deathReason = 'rebellion';
      A._killer = D.id;
    } else terms.push('the realm remained divided');
  } else if (war.cb === 'independence' || war.cb === 'revolt') {
    if (outcome !== 'defender') {
      terms.push(`${L.nt(D)} recognised the independence of ${L.nt(A)}`);
      // rebels also take occupied provinces of their culture
      for (const p of D ? D.provs.slice() : []) {
        const pr = st.provinces[p];
        if (pr.occ === A.id && pr.culture === A.culture) transfers.push([p, A.id]);
      }
    } else {
      if (A && A.alive) for (const p of A.provs.slice()) transfers.push([p, D.id]);
      terms.push(`the rebellion was crushed and its lands returned to ${L.nt(D)}`);
      if (A) { A._deathReason = 'conquest'; A._killer = D.id; }
    }
  } else if (winner && loser) {
    // take occupied provinces up to a budget
    const isAtt = winner === A;
    const score = Math.abs(war.score);
    let budget = 15 + score * (isAtt ? 1.1 : 0.7);
    const loserTotal = loser.provs.reduce((s, p) => s + provValue(sim, p), 0);
    const occupied = loser.provs.filter((p) => {
      const o = st.provinces[p].occ;
      return o >= 0 && (isAtt ? war.att : war.def).includes(o);
    });
    const allOcc = occupied.length === loser.provs.length;
    const cap = adminCapacity(sim, winner);
    if (allOcc && (loser.provs.length <= Math.max(6, cap - winner.provs.length + 6) || winner.gov === 'horde')) {
      for (const p of loser.provs.slice()) transfers.push([p, occupierOf(st, p, winner)]);
      terms.push(`${L.nt(loser)} was annexed`);
      loser._deathReason = 'conquest';
      loser._killer = winner.id;
    } else if (allOcc || (score >= 90 && loser.provs.length > 6 && isAtt && rng.chance(0.4))) {
      // vassalise
      if (loser.overlord >= 0) { const ol = st.nations[loser.overlord]; if (ol) ol.vassals = ol.vassals.filter((x) => x !== loser.id); }
      loser.overlord = winner.id;
      if (!winner.vassals.includes(loser.id)) winner.vassals.push(loser.id);
      for (const aid of loser.allies) { const al = st.nations[aid]; if (al) al.allies = al.allies.filter((x) => x !== loser.id); }
      loser.allies = [];
      terms.push(`${L.nt(loser)} became a vassal of ${L.nt(winner)}`);
      budget *= 0.4;
    }
    if (!terms.length || budget > 0) {
      // goal first, then by value
      occupied.sort((a, b) => (b === war.goal) - (a === war.goal) || provValue(sim, b) - provValue(sim, a));
      for (const p of occupied) {
        if (transfers.some((t) => t[0] === p)) continue;
        const cost = (provValue(sim, p) / Math.max(1, loserTotal)) * 100;
        if (cost > budget) continue;
        if (p === loser.capital && occupied.length < loser.provs.length) continue;
        budget -= cost;
        transfers.push([p, occupierOf(st, p, winner)]);
      }
      const n = transfers.length;
      if (n && !terms.length) terms.push(`${L.nt(loser)} ceded ${n === 1 ? L.v(st.provinces[transfers[0][0]]) : `${n} provinces`} to ${L.nt(winner)}`);
      if (!n && !terms.length) {
        const gold = Math.max(5, loser.treasury * 0.3);
        loser.treasury -= gold; winner.treasury += gold;
        terms.push(`${L.nt(loser)} paid reparations to ${L.nt(winner)}`);
      }
    }
    winner.prestige += 10;
    loser.stability = clamp(loser.stability - 8, 0, 100);
    loser.legitimacy = clamp(loser.legitimacy - 10, 0, 100);
    const wr = st.people[winner.ruler];
    const lr = st.people[loser.ruler];
    if (wr) { wr.wins++; wr.provsGained = (wr.provsGained || 0) + transfers.length; wr.fame += 2 + transfers.length; addDeed(sim, wr, `Victorious in ${L.w(war)}.`); }
    if (lr) { lr.losses++; lr.provsLost = (lr.provsLost || 0) + transfers.length; addDeed(sim, lr, `Defeated in ${L.w(war)}.`); }
  } else {
    terms.push('neither side gained anything');
  }

  // apply transfers
  for (const [p, to] of transfers) {
    const pr = st.provinces[p];
    pr.prevOwner = pr.owner;
    setOwner(sim, p, to);
  }
  // a victorious pretender inherits the old realm's identity
  if ((war.cb === 'succession' || war.cb === 'civil') && outcome === 'attacker' && A && D) {
    A.name = D.name; A.root = D.root; A.adj = D.adj; A.color = D.color; A.hue = D.hue; A.flag = D.flag;
    A.founded = D.founded; A.regnalNames = { ...D.regnalNames }; A.hist = D.hist.slice();
    sim.nameVersion++;
  }
  // clear occupations from this war
  for (const id of [...war.att, ...war.def]) {
    const n = st.nations[id];
    if (!n) continue;
    n.lastWar = st.tick;
    n.wars = n.wars.filter((w) => w !== war.id);
    for (const p of n.provs) {
      const pr = st.provinces[p];
      if (pr.occ >= 0 && (war.att.includes(pr.occ) || war.def.includes(pr.occ))) { pr.occ = -1; pr.siege = 0; pr.sieger = -1; }
    }
  }
  sim.ownerVersion++;
  // truces & opinions
  for (const a of war.att) for (const d of war.def) {
    const na = st.nations[a], nd = st.nations[d];
    if (!na || !nd) continue;
    const until = st.tick + rng.int(12, 25) * TICKS_PER_YEAR;
    na.truce[d] = until; nd.truce[a] = until;
    bumpOpinion(na, nd, -20); bumpOpinion(nd, na, -35);
  }
  // disband armies
  for (const id in st.armies) if (st.armies[id].war === war.id) removeArmy(sim, +id);
  // keep only the largest battles in the record
  if (war.battles.length > 8) war.battles = war.battles.sort((a, b) => (b.attN + b.defN) - (a.attN + a.defN)).slice(0, 8).sort((a, b) => a.t - b.t);
  // name long wars
  if (years >= 20 && !/Years' War/.test(war.name) && rng.chance(0.6)) {
    const yrs = Math.round(years / 5) * 5;
    war.oldName = war.name;
    war.name = `${numberWords(yrs)} Years' War`;
  }
  const loc = transfers.length ? transfers[0][0] : (D ? D.capital : -1);
  const city = loser ? st.provinces[(winner || D).capital] : D ? st.provinces[D.capital] : null;
  war.treaty = city ? treatyName(city) : 'peace';
  war.terms = terms.join('; ');
  const dead = Math.round(war.attLoss + war.defLoss);
  const big = dead > sim.bigBattle * 6 || war.att.length + war.def.length >= 5;
  const span = years < 1 ? 'less than a year' : `${Math.round(years)} year${Math.round(years) === 1 ? '' : 's'}`;
  const Wr = L.w(war);
  let endText;
  if (outcome === 'white') {
    endText = vary(sim, [
      `${Wr} ended in a stalemate after ${span} (${fmtInt(dead)} soldiers dead). By the ${war.treaty}, ${war.terms}.`,
      `Exhausted, both sides signed the ${war.treaty}, ending ${Wr} without victory after ${span} and ${fmtInt(dead)} dead; ${war.terms}.`,
    ]);
  } else {
    endText = vary(sim, [
      `${Wr} ended in victory for ${L.nt(winner)} after ${span} (${fmtInt(dead)} soldiers dead). By the ${war.treaty}, ${war.terms}.`,
      `After ${span} and ${fmtInt(dead)} dead, ${Wr} was over: ${L.nt(winner)} had won. By the ${war.treaty}, ${war.terms}.`,
      `The ${arms(winner.era)} fell silent: ${L.nt(loser)} sued for peace, ending ${Wr} after ${span} (${fmtInt(dead)} dead). By the ${war.treaty}, ${war.terms}.`,
    ]);
  }
  const minor = !big && dead < sim.bigBattle * 2 && war.att.length + war.def.length <= 2 && transfers.length <= 1;
  logEvent(sim, 'war', big ? 4 : minor ? 2 : 3, endText, { nations: [...war.att, ...war.def], loc, k: 'war_end' });
}

function occupierOf(st, p, fallback) {
  const o = st.provinces[p].occ;
  const n = o >= 0 ? st.nations[o] : null;
  return n && n.alive ? n.id : fallback.id;
}

function numberWords(n) {
  const w = { 20: 'Twenty', 25: 'Twenty-Five', 30: 'Thirty', 35: 'Thirty-Five', 40: 'Forty', 45: 'Forty-Five', 50: 'Fifty', 60: 'Sixty', 70: 'Seventy', 80: 'Eighty', 90: 'Ninety', 100: 'Hundred' };
  return w[n] || String(n);
}

// ---------------------------------------------------------------------------------------
/** Yearly diplomacy and war decisions for one nation. */
export function yearlyDiplomacy(sim, nation) {
  const st = sim.state;
  const rng = sim.rng;
  if (!nation.alive) return;
  const nbrs = neighborNations(sim, nation);
  sim.nbrCache.set(nation.id, nbrs);
  // opinions drift
  for (const oid of Object.keys(nation.rel)) {
    const o = st.nations[oid];
    if (!o || !o.alive) { delete nation.rel[oid]; continue; }
  }
  for (const oid of nbrs) if (!(oid in nation.rel)) nation.rel[oid] = 0;
  for (const oid in nation.rel) {
    const o = st.nations[oid];
    let target = 0;
    target += o.religion === nation.religion ? 15 : -12;
    target += o.culture === nation.culture ? 15 : 0;
    if (nation.allies.includes(o.id)) target += 40;
    if (nbrs.has(o.id)) target -= 12;
    if (o.overlord === nation.id || nation.overlord === o.id) target += 20;
    if (power(sim, o) > power(sim, nation) * 2.5 && nbrs.has(o.id)) target -= 15;
    nation.rel[oid] += (target - nation.rel[oid]) * 0.08;
  }
  // truces expire
  for (const k in nation.truce) if (nation.truce[k] < st.tick) delete nation.truce[k];
  // break alliances with disliked partners
  for (const aid of nation.allies.slice()) {
    const al = st.nations[aid];
    if (!al || !al.alive || (nation.rel[aid] || 0) < -15) {
      nation.allies = nation.allies.filter((x) => x !== aid);
      if (al) al.allies = al.allies.filter((x) => x !== nation.id);
    }
  }
  // seek alliances against threats
  if (nation.allies.length < 2 && nation.overlord < 0 && rng.chance(0.25)) {
    let threat = 0;
    for (const oid of nbrs) {
      const o = st.nations[oid];
      if ((nation.rel[oid] || 0) < 0) threat = Math.max(threat, power(sim, o) / Math.max(1, power(sim, nation)));
    }
    if (threat > 1.3) {
      let best = null, bs = 20;
      const pool = new Set();
      for (const oid of nbrs) { const on = sim.nbrCache.get(oid) || neighborNations(sim, st.nations[oid]); for (const x of on) pool.add(x); pool.add(oid); }
      for (const cid of pool) {
        if (cid === nation.id || nation.allies.includes(cid)) continue;
        const c = st.nations[cid];
        if (!c || !c.alive || c.overlord >= 0 || c.allies.length >= 3 || atWarWith(sim, nation, c)) continue;
        const op = (nation.rel[cid] || 0) + (c.rel[nation.id] || 0);
        if (op > bs) { bs = op; best = c; }
      }
      if (best) {
        if (!nation.allies.includes(best.id)) nation.allies.push(best.id);
        if (!best.allies.includes(nation.id)) best.allies.push(nation.id);
        bumpOpinion(nation, best, 20); bumpOpinion(best, nation, 20);
        if (nation.provs.length + best.provs.length >= 12) logEvent(sim, 'politics', 2, `${L.nt(nation)} and ${L.nt(best)} formed a defensive alliance.`, { nations: [nation.id, best.id], loc: nation.capital });
      }
    }
  }
  // vassals: seek independence or get annexed
  if (nation.overlord >= 0) {
    const ol = st.nations[nation.overlord];
    if (!ol || !ol.alive) nation.overlord = -1;
    else if (power(sim, nation) > power(sim, ol) * 0.75 && !ol.wars.length && rng.chance(0.15)) {
      ol.vassals = ol.vassals.filter((x) => x !== nation.id);
      nation.overlord = -1;
      declareWar(sim, nation, ol, 'independence', -1);
      return;
    } else if (nation.culture === ol.culture && (nation.rel[ol.id] || 0) > 30 && rng.chance(0.03)) {
      logEvent(sim, 'politics', 3, `${L.nt(ol)} peacefully absorbed its vassal ${L.nt(nation)}.`, { nations: [nation.id, ol.id], loc: nation.capital });
      nation._deathReason = 'union'; nation._killer = ol.id;
      for (const p of nation.provs.slice()) setOwner(sim, p, ol.id);
      return;
    }
    return; // vassals don't start wars
  }
  maybeDeclareWar(sim, nation, nbrs);
}

function maybeDeclareWar(sim, nation, nbrs) {
  const st = sim.state;
  const rng = sim.rng;
  if (nation.wars.length || nation.warExh > 35 || nation.stability < 22) return;
  const yearsSince = (st.tick - nation.lastWar) / TICKS_PER_YEAR;
  if (yearsSince < 8) return;
  const ruler = st.people[nation.ruler];
  const g = GOVS[nation.gov] || GOVS.kingdom;
  const cul = st.cultures[nation.culture];
  let aggr = traitMult(ruler, 'aggr') * g.aggr * (cul && cul.martial ? 1.25 : 1);
  if (sim.worldEra >= 9) aggr *= 0.7; // a more interconnected world fights a little less
  const myPow = power(sim, nation) + nation.allies.reduce((s, a) => s + 0.4 * power(sim, st.nations[a]), 0);
  // candidate targets: land neighbours + reachable overseas nations
  const cands = new Set(nbrs);
  const naval = nation.mods ? nation.mods.naval : 0;
  if (naval >= 20) {
    for (const p of nation.provs) {
      for (const sl of sim.world.provinces[p].seaLinks) {
        if (sl.d > naval * 0.7) break;
        const o = st.provinces[sl.to].owner;
        if (o >= 0 && o !== nation.id) cands.add(o);
      }
    }
  }
  let best = null, bestScore = 0, bestCb = 'conquest', bestGoal = -1;
  const missing = missingStrategic(nation);
  const border = new Set();
  for (const p of nation.provs) for (const nb of sim.world.provinces[p].nbrs) if (st.provinces[nb].owner !== nation.id) border.add(nb);
  for (const oid of cands) {
    const o = st.nations[oid];
    if (!o || !o.alive || nation.truce[oid] || nation.allies.includes(oid) || o.overlord === nation.id || nation.vassals.includes(oid)) continue;
    const theirPow = power(sim, o) + o.allies.reduce((s, a) => s + 0.6 * power(sim, st.nations[a]), 0) + o.vassals.reduce((s, a) => s + 0.8 * power(sim, st.nations[a]), 0);
    const ratio = myPow / Math.max(1, theirPow);
    const op = nation.rel[oid] || 0;
    if (ratio < 1.15 && !(op < -80 && ratio > 0.85)) continue; // hated rivals fight even as equals
    let desire = 1;
    // nuclear deterrence
    if (nation.mods && nation.mods.unlocks.nukes && o.mods && o.mods.unlocks.nukes) desire *= 0.25;
    desire *= op < -50 ? 1.8 : op < 0 ? 1.3 : op > 50 ? 0.3 : 0.8;
    let cb = 'conquest', goal = -1, gScore = 0, resGoal = -1;
    // claims: provinces of our culture or formerly ours
    for (const p of o.provs) {
      const pr = st.provinces[p];
      const adjacent = border.has(p);
      let s = (adjacent ? 2 : 0.3) * Math.sqrt(pr.pop / 1e4 + 1);
      if (pr.culture === nation.culture) s *= 2.2;
      // provinces holding a resource this age demands and we lack
      if (missing.length && missing.some((r) => sim.world.provinces[p].resources.includes(r.key))) { s *= 2; resGoal = resGoal < 0 ? p : resGoal; }
      if (pr.prevOwner === nation.id) s *= 2.5;
      if (s > gScore) { gScore = s; goal = p; }
    }
    if (goal >= 0 && (st.provinces[goal].culture === nation.culture || st.provinces[goal].prevOwner === nation.id)) { cb = 'reconquest'; desire *= 1.5; }
    else if (resGoal >= 0 && nation.era >= 5) { cb = 'resources'; goal = resGoal; desire *= 1.35; }
    const zeal = traitMult(ruler, 'zeal');
    const relA = st.religions[nation.religion], relB = st.religions[o.religion];
    if (o.religion !== nation.religion && relA && relA.type !== 'folk' && zeal > 1.2 && sim.worldEra <= 5 && rng.chance(0.5)) { cb = 'holy'; desire *= 1.4; }
    if (nation.gov === 'horde') cb = 'horde';
    // colonial wars against far less advanced peoples across the sea
    if (cb === 'conquest' && nation.era >= 4 && o.era <= nation.era - 2 && !nbrs.has(o.id) && sim.continentOf && sim.continentOf[o.capital] !== sim.continentOf[nation.capital]) { cb = 'colonial'; desire *= 1.5; }
    const score = desire * Math.min(3, Math.max(0.15, ratio - 0.9)) * (1 + gScore / 20);
    if (score > bestScore) { bestScore = score; best = o; bestCb = cb; bestGoal = goal; }
  }
  if (!best) return;
  const p = 0.009 * aggr * Math.min(2.5, bestScore) * (nation.gov === 'horde' ? 2.5 : 1);
  if (rng.chance(p)) declareWar(sim, nation, best, bestCb, bestGoal);
}

// ---------------------------------------------------------------------------------------
/** Restless provinces rise up as a new nation and fight their former master. */
export function startRevolt(sim, nation, provIds, type) {
  const st = sim.state;
  const rng = sim.rng;
  const capital = provIds.reduce((a, b) => (st.provinces[a].pop > st.provinces[b].pop ? a : b));
  const pr = st.provinces[capital];
  const rebels = createNation(sim, {
    capital, provs: provIds, culture: pr.culture, religion: pr.religion,
    gov: govForNewState(sim, provIds.length, nation.era, true), techs: nation.techs, parent: nation.id,
  });
  inheritTechs(sim, rebels, nation, 0.95);
  rebels.army = provIds.reduce((s, p) => s + st.provinces[p].pop, 0) * 0.03;
  rebels.stability = 60;
  for (const p of provIds) { st.provinces[p].unrest = 10; st.provinces[p].prevOwner = nation.id; }
  const leader = st.people[rebels.ruler];
  if (leader) { addDeed(sim, leader, `Led the rising of ${L.v(pr)} against ${L.nt(nation)}.`); leader.fame += 4; }
  logEvent(sim, 'politics', provIds.length >= 4 ? 4 : 3, vary(sim, [
    `${L.v(pr)} rose in rebellion against ${L.nt(nation)}! ${L.p(leader)} proclaimed ${L.nt(rebels)}.`,
    `The people of ${L.v(pr)} threw off the rule of ${L.nt(nation)}: ${L.p(leader)} proclaimed ${L.nt(rebels)}.`,
    `Rebellion! ${L.p(leader)} raised the banner of revolt in ${L.v(pr)} and declared ${L.nt(rebels)}, free of ${L.nt(nation)}.`,
  ]), { nations: [nation.id, rebels.id], loc: capital, k: 'nation_new' });
  declareWar(sim, rebels, nation, type, -1);
}

/** A disputed succession splits the realm between loyalists and a pretender. */
export function startSuccessionWar(sim, nation) {
  const st = sim.state;
  const rng = sim.rng;
  if (nation.provs.length < 4) return;
  // pretender holds the provinces far from the capital
  const sorted = nation.provs.filter((p) => p !== nation.capital).sort((a, b) => {
    const A = sim.world.provinces[a], B = sim.world.provinces[b], C = sim.world.provinces[nation.capital];
    return Math.hypot(B.cx - C.cx, B.cy - C.cy) - Math.hypot(A.cx - C.cx, A.cy - C.cy);
  });
  const take = sorted.slice(0, Math.max(1, Math.floor(nation.provs.length * rng.range(0.3, 0.5))));
  const capital = take[0];
  const dyn = createDynasty(sim, nation.culture, null);
  const age = rng.int(20, 50);
  const pretender = createPerson(sim, {
    nation: -1, culture: nation.culture, religion: nation.religion, dynasty: dyn.id,
    born: st.tick - age * TICKS_PER_YEAR, role: 'ruler', gender: rng.chance(0.75) ? 'm' : 'f', birthplace: capital,
  });
  dyn.founder = pretender.id;
  const reb = createNation(sim, {
    capital, provs: take, culture: nation.culture, religion: nation.religion, gov: nation.gov,
    techs: nation.techs, parent: nation.id, ruler: pretender,
  });
  inheritTechs(sim, reb, nation, 1);
  reb.army = nation.army * 0.45;
  nation.army *= 0.6;
  logEvent(sim, 'war', 4, `The succession of ${L.nt(nation)} was disputed: ${L.p(pretender)} of ${L.y(dyn)} claimed the throne and seized ${take.length === 1 ? L.v(st.provinces[take[0]]) : `${take.length} provinces`}.`, { nations: [nation.id, reb.id], loc: capital });
  declareWar(sim, reb, nation, 'succession', nation.capital);
}

export { sidePower, sideOf };

function resWord(sim, nation, prov) {
  const res = sim.world.provinces[prov].resources;
  for (const r of missingStrategic(nation)) if (res.includes(r.key)) return r.name;
  return 'riches';
}
