// An excavation: a trench dug down through a town's past, newest layer on top. Each layer is a
// stretch of the place's real history (who ruled it, which people lived there, which faith they
// kept), with the finds the record would leave behind: sherds in the people's own style, a stone
// inscribed with the town's name of the time in its people's script, coins of the rulers, debris
// of the battles fought there, burnt layers from sacks and fires, ash from eruptions, silt from
// floods, plague pits, and the foundations or fragments of its wonders.
import { RNG } from '../core/rng.js';
import { yearOf, TICKS_PER_YEAR, needsArticle, faithArticle } from '../sim/core.js';
import { ERAS } from '../sim/data.js';
import { clamp, roman, fmtInt, fmtPop } from '../core/util.js';
import { esc, link } from './dom.js';
import { coinSVG } from './coins.js';
import { writeSVG } from './scripts.js';
import { openBattle } from './battle.js';

const W = 760;
const theN = (n) => `${needsArticle(n.name) ? 'the ' : ''}${link('n', n.id, n.name)}`;
const theR = (r) => `${faithArticle(r.name) ? 'the ' : ''}${link('r', r.id, r.name)}`;

const POTS = ['painted with zigzags', 'cord-marked', 'with a burnished black slip', 'painted with spirals', 'stamped with rosettes', 'with red bands', 'incised with fish', 'painted with birds', 'with a green glaze', 'with a cream slip and brown lines'];
const WEAPONS = [
  'sling stones and bronze arrowheads', 'iron arrowheads and a broken sword', 'arrowheads and a dented helmet', 'crossbow bolts and a spur',
  'lead shot and a breastplate', 'musket balls and a bayonet', 'rifle cartridges and buttons from a uniform', 'shell fragments and a gas-mask filter',
  'shell casings and a tank track link', 'drone fragments and spent casings', 'scorched alloy plates',
];
const RUBBISH = [
  'loom weights and spindle whorls', 'oil lamps and a bronze pin', 'a bone comb and a glass bead', 'a lead seal and a pilgrim flask',
  'glazed tiles and a brass thimble', 'clay pipes and a porcelain cup', 'stoneware bottles and a pocket knife', 'enamel signs and a tin toy',
  'bottle tops and a transistor', 'plastic toys and a cracked phone', 'a shard of smart-glass',
];
const DEVOTION = {
  folk: 'a carved spirit figure', polytheist: 'a small bronze figure of a god', monotheist: 'a pilgrim token stamped with the holy sign',
  dualist: 'a lamp from a fire-altar', philosophy: 'a writing tablet with a maxim scratched on it', mystic: 'a string of prayer beads',
};

function eraAt(st, y) {
  const s = st.history.stats;
  if (!s || !s.length) return 0;
  let lo = 0, hi = s.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m].y <= y) lo = m; else hi = m - 1; }
  return s[lo].era || 0;
}

function nameAt(pr, y) {
  const old = (pr.oldNames || []).slice().sort((a, b) => a.until - b.until);
  for (const o of old) if (o.until > y * TICKS_PER_YEAR) return o.name;
  return pr.name;
}

