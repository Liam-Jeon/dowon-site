// 화면용 조회
import { kstDate, kstDayStart, addDays, settlementPeriod, round1 } from './util.js';
import { EVENT_LABEL, unitLabel, memberOf } from './domain.js';

const FLAG_BLOCK = 1;   // 작업불가 열림
const FLAG_FIX = 2;     // 보완 요청 열림
const FLAG_ALLOWED = 4; // 작업 가능(지시) 열림
const FLAG_REDONE = 8;  // 보완 완료(재검수 대기)
const FLAG_WO = 16;     // 이 세대에 열린 작업지시

export function nameMap(db, siteId) {
  const m = new Map();
  const site = db.get('SELECT owner_id FROM sites WHERE id=?', siteId);
  for (const r of db.all('SELECT u.id, u.name FROM users u JOIN members m ON m.user_id=u.id WHERE m.site_id=?', siteId)) m.set(r.id, r.name);
  if (site) {
    const o = db.get('SELECT id, name FROM users WHERE id=?', site.owner_id);
    if (o) m.set(o.id, o.name);
  }
  return m;
}

export function siteSettingsFor(site, role) {
  const s = {
    id: site.id, name: site.name, trade: site.trade, address: site.address,
    lat: site.lat, lng: site.lng, settle_day: site.settle_day, radius_m: site.radius_m,
    old_photo_min: site.old_photo_min, force_notice_ack: !!site.force_notice_ack,
    show_amount_to_worker: !!site.show_amount_to_worker, save_photo_to_device: !!site.save_photo_to_device,
    require_attendance: !!site.require_attendance, pay_basis: site.pay_basis || 'unit', seq_order: site.seq_order || 'complete', allow_gallery: site.allow_gallery === undefined ? true : !!site.allow_gallery,
    block_reasons: JSON.parse(site.block_reasons), version: site.version,
  };
  if (role === 'master') s.join_code = site.join_code;
  return s;
}

// 현황판·세대 화면에 필요한 전체 자료 (오프라인 보관용)
export function bootstrap(db, site, user, role) {
  const processes = db.all('SELECT id,name,ord,unit,enabled,min_photos,required_shots,review_photo FROM processes WHERE site_id=? ORDER BY ord', site.id)
    .map((p) => ({ ...p, enabled: !!p.enabled, required_shots: JSON.parse(p.required_shots) }));
  const units = db.all('SELECT id,dong,ho,floor,line,type,struct_opt,color,gonggu,excluded FROM units WHERE site_id=? ORDER BY dong, floor, line', site.id)
    .map((u) => [u.id, u.dong, u.ho, u.floor, u.line, u.type || '', u.excluded ? 1 : 0, [u.struct_opt, u.color].filter(Boolean).join(' · '), u.gonggu || '']);
  const flags = new Map();
  const key = (u, p) => `${u}|${p}`;
  const addFlag = (u, p, f) => flags.set(key(u, p), (flags.get(key(u, p)) || 0) | f);
  for (const b of db.all("SELECT unit_id, process_id, status FROM blocks WHERE site_id=? AND status IN ('open','allowed') AND unit_id IS NOT NULL AND workorder_id IS NULL", site.id)) {
    addFlag(b.unit_id, b.process_id, b.status === 'open' ? FLAG_BLOCK : FLAG_ALLOWED);
  }
  for (const f of db.all("SELECT unit_id, process_id, status FROM fixes WHERE site_id=? AND status IN ('open','redone') AND unit_id IS NOT NULL AND workorder_id IS NULL", site.id)) {
    addFlag(f.unit_id, f.process_id, f.status === 'open' ? FLAG_FIX : FLAG_REDONE);
  }
  const woUnits = db.all("SELECT DISTINCT unit_id FROM workorders WHERE site_id=? AND status IN ('open','review') AND unit_id IS NOT NULL", site.id).map((r) => r.unit_id);
  const ups = db.all('SELECT unit_id, process_id, status, na, completed_by, photo_count, fix_count, completed_at, confirmed_at FROM ups WHERE site_id=?', site.id)
    .map((r) => [r.unit_id, r.process_id, r.status, r.na, r.completed_by || '', flags.get(key(r.unit_id, r.process_id)) || 0, r.photo_count, r.fix_count, r.completed_at || 0, r.confirmed_at || 0]);
  const members = db.all(`SELECT m.user_id, u.name, m.role, m.process_ids FROM members m JOIN users u ON u.id=m.user_id
                          WHERE m.site_id=? AND m.status='active' ORDER BY u.name`, site.id)
    .map((m) => ({ user_id: m.user_id, name: m.name, role: m.role, process_ids: JSON.parse(m.process_ids) }));
  const me = memberOf(db, site.id, user.id);
  const today = kstDate();
  const attendance = db.get('SELECT id,date,at,status,distance_m FROM attendance WHERE site_id=? AND user_id=? AND date=?', site.id, user.id, today) || null;
  return {
    site: siteSettingsFor(site, role), role,
    me: { id: user.id, name: user.name, process_ids: me ? JSON.parse(me.process_ids) : [] },
    processes, units, ups, wo_units: woUnits, members, attendance, today,
    server_time: Date.now(), version: site.version,
  };
}

