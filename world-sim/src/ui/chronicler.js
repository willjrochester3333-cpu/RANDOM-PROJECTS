// Ask the chronicler. In the hosted version on claude.ai the reader can ask questions about the
// world ("Why did the Kax Empire fall?") and Claude answers from the chronicle: the page sends a
// dossier of the world (ages, periods, great powers, wars, the major events and the entries that
// match the question) and offers a few lookup tools (search the chronicle, a realm, a person, a
// year). Answers keep the chronicle's [[k:id|name]] links, so names stay clickable. Each question
// uses the reader's own Claude usage; the viewer asks them once to allow it. Hidden elsewhere.
import { esc, markup } from './dom.js';
import { yearOf, stripMarkup, needsArticle } from '../sim/core.js';
import { ERAS, GOVS } from '../sim/data.js';
import { fmtPop, fmtInt } from '../core/util.js';
import { historyPeriods } from './periods.js';

export async function initChronicler(app) {
  try {
    if (typeof window === 'undefined' || !window.claude || !window.claude.use) return;
    const s = await window.claude.use('sample');
    if (!s) return;
    app.sampler = s;
    try { const lim = await s.limits(); app.samplerTools = !!(lim && lim.tools); } catch (e) { app.samplerTools = false; }
    if (app.tab === 'chronicle') app.refreshPanel(true);
  } catch (e) { /* not offered here */ }
}

const STOP = new Set('what when where which while whom whose with would could should about after again against also among because been before being between both during each from further have having into just more most other over same some such than that their them then there these they this those through under until very were what will your years year world history tell story why how did does the and for was who are'.split(' '));

