// node:sqlite DatabaseSync 를 sql.js 위에 흉내 낸다 (체험판 전용)
let SQL = null;
export function setSqlJs(s) { SQL = s; }
let initialBytes = null;
export function setInitialDb(bytes) { initialBytes = bytes; }
export let lastDb = null;

const conv = (v) => (typeof v === 'boolean' ? (v ? 1 : 0) : v === undefined ? null : v);
class Stmt {
  constructor(db, sql) { this.db = db; this.sql = sql; }
  _bind(params) {
    const st = this.db._db.prepare(this.sql);
    if (params.length === 1 && params[0] && typeof params[0] === 'object' && !(params[0] instanceof Uint8Array)) {
      const o = {};
      for (const [k, v] of Object.entries(params[0])) o[/^[:@$]/.test(k) ? k : '@' + k] = conv(v);
      st.bind(o);
    } else if (params.length) st.bind(params.map(conv));
    return st;
  }
  run(...p) {
    const st = this._bind(p);
    try { st.step(); } finally { st.free(); }
    const changes = this.db._db.getRowsModified();
    const r = this.db._db.exec('SELECT last_insert_rowid()');
    return { changes, lastInsertRowid: r[0]?.values[0][0] ?? 0 };
  }
  get(...p) {
    const st = this._bind(p);
    try { return st.step() ? st.getAsObject() : undefined; } finally { st.free(); }
  }
  all(...p) {
    const st = this._bind(p);
    const out = [];
    try { while (st.step()) out.push(st.getAsObject()); } finally { st.free(); }
    return out;
  }
  *iterate(...p) { yield* this.all(...p); }
}
export class DatabaseSync {
  constructor() {
    this._db = initialBytes ? new SQL.Database(initialBytes) : new SQL.Database();
    lastDb = this;
  }
  prepare(sql) { return new Stmt(this, sql); }
  exec(sql) {
    if (/^\s*PRAGMA\s+(journal_mode|synchronous|busy_timeout)/i.test(sql)) return;
    if (/^\s*VACUUM INTO/i.test(sql)) return;
    this._db.exec(sql.replace(/BEGIN IMMEDIATE/g, 'BEGIN'));
  }
  export() { return this._db.export(); }
  close() {}
}
