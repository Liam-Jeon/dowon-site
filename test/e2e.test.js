// 실제 브라우저(Chromium)로 폰·웹 화면 흐름 검사: npm run test:e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, devices } from 'playwright';
import ExcelJS from 'exceljs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}`;
const PHOTO = path.join(ROOT, 'scripts/demo-photos/kitchen-white.jpg');
let dir;
let server;
let browser;
let seed;
const errors = [];
const link = (name) => seed.match(new RegExp(`${name}[^\\n]*?(http\\S+/i/\\S+)`))[1].replace(/http:\/\/localhost:\d+/, BASE);

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dowon-e2e-'));
  const env = { ...process.env, DATA_DIR: dir, PORT: String(PORT), BACKUP: 'off' };
  seed = execFileSync('node', ['scripts/seed-demo.js'], { cwd: ROOT, env, encoding: 'utf8' });
  server = spawn('node', ['server/index.js'], { cwd: ROOT, env, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* 아직 */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
});

after(async () => {
  await browser?.close();
  server?.kill();
  fs.rmSync(dir, { recursive: true, force: true });
  const real = errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e));
  assert.deepEqual(real, [], '화면 오류가 없어야 함');
});

async function open(name, device = devices['Pixel 7']) {
  const ctx = await browser.newContext({ ...device, geolocation: { latitude: 37.5666, longitude: 126.978 }, permissions: ['geolocation'], locale: 'ko-KR' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${name}] ${m.text()} @ ${page.url()}`); });
  page.on('pageerror', (e) => errors.push(`[${name}] ${e.message} @ ${page.url()}`));
  return { ctx, page };
}

async function pinLogin(page, url, digits) {
  await page.goto(url);
  await page.getByText('전화번호 뒤 4자리').waitFor();
  for (const d of digits) await page.locator('.keypad button', { hasText: new RegExp(`^${d}$`) }).click();
  await page.waitForURL(/\/s\//);
  // 출근한 사람에게 새 공지가 있으면 확인 창이 먼저 뜬다 (공지 강제 확인)
  const ack = page.locator('.sheet button', { hasText: '확인했습니다' });
  if (await ack.waitFor({ timeout: 3000 }).then(() => true).catch(() => false)) { await ack.click(); await page.locator('.sheet').waitFor({ state: 'detached' }); }
}

async function completeUnit(page, ho) {
  await page.locator('.cell', { hasText: ho }).first().click();
  await page.getByText('사진 찍기').waitFor();
  await page.locator('input[type=file][capture]').setInputFiles(PHOTO);
  await page.getByText('한 장 더 (1장)').waitFor({ timeout: 15000 });
  await page.locator('.actionbar .btn', { hasText: '완료' }).click();
  await page.getByRole('button', { name: '보내기' }).click();
  await page.getByText('완료 (검수 대기)').first().waitFor();
}

test('작업자: 4자리 접속 → 현황판 → 사진 찍고 완료 → 서버 반영', async () => {
  const { page } = await open('작업자');
  await pinLogin(page, link('김작업'), '0201');
  await page.getByText('내 할 일').waitFor();
  await page.locator('.tabbar a', { hasText: '현황판' }).click();
  await page.locator('.cell').first().waitFor();
  await completeUnit(page, '401');
  await page.waitForFunction(() => !document.querySelector('.syncbar'), null, { timeout: 15000 });
});

test('작업자: 갤러리에서 사진 고르기 → 「갤러리」 표시 → 완료', async () => {
  const { page } = await open('작업자-갤러리');
  await pinLogin(page, link('김작업'), '0201');
  await page.locator('.tabbar a', { hasText: '현황판' }).click();
  await page.locator('.cell', { hasText: '601' }).first().click();
  await page.getByText('갤러리에서').waitFor();
  await page.locator('input[type=file][multiple]').setInputFiles([PHOTO, path.join(ROOT, 'scripts/demo-photos/kitchen-gray.jpg')]);
  await page.getByText('한 장 더 (2장)').waitFor({ timeout: 15000 });
  assert.equal(await page.locator('.photo-label', { hasText: '갤러리' }).count(), 2);
  await page.locator('.actionbar .btn', { hasText: '완료' }).click();
  await page.getByRole('button', { name: '보내기' }).click();
  await page.getByText('완료 (검수 대기)').first().waitFor();
});

test('작업자: 전파 없이 완료 → 앱 다시 열어도 보관됨 → 전파 돌아오면 자동 전송', async () => {
  const { ctx, page } = await open('작업자-오프라인');
  await pinLogin(page, link('김작업'), '0201');
  await page.getByText('내 할 일').waitFor();
  await page.waitForTimeout(1500); // 서비스 워커 설치
  await page.reload();
  await page.getByText('내 할 일').waitFor();
  const boardUrl = page.url() + '/board';
  await page.goto(boardUrl);
  await page.locator('.cell').first().waitFor();
  await ctx.setOffline(true);
  await completeUnit(page, '501');
  await page.reload();
  const bar = page.locator('.syncbar');
  await bar.waitFor({ timeout: 10000 });
  assert.match(await bar.innerText(), /보관 1건/);
  await ctx.setOffline(false);
  await page.waitForFunction(() => !document.querySelector('.syncbar'), null, { timeout: 30000 });
});

const MANY = ['kitchen-white.jpg', 'kitchen-gray.jpg', 'kitchen-carcass.jpg'].map((f) => path.join(ROOT, 'scripts/demo-photos', f));
test('작업자: 전파 없이 사진 30장(10세대) → 앱 다시 열어도 그대로 → 전파 오면 전부 올라감, 메모리 안정', async () => {
  const { ctx, page } = await open('작업자-사진많이');
  await pinLogin(page, link('김작업'), '0201');
  await page.getByText('내 할 일').waitFor();
  const sid = page.url().split('/')[4];
  const boot = await page.evaluate(async (s) => (await fetch(`/api/sites/${s}/bootstrap`)).json(), sid);
  const yang = boot.processes.find((p) => p.name === '양중').id;
  const done = new Set(boot.ups.filter((u) => u[1] === yang && u[2] > 0).map((u) => u[0]));
  const targets = boot.units.filter((u) => !done.has(u[0]) && !u[6]).slice(-10).map((u) => u[0]);
  await page.goto(page.url() + '/board');
  await page.locator('.cell').first().waitFor();
  await page.waitForTimeout(1000);
  const cdp = await ctx.newCDPSession(page);
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); const m = await cdp.send('Performance.getMetrics'); return m.metrics.find((x) => x.name === 'JSHeapUsedSize').value / 1048576; };
  await cdp.send('Performance.enable');
  const heap0 = await heap();
  await ctx.setOffline(true);
  for (const uid of targets) {
    await page.goto(`${BASE}/s/${sid}/u/${uid}?p=${yang}`);
    for (let k = 1; k <= 3; k++) {
      await page.locator('input[type=file][capture]').evaluate((el) => { el.value = ''; });
      await page.locator('input[type=file][capture]').setInputFiles(MANY[k - 1]);
      await page.getByText(`한 장 더 (${k}장)`).waitFor({ timeout: 20000 });
    }
    await page.locator('.actionbar .btn', { hasText: '완료' }).click();
    await page.getByRole('button', { name: '보내기' }).click();
    await page.locator('.toast', { hasText: '완료 보관' }).first().waitFor();
  }
  const heapOffline = await heap();
  await page.reload(); // 앱을 껐다 켬 (전파 없음)
  await page.locator('.syncbar').waitFor({ timeout: 15000 });
  assert.match(await page.locator('.syncbar').innerText(), /보관 10건/);
  await ctx.setOffline(false);
  await page.waitForFunction(() => !document.querySelector('.syncbar'), null, { timeout: 120000 });
  const heapAfter = await heap();
  for (const uid of targets) {
    const d = await page.evaluate(async ([s, u]) => (await fetch(`/api/sites/${s}/units/${u}`)).json(), [sid, uid]);
    const it = d.items.find((x) => x.process_id === yang);
    assert.equal(it.status, 1, '완료가 서버에 반영');
    assert.equal(it.photos.length, 3, '사진 3장이 모두 올라감');
  }
  console.log(`    JS 메모리: 시작 ${heap0.toFixed(1)}MB → 사진 30장 보관 ${heapOffline.toFixed(1)}MB → 전송 뒤 ${heapAfter.toFixed(1)}MB`);
  assert.ok(heapAfter < heap0 + 40, '사진을 보낸 뒤 메모리가 크게 늘지 않아야 함');
});

test('관리자: 처리 목록 → 배분 확인 후 확정, 작업지시 올리기', async () => {
  const { page } = await open('관리자');
  await pinLogin(page, link('박관리'), '0301');
  await page.locator('.tile', { hasText: '검수 대기' }).click();
  await page.locator('.qrow', { hasText: '101-401' }).first().click();
  await page.locator('.actionbar .btn', { hasText: '확정' }).click();
  await page.locator('.alloc-sum.ok').waitFor();
  await page.locator('.sheet .btn.primary', { hasText: '확정' }).click();
  await page.locator('.toast', { hasText: '확정 보관' }).first().waitFor({ timeout: 15000 });
  await page.goto(page.url().replace(/\/(u|queue)\/.*/, '/wo-new'));
  await page.locator('textarea').fill('101동 3층 복도 자재 치우기');
  await page.getByRole('button', { name: '작업지시 올리기' }).click();
  await page.getByText('오늘 처리할 것').waitFor();
});

test('관리자: 작업지시 버튼이 바로 보이고, 작업자를 골라 대신 완료(관리자는 배분에서 빠짐)', async () => {
  const { page } = await open('관리자-대리');
  await pinLogin(page, link('박관리'), '0301');
  await page.getByText('＋ 작업지시', { exact: true }).first().waitFor();
  await page.locator('.tabbar a', { hasText: '현황판' }).click();
  await page.waitForURL(/\/board$/);
  await page.getByText('＋ 작업지시', { exact: true }).waitFor();
  await page.locator('.cell', { hasText: '602' }).first().click();
  await page.getByRole('button', { name: '작업', exact: true }).click();
  await page.getByText('누가 작업했나요?').waitFor();
  await page.locator('input[type=file][capture]').setInputFiles(PHOTO);
  await page.getByText('한 장 더 (1장)').waitFor({ timeout: 15000 });
  await page.locator('.actionbar .btn', { hasText: '완료' }).click();
  await page.getByText('누가 작업했는지').waitFor();
  await page.locator('.chip', { hasText: '김작업' }).click();
  await page.locator('.actionbar .btn', { hasText: '완료' }).click();
  await page.getByText('배분은 작업한 사람만').waitFor();
  await page.getByRole('button', { name: '보내기' }).click();
  await page.getByText('완료 (검수 대기)').first().waitFor();
  await page.getByText('김작업').first().waitFor();
});

test('마스터 웹: 모든 관리 화면이 열리고 엑셀을 내려받음', async () => {
  const { page } = await open('마스터', { viewport: { width: 1400, height: 900 } });
  await page.goto(`${BASE}/login`);
  await page.locator('input').first().fill('demo@dowon.kr');
  await page.locator('input[type=password]').fill('dowon1234');
  await page.getByRole('button', { name: '로그인' }).click();
  await page.locator('.site-card').first().click();
  await page.getByText('소공정별 진행률').waitFor();
  const sid = page.url().split('/')[4];
  for (const [p, txt] of [['units', '세대 현황'], ['inbox/review', '검수 대기'], ['inbox/blocked', '작업 가능'], ['inbox/wo', '작업지시'], ['inbox/history', '조회'],
    ['attendance', '출근 명단'], ['album', '사진 앨범'], ['payroll', '인건비와 데이터'], ['settings', '소공정'], ['setup-units', '세대 구성'], ['members', '현장 코드'],
    ['stats', '시공현황표'], ['contract', '타입별 합계'], ['directives', '현장소장에게 전달']]) {
    await page.goto(`${BASE}/w/${sid}/${p}`);
    await page.getByText(txt).first().waitFor({ timeout: 10000 });
  }
  await page.goto(`${BASE}/w/users`);
  await page.getByText('현장별 권한').first().waitFor({ timeout: 10000 });
  await page.goto(`${BASE}/w/${sid}/payroll`);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('지급 자료 엑셀 (5시트)').click()]);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(await dl.path());
  assert.equal(wb.worksheets.length, 5);
  // 테스트용 브라우저는 UTF-8 파일 이름(filename*)을 무시하므로 서버가 보낸 이름을 직접 확인
  const cd = await page.evaluate((u) => fetch(u).then((r) => r.headers.get('content-disposition')), `/api/sites/${sid}/payroll.xlsx`);
  assert.match(decodeURIComponent(cd.split("UTF-8''")[1]), /지급자료.*\.xlsx$/);
});