function words(q) {
  return String(q).toLowerCase().replace(/[^a-z0-9' -]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w));
}

const evLine = (e) => `Y${yearOf(e.t)}: ${e.text}`;

function nationByRef(st, ref) {
  const r = String(ref ?? '').trim();
  if (/^\d+$/.test(r) && st.nations[+r]) return st.nations[+r];
  const l = r.toLowerCase().replace(/^the /, '');
  let best = null, bestScore = 0;
  for (const n of Object.values(st.nations)) {
    const names = [n.name, ...(n.nameHistory || []).map((h) => h.name)];
    for (const nm of names) {
      const x = String(nm).toLowerCase();
      const s = x === l ? 3 : x.includes(l) || (n.root && n.root.toLowerCase() === l) ? 2 : 0;
      if (s > bestScore || (s === bestScore && s > 0 && best && n.provs.length > best.provs.length)) { best = n; bestScore = s; }
    }
  }
  return best;
}

function personByRef(st, ref) {
  const r = String(ref ?? '').trim();
  if (/^\d+$/.test(r) && st.people[+r]) return st.people[+r];
  const l = r.toLowerCase();
  let best = null;
  for (const p of Object.values(st.people)) {
    const full = `${p.name} ${p.sur || ''}`.toLowerCase();
    if (full.includes(l) || (p.epithet && `${p.name} ${p.epithet}`.toLowerCase().includes(l))) { if (!best || (p.fame || 0) > (best.fame || 0)) best = p; }
  }
  return best;
}

/** the world in a few thousand words, plus the entries that match the question */
function dossier(app, q) {
  const sim = app.sim, st = sim.state;
  const y = yearOf(st.tick);
  const alive = sim.aliveNations().map((id) => st.nations[id]);
  const pop = st.provinces.reduce((s, p) => s + p.pop, 0);
  const L = [];
  L.push(`WORLD: ${st.worldName}. It is now Year ${y}, in the ${(ERAS[sim.worldEra] || ERAS[0]).name}. ${fmtPop(pop)} people, ${alive.length} realms.`);
  const per = historyPeriods(st);
  if (per.length) L.push('', 'PERIODS OF HISTORY:', ...per.map((p) => `Y${p.y0}–${p.y1 ?? 'now'}: ${p.name}. ${p.desc}`));
  L.push('', 'AGES (when each age began, and who reached it first):', ...st.eraHistory.map((e) => `Y${yearOf(e.tick)}: ${(ERAS[e.era] || ERAS[0]).name}${e.fall ? ' (after the Fall)' : e.nation != null && st.nations[e.nation] ? ` — [[n:${e.nation}|${st.nations[e.nation].name}]]` : ''}`));
  const top = alive.slice().sort((a, b) => b.pop - a.pop).slice(0, 12);
  L.push('', 'GREATEST REALMS TODAY:', ...top.map((n) => {
    const r = st.people[n.ruler];
    return `[[n:${n.id}|${n.name}]] — ${(GOVS[n.gov] || {}).name || n.gov}, ${n.provs.length} provinces, ${fmtPop(n.pop)} people, founded Y${yearOf(n.founded)}${r ? `, ruled by [[p:${r.id}|${r.name}${r.epithet ? ' ' + r.epithet : ''}]]` : ''}`;
  }));
  // great powers of the past: years spent among the three greatest
  const years = new Map();
  for (const s of st.history.stats) for (const t of (s.top || []).slice(0, 3)) years.set(t[0], (years.get(t[0]) || 0) + 1);
  const past = [...years.entries()].filter(([id]) => st.nations[id] && !st.nations[id].alive).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([id]) => st.nations[id]);
  if (past.length) L.push('', 'GREAT REALMS OF THE PAST:', ...past.map((n) => `[[n:${n.id}|${n.name}]] — Y${yearOf(n.founded)} to Y${yearOf(n.fell)}`));
  const wars = Object.values(st.wars);
  const live = wars.filter((w) => w.active);
  if (live.length) L.push('', 'WARS NOW:', ...live.slice(0, 12).map((w) => `[[w:${w.id}|${w.name}]] since Y${yearOf(w.start)}`));
  const deadly = wars.filter((w) => w.attLoss + w.defLoss > 0).sort((a, b) => (b.attLoss + b.defLoss) - (a.attLoss + a.defLoss)).slice(0, 6);
  if (deadly.length) L.push('', 'DEADLIEST WARS:', ...deadly.map((w) => `[[w:${w.id}|${w.name}]] Y${yearOf(w.start)}–${w.end ? 'Y' + yearOf(w.end) : 'now'}, ${fmtInt(w.attLoss + w.defLoss)} soldiers dead`));
  const pl = Object.values(st.diseases).sort((a, b) => b.deaths - a.deaths).slice(0, 6);
  if (pl.length) L.push('', 'GREATEST EPIDEMICS:', ...pl.map((d) => `[[d:${d.id}|${d.name}]] from Y${yearOf(d.start)}, ${fmtPop(d.deaths)} dead`));
  const fol = (app.meta && app.meta.follow || []).map((id) => st.nations[id]).filter(Boolean);
  if (fol.length) L.push('', 'THE READER FOLLOWS:', ...fol.map((n) => `[[n:${n.id}|${n.name}]]`));
  const major = st.events.filter((e) => e.imp >= 5 || (e.imp >= 4 && e.cat !== 'divine'));
  L.push('', 'MAJOR EVENTS (oldest first):', ...major.slice(-170).map(evLine));
  const w = words(q);
  if (w.length) {
    const hits = [];
    for (const e of st.events) {
      if (e.imp < 2) continue;
      const t = stripMarkup(e.text).toLowerCase();
      let s = 0;
      for (const x of w) if (t.includes(x)) s++;
      if (s) hits.push([s * 10 + e.imp, e]);
    }
    hits.sort((a, b) => b[0] - a[0]);
    const rel = hits.slice(0, 45).map((h) => h[1]).sort((a, b) => a.t - b.t);
    if (rel.length) L.push('', 'ENTRIES THAT MATCH THE QUESTION:', ...rel.map(evLine));
  }
  return L.join('\n');
}

function tools(app, entry, paint) {
  const st = app.sim.state;
  const note = (s) => { entry.status = s; paint(); };
  return [
    {
      name: 'search_chronicle',
      description: 'Search every entry of the chronicle. Returns up to 30 matching entries as "Y<year>: text" lines, oldest first, with [[k:id|name]] links. Use it for anything the dossier does not cover.',
      inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'words to look for, such as a name' }, from_year: { type: 'number' }, to_year: { type: 'number' } }, required: ['query'] },
      execute(input) {
        const q = String(input.query || '');
        note(`Searching the chronicle for “${q.slice(0, 40)}”…`);
        const w = words(q).length ? words(q) : [q.toLowerCase()];
        const y0 = Number(input.from_year) || 0, y1 = Number(input.to_year) || 1e9;
        const hits = [];
        for (const e of st.events) {
          const y = yearOf(e.t);
          if (y < y0 || y > y1) continue;
          const t = stripMarkup(e.text).toLowerCase();
          let s = 0;
          for (const x of w) if (t.includes(x)) s++;
          if (s) hits.push([s * 10 + e.imp, e]);
        }
        hits.sort((a, b) => b[0] - a[0]);
        const out = hits.slice(0, 30).map((h) => h[1]).sort((a, b) => a.t - b.t).map(evLine);
        return out.length ? out.join('\n') : 'No entries found.';
      },
    },
    {
      name: 'realm',
      description: 'One realm (nation) by name or id: its names over time, government, founding and fall, capital, people and faith, its rulers in order with their reigns, its wars, and its most important events.',
      inputSchema: { type: 'object', properties: { name_or_id: { type: 'string' } }, required: ['name_or_id'] },
      execute(input) {
        const n = nationByRef(st, input.name_or_id);
        if (!n) throw new Error('No realm by that name.');
        note(`Reading the annals of ${n.name}…`);
        const out = [`[[n:${n.id}|${n.name}]] — ${(GOVS[n.gov] || {}).name || n.gov}; founded Y${yearOf(n.founded)}; ${n.alive ? `still standing with ${n.provs.length} provinces and ${fmtPop(n.pop)} people` : `fell Y${yearOf(n.fell)}`}.`];
        if (n.nameHistory && n.nameHistory.length) out.push('Former names: ' + n.nameHistory.map((h) => `${h.name} (until Y${yearOf(h.until)})`).join(', '));
        if (st.provinces[n.capital]) out.push(`Capital: [[v:${n.capital}|${st.provinces[n.capital].name}]]`);
        if (st.cultures[n.culture]) out.push(`People: [[c:${n.culture}|${st.cultures[n.culture].name}]]`);
        if (st.religions[n.religion]) out.push(`Faith: [[r:${n.religion}|${st.religions[n.religion].name}]]`);
        const rulers = [];
        for (const p of Object.values(st.people)) for (const t of p.titles || []) if (t.nation === n.id) rulers.push([t.from, `Y${yearOf(t.from)}–${t.to ? 'Y' + yearOf(t.to) : 'now'} [[p:${p.id}|${p.name}${p.epithet ? ' ' + p.epithet : ''}]] (${t.t})`]);
        rulers.sort((a, b) => a[0] - b[0]);
        if (rulers.length) out.push('Rulers:', ...rulers.slice(-40).map((r) => r[1]));
        const wars = (n.wars || []).map((id) => st.wars[id]).filter(Boolean);
        if (wars.length) out.push('Wars:', ...wars.slice(-25).map((w) => `[[w:${w.id}|${w.name}]] Y${yearOf(w.start)}–${w.end ? 'Y' + yearOf(w.end) : 'now'}${w.outcome ? ' — ' + w.outcome : ''}`));
        const tag = `[[n:${n.id}|`;
        const evs = st.events.filter((e) => e.imp >= 3 && e.text.includes(tag));
        if (evs.length) out.push('Events:', ...evs.slice(-40).map(evLine));
        return out.join('\n').slice(0, 30000);
      },
    },
    {
      name: 'person',
      description: 'One person by name or id: titles, life dates, cause of death, traits, family and deeds.',
      inputSchema: { type: 'object', properties: { name_or_id: { type: 'string' } }, required: ['name_or_id'] },
      execute(input) {
        const p = personByRef(st, input.name_or_id);
        if (!p) throw new Error('No person by that name.');
        note(`Looking up ${p.name}…`);
        const out = [`[[p:${p.id}|${p.name}${p.sur ? ' ' + p.sur : ''}${p.epithet ? ' ' + p.epithet : ''}]] — born Y${yearOf(p.born)}${p.died != null ? `, died Y${yearOf(p.died)} (${p.cause || 'unknown cause'})` : ', alive'}.`];
        if (p.titles && p.titles.length) out.push('Titles: ' + p.titles.map((t) => `${t.t} (Y${yearOf(t.from)}–${t.to ? 'Y' + yearOf(t.to) : 'now'})`).join('; '));
        if (p.traits && p.traits.length) out.push('Traits: ' + p.traits.join(', '));
        if (p.great) out.push('Known as a great ' + p.great);
        const kin = [];
        if (p.father && st.people[p.father]) kin.push(`father [[p:${p.father}|${st.people[p.father].name}]]`);
        if (p.mother && st.people[p.mother]) kin.push(`mother [[p:${p.mother}|${st.people[p.mother].name}]]`);
        if (p.spouse && st.people[p.spouse]) kin.push(`spouse [[p:${p.spouse}|${st.people[p.spouse].name}]]`);
        if (kin.length) out.push('Family: ' + kin.join(', '));
        if (p.deeds && p.deeds.length) out.push('Deeds:', ...p.deeds);
        return out.join('\n');
      },
    },
    {
      name: 'year',
      description: 'What happened in one year: world figures and every recorded event of that year.',
      inputSchema: { type: 'object', properties: { year: { type: 'number' } }, required: ['year'] },
      execute(input) {
        const y = Math.round(Number(input.year));
        note(`Turning to the year ${y}…`);
        const s = st.history.stats.find((x) => x.y === y);
        const out = [];
        if (s) out.push(`Year ${y}: ${fmtPop(s.pop)} people, ${s.nations} realms, ${s.wars} wars, ${fmtPop(s.plague || 0)} dead of disease, ${(ERAS[s.era] || ERAS[0]).name}.`);
        const evs = st.events.filter((e) => yearOf(e.t) === y);
        out.push(...evs.slice(0, 60).map(evLine));
        return out.length ? out.join('\n') : 'Nothing is recorded for that year.';
      },
    },
  ];
}

