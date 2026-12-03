// What names mean. Every syllable of a people's language is given one meaning, the same in every
// name of that language, so names can be "translated":
//   Kaxmora = kax 'wolf' + mo 'hill' + -ra 'town'  →  "Wolf Hill Town"
// Derived from the names themselves (nothing is stored), so it works for every saved world.

// [word, kind] — 'a' describes (comes first in English), 'n' names a thing
const LEXICON = [
  ['sun', 'n'], ['moon', 'n'], ['star', 'n'], ['sky', 'n'], ['cloud', 'n'], ['rain', 'n'], ['storm', 'n'],
  ['thunder', 'n'], ['river', 'n'], ['sea', 'n'], ['lake', 'n'], ['spring', 'n'], ['well', 'n'], ['stone', 'n'],
  ['rock', 'n'], ['iron', 'n'], ['gold', 'n'], ['silver', 'n'], ['copper', 'n'], ['salt', 'n'], ['fire', 'n'],
  ['ash', 'n'], ['oak', 'n'], ['pine', 'n'], ['birch', 'n'], ['willow', 'n'], ['reed', 'n'], ['apple', 'n'],
  ['barley', 'n'], ['wheat', 'n'], ['rose', 'n'], ['thorn', 'n'], ['wolf', 'n'], ['bear', 'n'], ['eagle', 'n'],
  ['raven', 'n'], ['hawk', 'n'], ['horse', 'n'], ['stag', 'n'], ['boar', 'n'], ['ox', 'n'], ['goat', 'n'],
  ['swan', 'n'], ['crane', 'n'], ['salmon', 'n'], ['serpent', 'n'], ['lion', 'n'], ['hill', 'n'], ['mountain', 'n'],
  ['peak', 'n'], ['valley', 'n'], ['field', 'n'], ['meadow', 'n'], ['ford', 'n'], ['marsh', 'n'], ['island', 'n'],
  ['shore', 'n'], ['cliff', 'n'], ['cave', 'n'], ['wood', 'n'], ['grove', 'n'], ['plain', 'n'], ['dune', 'n'],
  ['wind', 'n'], ['snow', 'n'], ['ice', 'n'], ['dawn', 'n'], ['dusk', 'n'], ['night', 'n'], ['summer', 'n'],
  ['winter', 'n'], ['harvest', 'n'], ['home', 'n'], ['hearth', 'n'], ['hall', 'n'], ['tower', 'n'], ['gate', 'n'],
  ['wall', 'n'], ['bridge', 'n'], ['road', 'n'], ['mound', 'n'], ['shield', 'n'], ['spear', 'n'], ['sword', 'n'],
  ['bow', 'n'], ['crown', 'n'], ['ring', 'n'], ['gift', 'n'], ['friend', 'n'], ['mother', 'n'], ['father', 'n'],
  ['king', 'n'], ['queen', 'n'], ['god', 'n'], ['spirit', 'n'], ['ancestor', 'n'], ['peace', 'n'], ['glory', 'n'],
  ['song', 'n'], ['word', 'n'], ['heart', 'n'], ['hand', 'n'], ['blood', 'n'], ['bone', 'n'], ['honey', 'n'],
  ['bread', 'n'], ['wine', 'n'], ['milk', 'n'], ['water', 'n'], ['earth', 'n'], ['hope', 'n'], ['joy', 'n'],
  ['horn', 'n'], ['drum', 'n'], ['smoke', 'n'], ['wave', 'n'], ['tide', 'n'], ['bee', 'n'], ['owl', 'n'],
  ['red', 'a'], ['white', 'a'], ['black', 'a'], ['green', 'a'], ['blue', 'a'], ['golden', 'a'], ['grey', 'a'],
  ['high', 'a'], ['low', 'a'], ['old', 'a'], ['new', 'a'], ['great', 'a'], ['little', 'a'], ['long', 'a'],
  ['broad', 'a'], ['deep', 'a'], ['far', 'a'], ['bright', 'a'], ['dark', 'a'], ['cold', 'a'], ['warm', 'a'],
  ['holy', 'a'], ['wise', 'a'], ['brave', 'a'], ['strong', 'a'], ['swift', 'a'], ['proud', 'a'], ['fair', 'a'],
  ['wild', 'a'], ['quiet', 'a'], ['hidden', 'a'], ['first', 'a'], ['true', 'a'], ['rich', 'a'], ['lucky', 'a'],
  ['twin', 'a'], ['sweet', 'a'], ['bitter', 'a'], ['shining', 'a'], ['silent', 'a'], ['eternal', 'a'],
];
const PLACE_ENDINGS = ['town', 'land', 'hold', 'stead', 'field', 'haven', 'fort', 'home', 'ford', 'dale', 'mark', 'shire', 'by', 'gard'];

