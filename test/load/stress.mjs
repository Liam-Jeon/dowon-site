// 부하·안정성 검사: 사진이 아주 많이 올라올 때 과부하·오류·튕김·데이터 손실이 없는지
//   node test/load/stress.mjs [작업자수=30] [사람당완료=40]
// 1) 실제 서버(node server/index.js)를 따로 띄우고 작업자 N명이 동시에 사진 3장+썸네일 → 완료
//    현장소장들은 그동안 현황판·처리함·통계를 계속 열고 확정, 마스터는 백업·사진 ZIP 내려받기
// 2) 사진을 올리는 도중 서버를 강제로 죽였다가(kill -9, 정전과 같음) 다시 켜고, 폰처럼 못 받은 것만 다시 보냄
// 3) 같은 요청을 한 번 더 보내도 기록이 늘지 않는지, 받았다고 한 기록·사진이 모두 남아 있는지, 기록 사슬·사진 해시 검사
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const WORKERS = Number(process.argv[2] || 30);
const PER = Number(process.argv[3] || 40);
const MANAGERS = 3;
const PHOTO_KB = 650; // 폰 앱이 만드는 사진 크기(최대 2048px, 품질 0.85)와 비슷하게
const DATA = fs.mkdtempSync(path.join(process.env.STRESS_TMP || os.tmpdir(), 'dowon-stress-'));
const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// ───── 서버 띄우기 · 메모리 재기 ─────
let srv = null;
let peakRss = 0;
let rssTimer = null;
const serverLog = [];
async function startServer() {
  // STRESS_CGROUP=이름 이면 그 cgroup(cpu·memory) 안에서 서버를 돌린다 (무료 서버 e2-micro 흉내: 0.25 CPU)
  const cg = process.env.STRESS_CGROUP;
  const cmd = cg ? ['/bin/sh', ['-c', `echo $$ > /sys/fs/cgroup/cpu/${cg}/cgroup.procs; echo $$ > /sys/fs/cgroup/memory/${cg}/cgroup.procs; exec "${process.execPath}" server/index.js`]] : [process.execPath, ['server/index.js']];
  srv = spawn(cmd[0], cmd[1], {
    cwd: ROOT, env: { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', BACKUP_HOURS: '1000' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stdout.on('data', (d) => serverLog.push(String(d)));
  srv.stderr.on('data', (d) => serverLog.push(String(d)));
  for (let i = 0; i < 100; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* 아직 */ } await sleep(100); }
  clearInterval(rssTimer);
  rssTimer = setInterval(() => {
    try {
      const m = fs.readFileSync(`/proc/${srv.pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/);
      if (m) peakRss = Math.max(peakRss, Number(m[1]) / 1024);
    } catch { /* 죽은 직후 */ }
  }, 200);
}
function killServer() { srv.kill('SIGKILL'); return new Promise((r) => srv.once('exit', r)); }

// ───── 쿠키 들고 다니는 클라이언트 + 지연시간 기록 ─────
const lat = {}; // 종류 → [ms]
const errs = {}; // 종류 → { 'status 메시지': 횟수 }
const note = (kind, ms) => { (lat[kind] ||= []).push(ms); };
const fail = (kind, why) => { const e = (errs[kind] ||= {}); e[why] = (e[why] || 0) + 1; };
function client() {
  let cookie = '';
  return async function req(method, url, body, headers = {}, kind = null) {
    const h = { 'x-dw': '1', ...headers };
    if (cookie) h.cookie = cookie;
    let payload = body;
    if (body !== undefined && !Buffer.isBuffer(body)) { h['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const t = performance.now();
    const r = await fetch(BASE + url, { method, headers: h, body: payload });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    const raw = Buffer.from(await r.arrayBuffer());
    const ms = performance.now() - t; // 응답을 다 받은 시각 (이 시험 프로그램이 JSON 을 푸는 시간은 빼고)
    const data = ct.includes('json') ? JSON.parse(raw.toString() || 'null') : raw;
    if (kind) { note(kind, ms); if (r.status >= 400) fail(kind, `${r.status} ${data?.error || ''}`.slice(0, 80)); }
    return { status: r.status, data };
  };
}
const fakePhoto = (kb) => {
  const b = crypto.randomBytes(kb * 1024);
  b[0] = 0xff; b[1] = 0xd8; b[b.length - 2] = 0xff; b[b.length - 1] = 0xd9;
  return b;
};

// 폰 보관함처럼: 연결이 끊기거나 서버가 죽어 있으면 될 때까지 다시 보낸다
async function retry(fn, what) {
  for (let i = 0; i < 400; i++) {
    try {
      const r = await fn();
      if (r.status < 500 && r.status !== 0) return r;
    } catch { /* 연결 끊김 — 서버가 다시 켜질 때까지 */ }
    await sleep(150);
  }
  throw new Error('끝내 못 보냄: ' + what);
}

const acked = { photos: new Map(), ops: new Map() }; // 서버가 「받았다」고 답한 것 → 나중에 정말 남아 있는지 확인
let opSeq = 0;

async function main() {
  const t0 = Date.now();
  console.log(`데이터 폴더 ${DATA}`);
  await startServer();
  const master = client();
  await master('POST', '/api/setup', { name: '마스터', email: 'boss@test.kr', password: 'stress1234!' });
  let r = await master('POST', '/api/sites', { name: '부하시험 현장', trade: '주방가구', settle_day: 21 });
  const siteId = r.data.id;
  await master('PUT', `/api/sites/${siteId}/settings`, { lat: 37.5, lng: 127.0, radius_m: 500, seq_order: 'off' });
  r = await master('POST', `/api/sites/${siteId}/units`, { generate: { dongs: '101,102,103,104,105,106,107,108,109,110', floor_from: 1, floor_to: 30, line_from: 1, line_to: 4, type: '84A' } });
  const units = (await master('GET', `/api/sites/${siteId}/units`)).data.units.map((u) => u.id);
  const procs = (await master('GET', `/api/sites/${siteId}/settings`)).data.processes.map((p) => p.id);
  const members = [];
  for (let i = 0; i < WORKERS; i++) members.push({ name: `작업${i}`, phone: `010-7${String(i).padStart(3, '0')}-${String(1000 + i)}`, role: 'worker', process_ids: procs });
  for (let i = 0; i < MANAGERS; i++) members.push({ name: `소장${i}`, phone: `010-8${String(i).padStart(3, '0')}-${String(2000 + i)}`, role: 'manager' });
  await master('POST', `/api/sites/${siteId}/members`, { members });
  const mlist = (await master('GET', `/api/sites/${siteId}/members`)).data.members;
  const login = async (name) => {
    const m = mlist.find((x) => x.name === name);
    const c = client();
    const x = await c('POST', `/api/invite/${m.invite_token}/login`, { pin: m.phone.slice(-4) });
    if (x.status !== 200) throw new Error('로그인 실패 ' + name + ' ' + JSON.stringify(x.data));
    return { c, user_id: m.user_id };
  };
  const W = await Promise.all(Array.from({ length: WORKERS }, (_, i) => login(`작업${i}`)));
  const M = await Promise.all(Array.from({ length: MANAGERS }, (_, i) => login(`소장${i}`)));
  for (const w of [...W, ...M]) await w.c('POST', `/api/sites/${siteId}/ops`, { ops: [{ op_id: `op_ci_${opSeq++}_${Date.now()}`, type: 'checkin', payload: { lat: 37.5, lng: 127.0, accuracy: 10 }, client_time: Date.now() }] });
  console.log(`준비: 세대 ${units.length} · 작업자 ${WORKERS} · 현장소장 ${MANAGERS} (${((Date.now() - t0) / 1000).toFixed(1)}초)`);

  // 사진 3장 + 썸네일 → 완료 한 건 (폰 앱과 같은 순서)
  let photoCount = 0;
  let photoBytes = 0;
  let rejectedSame = 0;
  async function completeOne(w, unitId, procId, kind = '') {
    const ids = [];
    for (let k = 0; k < 3; k++) {
      const buf = fakePhoto(PHOTO_KB - 100 + Math.floor(Math.random() * 200));
      const id = `ph_${crypto.randomBytes(9).toString('hex')}`;
      const h = sha(buf);
      const res = await retry(() => w.c('PUT', `/api/sites/${siteId}/photos/${id}`, buf, { 'content-type': 'image/jpeg', 'x-sha256': h, 'x-taken-at': String(Date.now()) }, 'photo_upload' + kind), id);
      if (res.status !== 200) throw new Error('사진 거절 ' + JSON.stringify(res.data));
      acked.photos.set(id, h);
      photoCount++; photoBytes += buf.length;
      const tb = fakePhoto(30);
      await retry(() => w.c('PUT', `/api/sites/${siteId}/photos/${id}?thumb=1`, tb, { 'content-type': 'image/jpeg' }, 'thumb_upload' + kind), id);
      ids.push(id);
    }
    const op = { op_id: `op_${opSeq++}_${crypto.randomBytes(4).toString('hex')}`, type: 'complete', payload: { unit_id: unitId, process_id: procId, photo_ids: ids }, client_time: Date.now() };
    const res = await retry(() => w.c('POST', `/api/sites/${siteId}/ops`, { ops: [op] }, {}, 'complete_op' + kind), op.op_id);
    const one = res.data.results?.[0];
    if (one?.status === 'ok') acked.ops.set(op.op_id, op);
    else if (one?.status === 'rejected') rejectedSame++;
    else throw new Error('완료 결과 이상 ' + JSON.stringify(res.data));
    return op;
  }

  // ───── 1단계: 동시 부하 ─────
  console.log('\n1단계: 동시 부하');
  const t1 = Date.now();
  let stop = false;
  const readers = M.map(async (m, i) => {
    let n = 0;
    while (!stop) {
      await m.c('GET', `/api/sites/${siteId}/bootstrap`, undefined, {}, 'read_board');
      await m.c('GET', `/api/sites/${siteId}/home`, undefined, {}, 'read_home');
      const q = await m.c('GET', `/api/sites/${siteId}/queue?tab=review`, undefined, {}, 'read_queue');
      await m.c('GET', `/api/sites/${siteId}/stats`, undefined, {}, 'read_stats');
      // 검수 대기를 몇 건씩 확정 (작업자가 올리는 동안 동시에)
      for (const row of (q.data.rows || []).slice(i * 3, i * 3 + 3)) {
        const op = { op_id: `op_cf_${opSeq++}`, type: 'confirm', payload: { unit_id: row.unit_id, process_id: row.process_id, shares: [] }, client_time: Date.now() };
        const x = await m.c('POST', `/api/sites/${siteId}/ops`, { ops: [op] }, {}, 'confirm_op');
        if (x.data.results?.[0]?.status === 'ok') acked.ops.set(op.op_id, op);
      }
      n++;
      await sleep(300);
    }
    return n;
  });
  // 마스터: 부하 중에 백업과 사진 ZIP
  const heavy = (async () => {
    await sleep(4000);
    const b = await master('POST', '/api/admin/backup-now', {}, {}, 'backup_now');
    const z = await master('GET', `/api/sites/${siteId}/album.zip?dong=101`, undefined, {}, 'album_zip');
    return { backup: b.status, zipMB: z.data.length / 1048576 };
  })();
  // 두 사람이 같은 세대·공정을 동시에 올리는 경우 (하나만 받아야 함)
  const clash = await Promise.all([completeOne(W[0], units[units.length - 1], procs[0]), completeOne(W[1], units[units.length - 1], procs[0])]);
  await Promise.all(W.map(async (w, i) => {
    for (let k = 0; k < PER; k++) {
      const unit = units[(i * PER + k) % units.length];
      await completeOne(w, unit, procs[k % procs.length]);
    }
  }));
  stop = true;
  const readRounds = await Promise.all(readers);
  const hv = await heavy;
  const sec1 = (Date.now() - t1) / 1000;
  // 사진이 수천 장 쌓인 뒤 백업 (예전엔 사진을 통째로 복사해 서버가 멈출 수 있었음)
  const bk = await master('POST', '/api/admin/backup-now', {}, {}, 'backup_after_load');
  console.log(`  사진 ${photoCount}장 (${(photoBytes / 1048576).toFixed(0)}MB) · 완료 ${acked.ops.size}건 · ${sec1.toFixed(1)}초 → 초당 사진 ${(photoCount / sec1).toFixed(1)}장`);
  console.log(`  사진 ${photoCount}장 쌓인 뒤 백업: ${bk.status} (${JSON.stringify(bk.data).slice(0, 120)})`);
  console.log(`  현장소장 화면 새로고침 ${readRounds.reduce((a, b) => a + b, 0)}회 · 백업 ${hv.backup} · 101동 사진 ZIP ${hv.zipMB.toFixed(0)}MB`);
  console.log(`  같은 세대·공정 동시 완료 2건 → 받은 것 ${2 - rejectedSame} · 거절 ${rejectedSame} (${clash.length}건 보냄)`);

  // ───── 2단계: 올리는 도중 정전(kill -9) → 다시 켬 → 못 받은 것만 다시 ─────
  console.log('\n2단계: 사진 올리는 도중 서버 강제 종료(정전) → 재시작');
  const before = photoCount;
  const crashRun = Promise.all(W.slice(0, 15).map(async (w, i) => {
    for (let k = 0; k < 12; k++) await completeOne(w, units[(units.length - 1 - i * 12 - k) % units.length], procs[(k + 1) % procs.length], '_crash');
  }));
  await sleep(1500);
  await killServer();
  console.log('  서버 강제 종료 (사진 전송 중)');
  await sleep(1500);
  await startServer();
  console.log('  서버 다시 켬 → 작업자 폰처럼 다시 보내는 중');
  await crashRun;
  console.log(`  재시작 뒤 이어서 받은 사진 ${photoCount - before}장`);

  // ───── 3단계: 검증 ─────
  console.log('\n3단계: 데이터 확인');
  // 같은 요청 다시 보내기 (전파가 끊겨 앱이 또 보내는 경우)
  const evBefore = (await master('GET', '/api/admin/status')).data.events;
  const sample = [...acked.ops.values()].filter((o) => o.type === 'complete').slice(0, 200);
  const repRes = [];
  for (let i = 0; i < sample.length; i += 50) repRes.push(...((await W[0].c('POST', `/api/sites/${siteId}/ops`, { ops: sample.slice(i, i + 50) })).data.results || []));
  const evAfter = (await master('GET', '/api/admin/status')).data.events;
  const repOk = repRes.filter((x) => x.replay).length;
  // 받았다고 한 기록이 모두 있는지 (DB를 직접 읽음)
  const { openDb } = await import(path.join(ROOT, 'server/db.js'));
  // 부하가 끝난 뒤 한가할 때 화면 여는 시간
  for (let i = 0; i < 5; i++) {
    await M[0].c('GET', `/api/sites/${siteId}/bootstrap`, undefined, {}, 'idle_board');
    await M[0].c('GET', `/api/sites/${siteId}/home`, undefined, {}, 'idle_home');
    await M[0].c('GET', `/api/sites/${siteId}/queue?tab=review`, undefined, {}, 'idle_queue');
  }
  const v = (await master('GET', '/api/admin/verify?deep=1')).data;
  await killServer();
  const db = openDb(path.join(DATA, 'dowon.sqlite'));
  const haveOps = new Set(db.all('SELECT op_id FROM events WHERE op_id IS NOT NULL').map((x) => x.op_id));
  const lostOps = [...acked.ops.keys()].filter((id) => !haveOps.has(id));
  const photoRows = new Map(db.all('SELECT id, sha256 FROM photos').map((x) => [x.id, x.sha256]));
  const lostPhotos = [...acked.photos].filter(([id, h]) => photoRows.get(id) !== h);
  const dupEvents = db.get('SELECT COUNT(*) n FROM (SELECT op_id FROM events WHERE op_id IS NOT NULL GROUP BY op_id HAVING COUNT(*)>1)').n;
  const ups = db.get('SELECT SUM(status>=1) done FROM ups u JOIN units n ON n.id=u.unit_id WHERE n.site_id=?', siteId);
  const tmpLeft = fs.readdirSync(path.join(DATA, 'photos', 'tmp')).length;
  db.close();
  const diskMB = Number(String(spawnSync('du', ['-sm', DATA])).split('\t')[0]) || 0;

  const pct = (a, p) => { if (!a?.length) return '-'; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(0); };
  console.log('\n응답 시간 (ms)  건수 · 중간 · 95% · 99% · 최대');
  for (const [k, a] of Object.entries(lat)) console.log(`  ${k.padEnd(20)} ${String(a.length).padStart(6)} · ${pct(a, 0.5).padStart(5)} · ${pct(a, 0.95).padStart(5)} · ${pct(a, 0.99).padStart(5)} · ${Math.max(...a).toFixed(0).padStart(5)}`);
  console.log('\n오류 응답');
  if (!Object.keys(errs).length) console.log('  없음');
  for (const [k, e] of Object.entries(errs)) console.log(`  ${k}: ${JSON.stringify(e)}`);
  const result = {
    peak_rss_mb: Math.round(peakRss), photos: photoCount, photo_mb: Math.round(photoBytes / 1048576), acked_ops: acked.ops.size,
    lost_ops: lostOps.length, lost_or_changed_photos: lostPhotos.length, duplicate_events: dupEvents,
    replay_sent: sample.length, replay_recognized: repOk, events_added_by_replay: evAfter - evBefore,
    chain_events: v.chain?.count, chain_broken: v.chain?.broken, photos_missing: v.photos?.missing, photos_corrupt: v.photos?.corrupt, db_integrity: v.integrity?.ok,
    units_done: ups.done, tmp_files_left: tmpLeft, disk_mb: diskMB,
    server_errors_in_log: serverLog.join('').split('\n').filter((l) => /Error|오류|uncaught/i.test(l) && !/ExperimentalWarning/.test(l)).slice(0, 5),
  };
  console.log('\n결과', JSON.stringify(result, null, 1));
  fs.writeFileSync(path.join(DATA, 'result.json'), JSON.stringify({ result, lat: Object.fromEntries(Object.entries(lat).map(([k, a]) => [k, { n: a.length, p50: pct(a, 0.5), p95: pct(a, 0.95), p99: pct(a, 0.99), max: Math.max(...a).toFixed(0) }])), errs }, null, 1));
  clearInterval(rssTimer);
  const ok = !lostOps.length && !lostPhotos.length && !dupEvents && v.chain?.broken === 0 && repOk === sample.length && !v.photos?.missing && !v.photos?.corrupt && evAfter === evBefore;
  console.log(ok ? '\n✓ 데이터 손실·중복·깨짐 없음' : '\n✗ 문제 있음');
  if (!process.env.KEEP) fs.rmSync(DATA, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
}
import { spawnSync as _ss } from 'node:child_process';
function spawnSync(cmd, args) { return _ss(cmd, args).stdout; }

main().catch(async (e) => { console.error(e); try { srv?.kill('SIGKILL'); } catch { /* 이미 */ } process.exit(1); });
