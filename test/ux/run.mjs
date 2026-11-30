// 사용성 검수: npm run test:ux
//  1) 빈 서버에서 처음 설정 → 현장 개설 → … → 비밀번호 초기화까지 실제 화면으로 (journey)
//  2) 데모 현장의 모든 역할·화면을 WCAG 2.2 AA(axe) · 터치 크기 · 가로 넘침 · 오류 · 문구로 검사 (audit)
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'dowon-ux-'));
async function server(dir, port, seed) {
  const env = { ...process.env, DATA_DIR: dir, PORT: String(port), BACKUP: 'off', PUBLIC_URL: `http://localhost:${port}` };
  let seedFile = null;
  if (seed) { seedFile = path.join(out, `seed-${port}.txt`); fs.writeFileSync(seedFile, execFileSync('node', ['scripts/seed-demo.js'], { cwd: ROOT, env, encoding: 'utf8' })); }
  const p = spawn('node', ['server/index.js'], { cwd: ROOT, env, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`http://localhost:${port}/api/health`)).ok) break; } catch { /* 아직 */ } await new Promise((r) => setTimeout(r, 200)); }
  return { p, seedFile, base: `http://localhost:${port}` };
}
const run = (file, env) => new Promise((resolve) => { const c = spawn('node', [path.join(import.meta.dirname, file)], { cwd: ROOT, env: { ...process.env, ...env, OUT: out }, stdio: 'inherit' }); c.on('exit', (code) => resolve(code)); });
const port = 4100 + Math.floor(Math.random() * 400);
const j = await server(fs.mkdtempSync(path.join(os.tmpdir(), 'dowon-j-')), port, false);
console.log('── 처음부터 끝까지 사용자 여정 ──');
const c1 = await run('journey.mjs', { B: j.base });
j.p.kill();
const a = await server(fs.mkdtempSync(path.join(os.tmpdir(), 'dowon-a-')), port + 1, true);
console.log('── 모든 화면 자동 검수 ──');
const c2 = await run('audit.mjs', { B: a.base, SEED: a.seedFile });
a.p.kill();
console.log(`결과 파일·스크린샷: ${out}`);
process.exit(c1 || c2 ? 1 : 0);
