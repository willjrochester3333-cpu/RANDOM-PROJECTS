// Notable people: rulers and their families, generals and great figures.
import { newId, L, logEvent, yearOf, fullName, rulerTitle, TICKS_PER_YEAR, vary } from './core.js';
import { TRAITS, TRAIT_KEYS, GOVS } from './data.js';
import { personName, familyName } from './naming.js';
import { clamp, roman } from '../core/util.js';

export const ageOf = (sim, per) => Math.floor((sim.state.tick - per.born) / TICKS_PER_YEAR);

export function createDynasty(sim, cultureId, nationId) {
  const st = sim.state;
  const cul = st.cultures[cultureId];
  const dyn = {
    id: newId(st, 'dynasty'),
    name: familyName(cul.lang, sim.rng),
    culture: cultureId,
    founded: st.tick,
    founder: null,
    rulers: [],
    nations: nationId != null ? [nationId] : [],
    extinct: null,
    prestige: 0,
  };
  st.dynasties[dyn.id] = dyn;
  return dyn;
}

function rollTraits(rng, n) {
  const out = [];
  let guard = 0;
  while (out.length < n && guard++ < 30) {
    const k = rng.pick(TRAIT_KEYS);
    const t = TRAITS[k];
    if (out.includes(k)) continue;
    if (t.opp && out.includes(t.opp)) continue;
    if (t.rare && !rng.chance(0.25)) continue;
    out.push(k);
  }
  return out;
}

export function createPerson(sim, o) {
  const st = sim.state;
  const rng = sim.rng;
  const cul = st.cultures[o.culture] || Object.values(st.cultures)[0];
  const gender = o.gender || (rng.chance(0.5) ? 'm' : 'f');
  const dyn = o.dynasty ? st.dynasties[o.dynasty] : null;
  const per = {
    id: newId(st, 'person'),
    name: o.name || personName(cul.lang, rng, gender),
    sur: dyn ? dyn.name : o.sur || familyName(cul.lang, rng),
    gender,
    born: o.born ?? st.tick,
    died: null,
    cause: null,
    nation: o.nation ?? -1,
    culture: cul.id,
    religion: o.religion ?? -1,
    dynasty: dyn ? dyn.id : null,
    father: o.father ?? null,
    mother: o.mother ?? null,
    spouse: null,
    children: [],
    role: o.role || 'noble',
    great: o.great || null,
    title: '',
    titles: [],
    regnal: 0,
    epithet: '',
    traits: o.traits || rollTraits(rng, rng.int(1, 3)),
    mil: rng.int(0, 10), dip: rng.int(0, 10), adm: rng.int(0, 10), lrn: rng.int(0, 10),
    deeds: [],
    fame: o.fame || 0,
    birthplace: o.birthplace ?? -1,
    wins: 0, losses: 0,
  };
  for (const tk of per.traits) {
    const t = TRAITS[tk];
    if (t.mil) per.mil = clamp(per.mil + t.mil, 0, 12);
    if (t.adm) per.adm = clamp(per.adm + t.adm, 0, 12);
    if (t.dip) per.dip = clamp(per.dip + t.dip, 0, 12);
    if (t.lrn) per.lrn = clamp(per.lrn + t.lrn, 0, 12);
  }
  st.people[per.id] = per;
  sim.living.add(per.id);
  return per;
}

export function addDeed(sim, per, text) {
  if (!per) return;
  per.deeds.push(`Year ${yearOf(sim.state.tick)}: ${text}`);
  if (per.deeds.length > 30) per.deeds.splice(0, per.deeds.length - 30);
}

export function hasTrait(per, k) { return per && per.traits.includes(k); }

/** product of a numeric trait field (aggr, zeal, health...) */
export function traitMult(per, field) {
  if (!per) return 1;
  let m = 1;
  for (const k of per.traits) { const v = TRAITS[k][field]; if (typeof v === 'number') m *= v; }
  return m;
}
export function traitSum(per, field) {
  if (!per) return 0;
  let s = 0;
  for (const k of per.traits) { const v = TRAITS[k][field]; if (typeof v === 'number') s += v; }
  return s;
}

