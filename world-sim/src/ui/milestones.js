// Milestones for the watcher: great moments of history witnessed in a world (the first world war,
// a realm that lasts a thousand years, a plague that kills a million) and things done while
// watching (digging at a town, studying a battle plan, using a divine power). They are kept in the
// browser across all worlds, with the world and year in which each was first reached.
import { yearOf, TICKS_PER_YEAR } from '../sim/core.js';
import { fmtInt } from '../core/util.js';
import { esc } from './dom.js';

const WORLD = [
  { id: 'classical', icon: '🏛', name: 'Out of the Iron Age', desc: 'See a world reach the Classical Age.', test: (s) => s.worldEra >= 1 },
  { id: 'medieval', icon: '🏰', name: 'Castles and Cathedrals', desc: 'See the High Middle Ages.', test: (s) => s.worldEra >= 3 },
  { id: 'industrial', icon: '🏭', name: 'Steam and Iron', desc: 'See the Industrial Age.', test: (s) => s.worldEra >= 6 },
  { id: 'atomic', icon: '⚛', name: 'The Atom Split', desc: 'See the Atomic Age.', test: (s) => s.worldEra >= 8 },
  { id: 'space', icon: '🚀', name: 'To the Stars', desc: 'See the Space Age.', test: (s) => s.worldEra >= 10 },
  { id: 'y1000', icon: '⏳', name: 'A Thousand Years', desc: 'Watch a world reach Year 1,000.', test: (s, st) => yearOf(st.tick) >= 1000 },
  { id: 'y3000', icon: '⌛', name: 'Three Thousand Years', desc: 'Watch a world reach Year 3,000.', test: (s, st) => yearOf(st.tick) >= 3000 },
  { id: 'worldwar', icon: '⚔', name: 'The World at War', desc: 'Witness a world war.', test: (s, st) => (st.flags && st.flags.greatWars) >= 1 },
  { id: 'plague', icon: '☣', name: 'Pestilence', desc: 'Witness a plague that kills a million people.', test: (s, st) => Object.values(st.diseases).some((d) => d.deaths >= 1e6) },
  { id: 'ages', icon: '👑', name: 'Empire of the Ages', desc: 'See a realm endure for a thousand years.', test: (s, st) => Object.values(st.nations).some((n) => ((n.alive ? st.tick : n.fell || 0) - n.founded) >= 1000 * TICKS_PER_YEAR) },
  { id: 'superpower', icon: '🌍', name: 'Superpower', desc: 'See one realm rule a quarter of all the people in the world.', test: (s, st) => s.worldPop > 0 && s.aliveNations().some((id) => st.nations[id].pop > 0.25 * s.worldPop) },
  { id: 'wonders', icon: '🗿', name: 'Wonders of the World', desc: 'See ten wonders built.', test: (s, st) => Object.keys(st.wonders).length >= 10 },
  { id: 'ruin', icon: '🏚', name: 'Look on My Works', desc: 'See a wonder of the world destroyed.', test: (s, st) => Object.values(st.wonders).some((w) => w.destroyed) },
  { id: 'prophet', icon: '✨', name: 'A Prophet Speaks', desc: 'See a new faith founded by a prophet.', test: (s, st) => Object.values(st.religions).some((r) => r.founder != null && r.parent == null) },
  { id: 'schism', icon: '⛪', name: 'Schism', desc: 'See a faith split in two.', test: (s, st) => Object.values(st.religions).some((r) => r.parent != null) },
  { id: 'tongue', icon: '🗣', name: 'A New Tongue', desc: 'See a new people grow out of an old one.', test: (s, st) => Object.values(st.cultures).some((c) => c.parent != null) },
  { id: 'pirates', icon: '🏴', name: 'Black Sails', desc: 'See a band of pirates hunted down by a navy.', test: (s, st) => !!st.pirates && Object.values(st.pirates).some((b) => b.endReason === 'destroyed') },
  { id: 'games', icon: '🏅', name: 'Let the Games Begin', desc: 'See the first Games held.', test: (s, st) => !!st.games && st.games.count >= 1 },
  { id: 'billion', icon: '👥', name: 'A Billion Souls', desc: 'See a world reach a billion people.', test: (s) => (s.worldPop || 0) >= 1e9 },
];
const DEEDS = [
  { id: 'dig', icon: '⛏', name: 'Archaeologist', desc: 'Dig at a town.' },
  { id: 'cityview', icon: '🏙', name: 'Traveller', desc: 'Look at a view of a city.' },
  { id: 'battle', icon: '📜', name: 'Strategist', desc: 'Study a battle plan.' },
  { id: 'atlas', icon: '🧭', name: 'Cartographer', desc: 'Engrave an atlas page.' },
  { id: 'tongues', icon: '🌳', name: 'Linguist', desc: 'Open the tree of peoples.' },
  { id: 'saga', icon: '👪', name: 'Genealogist', desc: 'Follow a family through the ages.' },
  { id: 'power', icon: '✦', name: 'Hand of God', desc: 'Use a divine power.' },
  { id: 'history', icon: '🕰', name: 'Time Traveller', desc: 'Look at the map as it was in a past year.' },
  { id: 'quiz', icon: '🎓', name: 'Loremaster', desc: 'Answer every question of a history quiz correctly.' },
  { id: 'letters', icon: '✉', name: 'Archivist', desc: 'Read the letters of a realm.' },
  { id: 'census', icon: '📊', name: 'Census-taker', desc: 'Count the people of a realm.' },
  { id: 'elections', icon: '🗳', name: 'Returning Officer', desc: 'Look at the results of an election.' },
  { id: 'mappa', icon: '🧭', name: 'Cartographer', desc: 'See the world as one people would draw it.' },
  { id: 'songs', icon: '🎵', name: 'Folk Collector', desc: 'Listen to the songs of a people.' },
  { id: 'heraldry', icon: '🛡', name: 'Herald', desc: 'Read a roll of arms.' },
  { id: 'campaign', icon: '⚔', name: 'Staff Officer', desc: 'Study the campaign map of a war.' },
  { id: 'plaguemap', icon: '🦠', name: 'Epidemiologist', desc: 'Trace how a plague spread across the world.' },
  { id: 'away', icon: '🌙', name: 'The World Moved On', desc: 'Come back after a century has passed without you.' },
];
export const MILESTONES = [...WORLD, ...DEEDS];

