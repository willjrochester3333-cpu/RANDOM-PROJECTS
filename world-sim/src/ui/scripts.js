// Writing. Each of the first peoples invented a script of its own (an alphabet, a script of
// consonants with vowel marks, or a syllabary), drawn in its own hand: angular or rounded,
// slanted or upright, hung from a headline or standing on a baseline. When a new people splits
// off it keeps its parents' letters but slowly changes them, so related peoples write alike.
// The glyphs are generated from the peoples' languages; nothing is stored.
import { RNG } from '../core/rng.js';
import { esc } from './dom.js';

const GRAPH = ['tsh', 'th', 'sh', 'ch', 'kh', 'ph', 'gh', 'dh', 'zh', 'ts', 'ng', 'qu', 'ae', 'ei', 'ia', 'ea', 'ou', 'ui', 'au', 'ie', 'uo', 'ai', 'oi'];
const isVowel = (u) => /^[aeiouy]/.test(u);
function units(word) {
  const w = String(word).toLowerCase().replace(/[^a-z]/g, '');
  const out = [];
  for (let i = 0; i < w.length;) {
    const g = GRAPH.find((x) => w.startsWith(x, i)) || w[i];
    out.push(g);
    i += g.length;
  }
  return out;
}

// points of a 3 x 4 grid the strokes run between
const PTS = [];
for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) PTS.push([x / 2, y / 3]);

function styleFor(rng) {
  return {
    kind: rng.pick(['alphabet', 'alphabet', 'abjad', 'syllabary']),
    angular: rng.range(0.15, 0.95),
    headline: rng.chance(0.3),
    baseline: rng.chance(0.15),
    slant: rng.chance(0.5) ? 0 : rng.range(-0.22, 0.22),
    dots: rng.range(0, 0.35),
    loops: rng.range(0, 0.3),
    weight: rng.range(1.3, 2.3),
    wide: rng.range(0.6, 0.95),
    rtl: rng.chance(0.3),
  };
}

function mutateStyle(s, rng) {
  const t = { ...s };
  t.angular = Math.min(0.98, Math.max(0.05, t.angular + rng.range(-0.2, 0.2)));
  if (rng.chance(0.15)) t.headline = !t.headline;
  if (rng.chance(0.08)) t.baseline = !t.baseline;
  t.slant = Math.max(-0.3, Math.min(0.3, t.slant + rng.range(-0.08, 0.08)));
  t.dots = Math.max(0, Math.min(0.5, t.dots + rng.range(-0.1, 0.1)));
  t.weight = Math.max(1.1, Math.min(2.6, t.weight + rng.range(-0.3, 0.3)));
  return t;
}

function makeGlyph(rng, st) {
  const strokes = [];
  const n = rng.int(2, rng.chance(0.3) ? 4 : 3);
  let last = null;
  for (let k = 0; k < n; k++) {
    const a = last && rng.chance(0.7) ? last : rng.pick(PTS);
    let b = rng.pick(PTS);
    for (let j = 0; j < 6 && b === a; j++) b = rng.pick(PTS);
    let c = null;
    if (rng.next() > st.angular) {
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const k2 = rng.range(0.25, 0.55) * (rng.chance(0.5) ? 1 : -1);
      c = [mx - dy * k2, my + dx * k2];
    }
    strokes.push({ a, b, c });
    last = b;
  }
  if (rng.chance(st.loops)) strokes.push({ loop: rng.pick(PTS) });
  if (rng.chance(st.dots)) strokes.push({ dot: rng.pick(PTS) });
  return strokes;
}

function mutateGlyph(g, rng) {
  const out = g.map((s) => ({ ...s }));
  const lines = out.filter((s) => s.a);
  const r = rng.next();
  if (r < 0.3 && lines.length) { const s = rng.pick(lines); s.b = rng.pick(PTS); }
  else if (r < 0.5 && lines.length) { const s = rng.pick(lines); s.c = s.c ? null : [(s.a[0] + s.b[0]) / 2 + rng.range(-0.3, 0.3), (s.a[1] + s.b[1]) / 2 + rng.range(-0.3, 0.3)]; }
  else if (r < 0.65 && lines.length > 2) out.splice(out.indexOf(rng.pick(lines)), 1);
  else if (r < 0.8) out.push({ dot: rng.pick(PTS) });
  else out.push({ a: lines.length ? rng.pick(lines).b : rng.pick(PTS), b: rng.pick(PTS), c: null });
  return out;
}

