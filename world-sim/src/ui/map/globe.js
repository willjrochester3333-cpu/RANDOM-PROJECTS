// The world as a globe: an orthographic projection of the live map (whatever map mode is shown),
// lit from the upper left, with the lights of the great cities on the night side. Drag to turn
// it, scroll to zoom, click a land to open it. The flat map spans 360° of longitude and the
// world's own band of latitudes; the polar seas beyond are drawn as pack ice.
import { ERAS } from '../../sim/data.js';
import { yearOf } from '../../sim/core.js';

const ICE = [222, 233, 242];
const LIGHT = (() => { const v = [-0.5, 0.52, 0.69]; const l = Math.hypot(...v); return v.map((x) => x / l); })();

export class Globe {
  constructor(app) {
    this.app = app;
    this.map = app.map;
    this.world = app.world;
    this.rot = this._startRot();
    this.tilt = 0.38;
    this.zoom = 1;
    this.vel = 0;
    this.lastTouch = 0;
    this.open = false;
  }

  /** start with the busiest land facing the viewer */
  _startRot() {
    const sel = this.app.selected;
    let x = this.map.landCentre ? this.map.landCentre.x : this.world.W / 2;
    if (sel && sel.kind === 'v' && this.world.provinces[sel.id]) x = this.world.provinces[sel.id].sx;
    return -((x / this.world.W) * 2 * Math.PI - Math.PI);
  }

