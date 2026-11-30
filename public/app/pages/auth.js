// 접속: 처음 설정, 비밀번호 로그인, 초대 링크 + 4자리, 현장 가입 링크
import { html, useState, useEffect, navigate, toast, Loading, useBusy, qs, Link } from '../ui.js';
import { GET, POST } from '../lib/api.js';
import { kvSet, kvGet, askPersist } from '../lib/idb.js';
import { refreshMe, getMe } from '../session.js';

export function SetupPage() {
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' });
  const [busy, run] = useBusy();
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      await POST('/api/setup', f);
      await refreshMe();
      toast('마스터 계정을 만들었습니다. 첫 현장을 개설하세요.', 'ok');
      navigate('/w', { replace: true });
    });
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return html`<div class="auth">
    <div class="brand">DOWON 현장관리</div>
    <h1>처음 설정</h1>
    <p class="muted">현장을 개설하고 운영할 마스터 계정을 만듭니다. 이 화면은 처음 한 번만 나옵니다.</p>
    <form onSubmit=${submit} class="stack">
      <label class="field"><span>이름 (회사 담당자)</span><input required value=${f.name} onInput=${set('name')} autocomplete="name" /></label>
      <label class="field"><span>이메일 (로그인 아이디)</span><input required type="email" value=${f.email} onInput=${set('email')} autocomplete="email" /></label>
      <label class="field"><span>전화번호 (선택)</span><input type="tel" value=${f.phone} onInput=${set('phone')} /></label>
      <label class="field"><span>비밀번호 (8자 이상)</span><input required type="password" minlength="8" value=${f.password} onInput=${set('password')} autocomplete="new-password" /></label>
      <button class="btn big primary" disabled=${busy}>${busy ? '만드는 중…' : '마스터 계정 만들기'}</button>
    </form>
  </div>`;
}

// 처음 화면 (로그인 전): 로그인 · 회원가입 · 현장 코드 · 초대 링크 안내
export function WelcomePage() {
  const [code, setCode] = useState('');
  const go = (e) => {
    e.preventDefault();
    const c = code.trim().replace(/^.*\/join\//, '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (c.length < 4) { toast('현장 코드나 가입 링크를 넣어 주세요.', 'warn'); return; }
    navigate(`/join/${c}`);
  };
  return html`<div class="auth welcome">
    <div class="hero"><div class="logo" aria-hidden="true">DW</div><h1>DOWON 현장관리</h1>
      <p class="muted">세대별 작업 완료 → 검수 → 확정 → 정산을 폰 하나로</p></div>
    <div class="stack">
      <${Link} class="btn big primary block" to="/login">로그인</${Link}>
      <${Link} class="btn big block outline" to="/signup">회원가입</${Link}>
    </div>
    <section class="card"><h2>현장 코드로 참여</h2>
      <p class="muted small">현장소장이나 마스터에게 받은 코드(또는 가입 링크)를 넣으세요.</p>
      <form class="row-gap" onSubmit=${go}><input class="code-in" aria-label="현장 코드" value=${code} onInput=${(e) => setCode(e.target.value)} placeholder="예: KKFLPMV9" autocapitalize="characters" /><button class="btn primary">다음</button></form></section>
    <section class="card"><h2>초대 링크를 받으셨나요?</h2><p class="muted small">카톡·문자로 받은 개인 링크를 누르면 전화번호 뒤 4자리만 눌러 바로 들어갑니다.</p></section>
  </div>`;
}

export function LoginPage({ googleClientId }) {
  const [f, setF] = useState({ login: '', password: '' });
  const [busy, run] = useBusy();
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      await POST('/api/login', f);
      await refreshMe();
      navigate(safeNext() || '/', { replace: true });
    });
  };
  useEffect(() => {
    if (!googleClientId) return;
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => {
      window.google?.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (r) => {
          try {
            await POST('/api/login/google', { credential: r.credential });
            await refreshMe();
            navigate('/', { replace: true });
          } catch (e) { toast(e.message, 'bad', 5000); }
        },
      });
      window.google?.accounts.id.renderButton(document.getElementById('gbtn'), { theme: 'outline', size: 'large', width: 300, text: 'signin_with', locale: 'ko' });
    };
    document.head.appendChild(s);
  }, [googleClientId]);
  return html`<div class="auth">
    <${Link} class="back" to="/welcome">← 처음 화면</${Link}>
    <div class="brand">DOWON 현장관리</div>
    <h1>로그인</h1>
    ${googleClientId ? html`<div id="gbtn" class="gbtn"></div><div class="or">또는</div>` : null}
    <form onSubmit=${submit} class="stack">
      <label class="field"><span>이메일 또는 전화번호</span><input required value=${f.login} onInput=${(e) => setF({ ...f, login: e.target.value })} autocomplete="username" /></label>
      <label class="field"><span>비밀번호</span><input required type="password" value=${f.password} onInput=${(e) => setF({ ...f, password: e.target.value })} autocomplete="current-password" /></label>
      <button class="btn big primary" disabled=${busy}>${busy ? '확인 중…' : '로그인'}</button>
    </form>
    <${Link} class="btn big block outline" to=${`/signup${location.search}`}>처음이신가요? 회원가입</${Link}>
    <details class="forgot"><summary>비밀번호를 잊었어요</summary>
      <p class="small">현장소장이나 마스터에게 「비밀번호 초기화」를 요청하세요. 임시 비밀번호 6자리를 알려 주면 그 번호로 들어와 「내 정보」에서 바꾸면 됩니다.<br />현장소장에게 받은 <b>개인 초대 링크</b>가 있으면 비밀번호 없이 전화번호 뒤 4자리로도 들어올 수 있습니다.</p></details>
    <p class="muted small">회원가입은 이름·전화번호·비밀번호만 넣으면 됩니다. 현장소장에게 받은 <b>개인 초대 링크</b>가 있으면 그 링크로 전화번호 뒤 4자리만 눌러 들어와도 됩니다.</p>
  </div>`;
}

