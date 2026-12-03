// What a faith believes and does: its gods (or its one god, or none), how its people say the world
// began, its rites, feasts and holy books, what it does with its dead and what it hopes for them.
// Written from the faith's record (kind, teachings, founder, people, holy city) and the land around
// its holy city, the same every time it is read; nothing is stored. A branch keeps the gods, myths
// and books of the faith it broke from, and says why it broke away.
import { RNG } from '../core/rng.js';
import { makeWord, personName } from '../lang/language.js';
import { BIOMES } from '../world/biomes.js';
import { yearOf, TICKS_PER_YEAR, faithArticle } from '../sim/core.js';
import { esc, link } from './dom.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const andList = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
// for items that have commas of their own
const semiList = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join('; ')}; and ${a[a.length - 1]}`);
const the = (name) => (/^(the|gulf|bay|lake)\b/i.test(name) ? name.replace(/^The /, 'the ').replace(/^(Gulf|Bay)/, 'the $1') : `the ${name}`);

function rootOf(st, rel) {
  let r = rel;
  for (let k = 0; k < 30 && r.parent != null && st.religions[r.parent]; k++) r = st.religions[r.parent];
  return r;
}

/** the land around a faith's holy city */
function landOf(app, rel) {
  const st = app.sim.state;
  const wp = app.world.provinces[rel.holy];
  const pr = st.provinces[rel.holy];
  if (!wp || !pr) return { city: 'the holy city' };
  const key = (BIOMES[wp.mainBiome] || {}).key || 'grassland';
  const near = (arr, max) => {
    let best = null, bd = max;
    for (const f of arr || []) { const d = Math.hypot(f.x - wp.cx, f.y - wp.cy); if (d < bd) { bd = d; best = f; } }
    return best;
  };
  const rd = app.rd || {};
  const sea = wp.coastal ? near(rd.seas, 560) : null;
  const mtn = near((rd.geo || []).filter((f) => f.kind === 'mountains'), 260);
  return {
    city: pr.name, key,
    coastal: !!wp.coastal, river: wp.river > 0,
    mountain: wp.mountainFrac > 0.3 || key === 'mountain' || key === 'alpine',
    forest: wp.forestFrac > 0.35 || /forest|taiga|jungle/.test(key),
    desert: /desert/.test(key), steppe: key === 'steppe' || key === 'savanna',
    cold: wp.avgTemp < 4 || key === 'tundra' || key === 'taiga' || key === 'ice',
    hot: wp.avgTemp > 21, volcano: wp.volcano >= 0,
    sea: sea ? the(sea.name) : null, mountains: mtn ? the(mtn.name) : null,
  };
}

const DOMAINS = [
  { k: 'sky', d: 'the sky and the storm', m: ['the Thunderer', 'Father of the Sky', 'the Cloud-Gatherer'], f: ['Queen of Heaven', 'Mother of Storms'], an: ['eagle', 'bull', 'ram'] },
  { k: 'sun', d: 'the sun', m: ['the Shining', 'the All-Seeing'], f: ['the Bright Lady', 'the Golden-Eyed'], an: ['falcon', 'lion', 'horse'] },
  { k: 'sea', d: 'the sea', m: ['Lord of the Deep', 'the Earth-Shaker'], f: ['Mother of Waves', 'Lady of the Deep'], an: ['dolphin', 'horse', 'seal'], need: 'coastal' },
  { k: 'river', d: 'the river', m: ['Father of Waters'], f: ['Lady of the River', 'the Reed-Crowned'], an: ['heron', 'otter', 'carp'], need: 'river' },
  { k: 'harvest', d: 'the harvest', m: ['Giver of Grain', 'the Green Man'], f: ['the Green Mother', 'Lady of the Sheaves'], an: ['sow', 'bee', 'dove'] },
  { k: 'war', d: 'war', m: ['the Spear-Bearer', 'Breaker of Shields', 'the Red One'], f: ['the Battle-Crow', 'Lady of Spears'], an: ['wolf', 'boar', 'raven'] },
  { k: 'dead', d: 'the dead', m: ['Keeper of the Dead', 'the Silent Ferryman'], f: ['Queen of Shades', 'the Veiled One'], an: ['dog', 'owl', 'serpent'] },
  { k: 'hearth', d: 'the hearth and the home', m: ['Keeper of the Flame'], f: ['the Kindly One', 'Lady of the Threshold'], an: ['cat', 'goose', 'swallow'] },
  { k: 'forge', d: 'the forge', m: ['the Lame Smith', 'Lord of the Anvil'], f: ['Mistress of the Forge'], an: ['ox', 'crow'] },
  { k: 'wisdom', d: 'wisdom and writing', m: ['the Far-Seeing', 'Keeper of Tablets'], f: ['the Owl-Eyed', 'Mother of Letters'], an: ['owl', 'ibis', 'crane'] },
  { k: 'love', d: 'love and fortune', m: ['Bringer of Luck', 'the Smiling One'], f: ['the Golden', 'Lady of Desire'], an: ['dove', 'swan', 'hare'] },
  { k: 'hunt', d: 'the moon and the hunt', m: ['the Pale Archer'], f: ['the Huntress', 'Lady of the Night'], an: ['stag', 'hound', 'bear'] },
  { k: 'trick', d: 'thieves, tricks and travellers', m: ['the Trickster', 'Lord of Crossroads'], f: ['the Wanderer', 'Mother of Lies'], an: ['fox', 'magpie', 'monkey'] },
  { k: 'heal', d: 'healing', m: ['the Physician'], f: ['Lady of Springs', 'the Serpent-Bearer'], an: ['serpent', 'dog'] },
  { k: 'fire', d: 'fire and the burning mountain', m: ['the Burning One', 'Lord of the Mountain'], f: ['the Ash-Mother'], an: ['salamander', 'goat'], need: 'volcano' },
  { k: 'winter', d: 'winter and the north wind', m: ['the White King', 'the Frost-Bearded'], f: ['the Snow Queen'], an: ['white bear', 'wolf'], need: 'cold' },
  { k: 'sand', d: 'the desert wind', m: ['the Scorcher', 'Lord of the Sands'], f: ['the Dust-Mother'], an: ['jackal', 'scorpion', 'camel'], need: 'desert' },
];

const FEASTS = [
  { when: 'at midwinter', what: 'when fires are lit on the hills to call back the sun' },
  { when: 'in spring', what: 'when houses are swept, quarrels ended and debts forgiven' },
  { when: 'at midsummer', what: 'when the young leap over bonfires' },
  { when: 'at harvest', what: 'when the first sheaf is offered and the last is danced home' },
  { when: 'in autumn', what: 'when the dead are remembered and places are laid for them at table' },
  { when: 'at the new moon', what: 'when lamps are floated down the river', need: 'river' },
  { when: 'when the fleet sails', what: 'when the boats are blessed and wreathed with flowers', need: 'coastal' },
  { when: 'when the rains come', what: 'when everyone runs out to dance in the first rain', need: 'hot' },
  { when: 'at the first snow', what: 'when the herds come down from the high pastures', need: 'mountain' },
];

const SAYINGS = [
  'The river does not hurry, yet it reaches the sea.',
  'Who bends like the reed is not broken by the storm.',
  'The lamp does not ask who reads by its light.',
  'Before you ask for rain, mend your roof.',
  'A full granary has many friends; a quiet heart has more.',
  'The mountain is climbed one stone at a time.',
  'Even the eagle must come down to drink.',
  'A kind word is a well that never runs dry.',
  'Speak to the king as to a child, and to a child as to a king.',
  'He who rules himself needs no other master.',
  'The cup is useful because it is empty.',
  'Do not fight the tide; learn when it turns.',
  'Three things cannot be hidden: the sun, the moon and the truth.',
  'Give the hungry a fish and you are thanked; teach them to fish and you are forgotten, which is better.',
  'The best ruler is one the people barely notice.',
  'A guest is a gift; a gift is a guest.',
];

const SPLITS_SCHOOL = [
  'its founders said the old school had grown rich and served only princes',
  'it reads the Sayings in a new way, closer to the common people',
  "it holds that the teacher's true heir was passed over",
  'it admits women as teachers',
];

const OCCUPATIONS = { coastal: ['fisherman', 'boatwright'], steppe: ['herdsman', 'horse-trader'], desert: ['caravan guide', 'well-digger'], forest: ['woodcutter', 'charcoal-burner'], any: ['shepherd', 'potter', 'scribe', 'merchant', 'weaver', 'soldier', 'carpenter', 'beekeeper'] };

const SPLITS = [
  'its founders held that the priests of the old faith had grown rich and idle',
  'its founders said the old rites had strayed from the true words of the faith',
  'it teaches that the holy books must be read in the common tongue',
  'it forbids any image of the divine, and its followers broke the statues of the old temples',
  'it holds that the end of days is near',
  'it says the true heir of the faith was passed over by the old priests',
  'it keeps the old calendar, and so its feasts fall on different days',
  'it welcomes women as priests',
];

function godsOf(rng, lang, chief, env, n) {
  const chiefDom = DOMAINS.find((d) => d.k === (env.hot || env.desert ? 'sun' : 'sky'));
  const used = new Set([chief.toLowerCase()]);
  const fits = DOMAINS.filter((d) => d !== chiefDom && d.k !== 'sky' && d.k !== 'sun' && (!d.need || env[d.need]));
  const local = fits.filter((d) => d.need);
  const rest = rng.shuffle(fits.filter((d) => !d.need));
  const doms = [...local, ...rest].slice(0, n - 1);
  const chiefG = rng.chance(0.75) ? 'm' : 'f';
  const gods = [{ name: chief, g: chiefG, dom: chiefDom, ep: rng.pick(chiefDom[chiefG]), an: rng.pick(chiefDom.an), chief: true }];
  let consort = false, sib = false;
  for (const dom of doms) {
    const g = rng.chance(0.5) ? 'm' : 'f';
    let name = '';
    for (let k = 0; k < 10; k++) { name = personName(lang, rng, g); if (!used.has(name.toLowerCase()) && name.length <= 10) break; }
    used.add(name.toLowerCase());
    let tie = null;
    if (!consort && g !== chiefG && ['harvest', 'hearth', 'love', 'sea', 'river'].includes(dom.k)) { tie = `${g === 'f' ? 'wife' : 'husband'} of ${chief}`; consort = true; }
    else if (!sib && ['sea', 'dead', 'winter', 'fire'].includes(dom.k)) { tie = `${g === 'f' ? 'sister' : 'brother'} of ${chief}`; sib = true; }
    else if (rng.chance(0.4)) tie = `${g === 'f' ? 'daughter' : 'son'} of ${chief}`;
    gods.push({ name, g, dom, ep: rng.pick(dom[g]), an: rng.pick(dom.an), tie });
  }
  return gods;
}

function creation(rng, type, env, deity, gods, people, lang) {
  if (type === 'philosophy') return 'The teacher would not speak of the beginning of things. “Why ask who dug the well?” the Sayings ask. “Drink.”';
  if (type === 'mystic') return `The world flowed out of ${deity} as light flows from a lamp, growing dimmer the farther it went. Every soul is a spark of that light and longs to go home to it.`;
  if (type === 'dualist') return `Before time began, ${deity} made a world of light, and ${gods.adversary} poured darkness into it. Ever since, the two have been at war and the world is their battlefield: every honest word and kind deed strengthens the Light.`;
  if (type === 'monotheist') {
    const a = personName(lang, rng, 'm'), b = personName(lang, rng, 'f');
    return `${deity} spoke the world into being in ${rng.pick(['six', 'seven', 'nine'])} days, and on the last made the first man and woman, ${a} and ${b}, from the clay of ${env.river ? 'the riverbank' : 'the earth'}.`;
  }
  const opts = [];
  if (env.sea) opts.push(`In the beginning there was only ${env.sea}, dark and without shore. ${deity} rose from the waters and raised the land around ${env.city} as the first dry ground; every island since is a stone thrown after it.`);
  if (env.mountains) opts.push(`The gods slew the frost-giant ${personName(lang, rng, 'm')} on the heights of ${env.mountains}: of his bones they made the hills, of his blood the rivers, and of his skull the dome of the sky.`);
  if (env.forest) opts.push(`A great ${rng.pick(['ash', 'oak', 'yew', 'cedar'])} stands at the centre of the world. Its roots drink from the well of the dead, its branches hold up the stars, and each morning ${deity} hangs the sun in it.`);
  if (env.desert) opts.push(`The world was sand and wind until ${deity} wept for its emptiness; where the tears fell the first wells opened and the first palms grew.`);
  if (env.steppe) opts.push(`${deity} the Sky lay upon the Earth, and their children were the gods and the horses; the people of the plains were born last, from the dust of the hooves.`);
  opts.push(`The world hatched from an egg laid by a great ${gods[0] ? gods[0].an : 'bird'} on the first mountain: the shell became the sky, the white the clouds and the yolk the sun, which ${deity} has carried across the sky ever since.`);
  opts.push(`${deity} shaped the first people from the clay of ${env.river ? 'the river' : 'the earth'} and breathed life into them. Those made at dawn became ${people}; those left too long in the sun became their neighbours.`);
  return rng.pick(opts);
}

/** the beliefs and customs of a faith, as HTML for its page */
export function faithLoreHTML(app, rel) {
  const st = app.sim.state;
  const root = rootOf(st, rel);
  const cul = st.cultures[root.culture] || st.cultures[rel.culture] || Object.values(st.cultures)[0];
  if (!cul) return '';
  const lang = cul.lang;
  const env = landOf(app, root);
  const rng = new RNG(`faith:${root.id}:${root.name}:${root.deity}`);
  const type = root.type;
  const deity = root.deity || 'the Nameless';
  const people = `the ${cul.name}`;
  const founder = root.founder != null ? st.people[root.founder] : null;
  const fname = founder ? founder.name : null;
  const he = founder && founder.gender === 'f' ? 'she' : 'he', his = founder && founder.gender === 'f' ? 'her' : 'his';
  const tenets = rel.tenets || [];
  const out = [];
  const p = (h, body) => out.push(`<p class="lore"><b>${h}.</b> ${body}</p>`);
  let gods = [];
  // the divine
  if (type === 'polytheist') {
    gods = godsOf(rng, lang, deity, env, rng.int(5, 7));
    out.push(`<p class="lore"><b>The gods.</b></p><ul class="lore-gods">${gods.map((g) => `<li><b>${esc(g.name)}</b>${/^the /.test(g.ep) ? ' ' : ', '}${esc(g.ep)}, ${g.chief ? 'king of the gods and lord' : g.g === 'f' ? 'goddess' : 'god'} of ${esc(g.dom.d)}${g.tie ? `, ${esc(g.tie)}` : ''} <span class="muted">· the ${esc(g.an)}</span></li>`).join('')}</ul>`);
  } else if (type === 'folk') {
    const spirits = [];
    if (/Ancestor/.test(root.name)) spirits.push(`${esc(deity)}, the first ancestor, from whom all ${esc(people)} descend`);
    else spirits.push(`the great spirit ${esc(deity)}, who is in all things`);
    if (env.forest) spirits.push('the spirits of the trees, who must be asked before a tree is felled');
    if (env.river) spirits.push('the river-mother, who is given a share of every catch');
    if (env.mountain) spirits.push('the old ones who sleep inside the mountains');
    if (env.coastal) spirits.push('the drowned, who call to fishermen from the waves');
    if (env.steppe) spirits.push('the spirit of the open sky, to whom the best horses are given');
    if (env.desert) spirits.push('the restless spirits of the wind');
    if (env.cold) spirits.push('the spirits of the ice, who must be fed through the long nights');
    spirits.push('the ancestors, whose bones are kept close and asked for counsel');
    p('The spirits', `Its people honour ${andList(spirits.slice(0, 4))}.`);
    gods = [{ an: rng.pick(['eagle', 'bear', 'stag', 'wolf', 'raven', 'horse', 'serpent']) }];
  } else if (type === 'monotheist') {
    const titles = rng.shuffle(['the One', 'the Most High', 'the Merciful', 'the Eternal', 'the Just', 'the Living Light', 'the Lord of Worlds', 'the Unseen']).slice(0, 3);
    p('God', `They worship ${esc(deity)} alone, ${andList(titles)}. No image may be made of ${esc(deity)}.`);
  } else if (type === 'dualist') {
    gods.adversary = makeWord(lang, rng, 2, 2);
    p('Light and darkness', `They honour ${esc(deity)}, the Light and the Truth, and resist ${esc(gods.adversary)}, the Darkness and the Lie. There is no third power.`);
  } else if (type === 'mystic') {
    p('The hidden one', `They seek ${esc(deity)}, who cannot be named or known, only met, through music, dance, fasting and long silence.`);
  } else if (type === 'philosophy') {
    p('The Way', 'It has no gods to pray to, and does not deny them either; it teaches how to live well and rule justly.');
  }
  // the founder and the book
  if (founder) {
    const occ = rng.pick([...(env.coastal ? OCCUPATIONS.coastal : []), ...(env.steppe ? OCCUPATIONS.steppe : []), ...(env.desert ? OCCUPATIONS.desert : []), ...(env.forest ? OCCUPATIONS.forest : []), ...OCCUPATIONS.any]);
    const where = env.mountain ? 'on the mountain above the city' : env.desert ? 'alone in the desert' : env.coastal ? 'by the shore at night' : env.river ? "at the river's edge" : env.forest ? 'deep in the forest' : 'in a dream that came three nights running';
    const who = `${link('p', founder.id, fname)}, a ${occ} of ${esc(env.city)}`;
    const age = founder.born != null && root.founded ? Math.round((root.founded - founder.born) / TICKS_PER_YEAR) : null;
    const story = type === 'philosophy'
      ? `${who}, began to teach in the Year ${yearOf(root.founded)}${age ? `, at the age of ${age}` : ''}; ${his} students wrote down what ${he} said.`
      : `${who}, ${type === 'mystic' ? 'saw the hidden light' : `heard the voice of ${esc(deity)}`} ${where} in the Year ${yearOf(root.founded)}${age ? `, at the age of ${age}` : ''}, and began to preach.`;
    p(type === 'philosophy' ? 'The teacher' : 'The founder', cap(story));
    const word = makeWord(lang, rng, 2, 3);
    const gloss = type === 'philosophy' ? 'the Sayings' : rng.pick(['the Recitation', 'the Teaching', 'the Book', 'the Light', 'the Law', 'the Remembrance', 'the Path', 'the Word']);
    p('Holy book', `The <i>${esc(word)}</i> (‘${gloss}’), ${type === 'philosophy' ? `the words of ${esc(fname)} as ${his} students remembered them` : `the words of ${esc(deity)} as ${esc(fname)} spoke them`}. Children learn it by heart.`);
    const says = rng.shuffle(SAYINGS.slice()).slice(0, type === 'philosophy' ? 3 : 2);
    out.push(`<blockquote class="lore-say">${says.map((s) => `<p>“${esc(s)}”</p>`).join('')}</blockquote>`);
  }
  // how the world began
  p('How the world began', esc(creation(rng, type, env, deity, gods, people, lang)));
  // rites
  const rites = [];
  if (type === 'folk') rites.push('There are no temples: wise women, drummers and seers speak with the spirits in trance', `offerings of milk, grain and first fruits are left at ${env.forest ? 'sacred groves' : env.mountain ? 'cairns on the high passes' : env.river ? 'holy springs' : 'standing stones'}`);
  if (type === 'polytheist') {
    rites.push(rng.pick([`hereditary priestly families keep the temples, and an oracle at ${esc(env.city)} speaks for ${esc(deity)} in trance`, `priestesses keep a sacred fire in ${esc(env.city)} that has never been allowed to go out`, 'every town has its temple and its patron god, and every house a shrine to the hearth']));
    rites.push(rng.pick(['bulls and rams are sacrificed on the great feast days', 'wine and oil are poured out to the gods before every meal', 'the gods are given the smoke of the sacrifice, and the people the meat']));
  }
  if (type === 'monotheist') rites.push(`they pray ${rng.pick(['three', 'five', 'seven'])} times a day, facing ${esc(env.city)}`, `every ${rng.pick(['seventh', 'eighth', 'tenth'])} day is a day of rest`);
  if (type === 'dualist') rites.push('sacred fires burn in their temples and are never allowed to go out', 'they must keep earth, water and fire pure, and wash before every prayer');
  if (type === 'mystic') rites.push('its masters teach in seven stages, and the last is never written down', 'its followers gather at night to chant the names of the divine until dawn');
  if (type === 'philosophy') rites.push('it values courtesy, study, music and respect for elders and ancestors', 'its students sit in silence at dawn');
  const T = {
    ascetic: 'once a year comes a month of fasting from dawn to dusk', mercantile: 'debts are forgiven every seventh year, and false weights are a grave sin',
    scholarly: 'every child is taught to read', pacifist: 'no follower may shed blood, so they eat no meat', militant: 'every believer must be ready to take up arms for the faith',
    monastic: 'its monks and nuns live apart in great houses of prayer and work', proselytizing: 'its missionaries walk to the ends of the world to preach',
    tolerant: 'strangers of every faith are welcome at its shrines', apocalyptic: `it teaches that the end of days is near, when ${esc(deity)} will judge the living and the dead`,
  };
  if (type === 'philosophy') Object.assign(T, { proselytizing: 'its teachers travel from court to court', monastic: 'its students live together in quiet schools', pacifist: 'it forbids its followers to bear arms', militant: 'it teaches that a just ruler may make just war' });
  for (const t of tenets) if (T[t]) rites.push(T[t]);
  if (type !== 'philosophy' && root.founder != null) rites.push(`every believer should go once in their life on pilgrimage to ${esc(env.city)}`);
  if (rng.chance(0.5) && type !== 'philosophy') rites.push(`they will not eat the flesh of the ${rng.pick(['pig', 'hare', 'horse', 'eel', 'goat', 'dog'])}`);
  p('Rites and rules', cap(semiList(rites.slice(0, 5))) + '.');
  // feasts
  const fs = rng.shuffle(FEASTS.filter((f) => !f.need || env[f.need])).slice(0, 2);
  const feastName = (i) => (type === 'polytheist' && gods[i + 1] ? `the Feast of ${gods[i + 1].name}` : `${makeWord(lang, rng, 2, 2)}`);
  const feasts = fs.map((f, i) => `<i>${esc(feastName(i))}</i> ${f.when}, ${f.what}`);
  if (founder && type !== 'philosophy') feasts.push(`the Day of ${type === 'mystic' ? 'the Light' : 'the Voice'}, when ${esc(fname)} first ${type === 'mystic' ? 'saw' : 'heard'} it`);
  p('Feasts', cap(semiList(feasts)) + '.');
  // the dead
  let burial, after;
  if (type === 'folk') {
    burial = env.coastal && rng.chance(0.6) ? 'Great chiefs are laid in ships with their weapons and sent burning out to sea; others are buried by the shore.'
      : env.mountain || env.cold ? 'The dead are laid on high places for the birds to carry up to the sky.'
        : env.forest ? 'The dead are buried under mounds, with food for the journey.' : 'The dead are buried curled like sleepers, with their tools beside them.';
    after = `The dead go to live with the ancestors in ${env.mountains ? `the heart of ${env.mountains}` : env.sea ? `a country beyond ${env.sea}` : 'a land under the hills'}, and come home at the feasts.`;
  } else if (type === 'polytheist') {
    const death = gods.find((g) => g.dom && g.dom.k === 'dead');
    burial = env.desert ? 'The great are dried, wrapped in linen and laid in painted tombs with all they will need.'
      : env.river ? 'The dead are burned on the riverbank and their ashes given to the river.' : 'The dead are burned, and their ashes kept in urns in the family shrine.';
    after = `The dead cross a dark river into the house of ${death ? esc(death.name) : 'the Lord of the Dead'}; heroes feast in the halls of ${esc(deity)}.`;
  } else if (type === 'monotheist') {
    burial = `The dead are washed, wrapped in white and buried within a day, facing ${esc(env.city)}.`;
    after = `At the end of days ${esc(deity)} will judge every soul: the good to a garden without end, the wicked to the fire.`;
  } else if (type === 'dualist') {
    burial = 'The dead are laid on high towers for the birds, for a corpse must not defile the earth or the fire.';
    after = 'Every soul must cross a bridge as narrow as a hair: it is broad for the truthful and a blade for liars. At the end of time the Light will win, and the dead will rise.';
  } else if (type === 'mystic') {
    burial = 'Its saints are buried in domed shrines that become places of pilgrimage, and the faithful ask to be buried near them.';
    after = `Souls are born again and again until they are pure enough to return to ${esc(deity)}.`;
  } else {
    burial = 'Funerals are simple, and children mourn their parents for three years.';
    after = `Of the dead ${fname ? esc(fname) : 'the teacher'} said only: “Honour them, and live so that you too will be honoured.”`;
  }
  p('The dead', `${burial} ${after}`);
  // a branch: why it broke away
  if (rel.parent != null && st.religions[rel.parent]) {
    const r2 = new RNG(`split:${rel.id}:${rel.name}`);
    const why = type === 'philosophy' ? r2.pick(SPLITS_SCHOOL) : r2.pick(SPLITS);
    const keeps = type === 'polytheist' || type === 'folk' ? 'the gods, rites and stories of the old faith' : type === 'philosophy' ? 'the books and sayings of the old school' : 'the holy books and stories of the old faith';
    p('Why it broke away', `It parted from ${faithArticle(st.religions[rel.parent].name) ? 'the ' : ''}${link('r', rel.parent, st.religions[rel.parent].name)} in the Year ${yearOf(rel.founded)}${rel.founder != null && st.people[rel.founder] ? ` under ${link('p', rel.founder, st.people[rel.founder].name)}` : ''}, because ${why}. It keeps ${keeps}.`);
  }
  return `<h3>Beliefs and customs</h3>${out.join('')}`;
}
