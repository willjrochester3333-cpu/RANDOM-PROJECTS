// Heraldry. Every noble house bears arms: a field of the heraldic tinctures (the metals Or and
// Argent, the colours Gules, Azure, Vert, Sable and Purpure, never metal on metal nor colour on
// colour), perhaps divided or patterned, with ordinaries (fess, pale, bend, chevron, cross, saltire,
// chief, bordure) and charges (mullets, crescents, towers, eagles, lilies…), described in a formal
// blazon. Each people's heralds have their own taste — favourite tinctures, a shield shape, charges
// drawn from their homeland (fish and ships by the sea, suns in dry lands, wavy bars where a great
// river runs) — handed down to daughter peoples with small changes. Houses that died out before the
// age of heraldry are remembered by their wax seals instead. An heir bears the house arms with a
// label; a ruler who inherited a second crown quarters the house arms with that realm's; ladies bear
// their arms on a lozenge. Realms bear arms that echo their flags.
import { RNG } from '../core/rng.js';
import { yearOf } from '../sim/core.js';
import { esc, link } from './dom.js';
import { birthOf } from './sky.js';

const T = {
  Or: { c: '#e2b33c', metal: true }, Argent: { c: '#f3f1ea', metal: true },
  Gules: { c: '#c1282e' }, Azure: { c: '#2c5ea8' }, Vert: { c: '#2f8a4a' }, Sable: { c: '#29241f' }, Purpure: { c: '#6e3f8d' },
  // for seals: the sign raised in the wax, on an empty field
  Wax: { c: '#7c2216' }, None: { c: 'none' },
};
const RGB = { Or: [212, 175, 55], Argent: [236, 236, 232], Gules: [190, 30, 40], Azure: [30, 80, 170], Vert: [30, 120, 60], Sable: [25, 25, 25], Purpure: [110, 50, 130] };
const COLOURS = ['Gules', 'Azure', 'Vert', 'Sable', 'Purpure'];
const COLOUR_W = [3, 3, 2, 2, 0.7];
const METALS = ['Or', 'Argent'];
const INK = '#2a2016';
const NUM = { 1: 'a', 2: 'two', 3: 'three', 4: 'four' };

