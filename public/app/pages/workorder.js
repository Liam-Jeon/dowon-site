// 작업지시: 상세(받기·완료·작업불가 / 완료 확인·보완 요청), 올리기, 공지 올리기
import {
  html, useState, useEffect, useRef, Link, navigate, toast, Loading, ErrorBox, SyncBar, useAsync, Photo, openLightbox,
  fmtTime, fmtDate, openSheet, confirmSheet, promptSheet, useBusy, qs, CacheNote, daysSince,
} from '../ui.js';
import { cachedGet } from '../lib/api.js';
import { enqueue, listOutbox } from '../lib/sync.js';
import { kvGet, kvSet } from '../lib/idb.js';
import { peekBoot, loadBoot } from '../lib/store.js';
import { CameraButton } from '../components/camera.js';
import { siteRole, getMe } from '../session.js';
import { BlockSheet, FixSheet } from './unit.js';
import { searchUnits } from '../components/grid.js';
import { randomId } from '../lib/sha256.js';
import { AssigneeChips, FlagBadge, SummaryLine } from '../components/wotrack.js';

const ST = { open: '진행 중', review: '완료 확인 대기', done: '완료 확인됨', cancelled: '취소됨' };

export function WorkorderPage({ siteId, woId }) {
  const role = siteRole(siteId);
  const isManager = role === 'manager' || role === 'master';
  const [tick, setTick] = useState(0);
  const q = useAsync(async () => {
    const [r, out, boot] = await Promise.all([
      cachedGet(`wo:${siteId}:${woId}`, `/api/sites/${siteId}/workorders/${woId}`),
      listOutbox(siteId),
      peekBoot(siteId).then((b) => b || loadBoot(siteId)),
    ]);
    return { ...r, out: out.filter((o) => o.payload?.workorder_id === woId && o.status !== 'done'), boot };
  }, [siteId, woId, tick]);
  const [photos, setPhotos] = useState([]);
  const latest = useRef([]);
  const [shooting, setShooting] = useState(false);
  const [busy, run] = useBusy();
  const dkey = `wodraft:${siteId}:${woId}`;
  useEffect(() => { kvGet(dkey).then((p) => { latest.current = p || []; setPhotos(p || []); }).catch(() => {}); }, [dkey]);
  useEffect(() => {
    const f = () => setTick((t) => t + 1);
    window.addEventListener('dowon:synced', f);
    return () => window.removeEventListener('dowon:synced', f);
  }, []);
  const addPhoto = async (p) => {
    latest.current = [...latest.current, p];
    setPhotos(latest.current);
    await kvSet(dkey, latest.current).catch(() => {});
  };
  const clearPhotos = async () => { latest.current = []; setPhotos([]); await kvSet(dkey, []).catch(() => {}); };
  if (q.error && !q.data) return html`<${ErrorBox} error=${q.error} retry=${() => q.reload()} />`;
  if (!q.data) return html`<${Loading} />`;
  const w = q.data.data;
  const meId = getMe()?.user?.id;
  const mine = w.assignees.find((a) => a.user_id === meId);
  const myFix = w.fixes.find((f) => f.status === 'open' && f.target === meId);
  const pendingTypes = new Set(q.data.out.map((o) => o.type));
  const canWork = mine && ['open', 'review'].includes(w.status) && (!mine.completed_at || myFix) && !pendingTypes.has('wo_complete');
  const boot = q.data.boot.data;
  const refresh = () => setTick((t) => t + 1);

  const ack = () => run(async () => { await enqueue(siteId, 'wo_ack', { workorder_id: woId }); toast('확인했습니다.', 'ok'); refresh(); });
  const complete = () => run(async () => {
    if (!photos.length) { toast('사진을 1장 이상 찍어 주세요.', 'warn'); return; }
    if (!(await confirmSheet({ title: '작업지시를 완료로 보낼까요?', body: `사진 ${photos.length}장${w.assign_all ? '\n「모두」 지시는 대상자 전원이 각자 완료해야 완료로 올라갑니다.' : ''}`, ok: '보내기' }))) return;
    await enqueue(siteId, 'wo_complete', { workorder_id: woId, photo_ids: photos.map((p) => p.id) });
    await clearPhotos();
    toast('완료를 보관했습니다. 현장소장이 완료 확인합니다.', 'ok');
    window.dispatchEvent(new Event('dowon:queued'));
    refresh();
  });
  const block = () => run(async () => {
    const r = await openSheet((close) => html`<${BlockSheet} title="이 지시를 할 수 없나요?" reasons=${boot.site.block_reasons} photoCount=${photos.length} close=${close} />`);
    if (!r) return;
    await enqueue(siteId, 'wo_block', { workorder_id: woId, reason: r.reason, memo: r.memo, photo_ids: photos.map((p) => p.id) });
    await clearPhotos();
    toast('작업불가를 신고했습니다.', 'ok');
    refresh();
  });
  const confirmDone = (partial = false) => run(async () => {
    const left = w.assignees.filter((a) => !a.completed_at).map((a) => a.name);
    if (!(await confirmSheet({ title: partial ? `완료 확인할까요? (${left.join(', ')} 빼고)` : '완료 확인할까요?', body: partial ? `${left.join(', ')} 님은 하지 않아도 되는 것으로 지시를 끝냅니다. 기록에 남습니다.` : '지시가 끝납니다. 작업지시에는 금액이 없습니다.', ok: '완료 확인' }))) return;
    await enqueue(siteId, 'wo_confirm_done', { workorder_id: woId, partial });
    toast('완료 확인했습니다.', 'ok');
    refresh();
  });
  const fix = () => run(async () => {
    const r = await openSheet((close) => html`<${FixSheet} title="작업지시 보완 요청" close=${close} />`);
    if (!r) return;
    await enqueue(siteId, 'wo_fix_request', { workorder_id: woId, content: r.content, due: r.due });
    toast('보완 요청을 보냈습니다.', 'ok');
    refresh();
  });
  const cancelWo = () => run(async () => {
    const reason = await promptSheet({ title: '작업지시 취소', label: '사유', ok: '지시 취소', required: false });
    if (reason === undefined) return;
    await enqueue(siteId, 'wo_cancel', { workorder_id: woId, reason });
    toast('지시를 취소했습니다.', 'ok');
    refresh();
  });
  const allow = (b) => run(async () => {
    const memo = await promptSheet({ title: '작업 가능', label: '협의 내용 (한 줄)', ok: '작업 가능 보내기' });
    if (!memo) return;
    await enqueue(siteId, 'allow_work', { block_id: b.id, memo, workorder_id: woId });
    toast('작업 가능을 보냈습니다.', 'ok');
    refresh();
  });

  return html`<div class="page">
    <${SyncBar} siteId=${siteId} />
    <header class="top"><${Link} class="back" to=${isManager && !mine ? `/s/${siteId}/queue/wo` : `/s/${siteId}`}>← ${isManager && !mine ? '처리 목록' : '홈'}</${Link}><h1>작업지시 상세</h1></header>
    <${CacheNote} res=${q.data} />
    <div class=${'card wo' + (w.urgent ? ' urgent' : '')}>
      <div class="row-between"><b>${w.unit_id ? html`<${Link} to=${`/s/${siteId}/u/${w.unit_id}`}>${w.unit}</${Link}>` : w.unit}${w.process ? ` · ${w.process}` : ''}</b><span class="due">${w.due_date ? `${fmtDate(w.due_date)}까지` : '기한 없음'}</span></div>
      ${w.urgent ? html`<span class="urgent-b">긴급</span>` : null}
      <div class="wo-c pre">${w.content}</div>
      <div class="muted small">${w.by} · ${fmtTime(w.created_at)} · 담당 ${w.assign_all ? '모두' : w.assignees.map((a) => a.name).join(', ')} · ${ST[w.status]}</div>
      <div class="age-line">지시 후 <b>${daysSince(w.created_at)}일</b>${w.done_at && w.status === 'done' ? html` · 완료 확인 후 <b>${daysSince(w.done_at)}일</b>` : null}</div>
    </div>
    ${myFix ? html`<div class="card now"><div class="now-h">보완 요청</div><div class="now-t">${myFix.content}</div>${myFix.due_date ? html`<div class="due">${fmtDate(myFix.due_date)}까지</div>` : null}</div>` : null}
    ${w.blocks.map((b) => html`<div class="card"><span class="tx-bad">× ${b.status === 'open' ? '작업불가' : '작업 가능 보냄'}</span> · ${b.reason}${b.memo ? ` · ${b.memo}` : ''} · ${b.by}
      ${isManager && b.status === 'open' ? html`<div><button class="btn" onClick=${() => allow(b)}>작업 가능</button></div>` : null}</div>`)}
    ${mine ? html`<div class="card"><div class="row-between"><b>담당자 확인·조치</b>${w.track ? html`<${FlagBadge} flag=${w.track.flag} />` : null}</div><${AssigneeChips} list=${w.assignees} full=${true} />${w.track ? html`<div class="small"><${SummaryLine} s=${w.track.summary} />${w.track.overdue ? html` · <b class="tx-bad">기한 지남</b>` : null}</div>` : null}</div>` : null}
    ${canWork ? html`
      ${!mine.acked_at && !pendingTypes.has('wo_ack') ? html`<button class="btn big block outline" disabled=${busy} onClick=${ack}>확인했습니다</button>` : null}
      <${CameraButton} siteId=${siteId} stampLines=${[`작업지시 · ${w.unit} · ${getMe()?.user?.name || ''}`, boot.site.name]} label="지시"
        onBusy=${setShooting} onShot=${addPhoto} disabled=${shooting}>${shooting ? '저장 중…' : photos.length ? `한 장 더 (${photos.length}장)` : '사진 찍기'}</${CameraButton}>
      ${photos.length ? html`<div class="thumbs">${photos.map((p, i) => html`<${Photo} siteId=${siteId} id=${p.id} key=${p.id} onClick=${() => openLightbox(siteId, photos.map((x) => x.id), i)} />`)}</div>` : null}
      <div class="actionbar"><button class="btn big primary" disabled=${busy || shooting} onClick=${complete}>완료</button><button class="btn big danger-outline" disabled=${busy || shooting} onClick=${block}>작업불가</button></div>` : null}
    ${q.data.out.length ? html`<div class="card wait">폰에 보관 · 전송 대기: ${q.data.out.map((o) => o.type).join(', ')}</div>` : null}
    ${isManager && !mine ? html`<div class="card"><div class="row-between"><b>담당자 확인·조치</b>${w.track ? html`<${FlagBadge} flag=${w.track.flag} />` : null}</div><${AssigneeChips} list=${w.assignees} full=${true} />${w.track ? html`<div class="small"><${SummaryLine} s=${w.track.summary} />${w.track.overdue ? html` · <b class="tx-bad">기한 지남</b>` : null}</div>` : null}</div>` : null}
    ${isManager && ['open', 'review'].includes(w.status) ? html`<div class="actionbar">
      ${w.status === 'review' ? html`<button class="btn big fix-outline" disabled=${busy} onClick=${fix}>보완 요청</button><button class="btn big primary" disabled=${busy} onClick=${() => confirmDone(false)}>완료 확인</button>` : null}
      ${w.status === 'open' && w.assignees.some((a) => a.completed_at) ? html`<button class="btn big primary" disabled=${busy} onClick=${() => confirmDone(true)}>완료 확인 (나머지 빼고)</button>` : null}
      <button class="btn big ghost" disabled=${busy} onClick=${cancelWo}>지시 취소</button></div>` : null}
    <section class="history"><h2>진행 기록</h2>
      ${w.history.map((r) => html`<div class="hrow" key=${r.id}><div class="hrow-h">${fmtTime(r.client_time || r.at)} · <b>${r.actor}</b> · ${r.label}</div>
        ${r.detail ? html`<div class="hrow-d">${r.detail}</div>` : null}
        ${r.photos?.length ? html`<div class="thumbs">${r.photos.map((p, i) => html`<${Photo} siteId=${siteId} id=${p.id} key=${p.id} onClick=${() => openLightbox(siteId, r.photos.map((x) => x.id), i)} />`)}</div>` : null}</div>`)}
    </section>
  </div>`;
}

