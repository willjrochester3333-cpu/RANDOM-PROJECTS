// An atlas page: the map as it is being viewed (any year, any map mode) engraved on a sheet of
// parchment, with a title cartouche, a compass rose, a legend of the great realms (or peoples or
// faiths) and a dedication to the greatest ruler of the age. Drawn at high resolution by borrowing
// the live map renderer for one frame, then offered as an image to save.
import { yearOf, needsArticle } from '../sim/core.js';
import { ERAS } from '../sim/data.js';
import { fmtInt, fmtPop } from '../core/util.js';
import { RNG } from '../core/rng.js';
import { downloadBlob, esc } from './dom.js';
import { periodAt } from './periods.js';
import { MAP_MODES } from './map/modes.js';

const SERIF = 'Georgia, "Times New Roman", serif';
const CAPS = 'Cinzel, "Trajan Pro", Georgia, serif';
const INK = '#3b2a1a';
const W = 3000, H = 2100;

const TITLES = {
  political: ['A NEW AND ACCURATE MAP OF', 'The Great Realms'],
  culture: ['A MAP OF THE PEOPLES OF', 'The Chief Peoples'],
  religion: ['A MAP OF THE FAITHS OF', 'The Great Faiths'],
  terrain: ['A MAP OF THE LANDS OF', null],
};

function parchment(g, seed) {
  g.fillStyle = '#eddcb8';
  g.fillRect(0, 0, W, H);
  // fibres and stains
  const rng = new RNG('parchment:' + seed);
  const tile = document.createElement('canvas');
  tile.width = tile.height = 256;
  const t = tile.getContext('2d');
  const img = t.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = rng.next();
    img.data[i] = 120; img.data[i + 1] = 84; img.data[i + 2] = 40;
    img.data[i + 3] = v < 0.5 ? 0 : Math.floor((v - 0.5) * 26);
  }
  t.putImageData(img, 0, 0);
  g.fillStyle = g.createPattern(tile, 'repeat');
  g.fillRect(0, 0, W, H);
  for (let k = 0; k < 14; k++) {
    const x = rng.range(0, W), y = rng.range(0, H), r = rng.range(80, 320);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(150,105,50,0.07)');
    gr.addColorStop(1, 'rgba(150,105,50,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
  v.addColorStop(0, 'rgba(110,70,25,0)');
  v.addColorStop(1, 'rgba(110,70,25,0.32)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
}

function frame(g, x, y, w, h) {
  g.strokeStyle = INK;
  g.lineWidth = 7;
  g.strokeRect(x - 26, y - 26, w + 52, h + 52);
  g.lineWidth = 2;
  g.strokeRect(x - 14, y - 14, w + 28, h + 28);
  // graduated band, as on old maps
  const band = 12;
  g.lineWidth = 2;
  g.strokeRect(x - band, y - band, w + band * 2, h + band * 2);
  g.strokeRect(x, y, w, h);
  g.fillStyle = INK;
  const seg = 48;
  for (let i = 0, sx = x; sx < x + w; sx += seg, i++) if (i % 2 === 0) { const sw = Math.min(seg, x + w - sx); g.fillRect(sx, y - band, sw, band); g.fillRect(sx, y + h, sw, band); }
  for (let i = 0, sy = y; sy < y + h; sy += seg, i++) if (i % 2 === 1) { const sh = Math.min(seg, y + h - sy); g.fillRect(x - band, sy, band, sh); g.fillRect(x + w, sy, band, sh); }
  // corner rosettes
  for (const [cx, cy] of [[x - 20, y - 20], [x + w + 20, y - 20], [x - 20, y + h + 20], [x + w + 20, y + h + 20]]) {
    g.beginPath(); g.arc(cx, cy, 16, 0, Math.PI * 2); g.fillStyle = '#eddcb8'; g.fill(); g.lineWidth = 3; g.stroke();
    g.beginPath(); g.arc(cx, cy, 6, 0, Math.PI * 2); g.fillStyle = INK; g.fill();
  }
}

function spaced(g, text, x, y, spacing) {
  const widths = [...text].map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (text.length - 1);
  let cx = x - total / 2;
  const align = g.textAlign;
  g.textAlign = 'left';
  [...text].forEach((ch, i) => { g.fillText(ch, cx, y); cx += widths[i] + spacing; });
  g.textAlign = align;
  return total;
}

function flourish(g, x, y, len, dir) {
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + dir * len, y); g.stroke();
  g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(x + dir * 20, y + 9); g.lineTo(x + dir * len * 0.8, y + 9); g.stroke();
  g.beginPath(); g.moveTo(x + dir * 20, y - 9); g.lineTo(x + dir * len * 0.8, y - 9); g.stroke();
  const ex = x + dir * (len + 14);
  g.beginPath(); g.moveTo(ex - 12, y); g.lineTo(ex, y - 8); g.lineTo(ex + 12, y); g.lineTo(ex, y + 8); g.closePath(); g.fillStyle = INK; g.fill();
}

function compass(g, cx, cy, r) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = 'rgba(237,220,184,0.85)';
  g.beginPath(); g.arc(0, 0, r * 0.82, 0, Math.PI * 2); g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath(); g.arc(0, 0, r * 0.82, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(0, 0, r * 0.74, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const r0 = r * (i % 4 === 0 ? 0.66 : 0.7);
    g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74); g.stroke();
  }
  const point = (a, len, wid) => {
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      g.lineTo(Math.cos(a + side * Math.PI / 2) * wid, Math.sin(a + side * Math.PI / 2) * wid);
      g.closePath();
      g.fillStyle = side < 0 ? INK : '#f4e8cc';
      g.fill();
      g.lineWidth = 1.5; g.strokeStyle = INK; g.stroke();
    }
  };
  for (let i = 0; i < 4; i++) point(Math.PI / 4 + (i * Math.PI) / 2, r * 0.6, r * 0.1);
  for (let i = 0; i < 4; i++) point(-Math.PI / 2 + (i * Math.PI) / 2, r, r * 0.15);
  g.beginPath(); g.arc(0, 0, r * 0.06, 0, Math.PI * 2); g.fillStyle = '#f4e8cc'; g.fill(); g.stroke();
  g.fillStyle = INK;
  g.font = `700 ${Math.round(r * 0.3)}px ${CAPS}`;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillText('N', 0, -r - r * 0.08);
  g.restore();
}

