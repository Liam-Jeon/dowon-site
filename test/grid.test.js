// 골구도(층 × 호 라인 그림) 옵션표 읽기
import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { preview } from '../server/optiontable.js';

test('골구도: 동·라인·층 → 세대, 칸 글자 = 옵션, P·색칠된 빈 칸 = 세대 없음, 블록 = 공구', async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('소셜,주방');
  ws.getCell('B1').value = '■ [A1 블록] 101 ~ 102동';
  ws.getCell('B3').value = '101동';
  ws.getRow(5).values = [null, '구분', 101, 101];
  ws.getRow(6).values = [null, '호', 2, 1];
  ws.getRow(7).values = [null, '평형', '59A', '84A'];
  ws.getRow(8).values = [null, 3, '주방\n[리바트]', null];
  ws.getRow(9).values = [null, 2, null, null];
  ws.getRow(10).values = [null, 1, 'P', { formula: 'A1', result: undefined }];
  ws.getRow(11).values = [null, 'B1(H)', 5955, 5955];
  ws.getCell('D9').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } }; // 피난층: 세대 없음
  const r = await preview(Buffer.from(await wb.xlsx.writeBuffer()));
  assert.equal(r.layout, 'grid');
  const units = Object.fromEntries(r.units.map((u) => [u.ho, u]));
  assert.deepEqual(Object.keys(units).sort(), ['101', '202', '301', '302']);
  assert.equal(units['302'].struct_opt, '주방 [리바트]');
  assert.equal(units['302'].type, '59A');
  assert.equal(units['301'].struct_opt, '기본');
  assert.equal(units['301'].type, '84A');
  assert.equal(units['101'].gonggu, 'A1블록');
  assert.equal(r.grid.skipped_mark, 1);
  assert.equal(r.grid.skipped_color, 1);
});

test('표준 양식: 틀린 칸을 줄·칸으로 짚고, 맞으면 세대·물량을 돌려줌', async () => {
  const { checkTemplate } = await import('../server/unittemplate.js');
  const procs = [{ id: 'p1', name: '설치' }];
  const make = async (rows, qrows) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('세대 구성');
    ws.addRow(['동', '호수', '타입', '구조옵션', '색상', '공구', '부가옵션', '상태']);
    rows.forEach((r) => ws.addRow(r));
    if (qrows) { const q = wb.addWorksheet('물량'); q.addRow(['동', '호수', '타입', '설치(m2)']); qrows.forEach((r) => q.addRow(r)); }
    return Buffer.from(await wb.xlsx.writeBuffer());
  };
  let r = await checkTemplate(await make([['101동', 1503, '84A', '', '', '1공구', '', '사용'], [101, '1504호', '84B', '확장', '', '', '', '제외']], [[101, 1503, '', 12.5]]), procs);
  assert.equal(r.error_count, 0, JSON.stringify(r.errors));
  assert.deepEqual(r.units.map((u) => `${u.dong}-${u.ho}`), ['101-1503', '101-1504']);
  assert.equal(r.units[1].excluded, true);
  assert.deepEqual(r.qty, [{ dong: '101', ho: '1503', process_id: 'p1', qty: 12.5 }]);
  r = await checkTemplate(await make([['', 1503], [101, 'abc'], [101, 1503, '', '', '', '', '', '보류'], [101, 1503], [101, 1503]], [[101, 9999, '', 'x']]), procs);
  const whys = r.errors.map((e) => `${e.sheet}:${e.row}:${e.why}`);
  assert.ok(whys.some((w) => w.startsWith('세대 구성:2:동이 비어')), whys.join('\n'));
  assert.ok(whys.some((w) => w.startsWith('세대 구성:3:호수는')));
  assert.ok(whys.some((w) => w.startsWith('세대 구성:4:상태는')));
  assert.ok(whys.some((w) => w.startsWith('세대 구성:5:같은 세대')));
  assert.ok(whys.some((w) => w.startsWith('물량:2:세대 구성에 없는')));
  r = await checkTemplate(Buffer.from('아무거나'), procs);
  assert.equal(r.error_count, 1);
});
