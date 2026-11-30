// 서버 기능 전체 흐름 테스트
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { startServer, client, fakeJpeg, sha, opId } from './helpers.js';

let S;
let master;
let siteId;
const P = {}; // 소공정 이름 → id
const U = {}; // '101-101' → unit id
const M = {}; // 이름 → { id(member), user_id, invite_token }
const C = {}; // 이름 → client

before(async () => {
  S = await startServer();
  master = client(S.base);
});
after(async () => { await S.close(); });

async function ops(c, list) {
  const r = await c.post(`/api/sites/${siteId}/ops`, { ops: list });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.results;
}
async function one(c, type, payload, extra = {}) {
  const [r] = await ops(c, [{ op_id: opId(), type, payload, client_time: Date.now(), ...extra }]);
  return r;
}
async function upload(c, seed, extraHeaders = {}) {
  const buf = fakeJpeg(seed);
  const id = `ph_${seed.replace(/[^A-Za-z0-9]/g, '')}${Date.now()}`;
  const r = await c.put(`/api/sites/${siteId}/photos/${id}`, buf, { 'content-type': 'image/jpeg', 'x-sha256': sha(buf), 'x-orig-sha256': sha(buf), 'x-taken-at': String(Date.now()), ...extraHeaders });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return id;
}

test('처음 설정과 로그인 보호', async () => {
  let r = await master.get('/api/setup');
  assert.equal(r.data.needs_setup, true);
  r = await master.post('/api/setup', { name: '도원마스터', email: 'boss@dowon.kr', password: 'dowon1234!' });
  assert.equal(r.status, 200);
  r = await master.post('/api/setup', { name: 'x', email: 'x@x.kr', password: '12345678' });
  assert.equal(r.status, 403, '두 번째 설정은 막혀야 함');
  // x-dw 헤더 없는 변경 요청은 거절
  const raw = await fetch(S.base + '/api/logout', { method: 'POST' });
  assert.equal(raw.status, 403);
  // 비밀번호 5회 틀리면 잠김
  const other = client(S.base);
  for (let i = 0; i < 5; i++) await other.post('/api/login', { login: 'boss@dowon.kr', password: 'wrong' });
  r = await other.post('/api/login', { login: 'boss@dowon.kr', password: 'dowon1234!' });
  assert.equal(r.status, 429);
});

test('현장 개설, 세대·물량·구성원 설정', async () => {
  let r = await master.post('/api/sites', { name: 'OO아파트 마루공사', trade: '마루', address: '서울', settle_day: 21, pay_basis: 'area' });
  assert.equal(r.status, 200);
  siteId = r.data.id;
  r = await master.get(`/api/sites/${siteId}/settings`);
  for (const p of r.data.processes) P[p.name] = p.id;
  assert.deepEqual(Object.keys(P), ['양중', '설치', '보양']);
  r = await master.get(`/api/sites/${siteId}/settings`);
  assert.equal(r.data.site.seq_order, 'complete', '공정 순서 지키기가 기본');
  // 아래 테스트들은 공정을 섞어서 올리므로 순서 규칙을 끄고, 순서 규칙은 따로 확인한다
  r = await master.put(`/api/sites/${siteId}/settings`, { lat: 37.5, lng: 127.0, radius_m: 500, seq_order: 'off' });
  assert.equal(r.status, 200);
  r = await master.post(`/api/sites/${siteId}/units`, { generate: { dongs: '101,102', floor_from: 1, floor_to: 6, line_from: 1, line_to: 2, type: '84A' } });
  assert.equal(r.data.added, 24);
  r = await master.get(`/api/sites/${siteId}/units`);
  for (const u of r.data.units) U[`${u.dong}-${u.ho}`] = u.id;
  assert.ok(U['101-401'] && U['102-602']);
  for (const [name, qty] of [['양중', 62.5], ['설치', 58.3], ['보양', 62.5]]) {
    r = await master.put(`/api/sites/${siteId}/quantities`, { by_type: { type: '84A', process_id: P[name], qty } });
    assert.equal(r.data.updated, 24);
  }
  r = await master.post(`/api/sites/${siteId}/members`, {
    members: [
      { name: '김작업', phone: '010-5555-0201', role: 'worker', process_ids: [P['양중'], P['설치'], P['보양']] },
      { name: '이작업', phone: '010-5555-0202', role: 'worker', process_ids: [P['설치']] },
      { name: '박관리', phone: '010-5555-0301', role: 'manager' },
    ],
  });
  assert.equal(r.data.created.length, 3);
  r = await master.get(`/api/sites/${siteId}/members`);
  for (const m of r.data.members) M[m.name] = m;
  // 이작업 예외 단가
  r = await master.put(`/api/sites/${siteId}/members/${M['이작업'].id}`, { prices: { [P['설치']]: 10000 } });
  assert.equal(r.status, 200);
});

test('초대 링크 + 뒤 4자리 로그인, 5회 틀리면 잠김', async () => {
  for (const name of ['김작업', '이작업', '박관리']) {
    C[name] = client(S.base);
    const info = await C[name].get(`/api/invite/${M[name].invite_token}`);
    assert.equal(info.data.name, name);
  }
  const bad = client(S.base);
  let r;
  for (let i = 0; i < 5; i++) r = await bad.post(`/api/invite/${M['이작업'].invite_token}/login`, { pin: '0000' });
  assert.equal(r.status, 429);
  r = await bad.post(`/api/invite/${M['이작업'].invite_token}/login`, { pin: '0202' });
  assert.equal(r.status, 429, '잠긴 동안은 맞는 번호도 거절');
  await master.put(`/api/sites/${siteId}/members/${M['이작업'].id}`, { unlock: true });
  for (const [name, pin] of [['김작업', '0201'], ['이작업', '0202'], ['박관리', '0301']]) {
    r = await C[name].post(`/api/invite/${M[name].invite_token}/login`, { pin });
    assert.equal(r.status, 200, name);
  }
  r = await C['김작업'].get('/api/me');
  assert.equal(r.data.sites[0].id, siteId);
});

test('출근: 반경 안 자동 승인, 밖이면 신청 → 관리자 승인', async () => {
  let r = await one(C['김작업'], 'checkin', { lat: 37.5005, lng: 127.0, accuracy: 20 });
  assert.equal(r.status, 'ok');
  assert.equal(r.result.attendance.status, 'approved');
  r = await one(C['이작업'], 'checkin', { lat: 37.6, lng: 127.0 });
  assert.equal(r.result.attendance.status, 'pending');
  const q = await C['박관리'].get(`/api/sites/${siteId}/queue?tab=attendance`);
  const pend = q.data.rows.find((x) => x.status === 'pending');
  r = await one(C['박관리'], 'checkin', { lat: 37.5, lng: 127.0 });
  assert.equal(r.result.attendance.status, 'approved');
  r = await one(C['박관리'], 'attendance_decide', { attendance_id: pend.attendance_id, approve: true });
  assert.equal(r.result.attendance.status, 'approved');
});

