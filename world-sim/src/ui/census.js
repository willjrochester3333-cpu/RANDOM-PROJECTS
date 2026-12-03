// The census of a realm: its people by age and sex, drawn as a pyramid. The shape comes from the
// age — many children and few old people while most children die young, a bulge of young adults when
// medicine arrives, an ageing column in the last ages — and the dents in it come from the realm's
// own history: cohorts thinned by each plague that reached it (the young and the old worst of all),
// the young men lost in its wars, the children never born in plague, war and famine years, and the
// boom of births when the soldiers came home. Each dent is labelled with what made it.
import { yearOf, TICKS_PER_YEAR, needsArticle } from '../sim/core.js';
import { ERAS } from '../sim/data.js';
import { fmtPop, fmtInt, clamp } from '../core/util.js';
import { esc } from './dom.js';

const BANDS = 17; // 0-4 … 75-79, 80+
// per age: chance of dying before five, background yearly death rate, ageing (Gompertz) term
const Q5 = [0.42, 0.4, 0.4, 0.38, 0.36, 0.3, 0.22, 0.1, 0.04, 0.01, 0.005];
const A0 = [0.009, 0.0085, 0.0085, 0.008, 0.007, 0.0065, 0.005, 0.0025, 0.0012, 0.0007, 0.0004];
const B0 = [0.0008, 0.0007, 0.0007, 0.0006, 0.00055, 0.0005, 0.00035, 0.0002, 0.0001, 0.00005, 0.00003];
const TITLE = ['A tally of the people, made for the levy', 'Census', 'Census', 'Book of hearths', 'Census', 'Census', 'Census', 'National census', 'National census', 'National census', 'Population register'];

/** chance of being alive at age x */
function survival(era, x, female) {
  const e = clamp(era, 0, 10);
  const c = 0.085;
  // children: q5 spread over the first five years
  const child = x < 5 ? Math.pow(1 - Q5[e], x / 5) : 1 - Q5[e];
  if (x <= 5) return child;
  let A = A0[e], B = B0[e];
  if (female) { B *= e >= 6 ? 0.75 : 0.95; }
  let cum = A * (x - 5) + (B / c) * (Math.exp(c * x) - Math.exp(c * 5));
  // childbirth was dangerous for women in the early ages
  if (female && e <= 5) cum += 0.004 * clamp(Math.min(x, 45) - 15, 0, 30);
  return child * Math.exp(-cum);
}

function lifeExpectancy(era) {
  let s = 0;
  for (let x = 0; x < 110; x++) s += (survival(era, x, false) + survival(era, x + 1, false)) / 2;
  return s;
}

function worldPopAt(st, y) {
  const S = st.history.stats;
  let best = S[0];
  for (const s of S) { if (s.y <= y) best = s; else break; }
  return best ? best.pop : 1;
}
function growthNow(st) {
  const S = st.history.stats;
  if (S.length < 30) return 0.004;
  const a = S[S.length - 26], b = S[S.length - 1];
  return clamp(Math.log(Math.max(1, b.pop) / Math.max(1, a.pop)) / Math.max(1, b.y - a.y), -0.01, 0.025);
}

const nm = (n) => `${needsArticle(n.name) ? 'the ' : ''}${n.name}`;
const dzName = (d) => (/^The /.test(d.name) ? `the ${d.name.slice(4)}` : `the ${d.name}`);

/** the shocks of history that left their mark on the living */
function shocksOf(st, n) {
  const now = yearOf(st.tick);
  const out = [];
  for (const d of Object.values(st.diseases)) {
    if (!d.nationsHit.includes(n.id)) continue;
    const s0 = yearOf(d.start), s1 = d.end != null ? yearOf(d.end) : now;
    if (now - s0 > 95) continue;
    const sev = clamp((d.deaths / Math.max(1, worldPopAt(st, s0))) * 1.3, 0.01, 0.45);
    out.push({ kind: 'plague', y0: s0, y1: s1, sev, label: `${dzName(d)} (${fmtInt(s0)}${s1 > s0 ? `–${fmtInt(s1)}` : ''})`, d });
  }
  for (const w of Object.values(st.wars)) {
    const side = w.att.includes(n.id) ? 'att' : w.def.includes(n.id) ? 'def' : null;
    if (!side) continue;
    const y0 = yearOf(w.start), y1 = w.end != null ? yearOf(w.end) : now;
    if (now - y0 > 95) continue;
    const members = side === 'att' ? w.att : w.def;
    const leader = side === 'att' ? w.attLeader : w.defLeader;
    const loss = (side === 'att' ? w.attLoss : w.defLoss) * (members.length === 1 ? 1 : leader === n.id ? 0.7 : 0.3 / (members.length - 1));
    const rate = clamp(loss / Math.max(1, n.pop * 0.12), 0, 0.6);
    if (rate < 0.01) continue;
    out.push({ kind: 'war', y0, y1, sev: rate, label: `${/^the /i.test(w.name) ? '' : 'the '}${w.name} (${fmtInt(y0)}${y1 > y0 ? `–${fmtInt(y1)}` : ''})`, w, ended: w.end != null });
  }
  for (const e of st.events) {
    if (e.k !== 'famine' || !e.n.includes(n.id)) continue;
    const y = yearOf(e.t);
    if (now - y > 95) continue;
    out.push({ kind: 'famine', y0: y, y1: y + 1, sev: 0.1, label: `the famine of ${fmtInt(y)}` });
  }
  return out;
}