/** the rows of the legend: [{ name, color, note }] */
function legendRows(app, mode) {
  const st = app.sim.state;
  const hist = app.map.history;
  const n = st.provinces.length;
  const field = mode === 'culture' ? 'culture' : mode === 'religion' ? 'religion' : 'owner';
  const get = hist ? (p) => hist[field][p] : (p) => st.provinces[p][field];
  const count = new Map();
  const pop = new Map();
  for (let p = 0; p < n; p++) {
    const id = get(p);
    if (id == null || id < 0) continue;
    count.set(id, (count.get(id) || 0) + 1);
    if (!hist) pop.set(id, (pop.get(id) || 0) + st.provinces[p].pop);
  }
  const table = field === 'owner' ? st.nations : field === 'culture' ? st.cultures : st.religions;
  return [...count.entries()].filter(([id]) => table[id]).sort((a, b) => (hist ? b[1] - a[1] : (pop.get(b[0]) || 0) - (pop.get(a[0]) || 0)))
    .slice(0, 8).map(([id, c]) => {
      const e = table[id];
      return { name: field === 'culture' ? `The ${e.name}` : e.name, color: e.color, note: hist ? `${c} province${c === 1 ? '' : 's'}` : `${fmtPop(pop.get(id) || 0)} souls` };
    });
}

function legend(g, x, y, rows, title) {
  const lh = 46, pad = 26, w = 640;
  const h = pad * 2 + 54 + rows.length * lh;
  g.fillStyle = 'rgba(240,226,194,0.93)';
  g.fillRect(x, y, w, h);
  g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(x, y, w, h);
  g.lineWidth = 1.2; g.strokeRect(x + 8, y + 8, w - 16, h - 16);
  g.fillStyle = INK;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = `600 30px ${CAPS}`;
  spaced(g, title.toUpperCase(), x + w / 2, y + pad + 32, 4);
  g.textAlign = 'left';
  rows.forEach((r, i) => {
    const ry = y + pad + 54 + i * lh;
    g.fillStyle = `rgb(${r.color.join(',')})`;
    g.fillRect(x + pad + 6, ry + 8, 44, 28);
    g.strokeStyle = INK; g.lineWidth = 1.5; g.strokeRect(x + pad + 6, ry + 8, 44, 28);
    g.fillStyle = INK;
    g.font = `26px ${SERIF}`;
    let name = r.name;
    while (g.measureText(name).width > 360 && name.length > 4) name = name.slice(0, -2);
    if (name !== r.name) name = name.replace(/\s*\S?$/, '') + '…';
    g.fillText(name, x + pad + 66, ry + 31);
    g.font = `italic 22px ${SERIF}`;
    g.textAlign = 'right';
    g.fillText(r.note, x + w - pad - 6, ry + 31);
    g.textAlign = 'left';
  });
  return h;
}

