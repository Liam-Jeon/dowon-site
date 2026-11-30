// 업무 로직: 모든 변경은 여기서만 일어나며 기록(events)을 남긴다.
import {
  AppError, bad, forbidden, notFound, conflict,
  uid, sha256, kstDate, addDays, distanceM, round1, parseUnitQuery, josa,
} from './util.js';

export const EVENT_LABEL = {
  complete: '완료',
  complete_cancel: '완료 취소',
  block: '작업불가',
  allow_work: '작업 가능',
  fix_request: '보완 요청',
  confirm: '확정',
  confirm_cancel: '확정 취소',
  memo: '메모',
  wo_create: '작업지시',
  wo_ack: '지시 확인',
  wo_complete: '지시 완료',
  wo_block: '지시 작업불가',
  wo_confirm_done: '완료 확인',
  wo_fix_request: '지시 보완 요청',
  wo_cancel: '지시 취소',
  checkin: '출근',
  attendance_decide: '출근 처리',
  notice_create: '공지',
  notice_ack: '공지 확인',
  notice_close: '공지 내림',
  site_location: '현장 위치 등록',
  na_set: '해당 없음 지정',
  unit_exclude: '세대 제외',
  settings: '설정 변경',
  op_rejected: '반영 안 된 기록',
  directive_create: '전달사항',
  directive_ack: '전달사항 확인',
};

const CLIENT_TIME_MAX_AGE = 14 * 24 * 3600 * 1000;

// ───────────────────────── 기본 조회 도우미 ─────────────────────────

export function getSite(db, siteId) {
  const s = db.get('SELECT * FROM sites WHERE id=?', siteId);
  if (!s) throw notFound('현장을 찾을 수 없습니다.');
  return s;
}

// 사용자의 현장 권한: 'master' | 'manager' | 'worker' | null
export function roleOf(db, site, userId) {
  if (!userId) return null;
  if (site.owner_id === userId) return 'master';
  const m = db.get("SELECT role FROM members WHERE site_id=? AND user_id=? AND status='active'", site.id, userId);
  return m ? m.role : null;
}

export function memberOf(db, siteId, userId) {
  return db.get("SELECT * FROM members WHERE site_id=? AND user_id=? AND status='active'", siteId, userId);
}

function processesOf(db, siteId) {
  return db.all('SELECT * FROM processes WHERE site_id=? ORDER BY ord', siteId);
}

function getUnit(db, siteId, unitId) {
  const u = db.get('SELECT * FROM units WHERE id=? AND site_id=?', unitId, siteId);
  if (!u) throw bad('세대를 찾을 수 없습니다.', 'no_unit');
  return u;
}

function getProcess(db, siteId, processId) {
  const p = db.get('SELECT * FROM processes WHERE id=? AND site_id=?', processId, siteId);
  if (!p) throw bad('소공정을 찾을 수 없습니다.', 'no_process');
  return p;
}

function getUps(db, unitId, processId) {
  return db.get('SELECT * FROM ups WHERE unit_id=? AND process_id=?', unitId, processId);
}

export function userName(db, userId) {
  if (!userId) return '';
  const u = db.get('SELECT name FROM users WHERE id=?', userId);
  return u ? u.name : '(알 수 없음)';
}

export function unitLabel(u) {
  return u ? `${u.dong}-${u.ho}` : '동호수 미지정';
}

// ───────────────────────── 기록(이벤트) ─────────────────────────