// ---- rulers ------------------------------------------------------------------------
export function crown(sim, nation, per, how) {
  const st = sim.state;
  const prev = st.people[nation.ruler];
  nation.ruler = per.id;
  nation.rulerSince = st.tick;
  per.role = 'ruler';
  per.nation = nation.id;
  per.title = rulerTitle(nation, per);
  nation.regnalNames = nation.regnalNames || {};
  const cnt = (nation.regnalNames[per.name] || 0) + 1;
  nation.regnalNames[per.name] = cnt;
  per.regnal = cnt;
  per.titles.push({ t: `${per.title} of ${nation.name}`, nation: nation.id, from: st.tick, to: null });
  if (per.dynasty) {
    const dyn = st.dynasties[per.dynasty];
    if (dyn) {
      dyn.rulers.push(per.id);
      if (!dyn.nations.includes(nation.id)) dyn.nations.push(nation.id);
      if (!dyn.founder) dyn.founder = per.id;
      nation.dynasty = dyn.id;
    }
  } else {
    nation.dynasty = null;
  }
  per.fame += 2;
  if (nation.heir === per.id) nation.heir = null;
  return prev;
}

function epithetFor(sim, per, nation) {
  const rng = sim.rng;
  const reign = per.reignEnd != null ? (per.reignEnd - per.reignStart) / TICKS_PER_YEAR : 0;
  const age = ageOf(sim, per);
  const gained = per.provsGained || 0, lost = per.provsLost || 0;
  if (gained >= 12) return rng.pick(['the Great', 'the Conqueror']);
  if (gained >= 5 && per.wins >= 3) return rng.pick(['the Conqueror', 'the Victorious', 'the Bold']);
  if (lost >= 5) return rng.pick(['the Unready', 'the Unlucky', 'the Lackland']);
  if (reign < 1.5 && per.reignStart != null) return rng.chance(0.5) ? 'the Brief' : '';
  if (age >= 80) return rng.chance(0.5) ? 'the Old' : '';
  if (hasTrait(per, 'cruel') && rng.chance(0.4)) return rng.pick(['the Cruel', 'the Terrible', 'the Bloody']);
  if (hasTrait(per, 'wise') && rng.chance(0.4)) return rng.pick(['the Wise', 'the Learned']);
  if (hasTrait(per, 'pious') && rng.chance(0.35)) return rng.pick(['the Pious', 'the Saint', 'the Devout']);
  if (hasTrait(per, 'just') && rng.chance(0.35)) return 'the Just';
  if (hasTrait(per, 'builder') && rng.chance(0.4)) return 'the Builder';
  if (hasTrait(per, 'kind') && rng.chance(0.3)) return rng.pick(['the Good', 'the Beloved']);
  if (hasTrait(per, 'lazy') && rng.chance(0.25)) return rng.pick(['the Idle', 'the Fat']);
  if (hasTrait(per, 'paranoid') && rng.chance(0.25)) return 'the Mad';
  if (hasTrait(per, 'brave') && rng.chance(0.25)) return rng.pick(['the Lionheart', 'the Brave', 'the Fearless']);
  if (reign > 40 && rng.chance(0.5)) return 'the Long-Reigning';
  return '';
}

