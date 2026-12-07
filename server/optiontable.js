// 옵션표(세대 구성) 엑셀·CSV 자동 해석
// 회사마다 양식이 달라서: 제목 줄을 찾고, 열 이름을 추측하고, 병합 셀(동·공구 등)을 위 값으로 채우고,
// '101동', '1503호', '101-1503', '101동 1503호' 를 모두 동·호로 나눈다.
import ExcelJS from 'exceljs';
import { floorLine } from './domain.js';

export const FIELDS = [
  { key: 'dong', label: '동', re: [/^동$/, /^동\s*\(?명?\)?$/, /동\s*번호/, /^dong$/i, /^동명$/] },
  { key: 'ho', label: '호수', re: [/^호$/, /^호\s*수$/, /^호실$/, /호수/, /^ho$/i, /^호\(?실?\)?$/] },
  { key: 'unit', label: '동호수(한 칸)', re: [/동\s*호/, /^세대$/, /^세대\s*번호/, /^unit$/i] },
  { key: 'type', label: '타입', re: [/타입/, /^type$/i, /평형/, /주택\s*형/, /형별/, /^형$/] },
  { key: 'struct_opt', label: '구조옵션', re: [/구조/, /확장/, /발코니/, /평면/, /알파룸/] },
  { key: 'color', label: '색상', re: [/색상/, /컬러/, /칼라/, /color/i, /마감재?\s*(색|타입)?$/, /^색$/] },
  { key: 'gonggu', label: '공구', re: [/공구/, /구역/, /^zone$/i, /블[록럭]/, /공정\s*구간/] },
  { key: 'extra_opt', label: '부가옵션', re: [/부가/, /추가\s*옵션/, /선택\s*옵션/, /유상/, /^옵션$/, /옵션\s*사항/, /비고/] },
  { key: 'status', label: '상태(사용/제외)', re: [/^상태$/, /제외/, /사용\s*여부/] },
];

const clean = (v) => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    // 수식 칸: 계산된 값이 저장돼 있으면 그 값, 없으면 빈 칸 ('[object Object]' 로 읽히던 문제)
    if ('formula' in v || 'sharedFormula' in v) v = v.result ?? '';
    else v = v.text ?? (v.richText ? v.richText.map((t) => t.text).join('') : '');
    if (v && typeof v === 'object') v = v.error ?? '';
  }
  return String(v).replace(/\s+/g, ' ').trim();
};

// 엑셀 또는 CSV 를 시트 목록 [{ name, rows: string[][] }] 로
export async function readTables(buf) {
  if (buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    return wb.worksheets.map((ws) => {
      const rows = [];
      const fills = []; // 칸 배경색 (골구도에서 「세대 없음」 칸을 가려내는 데 씀)
      const n = Math.min(ws.rowCount, 20000);
      for (let r = 1; r <= n; r++) {
        const row = ws.getRow(r);
        const vals = [];
        const fs = [];
        for (let c = 1; c <= Math.min(ws.columnCount, 200); c++) {
          const cell = row.getCell(c);
          // 병합 셀은 왼쪽 위 칸의 값을 쓴다
          vals.push(clean(cell.isMerged && cell.master ? cell.master.value : cell.value));
          const f = cell.fill;
          fs.push(f && f.type === 'pattern' && f.pattern && f.pattern !== 'none' ? JSON.stringify(f.fgColor || {}) : '');
        }
        rows.push(vals);
        fills.push(fs);
      }
      return { name: ws.name, rows, fills };
    }).filter((t) => t.rows.some((r) => r.some(Boolean)));
  }
  // CSV: UTF-8 이 아니면 한글 엑셀이 저장한 EUC-KR(CP949) 로 읽는다
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('euc-kr').decode(buf); }
  text = text.replace(/^﻿/, '');
  const delim = (text.split('\n')[0].match(/\t/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
  const rows = [];
  let row = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(clean(cur)); cur = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(clean(cur)); cur = '';
      rows.push(row); row = [];
    } else cur += ch;
  }
  if (cur || row.length) { row.push(clean(cur)); rows.push(row); }
  return [{ name: 'CSV', rows }];
}

function scoreHeader(cells) {
  const map = guessColumns(cells);
  return Object.keys(map).length;
}

export function guessColumns(header) {
  const map = {};
  header.forEach((h, i) => {
    const t = clean(h).replace(/[\s_]/g, '');
    if (!t) return;
    for (const f of FIELDS) {
      if (map[f.key] !== undefined) continue;
      if (f.re.some((re) => re.test(t))) { map[f.key] = i; break; }
    }
  });
  // '동호' 한 칸이 있고 따로 된 동·호가 없으면 그걸 쓴다
  if (map.dong !== undefined && map.ho !== undefined) delete map.unit;
  return map;
}