// ---------- charges, drawn in a unit box ----------
const f3 = (x) => +x.toFixed(3);
const circ = (cx, cy, r) => `M${f3(cx - r)},${f3(cy)}a${r},${r} 0 1,0 ${f3(2 * r)},0a${r},${r} 0 1,0 ${f3(-2 * r)},0Z`;
function star(n, R, r) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r : R;
    d += `${i ? 'L' : 'M'}${f3(Math.cos(a) * rr)},${f3(Math.sin(a) * rr)}`;
  }
  return `${d}Z`;
}
/** mirror a path (absolute M/L/C/Q/H/V/Z only) left to right */
function mir(d) {
  const toks = d.match(/[A-Za-z]|-?\d*\.?\d+/g);
  let out = '', cmd = '', idx = 0;
  for (const t of toks) {
    if (/[A-Za-z]/.test(t)) { cmd = t; idx = 0; out += t; continue; }
    let v = parseFloat(t);
    if (cmd === 'H' || ((cmd === 'M' || cmd === 'L' || cmd === 'C' || cmd === 'Q') && idx % 2 === 0)) v = -v;
    out += `${idx ? ' ' : ''}${f3(v)}`;
    idx++;
  }
  return out;
}
function crescentD() {
  const pts = [];
  // the outer circle less an inner one set higher; the horns are where the two circles meet
  const o = { x: 0, y: -0.15, r: 0.85 }, i = { x: 0, y: -0.45, r: 0.75 };
  const a1 = Math.atan2(-0.4167, -0.741), a2 = Math.atan2(-0.4167, 0.741);
  const b1 = Math.atan2(-0.1167, 0.741), b2 = Math.atan2(-0.1167, -0.741);
  for (let k = 0; k <= 24; k++) { const a = (a1 + 2 * Math.PI) + ((a2 - (a1 + 2 * Math.PI)) * k) / 24; pts.push([o.x + Math.cos(a) * o.r, o.y + Math.sin(a) * o.r]); }
  for (let k = 0; k <= 24; k++) { const a = b1 + (((b2 + 2 * Math.PI) - b1) * k) / 24; pts.push([i.x + Math.cos(a) * i.r, i.y + Math.sin(a) * i.r]); }
  return `M${pts.map(([x, y]) => `${f3(x)},${f3(y)}`).join('L')}Z`;
}
function wheelD() {
  let d = circ(0, 0, 0.2);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const p = (r, w) => `${f3(c * r - s * w)},${f3(s * r + c * w)}`;
    d += `M${p(0.15, -0.055)}L${p(0.72, -0.055)}L${p(0.72, 0.055)}L${p(0.15, 0.055)}Z`;
  }
  return d;
}
const WING = 'M.14,-.28L.5,-.78L.98,-.72L.84,-.5L.98,-.42L.8,-.2L.94,-.1L.62,.06L.2,.12Z';
const LEG = 'M.1,.3L.42,.52L.36,.62L.08,.44Z';
const HORN = 'M.36,-.42Q.86,-.48 .82,-.96Q.6,-.62 .3,-.6Z';
const EAR = 'M.42,-.28Q.72,-.32 .74,-.12Q.55,-.08 .42,-.12Z';
const PETAL = 'M.1,.15C.15,-.3 .55,-.55 .85,-.3C1,-.1 .85,.2 .6,.12C.72,.02 .7,-.18 .55,-.2C.35,-.2 .25,0 .22,.22Z';
const LOBE = 'M.12,.32C.3,.45 .55,.5 .6,.7C.45,.62 .25,.55 .12,.5Z';
// each charge: shapes (filled in the tincture, outlined in ink), details (dark), names
const CH = {
  mullet: { s: [star(5, 1, 0.42)], n: ['mullet', 'mullets'] },
  crescent: { s: [crescentD()], n: ['crescent', 'crescents'] },
  annulet: { s: [`${circ(0, 0, 0.85)}${circ(0, 0, 0.52)}`], eo: true, n: ['annulet', 'annulets'], an: true },
  roundel: { s: [circ(0, 0, 0.85)], n: ['roundel', 'roundels'] },
  lozenge: { s: ['M0,-1L.66,0L0,1L-.66,0Z'], n: ['lozenge', 'lozenges'] },
  cross: { s: ['M-.18,-.9H.18V-.18H.9V.18H.18V.9H-.18V.18H-.9V-.18H-.18Z'], n: ['cross couped', 'crosses couped'] },
  tower: { s: ['M-.55,-.4H.55V.95H-.55Z', 'M-.68,-.62H.68V-.38H-.68Z', 'M-.68,-.95H-.38V-.6H-.68Z', 'M-.15,-.95H.15V-.6H-.15Z', 'M.38,-.95H.68V-.6H.38Z'], d: ['M-.17,.95V.6Q-.17,.42 0,.42Q.17,.42 .17,.6V.95Z', 'M-.07,-.18H.07V.12H-.07Z'], n: ['tower', 'towers'] },
  crown: { s: ['M-.78,.62V-.3L-.4,.05L0,-.55L.4,.05L.78,-.3V.62Z', circ(-0.78, -0.42, 0.12), circ(0, -0.68, 0.13), circ(0.78, -0.42, 0.12)], d: [circ(-0.4, 0.4, 0.07), circ(0, 0.4, 0.08), circ(0.4, 0.4, 0.07)], n: ['crown', 'crowns'] },
  key: { s: [`${circ(0, -0.62, 0.32)}${circ(0, -0.62, 0.15)}`, 'M-.08,-.32H.08V.95H-.08Z', 'M.08,.5H.38V.62H.08Z', 'M.08,.75H.38V.9H.08Z'], eo0: true, n: ['key', 'keys'] },
  sword: { s: ['M-.09,.32V-.72L0,-.97L.09,-.72V.32Z', 'M-.42,.32H.42V.44H-.42Z', 'M-.06,.44H.06V.8H-.06Z', circ(0, 0.88, 0.1)], n: ['sword erect', 'swords erect'] },
  tree: { s: ['M-.1,.15H.1V.85L.25,.95H-.25L-.1,.85Z', circ(0, -0.42, 0.46), circ(-0.4, -0.05, 0.38), circ(0.4, -0.05, 0.38), circ(0, -0.05, 0.4)], n: ['tree', 'trees'] },
  fish: { s: ['M-.75,0C-.75,-.38 .35,-.42 .5,0C.35,.42 -.75,.38 -.75,0Z', 'M.42,0L.95,-.38L.85,0L.95,.38Z', 'M-.15,-.3L.1,-.5L.15,-.3Z'], d: [circ(-0.5, -0.06, 0.07)], n: ['fish naiant', 'fishes naiant'] },
  wheel: { s: [`${circ(0, 0, 0.88)}${circ(0, 0, 0.68)}`, wheelD()], eo0: true, n: ['wheel', 'wheels'] },
  sun: { s: [star(16, 0.98, 0.6), circ(0, 0, 0.5)], n: ['sun in splendour', 'suns in splendour'], single: true },
  lily: { s: ['M0,-.98C.28,-.62 .26,-.22 .1,.18H-.1C-.26,-.22 -.28,-.62 0,-.98Z', PETAL, mir(PETAL), 'M-.5,.15H.5V.32H-.5Z', 'M-.1,.32H.1L.2,.75Q0,.65 -.2,.75Z', LOBE, mir(LOBE)], n: ['lily', 'lilies'] },
  ship: { s: ['M-.95,.25H.95L.68,.68H-.68Z', 'M-.05,-.9H.05V.25H-.05Z', 'M-.55,-.72Q0,-.6 .55,-.72Q.68,-.3 .55,.08Q0,.18 -.55,.08Q-.68,-.3 -.55,-.72Z', 'M.05,-.9L.4,-.82L.05,-.74Z'], n: ['ship', 'ships'], single: true },
  eagle: { s: [WING, mir(WING), LEG, mir(LEG), 'M-.16,.38L-.34,.9L0,.72L.34,.9L.16,.38Z', 'M0,-.42C.24,-.42 .24,.4 0,.48C-.24,.4 -.24,-.42 0,-.42Z', circ(0, -0.56, 0.17), 'M-.14,-.6L-.36,-.52L-.14,-.47Z'], d: [circ(-0.06, -0.6, 0.035)], n: ['eagle displayed', 'eagles displayed'], an: true },
  bull: { s: [HORN, mir(HORN), EAR, mir(EAR), 'M-.42,-.38Q0,-.56 .42,-.38Q.46,.28 .2,.76Q0,.86 -.2,.76Q-.46,.28 -.42,-.38Z'], d: [circ(-0.2, -0.12, 0.06), circ(0.2, -0.12, 0.06), circ(-0.1, 0.62, 0.05), circ(0.1, 0.62, 0.05)], n: ["bull's head caboshed", "bulls' heads caboshed"] },
};
const GENERAL = ['mullet', 'crescent', 'annulet', 'roundel', 'lozenge', 'cross', 'tower', 'crown', 'key', 'sword', 'tree', 'fish', 'wheel', 'sun', 'lily', 'ship', 'eagle', 'bull'];
const GENERAL_W = [3, 2, 1, 1.5, 1, 2, 2, 1.5, 1, 1.5, 1, 0.8, 1, 1, 2, 0.6, 2.5, 1.2];
const SMALL = ['mullet', 'roundel', 'lozenge', 'crescent', 'annulet', 'cross', 'lily'];
const ROUNDEL = { Or: ['bezant', 'bezants'], Argent: ['plate', 'plates'], Gules: ['torteau', 'torteaux'], Azure: ['hurt', 'hurts'], Vert: ['pomme', 'pommes'], Sable: ['pellet', 'pellets'], Purpure: ['golpe', 'golpes'] };

