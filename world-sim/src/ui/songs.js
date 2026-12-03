// Songs of a people. Every people has its own way with a tune — a favourite mode, a metre, how far
// its melodies leap, whether a drone hums beneath them, and a little opening figure its singers keep
// coming back to. Daughter peoples inherit all of it with small changes (a note of the figure moves,
// now and then the mode or the metre), so the songs of related peoples sound related. From that
// tradition and from the people's own history come its songs: a folk song of the land it was born
// in, a hymn to its god, a lament for its worst disaster or a fallen realm, a war song for its
// greatest victory and, from the Age of Enlightenment, the anthem of its realm. Each is written out
// on a staff, sung in the people's own words with a translation, and can be played in the browser
// with the instruments of its age.
import { RNG } from '../core/rng.js';
import { yearOf, needsArticle } from '../sim/core.js';
import { fmtInt } from '../core/util.js';
import { esc, link } from './dom.js';
import { Music, SCALES, AGES } from './music.js';
import { native } from './sayings.js';
import { birthOf } from './sky.js';

const MODES = ['pentaMaj', 'pentaMin', 'dorian', 'aeolian', 'phrygian', 'mixolydian', 'major', 'harmMinor', 'lydian'];
const MODE_W = [3, 3, 2, 1.5, 1, 1.5, 0.8, 0.6, 0.4];
const MODE_NAME = { pentaMaj: 'a bright five-note scale', pentaMin: 'a dark five-note scale', dorian: 'the dorian mode', aeolian: 'the minor mode', phrygian: 'the phrygian mode', mixolydian: 'the mixolydian mode', major: 'the major mode', harmMinor: 'the harmonic minor', lydian: 'the lydian mode' };
const NEAR = { pentaMaj: ['major', 'mixolydian', 'pentaMin'], pentaMin: ['aeolian', 'dorian', 'pentaMaj'], dorian: ['aeolian', 'mixolydian', 'pentaMin'], aeolian: ['dorian', 'harmMinor', 'phrygian'], phrygian: ['aeolian', 'harmMinor'], mixolydian: ['major', 'dorian'], major: ['mixolydian', 'lydian', 'pentaMaj'], harmMinor: ['aeolian', 'phrygian'], lydian: ['major', 'mixolydian'] };
const MINOR = { pentaMaj: 'pentaMin', major: 'aeolian', mixolydian: 'dorian', lydian: 'aeolian' };
const MAJOR = { pentaMin: 'pentaMaj', aeolian: 'major', dorian: 'mixolydian', phrygian: 'major', harmMinor: 'major' };
// durations are in eighth notes
const METERS = [
  { sig: [4, 4], bar: 8, strong: [0, 4], pats: [[2, 2, 2, 2], [3, 1, 2, 2], [2, 1, 1, 2, 2], [4, 2, 2], [2, 2, 4], [1, 1, 2, 2, 2], [3, 1, 3, 1], [2, 2, 1, 1, 2]], ends: [[2, 2, 4], [3, 1, 4], [4, 4], [2, 6]] },
  { sig: [3, 4], bar: 6, strong: [0], pats: [[2, 2, 2], [4, 2], [3, 1, 2], [2, 1, 1, 2], [2, 4]], ends: [[2, 4], [6]] },
  { sig: [6, 8], bar: 6, strong: [0, 3], pats: [[3, 3], [2, 1, 3], [2, 1, 2, 1], [1, 1, 1, 3], [3, 2, 1]], ends: [[3, 3], [6]] },
  { sig: [2, 4], bar: 4, strong: [0], pats: [[2, 2], [1, 1, 2], [2, 1, 1], [3, 1]], ends: [[4], [2, 2]] },
  { sig: [5, 8], bar: 5, strong: [0, 2], pats: [[2, 3], [3, 2], [2, 1, 2], [1, 1, 1, 2]], ends: [[2, 3]] },
  { sig: [7, 8], bar: 7, strong: [0, 4], pats: [[2, 2, 3], [3, 2, 2], [2, 1, 1, 3], [2, 2, 1, 2]], ends: [[2, 2, 3]] },
];
const METER_W = [3, 2, 2, 1.5, 0.4, 0.4];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const nm = (n) => `${needsArticle(n.name) ? 'the ' : ''}${n.name}`;