const RULES = (world) => `You are the chronicler of ${world}, an imagined world whose history is simulated. A reader is asking you about it.
Answer from the chronicle below (and from your lookup tools, if you have them). Never invent events, names, dates or numbers; if the chronicle does not say, say so plainly.
Write like a good historian telling a story: clear, vivid, and accurate, in 1 to 4 short paragraphs unless the reader asks for more. Plain text only: no headings, no tables, no markdown except **bold** for a few key names.
Whenever you name a realm, person, place, war, epidemic, faith or people whose id you know from the data, write it exactly as the data does, [[k:id|Name]] (k is n realm, p person, v place, w war, d epidemic, r faith, c people), so the reader can click it. Dates are years, written "Year 340".

THE CHRONICLE:
`;

function renderAnswer(text) {
  const paras = String(text).replace(/\r/g, '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  // only links the app knows how to open survive; anything else becomes its plain label
  const clean = (p) => p.replace(/\[\[([^:\]|]*):([^|\]]*)\|([^\]]*)\]\]/g, (m, k, id, label) => (/^[npvwdrcyt]$/.test(k) && /^\d+$/.test(id) ? `[[${k}:${id}|${label}]]` : label));
  return paras.map((p) => {
    let h = markup(clean(p.replace(/^#+\s*/, '')));
    h = h.replace(/\*\*([^*<>]{1,80})\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
    return `<p>${h}</p>`;
  }).join('');
}

function entryHTML(e) {
  return `<div class="ask-entry"><div class="ask-q">${esc(e.q)}</div><div class="ask-a">${e.text ? renderAnswer(e.text) : ''}${e.status ? `<p class="ask-status">${esc(e.status)}</p>` : ''}${e.truncated ? '<p class="muted">(The answer was cut short.)</p>' : ''}${e.err ? `<p class="ask-err">${esc(e.err)}</p>` : ''}</div></div>`;
}

function suggestions(app) {
  const st = app.sim.state;
  const alive = app.sim.aliveNations().map((id) => st.nations[id]).sort((a, b) => b.pop - a.pop);
  const years = new Map();
  for (const s of st.history.stats) for (const t of (s.top || []).slice(0, 3)) years.set(t[0], (years.get(t[0]) || 0) + 1);
  const fallen = [...years.entries()].filter(([id]) => st.nations[id] && !st.nations[id].alive).sort((a, b) => b[1] - a[1]).map(([id]) => st.nations[id]);
  const the = (n) => `${needsArticle(n.name) ? 'the ' : ''}${n.name}`;
  const out = [];
  if (alive[0]) out.push(`How did ${the(alive[0])} become so great?`);
  if (fallen[0]) out.push(`Why did ${the(fallen[0])} fall?`);
  out.push('Who was the greatest ruler who ever lived?');
  out.push('Tell me the story of the last hundred years.');
  out.push('What was the deadliest war, and why was it fought?');
  return out.slice(0, 4);
}

export function askHTML(app) {
  if (!app.sampler) return '';
  const a = app.ask || (app.ask = { log: [], busy: false, q: '' });
  return `<div class="ask"><h3>Ask the chronicler</h3>
    <p class="muted">Ask anything about the history of ${esc(app.sim.state.worldName)}. Claude reads the chronicle to answer; each question uses your own Claude usage.</p>
    <div class="ask-row"><input type="text" id="ask-q" maxlength="400" placeholder="Ask a question…" value="${esc(a.q)}" aria-label="Your question"><button class="btn small" data-ask ${a.busy ? 'disabled' : ''}>Ask</button>${a.busy ? '<button class="btn small" data-ask-stop>Stop</button>' : ''}</div>
    ${a.log.length ? '' : `<div class="ask-sugg">${suggestions(app).map((s) => `<button class="chip" data-ask-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>`}
    <div id="ask-log">${a.log.map(entryHTML).join('')}</div></div>`;
}

export async function askChronicler(app, question) {
  const a = app.ask || (app.ask = { log: [], busy: false, q: '' });
  const q = String(question || '').trim().slice(0, 400);
  if (!app.sampler || a.busy || !q) return;
  a.busy = true; a.q = '';
  const entry = { q, text: '', status: 'Thinking…', err: '' };
  const prev = a.log.filter((e) => e.text && !e.err).slice(0, 2).reverse();
  a.log.unshift(entry);
  if (a.log.length > 5) a.log.length = 5;
  const paint = () => { const el = document.getElementById('ask-log'); if (el) el.innerHTML = a.log.map(entryHTML).join(''); };
  app.refreshPanel(true);
  const ctl = new AbortController();
  a.ctl = ctl;
  const input = [{ role: 'user', content: RULES(app.sim.state.worldName) + dossier(app, q) }];
  for (const e of prev) input.push({ role: 'user', content: e.q }, { role: 'assistant', content: e.text });
  input.push({ role: 'user', content: q });
  try {
    const opts = { signal: ctl.signal, cache: false, onText: ({ text }) => { entry.text = text; entry.status = ''; paint(); } };
    if (app.samplerTools) opts.tools = tools(app, entry, paint);
    const res = await app.sampler(input, opts);
    entry.text = res.text;
    entry.truncated = !!res.truncated;
  } catch (e) {
    entry.text = (e && e.text) || entry.text;
    const code = e && e.code;
    entry.err = code === 'cancelled' ? 'Stopped.' : code === 'not_granted' ? 'Asking Claude was not allowed for this page.' : code === 'rate_limited' ? 'Too many questions at once; wait a moment and ask again.' : `The chronicler could not answer this time${code ? ` (${code})` : ''}.`;
  } finally {
    entry.status = '';
    a.busy = false;
    a.ctl = null;
    app.refreshPanel(true);
  }
}

export function stopChronicler(app) {
  if (app.ask && app.ask.ctl) app.ask.ctl.abort();
}
