// "Ordinary lives": short vignettes of everyday people in a province, shaped by the era,
// the land, their faith and what is happening around them. Deterministic per province and decade.
import { RNG } from '../core/rng.js';
import { personName } from '../lang/language.js';
import { BIOME } from '../world/biomes.js';
import { esc } from './dom.js';
import { yearOf } from '../sim/core.js';
import { TRAITS } from '../sim/data.js';

export const JOBS = [
  /* 0 Iron */ ['farmer', 'farmer', 'herder', 'potter', 'smith', 'weaver', 'fisher', 'hunter', 'temple servant', 'trader', 'spearman'],
  /* 1 Classical */ ['farmer', 'farmer', 'scribe', 'mason', 'merchant', 'sailor', 'soldier', 'olive-presser', 'smith', 'potter', 'shepherd'],
  /* 2 Faith */ ['farmer', 'farmer', 'monk', 'miller', 'shepherd', 'pilgrim', 'man-at-arms', 'weaver', 'carpenter', 'fisher'],
  /* 3 Medieval */ ['farmer', 'farmer', 'guild apprentice', 'miller', 'brewer', 'stonemason', 'archer', 'merchant', 'nun', 'tanner'],
  /* 4 Renaissance */ ['farmer', 'printer', 'merchant', 'painter\'s apprentice', 'sailor', 'musketeer', 'banker\'s clerk', 'weaver', 'glassblower'],
  /* 5 Enlightenment */ ['farmer', 'clerk', 'sailor', 'artisan', 'soldier', 'tutor', 'coffee-house owner', 'weaver', 'surveyor'],
  /* 6 Industrial */ ['factory worker', 'miner', 'railway engineer', 'seamstress', 'teacher', 'clerk', 'farmhand', 'dock worker', 'nurse'],
  /* 7 Machine */ ['mechanic', 'factory worker', 'nurse', 'radio operator', 'farmer', 'typist', 'pilot', 'shopkeeper', 'electrician'],
  /* 8 Atomic */ ['engineer', 'office worker', 'nurse', 'farmer', 'truck driver', 'teacher', 'factory worker', 'scientist', 'shop assistant'],
  /* 9 Information */ ['programmer', 'nurse', 'delivery rider', 'teacher', 'farmer', 'designer', 'call-centre worker', 'doctor', 'solar technician'],
  /* 10 Space */ ['orbital technician', 'gene-farmer', 'teacher', 'robot mechanic', 'doctor', 'climate engineer', 'artist', 'shuttle pilot', 'data-gardener'],
];

export function cropsFor(wp) {
  const b = wp.mainBiome;
  if (wp.river >= 2 && (b === BIOME.desert || b === BIOME.colddesert)) return 'dates and barley along the river';
  if (b === BIOME.desert || b === BIOME.colddesert) return 'a few goats at a desert well';
  if (b === BIOME.savanna) return 'millet and cattle';
  if (b === BIOME.jungle || b === BIOME.dryforest) return 'yams and plantains in forest clearings';
  if (b === BIOME.taiga || b === BIOME.tundra) return 'rye and reindeer';
  if (b === BIOME.steppe) return 'horses and sheep on the open steppe';
  if (b === BIOME.mediterranean) return 'olives and grapes';
  if (b === BIOME.wetland) return 'rice in the marshes';
  if (b === BIOME.mountain || b === BIOME.alpine) return 'terraced barley on steep slopes';
  if (wp.river) return 'wheat and lentils in the river valley';
  return 'wheat and beans';
}