test('완료: 사진 필수, 같은 요청 재전송은 한 번만 반영, 사진이 늦으면 need_photo', async () => {
  // 사진 없이
  let r = await one(C['김작업'], 'complete', { unit_id: U['101-401'], process_id: P['양중'], photo_ids: [] });
  assert.equal(r.status, 'rejected');
  assert.match(r.error, /사진/);
  // 아직 안 올라간 사진
  r = await one(C['김작업'], 'complete', { unit_id: U['101-401'], process_id: P['양중'], photo_ids: ['ph_notuploaded123'] });
  assert.equal(r.status, 'need_photo');
  assert.deepEqual(r.missing, ['ph_notuploaded123']);
  // 정상
  const ph = await upload(C['김작업'], 'a1');
  const op = { op_id: opId(), type: 'complete', payload: { unit_id: U['101-401'], process_id: P['양중'], photo_ids: [ph] }, client_time: Date.now() };
  const [r1] = await ops(C['김작업'], [op]);
  assert.equal(r1.status, 'ok');
  const before = S.db.get('SELECT COUNT(*) n FROM events').n;
  const [r2] = await ops(C['김작업'], [op]); // 전파 끊겨서 다시 보냄
  assert.equal(r2.status, 'ok');
  assert.equal(r2.replay, true);
  assert.equal(S.db.get('SELECT COUNT(*) n FROM events').n, before, '재전송은 기록을 늘리지 않음');
  const d = await C['김작업'].get(`/api/sites/${siteId}/units/${U['101-401']}`);
  const it = d.data.items.find((x) => x.name === '양중');
  assert.equal(it.status, 1);
  assert.deepEqual(it.photos, [ph]);
});

test('사진: 깨진 전송은 거절, 같은 사진 재전송은 그대로 성공', async () => {
  const buf = fakeJpeg('bad');
  let r = await C['김작업'].put(`/api/sites/${siteId}/photos/ph_brokentest01`, buf, { 'content-type': 'image/jpeg', 'x-sha256': '0'.repeat(64) });
  assert.equal(r.status, 422);
  r = await C['김작업'].put(`/api/sites/${siteId}/photos/ph_brokentest01`, buf, { 'content-type': 'image/jpeg', 'x-sha256': sha(buf) });
  assert.equal(r.status, 200);
  r = await C['김작업'].put(`/api/sites/${siteId}/photos/ph_brokentest01`, buf, { 'content-type': 'image/jpeg', 'x-sha256': sha(buf) });
  assert.equal(r.data.existed, true);
  r = await C['김작업'].put(`/api/sites/${siteId}/photos/ph_brokentest01?thumb=1`, fakeJpeg('thumb'), { 'content-type': 'image/jpeg' });
  assert.equal(r.status, 200);
  r = await C['김작업'].get(`/api/sites/${siteId}/photos/ph_brokentest01`);
  assert.equal(r.status, 200);
  assert.equal(sha(r.data), sha(buf));
  // 다른 현장 사람은 볼 수 없음
  const stranger = client(S.base);
  r = await stranger.get(`/api/sites/${siteId}/photos/ph_brokentest01`);
  assert.equal(r.status, 401);
});

test('담당 아닌 소공정 완료는 거절되지만 내용과 사진은 기록에 남음', async () => {
  const ph = await upload(C['이작업'], 'b1');
  const r = await one(C['이작업'], 'complete', { unit_id: U['101-402'], process_id: P['양중'], photo_ids: [ph] });
  assert.equal(r.status, 'rejected');
  const ev = S.db.get("SELECT * FROM events WHERE type='op_rejected' ORDER BY id DESC LIMIT 1");
  assert.ok(ev);
  assert.equal(S.db.get('SELECT photo_id FROM event_photos WHERE event_id=?', ev.id).photo_id, ph);
});

test('보완 요청 → 내 할 일 → 다시 완료 → 배분 확인 후 확정', async () => {
  let r = await one(C['박관리'], 'fix_request', { unit_id: U['101-401'], process_id: P['양중'], content: '거실 창 쪽 이음부 1mm 틈', due: 'tomorrow' });
  assert.equal(r.status, 'ok');
  let h = await C['김작업'].get(`/api/sites/${siteId}/home`);
  assert.equal(h.data.todos[0].kind, 'fix');
  // 보완 열려 있으면 확정 안 됨
  r = await one(C['박관리'], 'confirm', { unit_id: U['101-401'], process_id: P['양중'] });
  assert.equal(r.status, 'rejected');
  const ph = await upload(C['김작업'], 'a2');
  r = await one(C['김작업'], 'complete', { unit_id: U['101-401'], process_id: P['양중'], photo_ids: [ph] });
  assert.equal(r.status, 'ok');
  assert.equal(r.result.redo, true);
  h = await C['김작업'].get(`/api/sites/${siteId}/home`);
  assert.equal(h.data.todos.filter((t) => t.kind === 'fix').length, 0);
  const q = await C['박관리'].get(`/api/sites/${siteId}/queue?tab=redone`);
  assert.equal(q.data.rows.length, 1);
  // 배분 합이 안 맞으면 거절
  r = await one(C['박관리'], 'confirm', { unit_id: U['101-401'], process_id: P['양중'], shares: [{ user_id: M['김작업'].user_id, alloc: 50 }] });
  assert.equal(r.status, 'rejected');
  assert.match(r.error, /배분 합/);
  r = await one(C['박관리'], 'confirm', { unit_id: U['101-401'], process_id: P['양중'], shares: [{ user_id: M['김작업'].user_id, alloc: 62.5 }] });
  assert.equal(r.status, 'ok');
  const c = S.db.get('SELECT * FROM confirmation_shares WHERE confirmation_id=?', r.result.confirmation_id);
  assert.equal(c.amount, Math.round(62.5 * 1500));
  // 확정 뒤 완료 취소 불가
  r = await one(C['김작업'], 'complete_cancel', { unit_id: U['101-401'], process_id: P['양중'] });
  assert.equal(r.status, 'rejected');
});

test('함께 한 사람 1/n 배분, 예외 단가, 세대 한 번에 확정(하나라도 틀리면 전부 취소)', async () => {
  const ph1 = await upload(C['김작업'], 'c1');
  let r = await one(C['김작업'], 'complete', { unit_id: U['101-402'], process_id: P['설치'], photo_ids: [ph1], coworkers: [M['이작업'].user_id] });
  assert.equal(r.status, 'ok');
  const ph2 = await upload(C['김작업'], 'c2');
  r = await one(C['김작업'], 'complete', { unit_id: U['101-402'], process_id: P['보양'], photo_ids: [ph2] });
  assert.equal(r.status, 'ok');
  // 보양 배분이 틀렸으면 설치도 확정되지 않아야 함
  r = await one(C['박관리'], 'confirm_bulk', {
    unit_id: U['101-402'],
    items: [
      { process_id: P['설치'], shares: [{ user_id: M['김작업'].user_id, alloc: 29.2 }, { user_id: M['이작업'].user_id, alloc: 29.1 }] },
      { process_id: P['보양'], shares: [{ user_id: M['김작업'].user_id, alloc: 1 }] },
    ],
  });
  assert.equal(r.status, 'rejected');
  assert.equal(S.db.get('SELECT status FROM ups WHERE unit_id=? AND process_id=?', U['101-402'], P['설치']).status, 1);
  r = await one(C['박관리'], 'confirm_bulk', {
    unit_id: U['101-402'],
    items: [
      { process_id: P['설치'], shares: [{ user_id: M['김작업'].user_id, alloc: 29.2 }, { user_id: M['이작업'].user_id, alloc: 29.1 }] },
      { process_id: P['보양'], shares: [{ user_id: M['김작업'].user_id, alloc: 62.5 }] },
    ],
  });
  assert.equal(r.status, 'ok');
  const lee = S.db.get('SELECT s.* FROM confirmation_shares s JOIN confirmations c ON c.id=s.confirmation_id WHERE s.user_id=? AND c.process_id=?', M['이작업'].user_id, P['설치']);
  assert.equal(lee.unit_price, 10000);
  assert.equal(lee.amount, 291000);
});

