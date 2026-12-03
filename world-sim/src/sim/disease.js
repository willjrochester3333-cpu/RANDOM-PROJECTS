// Epidemics: per-province SIR model spreading along borders, trade routes and armies.
import { newId, L, logEvent, TICKS_PER_YEAR, vary } from './core.js';
import { DISEASE_KINDS, DISEASE_ADJ } from './data.js';
import { killPerson } from './people.js';
import { clamp, fmtPop, fmtPct } from '../core/util.js';

export function spawnDisease(sim, origin, opts = {}) {
  const st = sim.state;
  const rng = sim.rng;
  const pr = st.provinces[origin];
  const wp = sim.world.provinces[origin];
  let kind = opts.kind ? DISEASE_KINDS.find((k) => k.kind === opts.kind) : null;
  if (!kind) kind = rng.weighted(DISEASE_KINDS, (k) => k.weight * (k.warm ? clamp((wp.avgTemp - 8) / 12, 0.1, 2) : 1));
  const severe = opts.severity ?? (rng.chance(0.04) ? 2 : rng.chance(0.28) ? 1 : 0);
  const sevMul = [0.45, 0.9, 1.35][severe];
  const cfr = clamp(rng.range(kind.cfr[0], kind.cfr[1]) * sevMul, 0.005, 0.75);
  const beta = rng.range(kind.beta[0], kind.beta[1]) * (severe === 2 ? 1.2 : severe === 0 ? 0.9 : 1);
  const P = st.provinces.length;
  const useOrigin = rng.chance(0.3);
  const noun = rng.pick(kind.names);
  const name = opts.name || (useOrigin ? `${pr.name} ${noun}` : `The ${rng.pick(DISEASE_ADJ)} ${noun}`);
  const d = {
    id: newId(st, 'disease'),
    name,
    kind: kind.kind,
    origin,
    start: st.tick,
    end: null,
    beta, gamma: rng.range(kind.gamma[0], kind.gamma[1]), cfr, wane: kind.wane, warm: kind.warm,
    severity: severe,
    deaths: 0,
    peakInfected: 0,
    provsHit: 1,
    nationsHit: [],
    I: new Array(P).fill(0),
    R: new Array(P).fill(0),
    hit: new Array(P).fill(0),
    active: true,
    divine: !!opts.divine,
  };
  d.I[origin] = 0.002;
  // hit[p] holds 2 + the months since the outbreak began when the sickness first reached p
  d.hit[origin] = 2;
  st.diseases[d.id] = d;
  sim.activeDiseases.add(d.id);
  const owner = st.nations[pr.owner];
  const sevWord = ['A new sickness', 'A deadly new disease', 'A terrible pestilence'][severe];
  const healers = sim.worldEra >= 6 ? 'doctors' : 'healers';
  logEvent(sim, 'plague', severe === 2 ? 4 : 3, vary(sim, [
    `${sevWord}, ${L.d(d)}, broke out in ${L.v(pr)}${owner ? ` (${L.nt(owner)})` : ''}.`,
    `In ${L.v(pr)}${owner ? `, in ${L.nt(owner)}` : ''}, people began to fall sick with a new illness: ${L.d(d)}.`,
    `${L.d(d)} appeared in ${L.v(pr)}${owner ? ` (${L.nt(owner)})` : ''}; the ${healers} had never seen its like.`,
  ]), { nations: owner ? [owner.id] : [], loc: origin, k: 'plague_start' });
  return d;
}

