// Divine interventions ("god powers"). Every use is written into the chronicle.
import { L, logEvent, TICKS_PER_YEAR } from './core.js';
import { spawnDisease } from './disease.js';
import { maybeFoundReligion } from './society.js';
import { declareWar, endWar, startRevolt, atWarWith } from './war.js';
import { createPerson, killPerson, addDeed } from './people.js';
import { learnTech } from './tech.js';
import { TECHS } from './data.js';
import { clamp, fmtPop } from '../core/util.js';

export const POWERS = [
  { key: 'plague', name: 'Send a plague', desc: 'A deadly pestilence breaks out here.', target: 'province', icon: '☣' },
  { key: 'quake', name: 'Earthquake', desc: 'The ground shakes and cities fall.', target: 'province', icon: '≋' },
  { key: 'meteor', name: 'Fire from heaven', desc: 'A meteor strikes; dust dims the sky.', target: 'province', icon: '☄' },
  { key: 'drought', name: 'Drought', desc: 'The rains fail for years.', target: 'province', icon: '☀' },
  { key: 'prophet', name: 'Raise a prophet', desc: 'A new faith is born here.', target: 'province', icon: '✧' },
  { key: 'rebellion', name: 'Stir rebellion', desc: 'The people rise against their rulers.', target: 'province', icon: '✊' },
  { key: 'bless', name: 'Bless a nation', desc: 'A golden age of peace and plenty.', target: 'nation', icon: '✦' },
  { key: 'curse', name: 'Curse a nation', desc: 'Discord, doubt and civil strife.', target: 'nation', icon: '☠' },
  { key: 'genius', name: 'Send a genius', desc: 'A brilliant mind advances their knowledge.', target: 'nation', icon: '⚗' },
  { key: 'smite', name: 'Smite the ruler', desc: 'Lightning strikes the throne.', target: 'nation', icon: 'ϟ' },
  { key: 'war', name: 'Incite war', desc: 'Two nations come to blows.', target: 'two', icon: '⚔' },
  { key: 'peace', name: 'Impose peace', desc: 'End every war this nation fights.', target: 'nation', icon: '☮' },
  { key: 'cold', name: 'Ice age', desc: 'The whole world grows colder for a century.', target: 'world', icon: '❄' },
  { key: 'warm', name: 'Warm age', desc: 'The whole world grows warmer for a century.', target: 'world', icon: '♨' },
];

function note(sim, key, target) {
  sim.state.interventions.push({ t: sim.state.tick, key, target });
}