test('작업불가 → 작업 가능 → 내 할 일 → 완료하면 닫힘', async () => {
  let r = await one(C['김작업'], 'block', { unit_id: U['101-501'], process_id: P['양중'], reason: '자재 미입고', memo: '' });
  assert.equal(r.status, 'ok');
  const boot = await C['김작업'].get(`/api/sites/${siteId}/bootstrap`);
  const row = boot.data.ups.find((x) => x[0] === U['101-501'] && x[1] === P['양중']);
  assert.equal(row[2], 0, '상태는 미시공 그대로');
  assert.ok(row[5] & 1, '불가 꼬리표');
  r = await one(C['박관리'], 'allow_work', { block_id: r.result.block_id, memo: '' });
  assert.equal(r.status, 'rejected', '협의 내용 필수');
  const bid = S.db.get("SELECT id FROM blocks WHERE status='open'").id;
  r = await one(C['박관리'], 'allow_work', { block_id: bid, memo: '엘리베이터 점검 끝. 오늘 오후 양중 가능' });
  assert.equal(r.status, 'ok');
  let h = await C['김작업'].get(`/api/sites/${siteId}/home`);
  assert.ok(h.data.todos.some((t) => t.kind === 'allowed'));
  const ph = await upload(C['김작업'], 'd1');
  r = await one(C['김작업'], 'complete', { unit_id: U['101-501'], process_id: P['양중'], photo_ids: [ph] });
  assert.equal(r.status, 'ok');
  h = await C['김작업'].get(`/api/sites/${siteId}/home`);
  assert.ok(!h.data.todos.some((t) => t.kind === 'allowed'));
});

test('작업지시: 모두에게 → 각자 완료 → 완료 확인, 지시에는 금액 없음', async () => {
  let r = await one(C['박관리'], 'wo_create', { unit_query: '', content: '102동 지하 1층 자재 적치 구역 정리 후 사진 남겨 주세요', due: 'tomorrow', assignee: 'all', urgent: true });
  assert.equal(r.status, 'ok');
  const wo = r.result.workorder_id;
  r = await one(C['김작업'], 'wo_ack', { workorder_id: wo });
  assert.equal(r.status, 'ok');
  const p1 = await upload(C['김작업'], 'e1');
  r = await one(C['김작업'], 'wo_complete', { workorder_id: wo, photo_ids: [p1] });
  assert.equal(r.result.all_done, false);
  r = await one(C['박관리'], 'wo_confirm_done', { workorder_id: wo });
  assert.equal(r.status, 'rejected', '전원 완료 전에는 확인 불가');
  const p2 = await upload(C['이작업'], 'e2');
  r = await one(C['이작업'], 'wo_complete', { workorder_id: wo, photo_ids: [p2] });
  assert.equal(r.result.all_done, true);
  r = await one(C['박관리'], 'wo_fix_request', { workorder_id: wo, content: '구석 정리 더' });
  assert.equal(r.status, 'ok');
  let h = await C['이작업'].get(`/api/sites/${siteId}/home`);
  assert.ok(h.data.todos.some((t) => t.kind === 'fix' && t.workorder_id === wo));
  const p3 = await upload(C['이작업'], 'e3');
  await one(C['이작업'], 'wo_complete', { workorder_id: wo, photo_ids: [p3] });
  const p4 = await upload(C['김작업'], 'e4');
  await one(C['김작업'], 'wo_complete', { workorder_id: wo, photo_ids: [p4] });
  r = await one(C['박관리'], 'wo_confirm_done', { workorder_id: wo });
  assert.equal(r.status, 'ok');
  h = await C['이작업'].get(`/api/sites/${siteId}/home`);
  assert.equal(h.data.todos.filter((t) => t.workorder_id === wo).length, 0);
  // 동호수로 지시
  r = await one(C['박관리'], 'wo_create', { unit_query: '101 601', content: '걸레받이 재시공', due: '3days', assignee: M['김작업'].user_id });
  assert.equal(r.status, 'ok');
  const w = S.db.get('SELECT unit_id FROM workorders WHERE id=?', r.result.workorder_id);
  assert.equal(w.unit_id, U['101-601']);
});

test('작업지시 추적: 올린 현장소장이 미확인·미조치·작업불가·기한 지남을 본다', async () => {
  let r = await one(C['박관리'], 'wo_create', { content: '자재 정리', due: 'today', assignee: 'all' });
  const wo = r.result.workorder_id;
  const track = async () => {
    const h = await C['박관리'].get(`/api/sites/${siteId}/home`);
    return { sent: h.data.wo_sent, row: h.data.wo_sent.rows.find((x) => x.workorder_id === wo), counts: h.data.manager };
  };
  let t = await track();
  assert.ok(t.row, '내가 올린 작업지시에 보임');
  assert.equal(t.row.summary.unacked, t.row.summary.total);
  assert.equal(t.row.flag, 'unacked');
  assert.ok(t.sent.summary.unacked >= 1);
  assert.ok(t.counts.wo_unacked >= 1);
  await one(C['김작업'], 'wo_ack', { workorder_id: wo });
  t = await track();
  assert.equal(t.row.assignees.find((a) => a.name === '김작업').state, 'acked');
  assert.equal(t.row.assignees.find((a) => a.name === '이작업').state, 'unacked');
  assert.equal(t.row.summary.untouched, 1);
  await one(C['이작업'], 'wo_block', { workorder_id: wo, reason: '자재 미입고' });
  t = await track();
  assert.equal(t.row.assignees.find((a) => a.name === '이작업').state, 'blocked');
  assert.equal(t.row.flag, 'blocked');
  // 기한 지남
  S.db.run("UPDATE workorders SET due_date='2000-01-01' WHERE id=?", wo);
  const q = await C['박관리'].get(`/api/sites/${siteId}/queue?tab=wo`);
  const row = q.data.rows.find((x) => x.workorder_id === wo);
  assert.equal(row.overdue, true);
  assert.ok(q.data.counts.wo_overdue >= 1);
  const d = await C['박관리'].get(`/api/sites/${siteId}/workorders/${wo}`);
  assert.equal(d.data.track.overdue, true);
  assert.equal(d.data.assignees.find((a) => a.name === '김작업').label, '확인·미조치');
  await one(C['박관리'], 'wo_cancel', { workorder_id: wo, reason: '테스트 정리' });
  const c = await C['박관리'].get(`/api/sites/${siteId}/queue?tab=wo_closed`);
  assert.equal(c.data.rows.find((x) => x.workorder_id === wo).flag, 'cancelled');
});

