// Naming of things that appear in the chronicle: nations, religions, wars,
// plagues, treaties, wonders...
import { makeWord, placeName, adjective, landName, personName, familyName } from '../lang/language.js';
import { GOVS, DISEASE_ADJ } from './data.js';
import { ordinalWord } from '../core/util.js';

export function nationName(sim, gov, root, lang, adj) {
  const g = GOVS[gov] || GOVS.kingdom;
  const form = sim.rng.pick(g.forms);
  const land = landName(root, lang);
  return form.replace('{X}', root).replace('{A}', adj || adjective(root, lang)).replace('{L}', land);
}

export function cultureNames(rng, lang) {
  const root = makeWord(lang, rng, 1, 2);
  const adj = adjective(root, lang);
  return { root, name: adj, adj };
}

const FAITH_FORMS_FOLK = [
  (d, a) => `Cult of ${d}`,
  (d, a) => `${a} Pantheon`,
  (d, a) => `Old Ways of the ${a}s`,
  (d, a) => `Worship of ${d}`,
  (d, a) => `Spirits of ${d}`,
  (d, a) => `${a} Ancestor Faith`,
];
const FAITH_FORMS_ORG = {
  monotheist: [(d, p) => `${d}ism`, (d, p) => `Faith of ${d}`, (d, p) => `Church of ${d}`, (d, p) => `${p}ism`, (d, p) => `Way of the One`],
  dualist: [(d, p) => `${d} Dualism`, (d, p) => `Faith of the Twin Flames`, (d, p) => `${p}ite Dualism`, (d, p) => `Light of ${d}`],
  philosophy: [(d, p) => `Way of ${p}`, (d, p) => `${p}ian Teaching`, (d, p) => `Path of Harmony`, (d, p) => `School of ${p}`],
  polytheist: [(d, p) => `Reformed ${d} Pantheon`, (d, p) => `Mysteries of ${d}`, (d, p) => `Temple of ${d}`, (d, p) => `Celestial Order of ${d}`],
  mystic: [(d, p) => `Order of ${d}`, (d, p) => `${p}ian Mysticism`, (d, p) => `Inner Path of ${d}`],
};
export function folkReligionName(rng, lang, cultureAdj) {
  const deity = makeWord(lang, rng, 2, 3);
  return { name: rng.pick(FAITH_FORMS_FOLK)(deity, cultureAdj), deity };
}
export function organizedReligionName(rng, lang, type, prophetName) {
  const deity = makeWord(lang, rng, 2, 3);
  const forms = FAITH_FORMS_ORG[type] || FAITH_FORMS_ORG.monotheist;
  let name = rng.pick(forms)(deity, prophetName);
  name = name.replace(/([aeiouy])ism$/, '$1nism').replace(/([aeiouy])ian /, '$1n ').replace(/([aeiouy])ite /, '$1t ');
  return { name, deity };
}
const SCHISM_FORMS = [
  (n) => `Reformed ${n}`, (n) => `Orthodox ${n}`, (n) => `${n} of the East`, (n) => `${n} of the West`,
  (n) => `New ${n}`, (n) => `Primitive ${n}`, (n) => `Free ${n}`, (n) => `Mystic ${n}`,
];
export function schismName(rng, parentName, reformer) {
  if (reformer && rng.chance(0.35)) return `${reformer}ite ${parentName.replace(/^(Reformed|Orthodox|New|Free|Mystic|Primitive) /, '')}`;
  return rng.pick(SCHISM_FORMS)(parentName.replace(/^(Reformed|Orthodox|New|Free|Mystic|Primitive) /, ''));
}

export function diseaseName(rng, originName) {
  const r = rng.next();
  const kindNames = arguments[2] || ['Plague'];
  const noun = rng.pick(kindNames);
  if (r < 0.25 && originName) return `${originName} ${noun}`;
  return `The ${rng.pick(DISEASE_ADJ)} ${noun}`;
}

