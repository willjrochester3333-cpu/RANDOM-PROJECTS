// Their map of the world: the known world as a people's own map-makers would draw it. In the early
// ages it is a round mappa mundi, centred on the holy city of their faith (or their capital), with
// East at the top: their own lands drawn large, distant shores squeezed towards the encircling
// Ocean, and sea-serpents and marvels where knowledge runs out. From the Renaissance it becomes a sea
// chart with compass roses and rhumb lines, true to shape but still limited to what they know.
// Foreign realms carry the names this people gives them, said with its own sounds.
import { knownProvinces } from '../sim/peoples.js';
import { yearOf, needsArticle } from '../sim/core.js';
import { ERAS } from '../sim/data.js';
import { RNG } from '../core/rng.js';
import { fmtInt } from '../core/util.js';
import { esc, downloadBlob } from './dom.js';
import { exonym } from './exonyms.js';
import { BIOME } from '../world/biomes.js';

const SERIF = 'Georgia, "Times New Roman", serif';
const INK = '#5a3b22';

function realmOf(st, c) {
  let best = null;
  for (const n of Object.values(st.nations)) if (n.alive && n.culture === c.id && (!best || n.provs.length > best.provs.length)) best = n;
  if (best) return best;
  const m = new Map();
  for (const p of st.provinces) if (p.culture === c.id && p.owner >= 0) m.set(p.owner, (m.get(p.owner) || 0) + p.pop);
  const top = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? st.nations[top[0]] : null;
}

function mainFaith(st, c) {
  const m = new Map();
  for (const p of st.provinces) if (p.culture === c.id && p.religion >= 0) m.set(p.religion, (m.get(p.religion) || 0) + p.pop);
  const top = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? st.religions[top[0]] : null;
}

const MARVELS = [
  'Here live men with the heads of dogs', 'Here the sea boils', 'Beyond this, nothing', 'The land of the giants',
  'Here the sun burns black', 'Islands of gold, it is said', 'Here are serpents as long as rivers', 'Men without heads dwell here',
  'The mountain of the winds', 'Here the dead are said to walk', 'Sea of darkness', 'The edge of the world',
];

