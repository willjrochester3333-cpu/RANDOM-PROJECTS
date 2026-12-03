// The night sky: one sky of stars over the whole world, but every people draws its own figures in
// it and names them in its own tongue — after the beasts and tools of the land where it was born,
// its gods, and the heroes of its real history. Daughter peoples keep some of their parents'
// star-figures, with the old names worn down by the same sound changes as the rest of their speech.
// The star nearest the pole, by which travellers steer, has a name of its own.
import { RNG } from '../core/rng.js';
import { makeWord } from '../lang/language.js';
import { yearOf } from '../sim/core.js';
import { esc, link } from './dom.js';
import { lineage, evolveWord } from './tongues.js';

const N_STARS = 240;
let starCache = null;

/** the same stars for every people of a world: positions on a round chart and brightness */
export function starsOf(world) {
  if (starCache && starCache.seed === world.seed) return starCache.stars;
  const rng = new RNG(`sky:${world.seed}`);
  const stars = [];
  for (let i = 0; i < N_STARS; i++) {
    const r = Math.sqrt(rng.next()) * 0.95, a = rng.next() * Math.PI * 2;
    const m = Math.min(6, 1 + Math.pow(rng.next(), 0.55) * 5); // few bright stars, many faint ones
    stars.push({ i, x: Math.cos(a) * r, y: Math.sin(a) * r, m });
  }
  stars.push({ i: N_STARS, x: rng.range(-0.04, 0.04), y: rng.range(-0.04, 0.04), m: 1.6 }); // the pole star
  starCache = { seed: world.seed, stars };
  return stars;
}

const BEASTS = {
  cold: ['Bear', 'Wolf', 'Elk', 'Owl', 'Seal', 'Reindeer'],
  dry: ['Camel', 'Scorpion', 'Lion', 'Vulture', 'Jackal', 'Gazelle'],
  tropic: ['Crocodile', 'Jaguar', 'Parrot', 'Serpent', 'Elephant', 'Monkey'],
  temperate: ['Bull', 'Ram', 'Boar', 'Eagle', 'Hare', 'Stag'],
  sea: ['Whale', 'Crab', 'Dolphin', 'Great Fish'],
  steppe: ['Horse', 'Falcon', 'Rider'],
};
const TOOLS = ['Plough', 'Spear', 'Bow', 'Crown', 'Loom', 'Cauldron', 'Sickle', 'Drum', 'Ladder', 'Cradle', 'Hearth', 'Sword'];
const SEA_TOOLS = ['Ship', 'Net', 'Anchor', 'Oar'];
const FIGURES = ['Hunter', 'Weaver', 'Twins', 'Old Mother', 'Shepherd', 'Bride', 'Smith', 'Archer', 'Lovers', 'Dancer'];
const cap = (w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : '');

/** where and what a people was when it first became a people (from the history keyframes) */
export function birthOf(st, world, c) {
  const kfs = st.history && st.history.keyframes ? st.history.keyframes : [];
  const by = c.born ? yearOf(c.born) : 0;
  let provs = [], rels = new Map();
  for (const k of kfs) {
    if (k.y < by || !k.culture) continue;
    k.culture.forEach((cu, i) => { if (cu === c.id) { provs.push(i); const r = k.religion ? k.religion[i] : -1; if (r >= 0) rels.set(r, (rels.get(r) || 0) + 1); } });
    if (provs.length) break;
  }
  if (!provs.length) for (const p of st.provinces) if (p.culture === c.id) { provs.push(p.id); if (p.religion >= 0) rels.set(p.religion, (rels.get(p.religion) || 0) + 1); }
  let t = 0, coast = 0, steppe = 0;
  for (const id of provs) { const wp = world.provinces[id]; t += wp.avgTemp; if (wp.coastal) coast++; if (wp.mainBiome === 5) steppe++; }
  const n = provs.length || 1;
  t /= n;
  const top = [...rels.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    clim: !provs.length ? 'temperate' : t < 4 ? 'cold' : t > 22 ? 'tropic' : t > 16 ? 'dry' : 'temperate',
    sea: coast / n > 0.3 || !!c.seafaring, steppe: steppe / n > 0.3,
    rel: top ? st.religions[top[0]] : null,
    provs,
  };
}

