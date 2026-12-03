// Elections in the realms that choose their leaders. Every leader the simulation elected in a
// republic, city-state, merchant republic or democracy stood for a faction or a party, and every
// election has a result: votes, seats in the assembly (a hemicycle), turnout and who could vote at
// all — free men of property in antiquity, the nobles of the Golden Book in a merchant republic,
// men of property, then all men, then everyone. Parties belong to their age (the Few and the Many;
// the Court and Country parties; conservatives, liberals and labour; faith democrats and
// communists; greens and populists; technocrats and the Party of the Stars), and the voters judge
// each government on its term: a lost war, a plague or a famine turns them out; a victory or a
// golden age keeps them in. The winner is always the leader the simulation actually elected.
import { RNG } from '../core/rng.js';
import { yearOf, TICKS_PER_YEAR, needsArticle } from '../sim/core.js';
import { fmtInt, fmtPop, clamp, listJoin } from '../core/util.js';
import { esc, link } from './dom.js';

export const ELECTIVE = new Set(['democracy', 'republic', 'citystate', 'merchant']);

// pos: left (-1) to right (+1), for seating; w: usual strength
const P = (key, name, color, pos, w, desc) => ({ key, name, color, pos, w, desc });
function partiesFor(era, gov, faithAdj) {
  if (gov === 'merchant' && era <= 5) return [P('old', 'the Old Houses', '#6b4f8a', 0.6, 40, 'the ancient families of the Golden Book'), P('new', 'the New Houses', '#2f7f8a', 0, 35, 'families grown rich in living memory'), P('guild', 'the Guilds', '#b0642f', -0.5, 25, 'masters of the crafts')];
  if (era <= 3) return [P('few', 'the Few', '#6b4f8a', 0.6, 40, 'the old landed families'), P('many', 'the Many', '#b5553a', -0.6, 40, 'farmers and craftsmen'), P('harbour', 'the Harbour faction', '#2f7f9a', 0, 20, 'shipowners and traders')];
  if (era <= 5) return [P('court', 'the Court party', '#41558c', 0.5, 40, 'officials and courtiers'), P('country', 'the Country party', '#7a6a2a', 0.2, 35, 'landowners and squires'), P('patriots', 'the Patriots', '#b0402f', -0.5, 25, 'reformers and pamphleteers')];
  if (era <= 7) return [P('cons', 'the Conservatives', '#3b5ea8', 0.6, 32, 'property, church and order'), P('lib', 'the Liberals', '#d9a521', 0.1, 26, 'free trade and the vote'), P('lab', 'the Labour Party', '#c0392b', -0.6, 24, 'the workers of the new factories'), P('agr', 'the Agrarians', '#6f8f3a', 0.3, 12, 'the farmers'), P('nat', 'the Nationalists', '#5a3d2b', 0.9, 6, 'the nation above all')];
  if (era === 8) return [P('fd', faithAdj ? `the ${faithAdj} Democrats` : 'the Christian-style Democrats', '#d35400', 0.45, 30, 'faith, family and the market'), P('sd', 'the Social Democrats', '#c0392b', -0.45, 30, 'the welfare state'), P('lib', 'the Liberals', '#d9a521', 0.1, 12, 'free markets and free speech'), P('com', 'the Communists', '#8b0000', -0.95, 14, 'the revolution'), P('nat', 'the Nationalists', '#5a3d2b', 0.9, 8, 'the nation above all')];
  if (era === 9) return [P('cons', 'the Conservatives', '#3b5ea8', 0.5, 28, 'low taxes and tradition'), P('sd', 'the Social Democrats', '#c0392b', -0.45, 27, 'the welfare state'), P('green', 'the Greens', '#2e8b57', -0.3, 15, 'the climate and the forests'), P('lib', 'the Liberals', '#d9a521', 0.1, 12, 'open markets and open borders'), P('pop', 'the Populists', '#7d3c98', 0.85, 18, 'the people against the elites')];
  return [P('cons', 'the Conservatives', '#3b5ea8', 0.5, 22, 'tradition on a changing world'), P('sd', 'the Social Democrats', '#c0392b', -0.45, 22, 'nobody left behind'), P('green', 'the Greens', '#2e8b57', -0.25, 18, 'a living planet'), P('tech', 'the Technocrats', '#16a085', 0.05, 20, 'government by experts and machines'), P('stars', 'the Party of the Stars', '#34495e', 0.3, 18, 'colonies among the planets')];
}

