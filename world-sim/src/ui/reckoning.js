// How each people counts its days and years: the shape of its year (twelve months of thirty days,
// twelve moons and six days of waiting, nine months of forty days, eighteen of twenty…), when the
// year begins in its land (the thaw, the rains, midwinter), what the months are named after (the
// seasons of the land it was born in, its star-figures, its god, its feasts — and great rulers it
// renamed months for, which the simulation records), its week, and the year it counts from: the
// founding of its first city, the creation of the world as its priests reckon it, a prophet's
// revelation, or simply the years of the reigning king. Daughter peoples keep their parents'
// calendar most of the time, the month names worn down by the same sound changes as their speech.
import { RNG } from '../core/rng.js';
import { makeWord } from '../lang/language.js';
import { yearOf, TICKS_PER_YEAR, rulerTitle, needsArticle, faithArticle } from '../sim/core.js';
import { monthsAt } from '../clock.js';
import { fmtInt, ordinal, numWord, clamp } from '../core/util.js';
import { esc, link } from './dom.js';
import { evolveWord } from './tongues.js';
import { birthOf, skyOf } from './sky.js';

const KINDS = {
  sun: { n: 12, len: () => 30, extra: 0, desc: 'twelve months of thirty days' },
  moon: { n: 12, len: (i) => (i % 2 ? 29 : 30), extra: 6, extraName: 'the days of waiting', desc: 'twelve months that follow the moon, of thirty and twenty-nine days by turns, and six days of waiting for the new moon before the year begins again' },
  nine: { n: 9, len: () => 40, extra: 0, desc: 'nine long months of forty days' },
  ten: { n: 10, len: () => 36, extra: 0, desc: 'ten months of thirty-six days' },
  eighteen: { n: 18, len: () => 20, extra: 0, desc: 'eighteen short months of twenty days' },
  six: { n: 6, len: () => 60, extra: 0, desc: 'six seasons of sixty days, each named for what the land is doing' },
};
const KIND_KEYS = ['sun', 'moon', 'nine', 'ten', 'eighteen', 'six'];
const KIND_W = [3, 3, 0.8, 1.2, 0.8, 1];

// what the land is doing in each month of the world's year, by the climate a people was born in
const SEASONS = {
  cold: ['Deep Snow', 'Hunger Moon', 'Thaw', 'Mud', 'Calving', 'White Nights', 'Berries', 'Hay', 'Rut', 'First Frost', 'Freeze', 'Long Dark'],
  temperate: ['Wolf Moon', 'Thaw', 'Sowing', 'Rains', 'Blossom', 'Midsummer', 'Hay', 'Harvest', 'Vintage', 'Falling Leaves', 'Frost', 'Long Night'],
  dry: ['Cool Winds', 'Green Shoots', 'Sowing', 'Lambing', 'Threshing', 'Fire', 'Dust', 'Dates', 'Wells', 'Rains', 'Flood', 'Planting'],
  tropic: ['Dry Wind', 'Haze', 'Burning', 'Waiting', 'First Rains', 'Great Rains', 'Flood', 'Mud', 'Green', 'Fruit', 'Harvest', 'Cool'],
};
// when the year begins (day of the world's 360-day year)
const NEW_YEAR = {
  cold: [[60, 'at the first thaw'], [345, 'at midwinter, when the days begin to lengthen']],
  temperate: [[75, 'at the spring equinox'], [345, 'at midwinter, when the days begin to lengthen'], [225, 'after the harvest is in']],
  dry: [[270, 'with the coming of the rains'], [75, 'at the spring equinox'], [300, 'when the river floods']],
  tropic: [[120, 'with the first rains'], [330, 'when the cool wind blows']],
};
const FEASTS = ['Feast of Lamps', 'Ancestors', 'Market', 'Oaths', 'Kings', 'Purification', 'Dead', 'Weddings', 'Fasting', 'Games', 'Masks', 'First Fruits', 'Bonfires', 'Kites'];
const REST = ['market day', 'day of rest', 'day sacred to the gods', 'day of the dead, when no one travels', 'day the courts sit', 'day of the bath-houses'];
const SEASON_COL = ['#9db4d4', '#a9c2d8', '#b5d39a', '#9fca83', '#c8db86', '#e9cf6d', '#e8b95a', '#e0a050', '#cf8f55', '#bf7f4f', '#a8a7c0', '#93a6c9'];