function hash(str, seed) {
  let h = (2166136261 ^ (seed >>> 0)) >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 15; h = Math.imul(h, 2246822507) >>> 0; h ^= h >>> 13;
  return h >>> 0;
}

/** onset consonants, a vowel group, and a closing consonant when another consonant follows */
export function syllabify(word) {
  const w = String(word).toLowerCase().replace(/[^a-z]/g, '');
  return w.match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy]+$|[^aeiouy](?=[^aeiouy]))?|[^aeiouy]+$/g) || [w];
}

/** the meaning of one morpheme of a language: [word, kind] */
export function morphemeMeaning(lang, m) {
  return LEXICON[hash(m, lang.seed || 1) % LEXICON.length];
}

function compose(parts) {
  if (parts.length === 1) return parts[0];
  const [a, b] = parts;
  if (a[1] === 'a' && b[1] === 'a') return [`${a[0]} and ${b[0]}`, 'a'];
  if (a[1] === 'n' && b[1] === 'a') return [`${b[0]} ${a[0]}`, 'n']; // adjectives follow nouns in this tongue
  return [`${a[0]} ${b[0]}`, b[1]];
}
const title = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/ And /g, ' and ');

/**
 * Gloss a one-word name. kind: 'place' | 'person' | 'family' | 'root'.
 * Returns { meaning, parts: [{ m, gloss }] } or null.
 */
export function glossName(name, lang, kind = 'place', gender = 'm') {
  if (!name || !lang || /\s/.test(String(name).trim())) return null;
  let w = String(name).toLowerCase().replace(/[^a-z]/g, '');
  if (w.length < 2) return null;
  const parts = [];
  let ending = null;
  if (kind === 'place') {
    const sfx = (lang.placeSuffix || []).filter((s) => s && w.length - s.length >= 2 && w.endsWith(s)).sort((a, b) => b.length - a.length)[0];
    if (sfx) { w = w.slice(0, -sfx.length); ending = { m: '-' + sfx, gloss: PLACE_ENDINGS[hash(sfx, lang.seed || 1) % PLACE_ENDINGS.length] }; }
  } else if (kind === 'person') {
    const ends = (gender === 'f' ? lang.femaleEnd : lang.maleEnd) || [];
    const e = ends.find((x) => x && w.length - x.length >= 2 && w.endsWith(x));
    if (e) { w = w.slice(0, -e.length); ending = { m: '-' + e, gloss: gender === 'f' ? "a woman's ending" : "a man's ending", grammar: true }; }
  } else if (kind === 'family') {
    const e = lang.famEnd;
    if (e && w.length - e.length >= 2 && w.endsWith(e)) { w = w.slice(0, -e.length); ending = { m: '-' + e, gloss: 'kin of', grammar: true }; }
  }
  const syl = syllabify(w);
  const morphs = syl.length <= 1 ? [w] : [syl.slice(0, -1).join(''), syl[syl.length - 1]];
  const means = morphs.map((m) => morphemeMeaning(lang, m));
  for (let i = 0; i < morphs.length; i++) parts.push({ m: morphs[i], gloss: means[i][0] });
  let [core, ck] = compose(means);
  if (kind === 'place' && ck === 'a' && !ending) core = `${core} place`;
  let meaning = title(core);
  if (ending && kind === 'place') meaning = `${meaning} ${title(ending.gloss)}`;
  if (ending && kind === 'family') meaning = `Kin of the ${meaning}`;
  if (ending) parts.push(ending);
  return { meaning, parts };
}

/** "kax ‘wolf’ · mo ‘hill’ · -ra ‘town’" (escaped text, no markup) */
export function glossParts(g) {
  return g.parts.map((p) => (p.grammar ? `${p.m} (${p.gloss})` : `${p.m} ‘${p.gloss}’`)).join(' · ');
}

/** a little dictionary of a language from names in it: [{ m, gloss }] */
export function wordList(lang, names, max = 14) {
  const seen = new Map();
  for (const nm of names) {
    const g = glossName(nm, lang, 'place');
    if (!g) continue;
    for (const p of g.parts) if (!p.grammar && !p.m.startsWith('-') && p.m.length >= 2 && !seen.has(p.m)) seen.set(p.m, p.gloss);
    if (seen.size >= max) break;
  }
  return [...seen.entries()].map(([m, gloss]) => ({ m, gloss })).sort((a, b) => a.m.localeCompare(b.m));
}
