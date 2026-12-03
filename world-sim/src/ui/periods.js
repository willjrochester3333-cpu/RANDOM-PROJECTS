// Named periods of history ("the Sheinene Hegemony", "the Warring States", "the Great Dying"),
// derived from the yearly world statistics, the great epidemics and the fall of realms.
// Thresholds are relative to the world's own history (plus sane minimums), so each world gets
// a mix of periods. Quiet stretches are named after the era and the leading power of the day.
// Computed on demand and cached.
import { yearOf, needsArticle } from '../sim/core.js';
import { ERAS } from '../sim/data.js';
import { ordinalWord } from '../core/util.js';

const WIN = 25; // years per analysis window

const shortName = (name) => String(name)
  .replace(/^(Kingdom|Empire|Republic|Chiefdom|Tribes|City|Free City|Holy State|Theocracy|Great Horde|Most Serene Republic|United Kingdom|Commonwealth|National Republic|Directorate|People's Republic) of (the )?/, '')
  .replace(/ (Empire|Republic|Chiefdom|Tribes|Horde|Merchant Republic|Federation|State|Socialist Union|Military Government|Confederation|Union)$/, '');

function nameAt(n, year) {
  if (n.nameHistory) for (const h of n.nameHistory) if (yearOf(h.until) > year) return h.name;
  return n.name;
}
const nlink = (n, y) => { if (!n) return 'a forgotten realm'; const nm = nameAt(n, y); return `${needsArticle(nm) ? 'the ' : ''}[[n:${n.id}|${nm}]]`; };
const shortOf = (n, y) => (n ? (n.root && n.root.length > 2 ? n.root : shortName(nameAt(n, y))) : '?');

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

let cache = { key: '', periods: [] };

export function historyPeriods(st) {
  const stats = st.history.stats;
  const key = `${st.worldName}:${stats.length}:${stats.length ? stats[stats.length - 1].y : 0}:${st.events.length}`;
  if (cache.key === key) return cache.periods;
  const periods = compute(st);
  cache = { key, periods };
  return periods;
}

/** The period a year falls in (or null). */
export function periodAt(st, year) {
  return historyPeriods(st).find((p) => year >= p.y0 && (p.y1 == null || year <= p.y1)) || null;
}

function compute(st) {
  const stats = st.history.stats;
  if (stats.length < 3) return [];
  const lastY = stats[stats.length - 1].y;
  // ---- per-window measurements
  const wins = [];
  let si = 0;
  for (let y0 = 1; y0 <= lastY; y0 += WIN) {
    const y1 = Math.min(lastY, y0 + WIN - 1);
    const es = [];
    while (si < stats.length && stats[si].y <= y1) { if (stats[si].y >= y0) es.push(stats[si]); si++; }
    if (!es.length) continue;
    const topCount = new Map(), popOf = new Map();
    let share1 = 0, share2 = 0, wars = 0, nations = 0, pop = 0, era = 0;
    for (const e of es) {
      const t0 = e.top[0], t1 = e.top[1];
      if (t0) { share1 += t0[1] / Math.max(1, e.pop); topCount.set(t0[0], (topCount.get(t0[0]) || 0) + 1); }
      if (t1) share2 += t1[1] / Math.max(1, e.pop);
      for (const [id, p] of e.top.slice(0, 3)) popOf.set(id, (popOf.get(id) || 0) + p);
      wars += e.wars; nations += e.nations; pop += e.pop; era = Math.max(era, e.era || 0);
    }
    const n = es.length;
    const top = [...topCount.entries()].sort((a, b) => b[1] - a[1]);
    const lead = [...popOf.entries()].sort((a, b) => b[1] - a[1]);
    wins.push({
      y0, y1, era, share1: share1 / n, share2: share2 / n, top1: top[0] ? top[0][0] : -1, topSteady: top[0] ? top[0][1] / n : 0,
      lead1: lead[0] ? lead[0][0] : -1, lead2: lead[1] ? lead[1][0] : -1,
      war: wars / Math.max(1, nations), pop: pop / n, growth: es[es.length - 1].pop / Math.max(1, es[0].pop),
      plague: 0, plagueDis: null, falls: 0,
    });
  }
  if (!wins.length) return [];
  const winOf = (y) => Math.min(wins.length - 1, Math.max(0, Math.floor((y - 1) / WIN)));
  for (const d of Object.values(st.diseases)) {
    const w = wins[winOf(yearOf(d.start))];
    if (!w) continue;
    w.plague += d.deaths / Math.max(1, w.pop);
    if (!w.plagueDis || d.deaths > w.plagueDis.deaths) w.plagueDis = d;
  }
  for (const e of st.events) if (e.k === 'nation_fall' && e.imp >= 4) { const w = wins[winOf(yearOf(e.t))]; if (w) w.falls++; }
  // ---- relative thresholds
  const q = (k, p) => { const a = wins.map(k).sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
  const short = wins.length < 8; // young worlds: absolute thresholds only
  const hegHi = short ? 0.2 : Math.max(0.12, q((w) => w.share1, 0.85));
  const pairHi = short ? 0.3 : Math.max(0.2, q((w) => w.share1 + w.share2, 0.8));
  const warHi = short ? 0.04 : Math.max(0.02, q((w) => w.war, 0.82));
  const warLo = short ? 0.004 : q((w) => w.war, 0.18);
  const growLo = short ? 0.95 : Math.min(0.98, q((w) => w.growth, 0.1));
  const plagueHi = short ? 0.1 : Math.max(0.08, q((w) => w.plague, 0.92));
  for (const w of wins) {
    const ratio = w.share1 / Math.max(0.001, w.share2);
    if (w.plague >= plagueHi) { w.cls = 'dying'; w.key = 0; }
    else if (w.share1 >= hegHi && ratio >= 1.35 && w.topSteady >= 0.7) { w.cls = 'hegemony'; w.key = w.top1; }
    else if (w.share1 + w.share2 >= pairHi && ratio < 1.25) { w.cls = 'rivalry'; w.key = [w.lead1, w.lead2].sort((a, b) => a - b).join('-'); }
    else if (w.growth <= growLo || w.falls >= 2) { w.cls = 'decline'; w.key = 0; }
    else if (w.war >= warHi) { w.cls = 'strife'; w.key = 0; }
    else if (w.war <= warLo && w.growth > 1.01) { w.cls = 'peace'; w.key = 0; }
    else { w.cls = 'many'; w.key = 0; }
  }
  // ---- merge runs; absorb short runs into their neighbours
  // rivalries that share a great power belong to one age (the Age of the Three Powers...)
  const same = (a, b) => a.cls === b.cls && (a.key === b.key || (a.cls === 'rivalry' && [...b.members].some((m) => a.members.has(m))));
  const join = (a, b) => { a.y1 = b.y1; a.wins.push(...b.wins); if (a.members && b.members) for (const m of b.members) a.members.add(m); };
  let runs = [];
  for (const w of wins) {
    const r = { cls: w.cls, key: w.key, y0: w.y0, y1: w.y1, wins: [w], members: w.cls === 'rivalry' ? new Set(String(w.key).split('-')) : null };
    const last = runs[runs.length - 1];
    if (last && same(last, r)) join(last, r);
    else runs.push(r);
  }
  for (let pass = 0; pass < 4; pass++) {
    const out = [];
    for (let i = 0; i < runs.length; i++) {
      const r = runs[i];
      const prev = out[out.length - 1];
      const len = r.y1 - r.y0 + 1;
      const keep = r.cls === 'dying' || r.cls === 'hegemony' || r.cls === 'rivalry' || i === runs.length - 1 || len >= 75;
      if (prev && same(prev, r)) { join(prev, r); continue; }
      if (prev && !keep && prev.cls !== 'dying') { join(prev, r); continue; }
      out.push(r);
    }
    runs = out;
  }
  // ---- names
  const used = new Map();
  const uniq = (base) => {
    const k = used.get(base) || 0;
    used.set(base, k + 1);
    return k === 0 ? base : base.replace(/^The /, `The ${ordinalWord(k + 1)} `);
  };
  const usedEra = new Set();
  return runs.map((r, i) => {
    let name, desc;
    const ym = Math.round((r.y0 + r.y1) / 2);
    const lead = (() => { const c = new Map(); for (const w of r.wins) c.set(w.lead1, (c.get(w.lead1) || 0) + 1); const b = [...c.entries()].sort((a, b) => b[1] - a[1])[0]; return b ? st.nations[b[0]] : null; })();
    switch (r.cls) {
      case 'hegemony': {
        const n1 = st.nations[r.key];
        const nm = n1 ? shortOf(n1, ym) : 'Magna';
        const share = Math.round(100 * Math.max(...r.wins.map((w) => w.share1)));
        name = uniq(n1 && n1.adj && i % 3 !== 1 ? `The ${n1.adj} Hegemony` : `Pax ${/[aeiou]$/i.test(nm) ? nm : nm + 'a'}`);
        desc = `${cap(nlink(n1, ym))} was by far the greatest power in the world, ruling up to ${share}% of all its people.`;
        break;
      }
      case 'rivalry': {
        const freq = new Map();
        for (const w of r.wins) if (w.cls === 'rivalry') for (const id of String(w.key).split('-')) freq.set(id, (freq.get(id) || 0) + 1);
        const ns = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => st.nations[+id]).filter(Boolean).slice(0, 4);
        if (ns.length <= 2) {
          const [a, b] = ns;
          name = uniq(`The Age of ${shortOf(a, ym)} and ${shortOf(b, ym)}`);
          desc = `Two great powers, ${nlink(a, ym)} and ${nlink(b, ym)}, overshadowed all others.`;
        } else {
          name = uniq(ns.length === 3 ? 'The Age of the Three Powers' : 'The Age of the Great Powers');
          desc = `${ns.length === 3 ? 'Three' : 'A handful of'} great powers vied for first place: ${ns.map((n) => nlink(n, ym)).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`;
        }
        break;
      }
      case 'dying': {
        let d = null, share = 0;
        for (const w of r.wins) { share += w.plague; if (w.plagueDis && (!d || w.plagueDis.deaths > d.deaths)) d = w.plagueDis; }
        const pct = Math.round(100 * share);
        name = pct >= 18 && !used.has('The Great Dying') ? uniq('The Great Dying') : d ? uniq(`The Time of the ${d.name.replace(/^The /, '')}`) : uniq('The Plague Years');
        desc = `${d ? `[[d:${d.id}|${d.name.replace(/^The /, '')}]]` : 'Pestilence'}${r.wins.length > 1 ? ' and other epidemics' : ''} swept the world, killing about ${pct}% of its people.`;
        if (d) desc = 'The ' + desc;
        break;
      }
      case 'decline': name = uniq(r.y1 - r.y0 >= 100 ? 'The Dark Age' : 'The Great Decline'); desc = 'Realms fell apart, trade withered and the world grew poorer and emptier.'; break;
      case 'strife': name = uniq(i % 2 ? 'The Time of Troubles' : 'The Warring States'); desc = `War followed war; no power was strong enough to keep the peace${lead ? `, though ${nlink(lead, ym)} came closest` : ''}.`; break;
      case 'peace': name = uniq('The Long Peace'); desc = 'Few wars, growing towns and full granaries.'; break;
      default: {
        const era = ERAS[r.wins[Math.floor(r.wins.length / 2)].era] || ERAS[0];
        if (!usedEra.has(era.name)) { usedEra.add(era.name); name = `The ${era.name}`; }
        else if (!usedEra.has('Late ' + era.name) && !/^Age of/.test(era.name)) { usedEra.add('Late ' + era.name); name = `The Late ${era.name}`; }
        else name = uniq(lead ? `The Age of ${shortOf(lead, ym)}` : 'The Age of Many Realms');
        desc = `Many realms rose and fell${lead ? `; the greatest of them was ${nlink(lead, ym)}` : ''}.`;
      }
    }
    return { name, desc, cls: r.cls, y0: r.y0, y1: r.y1 >= lastY ? null : r.y1 };
  });
}