const cap = (w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : '');
const natLink = (n) => `${needsArticle(n.name) ? 'the ' : ''}${link('n', n.id, n.name)}`;
const lens = (cal) => cal.months.map((_, i) => KINDS[cal.kind].len(i));

function nameAt(pr, tick) {
  for (const o of pr.oldNames || []) if (o.until > tick) return o.name;
  return pr.name;
}

/** where a people's reckoning of the years begins */
function epochOf(app, c, rng, pcal, b, birthProvs) {
  const st = app.sim.state, world = app.world;
  const rel = b.rel;
  const draw = rng.next(), draw2 = rng.next(), off = rng.int(60, 760), off2 = rng.int(1800, 5800);
  if (rel && rel.founder != null && rel.founded && draw < 0.6) return { kind: 'prophet', y0: yearOf(rel.founded), rel: rel.id, person: rel.founder, reform: rel.parent != null };
  if (pcal && draw2 < 0.5) return { ...pcal.epoch, from: pcal.epoch.from ?? c.parent };
  if (draw2 < 0.75 || !(rel && rel.deity && rel.type !== 'philosophy')) {
    if (draw2 >= 0.9) return { kind: 'regnal' };
    // the founding of the people's first city: the best-placed place of the land it was born in
    const W = world.provinces;
    const site = (id) => (W[id].river ? 2 : 0) + (W[id].coastal ? 1 : 0) - W[id].mountainFrac * 2;
    const home = c.parent == null && c.seed != null && st.provinces[c.seed] ? c.seed
      : birthProvs.slice().sort((p, q) => site(q) - site(p) || p - q)[0];
    if (home == null || !st.provinces[home]) return { kind: 'regnal' };
    const y0 = c.parent == null ? 1 - off : Math.max(1, yearOf(c.born || 0));
    return { kind: 'founding', y0, prov: home, name: nameAt(st.provinces[home], Math.max(0, (y0 - 1) * TICKS_PER_YEAR)) };
  }
  return { kind: 'creation', y0: 1 - off2, rel: rel.id };
}

function honourWord(name, lang, seed) {
  let suf = '';
  try { suf = makeWord(lang, new RNG(`msuf:${seed}`), 1, 1).toLowerCase().replace(/[^a-z]/g, '').replace(/^[^aeiouy]+/, '').slice(0, 3); } catch (e) { suf = ''; }
  if (!suf) suf = 'a';
  let base = name.replace(/[^A-Za-z]/g, '');
  if (/[aeiouy]$/i.test(base) && /^[aeiouy]/.test(suf)) base = base.slice(0, -1);
  return cap(base + suf);
}

