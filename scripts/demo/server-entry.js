// 체험판: 진짜 서버 코드(server/*.js)를 브라우저 안에서 돌린다
import { Buffer } from 'buffer';
import initSqlJs from 'sql.js/dist/sql-wasm-inline.js';
import { setSqlJs, setInitialDb, lastDb } from './shim-sqlite.js';
import fs, { hooks } from './shim-fs.js';
import { openDb } from '../../server/db.js';
import { PhotoStore } from '../../server/storage.js';
import { createApp } from '../../server/app.js';

const IDB = 'sedaecheck-demo-server';
const idbOpen = () => new Promise((ok, no) => { const r = indexedDB.open(IDB, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let idb = null;
const kv = (mode, fn) => new Promise((ok, no) => { const t = idb.transaction('kv', mode); const s = t.objectStore('kv'); const r = fn(s); t.oncomplete = () => ok(r?.result); t.onerror = () => no(t.error); });

const b64 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

export async function startServer(seed) {
  try { idb = await idbOpen(); } catch { idb = null; }
  setSqlJs(await initSqlJs());
  let saved = null, savedFiles = [];
  if (idb) {
    try {
      saved = await kv('readonly', (s) => s.get('db'));
      const keys = await kv('readonly', (s) => s.getAllKeys());
      for (const k of keys) if (k.startsWith('/')) savedFiles.push([k, await kv('readonly', (s) => s.get(k))]);
    } catch { saved = null; }
  }
  setInitialDb(saved && saved.v === seed.v ? saved.bytes : b64(seed.db));
  fs.writeFileSync('/srv/package.json', JSON.stringify({ version: '1.0.0' }));
  const db = openDb('/data/dowon.sqlite');
  const store = new PhotoStore('/data/photos');
  for (const [siteId, photoId, thumb, data] of seed.photos) store.writeAtomic(siteId, photoId, Buffer.from(b64(data)), !!thumb);
  if (saved && saved.v === seed.v) for (const [k, v] of savedFiles) fs._files.set(k, Buffer.from(v));
  hooks.onWrite = (p, b) => { if (idb && p.startsWith('/data/photos/') && !p.includes('/tmp/')) kv('readwrite', (s) => s.put(new Uint8Array(b), p)).catch(() => {}); };
  const app = createApp({ db, store, backup: null, config: {} });
  let t = null;
  const persist = () => { clearTimeout(t); t = setTimeout(() => { if (idb) kv('readwrite', (s) => s.put({ v: seed.v, bytes: lastDb.export() }, 'db')).catch(() => {}); }, 400); };
  return {
    async handle({ method, path, search, headers, bodyBytes }) {
      const out = await app.dispatch({ method, path, search, headers, bodyBytes, body: {} });
      if (method !== 'GET') persist();
      return out;
    },
    async reset() { if (idb) await kv('readwrite', (s) => s.clear()); },
  };
}
