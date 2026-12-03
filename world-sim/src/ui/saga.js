// "A family through the ages": one ordinary family of a province, followed generation by
// generation from the first years of the world to today. Every life is shaped by what really
// happened there — the battles fought nearby, the wars of whoever ruled the valley, the plagues
// that reached it, famines, earthquakes, conquests and conversions.
// Computed on demand from the stored history (nothing is saved). Names, birth years and
// lifespans come from per-generation seeds, so the family stays the same between visits even
// as old chronicle entries are pruned.
import { RNG } from '../core/rng.js';
import { personName, familyName } from '../lang/language.js';
import { yearOf, TICKS_PER_YEAR, needsArticle, faithArticle } from '../sim/core.js';

// text here is chronicle markup (plain text + [[k:id|label]] links), escaped later by markup()
const esc = (s) => String(s ?? '').replace(/[[\]|]/g, '');
import { ERAS } from '../sim/data.js';
import { keyframeAt } from '../sim/history.js';
import { JOBS, cropsFor } from './lives.js';

// adult life expectancy (for those who survived childhood) by era
const LIFE = [54, 56, 55, 56, 58, 62, 64, 70, 74, 79, 86];
const CHILD_DEATH = [0.45, 0.42, 0.42, 0.4, 0.36, 0.3, 0.22, 0.1, 0.05, 0.02, 0.01];

const T = (y) => (y - 1) * TICKS_PER_YEAR; // first tick of a year

function nameAt(n, tick) {
  if (!n.nameHistory) return n.name;
  for (const h of n.nameHistory) if (h.until > tick) return h.name;
  return n.name;
}
function natRef(st, id, tick, cap = false) {
  if (id == null || id < 0) return cap ? 'Free tribes' : 'free tribes';
  const n = st.nations[id];
  if (!n) return cap ? 'A forgotten realm' : 'a forgotten realm';
  const nm = nameAt(n, tick);
  return `${needsArticle(nm) ? (cap ? 'The ' : 'the ') : ''}[[n:${n.id}|${esc(nm)}]]`;
}
const warRef = (w) => `the [[w:${w.id}|${esc(w.name.replace(/^The /, ''))}]]`;
const disRef = (d) => `the [[d:${d.id}|${esc(d.name.replace(/^The /, ''))}]]`;
const relRef = (r) => (r ? `${faithArticle(r.name) ? 'the ' : ''}[[r:${r.id}|${esc(r.name)}]]` : 'the old gods');

function worldEraAt(st, tick) {
  let e = 0;
  for (const h of st.eraHistory) if (h.tick <= tick && h.era > e) e = h.era;
  return e;
}

/** Build the whole lineage (cheap, stable). */
function lineage(st, world, provId, k, now) {
  const sk = new RNG(`saga:${world.seed}:${provId}:${k}`);
  const gens = [];
  let born = sk.int(1, 8);
  let i = 0;
  while (born <= now && i < 400) {
    const gender = sk.chance(0.5) ? 'f' : 'm';
    const parentAge = sk.int(18, 36); // age when the next in line is born
    const u = sk.next(); // lifespan draw
    const jobU = sk.next();
    gens.push({ i, born, gender, parentAge, u, jobU, childBorn: born + parentAge });
    born += parentAge;
    i++;
  }
  return gens;
}

function cultureAt(st, provId, year) {
  const kf = keyframeAt(st, Math.max(1, year));
  return kf ? kf.culture[provId] : st.provinces[provId].culture;
}
function religionAt(st, provId, year) {
  const kf = keyframeAt(st, Math.max(1, year));
  return kf ? kf.religion[provId] : st.provinces[provId].religion;
}

/**
 * Returns { title, sub, gens: [{ years, name, html }] } for the most recent `show` generations.
 */
