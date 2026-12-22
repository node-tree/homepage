// 수의보 첫 화면 그리기(canvas 2D) — 시안 r7 · r8 「다섯 편 원래 배치 · 밤굿-나 · 빛번짐 B · 맑은 빨강」(작가 채택 2026-12-03)을 옮긴 것.
// 시각 t의 그림은 t와 자료 값만으로 정해진다(난수 · 떨림 · 맥박 없음).
//   밑본: 판 전체(글자 · 쉼표 · 숨표 · 전자음향 호)가 흰 베빛으로 옅게 늘 보인다.
//   울리는 동안(t ~ end): 그 글자가 흰빛으로 서고, 끝나면 0.45초에 회백으로 가라앉아 남는다.
//   쉼표 · 숨표 · 숨: 그 시각에 바로 회백. 전자음향: 0.5초 칸마다 울리는 칸 흰빛, 지난 칸 회백.
//   빛번짐(B): 흰빛에서 빛이 번지고, 회백으로 가라앉는 동안 짧은 번짐이 식는다. 다 가라앉은 잉크엔 번짐이 없다.
//   2026-12-22 작가 「2번 수정해」: 첫 화면이 릴스 · 전체본 모습(흰 알)이 되어, 이 대체 판의 맑은 빨강 #D6202A를 회백으로 바꿈.
//   넘어감: 앞 편의 다 찬 판이 새 편 첫 1.2초 동안 고르게 옅어지고, 새 편 소리는 그 위에 제 시각대로 선다.
//   배치: 원상 판 그대로 두 고리(바이올린 · 대금). 휴대폰은 바이올린 위 · 대금 아래, 같은 배율.
import { locate, SUUIBO_PIECES } from './clock';
import type { SuuiboElec, SuuiboPieceData, SuuiboUnit } from './data';

type RGB = [number, number, number];
const BG = '#0B0B0C', LIGHT = ['#1F1D1A', '#161514', '#0B0B0C'];
const BASE: RGB = [217, 213, 198], LIT: RGB = [170, 168, 162], NOW: RGB = [236, 232, 220];   // 가라앉음 = 회백(밑본보다 밝고 울림 흰빛보다 어두움 · 12-22 빨강에서 바꿈)
const BASE_A = { desk: 0.40, phone: 0.52 };
const SETTLE = 0.45, NOW_LO = 0.72, NOW_HI = 1.0, A0_LO = 0.25, A0_HI = 0.70;
const CELL = 0.5, LOOP_FADE = 1.2, THIN_MIN_PX = 1;
const GLOW_R = 0.5, GLOW_WHITE = 0.85, GLOW_RED = 0.6, COOL = 0.9;   // 번짐 반경 = 글자 몸 × 0.5 · 흰 번짐 · 가라앉는 번짐 세기 · 그 번짐 식는 초
const TAIL = SETTLE + COOL;                                          // 소리가 끝난 뒤 그림이 바뀌는 시간
const PREP = 6;                                                      // 편 끝 몇 초 전에 다음 편 판을 미리 만들어 둘지
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
type Key = 'base' | 'lit' | 'now';
const COLORS: Record<Key, RGB> = { base: BASE, lit: LIT, now: NOW };
const RAD = Math.PI / 180;

interface Offset { ox: number; oy: number }
interface Layout {
  w: number; h: number; dpr: number; phone: boolean; s: number; wf: number; k: number; sp: number; baseA: number;
  g: [Offset, Offset];                       // 고리마다 판 → 화면 옮김(데스크톱은 둘이 같다)
}
interface Glow { q: number; a: HTMLCanvasElement; b: HTMLCanvasElement }

