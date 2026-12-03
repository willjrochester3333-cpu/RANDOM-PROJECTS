// Legends: what a people tells of its own past, generations later. Real history (its heroes and
// conquerors, its bloodiest battle, the founding of its first realm, earthquakes, eruptions and
// floods, great plagues, wonders and lost kingdoms) grows into myth: numbers swell, generals become
// the children of gods, disasters become the anger of the people's own gods. Each legend is set
// beside what the chronicles actually record. Only events at least eighty years old have become
// legends.
import { RNG } from '../core/rng.js';
import { yearOf, TICKS_PER_YEAR, needsArticle } from '../sim/core.js';
import { fmtInt, fmtPop } from '../core/util.js';
import { esc, link, markup } from './dom.js';

const AGE = 80 * TICKS_PER_YEAR;
const TheN = (n) => `${needsArticle(n.name) ? 'The ' : ''}${link('n', n.id, n.name)}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const nm = (n) => `${needsArticle(n.name) ? 'the ' : ''}${esc(n.name)}`;
const place = (b) => esc(b.name.replace(/^(the )?((Second|Third|Fourth|Fifth) )?Battle of /i, ''));
const was = (name) => (/Gardens|Walls|Steps|Gates/.test(name) ? 'were' : 'was');

function godOf(rel) {
  if (!rel) return { name: 'the gods', he: 'they', his: 'their' };
  if (rel.type === 'folk') return { name: 'the spirits of the land', he: 'they', his: 'their' };
  if (rel.type === 'philosophy') return { name: 'Heaven', he: 'it', his: 'its' };
  return { name: esc(rel.deity || 'the gods'), he: 'the god', his: 'the god\'s' };
}

function big(n, rng) {
  const x = n * rng.pick([3, 5, 8, 10]);
  if (x >= 1e6) return 'a million';
  if (x >= 2e5) return 'hundreds of thousands of';
  if (x >= 1e5) return 'a hundred thousand';
  if (x >= 2e4) return 'tens of thousands of';
  if (x >= 1e4) return 'ten thousand';
  if (x >= 2000) return 'thousands of';
  return 'a thousand';
}

const countWord = (n) => (n >= 100 ? 'a hundred' : n >= 50 ? 'fifty' : n >= 30 ? 'thirty' : 'twenty');

function faithOfCulture(st, c) {
  const m = new Map();
  for (const p of st.provinces) if (p.culture === c.id && p.religion >= 0) m.set(p.religion, (m.get(p.religion) || 0) + p.pop);
  const best = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  return best ? st.religions[best[0]] : null;
}

export function legendsOf(app, c, max = 12) {
  const st = app.sim.state, world = app.world;
  const old = st.tick - AGE;
  const rel = faithOfCulture(st, c);
  const god = godOf(rel);
  const nats = Object.values(st.nations).filter((n) => n.culture === c.id);
  const natIds = new Set(nats.map((n) => n.id));
  const out = [];
  const R = (k) => new RNG(`legend:${c.id}:${k}`);

  // the founding of the people's oldest realm
  const first = nats.filter((n) => n.founded <= old).sort((a, b) => a.founded - b.founded)[0];
  if (first && st.provinces[first.capital]) {
    const rng = R(`found:${first.id}`);
    const capName = first.capitalName || st.provinces[first.capital].name;
    const founder = Object.values(st.people).filter((p) => (p.titles || []).some((t) => t.nation === first.id)).sort((a, b) => Math.min(...a.titles.map((t) => t.from)) - Math.min(...b.titles.map((t) => t.from)))[0];
    const hero = founder ? esc(founder.name) : rng.pick(['a herdsman', 'a widow\'s son', 'a fisher-girl', 'an exiled prince']);
    const sign = rng.pick([
      `followed a white mare for three days until she lay down`,
      `saw an eagle drop a living fish onto a stone`,
      `found a swarm of bees settled in a lion's skull`,
      `dreamed that ${god.name} planted a spear in the earth`,
      `watched two rivers argue and then agree`,
    ]);
    out.push({
      t: first.founded, kind: 'founding', title: `How ${nm(first)} began`,
      myth: `They say ${hero} ${sign}, and there, at ${esc(capName)}, ${founder && founder.gender === 'f' ? 'she' : founder ? 'he' : 'the stranger'} built the first hearth of ${nm(first)}. ${cap(god.name)} promised that the fire would not go out while one ${esc(c.name)} lived.`,
      truth: `${TheN(first)} was founded in Year ${fmtInt(yearOf(first.founded))}${founder ? ` and its first ruler on record is ${link('p', founder.id, founder.name)}` : ''}${first.alive ? '; it still stands' : `; it fell in Year ${fmtInt(yearOf(first.fell))}`}.`,
    });
  }

  // heroes: generals and conquerors of the people's realms
  const heroes = Object.values(st.people).filter((p) => p.culture === c.id && p.died != null && p.died <= old && ((p.wins || 0) >= 3 || /Conqueror|Great|Victorious|Bold|Lion/.test(p.epithet || '')))
    .sort((a, b) => ((b.wins || 0) * 3 + (b.fame || 0)) - ((a.wins || 0) * 3 + (a.fame || 0))).slice(0, 2);
  for (const p of heroes) {
    const rng = R(`hero:${p.id}`);
    const she = p.gender === 'f';
    const birth = rng.pick([`was born during a storm, holding a stone in ${she ? 'her' : 'his'} fist`, `was the child of ${god.name} and a mortal ${she ? 'king' : 'queen'}`, `was raised by wolves in the hills`, `could outrun a horse before ${she ? 'she' : 'he'} was ten`]);
    const death = rng.pick(['the rivers ran backwards for three days', 'the stars went dark for a night', 'the mountains wept', 'every bell in the land rang by itself']);
    const wins = p.wins || 0;
    out.push({
      t: p.died, kind: 'hero', title: `The Lay of ${esc(p.name)}`,
      myth: `They sing of ${esc(p.name)}${p.epithet ? ' ' + esc(p.epithet) : ''}, who ${birth}, and who won ${countWord(wins * rng.pick([5, 8, 12]))} battles without once turning ${she ? 'her' : 'his'} back. When ${she ? 'she' : 'he'} died, ${death}.`,
      truth: `${link('p', p.id, p.name)} ${wins ? `won ${wins} battle${wins === 1 ? '' : 's'} and lost ${p.losses || 0}` : 'led armies'}; ${she ? 'she' : 'he'} died in Year ${fmtInt(yearOf(p.died))}${p.cause ? ` (${esc(String(p.cause).replace(/_/g, ' '))})` : ''}.`,
    });
  }

  // the bloodiest battle fought by the people's realms
  let bb = null;
  for (const w of Object.values(st.wars)) {
    const side = w.att.some((id) => natIds.has(id)) ? 'att' : w.def.some((id) => natIds.has(id)) ? 'def' : null;
    if (!side) continue;
    w.battles.forEach((b, i) => { if (b.t <= old && (!bb || b.attN + b.defN > bb.b.attN + bb.b.defN)) bb = { w, b, i, side }; });
  }
  if (bb) {
    const { w, b, i, side } = bb;
    const rng = R(`battle:${w.id}:${i}`);
    const won = b.winner === side;
    const ours = side === 'att' ? b.attN : b.defN, theirs = side === 'att' ? b.defN : b.attN;
    const wp = world.provinces[b.prov];
    const land = wp && wp.coastal ? 'into the sea' : wp && wp.mountainFrac > 0.25 ? 'into the mountains' : 'across the plain';
    out.push({
      t: b.t, kind: 'battle', title: `The Song of ${place(b)}`,
      myth: won
        ? `At ${place(b)} ${big(ours, rng)} ${esc(c.name)} warriors stood against a host as many as the stars. ${cap(god.name)} fought beside them in the shape of ${rng.pick(['a white stag', 'a storm', 'a giant with a burning spear', 'a flight of crows'])}, and the enemy fled ${land}.`
        : `At ${place(b)} the ${esc(c.name)} were betrayed by ${rng.pick(['a jealous brother', 'a false priest', 'a bribed guide', 'their own king\'s pride'])}. They fell to the last man, and ${god.name} ${god.he === 'they' ? 'turned their faces away' : 'turned away'} in grief; but the songs say they will return.`,
      truth: `<a class="lk" href="#" data-battle="${w.id}:${i}">${esc(b.name)}</a> (Year ${fmtInt(yearOf(b.t))}, ${link('w', w.id, w.name)}): ${fmtPop(ours)} against ${fmtPop(theirs)}; ${won ? 'won' : 'lost'}, with ${fmtPop(side === 'att' ? b.attLoss : b.defLoss)} of theirs dead.`,
    });
  }

  // earthquakes, eruptions, floods and storms in the people's lands
  const dis = st.events.filter((e) => e.cat === 'disaster' && e.imp >= 3 && e.t <= old && e.loc >= 0 && st.provinces[e.loc] && st.provinces[e.loc].culture === c.id).slice(-3);
  for (const e of dis.slice(-2)) {
    const rng = R(`dis:${e.id}`);
    const place = esc(st.provinces[e.loc].name);
    let myth = null;
    if (/earthquake/i.test(e.text)) myth = `The night ${place} fell, ${god.name} ${rng.pick(['turned over in sleep', 'stamped in anger', 'struck the earth with a hammer'])}, for the people had ${rng.pick(['forgotten the old offerings', 'sold their daughters to strangers', 'mocked a blind priest'])}.`;
    else if (/erupt|exploded/i.test(e.text)) myth = `The mountain above ${place} opened its mouth and ${god.name} spoke in fire. Ash fell like grey snow, and the ${esc(c.name)} still will not climb its slopes.`;
    else if (/flood/i.test(e.text)) myth = `${cap(god.name)} wept for forty days, and the river rose over ${place}. Only ${rng.pick(['a potter and his goats', 'two children in a bread trough', 'an old woman who had kept the feasts'])} survived.`;
    else if (/storm|hurricane/i.test(e.text)) myth = `The sky-serpent lashed ${place} with its tail, angry that ${rng.pick(['the harbour had no shrine', 'a fisherman had caught its child', 'the king had boasted of his ships'])}.`;
    else if (/drought/i.test(e.text)) myth = `${cap(god.name)} drank the rain for ${rng.pick(['seven', 'three', 'nine'])} summers, until ${rng.pick(['a girl sang the old rain-song', 'the king walked barefoot to the springs', 'the people burned their idols of gold'])}.`;
    if (myth) out.push({ t: e.t, kind: 'disaster', title: `The ${/earthquake/i.test(e.text) ? 'Night the Earth Shook' : /erupt|exploded/i.test(e.text) ? 'Mountain that Spoke' : /flood/i.test(e.text) ? 'Great Flood' : /drought/i.test(e.text) ? 'Thirsty Years' : 'Sky-Serpent'}`, myth, truth: `Year ${fmtInt(yearOf(e.t))}: ${markup(e.text)}` });
  }

  // great plagues that struck the people's realms
  const plagues = Object.values(st.diseases).filter((d) => d.start <= old && d.deaths > 20000 && (d.nationsHit || []).some((id) => natIds.has(id))).sort((a, b) => b.deaths - a.deaths).slice(0, 1);
  for (const d of plagues) {
    const rng = R(`plague:${d.id}`);
    out.push({
      t: d.start, kind: 'plague', title: `The ${rng.pick(['Grey Wrath', 'Wasting', 'Black Breath', 'Silent Years'])}`,
      myth: `${cap(god.name)} sent the sickness to punish ${rng.pick(['a proud king who had counted his people', 'a city that had closed its gates to a beggar', 'the priests who grew fat on offerings'])}. It ended only when ${rng.pick(['the king threw his crown into the river', 'seven virgins carried fire around the walls', 'the people fasted for a month'])}.`,
      truth: `${link('d', d.id, d.name)} broke out in Year ${fmtInt(yearOf(d.start))} and killed ${fmtPop(d.deaths)} people across ${d.provsHit || 'many'} provinces.`,
    });
  }

  // wonders built by the people's realms
  const wonders = Object.values(st.wonders).filter((w) => w.built <= old && natIds.has(w.nation)).slice(0, 2);
  for (const w of wonders) {
    const rng = R(`wonder:${w.id}`);
    out.push({
      t: w.built, kind: 'wonder', title: `How the ${esc(w.name)} ${was(w.name)} built`,
      myth: `The ${esc(w.name)} ${was(w.name)} raised in a single night by ${rng.pick(['giants who wanted a place to rest', 'the servants of ' + god.name, 'a thousand bees turned into men', 'the dead of the city, called up for one night'])}; ${rng.pick(['no mortal mason could have cut its stones', 'its builders vanished at dawn', 'its first stone is still warm to the touch'])}.`,
      truth: `Built in Year ${fmtInt(yearOf(w.built))} at ${st.provinces[w.prov] ? link('v', w.prov, st.provinces[w.prov].name) : 'a lost place'}${w.by != null && st.people[w.by] ? ` by ${link('p', w.by, st.people[w.by].name)}` : ''}; ${w.destroyed ? `destroyed in Year ${fmtInt(yearOf(w.destroyed))}` : 'it still stands'}.`,
    });
  }

  // a fallen realm remembered as a golden age
  const lost = nats.filter((n) => !n.alive && n.fell != null && n.fell <= old && n.fell - n.founded > 60 * TICKS_PER_YEAR).sort((a, b) => (b.peakProvs || 0) - (a.peakProvs || 0))[0];
  if (lost) {
    const rng = R(`lost:${lost.id}`);
    out.push({
      t: lost.fell, kind: 'lost', title: `The Lost Kingdom of ${esc(lost.root || lost.name)}`,
      myth: `Once ${nm(lost)} stretched ${rng.pick(['from sea to sea', 'to the edge of the world', 'as far as a horse could ride in a year'])}, and its streets were paved with ${rng.pick(['silver', 'gold', 'blue glass'])}. Its pride drew down the anger of ${god.name}, and it sank ${rng.pick(['beneath the waves', 'into the earth', 'into the mist'])} in a single day.`,
      truth: `${TheN(lost)} lasted ${fmtInt(Math.round((lost.fell - lost.founded) / TICKS_PER_YEAR))} years${lost.peakProvs ? `, ruling ${lost.peakProvs} provinces at its height` : ''}, and fell in Year ${fmtInt(yearOf(lost.fell))}.`,
    });
  }

  return out.sort((a, b) => a.t - b.t).slice(0, max);
}

