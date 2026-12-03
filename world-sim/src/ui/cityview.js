// A view of a town or city as a traveller might have sketched it from the road outside: the sky and
// weather of its climate, the hills or mountains behind it, houses in the building style of its
// climate and age, the temple of its faith, the palace if it is a capital, walls if it is fortified,
// its wonders (or their ruins), ships if it is a port, and smoke, ruin, pyres or siege camps when
// war, plague or riot have reached it. Built from the province's land and state; the same place in
// the same year always looks the same.
import { RNG } from '../core/rng.js';
import { yearOf, needsArticle, faithArticle } from '../sim/core.js';
import { BIOMES } from '../world/biomes.js';
import { cityPop, settlementClass } from '../sim/demography.js';
import { clamp, fmtPop, fmtInt } from '../core/util.js';
import { esc, link } from './dom.js';

const W = 900, H = 400, G = 290; // G: the ground line the city stands on

const hx = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const css = (c, a = 1) => (a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`);
const f1 = (v) => Math.round(v * 10) / 10;

function climateOf(wp) {
  const k = BIOMES[wp.mainBiome] ? BIOMES[wp.mainBiome].key : 'grassland';
  if (wp.avgTemp < 3 || ['taiga', 'tundra', 'ice', 'alpine'].includes(k)) return 'cold';
  if (['desert', 'colddesert', 'savanna'].includes(k) || (['mediterranean', 'steppe'].includes(k) && wp.avgTemp > 14)) return 'dry';
  if (['jungle', 'dryforest', 'wetland'].includes(k) && wp.avgTemp > 18) return 'tropic';
  return 'temperate';
}
const PAL = {
  dry: { walls: ['#ecdfc4', '#dfcaa4', '#f1e8d3', '#d6bc92'], roofs: ['#c49a6a', '#b7895c'], stone: '#d8c6a0' },
  temperate: { walls: ['#e4d6b8', '#cfba96', '#dccaa8', '#c2ab8a'], roofs: ['#a5533a', '#8e4a35', '#b5663f', '#6d5a4a'], stone: '#b9b2a2' },
  cold: { walls: ['#9c7b58', '#8a6c4e', '#b49a78', '#7d6650'], roofs: ['#474c56', '#5a4a40', '#3e4650'], stone: '#a3a39b' },
  tropic: { walls: ['#dcc79c', '#c9a97a', '#e3d3ab'], roofs: ['#b89a5a', '#a2854b', '#8c6c3c'], stone: '#c4b08a' },
};

// Everything below the sky is drawn through a pen that tints colours for dusk, night and grey weather.
class Pen {
  constructor(tint) { this.o = []; this.tint = tint; }
  c(col, a = 1) { const c = typeof col === 'string' ? hx(col) : col; return css(this.tint ? this.tint(c) : c, a); }
  add(s) { this.o.push(s); }
}

function windows(P, rng, x, top, w, h, opt) {
  const { lit, litP = 0.4, cw = 3, ch = 4, gx = 7, gy = 9, dark = '#3b3631' } = opt;
  const cols = Math.max(1, Math.floor((w - 4) / gx)), rows = Math.max(1, Math.floor((h - 6) / gy));
  const ox = x + (w - (cols - 1) * gx - cw) / 2;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (rng.chance(0.12)) continue;
    const on = lit && rng.chance(litP);
    P.add(`<rect x="${f1(ox + c * gx)}" y="${f1(top + 4 + r * gy)}" width="${cw}" height="${ch}" fill="${on ? '#ffd27a' : P.c(dark, 0.75)}"/>`);
  }
}

function smoke(P, rng, x, y, n, wind, col = '#6b6a68', a = 0.45) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const r = 3 + i * 1.6;
    s += `<circle cx="${f1(x + wind * i * 4 + rng.range(-2, 2))}" cy="${f1(y - i * 7)}" r="${f1(r)}" fill="${P.c(col, a * (1 - i / (n + 2)))}"/>`;
  }
  P.add(s);
}

function flag(P, x, y, color, h = 16, w = 12) {
  P.add(`<line x1="${x}" y1="${y}" x2="${x}" y2="${y - h}" stroke="${P.c('#3a3028')}" stroke-width="1.2"/><path d="M${x} ${y - h} l${w} 3 l-${w} 4 z" fill="${P.c(color)}"/>`);
}

function fire(P, rng, x, y, s = 1) {
  P.add(`<path d="M${x - 4 * s} ${y} q${2 * s} ${-9 * s} ${4 * s} ${-14 * s} q${2 * s} ${6 * s} ${4 * s} ${14 * s} z" fill="#f08a2c" opacity="0.9"/><path d="M${x - 2 * s} ${y} q${1 * s} ${-5 * s} ${2 * s} ${-8 * s} q${1 * s} ${4 * s} ${2 * s} ${8 * s} z" fill="#ffd45a"/>`);
}

// ---- houses --------------------------------------------------------------------------------------
function houseKind(rng, era, clim, size, core) {
  if (era >= 8 && core && size >= 2.2 && rng.chance(0.6)) return 'tower';
  if (era >= 6 && rng.chance(core ? 0.6 : 0.3)) return era >= 8 ? 'block' : 'brick';
  if (era === 0 && size < 2.2) return clim === 'dry' ? 'flat' : 'hut';
  if (clim === 'dry') return rng.chance(0.12) ? 'domed' : 'flat';
  if (clim === 'tropic') return 'stilt';
  return 'pitched';
}

function house(P, rng, kind, x, base, w, h, pal, ctx) {
  const wall = P.c(rng.pick(pal.walls)), roof = rng.pick(pal.roofs);
  const { lit, snow, era, ruined } = ctx;
  if (ruined) {
    const top = base - h * rng.range(0.35, 0.7);
    P.add(`<path d="M${x} ${base} L${x} ${f1(top + 4)} L${f1(x + w * 0.3)} ${f1(top)} L${f1(x + w * 0.5)} ${f1(top + 7)} L${f1(x + w * 0.75)} ${f1(top + 2)} L${x + w} ${f1(top + 9)} L${x + w} ${base} Z" fill="${P.c('#4a4440')}"/>`);
    if (rng.chance(0.5)) smoke(P, rng, x + w / 2, top - 4, 6, ctx.wind, '#3d3a38', 0.5);
    return;
  }
  const lw = { lit, litP: era >= 8 ? 0.6 : era >= 6 ? 0.45 : era >= 3 ? 0.3 : 0.15 };
  switch (kind) {
    case 'hut': {
      const wh = h * 0.45;
      P.add(`<rect x="${x}" y="${f1(base - wh)}" width="${w}" height="${f1(wh)}" fill="${wall}"/><path d="M${x - 2} ${f1(base - wh + 1)} Q${f1(x + w / 2)} ${f1(base - h - 4)} ${x + w + 2} ${f1(base - wh + 1)} Z" fill="${P.c(snow ? '#e8ecee' : '#b39a62')}"/><rect x="${f1(x + w / 2 - 2)}" y="${f1(base - 6)}" width="4" height="6" fill="${P.c('#3a2e22')}"/>`);
      if (lit && rng.chance(0.3)) P.add(`<rect x="${f1(x + w / 2 - 2)}" y="${f1(base - 6)}" width="4" height="6" fill="#f0a850"/>`);
      break;
    }
    case 'flat': case 'domed': {
      P.add(`<rect x="${x}" y="${f1(base - h)}" width="${w}" height="${f1(h)}" fill="${wall}"/><rect x="${x - 1}" y="${f1(base - h - 2)}" width="${w + 2}" height="3" fill="${P.c(roof)}"/>`);
      if (rng.chance(0.35) && w > 14) P.add(`<rect x="${f1(x + w * 0.55)}" y="${f1(base - h - 9)}" width="${f1(w * 0.35)}" height="8" fill="${wall}"/>`);
      if (kind === 'domed') P.add(`<path d="M${f1(x + w * 0.18)} ${f1(base - h - 1)} A${f1(w * 0.32)} ${f1(w * 0.36)} 0 0 1 ${f1(x + w * 0.82)} ${f1(base - h - 1)} Z" fill="${P.c(rng.pick(['#f4efe4', '#6f9fa0', '#c8a24a']))}"/>`);
      windows(P, rng, x, base - h, w, h, { ...lw, gx: 8, gy: 10 });
      break;
    }
    case 'pitched': {
      const rh = Math.min(w * (ctx.clim === 'cold' ? 0.75 : 0.5), 22);
      P.add(`<rect x="${x}" y="${f1(base - h)}" width="${w}" height="${f1(h)}" fill="${wall}"/><path d="M${x - 2} ${f1(base - h)} L${f1(x + w / 2)} ${f1(base - h - rh)} L${x + w + 2} ${f1(base - h)} Z" fill="${P.c(roof)}"/>`);
      if (snow) P.add(`<path d="M${x - 2} ${f1(base - h)} L${f1(x + w / 2)} ${f1(base - h - rh)} L${x + w + 2} ${f1(base - h)} L${f1(x + w * 0.8)} ${f1(base - h - rh * 0.35)} L${f1(x + w / 2)} ${f1(base - h - rh * 0.75)} L${f1(x + w * 0.2)} ${f1(base - h - rh * 0.35)} Z" fill="${P.c('#eef1f3')}"/>`);
      if (era >= 3 && era <= 4 && rng.chance(0.4)) for (let i = 1; i < 3; i++) P.add(`<line x1="${f1(x + (w * i) / 3)}" y1="${f1(base - h)}" x2="${f1(x + (w * i) / 3)}" y2="${base}" stroke="${P.c('#5a4030', 0.6)}" stroke-width="1"/>`);
      if (era >= 3 && rng.chance(ctx.clim === 'cold' ? 0.6 : 0.3)) {
        const cx = x + w * 0.72;
        P.add(`<rect x="${f1(cx)}" y="${f1(base - h - rh * 0.8)}" width="3" height="${f1(rh * 0.5)}" fill="${P.c('#6a4a3a')}"/>`);
        if (ctx.clim === 'cold' || ctx.weather === 'snow') smoke(P, rng, cx + 1.5, base - h - rh * 0.8 - 3, 4, ctx.wind, '#9a9894', 0.35);
      }
      windows(P, rng, x, base - h, w, h, { ...lw, gx: 8, gy: 10 });
      break;
    }
    case 'stilt': {
      const body = h * 0.75;
      for (let i = 0; i < 3; i++) P.add(`<line x1="${f1(x + 2 + (i * (w - 4)) / 2)}" y1="${base}" x2="${f1(x + 2 + (i * (w - 4)) / 2)}" y2="${f1(base - h + body)}" stroke="${P.c('#5a4630')}" stroke-width="1.5"/>`);
      P.add(`<rect x="${x}" y="${f1(base - h)}" width="${w}" height="${f1(body)}" fill="${wall}"/><path d="M${x - 5} ${f1(base - h + 2)} Q${f1(x + w / 2)} ${f1(base - h - 4)} ${x + w + 5} ${f1(base - h + 2)} L${f1(x + w * 0.75)} ${f1(base - h - 12)} L${f1(x + w * 0.25)} ${f1(base - h - 12)} Z" fill="${P.c(roof)}"/>`);
      windows(P, rng, x, base - h, w, body, { ...lw, gx: 9, gy: 12 });
      break;
    }
    case 'brick': {
      const col = rng.pick(['#9a5a44', '#8a4e3c', '#a8664c', '#7d5446']);
      P.add(`<rect x="${x}" y="${f1(base - h)}" width="${w}" height="${f1(h)}" fill="${P.c(col)}"/><rect x="${x - 1}" y="${f1(base - h - 3)}" width="${w + 2}" height="4" fill="${P.c('#4d4038')}"/>`);
      windows(P, rng, x, base - h, w, h, { ...lw, gx: 7, gy: 9, dark: '#2c2622' });
      if (rng.chance(0.25)) { // a factory chimney
        const cx = x + w * 0.3;
        const ch = h * rng.range(0.9, 1.6);
        P.add(`<path d="M${f1(cx)} ${f1(base - h)} L${f1(cx + 1)} ${f1(base - h - ch)} L${f1(cx + 6)} ${f1(base - h - ch)} L${f1(cx + 7)} ${f1(base - h)} Z" fill="${P.c('#6d3f30')}"/>`);
        smoke(P, rng, cx + 3.5, base - h - ch - 4, era >= 8 ? 3 : 9, ctx.wind, era >= 8 ? '#cfcfcf' : '#4a4644', 0.5);
      }
      break;
    }
    case 'block': {
      const col = rng.pick(['#b9b4aa', '#a7a39b', '#c7c0b2', '#9fa6a8']);
      P.add(`<rect x="${x}" y="${f1(base - h)}" width="${w}" height="${f1(h)}" fill="${P.c(col)}"/>`);
      windows(P, rng, x, base - h, w, h, { ...lw, cw: 4, ch: 3, gx: 6, gy: 7, dark: '#4b5660' });
      break;
    }
    case 'tower': {
      const col = rng.pick(['#8fa4b8', '#6f879e', '#a9bccb', '#7a8f9a', '#9aa0a6']);
      const set = rng.chance(0.4) ? rng.range(0.55, 0.75) : 1;
      const lowH = h * (set < 1 ? 0.7 : 1);
      P.add(`<rect x="${x}" y="${f1(base - lowH)}" width="${w}" height="${f1(lowH)}" fill="${P.c(col)}"/>`);
      if (set < 1) P.add(`<rect x="${f1(x + (w * (1 - set)) / 2)}" y="${f1(base - h)}" width="${f1(w * set)}" height="${f1(h - lowH + 1)}" fill="${P.c(mix(hx(col), [255, 255, 255], 0.1))}"/>`);
      if (era >= 10 && rng.chance(0.35)) P.add(`<path d="M${f1(x + w * 0.2)} ${f1(base - h)} Q${f1(x + w / 2)} ${f1(base - h - w * 0.9)} ${f1(x + w * 0.8)} ${f1(base - h)} Z" fill="${P.c(col)}"/>`);
      if (rng.chance(0.35)) P.add(`<line x1="${f1(x + w / 2)}" y1="${f1(base - h)}" x2="${f1(x + w / 2)}" y2="${f1(base - h - rng.range(8, 22))}" stroke="${P.c('#555')}" stroke-width="1"/>`);
      if (lit) windows(P, rng, x, base - lowH, w, lowH, { lit, litP: 0.55, cw: 3, ch: 2, gx: 5, gy: 5 });
      else for (let yy = base - lowH + 4; yy < base - 2; yy += 6) P.add(`<line x1="${x + 1}" y1="${f1(yy)}" x2="${x + w - 1}" y2="${f1(yy)}" stroke="${P.c('#e8f0f6', 0.35)}" stroke-width="1"/>`);
      break;
    }
    default: break;
  }
}

// ---- temples, palaces and wonders ----------------------------------------------------------------
const TEMPLE_WORDS = {
  folk: ['the sacred stones', 'the holy grove'],
  polytheist: ['the temple', 'the stepped shrine'],
  monotheist: ['the cathedral', 'the great domed house of prayer'],
  dualist: ['the fire temple', 'the fire temple'],
  philosophy: ['the hall of learning', 'the hall of learning'],
  mystic: ['the pagoda', 'the stupa'],
};

function temple(P, rng, rel, x, base, s, ctx) {
  const v = rel ? (rel.id * 7 + (rel.culture || 0)) % 2 : 0;
  const type = rel ? rel.type : 'folk';
  const marble = P.c('#ebe5d6'), stone = P.c(ctx.pal.stone), shadow = P.c('#8a8070');
  if (type === 'folk') {
    if (v === 0 || ctx.era <= 1) {
      P.add(`<ellipse cx="${x}" cy="${base}" rx="${f1(40 * s)}" ry="${f1(8 * s)}" fill="${P.c('#8f8a62')}"/>`);
      for (let i = -3; i <= 3; i++) P.add(`<rect x="${f1(x + i * 11 * s - 3 * s)}" y="${f1(base - (16 + (i % 2 ? 4 : 0)) * s)}" width="${f1(6 * s)}" height="${f1((16 + (i % 2 ? 4 : 0)) * s)}" fill="${P.c('#8d8d86')}"/>`);
      P.add(`<rect x="${f1(x - 13 * s)}" y="${f1(base - 21 * s)}" width="${f1(26 * s)}" height="${f1(4 * s)}" fill="${P.c('#7d7d77')}"/>`);
    } else {
      P.add(`<rect x="${f1(x - 3 * s)}" y="${f1(base - 30 * s)}" width="${f1(6 * s)}" height="${f1(30 * s)}" fill="${P.c('#5a4232')}"/><circle cx="${x}" cy="${f1(base - 42 * s)}" r="${f1(22 * s)}" fill="${P.c('#4f7a3e')}"/><circle cx="${f1(x - 14 * s)}" cy="${f1(base - 34 * s)}" r="${f1(13 * s)}" fill="${P.c('#5b8a46')}"/><circle cx="${f1(x + 15 * s)}" cy="${f1(base - 35 * s)}" r="${f1(12 * s)}" fill="${P.c('#46703a')}"/>`);
      for (let i = 0; i < 5; i++) P.add(`<line x1="${f1(x - 16 * s + i * 8 * s)}" y1="${f1(base - 26 * s)}" x2="${f1(x - 15 * s + i * 8 * s)}" y2="${f1(base - 16 * s)}" stroke="${P.c(['#c8402e', '#e8c84a', '#f4f0e6'][i % 3])}" stroke-width="1.5"/>`);
    }
    return { word: TEMPLE_WORDS.folk[v], top: base - 60 * s };
  }
  if (type === 'polytheist' && v === 1) { // stepped shrine
    for (let i = 0; i < 5; i++) P.add(`<rect x="${f1(x - (44 - i * 8) * s)}" y="${f1(base - (i + 1) * 11 * s)}" width="${f1((88 - i * 16) * s)}" height="${f1(11 * s + 0.5)}" fill="${i % 2 ? stone : P.c(mix(hx(ctx.pal.stone), [120, 100, 80], 0.15))}"/>`);
    P.add(`<rect x="${f1(x - 4 * s)}" y="${f1(base - 55 * s)}" width="${f1(8 * s)}" height="${f1(55 * s)}" fill="${shadow}" opacity="0.5"/><rect x="${f1(x - 10 * s)}" y="${f1(base - 66 * s)}" width="${f1(20 * s)}" height="${f1(11 * s)}" fill="${marble}"/>`);
    return { word: TEMPLE_WORDS.polytheist[1], top: base - 66 * s };
  }
  if (type === 'polytheist' || type === 'philosophy') { // a columned temple or hall
    const w = (type === 'philosophy' ? 84 : 70) * s, h = 30 * s;
    P.add(`<rect x="${f1(x - w / 2 - 6 * s)}" y="${f1(base - 6 * s)}" width="${f1(w + 12 * s)}" height="${f1(6 * s)}" fill="${stone}"/><rect x="${f1(x - w / 2 - 3 * s)}" y="${f1(base - 10 * s)}" width="${f1(w + 6 * s)}" height="${f1(4 * s)}" fill="${marble}"/>`);
    P.add(`<rect x="${f1(x - w / 2 + 4 * s)}" y="${f1(base - 10 * s - h)}" width="${f1(w - 8 * s)}" height="${f1(h)}" fill="${shadow}" opacity="0.55"/>`);
    const n = type === 'philosophy' ? 9 : 7;
    for (let i = 0; i < n; i++) P.add(`<rect x="${f1(x - w / 2 + 2 * s + (i * (w - 8 * s)) / (n - 1))}" y="${f1(base - 10 * s - h)}" width="${f1(4 * s)}" height="${f1(h)}" fill="${marble}"/>`);
    P.add(`<rect x="${f1(x - w / 2 - 2 * s)}" y="${f1(base - 16 * s - h)}" width="${f1(w + 4 * s)}" height="${f1(6 * s)}" fill="${marble}"/><path d="M${f1(x - w / 2 - 3 * s)} ${f1(base - 16 * s - h)} L${x} ${f1(base - 30 * s - h)} L${f1(x + w / 2 + 3 * s)} ${f1(base - 16 * s - h)} Z" fill="${marble}" stroke="${shadow}" stroke-width="0.6"/>`);
    if (type === 'philosophy') P.add(`<path d="M${f1(x - 13 * s)} ${f1(base - 28 * s - h)} A${f1(13 * s)} ${f1(14 * s)} 0 0 1 ${f1(x + 13 * s)} ${f1(base - 28 * s - h)} Z" fill="${P.c('#9fb4a8')}"/>`);
    return { word: TEMPLE_WORDS[type][0], top: base - 44 * s - h };
  }
  if (type === 'monotheist' && v === 0) { // a cathedral with two towers and a spire
    const w = 74 * s, h = 34 * s;
    P.add(`<rect x="${f1(x - w / 2)}" y="${f1(base - h)}" width="${f1(w)}" height="${f1(h)}" fill="${stone}"/><path d="M${f1(x - w / 2)} ${f1(base - h)} L${x} ${f1(base - h - 18 * s)} L${f1(x + w / 2)} ${f1(base - h)} Z" fill="${P.c('#6f6a64')}"/>`);
    for (const dx of [-w / 2 - 4 * s, w / 2 - 12 * s]) P.add(`<rect x="${f1(x + dx)}" y="${f1(base - h - 30 * s)}" width="${f1(16 * s)}" height="${f1(h + 30 * s)}" fill="${stone}"/><path d="M${f1(x + dx - 1)} ${f1(base - h - 30 * s)} L${f1(x + dx + 8 * s)} ${f1(base - h - 58 * s)} L${f1(x + dx + 16 * s + 1)} ${f1(base - h - 30 * s)} Z" fill="${P.c('#5d5a58')}"/>`);
    P.add(`<circle cx="${x}" cy="${f1(base - h + 12 * s)}" r="${f1(7 * s)}" fill="${ctx.lit ? '#ffcf70' : P.c('#6a5a7a')}"/><path d="M${f1(x - 6 * s)} ${base} L${f1(x - 6 * s)} ${f1(base - 9 * s)} Q${x} ${f1(base - 16 * s)} ${f1(x + 6 * s)} ${f1(base - 9 * s)} L${f1(x + 6 * s)} ${base} Z" fill="${P.c('#3a3028')}"/>`);
    return { word: TEMPLE_WORDS.monotheist[0], top: base - h - 58 * s };
  }
  if (type === 'monotheist') { // a great dome with slender towers
    const w = 64 * s, h = 26 * s;
    P.add(`<rect x="${f1(x - w / 2)}" y="${f1(base - h)}" width="${f1(w)}" height="${f1(h)}" fill="${marble}"/><path d="M${f1(x - 26 * s)} ${f1(base - h)} A${f1(26 * s)} ${f1(30 * s)} 0 0 1 ${f1(x + 26 * s)} ${f1(base - h)} Z" fill="${P.c(rng.pick(['#5f8f9a', '#d9c27a', '#e9e4da']))}"/><line x1="${x}" y1="${f1(base - h - 30 * s)}" x2="${x}" y2="${f1(base - h - 40 * s)}" stroke="${P.c('#c8a24a')}" stroke-width="${f1(1.5 * s)}"/>`);
    for (const dx of [-w / 2 - 12 * s, w / 2 + 8 * s]) P.add(`<rect x="${f1(x + dx)}" y="${f1(base - h - 46 * s)}" width="${f1(4 * s)}" height="${f1(h + 46 * s)}" fill="${marble}"/><path d="M${f1(x + dx - 1)} ${f1(base - h - 46 * s)} L${f1(x + dx + 2 * s)} ${f1(base - h - 54 * s)} L${f1(x + dx + 4 * s + 1)} ${f1(base - h - 46 * s)} Z" fill="${P.c('#5f8f9a')}"/>`);
    windows(P, rng, x - w / 2, base - h, w, h, { lit: ctx.lit, litP: 0.5, gx: 9, gy: 10 });
    return { word: TEMPLE_WORDS.monotheist[1], top: base - h - 54 * s };
  }
  if (type === 'dualist') {
    const w = 50 * s, h = 30 * s;
    P.add(`<rect x="${f1(x - w / 2 - 8 * s)}" y="${f1(base - 6 * s)}" width="${f1(w + 16 * s)}" height="${f1(6 * s)}" fill="${stone}"/><rect x="${f1(x - w / 2)}" y="${f1(base - 6 * s - h)}" width="${f1(w)}" height="${f1(h)}" fill="${stone}"/><rect x="${f1(x - w / 2 - 3 * s)}" y="${f1(base - 10 * s - h)}" width="${f1(w + 6 * s)}" height="${f1(4 * s)}" fill="${shadow}"/>`);
    for (let i = 0; i < 4; i++) P.add(`<rect x="${f1(x - w / 2 + 4 * s + i * (w - 12 * s) / 3)}" y="${f1(base - 6 * s - h)}" width="${f1(4 * s)}" height="${f1(h)}" fill="${P.c('#efe8d8')}"/>`);
    P.add(`<path d="M${f1(x - 8 * s)} ${f1(base - 10 * s - h)} L${f1(x - 5 * s)} ${f1(base - 16 * s - h)} L${f1(x + 5 * s)} ${f1(base - 16 * s - h)} L${f1(x + 8 * s)} ${f1(base - 10 * s - h)} Z" fill="${P.c('#6a5a4a')}"/>`);
    fire(P, rng, x, base - 16 * s - h, 1.3 * s);
    return { word: TEMPLE_WORDS.dualist[0], top: base - 36 * s - h };
  }
  if (type === 'mystic' && v === 1) { // a stupa
    P.add(`<rect x="${f1(x - 36 * s)}" y="${f1(base - 10 * s)}" width="${f1(72 * s)}" height="${f1(10 * s)}" fill="${stone}"/><path d="M${f1(x - 30 * s)} ${f1(base - 10 * s)} A${f1(30 * s)} ${f1(28 * s)} 0 0 1 ${f1(x + 30 * s)} ${f1(base - 10 * s)} Z" fill="${P.c('#f1ece0')}"/><rect x="${f1(x - 7 * s)}" y="${f1(base - 46 * s)}" width="${f1(14 * s)}" height="${f1(8 * s)}" fill="${P.c('#c8a24a')}"/>`);
    for (let i = 0; i < 6; i++) P.add(`<rect x="${f1(x - (5 - i * 0.7) * s)}" y="${f1(base - (50 + i * 4) * s)}" width="${f1((10 - i * 1.4) * s)}" height="${f1(2.5 * s)}" fill="${P.c('#c8a24a')}"/>`);
    return { word: TEMPLE_WORDS.mystic[1], top: base - 76 * s };
  }
  // a pagoda (mystic) — and the fallback
  const roofC = P.c(rng.pick(['#7a3a2a', '#3e5a4a', '#5a4a6a'])), wallC = P.c('#c9583e');
  let y = base;
  for (let i = 0; i < 5; i++) {
    const w = (46 - i * 7) * s, h = 11 * s;
    P.add(`<rect x="${f1(x - w / 2 + 4 * s)}" y="${f1(y - h)}" width="${f1(w - 8 * s)}" height="${f1(h)}" fill="${wallC}"/><path d="M${f1(x - w / 2 - 6 * s)} ${f1(y - h + 2 * s)} Q${f1(x - w / 4)} ${f1(y - h - 1 * s)} ${f1(x - w / 4)} ${f1(y - h - 5 * s)} L${f1(x + w / 4)} ${f1(y - h - 5 * s)} Q${f1(x + w / 4)} ${f1(y - h - 1 * s)} ${f1(x + w / 2 + 6 * s)} ${f1(y - h + 2 * s)} Z" fill="${roofC}"/>`);
    y -= h + 5 * s;
  }
  P.add(`<line x1="${x}" y1="${f1(y)}" x2="${x}" y2="${f1(y - 14 * s)}" stroke="${P.c('#c8a24a')}" stroke-width="${f1(2 * s)}"/>`);
  return { word: TEMPLE_WORDS.mystic[0], top: y - 14 * s };
}

function palace(P, rng, x, base, s, ctx, nation, occupier) {
  const { era } = ctx;
  const fc = occupier ? occupier.color : nation.color;
  const stone = P.c(ctx.pal.stone), marble = P.c('#ece6d8');
  let top;
  if (era <= 2) {
    const w = 80 * s, h = 26 * s;
    P.add(`<rect x="${f1(x - w / 2)}" y="${f1(base - h)}" width="${f1(w)}" height="${f1(h)}" fill="${stone}"/><rect x="${f1(x - w / 2 + 12 * s)}" y="${f1(base - h - 12 * s)}" width="${f1(w - 24 * s)}" height="${f1(12 * s)}" fill="${stone}"/><rect x="${f1(x - w / 2 - 2 * s)}" y="${f1(base - h - 2 * s)}" width="${f1(w + 4 * s)}" height="${f1(3 * s)}" fill="${P.c('#8a7a62')}"/>`);
    for (let i = 0; i < 8; i++) P.add(`<rect x="${f1(x - w / 2 + 4 * s + i * (w - 10 * s) / 7)}" y="${f1(base - h + 3 * s)}" width="${f1(3 * s)}" height="${f1(h - 3 * s)}" fill="${marble}" opacity="0.8"/>`);
    top = base - h - 12 * s;
  } else if (era <= 4) { // a keep with turrets
    const w = 46 * s, h = 52 * s;
    P.add(`<rect x="${f1(x - w / 2)}" y="${f1(base - h)}" width="${f1(w)}" height="${f1(h)}" fill="${stone}"/>`);
    for (let i = 0; i < 6; i++) P.add(`<rect x="${f1(x - w / 2 + i * w / 5.5)}" y="${f1(base - h - 5 * s)}" width="${f1(5 * s)}" height="${f1(5 * s)}" fill="${stone}"/>`);
    for (const dx of [-w / 2 - 9 * s, w / 2 - 3 * s]) P.add(`<rect x="${f1(x + dx)}" y="${f1(base - h - 14 * s)}" width="${f1(12 * s)}" height="${f1(h + 14 * s)}" fill="${stone}"/><path d="M${f1(x + dx - 2 * s)} ${f1(base - h - 14 * s)} L${f1(x + dx + 6 * s)} ${f1(base - h - 32 * s)} L${f1(x + dx + 14 * s)} ${f1(base - h - 14 * s)} Z" fill="${P.c(ctx.pal.roofs[0])}"/>`);
    windows(P, rng, x - w / 2, base - h, w, h, { lit: ctx.lit, litP: 0.4, cw: 3, ch: 6, gx: 10, gy: 14 });
    top = base - h - 32 * s;
  } else if (era <= 7) { // a palace with a dome and wings
    const w = 120 * s, h = 30 * s;
    P.add(`<rect x="${f1(x - w / 2)}" y="${f1(base - h)}" width="${f1(w)}" height="${f1(h)}" fill="${marble}"/><rect x="${f1(x - 22 * s)}" y="${f1(base - h - 12 * s)}" width="${f1(44 * s)}" height="${f1(12 * s)}" fill="${marble}"/><path d="M${f1(x - 18 * s)} ${f1(base - h - 12 * s)} A${f1(18 * s)} ${f1(20 * s)} 0 0 1 ${f1(x + 18 * s)} ${f1(base - h - 12 * s)} Z" fill="${P.c('#6f9a8a')}"/><rect x="${f1(x - w / 2 - 2 * s)}" y="${f1(base - h - 3 * s)}" width="${f1(w + 4 * s)}" height="${f1(3 * s)}" fill="${P.c('#b8ad98')}"/>`);
    windows(P, rng, x - w / 2, base - h, w, h, { lit: ctx.lit, litP: 0.6, cw: 3, ch: 6, gx: 8, gy: 11 });
    top = base - h - 34 * s;
  } else { // a government hall with a clock tower
    const w = 100 * s, h = 34 * s;
    P.add(`<rect x="${f1(x - w / 2)}" y="${f1(base - h)}" width="${f1(w)}" height="${f1(h)}" fill="${P.c('#d9d4c8')}"/><path d="M${f1(x - 20 * s)} ${f1(base - h)} A${f1(20 * s)} ${f1(16 * s)} 0 0 1 ${f1(x + 20 * s)} ${f1(base - h)} Z" fill="${P.c('#a9c4d4', 0.9)}"/>`);
    P.add(`<rect x="${f1(x + w / 2 - 14 * s)}" y="${f1(base - h - 60 * s)}" width="${f1(14 * s)}" height="${f1(h + 60 * s)}" fill="${P.c('#cfc8b8')}"/><circle cx="${f1(x + w / 2 - 7 * s)}" cy="${f1(base - h - 48 * s)}" r="${f1(4.5 * s)}" fill="${ctx.lit ? '#fff0c0' : P.c('#f4f0e6')}" stroke="${P.c('#555')}" stroke-width="0.6"/><path d="M${f1(x + w / 2 - 15 * s)} ${f1(base - h - 60 * s)} L${f1(x + w / 2 - 7 * s)} ${f1(base - h - 74 * s)} L${f1(x + w / 2 + 1 * s)} ${f1(base - h - 60 * s)} Z" fill="${P.c('#5a6066')}"/>`);
    windows(P, rng, x - w / 2, base - h, w, h, { lit: ctx.lit, litP: 0.7, cw: 3, ch: 5, gx: 7, gy: 9 });
    top = base - h - 34 * s;
  }
  flag(P, x, top, fc, 18 * s, 13 * s);
  return top;
}

const WONDER_SHAPES = [
  ['Ziggurat', 'ziggurat'], ['Hanging Gardens', 'gardens'], ['Colossus', 'colossus'], ['Tomb of', 'pyramid'],
  ['Great Library', 'library'], ['Lighthouse', 'lighthouse'], ['Temple of', 'bigtemple'], ['Great Wall', 'wall'],
  ['Amphitheatre', 'arena'], ['Grand Cathedral', 'cathedral'], ['Golden Palace', 'goldpalace'], ['University', 'university'],
  ['Great Bridge', 'bridge'], ['Observatory', 'observatory'], ['Dome of', 'dome'], ['Royal Academy', 'library'],
  ['Grand Canal', 'canal'], ['Iron Tower', 'irontower'], ['Crystal', 'crystal'], ['Skyscraper', 'skyscraper'],
  ['Great Dam', 'dam'], ['Launch Centre', 'rocket'], ['World Archive', 'archive'], ['Orbital Ring', 'ring'],
];
const shapeOf = (w) => (WONDER_SHAPES.find(([k]) => w.name.includes(k)) || [0, 'bigtemple'])[1];

function wonder(P, rng, w, x, base, ctx) {
  const shape = shapeOf(w);
  const gold = P.c('#d4ad4a'), marble = P.c('#efe9dc'), stone = P.c(ctx.pal.stone), dark = P.c('#4a4440');
  if (w.destroyed) { // ruins: broken columns and rubble
    P.add(`<path d="M${x - 50} ${base} L${x - 44} ${base - 10} L${x - 30} ${base - 6} L${x - 18} ${base - 16} L${x} ${base - 8} L${x + 16} ${base - 14} L${x + 34} ${base - 5} L${x + 50} ${base} Z" fill="${P.c('#9a9488')}"/>`);
    for (const [dx, h] of [[-34, 34], [-18, 22], [6, 40], [26, 15]]) P.add(`<rect x="${x + dx}" y="${base - h}" width="6" height="${h}" fill="${P.c('#bdb6a6')}"/>`);
    return;
  }
  switch (shape) {
    case 'ziggurat': for (let i = 0; i < 6; i++) P.add(`<rect x="${x - 70 + i * 11}" y="${base - (i + 1) * 15}" width="${140 - i * 22}" height="15.5" fill="${P.c(i % 2 ? '#b89a6a' : '#a88a5a')}"/>`); P.add(`<rect x="${x - 5}" y="${base - 90}" width="10" height="90" fill="${dark}" opacity="0.35"/>`); break;
    case 'gardens': for (let i = 0; i < 4; i++) { P.add(`<rect x="${x - 60 + i * 12}" y="${base - (i + 1) * 20}" width="${120 - i * 24}" height="20.5" fill="${P.c('#c8b48a')}"/>`); for (let j = 0; j < 8 - i * 2; j++) P.add(`<path d="M${x - 56 + i * 12 + j * 14} ${base - (i + 1) * 20} q4 10 0 ${14}" stroke="${P.c('#4f8a3e')}" stroke-width="4" fill="none"/>`); } break;
    case 'colossus': P.add(`<rect x="${x - 18}" y="${base - 16}" width="36" height="16" fill="${stone}"/><path d="M${x - 8} ${base - 16} L${x - 6} ${base - 70} L${x - 12} ${base - 100} L${x - 4} ${base - 112} L${x + 4} ${base - 112} L${x + 12} ${base - 100} L${x + 22} ${base - 140} L${x + 26} ${base - 138} L${x + 14} ${base - 96} L${x + 6} ${base - 70} L${x + 8} ${base - 16} Z" fill="${P.c('#a8783a')}"/><circle cx="${x}" cy="${base - 120}" r="8" fill="${P.c('#a8783a')}"/>`); fire(P, rng, x + 24, base - 140, 1); break;
    case 'pyramid': P.add(`<path d="M${x - 80} ${base} L${x} ${base - 92} L${x + 80} ${base} Z" fill="${P.c('#d8c08a')}"/><path d="M${x} ${base - 92} L${x + 80} ${base} L${x + 20} ${base} Z" fill="${P.c('#b89c68')}"/><path d="M${x - 7} ${base - 84} L${x} ${base - 92} L${x + 7} ${base - 84} Z" fill="${gold}"/>`); break;
    case 'library': case 'bigtemple': {
      const w = shape === 'library' ? 130 : 110, h = 46;
      P.add(`<rect x="${x - w / 2 - 8}" y="${base - 10}" width="${w + 16}" height="10" fill="${stone}"/><rect x="${x - w / 2 + 4}" y="${base - 10 - h}" width="${w - 8}" height="${h}" fill="${P.c('#9a9080')}"/>`);
      for (let i = 0; i < 10; i++) P.add(`<rect x="${x - w / 2 + 2 + (i * (w - 8)) / 9}" y="${base - 10 - h}" width="5" height="${h}" fill="${marble}"/>`);
      P.add(`<rect x="${x - w / 2 - 3}" y="${base - 18 - h}" width="${w + 6}" height="8" fill="${marble}"/><path d="M${x - w / 2 - 4} ${base - 18 - h} L${x} ${base - 40 - h} L${x + w / 2 + 4} ${base - 18 - h} Z" fill="${marble}"/>`);
      if (shape === 'library') P.add(`<path d="M${x - 20} ${base - 36 - h} A20 22 0 0 1 ${x + 20} ${base - 36 - h} Z" fill="${P.c('#7aa090')}"/>`);
      break;
    }
    case 'lighthouse': P.add(`<path d="M${x - 22} ${base} L${x - 12} ${base - 120} L${x + 12} ${base - 120} L${x + 22} ${base} Z" fill="${marble}"/><rect x="${x - 16}" y="${base - 128}" width="32" height="8" fill="${stone}"/><rect x="${x - 9}" y="${base - 146}" width="18" height="18" fill="${stone}"/>`); P.add(`<circle cx="${x}" cy="${base - 138}" r="${ctx.lit ? 26 : 12}" fill="#ffd45a" opacity="${ctx.lit ? 0.35 : 0.25}"/>`); fire(P, rng, x, base - 130, 1.2); break;
    case 'wall': {
      P.add(`<path d="M0 ${G - 52} Q 200 ${G - 80} 420 ${G - 62} T 900 ${G - 70} L900 ${G - 58} Q 640 ${G - 46} 420 ${G - 52} T 0 ${G - 40} Z" fill="${P.c('#9a9282')}"/>`);
      for (let i = 0; i < 9; i++) { const tx = 40 + i * 105, ty = G - 60 - Math.sin(i * 1.3) * 10; P.add(`<rect x="${tx}" y="${f1(ty - 16)}" width="14" height="22" fill="${P.c('#8a8272')}"/>`); }
      break;
    }
    case 'arena': {
      P.add(`<path d="M${x - 70} ${base} L${x - 70} ${base - 44} Q${x} ${base - 58} ${x + 70} ${base - 44} L${x + 70} ${base} Z" fill="${P.c('#d2c4a4')}"/>`);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) P.add(`<path d="M${x - 66 + i * 11.2} ${base - 4 - r * 14} l0 -7 q3 -4 6 0 l0 7 z" fill="${dark}" opacity="0.55"/>`);
      break;
    }
    case 'cathedral': temple(P, rng, { id: 0, culture: 0, type: 'monotheist' }, x, base, 1.6, ctx); break;
    case 'goldpalace': { const t = palace(P, rng, x, base, 1.1, { ...ctx, era: Math.max(5, ctx.era) }, { color: [212, 173, 74] }); P.add(`<path d="M${x - 18} ${f1(t + 20)} A18 20 0 0 1 ${x + 18} ${f1(t + 20)} Z" fill="${gold}"/>`); break; }
    case 'university': P.add(`<rect x="${x - 60}" y="${base - 36}" width="120" height="36" fill="${P.c('#c9b49a')}"/><rect x="${x - 8}" y="${base - 96}" width="16" height="60" fill="${P.c('#c9b49a')}"/><circle cx="${x}" cy="${base - 84}" r="5" fill="${P.c('#f4f0e6')}"/><path d="M${x - 10} ${base - 96} L${x} ${base - 114} L${x + 10} ${base - 96} Z" fill="${P.c('#5a5a5a')}"/>`); windows(P, rng, x - 60, base - 36, 120, 36, { lit: ctx.lit, litP: 0.6, cw: 3, ch: 6, gx: 9, gy: 12 }); break;
    case 'bridge': {
      const y = H - 46;
      P.add(`<rect x="60" y="${y - 10}" width="780" height="10" fill="${stone}"/>`);
      for (let i = 0; i < 8; i++) P.add(`<path d="M${70 + i * 96} ${y} L${70 + i * 96} ${y + 46} L${86 + i * 96} ${y + 46} Q${118 + i * 96} ${y + 8} ${150 + i * 96} ${y + 46} L${166 + i * 96} ${y + 46} L${166 + i * 96} ${y} Z" fill="${stone}"/>`);
      break;
    }
    case 'observatory': P.add(`<rect x="${x - 16}" y="${base - 70}" width="32" height="70" fill="${marble}"/><path d="M${x - 20} ${base - 70} A20 20 0 0 1 ${x + 20} ${base - 70} Z" fill="${P.c('#8a9aa8')}"/><rect x="${x - 2}" y="${base - 92}" width="5" height="10" fill="${dark}" transform="rotate(30 ${x} ${base - 86})"/>`); break;
    case 'dome': P.add(`<rect x="${x - 50}" y="${base - 40}" width="100" height="40" fill="${marble}"/><rect x="${x - 34}" y="${base - 58}" width="68" height="18" fill="${marble}"/><path d="M${x - 34} ${base - 58} A34 42 0 0 1 ${x + 34} ${base - 58} Z" fill="${P.c('#b0714a')}"/><rect x="${x - 4}" y="${base - 112}" width="8" height="14" fill="${marble}"/><circle cx="${x}" cy="${base - 114}" r="3" fill="${gold}"/>`); break;
    case 'canal': { const y = H - 30; P.add(`<rect x="0" y="${y}" width="${W}" height="16" fill="${P.c('#4f86a8')}"/><rect x="0" y="${y - 3}" width="${W}" height="3" fill="${stone}"/><rect x="0" y="${y + 16}" width="${W}" height="3" fill="${stone}"/>`); for (let i = 0; i < 4; i++) P.add(`<path d="M${120 + i * 190} ${y + 7} l24 0 l-4 6 l-16 0 z" fill="${P.c('#5a3a2a')}"/>`); break; }
    case 'irontower': {
      P.add(`<path d="M${x - 34} ${base} L${x - 6} ${base - 150} L${x + 6} ${base - 150} L${x + 34} ${base} L${x + 22} ${base} Q${x} ${base - 36} ${x - 22} ${base} Z" fill="${P.c('#6a5446')}"/>`);
      for (let i = 1; i < 10; i++) { const y = base - i * 15, hw = 34 - (28 * i) / 10; P.add(`<line x1="${f1(x - hw)}" y1="${y}" x2="${f1(x + hw)}" y2="${y - 15}" stroke="${P.c('#4a3a30')}" stroke-width="0.8"/><line x1="${f1(x + hw)}" y1="${y}" x2="${f1(x - hw)}" y2="${y - 15}" stroke="${P.c('#4a3a30')}" stroke-width="0.8"/>`); }
      P.add(`<line x1="${x}" y1="${base - 150}" x2="${x}" y2="${base - 172}" stroke="${P.c('#4a3a30')}" stroke-width="2"/>`);
      break;
    }
    case 'crystal': P.add(`<path d="M${x - 90} ${base} L${x - 90} ${base - 30} Q${x} ${base - 80} ${x + 90} ${base - 30} L${x + 90} ${base} Z" fill="${P.c('#b8d4e0', 0.9)}" stroke="${P.c('#7a96a6')}" stroke-width="1"/>`); for (let i = 1; i < 12; i++) P.add(`<line x1="${x - 90 + i * 15}" y1="${base}" x2="${x - 90 + i * 15}" y2="${f1(base - 30 - Math.sin((i / 12) * Math.PI) * 25)}" stroke="${P.c('#7a96a6')}" stroke-width="0.7"/>`); break;
    case 'skyscraper': P.add(`<rect x="${x - 18}" y="${base - 170}" width="36" height="170" fill="${P.c('#8a9ab0')}"/><rect x="${x - 12}" y="${base - 200}" width="24" height="30" fill="${P.c('#9aaabe')}"/><rect x="${x - 6}" y="${base - 220}" width="12" height="20" fill="${P.c('#aabace')}"/><line x1="${x}" y1="${base - 220}" x2="${x}" y2="${base - 250}" stroke="${P.c('#777')}" stroke-width="1.5"/>`); if (ctx.lit) windows(P, rng, x - 18, base - 170, 36, 170, { lit: true, litP: 0.6, cw: 3, ch: 2, gx: 5, gy: 5 }); break;
    case 'dam': P.add(`<path d="M${x - 110} ${G - 30} Q${x} ${G - 10} ${x + 110} ${G - 30} L${x + 110} ${G - 80} Q${x} ${G - 64} ${x - 110} ${G - 80} Z" fill="${P.c('#c4c0b4')}"/><path d="M${x - 110} ${G - 80} Q${x} ${G - 64} ${x + 110} ${G - 80} L${x + 110} ${G - 84} Q${x} ${G - 70} ${x - 110} ${G - 84} Z" fill="${P.c('#4f86a8')}"/>`); break;
    case 'rocket': {
      P.add(`<rect x="${x + 14}" y="${base - 130}" width="8" height="130" fill="${P.c('#b84a3a')}"/>`);
      for (let i = 1; i < 12; i++) P.add(`<line x1="${x + 14}" y1="${base - i * 11}" x2="${x + 22}" y2="${base - i * 11 - 6}" stroke="${P.c('#7a2a20')}" stroke-width="0.8"/>`);
      P.add(`<rect x="${x - 7}" y="${base - 118}" width="14" height="108" fill="${P.c('#f0eee8')}"/><path d="M${x - 7} ${base - 118} Q${x} ${base - 140} ${x + 7} ${base - 118} Z" fill="${P.c('#f0eee8')}"/><path d="M${x - 7} ${base - 22} l-7 12 l7 0 z M${x + 7} ${base - 22} l7 12 l-7 0 z" fill="${P.c('#555')}"/>`);
      break;
    }
    case 'archive': P.add(`<rect x="${x - 70}" y="${base - 40}" width="140" height="40" fill="${P.c('#dcdad4')}"/><ellipse cx="${x}" cy="${base - 46}" rx="60" ry="10" fill="${P.c('#a9c4d4')}"/><ellipse cx="${x}" cy="${base - 56}" rx="40" ry="8" fill="${P.c('#c4d8e4')}"/>`); windows(P, rng, x - 70, base - 40, 140, 40, { lit: ctx.lit, litP: 0.7, cw: 4, ch: 3, gx: 7, gy: 7 }); break;
    case 'ring': P.add(`<ellipse cx="${W / 2}" cy="40" rx="520" ry="46" fill="none" stroke="${P.c('#d8dce6', 0.7)}" stroke-width="3"/><line x1="${x}" y1="${base}" x2="${x}" y2="${G - 210}" stroke="${P.c('#c8ccd6', 0.8)}" stroke-width="1.5"/><rect x="${x - 10}" y="${base - 20}" width="20" height="20" fill="${P.c('#9aa0aa')}"/>`); break;
    default: break;
  }
}

// ---- ships ---------------------------------------------------------------------------------------
function ship(P, rng, x, y, s, era, sail, dir = 1, black = false) {
  const hullC = P.c(black ? '#1e1a18' : '#5a3a26');
  const sailC = black ? '#1a1a1a' : sail;
  const d = dir;
  if (era <= 2) { // galley
    P.add(`<path d="M${x - 26 * s * d} ${y - 6 * s} Q${x - 22 * s * d} ${y + 2 * s} ${x - 12 * s * d} ${y + 3 * s} L${x + 16 * s * d} ${y + 3 * s} Q${x + 26 * s * d} ${y} ${x + 30 * s * d} ${y - 8 * s} L${x + 24 * s * d} ${y - 3 * s} L${x - 20 * s * d} ${y - 3 * s} Z" fill="${hullC}"/>`);
    for (let i = 0; i < 6; i++) P.add(`<line x1="${f1(x - 14 * s * d + i * 5 * s * d)}" y1="${f1(y)}" x2="${f1(x - 17 * s * d + i * 5 * s * d)}" y2="${f1(y + 7 * s)}" stroke="${hullC}" stroke-width="0.8"/>`);
    P.add(`<line x1="${x}" y1="${y - 3 * s}" x2="${x}" y2="${y - 30 * s}" stroke="${hullC}" stroke-width="1.2"/><path d="M${x - 11 * s} ${y - 28 * s} L${x + 11 * s} ${y - 28 * s} L${x + 12 * s} ${y - 10 * s} L${x - 12 * s} ${y - 10 * s} Z" fill="${P.c(sailC)}"/>`);
  } else if (era <= 5) { // a three-masted sailing ship
    P.add(`<path d="M${x - 30 * s * d} ${y - 12 * s} L${x - 26 * s * d} ${y + 3 * s} L${x + 22 * s * d} ${y + 3 * s} L${x + 32 * s * d} ${y - 6 * s} L${x - 18 * s * d} ${y - 6 * s} L${x - 18 * s * d} ${y - 12 * s} Z" fill="${hullC}"/>`);
    for (const [mx, mh] of [[-12, 34], [2, 42], [16, 30]]) {
      const X = x + mx * s * d;
      P.add(`<line x1="${f1(X)}" y1="${f1(y - 6 * s)}" x2="${f1(X)}" y2="${f1(y - mh * s)}" stroke="${hullC}" stroke-width="1"/>`);
      for (let k = 0; k < 2; k++) P.add(`<path d="M${f1(X - 8 * s)} ${f1(y - (mh - 2 - k * 13) * s)} Q${f1(X + 3 * s * d)} ${f1(y - (mh - 8 - k * 13) * s)} ${f1(X + 8 * s)} ${f1(y - (mh - 2 - k * 13) * s)} L${f1(X + 8 * s)} ${f1(y - (mh - 13 - k * 13) * s)} L${f1(X - 8 * s)} ${f1(y - (mh - 13 - k * 13) * s)} Z" fill="${P.c(sailC)}"/>`);
    }
  } else if (era <= 7) { // steamer
    P.add(`<path d="M${x - 34 * s} ${y - 8 * s} L${x - 30 * s} ${y + 3 * s} L${x + 30 * s} ${y + 3 * s} L${x + 36 * s} ${y - 8 * s} Z" fill="${P.c(black ? '#1e1a18' : '#2e2a2a')}"/><rect x="${x - 18 * s}" y="${y - 16 * s}" width="${30 * s}" height="${8 * s}" fill="${P.c('#e8e4da')}"/><rect x="${x - 4 * s}" y="${y - 28 * s}" width="${6 * s}" height="${12 * s}" fill="${P.c(sail)}"/>`);
    smoke(P, rng, x - 1 * s, y - 31 * s, 6, 1.2, '#55524f', 0.45);
  } else { // container ship / ferry
    P.add(`<path d="M${x - 44 * s} ${y - 8 * s} L${x - 40 * s} ${y + 3 * s} L${x + 40 * s} ${y + 3 * s} L${x + 46 * s} ${y - 8 * s} Z" fill="${P.c('#30363c')}"/>`);
    for (let i = 0; i < 7; i++) for (let k = 0; k < 2; k++) P.add(`<rect x="${f1(x - 34 * s + i * 9 * s)}" y="${f1(y - (14 + k * 5) * s)}" width="${f1(8 * s)}" height="${f1(5 * s)}" fill="${P.c(['#b84a3a', '#3a7ab8', '#d8a43a', '#4a9a6a'][(i + k * 3) % 4])}"/>`);
    P.add(`<rect x="${x + 30 * s}" y="${y - 22 * s}" width="${8 * s}" height="${14 * s}" fill="${P.c('#e8e8e8')}"/>`);
  }
}

// ---- the whole picture ---------------------------------------------------------------------------
export function cityScene(app, pid) {
  const st = app.sim.state, sim = app.sim;
  const pr = st.provinces[pid], wp = app.world.provinces[pid];
  const owner = pr.owner >= 0 ? st.nations[pr.owner] : null;
  const era = owner ? owner.era : Math.min(sim.worldEra, 1);
  const year = yearOf(st.tick);
  const rng = new RNG(`city:${pid}:${Math.floor(year / 10)}:${pr.name}`);
  const clim = climateOf(wp), pal = PAL[clim];
  const biomeKey = BIOMES[wp.mainBiome] ? BIOMES[wp.mainBiome].key : 'grassland';
  const cp = cityPop(pr);
  const size = clamp(Math.log10(Math.max(cp, 100)) - 2, 0, 5.2);
  const rel = st.religions[pr.religion];
  const isCap = owner && owner.capital === pid;
  const occupier = pr.occ >= 0 ? st.nations[pr.occ] : null;
  // a siege is drawn only while the besieging army is still before the walls
  const sieger = pr.siege > 0 && pr.sieger >= 0 && Object.values(st.armies || {}).some((a) => a.prov === pid && a.nation === pr.sieger) ? st.nations[pr.sieger] : null;
  let plague = null;
  for (const did of sim.activeDiseases || []) { const d = st.diseases[did]; if (d && d.I && d.I[pid] > 0.002) plague = d; }
  const band = st.pirates && Object.values(st.pirates).find((b) => b.active && b.haven === pid);

  // time of day and weather
  const tr = rng.next();
  const tod = tr < 0.6 ? 'day' : tr < 0.85 ? 'dusk' : 'night';
  let weather = 'clear';
  if (clim === 'cold' && rng.chance(0.45)) weather = 'snow';
  else if (['wetforest', 'jungle', 'wetland', 'forest'].includes(biomeKey) && rng.chance(0.3)) weather = 'rain';
  else if (rng.chance(0.18)) weather = 'cloud';
  const smog = (era === 6 || era === 7) && tod !== 'night';
  const lit = tod === 'night' || (tod === 'dusk' && rng.chance(0.5));
  const wind = rng.chance(0.5) ? 1 : -1;
  const tint = tod === 'night' ? (c) => mix(c, [18, 26, 58], 0.62)
    : tod === 'dusk' ? (c) => mix(c, [160, 84, 60], 0.18)
      : weather !== 'clear' ? (c) => mix(c, [150, 155, 160], 0.14) : null;
  const P = new Pen(tint);
  const ctx = { era, clim, pal, lit, snow: weather === 'snow', weather, wind, rng };

  // sky
  let stops;
  if (tod === 'night') stops = ['#060b1e', '#18244a'];
  else if (tod === 'dusk') stops = ['#2c3564', '#d9825a', '#f6c98a'];
  else if (weather !== 'clear') stops = ['#8e99a4', '#cfd4d6'];
  else stops = clim === 'dry' ? ['#6fa6da', '#f1e4c4'] : ['#7fb0dc', '#e2ecf0'];
  if (smog) stops[stops.length - 1] = css(mix(hx(stops[stops.length - 1]), [176, 156, 120], 0.55));
  const uid = `${pid}-${year}`;
  let svg = `<defs><linearGradient id="cv-sky-${uid}" x1="0" y1="0" x2="0" y2="1">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>
    <linearGradient id="cv-sea-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.c('#5b8fb0')}"/><stop offset="1" stop-color="${P.c('#2a5574')}"/></linearGradient>
    <linearGradient id="cv-smog-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a8a6a" stop-opacity="0"/><stop offset="0.75" stop-color="#9a8a6a" stop-opacity="0.28"/><stop offset="1" stop-color="#9a8a6a" stop-opacity="0.1"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#cv-sky-${uid})"/>`;
  if (tod === 'night') {
    for (let i = 0; i < 70; i++) svg += `<circle cx="${f1(rng.range(0, W))}" cy="${f1(rng.range(0, G - 60))}" r="${f1(rng.range(0.4, 1.3))}" fill="#fff" opacity="${f1(rng.range(0.3, 0.9))}"/>`;
    const mx = rng.range(120, 780), my = rng.range(40, 90);
    svg += `<circle cx="${f1(mx)}" cy="${f1(my)}" r="16" fill="#f4eed6"/><circle cx="${f1(mx + 7)}" cy="${f1(my - 4)}" r="14" fill="${stops[0]}"/>`;
  } else if (tod === 'dusk') svg += `<circle cx="${f1(rng.range(150, 750))}" cy="${G - 46}" r="30" fill="#ffd9a0" opacity="0.85"/>`;
  else if (weather === 'clear') { const sx = rng.range(80, 820); svg += `<circle cx="${f1(sx)}" cy="62" r="40" fill="#fffbe8" opacity="0.35"/><circle cx="${f1(sx)}" cy="62" r="20" fill="#fffbe8"/>`; }
  const nClouds = weather === 'clear' ? rng.int(1, 4) : rng.int(5, 9);
  for (let i = 0; i < nClouds; i++) {
    const cx = rng.range(0, W), cy = rng.range(30, 140), cw = rng.range(50, 130);
    const cc = tod === 'night' ? '#2a3450' : tod === 'dusk' ? '#e8b49a' : weather === 'clear' ? '#ffffff' : '#b4bac0';
    svg += `<g opacity="${tod === 'night' ? 0.5 : 0.85}"><ellipse cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1(cw / 2)}" ry="${f1(cw / 7)}" fill="${cc}"/><ellipse cx="${f1(cx - cw / 6)}" cy="${f1(cy - cw / 9)}" rx="${f1(cw / 4)}" ry="${f1(cw / 7)}" fill="${cc}"/><ellipse cx="${f1(cx + cw / 7)}" cy="${f1(cy - cw / 12)}" rx="${f1(cw / 5)}" ry="${f1(cw / 8)}" fill="${cc}"/></g>`;
  }
  // the orbital ring and rockets of the space age hang in the sky
  if (era >= 10 && rng.chance(0.4)) svg += `<path d="M${f1(rng.range(500, 800))} ${G - 40} q-40 -120 -10 -230" stroke="#fff" stroke-width="2" fill="none" opacity="0.6"/>`;

  // far mountains or hills
  const farC = mix(hx(stops[stops.length - 1]), [92, 104, 120], 0.45);
  const mtn = (wp.mountainFrac || 0) > 0.12 || ['mountain', 'alpine'].includes(biomeKey);
  if (mtn) {
    const amp = 60 + (wp.mountainFrac || 0.3) * 100;
    let d = `M0 ${G - 30}`;
    const peaks = [];
    for (let x = 0; x <= W; x += rng.range(50, 95)) {
      const py = G - 40 - amp * rng.range(0.45, 1);
      peaks.push([x, py]);
      d += ` L${f1(x)} ${f1(py)} L${f1(x + rng.range(20, 40))} ${f1(py + rng.range(25, 55))}`;
    }
    d += ` L${W} ${G - 30} L${W} ${G} L0 ${G} Z`;
    P.add(`<path d="${d}" fill="${P.c(farC)}"/>`);
    if (wp.avgTemp < 16 || biomeKey === 'alpine') for (const [x, y] of peaks) if (y < G - 40 - amp * 0.6) P.add(`<path d="M${f1(x - 11)} ${f1(y + 14)} L${f1(x)} ${f1(y)} L${f1(x + 9)} ${f1(y + 12)} L${f1(x + 3)} ${f1(y + 9)} L${f1(x - 3)} ${f1(y + 15)} Z" fill="${P.c('#f2f4f6')}"/>`);
  }
  if (wp.volcano >= 0) {
    const vx = rng.chance(0.5) ? rng.range(80, 260) : rng.range(640, 820);
    P.add(`<path d="M${f1(vx - 130)} ${G - 20} L${f1(vx - 18)} ${G - 150} L${f1(vx + 18)} ${G - 150} L${f1(vx + 130)} ${G - 20} Z" fill="${P.c(mix(farC, [70, 60, 56], 0.4))}"/>`);
    smoke(P, rng, vx, G - 158, 9, wind * 1.5, '#7d7874', 0.5);
  }
  const hillC = mix(BIOMES[wp.mainBiome] ? BIOMES[wp.mainBiome].color : [148, 172, 96], farC, 0.35);
  {
    let d = `M0 ${G}`;
    for (let x = 0; x <= W + 60; x += 60) d += ` Q${f1(x + 30)} ${f1(G - 16 - rng.range(0, 18))} ${x + 60} ${f1(G - 6 - rng.range(0, 10))}`;
    d += ` L${W} ${G + 10} L0 ${G + 10} Z`;
    P.add(`<path d="${d}" fill="${P.c(weather === 'snow' ? mix(hillC, [236, 240, 244], 0.7) : hillC)}"/>`);
  }
  // woods along the hills
  if ((wp.forestFrac || 0) > 0.15) {
    const n = Math.round(20 + wp.forestFrac * 50);
    for (let i = 0; i < n; i++) {
      const x = rng.range(0, W), y = G - rng.range(2, 14), s = rng.range(0.7, 1.3);
      const tc = P.c(mix([52, 92, 56], [30, 60, 40], rng.next()));
      if (clim === 'cold') P.add(`<path d="M${f1(x)} ${f1(y - 20 * s)} L${f1(x - 6 * s)} ${f1(y)} L${f1(x + 6 * s)} ${f1(y)} Z" fill="${tc}"/>${weather === 'snow' ? `<path d="M${f1(x)} ${f1(y - 20 * s)} L${f1(x - 3 * s)} ${f1(y - 12 * s)} L${f1(x + 3 * s)} ${f1(y - 12 * s)} Z" fill="${P.c('#eef1f3')}"/>` : ''}`);
      else if (clim === 'tropic' || clim === 'dry') P.add(`<path d="M${f1(x)} ${f1(y)} q2 -10 ${f1(1 * s)} ${f1(-20 * s)}" stroke="${P.c('#6a5232')}" stroke-width="1.5" fill="none"/><path d="M${f1(x + s)} ${f1(y - 20 * s)} q-9 -2 -13 6 M${f1(x + s)} ${f1(y - 20 * s)} q9 -2 13 6 M${f1(x + s)} ${f1(y - 20 * s)} q-4 -8 -11 -6 M${f1(x + s)} ${f1(y - 20 * s)} q4 -8 11 -6" stroke="${tc}" stroke-width="2.5" fill="none"/>`);
      else P.add(`<rect x="${f1(x - 1)}" y="${f1(y - 8 * s)}" width="2" height="${f1(8 * s)}" fill="${P.c('#5a4232')}"/><circle cx="${f1(x)}" cy="${f1(y - 13 * s)}" r="${f1(7 * s)}" fill="${tc}"/>`);
    }
  }
  // wonders that sit in the landscape (a great wall on the hills, a dam in the valley) go behind the city
  const wonders = (pr.wonders || []).map((id) => st.wonders[id]).filter(Boolean);
  const ruins = Object.values(st.wonders).filter((w) => w.prov === pid && w.destroyed);
  for (const w of wonders) if (['wall', 'dam', 'ring'].includes(shapeOf(w))) wonder(P, rng, w, rng.range(300, 600), G, ctx);

  // the ground
  const groundC = weather === 'snow' ? [234, 238, 242] : mix(hillC, [168, 150, 100], 0.15);
  P.add(`<rect x="0" y="${G - 2}" width="${W}" height="${H - G + 2}" fill="${P.c(groundC)}"/>`);
  // fields in the foreground
  const fertile = !['desert', 'colddesert', 'ice', 'tundra', 'alpine'].includes(biomeKey) && weather !== 'snow';
  if (fertile && era < 9) {
    const dry = pr.drought > 0 || pr.famine > 0;
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
      const fx = side < 0 ? 0 : W, x1 = fx + side * (60 + i * 50), x2 = fx + side * (100 + i * 50);
      const c = i % 2 ? (dry ? [176, 150, 96] : [196, 178, 92]) : (dry ? [150, 130, 84] : [118, 150, 74]);
      P.add(`<path d="M${fx} ${G + 14 + i * 4} L${f1(x1)} ${G + 10} L${f1(x2)} ${G + 10} L${fx + side * 40} ${H} L${fx} ${H} Z" fill="${P.c(c)}" opacity="0.7"/>`);
    }
  }

  // the city
  const span = clamp(170 + size * 120, 170, 800);
  const x0 = W / 2 - span / 2, x1 = W / 2 + span / 2;
  const houses = [];
  const rows = size < 1 ? 1 : size < 2.5 ? 2 : 3;
  const ruinP = clamp(pr.devast * 0.7, 0, 0.6);
  for (let r = 0; r < rows; r++) {
    const base = G - 8 + r * 6 + (rows - 1 - r) * -4;
    let x = x0 + rng.range(0, 10) + (r === rows - 1 ? 0 : 6);
    while (x < x1 - 12) {
      const core = Math.abs(x - W / 2) < span * 0.22;
      const kind = houseKind(rng, era, clim, size, core);
      let w = kind === 'tower' ? rng.range(16, 28) : kind === 'hut' ? rng.range(12, 18) : rng.range(14, 30);
      const storey = 9;
      let st0 = 1 + Math.floor(rng.range(0, 1 + size * 0.7)) + (era >= 3 ? 1 : 0) + (era >= 5 ? 1 : 0);
      if (kind === 'hut') st0 = 2;
      if (kind === 'brick') st0 = rng.int(3, 7);
      if (kind === 'block') st0 = rng.int(4, 10);
      let h = st0 * storey * (r === 0 ? 1.1 : 0.9) * (0.75 + 0.25 * (1 - Math.abs(x - W / 2) / (span / 2)));
      if (kind === 'tower') h = storey * rng.range(8, 10 + size * 5) * (1 - Math.abs(x - W / 2) / span);
      if (r === rows - 1) h = Math.min(h, kind === 'tower' ? h : 40);
      houses.push({ kind, x, base, w, h, row: r, ruined: rng.chance(ruinP) });
      x += w + rng.range(-3, 3) + (size < 1 ? rng.range(6, 18) : 1);
    }
  }
  // back rows, then the great buildings, then the front row
  const ctxH = (h) => ({ ...ctx, ruined: h.ruined });
  for (const h of houses) if (h.row < rows - 1) house(P, rng, h.kind, f1(h.x), h.base, f1(h.w), h.h, pal, ctxH(h));
  const landmarks = [];
  const tx = isCap ? W / 2 - span * 0.18 : W / 2 + rng.range(-30, 30);
  const sT = clamp(0.75 + size * 0.14, 0.75, 1.35);
  const tem = rel && size >= 0.6 ? temple(P, rng, rel, f1(tx), G - 10, sT, ctx) : null;
  if (tem) landmarks.push('temple');
  if (rel && st.religions && Object.values(st.religions).some((r) => r.holy === pid) && tem) for (let i = 0; i < 10; i++) { const an = (i / 10) * Math.PI * 2, cy = tem.top + 4; P.add(`<line x1="${f1(tx + Math.cos(an) * 9)}" y1="${f1(cy + Math.sin(an) * 9)}" x2="${f1(tx + Math.cos(an) * 17)}" y2="${f1(cy + Math.sin(an) * 17)}" stroke="#f4d27a" stroke-width="1.5" opacity="0.75"/>`); }
  let palaceTop = null;
  if (isCap) palaceTop = palace(P, rng, f1(W / 2 + span * 0.2), G - 10, sT, ctx, owner, occupier);
  const placed = wonders.filter((w) => !['wall', 'dam', 'ring'].includes(shapeOf(w)));
  const spots = [W / 2 - span * 0.42, W / 2 + span * 0.42, W / 2 - span * 0.05, W / 2 + span * 0.3];
  placed.slice(0, 4).forEach((w, i) => {
    const s = shapeOf(w);
    const x = s === 'lighthouse' || s === 'colossus' ? (wp.coastal ? clamp(spots[i % 2], 90, 810) : spots[i]) : clamp(spots[i], 90, 810);
    if (s === 'bridge' || s === 'canal') wonder(P, rng, w, x, G, ctx); else wonder(P, rng, w, f1(x), G - 6, ctx);
  });
  ruins.slice(0, 2).forEach((w, i) => wonder(P, rng, w, f1(i ? x1 + 40 : x0 - 40), G + 4, ctx));
  for (const h of houses) if (h.row === rows - 1) house(P, rng, h.kind, f1(h.x), h.base, f1(h.w), h.h, pal, ctxH(h));

  // walls
  let wallWord = '';
  if (pr.fort > 0 && era <= 4 && size >= 0.8) {
    const hW = clamp(14 + pr.fort * 4, 16, 36), base = G + 8, stone = P.c(pal.stone), dark = P.c(mix(hx(pal.stone), [60, 56, 50], 0.35));
    P.add(`<rect x="${f1(x0 - 14)}" y="${f1(base - hW)}" width="${f1(span + 28)}" height="${f1(hW)}" fill="${stone}"/>`);
    for (let x = x0 - 14; x < x1 + 10; x += 9) P.add(`<rect x="${f1(x)}" y="${f1(base - hW - 5)}" width="5" height="5" fill="${stone}"/>`);
    let towers = 0;
    for (let x = x0 - 14; x <= x1 + 14; x += 88) {
      towers++;
      P.add(`<rect x="${f1(x - 8)}" y="${f1(base - hW - 14)}" width="16" height="${f1(hW + 14)}" fill="${dark}"/>`);
      if (era >= 3 && clim !== 'dry') P.add(`<path d="M${f1(x - 10)} ${f1(base - hW - 14)} L${f1(x)} ${f1(base - hW - 30)} L${f1(x + 10)} ${f1(base - hW - 14)} Z" fill="${P.c(pal.roofs[0])}"/>`);
      else for (let k = 0; k < 3; k++) P.add(`<rect x="${f1(x - 8 + k * 6)}" y="${f1(base - hW - 19)}" width="4" height="5" fill="${dark}"/>`);
    }
    P.add(`<rect x="${W / 2 - 18}" y="${f1(base - hW - 12)}" width="36" height="${f1(hW + 12)}" fill="${dark}"/><path d="M${W / 2 - 9} ${base} L${W / 2 - 9} ${f1(base - hW * 0.6)} Q${W / 2} ${f1(base - hW * 0.6 - 10)} ${W / 2 + 9} ${f1(base - hW * 0.6)} L${W / 2 + 9} ${base} Z" fill="${P.c('#2a2420')}"/>`);
    const gateFlag = occupier || owner;
    if (gateFlag) flag(P, W / 2, base - hW - 12, gateFlag.color, 14, 10);
    wallWord = `Its walls stand ${towers} towers strong`;
  } else if (pr.fort > 0 && era <= 6 && size >= 0.8) {
    const base = G + 10;
    let d = `M${f1(x0 - 30)} ${base}`;
    for (let x = x0 - 30; x < x1 + 30; x += 70) d += ` L${f1(x + 20)} ${base - 12} L${f1(x + 35)} ${base - 4} L${f1(x + 50)} ${base - 12} L${f1(x + 70)} ${base}`;
    P.add(`<path d="${d} Z" fill="${P.c(mix(hx(pal.stone), [110, 120, 80], 0.4))}"/>`);
    wallWord = 'Low star-shaped earthworks guard its approaches';
  } else if (era <= 1 && size >= 0.8 && clim !== 'dry') {
    for (let x = x0 - 10; x < x1 + 10; x += 4) P.add(`<path d="M${f1(x)} ${G + 7} L${f1(x)} ${G - 1} L${f1(x + 1.5)} ${G - 4} L${f1(x + 3)} ${G - 1} L${f1(x + 3)} ${G + 7} Z" fill="${P.c('#7a5a3a')}"/>`);
    wallWord = 'A wooden palisade rings it';
  }

  // water, roads and traffic in the foreground
  let portWord = '';
  if (wp.coastal) {
    let d = `M0 ${G + 22}`;
    for (let x = 0; x <= W; x += 50) d += ` Q${x + 25} ${f1(G + 18 + rng.range(-3, 3))} ${x + 50} ${f1(G + 22 + rng.range(-2, 2))}`;
    d += ` L${W} ${H} L0 ${H} Z`;
    P.add(`<path d="${d}" fill="url(#cv-sea-${uid})"/>`);
    if (era >= 1) P.add(`<rect x="${f1(x0)}" y="${G + 18}" width="${f1(span)}" height="5" fill="${P.c(pal.stone)}"/>`);
    for (let i = 0; i < 40; i++) { const x = rng.range(0, W), y = rng.range(G + 30, H - 4); P.add(`<line x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x + rng.range(6, 18))}" y2="${f1(y)}" stroke="${P.c('#d8e8f0', 0.35)}" stroke-width="1"/>`); }
    const nShips = clamp(Math.round(size * 1.1 + rng.range(0, 2) + (pr.trade > 2 ? 1 : 0)), 1, 7);
    const sail = owner ? owner.color : [236, 228, 210];
    for (let i = 0; i < nShips; i++) ship(P, rng, rng.range(60, W - 60), rng.range(G + 46, H - 14), rng.range(0.8, 1.25), era, rng.chance(0.5) ? sail : [236, 228, 210], rng.chance(0.5) ? 1 : -1);
    if (band) for (let i = 0; i < clamp(Math.round(band.ships / 6), 1, 3); i++) ship(P, rng, rng.range(40, W - 40), rng.range(G + 50, H - 10), 1.1, Math.min(era, 5), '#1a1a1a', rng.chance(0.5) ? 1 : -1, true);
    portWord = era >= 8 ? 'Container ships and ferries crowd its harbour' : era >= 6 ? 'Steamships smoke at its quays' : nShips >= 3 ? 'Ships crowd its harbour' : 'A few boats lie in its harbour';
    if (band) portWord += `, and black sails among them: ${esc(band.name)} make${/s\b/.test(band.name.split(' ').pop()) && !/^the Brotherhood/i.test(band.name) ? '' : 's'} it their lair`;
  } else if (wp.river) {
    const y0 = G + 34;
    P.add(`<path d="M0 ${y0} Q ${W / 3} ${y0 + 18} ${W / 2} ${y0 + 10} T ${W} ${y0 + 24} L${W} ${y0 + 40 + wp.river * 4} Q ${W / 2} ${y0 + 30 + wp.river * 4} 0 ${y0 + 20 + wp.river * 4} Z" fill="url(#cv-sea-${uid})"/>`);
    const by = y0 + 10, stone = P.c(era >= 6 ? '#7a7672' : pal.stone);
    P.add(`<rect x="${W / 2 - 46}" y="${by - 6}" width="92" height="7" fill="${stone}"/>`);
    if (era >= 6) for (let i = 0; i < 6; i++) P.add(`<line x1="${W / 2 - 46 + i * 18}" y1="${by - 6}" x2="${W / 2 - 37 + i * 18}" y2="${by - 18}" stroke="${stone}" stroke-width="1.5"/><line x1="${W / 2 - 28 + i * 18}" y1="${by - 6}" x2="${W / 2 - 37 + i * 18}" y2="${by - 18}" stroke="${stone}" stroke-width="1.5"/>`);
    for (let i = 0; i < 3; i++) P.add(`<path d="M${W / 2 - 44 + i * 30} ${by + 1} L${W / 2 - 44 + i * 30} ${by + 18} L${W / 2 - 40 + i * 30} ${by + 18} Q${W / 2 - 29 + i * 30} ${by + 4} ${W / 2 - 18 + i * 30} ${by + 18} L${W / 2 - 14 + i * 30} ${by + 18} L${W / 2 - 14 + i * 30} ${by + 1} Z" fill="${stone}"/>`);
    portWord = 'A bridge carries the road over the river';
  }
  if (!wp.coastal) { // the road to the gate
    P.add(`<path d="M${W / 2 - 14} ${G + 8} L${W / 2 + 14} ${G + 8} L${W / 2 + 90} ${H} L${W / 2 - 90} ${H} Z" fill="${P.c(era >= 8 ? '#5a5a5c' : '#b8a27a')}" opacity="0.85"/>`);
    if (era >= 8) for (let y = G + 20; y < H; y += 18) P.add(`<rect x="${W / 2 - 1}" y="${y}" width="2" height="8" fill="${P.c('#f0e8c0')}"/>`);
  }
  if (era >= 6 && era <= 8 && !wp.coastal) { // the railway
    const ry = H - 24;
    P.add(`<rect x="0" y="${ry}" width="${W}" height="3" fill="${P.c('#4a4440')}"/>`);
    for (let x = 0; x < W; x += 9) P.add(`<rect x="${x}" y="${ry + 2}" width="4" height="3" fill="${P.c('#6a5440')}"/>`);
    const tx0 = rng.range(80, 600);
    P.add(`<rect x="${f1(tx0)}" y="${ry - 14}" width="30" height="13" fill="${P.c('#2a2a2a')}"/><rect x="${f1(tx0 + 22)}" y="${ry - 22}" width="5" height="8" fill="${P.c('#2a2a2a')}"/>`);
    for (let i = 1; i < 5; i++) P.add(`<rect x="${f1(tx0 - i * 30)}" y="${ry - 12}" width="27" height="11" fill="${P.c(['#7a3a2a', '#3a5a3a'][i % 2])}"/>`);
    smoke(P, rng, tx0 + 24.5, ry - 26, 8, -1.4, era >= 8 ? '#dddddd' : '#5a5856', 0.45);
  } else if (era >= 8 && !wp.coastal) {
    for (let i = 0; i < 6; i++) { const t = rng.next(), y = G + 14 + t * (H - G - 20), x = W / 2 + (rng.chance(0.5) ? -1 : 1) * (10 + t * 60); P.add(`<rect x="${f1(x - 5)}" y="${f1(y)}" width="10" height="5" rx="2" fill="${P.c(rng.pick(['#b84a3a', '#3a6ab8', '#e8e4da', '#2a2a2a', '#d8a43a']))}"/>`); }
  } else if (era <= 5 && !wp.coastal && size >= 0.5) { // a cart on the road
    const t = rng.range(0.3, 0.8), y = G + 14 + t * (H - G - 30), x = W / 2 + rng.range(-20, 20) * t;
    P.add(`<rect x="${f1(x - 9)}" y="${f1(y - 8)}" width="16" height="7" fill="${P.c('#7a5232')}"/><circle cx="${f1(x - 4)}" cy="${f1(y)}" r="3.5" fill="none" stroke="${P.c('#3a2a1a')}" stroke-width="1.5"/><ellipse cx="${f1(x + 14)}" cy="${f1(y - 6)}" rx="6" ry="4" fill="${P.c(rng.pick(['#5a4232', '#c8b89a', '#3a3028']))}"/>`);
  }

  // war, plague, riot
  const fires = [];
  if (sieger) {
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
      const x = W / 2 + side * (span / 2 + 30 + i * 26), y = wp.coastal ? G + 16 - (i % 2) * 3 : H - 30 - (i % 2) * 18;
      if (x < 10 || x > W - 10) continue;
      P.add(`<path d="M${f1(x - 10)} ${y} L${f1(x)} ${y - 16} L${f1(x + 10)} ${y} Z" fill="${P.c('#e8e0cc')}"/><path d="M${f1(x - 3)} ${y} L${f1(x)} ${y - 8} L${f1(x + 3)} ${y} Z" fill="${P.c('#4a4036')}"/>`);
      if (i === 0) flag(P, x, y - 16, sieger.color, 14, 10);
    }
    for (let i = 0; i < 3; i++) fires.push([rng.range(x0 + 20, x1 - 20), G - rng.range(20, 50)]);
    const ex = clamp(W / 2 - span / 2 - 70, 40, W - 40), ey = wp.coastal ? G + 14 : H - 50;
    if (era <= 3) P.add(`<path d="M${ex - 14} ${ey} L${ex} ${ey - 26} L${ex + 14} ${ey} Z" fill="none" stroke="${P.c('#5a4030')}" stroke-width="2"/><line x1="${ex - 20}" y1="${ey - 34}" x2="${ex + 22}" y2="${ey - 18}" stroke="${P.c('#5a4030')}" stroke-width="2.5"/>`);
    else { P.add(`<rect x="${ex - 12}" y="${ey - 8}" width="22" height="5" fill="${P.c('#2a2a2a')}" transform="rotate(-15 ${ex} ${ey})"/><circle cx="${ex - 6}" cy="${ey}" r="5" fill="none" stroke="${P.c('#4a3a2a')}" stroke-width="2"/>`); smoke(P, rng, ex + 16, ey - 14, 5, 1, '#dcdcdc', 0.6); }
  }
  if (pr.unrest > 55) for (let i = 0; i < 2; i++) fires.push([rng.range(x0 + 20, x1 - 20), G - rng.range(15, 35)]);
  for (const [fx, fy] of fires) { fire(P, rng, fx, fy, 1.4); smoke(P, rng, fx, fy - 18, 9, wind, '#3a3634', 0.5); }
  if (plague) for (let i = 0; i < 3; i++) { const x = rng.chance(0.5) ? rng.range(20, x0 - 10) : rng.range(x1 + 10, W - 20); if (x > 10 && x < W - 10) { const py = wp.coastal ? G + 12 + i * 2 : G + 20 + i * 6; fire(P, rng, x, py, 0.9); smoke(P, rng, x, py - 14, 8, wind, '#5a5654', 0.45); } }

  // weather on top
  if (weather === 'snow') for (let i = 0; i < 140; i++) P.add(`<circle cx="${f1(rng.range(0, W))}" cy="${f1(rng.range(0, H))}" r="${f1(rng.range(0.8, 2))}" fill="#fff" opacity="0.85"/>`);
  if (weather === 'rain') for (let i = 0; i < 120; i++) { const x = rng.range(0, W), y = rng.range(0, H); P.add(`<line x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x - 3)}" y2="${f1(y + 10)}" stroke="#d8e4ec" stroke-width="0.8" opacity="0.5"/>`); }
  if (smog) P.add(`<rect x="0" y="${G - 170}" width="${W}" height="200" fill="url(#cv-smog-${uid})"/>`);

  svg += P.o.join('');
  return {
    svg: `<svg class="cv" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`A view of ${pr.name}`)}">${svg}</svg>`,
    text: describe(st, pr, wp, { owner, isCap, occupier, sieger, plague, rel, tem, wallWord, portWord, wonders, ruins, tod, weather, era, size, clim, cp }),
    year, tod, weather,
  };
}

