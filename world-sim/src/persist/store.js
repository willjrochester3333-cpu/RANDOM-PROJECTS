// Saving worlds: IndexedDB (falls back to localStorage, then to memory).
// A save = { meta, state }. The geometry is regenerated from the seed, so it is not stored.

const DB_NAME = 'living-world';
const DB_VERSION = 1;
let dbPromise = null;
const memory = new Map();

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('state')) db.createObjectStore('state');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
  return dbPromise;
}

function tx(db, stores, mode, fn) {
  return new Promise((resolve, reject) => {
    try {
      const t = db.transaction(stores, mode);
      const res = fn(t);
      t.oncomplete = () => resolve(res && res.result !== undefined ? res.result : res);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    } catch (e) {
      reject(e);
    }
  });
}

function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function lsSet(key, v) { try { localStorage.setItem(key, v); return true; } catch (e) { return false; } }
function lsDel(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } }

export async function listWorlds() {
  const db = await openDB();
  if (db) {
    try {
      const all = await new Promise((resolve, reject) => {
        const t = db.transaction(['meta'], 'readonly');
        const r = t.objectStore('meta').getAll();
        r.onsuccess = () => resolve(r.result || []);
        r.onerror = () => reject(r.error);
      });
      return all.sort((a, b) => (b.lastOpened || 0) - (a.lastOpened || 0));
    } catch (e) { /* fall through */ }
  }
  const idx = JSON.parse(lsGet('lw:index') || '[]');
  const metas = idx.map((id) => { try { return JSON.parse(lsGet('lw:meta:' + id)); } catch (e) { return null; } }).filter(Boolean);
  for (const [, v] of memory) metas.push(v.meta);
  return metas.sort((a, b) => (b.lastOpened || 0) - (a.lastOpened || 0));
}

export async function saveWorld(meta, state) {
  meta.lastSaved = Date.now();
  const db = await openDB();
  if (db) {
    try {
      await tx(db, ['meta', 'state'], 'readwrite', (t) => {
        t.objectStore('meta').put(meta);
        t.objectStore('state').put(state, meta.id);
      });
      return 'indexeddb';
    } catch (e) {
      console.warn('IndexedDB save failed, trying localStorage', e);
    }
  }
  const json = JSON.stringify(state);
  if (lsSet('lw:state:' + meta.id, json) && lsSet('lw:meta:' + meta.id, JSON.stringify(meta))) {
    const idx = JSON.parse(lsGet('lw:index') || '[]');
    if (!idx.includes(meta.id)) { idx.push(meta.id); lsSet('lw:index', JSON.stringify(idx)); }
    return 'localstorage';
  }
  memory.set(meta.id, { meta, state });
  return 'memory';
}

export async function saveMeta(meta) {
  const db = await openDB();
  if (db) {
    try { await tx(db, ['meta'], 'readwrite', (t) => { t.objectStore('meta').put(meta); }); return; } catch (e) { /* ignore */ }
  }
  lsSet('lw:meta:' + meta.id, JSON.stringify(meta));
}

export async function loadWorld(id) {
  const db = await openDB();
  if (db) {
    try {
      const res = await new Promise((resolve, reject) => {
        const t = db.transaction(['meta', 'state'], 'readonly');
        const m = t.objectStore('meta').get(id);
        const s = t.objectStore('state').get(id);
        t.oncomplete = () => resolve({ meta: m.result, state: s.result });
        t.onerror = () => reject(t.error);
      });
      if (res.meta && res.state) return res;
    } catch (e) { /* fall through */ }
  }
  const m = lsGet('lw:meta:' + id), s = lsGet('lw:state:' + id);
  if (m && s) return { meta: JSON.parse(m), state: JSON.parse(s) };
  return memory.get(id) || null;
}

export async function deleteWorld(id) {
  const db = await openDB();
  if (db) {
    try {
      await tx(db, ['meta', 'state'], 'readwrite', (t) => { t.objectStore('meta').delete(id); t.objectStore('state').delete(id); });
    } catch (e) { /* ignore */ }
  }
  lsDel('lw:meta:' + id); lsDel('lw:state:' + id);
  const idx = JSON.parse(lsGet('lw:index') || '[]').filter((x) => x !== id);
  lsSet('lw:index', JSON.stringify(idx));
  memory.delete(id);
}

// ---- export / import (gzip when the browser supports it) ----------------------------
export async function exportBlob(meta, state) {
  const json = JSON.stringify({ format: 'living-world-save', version: 1, meta, state });
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('gzip');
      const stream = new Blob([json]).stream().pipeThrough(cs);
      const blob = await new Response(stream).blob();
      return { blob, ext: 'lwsave.gz' };
    } catch (e) { /* fall back */ }
  }
  return { blob: new Blob([json], { type: 'application/json' }), ext: 'lwsave.json' };
}

export async function importFile(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let text;
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open compressed saves.');
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([buf]).stream().pipeThrough(ds);
    text = await new Response(stream).text();
  } else {
    text = new TextDecoder().decode(buf);
  }
  const obj = JSON.parse(text);
  if (obj.format !== 'living-world-save' || !obj.meta || !obj.state) throw new Error('Not a Living World save file.');
  return obj;
}

export function storageKind() {
  return typeof indexedDB !== 'undefined' ? 'IndexedDB' : 'localStorage';
}
