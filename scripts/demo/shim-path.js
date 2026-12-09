const normalize = (p) => { const abs = p.startsWith('/'); const out = []; for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); } return (abs ? '/' : '') + out.join('/'); };
const path = {
  sep: '/',
  join: (...a) => normalize(a.filter(Boolean).join('/')),
  resolve: (...a) => { let r = ''; for (const s of a) { if (!s) continue; r = s.startsWith('/') ? s : r + '/' + s; } return normalize(r.startsWith('/') ? r : '/srv/' + r); },
  dirname: (p) => { const n = normalize(p); const i = n.lastIndexOf('/'); return i <= 0 ? '/' : n.slice(0, i); },
  basename: (p, ext) => { const b = p.split('/').pop(); return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; },
  extname: (p) => { const b = p.split('/').pop(); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; },
  relative: (a, b) => b.replace(a + '/', ''),
  normalize,
};
export default path;
export const { join, resolve, dirname, basename, extname } = path;