export function applyPower(sim, key, a, b) {
  const st = sim.state;
  const rng = sim.rng;
  const pr = typeof a === 'number' ? st.provinces[a] : null;
  switch (key) {
    case 'plague': {
      if (!pr) return 'Choose a province.';
      const d = spawnDisease(sim, pr.id, { severity: 2, kind: rng.pick(['plague', 'pox', 'cough']), divine: true });
      d.I[pr.id] = 0.02;
      note(sim, key, pr.id);
      return `${d.name} has been unleashed on ${pr.name}.`;
    }
    case 'quake': {
      if (!pr) return 'Choose a province.';
      const W = sim.world.provinces;
      let dead = 0;
      const hit = (q, f, dv) => { const x = st.provinces[q]; const k = x.pop * f; x.pop -= k; x.dev = Math.max(0.3, x.dev * (1 - dv)); dead += k; };
      hit(pr.id, 0.12, 0.35);
      for (const nb of W[pr.id].nbrs) hit(nb, 0.03, 0.08);
      logEvent(sim, 'divine', 4, `By divine wrath, a great earthquake struck ${L.v(pr)}, killing ${fmtPop(dead)}.`, { loc: pr.id, nations: pr.owner >= 0 ? [pr.owner] : [] });
      note(sim, key, pr.id);
      return `The earth shook at ${pr.name}.`;
    }
    case 'meteor': {
      if (!pr) return 'Choose a province.';
      const W = sim.world.provinces;
      const dead = pr.pop * 0.55;
      pr.pop -= dead; pr.dev = 0.3; pr.devast = 1;
      for (const nb of W[pr.id].nbrs) { const q = st.provinces[nb]; q.pop *= 0.85; q.devast = Math.min(1, q.devast + 0.4); }
      st.climate.volcanic = Math.max(st.climate.volcanic, 1.0);
      logEvent(sim, 'divine', 5, `A fireball fell from heaven upon ${L.v(pr)}! ${fmtPop(dead)} perished and dust darkened the sky for years.`, { loc: pr.id, nations: pr.owner >= 0 ? [pr.owner] : [] });
      note(sim, key, pr.id);
      return `A meteor struck ${pr.name}.`;
    }
    case 'drought': {
      if (!pr) return 'Choose a province.';
      const W = sim.world.provinces;
      const region = [pr.id, ...W[pr.id].nbrs];
      for (const id of region) st.provinces[id].drought = Math.max(st.provinces[id].drought, 60);
      logEvent(sim, 'divine', 4, `The heavens withheld their rain: a terrible drought settled over ${L.v(pr)} and its neighbours.`, { loc: pr.id, nations: pr.owner >= 0 ? [pr.owner] : [] });
      note(sim, key, pr.id);
      return `Drought has come to ${pr.name}.`;
    }
    case 'prophet': {
      if (!pr) return 'Choose a province.';
      if (pr.pop < 5000) return 'Too few people live there to hear a prophet.';
      const r = maybeFoundReligion(sim, pr.id, true);
      note(sim, key, pr.id);
      return r ? `${r.name} was born in ${pr.name}.` : 'Nobody listened.';
    }
    case 'rebellion': {
      if (!pr) return 'Choose a province.';
      const n = st.nations[pr.owner];
      if (!n || !n.alive) return 'Nobody rules there to rebel against.';
      if (n.capital === pr.id && n.provs.length > 1) return 'The capital stays loyal; pick another province.';
      if (n.provs.length < 2) return 'This realm is too small to split.';
      const group = [pr.id, ...sim.world.provinces[pr.id].nbrs.filter((q) => st.provinces[q].owner === n.id && q !== n.capital)].slice(0, 4);
      startRevolt(sim, n, group, pr.culture !== n.culture ? 'independence' : 'revolt');
      note(sim, key, pr.id);
      return `${pr.name} rises in revolt!`;
    }
    case 'bless': {
      const n = st.nations[a];
      if (!n || !n.alive) return 'Choose a nation.';
      n.golden = st.tick + 40 * TICKS_PER_YEAR;
      n.stability = clamp(n.stability + 30, 0, 100);
      n.treasury += 200;
      for (const p of n.provs) { st.provinces[p].dev += 1; st.provinces[p].unrest *= 0.5; }
      logEvent(sim, 'divine', 4, `The heavens smiled on ${L.nt(n)}: harvests overflowed and a golden age began.`, { nations: [n.id], loc: n.capital });
      note(sim, key, n.id);
      return `${n.name} is blessed.`;
    }
    case 'curse': {
      const n = st.nations[a];
      if (!n || !n.alive) return 'Choose a nation.';
      n.stability = clamp(n.stability - 45, 0, 100);
      n.legitimacy = clamp(n.legitimacy - 40, 0, 100);
      n.golden = 0;
      for (const p of n.provs) st.provinces[p].unrest = clamp(st.provinces[p].unrest + 35, 0, 100);
      logEvent(sim, 'divine', 4, `A curse fell upon ${L.nt(n)}: omens multiplied, nobles plotted and the people grew restless.`, { nations: [n.id], loc: n.capital });
      note(sim, key, n.id);
      return `${n.name} is cursed.`;
    }
    case 'genius': {
      const n = st.nations[a];
      if (!n || !n.alive) return 'Choose a nation.';
      const per = createPerson(sim, { nation: n.id, culture: n.culture, religion: n.religion, born: st.tick - 30 * TICKS_PER_YEAR, role: 'great', great: n.era >= 6 ? 'inventor' : 'scholar', traits: ['genius', 'diligent'], birthplace: n.capital, fame: 20 });
      per.lrn = 12;
      let learned = 0;
      for (let k = 0; k < 3; k++) {
        const avail = TECHS.map((t, i) => i).filter((i) => !n.techs[i] && TECHS[i].reqIdx.every((r) => n.techs[r]));
        if (!avail.length) break;
        const i = rng.pick(avail);
        learnTech(sim, n, i);
        addDeed(sim, per, `Mastered ${L.t(i, TECHS[i].name)}.`);
        learned++;
      }
      logEvent(sim, 'divine', 4, `A child of rare genius, ${L.pn(per)}, was born in ${L.nt(n)} and changed the world's knowledge forever.`, { nations: [n.id], loc: n.capital });
      note(sim, key, n.id);
      return `${per.name} brings ${learned} new discoveries to ${n.name}.`;
    }
    case 'smite': {
      const n = st.nations[a];
      if (!n || !n.alive) return 'Choose a nation.';
      const r = st.people[n.ruler];
      if (!r) return 'There is no ruler to smite.';
      logEvent(sim, 'divine', 4, `Lightning from a clear sky struck down ${L.p(r)} of ${L.nt(n)}.`, { nations: [n.id], loc: n.capital });
      killPerson(sim, r, 'disaster', { silent: true });
      note(sim, key, n.id);
      return `${r.name} is no more.`;
    }
    case 'war': {
      const A = st.nations[a], B = st.nations[b];
      if (!A || !B || !A.alive || !B.alive || A === B) return 'Choose two different nations.';
      if (atWarWith(sim, A, B)) return 'They are already at war.';
      delete A.truce[B.id]; delete B.truce[A.id];
      A.allies = A.allies.filter((x) => x !== B.id); B.allies = B.allies.filter((x) => x !== A.id);
      if (A.overlord === B.id) { A.overlord = -1; B.vassals = B.vassals.filter((x) => x !== A.id); }
      if (B.overlord === A.id) { B.overlord = -1; A.vassals = A.vassals.filter((x) => x !== B.id); }
      const w = declareWar(sim, A, B, 'conquest', B.capital);
      if (w) logEvent(sim, 'divine', 3, `Whispers from the heavens drove ${L.nt(A)} to war against ${L.nt(B)}.`, { nations: [A.id, B.id], loc: B.capital });
      note(sim, key, [a, b]);
      return w ? `${w.name} has begun.` : 'War could not be started.';
    }
    case 'peace': {
      const n = st.nations[a];
      if (!n || !n.alive) return 'Choose a nation.';
      const wars = n.wars.map((w) => st.wars[w]).filter((w) => w && w.active);
      if (!wars.length) return `${n.name} is already at peace.`;
      for (const w of wars) endWar(sim, w, 'white');
      logEvent(sim, 'divine', 3, `A divine sign stilled the swords: ${L.nt(n)} made peace with all its foes.`, { nations: [n.id], loc: n.capital });
      note(sim, key, n.id);
      return `${wars.length} war${wars.length === 1 ? '' : 's'} ended.`;
    }
    case 'cold':
    case 'warm': {
      st.climate.natural += key === 'cold' ? -1.1 : 1.1;
      logEvent(sim, 'divine', 4, key === 'cold' ? 'The heavens turned cold: glaciers advanced and northern harvests failed.' : 'The heavens grew warm: the ice retreated and the south baked.', {});
      note(sim, key, null);
      return key === 'cold' ? 'The world grows colder.' : 'The world grows warmer.';
    }
  }
  return 'Nothing happened.';
}