/** 한 편의 판. 크기(resize)마다 조각 · 밑본을 만들어 두고, 편 안 시각 c로 그린다. */
function createPiece({ data: D, atlas }: SuuiboPieceData) {
  const U = D.units, E = D.elec;
  const anchorsOf = E.map(e => D.anchors[`${e.inst}/${e.layer}`]);
  let lay: Layout | null = null, base: HTMLCanvasElement | null = null, glow: Glow | null = null;
  let sprites: Record<'lit' | 'now', HTMLCanvasElement>[] = [], spritesSp = 0, sizeKey = '';

  // 전자음향: 시각 → 그 고리 · 겹의 각도(호 끝점 (시각, 각도)을 닻으로 선형 보간). 시각은 호 안으로 묶는다.
  function angleAt(j: number, t: number) {
    const e = E[j], A = anchorsOf[j], n = A.length;
    t = Math.min(Math.max(t, e.t0), e.t1);
    if (t <= A[0][0]) return A[0][1];
    if (t >= A[n - 1][0]) return A[n - 1][1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m][0] <= t) lo = m; else hi = m; }
    return A[lo][1] + (A[hi][1] - A[lo][1]) * (t - A[lo][0]) / (A[hi][0] - A[lo][0]);
  }

  // 글자마다 색 입힌 조각. 잉크 둘레만 잘린 칸이라 작다. 밑본 조각은 밑본을 그릴 때만 잠깐 만든다.
  function tinted(u: SuuiboUnit, sp: number, key: Key, into?: HTMLCanvasElement) {
    const w = Math.max(1, Math.ceil(u.aw / D.ppu * sp)), h = Math.max(1, Math.ceil(u.ah / D.ppu * sp));
    const c = into ?? document.createElement('canvas'); c.width = w; c.height = h;   // 크기를 다시 주면 비워진다
    const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high';
    g.drawImage(atlas, u.ax, u.ay, u.aw, u.ah, 0, 0, w, h);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = rgba(COLORS[key], 1); g.fillRect(0, 0, w, h);
    return c;
  }

  function stamp(c: CanvasRenderingContext2D, i: number, spr: HTMLCanvasElement, alpha: number, q = 1) {
    if (alpha <= 0 || !lay) return;
    const u = U[i], L = lay, o = L.g[u.inst], d = L.dpr / q, r = u.rot * RAD, co = Math.cos(r) * L.k / q, si = Math.sin(r) * L.k / q;
    c.setTransform(co, si, -si, co, (o.ox + u.x * L.s) * d, (o.oy + u.y * L.s) * d);
    c.globalAlpha = Math.min(1, alpha);
    c.drawImage(spr, u.ox * L.sp, u.oy * L.sp);
  }

  // 전자음향 호: 그 고리 · 겹의 길 위, a0 → a1(12시에서 시계방향 °). 굵기는 원상 mm(가장 가는 호만 1px 바닥, 세 굵기 비율 그대로).
  function arc(c: CanvasRenderingContext2D, e: SuuiboElec, a0: number, a1: number, key: Key, alpha: number, q = 1) {
    if (alpha <= 0.003 || a1 <= a0 || !lay) return;
    const L = lay, o = L.g[e.inst], cen = D.centers[e.inst], d = L.dpr / q;
    c.setTransform(d, 0, 0, d, 0, 0); c.globalAlpha = 1;
    c.strokeStyle = rgba(COLORS[key], Math.min(1, alpha)); c.lineWidth = e.w * L.s * L.wf; c.lineCap = 'butt';
    c.beginPath();
    c.arc(o.ox + cen[0] * L.s, o.oy + cen[1] * L.s, e.r * L.s, (a0 - 90) * RAD, (a1 - 90) * RAD);
    c.stroke();
  }

  function resize(w: number, h: number, dpr: number, cw: number, ch: number) {
    const key = `${w}:${h}:${dpr}:${cw}:${ch}`;
    if (key === sizeKey && lay) return metrics();
    sizeKey = key;
    const phone = w <= 767, side = phone ? 16 : 40, top = phone ? 14 : 22, bot = phone ? h - 102 : h - 87;
    const aw = Math.max(1, w - 2 * side), ah = Math.max(1, bot - top), cx = w / 2, cy = top + ah / 2;
    const B = D.bbox, fit = (b: number[], px: number, py: number, s: number): Offset => ({ ox: px - (b[0] + b[2]) / 2 * s, oy: py - (b[1] + b[3]) / 2 * s });
    let s: number, g: [Offset, Offset];
    if (!phone) {                                   // 데스크톱: 원상 판 배치 그대로 두 고리의 잉크 둘레 상자를 맞춤
      const b = B.all; s = Math.max(0.02, Math.min(aw / (b[2] - b[0]), ah / (b[3] - b[1])));
      const o = fit(b, cx, cy, s); g = [o, o];
    } else {                                        // 휴대폰: 바이올린 위 · 대금 아래, 같은 배율, 사이 12px
      const v = B.v, dd = B.d, gap = 12, hv = v[3] - v[1], hd = dd[3] - dd[1];
      s = Math.max(0.02, Math.min(aw / Math.max(v[2] - v[0], dd[2] - dd[0]), (ah - gap) / (hv + hd)));
      const y0 = cy - (hv * s + gap + hd * s) / 2;
      g = [fit(v, cx, y0 + hv * s / 2, s), fit(dd, cx, y0 + hv * s + gap + hd * s / 2, s)];
    }
    const dpu = D.mmPerUnit * s * dpr, sp = Math.max(2, Math.min(D.ppu, Math.ceil(dpu * 1.5)));   // 조각 해상도 = 화면의 1.5배(위 한도 = 그림 묶음)
    lay = { w, h, dpr, phone, s, wf: Math.max(1, THIN_MIN_PX / (D.thinMm * s)), k: dpu / sp, sp, baseA: phone ? BASE_A.phone : BASE_A.desk, g };
    if (sp !== spritesSp) {                         // 해상도가 같으면 다시 만들지 않는다(휴대폰 주소창 접힘 등)
      sprites.forEach(o => { o.lit.width = o.lit.height = 0; o.now.width = o.now.height = 0; });
      sprites = U.map(u => ({ lit: tinted(u, sp, 'lit'), now: tinted(u, sp, 'now') }));
      spritesSp = sp;
    }
    // 번짐용 작은 캔버스 둘: 화면의 1/q, 그 절반. 줄였다 늘려 흐리면 반경이 대략 2q 기기 px = 글자 몸 × GLOW_R.
    const bodyPx = 12 * D.mmPerUnit * s, q = Math.max(1, GLOW_R * bodyPx * dpr / 2);
    const mk = (cw2: number, ch2: number) => { const c = document.createElement('canvas'); c.width = cw2; c.height = ch2; return c; };
    const gw = Math.max(2, Math.ceil(cw / q)), gh = Math.max(2, Math.ceil(ch / q));
    if (glow) { glow.a.width = glow.a.height = 0; glow.b.width = glow.b.height = 0; }
    glow = { q, a: mk(gw, gh), b: mk(Math.ceil(gw / 2), Math.ceil(gh / 2)) };
    // 밑본(불투명: 바탕 + 판 쪽에 고정된 빛 + 옅은 판 전체)
    base = base ?? document.createElement('canvas'); base.width = cw; base.height = ch;
    const b = base.getContext('2d')!; b.imageSmoothingQuality = 'high';
    b.fillStyle = BG; b.fillRect(0, 0, cw, ch);
    const R = Math.hypot(B.all[2] - B.all[0], B.all[3] - B.all[1]) / 2 * s;
    const lx = (cx - 2 * R * 0.04) * dpr, ly = (cy - 2 * R * 0.06) * dpr, lr = 2 * R * 0.80 * dpr;
    const gr = b.createRadialGradient(lx, ly, 0, lx, ly, lr);
    gr.addColorStop(0, LIGHT[0]); gr.addColorStop(0.55, LIGHT[1]); gr.addColorStop(1, LIGHT[2]);
    b.fillStyle = gr; b.fillRect(0, 0, cw, ch);
    for (const e of E) arc(b, e, e.a0, e.a1, 'base', lay.baseA);
    const work = document.createElement('canvas');                       // 밑본 조각은 작업 캔버스 하나를 돌려 쓴다
    for (let i = 0; i < U.length; i++) stamp(b, i, tinted(U[i], sp, 'base', work), lay.baseA);
    work.width = work.height = 0;
    b.setTransform(1, 0, 0, 1, 0, 0); b.globalAlpha = 1;
    return metrics();
  }

  function metrics() {
    const L = lay!;
    return { s: L.s, bodyPx: 12 * D.mmPerUnit * L.s, thinPx: D.thinMm * L.s * L.wf, glowPx: GLOW_R * 12 * D.mmPerUnit * L.s };
  }

  function drawBase(c: CanvasRenderingContext2D, alpha: number) {
    if (!base) return;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = alpha; c.drawImage(base, 0, 0); c.globalAlpha = 1;
  }

  // 편 안 시각 c에서 짙어진 잉크. gain = 전체 진하기(넘어감에만 씀).
  function drawRound(ctx: CanvasRenderingContext2D, c: number, gain: number) {
    if (!lay) return;
    for (let j = 0; j < E.length; j++) {
      const e = E[j];
      if (e.t0 > c) continue;
      const cur = c < e.t1 ? Math.max(e.t0, Math.floor(c / CELL) * CELL) : e.t1;   // 지금 칸의 시작(다 지났으면 끝)
      const prev = Math.max(e.t0, cur - CELL), v = Math.min(1, (c - cur) / SETTLE);
      if (v < 1 && cur > e.t0) {                     // 막 지난 칸이 가라앉는 중
        arc(ctx, e, e.a0, angleAt(j, prev), 'lit', gain);
        arc(ctx, e, angleAt(j, prev), angleAt(j, cur), 'now', gain);
        arc(ctx, e, angleAt(j, prev), angleAt(j, cur), 'lit', gain * v);
      } else arc(ctx, e, e.a0, angleAt(j, cur), 'lit', gain);
      if (c < e.t1) arc(ctx, e, angleAt(j, cur), angleAt(j, c), 'now', gain);
    }
    for (let i = 0; i < U.length; i++) {
      const u = U[i];
      if (u.t > c) break;
      if (u.rest) { stamp(ctx, i, sprites[i].lit, gain); continue; }
      if (c < u.end) {
        const p = Math.min(1, (c - u.t) / Math.max(u.end - u.t, 1e-6)), ease = 1 - (1 - p) * (1 - p);
        const n0 = NOW_LO + (NOW_HI - NOW_LO) * (u.a0 - A0_LO) / (A0_HI - A0_LO);
        stamp(ctx, i, sprites[i].now, gain * (n0 + (1 - n0) * ease));
      } else {
        const v = Math.min(1, (c - u.end) / SETTLE);
        if (v < 1) stamp(ctx, i, sprites[i].now, gain);
        stamp(ctx, i, sprites[i].lit, gain * v);
      }
    }
  }

  // 빛번짐: 편 안 시각 c에 「지금」인 잉크만 작은 캔버스에 모아 흐린 뒤 판 위(잉크 밑)에 더한다(blur 필터 없이 — 사파리에서도 같은 길).
  //   흰 번짐: 울리는 동안 = 그 글자의 흰빛 세기, 끝난 뒤 SETTLE초 동안 1 → 0. 붉은 번짐: SETTLE초 동안 0 → 1, 그 뒤 COOL초 동안 1 → 0.
  function drawGlow(ctx: CanvasRenderingContext2D, c: number) {
    if (!lay || !glow) return;
    const L = lay, G = glow, g = G.a.getContext('2d')!, d = L.dpr / G.q;
    const red = (dt: number) => (dt < SETTLE ? dt / SETTLE : Math.max(0, 1 - (dt - SETTLE) / COOL));
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, G.a.width, G.a.height); g.globalCompositeOperation = 'lighter';
    let any = false, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const mark = (x: number, y: number, r: number) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
    const reach = 40 * D.mmPerUnit * L.s * d;          // 한 단위 잉크가 닿는 가장 먼 거리
    const put = (i: number, key: 'lit' | 'now', alpha: number) => {
      if (alpha <= 0.003) return; any = true;
      stamp(g, i, sprites[i][key], alpha, G.q);
      const u = U[i], o = L.g[u.inst]; mark((o.ox + u.x * L.s) * d, (o.oy + u.y * L.s) * d, reach);
    };
    const line = (e: SuuiboElec, a0: number, a1: number, key: 'lit' | 'now', alpha: number) => {
      if (alpha <= 0.003 || a1 <= a0) return; any = true;
      arc(g, e, a0, a1, key, alpha, G.q);
      const o = L.g[e.inst], cen = D.centers[e.inst];
      for (const a of [a0, (a0 + a1) / 2, a1]) {
        mark((o.ox + (cen[0] + e.r * Math.sin(a * RAD)) * L.s) * d, (o.oy + (cen[1] - e.r * Math.cos(a * RAD)) * L.s) * d,
          Math.abs(a1 - a0) * RAD * e.r * L.s * d / 2 + 2);
      }
    };
    for (let i = 0; i < U.length; i++) {
      const u = U[i];
      if (u.t > c) break;
      if (u.rest || c >= u.end + TAIL) continue;
      if (c < u.end) {
        const p = Math.min(1, (c - u.t) / Math.max(u.end - u.t, 1e-6)), ease = 1 - (1 - p) * (1 - p);
        const n0 = NOW_LO + (NOW_HI - NOW_LO) * (u.a0 - A0_LO) / (A0_HI - A0_LO);
        put(i, 'now', GLOW_WHITE * (n0 + (1 - n0) * ease));
      } else { const dt = c - u.end; put(i, 'now', GLOW_WHITE * (1 - dt / SETTLE)); put(i, 'lit', GLOW_RED * red(dt)); }
    }
    for (let j = 0; j < E.length; j++) {
      const e = E[j];
      if (e.t0 > c || c >= e.t1 + TAIL + CELL) continue;
      if (c < e.t1) { const cur = Math.max(e.t0, Math.floor(c / CELL) * CELL); line(e, angleAt(j, cur), angleAt(j, c), 'now', GLOW_WHITE); }
      let k1 = c < e.t1 ? Math.max(e.t0, Math.floor(c / CELL) * CELL) : e.t1;   // 지난 칸들: 칸이 끝난 때부터 흰 번짐이 꺼지고 붉은 번짐이 올랐다 식음
      while (k1 > e.t0 + 1e-9 && c - k1 < TAIL) {
        const k0 = Math.max(e.t0, (Math.ceil(k1 / CELL - 1e-9) - 1) * CELL), dt = c - k1;
        line(e, angleAt(j, k0), angleAt(j, k1), 'now', GLOW_WHITE * (1 - dt / SETTLE));
        line(e, angleAt(j, k0), angleAt(j, k1), 'lit', GLOW_RED * red(dt));
        k1 = k0;
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    if (!any) return;
    // 줄였다(절반) 늘리기 = 흐림. 번짐이 있는 구역(짝수 칸으로 맞춘 네모)만 다룬다.
    const W1 = G.a.width, H1 = G.a.height, bx0 = Math.max(0, (Math.floor(x0) - 4) & ~1), by0 = Math.max(0, (Math.floor(y0) - 4) & ~1);
    const bw = Math.min(W1 - bx0, (Math.ceil(x1) + 4 - bx0 + 1) & ~1), bh = Math.min(H1 - by0, (Math.ceil(y1) + 4 - by0 + 1) & ~1);
    if (bw <= 0 || bh <= 0) return;
    const hb = G.b.getContext('2d')!; hb.setTransform(1, 0, 0, 1, 0, 0); hb.globalCompositeOperation = 'copy';
    hb.drawImage(G.a, bx0, by0, bw, bh, bx0 / 2, by0 / 2, bw / 2, bh / 2);
    g.globalCompositeOperation = 'source-over'; g.clearRect(bx0, by0, bw, bh); g.drawImage(G.b, bx0 / 2, by0 / 2, bw / 2, bh / 2, bx0, by0, bw, bh);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(G.a, bx0, by0, bw, bh, bx0 * G.q, by0 * G.q, bw * G.q, bh * G.q);
    ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingQuality = 'high';
  }

  /** 편 안 시각 c에서 다음에 그림이 바뀌기까지 남은 초(0 = 지금 바뀌는 중). */
  function nextChange(c: number) {
    let next = D.T - c;
    for (const u of U) {
      if (u.t > c) { next = Math.min(next, u.t - c); break; }
      if (!u.rest && c < u.end + TAIL) return 0;
    }
    for (const e of E) {
      if (e.t0 <= c && c < e.t1 + TAIL + CELL) return 0;
      if (e.t0 > c) next = Math.min(next, e.t0 - c);
    }
    return next;
  }

  const ready = () => !!lay && !!base;
  const fits = (w: number, h: number, dpr: number, cw: number, ch: number) => ready() && sizeKey === `${w}:${h}:${dpr}:${cw}:${ch}`;
  // 풀 때 캔버스 크기를 0으로 — 사파리는 캔버스 메모리를 늦게 돌려줘서(휴대폰 한도) 바로 비운다.
  function release() {
    const zero = (c: HTMLCanvasElement | null | undefined) => { if (c) c.width = c.height = 0; };
    sprites.forEach(s => { zero(s.lit); zero(s.now); }); zero(base); zero(glow?.a); zero(glow?.b);
    sprites = []; spritesSp = 0; base = null; glow = null; lay = null; sizeKey = '';
  }
  return { data: D, resize, drawBase, drawRound, drawGlow, nextChange, ready, fits, release };
}
type Piece = ReturnType<typeof createPiece>;