function chargeSVG(kind, x, y, s, fill, opts = {}) {
  const C = CH[kind] || CH.mullet;
  const sw = f3(2 / s);
  const paths = C.s.map((d, k) => `<path d="${d}"${(C.eo || (C.eo0 && k === 0)) ? ' fill-rule="evenodd"' : ''}/>`).join('');
  const det = (C.d || []).map((d) => `<path d="${d}"/>`).join('');
  const outline = opts.flat ? '' : `<g fill="${INK}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round">${paths}</g>`;
  return `<g transform="translate(${f3(x)} ${f3(y)}) scale(${f3(s)})">${outline}<g fill="${fill}">${paths}</g>${det ? `<g fill="${opts.detail || 'rgba(0,0,0,.55)'}">${det}</g>` : ''}</g>`;
}

// ---------- the shield ----------
const SHAPES = {
  heater: 'M2,2H98V50C98,85 72,105 50,118C28,105 2,85 2,50Z',
  french: 'M2,2H98V88Q98,104 82,107L58,111Q50,113 50,118Q50,113 42,111L18,107Q2,104 2,88Z',
  round: 'M50,11A49,49 0 1,1 49.99,11Z',
  kite: 'M50,2C78,2 98,14 98,36C98,70 72,98 50,118C28,98 2,70 2,36C2,14 22,2 50,2Z',
  lozenge: 'M50,2L98,60L50,118L2,60Z',
};
function wavyStripe(y0, y1) {
  const wv = (y, rev) => {
    let d = '';
    const xs = rev ? [105, 95, 85, 75, 65, 55, 45, 35, 25, 15, 5, -5] : [-5, 5, 15, 25, 35, 45, 55, 65, 75, 85, 95, 105];
    xs.forEach((x, k) => { if (k) d += `Q${(xs[k - 1] + x) / 2},${y + (k % 2 ? -3.5 : 3.5)} ${x},${y}`; });
    return d;
  };
  return `M-5,${y0}${wv(y0, false)}L105,${y1}${wv(y1, true)}Z`;
}
/** the regions of a divided field, each with its tincture */
function regions(f) {
  const [a, b, c] = f.t;
  switch (f.div) {
    case 'pale': return [['M-5,-5H50V125H-5Z', a], ['M50,-5H105V125H50Z', b]];
    case 'fess': return [['M-5,-5H105V58H-5Z', a], ['M-5,58H105V125H-5Z', b]];
    case 'bend': return [['M-5,-6L105,126L105,-6Z', a], ['M-5,-6L105,126L-5,126Z', b]];
    case 'bendsin': return [['M105,-6L-5,126L-5,-6Z', a], ['M105,-6L-5,126L105,126Z', b]];
    case 'quarterly': return [['M-5,-5H50V58H-5Z M50,58H105V125H50Z', a], ['M50,-5H105V58H50Z M-5,58H50V125H-5Z', b]];
    case 'saltire': return [['M-5,-6L50,58L105,-6Z M-5,126L50,58L105,126Z', a], ['M-5,-6L50,58L-5,126Z M105,-6L50,58L105,126Z', b]];
    case 'barry': return [0, 1, 2, 3, 4, 5].map((i) => [`M-5,${i * 20 - (i ? 0 : 5)}H105V${i * 20 + 20 + (i === 5 ? 5 : 0)}H-5Z`, i % 2 ? b : a]);
    // each wavy bar is painted over the ones above it, from its wavy upper edge down
    case 'wavy': return [0, 1, 2, 3, 4, 5].map((i) => [i === 0 ? 'M-5,-5H105V125H-5Z' : wavyStripe(i * 20, 130), i % 2 ? b : a]);
    case 'paly': return [0, 1, 2, 3, 4, 5].map((i) => [`M${f3(i * 16.667 - (i ? 0 : 5))},-5H${f3(i * 16.667 + 16.667 + (i === 5 ? 5 : 0))}V125H${f3(i * 16.667 - (i ? 0 : 5))}Z`, i % 2 ? b : a]);
    case 'chequy': {
      const out = [];
      for (let r = 0; r < 7; r++) for (let q = 0; q < 6; q++) out.push([`M${f3(q * 16.667)},${f3(r * 17.143)}h16.8v17.3h-16.8Z`, (r + q) % 2 ? b : a]);
      return out;
    }
    case 'tierced-pale': return [['M-5,-5H33.4V125H-5Z', a], ['M33.3,-5H66.7V125H33.3Z', b], ['M66.6,-5H105V125H66.6Z', c]];
    case 'tierced-fess': return [['M-5,-5H105V40H-5Z', a], ['M-5,40H105V80H-5Z', b], ['M-5,80H105V125H-5Z', c]];
    default: return [['M-5,-5H105V125H-5Z', a]];
  }
}
function ordSVG(kind, t) {
  const c = T[t].c, st = `fill="${c}" stroke="${INK}" stroke-width="1" stroke-opacity=".7"`;
  switch (kind) {
    case 'fess': return `<rect x="-5" y="46" width="110" height="24" ${st}/>`;
    case 'pale': return `<rect x="38" y="-5" width="24" height="130" ${st}/>`;
    case 'bend': return `<rect x="-30" y="-11" width="220" height="22" transform="rotate(50.19)" ${st}/>`;
    case 'bendsin': return `<rect x="-30" y="-11" width="220" height="22" transform="translate(100 0) rotate(129.81)" ${st}/>`;
    case 'chevron': return `<path d="M-5,100L50,40L105,100V124L50,64L-5,124Z" ${st}/>`;
    case 'cross': return `<path d="M39,-5H61V47H105V69H61V125H39V69H-5V47H39Z" ${st}/>`;
    case 'saltire': return `${ordSVG('bend', t)}${ordSVG('bendsin', t)}`;
    case 'chief': return `<rect x="-5" y="-5" width="110" height="39" ${st}/>`;
    case 'canton': return `<rect x="-5" y="-5" width="47" height="49" ${st}/>`;
    default: return '';
  }
}
const BETWEEN = {
  fess: [[30, 24], [70, 24], [50, 92]], chevron: [[25, 28], [75, 28], [50, 94]], bend: [[72, 28], [28, 88]], bendsin: [[28, 28], [72, 88]],
  pale: [[19, 55], [81, 55]], cross: [[22, 26], [78, 26], [22, 90], [78, 90]], saltire: [[50, 20], [50, 98], [17, 58], [83, 58]],
};
const ORD_NAME = { fess: 'fess', pale: 'pale', bend: 'bend', bendsin: 'bend sinister', chevron: 'chevron', cross: 'cross', saltire: 'saltire', canton: 'canton' };

