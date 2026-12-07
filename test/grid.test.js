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
