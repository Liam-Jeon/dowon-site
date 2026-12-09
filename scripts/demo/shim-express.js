// 체험판 전용: express 의 쓰는 부분만 흉내 낸 라우터. dispatch(req) → { status, headers, body }
import { Buffer } from 'buffer';
import fs from './shim-fs.js';

function compile(p) {
  if (p instanceof RegExp) return { re: p, keys: [] };
  const keys = [];
  const src = p.split('/').map((s) => (s.startsWith(':') ? (keys.push(s.slice(1)), '([^/]+)') : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/');
  return { re: new RegExp(`^${src}/?$`), keys };
}

export default function express() {
  const stack = []; // { method, prefix|route, fns }
  const app = {
    disable() {}, set() {},
    use(...a) {
      const prefix = typeof a[0] === 'string' ? a.shift() : null;
      for (const fn of a.flat()) stack.push({ method: null, prefix, fn });
    },
    async dispatch(req) {
      const res = makeRes();
      req.query = Object.fromEntries(new URLSearchParams(req.search || ''));
      req.ip = '127.0.0.1'; req.secure = true;
      req.get = (h) => req.headers[h.toLowerCase()];
      let i = 0;
      await new Promise((done) => {
        res._done = done;
        const next = (err) => {
          if (res._ended) return;
          while (i < stack.length) {
            const L = stack[i++];
            if (L.method && L.method !== req.method && !(L.method === 'GET' && req.method === 'HEAD')) continue;
            let params = {};
            if (L.route) {
              const m = L.route.re.exec(req.path);
              if (!m) continue;
              L.route.keys.forEach((k, j) => { params[k] = decodeURIComponent(m[j + 1]); });
            } else if (L.prefix && !(req.path === L.prefix || req.path.startsWith(L.prefix + '/'))) continue;
            req.params = params;
            const isErr = L.fn.length === 4;
            if (err ? !isErr : isErr) continue;
            try {
              const r = err ? L.fn(err, req, res, next) : L.fn(req, res, next);
              if (r && typeof r.catch === 'function') r.catch(next);
            } catch (e) { next(e); }
            return;
          }
          if (err) { console.error(err); res.status(500).json({ error: String(err.message || err) }); } else res.status(404).json({ error: '없는 주소입니다.' });
        };
        next();
      });
      return res._out();
    },
  };
  for (const m of ['get', 'post', 'put', 'delete', 'patch']) {
    app[m] = (p, ...fns) => {
      const route = compile(p);
      const chain = fns.flat();
      // 경로 하나에 여러 처리기: 차례로
      stack.push({ method: m.toUpperCase(), route, fn: (req, res, next) => {
        let k = 0;
        const step = (err) => {
          if (err) return next(err);
          const f = chain[k++];
          if (!f) return next();
          try { const r = f(req, res, step); if (r && typeof r.catch === 'function') r.catch(next); } catch (e) { next(e); }
        };
        step();
      } });
    };
  }
  return app;
}

function makeRes() {
  const headers = {};
  const res = {
    statusCode: 200, headersSent: false, _ended: false, _body: null,
    setHeader(k, v) { headers[k.toLowerCase()] = v; return res; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    removeHeader(k) { delete headers[k.toLowerCase()]; },
    status(c) { res.statusCode = c; return res; },
    type(t) { headers['content-type'] = t; return res; },
    json(o) { headers['content-type'] = 'application/json; charset=utf-8'; return res.end(JSON.stringify(o)); },
    send(b) { if (typeof b === 'object' && !(b instanceof Uint8Array)) return res.json(b); return res.end(b); },
    sendFile(p, opts, cb) {
      if (typeof opts === 'function') { cb = opts; }
      try { const b = fs.readFileSync(p); if (!headers['content-type']) headers['content-type'] = p.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream'; res.end(b); cb?.(); } catch (e) { if (cb) cb(e); else res.status(404).end(); }
    },
    write(b) { (res._chunks ||= []).push(Buffer.from(b)); return true; },
    on() { return res; }, once() { return res; }, emit() {},
    end(b) {
      if (res._ended) return res;
      if (res._chunks) { if (b) res._chunks.push(Buffer.from(b)); b = Buffer.concat(res._chunks); }
      res._body = b ?? null; res._ended = true; res.headersSent = true; res._done?.();
      return res;
    },
    _out: () => ({ status: res.statusCode, headers, body: res._body }),
  };
  return res;
}

// 본문 파서: fetch 쪽에서 이미 bodyBytes 를 넣어 준다
express.json = () => (req, res, next) => {
  if (req._parsed) return next();
  req._parsed = true;
  const ct = req.headers['content-type'] || '';
  if (!ct.includes('json') || !req.bodyBytes?.length) { req.body = req.body || {}; return next(); }
  try { req.body = JSON.parse(Buffer.from(req.bodyBytes).toString('utf8')); next(); } catch { next(Object.assign(new Error('bad json'), { type: 'entity.parse.failed' })); }
};
express.raw = () => (req, res, next) => { if (!req._parsed) { req._parsed = true; req.body = Buffer.from(req.bodyBytes || []); } next(); };
express.static = () => (req, res, next) => next();