export function legendsHTML(app, c, max = 4) {
  const L = legendsOf(app, c, 12);
  if (!L.length) return `<p class="muted">The ${esc(c.name)} have no legends yet: their history is still remembered as it happened.</p>`;
  const one = (l) => `<div class="lgd"><div class="lgd-title">${l.title}</div><p class="lgd-myth">${l.myth}</p><p class="lgd-truth"><b>The chronicles:</b> ${l.truth}</p></div>`;
  return L.slice(0, max).map(one).join('') + (L.length > max ? `<div class="ins-actions"><button class="btn small" data-legends="${c.id}">📖 All ${L.length} legends of the ${esc(c.name)}</button></div>` : '');
}

export function openLegends(app, cid, openBattle) {
  const st = app.sim.state, c = st.cultures[cid];
  if (!c) return;
  const L = legendsOf(app, c, 12);
  app.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">Legends of the ${esc(c.name)}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 8px">What the ${esc(c.name)} tell of their past — and what the chronicles record.</p>
    ${L.map((l) => `<div class="lgd"><div class="lgd-title">${l.title}</div><p class="lgd-myth">${l.myth}</p><p class="lgd-truth"><b>The chronicles:</b> ${l.truth}</p></div>`).join('')}`);
  const card = document.getElementById('overlay-card');
  card.style.width = 'min(720px, 100%)';
  card.onclick = (e) => {
    if (e.target.closest('[data-close-overlay]')) { app.hideOverlay(); return; }
    const b = e.target.closest('[data-battle]');
    if (b && openBattle) { e.preventDefault(); const [w, i] = b.dataset.battle.split(':'); app.hideOverlay(); openBattle(app, +w, +i); return; }
    const l = e.target.closest('[data-k][data-id]');
    if (l) { e.preventDefault(); app.hideOverlay(); app.navigate(l.dataset.k, +l.dataset.id); }
  };
}
