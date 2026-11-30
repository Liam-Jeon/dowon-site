// 로그인 정보 (전파가 없을 때는 마지막으로 받은 정보)
import { GET, isNetErr } from './lib/api.js';
import { cacheGet, cacheSet } from './lib/idb.js';

let me = null;
const subs = new Set();

export function onMe(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

export async function refreshMe() {
  try {
    const r = await GET('/api/me?optional=1', { timeout: 10000 });
    me = r && r.user ? r : null;
    await cacheSet('me', me).catch(() => {});
  } catch (e) {
    if (e.status === 401) {
      me = null;
      await cacheSet('me', null).catch(() => {});
    } else if (isNetErr(e)) {
      const c = await cacheGet('me').catch(() => null);
      me = c?.v || null;
      if (me) me.offline = true;
    } else throw e;
  }
  subs.forEach((f) => f(me));
  return me;
}

export const getMe = () => me;

export function siteRole(siteId) {
  return me?.sites?.find((s) => s.id === siteId)?.role || null;
}
