// A campaign map of a war: the lands of the belligerents as they stood when it began, the
// attackers in red and the defenders in blue, every battle numbered in the order it was fought and
// coloured by the side that won it, the war goal flagged — and a replay that steps through the war
// month by month, the borders shifting as provinces change hands and each battle appearing in turn.
import { rasterizeTerrain } from './map/raster.js';
import { ownersAt } from '../sim/history.js';
import { yearOf, needsArticle } from '../sim/core.js';
import { fmtInt } from '../core/util.js';
import { esc, link } from './dom.js';
import { openBattle } from './battle.js';

const RED = [196, 40, 40], BLUE = [40, 92, 196];
const nm = (n) => `${needsArticle(n.name) ? 'the ' : ''}${n.name}`;

function regionOf(st, world, w, own0, ownEnd) {
  const sides = new Set([...w.att, ...w.def]);
  const provs = new Set();
  st.provinces.forEach((p, i) => { if (sides.has(own0[i]) || sides.has(ownEnd[i])) provs.add(i); });
  for (const b of w.battles) provs.add(b.prov);
  if (w.goal >= 0) provs.add(w.goal);
  const { px, py } = world.mesh;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of provs) for (const c of world.provinces[p].cells) { if (px[c] < x0) x0 = px[c]; if (px[c] > x1) x1 = px[c]; if (py[c] < y0) y0 = py[c]; if (py[c] > y1) y1 = py[c]; }
  if (!isFinite(x0)) { x0 = 0; y0 = 0; x1 = world.W; y1 = world.H; }
  const pad = Math.max(30, Math.max(x1 - x0, y1 - y0) * 0.07);
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(world.W, x1 + pad); y1 = Math.min(world.H, y1 + pad);
  return { x0, y0, x1, y1 };
}

