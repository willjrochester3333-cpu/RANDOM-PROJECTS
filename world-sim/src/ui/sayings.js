// Sayings of a people: proverbs, curses and turns of phrase coined from its own history — a realm
// that fell ("to go the way of …"), the deadliest plague it suffered (a curse), its longest war, a
// ruler remembered as the Wise, the Mad or the Unready, its fastest athlete, a volcano someone built
// a town under, a wonder that has stood for ages — plus a few sayings of the land it was born in.
// Each is given in the people's own tongue, word by word from its own vocabulary, with a translation
// and what it means. Daughter peoples keep the sayings of their parents from before the split, worn
// down by the same sound changes as the rest of their speech.
import { RNG } from '../core/rng.js';
import { makeWord } from '../lang/language.js';
import { yearOf, TICKS_PER_YEAR, needsArticle } from '../sim/core.js';
import { fmtInt } from '../core/util.js';
import { esc, link } from './dom.js';
import { evolveWord } from './tongues.js';
import { birthOf } from './sky.js';
import { DISEASE_ADJ } from '../sim/data.js';
// the plain words in plague names ("Fever", "Sweat") are said in the people's own words too
const DISEASE_NOUN_WORDS = ['Sweat', 'Flux', 'Rot', 'Ague', 'Pestilence', 'Pox', 'Plague', 'Fever', 'Death', 'Cough', 'Blight', 'Sickness', 'Mortality'];

const SMALL = new Set(['the', 'a', 'an', 'of', 'to', 'as', 'like', 'in', 'at', 'on', 'for', 'is', 'are', 'was', 'be', 'and', 'who', 'that', 'than', 'it', 'its', 'you', 'your']);
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
// common words inside names, said in the people's own words rather than kept as they are
const COMMON = new Set([...DISEASE_ADJ, ...DISEASE_NOUN_WORDS, 'War', 'Wars', 'Independence', 'Civil', 'Great', 'Plague', 'Pox', 'Fever', 'Death', 'Mortality', 'Sickness', 'Cough', 'Influenza', 'Grippe', 'Blight', 'Pestilence', 'Tomb', 'Colossus', 'Ziggurat', 'Temple', 'Gardens', 'Hanging', 'Pyramid', 'Lighthouse', 'Library', 'Palace', 'Wall', 'Tower', 'Kingdom', 'Empire', 'Republic', 'Federation', 'State', 'Union', 'Chiefdom', 'Tribes', 'Horde', 'City', 'Free', 'Holy', 'United', 'Commonwealth', 'Old', 'New', 'First', 'Second', 'Third', 'Fourth', 'Fifth']);
const dz = (d) => (/^The /.test(d.name) ? `the ${d.name.slice(4)}` : `the ${d.name}`);
const nm = (n) => `${needsArticle(n.name) ? 'the ' : ''}${n.name}`;

const lexCache = new Map();
/** a word of a people's vocabulary; daughters say their parents' words the new way */
function lex(st, c, w, depth = 0) {
  const key = `${c.id}:${c.lang && c.lang.seed}:${w}`;
  if (lexCache.has(key)) return lexCache.get(key);
  let out;
  const par = c.parent != null && depth < 40 ? st.cultures[c.parent] : null;
  if (par) out = evolveWord(st, c, lex(st, par, w, depth + 1)).toLowerCase();
  else { try { out = makeWord(c.lang, new RNG(`lex:${c.lang.seed}:${w}`), 1, w.length > 6 ? 2 : 1).toLowerCase(); } catch (e) { out = w; } }
  if (lexCache.size > 20000) lexCache.clear();
  lexCache.set(key, out);
  return out;
}