function lineageOf(st, c) {
  const out = [c];
  let cur = c;
  for (let k = 0; k < 60 && cur.parent != null && st.cultures[cur.parent]; k++) { cur = st.cultures[cur.parent]; out.unshift(cur); }
  return out;
}

const cache = new Map();
/** the script of a people: { style, glyph(unit), root, depth } */
export function scriptOf(st, c) {
  const key = `${c.id}:${c.lang && c.lang.seed}`;
  if (cache.has(key)) return cache.get(key);
  const lin = lineageOf(st, c);
  const root = lin[0];
  let style = styleFor(new RNG(`script:${root.id}:${root.lang && root.lang.seed}`));
  for (const x of lin.slice(1)) style = mutateStyle(style, new RNG(`script-style:${x.id}:${x.lang && x.lang.seed}`));
  const glyphs = new Map();
  const glyph = (u) => {
    if (glyphs.has(u)) return glyphs.get(u);
    let g = makeGlyph(new RNG(`glyph:${root.id}:${root.lang && root.lang.seed}:${u}`), style);
    for (const x of lin.slice(1)) {
      const r = new RNG(`glyph-change:${x.id}:${u}`);
      if (r.chance(0.35)) g = mutateGlyph(g, r);
    }
    glyphs.set(u, g);
    return g;
  };
  const sc = { style, glyph, root, depth: lin.length - 1, name: c.name };
  if (cache.size > 400) cache.clear();
  cache.set(key, sc);
  return sc;
}

/** the writing units of a word in this script (syllables for a syllabary; consonants plus vowel
 *  marks for a script of consonants) */
function spell(sc, word) {
  const u = units(word);
  if (sc.style.kind === 'syllabary') {
    const out = [];
    for (let i = 0; i < u.length; i++) {
      if (!isVowel(u[i]) && u[i + 1] && isVowel(u[i + 1])) { out.push({ g: u[i] + u[i + 1] }); i++; } else out.push({ g: u[i], mute: !isVowel(u[i]) });
    }
    return out;
  }
  if (sc.style.kind === 'abjad') {
    const out = [];
    for (const x of u) {
      if (isVowel(x)) { if (out.length && !out[out.length - 1].v) out[out.length - 1].v = x; else out.push({ g: x }); } else out.push({ g: x });
    }
    return out;
  }
  return u.map((x) => ({ g: x }));
}

function drawGlyph(g, x, y, w, h, st) {
  const P = (p) => [x + p[0] * w + (1 - p[1]) * st.slant * h, y + p[1] * h];
  let d = '', extra = '';
  for (const s of g) {
    if (s.a) {
      const a = P(s.a), b = P(s.b);
      d += s.c ? `M${a[0].toFixed(1)},${a[1].toFixed(1)}Q${P(s.c)[0].toFixed(1)},${P(s.c)[1].toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)}` : `M${a[0].toFixed(1)},${a[1].toFixed(1)}L${b[0].toFixed(1)},${b[1].toFixed(1)}`;
    } else if (s.loop) {
      const p = P(s.loop); extra += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${(w * 0.18).toFixed(1)}" fill="none"/>`;
    } else if (s.dot) {
      const p = P(s.dot); extra += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${(w * 0.07).toFixed(1)}" fill="currentColor" stroke="none"/>`;
    }
  }
  return `<path d="${d}" fill="none"/>${extra}`;
}