let uid = 0;
function coatBody(spec, id) {
  if (spec.quarterly) {
    const [A, B] = spec.quarterly;
    const q = (S, x, y, k) => `<svg x="${x}" y="${y}" width="50" height="60" viewBox="0 0 100 120" preserveAspectRatio="none" overflow="hidden">${coatBody(S, `${id}q${k}`)}</svg>`;
    return `${q(A, 0, 0, 1)}${q(B, 50, 0, 2)}${q(B, 0, 60, 3)}${q(A, 50, 60, 4)}<path d="M50,0V120M0,60H100" stroke="${INK}" stroke-width="1.2"/>`;
  }
  let out = regions(spec.field).map(([d, t]) => `<path d="${d}" fill="${T[t].c}"/>`).join('');
  if (spec.field.div !== 'plain') out += `<path d="${regions(spec.field).map(([d]) => d).join(' ')}" fill="none" stroke="${INK}" stroke-width=".6" stroke-opacity=".5"/>`;
  const ch = spec.charges;
  const chief = spec.chief;
  const bord = spec.bordure ? 0.88 : 1;
  if (spec.ord) out += ordSVG(spec.ord.kind, spec.ord.t);
  if (ch) {
    let pos;
    if (ch.mode === 'between') pos = BETWEEN[spec.ord.kind].map(([x, y]) => [x, y, 11.5]);
    else if (ch.mode === 'fess3') pos = [[25, 56, 10], [50, 56, 10], [75, 56, 10]];
    else if (ch.mode === 'canton') pos = [[19, 21, 11]];
    else if (ch.n === 3) pos = chief ? [[32, 56, 12], [68, 56, 12], [50, 90, 12]] : [[30, 36, 14.5], [70, 36, 14.5], [50, 80, 14.5]];
    else pos = chief ? [[50, 74, 21]] : [[50, 56, 26 * bord]];
    if (ch.counter) {
      const regs = regions(spec.field);
      out += `<defs>${regs.map(([d], k) => `<clipPath id="${id}c${k}"><path d="${d}"/></clipPath>`).join('')}</defs>`;
      regs.forEach(([, t], k) => {
        const other = regs[(k + 1) % regs.length][1];
        out += `<g clip-path="url(#${id}c${k})">${pos.map(([x, y, s]) => chargeSVG(ch.kind, x, y, s, T[other].c)).join('')}</g>`;
      });
    } else out += pos.map(([x, y, s]) => chargeSVG(ch.kind, x, y, s, T[ch.t].c)).join('');
  }
  if (chief) {
    out += ordSVG('chief', chief.t);
    if (chief.charges) out += [25, 50, 75].map((x) => chargeSVG(chief.charges.kind, x, 16, 8.5, T[chief.charges.t].c)).join('');
  }
  if (spec.bordure) out += `<path d="${SHAPES[spec.shape] || SHAPES.heater}" fill="none" stroke="${INK}" stroke-width="20" stroke-opacity=".7"/><path d="${SHAPES[spec.shape] || SHAPES.heater}" fill="none" stroke="${T[spec.bordure.t].c}" stroke-width="18"/>`;
  if (spec.label) out += `<path d="M18,12H82V19H18Z M26,19H34L36,31H24Z M46,19H54L56,31H44Z M66,19H74L76,31H64Z" fill="${T[spec.label.t].c}" stroke="${INK}" stroke-width=".8"/>`;
  return out;
}

/** a coat of arms as inline SVG */
export function coatSVG(spec, size = 80, title = '') {
  if (!spec) return '';
  if (spec.seal) return sealSVG(spec, size, title);
  const id = `hz${++uid}`;
  const shape = SHAPES[spec.shape] || SHAPES.heater;
  return `<svg class="arms" viewBox="0 0 100 120" width="${size}" height="${Math.round(size * 1.2)}" role="img" aria-label="${esc(title || 'Coat of arms')}">${title ? `<title>${esc(title)}</title>` : ''}<defs><clipPath id="${id}"><path d="${shape}"/></clipPath><radialGradient id="${id}g" cx="35%" cy="25%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></radialGradient></defs><g clip-path="url(#${id})">${coatBody(spec, id)}<path d="${shape}" fill="url(#${id}g)"/></g><path d="${shape}" fill="none" stroke="${INK}" stroke-width="2.4"/></svg>`;
}

