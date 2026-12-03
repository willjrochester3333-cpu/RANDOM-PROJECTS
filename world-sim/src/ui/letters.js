// Letters between rulers: a realm's correspondence of the present decade with its enemies, overlord,
// vassals, allies, friends, rivals and neighbours, written from the real state of things between
// them — the war and its battles, the alliance and the common enemy, a plague or a famine, a new
// wonder, a new ruler, a consort from the other's house, people of the sender's blood under the
// other's rule — and in the manner of the age: clay tablets that greet a "brother" king and fall at
// an overlord's feet seven times and seven times; sealed charters dated in the sender's own
// calendar; courtly letters to a "dear cousin"; notes verbales and wartime telegrams; and, in the
// last ages, the confidential cable a foreign ministry sends its ambassador.
import { RNG } from '../core/rng.js';
import { personName } from '../lang/language.js';
import { yearOf, TICKS_PER_YEAR, rulerTitle, needsArticle } from '../sim/core.js';
import { numWord, listJoin } from '../core/util.js';
import { esc } from './dom.js';
import { theirDate } from './reckoning.js';

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const nm = (n) => `${needsArticle(n.name) ? 'the ' : ''}${n.name}`;
const strip = (h) => String(h).replace(/<[^>]+>/g, '');
const dz = (d) => (/^The /.test(d.name) ? `the ${d.name.slice(4)}` : `the ${d.name}`);
const bt = (b) => `the ${b.name}`;
const placeOf = (st, b) => (st.provinces[b.prov] ? st.provinces[b.prov].name : 'the river');

const GIFTS = {
  gold: ['twenty minas of gold', 'a cup of beaten gold', 'a crown of gold set with pearls', 'a chest of new-minted gold coin', 'a gold medal struck in your honour'],
  silver: ['vessels of silver', 'a silver ewer and basin', 'a silver dinner service', 'a silver tea service', 'a silver model of our capital'],
  horses: ['ten pairs of horses', 'a war-horse in full harness', 'six horses for your coach', 'two racehorses of our finest blood', 'a champion stallion'],
  ivory: ['tusks of ivory', 'an ivory chessboard', 'an ivory-handled fan', 'carved ivory', null],
  furs: ['bear and wolf skins', 'sable furs', 'a cloak of ermine', 'a coat of mink', null],
  silk: ['bolts of silk', 'robes of figured silk', 'silk hangings for your palace', 'silk from our mills', null],
  spices: ['sacks of pepper', 'spices for your table', 'a cask of cloves and nutmeg', 'a case of rare spices', null],
  incense: ['jars of incense', 'incense for your temples', 'incense and myrrh', null, null],
  dyes: ['cloth of purple', 'cloth of scarlet', 'tapestries in our finest dyes', null, null],
  wine: ['jars of sweet wine', 'casks of our best wine', 'a cask of old wine', 'a case of our best vintage', 'a case of our best vintage'],
  gems: ['a casket of precious stones', 'a ring set with a great stone', 'a necklace of emeralds', 'a jewelled snuff-box', 'a diamond brooch'],
  marble: [null, 'a statue of marble', 'a marble bust of yourself', null, null],
  timber: ['cedar beams for your temple', 'oak for your ships', 'a ship of our best timber', null, null],
  iron: ['daggers of iron', 'a sword of fine steel', 'a suit of armour', 'a case of rifles', null],
  oil: [null, null, null, 'a tanker of oil', 'a tanker of oil'],
};
const GENERIC = [
  ['a chariot overlaid with gold', 'jars of fine oil', 'a bow of horn', 'a lion cub', 'garments of fine linen'],
  ['a reliquary of silver', 'hunting falcons', 'a book of hours', 'a pair of hunting dogs', 'a jewelled sword'],
  ['a clock that strikes the hours', 'a pair of globes', 'a telescope', 'a portrait of ourselves', 'a dinner service of porcelain'],
  ['a locomotive', 'a gramophone', 'a steam yacht', 'a motor-car', 'a telephone of gilded brass'],
  ['a pair of rare cranes for your zoo', 'the latest computers', 'scholarships for a hundred students', 'a model of our new airliner', 'a concert by our national orchestra'],
];
const bucket = (era) => (era <= 1 ? 0 : era <= 3 ? 1 : era <= 5 ? 2 : era <= 7 ? 3 : 4);

