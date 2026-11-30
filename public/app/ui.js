// 공용 화면 부품
import { h, render } from '/vendor/preact.mjs';
import { useState, useEffect, useRef, useCallback } from '/vendor/hooks.mjs';
import htm from '/vendor/htm.mjs';
import * as idb from './lib/idb.js';
import { subscribe as syncSubscribe } from './lib/sync.js';

export const html = htm.bind(h);
export { h, render, useState, useEffect, useRef, useCallback };

// ───────── 라우터 ─────────
const routeSubs = new Set();
export function navigate(to, { replace = false } = {}) {
  if (to === location.pathname + location.search) return;
  if (replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  routeSubs.forEach((f) => f());
  window.scrollTo(0, 0);
}
window.addEventListener('popstate', () => routeSubs.forEach((f) => f()));
export function useRoute() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((x) => x + 1);
    routeSubs.add(f);
    return () => routeSubs.delete(f);
  }, []);
  return location.pathname;
}
export function match(pattern, path) {
  const pp = pattern.split('/');
  const xp = path.split('/');
  if (pp.length !== xp.length) return null;
  const params = {};
  for (let i = 0; i < pp.length; i++) {
    if (pp[i].startsWith(':')) params[pp[i].slice(1)] = decodeURIComponent(xp[i]);
    else if (pp[i] !== xp[i]) return null;
  }
  return params;
}
export const qs = () => Object.fromEntries(new URLSearchParams(location.search));

export function Link({ to, children, class: cls, ...rest }) {
  return html`<a href=${to} class=${cls} onClick=${(e) => { if (e.metaKey || e.ctrlKey || e.button) return; e.preventDefault(); navigate(to); }} ...${rest}>${children}</a>`;
}

// ───────── 토스트 ─────────
const toastSubs = new Set();
export function toast(msg, kind = 'info', ms = 3200) {
  toastSubs.forEach((f) => f({ msg, kind, id: Math.random(), ms }));
}
export function Toasts() {
  const [list, setList] = useState([]);
  useEffect(() => {
    const f = (t) => {
      setList((l) => [...l.slice(-2), t]);
      setTimeout(() => setList((l) => l.filter((x) => x.id !== t.id)), t.ms);
    };
    toastSubs.add(f);
    return () => toastSubs.delete(f);
  }, []);
  return html`<div class="toasts" role="status" aria-live="polite">${list.map((t) => html`<div class=${'toast ' + t.kind} key=${t.id}>${t.msg}</div>`)}</div>`;
}

// ───────── 대화상자 ─────────
const sheetSubs = new Set();
let sheetSeq = 0;
// 하단 시트(폰) / 가운데 창(웹)을 띄우고 결과를 기다린다
export function openSheet(render) {
  return new Promise((resolve) => {
    const id = ++sheetSeq;
    sheetSubs.forEach((f) => f({ type: 'open', id, render, resolve }));
  });
}
export function Sheets() {
  const [stack, setStack] = useState([]);
  useEffect(() => {
    const f = (ev) => {
      if (ev.type === 'open') setStack((s) => [...s, ev]);
    };
    sheetSubs.add(f);
    return () => sheetSubs.delete(f);
  }, []);
  useEffect(() => {
    document.body.classList.toggle('sheet-open', stack.length > 0);
  }, [stack.length]);
  const close = (id, val) => {
    setStack((s) => {
      const it = s.find((x) => x.id === id);
      if (it) it.resolve(val);
      return s.filter((x) => x.id !== id);
    });
  };
  return html`${stack.map((s) => html`
    <div class="sheet-back" key=${s.id} onClick=${(e) => { if (e.target === e.currentTarget) close(s.id, undefined); }}>
      <div class="sheet" role="dialog" aria-modal="true">${s.render((v) => close(s.id, v))}</div>
    </div>`)}`;
}

export function confirmSheet({ title, body, ok = '확인', cancel = '돌아가기', danger = false }) {
  return openSheet((close) => html`
    <h3>${title}</h3>
    ${body ? html`<div class="muted pre">${body}</div>` : null}
    <div class="sheet-actions">
      <button class=${'btn big ' + (danger ? 'danger' : 'primary')} onClick=${() => close(true)}>${ok}</button>
      <button class="btn big ghost" onClick=${() => close(false)}>${cancel}</button>
    </div>`);
}

