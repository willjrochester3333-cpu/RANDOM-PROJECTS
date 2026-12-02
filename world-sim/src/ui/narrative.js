// Narrative history: prose summaries of each age, and family trees.
import { esc, link, markup } from './dom.js';
import { flagSVG } from './flags.js';
import { ERAS, TECHS } from '../sim/data.js';
import { yearOf, TICKS_PER_YEAR, fullName, personTitleName, needsArticle } from '../sim/core.js';
import { fmtPop, fmtInt, listJoin, numWord, ordinal } from '../core/util.js';

const nl = (st, id) => { const n = st.nations[id]; return n ? (needsArticle(n.name) ? 'the ' : '') + link('n', n.id, n.name, n.alive ? '' : 'dead') : 'a forgotten realm'; };
const wl = (w) => 'the ' + link('w', w.id, w.name.replace(/^The /, ''));
const dl = (d) => 'the ' + link('d', d.id, d.name.replace(/^The /, ''));

/** One section per age of the world, newest first. */
export function worldHistoryHTML(app) {
  const st = app.sim.state;
  const eras = st.eraHistory;
  const nowTick = st.tick;
  const out = [];
  for (let i = eras.length - 1; i >= 0; i--) {
    const e = eras[i];
    const t0 = e.tick, t1 = i + 1 < eras.length ? eras[i + 1].tick : nowTick;
    out.push(eraSection(app, e.era, t0, t1, i === eras.length - 1));
  }
  return `<div class="book">${out.join('')}</div>`;
}

function eraSection(app, era, t0, t1, current) {
  const st = app.sim.state;
  const y0 = yearOf(t0), y1 = yearOf(t1);
  const span = Math.max(1, y1 - y0);
  const E = ERAS[era];
  const inRange = (t) => t >= t0 && t < t1 + 1;
  const parts = [];
  // great powers at the end of the age
  const stats = st.history.stats;
  let snap = null;
  for (const s of stats) { if (s.y <= y1) snap = s; else break; }
  if (snap && snap.top.length) {
    const tops = snap.top.slice(0, 3).filter((x) => st.nations[x[0]]);
    if (tops.length) {
      const [a, b, c] = tops;
      let txt = `${current ? 'Today the greatest power is' : `By Year ${fmtInt(y1)} the greatest power was`} ${nl(st, a[0])}, home to ${fmtPop(a[1])} people`;
      if (b) txt += `, with ${nl(st, b[0])}${c ? ` and ${nl(st, c[0])}` : ''} ${current ? 'close behind' : 'not far behind'}`;
      parts.push(txt + '.');
    }
    const startSnap = stats.find((s) => s.y >= y0);
    if (startSnap && snap !== startSnap) {
      const g = snap.pop / Math.max(1, startSnap.pop);
      parts.push(`The world's population ${g >= 1.05 ? 'grew' : g <= 0.95 ? 'shrank' : 'held steady'} from ${fmtPop(startSnap.pop)} to ${fmtPop(snap.pop)}${snap.nations !== startSnap.nations ? `, and the number of independent realms went from ${startSnap.nations} to ${snap.nations}` : ''}.`);
    }
  }
  // wars
  const wars = Object.values(st.wars).filter((w) => inRange(w.start));
  const warEvents = st.events.filter((ev) => ev.cat === 'war' && inRange(ev.t) && (ev.k === 'war_start' || (!ev.k && /went to war/.test(ev.text)))).length;
  if (wars.length || warEvents) {
    const bloodiest = wars.slice().sort((a, b) => (b.attLoss + b.defLoss) - (a.attLoss + a.defLoss))[0];
    let txt = `${Math.max(wars.length, warEvents) > 1 ? `Some ${fmtInt(Math.max(wars.length, warEvents))} wars were fought` : 'One war was fought'}`;
    if (bloodiest) txt += `; the bloodiest was ${wl(bloodiest)}, in which ${fmtInt(bloodiest.attLoss + bloodiest.defLoss)} soldiers died${bloodiest.outcome && bloodiest.outcome !== 'white' ? ` before ${nl(st, bloodiest.outcome === 'attacker' ? bloodiest.attLeader : bloodiest.defLeader)} prevailed` : ''}`;
    const great = wars.filter((w) => w.great);
    if (great.length) txt += `. ${listJoin(great.map((w) => wl(w)))} set the whole world ablaze`;
    parts.push(txt + '.');
  }
  // plagues
  const dis = Object.values(st.diseases).filter((d) => inRange(d.start)).sort((a, b) => b.deaths - a.deaths);
  if (dis.length) {
    const worst = dis[0];
    parts.push(dis.length > 1
      ? `${numWord(dis.length)[0].toUpperCase() + numWord(dis.length).slice(1)} epidemics struck; the worst, ${dl(worst)}, killed ${fmtPop(worst.deaths)} people.`
      : `An epidemic struck: ${dl(worst)} killed ${fmtPop(worst.deaths)} people.`);
  }
  // faiths
  const faiths = Object.values(st.religions).filter((r) => r.founded > 0 && inRange(r.founded));
  const newFaiths = faiths.filter((r) => !r.parent), schisms = faiths.filter((r) => r.parent);
  if (newFaiths.length) parts.push(`New faiths were born: ${listJoin(newFaiths.slice(0, 4).map((r) => `${/^(Cult|Worship|Spirits|Old Ways|Faith|Church|Way|Order|Temple|Mysteries|Path|School|Light|Celestial|Reformed|Orthodox|New |Free |Mystic|Primitive)/.test(r.name) || /^Inner /.test(r.name) ? 'the ' : ''}${link('r', r.id, r.name)}${r.founder && st.people[r.founder] ? `, preached by ${link('p', r.founder, fullName(st.people[r.founder]))}` : ''}`))}.`);
  if (schisms.length) parts.push(`Old churches split: ${listJoin(schisms.slice(0, 3).map((r) => link('r', r.id, r.name)))} broke away.`);
  // inventions
  const inv = Object.entries(st.firstTech).filter(([, v]) => inRange(v.tick)).sort((a, b) => a[1].tick - b[1].tick);
  if (inv.length) {
    const picks = inv.slice(0, 5).map(([i, v]) => `${link('t', i, TECHS[i].name)} (${nl(st, v.nation)}, Y${yearOf(v.tick)})`);
    parts.push(`Knowledge advanced: ${listJoin(picks)}${inv.length > 5 ? `, and ${inv.length - 5} more discoveries` : ''}.`);
  }
  // falls
  const fallen = Object.values(st.nations).filter((n) => n.fell != null && inRange(n.fell) && n.peakProvs >= 10).sort((a, b) => b.peakProvs - a.peakProvs);
  if (fallen.length) parts.push(`Great realms fell: ${listJoin(fallen.slice(0, 4).map((n) => `${nl(st, n.id)} (Y${yearOf(n.fell)})`))}.`);
  // disasters
  const disasters = st.events.filter((ev) => ev.cat === 'disaster' && ev.imp >= 5 && inRange(ev.t));
  if (disasters.length) parts.push(markup(disasters[0].text));
  // famous people of the age
  const people = Object.values(st.people).filter((p) => p.died != null && inRange(p.died)).sort((a, b) => b.fame - a.fame).slice(0, 4);
  if (people.length) parts.push(`It was the age of ${listJoin(people.map((p) => link('p', p.id, personTitleName(p))))}.`);
  const color = E.color;
  return `<section class="age"><h3 style="border-color:${color}"><span class="era-dot" style="background:${color}"></span>${esc(E.name)} <span class="muted">Year ${fmtInt(y0)} – ${current ? 'today' : fmtInt(y1)} · ${fmtInt(span)} years</span></h3><p>${parts.join(' ')}</p></section>`;
}