function giftsOf(app, A, rng, k = 2) {
  const st = app.sim.state, W = app.world.provinces;
  const b = bucket(A.era);
  const have = new Set();
  for (const p of A.provs) for (const r of W[p].resources || []) have.add(r);
  const opts = [...have].map((r) => GIFTS[r] && GIFTS[r][b]).filter(Boolean);
  rng.shuffle(opts);
  const gen = GENERIC[b].slice();
  rng.shuffle(gen);
  return [...opts, ...gen].slice(0, k);
}

function rulerOf(st, n) {
  const p = n.ruler != null ? st.people[n.ruler] : null;
  return p ? { p, title: rulerTitle(n, p), name: p.name, f: p.gender === 'f' } : null;
}
function honorific(r) {
  const t = r.title;
  if (/Emperor|Empress/.test(t)) return 'Your Imperial Majesty';
  if (/King|Queen|Khan|Khatun/.test(t)) return 'Your Majesty';
  if (/Priest/.test(t)) return 'Your Holiness';
  if (/Chief/.test(t)) return 'Your Highness';
  return 'Your Excellency';
}

/** what stands between two realms now */
function factsOf(app, A, B) {
  const st = app.sim.state, now = st.tick;
  const f = { rel: A.rel[B.id] || 0 };
  const sideOf = (w, id) => (w.att.includes(id) ? 'att' : w.def.includes(id) ? 'def' : null);
  for (const wid of A.wars) {
    const w = st.wars[wid];
    if (!w || !w.active) continue;
    const sa = sideOf(w, A.id), sb = sideOf(w, B.id);
    if (sa && sb && sa !== sb) {
      f.war = w;
      const sc = sa === 'att' ? w.score : -w.score;
      f.winning = sc > 15 ? 1 : sc < -15 ? -1 : 0;
      const bs = w.battles.slice().reverse();
      f.won = bs.find((b) => b.winner === sa);
      f.lost = bs.find((b) => b.winner !== sa);
      f.goal = w.goal >= 0 && st.provinces[w.goal] ? st.provinces[w.goal] : null;
      f.goalOurs = f.goal && f.goal.owner === A.id;
      break;
    }
  }
  f.vassalOf = A.overlord === B.id;
  f.overlordOf = B.overlord === A.id;
  f.ally = A.allies.includes(B.id);
  // B's war against someone else, and a recent victory of B's
  for (const wid of B.wars) {
    const w = st.wars[wid];
    if (!w || !w.active || w === f.war) continue;
    const s = sideOf(w, B.id);
    const en = (s === 'att' ? w.def : w.att).map((id) => st.nations[id]).find((x) => x && x.alive && x.id !== A.id);
    if (!en) continue;
    f.bEnemy = en;
    const v = w.battles.slice().reverse().find((b) => b.winner === s && now - b.t < 4 * TICKS_PER_YEAR);
    if (v) f.bWon = v;
    break;
  }
  for (const wid of A.wars) {
    const w = st.wars[wid];
    if (!w || !w.active || w === f.war) continue;
    const s = sideOf(w, A.id);
    const en = (s === 'att' ? w.def : w.att).map((id) => st.nations[id]).find((x) => x && x.alive && x.id !== B.id);
    if (en) { f.aEnemy = en; break; }
  }
  if (now - B.rulerSince < 4 * TICKS_PER_YEAR && B.rulerSince - B.founded > TICKS_PER_YEAR) f.newRuler = true;
  f.plague = Object.values(st.diseases).find((d) => d.active && d.nationsHit.includes(B.id));
  f.wonder = Object.values(st.wonders).find((w) => w.nation === B.id && !w.destroyed && now - w.built < 15 * TICKS_PER_YEAR);
  f.famine = B.provs.some((p) => st.provinces[p] && st.provinces[p].famine > 0);
  const pa = st.people[A.ruler], pb = st.people[B.ruler];
  const sa = pa && pa.spouse != null ? st.people[pa.spouse] : null, sb = pb && pb.spouse != null ? st.people[pb.spouse] : null;
  if (sb && sb.died == null && ((sb.dynasty != null && sb.dynasty === A.dynasty) || A.provs.includes(sb.birthplace))) f.kinThere = sb;
  if (sa && sa.died == null && ((sa.dynasty != null && sa.dynasty === B.dynasty) || B.provs.includes(sa.birthplace))) f.kinHere = sa;
  if (A.culture !== B.culture) {
    const p = B.provs.map((id) => st.provinces[id]).filter((p) => p && p.culture === A.culture).sort((x, y) => y.pop - x.pop)[0];
    if (p) f.irredent = p;
  }
  return f;
}