/** the layers of a place's past: stretches where the same people lived under the same realm */
export function siteLayers(app, pid) {
  const st = app.sim.state;
  const pr = st.provinces[pid];
  const now = yearOf(st.tick);
  const kfs = st.history.keyframes || [];
  const pts = [];
  for (const k of kfs) pts.push({ y: k.y, o: k.owner[pid], c: k.culture[pid], r: k.religion[pid] });
  for (const d of st.history.deltas || []) for (let i = 0; i < d.ch.length; i += 2) if (d.ch[i] === pid) pts.push({ y: d.y, o: d.ch[i + 1] });
  pts.sort((a, b) => a.y - b.y);
  let cur = { o: pr.owner, c: pr.culture, r: pr.religion };
  if (kfs.length) cur = { o: kfs[0].owner[pid], c: kfs[0].culture[pid], r: kfs[0].religion[pid] };
  const segs = [{ y0: pts.length ? Math.min(1, pts[0].y) : 1, o: cur.o, c: cur.c, r: cur.r }];
  for (const p of pts) {
    const o = p.o, c = p.c != null ? p.c : cur.c, r = p.r != null ? p.r : cur.r;
    if (o !== cur.o || c !== cur.c) segs.push({ y0: p.y, o, c, r });
    else if (r !== cur.r) segs[segs.length - 1].r2 = r;
    cur = { o, c, r };
  }
  if (pr.owner !== cur.o || pr.culture !== cur.c) { // changed since the last keyframe: date it halfway
    const lastK = kfs.length ? kfs[kfs.length - 1].y : 1;
    segs.push({ y0: clamp(Math.round((lastK + now) / 2), segs[segs.length - 1].y0 + 1, now - 1), o: pr.owner, c: pr.culture, r: pr.religion });
  }
  for (let i = 0; i < segs.length; i++) segs[i].y1 = i + 1 < segs.length ? segs[i + 1].y0 : now;
  // a new age leaves a new layer even where nothing else changed
  const ageYears = [];
  let prevEra = null;
  for (const s of st.history.stats || []) { if (prevEra != null && s.era !== prevEra) ageYears.push(s.y); prevEra = s.era; }
  let L = [];
  for (const sg of segs.filter((x) => x.y1 > x.y0)) {
    let y0 = sg.y0;
    for (const ay of ageYears) if (ay > y0 + 30 && ay < sg.y1 - 30) { L.push({ ...sg, y0, y1: ay }); y0 = ay; }
    L.push({ ...sg, y0 });
  }
  // fold away brief stretches, then keep at most twelve layers
  const merge = (i, j) => { // merge j into i (neighbours); the longer one gives the layer its people and realm
    const a = L[i], b = L[j];
    const keep = (a.y1 - a.y0) >= (b.y1 - b.y0) ? a : b;
    const m = { ...keep, y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1), others: [...(a.others || []), ...(b.others || []), keep === a ? b.o : a.o].filter((o) => o !== keep.o) };
    L.splice(Math.min(i, j), 2, m);
  };
  for (let guard = 0; guard < 500; guard++) {
    const short = L.findIndex((s, i) => s.y1 - s.y0 < 20 && L.length > 1 && i < L.length - 1);
    if (short < 0) break;
    merge(short, short > 0 && (short === L.length - 1 || L[short - 1].y1 - L[short - 1].y0 < L[short + 1].y1 - L[short + 1].y0) ? short - 1 : short + 1);
  }
  while (L.length > 12) {
    let best = 0;
    for (let i = 1; i < L.length; i++) if (L[i].y1 - L[i].y0 < L[best].y1 - L[best].y0) best = i;
    merge(best, best === 0 ? 1 : best === L.length - 1 ? best - 1 : (L[best - 1].y1 - L[best - 1].y0 < L[best + 1].y1 - L[best + 1].y0 ? best - 1 : best + 1));
  }
  return L;
}

function classify(text) {
  if (/earthquake/i.test(text)) return 'quake';
  if (/erupt|exploded in a cataclysmic/i.test(text)) return 'ash';
  if (/Floods? swept|flood/i.test(text)) return 'silt';
  if (/Great Fire|burned|burnt|sacked|razed|put to the torch|raided|plundered/i.test(text)) return 'burn';
  return null;
}

