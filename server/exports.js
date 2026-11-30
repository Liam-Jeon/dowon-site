// 엑셀·ZIP 내보내기
import ExcelJS from 'exceljs';
import yazl from 'yazl';
import fs from 'node:fs';
import { kstDateTime, kstDate, addDays, kstDayStart } from './util.js';
import { payroll, nameMap, album, contract, stats } from './queries.js';
import { EVENT_LABEL } from './domain.js';

const DISCLAIMER = '이 자료는 인건비 지급 참고 자료이며 노임대장 등 법정 서식을 대신하지 않습니다.';
const HEAD_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1F5C' } };

function styleHeader(row) {
  row.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = HEAD_FILL;
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  row.height = 22;
}

function addTable(ws, columns, rows, startRow) {
  ws.columns = columns.map((c) => ({ key: c.key, width: c.width || 14 }));
  const header = ws.getRow(startRow);
  columns.forEach((c, i) => { header.getCell(i + 1).value = c.header; });
  styleHeader(header);
  let r = startRow + 1;
  for (const row of rows) {
    const xr = ws.getRow(r++);
    columns.forEach((c, i) => {
      const v = row[c.key];
      xr.getCell(i + 1).value = v === undefined ? null : v;
      if (c.numFmt) xr.getCell(i + 1).numFmt = c.numFmt;
    });
  }
  ws.views = [{ state: 'frozen', ySplit: startRow }];
  ws.autoFilter = { from: { row: startRow, column: 1 }, to: { row: startRow, column: columns.length } };
  return r;
}

function titleRows(ws, site, title, extra = []) {
  ws.getCell('A1').value = `${site.name} · ${title}`;
  ws.getCell('A1').font = { bold: true, size: 14 };
  ws.getCell('A2').value = DISCLAIMER;
  ws.getCell('A2').font = { color: { argb: 'FF9A3412' } };
  ws.getCell('A3').value = `생성 시각 ${kstDateTime()} · DOWON 현장관리`;
  extra.forEach((t, i) => { ws.getCell(`A${4 + i}`).value = t; });
  return 5 + extra.length;
}