/** draw the page; returns the canvas */
export function drawAtlasPage(app) {
  const st = app.sim.state;
  const map = app.map;
  const mode = map.mode;
  const year = app.history ? app.history.year : yearOf(st.tick);
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const g = out.getContext('2d');
  parchment(g, app.meta.seed + ':' + year);
  // the map
  const mx = 110, my = 330, mw = W - 2 * mx, mh = H - my - 170;
  const dpr = 2;
  const off = document.createElement('canvas');
  off.width = mw; off.height = mh;
  const save = { canvas: map.canvas, ctx: map.ctx, cssW: map.cssW, cssH: map.cssH, dpr: map.dpr, cam: { ...map.cam }, detail: map.detail, placed: map._placed };
  const { px, py, n } = app.world.mesh;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) if (app.world.isLand[i]) { if (px[i] < x0) x0 = px[i]; if (px[i] > x1) x1 = px[i]; if (py[i] < y0) y0 = py[i]; if (py[i] > y1) y1 = py[i]; }
  let bw = (x1 - x0) * 1.06 + 60, bh = (y1 - y0) * 1.06 + 60;
  const A = mw / mh;
  if (bw / bh > A) bh = bw / A; else bw = bh * A;
  const fx = (x0 + x1) / 2, fy = (y0 + y1) / 2;
  try {
    map.canvas = off; map.ctx = off.getContext('2d');
    map.cssW = mw / dpr; map.cssH = mh / dpr; map.dpr = dpr; map.detail = null;
    map.cam = { ...map.cam, x: fx, y: fy, zoom: Math.min(map.cssW / bw, map.cssH / bh) };
    if (map.overlayDirty) map._paintOverlay();
    if (map.vectorsDirty) map._buildVectors();
    map.draw(performance.now());
  } finally {
    map.canvas = save.canvas; map.ctx = save.ctx; map.cssW = save.cssW; map.cssH = save.cssH; map.dpr = save.dpr;
    map.cam = save.cam; map.detail = save.detail; map._placed = save.placed; map.dirty = true;
  }
  // age the colours a little, like hand-tinted copper plate
  g.drawImage(off, mx, my);
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = 'rgba(236,214,170,0.55)';
  g.fillRect(mx, my, mw, mh);
  g.restore();
  frame(g, mx, my, mw, mh);
  // title
  const mname = (MAP_MODES.find((m) => m.key === mode) || { name: mode }).name;
  const [kicker, legendTitle] = TITLES[mode] || [`A MAP OF ${mname.toUpperCase()} IN`, null];
  const world = st.worldName || app.meta.name || 'the World';
  g.fillStyle = INK;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = `600 34px ${CAPS}`;
  spaced(g, kicker, W / 2, 112, 9);
  g.font = `700 112px ${CAPS}`;
  const tw = spaced(g, world.toUpperCase(), W / 2, 228, 14);
  flourish(g, W / 2 - tw / 2 - 40, 192, 260, -1);
  flourish(g, W / 2 + tw / 2 + 40, 192, 260, 1);
  const s2 = st.history.stats.find((x) => x.y === year);
  const era = ERAS[s2 ? s2.era || 0 : 0] || ERAS[0];
  const per = periodAt(st, year);
  g.font = `italic 40px ${SERIF}`;
  const sameAge = per && per.name.toLowerCase().includes(era.name.toLowerCase());
  g.fillText(`as it stood in the Year ${fmtInt(year)}  ·  ${sameAge ? per.name : era.name + (per ? '  ·  ' + per.name : '')}`, W / 2, 290);
  // a coarse grid of where the land lies on the page, to set the compass and legend in open sea
  const GX = 90, GY = 60;
  const grid = new Uint8Array(GX * GY);
  for (let i = 0; i < n; i++) {
    if (!app.world.isLand[i]) continue;
    const gx = Math.floor(((px[i] - fx) / bw + 0.5) * GX), gy = Math.floor(((py[i] - fy) / bh + 0.5) * GY);
    if (gx >= 0 && gx < GX && gy >= 0 && gy < GY) grid[gy * GX + gx] = 1;
  }
  const taken = [];
  const landIn = (x, y, w, h) => {
    const a0 = Math.max(0, Math.floor(((x - mx) / mw) * GX)), a1 = Math.min(GX - 1, Math.floor(((x + w - mx) / mw) * GX));
    const b0 = Math.max(0, Math.floor(((y - my) / mh) * GY)), b1 = Math.min(GY - 1, Math.floor(((y + h - my) / mh) * GY));
    let land = 0;
    for (let gy = b0; gy <= b1; gy++) for (let gx = a0; gx <= a1; gx++) land += grid[gy * GX + gx];
    for (const t of taken) if (x < t.x + t.w && x + w > t.x && y < t.y + t.h && y + h > t.y) land += 1e6;
    return land;
  };
  const place = (w, h) => {
    let best = null;
    for (let y = my + 36; y + h <= my + mh - 36; y += 40) for (let x = mx + 36; x + w <= mx + mw - 36; x += 60) {
      // open sea first, then near the edge of the sheet
      const edge = Math.min(x - mx, mx + mw - x - w, (y - my) * 1.5, (my + mh - y - h) * 1.5);
      const score = landIn(x, y, w, h) * 1000 + edge;
      if (!best || score < best.score) best = { x, y, score };
    }
    taken.push({ x: best.x, y: best.y, w, h });
    return best;
  };
  const cp = place(400, 420);
  compass(g, cp.x + 200, cp.y + 230, 170);
  const rows = legendTitle ? legendRows(app, mode) : [];
  if (rows.length) {
    const lh = 26 * 2 + 54 + rows.length * 46;
    const lp = place(640, lh);
    legend(g, lp.x, lp.y, rows, legendTitle);
  }
  // dedication
  const big = app.sim.aliveNations ? (app.history ? null : app.sim.aliveNations().map((id) => st.nations[id]).sort((a, b) => b.pop - a.pop)[0]) : null;
  const ruler = big && st.people[big.ruler];
  g.font = `italic 30px ${SERIF}`;
  g.textAlign = 'left';
  g.fillStyle = INK;
  g.fillText(ruler ? `Humbly dedicated to ${ruler.name}${ruler.epithet ? ' ' + ruler.epithet : ''}, ruler of ${needsArticle(big.name) ? 'the ' : ''}${big.name}` : `Drawn from the records of the chroniclers`, mx - 20, H - 70);
  g.textAlign = 'right';
  g.fillText(`Living World  ·  ${app.meta.seed}`, mx + mw + 20, H - 70);
  return out;
}

