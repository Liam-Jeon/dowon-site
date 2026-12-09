// 보관함 → 서버 전송 엔진
// 원칙: 폰에 먼저 저장(커밋 확인) → 서버가 받았다고 답하기 전에는 절대 지우지 않음 → 같은 요청을 몇 번 보내도 서버는 한 번만 반영
import * as idb from './idb.js';
import { api, POST, ApiError } from './api.js';
import { randomId } from './sha256.js';

const listeners = new Set();
let state = { pending: 0, sending: false, rejected: 0, lastOk: null, lastError: null, online: navigator.onLine, nextTry: null };
let timer = null;
let backoff = 0;
const BACKOFF = [3, 6, 15, 30, 60, 120, 300];

export function subscribe(fn) {
  listeners.add(fn);
  fn(state);
  return () => listeners.delete(fn);
}
function emit(patch) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn(state));
}
export const syncState = () => state;

// 사진을 보관함에 저장
// 아이폰 사파리는 사진(Blob)을 폰 보관함(IndexedDB)에 넣다가 실패하는 버그가 있어, 바이트(ArrayBuffer)로 바꿔 저장한다
export const asBlob = (x) => (!x ? null : x instanceof Blob ? x : new Blob([x], { type: 'image/jpeg' }));
const toBuf = async (b) => (b instanceof Blob ? b.arrayBuffer() : b);
export async function savePhoto(siteId, p, extra = {}) {
  await idb.put('photos', {
    id: p.id, site_id: siteId, blob: await toBuf(p.blob), thumb: p.thumb ? await toBuf(p.thumb) : null, sha256: p.sha256, orig_sha256: p.orig_sha256,
    taken_at: p.taken_at, w: p.w, h: p.h, label: p.label || '', source: p.source || 'camera', lat: extra.lat ?? null, lng: extra.lng ?? null,
    uploaded: false, thumb_uploaded: false, created_at: Date.now(),
  });
  kick(500);
}

// 동작을 보관함에 넣는다. 저장이 끝나야 resolve (그 뒤로는 앱을 꺼도 남아 있음)
// 출근이 있어야 서버가 받는 동작 (현장 설정 「출근해야 완료 가능」일 때)
const NEED_CHECKIN = new Set(['complete', 'block', 'wo_complete', 'wo_block', 'confirm', 'confirm_bulk']);
const kstToday = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

// 출근을 안 눌렀으면 「출근하고 계속」을 물어 출근을 먼저 보관함에 넣는다 → 나중에 「반영 안 됨」으로 돌아오는 일이 없게
async function ensureCheckin(siteId, type, payload) {
  if (!NEED_CHECKIN.has(type)) return;
  if (type === 'complete' && Array.isArray(payload?.worker_ids) && payload.worker_ids.length) return; // 현장소장 대리 완료
  if ((type === 'confirm' || type === 'confirm_bulk') && typeof location !== 'undefined' && location.pathname.startsWith('/w/')) return; // 웹 확정
  const { getBoot } = await import('./store.js');
  const boot = getBoot(siteId)?.data;
  if (!boot?.site?.require_attendance) return;
  if (boot.role === 'master' || boot.role === 'admin') return;
  const today = kstToday();
  const att = boot.attendance;
  if (att && att.date === today) {
    if (att.status === 'rejected') throw Object.assign(new Error('오늘 출근 신청이 반려되어 올릴 수 없습니다. 현장소장에게 문의하세요.'), { code: 'checkin_rejected' });
    return;
  }
  const mine = (await idb.all('outbox', 'site', siteId)).find((o) => o.type === 'checkin' && o.status !== 'rejected' && new Date(o.client_time + 9 * 3600000).toISOString().slice(0, 10) === today);
  if (mine) return;
  const { confirmSheet } = await import('../ui.js');
  const ok = await confirmSheet({ title: '오늘 출근을 아직 안 눌렀습니다', body: '출근을 먼저 보내고 이어서 진행할까요? 현장 위치를 확인합니다.', ok: '출근하고 계속' });
  if (!ok) throw Object.assign(new Error('출근을 먼저 눌러 주세요.'), { code: 'need_checkin', quiet: true });
  const { getPosition } = await import('../pages/home.js');
  const pos = await getPosition(10000).catch(() => null);
  await enqueue(siteId, 'checkin', pos || {}, { skipCheckin: true });
  if (boot) boot.attendance = { date: today, status: 'pending', at: Date.now() };
}