// --------------------------------------------------------------------------------------- voices
function tablet(app, A, B, why, f, rng) {
  const st = app.sim.state;
  const ra = rulerOf(st, A), rb = rulerOf(st, B);
  const sib = (r) => (r.f ? 'sister' : 'brother');
  const out = [];
  let head;
  if (f.vassalOf) head = `To the ${rb.title.toLowerCase()}, my lord, my Sun, say: thus says ${ra.name}, your servant, the dust at your feet. At the feet of the ${rb.title.toLowerCase()}, my lord, seven times and seven times I fall.`;
  else if (f.overlordOf) head = `To ${rb.name}, ${rb.f ? 'woman' : 'man'} of ${nm(B)}, say: thus says the ${ra.title.toLowerCase()}.`;
  else if (f.war) head = `To ${rb.name} of ${nm(B)}, say: thus says ${ra.name}, ${ra.title.toLowerCase()} of ${nm(A)}.`;
  else head = `To ${rb.name}, ${rb.title.toLowerCase()} of ${nm(B)}, my ${sib(rb)}, say: thus says ${ra.name}, ${ra.title.toLowerCase()} of ${nm(A)}, your ${sib(ra)}. With me all goes well. With you, your household, your children, your horses and your land, may all go very well.`;
  if (f.war) {
    if (f.winning > 0) out.push(`Your soldiers were broken at ${f.won ? placeOf(st, f.won) : 'the river'}, and their bones lie in the field. ${f.goal && !f.goalOurs ? `Give me ${f.goal.name}, and your city will be spared.` : 'Bow down to me, and your city will be spared.'}`);
    else if (f.winning < 0) out.push(`Why do you fight against me? At ${f.lost ? placeOf(st, f.lost) : 'the river'} many of my men died. Let there be peace between us, and I will send you ${giftsOf(app, A, rng, 1)[0]}.`);
    else out.push(`You have come against my land like a lion. But my god goes before me, and I will not give you one town.`);
  } else if (f.vassalOf) {
    out.push(`I have sent to the ${rb.title.toLowerCase()} my lord the tribute: ${listJoin(giftsOf(app, A, rng, 2))}.`);
    out.push(f.aEnemy ? `But ${nm(f.aEnemy)} has come against the lands of the ${rb.title.toLowerCase()}, and there is no one to help me. Let the ${rb.title.toLowerCase()} my lord send archers, or the land of the ${rb.title.toLowerCase()} is lost.` : `Let the ${rb.title.toLowerCase()} know that I guard the lands of the ${rb.title.toLowerCase()} my lord, day and night.`);
  } else if (f.overlordOf) {
    out.push(`Guard the place of the ${ra.title.toLowerCase()} where you are. Send me your tribute in full, and send your son to be raised in my house. If you do not, I will come.`);
  } else if (f.ally) {
    out.push('Between us there is brotherhood and peace, as there was in the days of our fathers.');
    if (f.bEnemy) out.push(`${cap(nm(f.bEnemy))} has risen against you. I will not let them be your master; my chariots are ready.`);
    if (f.bWon) out.push(`I have heard that you were victorious at ${placeOf(st, f.bWon)}, and I rejoiced greatly.`);
  } else if (f.rel > 25) {
    out.push('Between us there is friendship, and it shall not be broken.');
    if (f.kinThere) out.push(`${f.kinThere.name}, your ${f.kinThere.gender === 'f' ? 'queen' : 'consort'}, who is of my house — is ${f.kinThere.gender === 'f' ? 'she' : 'he'} well? Let me hear news of ${f.kinThere.gender === 'f' ? 'her' : 'him'}.`);
    else if (rng.chance(0.5)) out.push('Send me your daughter as a wife, and she shall be a great lady in my house.');
    out.push(`Gold in your land is as dust. Let my ${sib(rb)} send me much gold, that I may finish the temple I am building.`);
  } else if (f.rel < -25) {
    if (f.irredent) out.push(`The men of ${f.irredent.name}, who are my people, cry out to me that you oppress them.`);
    out.push(rng.pick([
      'The gold you sent me was put in the furnace, and less came out than went in. Is that how a great king behaves?',
      `Why have you kept my messenger these ${numWord(rng.int(2, 6))} years? Send him back to me.`,
      'When my messenger came to you, you did not give him a seat at your table. I am angry.',
    ]));
  } else {
    out.push(rng.pick([
      'Let our merchants come and go in safety between your land and mine.',
      'A servant of mine has fled to your land. Send him back to me.',
      'Let the boundary stones between us stand where our fathers set them.',
    ]));
  }
  if (!f.war) {
    if (f.plague) out.push(`I have heard that the hand of the god lies heavy on your land, and that ${dz(f.plague)} is among your people. I grieved when I heard it.`);
    else if (f.newRuler) out.push('I have heard that you sit on the throne of your house, and I rejoiced.');
    else if (f.wonder) out.push(`I have heard of the ${f.wonder.name} that you have built. Send me the craftsmen who built it.`);
    else if (f.famine) out.push('I have heard that there is hunger in your land. I am sending you grain.');
    if (!f.vassalOf && !f.overlordOf && f.rel > -25) out.push(`As a greeting-gift I send you ${listJoin(giftsOf(app, A, rng, 2))}.`);
  }
  return { head, body: out, close: '', sign: '' };
}

