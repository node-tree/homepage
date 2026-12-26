import { photoKey } from './detailOrder';
import { ikSrcSet, ikUrl } from '../../utils/ikUrl';

// ════════════════════════════════════════════════════════════════════════
// 사진 줄 — 한 줄에 놓인 사진은 **높이가 같고 양 끝이 글 폭에 맞는다**. 사진은 자르지 않는다(작가 규칙).
//   칸 너비를 사진 비율대로 나누면(너비 = 줄 높이 × 비율) 세로 사진과 가로 사진이 함께 있어도 높이가 맞는다.
//   사진 차례는 바꾸지 않는다. 어디서 줄을 끊을지만 고른다.
// ════════════════════════════════════════════════════════════════════════

export type PhotoSize = 'full' | 'half' | 'third' | undefined;

/** 사진 비율 목록 → 줄마다 몇 장인지. 크게 한 장과 작게 두 장이 번갈아 나오는 쪽을 고른다. */
export function photoRows(ratios: number[], sizes: PhotoSize[], width: number, gap: number, wide: boolean): number[] {
  const n = ratios.length;
  const tallest = wide ? Math.max(560, width / 1.3) : 440;
  const shortest = wide ? 130 : 80;
  const narrowest = wide ? 110 : 84;
  const cost = (from: number, k: number, before: number): number => {
    const row = ratios.slice(from, from + k);
    const sum = row.reduce((a, b) => a + b, 0);
    const height = (width - gap * (k - 1)) / sum;
    let c = 0;
    if (height > tallest) c += 8 + 40 * (height / tallest - 1);
    if (height < shortest) c += 8 + 40 * (shortest / height - 1);
    const slim = height * Math.min(...row);
    if (k > 1 && slim < narrowest) c += 4 + 20 * (narrowest / slim - 1);
    if (k === 1 && row[0] < 1) c += 3;
    if (k === 3 && row.some((r) => r > 1)) c += 1.5;
    if (before === k) c += k === 1 ? 1.2 : 1;
    if (!before && k > 1) c += 0.3;
    // 편집 화면에서 크기를 정한 사진은 그 뜻을 먼저 따른다.
    const want = sizes.slice(from, from + k);
    if (want.some(Boolean)) {
      const size = want[0];
      const count = size === 'full' ? 1 : size === 'half' ? 2 : wide ? 3 : 2;
      c += want.every((s) => s === size) && k === count ? -6 : 6;
    }
    return c;
  };
  // best[i][k] = i 번째부터 끝까지 놓을 때의 값(바로 앞줄이 k 장이었을 때)
  const best: { c: number; k: number }[][] = Array.from({ length: n + 1 }, () => []);
  for (let k = 0; k <= 3; k += 1) best[n][k] = { c: 0, k: 0 };
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let before = 0; before <= 3; before += 1) {
      let pick = { c: Infinity, k: 1 };
      for (let k = 1; k <= Math.min(3, n - i); k += 1) {
        const c = cost(i, k, before) + best[i + k][k].c;
        if (c < pick.c - 1e-9) pick = { c, k };
      }
      best[i][before] = pick;
    }
  }
  const rows: number[] = [];
  for (let i = 0, before = 0; i < n;) {
    const { k } = best[i][before];
    rows.push(k); i += k; before = k;
  }
  return rows;
}

/** 대표 사진이 세로에 가까우면 글 폭을 다 채우지 못한다. 뒤 사진 몇 장을 나란히 놓을지. */
export function besideLead(lead: number, next: number[]): number {
  if (lead >= 1.2 || !next.length) return 0;
  return lead + next[0] < 1.3 && next.length > 1 ? 2 : 1;
}

// ── 사진 비율 — 작은 판(폭 160)으로 먼저 읽는다. 큰 사진이 오기 전에 자리가 정해져 화면이 튀지 않는다.
const KEY = 'nt.ratio.v1';
const known = new Map<string, number>();
try {
  Object.entries(JSON.parse(sessionStorage.getItem(KEY) || '{}') as Record<string, number>).forEach(([k, v]) => known.set(k, v));
} catch { /* 저장소가 없으면 그때그때 읽는다 */ }

export const ratioOf = (img: HTMLImageElement): number => known.get(photoKey(img.src)) || 1.5;
export const hasRatio = (img: HTMLImageElement): boolean => known.has(photoKey(img.src));

export function learnRatio(img: HTMLImageElement, from: HTMLImageElement = img): void {
  if (!from.naturalWidth || !from.naturalHeight) return;
  known.set(photoKey(img.src), from.naturalWidth / from.naturalHeight);
  try { sessionStorage.setItem(KEY, JSON.stringify(Object.fromEntries(known))); } catch { /* 저장소가 없어도 된다 */ }
}

/** 아직 모르는 사진의 비율을 읽는다. 바꿀 수 없는 주소(GIF · 외부)는 본 사진이 온 뒤에 안다. */
export function probeRatios(images: HTMLImageElement[]): Promise<unknown> {
  return Promise.all(images.filter((img) => !hasRatio(img) && ikSrcSet(img.src)).map((img) => new Promise<void>((done) => {
    const small = new Image();
    small.onload = () => { learnRatio(img, small); done(); };
    small.onerror = () => done();
    small.src = ikUrl(img.src.replace(/\?tr=w-\d+,f-auto$/, ''), { w: 160 });
  })));
}
