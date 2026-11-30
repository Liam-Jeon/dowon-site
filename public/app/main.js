// 앱 시작과 화면 연결
import { html, render, useState, useEffect, useRoute, match, navigate, Toasts, Sheets, Loading, isDesktop, TabBar } from './ui.js';
import { GET, setUnauthorizedHandler } from './lib/api.js';
import { kick, refreshCounts, cleanup } from './lib/sync.js';
import { kvGet } from './lib/idb.js';
import { refreshMe, getMe, onMe, siteRole } from './session.js';
import { SetupPage, WelcomePage, LoginPage, SignupPage, InvitePage, JoinPage } from './pages/auth.js';
import { HomePage, SitesPage } from './pages/home.js';
import { BoardPage } from './pages/board.js';
import { UnitPage } from './pages/unit.js';
import { WorkorderPage, WoNewPage, NoticeNewPage } from './pages/workorder.js';
import { RecordsPage, QueuePage, SyncPage, AccountPage } from './pages/misc.js';
import * as W from './pages/web.js';

const PUBLIC = ['/setup', '/welcome', '/login', '/signup', '/i/:token', '/join/:code'];

function App() {
  const path = useRoute();
  const [boot, setBoot] = useState({ ready: false });
  const [, setMeTick] = useState(0);
  useEffect(() => onMe(() => setMeTick((t) => t + 1)), []);
  useEffect(() => {
    (async () => {
      let setup = null;
      try { setup = await GET('/api/setup', { timeout: 8000 }); } catch { /* 전파 없음 */ }
      const isPublic = PUBLIC.some((p) => match(p, path));
      if (setup?.needs_setup && path !== '/setup') navigate('/setup', { replace: true });
      if (!isPublic) await refreshMe().catch(() => null);
      setBoot({ ready: true, setup });
    })();
  }, []);
  useEffect(() => {
    setUnauthorizedHandler(async () => {
      if (PUBLIC.some((p) => match(p, location.pathname))) return;
      const tok = await kvGet('invite_token').catch(() => null);
      navigate(tok ? `/i/${tok}` : '/login', { replace: true });
    });
  }, []);
  if (!boot.ready) return html`<${Loading} text="DOWON 현장관리" />`;
  const me = getMe();
  const r = (pattern) => match(pattern, path);
  let m;
  if (path === '/setup') return html`<${SetupPage} />`;
  if (path === '/login') return html`<${LoginPage} googleClientId=${boot.setup?.google_client_id} />`;
  if (path === '/welcome') return html`<${WelcomePage} />`;
  if (path === '/signup') return html`<${SignupPage} />`;
  if ((m = r('/i/:token'))) return html`<${InvitePage} token=${m.token} />`;
  if ((m = r('/join/:code'))) return html`<${JoinPage} code=${m.code} />`;
  if (!me) {
    // 처음 온 사람은 처음 화면, 초대 링크로 들어온 적 있으면 그 링크로
    kvGet('invite_token').then((tok) => navigate(tok ? `/i/${tok}` : '/welcome', { replace: true })).catch(() => navigate('/welcome', { replace: true }));
    return html`<${Loading} />`;
  }
  if (path === '/' || path === '') {
    const sites = me.sites || [];
    if (me.user.is_master && isDesktop()) { navigate('/w', { replace: true }); return null; }
    if (sites.length === 1) {
      const s = sites[0];
      navigate(s.role === 'master' || s.role === 'admin' ? `/w/${s.id}/dashboard` : `/s/${s.id}`, { replace: true });
      return null;
    }
    navigate(me.user.is_master && !sites.length ? '/w' : '/sites', { replace: true });
    return null;
  }
  if (path === '/sites') return html`<${SitesPage} />`;
  if (path === '/account') return html`<${AccountPage} />`;
  if (path === '/w') return me.user.is_master ? html`<${W.OverviewPage} />` : html`<${SitesPage} />`;
  if (path === '/w/users') return me.user.is_master ? html`<${W.UsersPage} />` : html`<${SitesPage} />`;
  if ((m = r('/s/:siteId/sync'))) return html`<${SyncPage} siteId=${m.siteId} />`;
  // 현장 접근 확인
  const sm = path.match(/^\/[sw]\/([^/]+)/);
  if (sm && !siteRole(sm[1])) {
    return html`<div class="page"><div class="card">이 현장에 접근할 수 없습니다. <a href="/">처음으로</a></div></div>`;
  }
  // 폰 첫 화면들에는 아래 탭 (세대·작업지시처럼 한 단계 들어간 화면에는 없음 — 아이폰 방식)
  const tabs = (siteId, active, node) => html`${node}<${TabBar} siteId=${siteId} role=${siteRole(siteId)} active=${active} />`;
  if ((m = r('/s/:siteId'))) return tabs(m.siteId, 'home', html`<${HomePage} siteId=${m.siteId} key=${m.siteId} />`);
  if ((m = r('/s/:siteId/board'))) return tabs(m.siteId, 'board', html`<${BoardPage} siteId=${m.siteId} />`);
  if ((m = r('/s/:siteId/u/:unitId'))) return html`<${UnitPage} siteId=${m.siteId} unitId=${m.unitId} key=${m.unitId + location.search} />`;
  if ((m = r('/s/:siteId/wo/:woId'))) return html`<${WorkorderPage} siteId=${m.siteId} woId=${m.woId} key=${m.woId} />`;
  if ((m = r('/s/:siteId/wo-new'))) return html`<${WoNewPage} siteId=${m.siteId} />`;
  if ((m = r('/s/:siteId/notice-new'))) return html`<${NoticeNewPage} siteId=${m.siteId} />`;
  if ((m = r('/s/:siteId/records'))) return tabs(m.siteId, 'records', html`<${RecordsPage} siteId=${m.siteId} />`);
  if ((m = r('/s/:siteId/queue/:tab'))) return tabs(m.siteId, 'queue', html`<${QueuePage} siteId=${m.siteId} tab=${m.tab} key=${m.tab} />`);
  if ((m = r('/s/:siteId/stats'))) return tabs(m.siteId, 'stats', html`<div class="page"><header class="top"><a class="back" href=${`/s/${m.siteId}`}>← 홈</a><h1>현황·통계</h1></header><${W.StatsBody} siteId=${m.siteId} /></div>`);
  if ((m = r('/s/:siteId/directives'))) return html`<div class="page"><header class="top"><a class="back" href=${`/s/${m.siteId}`}>← 홈</a><h1>관리자 전달사항</h1></header><${W.DirectivesBody} siteId=${m.siteId} compact=${true} /></div>`;
  if ((m = r('/w/:siteId/stats'))) return html`<${W.StatsPage} siteId=${m.siteId} key=${m.siteId} />`;
  if ((m = r('/w/:siteId/contract'))) return html`<${W.ContractPage} siteId=${m.siteId} key=${m.siteId} />`;
  if ((m = r('/w/:siteId/directives'))) return html`<${W.DirectivesPage} siteId=${m.siteId} key=${m.siteId} />`;
  if ((m = r('/w/:siteId/dashboard'))) return html`<${W.DashboardPage} siteId=${m.siteId} key=${m.siteId} />`;
  if ((m = r('/w/:siteId/units'))) return html`<${W.UnitsStatusPage} siteId=${m.siteId} key=${m.siteId + location.search} />`;
  if ((m = r('/w/:siteId/inbox'))) { navigate(`/w/${m.siteId}/inbox/review`, { replace: true }); return null; }
  if ((m = r('/w/:siteId/inbox/:tab'))) return html`<${W.InboxPage} siteId=${m.siteId} tab=${m.tab} key=${m.siteId + m.tab} />`;
  if ((m = r('/w/:siteId/attendance'))) return html`<${W.AttendancePage} siteId=${m.siteId} key=${m.siteId} />`;
  if ((m = r('/w/:siteId/album'))) return html`<${W.AlbumPage} siteId=${m.siteId} key=${m.siteId} />`;
  if ((m = r('/w/:siteId/payroll'))) return html`<${W.PayrollPage} siteId=${m.siteId} key=${m.siteId} />`;
  if ((m = r('/w/:siteId/settings'))) return html`<${W.SettingsPage} siteId=${m.siteId} key=${m.siteId} />`;
  if ((m = r('/w/:siteId/setup-units'))) return html`<${W.UnitsConfigPage} siteId=${m.siteId} key=${m.siteId} />`;
  if ((m = r('/w/:siteId/members'))) return html`<${W.MembersPage} siteId=${m.siteId} key=${m.siteId} />`;
  if ((m = r('/w/:siteId/wo-new'))) return html`<${W.WebLayout} siteId=${m.siteId} active="wo-new"><${WoNewPage} siteId=${m.siteId} web=${true} /></${W.WebLayout}>`;
  if ((m = r('/w/:siteId/notice-new'))) return html`<${W.WebLayout} siteId=${m.siteId} active="attendance"><${NoticeNewPage} siteId=${m.siteId} web=${true} /></${W.WebLayout}>`;
  return html`<div class="page"><div class="card">없는 화면입니다. <a href="/">처음으로</a></div></div>`;
}