function suffrage(era, gov) {
  if (gov === 'merchant' && era <= 5) return { share: 0.004, who: 'the nobles of the Golden Book' };
  if (era <= 3) return { share: 0.05, who: 'free men of property' };
  if (era <= 5) return { share: 0.06, who: 'men of property' };
  if (era === 6) return { share: 0.24, who: 'all men over twenty-one' };
  if (era === 7) return { share: 0.62, who: 'all men and women over twenty-one' };
  return { share: 0.72, who: 'everyone over eighteen' };
}
function assembly(era, gov, pop) {
  if (gov === 'merchant' && era <= 5) return { seats: 480, name: 'the Great Council' };
  if (era <= 3) return { seats: gov === 'citystate' ? 300 : 300, name: gov === 'citystate' ? 'the Council' : 'the Senate' };
  if (era <= 5) return { seats: clamp(Math.round(Math.cbrt(pop) / 2 / 10) * 10, 100, 560), name: 'the Estates' };
  return { seats: clamp(Math.round(Math.cbrt(pop)), 61, 651), name: era >= 9 ? 'the Assembly' : 'the Parliament' };
}

const nm = (n) => `${needsArticle(n.name) ? 'the ' : ''}${n.name}`;

/** what the voters held against (or for) a government, from its term in office */
function judge(st, n, t0, t1) {
  const reasons = [];
  let mood = 0;
  for (const w of Object.values(st.wars)) {
    const side = w.att.includes(n.id) ? 'att' : w.def.includes(n.id) ? 'def' : null;
    if (!side || w.start > t1 || (w.end != null && w.end < t0)) continue;
    if (w.end == null || w.end > t1) { mood -= 0.6; reasons.push({ t: `the long ${w.name}`, v: -0.6 }); continue; }
    const won = (w.outcome === 'attacker' && side === 'att') || (w.outcome === 'defender' && side === 'def');
    const lost = (w.outcome === 'attacker' && side === 'def') || (w.outcome === 'defender' && side === 'att');
    if (won) { mood += 1.4; reasons.push({ t: `victory in the ${w.name}`, v: 1.4 }); } else if (lost) { mood -= 2; reasons.push({ t: `defeat in the ${w.name}`, v: -2 }); } else { mood -= 0.4; reasons.push({ t: `the inconclusive ${w.name}`, v: -0.4 }); }
  }
  for (const d of Object.values(st.diseases)) {
    if (!d.nationsHit.includes(n.id) || d.start > t1 || d.start < t0 - 2 * TICKS_PER_YEAR) continue;
    mood -= 1; reasons.push({ t: /^The /.test(d.name) ? `the ${d.name.slice(4)}` : `the ${d.name}`, v: -1 });
  }
  for (const e of st.events) if (e.k === 'famine' && e.t >= t0 && e.t <= t1 && e.n.includes(n.id)) { mood -= 1; reasons.push({ t: `the famine of ${yearOf(e.t)}`, v: -1 }); break; }
  if (n.golden && n.golden > t0 && n.golden - 30 * TICKS_PER_YEAR < t1) { mood += 1; reasons.push({ t: 'a golden age of plenty', v: 1 }); }
  return { mood, reasons };
}