/** a word or phrase written in a people's script, as inline SVG (height in px) */
export function writeSVG(st, c, text, height = 22, title = '') {
  if (!c || !c.lang) return '';
  const sc = scriptOf(st, c);
  const S = sc.style;
  const h = height * 0.62, w = h * S.wide * 0.75, gap = h * 0.32, space = h * 0.7;
  const words = String(text).split(/\s+/).filter(Boolean).map((wd) => spell(sc, wd));
  let x = h * 0.2;
  const items = [];
  const top = (height - h) / 2;
  for (const word of words) {
    const x0 = x;
    for (const u of word) { items.push({ u, x }); x += w + gap; }
    if (S.headline) items.push({ line: [x0 - gap * 0.4, x - gap * 0.6, top - 1] });
    if (S.baseline) items.push({ line: [x0 - gap * 0.4, x - gap * 0.6, top + h + 1] });
    x += space;
  }
  const W = Math.max(10, x - space + h * 0.2);
  const flip = (xx) => (S.rtl ? W - xx : xx);
  let body = '';
  for (const it of items) {
    if (it.line) { const [a, b, y] = it.line; body += `<path d="M${flip(a).toFixed(1)},${y.toFixed(1)}L${flip(b).toFixed(1)},${y.toFixed(1)}" fill="none"/>`; continue; }
    const gx = S.rtl ? W - it.x - w : it.x;
    body += drawGlyph(sc.glyph(it.u.g), gx, top, w, h, S);
    if (it.u.v) { const vy = /^[ie]/.test(it.u.v) ? top - h * 0.22 : top + h * 1.2; body += `<circle cx="${(gx + w / 2).toFixed(1)}" cy="${vy.toFixed(1)}" r="${(w * 0.08 + (it.u.v.length > 1 ? 0.6 : 0)).toFixed(1)}" fill="currentColor" stroke="none"/>`; }
    if (it.u.mute) body += `<path d="M${(gx + w * 0.2).toFixed(1)},${(top + h * 1.18).toFixed(1)}L${(gx + w * 0.8).toFixed(1)},${(top + h * 1.18).toFixed(1)}" fill="none"/>`;
  }
  return `<svg class="script" width="${W.toFixed(0)}" height="${height}" viewBox="0 0 ${W.toFixed(1)} ${height}" stroke="currentColor" stroke-width="${(S.weight * height / 30).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${esc(title || text)} in the ${esc(sc.name)} script"><title>${esc(title || text)}</title>${body}</svg>`;
}

/** a short description and a letter chart for a people's page */
export function scriptHTML(st, c) {
  if (!c || !c.lang) return '';
  const sc = scriptOf(st, c);
  const S = sc.style;
  const kind = { alphabet: 'an alphabet', abjad: 'a script of consonants, with the vowels written as dots', syllabary: 'a syllabary, one sign for each syllable' }[S.kind];
  const look = [S.angular > 0.6 ? 'angular' : S.angular < 0.35 ? 'rounded' : null, Math.abs(S.slant) > 0.12 ? 'slanting' : null, S.headline ? 'hung from a line along the top' : S.baseline ? 'standing on a ruled line' : null].filter(Boolean);
  let html = `<div class="script-name">${writeSVG(st, c, c.name, 34)}</div>`;
  html += `<p class="muted" style="font-size:12.5px;margin:2px 0 6px">They write ${kind}${look.length ? `, ${look.join(', ')}` : ''}, ${S.rtl ? 'from right to left' : 'from left to right'}.${sc.depth ? ` Its letters come from the script of the ${esc(sc.root.name)}, changed over ${sc.depth} generation${sc.depth === 1 ? '' : 's'} of peoples.` : ' It is one of the first scripts of the world.'}</p>`;
  // a few signs with their sounds
  const lang = c.lang;
  const cons = (lang.C || []).slice(0, 8), vows = (lang.V || []).slice(0, 4);
  const signs = S.kind === 'syllabary' ? cons.slice(0, 6).flatMap((k) => vows.slice(0, 2).map((v) => k + v)) : [...cons, ...(S.kind === 'abjad' ? [] : vows)];
  html += `<div class="script-chart">${[...new Set(signs)].slice(0, 12).map((u) => `<span>${writeSVG(st, c, u, 26, u)}<i>${esc(u)}</i></span>`).join('')}</div>`;
  return html;
}
