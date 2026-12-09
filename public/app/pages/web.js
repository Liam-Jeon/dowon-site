// 웹 관리 페이지 (현장소장·마스터)
import {
  html, useState, useEffect, Link, navigate, toast, Loading, ErrorBox, useAsync, Tabs, Photo, openLightbox, openSheet,
  confirmSheet, promptSheet, fmtTime, fmtDate, num1, won, pct, useBusy, useInterval, StatusText, copyText, qs, daysSince, ROLE_LABEL, josa,
} from '../ui.js';
import { GET, POST, PUT, download, api } from '../lib/api.js';
import { enqueueAndWait } from '../lib/sync.js';
import { loadBoot, boardState, F } from '../lib/store.js';
import { Grid, Legend, dongsOf, enabledProcs, searchUnits, gongguOf } from '../components/grid.js';
import { ConfirmSheet, FixSheet } from './unit.js';
import { getMe, siteRole, refreshMe } from '../session.js';
import { logout } from './home.js';
import { JoinRequests, editProcesses } from '../components/members.js';
import { AssigneeChips, FlagBadge, SummaryLine, WO_FILTERS, filterWo, countWo } from '../components/wotrack.js';

async function act(siteId, type, payload, okMsg) {
  const r = await enqueueAndWait(siteId, type, payload);
  if (r.ok === false) { toast(r.error, 'bad', 6000); return false; }
  if (r.ok === null) { toast(r.error, 'warn', 6000); return true; }
  if (okMsg) toast(okMsg, 'ok');
  return true;
}

// ───────────────────────── 틀 ─────────────────────────

const SEL_NAME = { user: '찍은 사람', type: '처리 내용', requester: '요청자', worker: '작업자', reviewer: '처리자', dong: '동', floor: '층', process: '소공정', kind: '사진 종류', by: '찍은 사람', source: '사진 출처', warn: '경고' };

export function WebLayout({ siteId, active, children }) {
  const me = getMe();
  const role = siteRole(siteId);
  const site = me?.sites?.find((s) => s.id === siteId);
  // 비슷한 화면은 한 메뉴로 묶고, 묶인 화면은 위쪽 작은 탭으로 오간다
  const groups = [
    ['dashboard', '대시보드', [['dashboard', '요약'], ['stats', '현황·통계']]],
    ['units', '세대 현황', [['units', '세대 현황']]],
    ['inbox', '처리함', [['inbox', '처리함'], ...(role === 'manager' ? [['wo-new', '＋ 작업지시']] : [])]],
    ['talk', '소통', [['directives', '전달사항'], ['attendance', '출근·공지']]],
    ['album', '사진', [['album', '사진 앨범']]],
    ...(role === 'master' ? [['money', '정산', [['contract', '시공비'], ['payroll', '인건비·데이터']]]] : []),
    ...(role === 'master' ? [['setup', '설정', [['settings', '현장·공정'], ['setup-units', '세대·물량'], ['members', '구성원·단가']]]]
      : role === 'manager' ? [['setup', '구성원', [['members', '구성원·가입 요청']]]] : []),
  ];
  const curGroup = groups.find((g) => g[2].some(([k]) => k === active)) || groups[0];
  const badge = (k) => (k === 'members' && site?.join_pending ? html` <b class="nav-badge">${site.join_pending}</b>` : null);
  return html`<div class="web">
    <aside class="side">
      <div class="brand">DOWON 현장관리</div>
      ${me?.user?.is_master ? html`<${Link} class="side-all" to="/w">← 전체 현장</${Link}>` : null}
      <select class="site-sel" aria-label="현장 고르기" value=${siteId} onChange=${(e) => navigate(`/w/${e.target.value}/dashboard`)}>
        ${(me?.sites || []).filter((s) => s.role !== 'worker').map((s) => html`<option value=${s.id}>${s.name}</option>`)}
      </select>
      <nav>${groups.map(([g, t, subs]) => html`<${Link} class=${curGroup[0] === g ? 'on' : ''} aria-current=${curGroup[0] === g ? 'page' : null} to=${`/w/${siteId}/${subs[0][0]}`}>${t}${subs.map(([k]) => badge(k))}</${Link}>`)}</nav>
      <div class="side-foot">
        ${role === 'manager' ? html`<${Link} to=${`/s/${siteId}`}>폰 화면</${Link}>` : null}
        ${role === 'admin' ? html`<span class="muted small">관리자는 보기·전달사항·공지만 합니다</span>` : null}
        <${Link} to="/account">내 정보</${Link}>
        <a href="#" onClick=${(e) => { e.preventDefault(); logout(); }}>로그아웃</a>
        <div class="muted small">${me?.user?.name} · ${ROLE_LABEL[role] || ''}</div>
      </div>
    </aside>
    <main class="main"><div class="crumb">${site?.name || ''}</div>
      ${curGroup[2].length > 1 ? html`<nav class="subnav" aria-label=${curGroup[1]}>${curGroup[2].map(([k, t]) => html`<${Link} class=${active === k ? 'on' : ''} aria-current=${active === k ? 'page' : null} to=${`/w/${siteId}/${k}`}>${t}${badge(k)}</${Link}>`)}</nav>` : null}
      ${children}</main>
  </div>`;
}

// ───────────────────────── 전체 현장 (마스터) ─────────────────────────

export function OverviewPage() {
  const q = useAsync(() => GET('/api/overview'), []);
  const [f, setF] = useState({ name: '', trade: '주방가구', address: '', settle_day: 21 });
  const [busy, run] = useBusy();
  const me = getMe();
  if (q.loading && !q.data) return html`<${Loading} />`;
  if (q.error) return html`<${ErrorBox} error=${q.error} retry=${() => q.reload()} />`;
  const create = () => run(async () => {
    const r = await POST('/api/sites', f);
    await refreshMe();
    toast('현장을 개설했습니다. 「현장 준비」 순서대로 채워 주세요.', 'ok', 5000);
    navigate(`/w/${r.id}/dashboard`);
  });
  return html`<div class="web"><aside class="side"><div class="brand">DOWON 현장관리</div>
      <nav><${Link} class="on" to="/w">전체 현장</${Link}><${Link} to="/w/users">전체 회원</${Link}></nav>
      <div class="side-foot"><${Link} to="/account">내 정보</${Link}><a href="#" onClick=${(e) => { e.preventDefault(); logout(); }}>로그아웃</a><div class="muted small">${me?.user?.name} · 마스터</div></div></aside>
    <main class="main">
      <h1>전체 현장</h1>
      <div class="site-cards">${q.data.sites.map((s) => html`<${Link} class="site-card" to=${`/w/${s.id}/dashboard`}>
        <div class="row-between"><b>${s.name}</b><span class="muted small">${s.trade}</span></div>
        <div class="big-num">${pct(s.progress)}</div><div class="bar"><i style=${`width:${s.progress * 100}%`} /></div>
        <div class="muted small">확정 ${s.confirmed}/${s.total} · 세대 ${s.unit_count} · 구성원 ${s.members}</div>
        <div class="small">검수 대기 <b>${s.counts.review}</b> · 작업불가 <b class=${s.counts.blocked ? 'tx-bad' : ''}>${s.counts.blocked}</b> · 지시 <b>${s.counts.wo_open + s.counts.wo_review}</b> · 주의 세대 <b class=${s.attention ? 'tx-fix' : ''}>${s.attention}</b></div>
      </${Link}>`)}
        ${q.data.sites.length === 0 ? html`<div class="card">아직 현장이 없습니다. 아래에서 첫 현장을 개설하세요.</div>` : null}
      </div>
      <section class="card form-card"><h2>현장 개설</h2>
        <div class="form-grid">
          <label class="field"><span>현장 이름</span><input value=${f.name} onInput=${(e) => setF({ ...f, name: e.target.value })} placeholder="예: OO아파트 주방가구" /></label>
          <label class="field"><span>공종</span><select value=${f.trade} onChange=${(e) => setF({ ...f, trade: e.target.value })}>${q.data.presets.map((p) => html`<option>${p}</option>`)}</select></label>
          <label class="field"><span>주소</span><input value=${f.address} onInput=${(e) => setF({ ...f, address: e.target.value })} /></label>
          <label class="field"><span>정산 시작일</span><select value=${f.settle_day} onChange=${(e) => setF({ ...f, settle_day: +e.target.value })}>${Array.from({ length: 28 }, (_, i) => html`<option value=${i + 1}>매월 ${i + 1}일부터 한 달</option>`)}</select></label>
        </div>
        <p class="muted small">공종을 고르면 소공정이 미리 채워집니다(주방가구 = 양중 → 설치 → 상판 → 마감 · 마루 = 양중 → 설치 → 보양 · 세라믹 = 양중 → 시공 → 줄눈·코킹 → 보양). 이름·순서·단가는 현장 설정에서 고칩니다.</p>
        <button class="btn primary" disabled=${busy || !f.name.trim()} onClick=${create}>현장 개설</button>
      </section>
      <${Trash} onChange=${() => q.reload(true)} />
    </main></div>`;
}

// ───────────────────────── 대시보드 ─────────────────────────

export function DashboardPage({ siteId }) {
  const q = useAsync(() => GET(`/api/sites/${siteId}/dashboard`), [siteId]);
  useInterval(() => q.reload(true), 60000);
  const d = q.data;
  return html`<${WebLayout} siteId=${siteId} active="dashboard">
    <div class="row-between"><h1>현장 대시보드</h1><span class="muted small">1분마다 새로 읽습니다 ${q.loading ? '· 읽는 중' : ''}</span></div>
    ${!d ? (q.error ? html`<${ErrorBox} error=${q.error} retry=${() => q.reload()} />` : html`<${Loading} />`) : html`
    ${siteRole(siteId) === 'master' && d.setup?.some((x) => !x.done) ? html`<section class="card setup-card"><h2>현장 준비 <small class="muted">${d.setup.filter((x) => x.done).length}/${d.setup.length}</small></h2>
      <ol class="setup-list">${d.setup.map((x) => html`<li class=${x.done ? 'done' : ''}><span class="mark" aria-hidden="true">${x.done ? '✓' : ''}</span>
        ${x.done ? html`<span>${x.label}</span>` : html`<${Link} to=${`/w/${siteId}/${x.to}`}>${x.label} ›</${Link}>`}</li>`)}</ol>
      <p class="muted small">다 채우면 이 칸은 사라집니다.</p></section>` : null}
    <div class="kpis">
      <div><span>전체 진행률 (확정)</span><b>${pct(d.progress)}</b><small>확정 ${d.confirmed} / ${d.total}</small></div>
      <div><span>오늘 완료</span><b>${d.counts.today_complete}</b></div>
      <div><span>오늘 확정</span><b>${d.counts.today_confirm}</b></div>
      <div><span>오늘 출근 (신청)</span><b>${d.counts.today_attendance} (${d.counts.today_attendance_pending})</b></div>
    </div>
    <div class="two-col">
      <section class="card"><h2>소공정별 진행률</h2>
        ${d.per_process.map((p) => html`<div class="pbar"><div class="row-between"><b>${p.name}</b><span class="small">확정 ${pct(p.total ? p.confirmed / p.total : 0)} · 완료 ${pct(p.total ? p.completed / p.total : 0)}</span></div>
          <div class="bar2"><i class="c" style=${`width:${p.total ? (p.confirmed / p.total) * 100 : 0}%`} /><i class="d" style=${`width:${p.total ? ((p.completed - p.confirmed) / p.total) * 100 : 0}%`} /></div></div>`)}
        <div class="muted small">진한 파랑 = 확정, 연한 파랑 = 완료(검수 대기). 해당 없음은 분모에서 뺍니다.</div>
        <h2>속도</h2>
        <div class="kv"><span>최근 7일 일평균 확정</span><b>${d.speed.avg7}건</b></div>
        <div class="kv"><span>남은 세대 소공정</span><b>${d.speed.remaining}건</b></div>
        <div class="kv"><span>예상 남은 일수</span><b>${d.speed.eta_days === null ? '-' : `약 ${d.speed.eta_days}일`}</b></div>
        <div class="spark">${d.trend.map((t) => html`<i title=${`${t.date} 확정 ${t.confirmed}`} style=${`height:${Math.min(100, t.confirmed * 100 / Math.max(1, ...d.trend.map((x) => x.confirmed)))}%`} />`)}</div>
        <div class="muted small">최근 14일 확정 건수</div>
      </section>
      <section class="card"><h2>미처리</h2>
        ${[
    ['검수 대기', d.counts.review, d.oldest.review ? `가장 오래된 것 ${d.oldest.review.days}일 (${d.oldest.review.unit})` : '', 'inbox/review'],
    ['작업불가', d.counts.blocked, d.oldest.block ? `${d.oldest.block.reason} · ${d.oldest.block.days}일` : '', 'inbox/blocked', true],
    ['보완 완료', d.counts.redone, '재검수 필요', 'inbox/review'],
    ['작업지시 완료 확인', d.counts.wo_review, '완료가 올라온 작업지시', 'inbox/wo'],
    ['보완 요청·작업 가능 중', d.counts.fix_open + d.counts.allowed_open, `작업자 처리 대기 · 보완 요청 ${d.counts.fix_open} · 작업 가능 ${d.counts.allowed_open}`, 'inbox/history', true],
    ['작업지시 진행 중', d.counts.wo_open, '작업자 처리 대기', 'inbox/wo'],
    ['출근 신청', d.counts.attendance_pending, '현장소장 승인 대기', 'attendance', true],
    ['주의 세대', d.attention.length, '아래 목록', 'units', true],
  ].map(([t, n, s, to, warn]) => html`<${Link} class="mrow" to=${`/w/${siteId}/${to}`}><b>${t}</b><span class="muted small">${s}</span><b class=${warn && n ? 'tx-bad' : ''}>${n}</b></${Link}>`)}
        <h2>주의 세대</h2>
        <div class="muted small">보완 요청 2회 이상, 작업불가 7일 이상, 확정 대기 7일 이상</div>
        ${d.attention.length === 0 ? html`<div class="muted small">없습니다.</div>` : d.attention.slice(0, 30).map((a) => html`<${Link} class="mrow" to=${`/w/${siteId}/units?unit=${a.unit_id}`}><b>${a.unit}</b><span class="small">${a.reasons.join(' · ')}</span></${Link}>`)}
      </section>
    </div>`}
  </${WebLayout}>`;
}

// ───────────────────────── 세대 현황 ─────────────────────────

export function UnitsStatusPage({ siteId }) {
  const [tick, setTick] = useState(0);
  const q = useAsync(async () => { await loadBoot(siteId, { force: true }); return boardState(siteId); }, [siteId, tick]);
  const att = useAsync(() => GET(`/api/sites/${siteId}/dashboard`).then((d) => new Set(d.attention.map((a) => a.unit_id))), [siteId, tick]);
  const [dong, setDong] = useState(null);
  const [pid, setPid] = useState('all');
  const [unit, setUnit] = useState(qs().unit || null);
  const [search, setSearch] = useState('');
  useInterval(() => setTick((t) => t + 1), 60000);
  const st = q.data;
  let body;
  if (!st) body = q.error ? html`<${ErrorBox} error=${q.error} />` : html`<${Loading} />`;
  else {
    const dongs = dongsOf(st.boot);
    const u0 = unit ? st.boot.data.units.find((u) => u[0] === unit) : null;
    const dg = dong || u0?.[1] || dongs[0];
    const procs = enabledProcs(st.boot);
    const onSearch = (e) => {
      e.preventDefault();
      const r = searchUnits(st.boot, search);
      if (r.length === 1) { setDong(r[0][1]); setUnit(r[0][0]); } else toast(r.length ? `${r.length}세대가 맞습니다. 더 정확히 적어 주세요.` : '찾지 못했습니다.', 'warn');
    };
    body = html`<div class="units-wrap">
      <div class="units-left">
        <div class="row-between"><div class="dongs">${dongs.map((d) => html`<button class=${d === dg ? 'on' : ''} onClick=${() => setDong(d)}>${d}동${gongguOf(st.boot, d) ? html`<small class="gg">${gongguOf(st.boot, d)}</small>` : null}</button>`)}</div>
          <form onSubmit=${onSearch}><input type="search" class="search-sm" placeholder="1503, 101 1503, 1011503" value=${search} onInput=${(e) => setSearch(e.target.value)} /></form></div>
        <${Tabs} value=${pid} onChange=${setPid} items=${[{ value: 'all', label: '전체' }, ...procs.map((p) => ({ value: p.id, label: p.name }))]} />
        <${Legend} />
        ${dg ? html`<${Grid} boot=${st.boot} map=${st.map} dong=${dg} processId=${pid} onPick=${(u) => setUnit(u[0])} selected=${unit} showExcluded=${true} attention=${att.data} />` : html`<div class="card">세대가 없습니다. 세대 구성에서 넣어 주세요.</div>`}
      </div>
      <div class="units-right">${unit ? html`<${UnitPanel} siteId=${siteId} unitId=${unit} key=${unit + tick} onChange=${() => setTick((t) => t + 1)} />` : html`<div class="card muted">세대 칸을 누르면 요약과 진행 기록이 여기에 나옵니다.</div>`}</div>
    </div>`;
  }
  return html`<${WebLayout} siteId=${siteId} active="units"><h1>세대 현황</h1>${body}</${WebLayout}>`;
}

