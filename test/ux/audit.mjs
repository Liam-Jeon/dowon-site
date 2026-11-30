// 모든 역할·화면 자동 검수: 접근성(axe, WCAG 2.2 AA), 터치 크기, 가로 넘침, 콘솔 오류, 실패 요청, 문구
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const ROOT = path.resolve(import.meta.dirname, '../..');
const S = process.env.OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'dowon-ux-'));
const B = process.env.B;
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const seed = fs.readFileSync(process.env.SEED, 'utf8');
const link = (n) => seed.match(new RegExp(`${n}[^\\n]*?(http\\S+/i/\\S+)`))[1].replace(/http:\/\/localhost:\d+/, B);
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const report = [];
const geo = { geolocation: { latitude: 37.5666, longitude: 126.978 }, permissions: ['geolocation'] };

async function audit(p, role, path, minTarget) {
  const errs = []; const bad = [];
  const onErr = (e) => errs.push('JS: ' + e.message);
  const onCon = (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); };
  const onRes = (r) => { if (r.status() >= 400 && !/\/api\/(me|setup)$/.test(r.url())) bad.push(`${r.status()} ${r.url().replace(B, '')}`); };
  p.on('pageerror', onErr); p.on('console', onCon); p.on('response', onRes);
  await p.goto(B + path, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1800);
  // 강제 공지 확인 창 닫기
  for (let i = 0; i < 3; i++) { const sb = p.locator('.sheet .btn.primary, .sheet button').first(); if (await sb.count() && await sb.isVisible().catch(() => false)) { await sb.click().catch(() => {}); await p.waitForTimeout(400); } }
  await p.addScriptTag({ content: AXE });
  const r = await p.evaluate(async (minT) => {
    const ax = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } });
    const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const small = [];
    for (const el of document.querySelectorAll('a[href], button, input:not([type=hidden]):not([type=file]), select, textarea, [role=button]')) {
      if (!vis(el)) continue;
      const r = el.getBoundingClientRect();
      // 문장 안 링크는 제외 (WCAG 예외)
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p')) continue;
      if (el.type === 'checkbox' || el.type === 'radio') { const lab = el.closest('label'); if (lab && lab.getBoundingClientRect().height >= minT) continue; }
      if (r.height < minT - 0.5 || r.width < Math.min(minT, 24) - 0.5) small.push(`${el.tagName.toLowerCase()}「${(el.innerText || el.value || el.getAttribute('aria-label') || el.placeholder || '').trim().slice(0, 18)}」${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    const txt = document.body.innerText;
    const words = [...new Set((txt.match(/[가-힣A-Za-z0-9]*(\(으\)로|이\(가\)|을\(를\)|은\(는\)|과\(와\))|\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b|Invalid Date/g) || []))];
    return {
      axe: ax.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help, sample: v.nodes[0]?.target?.join(' ') + ' :: ' + (v.nodes[0]?.failureSummary || '').split('\n').slice(1, 2).join('') })),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      small: small.slice(0, 12), smallN: small.length,
      words,
      missing: /없는 화면|접근할 수 없습니다|찾을 수 없습니다/.test(txt),
      title: document.title, h1: document.querySelector('h1')?.innerText || '',
    };
  }, minTarget);
  p.off('pageerror', onErr); p.off('console', onCon); p.off('response', onRes);
  report.push({ role, path, ...r, errs, bad });
}

async function pinLogin(name, pin, ctxOpts) {
  const ctx = await b.newContext({ bypassCSP: true, ...ctxOpts, ...geo });
  const p = await ctx.newPage();
  await p.goto(link(name)); await p.getByText('전화번호 뒤 4자리').waitFor();
  for (const d of pin) await p.locator('.keypad button', { hasText: new RegExp(`^${d}$`) }).click();
  await p.waitForURL(/\/s\//); await p.waitForTimeout(800);
  return p;
}

// 마스터 (PC)
const D = await (await b.newContext({ bypassCSP: true, viewport: { width: 1366, height: 900 } })).newPage();
await D.goto(B + '/login'); await D.locator('input').first().fill('demo@dowon.kr'); await D.locator('input[type=password]').fill('dowon1234');
await D.getByRole('button', { name: '로그인' }).click(); await D.locator('.site-card').first().waitFor();
await D.locator('.site-card').first().click(); await D.waitForURL(/dashboard/);
const sid = D.url().split('/')[4];
const info = await D.evaluate(async (sid) => {
  const j = (u) => fetch(u).then((r) => r.json());
  const boot = await j(`/api/sites/${sid}/bootstrap`).catch(() => null);
  const wo = await j(`/api/sites/${sid}/queue?tab=wo`);
  const m = await j(`/api/sites/${sid}/members`);
  if (!m.members.some((x) => x.name === '최관리')) await fetch(`/api/sites/${sid}/members`, { method: 'POST', headers: { 'x-dw': '1', 'content-type': 'application/json' }, body: JSON.stringify({ name: '최관리', phone: '010-5555-0401', role: 'admin' }) });
  const m2 = await j(`/api/sites/${sid}/members`);
  return { unit: boot?.units?.[0]?.[0], units: boot?.units?.slice(0, 40).map((u) => u[0]), wo: wo.rows[0]?.workorder_id, adminTok: m2.members.find((x) => x.name === '최관리').invite_token, code: m.join_code };
}, sid);
const W = ['dashboard', 'stats', 'units', 'inbox/review', 'inbox/blocked', 'inbox/wo', 'inbox/history', 'directives', 'attendance', 'album', 'contract', 'payroll', 'settings', 'setup-units', 'members', 'wo-new', 'notice-new'];
for (const w of ['/w', '/w/users', '/account', ...W.map((x) => `/w/${sid}/${x}`)]) await audit(D, 'master-pc', w, 24);
// 마스터 폰
const DM = await (await b.newContext({ bypassCSP: true, ...devices['Pixel 7'], storageState: await D.context().storageState() })).newPage();
for (const w of ['/w', '/w/users', ...['dashboard', 'members', 'inbox/review', 'settings', 'payroll'].map((x) => `/w/${sid}/${x}`)]) await audit(DM, 'master-phone', w, 44);
// 작업자 (폰 · 작은 폰 360)
const K = await pinLogin('김작업', '0201', { ...devices['Galaxy S9+'], viewport: { width: 360, height: 740 } });
for (const w of [`/s/${sid}`, `/s/${sid}/board`, `/s/${sid}/u/${info.unit}`, `/s/${sid}/records`, `/s/${sid}/sync`, '/account', '/sites', ...(info.wo ? [`/s/${sid}/wo/${info.wo}`] : [])]) await audit(K, 'worker-phone360', w, 44);
// 현장소장 폰
const M = await pinLogin('박관리', '0301', devices['Pixel 7']);
for (const w of [`/s/${sid}`, `/s/${sid}/board`, `/s/${sid}/u/${info.unit}`, `/s/${sid}/stats`, `/s/${sid}/directives`, `/s/${sid}/wo-new`, `/s/${sid}/notice-new`, ...['review', 'blocked', 'redone', 'wo', 'attendance', 'join'].map((t) => `/s/${sid}/queue/${t}`), ...(info.wo ? [`/s/${sid}/wo/${info.wo}`] : []), `/w/${sid}/members`])
  await audit(M, 'chief-phone', w, 44);
// 관리자(본사) 폰
const A = await (await b.newContext({ bypassCSP: true, ...devices['Pixel 7'] })).newPage();
await A.goto(`${B}/i/${info.adminTok}`); await A.getByText('전화번호 뒤 4자리').waitFor(); for (const d of '0401') await A.locator('.keypad button', { hasText: new RegExp(`^${d}$`) }).click();
await A.waitForTimeout(1200);
for (const w of ['dashboard', 'stats', 'units', 'directives', 'inbox/review', 'album'].map((x) => `/w/${sid}/${x}`)) await audit(A, 'admin-phone', w, 44);
// 로그인 전 화면
const G = await (await b.newContext({ bypassCSP: true, ...devices['Pixel 7'] })).newPage();
for (const w of ['/welcome', '/', '/login', '/signup', `/join/${info.code}`, link('이작업').replace(B, '')]) await audit(G, 'guest-phone', w, 44);
await b.close();
fs.writeFileSync(S + '/report.json', JSON.stringify(report, null, 1));
// 요약
let tot = { axe: 0, small: 0, ovf: 0, err: 0, bad: 0, words: 0, missing: 0 };
for (const r of report) {
  const issues = [];
  if (r.axe.length) { tot.axe += r.axe.length; issues.push('AXE ' + r.axe.map((a) => `${a.id}(${a.impact},${a.n})`).join(' ')); }
  if (r.smallN) { tot.small += r.smallN; issues.push(`작은버튼 ${r.smallN}: ${r.small.slice(0, 4).join(', ')}`); }
  if (r.overflow > 1) { tot.ovf++; issues.push(`가로넘침 ${r.overflow}px`); }
  if (r.errs.length) { tot.err += r.errs.length; issues.push('오류 ' + r.errs.slice(0, 2).join(' | ')); }
  if (r.bad.length) { tot.bad += r.bad.length; issues.push('요청실패 ' + r.bad.slice(0, 3).join(' | ')); }
  if (r.words.length) { tot.words++; issues.push('문구 ' + r.words.join(',')); }
  if (r.missing) { tot.missing++; issues.push('화면없음/접근불가'); }
  console.log(`${issues.length ? '✗' : '✓'} [${r.role}] ${r.path.replace(sid, 'SID')}${issues.length ? '\n    ' + issues.join('\n    ') : ''}`);
}
console.log('합계', JSON.stringify(tot), '화면', report.length);
process.exitCode = Object.values(tot).some((v) => v > 0) ? 1 : 0;
