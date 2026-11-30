// 폰 홈: 출근, 내 할 일, 공지 / 현장소장 메인
import {
  html, useState, useEffect, Link, navigate, toast, Loading, ErrorBox, CacheNote, SyncBar, useAsync, useInterval,
  fmtTime, fmtDate, openSheet, useBusy, isDesktop, daysSince, ROLE_LABEL, promptSheet, confirmSheet,
} from '../ui.js';
import { cachedGet, POST, GET, api } from '../lib/api.js';
import { enqueue, listOutbox, kick } from '../lib/sync.js';
import { getMe, siteRole, refreshMe } from '../session.js';
import { loadBoot, peekBoot } from '../lib/store.js';
import { SentWorkorders } from '../components/wotrack.js';

export function getMode(siteId) {
  try { return localStorage.getItem(`mode:${siteId}`) || 'work'; } catch { return 'work'; }
}
export function setMode(siteId, m) {
  try { localStorage.setItem(`mode:${siteId}`, m); } catch { /* 사생활 보호 모드 */ }
}

export function getPosition(timeout = 10000) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout, maximumAge: 60000 },
    );
  });
}

export function HomePage({ siteId }) {
  const role = siteRole(siteId);
  const isManager = role === 'manager';
  const [mode, setModeS] = useState(isManager ? getMode(siteId) : 'work');
  const q = useAsync(async () => {
    const [home, out] = await Promise.all([cachedGet(`home:${siteId}`, `/api/sites/${siteId}/home`), listOutbox(siteId)]);
    loadBoot(siteId).catch(() => {}); // 현황판 자료를 미리 받아 둔다(오프라인 대비)
    return { ...home, out };
  }, [siteId]);
  useInterval(() => q.reload(true), 60000);
  useEffect(() => {
    const f = () => q.reload(true);
    window.addEventListener('dowon:synced', f);
    window.addEventListener('dowon:queued', f);
    return () => { window.removeEventListener('dowon:synced', f); window.removeEventListener('dowon:queued', f); };
  }, []);
  if (role === 'master' || role === 'admin') { navigate(`/w/${siteId}/dashboard`, { replace: true }); return null; }
  if (q.loading && !q.data) return html`<${Loading} />`;
  if (q.error && !q.data) return html`<${ErrorBox} error=${q.error} retry=${() => q.reload()} />`;
  const { data } = q.data;
  const out = q.data.out;
  const me = getMe();
  const site = me?.sites?.find((s) => s.id === siteId);
  const switchMode = (m) => { setMode(siteId, m); setModeS(m); };
  return html`<div class="page home">
    <${SyncBar} siteId=${siteId} />
    <header class="top">
      <div class="brand small">DOWON 현장관리</div>
      <div class="top-row"><div>
        <h1>${site?.name || '현장'}</h1>
        <div class="sub">${me?.sites?.length > 1 ? html`<${Link} to="/sites">현장 바꾸기</${Link}> · ` : null}${me?.user?.name} 님 · ${isManager ? '현장소장' : '작업자'} · ${fmtDate(data.today)} ${'일월화수목금토'[new Date(data.today).getDay()]}요일</div>
      </div></div>
    </header>
    <${CacheNote} res=${q.data} />
    ${isManager ? html`<div class="seg">
      <button class=${mode === 'work' ? 'on' : ''} onClick=${() => switchMode('work')}>작업</button>
      <button class=${mode === 'manage' ? 'on' : ''} onClick=${() => switchMode('manage')}>관리</button>
    </div>` : null}
    <${Checkin} siteId=${siteId} att=${data.attendance} out=${out} onDone=${() => q.reload(true)} />
    ${isManager ? html`<${Link} class="btn big block wo-btn" to=${`/s/${siteId}/wo-new`}>＋ 작업지시 올리기</${Link}>` : null}
    ${isManager ? html`<${SentWorkorders} siteId=${siteId} data=${data.wo_sent} />` : null}
    ${isManager ? html`<${Directives} siteId=${siteId} list=${data.directives || []} onDone=${() => q.reload(true)} />` : null}
    ${isManager ? html`<${Link} class="navcard" to=${`/s/${siteId}/stats`}><b>현황·통계</b><span>총 세대 · 타입별·동별 완료/잔여</span></${Link}>` : null}
    <${NoticeGate} siteId=${siteId} notices=${data.notices} att=${data.attendance} out=${out} onAck=${() => q.reload(true)} />
    ${mode === 'manage' && isManager ? html`<${ManagerMain} siteId=${siteId} counts=${data.manager} />` : html`<${WorkerMain} siteId=${siteId} data=${data} out=${out} />`}
    <${Notices} siteId=${siteId} notices=${data.notices} />
    <footer class="foot">
      <${Link} to=${`/s/${siteId}/sync`}>폰 보관함</${Link}> ·
      <${Link} to="/account">내 정보</${Link}> ·
      <a href="#" onClick=${async (e) => { e.preventDefault(); await logout(); }}>로그아웃</a>
    </footer>
  </div>`;
}

