// The spread of an epidemic: every province the sickness reached, shaded by when it arrived —
// darkest where it struck first — over the realms of the day, with its origin marked, the realms
// listed in the order it reached them, and a replay that shows the contagion advancing month by
// month, newly stricken provinces outlined as the front moves on.
import { rasterizeTerrain } from './map/raster.js';
import { ownersAt } from '../sim/history.js';
import { yearOf, TICKS_PER_YEAR } from '../sim/core.js';
import { fmtInt } from '../core/util.js';
import { esc, link } from './dom.js';

// one hue, dark (first struck) to light (last struck)
const RAMP = [[0, [90, 11, 22]], [0.33, [147, 32, 42]], [0.66, [204, 75, 60]], [1, [233, 154, 134]]];
const UNKNOWN = [168, 96, 88];
const INK = '#2a2016';

function ramp(f) {
  for (let i = 1; i < RAMP.length; i++) {
    if (f <= RAMP[i][0]) {
      const [a, ca] = RAMP[i - 1], [b, cb] = RAMP[i];
      const k = (f - a) / (b - a || 1);
      return [ca[0] + (cb[0] - ca[0]) * k, ca[1] + (cb[1] - ca[1]) * k, ca[2] + (cb[2] - ca[2]) * k];
    }
  }
  return RAMP[RAMP.length - 1][1];
}
const css = (c) => `rgb(${c.map((v) => Math.round(v)).join(',')})`;

/** months after the outbreak began that each province was first reached: -2 never, -1 unknown */
export function arrivals(d, P) {
  const a = new Int32Array(P).fill(-2);
  if (d.hit) {
    for (let p = 0; p < P; p++) if (d.hit[p]) a[p] = d.hit[p] >= 2 ? d.hit[p] - 2 : -1;
  } else if (d.footprint) {
    d.footprint.forEach((p, i) => { a[p] = d.arrive && d.arrive[i] != null ? d.arrive[i] : -1; });
  }
  if (a[d.origin] < 0) a[d.origin] = a[d.origin] === -1 ? -1 : 0;
  return a;
}

function regionOf(world, provs) {
  const { px, py } = world.mesh;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of provs) for (const c of world.provinces[p].cells) { if (px[c] < x0) x0 = px[c]; if (px[c] > x1) x1 = px[c]; if (py[c] < y0) y0 = py[c]; if (py[c] > y1) y1 = py[c]; }
  if (!isFinite(x0) || (x1 - x0) * (y1 - y0) > world.W * world.H * 0.6) return { x0: 0, y0: 0, x1: world.W, y1: world.H };
  const pad = Math.max(40, Math.max(x1 - x0, y1 - y0) * 0.08);
  return { x0: Math.max(0, x0 - pad), y0: Math.max(0, y0 - pad), x1: Math.min(world.W, x1 + pad), y1: Math.min(world.H, y1 + pad) };
}