// 가장 그럴듯한 시트·제목 줄 찾기
export function detect(tables) {
  let best = null;
  for (let s = 0; s < tables.length; s++) {
    const rows = tables[s].rows;
    for (let r = 0; r < Math.min(rows.length, 20); r++) {
      const sc = scoreHeader(rows[r]);
      const map = guessColumns(rows[r]);
      const usable = (map.dong !== undefined && map.ho !== undefined) || map.unit !== undefined || map.ho !== undefined;
      if (!usable) continue;
      if (!best || sc > best.score) best = { sheet: s, headerRow: r, score: sc, map };
    }
  }
  return best;
}

function splitUnit(v) {
  const s = clean(v);
  let m = s.match(/(\d{2,4})\s*동\s*[-\s]?\s*(\d{2,5})\s*호?/);
  if (m) return { dong: m[1], ho: m[2] };
  m = s.match(/^(\d{2,4})\s*[-_/.\s]\s*(\d{2,5})$/);
  if (m) return { dong: m[1], ho: m[2] };
  const d = s.replace(/\D/g, '');
  if (d.length === 7) return { dong: d.slice(0, 3), ho: d.slice(3) };
  if (d.length === 6) return { dong: d.slice(0, 3), ho: d.slice(3) };
  return null;
}
const normDong = (v) => clean(v).replace(/동$/, '').replace(/^제/, '').trim();
const normHo = (v) => { const s = clean(v).replace(/호$/, '').trim(); return /^\d+(\.0+)?$/.test(s) ? String(parseInt(s, 10)) : s; };

// 매핑대로 세대 목록 만들기. fill: 빈 칸을 위 값으로 채울 열들(병합 셀)
export function extractUnits(rows, headerRow, map, { fill = ['dong', 'type', 'gonggu', 'struct_opt', 'color'] } = {}) {
  const out = [];
  const issues = [];
  const last = {};
  const seen = new Set();
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row.some(Boolean)) continue;
    const get = (k) => {
      if (map[k] === undefined || map[k] === null || map[k] === '') return '';
      let v = clean(row[map[k]]);
      if (!v && fill.includes(k) && last[k]) v = last[k];
      if (v) last[k] = v;
      return v;
    };
    let dong = '';
    let ho = '';
    if (map.unit !== undefined && map.unit !== null && map.unit !== '') {
      const sp = splitUnit(row[map.unit]);
      if (sp) ({ dong, ho } = sp);
    }
    if (!dong) dong = normDong(get('dong'));
    else get('dong');
    if (!ho) {
      const hv = get('ho');
      const sp = splitUnit(hv);
      if (sp && !dong) ({ dong, ho } = sp); else ho = normHo(hv);
    }
    // 합계·소계 줄은 건너뛴다
    if (/합계|소계|계$|total/i.test(row.join(' ')) && !/^\d/.test(ho)) continue;
    if (!dong || !ho || !/\d/.test(ho)) {
      if (row.filter(Boolean).length >= 2) issues.push({ row: r + 1, text: row.filter(Boolean).slice(0, 6).join(' | '), why: '동·호를 읽지 못함' });
      continue;
    }
    const key = `${dong}-${ho}`;
    if (seen.has(key)) { issues.push({ row: r + 1, text: key, why: '같은 세대가 두 번 있음 (뒤의 것을 씀)' }); }
    seen.add(key);
    const has = (k) => map[k] !== undefined && map[k] !== null && map[k] !== '';
    // 파일에 없는 열은 undefined → 이미 넣어 둔 값을 지우지 않는다
    const opt = (k) => (has(k) ? get(k) : undefined);
    const status = opt('status');
    out.push({
      dong, ho, type: opt('type'), struct_opt: opt('struct_opt'), color: opt('color'), gonggu: opt('gonggu'), extra_opt: opt('extra_opt'),
      excluded: status === undefined ? undefined : /제외|미사용|^n$/i.test(status), floor: floorLine(ho).floor,
    });
  }
  // 같은 세대가 두 번이면 뒤의 것
  const byKey = new Map();
  for (const u of out) byKey.set(`${u.dong}-${u.ho}`, u);
  return { units: [...byKey.values()], issues: issues.slice(0, 50), issue_count: issues.length };
}