export function familySaga(sim, world, provId, k = 0, show = 10) {
  const st = sim.state;
  const pr = st.provinces[provId], wp = world.provinces[provId];
  if (!pr || !wp) return null;
  const now = yearOf(st.tick);
  const gens = lineage(st, world, provId, k, now);
  if (!gens.length) return null;
  const area = new Set([provId, ...wp.nbrs]);
  // who ruled this province, year by year (keyframes + deltas, as in ownersAt)
  const tl = [];
  for (const kf of st.history.keyframes) tl.push([kf.y, 1, kf.owner[provId]]);
  for (const d of st.history.deltas) for (let i = 0; i < d.ch.length; i += 2) if (d.ch[i] === provId) tl.push([d.y, 0, d.ch[i + 1]]);
  tl.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const ownerAt = (y) => {
    if (!tl.length || y >= now) return y >= now ? pr.owner : -1;
    let lo = 0, hi = tl.length - 1, ans = 0;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (tl[mid][0] <= y) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return tl[ans][2];
  };

  // ---- indexes of what happened here
  const evs = st.events.filter((e) => e.loc != null && area.has(e.loc));
  const battles = [];
  for (const id in st.wars) {
    const w = st.wars[id];
    for (const b of w.battles) if (area.has(b.prov)) battles.push({ b, w });
  }
  battles.sort((a, b) => a.b.t - b.b.t);
  const wars = Object.values(st.wars).sort((a, b) => a.start - b.start);
  const plagues = Object.values(st.diseases).filter((d) => (d.footprint ? d.footprint.includes(provId) : d.hit ? d.hit[provId] : d.origin === provId)).sort((a, b) => a.start - b.start);
  const wonders = Object.values(st.wonders).filter((w) => w.prov === provId);

  // ---- family name follows the culture of the valley
  let famCul = cultureAt(st, provId, gens[0].born);
  const culOf = (id) => st.cultures[id] || st.cultures[pr.culture];
  let famName = familyName(culOf(famCul).lang, new RNG(`saga:${world.seed}:${provId}:${k}:fam:${famCul}`));
  const famNames = [famName];

  const from = Math.max(0, gens.length - show);
  const out = [];
  let prevOwner = null, prevJob = null, prevName = null;
  for (let gi = 0; gi < gens.length; gi++) {
    const g = gens[gi];
    // culture shift -> the family takes a new name (tracked for every generation so names stay stable)
    const cNow = cultureAt(st, provId, g.born);
    let renamed = null;
    if (cNow !== famCul && st.cultures[cNow]) {
      famCul = cNow;
      famName = familyName(culOf(famCul).lang, new RNG(`saga:${world.seed}:${provId}:${k}:fam:${famCul}`));
      famNames.push(famName);
      renamed = st.cultures[cNow];
    }
    const nr = new RNG(`saga:${world.seed}:${provId}:${k}:${g.i}:name`);
    g.name = `${personName(culOf(cNow).lang, nr, g.gender)} ${famName}`;
    const eraHere = Math.max(0, worldEraAt(st, T(g.born) - 40 * TICKS_PER_YEAR));
    g.era = eraHere;
    const natural = Math.round(LIFE[eraHere] + (g.u - 0.5) * 34);
    g.naturalDeath = g.born + Math.max(g.parentAge + 1, natural);
    if (gi < from) { prevName = g.name; continue; }

    const R = new RNG(`saga:${world.seed}:${provId}:${k}:${g.i}:life`);
    const she = g.gender === 'f';
    const They = she ? 'She' : 'He', they = she ? 'she' : 'he', their = she ? 'her' : 'his', them = she ? 'her' : 'him';
    const owner = ownerAt(g.born);
    // job
    const jobs = JOBS[Math.min(10, eraHere)];
    let job = jobs[Math.floor(g.jobU * jobs.length)];
    if (wp.coastal && g.jobU < 0.2 && eraHere < 6) job = 'fisher';
    let sameTrade = false;
    if (prevJob && g.jobU > 0.6 && jobs.includes(prevJob)) { job = prevJob; sameTrade = true; }
    prevJob = job;

    const lines = [];
    let death = null; // { y, text }
    const end = Math.min(g.naturalDeath, now);
    const canDie = (y) => y >= g.childBorn && y <= g.naturalDeath && y <= now;

    // birth & setting
    let intro = `${gi === 0 ? 'Born' : `${esc(prevName)}'s ${she ? 'daughter' : 'son'}, born`} in Year ${g.born}`;
    if (gi === gens.length - 1 || gi === from || owner !== prevOwner) intro += owner < 0 ? ', among the free clans of ' + esc(pr.name) : `, a subject of ${natRef(st, owner, T(g.born))}`;
    intro += '.';
    lines.push(intro);
    if (renamed) lines.push(`By now the family spoke the tongue of the ${esc(renamed.name)} and went by a new name: ${esc(famName)}.`);
    const jobLine = /farm|herder|shepherd/.test(job) ? `${They} worked the land like most people, raising ${cropsFor(wp)}.` : `${They} became ${/^[aeiou]/.test(job) ? 'an' : 'a'} ${esc(job)}${sameTrade ? `, like ${their} ${gens[gi - 1].gender === 'f' ? 'mother' : 'father'} before ${them}` : ''}.`;
    lines.push(jobLine);
    prevOwner = owner;

    // candidate life events (time-ordered later)
    const cands = [];
    // a battle nearby
    const bs = battles.filter((x) => yearOf(x.b.t) > g.born + 5 && yearOf(x.b.t) <= end);
    if (bs.length) {
      const { b, w } = bs.reduce((a, c) => (c.b.attN + c.b.defN > a.b.attN + a.b.defN ? c : a));
      const y = yearOf(b.t);
      const own = ownerAt(y);
      const fought = !she && y - g.born >= 16 && y - g.born <= 45 && (b.wNat === own || b.lNat === own) && R.chance(0.55);
      const nm = `the [[w:${w.id}|${esc(b.name)}]]`;
      if (fought && b.lNat === own && canDie(y) && R.chance(0.35)) death = { y, text: `${They} fell at ${nm} in Year ${y}, fighting for ${natRef(st, own, b.t)}, aged ${y - g.born}.` };
      else if (fought) cands.push({ y, text: `In Year ${y} ${they} stood in the line at ${nm} (${warRef(w)}) and came home alive.` });
      else cands.push({ y, text: R.pick([`In Year ${y} ${they} watched from a safe distance as armies fought ${nm}.`, `${They} was ${y - g.born} when ${nm} was fought nearby; the family hid until the armies had gone.`, `${They} never forgot ${nm} (Year ${y}): the dead lay in the fields for weeks.`]) });
    }
    // called up for the realm's wars
    if (!death && (!she || eraHere >= 7)) {
      const ws = wars.filter((w) => {
        const y = yearOf(w.start);
        if (y - g.born < 17 || y - g.born > 40 || y > end) return false;
        const own = ownerAt(y);
        return own >= 0 && (w.att.includes(own) || w.def.includes(own)) && (w.great || w.attLoss + w.defLoss > 5000);
      });
      if (ws.length && R.chance(0.7)) {
        const w = ws.reduce((a, c) => (c.attLoss + c.defLoss > a.attLoss + a.defLoss ? c : a));
        const y = yearOf(w.start);
        const own = ownerAt(y);
        const lost = (w.outcome === 'attacker' && w.def.includes(own)) || (w.outcome === 'defender' && w.att.includes(own));
        if (canDie(y + 1) && R.chance(w.great ? 0.3 : lost ? 0.2 : 0.1)) death = { y: y + 1, text: `${They} marched off to ${warRef(w)} in Year ${y} and never came back.` };
        else cands.push({ y, text: R.pick([`${They} was called to arms for ${warRef(w)} in Year ${y}${lost ? ' and came home from a lost war' : ''}.`, `In Year ${y} ${they} went to fight in ${warRef(w)}; ${their} letters home were kept for generations.`, `${They} served in ${warRef(w)}${lost ? ', and never spoke of it' : ' and came back with stories'}.`]) });
      }
    }
    // plagues
    const ps = plagues.filter((d) => yearOf(d.start) > g.born && yearOf(d.start) <= end);
    if (ps.length) {
      const d = ps.reduce((a, c) => (c.deaths > a.deaths ? c : a));
      const y = Math.min(end, yearOf(d.start) + R.int(0, 2));
      const risk = Math.min(0.5, (d.cfr || 0.1) * (d.severity === 2 ? 1.3 : 0.8));
      if (!death && canDie(y) && R.chance(risk)) death = { y, text: `${disRef(d)} took ${them} in Year ${y}, aged ${y - g.born}.` };
      else if (y - g.born < 16) cands.push({ y, text: R.pick([`As a child ${they} survived ${disRef(d)} (Year ${y})${d.kind === 'pox' ? ', though it left ' + them + ' scarred' : ''}.`, `${They} was ${y - g.born} when ${disRef(d)} came; it took ${R.pick(['a little brother', 'a little sister', 'a grandmother', 'a cousin', 'half the street'])}.`]) });
      else cands.push({ y, text: R.pick([`When ${disRef(d)} came in Year ${y}, ${they} lost ${R.pick(['a brother', 'a sister', 'a cousin', y > g.childBorn ? 'a child' : 'a friend', y > g.childBorn ? 'two children' : 'a neighbour', 'many neighbours'])}.`, `${They} survived ${disRef(d)} (Year ${y})${d.kind === 'pox' ? ', though it left ' + them + ' scarred' : ''}.`, `${They} nursed the sick through ${disRef(d)} in Year ${y}, and somehow never caught it.`]) });
    }
    // famine, drought, earthquake, eruption, flood
    const ds = evs.filter((e) => e.cat === 'disaster' && yearOf(e.t) > g.born && yearOf(e.t) <= end);
    if (ds.length) {
      const e = ds.reduce((a, c) => (c.imp > a.imp ? c : a));
      const y = yearOf(e.t);
      const tx = e.text;
      let line = null;
      if (/famine|harvests failed|starv|hungry/i.test(tx) && y - g.born < 14) line = `As a child ${they} went hungry in the famine of Year ${y}.`;
      else if (/famine|harvests failed|starv|hungry/i.test(tx)) line = R.pick([`In the famine of Year ${y} the family ate bark and acorns${eraHere < 5 ? ' and sold the ox' : ''}.`, `${They} remembered the hunger of Year ${y} for the rest of ${their} life.`]);
      else if (/drought/i.test(tx)) line = `The rains failed in Year ${y}; ${they} walked miles each day for water.`;
      else if (/earthquake/i.test(tx)) line = R.pick([`The great earthquake of Year ${y} brought down the family's house.`, `${They} was ${y - g.born} when the earth shook in Year ${y}; half the town fell.`]);
      else if (/volcan|erupt|exploded|ash/i.test(tx)) line = `In Year ${y} the mountain exploded and ash fell like grey snow for days.`;
      else if (/flood|wave/i.test(tx)) line = `In Year ${y} the waters rose and swept away the lower fields.`;
      if (line) cands.push({ y, text: line });
    }
    // rebellion here
    const rv = evs.find((e) => e.loc === provId && /rose in rebellion|rebels|threw off the rule/i.test(e.text) && yearOf(e.t) - g.born >= 16 && yearOf(e.t) <= end);
    if (rv && R.chance(0.6)) cands.push({ y: yearOf(rv.t), text: !she && R.chance(0.5) ? `In Year ${yearOf(rv.t)} ${they} joined the rising against ${natRef(st, ownerAt(yearOf(rv.t) - 1), rv.t)}.` : `${They} saw the town rise in rebellion in Year ${yearOf(rv.t)}.` });
    // conquest during the life
    {
      let y = g.born + 1;
      for (; y <= end; y++) if (ownerAt(y) !== owner) break;
      if (y <= end) {
        const nu = ownerAt(y);
        cands.push({ y, text: nu < 0 ? `In Year ${y} the rule of ${natRef(st, owner, T(y))} over ${esc(pr.name)} collapsed, and the old clans ruled themselves again.` : `In Year ${y} ${esc(pr.name)} passed to ${natRef(st, nu, T(y))}${R.chance(0.5) ? `; ${they} ${R.pick(['paid taxes to new masters', 'learned to bow to new lords', 'shrugged: one tax collector is much like another', 'hid the family silver until the soldiers left'])}` : ''}.` });
      }
    }
    // a wonder rises
    const wd = wonders.find((w) => yearOf(w.built) > g.born + 10 && yearOf(w.built) <= end);
    if (wd) cands.push({ y: yearOf(wd.built), text: /mason|smith|carpenter|farmer|worker|engineer/.test(job) ? `${They} helped build the ${esc(wd.name.replace(/^The /, ''))}, finished in Year ${yearOf(wd.built)}.` : `${They} saw the ${esc(wd.name.replace(/^The /, ''))} rise over the town (Year ${yearOf(wd.built)}).` });
    // faith
    const r0 = religionAt(st, provId, g.born), r1 = religionAt(st, provId, end);
    if (r0 !== r1 && st.religions[r1]) cands.push({ y: Math.round((g.born + end) / 2), text: R.pick([`${They} converted to ${relRef(st.religions[r1])}, as the whole town did.`, `In ${their} lifetime the old temples closed and ${they} learned the prayers of ${relRef(st.religions[r1])}.`]) });
    else if (st.religions[r0] && R.chance(0.3)) cands.push({ y: g.born + 20, text: `${They} was devout, and made offerings according to ${relRef(st.religions[r0])}.` });
    // a new age
    const eEnd = worldEraAt(st, T(end) - 40 * TICKS_PER_YEAR);
    if (eEnd > eraHere && R.chance(0.6)) cands.push({ y: end - 5, text: `${They} lived to see the coming of the ${esc(ERAS[eEnd].name)}.` });

    // choose up to three, in time order
    const chosen = cands.filter((c) => c.y <= end && (!death || c.y <= death.y));
    while (chosen.length > 3) chosen.splice(R.int(0, chosen.length - 1), 1);
    chosen.sort((a, b) => a.y - b.y);
    for (const c of chosen) lines.push(c.text);

    // children
    const lastAge = (death ? death.y : Math.min(g.naturalDeath, now)) - g.born;
    const nKids = Math.max(1, Math.min(Math.floor((lastAge - 16) / 2.2), eraHere >= 7 ? R.int(1, 3) : R.int(2, 8)));
    let lived = 1;
    for (let c = 1; c < nKids; c++) if (!R.chance(CHILD_DEATH[eraHere])) lived++;
    const stillYoung = !death && g.naturalDeath > now && now - g.born < 45;
    if (g.childBorn > now) { /* no children yet */ }
    else if (stillYoung) lines.push(`${They} has ${nKids === 1 ? 'a child' : `${nKids} children`}${lived < nKids ? `, though ${nKids - lived === 1 ? 'one' : nKids - lived} did not live` : ''}.`);
    else if (nKids === 1) lines.push(`${They} had one child.`);
    else lines.push(lived === nKids ? `All ${nKids} of ${their} children grew up.` : `Of ${their} ${nKids} children, ${lived === 1 ? 'only one' : lived} lived to grow up.`);

    // death
    const alive = !death && g.naturalDeath > now;
    let years;
    if (alive) {
      years = `born Y${g.born}`;
      const age = now - g.born;
      lines.push(`${They} is ${age} today${age >= 60 ? ' and has outlived many friends' : ''}.`);
    } else {
      if (!death) {
        const age = g.naturalDeath - g.born;
        death = { y: g.naturalDeath, text: age >= 62 ? R.pick([`${They} died in ${their} bed in Year ${g.naturalDeath}, aged ${age}, surrounded by grandchildren.`, `${They} died of old age in Year ${g.naturalDeath}, at ${age}.`]) : R.pick([`A fever took ${them} in Year ${g.naturalDeath}, aged ${age}.`, `${They} died in Year ${g.naturalDeath}, worn out at ${age}.`, `${They} died after a fall in Year ${g.naturalDeath}, aged ${age}.`]) };
      }
      lines.push(death.text);
      years = `${g.born}–${death.y}`;
    }
    out.push({ years, name: g.name, gender: g.gender, job, alive, html: lines.map((l) => l.charAt(0).toUpperCase() + l.slice(1)).join(' ') });
    prevName = g.name;
  }
  const famLabel = famNames.length > 1 ? `${famNames[famNames.length - 1]} (once ${famNames.slice(0, -1).reverse().slice(0, 2).join(', ')})` : famNames[0];
  return { family: famLabel, gens: out, total: gens.length, shownFrom: from, prov: pr };
}