/** the same arms as a sign raised in wax: no colours, only the shapes */
function waxSpec(spec) {
  const w = { shape: spec.shape, field: { div: 'plain', t: ['None'] } };
  if (spec.ord) w.ord = { ...spec.ord, t: 'Wax' };
  if (spec.charges) w.charges = { ...spec.charges, counter: false, t: 'Wax' };
  if (spec.chief && spec.chief.charges) w.chief = { t: 'None', charges: { ...spec.chief.charges, t: 'Wax' } };
  if (!w.ord && !w.charges && !w.chief) w.charges = { kind: 'mullet', t: 'Wax', n: 1 };
  return w;
}

function sealSVG(spec, size, title) {
  const id = `hz${++uid}`;
  const legend = `✠ SEAL OF THE HOUSE OF ${String(spec.house || '').toUpperCase()} `;
  const fs = Math.min(9, 210 / Math.max(10, legend.length));
  const sign = `<g clip-path="url(#${id}i)"><g transform="translate(19 13) scale(.62)">${coatBody(waxSpec(spec), `${id}w`).split(INK).join('#5e170e').replace(/rgba\(0,0,0,\.55\)/g, '#5e170e')}</g></g>`;
  return `<svg class="arms seal" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${esc(title || 'Seal')}">${title ? `<title>${esc(title)}</title>` : ''}<defs><path id="${id}p" d="M14,50a36,36 0 1,1 72,0a36,36 0 1,1 -72,0"/><clipPath id="${id}i"><circle cx="50" cy="50" r="30"/></clipPath><radialGradient id="${id}g" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#c4503f"/><stop offset="1" stop-color="#8a2618"/></radialGradient></defs>
    <path d="M50,1C62,2 70,0 78,8C88,12 97,22 98,36C101,48 98,60 95,70C90,84 80,94 66,97C56,100 44,100 33,96C18,92 6,80 3,66C0,54 1,40 6,28C12,15 26,4 40,2Z" fill="#7d2216"/>
    <circle cx="50" cy="50" r="44" fill="url(#${id}g)" stroke="#5e170e" stroke-width="1.4"/><circle cx="50" cy="50" r="30.5" fill="none" stroke="#5e170e" stroke-width="1.2"/>
    <text font-size="${f3(fs)}" font-family="Georgia, serif" fill="#4f130b" letter-spacing=".6"><textPath href="#${id}p">${esc(legend)}</textPath></text>${sign}</svg>`;
}

