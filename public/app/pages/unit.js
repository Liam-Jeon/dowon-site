// 세대 화면 (작업자: 사진·완료·작업불가 / 관리 모드: 검수·확정·보완 요청·작업 가능)
import {
  html, useState, useEffect, useRef, Link, navigate, toast, Loading, ErrorBox, SyncBar, useAsync, Photo, openLightbox,
  StatusText, fmtTime, fmtDate, openSheet, confirmSheet, promptSheet, useBusy, qs, CacheNote, num1, daysSince, josa,
} from '../ui.js';
import { cachedGet, isNetErr, GET } from '../lib/api.js';
import { enqueue, listOutbox } from '../lib/sync.js';
import { kvGet, kvSet } from '../lib/idb.js';
import { boardState, F, loadBoot, peekBoot } from '../lib/store.js';
import * as idb from '../lib/idb.js';
import { CameraButton } from '../components/camera.js';
import { AllocEditor, defaultShares, sharesOk } from '../components/alloc.js';
import { siteRole, getMe } from '../session.js';
import { getMode, setMode } from './home.js';

const OP_LABEL = { complete: '완료', complete_cancel: '완료 취소', block: '작업불가', fix_request: '보완 요청', confirm: '확정', confirm_bulk: '한 번에 확정', confirm_cancel: '확정 취소', allow_work: '작업 가능', memo: '메모' };

export function UnitPage({ siteId, unitId }) {
  const role = siteRole(siteId);
  // 처리 목록에서 들어오면 현장소장은 곧바로 관리(검수) 화면
  const [mode, setModeS] = useState(() => (role === 'manager' && qs().from === 'queue' ? 'manage' : getMode(siteId)));
  const manage = role === 'master' || (role === 'manager' && mode === 'manage');
  const switchMode = (m) => { setMode(siteId, m); setModeS(m); };
  const [tick, setTick] = useState(0);
  const reload = () => setTick((t) => t + 1);
  const q = useAsync(async () => {
    // 현황판 자료는 15초마다 새로 받는다 (다른 사람이 올린 완료가 바로 보이게). 전파가 없으면 폰에 있는 자료로.
    if (!(await peekBoot(siteId))) await loadBoot(siteId);
    else await loadBoot(siteId).catch(() => null);
    const st = await boardState(siteId);
    let detail = null;
    try {
      detail = await cachedGet(`unit:${siteId}:${unitId}`, `/api/sites/${siteId}/units/${unitId}`, { timeout: 8000 });
    } catch (e) {
      if (!isNetErr(e)) throw e;
    }
    const out = (await listOutbox(siteId)).filter((o) => o.payload?.unit_id === unitId && (o.status === 'pending' || o.status === 'sending' || o.status === 'rejected'));
    return { st, detail, out };
  }, [siteId, unitId, tick]);
  useEffect(() => {
    const f = () => reload();
    window.addEventListener('dowon:synced', f);
    return () => window.removeEventListener('dowon:synced', f);
  }, []);
  if (q.error && !q.data) return html`<${ErrorBox} error=${q.error} retry=${() => q.reload()} />`;
  if (!q.data) return html`<${Loading} />`;
  const { st, detail, out } = q.data;
  const boot = st.boot.data;
  const u = boot.units.find((x) => x[0] === unitId);
  if (!u) return html`<div class="page"><div class="card">세대를 찾을 수 없습니다.</div></div>`;
  const procs = boot.processes.filter((p) => p.enabled);
  const items = procs.map((p) => {
    const s = st.map.get(`${unitId}|${p.id}`) || { status: 0, flags: 0 };
    const srv = detail?.data?.items?.find((i) => i.process_id === p.id);
    return {
      ...(srv || { process_id: p.id, name: p.name, qty: null, unit: p.unit, completed_by: s.by, completed_by_name: boot.members.find((m) => m.user_id === s.by)?.name || '', coworkers: [], photos: [], fix: null, block: null, confirmation: null }),
      proc: p, ...(srv && !detail.fromCache && !s.pending ? {
        status: srv.status, na: srv.na,
        flags: (srv.block?.status === 'open' ? F.BLOCK : 0) | (srv.block?.status === 'allowed' ? F.ALLOWED : 0) | (srv.fix?.status === 'open' ? F.FIX : 0) | (srv.fix?.status === 'redone' ? F.REDONE : 0),
      } : { status: s.status, na: s.na, flags: s.flags }), pending: s.pending,
      doneAt: s.doneAt || srv?.completed_at || 0, confAt: s.confAt || srv?.confirmation?.at || 0,
    };
  });
  const unitInfo = detail?.data?.unit;
  const fixTotal = items.reduce((a, b) => a + (b.fix_count || 0), 0);
  const photoTotal = items.reduce((a, b) => a + (b.photo_count || 0), 0);
  const backTo = manage && qs().from === 'queue' ? { to: `/s/${siteId}/queue/review`, label: '처리 목록' } : { to: `/s/${siteId}/board`, label: '공사현황판' };
  return html`<div class="page unit">
    <${SyncBar} siteId=${siteId} />
    <header class="top">
      <${Link} to=${backTo.to} class="back">← ${backTo.label}</${Link}>
      <div class="top-row"><div>
        <h1>${u[1]}-${u[2]}</h1>
        <div class="sub">${[u[5], unitInfo?.struct_opt, unitInfo?.color].filter(Boolean).join(' · ') || u[7]} · 보완 ${fixTotal}회 · 사진 ${photoTotal}장</div>
      </div>${role === 'manager' ? html`<div class="seg small mode-seg" role="group" aria-label="화면 모드"><button class=${manage ? '' : 'on'} aria-pressed=${!manage} onClick=${() => switchMode('work')}>작업</button><button class=${manage ? 'on' : ''} aria-pressed=${manage} onClick=${() => switchMode('manage')}>검수·관리</button></div>`
    : manage ? html`<span class="mode-badge">관리 모드 · 검수와 지시</span>` : null}</div>
    </header>
    ${!detail ? html`<div class="cache-note">전파 없음 · 현황판 자료로 작업합니다. 보낸 기록은 전파가 되면 자동으로 올라갑니다.</div>` : html`<${CacheNote} res=${detail} />`}
    ${u[6] ? html`<div class="card warn">제외된 세대입니다.</div>` : null}
    ${manage
    ? html`<${ManageView} siteId=${siteId} unitId=${unitId} u=${u} items=${items} boot=${boot} detail=${detail?.data} onChange=${reload} />`
    : html`<${WorkView} siteId=${siteId} unitId=${unitId} u=${u} items=${items} boot=${boot} onChange=${reload} />`}
    <${History} siteId=${siteId} detail=${detail?.data} out=${out} procs=${procs} />
  </div>`;
}