/** 다섯 편 한 바퀴(830초). 자료가 들어온 편만 그리고, 지금 · 앞(넘어가는 동안) · 다음(끝나기 전) 편의 판만 만들어 둔다. */
export function createSuuiboSuite(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const pieces: (Piece | null)[] = SUUIBO_PIECES.map(() => null);
  let size: { w: number; h: number; dpr: number } | null = null, idle: (() => void) | null = null, idleFor: number | null = null, lastT: number | null = null;
  const win = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  const N = SUUIBO_PIECES.length;

  function add(i: number, pd: SuuiboPieceData) {
    if (Math.abs(pd.data.T - SUUIBO_PIECES[i].T) > 1e-6) console.warn('suuibo: 편 길이가 시계와 다름', pd.data.key, pd.data.T);
    pieces[i] = createPiece(pd);
  }
  function prepare(i: number) {
    const p = pieces[i];
    if (!p || !size) return null;
    p.resize(size.w, size.h, size.dpr, canvas.width, canvas.height);
    return p;
  }
  function resize(w: number, h: number, dpr: number) {
    size = { w, h, dpr };
    canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr));
  }

  /** 절대 시각 t의 판을 그린다. 지금 편 자료가 아직 없으면 바탕만. 돌려주는 값 = 지금 편 잰 값(없으면 null). */
  function draw(t: number) {
    const { i, c } = locate(t), cur = pieces[i];
    lastT = t; trim(i, c);                                                         // 안 쓰는 판을 먼저 풀고 나서 새 판을 만든다
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.imageSmoothingQuality = 'high';
    if (!cur || !size) { ctx.fillStyle = BG; ctx.fillRect(0, 0, canvas.width, canvas.height); schedule(i, c); return null; }
    const m = cur.resize(size.w, size.h, size.dpr, canvas.width, canvas.height);
    cur.drawBase(ctx, 1);                                               // 밑본이 불투명해 지우기는 필요 없다
    if (c < LOOP_FADE) {                                                // 앞 편 판은 보통 미리 있고, 넘어가는 중에 들어온 때만 여기서 만든다
      const prev = prepare((i + N - 1) % N);
      // 앞 편은 끝난 뒤에도 제 시계로 이어 가라앉으며(마지막 흰빛 → 붉음) 옅어진다.
      if (prev) { const k = 1 - c / LOOP_FADE; prev.drawBase(ctx, k); prev.drawRound(ctx, prev.data.T + c, k); }
    }
    cur.drawGlow(ctx, c);
    cur.drawRound(ctx, c, 1);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    schedule(i, c);
    return m;
  }

  // 판(조각 · 밑본)은 화면 크기만 한 캔버스를 먹으므로 쓰는 편만 남긴다: 지금 편, 넘어가는 동안 앞 편, 끝나기 PREP초 전부터 다음 편.
  function wanted(i: number, c: number) {
    const keep = new Set([i]);
    if (c < LOOP_FADE + 0.5) keep.add((i + N - 1) % N);
    if (c > SUUIBO_PIECES[i].T - PREP) keep.add((i + 1) % N);
    return keep;
  }
  function trim(i: number, c: number) {
    const keep = wanted(i, c);
    pieces.forEach((p, j) => { if (p && !keep.has(j) && p.ready()) p.release(); });
    if (idle && (idleFor === null || !keep.has(idleFor))) { idle(); idle = null; idleFor = null; }   // 시각이 건너뛰면 쓸모없어진 준비 예약을 지운다
  }
  // 다음 편은 끝나기 PREP초 전 한가할 때 만든다. 실행할 때 아직 필요한지 · 크기가 그대로인지 다시 본다(prepare가 크기를 맞춤).
  function schedule(i: number, c: number) {
    const next = (i + 1) % N;
    if (c <= SUUIBO_PIECES[i].T - PREP || !pieces[next] || !size || idle) return;
    if (pieces[next]!.fits(size.w, size.h, size.dpr, canvas.width, canvas.height)) return;   // 지금 크기로 이미 만들었으면 그만(크기가 바뀌었으면 다시)
    const run = () => {
      idle = null; idleFor = null;
      if (document.hidden) return;                                     // 숨은 탭에선 만들지 않는다(돌아오면 그리기가 다시 예약)
      const now = lastT === null ? null : locate(lastT);
      if (now && wanted(now.i, now.c).has(next)) prepare(next);
    };
    idleFor = next;
    if (win.requestIdleCallback) { const id = win.requestIdleCallback(run, { timeout: 1500 }); idle = () => win.cancelIdleCallback?.(id); }
    else { const id = window.setTimeout(run, 200); idle = () => clearTimeout(id); }
  }

  /** 다음에 그림이 바뀌기까지 남은 초(0 = 매 프레임). */
  function nextChange(t: number) {
    const { i, c } = locate(t), p = pieces[i], T = SUUIBO_PIECES[i].T;
    if (!p) return 0.5;
    if (c < LOOP_FADE) return 0;
    let wait = Math.min(p.nextChange(c), T - c);
    if (c < T - PREP) wait = Math.min(wait, T - PREP - c + 0.01);     // 다음 편 준비 때 한 번 깨어난다
    return Math.max(0, wait);
  }

  const has = (i: number) => !!pieces[i];
  function dispose() { pieces.forEach(p => p?.release()); idle?.(); idle = null; idleFor = null; }
  return { add, has, resize, draw, nextChange, dispose };
}
export type SuuiboSuite = ReturnType<typeof createSuuiboSuite>;
