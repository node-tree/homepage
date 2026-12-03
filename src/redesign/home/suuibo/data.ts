// 수의보 다섯 편 원상 자료(편마다 json + 잉크 그림 묶음). 만든 곳: _workspace/14_home_suuibo/build_suite.py
export interface SuuiboUnit {
  inst: 0 | 1; rest: boolean;               // inst 0 = 바이올린 고리 · 1 = 대금 고리, rest = 쉼표 · 숨표 · 숨
  t: number; end: number; a0: number;       // 소리 시작 · 끝(초, 편 안), 막 울린 글자의 첫 진하기
  x: number; y: number; rot: number;                // 판 위 자리(mm) · 돌림(°)
  ax: number; ay: number; aw: number; ah: number;   // 그림 묶음 안 잉크 칸(px, 잉크 둘레만 자름)
  ox: number; oy: number;                           // 잘린 칸 왼쪽 위(단위 좌표)
}
export interface SuuiboElec { inst: 0 | 1; layer: number; a0: number; a1: number; w: number; r: number; t0: number; t1: number }
export interface SuuiboData {
  key: string; name: string; title: string; T: number; mmPerUnit: number; ppu: number; thinMm: number;
  centers: [[number, number], [number, number]];
  bbox: { all: number[]; v: number[]; d: number[] };            // 잉크 둘레 상자(mm): 전체 · 바이올린 · 대금
  anchors: Record<string, [number, number][]>;                  // '<고리>/<겹>' → (시각, 각도) 닻
  units: SuuiboUnit[]; elec: SuuiboElec[];
}

const BASE = `${process.env.PUBLIC_URL || ''}/suuibo`;

// 받기마다 대기 상한을 둔다 — 응답이 끝나지 않아도 실패로 끝나야 다시 받기가 돈다.
// 한 편의 json · 그림은 한 신호로 묶어, 한쪽이 실패하면 다른 쪽 요청도 바로 거둔다(남은 요청에 다음 받기가 묶이지 않게).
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

async function loadJson(src: string, signal: AbortSignal) {
  const res = await fetch(src, { signal });
  if (!res.ok) throw new Error(`${src} ${res.status}`);
  return (await res.json()) as SuuiboData;
}

export interface SuuiboPieceData { data: SuuiboData; atlas: HTMLImageElement }

const cache = new Map<string, Promise<SuuiboPieceData>>();

/** 한 편의 자료를 받는다(한 번만 받고 같은 약속을 돌려준다). */
export function loadPiece(key: string): Promise<SuuiboPieceData> {
  let p = cache.get(key);
  if (!p) {
    // 둘 중 하나라도 실패하거나 WAIT_MS를 넘기면 둘 다 거두고 바로 실패한다.
    const ac = new AbortController(), id = window.setTimeout(() => ac.abort(), WAIT_MS);
    p = Promise.all([loadJson(`${BASE}/suite/${key}.json`, ac.signal), loadImage(`${BASE}/suite/${key}.webp`, ac.signal)])
      .then(([data, atlas]) => { data.units.sort((a, b) => a.t - b.t); return { data, atlas }; })
      .catch(e => { ac.abort(); throw e; })
      .finally(() => clearTimeout(id));
    p.catch(() => cache.delete(key));   // 실패하면 다음에 다시 받게
    cache.set(key, p);
  }
  return p;
}

// 다섯 편을 이어 붙인 음원 한 파일(830초). 개막 날 올린다 — 없으면 「소리」 단추가 나오지 않는다.
export const SUUIBO_AUDIO = `${BASE}/suuibo.mp3`;
