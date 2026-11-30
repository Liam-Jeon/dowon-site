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
  if (typeof v === 'object') v = v.result ?? v.text ?? (v.richText ? v.richText.map((t) => t.text).join('') : String(v));
  return String(v).replace(/\s+/g, ' ').trim();
};

// 엑셀 또는 CSV 를 시트 목록 [{ name, rows: string[][] }] 로
export async function readTables(buf) {
  if (buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    return wb.worksheets.map((ws) => {
      const rows = [];
      const n = Math.min(ws.rowCount, 20000);
      for (let r = 1; r <= n; r++) {
        const row = ws.getRow(r);
        const vals = [];
        for (let c = 1; c <= Math.min(ws.columnCount, 80); c++) {
          const cell = row.getCell(c);
          // 병합 셀은 왼쪽 위 칸의 값을 쓴다
          vals.push(clean(cell.isMerged && cell.master ? cell.master.value : cell.value));
        }
        rows.push(vals);
      }
      return { name: ws.name, rows };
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
  const sheet = opts.sheet !== undefined ? Number(opts.sheet) : auto?.sheet ?? 0;
  const t = tables[sheet] || tables[0];
  const headerRow = opts.header_row !== undefined ? Number(opts.header_row) : (auto && auto.sheet === sheet ? auto.headerRow : 0);
  const header = t.rows[headerRow] || [];
  const map = opts.map || (auto && auto.sheet === sheet && auto.headerRow === headerRow ? auto.map : guessColumns(header));
  const { units, issues, issue_count: issueCount } = extractUnits(t.rows, headerRow, map);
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
    sheets: tables.map((x, i) => ({ index: i, name: x.name, rows: x.rows.length })),
    sheet, header_row: headerRow, header, map, fields: FIELDS.map(({ key, label }) => ({ key, label })),
    auto_found: !!auto,
    sample: t.rows.slice(headerRow + 1, headerRow + 9),
    units: finalUnits, unit_count: finalUnits.length, issues, issue_count: issueCount,
    dongs, gonggu_values: [...new Set(finalUnits.map((u) => u.gonggu).filter(Boolean))],
    dong_gonggu: Object.fromEntries(dongs.map((d) => [d, finalUnits.find((u) => u.dong === d)?.gonggu || ''])),
    combos: [...combos.entries()].map(([k, n]) => ({ type: k.split('|')[0], struct_opt: k.split('|')[1], count: n })),
  };
}