export async function logout() {
  const out = await listOutbox();
  const left = out.filter((o) => o.status === 'pending' || o.status === 'sending').length;
  if (left) {
    toast(`아직 보내지 못한 기록이 ${left}건 있습니다. 전파가 되는 곳에서 다 보낸 뒤 로그아웃하세요.`, 'warn', 6000);
    return;
  }
  try { await POST('/api/logout'); } catch { /* 이미 끊김 */ }
  location.href = '/welcome';
}

function Checkin({ siteId, att, out, onDone }) {
  const [busy, run] = useBusy();
  const queued = out.find((o) => o.type === 'checkin' && (o.status === 'pending' || o.status === 'sending'));
  const press = () => run(async () => {
    toast('위치를 확인하는 중…', 'info', 2500);
    const pos = await getPosition();
    await enqueue(siteId, 'checkin', pos || {});
    window.dispatchEvent(new Event('dowon:queued'));
    toast(pos ? '출근을 보관했습니다. 전파가 되면 바로 보냅니다.' : '위치를 읽지 못해 「출근 신청」으로 보냅니다. 현장소장이 승인합니다.', 'ok', 4500);
    onDone();
  });
  if (queued) return html`<div class="card checkin wait"><b>출근 보관됨 ${fmtTime(queued.client_time)}</b><div class="muted small">전파가 되면 자동으로 보냅니다</div></div>`;
  if (!att) {
    return html`<button class="checkin-btn" disabled=${busy} onClick=${press}><b>출근</b><span>하루 한 번 · 현장 안이면 자동 승인</span></button>`;
  }
  if (att.status === 'approved') return html`<div class="card checkin ok"><b>출근 완료 ${fmtTime(att.at).replace('오늘 ', '')}</b><div class="muted small">${att.distance_m !== null ? `현장에서 ${att.distance_m}m · 위치 확인` : '현장소장 승인'}</div></div>`;
  if (att.status === 'pending') return html`<div class="card checkin wait"><b>출근 신청 ${fmtTime(att.at).replace('오늘 ', '')}</b><div class="muted small">위치 확인 안 됨 · 현장소장 확인 대기 (완료는 올릴 수 있습니다)</div></div>`;
  return html`<div class="card checkin bad"><b>출근 신청이 반려되었습니다</b><div class="muted small">${att.note || '현장소장에게 문의하세요.'} 반려되면 완료를 올릴 수 없습니다.</div>
    <button class="btn" disabled=${busy} onClick=${press}>다시 출근 신청</button></div>`;
}

function NoticeGate({ siteId, notices, att, out, onAck }) {
  const boot = useAsync(() => peekBoot(siteId), [siteId]);
  const force = boot.data?.data?.site?.force_notice_ack;
  const acking = new Set(out.filter((o) => o.type === 'notice_ack').map((o) => o.payload.notice_id));
  const unacked = (notices || []).filter((n) => !n.acked_at && !acking.has(n.id));
  const checkedIn = att || out.some((o) => o.type === 'checkin');
  useEffect(() => {
    if (!force || !checkedIn || !unacked.length) return;
    const n = unacked[0];
    openSheet((close) => html`<div class="notice-full">
      <div class="badge-line">공지 · ${n.by} · ${fmtTime(n.created_at)}</div>
      <h3>${n.title}</h3><div class="pre">${n.body}</div>
      <div class="sheet-actions"><button class="btn big primary" onClick=${() => close(true)}>확인했습니다</button></div>
    </div>`).then(async (ok) => {
      if (ok) {
        await enqueue(siteId, 'notice_ack', { notice_id: n.id });
        onAck();
      }
    });
  }, [force, checkedIn, unacked.map((n) => n.id).join()]);
  return null;
}

