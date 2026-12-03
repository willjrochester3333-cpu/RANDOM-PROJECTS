// Interactive map: terrain raster + map-mode overlay + vector layers.
import { rasterizeTerrain } from './raster.js';
import { buildCellLocator } from '../../world/mesh.js';
import { clamp, rgbStr, fmtPop } from '../../core/util.js';
import { ERAS } from '../../sim/data.js';
import { TICKS_PER_YEAR } from '../../sim/core.js';
import { cityPop } from '../../sim/demography.js';
import { MAP_MODES, provinceColors } from './modes.js';

// base raster pixels per world unit (lighter on small screens to save memory)
const BASE_SCALE = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600 ? 0.95 : 1.25;

export class MapView {
  constructor(canvas, world, rd, app) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.rd = rd;
    this.app = app;
    this.mode = 'political';
    this.cam = { x: world.W / 2, y: world.H / 2, zoom: 1 };
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.locate = buildCellLocator(world.mesh);
    this.hoverProv = -1;
    this.selected = null; // {kind, id}
    this.dirty = true;
    this.overlayDirty = true;
    this.vectorsDirty = true;
    this.history = null; // {owner, culture, religion} when showing the past
    this.lastMove = 0;
    this.detail = null;
    this.showLabels = true;
    this.showRoutes = true;
    this.showArmies = true;
    this.showSeasons = true;
    this.fx = []; // transient markers {x,y,kind,t0,dur}
    this._buildStatic();
    this._buildBase();
    this.resize();
    this.fitWorld();
    this._bindEvents();
  }

  // ---------------------------------------------------------------- setup
  _buildStatic() {
    const { mesh, cellProv } = this.world;
    const { n, nbrAll, polyStart, polyTri, tx, ty, px, py } = mesh;
    // province boundary segments
    const edges = [];
    for (let i = 0; i < n; i++) {
      const a = cellProv[i];
      if (a < 0) continue;
      const a0 = polyStart[i], a1 = polyStart[i + 1], m = a1 - a0;
      for (let k = 0; k < m; k++) {
        const nb = nbrAll[a0 + k];
        if (nb >= n || nb < i) continue;
        const b = cellProv[nb];
        if (b < 0 || b === a) continue;
        const t0 = polyTri[a0 + ((k - 1 + m) % m)], t1 = polyTri[a0 + k];
        edges.push({ a, b, p: [tx[t0], ty[t0], (px[i] + px[nb]) / 2, (py[i] + py[nb]) / 2, tx[t1], ty[t1]] });
      }
    }
    this.edges = edges;
    const provPath = new Path2D();
    for (const e of edges) { provPath.moveTo(e.p[0], e.p[1]); provPath.lineTo(e.p[2], e.p[3]); provPath.lineTo(e.p[4], e.p[5]); }
    this.provPath = provPath;
    // rivers grouped by width
    const buckets = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    for (const line of this.rd.rivers) {
      for (let k = 0; k + 5 < line.length; k += 3) {
        const w = line[k + 2];
        const bi = w < 1 ? 0 : w < 1.8 ? 1 : w < 2.8 ? 2 : 3;
        const path = buckets[bi];
        const x0 = line[k], y0 = line[k + 1], x1 = line[k + 3], y1 = line[k + 4];
        // smooth with midpoints
        if (k === 0) path.moveTo(x0, y0); else path.moveTo((line[k - 3] + x0) / 2, (line[k - 2] + y0) / 2);
        path.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
        if (k + 6 >= line.length) path.lineTo(x1, y1);
      }
    }
    this.riverPaths = buckets;
    // province cell lists for selection outlines
    this.provCells = this.world.provinces.map((p) => p.cells);
  }

  _buildBase() {
    const W = Math.round(this.world.W * BASE_SCALE), H = Math.round(this.world.H * BASE_SCALE);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const cx = c.getContext('2d');
    const r = rasterizeTerrain(this.world, this.rd, 0, 0, this.world.W, this.world.H, W, H, (w, h) => cx.createImageData(w, h));
    cx.putImageData(r.image, 0, 0);
    this.base = { canvas: c, raster: r, overlay: document.createElement('canvas') };
    this.base.overlay.width = W; this.base.overlay.height = H;
    this.base.overlayImg = this.base.overlay.getContext('2d').createImageData(W, H);
  }

  resize() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    this.cssW = Math.max(50, r.width); this.cssH = Math.max(50, r.height);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
    this.canvas.style.width = this.cssW + 'px';
    this.canvas.style.height = this.cssH + 'px';
    this.minZoom = Math.min(this.cssW / this.world.W, this.cssH / this.world.H) * 0.9;
    this.detail = null;
    this.dirty = true;
  }

  fitWorld() {
    const fit = Math.min(this.cssW / this.world.W, this.cssH / this.world.H) * 0.98;
    // portrait screens (phones): zoom in so the land fills the height, centred on the land
    const portrait = this.cssH > this.cssW * 1.1;
    this.cam.zoom = portrait ? Math.min(this.cssH / this.world.H * 0.85, fit * 2.2) : fit;
    const c = this.landCentre || (this.landCentre = this._landCentre());
    this.cam.x = portrait ? c.x : this.world.W / 2;
    this.cam.y = this.world.H / 2;
    this.dirty = true;
  }

  _landCentre() {
    const { px, py, n } = this.world.mesh;
    let sx = 0, sy = 0, k = 0;
    for (let i = 0; i < n; i++) if (this.world.isLand[i]) { sx += px[i]; sy += py[i]; k++; }
    return k ? { x: sx / k, y: sy / k } : { x: this.world.W / 2, y: this.world.H / 2 };
  }

  centerOn(x, y, zoom) {
    this.cam.x = x; this.cam.y = y;
    if (zoom) this.cam.zoom = clamp(zoom, this.minZoom, 14);
    this.lastMove = performance.now();
    this.dirty = true;
  }

  screenToWorld(sx, sy) {
    return { x: this.cam.x + (sx - this.cssW / 2) / this.cam.zoom, y: this.cam.y + (sy - this.cssH / 2) / this.cam.zoom };
  }
  worldToScreen(x, y) {
    return { x: (x - this.cam.x) * this.cam.zoom + this.cssW / 2, y: (y - this.cam.y) * this.cam.zoom + this.cssH / 2 };
  }
  provinceAt(sx, sy) {
    const w = this.screenToWorld(sx, sy);
    if (w.x < 0 || w.y < 0 || w.x > this.world.W || w.y > this.world.H) return -1;
    const c = this.locate(w.x, w.y);
    if (c < 0 || !this.world.isLand[c]) return -1;
    return this.world.cellProv[c];
  }

  // ---------------------------------------------------------------- data → colours
  setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.overlayDirty = true;
    this.dirty = true;
  }

  invalidate(what = 'all') {
    if (what === 'all' || what === 'overlay') this.overlayDirty = true;
    if (what === 'all' || what === 'vectors') this.vectorsDirty = true;
    this.dirty = true;
  }

  _paintOverlay() {
    const sim = this.app.sim;
    const { provColor, stripe } = provinceColors(this.mode, sim, this.world, this.history, this.selectedNation());
    this._provColor = provColor;
    const n = this.world.mesh.n;
    const cellProv = this.world.cellProv;
    // per-cell RGBA
    if (!this._cellColor || this._cellColor.length !== n * 4) { this._cellColor = new Uint8ClampedArray(n * 4); this._cellStripe = new Uint8ClampedArray(n * 4); }
    const cc = this._cellColor, cs = this._cellStripe;
    for (let i = 0; i < n; i++) {
      const p = cellProv[i];
      const k = i * 4;
      if (p < 0) { cc[k + 3] = 0; cs[k + 3] = 0; continue; }
      const q = p * 4;
      cc[k] = provColor[q]; cc[k + 1] = provColor[q + 1]; cc[k + 2] = provColor[q + 2]; cc[k + 3] = provColor[q + 3];
      if (stripe) { cs[k] = stripe[q]; cs[k + 1] = stripe[q + 1]; cs[k + 2] = stripe[q + 2]; cs[k + 3] = stripe[q + 3]; } else cs[k + 3] = 0;
    }
    if (this.showSeasons && !this.history) this._applySnow(cc);
    paintInto(this.base.raster, cc, cs, this.base.overlayImg, 1);
    this.base.overlay.getContext('2d').putImageData(this.base.overlayImg, 0, 0);
    if (this.detail) this._paintDetailOverlay();
    this.overlayDirty = false;
  }

  /** winter snow cover, month by month (northern and southern hemispheres have opposite seasons) */
  _applySnow(cc) {
    const sim = this.app.sim;
    const month = sim.state.tick % 12;
    const { temp, lat } = this.world.climate;
    const n = this.world.mesh.n;
    const isLand = this.world.isLand;
    const anomaly = sim.state.climate.anomaly * 1.5;
    const c = Math.cos((2 * Math.PI * month) / 12);
    for (let i = 0; i < n; i++) {
      if (!isLand[i]) continue;
      const a = Math.abs(lat[i]);
      const amp = 2 + a * 0.33;
      const t = temp[i] + anomaly - (lat[i] >= 0 ? amp * c : -amp * c);
      if (t >= -1) continue;
      const s = Math.min(0.82, (-1 - t) / 7);
      const k = i * 4;
      const pa = cc[k + 3] / 255;
      const base = pa > 0 ? [cc[k], cc[k + 1], cc[k + 2]] : [246, 249, 252];
      cc[k] = base[0] + (246 - base[0]) * s;
      cc[k + 1] = base[1] + (249 - base[1]) * s;
      cc[k + 2] = base[2] + (252 - base[2]) * s;
      cc[k + 3] = Math.max(cc[k + 3], s * 215);
    }
  }

  _paintDetailOverlay() {
    const d = this.detail;
    paintInto(d.raster, this._cellColor, this._cellStripe, d.overlayImg, this.dpr);
    d.overlay.getContext('2d').putImageData(d.overlayImg, 0, 0);
  }

  selectedNation() {
    const sel = this.selected;
    const st = this.app.sim.state;
    if (!sel) return null;
    if (sel.kind === 'n') return st.nations[sel.id] || null;
    if (sel.kind === 'v') { const o = st.provinces[sel.id].owner; return o >= 0 ? st.nations[o] : null; }
    return null;
  }

  _currentOwner(p) {
    if (this.history) return this.history.owner[p];
    return this.app.sim.state.provinces[p].owner;
  }

  _buildVectors() {
    // nation borders
    const path = new Path2D();
    const occ = new Path2D();
    for (const e of this.edges) {
      const oa = this._currentOwner(e.a), ob = this._currentOwner(e.b);
      if (oa !== ob && (oa >= 0 || ob >= 0)) { path.moveTo(e.p[0], e.p[1]); path.lineTo(e.p[2], e.p[3]); path.lineTo(e.p[4], e.p[5]); }
    }
    this.nationBorderPath = path;
    // labels
    this.labels = this._computeLabels();
    this.vectorsDirty = false;
  }

  _computeLabels() {
    const sim = this.app.sim;
    const st = sim.state;
    const W = this.world.provinces;
    const { px, py } = this.world.mesh;
    const groups = new Map();
    for (let p = 0; p < W.length; p++) {
      const o = this._currentOwner(p);
      if (o < 0) continue;
      if (!groups.has(o)) groups.set(o, []);
      groups.get(o).push(p);
    }
    const labels = [];
    for (const [nid, provs] of groups) {
      const nat = st.nations[nid];
      if (!nat) continue;
      // take the largest contiguous chunk containing most cells
      const chunk = largestChunk(provs, W, (q) => this._currentOwner(q) === nid);
      let sx = 0, sy = 0, cnt = 0;
      for (const p of chunk) for (const c of W[p].cells) { sx += px[c]; sy += py[c]; cnt++; }
      if (!cnt) continue;
      const cx = sx / cnt, cy = sy / cnt;
      let sxx = 0, syy = 0, sxy = 0;
      for (const p of chunk) for (const c of W[p].cells) { const dx = px[c] - cx, dy = py[c] - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
      let ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      ang = clamp(ang, -0.5, 0.5);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const p of chunk) for (const c of W[p].cells) {
        const dx = px[c] - cx, dy = py[c] - cy;
        const a = dx * ca + dy * sa, b = -dx * sa + dy * ca;
        if (a < minA) minA = a; if (a > maxA) maxA = a; if (b < minB) minB = b; if (b > maxB) maxB = b;
      }
      const len = (maxA - minA) * 0.8;
      const thick = maxB - minB;
      const name = shortNationName(nat.name).toUpperCase();
      const size = clamp(Math.min(len / (name.length * 0.72), thick * 0.45), 4, 46);
      labels.push({ nid, x: cx + ((maxA + minA) / 2) * ca * 0.5, y: cy + ((maxA + minA) / 2) * sa * 0.5, ang, size, name, cells: cnt });
    }
    // peoples living outside any state: "Baen tribes" in italics over their lands
    if (!this.history) {
      const tribal = new Map();
      for (let p = 0; p < W.length; p++) {
        if (this._currentOwner(p) >= 0) continue;
        const pr = st.provinces[p];
        if (!pr || pr.pop < 200) continue;
        if (!tribal.has(pr.culture)) tribal.set(pr.culture, []);
        tribal.get(pr.culture).push(p);
      }
      for (const [cid, provs] of tribal) {
        const cul = st.cultures[cid];
        if (!cul || provs.length < 3) continue;
        const chunk = largestChunk(provs, W, (q) => this._currentOwner(q) < 0 && st.provinces[q].culture === cid && st.provinces[q].pop >= 200);
        if (chunk.length < 3) continue;
        let sx = 0, sy = 0, cnt = 0;
        for (const p of chunk) for (const c of W[p].cells) { sx += px[c]; sy += py[c]; cnt++; }
        const cx = sx / cnt, cy = sy / cnt;
        let minX = Infinity, maxX = -Infinity;
        for (const p of chunk) for (const c of W[p].cells) { if (px[c] < minX) minX = px[c]; if (px[c] > maxX) maxX = px[c]; }
        const name = `${cul.name} tribes`;
        const size = clamp(((maxX - minX) * 0.7) / (name.length * 0.5), 4, 20);
        labels.push({ nid: -1, tribal: true, x: cx, y: cy, ang: 0, size, name, cells: cnt * 0.5 });
      }
    }
    labels.sort((a, b) => b.cells - a.cells);
    return labels;
  }

  // ---------------------------------------------------------------- detail raster
  _wantDetail() {
    return this.cam.zoom * this.dpr > BASE_SCALE * 1.15;
  }

  _maybeBuildDetail(now) {
    if (!this._wantDetail()) { this.detail = null; return; }
    if (now - this.lastMove < 160) return;
    const d = this.detail;
    if (d && Math.abs(d.zoom - this.cam.zoom) < 1e-6 && this._covers(d)) return;
    // render the view + a margin
    const marginPx = 160;
    const sw = Math.round((this.cssW + marginPx * 2) * this.dpr), sh = Math.round((this.cssH + marginPx * 2) * this.dpr);
    if (sw * sh > 9e6) return; // too big, stay with base
    const tl = this.screenToWorld(-marginPx, -marginPx);
    const br = this.screenToWorld(this.cssW + marginPx, this.cssH + marginPx);
    const c = d && d.canvas.width === sw && d.canvas.height === sh ? d.canvas : document.createElement('canvas');
    c.width = sw; c.height = sh;
    const cx = c.getContext('2d');
    const r = rasterizeTerrain(this.world, this.rd, tl.x, tl.y, br.x, br.y, sw, sh, (w, h) => cx.createImageData(w, h));
    cx.putImageData(r.image, 0, 0);
    const ov = d && d.overlay.width === sw && d.overlay.height === sh ? d.overlay : document.createElement('canvas');
    ov.width = sw; ov.height = sh;
    this.detail = { canvas: c, raster: r, overlay: ov, overlayImg: ov.getContext('2d').createImageData(sw, sh), zoom: this.cam.zoom, x0: tl.x, y0: tl.y, x1: br.x, y1: br.y };
    if (this._cellColor) this._paintDetailOverlay();
    this.dirty = true;
  }

  _covers(d) {
    const tl = this.screenToWorld(0, 0), br = this.screenToWorld(this.cssW, this.cssH);
    return tl.x >= d.x0 && tl.y >= d.y0 && br.x <= d.x1 && br.y <= d.y1;
  }

  // ---------------------------------------------------------------- drawing
  frame(now, animate) {
    if (this.overlayDirty) { this._paintOverlay(); this.dirty = true; }
    if (this.vectorsDirty) { this._buildVectors(); this.dirty = true; }
    this._maybeBuildDetail(now);
    if (!this.dirty && !animate && !this.fx.length) return;
    this.dirty = false;
    this.draw(now);
  }

  draw(now) {
    const ctx = this.ctx;
    const dpr = this.dpr;
    const z = this.cam.zoom;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#16304f';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    // raster layers
    const d = this.detail;
    const useDetail = d && Math.abs(d.zoom - z) < 1e-6;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (useDetail) {
      const s = this.worldToScreen(d.x0, d.y0);
      const e = this.worldToScreen(d.x1, d.y1);
      ctx.drawImage(d.canvas, s.x * dpr, s.y * dpr, (e.x - s.x) * dpr, (e.y - s.y) * dpr);
      if (this.mode !== 'terrain' || this.showSeasons) ctx.drawImage(d.overlay, s.x * dpr, s.y * dpr, (e.x - s.x) * dpr, (e.y - s.y) * dpr);
    } else {
      const s = this.worldToScreen(0, 0);
      const e = this.worldToScreen(this.world.W, this.world.H);
      ctx.drawImage(this.base.canvas, s.x * dpr, s.y * dpr, (e.x - s.x) * dpr, (e.y - s.y) * dpr);
      if (this.mode !== 'terrain' || this.showSeasons) ctx.drawImage(this.base.overlay, s.x * dpr, s.y * dpr, (e.x - s.x) * dpr, (e.y - s.y) * dpr);
    }
    // world transform for vectors
    const ox = (this.cssW / 2 - this.cam.x * z) * dpr, oy = (this.cssH / 2 - this.cam.y * z) * dpr;
    ctx.setTransform(z * dpr, 0, 0, z * dpr, ox, oy);
    const px1 = 1 / z; // one css pixel in world units
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // rivers
    const riverCol = this.mode === 'terrain' || this.mode === 'political' ? 'rgba(52,96,150,0.85)' : 'rgba(52,96,150,0.6)';
    ctx.strokeStyle = riverCol;
    const rw = [0.5, 0.85, 1.3, 1.9];
    for (let b = 0; b < 4; b++) {
      if (b === 0 && z < 0.9) continue;
      ctx.lineWidth = Math.max(rw[b] * Math.min(1.6, Math.sqrt(z)), 0.6) * px1;
      ctx.stroke(this.riverPaths[b]);
    }
    // atlas glyphs (mountains, forests)
    this._drawGlyphs(ctx, px1);
    // province borders when zoomed in
    if (z > 1.3 && this.mode !== 'terrain') {
      ctx.strokeStyle = 'rgba(40,30,20,0.22)';
      ctx.lineWidth = 0.8 * px1;
      ctx.stroke(this.provPath);
    }
    // nation borders
    if (this.mode === 'political' || this.mode === 'diplomacy' || this.mode === 'era' || this.history) {
      ctx.strokeStyle = 'rgba(30,22,16,0.75)';
      ctx.lineWidth = Math.max(1.2, Math.min(2.6, 1.1 * Math.sqrt(z))) * px1;
      ctx.stroke(this.nationBorderPath);
    } else if (this.mode !== 'terrain') {
      ctx.strokeStyle = 'rgba(30,22,16,0.35)';
      ctx.lineWidth = 0.9 * px1;
      ctx.stroke(this.nationBorderPath);
    }
    if (!this.history) {
      if (this.routesVisible()) {
        this._drawRoutes(ctx, px1, now);
        if (this.showTraffic) this._drawTraffic(ctx, px1, now);
      }
    }
    this._drawSelection(ctx, px1);
    if (!this.history) {
      this._drawCities(ctx, px1);
      if (this.showArmies) this._drawArmies(ctx, px1, now);
      this._drawMarkers(ctx, px1, now);
    }
    if (this.showLabels) { this._drawSeaLabels(ctx, px1); this._drawLabels(ctx, px1); this._drawGeoLabels(ctx, px1); }
    this._drawFx(ctx, px1, now);
  }

  _viewRect(margin = 20) {
    const tl = this.screenToWorld(-margin, -margin), br = this.screenToWorld(this.cssW + margin, this.cssH + margin);
    return { x0: tl.x, y0: tl.y, x1: br.x, y1: br.y };
  }

  _drawGlyphs(ctx, px1) {
    const z = this.cam.zoom;
    const terrain = this.mode === 'terrain';
    if (!terrain && z < 1.6) return;
    const v = this._viewRect();
    const alpha = terrain ? 0.85 : 0.55;
    // mountains: shaded little peaks, like an old atlas
    const minM = terrain ? 0.5 : 1.6;
    if (z >= minM) {
      const keep = z < 1.0 ? 0.35 : z < 2 ? 0.6 : 1;
      for (const m of this.rd.mountains) {
        if (m.h > keep || m.x < v.x0 || m.x > v.x1 || m.y < v.y0 || m.y > v.y1) continue;
        const w = 6.5 * m.s, hgt = 6 * m.s;
        ctx.beginPath();
        ctx.moveTo(m.x - w, m.y + hgt * 0.45); ctx.lineTo(m.x, m.y - hgt); ctx.lineTo(m.x + w, m.y + hgt * 0.45);
        ctx.closePath();
        ctx.fillStyle = `rgba(250,244,230,${alpha * 0.55})`;
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(m.x, m.y - hgt); ctx.lineTo(m.x + w, m.y + hgt * 0.45); ctx.lineTo(m.x + w * 0.15, m.y + hgt * 0.45); ctx.closePath();
        ctx.fillStyle = `rgba(70,58,46,${alpha * 0.45})`;
        ctx.fill();
        if (m.snow) {
          ctx.beginPath();
          ctx.moveTo(m.x - w * 0.32, m.y - hgt * 0.42); ctx.lineTo(m.x, m.y - hgt); ctx.lineTo(m.x + w * 0.32, m.y - hgt * 0.42); ctx.closePath();
          ctx.fillStyle = `rgba(255,255,255,${alpha})`;
          ctx.fill();
        }
        ctx.beginPath();
        ctx.moveTo(m.x - w, m.y + hgt * 0.45); ctx.lineTo(m.x, m.y - hgt); ctx.lineTo(m.x + w, m.y + hgt * 0.45);
        ctx.strokeStyle = `rgba(60,48,38,${alpha * 0.8})`;
        ctx.lineWidth = 0.9 * px1;
        ctx.stroke();
      }
    }
    // forests: little trees, only when close
    const minF = terrain ? 1.4 : 2.6;
    if (z >= minF) {
      for (const f of this.rd.forests) {
        if (f.x < v.x0 || f.x > v.x1 || f.y < v.y0 || f.y > v.y1) continue;
        ctx.beginPath();
        if (f.conifer) { ctx.moveTo(f.x - 2.2, f.y + 2); ctx.lineTo(f.x, f.y - 3.8); ctx.lineTo(f.x + 2.2, f.y + 2); ctx.closePath(); }
        else ctx.arc(f.x, f.y - 1, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(40,82,44,${alpha * 0.55})`;
        ctx.fill();
        ctx.beginPath(); ctx.moveTo(f.x, f.y + 1); ctx.lineTo(f.x, f.y + 3.2);
        ctx.strokeStyle = `rgba(60,44,30,${alpha * 0.6})`; ctx.lineWidth = 0.7 * px1; ctx.stroke();
      }
    }
  }

  /** italic names of mountain ranges, deserts, forests and lakes, like an old atlas */
  _drawGeoLabels(ctx, px1) {
    const z = this.cam.zoom;
    const terrain = this.mode === 'terrain';
    const placed = (this._placed || []).slice();
    const colors = { mountains: 'rgba(78,58,40,0.82)', desert: 'rgba(120,84,30,0.8)', forest: 'rgba(30,70,36,0.8)', steppe: 'rgba(96,86,40,0.78)', lake: 'rgba(30,70,110,0.85)' };
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const g of this.rd.geo) {
      const minZ = terrain ? (g.kind === 'lake' ? 1.6 : 0.7) : (g.kind === 'mountains' || g.kind === 'desert' ? 1.5 : 2.2);
      if (z < minZ) continue;
      const fs = Math.min(g.size, 15 / z) ;
      if (fs * z < 8.5) continue;
      const c = this.worldToScreen(g.x, g.y);
      if (c.x < -100 || c.y < -50 || c.x > this.cssW + 100 || c.y > this.cssH + 50) continue;
      ctx.font = `italic 600 ${fs}px "EB Garamond", Georgia, serif`;
      const w = ctx.measureText(g.name).width * z;
      const hw = w / 2 + 4, hh = fs * z / 2 + 3;
      if (placed.some((p) => Math.abs(p.x - c.x) < p.hw + hw && Math.abs(p.y - c.y) < p.hh + hh)) continue;
      placed.push({ x: c.x, y: c.y, hw, hh });
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.ang);
      ctx.lineWidth = 2.5 * px1;
      ctx.strokeStyle = 'rgba(255,250,238,0.55)';
      ctx.strokeText(g.name, 0, 0);
      ctx.fillStyle = colors[g.kind];
      ctx.fillText(g.name, 0, 0);
      ctx.restore();
    }
  }

  _drawSeaLabels(ctx, px1) {
    const z = this.cam.zoom;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const s of this.rd.seas) {
      const fs = Math.min(s.size, 26 / z) ;
      if (fs * z < 8) continue;
      ctx.font = `italic 500 ${fs}px "EB Garamond", Georgia, serif`;
      ctx.fillStyle = 'rgba(200,222,236,0.72)';
      const spaced = s.name.split('').join(String.fromCharCode(8202));
      ctx.fillText(spaced, s.x, s.y);
    }
  }

  routesVisible() {
    return this.showRoutes && !this.history && (this.mode === 'trade' || this.cam.zoom > 0.9 || this.mode === 'political');
  }

  /** The drawn route curve, sampled into a polyline with cumulative lengths (cached). */
  _routeCurve(r) {
    if (!this._curveCache) this._curveCache = new Map();
    const key = `${r.id}:${r.a}:${r.b}:${r.path.length}`;
    let c = this._curveCache.get(key);
    if (c) return c;
    const W = this.world.provinces;
    let pts = r.path.map((p) => W[p]);
    let lane = null;
    if (r.sea) {
      lane = this._seaLane(r.path[0], r.path[r.path.length - 1]);
      if (lane) {
        const m = this.world.mesh;
        const mid = lane.filter((_, i) => i % 2 === 0 || i === lane.length - 1).map((ci) => ({ sx: m.px[ci], sy: m.py[ci] }));
        pts = [pts[0], ...mid, pts[pts.length - 1]];
      }
    }
    const xs = [pts[0].sx], ys = [pts[0].sy];
    const quad = (x0, y0, cx, cy, x1, y1, n) => {
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; xs.push(u * u * x0 + 2 * u * t * cx + t * t * x1); ys.push(u * u * y0 + 2 * u * t * cy + t * t * y1); }
    };
    if (r.sea && !lane) {
      const a = pts[0], b = pts[pts.length - 1];
      const mx = (a.sx + b.sx) / 2, my = (a.sy + b.sy) / 2, dx = b.sx - a.sx, dy = b.sy - a.sy;
      quad(a.sx, a.sy, mx - dy * 0.15, my + dx * 0.15, b.sx, b.sy, 24);
    } else {
      let px = pts[0].sx, py = pts[0].sy;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const ex = (a.sx + b.sx) / 2, ey = (a.sy + b.sy) / 2;
        quad(px, py, a.sx, a.sy, ex, ey, 6);
        px = ex; py = ey;
      }
      const l = pts[pts.length - 1];
      xs.push(l.sx); ys.push(l.sy);
    }
    const cum = [0];
    for (let i = 1; i < xs.length; i++) cum.push(cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
    const len = cum[cum.length - 1];
    // ships keep to the water: skip the stretch from each port city to the sea
    const w0 = lane ? Math.hypot(pts[1].sx - pts[0].sx, pts[1].sy - pts[0].sy) : 0;
    const k = pts.length - 1;
    const w1 = lane ? Math.hypot(pts[k].sx - pts[k - 1].sx, pts[k].sy - pts[k - 1].sy) : 0;
    c = { xs, ys, cum, len, w0: Math.min(w0, len / 3), w1: Math.min(w1, len / 3), lane: !!lane };
    if (this._curveCache.size > 800) this._curveCache.clear();
    this._curveCache.set(key, c);
    return c;
  }

  /** Shortest water path (mesh cells) from the coast of province a to the coast of province b. */
  _seaLane(a, b) {
    const w = this.world, m = w.mesh, elev = w.terrain.elev, prov = w.cellProv;
    const n = m.n;
    if (!this._laneSeen || this._laneSeen.length !== n) { this._laneSeen = new Int32Array(n); this._lanePrev = new Int32Array(n); this._laneGen = 0; }
    const seen = this._laneSeen, prev = this._lanePrev, gen = ++this._laneGen;
    const q = [];
    for (const i of w.provinces[a].cells) {
      for (let k = m.nStart[i]; k < m.nStart[i + 1]; k++) {
        const j = m.nbrs[k];
        if (j < n && elev[j] <= 0 && seen[j] !== gen) { seen[j] = gen; prev[j] = -1; q.push(j); }
      }
    }
    let end = -1;
    for (let h = 0; h < q.length && end < 0 && q.length < 30000; h++) {
      const c = q[h];
      for (let k = m.nStart[c]; k < m.nStart[c + 1]; k++) {
        const j = m.nbrs[k];
        if (j >= n) continue;
        if (elev[j] <= 0) { if (seen[j] !== gen) { seen[j] = gen; prev[j] = c; q.push(j); } }
        else if (prov[j] === b) { end = c; break; }
      }
    }
    if (end < 0) return null;
    const path = [];
    for (let c = end; c >= 0; c = prev[c]) path.push(c);
    return path.reverse();
  }

  /** Little ships on sea lanes and caravans on roads, travelling back and forth. */
  _drawTraffic(ctx, px1, now) {
    const st = this.app.sim.state;
    const era = this.app.sim.worldEra;
    const t = now / 1000;
    const sz = px1 * Math.min(1.7, Math.max(0.9, Math.sqrt(this.cam.zoom)));
    const tl = this.screenToWorld(-24, -24), br = this.screenToWorld(this.cssW + 24, this.cssH + 24);
    const v = { x0: tl.x, y0: tl.y, x1: br.x, y1: br.y };
    for (const r of st.routes) {
      const c = this._routeCurve(r);
      if (c.len < 6) continue;
      const n = c.len > 120 ? 2 : 1;
      const speed = r.sea ? 7 : 3.2; // map units per second
      const span = c.len - c.w0 - c.w1;
      if (span < 4) continue;
      const period = (2 * span) / speed;
      for (let k = 0; k < n; k++) {
        const ph = (r.id * 0.6180339 + k / n) % 1;
        let s = ((t / period + ph) % 1) * 2;
        const back = s > 1;
        if (back) s = 2 - s;
        const d = c.w0 + s * span;
        let lo = 0, hi = c.cum.length - 1;
        while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (c.cum[mid] <= d) lo = mid; else hi = mid; }
        const f = (d - c.cum[lo]) / (c.cum[hi] - c.cum[lo] || 1);
        const x = c.xs[lo] + (c.xs[hi] - c.xs[lo]) * f, y = c.ys[lo] + (c.ys[hi] - c.ys[lo]) * f;
        if (v && (x < v.x0 || x > v.x1 || y < v.y0 || y > v.y1)) continue;
        let dir = c.xs[hi] >= c.xs[lo] ? 1 : -1;
        if (back) dir = -dir;
        if (r.sea) drawShip(ctx, x, y, sz, dir, era);
        else drawCaravan(ctx, x, y, sz, era);
      }
    }
  }

  _drawRoutes(ctx, px1, now) {
    const st = this.app.sim.state;
    const W = this.world.provinces;
    const trade = this.mode === 'trade';
    ctx.save();
    ctx.setLineDash([4 * px1, 4 * px1]);
    ctx.lineDashOffset = -((now / 120) % 8) * px1;
    for (const r of st.routes) {
      const strong = r.value;
      ctx.strokeStyle = r.sea ? (trade ? 'rgba(255,250,220,0.9)' : 'rgba(255,250,230,0.45)') : (trade ? 'rgba(120,60,20,0.95)' : 'rgba(110,60,25,0.5)');
      ctx.lineWidth = (trade ? 1.6 : 1.0) * px1;
      ctx.beginPath();
      const pts = r.path.map((p) => W[p]);
      ctx.moveTo(pts[0].sx, pts[0].sy);
      if (r.sea) {
        const c = this._routeCurve(r);
        for (let i = 1; i < c.xs.length; i++) ctx.lineTo(c.xs[i], c.ys[i]);
      } else {
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          ctx.quadraticCurveTo(a.sx, a.sy, (a.sx + b.sx) / 2, (a.sy + b.sy) / 2);
        }
        const l = pts[pts.length - 1];
        ctx.lineTo(l.sx, l.sy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  _outline(ctx, px1, provs, color) {
    const set = new Set(provs);
    const path = new Path2D();
    for (const e of this.edges) if (set.has(e.a) !== set.has(e.b)) { path.moveTo(e.p[0], e.p[1]); path.lineTo(e.p[2], e.p[3]); path.lineTo(e.p[4], e.p[5]); }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3.4 * px1;
    ctx.stroke(path);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8 * px1;
    ctx.stroke(path);
  }

  _drawSelection(ctx, px1) {
    const sel = this.selected;
    if (!sel) return;
    const st = this.app.sim.state;
    if (sel.kind === 'w') {
      const w = st.wars[sel.id];
      if (!w) return;
      const owned = (ids) => ids.flatMap((id) => (st.nations[id] && st.nations[id].alive ? st.nations[id].provs : []));
      this._outline(ctx, px1, owned(w.att), 'rgba(190,30,30,0.95)');
      this._outline(ctx, px1, owned(w.def), 'rgba(40,90,190,0.95)');
      return;
    }
    let provs = null;
    if (sel.kind === 'v') provs = [sel.id];
    else if (sel.kind === 'n') {
      const n = st.nations[sel.id];
      if (n) provs = this.history ? this.history.owner.map((o, i) => (o === n.id ? i : -1)).filter((i) => i >= 0) : n.provs;
    } else if (sel.kind === 'c') provs = st.provinces.filter((p) => p.culture === sel.id).map((p) => p.id);
    else if (sel.kind === 'r') provs = st.provinces.filter((p) => p.religion === sel.id).map((p) => p.id);
    if (!provs || !provs.length) return;
    const set = new Set(provs);
    const path = new Path2D();
    for (const e of this.edges) {
      if (set.has(e.a) !== set.has(e.b)) { path.moveTo(e.p[0], e.p[1]); path.lineTo(e.p[2], e.p[3]); path.lineTo(e.p[4], e.p[5]); }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 3.2 * px1;
    ctx.stroke(path);
    ctx.strokeStyle = 'rgba(20,20,20,0.9)';
    ctx.lineWidth = 1.2 * px1;
    ctx.stroke(path);
  }

  _drawCities(ctx, px1) {
    const st = this.app.sim.state;
    const W = this.world.provinces;
    const z = this.cam.zoom;
    const cities = this._cityList || [];
    if (!this._cityTick || this._cityTick !== st.tick) {
      this._cityTick = st.tick;
      this._cityList = st.provinces.filter((p) => p.pop > 0).map((p) => ({ p, c: cityPop(p) })).sort((a, b) => b.c - a.c);
    }
    const list = this._cityList;
    const maxN = Math.round(12 * z * z + 10);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let shown = 0;
    for (const { p, c } of list) {
      if (shown >= maxN) break;
      if (c < 800) break;
      const wp = W[p.id];
      const owner = p.owner >= 0 ? st.nations[p.owner] : null;
      const isCap = owner && owner.capital === p.id;
      const r = clamp(Math.log10(c + 10) - 2.2, 0.8, 4.5) * px1 * (isCap ? 1.3 : 1) * 1.2;
      ctx.beginPath();
      if (isCap) {
        // a little five-pointed star for capitals
        const R = r * 1.35, rr = R * 0.45;
        for (let k = 0; k < 10; k++) {
          const a = -Math.PI / 2 + (k * Math.PI) / 5;
          const rad = k % 2 ? rr : R;
          if (k) ctx.lineTo(wp.sx + Math.cos(a) * rad, wp.sy + Math.sin(a) * rad); else ctx.moveTo(wp.sx + Math.cos(a) * rad, wp.sy + Math.sin(a) * rad);
        }
        ctx.closePath();
      } else ctx.arc(wp.sx, wp.sy, r, 0, Math.PI * 2);
      ctx.fillStyle = isCap ? '#ffe9a8' : '#f4efe4';
      ctx.fill();
      ctx.lineWidth = 0.9 * px1;
      ctx.strokeStyle = '#2a2018';
      ctx.stroke();
      if (p.wonders && p.wonders.length && z > 1.1) {
        // a tiny temple glyph for wonders
        const x = wp.sx - r - 5 * px1, y = wp.sy - r - 3 * px1, s = 3.2 * px1;
        ctx.beginPath();
        ctx.moveTo(x - s * 1.3, y - s * 0.4); ctx.lineTo(x, y - s * 1.3); ctx.lineTo(x + s * 1.3, y - s * 0.4); ctx.closePath();
        ctx.rect(x - s * 1.1, y + s * 0.9, s * 2.2, s * 0.35);
        ctx.fillStyle = '#c9a227'; ctx.fill();
        ctx.fillRect(x - s * 0.9, y - s * 0.4, s * 0.35, s * 1.3); ctx.fillRect(x - s * 0.17, y - s * 0.4, s * 0.35, s * 1.3); ctx.fillRect(x + s * 0.55, y - s * 0.4, s * 0.35, s * 1.3);
      }
      shown++;
      if (z > 1.6 || (isCap && z > 0.9) || (c > 2e5 && z > 0.7)) {
        const fs = clamp((isCap ? 12 : 10.5) + Math.log10(c + 1) - 4, 9, 15) * px1;
        ctx.font = `${isCap ? 600 : 500} ${fs}px "EB Garamond", Georgia, serif`;
        ctx.lineWidth = 3 * px1;
        ctx.strokeStyle = 'rgba(250,246,236,0.85)';
        ctx.strokeText(p.name, wp.sx + r + 2 * px1, wp.sy);
        ctx.fillStyle = '#231a12';
        ctx.fillText(p.name, wp.sx + r + 2 * px1, wp.sy);
      }
    }
  }

  _armyPos(a, now) {
    const W = this.world.provinces;
    const to = W[a.prov];
    if (a.fromProv == null || a.fromProv === a.prov) return { x: to.sx, y: to.sy };
    const from = W[a.fromProv];
    const t = clamp(this.app.monthFraction(a.movedAt), 0, 1);
    const e = t < 1 ? t * t * (3 - 2 * t) : 1;
    return { x: from.sx + (to.sx - from.sx) * e, y: from.sy + (to.sy - from.sy) * e };
  }

  _drawArmies(ctx, px1, now) {
    const st = this.app.sim.state;
    const z = this.cam.zoom;
    const list = Object.values(st.armies);
    if (!list.length) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // stack armies in the same province
    const seen = new Map();
    for (const a of list) {
      const nat = st.nations[a.nation];
      if (!nat) continue;
      const pos = this._armyPos(a, now);
      const k = seen.get(a.prov) || 0;
      seen.set(a.prov, k + 1);
      const r = clamp(Math.log10(a.soldiers + 10) * 1.3, 3, 9) * px1 * clamp(Math.sqrt(z), 0.8, 1.6);
      const x = pos.x + k * r * 1.2, y = pos.y - r * 1.6 - k * r * 0.4;
      ctx.beginPath();
      // shield shape
      ctx.moveTo(x - r, y - r);
      ctx.lineTo(x + r, y - r);
      ctx.lineTo(x + r, y + r * 0.3);
      ctx.quadraticCurveTo(x + r, y + r, x, y + r * 1.35);
      ctx.quadraticCurveTo(x - r, y + r, x - r, y + r * 0.3);
      ctx.closePath();
      ctx.fillStyle = rgbStr(nat.color);
      ctx.fill();
      ctx.lineWidth = 1.2 * px1;
      ctx.strokeStyle = a.state === 'retreat' ? '#ffdd55' : '#120d08';
      ctx.stroke();
      if (z > 1.4) {
        ctx.font = `600 ${8.5 * px1}px Inter, system-ui, sans-serif`;
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.lineWidth = 2 * px1;
        const s = fmtPop(a.soldiers);
        ctx.strokeText(s, x, y + r * 2.2);
        ctx.fillText(s, x, y + r * 2.2);
      }
    }
  }

  _drawMarkers(ctx, px1, now) {
    const st = this.app.sim.state;
    const W = this.world.provinces;
    const z = this.cam.zoom;
    // recent battles
    for (const b of this.app.sim.recentBattles) {
      const age = (st.tick - b.t) / TICKS_PER_YEAR;
      if (age > 3) continue;
      const wp = W[b.prov];
      const a = 1 - age / 3;
      const s = clamp(Math.log10(b.size + 10) * 1.6, 4, 10) * px1;
      drawSwords(ctx, wp.sx + s * 0.8, wp.sy + s * 0.8, s, `rgba(150,20,20,${0.4 + 0.6 * a})`, px1);
    }
    // recent disasters (from the chronicle)
    const evs = st.events;
    for (let i = evs.length - 1, n = 0; i >= 0 && n < 400; i--, n++) {
      const ev = evs[i];
      if (st.tick - ev.t > 36) break;
      if (ev.cat !== 'disaster' || ev.loc < 0 || ev.imp < 3) continue;
      const wp = W[ev.loc];
      const a = 1 - (st.tick - ev.t) / 36;
      const s = 5.5 * px1 * clamp(Math.sqrt(z), 0.8, 1.5);
      ctx.save();
      ctx.translate(wp.sx + 7 * px1, wp.sy - 7 * px1);
      ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.95, s * 0.75); ctx.lineTo(-s * 0.95, s * 0.75); ctx.closePath();
      ctx.fillStyle = `rgba(255,200,40,${0.55 + 0.4 * a})`; ctx.fill();
      ctx.strokeStyle = `rgba(60,40,0,${0.7 * a + 0.2})`; ctx.lineWidth = 1 * px1; ctx.stroke();
      ctx.fillStyle = `rgba(40,25,0,${0.8 * a + 0.2})`;
      ctx.fillRect(-s * 0.08, -s * 0.45, s * 0.16, s * 0.65); ctx.fillRect(-s * 0.08, s * 0.33, s * 0.16, s * 0.16);
      ctx.restore();
    }
    // pirates: a black-sailed ship off each haven
    if (st.pirates) for (const band of Object.values(st.pirates)) {
      if (!band.active) continue;
      const wp = W[band.haven];
      const sl = wp.seaLinks && wp.seaLinks[0];
      let dx = 1, dy = 0.4;
      if (sl) { const t = W[sl.to]; dx = t.sx - wp.sx; dy = t.sy - wp.sy; }
      const dl = Math.hypot(dx, dy) || 1;
      const s = clamp(7 + band.ships / 10, 7, 12) * px1 * clamp(Math.sqrt(z), 0.8, 1.4);
      const x = wp.sx + (dx / dl) * 16 * px1 * clamp(Math.sqrt(z), 0.8, 1.6), y = wp.sy + (dy / dl) * 16 * px1 * clamp(Math.sqrt(z), 0.8, 1.6) + Math.sin(now / 500 + band.id) * 0.8 * px1;
      ctx.save();
      ctx.translate(x, y);
      ctx.beginPath(); ctx.moveTo(-s, 0); ctx.lineTo(s, 0); ctx.lineTo(s * 0.7, s * 0.4); ctx.lineTo(-s * 0.7, s * 0.4); ctx.closePath();
      ctx.fillStyle = '#4a2e1a'; ctx.fill();
      ctx.strokeStyle = 'rgba(20,10,5,.9)'; ctx.lineWidth = 0.8 * px1; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s * 1.4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 0.06, -s * 1.3); ctx.lineTo(s * 0.85, -s * 0.2); ctx.lineTo(s * 0.06, -s * 0.15); ctx.closePath();
      ctx.fillStyle = '#141414'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(-s * 0.06, -s * 1.15); ctx.lineTo(-s * 0.7, -s * 0.25); ctx.lineTo(-s * 0.06, -s * 0.2); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 0.32, -s * 0.6, s * 0.12, 0, Math.PI * 2); ctx.fillStyle = '#f2efe6'; ctx.fill();
      ctx.restore();
    }
    // plague hotspots
    for (const did of this.app.sim.activeDiseases) {
      const d = st.diseases[did];
      if (!d || !d.I) continue;
      for (let p = 0; p < d.I.length; p++) {
        if (d.I[p] < 0.02) continue;
        const wp = W[p];
        const pulse = 0.6 + 0.4 * Math.sin(now / 300 + p);
        ctx.beginPath();
        ctx.arc(wp.sx - 4 * px1, wp.sy + 4 * px1, clamp(d.I[p] * 40, 2, 7) * px1 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(120,200,40,${0.35 + 0.3 * pulse})`;
        ctx.fill();
      }
    }
  }

  _drawLabels(ctx, px1) {
    if (!this.labels) return;
    const st = this.app.sim.state;
    const z = this.cam.zoom;
    const placed = [];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const political = this.mode === 'political' || this.mode === 'diplomacy' || this.mode === 'terrain' || this.history;
    this._placed = placed;
    for (const l of this.labels) {
      const pxSize = l.size * z;
      if (pxSize < (political ? 7.5 : 9)) continue;
      const fsWorld = Math.min(l.size, 34 / z);
      const nat = st.nations[l.nid];
      const name = l.name;
      ctx.font = l.tribal ? `italic 500 ${fsWorld}px Georgia, "Times New Roman", serif` : `600 ${fsWorld}px Cinzel, "Trajan Pro", Georgia, serif`;
      const spacing = fsWorld * (l.tribal ? 0.08 : 0.18);
      const w = ctx.measureText(name).width + spacing * name.length;
      // collision test in screen space (axis-aligned approx)
      const c = this.worldToScreen(l.x, l.y);
      const hw = (w * z) / 2 * Math.abs(Math.cos(l.ang)) + (fsWorld * z) / 2, hh = (fsWorld * z) / 2 + (w * z) / 2 * Math.abs(Math.sin(l.ang));
      if (placed.some((p) => Math.abs(p.x - c.x) < p.hw + hw && Math.abs(p.y - c.y) < p.hh + hh)) continue;
      placed.push({ x: c.x, y: c.y, hw, hh });
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.ang);
      drawSpaced(ctx, name, 0, 0, spacing, fsWorld, l.tribal ? 'rgba(78,52,30,0.78)' : political ? 'rgba(28,20,14,0.82)' : 'rgba(20,20,20,0.8)', 'rgba(255,250,238,0.55)', px1);
      ctx.restore();
    }
  }

  _drawFx(ctx, px1, now) {
    this.fx = this.fx.filter((f) => now - f.t0 < f.dur);
    for (const f of this.fx) {
      const t = (now - f.t0) / f.dur;
      ctx.beginPath();
      ctx.arc(f.x, f.y, (6 + t * 26) * px1, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${f.color || '255,230,120'},${1 - t})`;
      ctx.lineWidth = 2.5 * px1;
      ctx.stroke();
    }
  }

  ping(provId, color) {
    const wp = this.world.provinces[provId];
    if (!wp) return;
    this.fx.push({ x: wp.sx, y: wp.sy, t0: performance.now(), dur: 1600, color });
    this.dirty = true;
  }

  // ---------------------------------------------------------------- input
  _bindEvents() {
    const cv = this.canvas;
    const pointers = new Map();
    let dragStart = null, moved = false, pinch = null;
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      moved = false;
      if (pointers.size === 1) dragStart = { x: e.offsetX, y: e.offsetY, cx: this.cam.x, cy: this.cam.y };
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.cam.zoom, mid: this.screenToWorld((a.x + b.x) / 2, (a.y + b.y) / 2) };
      }
    });
    cv.addEventListener('pointermove', (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (pointers.size === 2 && pinch) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const nz = clamp(pinch.zoom * (d / pinch.d), this.minZoom, 14);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        this.cam.zoom = nz;
        this.cam.x = pinch.mid.x - (mx - this.cssW / 2) / nz;
        this.cam.y = pinch.mid.y - (my - this.cssH / 2) / nz;
        moved = true;
        this._afterMove();
        return;
      }
      if (dragStart && pointers.size === 1) {
        const dx = e.offsetX - dragStart.x, dy = e.offsetY - dragStart.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
        if (moved) {
          this.cam.x = dragStart.cx - dx / this.cam.zoom;
          this.cam.y = dragStart.cy - dy / this.cam.zoom;
          this._afterMove();
        }
      } else if (e.pointerType === 'mouse') {
        const p = this.provinceAt(e.offsetX, e.offsetY);
        if (p !== this.hoverProv) { this.hoverProv = p; this.app.onHover(p, e.offsetX, e.offsetY); }
        else if (p >= 0) this.app.onHoverMove(e.offsetX, e.offsetY);
      }
    });
    const end = (e) => {
      const wasClick = !moved && pointers.size === 1;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) {
        dragStart = null;
        if (wasClick) {
          const p = this.provinceAt(e.offsetX, e.offsetY);
          this.app.onMapClick(p, e);
        }
      } else if (pointers.size === 1) {
        const [only] = [...pointers.values()];
        dragStart = { x: only.x, y: only.y, cx: this.cam.x, cy: this.cam.y };
      }
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); pinch = null; dragStart = null; });
    cv.addEventListener('pointerleave', () => { if (this.hoverProv !== -1) { this.hoverProv = -1; this.app.onHover(-1); } });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const before = this.screenToWorld(e.offsetX, e.offsetY);
      const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016));
      this.cam.zoom = clamp(this.cam.zoom * f, this.minZoom, 14);
      this.cam.x = before.x - (e.offsetX - this.cssW / 2) / this.cam.zoom;
      this.cam.y = before.y - (e.offsetY - this.cssH / 2) / this.cam.zoom;
      this._afterMove();
    }, { passive: false });
    cv.addEventListener('dblclick', (e) => {
      const before = this.screenToWorld(e.offsetX, e.offsetY);
      this.cam.zoom = clamp(this.cam.zoom * 1.8, this.minZoom, 14);
      this.cam.x = before.x - (e.offsetX - this.cssW / 2) / this.cam.zoom;
      this.cam.y = before.y - (e.offsetY - this.cssH / 2) / this.cam.zoom;
      this._afterMove();
    });
  }

  _afterMove() {
    // keep the world in view
    const W = this.world.W, H = this.world.H;
    this.cam.x = clamp(this.cam.x, 0, W);
    this.cam.y = clamp(this.cam.y, 0, H);
    this.lastMove = performance.now();
    this.dirty = true;
  }

  zoomBy(f) {
    this.cam.zoom = clamp(this.cam.zoom * f, this.minZoom, 14);
    this._afterMove();
  }
}

// ---------------------------------------------------------------- helpers
function paintInto(raster, cellColor, cellStripe, img, scale) {
  const { cellId, width, height } = raster;
  const out = img.data;
  const sw = Math.max(3, Math.round(4 * scale));
  for (let y = 0, p = 0; y < height; y++) {
    for (let x = 0; x < width; x++, p++) {
      const q = p * 4;
      const id = cellId[p];
      if (id < 0) { out[q + 3] = 0; continue; }
      const k = id * 4;
      if (cellStripe[k + 3] && ((x + y) % (sw * 2)) < sw) {
        out[q] = cellStripe[k]; out[q + 1] = cellStripe[k + 1]; out[q + 2] = cellStripe[k + 2]; out[q + 3] = cellStripe[k + 3];
      } else {
        out[q] = cellColor[k]; out[q + 1] = cellColor[k + 1]; out[q + 2] = cellColor[k + 2]; out[q + 3] = cellColor[k + 3];
      }
    }
  }
}

function largestChunk(provs, W, same) {
  const set = new Set(provs);
  const seen = new Set();
  let best = [];
  let bestCells = 0;
  for (const p of provs) {
    if (seen.has(p)) continue;
    const comp = [p];
    seen.add(p);
    for (let h = 0; h < comp.length; h++) {
      for (const nb of W[comp[h]].nbrs) if (set.has(nb) && !seen.has(nb)) { seen.add(nb); comp.push(nb); }
    }
    const cells = comp.reduce((s, q) => s + W[q].area, 0);
    if (cells > bestCells) { bestCells = cells; best = comp; }
  }
  return best;
}

export function shortNationName(name) {
  return name
    .replace(/^(Kingdom|Empire|Republic|Chiefdom|Tribes|City|Free City|Holy State|Theocracy|Great Horde|Most Serene Republic|United Kingdom|Commonwealth|National Republic|Directorate|People's Republic) of (the )?/, '')
    .replace(/ (Empire|Republic|Chiefdom|Tribes|Horde|Merchant Republic|Federation|State|Socialist Union|Military Government)$/, '');
}

function drawSpaced(ctx, text, x, y, spacing, fs, fill, halo, px1) {
  let total = 0;
  const widths = [];
  for (const ch of text) { const w = ctx.measureText(ch).width; widths.push(w); total += w + spacing; }
  total -= spacing;
  let cx = x - total / 2;
  ctx.lineWidth = Math.max(fs * 0.18, 2 * px1);
  ctx.strokeStyle = halo;
  ctx.fillStyle = fill;
  let i = 0;
  for (const ch of text) {
    const w = widths[i++];
    ctx.strokeText(ch, cx + w / 2, y);
    ctx.fillText(ch, cx + w / 2, y);
    cx += w + spacing;
  }
}

function drawSwords(ctx, x, y, s, color, px1) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6 * px1;
  ctx.beginPath();
  ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s);
  ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s);
  ctx.moveTo(x - s * 0.9, y + s * 0.35); ctx.lineTo(x - s * 0.35, y + s * 0.9);
  ctx.moveTo(x + s * 0.9, y + s * 0.35); ctx.lineTo(x + s * 0.35, y + s * 0.9);
  ctx.stroke();
  ctx.restore();
}

export { MAP_MODES };

function drawShip(ctx, x, y, s, dir, era) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * s, s);
  ctx.fillStyle = 'rgba(58,38,22,0.95)';
  ctx.beginPath(); ctx.moveTo(-4.2, -0.2); ctx.lineTo(4.4, -0.2); ctx.lineTo(2.8, 1.9); ctx.lineTo(-3, 1.9); ctx.closePath(); ctx.fill();
  if (era < 6) {
    ctx.fillStyle = 'rgba(252,247,232,0.97)';
    ctx.beginPath(); ctx.moveTo(-0.4, -0.7); ctx.lineTo(-0.4, -6); ctx.lineTo(3.2, -1); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-1.1, -0.7); ctx.lineTo(-1.1, -4.6); ctx.lineTo(-3.6, -1); ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(245,240,228,0.97)';
    ctx.fillRect(-2.6, -1.9, 4.2, 1.8);
    ctx.fillStyle = era >= 8 ? 'rgba(60,90,140,0.95)' : 'rgba(150,40,30,0.95)';
    ctx.fillRect(-1.3, -3.7, 1.3, 1.9);
  }
  ctx.restore();
}

function drawCaravan(ctx, x, y, s, era) {
  ctx.fillStyle = era >= 6 ? 'rgba(45,45,52,0.92)' : 'rgba(96,56,22,0.95)';
  ctx.strokeStyle = 'rgba(255,248,230,0.85)';
  ctx.lineWidth = 0.7 * s;
  ctx.beginPath(); ctx.arc(x, y, 1.7 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}