function makeMotif(rng, meter, leap) {
  const r = rng.pick(METERS[meter].pats).slice();
  const d = [];
  let x = rng.pick([0, 0, 2, 4]);
  for (let i = 0; i < r.length; i++) {
    d.push(x);
    x = clamp(x + (rng.chance(leap) ? rng.pick([-3, -2, 2, 3, 4]) : rng.pick([-1, 1, 1, 0])), -2, 7);
  }
  return { r, d };
}

const tradCache = new Map();
/** a people's musical tradition, inherited from its parent people with small changes */
export function traditionOf(app, c, depth = 0) {
  const st = app.sim.state, seed = app.world.seed;
  const key = `${seed}:${c.id}`;
  if (tradCache.has(key)) return tradCache.get(key);
  const rng = new RNG(`tune:${seed}:${c.id}`);
  const par = c.parent != null && depth < 40 ? st.cultures[c.parent] : null;
  let t;
  if (par) {
    const p = traditionOf(app, par, depth + 1);
    t = { ...p, motif: { r: p.motif.r.slice(), d: p.motif.d.slice() }, from: par.id, changed: [] };
    if (rng.chance(0.25)) { t.mode = rng.pick(NEAR[p.mode]); t.changed.push('mode'); }
    if (rng.chance(0.12)) { t.meter = rng.weightedIndex(METER_W); if (t.meter !== p.meter) { t.motif = { ...makeMotif(rng, t.meter, t.leap), d: t.motif.d }; t.changed.push('metre'); } }
    t.tempo = Math.round(p.tempo * rng.range(0.9, 1.1));
    t.leap = clamp(p.leap + rng.range(-0.08, 0.08), 0.05, 0.6);
    const k = rng.int(0, t.motif.d.length - 1);
    t.motif.d[k] = clamp(t.motif.d[k] + rng.pick([-1, 1]), -2, 8);
    if (rng.chance(0.4)) { const j = rng.int(0, t.motif.d.length - 1); t.motif.d[j] = clamp(t.motif.d[j] + rng.pick([-1, 1]), -2, 8); }
    if (rng.chance(0.15)) t.drone = !t.drone;
    if (rng.chance(0.2)) t.tonic = clamp(p.tonic + rng.pick([-2, 2]), 61, 68);
  } else {
    t = { mode: rng.weighted(MODES, MODE_W), meter: rng.weightedIndex(METER_W), tempo: rng.int(84, 132), leap: rng.range(0.1, 0.45), drone: rng.chance(0.5), drum: rng.chance(0.4), tonic: 64 + rng.int(-2, 3), from: null, changed: [] };
    t.motif = makeMotif(rng, t.meter, t.leap);
  }
  if (tradCache.size > 2000) tradCache.clear();
  tradCache.set(key, t);
  return t;
}

/** fit the people's opening figure to a bar of another metre or a slower song */
function fitMotif(t, meter, rng, slow) {
  const M = METERS[meter];
  let r = t.motif.r;
  const ok = (p) => p.reduce((a, b) => a + b, 0) === M.bar && (!slow || p.every((x) => x >= 2));
  if (!ok(r)) { const pats = M.pats.filter(ok); r = rng.pick(pats.length ? pats : [[M.bar]]).slice(); }
  const d = r.map((_, i) => t.motif.d[Math.min(i, t.motif.d.length - 1)]);
  return { r: r.slice(), d };
}

function freeBar(rng, pats, start, target, leap, down, lo = -2, hi = 8) {
  const r = rng.pick(pats).slice();
  const d = [];
  let x = start;
  for (let i = 0; i < r.length; i++) {
    if (i === r.length - 1 && target != null) { d.push(target); break; }
    if (i === r.length - 2 && target != null) x = clamp(target + rng.pick([1, -1, 2]), lo, hi);
    else x = clamp(x + (rng.chance(leap) ? rng.pick([-3, -2, 2, 3]) : rng.pick(down ? [-1, -1, 0, 1] : [-1, 1, 1, 0, -1])), lo, hi);
    d.push(x);
  }
  return { r, d };
}