export function drawMappa(app, c, size = 900) {
  const st = app.sim.state, world = app.world, mesh = world.mesh;
  const realm = realmOf(st, c);
  const era = realm ? realm.era : app.sim.worldEra;
  const style = era <= 3 ? 'round' : era <= 5 ? 'chart' : 'atlas';
  const round = style === 'round';
  // what they know
  let known;
  if (realm) known = knownProvinces(app.sim, realm);
  else {
    known = new Uint8Array(world.provinces.length);
    for (const p of st.provinces) if (p.culture === c.id) { known[p.id] = 1; for (const nb of world.provinces[p.id].nbrs) known[nb] = 1; }
  }
  if (era >= 6 && !realm) known.fill(1);
  // the centre: the holy city of their faith if they know it, else their capital
  const faith = mainFaith(st, c);
  let centreProv = faith && faith.holy != null && known[faith.holy] ? faith.holy : realm ? realm.capital : -1;
  if (centreProv < 0) { const p = st.provinces.find((q) => q.culture === c.id); centreProv = p ? p.id : 0; }
  const cx0 = world.provinces[centreProv].cx, cy0 = world.provinces[centreProv].cy;
  // the extent of the known world
  const cells = [];
  let dmax = 1, minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
  for (let i = 0; i < mesh.n; i++) {
    if (!world.isLand[i]) continue;
    const pv = world.cellProv[i];
    if (pv < 0 || !known[pv]) continue;
    const x = mesh.px[i], y = mesh.py[i];
    cells.push(i);
    dmax = Math.max(dmax, Math.hypot(x - cx0, y - cy0));
    minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y);
  }
  const S = size, C = S / 2;
  const R = round ? S * 0.41 : 0;
  const A = 2.4;
  const f = (d) => (R * (1 - Math.exp((-A * d) / dmax))) / (1 - Math.exp(-A));
  let project, SH = S;
  if (round) {
    project = (x, y) => {
      const dx = x - cx0, dy = y - cy0, d = Math.hypot(dx, dy) || 1e-6;
      const r = f(d);
      // East at the top: (east, south) -> (up, right)
      return [C + (dy / d) * r, C - (dx / d) * r];
    };
  } else {
    const pad = 70;
    const sc = Math.min((S - 2 * pad) / Math.max(1, maxx - minx), (S - 2 * pad - 40) / Math.max(1, maxy - miny));
    SH = Math.round(Math.min(S, Math.max(S * 0.6, (maxy - miny) * sc + 2 * pad + 40)));
    const ox = (S - (maxx - minx) * sc) / 2, oy = (SH - (maxy - miny) * sc) / 2 + 10;
    project = (x, y) => [ox + (x - minx) * sc, oy + (y - miny) * sc];
  }
  const cvs = document.createElement('canvas');
  cvs.width = S; cvs.height = SH;
  const g = cvs.getContext('2d');
  const rng = new RNG(`mappa:${world.seed}:${c.id}:${Math.floor(yearOf(st.tick) / 50)}`);
  // parchment
  g.fillStyle = '#efe0bb';
  g.fillRect(0, 0, S, SH);
  const vg = g.createRadialGradient(C, SH / 2, S * 0.25, C, SH / 2, S * 0.75);
  vg.addColorStop(0, 'rgba(255,248,225,0)');
  vg.addColorStop(1, 'rgba(120,80,30,0.35)');
  g.fillStyle = vg;
  g.fillRect(0, 0, S, SH);
  if (round) {
    // the encircling Ocean
    g.beginPath(); g.arc(C, C, R + 30, 0, Math.PI * 2); g.fillStyle = '#9fb3a6'; g.fill();
    g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
    g.strokeStyle = 'rgba(60,80,70,0.55)'; g.lineWidth = 1;
    for (let k = 0; k < 90; k++) {
      const a = (k / 90) * Math.PI * 2, rr = R + 15 + (k % 2 ? 6 : -6);
      g.beginPath(); g.arc(C + Math.cos(a) * rr, C + Math.sin(a) * rr, 5, a + 0.6, a + 2.4); g.stroke();
    }
    g.beginPath(); g.arc(C, C, R, 0, Math.PI * 2); g.fillStyle = '#d7dcc2'; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = INK; g.stroke();
  } else if (style === 'atlas') {
    g.fillStyle = '#f4f1e6';
    g.fillRect(0, 0, S, SH);
    g.fillStyle = '#cfe0e6';
    g.fillRect(40, 40, S - 80, SH - 80);
    g.lineWidth = 2; g.strokeStyle = '#33424a'; g.strokeRect(40, 40, S - 80, SH - 80);
    g.lineWidth = 0.6; g.strokeStyle = 'rgba(40,70,90,0.35)';
    const step = (S - 80) / 8;
    for (let t = 40 + step; t < S - 41; t += step) { g.beginPath(); g.moveTo(t, 40); g.lineTo(t, SH - 40); g.stroke(); }
    for (let t = 40 + step; t < SH - 41; t += step) { g.beginPath(); g.moveTo(40, t); g.lineTo(S - 40, t); g.stroke(); }
  } else {
    g.fillStyle = '#e6dcbc';
    g.fillRect(40, 40, S - 80, SH - 80);
    g.lineWidth = 2; g.strokeStyle = INK; g.strokeRect(40, 40, S - 80, SH - 80);
    // rhumb lines from two compass roses
    const roses = [[S * 0.3, SH * 0.35], [S * 0.72, SH * 0.66]];
    g.save(); g.beginPath(); g.rect(40, 40, S - 80, SH - 80); g.clip();
    for (const [rx, ry] of roses) for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      g.strokeStyle = k % 4 === 0 ? 'rgba(150,40,30,0.35)' : k % 2 ? 'rgba(40,90,60,0.22)' : 'rgba(60,60,60,0.25)';
      g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx + Math.cos(a) * S * 1.5, ry + Math.sin(a) * S * 1.5); g.stroke();
    }
    g.restore();
  }
  // land: an inked shore, then the land wash, their own lands tinted
  const spacing = mesh.spacing || Math.sqrt((world.W * world.H) / mesh.n);
  const pos = new Float32Array(cells.length * 3);
  cells.forEach((i, k) => {
    const x = mesh.px[i], y = mesh.py[i];
    const [X, Y] = project(x, y);
    const [X2, Y2] = project(x + spacing * 0.5, y + spacing * 0.5);
    pos[k * 3] = X; pos[k * 3 + 1] = Y; pos[k * 3 + 2] = Math.max(0.8, Math.hypot(X2 - X, Y2 - Y) * 1.3);
  });
  const atlas = style === 'atlas';
  g.fillStyle = atlas ? '#33424a' : INK;
  for (let k = 0; k < cells.length; k++) { g.beginPath(); g.arc(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2] + (atlas ? 0.9 : 1.3), 0, Math.PI * 2); g.fill(); }
  const tint = (n) => {
    const col = n && n.color;
    if (!col) return '#eee9da';
    const [r, gg, b] = Array.isArray(col) ? col : [200, 200, 190];
    const m = (v) => Math.round(v * 0.45 + 245 * 0.55);
    return `rgb(${m(r)},${m(gg)},${m(b)})`;
  };
  for (let k = 0; k < cells.length; k++) {
    const pv = world.cellProv[cells[k]];
    const pr = st.provinces[pv];
    if (atlas) g.fillStyle = pr && pr.owner >= 0 ? tint(st.nations[pr.owner]) : '#eee9da';
    else g.fillStyle = pr && pr.culture === c.id ? '#e9c98d' : '#f3e6c6';
    g.beginPath(); g.arc(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2], 0, Math.PI * 2); g.fill();
  }
  // mountains and forests, drawn as little hills and trees
  const biome = world.biome;
  const FOREST = new Set([BIOME.forest, BIOME.taiga, BIOME.jungle, BIOME.wetforest, BIOME.dryforest]);
  const MOUNT = new Set([BIOME.mountain, BIOME.alpine]);
  const glyphs = [];
  for (let k = 0; k < cells.length; k++) {
    const b = biome[cells[k]];
    if (!MOUNT.has(b) && (atlas || !FOREST.has(b))) continue;
    const X = pos[k * 3], Y = pos[k * 3 + 1];
    if (glyphs.some(([x, y]) => Math.abs(x - X) < 11 && Math.abs(y - Y) < 9)) continue;
    glyphs.push([X, Y, MOUNT.has(b)]);
  }
  for (const [X, Y, m] of glyphs) {
    if (m) {
      g.fillStyle = atlas ? 'rgba(120,110,95,0.35)' : '#d9c49a'; g.strokeStyle = atlas ? 'rgba(70,70,60,0.6)' : 'rgba(90,60,35,0.9)'; g.lineWidth = atlas ? 0.8 : 1.1;
      g.beginPath(); g.moveTo(X - 6, Y + 4); g.lineTo(X - 1, Y - 6); g.lineTo(X + 1.5, Y - 2); g.lineTo(X + 3, Y - 4); g.lineTo(X + 7, Y + 4); g.closePath(); g.fill(); g.stroke();
    } else {
      g.strokeStyle = 'rgba(70,90,50,0.85)'; g.fillStyle = 'rgba(110,135,80,0.75)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(X, Y + 4); g.lineTo(X, Y + 1); g.stroke();
      g.beginPath(); g.arc(X, Y - 1.5, 3, 0, Math.PI * 2); g.fill(); g.stroke();
    }
  }
  // places and realms
  const boxes = [];
  const free = (x, y, w, h) => !boxes.some((b) => x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1]);
  const label = (txt, x, y0, px, style = 'italic', col = INK, force = false, alts = [0]) => {
    g.font = `${style} ${px}px ${SERIF}`;
    const w = g.measureText(txt).width;
    const bx = x - w / 2;
    const y = force ? y0 : alts.map((d) => y0 + d).find((yy) => free(bx - 2, yy - px - 2, w + 4, px + 6));
    if (y === undefined) return false;
    const by = y - px;
    boxes.push([bx - 2, by - 2, w + 4, px + 6]);
    g.fillStyle = atlas ? 'rgba(250,248,240,0.7)' : 'rgba(243,230,198,0.55)';
    g.fillText(txt, x - w / 2 + 0.8, y + 0.8);
    g.fillStyle = col;
    g.fillText(txt, x - w / 2, y);
    return true;
  };
  const nameFor = (n) => (n.culture === c.id ? n.root || n.name : exonym(c, n.root || n.name));
  // the holy city or capital at the centre (a printed atlas marks the capital instead)
  if (atlas && realm && realm.capital >= 0) centreProv = realm.capital;
  const [hx, hy] = project(world.provinces[centreProv].cx, world.provinces[centreProv].cy);
  g.fillStyle = '#9b3b2a'; g.strokeStyle = INK; g.lineWidth = 1.2;
  if (atlas) {
    g.beginPath(); g.arc(hx, hy, 7, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#7a2418'; g.lineWidth = 2; g.stroke();
    g.beginPath(); g.arc(hx, hy, 3, 0, Math.PI * 2); g.fillStyle = '#7a2418'; g.fill();
  } else {
    g.beginPath(); g.moveTo(hx - 9, hy + 6); g.lineTo(hx - 9, hy - 2); g.lineTo(hx, hy - 11); g.lineTo(hx + 9, hy - 2); g.lineTo(hx + 9, hy + 6); g.closePath(); g.fill(); g.stroke();
  }
  const centreName = st.provinces[centreProv].name;
  label(st.provinces[centreProv].culture === c.id ? centreName.toUpperCase() : exonym(c, centreName).toUpperCase(), hx, hy + 24, 15, 'bold', '#7a2418', true);
  boxes.push([hx - 12, hy - 14, 24, 22]);
  const realms = Object.values(st.nations).filter((n) => n.alive && known[n.capital]).sort((a, b) => (b.culture === c.id) - (a.culture === c.id) || b.provs.length - a.provs.length);
  for (const n of realms.slice(0, 40)) {
    const [x, y] = project(world.provinces[n.capital].cx, world.provinces[n.capital].cy);
    const px = Math.max(11, Math.min(22, 9 + Math.sqrt(n.provs.length) * 2.2));
    const txt = atlas ? nameFor(n).toUpperCase() : nameFor(n);
    const fpx = atlas ? Math.max(10, px * 0.8) : px;
    if (label(txt, x, y - 6, fpx, n.culture === c.id ? 'bold italic' : atlas ? '' : 'italic', n.culture === c.id ? '#6b2a12' : atlas ? '#22313a' : INK, false, [0, -12, fpx + 14, -24])) {
      g.fillStyle = atlas ? '#22313a' : INK; g.beginPath(); g.arc(x, y, 2.6, 0, Math.PI * 2); g.fill();
    }
  }
  // the edges of knowledge: marvels, serpents and ships
  const empty = (x, y, r) => {
    for (let k = 0; k < cells.length; k += 2) if (Math.abs(pos[k * 3] - x) < r && Math.abs(pos[k * 3 + 1] - y) < r) return false;
    return true;
  };
  const spots = [];
  const allKnown = cells.length >= world.landCount * 0.98;
  for (let t = 0; t < 400 && spots.length < (atlas ? 0 : 9); t++) {
    let x, y;
    if (round) { const a = rng.next() * Math.PI * 2, r = R * rng.range(0.55, 0.92); x = C + Math.cos(a) * r; y = C + Math.sin(a) * r; } else { x = rng.range(90, S - 90); y = rng.range(100, SH - 90); }
    if (!empty(x, y, 46) || spots.some(([a, b]) => Math.hypot(a - x, b - y) < 120)) continue;
    spots.push([x, y]);
  }
  const marvels = MARVELS.slice();
  rng.shuffle(marvels);
  spots.forEach(([x, y], k) => {
    if (k % 3 === 0 && era <= 4) serpent(g, x, y, rng);
    else if (k % 3 !== 2) ship(g, x, y, rng);
    else if (round) label(marvels.pop(), x, y, 12, 'italic', '#6b4a2b');
    else if (!allKnown) label('Unknown lands', x, y, 12, 'italic', '#6b4a2b');
    else ship(g, x, y, rng);
  });
  // title
  g.font = `bold 22px ${SERIF}`;
  const title = atlas ? 'The World' : `The world as the ${c.name} know it`;
  const sub = atlas ? `Printed for the ${c.name} · Year ${fmtInt(yearOf(st.tick))} · ${ERAS[era].name}` : `Year ${fmtInt(yearOf(st.tick))} · ${ERAS[era].name}${round ? ' · East is at the top' : ''}`;
  g.font = `italic 13px ${SERIF}`;
  const sw = g.measureText(sub).width;
  g.font = `bold 22px ${SERIF}`;
  const tw = Math.max(g.measureText(title).width, sw, 200);
  const ty = round ? S - 26 : 30;
  g.fillStyle = atlas ? 'rgba(250,248,240,0.95)' : 'rgba(239,224,187,0.92)';
  g.fillRect(C - tw / 2 - 14, ty - 26, tw + 28, 44);
  g.strokeStyle = INK; g.lineWidth = 1.2; g.strokeRect(C - tw / 2 - 14, ty - 26, tw + 28, 44);
  g.fillStyle = INK; g.textAlign = 'center';
  g.fillText(title, C, ty - 4);
  g.font = `italic 13px ${SERIF}`;
  g.fillText(sub, C, ty + 13);
  g.textAlign = 'left';
  if (style === 'chart') rose(g, S - 110, SH - 110);
  if (atlas) {
    g.save(); g.translate(S - 80, SH - 90);
    g.fillStyle = '#22313a'; g.beginPath(); g.moveTo(0, -26); g.lineTo(9, 10); g.lineTo(0, 4); g.lineTo(-9, 10); g.closePath(); g.fill();
    g.font = `bold 14px ${SERIF}`; g.textAlign = 'center'; g.fillText('N', 0, -32); g.textAlign = 'left';
    g.restore();
  }
  return { canvas: cvs, round, style, era, known: cells.length };
}