function royal(app, A, B, why, f, rng, courtly) {
  const st = app.sim.state;
  const ra = rulerOf(st, A), rb = rulerOf(st, B);
  const relA = st.religions[A.religion];
  const grace = relA && relA.deity && relA.type !== 'philosophy' ? `by the grace of ${relA.deity}` : 'by the grace of Heaven';
  const sib = (r) => (r.f ? 'sister' : 'brother');
  const troops = A.era <= 3 ? 'knights' : 'regiments';
  const levy = A.era <= 3 ? `${rng.int(2, 6) * 100} knights` : `${numWord(rng.int(3, 9))} regiments`;
  const excellency = honorific(rb) === 'Your Excellency';
  const out = [];
  let head;
  if (courtly) {
    if (f.vassalOf) head = `Most Serene and Gracious ${rb.title},`;
    else if (f.overlordOf) head = `${rb.title} ${rb.name},`;
    else if (f.war || f.rel < -25) head = rb.f ? 'Madam,' : 'Sir,';
    else if (excellency) head = `Most Illustrious ${rb.title}, our good friend,`;
    else head = `Most High and Mighty ${rb.title}, our dearest ${sib(rb)} and cousin,`;
  } else if (f.overlordOf) head = `${ra.name}, ${grace}, ${ra.title} of ${nm(A)}, to ${rb.name}, our vassal in ${nm(B)}, greeting.`;
  else if (f.vassalOf) head = `To the most mighty ${rb.title.toLowerCase()} ${rb.name}, our liege ${rb.f ? 'lady' : 'lord'}, ${ra.name}, ${rb.f ? 'her' : 'his'} faithful vassal in ${nm(A)}, sends greeting and homage.`;
  else head = `${ra.name}, ${grace}, ${ra.title} of ${nm(A)}, to ${rb.name}, ${rb.title} of ${nm(B)}${f.war || f.rel < -25 ? '' : `, our most dear ${sib(rb)}`}, greeting${f.war || f.rel < -25 ? '' : ' and love'}.`;
  if (f.war) {
    if (f.winning > 0) out.push(`Our arms have prevailed at ${f.won ? bt(f.won) : 'every field'}, as you know to your cost. Yield to us ${f.goal && !f.goalOurs ? f.goal.name : 'what is ours by right'}, and we shall grant your people peace; refuse, and we shall not answer for what follows.`);
    else if (f.winning < 0) out.push(`Too much blood has been spilled since ${f.lost ? bt(f.lost) : 'this war began'}. We are minded to make peace, and propose that our envoys meet in some neutral place to settle the terms between us.`);
    else out.push('We have no wish to prolong this war, but we shall not purchase peace with our honour, nor yield one town to your threats.');
  } else if (f.vassalOf) {
    out.push(`We have sent the dues we owe as your faithful vassal: ${listJoin(giftsOf(app, A, rng, 2))}.`);
    out.push(f.aEnemy ? `We beseech ${honorific(rb)} to remember that ${nm(f.aEnemy)} lays waste our borders, and that we look to our liege for aid.` : `We beseech ${honorific(rb)} to remember that we have kept faith in all things.`);
  } else if (f.overlordOf) {
    out.push(`We remind you of the homage you owe us, and require that your dues be paid in full before the year is out, and that you send ${levy} for our service.`);
  } else if (f.ally) {
    out.push('The alliance between our realms stands firm, and we hold your enemies to be our own.');
    if (f.bEnemy) out.push(`We have learned that ${nm(f.bEnemy)} has taken the field against you; be assured that our ${troops} are ready to march at your word.`);
    if (f.bWon) out.push(`We rejoice at the news of your victory at ${bt(f.bWon)}.`);
  } else if (f.rel > 25) {
    out.push('We send this letter to renew the friendship between our realms, which we hold very dear.');
    if (f.kinThere) out.push(`We trust that our beloved kins${f.kinThere.gender === 'f' ? 'woman' : 'man'} ${f.kinThere.name}, your consort, is in good health; commend us to ${f.kinThere.gender === 'f' ? 'her' : 'him'}.`);
    else if (rng.chance(0.5)) out.push('We propose that the friendship between our houses be sealed by a marriage, and await your answer.');
    if (courtly && rng.chance(0.5)) out.push('We should be glad to receive at our court the learned men of your realm, and to send you ours.');
  } else if (f.rel < -25) {
    if (f.irredent) out.push(`We cannot be indifferent to the sufferings of the people of ${f.irredent.name}, who are of our own blood, and we ask that their ancient customs be respected.`);
    out.push(rng.pick([
      'Your ships have again been seen off our coasts. We trust this will not be repeated.',
      'We have received your envoy and heard his words; we shall answer them in due course.',
      'We have learned that our rebels find shelter in your realm. This is not the conduct of a friend.',
    ]));
  } else {
    out.push(rng.pick([
      'We write to ask that merchants of our realm be permitted to trade in your markets on the same terms as your own.',
      'We ask that the outlaws who have fled across our border be returned to face our justice.',
      'We propose that commissioners of both realms be appointed to settle the boundary between us.',
    ]));
  }
  if (!f.war) {
    if (f.plague) out.push(`We have learned with sorrow of ${dz(f.plague)} that afflicts your realm, and we pray for its swift passing.`);
    else if (f.newRuler) out.push(f.rel < -25 ? 'We take note of your accession, and trust that you will show more regard for our rights than those who came before you.' : 'We offer you our congratulations on your accession, and our hope that the friendship between our realms will continue under your reign.');
    else if (f.wonder) out.push(`We have heard much of the ${f.wonder.name}; its fame has reached even our court.`);
    else if (f.famine) out.push('Hearing of the dearth in your realm, we have permitted grain to be shipped to you from our ports free of duty.');
    if (!f.vassalOf && !f.overlordOf && f.rel > -25) out.push(`We send with the bearer of this letter ${listJoin(giftsOf(app, A, rng, 2))}, as a token of our esteem.`);
  }
  const d = theirDate(app, st.cultures[A.culture]);
  const capName = st.provinces[A.capital] ? st.provinces[A.capital].name : nm(A);
  if (courtly) {
    const close = f.war || f.rel < -25 || f.overlordOf ? `${ra.name}, ${ra.title} of ${nm(A)}` : excellency ? `${honorific(rb)}'s good friend, ${ra.name}` : `${honorific(rb)}'s good ${sib(ra)}, ${ra.name}`;
    return { head, body: out, close: `Written at our palace in ${capName}, ${d.short}${d.yearShort ? `, ${d.yearShort}` : ''}.`, sign: close };
  }
  return { head, body: out, close: `Given at ${capName} under our seal, on ${d.dayText}, ${strip(d.yearText)}.`, sign: '' };
}