/** compose a song of a given kind in a people's tradition */
function compose(t, kind, rng, era) {
  const slow = kind === 'hymn' || kind === 'lament';
  const march = kind === 'anthem' || kind === 'war';
  let meter = t.meter;
  if (slow || march) meter = METERS[t.meter].sig[0] === 3 && kind !== 'war' ? 1 : kind === 'war' && t.meter === 3 ? 3 : 0;
  let mode = t.mode;
  if (kind === 'lament') mode = MINOR[mode] || mode;
  if (march && era >= 5 && (rng.chance(0.75) || kind === 'war')) mode = MAJOR[mode] || mode;
  const scale = SCALES[mode];
  const L = scale.length;
  const dom = scale.indexOf(7);
  const M = METERS[meter];
  const fil = (ps) => { const f = ps.filter((p) => p.every((x) => x >= 2)); return slow && f.length ? f : ps; };
  const pats = fil(M.pats), ends = fil(M.ends);
  const motif = fitMotif(t, meter, rng, slow);
  const leap = slow ? t.leap * 0.6 : march ? t.leap + 0.1 : t.leap;
  const shape = kind === 'anthem' ? ['A', 'H', 'B', 'H', 'A', 'F'] : kind === 'hymn' ? ['A', 'H', 'C', 'F'] : ['A', 'H', 'B', 'F'];
  const bars = [];
  let last = 0;
  const push = (b) => { bars.push(b); last = b.d[b.d.length - 1]; };
  for (const ph of shape) {
    if (ph === 'A' || ph === 'H' || ph === 'F') push({ r: motif.r.slice(), d: motif.d.slice() });
    else if (ph === 'B') { const sh = rng.pick([2, 3, dom]); push({ r: motif.r.slice(), d: motif.d.map((x) => clamp(x + sh, -2, 9)) }); } else push(freeBar(rng, pats, last + 2, null, leap, false));
    const target = ph === 'F' ? 0 : ph === 'H' ? dom : ph === 'A' ? rng.pick([dom, 2, 1]) : dom;
    push(freeBar(rng, ph === 'F' || ph === 'H' ? ends : pats, last, target, leap, kind === 'lament'));
  }
  // the final note is long and on the home note
  const fin = bars[bars.length - 1];
  fin.d[fin.d.length - 1] = 0;
  const midi = (d) => t.tonic + 12 * Math.floor(d / L) + scale[((d % L) + L) % L];
  const notes = [];
  const chords = [];
  bars.forEach((b, bi) => {
    b.r.forEach((dur, i) => notes.push({ m: midi(b.d[i]), dur, bar: bi }));
    // a chord for the bar: the home chord, the fifth or the fourth, whichever holds the bar's first note
    let root = 0;
    if (L === 7) {
      const d0 = b.d[0];
      root = [0, 4, 3].find((r) => [0, 2, 4].includes((((d0 - r) % 7) + 7) % 7)) ?? 0;
      if (bi === bars.length - 1) root = 0;
      chords.push([root, root + 2, root + 4].map((x) => midi(x) - 12));
    } else chords.push([midi(0) - 12, midi(dom) - 12]);
  });
  const tempo = Math.round(kind === 'hymn' ? t.tempo * 0.62 : kind === 'lament' ? t.tempo * 0.55 : kind === 'anthem' ? clamp(t.tempo * 0.8, 72, 100) : kind === 'war' ? clamp(t.tempo * 1.05, 104, 128) : t.tempo);
  const A = AGES[clamp(era, 0, AGES.length - 1)];
  const voice = kind === 'anthem' ? (era >= 6 ? 'brass' : 'harpsichord') : kind === 'war' ? (era >= 6 ? 'brass' : 'flute') : kind === 'hymn' ? (era <= 1 ? 'flute' : 'organ') : kind === 'lament' ? (era >= 4 ? 'piano' : 'flute') : A[3];
  const pad = kind === 'hymn' ? (era >= 2 ? 'organ' : 'drone') : (t.drone && kind === 'folk') || era <= 1 ? 'drone' : A[4];
  const drums = kind === 'war' || kind === 'anthem' || (kind === 'folk' && t.drum);
  return { notes, chords, meter, mode, tempo, voice, pad, drums, bars: bars.length, tonic: t.tonic };
}

// ---------- the words ----------