// 공구 규칙: 열이 없을 때 동별로 정하거나, N개로 나눈다
export function applyGonggu(units, rule) {
  if (!rule || rule.mode === 'column') return units;
  if (rule.mode === 'by_dong') {
    const m = rule.map || {};
    return units.map((u) => ({ ...u, gonggu: m[u.dong] ?? u.gonggu ?? '' }));
  }
  if (rule.mode === 'split') {
    const dongs = [...new Set(units.map((u) => u.dong))].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
    const n = Math.max(1, Math.min(Number(rule.count) || 1, dongs.length));
    const per = Math.ceil(dongs.length / n);
    const m = Object.fromEntries(dongs.map((d, i) => [d, `${Math.floor(i / per) + 1}공구`]));
    return units.map((u) => ({ ...u, gonggu: m[u.dong] }));
  }
  if (rule.mode === 'none') return units.map((u) => ({ ...u, gonggu: undefined }));
  return units;
}

export async function preview(buf, opts = {}) {
  const tables = await readTables(buf);
  if (!tables.length) return { ok: false, error: '파일에서 표를 찾지 못했습니다.' };
  const auto = detect(tables);
  // 골구도(층 × 호 라인 그림)인지: 시트마다 골구도로 읽어 보고, 목록 표보다 세대가 많으면 골구도로
  const grids = tables.map((x) => gridUnits(x));
  const bestGrid = grids.reduce((b, g, i) => (g.units.length > (grids[b]?.units.length || 0) ? i : b), 0);
  let layout = opts.layout;
  if (!layout) {
    const flatCount = auto ? extractUnits(tables[auto.sheet].rows, auto.headerRow, auto.map).units.length : 0;
    layout = grids[bestGrid].units.length > flatCount ? 'grid' : 'list';
  }
  if (layout === 'grid') {
    const sheet = opts.sheet !== undefined ? Number(opts.sheet) : bestGrid;
    const g = grids[sheet] || grids[bestGrid];
    return finish(tables, opts, {
      layout, sheet, header_row: 0, header: [], map: g.units.some((u) => u.gonggu) ? { gonggu: -1 } : {}, auto_found: g.units.length > 0, sample: [],
      units: g.units, issues: g.issues, issue_count: g.issue_count, grid: { skipped_color: g.skipped_color, skipped_mark: g.skipped_mark },
    });
  }
  const sheet = opts.sheet !== undefined ? Number(opts.sheet) : auto?.sheet ?? 0;
  const t = tables[sheet] || tables[0];
  const headerRow = opts.header_row !== undefined ? Number(opts.header_row) : (auto && auto.sheet === sheet ? auto.headerRow : 0);
  const header = t.rows[headerRow] || [];
  const map = opts.map || (auto && auto.sheet === sheet && auto.headerRow === headerRow ? auto.map : guessColumns(header));
  const { units, issues, issue_count: issueCount } = extractUnits(t.rows, headerRow, map);
  return finish(tables, opts, {
    layout, sheet, header_row: headerRow, header, map, auto_found: !!auto, sample: t.rows.slice(headerRow + 1, headerRow + 9),
    units, issues, issue_count: issueCount, grid_available: grids[bestGrid].units.length > 0,
  });
}

function finish(tables, opts, r) {
  const { units } = r;
  const rule = opts.gonggu_rule || null;
  const finalUnits = applyGonggu(units, rule);
  const dongs = [...new Set(finalUnits.map((u) => u.dong))].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  const combos = new Map();
  for (const u of finalUnits) {
    const k = `${u.type || ''}|${u.struct_opt || ''}`;
    combos.set(k, (combos.get(k) || 0) + 1);
  }
  return {
    ok: true,
    ...r,
    sheets: tables.map((x, i) => ({ index: i, name: x.name, rows: x.rows.length })),
    fields: FIELDS.map(({ key, label }) => ({ key, label })),
    units: finalUnits, unit_count: finalUnits.length,
    dongs, gonggu_values: [...new Set(finalUnits.map((u) => u.gonggu).filter(Boolean))],
    dong_gonggu: Object.fromEntries(dongs.map((d) => [d, finalUnits.find((u) => u.dong === d)?.gonggu || ''])),
    combos: [...combos.entries()].map(([k, n]) => ({ type: k.split('|')[0], struct_opt: k.split('|')[1], count: n })),
  };
}