const TOD = { day: '', dusk: 'at dusk', night: 'by night' };
const WEATHER = { clear: '', cloud: 'under grey skies', rain: 'in the rain', snow: 'in the snow' };
const CLIMATE_HOUSES = {
  dry: 'flat-roofed whitewashed houses', temperate: 'tiled and thatched houses', cold: 'steep-roofed timber houses', tropic: 'houses raised on stilts under broad thatch',
};

function describe(st, pr, wp, o) {
  const cls = settlementClass(pr).toLowerCase();
  const a = /^[aeiou]/.test(cls) ? 'an' : 'a';
  const where = wp.coastal ? ' on the shore' : wp.river ? ' on its river' : (wp.mountainFrac || 0) > 0.3 ? ' under the mountains' : '';
  const realm = o.owner ? `${o.isCap ? 'the capital of' : 'in'} ${needsArticle(o.owner.name) ? 'the ' : ''}${link('n', o.owner.id, o.owner.name)}` : 'among peoples with no state';
  const when = [TOD[o.tod], WEATHER[o.weather]].filter(Boolean).join(' ');
  const town = ['hamlet', 'village', 'town'].includes(cls) ? 'town' : 'city';
  const out = [`${esc(pr.name)}${when ? ' ' + when : ''}: ${a} ${cls} of about ${fmtPop(o.cp)}${where}, ${realm}.`];
  let houses = o.era >= 8 ? 'towers of glass and concrete rise over older streets' : o.era >= 6 ? 'brick terraces and factory chimneys crowd its streets' : o.era === 0 && o.size < 2.2 && o.clim !== 'dry' ? 'its people live in round thatched huts' : `its people live in ${CLIMATE_HOUSES[o.clim]}`;
  out.push(houses.charAt(0).toUpperCase() + houses.slice(1) + '.');
  if (o.tem && o.rel) out.push(`Over the roofs ${/stones$/.test(o.tem.word) ? 'stand' : 'stands'} ${o.tem.word} of ${faithArticle(o.rel.name) ? 'the ' : ''}${link('r', o.rel.id, o.rel.name)}${st.religions && Object.values(st.religions).some((r) => r.holy === pr.id) ? ', a holy place' : ''}.`);
  if (o.isCap) out.push(o.era <= 2 ? 'The ruler holds court in a great hall.' : o.era <= 4 ? `The ruler's keep looms over the ${town}.` : o.era <= 7 ? 'The palace dome marks the seat of government.' : 'A clock tower marks the halls of government.');
  if (o.wallWord) out.push(o.wallWord + '.');
  const sky = o.wonders.filter((w) => !['bridge', 'canal', 'ring'].includes(shapeOf(w))).slice(0, 4).map((w) => `the ${esc(w.name)}`);
  if (sky.length) out.push(`${sky.length > 1 ? sky.slice(0, -1).join(', ') + ' and ' + sky[sky.length - 1] : sky[0]} ${sky.length > 1 || /Gardens/.test(sky[0]) ? 'dominate' : 'dominates'} the skyline.`.replace(/^the/, 'The'));
  for (const w of o.wonders.filter((w) => ['bridge', 'canal', 'ring'].includes(shapeOf(w)))) out.push(`The ${esc(w.name)} ${shapeOf(w) === 'ring' ? 'arcs across the sky' : 'spans the foreground'}.`);
  if (o.ruins.length) out.push(`The ruins of ${o.ruins.slice(0, 2).map((w) => `the ${esc(w.name)}`).join(' and ')} lie outside the ${town}.`);
  if (o.portWord) out.push(o.portWord + '.');
  if (o.sieger) out.push(`<span class="hot">The camp of ${needsArticle(o.sieger.name) ? 'the ' : ''}${link('n', o.sieger.id, o.sieger.name)} surrounds it; the ${town} is under siege and burning.</span>`);
  else if (o.occupier) out.push(`<span class="hot">The banners of ${needsArticle(o.occupier.name) ? 'the ' : ''}${link('n', o.occupier.id, o.occupier.name)} fly over the gate.</span>`);
  if (pr.devast > 0.25) out.push('Many houses are burnt-out shells.');
  if (o.plague) out.push(`<span class="sick">${esc(o.plague.name)} is in the ${town}; pyres smoke outside it.</span>`);
  if (pr.unrest > 55) out.push('Rioters have set fires in the streets.');
  if (pr.famine > 0) out.push('The fields are bare and the people hungry.');
  return out.join(' ');
}

export function openCityView(app, pid) {
  const st = app.sim.state;
  const pr = st.provinces[pid];
  if (!pr) return;
  const v = cityScene(app, pid);
  if (app.achieve) app.achieve('cityview');
  app.showOverlay(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h1 style="font-size:20px">A view of ${esc(pr.name)}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 8px">Year ${fmtInt(v.year)} · as a traveller on the road might have drawn it</p>
    <div class="cv-wrap">${v.svg}</div>
    <p class="cv-text">${v.text}</p>
    <p class="muted" style="font-size:12px;margin:4px 0 0">Drawn from the land, climate, faith, wealth and troubles of the place; come back in another age and it will look different.</p>`);
  const card = document.getElementById('overlay-card');
  card.style.width = 'min(860px, 100%)';
  card.onclick = (e) => {
    if (e.target.closest('[data-close-overlay]')) { app.hideOverlay(); return; }
    const l = e.target.closest('[data-k][data-id]');
    if (l) { e.preventDefault(); app.hideOverlay(); app.navigate(l.dataset.k, +l.dataset.id); }
  };
}
