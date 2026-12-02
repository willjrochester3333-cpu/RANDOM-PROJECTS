// Religion, culture, great people and wonders.
import { newId, L, logEvent, TICKS_PER_YEAR, yearOf } from './core.js';
import { createPerson, addDeed, traitMult, hasTrait } from './people.js';
import { organizedReligionName, schismName, wonderName, makeWord, adjective } from './naming.js';
import { mutateLanguage, personName } from '../lang/language.js';
import { cultureNames } from './naming.js';
import { clamp, hsl2rgb } from '../core/util.js';
import { learnTech } from './tech.js';
import { ERAS } from './data.js';

const REL_STRENGTH = { folk: 0.35, polytheist: 0.65, monotheist: 1.0, dualist: 0.95, philosophy: 0.8, mystic: 0.75 };
const TENETS = ['proselytizing', 'pacifist', 'militant', 'ascetic', 'mercantile', 'scholarly', 'tolerant', 'monastic', 'apocalyptic'];
export const TENET_TEXT = {
  proselytizing: 'sends missionaries to every land', pacifist: 'abhors bloodshed', militant: 'blesses holy war',
  ascetic: 'prizes poverty and fasting', mercantile: 'sanctifies honest trade', scholarly: 'reveres learning',
  tolerant: 'welcomes other faiths', monastic: 'founds great monasteries', apocalyptic: 'awaits the end of days',
};

export function religionStrength(rel) {
  if (!rel) return 0.3;
  let s = REL_STRENGTH[rel.type] || 0.6;
  if (rel.tenets.includes('proselytizing')) s *= 1.4;
  if (rel.tenets.includes('tolerant')) s *= 0.85;
  return s;
}

export function yearlyReligion(sim) {
  const st = sim.state;
  const rng = sim.rng;
  const W = sim.world.provinces;
  const secular = clamp((sim.worldEra - 5) * 0.18, 0, 0.85);
  const pressure = new Map();
  for (const pr of st.provinces) {
    if (pr.pop < 200) continue;
    pressure.clear();
    const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
    for (const nb of W[pr.id].nbrs) {
      const q = st.provinces[nb];
      if (q.religion === pr.religion || q.pop < 200) continue;
      const qo = q.owner >= 0 ? st.nations[q.owner] : null;
      const w = religionStrength(st.religions[q.religion]) * 0.45 * (qo && qo.religion === q.religion ? 1.3 : 1) * Math.min(2, Math.sqrt(q.pop / Math.max(1, pr.pop)));
      pressure.set(q.religion, (pressure.get(q.religion) || 0) + w);
    }
    const tl = sim.tradeLinks[pr.id];
    if (tl) for (const t of tl) {
      const q = st.provinces[t];
      if (q.religion !== pr.religion) pressure.set(q.religion, (pressure.get(q.religion) || 0) + religionStrength(st.religions[q.religion]) * 0.3);
    }
    if (owner && owner.religion !== pr.religion) {
      const ruler = st.people[owner.ruler];
      const z = ruler ? traitMult(ruler, 'zeal') : 1;
      pressure.set(owner.religion, (pressure.get(owner.religion) || 0) + 1.4 * religionStrength(st.religions[owner.religion]) * z);
    }
    let best = -1, bv = 0;
    for (const [r, v] of pressure) if (v > bv) { bv = v; best = r; }
    if (best < 0) { pr.convP = Math.max(0, (pr.convP || 0) - 0.02); continue; }
    const myRel = st.religions[pr.religion];
    let resist = religionStrength(myRel) * (owner && owner.religion === pr.religion ? 2 : 1);
    if (myRel && st.provinces[myRel.holy] === pr) resist *= 3;
    if (pr.convTo !== best) { pr.convTo = best; pr.convP = 0; }
    pr.convP += 0.045 * (bv / (bv + resist)) * (1 - secular);
    if (pr.convP >= 1) {
      const old = st.religions[pr.religion];
      pr.religion = best;
      pr.convP = 0;
      pr.convTo = -1;
      const rel = st.religions[best];
      if (owner && owner.capital === pr.id && rel) {
        const capRef = owner.name.includes(pr.name) ? `${L.v(pr)}, the capital,` : `${L.v(pr)}, capital of ${L.nt(owner)},`;
        logEvent(sim, 'religion', 2, `${capRef} turned from ${L.r(old)} to ${L.r(rel)}.`, { nations: [owner.id], loc: pr.id });
      }
    }
  }
  // nations follow the faith of their people
  for (const id of sim.aliveNations()) {
    const n = st.nations[id];
    if (!n.provs.length || rng.chance(0.5)) continue;
    const tally = new Map();
    let tot = 0;
    for (const p of n.provs) { const pr = st.provinces[p]; tally.set(pr.religion, (tally.get(pr.religion) || 0) + pr.pop); tot += pr.pop; }
    let best = -1, bv = 0;
    for (const [r, v] of tally) if (v > bv) { bv = v; best = r; }
    const capRel = st.provinces[n.capital].religion;
    if (best !== n.religion && (bv / tot > 0.55 || (capRel === best && bv / tot > 0.4)) && rng.chance(0.35)) {
      const old = st.religions[n.religion], rel = st.religions[best];
      n.religion = best;
      const ruler = st.people[n.ruler];
      if (ruler) { ruler.religion = best; addDeed(sim, ruler, `Converted to ${L.r(rel)}.`); }
      logEvent(sim, 'religion', n.provs.length >= 8 ? 3 : 2, `${L.p(ruler)} of ${L.nt(n)} abandoned ${L.r(old)} and embraced ${L.r(rel)}.`, { nations: [n.id], loc: n.capital });
    }
  }
  // dead religions
  if (st.tick % (TICKS_PER_YEAR * 10) === 0) {
    const count = new Map();
    for (const pr of st.provinces) count.set(pr.religion, (count.get(pr.religion) || 0) + 1);
    for (const id in st.religions) {
      const r = st.religions[id];
      if (r.alive && !count.has(r.id) && !Object.values(st.nations).some((n) => n.alive && n.religion === r.id)) {
        r.alive = false; r.extinct = st.tick;
        if (r.type !== 'folk') logEvent(sim, 'religion', 3, `The last followers of ${L.r(r)} vanished; the faith passed into history.`, {});
      }
    }
  }
}