export function digSite(app, pid) {
  const st = app.sim.state;
  const pr = st.provinces[pid];
  const layers = siteLayers(app, pid);
  const rng = new RNG(`dig:${pid}:${pr.name}`);
  const evs = st.events.filter((e) => e.loc === pid);
  const battles = [];
  for (const w of Object.values(st.wars)) (w.battles || []).forEach((b, i) => { if (b.prov === pid) battles.push({ w, b, i }); });
  const wonders = Object.values(st.wonders).filter((w) => w.prov === pid);
  const people = Object.values(st.people);

  // find the material of each layer
  const usedCoins = new Set();
  for (const L of layers) {
    const r2 = new RNG(`dig:${pid}:${L.y0}`);
    L.era = eraAt(st, Math.round((L.y0 + L.y1) / 2));
    L.name = nameAt(pr, Math.round((L.y0 + L.y1) / 2));
    L.finds = []; L.marks = [];
    const cul = st.cultures[L.c], rel = st.religions[L.r], nat = L.o >= 0 ? st.nations[L.o] : null;
    const tag = (y) => (y - L.y0) / Math.max(1, L.y1 - L.y0);
    // everyday rubbish and pottery
    if (cul) L.finds.push({ icon: 'sherd', color: cul.color, html: `${L.era >= 6 ? 'Broken crockery' : 'Sherds of pottery'} in the ${link('c', cul.id, cul.name)} style, ${POTS[(cul.id * 3 + L.era) % POTS.length]}` });
    L.finds.push({ icon: 'bits', html: RUBBISH[clamp(L.era, 0, RUBBISH.length - 1)].replace(/^./, (c) => c.toUpperCase()) });
    if (rel && r2.chance(0.7)) L.finds.push({ icon: 'idol', html: `${DEVOTION[rel.type] || DEVOTION.folk}, left by followers of ${theR(rel)}`.replace(/^./, (c) => c.toUpperCase()) });
    // an inscription in the people's script
    if (cul && L.era >= 1 && r2.chance(0.75)) {
      L.finds.push({ icon: 'stone', html: `A stone inscribed with the town's name, <b>${esc(L.name)}</b>, in the ${esc(cul.name)} script: <span class="dig-ins">${writeSVG(st, cul, L.name, 18, L.name)}</span>` });
    }
    // coins of the rulers of the time
    if (nat && L.era >= 1) {
      const rulers = people.filter((p) => (p.titles || []).some((t) => t.nation === nat.id && t.from <= L.y1 * TICKS_PER_YEAR && (t.to == null ? st.tick : t.to) >= L.y0 * TICKS_PER_YEAR))
        .sort((a, b) => (usedCoins.has(a.id) - usedCoins.has(b.id)) || (b.fame || 0) - (a.fame || 0)).slice(0, 2);
      for (const p of rulers) usedCoins.add(p.id);
      for (const p of rulers) L.finds.push({ icon: 'coin', coin: coinSVG(p, nat, L.era, 34), html: `A coin of ${link('p', p.id, p.name)}${p.epithet ? ' ' + esc(p.epithet) : ''}` });
    }
    // battles
    for (const { w, b, i } of battles) {
      const y = yearOf(b.t);
      if (y < L.y0 || y >= L.y1 + (L === layers[layers.length - 1] ? 1 : 0)) continue;
      if (L.finds.filter((f) => f.icon === 'arms').length >= 2) break;
      L.finds.push({ icon: 'arms', html: `${WEAPONS[clamp(eraAt(st, y), 0, WEAPONS.length - 1)].replace(/^./, (c) => c.toUpperCase())} from the <a class="lk" href="#" data-battle="${w.id}:${i}">${esc(b.name)}</a> (Year ${fmtInt(y)})` });
    }
    // fires, sacks, quakes, ash and floods
    for (const e of evs) {
      const y = yearOf(e.t);
      if (y < L.y0 || y >= L.y1 + (L === layers[layers.length - 1] ? 1 : 0)) continue;
      const k = classify(e.text);
      if (!k || L.marks.length >= 3) continue;
      L.marks.push({ k, t: tag(y), y });
      const txt = {
        burn: `A black layer of ash and charcoal from ${/Great Fire/.test(e.text) ? 'the Great Fire' : /raided/.test(e.text) ? 'a raid' : 'the burning of the town'} in Year ${fmtInt(y)}`,
        ash: `A band of grey ash from the eruption of Year ${fmtInt(y)}`,
        silt: `A band of river silt left by the floods of Year ${fmtInt(y)}`,
        quake: `Fallen masonry from the earthquake of Year ${fmtInt(y)}`,
      }[k];
      L.finds.push({ icon: k, html: txt });
    }
    // plague pits
    for (const d of Object.values(st.diseases)) {
      const y = yearOf(d.start);
      if (y < L.y0 || y >= L.y1 || !(d.origin === pid || ((d.nationsHit || []).includes(L.o) && d.deaths > 300000))) continue;
      if (L.marks.some((m) => m.k === 'pit') || !r2.chance(d.origin === pid ? 1 : 0.3)) continue;
      L.marks.push({ k: 'pit', t: tag(y), y });
      L.finds.push({ icon: 'pit', html: `A burial pit dug in haste during ${link('d', d.id, d.name.replace(/^The /, 'the '))} (Year ${fmtInt(y)})` });
    }
    // wonders
    for (const w of wonders) {
      const yb = yearOf(w.built);
      if (yb >= L.y0 && yb < L.y1) L.finds.push({ icon: 'found', html: `The foundations of the ${esc(w.name)}, begun in Year ${fmtInt(yb)}` });
      if (w.destroyed) { const yd = yearOf(w.destroyed); if (yd >= L.y0 && yd < L.y1) { L.finds.push({ icon: 'frag', html: `Fallen fragments of the ${esc(w.name)}, destroyed in Year ${fmtInt(yd)}` }); L.marks.push({ k: 'rubble', t: tag(yd), y: yd }); } }
    }
  }
  return { layers, svg: trenchSVG(st, pr, layers, rng) };
}

