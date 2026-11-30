// 확정 배분 편집 (사람별 m²)
import { html, useState, num1 } from '../ui.js';

export const r1 = (x) => Math.round(x * 10) / 10;

// qty 를 n 명이 0.1 단위로 똑같이 나눈다 (남는 0.1 은 앞사람부터)
export function splitEqual(qty, n) {
  if (!n) return [];
  const tenths = Math.round(qty * 10);
  const base = Math.floor(tenths / n);
  let rest = tenths - base * n;
  return Array.from({ length: n }, () => (base + (rest-- > 0 ? 1 : 0)) / 10);
}

// 세대수 기준: 1세대를 사람 수로 0.01 단위 균등 분배
export const isUnitBasis = (item) => item.unit === '세대';
export function splitUnit(n) {
  if (!n) return [];
  const base = Math.floor(100 / n);
  let rest = 100 - base * n;
  return Array.from({ length: n }, () => (base + (rest-- > 0 ? 1 : 0)) / 100);
}

export function defaultShares(item) {
  const people = [{ user_id: item.completed_by, name: item.completed_by_name || '완료자' }, ...(item.coworkers || [])].filter((p) => p.user_id);
  if (isUnitBasis(item)) { const parts = splitUnit(people.length); return people.map((p, i) => ({ ...p, alloc: parts[i] })); }
  if (item.qty === null || item.qty === undefined) return people.map((p) => ({ ...p, alloc: '' }));
  const parts = splitEqual(item.qty, people.length);
  return people.map((p, i) => ({ ...p, alloc: parts[i] }));
}

export function sharesOk(shares, qty) {
  if (!shares.length) return false;
  if (qty === 1 && shares.every((s) => typeof s.alloc === 'number')) return Math.abs(shares.reduce((a, s) => a + s.alloc, 0) - 1) < 0.011;
  if (qty === null || qty === undefined) return true;
  const sum = r1(shares.reduce((a, s) => a + (Number(s.alloc) || 0), 0));
  return Math.abs(sum - qty) < 0.05;
}

export function AllocEditor(props) {
  return isUnitBasis(props.item) ? html`<${UnitAlloc} ...${props} />` : html`<${AreaAlloc} ...${props} />`;
}

// 세대수 기준: 사람만 고르면 똑같이 나눈다 (현장소장은 빼도 됨)
function UnitAlloc({ item, shares, setShares, members }) {
  const [adding, setAdding] = useState(false);
  const others = members.filter((m) => !shares.some((s) => s.user_id === m.user_id));
  const reset = (list) => { const parts = splitUnit(list.length); setShares(list.map((s, i) => ({ ...s, alloc: parts[i] }))); };
  return html`<div class="alloc">
    <div class="muted small">이 세대 ${item.name || ''} 1세대를 아래 사람이 나눕니다${shares.length > 1 ? ` (각 ${Math.round((1 / shares.length) * 100) / 100}세대)` : ''}.</div>
    ${shares.map((s, i) => html`<div class="alloc-row" key=${s.user_id}>
      <span>${s.name}${s.user_id === item.completed_by ? ' (완료자)' : ''}</span>
      <b class="u2">${s.alloc}세대</b>
      ${shares.length > 1 ? html`<button class="x" type="button" onClick=${() => reset(shares.filter((_, j) => j !== i))} aria-label="빼기">×</button>` : null}
    </div>`)}
    <div class="alloc-sum ok"><span>합계 1세대 · ${shares.length}명</span></div>
    ${adding ? html`<div class="chips">${others.map((m) => html`<button type="button" class="chip" onClick=${() => { reset([...shares, { user_id: m.user_id, name: m.name }]); setAdding(false); }}>${m.name}${m.role === 'manager' ? ' (현장소장)' : ''}</button>`)}
      <button type="button" class="chip ghost" onClick=${() => setAdding(false)}>닫기</button></div>`
    : html`<button type="button" class="btn block" onClick=${() => setAdding(true)}>사람 추가</button>`}
  </div>`;
}

function AreaAlloc({ item, shares, setShares, members }) {
  const [adding, setAdding] = useState(false);
  const qty = item.qty;
  const sum = r1(shares.reduce((a, s) => a + (Number(s.alloc) || 0), 0));
  const ok = sharesOk(shares, qty);
  const others = members.filter((m) => !shares.some((s) => s.user_id === m.user_id));
  const set = (i, v) => setShares(shares.map((s, j) => (j === i ? { ...s, alloc: v } : s)));
  const equal = () => {
    if (qty === null || qty === undefined) return;
    const parts = splitEqual(qty, shares.length);
    setShares(shares.map((s, i) => ({ ...s, alloc: parts[i] })));
  };
  return html`<div class="alloc">
    ${shares.map((s, i) => html`<div class="alloc-row" key=${s.user_id}>
      <span>${s.name}${s.user_id === item.completed_by ? ' (완료자)' : ''}</span>
      <input type="number" inputmode="decimal" step="0.1" min="0" value=${s.alloc} onInput=${(e) => set(i, e.target.value)} aria-label=${`${s.name} 배분 수량`} />
      <span class="u">${item.unit || 'm²'}</span>
      ${shares.length > 1 ? html`<button class="x" type="button" onClick=${() => setShares(shares.filter((_, j) => j !== i))} aria-label="빼기">×</button>` : null}
    </div>`)}
    <div class=${'alloc-sum ' + (ok ? 'ok' : 'bad')}>
      ${qty === null || qty === undefined
    ? html`<span>세대 물량 미등록 · 금액은 「미등록」(0원)으로 저장됩니다</span>`
    : html`<span>배분 합 <b>${num1(sum)}</b> / 세대 물량 ${num1(qty)}${item.unit || 'm²'} · ${ok ? '맞음' : '같아야 확정됩니다'}</span>`}
      ${shares.length > 1 && qty !== null && qty !== undefined ? html`<button type="button" class="btn sm" onClick=${equal}>1/n 똑같이 나누기</button>` : null}
    </div>
    ${adding ? html`<div class="chips">${others.map((m) => html`<button type="button" class="chip" onClick=${() => { const next = [...shares, { user_id: m.user_id, name: m.name, alloc: 0 }]; if (qty !== null && qty !== undefined) { const parts = splitEqual(qty, next.length); setShares(next.map((s, i) => ({ ...s, alloc: parts[i] }))); } else setShares(next); setAdding(false); }}>${m.name}</button>`)}
      <button type="button" class="chip ghost" onClick=${() => setAdding(false)}>닫기</button></div>`
    : html`<button type="button" class="btn block" onClick=${() => setAdding(true)}>사람 추가</button>`}
  </div>`;
}
