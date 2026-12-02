// Procedural flags rendered as inline SVG.
const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

function emblem(kind, cx, cy, r, col) {
  const c = rgb(col);
  switch (kind) {
    case 'star': return starPath(cx, cy, r, r * 0.42, 5, c);
    case 'disc': return `<circle cx="${cx}" cy="${cy}" r="${r * 0.8}" fill="${c}"/>`;
    case 'crescent': return `<circle cx="${cx}" cy="${cy}" r="${r * 0.85}" fill="${c}"/><circle cx="${cx + r * 0.35}" cy="${cy - r * 0.1}" r="${r * 0.72}" fill="var(--flagbg,#000)" class="cut"/>`;
    case 'sun': {
      let s = `<circle cx="${cx}" cy="${cy}" r="${r * 0.45}" fill="${c}"/>`;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        s += `<line x1="${cx + Math.cos(a) * r * 0.55}" y1="${cy + Math.sin(a) * r * 0.55}" x2="${cx + Math.cos(a) * r * 0.95}" y2="${cy + Math.sin(a) * r * 0.95}" stroke="${c}" stroke-width="${r * 0.12}"/>`;
      }
      return s;
    }
    case 'cross': return `<rect x="${cx - r * 0.18}" y="${cy - r * 0.8}" width="${r * 0.36}" height="${r * 1.6}" fill="${c}"/><rect x="${cx - r * 0.8}" y="${cy - r * 0.18}" width="${r * 1.6}" height="${r * 0.36}" fill="${c}"/>`;
    case 'diamond': return `<polygon points="${cx},${cy - r * 0.85} ${cx + r * 0.6},${cy} ${cx},${cy + r * 0.85} ${cx - r * 0.6},${cy}" fill="${c}"/>`;
    case 'tree': return `<rect x="${cx - r * 0.09}" y="${cy}" width="${r * 0.18}" height="${r * 0.8}" fill="${c}"/><polygon points="${cx},${cy - r * 0.9} ${cx + r * 0.6},${cy + r * 0.15} ${cx - r * 0.6},${cy + r * 0.15}" fill="${c}"/>`;
    case 'crown': return `<polygon points="${cx - r * 0.7},${cy + r * 0.5} ${cx - r * 0.7},${cy - r * 0.3} ${cx - r * 0.35},${cy + r * 0.05} ${cx},${cy - r * 0.6} ${cx + r * 0.35},${cy + r * 0.05} ${cx + r * 0.7},${cy - r * 0.3} ${cx + r * 0.7},${cy + r * 0.5}" fill="${c}"/>`;
    case 'stars3': return starPath(cx - r * 0.6, cy, r * 0.35, r * 0.15, 5, c) + starPath(cx, cy, r * 0.35, r * 0.15, 5, c) + starPath(cx + r * 0.6, cy, r * 0.35, r * 0.15, 5, c);
    case 'eye': return `<ellipse cx="${cx}" cy="${cy}" rx="${r * 0.8}" ry="${r * 0.45}" fill="${c}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.22}" fill="rgba(0,0,0,0.75)"/>`;
    default: return '';
  }
}

function starPath(cx, cy, R, r, n, fill) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r : R;
    d += (i ? 'L' : 'M') + (cx + Math.cos(a) * rr).toFixed(2) + ',' + (cy + Math.sin(a) * rr).toFixed(2);
  }
  return `<path d="${d}Z" fill="${fill}"/>`;
}

export function flagSVG(flag, w = 36, h = 24, cls = 'flag') {
  if (!flag) return '';
  const [a, b, c] = flag.colors.map(rgb);
  const W = 60, H = 40;
  let body = '';
  let ex = W / 2, ey = H / 2, er = 11;
  switch (flag.layout) {
    case 'tricolorV': body = `<rect width="20" height="40" fill="${a}"/><rect x="20" width="20" height="40" fill="${b}"/><rect x="40" width="20" height="40" fill="${c}"/>`; break;
    case 'tricolorH': body = `<rect width="60" height="13.4" fill="${a}"/><rect y="13.3" width="60" height="13.4" fill="${b}"/><rect y="26.6" width="60" height="13.4" fill="${c}"/>`; break;
    case 'bicolorH': body = `<rect width="60" height="20" fill="${a}"/><rect y="20" width="60" height="20" fill="${b}"/>`; break;
    case 'bicolorV': body = `<rect width="30" height="40" fill="${a}"/><rect x="30" width="30" height="40" fill="${b}"/>`; break;
    case 'cross': body = `<rect width="60" height="40" fill="${a}"/><rect x="17" width="8" height="40" fill="${b}"/><rect y="16" width="60" height="8" fill="${b}"/>`; ex = 21; ey = 20; er = 0; break;
    case 'saltire': body = `<rect width="60" height="40" fill="${a}"/><path d="M0,0 L60,40 M60,0 L0,40" stroke="${b}" stroke-width="7"/>`; er = 7; break;
    case 'canton': body = `<rect width="60" height="40" fill="${a}"/><rect width="26" height="20" fill="${b}"/>`; ex = 13; ey = 10; er = 7; break;
    case 'border': body = `<rect width="60" height="40" fill="${b}"/><rect x="5" y="5" width="50" height="30" fill="${a}"/>`; break;
    case 'diagonal': body = `<rect width="60" height="40" fill="${a}"/><polygon points="60,0 60,40 0,40" fill="${b}"/>`; ex = 18; ey = 13; er = 8; break;
    case 'disc': body = `<rect width="60" height="40" fill="${a}"/><circle cx="30" cy="20" r="12" fill="${b}"/>`; er = 8; break;
    case 'chevron': body = `<rect width="60" height="40" fill="${a}"/><polygon points="0,0 24,20 0,40" fill="${b}"/>`; ex = 9; er = 6; break;
    case 'stripes': {
      body = `<rect width="60" height="40" fill="${a}"/>`;
      for (let i = 1; i < 8; i += 2) body += `<rect y="${i * 5}" width="60" height="5" fill="${b}"/>`;
      body += `<rect width="24" height="20" fill="${c}"/>`; ex = 12; ey = 10; er = 7;
      break;
    }
    case 'quartered': body = `<rect width="30" height="20" fill="${a}"/><rect x="30" width="30" height="20" fill="${b}"/><rect y="20" width="30" height="20" fill="${b}"/><rect x="30" y="20" width="30" height="20" fill="${a}"/>`; break;
    default: body = `<rect width="60" height="40" fill="${a}"/>`;
  }
  let em = '';
  if (flag.emblem !== 'none' && er > 0) {
    em = emblem(flag.emblem, ex, ey, er, flag.ec);
    em = em.replace(/var\(--flagbg,#000\)/g, a);
  }
  return `<svg class="${cls}" viewBox="0 0 60 40" width="${w}" height="${h}" aria-hidden="true">${body}${em}<rect width="60" height="40" fill="none" stroke="rgba(0,0,0,0.35)" stroke-width="1.5"/></svg>`;
}