// 로그인·가입 뒤 돌아갈 곳 (같은 사이트 주소만)
function safeNext() {
  const n = qs().next || '';
  return /^\/[A-Za-z0-9/_-]*$/.test(n) ? n : '';
}

const WISH = [['worker', '작업자'], ['manager', '현장소장'], ['admin', '관리자(본사)']];
function WishChips({ value, onChange }) {
  return html`<div class="field"><span>이 현장에서 맡을 일</span><div class="chips">${WISH.map(([k, t]) => html`<button type="button" class=${'chip' + (value === k ? ' on' : '')} onClick=${() => onChange(k)}>${t}</button>`)}</div>
    <small class="muted">승인하는 사람이 최종 권한을 정합니다.</small></div>`;
}

export function SignupPage() {
  const [f, setF] = useState({ name: '', phone: '', password: '', password2: '' });
  const [busy, run] = useBusy();
  const join = qs().join;
  const submit = (e) => {
    e.preventDefault();
    if (f.password !== f.password2) { toast('비밀번호 두 칸이 서로 다릅니다.', 'warn'); return; }
    run(async () => {
      const r = await POST('/api/signup', { name: f.name, phone: f.phone, password: f.password });
      await askPersist();
      if (join) {
        const j = await POST(`/api/join/${encodeURIComponent(join)}`, { role: qs().role || 'worker' });
        toast(j.status === 'joined' ? '현장에 들어왔습니다.' : `${j.site_name || '현장'}에 참여 요청을 보냈습니다. 승인되면 바로 열립니다.`, 'ok', 5000);
      } else toast(r.claimed ? '가입했습니다. 원래 들어가 있던 현장이 그대로 이어집니다.' : '가입했습니다. 현장 코드나 가입 링크로 현장에 참여하세요.', 'ok', 5000);
      await refreshMe();
      navigate('/', { replace: true });
    });
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return html`<div class="auth">
    <${Link} class="back" to=${join ? `/join/${join}` : '/welcome'}>← ${join ? '현장 참여' : '처음 화면'}</${Link}>
    <div class="brand">DOWON 현장관리</div>
    <h1>회원가입</h1>
    <p class="muted">한 번만 가입하면 여러 현장에서 같은 계정으로 씁니다.${join ? ' 가입하면 바로 현장 참여 요청이 갑니다.' : ''}</p>
    <form onSubmit=${submit} class="stack">
      <label class="field"><span>이름</span><input required value=${f.name} onInput=${set('name')} autocomplete="name" /></label>
      <label class="field"><span>전화번호 (로그인 아이디)</span><input required type="tel" inputmode="tel" placeholder="010-0000-0000" value=${f.phone} onInput=${set('phone')} autocomplete="tel" /></label>
      <label class="field"><span>비밀번호 (4자리 이상)</span><input required type="password" minlength="4" value=${f.password} onInput=${set('password')} autocomplete="new-password" /></label>
      <label class="field"><span>비밀번호 한 번 더</span><input required type="password" minlength="4" value=${f.password2} onInput=${set('password2')} autocomplete="new-password" /></label>
      <button class="btn big primary" disabled=${busy}>${busy ? '가입 중…' : join ? '가입하고 참여 요청' : '가입하기'}</button>
    </form>
    <p class="center"><${Link} to=${`/login${location.search}`}>이미 회원이면 로그인</${Link}></p>
    <p class="muted small">현장 명단에 이미 올라 있는 번호면, 같은 이름으로 가입했을 때 그 기록이 그대로 이어집니다.</p>
  </div>`;
}

export function InvitePage({ token }) {
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    GET(`/api/invite/${token}`).then(async (d) => {
      setInfo(d);
      await kvSet('invite_token', token).catch(() => {});
      if (d.logged_in_as) navigate(`/s/${d.site_id}`, { replace: true });
    }).catch(setErr);
  }, [token]);
  const press = async (k) => {
    if (busy) return;
    let next = pin;
    if (k === 'clear') next = '';
    else if (k === 'back') next = pin.slice(0, -1);
    else if (pin.length < 4) next = pin + k;
    setPin(next);
    setMsg('');
    if (next.length === 4) {
      setBusy(true);
      try {
        const r = await POST(`/api/invite/${token}/login`, { pin: next });
        await askPersist();
        await refreshMe();
        navigate(`/s/${r.site_id}`, { replace: true });
      } catch (e) {
        setMsg(e.message);
        setPin('');
        if (navigator.vibrate) navigator.vibrate(120);
      } finally {
        setBusy(false);
      }
    }
  };
  if (err) return html`<div class="auth"><div class="brand">DOWON 현장관리</div><div class="card error-box">${err.message}</div></div>`;
  if (!info) return html`<${Loading} />`;
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'];
  return html`<div class="auth pinpage">
    <div class="brand">DOWON 현장관리</div>
    <h1>${info.site_name}</h1>
    <div class="muted">${info.trade}</div>
    <div class="card who"><b>${info.name} 님</b><div class="muted small">${{ worker: '작업자', manager: '현장소장', admin: '관리자' }[info.role] || ''}</div></div>
    <p class="center"><b>전화번호 뒤 4자리를 눌러 주세요</b></p>
    <div class="pins" role="status" aria-label=${`${pin.length}자리 입력됨`}>${[0, 1, 2, 3].map((i) => html`<span class=${i < pin.length ? 'on' : ''} />`)}</div>
    ${msg ? html`<div class="pin-msg">${msg}</div>` : null}
    <div class="keypad">${keys.map((k) => html`<button type="button" disabled=${busy} class=${k.length > 1 ? 'fn' : ''} onClick=${() => press(k)}>${k === 'clear' ? '전부 지움' : k === 'back' ? '한 칸 지움' : k}</button>`)}</div>
    <p class="muted small center">카카오톡에서 열었다면 오른쪽 위 메뉴에서 「다른 브라우저로 열기」를 누르면 더 안정적입니다.</p>
  </div>`;
}

