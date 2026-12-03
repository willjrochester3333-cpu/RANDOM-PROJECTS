// Exonyms: what one people calls a place or realm of another. The foreign name is said with the
// listener's own sounds — each sound they lack becomes the nearest one they have (a "th" becomes a
// "t" or an "s", a "u" an "o"), consonant clusters they cannot say get a vowel between them, and a
// final consonant they never end words with gets a vowel after it.
const VOW = ['ae', 'ai', 'au', 'ei', 'ea', 'eu', 'ia', 'ie', 'io', 'oa', 'oe', 'oi', 'ou', 'ua', 'ue', 'ui', 'uo', 'a', 'e', 'i', 'o', 'u', 'y'];
const CONS = ['tsh', 'ch', 'sh', 'th', 'dh', 'kh', 'gh', 'ph', 'zh', 'ts', 'ng', 'qu', 'll', 'rr', 'nn', 'b', 'c', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm', 'n', 'p', 'q', 'r', 's', 't', 'v', 'w', 'x', 'z'];
const PLACE = { p: 'lab', b: 'lab', f: 'lab', v: 'lab', m: 'lab', ph: 'lab', w: 'lab', t: 'den', d: 'den', th: 'den', dh: 'den', s: 'den', z: 'den', n: 'den', l: 'den', r: 'den', ts: 'den', ll: 'den', rr: 'den', nn: 'den', k: 'vel', g: 'vel', kh: 'vel', gh: 'vel', q: 'vel', qu: 'vel', c: 'vel', x: 'vel', h: 'vel', ng: 'vel', sh: 'pal', zh: 'pal', ch: 'pal', j: 'pal', y: 'pal', tsh: 'pal' };
const MANNER = { p: 'stop', b: 'stop', t: 'stop', d: 'stop', k: 'stop', g: 'stop', q: 'stop', c: 'stop', qu: 'stop', f: 'fric', v: 'fric', th: 'fric', dh: 'fric', s: 'fric', z: 'fric', sh: 'fric', zh: 'fric', x: 'fric', h: 'fric', kh: 'fric', gh: 'fric', ph: 'fric', ch: 'affr', j: 'affr', ts: 'affr', tsh: 'affr', m: 'nas', n: 'nas', ng: 'nas', nn: 'nas', l: 'liq', r: 'liq', ll: 'liq', rr: 'liq', w: 'gli', y: 'gli' };
const CLOSE = new Set(['stop-fric', 'stop-affr', 'fric-affr', 'fric-gli', 'liq-gli', 'nas-liq']);
const VNEAR = { a: ['a', 'e', 'o', 'i', 'u'], e: ['e', 'i', 'a', 'o', 'u'], i: ['i', 'e', 'y', 'a', 'u'], o: ['o', 'u', 'a', 'e', 'i'], u: ['u', 'o', 'i', 'a', 'e'], y: ['i', 'y', 'e', 'u', 'a'] };

function segment(w) {
  const out = [];
  for (let i = 0; i < w.length;) {
    const yC = w[i] === 'y' && /[aeiou]/.test(w[i + 1] || '');
    const v = yC ? null : VOW.find((x) => w.startsWith(x, i));
    if (v) { out.push({ s: v, v: true }); i += v.length; continue; }
    const c = yC ? 'y' : CONS.find((x) => w.startsWith(x, i)) || w[i];
    out.push({ s: c, v: false });
    i += c.length;
  }
  return out;
}

function nearestC(seg, order) {
  if (order.includes(seg)) return seg;
  let best = null, bs = -1;
  order.forEach((c, k) => {
    const m1 = MANNER[c], m2 = MANNER[seg];
    const sc = (PLACE[c] === PLACE[seg] ? 3 : 0) + (m1 === m2 ? 2 : CLOSE.has(`${m1}-${m2}`) || CLOSE.has(`${m2}-${m1}`) ? 1 : 0) - k * 0.01;
    if (sc > bs) { bs = sc; best = c; }
  });
  return best || seg;
}
function nearestV(seg, inv) {
  if (inv.includes(seg)) return seg;
  const first = seg[0];
  for (const v of VNEAR[first] || VNEAR.a) if (inv.includes(v)) return v;
  return inv[0] || 'a';
}

const cache = new Map();
/** a foreign name as the people of culture c would say it */
export function exonym(c, name) {
  if (!c || !c.lang || !name) return name;
  const key = `${c.lang.seed}:${name}`;
  if (cache.has(key)) return cache.get(key);
  const lang = c.lang;
  const onsets = lang.C.filter(Boolean);
  const finals = lang.F.filter(Boolean);
  const vowels = lang.V.filter(Boolean);
  const allowCC = lang.S.some((s) => /CC/.test(s)) || finals.length > 0;
  const words = String(name).split(/(\s+|-)/);
  const outWords = words.map((wd) => {
    if (/^\s+$|^-$/.test(wd) || !/[a-z]/i.test(wd)) return wd;
    const segs = segment(wd.toLowerCase().replace(/[^a-z]/g, ''));
    const out = [];
    segs.forEach((g, i) => {
      if (g.v) { out.push({ s: nearestV(g.s, vowels), v: true }); return; }
      const atEnd = i === segs.length - 1 || segs.slice(i + 1).every((x) => !x.v);
      const inv = atEnd && finals.length ? [...finals, ...onsets] : onsets;
      const s = nearestC(g.s, inv.length ? inv : onsets);
      const prev = out[out.length - 1];
      if (prev && !prev.v && !allowCC) out.push({ s: vowels[0] || 'a', v: true });
      out.push({ s, v: false });
    });
    // a final consonant they never end a word with gets a vowel after it
    const last = out[out.length - 1];
    if (last && !last.v && !finals.includes(last.s)) out.push({ s: vowels[0] || 'a', v: true });
    let w = out.map((x) => x.s).join('').replace(/(.)\1\1+/g, '$1$1');
    return w.charAt(0).toUpperCase() + w.slice(1);
  });
  const res = outWords.join('');
  if (cache.size > 5000) cache.clear();
  cache.set(key, res);
  return res;
}