export function maybeFoundReligion(sim, forcedProv = -1, divine = false) {
  const st = sim.state;
  const rng = sim.rng;
  const era = sim.worldEra;
  const p = era <= 3 ? 0.012 : era <= 5 ? 0.005 : 0.0015;
  if (forcedProv < 0 && !rng.chance(p)) return null;
  const pr = forcedProv >= 0 ? st.provinces[forcedProv] : rng.weighted(st.provinces, (q) => {
    const rel = st.religions[q.religion];
    return q.pop * (q.urb + 0.02) * (rel && (rel.type === 'folk' || rel.type === 'polytheist') ? 2 : 0.6) * (1 + q.unrest / 30) * (q.owner >= 0 ? 1 : 0.2);
  });
  if (!pr || pr.pop < 5000) return null;
  const cul = st.cultures[pr.culture];
  const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
  const type = rng.weighted(['monotheist', 'dualist', 'philosophy', 'mystic', 'polytheist'], [0.38, 0.14, 0.2 + (era >= 4 ? 0.2 : 0), 0.13, era <= 1 ? 0.2 : 0.06]);
  const age = rng.int(30, 55);
  const prophet = createPerson(sim, {
    nation: owner ? owner.id : -1, culture: pr.culture, religion: -1, born: st.tick - age * TICKS_PER_YEAR,
    role: 'great', great: 'prophet', traits: ['pious', rng.pick(['charismatic', 'wise', 'zealot'])], birthplace: pr.id, fame: 15,
  });
  const nm = organizedReligionName(rng, cul.lang, type, prophet.name);
  const tenets = [];
  const clash = (a, b) => (a === 'pacifist' && (b === 'militant' || b === 'apocalyptic')) || (b === 'pacifist' && (a === 'militant' || a === 'apocalyptic')) || (a === 'ascetic' && b === 'mercantile') || (a === 'mercantile' && b === 'ascetic');
  while (tenets.length < 2) { const t = rng.pick(TENETS); if (!tenets.includes(t) && !tenets.some((x) => clash(x, t))) tenets.push(t); }
  const old = st.religions[pr.religion];
  const rel = {
    id: newId(st, 'religion'),
    name: nm.name,
    deity: nm.deity,
    type,
    tenets,
    color: hsl2rgb(rng.range(0, 360), rng.range(0.45, 0.7), rng.range(0.45, 0.6)),
    parent: null,
    founder: prophet.id,
    founded: st.tick,
    holy: pr.id,
    alive: true,
    extinct: null,
    culture: pr.culture,
  };
  st.religions[rel.id] = rel;
  prophet.religion = rel.id;
  pr.religion = rel.id;
  pr.holy = rel.id;
  for (const nb of sim.world.provinces[pr.id].nbrs) { const q = st.provinces[nb]; q.convTo = rel.id; q.convP = Math.max(q.convP || 0, 0.5); }
  addDeed(sim, prophet, `Founded ${L.r(rel)} at ${L.v(pr)}.`);
  const typeText = { monotheist: 'worship of a single god', dualist: 'eternal struggle of light and darkness', philosophy: 'path of reason and right conduct', mystic: 'inner journey to the divine', polytheist: 'renewed worship of the old gods' }[type];
  let text = `${divine ? 'Touched by a vision from on high, ' : ''}the prophet ${L.pn(prophet)} began preaching at ${L.v(pr)}: ${L.r(rel)} was born, a faith of the ${typeText} that ${TENET_TEXT[tenets[0]]} and ${TENET_TEXT[tenets[1]]}.`;
  if (owner) {
    const ruler = st.people[owner.ruler];
    if (ruler && (hasTrait(ruler, 'pious') || hasTrait(ruler, 'zealot') || rng.chance(0.3))) {
      owner.religion = rel.id;
      ruler.religion = rel.id;
      text += ` ${L.p(ruler)} of ${L.nt(owner)} converted and made it the state faith.`;
      if (rng.chance(0.15) && owner.gov !== 'theocracy' && owner.provs.length <= 12) {
        owner.gov = 'theocracy';
        sim.nameVersion++;
      }
    }
  }
  logEvent(sim, 'religion', 4, text, { nations: owner ? [owner.id] : [], loc: pr.id });
  return rel;
}

