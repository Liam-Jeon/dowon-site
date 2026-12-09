// 서비스 워커: 앱 화면 파일을 폰에 보관해 전파 없이도 열리게 한다.
// 기록·사진 자체는 IndexedDB 보관함에 있고, 여기서는 건드리지 않는다.
const VERSION = '__VERSION__';
const SHELL = `dowon-shell-${VERSION}`;
const PHOTOS = 'dowon-photos-v1';
const FILES = [
  '/', '/app/styles.css', '/app/main.js', '/app/ui.js', '/app/session.js',
  '/app/lib/api.js', '/app/lib/idb.js', '/app/lib/sync.js', '/app/lib/store.js', '/app/lib/photo.js', '/app/lib/sha256.js',
  '/app/components/grid.js', '/app/components/alloc.js', '/app/components/camera.js', '/app/components/wotrack.js', '/app/components/members.js',
  '/app/pages/auth.js', '/app/pages/home.js', '/app/pages/board.js', '/app/pages/unit.js', '/app/pages/workorder.js', '/app/pages/misc.js', '/app/pages/web.js',
  '/vendor/preact.mjs', '/vendor/hooks.mjs', '/vendor/htm.mjs',
  '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('dowon-shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function trimPhotos() {
  const c = await caches.open(PHOTOS);
  const keys = await c.keys();
  if (keys.length > 600) for (const k of keys.slice(0, keys.length - 500)) await c.delete(k);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // 사진: 한 번 받은 것은 폰에 보관 (내용이 바뀌지 않음)
  if (/^\/api\/sites\/[^/]+\/photos\/[^/]+$/.test(url.pathname) && !url.searchParams.has('download')) {
    e.respondWith((async () => {
      const c = await caches.open(PHOTOS);
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) { c.put(req, res.clone()); trimPhotos(); }
      return res;
    })());
    return;
  }
  if (url.pathname.startsWith('/api/')) return; // 자료는 앱이 직접 보관함에서 처리

  // 화면 이동: 네트워크 먼저, 안 되면 보관한 앱
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(async () => (await caches.match('/', { cacheName: SHELL })) || Response.error()));
    return;
  }
  // 앱 파일: 새 버전을 먼저 받고(3초 안), 전파가 약하거나 없으면 보관본 → 업데이트가 바로 보이고 오프라인도 됨
  e.respondWith((async () => {
    const c = await caches.open(SHELL);
    const net = fetch(req, { cache: 'no-cache' }).then((res) => { if (res.ok) c.put(req, res.clone()); return res; });
    const timeout = new Promise((r) => setTimeout(() => r(null), 3000));
    try {
      const first = await Promise.race([net, timeout]);
      if (first && first.ok) return first;
    } catch { /* 전파 없음 */ }
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try { return await net; } catch { return Response.error(); }
  })());
});
