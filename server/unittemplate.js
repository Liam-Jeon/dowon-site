// 표준 양식(세대 구성 + 물량)으로 넣기: 내려받기 → 채우기 → 검사 → 넣기
// 양식이 정해져 있으므로 「알아서 추측」하지 않고, 틀린 칸은 줄·열을 짚어서 돌려준다(하나라도 틀리면 넣지 않음).
import ExcelJS from 'exceljs';
import { floorLine } from './domain.js';

export const COLS = [
  { key: 'dong', name: '동', must: true, width: 8, note: '숫자 또는 짧은 이름. 예: 101 (「101동」도 됨)' },
  { key: 'ho', name: '호수', must: true, width: 9, note: '층+라인 숫자 3~5자리. 예: 1503 = 15층 3호 라인' },
  { key: 'type', name: '타입', width: 9, note: '예: 84A' },
  { key: 'struct_opt', name: '구조옵션', width: 16, note: '예: 확장, 주방 [리바트]. 비우면 기본' },
  { key: 'color', name: '색상', width: 10, note: '예: 화이트' },
  { key: 'gonggu', name: '공구', width: 9, note: '예: 1공구, A1블록' },
  { key: 'extra_opt', name: '부가옵션', width: 14, note: '자유롭게' },
  { key: 'status', name: '상태', width: 8, note: '사용 또는 제외 (비우면 사용)' },
];

const BLUE = 'FF2350E0';
const head = (row) => {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.alignment = { vertical: 'middle', horizontal: 'center' };
  row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE } }; });
  row.height = 22;
};

// 내려받는 양식: 지금 현장의 세대가 있으면 채워서(고쳐서 다시 넣기), 없으면 빈 양식
export async function templateWorkbook(db, site) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('세대 구성', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = COLS.map((c) => ({ header: c.name, key: c.key, width: c.width }));
  head(ws.getRow(1));
  COLS.forEach((c, i) => { ws.getRow(1).getCell(i + 1).note = `${c.must ? '(꼭) ' : ''}${c.note}`; });
  const units = db.all('SELECT * FROM units WHERE site_id=? ORDER BY dong, floor, line', site.id);
  for (const u of units) ws.addRow({ dong: u.dong, ho: u.ho, type: u.type || '', struct_opt: u.struct_opt || '', color: u.color || '', gonggu: u.gonggu || '', extra_opt: u.extra_opt || '', status: u.excluded ? '제외' : '사용' });
  const last = Math.max(units.length + 1, 3000);
  // 숫자 칸을 글자로 (0으로 시작하는 동·호가 사라지지 않게) + 상태는 목록에서 고르기
  ws.getColumn(1).numFmt = '@';
  ws.getColumn(2).numFmt = '@';
  ws.dataValidations.add(`H2:H${last}`, { type: 'list', allowBlank: true, formulae: ['"사용,제외"'], showErrorMessage: true, errorTitle: '상태', error: '사용 또는 제외만 적을 수 있습니다.' });

  const procs = db.all('SELECT * FROM processes WHERE site_id=? AND enabled=1 ORDER BY ord', site.id);
  const qs = wb.addWorksheet('물량', { views: [{ state: 'frozen', ySplit: 1 }] });
  qs.columns = [{ header: '동', width: 8 }, { header: '호수', width: 9 }, { header: '타입', width: 9 }, ...procs.map((p) => ({ header: `${p.name}(${p.unit})`, width: 12 }))];
  head(qs.getRow(1));
  const qmap = new Map(db.all('SELECT q.* FROM quantities q JOIN units u ON u.id=q.unit_id WHERE u.site_id=?', site.id).map((q) => [`${q.unit_id}|${q.process_id}`, q.qty]));
  for (const u of units) qs.addRow([u.dong, u.ho, u.type || '', ...procs.map((p) => qmap.get(`${u.id}|${p.id}`) ?? null)]);

  const g = wb.addWorksheet('안내');
  g.columns = [{ width: 14 }, { width: 70 }];
  const lines = [
    ['DOWON 세대 구성 표준 양식', ''],
    ['', ''],
    ['순서', '① 「세대 구성」 시트에 한 줄에 한 세대씩 적기 → ② (면적 정산이면) 「물량」 시트에 공정별 물량 → ③ 저장 → 앱 「표준 양식으로 넣기」'],
    ['꼭 지킬 것', '첫 줄(파란 제목)은 지우거나 바꾸지 마세요. 시트 이름도 그대로 두세요.'],
    ['', '동·호수는 꼭 있어야 합니다. 같은 동·호수가 두 번 있으면 넣지 않고 알려 드립니다.'],
    ['', '틀린 칸이 하나라도 있으면 아무것도 넣지 않고, 몇 번째 줄 어느 칸이 왜 틀렸는지 보여 드립니다.'],
    ['', '이미 있는 세대는 적은 내용으로 고치고, 작업 기록·사진은 그대로 둡니다. 양식에 없는 세대를 지우지는 않습니다(빼려면 상태 「제외」).'],
    ['', ''],
    ...COLS.map((c) => [c.name, `${c.must ? '(꼭) ' : ''}${c.note}`]),
    ['', ''],
    ['물량 시트', `동·호수 + 공정별 물량 숫자. 공정 열 이름은 바꾸지 마세요 (지금 현장 공정: ${procs.map((p) => `${p.name}(${p.unit})`).join(', ') || '없음'})`],
    ['', ''],
    ['예시', '동 101 · 호수 1503 · 타입 84A · 구조옵션 확장 · 색상 화이트 · 공구 1공구 · 상태 사용'],
    ['', '동 101 · 호수 1504 · 타입 84B · 구조옵션 (비움 = 기본) · 상태 사용'],
    ['', '동 102 · 호수 101 · 타입 59A · 상태 제외   ← 작업 안 하는 세대'],
  ];
  for (const l of lines) g.addRow(l);
  g.getRow(1).font = { bold: true, size: 14 };
  g.getColumn(1).font = { bold: true };
  g.getColumn(2).alignment = { wrapText: true, vertical: 'top' };
  return wb;
}

