// 내 작업 기록, 현장소장 처리 목록, 폰 보관함, 내 정보
import {
  html, useState, useEffect, Link, navigate, toast, Loading, ErrorBox, SyncBar, useAsync, Tabs, Photo, openLightbox,
  fmtTime, fmtDate, num1, won, useBusy, confirmSheet, CacheNote, useInterval, useSync, daysSince, qs,
} from '../ui.js';
import { WoTrackRow, WO_FILTERS, filterWo, countWo } from '../components/wotrack.js';
import { JoinRequests } from '../components/members.js';
import { cachedGet, GET, POST, PUT } from '../lib/api.js';
import { enqueue, listOutbox, kick, retryRejected, markRejectedSeen, exportOutbox, cleanup } from '../lib/sync.js';
import { storageInfo, askPersist } from '../lib/idb.js';
import * as idb from '../lib/idb.js';
import { getMe, refreshMe, siteRole } from '../session.js';

export function RecordsPage({ siteId }) {
  const [period, setPeriod] = useState('this');
  const q = useAsync(() => cachedGet(`rec:${siteId}:${period}`, `/api/sites/${siteId}/my-records?period=${period}`), [siteId, period]);
  const d = q.data?.data;
  return html`<div class="page">
    <${SyncBar} siteId=${siteId} />
    <header class="top"><${Link} class="back" to=${`/s/${siteId}`}>← 홈</${Link}><h1>내 작업 기록</h1></header>
    <${Tabs} value=${period} onChange=${setPeriod} items=${[{ value: 'this', label: '이번 정산 기간' }, { value: 'last', label: '지난 정산 기간' }, { value: 'all', label: '전체' }]} />
    <${CacheNote} res=${q.data} />
    ${q.loading && !d ? html`<${Loading} />` : q.error && !d ? html`<${ErrorBox} error=${q.error} retry=${() => q.reload()} />` : d ? html`
      <div class="muted small">${d.period ? `${fmtDate(d.period.from)}~${fmtDate(d.period.to)} · 확정일 기준` : '전체 기간 · 확정일 기준'}</div>
      <div class="tiles two"><div class="tile"><span>확정 세대</span><b>${d.confirmed_units}</b></div><div class="tile"><span>검수 대기</span><b>${d.pending}</b></div></div>
      <div class="card"><b>확정 ${d.basis === 'unit' ? '세대수' : '수량'}</b>${d.by_process.length ? d.by_process.map((p) => html`<div class="kv"><span>${p.name}</span><b>${d.basis === 'unit' ? `${p.qty}세대` : `${num1(p.qty)} m²`}</b></div>`) : html`<div class="muted small">아직 확정된 것이 없습니다.</div>`}
        ${d.amount !== undefined ? html`<div class="kv total"><span>내 금액</span><b>${won(d.amount)}</b></div>${d.amount_unknown ? html`<div class="muted small">물량·단가 미등록 ${d.amount_unknown}건은 0원으로 계산</div>` : null}` : null}
      </div>
      <div class="muted small">검수 대기 ${d.pending}건은 현장소장이 확정하면 확정 수량에 들어갑니다. 보완 요청·작업 가능·작업지시 처리는 수량과 금액에 더해지지 않습니다.</div>
      <h2>세대별</h2>
      ${d.rows.map((r) => html`<${Link} class="rowlink" to=${`/s/${siteId}/u/${r.unit_id}`}><span>${fmtDate(r.date)}</span><b>${r.unit}</b><span>${r.process}</span><span>${d.basis === 'unit' ? `${r.alloc}세대` : `${num1(r.alloc)} m²`}</span>${r.amount !== undefined ? html`<span>${won(r.amount)}</span>` : null}</${Link}>`)}
    ` : null}
  </div>`;
}

