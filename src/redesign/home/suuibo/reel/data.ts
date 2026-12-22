// 수의보 첫 화면 「릴스 · 전체본 모습」 자료(편마다 json + 글자 그림 묶음). 만든 곳: _workspace/15_home_reelstyle/build_reel.py
// 알 자리는 싣지 않는다 — 브라우저가 글자 그림으로 만든다(engine.ts).
export interface ReelNote {
  i: 0 | 1; t: number; e: number; d: number;      // 고리(0 바이올린 · 1 대금) · 소리 시작 · 끝 · 길이(초, 편 안)
  q: [number, number]; rot: number; db: number;   // 고리 중심에서 본 자리(mm) · 돌림(°) · 소리 시작 세기(dB)
  fx?: 1; bd?: 1; x?: 1; tx?: 1; mg?: 1;          // 쉼표 · 숨표 · 금 / 아래 띠에도 냄 / 뒤에 붙인 표기 / 「활 쓸림」 글 / 합침 글자
  ln?: [number, number, number];                  // 장 경계 금: 끝점까지(mm) · 굵기(mm)
  s?: [number, number, number][];                 // 그림 조각 [조각 번호, 그림 안 x, y(px)]
  wh?: [number, number]; o?: [number, number];    // 그림 크기(px) · 그림 왼쪽 위(글자 단위, 없으면 −10, −10)
  mpu?: number; ib?: number[];                    // 합침 글자: 한 단위 mm · 먹 상자(단위)
}
export interface ReelRing { cen: [number, number]; rout: number; ext: number; ts: number[]; aa: number[] }
export interface ReelCut { t: number; f: number; shot: 'full' | 'two_arcs' | 'ring' | 'glyph' | 'band' | 'ring_big' | 'ring_small'; ring?: 'big' | 'small'; cells?: number; pose?: string }
export interface ReelCard { hanja: string; reading: string; en_name: string[]; sent: string; en_sent: string }
export interface ReelDoc {
  key: string; T: number; mpu: number; ppu: number; glyphOut: number; measureExt?: boolean;
  rings: [ReelRing, ReelRing]; allT: number[]; notes: ReelNote[];
  evn: [number, number, number, number][];        // 율 글자: 고리 · 시각 · 겹 · 글자 가운데 반지름(mm)
  arcs: [number, number, number, number, number, number, number, number | null][];   // 고리 · 시작 · 끝 · 각도 둘(°) · 반지름 · 굵기(mm) · 크기(dB)
  cuts: ReelCut[]; openCard: number; cutsRev: string; card: ReelCard;
  rects: [number, number, number, number][]; atlas: [number, number];
  pages: number; pageRows: number;                // 그림 묶음을 세로로 나눈 쪽 수 · 한 쪽의 줄 수(한 번에 푸는 그림을 작게 — 휴대폰 메모리)
}
export interface ReelAtlas { px: Uint8Array; w: number; h: number }     // 0 = 빈 곳 · 128 = 몸 · 255 = 테
export interface ReelPieceData { doc: ReelDoc; atlas: ReelAtlas }

const BASE = `${process.env.PUBLIC_URL || ''}/suuibo/reel`;
const WAIT_MS = 15000;

function loadImage(src: string, signal: AbortSignal) {
  return new Promise<HTMLImageElement>((ok, no) => {
    const img = new Image(); img.decoding = 'async';
    const done = () => { signal.removeEventListener('abort', stop); img.onload = img.onerror = null; };
    const stop = () => { done(); img.src = ''; no(new Error(`img ${src} 거둠`)); };
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop);
    img.onload = () => { done(); ok(img); };
    img.onerror = () => { done(); no(new Error(`img ${src}`)); };
    img.src = src;
  });
}

// 그림 묶음 → 한 채널 화소. 한꺼번에 읽으면 4배 메모리를 잠깐 먹으므로 띠로 나눠 읽는다(휴대폰 캔버스 한도 안).
function readPage(img: HTMLImageElement | ImageBitmap, px: Uint8Array, w: number, row0: number) {
  const h = 'naturalHeight' in img ? img.naturalHeight : img.height, iw = 'naturalWidth' in img ? img.naturalWidth : img.width, STRIP = 512;
  if (iw !== w || (row0 + h) * w > px.length) throw new Error('그림 묶음 쪽 크기 다름');
  const c = document.createElement('canvas'); c.width = w; c.height = Math.min(STRIP, h);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  for (let y = 0; y < h; y += STRIP) {
    const n = Math.min(STRIP, h - y);
    g.globalCompositeOperation = 'copy'; g.drawImage(img, 0, y, w, n, 0, 0, w, n);
    const d = g.getImageData(0, 0, w, n).data;
    for (let i = 0, o = (row0 + y) * w; i < w * n; i++) px[o + i] = d[4 * i] < 64 ? 0 : d[4 * i] < 192 ? 128 : 255;
  }
  c.width = c.height = 0;
  return h;
}

const cache = new Map<string, Promise<ReelPieceData>>();

/** 한 편의 자료를 받는다(한 번만 받고 같은 약속을 돌려준다). 실패하면 다음에 다시 받는다. */
export function loadReelPiece(key: string): Promise<ReelPieceData> {
  let p = cache.get(key);
  if (!p) {
    const ac = new AbortController(), id = window.setTimeout(() => ac.abort(), WAIT_MS);
    p = fetch(`${BASE}/${key}.json`, { signal: ac.signal }).then(r => { if (!r.ok) throw new Error(`${key}.json ${r.status}`); return r.json() as Promise<ReelDoc>; }).then(async doc => {
      // 쪽을 한 장씩 받아 읽고 바로 놓는다(푼 그림이 한꺼번에 메모리에 있지 않게).
      const [w, h] = doc.atlas, px = new Uint8Array(w * h); let rows = 0;
      for (let i = 0; i < doc.pages; i++) {
        const url = `${BASE}/${key}-${i}.webp`;
        if (typeof createImageBitmap === 'function') {      // 푼 그림을 읽자마자 놓는다(close) — <img>로 풀면 브라우저 그림 캐시에 한동안 남는다
          const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error(`${url} ${r.status}`);
          const bmp = await createImageBitmap(await r.blob());
          try { rows += readPage(bmp, px, w, i * doc.pageRows); } finally { bmp.close(); }
        } else { const img = await loadImage(url, ac.signal); rows += readPage(img, px, w, i * doc.pageRows); img.src = ''; }
      }
      if (rows !== h) throw new Error(`${key} 그림 묶음 크기 다름`);
      return { doc, atlas: { px, w, h } };
    }).catch(e => { ac.abort(); throw e; }).finally(() => clearTimeout(id));
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}
/** 다 쓴 편의 자료를 놓는다(그림 묶음이 크다). 다시 쓰일 땐 브라우저 캐시에서 받는다. */
export const dropReelPiece = (key: string) => { cache.delete(key); };