export async function payrollWorkbook(db, site, from, to) {
  const data = payroll(db, site, { from, to });
  const names = nameMap(db, site.id);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DOWON 현장관리';
  wb.created = new Date();
  const byUnit = data.basis === 'unit';
  const U = byUnit ? '세대' : 'm²';
  const priceText = (v) => (v === '' ? '' : v === '복수' || v === '미등록' ? v : Number(v));

  // 1. 지급요약
  let ws = wb.addWorksheet('지급요약');
  let start = titleRows(ws, site, '인건비 지급 참고 자료', [`정산 기간 ${from} ~ ${to} (확정일 기준) · 금액 = ${byUnit ? '세대수(함께 한 세대는 나눈 몫)' : '배분 m²'} × 그 사람의 소공정 단가(확정 때 저장한 값)`,
    data.pending_confirm ? `완료됐지만 아직 확정 전인 세대 소공정 ${data.pending_confirm}건은 들어가지 않았습니다.` : '']);
  let end = addTable(ws, [
    { key: 'name', header: '이름', width: 12 }, { key: 'phone', header: '전화', width: 15 }, { key: 'role', header: '권한', width: 8 },
    { key: 'procs', header: '담당', width: 18 }, { key: 'confirmed', header: '확정 세대 소공정', width: 14 },
    { key: 'alloc', header: `${byUnit ? '세대수' : '배분 수량(m²)'}`, width: 14, numFmt: byUnit ? '#,##0.00' : '#,##0.0' }, { key: 'price', header: `단가(원/${U})`, width: 12, numFmt: '#,##0' },
    { key: 'amount', header: '금액(원)', width: 16, numFmt: '#,##0' }, { key: 'attendance_days', header: '출근일', width: 8 },
    { key: 'note', header: '비고', width: 24 },
  ], data.rows.map((r) => ({
    ...r, role: r.role === 'manager' ? '현장소장' : r.role === 'admin' ? '관리자' : r.role === 'worker' ? '작업자' : '', price: priceText(r.price),
    note: r.unknown ? `물량·단가 미등록 ${r.unknown}건(0원)` : '',
  })), start);
  const tr = ws.getRow(end);
  tr.getCell(1).value = '합계';
  tr.getCell(5).value = data.total.confirmed;
  tr.getCell(6).value = data.total.alloc;
  tr.getCell(6).numFmt = '#,##0.0';
  tr.getCell(8).value = data.total.amount;
  tr.getCell(8).numFmt = '#,##0';
  tr.font = { bold: true };

  // 2. 세대별 내역
  ws = wb.addWorksheet('세대별 내역');
  start = titleRows(ws, site, '세대별 내역', [`정산 기간 ${from} ~ ${to}`]);
  const warnMap = photoWarnings(db, site);
  addTable(ws, [
    { key: 'date', header: '확정일', width: 11 }, { key: 'dong', header: '동', width: 6 }, { key: 'ho', header: '호', width: 7 },
    { key: 'process', header: '소공정', width: 9 }, { key: 'qty', header: byUnit ? '세대' : '세대 물량', width: 10, numFmt: '#,##0.0' },
    { key: 'name', header: '사람', width: 10 }, { key: 'alloc', header: byUnit ? '몫(세대)' : '배분(m²)', width: 10, numFmt: byUnit ? '#,##0.00' : '#,##0.0' },
    { key: 'unit_price', header: '단가', width: 10, numFmt: '#,##0' }, { key: 'amount', header: '금액', width: 12, numFmt: '#,##0' },
    { key: 'confirmed_by', header: '확정자', width: 10 }, { key: 'via', header: '확정 방법', width: 18 }, { key: 'warn', header: '사진 경고', width: 18 },
  ], data.detail.map((d) => ({
    ...d, unit_price: d.unit_price ?? '미등록', amount: d.amount ?? 0, qty: d.qty ?? '미등록',
    via: d.via_web ? '웹 확정, 검수 사진 없음' : '현장 검수', warn: (warnMap.get(`${d.unit_id}`) || []).join(', '),
  })), start);

  // 3. 확정 취소 내역
  ws = wb.addWorksheet('확정 취소 내역');
  start = titleRows(ws, site, '확정 취소 내역', ['정산 기간 안에 확정됐거나 취소된 건. 취소분은 금액에서 자동 제외됩니다.']);
  const cancelled = db.all(`SELECT c.*, un.dong, un.ho, p.name pname FROM confirmations c JOIN units un ON un.id=c.unit_id JOIN processes p ON p.id=c.process_id
                            WHERE c.site_id=? AND c.cancelled_at IS NOT NULL AND (c.confirmed_date BETWEEN ? AND ? OR c.cancelled_at BETWEEN ? AND ?)
                            ORDER BY c.cancelled_at`, site.id, from, to, kstDayStart(from), kstDayStart(addDays(to, 1)) - 1);
  addTable(ws, [
    { key: 'confirmed_date', header: '확정일', width: 11 }, { key: 'cancel_date', header: '취소 시각', width: 17 },
    { key: 'unit', header: '세대', width: 10 }, { key: 'pname', header: '소공정', width: 9 },
    { key: 'by', header: '취소자', width: 10 }, { key: 'reason', header: '사유', width: 36 }, { key: 'amount', header: '원래 금액', width: 12, numFmt: '#,##0' },
  ], cancelled.map((c) => ({
    ...c, cancel_date: kstDateTime(c.cancelled_at), unit: `${c.dong}-${c.ho}`, by: names.get(c.cancelled_by) || '', reason: c.cancel_reason,
    amount: db.get('SELECT SUM(amount) s FROM confirmation_shares WHERE confirmation_id=?', c.id).s || 0,
  })), start);

  // 4. 출근달력
  ws = wb.addWorksheet('출근달력');
  start = titleRows(ws, site, '출근달력', ['○ 출근(승인)  △ 신청(대기)  × 반려']);
  const dates = [];
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
  const att = db.all('SELECT user_id, date, status FROM attendance WHERE site_id=? AND date BETWEEN ? AND ?', site.id, from, to);
  const am = new Map();
  for (const a of att) am.set(`${a.user_id}|${a.date}`, a.status);
  const people = db.all("SELECT m.user_id FROM members m WHERE m.site_id=? AND m.status='active'", site.id).map((r) => r.user_id);
  const cols = [{ key: 'name', header: '이름', width: 10 }, ...dates.map((d) => ({ key: d, header: d.slice(5).replace('-', '/'), width: 5 })), { key: 'total', header: '출근일', width: 7 }];
  addTable(ws, cols, people.map((uidv) => {
    const row = { name: names.get(uidv) || '' };
    let total = 0;
    for (const d of dates) {
      const s = am.get(`${uidv}|${d}`);
      row[d] = s === 'approved' ? '○' : s === 'pending' ? '△' : s === 'rejected' ? '×' : '';
      if (s === 'approved') total++;
    }
    row.total = total;
    return row;
  }), start);

  // 5. 작업지시 내역
  ws = wb.addWorksheet('작업지시 내역');
  start = titleRows(ws, site, '작업지시 내역 (금액 없음)', ['작업지시에는 금액이 없습니다. 추가 비용은 따로 협의합니다.']);
  const wos = db.all(`SELECT w.*, un.dong, un.ho FROM workorders w LEFT JOIN units un ON un.id=w.unit_id
                      WHERE w.site_id=? AND w.created_at BETWEEN ? AND ? ORDER BY w.created_at`, site.id, kstDayStart(from), kstDayStart(addDays(to, 1)) - 1);
  const ST = { open: '진행 중', review: '완료 확인 대기', done: '완료 확인', cancelled: '취소' };
  addTable(ws, [
    { key: 'created', header: '지시 시각', width: 17 }, { key: 'unit', header: '동호수', width: 12 }, { key: 'content', header: '내용', width: 40 },
    { key: 'due_date', header: '기한', width: 11 }, { key: 'assignees', header: '담당', width: 20 }, { key: 'status', header: '상태', width: 12 },
    { key: 'done', header: '완료 확인 시각', width: 17 }, { key: 'done_by', header: '확인자', width: 10 }, { key: 'by', header: '지시한 사람', width: 10 },
  ], wos.map((w) => ({
    created: kstDateTime(w.created_at), unit: w.unit_id ? `${w.dong}-${w.ho}` : '동호수 미지정', content: w.content, due_date: w.due_date || '',
    assignees: w.assign_all ? '모두' : db.all('SELECT user_id FROM workorder_assignees WHERE workorder_id=?', w.id).map((a) => names.get(a.user_id)).join(', '),
    status: ST[w.status], done: w.done_at ? kstDateTime(w.done_at) : '', done_by: names.get(w.done_by) || '', by: names.get(w.created_by) || '',
  })), start);
  return wb;
}

