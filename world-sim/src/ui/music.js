// Music of the world: generated in the browser (Web Audio), never repeating. The age sets the
// instruments and the kind of scale (pentatonic lyres and flutes in antiquity, modal harps in the
// Middle Ages, harpsichord, then piano, electric piano and finally glassy bells in the space age);
// the times set the mood: slow minor music in plague years, drums and darker modes in war, bright
// major keys in golden ages and long peace. Off by default; switched on in Settings.

export const SCALES = {
  pentaMaj: [0, 2, 4, 7, 9], pentaMin: [0, 3, 5, 7, 10], dorian: [0, 2, 3, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10], major: [0, 2, 4, 5, 7, 9, 11], lydian: [0, 2, 4, 6, 7, 9, 11],
  harmMinor: [0, 2, 3, 5, 7, 8, 11],
};
// per age: [calm scale, tense scale, sad scale, melody voice, pad voice]
export const AGES = [
  ['pentaMaj', 'pentaMin', 'pentaMin', 'lyre', 'drone'],
  ['pentaMaj', 'phrygian', 'aeolian', 'flute', 'drone'],
  ['dorian', 'phrygian', 'aeolian', 'harp', 'drone'],
  ['mixolydian', 'dorian', 'aeolian', 'harp', 'organ'],
  ['major', 'harmMinor', 'aeolian', 'harpsichord', 'strings'],
  ['major', 'harmMinor', 'aeolian', 'harpsichord', 'strings'],
  ['major', 'harmMinor', 'aeolian', 'piano', 'strings'],
  ['major', 'aeolian', 'aeolian', 'piano', 'strings'],
  ['lydian', 'dorian', 'aeolian', 'epiano', 'synth'],
  ['lydian', 'dorian', 'aeolian', 'epiano', 'synth'],
  ['lydian', 'phrygian', 'aeolian', 'bell', 'synth'],
];
const PROGS_MAJ = [[0, 3, 4, 0], [0, 5, 3, 4], [0, 4, 5, 3], [0, 3, 0, 4]];
const PROGS_MIN = [[0, 5, 6, 0], [0, 3, 4, 0], [0, 6, 5, 4], [0, 5, 3, 4]];

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** the mood of the world right now: { era, tension, sorrow, joy } */
export function worldMood(sim) {
  const st = sim.state;
  const alive = sim.aliveNations();
  const nations = Math.max(1, alive.length);
  let golden = 0;
  for (const id of alive) if (st.nations[id].golden > st.tick) golden++;
  let warW = 0;
  for (const id of sim.activeWars) { const w = st.wars[id]; if (w) warW += w.great ? 3 : 1; }
  const s = st.history.stats[st.history.stats.length - 1];
  const plague = s ? s.plague / Math.max(1, s.pop) : 0;
  const recentFall = st.flags && st.flags.lastFall && st.tick - st.flags.lastFall < 60 * 12;
  return {
    era: sim.worldEra || 0,
    tension: Math.min(1, (warW / nations) * 4),
    sorrow: recentFall ? 1 : Math.min(1, plague * 60 + (sim.activeDiseases.size > 2 ? 0.25 : 0)),
    joy: Math.min(1, (golden / nations) * 5),
  };
}

export class Music {
  constructor(app) {
    this.app = app;
    this.ctx = null;
    this.on = false;
    this.volume = 0.5;
    this.seed = 1;
  }

  start() {
    if (this.on) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) {
      this.ctx = new AC();
      const { master, rev } = this._chain(this.ctx);
      this.master = master; this.rev = rev;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.on = true;
    const name = (this.app.sim && this.app.sim.state.worldName) || 'world';
    this.seed = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
    this.tonic = 48 + (this.seed % 8); // C3..G3
    this.state = null;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(this.volume * 0.5, this.ctx.currentTime, 1.2);
    this.next = this.ctx.currentTime + 0.2;
    this.timer = setInterval(() => this._schedule(), 120);
    this._vis = () => { if (!this.ctx) return; if (document.hidden) this.ctx.suspend(); else if (this.on) this.ctx.resume(); };
    document.addEventListener('visibilitychange', this._vis);
  }

