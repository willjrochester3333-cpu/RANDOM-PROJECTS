// DOM helpers and chronicle markup -> HTML.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** [[n:12|Kingdom of X]] -> <a class="lk" data-k="n" data-id="12">Kingdom of X</a> */
export function markup(text) {
  return esc(text).replace(/\[\[([a-z]):([^|\]]*)\|([^\]]*)\]\]/g, (m, k, id, label) => `<a class="lk lk-${k}" href="#" data-k="${k}" data-id="${id}">${label}</a>`);
}

export function link(kind, id, label, cls = '') {
  return `<a class="lk lk-${kind} ${cls}" href="#" data-k="${kind}" data-id="${id}">${esc(label)}</a>`;
}

export function swatch(color, cls = 'sw') {
  return `<span class="${cls}" style="background:rgb(${color[0]},${color[1]},${color[2]})"></span>`;
}

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
}