// ───────────────────────── 작업자 ─────────────────────────

function WorkView({ siteId, unitId, u, items, boot, onChange }) {
  const meId = boot.me.id;
  const mine = boot.me.process_ids;
  const role = siteRole(siteId);
  const isMine = (pid) => role !== 'worker' || mine.includes(pid);
  const pre = qs().p;
  // 나에게 온 보완 요청이 있는 공정을 먼저 연다, 없으면 아직 안 끝난 첫 공정
  const firstOpen = items.find((i) => isMine(i.process_id) && (i.flags & F.FIX) && i.fix?.status === 'open' && (!i.fix.target || i.fix.target === meId))
    || items.find((i) => isMine(i.process_id) && i.status === 0 && !i.na && !seqLockItems(items, i, boot.site.seq_order || 'complete'))
    || items.find((i) => isMine(i.process_id) && i.status < 2 && !i.na) || items.find((i) => isMine(i.process_id)) || items[0];
  const [pid, setPid] = useState(pre && items.some((i) => i.process_id === pre) ? pre : firstOpen?.process_id);
  const [draft, setDraft] = useState(null);
  const latest = useRef(null);
  const [shooting, setShooting] = useState(false);
  const [busy, run] = useBusy();
  const dkey = `draft:${siteId}:${unitId}`;
  useEffect(() => { kvGet(dkey).then((d) => { latest.current = d || {}; setDraft(d || {}); }).catch(() => { latest.current = {}; setDraft({}); }); }, [dkey]);
  if (!draft) return html`<${Loading} />`;
  const cur = items.find((i) => i.process_id === pid) || items[0];
  const d = draft[cur.process_id] || { photos: [], coworkers: [] };
  // 작성 중인 사진·함께 한 사람을 폰에 바로 저장 (앱이 꺼져도 다시 열면 이어짐)
  const updateDraft = async (procId, fn) => {
    const base = latest.current || {};
    const next = { ...base, [procId]: fn(base[procId] || { photos: [], coworkers: [] }) };
    latest.current = next;
    setDraft(next);
    await kvSet(dkey, next).catch(() => toast('작성 중인 내용을 폰에 저장하지 못했습니다.', 'warn'));
  };
  const saveDraft = (nd) => updateDraft(cur.process_id, () => nd);
  const shots = cur.proc.required_shots || [];
  const shotFilled = (lbl) => d.photos.some((p) => p.label === lbl);
  const nextLabel = () => shots.find((s) => !shotFilled(s)) || '';
  const myFix = cur.fix && cur.fix.status === 'open' && (cur.fix.target === meId || !cur.fix.target) ? cur.fix : null;
  const myAllowed = cur.block && cur.block.status === 'allowed' && cur.block.reported_by === meId ? cur.block : null;
  // 공정 순서: 앞 공정(예: 양중)이 안 끝났으면 다음 공정(설치)은 완료를 올릴 수 없다
  const seqMode = boot.site.seq_order || 'complete';
  const lockOf = (it) => (it.status === 0 && !it.na ? seqLockItems(items, it, seqMode) : null);
  const lock = lockOf(cur);
  const laterDone = seqMode !== 'off' ? items.find((i) => i.proc.ord > cur.proc.ord && !i.na && i.status >= 1) : null;
  const canAct = isMine(cur.process_id) && cur.status !== 2 && !cur.na && !u[6] && (cur.status === 0 || (cur.flags & F.FIX)) && !lock;
  const others = boot.members.filter((m) => m.user_id !== meId);
  const site = boot.site;
  // 현장소장이 직접 완료를 올리면 「누가 작업했나요?」에서 고른 작업자가 완료자가 되고 현장소장은 배분에서 빠진다
  const onBehalf = role === 'manager';
  const workers = boot.members.filter((m) => m.role === 'worker');

  const complete = () => run(async () => {
    const min = Math.max(1, cur.proc.min_photos || 1);
    if (d.photos.length < min) { toast(min === 1 ? '사진을 먼저 찍어 주세요.' : `사진을 ${min}장 이상 찍어 주세요.`, 'warn'); return; }
    const missing = shots.filter((s) => !shotFilled(s));
    if (missing.length) { toast(`필수 컷이 비어 있습니다: ${missing.join(', ')}`, 'warn'); return; }
    if (onBehalf && !d.coworkers.length) { toast('누가 작업했는지 골라 주세요. 현장소장 본인은 배분에서 빠집니다.', 'warn'); return; }
    const names = d.coworkers.map((id) => boot.members.find((m) => m.user_id === id)?.name).filter(Boolean);
    const ok = await confirmSheet({
      title: `${u[1]}-${u[2]} ${josa(cur.name, '을', '를')} 완료로 보낼까요?`,
      body: onBehalf ? `사진 ${d.photos.length}장 · 작업한 사람: ${names.join(', ')}\n현장소장이 대신 올리고, 배분은 작업한 사람만 받습니다.`
        : `사진 ${d.photos.length}장 · ${names.length ? `함께: ${names.join(', ')}` : '혼자 작업'}${myFix ? '\n보완 요청에 대한 완료로 저장됩니다.' : ''}`,
      ok: '보내기',
    });
    if (!ok) return;
    const shotsMap = {};
    for (const p of d.photos) if (p.label) shotsMap[p.label] = p.id;
    await enqueue(siteId, 'complete', {
      unit_id: unitId, process_id: cur.process_id, photo_ids: d.photos.map((p) => p.id), shots: shotsMap,
      ...(onBehalf ? { worker_ids: d.coworkers } : { coworkers: d.coworkers }),
    });
    await saveDraft({ photos: [], coworkers: [] });
    window.dispatchEvent(new Event('dowon:queued'));
    // 이어서: 이 세대에 내 다음 공정이 남았으면 그쪽으로, 없으면 현황판으로 돌아가 다음 세대를 고른다
    const next = items.find((i) => i.process_id !== cur.process_id && isMine(i.process_id) && i.status === 0 && !i.na && i.proc.ord > cur.proc.ord);
    if (next) {
      toast(`${cur.name} 완료 보관 → 이어서 ${next.name}`, 'ok', 3000);
      setPid(next.process_id);
      onChange();
    } else {
      toast(`${u[1]}-${u[2]} ${cur.name} 완료 보관. 다음 세대를 고르세요.`, 'ok', 3500);
      navigate(`/s/${siteId}/board`);
    }
  });

  const block = () => run(async () => {
    const r = await openSheet((close) => html`<${BlockSheet} title=${`${u[1]}-${u[2]} ${josa(cur.name, '을', '를')} 할 수 없나요?`} reasons=${site.block_reasons} photoCount=${d.photos.length} close=${close} />`);
    if (!r) return;
    await enqueue(siteId, 'block', { unit_id: unitId, process_id: cur.process_id, reason: r.reason, memo: r.memo, photo_ids: d.photos.map((p) => p.id) });
    await saveDraft({ photos: [], coworkers: d.coworkers });
    toast('작업불가를 신고했습니다. 현장소장이 확인합니다.', 'ok');
    window.dispatchEvent(new Event('dowon:queued'));
    onChange();
  });

  const cancel = () => run(async () => {
    const ok = await confirmSheet({ title: `${cur.name} 완료를 취소할까요?`, body: '확정 전까지 본인이 올린 완료만 되돌릴 수 있습니다. 취소한 내역도 기록에 남습니다.', ok: '완료 취소', danger: true });
    if (!ok) return;
    if (laterDone && !(cur.flags & F.REDONE)) { toast(`다음 공정 ${josa(laterDone.name, '이', '가')} 이미 완료되어 있습니다. ${laterDone.name} 완료부터 취소해 주세요.`, 'warn', 5000); return; }
    await enqueue(siteId, 'complete_cancel', { unit_id: unitId, process_id: cur.process_id });
    toast('완료 취소를 보관했습니다.', 'ok');
    onChange();
  });

  return html`
    ${myFix || myAllowed ? html`<div class="card now">
      <div class="now-h">지금 할 일</div>
      <div><b class=${myFix ? 'tx-fix' : 'tx-wo'}>${myFix ? '보완 요청' : '작업 가능'}</b> ${cur.name} <span class="due">${myFix?.due_date ? `${fmtDate(myFix.due_date)}까지` : ''}</span></div>
      <div class="now-t">${myFix ? myFix.content : `${myAllowed.reason} → ${myAllowed.allow_memo}`}</div>
      <div class="muted small">작업한 뒤 사진을 찍고 아래 「완료」를 눌러 주세요.</div>
    </div>` : null}
    <div class="procs">${items.map((it) => html`<button class=${'proc' + (it.process_id === cur.process_id ? ' sel' : '') + (isMine(it.process_id) ? '' : ' other')} onClick=${() => setPid(it.process_id)} key=${it.process_id}>
      <div><b>${it.name}</b>${isMine(it.process_id) && role === 'worker' ? html`<small class="mine">내 담당</small>` : null}</div>
      <div class="r"><${StatusText} status=${it.status} na=${it.na} /><${Age} it=${it} />
        ${it.flags & F.FIX ? html`<small class="tx-fix">※ 보완 요청</small>` : null}
        ${it.flags & F.BLOCK ? html`<small class="tx-bad">× 불가${it.block?.reason ? ` · ${it.block.reason}` : ''}</small>` : null}
        ${it.flags & F.REDONE ? html`<small class="tx-wo">보완 완료 · 재검수 대기</small>` : null}
        ${it.pending ? html`<small class="pend-t">폰에 보관 · 전송 대기</small>` : null}
        ${lockOf(it) ? html`<small class="lock-t">🔒 ${lockOf(it).name} 먼저</small>` : null}
        ${it.completed_by_name && it.status > 0 ? html`<small class="muted">${it.completed_by_name}${it.coworkers?.length ? ` 외 ${it.coworkers.length}명` : ''}</small>` : null}
      </div>
    </button>`)}</div>
    ${lock && isMine(cur.process_id) && !u[6] ? html`<div class="card lock-card"><b>🔒 ${josa(lock.name, '이', '가')} 아직 ${seqMode === 'confirm' ? '확정되지' : '완료되지'} 않았습니다</b>
      <div class="small">공정 순서(${items.filter((i) => !i.na).map((i) => i.name).join(' → ')})대로 ${josa(lock.name, '이', '가')} ${seqMode === 'confirm' ? '확정' : '완료'}돼야 ${josa(cur.name, '을', '를')} 완료로 올릴 수 있습니다.</div>
      ${lock.status === 0 ? html`<button class="btn" onClick=${() => setPid(lock.process_id)}>${lock.name} 하러 가기</button>` : null}</div>` : null}
    ${cur.status === 1 && (cur.completed_by === meId || onBehalf) && !(cur.flags & F.FIX) ? html`<div class="row-center"><button class="link" onClick=${cancel}>잘못 올렸다면 「완료 취소」</button></div>` : null}
    ${cur.status === 2 ? html`<div class="card ok small">${josa(cur.name, '은', '는')} 확정되었습니다${cur.confirmation ? ` (${fmtDate(cur.confirmation.date)} · ${cur.confirmation.by})` : ''}. 하자·추가 작업은 작업지시로 받습니다.</div>` : null}
    ${!isMine(cur.process_id) ? html`<div class="banner">${mine.length ? `${josa(cur.name, '은', '는')} 내 담당이 아니라 보기만 합니다.` : '아직 담당 공정이 없습니다. 현장소장에게 담당(예: 양중·설치) 지정을 요청하세요.'}</div>` : null}
    ${canAct ? html`
      ${shots.length ? html`<div class="shots">${shots.map((s) => html`<span class=${'shot' + (shotFilled(s) ? ' on' : '')}>${shotFilled(s) ? '●' : '○'} ${s}</span>`)}</div>` : null}
      <${CameraButton} siteId=${siteId} stampLines=${[`${u[1]}-${u[2]} · ${cur.name} · ${boot.me.name}`, boot.site.name]} label=${nextLabel}
        onBusy=${setShooting} onShot=${(p) => updateDraft(cur.process_id, (x) => ({ ...x, photos: [...x.photos, p] }))} disabled=${shooting}>
        ${shooting ? '사진 저장 중…' : d.photos.length ? `한 장 더 (${d.photos.length}장)` : '사진 찍기'}
      </${CameraButton}>
      ${d.photos.length ? html`<div class="thumbs">${d.photos.map((p, i) => html`<div class="thumb-w" key=${p.id}>
        <${Photo} siteId=${siteId} id=${p.id} label=${p.label || (p.source === 'gallery' ? '갤러리' : '')} onClick=${() => openLightbox(siteId, d.photos.map((x) => x.id), i)} />
        <button class="x" aria-label="이 사진 빼기" onClick=${async () => { if (await confirmSheet({ title: '이 사진을 뺄까요?', body: '빼도 사진은 폰 보관함과 서버에 남고, 이번 완료에만 붙지 않습니다.', ok: '빼기' })) saveDraft({ ...d, photos: d.photos.filter((x) => x.id !== p.id) }); }}>×</button>
      </div>`)}</div>` : null}
      ${(onBehalf ? workers : others).length ? html`<div class="co">${onBehalf
    ? html`<b>누가 작업했나요?</b> <span class="muted small">(필수 · 현장소장 본인은 배분에서 빠집니다)</span>`
    : html`<b>함께 한 사람</b> <span class="muted small">(혼자면 그냥 두세요)</span>`}
        <div class="chips">${(onBehalf ? workers : others).map((m) => html`<button type="button" class=${'chip' + (d.coworkers.includes(m.user_id) ? ' on' : '')}
          onClick=${() => saveDraft({ ...d, coworkers: d.coworkers.includes(m.user_id) ? d.coworkers.filter((x) => x !== m.user_id) : [...d.coworkers, m.user_id] })}>${m.name}</button>`)}</div></div>` : null}
      <div class="actionbar">
        <button class="btn big primary" disabled=${busy || shooting} onClick=${complete}>완료</button>
        <button class="btn big danger-outline" disabled=${busy || shooting} onClick=${block}>작업불가</button>
      </div>` : null}`;
}

