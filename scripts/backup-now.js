// 지금 바로 백업: npm run backup  (서버가 켜져 있어도 됩니다)
import path from 'node:path';
import { openDb } from '../server/db.js';
import { Backup } from '../server/backup.js';

process.removeAllListeners('warning');
const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
const db = openDb(path.join(DATA_DIR, 'dowon.sqlite'));
const b = new Backup({ db, dataDir: DATA_DIR, photoRoot: path.join(DATA_DIR, 'photos'), backupDir: process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : undefined });
const r = b.run();
console.log(`백업: ${path.join(b.backupDir, 'db', r.file)} · 새 사진 ${r.photos_copied}장 복사`);
db.close();