function serpent(g, x, y, rng) {
  g.save();
  g.translate(x, y);
  g.rotate(rng.range(-0.4, 0.4));
  g.strokeStyle = '#3d5a4a'; g.fillStyle = '#6f927e'; g.lineWidth = 1.4;
  for (let k = 0; k < 3; k++) {
    const bx = -36 + k * 24;
    g.beginPath(); g.moveTo(bx, 6); g.quadraticCurveTo(bx + 10, -14, bx + 20, 6); g.lineTo(bx + 16, 6); g.quadraticCurveTo(bx + 10, -6, bx + 4, 6); g.closePath(); g.fill(); g.stroke();
  }
  g.beginPath(); g.ellipse(40, -2, 9, 6, -0.3, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(43, -4, 1.6, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(60,80,70,0.6)'; g.lineWidth = 1;
  for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(-48 + k * 22, 10); g.quadraticCurveTo(-42 + k * 22, 6, -36 + k * 22, 10); g.stroke(); }
  g.restore();
}

function ship(g, x, y, rng) {
  g.save();
  g.translate(x, y);
  g.scale(rng.chance(0.5) ? 1 : -1, 1);
  g.strokeStyle = INK; g.lineWidth = 1.3; g.fillStyle = '#8a5a35';
  g.beginPath(); g.moveTo(-20, 0); g.lineTo(20, 0); g.lineTo(14, 9); g.lineTo(-14, 9); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -28); g.stroke();
  g.fillStyle = '#f4ead2';
  g.beginPath(); g.moveTo(1, -26); g.quadraticCurveTo(16, -16, 1, -4); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(60,80,70,0.6)'; g.lineWidth = 1;
  for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(-24 + k * 16, 13); g.quadraticCurveTo(-18 + k * 16, 9, -12 + k * 16, 13); g.stroke(); }
  g.restore();
}

