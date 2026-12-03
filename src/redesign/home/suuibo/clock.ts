// 수의보 첫 화면 시계 — 다섯 편(서곡 → 1 ~ 4악장) 830초를 1970년부터 흐른 초에 맞춰 되풀이한다.
// 같은 때 들어온 사람은 모두 같은 편 · 같은 자리를 본다. 「소리」를 켜면 그동안은 음원 시각이 기준이 된다.
// 검증용: 홈 주소에 ?t=<초>(한 바퀴 안 시각에 멈춤), ?t=<초>&play=1(그 시각부터 흐름).

export interface SuuiboPiece { key: string; name: string; title: string; T: number; start: number }

// 편 길이는 최종 음원 길이(초). public/suuibo/suite/<key>.json 의 T와 같아야 한다(build_suite.py가 맞춰 봄).
const TABLE: Omit<SuuiboPiece, 'start'>[] = [
  { key: 'overture', name: '서곡', title: '열지 않는 서곡', T: 115 },
  { key: 'm1', name: '1악장', title: '1악장 입다', T: 175 },
  { key: 'm2', name: '2악장', title: '2악장 재다', T: 145 },
  { key: 'm3', name: '3악장', title: '3악장 부식 클라이맥스', T: 247.7 },
  { key: 'm4', name: '4악장', title: '4악장 민요', T: 147.3 },
];
export const SUUIBO_PIECES: SuuiboPiece[] = (() => {
  let acc = 0;
  return TABLE.map(p => { const q = { ...p, start: acc }; acc += p.T; return q; });
})();
export const SUUIBO_T = 830;   // 115 + 175 + 145 + 247.7 + 147.3

let source: (() => number) | null = null;
let override: { t: number; play: boolean; start: number } | null = null, overrideKey: string | null = null;

// 주소가 바뀌면(SPA 이동 포함) 다시 읽는다 — /?t=20 에서 로고를 눌러 / 로 오면 공통 시계로 돌아간다.
function readOverride() {
  if (typeof window === 'undefined') return null;
  const key = window.location.pathname + window.location.search;
  if (key === overrideKey) return override;
  overrideKey = key; override = null;
  if (window.location.pathname !== '/') return override;
  const q = new URLSearchParams(window.location.search), t = parseFloat(q.get('t') ?? '');
  if (Number.isFinite(t) && t >= 0) override = { t, play: q.get('play') === '1', start: Date.now() };
  return override;
}

/** 지금 시각(초, 되풀이 전 절대값). 바퀴 안 자리 = 값 % SUUIBO_T, 몇째 바퀴 = floor(값 / SUUIBO_T). */
export function suuiboTime(now = Date.now()): number {
  if (source) return source();
  const o = readOverride();
  if (o) return o.play ? o.t + (now - o.start) / 1000 : o.t;
  return now / 1000;
}

/** 바퀴 안 자리(0 ~ 830초). */
export const cycleSec = (t: number) => { const r = t % SUUIBO_T; return r < 0 ? r + SUUIBO_T : r; };   // 양수는 그대로(830을 더하면 829.99…가 0으로 반올림됨)

/** 절대 시각 → 몇째 편 · 편 안 시각. */
export function locate(t: number) {
  const c = cycleSec(t);
  let i = SUUIBO_PIECES.length - 1;
  while (i > 0 && c < SUUIBO_PIECES[i].start) i--;
  const p = SUUIBO_PIECES[i];
  return { i, piece: p, c: Math.min(Math.max(c - p.start, 0), p.T) };
}

/** 지금 편과 편 안 자리(머리줄 시계용). */
export const suuiboNow = (now = Date.now()) => locate(suuiboTime(now));

/** 음원이 울리는 동안 시각의 기준을 음원으로 옮긴다(null이면 되돌림). */
export function setSuuiboSource(fn: (() => number) | null) { source = fn; }

export const pad3 = (n: number) => String(Math.floor(n)).padStart(3, '0');
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
