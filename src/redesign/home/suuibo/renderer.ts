// 수의보 첫 화면 그리기(canvas 2D) — 시안 r5 「동심 · 밤굿-나」(작가 채택 2026-12-03)를 옮긴 것.
// 시각 t의 그림은 t와 자료 값만으로 정해진다(난수 · 떨림 · 맥박 없음).
//   밑본: 판 전체(글자 · 쉼표 · 숨표 · 전자음향 호)가 흰 베빛으로 옅게 늘 보인다.
//   울리는 동안(t ~ end): 그 글자가 흰빛으로 서고, 끝나면 0.45초에 붉게 가라앉아 남는다.
//   쉼표 · 숨표 · 숨: 그 시각에 바로 붉게. 전자음향: 0.5초 칸마다 울리는 칸 흰빛, 지난 칸 붉음.
//   되풀이: 다 찬 판이 다음 바퀴 첫 1.2초 동안 고르게 옅어져 밑본만 남는다.
import type { SuuiboData, SuuiboUnit } from './data';

type RGB = [number, number, number];
const BG = '#0B0B0C', LIGHT = ['#1F1D1A', '#161514', '#0B0B0C'];
const BASE: RGB = [217, 213, 198], LIT: RGB = [201, 55, 44], NOW: RGB = [236, 232, 220];
const BASE_A = { desk: 0.40, phone: 0.52 };
const SETTLE = 0.45, NOW_LO = 0.72, NOW_HI = 1.0, A0_LO = 0.25, A0_HI = 0.70;
const CELL = 0.5, LOOP_FADE = 1.2, THIN_MM = 0.6, THIN_MIN_PX = 1;
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
type Key = 'base' | 'lit' | 'now';
const COLORS: Record<Key, RGB> = { base: BASE, lit: LIT, now: NOW };

interface Layout { w: number; h: number; dpr: number; phone: boolean; s: number; wf: number; ox: number; oy: number; k: number; sp: number; baseA: number }