export function censusOf(app, n) {
  const st = app.sim.state;
  const Y = yearOf(st.tick);
  const era = n.era;
  const r = growthNow(st);
  const shocks = shocksOf(st, n);
  const M = new Array(BANDS).fill(0), F = new Array(BANDS).fill(0);
  const marks = new Map(); // what -> { label, bands, eff }
  const note = (i, label, eff) => { const m = marks.get(label) || { label, bands: [], eff: 0 }; m.bands.push(i); m.eff = Math.max(m.eff, eff); marks.set(label, m); };
  for (let i = 0; i < BANDS; i++) {
    const a0 = i * 5, a1 = i === BANDS - 1 ? 100 : a0 + 5;
    let m = 0, f = 0;
    for (let a = a0; a < a1; a++) {
      const w = Math.exp(-r * (a + 0.5));
      m += survival(era, a + 0.5, false) * w * 1.04; // a few more boys are born than girls
      f += survival(era, a + 0.5, true) * w;
    }
    // the cohort: born between Y - a1 and Y - a0
    const bornMid = Y - (a0 + a1) / 2;
    let km = 1, kf = 1;
    for (const s of shocks) {
      const ageAt = s.y0 - bornMid;
      let eff = 0, effM = 0;
      if (s.kind === 'plague') {
        if (bornMid >= s.y0 - 2 && bornMid <= s.y1 + 2) eff = 0.6 * s.sev; // children not born
        else if (ageAt > 0) eff = s.sev * (ageAt < 5 ? 1.3 : ageAt > 55 ? 1.5 : 0.8);
      } else if (s.kind === 'war') {
        if (ageAt >= 17 && ageAt <= 38) effM = s.sev;
        if (bornMid >= s.y0 && bornMid <= s.y1) eff = Math.min(0.25, s.sev * 0.6);
        else if (s.ended && bornMid > s.y1 && bornMid <= s.y1 + 6 && s.sev > 0.04) eff = -Math.min(0.25, s.sev * 1.5); // the boom
      } else if (s.kind === 'famine') {
        if (Math.abs(bornMid - s.y0) <= 2.5) eff = 0.08;
        else if (ageAt > 0 && (ageAt < 5 || ageAt > 60)) eff = 0.06;
      }
      if (eff || effM) {
        km *= (1 - eff) * (1 - effM);
        kf *= 1 - eff;
        const shown = Math.abs(eff) + effM / 2;
        if (shown >= 0.035) {
          const what = s.kind === 'war' && effM ? `men who fought in ${esc(s.label)}`
            : s.kind === 'war' && eff < 0 ? `the boom of births after ${esc(s.label)}`
            : (bornMid >= s.y0 - 2 && bornMid <= s.y1 + 2) || (s.kind === 'war' && eff > 0) ? `few children born during ${esc(s.label)}`
            : s.kind === 'famine' ? `those who survived ${esc(s.label)}` : `survivors of ${esc(s.label)}`;
          note(i, what, shown);
        }
      }
    }
    M[i] = m * clamp(km, 0.2, 1.6);
    F[i] = f * clamp(kf, 0.2, 1.6);
  }
  const tot = M.reduce((a, x) => a + x, 0) + F.reduce((a, x) => a + x, 0);
  const scale = n.pop / tot;
  for (let i = 0; i < BANDS; i++) { M[i] *= scale; F[i] *= scale; }
  // median age, dependants per hundred of working age
  let acc = 0, median = 0;
  for (let i = 0; i < BANDS; i++) { const b = M[i] + F[i]; if (acc + b >= n.pop / 2) { median = i * 5 + (5 * (n.pop / 2 - acc)) / b; break; } acc += b; }
  const young = M.slice(0, 3).reduce((a, x) => a + x, 0) + F.slice(0, 3).reduce((a, x) => a + x, 0);
  const old = M.slice(13).reduce((a, x) => a + x, 0) + F.slice(13).reduce((a, x) => a + x, 0);
  const dep = (100 * (young + old)) / Math.max(1, n.pop - young - old);
  // the strongest few marks
  const list = [...marks.values()].map((m) => ({ ...m, band: m.bands[0], last: m.bands[m.bands.length - 1] }));
  list.sort((a, b) => b.eff - a.eff);
  const top = list.slice(0, 6).sort((a, b) => a.band - b.band);
  return { M, F, Y, era, e0: lifeExpectancy(era), median, dep, marks: top, r };
}