function Notices({ siteId, notices }) {
  if (!notices?.length) return html`<section><h2>공지</h2><div class="muted small">공지가 없습니다.</div></section>`;
  return html`<section><h2>공지</h2>${notices.slice(0, 5).map((n) => html`<details class="card notice">
    <summary><b>${n.title}</b> <span class="muted small">${n.by} · ${fmtTime(n.created_at)}</span>${!n.acked_at ? html` <span class="new">새</span>` : null}</summary>
    <div class="pre">${n.body}</div>
    ${!n.acked_at ? html`<button class="btn" onClick=${async () => { await enqueue(siteId, 'notice_ack', { notice_id: n.id }); toast('확인했습니다.', 'ok'); window.dispatchEvent(new Event('dowon:queued')); }}>확인했습니다</button>` : null}
  </details>`)}</section>`;
}

function WorkerMain({ siteId, data, out }) {
  // 보낸(보관한) 동작으로 이미 처리한 할 일은 숨긴다
  // (할 일이 생긴 뒤에 보낸 것만 — 예전에 보낸 완료가 새 보완 요청을 가리면 안 된다)
  const doneAt = new Map();
  for (const o of out) {
    if (o.status === 'rejected') continue;
    const k = o.type === 'complete' ? `u|${o.payload.unit_id}|${o.payload.process_id}` : o.type === 'wo_complete' ? `w|${o.payload.workorder_id}` : null;
    if (k) doneAt.set(k, Math.max(doneAt.get(k) || 0, o.client_time || o.created_at || 0));
  }
  const after = (k, t) => (doneAt.get(k) || 0) > (t.at || 0);
  const todos = data.todos.filter((t) => !(t.unit_id && t.process_id && !t.workorder_id && after(`u|${t.unit_id}|${t.process_id}`, t)) && !(t.workorder_id && after(`w|${t.workorder_id}`, t)));
  const label = { fix: '보완 요청', allowed: '작업 가능', wo: '작업지시' };
  return html`
    <section><h2>내 할 일 <span class="cnt">${todos.length}</span></h2>
      ${todos.length === 0 ? html`<div class="muted small">새 할 일이 없습니다. 세대 작업은 공사현황판에서 시작합니다.</div>` : null}
      ${todos.map((t) => html`<${Link} class=${'todo ' + t.kind + (t.urgent ? ' urgent' : '')} key=${t.kind + t.id}
          to=${t.workorder_id ? `/s/${siteId}/wo/${t.workorder_id}` : `/s/${siteId}/u/${t.unit_id}?p=${t.process_id}`}>
        <div class="todo-h"><b>${label[t.kind]}</b>${t.is_new ? html`<span class="new">새</span>` : null}${t.urgent ? html`<span class="urgent-b">긴급</span>` : null}
          <span class="due">${t.due_date ? `${fmtDate(t.due_date)}까지` : ''}</span></div>
        <div class="todo-u">${t.unit || ''}${t.process ? ` · ${t.process}` : ''}</div>
        <div class="todo-t">${t.kind === 'allowed' ? `${t.reason} → ${t.text}` : t.text}</div>
        <div class="todo-age">${t.by} · ${daysSince(t.at) === 0 ? '오늘' : `${daysSince(t.at)}일 지남`}</div>
      </${Link}>`)}
    </section>
    <${Link} class="navcard" to=${`/s/${siteId}/board`}><b>공사현황판</b><span>동 → 세대</span></${Link}>
    <${Link} class="navcard" to=${`/s/${siteId}/records`}><b>내 작업 기록</b><span>확정 수량 · 검수 대기</span></${Link}>`;
}

