// The story of a realm in a few sentences, written from its record: how it began, what it was
// called, how far it grew and under whom, its wars, its best-remembered rulers and its end.
import { yearOf, TICKS_PER_YEAR, needsArticle } from '../sim/core.js';
import { GOVS } from '../sim/data.js';
import { fmtPop, fmtInt } from '../core/util.js';

const lk = (k, id, label) => `[[${k}:${id}|${String(label).replace(/[[\]|]/g, '')}]]`;
const the = (n) => `${needsArticle(n.name) ? 'the ' : ''}${lk('n', n.id, n.name)}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function realmStory(st, n) {
  const out = [];
  const founded = yearOf(n.founded);
  const end = n.alive ? st.tick : n.fell;
  const years = Math.round((end - n.founded) / TICKS_PER_YEAR);
  // rulers, oldest first
  const byP = new Map();
  for (const p of Object.values(st.people)) for (const t of p.titles || []) {
    if (t.nation !== n.id) continue;
    const r = byP.get(p.id) || { p, from: t.from, to: t.from };
    r.from = Math.min(r.from, t.from); r.to = Math.max(r.to, t.to == null ? end : t.to);
    byP.set(p.id, r);
  }
  const rulers = [...byP.values()].sort((a, b) => a.from - b.from);
  const nm = (p) => lk('p', p.id, `${p.name}${p.epithet ? ' ' + p.epithet : ''}`);
  // beginnings
  let s = founded <= 1 ? `${cap(the(n))} was one of the first realms of the world` : `${cap(the(n))} was founded in Year ${fmtInt(founded)}`;
  if (n.parent != null && st.nations[n.parent]) s += `, breaking away from ${the(st.nations[n.parent])}`;
  if (rulers[0] && rulers[0].from - n.founded < 3 * TICKS_PER_YEAR) s += `; its first ruler was ${nm(rulers[0].p)}`;
  out.push(s + '.');
  if (n.nameHistory && n.nameHistory.length) {
    const names = n.nameHistory.map((h) => `${needsArticle(h.name) ? 'the ' : ''}${h.name} (until Year ${fmtInt(yearOf(h.until))})`);
    out.push(`It was known as ${names.slice(0, 3).join(', then ')}${names.length > 3 ? ' and by other names' : ''} before taking its ${n.alive ? 'present' : 'last'} name.`);
  }
  // height
  if (n.peakProvs >= 3 && n.peakTick != null) {
    const py = yearOf(n.peakTick);
    const at = rulers.find((r) => r.from <= n.peakTick && r.to >= n.peakTick);
    out.push(`It reached its greatest extent in Year ${fmtInt(py)}${at ? `, under ${nm(at.p)}` : ''}, with ${n.peakProvs} provinces${n.peakPop ? ` and ${fmtPop(n.peakPop)} people` : ''}.`);
  }
  // wars
  const wars = Object.values(st.wars).filter((w) => w.att.includes(n.id) || w.def.includes(n.id));
  const done = wars.filter((w) => !w.active);
  if (wars.length >= 2) {
    let won = 0, lost = 0;
    for (const w of done) {
      const side = w.att.includes(n.id) ? 'attacker' : 'defender';
      if (w.outcome === side) won++; else if (w.outcome && w.outcome !== 'white') lost++;
    }
    const bloody = wars.slice().sort((a, b) => (b.attLoss + b.defLoss) - (a.attLoss + a.defLoss))[0];
    let w = `It fought ${wars.length} wars`;
    if (done.length) w += `, winning ${won} and losing ${lost}`;
    if (bloody && bloody.attLoss + bloody.defLoss > 1000) w += `; the bloodiest was the ${lk('w', bloody.id, bloody.name.replace(/^The /, ''))}, which cost ${fmtInt(Math.round((bloody.attLoss + bloody.defLoss) / 100) * 100)} lives`;
    out.push(w + '.');
  } else if (wars.length === 1) out.push(`It fought only one war, the ${lk('w', wars[0].id, wars[0].name.replace(/^The /, ''))}.`);
  // rulers to remember
  if (rulers.length >= 2) {
    const famed = rulers.filter((r) => r.p.epithet && !/^the (Old|Brief)$/.test(r.p.epithet)).slice(0, 3);
    const longest = rulers.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
    let r = `${rulers.length} rulers sat on its throne`;
    if (famed.length) r += `; the best remembered are ${famed.map((x) => nm(x.p)).join(famed.length === 2 ? ' and ' : ', ').replace(/, ([^,]*)$/, ' and $1')}`;
    const ly = Math.round((longest.to - longest.from) / TICKS_PER_YEAR);
    if (ly >= 25) r += `. ${nm(longest.p)} reigned longest, for ${ly} years`;
    out.push(r + '.');
  }
  // the end, or today
  if (!n.alive) {
    const reason = { conquest: 'it was conquered', collapse: 'it collapsed', union: 'it was united with another realm', rebellion: 'it was overthrown', extinct: 'it faded away' }[n.fellReason] || 'it fell';
    out.push(`After ${years} years, ${reason} in Year ${fmtInt(yearOf(n.fell))}.`);
  } else {
    const r = st.people[n.ruler];
    out.push(`Now ${years} years old, it is ${/^[aeiou]/i.test((GOVS[n.gov] || {}).name || 'realm') ? 'an' : 'a'} ${((GOVS[n.gov] || {}).name || 'realm').toLowerCase()} of ${n.provs.length} province${n.provs.length === 1 ? '' : 's'} and ${fmtPop(n.pop)} people${r ? `, ruled by ${nm(r)}` : ''}.`);
  }
  return out.join(' ');
}
