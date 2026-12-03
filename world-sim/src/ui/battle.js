// A battle, drawn as a battle plan: the ground it was fought on (from the province's land: river,
// hills, forest, coast), the two armies drawn up in the arms of their age, the decisive move as a
// sweeping arrow and the loser's flight, with a short account of the day. Built from the battle's
// record (sides, generals, numbers, losses, place, year); the same battle always looks the same.
import { RNG } from '../core/rng.js';
import { yearOf, needsArticle } from '../sim/core.js';
import { BIOMES } from '../world/biomes.js';
import { fmtInt } from '../core/util.js';
import { esc, link } from './dom.js';

const ARMS = [
  { inf: 'spearmen', rng: 'slingers', horse: 'chariots' },
  { inf: 'heavy infantry', rng: 'archers', horse: 'cavalry' },
  { inf: 'spearmen', rng: 'archers', horse: 'mounted warriors' },
  { inf: 'men-at-arms', rng: 'crossbowmen', horse: 'knights' },
  { inf: 'pikemen', rng: 'arquebusiers', horse: 'cavalry', guns: 'cannon' },
  { inf: 'line infantry', rng: 'skirmishers', horse: 'hussars', guns: 'artillery' },
  { inf: 'riflemen', rng: 'sharpshooters', horse: 'cavalry', guns: 'artillery' },
  { inf: 'infantry', rng: 'machine-gunners', horse: 'tanks', guns: 'artillery', air: 'aircraft' },
  { inf: 'infantry', rng: 'anti-tank teams', horse: 'armour', guns: 'artillery', air: 'aircraft' },
  { inf: 'infantry', rng: 'missile teams', horse: 'armour', guns: 'artillery', air: 'drones' },
  { inf: 'infantry', rng: 'missile teams', horse: 'armour', guns: 'artillery', air: 'drones' },
];
const GROUND = { grassland: '#d9dfb0', steppe: '#e5ddaa', desert: '#ecdcae', colddesert: '#e2dcc4', tundra: '#e6ebe4', ice: '#eef2f4', taiga: '#cdd8b4', forest: '#cfdcae', wetforest: '#c8d8ae', jungle: '#c3d4a0', mountain: '#d9d1be', alpine: '#e4e2dc', wetland: '#cddcc0', mediterranean: '#e2dbb0', savanna: '#e6d9a0', dryforest: '#d6d8a4' };

const theN = (n) => (n ? `${needsArticle(n.name) ? 'the ' : ''}${n.name}` : 'an unknown host');
const rgb = (c) => `rgb(${c.join(',')})`;

function sideOf(st, b, win) {
  const att = b.winner === 'att' ? win : !win;
  const nat = st.nations[win ? b.wNat : b.lNat];
  const gen = st.people[win ? b.wGen : b.lGen];
  return { att, nat, gen, n: att ? b.attN : b.defN, loss: att ? b.attLoss : b.defLoss, color: nat ? nat.color : win ? [70, 90, 150] : [150, 70, 60] };
}

function chooseTactic(rng, era, env, W, L) {
  const ratio = W.n / Math.max(1, L.n);
  const opts = [];
  const add = (k, w) => opts.push([k, w]);
  if (era >= 7) { add('breakthrough', 3); add('air', 2); }
  if (ratio < 0.75) add('envelopment', 3);
  if (ratio > 1.8) add('overwhelm', 3);
  if (env.river) add('river', 3);
  if (env.hills) add('hill', 3);
  if (env.forest && !W.att) add('ambush', 3);
  if (era < 7 && !env.forest) add('flank', 3);
  if (env.steppe && era < 6) add('feint', 3);
  add('centre', 2);
  if (era < 7) add('flank', 1);
  let t = rng.next() * opts.reduce((s, o) => s + o[1], 0);
  for (const [k, w] of opts) { t -= w; if (t <= 0) return k; }
  return 'centre';
}