function homeOf(app, c) {
  const st = app.sim.state;
  const b = birthOf(st, app.world, c);
  const pid = b.provs[0] != null ? b.provs[0] : st.provinces.findIndex((p) => p.culture === c.id);
  return { b, pid, home: pid >= 0 ? st.provinces[pid].name : c.name, river: pid >= 0 && app.world.provinces[pid].river };
}

function realmOf(st, c, nation) {
  if (nation && nation.alive) return nation;
  let best = null;
  for (const n of Object.values(st.nations)) if (n.alive && n.culture === c.id && (!best || n.provs.length > best.provs.length)) best = n;
  return best;
}

function faithOf(st, c, b) {
  const m = new Map();
  for (const p of st.provinces) if (p.culture === c.id && p.religion >= 0) m.set(p.religion, (m.get(p.religion) || 0) + p.pop);
  const top = [...m.entries()].sort((a, b2) => b2[1] - a[1])[0];
  return top ? st.religions[top[0]] : b.rel;
}

function lyricsFor(app, c, kind, ctx, rng) {
  const { home } = ctx;
  if (kind === 'folk') {
    const { b, river } = ctx;
    const lines = [`The swallows come home to ${home}`, 'Sing, for the night is long', 'My love waits by the door', `The barley is golden in ${home}`];
    if (b.sea) lines.push(`The boats go out from ${home}`, 'The sea took my brother', 'The nets are heavy with fish');
    if (b.steppe) lines.push('Swift is my horse and wide is the grass', 'The wind carries my song');
    if (b.clim === 'cold') lines.push(`The snow lies deep on ${home}`, 'The fire keeps us till spring');
    if (b.clim === 'tropic') lines.push(`The rains have come to ${home}`, 'Sweet is the fruit of the forest');
    if (b.clim === 'dry') lines.push(`Water is life in ${home}`, 'The well is deep and the stars are near');
    if (river) lines.push('The river runs down to the sea');
    const own = lines.slice(4);
    rng.shuffle(own);
    const base = lines.slice(0, 4);
    rng.shuffle(base);
    return [...own.slice(0, 2), ...base].slice(0, 4);
  }
  if (kind === 'hymn') {
    const { deity } = ctx;
    const lines = [`Glory to ${deity}`, `${deity} made the sky and the sea`, 'Keep us through the night', 'Give us bread and rain', `We sing to ${deity} at dawn`, 'Forgive us and bless us'];
    const first = lines.shift();
    rng.shuffle(lines);
    return [first, ...lines.slice(0, 3)];
  }
  if (kind === 'lament') {
    if (ctx.plague) return [`The ${ctx.plague} came to ${home}`, 'No bells rang and no one sang', 'Who will bury the dead?', `Weep for the children of ${home}`];
    return [`${ctx.fallen} is no more`, 'Its towers are dust', 'Who now remembers its kings?', 'Weep, for the glory is gone'];
  }
  if (kind === 'war') return [`We marched to ${ctx.place}`, 'We did not turn back', ctx.general ? `Sing of ${ctx.general}` : 'Sing of the fallen', 'The banners fly in the wind'];
  // anthem
  const out = [`${ctx.root}, land of our fathers`];
  if (ctx.broke) out.push(`We broke the chains of ${ctx.broke}`);
  if (ctx.battle) out.push(`Remember ${ctx.battle}`);
  out.push(ctx.coastal ? `From ${ctx.capital} to the sea` : `From ${ctx.capital} to the mountains`);
  out.push(ctx.free ? 'Free and united we stand' : ctx.deity ? `${ctx.deity} keep our land` : 'Long may our land endure');
  if (ctx.golden) out.push('Your glory shines like the sun');
  return out.slice(0, 4);
}

const TITLES = {
  folk: (x) => [`The Song of ${x.home}`, `Home to ${x.home}`, `By the Door in ${x.home}`],
  hymn: (x) => [`Hymn to ${x.deity}`],
  lament: (x) => (x.plague ? [`Lament for the Dead of the ${x.plague}`] : [`Lament for ${x.fallen}`]),
  war: (x) => [`The March to ${x.place}`],
  anthem: (x) => [`${x.root} Forever`, `Arise, ${x.root}!`, `Song of ${x.root}`, `Our ${x.root}`],
};

