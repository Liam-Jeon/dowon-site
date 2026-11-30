// 사진 파일 저장: 임시 파일 → fsync → 이름 바꾸기 (전원이 나가도 반쪽 파일이 남지 않음)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export class PhotoStore {
  constructor(root) {
    this.root = root;
    fs.mkdirSync(path.join(root, 'tmp'), { recursive: true });
  }

  dir(siteId, photoId) {
    // 한 폴더에 파일이 너무 많아지지 않도록 2단계로 나눈다
    const h = crypto.createHash('md5').update(photoId).digest('hex');
    return path.join(this.root, siteId, h.slice(0, 2));
  }

  file(siteId, photoId, thumb = false) {
    return path.join(this.dir(siteId, photoId), `${photoId}${thumb ? '_t' : ''}.jpg`);
  }

  exists(siteId, photoId, thumb = false) {
    return fs.existsSync(this.file(siteId, photoId, thumb));
  }

  writeAtomic(siteId, photoId, buf, thumb = false) {
    const dest = this.file(siteId, photoId, thumb);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const tmp = path.join(this.root, 'tmp', `${photoId}${thumb ? '_t' : ''}.${process.pid}.${Date.now()}.part`);
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeSync(fd, buf);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, dest);
    try {
      const dfd = fs.openSync(path.dirname(dest), 'r');
      fs.fsyncSync(dfd);
      fs.closeSync(dfd);
    } catch { /* 일부 파일시스템은 폴더 fsync 를 지원하지 않음 */ }
    return dest;
  }

  read(siteId, photoId, thumb = false) {
    return fs.readFileSync(this.file(siteId, photoId, thumb));
  }

  // 오래된 임시 파일 정리
  cleanTmp(maxAgeMs = 24 * 3600 * 1000) {
    const t = path.join(this.root, 'tmp');
    for (const f of fs.readdirSync(t)) {
      const p = path.join(t, f);
      try {
        if (Date.now() - fs.statSync(p).mtimeMs > maxAgeMs) fs.unlinkSync(p);
      } catch { /* 무시 */ }
    }
  }
}