function note(app, A, B, why, f, rng) {
  const st = app.sim.state;
  const rb = rulerOf(st, B);
  const GA = `The Government of ${nm(A)}`, gb = `the Government of ${nm(B)}`;
  const out = [];
  const head = `${GA} presents its compliments to ${gb} and has the honour to state the following.`;
  if (f.vassalOf) out.push(`${GA} respectfully reminds the protecting power of its obligations${f.aEnemy ? `, in view of the hostile movements of ${nm(f.aEnemy)} upon its frontier` : ''}, and requests the early dispatch of the promised loan.`);
  else if (f.overlordOf) out.push(`${GA}, as the protecting power, requires that the customs revenues of ${nm(B)} be placed under joint administration without further delay.`);
  else if (f.ally) {
    out.push(`${GA} reaffirms its obligations under the treaty of alliance between the two countries.`);
    if (f.bEnemy) out.push(`It views the aggression of ${nm(f.bEnemy)} with the gravest concern, and stands ready to consult on the measures it requires.`);
    if (f.bWon) out.push(`It warmly congratulates the forces of ${nm(B)} on their victory at ${bt(f.bWon)}.`);
  } else if (f.rel > 25) out.push(rng.pick([`${GA} proposes the conclusion of a treaty of commerce and navigation between the two countries.`, `${GA} has the pleasure of inviting a delegation of ${nm(B)} to the great exhibition to be held in its capital.`, `${GA} proposes that the railway lines of the two countries be joined at the frontier.`]));
  else if (f.rel < -25) {
    if (f.irredent) out.push(`${GA} cannot remain indifferent to the treatment of its kinsmen in ${f.irredent.name}, and requests assurances that their language and schools will be respected.`);
    out.push(`${GA} protests in the strongest terms against the recent incidents on the frontier, and reserves all its rights.`);
  } else out.push(rng.pick([`${GA} proposes that a joint commission be established to regulate traffic on the waterways between the two countries.`, `${GA} requests the extradition of persons wanted for crimes committed on its territory.`]));
  if (f.plague) out.push(`It expresses its deep sympathy on the outbreak of ${dz(f.plague)}, and places the services of its physicians at the disposal of ${gb}.`);
  else if (f.newRuler && rb) out.push(`It offers its congratulations on the accession of ${rb.title} ${rb.name}.`);
  else if (f.wonder) out.push(`It will be honoured to be represented at the opening of the ${f.wonder.name}.`);
  else if (f.famine) out.push('It has authorised the immediate shipment of relief supplies.');
  const d = theirDate(app, st.cultures[A.culture]);
  const capName = st.provinces[A.capital] ? st.provinces[A.capital].name : nm(A);
  return { head, body: out, close: `${GA} avails itself of this opportunity to renew to ${gb} the assurances of its highest consideration.`, sign: `${capName}, ${d.short}${d.yearShort ? `, ${d.yearShort}` : ''}` };
}