export function openCampaign(app, wid) {
  const st = app.sim.state, world = app.world;
  const w = st.wars[wid];
  if (!w || !app.map || !app.map.rd) return;
  const yS = yearOf(w.start), yNow = yearOf(st.tick);
  const yE = w.end != null ? yearOf(w.end) : yNow;
  const cur = st.provinces.map((p) => p.owner);
  const ownCache = new Map();
  const ownersIn = (y) => {
    if (y >= yNow) return cur;
    if (!ownCache.has(y)) ownCache.set(y, ownersAt(st, y) || cur);
    return ownCache.get(y);
  };
  // changes made during a year are recorded under the next one, so a year is drawn as it ended
  const own0 = ownersIn(Math.min(yNow, yS + 1));
  const ownEnd = ownersIn(Math.min(yNow, yE + 1));
  const box = regionOf(st, world, w, own0, ownEnd);
  // canvas size: as wide as the overlay allows, shaped like the region
  // narrower canvases on phones, so that names stay legible once the map is scaled to fit
  const W = Math.min(760, Math.max(440, Math.round((window.innerWidth || 800) * 1.25)));
  const H = Math.round(Math.max(300, Math.min(640, (W * (box.y1 - box.y0)) / (box.x1 - box.x0))));
  // keep the world-units-per-pixel the same on both axes
  const ar = W / H, br = (box.x1 - box.x0) / (box.y1 - box.y0);
  if (br > ar) { const h = (box.x1 - box.x0) / ar, cy = (box.y0 + box.y1) / 2; box.y0 = cy - h / 2; box.y1 = cy + h / 2; } else { const ww = (box.y1 - box.y0) * ar, cx = (box.x0 + box.x1) / 2; box.x0 = cx - ww / 2; box.x1 = cx + ww / 2; }
  const cvs = document.createElement('canvas');
  cvs.width = W; cvs.height = H;
  cvs.className = 'campaign';
  const g = cvs.getContext('2d');
  const R = rasterizeTerrain(world, app.map.rd, box.x0, box.y0, box.x1, box.y1, W, H, (a, b) => g.createImageData(a, b));
  // the land, faded like an old campaign map
  const base = R.image;
  for (let q = 0; q < base.data.length; q += 4) {
    const l = (base.data[q] * 0.3 + base.data[q + 1] * 0.59 + base.data[q + 2] * 0.11);
    base.data[q] = l * 0.45 + 236 * 0.55; base.data[q + 1] = l * 0.45 + 226 * 0.55; base.data[q + 2] = l * 0.45 + 200 * 0.55;
  }
  const provOf = new Int32Array(W * H);
  for (let p = 0; p < W * H; p++) { const c = R.cellId[p]; provOf[p] = c >= 0 && world.isLand[c] ? world.cellProv[c] : -1; }
  const toX = (x) => ((x - box.x0) / (box.x1 - box.x0)) * W, toY = (y) => ((y - box.y0) / (box.y1 - box.y0)) * H;
  const sideOf = new Map();
  for (const id of w.att) sideOf.set(id, 'att');
  for (const id of w.def) sideOf.set(id, 'def');
  const battles = w.battles.map((b, i) => ({ ...b, i })).sort((a, b) => a.t - b.t);
  // battles at the same place are fanned out a little
  const at = new Map();
  for (const b of battles) {
    const k = at.get(b.prov) || 0;
    at.set(b.prov, k + 1);
    const wp = world.provinces[b.prov];
    const a = k * 2.4;
    b.x = toX(wp.cx) + (k ? Math.cos(a) * 10 * Math.sqrt(k) : 0);
    b.y = toY(wp.cy) + (k ? Math.sin(a) * 10 * Math.sqrt(k) : 0);
  }
  const img = g.createImageData(W, H);
  function draw(tick) {
    const y = Math.min(yearOf(tick), yE);
    const own = ownersIn(Math.min(yNow, y + 1));
    const d = img.data, b0 = base.data;
    for (let p = 0, q = 0; p < W * H; p++, q += 4) {
      let r = b0[q], gg = b0[q + 1], bb = b0[q + 2];
      const pv = provOf[p];
      if (pv >= 0) {
        const o = own[pv];
        const s = sideOf.get(o);
        if (s) {
          const col = s === 'att' ? RED : BLUE;
          const lead = o === w.attLeader || o === w.defLeader;
          const a = lead ? 0.5 : 0.32;
          r = r * (1 - a) + col[0] * a; gg = gg * (1 - a) + col[1] * a; bb = bb * (1 - a) + col[2] * a;
        }
        // borders: between provinces faint, between realms dark
        const x = p % W;
        const right = x < W - 1 ? provOf[p + 1] : pv, down = p + W < W * H ? provOf[p + W] : pv;
        if ((right >= 0 && right !== pv) || (down >= 0 && down !== pv)) {
          const realm = (right >= 0 && right !== pv && own[right] !== o) || (down >= 0 && down !== pv && own[down] !== o);
          const k = realm ? 0.55 : 0.18;
          r *= 1 - k; gg *= 1 - k; bb *= 1 - k;
        }
      }
      d[q] = r; d[q + 1] = gg; d[q + 2] = bb; d[q + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // the war goal
    if (w.goal >= 0) {
      const wp = world.provinces[w.goal];
      const X = toX(wp.cx), Y = toY(wp.cy);
      g.strokeStyle = '#2a2016'; g.lineWidth = 1.5; g.fillStyle = '#e2b33c';
      g.beginPath(); g.moveTo(X, Y + 2); g.lineTo(X, Y - 20); g.stroke();
      g.beginPath(); g.moveTo(X, Y - 20); g.lineTo(X + 13, Y - 15); g.lineTo(X, Y - 10); g.closePath(); g.fill(); g.stroke();
    }
    // battles fought so far, numbered
    let last = null;
    for (const b of battles) {
      if (b.t > tick) break;
      last = b;
    }
    for (const b of battles) {
      if (b.t > tick) break;
      const won = b.winner === 'att' ? RED : BLUE;
      g.beginPath(); g.arc(b.x, b.y, 8.5, 0, Math.PI * 2);
      g.fillStyle = `rgb(${won[0]},${won[1]},${won[2]})`; g.fill();
      g.lineWidth = 1.6; g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 10px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(battles.indexOf(b) + 1), b.x, b.y + 0.5);
    }
    if (last && tick - last.t < 18) {
      g.beginPath(); g.arc(last.x, last.y, 13 + ((tick - last.t) % 6), 0, Math.PI * 2);
      g.strokeStyle = 'rgba(42,32,22,0.7)'; g.lineWidth = 2; g.stroke();
      g.font = 'italic 600 14px Georgia, serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      const tx = Math.min(W - g.measureText(last.name).width - 6, last.x + 16), ty = Math.max(16, last.y - 12);
      g.lineWidth = 3; g.strokeStyle = 'rgba(250,245,232,0.9)'; g.strokeText(last.name, tx, ty);
      g.fillStyle = '#2a2016'; g.fillText(last.name, tx, ty);
    }
    // the year
    g.font = '600 15px Georgia, serif'; g.textAlign = 'left'; g.textBaseline = 'top';
    const lbl = `Year ${fmtInt(y)}`;
    g.fillStyle = 'rgba(250,245,232,0.88)'; g.fillRect(8, 8, g.measureText(lbl).width + 16, 24);
    g.fillStyle = '#2a2016'; g.fillText(lbl, 16, 12);
    return last;
  }
  const endTick = w.end != null ? w.end : st.tick;
  const side = (ids, lead, col) => ids.map((id) => st.nations[id]).filter(Boolean).map((n) => `<span class="cp-chip"><i style="background:${col}"></i>${link('n', n.id, n.name)}${n.id === lead ? ' <span class="muted">(leader)</span>' : ''}</span>`).join('');
  const res = w.end == null ? 'The war goes on.' : w.outcome === 'attacker' ? 'It ended in victory for the attackers.' : w.outcome === 'defender' ? 'It ended in victory for the defenders.' : 'It ended in stalemate.';
  const list = battles.map((b, k) => {
    const wn = b.wNat != null && st.nations[b.wNat] ? st.nations[b.wNat] : null;
    return `<li><a class="lk" href="#" data-cbattle="${b.i}"><b>${k + 1}. ${esc(b.name)}</b></a> <span class="muted">Year ${fmtInt(yearOf(b.t))}</span> — ${wn ? `${esc(nm(wn))} won` : 'a victory'}${b.wGen && st.people[b.wGen] ? ` under ${esc(st.people[b.wGen].name)}` : ''}; ${fmtInt((b.attLoss || 0) + (b.defLoss || 0))} fell</li>`;
  }).join('');
  app.showOverlay(`<div class="sg-head"><h1 style="font-size:20px">Campaign map: ${esc(w.name)}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 6px">Year ${fmtInt(yS)}${w.end != null ? `–${fmtInt(yE)}` : ' to today'}. ${res} Battles are numbered in the order they were fought and coloured by the side that won${w.goal >= 0 ? '; the gold flag marks the war goal' : ''}.</p>
    <div class="cp-sides"><div>${side(w.att, w.attLeader, 'rgb(196,40,40)')}</div><div>${side(w.def, w.defLeader, 'rgb(40,92,196)')}</div></div>
    <div class="cp-wrap"></div>
    <div class="cp-ctl"><button class="btn small primary" data-cplay>▶ Replay the war</button><input type="range" class="cp-range" min="${w.start}" max="${endTick}" value="${endTick}" aria-label="Month of the war"><span class="cp-now muted"></span></div>
    ${battles.length ? `<ul class="list cp-list">${list}</ul>` : '<p class="muted">No battles were fought.</p>'}`);
  const card = document.getElementById('overlay-card');
  card.style.width = 'min(820px, 100%)';
  card.querySelector('.cp-wrap').appendChild(cvs);
  const range = card.querySelector('.cp-range'), now = card.querySelector('.cp-now'), playBtn = card.querySelector('[data-cplay]');
  const show = (t) => {
    const last = draw(t);
    now.textContent = last && t - last.t < 18 ? `${last.name}, Year ${fmtInt(yearOf(last.t))}` : '';
  };
  show(endTick);
  let raf = 0;
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; playBtn.textContent = '▶ Replay the war'; };
  const play = () => {
    stop();
    const months = Math.max(1, endTick - w.start);
    const per = Math.max(1.5, months / 14); // the whole war in about fourteen seconds
    let t = w.start, prev = performance.now();
    playBtn.textContent = '■ Stop';
    const step = (ts) => {
      if (!document.body.contains(cvs)) { raf = 0; return; }
      t = Math.min(endTick, t + ((ts - prev) / 1000) * per);
      prev = ts;
      range.value = String(Math.round(t));
      show(Math.round(t));
      if (t >= endTick) { stop(); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  range.oninput = () => { stop(); show(+range.value); };
  card.onclick = (ev) => {
    if (ev.target.closest('[data-close-overlay]')) { stop(); app.hideOverlay(); return; }
    if (ev.target.closest('[data-cplay]')) { if (raf) stop(); else play(); return; }
    const cb = ev.target.closest('[data-cbattle]');
    if (cb) { ev.preventDefault(); stop(); openBattle(app, w.id, +cb.dataset.cbattle); return; }
    const a = ev.target.closest('a.lk');
    if (a) { ev.preventDefault(); stop(); app.hideOverlay(); app.navigate(a.dataset.k, +a.dataset.id); }
  };
  app.achieve('campaign');
}

/** link text for a war's side, used in the war view */
export function campaignButton(w) {
  return w.battles && w.battles.length ? `<button class="btn small" data-campaign="${w.id}">🗺 Campaign map</button>` : '';
}