export function killPerson(sim, per, cause, opts = {}) {
  if (!per || per.died != null) return;
  const st = sim.state;
  per.died = st.tick;
  per.cause = cause;
  sim.living.delete(per.id);
  if ((per.wins || 0) >= 3 && !opts.silent) starHero(sim, per);
  const nation = st.nations[per.nation];
  if (per.spouse && st.people[per.spouse]) st.people[per.spouse].spouse = null;
  for (const t of per.titles) if (t.to == null) t.to = st.tick;
  if (nation && nation.alive && nation.ruler === per.id) {
    per.reignStart = per.reignStart ?? nation.rulerSince;
    per.reignEnd = st.tick;
    const reign = (st.tick - nation.rulerSince) / TICKS_PER_YEAR;
    per.fame += Math.min(20, reign / 3) + Math.min(10, nation.provs.length / 4);
    if (!per.epithet) per.epithet = epithetFor(sim, per, nation);
    const imp = nation.provs.length >= 12 ? 3 : 2;
    if (reign >= 25 && nation.provs.length >= 15 && !opts.silent) monthHonour(sim, per, nation, reign);
    if (!opts.silent) {
      const causeText = {
        old_age: 'died of old age',
        illness: 'died of illness',
        plague: 'was carried off by plague',
        battle: 'fell in battle',
        assassinated: 'was assassinated',
        executed: 'was executed',
        accident: 'died in an accident',
        childbirth: 'died in childbirth',
        disaster: 'perished in a disaster',
        deposed: 'died in exile',
      }[cause] || 'died';
      const yrs = Math.max(1, Math.round(reign));
      const P = L.p(per), N = L.nt(nation);
      const text = vary(sim, [
        `${P} of ${N} ${causeText} after ${yrs} year${yrs === 1 ? '' : 's'} on the throne.`,
        `${N} mourned ${P}, who ${causeText} after a reign of ${yrs} year${yrs === 1 ? '' : 's'}.`,
        cause === 'old_age' && `${P} of ${N} died peacefully in old age, having ruled for ${yrs} years.`,
        cause === 'battle' && `${P} of ${N} fell in battle at the head of the army.`,
        cause === 'plague' && `Plague struck down ${P} of ${N} after ${yrs} year${yrs === 1 ? '' : 's'} of rule.`,
        cause === 'accident' && `${P} of ${N} died in ${vary(sim, ['a hunting accident', 'a fall from a horse', 'a shipwreck', 'a collapsing bridge'])}.`,
      ]);
      logEvent(sim, 'politics', imp, text, { loc: nation.capital, nations: [nation.id], k: 'ruler_death' });
    }
    if (!opts.noSuccession) succeed(sim, nation, opts);
  } else if (nation && nation.heir === per.id) {
    nation.heir = null;
  }
}

/** a great ruler may have a month of the people's year renamed in their honour */
function monthHonour(sim, per, nation, reign) {
  const st = sim.state;
  const cul = st.cultures[nation.culture];
  if (!cul) return;
  if (!cul.monthHonours) cul.monthHonours = [];
  const last = cul.monthHonours[cul.monthHonours.length - 1];
  if (cul.monthHonours.length >= 2 || (last && (last.nation === nation.id || yearOf(st.tick) - last.y < 400))) return;
  if (!sim.rng.chance(Math.min(0.3, reign / 300 + nation.provs.length / 400))) return;
  cul.monthHonours.push({ id: per.id, name: per.name, y: yearOf(st.tick), nation: nation.id });
  addDeed(sim, per, `A month of the ${L.c(cul)} year was renamed in their honour.`);
  logEvent(sim, 'culture', 2, `The ${L.c(cul)} renamed a month of their year in honour of ${L.p(per)}, who had ruled ${L.nt(nation)} for ${Math.round(reign)} years.`, { nations: [nation.id], loc: nation.capital });
}

/** a people may set a great captain among the stars: a figure of its night sky is named after them */
function starHero(sim, per) {
  const st = sim.state;
  const cul = st.cultures[per.culture];
  if (!cul) return;
  if (!cul.starHeroes) cul.starHeroes = [];
  if (cul.starHeroes.length >= 2 || !sim.rng.chance(Math.min(0.8, 0.25 + per.wins * 0.06))) return;
  cul.starHeroes.push({ id: per.id, name: per.name, y: yearOf(st.tick) });
  per.fame += 3;
  addDeed(sim, per, `Set among the stars: the ${L.c(cul)} named a figure of their night sky the Shield of ${per.name}.`);
  const n = st.nations[per.nation];
  logEvent(sim, 'culture', 2, `The ${L.c(cul)} set ${L.p(per)} among the stars: a figure of their night sky became the Shield of ${per.name}, in memory of ${per.wins} victories.`, { nations: n ? [n.id] : [], loc: n && n.alive ? n.capital : -1 });
}

