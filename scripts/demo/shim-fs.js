// 메모리 파일 시스템 (체험판 전용). 바뀐 사진은 onWrite 로 알려 브라우저 보관함에 저장
import { Buffer } from 'buffer';
const files = new Map();
const dirs = new Set(['/']);
export const hooks = { onWrite: null, onDelete: null };
const norm = (p) => String(p).replace(/\/+/g, '/').replace(/\/$/, '') || '/';
const enoent = (p) => Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' });
const fds = new Map(); let nfd = 10;
const fs = {
  _files: files,
  existsSync: (p) => files.has(norm(p)) || dirs.has(norm(p)),
  mkdirSync: (p) => { let s = ''; for (const part of norm(p).split('/').filter(Boolean)) { s += '/' + part; dirs.add(s); } },
  readFileSync: (p, enc) => { const b = files.get(norm(p)); if (!b) throw enoent(p); return enc ? Buffer.from(b).toString(typeof enc === 'string' ? enc : enc.encoding || 'utf8') : Buffer.from(b); },
  writeFileSync: (p, data) => { const b = typeof data === 'string' ? Buffer.from(data) : Buffer.from(data); files.set(norm(p), b); fs.mkdirSync(norm(p).split('/').slice(0, -1).join('/') || '/'); hooks.onWrite?.(norm(p), b); },
  openSync: (p) => { const fd = nfd++; fds.set(fd, { p: norm(p), chunks: [] }); return fd; },
  writeSync: (fd, buf) => { fds.get(fd)?.chunks.push(Buffer.from(buf)); return buf.length; },
  fsyncSync: () => {},
  closeSync: (fd) => { const f = fds.get(fd); if (f) { files.set(f.p, Buffer.concat(f.chunks)); fds.delete(fd); } },
  renameSync: (a, b) => { const x = files.get(norm(a)); if (!x) throw enoent(a); files.delete(norm(a)); fs.writeFileSync(b, x); },
  linkSync: (a, b) => fs.writeFileSync(b, fs.readFileSync(a)),
  copyFileSync: (a, b) => fs.writeFileSync(b, fs.readFileSync(a)),
  unlinkSync: (p) => { files.delete(norm(p)); hooks.onDelete?.(norm(p)); },
  readdirSync: (p) => { const d = norm(p) + '/'; const out = new Set(); for (const k of [...files.keys(), ...dirs]) if (k.startsWith(d)) out.add(k.slice(d.length).split('/')[0]); return [...out]; },
  statSync: (p) => { const b = files.get(norm(p)); if (!b && !dirs.has(norm(p))) throw enoent(p); return { size: b ? b.length : 0, mtimeMs: Date.now(), isFile: () => !!b, isDirectory: () => !b }; },
  rmSync: () => {}, rm: (p, o, cb) => cb?.(),
  createReadStream: () => { throw new Error('체험판에서는 지원하지 않습니다.'); },
};
export default fs;