// 홈: 출근, 내 할 일, 공지
export function home(db, site, user, role) {
  const names = nameMap(db, site.id);
  const today = kstDate();
  const unitsById = new Map(db.all('SELECT id,dong,ho FROM units WHERE site_id=?', site.id).map((u) => [u.id, u]));
  const procById = new Map(db.all('SELECT id,name FROM processes WHERE site_id=?', site.id).map((p) => [p.id, p]));
  const todos = [];
  for (const f of db.all("SELECT * FROM fixes WHERE site_id=? AND status='open' AND target_user=? ORDER BY requested_at", site.id, user.id)) {
    todos.push({
      kind: 'fix', id: f.id, unit_id: f.unit_id, process_id: f.process_id, workorder_id: f.workorder_id,
      unit: f.unit_id ? unitLabel(unitsById.get(f.unit_id)) : null, process: procById.get(f.process_id)?.name || '',
      text: f.content, due_date: f.due_date, at: f.requested_at, by: names.get(f.requested_by) || '',
      is_new: Date.now() - f.requested_at < 24 * 3600 * 1000,
    });
  }
  for (const b of db.all("SELECT * FROM blocks WHERE site_id=? AND status='allowed' AND reported_by=? ORDER BY allowed_at", site.id, user.id)) {
    todos.push({
      kind: 'allowed', id: b.id, unit_id: b.unit_id, process_id: b.process_id, workorder_id: b.workorder_id,
      unit: b.unit_id ? unitLabel(unitsById.get(b.unit_id)) : null, process: procById.get(b.process_id)?.name || '',
      text: b.allow_memo, at: b.allowed_at, by: names.get(b.allowed_by) || '', reason: b.reason,
      is_new: Date.now() - b.allowed_at < 24 * 3600 * 1000,
    });
  }
  const wos = db.all(`SELECT w.*, a.acked_at, a.completed_at FROM workorders w JOIN workorder_assignees a ON a.workorder_id=w.id
                      WHERE w.site_id=? AND a.user_id=? AND w.status IN ('open','review') AND a.completed_at IS NULL
                      ORDER BY w.urgent DESC, COALESCE(w.due_date,'9999'), w.created_at`, site.id, user.id);
  for (const w of wos) {
    // 지시 보완 요청은 fix 로 이미 들어가 있으므로 건너뛴다
    if (todos.some((t) => t.kind === 'fix' && t.workorder_id === w.id)) continue;
    todos.push({
      kind: 'wo', id: w.id, workorder_id: w.id, unit_id: w.unit_id, process_id: w.process_id,
      unit: w.unit_id ? unitLabel(unitsById.get(w.unit_id)) : '동호수 미지정', process: procById.get(w.process_id)?.name || '',
      text: w.content, due_date: w.due_date, at: w.created_at, by: names.get(w.created_by) || '', urgent: !!w.urgent,
      is_new: !w.acked_at,
    });
  }
  const order = { fix: 0, allowed: 1, wo: 2 };
  todos.sort((a, b) => order[a.kind] - order[b.kind] || (a.at - b.at));
  const notices = db.all(`SELECT n.id, n.title, n.body, n.created_at, n.created_by, (SELECT at FROM notice_acks WHERE notice_id=n.id AND user_id=?) acked_at
                          FROM notices n WHERE n.site_id=? AND n.active=1 ORDER BY n.created_at DESC LIMIT 20`, user.id, site.id)
    .map((n) => ({ ...n, by: names.get(n.created_by) || '' }));
  const attendance = db.get('SELECT id,date,at,status,distance_m,note FROM attendance WHERE site_id=? AND user_id=? AND date=?', site.id, user.id, today) || null;
  const out = { today, attendance, todos, notices };
  if (role === 'worker') {
    const m = db.get("SELECT process_ids FROM members WHERE site_id=? AND user_id=? AND status='active'", site.id, user.id);
    out.my_processes = JSON.parse(m?.process_ids || '[]').map((id) => procById.get(id)?.name).filter(Boolean);
  }
  if (role === 'manager' || role === 'master') out.manager = managerCounts(db, site);
  if (role === 'manager') {
    const sent = woTracking(db, site, { createdBy: user.id });
    out.wo_sent = { rows: sent.slice(0, 30), summary: woSummary(sent) };
    out.directives = directives(db, site, user, role).filter((d) => !d.closed_at).slice(0, 20);
  }
  return out;
}

export function managerCounts(db, site) {
  const today = kstDate();
  const q = (sql, ...p) => db.get(sql, ...p).n;
  const review = q(`SELECT COUNT(*) n FROM ups u WHERE u.site_id=? AND u.status=1
                    AND NOT EXISTS (SELECT 1 FROM fixes f WHERE f.unit_id=u.unit_id AND f.process_id=u.process_id AND f.status IN ('open','redone') AND f.workorder_id IS NULL)`, site.id);
  const redone = q("SELECT COUNT(*) n FROM fixes WHERE site_id=? AND status='redone' AND workorder_id IS NULL", site.id);
  const blocked = q("SELECT COUNT(*) n FROM blocks WHERE site_id=? AND status='open'", site.id);
  const woReview = q("SELECT COUNT(*) n FROM workorders WHERE site_id=? AND status='review'", site.id);
  const attendancePending = q("SELECT COUNT(*) n FROM attendance WHERE site_id=? AND date=? AND status='pending'", site.id, today);
  const fixOpen = q("SELECT COUNT(*) n FROM fixes WHERE site_id=? AND status='open'", site.id);
  const allowedOpen = q("SELECT COUNT(*) n FROM blocks WHERE site_id=? AND status='allowed'", site.id);
  const woOpen = q("SELECT COUNT(*) n FROM workorders WHERE site_id=? AND status='open'", site.id);
  const joinPending = q("SELECT COUNT(*) n FROM members WHERE site_id=? AND status='pending'", site.id);
  const woUnacked = q(`SELECT COUNT(*) n FROM workorders w WHERE w.site_id=? AND w.status='open'
                       AND EXISTS (SELECT 1 FROM workorder_assignees a WHERE a.workorder_id=w.id AND a.acked_at IS NULL AND a.completed_at IS NULL)`, site.id);
  const woOverdue = q("SELECT COUNT(*) n FROM workorders WHERE site_id=? AND status='open' AND due_date IS NOT NULL AND due_date<?", site.id, today);
  const dayStart = kstDayStart(today);
  const todayComplete = q("SELECT COUNT(*) n FROM events WHERE site_id=? AND type='complete' AND created_at>=?", site.id, dayStart);
  const todayConfirm = q('SELECT COUNT(*) n FROM confirmations WHERE site_id=? AND confirmed_date=? AND cancelled_at IS NULL', site.id, today);
  const att = db.get("SELECT SUM(status='approved') a, SUM(status='pending') p FROM attendance WHERE site_id=? AND date=?", site.id, today);
  return {
    review, redone, blocked, wo_review: woReview, attendance_pending: attendancePending,
    fix_open: fixOpen, allowed_open: allowedOpen, wo_open: woOpen, join_pending: joinPending,
    wo_unacked: woUnacked, wo_overdue: woOverdue,
    today_complete: todayComplete, today_confirm: todayConfirm,
    today_attendance: att.a || 0, today_attendance_pending: att.p || 0,
  };
}