export async function enqueue(siteId, type, payload, { skipCheckin = false } = {}) {
  if (!skipCheckin) await ensureCheckin(siteId, type, payload);
  const op = {
    op_id: randomId('op_'), site_id: siteId, type, payload, client_time: Date.now(), created_at: Date.now(),
    status: 'pending', tries: 0, last_error: null, photo_ids: collectPhotoIds(payload),
  };
  await idb.put('outbox', op);
  await refreshCounts();
  kick(50);
  return op;
}

// 웹 화면용: 보관함에 넣고 서버 반영까지 기다린다 (끊기면 보관함에 남아 나중에 반영)
export async function enqueueAndWait(siteId, type, payload, timeoutMs = 20000) {
  const op = await enqueue(siteId, type, payload);
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    await new Promise((r) => setTimeout(r, 250));
    const cur = await idb.get('outbox', op.op_id);
    if (!cur) break;
    if (cur.status === 'done') return { ok: true, result: cur.result };
    if (cur.status === 'rejected') {
      await idb.update('outbox', op.op_id, (c) => ({ ...c, seen: true, retried: true }));
      await refreshCounts();
      return { ok: false, error: cur.last_error };
    }
  }
  return { ok: null, error: '연결이 늦어 보관함에 넣어 두었습니다. 연결되면 자동으로 반영됩니다.' };
}

function collectPhotoIds(p) {
  const ids = [];
  for (const k of ['photo_ids', 'review_photo_ids']) if (Array.isArray(p?.[k])) ids.push(...p[k]);
  return [...new Set(ids)];
}

export async function listOutbox(siteId) {
  const list = siteId ? await idb.all('outbox', 'site', siteId) : await idb.all('outbox');
  return list.sort((a, b) => a.created_at - b.created_at);
}

export async function refreshCounts() {
  const list = await idb.all('outbox').catch(() => []);
  emit({
    pending: list.filter((o) => o.status === 'pending' || o.status === 'sending').length,
    rejected: list.filter((o) => o.status === 'rejected' && !o.seen).length,
  });
}

export function kick(delay = 0) {
  clearTimeout(timer);
  timer = setTimeout(() => { run().catch((e) => console.error(e)); }, delay);
}

async function withLock(fn) {
  if (navigator.locks?.request) {
    return navigator.locks.request('dowon-sync', { ifAvailable: true }, async (lock) => (lock ? fn() : null));
  }
  return fn();
}

let running = false;
export async function run() {
  if (running) return;
  running = true;
  try {
    await withLock(async () => {
      emit({ sending: true });
      try {
        await uploadPendingPhotos();
        await sendOps();
        backoff = 0;
        emit({ lastOk: Date.now(), lastError: null, online: true, nextTry: null });
      } catch (e) {
        const wait = BACKOFF[Math.min(backoff, BACKOFF.length - 1)];
        backoff++;
        emit({ lastError: e.message || String(e), online: !(e instanceof ApiError && e.status === 0) ? navigator.onLine : false, nextTry: Date.now() + wait * 1000 });
        kick(wait * 1000);
      } finally {
        emit({ sending: false });
        await refreshCounts();
      }
    });
  } finally {
    running = false;
  }
}