/** draw, preview and offer to save */
export async function openAtlasPage(app) {
  if (app.achieve) app.achieve('atlas');
  const say = (text) => app.toast({ cat: 'world', text, loc: -1, t: 0 }, true);
  let canvas;
  try { canvas = drawAtlasPage(app); } catch (e) { console.error(e); say('The engravers could not finish the map.'); return; }
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
  if (!blob) { say('The engravers could not finish the map.'); return; }
  const st = app.sim.state;
  const year = app.history ? app.history.year : yearOf(st.tick);
  const safe = (app.meta.name || 'world').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  const filename = `${safe}-atlas-year-${year}.jpg`;
  const url = URL.createObjectURL(blob);
  app.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h1 style="font-size:20px">An atlas page</h1><span style="display:flex;gap:8px"><button class="btn small primary" data-atlas-save>Save image</button><button class="btn small" data-close-overlay>Close</button></span></div>
    <p class="muted" style="margin:0 0 8px">The map as you are viewing it now (Year ${fmtInt(year)}, ${esc((MAP_MODES.find((m) => m.key === app.map.mode) || { name: app.map.mode }).name.toLowerCase())} map), engraved at ${W}×${H} pixels. Change the year or the map mode and make another.</p>
    <img src="${url}" alt="Atlas page of Year ${fmtInt(year)}" style="width:100%;display:block;border-radius:6px;box-shadow:var(--shadow)">`);
  const card = document.getElementById('overlay-card');
  card.style.width = 'min(1300px, 100%)';
  card.onclick = async (e) => {
    if (e.target.closest('[data-close-overlay]')) { URL.revokeObjectURL(url); app.hideOverlay(); return; }
    if (e.target.closest('[data-atlas-save]')) {
      let dl = null;
      try { dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (err) { dl = null; }
      if (dl) {
        try { await dl.save({ filename, data: blob }); say(`Atlas page saved: ${filename}`); } catch (err) { say('The atlas page was not saved.'); }
      } else downloadBlob(blob, filename);
    }
  };
}
