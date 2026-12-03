// Procedural naming languages. Each culture owns a small phonology (sounds +
// syllable shapes + favourite endings) so names from the same people sound
// related, and daughter cultures inherit a sound-shifted version of it.
import { RNG } from '../core/rng.js';
import { capitalize } from '../core/util.js';

const CONSONANT_SETS = [
  ['p', 't', 'k', 'b', 'd', 'g', 'm', 'n', 'l', 'r', 's', 'v', 'z'],
  ['t', 'k', 's', 'm', 'n', 'l', 'r', 'h', 'w', 'y', 'p'],
  ['b', 'd', 'g', 'k', 't', 'r', 'z', 'sh', 'kh', 'm', 'n', 'l', 'q'],
  ['th', 'd', 'r', 'v', 'l', 'n', 'm', 's', 'g', 'k', 'f', 'w'],
  ['c', 'm', 'n', 'l', 'r', 's', 't', 'v', 'p', 'qu', 'd', 'x'],
  ['k', 'g', 'r', 'n', 'm', 'y', 'ts', 'ch', 'h', 's', 'b', 'd'],
  ['z', 'r', 'l', 'n', 'm', 'h', 'sh', 'j', 'd', 't', 'b', 'k'],
  ['br', 'dr', 'gr', 'tr', 'kr', 'st', 'sk', 'v', 'l', 'n', 'r', 'm', 'k', 't', 'd', 'g'],
  ['ph', 'th', 'l', 'n', 'r', 's', 'k', 't', 'm', 'd', 'x', 'g'],
  ['ng', 'm', 'n', 'k', 'b', 't', 'd', 'w', 'l', 'y', 'z', 's'],
];
const VOWEL_SETS = [
  ['a', 'e', 'i', 'o', 'u'],
  ['a', 'i', 'u'],
  ['a', 'e', 'i', 'o', 'u', 'ae', 'ei'],
  ['a', 'o', 'u', 'e', 'y'],
  ['a', 'e', 'i', 'o', 'u', 'ia', 'ea'],
  ['a', 'a', 'e', 'i', 'o', 'ou'],
  ['e', 'i', 'o', 'u', 'ui'],
  ['a', 'e', 'i', 'o', 'au'],
];
const FINAL_SETS = [
  ['n', 'r', 's', 'l'], ['n', 'm', 'k', 't'], ['r', 'n', 'th', 's', 'd'], ['n', 'sh', 'r'],
  ['s', 'x', 'n', 'r', 'm'], ['k', 'g', 'n', 'r', 'l', 'm'], ['n'], ['l', 'n', 'r', 'th', 'd', 'st'],
];
const STRUCTURES = [
  ['CV', 'CVC'], ['CV', 'V', 'CVC'], ['CV', 'CV', 'CVC', 'VC'], ['CVC', 'CV', 'CVCC'],
  ['CV', 'CV', 'V'], ['CVC', 'VC', 'CV'], ['CV', 'CVV', 'CVC'],
];
const ADJ_SUFFIXES = ['ian', 'ic', 'ese', 'ish', 'i', 'an', 'ite', 'ari', 'ene', 'ol', 'ane', 'ean'];
const LAND_SUFFIXES = ['ia', 'a', 'and', 'or', 'ium', 'ar', 'eth', 'on', 'is', 'ara', 'ova', 'ad', 'una', 'ea'];

function pickW(rng, arr) { return arr[Math.floor(rng.next() * arr.length)]; }

export function makeLanguage(rng) {
  const C = pickW(rng, CONSONANT_SETS).slice();
  const V = pickW(rng, VOWEL_SETS).slice();
  rng.shuffle(C);
  const F = pickW(rng, FINAL_SETS).slice();
  const S = pickW(rng, STRUCTURES).slice();
  const lang = {
    C, V, F, S,
    // Zipf-ish preference: earlier phonemes in the shuffled list are commoner
    zipf: rng.range(0.6, 1.4),
    minSyl: rng.chance(0.3) ? 1 : 2,
    maxSyl: rng.int(2, 4),
    joiner: rng.chance(0.06) ? "'" : '',
    adj: pickW(rng, ADJ_SUFFIXES),
    land: pickW(rng, LAND_SUFFIXES),
    placeSuffix: [],
    maleEnd: [],
    femaleEnd: [],
    famEnd: '',
    seed: rng.u32(),
  };
  const sub = new RNG([lang.seed, 7, 11, 13]);
  for (let i = 0; i < rng.int(2, 4); i++) lang.placeSuffix.push(syllables(lang, sub, 1, 1).toLowerCase());
  lang.maleEnd = [pickW(rng, ['', '', 'o', 'us', 'ar', 'an', 'ek', 'in', 'or', 'ul', 'as', 'en'])];
  lang.femaleEnd = [pickW(rng, ['a', 'a', 'e', 'ia', 'is', 'ya', 'ine', 'el', 'ra', 'i'])];
  lang.famEnd = pickW(rng, ['', '', 'son', 'ides', 'ov', 'ez', 'ian', 'ar', 'en', 'ing', 'wa', 'ski', 'ri']);
  return lang;
}