  stop() {
    if (!this.on) return;
    this.on = false;
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this._vis);
    if (this.ctx) {
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
      const ctx = this.ctx;
      setTimeout(() => { if (!this.on && ctx.state === 'running') ctx.suspend(); }, 2500);
    }
  }

  setVolume(v) {
    this.volume = v;
    if (this.ctx && this.on) this.master.gain.setTargetAtTime(v * 0.5, this.ctx.currentTime, 0.3);
  }

  /** master gain → compressor → out, with a generated reverb on a send */
  _chain(ctx, dest = ctx.destination) {
    const master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3;
    master.connect(comp); comp.connect(dest);
    const rev = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 3.2);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    let s = 99;
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) { s = (s * 1103515245 + 12345) >>> 0; d[i] = ((s / 4294967296) * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    }
    rev.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.42;
    rev.connect(wet); wet.connect(master);
    return { master, rev };
  }

  _rand() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }

  /** choose key, scale, tempo and progression for the next 8 bars */
  _phrase(mood) {
    const age = AGES[Math.min(AGES.length - 1, mood.era)];
    const sad = mood.sorrow > 0.45, tense = !sad && mood.tension > 0.4;
    const scaleName = sad ? age[2] : tense ? age[1] : age[0];
    const minor = /Min|aeolian|dorian|phrygian|harm/.test(scaleName);
    const progs = minor ? PROGS_MIN : PROGS_MAJ;
    return {
      scale: SCALES[scaleName], scaleName, minor,
      prog: progs[Math.floor(this._rand() * progs.length)],
      bpm: Math.round((sad ? 56 : tense ? 92 : 70 + mood.joy * 16) + this._rand() * 8),
      density: sad ? 0.3 : tense ? 0.7 : 0.5 + mood.joy * 0.2,
      drums: tense || (mood.era >= 8 && !sad && this._rand() < 0.4),
      voice: age[3], pad: age[4], bar: 0, beat: 0, deg: 0,
    };
  }

  _schedule() {
    const ctx = this.ctx;
    if (!this.on || !ctx || ctx.state !== 'running') return;
    while (this.next < ctx.currentTime + 0.8) {
      if (!this.state || this.state.bar >= 8) this.state = this._phrase(worldMood(this.app.sim));
      this._beat(ctx, this.next, this.state);
      this.next += 60 / this.state.bpm;
    }
  }

  /** everything that sounds on one beat (4 beats a bar) */
  _beat(ctx, t, P, out = this.master, rev = this.rev) {
    const spb = 60 / P.bpm;
    const sc = P.scale, n = sc.length;
    const chordDeg = P.prog[Math.floor(P.bar / 2) % P.prog.length];
    const note = (deg, oct = 0) => this.tonic + sc[((deg % n) + n) % n] + 12 * (oct + Math.floor(deg / n));
    // pad: a chord held for two bars
    if (P.beat === 0 && P.bar % 2 === 0) {
      const root = note(chordDeg, -1);
      const chord = n <= 5 ? [root, root + 7, root + 12] : [root, note(chordDeg + 2, -1), note(chordDeg + 4, -1), root + 12];
      for (const m of chord) this._voice(ctx, P.pad, t, spb * 8, mtof(m), 0.07, out, rev);
    }
    // melody: a wandering line that leans on the chord's notes on strong beats
    const strong = P.beat === 0 || P.beat === 2;
    if (this._rand() < P.density + (strong ? 0.15 : 0)) {
      let step = Math.round((this._rand() - 0.5) * 4);
      if (strong && this._rand() < 0.5) step = (chordDeg + [0, 2, 4][Math.floor(this._rand() * 3)]) - P.deg;
      P.deg = Math.max(-2, Math.min(n + 4, P.deg + step));
      const eighths = this._rand() < P.density * 0.45;
      this._voice(ctx, P.voice, t, eighths ? spb * 0.5 : spb * (this._rand() < 0.3 ? 2 : 1), mtof(note(P.deg, 1)), 0.16, out, rev);
      if (eighths) {
        P.deg = Math.max(-2, Math.min(n + 4, P.deg + (this._rand() < 0.5 ? 1 : -1)));
        this._voice(ctx, P.voice, t + spb * 0.5, spb * 0.5, mtof(note(P.deg, 1)), 0.13, out, rev);
      }
    }
    // drums in time of war (and a soft pulse in the modern age)
    if (P.drums && (P.beat === 0 || (P.beat === 2 && this._rand() < 0.7) || this._rand() < 0.15)) this._drum(ctx, t, P.beat === 0 ? 0.5 : 0.3, out);
    P.beat++;
    if (P.beat >= 4) { P.beat = 0; P.bar++; }
  }

  _voice(ctx, kind, t, dur, f, vel, out, rev) {
    const g = ctx.createGain();
    const send = ctx.createGain();
    send.gain.value = kind === 'drone' || kind === 'organ' || kind === 'strings' || kind === 'synth' ? 0.9 : 0.5;
    g.connect(out); g.connect(send); send.connect(rev);
    const end = t + dur;
    const oscs = [];
    const mk = (type, freq, gain = 1, detune = 0) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
      const og = ctx.createGain(); og.gain.value = gain; o.connect(og); oscs.push([o, og]); return og;
    };
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.connect(g);
    const env = (a, d, sus, r) => {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vel, t + a);
      g.gain.setTargetAtTime(vel * sus, t + a, d);
      g.gain.setTargetAtTime(0, end, r);
      return end + r * 5;
    };
    let stopAt;
    switch (kind) {
      case 'lyre': case 'harp':
        mk('triangle', f).connect(lp); mk('sine', f * 2, 0.35).connect(lp);
        lp.frequency.value = kind === 'harp' ? 2600 : 1800;
        stopAt = env(0.004, 0.35, 0.0, 0.3); break;
      case 'flute': {
        mk('sine', f).connect(lp); mk('triangle', f * 2, 0.08).connect(lp);
        const lfo = ctx.createOscillator(); lfo.frequency.value = 5.2; const lg = ctx.createGain(); lg.gain.value = f * 0.006;
        lfo.connect(lg); lg.connect(oscs[0][0].frequency); oscs.push([lfo, lg]);
        lp.frequency.value = 3000; stopAt = env(0.08, 0.5, 0.7, 0.12); break;
      }
      case 'harpsichord':
        mk('sawtooth', f, 0.5).connect(lp); mk('square', f * 2, 0.15).connect(lp);
        lp.frequency.value = 4200; lp.Q.value = 2; stopAt = env(0.002, 0.25, 0.0, 0.15); break;
      case 'piano':
        mk('triangle', f).connect(lp); mk('sine', f * 2, 0.25).connect(lp); mk('sine', f * 3, 0.08).connect(lp);
        lp.frequency.value = 3200; stopAt = env(0.004, 0.6, 0.15, 0.35); break;
      case 'epiano': {
        const car = mk('sine', f); car.connect(lp);
        const mod = ctx.createOscillator(); mod.frequency.value = f * 7; const mg = ctx.createGain();
        mg.gain.setValueAtTime(f * 1.4, t); mg.gain.setTargetAtTime(0, t, 0.25);
        mod.connect(mg); mg.connect(oscs[0][0].frequency); oscs.push([mod, mg]);
        lp.frequency.value = 5000; stopAt = env(0.004, 0.7, 0.2, 0.4); break;
      }
      case 'bell': {
        const car = mk('sine', f); car.connect(lp);
        const mod = ctx.createOscillator(); mod.frequency.value = f * 3.5; const mg = ctx.createGain();
        mg.gain.setValueAtTime(f * 2.2, t); mg.gain.setTargetAtTime(0, t, 0.6);
        mod.connect(mg); mg.connect(oscs[0][0].frequency); oscs.push([mod, mg]);
        lp.frequency.value = 7000; stopAt = env(0.003, 1.1, 0.1, 0.8); break;
      }
      case 'drone':
        mk('triangle', f, 0.7, -4).connect(lp); mk('triangle', f, 0.7, 4).connect(lp);
        lp.frequency.value = 900; stopAt = env(1.6, 2, 0.85, 1.2); break;
      case 'organ':
        mk('sine', f).connect(lp); mk('sine', f * 2, 0.5).connect(lp); mk('sine', f * 4, 0.18).connect(lp);
        lp.frequency.value = 1800; stopAt = env(0.4, 1, 0.9, 0.6); break;
      case 'strings':
        mk('sawtooth', f, 0.5, -7).connect(lp); mk('sawtooth', f, 0.5, 7).connect(lp);
        lp.frequency.value = 1300; stopAt = env(1.2, 2, 0.85, 1.1); break;
      default: // synth pad
        mk('sawtooth', f, 0.4, -10).connect(lp); mk('square', f / 2, 0.2).connect(lp); mk('sawtooth', f, 0.4, 10).connect(lp);
        lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(1600, t + dur * 0.6); stopAt = env(1.5, 2, 0.8, 1.4);
    }
    for (const [o] of oscs) { o.start(t); o.stop(stopAt); }
    oscs[0][0].onended = () => { g.disconnect(); send.disconnect(); };
  }

  _drum(ctx, t, vel, out) {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.22);
    const g = ctx.createGain(); g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.5);
    // the skin
    const len = Math.floor(ctx.sampleRate * 0.12);
    const b = ctx.createBuffer(1, len, ctx.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (this._rand() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = b;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.8;
    const ng = ctx.createGain(); ng.gain.value = vel * 0.35;
    src.connect(bp); bp.connect(ng); ng.connect(out); src.start(t);
  }

  /** render some seconds offline (for tests): returns the AudioBuffer */
  async renderOffline(mood, seconds = 8) {
    const ctx = new OfflineAudioContext(2, Math.floor(44100 * seconds), 44100);
    const { master, rev } = this._chain(ctx);
    master.gain.value = 0.5;
    const seed = this.seed, tonic = this.tonic;
    this.tonic = 50;
    const P = this._phrase(mood);
    let t = 0.05;
    while (t < seconds - 0.5) { this._beat(ctx, t, P, master, rev); t += 60 / P.bpm; if (P.bar >= 8) Object.assign(P, this._phrase(mood)); }
    this.seed = seed; this.tonic = tonic;
    return ctx.startRendering();
  }
}