// 공정 순서: it 앞에 아직 안 끝난 공정 (items는 공정 순서대로)
export function seqLockItems(items, it, mode = 'complete') {
  if (mode === 'off') return null;
  const need = mode === 'confirm' ? 2 : 1;
  for (const x of items) {
    if (x.process_id === it.process_id) break;
    if (!x.na && x.status < need) return x;
  }
  return null;
}

// 완료·확정 뒤 며칠 지났는지
function Age({ it }) {
  if (it.na) return null;
  const n = (t) => daysSince(t);
  if (it.status === 2 && it.confAt) return html`<small class="age-t">${n(it.confAt) === 0 ? '오늘 확정' : `확정 후 ${n(it.confAt)}일`}</small>`;
  if (it.status === 1 && it.doneAt) return html`<small class="age-t">${n(it.doneAt) === 0 ? '오늘 완료' : `완료 ${n(it.doneAt)}일 지남`}</small>`;
  return null;
}

export function BlockSheet({ title, reasons, photoCount, close }) {
  const [reason, setReason] = useState('');
  const [memo, setMemo] = useState('');
  return html`<h3>${title}</h3>
    <div class="muted small">이유를 하나 눌러 주세요</div>
    <div class="reason-grid">${reasons.map((r) => html`<button type="button" class=${'reason' + (reason === r ? ' on' : '')} onClick=${() => setReason(r)}>${r}</button>`)}</div>
    <label class="field"><span>한 줄 메모 (선택, 키보드 마이크로 말해도 됩니다)</span><input value=${memo} onInput=${(e) => setMemo(e.target.value)} /></label>
    <div class="muted small">사진 ${photoCount}장이 함께 올라갑니다 (사진은 권장).</div>
    <div class="sheet-actions">
      <button class="btn big danger" disabled=${!reason} onClick=${() => close({ reason, memo })}>작업불가 신고</button>
      <button class="btn big ghost" onClick=${() => close(null)}>돌아가기</button>
    </div>`;
}