  show() {
    if (this.open) return;
    this.open = true;
    const el = document.createElement('div');
    el.className = 'globe-modal';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'The world as a globe');
    el.innerHTML = `<div class="globe-box"><canvas class="globe-canvas"></canvas>
      <div class="globe-cap"></div><div class="globe-hover" aria-live="polite"></div>
      <div class="globe-hint">Drag to turn · scroll to zoom · click a land to open it</div>
      <button class="globe-close" aria-label="Close" title="Close (Esc)">×</button></div>`;
    document.body.appendChild(el);
    this.el = el;
    this.canvas = el.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.hoverEl = el.querySelector('.globe-hover');
    el.querySelector('.globe-close').addEventListener('click', () => this.close());
    el.addEventListener('click', (e) => { if (e.target === el) this.close(); });
    this._onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.close(); } };
    window.addEventListener('keydown', this._onKey, true);
    this._onResize = () => this._resize();
    window.addEventListener('resize', this._onResize);
    this._bindPointer();
    this._resize();
    this._buildTexture();
    this._caption();
    const loop = (t) => { if (!this.open) return; this._tick(t); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }

  close() {
    if (!this.open) return;
    this.open = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this._onKey, true);
    window.removeEventListener('resize', this._onResize);
    this.el.remove();
    this.tex = null; this.table = null;
    if (this.onClose) this.onClose();
  }

  _resize() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const css = Math.max(220, Math.min(vw * 0.94, vh * 0.8, 760));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.min(900, Math.round(css * dpr));
    this.css = css; this.px = px;
    this.canvas.width = px; this.canvas.height = px;
    this.canvas.style.width = css + 'px'; this.canvas.style.height = css + 'px';
    this.img = this.ctx.createImageData(px, px);
    this.out = new Uint32Array(this.img.data.buffer);
    this.stars = this._starfield(px);
    this.starBuf = new Uint32Array(this.stars.getContext('2d').getImageData(0, 0, px, px).data.buffer);
    this.table = null;
  }

  _starfield(px) {
    const c = document.createElement('canvas');
    c.width = px; c.height = px;
    const cx = c.getContext('2d');
    const g = cx.createRadialGradient(px / 2, px / 2, px * 0.1, px / 2, px / 2, px * 0.75);
    g.addColorStop(0, '#0b1530'); g.addColorStop(1, '#03060f');
    cx.fillStyle = g; cx.fillRect(0, 0, px, px);
    let s = 12345;
    const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    for (let i = 0; i < px * 0.35; i++) {
      const a = 0.25 + rnd() * 0.75, r = rnd() < 0.08 ? 1.6 : 0.8;
      cx.fillStyle = `rgba(${220 + rnd() * 35 | 0},${220 + rnd() * 35 | 0},255,${a})`;
      cx.fillRect(rnd() * px, rnd() * px, r * px / 700, r * px / 700);
    }
    return c;
  }

  // ------------------------------------------------------------------ the map as a texture
  _buildTexture() {
    const m = this.map;
    const base = m.base;
    const tw = base.canvas.width, th = base.canvas.height;
    const c = document.createElement('canvas');
    c.width = tw; c.height = th;
    const cx = c.getContext('2d');
    cx.drawImage(base.canvas, 0, 0);
    if (m.mode !== 'terrain' || m.showSeasons) cx.drawImage(base.overlay, 0, 0);
    const s = tw / this.world.W;
    cx.setTransform(s, 0, 0, s, 0, 0);
    cx.lineJoin = 'round'; cx.lineCap = 'round';
    cx.strokeStyle = 'rgba(52,96,150,0.85)';
    if (m.riverPaths) for (let b = 1; b < 4; b++) { cx.lineWidth = [0.5, 1, 1.5, 2.2][b]; cx.stroke(m.riverPaths[b]); }
    if (m.nationBorderPath && m.mode !== 'terrain') { cx.strokeStyle = 'rgba(30,22,16,0.7)'; cx.lineWidth = 1.7; cx.stroke(m.nationBorderPath); }
    this.tex = new Uint32Array(cx.getImageData(0, 0, tw, th).data.buffer);
    this.tw = tw; this.th = th;
    this.cellId = base.raster.cellId;
    this.texAt = performance.now();
    this._buildLights();
  }

  _buildLights() {
    const sim = this.app.sim, st = sim.state, W = this.world;
    const era = sim.worldEra || 0;
    const lights = [];
    for (const pr of st.provinces) {
      const urban = pr.pop * pr.urb;
      if (urban < (era >= 6 ? 4e4 : 2.5e4)) continue;
      const wp = W.provinces[pr.id];
      const k = Math.min(1, Math.log10(urban / 1e4) / 2.6);
      lights.push({ x: wp.sx, y: wp.sy, k, r: 1 + k * 1.6 });
      if (era >= 6 && wp.cells.length > 4) {
        for (let j = 1; j <= Math.min(4, Math.floor(k * 6)); j++) {
          const c = wp.cells[(j * 7919) % wp.cells.length];
          lights.push({ x: W.mesh.px[c], y: W.mesh.py[c], k: k * 0.55, r: 0.9 });
        }
      }
    }
    this.lights = lights;
    this.lightCol = era >= 6 ? [255, 220, 150] : [255, 160, 70];
    this.lightGain = era >= 6 ? 1 : 0.45;
  }

  // ------------------------------------------------------------------ projection
  /** per-pixel lookup for the current tilt and size: texture column offset, row, light */
  _buildTable() {
    const px = this.px, R = px * 0.43 * this.zoom, c0 = px / 2;
    const ct = Math.cos(this.tilt), stt = Math.sin(this.tilt);
    const { latTop, latBottom } = this.world.climate;
    const tw = this.tw, th = this.th;
    const cap = px * px;
    if (!this.buf || this.buf.cap !== cap) this.buf = { cap, idx: new Int32Array(cap), u0: new Float32Array(cap), row: new Int32Array(cap), shade: new Uint16Array(cap), ice: new Uint8Array(cap) };
    const { idx, u0, row, shade, ice } = this.buf;
    let n = 0;
    const y0 = Math.max(0, Math.floor(c0 - R)), y1 = Math.min(px - 1, Math.ceil(c0 + R));
    for (let py = y0; py <= y1; py++) {
      const vy = (c0 - py - 0.5) / R;
      for (let pxx = Math.max(0, Math.floor(c0 - R)); pxx <= Math.min(px - 1, Math.ceil(c0 + R)); pxx++) {
        const vx = (pxx + 0.5 - c0) / R;
        const d2 = vx * vx + vy * vy;
        if (d2 >= 1) continue;
        const vz = Math.sqrt(1 - d2);
        const X = vx, Y = vy * ct + vz * stt, Z = -vy * stt + vz * ct;
        const lat = Math.asin(Math.max(-1, Math.min(1, Y))) * 180 / Math.PI;
        const lam = Math.atan2(X, Z);
        idx[n] = py * px + pxx;
        u0[n] = (lam / (2 * Math.PI)) * tw;
        let v = (latTop - lat) / (latTop - latBottom) * th;
        let ic = 0;
        if (v < 0) { ic = Math.min(1, -v / (th * 0.06)); v = 0; } else if (v > th - 1) { ic = Math.min(1, (v - th + 1) / (th * 0.06)); v = th - 1; }
        row[n] = (v | 0) * tw;
        ice[n] = ic ? Math.round(Math.pow(ic, 0.7) * 255) : 0;
        const dif = Math.max(0, vx * LIGHT[0] + vy * LIGHT[1] + vz * LIGHT[2]);
        const limb = 0.82 + 0.18 * vz;
        shade[n++] = Math.round((0.1 + 1.02 * Math.pow(dif, 0.85)) * limb * 256);
      }
    }
    this.table = { n, idx, u0, row, shade, ice, R, c0, tilt: this.tilt, zoom: this.zoom, at: performance.now() };
  }

  /** world point → view coords {x, y, z} (z > 0 faces the viewer) */
  _project(wx, wy) {
    const { latTop, latBottom } = this.world.climate;
    const lam = (wx / this.world.W) * 2 * Math.PI - Math.PI + this.rot;
    const phi = (latTop + (latBottom - latTop) * (wy / this.world.H)) * Math.PI / 180;
    const X = Math.cos(phi) * Math.sin(lam), Y = Math.sin(phi), Z = Math.cos(phi) * Math.cos(lam);
    const ct = Math.cos(this.tilt), st = Math.sin(this.tilt);
    return { x: X, y: Y * ct - Z * st, z: Y * st + Z * ct };
  }

  /** canvas pixel → province id (or -1) */
  _pick(cx, cy) {
    const t = this.table;
    if (!t) return -1;
    const vx = (cx - t.c0) / t.R, vy = (t.c0 - cy) / t.R;
    const d2 = vx * vx + vy * vy;
    if (d2 >= 1) return -1;
    const vz = Math.sqrt(1 - d2);
    const ct = Math.cos(this.tilt), stt = Math.sin(this.tilt);
    const X = vx, Y = vy * ct + vz * stt, Z = -vy * stt + vz * ct;
    const lat = Math.asin(Y) * 180 / Math.PI;
    let lon = Math.atan2(X, Z) - this.rot;
    lon -= Math.floor((lon + Math.PI) / (2 * Math.PI)) * 2 * Math.PI;
    const { latTop, latBottom } = this.world.climate;
    const v = Math.floor((latTop - lat) / (latTop - latBottom) * this.th);
    const u = Math.floor(((lon + Math.PI) / (2 * Math.PI)) * this.tw);
    if (v < 0 || v >= this.th || u < 0 || u >= this.tw) return -1;
    const cell = this.cellId[v * this.tw + u];
    if (cell < 0 || !this.world.isLand[cell]) return -1;
    return this.world.cellProv[cell];
  }

  // ------------------------------------------------------------------ drawing
  _tick(now) {
    if (document.hidden) return;
    if (now - this.texAt > 5000) { this._buildTexture(); this._caption(); }
    if (!this.dragging) {
      if (Math.abs(this.vel) > 1e-5) { this.rot += this.vel; this.vel *= 0.94; }
      else if (now - this.lastTouch > 2500) this.rot += 0.0018;
    }
    const t = this.table;
    if (!t || ((t.tilt !== this.tilt || t.zoom !== this.zoom) && (!this.dragging || now - t.at > 90))) this._buildTable();
    this._draw();
  }

  _draw() {
    const t = this.table, out = this.out, tex = this.tex, tw = this.tw;
    const ctx = this.ctx, px = this.px;
    out.set(this.starBuf);
    const off = ((Math.PI - this.rot) / (2 * Math.PI)) * tw;
    const { n, idx, u0, row, shade, ice } = t;
    for (let k = 0; k < n; k++) {
      let u = u0[k] + off;
      u -= Math.floor(u / tw) * tw;
      const c = tex[row[k] + (u | 0)];
      let r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255;
      const ic = ice[k];
      if (ic) { r += ((ICE[0] - r) * ic) >> 8; g += ((ICE[1] - g) * ic) >> 8; b += ((ICE[2] - b) * ic) >> 8; }
      const sh = shade[k];
      r = (r * sh) >> 8; g = (g * sh) >> 8; b = (b * sh + 6 * (256 - Math.min(256, sh))) >> 8;
      out[idx[k]] = 0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r);
    }
    ctx.putImageData(this.img, 0, 0);
    const R = t.R, c0 = t.c0;
    // city lights on the night side
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const [lr, lg, lb] = this.lightCol;
    const unit = px / 700;
    for (const L of this.lights) {
      const p = this._project(L.x, L.y);
      if (p.z <= 0.05) continue;
      const dif = p.x * LIGHT[0] + p.y * LIGHT[1] + p.z * LIGHT[2];
      const night = Math.max(0, Math.min(1, (0.22 - dif) / 0.22));
      if (night <= 0) continue;
      const a = night * L.k * this.lightGain * Math.min(1, p.z * 3);
      ctx.fillStyle = `rgba(${lr},${lg},${lb},${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(c0 + p.x * R, c0 - p.y * R, L.r * unit * Math.max(0.6, this.zoom), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // atmosphere
    let g = ctx.createRadialGradient(c0, c0, R * 0.86, c0, c0, R * 1.0);
    g.addColorStop(0, 'rgba(140,185,255,0)'); g.addColorStop(1, 'rgba(150,195,255,0.32)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c0, c0, R, 0, Math.PI * 2); ctx.fill();
    g = ctx.createRadialGradient(c0, c0, R * 0.985, c0, c0, R * 1.09);
    g.addColorStop(0, 'rgba(120,170,255,0.55)'); g.addColorStop(1, 'rgba(120,170,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c0, c0, R * 1.09, 0, Math.PI * 2); ctx.arc(c0, c0, R * 0.985, 0, Math.PI * 2, true); ctx.fill();
    this._drawLabels(R, c0, unit);
  }

  _drawLabels(R, c0, unit) {
    const m = this.map, st = this.app.sim.state;
    if (!m.labels || !m.showLabels) return;
    const ctx = this.ctx;
    const labels = m.labels.filter((l) => l.nid >= 0 && st.nations[l.nid]).sort((a, b) => b.cells - a.cells).slice(0, 24);
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const l of labels) {
      const p = this._project(l.x, l.y);
      if (p.z < 0.35) continue;
      const a = Math.min(1, (p.z - 0.35) / 0.3);
      const fs = Math.max(9, Math.min(17, 7 + Math.sqrt(l.cells) * 0.55)) * unit * Math.sqrt(this.zoom);
      ctx.font = `600 ${fs.toFixed(1)}px Georgia, 'Times New Roman', serif`;
      const x = c0 + p.x * R, y = c0 - p.y * R;
      const name = l.name.toUpperCase();
      ctx.lineWidth = 3 * unit; ctx.strokeStyle = `rgba(20,16,12,${0.55 * a})`;
      ctx.strokeText(name, x, y);
      ctx.fillStyle = `rgba(255,248,235,${0.92 * a})`;
      ctx.fillText(name, x, y);
    }
    ctx.restore();
  }

  _caption() {
    const sim = this.app.sim, st = sim.state;
    const y = this.app.history ? this.app.history.year : yearOf(st.tick);
    const era = ERAS[sim.worldEra] || ERAS[0];
    const cap = this.el && this.el.querySelector('.globe-cap');
    if (cap) cap.textContent = `${st.worldName || 'The world'} · Year ${y} · ${era.name}`;
  }

  // ------------------------------------------------------------------ input
  _bindPointer() {
    const cv = this.canvas;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (this.px / r.width), y: (e.clientY - r.top) * (this.px / r.height) }; };
    let start = null, last = null, moved = 0;
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      start = last = { ...pos(e), t: performance.now() };
      moved = 0; this.dragging = true; this.vel = 0; this.lastTouch = performance.now();
    });
    cv.addEventListener('pointermove', (e) => {
      const p = pos(e);
      if (this.dragging && last) {
        const R = this.table ? this.table.R : this.px * 0.43;
        const dx = p.x - last.x, dy = p.y - last.y;
        moved += Math.abs(dx) + Math.abs(dy);
        this.rot += dx / R;
        this.vel = dx / R;
        if (Math.abs(dy) > 0.5) this.tilt = Math.max(-1.25, Math.min(1.25, this.tilt + dy / R * 0.9));
        last = p;
        this.lastTouch = performance.now();
      } else {
        const id = this._pick(p.x, p.y);
        const pr = id >= 0 ? this.app.sim.state.provinces[id] : null;
        const own = pr && pr.owner >= 0 ? this.app.sim.state.nations[pr.owner] : null;
        this.hoverEl.textContent = pr ? `${pr.name}${own ? ' — ' + own.name : ''}` : '';
        cv.style.cursor = pr ? 'pointer' : 'grab';
      }
    });
    const up = (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      if (moved < 5 && start) {
        const id = this._pick(start.x, start.y);
        if (id >= 0) { this.close(); this.app.navigate('v', id); }
      }
      start = last = null;
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom = Math.max(0.7, Math.min(2.4, this.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      this.lastTouch = performance.now();
    }, { passive: false });
  }
}