export function promptSheet({ title, label, placeholder = '', ok = '확인', required = true, value = '', multiline = false, extra = null }) {
  return openSheet((close) => html`<${PromptBody} ...${{ title, label, placeholder, ok, required, value, multiline, extra, close }} />`);
}
function PromptBody({ title, label, placeholder, ok, required, value, multiline, extra, close }) {
  const [v, setV] = useState(value);
  const ref = useRef();
  useEffect(() => { setTimeout(() => ref.current?.focus(), 50); }, []);
  const submit = () => {
    if (required && !v.trim()) { toast('내용을 적어 주세요.', 'warn'); return; }
    close(v.trim());
  };
  return html`
    <h3>${title}</h3>
    ${extra}
    <label class="field"><span>${label}</span>
      ${multiline
    ? html`<textarea ref=${ref} rows="3" placeholder=${placeholder} value=${v} onInput=${(e) => setV(e.target.value)} />`
    : html`<input ref=${ref} placeholder=${placeholder} value=${v} onInput=${(e) => setV(e.target.value)} onKeyDown=${(e) => e.key === 'Enter' && submit()} />`}
    </label>
    <div class="sheet-actions">
      <button class="btn big primary" onClick=${submit}>${ok}</button>
      <button class="btn big ghost" onClick=${() => close(undefined)}>돌아가기</button>
    </div>`;
}

// ───────── 사진 보기 ─────────
const urlCache = new Map();
async function localPhotoUrl(id, thumb) {
  const k = `${id}|${thumb ? 't' : 'm'}`;
  if (urlCache.has(k)) return urlCache.get(k);
  const p = await idb.get('photos', id).catch(() => null);
  if (!p) return null;
  const raw = thumb ? (p.thumb || p.blob) : p.blob;
  const b = raw instanceof Blob ? raw : new Blob([raw], { type: 'image/jpeg' });
  const u = URL.createObjectURL(b);
  urlCache.set(k, u);
  return u;
}
export function photoUrl(siteId, id, thumb = true) {
  return `/api/sites/${siteId}/photos/${id}${thumb ? '?thumb=1' : ''}`;
}
export function Photo({ siteId, id, thumb = true, onClick, warn, label }) {
  const [src, setSrc] = useState(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let live = true;
    localPhotoUrl(id, thumb).then((u) => { if (live) setSrc(u || photoUrl(siteId, id, thumb)); });
    return () => { live = false; };
  }, [id, thumb]);
  return html`<button type="button" class="photo" onClick=${onClick} aria-label="사진 크게 보기">
    ${src && !err ? html`<img src=${src} loading="lazy" alt="" onError=${() => setErr(true)} />` : html`<span class="photo-ph">${err ? '사진 받는 중' : ''}</span>`}
    ${warn?.length ? html`<span class="photo-warn">${warn.join(' · ')}</span>` : null}
    ${label ? html`<span class="photo-label">${label}</span>` : null}
  </button>`;
}
export function openLightbox(siteId, ids, index = 0, captions = []) {
  return openSheet((close) => html`<${Lightbox} siteId=${siteId} ids=${ids} index=${index} captions=${captions} close=${close} />`);
}
function Lightbox({ siteId, ids, index, captions, close }) {
  const [i, setI] = useState(index);
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let live = true;
    setSrc(null);
    localPhotoUrl(ids[i], false).then((u) => { if (live) setSrc(u || photoUrl(siteId, ids[i], false)); });
    return () => { live = false; };
  }, [i]);
  return html`<div class="lightbox">
    <div class="lb-img">${src ? html`<img src=${src} alt="" />` : html`<div class="spinner" />`}</div>
    ${captions[i] ? html`<div class="lb-cap">${captions[i]}</div>` : null}
    <div class="lb-bar">
      <button class="btn" disabled=${i === 0} onClick=${() => setI(i - 1)}>이전</button>
      <span>${i + 1} / ${ids.length}</span>
      <button class="btn" disabled=${i >= ids.length - 1} onClick=${() => setI(i + 1)}>다음</button>
      <a class="btn" href=${`${photoUrl(siteId, ids[i], false)}?download=1`} download>원본</a>
      <button class="btn primary" onClick=${() => close()}>닫기</button>
    </div>
  </div>`;
}

