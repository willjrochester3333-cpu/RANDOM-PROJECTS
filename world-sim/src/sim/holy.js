// Holy cities. Every founded faith reveres the place where it began. When unbelievers take it the
// faithful mourn; preachers call for holy wars to win it back, and the strongest realm of the
// faith that can reach the city may answer. Its return is celebrated across the faith.
import { L, logEvent, TICKS_PER_YEAR } from './core.js';
import { declareWar, power } from './war.js';

export function yearlyHolyCities(sim) {
  const st = sim.state;
  const rng = sim.rng;
  for (const rel of Object.values(st.religions)) {
    if (!rel.alive || rel.type === 'folk' || rel.holy == null || rel.holy < 0) continue;
    const pr = st.provinces[rel.holy];
    if (!pr) continue;
    const holder = pr.owner >= 0 ? st.nations[pr.owner] : null;
    const prev = rel.holyOwner;
    if (prev === undefined) { rel.holyOwner = pr.owner; continue; }
    if (prev !== pr.owner) {
      rel.holyOwner = pr.owner;
      const before = prev >= 0 ? st.nations[prev] : null;
      const wasFaithful = before && before.religion === rel.id;
      const nowFaithful = holder && holder.religion === rel.id;
      if (wasFaithful && holder && !nowFaithful) {
        rel.holyLost = st.tick;
        logEvent(sim, 'religion', 3, `${L.v(pr)}, the holy city of ${L.r(rel)}, fell into the hands of ${L.nt(holder)}, who do not share the faith. Across the lands of ${L.r(rel)} the faithful mourned.`, { nations: [holder.id, before.id], loc: pr.id });
      } else if (nowFaithful && !wasFaithful && rel.holyLost) {
        const years = Math.round((st.tick - rel.holyLost) / TICKS_PER_YEAR);
        rel.holyLost = null;
        logEvent(sim, 'religion', 3, `${L.ntc(holder)} won back ${L.v(pr)} for ${L.r(rel)}${years >= 2 ? ` after ${years} years in unbelieving hands` : ''}. Pilgrims poured into the holy city, singing.`, { nations: [holder.id], loc: pr.id });
      }
    }
    // a call to holy war
    if (!holder || holder.religion === rel.id || sim.worldEra > 6) continue;
    if (rel.lastCrusade && st.tick - rel.lastCrusade < 30 * TICKS_PER_YEAR) continue;
    if (!rng.chance(0.03)) continue;
    const near = new Set();
    for (const p of holder.provs) for (const nb of sim.world.provinces[p].nbrs) { const o = st.provinces[nb].owner; if (o >= 0 && o !== holder.id) near.add(o); }
    const theirs = power(sim, holder);
    const cands = sim.aliveNations().map((id) => st.nations[id]).filter((n) => n.religion === rel.id && n.id !== holder.id && n.provs.length >= 3
      && !n.wars.some((w) => st.wars[w] && st.wars[w].active && (st.wars[w].att.includes(holder.id) || st.wars[w].def.includes(holder.id)))
      && !(n.allies || []).includes(holder.id) && n.overlord !== holder.id && holder.overlord !== n.id
      && (near.has(n.id) || (n.mods && n.mods.naval >= 30)));
    if (!cands.length) continue;
    const best = cands.map((n) => [n, power(sim, n) * (near.has(n.id) ? 1.3 : 0.8)]).sort((a, b) => b[1] - a[1])[0];
    if (!best || best[1] < theirs * 0.75) continue;
    const n = best[0];
    rel.lastCrusade = st.tick;
    const ruler = st.people[n.ruler];
    const from = holder.name.includes(pr.name) || (holder.root && pr.name.startsWith(holder.root)) ? 'its unbelieving masters' : L.nt(holder);
    logEvent(sim, 'religion', 3, `Preachers of ${L.r(rel)} called on the faithful to free ${L.v(pr)} from ${from}, and ${ruler ? L.p(ruler) + ' of ' : ''}${L.nt(n)} took up the call.`, { nations: [n.id, holder.id], loc: pr.id });
    declareWar(sim, n, holder, 'holy', pr.id);
  }
}
