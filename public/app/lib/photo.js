// 사진 처리: 방향 맞추기, 크기 줄이기, 아래에 동호수·소공정·시각·이름 넣기, 해시, 썸네일
import { sha256Hex, randomId } from './sha256.js';

const MAX_SIDE = 2048;
const THUMB_SIDE = 360;

// JPEG EXIF 의 촬영 시각(DateTimeOriginal) 읽기
export function exifTakenAt(buf) {
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return null;
    let off = 2;
    while (off < v.byteLength - 4) {
      const marker = v.getUint16(off);
      const size = v.getUint16(off + 2);
      if (marker === 0xffe1 && v.getUint32(off + 4) === 0x45786966) {
        const tiff = off + 10;
        const le = v.getUint16(tiff) === 0x4949;
        const u16 = (o) => v.getUint16(o, le);
        const u32 = (o) => v.getUint32(o, le);
        const readIfd = (ifd, tagWanted) => {
          const n = u16(tiff + ifd);
          for (let i = 0; i < n; i++) {
            const e = tiff + ifd + 2 + i * 12;
            if (u16(e) === tagWanted) return e;
          }
          return null;
        };
        const exifPtr = readIfd(u32(tiff + 4), 0x8769);
        if (!exifPtr) return null;
        const dt = readIfd(u32(exifPtr + 8), 0x9003) || readIfd(u32(exifPtr + 8), 0x9004);
        if (!dt) return null;
        const p = tiff + u32(dt + 8);
        let s = '';
        for (let i = 0; i < 19; i++) s += String.fromCharCode(v.getUint8(p + i));
        const m = s.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
        if (!m) return null;
        // 폰의 촬영 시각은 현지 시각이므로 브라우저 시간대로 해석
        const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
        return Number.isFinite(t) ? t : null;
      }
      if ((marker & 0xff00) !== 0xff00) break;
      off += 2 + size;
    }
  } catch { /* EXIF 가 없거나 깨짐 */ }
  return null;
}

async function decode(file) {
  if (globalThis.createImageBitmap) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch { /* 일부 브라우저는 옵션 미지원 */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}

function toBlob(canvas, q) {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('사진을 만들지 못했습니다. 다시 찍어 주세요.'))), 'image/jpeg', q));
}

function drawScaled(src, maxSide) {
  const w0 = src.width || src.naturalWidth;
  const h0 = src.height || src.naturalHeight;
  const s = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * s));
  const h = Math.max(1, Math.round(h0 * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  return { c, g, w, h };
}

function stamp(g, w, h, lines) {
  const fs = Math.max(14, Math.round(Math.min(w, h) * 0.032));
  const pad = Math.round(fs * 0.5);
  const bar = fs * lines.length + pad * 2 + Math.round(fs * 0.2) * (lines.length - 1);
  g.fillStyle = 'rgba(11,31,92,0.82)';
  g.fillRect(0, h - bar, w, bar);
  g.fillStyle = '#fff';
  g.font = `600 ${fs}px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`;
  g.textBaseline = 'top';
  lines.forEach((t, i) => g.fillText(t, pad, h - bar + pad + i * (fs + Math.round(fs * 0.2)), w - pad * 2));
}

// file → { id, blob, thumb, sha256, orig_sha256, taken_at, w, h }
export async function processPhoto(file, { stampLines = [], label = '', source = 'camera' } = {}) {
  const orig = await file.arrayBuffer();
  const origSha = await sha256Hex(orig);
  const exifAt = exifTakenAt(orig);
  // 카메라로 막 찍은 파일은 lastModified 가 지금이고, 오래된 파일은 과거다
  const takenAt = exifAt || file.lastModified || Date.now();
  const src = await decode(file);
  const main = drawScaled(src, MAX_SIDE);
  // 사진 아래 표기: 카메라는 지금 시각, 갤러리는 「갤러리」 + 원래 찍은 시각
  const timeLine = source === 'gallery' ? `갤러리 사진 · 찍은 시각 ${exifAt ? kstStamp(exifAt) : '알 수 없음'} · 올린 시각 ${kstStamp()}` : kstStamp();
  if (stampLines.length) stamp(main.g, main.w, main.h, [...stampLines, timeLine]);
  const blob = await toBlob(main.c, 0.85);
  const t = drawScaled(main.c, THUMB_SIDE);
  const thumb = await toBlob(t.c, 0.72);
  if (src.close) src.close();
  main.c.width = 0; // 메모리 바로 반환 (저사양 폰)
  t.c.width = 0;
  return {
    id: randomId('ph_'), blob, thumb, sha256: await sha256Hex(blob), orig_sha256: origSha,
    taken_at: source === 'gallery' ? (exifAt || file.lastModified || null) : takenAt, w: main.w, h: main.h, label, size: blob.size, source,
  };
}

export function kstStamp(ms = Date.now()) {
  const d = new Date(ms + 9 * 3600000).toISOString();
  return `${d.slice(0, 10)} ${d.slice(11, 16)}`;
}

// 사진을 폰에도 저장
export async function saveToDevice(photos, baseName) {
  const files = photos.map((p, i) => new File([p.blob], `${baseName}_${i + 1}.jpg`, { type: 'image/jpeg' }));
  if (navigator.canShare && navigator.canShare({ files }) && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
    await navigator.share({ files });
    return 'shared';
  }
  for (const f of files) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  return 'downloaded';
}