/** Family tree of a dynasty: descendants of the founder. */
export function dynastyTreeHTML(app, dyn) {
  const st = app.sim.state;
  const founder = st.people[dyn.founder];
  if (!founder) return '<p class="muted">The founder of this house is lost to history.</p>';
  let count = 0;
  const rulerSet = new Set(dyn.rulers);
  const node = (p, depth) => {
    if (!p || count > 140 || depth > 9) return '';
    count++;
    const isRuler = rulerSet.has(p.id) || p.titles.length > 0;
    const life = `${yearOf(p.born)}–${p.died != null ? yearOf(p.died) : ''}`;
    const kids = p.children.map((c) => st.people[c]).filter(Boolean).sort((a, b) => a.born - b.born);
    const sp = p.spouse && st.people[p.spouse] ? ` <span class="muted">⚭ ${link('p', p.spouse, fullName(st.people[p.spouse]))}</span>` : '';
    return `<li class="${isRuler ? 'ruler' : ''}">${isRuler ? '<span class="crown" title="Ruled">♛</span> ' : ''}${link('p', p.id, isRuler ? personTitleName(p) : fullName(p), p.died != null ? 'dead' : '')} <span class="muted">${life}</span>${sp}${kids.length ? `<ul>${kids.map((k) => node(k, depth + 1)).join('')}</ul>` : ''}</li>`;
  };
  return `<ul class="tree">${node(founder, 0)}</ul>${count > 140 ? '<p class="muted">…and many more descendants.</p>' : ''}`;
}