export function UnitPanel({ siteId, unitId, onChange }) {
  const role = siteRole(siteId);
  const q = useAsync(() => GET(`/api/sites/${siteId}/units/${unitId}`), [unitId]);
  const boot = useAsync(() => loadBoot(siteId), [siteId]);
  const [filter, setFilter] = useState('all');
  const [busy, run] = useBusy();
  if (!q.data || !boot.data) return html`<div class="card">${q.error ? q.error.message : html`<${Loading} />`}</div>`;
  const d = q.data;
  const members = boot.data.data.members;
  const reload = () => { q.reload(true); onChange?.(); };
  const label = `${d.unit.dong}-${d.unit.ho}`;
  const doConfirm = (it) => run(async () => {
    const shares = await openSheet((close) => html`<${ConfirmSheet} title=${`${label} ${josa(it.name, '을', '를')} 확정할까요?`} item=${it} members=${members} close=${close} />`);
    if (!shares) return;
    if (await act(siteId, 'confirm', { unit_id: unitId, process_id: it.process_id, via_web: true, shares: shares.map((s) => ({ user_id: s.user_id, alloc: s.alloc === '' ? null : Number(s.alloc) })) }, '확정했습니다. 기록에 「웹 확정, 검수 사진 없음」이 남습니다.')) reload();
  });
  const doFix = (it) => run(async () => {
    const r = await openSheet((close) => html`<${FixSheet} title=${`${label} ${it.name} 보완 요청`} close=${close} />`);
    if (r && await act(siteId, 'fix_request', { unit_id: unitId, process_id: it.process_id, content: r.content, due: r.due }, '보완 요청을 보냈습니다.')) reload();
  });
  const doCancel = (it) => run(async () => {
    const reason = await promptSheet({ title: `${label} ${it.name} 확정 취소`, label: '사유 (필수)', ok: '확정 취소' });
    if (reason && await act(siteId, 'confirm_cancel', { unit_id: unitId, process_id: it.process_id, reason }, '확정을 취소했습니다.')) reload();
  });
  const doAllow = (it) => run(async () => {
    const memo = await promptSheet({ title: `${label} ${it.name} 작업 가능`, label: '협의 내용 (한 줄)', ok: '작업 가능 보내기' });
    if (memo && await act(siteId, 'allow_work', { block_id: it.block.id, memo, unit_id: unitId, process_id: it.process_id }, '작업 가능을 보냈습니다.')) reload();
  });
  const doNa = (it) => run(async () => {
    const reason = await promptSheet({ title: `${it.name} ${it.na ? '해당 없음 해제' : '해당 없음 지정'}`, label: '사유', required: false, ok: it.na ? '해제' : '해당 없음으로' });
    if (reason === undefined) return;
    await PUT(`/api/sites/${siteId}/na`, { unit_id: unitId, process_id: it.process_id, na: !it.na, reason });
    toast('바꿨습니다.', 'ok');
    reload();
  });
  const doExclude = () => run(async () => {
    const ex = !d.unit.excluded;
    const reason = await promptSheet({ title: ex ? '세대 제외' : '제외 해제', label: '사유', required: false, ok: ex ? '제외' : '해제', extra: html`<div class="muted small">세대는 지우지 않고 「제외」로 둡니다. 기록은 그대로 남습니다.</div>` });
    if (reason === undefined) return;
    await PUT(`/api/sites/${siteId}/units/${unitId}`, { excluded: ex, reason });
    reload();
  });
  const doMemo = () => run(async () => {
    const text = await promptSheet({ title: `${label} 메모`, label: '메모', multiline: true, ok: '남기기' });
    if (text && await act(siteId, 'memo', { unit_id: unitId, text }, '메모를 남겼습니다.')) reload();
  });
  let rows = d.history;
  if (filter === 'photo') rows = rows.filter((r) => r.photos.length);
  if (filter === 'wo') rows = rows.filter((r) => r.workorder_id || ['fix_request', 'allow_work', 'block'].includes(r.type));
  return html`<div class="card unit-panel">
    <div class="row-between"><h2>${label} <small class="muted">${[d.unit.type, d.unit.struct_opt, d.unit.color, d.unit.gonggu].filter(Boolean).join(' · ')}</small></h2>
      <div class="small">${role === 'admin' ? null : html`<${Link} to=${`/w/${siteId}/wo-new?unit=${unitId}`}>작업지시</${Link}> · <button class="link" onClick=${doMemo}>메모</button>`}${role === 'master' ? html` · <button class="link" onClick=${doExclude}>${d.unit.excluded ? '제외 해제' : '세대 제외'}</button>` : null}</div></div>
    ${d.unit.excluded ? html`<div class="tx-bad small">제외된 세대</div>` : null}
    <div class="muted small">보완 ${d.items.reduce((a, b) => a + b.fix_count, 0)}회 · 사진 ${d.items.reduce((a, b) => a + b.photo_count, 0)}장 · 열린 지시 ${d.workorders.length}</div>
    <table tabindex="0" class="tbl compact"><tbody>${d.items.map((it) => html`<tr>
      <td><b>${it.name}</b>${it.unit === '세대' ? null : html`<div class="muted small">${it.qty === null ? '물량 미등록' : `${num1(it.qty)}${it.unit}`}</div>`}</td>
      <td><${StatusText} status=${it.status} na=${it.na} />${it.confirmation ? html`<div class="small">${fmtDate(it.confirmation.date)} · ${it.confirmation.by}${it.confirmation.via_web ? ' (웹)' : ''} · <b class="age-t">확정 후 ${daysSince(it.confirmation.at)}일</b></div>` : null}
        ${it.status === 1 && it.completed_at ? html`<div class="small age-t">완료 ${daysSince(it.completed_at)}일 지남</div>` : null}
        ${it.fix ? html`<div class="small tx-fix">※ ${it.fix.status === 'open' ? '보완 요청 중' : '보완 완료'} · ${it.fix.content}</div>` : null}
        ${it.block ? html`<div class="small tx-bad">× ${it.block.status === 'open' ? '불가' : '작업 가능 보냄'} · ${it.block.reason}</div>` : null}
        ${it.photos?.length ? html`<div class="thumbs mini">${it.photos.slice(0, 6).map((id, i) => html`<${Photo} siteId=${siteId} id=${id} key=${id} onClick=${() => openLightbox(siteId, it.photos, i, it.photos.map(() => `${label} · ${it.name} 완료 · ${it.completed_by_name}`))} />`)}</div>` : null}</td>
      <td class="small">${it.completed_by_name}${it.coworkers.length ? ` 외 ${it.coworkers.length}` : ''}</td>
      <td class="btns">${role === 'admin' ? null : html`
        ${it.status === 1 && !(it.fix?.status === 'open') ? html`<button class="btn sm" disabled=${busy} onClick=${() => doFix(it)}>보완 요청</button><button class="btn sm primary" disabled=${busy} onClick=${() => doConfirm(it)}>확정</button>` : null}
        ${it.status === 2 ? html`<button class="btn sm" disabled=${busy} onClick=${() => doCancel(it)}>확정 취소</button>` : null}
        ${it.block?.status === 'open' ? html`<button class="btn sm primary" disabled=${busy} onClick=${() => doAllow(it)}>작업 가능</button>` : null}
        ${role === 'master' && it.status < 2 ? html`<button class="btn sm ghost" disabled=${busy} onClick=${() => doNa(it)}>${it.na ? '해당 없음 해제' : '해당 없음'}</button>` : null}`}
      </td></tr>`)}</tbody></table>
    <div class="row-between"><h3>진행 기록</h3><div class="seg small">${[['all', '전체'], ['photo', '사진만'], ['wo', '지시만']].map(([v, t]) => html`<button class=${filter === v ? 'on' : ''} onClick=${() => setFilter(v)}>${t}</button>`)}</div></div>
    <div class="hist">${rows.map((r) => html`<div class=${'hrow' + (r.type === 'op_rejected' ? ' bad' : '')} key=${r.id}>
      <div class="hrow-h">${fmtTime(r.client_time || r.at)} · <b>${r.actor}</b> · ${r.process} ${r.label}${r.source === 'web' ? ' (웹)' : ''}</div>
      ${r.detail ? html`<div class="hrow-d">${r.detail}</div>` : null}
      ${r.photos.length ? html`<div class="thumbs">${r.photos.map((p, i) => html`<${Photo} siteId=${siteId} id=${p.id} key=${p.id} label=${p.kind === 'review' ? '검수' : p.kind === 'rejected' ? '미반영' : ''} onClick=${() => openLightbox(siteId, r.photos.map((x) => x.id), i, r.photos.map(() => `${label} · ${r.process} ${r.label} · ${r.actor} · ${fmtTime(r.client_time || r.at)}`))} />`)}</div>` : null}
    </div>`)}</div>
  </div>`;
}

// ───────────────────────── 처리함 ─────────────────────────

export function InboxPage({ siteId, tab }) {
  const [sort, setSort] = useState('old');
  const [wf, setWf] = useState(new URLSearchParams(location.search).get('f') || 'all');
  const q = useAsync(() => (tab === 'history' ? Promise.resolve(null) : GET(`/api/sites/${siteId}/queue?tab=${tab === 'review' ? 'review' : tab}&sort=${sort}`)), [siteId, tab, sort]);
  const redone = useAsync(() => (tab === 'review' ? GET(`/api/sites/${siteId}/queue?tab=redone&sort=${sort}`) : Promise.resolve(null)), [siteId, tab, sort]);
  const counts = useAsync(() => GET(`/api/sites/${siteId}/queue?tab=none`), [siteId, tab]);
  const [panel, setPanel] = useState(null);
  const [busy, run0] = useBusy();
  const viewOnly = siteRole(siteId) === 'admin';
  const run = (fn) => (viewOnly ? toast('관리자는 보기만 합니다. 처리는 현장소장이 합니다.', 'warn') : run0(fn));
  const boot = useAsync(() => loadBoot(siteId), [siteId]);
  const reload = () => { q.reload(true); redone.reload(true); counts.reload(true); };
  useInterval(reload, 60000);
  const c = counts.data?.counts || {};
  const confirmRow = (r) => run(async () => {
    const d = await GET(`/api/sites/${siteId}/units/${r.unit_id}`);
    const it = d.items.find((x) => x.process_id === r.process_id);
    const shares = await openSheet((close) => html`<${ConfirmSheet} title=${`${r.unit} ${josa(r.process, '을', '를')} 확정할까요?`} item=${it} members=${boot.data.data.members} close=${close} />`);
    if (!shares) return;
    if (await act(siteId, 'confirm', { unit_id: r.unit_id, process_id: r.process_id, via_web: true, shares: shares.map((s) => ({ user_id: s.user_id, alloc: s.alloc === '' ? null : Number(s.alloc) })) }, `${r.unit} ${r.process} 확정`)) reload();
  });
  const fixRow = (r) => run(async () => {
    const x = await openSheet((close) => html`<${FixSheet} title=${`${r.unit} ${r.process} 보완 요청`} close=${close} />`);
    if (x && await act(siteId, 'fix_request', { unit_id: r.unit_id, process_id: r.process_id, content: x.content, due: x.due }, '보완 요청을 보냈습니다.')) reload();
  });
  const allowRow = (r) => run(async () => {
    const memo = await promptSheet({ title: `${r.unit} ${r.process} 작업 가능`, label: '협의 내용 (한 줄)', ok: '작업 가능 보내기', extra: html`<div class="muted small">${r.by} · ${r.reason}${r.memo ? ` · ${r.memo}` : ''}</div>` });
    if (memo && await act(siteId, 'allow_work', { block_id: r.block_id, memo, unit_id: r.unit_id, process_id: r.process_id, workorder_id: r.workorder_id }, '작업 가능을 보냈습니다.')) reload();
  });
  const woDone = (r) => run(async () => { if (await act(siteId, 'wo_confirm_done', { workorder_id: r.workorder_id }, '완료 확인했습니다.')) reload(); });
  const woFix = (r) => run(async () => {
    const x = await openSheet((close) => html`<${FixSheet} title="작업지시 보완 요청" close=${close} />`);
    if (x && await act(siteId, 'wo_fix_request', { workorder_id: r.workorder_id, content: x.content, due: x.due }, '보완 요청을 보냈습니다.')) reload();
  });
  const woCancel = (r) => run(async () => {
    if (!(await confirmSheet({ title: '작업지시를 취소할까요?', body: r.content, ok: '지시 취소', danger: true }))) return;
    if (await act(siteId, 'wo_cancel', { workorder_id: r.workorder_id, reason: '' }, '지시를 취소했습니다.')) reload();
  });
  const days = (t) => { const n = Math.floor((Date.now() - t) / 86400000); return n <= 0 ? '오늘' : `${n}일`; };
  const reviewRows = [...(redone.data?.rows || []).map((r) => ({ ...r, redone: true })), ...(q.data?.rows || [])];
  return html`<${WebLayout} siteId=${siteId} active="inbox">
    <div class="row-between"><h1>처리함</h1>${viewOnly ? html`<span class="muted small">보기 전용 (처리는 현장소장)</span>` : html`<${Link} class="btn primary" to=${`/w/${siteId}/wo-new`}>작업지시 올리기</${Link}>`}</div>
    <div class="tabs">${[['review', `검수 대기 ${(c.review ?? '') !== '' ? c.review + (c.redone ? ` + 보완 완료 ${c.redone}` : '') : ''}`], ['blocked', `작업불가 ${c.blocked ?? ''}`], ['wo', `작업지시 ${c.wo_open !== undefined ? c.wo_open + c.wo_review : ''}`], ['history', '처리한 내역']].map(([k, t]) => html`<${Link} class=${tab === k ? 'on' : ''} to=${`/w/${siteId}/inbox/${k}`}>${t}</${Link}>`)}</div>
    ${tab === 'review' || tab === 'blocked' ? html`<div class="seg small"><button class=${sort === 'old' ? 'on' : ''} onClick=${() => setSort('old')}>오래된 순</button><button class=${sort === 'dong' ? 'on' : ''} onClick=${() => setSort('dong')}>동·위층부터</button></div>` : null}
    ${tab === 'review' ? html`<table tabindex="0" class="tbl"><thead><tr><th>세대</th><th>소공정 · 완료</th><th>작업자</th><th>경과</th><th /></tr></thead><tbody>
      ${reviewRows.map((r) => html`<tr><td><button class="link" onClick=${() => setPanel(r.unit_id)}>${r.unit}</button></td>
        <td>${r.process} ${r.redone ? html`<b class="tx-wo">보완 완료</b>` : '완료'} · 사진 ${r.photo_count}장${r.fix_count ? html` · <span class="tx-fix">보완 ${r.fix_count}회</span>` : null}</td>
        <td>${r.by} · ${fmtTime(r.at)}</td><td>${days(r.at)}</td>
        <td class="btns"><button class="btn sm" disabled=${busy} onClick=${() => fixRow(r)}>보완 요청</button><button class="btn sm primary" disabled=${busy} onClick=${() => confirmRow(r)}>확정</button></td></tr>`)}
      ${!reviewRows.length && q.data ? html`<tr><td colspan="5" class="muted">검수 대기가 없습니다.</td></tr>` : null}
    </tbody></table><p class="muted small">웹에서 확정하면 기록에 「웹 확정, 검수 사진 없음」이 남습니다. 검수는 세대 방문이 원칙입니다.</p>` : null}
    ${tab === 'blocked' ? html`<table tabindex="0" class="tbl"><thead><tr><th>세대</th><th>소공정</th><th>사유</th><th>신고</th><th>경과</th><th /></tr></thead><tbody>
      ${(q.data?.rows || []).map((r) => html`<tr><td>${r.unit_id ? html`<button class="link" onClick=${() => setPanel(r.unit_id)}>${r.unit}</button>` : r.unit}</td><td>${r.process}</td>
        <td class="tx-bad">${r.reason}${r.memo ? ` · ${r.memo}` : ''}${r.wo_content ? html`<div class="muted small">지시: ${r.wo_content}</div>` : null}</td><td>${r.by} · ${fmtTime(r.at)}</td><td>${days(r.at)}</td>
        <td class="btns"><button class="btn sm primary" disabled=${busy} onClick=${() => allowRow(r)}>작업 가능</button></td></tr>`)}
      ${q.data && !q.data.rows.length ? html`<tr><td colspan="6" class="muted">작업불가가 없습니다.</td></tr>` : null}
    </tbody></table>` : null}
    ${tab === 'wo' ? html`<div class="wfilter">${WO_FILTERS.map(([k, t]) => html`<button class=${'chip' + (wf === k ? ' on' : '')} onClick=${() => setWf(k)}>${t} <b>${countWo(q.data?.rows || [], getMe()?.user?.id)[k]}</b></button>`)}</div><table tabindex="0" class="tbl"><thead><tr><th>동호수</th><th>내용</th><th>기한</th><th>담당</th><th>상태</th><th>지시 후</th><th /></tr></thead><tbody>
      ${filterWo(q.data?.rows || [], wf, getMe()?.user?.id).map((r) => html`<tr class=${r.urgent ? 'urgent-row' : ''}><td>${r.unit}</td><td>${r.urgent ? html`<b class="urgent-b">긴급</b> ` : null}${r.content}<div class="muted small">${r.by} · ${fmtTime(r.at)}</div></td>
        <td class=${r.overdue ? 'tx-bad' : ''}>${r.due_date ? fmtDate(r.due_date) : '-'}${r.overdue ? ' 지남' : ''}</td><td class="small">${r.assign_all ? '모두: ' : ''}<${AssigneeChips} list=${r.assignees} /></td>
        <td><${FlagBadge} flag=${r.flag} /><div class="small"><${SummaryLine} s=${r.summary} /></div></td><td>${daysSince(r.at)}일</td>
        <td class="btns">${r.status === 'review' ? html`<button class="btn sm" disabled=${busy} onClick=${() => woFix(r)}>보완 요청</button><button class="btn sm primary" disabled=${busy} onClick=${() => woDone(r)}>완료 확인</button>` : null}
          <button class="btn sm ghost" disabled=${busy} onClick=${() => woCancel(r)}>취소</button></td></tr>`)}
      ${q.data && !q.data.rows.length ? html`<tr><td colspan="7" class="muted">진행 중인 작업지시가 없습니다.</td></tr>` : null}
    </tbody></table><p class="muted small">미확인 = 담당자가 아직 안 열어 봄 · 확인·미조치 = 확인만 하고 완료·작업불가를 안 올림. 작업지시는 금액에 들어가지 않으며 지급 자료 엑셀 「작업지시 내역」 시트에 남습니다.</p>` : null}
    ${tab === 'history' ? html`<${HistoryTab} siteId=${siteId} boot=${boot.data} />` : null}
    ${panel ? html`<div class="panel-back" onClick=${(e) => e.target === e.currentTarget && setPanel(null)}><div class="panel"><button class="btn sm close" onClick=${() => setPanel(null)}>닫기</button><${UnitPanel} siteId=${siteId} unitId=${panel} onChange=${reload} /></div></div>` : null}
  </${WebLayout}>`;
}