const QTABS = [
  { value: 'review', label: '검수 대기', key: 'review' },
  { value: 'blocked', label: '작업불가', key: 'blocked' },
  { value: 'redone', label: '보완 완료', key: 'redone' },
  { value: 'wo', label: '작업지시', key: 'wo_review' },
  { value: 'attendance', label: '출근', key: 'attendance_pending' },
  { value: 'join', label: '가입 요청', key: 'join_pending' },
];

export function QueuePage({ siteId, tab }) {
  const [sort, setSort] = useState('old');
  const [wf, setWf] = useState(qs().f || 'all');
  const myId = getMe()?.user?.id;
  const q = useAsync(async () => {
    if (tab === 'join') {
      const [m, c] = await Promise.all([GET(`/api/sites/${siteId}/members`), GET(`/api/sites/${siteId}/queue?tab=review`)]);
      return { rows: m.members.filter((x) => x.status === 'pending'), counts: c.counts };
    }
    return GET(`/api/sites/${siteId}/queue?tab=${tab}&sort=${sort}`);
  }, [siteId, tab, sort]);
  useInterval(() => q.reload(true), 30000);
  useEffect(() => {
    const f = () => q.reload(true);
    window.addEventListener('dowon:synced', f);
    return () => window.removeEventListener('dowon:synced', f);
  }, []);
  const [busy, run] = useBusy();
  const counts = q.data?.counts || {};
  const decide = (row, approve) => run(async () => {
    await enqueue(siteId, 'attendance_decide', { attendance_id: row.attendance_id, approve });
    toast(approve ? '출근을 승인했습니다.' : '출근을 반려했습니다.', 'ok');
    setTimeout(() => q.reload(true), 800);
  });
  return html`<div class="page">
    <${SyncBar} siteId=${siteId} />
    <header class="top"><${Link} class="back" to=${`/s/${siteId}`}>← 관리</${Link}><h1>처리 목록</h1></header>
    <div class="tabs scroll">${QTABS.map((t) => html`<${Link} class=${tab === t.value ? 'on' : ''} to=${`/s/${siteId}/queue/${t.value}`}>${t.label} <b class="cnt">${counts[t.key] ?? ''}</b></${Link}>`)}</div>
    ${['review', 'redone', 'blocked'].includes(tab) ? html`<div class="seg small"><button class=${sort === 'old' ? 'on' : ''} onClick=${() => setSort('old')}>오래된 순</button><button class=${sort === 'dong' ? 'on' : ''} onClick=${() => setSort('dong')}>동·위층부터</button></div>` : null}
    ${q.loading && !q.data ? html`<${Loading} />` : q.error && !q.data ? html`<${ErrorBox} error=${q.error} retry=${() => q.reload()} />` : null}
    ${tab === 'wo' || tab === 'wo_closed' ? html`<div class="wfilter">${WO_FILTERS.map(([k, t]) => { const n = countWo(q.data?.rows || [], myId)[k]; return html`<button class=${'chip' + (wf === k && tab === 'wo' ? ' on' : '')} onClick=${() => { setWf(k); if (tab !== 'wo') navigate(`/s/${siteId}/queue/wo?f=${k}`); }}>${t} <b>${tab === 'wo' ? n : ''}</b></button>`; })}<${Link} class=${'chip' + (tab === 'wo_closed' ? ' on' : '')} to=${`/s/${siteId}/queue/wo_closed`}>끝난 것 (30일)</${Link}></div>
      <p class="muted small">미확인 = 담당자가 아직 안 열어 봄 · 미조치 = 확인만 하고 완료·작업불가를 안 올림</p>` : null}
    ${tab === 'join' && q.data ? html`<${JoinRequests} siteId=${siteId} role=${siteRole(siteId)} rows=${q.data.rows} busy=${busy} run=${run} onDone=${() => { q.reload(true); refreshMe().catch(() => {}); }} />
      <${Link} class="navcard" to=${`/w/${siteId}/members`}><b>구성원 관리</b><span>작업자 빼기 · 다시 넣기 ›</span></${Link}>` : null}
    ${tab !== 'join' && q.data?.rows?.length === 0 ? html`<div class="empty">처리할 것이 없습니다.</div>` : null}
    ${(tab === 'wo' ? filterWo(q.data?.rows || [], wf, myId) : q.data?.rows || []).map((r) => {
    if (tab === 'attendance') {
      return html`<div class="qrow"><div><b>${r.name}</b><div class="muted small">${fmtTime(r.at)} · ${r.status === 'pending' ? '신청' : r.status === 'approved' ? '승인' : '반려'}${r.distance_m !== null && r.distance_m !== undefined ? ` · 현장에서 ${r.distance_m}m` : ' · 위치 없음'}${r.auto ? ' · 자동' : ''}</div></div>
        ${r.status === 'pending' ? html`<div class="qbtns"><button class="btn sm danger-outline" disabled=${busy} onClick=${() => decide(r, false)}>반려</button><button class="btn sm primary" disabled=${busy} onClick=${() => decide(r, true)}>승인</button></div>` : null}</div>`;
    }
    if (tab === 'join') return null;
    if (tab === 'wo' || tab === 'wo_closed') return html`<${WoTrackRow} siteId=${siteId} r=${r} key=${r.workorder_id} />`;
    if (tab === 'blocked') {
      const to = r.unit_id && !r.workorder_id ? `/s/${siteId}/u/${r.unit_id}?p=${r.process_id}&from=queue` : `/s/${siteId}/wo/${r.workorder_id}`;
      return html`<${Link} class="qrow" to=${to}><div><b>${r.unit}</b> <span>${r.process}</span><div class="small tx-bad">× ${r.reason}${r.memo ? ` · ${r.memo}` : ''}</div><div class="muted small">${r.by} · ${fmtTime(r.at)}</div></div></${Link}>`;
    }
    return html`<${Link} class="qrow" to=${`/s/${siteId}/u/${r.unit_id}?p=${r.process_id}&from=queue`}><b class="qunit">${r.unit}</b><div><span>${r.process} ${tab === 'redone' ? '보완 완료' : '완료'} · 사진 ${r.photo_count}장</span><div class="muted small">${r.by} · ${fmtTime(r.at)} · <b class="age-t">${daysSince(r.at) === 0 ? '오늘 완료' : `완료 ${daysSince(r.at)}일 지남`}</b>${r.fix_count ? ` · 보완 ${r.fix_count}회` : ''}</div></div></${Link}>`;
  })}
  </div>`;
}