async function uploadPhoto(p) {
  if (!p.uploaded) {
    const headers = {
      'content-type': 'image/jpeg', 'x-sha256': p.sha256, 'x-orig-sha256': p.orig_sha256 || '',
      'x-taken-at': String(p.taken_at || ''), 'x-width': String(p.w || ''), 'x-height': String(p.h || ''),
      'x-label': encodeURIComponent(p.label || ''),
      'x-source': p.source === 'gallery' ? 'gallery' : 'camera',
    };
    if (p.lat !== null && p.lat !== undefined) { headers['x-lat'] = String(p.lat); headers['x-lng'] = String(p.lng); }
    try {
      await api('PUT', `/api/sites/${p.site_id}/photos/${p.id}`, asBlob(p.blob), { headers, timeout: 120000 });
    } catch (e) {
      throw e;
    }
    await idb.update('photos', p.id, (cur) => ({ ...cur, uploaded: true, uploaded_at: Date.now() }));
  }
  if (p.thumb && !p.thumb_uploaded) {
    try {
      await api('PUT', `/api/sites/${p.site_id}/photos/${p.id}?thumb=1`, asBlob(p.thumb), { headers: { 'content-type': 'image/jpeg' }, timeout: 60000 });
      await idb.update('photos', p.id, (cur) => ({ ...cur, thumb_uploaded: true }));
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) throw e; // 썸네일은 실패해도 원본이 있으면 된다
    }
  }
}

async function uploadPendingPhotos() {
  // 보낼 사진 번호만 먼저 고르고, 원본은 한 장씩 꺼내 보낸 뒤 바로 놓는다
  const todo = (await idb.scanMeta('photos')).filter((p) => !p.uploaded || (p.has_thumb_blob && !p.thumb_uploaded));
  todo.sort((a, b) => a.created_at - b.created_at);
  for (const m of todo) {
    const p = await idb.get('photos', m.id);
    if (!p) continue;
    try {
      await uploadPhoto(p);
    } catch (e) {
      // 전파 문제는 전체를 멈추고 나중에 다시, 사진 하나만의 문제는 그 사진만 건너뛰고 나머지는 계속 보낸다 (사진은 폰에 그대로 남음)
      if (!(e instanceof ApiError) || e.status === 0 || e.status >= 500 || e.status === 401) throw e;
      await idb.update('photos', p.id, (cur) => ({ ...cur, last_error: e.message, failed_at: Date.now() }));
      reportClientError('photo_upload', `${e.status} ${e.message}`);
    }
  }
}

async function sendOps() {
  for (let guard = 0; guard < 100; guard++) {
    const list = (await idb.all('outbox')).filter((o) => o.status === 'pending' || o.status === 'sending').sort((a, b) => a.created_at - b.created_at);
    if (!list.length) return;
    const siteId = list[0].site_id;
    const batch = list.filter((o) => o.site_id === siteId).slice(0, 10);
    // 사진이 먼저 올라가 있어야 한다
    for (const op of batch) {
      for (const pid of op.photo_ids || []) {
        const p = await idb.get('photos', pid);
        if (p && !p.uploaded) await uploadPhoto(p);
      }
    }
    const res = await POST(`/api/sites/${siteId}/ops`, {
      ops: batch.map((o) => ({ op_id: o.op_id, type: o.type, payload: o.payload, client_time: o.client_time })),
    }, { timeout: 60000 });
    let stop = false;
    for (const r of res.results) {
      const op = batch.find((o) => o.op_id === r.op_id);
      if (!op) continue;
      if (r.status === 'ok') {
        await idb.update('outbox', op.op_id, (cur) => ({ ...cur, status: 'done', done_at: Date.now(), result: r.result }));
      } else if (r.status === 'rejected') {
        await idb.update('outbox', op.op_id, (cur) => ({ ...cur, status: 'rejected', done_at: Date.now(), last_error: r.error, code: r.code }));
      } else if (r.status === 'need_photo') {
        // 서버에 사진이 없다면(예: 서버 복원) 다시 올린다
        for (const pid of r.missing || []) {
          await idb.update('photos', pid, (cur) => ({ ...cur, uploaded: false, thumb_uploaded: false }));
          const p = await idb.get('photos', pid);
          if (p) await uploadPhoto(p);
          else {
            await idb.update('outbox', op.op_id, (cur) => ({ ...cur, status: 'rejected', last_error: '사진이 폰에서도 사라져 보낼 수 없습니다.' }));
          }
        }
        await idb.update('outbox', op.op_id, (cur) => ({ ...cur, tries: (cur.tries || 0) + 1 }));
        stop = true;
        break;
      } else {
        await idb.update('outbox', op.op_id, (cur) => ({ ...cur, tries: (cur.tries || 0) + 1, last_error: r.error }));
        throw new Error(r.error || '서버가 잠시 받지 못했습니다.');
      }
    }
    window.dispatchEvent(new CustomEvent('dowon:synced', { detail: { siteId, results: res.results, version: res.version } }));
    if (!stop && res.results.length < batch.length) throw new Error('일부만 보냈습니다. 이어서 보냅니다.');
  }
}