/** star-figures for a people: a few nearby stars joined by lines, each with a meaning and a native name */
function figuresFor(st, world, c, stars, depth = 0) {
  const par = c.parent != null && st.cultures[c.parent] && depth < 40 ? st.cultures[c.parent] : null;
  const parent = par ? figuresFor(st, world, par, stars, depth + 1) : null;
  const rng = new RNG(`figures:${world.seed}:${c.id}`);
  const nrng = new RNG(`starnames:${world.seed}:${c.id}`);
  // keep some of the parents' figures, saying their names the new way
  const figs = parent ? parent.figs.filter(() => rng.chance(0.6)).map((f) => ({ ...f, inherited: true, word: evolveWord(st, c, f.word), from: par.id })) : [];
  const used = new Set(figs.flatMap((f) => f.stars));
  const want = figs.length + Math.max(3, 9 - figs.length);
  const bright = stars.filter((s) => s.m <= 3 && !used.has(s.i) && Math.hypot(s.x, s.y) > 0.12);
  rng.shuffle(bright);
  const own = [];
  for (const a of bright) {
    if (figs.length + own.length >= want) break;
    if (used.has(a.i)) continue;
    const chain = [a.i];
    const lines = [];
    const len = rng.int(3, 7);
    let cur = a;
    const taken = new Set([a.i]);
    for (let k = 1; k < len; k++) {
      const near = stars.filter((s) => !used.has(s.i) && !taken.has(s.i) && s.m <= 5 && Math.hypot(s.x - cur.x, s.y - cur.y) < 0.2)
        .sort((p, q) => Math.hypot(p.x - cur.x, p.y - cur.y) - Math.hypot(q.x - cur.x, q.y - cur.y));
      if (!near.length) break;
      const nx = near[Math.min(near.length - 1, rng.int(0, 1))];
      const from = chain.length > 2 && rng.chance(0.25) ? chain[rng.int(0, chain.length - 2)] : cur.i;
      lines.push([from, nx.i]);
      chain.push(nx.i);
      taken.add(nx.i);
      cur = nx;
    }
    if (chain.length < 3) continue;
    for (const i of chain) used.add(i);
    own.push({ stars: chain, lines, inherited: false });
  }
  // meanings: beasts and tools of the land the people was born in, a few figures of their own; then
  // a god of their faith and the first great heroes of their history take over some of them
  const b = birthOf(st, world, c);
  const pool = [...BEASTS[b.clim], ...(b.sea ? BEASTS.sea : []), ...(b.steppe ? BEASTS.steppe : []), ...TOOLS, ...(b.sea ? SEA_TOOLS : []), ...FIGURES]
    .filter((m) => !figs.some((f) => f.meaning === `the ${m}`));
  for (const f of own) {
    const k = nrng.int(0, Math.max(0, pool.length - 1));
    f.meaning = `the ${pool.splice(k, 1)[0] || 'Wanderer'}`;
    f.base = f.meaning;
    f.special = nrng.next();
  }
  const special = [];
  if (b.rel && b.rel.deity && b.rel.type !== 'philosophy') special.push({ meaning: `the Throne of ${b.rel.deity}`, kind: 'god' });
  for (const h of c.starHeroes || []) special.push({ meaning: `the Shield of ${h.name}`, kind: 'hero', person: h.id });
  const slots = own.slice().sort((p, q) => p.special - q.special);
  special.forEach((sp, i) => { if (slots[i] && slots[i].special < 0.45) { slots[i].meaning = sp.meaning; slots[i].person = sp.person; slots[i].kind = sp.kind; } });
  for (const f of own) {
    f.word = '';
    try { f.word = cap(makeWord(c.lang, new RNG(`starname:${c.id}:${f.meaning}`), 2, 3)); } catch (e) { f.word = ''; }
    delete f.special;
  }
  let pole = parent ? evolveWord(st, c, parent.pole) : '';
  if (!pole) { try { pole = cap(makeWord(c.lang, new RNG(`pole:${world.seed}:${c.id}`), 2, 3)); } catch (e) { pole = ''; } }
  return { figs: [...figs, ...own], pole };
}