function telegram(app, A, B, why, f, rng) {
  const st = app.sim.state;
  const ra = rulerOf(st, A), rb = rulerOf(st, B);
  const U = (s) => s.toUpperCase().replace(/[.,;:]/g, ' ').replace(/\s+/g, ' ').trim();
  let msg;
  if (f.winning > 0) msg = `YOUR ARMY DEFEATED AT ${U(f.won ? placeOf(st, f.won) : 'the front')} STOP ${f.goal && !f.goalOurs ? `CEDE ${U(f.goal.name)} OR WAR CONTINUES` : 'ACCEPT OUR TERMS OR WAR CONTINUES'} STOP`;
  else if (f.winning < 0) msg = `PROPOSE ARMISTICE FROM MIDNIGHT STOP ENVOYS TO MEET ON NEUTRAL GROUND STOP REPLY URGENT STOP`;
  else msg = `YOUR ULTIMATUM REJECTED STOP WE SHALL NOT YIELD ONE VILLAGE STOP`;
  const capB = st.provinces[B.capital] ? st.provinces[B.capital].name : B.name;
  const palace = /King|Queen|Emperor|Empress|Khan|Khatun/.test(rb.title) ? 'ROYAL PALACE' : 'GOVERNMENT HOUSE';
  return { head: `TO ${U(rb.title)} ${U(rb.name)} ${palace} ${U(capB)}`, body: [msg], close: '', sign: `${U(ra.title)} ${U(ra.name)}` };
}