export function JoinPage({ code }) {
  const [site, setSite] = useState(null);
  const [err, setErr] = useState(null);
  const [me, setMe] = useState(undefined);
  const [wish, setWish] = useState('worker');
  const [quick, setQuick] = useState(false);
  const [f, setF] = useState({ name: '', phone: '' });
  const [pending, setPending] = useState(null);
  const [busy, run] = useBusy();
  useEffect(() => {
    GET(`/api/join/${code}`).then(setSite).catch(setErr);
    kvGet(`join:${code}`).then((t) => t && setPending(t)).catch(() => {});
    refreshMe().then(() => setMe(getMe())).catch(() => setMe(null));
  }, [code]);
  useEffect(() => {
    if (!pending) return;
    let stop = false;
    const tick = async () => {
      try {
        const r = await POST(`/api/join-status/${pending}`);
        if (r.status === 'active') {
          await askPersist();
          await refreshMe();
          navigate(`/s/${r.site_id}`, { replace: true });
          return;
        }
        if (r.status === 'removed') { setPending(null); toast('가입 요청이 거절되었습니다.', 'bad'); return; }
      } catch { /* 다음에 */ }
      if (!stop) setTimeout(tick, 15000);
    };
    tick();
    return () => { stop = true; };
  }, [pending]);
  // 회원: 버튼 한 번
  const request = () => run(async () => {
    const r = await POST(`/api/join/${code}`, { role: wish });
    await refreshMe();
    if (r.status === 'joined') { navigate(`/s/${r.site_id}`, { replace: true }); return; }
    toast('참여 요청을 보냈습니다. 승인되면 「현장 고르기」에 바로 나타납니다.', 'ok', 5000);
    navigate('/sites', { replace: true });
  });
  // 회원가입 없이 이름·번호로 (작업자)
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await POST(`/api/join/${code}`, { ...f, role: wish });
      if (r.status === 'joined') {
        await askPersist();
        await refreshMe();
        navigate(`/s/${r.site_id}`, { replace: true });
      } else {
        await kvSet(`join:${code}`, r.request_token);
        setPending(r.request_token);
      }
    });
  };
  if (err) return html`<div class="auth"><div class="brand">DOWON 현장관리</div><div class="card error-box">${err.message}</div></div>`;
  if (!site || me === undefined) return html`<${Loading} />`;
  const here = `/join/${code}`;
  return html`<div class="auth">
    <div class="brand">DOWON 현장관리</div>
    <h1>${site.site_name}</h1>
    <div class="muted">${site.trade} · 현장 참여</div>
    ${pending ? html`<div class="card"><b>가입 요청을 보냈습니다</b><p class="muted">현장소장이나 마스터가 승인하면 이 화면이 자동으로 넘어갑니다. 화면을 닫아도 다시 이 링크를 열면 이어집니다.</p><div class="spinner" /></div>`
    : me ? html`
    <div class="card who"><b>${me.user.name} 님</b><div class="muted small">${me.user.phone || me.user.email || ''}</div></div>
    <${WishChips} value=${wish} onChange=${setWish} />
    <button class="btn big primary block" disabled=${busy} onClick=${request}>참여 요청 보내기</button>
    <p class="muted small">명단에 이미 있으면 바로 들어가고, 없으면 승인을 기다립니다.</p>`
    : html`
    <${WishChips} value=${wish} onChange=${setWish} />
    <${Link} class="btn big primary block" to=${`/signup?join=${encodeURIComponent(code)}&role=${wish}`}>회원가입하고 참여 요청</${Link}>
    <${Link} class="btn big block outline" to=${`/login?next=${encodeURIComponent(here)}`}>이미 회원이면 로그인</${Link}>
    ${quick ? html`<form onSubmit=${submit} class="stack card">
      <label class="field"><span>이름</span><input required value=${f.name} onInput=${(e) => setF({ ...f, name: e.target.value })} autocomplete="name" /></label>
      <label class="field"><span>전화번호</span><input required type="tel" inputmode="tel" placeholder="010-0000-0000" value=${f.phone} onInput=${(e) => setF({ ...f, phone: e.target.value })} autocomplete="tel" /></label>
      <button class="btn big" disabled=${busy}>이름·번호로 요청</button>
      <p class="muted small">명단에 있는 번호는 바로 들어가고, 없는 번호는 「가입 요청」으로 갑니다. 다음부터는 현장소장에게 받은 개인 링크로 들어옵니다.</p>
    </form>` : html`<p class="center small"><a href="#" onClick=${(e) => { e.preventDefault(); setQuick(true); }}>회원가입 없이 이름·전화번호로만 요청하기</a></p>`}`}
  </div>`;
}