/** every election of the realm's present form of government, oldest first */
export function electionsOf(app, n) {
  const st = app.sim.state;
  if (!ELECTIVE.has(n.gov)) return [];
  const terms = [];
  for (const p of Object.values(st.people)) for (const t of p.titles || []) if (t.nation === n.id && t.from >= n.govSince) terms.push({ p, from: t.from, to: t.to });
  terms.sort((a, b) => a.from - b.from);
  const faith = st.religions[n.religion];
  const faithAdj = faith ? faith.name.split(/\s+/)[0].replace(/[^A-Za-z'-]/g, '') : '';
  const out = [];
  let prev = null;
  for (let k = 0; k < terms.length; k++) {
    const T = terms[k];
    const y = yearOf(T.from);
    const stat = st.history.stats.find((s) => s.y >= y) || st.history.stats[st.history.stats.length - 1];
    const era = clamp(stat ? stat.era : n.era, 0, 10);
    const rng = new RNG(`elec:${app.world.seed}:${n.id}:${T.from}`);
    const parties = partiesFor(era, n.gov, faithAdj);
    // the party of the leader the simulation elected
    let party, verdict = null;
    const same = prev && prev.parties.map((q) => q.key).join() === parties.map((q) => q.key).join();
    if (same) {
      verdict = judge(st, n, prev.from, T.from);
      const keep = rng.chance(clamp(0.55 + 0.13 * verdict.mood, 0.08, 0.92));
      party = keep ? prev.winner : rng.weighted(parties.filter((q) => q.key !== prev.winner), parties.filter((q) => q.key !== prev.winner).map((q) => q.w)).key;
      verdict.kept = keep;
    } else party = rng.weighted(parties, parties.map((q) => q.w)).key;
    // votes
    let shares = parties.map((q) => Math.max(1.5, q.w + rng.gauss(0, 6) + (same && q.key === prev.winner ? verdict.mood * 3 : 0)));
    const wi = parties.findIndex((q) => q.key === party);
    const top = shares.indexOf(Math.max(...shares));
    if (top !== wi) [shares[top], shares[wi]] = [shares[wi], shares[top]];
    const sum = shares.reduce((a, x) => a + x, 0);
    shares = shares.map((x) => (100 * x) / sum);
    const pop = T.from === st.tick ? n.pop : n.pop; // the realm's people now stand for its people then
    const asm = assembly(era, n.gov, pop);
    const suf = suffrage(era, n.gov);
    const turnout = era <= 5 ? rng.range(0.35, 0.6) : rng.range(0.52, 0.86);
    const votes = Math.round(pop * suf.share * turnout);
    // seats by largest remainder, with a threshold in the modern ages
    const thr = era >= 6 ? 4 : 0;
    const eligible = shares.map((s) => (s >= thr ? s : 0));
    const es = eligible.reduce((a, x) => a + x, 0);
    const quota = es / asm.seats;
    const seats = eligible.map((s) => Math.floor(s / quota));
    let left = asm.seats - seats.reduce((a, x) => a + x, 0);
    const rema = eligible.map((s, i) => [i, s / quota - Math.floor(s / quota)]).sort((a, b) => b[1] - a[1]);
    for (let i = 0; left > 0 && i < rema.length; i++, left--) if (eligible[rema[i][0]] > 0) seats[rema[i][0]]++;
    const majority = seats[wi] * 2 > asm.seats;
    // coalition partners, the nearest in outlook first, until there is a majority
    const partners = [];
    if (!majority) {
      const order = seats.map((x, i) => [i, x]).filter(([i, x]) => i !== wi && x > 0).sort((a, b) => Math.abs(parties[a[0]].pos - parties[wi].pos) - Math.abs(parties[b[0]].pos - parties[wi].pos) || b[1] - a[1]);
      const single = order.find(([i]) => (seats[wi] + seats[i]) * 2 > asm.seats && Math.abs(parties[i].pos - parties[wi].pos) < 0.7);
      if (single) partners.push(single[0]);
      else { let tot = seats[wi]; for (const [i, x] of order) { partners.push(i); tot += x; if (tot * 2 > asm.seats) break; } }
    }
    const partner = partners.length ? partners[0] : null;
    const e = { y, from: T.from, leader: T.p, era, parties, shares, seats, winner: party, wi, asm, suf, turnout, votes, majority, partner, partners, verdict, prevLeader: prev ? prev.leader : null, prevParty: prev ? prev.parties.find((q) => q.key === prev.winner) : null };
    out.push(e);
    prev = e;
  }
  return out;
}

function hemicycle(e, W = 340) {
  const N = e.asm.seats;
  const R = W / 2 - 6, r0 = R * 0.38;
  let rows = Math.max(3, Math.min(14, Math.round(Math.sqrt(N / 4.2))));
  const radii = Array.from({ length: rows }, (_, i) => r0 + ((R - r0) * (i + 0.5)) / rows);
  const tot = radii.reduce((a, x) => a + x, 0);
  const per = radii.map((r) => Math.max(1, Math.round((N * r) / tot)));
  let diff = N - per.reduce((a, x) => a + x, 0);
  for (let i = rows - 1; diff !== 0; i = (i - 1 + rows) % rows) { per[i] += Math.sign(diff); diff -= Math.sign(diff); }
  const seats = [];
  radii.forEach((r, i) => { for (let k = 0; k < per[i]; k++) { const a = Math.PI - (Math.PI * (k + 0.5)) / per[i]; seats.push({ a, r }); } });
  seats.sort((p, q) => q.a - p.a || p.r - q.r);
  const order = e.parties.map((q, i) => i).sort((a, b) => e.parties[a].pos - e.parties[b].pos);
  const colors = [];
  for (const i of order) for (let k = 0; k < e.seats[i]; k++) colors.push(e.parties[i].color);
  const dot = Math.max(1.2, Math.min(6, ((R - r0) / rows) * 0.42));
  const C = W / 2, base = R + 6;
  let s = '';
  seats.forEach((p, i) => { s += `<circle cx="${(C + p.r * Math.cos(p.a)).toFixed(1)}" cy="${(base - p.r * Math.sin(p.a)).toFixed(1)}" r="${dot.toFixed(2)}" fill="${colors[i] || '#ccc'}"/>`; });
  s += `<text x="${C}" y="${base - 6}" text-anchor="middle" class="el-n">${fmtInt(N)}</text><text x="${C}" y="${base + 10}" text-anchor="middle" class="el-s">seats</text>`;
  return `<svg class="el-hemi" viewBox="0 0 ${W} ${base + 16}" role="img" aria-label="Seats in ${esc(e.asm.name)}">${s}</svg>`;
}

function electionHTML(app, n, list, idx) {
  const st = app.sim.state;
  const e = list[idx];
  const W = e.parties[e.wi];
  const who = link('p', e.leader.id, e.leader.name);
  const rows = e.parties.map((q, i) => ({ q, i })).sort((a, b) => e.shares[b.i] - e.shares[a.i]).map(({ q, i }) => `<tr${i === e.wi ? ' class="win"' : ''}><td><span class="el-sw" style="background:${q.color}"></span>${esc(q.name.replace(/^the /, '').replace(/^./, (c) => c.toUpperCase()))}<div class="muted el-desc">${esc(q.desc)}</div></td><td>${e.shares[i].toFixed(1)}%</td><td>${e.seats[i]}</td></tr>`).join('');
  let story = `${who} led ${esc(W.name)} to victory${e.majority ? `, winning ${e.seats[e.wi]} of the ${fmtInt(e.asm.seats)} seats in ${esc(e.asm.name)} — a majority of their own.` : ` with ${e.seats[e.wi]} of the ${fmtInt(e.asm.seats)} seats in ${esc(e.asm.name)}, and governed in coalition with ${e.partners.length ? listJoin(e.partners.map((i) => esc(e.parties[i].name))) : 'the support of smaller groups'}.`}`;
  if (e.verdict && e.prevParty) {
    const bad = e.verdict.reasons.filter((r) => r.v < 0).map((r) => esc(r.t));
    const good = e.verdict.reasons.filter((r) => r.v > 0).map((r) => esc(r.t));
    if (e.verdict.kept) story += good.length ? ` The voters rewarded ${esc(e.prevParty.name)} for ${good.slice(0, 2).join(' and ')}.` : bad.length ? ` ${esc(e.prevParty.name.replace(/^./, (c) => c.toUpperCase()))} held on despite ${bad.slice(0, 2).join(' and ')}.` : ` ${esc(e.prevParty.name.replace(/^./, (c) => c.toUpperCase()))} kept power after a quiet term.`;
    else story += bad.length ? ` The voters punished ${esc(e.prevParty.name)} for ${bad.slice(0, 2).join(' and ')}.` : ` After a quiet term the voters simply wanted a change from ${esc(e.prevParty.name)}.`;
  } else if (idx === 0) story += ' It was the first election of this form of government.';
  const nav = list.length > 1 ? `<div class="el-list">${list.slice(-14).map((x) => { const j = list.indexOf(x); const q = x.parties[x.wi]; return `<button class="el-chip${j === idx ? ' on' : ''}" data-elec="${j}" title="${esc(x.leader.name)} — ${esc(q.name)}"><span class="el-sw" style="background:${q.color}"></span>${fmtInt(x.y)}</button>`; }).join('')}</div>` : '';
  return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">Elections in ${esc(nm(n))}</h1><button class="btn small" data-close-overlay>Close</button></div>
    ${nav}
    <h3 style="margin-top:6px">The election of Year ${fmtInt(e.y)}</h3>
    <div class="el-wrap">${hemicycle(e)}</div>
    <p class="el-story">${story}</p>
    <table class="el-table"><tr><th>Party</th><th>Votes</th><th>Seats</th></tr>${rows}</table>
    <p class="muted" style="font-size:12.5px;margin-top:6px">Who could vote: ${esc(e.suf.who)}. About ${fmtPop(e.votes)} votes were cast (turnout ${Math.round(e.turnout * 100)}%).</p>`;
}

export function openElections(app, nid, idx = -1) {
  const st = app.sim.state;
  const n = st.nations[nid];
  if (!n) return;
  const list = electionsOf(app, n);
  if (!list.length) { app.showOverlay(`<p>No elections are recorded for ${esc(nm(n))}.</p><button class="btn small" data-close-overlay>Close</button>`); }
  else app.showOverlay(electionHTML(app, n, list, idx < 0 ? list.length - 1 : idx));
  const el = document.getElementById('overlay-card');
  el.style.width = 'min(620px, 100%)';
  el.onclick = (ev) => {
    if (ev.target.closest('[data-close-overlay]')) { app.hideOverlay(); return; }
    const b = ev.target.closest('[data-elec]');
    if (b) { el.innerHTML = electionHTML(app, n, list, +b.dataset.elec); return; }
    const a = ev.target.closest('a.lk');
    if (a) { ev.preventDefault(); app.hideOverlay(); app.navigate(a.dataset.k, +a.dataset.id); }
  };
  app.achieve('elections');
}
