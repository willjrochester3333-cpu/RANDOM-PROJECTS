// Coin portraits: every ruler (and notable person) gets a profile bust struck on a coin or medal.
// Deterministic per person: face shape, hair, beard and headgear depend on the person, their
// role, their realm's government and the age they lived in. Pure SVG strings.
import { RNG } from '../core/rng.js';

const METALS = {
  gold: { hi: '#f6dc8a', mid: '#d4a93c', lo: '#8f6a14', ink: '#6e500c' },
  silver: { hi: '#f1f2f5', mid: '#bfc2ca', lo: '#7b7f8a', ink: '#5a5e68' },
  bronze: { hi: '#f0b27e', mid: '#b8743c', lo: '#6e3f17', ink: '#55300f' },
};

/** Catmull-Rom spline through points -> smooth closed SVG path */
function smooth(pts, closed = true) {
  const n = pts.length;
  const P = (i) => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const t = 0.18;
    const c1 = [p1[0] + (p2[0] - p0[0]) * t, p1[1] + (p2[1] - p0[1]) * t];
    const c2 = [p2[0] - (p3[0] - p1[0]) * t, p2[1] - (p3[1] - p1[1]) * t];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return closed ? d + 'Z' : d;
}

function headgearFor(p, nation, era) {
  if (p.role === 'general' || p.role === 'veteran') return era >= 7 ? 'cap' : 'helmet';
  if (p.great === 'prophet') return 'hood';
  if (p.great === 'scholar' || p.great === 'philosopher') return era <= 2 ? 'laurel' : 'none';
  const ruling = p.role === 'ruler' || p.role === 'deposed' || p.role === 'former' || (p.titles && p.titles.length);
  if (!ruling || !nation) return 'none';
  const gov = nation.gov;
  if (era >= 7) return 'none';
  if (gov === 'theocracy') return 'mitre';
  if (gov === 'horde') return 'helmet';
  if (gov === 'tribe' || gov === 'chiefdom') return 'band';
  if (gov === 'republic' || gov === 'citystate' || gov === 'merchant') return era <= 3 ? 'laurel' : 'none';
  if (gov === 'empire') return era <= 1 ? 'laurel' : 'crown';
  if (gov === 'kingdom' || gov === 'constitutional') return p.gender === 'f' ? 'tiara' : 'crown';
  return 'none';
}