test('출근 반려되면 완료를 올릴 수 없음, 마스터는 현장 작업을 못 함', async () => {
  const w3 = await master.post(`/api/sites/${siteId}/members`, { name: '최작업', phone: '010-5555-0203', role: 'worker' });
  const m = (await master.get(`/api/sites/${siteId}/members`)).data.members.find((x) => x.name === '최작업');
  const c = client(S.base);
  await c.post(`/api/invite/${m.invite_token}/login`, { pin: '0203' });
  let r = await one(c, 'complete', { unit_id: U['102-101'], process_id: P['양중'], photo_ids: [] });
  assert.equal(r.code, 'need_checkin');
  r = await one(c, 'checkin', {});
  assert.equal(r.result.attendance.status, 'pending');
  r = await one(C['박관리'], 'attendance_decide', { attendance_id: r.result.attendance.id, approve: false, note: '현장 미확인' });
  const ph = await upload(c, 'f1');
  r = await one(c, 'complete', { unit_id: U['102-101'], process_id: P['양중'], photo_ids: [ph] });
  assert.equal(r.code, 'checkin_rejected');
  r = await one(master, 'complete', { unit_id: U['102-101'], process_id: P['양중'], photo_ids: [ph] });
  assert.equal(r.status, 'rejected');
  assert.ok(w3.status === 200);
});

test('확정 취소(사유 필수) → 인건비에서 빠지고 취소 내역에 남음', async () => {
  let r = await one(master, 'confirm_cancel', { unit_id: U['101-402'], process_id: P['보양'], reason: '' });
  assert.equal(r.status, 'rejected');
  r = await one(master, 'confirm_cancel', { unit_id: U['101-402'], process_id: P['보양'], reason: '물량 재확인 필요' }, {});
  assert.equal(r.status, 'ok');
  const pay = await master.get(`/api/sites/${siteId}/payroll?period=this`);
  const kim = pay.data.rows.find((x) => x.name === '김작업');
  assert.equal(kim.amount, Math.round(62.5 * 1500) + Math.round(29.2 * 9000));
  assert.equal(kim.confirmed, 2);
  // 관리자는 인건비를 볼 수 없음
  r = await C['박관리'].get(`/api/sites/${siteId}/payroll`);
  assert.equal(r.status, 403);
  // 작업자에게 금액은 기본으로 숨김
  r = await C['김작업'].get(`/api/sites/${siteId}/my-records?period=this`);
  assert.equal(r.data.amount, undefined);
  assert.equal(r.data.confirmed_items, 2);
  await master.put(`/api/sites/${siteId}/settings`, { show_amount_to_worker: true });
  r = await C['김작업'].get(`/api/sites/${siteId}/my-records?period=this`);
  assert.equal(r.data.amount, kim.amount);
});

test('대시보드·처리한 내역·앨범·주의 세대', async () => {
  const d = await C['박관리'].get(`/api/sites/${siteId}/dashboard`);
  assert.equal(d.status, 200);
  assert.equal(d.data.total, 24 * 3);
  assert.equal(d.data.confirmed, 2);
  const hist = await C['박관리'].get(`/api/sites/${siteId}/history`);
  assert.ok(hist.data.rows.some((r) => r.type === 'confirm_cancel'));
  assert.ok(hist.data.rows.some((r) => r.type === 'fix_request' && r.worker === '김작업' && r.reviewer === '박관리'));
  const al = await C['박관리'].get(`/api/sites/${siteId}/album?kind=complete`);
  assert.ok(al.data.items.length >= 4);
});

test('엑셀 5시트, 전체 기록 백업, 준공 정리 ZIP, 세대 엑셀 왕복', async () => {
  let r = await master.get(`/api/sites/${siteId}/payroll.xlsx?period=this`);
  assert.equal(r.status, 200);
  let wb = new ExcelJS.Workbook();
  await wb.xlsx.load(r.data);
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['지급요약', '세대별 내역', '확정 취소 내역', '출근달력', '작업지시 내역']);
  assert.match(String(wb.getWorksheet('지급요약').getCell('A2').value), /노임대장/);
  r = await master.get(`/api/sites/${siteId}/backup.xlsx`);
  wb = new ExcelJS.Workbook();
  await wb.xlsx.load(r.data);
  assert.ok(wb.getWorksheet('기록').rowCount > 20);
  r = await master.get(`/api/sites/${siteId}/album.zip?dong=101`);
  assert.equal(r.status, 200);
  assert.equal(r.data.slice(0, 2).toString(), 'PK');
  r = await master.get(`/api/sites/${siteId}/units.xlsx`);
  const imp = await master.post(`/api/sites/${siteId}/units/import`, r.data, { 'content-type': 'application/octet-stream' });
  assert.equal(imp.status, 200, JSON.stringify(imp.data));
  assert.equal(imp.data.updated, 24);
  assert.equal(imp.data.quantities, 72);
  r = await master.get(`/api/sites/${siteId}/attendance.xlsx?period=this`);
  assert.equal(r.status, 200);
});

test('기록은 지울 수 없고 위·변조는 검사에서 드러남, 백업 동작', async () => {
  assert.throws(() => S.db.run('DELETE FROM events WHERE id=1'), /append-only/);
  assert.throws(() => S.db.run("UPDATE events SET payload='{}' WHERE id=1"), /append-only/);
  assert.throws(() => S.db.run('DELETE FROM photos'), /never deleted/);
  let v = await master.get('/api/admin/verify?deep=1');
  assert.equal(v.data.chain.broken, 0);
  assert.equal(v.data.photos.missing, 0);
  assert.equal(v.data.photos.corrupt, 0);
  const b = S.backup.run();
  assert.ok(b.size > 0);
  assert.ok(b.photos_copied > 0);
  // 트리거를 끄고 몰래 고쳐도 사슬 검사에서 걸린다
  S.db.exec('DROP TRIGGER events_no_update');
  S.db.run("UPDATE events SET payload='{\"x\":1}' WHERE id=5");
  v = await master.get('/api/admin/verify');
  assert.ok(v.data.chain.broken >= 1);
});

test('가입 링크: 명단에 있으면 바로, 없으면 가입 요청 → 관리자 승인', async () => {
  const s = (await master.get(`/api/sites/${siteId}/members`)).data;
  const c = client(S.base);
  let r = await c.post(`/api/join/${s.join_code}`, { name: '김작업', phone: '010-5555-0201' });
  assert.equal(r.data.status, 'joined');
  const n = client(S.base);
  r = await n.post(`/api/join/${s.join_code}`, { name: '신입', phone: '010-7777-8888' });
  assert.equal(r.data.status, 'pending');
  const tok = r.data.request_token;
  r = await n.post(`/api/join-status/${tok}`, {});
  assert.equal(r.data.status, 'pending');
  const pend = (await C['박관리'].get(`/api/sites/${siteId}/members`)).data.members.find((m) => m.status === 'pending');
  r = await C['박관리'].put(`/api/sites/${siteId}/members/${pend.id}`, { status: 'active', role: 'manager' });
  assert.equal(r.status, 403, '현장소장은 현장소장 권한으로 승인할 수 없음');
  r = await C['박관리'].put(`/api/sites/${siteId}/members/${pend.id}`, { status: 'active' });
  assert.equal(r.status, 200);
  const row = S.db.get('SELECT role FROM members WHERE id=?', pend.id);
  assert.equal(row.role, 'worker', '현장소장은 작업자 권한으로만 승인');
  r = await n.post(`/api/join-status/${tok}`, {});
  assert.equal(r.data.status, 'active');
  r = await n.get('/api/me');
  assert.equal(r.data.user.name, '신입');
});