/** pick the next ruler after the current one died or was removed */
export function succeed(sim, nation, opts = {}) {
  const st = sim.state;
  const rng = sim.rng;
  const old = st.people[nation.ruler];
  const gov = GOVS[nation.gov] || GOVS.kingdom;
  let heir = null;
  let how = 'inherit';
  if (gov.succ === 'hereditary') {
    heir = findHeir(sim, nation, old);
    if (!heir) {
      // succession crisis
      how = 'crisis';
    }
  } else {
    how = gov.succ; // elective, coup, party
  }
  if (how === 'crisis') {
    // a kinsman of the same house reigning elsewhere may inherit: the crowns are joined
    const kin = old && old.dynasty ? sim.aliveNations().map((id) => st.nations[id]).find((o) => o.id !== nation.id && o.dynasty === old.dynasty && o.overlord < 0 && o.provs.length > 0 && !o.wars.some((w) => st.wars[w] && st.wars[w].active && (st.wars[w].att.includes(nation.id) || st.wars[w].def.includes(nation.id)))) : null;
    if (kin && kin.provs.length >= nation.provs.length * 0.8 && nation.overlord < 0 && !nation.vassals.length && rng.chance(0.6)) {
      personalUnion(sim, nation, kin, old);
      return;
    }
    const dyn = old ? st.dynasties[old.dynasty] : null;
    if (dyn && !dynastyHasLiving(sim, dyn)) {
      dyn.extinct = st.tick;
      logEvent(sim, 'politics', nation.provs.length >= 8 ? 3 : 2, `${L.y(dyn)} died out with ${L.p(old)}.`, { nations: [nation.id], loc: nation.capital });
    }
    // chance of a war of succession in larger unstable realms
    if (!opts.noCrisisWar && nation.provs.length >= 6 && nation.stability < 50 && rng.chance(0.3) && sim.startSuccessionWar) {
      const newRuler = newRulerFromNobility(sim, nation, true);
      crown(sim, nation, newRuler, 'crisis');
      nation.legitimacy = 30;
      sim.startSuccessionWar(nation);
      return;
    }
    const newRuler = newRulerFromNobility(sim, nation, true);
    crown(sim, nation, newRuler, 'crisis');
    nation.stability = clamp(nation.stability - 10, 0, 100);
    nation.legitimacy = 40;
    logEvent(sim, 'politics', nation.provs.length >= 8 ? 3 : 2, `With no heir, the nobles of ${L.nt(nation)} raised ${L.p(newRuler)} of ${L.y(st.dynasties[newRuler.dynasty])} to the throne.`, { nations: [nation.id], loc: nation.capital });
    return;
  }
  if (heir) {
    const age = ageOf(sim, heir);
    crown(sim, nation, heir, 'inherit');
    nation.legitimacy = clamp(nation.legitimacy + 5, 0, 100);
    if (age < 16) {
      nation.stability = clamp(nation.stability - 8, 0, 100);
      if (nation.provs.length >= 5) logEvent(sim, 'politics', 2, `The child ${L.p(heir)}, aged ${age}, inherited ${L.nt(nation)}; a regency council governs.`, { nations: [nation.id], loc: nation.capital });
    } else if (nation.provs.length >= 10) {
      logEvent(sim, 'politics', 2, vary(sim, [
        `${L.p(heir)} succeeded to the throne of ${L.nt(nation)}.`,
        `${L.p(heir)} was crowned in ${L.v(sim.state.provinces[nation.capital])}, the new ruler of ${L.nt(nation)}.`,
        `${L.nt(nation)} hailed its new ruler, ${L.p(heir)}.`,
      ]), { nations: [nation.id], loc: nation.capital, k: 'succession' });
    }
    return;
  }
  // elective / coup / party
  const newRuler = newRulerFromNobility(sim, nation, false);
  crown(sim, nation, newRuler, how);
  if (how === 'coup') {
    nation.stability = clamp(nation.stability - 6, 0, 100);
    if (nation.provs.length >= 4) logEvent(sim, 'politics', 2, `${L.p(newRuler)} seized power in ${L.nt(nation)}.`, { nations: [nation.id], loc: nation.capital });
  } else if (nation.provs.length >= 6) {
    logEvent(sim, 'politics', 2, `${L.p(newRuler)} was ${how === 'party' ? 'chosen by the party to lead' : 'elected to lead'} ${L.nt(nation)}.`, { nations: [nation.id], loc: nation.capital });
  }
}

