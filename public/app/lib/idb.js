// IndexedDB 래퍼: 폰 안 보관함 (보낼 동작, 사진, 화면 자료)
const DB_NAME = 'dowon';
const DB_VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('outbox')) {
        const s = db.createObjectStore('outbox', { keyPath: 'op_id' });
        s.createIndex('site', 'site_id');
      }
      if (!db.objectStoreNames.contains('photos')) {
        const s = db.createObjectStore('photos', { keyPath: 'id' });
        s.createIndex('site', 'site_id');
      }
      if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache');
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => { db.close(); dbp = null; };
      resolve(db);
    };
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('다른 탭이 보관함을 쓰고 있습니다. 다른 탭을 닫아 주세요.'));
  });
  return dbp;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('저장이 취소되었습니다.'));
  });
}

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function get(store, key) {
  const db = await open();
  return req(db.transaction(store).objectStore(store).get(key));
}

export async function put(store, value, key) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value, key);
  await done(tx); // 커밋이 끝나야 저장된 것으로 본다
}

// 여러 개를 한 번에 (하나라도 실패하면 모두 취소)
export async function putMany(items) {
  const db = await open();
  const stores = [...new Set(items.map((i) => i.store))];
  const tx = db.transaction(stores, 'readwrite');
  for (const i of items) tx.objectStore(i.store).put(i.value, i.key);
  await done(tx);
}

export async function del(store, key) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await done(tx);
}

export async function all(store, indexName, value) {
  const db = await open();
  const s = db.transaction(store).objectStore(store);
  return req(indexName ? s.index(indexName).getAll(value) : s.getAll());
}

// 한 건씩 훑으며 작은 정보만 모은다 (사진 원본을 한꺼번에 메모리에 올리지 않게 — 사진이 수백 장이어도 폰이 버티도록)
const HEAVY = ['blob', 'thumb'];
export async function scanMeta(store) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const out = [];
    const r = db.transaction(store).objectStore(store).openCursor();
    r.onsuccess = () => {
      const c = r.result;
      if (!c) { resolve(out); return; }
      const v = c.value;
      const m = {};
      for (const k in v) if (!HEAVY.includes(k)) m[k] = v[k];
      if (v && v.thumb) m.has_thumb_blob = true;
      out.push(m);
      c.continue();
    };
    r.onerror = () => reject(r.error);
  });
}

export async function keys(store) {
  const db = await open();
  return req(db.transaction(store).objectStore(store).getAllKeys());
}

export async function update(store, key, fn) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  const s = tx.objectStore(store);
  const cur = await req(s.get(key));
  if (cur !== undefined) {
    const next = fn(cur);
    if (next) s.put(next);
  }
  await done(tx);
}

export const cacheGet = (k) => get('cache', k);
export const cacheSet = (k, v) => put('cache', { v, at: Date.now() }, k);
export const kvGet = (k) => get('kv', k);
export const kvSet = (k, v) => put('kv', v, k);

export async function storageInfo() {
  let persisted = false;
  let estimate = null;
  try { persisted = await navigator.storage?.persisted?.(); } catch { /* 지원 안 함 */ }
  try { estimate = await navigator.storage?.estimate?.(); } catch { /* 지원 안 함 */ }
  return { persisted, usage: estimate?.usage, quota: estimate?.quota };
}

// 브라우저가 저장 공간을 비울 때 우리 보관함은 지우지 말라고 요청
export async function askPersist() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) return await navigator.storage.persist();
    return true;
  } catch {
    return false;
  }
}