// ── 작업지시 추적: 누가 확인했는지, 확인만 하고 손 안 댔는지, 기한 지났는지 ──
// 담당자 상태: unacked 미확인 · acked 확인·미조치 · blocked 작업불가 · allowed 작업 가능 안내 후 미조치 · fix 보완 요청 중 · done 완료
export const WO_ASSIGNEE_LABEL = { unacked: '미확인', acked: '확인·미조치', blocked: '작업불가', allowed: '작업 가능 안내·미조치', fix: '보완 중', done: '완료' };
export function woTracking(db, site, { createdBy = null, closed = false, ids = null } = {}) {
  const names = nameMap(db, site.id);
  const today = kstDate();
  const where = ['w.site_id=?'];
  const args = [site.id];
  if (ids) { /* 상태와 상관없이 */ } else if (closed) { where.push("w.status IN ('done','cancelled') AND w.done_at>=?"); args.push(Date.now() - 30 * 86400e3); }
  else where.push("w.status IN ('open','review')");
  if (createdBy) { where.push('w.created_by=?'); args.push(createdBy); }
  if (ids) { where.push(`w.id IN (${ids.map(() => '?').join(',') || "''"})`); args.push(...ids); }
  const wos = db.all(`SELECT w.*, un.dong, un.ho, p.name pname FROM workorders w LEFT JOIN units un ON un.id=w.unit_id LEFT JOIN processes p ON p.id=w.process_id
                      WHERE ${where.join(' AND ')} ORDER BY ${closed ? 'w.done_at DESC' : 'w.created_at'} LIMIT 500`, ...args);
  return wos.map((w) => {
    const blocks = db.all("SELECT reported_by, status, reason FROM blocks WHERE workorder_id=? AND status IN ('open','allowed')", w.id);
    const fixes = db.all("SELECT target_user FROM fixes WHERE workorder_id=? AND status='open'", w.id);
    const assignees = db.all('SELECT user_id, acked_at, completed_at FROM workorder_assignees WHERE workorder_id=?', w.id).map((a) => {
      const b = blocks.find((x) => x.reported_by === a.user_id);
      const fixOpen = fixes.some((f) => f.target_user === a.user_id || f.target_user == null);
      let state;
      if (fixOpen && a.completed_at) state = 'fix';
      else if (a.completed_at) state = 'done';
      else if (b?.status === 'open') state = 'blocked';
      else if (b?.status === 'allowed') state = 'allowed';
      else if (a.acked_at) state = 'acked';
      else state = 'unacked';
      return { user_id: a.user_id, name: names.get(a.user_id) || '', state, label: WO_ASSIGNEE_LABEL[state], acked_at: a.acked_at, completed_at: a.completed_at, block_reason: b?.reason || null,
        // 하위 호환
        acked: !!a.acked_at, done: !!a.completed_at };
    });
    const n = (st) => assignees.filter((a) => st.includes(a.state)).length;
    const live = w.status === 'open' || w.status === 'review';
    const overdue = live && w.status === 'open' && !!w.due_date && w.due_date < today;
    const summary = { total: assignees.length, unacked: n(['unacked']), untouched: n(['acked', 'allowed', 'fix']), blocked: n(['blocked']), done: n(['done']) };
    // 한눈에 볼 상태 (가장 급한 것 하나)
    let flag;
    if (!live) flag = w.status === 'done' ? 'closed' : 'cancelled';
    else if (w.status === 'review') flag = 'review';
    else if (summary.blocked) flag = 'blocked';
    else if (overdue) flag = 'overdue';
    else if (summary.unacked) flag = 'unacked';
    else if (summary.untouched) flag = 'untouched';
    else flag = 'progress';
    return {
      kind: 'wo', workorder_id: w.id, unit_id: w.unit_id, unit: w.unit_id ? `${w.dong}-${w.ho}` : '동호수 미지정',
      process: w.pname || '', content: w.content, due_date: w.due_date, urgent: !!w.urgent, status: w.status,
      by: names.get(w.created_by) || '', created_by: w.created_by, at: w.created_at, done_at: w.done_at,
      assign_all: !!w.assign_all, assignees, summary, overdue, flag,
    };
  }).sort((a, b) => (FLAG_ORDER[a.flag] - FLAG_ORDER[b.flag]) || (b.urgent - a.urgent) || (a.at - b.at));
}
const FLAG_ORDER = { review: 0, blocked: 1, overdue: 2, unacked: 3, untouched: 4, progress: 5, closed: 6, cancelled: 7 };
export function woSummary(rows) {
  const c = { total: rows.length, review: 0, blocked: 0, overdue: 0, unacked: 0, untouched: 0 };
  for (const r of rows) {
    if (r.status === 'review') c.review++;
    if (r.summary.blocked) c.blocked++;
    if (r.overdue) c.overdue++;
    if (r.status === 'open' && r.summary.unacked) c.unacked++;
    if (r.status === 'open' && r.summary.untouched) c.untouched++;
  }
  return c;
}

// 처리 목록 (현장소장)
export function queue(db, site, tab, sort = 'old') {
  const names = nameMap(db, site.id);
  const rows = [];
  const orderSql = sort === 'dong' ? 'un.dong, un.floor DESC, un.line' : 'ts';
  if (tab === 'review' || tab === 'redone') {
    const cond = tab === 'review'
      ? "NOT EXISTS (SELECT 1 FROM fixes f WHERE f.unit_id=u.unit_id AND f.process_id=u.process_id AND f.status IN ('open','redone') AND f.workorder_id IS NULL)"
      : "EXISTS (SELECT 1 FROM fixes f WHERE f.unit_id=u.unit_id AND f.process_id=u.process_id AND f.status='redone' AND f.workorder_id IS NULL)";
    for (const r of db.all(`SELECT u.unit_id, u.process_id, u.completed_by, u.completed_at ts, u.photo_count, u.fix_count, un.dong, un.ho, p.name pname, p.ord
                            FROM ups u JOIN units un ON un.id=u.unit_id JOIN processes p ON p.id=u.process_id
                            WHERE u.site_id=? AND u.status=1 AND ${cond} ORDER BY ${orderSql}, p.ord`, site.id)) {
      rows.push({
        kind: tab, unit_id: r.unit_id, process_id: r.process_id, unit: `${r.dong}-${r.ho}`, process: r.pname,
        by: names.get(r.completed_by) || '', at: r.ts, photo_count: r.photo_count, fix_count: r.fix_count,
      });
    }
  } else if (tab === 'blocked') {
    for (const r of db.all(`SELECT b.*, b.reported_at ts, un.dong, un.ho, p.name pname, w.content wcontent FROM blocks b
                            LEFT JOIN units un ON un.id=b.unit_id LEFT JOIN processes p ON p.id=b.process_id LEFT JOIN workorders w ON w.id=b.workorder_id
                            WHERE b.site_id=? AND b.status='open' ORDER BY ${sort === 'dong' ? 'un.dong, un.floor DESC, un.line' : 'ts'}`, site.id)) {
      rows.push({
        kind: 'blocked', block_id: r.id, unit_id: r.unit_id, process_id: r.process_id, workorder_id: r.workorder_id,
        unit: r.unit_id ? `${r.dong}-${r.ho}` : '동호수 미지정', process: r.pname || (r.workorder_id ? '작업지시' : ''),
        reason: r.reason, memo: r.memo, by: names.get(r.reported_by) || '', at: r.ts, wo_content: r.wcontent,
      });
    }
  } else if (tab === 'wo') {
    rows.push(...woTracking(db, site, {}));
  } else if (tab === 'wo_closed') {
    rows.push(...woTracking(db, site, { closed: true }));
  } else if (tab === 'attendance') {
    const today = kstDate();
    for (const a of db.all("SELECT * FROM attendance WHERE site_id=? AND date=? ORDER BY (status='pending') DESC, at", site.id, today)) {
      rows.push({ kind: 'attendance', attendance_id: a.id, user_id: a.user_id, name: names.get(a.user_id) || '', at: a.at, status: a.status, distance_m: a.distance_m, auto: !!a.auto, note: a.note });
    }
  }
  return rows;
}