test('폰 보관함 파일 복구: 사진과 동작을 반영하고, 다시 넣어도 중복 없음', async () => {
  const kimUser = S.db.get("SELECT id, name FROM users WHERE name='김작업'");
  const buf = fakeJpeg('import1');
  const pid = 'ph_importtest0001';
  const file = {
    user: { id: kimUser.id, name: kimUser.name },
    photos: [{ id: pid, site_id: siteId, blob: `data:image/jpeg;base64,${buf.toString('base64')}`, taken_at: Date.now() }],
    outbox: [{ op_id: 'op_import_test_0001', site_id: siteId, type: 'complete', status: 'pending', created_at: Date.now(), client_time: Date.now(),
      payload: { unit_id: U['102-301'], process_id: P['양중'], photo_ids: [pid] } }],
  };
  let r = await master.post('/api/admin/import-outbox', file);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.photos, 1);
  assert.equal(r.data.ok, 1);
  assert.equal(S.db.get('SELECT status FROM ups WHERE unit_id=? AND process_id=?', U['102-301'], P['양중']).status, 1);
  r = await master.post('/api/admin/import-outbox', file);
  assert.equal(r.data.photos, 0);
  assert.equal(r.data.replay, 1);
});

test('옵션표: 제목 줄 위치·병합된 동·「103동」「101호」 표기·합계 줄을 자동으로 읽고 공구를 만든다', async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('옵션표');
  ws.addRow(['OO아파트 세대별 옵션 현황']);
  ws.addRow(['작성일 2026-11-18']);
  ws.addRow(['NO', '동', '호수', 'TYPE', '확장여부', '마감 색상', '유상옵션']);
  const data = [];
  for (const d of ['103', '104']) for (const ho of ['101', '102', '201', '202']) data.push([d, ho]);
  data.forEach(([d, ho], i) => ws.addRow([i + 1, `${d}동`, `${ho}호`, i % 2 ? '84B' : '84A', i % 4 < 2 ? '확장형' : '기본형', '오크', i === 0 ? '시스템에어컨' : '']));
  ws.mergeCells('B4:B7'); // 103동 병합
  ws.mergeCells('B8:B11'); // 104동 병합
  ws.addRow(['', '합계', '', '', '', '', '']);
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const opts = (o) => ({ 'content-type': 'application/octet-stream', 'x-opts': encodeURIComponent(JSON.stringify(o)) });
  let r = await master.post(`/api/sites/${siteId}/options/preview`, buf, opts({}));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.header_row, 2);
  assert.equal(r.data.unit_count, 8);
  assert.deepEqual(r.data.dongs, ['103', '104']);
  assert.ok(r.data.map.struct_opt !== undefined && r.data.map.color !== undefined && r.data.map.extra_opt !== undefined);
  r = await master.post(`/api/sites/${siteId}/options/import`, buf, opts({ ...r.data, units: undefined, sample: undefined, gonggu_rule: { mode: 'split', count: 2 } }));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.added, 8);
  assert.deepEqual(r.data.gonggu.sort(), ['1공구', '2공구']);
  const u = S.db.get("SELECT * FROM units WHERE site_id=? AND dong='104' AND ho='202'", siteId);
  assert.equal(u.gonggu, '2공구');
  assert.equal(u.struct_opt, '기본형');
  assert.equal(u.color, '오크');
  // 타입 × 구조옵션 묶음으로 물량
  const g = await master.get(`/api/sites/${siteId}/qty-groups`);
  const grp = g.data.groups.find((x) => x.type === '84A' && x.struct_opt === '확장형');
  assert.ok(grp && grp.n >= 2);
  r = await master.put(`/api/sites/${siteId}/quantities`, { by_type: { type: '84A', struct_opt: '확장형', process_id: P['설치'], qty: 66.1 } });
  assert.equal(r.data.updated, grp.n);
  assert.equal(S.db.get('SELECT qty FROM quantities WHERE unit_id=? AND process_id=?', S.db.get("SELECT id FROM units WHERE site_id=? AND dong='103' AND ho='101'", siteId).id, P['설치']).qty, 66.1);
  // 열이 없는 파일을 다시 넣어도 이미 있는 색상·공구는 지워지지 않는다
  const ws2 = new ExcelJS.Workbook();
  ws2.addWorksheet('s').addRows([['동호수', '타입'], ['104-202', '84C']]);
  r = await master.post(`/api/sites/${siteId}/options/import`, Buffer.from(await ws2.xlsx.writeBuffer()), opts({ gonggu_rule: { mode: 'none' } }));
  assert.equal(r.data.updated, 1);
  const u2 = S.db.get("SELECT * FROM units WHERE site_id=? AND dong='104' AND ho='202'", siteId);
  assert.equal(u2.type, '84C');
  assert.equal(u2.color, '오크');
  assert.equal(u2.gonggu, '2공구');
});

test('옵션표: 한글 엑셀이 저장한 CSV(EUC-KR) 와 「101동 1503호」 한 칸 표기', async () => {
  const csv = '세대,타입,공구\r\n105동 1501호,59A,3공구\r\n105동 1502호,59B,3공구\r\n';
  const buf = Buffer.from(new TextEncoder().encode(csv)); // UTF-8 먼저
  let r = await master.post(`/api/sites/${siteId}/options/preview`, buf, { 'content-type': 'application/octet-stream' });
  assert.equal(r.data.unit_count, 2);
  assert.equal(r.data.units[0].dong, '105');
  assert.equal(r.data.units[0].ho, '1501');
  assert.equal(r.data.units[0].gonggu, '3공구');
  const { execFileSync } = await import('node:child_process');
  const euckr = execFileSync('iconv', ['-f', 'UTF-8', '-t', 'CP949'], { input: csv });
  r = await master.post(`/api/sites/${siteId}/options/preview`, euckr, { 'content-type': 'application/octet-stream' });
  assert.equal(r.data.unit_count, 2);
  assert.equal(r.data.units[1].type, '59B');
});

test('갤러리 사진: 올릴 수 있고 앨범·기록에 「갤러리 사진」으로 표시된다', async () => {
  const ph = await upload(C['김작업'], 'gal1', { 'x-source': 'gallery' });
  assert.equal(S.db.get('SELECT source FROM photos WHERE id=?', ph).source, 'gallery');
  const r = await one(C['김작업'], 'complete', { unit_id: U['102-302'], process_id: P['양중'], photo_ids: [ph] });
  assert.equal(r.status, 'ok');
  const al = await master.get(`/api/sites/${siteId}/album?source=gallery`);
  assert.ok(al.data.items.some((x) => x.photo_id === ph && x.warns.includes('갤러리 사진')));
});