export function coinSVG(p, nation, era = 0, size = 64) {
  if (!p) return '';
  const rng = new RNG(`coin:${p.id}`);
  const metalKey = !nation ? 'bronze' : nation.gov === 'empire' ? 'gold' : ['kingdom', 'constitutional', 'theocracy', 'merchant'].includes(nation.gov) ? 'silver' : 'bronze';
  const M = METALS[metalKey];
  const id = `c${p.id}s${size}`;
  const female = p.gender === 'f';
  // face parameters
  const nose = rng.range(-1.5, 3.5), noseDrop = rng.range(-1.5, 2), lip = rng.range(-0.8, 1), chin = rng.range(-2.5, 2), brow = rng.range(-1, 1.2);
  const skull = rng.range(-2, 2), neck = rng.range(-1.5, 1.5);
  const face = [
    [40 + neck, 93], [42 + neck, 78], [33 + skull * 0.5, 68], [27 + skull, 54], [27 + skull, 40], [34, 28], [46, 22], [58, 23.5], [65, 31],
    [68 + brow, 41], [67.6, 46], [74 + nose, 54.5 + noseDrop], [69.2, 57.8 + noseDrop * 0.5], [70.6 + lip, 61.6], [68.8, 64.2],
    [70.2 + lip, 66.6], [69 + chin, 72], [65 + chin * 0.7, 76.5], [58.5, 78.5], [57.5 + neck * 0.5, 84], [60 + neck * 0.5, 93],
  ];
  if (female) { face[17][0] -= 1; face[16][0] -= 0.8; face[1][0] += 1; face[19][0] -= 0.8; }
  const gear = headgearFor(p, nation, era);
  const old = p.died != null ? (p.died - p.born) / 12 > 55 : false;
  const hairTone = old ? 0.75 : 0.35;
  const parts = [];
  // hair (drawn behind the face outline edge, as a raised layer)
  let hair = null;
  const hs = rng.int(0, 2);
  if (female) {
    hair = hs === 0
      ? [[62, 28.5], [52, 22.5], [40, 23.5], [29, 31], [25, 44], [24, 60], [26, 78], [32, 90], [41, 88], [42, 75], [40, 60], [43, 46], [52, 35]]
      : [[62, 28.5], [52, 22.5], [40, 23.5], [30, 30], [21, 32], [16, 41], [19, 50], [28, 51], [37, 48], [42, 42], [52, 34]];
  } else if (gear !== 'helmet' && gear !== 'hood' && gear !== 'mitre') {
    hair = hs === 0
      ? [[62, 28.5], [52, 23], [40, 24.5], [30, 31], [28, 42], [28.5, 55], [33, 64], [39, 63], [40, 52], [45, 40], [54, 33]]
      : hs === 1
        ? [[63, 30], [52, 22], [39, 23.5], [28, 31], [25.5, 44], [26.5, 58], [31, 68], [38, 70], [41, 58], [41, 46], [53, 35]]
        : [[61, 28], [51, 23.5], [41, 25], [32, 31], [29.5, 40], [30.5, 50], [36, 55], [41, 48], [45, 39], [53, 33]];
  }
  const beard = !female && rng.chance(era >= 7 ? 0.15 : 0.55) && gear !== 'mitre' && gear !== 'hood';
  const relief = (d, extra = '') => `<path d="${d}" fill="url(#${id}r)" ${extra}/><path d="${d}" fill="none" stroke="${M.hi}" stroke-opacity=".75" stroke-width="1.1" transform="translate(-.7 -.7)"/><path d="${d}" fill="none" stroke="${M.ink}" stroke-opacity=".7" stroke-width="1" transform="translate(.6 .6)"/>`;
  parts.push(relief(smooth(face)));
  if (hair) parts.push(`<path d="${smooth(hair)}" fill="${M.lo}" fill-opacity="${hairTone}"/>`);
  if (hair && size >= 40) for (let k = 0; k < 4; k++) { const x = 37 + k * 5; parts.push(`<path d="M${x} ${29 + k * 0.5} Q${x - 7} ${40} ${x - 5 - k} ${54 - k}" fill="none" stroke="${M.ink}" stroke-opacity=".35" stroke-width=".8"/>`); }
  if (beard) {
    const b = [[47, 60], [57, 64], [66, 67], [70 + chin, 72.5], [66 + chin, 81], [57, 82], [47, 72]];
    parts.push(`<path d="${smooth(b)}" fill="${M.lo}" fill-opacity="${old ? 0.5 : 0.42}"/>`);
  }
  // ear and eye
  parts.push(`<ellipse cx="44" cy="52" rx="3.4" ry="5.2" fill="none" stroke="${M.ink}" stroke-opacity=".55" stroke-width="1"/>`);
  parts.push(`<path d="M61 46.5 q2.6 -1.6 5 0" fill="none" stroke="${M.ink}" stroke-opacity=".75" stroke-width="1.1"/>`);
  // headgear
  const g = [];
  if (gear === 'crown') {
    g.push(`<path d="M29 34 L31 21 L37 29 L42.5 16 L48 27.5 L54 16.5 L58.5 28 L64.5 21 L65.5 31 Q47 27 29 34Z" fill="url(#${id}r)" stroke="${M.ink}" stroke-width=".9"/>`);
    g.push(`<circle cx="42.5" cy="16" r="1.7" fill="${M.hi}"/><circle cx="54" cy="16.5" r="1.7" fill="${M.hi}"/><circle cx="31" cy="21" r="1.5" fill="${M.hi}"/>`);
  } else if (gear === 'tiara') {
    g.push(`<path d="M32 32 Q47 18 63 28 Q47 24.5 32 32Z" fill="url(#${id}r)" stroke="${M.ink}" stroke-width=".8"/><circle cx="48" cy="21.6" r="2" fill="${M.hi}" stroke="${M.ink}" stroke-width=".6"/>`);
  } else if (gear === 'laurel') {
    for (let k = 0; k < 8; k++) {
      const t = k / 7, x = 28 + t * 35, y = 46 - Math.sin(t * Math.PI * 0.85) * 18 - t * 4;
      g.push(`<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="3.6" ry="1.7" transform="rotate(${(-40 + t * 70).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${M.lo}" fill-opacity=".75" stroke="${M.hi}" stroke-opacity=".6" stroke-width=".5"/>`);
    }
    g.push(`<path d="M28 47 q-3 5 -1 10 M28 47 q-5 3 -6 8" fill="none" stroke="${M.lo}" stroke-width="1.1"/>`);
  } else if (gear === 'band') {
    g.push(`<path d="M27.5 39 Q46 26 64.5 33 L64 36.5 Q46 31 28 43Z" fill="${M.lo}" fill-opacity=".8"/>`);
    if (rng.chance(0.6)) g.push(`<path d="M30 39 Q20 27 22 13 Q28 25 33 37Z" fill="${M.lo}" fill-opacity=".7" stroke="${M.hi}" stroke-opacity=".5" stroke-width=".6"/>`);
  } else if (gear === 'helmet') {
    g.push(`<path d="M25 53 Q23 24 46 18.5 Q63 18.5 67 36 L66 41 Q60 33 49 33 Q38 35 39 50 L36 62 Q27 60 25 53Z" fill="url(#${id}r)" stroke="${M.ink}" stroke-width="1"/>`);
    g.push(`<path d="M35 21 Q42 6 60 11 Q50 12.5 47 19Z" fill="${M.lo}" fill-opacity=".8"/>`);
  } else if (gear === 'cap') {
    g.push(`<path d="M28 37 Q44 20 64 30 L74 34 L64 35 Q47 31 29 40Z" fill="${M.lo}" fill-opacity=".85" stroke="${M.ink}" stroke-width=".7"/>`);
  } else if (gear === 'mitre') {
    g.push(`<path d="M30 34 Q33 14 46 3 Q58 14 63 30 Q47 26 30 34Z" fill="url(#${id}r)" stroke="${M.ink}" stroke-width=".9"/><path d="M46 4 L46 29 M39 20 L54 20" stroke="${M.ink}" stroke-width=".8" fill="none"/>`);
  } else if (gear === 'hood') {
    g.push(`<path d="M23 72 Q17 40 35 21 Q54 12 66 30 L64 36 Q52 27 40 34 Q33 44 37 62 L41 93 L30 94Z" fill="${M.lo}" fill-opacity=".8" stroke="${M.ink}" stroke-width=".8"/>`);
  }
  if (era >= 7 && !female) g.push(`<path d="M44 92 L52 84 L58 92 M52 84 L50 93" fill="none" stroke="${M.ink}" stroke-opacity=".6" stroke-width="1"/>`);
  // inscription
  const name = (p.name || '').toUpperCase();
  const fs = name.length > 14 ? 6.4 : name.length > 10 ? 7.4 : 8.4;
  const small = size < 40;
  const dots = Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2; return `<circle cx="${(50 + Math.cos(a) * 45.2).toFixed(1)}" cy="${(50 + Math.sin(a) * 45.2).toFixed(1)}" r=".8" fill="${M.ink}" fill-opacity=".55"/>`; }).join('');
  return `<svg class="coin" width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="Coin portrait of ${name.replace(/"/g, '')}">
<defs><radialGradient id="${id}g" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="${M.hi}"/><stop offset=".55" stop-color="${M.mid}"/><stop offset="1" stop-color="${M.lo}"/></radialGradient>
<linearGradient id="${id}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${M.hi}"/><stop offset=".6" stop-color="${M.mid}"/><stop offset="1" stop-color="${M.lo}"/></linearGradient>
<path id="${id}t" d="M43.7 85.5 A36 36 0 0 1 43.7 14.5"/></defs>
<circle cx="50" cy="50" r="49" fill="${M.lo}"/><circle cx="50" cy="50" r="47" fill="url(#${id}g)"/>${small ? '' : dots}
<g transform="translate(1.5 2.5) scale(.95)">${parts.join('')}${g.join('')}</g>
${size >= 44 ? `<text font-family="Georgia, serif" font-size="${fs}" letter-spacing="1.2" fill="${M.ink}" fill-opacity=".85"><textPath href="#${id}t" startOffset="50%" text-anchor="middle">${name.replace(/[<&]/g, '')}</textPath></text>` : ''}
</svg>`;
}