// 관리자(본사)가 보낸 전달사항: 안 읽은 것 먼저, 「확인했습니다」 + 답장
function Directives({ siteId, list, onDone }) {
  const [busy, run] = useBusy();
  const unread = list.filter((d) => !d.mine_read);
  if (!list.length) return null;
  const open = (d) => run(async () => {
    const reply = await promptSheet({
      title: d.title, label: '답장 (선택)', required: false, multiline: true, ok: '확인했습니다',
      extra: html`<div class="pre card">${d.body}</div><div class="muted small">${d.by} · ${fmtTime(d.created_at)}${d.due_date ? ` · ${fmtDate(d.due_date)}까지` : ''}</div>`,
    });
    if (reply === undefined) return;
    await enqueue(siteId, 'directive_ack', { directive_id: d.id, reply });
    toast('확인을 보냈습니다.', 'ok');
    onDone();
  });
  return html`<section><h2>관리자 전달사항 ${unread.length ? html`<span class="cnt">${unread.length}</span>` : null}</h2>
    ${list.slice(0, 5).map((d) => html`<button type="button" class=${'todo directive-todo' + (d.mine_read ? ' read' : '')} disabled=${busy} onClick=${() => open(d)}>
      <div class="todo-h"><b>${d.title}</b>${!d.mine_read ? html`<span class="new">새</span>` : null}${d.urgent ? html`<span class="urgent-b">긴급</span>` : null}<span class="due">${d.due_date ? `${fmtDate(d.due_date)}까지` : ''}</span></div>
      <div class="todo-t">${d.body}</div>
      <div class="todo-age">${d.by} · ${daysSince(d.created_at) === 0 ? '오늘' : `${daysSince(d.created_at)}일 지남`}${d.mine_read ? ' · ✓ 확인함' : ''}</div>
    </button>`)}
    <${Link} class="small" to=${`/s/${siteId}/directives`}>전달사항 모두 보기</${Link}></section>`;
}

function ManagerMain({ siteId, counts }) {
  const [busy, run] = useBusy();
  if (!counts) return null;
  const tile = (label, n, tab, warn) => html`<${Link} class=${'tile' + (warn && n ? ' warn' : '')} to=${`/s/${siteId}/queue/${tab}`}><span>${label}</span><b>${n}</b></${Link}>`;
  const setLoc = () => run(async () => {
    const pos = await getPosition(15000);
    if (!pos) { toast('위치를 읽지 못했습니다. 위치 권한을 허용해 주세요.', 'bad'); return; }
    await enqueue(siteId, 'site_location', pos);
    toast(`현장 위치를 등록했습니다 (오차 ${pos.accuracy}m).`, 'ok');
  });
  return html`
    <section><h2>오늘 처리할 것</h2>
      <div class="tiles">
        ${tile('검수 대기', counts.review, 'review')}
        ${tile('작업불가', counts.blocked, 'blocked', true)}
        ${tile('보완 완료', counts.redone, 'redone')}
        ${tile('작업지시 완료 확인', counts.wo_review, 'wo?f=review')}
        ${counts.wo_unacked ? tile('작업지시 미확인', counts.wo_unacked, 'wo?f=unacked', true) : null}
        ${counts.wo_overdue ? tile('작업지시 기한 지남', counts.wo_overdue, 'wo?f=overdue', true) : null}
        ${tile('출근 신청', counts.attendance_pending, 'attendance', true)}
        ${counts.join_pending ? tile('가입 요청', counts.join_pending, 'join', true) : null}
      </div>
    </section>
    <${Link} class="navcard" to=${`/s/${siteId}/board`}><b>공사현황판</b><span>세대를 골라 검수·지시</span></${Link}>
    <div class="card"><div class="row-between"><b>진행 중인 지시</b><b>${counts.fix_open + counts.allowed_open + counts.wo_open}</b></div>
      <div class="muted small">보완 요청 ${counts.fix_open} · 작업 가능 ${counts.allowed_open} · 작업지시 ${counts.wo_open}</div></div>
    <div class="card"><b>오늘 현장</b>
      <div class="kv"><span>출근</span><b>승인 ${counts.today_attendance} · 신청 ${counts.today_attendance_pending}</b></div>
      <div class="kv"><span>오늘 완료</span><b>${counts.today_complete}</b></div>
      <div class="kv"><span>오늘 확정</span><b>${counts.today_confirm}</b></div>
    </div>
    <${Link} class="btn big primary block" to=${`/s/${siteId}/queue/review`}>검수하러 가기</${Link}>
    <${Link} class="btn big block" to=${`/s/${siteId}/notice-new`}>공지 올리기</${Link}>
    <div class="row-center small">
      <${Link} to=${`/w/${siteId}/dashboard`}>PC 화면으로 보기 (현장 대시보드)</${Link}> ·
      <a href="#" onClick=${(e) => { e.preventDefault(); setLoc(); }}>${busy ? '위치 확인 중…' : '지금 위치를 현장 위치로 등록'}</a>
    </div>`;
}