function cable(app, A, B, why, f, rng) {
  const st = app.sim.state;
  const rb = rulerOf(st, B);
  const capA = st.provinces[A.capital] ? st.provinces[A.capital].name : nm(A);
  const capB = st.provinces[B.capital] ? st.provinces[B.capital].name : nm(B);
  const out = [];
  let subject;
  if (f.war) {
    subject = 'CONDUCT OF THE WAR';
    out.push(`Hostilities with ${nm(B)} continue.`);
    if (f.winning > 0) out.push(`Following our success at ${f.won ? placeOf(st, f.won) : 'the front'}, you may indicate through neutral channels that we are prepared to discuss terms, provided ${f.goal && !f.goalOurs ? `${f.goal.name} is ceded` : 'our conditions are met in full'}.`);
    else if (f.winning < 0) out.push(`Following the reverse at ${f.lost ? placeOf(st, f.lost) : 'the front'}, you are authorised to seek an immediate ceasefire through neutral intermediaries.`);
    else out.push('There is no change in our position. Make no approach.');
  } else if (f.vassalOf || f.overlordOf) {
    subject = 'THE SPECIAL RELATIONSHIP';
    out.push(f.overlordOf ? `Remind the government of ${nm(B)} that our security guarantees depend on its votes in international bodies.` : `Remind our partners that we expect the aid package to be renewed${f.aEnemy ? `, in view of the threat from ${nm(f.aEnemy)}` : ''}.`);
  } else if (f.ally) {
    subject = 'ALLIANCE CONSULTATIONS';
    out.push(`Reaffirm our commitment to the alliance at the highest level.`);
    if (f.bEnemy) out.push(`Assure them of our support against ${nm(f.bEnemy)}. Intelligence sharing is to continue.`);
    if (f.bWon) out.push(`Convey our congratulations on the outcome at ${placeOf(st, f.bWon)}.`);
    if (!f.bEnemy && !f.bWon) out.push('Prepare for the joint staff talks next month.');
  } else if (f.rel > 25) {
    subject = 'BILATERAL RELATIONS';
    out.push(`Relations with ${nm(B)} remain excellent.`);
    out.push(rng.pick(['Explore a free trade agreement before the summit.', 'Propose a joint research programme and an exchange of students.', A.era >= 10 ? 'Propose a joint mission to the moon.' : 'Propose joint exercises of our navies.']));
  } else if (f.rel < -25) {
    subject = 'DETERIORATING RELATIONS';
    out.push(`Relations with ${nm(B)} remain strained.`);
    out.push(f.irredent ? `Lodge a formal protest regarding the treatment of our kin in ${f.irredent.name}.` : 'Lodge a formal protest regarding the recent incidents on the border.');
    out.push('Avoid any public statement that could be read as a threat.');
  } else {
    subject = 'ROUTINE';
    out.push(rng.pick(['Pursue the negotiations on fishing rights.', 'Pursue the negotiations on border crossings.', 'Pursue the negotiations on the sharing of river water.']));
  }
  if (!f.war) {
    if (f.plague) out.push(`Offer medical assistance in connection with the outbreak of ${dz(f.plague)}.`);
    else if (f.newRuler && rb) out.push(`Convey congratulations to the new ${rb.title.toLowerCase()}, ${rb.name}.`);
    else if (f.wonder) out.push(`Attend the inauguration of the ${f.wonder.name} at ministerial level.`);
    else if (f.famine) out.push('Announce food aid.');
  }
  const lang = st.cultures[A.culture] && st.cultures[A.culture].lang;
  let min = 'the Minister';
  try { if (lang) min = personName(lang, new RNG(`min:${A.id}:${Math.floor(st.tick / 120)}`), rng.chance(0.5) ? 'f' : 'm'); } catch (e) { /* keep */ }
  return {
    head: `FROM: MINISTRY OF FOREIGN AFFAIRS, ${capA.toUpperCase()}\nTO: ${f.war ? 'DELEGATION TO THE PEACE TALKS' : `EMBASSY IN ${capB.toUpperCase()}`}\nCLASSIFICATION: ${f.war || f.rel < -25 ? 'SECRET' : 'CONFIDENTIAL'}\nSUBJECT: ${nm(B).toUpperCase()} — ${subject}`,
    body: out.map((s, i) => `${i + 1}. ${s}`), close: '', sign: `${min.toUpperCase()}, FOR THE MINISTER`,
  };
}

