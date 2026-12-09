// 체험판 화면 쪽: 가상 주소창 + fetch 를 브라우저 안 서버로 연결 + 체험 계정 바꾸기
import { startServer } from './server-entry.js';

// 가상 주소 (진짜 주소는 체험판 페이지 주소라 바꾸지 않는다)
const V = {
  pathname: '/', search: '', back: [],
  set(to) { const u = new URL(to, 'http://x'); V.pathname = u.pathname; V.search = u.search; },
  push(to) { V.back.push(V.pathname + V.search); V.set(to); },
  replace(to) { V.set(to); },
  set href(to) { V.push(to); dispatchEvent(new PopStateEvent('popstate')); },
};
globalThis.__V = V;
const realBack = history.back.bind(history);
history.back = () => { const p = V.back.pop(); if (p) { V.set(p); dispatchEvent(new PopStateEvent('popstate')); } else realBack(); };

// 폰 / PC 화면 보기
let view = 'phone';
try { view = localStorage.getItem('sc-view') || 'phone'; } catch { /* 없음 */ }
const realMM = matchMedia.bind(window);
window.matchMedia = (q) => (q.includes('min-width: 900px') ? { matches: view === 'pc', media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : realMM(q));

let jar = '';
try { jar = localStorage.getItem('sc-jar') || ''; } catch { /* 없음 */ }
const setJar = (v) => { jar = v; try { localStorage.setItem('sc-jar', v); } catch { /* 없음 */ } };

export async function boot(seed, startApp) {
  const server = await startServer(seed);
  const realFetch = fetch.bind(window);
  const call = async (input, init) => {
    const req = new Request(input instanceof Request ? input : new URL(input, location.origin).href, init);
    const u = new URL(req.url);
    const headers = {};
    req.headers.forEach((v, k) => { headers[k] = v; });
    if (jar) headers.cookie = jar;
    const bodyBytes = req.method === 'GET' || req.method === 'HEAD' ? null : new Uint8Array(await req.arrayBuffer());
    await new Promise((r) => setTimeout(r, 30)); // 실제처럼 잠깐 기다림
    const out = await server.handle({ method: req.method, path: u.pathname, search: u.search, headers, bodyBytes });
    const sc = out.headers['set-cookie'];
    if (sc) { const m = /dw_sid=([^;]*)/.exec(sc); if (m) setJar(m[1] ? `dw_sid=${m[1]}` : ''); }
    const h = new Headers(); for (const [k, v] of Object.entries(out.headers)) if (k !== 'set-cookie') h.set(k, String(v));
    return new Response([204, 304].includes(out.status) ? null : out.body, { status: out.status, headers: h });
  };
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    const u = new URL(url, location.origin);
    if (u.origin === location.origin && u.pathname.startsWith('/api/')) return call(input, init);
    return realFetch(input, init);
  };
  window.__demoFetch = call;

  // 서버 사진 <img src="/api/..."> 를 브라우저 안 서버에서 받아 보여 준다
  const blobs = new Map();
  const fix = (img) => {
    const src = img.getAttribute('src');
    if (!src || !src.startsWith('/api/')) return;
    img.dataset.api = src;
    img.removeAttribute('src');
    (blobs.get(src) || blobs.set(src, call(src).then((r) => (r.ok ? r.blob() : null)).then((b) => (b ? URL.createObjectURL(b) : null))).get(src))
      .then((u) => { if (u && img.dataset.api === src) img.src = u; });
  };
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'attributes') fix(m.target);
      else m.addedNodes.forEach((n) => { if (n.nodeType !== 1) return; if (n.tagName === 'IMG') fix(n); n.querySelectorAll?.('img').forEach(fix); });
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
  // 내려받기 링크는 체험판에서 막혀 있어 안내만
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="/api/"]');
    if (a) { e.preventDefault(); note('엑셀·ZIP 내려받기는 실제 서버에서만 됩니다.'); }
  }, true);

  if (!jar) setJar(`dw_sid=${seed.personas[0].token}`);
  bar(seed, server);
  document.body.dataset.view = view;
  startApp();
}

function note(t) {
  const n = document.getElementById('demo-note');
  n.textContent = t; n.hidden = false;
  clearTimeout(note.t); note.t = setTimeout(() => { n.hidden = true; }, 3500);
}

function bar(seed, server) {
  const el = document.getElementById('demo-bar');
  const cur = () => seed.personas.find((p) => jar.includes(p.token))?.token;
  const draw = () => {
    el.innerHTML = `<div class="db-in"><b class="db-t"><img src="${seed.icon}" alt=""> 체험판</b>
      <div class="db-who" role="group" aria-label="누구로 보기">${seed.personas.map((p) => `<button type="button" data-t="${p.token}" aria-pressed="${cur() === p.token}">${p.name}<small>${p.role}</small></button>`).join('')}</div>
      <div class="db-view" role="group" aria-label="화면 크기"><button type="button" data-v="phone" aria-pressed="${view === 'phone'}">폰</button><button type="button" data-v="pc" aria-pressed="${view === 'pc'}">PC</button></div>
      <button type="button" class="db-reset">처음 상태로</button></div>`;
  };
  draw();
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.t) {
      setJar(`dw_sid=${b.dataset.t}`);
      await wipeClient();
      location.reload();
    } else if (b.dataset.v) {
      view = b.dataset.v;
      try { localStorage.setItem('sc-view', view); } catch { /* 없음 */ }
      location.reload();
    } else if (b.classList.contains('db-reset')) {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '한 번 더 누르면 지움'; setTimeout(() => { b.dataset.sure = ''; b.textContent = '처음 상태로'; }, 3000); return; }
      await server.reset(); await wipeClient(); setJar('');
      location.reload();
    }
  });
}

async function wipeClient() {
  await new Promise((ok) => { const r = indexedDB.deleteDatabase('dowon'); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
}
