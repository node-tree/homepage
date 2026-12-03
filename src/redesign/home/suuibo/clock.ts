// 수의보 첫 화면 시계 — 〈열지 않는 서곡〉 115초를 1970년부터 흐른 초에 맞춰 되풀이한다.
// 같은 때 들어온 사람은 모두 같은 자리를 본다. 「소리」를 켜면 그동안은 음원 시각이 기준이 된다.
// 검증용: 홈 주소에 ?t=<초>(그 시각에 멈춤), ?t=<초>&play=1(그 시각부터 흐름).

export const SUUIBO_T = 115;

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

/** 바퀴 안 자리(0 ~ 115초). */
export const suuiboSec = (now = Date.now()) => ((suuiboTime(now) % SUUIBO_T) + SUUIBO_T) % SUUIBO_T;

/** 음원이 울리는 동안 시각의 기준을 음원으로 옮긴다(null이면 되돌림). */
export function setSuuiboSource(fn: (() => number) | null) { source = fn; }

export const pad3 = (n: number) => String(Math.floor(n)).padStart(3, '0');
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
