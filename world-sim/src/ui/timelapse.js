// Record the whole history of the world as a time-lapse video: the map, year by year from Year 1
// to today, with a caption (world, year, age and period of history). Recorded in real time from
// a canvas with MediaRecorder, then saved as a file (through the host when inside claude.ai).
import { yearOf } from '../sim/core.js';
import { ERAS } from '../sim/data.js';
import { fmtInt } from '../core/util.js';
import { downloadBlob } from './dom.js';
import { periodAt } from './periods.js';

const TYPES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];

export function canRecord() {
  return typeof window !== 'undefined' && typeof window.MediaRecorder === 'function' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

export async function recordTimelapse(app, opts = {}) {
  if (app.recording) return;
  const say = (text) => app.toast({ cat: 'world', text, loc: -1, t: 0 }, true);
  if (!canRecord()) { say('This browser cannot record video.'); return; }
  const st = app.sim.state;
  const end = yearOf(st.tick);
  if (end < 20) { say('Let the world grow a little older first.'); return; }
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) { say('This browser cannot record video.'); return; }
  // ~35 seconds of film at most, whatever the age of the world
  const seconds = opts.seconds || Math.min(36, Math.max(12, end / 40));
  const fps = 30;
  const frames = Math.round(seconds * fps);
  const step = Math.max(1, Math.ceil(end / frames));
  const W = 1280, H = 720, BAR = 70;
  const comp = document.createElement('canvas');
  comp.width = W; comp.height = H;
  const cx = comp.getContext('2d');
  const stream = comp.captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const map = app.map;
  const cam = { ...map.cam };
  if (app.replay) app.toggleReplay();
  // frame the land: its bounding box, widened to the film's shape
  const { px, py, n } = app.world.mesh;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) if (app.world.isLand[i]) { if (px[i] < x0) x0 = px[i]; if (px[i] > x1) x1 = px[i]; if (py[i] < y0) y0 = py[i]; if (py[i] > y1) y1 = py[i]; }
  let bw = (x1 - x0) * 1.08 + 40, bh = (y1 - y0) * 1.08 + 40;
  const A = W / (H - BAR);
  if (bw / bh > A) bh = bw / A; else bw = bh * A;
  const fx = (x0 + x1) / 2, fy = (y0 + y1) / 2;
  map.cam.x = fx; map.cam.y = fy; map.cam.zoom = Math.min(map.cssW / bw, map.cssH / bh);
  map.dirty = true;
  const pill = document.createElement('div');
  pill.className = 'rec-pill';
  pill.innerHTML = '<span class="rec-dot"></span><span class="rec-txt">Recording…</span><button class="btn small">Stop</button>';
  document.body.appendChild(pill);
  const txt = pill.querySelector('.rec-txt');
  let stopped = false;
  pill.querySelector('button').addEventListener('click', () => { stopped = true; });
  app.recording = true;

  const drawFrame = (year) => {
    map.dirty = true;
    map.frame(performance.now(), false);
    cx.fillStyle = '#16304f';
    cx.fillRect(0, 0, W, H);
    const src = map.canvas, d = map.dpr;
    const a = map.worldToScreen(fx - bw / 2, fy - bh / 2), b = map.worldToScreen(fx + bw / 2, fy + bh / 2);
    cx.drawImage(src, a.x * d, a.y * d, (b.x - a.x) * d, (b.y - a.y) * d, 0, 0, W, H - BAR);
    // caption bar
    cx.fillStyle = 'rgba(14,12,10,0.88)';
    cx.fillRect(0, H - BAR, W, BAR);
    const s2 = st.history.stats.find((x) => x.y === year);
    const era = ERAS[s2 ? s2.era || 0 : 0] || ERAS[0];
    const per = periodAt(st, year);
    cx.fillStyle = '#f3e9d2';
    cx.textBaseline = 'middle';
    cx.font = '600 28px Georgia, "Times New Roman", serif';
    cx.textAlign = 'left';
    cx.fillText(st.worldName || app.meta.name, 24, H - BAR / 2 - 11);
    cx.font = '17px Georgia, "Times New Roman", serif';
    cx.fillStyle = '#c9b994';
    cx.fillText(`${era.name}${per ? ' · ' + per.name : ''}`, 24, H - BAR / 2 + 17);
    cx.textAlign = 'right';
    cx.font = '700 36px Georgia, "Times New Roman", serif';
    cx.fillStyle = '#f3e9d2';
    cx.fillText(`Year ${fmtInt(year)}`, W - 24, H - BAR / 2);
    // progress line
    cx.fillStyle = era.color || '#c08a3e';
    cx.fillRect(0, H - BAR - 3, W * (year / end), 3);
  };

  rec.start(1000);
  const t0 = performance.now();
  let year = 1;
  try {
    while (!stopped) {
      if (year < end) app.showHistory(year); else app.exitHistory();
      drawFrame(Math.min(year, end));
      txt.textContent = `Recording Year ${fmtInt(Math.min(year, end))} of ${fmtInt(end)}`;
      if (year >= end) { for (let k = 0; k < 60 && !stopped; k++) { await new Promise((r) => setTimeout(r, 1000 / fps)); drawFrame(end); } break; } // hold the last frame
      year = Math.min(end, year + step);
      // keep to the frame rate (real time is film time)
      const due = t0 + ((year - 1) / step) * (1000 / fps);
      await new Promise((r) => setTimeout(r, Math.max(0, due - performance.now())));
    }
  } finally {
    await new Promise((r) => { rec.onstop = r; rec.stop(); });
    stream.getTracks().forEach((t) => t.stop());
    pill.remove();
    app.recording = false;
    app.exitHistory();
    map.cam.x = cam.x; map.cam.y = cam.y; map.cam.zoom = cam.zoom; map.dirty = true;
  }
  const blob = new Blob(chunks, { type: type.split(';')[0] });
  if (!blob.size) { say('Nothing was recorded.'); return; }
  const safe = (app.meta.name || 'world').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  const filename = `${safe}-history-year-1-to-${end}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
  app.lastTimelapse = blob;
  let dl = null;
  try { dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { dl = null; }
  if (dl) {
    try { await dl.save({ filename, data: blob }); say(`Time-lapse saved: ${filename}`); } catch (e) { say('The time-lapse was not saved.'); }
    return;
  }
  downloadBlob(blob, filename);
}