export function warName(sim, war, att, def, goalProv, cb) {
  const rng = sim.rng;
  const aAdj = att.adj, dAdj = def.adj;
  if (cb === 'civil') return `${att.adj} Civil War`;
  if (cb === 'independence') return `${aAdj} War of Independence`;
  if (cb === 'holy') return rng.chance(0.5) ? `Holy War for ${goalProv ? goalProv.name : def.name}` : `${aAdj}-${dAdj} Holy War`;
  if (cb === 'horde') return `${aAdj} Invasion of ${def.name.replace(/^(Kingdom|Empire|Republic|Chiefdom|Tribes|City|Free City|Holy State|Theocracy) of /, '')}`;
  if (cb === 'succession') return `War of the ${dAdj} Succession`;
  if (cb === 'revolt') return `${aAdj} Revolt`;
  if (cb === 'resources' && goalProv && rng.chance(0.6)) return `War for ${goalProv.name}`;
  // kindred realms of the same people
  if (aAdj === dAdj) return goalProv && rng.chance(0.6) ? `War of ${goalProv.name}` : `War of the ${aAdj} Crowns`;
  // count earlier wars between these two
  const key = [att.culture, def.culture].sort().join('-') + ':' + [att.id, def.id].sort().join('-');
  sim.state.warCounts[key] = (sim.state.warCounts[key] || 0) + 1;
  const k = sim.state.warCounts[key];
  if (goalProv && rng.chance(0.3)) return `War of ${goalProv.name}`;
  const base = `${aAdj}-${dAdj} War`;
  return k > 1 ? `${ordinalWord(k)} ${base}` : base;
}

export function battleName(prov) {
  return `Battle of ${prov.name}`;
}

export function treatyName(prov) {
  return `Treaty of ${prov.name}`;
}

const WONDER_FORMS = [
  { era: 0, f: (c, r, d) => `Great Ziggurat of ${c}`, kind: 'faith' },
  { era: 0, f: (c, r, d) => `Hanging Gardens of ${c}`, kind: 'culture' },
  { era: 0, f: (c, r, d) => `Colossus of ${c}`, kind: 'trade' },
  { era: 0, f: (c, r, d) => `Tomb of ${r}`, kind: 'culture' },
  { era: 1, f: (c, r, d) => `Great Library of ${c}`, kind: 'science' },
  { era: 1, f: (c, r, d) => `Lighthouse of ${c}`, kind: 'trade' },
  { era: 1, f: (c, r, d) => `Temple of ${d}`, kind: 'faith' },
  { era: 1, f: (c, r, d) => `Great Wall of ${c}`, kind: 'defense' },
  { era: 1, f: (c, r, d) => `Amphitheatre of ${c}`, kind: 'culture' },
  { era: 2, f: (c, r, d) => `Grand Cathedral of ${c}`, kind: 'faith' },
  { era: 2, f: (c, r, d) => `Golden Palace of ${r}`, kind: 'culture' },
  { era: 3, f: (c, r, d) => `University of ${c}`, kind: 'science' },
  { era: 3, f: (c, r, d) => `Great Bridge of ${c}`, kind: 'trade' },
  { era: 4, f: (c, r, d) => `${c} Observatory`, kind: 'science' },
  { era: 4, f: (c, r, d) => `Dome of ${c}`, kind: 'faith' },
  { era: 5, f: (c, r, d) => `Royal Academy of ${c}`, kind: 'science' },
  { era: 5, f: (c, r, d) => `Grand Canal of ${c}`, kind: 'trade' },
  { era: 6, f: (c, r, d) => `Iron Tower of ${c}`, kind: 'culture' },
  { era: 6, f: (c, r, d) => `Crystal Exhibition Hall of ${c}`, kind: 'trade' },
  { era: 7, f: (c, r, d) => `${c} Skyscraper`, kind: 'trade' },
  { era: 7, f: (c, r, d) => `Great Dam of ${c}`, kind: 'trade' },
  { era: 8, f: (c, r, d) => `${c} Space Launch Centre`, kind: 'science' },
  { era: 9, f: (c, r, d) => `World Archive of ${c}`, kind: 'science' },
  { era: 10, f: (c, r, d) => `Orbital Ring above ${c}`, kind: 'science' },
];
export function wonderName(rng, era, city, rulerName, deity) {
  const opts = WONDER_FORMS.filter((w) => w.era <= era && w.era >= era - 2);
  const w = rng.pick(opts.length ? opts : WONDER_FORMS);
  return { name: w.f(city, rulerName, deity || city), kind: w.kind };
}

export { makeWord, placeName, adjective, landName, personName, familyName };
