// Cloud saves for the claude.ai-hosted version (the `db` + `user` capabilities).
// The save is gzipped, base64-encoded and split into chunks under the viewer's private
// path data/users/<id>/. Chunks are written to alternating A/B slots and the manifest is
// written last, so an interrupted upload never corrupts the previous good copy.
// Everything degrades to "unavailable" when the page runs outside claude.ai.

const CHUNK = 190000; // characters per document (documents are limited to 256 KiB)
let ctxPromise = null;

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
}

/** resolves { db, base } or null */
export function cloudContext() {
  if (ctxPromise) return ctxPromise;
  ctxPromise = (async () => {
    try {
      const c = typeof window !== 'undefined' ? window.claude : null;
      if (!c || typeof c.use !== 'function') return null;
      const [db, user] = await withTimeout(Promise.all([c.use('db'), c.use('user')]), 10000) || [];
      if (!db || !user) return null;
      const uid = await withTimeout(user.id(), 8000);
      if (!uid) return null;
      return { db, base: 'data/users/' + uid };
    } catch (e) {
      console.warn('cloud unavailable', e);
      return null;
    }
  })();
  return ctxPromise;
}

async function gzipBase64(text) {
  let bytes;
  let gz = false;
  if (typeof CompressionStream !== 'undefined') {
    try {
      const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      gz = true;
    } catch (e) { bytes = null; }
  }
  if (!bytes) bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { b64: btoa(bin), gz };
}

async function unBase64(b64, gz) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (!gz) return new TextDecoder().decode(bytes);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).text();
}

const manifestId = (id) => 'w_' + id;
const chunkId = (id, slot, k) => `w_${id}_${slot}${k}`;

/** list worlds saved in the cloud: [{ id, meta, savedAt, tick }] */
export async function cloudList() {
  const c = await cloudContext();
  if (!c) return null;
  try {
    const snap = await withTimeout(c.db.collection(c.base).where('kind', '==', 'living-world').get(), 12000);
    if (!snap) return null;
    return snap.docs.map((d) => {
      const v = d.data();
      let meta = null;
      try { meta = JSON.parse(v.meta); } catch (e) { meta = null; }
      return meta ? { id: meta.id, meta, savedAt: v.savedAt, tick: v.tick } : null;
    }).filter(Boolean);
  } catch (e) {
    console.warn('cloud list failed', e);
    return null;
  }
}

/** upload a world; resolves 'ok' | 'unavailable' | error message */
export async function cloudSave(meta, state) {
  const c = await cloudContext();
  if (!c) return 'unavailable';
  try {
    const { b64, gz } = await gzipBase64(JSON.stringify(state));
    const n = Math.ceil(b64.length / CHUNK);
    const mref = c.db.doc(`${c.base}/${manifestId(meta.id)}`);
    const prev = await mref.get();
    const pv = prev.exists ? prev.data() : null;
    const slot = pv && pv.slot === 'a' ? 'b' : 'a';
    for (let k = 0; k < n; k++) {
      await c.db.doc(`${c.base}/${chunkId(meta.id, slot, k)}`).set({ d: b64.slice(k * CHUNK, (k + 1) * CHUNK) });
    }
    const counts = { a: pv ? pv.na || 0 : 0, b: pv ? pv.nb || 0 : 0 };
    const stale = counts[slot];
    counts[slot] = n;
    await mref.set({ kind: 'living-world', meta: JSON.stringify(meta), slot, n, gz, na: counts.a, nb: counts.b, savedAt: Date.now(), tick: state.tick, v: 1 });
    // tidy chunks this slot no longer needs
    for (let k = n; k < stale; k++) { try { await c.db.doc(`${c.base}/${chunkId(meta.id, slot, k)}`).delete(); } catch (e) { /* ignore */ } }
    return 'ok';
  } catch (e) {
    console.warn('cloud save failed', e);
    if (e && e.code === 'quota_exceeded') return 'Cloud storage is full.';
    return (e && e.message) || 'Cloud save failed.';
  }
}

/** download a world: resolves { meta, state } or null */
export async function cloudLoad(id) {
  const c = await cloudContext();
  if (!c) return null;
  try {
    const m = await c.db.doc(`${c.base}/${manifestId(id)}`).get();
    if (!m.exists) return null;
    const v = m.data();
    let b64 = '';
    for (let k = 0; k < v.n; k++) {
      const d = await c.db.doc(`${c.base}/${chunkId(id, v.slot, k)}`).get();
      if (!d.exists) return null;
      b64 += d.data().d;
    }
    const state = JSON.parse(await unBase64(b64, v.gz));
    return { meta: JSON.parse(v.meta), state };
  } catch (e) {
    console.warn('cloud load failed', e);
    return null;
  }
}

export async function cloudDelete(id) {
  const c = await cloudContext();
  if (!c) return;
  try {
    const mref = c.db.doc(`${c.base}/${manifestId(id)}`);
    const m = await mref.get();
    if (m.exists) {
      const v = m.data();
      for (const [slot, cnt] of [['a', v.na || 0], ['b', v.nb || 0]]) for (let k = 0; k < cnt; k++) { try { await c.db.doc(`${c.base}/${chunkId(id, slot, k)}`).delete(); } catch (e) { /* ignore */ } }
    }
    await mref.delete();
  } catch (e) { console.warn('cloud delete failed', e); }
}
