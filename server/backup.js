// 자동 백업: DB 스냅샷(VACUUM INTO) + 사진 미러, 시작 시 무결성 검사
import fs from 'node:fs';
import path from 'node:path';
import yazl from 'yazl';
import { kstDateTime } from './util.js';

export class Backup {
  constructor({ db, dataDir, photoRoot, backupDir, keep = 40, intervalHours = 6, log = console }) {
    this.db = db;
    this.dataDir = dataDir;
    this.photoRoot = photoRoot;
    this.backupDir = backupDir || path.join(dataDir, 'backups');
    this.keep = keep;
    this.intervalMs = intervalHours * 3600 * 1000;
    this.log = log;
    this.last = null;
    this.lastError = null;
    fs.mkdirSync(path.join(this.backupDir, 'db'), { recursive: true });
  }

  start() {
    // 시작 직후 한 번, 이후 주기적으로
    setTimeout(() => this.runSafe(), 30 * 1000).unref();
    this.timer = setInterval(() => this.runSafe(), this.intervalMs);
    this.timer.unref();
  }

  stop() {
    clearInterval(this.timer);
  }

  runSafe() {
    try {
      return this.run();
    } catch (e) {
      this.lastError = { at: Date.now(), message: e.message };
      this.log.error('[backup] 실패', e);
      return null;
    }
  }

  run() {
    const stamp = kstDateTime().replace(/[-: ]/g, (m) => (m === ' ' ? '_' : ''));
    const dest = path.join(this.backupDir, 'db', `dowon-${stamp}.sqlite`);
    if (fs.existsSync(dest)) fs.unlinkSync(dest);
    this.db.raw.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
    this.rotate();
    const copied = this.mirrorPhotos();
    this.last = { at: Date.now(), file: path.basename(dest), size: fs.statSync(dest).size, photos_copied: copied };
    this.lastError = null;
    fs.writeFileSync(path.join(this.backupDir, 'last-backup.json'), JSON.stringify(this.last, null, 2));
    this.log.log(`[backup] ${dest} (${Math.round(this.last.size / 1024)}KB), 새 사진 ${copied}장 복사`);
    return this.last;
  }

  rotate() {
    const dir = path.join(this.backupDir, 'db');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sqlite')).sort();
    // 최근 keep 개 + 날짜별 첫 파일(최대 90일)은 남긴다
    const keepSet = new Set(files.slice(-this.keep));
    const byDay = new Map();
    for (const f of files) {
      const day = f.slice(6, 14);
      if (!byDay.has(day)) byDay.set(day, f);
    }
    [...byDay.values()].slice(-90).forEach((f) => keepSet.add(f));
    for (const f of files) if (!keepSet.has(f)) fs.unlinkSync(path.join(dir, f));
  }

  // 사진은 지워지거나 바뀌지 않으므로 새 파일만 백업하면 된다.
  // 같은 디스크면 「하드 링크」: 디스크를 더 쓰지 않고 순식간에 끝나며, 원본 파일이 실수로 지워져도 백업 쪽은 남는다.
  // 다른 디스크(BACKUP_DIR)면 복사.
  mirrorPhotos() {
    const dst = path.join(this.backupDir, 'photos');
    let copied = 0;
    let canLink = true;
    const walk = (rel) => {
      const src = path.join(this.photoRoot, rel);
      for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
        if (ent.name === 'tmp') continue;
        const r = path.join(rel, ent.name);
        if (ent.isDirectory()) walk(r);
        else if (ent.isFile()) {
          const to = path.join(dst, r);
          if (!fs.existsSync(to)) {
            fs.mkdirSync(path.dirname(to), { recursive: true });
            const from = path.join(this.photoRoot, r);
            let linked = false;
            if (canLink) {
              try { fs.linkSync(from, to); linked = true; } catch (e) { if (e.code === 'EXDEV' || e.code === 'EPERM' || e.code === 'ENOTSUP') canLink = false; else if (e.code !== 'EEXIST') throw e; else linked = true; }
            }
            if (!linked) {
              fs.copyFileSync(from, to + '.part');
              fs.renameSync(to + '.part', to);
            }
            copied++;
          }
        }
      }
    };
    if (fs.existsSync(this.photoRoot)) walk('');
    return copied;
  }

  status() {
    const dir = path.join(this.backupDir, 'db');
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.sqlite')).sort() : [];
    return { dir: this.backupDir, count: files.length, latest: files.at(-1) || null, last: this.last, last_error: this.lastError, interval_hours: this.intervalMs / 3600000 };
  }

  // 전체 백업 ZIP (DB 스냅샷 + 모든 사진) 을 스트림으로 보낸다
  streamFullZip(res) {
    const tmp = path.join(this.dataDir, `export-${Date.now()}.sqlite`);
    this.db.raw.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const zip = new yazl.ZipFile();
    zip.addFile(tmp, 'dowon.sqlite');
    const walk = (rel) => {
      const src = path.join(this.photoRoot, rel);
      for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
        if (ent.name === 'tmp') continue;
        const r = path.join(rel, ent.name);
        if (ent.isDirectory()) walk(r);
        else zip.addFile(path.join(this.photoRoot, r), `photos/${r.split(path.sep).join('/')}`, { compress: false });
      }
    };
    if (fs.existsSync(this.photoRoot)) walk('');
    zip.addBuffer(Buffer.from(RESTORE_README, 'utf8'), '복원방법.txt');
    zip.outputStream.on('end', () => fs.rm(tmp, { force: true }, () => {}));
    zip.outputStream.on('error', () => fs.rm(tmp, { force: true }, () => {}));
    zip.outputStream.pipe(res);
    zip.end();
  }
}

export function integrityCheck(db) {
  const r = db.raw.prepare('PRAGMA quick_check').all();
  const ok = r.length === 1 && Object.values(r[0])[0] === 'ok';
  return { ok, detail: ok ? 'ok' : r.slice(0, 5) };
}

const RESTORE_README = `DOWON 현장관리 전체 백업

1. 서버를 멈춥니다.
2. 데이터 폴더(기본 ./data)의 dowon.sqlite 를 이 ZIP 의 dowon.sqlite 로 바꿉니다.
   (기존 dowon.sqlite-wal, dowon.sqlite-shm 파일이 있으면 함께 지웁니다.)
3. photos 폴더를 데이터 폴더의 photos 로 복사합니다.
4. 서버를 다시 켭니다. 시작할 때 무결성 검사를 하고 결과를 로그에 남깁니다.

명령으로 하려면: npm run restore -- <이 ZIP 파일 경로>
`;