export function maybeSchism(sim) {
  const st = sim.state;
  const rng = sim.rng;
  if (!rng.chance(0.06)) return;
  const counts = new Map();
  for (const pr of st.provinces) counts.set(pr.religion, (counts.get(pr.religion) || 0) + 1);
  const cands = Object.values(st.religions).filter((r) => r.alive && r.type !== 'folk' && (counts.get(r.id) || 0) >= 14 && st.tick - r.founded > 180 * TICKS_PER_YEAR);
  if (!cands.length) return;
  const rel = rng.pick(cands);
  if (!rng.chance(0.08 * Math.min(3, (counts.get(rel.id) || 0) / 14))) return;
  // the breakaway: a big nation of this faith that does not hold the holy site
  const nats = sim.aliveNations().map((id) => st.nations[id]).filter((n) => n.religion === rel.id && st.provinces[rel.holy].owner !== n.id && n.provs.length >= 3);
  if (!nats.length) return;
  const n = rng.weighted(nats, (x) => x.provs.length);
  const cul = st.cultures[n.culture];
  const age = rng.int(30, 60);
  const reformer = createPerson(sim, {
    nation: n.id, culture: n.culture, religion: rel.id, born: st.tick - age * TICKS_PER_YEAR,
    role: 'great', great: 'reformer', traits: ['pious', rng.pick(['zealot', 'wise', 'charismatic'])], birthplace: n.capital, fame: 10,
  });
  const branch = {
    id: newId(st, 'religion'),
    name: schismName(rng, rel.name, reformer.name),
    deity: rel.deity,
    type: rel.type,
    tenets: rel.tenets.slice(),
    color: rel.color.map((c) => clamp(c + rng.int(-60, 60), 20, 235)),
    parent: rel.id,
    founder: reformer.id,
    founded: st.tick,
    holy: n.capital,
    alive: true,
    extinct: null,
    culture: n.culture,
  };
  if (rng.chance(0.6)) {
    const k = rng.int(0, branch.tenets.length - 1);
    const other = branch.tenets[1 - k];
    const opts = TENETS.filter((t) => !branch.tenets.includes(t) && !(other === 'pacifist' && (t === 'militant' || t === 'apocalyptic')) && !(t === 'pacifist' && (other === 'militant' || other === 'apocalyptic')));
    if (opts.length) branch.tenets[k] = rng.pick(opts);
  }
  st.religions[branch.id] = branch;
  reformer.religion = branch.id;
  let converted = 0;
  for (const p of n.provs) {
    const pr = st.provinces[p];
    if (pr.religion === rel.id && rng.chance(0.85)) { pr.religion = branch.id; converted++; }
  }
  n.religion = branch.id;
  addDeed(sim, reformer, `Led the schism that founded ${L.r(branch)}.`);
  logEvent(sim, 'religion', 4, `Schism! ${L.pn(reformer)} denounced the corruption of ${L.r(rel)}; ${L.nt(n)} broke away to found ${L.r(branch)}.`, { nations: [n.id], loc: n.capital });
}

