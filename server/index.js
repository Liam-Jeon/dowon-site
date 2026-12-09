// 서버 시작
import path from 'node:path';
import fs from 'node:fs';
import { openDb } from './db.js';
import { PhotoStore } from './storage.js';
import { Backup, integrityCheck } from './backup.js';
import { createApp } from './app.js';

process.removeAllListeners('warning'); // node:sqlite 실험 경고 숨김
process.on('warning', (w) => { if (w.name !== 'ExperimentalWarning') console.warn(w); });

const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const dbFile = path.join(DATA_DIR, 'dowon.sqlite');

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = openDb(dbFile);
const check = integrityCheck(db);
console.log(`[start] DB ${dbFile} 무결성: ${check.ok ? '정상' : '문제 있음 ' + JSON.stringify(check.detail)}`);

const store = new PhotoStore(path.join(DATA_DIR, 'photos'));
store.cleanTmp(0); // 지난번에 갑자기 꺼지며 남은 반쪽 임시 파일 (서버는 하나뿐이라 지금 쓰는 것 없음)
const backup = process.env.BACKUP === 'off' ? null : new Backup({
  db, dataDir: DATA_DIR, photoRoot: path.join(DATA_DIR, 'photos'),
  backupDir: process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : undefined,
  intervalHours: Number(process.env.BACKUP_HOURS || 6), keep: Number(process.env.BACKUP_KEEP || 40),
});
backup?.start();

const app = createApp({
  db, store, backup,
  config: {
    dbFile,
    googleClientId: process.env.GOOGLE_CLIENT_ID || null,
    forceSecureCookie: process.env.SECURE_COOKIE === '1',
    trustProxy: process.env.TRUST_PROXY || 'loopback',
  },
});

const server = app.listen(PORT, HOST, () => {
  console.log(`[start] DOWON 현장관리  http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
});
server.requestTimeout = 10 * 60 * 1000; // 큰 ZIP 내려받기
server.headersTimeout = 65 * 1000;

let closing = false;
function shutdown(sig) {
  if (closing) return;
  closing = true;
  console.log(`[stop] ${sig} 받음, 진행 중인 요청을 마치고 종료합니다.`);
  backup?.stop();
  server.close(() => {
    try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close(); } catch (e) { console.error(e); }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 15000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