test('공정 순서: 양중 → 설치 → 보양, 앞 공정이 안 끝나면 다음 공정 완료 불가', async () => {
  await master.put(`/api/sites/${siteId}/settings`, { seq_order: 'complete' });
  const u = U['102-601'];
  let r = await one(C['김작업'], 'complete', { unit_id: u, process_id: P['설치'], photo_ids: [await upload(C['김작업'], 's1')] });
  assert.equal(r.status, 'rejected');
  assert.equal(r.code, 'seq_order');
  assert.match(r.error, /양중/);
  // 현장소장이 대신 올려도 마찬가지
  r = await one(C['박관리'], 'complete', { unit_id: u, process_id: P['보양'], photo_ids: [await upload(C['박관리'], 's2')], worker_ids: [M['김작업'].user_id] });
  assert.equal(r.code, 'seq_order');
  r = await one(C['김작업'], 'complete', { unit_id: u, process_id: P['양중'], photo_ids: [await upload(C['김작업'], 's3')] });
  assert.equal(r.status, 'ok');
  r = await one(C['김작업'], 'complete', { unit_id: u, process_id: P['설치'], photo_ids: [await upload(C['김작업'], 's4')] });
  assert.equal(r.status, 'ok', JSON.stringify(r));
  // 설치가 완료된 상태에서 양중 완료 취소는 막힘
  r = await one(C['김작업'], 'complete_cancel', { unit_id: u, process_id: P['양중'] });
  assert.equal(r.code, 'seq_order');
  // 해당 없음은 건너뛴다: 102-602 양중을 해당 없음으로 → 설치 바로 가능
  S.db.run('UPDATE ups SET na=1 WHERE unit_id=? AND process_id=?', U['102-602'], P['양중']);
  r = await one(C['김작업'], 'complete', { unit_id: U['102-602'], process_id: P['설치'], photo_ids: [await upload(C['김작업'], 's5')] });
  assert.equal(r.status, 'ok');
  // 확정 기준: 설치가 확정돼야 보양 가능
  await master.put(`/api/sites/${siteId}/settings`, { seq_order: 'confirm' });
  r = await one(C['김작업'], 'complete', { unit_id: u, process_id: P['보양'], photo_ids: [await upload(C['김작업'], 's6')] });
  assert.equal(r.code, 'seq_order');
  assert.match(r.error, /확정/);
  await master.put(`/api/sites/${siteId}/settings`, { seq_order: 'off' });
  r = await one(C['김작업'], 'complete', { unit_id: u, process_id: P['보양'], photo_ids: [await upload(C['김작업'], 's7')] });
  assert.equal(r.status, 'ok');
});

test('세대수 기준: 함께 한 세대는 1세대를 똑같이 나누고, 관리자가 대신 올린 완료는 관리자를 빼고 배분', async () => {
  await master.put(`/api/sites/${siteId}/settings`, { pay_basis: 'unit' });
  await master.put(`/api/sites/${siteId}/processes/${P['보양']}`, { base_price: 20000 });
  // 작업자 둘이 함께
  let ph = await upload(C['김작업'], 'u1');
  let r = await one(C['김작업'], 'complete', { unit_id: U['102-401'], process_id: P['보양'], photo_ids: [ph], coworkers: [M['이작업'].user_id] });
  assert.equal(r.status, 'ok');
  r = await one(C['박관리'], 'confirm', { unit_id: U['102-401'], process_id: P['보양'] });
  assert.equal(r.status, 'ok', JSON.stringify(r));
  const sh = S.db.all('SELECT * FROM confirmation_shares WHERE confirmation_id=? ORDER BY alloc DESC', r.result.confirmation_id);
  assert.deepEqual(sh.map((x) => x.alloc), [0.5, 0.5]);
  assert.equal(sh[0].amount, 10000);
  // 합이 1세대가 아니면 거절
  ph = await upload(C['김작업'], 'u2');
  await one(C['김작업'], 'complete', { unit_id: U['102-402'], process_id: P['보양'], photo_ids: [ph] });
  r = await one(C['박관리'], 'confirm', { unit_id: U['102-402'], process_id: P['보양'], shares: [{ user_id: M['김작업'].user_id, alloc: 0.5 }] });
  assert.equal(r.status, 'rejected');
  r = await one(C['박관리'], 'confirm', { unit_id: U['102-402'], process_id: P['보양'], shares: [{ user_id: M['김작업'].user_id, alloc: 1 }] });
  assert.equal(r.status, 'ok');
  // 관리자가 작업자 대신 완료 → 완료자는 작업자, 관리자는 배분에 없음
  ph = await upload(C['박관리'], 'u3');
  r = await one(C['박관리'], 'complete', { unit_id: U['102-501'], process_id: P['보양'], photo_ids: [ph], worker_ids: [M['이작업'].user_id, M['김작업'].user_id] });
  assert.equal(r.status, 'ok', JSON.stringify(r));
  const ups = S.db.get('SELECT * FROM ups WHERE unit_id=? AND process_id=?', U['102-501'], P['보양']);
  assert.equal(ups.completed_by, M['이작업'].user_id);
  r = await one(C['박관리'], 'confirm', { unit_id: U['102-501'], process_id: P['보양'] });
  const sh2 = S.db.all('SELECT user_id, alloc FROM confirmation_shares WHERE confirmation_id=?', r.result.confirmation_id);
  assert.equal(sh2.length, 2);
  assert.ok(!sh2.some((x) => x.user_id === M['박관리'].user_id), '관리자는 배분에서 빠짐');
  // 작업자를 안 고르면 거절
  ph = await upload(C['박관리'], 'u4');
  r = await one(C['박관리'], 'complete', { unit_id: U['102-502'], process_id: P['보양'], photo_ids: [ph], worker_ids: [] });
  assert.equal(r.status, 'rejected');
  const pay = await master.get(`/api/sites/${siteId}/payroll?period=this`);
  assert.equal(pay.data.basis, 'unit');
});

test('관리자(본사): 현장소장에게 전달사항 → 현장소장 확인·답장, 관리자는 현장 처리(확정 등)를 못 함', async () => {
  let r = await master.post(`/api/sites/${siteId}/members`, { name: '최관리', phone: '010-5555-0401', role: 'admin' });
  assert.equal(r.status, 200);
  const adm = (await master.get(`/api/sites/${siteId}/members`)).data.members.find((m) => m.name === '최관리');
  assert.equal(adm.role, 'admin');
  const A = client(S.base);
  r = await A.post(`/api/invite/${adm.invite_token}/login`, { pin: '0401' });
  assert.equal(r.status, 200);
  // 보기는 됨
  for (const u of ['dashboard', 'stats', 'queue?tab=review', 'history', 'album', 'attendance']) {
    r = await A.get(`/api/sites/${siteId}/${u}`);
    assert.equal(r.status, 200, u);
  }
  r = await A.get(`/api/sites/${siteId}/payroll`);
  assert.equal(r.status, 403, '인건비는 마스터만');
  // 현장 처리는 안 됨
  r = await one(A, 'confirm', { unit_id: U['102-302'], process_id: P['양중'] });
  assert.equal(r.status, 'rejected');
  r = await one(A, 'wo_create', { content: 'x' });
  assert.equal(r.status, 'rejected');
  // 전달사항
  r = await one(A, 'directive_create', { title: '자재 반입 일정', body: '다음 주 화요일 오전 마루 자재 반입. 양중 인원 확보 바랍니다.', due: 'tomorrow', urgent: true });
  assert.equal(r.status, 'ok');
  const did = r.result.directive_id;
  let h = await C['박관리'].get(`/api/sites/${siteId}/home`);
  assert.ok(h.data.directives.some((d) => d.id === did && !d.mine_read));
  r = await one(C['박관리'], 'directive_ack', { directive_id: did, reply: '인원 3명 확보했습니다.' });
  assert.equal(r.status, 'ok');
  const list = await A.get(`/api/sites/${siteId}/directives`);
  const d = list.data.rows.find((x) => x.id === did);
  assert.equal(d.reads[0].reply, '인원 3명 확보했습니다.');
  assert.equal(d.unread.length, 0);
  // 작업자는 전달사항을 볼 수 없음
  r = await C['김작업'].get(`/api/sites/${siteId}/directives`);
  assert.equal(r.status, 403);
  // 공지는 관리자도 올림
  r = await one(A, 'notice_create', { title: '본사 공지', body: '안전 점검' });
  assert.equal(r.status, 'ok');
});