const text = (v) => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('formula' in v || 'sharedFormula' in v) v = v.result ?? '';
    else v = v.text ?? (v.richText ? v.richText.map((t) => t.text).join('') : '');
    if (v && typeof v === 'object') v = v.error ?? '';
  }
  return String(v).replace(/\s+/g, ' ').trim();
};

function sheetRows(ws) {
  const rows = [];
  const n = Math.min(ws.rowCount, 30000);
  for (let r = 1; r <= n; r++) {
    const row = ws.getRow(r);
    const vals = [];
    for (let c = 1; c <= Math.min(ws.columnCount, 60); c++) vals.push(text(row.getCell(c).value));
    rows.push(vals);
  }
  return rows;
}

const colLetter = (i) => String.fromCharCode(65 + i);

// 검사: { units, qty, errors[{sheet,row,col,why,value}], summary }
export async function checkTemplate(buf, processes, existingKeys = new Set()) {
  const errors = [];
  const err = (sheet, row, col, why, value = '') => { if (errors.length < 500) errors.push({ sheet, row, col, why, value: String(value).slice(0, 40) }); };
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf); } catch { return { units: [], qty: [], errors: [{ sheet: '', row: 0, col: '', why: '엑셀(.xlsx) 파일을 열지 못했습니다. 표준 양식을 엑셀에서 「.xlsx」로 저장해 주세요.' }], error_count: 1 }; }
  const ws = wb.getWorksheet('세대 구성');
  if (!ws) return { units: [], qty: [], errors: [{ sheet: '', row: 0, col: '', why: '「세대 구성」 시트가 없습니다. 표준 양식을 내려받아 그 파일에 채워 주세요. (받은 옵션표·골구도는 「방법 1」로 넣으세요)' }], error_count: 1 };
  const rows = sheetRows(ws);
  const header = (rows[0] || []).map((h) => h.replace(/\s/g, ''));
  const ci = {};
  for (const c of COLS) ci[c.key] = header.indexOf(c.name);
  for (const c of COLS.filter((x) => x.must)) if (ci[c.key] < 0) err('세대 구성', 1, '', `첫 줄에 「${c.name}」 제목이 없습니다. 제목 줄을 바꾸지 마세요.`);
  const units = [];
  const seen = new Map();
  if (!errors.length) {
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row.some(Boolean)) continue;
      const g = (k) => (ci[k] >= 0 ? row[ci[k]] || '' : undefined);
      const R = r + 1;
      const dong = (g('dong') || '').replace(/동$/, '').trim();
      const ho = (g('ho') || '').replace(/호$/, '').replace(/\.0+$/, '').trim();
      if (!dong) err('세대 구성', R, colLetter(ci.dong), '동이 비어 있습니다');
      else if (!/^[0-9A-Za-z가-힣]{1,8}$/.test(dong)) err('세대 구성', R, colLetter(ci.dong), '동은 숫자나 짧은 이름만 (예: 101)', g('dong'));
      if (!ho) err('세대 구성', R, colLetter(ci.ho), '호수가 비어 있습니다');
      else if (!/^\d{3,5}$/.test(ho) || floorLine(ho).line < 1 || floorLine(ho).floor < 1) err('세대 구성', R, colLetter(ci.ho), '호수는 층+라인 숫자 3~5자리 (예: 1503, 101)', g('ho'));
      const st = g('status');
      if (st && !['사용', '제외'].includes(st)) err('세대 구성', R, colLetter(ci.status), '상태는 「사용」 또는 「제외」', st);
      for (const k of ['type', 'struct_opt', 'color', 'gonggu', 'extra_opt']) {
        const v = g(k);
        if (v && v.length > 40) err('세대 구성', R, colLetter(ci[k]), `${COLS.find((c) => c.key === k).name}이(가) 너무 깁니다 (40자까지)`, v);
      }
      if (!dong || !ho) continue;
      const key = `${dong}-${ho}`;
      if (seen.has(key)) { err('세대 구성', R, colLetter(ci.ho), `같은 세대가 ${seen.get(key)}번째 줄에도 있습니다`, key); continue; }
      seen.set(key, R);
      units.push({
        dong, ho, type: g('type'), struct_opt: g('struct_opt'), color: g('color'), gonggu: g('gonggu'), extra_opt: g('extra_opt'),
        excluded: st === undefined ? undefined : st === '제외',
      });
    }
    if (!units.length && !errors.length) err('세대 구성', 2, '', '세대가 한 줄도 없습니다');
  }

  // 물량 시트 (있으면)
  const qty = [];
  const qws = wb.getWorksheet('물량');
  if (qws) {
    const qr = sheetRows(qws);
    const qh = (qr[0] || []).map((h) => h.trim());
    const di = qh.findIndex((h) => h.replace(/\s/g, '') === '동');
    const hi = qh.findIndex((h) => h.replace(/\s/g, '') === '호수');
    if (di < 0 || hi < 0) err('물량', 1, '', '물량 시트 첫 줄에 「동」, 「호수」 제목이 있어야 합니다');
    const pcols = [];
    qh.forEach((h, i) => {
      if (i === di || i === hi || !h || h.replace(/\s/g, '') === '타입') return;
      const p = processes.find((x) => h.replace(/\(.*\)$/, '').trim() === x.name);
      if (p) pcols.push({ i, p }); else err('물량', 1, colLetter(i), '현장 공정 이름과 다른 열입니다 (현장 설정의 공정 이름 그대로)', h);
    });
    if (di >= 0 && hi >= 0) {
      for (let r = 1; r < qr.length; r++) {
        const row = qr[r];
        if (!pcols.some(({ i }) => row[i] !== '' && row[i] !== undefined)) continue;
        const dong = (row[di] || '').replace(/동$/, '').trim();
        const ho = (row[hi] || '').replace(/호$/, '').replace(/\.0+$/, '').trim();
        const key = `${dong}-${ho}`;
        if (!seen.has(key) && !existingKeys.has(key)) { err('물량', r + 1, colLetter(hi), '세대 구성에 없는 동·호수입니다', key); continue; }
        for (const { i, p } of pcols) {
          const v = row[i];
          if (v === '' || v === undefined) continue;
          const q = Number(String(v).replace(/,/g, ''));
          if (!Number.isFinite(q) || q < 0 || q > 100000) { err('물량', r + 1, colLetter(i), `${p.name} 물량은 0 이상 숫자`, v); continue; }
          qty.push({ dong, ho, process_id: p.id, qty: q });
        }
      }
    }
  }
  const added = units.filter((u) => !existingKeys.has(`${u.dong}-${u.ho}`)).length;
  return {
    units, qty, errors, error_count: errors.length,
    summary: {
      units: units.length, added, updated: units.length - added, excluded: units.filter((u) => u.excluded).length, qty_cells: qty.length,
      dongs: [...new Set(units.map((u) => u.dong))].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })),
      types: [...new Set(units.map((u) => u.type).filter(Boolean))],
    },
  };
}