// 세대 상세 + 진행 기록
export function unitDetail(db, site, unitId, role, userId) {
  const unit = db.get('SELECT * FROM units WHERE id=? AND site_id=?', unitId, site.id);
  if (!unit) return null;
  const names = nameMap(db, site.id);
  const procs = db.all('SELECT * FROM processes WHERE site_id=? ORDER BY ord', site.id);
  const qty = new Map(db.all('SELECT process_id, qty FROM quantities WHERE unit_id=?', unitId).map((q) => [q.process_id, q.qty]));
  const byUnit = (site.pay_basis || 'unit') === 'unit';
  const items = procs.map((p) => {
    const u = db.get('SELECT * FROM ups WHERE unit_id=? AND process_id=?', unitId, p.id) || { status: 0, na: 0 };
    const fix = db.get("SELECT * FROM fixes WHERE unit_id=? AND process_id=? AND workorder_id IS NULL AND status IN ('open','redone') ORDER BY requested_at DESC LIMIT 1", unitId, p.id);
    const block = db.get("SELECT * FROM blocks WHERE unit_id=? AND process_id=? AND workorder_id IS NULL AND status IN ('open','allowed') ORDER BY reported_at DESC LIMIT 1", unitId, p.id);
    let confirmation = null;
    if (u.confirmation_id) {
      const c = db.get('SELECT * FROM confirmations WHERE id=?', u.confirmation_id);
      const shares = db.all('SELECT user_id, alloc, unit_price, amount FROM confirmation_shares WHERE confirmation_id=?', c.id)
        .map((s) => ({
          user_id: s.user_id, name: names.get(s.user_id) || '', alloc: s.alloc,
          ...(role === 'master' ? { unit_price: s.unit_price, amount: s.amount } : {}),
        }));
      confirmation = { id: c.id, at: c.confirmed_at, date: c.confirmed_date, by: names.get(c.confirmed_by) || '', qty: c.qty, via_web: !!c.via_web, shares };
    }
    const photos = u.complete_event_id ? db.all('SELECT photo_id FROM event_photos WHERE event_id=?', u.complete_event_id).map((r) => r.photo_id) : [];
    return {
      process_id: p.id, name: p.name, enabled: !!p.enabled, status: u.status, na: !!u.na,
      qty: byUnit ? 1 : (qty.has(p.id) ? qty.get(p.id) : null), unit: byUnit ? '세대' : p.unit,
      completed_by: u.completed_by || null, completed_by_name: names.get(u.completed_by) || '',
      coworkers: JSON.parse(u.coworkers || '[]').map((id) => ({ user_id: id, name: names.get(id) || '' })),
      completed_at: u.completed_at, photos, photo_count: u.photo_count || 0, fix_count: u.fix_count || 0,
      fix: fix ? { id: fix.id, status: fix.status, content: fix.content, due_date: fix.due_date, by: names.get(fix.requested_by) || '', at: fix.requested_at, target: fix.target_user } : null,
      block: block ? { id: block.id, status: block.status, reason: block.reason, memo: block.memo, by: names.get(block.reported_by) || '', reported_by: block.reported_by, at: block.reported_at, allow_memo: block.allow_memo } : null,
      confirmation,
    };
  });
  const wos = db.all("SELECT id, content, due_date, status, urgent, created_at FROM workorders WHERE unit_id=? AND status IN ('open','review') ORDER BY created_at", unitId);
  return { unit, items, workorders: wos, history: unitHistory(db, site, unitId, names) };
}

function unitHistory(db, site, unitId, names) {
  const procName = new Map(db.all('SELECT id,name FROM processes WHERE site_id=?', site.id).map((p) => [p.id, p.name]));
  const evs = db.all(`SELECT * FROM events WHERE unit_id=? AND type NOT IN ('wo_ack','notice_ack') ORDER BY id DESC LIMIT 300`, unitId);
  const photoRows = evs.length ? db.all(`SELECT event_id, photo_id, kind FROM event_photos WHERE event_id IN (${evs.map(() => '?').join(',')})`, ...evs.map((e) => e.id)) : [];
  const pm = new Map();
  for (const r of photoRows) {
    if (!pm.has(r.event_id)) pm.set(r.event_id, []);
    pm.get(r.event_id).push({ id: r.photo_id, kind: r.kind });
  }
  return evs.map((e) => describeEvent(e, names, procName, pm.get(e.id) || []));
}

export function describeEvent(e, names, procName, photos) {
  const p = JSON.parse(e.payload || '{}');
  let detail = '';
  switch (e.type) {
    case 'complete': detail = [p.redo_fix_id ? '보완 후 다시 완료' : '', p.coworkers?.length ? `함께: ${p.coworkers.map((id) => names.get(id) || '').join(', ')}` : ''].filter(Boolean).join(' · '); break;
    case 'complete_cancel': detail = p.reason || ''; break;
    case 'block': case 'wo_block': detail = [p.reason, p.memo].filter(Boolean).join(' · '); break;
    case 'allow_work': detail = p.memo; break;
    case 'fix_request': case 'wo_fix_request': detail = [p.content, p.due_date ? `${p.due_date.slice(5).replace('-', '/')}까지` : ''].filter(Boolean).join(' · '); break;
    case 'confirm': detail = [(p.shares || []).map((s) => `${names.get(s.user_id) || ''} ${s.alloc ?? '-'}`).join(', '), p.note].filter(Boolean).join(' · '); break;
    case 'confirm_cancel': detail = p.reason; break;
    case 'memo': detail = p.text; break;
    case 'wo_create': detail = p.content; break;
    case 'wo_confirm_done': detail = p.skipped?.length ? `${p.skipped.map((x) => names.get(x) || '').join(', ')} 빼고 완료 확인` : ''; break;
    case 'wo_cancel': detail = p.reason || ''; break;
    case 'op_rejected': detail = `${EVENT_LABEL[p.op_type] || p.op_type} 반영 안 됨: ${p.reason}`; break;
    case 'na_set': detail = p.na ? '해당 없음' : '해당 없음 해제'; break;
    case 'unit_exclude': detail = p.excluded ? '세대 제외' : '제외 해제'; break;
    default: detail = '';
  }
  return {
    id: e.id, type: e.type, label: EVENT_LABEL[e.type] || e.type, at: e.created_at, client_time: e.client_time,
    actor: names.get(e.actor_id) || '', actor_id: e.actor_id, process: procName.get(e.process_id) || '',
    process_id: e.process_id, unit_id: e.unit_id, workorder_id: e.workorder_id, detail, photos, source: e.source,
  };
}

export function workorderDetail(db, site, woId) {
  const w = db.get('SELECT * FROM workorders WHERE id=? AND site_id=?', woId, site.id);
  if (!w) return null;
  const names = nameMap(db, site.id);
  const unit = w.unit_id ? db.get('SELECT dong, ho FROM units WHERE id=?', w.unit_id) : null;
  const procName = new Map(db.all('SELECT id,name FROM processes WHERE site_id=?', site.id).map((p) => [p.id, p.name]));
  const assignees = db.all('SELECT * FROM workorder_assignees WHERE workorder_id=?', w.id)
    .map((a) => ({ user_id: a.user_id, name: names.get(a.user_id) || '', acked_at: a.acked_at, completed_at: a.completed_at }));
  const evs = db.all('SELECT * FROM events WHERE workorder_id=? ORDER BY id DESC', w.id);
  const photoRows = evs.length ? db.all(`SELECT event_id, photo_id, kind FROM event_photos WHERE event_id IN (${evs.map(() => '?').join(',')})`, ...evs.map((e) => e.id)) : [];
  const pm = new Map();
  for (const r of photoRows) {
    if (!pm.has(r.event_id)) pm.set(r.event_id, []);
    pm.get(r.event_id).push({ id: r.photo_id, kind: r.kind });
  }
  const fixes = db.all("SELECT * FROM fixes WHERE workorder_id=? AND status IN ('open','redone')", w.id)
    .map((f) => ({ id: f.id, status: f.status, content: f.content, due_date: f.due_date, target: f.target_user, target_name: names.get(f.target_user) || '' }));
  const blocks = db.all("SELECT * FROM blocks WHERE workorder_id=? AND status IN ('open','allowed')", w.id)
    .map((b) => ({ id: b.id, status: b.status, reason: b.reason, memo: b.memo, by: names.get(b.reported_by) || '', reported_by: b.reported_by, allow_memo: b.allow_memo }));
  const tr = woTracking(db, site, { ids: [w.id] })[0];
  for (const a of assignees) Object.assign(a, { state: tr.assignees.find((x) => x.user_id === a.user_id)?.state, label: tr.assignees.find((x) => x.user_id === a.user_id)?.label });
  return {
    ...w, urgent: !!w.urgent, assign_all: !!w.assign_all, unit: unit ? `${unit.dong}-${unit.ho}` : '동호수 미지정',
    process: procName.get(w.process_id) || '', by: names.get(w.created_by) || '', assignees, fixes, blocks,
    track: { summary: tr.summary, overdue: tr.overdue, flag: tr.flag },
    history: evs.map((e) => describeEvent(e, names, procName, pm.get(e.id) || [])),
  };
}