function dynastyHasLiving(sim, dyn) {
  for (const id of sim.living) {
    const p = sim.state.people[id];
    if (p && p.dynasty === dyn.id) return true;
  }
  return false;
}

export function findHeir(sim, nation, ruler) {
  const st = sim.state;
  if (!ruler) return null;
  const cul = st.cultures[nation.culture];
  const law = cul ? cul.succLaw : 'cognatic';
  const cands = [];
  const consider = (pid) => {
    const p = st.people[pid];
    if (p && p.died == null && p.id !== ruler.id) cands.push(p);
  };
  for (const c of ruler.children) consider(c);
  if (!cands.length && ruler.father && st.people[ruler.father]) for (const c of st.people[ruler.father].children) consider(c);
  if (!cands.length) {
    // grandchildren
    for (const c of ruler.children) { const p = st.people[c]; if (p) for (const g of p.children) consider(g); }
  }
  let pool = cands;
  if (law === 'agnatic') pool = cands.filter((p) => p.gender === 'm');
  else if (law === 'cognatic' && cands.some((p) => p.gender === 'm')) pool = cands.filter((p) => p.gender === 'm');
  if (!pool.length) pool = law === 'agnatic' ? [] : cands;
  pool.sort((a, b) => a.born - b.born);
  return pool[0] || null;
}

export function newRulerFromNobility(sim, nation, newDynasty) {
  const st = sim.state;
  const rng = sim.rng;
  const gov = GOVS[nation.gov] || GOVS.kingdom;
  const hereditary = gov.succ === 'hereditary';
  const dyn = hereditary || newDynasty ? createDynasty(sim, nation.culture, nation.id) : null;
  const age = rng.int(hereditary ? 18 : 35, hereditary ? 45 : 65);
  const per = createPerson(sim, {
    nation: nation.id,
    culture: nation.culture,
    religion: nation.religion,
    dynasty: dyn ? dyn.id : null,
    born: st.tick - age * TICKS_PER_YEAR - rng.int(0, 11),
    role: 'ruler',
    gender: rng.chance(0.72) ? 'm' : 'f',
    birthplace: nation.capital,
  });
  if (dyn) dyn.founder = per.id;
  return per;
}

// ---- yearly life cycle ----------------------------------------------------------------
export function mortality(sim, per, age, era) {
  let q = 0.004 + 0.00018 * Math.exp(0.075 * age);
  if (age < 5) q += 0.05;
  else if (age < 15) q += 0.008;
  const eraF = era >= 8 ? 0.45 : era >= 6 ? 0.75 : 1.5;
  q *= eraF * traitMult(per, 'health');
  return Math.min(0.9, q);
}