/** the greatest victory of a set of realms: the won war with the most battles won, and its biggest battle */
function victory(st, ids) {
  let best = null;
  for (const w of Object.values(st.wars)) {
    if (w.end == null || !w.battles || !w.battles.length) continue;
    const side = w.att.some((id) => ids.has(id)) ? 'att' : w.def.some((id) => ids.has(id)) ? 'def' : null;
    if (!side || w.outcome !== (side === 'att' ? 'attacker' : 'defender')) continue;
    const won = w.battles.filter((b) => b.winner === side && ids.has(b.wNat));
    if (won.length && (!best || won.length > best.won.length)) best = { w, won };
  }
  if (!best) return null;
  const size = (b) => (b.attN || 0) + (b.defN || 0);
  return { w: best.w, b: best.won.reduce((a, x) => (size(x) > size(a) ? x : a), best.won[0]) };
}

/** the songs of a people (with the anthem of a given realm of theirs, if asked) */
export function songsOf(app, c, nation = null) {
  const st = app.sim.state, world = app.world;
  const t = traditionOf(app, c);
  const realm = realmOf(st, c, nation);
  const era = realm ? realm.era : app.sim.worldEra;
  const hm = homeOf(app, c);
  const theirs = new Set(Object.values(st.nations).filter((n) => n.culture === c.id).map((n) => n.id));
  const out = [];
  const add = (kind, ctx, src, sEra = era) => {
    const rng = new RNG(`song:${world.seed}:${c.id}:${kind}:${ctx.key || ''}`);
    const title = rng.pick(TITLES[kind]({ ...hm, ...ctx }));
    const names = ctx.names || [];
    const lines = lyricsFor(app, c, kind, { ...hm, ...ctx }, rng);
    const music = compose(t, kind, rng, sEra);
    out.push({ kind, title, titleNat: native(st, c, title, names), lyrics: lines.map((en) => ({ en, nat: native(st, c, en, names) })), src, ...music });
  };
  // a folk song of the land they were born in
  add('folk', { names: [hm.home] }, `a song of ${hm.pid >= 0 ? link('v', hm.pid, hm.home) : esc(hm.home)}, the land the ${esc(c.name)} were born in`);
  // a hymn to their god
  const faith = faithOf(st, c, hm.b);
  if (faith && faith.deity) add('hymn', { deity: faith.deity, names: [faith.deity], key: faith.id }, `sung to ${esc(faith.deity)}, god of ${faith.name ? link('r', faith.id, faith.name) : 'their faith'}`);
  // a lament: for the worst plague to reach them, or for a great realm of theirs that fell
  const plague = Object.values(st.diseases).filter((d) => d.nationsHit.some((id) => theirs.has(id))).sort((a, b) => b.deaths - a.deaths)[0];
  const fallen = Object.values(st.nations).filter((n) => !n.alive && theirs.has(n.id) && n.peakProvs >= 8 && n.fell != null).sort((a, b) => b.peakProvs - a.peakProvs)[0];
  if (plague && plague.deaths > 2e5) {
    const D = plague.name.replace(/^The /, '');
    add('lament', { plague: D, names: [D, hm.home], key: plague.name }, `for the ${esc(D)}, which broke out in Year ${fmtInt(yearOf(plague.start))} and killed ${fmtInt(Math.round(plague.deaths / 1000) * 1000)} in all`);
  } else if (fallen) {
    add('lament', { fallen: fallen.root || fallen.name, names: [fallen.root || fallen.name], key: fallen.id }, `for ${nm(fallen).replace(fallen.name, link('n', fallen.id, fallen.name))}, which fell in Year ${fmtInt(yearOf(fallen.fell))}`);
  }
  // a war song for their greatest victory
  const best = victory(st, theirs);
  if (best) {
    const { w, b } = best;
    const place = st.provinces[b.prov] ? st.provinces[b.prov].name : b.name.replace(/^(Second )?Battle of /, '');
    const gen = b.wGen != null && st.people[b.wGen] ? st.people[b.wGen].name : null;
    add('war', { place, general: gen, names: [place, gen || ''], key: w.id }, `for the ${link('w', w.id, w.name)} (${fmtInt(yearOf(w.start))}–${fmtInt(yearOf(w.end))}) and the ${esc(b.name)}${gen ? `, won by ${link('p', b.wGen, gen)}` : ''}`);
  }
  // the anthem of their realm, from the Age of Enlightenment
  if (realm && realm.era >= 5) {
    const root = realm.root || realm.name;
    const ind = Object.values(st.wars).find((w) => w.cb === 'independence' && w.att[0] === realm.id && w.outcome === 'attacker');
    const over = ind && st.nations[ind.def[0]] ? st.nations[ind.def[0]] : null;
    const vic = victory(st, new Set([realm.id]));
    const bname = vic && st.provinces[vic.b.prov] ? st.provinces[vic.b.prov].name : null;
    const cap = st.provinces[realm.capital];
    const ELECT = new Set(['democracy', 'republic', 'citystate', 'merchant', 'socialist', 'federation']);
    const ctx = { root, capital: cap ? cap.name : root, coastal: !!(cap && world.provinces[cap.id].coastal), broke: over ? over.root || over.name : null, battle: bname, free: ELECT.has(realm.gov), deity: faith && faith.deity, golden: !!realm.golden, names: [root, cap ? cap.name : '', over ? over.root || over.name : '', bname || '', faith && faith.deity ? faith.deity : ''], key: realm.id };
    add('anthem', ctx, `the anthem of ${nm(realm).replace(realm.name, link('n', realm.id, realm.name))}`);
    if (nation) out.unshift(out.pop());
  }
  return { tradition: t, songs: out, era };
}