function photoWarnings(db, site) {
  // 세대별 사진 경고 요약 (확정 엑셀에 표시)
  const res = album(db, site, { kind: 'complete', warn: 1, limit: 500 });
  const m = new Map();
  for (const it of res.items) {
    if (!m.has(it.unit_id)) m.set(it.unit_id, new Set());
    it.warns.forEach((w) => m.get(it.unit_id).add(w));
  }
  return new Map([...m.entries()].map(([k, v]) => [k, [...v]]));
}

// 전체 기록 백업 (엑셀): 모든 기록과 기준 정보
export async function fullBackupWorkbook(db, site) {
  const names = nameMap(db, site.id);
  const procName = new Map(db.all('SELECT id,name FROM processes WHERE site_id=?', site.id).map((p) => [p.id, p.name]));
  const wb = new ExcelJS.Workbook();
  let ws = wb.addWorksheet('기록');
  let start = titleRows(ws, site, '전체 기록 백업', ['기록은 추가만 되며 지워지지 않습니다. 해시는 위·변조 확인용입니다.']);
  const units = new Map(db.all('SELECT id,dong,ho FROM units WHERE site_id=?', site.id).map((u) => [u.id, `${u.dong}-${u.ho}`]));
  const evs = db.all('SELECT * FROM events WHERE site_id=? ORDER BY id', site.id);
  const photos = new Map();
  for (const r of db.all('SELECT ep.event_id, ep.photo_id FROM event_photos ep JOIN events e ON e.id=ep.event_id WHERE e.site_id=?', site.id)) {
    if (!photos.has(r.event_id)) photos.set(r.event_id, []);
    photos.get(r.event_id).push(r.photo_id);
  }
  addTable(ws, [
    { key: 'id', header: '번호', width: 8 }, { key: 'at', header: '서버 시각', width: 17 }, { key: 'ct', header: '폰에서 누른 시각', width: 17 },
    { key: 'label', header: '종류', width: 12 }, { key: 'actor', header: '사람', width: 10 }, { key: 'unit', header: '세대', width: 10 },
    { key: 'process', header: '소공정', width: 9 }, { key: 'payload', header: '내용', width: 60 }, { key: 'photos', header: '사진', width: 30 },
    { key: 'source', header: '경로', width: 7 }, { key: 'hash', header: '해시', width: 20 },
  ], evs.map((e) => ({
    id: e.id, at: kstDateTime(e.created_at), ct: e.client_time ? kstDateTime(e.client_time) : '', label: EVENT_LABEL[e.type] || e.type,
    actor: names.get(e.actor_id) || '', unit: units.get(e.unit_id) || '', process: procName.get(e.process_id) || '', payload: e.payload,
    photos: (photos.get(e.id) || []).join(' '), source: e.source || '', hash: e.hash.slice(0, 16),
  })), start);

  ws = wb.addWorksheet('세대 상태');
  addTable(ws, [
    { key: 'unit', header: '세대', width: 10 }, { key: 'process', header: '소공정', width: 9 }, { key: 'status', header: '상태', width: 9 },
    { key: 'na', header: '해당 없음', width: 9 }, { key: 'by', header: '완료한 사람', width: 11 }, { key: 'completed', header: '완료 시각', width: 17 },
    { key: 'confirmed', header: '확정 시각', width: 17 }, { key: 'fix', header: '보완 횟수', width: 9 }, { key: 'photos', header: '사진', width: 6 },
  ], db.all('SELECT u.*, un.dong, un.ho FROM ups u JOIN units un ON un.id=u.unit_id WHERE u.site_id=? ORDER BY un.dong, un.floor, un.line', site.id).map((r) => ({
    unit: `${r.dong}-${r.ho}`, process: procName.get(r.process_id), status: ['미시공', '완료', '확정'][r.status], na: r.na ? '해당 없음' : '',
    by: names.get(r.completed_by) || '', completed: r.completed_at ? kstDateTime(r.completed_at) : '', confirmed: r.confirmed_at ? kstDateTime(r.confirmed_at) : '',
    fix: r.fix_count, photos: r.photo_count,
  })), 1);

  ws = wb.addWorksheet('확정·배분');
  addTable(ws, [
    { key: 'date', header: '확정일', width: 11 }, { key: 'unit', header: '세대', width: 10 }, { key: 'process', header: '소공정', width: 9 },
    { key: 'qty', header: '물량', width: 8 }, { key: 'name', header: '사람', width: 10 }, { key: 'alloc', header: '배분', width: 8 },
    { key: 'price', header: '단가', width: 9 }, { key: 'amount', header: '금액', width: 11 }, { key: 'cancel', header: '취소', width: 30 },
  ], db.all(`SELECT c.*, s.user_id, s.alloc, s.unit_price, s.amount FROM confirmations c JOIN confirmation_shares s ON s.confirmation_id=c.id WHERE c.site_id=? ORDER BY c.confirmed_at`, site.id).map((c) => ({
    date: c.confirmed_date, unit: units.get(c.unit_id), process: procName.get(c.process_id), qty: c.qty, name: names.get(c.user_id) || '',
    alloc: c.alloc, price: c.unit_price, amount: c.amount, cancel: c.cancelled_at ? `${kstDateTime(c.cancelled_at)} ${c.cancel_reason || ''}` : '',
  })), 1);

  ws = wb.addWorksheet('구성원');
  addTable(ws, [{ key: 'name', header: '이름' }, { key: 'phone', header: '전화', width: 15 }, { key: 'role', header: '권한' }, { key: 'status', header: '상태' }, { key: 'procs', header: '담당', width: 24 }],
    db.all('SELECT m.*, u.name, u.phone FROM members m JOIN users u ON u.id=m.user_id WHERE m.site_id=?', site.id).map((m) => ({
      name: m.name, phone: m.phone, role: m.role === 'manager' ? '현장소장' : m.role === 'admin' ? '관리자' : '작업자', status: m.status,
      procs: JSON.parse(m.process_ids).map((id) => procName.get(id)).join(', ') || '모든 소공정',
    })), 1);
  ws = wb.addWorksheet('사진 목록');
  addTable(ws, [{ key: 'id', header: '사진 번호', width: 26 }, { key: 'sha', header: 'SHA-256', width: 66 }, { key: 'size', header: '크기' }, { key: 'taken', header: '찍은 시각', width: 17 }, { key: 'up', header: '올린 시각', width: 17 }, { key: 'by', header: '올린 사람' }],
    db.all('SELECT * FROM photos WHERE site_id=? ORDER BY uploaded_at', site.id).map((p) => ({
      id: p.id, sha: p.sha256, size: p.size, taken: p.taken_at ? kstDateTime(p.taken_at) : '', up: kstDateTime(p.uploaded_at), by: names.get(p.uploader_id) || '',
    })), 1);
  return wb;
}

