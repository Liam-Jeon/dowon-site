// HTTP 서버 (Express)
import express from 'express';
import compression from 'compression';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AppError, bad, forbidden, notFound, uid, token, shortCode, sha256, hashPassword, verifyPassword,
  normPhone, digitsOnly, kstDate, settlementPeriod, addDays,
} from './util.js';
import {
  getSite, roleOf, runOp, appendEvent, verifyChain, TRADE_PRESETS, DEFAULT_BLOCK_REASONS,
  ensureUpsRows, floorLine, findUnitByQuery, userName,
} from './domain.js';
import * as Q from './queries.js';
import * as X from './exports.js';
import { integrityCheck } from './backup.js';
import * as OT from './optiontable.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SESSION_DAYS = 180;
const COOKIE = 'dw_sid';

export function createApp({ db, store, backup, config = {} }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy ?? 'loopback');
  const appVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=(self)');
    const gsi = config.googleClientId ? ' https://accounts.google.com https://accounts.google.com/gsi/' : '';
    res.setHeader('Content-Security-Policy',
      `default-src 'self'; img-src 'self' blob: data:; script-src 'self'${gsi}; style-src 'self' 'unsafe-inline'${gsi}; connect-src 'self'${gsi}; frame-src 'self'${gsi}; worker-src 'self'; base-uri 'self'; form-action 'self'`);
    next();
  });
  app.use(compression({ filter: (req, res) => !/^\/api\/(photos|sites\/[^/]+\/(album\.zip))/.test(req.path) && compression.filter(req, res) }));

  // ───────── 세션 ─────────
  const parseCookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p.length === 2).map(([k, v]) => [k, decodeURIComponent(v)]));

  function setSession(req, res, userId) {
    const t = token(32);
    const now = Date.now();
    db.run('INSERT INTO sessions(token_hash,user_id,created_at,last_seen,expires_at,user_agent) VALUES(?,?,?,?,?,?)',
      sha256(t), userId, now, now, now + SESSION_DAYS * 86400000, String(req.headers['user-agent'] || '').slice(0, 200));
    const secure = req.secure || config.forceSecureCookie ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${COOKIE}=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`);
  }

  app.use((req, res, next) => {
    req.user = null;
    const t = parseCookies(req)[COOKIE];
    if (t) {
      const s = db.get('SELECT * FROM sessions WHERE token_hash=?', sha256(t));
      if (s && s.expires_at > Date.now()) {
        req.user = db.get('SELECT id, name, phone, email, is_master, disabled FROM users WHERE id=?', s.user_id);
        if (req.user?.disabled) { db.run('DELETE FROM sessions WHERE token_hash=?', s.token_hash); req.user = null; return next(); }
        req.sessionHash = s.token_hash;
        if (Date.now() - s.last_seen > 3600000) db.run('UPDATE sessions SET last_seen=?, expires_at=? WHERE token_hash=?', Date.now(), Date.now() + SESSION_DAYS * 86400000, s.token_hash);
      }
    }
    next();
  });

  // 변경 요청은 자체 헤더가 있어야 한다 (다른 사이트에서 위조한 요청 차단)
  app.use('/api', (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-dw'] !== '1') return next(forbidden('잘못된 요청입니다.'));
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const json = express.json({ limit: '2mb' });
  const need = (req) => { if (!req.user) throw new AppError(401, '다시 로그인해 주세요.', 'login'); };
  const wrap = (fn) => (req, res, next) => { try { const r = fn(req, res); if (r && typeof r.then === 'function') r.catch(next); } catch (e) { next(e); } };

  function siteCtx(req, roles = ['worker', 'manager', 'admin', 'master'], { allowDeleted = false } = {}) {
    need(req);
    const site = getSite(db, req.params.siteId);
    if (site.purged_at) throw notFound('현장을 찾을 수 없습니다.');
    const role = roleOf(db, site, req.user.id);
    if (!role || !roles.includes(role)) throw forbidden();
    // 휴지통에 있는 현장은 마스터가 되살리기 전까지 아무도 못 씀
    if (site.archived && !allowDeleted) throw new AppError(410, role === 'master' ? '휴지통에 있는 현장입니다. 전체 현장 → 휴지통에서 되살려 주세요.' : '삭제된 현장입니다.', 'site_deleted');
    return { site, role };
  }

  // ───────── 로그인 제한 (틀리면 잠금, 잠길 때마다 길어짐) ─────────
  function throttleCheck(key) {
    const t = db.get('SELECT * FROM login_throttle WHERE k=?', key);
    if (t && t.lock_until > Date.now()) {
      const min = Math.ceil((t.lock_until - Date.now()) / 60000);
      throw new AppError(429, `여러 번 틀려 잠겼습니다. ${min}분 뒤에 다시 해 주세요.`, 'locked');
    }
    return t;
  }
  function throttleFail(key, max = 5) {
    const t = db.get('SELECT * FROM login_throttle WHERE k=?', key) || { fails: 0, level: 0 };
    const fails = t.fails + 1;
    if (fails >= max) {
      const level = t.level + 1;
      const lockMin = 15 * 2 ** (level - 1);
      db.run('INSERT INTO login_throttle(k,fails,lock_until,level) VALUES(?,?,?,?) ON CONFLICT(k) DO UPDATE SET fails=0, lock_until=excluded.lock_until, level=excluded.level',
        key, 0, Date.now() + lockMin * 60000, level);
      return { locked: lockMin, left: 0 };
    }
    db.run('INSERT INTO login_throttle(k,fails,lock_until,level) VALUES(?,?,?,?) ON CONFLICT(k) DO UPDATE SET fails=excluded.fails', key, fails, 0, t.level);
    return { left: max - fails };
  }
  const throttleOk = (key) => db.run('UPDATE login_throttle SET fails=0 WHERE k=?', key);

  // ───────── 설정 시작 / 로그인 ─────────
  app.get('/api/health', (req, res) => {
    res.json({ ok: true, version: appVersion, time: Date.now(), today: kstDate() });
  });

  app.get('/api/setup', wrap((req, res) => {
    res.json({ needs_setup: !db.get('SELECT 1 FROM users WHERE is_master=1'), google_client_id: config.googleClientId || null, version: appVersion });
  }));

  app.post('/api/setup', json, wrap((req, res) => {
    if (db.get('SELECT 1 FROM users WHERE is_master=1')) throw forbidden('이미 설정되었습니다.');
    const { name, email, password, phone } = req.body || {};
    if (!name || !email || !password) throw bad('이름, 이메일, 비밀번호를 모두 적어 주세요.');
    if (String(password).length < 8) throw bad('비밀번호는 8자 이상이어야 합니다.');
    const id = uid('u_');
    db.run('INSERT INTO users(id,name,email,phone,password_hash,is_master,created_at) VALUES(?,?,?,?,?,1,?)',
      id, String(name).trim(), String(email).trim().toLowerCase(), phone ? normPhone(phone) : null, hashPassword(String(password)), Date.now());
    setSession(req, res, id);
    res.json({ ok: true });
  }));

  app.post('/api/login', json, wrap((req, res) => {
    const login = String(req.body?.login || '').trim().toLowerCase();
    const pw = String(req.body?.password || '');
    if (!login || !pw) throw bad('아이디와 비밀번호를 적어 주세요.');
    const key = `pw:${login}`;
    throttleCheck(key);
    throttleCheck(`ip:${req.ip}`);
    const user = login.includes('@')
      ? db.get('SELECT * FROM users WHERE email=?', login)
      : db.get('SELECT * FROM users WHERE phone=? AND password_hash IS NOT NULL', normPhone(login));
    if (!user || !verifyPassword(pw, user.password_hash)) {
      const r = throttleFail(key);
      throttleFail(`ip:${req.ip}`, 30); // 같은 IP(현장 공용망·프록시)는 넉넉하게
      throw new AppError(401, r.locked ? `5회 틀려 ${r.locked}분 동안 잠겼습니다.` : `아이디 또는 비밀번호가 맞지 않습니다. (${r.left}회 남음)`, 'bad_login');
    }
    throttleOk(key);
    if (user.disabled) throw new AppError(403, '사용이 정지된 계정입니다. 마스터에게 문의해 주세요.', 'disabled');
    setSession(req, res, user.id);
    res.json({ ok: true });
  }));

  // ───────── 회원가입: 이름 · 전화번호 · 비밀번호(4자리 이상) 한 번만 ─────────
  app.post('/api/signup', json, wrap((req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 30);
    const phone = normPhone(req.body?.phone);
    const pw = String(req.body?.password || '');
    if (!name || digitsOnly(phone).length < 10) throw bad('이름과 전화번호를 바르게 적어 주세요.');
    if (pw.length < 4) throw bad('비밀번호는 4자리 이상으로 정해 주세요.');
    throttleCheck(`signup:${req.ip}`);
    const same = db.all('SELECT * FROM users WHERE phone=?', phone);
    if (same.some((u) => u.password_hash)) throw new AppError(409, '이미 가입된 전화번호입니다. 로그인해 주세요.', 'exists');
    const norm = (s) => String(s || '').replace(/\s/g, '');
    let user = same.find((u) => norm(u.name) === norm(name));
    if (!user && same.length) {
      throttleFail(`signup:${req.ip}`, 20);
      throw bad('이 번호는 다른 이름으로 현장 명단에 올라 있습니다. 이름을 확인하거나 현장소장에게 문의해 주세요.');
    }
    if (user?.disabled) throw new AppError(403, '사용이 정지된 계정입니다. 마스터에게 문의해 주세요.', 'disabled');
    if (user) db.run('UPDATE users SET password_hash=? WHERE id=?', hashPassword(pw), user.id); // 명단에 있던 사람: 그 계정을 그대로 쓴다
    else {
      user = { id: uid('u_') };
      db.run('INSERT INTO users(id,name,phone,password_hash,created_at) VALUES(?,?,?,?,?)', user.id, name, phone, hashPassword(pw), Date.now());
    }
    setSession(req, res, user.id);
    res.json({ ok: true, claimed: same.length > 0 });
  }));

  // 구글 로그인 (GOOGLE_CLIENT_ID 를 설정한 경우에만)
  app.post('/api/login/google', json, wrap(async (req, res) => {
    if (!config.googleClientId) throw bad('구글 로그인이 설정되지 않았습니다.');
    const cred = String(req.body?.credential || '');
    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(cred)}`);
    if (!r.ok) throw new AppError(401, '구글 로그인 확인에 실패했습니다.');
    const info = await r.json();
    if (info.aud !== config.googleClientId || info.email_verified !== 'true') throw new AppError(401, '구글 로그인 확인에 실패했습니다.');
    let user = db.get('SELECT * FROM users WHERE google_sub=?', info.sub) || db.get('SELECT * FROM users WHERE email=?', String(info.email).toLowerCase());
    if (!user) throw new AppError(401, '등록되지 않은 계정입니다. 현장 가입 링크로 먼저 가입해 주세요.', 'not_registered');
    if (!user.google_sub) db.run('UPDATE users SET google_sub=? WHERE id=?', info.sub, user.id);
    setSession(req, res, user.id);
    res.json({ ok: true });
  }));

  app.post('/api/logout', wrap((req, res) => {
    if (req.sessionHash) db.run('DELETE FROM sessions WHERE token_hash=?', req.sessionHash);
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    res.json({ ok: true });
  }));

  // 개인 초대 링크 + 전화번호 뒤 4자리
  app.get('/api/invite/:token', wrap((req, res) => {
    const m = db.get("SELECT m.*, u.name, s.name site_name, s.trade FROM members m JOIN users u ON u.id=m.user_id JOIN sites s ON s.id=m.site_id WHERE m.invite_token=? AND m.status='active'", req.params.token);
    if (!m) throw notFound('초대 링크가 바뀌었거나 사용할 수 없습니다. 현장소장에게 새 링크를 받아 주세요.');
    res.json({ name: m.name, role: m.role, site_name: m.site_name, trade: m.trade, site_id: m.site_id, locked_until: m.lock_until > Date.now() ? m.lock_until : null, logged_in_as: req.user?.id === m.user_id });
  }));

  app.post('/api/invite/:token/login', json, wrap((req, res) => {
    const m = db.get("SELECT m.*, u.phone FROM members m JOIN users u ON u.id=m.user_id WHERE m.invite_token=? AND m.status='active'", req.params.token);
    if (!m) throw notFound('초대 링크가 바뀌었거나 사용할 수 없습니다.');
    if (m.lock_until > Date.now()) {
      throw new AppError(429, `5회 틀려 잠겼습니다. ${Math.ceil((m.lock_until - Date.now()) / 60000)}분 뒤에 다시 해 주세요.`, 'locked');
    }
    const pin = digitsOnly(req.body?.pin);
    const want = digitsOnly(m.phone).slice(-4);
    if (!want || pin !== want) {
      const fails = m.pin_fail + 1;
      if (fails >= 5) {
        const level = m.lock_level + 1;
        const min = 15 * 2 ** (level - 1);
        db.run('UPDATE members SET pin_fail=0, lock_until=?, lock_level=? WHERE id=?', Date.now() + min * 60000, level, m.id);
        throw new AppError(429, `5회 틀려 ${min}분 동안 잠겼습니다.`, 'locked');
      }
      db.run('UPDATE members SET pin_fail=? WHERE id=?', fails, m.id);
      throw new AppError(401, `번호가 맞지 않습니다. (${5 - fails}회 남음)`, 'bad_pin');
    }
    db.run('UPDATE members SET pin_fail=0 WHERE id=?', m.id);
    if (db.get('SELECT disabled FROM users WHERE id=?', m.user_id)?.disabled) throw new AppError(403, '사용이 정지된 계정입니다. 마스터에게 문의해 주세요.', 'disabled');
    setSession(req, res, m.user_id);
    res.json({ ok: true, site_id: m.site_id });
  }));

  // 현장 가입 링크
  app.get('/api/join/:code', wrap((req, res) => {
    const s = db.get('SELECT id, name, trade FROM sites WHERE join_code=? AND archived=0', String(req.params.code).toUpperCase());
    if (!s) throw notFound('가입 링크가 바뀌었거나 사용할 수 없습니다.');
    res.json({ site_name: s.name, trade: s.trade });
  }));

  app.post('/api/join/:code', json, wrap((req, res) => {
    const site = db.get('SELECT * FROM sites WHERE join_code=? AND archived=0', String(req.params.code).toUpperCase());
    if (!site) throw notFound('가입 링크나 현장 코드가 바뀌었거나 사용할 수 없습니다.');
    const wish = ['manager', 'admin'].includes(req.body?.role) ? req.body.role : 'worker';
    let user;
    if (req.user) {
      // 회원가입한 사람: 이름·번호를 다시 적지 않는다
      if (site.owner_id === req.user.id) return res.json({ status: 'joined', site_id: site.id });
      user = req.user;
    } else {
      const name = String(req.body?.name || '').trim().slice(0, 30);
      const phone = normPhone(req.body?.phone);
      if (!name || digitsOnly(phone).length < 10) throw bad('이름과 전화번호를 바르게 적어 주세요.');
      throttleCheck(`join:${req.ip}`);
      // 명단에 같은 이름·번호가 있으면 바로 들어온다
      const roster = db.get(`SELECT m.*, u.name, u.disabled FROM members m JOIN users u ON u.id=m.user_id WHERE m.site_id=? AND u.phone=? AND m.status='active'`, site.id, phone);
      if (roster && !roster.disabled && roster.name.replace(/\s/g, '') === name.replace(/\s/g, '')) {
        setSession(req, res, roster.user_id);
        return res.json({ status: 'joined', site_id: site.id, invite_token: roster.invite_token });
      }
      if (roster) {
        throttleFail(`join:${req.ip}`, 20);
        throw bad('명단의 이름과 다릅니다. 현장소장에게 확인해 주세요.');
      }
      user = db.get('SELECT * FROM users WHERE phone=? AND name=?', phone, name);
      if (user?.password_hash) throw new AppError(409, '이미 회원가입한 번호입니다. 로그인한 뒤 다시 열어 주세요.', 'login_first');
      if (!user) {
        user = { id: uid('u_') };
        db.run('INSERT INTO users(id,name,phone,created_at) VALUES(?,?,?,?)', user.id, name, phone, Date.now());
      }
    }
    const existing = db.get('SELECT * FROM members WHERE site_id=? AND user_id=?', site.id, user.id);
    if (existing?.status === 'active') {
      if (req.user) return res.json({ status: 'joined', site_id: site.id });
    }
    const reqToken = existing?.invite_token || token(18);
    if (!existing) {
      db.run("INSERT INTO members(id,site_id,user_id,role,process_ids,invite_token,status,wish_role,status_at,created_at) VALUES(?,?,?,'worker','[]',?,'pending',?,?,?)",
        uid('m_'), site.id, user.id, reqToken, wish, Date.now(), Date.now());
    } else if (existing.status !== 'active') {
      db.run("UPDATE members SET status='pending', wish_role=?, status_at=? WHERE id=?", wish, Date.now(), existing.id);
    }
    db.run('UPDATE sites SET version=version+1 WHERE id=?', site.id);
    res.json({ status: 'pending', request_token: reqToken, site_name: site.name });
  }));

  // 내 가입 요청 취소
  app.delete('/api/me/join/:siteId', wrap((req, res) => {
    need(req);
    db.run("UPDATE members SET status='removed', status_at=? WHERE site_id=? AND user_id=? AND status='pending'", Date.now(), req.params.siteId, req.user.id);
    res.json({ ok: true });
  }));

  // 가입 요청 승인 여부 확인 (같은 폰에서 기다리는 중)
  app.post('/api/join-status/:token', json, wrap((req, res) => {
    const m = db.get('SELECT * FROM members WHERE invite_token=?', req.params.token);
    if (!m) throw notFound('가입 요청을 찾을 수 없습니다.');
    if (m.status === 'active') {
      setSession(req, res, m.user_id);
      return res.json({ status: 'active', site_id: m.site_id, invite_token: m.invite_token });
    }
    res.json({ status: m.status });
  }));

  // 폰 오류 기록 (원인 찾기용): 로그인한 사람만, 짧게
  app.post('/api/client-log', json, wrap((req, res) => {
    if (!req.user) return res.json({ ok: true });
    const b = req.body || {};
    console.error(`[client] ${String(b.where || '').slice(0, 40)} | ${String(b.message || '').slice(0, 500)} | ${String(b.url || '').slice(0, 120)} | user=${req.user.id} | ${String(b.ua || '').slice(0, 200)}`);
    res.json({ ok: true });
  }));

  // ───────── 내 정보 ─────────
  app.get('/api/me', wrap((req, res) => {
    if (!req.user && req.query.optional === '1') return res.json({ user: null }); // 로그인 전 화면에서 조용히 확인
    need(req);
    const owned = db.all('SELECT id, name, trade FROM sites WHERE owner_id=? AND archived=0 ORDER BY created_at DESC', req.user.id).map((s) => ({ ...s, role: 'master' }));
    const member = db.all(`SELECT s.id, s.name, s.trade, m.role, m.invite_token FROM members m JOIN sites s ON s.id=m.site_id
                           WHERE m.user_id=? AND m.status='active' AND s.archived=0 ORDER BY s.created_at DESC`, req.user.id);
    const sites = [...owned, ...member];
    for (const s of sites) {
      if (s.role === 'master' || s.role === 'manager') s.join_pending = db.get("SELECT COUNT(*) n FROM members WHERE site_id=? AND status='pending'", s.id).n;
    }
    const pending = db.all(`SELECT s.id site_id, s.name, s.trade, m.wish_role, m.status_at FROM members m JOIN sites s ON s.id=m.site_id
                            WHERE m.user_id=? AND m.status='pending' AND s.archived=0 ORDER BY m.status_at DESC`, req.user.id);
    res.json({ user: { ...req.user, is_master: !!req.user.is_master, has_password: !!db.get('SELECT password_hash FROM users WHERE id=?', req.user.id).password_hash }, sites, pending, version: appVersion });
  }));

  app.post('/api/me/password', json, wrap((req, res) => {
    need(req);
    const u = db.get('SELECT * FROM users WHERE id=?', req.user.id);
    const { current, next: nw, email } = req.body || {};
    if (u.password_hash && !verifyPassword(String(current || ''), u.password_hash)) throw bad('현재 비밀번호가 맞지 않습니다.');
    const minLen = u.is_master ? 8 : 4;
    if (!nw || String(nw).length < minLen) throw bad(`새 비밀번호는 ${minLen}자 이상이어야 합니다.`);
    if (email) {
      const e = String(email).trim().toLowerCase();
      const other = db.get('SELECT id FROM users WHERE email=? AND id!=?', e, u.id);
      if (other) throw bad('이미 쓰는 이메일입니다.');
      db.run('UPDATE users SET email=? WHERE id=?', e, u.id);
    }
    db.run('UPDATE users SET password_hash=? WHERE id=?', hashPassword(String(nw)), u.id);
    res.json({ ok: true });
  }));

  // ───────── 사진 ─────────
  const rawImg = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'], limit: '25mb' });

  app.put('/api/sites/:siteId/photos/:photoId', rawImg, wrap((req, res) => {
    const { site } = siteCtx(req);
    const id = req.params.photoId;
    if (!/^ph_[A-Za-z0-9_-]{8,60}$/.test(id)) throw bad('사진 번호가 올바르지 않습니다.');
    const thumb = req.query.thumb === '1';
    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length < 100) throw bad('사진 파일이 비어 있습니다.', 'empty');
    const want = String(req.headers['x-sha256'] || '').toLowerCase();
    const got = sha256(body);
    if (want && want !== got) throw new AppError(422, '사진이 전송 중에 깨졌습니다. 다시 보냅니다.', 'hash_mismatch');
    if (!(body[0] === 0xff && body[1] === 0xd8) && !(body[0] === 0x89 && body[1] === 0x50) && body.slice(8, 12).toString() !== 'WEBP') {
      throw bad('사진 파일 형식이 아닙니다.', 'not_image');
    }
    const existing = db.get('SELECT * FROM photos WHERE id=?', id);
    if (existing && existing.site_id !== site.id) throw forbidden();
    if (thumb) {
      if (!existing) throw new AppError(409, '원본 사진을 먼저 올려야 합니다.', 'need_main');
      if (!store.exists(site.id, id, true)) store.writeAtomic(site.id, id, body, true);
      db.run('UPDATE photos SET has_thumb=1 WHERE id=?', id);
      return res.json({ ok: true, id, thumb: true });
    }
    if (existing) {
      if (existing.sha256 !== got) throw new AppError(409, '같은 번호로 다른 사진이 이미 있습니다.', 'photo_conflict');
      if (!store.exists(site.id, id)) store.writeAtomic(site.id, id, body); // 파일이 없어졌다면 다시 채운다
      return res.json({ ok: true, id, existed: true });
    }
    store.writeAtomic(site.id, id, body);
    const num = (v) => (v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
    db.run(`INSERT INTO photos(id,site_id,sha256,orig_sha256,size,width,height,taken_at,uploaded_at,uploader_id,lat,lng,label,source)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, site.id, got, String(req.headers['x-orig-sha256'] || '').slice(0, 64) || null, body.length,
    num(req.headers['x-width']), num(req.headers['x-height']), num(req.headers['x-taken-at']), Date.now(), req.user.id,
    num(req.headers['x-lat']), num(req.headers['x-lng']), req.headers['x-label'] ? decodeURIComponent(String(req.headers['x-label'])).slice(0, 30) : null,
    req.headers['x-source'] === 'gallery' ? 'gallery' : 'camera');
    res.json({ ok: true, id });
  }));

  // 이미 올라간 사진 확인 (재전송 줄이기)
  app.post('/api/sites/:siteId/photos/check', json, wrap((req, res) => {
    const { site } = siteCtx(req);
    const ids = (req.body?.ids || []).slice(0, 500).map(String);
    const have = ids.filter((id) => {
      const p = db.get('SELECT has_thumb FROM photos WHERE id=? AND site_id=?', id, site.id);
      return p && store.exists(site.id, id);
    });
    const thumbs = have.filter((id) => store.exists(site.id, id, true));
    res.json({ have, thumbs });
  }));

  app.get('/api/sites/:siteId/photos/:photoId', wrap((req, res) => {
    const { site } = siteCtx(req);
    const p = db.get('SELECT * FROM photos WHERE id=? AND site_id=?', req.params.photoId, site.id);
    if (!p) throw notFound('사진이 아직 서버에 없습니다.');
    const thumb = req.query.thumb === '1' && store.exists(site.id, p.id, true);
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    if (req.query.download === '1') res.setHeader('Content-Disposition', `attachment; filename="${p.id}.jpg"`);
    res.sendFile(store.file(site.id, p.id, thumb), (err) => { if (err && !res.headersSent) res.status(404).end(); });
  }));

  // ───────── 동작 (오프라인 보관함에서 순서대로 들어온다) ─────────
  app.post('/api/sites/:siteId/ops', json, wrap((req, res) => {
    const { site, role } = siteCtx(req);
    const ops = Array.isArray(req.body?.ops) ? req.body.ops.slice(0, 50) : [];
    const source = req.body?.source === 'web' ? 'web' : 'phone';
    const results = [];
    for (const op of ops) {
      const fresh = getSite(db, site.id); // 앞의 동작으로 바뀐 설정 반영
      const r = runOp(db, { site: fresh, user: req.user, role, source }, op);
      results.push(r);
      if (r.status === 'retry') break; // 순서를 지키기 위해 뒤의 것은 다음에
    }
    res.json({ results, version: getSite(db, site.id).version });
  }));

  // ───────── 조회 ─────────
  app.get('/api/sites/:siteId/bootstrap', wrap((req, res) => {
    const { site, role } = siteCtx(req);
    res.json(Q.bootstrap(db, site, req.user, role));
  }));

  app.get('/api/sites/:siteId/version', wrap((req, res) => {
    const { site } = siteCtx(req);
    res.json({ version: site.version, server_time: Date.now() });
  }));

  app.get('/api/sites/:siteId/home', wrap((req, res) => {
    const { site, role } = siteCtx(req);
    res.json(Q.home(db, site, req.user, role));
  }));

  app.get('/api/sites/:siteId/units/:unitId', wrap((req, res) => {
    const { site, role } = siteCtx(req);
    const d = Q.unitDetail(db, site, req.params.unitId, role, req.user.id);
    if (!d) throw notFound('세대를 찾을 수 없습니다.');
    res.json(d);
  }));

  app.get('/api/sites/:siteId/find-unit', wrap((req, res) => {
    const { site } = siteCtx(req);
    const u = findUnitByQuery(db, site.id, req.query.q);
    res.json({ unit: u ? { id: u.id, dong: u.dong, ho: u.ho } : null });
  }));

  app.get('/api/sites/:siteId/workorders/:woId', wrap((req, res) => {
    const { site } = siteCtx(req);
    const d = Q.workorderDetail(db, site, req.params.woId);
    if (!d) throw notFound('작업지시를 찾을 수 없습니다.');
    res.json(d);
  }));

  app.get('/api/sites/:siteId/my-records', wrap((req, res) => {
    const { site, role } = siteCtx(req);
    res.json(Q.myRecords(db, site, req.user, req.query.period || 'this', role));
  }));

  app.get('/api/sites/:siteId/queue', wrap((req, res) => {
    const { site } = siteCtx(req, ['manager', 'admin', 'master']);
    res.json({ rows: Q.queue(db, site, String(req.query.tab || 'review'), String(req.query.sort || 'old')), counts: Q.managerCounts(db, site) });
  }));

  app.get('/api/sites/:siteId/dashboard', wrap((req, res) => {
    const { site } = siteCtx(req, ['manager', 'admin', 'master']);
    res.json(Q.dashboard(db, site));
  }));

  app.get('/api/sites/:siteId/history', wrap((req, res) => {
    const { site } = siteCtx(req, ['manager', 'admin', 'master']);
    res.json(Q.processedHistory(db, site, req.query));
  }));

  app.get('/api/sites/:siteId/attendance', wrap((req, res) => {
    const { site } = siteCtx(req, ['manager', 'admin', 'master']);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date)) ? String(req.query.date) : kstDate();
    const names = Q.nameMap(db, site.id);
    const rows = db.all('SELECT * FROM attendance WHERE site_id=? AND date=? ORDER BY at', site.id, date)
      .map((a) => ({ ...a, name: names.get(a.user_id) || '', decided_name: names.get(a.decided_by) || '' }));
    const all = db.all("SELECT m.user_id, u.name, m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.site_id=? AND m.status='active' ORDER BY u.name", site.id);
    const notices = db.all('SELECT * FROM notices WHERE site_id=? ORDER BY created_at DESC LIMIT 50', site.id).map((n) => ({
      ...n, by: names.get(n.created_by) || '', acks: db.all('SELECT user_id, at FROM notice_acks WHERE notice_id=?', n.id).map((a) => ({ ...a, name: names.get(a.user_id) || '' })),
    }));
    res.json({ date, rows, members: all, notices });
  }));

  app.get('/api/sites/:siteId/album', wrap((req, res) => {
    const { site } = siteCtx(req, ['manager', 'admin', 'master']);
    res.json(Q.album(db, site, req.query));
  }));

  app.get('/api/sites/:siteId/payroll', wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const { from, to } = periodOf(site, req.query);
    const d = Q.payroll(db, site, { from, to, processId: req.query.process || null });
    res.json({ ...d, detail: d.detail.slice(0, 3000) });
  }));

  function periodOf(site, q) {
    if (q.from && q.to && /^\d{4}-\d{2}-\d{2}$/.test(q.from) && /^\d{4}-\d{2}-\d{2}$/.test(q.to)) return { from: q.from, to: q.to };
    if (q.period === 'last') return settlementPeriod(site.settle_day, -1);
    if (q.period === 'all') return { from: '2000-01-01', to: kstDate() };
    return settlementPeriod(site.settle_day, 0);
  }

  // ───────── 내려받기 ─────────
  const sendWorkbook = async (res, wb, fileName) => {
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', X.contentDisposition(fileName));
    await wb.xlsx.write(res);
    res.end();
  };

  app.get('/api/sites/:siteId/payroll.xlsx', wrap(async (req, res) => {
    const { site } = siteCtx(req, ['master']);
    const { from, to } = periodOf(site, req.query);
    await sendWorkbook(res, await X.payrollWorkbook(db, site, from, to), `${site.name}_지급자료_${from}_${to}.xlsx`);
  }));

  app.get('/api/sites/:siteId/backup.xlsx', wrap(async (req, res) => {
    const { site } = siteCtx(req, ['master']);
    await sendWorkbook(res, await X.fullBackupWorkbook(db, site), `${site.name}_전체기록백업_${kstDate()}.xlsx`);
  }));

  app.get('/api/sites/:siteId/attendance.xlsx', wrap(async (req, res) => {
    const { site } = siteCtx(req, ['manager', 'admin', 'master']);
    const { from, to } = periodOf(site, req.query);
    await sendWorkbook(res, await X.attendanceWorkbook(db, site, from, to), `${site.name}_출근일보_${from}_${to}.xlsx`);
  }));

  app.get('/api/sites/:siteId/units.xlsx', wrap(async (req, res) => {
    const { site } = siteCtx(req, ['master']);
    await sendWorkbook(res, await X.unitsWorkbook(db, site), `${site.name}_세대구성_물량.xlsx`);
  }));

  app.get('/api/sites/:siteId/album.zip', wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const dong = req.query.dong ? String(req.query.dong) : null;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', X.contentDisposition(`${site.name}_준공정리_${dong ? dong + '동' : '전체'}_${kstDate()}.zip`));
    X.albumZip(db, site, store, dong, res);
  }));

  // ───────── 마스터: 현장 ─────────
  const requireMaster = (req) => { need(req); if (!req.user.is_master) throw forbidden('마스터만 할 수 있습니다.'); };

  // ───────── 전체 회원 (마스터): 누가 어느 현장에 어떤 권한으로 있는지 한 표로 ─────────
  const myUser = (req, uidv) => {
    const u = db.get(`SELECT u.* FROM users u WHERE u.id=? AND u.is_master=0 AND EXISTS (
                        SELECT 1 FROM members m JOIN sites s ON s.id=m.site_id WHERE m.user_id=u.id AND s.owner_id=?)`, uidv, req.user.id);
    if (!u) throw notFound('회원을 찾을 수 없습니다.');
    return u;
  };
  app.get('/api/admin/users', wrap((req, res) => {
    requireMaster(req);
    const rows = db.all(`SELECT m.id member_id, m.user_id, m.site_id, m.role, m.status, m.wish_role, m.status_at, m.created_at, s.name site_name,
                                u.name, u.phone, u.email, u.disabled, u.password_hash IS NOT NULL has_account, u.created_at user_created
                         FROM members m JOIN users u ON u.id=m.user_id JOIN sites s ON s.id=m.site_id
                         WHERE s.owner_id=? AND s.archived=0 AND u.is_master=0 ORDER BY u.name`, req.user.id);
    const sessions = new Map(db.all('SELECT user_id, MAX(last_seen) t FROM sessions GROUP BY user_id').map((r) => [r.user_id, r.t]));
    const users = new Map();
    for (const r of rows) {
      if (!users.has(r.user_id)) users.set(r.user_id, { id: r.user_id, name: r.name, phone: r.phone, email: r.email, disabled: !!r.disabled, has_account: !!r.has_account, last_seen: sessions.get(r.user_id) || null, sites: [] });
      users.get(r.user_id).sites.push({ member_id: r.member_id, site_id: r.site_id, site_name: r.site_name, role: r.role, status: r.status, wish_role: r.wish_role, at: r.status_at || r.created_at });
    }
    const sites = db.all('SELECT id, name FROM sites WHERE owner_id=? AND archived=0 ORDER BY created_at DESC', req.user.id);
    res.json({ users: [...users.values()], sites });
  }));

  app.post('/api/admin/users/:uid', json, wrap((req, res) => {
    requireMaster(req);
    const u = myUser(req, req.params.uid);
    const b = req.body || {};
    const out = { ok: true };
    db.tx(() => {
      if (typeof b.disabled === 'boolean') {
        db.run('UPDATE users SET disabled=? WHERE id=?', b.disabled ? 1 : 0, u.id);
        if (b.disabled) db.run('DELETE FROM sessions WHERE user_id=?', u.id); // 바로 접속이 끊긴다
      }
      if (b.reset_password) {
        // 임시 비밀번호 6자리: 마스터가 전달하고, 본인이 「내 정보」에서 바꾼다
        const temp = String(Math.floor(100000 + Math.random() * 900000));
        db.run('UPDATE users SET password_hash=? WHERE id=?', hashPassword(temp), u.id);
        db.run('DELETE FROM sessions WHERE user_id=?', u.id);
        out.temp_password = temp;
      }
      for (const s of db.all('SELECT DISTINCT m.site_id FROM members m JOIN sites s ON s.id=m.site_id WHERE m.user_id=? AND s.owner_id=?', u.id, req.user.id)) {
        appendEvent(db, { site_id: s.site_id, type: 'settings', actor_id: req.user.id, payload: { action: b.reset_password ? 'user_reset_password' : b.disabled ? 'user_disable' : 'user_enable', user: u.id }, source: 'web' });
      }
    });
    res.json(out);
  }));

  // 다른 현장에도 넣기 (같은 사람, 같은 계정)
  app.post('/api/admin/users/:uid/sites', json, wrap((req, res) => {
    requireMaster(req);
    const u = myUser(req, req.params.uid);
    const site = db.get('SELECT * FROM sites WHERE id=? AND owner_id=? AND archived=0', String(req.body?.site_id || ''), req.user.id);
    if (!site) throw notFound('현장을 찾을 수 없습니다.');
    const role = ['manager', 'admin'].includes(req.body?.role) ? req.body.role : 'worker';
    const ex = db.get('SELECT * FROM members WHERE site_id=? AND user_id=?', site.id, u.id);
    db.tx(() => {
      if (ex) db.run("UPDATE members SET role=?, status='active', status_at=? WHERE id=?", role, Date.now(), ex.id);
      else db.run("INSERT INTO members(id,site_id,user_id,role,process_ids,invite_token,status,status_at,created_at) VALUES(?,?,?,?,'[]',?,'active',?,?)", uid('m_'), site.id, u.id, role, token(18), Date.now(), Date.now());
      appendEvent(db, { site_id: site.id, type: 'settings', actor_id: req.user.id, payload: { action: 'member_add_existing', user: u.id, role }, source: 'web' });
    });
    res.json({ ok: true });
  }));

  app.get('/api/overview', wrap((req, res) => {
    requireMaster(req);
    res.json({ sites: Q.overview(db, req.user), presets: Object.keys(TRADE_PRESETS) });
  }));

  app.post('/api/sites', json, wrap((req, res) => {
    requireMaster(req);
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const trade = String(b.trade || '주방가구').trim();
    if (!TRADE_PRESETS[trade]) throw bad('공종은 주방가구 · 마루 · 세라믹 중에서 골라 주세요.');
    if (!name) throw bad('현장 이름을 적어 주세요.');
    const id = uid('s_');
    db.tx(() => {
      const basis = b.pay_basis === 'area' ? 'area' : 'unit';
      db.run(`INSERT INTO sites(id,owner_id,name,trade,address,settle_day,block_reasons,join_code,created_at,pay_basis) VALUES(?,?,?,?,?,?,?,?,?,?)`,
        id, req.user.id, name, trade, String(b.address || '').trim() || null, clampInt(b.settle_day, 1, 28, 21), JSON.stringify(DEFAULT_BLOCK_REASONS), shortCode(8), Date.now(), basis);
      const preset = TRADE_PRESETS[trade];
      preset.forEach((p, i) => {
        // 세대수 기준이면 단가는 마스터가 세대당으로 직접 넣는다 (m² 단가 예시는 쓰지 않음)
        db.run('INSERT INTO processes(id,site_id,name,ord,required_shots,base_price,unit) VALUES(?,?,?,?,?,?,?)',
          uid('p_'), id, p.name, i + 1, JSON.stringify(p.shots || []), basis === 'area' ? (p.price ?? null) : null, basis === 'area' ? 'm²' : '세대');
      });
      appendEvent(db, { site_id: id, type: 'settings', actor_id: req.user.id, payload: { action: 'site_create', name, trade }, source: 'web' });
    });
    res.json({ id });
  }));

  app.get('/api/sites/:siteId/settings', wrap((req, res) => {
    const { site, role } = siteCtx(req, ['master', 'manager', 'admin']);
    const processes = db.all('SELECT * FROM processes WHERE site_id=? ORDER BY ord', site.id).map((p) => ({
      ...p, enabled: !!p.enabled, required_shots: JSON.parse(p.required_shots), base_price: role === 'master' ? p.base_price : undefined,
    }));
    res.json({ site: Q.siteSettingsFor(site, role), processes, presets: Object.keys(TRADE_PRESETS), backup: role === 'master' ? backup?.status() : undefined });
  }));

  app.put('/api/sites/:siteId/settings', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const b = req.body || {};
    const f = {
      name: b.name !== undefined ? String(b.name).trim() || site.name : site.name,
      trade: b.trade !== undefined ? String(b.trade).trim() || site.trade : site.trade,
      address: b.address !== undefined ? String(b.address).trim() || null : site.address,
      lat: b.lat !== undefined ? (b.lat === '' || b.lat === null ? null : Number(b.lat)) : site.lat,
      lng: b.lng !== undefined ? (b.lng === '' || b.lng === null ? null : Number(b.lng)) : site.lng,
      settle_day: b.settle_day !== undefined ? clampInt(b.settle_day, 1, 28, site.settle_day) : site.settle_day,
      radius_m: b.radius_m !== undefined ? clampInt(b.radius_m, 50, 5000, site.radius_m) : site.radius_m,
      old_photo_min: b.old_photo_min !== undefined ? clampInt(b.old_photo_min, 1, 1440, site.old_photo_min) : site.old_photo_min,
      force_notice_ack: b.force_notice_ack !== undefined ? (b.force_notice_ack ? 1 : 0) : site.force_notice_ack,
      show_amount_to_worker: b.show_amount_to_worker !== undefined ? (b.show_amount_to_worker ? 1 : 0) : site.show_amount_to_worker,
      save_photo_to_device: b.save_photo_to_device !== undefined ? (b.save_photo_to_device ? 1 : 0) : site.save_photo_to_device,
      require_attendance: b.require_attendance !== undefined ? (b.require_attendance ? 1 : 0) : site.require_attendance,
      allow_gallery: b.allow_gallery !== undefined ? (b.allow_gallery ? 1 : 0) : site.allow_gallery,
      pay_basis: b.pay_basis === 'area' || b.pay_basis === 'unit' ? b.pay_basis : (site.pay_basis || 'unit'),
      seq_order: ['off', 'complete', 'confirm'].includes(b.seq_order) ? b.seq_order : (site.seq_order || 'complete'),
      block_reasons: Array.isArray(b.block_reasons) ? JSON.stringify(b.block_reasons.map((x) => String(x).trim()).filter(Boolean).slice(0, 12)) : site.block_reasons,
    };
    if ((f.lat !== null && !Number.isFinite(f.lat)) || (f.lng !== null && !Number.isFinite(f.lng))) throw bad('위도·경도가 올바르지 않습니다.');
    if (JSON.parse(f.block_reasons).length === 0) throw bad('작업불가 사유가 하나 이상 있어야 합니다.');
    db.tx(() => {
      db.run(`UPDATE sites SET name=?,trade=?,address=?,lat=?,lng=?,settle_day=?,radius_m=?,old_photo_min=?,force_notice_ack=?,show_amount_to_worker=?,save_photo_to_device=?,require_attendance=?,allow_gallery=?,pay_basis=?,seq_order=?,block_reasons=? WHERE id=?`,
        f.name, f.trade, f.address, f.lat, f.lng, f.settle_day, f.radius_m, f.old_photo_min, f.force_notice_ack, f.show_amount_to_worker, f.save_photo_to_device, f.require_attendance, f.allow_gallery, f.pay_basis, f.seq_order, f.block_reasons, site.id);
      appendEvent(db, { site_id: site.id, type: 'settings', actor_id: req.user.id, payload: { action: 'site_update', ...f, block_reasons: JSON.parse(f.block_reasons) }, source: 'web' });
    });
    res.json({ ok: true });
  }));

  // ───────── 현장 삭제 (마스터): 휴지통 → 되살리기 / 완전히 지우기 ─────────
  const nameOk = (site, v) => String(v || '').replace(/\s/g, '') === site.name.replace(/\s/g, '');
  app.post('/api/sites/:siteId/delete', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master'], { allowDeleted: true });
    if (!nameOk(site, req.body?.confirm_name)) throw bad('현장 이름을 똑같이 적어 주세요.', 'confirm_name');
    db.tx(() => {
      db.run('UPDATE sites SET archived=1, deleted_at=?, join_code=? WHERE id=?', Date.now(), shortCode(8), site.id); // 가입 링크도 바로 막힘
      appendEvent(db, { site_id: site.id, type: 'settings', actor_id: req.user.id, payload: { action: 'site_delete', name: site.name }, source: 'web' });
    });
    res.json({ ok: true });
  }));
  app.post('/api/sites/:siteId/restore', wrap((req, res) => {
    const { site } = siteCtx(req, ['master'], { allowDeleted: true });
    db.tx(() => {
      db.run('UPDATE sites SET archived=0, deleted_at=NULL WHERE id=?', site.id);
      appendEvent(db, { site_id: site.id, type: 'settings', actor_id: req.user.id, payload: { action: 'site_restore' }, source: 'web' });
    });
    res.json({ ok: true });
  }));
  app.post('/api/sites/:siteId/purge', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master'], { allowDeleted: true });
    if (!site.archived) throw bad('먼저 휴지통으로 옮긴 현장만 완전히 지울 수 있습니다.');
    if (!nameOk(site, req.body?.confirm_name)) throw bad('현장 이름을 똑같이 적어 주세요.', 'confirm_name');
    db.tx(() => {
      db.run('UPDATE sites SET purged_at=? WHERE id=?', Date.now(), site.id);
      db.run("UPDATE members SET status='removed', status_at=? WHERE site_id=?", Date.now(), site.id);
      appendEvent(db, { site_id: site.id, type: 'settings', actor_id: req.user.id, payload: { action: 'site_purge', name: site.name }, source: 'web' });
    });
    res.json({ ok: true });
  }));
  app.get('/api/trash', wrap((req, res) => {
    requireMaster(req);
    res.json({ sites: db.all('SELECT id, name, trade, deleted_at FROM sites WHERE owner_id=? AND archived=1 AND purged_at IS NULL ORDER BY deleted_at DESC', req.user.id) });
  }));

  app.post('/api/sites/:siteId/archive', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    db.run('UPDATE sites SET archived=? WHERE id=?', req.body?.archived === false ? 0 : 1, site.id);
    res.json({ ok: true });
  }));

  app.post('/api/sites/:siteId/join-code', wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const code = shortCode(8);
    db.run('UPDATE sites SET join_code=? WHERE id=?', code, site.id);
    res.json({ join_code: code });
  }));

  // 소공정
  app.post('/api/sites/:siteId/processes', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const name = String(req.body?.name || '').trim();
    if (!name) throw bad('소공정 이름을 적어 주세요.');
    const ord = (db.get('SELECT MAX(ord) m FROM processes WHERE site_id=?', site.id).m || 0) + 1;
    const id = uid('p_');
    db.tx(() => {
      db.run('INSERT INTO processes(id,site_id,name,ord) VALUES(?,?,?,?)', id, site.id, name, ord);
      ensureUpsRows(db, site.id);
      appendEvent(db, { site_id: site.id, type: 'settings', actor_id: req.user.id, process_id: id, payload: { action: 'process_add', name }, source: 'web' });
    });
    res.json({ id });
  }));

  app.put('/api/sites/:siteId/processes/:pid', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const p = db.get('SELECT * FROM processes WHERE id=? AND site_id=?', req.params.pid, site.id);
    if (!p) throw notFound();
    const b = req.body || {};
    const next = {
      name: b.name !== undefined ? String(b.name).trim() || p.name : p.name,
      unit: b.unit !== undefined ? String(b.unit).trim() || 'm²' : p.unit,
      enabled: b.enabled !== undefined ? (b.enabled ? 1 : 0) : p.enabled,
      min_photos: b.min_photos !== undefined ? clampInt(b.min_photos, 1, 20, p.min_photos) : p.min_photos,
      required_shots: Array.isArray(b.required_shots) ? JSON.stringify(b.required_shots.map((s) => String(s).trim()).filter(Boolean).slice(0, 8)) : p.required_shots,
      review_photo: ['optional', 'required', 'none'].includes(b.review_photo) ? b.review_photo : p.review_photo,
      base_price: b.base_price !== undefined ? (b.base_price === '' || b.base_price === null ? null : Number(b.base_price)) : p.base_price,
    };
    if (next.base_price !== null && (!Number.isFinite(next.base_price) || next.base_price < 0)) throw bad('단가가 올바르지 않습니다.');
    db.tx(() => {
      db.run('UPDATE processes SET name=?, unit=?, enabled=?, min_photos=?, required_shots=?, review_photo=?, base_price=? WHERE id=?',
        next.name, next.unit, next.enabled, next.min_photos, next.required_shots, next.review_photo, next.base_price, p.id);
      appendEvent(db, { site_id: site.id, type: 'settings', actor_id: req.user.id, process_id: p.id, payload: { action: 'process_update', ...next, required_shots: JSON.parse(next.required_shots) }, source: 'web' });
    });
    res.json({ ok: true });
  }));

  app.post('/api/sites/:siteId/processes/reorder', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const ids = (req.body?.ids || []).map(String);
    db.tx(() => {
      ids.forEach((id, i) => db.run('UPDATE processes SET ord=? WHERE id=? AND site_id=?', i + 1, id, site.id));
      db.run('UPDATE sites SET version=version+1 WHERE id=?', site.id);
    });
    res.json({ ok: true });
  }));

  // 세대
  app.get('/api/sites/:siteId/units', wrap((req, res) => {
    const { site } = siteCtx(req, ['master', 'manager', 'admin']);
    const units = db.all('SELECT * FROM units WHERE site_id=? ORDER BY dong, floor, line', site.id);
    const qty = db.all('SELECT q.* FROM quantities q JOIN units u ON u.id=q.unit_id WHERE u.site_id=?', site.id);
    const na = db.all('SELECT unit_id, process_id FROM ups WHERE site_id=? AND na=1', site.id);
    res.json({ units, quantities: qty, na });
  }));

  app.post('/api/sites/:siteId/units', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const b = req.body || {};
    let list = [];
    if (Array.isArray(b.units)) list = b.units;
    else if (b.generate) {
      // 동·층·라인으로 한꺼번에 만들기: { dongs:'101,102', floor_from, floor_to, line_from, line_to, type }
      const g = b.generate;
      const dongs = String(g.dongs || '').split(/[,\s]+/).map((d) => d.replace(/동$/, '')).filter(Boolean);
      const f1 = clampInt(g.floor_from, 1, 200, 1);
      const f2 = clampInt(g.floor_to, f1, 200, f1);
      const l1 = clampInt(g.line_from, 1, 99, 1);
      const l2 = clampInt(g.line_to, l1, 99, l1);
      if (!dongs.length) throw bad('동을 적어 주세요.');
      if (dongs.length * (f2 - f1 + 1) * (l2 - l1 + 1) > 20000) throw bad('한 번에 2만 세대까지 만들 수 있습니다.');
      for (const d of dongs) for (let f = f1; f <= f2; f++) for (let l = l1; l <= l2; l++) list.push({ dong: d, ho: `${f}${String(l).padStart(2, '0')}`, type: g.type || '' });
    } else list = [b];
    const r = upsertUnits(site, list, req.user.id);
    res.json(r);
  }));

  function upsertUnits(site, list, actorId) {
    let added = 0;
    let updated = 0;
    db.tx(() => {
      for (const x of list) {
        const dong = String(x.dong ?? '').replace(/동$/, '').trim();
        const ho = String(x.ho ?? '').replace(/호$/, '').trim();
        if (!dong || !ho) continue;
        const { floor, line } = floorLine(ho);
        const cur = db.get('SELECT * FROM units WHERE site_id=? AND dong=? AND ho=?', site.id, dong, ho);
        const val = (k) => (x[k] === undefined ? (cur ? cur[k] : null) : String(x[k] || '').trim() || null);
        const excluded = x.excluded === undefined ? (cur ? cur.excluded : 0) : (x.excluded ? 1 : 0);
        if (cur) {
          db.run('UPDATE units SET type=?, struct_opt=?, color=?, gonggu=?, extra_opt=?, excluded=? WHERE id=?',
            val('type'), val('struct_opt'), val('color'), val('gonggu'), val('extra_opt'), excluded, cur.id);
          updated++;
        } else {
          db.run('INSERT INTO units(id,site_id,dong,ho,floor,line,type,struct_opt,color,gonggu,extra_opt,excluded) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
            uid('un_'), site.id, dong, ho, floor, line, val('type'), val('struct_opt'), val('color'), val('gonggu'), val('extra_opt'), excluded);
          added++;
        }
      }
      ensureUpsRows(db, site.id);
      appendEvent(db, { site_id: site.id, type: 'settings', actor_id: actorId, payload: { action: 'units_upsert', added, updated }, source: 'web' });
    });
    return { added, updated };
  }

  app.put('/api/sites/:siteId/units/:unitId', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const u = db.get('SELECT * FROM units WHERE id=? AND site_id=?', req.params.unitId, site.id);
    if (!u) throw notFound();
    const b = req.body || {};
    db.tx(() => {
      const fields = ['type', 'struct_opt', 'color', 'gonggu', 'extra_opt'];
      for (const k of fields) if (b[k] !== undefined) db.run(`UPDATE units SET ${k}=? WHERE id=?`, String(b[k] || '').trim() || null, u.id);
      if (b.excluded !== undefined && !!b.excluded !== !!u.excluded) {
        db.run('UPDATE units SET excluded=? WHERE id=?', b.excluded ? 1 : 0, u.id);
        appendEvent(db, { site_id: site.id, type: 'unit_exclude', actor_id: req.user.id, unit_id: u.id, payload: { excluded: !!b.excluded, reason: String(b.reason || '') }, source: 'web' });
      } else {
        db.run('UPDATE sites SET version=version+1 WHERE id=?', site.id);
      }
    });
    res.json({ ok: true });
  }));

  app.put('/api/sites/:siteId/na', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const { unit_id: unitId, process_id: pid, na } = req.body || {};
    const ups = db.get('SELECT * FROM ups WHERE unit_id=? AND process_id=? AND site_id=?', unitId, pid, site.id);
    if (!ups) throw notFound();
    if (na && ups.status === 2) throw bad('확정된 소공정은 해당 없음으로 지정할 수 없습니다. 먼저 확정 취소하세요.');
    db.tx(() => {
      db.run('UPDATE ups SET na=?, updated_at=? WHERE unit_id=? AND process_id=?', na ? 1 : 0, Date.now(), unitId, pid);
      appendEvent(db, { site_id: site.id, type: 'na_set', actor_id: req.user.id, unit_id: unitId, process_id: pid, payload: { na: !!na, reason: String(req.body?.reason || '') }, source: 'web' });
    });
    res.json({ ok: true });
  }));

  app.post('/api/sites/:siteId/units/import', express.raw({ type: () => true, limit: '20mb' }), wrap(async (req, res) => {
    const { site } = siteCtx(req, ['master']);
    const { header, rows, workbook } = await X.readSheetRows(req.body, '세대 구성');
    const col = (name) => header.findIndex((h) => h.replace(/\s/g, '').startsWith(name));
    const ci = { dong: col('동'), ho: col('호'), type: col('타입'), struct_opt: col('구조'), color: col('색상'), gonggu: col('공구'), extra_opt: col('부가'), status: col('상태') };
    if (ci.dong < 0 || ci.ho < 0) throw bad('첫 줄에 「동」, 「호수」 열이 있어야 합니다.');
    const list = rows.map((r) => ({
      dong: r[ci.dong], ho: r[ci.ho], type: ci.type >= 0 ? r[ci.type] : undefined, struct_opt: ci.struct_opt >= 0 ? r[ci.struct_opt] : undefined,
      color: ci.color >= 0 ? r[ci.color] : undefined, gonggu: ci.gonggu >= 0 ? r[ci.gonggu] : undefined, extra_opt: ci.extra_opt >= 0 ? r[ci.extra_opt] : undefined,
      excluded: ci.status >= 0 ? r[ci.status] === '제외' : undefined,
    }));
    const result = upsertUnits(site, list, req.user.id);
    // 같은 파일에 「물량」 시트가 있으면 함께 넣는다
    const qws = workbook.getWorksheet('물량');
    let qtyCount = 0;
    if (qws) {
      const qr = await X.readSheetRows(req.body, '물량');
      qtyCount = importQuantities(site, qr.header, qr.rows, req.user.id);
    }
    res.json({ ...result, quantities: qtyCount });
  }));

  function importQuantities(site, header, rows, actorId) {
    const procs = db.all('SELECT * FROM processes WHERE site_id=?', site.id);
    const di = header.findIndex((h) => h.startsWith('동'));
    const hi = header.findIndex((h) => h.startsWith('호'));
    const pcols = header.map((h, i) => ({ i, p: procs.find((p) => h.replace(/\(.*\)$/, '').trim() === p.name) })).filter((x) => x.p);
    let n = 0;
    db.tx(() => {
      for (const r of rows) {
        const u = db.get('SELECT id FROM units WHERE site_id=? AND dong=? AND ho=?', site.id, String(r[di]).replace(/동$/, ''), String(r[hi]).replace(/호$/, ''));
        if (!u) continue;
        for (const { i, p } of pcols) {
          const v = r[i];
          if (v === '' || v === undefined) continue;
          const q = Number(String(v).replace(/,/g, ''));
          if (!Number.isFinite(q) || q < 0) continue;
          db.run('INSERT INTO quantities(unit_id,process_id,qty) VALUES(?,?,?) ON CONFLICT(unit_id,process_id) DO UPDATE SET qty=excluded.qty', u.id, p.id, q);
          n++;
        }
      }
      appendEvent(db, { site_id: site.id, type: 'settings', actor_id: actorId, payload: { action: 'quantities_import', count: n }, source: 'web' });
    });
    return n;
  }

  // 물량: 타입별 일괄 또는 개별
  app.put('/api/sites/:siteId/quantities', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const b = req.body || {};
    let n = 0;
    db.tx(() => {
      const setQ = (unitId, pid, qty) => {
        if (qty === null || qty === '' || qty === undefined) {
          db.run('DELETE FROM quantities WHERE unit_id=? AND process_id=?', unitId, pid);
        } else {
          const q = Number(qty);
          if (!Number.isFinite(q) || q < 0) throw bad('물량이 올바르지 않습니다.');
          db.run('INSERT INTO quantities(unit_id,process_id,qty) VALUES(?,?,?) ON CONFLICT(unit_id,process_id) DO UPDATE SET qty=excluded.qty', unitId, pid, Math.round(q * 100) / 100);
        }
        n++;
      };
      if (b.by_type) {
        // 타입(+ 구조옵션)이 같은 세대 전부. struct_opt 를 안 주면 구조옵션은 상관없음
        const { type, process_id: pid, qty, struct_opt: so } = b.by_type;
        if (!db.get('SELECT 1 FROM processes WHERE id=? AND site_id=?', pid, site.id)) throw bad('소공정을 찾을 수 없습니다.');
        const list = so === undefined
          ? db.all("SELECT id FROM units WHERE site_id=? AND COALESCE(type,'')=?", site.id, String(type || ''))
          : db.all("SELECT id FROM units WHERE site_id=? AND COALESCE(type,'')=? AND COALESCE(struct_opt,'')=?", site.id, String(type || ''), String(so || ''));
        for (const u of list) setQ(u.id, pid, qty);
      }
      for (const it of Array.isArray(b.items) ? b.items : []) {
        if (!db.get('SELECT 1 FROM units WHERE id=? AND site_id=?', it.unit_id, site.id)) continue;
        setQ(it.unit_id, it.process_id, it.qty);
      }
      appendEvent(db, { site_id: site.id, type: 'settings', actor_id: req.user.id, payload: { action: 'quantities_set', count: n, by_type: b.by_type || null }, source: 'web' });
    });
    res.json({ updated: n });
  }));

  // 옵션표 가져오기: 미리보기 → (열 확인·공구 규칙) → 반영
  const rawFile = express.raw({ type: () => true, limit: '30mb' });
  const optsOf = (req) => { try { return JSON.parse(decodeURIComponent(String(req.headers['x-opts'] || '%7B%7D'))); } catch { throw bad('설정 형식이 올바르지 않습니다.'); } };
  app.post('/api/sites/:siteId/options/preview', rawFile, wrap(async (req, res) => {
    siteCtx(req, ['master']);
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw bad('파일이 비어 있습니다.');
    const r = await OT.preview(req.body, optsOf(req));
    if (!r.ok) throw bad(r.error);
    res.json({ ...r, units: r.units.slice(0, 40) });
  }));
  app.post('/api/sites/:siteId/options/import', rawFile, wrap(async (req, res) => {
    const { site } = siteCtx(req, ['master']);
    const r = await OT.preview(req.body, optsOf(req));
    if (!r.ok) throw bad(r.error);
    if (!r.units.length) throw bad('가져올 세대가 없습니다. 동·호수 열을 확인해 주세요.');
    const result = upsertUnits(site, r.units, req.user.id);
    res.json({ ...result, issues: r.issue_count, dongs: r.dongs.length, gonggu: r.gonggu_values });
  }));
  // 물량을 넣을 묶음: 타입 × 구조옵션
  app.get('/api/sites/:siteId/qty-groups', wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const procs = db.all('SELECT id, name, unit FROM processes WHERE site_id=? ORDER BY ord', site.id);
    const groups = db.all(`SELECT COALESCE(type,'') type, COALESCE(struct_opt,'') struct_opt, COUNT(*) n FROM units WHERE site_id=? AND excluded=0
                           GROUP BY 1,2 ORDER BY 1,2`, site.id).map((g) => {
      const qty = {};
      for (const p of procs) {
        const r = db.get(`SELECT COUNT(q.qty) c, MIN(q.qty) mn, MAX(q.qty) mx FROM units u LEFT JOIN quantities q ON q.unit_id=u.id AND q.process_id=?
                          WHERE u.site_id=? AND u.excluded=0 AND COALESCE(u.type,'')=? AND COALESCE(u.struct_opt,'')=?`, p.id, site.id, g.type, g.struct_opt);
        qty[p.id] = r.c === 0 ? null : r.c < g.n ? 'partial' : r.mn === r.mx ? r.mn : 'mixed';
      }
      return { ...g, qty };
    });
    res.json({ processes: procs, groups });
  }));

  // 현황·통계 (관리자·현장소장·마스터)
  app.get('/api/sites/:siteId/stats', wrap((req, res) => {
    const { site } = siteCtx(req, ['manager', 'admin', 'master']);
    res.json(Q.stats(db, site));
  }));

  // 시공비 정산 (마스터): 타입 × 소공정 단가
  app.get('/api/sites/:siteId/contract', wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    res.json(Q.contract(db, site, periodOf(site, req.query)));
  }));
  app.put('/api/sites/:siteId/type-prices', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    db.tx(() => {
      for (const it of items) {
        const type = String(it.type ?? '').replace(/^\(타입 없음\)$/, '');
        if (!db.get('SELECT 1 FROM processes WHERE id=? AND site_id=?', it.process_id, site.id)) continue;
        if (it.price === null || it.price === '' || it.price === undefined) db.run('DELETE FROM type_prices WHERE site_id=? AND type=? AND process_id=?', site.id, type, it.process_id);
        else {
          const v = Number(it.price);
          if (!Number.isFinite(v) || v < 0) throw bad('단가가 올바르지 않습니다.');
          db.run('INSERT INTO type_prices(site_id,type,process_id,price) VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET price=excluded.price', site.id, type, it.process_id, v);
        }
      }
      appendEvent(db, { site_id: site.id, type: 'settings', actor_id: req.user.id, payload: { action: 'type_prices', count: items.length }, source: 'web' });
    });
    res.json({ ok: true });
  }));
  app.get('/api/sites/:siteId/contract.xlsx', wrap(async (req, res) => {
    const { site } = siteCtx(req, ['master']);
    const { from, to } = periodOf(site, req.query);
    await sendWorkbook(res, await X.contractWorkbook(db, site, from, to), `${site.name}_시공비정산_${from}_${to}.xlsx`);
  }));

  // 전달사항 (관리자 → 현장소장)
  app.get('/api/sites/:siteId/directives', wrap((req, res) => {
    const { site, role } = siteCtx(req, ['manager', 'admin', 'master']);
    res.json({ rows: Q.directives(db, site, req.user, role), chiefs: db.all("SELECT m.user_id, u.name FROM members m JOIN users u ON u.id=m.user_id WHERE m.site_id=? AND m.role='manager' AND m.status='active' ORDER BY u.name", site.id) });
  }));

  // 구성원
  app.get('/api/sites/:siteId/members', wrap((req, res) => {
    const { site, role } = siteCtx(req, ['master', 'manager', 'admin']);
    const rows = db.all(`SELECT m.*, u.name, u.phone, u.email, u.disabled, u.password_hash IS NOT NULL has_account FROM members m JOIN users u ON u.id=m.user_id
                         WHERE m.site_id=? ${req.query.all === '1' ? '' : "AND m.status!='removed'"} ORDER BY m.status DESC, u.name`, site.id);
    const prices = db.all('SELECT mp.* FROM member_prices mp JOIN members m ON m.id=mp.member_id WHERE m.site_id=?', site.id);
    const counts = new Map(db.all(`SELECT s.user_id, COUNT(*) n FROM confirmation_shares s JOIN confirmations c ON c.id=s.confirmation_id WHERE c.site_id=? AND c.cancelled_at IS NULL GROUP BY s.user_id`, site.id).map((r) => [r.user_id, r.n]));
    res.json({
      join_code: role === 'master' || role === 'manager' ? site.join_code : undefined,
      members: rows.map((m) => ({
        id: m.id, user_id: m.user_id, name: m.name, phone: m.phone, email: m.email, role: m.role, status: m.status,
        process_ids: JSON.parse(m.process_ids), invite_token: role === 'master' || m.role === 'worker' ? m.invite_token : undefined,
        locked: m.lock_until > Date.now(), confirmed: counts.get(m.user_id) || 0,
        wish_role: m.wish_role || null, status_at: m.status_at || m.created_at, disabled: !!m.disabled, has_account: !!m.has_account,
        prices: role === 'master' ? Object.fromEntries(prices.filter((p) => p.member_id === m.id).map((p) => [p.process_id, p.price])) : undefined,
      })),
    });
  }));

  app.post('/api/sites/:siteId/members', json, wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const b = req.body || {};
    const list = Array.isArray(b.members) ? b.members : [b];
    const created = [];
    db.tx(() => {
      for (const x of list) {
        const name = String(x.name || '').trim().slice(0, 30);
        const phone = normPhone(x.phone);
        if (!name || digitsOnly(phone).length < 10) throw bad(`이름과 전화번호를 확인해 주세요: ${name || '(이름 없음)'}`);
        const role = ['manager', 'admin'].includes(x.role) ? x.role : 'worker';
        let user = db.get('SELECT * FROM users WHERE phone=? AND name=?', phone, name);
        if (!user) {
          const id = uid('u_');
          db.run('INSERT INTO users(id,name,phone,created_at) VALUES(?,?,?,?)', id, name, phone, Date.now());
          user = { id };
        }
        const pids = Array.isArray(x.process_ids) ? x.process_ids.map(String) : [];
        const ex = db.get('SELECT * FROM members WHERE site_id=? AND user_id=?', site.id, user.id);
        if (ex) {
          db.run("UPDATE members SET role=?, process_ids=?, status='active' WHERE id=?", role, JSON.stringify(pids), ex.id);
          created.push(ex.id);
        } else {
          const id = uid('m_');
          db.run("INSERT INTO members(id,site_id,user_id,role,process_ids,invite_token,status,created_at) VALUES(?,?,?,?,?,?,'active',?)",
            id, site.id, user.id, role, JSON.stringify(pids), token(18), Date.now());
          created.push(id);
        }
      }
      appendEvent(db, { site_id: site.id, type: 'settings', actor_id: req.user.id, payload: { action: 'members_add', count: created.length }, source: 'web' });
    });
    res.json({ created });
  }));

  app.put('/api/sites/:siteId/members/:mid', json, wrap((req, res) => {
    const { site, role } = siteCtx(req, ['master', 'manager']);
    const m = db.get('SELECT * FROM members WHERE id=? AND site_id=?', req.params.mid, site.id);
    if (!m) throw notFound();
    const b = req.body || {};
    const now = Date.now();
    const log = (action, extra = {}) => appendEvent(db, { site_id: site.id, type: 'settings', actor_id: req.user.id, payload: { action, member: m.id, user: m.user_id, ...extra }, source: 'web' });
    if (role === 'manager') {
      // 현장소장: 가입 요청은 작업자로만 승인·거절, 작업자는 빼기·다시 넣기만 (권한 변경은 마스터)
      // 작업자 담당 공정 바꾸기 (현장소장도 가능)
      if (!b.status && Array.isArray(b.process_ids)) {
        if (m.role !== 'worker' || m.status !== 'active') throw forbidden('현장소장은 작업자의 담당 공정만 바꿀 수 있습니다.');
        const valid = new Set(db.all('SELECT id FROM processes WHERE site_id=?', site.id).map((r) => r.id));
        const pids = [...new Set(b.process_ids.map(String))].filter((x) => valid.has(x));
        db.tx(() => {
          db.run('UPDATE members SET process_ids=? WHERE id=?', JSON.stringify(pids), m.id);
          log('member_process', { process_ids: pids });
        });
        return res.json({ ok: true });
      }
      const st = b.status;
      if (!['active', 'removed'].includes(st) || b.role && b.role !== 'worker') throw forbidden('현장소장은 작업자 승인·빼기만 할 수 있습니다. 권한 변경은 마스터에게 요청하세요.');
      if (m.status === 'active' && m.role !== 'worker') throw forbidden('현장소장은 작업자만 뺄 수 있습니다.');
      if (m.status === 'removed' && st === 'active' && m.role !== 'worker') throw forbidden('현장소장은 작업자만 다시 넣을 수 있습니다.');
      db.tx(() => {
        if (m.status === 'pending') db.run("UPDATE members SET status=?, role='worker', process_ids=?, status_at=? WHERE id=?", st, JSON.stringify(Array.isArray(b.process_ids) ? b.process_ids : []), now, m.id);
        else db.run('UPDATE members SET status=?, status_at=? WHERE id=?', st, now, m.id);
        log(m.status === 'pending' ? (st === 'active' ? 'join_approve' : 'join_reject') : (st === 'active' ? 'member_restore' : 'member_remove'), { role: 'worker' });
      });
      return res.json({ ok: true });
    }
    if (b.status === 'active' && m.status !== 'active') db.run('UPDATE members SET status_at=? WHERE id=?', now, m.id);
    if (b.status === 'removed' && m.status !== 'removed') db.run('UPDATE members SET status_at=? WHERE id=?', now, m.id);
    db.tx(() => {
      if (b.role) db.run('UPDATE members SET role=? WHERE id=?', ['manager', 'admin'].includes(b.role) ? b.role : 'worker', m.id);
      if (Array.isArray(b.process_ids)) db.run('UPDATE members SET process_ids=? WHERE id=?', JSON.stringify(b.process_ids.map(String)), m.id);
      if (b.status && ['active', 'removed'].includes(b.status)) db.run('UPDATE members SET status=? WHERE id=?', b.status, m.id);
      if (b.unlock) db.run('UPDATE members SET lock_until=0, pin_fail=0, lock_level=0 WHERE id=?', m.id);
      if (b.name || b.phone) {
        const u = db.get('SELECT * FROM users WHERE id=?', m.user_id);
        db.run('UPDATE users SET name=?, phone=? WHERE id=?', String(b.name || u.name).trim(), b.phone ? normPhone(b.phone) : u.phone, u.id);
      }
      if (b.prices && typeof b.prices === 'object') {
        for (const [pid, price] of Object.entries(b.prices)) {
          if (!db.get('SELECT 1 FROM processes WHERE id=? AND site_id=?', pid, site.id)) continue;
          if (price === null || price === '') db.run('DELETE FROM member_prices WHERE member_id=? AND process_id=?', m.id, pid);
          else {
            const v = Number(price);
            if (!Number.isFinite(v) || v < 0) throw bad('단가가 올바르지 않습니다.');
            db.run('INSERT INTO member_prices(member_id,process_id,price) VALUES(?,?,?) ON CONFLICT DO UPDATE SET price=excluded.price', m.id, pid, v);
          }
        }
      }
      log(m.status === 'pending' && b.status === 'active' ? 'join_approve' : m.status === 'pending' && b.status === 'removed' ? 'join_reject'
        : b.status === 'removed' ? 'member_remove' : b.status === 'active' && m.status === 'removed' ? 'member_restore' : b.role && b.role !== m.role ? 'member_role' : 'member_update', { ...b, from_role: m.role });
    });
    res.json({ ok: true });
  }));

  app.post('/api/sites/:siteId/members/:mid/relink', wrap((req, res) => {
    const { site } = siteCtx(req, ['master']);
    const m = db.get('SELECT * FROM members WHERE id=? AND site_id=?', req.params.mid, site.id);
    if (!m) throw notFound();
    const t = token(18);
    db.run('UPDATE members SET invite_token=? WHERE id=?', t, m.id);
    // 예전 링크로 들어와 있던 세션은 그대로 둔다 (폰을 바꾼 경우만 새 링크 필요)
    res.json({ invite_token: t });
  }));

  // ───────── 관리: 상태 점검 ─────────
  app.get('/api/admin/status', wrap((req, res) => {
    requireMaster(req);
    const photoCount = db.get('SELECT COUNT(*) n, SUM(size) s FROM photos').n;
    const size = db.get('SELECT SUM(size) s FROM photos').s || 0;
    let dbSize = 0;
    try { dbSize = fs.statSync(config.dbFile).size; } catch { /* 메모리 DB */ }
    res.json({ version: appVersion, integrity: integrityCheck(db), backup: backup?.status(), photos: { count: photoCount, bytes: size }, db_bytes: dbSize, events: db.get('SELECT COUNT(*) n FROM events').n });
  }));

  app.post('/api/admin/backup-now', wrap((req, res) => {
    requireMaster(req);
    if (!backup) throw bad('백업이 꺼져 있습니다.');
    res.json(backup.run());
  }));

  app.get('/api/admin/verify', wrap((req, res) => {
    requireMaster(req);
    const chain = verifyChain(db);
    let missing = 0;
    let corrupt = 0;
    const deep = req.query.deep === '1';
    const bad2 = [];
    for (const p of db.raw.prepare('SELECT id, site_id, sha256 FROM photos').iterate()) {
      if (!store.exists(p.site_id, p.id)) { missing++; bad2.push(p.id); continue; }
      if (deep && sha256(store.read(p.site_id, p.id)) !== p.sha256) { corrupt++; bad2.push(p.id); }
    }
    res.json({ chain, photos: { missing, corrupt, checked_hash: deep, bad: bad2.slice(0, 50) }, integrity: integrityCheck(db) });
  }));

  app.get('/api/admin/full-backup.zip', wrap((req, res) => {
    requireMaster(req);
    if (!backup) throw bad('백업이 꺼져 있습니다.');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', X.contentDisposition(`DOWON_전체백업_${kstDate()}.zip`));
    backup.streamFullZip(res);
  }));

  // 폰 보관함 파일 복구: 작업자 폰에서 「파일로 꺼내기」 한 것을 그대로 반영 (같은 요청은 한 번만)
  app.post('/api/admin/import-outbox', express.json({ limit: '300mb' }), wrap((req, res) => {
    requireMaster(req);
    const data = req.body || {};
    const userId = data.user?.id;
    const user = userId ? db.get('SELECT id, name FROM users WHERE id=?', userId) : null;
    if (!user) throw bad('파일에 사용자 정보가 없습니다. 최신 앱에서 다시 꺼내 주세요.');
    let photos = 0;
    for (const p of data.photos || []) {
      if (!p.id || !p.site_id || typeof p.blob !== 'string') continue;
      const site = db.get('SELECT * FROM sites WHERE id=? AND owner_id=?', p.site_id, req.user.id);
      if (!site || db.get('SELECT 1 FROM photos WHERE id=?', p.id)) continue;
      const buf = Buffer.from(p.blob.replace(/^data:[^,]*,/, ''), 'base64');
      if (buf.length < 100) continue;
      store.writeAtomic(site.id, p.id, buf);
      db.run('INSERT INTO photos(id,site_id,sha256,orig_sha256,size,width,height,taken_at,uploaded_at,uploader_id,lat,lng,label) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
        p.id, site.id, sha256(buf), p.orig_sha256 || null, buf.length, p.w || null, p.h || null, p.taken_at || null, Date.now(), user.id, p.lat ?? null, p.lng ?? null, p.label || null);
      photos++;
    }
    const results = { ok: 0, rejected: 0, skipped: 0, replay: 0 };
    for (const o of (data.outbox || []).sort((a, b) => a.created_at - b.created_at)) {
      if (o.status === 'done') { results.skipped++; continue; }
      const site = db.get('SELECT * FROM sites WHERE id=? AND owner_id=?', o.site_id, req.user.id);
      if (!site) { results.skipped++; continue; }
      const role = roleOf(db, site, user.id);
      if (!role) { results.skipped++; continue; }
      const r = runOp(db, { site, user, role, source: 'import' }, o);
      if (r.replay) results.replay++;
      else if (r.status === 'ok') results.ok++;
      else results.rejected++;
    }
    res.json({ user: user.name, photos, ...results });
  }));

  // 마스터 계정 추가 (다른 마스터)
  app.post('/api/admin/masters', json, wrap((req, res) => {
    requireMaster(req);
    const { name, email, password } = req.body || {};
    if (!name || !email || !password || String(password).length < 8) throw bad('이름, 이메일, 8자 이상 비밀번호를 적어 주세요.');
    const e = String(email).trim().toLowerCase();
    if (db.get('SELECT 1 FROM users WHERE email=?', e)) throw bad('이미 쓰는 이메일입니다.');
    db.run('INSERT INTO users(id,name,email,password_hash,is_master,created_at) VALUES(?,?,?,?,1,?)', uid('u_'), String(name).trim(), e, hashPassword(String(password)), Date.now());
    res.json({ ok: true });
  }));

  // ───────── 정적 파일 ─────────
  const vendor = {
    'preact.mjs': 'node_modules/preact/dist/preact.module.js',
    'hooks.mjs': 'node_modules/preact/hooks/dist/hooks.module.js',
    'htm.mjs': 'node_modules/htm/dist/htm.module.js',
  };
  // 글꼴: Pretendard (SIL Open Font License) — 쓰는 글자만 나눠 받는 방식
  app.use('/fonts/pretendard', express.static(path.join(ROOT, 'node_modules/pretendard/dist/web/variable'), { maxAge: '365d', immutable: true }));
  app.get('/vendor/:f', (req, res, next) => {
    const f = vendor[req.params.f];
    if (!f) return next();
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    if (req.params.f === 'hooks.mjs') {
      // hooks 는 'preact' 를 이름으로 가져오므로 경로를 바꿔 준다
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/from\s*["']preact["']/g, 'from"/vendor/preact.mjs"');
      return res.send(src);
    }
    res.sendFile(path.join(ROOT, f));
  });
  app.get('/sw.js', (req, res) => {
    const src = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8').replace('__VERSION__', appVersion + '-' + startStamp);
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(src);
  });
  const startStamp = Date.now().toString(36);
  app.use(express.static(path.join(ROOT, 'public'), { index: false, maxAge: 0, setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
  app.get(/^\/(?!api\/).*/, (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(ROOT, 'public', 'index.html'));
  });

  app.use('/api', (req, res) => res.status(404).json({ error: '없는 주소입니다.', code: 'not_found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof AppError) return res.status(err.status).json({ error: err.message, code: err.code });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: '파일이 너무 큽니다.', code: 'too_large' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: '요청 형식이 올바르지 않습니다.', code: 'bad_json' });
    console.error('[server error]', req.method, req.path, err);
    res.status(500).json({ error: '서버 오류가 났습니다. 잠시 후 다시 해 주세요.', code: 'server' });
  });

  return app;
}

function clampInt(v, min, max, dflt) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, n));
}

export { userName, addDays };
