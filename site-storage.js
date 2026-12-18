// 참고 사진을 이 브라우저 안(IndexedDB)에만 저장해요. 서버로 올라가지 않아요.
(function () {
  if (window.claude && window.claude.use) return;
  const URLS = {}, subs = [];
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('photomap-refs', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('blobs'); r.result.createObjectStore('docs'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (store, mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  const all = async store => { const db = await open(); return new Promise((res, rej) => { const out = [], c = db.transaction(store).objectStore(store).openCursor(); c.onsuccess = () => { const k = c.result; if (k) { out.push([k.key, k.value]); k.continue(); } else res(out); }; c.onerror = () => rej(c.error); }); };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const emit = async () => { const docs = (await all('docs')).map(([id, v]) => ({ id, data: () => v })); subs.forEach(cb => cb({ docs })); };
  const ready = (async () => { (await all('blobs')).forEach(([id, b]) => { URLS[id] = URL.createObjectURL(b); }); })();
  window.BLOBURL = id => URLS[id] || '';
  const assets = {
    upload: async blob => { const id = uid(); await tx('blobs', 'readwrite', s => s.put(blob, id)); URLS[id] = URL.createObjectURL(blob); return { id }; },
    delete: async id => { await tx('blobs', 'readwrite', s => s.delete(id)); if (URLS[id]) { URL.revokeObjectURL(URLS[id]); delete URLS[id]; } }
  };
  const db = {
    collection: () => ({
      add: async v => { const id = uid(); await tx('docs', 'readwrite', s => s.put(v, id)); await emit(); return { id }; },
      onSnapshot: (cb, err) => { subs.push(cb); ready.then(emit).catch(e => err && err(e)); }
    }),
    doc: path => ({ delete: async () => { await tx('docs', 'readwrite', s => s.delete(path.split('/').pop())); await emit(); } })
  };
  const user = { id: async () => 'local' };
  window.claude = { use: async n => { if (!window.indexedDB) return null; return ({ assets, db, user })[n] || null; } };
})();