export async function attendanceWorkbook(db, site, from, to) {
  const names = nameMap(db, site.id);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('출근일보');
  const start = titleRows(ws, site, '출근일보', [`기간 ${from} ~ ${to}`]);
  const ST = { approved: '출근', pending: '신청(대기)', rejected: '반려' };
  addTable(ws, [
    { key: 'date', header: '날짜', width: 11 }, { key: 'time', header: '시각', width: 7 }, { key: 'name', header: '이름', width: 10 },
    { key: 'status', header: '상태', width: 10 }, { key: 'how', header: '방법', width: 18 }, { key: 'dist', header: '현장과 거리(m)', width: 12 },
    { key: 'by', header: '처리자', width: 10 }, { key: 'note', header: '메모', width: 24 },
  ], db.all('SELECT * FROM attendance WHERE site_id=? AND date BETWEEN ? AND ? ORDER BY date, at', site.id, from, to).map((a) => ({
    date: a.date, time: kstDateTime(a.at).slice(11), name: names.get(a.user_id) || '', status: ST[a.status],
    how: a.auto ? '위치 확인 자동 승인' : a.decided_by ? '현장소장 처리' : '위치 확인 안 됨', dist: a.distance_m, by: names.get(a.decided_by) || '', note: a.note || '',
  })), start);
  return wb;
}