function build(app, c, depth = 0) {
  const st = app.sim.state, world = app.world;
  const par = c.parent != null && st.cultures[c.parent] && depth < 40 ? st.cultures[c.parent] : null;
  const pcal = par ? build(app, par, depth + 1) : null;
  const rng = new RNG(`reckon:${world.seed}:${c.id}`);
  const b = birthOf(st, world, c);
  const birthProvs = b.provs || [];
  const keep = pcal && rng.chance(0.75);
  let cal;
  if (keep) {
    cal = {
      kind: pcal.kind, ny: pcal.ny, nyText: pcal.nyText, week: pcal.week, rest: pcal.rest, from: par.id,
      months: pcal.months.map((m) => ({ ...m, word: evolveWord(st, c, m.word), was: m.was ? { ...m.was } : null })),
    };
    // a month or two renamed for a feast of their own
    cal.months.forEach((m, i) => {
      if (!m.honour && rng.chance(0.12)) {
        const f = rng.pick(FEASTS);
        if (cal.months.some((x) => x.meaning === `the ${f}`)) return;
        m.meaning = `the ${f}`; m.src = 'feast';
        m.word = cap(makeWord(c.lang, new RNG(`mname:${world.seed}:${c.id}:${i}:r`), 1, 2));
      }
    });
  } else {
    const kind = rng.weighted(KIND_KEYS, KIND_W);
    const [ny, nyText] = rng.pick(NEW_YEAR[b.clim]);
    const K = KINDS[kind];
    const stars = skyOf(app, c).figs.map((f) => f.base || f.meaning).filter((m) => !/^the (Shield|Throne) of/.test(m)).map((m) => m.replace(/^the /, ''));
    rng.shuffle(stars);
    const deity = b.rel && b.rel.deity && b.rel.type !== 'philosophy' ? b.rel.deity : null;
    const months = [];
    let start = 0, god = false;
    for (let i = 0; i < K.n; i++) {
      const L = K.len(i);
      const wm = Math.floor(((ny + start + L / 2) % 360) / 30);
      start += L;
      const season = SEASONS[b.clim][wm];
      const r = rng.next();
      let meaning, src = 'season';
      if (kind === 'six' || r < 0.5) meaning = `the ${season}`;
      else if (r < 0.75 && stars.length) { meaning = `the ${stars.pop()}`; src = 'star'; }
      else if (r < 0.84 && deity && !god) { meaning = `the month of ${deity}`; src = 'god'; god = true; }
      else { meaning = `the ${rng.pick(FEASTS)}`; src = 'feast'; }
      if (months.some((m) => m.meaning === meaning)) { meaning = `the ${season}`; src = 'season'; }
      const prev = months[months.length - 1];
      if (prev && prev.meaning === meaning) { prev.meaning = meaning.replace(/^the /, 'the Early '); meaning = meaning.replace(/^the /, 'the Late '); }
      else if (months.some((m) => m.meaning === meaning)) { meaning = `the ${rng.pick(FEASTS)}`; src = 'feast'; }
      months.push({ meaning, src, wm });
    }
    const used = new Set();
    months.forEach((m, i) => {
      let w = '';
      for (let k = 0; k < 6; k++) {
        try { w = cap(makeWord(c.lang, new RNG(`mname:${world.seed}:${c.id}:${i}:${k}`), 1, 2)); } catch (e) { w = `Month ${i + 1}`; }
        if (!used.has(w)) break;
      }
      used.add(w);
      m.word = w;
    });
    cal = { kind, ny, nyText, week: rng.pick([5, 6, 7, 8, 9, 10]), rest: rng.pick(REST), months, from: null };
  }
  cal.epoch = epochOf(app, c, new RNG(`epoch:${world.seed}:${c.id}`), pcal, b, birthProvs);
  // great rulers the people renamed months for (recorded when they died): high-summer months first
  const L = lens(cal);
  const mid = (i) => (cal.ny + L.slice(0, i).reduce((a, x) => a + x, 0) + L[i] / 2) % 360;
  (c.monthHonours || []).forEach((h, k) => {
    const target = 190 + 30 * k;
    const cands = cal.months.map((m, i) => i).filter((i) => !cal.months[i].honour);
    if (!cands.length) return;
    const dist = (i) => Math.min(Math.abs(mid(i) - target), 360 - Math.abs(mid(i) - target));
    const i = cands.sort((p, q) => dist(p) - dist(q))[0];
    const m = cal.months[i];
    m.was = { word: m.word, meaning: m.meaning };
    m.honour = { ...h, people: c.id };
    m.meaning = `${h.name}'s month`;
    m.src = 'honour';
    m.word = honourWord(h.name, c.lang, `${world.seed}:${c.id}`);
  });
  return cal;
}

const cache = new Map();
export function calendarOf(app, c) {
  const st = app.sim.state;
  const lin = [];
  for (let x = c, k = 0; x && k < 40; x = x.parent != null ? st.cultures[x.parent] : null, k++) lin.push(x);
  const by = c.born ? yearOf(c.born) : 0;
  const kf = (st.history.keyframes || []).some((k) => k.y >= by) ? 1 : 0;
  const key = `${app.world.seed}:${c.id}:${kf}:${lin.map((x) => `${(x.monthHonours || []).length}${(x.starHeroes || []).length}`).join('')}`;
  if (!cache.has(key)) {
    if (cache.size > 300) cache.clear();
    cache.set(key, build(app, c));
  }
  return cache.get(key);
}

/** the main realm of a people today (its largest, or the largest that rules most of its land) */
function realmOf(st, c) {
  let best = null;
  for (const n of Object.values(st.nations)) if (n.alive && n.culture === c.id && (!best || n.provs.length > best.provs.length)) best = n;
  if (best) return best;
  const m = new Map();
  for (const p of st.provinces) if (p.culture === c.id && p.owner >= 0) m.set(p.owner, (m.get(p.owner) || 0) + p.pop);
  const top = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? st.nations[top[0]] : null;
}

