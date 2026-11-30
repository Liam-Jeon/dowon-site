// 서버 요청
import { cacheGet, cacheSet } from './idb.js';

export class ApiError extends Error {
  constructor(status, message, code, data) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export const isNetErr = (e) => !(e instanceof ApiError) || e.status === 0 || e.status >= 502;

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

export async function api(method, url, body, { timeout = 20000, raw = false, headers = {} } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  const h = { 'x-dw': '1', ...headers };
  let payload = body;
  if (body !== undefined && !(body instanceof Blob) && !(body instanceof ArrayBuffer)) {
    h['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let r;
  try {
    r = await fetch(url, { method, headers: h, body: payload, signal: ctl.signal, credentials: 'same-origin', cache: 'no-store' });
  } catch (e) {
    throw new ApiError(0, ctl.signal.aborted ? '응답이 늦습니다. 전파 상태를 확인해 주세요.' : '서버에 연결할 수 없습니다. 전파 상태를 확인해 주세요.', 'offline');
  } finally {
    clearTimeout(t);
  }
  if (raw && r.ok) return r;
  let data = null;
  const ct = r.headers.get('content-type') || '';
  if (ct.includes('json')) {
    try { data = await r.json(); } catch { data = null; }
  }
  if (!r.ok) {
    if (r.status === 401 && data?.code === 'login') onUnauthorized();
    throw new ApiError(r.status, data?.error || `요청이 실패했습니다 (${r.status})`, data?.code, data);
  }
  return data;
}

export const GET = (u, o) => api('GET', u, undefined, o);
export const POST = (u, b, o) => api('POST', u, b ?? {}, o);
export const PUT = (u, b, o) => api('PUT', u, b ?? {}, o);

// 네트워크 우선, 실패하면 폰에 보관한 마지막 자료
export async function cachedGet(key, url, { timeout = 10000 } = {}) {
  try {
    const data = await GET(url, { timeout });
    cacheSet(key, data).catch(() => {});
    return { data, fromCache: false, at: Date.now() };
  } catch (e) {
    if (!isNetErr(e)) throw e;
    const c = await cacheGet(key).catch(() => null);
    if (c) return { data: c.v, fromCache: true, at: c.at };
    throw e;
  }
}

// 브라우저가 직접 받게 한다 (큰 ZIP 도 메모리에 올리지 않고 바로 디스크로, 파일 이름은 서버가 정함)
export async function download(url) {
  if (!navigator.onLine) throw new ApiError(0, '전파가 없어 내려받을 수 없습니다.', 'offline');
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 1000);
}