// 세대 구성 양식 (내려받기/가져오기 공용)
export const UNIT_COLUMNS = ['동', '호수', '타입', '구조옵션', '색상', '공구', '부가옵션', '상태'];

export async function unitsWorkbook(db, site) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('세대 구성');
  ws.addRow(UNIT_COLUMNS);
  styleHeader(ws.getRow(1));
  for (const u of db.all('SELECT * FROM units WHERE site_id=? ORDER BY dong, floor, line', site.id)) {
    ws.addRow([u.dong, u.ho, u.type || '', u.struct_opt || '', u.color || '', u.gonggu || '', u.extra_opt || '', u.excluded ? '제외' : '사용']);
  }
  ws.columns.forEach((c) => { c.width = 12; });
  const procs = db.all('SELECT * FROM processes WHERE site_id=? ORDER BY ord', site.id);
  const qs = wb.addWorksheet('물량');
  qs.addRow(['동', '호수', '타입', ...procs.map((p) => `${p.name}(${p.unit})`)]);
  styleHeader(qs.getRow(1));
  const qmap = new Map(db.all('SELECT q.* FROM quantities q JOIN units u ON u.id=q.unit_id WHERE u.site_id=?', site.id).map((q) => [`${q.unit_id}|${q.process_id}`, q.qty]));
  for (const u of db.all('SELECT * FROM units WHERE site_id=? ORDER BY dong, floor, line', site.id)) {
    qs.addRow([u.dong, u.ho, u.type || '', ...procs.map((p) => qmap.get(`${u.id}|${p.id}`) ?? null)]);
  }
  qs.columns.forEach((c) => { c.width = 12; });
  return wb;
}

