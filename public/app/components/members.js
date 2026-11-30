// 가입 요청 승인: 버튼 한 번에 권한까지 정한다
import { html, toast, fmtTime, daysSince } from '../ui.js';
import { PUT } from '../lib/api.js';

const WISH = { worker: '작업자', manager: '현장소장', admin: '관리자(본사)' };
const RO = { worker: '작업자로', manager: '현장소장으로', admin: '관리자(본사)로' };

export function JoinRequests({ siteId, role, rows, busy, run, onDone }) {
  const decide = (m, status, r = 'worker') => run(async () => {
    await PUT(`/api/sites/${siteId}/members/${m.id}`, status === 'active' ? { status, ...(role === 'master' ? { role: r } : {}), process_ids: [] } : { status });
    toast(status === 'active' ? `${m.name} 님을 ${RO[r]} 승인했습니다.` : `${m.name} 님의 요청을 거절했습니다.`, 'ok');
    onDone?.();
  });
  if (!rows.length) return html`<div class="empty">가입 요청이 없습니다.</div>`;
  return html`<div class="joinreqs">${rows.map((m) => {
    const wish = m.wish_role || 'worker';
    const ago = daysSince(m.status_at);
    return html`<div class="joinreq" key=${m.id}>
      <div class="jr-who"><b>${m.name}</b> <span class="muted small">${m.phone}</span>${m.has_account ? html` <span class="tag-ok">회원</span>` : null}
        <div class="small">희망: <b>${WISH[wish]}</b> · <span class="muted">${ago === 0 ? `오늘 ${fmtTime(m.status_at).split(' ').pop()}` : `${ago}일 전`}</span></div></div>
      <div class="jr-btns">
        ${role === 'master'
    ? ['worker', 'manager', 'admin'].map((r) => html`<button class=${'btn sm' + (r === wish ? ' primary' : '')} disabled=${busy} onClick=${() => decide(m, 'active', r)}>${RO[r]} 승인</button>`)
    : html`<button class="btn sm primary" disabled=${busy} onClick=${() => decide(m, 'active')}>작업자로 승인</button>`}
        <button class="btn sm danger-outline" disabled=${busy} onClick=${() => decide(m, 'removed')}>거절</button>
      </div>
      ${role !== 'master' && wish !== 'worker' ? html`<div class="muted small">${WISH[wish]} 권한은 마스터만 줄 수 있습니다. 작업자로 승인한 뒤 마스터에게 권한 변경을 요청하세요.</div>` : null}
    </div>`;
  })}</div>`;
}