const SOILS = [[138, 106, 74], [170, 136, 96], [104, 82, 62], [182, 150, 110], [124, 108, 88], [158, 112, 78], [92, 74, 58], [172, 146, 112]];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
const f1 = (v) => Math.round(v * 10) / 10;
const hex2rgb = (h) => (typeof h === 'string' && h[0] === '#' ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : Array.isArray(h) ? h : [128, 110, 90]);

function icon(kind, x, y, color, rng) {
  switch (kind) {
    case 'sherd': return `<path d="M${f1(x - 6)} ${f1(y + 2)} Q${f1(x)} ${f1(y - 6)} ${f1(x + 7)} ${f1(y)} L${f1(x + 4)} ${f1(y + 4)} Q${f1(x)} ${f1(y)} ${f1(x - 4)} ${f1(y + 5)} Z" fill="${css(mix(hex2rgb(color), [180, 90, 60], 0.4))}" stroke="#3a2a1a" stroke-width="0.5"/>`;
    case 'coin': return `<circle cx="${f1(x)}" cy="${f1(y)}" r="4" fill="#c9a24a" stroke="#7a5a1a" stroke-width="0.8"/>`;
    case 'stone': return `<rect x="${f1(x - 8)}" y="${f1(y - 5)}" width="16" height="10" fill="#b8b2a4" stroke="#6a6458" stroke-width="0.6" transform="rotate(${f1(rng.range(-12, 12))} ${f1(x)} ${f1(y)})"/><path d="M${f1(x - 5)} ${f1(y - 1)} h3 m2 0 h4 M${f1(x - 5)} ${f1(y + 2)} h5 m2 0 h2" stroke="#4a463e" stroke-width="0.8"/>`;
    case 'arms': return `<path d="M${f1(x)} ${f1(y - 5)} L${f1(x + 3)} ${f1(y + 3)} L${f1(x - 3)} ${f1(y + 3)} Z" fill="#4a4a4e"/><circle cx="${f1(x + 9)}" cy="${f1(y + 1)}" r="2.2" fill="#3a3a3e"/>`;
    case 'idol': return `<path d="M${f1(x)} ${f1(y - 7)} a2.5 2.5 0 1 1 0.1 0 M${f1(x - 3)} ${f1(y - 3)} L${f1(x + 3)} ${f1(y - 3)} L${f1(x + 2)} ${f1(y + 6)} L${f1(x - 2)} ${f1(y + 6)} Z" fill="#8a6a3a" stroke="#4a3a1a" stroke-width="0.5"/>`;
    case 'bits': return `<circle cx="${f1(x)}" cy="${f1(y)}" r="2" fill="#d8d0bc"/><circle cx="${f1(x + 6)}" cy="${f1(y + 2)}" r="1.5" fill="#6a7a8a"/><rect x="${f1(x - 6)}" y="${f1(y + 1)}" width="4" height="2" fill="#e8e0d0"/>`;
    case 'found': return `<rect x="${f1(x - 14)}" y="${f1(y - 4)}" width="10" height="8" fill="#a8a294" stroke="#5a564c" stroke-width="0.5"/><rect x="${f1(x - 3)}" y="${f1(y - 4)}" width="10" height="8" fill="#a8a294" stroke="#5a564c" stroke-width="0.5"/><rect x="${f1(x + 8)}" y="${f1(y - 4)}" width="10" height="8" fill="#a8a294" stroke="#5a564c" stroke-width="0.5"/>`;
    case 'frag': return `<rect x="${f1(x - 10)}" y="${f1(y - 3)}" width="18" height="6" rx="3" fill="#d8d2c4" transform="rotate(-18 ${f1(x)} ${f1(y)})"/><rect x="${f1(x + 6)}" y="${f1(y - 2)}" width="8" height="5" fill="#cfc8b8"/>`;
    default: return '';
  }
}

