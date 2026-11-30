// SQLite 데이터베이스: 스키마, 마이그레이션, 트랜잭션 도우미
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA_VERSION = 1;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  password_hash TEXT,
  google_sub TEXT,
  is_master INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS users_phone ON users(phone);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  trade TEXT NOT NULL,
  address TEXT,
  lat REAL, lng REAL,
  settle_day INTEGER NOT NULL DEFAULT 21,
  radius_m INTEGER NOT NULL DEFAULT 500,
  old_photo_min INTEGER NOT NULL DEFAULT 10,
  force_notice_ack INTEGER NOT NULL DEFAULT 1,
  show_amount_to_worker INTEGER NOT NULL DEFAULT 0,
  save_photo_to_device INTEGER NOT NULL DEFAULT 1,
  require_attendance INTEGER NOT NULL DEFAULT 1,
  block_reasons TEXT NOT NULL,
  join_code TEXT NOT NULL UNIQUE,
  version INTEGER NOT NULL DEFAULT 1,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS processes (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites(id),
  name TEXT NOT NULL,
  ord INTEGER NOT NULL,
  unit TEXT NOT NULL DEFAULT 'm²',
  enabled INTEGER NOT NULL DEFAULT 1,
  min_photos INTEGER NOT NULL DEFAULT 1,
  required_shots TEXT NOT NULL DEFAULT '[]',
  review_photo TEXT NOT NULL DEFAULT 'optional',
  base_price REAL
);
CREATE INDEX IF NOT EXISTS processes_site ON processes(site_id, ord);

CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('worker','manager','admin')),
  process_ids TEXT NOT NULL DEFAULT '[]',
  invite_token TEXT NOT NULL UNIQUE,
  pin_fail INTEGER NOT NULL DEFAULT 0,
  lock_until INTEGER NOT NULL DEFAULT 0,
  lock_level INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','removed')),
  created_at INTEGER NOT NULL,
  UNIQUE(site_id, user_id)
);
CREATE INDEX IF NOT EXISTS members_user ON members(user_id);

CREATE TABLE IF NOT EXISTS member_prices (
  member_id TEXT NOT NULL REFERENCES members(id),
  process_id TEXT NOT NULL REFERENCES processes(id),
  price REAL NOT NULL,
  PRIMARY KEY (member_id, process_id)
);

CREATE TABLE IF NOT EXISTS units (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites(id),
  dong TEXT NOT NULL,
  ho TEXT NOT NULL,
  floor INTEGER NOT NULL,
  line INTEGER NOT NULL,
  type TEXT, struct_opt TEXT, color TEXT, gonggu TEXT, extra_opt TEXT,
  excluded INTEGER NOT NULL DEFAULT 0,
  UNIQUE(site_id, dong, ho)
);
CREATE INDEX IF NOT EXISTS units_site ON units(site_id, dong, floor, line);

CREATE TABLE IF NOT EXISTS quantities (
  unit_id TEXT NOT NULL REFERENCES units(id),
  process_id TEXT NOT NULL REFERENCES processes(id),
  qty REAL NOT NULL,
  PRIMARY KEY (unit_id, process_id)
);

-- 세대 × 소공정 현재 상태(이벤트에서 계산된 캐시)
CREATE TABLE IF NOT EXISTS ups (
  unit_id TEXT NOT NULL REFERENCES units(id),
  process_id TEXT NOT NULL REFERENCES processes(id),
  site_id TEXT NOT NULL,
  status INTEGER NOT NULL DEFAULT 0, -- 0 미시공, 1 완료, 2 확정
  na INTEGER NOT NULL DEFAULT 0,     -- 해당 없음
  completed_by TEXT,
  coworkers TEXT,
  completed_at INTEGER,
  complete_event_id INTEGER,
  confirmed_at INTEGER,
  confirmation_id TEXT,
  fix_count INTEGER NOT NULL DEFAULT 0,
  photo_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (unit_id, process_id)
);
CREATE INDEX IF NOT EXISTS ups_site_status ON ups(site_id, status);

-- 모든 기록(추가만 됨). 수정·삭제는 트리거로 막는다.
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT NOT NULL,
  type TEXT NOT NULL,
  actor_id TEXT,
  unit_id TEXT,
  process_id TEXT,
  workorder_id TEXT,
  ref_id TEXT,
  payload TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  client_time INTEGER,
  op_id TEXT,
  source TEXT,
  prev_hash TEXT,
  hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_site_time ON events(site_id, created_at);
CREATE INDEX IF NOT EXISTS events_unit ON events(unit_id, created_at);
CREATE INDEX IF NOT EXISTS events_wo ON events(workorder_id);
CREATE INDEX IF NOT EXISTS events_type ON events(site_id, type, created_at);
CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events
  BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events
  BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;

CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  orig_sha256 TEXT,
  size INTEGER NOT NULL,
  width INTEGER, height INTEGER,
  taken_at INTEGER,
  uploaded_at INTEGER NOT NULL,
  uploader_id TEXT NOT NULL,
  lat REAL, lng REAL,
  has_thumb INTEGER NOT NULL DEFAULT 0,
  label TEXT
);
CREATE INDEX IF NOT EXISTS photos_site ON photos(site_id, uploaded_at);
CREATE INDEX IF NOT EXISTS photos_orig ON photos(site_id, orig_sha256);
CREATE TRIGGER IF NOT EXISTS photos_no_delete BEFORE DELETE ON photos
  BEGIN SELECT RAISE(ABORT, 'photos are never deleted'); END;

CREATE TABLE IF NOT EXISTS event_photos (
  event_id INTEGER NOT NULL REFERENCES events(id),
  photo_id TEXT NOT NULL REFERENCES photos(id),
  kind TEXT NOT NULL DEFAULT 'work',
  PRIMARY KEY (event_id, photo_id)
);
CREATE INDEX IF NOT EXISTS event_photos_photo ON event_photos(photo_id);

CREATE TABLE IF NOT EXISTS confirmations (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  process_id TEXT NOT NULL,
  event_id INTEGER NOT NULL,
  confirmed_at INTEGER NOT NULL,
  confirmed_date TEXT NOT NULL,
  confirmed_by TEXT NOT NULL,
  qty REAL,
  via_web INTEGER NOT NULL DEFAULT 0,
  cancelled_at INTEGER,
  cancelled_by TEXT,
  cancel_reason TEXT
);
CREATE INDEX IF NOT EXISTS confirmations_site_date ON confirmations(site_id, confirmed_date);
CREATE INDEX IF NOT EXISTS confirmations_unit ON confirmations(unit_id, process_id);

CREATE TABLE IF NOT EXISTS confirmation_shares (
  confirmation_id TEXT NOT NULL REFERENCES confirmations(id),
  user_id TEXT NOT NULL,
  alloc REAL,
  unit_price REAL,
  amount REAL,
  PRIMARY KEY (confirmation_id, user_id)
);
CREATE INDEX IF NOT EXISTS shares_user ON confirmation_shares(user_id);

CREATE TABLE IF NOT EXISTS fixes (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  unit_id TEXT,
  process_id TEXT,
  workorder_id TEXT,
  target_user TEXT,
  content TEXT NOT NULL,
  due_date TEXT,
  requested_by TEXT NOT NULL,
  requested_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open, redone, closed
  redone_at INTEGER,
  closed_at INTEGER
);
CREATE INDEX IF NOT EXISTS fixes_site ON fixes(site_id, status);

CREATE TABLE IF NOT EXISTS blocks (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  unit_id TEXT,
  process_id TEXT,
  workorder_id TEXT,
  reason TEXT NOT NULL,
  memo TEXT,
  reported_by TEXT NOT NULL,
  reported_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open, allowed, done
  allowed_by TEXT,
  allowed_at INTEGER,
  allow_memo TEXT,
  done_at INTEGER
);
CREATE INDEX IF NOT EXISTS blocks_site ON blocks(site_id, status);

CREATE TABLE IF NOT EXISTS workorders (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  unit_id TEXT,
  process_id TEXT,
  content TEXT NOT NULL,
  due_date TEXT,
  assign_all INTEGER NOT NULL DEFAULT 0,
  urgent INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open, review, done, cancelled
  done_at INTEGER,
  done_by TEXT
);
CREATE INDEX IF NOT EXISTS workorders_site ON workorders(site_id, status);

CREATE TABLE IF NOT EXISTS workorder_assignees (
  workorder_id TEXT NOT NULL REFERENCES workorders(id),
  user_id TEXT NOT NULL,
  acked_at INTEGER,
  completed_at INTEGER,
  complete_event_id INTEGER,
  PRIMARY KEY (workorder_id, user_id)
);

CREATE TABLE IF NOT EXISTS attendance (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  at INTEGER NOT NULL,
  lat REAL, lng REAL, accuracy REAL,
  distance_m REAL,
  status TEXT NOT NULL, -- approved, pending, rejected
  auto INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  decided_by TEXT,
  decided_at INTEGER,
  UNIQUE(site_id, user_id, date)
);