// ---------------------------------------------------------------------------------------
export function yearlyCulture(sim) {
  const st = sim.state;
  const rng = sim.rng;
  const W = sim.world.provinces;
  for (const pr of st.provinces) {
    if (pr.pop < 100) continue;
    let target = -1, rate = 0;
    const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
    if (owner && owner.culture !== pr.culture) {
      target = owner.culture;
      rate = 0.006 * (pr.religion === owner.religion ? 1.5 : 0.6) * (1 + Math.min(1, pr.dev / 10)) * (1 + sim.worldEra * 0.08);
    } else if (!owner) {
      // tribal lands drift towards bigger neighbours
      let best = -1, bp = pr.pop * 1.5;
      for (const nb of W[pr.id].nbrs) { const q = st.provinces[nb]; if (q.culture !== pr.culture && q.pop > bp) { bp = q.pop; best = q.culture; } }
      if (best >= 0) { target = best; rate = 0.003; }
    }
    if (target < 0) { pr.assimP = 0; continue; }
    if (pr.assimTo !== target) { pr.assimTo = target; pr.assimP = 0; }
    pr.assimP += rate;
    if (pr.assimP >= 1) {
      pr.culture = target;
      pr.assimP = 0;
      pr.assimTo = -1;
    }
  }
  // divergence: big, scattered cultures split
  if (rng.chance(0.12)) {
    const counts = new Map();
    for (const pr of st.provinces) if (pr.pop > 1000) counts.set(pr.culture, (counts.get(pr.culture) || 0) + 1);
    const cands = [...counts.entries()].filter(([c, k]) => k >= 12).map(([c]) => st.cultures[c]).filter((c) => c && st.tick - c.born > 300 * TICKS_PER_YEAR);
    if (cands.length && rng.chance(sim.worldEra >= 7 ? 0.06 : 0.25)) splitCulture(sim, rng.pick(cands));
  }
}