function store(app) {
  if (!app.prefs.ms || typeof app.prefs.ms !== 'object') app.prefs.ms = {};
  return app.prefs.ms;
}

function unlock(app, m, quiet = false) {
  const ms = store(app);
  if (ms[m.id]) return false;
  ms[m.id] = { y: app.sim ? yearOf(app.sim.state.tick) : 0, w: app.meta ? app.meta.name : '' };
  app.savePrefs();
  if (!quiet) app.toast({ cat: 'world', text: `<b>${m.icon} Milestone: ${esc(m.name)}</b> — ${esc(m.desc)}`, loc: -1 }, true);
  return true;
}

/** a deed done by the watcher */
export function achieve(app, id) {
  const m = DEEDS.find((d) => d.id === id);
  if (m && app.sim) unlock(app, m);
}

/** look for moments of history newly witnessed; during a catch-up, collect them quietly */
export function checkMilestones(app, quiet = false) {
  if (!app.sim) return [];
  const sim = app.sim, st = sim.state, ms = store(app);
  const got = [];
  for (const m of WORLD) {
    if (ms[m.id]) continue;
    let ok = false;
    try { ok = !!m.test(sim, st); } catch (e) { ok = false; }
    if (ok && unlock(app, m, quiet)) got.push(m);
  }
  return got;
}

export function milestoneCount(app) {
  const ms = store(app);
  return { got: MILESTONES.filter((m) => ms[m.id]).length, all: MILESTONES.length };
}

export function openMilestones(app) {
  const ms = store(app);
  const card = (m) => {
    const u = ms[m.id];
    return `<div class="ms-card${u ? ' got' : ''}"><div class="ms-icon">${u ? m.icon : '🔒'}</div><div><div class="ms-name">${esc(m.name)}</div><div class="ms-desc">${esc(m.desc)}</div>${u ? `<div class="ms-when">${u.w ? esc(u.w) + ' · ' : ''}Year ${fmtInt(u.y)}</div>` : ''}</div></div>`;
  };
  const { got, all } = milestoneCount(app);
  app.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">Milestones · ${got} of ${all}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 8px">Moments of history you have witnessed and things you have done, in any of your worlds.</p>
    <h3>Witnessed</h3><div class="ms-grid">${WORLD.map(card).join('')}</div>
    <h3>Done</h3><div class="ms-grid">${DEEDS.map(card).join('')}</div>`);
  const el = document.getElementById('overlay-card');
  el.style.width = 'min(760px, 100%)';
  el.onclick = (e) => { if (e.target.closest('[data-close-overlay]')) app.hideOverlay(); };
}
