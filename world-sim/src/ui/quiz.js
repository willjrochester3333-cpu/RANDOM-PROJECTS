// A history quiz about this world: ten questions drawn from its own record (who founded what,
// who won which war, when realms fell, what places used to be called, what words mean in its
// tongues...). Every round is different; the best score for each world is remembered in this
// browser.
import { RNG } from '../core/rng.js';
import { yearOf, needsArticle, faithArticle, TICKS_PER_YEAR } from '../sim/core.js';
import { fmtInt, fmtPop } from '../core/util.js';
import { esc } from './dom.js';
import { wordsOf, MEANINGS } from './tongues.js';
import { glossName } from '../lang/etymology.js';

const theN = (n) => `${needsArticle(n.name) ? 'the ' : ''}${n.name}`;
// "the Great Library of Nashan", "the Wanderfusa Pestilence", but "Raan's Tomb"
const theThing = (name) => (/^the /i.test(name) ? name.replace(/^The/, 'the') : /'s\b/.test(name) ? name : `the ${name}`);
const theR = (r) => `${faithArticle(r.name) ? 'the ' : ''}${r.name}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const rname = (p) => `${p.name}${p.epithet ? ' ' + p.epithet : ''}`;

function choices(rng, right, pool, n = 3) {
  const seen = new Set([right]);
  const out = [];
  for (const x of rng.shuffle(pool.slice())) { if (out.length >= n) break; if (x && !seen.has(x)) { seen.add(x); out.push(x); } }
  if (out.length < n) return null;
  const opts = rng.shuffle([right, ...out]);
  return { opts, ans: opts.indexOf(right) };
}

function fakeYears(rng, y, lo, hi) {
  const out = new Set();
  for (let k = 0; k < 40 && out.size < 3; k++) {
    const d = Math.round(rng.range(25, 260)) * (rng.chance(0.5) ? -1 : 1);
    const v = y + d;
    if (v >= lo && v <= hi && Math.abs(v - y) >= 15 && [...out].every((o) => Math.abs(o - v) >= 15)) out.add(v);
  }
  return [...out].map((v) => `Year ${fmtInt(v)}`);
}

function generators(st, sim) {
  const now = yearOf(st.tick);
  const nations = Object.values(st.nations);
  const alive = sim.aliveNations().map((id) => st.nations[id]);
  const provs = st.provinces.filter((p) => p.pop > 0);
  const bigProvNames = provs.slice().sort((a, b) => b.pop - a.pop).slice(0, 120).map((p) => p.name);
  const nationNames = nations.filter((n) => n.provs.length || n.peakProvs >= 2).map(theN).map(cap);
  // rulers of each realm
  const rulers = new Map();
  for (const p of Object.values(st.people)) for (const t of p.titles || []) {
    if (!rulers.has(t.nation)) rulers.set(t.nation, []);
    const l = rulers.get(t.nation);
    if (!l.some((r) => r.p === p)) l.push({ p, from: t.from, to: t.to });
  }
  for (const l of rulers.values()) l.sort((a, b) => a.from - b.from);
  const allRulers = [...rulers.values()].flat().map((r) => r.p);
  const G = [];
  G.push({ k: 'first', make: (rng) => {
    const cands = nations.filter((n) => rulers.get(n.id) && rulers.get(n.id)[0].from - n.founded < 3 * TICKS_PER_YEAR && (n.peakProvs || 0) >= 3);
    if (!cands.length) return null;
    const n = rng.pick(cands); const first = rulers.get(n.id)[0];
    const c = choices(rng, rname(first.p), allRulers.filter((p) => p !== first.p).map(rname));
    return c && { ...c, q: `Who was the first ruler of ${theN(n)}?`, why: `${rname(first.p)} took the throne in Year ${fmtInt(yearOf(first.from))}.`, link: ['n', n.id, cap(theN(n))] };
  } });
  G.push({ k: 'war', make: (rng) => {
    const cands = Object.values(st.wars).filter((w) => !w.active && (w.outcome === 'attacker' || w.outcome === 'defender') && st.nations[w.attLeader] && st.nations[w.defLeader] && w.attLoss + w.defLoss > 2000);
    if (!cands.length) return null;
    const w = rng.pick(cands);
    const a = st.nations[w.attLeader], d = st.nations[w.defLeader];
    const win = w.outcome === 'attacker' ? a : d, lose = win === a ? d : a;
    const right = cap(theN(win));
    const pool = [cap(theN(lose)), ...nationNames];
    const c = choices(rng, right, pool);
    if (!c) return null;
    // make sure the loser is among the options
    if (!c.opts.includes(cap(theN(lose)))) { const i = c.opts.findIndex((o, j) => j !== c.ans); c.opts[i] = cap(theN(lose)); }
    return { ...c, q: `Who won ${/^the /i.test(w.name) ? w.name.replace(/^The/, 'the') : 'the ' + w.name} (Year ${fmtInt(yearOf(w.start))}–${fmtInt(yearOf(w.end || w.start))})?`, why: `${right} defeated ${theN(lose)}; the war cost ${fmtInt(Math.round((w.attLoss + w.defLoss) / 100) * 100)} lives.`, link: ['w', w.id, w.name] };
  } });
  G.push({ k: 'fell', make: (rng) => {
    const cands = nations.filter((n) => !n.alive && n.fell && (n.peakProvs || 0) >= 4 && n.fell - n.founded >= 30 * TICKS_PER_YEAR);
    if (!cands.length) return null;
    const n = rng.pick(cands); const y = yearOf(n.fell);
    const fakes = fakeYears(rng, y, yearOf(n.founded) + 1, now);
    if (fakes.length < 3) return null;
    const right = `Year ${fmtInt(y)}`;
    const opts = rng.shuffle([right, ...fakes]);
    return { opts, ans: opts.indexOf(right), q: `In which year did ${theN(n)} fall?`, why: `${cap(theN(n))} fell in Year ${fmtInt(y)}, after ${Math.round((n.fell - n.founded) / TICKS_PER_YEAR)} years.`, link: ['n', n.id, cap(theN(n))] };
  } });
  G.push({ k: 'founder', make: (rng) => {
    const cands = Object.values(st.religions).filter((r) => r.founder != null && st.people[r.founder]);
    if (!cands.length) return null;
    const r = rng.pick(cands); const f = st.people[r.founder];
    const pool = Object.values(st.people).filter((p) => p !== f && (p.great || p.titles && p.titles.length)).map((p) => p.name);
    const c = choices(rng, f.name, pool);
    return c && { ...c, q: `Who founded ${theR(r)}?`, why: `${f.name} founded it in Year ${fmtInt(yearOf(r.founded))}${st.provinces[r.holy] ? `, in ${st.provinces[r.holy].name}` : ''}.`, link: ['r', r.id, r.name] };
  } });
  G.push({ k: 'holy', make: (rng) => {
    const cands = Object.values(st.religions).filter((r) => r.alive && st.provinces[r.holy]);
    if (!cands.length) return null;
    const r = rng.pick(cands); const pr = st.provinces[r.holy];
    const c = choices(rng, pr.name, bigProvNames);
    return c && { ...c, q: `Which city is holy to ${theR(r)}?`, why: `${pr.name} is where ${r.founder != null ? 'it was founded' : 'its people first worshipped'}.`, link: ['v', pr.id, pr.name] };
  } });
  G.push({ k: 'capital', make: (rng) => {
    const cands = alive.filter((n) => n.provs.length >= 4 && st.provinces[n.capital] && !n.name.includes(st.provinces[n.capital].name) && !(n.root && st.provinces[n.capital].name.startsWith(n.root)));
    if (!cands.length) return null;
    const n = rng.pick(cands); const pr = st.provinces[n.capital];
    const c = choices(rng, pr.name, n.provs.filter((p) => p !== n.capital).map((p) => st.provinces[p].name).concat(bigProvNames));
    return c && { ...c, q: `What is the capital of ${theN(n)}?`, why: `${cap(theN(n))} is ruled from ${pr.name}.`, link: ['v', pr.id, pr.name] };
  } });
  G.push({ k: 'biggest', make: (rng) => {
    const top = alive.slice().sort((a, b) => b.pop - a.pop);
    if (top.length < 6) return null;
    const right = cap(theN(top[0]));
    const c = choices(rng, right, top.slice(1, 7).map(theN).map(cap));
    return c && { ...c, q: 'Which realm has the most people today?', why: `${right}, with ${fmtPop(top[0].pop)} people.`, link: ['n', top[0].id, right] };
  } });
  G.push({ k: 'oldname', make: (rng) => {
    const cands = st.provinces.filter((p) => p.oldNames && p.oldNames.length);
    if (!cands.length) return null;
    const pr = rng.pick(cands); const o = pr.oldNames[pr.oldNames.length - 1];
    const c = choices(rng, o.name, bigProvNames.filter((n) => n !== pr.name));
    return c && { ...c, q: `What was ${pr.name} called before the Year ${fmtInt(yearOf(o.until))}?`, why: `It was ${o.name} until it was renamed ${pr.name}.`, link: ['v', pr.id, pr.name] };
  } });
  G.push({ k: 'people', make: (rng) => {
    const cands = Object.values(st.cultures).filter((c) => c.parent != null && st.cultures[c.parent]);
    if (!cands.length) return null;
    const cu = rng.pick(cands); const par = st.cultures[cu.parent];
    const c = choices(rng, `The ${par.name}`, Object.values(st.cultures).filter((x) => x !== cu && x !== par).map((x) => `The ${x.name}`));
    return c && { ...c, q: `From which people are the ${cu.name} descended?`, why: `The ${cu.name} grew out of the ${par.name} in Year ${fmtInt(yearOf(cu.born || 0))}.`, link: ['c', cu.id, `The ${cu.name}`] };
  } });
  G.push({ k: 'epithet', make: (rng) => {
    const cands = [...rulers.entries()].flatMap(([nid, l]) => l.filter((r) => r.p.epithet && !/^the (Old|Brief)$/.test(r.p.epithet)).map((r) => ({ ...r, nid })));
    if (!cands.length) return null;
    const r = rng.pick(cands); const n = st.nations[r.nid];
    const label = (p, nid) => `${p.name} of ${st.nations[nid] ? theN(st.nations[nid]) : 'a lost realm'}`;
    const pool = [...rulers.entries()].flatMap(([nid, l]) => l.filter((x) => x.p.epithet !== r.p.epithet && x.p.name !== r.p.name).map((x) => label(x.p, nid)));
    const c = choices(rng, label(r.p, r.nid), pool);
    return c && { ...c, q: `Which ruler was remembered as “${r.p.epithet}”?`, why: `${rname(r.p)} ruled ${n ? theN(n) : 'a lost realm'} from Year ${fmtInt(yearOf(r.from))}${r.to != null ? ` to ${fmtInt(yearOf(r.to))}` : ''}.`, link: ['p', r.p.id, rname(r.p)] };
  } });
  G.push({ k: 'wonder', make: (rng) => {
    const cands = Object.values(st.wonders || {}).filter((w) => st.provinces[w.prov]);
    if (!cands.length) return null;
    const w = rng.pick(cands); const pr = st.provinces[w.prov];
    const wn = theThing(w.name);
    if (w.name.includes(pr.name)) {
      const y = yearOf(w.built);
      const fakes = fakeYears(rng, y, 1, now);
      if (fakes.length < 3) return null;
      const right = `Year ${fmtInt(y)}`;
      const opts = rng.shuffle([right, ...fakes]);
      return { opts, ans: opts.indexOf(right), q: `When ${/\b(Gardens|Walls|Pillars|Steps|Halls|Baths|Tombs|Docks|Towers|Gates|Stones)\b/.test(w.name) ? 'were' : 'was'} ${wn} built?`, why: `It was finished in Year ${fmtInt(y)}${w.destroyed ? ` and destroyed in Year ${fmtInt(yearOf(w.destroyed))}` : ''}.`, link: ['v', pr.id, pr.name] };
    }
    const c = choices(rng, pr.name, bigProvNames);
    return c && { ...c, q: `Where was ${wn} built?`, why: `It was built in ${pr.name} in Year ${fmtInt(yearOf(w.built))}${w.destroyed ? ` and destroyed in Year ${fmtInt(yearOf(w.destroyed))}` : ''}.`, link: ['v', pr.id, pr.name] };
  } });
  G.push({ k: 'plague', make: (rng) => {
    const cands = Object.values(st.diseases || {}).filter((d) => d.deaths > 50000 && st.provinces[d.origin]);
    if (!cands.length) return null;
    const d = rng.pick(cands); const pr = st.provinces[d.origin];
    const c = choices(rng, pr.name, bigProvNames);
    return c && { ...c, q: `Where did ${theThing(d.name)} begin?`, why: `It broke out in ${pr.name} in Year ${fmtInt(yearOf(d.start))} and killed about ${fmtPop(d.deaths)} people.`, link: ['d', d.id, d.name] };
  } });
  G.push({ k: 'word', make: (rng) => {
    const living = new Set(provs.map((p) => p.culture));
    const cands = Object.values(st.cultures).filter((c) => living.has(c.id) && c.lang);
    if (!cands.length) return null;
    const cu = rng.pick(cands); const w = wordsOf(st, cu); const m = rng.pick(MEANINGS);
    const c = choices(rng, m, MEANINGS.filter((x) => x !== m && w[x] !== w[m]));
    return c && { ...c, q: `In the tongue of the ${cu.name}, what does “${w[m]}” mean?`, why: `“${w[m]}” means “${m}”.`, link: ['c', cu.id, `The ${cu.name}`] };
  } });
  G.push({ k: 'meaning', make: (rng) => {
    const cands = provs.filter((p) => st.cultures[p.nameCul ?? p.culture]);
    for (let k = 0; k < 12 && cands.length; k++) {
      const pr = rng.pick(cands);
      const g = glossName(pr.name, st.cultures[pr.nameCul ?? pr.culture].lang, 'place');
      if (!g || !g.meaning) continue;
      const pool = [];
      for (let j = 0; j < 30 && pool.length < 8; j++) {
        const o = rng.pick(cands);
        const go = o !== pr && glossName(o.name, st.cultures[o.nameCul ?? o.culture].lang, 'place');
        if (go && go.meaning && go.meaning !== g.meaning) pool.push(go.meaning);
      }
      const c = choices(rng, g.meaning, pool);
      if (c) return { ...c, q: `What does the name ${pr.name} mean?`, why: `In the old tongue of the place, ${pr.name} means “${g.meaning}”.`, link: ['v', pr.id, pr.name] };
    }
    return null;
  } });
  return G;
}

export function makeRound(app) {
  const st = app.sim.state;
  const rng = new RNG('quiz:' + Date.now() + ':' + Math.random());
  const G = rng.shuffle(generators(st, app.sim));
  const qs = [];
  const used = new Set();
  for (let pass = 0; pass < 3 && qs.length < 10; pass++) {
    for (const g of G) {
      if (qs.length >= 10) break;
      let q = null;
      try { q = g.make(rng); } catch (e) { q = null; }
      if (q && !used.has(q.q)) { used.add(q.q); qs.push(q); }
    }
  }
  return rng.shuffle(qs).slice(0, 10);
}

const TITLES = [[10, 'Keeper of the Chronicle'], [8, 'Royal Historian'], [6, 'Learned Scribe'], [4, 'Village Storyteller'], [0, 'Wandering Bard (who makes most of it up)']];

export function openQuiz(app) {
  const round = makeRound(app);
  if (round.length < 5) { app.toast({ cat: 'world', text: 'Not enough history has happened yet for a quiz. Come back in a few centuries.', loc: -1, t: 0 }, true); return; }
  const key = 'lw-quiz-best:' + (app.meta.id || app.meta.seed || 'world');
  let best = 0;
  try { best = +localStorage.getItem(key) || 0; } catch (e) { best = 0; }
  let i = 0, score = 0;
  const results = [];
  const card = () => document.getElementById('overlay-card');
  const head = () => `<div class="quiz-top"><h1 style="font-size:20px">History quiz</h1><button class="btn small" data-close-overlay>Close</button></div>`;
  const showQ = () => {
    const q = round[i];
    app.showOverlay(`${head()}<div class="quiz">
      <div class="quiz-meta muted">Question ${i + 1} of ${round.length} · Score ${score}${best ? ` · Best ${best}` : ''}</div>
      <div class="quiz-bar"><span style="width:${(i / round.length) * 100}%"></span></div>
      <p class="quiz-q">${esc(q.q)}</p>
      <div class="quiz-opts">${q.opts.map((o, k) => `<button class="btn quiz-opt" data-qopt="${k}">${esc(o)}</button>`).join('')}</div>
      <p class="quiz-why" hidden></p>
      <div class="quiz-next" hidden><button class="btn primary" data-qnext>${i + 1 < round.length ? 'Next question' : 'See my score'}</button></div></div>`);
    card().style.width = 'min(620px, 100%)';
    card().onclick = onClick;
  };
  const showEnd = () => {
    if (score === round.length && app.achieve) app.achieve('quiz');
    if (score > best) { best = score; try { localStorage.setItem(key, String(score)); } catch (e) { /* private mode */ } }
    const title = TITLES.find(([min]) => score >= min)[1];
    app.showOverlay(`${head()}<div class="quiz">
      <p class="quiz-score">${score} / ${round.length}</p>
      <p class="quiz-title">${esc(title)}</p>
      <p class="muted" style="text-align:center;margin-top:-4px">Your best for this world: ${best} / ${round.length}</p>
      <ol class="quiz-review">${results.map((r) => `<li class="${r.ok ? 'ok' : 'no'}"><span>${r.ok ? '✓' : '✗'}</span> ${esc(r.q)} <a class="lk" href="#" data-k="${r.link[0]}" data-id="${r.link[1]}">${esc(r.link[2])}</a></li>`).join('')}</ol>
      <div style="display:flex;gap:8px;justify-content:center;margin-top:10px"><button class="btn primary" data-qagain>Play again</button></div></div>`);
    card().style.width = 'min(620px, 100%)';
    card().onclick = onClick;
  };
  // (showOverlay clears the card's click handler, so each screen sets it again)
  function onClick(e) {
    const t = e.target;
    if (t.closest('[data-close-overlay]')) { app.hideOverlay(); return; }
    const opt = t.closest('[data-qopt]');
    if (opt && !opt.disabled) {
      const q = round[i];
      const k = +opt.dataset.qopt;
      const ok = k === q.ans;
      if (ok) score++;
      results.push({ q: q.q, ok, link: q.link });
      card().querySelectorAll('[data-qopt]').forEach((b) => {
        b.disabled = true;
        if (+b.dataset.qopt === q.ans) b.classList.add('right');
        else if (b === opt) b.classList.add('wrong');
      });
      const why = card().querySelector('.quiz-why');
      why.innerHTML = `<b>${ok ? 'Right!' : 'Not quite.'}</b> ${esc(q.why)}`;
      why.hidden = false;
      card().querySelector('.quiz-next').hidden = false;
      card().querySelector('[data-qnext]').focus();
      return;
    }
    if (t.closest('[data-qnext]')) { i++; if (i < round.length) showQ(); else showEnd(); return; }
    if (t.closest('[data-qagain]')) { app.hideOverlay(); openQuiz(app); return; }
    const l = t.closest('[data-k][data-id]');
    if (l) { e.preventDefault(); app.hideOverlay(); app.navigate(l.dataset.k, +l.dataset.id); }
  }
  showQ();
}