export function WoNewPage({ siteId, web }) {
  const query = qs();
  const [boot, setBoot] = useState(null);
  const [f, setF] = useState({ unit: '', unit_id: query.unit || '', process_id: query.p || '', content: '', due: 'tomorrow', assignee: 'all', urgent: false });
  const [who, setWho] = useState('');
  const [photos, setPhotos] = useState([]);
  const [shooting, setShooting] = useState(false);
  const [busy, run] = useBusy();
  useEffect(() => {
    peekBoot(siteId).then((b) => b || loadBoot(siteId)).then((b) => {
      setBoot(b.data);
      if (query.unit) {
        const u = b.data.units.find((x) => x[0] === query.unit);
        if (u) setF((x) => ({ ...x, unit: `${u[1]}-${u[2]}` }));
      }
    });
  }, [siteId]);
  if (!boot) return html`<${Loading} />`;
  const people = boot.members.filter((m) => m.role === 'worker' || m.role === 'manager');
  // 작업자가 적으면 이름을 바로 눌러 고르게, 많으면 찾기
  const matched = who ? people.filter((m) => m.name.includes(who)) : people.filter((m) => m.role === 'worker' && m.user_id !== f.assignee).slice(0, 12);
  const submit = () => run(async () => {
    if (!f.content.trim()) { toast('지시 내용을 적어 주세요.', 'warn'); return; }
    let unitId = f.unit_id;
    if (!unitId && f.unit.trim()) {
      const res = searchUnits({ data: boot }, f.unit);
      if (res.length !== 1) { toast(res.length ? '동호수를 더 정확히 적어 주세요 (예: 101 1503).' : '그 동호수를 찾지 못했습니다.', 'warn'); return; }
      unitId = res[0][0];
    }
    await enqueue(siteId, 'wo_create', {
      id: randomId('wo_'), unit_id: unitId || null, process_id: f.process_id || null, content: f.content.trim(),
      due: f.due, assignee: f.assignee, urgent: f.urgent, photo_ids: photos.map((p) => p.id),
    });
    toast('작업지시를 올렸습니다. 담당자의 「내 할 일」에 표시됩니다.', 'ok');
    navigate(web ? `/w/${siteId}/inbox/wo` : `/s/${siteId}`);
  });
  const procs = boot.processes.filter((p) => p.enabled);
  return html`<div class="page narrow">
    ${web ? null : html`<${SyncBar} siteId=${siteId} />`}
    <header class="top"><${Link} class="back" to=${web ? `/w/${siteId}/inbox/wo` : `/s/${siteId}`}>← ${web ? '처리함' : '홈'}</${Link}><h1>작업지시 올리기</h1></header>
    <label class="field"><span>동호수 (선택 · 비우면 동호수 미지정)</span>
      <input placeholder="예: 1503, 101 1503" value=${f.unit} onInput=${(e) => setF({ ...f, unit: e.target.value, unit_id: '' })} /></label>
    <label class="field"><span>소공정 (선택)</span><select value=${f.process_id} onChange=${(e) => setF({ ...f, process_id: e.target.value })}>
      <option value="">선택 안 함</option>${procs.map((p) => html`<option value=${p.id}>${p.name}</option>`)}</select></label>
    <label class="field"><span>지시 내용 한 줄 (필수, 키보드 마이크로 말해도 됩니다)</span>
      <textarea rows="3" placeholder="예: 11/20까지 상부장 도어 단차 조정" value=${f.content} onInput=${(e) => setF({ ...f, content: e.target.value })} /></label>
    <div class="field"><span>기한</span><div class="seg">${[['none', '없음'], ['today', '오늘'], ['tomorrow', '내일'], ['3days', '3일 안']].map(([v, t]) => html`<button type="button" class=${f.due === v ? 'on' : ''} onClick=${() => setF({ ...f, due: v })}>${t}</button>`)}</div></div>
    <div class="field"><span>담당 (「모두」면 작업자 전원에게 각각)</span>
      <div class="chips"><button type="button" class=${'chip' + (f.assignee === 'all' ? ' on' : '')} onClick=${() => setF({ ...f, assignee: 'all' })}>모두</button>
        ${f.assignee !== 'all' ? html`<button type="button" class="chip on">${people.find((p) => p.user_id === f.assignee)?.name}</button>` : null}</div>
      ${people.length > 12 ? html`<input aria-label="담당자 이름 찾기" placeholder="다른 사람 이름 찾기" value=${who} onInput=${(e) => setWho(e.target.value)} />` : null}
      ${matched.length ? html`<div class="chips">${matched.slice(0, 12).map((m) => html`<button type="button" class="chip" onClick=${() => { setF({ ...f, assignee: m.user_id }); setWho(''); }}>${m.name}</button>`)}</div>` : null}
    </div>
    <label class="check"><input type="checkbox" checked=${f.urgent} onChange=${(e) => setF({ ...f, urgent: e.target.checked })} /> 긴급 (작업지시 목록에 「긴급」 표시)</label>
    <${CameraButton} siteId=${siteId} class="btn big block outline" stampLines=${[`작업지시 · ${f.unit || '동호수 미지정'} · ${getMe()?.user?.name || ''}`, boot.site.name]} label="지시"
      onBusy=${setShooting} onShot=${(p) => setPhotos((x) => [...x, p])} disabled=${shooting}>${photos.length ? `사진 ${photos.length}장 · 한 장 더` : '사진 찍기 (선택)'}</${CameraButton}>
    ${photos.length ? html`<div class="thumbs">${photos.map((p) => html`<${Photo} siteId=${siteId} id=${p.id} key=${p.id} />`)}</div>` : null}
    <button class="btn big primary block" disabled=${busy || shooting} onClick=${submit}>작업지시 올리기</button>
  </div>`;
}