// 내 작업 기록
export function myRecords(db, site, user, period, role) {
  const p = periodRange(site, period);
  const where = p ? 'AND c.confirmed_date BETWEEN ? AND ?' : '';
  const args = p ? [p.from, p.to] : [];
  const rows = db.all(`SELECT c.id, c.confirmed_date, c.unit_id, c.process_id, s.alloc, s.amount, un.dong, un.ho, pr.name pname, pr.unit punit
                       FROM confirmation_shares s JOIN confirmations c ON c.id=s.confirmation_id
                       JOIN units un ON un.id=c.unit_id JOIN processes pr ON pr.id=c.process_id
                       WHERE c.site_id=? AND s.user_id=? AND c.cancelled_at IS NULL ${where}
                       ORDER BY c.confirmed_date DESC, un.dong, un.ho`, site.id, user.id, ...args);
  const byProcess = new Map();
  const unitSet = new Set();
  let amount = 0;
  let amountUnknown = 0;
  for (const r of rows) {
    unitSet.add(r.unit_id);
    const k = r.pname;
    byProcess.set(k, Math.round(((byProcess.get(k) || 0) + (r.alloc || 0)) * 100) / 100);
    if (r.amount === null) amountUnknown++;
    else amount += r.amount;
  }
  const pending = db.get(`SELECT COUNT(*) n FROM ups WHERE site_id=? AND status=1 AND (completed_by=? OR coworkers LIKE ?)`, site.id, user.id, `%"${user.id}"%`).n;
  const showAmount = role === 'master' || !!site.show_amount_to_worker;
  return {
    basis: site.pay_basis || 'unit',
    period: p, confirmed_units: unitSet.size, confirmed_items: rows.length, pending,
    by_process: [...byProcess.entries()].map(([name, qty]) => ({ name, qty })),
    amount: showAmount ? amount : undefined, amount_unknown: showAmount ? amountUnknown : undefined,
    rows: rows.map((r) => ({
      date: r.confirmed_date, unit: `${r.dong}-${r.ho}`, unit_id: r.unit_id, process: r.pname, alloc: r.alloc, unit_label: r.punit,
      ...(showAmount ? { amount: r.amount } : {}),
    })),
  };
}

export function periodRange(site, period, from, to) {
  if (period === 'this') return settlementPeriod(site.settle_day, 0);
  if (period === 'last') return settlementPeriod(site.settle_day, -1);
  if (period === 'custom' && from && to) return { from, to };
  return null;
}

// 웹 대시보드
export function dashboard(db, site) {
  const today = kstDate();
  const procs = db.all('SELECT id, name FROM processes WHERE site_id=? AND enabled=1 ORDER BY ord', site.id);
  const unitCount = db.get('SELECT COUNT(*) n FROM units WHERE site_id=? AND excluded=0', site.id).n;
  const perProc = procs.map((p) => {
    const r = db.get(`SELECT SUM(u.na=0) total, SUM(u.status=2 AND u.na=0) confirmed, SUM(u.status>=1 AND u.na=0) completed
                      FROM ups u JOIN units un ON un.id=u.unit_id WHERE u.process_id=? AND un.excluded=0`, p.id);
    return { process_id: p.id, name: p.name, total: r.total || 0, confirmed: r.confirmed || 0, completed: r.completed || 0 };
  });
  const total = perProc.reduce((a, b) => a + b.total, 0);
  const confirmed = perProc.reduce((a, b) => a + b.confirmed, 0);
  const counts = managerCounts(db, site);
  const since = addDays(today, -6);
  const last7 = db.get('SELECT COUNT(*) n FROM confirmations WHERE site_id=? AND confirmed_date>=? AND cancelled_at IS NULL', site.id, since).n;
  const avg = last7 / 7;
  const remaining = total - confirmed;
  // 오래된 미처리 (일 수)
  const oldestReview = db.get(`SELECT u.completed_at, un.dong, un.ho FROM ups u JOIN units un ON un.id=u.unit_id WHERE u.site_id=? AND u.status=1 ORDER BY u.completed_at LIMIT 1`, site.id);
  const oldestBlock = db.get(`SELECT b.reported_at, b.reason, un.dong, un.ho FROM blocks b LEFT JOIN units un ON un.id=b.unit_id WHERE b.site_id=? AND b.status='open' ORDER BY b.reported_at LIMIT 1`, site.id);
  const days = (t) => (t ? Math.floor((Date.now() - t) / 86400000) : 0);
  const attention = attentionUnits(db, site);
  const daily = db.all(`SELECT confirmed_date d, COUNT(*) n FROM confirmations WHERE site_id=? AND confirmed_date>=? AND cancelled_at IS NULL GROUP BY confirmed_date`, site.id, addDays(today, -13));
  const dailyMap = new Map(daily.map((r) => [r.d, r.n]));
  const trend = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(today, -i);
    trend.push({ date: d, confirmed: dailyMap.get(d) || 0 });
  }
  // 현장 준비 체크리스트 (마스터가 처음 현장을 열 때 빠뜨리지 않게)
  const mcount = (role) => db.get("SELECT COUNT(*) n FROM members WHERE site_id=? AND status='active' AND role=?", site.id, role).n;
  const noPrice = db.get('SELECT COUNT(*) n FROM processes WHERE site_id=? AND enabled=1 AND base_price IS NULL', site.id).n;
  const setup = [
    { key: 'location', label: '현장 위치 등록 (출근 자동 승인용)', done: site.lat !== null && site.lat !== undefined, to: 'settings' },
    { key: 'units', label: '세대 넣기 (옵션표 엑셀 또는 한꺼번에 만들기)', done: unitCount > 0, to: 'setup-units' },
    { key: 'prices', label: '소공정 단가 넣기', done: noPrice === 0, to: 'settings' },
    { key: 'manager', label: '현장소장 1명 이상', done: mcount('manager') > 0, to: 'members' },
    { key: 'worker', label: '작업자 1명 이상 (가입 링크를 단톡방에)', done: mcount('worker') > 0, to: 'members' },
  ];
  return {
    setup,
    today, unit_count: unitCount, total, confirmed, progress: total ? confirmed / total : 0,
    per_process: perProc, counts,
    speed: { avg7: Math.round(avg * 100) / 100, remaining, eta_days: avg > 0 ? Math.ceil(remaining / avg) : null },
    oldest: {
      review: oldestReview ? { days: days(oldestReview.completed_at), unit: `${oldestReview.dong}-${oldestReview.ho}` } : null,
      block: oldestBlock ? { days: days(oldestBlock.reported_at), unit: oldestBlock.dong ? `${oldestBlock.dong}-${oldestBlock.ho}` : '', reason: oldestBlock.reason } : null,
    },
    attention, trend,
  };
}