// ───────────────────────── 관리 모드 ─────────────────────────

function ManageView({ siteId, unitId, u, items, boot, detail, onChange }) {
  const pre = qs().p;
  const firstDone = items.find((i) => i.status === 1) || items.find((i) => i.flags & F.BLOCK) || items[0];
  const [pid, setPid] = useState(pre && items.some((i) => i.process_id === pre) ? pre : firstDone?.process_id);
  const [review, setReview] = useState({});
  const [shooting, setShooting] = useState(false);
  const [busy, run] = useBusy();
  const cur = items.find((i) => i.process_id === pid) || items[0];
  const rv = review[cur.process_id] || [];
  const members = boot.members;
  const label = `${u[1]}-${u[2]}`;
  const readyItems = items.filter((i) => i.status === 1 && !(i.flags & F.FIX));
  const needDetail = () => { if (!detail) { toast('전파가 없어 이 세대 자료를 받지 못했습니다. 전파가 되는 곳에서 다시 열어 주세요.', 'warn', 5000); return true; } return false; };
  const done = (msg) => { toast(msg, 'ok'); window.dispatchEvent(new Event('dowon:queued')); setReview({ ...review, [cur.process_id]: [] }); onChange(); };
  // 확정 뒤 이어서: 이 세대에 검수할 게 남았으면 그쪽, 처리 목록에서 왔으면 다음 검수 건으로 바로
  const afterConfirm = async (msg, doneIds) => {
    const rest = readyItems.filter((i) => !doneIds.includes(i.process_id));
    if (rest.length) { done(`${msg} → 이어서 ${rest[0].name}`); setPid(rest[0].process_id); return; }
    if (qs().from !== 'queue') { done(msg); return; }
    window.dispatchEvent(new Event('dowon:queued'));
    let next = null;
    try {
      const r = await GET(`/api/sites/${siteId}/queue?tab=review`);
      next = (r.rows || []).find((x) => x.unit_id && x.unit_id !== unitId && !x.workorder_id);
    } catch { /* 전파 없음 → 목록으로 */ }
    if (next) { toast(`${msg} → 다음 ${next.unit} ${next.process}`, 'ok', 3000); navigate(`/s/${siteId}/u/${next.unit_id}?p=${next.process_id}&from=queue`); }
    else { toast(`${msg} 검수할 것을 다 봤습니다.`, 'ok', 3500); navigate(`/s/${siteId}/queue/review`); }
  };

  const confirm = () => run(async () => {
    if (needDetail()) return;
    if (cur.proc.review_photo === 'required' && !rv.length) { toast('이 소공정은 검수 사진이 필요합니다.', 'warn'); return; }
    const shares = await openSheet((close) => html`<${ConfirmSheet} title=${`${label} ${josa(cur.name, '을', '를')} 확정할까요?`} item=${cur} members=${members} reviewCount=${rv.length} close=${close} />`);
    if (!shares) return;
    await enqueue(siteId, 'confirm', { unit_id: unitId, process_id: cur.process_id, shares: shares.map((s) => ({ user_id: s.user_id, alloc: s.alloc === '' ? null : Number(s.alloc) })), review_photo_ids: rv });
    await afterConfirm(`${cur.name} 확정 보관.`, [cur.process_id]);
  });
  const confirmAll = () => run(async () => {
    if (needDetail()) return;
    const res = await openSheet((close) => html`<${BulkSheet} title=${`${label} 한 번에 확정할까요?`} items=${readyItems} members=${members} close=${close} />`);
    if (!res) return;
    await enqueue(siteId, 'confirm_bulk', { unit_id: unitId, items: res, review_photo_ids: Object.values(review).flat() });
    await afterConfirm(`${res.length}개 소공정 확정 보관.`, res.map((x) => x.process_id));
  });
  const fix = () => run(async () => {
    const r = await openSheet((close) => html`<${FixSheet} title=${`${label} ${cur.name} 보완 요청`} close=${close} />`);
    if (!r) return;
    await enqueue(siteId, 'fix_request', { unit_id: unitId, process_id: cur.process_id, content: r.content, due: r.due, photo_ids: rv });
    done('보완 요청을 보냈습니다. 작업자의 「내 할 일」에 올라갑니다.');
  });
  const allow = () => run(async () => {
    if (needDetail()) return;
    const memo = await promptSheet({ title: `${label} ${cur.name} 작업 가능`, label: '협의 내용 (한 줄)', placeholder: '예: 엘리베이터 점검 끝. 오늘 오후 양중 가능', ok: '작업 가능 보내기', extra: html`<div class="muted small">${cur.block.by} 님에게 다시 작업하라고 알립니다. 사유: ${cur.block.reason}</div>` });
    if (!memo) return;
    await enqueue(siteId, 'allow_work', { block_id: cur.block.id, memo, unit_id: unitId, process_id: cur.process_id });
    done('작업 가능을 보냈습니다.');
  });
  const cancelConfirm = () => run(async () => {
    const reason = await promptSheet({ title: `${label} ${cur.name} 확정 취소`, label: '사유 (필수)', placeholder: '예: 물량 재확인 필요', ok: '확정 취소', extra: html`<div class="muted small">취소하면 완료(검수 대기)로 돌아가고 인건비에서 빠집니다. 취소 내역은 기록에 남습니다.</div>` });
    if (!reason) return;
    await enqueue(siteId, 'confirm_cancel', { unit_id: unitId, process_id: cur.process_id, reason });
    done('확정 취소를 보관했습니다.');
  });
  const memo = () => run(async () => {
    const text = await promptSheet({ title: `${label} 메모`, label: '메모 (세대 이력에 남습니다)', multiline: true, ok: '남기기' });
    if (!text) return;
    await enqueue(siteId, 'memo', { unit_id: unitId, process_id: cur.process_id, text, photo_ids: rv });
    done('메모를 남겼습니다.');
  });

  return html`
    <div class="procs">${items.map((it) => html`<button class=${'proc' + (it.process_id === cur.process_id ? ' sel' : '')} onClick=${() => setPid(it.process_id)} key=${it.process_id}>
      <div><b>${it.name}</b>${it.unit === '세대' ? null : it.qty !== null && it.qty !== undefined ? html`<small class="muted">${num1(it.qty)}${it.unit}</small>` : html`<small class="muted">물량 미등록</small>`}</div>
      <div class="r"><${StatusText} status=${it.status} na=${it.na} /><${Age} it=${it} />
        ${it.flags & F.FIX ? html`<small class="tx-fix">※ 보완 요청 중</small>` : null}
        ${it.flags & F.REDONE ? html`<small class="tx-wo">보완 완료 · 재검수</small>` : null}
        ${it.flags & F.BLOCK ? html`<small class="tx-bad">× 불가${it.block?.reason ? ` · ${it.block.reason}` : ''}</small>` : null}
        ${it.pending ? html`<small class="pend-t">전송 대기</small>` : null}
        ${it.completed_by_name && it.status > 0 ? html`<small class="muted">${it.completed_by_name}${it.coworkers?.length ? ` 외 ${it.coworkers.length}명` : ''}${it.completed_at ? ` · ${fmtTime(it.completed_at)}` : ''}</small>` : null}
      </div>
    </button>`)}</div>
    <div class="card manage-panel">
      ${cur.status >= 1 && cur.photos?.length ? html`<div class="muted small">완료 사진 ${cur.photos.length}장 · ${cur.completed_by_name}</div>
        <div class="thumbs">${cur.photos.map((id, i) => html`<${Photo} siteId=${siteId} id=${id} key=${id} onClick=${() => openLightbox(siteId, cur.photos, i)} />`)}</div>` : null}
      ${cur.fix ? html`<div class="info-line tx-fix">※ ${cur.fix.status === 'open' ? '보완 요청 중' : '보완 완료'} · ${cur.fix.content}${cur.fix.due_date ? ` · ${fmtDate(cur.fix.due_date)}까지` : ''}</div>` : null}
      ${cur.block ? html`<div class="info-line tx-bad">× ${cur.block.status === 'open' ? '작업불가' : '작업 가능 보냄'} · ${cur.block.reason}${cur.block.memo ? ` · ${cur.block.memo}` : ''} · ${cur.block.by}</div>
        ${cur.block.status === 'open' ? html`<div class="muted small">협의한 뒤 「작업 가능」을 보내면 ${cur.block.by} 님 「내 할 일」에 듭니다. 세대 설정이 잘못됐으면 메모로 남겨 주세요(마스터가 「해당 없음」으로 고칩니다).</div>` : null}` : null}
      ${cur.status === 2 && cur.confirmation ? html`<div class="info-line ok">● 확정 ${fmtDate(cur.confirmation.date)} · ${cur.confirmation.by}${cur.confirmation.via_web ? ' · 웹 확정' : ''}
        <div class="muted small">${cur.confirmation.shares.map((s) => `${s.name} ${num1(s.alloc)}`).join(' · ')}</div></div>` : null}
      ${cur.status === 0 && !cur.block ? html`<div class="muted small">아직 완료가 올라오지 않았습니다.</div>` : null}
      ${cur.status === 1 && !(cur.flags & F.FIX) ? html`
        <${CameraButton} siteId=${siteId} class="btn big block outline" stampLines=${[`${label} · ${cur.name} · 검수 · ${getMe()?.user?.name || ''}`, boot.site.name]} label="검수"
          onBusy=${setShooting} onShot=${(p) => setReview((r) => ({ ...r, [cur.process_id]: [...(r[cur.process_id] || []), p.id] }))} disabled=${shooting}>
          ${shooting ? '저장 중…' : `검수 사진 찍기 (${cur.proc.review_photo === 'required' ? '필수' : '선택'})${rv.length ? ` · ${rv.length}장` : ''}`}
        </${CameraButton}>
        ${rv.length ? html`<div class="thumbs">${rv.map((id, i) => html`<${Photo} siteId=${siteId} id=${id} key=${id} onClick=${() => openLightbox(siteId, rv, i)} />`)}</div>` : null}` : null}
    </div>
    ${readyItems.length >= 2 ? html`<button class="btn big block" disabled=${busy} onClick=${confirmAll}>세대 한 번에 확정 (${readyItems.length}개)</button>` : null}
    <div class="actionbar">
      ${cur.status === 1 && !(cur.flags & F.FIX) ? html`<button class="btn big fix-outline" disabled=${busy} onClick=${fix}>보완 요청</button><button class="btn big primary" disabled=${busy || shooting} onClick=${confirm}>확정</button>` : null}
      ${cur.block?.status === 'open' ? html`<button class="btn big primary" disabled=${busy} onClick=${allow}>작업 가능</button>` : null}
      ${cur.status === 2 ? html`<button class="btn big danger-outline" disabled=${busy} onClick=${cancelConfirm}>확정 취소</button>` : null}
    </div>
    <div class="row-center small">
      <button class="link" onClick=${memo}>메모 남기기</button> ·
      <${Link} to=${`/s/${siteId}/wo-new?unit=${unitId}&p=${cur.process_id}`}>이 세대에 작업지시</${Link}>
    </div>`;
}

