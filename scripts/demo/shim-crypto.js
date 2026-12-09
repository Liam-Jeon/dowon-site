// 체험판 전용 crypto: sha256 은 진짜, 비밀번호 해시는 간단히 (서버 밖으로 나가지 않음)
import { Buffer } from 'buffer';
import { sha256hex } from './sha256-sync.js';
const randomBytes = (n) => { const b = new Uint8Array(n); globalThis.crypto.getRandomValues(b); return Buffer.from(b); };
function createHash() {
  const parts = [];
  return {
    update(d) { parts.push(typeof d === 'string' ? Buffer.from(d) : Buffer.from(d)); return this; },
    digest(enc) { const hex = sha256hex(Buffer.concat(parts)); return enc === 'hex' ? hex : Buffer.from(hex, 'hex'); },
  };
}
const scryptSync = (pw, salt, len) => Buffer.from(sha256hex(Buffer.concat([Buffer.from(String(pw)), Buffer.from(salt)])), 'hex').subarray(0, len);
const timingSafeEqual = (a, b) => Buffer.compare(a, b) === 0;
const randomUUID = () => globalThis.crypto.randomUUID();
export default { randomBytes, createHash, scryptSync, timingSafeEqual, randomUUID };
export { randomBytes, createHash, scryptSync, timingSafeEqual, randomUUID };