export function NoticeNewPage({ siteId, web }) {
  const [f, setF] = useState({ title: '', body: '' });
  const [busy, run] = useBusy();
  const submit = () => run(async () => {
    if (!f.title.trim() && !f.body.trim()) { toast('공지 내용을 적어 주세요.', 'warn'); return; }
    await enqueue(siteId, 'notice_create', f);
    toast('공지를 올렸습니다. 작업자 홈에 표시됩니다.', 'ok');
    navigate(web ? `/w/${siteId}/attendance` : `/s/${siteId}`);
  });
  return html`<div class="page narrow">
    <header class="top"><${Link} class="back" to=${web ? `/w/${siteId}/attendance` : `/s/${siteId}`}>← 돌아가기</${Link}><h1>공지 올리기</h1></header>
    <label class="field"><span>제목</span><input value=${f.title} onInput=${(e) => setF({ ...f, title: e.target.value })} /></label>
    <label class="field"><span>내용</span><textarea rows="6" value=${f.body} onInput=${(e) => setF({ ...f, body: e.target.value })} /></label>
    <p class="muted small">현장 설정에서 「공지 강제 확인」이 켜져 있으면 작업자는 출근 뒤 이 공지를 보고 「확인했습니다」를 눌러야 다음으로 갑니다.</p>
    <button class="btn big primary block" disabled=${busy} onClick=${submit}>공지 올리기</button>
  </div>`;
}