export function ConfirmSheet({ title, item, members, reviewCount = 0, close }) {
  const [shares, setShares] = useState(defaultShares(item));
  const ok = sharesOk(shares, item.qty);
  return html`<h3>${title}</h3>
    <div class="muted small">${item.unit === '세대' ? '세대수 기준 · 작업한 사람이 1세대를 똑같이 나눕니다' : `세대 물량 ${item.qty === null || item.qty === undefined ? '미등록' : `${num1(item.qty)}${item.unit}`} · 배분 합이 같아야 확정됩니다`}</div>
    <${AllocEditor} item=${item} shares=${shares} setShares=${setShares} members=${members} />
    <div class="muted small">검수 사진 ${reviewCount}장 · 금액은 표시하지 않습니다</div>
    <div class="sheet-actions">
      <button class="btn big primary" disabled=${!ok} onClick=${() => close(shares)}>확정</button>
      <button class="btn big ghost" onClick=${() => close(null)}>돌아가기</button>
    </div>`;
}

export function BulkSheet({ title, items, members, close }) {
  const [state, setState] = useState(items.map((it) => ({ it, on: true, shares: defaultShares(it) })));
  const chosen = state.filter((s) => s.on);
  const allOk = chosen.length > 0 && chosen.every((s) => sharesOk(s.shares, s.it.qty));
  return html`<h3>${title}</h3>
    <div class="muted small">고른 소공정을 모두 확정합니다. 하나라도 안 되면 하나도 확정하지 않습니다.</div>
    ${state.map((s, i) => html`<div class=${'bulk-item' + (s.on ? '' : ' off')} key=${s.it.process_id}>
      <label class="row-between"><span><input type="checkbox" checked=${s.on} onChange=${(e) => setState(state.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))} /> <b>${s.it.name}</b></span>
        <span class="muted small">${s.it.unit === '세대' ? '1세대' : `세대 물량 ${s.it.qty === null || s.it.qty === undefined ? '미등록' : `${num1(s.it.qty)}${s.it.unit}`}`}</span></label>
      ${s.on ? html`<${AllocEditor} item=${s.it} shares=${s.shares} setShares=${(sh) => setState(state.map((x, j) => (j === i ? { ...x, shares: sh } : x)))} members=${members} />` : null}
    </div>`)}
    <div class="sheet-actions">
      <button class="btn big primary" disabled=${!allOk} onClick=${() => close(chosen.map((s) => ({ process_id: s.it.process_id, shares: s.shares.map((x) => ({ user_id: x.user_id, alloc: x.alloc === '' ? null : Number(x.alloc) })) })))}>확정 (${chosen.length}개)</button>
      <button class="btn big ghost" onClick=${() => close(null)}>돌아가기</button>
    </div>`;
}

