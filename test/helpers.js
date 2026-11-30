// 테스트 도우미: 임시 폴더에 서버를 띄우고 쿠키를 들고 다니는 클라이언트
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { openDb } from '../server/db.js';
import { PhotoStore } from '../server/storage.js';
import { Backup } from '../server/backup.js';
import { createApp } from '../server/app.js';

export async function startServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dowon-test-'));
  const dbFile = path.join(dir, 'dowon.sqlite');
  const db = openDb(dbFile);
  const store = new PhotoStore(path.join(dir, 'photos'));
  const backup = new Backup({ db, dataDir: dir, photoRoot: path.join(dir, 'photos'), log: { log() {}, error: console.error } });
  const app = createApp({ db, store, backup, config: { dbFile } });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base, db, dir, store, backup,
    close: () => new Promise((r) => server.close(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); r(); })),
  };
}

export function client(base) {
  let cookie = '';
  async function req(method, url, body, headers = {}) {
    const h = { 'x-dw': '1', ...headers };
    if (cookie) h.cookie = cookie;
    let payload = body;
    if (body !== undefined && !Buffer.isBuffer(body) && typeof body !== 'string') {
      h['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const r = await fetch(base + url, { method, headers: h, body: payload });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer());
    return { status: r.status, data, headers: r.headers };
  }
  return {
    get: (u, h) => req('GET', u, undefined, h),
    post: (u, b, h) => req('POST', u, b, h),
    put: (u, b, h) => req('PUT', u, b, h),
    del: (u, h) => req('DELETE', u, undefined, h),
    get cookie() { return cookie; },
  };
}

// 진짜 JPEG 처럼 보이는 작은 바이트 (내용마다 다르게)
export function fakeJpeg(seed = 'x') {
  const body = crypto.createHash('sha256').update(seed).digest();
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, body), Buffer.from([0xff, 0xd9])]);
}

export function sha(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

let opSeq = 0;
export function opId() {
  return `op_test_${Date.now()}_${opSeq++}`;
}