function trenchSVG(st, pr, layers, rng) {
  const top = 46;
  const thick = layers.map((L) => clamp(20 + Math.sqrt(L.y1 - L.y0) * 3, 26, 74));
  const total = thick.reduce((a, b) => a + b, 0);
  const H = top + total + 46;
  const wavePts = (y, amp) => Array.from({ length: 13 }, (_, i) => [(W * i) / 12, y + rng.range(-amp, amp)]);
  const pathOf = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${f1(p[0])} ${f1(p[1])}`).join(' ');
  const wave = (y, amp) => pathOf(wavePts(y, amp));
  let s = `<rect width="${W}" height="${top}" fill="#cfe0ea"/><rect y="${top - 8}" width="${W}" height="10" fill="#6f9a4a"/>`;
  // a few houses of the present on the surface
  for (let i = 0; i < 7; i++) { const x = 120 + i * 80 + rng.range(-20, 20), h = rng.range(10, 24); s += `<rect x="${f1(x)}" y="${f1(top - 8 - h)}" width="${f1(rng.range(14, 26))}" height="${f1(h)}" fill="#b8a888"/><path d="M${f1(x - 2)} ${f1(top - 8 - h)} l${f1(9)} -7 l${f1(10)} 7 z" fill="#8a5a3a"/>`; }
  // layers, newest on top
  let y = top;
  const order = layers.slice().reverse();
  const bounds = [];
  order.forEach((L, k) => {
    const t = thick[layers.length - 1 - k];
    const cul = st.cultures[L.c];
    const base = mix(SOILS[(layers.length - 1 - k) % SOILS.length], hex2rgb(cul ? cul.color : '#8a7a6a'), 0.1);
    const upper = k === 0 ? [[0, y], [W, y]] : bounds[k - 1];
    const lower = wavePts(y + t, 3);
    bounds.push(lower);
    // the layer: along its upper boundary, then back along its lower one
    s += `<path d="${pathOf(upper)} ${lower.slice().reverse().map((p) => `L${f1(p[0])} ${f1(p[1])}`).join(' ')} Z" fill="${css(base)}"/>`;
    for (let i = 0; i < 26; i++) s += `<circle cx="${f1(rng.range(4, W - 4))}" cy="${f1(rng.range(y + 4, y + t - 4))}" r="${f1(rng.range(0.6, 1.8))}" fill="${css(mix(base, [60, 50, 40], 0.4))}" opacity="0.6"/>`;
    // event bands inside the layer (newer events higher up)
    for (const m of L.marks) {
      const yy = y + 4 + (1 - m.t) * (t - 8);
      if (m.k === 'burn') s += `<path d="${wave(yy, 1.2)} L${W} ${f1(yy + 4)} L0 ${f1(yy + 4)} Z" fill="#2a2420" opacity="0.85"/>` + Array.from({ length: 8 }, () => `<circle cx="${f1(rng.range(0, W))}" cy="${f1(yy + 2)}" r="1" fill="#e87a2a" opacity="0.8"/>`).join('');
      else if (m.k === 'ash') s += `<path d="${wave(yy, 1)} L${W} ${f1(yy + 5)} L0 ${f1(yy + 5)} Z" fill="#c8c6c0" opacity="0.95"/>`;
      else if (m.k === 'silt') s += `<path d="${wave(yy, 1)} L${W} ${f1(yy + 4)} L0 ${f1(yy + 4)} Z" fill="#b8b49a" opacity="0.9"/>`;
      else if (m.k === 'quake' || m.k === 'rubble') for (let i = 0; i < 10; i++) { const x = rng.range(20, W - 20); s += `<path d="M${f1(x)} ${f1(yy)} l${f1(rng.range(4, 9))} ${f1(rng.range(-2, 2))} l${f1(rng.range(-2, 2))} ${f1(rng.range(3, 6))} l${f1(-rng.range(4, 9))} 1 z" fill="#9a968c"/>`; }
      else if (m.k === 'pit') { const x = rng.range(160, W - 200); s += `<path d="M${f1(x)} ${f1(yy - 3)} L${f1(x + 70)} ${f1(yy - 3)} L${f1(x + 58)} ${f1(yy + t * 0.45)} L${f1(x + 10)} ${f1(yy + t * 0.45)} Z" fill="#4a3a2e" opacity="0.8"/>` + Array.from({ length: 7 }, () => `<rect x="${f1(x + rng.range(14, 54))}" y="${f1(yy + rng.range(0, t * 0.35))}" width="${f1(rng.range(4, 9))}" height="1.6" rx="0.8" fill="#eee6d6" transform="rotate(${f1(rng.range(-30, 30))} ${f1(x + 34)} ${f1(yy + 6)})"/>`).join(''); }
    }
    // the finds, scattered in the layer
    L.finds.forEach((f, i) => {
      const fx = 150 + ((i + 0.5) / Math.max(1, L.finds.length)) * (W - 330) + rng.range(-20, 20);
      const fy = y + t / 2 + rng.range(-t / 4, t / 4);
      s += icon(f.icon, fx, fy, cul ? cul.color : '#8a7a6a', rng);
      f.n = i + 1;
    });
    // labels
    s += `<text x="${W - 10}" y="${f1(y + t / 2 - 2)}" text-anchor="end" class="dig-lab">${roman(layers.length - k)} · ${L.y0 <= 1 ? 'Year 1' : 'Year ' + fmtInt(L.y0)}–${L.y1 >= yearOf(st.tick) ? 'now' : fmtInt(L.y1)}</text><text x="${W - 10}" y="${f1(y + t / 2 + 11)}" text-anchor="end" class="dig-sub">${esc(L.name)}${cul ? ' · ' + esc(cul.name) : ''}</text>`;
    y += t;
  });
  // natural soil and bedrock below the first settlers
  s += `<path d="${pathOf(bounds[bounds.length - 1] || [[0, y], [W, y]])} L${W} ${H} L0 ${H} Z" fill="#c8b48a"/>`;
  for (let i = 0; i < 18; i++) { const x = rng.range(0, W), yy = rng.range(y + 18, H - 4); s += `<ellipse cx="${f1(x)}" cy="${f1(yy)}" rx="${f1(rng.range(6, 16))}" ry="${f1(rng.range(3, 7))}" fill="#9a9084"/>`; }
  s += `<text x="${W - 10}" y="${f1(y + 22)}" text-anchor="end" class="dig-sub">untouched soil and rock</text>`;
  // a measuring rod on the left, one band per metre
  for (let k = 0, yy = top; yy < H - 10; k++, yy += 40) s += `<rect x="12" y="${yy}" width="8" height="20" fill="${k % 2 ? '#f4f0e6' : '#c8402e'}"/><rect x="12" y="${yy + 20}" width="8" height="20" fill="${k % 2 ? '#c8402e' : '#f4f0e6'}"/>`;
  return `<svg class="dig" viewBox="0 0 ${W} ${f1(H)}" role="img" aria-label="${esc(`A cross-section of the excavation at ${pr.name}`)}">${s}</svg>`;
}

export function openDig(app, pid) {
  const st = app.sim.state;
  const pr = st.provinces[pid];
  if (!pr) return;
  const { layers, svg } = digSite(app, pid);
  if (app.achieve) app.achieve('dig');
  const now = yearOf(st.tick);
  const rows = layers.slice().reverse().map((L, k) => {
    const nat = L.o >= 0 ? st.nations[L.o] : null;
    const cul = st.cultures[L.c], rel = st.religions[L.r];
    const span = `${L.y0 <= 1 ? 'Year 1' : 'Year ' + fmtInt(L.y0)} – ${L.y1 >= now ? 'today' : 'Year ' + fmtInt(L.y1)}`;
    let who = cul ? `${L.y1 >= now ? 'the town' : 'a settlement'} of the ${link('c', cul.id, cul.name)} people` : 'a settlement';
    who += nat ? `, ruled by ${theN(nat)}` : L.o >= 0 ? ', ruled by a realm long forgotten' : ', with no state over them';
    if (rel) who += `; they kept ${theR(rel)}`;
    if (L.name !== pr.name) who += `; the town was then called <b>${esc(L.name)}</b>`;
    const others = [...new Set(L.others || [])].filter((o) => o >= 0 && st.nations[o]).slice(0, 3);
    if (others.length) who += `; for a time it also belonged to ${others.map((o) => theN(st.nations[o])).join(', ')}`;
    return `<div class="dig-layer"><h4>Layer ${roman(layers.length - k)} <span class="muted">· ${span}</span></h4><p><span class="dig-era">${esc(ERAS[L.era].name)}</span> — ${who}.</p><ul>${L.finds.map((f) => `<li>${f.coin ? `<span class="dig-coin">${f.coin}</span>` : ''}${f.html}.</li>`).join('')}</ul></div>`;
  }).join('');
  app.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">Digging at ${esc(pr.name)}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 8px">A trench cut down through ${fmtInt(now)} years of ${esc(pr.name)}: the newest layer on top, the first settlers at the bottom. Each band of the rod is a metre.</p>
    <div class="dig-wrap">${svg}</div>
    <div class="dig-layers">${rows}</div>`);
  const card = document.getElementById('overlay-card');
  card.style.width = 'min(820px, 100%)';
  card.onclick = (e) => {
    if (e.target.closest('[data-close-overlay]')) { app.hideOverlay(); return; }
    const b = e.target.closest('[data-battle]');
    if (b) { e.preventDefault(); const [w, i] = b.dataset.battle.split(':'); app.hideOverlay(); openBattle(app, +w, +i); return; }
    const l = e.target.closest('[data-k][data-id]');
    if (l) { e.preventDefault(); app.hideOverlay(); app.navigate(l.dataset.k, +l.dataset.id); }
  };
}