export function FixSheet({ title, close }) {
  const [content, setContent] = useState('');
  const [due, setDue] = useState('tomorrow');
  return html`<h3>${title}</h3>
    <label class="field"><span>보완 내용 (한 줄, 키보드 마이크로 말해도 됩니다)</span><textarea rows="2" value=${content} onInput=${(e) => setContent(e.target.value)} placeholder="예: 상부장 도어 단차 2mm. 조정 후 같은 위치 사진" /></label>
    <div class="field"><span>기한</span><div class="seg">${[['none', '없음'], ['today', '오늘'], ['tomorrow', '내일'], ['3days', '3일 안']].map(([v, t]) => html`<button type="button" class=${due === v ? 'on' : ''} onClick=${() => setDue(v)}>${t}</button>`)}</div></div>
    <div class="sheet-actions">
      <button class="btn big fix" disabled=${!content.trim()} onClick=${() => close({ content: content.trim(), due })}>보완 요청 보내기</button>
      <button class="btn big ghost" onClick=${() => close(null)}>돌아가기</button>
    </div>`;
}

// ───────────────────────── 진행 기록 ─────────────────────────

function History({ siteId, detail, out, procs }) {
  const [filter, setFilter] = useState('all');
  const pname = (id) => procs.find((p) => p.id === id)?.name || '';
  const local = out.map((o) => ({
    key: o.op_id, at: o.client_time, label: OP_LABEL[o.type] || o.type, actor: '나', process: pname(o.payload.process_id),
    detail: o.status === 'rejected' ? `반영 안 됨: ${o.last_error}` : '폰에 보관 · 전송 대기', photos: (o.photo_ids || []).map((id) => ({ id })), bad: o.status === 'rejected', local: true,
  }));
  let rows = [...local, ...(detail?.history || []).map((h) => ({ ...h, key: h.id }))];
  if (filter === 'photo') rows = rows.filter((r) => r.photos?.length);
  if (filter === 'wo') rows = rows.filter((r) => r.workorder_id || ['fix_request', 'allow_work', 'block'].includes(r.type));
  return html`<section class="history"><div class="row-between"><h2>진행 기록</h2>
    <div class="seg small">${[['all', '전체'], ['photo', '사진만'], ['wo', '지시만']].map(([v, t]) => html`<button class=${filter === v ? 'on' : ''} onClick=${() => setFilter(v)}>${t}</button>`)}</div></div>
    ${rows.length === 0 ? html`<div class="muted small">${detail ? '기록이 없습니다.' : '전파가 되면 기록을 받아 옵니다.'}</div>` : null}
    ${rows.map((r) => html`<div class=${'hrow' + (r.bad || r.type === 'op_rejected' ? ' bad' : '') + (r.local ? ' local' : '')} key=${r.key}>
      <div class="hrow-h">${fmtTime(r.client_time || r.at)} · <b>${r.actor}</b> · ${r.process ? `${r.process} ` : ''}${r.label}${r.source === 'web' ? ' (웹)' : ''}</div>
      ${r.detail ? html`<div class="hrow-d">${r.detail}</div>` : null}
      ${r.photos?.length ? html`<div class="thumbs">${r.photos.map((p, i) => html`<${Photo} siteId=${siteId} id=${p.id} key=${p.id} label=${p.kind === 'review' ? '검수' : ''} onClick=${() => openLightbox(siteId, r.photos.map((x) => x.id), i)} />`)}</div>` : null}
    </div>`)}
  </section>`;
}

export { navigate };