function HistoryTab({ siteId, boot }) {
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() + 9 * 3600000 - 30 * 86400000).toISOString().slice(0, 10);
  const [f, setF] = useState({ from: monthAgo, to: today, type: '', requester: '', worker: '', reviewer: '', dong: '' });
  const [applied, setApplied] = useState(f);
  const q = useAsync(() => GET(`/api/sites/${siteId}/history?${new URLSearchParams(Object.entries(applied).filter(([, v]) => v))}`), [siteId, applied]);
  const people = boot?.data?.members || [];
  const dongs = boot ? dongsOf(boot) : [];
  const sel = (k, opts) => html`<select aria-label=${SEL_NAME[k] || k} value=${f[k]} onChange=${(e) => setF({ ...f, [k]: e.target.value })}><option value="">전체</option>${opts}</select>`;
  const TYPES = [['confirm', '확정'], ['fix_request', '보완 요청'], ['allow_work', '작업 가능'], ['complete_cancel', '완료 취소'], ['confirm_cancel', '확정 취소'], ['wo_create', '작업지시'], ['wo_confirm_done', '완료 확인'], ['wo_fix_request', '지시 보완 요청'], ['wo_cancel', '지시 취소'], ['attendance_decide', '출근 처리'], ['op_rejected', '반영 안 된 기록']];
  const cls = { confirm: 'tx-ok', fix_request: 'tx-fix', confirm_cancel: 'tx-bad', op_rejected: 'tx-bad' };
  return html`<div class="filters">
      <label>시작일<input type="date" value=${f.from} onInput=${(e) => setF({ ...f, from: e.target.value })} /></label>
      <label>끝일<input type="date" value=${f.to} onInput=${(e) => setF({ ...f, to: e.target.value })} /></label>
      <label>처리 내용${sel('type', TYPES.map(([v, t]) => html`<option value=${v}>${t}</option>`))}</label>
      <label>요청자${sel('requester', people.filter((p) => p.role === 'manager').map((p) => html`<option value=${p.user_id}>${p.name}</option>`))}</label>
      <label>작업자${sel('worker', people.map((p) => html`<option value=${p.user_id}>${p.name}</option>`))}</label>
      <label>검수자${sel('reviewer', people.filter((p) => p.role === 'manager').map((p) => html`<option value=${p.user_id}>${p.name}</option>`))}</label>
      <label>동${sel('dong', dongs.map((d) => html`<option value=${d}>${d}동</option>`))}</label>
      <button class="btn primary" onClick=${() => setApplied({ ...f })}>조회</button>
    </div>
    ${q.data ? html`<div class="muted small">${q.data.from} ~ ${q.data.to} · ${q.data.rows.length}건 · 최근 것부터</div>
    <table tabindex="0" class="tbl"><thead><tr><th>날짜 · 시각</th><th>처리</th><th>세대 · 소공정</th><th>요청자</th><th>작업자</th><th>내용</th><th>검수자</th></tr></thead><tbody>
      ${q.data.rows.map((r) => html`<tr><td>${fmtTime(r.at)}</td><td class=${cls[r.type] || ''}>${r.label}</td><td>${r.unit_id ? html`<${Link} to=${`/w/${siteId}/units?unit=${r.unit_id}`}>${r.unit}</${Link}>` : r.unit} ${r.process}</td>
        <td>${r.requester || '-'}</td><td>${r.worker || '-'}</td><td class="small">${r.content}</td><td>${r.reviewer || '-'}</td></tr>`)}
    </tbody></table><p class="muted small">금액은 표시하지 않습니다.</p>` : html`<${Loading} />`}`;
}

// ───────────────────────── 출근·공지 ─────────────────────────

export function AttendancePage({ siteId }) {
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const q = useAsync(() => GET(`/api/sites/${siteId}/attendance?date=${date}`), [siteId, date]);
  const [busy, run] = useBusy();
  const role = siteRole(siteId);
  useInterval(() => q.reload(true), 60000);
  const d = q.data;
  const decide = (a, approve) => run(async () => { if (await act(siteId, 'attendance_decide', { attendance_id: a.id, approve }, approve ? '승인했습니다.' : '반려했습니다.')) q.reload(true); });
  const closeNotice = (n) => run(async () => { if (await act(siteId, 'notice_close', { notice_id: n.id }, '공지를 내렸습니다.')) q.reload(true); });
  return html`<${WebLayout} siteId=${siteId} active="attendance">
    <div class="row-between"><h1>출근 · 공지</h1><div class="btns">
      <button class="btn" onClick=${() => download(`/api/sites/${siteId}/attendance.xlsx?period=this`, '출근일보.xlsx')}>출근일보 엑셀 (이번 정산 기간)</button>
      <${Link} class="btn primary" to=${`/w/${siteId}/notice-new`}>공지 올리기</${Link}></div></div>
    <div class="filters"><label>날짜<input type="date" value=${date} onInput=${(e) => setDate(e.target.value)} /></label></div>
    ${!d ? html`<${Loading} />` : html`<div class="two-col">
      <section class="card"><h2>출근 명단 ${d.rows.filter((r) => r.status === 'approved').length}/${d.members.length}</h2>
        <table tabindex="0" class="tbl compact"><thead><tr><th>이름</th><th>시각</th><th>상태</th><th>방법</th><th /></tr></thead><tbody>
        ${d.rows.map((a) => html`<tr><td>${a.name}</td><td>${fmtTime(a.at)}</td><td class=${a.status === 'pending' ? 'tx-fix' : a.status === 'rejected' ? 'tx-bad' : 'tx-ok'}>${a.status === 'pending' ? '신청' : a.status === 'approved' ? '출근' : '반려'}</td>
          <td class="small">${a.auto ? `위치 확인 · ${a.distance_m}m` : a.distance_m !== null ? `반경 밖 ${a.distance_m}m` : '위치 없음'}${a.decided_name ? ` · ${a.decided_name}` : ''}</td>
          <td class="btns">${a.status === 'pending' && role !== 'admin' ? html`<button class="btn sm" disabled=${busy} onClick=${() => decide(a, false)}>반려</button><button class="btn sm primary" disabled=${busy} onClick=${() => decide(a, true)}>승인</button>` : null}</td></tr>`)}
        </tbody></table>
        <h3>아직 출근하지 않은 사람</h3>
        <div class="chips">${d.members.filter((m) => !d.rows.some((r) => r.user_id === m.user_id)).map((m) => html`<span class="chip static">${m.name}</span>`)}</div>
      </section>
      <section class="card"><h2>공지</h2>
        ${d.notices.length === 0 ? html`<div class="muted small">공지가 없습니다.</div>` : null}
        ${d.notices.map((n) => html`<div class=${'notice-row' + (n.active ? '' : ' off')}><div class="row-between"><b>${n.title}</b>${n.active && role ? html`<button class="btn sm ghost" onClick=${() => closeNotice(n)}>내리기</button>` : html`<span class="muted small">내림</span>`}</div>
          <div class="pre small">${n.body}</div><div class="muted small">${n.by} · ${fmtTime(n.created_at)} · 확인 ${n.acks.length}명${n.acks.length ? `: ${n.acks.map((a) => a.name).join(', ')}` : ''}</div></div>`)}
      </section></div>`}
  </${WebLayout}>`;
}

// ───────────────────────── 사진 앨범 ─────────────────────────