// ---------- blazon ----------
const art = (w) => (/^[aeiou]/i.test(w) ? 'an' : 'a');
function chargeText(ch, n = ch.n || 1, t = ch.t) {
  const C = CH[ch.kind] || CH.mullet;
  if (ch.counter) return `${art(C.n[0])} ${C.n[0]} counterchanged`;
  if (ch.kind === 'roundel' && ROUNDEL[t]) return n === 1 ? `${art(ROUNDEL[t][0])} ${ROUNDEL[t][0]}` : `${NUM[n]} ${ROUNDEL[t][1]}`;
  return n === 1 ? `${art(C.n[0])} ${C.n[0]} ${t}` : `${NUM[n]} ${C.n[1]} ${t}`;
}
function fieldText(f) {
  const [a, b, c] = f.t;
  switch (f.div) {
    case 'pale': return `Per pale ${a} and ${b}`;
    case 'fess': return `Per fess ${a} and ${b}`;
    case 'bend': return `Per bend ${a} and ${b}`;
    case 'bendsin': return `Per bend sinister ${a} and ${b}`;
    case 'quarterly': return `Quarterly ${a} and ${b}`;
    case 'saltire': return `Per saltire ${a} and ${b}`;
    case 'barry': return `Barry of six ${a} and ${b}`;
    case 'wavy': return `Barry wavy of six ${a} and ${b}`;
    case 'paly': return `Paly of six ${a} and ${b}`;
    case 'chequy': return `Chequy ${a} and ${b}`;
    case 'tierced-pale': return `Tierced per pale ${a}, ${b} and ${c}`;
    case 'tierced-fess': return `Tierced per fess ${a}, ${b} and ${c}`;
    default: return a;
  }
}
export function blazon(spec) {
  if (!spec) return '';
  if (spec.quarterly) return `Quarterly: first and fourth, ${lower(blazon(spec.quarterly[0]))}; second and third, ${lower(blazon(spec.quarterly[1]))}`;
  const parts = [];
  const ch = spec.charges;
  if (spec.ord && ch && ch.mode === 'between') {
    // "a chevron between three mullets Or" when both share a tincture, else each is named
    const named = ch.kind === 'roundel' && ROUNDEL[ch.t];
    const same = spec.ord.t === ch.t && !named;
    const on = ORD_NAME[spec.ord.kind];
    parts.push(`${art(on)} ${on}${same ? '' : ` ${spec.ord.t}`} between ${chargeText(ch)}`);
  } else if (spec.ord && ch && ch.mode === 'canton') {
    parts.push(`on a canton ${spec.ord.t} ${chargeText(ch)}`);
  } else {
    if (spec.ord) parts.push(`${art(ORD_NAME[spec.ord.kind])} ${ORD_NAME[spec.ord.kind]} ${spec.ord.t}`);
    if (ch) parts.push(`${spec.ord ? 'overall ' : ''}${chargeText(ch)}${ch.mode === 'fess3' ? ' in fess' : ''}`);
  }
  if (spec.chief) parts.push(spec.chief.charges ? `on a chief ${spec.chief.t} ${chargeText(spec.chief.charges, 3)}` : `a chief ${spec.chief.t}`);
  let out = fieldText(spec.field) + (parts.length ? `, ${parts.join(', ')}` : '');
  if (spec.bordure) out += ` within a bordure ${spec.bordure.t}`;
  if (spec.label) out += `, overall a label of three points ${spec.label.t}`;
  return out;
}
const lower = (s) => (/^(Or|Argent|Gules|Azure|Vert|Sable|Purpure)\b/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

// ---------- a people's heraldic taste ----------
const tasteCache = new Map();
export function tasteOf(app, c, depth = 0) {
  const st = app.sim.state, world = app.world;
  const key = `${world.seed}:${c.id}`;
  if (tasteCache.has(key)) return tasteCache.get(key);
  const rng = new RNG(`heraldry:${world.seed}:${c.id}`);
  const b = birthOf(st, world, c);
  const pid = b.provs[0];
  const home = [];
  if (b.sea) home.push('fish', 'ship');
  if (b.steppe) home.push('sun', 'crescent');
  if (b.clim === 'cold') home.push('mullet', 'tower');
  if (b.clim === 'tropic') home.push('sun', 'tree');
  if (b.clim === 'dry') home.push('sun', 'crescent', 'key');
  if (b.clim === 'temperate') home.push('tree', 'lily', 'wheel');
  if (pid != null && world.provinces[pid] && world.provinces[pid].mountainFrac > 0.2) home.push('tower');
  if (b.rel && b.rel.type !== 'folk') home.push('cross');
  const river = pid != null && world.provinces[pid] && !!world.provinces[pid].river;
  const par = c.parent != null && depth < 40 ? st.cultures[c.parent] : null;
  let t;
  if (par) {
    const p = tasteOf(app, par, depth + 1);
    t = { ...p, colours: p.colours.slice(), charges: p.charges.slice(), from: par.id };
    if (rng.chance(0.25)) t.colours[rng.int(0, 1)] = rng.weighted(COLOURS.filter((x) => !p.colours.includes(x)), COLOUR_W.filter((_, k) => !p.colours.includes(COLOURS[k])));
    if (rng.chance(0.1)) t.metal = t.metal === 'Or' ? 'Argent' : 'Or';
    if (rng.chance(0.12)) t.shape = rng.weighted(['heater', 'french', 'kite', 'round'], [4, 2, 1.5, b.steppe ? 3 : 1]);
    if (home.length && rng.chance(0.5)) { t.charges = [...new Set([rng.pick(home), ...t.charges])].slice(0, 4); }
    t.river = t.river || river;
  } else {
    const c1 = rng.weighted(COLOURS, COLOUR_W);
    const c2 = rng.weighted(COLOURS.filter((x) => x !== c1), COLOUR_W.filter((_, k) => COLOURS[k] !== c1));
    const pool = home.length ? [...new Set(home)] : ['mullet', 'eagle', 'tower'];
    rng.shuffle(pool);
    t = { colours: [c1, c2], metal: rng.pick(METALS), shape: rng.weighted(['heater', 'french', 'kite', 'round'], [4, 2, 1.5, b.steppe ? 3 : 1]), charges: [...pool.slice(0, 3), rng.weighted(GENERAL, GENERAL_W)], river, from: null };
  }
  if (tasteCache.size > 3000) tasteCache.clear();
  tasteCache.set(key, t);
  return t;
}

/** the year heraldry began: the first year the world reached the High Middle Ages */
function heraldryYear(st) {
  const s = st.history && st.history.stats ? st.history.stats.find((x) => x.era >= 3) : null;
  return s ? s.y : null;
}

const armsCache = new Map();
/** the arms of a noble house */
export function houseArms(app, d) {
  const st = app.sim.state, world = app.world;
  const hy = heraldryYear(st);
  const seal = hy == null || (d.extinct != null && yearOf(d.extinct) < hy);
  const key = `${world.seed}:${d.id}:${seal ? 1 : 0}`;
  if (armsCache.has(key)) return armsCache.get(key);
  const c = st.cultures[d.culture] || Object.values(st.cultures)[0];
  const taste = tasteOf(app, c);
  const rng = new RNG(`arms:${world.seed}:${d.id}`);
  const colour = () => (rng.chance(0.7) ? rng.pick(taste.colours) : rng.weighted(COLOURS, COLOUR_W));
  const metal = () => (rng.chance(0.75) ? taste.metal : rng.pick(METALS));
  const contrast = (t) => (T[t].metal ? colour() : metal());
  const charge = () => (rng.chance(0.55) ? rng.pick(taste.charges) : rng.weighted(GENERAL, GENERAL_W));
  const multi = () => { const k = charge(); return CH[k].single ? 'mullet' : k; };
  const ft = rng.chance(0.38) ? metal() : colour();
  const ct = contrast(ft);
  const spec = { shape: taste.shape, field: { div: 'plain', t: [ft] }, house: d.name };
  const tpl = rng.weighted(['single', 'three', 'ord', 'between', 'counter', 'chief', 'pattern'], [28, 14, 14, 14, 14, 10, 6]);
  if (tpl === 'single') spec.charges = { kind: charge(), t: ct, n: 1 };
  else if (tpl === 'three') spec.charges = { kind: multi(), t: ct, n: 3 };
  else if (tpl === 'ord') spec.ord = { kind: rng.pick(['fess', 'pale', 'bend', 'chevron', 'cross', 'saltire', 'bendsin']), t: ct };
  else if (tpl === 'between') {
    const o = rng.pick(['fess', 'chevron', 'bend', 'pale', 'cross', 'saltire']);
    spec.ord = { kind: o, t: ct };
    spec.charges = { kind: multi(), t: rng.chance(0.6) ? ct : contrast(ft), n: BETWEEN[o].length, mode: 'between' };
  } else if (tpl === 'counter') {
    spec.field = { div: rng.pick(['pale', 'fess', 'bend', 'quarterly', 'pale']), t: [ft, ct] };
    spec.charges = { kind: charge(), counter: true, n: 1 };
  } else if (tpl === 'chief') {
    spec.charges = { kind: charge(), t: ct, n: rng.chance(0.25) ? 3 : 1 };
    if (spec.charges.n === 3 && CH[spec.charges.kind].single) spec.charges.n = 1;
    const cht = contrast(ft);
    spec.chief = { t: cht, charges: rng.chance(0.6) ? { kind: rng.pick(SMALL), t: contrast(cht) } : null };
  } else {
    spec.field = { div: taste.river && rng.chance(0.6) ? 'wavy' : rng.pick(['barry', 'paly', 'chequy']), t: [ft, ct] };
    if (rng.chance(0.35)) spec.ord = { kind: 'canton', t: contrast(ct) };
  }
  if ((tpl === 'single' || tpl === 'three' || tpl === 'ord' || tpl === 'chief') && rng.chance(0.18)) {
    let bt = contrast(ft);
    if (spec.charges && bt === spec.charges.t) bt = T[bt].metal ? (bt === 'Or' ? 'Argent' : 'Or') : colour();
    if (T[bt].metal === T[ft].metal) bt = contrast(ft);
    spec.bordure = { t: bt };
  }
  if (seal) spec.seal = true;
  if (armsCache.size > 5000) armsCache.clear();
  armsCache.set(key, spec);
  return spec;
}

function nearestT(rgb, avoid = []) {
  let best = 'Argent', bd = Infinity;
  for (const [k, v] of Object.entries(RGB)) {
    if (avoid.includes(k)) continue;
    const d = (v[0] - rgb[0]) ** 2 + (v[1] - rgb[1]) ** 2 + (v[2] - rgb[2]) ** 2;
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}
const EMBLEM = { star: 'mullet', disc: 'roundel', crescent: 'crescent', sun: 'sun', cross: 'cross', diamond: 'lozenge', tree: 'tree', crown: 'crown', stars3: 'mullet', eye: 'annulet' };
/** the arms of a realm, echoing its flag */
export function realmArms(app, n) {
  const fl = n && n.flag;
  if (!fl) return null;
  const st = app.sim.state;
  const c = st.cultures[n.culture];
  const shape = c ? tasteOf(app, c).shape : 'heater';
  // neighbouring parts of the arms must not share a tincture
  const a = nearestT(fl.colors[0]);
  const b = nearestT(fl.colors[1], [a]);
  const cc = nearestT(fl.colors[2], [b]);
  const spec = { shape, field: { div: 'plain', t: [a] } };
  switch (fl.layout) {
    case 'tricolorV': spec.field = { div: 'tierced-pale', t: [a, b, cc] }; break;
    case 'tricolorH': spec.field = { div: 'tierced-fess', t: [a, b, cc] }; break;
    case 'bicolorH': spec.field = { div: 'fess', t: [a, b] }; break;
    case 'bicolorV': spec.field = { div: 'pale', t: [a, b] }; break;
    case 'cross': spec.ord = { kind: 'cross', t: b }; break;
    case 'saltire': spec.ord = { kind: 'saltire', t: b }; break;
    case 'canton': spec.ord = { kind: 'canton', t: b }; break;
    case 'border': spec.bordure = { t: b }; break;
    case 'diagonal': spec.field = { div: 'bendsin', t: [a, b] }; break;
    case 'chevron': spec.ord = { kind: 'chevron', t: b }; break;
    case 'stripes': spec.field = { div: 'barry', t: [a, b] }; spec.ord = { kind: 'canton', t: cc }; break;
    case 'quartered': spec.field = { div: 'quarterly', t: [a, b] }; break;
    case 'disc': spec.charges = { kind: 'roundel', t: b, n: 1 }; break;
    default: break;
  }
  if (fl.emblem && fl.emblem !== 'none' && EMBLEM[fl.emblem] && !spec.charges) {
    // the charge must stand out from whatever lies beneath it
    const canton = spec.ord && spec.ord.kind === 'canton';
    const under = canton ? [spec.ord.t] : spec.field.div === 'plain' ? [a, ...(spec.ord ? [spec.ord.t] : [])] : spec.field.div.startsWith('tierced') ? [b] : spec.field.t.slice();
    let e = nearestT(fl.ec, under);
    if (under.every((u) => T[u].metal === T[e].metal) && under.length === 1) e = T[under[0]].metal ? (under[0] === 'Or' ? 'Sable' : nearestT(fl.ec, [...under, 'Or', 'Argent'])) : nearestT(fl.ec, [...under, ...COLOURS]);
    spec.charges = { kind: EMBLEM[fl.emblem], t: e, n: fl.emblem === 'stars3' ? 3 : 1 };
    if (fl.emblem === 'stars3') spec.charges.mode = 'fess3';
    if (spec.ord && spec.ord.kind === 'canton') spec.charges.mode = 'canton';
  }
  return spec;
}

/** the arms a person bears: the house arms, differenced for an heir, quartered after a second crown came by inheritance */
export function personArms(app, p) {
  const st = app.sim.state;
  const d = p && p.dynasty != null ? st.dynasties[p.dynasty] : null;
  if (!d) return null;
  const house = houseArms(app, d);
  if (house.seal) return { spec: house, note: `the seal of House ${d.name}` };
  let spec = house, note = `the arms of House ${d.name}`;
  const heirOf = Object.values(st.nations).find((n) => n.alive && n.heir === p.id);
  if (heirOf) { spec = { ...house, label: { t: T[house.field.t[0]].metal ? 'Gules' : 'Argent' } }; note = `as heir of ${heirOf.name}: the house arms differenced with a label`; }
  // a second crown inherited in a personal union is quartered with the house arms
  const union = st.events.find((e) => e.k === 'union' && e.n && e.n.length >= 2 && p.titles.some((t) => t.nation === e.n[1] && t.from <= e.t && (t.to == null || t.to >= e.t)));
  const junior = union ? st.nations[union.n[0]] : null;
  const ja = junior ? realmArms(app, junior) : null;
  if (ja) { spec = { quarterly: [house, ja], shape: house.shape }; note = `quartering the arms of ${junior.name}, whose crown ${p.gender === 'f' ? 'she' : 'he'} inherited`; }
  if (p.gender === 'f' && !p.titles.length && !spec.quarterly) { spec = { ...spec, shape: 'lozenge' }; note += ', borne on a lozenge as ladies bear them'; }
  return { spec, note };
}

// ---------- pages ----------

/** what a seal shows: its sign, without the colours of arms */
export function sealText(spec) {
  const ch = spec.charges || (spec.chief && spec.chief.charges ? { ...spec.chief.charges, n: 3 } : null);
  if (ch && spec.ord && ch.mode === 'between') { const C = CH[ch.kind] || CH.mullet; return `A seal bearing ${art(ORD_NAME[spec.ord.kind])} ${ORD_NAME[spec.ord.kind]} between ${NUM[ch.n]} ${C.n[1]}`; }
  if (ch) { const C = CH[ch.kind] || CH.mullet; const n = ch.n || 1; return `A seal bearing ${n === 1 ? `${art(C.n[0])} ${C.n[0]}` : `${NUM[n]} ${C.n[1]}`}`; }
  if (spec.ord) return `A seal bearing ${art(ORD_NAME[spec.ord.kind])} ${ORD_NAME[spec.ord.kind]}`;
  return 'A seal bearing a mullet';
}

export function houseArmsHTML(app, d) {
  const spec = houseArms(app, d);
  const st = app.sim.state;
  const c = st.cultures[d.culture];
  const note = spec.seal
    ? `The house ${d.extinct != null ? 'died out' : 'lived'} before the age of heraldry; its letters and charters were sealed with this sign.`
    : `${d.founded != null && heraldryYear(st) != null && yearOf(d.founded) < heraldryYear(st) ? `Taken up when heraldry came, in the High Middle Ages. ` : ''}Arms in the manner of the ${c ? link('c', c.id, c.name) : 'old houses'}.`;
  return `<div class="arms-box">${coatSVG(spec, 76, `Arms of House ${d.name}`)}<div><div class="arms-blz">${esc(spec.seal ? sealText(spec) : blazon(spec))}.</div><div class="muted arms-note">${note}</div></div></div>`;
}

export function openRoll(app, cid) {
  const st = app.sim.state;
  const c = st.cultures[cid];
  if (!c) return;
  const houses = Object.values(st.dynasties).filter((d) => d.culture === c.id).sort((a, b) => (b.extinct == null) - (a.extinct == null) || b.rulers.length - a.rulers.length || (b.prestige || 0) - (a.prestige || 0)).slice(0, 60);
  const t = tasteOf(app, c);
  const par = t.from != null ? st.cultures[t.from] : null;
  const shapes = { heater: 'heater-shaped shields', french: 'square French shields', kite: 'long kite shields', round: 'round shields' };
  const charges = [...new Set(t.charges)].map((k) => CH[k].n[1].replace(/ (erect|naiant|displayed|couped|in splendour|caboshed)$/, '')).slice(0, 3);
  const early = heraldryYear(st) == null;
  const intro = early ? `Heraldry is not yet known: the houses of the ${esc(c.name)} seal their letters with wax, each with its own sign.` : `The heralds of the ${esc(c.name)} favour ${t.colours.join(' and ')} with ${t.metal}, on ${shapes[t.shape]}, and charges such as ${charges.join(', ').replace(/, ([^,]*)$/, ' and $1')}.${par ? ` Their manner comes from the ${link('c', par.id, par.name)}.` : ''}`;
  const cells = houses.map((d) => {
    const spec = houseArms(app, d);
    return `<button class="roll-cell" data-house="${d.id}" title="${esc(spec.seal ? `Seal of House ${d.name}` : blazon(spec))}">${coatSVG(spec, 58, `House ${d.name}`)}<span class="roll-name">${esc(d.name)}</span><span class="roll-yr">${yearOf(d.founded)}${d.extinct != null ? `–${yearOf(d.extinct)}` : '–'}</span></button>`;
  }).join('');
  app.showOverlay(`<div class="sg-head"><h1 style="font-size:20px">Roll of arms of the ${esc(c.name)}</h1><button class="btn small" data-close-overlay>Close</button></div>
    <p class="muted" style="margin:0 0 10px">${intro} ${houses.length ? `Here are ${houses.length === 60 ? 'sixty' : houses.length} of their noble houses; tap a shield to read its history.` : 'They have no noble houses yet.'}</p>
    <div class="roll">${cells}</div>`);
  const el = document.getElementById('overlay-card');
  el.style.width = 'min(760px, 100%)';
  el.onclick = (ev) => {
    if (ev.target.closest('[data-close-overlay]')) { app.hideOverlay(); return; }
    const h = ev.target.closest('[data-house]');
    if (h) { app.hideOverlay(); app.navigate('y', +h.dataset.house); return; }
    const a = ev.target.closest('a.lk');
    if (a) { ev.preventDefault(); app.hideOverlay(); app.navigate(a.dataset.k, +a.dataset.id); }
  };
  app.achieve('heraldry');
}
