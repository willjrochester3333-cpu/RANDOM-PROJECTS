// Map modes: how provinces are coloured.
import { ERAS } from '../../sim/data.js';
import { clamp } from '../../core/util.js';
import { knownProvinces } from '../../sim/peoples.js';

export const MAP_MODES = [
  { key: 'political', name: 'Nations', icon: '⚑', hint: 'Who rules where' },
  { key: 'terrain', name: 'Terrain', icon: '⛰', hint: 'The land itself' },
  { key: 'culture', name: 'Peoples', icon: '☺', hint: 'Cultures and languages' },
  { key: 'religion', name: 'Faiths', icon: '☀', hint: 'Religions' },
  { key: 'population', name: 'Population', icon: '◍', hint: 'Population density' },
  { key: 'development', name: 'Development', icon: '▲', hint: 'Wealth and infrastructure' },
  { key: 'era', name: 'Technology', icon: '⚙', hint: 'Technological era of each nation' },
  { key: 'plague', name: 'Plague', icon: '☣', hint: 'Disease outbreaks' },
  { key: 'unrest', name: 'Unrest', icon: '✊', hint: 'Restless provinces' },
  { key: 'trade', name: 'Trade', icon: '⇄', hint: 'Trade routes and wealth' },
  { key: 'diplomacy', name: 'Diplomacy', icon: '⚭', hint: 'Relations of the selected nation' },
  { key: 'known', name: 'Known world', icon: '⌖', hint: 'What the selected nation knows of the world' },
];

// perceptual-ish ramps
const HEAT = [[255, 247, 236], [253, 212, 158], [252, 141, 89], [215, 48, 31], [127, 0, 0]];
const GREENS = [[240, 249, 232], [186, 228, 188], [123, 204, 196], [43, 140, 190], [8, 64, 129]];
const PLAGUE = [[247, 252, 240], [204, 235, 197], [168, 221, 181], [78, 179, 211], [8, 104, 172]];
const UNREST = [[26, 152, 80], [145, 207, 96], [254, 224, 139], [252, 141, 89], [215, 48, 39]];

function ramp(stops, t) {
  t = clamp(t, 0, 1) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(t));
  const f = t - i;
  const a = stops[i], b = stops[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

function hexToRgb(h) {
  const v = parseInt(h.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function provinceColors(mode, sim, world, history, selNation) {
  const st = sim.state;
  const P = st.provinces.length;
  const out = new Uint8ClampedArray(P * 4);
  let stripe = null;
  const set = (p, c, a) => { const k = p * 4; out[k] = c[0]; out[k + 1] = c[1]; out[k + 2] = c[2]; out[k + 3] = a; };
  const W = world.provinces;
  if (mode === 'terrain') return { provColor: out, stripe }; // transparent (seasonal snow may still be painted)
  if (mode === 'known') {
    const known = knownProvinces(sim, selNation);
    for (let p = 0; p < P; p++) {
      const owner = history ? history.owner[p] : st.provinces[p].owner;
      if (!selNation) set(p, [0, 0, 0], 0);
      else if (owner === selNation.id) set(p, selNation.color, 150);
      else if (known[p]) set(p, [0, 0, 0], 0);
      else set(p, [214, 196, 160], 235);
    }
    return { provColor: out, stripe };
  }
  for (let p = 0; p < P; p++) {
    const pr = st.provinces[p];
    const owner = history ? history.owner[p] : pr.owner;
    const nat = owner >= 0 ? st.nations[owner] : null;
    switch (mode) {
      case 'political': {
        if (nat) set(p, nat.color, 128);
        else set(p, [0, 0, 0], 0);
        if (!history && pr.occ >= 0 && st.nations[pr.occ]) {
          if (!stripe) stripe = new Uint8ClampedArray(P * 4);
          const oc = st.nations[pr.occ].color;
          const k = p * 4;
          stripe[k] = oc[0]; stripe[k + 1] = oc[1]; stripe[k + 2] = oc[2]; stripe[k + 3] = 200;
        }
        break;
      }
      case 'culture': {
        const c = st.cultures[history ? history.culture[p] : pr.culture];
        if (c && pr.pop > 50) set(p, c.color, 150); else set(p, [0, 0, 0], 0);
        break;
      }
      case 'religion': {
        const r = st.religions[history ? history.religion[p] : pr.religion];
        if (r && pr.pop > 50) set(p, r.color, 150); else set(p, [0, 0, 0], 0);
        break;
      }
      case 'population': {
        const dens = pr.pop / Math.max(1, W[p].area);
        const t = clamp((Math.log10(dens + 1) - 2.5) / 4.2, 0, 1);
        set(p, ramp(HEAT, t), pr.pop > 10 ? 175 : 0);
        break;
      }
      case 'development': {
        const t = clamp(Math.log2(pr.dev + 1) / 5, 0, 1);
        set(p, ramp(GREENS, t), 170);
        break;
      }
      case 'era': {
        if (nat) set(p, hexToRgb(ERAS[nat.era].color), 175); else set(p, [0, 0, 0], 0);
        break;
      }
      case 'plague': {
        let inf = 0, rec = 0;
        for (const did of sim.activeDiseases) {
          const d = st.diseases[did];
          if (d && d.I) { inf += d.I[p]; rec = Math.max(rec, d.R[p]); }
        }
        if (inf > 0.0005) set(p, ramp([[255, 255, 180], [255, 190, 60], [230, 60, 30], [120, 0, 30]], clamp(Math.sqrt(inf * 8), 0, 1)), 200);
        else if (rec > 0.05) set(p, [150, 170, 190], 90 + Math.round(rec * 60));
        else if (pr.plagueHit > 0.02) set(p, [120, 110, 100], 70);
        else set(p, [0, 0, 0], 0);
        break;
      }
      case 'unrest': {
        if (nat) set(p, ramp(UNREST, pr.unrest / 80), 170); else set(p, [0, 0, 0], 0);
        break;
      }
      case 'trade': {
        const t = clamp(pr.trade / 6, 0, 1);
        if (pr.trade > 0.05) set(p, ramp([[255, 244, 200], [240, 190, 80], [190, 110, 20], [110, 50, 10]], t), 160);
        else set(p, [0, 0, 0], 0);
        break;
      }
      case 'diplomacy': {
        if (!nat) { set(p, [0, 0, 0], 0); break; }
        if (!selNation) { set(p, nat.color, 110); break; }
        const s = selNation;
        let c;
        if (nat.id === s.id) c = [240, 200, 60];
        else if (s.wars.some((wid) => { const w = st.wars[wid]; return w && w.active && ((w.att.includes(s.id) && w.def.includes(nat.id)) || (w.def.includes(s.id) && w.att.includes(nat.id))); })) c = [200, 30, 30];
        else if (s.allies.includes(nat.id)) c = [40, 160, 70];
        else if (s.vassals.includes(nat.id)) c = [120, 200, 120];
        else if (s.overlord === nat.id) c = [60, 110, 200];
        else if (s.truce[nat.id]) c = [230, 140, 50];
        else {
          const op = s.rel[nat.id] ?? 0;
          c = op >= 0 ? [Math.round(235 - op * 0.8), 235, Math.round(235 - op * 0.8)] : [235, Math.round(235 + op * 0.9), Math.round(235 + op * 0.9)];
        }
        set(p, c, 175);
        break;
      }
      default:
        set(p, [0, 0, 0], 0);
    }
  }
  return { provColor: out, stripe };
}