export function appendEvent(db, ev, photos = []) {
  const prev = db.get('SELECT hash FROM events ORDER BY id DESC LIMIT 1')?.hash || 'GENESIS';
  const createdAt = ev.created_at ?? Date.now();
  const payload = JSON.stringify(ev.payload || {});
  const plist = [];
  const seen = new Set();
  for (const p of photos) {
    const id = String(typeof p === 'string' ? p : p.id);
    if (seen.has(id)) continue;
    seen.add(id);
    plist.push({ id, kind: typeof p === 'string' ? 'work' : (p.kind || 'work') });
  }
  const hash = sha256(prev + '|' + eventCore({ ...ev, payload, created_at: createdAt }, plist.map((p) => p.id)));
  const r = db.run(
    `INSERT INTO events(site_id,type,actor_id,unit_id,process_id,workorder_id,ref_id,payload,created_at,client_time,op_id,source,prev_hash,hash)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ev.site_id, ev.type, ev.actor_id || null, ev.unit_id || null, ev.process_id || null,
    ev.workorder_id || null, ev.ref_id || null, payload, createdAt, ev.client_time || null,
    ev.op_id || null, ev.source || null, prev, hash,
  );
  const eventId = Number(r.lastInsertRowid);
  for (const p of plist) db.run('INSERT INTO event_photos(event_id,photo_id,kind) VALUES(?,?,?)', eventId, p.id, p.kind);
  db.run('UPDATE sites SET version=version+1 WHERE id=?', ev.site_id);
  return eventId;
}

function eventCore(e, photoIds) {
  return [e.site_id, e.type, e.actor_id || '', e.unit_id || '', e.process_id || '',
    e.workorder_id || '', e.ref_id || '', e.payload, e.created_at, e.client_time || '', e.op_id || '',
    [...photoIds].sort().join(',')].join('|');
}

// 기록 사슬 검사: 누가 DB 를 직접 고쳤는지 확인
export function verifyChain(db) {
  let prev = 'GENESIS';
  let count = 0;
  const bads = [];
  const photoMap = new Map();
  for (const r of db.all('SELECT event_id, photo_id FROM event_photos ORDER BY event_id')) {
    if (!photoMap.has(r.event_id)) photoMap.set(r.event_id, []);
    photoMap.get(r.event_id).push(r.photo_id);
  }
  for (const e of db.raw.prepare('SELECT * FROM events ORDER BY id').iterate()) {
    count++;
    const want = sha256(prev + '|' + eventCore(e, photoMap.get(e.id) || []));
    if (e.prev_hash !== prev || e.hash !== want) bads.push(e.id);
    prev = e.hash;
  }
  return { count, broken: bads.length, brokenIds: bads.slice(0, 50) };
}

// ───────────────────────── 권한 ─────────────────────────

const WORKER_OPS = new Set(['checkin', 'complete', 'complete_cancel', 'block', 'wo_ack', 'wo_complete', 'wo_block', 'notice_ack']);
const MANAGER_OPS = new Set([
  ...WORKER_OPS, 'confirm', 'confirm_bulk', 'confirm_cancel', 'fix_request', 'allow_work', 'memo',
  'wo_create', 'wo_confirm_done', 'wo_fix_request', 'wo_cancel', 'attendance_decide',
  'notice_create', 'notice_close', 'site_location',
]);
// 마스터는 현장 작업(출근·완료·작업불가)은 하지 않는다
const MASTER_OPS = new Set([...[...MANAGER_OPS].filter((t) => !WORKER_OPS.has(t) || t === 'notice_ack'), 'directive_create']);
// 관리자(본사): 현장소장에게 전달사항, 공지. 현장 처리(확정·작업지시 등)는 하지 않는다
const ADMIN_OPS = new Set(['directive_create', 'notice_create', 'notice_close', 'notice_ack']);
MANAGER_OPS.add('directive_ack');

// ── 공정 순서 (예: 양중 → 설치 → 보양) ──
// 앞 공정이 끝나야(설정에 따라 완료 또는 확정) 다음 공정을 완료로 올릴 수 있다. 해당 없음·사용 안 함 공정은 건너뛴다.
export function seqPrevBlocking(db, site, unitId, proc) {
  const mode = site.seq_order || 'complete';
  if (mode === 'off') return null;
  const need = mode === 'confirm' ? 2 : 1;
  return db.get(`SELECT p.name, u.status FROM processes p JOIN ups u ON u.process_id=p.id AND u.unit_id=?
                 WHERE p.site_id=? AND p.enabled=1 AND p.ord < ? AND u.na=0 AND u.status < ? ORDER BY p.ord LIMIT 1`, unitId, site.id, proc.ord, need) || null;
}
function seqCheckBefore(db, site, unit, proc) {
  const b = seqPrevBlocking(db, site, unit.id, proc);
  if (!b) return;
  const mode = site.seq_order || 'complete';
  throw conflict(`${unitLabel(unit)} ${josa(b.name, '이', '가')} 아직 ${mode === 'confirm' ? '확정되지' : '완료되지'} 않아 ${josa(proc.name, '을', '를')} 완료로 올릴 수 없습니다. 공정 순서대로 진행해 주세요.`, 'seq_order');
}
function seqCheckAfter(db, site, unit, proc) {
  if ((site.seq_order || 'complete') === 'off') return;
  const later = db.get(`SELECT p.name FROM processes p JOIN ups u ON u.process_id=p.id AND u.unit_id=?
                        WHERE p.site_id=? AND p.enabled=1 AND p.ord > ? AND u.na=0 AND u.status >= 1 ORDER BY p.ord LIMIT 1`, unit.id, site.id, proc.ord);
  if (later) throw conflict(`다음 공정 ${josa(later.name, '이', '가')} 이미 완료되어 있어 ${proc.name} 완료를 취소할 수 없습니다. ${later.name} 완료부터 취소해 주세요.`, 'seq_order');
}

export function canDo(role, type) {
  if (role === 'master') return MASTER_OPS.has(type);
  if (role === 'admin') return ADMIN_OPS.has(type);
  if (role === 'manager') return MANAGER_OPS.has(type);
  if (role === 'worker') return WORKER_OPS.has(type);
  return false;
}

// ───────────────────────── 동작 처리 ─────────────────────────

// ctx: { db, site, user, role, now, clientTime, opId, source }
export function applyOp(ctx, type, payload) {
  const h = HANDLERS[type];
  if (!h) throw bad(`알 수 없는 동작: ${type}`, 'unknown_op');
  if (!canDo(ctx.role, type)) throw forbidden('이 동작을 할 권한이 없습니다.');
  return h(ctx, payload || {});
}

function evBase(ctx, type, extra) {
  return {
    site_id: ctx.site.id, type, actor_id: ctx.user.id, client_time: ctx.clientTime,
    op_id: ctx.opId, source: ctx.source, ...extra,
  };
}

// 폰에서 누른 시각(오프라인이면 과거일 수 있음)의 한국 날짜
function actionDate(ctx) {
  return kstDate(ctx.clientTime || ctx.now);
}

function requireAttendance(ctx) {
  if (!ctx.site.require_attendance) return;
  const date = actionDate(ctx);
  const a = ctx.db.get('SELECT status FROM attendance WHERE site_id=? AND user_id=? AND date=?', ctx.site.id, ctx.user.id, date);
  if (!a) throw conflict('출근을 먼저 눌러 주세요.', 'need_checkin');
  if (a.status === 'rejected') throw conflict('출근 신청이 반려되어 올릴 수 없습니다. 현장소장에게 문의하세요.', 'checkin_rejected');
}

function checkPhotos(ctx, ids, { min = 0 } = {}) {
  const list = Array.isArray(ids) ? [...new Set(ids.filter(Boolean).map(String))] : [];
  if (list.length < min) throw bad(min === 1 ? '사진을 먼저 찍어 주세요.' : `사진을 ${min}장 이상 찍어 주세요.`, 'need_photo_count');
  const missing = [];
  for (const id of list) {
    const p = ctx.db.get('SELECT id, site_id FROM photos WHERE id=?', id);
    if (!p) missing.push(id);
    else if (p.site_id !== ctx.site.id) throw bad('다른 현장의 사진입니다.', 'photo_site');
  }
  if (missing.length) {
    const e = new AppError(409, '사진이 아직 올라가지 않았습니다.', 'photo_missing');
    e.missing = missing;
    throw e;
  }
  return list;
}

function workerMayDoProcess(ctx, processId) {
  if (ctx.role !== 'worker') return;
  const m = memberOf(ctx.db, ctx.site.id, ctx.user.id);
  const ids = JSON.parse(m?.process_ids || '[]');
  // 작업자는 지정된 담당 공정만 (지정이 없으면 아무 공정도 못 함)
  if (!ids.length) throw forbidden('아직 담당 공정이 지정되지 않았습니다. 현장소장에게 담당(예: 양중·설치) 지정을 요청하세요.', 'no_process');
  if (!ids.includes(processId)) throw forbidden('담당 공정이 아닙니다. 현장소장에게 담당 지정을 요청하세요.', 'not_my_process');
}

function dueFrom(ctx, due) {
  const base = actionDate(ctx);
  if (!due || due === 'none') return null;
  if (due === 'today') return base;
  if (due === 'tomorrow') return addDays(base, 1);
  if (due === '3days') return addDays(base, 3);
  if (/^\d{4}-\d{2}-\d{2}$/.test(due)) return due;
  throw bad('기한 형식이 올바르지 않습니다.');
}

function text(s, max = 500) {
  return String(s ?? '').trim().slice(0, max);
}

function siteMemberIds(db, siteId) {
  return new Set(db.all("SELECT user_id FROM members WHERE site_id=? AND status='active'", siteId).map((r) => r.user_id));
}

function unitPrice(db, siteId, userId, process) {
  const m = db.get('SELECT id FROM members WHERE site_id=? AND user_id=?', siteId, userId);
  if (m) {
    const mp = db.get('SELECT price FROM member_prices WHERE member_id=? AND process_id=?', m.id, process.id);
    if (mp) return mp.price;
  }
  return process.base_price ?? null;
}

function unitQty(db, unitId, processId) {
  const q = db.get('SELECT qty FROM quantities WHERE unit_id=? AND process_id=?', unitId, processId);
  return q ? q.qty : null;
}

const HANDLERS = {
  // ── 출근 ──
  checkin(ctx, p) {
    const { db, site, user } = ctx;
    const date = actionDate(ctx);
    const cur = db.get('SELECT * FROM attendance WHERE site_id=? AND user_id=? AND date=?', site.id, user.id, date);
    if (cur && cur.status !== 'rejected') return { attendance: cur };
    const lat = Number.isFinite(+p.lat) && p.lat !== null ? +p.lat : null;
    const lng = Number.isFinite(+p.lng) && p.lng !== null ? +p.lng : null;
    const acc = Number.isFinite(+p.accuracy) ? +p.accuracy : null;
    let dist = null;
    let status = 'pending';
    if (lat !== null && lng !== null && site.lat !== null && site.lng !== null) {
      dist = Math.round(distanceM(lat, lng, site.lat, site.lng));
      const slack = Math.min(acc ?? 0, 100); // GPS 오차를 100m 까지 봐준다
      if (dist - slack <= site.radius_m) status = 'approved';
    }
    const at = ctx.clientTime || ctx.now;
    if (cur) {
      db.run('UPDATE attendance SET at=?,lat=?,lng=?,accuracy=?,distance_m=?,status=?,auto=?,decided_by=NULL,decided_at=NULL,note=? WHERE id=?',
        at, lat, lng, acc, dist, status, status === 'approved' ? 1 : 0, text(p.note, 200) || null, cur.id);
    } else {
      db.run('INSERT INTO attendance(id,site_id,user_id,date,at,lat,lng,accuracy,distance_m,status,auto,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        uid('at_'), site.id, user.id, date, at, lat, lng, acc, dist, status, status === 'approved' ? 1 : 0, text(p.note, 200) || null);
    }
    appendEvent(db, evBase(ctx, 'checkin', { payload: { date, status, distance_m: dist, lat, lng, accuracy: acc } }));
    return { attendance: db.get('SELECT * FROM attendance WHERE site_id=? AND user_id=? AND date=?', site.id, user.id, date) };
  },

  attendance_decide(ctx, p) {
    const { db, site } = ctx;
    const a = db.get('SELECT * FROM attendance WHERE id=? AND site_id=?', p.attendance_id, site.id);
    if (!a) throw bad('출근 신청을 찾을 수 없습니다.');
    if (a.status !== 'pending') return { attendance: a, note: '이미 처리된 신청입니다.' };
    const status = p.approve ? 'approved' : 'rejected';
    db.run('UPDATE attendance SET status=?, decided_by=?, decided_at=?, note=COALESCE(?,note) WHERE id=?',
      status, ctx.user.id, ctx.now, text(p.note, 200) || null, a.id);
    appendEvent(db, evBase(ctx, 'attendance_decide', { ref_id: a.id, payload: { user_id: a.user_id, date: a.date, status, note: text(p.note, 200) } }));
    return { attendance: db.get('SELECT * FROM attendance WHERE id=?', a.id) };
  },

  // ── 세대 작업 완료 ──
  complete(ctx, p) {
    const { db, site, user } = ctx;
    // 현장소장이 작업자 대신 완료를 올릴 때: 작업한 사람(worker_ids)이 완료자, 현장소장은 배분에서 빠진다
    const members0 = siteMemberIds(db, site.id);
    const onBehalf = ctx.role === 'manager' && Array.isArray(p.worker_ids)
      ? [...new Set(p.worker_ids.map(String))].filter((id) => id !== user.id && members0.has(id)) : [];
    if (ctx.role === 'manager' && Array.isArray(p.worker_ids) && !onBehalf.length) throw bad('작업한 사람을 골라 주세요.');
    if (!onBehalf.length) requireAttendance(ctx);
    const unit = getUnit(db, site.id, p.unit_id);
    const proc = getProcess(db, site.id, p.process_id);
    if (unit.excluded) throw conflict('제외된 세대입니다.', 'excluded');
    if (!proc.enabled) throw conflict('사용하지 않는 소공정입니다.');
    workerMayDoProcess(ctx, proc.id);
    const ups = getUps(db, unit.id, proc.id);
    if (ups.na) throw conflict('해당 없음으로 지정된 소공정입니다.', 'na');
    if (ups.status === 2) throw conflict(`${unitLabel(unit)} ${josa(proc.name, '은', '는')} 이미 확정되었습니다.`, 'already_confirmed');
    const openFix = db.get("SELECT * FROM fixes WHERE unit_id=? AND process_id=? AND status='open' ORDER BY requested_at DESC LIMIT 1", unit.id, proc.id);
    if (ups.status === 1 && !openFix) {
      if (ups.completed_by === (onBehalf[0] || user.id)) return { duplicate: true, note: '이미 완료로 올라가 있습니다.' };
      throw conflict(`${unitLabel(unit)} ${josa(proc.name, '은', '는')} ${userName(db, ups.completed_by)} 님이 이미 완료로 올렸습니다.`, 'already_completed');
    }
    if (ups.status === 0) seqCheckBefore(db, site, unit, proc);
    const photos = checkPhotos(ctx, p.photo_ids, { min: Math.max(1, proc.min_photos) });
    const members = siteMemberIds(db, site.id);
    const completer = onBehalf[0] || user.id;
    const coworkers = onBehalf.length ? onBehalf.slice(1)
      : [...new Set((p.coworkers || []).map(String))].filter((id) => id !== user.id && members.has(id));
    const shots = p.shots && typeof p.shots === 'object' ? p.shots : {};
    const evId = appendEvent(db, evBase(ctx, 'complete', {
      unit_id: unit.id, process_id: proc.id,
      payload: { coworkers, shots, redo_fix_id: openFix?.id || null, photo_count: photos.length, ...(onBehalf.length ? { on_behalf: onBehalf, entered_by: user.id } : {}) },
    }), photos);
    if (openFix) db.run("UPDATE fixes SET status='redone', redone_at=? WHERE id=?", ctx.now, openFix.id);
    // 작업 가능으로 열려 있던 것은 다시 완료했으므로 닫는다
    db.run("UPDATE blocks SET status='done', done_at=? WHERE unit_id=? AND process_id=? AND status='allowed'", ctx.now, unit.id, proc.id);
    db.run(`UPDATE ups SET status=1, completed_by=?, coworkers=?, completed_at=?, complete_event_id=?, photo_count=?, updated_at=?
            WHERE unit_id=? AND process_id=?`,
    completer, JSON.stringify(coworkers), ctx.clientTime || ctx.now, evId, photos.length, ctx.now, unit.id, proc.id);
    return { event_id: evId, redo: !!openFix, completed_by: completer };
  },

  complete_cancel(ctx, p) {
    const { db, site, user } = ctx;
    const unit = getUnit(db, site.id, p.unit_id);
    const proc = getProcess(db, site.id, p.process_id);
    const ups = getUps(db, unit.id, proc.id);
    if (ups.status === 2) throw conflict('이미 확정되어 완료를 취소할 수 없습니다. 현장소장에게 확정 취소를 요청하세요.', 'already_confirmed');
    if (ups.status !== 1) return { duplicate: true, note: '완료 상태가 아닙니다.' };
    if (ups.completed_by !== user.id && ctx.role !== 'manager') throw forbidden('본인이 올린 완료만 취소할 수 있습니다.');
    const hasRedone = db.get("SELECT id FROM fixes WHERE unit_id=? AND process_id=? AND status='redone' LIMIT 1", unit.id, proc.id);
    if (!hasRedone) seqCheckAfter(db, site, unit, proc);
    appendEvent(db, evBase(ctx, 'complete_cancel', {
      unit_id: unit.id, process_id: proc.id, ref_id: String(ups.complete_event_id || ''),
      payload: { reason: text(p.reason, 200) },
    }));
    const redone = db.get("SELECT id FROM fixes WHERE unit_id=? AND process_id=? AND status='redone' ORDER BY redone_at DESC LIMIT 1", unit.id, proc.id);
    if (redone) {
      // 보완 완료를 취소 → 보완 요청이 다시 열리고 상태는 완료(검수 대기)로 남는다 (원래 완료는 유지)
      db.run("UPDATE fixes SET status='open', redone_at=NULL WHERE id=?", redone.id);
      const prev = db.get("SELECT id, actor_id, client_time, created_at, payload FROM events WHERE unit_id=? AND process_id=? AND type='complete' AND id<? ORDER BY id DESC LIMIT 1",
        unit.id, proc.id, ups.complete_event_id || 1e18);
      if (prev) {
        const pc = db.get('SELECT COUNT(*) n FROM event_photos WHERE event_id=?', prev.id).n;
        db.run('UPDATE ups SET completed_by=?, coworkers=?, completed_at=?, complete_event_id=?, photo_count=?, updated_at=? WHERE unit_id=? AND process_id=?',
          prev.actor_id, JSON.stringify(JSON.parse(prev.payload).coworkers || []), prev.client_time || prev.created_at, prev.id, pc, ctx.now, unit.id, proc.id);
        return { reverted_to_previous: true };
      }
    }
    db.run('UPDATE ups SET status=0, completed_by=NULL, coworkers=NULL, completed_at=NULL, complete_event_id=NULL, photo_count=0, updated_at=? WHERE unit_id=? AND process_id=?',
      ctx.now, unit.id, proc.id);
    return {};
  },

  // ── 작업불가 ──
  block(ctx, p) {
    const { db, site, user } = ctx;
    requireAttendance(ctx);
    const unit = getUnit(db, site.id, p.unit_id);
    const proc = getProcess(db, site.id, p.process_id);
    workerMayDoProcess(ctx, proc.id);
    const ups = getUps(db, unit.id, proc.id);
    if (ups.status === 2) throw conflict('이미 확정된 소공정입니다.', 'already_confirmed');
    const reason = text(p.reason, 50);
    if (!reason) throw bad('사유를 골라 주세요.');
    const photos = checkPhotos(ctx, p.photo_ids);
    const id = uid('bk_');
    db.run('INSERT INTO blocks(id,site_id,unit_id,process_id,reason,memo,reported_by,reported_at) VALUES(?,?,?,?,?,?,?,?)',
      id, site.id, unit.id, proc.id, reason, text(p.memo, 300) || null, user.id, ctx.clientTime || ctx.now);
    const evId = appendEvent(db, evBase(ctx, 'block', {
      unit_id: unit.id, process_id: proc.id, ref_id: id, payload: { reason, memo: text(p.memo, 300) },
    }), photos);
    return { block_id: id, event_id: evId };
  },

  allow_work(ctx, p) {
    const { db, site } = ctx;
    const b = db.get('SELECT * FROM blocks WHERE id=? AND site_id=?', p.block_id, site.id);
    if (!b) throw bad('작업불가 신고를 찾을 수 없습니다.');
    if (b.status !== 'open') return { duplicate: true, note: '이미 처리된 작업불가입니다.' };
    const memo = text(p.memo, 300);
    if (!memo) throw bad('협의 내용을 한 줄 적어 주세요.');
    db.run("UPDATE blocks SET status='allowed', allowed_by=?, allowed_at=?, allow_memo=? WHERE id=?", ctx.user.id, ctx.now, memo, b.id);
    appendEvent(db, evBase(ctx, 'allow_work', {
      unit_id: b.unit_id, process_id: b.process_id, workorder_id: b.workorder_id, ref_id: b.id,
      payload: { memo, reporter_id: b.reported_by, reason: b.reason },
    }));
    if (b.workorder_id) {
      // 지시의 작업불가가 풀리면 지시는 다시 진행 중
      db.run("UPDATE workorders SET status='open' WHERE id=? AND status NOT IN ('done','cancelled')", b.workorder_id);
    }
    return {};
  },

  // ── 보완 요청 ──
  fix_request(ctx, p) {
    const { db, site } = ctx;
    const unit = getUnit(db, site.id, p.unit_id);
    const proc = getProcess(db, site.id, p.process_id);
    const ups = getUps(db, unit.id, proc.id);
    if (ups.status !== 1) throw conflict(ups.status === 2 ? '이미 확정되었습니다. 확정 취소 후 보완 요청하세요.' : '완료가 올라온 소공정에만 보완 요청할 수 있습니다.', 'bad_state');
    const content = text(p.content, 500);
    if (!content) throw bad('보완 내용을 적어 주세요.');
    const open = db.get("SELECT id FROM fixes WHERE unit_id=? AND process_id=? AND status='open'", unit.id, proc.id);
    if (open) throw conflict('이미 열린 보완 요청이 있습니다.', 'fix_open');
    db.run("UPDATE fixes SET status='closed', closed_at=? WHERE unit_id=? AND process_id=? AND status='redone'", ctx.now, unit.id, proc.id);
    const id = uid('fx_');
    const due = dueFrom(ctx, p.due);
    db.run('INSERT INTO fixes(id,site_id,unit_id,process_id,target_user,content,due_date,requested_by,requested_at) VALUES(?,?,?,?,?,?,?,?,?)',
      id, site.id, unit.id, proc.id, ups.completed_by, content, due, ctx.user.id, ctx.now);
    db.run('UPDATE ups SET fix_count=fix_count+1, updated_at=? WHERE unit_id=? AND process_id=?', ctx.now, unit.id, proc.id);
    const photos = checkPhotos(ctx, p.photo_ids);
    appendEvent(db, evBase(ctx, 'fix_request', {
      unit_id: unit.id, process_id: proc.id, ref_id: id,
      payload: { content, due_date: due, worker_id: ups.completed_by },
    }), photos.map((id2) => ({ id: id2, kind: 'review' })));
    return { fix_id: id };
  },

  // ── 확정 ──
  confirm(ctx, p) {
    return confirmOne(ctx, p.unit_id, p.process_id, p.shares, p.review_photo_ids, p.via_web);
  },

  confirm_bulk(ctx, p) {
    const items = Array.isArray(p.items) ? p.items : [];
    if (!items.length) throw bad('확정할 소공정을 골라 주세요.');
    // 하나라도 실패하면 트랜잭션 전체가 롤백된다
    const results = items.map((it) => confirmOne(ctx, p.unit_id, it.process_id, it.shares, p.review_photo_ids, p.via_web));
    return { confirmed: results.length, results };
  },

  confirm_cancel(ctx, p) {
    const { db, site } = ctx;
    const unit = getUnit(db, site.id, p.unit_id);
    const proc = getProcess(db, site.id, p.process_id);
    const ups = getUps(db, unit.id, proc.id);
    if (ups.status !== 2) return { duplicate: true, note: '확정 상태가 아닙니다.' };
    const reason = text(p.reason, 300);
    if (!reason) throw bad('확정 취소 사유를 적어 주세요.');
    const c = db.get('SELECT * FROM confirmations WHERE id=?', ups.confirmation_id);
    db.run('UPDATE confirmations SET cancelled_at=?, cancelled_by=?, cancel_reason=? WHERE id=?', ctx.now, ctx.user.id, reason, c.id);
    db.run('UPDATE ups SET status=1, confirmed_at=NULL, confirmation_id=NULL, updated_at=? WHERE unit_id=? AND process_id=?', ctx.now, unit.id, proc.id);
    appendEvent(db, evBase(ctx, 'confirm_cancel', {
      unit_id: unit.id, process_id: proc.id, ref_id: c.id,
      payload: { reason, confirmed_date: c.confirmed_date, worker_id: ups.completed_by },
    }));
    return {};
  },

  memo(ctx, p) {
    const { db, site } = ctx;
    const unit = p.unit_id ? getUnit(db, site.id, p.unit_id) : null;
    const proc = p.process_id ? getProcess(db, site.id, p.process_id) : null;
    const t = text(p.text, 500);
    if (!t) throw bad('메모 내용을 적어 주세요.');
    const photos = checkPhotos(ctx, p.photo_ids);
    appendEvent(db, evBase(ctx, 'memo', { unit_id: unit?.id, process_id: proc?.id, payload: { text: t } }), photos);
    return {};
  },

  // ── 작업지시 ──
  wo_create(ctx, p) {
    const { db, site } = ctx;
    const content = text(p.content, 500);
    if (!content) throw bad('지시 내용을 적어 주세요.');
    let unit = null;
    if (p.unit_id) unit = getUnit(db, site.id, p.unit_id);
    else if (p.unit_query && String(p.unit_query).trim()) {
      unit = findUnitByQuery(db, site.id, p.unit_query);
      if (!unit) throw bad(`동호수 '${p.unit_query}'를 찾을 수 없습니다.`);
    }
    const proc = p.process_id ? getProcess(db, site.id, p.process_id) : null;
    const due = dueFrom(ctx, p.due);
    let assignees;
    let all = 0;
    if (!p.assignee || p.assignee === 'all') {
      all = 1;
      assignees = db.all("SELECT user_id FROM members WHERE site_id=? AND status='active' AND role='worker'", site.id).map((r) => r.user_id);
      if (!assignees.length) throw bad('지시를 받을 작업자가 없습니다.');
    } else {
      if (!siteMemberIds(db, site.id).has(String(p.assignee))) throw bad('담당자를 찾을 수 없습니다.');
      assignees = [String(p.assignee)];
    }
    const id = p.id && /^wo_[A-Za-z0-9]{6,40}$/.test(p.id) ? p.id : uid('wo_');
    if (db.get('SELECT id FROM workorders WHERE id=?', id)) return { workorder_id: id, duplicate: true };
    const photos = checkPhotos(ctx, p.photo_ids);
    db.run('INSERT INTO workorders(id,site_id,unit_id,process_id,content,due_date,assign_all,urgent,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      id, site.id, unit?.id || null, proc?.id || null, content, due, all, p.urgent ? 1 : 0, ctx.user.id, ctx.now);
    for (const a of assignees) db.run('INSERT INTO workorder_assignees(workorder_id,user_id) VALUES(?,?)', id, a);
    appendEvent(db, evBase(ctx, 'wo_create', {
      unit_id: unit?.id, process_id: proc?.id, workorder_id: id,
      payload: { content, due_date: due, assign_all: all, assignees, urgent: !!p.urgent },
    }), photos);
    return { workorder_id: id };
  },

  wo_ack(ctx, p) {
    const { db } = ctx;
    const a = woAssignee(ctx, p.workorder_id);
    if (a.acked_at) return { duplicate: true };
    db.run('UPDATE workorder_assignees SET acked_at=? WHERE workorder_id=? AND user_id=?', ctx.clientTime || ctx.now, p.workorder_id, ctx.user.id);
    appendEvent(db, evBase(ctx, 'wo_ack', { workorder_id: p.workorder_id, unit_id: a.wo.unit_id }));
    return {};
  },

  wo_complete(ctx, p) {
    const { db } = ctx;
    requireAttendance(ctx);
    const a = woAssignee(ctx, p.workorder_id);
    const wo = a.wo;
    if (wo.status === 'done' || wo.status === 'cancelled') throw conflict(wo.status === 'done' ? '이미 완료 확인된 지시입니다.' : '취소된 지시입니다.', 'wo_closed');
    const openFix = db.get("SELECT id FROM fixes WHERE workorder_id=? AND status='open' AND (target_user=? OR target_user IS NULL)", wo.id, ctx.user.id);
    if (a.completed_at && !openFix) return { duplicate: true, note: '이미 완료를 올렸습니다.' };
    const photos = checkPhotos(ctx, p.photo_ids, { min: 1 });
    const evId = appendEvent(db, evBase(ctx, 'wo_complete', {
      workorder_id: wo.id, unit_id: wo.unit_id, process_id: wo.process_id,
      payload: { redo_fix_id: openFix?.id || null, memo: text(p.memo, 300) },
    }), photos);
    db.run('UPDATE workorder_assignees SET completed_at=?, complete_event_id=?, acked_at=COALESCE(acked_at,?) WHERE workorder_id=? AND user_id=?',
      ctx.clientTime || ctx.now, evId, ctx.clientTime || ctx.now, wo.id, ctx.user.id);
    if (openFix) db.run("UPDATE fixes SET status='redone', redone_at=? WHERE id=?", ctx.now, openFix.id);
    db.run("UPDATE blocks SET status='done', done_at=? WHERE workorder_id=? AND reported_by=? AND status='allowed'", ctx.now, wo.id, ctx.user.id);
    const left = db.get('SELECT COUNT(*) n FROM workorder_assignees WHERE workorder_id=? AND completed_at IS NULL', wo.id).n;
    if (left === 0) db.run("UPDATE workorders SET status='review' WHERE id=?", wo.id);
    return { event_id: evId, all_done: left === 0 };
  },

  wo_block(ctx, p) {
    const { db, site } = ctx;
    requireAttendance(ctx);
    const a = woAssignee(ctx, p.workorder_id);
    const reason = text(p.reason, 50);
    if (!reason) throw bad('사유를 골라 주세요.');
    const photos = checkPhotos(ctx, p.photo_ids);
    const id = uid('bk_');
    db.run('INSERT INTO blocks(id,site_id,unit_id,process_id,workorder_id,reason,memo,reported_by,reported_at) VALUES(?,?,?,?,?,?,?,?,?)',
      id, site.id, a.wo.unit_id, a.wo.process_id, a.wo.id, reason, text(p.memo, 300) || null, ctx.user.id, ctx.clientTime || ctx.now);
    appendEvent(db, evBase(ctx, 'wo_block', {
      workorder_id: a.wo.id, unit_id: a.wo.unit_id, process_id: a.wo.process_id, ref_id: id,
      payload: { reason, memo: text(p.memo, 300) },
    }), photos);
    return { block_id: id };
  },

  wo_confirm_done(ctx, p) {
    const { db } = ctx;
    const wo = getWo(ctx, p.workorder_id);
    if (wo.status === 'done') return { duplicate: true };
    const doneN = db.get('SELECT COUNT(*) n FROM workorder_assignees WHERE workorder_id=? AND completed_at IS NOT NULL', wo.id).n;
    // 「모두에게」 지시를 한 사람이 해냈으면 나머지는 빼고 끝낼 수 있다
    const partial = !!p.partial && wo.status === 'open' && doneN > 0;
    if (wo.status !== 'review' && !partial) throw conflict(doneN ? '아직 완료를 안 올린 담당자가 있습니다. 「나머지 빼고 완료 확인」을 쓰세요.' : '담당자 완료가 올라와야 완료 확인할 수 있습니다.', 'wo_not_ready');
    const skipped = partial ? db.all('SELECT user_id FROM workorder_assignees WHERE workorder_id=? AND completed_at IS NULL', wo.id).map((r) => r.user_id) : [];
    db.run("UPDATE workorders SET status='done', done_at=?, done_by=? WHERE id=?", ctx.now, ctx.user.id, wo.id);
    if (skipped.length) db.run("UPDATE blocks SET status='done', done_at=? WHERE workorder_id=? AND status IN ('open','allowed')", ctx.now, wo.id);
    db.run("UPDATE fixes SET status='closed', closed_at=? WHERE workorder_id=? AND status='redone'", ctx.now, wo.id);
    appendEvent(db, evBase(ctx, 'wo_confirm_done', { workorder_id: wo.id, unit_id: wo.unit_id, process_id: wo.process_id, payload: skipped.length ? { partial: true, skipped } : {} }));
    return {};
  },

  wo_fix_request(ctx, p) {
    const { db, site } = ctx;
    const wo = getWo(ctx, p.workorder_id);
    if (wo.status !== 'review' && wo.status !== 'open') throw conflict('진행 중인 지시에만 보완 요청할 수 있습니다.', 'bad_state');
    const content = text(p.content, 500);
    if (!content) throw bad('보완 내용을 적어 주세요.');
    const targets = p.user_id ? [String(p.user_id)]
      : db.all('SELECT user_id FROM workorder_assignees WHERE workorder_id=? AND completed_at IS NOT NULL', wo.id).map((r) => r.user_id);
    if (!targets.length) throw conflict('완료를 올린 담당자가 없습니다.', 'bad_state');
    const due = dueFrom(ctx, p.due);
    db.run("UPDATE fixes SET status='closed', closed_at=? WHERE workorder_id=? AND status='redone'", ctx.now, wo.id);
    for (const t of targets) {
      db.run('INSERT INTO fixes(id,site_id,unit_id,process_id,workorder_id,target_user,content,due_date,requested_by,requested_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
        uid('fx_'), site.id, wo.unit_id, wo.process_id, wo.id, t, content, due, ctx.user.id, ctx.now);
    }
    db.run("UPDATE workorders SET status='open' WHERE id=?", wo.id);
    appendEvent(db, evBase(ctx, 'wo_fix_request', {
      workorder_id: wo.id, unit_id: wo.unit_id, process_id: wo.process_id, payload: { content, due_date: due, targets },
    }));
    return {};
  },

  wo_cancel(ctx, p) {
    const { db } = ctx;
    const wo = getWo(ctx, p.workorder_id);
    if (wo.status === 'cancelled') return { duplicate: true };
    if (wo.status === 'done') throw conflict('완료 확인된 지시는 취소할 수 없습니다.');
    db.run("UPDATE workorders SET status='cancelled', done_at=?, done_by=? WHERE id=?", ctx.now, ctx.user.id, wo.id);
    db.run("UPDATE fixes SET status='closed', closed_at=? WHERE workorder_id=? AND status IN ('open','redone')", ctx.now, wo.id);
    db.run("UPDATE blocks SET status='done', done_at=? WHERE workorder_id=? AND status IN ('open','allowed')", ctx.now, wo.id);
    appendEvent(db, evBase(ctx, 'wo_cancel', { workorder_id: wo.id, unit_id: wo.unit_id, payload: { reason: text(p.reason, 300) } }));
    return {};
  },

  // ── 공지 ──
  notice_create(ctx, p) {
    const { db, site } = ctx;
    const title = text(p.title, 100);
    const body = text(p.body, 2000);
    if (!title && !body) throw bad('공지 내용을 적어 주세요.');
    const id = uid('nt_');
    db.run('INSERT INTO notices(id,site_id,title,body,created_by,created_at) VALUES(?,?,?,?,?,?)', id, site.id, title || body.slice(0, 30), body, ctx.user.id, ctx.now);
    appendEvent(db, evBase(ctx, 'notice_create', { ref_id: id, payload: { title } }));
    return { notice_id: id };
  },

  notice_ack(ctx, p) {
    const { db, site } = ctx;
    const n = db.get('SELECT id FROM notices WHERE id=? AND site_id=?', p.notice_id, site.id);
    if (!n) throw bad('공지를 찾을 수 없습니다.');
    const r = db.run('INSERT OR IGNORE INTO notice_acks(notice_id,user_id,at) VALUES(?,?,?)', n.id, ctx.user.id, ctx.clientTime || ctx.now);
    if (r.changes) appendEvent(db, evBase(ctx, 'notice_ack', { ref_id: n.id }));
    return {};
  },

  notice_close(ctx, p) {
    const { db, site } = ctx;
    const r = db.run('UPDATE notices SET active=0 WHERE id=? AND site_id=?', p.notice_id, site.id);
    if (r.changes) appendEvent(db, evBase(ctx, 'notice_close', { ref_id: p.notice_id }));
    return {};
  },

  // ── 전달사항: 관리자 → 현장소장 ──
  directive_create(ctx, p) {
    const { db, site } = ctx;
    const title = text(p.title, 100);
    const body = text(p.body, 3000);
    if (!title && !body) throw bad('전달할 내용을 적어 주세요.');
    let to = null;
    if (p.to_user) {
      const m = db.get("SELECT user_id FROM members WHERE site_id=? AND user_id=? AND role='manager' AND status='active'", site.id, String(p.to_user));
      if (!m) throw bad('받을 현장소장을 찾을 수 없습니다.');
      to = m.user_id;
    }
    const id = p.id && /^dv_[A-Za-z0-9]{6,40}$/.test(p.id) ? p.id : uid('dv_');
    if (db.get('SELECT 1 FROM directives WHERE id=?', id)) return { directive_id: id, duplicate: true };
    const due = p.due ? dueFrom(ctx, p.due) : null;
    db.run('INSERT INTO directives(id,site_id,title,body,to_user,due_date,urgent,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
      id, site.id, title || body.slice(0, 30), body, to, due, p.urgent ? 1 : 0, ctx.user.id, ctx.now);
    appendEvent(db, evBase(ctx, 'directive_create', { ref_id: id, payload: { title: title || body.slice(0, 30), to_user: to, due_date: due, urgent: !!p.urgent } }));
    return { directive_id: id };
  },

  directive_ack(ctx, p) {
    const { db, site } = ctx;
    const d = db.get('SELECT * FROM directives WHERE id=? AND site_id=?', p.directive_id, site.id);
    if (!d) throw bad('전달사항을 찾을 수 없습니다.');
    if (d.to_user && d.to_user !== ctx.user.id) throw forbidden('다른 현장소장에게 온 전달사항입니다.');
    const reply = text(p.reply, 1000) || null;
    const cur = db.get('SELECT * FROM directive_reads WHERE directive_id=? AND user_id=?', d.id, ctx.user.id);
    if (cur) {
      if (!reply) return { duplicate: true };
      db.run('UPDATE directive_reads SET reply=?, replied_at=? WHERE directive_id=? AND user_id=?', reply, ctx.now, d.id, ctx.user.id);
    } else {
      db.run('INSERT INTO directive_reads(directive_id,user_id,read_at,reply,replied_at) VALUES(?,?,?,?,?)', d.id, ctx.user.id, ctx.clientTime || ctx.now, reply, reply ? ctx.now : null);
    }
    appendEvent(db, evBase(ctx, 'directive_ack', { ref_id: d.id, payload: { reply } }));
    return {};
  },

  site_location(ctx, p) {
    const { db, site } = ctx;
    const lat = +p.lat;
    const lng = +p.lng;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad('위치를 읽지 못했습니다.');
    db.run('UPDATE sites SET lat=?, lng=? WHERE id=?', lat, lng, site.id);
    appendEvent(db, evBase(ctx, 'site_location', { payload: { lat, lng, accuracy: p.accuracy ?? null } }));
    return {};
  },
};

// 1세대를 n 명이 0.01 단위로 똑같이 나눈다 (남는 것은 앞사람부터)
export function splitUnits(people) {
  const n = people.length || 1;
  const base = Math.floor(100 / n);
  let rest = 100 - base * n;
  return people.map((user_id) => ({ user_id, alloc: (base + (rest-- > 0 ? 1 : 0)) / 100 }));
}

function getWo(ctx, id) {
  const wo = ctx.db.get('SELECT * FROM workorders WHERE id=? AND site_id=?', id, ctx.site.id);
  if (!wo) throw bad('작업지시를 찾을 수 없습니다.');
  return wo;
}

function woAssignee(ctx, id) {
  const wo = getWo(ctx, id);
  const a = ctx.db.get('SELECT * FROM workorder_assignees WHERE workorder_id=? AND user_id=?', id, ctx.user.id);
  if (!a) throw forbidden('본인에게 내려진 지시가 아닙니다.');
  if (wo.status === 'cancelled') throw conflict('취소된 지시입니다.', 'wo_closed');
  return { ...a, wo };
}

export function findUnitByQuery(db, siteId, q) {
  const pq = parseUnitQuery(q);
  if (!pq) return null;
  if (pq.candidates) {
    for (const c of pq.candidates) {
      const u = db.get('SELECT * FROM units WHERE site_id=? AND dong=? AND ho=?', siteId, c.dong, c.ho);
      if (u) return u;
    }
    return null;
  }
  if (pq.dong) return db.get('SELECT * FROM units WHERE site_id=? AND dong=? AND ho=?', siteId, pq.dong, pq.ho) || null;
  const list = db.all('SELECT * FROM units WHERE site_id=? AND ho=?', siteId, pq.ho);
  return list.length === 1 ? list[0] : null;
}

function confirmOne(ctx, unitId, processId, sharesIn, reviewPhotoIds, viaWebFlag) {
  const { db, site } = ctx;
  const unit = getUnit(db, site.id, unitId);
  const proc = getProcess(db, site.id, processId);
  const ups = getUps(db, unit.id, proc.id);
  const label = `${unitLabel(unit)} ${proc.name}`;
  if (ups.status === 2) throw conflict(`${josa(label, '은', '는')} 이미 확정되었습니다.`, 'already_confirmed');
  if (ups.status !== 1) throw conflict(`${josa(label, '은', '는')} 완료가 올라오지 않았습니다.`, 'not_completed');
  const openFix = db.get("SELECT id FROM fixes WHERE unit_id=? AND process_id=? AND status='open'", unit.id, proc.id);
  if (openFix) throw conflict(`${label}에 열린 보완 요청이 있습니다. 보완 완료가 올라온 뒤 확정하세요.`, 'fix_open');
  const viaWeb = ctx.source === 'web' || !!viaWebFlag;
  if (!viaWeb && ctx.role === 'manager') requireAttendance(ctx);
  const review = checkPhotos(ctx, reviewPhotoIds);
  if (proc.review_photo === 'required' && !viaWeb && review.length === 0) throw bad(`${josa(proc.name, '은', '는')} 검수 사진이 필요합니다.`, 'need_review_photo');

  const members = siteMemberIds(db, site.id);
  let shares = Array.isArray(sharesIn) ? sharesIn : [];
  // 정산 기준: 'unit' = 세대수(한 세대 = 1, 여러 명이면 나눔), 'area' = 세대 물량 m²
  const byUnit = (site.pay_basis || 'unit') === 'unit';
  const qty = byUnit ? 1 : unitQty(db, unit.id, proc.id);
  if (!shares.length) {
    const people = [ups.completed_by, ...JSON.parse(ups.coworkers || '[]')].filter(Boolean);
    shares = byUnit ? splitUnits(people) : [{ user_id: ups.completed_by, alloc: qty }];
  }
  const seen = new Set();
  let sum = 0;
  const clean = [];
  for (const s of shares) {
    const userId = String(s.user_id || '');
    if (!members.has(userId)) throw bad('배분할 사람을 찾을 수 없습니다.');
    if (seen.has(userId)) throw bad('같은 사람이 두 번 들어 있습니다.');
    seen.add(userId);
    let alloc = s.alloc === null || s.alloc === undefined || s.alloc === '' ? null : Number(s.alloc);
    if (alloc !== null && (!Number.isFinite(alloc) || alloc < 0)) throw bad('배분 수량이 올바르지 않습니다.');
    if (alloc !== null) alloc = byUnit ? Math.round(alloc * 100) / 100 : round1(alloc);
    sum += alloc || 0;
    clean.push({ user_id: userId, alloc });
  }
  if (qty !== null && Math.abs(sum - qty) > (byUnit ? 0.011 : 0.05)) {
    throw conflict(byUnit ? `${label}: 나눈 합 ${Math.round(sum * 100) / 100}세대 — 1세대가 되어야 확정됩니다.`
      : `${label}: 배분 합 ${round1(sum)} / 세대 물량 ${qty}${proc.unit} — 같아야 확정됩니다.`, 'alloc_mismatch');
  }
  const cid = uid('cf_');
  const evId = appendEvent(db, evBase(ctx, 'confirm', {
    unit_id: unit.id, process_id: proc.id, ref_id: cid,
    payload: {
      worker_id: ups.completed_by, qty, via_web: viaWeb ? 1 : 0,
      shares: clean, note: viaWeb && review.length === 0 ? '웹 확정, 검수 사진 없음' : undefined,
    },
  }), review.map((id) => ({ id, kind: 'review' })));
  const date = kstDate(ctx.now);
  db.run('INSERT INTO confirmations(id,site_id,unit_id,process_id,event_id,confirmed_at,confirmed_date,confirmed_by,qty,via_web) VALUES(?,?,?,?,?,?,?,?,?,?)',
    cid, site.id, unit.id, proc.id, evId, ctx.now, date, ctx.user.id, qty, viaWeb ? 1 : 0);
  for (const s of clean) {
    const price = unitPrice(db, site.id, s.user_id, proc);
    const amount = s.alloc !== null && price !== null ? Math.round(s.alloc * price) : null;
    db.run('INSERT INTO confirmation_shares(confirmation_id,user_id,alloc,unit_price,amount) VALUES(?,?,?,?,?)', cid, s.user_id, s.alloc, price, amount);
  }
  db.run("UPDATE fixes SET status='closed', closed_at=? WHERE unit_id=? AND process_id=? AND status='redone'", ctx.now, unit.id, proc.id);
  db.run("UPDATE blocks SET status='done', done_at=? WHERE unit_id=? AND process_id=? AND status IN ('open','allowed') AND workorder_id IS NULL", ctx.now, unit.id, proc.id);
  db.run('UPDATE ups SET status=2, confirmed_at=?, confirmation_id=?, updated_at=? WHERE unit_id=? AND process_id=?', ctx.now, cid, ctx.now, unit.id, proc.id);
  return { confirmation_id: cid, process_id: proc.id };
}

// ───────────────────────── 동작 묶음 실행(오프라인 재전송 대비) ─────────────────────────

// 결과: { op_id, status: 'ok'|'rejected'|'retry'|'need_photo', result?, error?, missing? }
export function runOp(db, { site, user, role, source }, op) {
  const opId = String(op.op_id || '');
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(opId)) return { op_id: opId, status: 'rejected', error: '잘못된 요청 번호입니다.' };
  const prev = db.get('SELECT status, result FROM ops WHERE op_id=?', opId);
  if (prev) return { op_id: opId, status: prev.status, ...JSON.parse(prev.result), replay: true };
  const now = Date.now();
  let clientTime = Number(op.client_time) || null;
  if (clientTime && (clientTime > now + 5 * 60 * 1000 || clientTime < now - CLIENT_TIME_MAX_AGE)) clientTime = now;
  const ctx = { db, site, user, role, now, clientTime: clientTime || now, opId, source: source || 'phone' };
  try {
    return db.tx(() => {
      const result = applyOp(ctx, op.type, op.payload);
      db.run('INSERT INTO ops(op_id,user_id,type,status,result,created_at) VALUES(?,?,?,?,?,?)',
        opId, user.id, op.type, 'ok', JSON.stringify({ result }), now);
      return { op_id: opId, status: 'ok', result };
    });
  } catch (e) {
    if (e instanceof AppError && e.code === 'photo_missing') {
      return { op_id: opId, status: 'need_photo', missing: e.missing, error: e.message };
    }
    if (e instanceof AppError && e.status < 500) {
      // 반영은 못 했지만 내용과 사진은 지우지 않고 '반영 안 된 기록'으로 남긴다
      const photoIds = collectPhotoIds(op.payload).filter((id) => db.get('SELECT 1 FROM photos WHERE id=? AND site_id=?', id, site.id));
      db.tx(() => {
        appendEvent(db, {
          site_id: site.id, type: 'op_rejected', actor_id: user.id,
          unit_id: validUnit(db, site.id, op.payload?.unit_id), process_id: validProcess(db, site.id, op.payload?.process_id),
          workorder_id: op.payload?.workorder_id ? String(op.payload.workorder_id).slice(0, 60) : null,
          payload: { op_type: op.type, reason: e.message, code: e.code, original: op.payload || {} },
          client_time: clientTime, op_id: opId, source: ctx.source,
        }, photoIds.map((id) => ({ id, kind: 'rejected' })));
        db.run('INSERT INTO ops(op_id,user_id,type,status,result,created_at) VALUES(?,?,?,?,?,?)',
          opId, user.id, op.type, 'rejected', JSON.stringify({ error: e.message, code: e.code }), now);
      });
      return { op_id: opId, status: 'rejected', error: e.message, code: e.code };
    }
    console.error('[op error]', op.type, e);
    return { op_id: opId, status: 'retry', error: '서버 오류로 잠시 후 다시 보냅니다.' };
  }
}

function validUnit(db, siteId, id) {
  if (!id) return null;
  return db.get('SELECT id FROM units WHERE id=? AND site_id=?', String(id), siteId) ? String(id) : null;
}
function validProcess(db, siteId, id) {
  if (!id) return null;
  return db.get('SELECT id FROM processes WHERE id=? AND site_id=?', String(id), siteId) ? String(id) : null;
}

export function collectPhotoIds(payload) {
  if (!payload) return [];
  const ids = [];
  for (const k of ['photo_ids', 'review_photo_ids']) if (Array.isArray(payload[k])) ids.push(...payload[k]);
  return [...new Set(ids.map(String))];
}

// ───────────────────────── 현장/세대 만들기 ─────────────────────────

// 우리가 하는 공종: 주방가구 · 마루 · 세라믹 (순서 = 현장 개설 화면의 순서, 첫째가 기본)
// 소공정 순서가 곧 공정 순서(앞 공정이 끝나야 다음 공정). price 는 면적(m²) 기준일 때만 쓰는 참고 단가.
export const TRADE_PRESETS = {
  주방가구: [{ name: '양중', price: null }, { name: '설치', price: null, shots: ['전경', '디테일'] }, { name: '상판', price: null, shots: ['전경', '이음부'] }, { name: '마감', price: null, shots: ['전경'] }],
  마루: [{ name: '양중', price: 1500 }, { name: '설치', price: 9000, shots: ['전경', '디테일'] }, { name: '보양', price: 1200 }],
  세라믹: [{ name: '양중', price: 1000 }, { name: '시공', price: 15000, shots: ['전경', '디테일'] }, { name: '줄눈·코킹', price: 3000, shots: ['전경'] }, { name: '보양', price: 800 }],
};
export const TRADES = Object.keys(TRADE_PRESETS);

export const DEFAULT_BLOCK_REASONS = ['선행공정 미완', '자재 미입고', '세대 출입불가', '하자와 간섭', '기타'];

export function ensureUpsRows(db, siteId) {
  db.run(`INSERT OR IGNORE INTO ups(unit_id, process_id, site_id, updated_at)
          SELECT u.id, p.id, u.site_id, ? FROM units u JOIN processes p ON p.site_id=u.site_id WHERE u.site_id=?`, Date.now(), siteId);
}

// 호수에서 층과 라인 계산: 1503 → 15층 3호라인, 101 → 1층 1라인
export function floorLine(ho) {
  const d = String(ho).replace(/\D/g, '');
  if (d.length <= 2) return { floor: 1, line: Number(d) || 0 };
  return { floor: Number(d.slice(0, d.length - 2)), line: Number(d.slice(-2)) };
}