export function monthlyDisease(sim) {
  const st = sim.state;
  const rng = sim.rng;
  // --- new outbreaks ---
  const urbanShare = sim.worldUrban || 0.05;
  const pNew = 0.0013 * (1 + urbanShare * 6) * (1 + sim.state.routes.length / 25) * (sim.activeDiseases.size >= 3 ? 0.2 : 1);
  if (rng.chance(pNew)) {
    const origin = rng.weighted(st.provinces, (p) => {
      const wp = sim.world.provinces[p.id];
      return p.pop * (p.urb + 0.02) * (1 + p.trade) * (wp.avgTemp > 18 ? 1.6 : 1) * (p.famine > 0 || p.devast > 0.2 ? 2 : 1);
    });
    if (origin && origin.pop > 5000) spawnDisease(sim, origin.id);
  }
  if (!sim.activeDiseases.size) return;
  const P = st.provinces.length;
  const W = sim.world.provinces;
  if (!sim._dTmp || sim._dTmp.length !== P) sim._dTmp = new Float64Array(P);
  const newI = sim._dTmp;
  for (const did of [...sim.activeDiseases]) {
    const d = st.diseases[did];
    if (!d || !d.active) { sim.activeDiseases.delete(did); continue; }
    const I = d.I, R = d.R;
    let total = 0;
    const ageYears = (st.tick - d.start) / TICKS_PER_YEAR;
    const fade = ageYears > 4 ? Math.pow(0.9, ageYears - 4) : 1;
    for (let p = 0; p < P; p++) {
      const pr = st.provinces[p];
      if (pr.pop < 1) { newI[p] = 0; continue; }
      const wp = W[p];
      const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
      const sanit = owner && owner.mods ? owner.mods.sanit : 1;
      const med = owner && owner.mods ? owner.mods.med : 1;
      const dens = clamp(0.5 + 0.22 * Math.log10(pr.pop * (pr.urb + 0.02) / 1e3 + 1), 0.35, 1.7);
      const warmF = d.warm ? clamp((wp.avgTemp - 4) / 16, 0.1, 1.5) * d.warm + (1 - d.warm) : 1;
      let ext = 0;
      for (const nb of wp.nbrs) ext += I[nb];
      ext *= 0.055;
      const tl = sim.tradeLinks[p];
      if (tl) for (const q of tl) ext += I[q] * 0.16;
      const quarantine = owner && owner.quarantine ? 0.45 : 1;
      const force = d.beta * sanit * warmF * fade * (I[p] * dens + ext * quarantine);
      const S = Math.max(0, 1 - I[p] - R[p]);
      const inf = S * (1 - Math.exp(-force));
      const rec = d.gamma * I[p];
      const deathFrac = rec * d.cfr * med;
      let ni = I[p] + inf - rec;
      if (ni * pr.pop < 2) ni = 0;
      newI[p] = ni;
      R[p] = Math.min(1, R[p] + rec - deathFrac) * (1 - d.wane);
      if (deathFrac > 0) {
        const dead = deathFrac * pr.pop;
        pr.pop -= dead;
        d.deaths += dead;
        sim.deaths.plague += dead;
        pr.plagueHit = Math.min(1, pr.plagueHit + deathFrac * 6);
      }
      if (ni > 0.0005 && !d.hit[p]) {
        d.hit[p] = st.tick - d.start + 2;
        d.provsHit++;
        if (owner && !d.nationsHit.includes(owner.id)) {
          d.nationsHit.push(owner.id);
          if (d.severity >= 1 && owner.provs.length >= 6 && owner.capital === p) {
            logEvent(sim, 'plague', 2, `${L.d(d)} reached ${L.v(pr)}, capital of ${L.nt(owner)}.`, { nations: [owner.id], loc: p });
          }
          // wise rulers order quarantines
          const ruler = st.people[owner.ruler];
          if (ruler && (ruler.adm + ruler.lrn > 13 || (owner.mods && owner.mods.sanit < 0.9)) && rng.chance(0.4)) owner.quarantine = st.tick + 36;
        }
      }
      total += ni * pr.pop;
    }
    for (let p = 0; p < P; p++) I[p] = newI[p];
    if (total > d.peakInfected) d.peakInfected = total;
    // rulers can catch it
    if (rng.chance(0.15)) {
      for (const nid of d.nationsHit) {
        const n = st.nations[nid];
        if (!n || !n.alive) continue;
        const r = st.people[n.ruler];
        if (r && I[n.capital] > 0.01 && rng.chance(I[n.capital] * d.cfr * 3)) killPerson(sim, r, 'plague');
      }
    }
    if (total < 30 || ageYears > 20) endDisease(sim, d);
  }
  // quarantine flags expire
  if (st.tick % 12 === 0) for (const id of sim.aliveNations()) { const n = st.nations[id]; if (n.quarantine && n.quarantine < st.tick) n.quarantine = 0; }
}

function endDisease(sim, d) {
  const st = sim.state;
  d.active = false;
  d.end = st.tick;
  sim.activeDiseases.delete(d.id);
  const years = Math.max(1, Math.round((d.end - d.start) / TICKS_PER_YEAR));
  const worldPop = sim.worldPop || 1;
  const share = d.deaths / (worldPop + d.deaths);
  let imp = d.deaths > 1e5 ? 3 : 2;
  if (share > 0.03) imp = 4;
  if (share > 0.1) imp = 5;
  // the single worst pandemic in memory earns a new name
  if (share > 0.12 && !st.flags.greatMortality) { st.flags.greatMortality = d.id; d.oldName = d.name; d.name = 'The Great Mortality'; }
  if (d.deaths > 2000 || d.provsHit > 3) {
    logEvent(sim, 'plague', imp, `${L.d(d)} finally burned out after ${years} year${years === 1 ? '' : 's'}, having killed ${fmtPop(d.deaths)} people${share > 0.01 ? ` (${fmtPct(share, 1)} of the world)` : ''} across ${d.provsHit === 1 ? 'a single province' : `${d.provsHit} provinces`}.`, { nations: d.nationsHit.slice(0, 8), loc: d.origin });
  }
  // free the big arrays; keep a compact footprint, in the order the provinces were reached, and
  // the month each was reached (older saves only knew that a province was hit, not when)
  const fp = [];
  for (let i = 0; i < d.hit.length; i++) if (d.hit[i]) fp.push(i);
  fp.sort((a, b) => d.hit[a] - d.hit[b]);
  d.footprint = fp;
  if (fp.some((i) => d.hit[i] >= 2)) d.arrive = fp.map((i) => (d.hit[i] >= 2 ? d.hit[i] - 2 : -1));
  delete d.I; delete d.R; delete d.hit;
}

/** armies pick up and spread disease */
export function armyDisease(sim, army) {
  const st = sim.state;
  for (const did of sim.activeDiseases) {
    const d = st.diseases[did];
    if (!d || !d.I) continue;
    if (d.I[army.prov] > 0.004) army.carry = d.id;
    else if (army.carry === d.id) {
      d.I[army.prov] = Math.max(d.I[army.prov], 0.0008);
      if (sim.rng.chance(0.3)) army.carry = null;
    }
    if (army.carry === d.id) {
      const lost = army.soldiers * d.cfr * 0.04;
      army.soldiers -= lost;
    }
  }
}
