// The application controller.
import { generateWorld, WORLD_SIZES } from '../world/generate.js';
import { Globe } from './map/globe.js';
import { openNewsSheet } from './news.js';
import { recordTimelapse, canRecord } from './timelapse.js';
import { Music } from './music.js';
import { initChronicler, askHTML, askChronicler, stopChronicler } from './chronicler.js';
import { Simulation, createInitialState, worldFingerprint } from '../sim/sim.js';
import { prepareRenderData } from './map/renderData.js';
import { MapView, MAP_MODES } from './map/mapView.js';
import { listWorlds, saveWorld, saveMeta, loadWorld, deleteWorld, exportBlob, importFile, storageKind } from '../persist/store.js';
import { makeClock, monthsAt, setRate, anchor, currentRate, RATE_PRESETS, SANDBOX_SPEEDS, describeSpan, describeReal } from '../clock.js';
import { $, $$, esc, markup, link, downloadBlob } from './dom.js';
import { worldPanel, nationsPanel, inspector, chroniclePanel, eventHTML, CATS, nationLink, findResults } from './panels.js';
import { openAtlasPage } from './atlas.js';
import { openQuiz } from './quiz.js';
import { openBattle } from './battle.js';
import { openCityView } from './cityview.js';
import { openDig } from './dig.js';
import { openGames } from './gamesview.js';
import { achieve as achieveMs, checkMilestones, openMilestones } from './milestones.js';
import { openLegends } from './legends.js';
import { openTravels } from './travels.js';
import { openLetters } from './letters.js';
import { openCensus } from './census.js';
import { openElections } from './elections.js';
import { openMappa } from './mappa.js';
import { openSongs, stopSong } from './songs.js';
import { openRoll } from './heraldry.js';
import { openCampaign } from './campaign.js';
import { openPlagueMap } from './plaguemap.js';
import { treeSVG, families, wordTable } from './tongues.js';
import { lineChart, seriesFrom, histomap } from './charts.js';
import { shortNationName } from './map/mapView.js';
import { flagSVG } from './flags.js';
import { yearOf, TICKS_PER_YEAR, stripMarkup, L, logEvent } from '../sim/core.js';
import { ERAS, MONTHS, DAYS_PER_MONTH } from '../sim/data.js';
import { fmtPop, fmtInt, fmtPct, clamp, plural } from '../core/util.js';
import { cityPop } from '../sim/demography.js';
import { ownersAt, keyframeAt } from '../sim/history.js';
import { POWERS, applyPower } from '../sim/powers.js';
import { worldHistoryHTML } from './narrative.js';
import { historyPeriods, periodAt } from './periods.js';
import { cloudContext, cloudList, cloudSave, cloudLoad, cloudDelete } from '../persist/cloud.js';

const PREFS_KEY = 'lw:prefs';
const HELP_HTML = `<ul class="help-list">
  <li><b>Time:</b> one real day is ten years. The world keeps living while this page is closed; when you come back it races through the missed years as a time-lapse and tells you what happened.</li>
  <li><b>The map:</b> drag to move, scroll or pinch to zoom. The buttons on the left switch between nations, terrain, peoples, faiths, population, technology, plague, unrest, trade and diplomacy.</li>
  <li><b>Click anything</b> — a province, a nation, a name in the chronicle — to inspect it: rulers and their families, wars and battles, plagues, faiths, ordinary people's lives.</li>
  <li><b>Chronicle</b> is the full record of events; <b>History</b> tells the story of each age; the slider at the bottom shows the map as it was in any past year.</li>
  <li><b>Powers</b> let you meddle — plagues, disasters, prophets, wars — if you choose to.</li>
</ul>`;
const AUTOSAVE_MS = 45000;

