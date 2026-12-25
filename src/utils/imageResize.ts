// ═══════════════════════════════════════════════════════════════
// 업로드 전 브라우저 자동 손질 (canvas 기반)
//   · 긴 변 최대 2400px, JPEG quality ~0.82.
//   · 투명한 데가 있는 PNG · WebP 는 투명을 지킨다(JPEG 로 바꾸면 바탕이 검어진다).
//   · 2400px 이하여도 무거운 PNG(1.5MB 초과)는 투명이 없으면 JPEG 로 줄인다.
//   · 아이폰 HEIC: 브라우저가 읽으면(사파리) 여기서, 못 읽으면(크롬) ImageKit 이 받으면서 바꾼다(pre).
//   · GIF · SVG 는 그대로 둔다(움직임 · 선 보존).
// ═══════════════════════════════════════════════════════════════

const MAX_EDGE = 2400;
const JPEG_QUALITY = 0.82;
const HEAVY_BYTES = 1.5 * 1024 * 1024;
/** ImageKit 이 받으면서 하는 변환 — 브라우저가 못 읽는 HEIC 용 */
const HEIC_PRE = `w-${MAX_EDGE},h-${MAX_EDGE},c-at_max,f-jpg,q-85`;

export interface ResizeResult {
  blob: Blob;
  fileName: string;
  resized: boolean; // 실제로 리사이즈/재인코딩 되었는지
  /** 있으면 업로드 때 transformation.pre 로 넘긴다 */
  pre?: string;
}

const isGif = (file: File) => file.type === 'image/gif' || /\.gif$/i.test(file.name);
const isSvg = (file: File) => file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
const isHeic = (file: File) => /^image\/hei[cf]/.test(file.type) || /\.hei[cf]$/i.test(file.name);

/** 사진 파일인가. 크롬은 HEIC 의 종류(type)를 비워 두므로 확장자도 본다. */
export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || isHeic(file);
}

const withExt = (name: string, ext: string) => `${name.replace(/\.[^.]+$/, '')}.${ext}`;

/** 투명한 점이 하나라도 있는가 — 작게 줄여 훑는다. */
function hasTransparency(source: CanvasImageSource, w: number, h: number): boolean {
  const k = Math.min(1, 256 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return true; // 모르면 투명을 지키는 쪽으로
  ctx.drawImage(source, 0, 0, c.width, c.height);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

/** 파일을 업로드용 Blob 으로 준비한다. 손질하지 못하면 원본을 그대로 돌려준다. */
export async function prepareImageForUpload(file: File): Promise<ResizeResult> {
  const original: ResizeResult = { blob: file, fileName: file.name, resized: false };
  if (isGif(file) || isSvg(file) || !isImageFile(file)) return original;

  let source: ImageBitmap | HTMLImageElement;
  let width = 0;
  let height = 0;
  try {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(file);
      source = bmp;
      width = bmp.width;
      height = bmp.height;
    } else {
      const img = await loadImageElement(file);
      source = img;
      width = img.naturalWidth;
      height = img.naturalHeight;
    }
  } catch {
    return isHeic(file) ? { ...original, fileName: withExt(file.name, 'jpg'), pre: HEIC_PRE } : original;
  }

  try {
    const mayBeClear = /^image\/(png|webp|avif)$/.test(file.type) || /\.(png|webp|avif)$/i.test(file.name);
    const clear = mayBeClear && hasTransparency(source, width, height);
    const tooBig = Math.max(width, height) > MAX_EDGE;
    const heavy = mayBeClear && !clear && file.size > HEAVY_BYTES;
    if (!tooBig && !heavy && !isHeic(file)) return original;

    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return original;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

    const blob = await canvasToBlob(canvas, clear ? 'image/png' : 'image/jpeg', JPEG_QUALITY);
    if (!blob) return original;
    // 재인코딩 결과가 원본보다 크면(드물게) 원본 사용. HEIC 는 웹에서 바로 못 쓰니 바꾼 쪽을 쓴다.
    if (blob.size >= file.size && !isHeic(file)) return original;
    return { blob, fileName: withExt(file.name, clear ? 'png' : 'jpg'), resized: true };
  } finally {
    if ('close' in source) source.close();
  }
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('이미지 디코딩 실패'));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), type, quality);
  });
}