/** the plan as SVG, and the account as HTML */
export function battlePlan(app, war, b) {
  const st = app.sim.state;
  const wp = app.world.provinces[b.prov];
  const pr = st.provinces[b.prov];
  const year = yearOf(b.t);
  const stat = st.history.stats.find((x) => x.y === year);
  const era = Math.max(0, Math.min(ARMS.length - 1, stat ? stat.era || 0 : 0));
  const arms = ARMS[era];
  const key = (wp && BIOMES[wp.mainBiome] || {}).key || 'grassland';
  const env = {
    river: !!(wp && wp.river > 0), hills: !!(wp && (wp.mountainFrac > 0.2 || key === 'mountain' || key === 'alpine')),
    forest: !!(wp && (wp.forestFrac > 0.3 || /forest|taiga|jungle/.test(key))), steppe: key === 'steppe' || key === 'savanna' || key === 'desert',
    coast: !!(wp && wp.coastal),
  };
  const rng = new RNG(`battle:${war.id}:${b.t}:${b.prov}:${b.name}`);
  const W = sideOf(st, b, true), L = sideOf(st, b, false);
  const tactic = chooseTactic(rng, era, env, W, L);
  const VW = 640, VH = 400;
  let s = `<svg class="bp" viewBox="0 0 ${VW} ${VH}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Plan of ${esc(b.name)}">`;
  s += `<defs><marker id="bpA" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"/></marker>
    <pattern id="bpHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="rgba(90,70,40,.18)" stroke-width="2"/></pattern></defs>`;
  s += `<rect width="${VW}" height="${VH}" fill="${GROUND[key] || '#d9dfb0'}"/>`;
  // the ground
  if (env.coast) s += `<path d="M0,0 H${VW} V34 ${Array.from({ length: 17 }, (_, i) => `Q${VW - i * 40 - 20},${i % 2 ? 26 : 44} ${VW - (i + 1) * 40},34`).join(' ')} Z" fill="#9cc0dc"/><text class="bp-l" x="14" y="22" fill="#2f5f86">the sea</text>`;
  const hillAt = (cx, cy) => { let h = ''; for (let k = 0; k < 4; k++) h += `<ellipse cx="${cx}" cy="${cy}" rx="${110 - k * 24}" ry="${70 - k * 15}" fill="${k === 0 ? 'url(#bpHatch)' : 'none'}" stroke="rgba(120,96,60,.45)" stroke-width="1.3"/>`; return h; };
  // the winner holds the high ground in a "hill" battle; otherwise hills lie to one side
  const wx = W.att ? 190 : 450, lx = W.att ? 450 : 190;
  if (tactic === 'hill') s += hillAt(wx, 205);
  else if (env.hills) s += hillAt(rng.chance(0.5) ? 90 : 550, rng.chance(0.5) ? 90 : 330);
  const trees = (cx, cy, r, n) => { let t = ''; for (let k = 0; k < n; k++) { const a = rng.range(0, Math.PI * 2), d = Math.sqrt(rng.next()) * r; t += `<circle cx="${(cx + Math.cos(a) * d).toFixed(1)}" cy="${(cy + Math.sin(a) * d * 0.7).toFixed(1)}" r="${rng.range(5, 9).toFixed(1)}" fill="#8fae74" stroke="#6f8f58" stroke-width=".8"/>`; } return t; };
  const ambushY = rng.chance(0.5) ? 80 : 320;
  if (tactic === 'ambush') s += trees(wx, ambushY, 70, 40);
  if (env.forest) s += trees(rng.chance(0.5) ? 70 : 570, rng.range(90, 310), 55, 22);
  if (env.river || tactic === 'river') s += `<path d="M335,0 C300,80 360,140 322,200 C290,260 352,320 318,400" fill="none" stroke="#6f9cc4" stroke-width="12" stroke-linecap="round"/><path d="M335,0 C300,80 360,140 322,200 C290,260 352,320 318,400" fill="none" stroke="#9cc0dc" stroke-width="4"/>`;
  // the armies
  const blocks = (n) => Math.max(3, Math.min(7, Math.round(Math.log2(Math.max(1000, n) / 1000)) + 3));
  const unit = (x, y, kind, color, broken) => {
    const r = `<rect x="${x - 19}" y="${y - 12}" width="38" height="24" fill="${color}" fill-opacity="${broken ? 0.35 : 0.9}" stroke="#2b2118" stroke-width="1.6"${broken ? ' stroke-dasharray="4 3"' : ''}/>`;
    const mark = {
      inf: `<path d="M${x - 19},${y - 12} L${x + 19},${y + 12} M${x + 19},${y - 12} L${x - 19},${y + 12}" stroke="#2b2118" stroke-width="1.2"/>`,
      horse: era >= 7 ? `<ellipse cx="${x}" cy="${y}" rx="12" ry="6" fill="none" stroke="#2b2118" stroke-width="1.4"/>` : `<path d="M${x - 19},${y + 12} L${x + 19},${y - 12}" stroke="#2b2118" stroke-width="1.4"/>`,
      rng: `<path d="M${x - 6},${y - 8} Q${x + 8},${y} ${x - 6},${y + 8}" fill="none" stroke="#2b2118" stroke-width="1.4"/>`,
      guns: `<circle cx="${x}" cy="${y}" r="4" fill="#2b2118"/>`,
      air: `<path d="M${x - 10},${y + 5} L${x},${y - 7} L${x + 10},${y + 5}" fill="none" stroke="#2b2118" stroke-width="1.6"/>`,
    }[kind] || '';
    return r + mark;
  };
  const drawArmy = (side, x, win) => {
    const n = blocks(side.n);
    const color = rgb(side.color);
    const dir = side.att ? 1 : -1;
    const broken = !win;
    let g = '';
    const top = 200 - ((n - 1) * 44) / 2;
    for (let k = 0; k < n; k++) {
      const y = top + k * 44;
      const kind = (k === 0 || k === n - 1) && n >= 4 ? 'horse' : 'inf';
      const off = broken && tactic !== 'river' ? rng.range(-14, 14) : 0;
      g += unit(x + off, y + (broken ? rng.range(-6, 6) : 0), kind, color, broken && k % 2 === 0);
    }
    // missile troops or guns behind the line
    const back = x - dir * 58;
    g += unit(back, 178, arms.guns && era >= 4 ? 'guns' : 'rng', color, false);
    if (n >= 5) g += unit(back, 222, arms.air && win ? 'air' : 'rng', color, false);
    return g;
  };
  s += drawArmy(L, lx, false) + drawArmy(W, wx, true);
  // the decisive move
  const wc = rgb(W.color);
  const arrow = (d, color, dash) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" marker-end="url(#bpA)" opacity=".9"${dash ? ' stroke-dasharray="10 7"' : ''}/><path d="${d}" fill="none" stroke="#2b2118" stroke-width="1" opacity=".35"/>`;
  const dir = W.att ? 1 : -1;
  const near = wx + dir * 40, far = lx + dir * 30;
  const top = 200 - ((blocks(W.n) - 1) * 44) / 2, bot = 200 + ((blocks(W.n) - 1) * 44) / 2;
  if (tactic === 'flank') {
    const yy = rng.chance(0.5) ? top : bot, out = yy < 200 ? -1 : 1;
    s += arrow(`M${near},${yy} C${(wx + lx) / 2},${yy + out * 90} ${far + dir * 70},${yy + out * 70} ${far + dir * 40},${200 + out * 20}`, wc);
  } else if (tactic === 'feint') {
    s += `<path d="M${wx - dir * 10},200 L${wx - dir * 40},200" fill="none" stroke="${wc}" stroke-width="4" stroke-dasharray="6 5" marker-end="url(#bpA)"/>`;
    for (const [yy, out] of [[top, -1], [bot, 1]]) s += arrow(`M${near},${yy} C${(wx + lx) / 2},${yy + out * 70} ${(wx + lx) / 2 + dir * 40},${200 + out * 70} ${(wx + lx) / 2 + dir * 30},${200 + out * 18}`, wc);
  } else if (tactic === 'envelopment') {
    s += arrow(`M${near},${top} C${(wx + lx) / 2},${top - 80} ${far + dir * 80},${top - 40} ${far + dir * 45},${185}`, wc);
    s += arrow(`M${near},${bot} C${(wx + lx) / 2},${bot + 80} ${far + dir * 80},${bot + 40} ${far + dir * 45},${215}`, wc);
  } else if (tactic === 'ambush') {
    s += arrow(`M${wx},${ambushY} C${wx},${(ambushY + 200) / 2} ${(wx + lx) / 2},${200} ${lx - dir * 30},${ambushY < 200 ? 175 : 225}`, wc);
  } else if (tactic === 'river') {
    // the loser tries to cross under fire and is thrown back
    const lc = rgb(L.color);
    for (const y of [150, 250]) s += arrow(`M${lx - dir * 30},${y} L${(wx + lx) / 2 + dir * 22},${y}`, lc, true);
    s += arrow(`M${near},200 L${(wx + lx) / 2 + dir * 10},200`, wc);
  } else if (tactic === 'breakthrough') {
    s += arrow(`M${near},200 L${lx + dir * 60},200`, wc);
    s += arrow(`M${lx + dir * 40},200 C${lx + dir * 90},200 ${lx + dir * 110},150 ${lx + dir * 120},110`, wc);
    s += arrow(`M${lx + dir * 40},200 C${lx + dir * 90},200 ${lx + dir * 110},250 ${lx + dir * 120},290`, wc);
  } else if (tactic === 'air') {
    for (const y of [140, 200, 260]) s += `<path d="M${wx - dir * 40},${y - 60} Q${(wx + lx) / 2},${y - 110} ${lx},${y}" fill="none" stroke="${wc}" stroke-width="2.5" stroke-dasharray="3 6" marker-end="url(#bpA)"/>`;
    s += arrow(`M${near},200 L${lx - dir * 30},200`, wc);
  } else if (tactic === 'overwhelm') {
    for (const y of [150, 200, 250]) s += arrow(`M${near},${y} L${lx - dir * 28},${y}`, wc);
  } else { // centre, hill
    s += arrow(`M${near},200 L${lx - dir * 28},200`, wc);
  }
  // the flight of the beaten
  const lc = rgb(L.color);
  s += `<path d="M${lx + dir * 30},200 L${lx + dir * 120},${rng.range(150, 250).toFixed(0)}" fill="none" stroke="${lc}" stroke-width="4" stroke-dasharray="6 6" marker-end="url(#bpA)" opacity=".85"/>`;
  // labels
  const label = (side, x) => `<text class="bp-l" x="${x}" y="${VH - 34}" text-anchor="middle">${esc(side.nat ? side.nat.name : '?')}</text><text class="bp-s" x="${x}" y="${VH - 18}" text-anchor="middle">${fmtInt(side.n)} ${side.gen ? `under ${esc(side.gen.name)}` : 'soldiers'}</text>`;
  s += label(W, wx) + label(L, lx);
  s += `<text class="bp-t" x="14" y="${env.coast ? 60 : 26}">${esc(pr ? pr.name : '')}</text>`;
  s += `<g transform="translate(${VW - 30},${env.coast ? 70 : 34})"><path d="M0,-16 L6,6 L0,2 L-6,6 Z" fill="#2b2118"/><text class="bp-s" x="0" y="20" text-anchor="middle">N</text></g>`;
  s += '</svg>';
  // the account
  const wn = theN(W.nat), ln = theN(L.nat);
  const wg = W.gen ? link('p', W.gen.id, W.gen.name) : null, lg = L.gen ? link('p', L.gen.id, L.gen.name) : null;
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const lines = [];
  const ground = env.river ? `on both banks of the river by ${esc(pr ? pr.name : 'the town')}` : env.hills ? `among the hills of ${esc(pr ? pr.name : 'the province')}` : env.forest ? `in the forests of ${esc(pr ? pr.name : 'the province')}` : `on the open ground outside ${esc(pr ? pr.name : 'the town')}`;
  lines.push(`${cap(esc(W.att ? wn : ln))} came seeking battle, and ${esc(W.att ? ln : wn)} stood to meet them ${ground}: ${fmtInt(b.attN)} against ${fmtInt(b.defN)}, ${arms.inf}${arms.rng ? `, ${arms.rng}` : ''} and ${arms.horse}${arms.guns && era >= 4 ? `, with ${arms.guns}` : ''}.`);
  const H = arms.horse, I = arms.inf;
  const move = {
    flank: `While the two lines struggled, ${wg || `the commander of ${esc(wn)}`} sent the ${H} wide around the enemy flank and fell on their rear.`,
    feint: `${wg ? cap(wg) : `The commander of ${esc(wn)}`} had the centre fall back as if beaten; when the enemy rushed after it, the ${H} closed in from both sides.`,
    envelopment: `Though outnumbered, ${wg || 'the smaller army'} let the centre bend and give ground, then closed both wings around the enemy until they could barely raise their arms.`,
    ambush: `${wg ? cap(wg) : 'The defenders'} had hidden part of the army in the woods; it burst out on the enemy's flank as they marched past.`,
    river: `The army of ${esc(ln)} tried to force the crossing under a hail of ${arms.rng || 'missiles'} and was thrown back into the water.`,
    hill: `${wg ? cap(wg) : 'The winners'} held the high ground; the enemy's ${I} charged uphill again and again and broke against it.`,
    breakthrough: `${wg ? cap(wg) : 'The winners'} massed their ${H} at one point of the line, broke through and fanned out behind it.`,
    air: `${cap(arms.air || 'aircraft')} struck the enemy's columns and guns before the ground forces even met, and the ${I} advanced over what was left.`,
    overwhelm: `There were simply too many of them: the lines of ${esc(wn)} rolled forward and the enemy could not hold.`,
    centre: `After hours of slaughter the ${I} of ${esc(wn)} broke the enemy centre${arms.guns && era >= 4 ? `, opened up by the ${arms.guns}` : ''}.`,
  }[tactic];
  lines.push(move);
  lines.push(`${cap(esc(ln))} fled${lg ? `, ${lg} with them` : ''}, leaving ${fmtInt(L.loss)} dead or captured; the victors lost ${fmtInt(W.loss)}.`);
  return { svg: s, account: lines.join(' '), tactic, year };
}

export function openBattle(app, warId, idx) {
  const st = app.sim.state;
  const war = st.wars[warId];
  const b = war && war.battles[idx];
  if (!b) return;
  const plan = battlePlan(app, war, b);
  if (app.achieve) app.achieve('battle');
  app.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">${esc(b.name)}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 8px">Year ${fmtInt(plan.year)} · ${link('w', war.id, war.name)}</p>
    <div class="bp-wrap">${plan.svg}</div>
    <p class="bp-account">${plan.account}</p>
    <p class="muted" style="font-size:12px;margin:4px 0 0">A plan drawn from the chronicles; the land is that of ${link('v', b.prov, st.provinces[b.prov] ? st.provinces[b.prov].name : 'the province')}. ☒ foot · ⧄ horse or armour · ◉ guns · ) missile troops. Dashed: broken or in flight.</p>`);
  const card = document.getElementById('overlay-card');
  card.style.width = 'min(760px, 100%)';
  card.onclick = (e) => {
    if (e.target.closest('[data-close-overlay]')) { app.hideOverlay(); return; }
    const l = e.target.closest('[data-k][data-id]');
    if (l) { e.preventDefault(); app.hideOverlay(); app.navigate(l.dataset.k, +l.dataset.id); }
  };
}