CREATE TABLE IF NOT EXISTS notices (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS notice_acks (
  notice_id TEXT NOT NULL REFERENCES notices(id),
  user_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (notice_id, user_id)
);

-- 같은 동작을 두 번 보내도 한 번만 반영 (오프라인 재전송 대비)
CREATE TABLE IF NOT EXISTS ops (
  op_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS login_throttle (
  k TEXT PRIMARY KEY,
  fails INTEGER NOT NULL,
  lock_until INTEGER NOT NULL,
  level INTEGER NOT NULL
);
`;

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = FULL'); // 정전에도 커밋된 기록이 남도록
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec(SCHEMA);
  const row = db.prepare("SELECT v FROM meta WHERE k='schema_version'").get();
  if (!row) db.prepare("INSERT INTO meta(k,v) VALUES('schema_version',?)").run(String(SCHEMA_VERSION));
  migrate(db);
  return wrap(db);
}

// 기존 DB 에 새 열을 더한다 (데이터는 그대로)
function migrate(db) {
  const has = (table, col) => db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
  const add = (table, col, def) => { if (!has(table, col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); };
  add('photos', 'source', "TEXT NOT NULL DEFAULT 'camera'"); // camera | gallery
  add('sites', 'allow_gallery', 'INTEGER NOT NULL DEFAULT 1');
  add('sites', 'pay_basis', "TEXT NOT NULL DEFAULT 'unit'"); // unit = 세대수, area = m²
  add('sites', 'deleted_at', 'INTEGER'); // 휴지통으로 옮긴 시각 (archived=1)
  add('sites', 'purged_at', 'INTEGER');  // 완전히 지운 시각 (앱 어디에도 안 보임, 기록은 서버 백업에만)
  add('users', 'disabled', 'INTEGER NOT NULL DEFAULT 0'); // 마스터가 계정 정지
  add('members', 'wish_role', 'TEXT'); // 가입 요청 때 고른 희망 권한
  add('members', 'status_at', 'INTEGER'); // 승인·빼기 시각
  add('sites', 'seq_order', "TEXT NOT NULL DEFAULT 'complete'"); // 공정 순서: off 없음, complete 앞 공정 완료 후, confirm 앞 공정 확정 후
  // 역할: worker 작업자, manager 현장소장, admin 관리자(본사). 예전 DB 는 CHECK 에 admin 이 없어서 표를 다시 만든다
  const memSql = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='members'").get()?.sql || '';
  if (!memSql.includes("'admin'")) {
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN');
    db.exec(memSql.replace('CREATE TABLE members', 'CREATE TABLE members_new').replace("CHECK (role IN ('worker','manager'))", "CHECK (role IN ('worker','manager','admin'))"));
    db.exec('INSERT INTO members_new SELECT * FROM members');
    db.exec('DROP TABLE members');
    db.exec('ALTER TABLE members_new RENAME TO members');
    db.exec('CREATE INDEX IF NOT EXISTS members_user ON members(user_id)');
    db.exec('COMMIT');
    db.exec('PRAGMA foreign_keys = ON');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS directives (
      id TEXT PRIMARY KEY, site_id TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
      to_user TEXT, due_date TEXT, urgent INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL, created_at INTEGER NOT NULL, closed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS directives_site ON directives(site_id, created_at);
    CREATE TABLE IF NOT EXISTS directive_reads (
      directive_id TEXT NOT NULL, user_id TEXT NOT NULL, read_at INTEGER NOT NULL, reply TEXT, replied_at INTEGER,
      PRIMARY KEY (directive_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS type_prices (
      site_id TEXT NOT NULL, type TEXT NOT NULL, process_id TEXT NOT NULL, price REAL NOT NULL,
      PRIMARY KEY (site_id, type, process_id)
    );
  `);
  db.prepare("INSERT INTO meta(k,v) VALUES('schema_version','2') ON CONFLICT(k) DO UPDATE SET v='2'").run();
}

// 준비된 문장 캐시 + 트랜잭션
function wrap(db) {
  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) {
      s = db.prepare(sql);
      cache.set(sql, s);
    }
    return s;
  };
  let depth = 0;
  const api = {
    raw: db,
    get: (sql, ...p) => stmt(sql).get(...p),
    all: (sql, ...p) => stmt(sql).all(...p),
    run: (sql, ...p) => stmt(sql).run(...p),
    exec: (sql) => db.exec(sql),
    tx(fn) {
      if (depth > 0) return fn();
      depth++;
      db.exec('BEGIN IMMEDIATE');
      try {
        const r = fn();
        db.exec('COMMIT');
        return r;
      } catch (e) {
        try { db.exec('ROLLBACK'); } catch { /* 이미 롤백됨 */ }
        throw e;
      } finally {
        depth--;
      }
    },
    close: () => db.close(),
  };
  return api;
}