function Root() {
  return html`<${App} /><${Sheets} /><${Toasts} />`;
}

render(html`<${Root} />`, document.getElementById('app'));
// 예상 못 한 오류는 서버 기록에 남겨 원인을 찾는다
import('./lib/sync.js').then(({ reportClientError }) => {
  window.addEventListener('error', (e) => reportClientError('js', `${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => reportClientError('promise', `${e.reason?.name || ''} ${e.reason?.message || e.reason}`));
});

// 보관함 전송 시작, 오래된 것 정리
refreshCounts();
kick(1500);
setTimeout(() => cleanup({ keepDays: 3 }).catch(() => {}), 60000);

// 서비스 워커: 전파가 없어도 앱이 열리게
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // 새 버전 앱이 들어오면 한 번 새로 고침 (작성 중인 사진·내용은 폰 보관함에 있어 안전)
    let reloaded = false;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded || document.querySelector('.sheet')) return;
      reloaded = true;
      location.reload();
    });
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((reg) => {
      setInterval(() => reg.update().catch(() => {}), 10 * 60 * 1000);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            document.body.dataset.update = '1';
          }
        });
      });
    }).catch(() => {});
  });
}

// 폰에서는 표를 카드로 보여 준다: 각 칸에 머리줄 이름을 붙여 둔다 (CSS 가 「이름: 값」으로 표시)
function labelTables() {
  for (const t of document.querySelectorAll('table.tbl')) {
    const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    if (!heads.length) continue;
    for (const tr of t.querySelectorAll('tbody tr')) {
      let i = 0;
      for (const td of tr.children) {
        const label = heads[i] || '';
        if (td.getAttribute('data-label') !== label) td.setAttribute('data-label', label);
        const empty = !td.textContent.trim() && !td.querySelector('button, a, input, select, img');
        if (empty) td.setAttribute('data-empty', ''); else td.removeAttribute('data-empty');
        i += Number(td.getAttribute('colspan') || 1);
      }
    }
  }
}
let labelQueued = false;
new MutationObserver(() => {
  if (labelQueued) return;
  labelQueued = true;
  requestAnimationFrame(() => { labelQueued = false; labelTables(); });
}).observe(document.getElementById('app'), { childList: true, subtree: true });
