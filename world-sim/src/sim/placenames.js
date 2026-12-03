// Places change their names. A province settled by a new people keeps its old name for a while,
// but after a few centuries the newcomers' own name for it wins; and now and then a great
// conqueror refounds a city and names it after themselves. Old names are remembered.
import { L, logEvent, TICKS_PER_YEAR } from './core.js';
import { placeName } from '../lang/language.js';


function rename(st, pr, name, extra = {}) {
  pr.oldNames = pr.oldNames || [];
  pr.oldNames.push({ name: pr.name, until: st.tick, cul: pr.nameCul });
  if (pr.oldNames.length > 6) pr.oldNames.splice(0, pr.oldNames.length - 6);
  pr.name = name;
  Object.assign(pr, extra);
}

function freshName(st, lang, rng) {
  const used = new Set(st.provinces.map((p) => p.name));
  let name = '';
  for (let k = 0; k < 14; k++) { name = placeName(lang, rng); if (!used.has(name) && name.length >= 3 && name.length <= 12) return name; }
  return null;
}

export function yearlyPlaceNames(sim) {
  const st = sim.state;
  const rng = sim.rng;
  const k0 = st.history.keyframes[0];
  for (const pr of st.provinces) {
    if (pr.nameCul == null) pr.nameCul = k0 ? k0.culture[pr.id] : pr.culture;
    if (pr.cultSeen !== pr.culture) { pr.cultSeen = pr.culture; pr.cultSince = st.tick; }
    if (pr.nameCul === pr.culture || pr.pop < 500 || pr.namedFor != null && rng.chance(0.7)) continue;
    const years = (st.tick - pr.cultSince) / TICKS_PER_YEAR;
    if (years < 250) continue;
    const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
    const famous = owner && owner.capital === pr.id;
    if (!rng.chance(famous ? 0.0004 : 0.0013)) continue;
    const cul = st.cultures[pr.culture];
    if (!cul) continue;
    const name = freshName(st, cul.lang, rng);
    if (!name) continue;
    const old = pr.name;
    const oldCul = st.cultures[pr.nameCul];
    rename(st, pr, name, { nameCul: pr.culture, namedFor: null });
    logEvent(sim, 'culture', 2, `The ${L.c(cul)} people of ${old} had long called it by a name of their own, and in time the ${oldCul ? `old ${oldCul.adj || oldCul.name}` : 'old'} name was forgotten: the place became ${L.v(pr)}.`, { nations: owner ? [owner.id] : [], loc: pr.id });
  }
  // a conqueror's city
  if (!rng.chance(0.35)) return;
  for (const id of sim.aliveNations()) {
    const n = st.nations[id];
    const r = st.people[n.ruler];
    if (!r || r.cityNamed || (r.provsGained || 0) < 6 || n.provs.length < 6) continue;
    if (!rng.chance(0.06)) continue;
    const cands = n.provs.map((p) => st.provinces[p]).filter((q) => q.culture !== n.culture && q.pop > 3000 && q.namedFor == null && q.id !== n.capital);
    if (!cands.length) continue;
    const pr = cands.reduce((a, b) => (b.pop > a.pop ? b : a));
    const cul = st.cultures[n.culture];
    if (!cul) continue;
    const sfx = (cul.lang.placeSuffix && cul.lang.placeSuffix.length ? rng.pick(cul.lang.placeSuffix) : 'a');
    let base = r.name.replace(/[^A-Za-z']/g, '');
    if (/[aeiouy]$/i.test(base) && /^[aeiouy]/.test(sfx)) base = base.slice(0, -1);
    let name = base + sfx;
    if (name.length > 13 || st.provinces.some((q) => q.name === name)) name = base + (/[aeiouy]$/i.test(base) ? 'ra' : 'ia');
    if (st.provinces.some((q) => q.name === name)) continue;
    const old = pr.name;
    rename(st, pr, name, { nameCul: n.culture, namedFor: r.id });
    r.cityNamed = pr.id;
    logEvent(sim, 'culture', 3, `${L.p(r)} rebuilt the conquered city of ${old} in ${L.nt(n)} and named it ${L.v(pr)}, after ${r.gender === 'f' ? 'herself' : 'himself'}.`, { nations: [n.id], loc: pr.id });
  }
}
