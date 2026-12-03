// The tree of peoples and their tongues. Every people descends from one of the first peoples of
// the world. When a people splits off, its speech drifts by regular sound laws (the consonant and
// vowel shifts the simulation gave its language, plus a few changes of its own), so a word can be
// followed from the old tongue into its daughters, the way "tres" became "tre", "trois" and "três".
// Everything here is derived from the saved peoples; nothing new is stored.
import { RNG } from '../core/rng.js';
import { makeWord } from '../lang/language.js';
import { yearOf } from '../sim/core.js';
import { esc } from './dom.js';

// a few words from the core of every vocabulary (they are not used in names)
export const MEANINGS = ['one', 'two', 'three', 'eye', 'tooth', 'tongue', 'dog', 'fish', 'tree', 'man', 'woman', 'name'];

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 2246822507); h ^= h >>> 16;
  return h >>> 0;
}

// letters that spell one sound
const GRAPH = ['tsh', 'th', 'sh', 'ch', 'kh', 'ph', 'gh', 'dh', 'zh', 'ts', 'ng', 'qu', 'nn', 'll', 'rr', 'ae', 'ei', 'ia', 'ea', 'ou', 'ui', 'au', 'ie', 'uo', 'ai', 'oi'];
function segs(w) {
  const out = [];
  for (let i = 0; i < w.length;) {
    const g = GRAPH.find((x) => w.startsWith(x, i)) || w[i];
    out.push(g);
    i += g.length;
  }
  return out;
}
function isV(a, i) {
  const s = a[i];
  if (!s) return false;
  if (s[0] === 'y') return !(a[i + 1] && /^[aeiou]/.test(a[i + 1]));
  return /^[aeiou]/.test(s);
}
const firstV = (a) => a.findIndex((_, j) => isV(a, j));
const nV = (a) => a.filter((_, j) => isV(a, j)).length;

// sound laws a people's speech may undergo on its own
const LAWS = [
  { d: 'p, t and k were voiced to b, d and g between vowels', seg: (s, i, a) => (isV(a, i - 1) && isV(a, i + 1) ? { p: 'b', t: 'd', k: 'g' }[s] : undefined) },
  { d: 'b, d and g softened to v, dh and gh after vowels', seg: (s, i, a) => (isV(a, i - 1) ? { b: 'v', d: 'dh', g: 'gh' }[s] : undefined) },
  { d: 'k and g became ch and j before e and i', seg: (s, i, a) => (/^[ei]/.test(a[i + 1] || '') ? { k: 'ch', g: 'j', c: 'ch' }[s] : undefined) },
  { d: 's between vowels became r', seg: (s, i, a) => (s === 's' && isV(a, i - 1) && isV(a, i + 1) ? 'r' : undefined) },
  { d: 'the breathy h was lost', seg: (s) => ({ h: '', kh: 'k', gh: 'g', ph: 'p' }[s]) },
  { d: 'long consonants were shortened', seg: (s) => (/^(nn|ll|rr)$/.test(s) ? s[0] : undefined) },
  { d: 'e and o in the first syllable broke into ie and uo', seg: (s, i, a) => (i === firstV(a) ? { e: 'ie', o: 'uo' }[s] : undefined) },
  { d: 'a after the first syllable weakened to e', seg: (s, i, a) => (s === 'a' && i > firstV(a) ? 'e' : undefined) },
  { d: 'the old diphthongs became plain vowels', seg: (s) => ({ au: 'o', ai: 'e', ae: 'e', ou: 'u', ei: 'i', oi: 'e' }[s]) },
  { d: 'final vowels fell silent', word: (a) => (a.length > 2 && isV(a, a.length - 1) && nV(a) > 1 ? a.slice(0, -1) : a) },
  { d: 'a final n faded away', word: (a) => (a.length > 3 && a[a.length - 1] === 'n' && nV(a) > 0 ? a.slice(0, -1) : a) },
  { d: 'words came to end in a vowel', word: (a, v) => (!isV(a, a.length - 1) ? [...a, v] : a) },
  { d: 'an e grew before s at the start of words', word: (a) => (a[0] === 's' && a[1] && !isV(a, 1) ? ['e', ...a] : a) },
];