// 폰 보관함: 보낼 기록, 반영 안 된 기록, 저장 공간, 최후 수단(파일로 꺼내기)
export function SyncPage({ siteId }) {
  const s = useSync();
  const [tick, setTick] = useState(0);
  const q = useAsync(async () => {
    const [out, photos, info] = await Promise.all([listOutbox(), idb.scanMeta('photos'), storageInfo()]);
    return { out, photos, info };
  }, [tick, s.pending, s.rejected]);
  const [busy, run] = useBusy();
  if (!q.data) return html`<${Loading} />`;
  const { out, photos, info } = q.data;
  const pending = out.filter((o) => o.status === 'pending' || o.status === 'sending');
  const rejected = out.filter((o) => o.status === 'rejected' && !o.retried);
  const done = out.filter((o) => o.status === 'done').slice(-30).reverse();
  const notUp = photos.filter((p) => !p.uploaded);
  const LABEL = { checkin: '출근', complete: '완료', complete_cancel: '완료 취소', block: '작업불가', fix_request: '보완 요청', confirm: '확정', confirm_bulk: '한 번에 확정', confirm_cancel: '확정 취소', allow_work: '작업 가능', memo: '메모', wo_create: '작업지시', wo_ack: '지시 확인', wo_complete: '지시 완료', wo_block: '지시 작업불가', wo_confirm_done: '완료 확인', wo_fix_request: '지시 보완 요청', wo_cancel: '지시 취소', attendance_decide: '출근 처리', notice_create: '공지', notice_ack: '공지 확인', site_location: '현장 위치' };
  const mb = (b) => (b ? `${(b / 1048576).toFixed(1)}MB` : '-');
  return html`<div class="page">
    <header class="top"><${Link} class="back" to=${siteId ? `/s/${siteId}` : '/'}>← 홈</${Link}><h1>폰 보관함</h1>
      <div class="sub">모든 기록과 사진은 먼저 이 폰에 저장되고, 서버가 받았다고 확인한 뒤에만 「보냄」으로 바뀝니다.</div></header>
    <div class="card"><div class="kv"><span>연결</span><b>${s.online === false ? '전파 없음' : '연결됨'}</b></div>
      <div class="kv"><span>보낼 기록</span><b>${pending.length}건</b></div>
      <div class="kv"><span>아직 안 올라간 사진</span><b>${notUp.length}장</b></div>
      <div class="kv"><span>마지막으로 보낸 시각</span><b>${s.lastOk ? fmtTime(s.lastOk) : '-'}</b></div>
      ${s.lastError ? html`<div class="muted small">최근 오류: ${s.lastError}${s.nextTry ? ` · ${fmtTime(s.nextTry)}에 다시 보냄` : ''}</div>` : null}
      <button class="btn big primary block" disabled=${s.sending} onClick=${() => { kick(0); toast('지금 보냅니다.', 'info'); }}>${s.sending ? '보내는 중…' : '지금 보내기'}</button>
    </div>
    ${rejected.length ? html`<section><h2 class="tx-bad">반영 안 된 기록 ${rejected.length}건</h2>
      <div class="muted small">서버가 받았지만 상태가 맞지 않아 반영하지 못한 것입니다. 내용과 사진은 서버 기록에도 남아 있습니다.</div>
      ${rejected.map((o) => html`<div class="card bad-card"><b>${LABEL[o.type] || o.type}</b> · ${fmtTime(o.client_time)}<div class="small">${o.last_error}</div>
        <div class="qbtns">${['need_checkin', 'checkin_rejected'].includes(o.code) || o.code === 'photo_missing' ? html`<button class="btn sm primary" onClick=${() => run(async () => { await retryRejected(o.op_id); setTick((t) => t + 1); })}>다시 보내기</button>` : null}
        <button class="btn sm" onClick=${() => run(async () => { await markRejectedSeen(o.op_id); await idb.update('outbox', o.op_id, (c) => ({ ...c, retried: true })); setTick((t) => t + 1); })}>확인함</button></div></div>`)}
    </section>` : null}
    <section><h2>보낼 기록</h2>${pending.length === 0 ? html`<div class="muted small">모두 보냈습니다.</div>` : pending.map((o) => html`<div class="qrow"><div><b>${LABEL[o.type] || o.type}</b><div class="muted small">${fmtTime(o.client_time)} · 시도 ${o.tries || 0}회${o.last_error ? ` · ${o.last_error}` : ''}</div></div>${o.photo_ids?.length ? html`<span class="muted small">사진 ${o.photo_ids.length}</span>` : null}</div>`)}</section>
    <section><h2>최근 보낸 기록</h2>${done.map((o) => html`<div class="qrow"><div><b>${LABEL[o.type] || o.type}</b><div class="muted small">${fmtTime(o.client_time)} 보관 → ${fmtTime(o.done_at)} 서버 반영</div></div></div>`)}</section>
    <section><h2>저장 공간</h2><div class="card">
      <div class="kv"><span>보관함 사용</span><b>${mb(info.usage)} / ${mb(info.quota)}</b></div>
      <div class="kv"><span>보관 중인 사진</span><b>${photos.length}장</b></div>
      <div class="kv"><span>브라우저가 지우지 않게 보호</span><b>${info.persisted ? '켜짐' : '꺼짐'}</b></div>
      ${!info.persisted ? html`<button class="btn block" onClick=${async () => { const ok = await askPersist(); toast(ok ? '보호를 켰습니다.' : '이 브라우저는 보호를 허락하지 않았습니다. 홈 화면에 추가하면 더 안전합니다.', ok ? 'ok' : 'warn', 5000); setTick((t) => t + 1); }}>보관함 보호 켜기</button>` : null}
      <button class="btn block" disabled=${busy} onClick=${() => run(async () => { const n = await cleanup({ keepDays: 3 }); toast(`서버에 있는 것을 확인한 사진 ${n}장을 폰에서 정리했습니다.`, 'ok'); setTick((t) => t + 1); })}>보낸 지 3일 지난 사진 정리 (서버 확인 후)</button>
      <button class="btn block" disabled=${busy} onClick=${() => run(async () => {
    const blob = await exportOutbox();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `DOWON_폰보관함_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  })}>보관함을 파일로 꺼내기 (끝내 보낼 수 없을 때)</button>
      <div class="muted small">「파일로 꺼내기」는 기록과 사진을 한 파일로 저장합니다. 현장소장에게 전달하면 그대로 복구할 수 있습니다.</div>
    </div></section>
  </div>`;
}

export function AccountPage() {
  const me = getMe();
  const [f, setF] = useState({ current: '', next: '', email: me?.user?.email || '' });
  const [m, setM] = useState({ name: '', email: '', password: '' });
  const [busy, run] = useBusy();
  if (!me) return html`<${Loading} />`;
  return html`<div class="page narrow">
    <header class="top"><${Link} class="back" to="/">← 처음으로</${Link}><h1>내 정보</h1><div class="sub">${me.user.name} · ${me.user.phone || me.user.email || ''}</div></header>
    <section class="card"><h2>비밀번호</h2>
      <p class="muted small">전화번호(또는 이메일)와 비밀번호로 폰·PC 어디서나 로그인합니다. 마스터가 초기화해 준 임시 비밀번호는 여기서 바꿔 주세요.</p>
      <label class="field"><span>이메일 (선택)</span><input type="email" value=${f.email} onInput=${(e) => setF({ ...f, email: e.target.value })} /></label>
      ${me.user.has_password ? html`<label class="field"><span>현재 비밀번호</span><input type="password" value=${f.current} onInput=${(e) => setF({ ...f, current: e.target.value })} /></label>` : null}
      <label class="field"><span>새 비밀번호 (${me.user.is_master ? '8자' : '4자리'} 이상)</span><input type="password" value=${f.next} onInput=${(e) => setF({ ...f, next: e.target.value })} /></label>
      <button class="btn primary" disabled=${busy} onClick=${() => run(async () => { await POST('/api/me/password', f); toast('비밀번호를 정했습니다.', 'ok'); await refreshMe(); setF({ ...f, current: '', next: '' }); })}>저장</button>
    </section>
    ${me.user.is_master ? html`<section class="card"><h2>마스터 계정 추가</h2>
      <label class="field"><span>이름</span><input value=${m.name} onInput=${(e) => setM({ ...m, name: e.target.value })} /></label>
      <label class="field"><span>이메일</span><input type="email" value=${m.email} onInput=${(e) => setM({ ...m, email: e.target.value })} /></label>
      <label class="field"><span>비밀번호 (8자 이상)</span><input type="password" value=${m.password} onInput=${(e) => setM({ ...m, password: e.target.value })} /></label>
      <button class="btn" disabled=${busy} onClick=${() => run(async () => { await POST('/api/admin/masters', m); toast('마스터 계정을 만들었습니다.', 'ok'); setM({ name: '', email: '', password: '' }); })}>추가</button>
    </section>` : null}
  </div>`;
}

export { siteRole, navigate };
