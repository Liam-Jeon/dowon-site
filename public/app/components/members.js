// 가입 요청 승인 · 담당 공정 지정
import { html, toast, fmtTime, daysSince, useState, useEffect, openSheet } from '../ui.js';
import { PUT, GET } from '../lib/api.js';

const WISH = { worker: '작업자', manager: '현장소장', admin: '관리자(본사)' };
const RO = { worker: '작업자로', manager: '현장소장으로', admin: '관리자(본사)로' };

// 현장의 소공정 목록 (한 번 받아 두고 같이 씀)
const procCache = new Map();
export function useProcesses(siteId) {
  const [list, setList] = useState(procCache.get(siteId) || null);
  useEffect(() => {
    if (procCache.has(siteId)) return;
    GET(`/api/sites/${siteId}/settings`).then((r) => {
      const ps = (r.processes || []).filter((p) => p.enabled);
      procCache.set(siteId, ps);
      setList(ps);
    }).catch(() => setList([]));
  }, [siteId]);
  return list || [];
}

// 담당 공정 고르기 (여러 개)
export function ProcessPicker({ processes, value, onChange }) {
  return html`<div class="chips">${processes.map((p) => html`<button type="button" class=${'chip' + (value.includes(p.id) ? ' on' : '')} aria-pressed=${value.includes(p.id)}
    onClick=${() => onChange(value.includes(p.id) ? value.filter((x) => x !== p.id) : [...value, p.id])}>${p.name}</button>`)}</div>`;
}

// 승인 시트: 권한(마스터만 고름) + 작업자면 담당 공정
function ApproveSheet({ m, role, processes, close }) {
  const [r, setR] = useState(role === 'master' ? (m.wish_role || 'worker') : 'worker');
  const [pids, setPids] = useState([]);
  const ok = r !== 'worker' || pids.length > 0;
  return html`<h3>${m.name} 님 승인</h3>
    <div class="muted small">${m.phone} · 희망 ${WISH[m.wish_role || 'worker']}</div>
    ${role === 'master' ? html`<div class="field"><span>권한</span><div class="seg">${Object.entries(WISH).map(([k, t]) => html`<button type="button" class=${r === k ? 'on' : ''} aria-pressed=${r === k} onClick=${() => setR(k)}>${t}</button>`)}</div></div>` : null}
    ${r === 'worker' ? html`<div class="field"><span>담당 공정 (작업자는 고른 공정만 할 수 있습니다)</span><${ProcessPicker} processes=${processes} value=${pids} onChange=${setPids} /></div>` : null}
    <div class="sheet-actions"><button class="btn big primary" disabled=${!ok} onClick=${() => close({ role: r, process_ids: r === 'worker' ? pids : [] })}>${ok ? `${RO[r]} 승인` : '담당 공정을 골라 주세요'}</button><button class="btn big ghost" onClick=${() => close(null)}>돌아가기</button></div>`;
}

export function JoinRequests({ siteId, role, rows, busy, run, onDone }) {
  const processes = useProcesses(siteId);
  const approve = (m) => run(async () => {
    const r = await openSheet((close) => html`<${ApproveSheet} m=${m} role=${role} processes=${processes} close=${close} />`);
    if (!r) return;
    await PUT(`/api/sites/${siteId}/members/${m.id}`, { status: 'active', ...(role === 'master' ? { role: r.role } : {}), process_ids: r.process_ids });
    const names = processes.filter((p) => r.process_ids.includes(p.id)).map((p) => p.name).join('·');
    toast(`${m.name} 님을 ${RO[r.role]} 승인했습니다${names ? ` (담당 ${names})` : ''}.`, 'ok');
    onDone?.();
  });
  const reject = (m) => run(async () => {
    await PUT(`/api/sites/${siteId}/members/${m.id}`, { status: 'removed' });
    toast(`${m.name} 님의 요청을 거절했습니다.`, 'ok');
    onDone?.();
  });
  if (!rows.length) return html`<div class="empty">가입 요청이 없습니다.</div>`;
  return html`<div class="joinreqs">${rows.map((m) => {
    const wish = m.wish_role || 'worker';
    const ago = daysSince(m.status_at);
    return html`<div class="joinreq" key=${m.id}>
      <div class="jr-who"><b>${m.name}</b> <span class="muted small">${m.phone}</span>${m.has_account ? html` <span class="tag-ok">회원</span>` : null}
        <div class="small">희망 <b>${WISH[wish]}</b> · <span class="muted">${ago === 0 ? '오늘' : `${ago}일 전`}</span></div></div>
      <div class="jr-btns">
        <button class="btn sm primary" disabled=${busy} onClick=${() => approve(m)}>승인</button>
        <button class="btn sm danger-outline" disabled=${busy} onClick=${() => reject(m)}>거절</button>
      </div>
      ${role !== 'master' && wish !== 'worker' ? html`<div class="muted small">${WISH[wish]} 권한은 마스터만 줄 수 있어 작업자로 승인됩니다.</div>` : null}
    </div>`;
  })}</div>`;
}

// 담당 공정 바꾸기 시트
export function editProcesses(siteId, m, processes) {
  return openSheet((close) => html`<${ProcEditSheet} m=${m} processes=${processes} close=${close} />`);
}
function ProcEditSheet({ m, processes, close }) {
  const [pids, setPids] = useState(m.process_ids || []);
  return html`<h3>${m.name} 님 담당 공정</h3>
    <p class="muted small">작업자는 고른 공정만 완료할 수 있습니다.</p>
    <${ProcessPicker} processes=${processes} value=${pids} onChange=${setPids} />
    <div class="sheet-actions"><button class="btn big primary" disabled=${!pids.length} onClick=${() => close(pids)}>${pids.length ? '저장' : '하나 이상 골라 주세요'}</button><button class="btn big ghost" onClick=${() => close(null)}>돌아가기</button></div>`;
}