/** the shifts that turned a parent people's speech into a daughter's */
function stepOf(st, c) {
  const p = st.cultures[c.parent];
  const cm = {}, vm = {};
  const diff = (A, B, m) => {
    if (!A || !B) return;
    const kept = new Set(A.filter((x, i) => B[i] === x));
    A.forEach((x, i) => { if (B[i] != null && B[i] !== x && !kept.has(x)) m[x] = B[i]; });
  };
  if (p && p.lang && c.lang) { diff(p.lang.C, c.lang.C, cm); diff(p.lang.V, c.lang.V, vm); }
  const h = hash(`law:${c.id}:${c.born || 0}:${c.name}`);
  const laws = [];
  for (let k = 0; k < 1 + (h % 2); k++) { const l = LAWS[(h >>> (3 + k * 7)) % LAWS.length]; if (!laws.includes(l)) laws.push(l); }
  return { cm, vm, laws, v: (c.lang && c.lang.V && c.lang.V[0]) || 'a' };
}

function describe(step) {
  const out = [];
  const done = new Set();
  for (const [a, b] of Object.entries(step.cm)) {
    if (done.has(a)) continue;
    if (step.cm[b] === a) { out.push(`<i>${esc(a)}</i> and <i>${esc(b)}</i> swapped places`); done.add(b); } else out.push(`<i>${esc(a)}</i> became <i>${esc(b)}</i>`);
  }
  for (const [a, b] of Object.entries(step.vm)) out.push(`<i>${esc(a)}</i> became <i>${esc(b)}</i>`);
  for (const l of step.laws) out.push(esc(l.d));
  return out;
}

function applyStep(word, step) {
  let a = segs(word).map((s) => step.cm[s] ?? step.vm[s] ?? s);
  a = segs(a.join(''));
  for (const law of step.laws) {
    if (law.seg) a = segs(a.map((s, i) => { const r = law.seg(s, i, a); return r === undefined ? s : r; }).join(''));
    else a = law.word(a, step.v);
  }
  const w = a.join('').replace(/(.)\1\1+/g, '$1$1').replace(/^(.)\1/, '$1');
  return w.length < 2 || !/[aeiouy]/.test(w) ? word : w;
}

/** a word of the parent people's speech as the daughter people came to say it */
export function evolveWord(st, c, word) {
  if (!word || c.parent == null || !st.cultures[c.parent]) return word;
  const low = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!low) return word;
  const w = applyStep(low, stepOf(st, c));
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** oldest ancestor first, ending with the people itself */
export function lineage(st, c) {
  const out = [c];
  let cur = c;
  for (let k = 0; k < 60 && cur.parent != null && st.cultures[cur.parent]; k++) { cur = st.cultures[cur.parent]; out.unshift(cur); }
  return out;
}

const cache = new Map();
/** { meaning: word } in a people's tongue, inherited from the first tongue of its family */
export function wordsOf(st, c) {
  const key = `${c.id}:${c.lang && c.lang.seed}:${c.name}`;
  if (cache.has(key)) return cache.get(key);
  let out;
  if (c.parent == null || !st.cultures[c.parent]) {
    out = {};
    const used = new Set();
    for (const m of MEANINGS) {
      let w = '';
      for (let k = 0; k < 8; k++) {
        w = makeWord(c.lang, new RNG(`tongue:${c.lang.seed}:${m}:${k}`), 1, m.length <= 3 ? 1 : 2).toLowerCase().replace(/[^a-z]/g, '');
        if (!used.has(w)) break;
      }
      used.add(w);
      out[m] = w;
    }
  } else {
    const parent = wordsOf(st, st.cultures[c.parent]);
    const step = stepOf(st, c);
    out = {};
    for (const m of MEANINGS) out[m] = applyStep(parent[m], step);
  }
  if (cache.size > 2000) cache.clear();
  cache.set(key, out);
  return out;
}

/** how a people's speech came to differ from its parent's (HTML phrases) */
export function soundChanges(st, c) {
  return c.parent != null && st.cultures[c.parent] ? describe(stepOf(st, c)) : [];
}

function lastSeen(st) {
  const last = new Map();
  for (const k of st.history.keyframes) for (const id of new Set(k.culture)) last.set(id, k.y);
  const now = yearOf(st.tick);
  for (const p of st.provinces) if (p.pop > 0) last.set(p.culture, now);
  return last;
}

/** families: [{ root, members (tree order) }], largest first */
export function families(st) {
  const kids = new Map();
  const roots = [];
  for (const c of Object.values(st.cultures)) {
    if (c.parent == null || !st.cultures[c.parent]) roots.push(c);
    else { if (!kids.has(c.parent)) kids.set(c.parent, []); kids.get(c.parent).push(c); }
  }
  for (const l of kids.values()) l.sort((a, b) => (a.born || 0) - (b.born || 0) || a.id - b.id);
  roots.sort((a, b) => a.id - b.id);
  const out = roots.map((root) => {
    const members = [];
    const walk = (c, depth) => { members.push({ c, depth }); for (const k of kids.get(c.id) || []) walk(k, depth + 1); };
    walk(root, 0);
    return { root, members };
  });
  return out;
}

