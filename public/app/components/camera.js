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
  return html`<button type="button" class="btn block outline" onClick=${save}>사진 앱에 저장 (${n}장) · 「이미지 저장」을 누르세요</button>`;
}

// onShot(photoMeta) 는 저장이 끝난 사진마다 불린다
export function CameraButton({ siteId, stampLines, label, onShot, onBusy, children, class: cls = 'btn big primary block', disabled }) {
  const camRef = useRef();
  const galRef = useRef();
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
    try {
      for (const f of files) {
        if (!/^image\//.test(f.type) && !/\.(jpe?g|png|heic|heif|webp)$/i.test(f.name)) { toast(`${f.name}: 사진 파일이 아닙니다.`, 'bad'); continue; }
        const p = await processPhoto(f, {
          stampLines, label: typeof label === 'function' ? label() : label, source,
        });
        await savePhoto(siteId, p, lastPos || {}); // 여기까지 끝나면 앱이 꺼져도 사진이 남는다
        onShot?.({ id: p.id, label: p.label, taken_at: p.taken_at, size: p.size, source });
        if (source === 'camera' && site.save_photo_to_device !== false) saveToGallery(p.blob, fileName(stampLines, p.taken_at));
      }
      if (source === 'gallery' && files.length) toast(`갤러리 사진 ${files.length}장을 넣었습니다. 기록에 「갤러리 사진」으로 표시됩니다.`, 'info', 3500);
    } catch (err) {
      console.error(err);
      reportClientError(`photo_${source}`, `${err?.name || ''} ${err?.message || err}`);
      toast(`사진을 저장하지 못했습니다: ${err?.message || err}. 다시 해 주세요.`, 'bad', 6000);
    } finally {
      onBusy?.(false);
    }
  };
  return html`<div class="cam-row">
      <button type="button" class=${cls} onClick=${() => pick(camRef)} disabled=${disabled}>${children}</button>
      ${allowGallery ? html`<button type="button" class="btn gal" onClick=${() => pick(galRef)} disabled=${disabled} aria-label="갤러리에서 사진 고르기">갤러리에서<br />고르기</button>` : null}
    </div>
    <input ref=${camRef} type="file" accept="image/*" capture="environment" hidden onChange=${handle('camera')} />
    <input ref=${galRef} type="file" accept="image/*" multiple hidden onChange=${handle('gallery')} />
    <${IosSaveButton} />`;
}