/** the saying in the people's own words: names kept, small words dropped, the rest from its vocabulary */
export function native(st, c, text, names) {
  const keep = new Set();
  for (const n of names) for (const part of String(n).split(/\s+/)) keep.add(part);
  const words = text.replace(/[!?.,;:]/g, '').split(/\s+/).filter(Boolean);
  const out = [];
  for (const w of words) {
    if (keep.has(w) && /^[A-Z]/.test(w) && !COMMON.has(w)) { out.push(w); continue; }
    const lw = w.toLowerCase().replace(/[^a-z']/g, '');
    if (!lw || SMALL.has(lw)) continue;
    out.push(lex(st, c, lw.replace(/'s$/, '')));
  }
  return cap(out.join(' ')) + (/!$/.test(text) ? '!' : '');
}

const EPITHETS = [
  [/the (Wise|Learned|Just)/, (p, e) => `As wise as ${p} ${e}`, 'said of a sound judgement'],
  [/the (Cruel|Bloody|Terrible)/, (p) => `To be ${p}'s guest`, 'to be in mortal danger'],
  [/the Mad/, (p) => `Mad as ${p}`, 'quite out of one’s mind'],
  [/the (Unready|Idle)/, (p) => `Ready as ${p}`, 'caught wholly unprepared'],
  [/the Unlucky/, (p) => `To have ${p}'s luck`, 'to have no luck at all'],
  [/the Brief/, (p) => `A reign like ${p}'s`, 'something over before it has begun'],
  [/the Fat/, (p) => `To feast like ${p}`, 'to eat far too much'],
  [/Lackland/, (p) => `Rich as ${p} Lackland`, 'penniless'],
  [/the Builder/, (p) => `Not even ${p} the Builder could mend it`, 'it is beyond repair'],
  [/the (Great|Conqueror|Victorious|Lionheart)/, (p, e) => `Even ${p} ${e} was carried in arms`, 'everyone starts small'],
  [/the (Long-Reigning|Old)/, (p) => `Older than ${p}'s reign`, 'very old indeed'],
  [/the (Pious|Devout|Saint)/, (p) => `To pray like ${p}`, 'to pray long and hard'],
  [/the Beloved/, (p) => `Missed like ${p}`, 'sorely missed'],
  [/the (Fearless|Brave|Bold)/, (p) => `Bold as ${p} on a good day`, 'reckless'],
];
const RES_WORD = { fish: 'fish', salt: 'salt', horses: 'horses', timber: 'wood', wine: 'wine', marble: 'marble', silk: 'silk', furs: 'furs', iron: 'iron', ivory: 'ivory', gold: 'gold', spices: 'pepper', incense: 'incense', dyes: 'purple cloth', silver: 'silver' };
const LAND = {
  cold: [['A long winter makes a short temper', 'hardship makes people quarrel'], ['Count the wood before the snow', 'prepare while there is time']],
  temperate: [['Sow in the mud, reap in the sun', 'hard work pays later'], ['One swallow does not plough a field', 'one helper is not enough']],
  dry: [['Count the wells before you count the sheep', 'plan for scarcity'], ['The camel does not see its own hump', 'everyone sees others’ faults sooner than their own']],
  tropic: [['The rain does not ask the farmer', 'some things are beyond our control'], ['Do not insult the crocodile before you cross the river', 'be careful whom you offend']],
};
const SEA = [['The sea keeps no promises', 'do not trust to luck']];
const STEPPE = [['A horse knows the way home', 'trust experience']];

function ownSayings(app, c) {
  const st = app.sim.state, world = app.world;
  const out = [];
  const mine = (n) => n && n.culture === c.id;
  // rulers remembered by their epithets
  const used = new Set();
  const rulers = Object.values(st.people).filter((p) => p.culture === c.id && p.epithet && p.titles && p.titles.length).sort((a, b) => (a.died ?? 1e9) - (b.died ?? 1e9));
  for (const p of rulers) {
    if (p.died == null) continue;
    const k = EPITHETS.findIndex(([re]) => re.test(p.epithet));
    if (k < 0 || used.has(k)) continue;
    used.add(k);
    const [, f, meaning] = EPITHETS[k];
    const ep = p.epithet.replace(/^.*?(the \S+|Lackland)$/, '$1');
    out.push({ en: f(p.name, ep), meaning, names: [p.name], src: `${link('p', p.id, `${p.name} ${p.epithet}`)}${p.reignEnd != null ? `, who died in Year ${fmtInt(yearOf(p.died))}` : ''}`, t: p.died });
    if (used.size >= 3) break;
  }
  // a realm of theirs that fell from greatness
  const fallen = Object.values(st.nations).filter((n) => !n.alive && mine(n) && n.peakProvs >= 8 && n.fell != null).sort((a, b) => b.peakProvs - a.peakProvs)[0];
  if (fallen) out.push({ en: `To go the way of ${nm(fallen)}`, meaning: 'to come to ruin after greatness', names: [fallen.name], src: `the fall of ${needsArticle(fallen.name) ? 'the ' : ''}${link('n', fallen.id, fallen.name)} in Year ${fmtInt(yearOf(fallen.fell))}`, t: fallen.fell });
  // the deadliest plague that reached them
  const theirs = new Set(Object.values(st.nations).filter(mine).map((n) => n.id));
  const plague = Object.values(st.diseases).filter((d) => d.nationsHit.some((id) => theirs.has(id))).sort((a, b) => b.deaths - a.deaths)[0];
  if (plague && plague.deaths > 2e5) { const D = plague.name.replace(/^The /, ''); out.push({ en: `May the ${D} take you!`, meaning: 'a curse', names: [D], src: `${dz(plague)}, which broke out in Year ${fmtInt(yearOf(plague.start))}`, t: plague.start }); }
  // their longest war
  const war = Object.values(st.wars).filter((w) => w.end != null && (w.att.some((id) => theirs.has(id)) || w.def.some((id) => theirs.has(id)))).sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
  if (war && war.end - war.start >= 12 * TICKS_PER_YEAR) out.push({ en: `Longer than the ${war.name}`, meaning: 'endless', names: [war.name], src: `the ${link('w', war.id, war.name)}, ${fmtInt(yearOf(war.start))}–${fmtInt(yearOf(war.end))}`, t: war.end });
  // the fastest of their athletes
  const ath = Object.values(st.people).filter((p) => p.culture === c.id && p.role === 'athlete').sort((a, b) => (b.fame || 0) - (a.fame || 0))[0];
  if (ath) out.push({ en: `Fast as ${ath.name}`, meaning: 'very fast', names: [ath.name], src: `${link('p', ath.id, ath.name)}, champion of the Games`, t: ath.born });
  // a wonder that has stood for ages, or one that fell
  const won = Object.values(st.wonders).filter((w) => st.provinces[w.prov] && st.provinces[w.prov].culture === c.id).sort((a, b) => a.built - b.built);
  const fell = won.find((w) => w.destroyed);
  const old = won.find((w) => !w.destroyed && st.tick - w.built > 300 * TICKS_PER_YEAR);
  if (old) out.push({ en: `As old as the ${old.name}`, meaning: 'very old', names: [old.name], src: `the ${old.name}, built in Year ${fmtInt(yearOf(old.built))}`, t: old.built });
  else if (fell) out.push({ en: `To fall like the ${fell.name}`, meaning: 'to collapse all at once', names: [fell.name], src: `the ruin of the ${fell.name}`, t: fell.destroyed });
  // places: a volcano, and a place rich in something
  const provs = st.provinces.filter((p) => p.culture === c.id);
  const volc = provs.find((p) => world.provinces[p.id].volcano >= 0);
  if (volc) out.push({ en: `To build a house in ${volc.name}`, meaning: 'to take a foolish risk', names: [volc.name], src: `the fire-mountain of ${link('v', volc.id, volc.name)}`, t: 0 });
  for (const p of provs) {
    const r = (world.provinces[p.id].resources || []).find((x) => RES_WORD[x]);
    if (r) { out.push({ en: `To bring ${RES_WORD[r]} to ${p.name}`, meaning: 'to do something quite pointless', names: [p.name], src: `the ${RES_WORD[r]} of ${link('v', p.id, p.name)}`, t: 0 }); break; }
  }
  // sayings of the land it was born in
  const b = birthOf(st, world, c);
  const land = [...LAND[b.clim], ...(b.sea ? SEA : []), ...(b.steppe ? STEPPE : [])];
  const rng = new RNG(`sayings:${world.seed}:${c.id}`);
  rng.shuffle(land);
  for (const [en, meaning] of land.slice(0, 2)) out.push({ en, meaning, names: [], src: '', t: 0 });
  return out;
}

export function sayingsOf(app, c, depth = 0) {
  const st = app.sim.state;
  const own = ownSayings(app, c).map((s) => ({ ...s, from: null }));
  const par = c.parent != null && depth < 40 ? st.cultures[c.parent] : null;
  let old = [];
  if (par) {
    old = sayingsOf(app, par, depth + 1).filter((s) => (s.t || 0) <= (c.born || 0)).map((s) => ({ ...s, from: s.from ?? par.id }));
  }
  const seen = new Set(own.map((s) => s.en));
  const all = [...own, ...old.filter((s) => !seen.has(s.en))].slice(0, 12);
  return all;
}

export function sayingsHTML(app, c) {
  const st = app.sim.state;
  const list = sayingsOf(app, c);
  if (!list.length) return '';
  return `<ul class="list say-list">${list.map((s) => `<li><span class="say-nat">“${esc(native(st, c, s.en, s.names))}”</span> <span class="say-en">— ${esc(s.en)}${/!$/.test(s.en) ? '' : '.'}</span> <span class="muted">${esc(cap(s.meaning))}.${s.src ? ` From ${s.src}.` : ''}${s.from != null && st.cultures[s.from] ? ` An old saying of the ${link('c', s.from, st.cultures[s.from].name)}.` : ''}</span></li>`).join('')}</ul>`;
}