function splitCulture(sim, cul) {
  const st = sim.state;
  const rng = sim.rng;
  // pick a nation whose people are of this culture but which is not the "core" (largest) one
  const nats = sim.aliveNations().map((id) => st.nations[id]).filter((n) => n.culture === cul.id);
  let provs;
  let nation = null;
  if (nats.length >= 2) {
    nats.sort((a, b) => b.provs.length - a.provs.length);
    nation = rng.pick(nats.slice(1));
    provs = nation.provs.filter((p) => st.provinces[p].culture === cul.id);
  } else {
    // geographic split: the provinces farthest from the culture's centre
    const list = st.provinces.filter((p) => p.culture === cul.id);
    const W = sim.world.provinces;
    const cx = list.reduce((s, p) => s + W[p.id].cx, 0) / list.length, cy = list.reduce((s, p) => s + W[p.id].cy, 0) / list.length;
    list.sort((a, b) => Math.hypot(W[b.id].cx - cx, W[b.id].cy - cy) - Math.hypot(W[a.id].cx - cx, W[a.id].cy - cy));
    provs = list.slice(0, Math.floor(list.length * 0.35)).map((p) => p.id);
  }
  if (!provs || provs.length < 3) return;
  const lang = mutateLanguage(cul.lang, rng);
  const nm = cultureNames(rng, lang);
  const nc = {
    id: newId(st, 'culture'),
    name: nm.name, adj: nm.adj, root: nm.root,
    lang,
    color: cul.color.map((c) => clamp(c + rng.int(-50, 50), 25, 230)),
    parent: cul.id,
    born: st.tick,
    martial: rng.chance(0.5) ? cul.martial : rng.chance(0.3),
    seafaring: cul.seafaring,
    succLaw: rng.chance(0.7) ? cul.succLaw : rng.pick(['agnatic', 'cognatic', 'absolute']),
    alive: true,
  };
  st.cultures[nc.id] = nc;
  for (const p of provs) st.provinces[p].culture = nc.id;
  if (nation) nation.culture = nc.id;
  logEvent(sim, 'culture', 3, `Over the centuries the ${L.ca(cul)} speech of ${nation ? L.nt(nation) : 'the far provinces'} drifted apart: a new people, the ${L.c(nc)}, had emerged.`, { nations: nation ? [nation.id] : [], loc: provs[0] });
}

// ---------------------------------------------------------------------------------------
const WORK_FORMS = [
  (a, b) => `The Song of ${a}`, (a, b) => `The Lament for ${b}`, (a, b) => `Chronicles of ${b}`, (a, b) => `On the Nature of Things`,
  (a, b) => `The ${a}iad`, (a, b) => `Meditations`, (a, b) => `The Book of ${a}`, (a, b) => `Dialogues on Justice`, (a, b) => `The Garden of ${b}`,
  (a, b) => `A Treatise on the Stars`, (a, b) => `The Wanderings of ${a}`, (a, b) => `Hymns to ${a}`, (a, b) => `The Fall of ${b}`,
];
const TEACHINGS = [
  'that all things are made of four elements', 'that the soul is immortal', 'that virtue alone brings happiness', 'that the world is round',
  'that rulers must serve their people', 'that nothing can be known for certain', 'that numbers are the root of all things',
  'that the stars move in perfect circles', 'that pleasure is the highest good', 'that all men are brothers', 'that change is the only constant',
  'that the earth circles the sun', 'that reason must govern faith', 'that the state is a contract among citizens',
];