/** the realms a ruler is writing to this decade, and why */
function correspondents(st, n) {
  const out = new Map();
  const add = (id, why) => { const o = st.nations[id]; if (o && o.alive && id !== n.id && o.ruler != null && !out.has(id)) out.set(id, why); };
  for (const wid of n.wars) {
    const w = st.wars[wid];
    if (!w || !w.active) continue;
    for (const e of w.att.includes(n.id) ? w.def : w.att) add(e, 'war');
  }
  if (n.overlord >= 0) add(n.overlord, 'overlord');
  for (const v of n.vassals) add(v, 'vassal');
  for (const a of n.allies) add(a, 'ally');
  const rels = Object.entries(n.rel).map(([id, v]) => [+id, v]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  for (const [id, v] of rels) add(id, v > 25 ? 'friend' : v < -25 ? 'rival' : 'neighbour');
  return [...out.entries()].slice(0, 4);
}

export function lettersOf(app, n) {
  const st = app.sim.state;
  const decade = Math.floor(yearOf(st.tick) / 10);
  const letters = [];
  for (const [oid, why] of correspondents(st, n)) {
    const o = st.nations[oid];
    const rng = new RNG(`letter:${app.world.seed}:${Math.min(n.id, oid)}:${Math.max(n.id, oid)}:${decade}`);
    const fromN = rng.chance(0.5);
    const A = fromN ? n : o, B = fromN ? o : n;
    if (!rulerOf(st, A) || !rulerOf(st, B)) continue;
    const f = factsOf(app, A, B);
    const era = A.era;
    let style, L;
    if (era <= 1) { style = 'tablet'; L = tablet(app, A, B, why, f, rng); }
    else if (era <= 3) { style = 'charter'; L = royal(app, A, B, why, f, rng, false); }
    else if (era <= 5) { style = 'courtly'; L = royal(app, A, B, why, f, rng, true); }
    else if (era <= 7) { if (f.war) { style = 'telegram'; L = telegram(app, A, B, why, f, rng); } else { style = 'note'; L = note(app, A, B, why, f, rng); } }
    else { style = 'cable'; L = cable(app, A, B, why, f, rng); }
    letters.push({ A, B, why, style, ...L });
  }
  return letters;
}

const WHY = (why, n) => ({ war: 'at war', overlord: `overlord of ${nm(n)}`, vassal: `vassal of ${nm(n)}`, ally: 'allies', friend: 'friends', rival: 'rivals', neighbour: 'neighbours' }[why] || '');
const MEDIUM = { tablet: 'a clay tablet', charter: 'a sealed charter', courtly: 'a letter', note: 'a diplomatic note', telegram: 'a telegram', cable: 'an intercepted cable' };

function sealSVG(n) {
  const [r, g, b] = n.color || [150, 60, 40];
  const ch = esc(((n.root || n.name.replace(/^(the|The)\s+/, ''))[0] || '?').toUpperCase());
  return `<svg class="lt-seal" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" fill="rgb(${r},${g},${b})" stroke="rgba(0,0,0,.35)" stroke-width="2"/><circle cx="22" cy="22" r="14" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="1" stroke-dasharray="2 2"/><text x="22" y="27.5" text-anchor="middle" font-family="Georgia, serif" font-size="16" font-weight="700" fill="rgba(255,255,255,.9)">${ch}</text></svg>`;
}

export function openLetters(app, nid) {
  const st = app.sim.state;
  const n = st.nations[nid];
  if (!n) return;
  const letters = lettersOf(app, n);
  const one = (L) => {
    const cul = st.cultures[L.A.culture];
    const label = `${esc(MEDIUM[L.style])} from ${esc(nm(L.A))} to ${esc(nm(L.B))} <span class="muted">· ${esc(WHY(L.why, n))}${cul ? ` · translated from ${esc(cul.name)}` : ''}</span>`;
    const pre = L.style === 'cable' || L.style === 'telegram';
    const head = pre ? `<div class="lt-head">${esc(L.head).replace(/\n/g, '<br>')}</div>` : `<p class="lt-head">${esc(L.head)}</p>`;
    const body = L.body.map((p) => `<p>${esc(p)}</p>`).join('');
    return `<figure class="lt"><figcaption class="lt-cap">${label}</figcaption><div class="letter ${L.style}">${head}${body}${L.close ? `<p class="lt-close">${esc(L.close)}</p>` : ''}${L.sign ? `<p class="lt-sign">${esc(L.sign)}</p>` : ''}${pre ? '' : sealSVG(L.A)}</div></figure>`;
  };
  app.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">Letters of ${esc(nm(n))}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 8px">The correspondence of the ${fmtDecade(yearOf(st.tick))}, from the archives of ${esc(nm(n))} and its neighbours.</p>
    ${letters.length ? letters.map(one).join('') : '<p class="muted">No letters survive from these years.</p>'}`);
  const el = document.getElementById('overlay-card');
  el.style.width = 'min(720px, 100%)';
  el.onclick = (e) => { if (e.target.closest('[data-close-overlay]')) app.hideOverlay(); };
  app.achieve('letters');
}

function fmtDecade(y) {
  const d = Math.floor(y / 10) * 10;
  return `years ${d.toLocaleString('en-US')}–${(d + 9).toLocaleString('en-US')}`;
}