const cache = new Map();
export function skyOf(app, c) {
  const st = app.sim.state, world = app.world;
  const stars = starsOf(world);
  // what a people sees changes only when one of its line sets a new hero among the stars, or when
  // the record of its birth is first written down
  const lin = lineage(st, c);
  const by = c.born ? yearOf(c.born) : 0;
  const kf = (st.history.keyframes || []).some((k) => k.y >= by) ? 1 : 0;
  const key = `${world.seed}:${c.id}:${kf}:${lin.map((x) => (x.starHeroes || []).length).join('')}`;
  if (!cache.has(key)) {
    if (cache.size > 300) cache.clear();
    cache.set(key, figuresFor(st, world, c, stars));
  }
  const { figs, pole } = cache.get(key);
  return { stars, figs, pole };
}

export function skySVG(app, c, size = 340) {
  const { stars, figs } = skyOf(app, c);
  const R = size / 2 - 8, C = size / 2;
  const X = (s) => (C + s.x * R).toFixed(1), Y = (s) => (C + s.y * R).toFixed(1);
  const gid = `sky-g-${c.id}-${Math.floor(Math.random() * 1e6)}`;
  let s = `<defs><radialGradient id="${gid}"><stop offset="0" stop-color="#1d2b55"/><stop offset="1" stop-color="#090e22"/></radialGradient></defs>`;
  s += `<circle cx="${C}" cy="${C}" r="${R + 5}" fill="url(#${gid})" stroke="#c8a24a" stroke-width="1.5"/>`;
  s += `<ellipse cx="${C}" cy="${C}" rx="${(R * 0.98).toFixed(1)}" ry="${(R * 0.24).toFixed(1)}" fill="#9fb4ea" opacity="0.08" transform="rotate(-28 ${C} ${C})"/>`;
  for (const f of figs) for (const [a, b] of f.lines) s += `<line x1="${X(stars[a])}" y1="${Y(stars[a])}" x2="${X(stars[b])}" y2="${Y(stars[b])}" stroke="${f.inherited ? '#8fb0ee' : '#e8c87a'}" stroke-width="1.1" opacity="0.8"/>`;
  for (const st of stars) s += `<circle cx="${X(st)}" cy="${Y(st)}" r="${Math.max(0.5, 2.7 - st.m * 0.38).toFixed(2)}" fill="#fff" opacity="${Math.max(0.3, 1.1 - st.m * 0.12).toFixed(2)}"/>`;
  const p = stars[stars.length - 1];
  s += `<circle cx="${X(p)}" cy="${Y(p)}" r="5.5" fill="none" stroke="#e8c87a" stroke-width="0.9"/>`;
  for (const f of figs) {
    const pts = f.stars.map((i) => stars[i]);
    const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length, cy = pts.reduce((a, q) => a + q.y, 0) / pts.length;
    const lx = Math.max(30, Math.min(size - 30, C + cx * R)), ly = Math.max(14, Math.min(size - 8, C + cy * R + 13));
    s += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" class="sky-lab${f.inherited ? ' old' : ''}">${esc(f.word || f.meaning)}</text>`;
  }
  return `<svg class="sky" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(`The night sky as the ${c.name} see it`)}">${s}</svg>`;
}

export function skyHTML(app, c) {
  const { figs, pole } = skyOf(app, c);
  if (!figs.length) return '';
  const st = app.sim.state;
  const lin = lineage(st, c);
  const anyOld = figs.some((f) => f.inherited);
  const item = (f) => {
    const src = f.inherited && st.cultures[f.from] ? `, handed down from the ${esc(st.cultures[f.from].name)}` : '';
    const who = f.person != null && st.people[f.person] ? ` · ${link('p', f.person, st.people[f.person].name)}` : '';
    return `<li><b>${esc(f.word || '—')}</b> <span class="muted">“${esc(f.meaning)}”${src}</span>${who}</li>`;
  };
  return `<div class="sky-wrap">${skySVG(app, c)}</div>
    <p class="muted sky-note">The same stars shine on every people; these are the figures the ${esc(c.name)} see in them${lin.length > 1 && anyOld ? ' — blue ones were handed down from older peoples, gold ones are their own' : ''}. They steer by the pole star, which they call <b>${esc(pole)}</b>.</p>
    <ul class="list sky-list">${figs.map(item).join('')}</ul>`;
}
