// 데모 현장 만들기: npm run seed  (DATA_DIR 의 DB 에 「OO아파트 주방가구 (데모)」를 넣는다)
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.js';
import { PhotoStore } from '../server/storage.js';
import { uid, token, shortCode, hashPassword, sha256 } from '../server/util.js';
import { runOp, ensureUpsRows, floorLine, DEFAULT_BLOCK_REASONS, TRADE_PRESETS } from '../server/domain.js';

process.removeAllListeners('warning');
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
const db = openDb(path.join(DATA_DIR, 'dowon.sqlite'));
const store = new PhotoStore(path.join(DATA_DIR, 'photos'));
const now = Date.now();

let master = db.get('SELECT * FROM users WHERE is_master=1 ORDER BY created_at LIMIT 1');
if (!master) {
  const id = uid('u_');
  db.run('INSERT INTO users(id,name,email,password_hash,is_master,created_at) VALUES(?,?,?,?,1,?)', id, '도원 마스터', 'demo@dowon.kr', hashPassword('dowon1234'), now);
  master = db.get('SELECT * FROM users WHERE id=?', id);
  console.log('마스터 계정: demo@dowon.kr / dowon1234');
}

const siteId = uid('s_');
db.run(`INSERT INTO sites(id,owner_id,name,trade,address,lat,lng,settle_day,block_reasons,join_code,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
  siteId, master.id, 'OO아파트 주방가구 (데모)', '주방가구', '서울특별시 데모구 데모로 1', 37.5665, 126.978, 21, JSON.stringify(DEFAULT_BLOCK_REASONS), shortCode(8), now);
const procs = {};
// 세대수 기준 데모 단가 (원/세대)
const UNIT_PRICE = { 양중: 20000, 설치: 180000, 상판: 60000, 마감: 40000 };
const PROC_NAMES = TRADE_PRESETS['주방가구'].map((p) => p.name);
TRADE_PRESETS['주방가구'].forEach((p, i) => {
  const id = uid('p_');
  procs[p.name] = id;
  db.run('INSERT INTO processes(id,site_id,name,ord,required_shots,base_price,unit) VALUES(?,?,?,?,?,?,?)', id, siteId, p.name, i + 1, JSON.stringify(p.shots || []), UNIT_PRICE[p.name], '세대');
});
const units = {};
for (const dong of ['101', '102']) {
  for (let f = 1; f <= 6; f++) {
    for (let l = 1; l <= 2; l++) {
      const ho = `${f}0${l}`;
      const id = uid('un_');
      const { floor, line } = floorLine(ho);
      db.run('INSERT INTO units(id,site_id,dong,ho,floor,line,type,struct_opt,color,gonggu) VALUES(?,?,?,?,?,?,?,?,?,?)',
        id, siteId, dong, ho, floor, line, l === 1 ? '84A' : '59B', l === 1 ? 'ㄱ자 확장형' : '일자형', f % 2 ? '화이트 무광' : '그레이 우드', '1공구');
      units[`${dong}-${ho}`] = id;
      for (const name of PROC_NAMES) db.run('INSERT INTO quantities(unit_id,process_id,qty) VALUES(?,?,?)', id, procs[name], 1);
    }
  }
}
ensureUpsRows(db, siteId);

function addMember(name, phone, role, pids = []) {
  let u = db.get('SELECT * FROM users WHERE phone=? AND name=?', phone, name);
  if (!u) {
    const id = uid('u_');
    db.run('INSERT INTO users(id,name,phone,created_at) VALUES(?,?,?,?)', id, name, phone, now);
    u = { id, name };
  }
  const t = token(18);
  db.run("INSERT INTO members(id,site_id,user_id,role,process_ids,invite_token,status,created_at) VALUES(?,?,?,?,?,?,'active',?)", uid('m_'), siteId, u.id, role, JSON.stringify(pids), t, now);
  return { ...u, name, token: t };
}
const kim = addMember('김작업', '010-5555-0201', 'worker', Object.values(procs));
const lee = addMember('이작업', '010-5555-0202', 'worker', [procs['설치']]);
const park = addMember('박관리', '010-5555-0301', 'manager');

const site = () => db.get('SELECT * FROM sites WHERE id=?', siteId);
const photos = fs.readdirSync(path.join(__dirname, 'demo-photos')).map((f) => fs.readFileSync(path.join(__dirname, 'demo-photos', f)));
let pi = 0;
function photo(user) {
  const buf = photos[pi++ % photos.length];
  const id = `ph_demo${uid('')}`;
  store.writeAtomic(siteId, id, buf);
  store.writeAtomic(siteId, id, buf, true);
  db.run('INSERT INTO photos(id,site_id,sha256,orig_sha256,size,taken_at,uploaded_at,uploader_id,has_thumb) VALUES(?,?,?,?,?,?,?,?,1)', id, siteId, sha256(buf), `${sha256(buf)}-${pi}`, buf.length, Date.now(), Date.now(), user.id);
  return id;
}
let n = 0;
const op = (user, role, type, payload) => {
  const r = runOp(db, { site: site(), user, role, source: 'phone' }, { op_id: `op_seed_${Date.now()}_${n++}`, type, payload, client_time: Date.now() });
  if (r.status !== 'ok') console.warn('seed', type, r.error);
  return r;
};
op(kim, 'worker', 'checkin', { lat: 37.5666, lng: 126.978 });
op(lee, 'worker', 'checkin', {});
op(park, 'manager', 'checkin', { lat: 37.5665, lng: 126.978 });
const pend = db.get("SELECT id FROM attendance WHERE site_id=? AND status='pending'", siteId);
if (pend) op(park, 'manager', 'attendance_decide', { attendance_id: pend.id, approve: true });

for (const u of ['101-101', '101-102', '101-201']) {
  for (const p of PROC_NAMES) op(kim, 'worker', 'complete', { unit_id: units[u], process_id: procs[p], photo_ids: [photo(kim), photo(kim)] });
}
for (const u of ['101-101', '101-102']) {
  op(park, 'manager', 'confirm_bulk', { unit_id: units[u], items: PROC_NAMES.map((p) => ({ process_id: procs[p] })) });
}
op(park, 'manager', 'confirm', { unit_id: units['101-201'], process_id: procs['양중'] });
op(kim, 'worker', 'complete', { unit_id: units['101-202'], process_id: procs['양중'], photo_ids: [photo(kim)] });
op(kim, 'worker', 'complete', { unit_id: units['101-301'], process_id: procs['양중'], photo_ids: [photo(kim)] });
op(lee, 'worker', 'complete', { unit_id: units['101-301'], process_id: procs['설치'], photo_ids: [photo(lee), photo(lee)], coworkers: [kim.id] });
op(kim, 'worker', 'complete', { unit_id: units['101-202'], process_id: procs['설치'], photo_ids: [photo(kim), photo(kim)] });
op(park, 'manager', 'fix_request', { unit_id: units['101-202'], process_id: procs['설치'], content: '상부장 도어 단차 2mm, 경첩 조정 후 같은 위치 사진 남겨 주세요', due: 'tomorrow' });
op(kim, 'worker', 'block', { unit_id: units['101-402'], process_id: procs['양중'], reason: '자재 미입고', memo: '', photo_ids: [photo(kim)] });
op(park, 'manager', 'wo_create', { content: '102동 지하 1층 상판 자재 적치 구역 정리 후 사진 남겨 주세요', due: 'tomorrow', assignee: kim.id, urgent: true });
op(park, 'manager', 'notice_create', { title: '안전모 착용', body: '현장 출입 시 안전모와 안전화를 반드시 착용해 주세요.' });

const base = process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`;
console.log(`\n데모 현장을 만들었습니다: ${site().name}`);
console.log(`마스터 웹 로그인: ${base}/login  (${master.email})`);
console.log(`김작업(작업자, 뒤 4자리 0201): ${base}/i/${kim.token}`);
console.log(`이작업(작업자, 뒤 4자리 0202): ${base}/i/${lee.token}`);
console.log(`박관리(현장소장, 뒤 4자리 0301): ${base}/i/${park.token}`);
console.log(`현장 가입 링크: ${base}/join/${site().join_code}`);
db.close();