function niceStep(raw) {
  for (const s of [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000]) if (s >= raw) return s;
  return 20000;
}

/** the whole tree as SVG, `width` pixels wide */
export function treeSVG(st, width, focus) {
  const now = Math.max(1, yearOf(st.tick));
  const last = lastSeen(st);
  const fams = families(st);
  const rows = [];
  for (const f of fams) for (const m of f.members) rows.push(m);
  const rowH = 20, top = 6;
  const padL = 10, padR = Math.max(96, Math.min(160, width * 0.3));
  const X = (y) => padL + (Math.min(now, Math.max(0, y)) / now) * (width - padL - padR);
  const H = top + rows.length * rowH + 8;
  const rowY = new Map();
  rows.forEach((r, i) => rowY.set(r.c.id, top + i * rowH + rowH / 2));
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${H}" viewBox="0 0 ${width} ${H}" role="img" aria-label="Family tree of the peoples of the world">`;
  let axis = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="18" viewBox="0 0 ${width} 18" aria-hidden="true">`;
  const step = niceStep(now / Math.max(2, (width - padL - padR) / 90));
  for (let y = 0; y <= now; y += step) {
    const x = X(y).toFixed(1);
    svg += `<line class="tick" x1="${x}" x2="${x}" y1="0" y2="${H}"/>`;
    axis += `<text class="tick-l" x="${x}" y="13" text-anchor="${y === 0 ? 'start' : 'middle'}">${y === 0 ? 'Year 1' : y}</text>`;
  }
  // family bands
  let i0 = 0;
  fams.forEach((f, k) => {
    if (k % 2 === 1) svg += `<rect class="tt-band" x="0" y="${top + i0 * rowH}" width="${width}" height="${f.members.length * rowH}"/>`;
    i0 += f.members.length;
  });
  for (const { c } of rows) {
    const y = rowY.get(c.id);
    const born = c.born ? yearOf(c.born) : 0;
    const end = last.get(c.id) ?? born;
    const alive = end >= now;
    const x1 = X(born), x2 = Math.max(X(end), x1 + 3);
    const col = `rgb(${c.color.join(',')})`;
    const py = c.parent != null ? rowY.get(c.parent) : null;
    svg += `<g class="tt-row${focus === c.id ? ' on' : ''}" data-k="c" data-id="${c.id}" data-y="${y}"><rect class="hit" x="0" y="${y - rowH / 2}" width="${width}" height="${rowH}"/>`;
    if (py != null) svg += `<path d="M${x1.toFixed(1)} ${py} V${y}" stroke="${col}" stroke-width="1.5" fill="none" opacity=".8"/>`;
    svg += `<line x1="${x1.toFixed(1)}" x2="${x2.toFixed(1)}" y1="${y}" y2="${y}" stroke="${col}" stroke-width="6" stroke-linecap="round"${alive ? '' : ' opacity=".5"'}/>`;
    svg += `<text x="${(x2 + 7).toFixed(1)}" y="${y + 4}"${alive ? '' : ' class="gone"'}>${esc(c.name)}${alive ? '' : ' †'}</text></g>`;
  }
  return { svg: svg + '</svg>', axis: axis + '</svg>' };
}

/** a table of the same words across peoples: cols = [{ c, label }] */
export function wordTable(st, cols) {
  let html = '<div class="tt-wrap"><table class="tt-table"><thead><tr><th></th>';
  for (const { c, label } of cols) html += `<th><a class="lk lk-c" href="#" data-k="c" data-id="${c.id}">${esc(c.name)}</a><span>${esc(label)}</span></th>`;
  html += '</tr></thead><tbody>';
  const words = cols.map(({ c }) => wordsOf(st, c));
  const parents = cols.map(({ c }) => (c.parent != null && st.cultures[c.parent] ? wordsOf(st, st.cultures[c.parent]) : null));
  for (const m of MEANINGS) {
    html += `<tr><td>${m}</td>`;
    words.forEach((w, i) => {
      const prev = parents[i] ? parents[i][m] : null;
      html += `<td><i${prev != null && prev !== w[m] ? ' class="chg"' : ''}>${esc(w[m])}</i></td>`;
    });
    html += '</tr>';
  }
  return html + '</tbody></table></div>';
}

export const sinceLabel = (c) => (c.born ? `from Year ${yearOf(c.born)}` : 'the first tongue');
