// 층 × 호 격자 (폰 공사현황판, 웹 세대 현황 공용)
import { html, dplus } from '../ui.js';
import { F } from '../lib/store.js';

export function dongsOf(boot) {
  const s = [];
  for (const u of boot.data.units) if (!s.includes(u[1])) s.push(u[1]);
  return s.sort((a, b) => String(a).localeCompare(String(b), 'ko', { numeric: true }));
}

// 동마다 공구 이름 (옵션표에서 넣은 것)
export function gongguOf(boot, dong) {
  const g = new Set(boot.data.units.filter((u) => u[1] === dong && u[8]).map((u) => u[8]));
  return [...g].join('·');
}

export function enabledProcs(boot) {
  return boot.data.processes.filter((p) => p.enabled);
}

// 한 세대의 칸 표시 정보
// 공정 순서: 이 공정 앞에 아직 안 끝난 공정이 있으면 그 공정을 돌려준다 (해당 없음은 건너뜀)
// mode: off 순서 없음 · complete 앞 공정 완료 후 · confirm 앞 공정 확정 후
export function seqLock(map, unitId, procs, processId, mode = 'complete') {
  if (mode === 'off') return null;
  const need = mode === 'confirm' ? 2 : 1;
  if (!procs.some((p) => p.id === processId)) return null;
  for (const p of procs) {
    if (p.id === processId) break;
    const s = map.get(`${unitId}|${p.id}`);
    if (!s || s.na) continue;
    if ((s.status || 0) < need) return p;
  }
  return null;
}

export function cellInfo(map, unitId, procs, processId, woUnits, seqMode) {
  const tags = new Set();
  let pending = false;
  if (processId === 'all') {
    let conf = 0;
    let total = 0;
    let done = 0;
    for (const p of procs) {
      const s = map.get(`${unitId}|${p.id}`);
      if (!s || s.na) continue;
      total++;
      if (s.status === 2) conf++;
      if (s.status >= 1) done++;
      if (s.flags & F.BLOCK) tags.add('불가');
      if (s.flags & F.FIX) tags.add('보완');
      if (s.flags & F.ALLOWED) tags.add('지시');
      if (s.pending) pending = true;
    }
    if (woUnits?.has(unitId)) tags.add('지시');
    const cls = total > 0 && conf === total ? 'c2' : done > 0 ? 'c1' : 'c0';
    // 양중이 끝났는데 다음 공정이 아직이면 양중 뒤 며칠 지났는지 (자재 방치 확인)
    let age = '';
    const yj = procs.find((p) => p.name === '양중');
    if (yj) {
      const ys = map.get(`${unitId}|${yj.id}`);
      if (ys && ys.status >= 1 && ys.doneAt && procs.some((p) => p.id !== yj.id && (map.get(`${unitId}|${p.id}`)?.status ?? 0) === 0 && !map.get(`${unitId}|${p.id}`)?.na)) age = `양중 ${dplus(ys.doneAt)}`;
    }
    return { text: total ? `확정 ${conf}/${total}` : '해당 없음', cls, tags: [...tags], pending, done: total > 0 && conf === total, age };
  }
  const s = map.get(`${unitId}|${processId}`);
  if (!s) return { text: '', cls: 'c0', tags: [] };
  if (s.na) return { text: '해당 없음', cls: 'na', tags: [], done: true };
  if (s.flags & F.BLOCK) tags.add('불가');
  if (s.flags & F.FIX) tags.add('보완');
  if (s.flags & F.ALLOWED) tags.add('지시');
  if (woUnits?.has(unitId)) tags.add('지시');
  if (s.status === 0 && seqMode && seqMode !== 'off') {
    const lk = seqLock(map, unitId, procs, processId, seqMode);
    if (lk) return { text: `${lk.name} 전`, cls: 'c0 lock', tags: [...tags], pending: s.pending, done: false, age: '' };
  }
  const text = ['○ 미시공', '◎ 완료', '● 확정'][s.status] + (s.flags & F.REDONE ? ' ↻' : '');
  const age = s.status === 2 ? dplus(s.confAt) : s.status === 1 ? dplus(s.doneAt) : '';
  return { text, cls: `c${s.status}`, tags: [...tags], pending: s.pending, done: s.status === 2, age };
}