test('현황·통계: 총 세대, 타입별·동별 완료·잔여, 시공현황표', async () => {
  const r = await C['박관리'].get(`/api/sites/${siteId}/stats`);
  assert.equal(r.status, 200);
  const d = r.data;
  const total = S.db.get('SELECT COUNT(*) n FROM units WHERE site_id=? AND excluded=0', siteId).n;
  assert.equal(d.total, total);
  assert.equal(d.by_dong.reduce((a, b) => a + b.total, 0), total);
  assert.equal(d.by_type.reduce((a, b) => a + b.total, 0), total);
  assert.equal(d.done + d.progress + d.todo, total);
  assert.equal(d.remaining, total - d.done);
  // 101-101 은 앞에서 양중만 확정 → 완료 세대 아님, 진행 중
  const b101 = d.by_dong.find((x) => x.dong === '101');
  assert.ok(b101.progress >= 1);
  assert.ok(d.matrix.some((m) => m.confirmed > 0));
});

test('시공비 정산: 타입 × 소공정 단가 × 확정 세대수, 엑셀 4시트', async () => {
  const r0 = await master.get(`/api/sites/${siteId}/contract?period=this`);
  assert.equal(r0.status, 200);
  const row = r0.data.rows.find((x) => x.period > 0);
  assert.ok(row, '이번 기간 확정이 있어야 함');
  let r = await master.put(`/api/sites/${siteId}/type-prices`, { items: [{ type: row.type, process_id: row.process_id, price: 120000 }] });
  assert.equal(r.status, 200);
  r = await master.get(`/api/sites/${siteId}/contract?period=this`);
  const row2 = r.data.rows.find((x) => x.type === row.type && x.process_id === row.process_id);
  assert.equal(row2.amount, row.period * 120000);
  assert.ok(r.data.total.amount >= row2.amount);
  r = await C['박관리'].get(`/api/sites/${siteId}/contract`);
  assert.equal(r.status, 403, '시공비는 마스터만');
  r = await master.get(`/api/sites/${siteId}/contract.xlsx?period=all`);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(r.data);
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['타입별 시공비', '타입×소공정', '시공현황표', '동별 현황']);
});

test('회원가입 → 현장 코드로 참여 요청 → 한 번에 승인(권한 선택) → 권한 변경·빼기·다시 넣기', async () => {
  const code = (await master.get(`/api/sites/${siteId}/members`)).data.join_code;
  // 새 회원가입
  const a = client(S.base);
  let r = await a.post('/api/signup', { name: '정소장', phone: '010-7777-0001', password: '1234' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await a.post('/api/signup', { name: '정소장', phone: '010-7777-0001', password: '9999' })).status, 409, '같은 번호 두 번 가입 불가');
  // 로그아웃 후 전화번호 + 비밀번호로 로그인
  const a2 = client(S.base);
  r = await a2.post('/api/login', { login: '010-7777-0001', password: '1234' });
  assert.equal(r.status, 200);
  // 회원은 이름·번호 없이 버튼 하나로 참여 요청 (희망: 현장소장)
  r = await a2.post(`/api/join/${code}`, { role: 'manager' });
  assert.equal(r.data.status, 'pending');
  let me = await a2.get('/api/me');
  assert.equal(me.data.pending[0].wish_role, 'manager');
  assert.equal((await a2.get(`/api/sites/${siteId}/home`)).status, 403, '승인 전에는 못 들어감');
  // 현장소장·마스터에게 가입 요청 수
  me = await C['박관리'].get('/api/me');
  assert.ok(me.data.sites.find((s) => s.id === siteId).join_pending >= 1);
  const mem = (await master.get(`/api/sites/${siteId}/members`)).data.members.find((m) => m.name === '정소장');
  assert.equal(mem.status, 'pending');
  assert.equal(mem.wish_role, 'manager');
  // 현장소장은 현장소장으로 승인 못 함
  r = await C['박관리'].put(`/api/sites/${siteId}/members/${mem.id}`, { status: 'active', role: 'manager' });
  assert.equal(r.status, 403);
  // 마스터: 버튼 하나로 현장소장 승인
  r = await master.put(`/api/sites/${siteId}/members/${mem.id}`, { status: 'active', role: 'manager' });
  assert.equal(r.status, 200);
  me = await a2.get('/api/me');
  assert.equal(me.data.sites.find((s) => s.id === siteId).role, 'manager');
  assert.equal(me.data.pending.length, 0);
  // 권한 변경 (마스터)
  await master.put(`/api/sites/${siteId}/members/${mem.id}`, { role: 'worker' });
  assert.equal((await a2.get('/api/me')).data.sites.find((s) => s.id === siteId).role, 'worker');
  // 현장소장이 작업자 빼기 → 바로 못 들어감, 기록은 남음 → 다시 넣기
  r = await C['박관리'].put(`/api/sites/${siteId}/members/${mem.id}`, { status: 'removed' });
  assert.equal(r.status, 200);
  assert.equal((await a2.get(`/api/sites/${siteId}/home`)).status, 403);
  const all = await master.get(`/api/sites/${siteId}/members?all=1`);
  assert.equal(all.data.members.find((m) => m.id === mem.id).status, 'removed');
  r = await C['박관리'].put(`/api/sites/${siteId}/members/${mem.id}`, { status: 'active' });
  assert.equal(r.status, 200);
  assert.equal((await a2.get(`/api/sites/${siteId}/home`)).status, 200);
  // 현장소장은 다른 현장소장을 못 뺌
  assert.equal((await C['박관리'].put(`/api/sites/${siteId}/members/${M['박관리'].id}`, { status: 'removed' })).status, 403);
  // 기록에 남음
  const acts = S.db.all("SELECT payload FROM events WHERE site_id=? AND type='settings'", siteId).map((e) => JSON.parse(e.payload).action);
  for (const x of ['join_approve', 'member_role', 'member_remove', 'member_restore']) assert.ok(acts.includes(x), x);
  // 요청 취소
  const b = client(S.base);
  await b.post('/api/signup', { name: '취소맨', phone: '010-7777-0002', password: '5678' });
  await b.post(`/api/join/${code}`, {});
  const site = (await b.get('/api/me')).data.pending[0];
  await b.del(`/api/me/join/${site.site_id}`);
  assert.equal((await b.get('/api/me')).data.pending.length, 0);
});

test('명단에 있던 사람이 회원가입하면 그 계정을 그대로 씀 (기록 이어짐)', async () => {
  const c = client(S.base);
  let r = await c.post('/api/signup', { name: '이작업', phone: '010-5555-0202', password: '2580' });
  assert.equal(r.status, 200);
  assert.equal(r.data.claimed, true);
  const me = await c.get('/api/me');
  assert.equal(me.data.user.id, M['이작업'].user_id);
  assert.ok(me.data.sites.some((s) => s.id === siteId));
  // 다른 이름으로는 못 가로챔
  r = await client(S.base).post('/api/signup', { name: '가짜', phone: '010-5555-0201', password: '1111' });
  assert.equal(r.status, 400);
});