function pyramidSVG(c, W = 360) {
  const rowH = 15, top = 8, mid = W / 2, lab = 30;
  const H = top + BANDS * rowH + 26;
  const max = Math.max(...c.M, ...c.F) || 1;
  const half = mid - lab / 2 - 6;
  let s = '';
  const marked = new Map();
  c.marks.forEach((m, k) => { for (const b of m.bands) { if (!marked.has(b)) marked.set(b, []); if (b === m.band) marked.get(b).push(k + 1); } });
  for (let i = 0; i < BANDS; i++) {
    const y = top + (BANDS - 1 - i) * rowH;
    const wm = (c.M[i] / max) * half, wf = (c.F[i] / max) * half;
    const hit = marked.has(i);
    s += `<rect x="${(mid - lab / 2 - wm).toFixed(1)}" y="${y + 1}" width="${wm.toFixed(1)}" height="${rowH - 2}" fill="${hit ? '#5b7fb8' : '#87a6d6'}" rx="1.5"/>`;
    s += `<rect x="${(mid + lab / 2).toFixed(1)}" y="${y + 1}" width="${wf.toFixed(1)}" height="${rowH - 2}" fill="${hit ? '#c0687a' : '#e19aa8'}" rx="1.5"/>`;
    s += `<text x="${mid}" y="${y + rowH / 2 + 1}" text-anchor="middle" dominant-baseline="middle" class="cs-age">${i === BANDS - 1 ? '80+' : i * 5}</text>`;
    if (hit && marked.get(i).length) {
      const nums = marked.get(i);
      const x = mid + lab / 2 + wf + 4;
      nums.forEach((k, j) => {
        const cx = Math.min(W - 9, x + 8 + j * 17);
        s += `<circle cx="${cx}" cy="${y + rowH / 2}" r="7" fill="var(--accent, #9b3b2a)"/><text x="${cx}" y="${y + rowH / 2 + 0.5}" text-anchor="middle" dominant-baseline="middle" class="cs-num">${k}</text>`;
      });
    }
  }
  const by = top + BANDS * rowH + 14;
  s += `<text x="${mid - lab / 2 - 4}" y="${by}" text-anchor="end" class="cs-axis">◀ men</text><text x="${mid + lab / 2 + 4}" y="${by}" class="cs-axis">women ▶</text>`;
  return `<svg class="cs-pyr" viewBox="0 0 ${W} ${H}" role="img" aria-label="Population by age and sex">${s}</svg>`;
}

const ageRange = (a, b) => (a === BANDS - 1 ? '80+' : b === BANDS - 1 ? `${a * 5}+` : `${a * 5}–${b * 5 + 4}`);
function ageRanges(bands) {
  const out = [];
  const bs = [...new Set(bands)].sort((x, y) => x - y);
  let a = bs[0], b = bs[0];
  for (const x of bs.slice(1)) { if (x === b + 1) b = x; else { out.push(ageRange(a, b)); a = b = x; } }
  out.push(ageRange(a, b));
  return out.join(', ');
}

export function openCensus(app, nid) {
  const st = app.sim.state;
  const n = st.nations[nid];
  if (!n || !n.alive) return;
  const c = censusOf(app, n);
  const title = TITLE[clamp(n.era, 0, 10)];
  const shape = c.r > 0.009 ? 'a young and growing people, wide at the base' : c.r < 0 ? 'an ageing people, with fewer children every year' : c.e0 < 40 ? 'many children and few who live to grow old' : 'a people neither growing fast nor shrinking';
  const rows = [
    ['People', fmtPop(n.pop)],
    ['Life expectancy at birth', `${Math.round(c.e0)} years`],
    ['Median age', `${Math.round(c.median)}`],
    ['Dependants per 100 of working age', `${Math.round(c.dep)}`],
  ];
  app.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">${esc(title)} of ${esc(nm(n))}, Year ${fmtInt(c.Y)}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 6px">${esc(ERAS[n.era].name)}: ${esc(shape)}.</p>
    <div class="cs-wrap">${pyramidSVG(c)}</div>
    ${c.marks.length ? `<ol class="cs-marks">${c.marks.map((m) => `<li><b>${ageRanges(m.bands)}</b>: ${m.label}</li>`).join('')}</ol>` : '<p class="muted">No great plague, war or famine of the last century has left its mark on the living.</p>'}
    <table class="cs-table">${rows.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>
    <p class="muted" style="font-size:12px;margin-top:6px">Reckoned from the age's chances of life and death and from the realm's own plagues, wars and famines of the last hundred years.</p>`);
  const el = document.getElementById('overlay-card');
  el.style.width = 'min(560px, 100%)';
  el.onclick = (e) => { if (e.target.closest('[data-close-overlay]')) app.hideOverlay(); };
  app.achieve('census');
}