// ---------- the staff ----------

const SHARP = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]];
const FLAT = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
const FLATTISH = new Set(['aeolian', 'dorian', 'phrygian', 'pentaMin', 'harmMinor']);

export function staffSVG(song, narrow = false) {
  const M = METERS[song.meter];
  const spell = FLATTISH.has(song.mode) ? FLAT : SHARP;
  const perRow = narrow ? 2 : 4;
  const rows = Math.ceil(song.bars / perRow);
  const W = narrow ? 360 : 640, LG = 8, rowH = 84;
  const parts = [];
  let i = 0, pos = 0;
  const bx = (bar) => { const r = Math.floor(bar / perRow), k = bar % perRow; const x0 = r === 0 ? 52 : 14; const bw = (W - x0 - 8) / perRow; return [x0 + k * bw, bw, r]; };
  for (let r = 0; r < rows; r++) {
    const y0 = 20 + r * rowH;
    for (let l = 0; l < 5; l++) parts.push(`<line x1="6" x2="${W - 6}" y1="${y0 + l * LG}" y2="${y0 + l * LG}" class="sf-l"/>`);
    parts.push(`<line x1="6" x2="6" y1="${y0}" y2="${y0 + 4 * LG}" class="sf-l"/>`);
  }
  parts.push(`<text x="30" y="${20 + 2 * LG - 1}" class="sf-ts">${M.sig[0]}</text><text x="30" y="${20 + 4 * LG - 1}" class="sf-ts">${M.sig[1]}</text>`);
  for (let b = 0; b < song.bars; b++) {
    const [x0, bw, r] = bx(b);
    const y0 = 20 + r * rowH, yb = y0 + 4 * LG;
    const last = b === song.bars - 1;
    parts.push(`<line x1="${x0 + bw}" x2="${x0 + bw}" y1="${y0}" y2="${yb}" class="sf-l${last ? ' sf-end' : ''}"/>`);
    pos = 0;
    while (i < song.notes.length && song.notes[i].bar === b) {
      const n = song.notes[i];
      const x = x0 + 12 + (pos / M.bar) * (bw - 20);
      const pc = n.m % 12, oct = Math.floor(n.m / 12) - 1;
      const [letter, acc] = spell[pc];
      const sp = oct * 7 + letter;
      const y = yb - (sp - 30) * (LG / 2);
      let g = '';
      for (let L = 28; L >= sp; L -= 2) g += `<line x1="${x - 8}" x2="${x + 8}" y1="${yb - (L - 30) * (LG / 2)}" y2="${yb - (L - 30) * (LG / 2)}" class="sf-l"/>`;
      for (let L = 40; L <= sp; L += 2) g += `<line x1="${x - 8}" x2="${x + 8}" y1="${yb - (L - 30) * (LG / 2)}" y2="${yb - (L - 30) * (LG / 2)}" class="sf-l"/>`;
      if (acc) g += `<text x="${x - 13}" y="${y + 4}" class="sf-acc">${acc > 0 ? '♯' : '♭'}</text>`;
      const open = n.dur >= 4;
      g += `<ellipse cx="${x}" cy="${y}" rx="4.6" ry="3.4" transform="rotate(-20 ${x} ${y})" class="${open ? 'sf-open' : 'sf-head'}"/>`;
      if (n.dur < 8) {
        const up = sp < 34;
        const sx = up ? x + 4.2 : x - 4.2, sy2 = up ? y - 26 : y + 26;
        g += `<line x1="${sx}" x2="${sx}" y1="${y}" y2="${sy2}" class="sf-st"/>`;
        if (n.dur === 1) g += up ? `<path d="M${sx} ${sy2} q8 6 6 16" class="sf-fl"/>` : `<path d="M${sx} ${sy2} q8 -6 6 -16" class="sf-fl"/>`;
      }
      if (n.dur === 3 || n.dur === 6) g += `<circle cx="${x + 8.5}" cy="${y - (sp % 2 === 0 ? 2 : 0)}" r="1.5" class="sf-dot"/>`;
      parts.push(`<g class="sn" data-i="${i}">${g}</g>`);
      pos += n.dur;
      i++;
    }
  }
  return `<svg class="sf" viewBox="0 0 ${W} ${rows * rowH + 6}" role="img" aria-label="The tune written out on a staff">${parts.join('')}</svg>`;
}