export function SitesPage() {
  const me = getMe();
  const [code, setCode] = useState('');
  const [, setTick] = useState(0);
  // 승인을 기다리는 중이면 15초마다 다시 확인 → 승인되면 현장이 바로 나타난다
  useInterval(() => { if (getMe()?.pending?.length) refreshMe().then(() => setTick((t) => t + 1)).catch(() => {}); }, 15000);
  const [busy, run] = useBusy();
  if (!me) return html`<${Loading} />`;
  const go = (e) => {
    e.preventDefault();
    const c = code.trim().replace(/^.*\/join\//, '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (c.length < 4) { toast('현장 코드나 가입 링크를 넣어 주세요.', 'warn'); return; }
    navigate(`/join/${c}`);
  };
  const cancel = (p) => run(async () => {
    if (!(await confirmSheet({ title: `${p.name} 참여 요청을 취소할까요?`, ok: '요청 취소' }))) return;
    await api('DELETE', `/api/me/join/${p.site_id}`);
    await refreshMe();
    setTick((t) => t + 1);
  });
  return html`<div class="page">
    <header class="top"><div class="brand small">DOWON 현장관리</div><h1>현장 고르기</h1><div class="sub">${me.user.name} 님</div></header>
    ${me.sites.map((s) => html`<${Link} class="navcard" to=${s.role === 'master' || s.role === 'admin' || (isDesktop() && s.role === 'manager') ? `/w/${s.id}/dashboard` : `/s/${s.id}`}>
      <b>${s.name}</b><span>${s.trade} · ${ROLE_LABEL[s.role]}${s.join_pending ? html` · <b class="tx-bad">가입 요청 ${s.join_pending}</b>` : ''}</span></${Link}>`)}
    ${(me.pending || []).length ? html`<section><h2>승인 기다리는 중</h2>
      ${me.pending.map((p) => html`<div class="card row-between"><div><b>${p.name}</b><div class="muted small">${{ worker: '작업자로', manager: '현장소장으로', admin: '관리자(본사)로' }[p.wish_role] || '작업자로'} 요청 · ${fmtTime(p.status_at)}</div><div class="muted small">승인되면 위에 바로 나타납니다.</div></div>
        <button class="btn sm ghost" disabled=${busy} onClick=${() => cancel(p)}>요청 취소</button></div>`)}</section>` : null}
    ${me.sites.length === 0 && !(me.pending || []).length ? html`<div class="card">아직 들어간 현장이 없습니다. 현장소장에게 받은 <b>현장 코드</b>나 <b>가입 링크</b>로 참여하세요.</div>` : null}
    <section class="card"><h2>현장 참여하기</h2>
      <form class="row-gap" onSubmit=${go}><input class="code-in" value=${code} onInput=${(e) => setCode(e.target.value)} placeholder="현장 코드 또는 가입 링크" autocapitalize="characters" />
        <button class="btn primary">다음</button></form>
      <p class="muted small">현장 코드는 현장소장이나 마스터에게 받습니다.</p></section>
    ${me.user.is_master ? html`<${Link} class="btn big block" to="/w">전체 현장 (마스터)</${Link}>` : null}
    <footer class="foot"><${Link} to="/account">내 정보</${Link}> · <a href="#" onClick=${(e) => { e.preventDefault(); logout(); }}>로그아웃</a></footer>
  </div>`;
}

export function kickSync() { kick(0); }
