// 현장 자료 + 아직 안 보낸 동작을 겹쳐서 화면에 보여 준다
import { cachedGet, GET } from './api.js';
import { cacheGet, kvGet, kvSet } from './idb.js';
import { listOutbox } from './sync.js';

export const F = { BLOCK: 1, FIX: 2, ALLOWED: 4, REDONE: 8 };

const boots = new Map(); // siteId → { data, fromCache, at }
const subs = new Set();

export function onBoot(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
function emitBoot(siteId) {
  subs.forEach((fn) => fn(siteId));
}

export async function loadBoot(siteId, { force = false } = {}) {
  const cur = boots.get(siteId);
  if (cur && !force && Date.now() - cur.at < 15000 && !cur.fromCache) return cur;
  try {
    const r = await cachedGet(`boot:${siteId}`, `/api/sites/${siteId}/bootstrap`, { timeout: 15000 });
    boots.set(siteId, r);
    emitBoot(siteId);
    return r;
  } catch (e) {
    if (cur) return cur;
    throw e;
  }
}

export function getBoot(siteId) {
  return boots.get(siteId) || null;
}

export async function peekBoot(siteId) {
  const c = boots.get(siteId);
  if (c) return c;
  const cached = await cacheGet(`boot:${siteId}`).catch(() => null);
  if (cached) {
    const r = { data: cached.v, fromCache: true, at: cached.at };
    boots.set(siteId, r);
    return r;
  }
  return null;
}

// 서버 버전이 바뀌었는지 가볍게 확인
export async function checkVersion(siteId) {
  const cur = boots.get(siteId);
  try {
    const v = await GET(`/api/sites/${siteId}/version`, { timeout: 8000 });
    if (!cur || cur.fromCache || cur.data.version !== v.version) await loadBoot(siteId, { force: true });
    return true;
  } catch {
    return false;
  }
}

// 보낼 동작을 겹친 세대×소공정 상태 지도
export async function boardState(siteId) {
  const boot = boots.get(siteId) || (await peekBoot(siteId));
  if (!boot) return null;
  const d = boot.data;
  const map = new Map();
  for (const r of d.ups) {
    map.set(`${r[0]}|${r[1]}`, { unit_id: r[0], process_id: r[1], status: r[2], na: !!r[3], by: r[4], flags: r[5], photos: r[6], fixes: r[7], doneAt: r[8] || 0, confAt: r[9] || 0, pending: false });
  }
  const outbox = (await listOutbox(siteId)).filter((o) => o.status === 'pending' || o.status === 'sending' || (o.status === 'done' && o.done_at > boot.at));
  for (const o of outbox) applyOverlay(map, o, d.me.id);
  return { boot, map, outbox };
}

function applyOverlay(map, o, meId) {
  const p = o.payload;
  const touch = (u, pr, fn) => {
    const k = `${u}|${pr}`;
    const cur = map.get(k);
    if (!cur) return;
    const next = { ...cur };
    fn(next);
    if (o.status !== 'done') next.pending = true;
    map.set(k, next);
  };
  switch (o.type) {
    case 'complete': touch(p.unit_id, p.process_id, (x) => {
      if (x.status === 2) return;
      x.status = 1; x.by = p.worker_ids?.[0] || meId; x.doneAt = o.client_time;
      if (x.flags & F.FIX) x.flags = (x.flags & ~F.FIX) | F.REDONE;
      x.flags &= ~F.ALLOWED;
    }); break;
    case 'complete_cancel': touch(p.unit_id, p.process_id, (x) => { if (x.status === 1) { x.status = 0; x.by = ''; } }); break;
    case 'block': touch(p.unit_id, p.process_id, (x) => { x.flags |= F.BLOCK; }); break;
    case 'allow_work': break;
    case 'fix_request': touch(p.unit_id, p.process_id, (x) => { x.flags = (x.flags & ~F.REDONE) | F.FIX; }); break;
    case 'confirm': touch(p.unit_id, p.process_id, (x) => { if (x.status === 1) { x.status = 2; x.confAt = o.client_time; x.flags &= ~(F.REDONE | F.ALLOWED | F.BLOCK); } }); break;
    case 'confirm_bulk': for (const it of p.items || []) touch(p.unit_id, it.process_id, (x) => { if (x.status === 1) { x.status = 2; x.flags &= ~(F.REDONE | F.ALLOWED | F.BLOCK); } }); break;
    case 'confirm_cancel': touch(p.unit_id, p.process_id, (x) => { if (x.status === 2) x.status = 1; }); break;
    default: break;
  }
}

// 마지막으로 본 동/소공정 기억
export async function rememberBoard(siteId, v) {
  await kvSet(`board:${siteId}`, v).catch(() => {});
}
export async function recallBoard(siteId) {
  return (await kvGet(`board:${siteId}`).catch(() => null)) || {};
}

export function unitLabel(u) {
  return u ? `${u[1]}-${u[2]}` : '';
}

export function unitsById(boot) {
  const m = new Map();
  for (const u of boot.data.units) m.set(u[0], u);
  return m;
}
