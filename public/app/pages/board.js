// 공사현황판 (폰)
import { html, useState, useEffect, Link, navigate, Loading, ErrorBox, SyncBar, useAsync, Tabs, useInterval, toast, CacheNote } from '../ui.js';
import { boardState, loadBoot, checkVersion, rememberBoard, recallBoard, peekBoot, onBoot } from '../lib/store.js';
import { Grid, Legend, dongsOf, enabledProcs, remaining, searchUnits, gongguOf } from '../components/grid.js';
import { siteRole } from '../session.js';

export function BoardPage({ siteId }) {
  const [tick, setTick] = useState(0);
  const q = useAsync(async () => {
    if (!(await peekBoot(siteId))) await loadBoot(siteId);
    else await loadBoot(siteId).catch(() => null); // 다른 사람이 올린 것도 바로 보이게 (15초에 한 번까지만 받음)
    return boardState(siteId);
  }, [siteId, tick]);
  const [sel, setSel] = useState(null);
  const [search, setSearch] = useState('');
  useEffect(() => { recallBoard(siteId).then((v) => setSel(v)); }, [siteId]);
  useEffect(() => {
    checkVersion(siteId);
    const off = onBoot((id) => { if (id === siteId) setTick((t) => t + 1); });
    const f = () => setTick((t) => t + 1);
    window.addEventListener('dowon:synced', f);
    window.addEventListener('dowon:queued', f);
    return () => { off(); window.removeEventListener('dowon:synced', f); window.removeEventListener('dowon:queued', f); };
  }, [siteId]);
  useInterval(() => checkVersion(siteId), 30000);
  if (q.error && !q.data) return html`<${ErrorBox} error=${q.error} retry=${() => q.reload()} />`;
  if (!q.data || !sel) return html`<${Loading} />`;
  const { boot, map } = q.data;
  const dongs = dongsOf(boot);
  if (!dongs.length) return html`<div class="page"><${Header2} siteId=${siteId} boot=${boot} /><div class="card">아직 세대가 없습니다. 마스터가 세대 구성을 넣어야 합니다.</div></div>`;
  const dong = dongs.includes(sel.dong) ? sel.dong : dongs[0];
  const role = siteRole(siteId);
  const mine = boot.data.me.process_ids;
  // 작업자는 자기 담당 공정만 본다
  const procs = enabledProcs(boot).filter((p) => role !== 'worker' || mine.includes(p.id));
  if (role === 'worker' && !procs.length) return html`<div class="page"><${Header2} siteId=${siteId} boot=${boot} /><div class="banner warn" role="alert"><b>아직 담당 공정이 없습니다.</b><br />현장소장에게 담당(예: 양중·설치) 지정을 요청하세요. 지정되면 여기에 내 공정 세대가 나옵니다.</div></div>`;
  const defaultProc = role === 'worker' ? procs[0].id : 'all';
  const processId = sel.processId && ((sel.processId === 'all' && role !== 'worker') || procs.some((p) => p.id === sel.processId)) ? sel.processId : defaultProc;
  const update = (patch) => {
    const v = { dong, processId, ...patch };
    setSel(v);
    rememberBoard(siteId, v);
  };
  const results = search ? searchUnits(boot, search) : [];
  const go = (u) => navigate(`/s/${siteId}/u/${u[0]}${processId !== 'all' ? `?p=${processId}` : ''}`);
  const onSearch = (e) => {
    e.preventDefault();
    if (results.length === 1) go(results[0]);
    else if (!results.length) toast('그 동호수를 찾지 못했습니다.', 'warn');
  };
  return html`<div class="page board">
    <${SyncBar} siteId=${siteId} />
    <${Header2} siteId=${siteId} boot=${boot} />
    <${CacheNote} res=${boot} />
    <form class="search" onSubmit=${onSearch}>
      <input type="search" inputmode="numeric" placeholder="동호수 검색 (예: 1503, 101 1503)" value=${search} onInput=${(e) => setSearch(e.target.value)} />
    </form>
    ${search && results.length > 1 ? html`<div class="results">${results.slice(0, 20).map((u) => html`<button class="chip" onClick=${() => go(u)}>${u[1]}-${u[2]}</button>`)}</div>` : null}
    <div class="dongs">${dongs.map((d) => html`<button class=${d === dong ? 'on' : ''} onClick=${() => update({ dong: d })}>${d}동${gongguOf(boot, d) ? html`<small class="gg">${gongguOf(boot, d)}</small>` : null}</button>`)}</div>
    <${Tabs} value=${processId} onChange=${(v) => update({ processId: v })}
      items=${[...(role === 'worker' ? [] : [{ value: 'all', label: '전체' }]), ...procs.map((p) => ({ value: p.id, label: p.name }))]} />
    <${Legend} rest=${remaining(boot, map, dong, processId)} />
    <${Grid} boot=${boot} map=${map} dong=${dong} processId=${processId} onPick=${go} />
  </div>`;
}

function Header2({ siteId, boot }) {
  const mgr = boot.data.role === 'manager';
  return html`<header class="top">
    <div class="top-row"><div><h1>공사현황판</h1><div class="sub">${boot.data.site.name}</div></div>
      ${mgr ? html`<${Link} class="btn sm primary" to=${`/s/${siteId}/wo-new`}>＋ 작업지시</${Link}>` : null}</div>
  </header>`;
}

export function preloadBoard(siteId) { return loadBoot(siteId); }
