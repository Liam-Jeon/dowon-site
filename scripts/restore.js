// 복원: npm run restore -- <전체백업.zip 또는 dowon-*.sqlite>
// 서버를 멈춘 뒤 실행하세요. 지금 DB 는 data/before-restore-<시각>/ 로 옮겨 둡니다(지우지 않음).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openDb } from '../server/db.js';
import { integrityCheck } from '../server/backup.js';
import { verifyChain } from '../server/domain.js';

process.removeAllListeners('warning');
const src = process.argv[2];
if (!src || !fs.existsSync(src)) {
  console.error('사용법: npm run restore -- <전체백업.zip 또는 백업 .sqlite 파일>');
  process.exit(1);
}
const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
const dbFile = path.join(DATA_DIR, 'dowon.sqlite');
const keep = path.join(DATA_DIR, `before-restore-${Date.now()}`);
fs.mkdirSync(keep, { recursive: true });
for (const f of ['dowon.sqlite', 'dowon.sqlite-wal', 'dowon.sqlite-shm']) {
  const p = path.join(DATA_DIR, f);
  if (fs.existsSync(p)) fs.renameSync(p, path.join(keep, f));
}
console.log(`지금 DB 를 ${keep} 로 옮겼습니다.`);

if (src.endsWith('.zip')) {
  const tmp = path.join(DATA_DIR, `restore-tmp-${Date.now()}`);
  fs.mkdirSync(tmp);
  execFileSync('unzip', ['-q', src, '-d', tmp]);
  fs.copyFileSync(path.join(tmp, 'dowon.sqlite'), dbFile);
  // 사진은 지금 있는 것 위에 합친다 (같은 이름은 내용이 같으므로 덮지 않음)
  const walk = (rel) => {
    const from = path.join(tmp, 'photos', rel);
    if (!fs.existsSync(from)) return;
    for (const ent of fs.readdirSync(from, { withFileTypes: true })) {
      const r = path.join(rel, ent.name);
      if (ent.isDirectory()) walk(r);
      else {
        const to = path.join(DATA_DIR, 'photos', r);
        if (!fs.existsSync(to)) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(from, ent.name), to); }
      }
    }
  };
  walk('');
  fs.rmSync(tmp, { recursive: true, force: true });
} else {
  fs.copyFileSync(src, dbFile);
}
const db = openDb(dbFile);
const ic = integrityCheck(db);
const chain = verifyChain(db);
console.log(`DB 검사: ${ic.ok ? '정상' : '문제 있음'} · 기록 ${chain.count}건 · 사슬 불일치 ${chain.broken}건`);
db.close();
console.log('복원했습니다. 서버를 다시 켜세요. 작업자 폰 보관함에 남은 기록은 다음 동기화 때 자동으로 다시 올라옵니다(중복 없이).');