test('마스터 전체 회원: 현장별 권한 한눈에, 계정 정지·해제, 비밀번호 초기화, 다른 현장에 넣기', async () => {
  let r = await master.get('/api/admin/users');
  assert.equal(r.status, 200);
  const lee = r.data.users.find((u) => u.name === '이작업');
  assert.ok(lee.sites.some((s) => s.site_id === siteId && s.role === 'worker'));
  assert.equal((await C['박관리'].get('/api/admin/users')).status, 403);
  // 정지 → 바로 끊김, 로그인·초대 링크 모두 막힘
  const c = client(S.base);
  await c.post('/api/login', { login: '010-5555-0202', password: '2580' });
  assert.equal((await c.get('/api/me')).status, 200);
  r = await master.post(`/api/admin/users/${lee.id}`, { disabled: true });
  assert.equal(r.status, 200);
  assert.equal((await c.get('/api/me')).status, 401);
  assert.equal((await client(S.base).post('/api/login', { login: '010-5555-0202', password: '2580' })).status, 403);
  assert.equal((await client(S.base).post(`/api/invite/${M['이작업'].invite_token}/login`, { pin: '0202' })).status, 403);
  await master.post(`/api/admin/users/${lee.id}`, { disabled: false });
  // 비밀번호 초기화 → 임시 6자리로 로그인
  r = await master.post(`/api/admin/users/${lee.id}`, { reset_password: true });
  assert.match(r.data.temp_password, /^\d{6}$/);
  assert.equal((await client(S.base).post('/api/login', { login: '010-5555-0202', password: r.data.temp_password })).status, 200);
  // 다른 현장에 넣기
  const s2 = await master.post('/api/sites', { name: '두번째 현장', trade: '마루' });
  r = await master.post(`/api/admin/users/${lee.id}/sites`, { site_id: s2.data.id, role: 'manager' });
  assert.equal(r.status, 200);
  r = await master.get('/api/admin/users');
  assert.equal(r.data.users.find((u) => u.id === lee.id).sites.find((s) => s.site_id === s2.data.id).role, 'manager');
});

test('작업지시 「모두」: 한 사람만 완료해도 나머지 빼고 완료 확인', async () => {
  let r = await one(C['박관리'], 'wo_create', { content: '복도 청소', assignee: 'all' });
  const wo = r.result.workorder_id;
  r = await one(C['박관리'], 'wo_confirm_done', { workorder_id: wo, partial: true });
  assert.equal(r.status, 'rejected', '아무도 안 했으면 못 끝냄');
  const ph = await upload(C['김작업'], 'wp1');
  r = await one(C['김작업'], 'wo_complete', { workorder_id: wo, photo_ids: [ph] });
  assert.equal(r.status, 'ok', JSON.stringify(r));
  r = await one(C['박관리'], 'wo_confirm_done', { workorder_id: wo });
  assert.equal(r.status, 'rejected', '전원 완료 전 일반 완료 확인은 안 됨');
  r = await one(C['박관리'], 'wo_confirm_done', { workorder_id: wo, partial: true });
  assert.equal(r.status, 'ok');
  assert.equal(S.db.get('SELECT status FROM workorders WHERE id=?', wo).status, 'done');
  const d = await C['박관리'].get(`/api/sites/${siteId}/workorders/${wo}`);
  assert.ok(d.data.history.some((h) => /빼고 완료 확인/.test(h.detail || '')));
});

test('대시보드 현장 준비 체크리스트', async () => {
  const s2 = await master.post('/api/sites', { name: '빈 현장', trade: '마루' });
  let r = await master.get(`/api/sites/${s2.data.id}/dashboard`);
  assert.equal(r.data.setup.length, 5);
  assert.ok(r.data.setup.every((x) => !x.done || x.key === 'prices'));
  r = await master.get(`/api/sites/${siteId}/dashboard`);
  assert.ok(r.data.setup.find((x) => x.key === 'units').done);
});

test('로그인 전 /api/me?optional=1 은 오류 없이 빈 값', async () => {
  const r = await client(S.base).get('/api/me?optional=1');
  assert.equal(r.status, 200);
  assert.equal(r.data.user, null);
});

test('공종은 주방가구·마루·세라믹 세 가지, 기본은 주방가구', async () => {
  const o = await master.get('/api/overview');
  assert.deepEqual(o.data.presets, ['주방가구', '마루', '세라믹']);
  let r = await master.post('/api/sites', { name: '주방 현장' });
  const procs = (await master.get(`/api/sites/${r.data.id}/settings`)).data.processes.map((p) => p.name);
  assert.deepEqual(procs, ['양중', '설치', '상판', '마감']);
  r = await master.post('/api/sites', { name: '세라믹 현장', trade: '세라믹' });
  assert.deepEqual((await master.get(`/api/sites/${r.data.id}/settings`)).data.processes.map((p) => p.name), ['양중', '시공', '줄눈·코킹', '보양']);
  r = await master.post('/api/sites', { name: '도배 현장', trade: '도배' });
  assert.equal(r.status, 400);
});

test('마스터 현장 삭제: 휴지통 → 아무도 못 들어감 → 되살리기 → 완전히 지우기', async () => {
  const { verifyChain } = await import('../server/domain.js');
  const brokenBefore = verifyChain(S.db).broken; // 앞 테스트가 일부러 하나 위조해 둠
  const s = await master.post('/api/sites', { name: '지울 현장', trade: '주방가구' });
  const id = s.data.id;
  await master.post(`/api/sites/${id}/members`, { name: '임시작업', phone: '010-8888-0001', role: 'worker' });
  const m = (await master.get(`/api/sites/${id}/members`)).data.members[0];
  const w = client(S.base);
  await w.post(`/api/invite/${m.invite_token}/login`, { pin: '0001' });
  assert.equal((await w.get(`/api/sites/${id}/home`)).status, 200);
  // 이름이 다르면 안 지워짐, 현장소장·작업자는 못 지움
  assert.equal((await master.post(`/api/sites/${id}/delete`, { confirm_name: '다른 이름' })).status, 400);
  assert.equal((await w.post(`/api/sites/${id}/delete`, { confirm_name: '지울 현장' })).status, 403);
  let r = await master.post(`/api/sites/${id}/delete`, { confirm_name: '지울현장' });
  assert.equal(r.status, 200);
  assert.equal((await w.get(`/api/sites/${id}/home`)).status, 410, '작업자 접근 막힘');
  assert.ok(!(await w.get('/api/me')).data.sites.some((x) => x.id === id));
  assert.ok(!(await master.get('/api/overview')).data.sites.some((x) => x.id === id));
  assert.ok((await master.get('/api/trash')).data.sites.some((x) => x.id === id));
  // 되살리기
  await master.post(`/api/sites/${id}/restore`);
  assert.equal((await w.get(`/api/sites/${id}/home`)).status, 200);
  // 휴지통을 거치지 않으면 완전히 지울 수 없음
  assert.equal((await master.post(`/api/sites/${id}/purge`, { confirm_name: '지울 현장' })).status, 400);
  await master.post(`/api/sites/${id}/delete`, { confirm_name: '지울 현장' });
  r = await master.post(`/api/sites/${id}/purge`, { confirm_name: '지울 현장' });
  assert.equal(r.status, 200);
  assert.ok(!(await master.get('/api/trash')).data.sites.some((x) => x.id === id));
  assert.equal((await master.get(`/api/sites/${id}/dashboard`)).status, 404);
  // 지워도 기록 사슬은 그대로 (다른 현장 기록 보호)
  assert.equal(verifyChain(S.db).broken, brokenBefore);
});