export function openPlagueMap(app, did) {
  const st = app.sim.state, world = app.world;
  const d = st.diseases[did];
  if (!d || !app.map || !app.map.rd) return;
  const P = st.provinces.length;
  const arr = arrivals(d, P);
  const reached = [];
  for (let p = 0; p < P; p++) if (arr[p] !== -2) reached.push(p);
  const timed = reached.some((p) => arr[p] > 0);
  const span = Math.max(1, ...reached.map((p) => arr[p]));
  const yS = yearOf(d.start), yNow = yearOf(st.tick);
  // the realms as they stood when it broke out (a year's changes are recorded under the next year)
  const own0 = yS + 1 >= yNow ? st.provinces.map((p) => p.owner) : ownersAt(st, yS + 1) || st.provinces.map((p) => p.owner);

  const box = regionOf(world, reached);
  // narrower canvases on phones, so that names stay legible once the map is scaled to fit
  const W = Math.min(760, Math.max(440, Math.round((window.innerWidth || 800) * 1.25)));
  const H = Math.round(Math.max(300, Math.min(600, (W * (box.y1 - box.y0)) / (box.x1 - box.x0))));
  const ar = W / H, br = (box.x1 - box.x0) / (box.y1 - box.y0);
  if (br > ar) { const h = (box.x1 - box.x0) / ar, cy = (box.y0 + box.y1) / 2; box.y0 = cy - h / 2; box.y1 = cy + h / 2; } else { const ww = (box.y1 - box.y0) * ar, cx = (box.x0 + box.x1) / 2; box.x0 = cx - ww / 2; box.x1 = cx + ww / 2; }
  const cvs = document.createElement('canvas');
  cvs.width = W; cvs.height = H;
  cvs.className = 'campaign';
  const g = cvs.getContext('2d');
  const R = rasterizeTerrain(world, app.map.rd, box.x0, box.y0, box.x1, box.y1, W, H, (a, b) => g.createImageData(a, b));
  const base = R.image;
  for (let q = 0; q < base.data.length; q += 4) {
    const l = base.data[q] * 0.3 + base.data[q + 1] * 0.59 + base.data[q + 2] * 0.11;
    base.data[q] = l * 0.4 + 236 * 0.6; base.data[q + 1] = l * 0.4 + 228 * 0.6; base.data[q + 2] = l * 0.4 + 206 * 0.6;
  }
  const provOf = new Int32Array(W * H);
  for (let p = 0; p < W * H; p++) { const c = R.cellId[p]; provOf[p] = c >= 0 && world.isLand[c] ? world.cellProv[c] : -1; }
  const toX = (x) => ((x - box.x0) / (box.x1 - box.x0)) * W, toY = (y) => ((y - box.y0) / (box.y1 - box.y0)) * H;
  const colOf = reached.reduce((m, p) => m.set(p, arr[p] < 0 ? UNKNOWN : ramp(timed ? arr[p] / span : 0)), new Map());

  // names of the larger realms of the day, placed on their most central province
  const realmProvs = new Map();
  for (let p = 0; p < P; p++) { const o = own0[p]; if (o >= 0) { if (!realmProvs.has(o)) realmProvs.set(o, []); realmProvs.get(o).push(p); } }
  const origin = world.provinces[d.origin];
  const oX = toX(origin.cx), oY = toY(origin.cy);
  const otxt = `Began in ${st.provinces[d.origin].name}`;
  g.font = '600 12px system-ui, sans-serif';
  const oRight = oX > W - 140, ow = g.measureText(otxt).width;
  // the origin's marker and caption are placed first; realm names keep clear of them
  const labels = [{ x0: oRight ? oX - ow - 14 : oX - 9, x1: oRight ? oX + 9 : oX + ow + 14, y0: oY - 10, y1: oY + 10 }];
  for (const [o, ps] of [...realmProvs].sort((a, b) => b[1].length - a[1].length)) {
    const n = st.nations[o];
    if (!n || ps.length < 5) continue;
    let sx = 0, sy = 0;
    for (const p of ps) { sx += world.provinces[p].cx; sy += world.provinces[p].cy; }
    sx /= ps.length; sy /= ps.length;
    let best = ps[0], bd = Infinity;
    for (const p of ps) { const wp = world.provinces[p]; const dd = (wp.cx - sx) ** 2 + (wp.cy - sy) ** 2; if (dd < bd) { bd = dd; best = p; } }
    const X = toX(world.provinces[best].cx), Y = toY(world.provinces[best].cy);
    if (X < 20 || X > W - 20 || Y < 36 || Y > H - 10) continue;
    const px = Math.min(14, 10 + ps.length / 12);
    g.font = `italic 600 ${px}px Georgia, serif`;
    const tw = g.measureText(n.name).width;
    const bx = { x0: X - tw / 2 - 3, x1: X + tw / 2 + 3, y0: Y - px, y1: Y + 4 };
    if (labels.some((l) => !(bx.x1 < l.x0 || bx.x0 > l.x1 || bx.y1 < l.y0 || bx.y0 > l.y1))) continue;
    labels.push({ ...bx, X, Y, px, text: n.name });
    if (labels.length >= 14) break;
  }
  const img = g.createImageData(W, H);
  let shown = -1;
  // live: outline the advancing front (provinces reached in the last few months)
  function draw(m, live = false) {
    shown = m;
    const dd = img.data, b0 = base.data;
    let count = 0;
    for (const p of reached) if (arr[p] <= m) count++;
    const front = (q2) => live && q2 >= 0 && arr[q2] >= 0 && arr[q2] <= m && m - arr[q2] < 4;
    for (let p = 0, q = 0; p < W * H; p++, q += 4) {
      let r = b0[q], gg = b0[q + 1], bb = b0[q + 2];
      const pv = provOf[p];
      if (pv >= 0) {
        const a = arr[pv];
        const struck = a !== -2 && a <= m;
        if (struck) {
          const c = colOf.get(pv);
          r = r * 0.22 + c[0] * 0.78; gg = gg * 0.22 + c[1] * 0.78; bb = bb * 0.22 + c[2] * 0.78;
        }
        const x = p % W;
        const right = x < W - 1 ? provOf[p + 1] : pv, down = p + W < W * H ? provOf[p + W] : pv;
        const edgeR = right >= 0 && right !== pv, edgeD = down >= 0 && down !== pv;
        if (edgeR || edgeD) {
          if (front(pv) || (edgeR && front(right)) || (edgeD && front(down))) { r = 40; gg = 6; bb = 10; }
          else {
            const realm = (edgeR && own0[right] !== own0[pv]) || (edgeD && own0[down] !== own0[pv]);
            const k = realm ? 0.5 : 0.14;
            r *= 1 - k; gg *= 1 - k; bb *= 1 - k;
          }
        }
      }
      dd[q] = r; dd[q + 1] = gg; dd[q + 2] = bb; dd[q + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (const l of labels) {
      if (!l.text) continue;
      g.font = `italic 600 ${l.px}px Georgia, serif`;
      g.lineWidth = 3; g.strokeStyle = 'rgba(250,245,232,0.85)'; g.strokeText(l.text, l.X, l.Y);
      g.fillStyle = INK; g.fillText(l.text, l.X, l.Y);
    }
    // where it began
    g.beginPath(); g.arc(oX, oY, 7, 0, Math.PI * 2);
    g.fillStyle = INK; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
    g.beginPath(); g.arc(oX, oY, 2.2, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
    g.font = '600 12px system-ui, sans-serif'; g.textAlign = oRight ? 'right' : 'left'; g.textBaseline = 'middle';
    const ox = oRight ? oX - 12 : oX + 12;
    g.lineWidth = 3; g.strokeStyle = 'rgba(250,245,232,0.9)'; g.strokeText(otxt, ox, oY);
    g.fillStyle = INK; g.fillText(otxt, ox, oY);
    // the date and the toll so far
    const y = yearOf(d.start + Math.max(0, m));
    const lbl = `Year ${fmtInt(y)} · ${count} province${count === 1 ? '' : 's'} stricken`;
    g.font = '600 15px Georgia, serif'; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillStyle = 'rgba(250,245,232,0.9)'; g.fillRect(8, 8, g.measureText(lbl).width + 16, 24);
    g.fillStyle = INK; g.fillText(lbl, 16, 12);
    return count;
  }

  // the realms in the order it reached them
  const firstIn = new Map();
  for (const p of [...reached].sort((a, b) => arr[a] - arr[b])) {
    const o = own0[p];
    if (o < 0 || !st.nations[o]) continue;
    if (!firstIn.has(o)) firstIn.set(o, { o, m: arr[p], p, hit: 0 });
    firstIn.get(o).hit++;
  }
  const order = [...firstIn.values()];
  const when = (e) => (e.p === d.origin ? 'where it began, at' : e.m < 0 ? 'reached at an unknown date, at' : e.m < TICKS_PER_YEAR ? `reached ${e.m === 0 ? 'at once' : `after ${e.m} month${e.m === 1 ? '' : 's'}`}, at` : `reached in Year ${fmtInt(yearOf(d.start + e.m))}, at`);
  const list = order.slice(0, 18).map((e) => {
    const n = st.nations[e.o];
    const of = (realmProvs.get(e.o) || []).length;
    return `<li><span class="pm-dot" style="background:${css(colOf.get(e.p))}"></span>${link('n', n.id, n.name)} <span class="muted">— ${when(e)} ${esc(st.provinces[e.p].name)}; ${e.hit} of its ${of} province${of === 1 ? '' : 's'} stricken</span></li>`;
  }).join('');
  const yEnd = yearOf(d.start + span);
  const intro = reached.length <= 1
    ? `${esc(d.name)} never spread beyond ${esc(st.provinces[d.origin].name)}.`
    : !timed
    ? `The chronicles record where ${esc(d.name)} struck, but not when each place fell sick.`
    : `Each stricken province is shaded by when the sickness reached it, darkest where it came first. It spread from ${esc(st.provinces[d.origin].name)} to ${reached.length} province${reached.length === 1 ? '' : 's'} ${span < TICKS_PER_YEAR ? `within ${span} month${span === 1 ? '' : 's'}` : `in ${Math.max(1, Math.round(span / TICKS_PER_YEAR))} year${Math.round(span / TICKS_PER_YEAR) === 1 ? '' : 's'}`}${d.active ? ', and it is still spreading' : ''}.`;
  app.showOverlay(`<div class="sg-head"><h1 style="font-size:20px">The spread of ${esc(d.name)}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 6px">${intro}${d.partial ? ' Only the first provinces it reached are still remembered.' : ''} Realm borders are as they stood in Year ${fmtInt(yS)}.</p>
    ${timed ? `<div class="pm-legend"><span>Year ${fmtInt(yS)}</span><i style="background:linear-gradient(90deg,${RAMP.map(([f, c]) => `${css(c)} ${f * 100}%`).join(',')})"></i><span>Year ${fmtInt(yEnd)}</span><span class="muted">when it arrived</span></div>` : ''}
    <div class="cp-wrap"></div>
    ${timed ? `<div class="cp-ctl"><button class="btn small primary" data-pmplay>▶ Replay the outbreak</button><input type="range" class="cp-range" min="0" max="${span}" value="${span}" aria-label="Month of the outbreak"></div>` : ''}
    ${order.length ? `<h3 style="margin:10px 0 4px;font-size:15px">Realms in the order it reached them</h3><ul class="list pm-list">${list}</ul>${order.length > 18 ? `<p class="muted">…and ${order.length - 18} more.</p>` : ''}` : ''}`);
  const card = document.getElementById('overlay-card');
  card.style.width = 'min(820px, 100%)';
  card.querySelector('.cp-wrap').appendChild(cvs);
  draw(span);
  const range = card.querySelector('.cp-range'), playBtn = card.querySelector('[data-pmplay]');
  let raf = 0;
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; if (playBtn) playBtn.textContent = '▶ Replay the outbreak'; };
  const play = () => {
    stop();
    const per = Math.max(1, (span + 1) / 11); // the whole outbreak in about eleven seconds
    let t = 0, prev = performance.now();
    playBtn.textContent = '■ Stop';
    draw(0);
    const step = (ts) => {
      if (!document.body.contains(cvs)) { raf = 0; return; }
      t = Math.min(span, t + ((ts - prev) / 1000) * per);
      prev = ts;
      const m = Math.floor(t);
      if (m !== shown) { range.value = String(m); draw(m, true); }
      if (t >= span) { stop(); draw(span); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  if (range) range.oninput = () => { stop(); draw(+range.value, +range.value < span); };
  card.onclick = (ev) => {
    if (ev.target.closest('[data-close-overlay]')) { stop(); app.hideOverlay(); return; }
    if (ev.target.closest('[data-pmplay]')) { if (raf) stop(); else play(); return; }
    const a = ev.target.closest('a.lk');
    if (a) { ev.preventDefault(); stop(); app.hideOverlay(); app.navigate(a.dataset.k, +a.dataset.id); }
  };
  app.achieve('plaguemap');
}
