// 공용 도우미: 시간(KST), 아이디, 해시, 비밀번호
import crypto from 'node:crypto';

export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function nowMs() {
  return Date.now();
}

// 'YYYY-MM-DD' (한국 시간 기준)
export function kstDate(ms = Date.now()) {
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);
}

// 'HH:MM' (한국 시간 기준)
export function kstTime(ms = Date.now()) {
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(11, 16);
}

export function kstDateTime(ms = Date.now()) {
  const iso = new Date(ms + KST_OFFSET_MS).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

// 한국 시간 날짜의 0시를 epoch ms 로
export function kstDayStart(dateStr) {
  return Date.parse(`${dateStr}T00:00:00Z`) - KST_OFFSET_MS;
}

export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// 정산 기간: 매월 settleDay 부터 다음 달 settleDay-1 까지. offset 0 = 이번, -1 = 지난
export function settlementPeriod(settleDay, offset = 0, today = kstDate()) {
  const [y, m, d] = today.split('-').map(Number);
  let sy = y;
  let sm = m; // 1..12
  if (d < settleDay) sm -= 1;
  sm += offset;
  while (sm < 1) { sm += 12; sy -= 1; }
  while (sm > 12) { sm -= 12; sy += 1; }
  const start = `${sy}-${String(sm).padStart(2, '0')}-${String(settleDay).padStart(2, '0')}`;
  let ey = sy;
  let em = sm + 1;
  if (em > 12) { em = 1; ey += 1; }
  const nextStart = `${ey}-${String(em).padStart(2, '0')}-${String(settleDay).padStart(2, '0')}`;
  return { from: start, to: addDays(nextStart, -1) };
}

export function uid(prefix = '') {
  return prefix + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
}

export function token(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url');
}

// 사람이 옮겨 적기 쉬운 코드 (혼동 문자 제외)
export function shortCode(len = 8) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = crypto.randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) s += abc[buf[i] % abc.length];
  return s;
}

export function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export function verifyPassword(pw, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, saltB64, keyB64] = stored.split('$');
  const key = crypto.scryptSync(pw, Buffer.from(saltB64, 'base64'), 32, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(keyB64, 'base64');
  return want.length === key.length && crypto.timingSafeEqual(want, key);
}

export function digitsOnly(s) {
  return String(s || '').replace(/\D/g, '');
}

export function normPhone(s) {
  const d = digitsOnly(s);
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return d;
}

// 거리(m)
export function distanceM(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toR = (x) => (x * Math.PI) / 180;
  const dLat = toR(lat2 - lat1);
  const dLng = toR(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function round1(x) {
  return Math.round(x * 10) / 10;
}

// 동호수 검색어 해석: '1503', '101 1503', '101-1503', '1011503'
export function parseUnitQuery(q) {
  const s = String(q || '').trim();
  if (!s) return null;
  const parts = s.split(/[\s\-_.]+/).filter(Boolean);
  if (parts.length >= 2) return { dong: parts[0].replace(/동$/, ''), ho: parts[1].replace(/호$/, '') };
  const d = digitsOnly(s);
  if (d.length >= 6) {
    // 앞 3자리 동 + 나머지 호 (101 1503 → 1011503), 동이 4자리일 수도 있으니 후보 둘 다
    return { candidates: [{ dong: d.slice(0, 3), ho: d.slice(3) }, { dong: d.slice(0, 4), ho: d.slice(4) }] };
  }
  return { ho: s.replace(/호$/, '') };
}

export class AppError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || 'error';
  }
}

export const bad = (msg, code) => new AppError(400, msg, code);
export const forbidden = (msg = '권한이 없습니다.') => new AppError(403, msg, 'forbidden');
export const notFound = (msg = '찾을 수 없습니다.') => new AppError(404, msg, 'not_found');
export const conflict = (msg, code = 'conflict') => new AppError(409, msg, code);

// 받침에 맞는 조사 (양중이 / 설치가, 설치를 / 양중을)
export function josa(w, a, b) {
  const c = String(w || '').charCodeAt(String(w || '').length - 1);
  const has = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 !== 0 : false;
  return `${w}${has ? a : b}`;
}