export async function readSheetRows(buf, sheetName) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = (sheetName && wb.getWorksheet(sheetName)) || wb.worksheets[0];
  if (!ws) return { header: [], rows: [] };
  const rows = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const vals = [];
    for (let i = 1; i <= ws.columnCount; i++) {
      let v = row.getCell(i).value;
      if (v && typeof v === 'object') v = v.result ?? v.text ?? (v.richText ? v.richText.map((t) => t.text).join('') : String(v));
      vals.push(v === null || v === undefined ? '' : String(v).trim());
    }
    rows.push(vals);
  });
  return { header: rows[0] || [], rows: rows.slice(1), workbook: wb };
}

// 준공 정리 ZIP: 동/호/소공정 폴더 + 목록 CSV
export function albumZip(db, site, store, dong, res) {
  const names = nameMap(db, site.id);
  const procName = new Map(db.all('SELECT id,name FROM processes WHERE site_id=?', site.id).map((p) => [p.id, p.name]));
  const rows = db.all(`SELECT ep.photo_id, ep.kind, e.type, e.actor_id, e.created_at, e.client_time, e.process_id, un.dong, un.ho
                       FROM event_photos ep JOIN events e ON e.id=ep.event_id JOIN units un ON un.id=e.unit_id
                       WHERE e.site_id=? ${dong ? 'AND un.dong=?' : ''} AND e.type IN ('complete','block','fix_request','confirm','wo_complete','memo')
                       ORDER BY un.dong, un.floor, un.line, e.id`, site.id, ...(dong ? [dong] : []));
  const zip = new yazl.ZipFile();
  const used = new Set();
  const csv = [['폴더', '파일', '동', '호', '소공정', '구분', '사람', '시각', '사진 번호']];
  for (const r of rows) {
    const f = store.file(site.id, r.photo_id);
    if (!fs.existsSync(f)) continue;
    const t = kstDateTime(r.client_time || r.created_at).replace(/[-: ]/g, (m) => (m === ' ' ? '_' : ''));
    const kind = r.kind === 'review' ? '검수' : EVENT_LABEL[r.type];
    const folder = `${r.dong}동/${r.dong}-${r.ho}/${procName.get(r.process_id) || '기타'}`;
    let base = `${t}_${kind}_${names.get(r.actor_id) || ''}`.replace(/[\\/:*?"<>|]/g, '');
    let n = 1;
    let name = `${base}_${n}.jpg`;
    while (used.has(`${folder}/${name}`)) name = `${base}_${++n}.jpg`;
    used.add(`${folder}/${name}`);
    zip.addFile(f, `${folder}/${name}`, { compress: false });
    csv.push([folder, name, r.dong, r.ho, procName.get(r.process_id) || '', kind, names.get(r.actor_id) || '', kstDateTime(r.client_time || r.created_at), r.photo_id]);
  }
  const csvText = '﻿' + csv.map((row) => row.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  zip.addBuffer(Buffer.from(csvText, 'utf8'), '사진목록.csv');
  zip.outputStream.pipe(res);
  zip.end();
  return rows.length;
}

// RFC 5987: 괄호·따옴표 등도 인코딩해야 브라우저가 파일 이름을 받아들인다
// 시공비 정산 (타입별): 타입 × 소공정 단가 × 확정 세대수
export async function contractWorkbook(db, site, from, to) {
  const c = contract(db, site, { from, to });
  const st = stats(db, site);
  const wb = new ExcelJS.Workbook();
  const head = (ws, title, extra = []) => {
    ws.getCell('A1').value = `${site.name} · ${title}`;
    ws.getCell('A1').font = { bold: true, size: 14 };
    ws.getCell('A2').value = `기간 ${from} ~ ${to} (확정일 기준) · 생성 ${kstDateTime()} · DOWON 현장관리`;
    extra.forEach((t, i) => { ws.getCell(`A${3 + i}`).value = t; });
    return 4 + extra.length;
  };
  let ws = wb.addWorksheet('타입별 시공비');
  let start = head(ws, '타입별 시공비 정산', ['금액 = 기간 안에 확정된 세대수 × 타입·소공정 단가. 확정 취소분은 자동 제외.', c.unpriced ? `단가가 없는 타입·소공정 ${c.unpriced}건은 0원으로 계산됨` : '']);
  let end = addTable(ws, [
    { key: 'type', header: '타입', width: 12 }, { key: 'total', header: '대상 세대·소공정', width: 14 },
    { key: 'period', header: '이번 기간 확정', width: 13 }, { key: 'amount', header: '이번 기간 시공비(원)', width: 18, numFmt: '#,##0' },
    { key: 'cumulative', header: '누계 확정', width: 11 }, { key: 'amount_cum', header: '누계 시공비(원)', width: 18, numFmt: '#,##0' },
  ], c.by_type, start);
  const tr = ws.getRow(end);
  tr.getCell(1).value = '합계'; tr.getCell(4).value = c.total.amount; tr.getCell(6).value = c.total.amount_cum;
  tr.getCell(4).numFmt = '#,##0'; tr.getCell(6).numFmt = '#,##0'; tr.font = { bold: true };

  ws = wb.addWorksheet('타입×소공정');
  start = head(ws, '타입 × 소공정 시공비');
  addTable(ws, [
    { key: 'type', header: '타입', width: 12 }, { key: 'process', header: '소공정', width: 10 }, { key: 'total', header: '대상', width: 8 },
    { key: 'period', header: '이번 기간 확정', width: 13 }, { key: 'cumulative', header: '누계 확정', width: 10 }, { key: 'remaining', header: '잔여', width: 8 },
    { key: 'price', header: '단가(원/세대)', width: 14, numFmt: '#,##0' }, { key: 'amount', header: '이번 기간(원)', width: 16, numFmt: '#,##0' },
    { key: 'amount_cum', header: '누계(원)', width: 16, numFmt: '#,##0' },
  ], c.rows.map((r) => ({ ...r, price: r.price ?? '미등록', amount: r.amount ?? 0, amount_cum: r.amount_cum ?? 0 })), start);

  ws = wb.addWorksheet('시공현황표');
  start = head(ws, '시공현황표 (타입 × 소공정, 지금 기준)', [`총 ${st.total}세대 · 완료 ${st.done} · 진행 중 ${st.progress} · 잔여 ${st.remaining} (완료 = 모든 소공정 확정)`]);
  const pn = new Map(st.processes.map((p) => [p.id, p.name]));
  addTable(ws, [
    { key: 'type', header: '타입', width: 12 }, { key: 'process', header: '소공정', width: 10 }, { key: 'total', header: '대상', width: 8 },
    { key: 'completed', header: '완료(검수 대기 포함)', width: 18 }, { key: 'confirmed', header: '확정', width: 8 }, { key: 'remaining', header: '잔여', width: 8 },
  ], st.matrix.map((m) => ({ ...m, process: pn.get(m.process_id) })).sort((a, b) => a.type.localeCompare(b.type, 'ko', { numeric: true })), start);

  ws = wb.addWorksheet('동별 현황');
  start = head(ws, '동별 세대 현황');
  addTable(ws, [
    { key: 'dong', header: '동', width: 8 }, { key: 'gonggu', header: '공구', width: 10 }, { key: 'total', header: '세대', width: 8 },
    { key: 'types', header: '타입 구성', width: 30 }, { key: 'done', header: '완료', width: 8 }, { key: 'progress', header: '진행 중', width: 9 }, { key: 'remaining', header: '잔여', width: 8 },
  ], st.by_dong.map((d) => ({ ...d, types: Object.entries(d.types).map(([t, n]) => `${t} ${n}`).join(', ') })), start);
  return wb;
}

export function safeFileName(s) {
  return encodeURIComponent(String(s).replace(/[\\/:*?"<>|]/g, '_')).replace(/['()*!]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function contentDisposition(name) {
  const ascii = String(name).replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${safeFileName(name)}`;
}

export { kstDate };