export function ordinaryLives(sim, world, provId, count = 2) {
  const st = sim.state;
  const pr = st.provinces[provId];
  if (!pr || pr.pop < 50) return '';
  const wp = world.provinces[provId];
  const decade = Math.floor(yearOf(st.tick) / 10);
  const rng = new RNG(`lives:${world.seed}:${provId}:${decade}`);
  const cul = st.cultures[pr.culture];
  const rel = st.religions[pr.religion];
  const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
  const era = owner ? owner.era : Math.max(0, sim.worldEra - 2);
  const ruler = owner ? st.people[owner.ruler] : null;
  // what is going on here right now
  const armyHere = Object.values(st.armies).find((a) => a.prov === provId);
  let sick = 0, disease = null;
  for (const did of sim.activeDiseases) { const d = st.diseases[did]; if (d && d.I && d.I[provId] > sick) { sick = d.I[provId]; disease = d; } }
  const out = [];
  for (let k = 0; k < count; k++) {
    const gender = rng.chance(0.5) ? 'f' : 'm';
    const name = cul ? personName(cul.lang, rng, gender) : 'Someone';
    const age = rng.int(14, 70);
    let job = rng.pick(JOBS[Math.min(10, era)]);
    if (wp.coastal && rng.chance(0.25) && era < 6) job = 'fisher';
    const they = gender === 'f' ? 'She' : 'He', their = gender === 'f' ? 'her' : 'his';
    const s = [];
    s.push(`<b>${esc(name)}</b>, ${age}, ${/^[aeiou]/.test(job) ? 'an' : 'a'} ${esc(job)}${pr.urb > 0.25 && rng.chance(0.5) ? ' in the city of' : ' in'} ${esc(pr.name)}.`);
    if (/farm|herder|shepherd/.test(job)) s.push(`${they} raises ${cropsFor(wp)}${pr.drought > 0 ? ', but the rains have failed and the fields are cracked' : pr.famine > 0 ? ', yet there is never enough to eat' : ''}.`);
    else if (era <= 3 && rng.chance(0.5)) s.push(`${they} sells ${their} work at the ${pr.urb > 0.12 ? 'great market' : 'village fair'}${pr.trade > 1 ? ', where caravans bring strange goods from afar' : ''}.`);
    else if (era >= 6 && rng.chance(0.5)) s.push(`${they} ${rng.pick(['commutes on a crowded tram', 'works long shifts', 'saves for a better flat', 'sends money home to family in the countryside'])}.`);
    if (rel && rng.chance(0.8)) {
      const R = /^(The |Cult|Worship|Spirits|Old Ways|Faith|Church|Way|Order|Temple|Mysteries|Path|School|Light|Celestial|Reformed|Orthodox|New |Free |Mystic|Primitive)/.test(rel.name) ? 'the ' + esc(rel.name).replace(/^The /, '') : esc(rel.name);
      const devout = sim.worldEra >= 7 && rng.chance(0.5) ? `rarely thinks about ${R} any more` : rel.type === 'philosophy' ? `tries to live by ${R}` : rng.pick([`is a devout follower of ${R}`, `keeps every feast of ${R}`, `prays each morning, as ${R} teaches`, `follows ${R}, though not very strictly`]);
      s.push(`${they} ${devout}.`);
    }
    if (armyHere && rng.chance(0.8)) {
      const an = st.nations[armyHere.nation];
      s.push(`Soldiers of ${esc(an ? an.name : 'a foreign lord')} are camped nearby; ${they.toLowerCase()} has hidden ${their} ${era >= 6 ? 'savings' : 'grain'} and fears for ${their} family.`);
    } else if (pr.occ >= 0 && rng.chance(0.8)) {
      s.push(`Since the ${esc(st.nations[pr.occ]?.name || 'enemy')} occupied the province, ${they.toLowerCase()} keeps ${their} head down.`);
    } else if (sick > 0.002 && disease && rng.chance(0.85)) {
      s.push(`${disease.name} has come to ${esc(pr.name)}; ${they.toLowerCase()} ${rng.pick(['nursed a sick neighbour', 'buried a brother last month', 'wears a cloth over ' + their + ' face', 'stays away from the market'])}.`);
    } else if (pr.plagueHit > 0.1 && rng.chance(0.6)) {
      s.push(`${they} still mourns those the last plague took.`);
    } else if (owner && owner.golden > st.tick && rng.chance(0.6)) {
      s.push(`These are good years: ${they.toLowerCase()} has ${rng.pick(['new shoes', 'a little silver saved', 'seen the new temple in the capital', 'learned to read'])}.`);
    } else if (ruler && rng.chance(0.6)) {
      const tr = ruler.traits.find((t) => ['cruel', 'kind', 'just', 'greedy', 'wise', 'foolish', 'brave', 'pious'].includes(t));
      const opinion = { cruel: 'says the ruler is cruel and lowers ' + their + ' voice when saying it', kind: 'says the ruler is kind to common folk', just: 'trusts the ruler\'s courts to be fair', greedy: 'grumbles about the ruler\'s taxes', wise: 'thinks the ruler is wise', foolish: 'jokes that the ruler is a fool', brave: 'is proud of the ruler\'s victories', pious: 'admires the ruler\'s piety' }[tr];
      if (opinion) s.push(`${they} ${opinion}.`);
    }
    if (pr.unrest > 55 && rng.chance(0.6)) s.push(`There is talk of rebellion in the taverns.`);
    out.push(`<p class="life">${s.join(' ')}</p>`);
  }
  return out.join('');
}