export function yearlyPeople(sim, nation) {
  const st = sim.state;
  const rng = sim.rng;
  const era = nation.era;
  // collect living people affiliated with this nation
  const list = sim.peopleOf(nation.id);
  for (const p of list) {
    if (p.died != null) continue;
    const age = ageOf(sim, p);
    if (rng.chance(mortality(sim, p, age, era))) {
      let cause = age > 60 ? 'old_age' : 'illness';
      if (age < 60 && rng.chance(0.08)) cause = 'accident';
      if (p.id === nation.ruler && rng.chance(0.035 + (nation.stability < 30 ? 0.08 : 0))) cause = 'assassinated';
      if (p.role === 'ruler' && cause === 'assassinated') {
        logEvent(sim, 'politics', nation.provs.length >= 6 ? 3 : 2, `${L.p(p)} of ${L.nt(nation)} was murdered by conspirators.`, { nations: [nation.id], loc: nation.capital });
        killPerson(sim, p, cause, { silent: true });
      } else killPerson(sim, p, cause);
      continue;
    }
    // grown-up children who will not inherit leave the stage of history
    if (p.role === 'child' && age >= 16 && nation.heir !== p.id) p.role = 'noble';
    // ruling family: marriage and children (only the ruler and the heir)
    if (p.role === 'ruler' || p.role === 'heir') {
      if (!p.spouse && age >= 17 && age <= 50 && rng.chance(0.35)) marry(sim, nation, p);
      const sp = p.spouse ? st.people[p.spouse] : null;
      if (sp && sp.died == null && p.children.length < 7) {
        const mother = p.gender === 'f' ? p : sp;
        const mAge = ageOf(sim, mother);
        if (mAge >= 16 && mAge <= 44 && rng.chance(0.28)) {
          const father = p.gender === 'm' ? p : sp;
          // a reigning queen's children may belong to their foreign father's house, linking two dynasties' realms
          const foreignFather = p.gender === 'f' && father.dynasty && father.dynasty !== p.dynasty;
          const dynId = foreignFather && rng.chance(0.5) ? father.dynasty : (p.role === 'ruler' || p.dynasty === nation.dynasty) ? p.dynasty : father.dynasty;
          const child = createPerson(sim, {
            nation: nation.id, culture: nation.culture, religion: nation.religion,
            dynasty: dynId, father: father.id, mother: mother.id, role: 'child', birthplace: nation.capital,
          });
          father.children.push(child.id);
          mother.children.push(child.id);
          if (rng.chance(0.012 * (era >= 7 ? 0.1 : 1))) killPerson(sim, mother, 'childbirth');
        }
      }
    }
  }
  // heir designation for hereditary realms
  const gov = GOVS[nation.gov];
  if (gov && gov.succ === 'hereditary') {
    const ruler = st.people[nation.ruler];
    const h = findHeir(sim, nation, ruler);
    nation.heir = h ? h.id : null;
    if (h && h.role === 'child') h.role = 'heir';
  }
  // term-limited leaders step down
  if (gov && gov.term) {
    const ruler = st.people[nation.ruler];
    if (ruler && (st.tick - nation.rulerSince) / TICKS_PER_YEAR >= gov.term && rng.chance(0.85)) {
      ruler.role = 'former';
      for (const t of ruler.titles) if (t.to == null) t.to = st.tick;
      ruler.reignStart = nation.rulerSince; ruler.reignEnd = st.tick;
      ruler.title = 'Former ' + ruler.title;
      succeed(sim, nation, {});
    }
  }
}

function marry(sim, nation, per) {
  const st = sim.state;
  const rng = sim.rng;
  // sometimes a dynastic marriage with an ally/neighbour
  let spouseNation = nation;
  if (rng.chance(0.25)) {
    const others = (nation.allies || []).map((id) => st.nations[id]).filter((n) => n && n.alive);
    if (others.length) spouseNation = rng.pick(others);
  }
  const dyn = spouseNation !== nation && spouseNation.dynasty ? spouseNation.dynasty : null;
  const sp = createPerson(sim, {
    nation: nation.id,
    culture: spouseNation.culture,
    religion: spouseNation.religion,
    dynasty: dyn,
    gender: per.gender === 'm' ? 'f' : 'm',
    born: per.born + rng.int(-8, 8) * TICKS_PER_YEAR,
    role: 'consort',
    birthplace: spouseNation.capital,
  });
  sp.spouse = per.id;
  per.spouse = sp.id;
  if (spouseNation !== nation) {
    const a = nation.rel, b = spouseNation.rel;
    a[spouseNation.id] = (a[spouseNation.id] || 0) + 25;
    b[nation.id] = (b[nation.id] || 0) + 25;
    if (nation.provs.length >= 6 || spouseNation.provs.length >= 6) {
      logEvent(sim, 'politics', 2, `${L.p(per)} of ${L.nt(nation)} married ${L.pn(sp)} of ${L.nt(spouseNation)}, binding the two houses.`, { nations: [nation.id, spouseNation.id], loc: nation.capital });
    }
  }
}

