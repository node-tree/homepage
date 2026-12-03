// 수의보 〈열지 않는 서곡〉 동심 원상 자료. 만든 곳: _workspace/14_home_suuibo/build_assets.py
export interface SuuiboUnit {
  id: string; inst: 0 | 1; rest: boolean;   // inst 0 = 바이올린(바깥 고리) · 1 = 대금(안 고리), rest = 쉼표 · 숨표 · 숨
  t: number; end: number; a0: number;       // 소리 시작 · 끝(초), 막 울린 글자의 첫 진하기
  x: number; y: number; rot: number;                // 판 위 자리(mm) · 돌림(°)
  ax: number; ay: number; aw: number; ah: number;   // 아틀라스 안 잉크 칸(px, 잉크 둘레만 자름)
  ox: number; oy: number;                           // 잘린 칸 왼쪽 위(단위 좌표)
}
export interface SuuiboElec { inst: 0 | 1; a0: number; a1: number; w: number; t0: number; t1: number }
export interface SuuiboData {
  T: number; mmPerUnit: number; box: [number, number, number, number]; ppu: number;
  center: [number, number]; ringMm: [number, number]; trackMm: [number, number];
  anchors: [number, number][][]; units: SuuiboUnit[]; elec: SuuiboElec[];
}

const BASE = `${process.env.PUBLIC_URL || ''}/suuibo`;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((ok, no) => {
    const img = new Image(); img.decoding = 'async';
    img.onload = () => ok(img); img.onerror = () => no(new Error(`img ${src}`)); img.src = src;
  });
}

export async function loadSuuibo() {
  const [res, atlas] = await Promise.all([fetch(`${BASE}/overture.json`), loadImage(`${BASE}/overture-glyphs.webp`)]);
  if (!res.ok) throw new Error(`overture.json ${res.status}`);
  const data = (await res.json()) as SuuiboData;
  data.units.sort((a, b) => a.t - b.t);
  return { data, atlas };
}

export const SUUIBO_AUDIO = `${BASE}/overture.mp3`;
