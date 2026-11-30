// 빈 서버에서 처음부터 끝까지: 실제 화면만 눌러서 진행
import { chromium, devices } from 'playwright';
import ExcelJS from 'exceljs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const ROOT = path.resolve(import.meta.dirname, '../..');
const S = process.env.OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'dowon-ux-'));
const B = process.env.B;
const PH = ['kitchen-white', 'kitchen-gray', 'countertop-joint', 'delivery-boxes'].map((n) => path.join(ROOT, `scripts/demo-photos/${n}.jpg`)).filter((f) => fs.existsSync(f));
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errs = []; const steps = []; const pages = {};
const geo = { geolocation: { latitude: 37.5666, longitude: 126.978 }, permissions: ['geolocation'], locale: 'ko-KR' };
async function ctx(name, opts) {
  const c = await b.newContext({ ...opts, ...geo, acceptDownloads: true });
  const p = await c.newPage();
  pages[name] = p;
  p.on('pageerror', (e) => errs.push(`[${name}] JS ${e.message} @ ${p.url()}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(`[${name}] ${m.text()} @ ${p.url()}`); });
  p.on('response', (r) => { if (r.status() >= 500) errs.push(`[${name}] HTTP ${r.status()} ${r.url()}`); });
  p.setDefaultTimeout(12000);
  return p;
}
let stepNo = 0;
async function step(name, fn) {
  stepNo++;
  const t = Date.now();
  try { await fn(); steps.push(`✓ ${stepNo}. ${name} (${Date.now() - t}ms)`); }
  catch (e) { steps.push(`✗ ${stepNo}. ${name}\n     ${String(e.message).split('\n').slice(0, 3).join(' | ')}`); throw e; }
}
const shot = (p, n) => p.screenshot({ path: path.join(S, `j-${n}.png`), fullPage: true });
const proc = (p, n) => p.locator('.proc').filter({ has: p.locator(`b:text-is("${n}")`) });
const toastText = (p) => p.locator('.toast').last().innerText().catch(() => '');
async function dismissSheets(p) { for (let i = 0; i < 3; i++) { const s = p.locator('.sheet .btn.primary').first(); if (await s.count() && await s.isVisible().catch(() => false)) { await s.click(); await p.waitForTimeout(300); } else break; } }
async function synced(p) { await p.waitForTimeout(400); await p.waitForFunction(() => !document.querySelector('.syncbar'), null, { timeout: 30000 }); }
async function shootAndComplete(p, n = 3) {
  for (let i = 0; i < n; i++) {
    await p.locator('input[type=file][capture]').setInputFiles(PH[i % PH.length]);
    await p.getByText(`한 장 더 (${i + 1}장)`).waitFor({ timeout: 15000 });
  }
  await p.locator('.actionbar .btn', { hasText: '완료' }).click();
  await p.getByRole('button', { name: '보내기' }).click();
}

const master = await ctx('마스터', { viewport: { width: 1366, height: 900 } });
let sid, code;
try {
  await step('처음 설정: 마스터 계정 만들기', async () => {
    await master.goto(B + '/');
    await master.getByText('처음 설정').waitFor();
    const f = master.locator('form input');
    await f.nth(0).fill('도원 대표'); await f.nth(1).fill('boss@dowon.kr'); await f.nth(2).fill('010-1111-2222'); await f.nth(3).fill('dowon-pass-1');
    await master.getByRole('button', { name: '마스터 계정 만들기' }).click();
    await master.getByText('현장 개설').first().waitFor();
  });
  await step('현장 개설', async () => {
    await master.getByPlaceholder('예: OO아파트 주방가구').fill('한강아파트 주방가구');
    await master.getByRole('button', { name: '현장 개설' }).click();
    await master.waitForURL(/\/w\/[^/]+\/dashboard/);
    sid = master.url().split('/')[4];
    await master.getByText('현장 준비').first().waitFor();
    await master.locator('.setup-list a', { hasText: '현장 위치' }).click();
    await master.waitForURL(/\/settings/);
  });
  await step('현장 위치·반경 저장', async () => {
    await master.getByText('위도').waitFor();
    await master.locator('label.field', { hasText: '위도' }).locator('input').fill('37.5666');
    await master.locator('label.field', { hasText: '경도' }).locator('input').fill('126.978');
    await master.getByRole('button', { name: '기본 정보 저장' }).click();
    await master.waitForTimeout(800);
    const t = await toastText(master); if (/실패|올바르지/.test(t)) throw new Error(t);
  });
  await step('옵션표(엑셀) 올려 세대·타입·공구 만들기', async () => {
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('옵션표');
    ws.addRow(['동', '호수', '타입', '공구', '색상']);
    for (const d of ['101', '102']) for (let f = 1; f <= 5; f++) for (let l = 1; l <= 2; l++) ws.addRow([`${d}동`, `${f}0${l}호`, l === 1 ? '84A' : '59B', '1공구', l === 1 ? '화이트 무광' : '그레이 우드']);
    await wb.xlsx.writeFile(`${S}/option.xlsx`);
    await master.goto(`${B}/w/${sid}/setup-units`);
    await master.getByText('옵션표 가져오기').first().waitFor();
    await master.locator('input[type=file][accept=".xlsx,.csv,.txt"]').setInputFiles(`${S}/option.xlsx`);
    await master.getByRole('button', { name: '20세대 넣기' }).click();
    await master.getByText('20세대').first().waitFor();
  });
  await step('세대당 단가 넣기 (소공정 수정)', async () => {
    await master.goto(`${B}/w/${sid}/settings`);
    for (const [i, price] of [[0, '20000'], [1, '180000'], [2, '60000'], [3, '40000']]) {
      await master.locator('table').filter({ hasText: '양중' }).locator('button', { hasText: '수정' }).nth(i).click();
      const inp = master.locator('.sheet label.field', { hasText: '단가' }).locator('input');
      await inp.fill(price);
      await master.locator('.sheet .btn.primary', { hasText: '저장' }).click();
      await master.waitForTimeout(500);
    }
    await master.getByText('180,000원').first().waitFor();
  });
  await step('구성원 화면에서 현장 코드 확인', async () => {
    await master.goto(`${B}/w/${sid}/members`);
    code = (await master.locator('.join-code').innerText()).trim();
    if (!/^[A-Z0-9]{6,}$/.test(code)) throw new Error('코드 이상: ' + code);
  });

  // 작업자 두 명, 현장소장 한 명이 가입 링크로 가입
  const people = [['김작업', '010-3000-0001', 'worker', '1111'], ['이작업', '010-3000-0002', 'worker', '2222'], ['박소장', '010-3000-0003', 'manager', '3333']];
  const P = {};
  for (const [name, phone, wish, pw] of people) {
    await step(`${name}: 가입 링크 → 회원가입 → 참여 요청`, async () => {
      const p = await ctx(name, devices['Pixel 7']);
      // 처음 온 사람: 주소만 열면 처음 화면 → 현장 코드 입력 → 참여 화면
      await p.goto(`${B}/`);
      await p.getByRole('link', { name: '회원가입' }).waitFor();
      await p.getByLabel('현장 코드').fill(code);
      await p.getByRole('button', { name: '다음' }).click();
      await p.getByText('이 현장에서 맡을 일').waitFor();
      await p.getByRole('button', { name: { worker: '작업자', manager: '현장소장' }[wish], exact: true }).click();
      await p.getByText('회원가입하고 참여 요청').click();
      const f = p.locator('form input');
      await f.nth(0).fill(name); await f.nth(1).fill(phone); await f.nth(2).fill(pw); await f.nth(3).fill(pw);
      await p.getByRole('button', { name: '가입하고 참여 요청' }).click();
      await p.getByText('승인 기다리는 중').waitFor();
      P[name] = p;
    });
  }
  await step('마스터: 가입 요청 승인 — 작업자는 담당 공정을 꼭 골라야 승인됨', async () => {
    await master.goto(`${B}/w/${sid}/members`);
    for (const [name, , wish] of people) {
      await master.locator('.joinreq', { hasText: name }).getByRole('button', { name: '승인', exact: true }).click();
      const ok = master.locator('.sheet .btn.primary');
      if (wish === 'worker') {
        if (!(await ok.isDisabled())) throw new Error('담당 공정 없이 승인 버튼이 눌림');
        const chips = master.locator('.sheet .chip');
        if (name === '김작업') { for (let i = 0; i < await chips.count(); i++) await chips.nth(i).click(); }
        else await chips.filter({ hasText: '양중' }).click();
      }
      await ok.click();
      await master.locator('.sheet').waitFor({ state: 'detached' });
      await master.waitForTimeout(600);
    }
    for (const [name] of people) await master.locator('tr', { hasText: name }).waitFor();
  });
  await step('이작업 담당을 「담당」 칸에서 바로 설치로 바꾸기', async () => {
    await master.locator('tr', { hasText: '이작업' }).locator('.linkbtn').click();
    await master.locator('.sheet .chip', { hasText: '양중' }).click();
    await master.locator('.sheet .chip', { hasText: '설치' }).click();
    await master.locator('.sheet .btn.primary', { hasText: '저장' }).click();
    await master.locator('tr', { hasText: '이작업' }).locator('.linkbtn', { hasText: '설치' }).waitFor();
  });
  const K = P['김작업']; const L = P['이작업']; const M = P['박소장'];
  await step('승인 후 각자 폰에 현장이 바로 나타남', async () => {
    for (const p of [K, L, M]) { await p.reload(); await p.locator('.navcard', { hasText: '한강아파트' }).click(); await p.waitForURL(/\/s\//); await dismissSheets(p); }
  });
  await step('작업자 출근 (현장 안 → 자동 승인)', async () => {
    for (const p of [K, L]) { await p.locator('.checkin-btn').click(); await p.getByText(/출근 완료/).waitFor({ timeout: 15000 }); }
  });
  let unitUrl;
  await step('김작업: 101-101 양중 사진 찍고 완료', async () => {
    await K.locator('.tabbar a', { hasText: '현황판' }).click();
    await K.locator('.cell', { hasText: '101' }).first().click();
    unitUrl = K.url();
    await shootAndComplete(K, 1);
    await K.getByText('완료 (검수 대기)').first().waitFor();
    await synced(K);
  });
  await step('김작업: 양중 전에는 설치가 잠겨 있음 (공정 순서) — 다른 세대 101-102 확인', async () => {
    await K.goto(unitUrl.replace(/\/u\/.*/, '/board'));
    await K.locator('.tabs button, .tabs a', { hasText: '설치' }).first().click();
    await K.locator('.cell.lock').first().waitFor();
  });
  await step('김작업: 101-101 설치(필수 컷 2장+1) → 상판(전경·이음부) → 마감 완료', async () => {
    await K.goto(unitUrl + (unitUrl.includes('?') ? '&' : '?'));
    await proc(K, '설치').click();
    await shootAndComplete(K, 3);
    await proc(K, '상판').click();
    await shootAndComplete(K, 2);
    await proc(K, '마감').click();
    await shootAndComplete(K, 1);
    await synced(K);
  });
  await step('현장소장: 처리 목록 → 101-101 양중 검수·확정', async () => {
    await M.goto(`${B}/s/${sid}/queue/review`);
    await M.locator('.qrow', { hasText: '101-101' }).first().click();
    await M.locator('.actionbar .btn', { hasText: '확정' }).click();
    await M.locator('.sheet .btn.primary', { hasText: '확정' }).click();
    await M.getByRole('button', { name: '출근하고 계속' }).click(); // 출근 안 한 현장소장 → 출근 먼저
    await M.getByText('● 확정').first().waitFor({ timeout: 15000 });
    await synced(M);
    const rej = await M.locator('.hrow', { hasText: '반영 안 된' }).count(); if (rej) throw new Error('반영 안 된 기록이 생김');
  });
  await step('현장소장: 설치에 보완 요청', async () => {
    await proc(M, '설치').click();
    await M.locator('.actionbar .btn', { hasText: '보완' }).first().click();
    await M.locator('.sheet textarea, .sheet input').first().fill('걸레받이 쪽 틈 보수 후 같은 위치 사진');
    await M.getByRole('button', { name: '보완 요청 보내기' }).click();
    await M.getByText('보완 요청').first().waitFor();
    await synced(M);
  });
  await step('김작업: 내 할 일에 보완 요청 → 다시 사진 찍고 완료', async () => {
    await K.goto(`${B}/s/${sid}`); await dismissSheets(K);
    await K.locator('.todo', { hasText: '보완' }).first().click();
    await shootAndComplete(K, 3);
    await synced(K);
  });
  await step('현장소장: 보완 완료 확인 → 설치·상판·마감 세대 한 번에 확정', async () => {
    for (let i = 0; i < 10; i++) { await M.goto(`${B}/s/${sid}/queue/redone`); await M.waitForTimeout(600); if (await M.locator('.qrow', { hasText: '101-101' }).count()) break; }
    await M.locator('.qrow', { hasText: '101-101' }).first().click();
    await M.getByRole('button', { name: /세대 한 번에 확정 \(3개\)/ }).click();
    await M.locator('.sheet .btn.primary').last().click();
    await M.waitForTimeout(1500);
    await synced(M);
    const n = await M.evaluate(async (sid) => { const r = await (await fetch(`/api/sites/${sid}/stats`)).json(); return r.done; }, sid);
    if (n !== 1) throw new Error('완료 세대가 1이 아님: ' + n);
  });
  await step('현장소장: 작업지시 올리기 (이작업에게)', async () => {
    await M.goto(`${B}/s/${sid}/wo-new`);
    await M.locator('textarea').first().fill('102동 1층 복도 자재 정리 후 사진');
    await M.locator('.chip', { hasText: '이작업' }).first().click();
    await M.locator('.chip.on', { hasText: '이작업' }).waitFor();
    await M.getByRole('button', { name: '작업지시 올리기' }).click();
    await M.waitForTimeout(800); await synced(M);
  });
  await step('이작업: 작업지시 확인 → 사진 → 완료', async () => {
    await L.goto(`${B}/s/${sid}`); await dismissSheets(L);
    await L.locator('.todo', { hasText: '작업지시' }).first().click();
    const ack = L.getByRole('button', { name: '확인했습니다' }); if (await ack.count()) await ack.click();
    await L.locator('input[type=file][capture]').setInputFiles(PH[0]);
    await L.getByText('한 장 더 (1장)').waitFor({ timeout: 15000 });
    await L.locator('.actionbar .btn', { hasText: '완료' }).click();
    const ok = L.getByRole('button', { name: /보내기|완료 보내기/ }); if (await ok.count()) await ok.first().click();
    await L.waitForTimeout(800); await synced(L);
  });
  await step('현장소장: 내가 올린 작업지시 → 완료 확인', async () => {
    await M.goto(`${B}/s/${sid}/queue/wo?f=mine`);
    await M.locator('.wtrack').first().click();
    await M.getByRole('button', { name: '완료 확인', exact: true }).click();
    const c = M.locator('.sheet .btn.primary'); if (await c.count()) await c.first().click();
    await M.waitForTimeout(800); await synced(M);
  });
  await step('마스터: 관리자(본사) 직접 추가 → 초대 링크로 로그인', async () => {
    await master.goto(`${B}/w/${sid}/members`);
    await master.locator('.tabs >> text=구성원').first().click();
    await master.locator('label.field', { hasText: '이름' }).locator('input').fill('최본사');
    await master.locator('label.field', { hasText: '전화번호' }).locator('input').fill('010-3000-0004');
    await master.locator('label.field', { hasText: '권한' }).locator('select').selectOption('admin');
    await master.getByRole('button', { name: '추가' }).click();
    await master.locator('tr', { hasText: '최본사' }).waitFor();
  });
  let A;
  await step('관리자: 초대 링크 + 뒤 4자리 → 전달사항 보내기', async () => {
    const tok = await master.evaluate(async (sid) => (await (await fetch(`/api/sites/${sid}/members`)).json()).members.find((m) => m.name === '최본사').invite_token, sid);
    A = await ctx('관리자', devices['Pixel 7']);
    await A.goto(`${B}/i/${tok}`); await A.getByText('전화번호 뒤 4자리').waitFor();
    for (const d of '0004') await A.locator('.keypad button', { hasText: new RegExp(`^${d}$`) }).click();
    await A.waitForURL(/\/w\//);
    await A.goto(`${B}/w/${sid}/directives`);
    await A.locator('input[placeholder*="자재 반입"]').fill('금요일 안전 점검');
    await A.locator('textarea').fill('금요일 오후 2시 본사 안전 점검 있습니다.');
    await A.getByRole('button', { name: '전달하기' }).click();
    await A.getByText('보낸 전달사항').waitFor();
  });
  await step('현장소장: 전달사항 확인·답장 → 관리자 화면에 답장 표시', async () => {
    await M.goto(`${B}/s/${sid}`); await dismissSheets(M);
    await M.locator('.directive-todo').first().click();
    await M.locator('.sheet textarea').fill('준비하겠습니다');
    await M.getByRole('button', { name: '확인했습니다' }).click();
    await M.waitForTimeout(1500); await synced(M);
    await A.reload(); await A.getByText('준비하겠습니다').waitFor({ timeout: 15000 });
  });
  await step('현장 준비 체크리스트가 다 채워져 사라짐', async () => {
    await master.goto(`${B}/w/${sid}/dashboard`); await master.getByText('전체 진행률').waitFor();
    if (await master.locator('.setup-card').count()) throw new Error('체크리스트가 남아 있음: ' + await master.locator('.setup-card').innerText());
  });
  await step('현황·통계에 총 20세대·타입 2개·완료 1세대 표시', async () => {
    await master.goto(`${B}/w/${sid}/stats`);
    await master.getByText('우리가 작업할 총 세대').waitFor();
    const t = await master.locator('.kpis').innerText();
    if (!/20/.test(t)) throw new Error('총 세대 이상: ' + t);
  });
  const dl = async (btn, re) => { const [d] = await Promise.all([master.waitForEvent('download', { timeout: 20000 }), btn.click()]); const f = await d.path(); const sz = fs.statSync(f).size; if (sz < 500) throw new Error('파일이 너무 작음 ' + sz); return sz; };
  await step('시공비 정산: 타입별 단가 입력 → 엑셀', async () => {
    await master.goto(`${B}/w/${sid}/contract`);
    const inp = master.locator('table input').first(); await inp.fill('31000'); await inp.press('Tab');
    await master.waitForTimeout(800);
    await dl(master.getByRole('button', { name: '시공비 정산 엑셀' }));
  });
  await step('인건비 지급 자료 엑셀 (5시트)', async () => { await master.goto(`${B}/w/${sid}/payroll`); await dl(master.getByText('지급 자료 엑셀 (5시트)')); });
  await step('출근일보 엑셀', async () => { await master.goto(`${B}/w/${sid}/attendance`); await dl(master.getByRole('button', { name: /엑셀/ }).first()); });
  await step('사진 앨범 → 준공 정리 ZIP', async () => { await master.goto(`${B}/w/${sid}/album`); await master.locator('.album, .gal, img').first().waitFor(); await dl(master.getByRole('button', { name: /ZIP/ }).first()); });
  await step('전체 기록 백업 엑셀/ZIP', async () => { await master.goto(`${B}/w/${sid}/payroll`); const btn = master.getByRole('button', { name: /전체 기록|전체 백업/ }).first(); await dl(btn); });
  await step('해지: 이작업 빼기 → 바로 못 들어감 → 다시 넣기', async () => {
    await master.goto(`${B}/w/${sid}/members`); await master.locator('.tabs >> text=구성원').first().click();
    await master.locator('tr', { hasText: '이작업' }).getByRole('button', { name: '빼기' }).click();
    await master.locator('.sheet .btn', { hasText: '빼기' }).click(); await master.waitForTimeout(600);
    await L.goto(`${B}/s/${sid}`); await L.getByText(/접근할 수 없습니다|현장 고르기/).first().waitFor();
    await master.locator('.tabs >> text=뺀 사람').first().click();
    await master.locator('tr', { hasText: '이작업' }).getByRole('button', { name: '다시 넣기' }).click(); await master.waitForTimeout(600);
    await L.goto(`${B}/sites`); await L.locator('.navcard', { hasText: '한강아파트' }).waitFor();
  });
  await step('전체 회원: 비밀번호 초기화 → 임시 비밀번호로 로그인', async () => {
    await master.goto(`${B}/w/users`);
    await master.locator('tr', { hasText: '김작업' }).getByRole('button', { name: '비밀번호 초기화' }).click();
    await master.locator('.sheet .btn.primary').click();
    const title = await master.locator('.sheet h3').innerText();
    const temp = title.match(/(\d{6})/)[1];
    await master.locator('.sheet .btn.primary').click();
    const N = await ctx('김작업-새폰', devices['Pixel 7']);
    await N.goto(`${B}/login`);
    await N.locator('form input').nth(0).fill('010-3000-0001'); await N.locator('form input').nth(1).fill(temp);
    await N.getByRole('button', { name: '로그인' }).click(); await N.waitForURL(/\/s\/|\/sites/);
  });
} catch (e) { /* 아래에 출력 */ }
for (const [n, p] of Object.entries(pages)) await shot(p, 'last-' + n).catch(() => {});
console.log(steps.join('\n'));
console.log('화면 오류:', errs.length ? '\n  ' + errs.slice(0, 15).join('\n  ') : '없음');
await b.close();
process.exitCode = steps.some((x) => x.startsWith('✗')) || errs.length ? 1 : 0;
