// 체험판 한 파일 만들기: node scripts/demo/build.mjs <출력.html>
// 1) 데모 현장을 임시 폴더에 만들고  2) DB·사진을 그대로 넣고  3) 진짜 서버·화면 코드를 브라우저용으로 묶는다
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import * as esbuild from 'esbuild';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'demo.html'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sedae-demo-'));
execFileSync('node', [path.join(ROOT, 'scripts/seed-demo.js')], { env: { ...process.env, DATA_DIR: tmp, BASE_URL: 'http://demo' }, stdio: 'ignore' });

// 체험 계정마다 로그인 세션을 미리 만든다
const db = new DatabaseSync(path.join(tmp, 'dowon.sqlite'));
const site = db.prepare('SELECT * FROM sites ORDER BY created_at LIMIT 1').get();
const ROLE = { worker: '작업자', manager: '현장소장', admin: '관리자' };
const people = [
  ...db.prepare("SELECT u.id, u.name, m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.site_id=? AND m.status='active' ORDER BY CASE m.role WHEN 'worker' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, u.name").all(site.id)
    .map((r) => ({ id: r.id, name: r.name, role: ROLE[r.role] || r.role })),
  ...db.prepare('SELECT id, name FROM users WHERE is_master=1').all().map((r) => ({ id: r.id, name: r.name, role: '마스터' })),
];
const personas = people.map((p) => {
  const t = crypto.randomBytes(24).toString('base64url');
  const now = Date.now();
  db.prepare('INSERT INTO sessions(token_hash,user_id,created_at,last_seen,expires_at,user_agent) VALUES(?,?,?,?,?,?)').run(crypto.createHash('sha256').update(t).digest('hex'), p.id, now, now, now + 3650 * 86400000, 'demo');
  return { name: p.name, role: p.role, token: t };
});
const snap = path.join(tmp, 'snap.sqlite');
db.exec(`VACUUM INTO '${snap}'`);
db.close();
const photos = [];
const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== 'tmp') walk(p); } else if (f.name.endsWith('.jpg')) { const siteId = path.relative(path.join(tmp, 'photos'), p).split(path.sep)[0]; const m = /^(.*?)(_t)?\.jpg$/.exec(f.name); photos.push([siteId, m[1], m[2] ? 1 : 0, fs.readFileSync(p).toString('base64')]); } } };
walk(path.join(tmp, 'photos'));
const dbBytes = fs.readFileSync(snap);
const seed = { v: crypto.createHash('sha256').update(dbBytes).digest('hex').slice(0, 12), db: dbBytes.toString('base64'), photos, personas, icon: 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(ROOT, 'public/icons/icon.svg')).toString('base64') };
fs.rmSync(tmp, { recursive: true, force: true });

// 묶기
const alias = {
  'node:sqlite': path.join(HERE, 'shim-sqlite.js'), 'node:fs': path.join(HERE, 'shim-fs.js'), 'node:path': path.join(HERE, 'shim-path.js'),
  'node:url': path.join(HERE, 'shim-url.js'), 'node:crypto': path.join(HERE, 'shim-crypto.js'), express: path.join(HERE, 'shim-express.js'),
  compression: path.join(HERE, 'shim-stub.js'), yazl: path.join(HERE, 'shim-yazl.js'), exceljs: path.join(ROOT, 'node_modules/exceljs/dist/exceljs.min.js'),
  '/vendor/preact.mjs': path.join(ROOT, 'node_modules/preact/dist/preact.module.js'), '/vendor/hooks.mjs': path.join(ROOT, 'node_modules/preact/hooks/dist/hooks.module.js'),
  '/vendor/htm.mjs': path.join(ROOT, 'node_modules/htm/dist/htm.module.js'),
};
const plugin = {
  name: 'demo',
  setup(b) {
    b.onResolve({ filter: /^(node:(sqlite|fs|path|url|crypto)|express|compression|yazl|exceljs|\/vendor\/.*)$/ }, (a) => ({ path: alias[a.path] }));
    b.onResolve({ filter: /^preact$/ }, () => ({ path: alias['/vendor/preact.mjs'] }));
    b.onLoad({ filter: /public[\\/]app[\\/].*\.js$/ }, (a) => {
      let s = fs.readFileSync(a.path, 'utf8');
      s = s.replace(/location\.pathname/g, '__V.pathname').replace(/location\.search/g, '__V.search')
        .replace(/history\.pushState\(null, '', (\w+)\)/g, '__V.push($1)').replace(/history\.replaceState\(null, '', (\w+)\)/g, '__V.replace($1)')
        .replace(/location\.href = /g, '__V.href = ').replace(/'serviceWorker' in navigator/g, 'false');
      return { contents: s, loader: 'js' };
    });
  },
};
const r = await esbuild.build({
  stdin: { contents: `import { boot } from './client-entry.js'; boot(window.__SEED, () => import('../../public/app/main.js'));`, resolveDir: HERE, loader: 'js' },
  bundle: true, format: 'iife', platform: 'browser', target: 'es2020', minify: true, write: false, plugins: [plugin],
  inject: [path.join(HERE, 'inject.js')], define: { global: 'globalThis', 'import.meta.url': '"file:///srv/server/app.js"' },
  logLevel: 'warning', legalComments: 'none',
});
const js = r.outputFiles[0].text;
const css = fs.readFileSync(path.join(ROOT, 'public/app/styles.css'), 'utf8');
const shell = fs.readFileSync(path.join(HERE, 'shell.html'), 'utf8');
const esc = (s) => s.replace(/<\/script/gi, '<\\/script');
const html = shell
  .replace('/*APP_CSS*/', () => css)
  .replace('/*SEED*/', () => esc(`window.__SEED=${JSON.stringify(seed)};`))
  .replace('/*BUNDLE*/', () => esc(js));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html);
console.log(`체험판: ${OUT}  ${(html.length / 1048576).toFixed(1)}MB  계정 ${personas.map((p) => p.name + '(' + p.role + ')').join(', ')}  사진 ${photos.length}장`);