export function AlbumPage({ siteId }) {
  const boot = useAsync(() => loadBoot(siteId), [siteId]);
  const [f, setF] = useState({ dong: '', floor: '', process: '', kind: '', user: '', source: '', from: '', to: '', warn: '' });
  const [items, setItems] = useState([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const role = siteRole(siteId);
  const [zipDong, setZipDong] = useState('');
  const load = async (offset = 0) => {
    setLoading(true);
    try {
      const p = new URLSearchParams(Object.entries({ ...f, offset, limit: 120 }).filter(([, v]) => v !== '' && v !== false));
      const r = await GET(`/api/sites/${siteId}/album?${p}`);
      setItems(offset ? (x) => [...x, ...r.items] : r.items);
      setMore(r.has_more);
    } catch (e) { toast(e.message, 'bad'); } finally { setLoading(false); }
  };
  useEffect(() => { load(0); }, [siteId, JSON.stringify(f)]);
  const b = boot.data;
  const dongs = b ? dongsOf(b) : [];
  const floors = b ? [...new Set(b.data.units.filter((u) => !f.dong || u[1] === f.dong).map((u) => u[3]))].sort((x, y) => x - y) : [];
  const sel = (k, opts, all = '전체') => html`<select aria-label=${SEL_NAME[k] || k} value=${f[k]} onChange=${(e) => setF({ ...f, [k]: e.target.value })}><option value="">${all}</option>${opts}</select>`;
  const open = (i) => openLightbox(siteId, items.map((x) => x.photo_id), i, items.map((x) => `${x.unit || '작업지시'} · ${x.process} ${x.label} · ${x.name} · ${fmtTime(x.at)}${x.warns.length ? ` · ⚠ ${x.warns.join(', ')}` : ''}`));
  return html`<${WebLayout} siteId=${siteId} active="album">
    <div class="row-between"><h1>사진 앨범 <small class="muted">${items.length}${more ? '+' : ''}장</small></h1>
      ${role === 'master' ? html`<div class="btns"><select aria-label="준공 정리 ZIP 동" value=${zipDong} onChange=${(e) => setZipDong(e.target.value)}><option value="">전체 동</option>${dongs.map((d) => html`<option value=${d}>${d}동</option>`)}</select>
        <button class="btn primary" onClick=${() => { toast('준공 정리 ZIP을 만드는 중입니다. 사진이 많으면 시간이 걸립니다.', 'info', 5000); download(`/api/sites/${siteId}/album.zip${zipDong ? `?dong=${encodeURIComponent(zipDong)}` : ''}`, '준공정리.zip').catch((e) => toast(e.message, 'bad')); }}>준공 정리 ZIP (동별)</button></div>` : null}</div>
    <div class="filters">
      ${sel('dong', dongs.map((d) => html`<option value=${d}>${d}동</option>`), '동 전체')}
      ${sel('floor', floors.map((x) => html`<option value=${x}>${x}층</option>`), '층 전체')}
      ${sel('process', (b?.data.processes || []).map((p) => html`<option value=${p.id}>${p.name}</option>`), '소공정 전체')}
      ${sel('kind', [['complete', '완료'], ['block', '작업불가'], ['wo', '작업지시'], ['review', '검수'], ['memo', '메모'], ['rejected', '반영 안 됨']].map(([v, t]) => html`<option value=${v}>${t}</option>`), '구분 전체')}
      ${sel('user', (b?.data.members || []).map((m) => html`<option value=${m.user_id}>${m.name}</option>`), '사람 전체')}
      ${sel('source', [['camera', '현장 촬영'], ['gallery', '갤러리 사진']].map(([v, t]) => html`<option value=${v}>${t}</option>`), '촬영 방법 전체')}
      <input type="date" aria-label="시작일" value=${f.from} onInput=${(e) => setF({ ...f, from: e.target.value })} /> ~ <input type="date" aria-label="끝일" value=${f.to} onInput=${(e) => setF({ ...f, to: e.target.value })} />
      <label class="check"><input type="checkbox" checked=${!!f.warn} onChange=${(e) => setF({ ...f, warn: e.target.checked ? '1' : '' })} /> 경고 있음</label>
    </div>
    <div class="album">${items.map((x, i) => html`<div class="album-item" key=${x.photo_id + x.event_id}>
      <${Photo} siteId=${siteId} id=${x.photo_id} warn=${x.warns} onClick=${() => open(i)} />
      <div class="small">${x.unit_id ? html`<${Link} class="unit-link" to=${`/w/${siteId}/units?unit=${x.unit_id}`}><b>${x.unit}</b></${Link}>` : html`<b>작업지시</b>`} · ${x.process} ${x.label}</div>
      <div class="muted small">${x.name} · ${fmtTime(x.at)}</div></div>`)}</div>
    ${loading ? html`<${Loading} />` : more ? html`<button class="btn block" onClick=${() => load(items.length)}>더 보기</button>` : null}
    <p class="muted small">경고: 「오래된 사진」은 찍은 시각이 올린 시각보다 기준(현장 설정) 이상 앞선 사진, 「이미 쓴 사진」은 다른 기록에도 쓰인 같은 사진입니다.</p>
  </${WebLayout}>`;
}

// ───────────────────────── 인건비와 데이터 (마스터) ─────────────────────────

export function PayrollPage({ siteId }) {
  const [period, setPeriod] = useState({ period: 'this' });
  const [proc, setProc] = useState('');
  const query = new URLSearchParams({ ...period, ...(proc ? { process: proc } : {}) }).toString();
  const q = useAsync(() => GET(`/api/sites/${siteId}/payroll?${query}`), [siteId, query]);
  const st = useAsync(() => GET('/api/admin/status'), []);
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [busy, run] = useBusy();
  const d = q.data;
  const pq = new URLSearchParams(period).toString();
  const verify = () => run(async () => {
    toast('기록 사슬과 모든 사진 파일을 검사합니다…', 'info');
    const r = await GET('/api/admin/verify?deep=1', { timeout: 600000 });
    await openSheet((close) => html`<h3>무결성 검사 결과</h3>
      <div class="kv"><span>DB 검사</span><b class=${r.integrity.ok ? 'tx-ok' : 'tx-bad'}>${r.integrity.ok ? '정상' : '문제 있음'}</b></div>
      <div class="kv"><span>기록 ${r.chain.count}건 사슬</span><b class=${r.chain.broken ? 'tx-bad' : 'tx-ok'}>${r.chain.broken ? `${r.chain.broken}건 불일치` : '위·변조 없음'}</b></div>
      <div class="kv"><span>사진 파일 없음</span><b class=${r.photos.missing ? 'tx-bad' : 'tx-ok'}>${r.photos.missing}</b></div>
      <div class="kv"><span>사진 내용 손상</span><b class=${r.photos.corrupt ? 'tx-bad' : 'tx-ok'}>${r.photos.corrupt}</b></div>
      ${r.photos.missing || r.photos.corrupt ? html`<div class="muted small">사진이 없거나 손상되었으면 백업 폴더(photos)에서 같은 이름의 파일을 복사해 넣으면 됩니다. 작업자 폰 보관함에 남아 있는 사진은 다음 동기화 때 자동으로 다시 올라옵니다.</div>` : null}
      <div class="sheet-actions"><button class="btn big primary" onClick=${() => close()}>닫기</button></div>`);
  });
  return html`<${WebLayout} siteId=${siteId} active="payroll">
    <div class="row-between"><h1>인건비와 데이터 <small class="muted">인건비 지급 참고 자료 · 확정일 기준</small></h1>
      <button class="btn primary" onClick=${() => download(`/api/sites/${siteId}/payroll.xlsx?${pq}`, '지급자료.xlsx').catch((e) => toast(e.message, 'bad'))}>지급 자료 엑셀 (5시트)</button></div>
    <div class="filters">
      ${[['this', '이번 정산 기간'], ['last', '지난 정산 기간'], ['all', '전체 누계']].map(([v, t]) => html`<button class=${'btn sm' + (period.period === v ? ' primary' : '')} onClick=${() => setPeriod({ period: v })}>${t}</button>`)}
      <input type="date" aria-label="시작일" value=${custom.from} onInput=${(e) => setCustom({ ...custom, from: e.target.value })} /> ~ <input type="date" aria-label="끝일" value=${custom.to} onInput=${(e) => setCustom({ ...custom, to: e.target.value })} />
      <button class="btn sm" disabled=${!custom.from || !custom.to} onClick=${() => setPeriod({ from: custom.from, to: custom.to })}>직접 선택</button>
    </div>
    ${d ? html`<div class="muted small">${d.from} ~ ${d.to} · 확정 ${d.total.confirmed}건</div>
      <${Tabs} value=${proc} onChange=${setProc} items=${[{ value: '', label: '전체' }, ...d.processes.map((p) => ({ value: p.id, label: p.name }))]} />
      ${d.pending_confirm ? html`<div class="card warn small">완료됐지만 아직 확정 전인 세대 소공정이 ${d.pending_confirm}건 있습니다(보완 요청 중 포함). 기간 안에 확정해야 이번 정산에 들어갑니다.</div>` : null}
      <table tabindex="0" class="tbl"><thead><tr><th>이름</th><th>담당</th><th>확정 세대 소공정</th><th>${d.basis === 'unit' ? '세대수(나눈 몫)' : '배분 수량'}</th><th>단가</th><th>금액</th><th>출근일</th><th>비고</th></tr></thead><tbody>
        ${d.rows.map((r) => html`<tr><td><b>${r.name}</b></td><td class="small">${r.procs || (r.role === 'manager' ? '현장소장' : '')}</td><td>${r.confirmed}</td><td>${d.basis === 'unit' ? `${r.alloc}세대` : `${num1(r.alloc)} m²`}</td><td>${typeof r.price === 'number' ? won(r.price) : r.price}</td><td><b>${won(r.amount)}</b></td><td>${r.attendance_days}</td><td class="small tx-fix">${r.unknown ? `미등록 ${r.unknown}건(0원)` : ''}</td></tr>`)}
        <tr class="total"><td>합계</td><td /><td>${d.total.confirmed}</td><td>${d.basis === 'unit' ? `${d.total.alloc}세대` : `${num1(d.total.alloc)} m²`}</td><td /><td>${won(d.total.amount)}</td><td /><td /></tr>
      </tbody></table>
      <p class="muted small">금액 = ${d.basis === 'unit' ? '세대수(함께 한 세대는 나눈 몫)' : '배분 m²'} × 그 사람의 소공정 단가(확정 때 저장한 값). 나중에 단가나 물량을 바꿔도 지난 금액은 바뀌지 않습니다. 보완 요청·작업 가능·작업지시 처리는 금액에 들어가지 않습니다. 이 자료는 노임대장 등 법정 서식을 대신하지 않습니다.</p>`
    : q.error ? html`<${ErrorBox} error=${q.error} />` : html`<${Loading} />`}
    <section class="card"><h2>데이터</h2>
      <div class="btns wrap">
        <button class="btn" onClick=${() => download(`/api/sites/${siteId}/backup.xlsx`, '전체기록백업.xlsx').catch((e) => toast(e.message, 'bad'))}>전체 기록 백업 (엑셀)</button>
        <button class="btn" onClick=${() => download(`/api/sites/${siteId}/attendance.xlsx?${pq}`, '출근일보.xlsx').catch((e) => toast(e.message, 'bad'))}>출근일보 엑셀</button>
        <button class="btn" onClick=${() => { toast('전체 백업을 만드는 중입니다. 사진이 많으면 오래 걸립니다.', 'info', 6000); download('/api/admin/full-backup.zip', '전체백업.zip').catch((e) => toast(e.message, 'bad')); }}>전체 백업 ZIP (DB + 모든 사진)</button>
        <button class="btn" disabled=${busy} onClick=${() => run(async () => { const r = await POST('/api/admin/backup-now'); toast(`백업했습니다: ${r.file}`, 'ok'); st.reload(true); })}>지금 서버 백업</button>
        <button class="btn" disabled=${busy} onClick=${verify}>무결성 검사</button>
        <label class="btn">폰 보관함 파일 복구<input type="file" accept=".json,application/json" hidden onChange=${(e) => run(async () => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const r = await api('POST', '/api/admin/import-outbox', JSON.parse(await file.text()), { timeout: 600000 });
    toast(`${r.user} 님 보관함 복구: 사진 ${r.photos}장, 새로 반영 ${r.ok}건, 이미 있던 것 ${r.replay}건, 반영 안 됨 ${r.rejected}건`, 'ok', 8000);
  })} /></label>
      </div>
      ${st.data ? html`<div class="small muted">서버 자동 백업 ${st.data.backup ? `${st.data.backup.interval_hours}시간마다 · 보관 ${st.data.backup.count}개 · 최근 ${st.data.backup.latest || '아직 없음'}${st.data.backup.last_error ? ` · ⚠ ${st.data.backup.last_error.message}` : ''}` : '꺼짐'} ·
        DB ${(st.data.db_bytes / 1048576).toFixed(1)}MB · 사진 ${st.data.photos.count}장 ${(st.data.photos.bytes / 1073741824).toFixed(2)}GB · 기록 ${st.data.events}건 · DB 검사 ${st.data.integrity.ok ? '정상' : '문제 있음'}</div>` : null}
      <p class="muted small">사진 묶음(준공 정리 ZIP)은 「사진 앨범」에서 받습니다.</p>
    </section>
  </${WebLayout}>`;
}

// ───────────────────────── 현장 설정 (마스터) ─────────────────────────

export function SettingsPage({ siteId }) {
  const q = useAsync(() => GET(`/api/sites/${siteId}/settings`), [siteId]);
  const [f, setF] = useState(null);
  const [busy, run] = useBusy();
  useEffect(() => { if (q.data) setF({ ...q.data.site, block_reasons_text: q.data.site.block_reasons.join('\n') }); }, [q.data]);
  if (!q.data || !f) return html`<${WebLayout} siteId=${siteId} active="settings"><${Loading} /></${WebLayout}>`;
  const procs = q.data.processes;
  const save = () => run(async () => {
    await PUT(`/api/sites/${siteId}/settings`, { ...f, block_reasons: f.block_reasons_text.split('\n').map((s) => s.trim()).filter(Boolean) });
    toast('기본 정보를 저장했습니다.', 'ok');
    await refreshMe();
    q.reload(true);
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const move = (i, dir) => run(async () => {
    const ids = procs.map((p) => p.id);
    const j = i + dir;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await POST(`/api/sites/${siteId}/processes/reorder`, { ids });
    q.reload(true);
  });
  const editProc = (p) => run(async () => {
    const r = await openSheet((close) => html`<${ProcSheet} p=${p} basis=${f.pay_basis} close=${close} />`);
    if (!r) return;
    await PUT(`/api/sites/${siteId}/processes/${p.id}`, r);
    toast('소공정을 저장했습니다.', 'ok');
    q.reload(true);
  });
  const addProc = () => run(async () => {
    const name = await promptSheet({ title: '소공정 추가', label: '이름', placeholder: '예: 걸레받이', ok: '추가' });
    if (!name) return;
    await POST(`/api/sites/${siteId}/processes`, { name });
    q.reload(true);
  });
  const regen = () => run(async () => {
    if (!(await confirmSheet({ title: '가입 링크를 새로 만들까요?', body: '예전 가입 링크는 더 이상 쓸 수 없습니다. 이미 가입한 사람은 영향 없습니다.', ok: '새로 만들기' }))) return;
    await POST(`/api/sites/${siteId}/join-code`);
    q.reload(true);
  });
  const joinUrl = `${location.origin}/join/${f.join_code}`;
  return html`<${WebLayout} siteId=${siteId} active="settings">
    <h1>현장 설정</h1>
    <section class="card"><h2>기본 정보</h2>
      <div class="form-grid">
        <label class="field"><span>현장 이름</span><input value=${f.name} onInput=${set('name')} /></label>
        <label class="field"><span>공종</span><input value=${f.trade} onInput=${set('trade')} /></label>
        <label class="field wide"><span>주소</span><input value=${f.address || ''} onInput=${set('address')} /></label>
        <label class="field"><span>위도</span><input value=${f.lat ?? ''} placeholder="비우면 현장소장 폰에서 등록" onInput=${set('lat')} /></label>
        <label class="field"><span>경도</span><input value=${f.lng ?? ''} onInput=${set('lng')} /></label>
        <label class="field"><span>정산 시작일</span><select value=${f.settle_day} onChange=${set('settle_day')}>${Array.from({ length: 28 }, (_, i) => html`<option value=${i + 1}>매월 ${i + 1}일부터 한 달</option>`)}</select></label>
        <label class="field"><span>정산 기준</span><select value=${f.pay_basis} onChange=${set('pay_basis')}>
          <option value="unit">세대수 × 세대당 단가 (기본)</option><option value="area">면적 m² × m²당 단가</option></select></label>
        <label class="field"><span>공정 순서 지키기</span><select value=${f.seq_order || 'complete'} onChange=${set('seq_order')}>
          <option value="complete">앞 공정이 완료돼야 다음 공정 가능 (기본)</option><option value="confirm">앞 공정이 확정돼야 다음 공정 가능</option><option value="off">순서 상관없음</option></select></label>
        <label class="field"><span>출근 자동 승인 반경 (m)</span><input type="number" value=${f.radius_m} onInput=${set('radius_m')} /></label>
        <label class="field"><span>오래된 사진 기준 (분)</span><input type="number" value=${f.old_photo_min} onInput=${set('old_photo_min')} /></label>
      </div>
      <label class="check"><input type="checkbox" checked=${f.force_notice_ack} onChange=${set('force_notice_ack')} /> 공지 강제 확인 (출근 때 새 공지를 확인해야 다음으로)</label>
      <label class="check"><input type="checkbox" checked=${f.show_amount_to_worker} onChange=${set('show_amount_to_worker')} /> 작업자에게 금액 표시 (켜면 본인 금액만, 단가는 안 보임. 기본 끔)</label>
      <label class="check"><input type="checkbox" checked=${f.save_photo_to_device} onChange=${set('save_photo_to_device')} /> 사진을 작업자 폰에도 저장 (아이폰은 보낸 뒤 한 번 더 누름)</label>
      <label class="check"><input type="checkbox" checked=${f.require_attendance} onChange=${set('require_attendance')} /> 출근해야 완료·작업불가를 올릴 수 있음</label>
      <label class="check"><input type="checkbox" checked=${f.allow_gallery} onChange=${set('allow_gallery')} /> 갤러리 사진 올리기 허용 (기록·엑셀에 「갤러리 사진」으로 표시)</label>
      <label class="field"><span>작업불가 사유 (한 줄에 하나)</span><textarea rows="5" value=${f.block_reasons_text} onInput=${set('block_reasons_text')} /></label>
      <button class="btn primary" disabled=${busy} onClick=${save}>기본 정보 저장</button>
    </section>
    <section class="card"><div class="row-between"><h2>소공정</h2><button class="btn" onClick=${addProc}>소공정 추가</button></div>
      <table tabindex="0" class="tbl"><thead><tr><th>순서</th><th>이름</th><th>단위</th><th>사용</th><th>완료 사진 최소</th><th>필수 컷 이름</th><th>검수 사진</th><th>기본 단가</th><th /></tr></thead><tbody>
        ${procs.map((p, i) => html`<tr class=${p.enabled ? '' : 'off'}><td>${i + 1} <button class="btn xs" disabled=${i === 0} onClick=${() => move(i, -1)}>↑</button><button class="btn xs" disabled=${i === procs.length - 1} onClick=${() => move(i, 1)}>↓</button></td>
          <td><b>${p.name}</b></td><td>${p.unit}</td><td>${p.enabled ? '사용' : '안 씀'}</td><td>${p.min_photos}장</td><td>${p.required_shots.join(', ') || '-'}</td>
          <td>${{ optional: '선택', required: '필수', none: '안 받음' }[p.review_photo]}</td><td>${p.base_price === null ? '미등록' : `${won(p.base_price)}/${f.pay_basis === 'unit' ? '세대' : p.unit}`}</td>
          <td><button class="btn sm" onClick=${() => editProc(p)}>수정</button></td></tr>`)}
      </tbody></table>
      <p class="muted small">${f.pay_basis === 'unit' ? '금액 = 확정한 세대수 × 세대당 단가. 여러 명이 함께 한 세대는 1세대를 똑같이 나눕니다.' : '금액 = 배분 m² × m²당 단가.'} 사람별 예외 단가는 「구성원과 단가」에서 적습니다. 단가를 바꿔도 이미 확정한 금액은 바뀌지 않습니다.</p>
    </section>
    <section class="card"><h2>현장 가입 링크</h2>
      <div class="row-between"><code>${joinUrl}</code><div class="btns"><button class="btn sm primary" onClick=${() => copyText(joinUrl)}>링크 복사</button><button class="btn sm" onClick=${regen}>새로 만들기</button></div></div>
      <p class="muted small">작업자가 이 링크를 열고 이름과 전화번호를 넣으면, 명단에 있는 번호는 바로 들어오고 없는 번호는 「가입 요청」으로 옵니다.</p>
    </section>
    <section class="card danger-zone"><h2>현장 삭제</h2>
      <p class="small">삭제하면 <b>휴지통</b>으로 옮겨지고, 작업자·현장소장·관리자 모두 바로 못 들어옵니다. 가입 링크도 막힙니다. 마스터는 「전체 현장 → 휴지통」에서 언제든 되살릴 수 있습니다.</p>
      <button class="btn danger-outline" disabled=${busy} onClick=${() => run(async () => {
        const v = await promptSheet({ title: '현장을 삭제할까요?', label: `확인을 위해 현장 이름 「${f.name}」을 그대로 적어 주세요`, ok: '휴지통으로 옮기기' });
        if (v === null || v === undefined || v === false) return;
        await POST(`/api/sites/${siteId}/delete`, { confirm_name: v });
        await refreshMe();
        toast('휴지통으로 옮겼습니다. 전체 현장 → 휴지통에서 되살릴 수 있습니다.', 'ok', 5000);
        navigate('/w');
      })}>현장 삭제</button>
    </section>
  </${WebLayout}>`;
}

function ProcSheet({ p, basis, close }) {
  const [f, setF] = useState({ ...p, required_shots_text: p.required_shots.join(', '), base_price: p.base_price ?? '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return html`<h3>소공정 수정</h3>
    <div class="form-grid">
      <label class="field"><span>이름</span><input value=${f.name} onInput=${set('name')} /></label>
      <label class="field"><span>단위</span><input value=${f.unit} onInput=${set('unit')} /></label>
      <label class="field"><span>완료 사진 최소 장수</span><input type="number" min="1" value=${f.min_photos} onInput=${set('min_photos')} /></label>
      <label class="field"><span>필수 컷 이름 (쉼표로)</span><input value=${f.required_shots_text} placeholder="예: 전경, 디테일" onInput=${set('required_shots_text')} /></label>
      <label class="field"><span>검수 사진</span><select value=${f.review_photo} onChange=${set('review_photo')}><option value="optional">선택</option><option value="required">필수(폰 검수)</option><option value="none">안 받음</option></select></label>
      <label class="field"><span>기본 단가 (원/${basis === 'unit' ? '세대' : f.unit})</span><input type="number" min="0" value=${f.base_price} placeholder="비우면 미등록" onInput=${set('base_price')} /></label>
    </div>
    <label class="check"><input type="checkbox" checked=${f.enabled} onChange=${set('enabled')} /> 사용</label>
    <div class="sheet-actions">
      <button class="btn big primary" onClick=${() => close({ name: f.name, unit: f.unit, min_photos: +f.min_photos, required_shots: f.required_shots_text.split(',').map((s) => s.trim()).filter(Boolean), review_photo: f.review_photo, base_price: f.base_price === '' ? null : +f.base_price, enabled: f.enabled })}>저장</button>
      <button class="btn big ghost" onClick=${() => close(null)}>돌아가기</button>
    </div>`;
}

// ───────────────────────── 세대 구성·물량 (마스터) ─────────────────────────

export function UnitsConfigPage({ siteId }) {
  const q = useAsync(() => Promise.all([GET(`/api/sites/${siteId}/units`), GET(`/api/sites/${siteId}/settings`)]).then(([u, s]) => ({ ...u, processes: s.processes, basis: s.site.pay_basis })), [siteId]);
  const [g, setG] = useState({ dongs: '', floor_from: 1, floor_to: 15, line_from: 1, line_to: 4, type: '' });
  const [search, setSearch] = useState('');
  const [dong, setDong] = useState('');
  const [busy, run] = useBusy();
  const [qtick, setQtick] = useState(0);
  if (!q.data) return html`<${WebLayout} siteId=${siteId} active="setup-units">${q.error ? html`<${ErrorBox} error=${q.error} />` : html`<${Loading} />`}</${WebLayout}>`;
  const { units, quantities, processes, na, basis } = q.data;
  const byArea = basis === 'area';
  const qmap = new Map(quantities.map((x) => [`${x.unit_id}|${x.process_id}`, x.qty]));
  const naSet = new Set(na.map((x) => `${x.unit_id}|${x.process_id}`));
  const dongs = [...new Set(units.map((u) => u.dong))];
  const shown = units.filter((u) => (!dong || u.dong === dong) && (!search || `${u.dong}${u.ho}`.includes(search.replace(/\D/g, '')) || `${u.dong}-${u.ho}` === search));
  const generate = () => run(async () => {
    const r = await POST(`/api/sites/${siteId}/units`, { generate: g });
    toast(`세대 ${r.added}개를 만들고 ${r.updated}개를 고쳤습니다.`, 'ok');
    q.reload(true);
  });
  const editUnit = (u) => run(async () => {
    const r = await openSheet((close) => html`<${UnitEditSheet} u=${u} processes=${processes} qmap=${qmap} naSet=${naSet} close=${close} />`);
    if (!r) return;
    await PUT(`/api/sites/${siteId}/units/${u.id}`, r.fields);
    if (r.qty.length) await PUT(`/api/sites/${siteId}/quantities`, { items: r.qty });
    for (const n of r.na) await PUT(`/api/sites/${siteId}/na`, n);
    toast('세대를 저장했습니다.', 'ok');
    q.reload(true);
  });
  return html`<${WebLayout} siteId=${siteId} active="setup-units">
    <h1>세대 구성 · 물량 <small class="muted">${units.length}세대</small></h1>
    <${UnitsIn} siteId=${siteId} onDone=${() => { q.reload(true); setQtick((t) => t + 1); }} />
    <section class="card"><h2>한꺼번에 만들기</h2>
      <div class="form-grid">
        <label class="field"><span>동 (쉼표로)</span><input value=${g.dongs} placeholder="101, 102, 103" onInput=${(e) => setG({ ...g, dongs: e.target.value })} /></label>
        <label class="field"><span>층</span><div class="inline"><input type="number" value=${g.floor_from} onInput=${(e) => setG({ ...g, floor_from: e.target.value })} /> ~ <input type="number" value=${g.floor_to} onInput=${(e) => setG({ ...g, floor_to: e.target.value })} /></div></label>
        <label class="field"><span>호 라인</span><div class="inline"><input type="number" value=${g.line_from} onInput=${(e) => setG({ ...g, line_from: e.target.value })} /> ~ <input type="number" value=${g.line_to} onInput=${(e) => setG({ ...g, line_to: e.target.value })} /></div></label>
        <label class="field"><span>타입 (선택)</span><input value=${g.type} placeholder="84A" onInput=${(e) => setG({ ...g, type: e.target.value })} /></label>
      </div>
      <button class="btn primary" disabled=${busy || !g.dongs.trim()} onClick=${generate}>세대 만들기</button> <span class="muted small">이미 있는 세대는 그대로 둡니다. 예: 1~15층, 1~4라인 → 101~1504호</span>
    </section>
    ${byArea ? html`<${QtyGroups} siteId=${siteId} key=${qtick} onDone=${() => q.reload(true)} />` : html`<p class="muted small">정산 기준이 세대수라서 물량(m²)은 넣지 않아도 됩니다. 면적으로 정산하는 현장은 「현장 설정 → 정산 기준」을 바꾸면 물량 표가 나옵니다.</p>`}
    <section class="card"><div class="row-between"><div class="dongs">${['', ...dongs].map((d) => html`<button class=${dong === d ? 'on' : ''} onClick=${() => setDong(d)}>${d ? `${d}동` : '전체'}</button>`)}</div>
      <input type="search" class="search-sm" placeholder="동호수 검색" value=${search} onInput=${(e) => setSearch(e.target.value)} /></div>
      <table tabindex="0" class="tbl compact"><thead><tr><th>동</th><th>호수</th><th>타입</th><th>구조옵션</th><th>색상</th><th>공구</th><th>부가옵션</th>${byArea ? processes.map((p) => html`<th>${p.name}</th>`) : processes.map((p) => html`<th>${p.name}</th>`)}<th>상태</th><th /></tr></thead><tbody>
        ${shown.slice(0, 600).map((u) => html`<tr class=${u.excluded ? 'off' : ''}><td>${u.dong}</td><td><b>${u.ho}</b></td><td>${u.type}</td><td>${u.struct_opt}</td><td>${u.color}</td><td>${u.gonggu}</td><td>${u.extra_opt}</td>
          ${processes.map((p) => html`<td class="small">${naSet.has(`${u.id}|${p.id}`) ? '해당 없음' : !byArea ? '대상' : qmap.has(`${u.id}|${p.id}`) ? num1(qmap.get(`${u.id}|${p.id}`)) : html`<span class="tx-fix">미등록</span>`}</td>`)}
          <td>${u.excluded ? '제외' : '사용'}</td><td><button class="btn sm" onClick=${() => editUnit(u)}>수정</button></td></tr>`)}
      </tbody></table>
      ${shown.length > 600 ? html`<div class="muted small">처음 600세대만 보입니다. 동을 고르거나 검색하세요.</div>` : null}
    </section>
  </${WebLayout}>`;
}

// 세대 넣기 두 가지: ① 받은 옵션표·골구도를 그대로 자동으로 읽기 ② 표준 양식에 맞춰 채워서 넣기
function UnitsIn({ siteId, onDone }) {
  const [how, setHow] = useState(() => { try { return localStorage.getItem('unitsIn') || 'auto'; } catch { return 'auto'; } });
  const pick = (v) => { setHow(v); try { localStorage.setItem('unitsIn', v); } catch { /* 무시 */ } };
  return html`<div class="seg how-seg" role="group" aria-label="세대 넣는 방법">
      <button class=${how === 'auto' ? 'on' : ''} aria-pressed=${how === 'auto'} onClick=${() => pick('auto')}>① 받은 옵션표·골구도 그대로</button>
      <button class=${how === 'tpl' ? 'on' : ''} aria-pressed=${how === 'tpl'} onClick=${() => pick('tpl')}>② 표준 양식에 맞춰 넣기</button>
    </div>
    ${how === 'auto' ? html`<${OptionImport} siteId=${siteId} onDone=${onDone} />` : html`<${TemplateImport} siteId=${siteId} onDone=${onDone} />`}`;
}

// 표준 양식: 내려받기 → 채우기 → 검사(틀린 칸을 줄·열로 짚어 줌) → 넣기
function TemplateImport({ siteId, onDone }) {
  const [file, setFile] = useState(null);
  const [chk, setChk] = useState(null);
  const [busy, run] = useBusy();
  const send = (f, dry) => api('POST', `/api/sites/${siteId}/units/import${dry ? '?dry=1' : ''}`, f, { headers: { 'content-type': 'application/octet-stream' }, timeout: 120000 });
  const pickFile = (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setFile(f); setChk(null);
    run(async () => setChk(await send(f, true)));
  };
  const doImport = () => run(async () => {
    const r = await send(file, false);
    toast(`표준 양식을 넣었습니다: 새 세대 ${r.added}, 고친 세대 ${r.updated}${r.quantities ? `, 물량 ${r.quantities}칸` : ''}`, 'ok', 6000);
    setFile(null); setChk(null);
    onDone?.();
  });
  const s = chk?.summary;
  return html`<section class="card"><h2>표준 양식에 맞춰 넣기</h2>
    <ol class="steps">
      <li><b>양식 내려받기</b> — 지금 세대가 있으면 채워진 채로 받습니다(고쳐서 다시 넣기).
        <div><button class="btn sm" onClick=${() => download(`/api/sites/${siteId}/units.xlsx`, '세대구성_표준양식.xlsx').catch((e) => toast(e.message, 'bad'))}>표준 양식 내려받기</button></div></li>
      <li><b>채우기</b> — 「세대 구성」 시트에 한 줄에 한 세대(동·호수 꼭). 면적 정산이면 「물량」 시트도. 첫 줄 제목은 그대로.</li>
      <li><b>넣기</b> — 먼저 검사하고, 틀린 칸이 있으면 어디가 틀렸는지 보여 드립니다. 하나라도 틀리면 넣지 않습니다.
        <div><label class="btn sm primary">${file ? '다른 파일' : '채운 양식 고르기'}<input type="file" accept=".xlsx" hidden onChange=${pickFile} /></label></div></li>
    </ol>
    ${file && !chk ? html`<${Loading} text=${`${file.name} 검사 중`} />` : null}
    ${chk && chk.error_count ? html`<div class="banner warn" role="alert"><b>틀린 칸 ${chk.error_count}개</b> — 고친 뒤 다시 골라 주세요. 아무것도 넣지 않았습니다.</div>
      <div class="tbl-scroll" tabindex="0" role="region" aria-label="틀린 칸 목록"><table class="tbl compact"><thead><tr><th>시트</th><th>줄</th><th>칸</th><th>무엇이 틀렸나</th><th>적힌 값</th></tr></thead>
        <tbody>${chk.errors.slice(0, 200).map((x) => html`<tr><td>${x.sheet}</td><td>${x.row || ''}</td><td>${x.col}</td><td>${x.why}</td><td>${x.value}</td></tr>`)}</tbody></table></div>` : null}
    ${chk && !chk.error_count ? html`<div class="banner"><b>검사 통과</b> · ${file.name}</div>
      <div class="kv"><span>세대</span><b>${s.units}세대 (새로 ${s.added} · 고침 ${s.updated}${s.excluded ? ` · 제외 ${s.excluded}` : ''})</b></div>
      <div class="kv"><span>동</span><b class="small">${s.dongs.length}개 · ${s.dongs.slice(0, 15).join(', ')}${s.dongs.length > 15 ? ' …' : ''}</b></div>
      ${s.types.length ? html`<div class="kv"><span>타입</span><b class="small">${s.types.join(', ')}</b></div>` : null}
      ${s.qty_cells ? html`<div class="kv"><span>물량</span><b>${s.qty_cells}칸</b></div>` : null}
      <div class="btns"><button class="btn primary" disabled=${busy} onClick=${doImport}>${s.units}세대 넣기</button>
        <button class="btn ghost" onClick=${() => { setFile(null); setChk(null); }}>취소</button>
        <span class="muted small">이미 있는 세대는 양식 내용으로 고치고, 기록·사진은 그대로 둡니다.</span></div>` : null}
  </section>`;
}

// 옵션표 가져오기: 회사마다 다른 양식을 자동으로 읽고, 열·공구를 확인한 뒤 넣는다
function OptionImport({ siteId, onDone }) {
  const [file, setFile] = useState(null);
  const [pv, setPv] = useState(null);
  const [opts, setOpts] = useState(null);
  const [busy, run] = useBusy();
  const send = (path, o) => api('POST', `/api/sites/${siteId}/options/${path}`, file.blob, {
    headers: { 'content-type': 'application/octet-stream', 'x-opts': encodeURIComponent(JSON.stringify(o || {})) }, timeout: 120000,
  });
  const load = (o) => run(async () => {
    const r = await send('preview', o);
    setPv(r);
    const rule = o?.gonggu_rule || (r.map.gonggu !== undefined ? { mode: 'column' } : { mode: 'split', count: 1 });
    setOpts({ layout: r.layout, sheet: r.sheet, header_row: r.header_row, map: r.map, gonggu_rule: rule });
    if (!o?.gonggu_rule && rule.mode !== 'column') {
      const r2 = await send('preview', { layout: r.layout, sheet: r.sheet, header_row: r.header_row, map: r.map, gonggu_rule: rule });
      setPv(r2);
    }
  });
  const pick = (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setFile({ blob: f, name: f.name });
    setPv(null);
    setOpts(null);
  };
  useEffect(() => { if (file) load(); }, [file]);
  const change = (patch) => { const o = { ...opts, ...patch }; setOpts(o); load(o); };
  const setMap = (key, v) => { const map = { ...opts.map }; if (v === '') delete map[key]; else map[key] = +v; change({ map }); };
  const doImport = () => run(async () => {
    const r = await send('import', opts);
    toast(`옵션표를 넣었습니다: 새 세대 ${r.added}, 고친 세대 ${r.updated}${r.gonggu?.length ? ` · 공구 ${r.gonggu.join(', ')}` : ''}`, 'ok', 6000);
    setFile(null); setPv(null); setOpts(null);
    onDone?.();
  });
  const colName = (i) => `${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) : ''}`;
  const rule = opts?.gonggu_rule || {};
  return html`<section class="card"><div class="row-between"><h2>옵션표 가져오기 (엑셀·CSV)</h2>
      <label class="btn primary">${file ? '다른 파일' : '옵션표 파일 고르기'}<input type="file" accept=".xlsx,.csv,.txt" hidden onChange=${pick} /></label></div>
    ${!file ? html`<p class="muted small">시공사·분양사에서 받은 옵션표를 양식 그대로 넣으세요. 제목 줄 위치, 「101동」·「1503호」·「101-1503」 같은 표기, 병합된 동 칸을 자동으로 읽습니다.
      동·호수(또는 동호 한 칸)만 있으면 되고, 타입·확장/구조옵션·색상·공구·부가옵션 열이 있으면 함께 넣습니다. 넣기 전에 결과를 미리 보여 드립니다.</p>` : null}
    ${file && !pv ? html`<${Loading} text=${`${file.name} 읽는 중`} />` : null}
    ${pv && opts ? html`
      ${pv.layout === 'grid' ? html`<div class="banner"><b>골구도로 읽었습니다</b> (동마다 층 × 호 라인 그림).<br />
        칸에 적힌 글자 = 그 세대 옵션(구조옵션 칸에 들어감), 빈 칸 = 「기본」. 동 위 「블록」 제목은 공구로 넣습니다.<br />
        세대 없음으로 본 칸: P·필로티 표시 ${pv.grid.skipped_mark}칸 · 배경색이 다른 빈 칸(피난층 등) ${pv.grid.skipped_color}칸
        <div class="btns"><button class="btn sm" onClick=${() => change({ layout: 'list', header_row: undefined, map: undefined, gonggu_rule: undefined })}>목록 표로 읽기</button></div></div>`
    : html`<div class="muted small">${file.name} · ${pv.auto_found ? '양식을 자동으로 찾았습니다. 아래 열 연결이 맞는지 확인하세요.' : '제목 줄을 찾지 못했습니다. 제목 줄과 열을 직접 골라 주세요.'}
        ${pv.grid_available ? html` <button class="linkbtn" onClick=${() => change({ layout: 'grid', map: undefined, gonggu_rule: undefined })}>골구도로 읽기</button>` : null}</div>`}
      <div class="form-grid">
        ${pv.sheets.length > 1 ? html`<label class="field"><span>시트</span><select value=${opts.sheet} onChange=${(e) => change({ sheet: +e.target.value, header_row: undefined, map: undefined })}>${pv.sheets.map((t) => html`<option value=${t.index}>${t.name} (${t.rows}줄)</option>`)}</select></label>` : null}
        ${pv.layout === 'grid' ? null : html`<label class="field"><span>제목 줄</span><select value=${opts.header_row} onChange=${(e) => change({ header_row: +e.target.value, map: undefined })}>${Array.from({ length: 20 }, (_, i) => html`<option value=${i}>${i + 1}번째 줄</option>`)}</select></label>`}
      </div>
      ${pv.layout === 'grid' ? null : html`<div class="form-grid">${pv.fields.map((f) => html`<label class="field"><span>${f.label}</span>
        <select value=${opts.map[f.key] ?? ''} onChange=${(e) => setMap(f.key, e.target.value)}><option value="">(없음)</option>
          ${pv.header.map((h, i) => html`<option value=${i}>${colName(i)}열 · ${h || '(빈 제목)'}</option>`)}</select></label>`)}</div>
      <div class="tbl-scroll" tabindex="0" role="region" aria-label="표 (옆으로 밀어 보기)"><table tabindex="0" class="tbl compact"><thead><tr>${pv.header.map((h, i) => html`<th>${colName(i)} ${h}</th>`)}</tr></thead>
        <tbody>${pv.sample.map((r) => html`<tr>${pv.header.map((_, i) => html`<td>${r[i] || ''}</td>`)}</tr>`)}</tbody></table></div>`}
      <h3>공구</h3>
      <div class="chips">
        ${opts.map.gonggu !== undefined ? html`<button type="button" class=${'chip' + (rule.mode === 'column' ? ' on' : '')} onClick=${() => change({ gonggu_rule: { mode: 'column' } })}>${pv.layout === 'grid' ? '파일의 블록대로' : '파일의 공구 열 사용'}</button>` : null}
        <button type="button" class=${'chip' + (rule.mode === 'split' ? ' on' : '')} onClick=${() => change({ gonggu_rule: { mode: 'split', count: rule.count || 2 } })}>동 순서대로 자동 나누기</button>
        <button type="button" class=${'chip' + (rule.mode === 'by_dong' ? ' on' : '')} onClick=${() => change({ gonggu_rule: { mode: 'by_dong', map: pv.dong_gonggu } })}>동별로 직접 정하기</button>
        <button type="button" class=${'chip' + (rule.mode === 'none' ? ' on' : '')} onClick=${() => change({ gonggu_rule: { mode: 'none' } })}>공구 안 바꿈</button>
      </div>
      ${rule.mode === 'split' ? html`<label class="field"><span>공구 수 (동 ${pv.dongs.length}개를 순서대로 나눕니다)</span><input type="number" min="1" max=${pv.dongs.length} value=${rule.count || 1} onChange=${(e) => change({ gonggu_rule: { mode: 'split', count: +e.target.value } })} /></label>` : null}
      ${rule.mode === 'by_dong' ? html`<div class="form-grid">${pv.dongs.map((d) => html`<label class="field"><span>${d}동</span><input value=${rule.map?.[d] || ''} placeholder="예: 1공구"
          onChange=${(e) => change({ gonggu_rule: { mode: 'by_dong', map: { ...rule.map, [d]: e.target.value } } })} /></label>`)}</div>` : null}
      ${pv.gonggu_values.length ? html`<div class="small">공구 결과: ${pv.gonggu_values.map((gv) => `${gv} (${pv.dongs.filter((d) => pv.dong_gonggu[d] === gv).map((d) => d + '동').join(', ')})`).join(' · ')}</div>` : null}
      <h3>읽은 결과</h3>
      <div class="kv"><span>세대</span><b>${pv.unit_count}세대 · 동 ${pv.dongs.length}개 (${pv.dongs.slice(0, 12).join(', ')}${pv.dongs.length > 12 ? ' …' : ''})</b></div>
      <div class="kv"><span>타입 × 구조옵션</span><b class="small">${pv.combos.map((c) => `${c.type || '타입 없음'}${c.struct_opt ? ' ' + c.struct_opt : ''} ${c.count}`).join(' · ')}</b></div>
      ${pv.issue_count ? html`<details><summary class="tx-fix small">읽지 못하거나 겹친 줄 ${pv.issue_count}개 (눌러서 보기)</summary>
        ${pv.issues.map((x) => html`<div class="small">${x.row ? `${x.row}번째 줄 · ` : ""}${x.why} · ${x.text}</div>`)}</details>` : null}
      <div class="tbl-scroll" tabindex="0" role="region" aria-label="표 (옆으로 밀어 보기)"><table tabindex="0" class="tbl compact"><thead><tr><th>동</th><th>호</th><th>타입</th><th>구조옵션</th><th>색상</th><th>공구</th><th>부가옵션</th></tr></thead>
        <tbody>${pv.units.slice(0, 12).map((u) => html`<tr><td>${u.dong}</td><td>${u.ho}</td><td>${u.type ?? ''}</td><td>${u.struct_opt ?? ''}</td><td>${u.color ?? ''}</td><td>${u.gonggu ?? ''}</td><td>${u.extra_opt ?? ''}</td></tr>`)}</tbody></table></div>
      <div class="btns"><button class="btn primary" disabled=${busy || !pv.unit_count} onClick=${doImport}>${pv.unit_count}세대 넣기</button>
        <button class="btn ghost" onClick=${() => { setFile(null); setPv(null); }}>취소</button>
        <span class="muted small">이미 있는 세대는 파일에 있는 열만 고치고, 나머지와 기록·사진은 그대로 둡니다.</span></div>` : null}
  </section>`;
}

// 물량: 타입 × 구조옵션 묶음마다 한 번에
function QtyGroups({ siteId, onDone }) {
  const q = useAsync(() => GET(`/api/sites/${siteId}/qty-groups`), [siteId]);
  const [busy, run] = useBusy();
  if (!q.data) return html`<section class="card"><h2>물량</h2><${Loading} /></section>`;
  const { processes, groups } = q.data;
  const save = (g, p, v) => run(async () => {
    const r = await PUT(`/api/sites/${siteId}/quantities`, { by_type: { type: g.type, struct_opt: g.struct_opt, process_id: p.id, qty: v === '' ? null : +v } });
    toast(`${g.type || '타입 없음'}${g.struct_opt ? ' ' + g.struct_opt : ''} ${p.name}: ${r.updated}세대에 넣었습니다.`, 'ok');
    q.reload(true);
    onDone?.();
  });
  const shown = (v) => (v === null ? '' : typeof v === 'number' ? v : '');
  return html`<section class="card"><h2>물량 (타입 × 구조옵션 묶음으로 한 번에)</h2>
    <p class="muted small">칸에 m² 를 적고 다른 칸을 누르면 그 묶음의 세대 전체에 들어갑니다. 「세대마다 다름」은 엑셀이나 아래 세대 표의 「수정」으로 넣은 값입니다. 물량이 없으면 확정 때 「미등록」(0원)이 됩니다.</p>
    ${groups.length === 0 ? html`<div class="muted small">세대가 없습니다. 위에서 옵션표를 넣거나 세대를 만드세요.</div>` : html`
    <div class="tbl-scroll" tabindex="0" role="region" aria-label="표 (옆으로 밀어 보기)"><table tabindex="0" class="tbl compact"><thead><tr><th>타입</th><th>구조옵션</th><th>세대</th>${processes.map((p) => html`<th>${p.name} (${p.unit})</th>`)}</tr></thead><tbody>
      ${groups.map((g) => html`<tr><td><b>${g.type || '(타입 없음)'}</b></td><td>${g.struct_opt || '-'}</td><td>${g.n}</td>
        ${processes.map((p) => html`<td><input class="qty-in" type="number" step="0.1" min="0" disabled=${busy} value=${shown(g.qty[p.id])}
          placeholder=${g.qty[p.id] === 'mixed' ? '세대마다 다름' : g.qty[p.id] === 'partial' ? '일부만 있음' : '미등록'}
          onChange=${(e) => save(g, p, e.target.value)} aria-label=${`${g.type} ${g.struct_opt} ${p.name} 물량`} /></td>`)}</tr>`)}
    </tbody></table></div>`}
  </section>`;
}

function UnitEditSheet({ u, processes, qmap, naSet, close }) {
  const [f, setF] = useState({ type: u.type || '', struct_opt: u.struct_opt || '', color: u.color || '', gonggu: u.gonggu || '', extra_opt: u.extra_opt || '', excluded: !!u.excluded });
  const [qty, setQty] = useState(Object.fromEntries(processes.map((p) => [p.id, qmap.get(`${u.id}|${p.id}`) ?? ''])));
  const [na, setNa] = useState(Object.fromEntries(processes.map((p) => [p.id, naSet.has(`${u.id}|${p.id}`)])));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const submit = () => close({
    fields: f,
    qty: processes.filter((p) => String(qty[p.id]) !== String(qmap.get(`${u.id}|${p.id}`) ?? '')).map((p) => ({ unit_id: u.id, process_id: p.id, qty: qty[p.id] === '' ? null : +qty[p.id] })),
    na: processes.filter((p) => na[p.id] !== naSet.has(`${u.id}|${p.id}`)).map((p) => ({ unit_id: u.id, process_id: p.id, na: na[p.id], reason: '세대 구성에서 수정' })),
  });
  return html`<h3>${u.dong}-${u.ho} 수정</h3>
    <div class="form-grid">${[['type', '타입'], ['struct_opt', '구조옵션'], ['color', '색상'], ['gonggu', '공구'], ['extra_opt', '부가옵션']].map(([k, t]) => html`<label class="field"><span>${t}</span><input value=${f[k]} onInput=${set(k)} /></label>`)}</div>
    <h4>소공정별 물량 · 해당 없음</h4>
    ${processes.map((p) => html`<div class="alloc-row"><span>${p.name}</span><input type="number" step="0.1" value=${qty[p.id]} disabled=${na[p.id]} onInput=${(e) => setQty({ ...qty, [p.id]: e.target.value })} /><span class="u">${p.unit}</span>
      <label class="check small"><input type="checkbox" checked=${na[p.id]} onChange=${(e) => setNa({ ...na, [p.id]: e.target.checked })} /> 해당 없음</label></div>`)}
    <label class="check"><input type="checkbox" checked=${f.excluded} onChange=${set('excluded')} /> 세대 제외 (지우지 않고 진행률에서 뺌)</label>
    <div class="sheet-actions"><button class="btn big primary" onClick=${submit}>저장</button><button class="btn big ghost" onClick=${() => close(null)}>돌아가기</button></div>`;
}

// ───────────────────────── 구성원과 단가 ─────────────────────────

export function MembersPage({ siteId }) {
  const role = siteRole(siteId);
  const isMaster = role === 'master';
  const q = useAsync(() => Promise.all([GET(`/api/sites/${siteId}/members?all=1`), GET(`/api/sites/${siteId}/settings`)]).then(([m, s]) => ({ ...m, processes: s.processes, basis: s.site?.pay_basis })), [siteId]);
  const [nf, setNf] = useState({ name: '', phone: '', role: 'worker', process_ids: [] });
  const [tab, setTab] = useState(null);
  const [busy, run] = useBusy();
  if (!q.data) return html`<${WebLayout} siteId=${siteId} active="members">${q.error ? html`<${ErrorBox} error=${q.error} />` : html`<${Loading} />`}</${WebLayout}>`;
  const { members, processes, join_code: joinCode } = q.data;
  const active = members.filter((m) => m.status === 'active');
  const pending = members.filter((m) => m.status === 'pending');
  const removed = members.filter((m) => m.status === 'removed');
  const cur = tab || (pending.length ? 'pending' : 'members');
  const pname = (id) => processes.find((p) => p.id === id)?.name || '';
  const link = (m) => `${location.origin}/i/${m.invite_token}`;
  const reload = () => { q.reload(true); refreshMe().catch(() => {}); };
  const canTouch = (m) => isMaster || m.role === 'worker';
  const enabledProcs = processes.filter((p) => p.enabled);
  const unassigned = active.filter((m) => m.role === 'worker' && !m.process_ids.length);
  const setProcs = (m) => run(async () => {
    const pids = await editProcesses(siteId, m, enabledProcs);
    if (!pids) return;
    await PUT(`/api/sites/${siteId}/members/${m.id}`, { process_ids: pids });
    toast(`${m.name} 님 담당: ${pids.map(pname).join('·')}`, 'ok');
    reload();
  });
  const add = () => run(async () => {
    await POST(`/api/sites/${siteId}/members`, nf);
    toast(`${nf.name} 님을 추가했습니다. 「링크 복사」로 개인 초대 링크를 전달하거나, 본인이 회원가입하면 바로 이어집니다.`, 'ok', 5000);
    setNf({ name: '', phone: '', role: 'worker', process_ids: [] });
    reload();
  });
  const update = (m, body, msg) => run(async () => { await PUT(`/api/sites/${siteId}/members/${m.id}`, body); if (msg) toast(msg, 'ok'); reload(); });
  const setRole = (m, r) => run(async () => {
    if (r === m.role) return;
    if (!(await confirmSheet({ title: `${m.name} 님을 ${{ worker: '작업자로', manager: '현장소장으로', admin: '관리자(본사)로' }[r]} 바꿀까요?`, body: r === 'worker' ? '검수·확정·작업지시 권한이 없어집니다.' : r === 'manager' ? '검수·확정·작업지시·작업자 승인을 할 수 있게 됩니다.' : '보기와 전달사항·공지만 합니다.', ok: '바꾸기' }))) { q.reload(true); return; }
    await PUT(`/api/sites/${siteId}/members/${m.id}`, { role: r });
    toast('권한을 바꿨습니다. 기록에 남습니다.', 'ok');
    reload();
  });
  const edit = (m) => run(async () => {
    const r = await openSheet((close) => html`<${MemberSheet} m=${m} processes=${processes} basis=${q.data.basis} close=${close} />`);
    if (r) { await PUT(`/api/sites/${siteId}/members/${m.id}`, r); toast('저장했습니다.', 'ok'); reload(); }
  });
  const relink = (m) => run(async () => {
    if (!(await confirmSheet({ title: '개인 초대 링크를 새로 만들까요?', body: '폰을 바꿨거나 링크가 남에게 넘어갔을 때 씁니다. 예전 링크는 더 이상 쓸 수 없습니다.', ok: '새로 만들기' }))) return;
    const r = await POST(`/api/sites/${siteId}/members/${m.id}/relink`);
    copyText(`${location.origin}/i/${r.invite_token}`);
    q.reload(true);
  });
  const remove = (m) => run(async () => {
    if (!(await confirmSheet({ title: `${m.name} 님을 현장에서 뺄까요?`, body: '바로 이 현장에 못 들어옵니다. 지금까지의 작업 기록·사진·금액은 그대로 남고, 「뺀 사람」에서 언제든 다시 넣을 수 있습니다.', ok: '빼기', danger: true }))) return;
    await PUT(`/api/sites/${siteId}/members/${m.id}`, { status: 'removed' });
    toast(`${m.name} 님을 뺐습니다.`, 'ok');
    reload();
  });
  const tabs = [{ value: 'pending', label: '가입 요청', count: pending.length }, { value: 'members', label: '구성원', count: active.length }, { value: 'removed', label: '뺀 사람', count: removed.length }];
  return html`<${WebLayout} siteId=${siteId} active="members">
    <div class="row-between"><h1>${isMaster ? '구성원과 단가' : '구성원'} <small class="muted">${active.length}명</small></h1>
      ${getMe()?.user?.is_master ? html`<${Link} class="btn" to="/w/users">전체 회원 (모든 현장)</${Link}>` : null}</div>
    ${joinCode ? html`<section class="card join-card"><div class="row-between"><div><div class="muted small">현장 코드</div><b class="join-code">${joinCode}</b></div>
      <div class="btns"><button class="btn sm" onClick=${() => copyText(joinCode)}>코드 복사</button><button class="btn sm primary" onClick=${() => copyText(`${location.origin}/join/${joinCode}`)}>가입 링크 복사</button></div></div>
      <p class="muted small">이 링크(또는 코드)를 단톡방에 올리면, 각자 회원가입하고 「참여 요청」을 보냅니다. 여기 「가입 요청」에서 버튼 한 번으로 승인하세요.${isMaster ? html` 링크가 밖으로 퍼졌으면 <a href="#" onClick=${(e) => { e.preventDefault(); run(async () => { if (!(await confirmSheet({ title: '현장 코드를 새로 만들까요?', body: '예전 코드와 가입 링크는 더 이상 쓸 수 없습니다. 이미 들어온 사람은 그대로입니다.', ok: '새로 만들기' }))) return; await POST(`/api/sites/${siteId}/join-code`); q.reload(true); }); }}>코드 새로 만들기</a>.` : ''}</p></section>` : null}
    <${Tabs} value=${cur} onChange=${setTab} items=${tabs} />
    ${cur === 'pending' ? html`<${JoinRequests} siteId=${siteId} role=${role} rows=${pending} busy=${busy} run=${run} onDone=${reload} />
      <p class="muted small">「승인」을 누르면 ${isMaster ? '권한과 ' : ''}담당 공정(예: 양중·설치)을 고릅니다. 작업자는 고른 공정만 할 수 있습니다.</p>` : null}
    ${cur === 'members' && unassigned.length ? html`<div class="banner warn" role="alert"><b>담당 미지정 ${unassigned.length}명</b> — ${unassigned.map((m) => m.name).join(', ')}. 담당 공정을 정해야 작업할 수 있습니다.</div>` : null}
    ${cur === 'members' ? html`
    ${isMaster ? html`<section class="card"><h2>직접 추가</h2>
      <div class="form-grid">
        <label class="field"><span>이름</span><input value=${nf.name} onInput=${(e) => setNf({ ...nf, name: e.target.value })} /></label>
        <label class="field"><span>전화번호</span><input type="tel" value=${nf.phone} onInput=${(e) => setNf({ ...nf, phone: e.target.value })} placeholder="010-0000-0000" /></label>
        <label class="field"><span>권한</span><select value=${nf.role} onChange=${(e) => setNf({ ...nf, role: e.target.value })}><option value="worker">작업자</option><option value="manager">현장소장</option><option value="admin">관리자 (본사)</option></select></label>
      </div>
      ${nf.role === 'worker' ? html`<div class="field"><span>담당 공정 (하나 이상)</span><div class="chips">${enabledProcs.map((p) => html`<button type="button" class=${'chip' + (nf.process_ids.includes(p.id) ? ' on' : '')} onClick=${() => setNf({ ...nf, process_ids: nf.process_ids.includes(p.id) ? nf.process_ids.filter((x) => x !== p.id) : [...nf.process_ids, p.id] })}>${p.name}</button>`)}</div></div>` : null}
      <button class="btn primary" disabled=${busy || !nf.name || !nf.phone || (nf.role === 'worker' && !nf.process_ids.length)} onClick=${add}>추가</button>
    </section>` : null}
    <div class="tbl-scroll" tabindex="0" role="region" aria-label="표 (옆으로 밀어 보기)"><table tabindex="0" class="tbl"><thead><tr><th>이름</th><th>전화</th><th>권한</th><th>담당</th>${isMaster ? html`<th>단가</th>` : null}<th>확정</th><th /></tr></thead><tbody>
      ${active.map((m) => html`<tr><td><b>${m.name}</b>${m.has_account ? html` <span class="tag-ok">회원</span>` : null}${m.locked ? html` <span class="tx-bad small">잠김</span>` : null}${m.disabled ? html` <span class="tx-bad small">정지</span>` : null}</td><td>${m.phone}</td>
        <td>${isMaster ? html`<select class="role-sel" aria-label=${`${m.name} 권한`} value=${m.role} disabled=${busy} onChange=${(e) => setRole(m, e.target.value)}><option value="worker">작업자</option><option value="manager">현장소장</option><option value="admin">관리자(본사)</option></select>` : ROLE_LABEL[m.role]}</td>
        <td class="small">${m.role !== 'worker' ? (m.role === 'admin' ? '-' : '모든 공정') : html`<button class=${'linkbtn' + (m.process_ids.length ? '' : ' tx-bad')} disabled=${busy} onClick=${() => setProcs(m)}>${m.process_ids.length ? m.process_ids.map(pname).join(', ') : '미지정 — 정하기'}</button>`}</td>
        ${isMaster ? html`<td class="small">${Object.keys(m.prices || {}).length ? Object.entries(m.prices).map(([pid, v]) => `${pname(pid)} ${won(v)}`).join(', ') : '기본'}</td>` : null}
        <td>${m.confirmed}</td>
        <td class="btns nowrap-btns">${isMaster ? html`<button class="btn sm" onClick=${() => edit(m)}>수정</button><button class="btn sm" title="개인 초대 링크 (전화번호 뒤 4자리로 접속)" onClick=${() => copyText(link(m))}>초대 링크</button>` : null}${m.locked && isMaster ? html`<button class="btn sm" onClick=${() => update(m, { unlock: true }, '잠금을 풀었습니다.')}>잠금 해제</button>` : null}${isMaster ? html`<button class="btn sm ghost" title="폰을 바꿨거나 링크가 남에게 넘어갔을 때" onClick=${() => relink(m)}>링크 새로</button>` : null}
          ${canTouch(m) ? html`<button class="btn sm danger-outline" disabled=${busy} onClick=${() => remove(m)}>빼기</button>` : null}</td></tr>`)}
    </tbody></table></div>
    <p class="muted small">${isMaster ? '권한은 표에서 바로 바꿉니다. 「담당」을 누르면 작업자의 담당 공정을 바꿉니다. 단가는 공정 기본 단가를 쓰고 예외만 「수정」에서 적습니다.' : '「담당」을 누르면 작업자의 담당 공정을 바꿉니다. 권한 변경은 마스터에게 요청하세요.'}</p>` : null}
    ${cur === 'removed' ? html`<div class="tbl-scroll" tabindex="0" role="region" aria-label="표 (옆으로 밀어 보기)"><table tabindex="0" class="tbl"><thead><tr><th>이름</th><th>전화</th><th>예전 권한</th><th>뺀 날 / 거절한 날</th><th>확정</th><th /></tr></thead><tbody>
      ${removed.map((m) => html`<tr><td><b>${m.name}</b></td><td>${m.phone}</td><td>${ROLE_LABEL[m.role]}</td><td>${fmtTime(m.status_at)}</td><td>${m.confirmed}</td>
        <td class="btns">${canTouch(m) ? html`<button class="btn sm primary" disabled=${busy} onClick=${() => update(m, { status: 'active' }, `${m.name} 님을 다시 넣었습니다.`)}>다시 넣기</button>` : html`<span class="muted small">마스터만</span>`}</td></tr>`)}
      ${!removed.length ? html`<tr><td colspan="6" class="muted">뺀 사람이 없습니다.</td></tr>` : null}
    </tbody></table></div><p class="muted small">뺀 사람의 기록·사진·금액은 그대로 남습니다. 다시 넣으면 예전 권한으로 돌아옵니다.</p>` : null}
  </${WebLayout}>`;
}

function MemberSheet({ m, processes, basis, close }) {
  const [f, setF] = useState({ name: m.name, phone: m.phone, role: m.role, process_ids: m.process_ids, prices: Object.fromEntries(processes.map((p) => [p.id, m.prices?.[p.id] ?? ''])) });
  return html`<h3>${m.name} 수정</h3>
    <div class="form-grid">
      <label class="field"><span>이름</span><input value=${f.name} onInput=${(e) => setF({ ...f, name: e.target.value })} /></label>
      <label class="field"><span>전화번호</span><input value=${f.phone} onInput=${(e) => setF({ ...f, phone: e.target.value })} /></label>
      <label class="field"><span>권한</span><select value=${f.role} onChange=${(e) => setF({ ...f, role: e.target.value })}><option value="worker">작업자</option><option value="manager">현장소장</option><option value="admin">관리자 (본사)</option></select></label>
    </div>
    ${f.role === 'worker' ? html`<div class="field"><span>담당 공정 (하나 이상)</span><div class="chips">${processes.filter((p) => p.enabled).map((p) => html`<button type="button" class=${'chip' + (f.process_ids.includes(p.id) ? ' on' : '')} onClick=${() => setF({ ...f, process_ids: f.process_ids.includes(p.id) ? f.process_ids.filter((x) => x !== p.id) : [...f.process_ids, p.id] })}>${p.name}</button>`)}</div></div>` : null}
    <h4>예외 단가 (비우면 소공정 기본 단가)</h4>
    ${processes.map((p) => html`<div class="alloc-row"><span>${p.name}</span><input type="number" min="0" value=${f.prices[p.id]} placeholder=${p.base_price === null ? '미등록' : String(p.base_price)} onInput=${(e) => setF({ ...f, prices: { ...f.prices, [p.id]: e.target.value } })} /><span class="u">원/${basis === 'unit' ? '세대' : p.unit}</span></div>`)}
    <p class="muted small">전화번호를 바꾸면 로그인 4자리도 바뀝니다.</p>
    <div class="sheet-actions"><button class="btn big primary" disabled=${f.role === 'worker' && !f.process_ids.length} onClick=${() => close({ ...f, prices: Object.fromEntries(Object.entries(f.prices).map(([k, v]) => [k, v === '' ? null : +v])) })}>저장</button><button class="btn big ghost" onClick=${() => close(null)}>돌아가기</button></div>`;
}

export { F };

// ───────────────────────── 현황·통계 (관리자·현장소장·마스터) ─────────────────────────
export function StatsBody({ siteId }) {
  const q = useAsync(() => GET(`/api/sites/${siteId}/stats`), [siteId]);
  useInterval(() => q.reload(true), 120000);
  const d = q.data;
  if (!d) return q.error ? html`<${ErrorBox} error=${q.error} retry=${() => q.reload()} />` : html`<${Loading} />`;
  const pctOf = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
  const typeName = new Map(d.processes.map((p) => [p.id, p.name]));
  const types = d.by_type.map((t) => t.type);
  const cell = (t, pid) => d.matrix.find((m) => m.type === t && m.process_id === pid);
  return html`
    <div class="kpis">
      <div><span>우리가 작업할 총 세대</span><b>${d.total}</b><small>동 ${d.by_dong.length}개 · 타입 ${d.by_type.length}개${d.excluded ? ` · 제외 ${d.excluded}` : ''}</small></div>
      <div><span>완료 세대</span><b class="tx-ok">${d.done}</b><small>${pctOf(d.done, d.total)}% · 모든 소공정 확정</small></div>
      <div><span>진행 중</span><b>${d.progress}</b><small>일부 소공정 완료·확정</small></div>
      <div><span>잔여 세대</span><b class="tx-bad">${d.remaining}</b><small>시작 안 함 ${d.todo}</small></div>
    </div>
    <section class="card"><h2>타입별</h2>
      <div class="tbl-scroll" tabindex="0" role="region" aria-label="표 (옆으로 밀어 보기)"><table tabindex="0" class="tbl"><thead><tr><th>타입</th><th>세대</th><th>완료</th><th>진행 중</th><th>잔여</th><th>진행률</th><th>동별 세대</th></tr></thead><tbody>
        ${d.by_type.map((t) => html`<tr><td><b>${t.type}</b></td><td>${t.total}</td><td class="tx-ok">${t.done}</td><td>${t.progress}</td><td class="tx-bad">${t.remaining}</td>
          <td><div class="bar"><i style=${`width:${pctOf(t.done, t.total)}%`} /></div><span class="small">${pctOf(t.done, t.total)}%</span></td>
          <td class="small">${Object.entries(t.dongs).map(([dg, n]) => `${dg}동 ${n}`).join(' · ')}</td></tr>`)}
        <tr class="total"><td>합계</td><td>${d.total}</td><td>${d.done}</td><td>${d.progress}</td><td>${d.remaining}</td><td>${pctOf(d.done, d.total)}%</td><td /></tr>
      </tbody></table></div></section>
    <section class="card"><h2>동별</h2>
      <div class="tbl-scroll" tabindex="0" role="region" aria-label="표 (옆으로 밀어 보기)"><table tabindex="0" class="tbl"><thead><tr><th>동</th><th>공구</th><th>세대</th><th>타입 구성</th><th>완료</th><th>진행 중</th><th>잔여</th><th>진행률</th></tr></thead><tbody>
        ${d.by_dong.map((g) => html`<tr><td><b>${g.dong}동</b></td><td>${g.gonggu}</td><td>${g.total}</td><td class="small">${Object.entries(g.types).map(([t, n]) => `${t} ${n}`).join(' · ')}</td>
          <td class="tx-ok">${g.done}</td><td>${g.progress}</td><td class="tx-bad">${g.remaining}</td>
          <td><div class="bar"><i style=${`width:${pctOf(g.done, g.total)}%`} /></div><span class="small">${pctOf(g.done, g.total)}%</span></td></tr>`)}
      </tbody></table></div></section>
    <section class="card"><h2>시공현황표 (타입 × 소공정)</h2>
      <p class="muted small">칸마다 확정 / 대상 세대 · 괄호는 완료(검수 대기 포함) · 아래는 잔여</p>
      <div class="tbl-scroll" tabindex="0" role="region" aria-label="표 (옆으로 밀어 보기)"><table tabindex="0" class="tbl"><thead><tr><th>타입</th>${d.processes.map((p) => html`<th>${p.name}</th>`)}</tr></thead><tbody>
        ${types.map((t) => html`<tr><td><b>${t}</b></td>${d.processes.map((p) => { const m = cell(t, p.id); return m ? html`<td><b>${m.confirmed}</b> / ${m.total} <span class="muted small">(${m.completed})</span><div class="small tx-bad">잔여 ${m.remaining}</div></td>` : html`<td class="muted">-</td>`; })}</tr>`)}
      </tbody></table></div>
      <p class="muted small">완료 세대 = 해당 없음을 뺀 모든 소공정이 확정된 세대. 제외한 세대는 세지 않습니다. ${typeName.size ? '' : ''}</p>
    </section>`;
}

export function StatsPage({ siteId }) {
  return html`<${WebLayout} siteId=${siteId} active="stats"><h1>현황·통계</h1><${StatsBody} siteId=${siteId} /></${WebLayout}>`;
}

// ───────────────────────── 시공비 정산 (마스터, 타입별) ─────────────────────────
export function ContractPage({ siteId }) {
  const [period, setPeriod] = useState({ period: 'this' });
  const [custom, setCustom] = useState({ from: '', to: '' });
  const query = new URLSearchParams(period).toString();
  const q = useAsync(() => GET(`/api/sites/${siteId}/contract?${query}`), [siteId, query]);
  const [busy, run] = useBusy();
  const d = q.data;
  const savePrice = (type, pid, v) => run(async () => {
    await PUT(`/api/sites/${siteId}/type-prices`, { items: [{ type, process_id: pid, price: v === '' ? null : +v }] });
    toast(`${type} 단가를 저장했습니다.`, 'ok');
    q.reload(true);
  });
  return html`<${WebLayout} siteId=${siteId} active="contract">
    <div class="row-between"><h1>시공비 정산 <small class="muted">타입별 · 확정일 기준</small></h1>
      <button class="btn primary" onClick=${() => download(`/api/sites/${siteId}/contract.xlsx?${query}`).catch((e) => toast(e.message, 'bad'))}>시공비 정산 엑셀</button></div>
    <div class="filters">
      ${[['this', '이번 정산 기간'], ['last', '지난 정산 기간'], ['all', '전체 누계']].map(([v, t]) => html`<button class=${'btn sm' + (period.period === v ? ' primary' : '')} onClick=${() => setPeriod({ period: v })}>${t}</button>`)}
      <input type="date" aria-label="시작일" value=${custom.from} onInput=${(e) => setCustom({ ...custom, from: e.target.value })} /> ~ <input type="date" aria-label="끝일" value=${custom.to} onInput=${(e) => setCustom({ ...custom, to: e.target.value })} />
      <button class="btn sm" disabled=${!custom.from || !custom.to} onClick=${() => setPeriod({ from: custom.from, to: custom.to })}>직접 선택</button>
    </div>
    ${!d ? (q.error ? html`<${ErrorBox} error=${q.error} />` : html`<${Loading} />`) : html`
      <div class="muted small">${d.from} ~ ${d.to}</div>
      <div class="kpis"><div><span>이번 기간 시공비</span><b>${won(d.total.amount)}</b></div><div><span>누계 시공비</span><b>${won(d.total.amount_cum)}</b></div>
        <div><span>이번 기간 확정</span><b>${d.by_type.reduce((a, b) => a + b.period, 0)}</b><small>세대·소공정</small></div><div><span>누계 확정</span><b>${d.by_type.reduce((a, b) => a + b.cumulative, 0)}</b><small>세대·소공정</small></div></div>
      ${d.unpriced ? html`<div class="card warn small">단가가 없는 타입·소공정 ${d.unpriced}개는 0원으로 계산됩니다. 아래 표에 단가를 넣어 주세요.</div>` : null}
      <section class="card"><h2>타입별 합계</h2>
        <div class="tbl-scroll" tabindex="0" role="region" aria-label="표 (옆으로 밀어 보기)"><table tabindex="0" class="tbl"><thead><tr><th>타입</th><th>대상</th><th>이번 기간 확정</th><th>이번 기간 시공비</th><th>누계 확정</th><th>누계 시공비</th></tr></thead><tbody>
          ${d.by_type.map((t) => html`<tr><td><b>${t.type}</b></td><td>${t.total}</td><td>${t.period}</td><td><b>${won(t.amount)}</b></td><td>${t.cumulative}</td><td>${won(t.amount_cum)}</td></tr>`)}
          <tr class="total"><td>합계</td><td /><td>${d.by_type.reduce((a, b) => a + b.period, 0)}</td><td>${won(d.total.amount)}</td><td>${d.by_type.reduce((a, b) => a + b.cumulative, 0)}</td><td>${won(d.total.amount_cum)}</td></tr>
        </tbody></table></div></section>
      <section class="card"><h2>타입 × 소공정 단가와 작업 누계</h2>
        <p class="muted small">단가 칸(원/세대)에 적고 다른 곳을 누르면 저장됩니다. 금액 = 확정 세대수 × 단가. 옵션표의 타입별로 나뉩니다.</p>
        <div class="tbl-scroll" tabindex="0" role="region" aria-label="표 (옆으로 밀어 보기)"><table tabindex="0" class="tbl compact"><thead><tr><th>타입</th><th>소공정</th><th>대상</th><th>이번 기간</th><th>누계</th><th>잔여</th><th>단가(원/세대)</th><th>이번 기간 금액</th><th>누계 금액</th></tr></thead><tbody>
          ${d.rows.map((r) => html`<tr><td><b>${r.type}</b></td><td>${r.process}</td><td>${r.total}</td><td>${r.period}</td><td>${r.cumulative}</td><td class="tx-bad">${r.remaining}</td>
            <td><input class="qty-in" type="number" min="0" step="1000" disabled=${busy} value=${r.price ?? ''} placeholder="미등록" onChange=${(e) => savePrice(r.type, r.process_id, e.target.value)} aria-label=${`${r.type} ${r.process} 단가`} /></td>
            <td>${r.amount === null ? html`<span class="tx-fix">미등록</span>` : won(r.amount)}</td><td>${r.amount_cum === null ? '-' : won(r.amount_cum)}</td></tr>`)}
        </tbody></table></div>
        <p class="muted small">시공비는 발주처에 청구하는 금액이고, 작업자 인건비는 「인건비와 데이터」에서 따로 봅니다. 엑셀에는 타입별 시공비, 타입×소공정, 시공현황표, 동별 현황 4개 시트가 들어갑니다.</p>
      </section>`}
  </${WebLayout}>`;
}

// ───────────────────────── 전달사항 (관리자 → 현장소장) ─────────────────────────
export function DirectivesBody({ siteId, compact }) {
  const role = siteRole(siteId);
  const canSend = role === 'admin' || role === 'master';
  const q = useAsync(() => GET(`/api/sites/${siteId}/directives`), [siteId]);
  const [f, setF] = useState({ title: '', body: '', to_user: '', due: 'none', urgent: false });
  const [busy, run] = useBusy();
  useInterval(() => q.reload(true), 60000);
  if (!q.data) return q.error ? html`<${ErrorBox} error=${q.error} />` : html`<${Loading} />`;
  const send = () => run(async () => {
    if (!f.title.trim() && !f.body.trim()) { toast('전달할 내용을 적어 주세요.', 'warn'); return; }
    if (await act(siteId, 'directive_create', { ...f, to_user: f.to_user || null }, '현장소장에게 전달했습니다.')) {
      setF({ title: '', body: '', to_user: '', due: 'none', urgent: false });
      q.reload(true);
    }
  });
  const ack = (d) => run(async () => {
    const reply = await promptSheet({ title: d.title, label: '답장 (선택)', required: false, multiline: true, ok: '확인했습니다',
      extra: html`<div class="pre card">${d.body}</div><div class="muted small">${d.by} · ${fmtTime(d.created_at)}${d.due_date ? ` · ${fmtDate(d.due_date)}까지` : ''}</div>` });
    if (reply === undefined) return;
    if (await act(siteId, 'directive_ack', { directive_id: d.id, reply }, '확인을 보냈습니다.')) q.reload(true);
  });
  return html`
    ${canSend ? html`<section class="card"><h2>현장소장에게 전달</h2>
      <div class="form-grid">
        <label class="field"><span>받는 사람</span><select value=${f.to_user} onChange=${(e) => setF({ ...f, to_user: e.target.value })}>
          <option value="">현장소장 모두</option>${q.data.chiefs.map((c) => html`<option value=${c.user_id}>${c.name}</option>`)}</select></label>
        <label class="field"><span>제목</span><input value=${f.title} onInput=${(e) => setF({ ...f, title: e.target.value })} placeholder="예: 다음 주 자재 반입 일정" /></label>
        <label class="field"><span>기한</span><select value=${f.due} onChange=${(e) => setF({ ...f, due: e.target.value })}><option value="none">없음</option><option value="today">오늘</option><option value="tomorrow">내일</option><option value="3days">3일 안</option></select></label>
      </div>
      <label class="field"><span>내용</span><textarea rows="4" value=${f.body} onInput=${(e) => setF({ ...f, body: e.target.value })} /></label>
      <label class="check"><input type="checkbox" checked=${f.urgent} onChange=${(e) => setF({ ...f, urgent: e.target.checked })} /> 긴급</label>
      <button class="btn primary" disabled=${busy} onClick=${send}>전달하기</button>
      ${q.data.chiefs.length === 0 ? html`<p class="small tx-fix">이 현장에 현장소장이 없습니다. 마스터가 「구성원과 단가」에서 권한을 「현장소장」으로 지정해야 받습니다.</p>` : null}
    </section>` : null}
    <section class=${compact ? '' : 'card'}><h2>${canSend ? '보낸 전달사항' : '관리자 전달사항'}</h2>
      ${q.data.rows.length === 0 ? html`<div class="muted small">전달사항이 없습니다.</div>` : null}
      ${q.data.rows.map((d) => html`<div class=${'directive' + (!canSend && !d.mine_read ? ' unread' : '') + (d.urgent ? ' urgent' : '')}>
        <div class="row-between"><b>${d.urgent ? html`<span class="urgent-b">긴급</span> ` : null}${d.title}</b><span class="muted small">${fmtTime(d.created_at)}${d.due_date ? ` · ${fmtDate(d.due_date)}까지` : ''}</span></div>
        <div class="pre small">${d.body}</div>
        <div class="muted small">${d.by} → ${d.to_name}</div>
        ${canSend ? html`<div class="small">${d.reads.map((r) => html`<div><span class="tx-ok">✓ ${r.name}</span> ${fmtTime(r.read_at)} 확인${r.reply ? html` · 답장: <b>${r.reply}</b>` : null}</div>`)}
          ${d.unread.length ? html`<div class="tx-fix">아직 안 읽음: ${d.unread.join(', ')}</div>` : null}</div>`
    : d.mine_read ? html`<div class="small tx-ok">✓ ${fmtTime(d.mine_read.read_at)} 확인함${d.mine_read.reply ? ` · 내 답장: ${d.mine_read.reply}` : ''} <button class="link" onClick=${() => ack(d)}>답장 고치기</button></div>`
      : html`<button class="btn sm primary" disabled=${busy} onClick=${() => ack(d)}>확인했습니다 / 답장</button>`}
      </div>`)}
    </section>`;
}

export function DirectivesPage({ siteId }) {
  return html`<${WebLayout} siteId=${siteId} active="directives"><h1>전달사항</h1><${DirectivesBody} siteId=${siteId} /></${WebLayout}>`;
}

// ───────────────────────── 휴지통 (마스터) ─────────────────────────
function Trash({ onChange }) {
  const q = useAsync(() => GET('/api/trash'), []);
  const [busy, run] = useBusy();
  const list = q.data?.sites || [];
  if (!list.length) return null;
  const restore = (s) => run(async () => {
    await POST(`/api/sites/${s.id}/restore`);
    await refreshMe();
    toast(`${s.name} 현장을 되살렸습니다.`, 'ok');
    q.reload(true); onChange?.();
  });
  const purge = (s) => run(async () => {
    const v = await promptSheet({ title: '완전히 지울까요?', label: `앱 어디에서도 다시 볼 수 없습니다(기록은 서버 백업에만 남음). 현장 이름 「${s.name}」을 그대로 적어 주세요`, ok: '완전히 지우기' });
    if (v === null || v === undefined || v === false) return;
    await POST(`/api/sites/${s.id}/purge`, { confirm_name: v });
    toast('완전히 지웠습니다.', 'ok');
    q.reload(true);
  });
  return html`<section class="card"><h2>휴지통 <span class="cnt">${list.length}</span></h2>
    ${list.map((s) => html`<div class="trash-row" key=${s.id}><div><b>${s.name}</b><div class="muted small">${s.trade} · ${fmtTime(s.deleted_at)} 삭제</div></div>
      <div class="btns"><button class="btn sm primary" disabled=${busy} onClick=${() => restore(s)}>되살리기</button><button class="btn sm danger-outline" disabled=${busy} onClick=${() => purge(s)}>완전히 지우기</button></div></div>`)}
    <p class="muted small">되살리면 구성원·기록·사진이 모두 그대로 돌아옵니다.</p></section>`;
}

// ───────────────────────── 전체 회원 (마스터): 누가 어느 현장에 어떤 권한으로 ─────────────────────────
export function UsersPage() {
  const me = getMe();
  const q = useAsync(() => GET('/api/admin/users'), []);
  const [busy, run] = useBusy();
  const [find, setFind] = useState('');
  const [only, setOnly] = useState('all');
  const ST = { active: '', pending: '승인 대기', removed: '뺌' };
  const RL = { worker: '작업자', manager: '현장소장', admin: '관리자' };
  const act = (u, body, title, bodyText, ok, danger) => run(async () => {
    if (!(await confirmSheet({ title, body: bodyText, ok, danger }))) return;
    const r = await POST(`/api/admin/users/${u.id}`, body);
    if (r.temp_password) {
      await confirmSheet({ title: `${u.name} 님 임시 비밀번호: ${r.temp_password}`, body: `전화번호 ${u.phone} 와 이 번호로 로그인한 뒤 「내 정보」에서 바꾸게 알려 주세요. 이 창을 닫으면 다시 볼 수 없습니다.`, ok: '복사하고 닫기' });
      copyText(r.temp_password);
    } else toast('처리했습니다.', 'ok');
    q.reload(true);
  });
  const addSite = (u) => run(async () => {
    const r = await openSheet((close) => html`<${AddSiteSheet} u=${u} sites=${q.data.sites.filter((s) => !u.sites.some((x) => x.site_id === s.id && x.status === 'active'))} close=${close} />`);
    if (!r) return;
    await POST(`/api/admin/users/${u.id}/sites`, r);
    toast('현장에 넣었습니다.', 'ok');
    q.reload(true);
  });
  const d = q.data;
  const rows = (d?.users || []).filter((u) => {
    if (find && !`${u.name}${u.phone}`.replace(/-/g, '').includes(find.replace(/-/g, ''))) return false;
    if (only === 'disabled') return u.disabled;
    if (only === 'pending') return u.sites.some((s) => s.status === 'pending');
    if (only === 'manager') return u.sites.some((s) => s.status === 'active' && s.role !== 'worker');
    return true;
  });
  return html`<div class="web"><aside class="side"><div class="brand">DOWON 현장관리</div>
      <nav><${Link} to="/w">전체 현장</${Link}><${Link} class="on" to="/w/users">전체 회원</${Link}></nav>
      <div class="side-foot"><${Link} to="/account">내 정보</${Link}><a href="#" onClick=${(e) => { e.preventDefault(); logout(); }}>로그아웃</a><div class="muted small">${me?.user?.name} · 마스터</div></div></aside>
    <main class="main">
      <h1>전체 회원 <small class="muted">${d ? `${d.users.length}명` : ''}</small></h1>
      <p class="muted small">내 현장에 들어와 있거나 요청한 사람입니다. 현장별 승인·권한·빼기는 각 현장 「구성원과 단가」에서, 계정 정지·비밀번호 초기화는 여기서 합니다.</p>
      ${!d ? (q.error ? html`<${ErrorBox} error=${q.error} />` : html`<${Loading} />`) : html`
      <div class="row-gap"><input class="find" placeholder="이름·전화번호 찾기" value=${find} onInput=${(e) => setFind(e.target.value)} />
        <div class="seg small">${[['all', '전체'], ['pending', '승인 대기'], ['manager', '현장소장·관리자'], ['disabled', '정지']].map(([k, t]) => html`<button class=${only === k ? 'on' : ''} onClick=${() => setOnly(k)}>${t}</button>`)}</div></div>
      <div class="tbl-scroll" tabindex="0" role="region" aria-label="표 (옆으로 밀어 보기)"><table tabindex="0" class="tbl"><thead><tr><th>이름</th><th>전화</th><th>현장별 권한</th><th>최근 접속</th><th /></tr></thead><tbody>
        ${rows.map((u) => html`<tr class=${u.disabled ? 'row-off' : ''}><td><b>${u.name}</b>${u.has_account ? html` <span class="tag-ok">회원</span>` : html` <span class="muted small">링크만</span>`}${u.disabled ? html` <b class="tx-bad">정지</b>` : null}</td>
          <td>${u.phone}</td>
          <td><div class="site-roles">${u.sites.map((s) => html`<${Link} class=${'sr sr-' + s.status} to=${`/w/${s.site_id}/members`}>${s.site_name} · <b>${RL[s.role]}</b>${ST[s.status] ? ` · ${ST[s.status]}` : ''}</${Link}>`)}</div></td>
          <td class="small">${u.last_seen ? fmtTime(u.last_seen) : '-'}</td>
          <td class="btns">
            <button class="btn sm" disabled=${busy} onClick=${() => addSite(u)}>다른 현장에 넣기</button>
            ${u.has_account ? html`<button class="btn sm ghost" disabled=${busy} onClick=${() => act(u, { reset_password: true }, `${u.name} 님 비밀번호를 초기화할까요?`, '임시 비밀번호 6자리를 만들어 보여 줍니다. 지금 로그인된 폰·PC는 로그아웃됩니다.', '초기화')}>비밀번호 초기화</button>` : null}
            ${u.disabled
    ? html`<button class="btn sm primary" disabled=${busy} onClick=${() => act(u, { disabled: false }, `${u.name} 님 계정을 다시 쓸 수 있게 할까요?`, '정지 전 현장·권한 그대로 돌아갑니다.', '정지 풀기')}>정지 풀기</button>`
    : html`<button class="btn sm danger-outline" disabled=${busy} onClick=${() => act(u, { disabled: true }, `${u.name} 님 계정을 정지할까요?`, '모든 현장에서 바로 로그아웃되고 들어올 수 없습니다. 기록·사진은 그대로 남고 언제든 정지를 풀 수 있습니다. 한 현장에서만 빼려면 그 현장 「구성원」에서 「빼기」를 쓰세요.', '정지', true)}>정지</button>`}
          </td></tr>`)}
        ${!rows.length ? html`<tr><td colspan="5" class="muted">해당하는 회원이 없습니다.</td></tr>` : null}
      </tbody></table></div>`}
    </main></div>`;
}

function AddSiteSheet({ u, sites, close }) {
  const [f, setF] = useState({ site_id: sites[0]?.id || '', role: 'worker' });
  if (!sites.length) return html`<h3>${u.name} 님을 넣을 다른 현장이 없습니다</h3><div class="sheet-actions"><button class="btn big ghost" onClick=${() => close(null)}>닫기</button></div>`;
  return html`<h3>${u.name} 님을 다른 현장에 넣기</h3>
    <label class="field"><span>현장</span><select value=${f.site_id} onChange=${(e) => setF({ ...f, site_id: e.target.value })}>${sites.map((s) => html`<option value=${s.id}>${s.name}</option>`)}</select></label>
    <div class="field"><span>권한</span><div class="chips">${[['worker', '작업자'], ['manager', '현장소장'], ['admin', '관리자(본사)']].map(([k, t]) => html`<button type="button" class=${'chip' + (f.role === k ? ' on' : '')} onClick=${() => setF({ ...f, role: k })}>${t}</button>`)}</div></div>
    <p class="muted small">같은 계정이라 따로 가입할 필요가 없습니다. 로그인하면 「현장 고르기」에 바로 나타납니다.</p>
    <div class="sheet-actions"><button class="btn big primary" onClick=${() => close(f)}>넣기</button><button class="btn big ghost" onClick=${() => close(null)}>돌아가기</button></div>`;
}