// ───────── 골구도(가로 = 호 라인, 세로 = 층) 읽기 ─────────
// 동마다: 「호」 줄(라인 번호) · 위쪽 「NNN동」 · 아래 「평형/타입」 줄 · 왼쪽 층 번호 칸.
// 칸에 글자가 있으면 그 세대의 옵션(예: 주방 [리바트]), 비어 있으면 기본.
// 세대가 없는 칸: P·필로티·- 이거나, 글자 없이 다른 칸과 배경색이 다른 칸(피난층·탑상 등).
const NO_UNIT = /^(p|필로티|pilotis?|-|x|×|없음|무|피난|피난층|대피)$/i;
const isInt = (v) => /^\d{1,3}$/.test(clean(v));
export function gridUnits(table) {
  const { rows, fills = [] } = table;
  const fillAt = (r, c) => fills[r]?.[c] || '';
  const units = [];
  const issues = [];
  let skippedColor = 0;
  let skippedMark = 0;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      if (!/^(호|호수|라인|호라인)$/.test(row[c])) continue;
      if (c > 0 && row[c - 1] === row[c]) continue; // 병합된 같은 제목 칸
      // 오른쪽으로 라인 번호
      let k = c + 1;
      while (k < row.length && row[k] === row[c]) k++;
      const lines = [];
      while (k < row.length && isInt(row[k])) { lines.push({ col: k, line: Number(row[k]) }); k++; }
      if (!lines.length) continue;
      const c0 = lines[0].col;
      // 동: 바로 윗줄의 동 번호(구분 101) → 없으면 위로 올라가며 「NNN동」
      let dong = '';
      if (r > 0 && /^\d{2,4}$/.test(rows[r - 1][c0] || '')) dong = rows[r - 1][c0];
      for (let u = r - 1; !dong && u >= Math.max(0, r - 60); u--) {
        const m = (rows[u][c0] || '').match(/^(\d{2,4})\s*동$/);
        if (m) dong = m[1];
      }
      if (!dong) { issues.push({ row: r + 1, text: row.filter(Boolean).slice(0, 6).join(' | '), why: '골구도에서 동 번호를 찾지 못함' }); continue; }
      // 블록·공구 제목 (예: ■ [A1 블록] 101 ~ 106동) — 이 동보다 왼쪽에서 가장 가까운 것
      let gonggu = '';
      for (let u = r - 1; !gonggu && u >= Math.max(0, r - 60); u--) {
        let best = -1;
        rows[u].forEach((v, j) => { if (j <= c0 && /블[록럭]|공구/.test(v) && j > best) best = j; });
        if (best >= 0) {
          const m = rows[u][best].match(/\[?\s*([A-Za-z]?\d*\s*(블[록럭]|공구))\s*\]?/);
          gonggu = (m ? m[1] : rows[u][best]).replace(/\s+/g, '');
        }
      }
      // 아래로: 타입 줄과 층 줄
      const types = {};
      let seenFloor = false;
      const cells = [];
      for (let d = r + 1; d < rows.length; d++) {
        const label = rows[d][c] || '';
        if (/^(평형|타입|주택형|형별|type)$/i.test(label)) { for (const l of lines) types[l.col] = rows[d][l.col] || ''; continue; }
        if (!label) { if (seenFloor) break; continue; }
        if (!isInt(label) || Number(label) < 1) break;
        seenFloor = true;
        for (const l of lines) cells.push({ r: d, col: l.col, floor: Number(label), line: l.line });
      }
      if (!cells.length) continue;
      // 이 동 격자에서 가장 흔한 배경색 = 보통 세대 칸
      const cnt = new Map();
      for (const x of cells) { const f = fillAt(x.r, x.col); cnt.set(f, (cnt.get(f) || 0) + 1); }
      const normal = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0];
      for (const x of cells) {
        const v = clean(rows[x.r][x.col]);
        if (NO_UNIT.test(v)) { skippedMark++; continue; }
        if (!v && fillAt(x.r, x.col) !== normal) { skippedColor++; continue; }
        const ho = `${x.floor}${String(x.line).padStart(2, '0')}`;
        units.push({
          dong, ho, type: types[x.col] || '', struct_opt: v || '기본', color: undefined, gonggu: gonggu || undefined,
          extra_opt: undefined, excluded: undefined, floor: x.floor,
        });
      }
    }
  }
  const byKey = new Map();
  for (const u of units) {
    const key = `${u.dong}-${u.ho}`;
    if (byKey.has(key)) issues.push({ row: 0, text: key, why: '같은 세대가 두 번 있음 (뒤의 것을 씀)' });
    byKey.set(key, u);
  }
  return { units: [...byKey.values()], issues: issues.slice(0, 50), issue_count: issues.length, skipped_color: skippedColor, skipped_mark: skippedMark };
}