// ---------- playing ----------

function brass(ctx, t, dur, f, vel, out, rev) {
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = f;
  const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = f; o2.detune.value = 7;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.1;
  lp.frequency.setValueAtTime(f * 1.5, t); lp.frequency.linearRampToValueAtTime(f * 6, t + 0.06); lp.frequency.setTargetAtTime(f * 3.2, t + 0.06, 0.2);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.04); g.gain.setTargetAtTime(vel * 0.7, t + 0.04, 0.2); g.gain.setTargetAtTime(0, t + dur, 0.06);
  const send = ctx.createGain(); send.gain.value = 0.35;
  o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(out); g.connect(send); send.connect(rev);
  o1.start(t); o2.start(t); o1.stop(t + dur + 0.6); o2.stop(t + dur + 0.6);
}

let current = null;
export function stopSong() {
  if (!current) return;
  const c = current;
  current = null;
  c.stop();
}

function playSong(app, song, card, onEnd) {
  stopSong();
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  const ctx = new AC();
  const m = new Music(app);
  m.seed = 4242;
  const { master, rev } = m._chain(ctx);
  master.gain.value = 0.6;
  const spe = 60 / song.tempo / 2;
  const t0 = ctx.currentTime + 0.2;
  let t = t0;
  const starts = [];
  const barStart = [];
  for (const n of song.notes) {
    if (barStart[n.bar] == null) barStart[n.bar] = t;
    starts.push(t);
    const d = n.dur * spe;
    if (song.voice === 'brass') brass(ctx, t, d * 0.92, 440 * Math.pow(2, (n.m - 69) / 12), 0.2, master, rev);
    else m._voice(ctx, song.voice, t, d * 0.95, 440 * Math.pow(2, (n.m - 69) / 12), song.voice === 'organ' ? 0.12 : 0.17, master, rev);
    t += d;
  }
  const end = t;
  const M = METERS[song.meter];
  song.chords.forEach((ch, b) => {
    const bs = barStart[b];
    if (bs == null) return;
    const bd = M.bar * spe;
    if (song.pad === 'drone' ? b % 2 === 0 : true) for (const mm of ch) m._voice(ctx, song.pad, bs, song.pad === 'drone' ? Math.min(bd * 2, end - bs) : bd, 440 * Math.pow(2, (mm - 69) / 12), song.pad === 'organ' ? 0.05 : 0.06, master, rev);
    if (song.drums) for (const s of M.strong) m._drum(ctx, bs + s * spe, s === 0 ? 0.5 : 0.3, master);
  });
  const bg = app.music && app.music.on ? app.music : null;
  if (bg) bg.setVolume(0.05);
  const timers = starts.map((st, k) => setTimeout(() => {
    const prev = card.querySelector('.sn.on');
    if (prev) prev.classList.remove('on');
    const el = card.querySelector(`.sn[data-i="${k}"]`);
    if (el) el.classList.add('on');
  }, Math.max(0, (st - ctx.currentTime) * 1000)));
  timers.push(setTimeout(() => stopSong(), (end - ctx.currentTime + 1.6) * 1000));
  current = {
    stop() {
      for (const tm of timers) clearTimeout(tm);
      try { master.gain.setTargetAtTime(0, ctx.currentTime, 0.08); } catch (e) { /* closed */ }
      setTimeout(() => { try { ctx.close(); } catch (e) { /* closed */ } }, 500);
      if (bg) bg.setVolume(app.prefs.musicVol);
      const on = card.querySelector('.sn.on');
      if (on) on.classList.remove('on');
      if (onEnd) onEnd();
    },
  };
  return true;
}