// 주의 세대: 보완 2회 이상, 작업불가 7일 이상, 확정 대기 7일 이상
export function attentionUnits(db, site) {
  const week = Date.now() - 7 * 86400000;
  const out = new Map();
  const add = (unitId, dong, ho, why) => {
    if (!out.has(unitId)) out.set(unitId, { unit_id: unitId, unit: `${dong}-${ho}`, reasons: [] });
    const r = out.get(unitId).reasons;
    if (!r.includes(why)) r.push(why);
  };
  for (const r of db.all('SELECT u.unit_id, u.fix_count, p.name, un.dong, un.ho FROM ups u JOIN units un ON un.id=u.unit_id JOIN processes p ON p.id=u.process_id WHERE u.site_id=? AND u.fix_count>=2 AND u.status<2', site.id)) {
    add(r.unit_id, r.dong, r.ho, `${r.name} 보완 ${r.fix_count}회`);
  }
  for (const r of db.all("SELECT b.unit_id, b.reason, un.dong, un.ho FROM blocks b JOIN units un ON un.id=b.unit_id WHERE b.site_id=? AND b.status='open' AND b.reported_at<?", site.id, week)) {
    add(r.unit_id, r.dong, r.ho, `작업불가 7일 이상(${r.reason})`);
  }
  for (const r of db.all('SELECT u.unit_id, p.name, un.dong, un.ho FROM ups u JOIN units un ON un.id=u.unit_id JOIN processes p ON p.id=u.process_id WHERE u.site_id=? AND u.status=1 AND u.completed_at<?', site.id, week)) {
    add(r.unit_id, r.dong, r.ho, `${r.name} 확정 대기 7일 이상`);
  }
  return [...out.values()].slice(0, 200);
}

// 처리한 내역 (웹)
const HISTORY_TYPES = ['confirm', 'fix_request', 'allow_work', 'complete_cancel', 'confirm_cancel', 'wo_confirm_done', 'wo_cancel', 'wo_create', 'wo_fix_request', 'attendance_decide', 'op_rejected'];

export function processedHistory(db, site, f) {
  const names = nameMap(db, site.id);
  const procName = new Map(db.all('SELECT id,name FROM processes WHERE site_id=?', site.id).map((p) => [p.id, p.name]));
  const from = f.from || addDays(kstDate(), -30);
  const to = f.to || kstDate();
  const types = f.type && HISTORY_TYPES.includes(f.type) ? [f.type] : HISTORY_TYPES;
  const rows = db.all(`SELECT e.*, un.dong, un.ho FROM events e LEFT JOIN units un ON un.id=e.unit_id
                       WHERE e.site_id=? AND e.created_at BETWEEN ? AND ? AND e.type IN (${types.map(() => '?').join(',')})
                       ORDER BY e.id DESC LIMIT 2000`, site.id, kstDayStart(from), kstDayStart(addDays(to, 1)) - 1, ...types);
  const out = [];
  for (const e of rows) {
    const p = JSON.parse(e.payload);
    let requester = '';
    let worker = '';
    let reviewer = '';
    let content = '';
    switch (e.type) {
      case 'confirm': worker = p.worker_id; reviewer = e.actor_id; content = p.note || ''; break;
      case 'confirm_cancel': worker = p.worker_id; reviewer = e.actor_id; content = p.reason; break;
      case 'fix_request': requester = e.actor_id; worker = p.worker_id; reviewer = e.actor_id; content = p.content; break;
      case 'allow_work': requester = e.actor_id; worker = p.reporter_id; reviewer = e.actor_id; content = p.memo; break;
      case 'complete_cancel': worker = e.actor_id; content = p.reason || ''; break;
      case 'wo_create': requester = e.actor_id; content = p.content; break;
      case 'wo_confirm_done': reviewer = e.actor_id; break;
      case 'wo_fix_request': requester = e.actor_id; reviewer = e.actor_id; content = p.content; break;
      case 'wo_cancel': requester = e.actor_id; content = p.reason || ''; break;
      case 'attendance_decide': reviewer = e.actor_id; worker = p.user_id; content = p.status === 'approved' ? '출근 승인' : '출근 반려'; break;
      case 'op_rejected': worker = e.actor_id; content = `${EVENT_LABEL[p.op_type] || p.op_type}: ${p.reason}`; break;
      default: break;
    }
    if (f.requester && requester !== f.requester) continue;
    if (f.worker && worker !== f.worker) continue;
    if (f.reviewer && reviewer !== f.reviewer) continue;
    if (f.dong && e.dong !== f.dong) continue;
    out.push({
      id: e.id, at: e.created_at, type: e.type, label: EVENT_LABEL[e.type], unit_id: e.unit_id, workorder_id: e.workorder_id,
      unit: e.unit_id ? `${e.dong}-${e.ho}` : (e.workorder_id ? '작업지시' : ''), process: procName.get(e.process_id) || '',
      requester: names.get(requester) || '', worker: names.get(worker) || '', reviewer: names.get(reviewer) || '', content: content || '',
    });
  }
  return { from, to, rows: out };
}

// 인건비 지급 참고 자료
export function payroll(db, site, { from, to, processId }) {
  const names = nameMap(db, site.id);
  const procs = db.all('SELECT id, name, unit, base_price FROM processes WHERE site_id=? ORDER BY ord', site.id);
  const procName = new Map(procs.map((p) => [p.id, p.name]));
  const args = [site.id, from, to];
  let pcond = '';
  if (processId) { pcond = 'AND c.process_id=?'; args.push(processId); }
  const shares = db.all(`SELECT c.id cid, c.confirmed_date, c.unit_id, c.process_id, c.qty, c.via_web, c.confirmed_by, s.user_id, s.alloc, s.unit_price, s.amount, un.dong, un.ho
                         FROM confirmations c JOIN confirmation_shares s ON s.confirmation_id=c.id JOIN units un ON un.id=c.unit_id
                         WHERE c.site_id=? AND c.confirmed_date BETWEEN ? AND ? AND c.cancelled_at IS NULL ${pcond}
                         ORDER BY c.confirmed_date, un.dong, un.floor, un.line`, ...args);
  const people = new Map();
  for (const m of db.all("SELECT m.user_id, m.role, u.phone FROM members m JOIN users u ON u.id=m.user_id WHERE m.site_id=? AND m.status='active'", site.id)) {
    people.set(m.user_id, { user_id: m.user_id, name: names.get(m.user_id) || '', role: m.role, phone: m.phone, units: new Set(), alloc: 0, amount: 0, unknown: 0, prices: new Set(), procs: new Set(), attendance_days: 0 });
  }
  for (const s of shares) {
    if (!people.has(s.user_id)) people.set(s.user_id, { user_id: s.user_id, name: names.get(s.user_id) || '(퇴장)', role: '', units: new Set(), alloc: 0, amount: 0, unknown: 0, prices: new Set(), procs: new Set(), attendance_days: 0 });
    const p = people.get(s.user_id);
    p.units.add(`${s.unit_id}|${s.process_id}`);
    p.alloc += s.alloc || 0;
    p.procs.add(procName.get(s.process_id));
    if (s.amount === null) p.unknown++;
    else p.amount += s.amount;
    p.prices.add(s.unit_price === null ? '미등록' : s.unit_price);
  }
  for (const a of db.all("SELECT user_id, COUNT(*) n FROM attendance WHERE site_id=? AND date BETWEEN ? AND ? AND status='approved' GROUP BY user_id", site.id, from, to)) {
    if (people.has(a.user_id)) people.get(a.user_id).attendance_days = a.n;
  }
  const rows = [...people.values()].map((p) => ({
    user_id: p.user_id, name: p.name, role: p.role, phone: p.phone, procs: [...p.procs].filter(Boolean).join(', '),
    confirmed: p.units.size, alloc: Math.round(p.alloc * 100) / 100, amount: p.amount, unknown: p.unknown,
    price: p.prices.size === 0 ? '' : p.prices.size === 1 ? [...p.prices][0] : '복수', attendance_days: p.attendance_days,
  })).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  const pendingConfirm = db.get(`SELECT COUNT(*) n FROM ups u JOIN units un ON un.id=u.unit_id WHERE u.site_id=? AND u.status=1 ${processId ? 'AND u.process_id=?' : ''}`, site.id, ...(processId ? [processId] : [])).n;
  return {
    basis: site.pay_basis || 'unit',
    from, to, rows, pending_confirm: pendingConfirm,
    total: { confirmed: rows.reduce((a, b) => a + b.confirmed, 0), alloc: Math.round(rows.reduce((a, b) => a + b.alloc, 0) * 100) / 100, amount: rows.reduce((a, b) => a + b.amount, 0) },
    detail: shares.map((s) => ({
      date: s.confirmed_date, unit: `${s.dong}-${s.ho}`, dong: s.dong, ho: s.ho, process: procName.get(s.process_id), qty: s.qty,
      name: names.get(s.user_id) || '', alloc: s.alloc, unit_price: s.unit_price, amount: s.amount,
      confirmed_by: names.get(s.confirmed_by) || '', via_web: !!s.via_web, confirmation_id: s.cid, unit_id: s.unit_id,
    })),
    processes: procs,
  };
}