export function yearlyGreatPeople(sim, nation) {
  const st = sim.state;
  const rng = sim.rng;
  if (!nation.alive || !nation.provs.length) return;
  let urban = 0;
  for (const p of nation.provs) urban += st.provinces[p].pop * st.provinces[p].urb;
  const p = 0.006 * Math.sqrt(urban / 1e5) * (nation.golden > st.tick ? 2.2 : 1) * (0.5 + nation.stability / 100);
  const ruler = st.people[nation.ruler];
  // wonders
  const cap = st.provinces[nation.capital];
  if (nation.treasury > 120 + nation.era * 80 && nation.stability > 55 && nation.provs.length >= 4 && rng.chance(0.0035 * (hasTrait(ruler, 'builder') ? 3 : 1) * (nation.golden > st.tick ? 2 : 1))) {
    buildWonder(sim, nation, cap, ruler);
  }
  if (!rng.chance(Math.min(0.5, p))) return;
  const era = nation.era;
  const kinds = era <= 0 ? ['artist', 'architect', 'scholar'] : era <= 3 ? ['philosopher', 'artist', 'architect', 'scholar', 'scholar'] : era <= 5 ? ['scholar', 'artist', 'explorer', 'philosopher', 'architect'] : ['inventor', 'artist', 'scholar', 'reformer'];
  const kind = rng.pick(kinds);
  const age = rng.int(25, 55);
  const birth = rng.pick(nation.provs);
  const per = createPerson(sim, {
    nation: nation.id, culture: nation.culture, religion: nation.religion, born: st.tick - age * TICKS_PER_YEAR,
    role: 'great', great: kind, traits: [rng.pick(['wise', 'genius', 'diligent', 'charismatic', 'ambitious'])], birthplace: birth, fame: 8,
  });
  const city = st.provinces[birth];
  const workTitle = rng.pick(WORK_FORMS)(per.name, city.name);
  let text = '';
  if (kind === 'philosopher') {
    const t = rng.pick(TEACHINGS);
    text = `The philosopher ${L.pn(per)} of ${L.v(city)} taught ${t}.`;
    nation.research += 30 * (1 + era);
    addDeed(sim, per, `Taught ${t}.`);
  } else if (kind === 'artist') {
    const art = era >= 6 ? rng.pick(['novel', 'symphony', 'painting', 'film']) : rng.pick(['epic poem', 'great painting', 'tragedy', 'hymn cycle', 'sculpture']);
    text = `${L.pn(per)} of ${L.nt(nation)} created the ${art} "${workTitle}", celebrated for generations.`;
    nation.prestige += 5;
    nation.stability = clamp(nation.stability + 2, 0, 100);
    addDeed(sim, per, `Created the ${art} "${workTitle}".`);
  } else if (kind === 'scholar' || kind === 'inventor') {
    nation.research += 60 * Math.pow(1.8, era);
    text = `The ${kind} ${L.pn(per)} of ${L.nt(nation)} made remarkable discoveries${rng.chance(0.4) ? ` and wrote "${workTitle}"` : ''}.`;
    addDeed(sim, per, `Made remarkable discoveries in ${L.nt(nation)}.`);
  } else if (kind === 'architect') {
    if (nation.treasury > 80 + nation.era * 60 && rng.chance(0.3)) { buildWonder(sim, nation, cap, ruler, per); return; }
    text = `The architect ${L.pn(per)} rebuilt ${L.v(cap)} in stone and marble.`;
    cap.dev += 1;
  } else if (kind === 'explorer') {
    const ocean = sim.world.provinces[nation.capital].coastal || nation.provs.some((q) => sim.world.provinces[q].coastal);
    text = ocean ? `The explorer ${L.pn(per)} sailed from ${L.nt(nation)} beyond the edge of the known world and returned with tales of distant lands.` : `The traveller ${L.pn(per)} of ${L.nt(nation)} journeyed across distant lands and wrote "${workTitle}".`;
    if (nation.mods) nation.mods.naval += 10;
    addDeed(sim, per, ocean ? 'Explored distant seas.' : 'Travelled to distant lands.');
  } else if (kind === 'reformer') {
    text = `The reformer ${L.pn(per)} transformed the government of ${L.nt(nation)}.`;
    nation.stability = clamp(nation.stability + 8, 0, 100);
    addDeed(sim, per, `Reformed the government of ${L.nt(nation)}.`);
  }
  if (text) logEvent(sim, 'people', 2, text, { nations: [nation.id], loc: birth });
}

export function buildWonder(sim, nation, pr, ruler, architect) {
  const st = sim.state;
  const rng = sim.rng;
  const rel = st.religions[nation.religion];
  const nm = wonderName(rng, nation.era, pr.name, ruler ? ruler.name : nation.root, rel ? rel.deity : pr.name);
  if (Object.values(st.wonders).some((w) => w.name === nm.name && !w.destroyed)) return null;
  const w = { id: newId(st, 'wonder'), name: nm.name, kind: nm.kind, prov: pr.id, nation: nation.id, built: st.tick, by: (architect || ruler || {}).id ?? null, destroyed: null, era: nation.era };
  st.wonders[w.id] = w;
  pr.wonders = pr.wonders || [];
  pr.wonders.push(w.id);
  nation.treasury -= 30 + nation.era * 30;
  nation.prestige += 15;
  if (ruler) { addDeed(sim, ruler, `Built the ${w.name}.`); ruler.fame += 5; }
  if (architect) { addDeed(sim, architect, `Designed the ${w.name}.`); architect.fame += 5; }
  logEvent(sim, 'culture', 3, `${architect ? `The architect ${L.pn(architect)} completed` : `${L.p(ruler)} of ${L.nt(nation)} completed`} the ${w.name}, a wonder of the age.`, { nations: [nation.id], loc: pr.id });
  return w;
}
