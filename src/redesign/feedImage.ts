import { ikUrl } from '../utils/ikUrl';

// 목록(ART WORK · COMMONS) 칸 도판 주소. 격자와 미리 받기(feedWarm)가 같은 주소를 쓰도록 한곳에 둔다.

/** 도판 URL 기본값(srcSet 을 못 만드는 경우의 폴백) */
export function feedSrc(src: string): string {
  return ikUrl(src.startsWith('//') ? `https:${src}` : src, { w: 1200 });
}

/**
 * 칸 실측 폭: 1920 3열 ≈ 560px · 1440 3열 ≈ 475px · 390 2열 ≈ 185px. DPR 1~3 을 덮는 계단.
 * 600 · 960 을 둔 까닭(2026-12-03): 휴대폰 DPR3 은 585px, 1440 DPR2 는 950px 이 필요한데
 * 예전 계단(560 · 800 · 1120)에선 800 · 1120 을 받아 도판 하나가 30~45% 더 무거웠다.
 */
export const FEED_WIDTHS = [400, 600, 800, 960, 1120, 1600];
export const FEED_SIZES = '(max-width: 767px) 50vw, 33vw';

/**
 * [perf] 칸은 560px(모바일 185px)인데 전 도판을 w-1200 한 벌로 받고 있었다 —
 * /commons 34장 = 3.0MB(2026-08-30 실측). 브라우저가 뷰포트·DPR 을 보고 고르게 srcSet 을 준다.
 * ImageKit 변환이 안 되는 URL(GIF·외부 호스트·이미 쿼리가 붙은 것)은 폭이 바뀌지 않으므로 생략한다.
 */
export function feedSrcSet(src: string): string {
  const base = src.startsWith('//') ? `https:${src}` : src;
  if (ikUrl(base, { w: 400 }) === ikUrl(base, { w: 1600 })) return '';
  return FEED_WIDTHS.map((w) => `${ikUrl(base, { w })} ${w}w`).join(', ');
}

/** 화면 첫머리에 드는 칸 수(데스크톱 3열 × 2줄 · 휴대폰 2열 × 3줄). 이 칸들은 먼저 · 바로 받는다. */
export const FEED_FIRST = 6;