/** today's date as the people would write it */
export function theirDate(app, c) {
  const st = app.sim.state;
  const cal = calendarOf(app, c);
  let frac = 0;
  if (!app.catchup && !app.history && app.meta && app.meta.clock) frac = clamp(monthsAt(app.meta.clock, Date.now()) - st.tick, 0, 0.999);
  const doy = (st.tick % 12) * 30 + Math.floor(frac * 30);
  const Y = yearOf(st.tick);
  const t = (doy - cal.ny + 360) % 360;
  const L = lens(cal);
  let rest = t, mi = -1;
  for (let i = 0; i < L.length; i++) { if (rest < L[i]) { mi = i; break; } rest -= L[i]; }
  const day = rest + 1;
  const K = KINDS[cal.kind];
  const dayText = mi >= 0 ? `the ${ordinal(day)} day of ${cal.months[mi].word}` : `the ${ordinal(day)} of ${K.extraName || 'the days outside the year'}`;
  const short = mi >= 0 ? `${day} ${cal.months[mi].word}` : `${ordinal(day)} day of waiting`;
  const e = cal.epoch;
  let yearText = '', yearShort = '', n = 0;
  if (e.kind === 'regnal') {
    const realm = realmOf(st, c);
    const ruler = realm && realm.ruler != null ? st.people[realm.ruler] : null;
    if (ruler) {
      n = Math.floor((st.tick - realm.rulerSince) / TICKS_PER_YEAR) + 1;
      yearText = `in the ${ordinal(n)} year of ${esc(rulerTitle(realm, ruler))} ${link('p', ruler.id, ruler.name)} of ${natLink(realm)}`;
      yearShort = `year ${n} of ${esc(ruler.name)}`;
    }
  } else {
    n = Y - e.y0 + (doy >= cal.ny ? 1 : 0);
    yearShort = `year ${fmtInt(n)}`;
    if (e.kind === 'founding') yearText = `in the year ${fmtInt(n)} since the founding of ${link('v', e.prov, e.name)}`;
    else if (e.kind === 'creation') yearText = `in the year ${fmtInt(n)} since the creation of the world, as the priests of ${st.religions[e.rel] ? `${faithArticle(st.religions[e.rel].name) ? 'the ' : ''}${link('r', e.rel, st.religions[e.rel].name)}` : 'their faith'} reckon it`;
    else if (e.kind === 'prophet') {
      const p = st.people[e.person];
      const who = p ? link('p', p.id, p.name) : 'the founder';
      yearText = `in the ${ordinal(n)} year since ${e.reform ? `the reform of ${who}` : `the revelation of the prophet ${who}`}`;
    }
  }
  return { cal, mi, day, dayText, short, yearText, yearShort, n };
}

function arc(C, r0, r1, a0, a1) {
  const p = (r, a) => `${(C + r * Math.cos(a)).toFixed(1)} ${(C + r * Math.sin(a)).toFixed(1)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(r1, a0)} A${r1} ${r1} 0 ${large} 1 ${p(r1, a1)} L${p(r0, a1)} A${r0} ${r0} 0 ${large} 0 ${p(r0, a0)} Z`;
}