// ───────── 상태 표시 ─────────
export const STATUS = [
  { t: '미시공', icon: '○', cls: 's0' },
  { t: '완료', icon: '◎', cls: 's1' },
  { t: '확정', icon: '●', cls: 's2' },
];
export function StatusText({ status, na }) {
  if (na) return html`<span class="st na">해당 없음</span>`;
  const s = STATUS[status] || STATUS[0];
  return html`<span class=${'st ' + s.cls}>${s.icon} ${s.t}${status === 1 ? ' (검수 대기)' : ''}</span>`;
}

export function fmtTime(ms) {
  if (!ms) return '';
  const d = new Date(ms + 9 * 3600000).toISOString();
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const day = d.slice(0, 10);
  const t = d.slice(11, 16);
  if (day === today) return `오늘 ${t}`;
  return `${+day.slice(5, 7)}/${+day.slice(8, 10)} ${t}`;
}
export function fmtDate(s) {
  if (!s) return '';
  return `${+s.slice(5, 7)}/${+s.slice(8, 10)}`;
}
// 며칠 지났는지 (한국 날짜 기준): 0 → 오늘
export function daysSince(ms) {
  if (!ms) return null;
  const day = (t) => Math.floor((t + 9 * 3600000) / 86400000);
  return Math.max(0, day(Date.now()) - day(ms));
}
export const ago = (ms, suffix = '지남') => { const n = daysSince(ms); return n === null ? '' : n === 0 ? '오늘' : `${n}일 ${suffix}`; };
export const dplus = (ms) => { const n = daysSince(ms); return n === null ? '' : n === 0 ? '오늘' : `D+${n}`; };
export const ROLE_LABEL = { worker: '작업자', manager: '현장소장', admin: '관리자', master: '마스터' };
export const won = (n) => (n === null || n === undefined ? '-' : `${Math.round(n).toLocaleString('ko-KR')}원`);
export const num1 = (n) => (n === null || n === undefined ? '-' : (Math.round(n * 10) / 10).toLocaleString('ko-KR', { maximumFractionDigits: 1 }));
export const pct = (x) => `${(Math.round(x * 1000) / 10).toFixed(1)}%`;

// ───────── 공통 틀 ─────────
export function Loading({ text = '불러오는 중' }) {
  return html`<div class="loading"><div class="spinner" /><span>${text}</span></div>`;
}
export function ErrorBox({ error, retry }) {
  return html`<div class="card error-box"><b>불러오지 못했습니다</b><div class="muted">${error?.message || String(error)}</div>${retry ? html`<button class="btn" onClick=${retry}>다시 시도</button>` : null}</div>`;
}
export function Empty({ children }) {
  return html`<div class="empty">${children}</div>`;
}
export function CacheNote({ res }) {
  if (!res?.fromCache) return null;
  return html`<div class="cache-note">전파 없음 · ${fmtTime(res.at)}에 받은 자료를 보여 줍니다</div>`;
}

// 비동기 자료 불러오기
export function useAsync(fn, deps = []) {
  const [st, setSt] = useState({ loading: true, data: null, error: null });
  const seq = useRef(0);
  const run = useCallback(async (quiet = false) => {
    const my = ++seq.current;
    if (!quiet) setSt((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fn();
      if (my === seq.current) setSt({ loading: false, data, error: null });
    } catch (error) {
      if (my === seq.current) setSt((s) => ({ loading: false, data: s.data, error }));
    }
  }, deps);
  useEffect(() => { run(); }, [run]);
  return { ...st, reload: run };
}

// 화면이 보이는 동안 주기적으로
export function useInterval(fn, ms) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') ref.current(); }, ms);
    return () => clearInterval(t);
  }, [ms]);
}

export function useSync() {
  const [s, set] = useState(null);
  useEffect(() => syncSubscribe(set), []);
  return s || { pending: 0 };
}

