// 마스터 비밀번호를 잊었을 때: 서버에서 임시 비밀번호로 바꾼다 (기록·사진은 그대로)
//   sudo -u dowon DATA_DIR=/var/lib/dowon node scripts/reset-master.js
// 로그인 아이디와 임시 비밀번호를 화면에 보여 준다. 로그인한 뒤 「내 정보」에서 꼭 바꾸세요.
import path from 'node:path';
import crypto from 'node:crypto';
import { openDb } from '../server/db.js';
import { hashPassword } from '../server/util.js';
import { appendEvent } from '../server/domain.js';

process.removeAllListeners('warning');
const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
const db = openDb(path.join(DATA_DIR, 'dowon.sqlite'));
const masters = db.all('SELECT * FROM users WHERE is_master=1 ORDER BY created_at');
if (!masters.length) { console.log('마스터 계정이 없습니다. 처음 접속해 「처음 설정」에서 만드세요.'); process.exit(1); }
const u = masters[0];
// 헷갈리는 글자(0·O·1·l) 없이 8자리
const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
const temp = Array.from(crypto.randomBytes(8), (b) => abc[b % abc.length]).join('');
db.tx(() => {
  db.run('UPDATE users SET password_hash=? WHERE id=?', hashPassword(temp), u.id);
  db.run('DELETE FROM sessions WHERE user_id=?', u.id);
  for (const s of db.all('SELECT id FROM sites WHERE owner_id=?', u.id)) {
    appendEvent(db, { site_id: s.id, type: 'settings', actor_id: u.id, payload: { action: 'master_password_reset_server' }, source: 'server' });
  }
});
console.log(`RESET 이름=${u.name} 아이디=${u.email || u.phone} 임시비밀번호=${temp}`);