export function wheelSVG(app, c, size = 300) {
  const d = theirDate(app, c);
  const cal = d.cal;
  const C = size / 2, R1 = C - 4, R0 = C - 50;
  const L = lens(cal);
  const ang = (day) => -Math.PI / 2 + (day / 360) * Math.PI * 2;
  let s = `<circle cx="${C}" cy="${C}" r="${R1 + 2}" fill="var(--surface-2, #f3ead7)" stroke="var(--rule, #d8c9a8)"/>`;
  let start = 0;
  const fs = cal.months.length > 12 ? 7.5 : 9;
  cal.months.forEach((m, i) => {
    const a0 = ang(start), a1 = ang(start + L[i]);
    const wm = Math.floor(((cal.ny + start + L[i] / 2) % 360) / 30);
    s += `<path d="${arc(C, R0, R1, a0, a1)}" fill="${m.honour ? '#e2c46c' : SEASON_COL[wm]}" stroke="#fffaf0" stroke-width="1.2"${i === d.mi ? ' class="rk-now"' : ''}/>`;
    const am = (a0 + a1) / 2, rm = (R0 + R1) / 2;
    let deg = ((am * 180) / Math.PI + 90 + 360) % 360;
    if (deg > 90 && deg < 270) deg = (deg + 180) % 360;
    const x = C + rm * Math.cos(am), y = C + rm * Math.sin(am);
    s += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" transform="rotate(${deg.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})" text-anchor="middle" dominant-baseline="middle" class="rk-lab" style="font-size:${fs}px">${esc(m.word)}</text>`;
    start += L[i];
  });
  if (start < 360) s += `<path d="${arc(C, R0, R1, ang(start), ang(360))}" fill="#c9c2b4" stroke="#fffaf0" stroke-width="1.2"/>`;
  // today
  const t = (d.mi >= 0 ? L.slice(0, d.mi).reduce((a, x) => a + x, 0) : start) + d.day - 0.5;
  const at = ang(t);
  s += `<line x1="${C}" y1="${C}" x2="${(C + (R0 - 4) * Math.cos(at)).toFixed(1)}" y2="${(C + (R0 - 4) * Math.sin(at)).toFixed(1)}" stroke="var(--accent, #9b3b2a)" stroke-width="2" stroke-linecap="round"/>`;
  s += `<circle cx="${C}" cy="${C}" r="4" fill="var(--accent, #9b3b2a)"/>`;
  s += `<circle cx="${(C + (R1 + 0) * Math.cos(at)).toFixed(1)}" cy="${(C + (R1 + 0) * Math.sin(at)).toFixed(1)}" r="4" fill="var(--accent, #9b3b2a)" stroke="#fff" stroke-width="1.2"/>`;
  s += `<text x="${C}" y="${C - 22}" text-anchor="middle" class="rk-c1">${esc(d.short)}</text>`;
  if (d.yearShort) s += `<text x="${C}" y="${C + 30}" text-anchor="middle" class="rk-c2">${esc(d.yearShort)}</text>`;
  return `<svg class="rk-wheel" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(`The year of the ${c.name}`)}">${s}</svg>`;
}

export function reckoningHTML(app, c) {
  const st = app.sim.state;
  const d = theirDate(app, c);
  const cal = d.cal, K = KINDS[cal.kind];
  const from = cal.from != null && st.cultures[cal.from] ? st.cultures[cal.from] : null;
  const alive = st.provinces.some((p) => p.culture === c.id && p.pop > 0);
  const today = d.yearText
    ? `${alive ? 'Today' : 'Today, by the reckoning their scholars left behind'}, it is <b>${esc(d.dayText)}</b>, ${d.yearText}.`
    : `Today it is <b>${esc(d.dayText)}</b>; they count the years by the reigns of their kings, and have no king of their own.`;
  const eText = {
    founding: 'They count the years from the founding of their first city',
    creation: 'They count the years from the creation of the world',
    prophet: 'They count the years from the revelation that founded their faith',
    regnal: 'They have no fixed era, and count the years of each reign',
  }[cal.epoch.kind];
  const item = (m) => {
    let note = '';
    if (m.src === 'star') note = ', when that figure of their sky rises before dawn';
    else if (m.src === 'honour' && m.honour) {
      const p = st.people[m.honour.id], n = st.nations[m.honour.nation];
      note = ` — renamed in Year ${fmtInt(m.honour.y)} for ${p ? link('p', p.id, p.name) : esc(m.honour.name)}${n ? ` of ${natLink(n)}` : ''}${m.was ? `; it was once ${esc(m.was.word)}, “${esc(m.was.meaning)}”` : ''}`;
    }
    return `<li><b>${esc(m.word)}</b> <span class="muted">“${esc(m.meaning)}”${note}</span></li>`;
  };
  return `<div class="rk-wrap">${wheelSVG(app, c)}</div>
    <p class="rk-today">${today}</p>
    <p class="muted rk-note">The ${esc(c.name)} year has ${K.desc}, and begins ${esc(cal.nyText)}. Their week has ${numWord(cal.week)} days; the last is the ${esc(cal.rest)}. ${eText}${from ? `; the calendar itself they had from the ${link('c', from.id, from.name)}` : ''}.</p>
    <ul class="list rk-list">${cal.months.map(item).join('')}</ul>`;
}

/** a short date for a realm's page: "14 Rauway, year 1,212" */
export function theirDateShort(app, c) {
  const d = theirDate(app, c);
  return d.yearShort ? `${d.short}, ${d.yearShort}` : d.short;
}