function loadPrefs() {
  const def = { theme: 'system', labels: true, routes: true, armies: true, seasons: true, traffic: true, music: false, musicVol: 0.5, toasts: true, toastImp: 4, powers: true, mode: 'political', helpSeen: false };
  try { return Object.assign(def, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')); }
  catch (e) { return def; }
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

export class App {
  constructor() {
    this.prefs = loadPrefs();
    this.world = null;
    this.sim = null;
    this.meta = null;
    this.map = null;
    this.tab = 'world';
    this.nav = []; // inspector history [{kind,id}]
    this.chron = { minImp: 2, cats: null, q: '', limit: 150, nation: null };
    this.nationSort = 'pop';
    this.nationDead = false;
    this.catchup = null;
    this.history = null; // { year }
    this.replay = null;
    this.power = null; // { key }
    this.lastSave = 0;
    this.lastPanel = 0;
    this.panelTick = -1;
    this.awaySummary = '';
    this.running = false;
    this.toastQueue = [];
  }

  get powersEnabled() { return this.prefs.powers; }

  applyMusic() {
    if (this.prefs.music) { if (!this.music) this.music = new Music(this); this.music.volume = this.prefs.musicVol; if (this.sim) this.music.start(); }
    else if (this.music) this.music.stop();
  }

  savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs)); } catch (e) { /* ignore */ } }

  applyTheme() {
    const t = this.prefs.theme;
    const root = document.documentElement;
    if (this.hostTheme === undefined) this.hostTheme = root.getAttribute('data-theme');
    if (t === 'system') { if (this.hostTheme) root.setAttribute('data-theme', this.hostTheme); else root.removeAttribute('data-theme'); }
    else root.setAttribute('data-theme', t);
  }

  // ------------------------------------------------------------------ boot
  async boot() {
    this.applyTheme();
    this.bindStatic();
    this.showOverlay(`<h1>Living World</h1><p class="lede">Opening the chronicle…</p><div class="spinner"></div>`);
    let worlds = [];
    try { worlds = await listWorlds(); } catch (e) { console.warn(e); }
    // inside claude.ai: bring down newer copies of worlds from the cloud
    try {
      if (window.claude && window.claude.use) {
        this.showOverlay(`<h1>Living World</h1><p class="lede">Checking your saved worlds…</p><div class="spinner"></div>`);
        const synced = await this.cloudPull(worlds);
        if (synced) worlds = await listWorlds();
      }
    } catch (e) { console.warn('cloud sync failed', e); }
    if (worlds.length) {
      try { await this.openWorld(worlds[0].id); return; } catch (e) { console.error(e); this.bootError = e.message; }
    }
    this.showStart();
  }

  bindStatic() {
    initChronicler(this);
    $('#panel-body').addEventListener('keydown', (e) => {
      if (e.target.id === 'ask-q' && e.key === 'Enter') { e.preventDefault(); askChronicler(this, e.target.value); }
    });
    $('#panel-body').addEventListener('input', (e) => { if (e.target.id === 'ask-q' && this.ask) this.ask.q = e.target.value; });
    // map modes
    const modes = $('#modes');
    modes.innerHTML = MAP_MODES.map((m) => `<button data-mode="${m.key}" title="${esc(m.name)} — ${esc(m.hint)}" aria-label="${esc(m.name)}">${m.icon}</button>`).join('');
    modes.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]');
      if (b) this.setMode(b.dataset.mode);
    });
    $$('.tabs [data-tab]').forEach((b) => b.addEventListener('click', () => this.setTab(b.dataset.tab)));
    $('#btn-worlds').addEventListener('click', () => this.showStart());
    $$('.zoom-ctrl [data-zoom]').forEach((b) => b.addEventListener('click', () => {
      if (!this.map) return;
      const z = b.dataset.zoom;
      if (z === 'globe') { (this.globe = new Globe(this)).show(); return; }
      if (z === 'in') this.map.zoomBy(1.5); else if (z === 'out') this.map.zoomBy(1 / 1.5); else this.map.fitWorld();
    }));
    $('#btn-panel').addEventListener('click', () => $('#panel').classList.toggle('open'));
    // links anywhere
    document.addEventListener('click', (e) => {
      const a = e.target.closest('.lk[data-k]');
      if (a) { e.preventDefault(); this.navigate(a.dataset.k, a.dataset.k === 'v' || a.dataset.k === 't' ? +a.dataset.id : +a.dataset.id); return; }
      const ev = e.target.closest('.ev[data-loc]');
      if (ev && this.map) { const p = +ev.dataset.loc; const wp = this.world.provinces[p]; this.map.centerOn(wp.sx, wp.sy, Math.max(this.map.cam.zoom, 2)); this.map.ping(p); }
      const toast = e.target.closest('.toast[data-loc]');
      if (toast && this.map) { const p = +toast.dataset.loc; const wp = this.world.provinces[p]; this.map.centerOn(wp.sx, wp.sy, Math.max(this.map.cam.zoom, 2)); this.map.ping(p); }
    });
    // panel body delegation
    const body = $('#panel-body');
    body.addEventListener('click', (e) => this.onPanelClick(e));
    body.addEventListener('input', (e) => this.onPanelInput(e));
    body.addEventListener('change', (e) => this.onPanelChange(e));
    // timeline
    const sl = $('#tl-slider');
    sl.addEventListener('input', () => this.showHistory(+sl.value));
    $('#tl-live').addEventListener('click', () => this.exitHistory());
    $('#tl-play').addEventListener('click', () => this.toggleReplay());
    window.addEventListener('resize', () => { if (this.map) { this.map.resize(); } });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.save(); });
    window.addEventListener('pagehide', () => this.save());
    // remember when the viewer last touched anything (ambient map animation pauses when idle)
    this.lastInput = performance.now();
    for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) window.addEventListener(ev, () => { this.lastInput = performance.now(); }, { passive: true });
    const wake = () => { if (this.prefs.music && this.sim && !(this.music && this.music.on)) this.applyMusic(); };
    window.addEventListener('pointerdown', wake, { passive: true }); window.addEventListener('keydown', wake);
    window.addEventListener('keydown', (e) => {
      if (e.target.closest('input, select, textarea')) return;
      const k = e.key;
      if (k >= '1' && k <= '9') { const m = MAP_MODES[+k - 1]; if (m) this.setMode(m.key); }
      if (k === '0') this.setMode(MAP_MODES[9].key);
      if (k === 'Escape') { this.cancelPower(); this.exitHistory(); }
      if (k === '+' || k === '=') this.map && this.map.zoomBy(1.4);
      if (k === '-') this.map && this.map.zoomBy(1 / 1.4);
    });
  }

  // ------------------------------------------------------------------ overlay & start screen
  showOverlay(html) {
    stopSong();
    $('#overlay-card').style.width = '';
    $('#overlay-card').onclick = null;
    $('#overlay-card').innerHTML = html;
    $('#overlay').hidden = false;
  }
  hideOverlay() { stopSong(); $('#overlay').hidden = true; }

  async showStart() {
    this.save();
    let worlds = [];
    try { worlds = await listWorlds(); } catch (e) { /* ignore */ }
    const now = Date.now();
    const cards = worlds.map((w) => {
      const rate = currentRate(w.clock);
      const yearNow = w.mode === 'living' ? yearOf(Math.floor(monthsAt(w.clock, now))) : yearOf(w.lastTick || 0);
      return `<div class="world-card"><div class="wc-main"><div class="wc-name">${esc(w.name)}</div>
        <div class="wc-meta">${w.mode === 'living' ? `Living world · ${rate} years/day · now around Year ${fmtInt(yearNow)}` : `Sandbox · paused at Year ${fmtInt(yearNow)}`} · ${esc(w.lastEra || 'Iron Age')} · created ${new Date(w.created).toLocaleDateString()}</div></div>
        <button class="btn primary small" data-open="${w.id}">Open</button><button class="btn small danger" data-del="${w.id}" title="Delete this world">✕</button></div>`;
    }).join('');
    const sizes = Object.keys(WORLD_SIZES).map((s) => `<option value="${s}" ${s === 'medium' ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('');
    this.showOverlay(`
      <h1>Living World</h1>
      <p class="lede">A fictional world whose peoples live, trade, pray, invent, fight and die. History begins in the Iron Age. One real day is ten years of history, and the world keeps aging while you are away: when you come back, it fast-forwards through everything you missed.</p>
      ${worlds.length ? `<h3>Your worlds</h3><div class="worlds">${cards}</div>` : ''}
      <div class="new-world">
        <h3>Create a new world</h3>
        <div class="grid2">
          <div class="field"><label for="nw-name">Name (optional)</label><input id="nw-name" maxlength="40" placeholder="random"></div>
          <div class="field"><label for="nw-seed">Seed (optional)</label><input id="nw-seed" maxlength="40" placeholder="random"><span class="hint">Same seed, same map.</span></div>
          <div class="field"><label for="nw-size">Size</label><select id="nw-size">${sizes}</select></div>
          <div class="field"><label for="nw-land">Land</label><select id="nw-land"><option value="0.3">Archipelago (30%)</option><option value="0.4" selected>Balanced (40%)</option><option value="0.5">Continents (50%)</option></select></div>
          <div class="field"><label for="nw-mode">Kind of world</label><select id="nw-mode"><option value="living" selected>Living — runs in real time, even when closed</option><option value="sandbox">Sandbox — only runs while open, any speed</option></select></div>
          <div class="field"><label for="nw-rate">Speed of time (living)</label><select id="nw-rate">${RATE_PRESETS.map((r) => `<option value="${r.rate}" ${r.rate === 10 ? 'selected' : ''}>${r.label}</option>`).join('')}</select></div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
          <button class="btn primary" id="nw-go">Create world</button>
          <label class="btn" style="display:inline-flex;align-items:center;gap:6px">Import save<input type="file" id="nw-import" accept=".gz,.json,.lwsave" hidden></label>
          ${this.sim ? '<button class="btn" id="nw-cancel">Back to my world</button>' : ''}
        </div>
        <p id="nw-msg" class="hot" role="status">${this.bootError ? esc(this.bootError) : ''}</p>
        <p class="muted" style="font-size:12px;margin-top:10px">Saved in this browser (${storageKind()}). Use Settings → Export to keep a backup or move a world to another device.</p>
      </div>`);
    const card = $('#overlay-card');
    card.onclick = async (e) => {
      const o = e.target.closest('[data-open]');
      if (o) {
        try { await this.openWorld(o.dataset.open); } catch (err) { console.error(err); this.bootError = err.message; this.showStart(); }
        return;
      }
      const d = e.target.closest('[data-del]');
      if (d) {
        if (!d.dataset.armed) { d.dataset.armed = '1'; d.textContent = 'Really delete?'; setTimeout(() => { if (d.isConnected) { delete d.dataset.armed; d.textContent = '✕'; } }, 4000); return; }
        await deleteWorld(d.dataset.del);
        cloudDelete(d.dataset.del);
        if (this.meta && this.meta.id === d.dataset.del) { this.detach(); }
        this.showStart();
        return;
      }
      if (e.target.id === 'nw-go') {
        await this.createWorld({
          name: $('#nw-name').value.trim(), seed: $('#nw-seed').value.trim(), size: $('#nw-size').value,
          landFraction: +$('#nw-land').value, mode: $('#nw-mode').value, rate: +$('#nw-rate').value,
        });
      }
      if (e.target.id === 'nw-cancel') this.hideOverlay();
    };
    const imp = $('#nw-import');
    if (imp) imp.onchange = async () => {
      const f = imp.files[0];
      if (!f) return;
      try {
        const obj = await importFile(f);
        const meta = obj.meta;
        meta.id = 'w' + Date.now().toString(36);
        meta.lastOpened = Date.now();
        await saveWorld(meta, obj.state);
        await this.openWorld(meta.id);
      } catch (err) { const m = $('#nw-msg'); if (m) m.textContent = 'Could not import: ' + err.message; }
    };
  }

  async createWorld(o) {
    this.showOverlay(`<h1>Creating a world</h1><p class="lede">Raising mountains, carving rivers, scattering peoples across the land…</p><div class="spinner"></div>`);
    await nextFrame();
    const seed = o.seed || Math.random().toString(36).slice(2, 10);
    const gen = { size: o.size || 'medium', landFraction: o.landFraction || 0.4, genVersion: 1 };
    const world = generateWorld(seed, gen);
    gen.fingerprint = worldFingerprint(world);
    const sim = createInitialState(world, { worldName: o.name || undefined });
    const now = Date.now();
    const meta = {
      id: 'w' + now.toString(36) + Math.random().toString(36).slice(2, 6),
      name: o.name || sim.state.worldName,
      seed, gen,
      created: now,
      mode: o.mode || 'living',
      clock: makeClock(now, 0, o.mode === 'sandbox' ? SANDBOX_SPEEDS[1].mpd / 12 : o.rate || 10),
      sandboxSpeed: 1,
      lastOpened: now,
      lastSeenTick: 0,
      lastSeenReal: now,
      lastTick: 0,
      lastEra: ERAS[0].name,
    };
    sim.state.worldName = meta.name;
    await saveWorld(meta, sim.state);
    this.attach(world, sim, meta);
    this.hideOverlay();
    this.toast({ cat: 'world', text: `Welcome to ${esc(meta.name)}. The Iron Age has begun. ${meta.mode === 'living' ? `Time flows at ${currentRate(meta.clock)} years per real day — come back later to see what happened.` : 'Use the speed buttons at the top to let history run.'}`, loc: -1, t: 0 }, true);
  }

  async openWorld(id) {
    this.showOverlay(`<h1>Opening world</h1><p class="lede">Redrawing the map from the old charts…</p><div class="spinner"></div>`);
    await nextFrame();
    const res = await loadWorld(id);
    if (!res) throw new Error('World not found');
    const { meta, state } = res;
    const world = generateWorld(meta.seed, meta.gen);
    if (meta.gen.fingerprint && meta.gen.fingerprint !== worldFingerprint(world)) {
      throw new Error('This world was saved by a version of Living World that drew a different map, so it cannot be opened safely here.');
    }
    if (world.provinces.length !== state.provinces.length) throw new Error('This save does not match its map.');
    const sim = new Simulation(world, state);
    this.attach(world, sim, meta);
    this.hideOverlay();
  }

  detach() {
    this.running = false;
    this.sim = null; this.world = null; this.meta = null;
    if (this.map) { this.map = null; }
  }

  attach(world, sim, meta) {
    this.running = false;
    this.world = world;
    this.sim = sim;
    this.meta = meta;
    this.rd = prepareRenderData(world);
    if (this.map) this.map.canvas.replaceWith(this.map.canvas.cloneNode(false));
    const canvas = $('#map');
    this.map = new MapView(canvas, world, this.rd, this);
    this.map.showLabels = this.prefs.labels;
    this.map.showRoutes = this.prefs.routes;
    this.map.showArmies = this.prefs.armies;
    this.map.showSeasons = this.prefs.seasons;
    this.map.showTraffic = this.prefs.traffic;
    this.map.setMode(this.prefs.mode || 'political');
    this.updateModeButtons();
    sim.onEvent = (ev) => this.onSimEvent(ev);
    this.nav = [];
    this.history = null;
    this.awaySummary = '';
    this.lastOwnerV = -1; this.lastNameV = -1; this.lastRouteV = -1;
    $('#world-name').textContent = meta.name;
    document.title = `${meta.name} — Living World`;
    meta.lastOpened = Date.now();
    // sandbox worlds resume where they stopped
    if (meta.mode === 'sandbox') anchor(meta.clock, Date.now(), sim.state.tick);
    // catch up?
    const target = this.targetTick();
    const behind = target - sim.state.tick;
    if (behind > 1) this.startCatchup(behind);
    else this.catchup = null;
    this.renderSpeed();
    this.setTab(this.tab === 'inspect' ? 'world' : this.tab);
    this.lastSave = performance.now();
    if (!this.running) { this.running = true; requestAnimationFrame((t) => this.loop(t)); }
  }

  targetTick() {
    if (!this.meta) return 0;
    return Math.floor(monthsAt(this.meta.clock, Date.now()));
  }

  /** fraction of the current month elapsed since a given tick (for animations) */
  monthFraction(fromTick) {
    if (this.catchup) return 1;
    const m = monthsAt(this.meta.clock, Date.now());
    return m - fromTick;
  }

  // ------------------------------------------------------------------ catch-up (time-lapse of missed history)
  startCatchup(behind) {
    const st = this.sim.state;
    const away = Date.now() - (this.meta.lastSeenReal || Date.now());
    this.catchup = {
      from: st.tick, to: st.tick + behind, startReal: performance.now(), skip: false,
      feed: [], counts: {}, big: [], fromPop: st.provinces.reduce((s, p) => s + p.pop, 0),
      fromNations: this.sim.aliveNations().length, founded: 0, fell: 0, away,
    };
    this.renderCatchup(true);
  }

  renderCatchup(first) {
    const c = this.catchup;
    if (!c) return;
    let el = $('#catchup');
    if (!el) {
      el = document.createElement('div');
      el.id = 'catchup';
      el.className = 'catchup';
      $('#map-wrap').appendChild(el);
      $('#map-wrap').classList.add('catching');
      el.addEventListener('click', (e) => { if (e.target.id === 'cu-skip') { c.skip = true; e.target.disabled = true; e.target.textContent = 'Racing through time…'; } });
    }
    const st = this.sim.state;
    const done = st.tick - c.from, total = c.to - c.from;
    const pct = total > 0 ? (done / total) * 100 : 100;
    if (first) {
      const awayTxt = this.meta.mode === 'living' && c.away > 60000 ? `You were away for ${describeReal(c.away)}. ` : '';
      el.innerHTML = `<div class="cu-head"><b>${awayTxt}${describeSpan(total)} of history to catch up on</b><button class="btn small" id="cu-skip">Skip the time-lapse</button></div>
        <div class="catch-year" id="cu-year"></div><div class="progress"><span id="cu-bar"></span></div><ul class="catch-feed" id="cu-feed"></ul>`;
    }
    const y = $('#cu-year');
    if (y) y.textContent = `Year ${fmtInt(yearOf(st.tick))} · ${ERAS[this.sim.worldEra].name}`;
    const bar = $('#cu-bar');
    if (bar) bar.style.width = pct.toFixed(1) + '%';
    const feed = $('#cu-feed');
    if (feed && c.feed.length) {
      for (const ev of c.feed.splice(0)) {
        const li = document.createElement('li');
        li.innerHTML = `<span class="ev-date">Y${yearOf(ev.t)}</span> ${markup(ev.text)}`;
        feed.prepend(li);
      }
      while (feed.children.length > 7) feed.lastChild.remove();
    }
  }

  finishCatchup() {
    const c = this.catchup;
    this.catchup = null;
    const el = $('#catchup');
    if (el) el.remove();
    $('#map-wrap').classList.remove('catching');
    if (!c) return;
    const st = this.sim.state;
    const years = Math.round((st.tick - c.from) / 12);
    if (years >= 1) {
      const pop = st.provinces.reduce((s, p) => s + p.pop, 0);
      const counts = c.counts;
      const big = c.big.slice(-14).reverse();
      const awayTxt = this.meta.mode === 'living' && c.away > 60000 ? `You were away for ${describeReal(c.away)}: ` : '';
      { const got = checkMilestones(this, true); if (years >= 100) this.achieve('away');
        if (got.length) setTimeout(() => this.toast({ cat: 'world', text: `<b>🏆 ${got.length} new milestone${got.length === 1 ? '' : 's'} while you were away:</b> ${got.map((m) => esc(m.name)).join(', ')}`, loc: -1 }, true), 1500); }
      this.awaySummary = `<div class="away"><button class="close" data-close-away aria-label="Dismiss">✕</button><h3>While you were away</h3>
        <p>${awayTxt}<b>${fmtInt(years)} years</b> passed, from Year ${fmtInt(yearOf(c.from))} to Year ${fmtInt(yearOf(st.tick))}.
        Population ${pop >= c.fromPop ? 'grew' : 'fell'} from ${fmtPop(c.fromPop)} to ${fmtPop(pop)}. ${plural(c.founded, 'new realm')} arose and ${c.fell} fell.
        ${counts.warStart ? `${plural(counts.warStart, 'war')} began.` : ''} ${counts.plagueStart ? `${plural(counts.plagueStart, 'epidemic')} broke out.` : ''}</p>
        ${big.length ? `<ul class="chron">${big.map((e) => eventHTML(st, e)).join('')}</ul>` : ''}</div>`;
      this.setTab('world');
    }
    this.map.invalidate('all');
    this.save().then(() => this.cloudPush(true));
  }

  // ------------------------------------------------------------------ main loop
  loop(now) {
    if (!this.running || !this.sim) return;
    try {
      this.tickSim(now);
      this.updateMap(now);
      this.updateTopbar();
      if (now - this.lastPanel > (this.catchup ? 1500 : 1000) && this.sim.state.tick !== this.panelTick) this.refreshPanel(false);
      if (now - this.lastSave > AUTOSAVE_MS && !this.catchup) this.save();
      this.drainToasts(now);
      if (!this.catchup && now - (this._msT || 0) > 2500) { this._msT = now; checkMilestones(this); }
    } catch (e) {
      console.error(e);
    }
    requestAnimationFrame((t) => this.loop(t));
  }

  tickSim(now) {
    const sim = this.sim;
    if (this.replay) this.stepReplay(now);
    const target = this.targetTick();
    if (target <= sim.state.tick) return;
    const behind = target - sim.state.tick;
    if (!this.catchup && behind > 24) this.startCatchup(behind);
    const budget = this.catchup ? (this.catchup.skip ? 140 : 30) : 12;
    const t0 = performance.now();
    let n = 0;
    while (sim.state.tick < target && performance.now() - t0 < budget) { sim.step(); n++; }
    if (this.catchup) {
      this.catchup.to = Math.max(this.catchup.to, target);
      if (now - (this._lastCU || 0) > 120 || sim.state.tick >= target) { this._lastCU = now; this.renderCatchup(false); }
      if (sim.state.tick >= target) this.finishCatchup();
    }
  }

  updateMap(now) {
    const sim = this.sim;
    const map = this.map;
    if (!map) return;
    const throttle = this.catchup ? (this.catchup.skip ? 1200 : 220) : 0;
    if (!this.history) {
      const changed = sim.ownerVersion !== this.lastOwnerV || sim.nameVersion !== this.lastNameV;
      if (changed && now - (this._lastVec || 0) >= throttle) {
        this.lastOwnerV = sim.ownerVersion; this.lastNameV = sim.nameVersion;
        this._lastVec = now;
        map.invalidate('all');
      } else if (sim.state.tick !== this._lastOverlayTick && now - (this._lastOv || 0) >= Math.max(throttle, ['plague', 'population', 'unrest', 'development', 'trade'].includes(map.mode) ? 400 : 3000)) {
        this._lastOverlayTick = sim.state.tick;
        this._lastOv = now;
        map.invalidate('overlay');
      }
    }
    // only keep redrawing while something visibly moves (saves battery when the world is left open)
    let moving = false;
    if (!this.catchup && !this.history && map.showArmies) {
      for (const id in sim.state.armies) { const a = sim.state.armies[id]; if (a.fromProv != null && a.fromProv !== a.prov && this.monthFraction(a.movedAt) < 1) { moving = true; break; } }
    }
    const animate = !this.catchup && !this.history && (moving || (map.mode === 'trade' && map.showRoutes && sim.state.routes.length > 0) || (map.mode === 'plague' && sim.activeDiseases.size > 0));
    // ships and caravans: gentle ambient motion at a lower frame rate
    const traffic = !animate && !this.catchup && !this.history && map.showRoutes && map.showTraffic && sim.state.routes.length > 0 && now - (this.lastInput || 0) < 180000 && map.routesVisible();
    map.frame(now, (animate && now - (this._lastAnim || 0) > 50) || (traffic && now - (this._lastAnim || 0) > 90) ? (this._lastAnim = now, true) : false);
  }

  updateTopbar() {
    const st = this.sim.state;
    let tick = st.tick, frac = 0;
    if (!this.catchup && !this.history && !this.replay) {
      const m = monthsAt(this.meta.clock, Date.now());
      frac = clamp(m - st.tick, 0, 0.999);
    }
    if (this.history) { tick = (this.history.year - 1) * 12; frac = 0; }
    const month = tick % 12;
    const day = Math.floor(frac * DAYS_PER_MONTH) + 1;
    const txt = this.history ? `Year ${fmtInt(this.history.year)}` : `${day} ${MONTHS[month]}, Year ${fmtInt(yearOf(tick))}`;
    if (txt !== this._dateTxt) { $('#date').textContent = txt; this._dateTxt = txt; }
    let eraTxt = ERAS[this.sim.worldEra].name;
    if (this.history) { const p = periodAt(st, this.history.year); eraTxt = p ? p.name : ''; }
    if (eraTxt !== this._eraTxt) { $('#era-badge').textContent = eraTxt; this._eraTxt = eraTxt; }
    const bar = $('#month-bar span');
    if (bar) bar.style.width = (frac * 100).toFixed(1) + '%';
    if (st.tick !== this._popTick) {
      this._popTick = st.tick;
      const pop = st.provinces.reduce((s, p) => s + p.pop, 0);
      $('#top-pop').innerHTML = `<b>${fmtPop(pop)}</b> people · <b>${this.sim.aliveNations().length}</b> nations · <b>${this.sim.activeWars.size}</b> wars`;
      // timeline slider follows the present
      const sl = $('#tl-slider');
      const y = yearOf(st.tick);
      if (+sl.max !== y) { sl.max = String(y); if (!this.history) sl.value = String(y); this.renderEraTicks(); }
      if (!this.history) $('#tl-label').textContent = `Year ${fmtInt(y)}`;
    }
  }

  renderEraTicks() {
    const el = $('#tl-eras');
    if (!el || !this.sim) return;
    const st = this.sim.state;
    const maxY = Math.max(2, yearOf(st.tick));
    const big = st.events.filter((e) => e.imp >= 5 && e.k !== 'omen').slice(-80).map((e) => {
      const y = yearOf(e.t);
      return `<span class="tl-ev" style="left:${((y - 1) / (maxY - 1)) * 100}%"></span>`;
    }).join('');
    el.innerHTML = big + st.eraHistory.filter((e) => e.tick > 0).map((e) => {
      const y = yearOf(e.tick);
      return `<span class="tl-era" style="left:${((y - 1) / (maxY - 1)) * 100}%;background:${ERAS[e.era].color}" title="${esc(ERAS[e.era].name)} from Year ${fmtInt(y)}"></span>`;
    }).join('');
  }

  renderSpeed() {
    const el = $('#speed');
    const m = this.meta;
    if (!m) { el.innerHTML = ''; return; }
    if (m.mode === 'living') {
      const rate = currentRate(m.clock);
      el.innerHTML = `<span class="live-pill ${this.catchup ? 'catch' : ''}" title="This world runs in real time, even while closed"><span class="dot"></span>LIVE · ${rate === 10 ? '1 day = 10 years' : `${rate} years/day`}</span>`;
    } else {
      el.innerHTML = SANDBOX_SPEEDS.map((s, i) => `<button data-speed="${i}" class="${m.sandboxSpeed === i ? 'on' : ''}">${i === 0 ? '❚❚' : s.label}</button>`).join('');
      el.onclick = (e) => {
        const b = e.target.closest('[data-speed]');
        if (!b) return;
        m.sandboxSpeed = +b.dataset.speed;
        anchor(m.clock, Date.now(), this.sim.state.tick);
        setRate(m.clock, Date.now(), SANDBOX_SPEEDS[m.sandboxSpeed].mpd / 12);
        this.renderSpeed();
      };
    }
  }

  /** download cloud worlds that are newer than (or missing from) this browser */
  async cloudPull(localWorlds) {
    const list = await cloudList();
    if (!list) { this.cloudStatus = 'off'; return false; }
    this.cloudStatus = 'on';
    let changed = false;
    for (const cw of list) {
      const local = localWorlds.find((w) => w.id === cw.id);
      if (local && (local.lastTick || 0) >= cw.tick) continue;
      const res = await cloudLoad(cw.id);
      if (!res) continue;
      if (local) res.meta.lastOpened = Math.max(local.lastOpened || 0, res.meta.lastOpened || 0);
      await saveWorld(res.meta, res.state);
      changed = true;
    }
    return changed;
  }

  async cloudPush(force = false) {
    if (!this.sim || !this.meta || this.cloudBusy || this.catchup) return;
    if (!force && Date.now() - (this.lastCloud || 0) < 10 * 60 * 1000) return;
    const ctx = await cloudContext();
    if (!ctx) { this.cloudStatus = 'off'; return; }
    this.cloudBusy = true;
    this.lastCloud = Date.now();
    const res = await cloudSave(this.meta, this.sim.state);
    this.cloudBusy = false;
    this.cloudStatus = res === 'ok' ? 'on' : res === 'unavailable' ? 'off' : 'error';
    this.cloudMsg = res === 'ok' ? `Synced at ${new Date().toLocaleTimeString()}` : res;
    if (this.tab === 'settings') this.refreshPanel(true);
  }

  async save() {
    if (!this.sim || !this.meta || this.catchup) return;
    this.lastSave = performance.now();
    const m = this.meta;
    m.lastTick = this.sim.state.tick;
    m.lastEra = ERAS[this.sim.worldEra].name;
    m.lastSeenReal = Date.now();
    m.lastSeenTick = this.sim.state.tick;
    if (m.mode === 'sandbox') anchor(m.clock, Date.now(), this.sim.state.tick);
    try { await saveWorld(m, this.sim.state); } catch (e) { console.warn('save failed', e); }
    this.cloudPush(false);
  }

  // ------------------------------------------------------------------ events & toasts
  onSimEvent(ev) {
    const c = this.catchup;
    if (c) {
      c.counts[ev.cat] = (c.counts[ev.cat] || 0) + 1;
      if (ev.k === 'war_start') c.counts.warStart = (c.counts.warStart || 0) + 1;
      if (ev.k === 'plague_start') c.counts.plagueStart = (c.counts.plagueStart || 0) + 1;
      if (ev.k === 'nation_new') c.founded++;
      if (ev.k === 'nation_fall') c.fell++;
      if (ev.imp >= 4) { c.big.push(ev); if (c.big.length > 60) c.big.shift(); }
      if (ev.imp >= (c.skip ? 5 : 4)) c.feed.push(ev);
      return;
    }
    const followed = this.meta && this.meta.follow && this.meta.follow.length && ev.n.some((id) => this.meta.follow.includes(id));
    if (this.prefs.toasts && (ev.imp >= this.prefs.toastImp || (followed && ev.imp >= 2))) this.toastQueue.push(ev);
    if (ev.loc >= 0 && ev.imp >= 3 && this.map) this.map.ping(ev.loc, ev.cat === 'war' ? '255,80,60' : ev.cat === 'plague' ? '150,230,60' : '255,230,120');
  }

  drainToasts(now) {
    if (!this.toastQueue.length || now - (this._lastToast || 0) < 900) return;
    this._lastToast = now;
    const ev = this.toastQueue.shift();
    this.toast(ev);
    if (this.toastQueue.length > 6) this.toastQueue.splice(0, this.toastQueue.length - 6);
  }

  toast(ev, raw = false) {
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = `toast cat-${ev.cat}`;
    if (ev.loc >= 0) el.dataset.loc = ev.loc;
    el.innerHTML = `${ev.t ? `<span class="t-year">Year ${yearOf(ev.t)}</span>` : ''}${raw ? ev.text : markup(ev.text)}`;
    box.prepend(el);
    while (box.children.length > 4) box.lastChild.remove();
    setTimeout(() => { el.style.transition = 'opacity 0.6s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 700); }, raw ? 14000 : 9000);
  }

  // ------------------------------------------------------------------ map interaction
  setMode(mode) {
    if (!this.map) return;
    this.map.setMode(mode);
    this.prefs.mode = mode;
    this.savePrefs();
    this.updateModeButtons();
  }

  updateModeButtons() {
    const mode = this.map ? this.map.mode : this.prefs.mode;
    $$('#modes [data-mode]').forEach((b) => { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); });
    this.renderLegend();
  }

  renderLegend() {
    const el = $('#legend');
    const mode = this.map ? this.map.mode : 'political';
    const m = MAP_MODES.find((x) => x.key === mode);
    const ramps = {
      population: ['linear-gradient(90deg,#fff7ec,#fdd49e,#fc8d59,#d7301f,#7f0000)', 'sparse', 'crowded'],
      development: ['linear-gradient(90deg,#f0f9e8,#bae4bc,#7bccc4,#2b8cbe,#084081)', 'poor', 'rich'],
      unrest: ['linear-gradient(90deg,#1a9850,#91cf60,#fee08b,#fc8d59,#d73027)', 'calm', 'rebellious'],
      plague: ['linear-gradient(90deg,#ffffb4,#ffbe3c,#e63c1e,#78001e)', 'few sick', 'ravaged'],
      trade: ['linear-gradient(90deg,#fff4c8,#f0be50,#be6e14,#6e320a)', 'little', 'great hub'],
    };
    let html = `<div class="lg-title">${esc(m ? m.name : '')}</div>`;
    if (ramps[mode]) html += `<div class="lg-ramp" style="background:${ramps[mode][0]}"></div><div class="lg-row"><span>${ramps[mode][1]}</span><span>${ramps[mode][2]}</span></div>`;
    else if (mode === 'era') html += ERAS.slice(0, Math.max(2, (this.sim ? this.sim.worldEra : 0) + 1)).map((e) => `<div><span class="sw" style="background:${e.color}"></span>${e.name}</div>`).join('');
    else if (mode === 'diplomacy') html += `<div><span class="sw" style="background:#f0c83c"></span>selected</div><div><span class="sw" style="background:#28a046"></span>ally</div><div><span class="sw" style="background:#c81e1e"></span>at war</div><div><span class="sw" style="background:#e68c32"></span>truce</div><div class="muted">click a nation first</div>`;
    else if (mode === 'known') html += `<div><span class="sw" style="background:#d6c4a0"></span>unknown lands (terra incognita)</div><div class="muted">${this.map && this.map.selectedNation() ? `as known to ${esc(this.map.selectedNation().name)}` : 'click a nation first'}</div>`;
    else if (mode === 'political') html += `<div class="muted">Uncoloured land: tribes with no state. Stripes: occupied in war.</div>`;
    else if (mode === 'terrain') html += `<div class="muted">Mountains, forests, deserts and rivers.</div>`;
    else html += `<div class="muted">${esc(m ? m.hint : '')}</div>`;
    el.innerHTML = html;
  }

  onHover(p, x, y) {
    const tip = $('#tooltip');
    if (p < 0 || !this.sim) { tip.hidden = true; return; }
    const st = this.sim.state;
    const pr = st.provinces[p];
    const ownerId = this.history ? this.map.history.owner[p] : pr.owner;
    const owner = ownerId >= 0 ? st.nations[ownerId] : null;
    const cul = st.cultures[pr.culture], rel = st.religions[pr.religion];
    let extra = '';
    const mode = this.map.mode;
    if (mode === 'plague') {
      for (const did of this.sim.activeDiseases) { const d = st.diseases[did]; if (d && d.I && d.I[p] > 0.0005) extra += `<div>${esc(d.name)}: ${fmtPct(d.I[p], 1)} sick</div>`; }
    } else if (mode === 'unrest') extra = `<div>Unrest ${Math.round(pr.unrest)}</div>`;
    else if (mode === 'development') extra = `<div>Development ${pr.dev.toFixed(1)}</div>`;
    else if (mode === 'trade') extra = `<div>Trade ${pr.trade.toFixed(1)}</div>`;
    else if (mode === 'era' && owner) extra = `<div>${ERAS[owner.era].name}</div>`;
    else if (mode === 'diplomacy' && owner) { const s = this.map.selectedNation(); if (s && s !== owner) extra = `<div>Opinion of ${esc(s.name)}: ${Math.round(s.rel[owner.id] || 0)}</div>`; }
    tip.innerHTML = `<h4>${esc(pr.name)}</h4><div>${owner ? `${flagSVG(owner.flag, 16, 11, 'flag mini')}${esc(owner.name)}` : '<span class="muted">Tribal lands</span>'}</div>
      <div class="muted">${fmtPop(pr.pop)} people · ${esc(cul ? cul.name : '')} · ${esc(rel ? rel.name : '')}</div>${extra}${pr.occ >= 0 && st.nations[pr.occ] ? `<div class="hot">Occupied by ${esc(st.nations[pr.occ].name)}</div>` : ''}`;
    tip.hidden = false;
    this.onHoverMove(x, y);
  }

  onHoverMove(x, y) {
    const tip = $('#tooltip');
    if (tip.hidden) return;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const W = this.map.cssW, H = this.map.cssH;
    tip.style.left = Math.min(W - w - 8, x + 14) + 'px';
    tip.style.top = Math.min(H - h - 8, y + 14) + 'px';
  }

  onMapClick(p, e) {
    if (this.power && POWERS.find((x) => x.key === this.power.key).target === 'province') {
      if (p < 0) return;
      const msg = applyPower(this.sim, this.power.key, p);
      this.achieve('power');
      this.map.ping(p, '190,120,255');
      this.toast({ cat: 'divine', text: esc(msg), loc: p, t: this.sim.state.tick }, true);
      this.cancelPower();
      this.map.invalidate('all');
      this.refreshPanel(true);
      return;
    }
    if (p < 0) { this.map.selected = null; this.map.invalidate('overlay'); return; }
    const st = this.sim.state;
    const sel = this.map.selected;
    const owner = this.history ? this.map.history.owner[p] : st.provinces[p].owner;
    if (sel && sel.kind === 'v' && sel.id === p && owner >= 0) this.navigate('n', owner, { noCenter: true });
    else this.navigate('v', p, { noCenter: true });
    if (window.innerWidth <= 900) $('#panel').classList.add('open');
  }

  navigate(kind, id, opts = {}) {
    if (!this.sim) return;
    const st = this.sim.state;
    this.nav.push({ kind, id });
    if (this.nav.length > 40) this.nav.shift();
    // map selection & focus
    const W = this.world.provinces;
    let focus = -1;
    if (kind === 'v') { this.map.selected = { kind, id }; focus = id; }
    else if (kind === 'n') { this.map.selected = { kind, id }; const n = st.nations[id]; if (n) focus = n.capital; }
    else if (kind === 'c' || kind === 'r') { this.map.selected = { kind, id }; if (kind === 'r' && st.religions[id]) focus = st.religions[id].holy; }
    else if (kind === 'w') { this.map.selected = { kind, id }; const w = st.wars[id]; if (w) focus = w.goal >= 0 ? w.goal : (st.nations[w.defLeader] ? st.nations[w.defLeader].capital : -1); }
    else if (kind === 'd') { const d = st.diseases[id]; if (d) focus = d.origin; }
    else if (kind === 'p') { const p = st.people[id]; if (p && p.birthplace >= 0) focus = p.birthplace; }
    else if (kind === 'f') { const pid = Math.floor(id / 100); if (st.provinces[pid]) { this.map.selected = { kind: 'v', id: pid }; focus = pid; } }
    if (this.map.mode === 'diplomacy' || this.map.mode === 'known' || kind === 'v' || kind === 'n') { this.map.invalidate('overlay'); this.renderLegend(); }
    this.map.dirty = true;
    if (focus >= 0 && !opts.noCenter) {
      const wp = W[focus];
      this.map.centerOn(wp.sx, wp.sy, Math.max(this.map.cam.zoom, kind === 'n' ? 1.2 : 1.6));
      this.map.ping(focus);
    }
    this.setTab('inspect');
    if (window.innerWidth <= 900) $('#panel').classList.add('open');
  }

  // ------------------------------------------------------------------ panel
  setTab(tab) {
    this.tab = tab;
    $$('.tabs [data-tab]').forEach((b) => { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-selected', String(b.dataset.tab === tab)); });
    this.refreshPanel(true);
  }

  refreshPanel(force) {
    if (!this.sim) return;
    const body = $('#panel-body');
    const now = performance.now();
    if (!force) {
      // don't disturb the user while they type or scroll lists that are not live
      if (['powers', 'settings'].includes(this.tab)) return;
      if (document.activeElement && body.contains(document.activeElement) && document.activeElement.matches('input,select')) return;
    }
    this.lastPanel = now;
    this.panelTick = this.sim.state.tick;
    const scroll = body.scrollTop;
    let html = '';
    switch (this.tab) {
      case 'world': html = (this.prefs.helpSeen ? '' : `<div class="away help"><button class="close" data-close-help aria-label="Dismiss">✕</button><h3>How this world works</h3>${HELP_HTML}</div>`) + worldPanel(this); break;
      case 'chronicle': html = this.chronicleHTML(); break;
      case 'nations': html = nationsPanel(this, this.nationSort, this.nationDead); break;
      case 'inspect': {
        const cur = this.nav[this.nav.length - 1];
        html = (this.nav.length > 1 ? `<div class="back-row"><button class="btn small" data-back>← Back</button></div>` : '') + (cur ? inspector(this, cur.kind, cur.id) : '<p class="muted">Click anything on the map, or any highlighted name, to inspect it.</p>');
        break;
      }
      case 'stats': html = this.statsHTML(); break;
      case 'powers': html = this.powersHTML(); break;
      case 'settings': html = this.settingsHTML(); break;
    }
    body.innerHTML = html;
    if (!force) body.scrollTop = scroll; else if (this._lastTabRendered !== this.tab + JSON.stringify(this.nav[this.nav.length - 1] || '')) body.scrollTop = 0; else body.scrollTop = scroll;
    this._lastTabRendered = this.tab + JSON.stringify(this.nav[this.nav.length - 1] || '');
    if (this.tab === 'stats') this.drawCharts();
    const cn = $('#ch-nation');
    if (cn) {
      const n = this.sim.state.nations[+cn.dataset.nid];
      if (n && n.series) {
        const maxPop = Math.max(1, ...n.series.map((r) => r[1]));
        const maxProv = Math.max(1, ...n.series.map((r) => r[2]));
        lineChart(cn, [
          { values: n.series.map((r) => [r[0], r[1]]), color: '#9c3d1f', fill: 'rgba(156,61,31,0.12)' },
          { values: n.series.map((r) => [r[0], (r[2] / maxProv) * maxPop]), color: '#3f6c8f', width: 1.4 },
        ], {});
      }
    }
  }

  chronicleHTML() {
    const f = this.chron;
    const cats = Object.entries(CATS).map(([k, c]) => `<button data-cat="${k}" class="${!f.cats || f.cats.has(k) ? 'on' : ''}">${c.icon} ${c.name}</button>`).join('');
    const nat = f.nation != null ? this.sim.state.nations[f.nation] : null;
    return `${askHTML(this)}<div class="chron-tools">
        <input type="search" id="chron-q" placeholder="Search the chronicle…" value="${esc(f.q)}">
        <div class="seg"><button data-imp="1" class="${f.minImp === 1 ? 'on' : ''}">Everything</button><button data-imp="2" class="${f.minImp === 2 ? 'on' : ''}">Normal</button><button data-imp="3" class="${f.minImp === 3 ? 'on' : ''}">Notable</button><button data-imp="4" class="${f.minImp === 4 ? 'on' : ''}">Major only</button></div>
        <div class="cat-toggles">${cats}</div>
        ${nat ? `<div class="chk">Only ${esc(nat.name)} <button class="btn small" data-chron-clear>✕</button></div>` : ''}
      </div><div id="chron-list">${chroniclePanel(this, f)}</div>`;
  }

  statsHTML() {
    const st = this.sim.state;
    const nations = Object.values(st.nations);
    const biggest = nations.slice().sort((a, b) => b.peakProvs - a.peakProvs)[0];
    const oldest = nations.slice().sort((a, b) => ((b.alive ? st.tick : b.fell) - b.founded) - ((a.alive ? st.tick : a.fell) - a.founded))[0];
    const wars = Object.values(st.wars);
    const deadliestWar = wars.slice().sort((a, b) => (b.attLoss + b.defLoss) - (a.attLoss + a.defLoss))[0];
    const dis = Object.values(st.diseases);
    const deadliestDis = dis.slice().sort((a, b) => b.deaths - a.deaths)[0];
    const famous = Object.values(st.people).sort((a, b) => b.fame - a.fame).slice(0, 10);
    const longest = Object.values(st.people).filter((p) => p.reignStart != null && p.reignEnd != null).sort((a, b) => (b.reignEnd - b.reignStart) - (a.reignEnd - a.reignStart))[0];
    const top = (this.sim.aliveNations().map((id) => st.nations[id]).sort((a, b) => b.pop - a.pop).slice(0, 5));
    const colors = ['#c0392b', '#2e86c1', '#28b463', '#d68910', '#8e44ad'];
    let html = `<h2>The Ages of ${esc(st.worldName || this.meta.name)}</h2><p class="muted">A history of the world, written from its chronicle.</p>`;
    const periods = historyPeriods(st);
    if (periods.length) {
      const lastY = yearOf(st.tick);
      const span = Math.max(1, lastY - 1);
      html += `<h3>Periods of history</h3><div class="periods-strip" role="img" aria-label="Periods of history">${periods.map((p) => { const y1 = p.y1 ?? lastY; return `<span class="pb pc-${p.cls}" style="width:${Math.max(0.6, ((y1 - p.y0 + 1) / span) * 100)}%" title="${esc(p.name)} (Y${p.y0}–${p.y1 ?? 'now'})" data-year="${Math.min(lastY, Math.round((p.y0 + y1) / 2))}"></span>`; }).join('')}</div>`;
      html += `<ol class="periods">${periods.slice().reverse().map((p) => `<li class="pc-${p.cls}"><button class="linkish" data-year="${Math.min(lastY, Math.round((p.y0 + (p.y1 ?? lastY)) / 2))}" title="See the map in this period">${esc(p.name)}</button> <span class="muted">Y${p.y0}–${p.y1 ?? 'today'}</span><br><span class="pd">${markup(p.desc)}</span></li>`).join('')}</ol>`;
    }
    html += `<h3>The streams of history</h3><p class="muted" style="font-size:12px;margin-top:-2px">Each stream is one of the great powers; its thickness is its share of their combined people. Click one to see it in that year.</p><canvas class="chart histomap" id="ch-histomap"></canvas><button class="btn small" data-enlarge-histomap>⤢ Enlarge</button>`;
    html += worldHistoryHTML(this);
    html += `<h3>World population</h3><canvas class="chart" id="ch-pop"></canvas>`;
    html += `<h3>Number of nations</h3><canvas class="chart" id="ch-nat"></canvas>`;
    html += `<h3>Today's great powers through time</h3><canvas class="chart tall" id="ch-top"></canvas><div class="chart-legend">${top.map((n, i) => `<span><span class="sw" style="background:${colors[i]}"></span>${esc(n.name)}</span>`).join('')}</div>`;
    html += `<h3>Faiths through time</h3><p class="muted" style="font-size:12px;margin-top:-2px">The great religions' share of the world's believers (recorded from this version on).</p><canvas class="chart histomap" id="ch-faiths"></canvas>`;
    html += `<h3>Climate</h3><canvas class="chart" id="ch-clim"></canvas>`;
    html += `<h3>Records</h3>`;
    if (biggest) html += `<div class="kv"><span class="k">Greatest realm</span><span class="v">${nationLink(st, biggest.id)} — ${biggest.peakProvs} provinces at its height</span></div>`;
    if (oldest) html += `<div class="kv"><span class="k">Longest-lived</span><span class="v">${nationLink(st, oldest.id)} — ${Math.round(((oldest.alive ? st.tick : oldest.fell) - oldest.founded) / 12)} years</span></div>`;
    if (deadliestWar) html += `<div class="kv"><span class="k">Deadliest war</span><span class="v">${link('w', deadliestWar.id, deadliestWar.name)} — ${fmtInt(deadliestWar.attLoss + deadliestWar.defLoss)} dead</span></div>`;
    if (deadliestDis) html += `<div class="kv"><span class="k">Deadliest plague</span><span class="v">${link('d', deadliestDis.id, deadliestDis.name)} — ${fmtPop(deadliestDis.deaths)} dead</span></div>`;
    if (longest) html += `<div class="kv"><span class="k">Longest reign</span><span class="v">${link('p', longest.id, longest.title + ' ' + longest.name)} — ${Math.round((longest.reignEnd - longest.reignStart) / 12)} years</span></div>`;
    html += `<div class="kv"><span class="k">Chronicle</span><span class="v">${fmtInt(st.events.length)} entries kept · ${fmtInt(wars.length)} wars remembered · ${Object.keys(st.religions).length} faiths · ${Object.keys(st.cultures).length} peoples</span></div>`;
    html += `<h3>Most famous people</h3><ol class="list">${famous.map((p) => `<li>${link('p', p.id, (p.title ? p.title + ' ' : '') + p.name + (p.epithet ? ' ' + p.epithet : ''))} <span class="muted">${p.great || (p.titles[0] ? p.titles[0].t : '')}</span></li>`).join('')}</ol>`;
    // wonders of the world: the seven oldest still standing are "the Seven Wonders"
    const wonders = Object.values(st.wonders);
    if (wonders.length) {
      const standing = wonders.filter((w) => !w.destroyed).sort((a, b) => a.built - b.built);
      const lost = wonders.filter((w) => w.destroyed).sort((a, b) => b.destroyed - a.destroyed);
      const where = (w) => { const pr = st.provinces[w.prov]; const o = pr && pr.owner >= 0 ? st.nations[pr.owner] : null; return `${pr ? link('v', w.prov, pr.name) : '?'}${o ? ` <span class="muted">(${esc(o.name)})</span>` : ''}`; };
      const by = (w) => (w.by != null && st.people[w.by] ? ` by ${link('p', w.by, st.people[w.by].name)}` : '');
      html += `<h3>Wonders of the world</h3>`;
      if (standing.length >= 7) html += `<p class="muted" style="font-size:12px;margin-top:-2px">★ The Seven Wonders: the seven oldest that still stand.</p>`;
      html += `<ol class="list wonders">${standing.slice(0, 30).map((w, i) => `<li>${i < 7 && standing.length >= 7 ? '★ ' : ''}<b>${esc(w.name)}</b> <span class="muted">Y${yearOf(w.built)}</span><br><span style="font-size:12.5px">at ${where(w)}${by(w)}</span></li>`).join('')}</ol>`;
      if (lost.length) html += `<details class="lost-wonders"><summary>Lost wonders (${lost.length})</summary><ul class="list">${lost.slice(0, 40).map((w) => `<li><span class="muted">${esc(w.name)}</span> <span class="muted">· built Y${yearOf(w.built)}, destroyed Y${yearOf(w.destroyed)}</span></li>`).join('')}</ul></details>`;
    }
    this._chartTop = top.map((n, i) => ({ id: n.id, color: colors[i] }));
    return html;
  }

  drawCharts() {
    const st = this.sim.state;
    const stats = st.history.stats;
    const eras = st.eraHistory.map((e) => ({ era: e.era, y: yearOf(e.tick) }));
    const hm = $('#ch-histomap');
    if (hm) {
      const hit = histomap(hm, st, { shortName: shortNationName });
      hm.onclick = (e) => { const r = hm.getBoundingClientRect(); const res = hit(e.clientX - r.left, e.clientY - r.top); if (res) { this.showHistory(res.year); this.navigate('n', res.id, { noCenter: true }); } };
    }
    const c1 = $('#ch-pop');
    if (c1) lineChart(c1, [{ values: seriesFrom(stats, (s) => s.pop), color: '#9c3d1f', fill: 'rgba(156,61,31,0.12)' }], { eras, log: true });
    const c2 = $('#ch-nat');
    if (c2) lineChart(c2, [{ values: seriesFrom(stats, (s) => s.nations), color: '#3f6c8f', fill: 'rgba(63,108,143,0.12)' }], { eras, fmt: (v) => Math.round(v) });
    const c3 = $('#ch-top');
    if (c3 && this._chartTop) {
      const series = this._chartTop.map(({ id, color }) => ({ color, values: seriesFrom(stats, (s) => { const t = s.top.find((x) => x[0] === id); return t ? t[1] : null; }) }));
      lineChart(c3, series, { eras });
    }
    const cf = $('#ch-faiths');
    if (cf) {
      const hitF = histomap(cf, st, { field: 'rel', entity: (id) => st.religions[id], shortName: (n) => n.replace(/^(The |Cult of |Worship of |Spirits of |Faith of |Church of |Way of |Old Ways of the |Order of |Temple of |Mysteries of )/, '') });
      cf.onclick = (e) => { const r = cf.getBoundingClientRect(); const res = hitF(e.clientX - r.left, e.clientY - r.top); if (res) this.navigate('r', res.id, { noCenter: true }); };
    }
    const c4 = $('#ch-clim');
    if (c4) lineChart(c4, [{ values: seriesFrom(stats, (s) => s.anomaly), color: '#2e86c1' }], { eras, yMin: -2, fmt: (v) => (v >= 0 ? '+' : '') + v.toFixed(1) + '°' });
  }

  powersHTML() {
    if (!this.prefs.powers) return `<p class="muted">Divine powers are switched off. Turn them on in Settings if you want to meddle with the world.</p>`;
    const st = this.sim.state;
    const nats = this.sim.aliveNations().map((id) => st.nations[id]).sort((a, b) => a.name.localeCompare(b.name));
    const opts = nats.map((n) => `<option value="${n.id}">${esc(n.name)}</option>`).join('');
    const sel = this.power ? this.power.key : null;
    const def = POWERS.find((p) => p.key === sel);
    let form = '';
    if (def && def.target === 'nation') form = `<div class="field"><label>Nation</label><select id="pw-a">${opts}</select></div><button class="btn primary" data-power-apply>${def.icon} ${esc(def.name)}</button>`;
    else if (def && def.target === 'two') form = `<div class="field"><label>Aggressor</label><select id="pw-a">${opts}</select></div><div class="field"><label>Victim</label><select id="pw-b">${opts}</select></div><button class="btn primary" data-power-apply>${def.icon} ${esc(def.name)}</button>`;
    else if (def && def.target === 'world') form = `<button class="btn primary" data-power-apply>${def.icon} ${esc(def.name)}</button>`;
    else if (def) form = `<p><b>Now click a province on the map.</b> <button class="btn small" data-power-cancel>Cancel</button></p>`;
    const recent = st.interventions.slice(-6).reverse();
    return `<p class="muted">You are a god who usually only watches. Every intervention is written into the chronicle.</p>
      <div class="powers">${POWERS.map((p) => `<button class="power ${sel === p.key ? 'on' : ''}" data-power="${p.key}"><b>${p.icon} ${esc(p.name)}</b><span>${esc(p.desc)}</span></button>`).join('')}</div>
      <div style="margin-top:10px">${form}</div>
      ${recent.length ? `<h3>Your recent interventions</h3><ul class="list">${recent.map((r) => `<li>${esc(POWERS.find((p) => p.key === r.key)?.name || r.key)} <span class="muted">Year ${yearOf(r.t)}</span></li>`).join('')}</ul>` : ''}`;
  }

  settingsHTML() {
    const m = this.meta;
    const p = this.prefs;
    const rate = currentRate(m.clock);
    return `<h3>Time</h3>
      ${m.mode === 'living' ? `<div class="field"><label for="set-rate">Speed of time</label><select id="set-rate">${RATE_PRESETS.map((r) => `<option value="${r.rate}" ${r.rate === rate ? 'selected' : ''}>${r.label}</option>`).join('')}</select>
        <span class="hint">This is a living world: it keeps running while the page is closed. When you come back it fast-forwards through the years you missed. Changing the speed only affects the future.</span></div>`
        : `<p class="muted">This is a sandbox world: it only runs while open. Use the speed buttons in the top bar.</p>`}
      <div class="kv"><span class="k">World created</span><span class="v">${new Date(m.created).toLocaleString()}</span></div>
      <div class="kv"><span class="k">Seed</span><span class="v">${esc(m.seed)} · ${esc(m.gen.size)} · ${Math.round(m.gen.landFraction * 100)}% land</span></div>
      <h3>Map</h3>
      <label class="chk"><input type="checkbox" data-pref="labels" ${p.labels ? 'checked' : ''}> Nation names</label>
      <label class="chk"><input type="checkbox" data-pref="routes" ${p.routes ? 'checked' : ''}> Trade routes</label>
      <label class="chk"><input type="checkbox" data-pref="armies" ${p.armies ? 'checked' : ''}> Armies on the march</label>
      <label class="chk"><input type="checkbox" data-pref="seasons" ${p.seasons ? 'checked' : ''}> Seasons (winter snow)</label>
      <label class="chk"><input type="checkbox" data-pref="traffic" ${p.traffic ? 'checked' : ''}> Ships and caravans on trade routes</label>
      <label class="chk"><input type="checkbox" data-pref="music" ${p.music ? 'checked' : ''}> ♪ Music, composed as you listen: it changes with the age and the times</label>
      <label class="chk" style="padding-left:24px">Volume <input type="range" id="set-musicvol" min="0" max="1" step="0.05" value="${p.musicVol}" style="width:120px;vertical-align:middle" aria-label="Music volume"></label>
      <div style="margin:6px 0;display:flex;gap:6px;flex-wrap:wrap"><button class="btn small" data-act="image">🖼 Save the map as a picture</button><button class="btn small" data-atlas title="The map as you are viewing it, engraved on a decorated atlas page">🗺 Engrave an atlas page</button>${canRecord() ? '<button class="btn small" data-act="timelapse" title="A film of the whole history of the world on the map, about half a minute long">🎬 Record a time-lapse of history</button>' : ''}</div>
      <h3>Notifications</h3>
      <label class="chk"><input type="checkbox" data-pref="toasts" ${p.toasts ? 'checked' : ''}> Pop up news as it happens</label>
      <div class="field"><label for="set-toastimp">Which news</label><select id="set-toastimp"><option value="3" ${p.toastImp === 3 ? 'selected' : ''}>Notable and major</option><option value="4" ${p.toastImp === 4 ? 'selected' : ''}>Major only</option><option value="5" ${p.toastImp === 5 ? 'selected' : ''}>Only world-shaking</option></select></div>
      <h3>Appearance</h3>
      <div class="field"><label for="set-theme">Theme</label><select id="set-theme"><option value="system" ${p.theme === 'system' ? 'selected' : ''}>Follow system</option><option value="light" ${p.theme === 'light' ? 'selected' : ''}>Parchment (light)</option><option value="dark" ${p.theme === 'dark' ? 'selected' : ''}>Night (dark)</option></select></div>
      <h3>Divine powers</h3>
      <label class="chk"><input type="checkbox" data-pref="powers" ${p.powers ? 'checked' : ''}> Allow me to intervene</label>
      <h3>Cloud sync</h3>
      <p class="muted" style="font-size:12.5px">${this.cloudStatus === 'on' ? `On — this world is also saved to your Claude account, so it follows you to other devices. ${esc(this.cloudMsg || '')}` : this.cloudStatus === 'error' ? `Problem: ${esc(this.cloudMsg || 'could not sync')}` : 'Off — available when this page is opened inside claude.ai.'}</p>
      ${this.cloudStatus && this.cloudStatus !== 'off' ? '<button class="btn small" data-act="sync">Sync now</button>' : ''}
      <h3>Saves</h3>
      <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn small" data-act="save">Save now</button><button class="btn small" data-act="export">Export a backup</button><button class="btn small" data-act="book">📖 Download the history book</button><button class="btn small" data-act="fork" title="Copy this world into a sandbox you can fast-forward without changing the real one">🔮 Peek into the future (sandbox copy)</button><button class="btn small" data-act="worlds">All worlds / new world</button><button class="btn small danger" data-act="delete">Delete this world</button></div>
      <p class="muted" style="font-size:12px">Worlds are stored in this browser. The map is rebuilt from the seed; only history is saved.</p>
      <h3>How this world works</h3>${HELP_HTML}
      <h3>Keys</h3><p class="muted" style="font-size:12.5px">1–9, 0: map modes · + / −: zoom · Esc: cancel / back to the present · drag to pan, scroll to zoom, double-click to zoom in.</p>`;
  }

  onPanelClick(e) {
    const t = e.target;
    if (t.closest('[data-back]')) { this.nav.pop(); const cur = this.nav[this.nav.length - 1]; if (cur) { this.nav.pop(); this.navigate(cur.kind, cur.id, { noCenter: true }); } else this.refreshPanel(true); return; }
    if (t.closest('[data-ask]')) { const i = $('#ask-q'); askChronicler(this, i ? i.value : ''); return; }
    if (t.closest('[data-ask-s]')) { askChronicler(this, t.closest('[data-ask-s]').dataset.askS); return; }
    if (t.closest('[data-ask-stop]')) { stopChronicler(this); return; }
    if (t.closest('[data-atlas]')) { openAtlasPage(this); return; }
    if (t.closest('[data-quiz]')) { openQuiz(this); return; }
    if (t.closest('[data-travel]')) { openTravels(this, +t.closest('[data-travel]').dataset.travel); return; }
    if (t.closest('[data-letters]')) { openLetters(this, +t.closest('[data-letters]').dataset.letters); return; }
    if (t.closest('[data-census]')) { openCensus(this, +t.closest('[data-census]').dataset.census); return; }
    if (t.closest('[data-elections]')) { openElections(this, +t.closest('[data-elections]').dataset.elections); return; }
    if (t.closest('[data-mappa]')) { openMappa(this, t.closest('[data-mappa]').dataset.mappa); return; }
    if (t.closest('[data-songs]')) { openSongs(this, t.closest('[data-songs]').dataset.songs); return; }
    if (t.closest('[data-roll]')) { openRoll(this, t.closest('[data-roll]').dataset.roll); return; }
    if (t.closest('[data-campaign]')) { openCampaign(this, +t.closest('[data-campaign]').dataset.campaign); return; }
    if (t.closest('[data-plaguemap]')) { openPlagueMap(this, +t.closest('[data-plaguemap]').dataset.plaguemap); return; }
    if (t.closest('[data-anthem]')) { const n = this.sim.state.nations[+t.closest('[data-anthem]').dataset.anthem]; if (n) openSongs(this, n.culture, n.id); return; }
    if (t.closest('[data-legends]')) { openLegends(this, +t.closest('[data-legends]').dataset.legends, openBattle); return; }
    if (t.closest('[data-ms]')) { openMilestones(this); return; }
    if (t.closest('[data-games]')) { e.preventDefault(); openGames(this); return; }
    if (t.closest('[data-dig]')) { openDig(this, +t.closest('[data-dig]').dataset.dig); return; }
    if (t.closest('[data-cityview]')) { openCityView(this, +t.closest('[data-cityview]').dataset.cityview); return; }
    if (t.closest('[data-battle]')) { e.preventDefault(); const [w, i] = t.closest('[data-battle]').dataset.battle.split(':'); openBattle(this, +w, +i); return; }
    if (t.closest('[data-tongues]')) { const v = t.closest('[data-tongues]').dataset.tongues; this.showTongues(v === '' ? null : +v); return; }
    if (t.closest('[data-news]')) { openNewsSheet(this, +t.closest('[data-news]').dataset.news); return; }
    if (t.closest('[data-close-away]')) { this.awaySummary = ''; this.refreshPanel(true); return; }
    const ns = t.closest('[data-nsort]');
    if (ns) { this.nationSort = ns.dataset.nsort; this.refreshPanel(true); return; }
    const imp = t.closest('[data-imp]');
    if (imp) { this.chron.minImp = +imp.dataset.imp; this.chron.limit = 150; this.refreshPanel(true); return; }
    const cat = t.closest('[data-cat]');
    if (cat) {
      const all = Object.keys(CATS);
      let set = this.chron.cats ? new Set(this.chron.cats) : new Set(all);
      const k = cat.dataset.cat;
      if (!this.chron.cats) set = new Set([k]); // first click focuses one category
      else if (set.has(k)) set.delete(k); else set.add(k);
      this.chron.cats = set.size === 0 || set.size === all.length ? null : set;
      this.refreshPanel(true);
      return;
    }
    if (t.closest('[data-more]')) { this.chron.limit += 200; $('#chron-list').innerHTML = chroniclePanel(this, this.chron); return; }
    if (t.closest('[data-chron-clear]')) { this.chron.nation = null; this.refreshPanel(true); return; }
    const fl = t.closest('[data-follow]');
    if (fl) {
      const id = +fl.dataset.follow;
      const f = new Set(this.meta.follow || []);
      if (f.has(id)) f.delete(id); else f.add(id);
      this.meta.follow = [...f];
      saveMeta(this.meta);
      this.refreshPanel(true);
      return;
    }
    if (t.closest('[data-close-help]')) { this.prefs.helpSeen = true; this.savePrefs(); this.refreshPanel(true); return; }
    const sg = t.closest('[data-saga]');
    if (sg) { this.achieve('saga'); this.sagaShow = 8; this.navigate('f', +sg.dataset.saga * 100 + (+sg.dataset.sagaK || 0), { noCenter: true }); return; }
    const sm = t.closest('[data-saga-more]');
    if (sm) { this.sagaShow = (this.sagaShow || 8) + 12; this.refreshPanel(true); $('#panel-body').scrollTop = 0; return; }
    const tg = t.closest('[data-tab-go]');
    if (tg) { e.preventDefault(); this.setTab(tg.dataset.tabGo); return; }
    const pb = t.closest('.periods [data-year], .periods-strip [data-year]');
    if (pb) { this.showHistory(+pb.dataset.year); return; }
    const yh = t.closest('li.yr[data-year]');
    if (yh) { this.showHistory(+yh.dataset.year); return; }
    const pk = t.closest('[data-peak-year]');
    if (pk) { this.showHistory(+pk.dataset.peakYear); this.map.selected = { kind: 'n', id: +pk.dataset.peakNation }; this.map.invalidate('all'); this.map.fitWorld(); return; }
    const fc = t.closest('[data-chron-nation]');
    if (fc) { this.chron.nation = +fc.dataset.chronNation; this.chron.minImp = 1; this.chron.limit = 300; this.setTab('chronicle'); return; }
    const mm = t.closest('[data-mapmode]');
    if (mm) { this.setMode(mm.dataset.mapmode); return; }
    const pw = t.closest('[data-power]');
    if (pw) { this.selectPower(pw.dataset.power); return; }
    if (t.closest('[data-power-cancel]')) { this.cancelPower(); return; }
    if (t.closest('[data-power-apply]')) {
      const a = $('#pw-a') ? +$('#pw-a').value : null, b = $('#pw-b') ? +$('#pw-b').value : null;
      const msg = applyPower(this.sim, this.power.key, a, b);
      this.achieve('power');
      this.toast({ cat: 'divine', text: esc(msg), loc: -1, t: this.sim.state.tick }, true);
      this.power = null;
      this.map.invalidate('all');
      this.refreshPanel(true);
      return;
    }
    if (t.closest('[data-enlarge-histomap]')) { this.showHistomapOverlay(); return; }
    const pt = t.closest('[data-power-target]');
    if (pt) { this.setTab('powers'); return; }
    const pn = t.closest('[data-power-nation]');
    if (pn) { this.power = { key: 'bless' }; this.setTab('powers'); const s = $('#pw-a'); if (s) s.value = pn.dataset.powerNation; return; }
    const act = t.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'save') { this.save().then(() => this.toast({ cat: 'world', text: 'Saved.', loc: -1, t: 0 }, true)); }
      if (a === 'export') this.exportSave();
      if (a === 'image') this.saveMapImage();
      if (a === 'timelapse') recordTimelapse(this);
      if (a === 'fork') this.forkSandbox();
      if (a === 'book') this.downloadBook();
      if (a === 'sync') { this.cloudMsg = 'Syncing…'; this.refreshPanel(true); this.save().then(() => this.cloudPush(true)); }
      if (a === 'worlds') this.showStart();
      if (a === 'delete') {
        if (!act.dataset.armed) { act.dataset.armed = '1'; act.textContent = 'Click again to delete forever'; setTimeout(() => { if (act.isConnected) { delete act.dataset.armed; act.textContent = 'Delete this world'; } }, 5000); return; }
        const id = this.meta.id;
        this.detach();
        cloudDelete(id);
        deleteWorld(id).then(() => this.showStart());
      }
    }
  }

  onPanelInput(e) {
    if (e.target.id === 'find-q') {
      this.findQ = e.target.value;
      $('#find-res').innerHTML = findResults(this, this.findQ);
      return;
    }
    if (e.target.id === 'chron-q') {
      this.chron.q = e.target.value;
      this.chron.limit = 150;
      $('#chron-list').innerHTML = chroniclePanel(this, this.chron);
    }
  }

  onPanelChange(e) {
    const t = e.target;
    if (t.dataset.ndead !== undefined) { this.nationDead = t.checked; this.refreshPanel(true); return; }
    if (t.dataset.pref) {
      this.prefs[t.dataset.pref] = t.checked;
      this.savePrefs();
      if (t.dataset.pref === 'music') this.applyMusic();
      if (this.map) { this.map.showLabels = this.prefs.labels; this.map.showRoutes = this.prefs.routes; this.map.showArmies = this.prefs.armies; this.map.showSeasons = this.prefs.seasons; this.map.showTraffic = this.prefs.traffic; this.map.invalidate('overlay'); }
      return;
    }
    if (t.id === 'set-rate') {
      setRate(this.meta.clock, Date.now(), +t.value);
      saveMeta(this.meta);
      this.renderSpeed();
      this.toast({ cat: 'world', text: `Time now flows at ${t.value} years per real day.`, loc: -1, t: 0 }, true);
    }
    if (t.id === 'set-theme') { this.prefs.theme = t.value; this.savePrefs(); this.applyTheme(); this.map && (this.map.dirty = true); }
    if (t.id === 'set-musicvol') { this.prefs.musicVol = +t.value; this.savePrefs(); if (this.music) this.music.setVolume(this.prefs.musicVol); }
    if (t.id === 'set-toastimp') { this.prefs.toastImp = +t.value; this.savePrefs(); }
  }

  selectPower(key) {
    const def = POWERS.find((p) => p.key === key);
    this.power = { key };
    const banner = $('#power-banner');
    if (def.target === 'province') {
      banner.innerHTML = `${def.icon} ${esc(def.name)}: click a province <button data-pc>Cancel</button>`;
      banner.hidden = false;
      banner.onclick = (e) => { if (e.target.closest('[data-pc]')) this.cancelPower(); };
      if (window.innerWidth <= 900) $('#panel').classList.remove('open');
    } else banner.hidden = true;
    this.refreshPanel(true);
  }

  cancelPower() {
    this.power = null;
    $('#power-banner').hidden = true;
    if (this.tab === 'powers') this.refreshPanel(true);
  }

  showHistomapOverlay() {
    const st = this.sim.state;
    this.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">The streams of history</h1><button class="btn small" data-close-overlay>Close</button></div>
      <p class="muted" style="margin:0 0 8px">Every great power of ${esc(st.worldName || this.meta.name)} from Year 1 to today. Thickness is each realm's share of the great powers' combined population. Click a stream to see that realm and the map in that year.</p>
      <canvas id="ch-histomap-big" style="width:100%;height:min(62vh,560px);display:block;border-radius:8px"></canvas>`);
    $('#overlay-card').style.width = 'min(1400px, 100%)';
    const c = $('#ch-histomap-big');
    const hit = histomap(c, st, { shortName: shortNationName, big: true });
    c.onclick = (e) => { const r = c.getBoundingClientRect(); const res = hit(e.clientX - r.left, e.clientY - r.top); if (res) { this.hideOverlay(); this.showHistory(res.year); this.navigate('n', res.id, { noCenter: true }); } };
    $('#overlay-card').onclick = (e) => { if (e.target.closest('[data-close-overlay]')) { this.hideOverlay(); } };
  }

  achieve(id) { try { achieveMs(this, id); } catch (e) { /* never let a milestone break the app */ } }

  showTongues(focus) {
    this.achieve('tongues');
    const st = this.sim.state;
    this.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">The tree of peoples</h1><button class="btn small" data-close-overlay>Close</button></div>
      <p class="muted" style="margin:0 0 8px">Every people of ${esc(st.worldName || this.meta.name)}. Each line runs from the year a people emerged to today, or to the last year it was seen (†); a branch shows which people it grew out of. Click a people to read about it.</p>
      <div id="tt-axis" class="tt-axis"></div><div id="tt-tree" class="tt-tree"></div>
      <h3 style="margin:14px 0 4px">Words across a family</h3>
      <p class="muted" style="margin:0 0 6px;font-size:13px">Daughter tongues inherit their words and change them by regular sound laws, so the same word can be followed from the first tongue of a family into all its descendants. Forms that changed from the parent tongue are <i class="chg">marked</i>.</p>
      <select id="tt-fam" aria-label="Family of tongues"></select><div id="tt-words" style="margin-top:8px"></div>`);
    $('#overlay-card').style.width = 'min(1100px, 100%)';
    const box = $('#tt-tree');
    const tree = treeSVG(st, Math.max(300, box.clientWidth - 2), focus);
    box.innerHTML = tree.svg;
    $('#tt-axis').innerHTML = tree.axis;
    const on = box.querySelector('.tt-row.on');
    if (on) box.scrollTop = Math.max(0, +on.dataset.y - box.clientHeight / 2);
    const fams = families(st).filter((f) => f.members.length > 1).sort((a, b) => b.members.length - a.members.length);
    const sel = $('#tt-fam');
    if (!fams.length) { sel.remove(); $('#tt-words').innerHTML = '<p class="muted">No people has yet split from another.</p>'; }
    else {
      sel.innerHTML = fams.map((f) => `<option value="${f.root.id}">The ${esc(f.root.name)} and their ${f.members.length - 1} descendant ${f.members.length === 2 ? 'people' : 'peoples'}</option>`).join('');
      const mine = focus != null && fams.find((f) => f.members.some((m) => m.c.id === focus));
      if (mine) sel.value = String(mine.root.id);
      const render = () => {
        const f = fams.find((x) => String(x.root.id) === sel.value) || fams[0];
        const now = yearOf(st.tick);
        const living = new Set(st.provinces.filter((p) => p.pop > 0).map((p) => p.culture));
        let cols = f.members.map((m) => m.c).filter((c, i) => i === 0 || living.has(c.id));
        if (cols.length < 3) cols = f.members.map((m) => m.c);
        cols = cols.slice(0, 9);
        $('#tt-words').innerHTML = wordTable(st, cols.map((c) => ({ c, label: c.born ? `Year ${yearOf(c.born)}–${living.has(c.id) ? now : '†'}` : 'the first tongue' })));
      };
      sel.onchange = render;
      render();
    }
    $('#overlay-card').onclick = (e) => {
      if (e.target.closest('[data-close-overlay]')) { this.hideOverlay(); return; }
      const l = e.target.closest('[data-k][data-id]');
      if (l) { e.preventDefault(); this.hideOverlay(); this.navigate(l.dataset.k, +l.dataset.id); }
    };
  }

  /** copy the current world into a separate sandbox world that can be fast-forwarded freely */
  async forkSandbox() {
    await this.save();
    const now = Date.now();
    const meta = JSON.parse(JSON.stringify(this.meta));
    meta.id = 'w' + now.toString(36) + Math.random().toString(36).slice(2, 6);
    meta.name = `${this.meta.name} (what if…)`;
    meta.mode = 'sandbox';
    meta.sandboxSpeed = 3;
    meta.clock = makeClock(now, this.sim.state.tick, SANDBOX_SPEEDS[3].mpd / 12);
    meta.created = now;
    meta.lastOpened = now;
    meta.follow = [];
    const state = JSON.parse(JSON.stringify(this.sim.state));
    await saveWorld(meta, state);
    await this.openWorld(meta.id);
    this.toast({ cat: 'world', text: 'This is a sandbox copy: race ahead to see a possible future. Your living world carries on untouched — open it again from ☰.', loc: -1, t: 0 }, true);
  }

  /** the whole history as a Markdown book: each age's story, then its major events */
  async downloadBook() {
    const st = this.sim.state;
    const name = st.worldName || this.meta.name;
    const tmp = document.createElement('div');
    tmp.innerHTML = worldHistoryHTML(this);
    const ages = [...tmp.querySelectorAll('section.age')].reverse();
    let md = `# The Chronicle of ${name}\n\n*From Year 1 to Year ${fmtInt(yearOf(st.tick))}. Written by the Living World.*\n\n`;
    const periods = historyPeriods(st);
    if (periods.length > 1) md += `## The periods of history\n\n${periods.map((p) => `- **${p.name}** (Year ${p.y0}–${p.y1 ?? 'today'}). ${stripMarkup(p.desc)}`).join('\n')}\n\n`;
    const eras = st.eraHistory;
    ages.forEach((sec, i) => {
      const h = sec.querySelector('h3');
      md += `## ${h ? h.textContent.trim() : 'An age'}\n\n${sec.querySelector('p').textContent.trim()}\n\n`;
      const t0 = eras[i] ? eras[i].tick : 0, t1 = eras[i + 1] ? eras[i + 1].tick : st.tick + 1;
      const evs = st.events.filter((e) => e.imp >= 4 && e.t >= t0 && e.t < t1);
      if (evs.length) md += evs.map((e) => `- **Year ${yearOf(e.t)}.** ${stripMarkup(e.text)}`).join('\n') + '\n\n';
    });
    const blob = new Blob([md], { type: 'text/markdown' });
    const filename = `chronicle-of-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.md`;
    let dl = null;
    try { dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { dl = null; }
    if (dl) { try { await dl.save({ filename, data: blob }); } catch (e) { this.toast({ cat: 'world', text: 'The book was not saved.', loc: -1, t: 0 }, true); } return; }
    downloadBlob(blob, filename);
  }

  async saveMapImage() {
    if (!this.map) return;
    this.map.draw(performance.now());
    const blob = await new Promise((r) => this.map.canvas.toBlob(r, 'image/png'));
    if (!blob) return;
    const safe = this.meta.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    const filename = `${safe}-year-${yearOf(this.sim.state.tick)}-map.png`;
    let dl = null;
    try { dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { dl = null; }
    if (dl) {
      try { await dl.save({ filename, data: blob }); } catch (e) { this.toast({ cat: 'world', text: 'The picture was not saved.', loc: -1, t: 0 }, true); }
      return;
    }
    downloadBlob(blob, filename);
  }

  async exportSave() {
    await this.save();
    const { blob, ext } = await exportBlob(this.meta, this.sim.state);
    const safe = this.meta.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    const filename = `${safe}-year-${yearOf(this.sim.state.tick)}.${ext}`;
    // inside claude.ai the page must ask the host to save files
    let dl = null;
    try { dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { dl = null; }
    if (dl) {
      try { await dl.save({ filename, data: blob }); this.toast({ cat: 'world', text: 'Backup saved.', loc: -1, t: 0 }, true); }
      catch (e) { this.toast({ cat: 'world', text: 'The backup was not saved.', loc: -1, t: 0 }, true); }
      return;
    }
    downloadBlob(blob, filename);
  }

  // ------------------------------------------------------------------ history (time machine)
  showHistory(year) {
    if (!this.sim) return;
    const st = this.sim.state;
    const now = yearOf(st.tick);
    if (year >= now) { this.exitHistory(); return; }
    const owner = ownersAt(st, year);
    if (!owner) return;
    const kf = keyframeAt(st, year);
    this.history = { year };
    this.achieve('history');
    this.map.history = { owner, culture: kf ? kf.culture : st.provinces.map((p) => p.culture), religion: kf ? kf.religion : st.provinces.map((p) => p.religion) };
    this.map.invalidate('all');
    $('#tl-label').textContent = `Year ${fmtInt(year)}`;
    $('#tl-live').classList.remove('on');
    const banner = $('#history-banner');
    banner.textContent = `Looking back at Year ${fmtInt(year)} — the world keeps living meanwhile`;
    banner.hidden = false;
    $('#tl-slider').value = String(year);
  }

  exitHistory() {
    if (this.replay) { this.replay = null; $('#tl-play').textContent = '▶'; }
    if (!this.history) return;
    this.history = null;
    this.map.history = null;
    this.map.invalidate('all');
    $('#tl-live').classList.add('on');
    $('#history-banner').hidden = true;
    const y = yearOf(this.sim.state.tick);
    $('#tl-slider').value = String(y);
    $('#tl-label').textContent = `Year ${fmtInt(y)}`;
  }

  toggleReplay() {
    if (this.replay) { this.replay = null; $('#tl-play').textContent = '▶'; return; }
    const st = this.sim.state;
    const start = this.history ? this.history.year : 1;
    const end = yearOf(st.tick);
    if (end - start < 2) return;
    this.replay = { year: start >= end - 1 ? 1 : start, end, last: performance.now(), speed: Math.max(10, (end - 1) / 40) };
    $('#tl-play').textContent = '❚❚';
    this.showHistory(this.replay.year);
  }

  stepReplay(now) {
    const r = this.replay;
    const dt = (now - r.last) / 1000;
    if (dt < 0.08) return;
    r.last = now;
    r.year = Math.min(r.end, r.year + Math.max(1, Math.round(r.speed * dt)));
    if (r.year >= r.end) { this.replay = null; $('#tl-play').textContent = '▶'; this.exitHistory(); return; }
    this.showHistory(r.year);
  }
}