// ---------- the page ----------

const KIND = { folk: 'Folk song', hymn: 'Hymn', lament: 'Lament', war: 'War song', anthem: 'Anthem' };

function songCard(s, i, narrow) {
  const M = METERS[s.meter];
  return `<div class="sg-card" data-card="${i}">
    <div class="sg-top"><button class="btn small sg-play" data-song="${i}" aria-label="Play ${esc(s.title)}">▶ Play</button>
      <div><div class="sg-kind">${KIND[s.kind]} · ${M.sig[0]}/${M.sig[1]} · ${esc(MODE_NAME[s.mode] || s.mode)}</div>
      <div class="sg-title"><i>${esc(s.titleNat)}</i> — ${esc(s.title)}</div></div></div>
    ${staffSVG(s, narrow)}
    <div class="sg-lyr">${s.lyrics.map((l) => `<div><i>${esc(l.nat)}</i><span class="muted"> — ${esc(l.en)}</span></div>`).join('')}</div>
    <div class="muted sg-src">${s.src ? `${s.src.charAt(0).toUpperCase()}${s.src.slice(1)}.` : ''}</div>
  </div>`;
}

function traditionText(app, c, t) {
  const st = app.sim.state;
  const M = METERS[t.meter];
  const par = t.from != null ? st.cultures[t.from] : null;
  const how = t.leap > 0.33 ? 'leap boldly from note to note' : t.leap < 0.18 ? 'move gently, step by step' : 'move mostly by step, with the odd leap';
  let s = `The ${esc(c.name)} sing in ${MODE_NAME[t.mode]}, mostly in ${M.sig[0]}/${M.sig[1]} time; their tunes ${how}${t.drone ? ', over a humming drone' : ''}. Most of their songs open with the same little figure.`;
  if (par) s += ` They learned their music from the ${link('c', par.id, par.name)}${t.changed.length ? `, but changed its ${t.changed.join(' and ')}` : ''} — listen for the old figure, slightly altered.`;
  return s;
}

export function openSongs(app, cid, nid = null) {
  const st = app.sim.state;
  const c = st.cultures[cid];
  if (!c) return;
  const nation = nid != null ? st.nations[nid] : null;
  let res;
  try { res = songsOf(app, c, nation); } catch (e) { console.error(e); return; }
  const { songs, tradition } = res;
  app.showOverlay(`<div class="sg-head"><h1 style="font-size:20px">Songs of the ${esc(c.name)}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 10px">${traditionText(app, c, tradition)}</p>
    ${songs.map((s, i) => songCard(s, i, window.innerWidth < 560)).join('')}`);
  const el = document.getElementById('overlay-card');
  el.style.width = 'min(720px, 100%)';
  el.onclick = (ev) => {
    if (ev.target.closest('[data-close-overlay]')) { stopSong(); app.hideOverlay(); return; }
    const b = ev.target.closest('[data-song]');
    if (b) {
      const playing = b.classList.contains('primary');
      stopSong();
      if (playing) return;
      const card = b.closest('.sg-card');
      const ok = playSong(app, songs[+b.dataset.song], card, () => { b.classList.remove('primary'); b.textContent = '▶ Play'; });
      if (ok) { b.classList.add('primary'); b.textContent = '■ Stop'; }
      return;
    }
    const a = ev.target.closest('a.lk');
    if (a) { ev.preventDefault(); stopSong(); app.hideOverlay(); app.navigate(a.dataset.k, +a.dataset.id); }
  };
  app.achieve('songs');
}