const TAG_CLS = { 불가: 'tag-bad', 보완: 'tag-fix', 지시: 'tag-wo' };
const TAG_TXT = { 불가: '× 불가', 보완: '※ 보완', 지시: '지시' };

export function Grid({ boot, map, dong, processId, onPick, selected, showExcluded = false, attention }) {
  const procs = enabledProcs(boot);
  const woUnits = new Set(boot.data.wo_units || []);
  const units = boot.data.units.filter((u) => u[1] === dong && (showExcluded || !u[6]));
  const floors = new Map();
  for (const u of units) {
    if (!floors.has(u[3])) floors.set(u[3], []);
    floors.get(u[3]).push(u);
  }
  const fl = [...floors.keys()].sort((a, b) => b - a);
  const maxLine = Math.max(1, ...units.map((u) => u[4]));
  const lines = [...new Set(units.map((u) => u[4]))].sort((a, b) => a - b);
  const cols = lines.length || maxLine;
  return html`<div class="grid" style=${`--cols:${cols}`}>
    ${fl.map((f) => html`<div class="floor" key=${f}>
      <div class="floor-l">${f}층</div>
      <div class="floor-cells">${lines.map((ln) => {
    const u = floors.get(f).find((x) => x[4] === ln);
    if (!u) return html`<div class="cell empty" key=${ln} />`;
    const ci = cellInfo(map, u[0], procs, processId, woUnits, boot.data.site?.seq_order || 'complete');
    const att = attention?.has(u[0]);
    return html`<button class=${`cell ${ci.cls}${u[6] ? ' excluded' : ''}${selected === u[0] ? ' sel' : ''}`} key=${u[0]} onClick=${() => onPick(u)}>
          <b>${u[2]}</b><span>${u[6] ? '제외' : ci.text}</span>${ci.age && !u[6] ? html`<small class="age">${ci.age}</small>` : null}
          ${ci.tags.length ? html`<i class="tags">${ci.tags.map((t) => html`<em class=${TAG_CLS[t]}>${TAG_TXT[t]}</em>`)}</i>` : null}
          ${ci.pending ? html`<i class="pend" title="폰에 보관, 전송 대기">⇡</i>` : null}
          ${att ? html`<i class="attn" title="주의 세대">!</i>` : null}
        </button>`;
  })}</div>
    </div>`)}
  </div>`;
}

export function remaining(boot, map, dong, processId) {
  const procs = enabledProcs(boot);
  let n = 0;
  for (const u of boot.data.units) {
    if (u[1] !== dong || u[6]) continue;
    if (processId === 'all') {
      if (!cellInfo(map, u[0], procs, 'all').done) n++;
    } else {
      const s = map.get(`${u[0]}|${processId}`);
      if (s && !s.na && s.status < 2) n++;
    }
  }
  return n;
}

export function Legend({ rest }) {
  return html`<div class="legend"><span title="완료·확정·양중 뒤 지난 날">D+일수</span><span>○ 미시공</span><span class="l1">◎ 완료</span><span class="l2">● 확정</span><span class="lb">× 불가</span><span class="lf">※ 보완</span>
    ${rest !== undefined ? html`<b class="rest">남은 세대 ${rest}</b>` : null}</div>`;
}

// 동호수 검색: '1503', '101 1503', '101-1503', '1011503'
export function searchUnits(boot, q) {
  const s = String(q || '').trim();
  if (!s) return [];
  const parts = s.split(/[\s\-_.]+/).filter(Boolean).map((x) => x.replace(/[동호]$/, ''));
  const units = boot.data.units;
  if (parts.length >= 2) return units.filter((u) => String(u[1]) === parts[0] && String(u[2]) === parts[1]);
  const d = s.replace(/\D/g, '');
  const res = units.filter((u) => String(u[2]) === d || `${u[1]}${u[2]}` === d);
  return res;
}