// 보낸 지 오래된 기록과 사진 정리 (서버에 있는 것을 확인한 뒤에만)
export async function cleanup({ keepDays = 3 } = {}) {
  const cutoff = Date.now() - keepDays * 86400000;
  const out = await idb.all('outbox');
  const stillNeeded = new Set();
  for (const o of out) {
    if (o.status === 'pending' || o.status === 'sending' || o.status === 'rejected' || (o.done_at || 0) > cutoff) {
      (o.photo_ids || []).forEach((id) => stillNeeded.add(id));
    }
  }
  for (const o of out) if (o.status === 'done' && o.done_at < cutoff) await idb.del('outbox', o.op_id);
  const photos = await idb.scanMeta('photos');
  const candidates = photos.filter((p) => p.uploaded && !stillNeeded.has(p.id) && p.created_at < cutoff);
  // 서버에 정말 있는지 확인하고 지운다
  const bySite = new Map();
  for (const p of candidates) {
    if (!bySite.has(p.site_id)) bySite.set(p.site_id, []);
    bySite.get(p.site_id).push(p.id);
  }
  let removed = 0;
  for (const [siteId, ids] of bySite) {
    try {
      const r = await POST(`/api/sites/${siteId}/photos/check`, { ids });
      for (const id of r.have) { await idb.del('photos', id); removed++; }
      for (const id of ids.filter((x) => !r.have.includes(x))) {
        await idb.update('photos', id, (cur) => ({ ...cur, uploaded: false, thumb_uploaded: false }));
      }
    } catch { /* 연결 안 되면 다음에 */ }
  }
  return removed;
}

export async function markRejectedSeen(opId) {
  await idb.update('outbox', opId, (cur) => ({ ...cur, seen: true }));
  await refreshCounts();
}

export async function retryRejected(opId) {
  // 반영 안 된 동작을 새 번호로 다시 보낸다 (예: 출근 처리 후 다시)
  const o = await idb.get('outbox', opId);
  if (!o) return;
  await idb.update('outbox', opId, (cur) => ({ ...cur, seen: true, retried: true }));
  await enqueue(o.site_id, o.type, o.payload);
}

// 보관함 내용을 파일로 꺼내기 (서버에 끝내 못 보낼 때의 최후 수단)
export async function exportOutbox() {
  const out = await idb.all('outbox');
  const photos = await idb.all('photos');
  const toB64 = (b) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(b); });
  const me = (await idb.cacheGet('me').catch(() => null))?.v?.user || null;
  const data = {
    exported_at: new Date().toISOString(), app: 'DOWON 현장관리', user: me ? { id: me.id, name: me.name, phone: me.phone } : null, outbox: out,
    photos: await Promise.all(photos.map(async (p) => ({ ...p, blob: await toB64(asBlob(p.blob)), thumb: undefined }))),
  };
  return new Blob([JSON.stringify(data)], { type: 'application/json' });
}

window.addEventListener('online', () => { emit({ online: true }); backoff = 0; kick(300); });
window.addEventListener('offline', () => emit({ online: false }));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(500); });
setInterval(() => { if (state.pending > 0 && !state.sending) kick(0); }, 20000);

// 폰에서 난 오류를 서버 기록에 남긴다 (원인 찾기용, 사진·개인정보는 보내지 않음)
const reported = new Set();
export function reportClientError(where, message) {
  const key = `${where}|${message}`.slice(0, 200);
  if (reported.has(key) || reported.size > 30) return;
  reported.add(key);
  try {
    fetch('/api/client-log', { method: 'POST', headers: { 'x-dw': '1', 'content-type': 'application/json' }, body: JSON.stringify({ where, message: String(message).slice(0, 500), url: location.pathname, ua: navigator.userAgent.slice(0, 200) }), keepalive: true }).catch(() => {});
  } catch { /* 무시 */ }
}