export function createSuuiboRenderer(canvas: HTMLCanvasElement, D: SuuiboData, atlas: HTMLImageElement) {
  const ctx = canvas.getContext('2d')!;
  const U = D.units, E = D.elec;
  let lay: Layout | null = null, baseLayer: HTMLCanvasElement | null = null;
  let sprites: Record<Key, HTMLCanvasElement>[] = [];

  // 전자음향: 시각 → 고리 각도(원상 글자의 (시작 시각, 잉크 시작 각)을 닻으로 선형 보간)
  function angleAt(inst: 0 | 1, t: number) {
    const A = D.anchors[inst], n = A.length;
    if (t <= A[0][0]) return A[0][1];
    if (t >= A[n - 1][0]) return A[n - 1][1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m][0] <= t) lo = m; else hi = m; }
    return A[lo][1] + (A[hi][1] - A[lo][1]) * (t - A[lo][0]) / (A[hi][0] - A[lo][0]);
  }

  // 글자마다 색 입힌 조각(지금 = 흰빛 · 지난 = 붉음). 잉크 둘레만 잘린 칸이라 작다. 밑본 조각은 밑본을 그릴 때만 잠깐 만든다.
  function tinted(u: SuuiboUnit, sp: number, key: Key, into?: HTMLCanvasElement) {
    const w = Math.max(1, Math.ceil(u.aw / D.ppu * sp)), h = Math.max(1, Math.ceil(u.ah / D.ppu * sp));
    const c = into ?? document.createElement('canvas'); c.width = w; c.height = h;   // 크기를 다시 주면 비워진다
    const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high';
    g.drawImage(atlas, u.ax, u.ay, u.aw, u.ah, 0, 0, w, h);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = rgba(COLORS[key], 1); g.fillRect(0, 0, w, h);
    return c;
  }
  let spritesSp = 0;
  function buildSprites(sp: number) {
    if (sp === spritesSp) return;                 // 크기만 바뀌고 해상도가 같으면 다시 만들지 않는다(휴대폰 주소창 접힘 등)
    sprites = U.map(u => ({ lit: tinted(u, sp, 'lit'), now: tinted(u, sp, 'now') } as Record<Key, HTMLCanvasElement>));
    spritesSp = sp;
  }

  function stamp(c: CanvasRenderingContext2D, i: number, key: Key, alpha: number, spr?: HTMLCanvasElement) {
    if (alpha <= 0 || !lay) return;
    const u = U[i], d = lay.dpr, r = u.rot * Math.PI / 180, co = Math.cos(r) * lay.k, si = Math.sin(r) * lay.k;
    c.setTransform(co, si, -si, co, (lay.ox + u.x * lay.s) * d, (lay.oy + u.y * lay.s) * d);
    c.globalAlpha = Math.min(1, alpha);
    c.drawImage(spr ?? sprites[i][key], u.ox * lay.sp, u.oy * lay.sp);
  }

  // 전자음향 호: 고리 안쪽 길 위, a0 → a1(12시에서 시계방향 °), 굵기는 원상 mm(가장 가는 호만 1px 바닥).
  function arc(c: CanvasRenderingContext2D, inst: 0 | 1, a0: number, a1: number, wmm: number, key: Key, alpha: number) {
    if (alpha <= 0 || a1 <= a0 || !lay) return;
    const d = lay.dpr, rad = Math.PI / 180;
    c.setTransform(d, 0, 0, d, 0, 0); c.globalAlpha = 1;
    c.strokeStyle = rgba(COLORS[key], Math.min(1, alpha)); c.lineWidth = wmm * lay.s * lay.wf; c.lineCap = 'butt';
    c.beginPath();
    c.arc(lay.ox + D.center[0] * lay.s, lay.oy + D.center[1] * lay.s, D.trackMm[inst] * lay.s, (a0 - 90) * rad, (a1 - 90) * rad);
    c.stroke();
  }

  function resize(w: number, h: number, dpr: number) {
    const phone = w <= 767;
    canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr));
    // 테두리 = 바이올린 고리 반지름 + 글자 몸 18mm + 여유 9mm. 위는 헤더 아래 여백, 아래는 글 한 줄 자리를 비운다.
    const rb = D.ringMm[0] + 27, side = phone ? 16 : 40, top = phone ? 14 : 22, bot = phone ? h - 102 : h - 87;
    const s = Math.max(0.05, Math.min((w - 2 * side) / (2 * rb), (bot - top) / (2 * rb)));
    const cx = w / 2, cy = top + (bot - top) / 2;
    const dpu = D.mmPerUnit * s * dpr, sp = Math.max(2, Math.min(D.ppu, Math.ceil(dpu * 1.5)));   // 조각 해상도 = 화면의 1.5배(위 한도 = 아틀라스)
    lay = { w, h, dpr, phone, s, wf: Math.max(1, THIN_MIN_PX / (THIN_MM * s)), ox: cx - D.center[0] * s, oy: cy - D.center[1] * s,
            k: dpu / sp, sp, baseA: phone ? BASE_A.phone : BASE_A.desk };
    buildSprites(sp);
    baseLayer = baseLayer ?? document.createElement('canvas'); baseLayer.width = canvas.width; baseLayer.height = canvas.height;
    const b = baseLayer.getContext('2d')!; b.imageSmoothingQuality = 'high';
    b.fillStyle = BG; b.fillRect(0, 0, canvas.width, canvas.height);
    // 판 쪽에 고정된 빛(움직이지 않음)
    const lx = (cx - 2 * rb * s * 0.04) * dpr, ly = (cy - 2 * rb * s * 0.06) * dpr, lr = 2 * rb * s * 0.80 * dpr;
    const gr = b.createRadialGradient(lx, ly, 0, lx, ly, lr);
    gr.addColorStop(0, LIGHT[0]); gr.addColorStop(0.55, LIGHT[1]); gr.addColorStop(1, LIGHT[2]);
    b.fillStyle = gr; b.fillRect(0, 0, canvas.width, canvas.height);
    for (const e of E) arc(b, e.inst, e.a0, e.a1, e.w, 'base', lay.baseA);
    const work = document.createElement('canvas');                       // 밑본 조각은 작업 캔버스 하나를 돌려 쓴다
    for (let i = 0; i < U.length; i++) stamp(b, i, 'base', lay.baseA, tinted(U[i], sp, 'base', work));
    work.width = work.height = 0;
    b.setTransform(1, 0, 0, 1, 0, 0); b.globalAlpha = 1;
    return { s, bodyPx: 18 * s, thinPx: THIN_MM * s * lay.wf };
  }

  function drawRound(c: number, gain: number) {
    for (const e of E) {
      if (e.t0 > c) continue;
      const cur = c < e.t1 ? Math.max(e.t0, Math.floor(c / CELL) * CELL) : e.t1;   // 지금 칸의 시작(다 지났으면 끝)
      const prev = Math.max(e.t0, cur - CELL), v = Math.min(1, (c - cur) / SETTLE);
      if (v < 1 && cur > e.t0) {                     // 막 지난 칸이 가라앉는 중
        arc(ctx, e.inst, e.a0, angleAt(e.inst, prev), e.w, 'lit', gain);
        arc(ctx, e.inst, angleAt(e.inst, prev), angleAt(e.inst, cur), e.w, 'now', gain);
        arc(ctx, e.inst, angleAt(e.inst, prev), angleAt(e.inst, cur), e.w, 'lit', gain * v);
      } else arc(ctx, e.inst, e.a0, angleAt(e.inst, cur), e.w, 'lit', gain);
      if (c < e.t1) arc(ctx, e.inst, angleAt(e.inst, cur), angleAt(e.inst, c), e.w, 'now', gain);
    }
    for (let i = 0; i < U.length; i++) {
      const u = U[i];
      if (u.t > c) break;
      if (u.rest) { stamp(ctx, i, 'lit', gain); continue; }
      if (c < u.end) {
        const p = Math.min(1, (c - u.t) / Math.max(u.end - u.t, 1e-6)), ease = 1 - (1 - p) * (1 - p);
        const n0 = NOW_LO + (NOW_HI - NOW_LO) * (u.a0 - A0_LO) / (A0_HI - A0_LO);
        stamp(ctx, i, 'now', gain * (n0 + (1 - n0) * ease));
      } else {
        const v = Math.min(1, (c - u.end) / SETTLE);
        if (v < 1) stamp(ctx, i, 'now', gain);
        stamp(ctx, i, 'lit', gain * v);
      }
    }
  }

  /** 절대 시각 t(초)의 판을 그린다. */
  function draw(t: number) {
    if (!lay || !baseLayer) return;
    const T = D.T, c = ((t % T) + T) % T, round = Math.floor(t / T);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(baseLayer, 0, 0);                                     // 밑본이 불투명해 지우기는 필요 없다
    if (round > 0 && c < LOOP_FADE) drawRound(T, 1 - c / LOOP_FADE);
    drawRound(c, 1);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  }

  /** 다음에 그림이 바뀌기까지 남은 초(0 = 지금 바뀌는 중이라 매 프레임 그림). */
  function nextChange(t: number) {
    const T = D.T, c = ((t % T) + T) % T;
    if (Math.floor(t / T) > 0 && c < LOOP_FADE) return 0;
    let next = T - c;
    const busy = (u: SuuiboUnit) => !u.rest && u.t <= c && c < u.end + SETTLE;
    for (const u of U) { if (busy(u)) return 0; if (u.t > c) { next = Math.min(next, u.t - c); break; } }
    for (const e of E) {
      if (e.t0 <= c && c < e.t1 + SETTLE) return 0;
      if (e.t0 > c) next = Math.min(next, e.t0 - c);
    }
    return next;
  }

  return { resize, draw, nextChange, dispose: () => { sprites = []; spritesSp = 0; baseLayer = null; } };
}
export type SuuiboRenderer = ReturnType<typeof createSuuiboRenderer>;