export function SyncBar({ siteId }) {
  const s = useSync();
  if (!s.pending && !s.rejected && s.online !== false) return null;
  let text = '';
  let cls = 'syncbar';
  if (s.rejected) { text = `반영 안 된 기록 ${s.rejected}건 · 눌러서 확인`; cls += ' bad'; } else if (s.pending) {
    text = s.sending ? `보내는 중 ${s.pending}건` : s.online === false ? `전파 없음 · 폰에 보관 ${s.pending}건 (전파가 되면 자동으로 보냅니다)` : `보낼 기록 ${s.pending}건 · 곧 다시 보냅니다`;
    cls += ' wait';
  } else if (s.online === false) { text = '전파 없음 · 받아 둔 자료로 작업할 수 있습니다'; cls += ' wait'; }
  return html`<${Link} to=${`/s/${siteId}/sync`} class=${cls}>${text}</${Link}>`;
}

export function Header({ title, sub, back, right }) {
  return html`<header class="top">
    ${back ? html`<${Link} to=${back.to} class="back">← ${back.label}</${Link}>` : null}
    <div class="top-row">
      <div><h1>${title}</h1>${sub ? html`<div class="sub">${sub}</div>` : null}</div>
      ${right}
    </div>
  </header>`;
}

export function Tabs({ items, value, onChange, small }) {
  return html`<div class=${'tabs' + (small ? ' small' : '')} role="tablist">${items.map((it) => html`
    <button role="tab" aria-selected=${value === it.value} class=${value === it.value ? 'on' : ''} onClick=${() => onChange(it.value)}>
      ${it.label}${it.sub ? html`<small>${it.sub}</small>` : null}${it.count !== undefined ? html` <b class="cnt">${it.count}</b>` : null}
    </button>`)}</div>`;
}

export function copyText(t) {
  const done = () => toast('복사했습니다.', 'ok');
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(t).then(done, () => fallbackCopy(t, done));
  return fallbackCopy(t, done);
}
function fallbackCopy(t, done) {
  const ta = document.createElement('textarea');
  ta.value = t;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); done(); } catch { toast('복사하지 못했습니다. 길게 눌러 복사해 주세요.', 'warn'); }
  ta.remove();
}

export function isDesktop() {
  return window.matchMedia('(min-width: 900px)').matches;
}

// 버튼 연타 방지
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (fn) => {
    if (busy) return;
    setBusy(true);
    try { return await fn(); } catch (e) { toast(e.message || String(e), 'bad', 5000); } finally { setBusy(false); }
  };
  return [busy, run];
}

// 받침에 맞는 조사 (양중이 / 설치가, 설치를 / 양중을)
export function josa(w, a, b) {
  const c = String(w || '').charCodeAt(String(w || '').length - 1);
  const has = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 !== 0 : false;
  return `${w}${has ? a : b}`;
}

// ── 아래 탭 (폰): 자주 가는 화면 4~5개 ──
const ICON = {
  home: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /></svg>`,
  board: html`<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7.5" height="7.5" rx="2" /><rect x="13.5" y="3" width="7.5" height="7.5" rx="2" /><rect x="3" y="13.5" width="7.5" height="7.5" rx="2" /><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" /></svg>`,
  list: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13" /><circle cx="3.5" cy="6" r="1" /><circle cx="3.5" cy="12" r="1" /><circle cx="3.5" cy="18" r="1" /></svg>`,
  check: html`<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" /><path d="m8 12.5 2.8 2.8L16.5 9" /></svg>`,
  chart: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>`,
  user: html`<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>`,
};
export function TabBar({ siteId, role, active, badge = {} }) {
  const items = role === 'manager'
    ? [['home', '홈', `/s/${siteId}`, 'home'], ['board', '현황판', `/s/${siteId}/board`, 'board'], ['queue', '처리', `/s/${siteId}/queue/review`, 'check'], ['stats', '현황', `/s/${siteId}/stats`, 'chart'], ['account', '내 정보', '/account', 'user']]
    : [['home', '홈', `/s/${siteId}`, 'home'], ['board', '현황판', `/s/${siteId}/board`, 'board'], ['records', '내 기록', `/s/${siteId}/records`, 'list'], ['account', '내 정보', '/account', 'user']];
  return html`<div class="tabbar"><nav aria-label="아래 메뉴">${items.map(([k, t, to, ic]) => html`<${Link} class=${active === k ? 'on' : ''} to=${to} aria-current=${active === k ? 'page' : null}>${ICON[ic]}<span>${t}</span>${badge[k] ? html`<span class="dot">${badge[k]}</span>` : null}</${Link}>`)}</nav></div>`;
}