// 사진 앨범
export function album(db, site, f) {
  const names = nameMap(db, site.id);
  const conds = ['e.site_id=?'];
  const args = [site.id];
  if (f.dong) { conds.push('un.dong=?'); args.push(f.dong); }
  if (f.floor) { conds.push('un.floor=?'); args.push(Number(f.floor)); }
  if (f.process) { conds.push('e.process_id=?'); args.push(f.process); }
  if (f.user) { conds.push('e.actor_id=?'); args.push(f.user); }
  if (f.unit) { conds.push('e.unit_id=?'); args.push(f.unit); }
  if (f.from) { conds.push('e.created_at>=?'); args.push(kstDayStart(f.from)); }
  if (f.to) { conds.push('e.created_at<?'); args.push(kstDayStart(addDays(f.to, 1))); }
  const kinds = { complete: ['complete'], block: ['block', 'wo_block'], wo: ['wo_create', 'wo_complete'], review: ['confirm', 'fix_request'], memo: ['memo'], rejected: ['op_rejected'] };
  const types = f.kind && kinds[f.kind] ? kinds[f.kind] : Object.values(kinds).flat();
  conds.push(`e.type IN (${types.map(() => '?').join(',')})`);
  args.push(...types);
  const procName = new Map(db.all('SELECT id,name FROM processes WHERE site_id=?', site.id).map((p) => [p.id, p.name]));
  const oldMs = (site.old_photo_min || 10) * 60000;
  const dupSet = new Set(db.all('SELECT orig_sha256 h FROM photos WHERE site_id=? AND orig_sha256 IS NOT NULL GROUP BY orig_sha256 HAVING COUNT(*)>1', site.id).map((r) => r.h));
  const reused = new Set(db.all("SELECT ep.photo_id FROM event_photos ep JOIN events e ON e.id=ep.event_id WHERE e.site_id=? AND e.type!='op_rejected' GROUP BY ep.photo_id HAVING COUNT(DISTINCT ep.event_id)>1", site.id).map((r) => r.photo_id));
  const limit = Math.min(Number(f.limit) || 120, 500);
  const offset = Math.max(Number(f.offset) || 0, 0);
  if (f.source === 'gallery' || f.source === 'camera') { conds.push('ph.source=?'); args.push(f.source); }
  const rows = db.all(`SELECT ep.photo_id, ep.kind, e.id eid, e.type, e.actor_id, e.created_at, e.client_time, e.unit_id, e.process_id, e.workorder_id,
                       un.dong, un.ho, un.floor, ph.taken_at, ph.orig_sha256, ph.width, ph.height, ph.source
                       FROM event_photos ep JOIN events e ON e.id=ep.event_id LEFT JOIN units un ON un.id=e.unit_id JOIN photos ph ON ph.id=ep.photo_id
                       WHERE ${conds.join(' AND ')} ORDER BY e.id DESC LIMIT ? OFFSET ?`, ...args, limit + 1, offset);
  const items = [];
  for (const r of rows.slice(0, limit)) {
    const warns = [];
    const ref = r.client_time || r.created_at;
    if (r.taken_at && ref - r.taken_at > oldMs) warns.push('오래된 사진');
    if ((r.orig_sha256 && dupSet.has(r.orig_sha256)) || reused.has(r.photo_id)) warns.push('이미 쓴 사진');
    if (r.source === 'gallery') warns.push('갤러리 사진');
    if (f.warn && !warns.length) continue;
    items.push({
      photo_id: r.photo_id, event_id: r.eid, type: r.type, label: EVENT_LABEL[r.type], kind: r.kind, unit_id: r.unit_id, workorder_id: r.workorder_id,
      unit: r.unit_id ? `${r.dong}-${r.ho}` : '', process: procName.get(r.process_id) || '', name: names.get(r.actor_id) || '',
      at: r.created_at, taken_at: r.taken_at, warns, w: r.width, h: r.height,
    });
  }
  return { items, has_more: rows.length > limit, offset, limit };
}

export function overview(db, user) {
  const sites = db.all('SELECT * FROM sites WHERE owner_id=? AND archived=0 ORDER BY created_at DESC', user.id);
  return sites.map((s) => {
    const d = dashboard(db, s);
    return {
      id: s.id, name: s.name, trade: s.trade, progress: d.progress, total: d.total, confirmed: d.confirmed,
      counts: d.counts, attention: d.attention.length, unit_count: d.unit_count,
      members: db.get("SELECT COUNT(*) n FROM members WHERE site_id=? AND status='active'", s.id).n,
    };
  });
}

export const FLAGS = { FLAG_BLOCK, FLAG_FIX, FLAG_ALLOWED, FLAG_REDONE, FLAG_WO };