/** Derive a daughter language with regular sound changes. */
export function mutateLanguage(parent, rng) {
  const lang = JSON.parse(JSON.stringify(parent));
  const shifts = {
    p: 'f', t: 'th', k: 'h', b: 'v', d: 'z', g: 'gh', s: 'sh', c: 'ch', q: 'k', x: 'ks',
    f: 'p', v: 'w', z: 's', h: '', r: 'l', l: 'r', m: 'n', n: 'nn', th: 't', sh: 's',
  };
  const nShift = rng.int(1, 3);
  for (let i = 0; i < nShift; i++) {
    const idx = rng.int(0, lang.C.length - 1);
    const s = shifts[lang.C[idx]];
    if (s !== undefined && s !== '') lang.C[idx] = s;
  }
  const vshift = { a: 'e', e: 'i', o: 'u', u: 'o', i: 'ei', y: 'i' };
  if (rng.chance(0.6)) {
    const idx = rng.int(0, lang.V.length - 1);
    if (vshift[lang.V[idx]]) lang.V[idx] = vshift[lang.V[idx]];
  }
  if (rng.chance(0.4)) lang.adj = pickW(rng, ADJ_SUFFIXES);
  if (rng.chance(0.4)) lang.land = pickW(rng, LAND_SUFFIXES);
  if (rng.chance(0.5)) lang.placeSuffix[0] = syllables(lang, rng, 1, 1).toLowerCase();
  if (rng.chance(0.3)) lang.famEnd = pickW(rng, ['', 'son', 'ides', 'ov', 'ez', 'ian', 'ar', 'en', 'ing']);
  lang.seed = rng.u32();
  return lang;
}

function phon(lang, rng, list) {
  // skewed pick: favour early entries
  const r = Math.pow(rng.next(), 1 + lang.zipf);
  return list[Math.floor(r * list.length)];
}

function syllables(lang, rng, minS, maxS) {
  const n = rng.int(minS, maxS);
  let w = '';
  for (let s = 0; s < n; s++) {
    let st = pickW(rng, lang.S);
    if (s > 0 && st[0] === 'V' && rng.chance(0.6)) st = 'C' + st;
    let syl = '';
    for (let k = 0; k < st.length; k++) {
      const ch = st[k];
      if (ch === 'C') {
        const isFinal = k > 0 && st.slice(0, k).includes('V');
        syl += isFinal ? phon(lang, rng, lang.F) : phon(lang, rng, lang.C);
      } else syl += phon(lang, rng, lang.V);
    }
    if (s > 0 && lang.joiner && rng.chance(0.15)) w += lang.joiner;
    w += syl;
  }
  return cleanup(w);
}

function cleanup(w) {
  // collapse awkward clusters
  w = w.replace(/(.)\1\1+/g, '$1$1');
  w = w.replace(/([aiuy])\1/g, '$1');
  w = w.replace(/([^aeiouy'\-])([^aeiouy'\-])([^aeiouy'\-])/g, '$1$2');
  w = w.replace(/^[-']+|[-']+$/g, '');
  w = w.replace(/([aeiouy])([aeiouy])([aeiouy])/g, '$1$2');
  return w;
}

export function makeWord(lang, rng, minS, maxS) {
  let w = '';
  for (let tries = 0; tries < 12; tries++) {
    w = syllables(lang, rng, minS ?? lang.minSyl, maxS ?? lang.maxSyl);
    if (w.length >= 3 && w.length <= 9 && !/(..+)\1/.test(w) && !/[aeiouy]{3}/.test(w)) break;
  }
  return capitalize(w);
}

export function placeName(lang, rng) {
  let base = makeWord(lang, rng, 1, Math.min(3, lang.maxSyl));
  if (rng.chance(0.45) && lang.placeSuffix.length) base += pickW(rng, lang.placeSuffix);
  return capitalize(cleanup(base.toLowerCase()));
}

export function personName(lang, rng, gender) {
  let base = makeWord(lang, rng, 1, Math.min(3, lang.maxSyl)).toLowerCase();
  const end = gender === 'f' ? pickW(rng, lang.femaleEnd) : pickW(rng, lang.maleEnd);
  if (end) {
    if (/[aeiouy]$/.test(base) && /^[aeiouy]/.test(end)) base = base.slice(0, -1);
    base += end;
  }
  return capitalize(cleanup(base));
}

export function familyName(lang, rng) {
  let base = makeWord(lang, rng, 1, 2).toLowerCase();
  if (lang.famEnd && rng.chance(0.7)) {
    if (/[aeiouy]$/.test(base) && /^[aeiouy]/.test(lang.famEnd)) base = base.slice(0, -1);
    base += lang.famEnd;
  }
  return capitalize(cleanup(base));
}

/** English-style adjective/demonym: Arduin -> Arduinian */
export function adjective(root, lang) {
  let r = root;
  const suf = lang ? lang.adj : 'ian';
  if (/[aeiouy]$/i.test(r) && /^[aeiouy]/.test(suf)) r = r.slice(0, -1);
  if (/ia$/i.test(root) && root.length > 4) return root + 'n';
  if (/(ic|ese|ish)$/i.test(root) && root.length > 5) return root;
  return capitalize(cleanup((r + suf).toLowerCase()));
}

/** Land name from a root: Ardu -> Arduia */
export function landName(root, lang) {
  let r = root;
  const suf = lang ? lang.land : 'ia';
  if (r.length >= 7 || /(ia|and|or|ium|ar|eth|on|is)$/.test(r)) return root;
  if (/[aeiouy]$/i.test(r) && /^[aeiouy]/.test(suf)) r = r.slice(0, -1);
  return capitalize(cleanup((r + suf).toLowerCase()));
}