/** Remove long-dead, forgettable people so saves stay small. */
export function prunePeople(sim) {
  const st = sim.state;
  const cutoff = st.tick - 100 * TICKS_PER_YEAR;
  const cutoffOld = st.tick - 600 * TICKS_PER_YEAR;
  const cutoffMinor = st.tick - 25 * TICKS_PER_YEAR;
  for (const id in st.people) {
    const p = st.people[id];
    if (p.died == null) continue;
    // minor figures (consorts, children, nobles, unremarkable officers) fade quickly
    if (p.died < cutoffMinor && p.died >= cutoff && !p.great && !p.titles.length && p.fame < 6 && !(p.wins >= 2)) { delete st.people[id]; continue; }
    if (p.died >= cutoff) continue;
    const isRuler = p.titles.length > 0;
    const keep = p.great ? p.fame >= 8 : isRuler ? p.fame >= 14 || (p.died >= cutoffOld && p.fame >= 9) : p.fame >= 12;
    if (!keep) { delete st.people[id]; continue; }
    // compact what we keep
    if (p.deeds.length > 6) p.deeds = p.deeds.slice(-6);
    p.children = p.children.filter((c) => st.people[c]);
  }
  // hard cap: history remembers only so many of the dead
  const MAX_DEAD = 3000;
  const dead = [];
  for (const id in st.people) { const p = st.people[id]; if (p.died != null && p.died < cutoff) dead.push(p); }
  if (dead.length > MAX_DEAD) {
    // forget the least famous first; older people need more fame to be remembered
    const score = (p) => p.fame + (p.great ? 8 : 0) - (st.tick - p.died) / (12 * 400);
    dead.sort((a, b) => score(a) - score(b));
    for (let i = 0; i < dead.length - MAX_DEAD; i++) delete st.people[dead[i].id];
  }
}

export { fullName, roman };

/** People whose realm is gone (exiles, deposed rulers, veterans of fallen states) still age and die. */
export function yearlyOrphans(sim) {
  const st = sim.state;
  const rng = sim.rng;
  for (const id of [...sim.living]) {
    const p = st.people[id];
    if (!p) { sim.living.delete(id); continue; }
    const n = st.nations[p.nation];
    if (n && n.alive) continue;
    const age = ageOf(sim, p);
    if (rng.chance(mortality(sim, p, age, sim.worldEra))) killPerson(sim, p, age > 60 ? 'old_age' : 'illness', { silent: true, noSuccession: true });
  }
}

/** The junior realm passes to a kinsman ruling elsewhere and becomes bound to his realm. */
function personalUnion(sim, junior, senior, oldRuler) {
  const st = sim.state;
  const king = st.people[senior.ruler];
  for (const aid of junior.allies) { const al = st.nations[aid]; if (al) al.allies = al.allies.filter((x) => x !== junior.id); }
  junior.allies = [];
  junior.overlord = senior.id;
  if (!senior.vassals.includes(junior.id)) senior.vassals.push(junior.id);
  junior.rel[senior.id] = 60; senior.rel[junior.id] = 60;
  const viceroy = newRulerFromNobility(sim, junior, false);
  crown(sim, junior, viceroy, 'union');
  viceroy.title = 'Viceroy';
  viceroy.titles[viceroy.titles.length - 1].t = `Viceroy of ${junior.name} for ${senior.name}`;
  if (king) { addDeed(sim, king, `Inherited the crown of ${L.nt(junior)}.`); king.fame += 6; }
  logEvent(sim, 'politics', junior.provs.length + senior.provs.length >= 14 ? 4 : 3,
    `With no heir of its own, ${L.nt(junior)} passed to ${L.p(king)} of ${L.nt(senior)}, ${king && king.gender === 'f' ? 'a kinswoman' : 'a kinsman'} of the late ${L.p(oldRuler)}: the two crowns were joined in a personal union.`,
    { nations: [junior.id, senior.id], loc: junior.capital, k: 'union' });
}
