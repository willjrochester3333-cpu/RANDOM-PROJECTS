// Shared simulation helpers: entity ids, chronicle (event log) and link markup.
// Text written into the chronicle uses [[kind:id|Label]] markup so the UI can
// turn names into clickable links:  n=nation p=person v=province c=culture
// r=religion w=war d=disease y=dynasty t=tech
import { roman } from '../core/util.js';
import { GOVS, DAYS_PER_MONTH } from './data.js';

export const TICKS_PER_YEAR = 12;
export const yearOf = (tick) => Math.floor(tick / TICKS_PER_YEAR) + 1;
export const monthOf = (tick) => tick % TICKS_PER_YEAR;

export function newId(state, kind) {
  const id = state.nextId[kind] || 1;
  state.nextId[kind] = id + 1;
  return id;
}

// ---- markup helpers ----------------------------------------------------------
const esc = (s) => String(s).replace(/[[\]|]/g, '');
/** formal realm names read with "the": the Kingdom of Oku, the Rodogi Empire (but just "Rodogad") */
export function needsArticle(name) {
  return /(^|\s)(Kingdom|Empire|Republic|Chiefdom|Tribes|City|Holy State|Theocracy|Horde|Commonwealth|Directorate|Federation|State|Union|Military Government|Confederation)(\s|$)/.test(String(name));
}
export function faithArticle(name) {
  return /(^|\s)(Cult|Worship|Spirits|Old Ways|Faith|Church|Way|Order|Temple|Mysteries|Path|School|Light|Pantheon|Teaching|Dualism|Mysticism)(\s|$)/.test(name) || /^(Reformed|Orthodox|New|Free|Mystic|Primitive|Celestial|Inner)\s/.test(name);
}
export const L = {
  n: (nat) => (nat ? `[[n:${nat.id}|${esc(nat.name)}]]` : 'an unknown realm'),
  nt: (nat) => (nat ? `${needsArticle(nat.name) ? 'the ' : ''}[[n:${nat.id}|${esc(nat.name)}]]` : 'an unknown realm'),
  ntc: (nat) => (nat ? `${needsArticle(nat.name) ? 'The ' : ''}[[n:${nat.id}|${esc(nat.name)}]]` : 'An unknown realm'),
  p: (per, withTitle = true) => (per ? `[[p:${per.id}|${esc(withTitle ? personTitleName(per) : fullName(per))}]]` : 'someone'),
  pn: (per) => (per ? `[[p:${per.id}|${esc(fullName(per))}]]` : 'someone'),
  v: (prov) => (prov ? `[[v:${prov.id}|${esc(prov.name)}]]` : 'somewhere'),
  c: (cul) => (cul ? `[[c:${cul.id}|${esc(cul.name)}]]` : 'a people'),
  ca: (cul) => (cul ? `[[c:${cul.id}|${esc(cul.adj)}]]` : 'local'),
  r: (rel) => (rel ? `${faithArticle(rel.name) ? 'the ' : ''}[[r:${rel.id}|${esc(rel.name)}]]` : 'the old gods'),
  w: (war) => (war ? `the [[w:${war.id}|${esc(war.name.replace(/^The /, ''))}]]` : 'the war'),
  d: (dis) => (dis ? `the [[d:${dis.id}|${esc(dis.name.replace(/^The /, ''))}]]` : 'a sickness'),
  y: (dyn) => (dyn ? `[[y:${dyn.id}|House ${esc(dyn.name)}]]` : 'an upstart house'),
  t: (techIdx, name) => `[[t:${techIdx}|${esc(name)}]]`,
};

export function stripMarkup(text) {
  return String(text).replace(/\[\[[a-z]:[^|\]]*\|([^\]]*)\]\]/g, '$1');
}

export function fullName(per) {
  if (!per) return '';
  let s = per.name;
  if (per.regnal > 1 || (per.regnal === 1 && per.regnalShown)) s += ' ' + roman(per.regnal);
  if (per.epithet) s += ' ' + per.epithet;
  else if (per.sur && !per.regnal) s += ' ' + per.sur;
  return s;
}

export function personTitleName(per) {
  if (!per) return '';
  if (per.title) return `${per.title} ${fullName(per)}`;
  return fullName(per);
}

export function rulerTitle(nation, person) {
  const g = GOVS[nation.gov] || GOVS.kingdom;
  return person && person.gender === 'f' ? g.titles[1] : g.titles[0];
}

// ---- chronicle -------------------------------------------------------------------
/**
 * imp: 1 trivial .. 5 world-shaking
 * cat: war | plague | politics | religion | science | disaster | people | culture | trade | world | divine
 */
export function logEvent(sim, cat, imp, text, opts = {}) {
  const st = sim.state;
  if (text) text = text.replace(/([.!?]\s+)the (\[\[)/g, '$1The $2');
  if (text && /^[a-z]/.test(text)) text = text[0].toUpperCase() + text.slice(1);
  const ev = {
    id: newId(st, 'event'),
    t: st.tick,
    d: 1 + Math.floor(sim.rng.next() * DAYS_PER_MONTH),
    cat,
    imp,
    text,
    loc: opts.loc ?? -1,
    n: opts.nations || [],
  };
  if (opts.k) ev.k = opts.k;
  st.events.push(ev);
  if (sim.onEvent) sim.onEvent(ev);
  // attach to nations' personal history
  if (imp >= 3) {
    for (const nid of ev.n) {
      const nat = st.nations[nid];
      if (nat) {
        nat.hist.push(ev.id);
        if (nat.hist.length > 400) nat.hist.splice(0, nat.hist.length - 400);
      }
    }
  }
  return ev;
}

/** Remove old low-importance events to keep saves small. */
export function pruneEvents(state) {
  const ev = state.events;
  const cutoff = state.tick - 120 * TICKS_PER_YEAR; // minor events kept 120 years
  const cutoff3 = state.tick - 400 * TICKS_PER_YEAR; // notable events kept 400 years
  const maxMajor = 20000;
  if (ev.length < 3000) return;
  let out = ev.filter((e) => e.imp >= 4 || (e.imp === 3 && e.t >= cutoff3) || e.t >= cutoff);
  if (out.length > maxMajor) {
    // drop the oldest importance-3 events first
    let excess = out.length - maxMajor;
    out = out.filter((e) => {
      if (excess > 0 && e.imp === 3 && e.t < cutoff) { excess--; return false; }
      return true;
    });
  }
  state.events = out;
}

export function fmtDate(tick, day) {
  return day ? `Year ${yearOf(tick)}` : `Year ${yearOf(tick)}`;
}

/** pick one of several phrasings (falsy entries are skipped) */
export function vary(sim, variants) {
  const v = variants.filter(Boolean);
  return v[Math.floor(sim.rng.next() * v.length)];
}
/** the weapons of an era, for prose */
export const arms = (era) => (era >= 6 ? 'guns' : 'swords');