function rose(g, x, y) {
  g.save();
  g.translate(x, y);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 - Math.PI / 2, L = k % 2 ? 26 : 44;
    g.fillStyle = k % 2 ? '#c8a24a' : k === 0 ? '#9b3b2a' : INK;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a - 0.2) * L * 0.35, Math.sin(a - 0.2) * L * 0.35); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.lineTo(Math.cos(a + 0.2) * L * 0.35, Math.sin(a + 0.2) * L * 0.35); g.closePath(); g.fill();
  }
  g.fillStyle = INK; g.font = `bold 13px ${SERIF}`; g.textAlign = 'center'; g.fillText('N', 0, -48); g.textAlign = 'left';
  g.restore();
}

export function openMappa(app, cid) {
  const st = app.sim.state;
  const c = st.cultures[cid];
  if (!c) return;
  let res;
  try { res = drawMappa(app, c); } catch (e) { console.error(e); return; }
  app.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">Their map of the world</h1><div><button class="btn small" data-mappa-save>Save image</button> <button class="btn small" data-close-overlay>Close</button></div></div>
    <p class="muted" style="margin:0 0 8px">${res.style === 'atlas' ? `The world as the ${esc(c.name)} print it — surveyed coast to coast and coloured by realm` : `The known world as the ${esc(c.name)} draw it${res.round ? ' — round, centred on their holy city or capital, their own lands drawn large and the far shores squeezed against the encircling Ocean' : ' — a sea chart, true to shape, but only as far as their knowledge reaches'}`}. Foreign realms carry the names the ${esc(c.name)} give them. Tap the map to enlarge it.</p>
    <div class="mappa-wrap"></div>`);
  const wrap = document.querySelector('#overlay-card .mappa-wrap');
  res.canvas.className = 'mappa';
  wrap.appendChild(res.canvas);
  const el = document.getElementById('overlay-card');
  el.style.width = 'min(860px, 100%)';
  el.onclick = (e) => {
    if (e.target.closest('[data-close-overlay]')) app.hideOverlay();
    else if (e.target === res.canvas) {
      const r = res.canvas.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
      if (wrap.classList.toggle('zoom')) { wrap.scrollLeft = fx * res.canvas.offsetWidth - wrap.clientWidth / 2; wrap.scrollTop = fy * res.canvas.offsetHeight - wrap.clientHeight / 2; }
    }
    else if (e.target.closest('[data-mappa-save]')) res.canvas.toBlob((b) => { if (b) downloadBlob(b, `${c.name.replace(/[^A-Za-z0-9]+/g, '-')}-map-of-the-world.png`); });
  };
  app.achieve('mappa');
}
