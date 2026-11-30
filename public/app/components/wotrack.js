// 작업지시 추적: 올린 사람이 빠뜨리지 않도록 확인·미확인·미조치·기한 지남을 보여 준다
import { html, Link, fmtDate, fmtTime, daysSince } from '../ui.js';

export const FLAG = {
  review: ['완료 확인 대기', 'f-review'],
  blocked: ['작업불가', 'f-bad'],
  overdue: ['기한 지남', 'f-bad'],
  unacked: ['미확인 있음', 'f-warn'],
  untouched: ['확인·미조치', 'f-warn'],
  progress: ['진행 중', 'f-plain'],
  closed: ['완료 확인됨', 'f-ok'],
  cancelled: ['취소됨', 'f-plain'],
};
const ST_CLASS = { unacked: 'w-unacked', acked: 'w-acked', allowed: 'w-acked', fix: 'w-acked', blocked: 'w-bad', done: 'w-done' };

export const WO_FILTERS = [
  ['all', '전체'], ['mine', '내가 올린'], ['unacked', '미확인'], ['untouched', '미조치'], ['overdue', '기한 지남'], ['review', '완료 확인 대기'],
];
export function filterWo(rows, f, myId) {
  switch (f) {
    case 'mine': return rows.filter((r) => r.created_by === myId);
    case 'unacked': return rows.filter((r) => r.status === 'open' && r.summary?.unacked);
    case 'untouched': return rows.filter((r) => r.status === 'open' && r.summary?.untouched);
    case 'overdue': return rows.filter((r) => r.overdue);
    case 'review': return rows.filter((r) => r.status === 'review');
    default: return rows;
  }
}
export function countWo(rows, myId) {
  const o = {};
  for (const [k] of WO_FILTERS) o[k] = filterWo(rows, k, myId).length;
  return o;
}

export function FlagBadge({ flag }) {
  const [t, c] = FLAG[flag] || FLAG.progress;
  return html`<span class=${'wflag ' + c}>${t}</span>`;
}

// 담당자 한 사람씩 상태 (미확인은 빨갛게, 확인만 하고 손 안 댄 사람은 주황)
export function AssigneeChips({ list, full = false }) {
  return html`<div class="wchips">${(list || []).map((a) => html`<span class=${'wchip ' + (ST_CLASS[a.state] || '')} title=${a.label}>
    ${a.name} <b>${a.label || ''}</b>${full && a.state === 'acked' && a.acked_at ? html` <small>${fmtTime(a.acked_at)} 확인 · ${daysSince(a.acked_at)}일째</small>` : null}
    ${full && a.state === 'done' && a.completed_at ? html` <small>${fmtTime(a.completed_at)}</small>` : null}
    ${a.block_reason && a.state === 'blocked' ? html` <small>${a.block_reason}</small>` : null}</span>`)}</div>`;
}

export function SummaryLine({ s }) {
  if (!s) return null;
  const parts = [];
  if (s.unacked) parts.push(html`<span class="tx-bad">미확인 ${s.unacked}</span>`);
  if (s.untouched) parts.push(html`<span class="tx-fix">미조치 ${s.untouched}</span>`);
  if (s.blocked) parts.push(html`<span class="tx-bad">작업불가 ${s.blocked}</span>`);
  parts.push(html`<span class="tx-ok">완료 ${s.done}/${s.total}</span>`);
  return html`<span class="wsum">${parts.map((p, i) => html`${i ? ' · ' : ''}${p}`)}</span>`;
}

export function WoTrackRow({ siteId, r }) {
  return html`<${Link} class=${'qrow wtrack' + (r.urgent ? ' urgent' : '') + (r.flag === 'overdue' || r.flag === 'blocked' ? ' late' : '')} to=${`/s/${siteId}/wo/${r.workorder_id}`}>
    <div>
      <div class="row-between"><span><b>${r.unit}</b>${r.process ? ` · ${r.process}` : ''} ${r.urgent ? html`<span class="urgent-b">긴급</span>` : null}</span><${FlagBadge} flag=${r.flag} /></div>
      <div class="small">${r.content}</div>
      <${AssigneeChips} list=${r.assignees} />
      <div class="muted small">${r.by} · 지시 후 <b class="age-t">${daysSince(r.at)}일</b>${r.due_date ? html` · <span class=${r.overdue ? 'tx-bad' : ''}>${fmtDate(r.due_date)}까지${r.overdue ? ' (지남)' : ''}</span>` : ''} · <${SummaryLine} s=${r.summary} /></div>
    </div></${Link}>`;
}

// 현장소장 홈: 내가 올린 작업지시
export function SentWorkorders({ siteId, data }) {
  if (!data) return null;
  const { rows, summary: c } = data;
  const tile = (label, n, f, warn) => html`<${Link} class=${'tile' + (warn && n ? ' warn' : '')} to=${`/s/${siteId}/queue/wo?f=${f}`}><span>${label}</span><b>${n}</b></${Link}>`;
  const need = rows.filter((r) => r.flag !== 'progress').slice(0, 5);
  return html`<section class="sent-wo"><h2>내가 올린 작업지시 <span class="cnt">${c.total}</span></h2>
    ${c.total ? html`<div class="tiles t5">
      ${tile('미확인', c.unacked, 'unacked', true)}
      ${tile('확인·미조치', c.untouched, 'untouched', true)}
      ${tile('기한 지남', c.overdue, 'overdue', true)}
      ${tile('완료 확인 대기', c.review, 'review')}
    </div>
    ${need.map((r) => html`<${WoTrackRow} siteId=${siteId} r=${r} key=${r.workorder_id} />`)}
    <${Link} class="more" to=${`/s/${siteId}/queue/wo?f=mine`}>내가 올린 작업지시 모두 보기 (${c.total}건) ›</${Link}>`
    : html`<div class="muted small">진행 중인 작업지시가 없습니다.</div>`}
  </section>`;
}