// ───────────── 현황·통계: 총 세대, 동별·타입별 완료·잔여, 시공현황표(타입 × 소공정) ─────────────
// 완료 세대 = 해당 없음이 아닌 모든 사용 소공정이 확정된 세대
export function stats(db, site) {
  const procs = db.all('SELECT id, name FROM processes WHERE site_id=? AND enabled=1 ORDER BY ord', site.id);
  const units = db.all('SELECT id, dong, ho, type, gonggu FROM units WHERE site_id=? AND excluded=0', site.id);
  const excluded = db.get('SELECT COUNT(*) n FROM units WHERE site_id=? AND excluded=1', site.id).n;
  const st = new Map();
  for (const r of db.all('SELECT unit_id, process_id, status, na FROM ups u WHERE site_id=?', site.id)) st.set(`${r.unit_id}|${r.process_id}`, r);
  const unitState = (u) => {
    let total = 0; let conf = 0; let started = 0;
    for (const p of procs) {
      const r = st.get(`${u.id}|${p.id}`);
      if (!r || r.na) continue;
      total++;
      if (r.status === 2) conf++;
      if (r.status >= 1) started++;
    }
    if (total > 0 && conf === total) return 'done';
    if (started > 0) return 'progress';
    return 'todo';
  };
  const byDong = new Map();
  const byType = new Map();
  const matrix = new Map(); // type|process → {total, completed, confirmed}
  const typeKey = (t) => t || '(타입 없음)';
  let done = 0; let progress = 0;
  for (const u of units) {
    const s = unitState(u);
    if (s === 'done') done++; else if (s === 'progress') progress++;
    const d = byDong.get(u.dong) || { dong: u.dong, gonggu: u.gonggu || '', total: 0, done: 0, progress: 0, types: {} };
    d.total++; if (s === 'done') d.done++; if (s === 'progress') d.progress++;
    d.types[typeKey(u.type)] = (d.types[typeKey(u.type)] || 0) + 1;
    byDong.set(u.dong, d);
    const t = byType.get(typeKey(u.type)) || { type: typeKey(u.type), total: 0, done: 0, progress: 0, dongs: {} };
    t.total++; if (s === 'done') t.done++; if (s === 'progress') t.progress++;
    t.dongs[u.dong] = (t.dongs[u.dong] || 0) + 1;
    byType.set(typeKey(u.type), t);
    for (const p of procs) {
      const r = st.get(`${u.id}|${p.id}`);
      if (!r || r.na) continue;
      const k = `${typeKey(u.type)}|${p.id}`;
      const m = matrix.get(k) || { type: typeKey(u.type), process_id: p.id, total: 0, completed: 0, confirmed: 0 };
      m.total++; if (r.status >= 1) m.completed++; if (r.status === 2) m.confirmed++;
      matrix.set(k, m);
    }
  }
  const sortKo = (a, b) => String(a).localeCompare(String(b), 'ko', { numeric: true });
  const fin = (x) => ({ ...x, remaining: x.total - x.done });
  return {
    total: units.length, excluded, done, progress, remaining: units.length - done, todo: units.length - done - progress,
    processes: procs,
    by_dong: [...byDong.values()].sort((a, b) => sortKo(a.dong, b.dong)).map(fin),
    by_type: [...byType.values()].sort((a, b) => sortKo(a.type, b.type)).map(fin),
    matrix: [...matrix.values()].map((m) => ({ ...m, remaining: m.total - m.confirmed })),
  };
}

// ───────────── 시공비 정산: 타입 × 소공정 단가 × 기간 안에 확정된 세대수 ─────────────
export function contract(db, site, { from, to }) {
  const procs = db.all('SELECT id, name FROM processes WHERE site_id=? AND enabled=1 ORDER BY ord', site.id);
  const prices = new Map(db.all('SELECT type, process_id, price FROM type_prices WHERE site_id=?', site.id).map((r) => [`${r.type}|${r.process_id}`, r.price]));
  const typeKey = (t) => t || '(타입 없음)';
  const totals = new Map();
  for (const r of db.all(`SELECT COALESCE(u.type,'') type, q.process_id, COUNT(*) n FROM ups q JOIN units u ON u.id=q.unit_id
                          WHERE q.site_id=? AND u.excluded=0 AND q.na=0 GROUP BY 1,2`, site.id)) totals.set(`${typeKey(r.type)}|${r.process_id}`, r.n);
  const inPeriod = new Map();
  for (const r of db.all(`SELECT COALESCE(u.type,'') type, c.process_id, COUNT(*) n FROM confirmations c JOIN units u ON u.id=c.unit_id
                          WHERE c.site_id=? AND c.cancelled_at IS NULL AND c.confirmed_date BETWEEN ? AND ? GROUP BY 1,2`, site.id, from, to)) inPeriod.set(`${typeKey(r.type)}|${r.process_id}`, r.n);
  const cumul = new Map();
  for (const r of db.all(`SELECT COALESCE(u.type,'') type, c.process_id, COUNT(*) n FROM confirmations c JOIN units u ON u.id=c.unit_id
                          WHERE c.site_id=? AND c.cancelled_at IS NULL AND c.confirmed_date <= ? GROUP BY 1,2`, site.id, to)) cumul.set(`${typeKey(r.type)}|${r.process_id}`, r.n);
  const types = [...new Set([...totals.keys()].map((k) => k.split('|')[0]))].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  const rows = [];
  let sum = 0; let sumCum = 0; let unpriced = 0;
  for (const t of types) {
    for (const p of procs) {
      const k = `${t}|${p.id}`;
      if (!totals.has(k)) continue;
      const price = prices.has(`${t === '(타입 없음)' ? '' : t}|${p.id}`) ? prices.get(`${t === '(타입 없음)' ? '' : t}|${p.id}`) : null;
      const n = inPeriod.get(k) || 0;
      const c = cumul.get(k) || 0;
      const amount = price === null ? null : Math.round(n * price);
      const amountCum = price === null ? null : Math.round(c * price);
      if (price === null && (n || c)) unpriced++;
      sum += amount || 0; sumCum += amountCum || 0;
      rows.push({ type: t, process_id: p.id, process: p.name, total: totals.get(k), period: n, cumulative: c, remaining: totals.get(k) - c, price, amount, amount_cum: amountCum });
    }
  }
  const byType = types.map((t) => {
    const r = rows.filter((x) => x.type === t);
    return { type: t, period: r.reduce((a, b) => a + b.period, 0), cumulative: r.reduce((a, b) => a + b.cumulative, 0), total: r.reduce((a, b) => a + b.total, 0), amount: r.reduce((a, b) => a + (b.amount || 0), 0), amount_cum: r.reduce((a, b) => a + (b.amount_cum || 0), 0) };
  });
  return { from, to, processes: procs, types, rows, by_type: byType, total: { amount: sum, amount_cum: sumCum }, unpriced };
}

export function directives(db, site, user, role) {
  const names = nameMap(db, site.id);
  const rows = db.all('SELECT * FROM directives WHERE site_id=? ORDER BY created_at DESC LIMIT 200', site.id)
    .filter((d) => role !== 'manager' || !d.to_user || d.to_user === user.id);
  const chiefs = db.all("SELECT user_id FROM members WHERE site_id=? AND role='manager' AND status='active'", site.id).map((r) => r.user_id);
  return rows.map((d) => {
    const reads = db.all('SELECT * FROM directive_reads WHERE directive_id=?', d.id).map((r) => ({ ...r, name: names.get(r.user_id) || '' }));
    const targets = d.to_user ? [d.to_user] : chiefs;
    return {
      ...d, urgent: !!d.urgent, by: names.get(d.created_by) || '', to_name: d.to_user ? names.get(d.to_user) || '' : '현장소장 모두',
      reads, unread: targets.filter((t) => !reads.some((r) => r.user_id === t)).map((t) => names.get(t) || ''),
      mine_read: reads.find((r) => r.user_id === user.id) || null,
    };
  });
}
