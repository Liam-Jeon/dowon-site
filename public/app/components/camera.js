// 사진 찍기 / 갤러리에서 고르기 → 처리 → 폰 보관함에 바로 저장 (+ 폰 갤러리에도 저장)
import { html, useRef, useState, useEffect, toast } from '../ui.js';
import { processPhoto, kstStamp } from '../lib/photo.js';
import { savePhoto, reportClientError } from '../lib/sync.js';
import { getBoot } from '../lib/store.js';

let lastPos = null;
export function rememberPos(p) { lastPos = p; }
function quickPos() {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition((p) => { lastPos = { lat: p.coords.latitude, lng: p.coords.longitude }; }, () => {}, { maximumAge: 300000, timeout: 5000 });
}

let iosHintShown = false;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// 아이폰은 사용자가 한 번 눌러야 사진 앱에 저장할 수 있어서 모아 두었다가 버튼으로 저장
const iosPending = [];
const iosSubs = new Set();
function iosChanged() { iosSubs.forEach((f) => f(iosPending.length)); }

function fileName(lines, ms) {
  const t = kstStamp(ms).replace(/[-: ]/g, (m) => (m === ' ' ? '_' : ''));
  return `DOWON_${(lines[0] || '현장').replace(/[\\/:*?"<>|·\s]+/g, '_')}_${t}.jpg`.replace(/_+/g, '_');
}

// 찍은 사진을 폰 갤러리(사진 앱)에 저장
function saveToGallery(blob, name) {
  if (isIOS() && navigator.canShare) {
    iosPending.push(new File([blob], name, { type: 'image/jpeg' }));
    iosChanged();
    return;
  }
  // 안드로이드: 내려받기 → 갤러리의 「Download」 앨범에 바로 보임
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

export function IosSaveButton() {
  const [n, setN] = useState(iosPending.length);
  useEffect(() => { iosSubs.add(setN); return () => iosSubs.delete(setN); }, []);
  if (!n) return null;
  const save = async () => {
    const files = iosPending.splice(0, iosPending.length);
    iosChanged();
    try {
      await navigator.share({ files });
    } catch (e) {
      // 취소하거나 실패하면 다시 누를 수 있게 남겨 둔다 (사진은 이미 앱 보관함에 있음)
      iosPending.unshift(...files);
      iosChanged();
      if (e?.name !== 'AbortError') toast('사진 앱에 저장하지 못했습니다. 다시 눌러 주세요.', 'warn');
    }
  };
  return html`<button type="button" class="btn big block ios-save" onClick=${save}>📥 사진 앱(갤러리)에 저장 · ${n}장<small>누른 뒤 「이미지 저장」</small></button>`;
}

// onShot(photoMeta) 는 저장이 끝난 사진마다 불린다
export function CameraButton({ siteId, stampLines, label, onShot, onBusy, children, class: cls = 'btn big primary block', disabled }) {
  const camRef = useRef();
  const galRef = useRef();
  const [previews, setPreviews] = useState([]); // 고르자마자 보여 줄 원본 미리보기 (처리 끝나면 사라짐)
  const site = getBoot(siteId)?.data?.site || {};
  const allowGallery = site.allow_gallery !== false;
  const pick = (ref) => {
    quickPos();
    ref.current.value = '';
    ref.current.click();
  };
  const handle = (source) => async (e) => {
    const files = [...(e.target.files || [])];
    if (!files.length) return;
    onBusy?.(true);
    const urls = files.map((f) => { try { return URL.createObjectURL(f); } catch { return null; } });
    setPreviews(urls.filter(Boolean));
    const t0 = Date.now();
    try {
      for (const [i, f] of files.entries()) {
        if (!/^image\//.test(f.type) && !/\.(jpe?g|png|heic|heif|webp)$/i.test(f.name)) { toast(`${f.name}: 사진 파일이 아닙니다.`, 'bad'); continue; }
        const p = await processPhoto(f, {
          stampLines, label: typeof label === 'function' ? label() : label, source,
        });
        await savePhoto(siteId, p, lastPos || {}); // 여기까지 끝나면 앱이 꺼져도 사진이 남는다
        onShot?.({ id: p.id, label: p.label, taken_at: p.taken_at, size: p.size, source });
        setPreviews((v) => v.filter((u) => u !== urls[i]));
        if (urls[i]) setTimeout(() => URL.revokeObjectURL(urls[i]), 5000);
        if (source === 'camera' && site.save_photo_to_device !== false) {
          saveToGallery(p.blob, fileName(stampLines, p.taken_at));
          if (isIOS() && !iosHintShown) { iosHintShown = true; toast('아이폰은 아래 「사진 앱에 저장」을 한 번 눌러야 갤러리에 저장됩니다.', 'info', 5000); }
        }
      }
      const ms = Date.now() - t0;
      if (ms > 6000) reportClientError('photo_slow', `${files.length}장 ${ms}ms ${files.map((f) => `${f.type || '?'} ${Math.round(f.size / 1024)}KB`).join(', ')}`);
      if (source === 'gallery' && files.length) toast(`갤러리 사진 ${files.length}장을 넣었습니다. 기록에 「갤러리 사진」으로 표시됩니다.`, 'info', 3500);
    } catch (err) {
      console.error(err);
      reportClientError(`photo_${source}`, `${err?.name || ''} ${err?.message || err}`);
      toast(`사진을 저장하지 못했습니다: ${err?.message || err}. 다시 해 주세요.`, 'bad', 6000);
    } finally {
      setPreviews([]);
      onBusy?.(false);
    }
  };
  return html`<div class="cam-row">
      <button type="button" class=${cls} onClick=${() => pick(camRef)} disabled=${disabled}>${children}</button>
      ${allowGallery ? html`<button type="button" class="btn gal" onClick=${() => pick(galRef)} disabled=${disabled} aria-label="갤러리에서 사진 고르기">갤러리에서<br />고르기</button>` : null}
    </div>
    ${previews.length ? html`<div class="thumbs">${previews.map((u) => html`<div class="photo processing" key=${u}><img src=${u} alt="방금 고른 사진" /><span class="proc-badge"><i class="spinner sm" aria-hidden="true"></i>넣는 중</span></div>`)}</div>` : null}
    <input ref=${camRef} type="file" accept="image/*" capture="environment" hidden onChange=${handle('camera')} />
    <input ref=${galRef} type="file" accept="image/*" multiple hidden onChange=${handle('gallery')} />
    <${IosSaveButton} />`;
}
