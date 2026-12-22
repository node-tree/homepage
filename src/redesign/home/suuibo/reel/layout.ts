// 수의보 첫 화면 「릴스 · 전체본 모습」 — 숏 배치. 데스크톱 = 전체본 r3(main_full.py layout · dots) 그대로(1920 × 1080 기준 px),
// 휴대폰(폭 767px 이하) = 같은 숏을 세로 틀(폭 1080 기준 px)에 다시 놓은 것(릴스 r13 「가」 · 「나」 크기 비율).
// 여기 값은 모두 「기준 px」. 화면에는 stage.K를 곱하고 stage.ox · oy를 더해 놓는다.
import { CELL_U, DOT_REF, LANE_U, ARC_DY_U, SU0 } from './engine';
import type { Piece } from './engine';
import type { ReelCut } from './data';

const GRID = 0.21;
// ── 전경(full)의 틀 ──
const RING_TOP = 36.0, RING_BOT = 890.0, LINE1 = 972.0, LEFT_X = 96.0, GROUP_CX = 960.0, GROUP_XR = 1560.0, RING_GAP = 8.0, POSE_XPAD = 96.0;
const BAND_XN = 0.85 * 1920, BAND_LEFT = 60.0;
// ── 가까이 숏 ──
const GLYPH_PX: Record<string, Record<string, number>> = { two_arcs: { m1: 88, m2: 85, m3: 85, m4: 85 }, ring: { m1: 62, m2: 48, m3: 48, m4: 52 }, glyph: { m1: 178, m2: 178, m3: 178, m4: 178 } };
const SPOT = { two_arcs: { big: [0.30 * 1920, 0.60 * 1080], small: [0.75 * 1920, 0.60 * 1080] }, ring: [0.50 * 1920, 0.68 * 1080], glyph: [1920 / 3.0, 0.60 * 1080] };
const SPLIT_X = 0.55 * 1920, SPLIT_GAP = 22.0, WIN_FADE = 30.0;
export const NAME_KNOCK = 27;
// ── r3 알 지름 · 촘촘함(dots) ──
const SC_SAME = 0.40, DOT_W: [number, number] = [0.42, 1.75], RING_SC: [number, number] = [0.45, 0.85], RING_DOT: [number, number] = [0.40, 1.45], DOT_B: [number, number] = [0.35, 1.00], DOT_HI_MAX = 1.05;
const E_OLD = 1.0 / (GRID * DOT_REF);
// ── 휴대폰 ──
const NA: Record<string, number> = { m1: 1.6, m2: 2.2, m3: 2.5, m4: 1.6 };      // 릴스 r13 「나」 배율
const P_W = 1080, P_SU = 4.0, P_XN = 0.85 * P_W;                                 // 전경 아래 띠: 글자 48px(릴스 36px 이상)

export interface Stage { phone: boolean; K: number; ox: number; oy: number; W: number; H: number; cw: number; ch: number; clip: [number, number] | null }      // clip = 휴대폰에서 판을 끄는 아래 끝(기기 화소 y) · 그 위로 사라지는 길이
export interface RingLay { inst: number; s: number; cx: number; cy: number; win: number[] | null; m: number; ds: number; dh: number }
export interface BandLay { su: number; cell: number; xn: number; y: number; fx: number; fw: number; m: number; ds: number; dh: number; swap: boolean }
export interface ShotLay { shot: string; pose: boolean; rings: RingLay[]; band: BandLay | null; knock: number }

/** 화면 크기 → 판이 놓일 틀. 데스크톱 16:9(1920 × 1080 기준), 휴대폰 폭 1080 기준 · 높이는 남는 만큼. 아래 캡션 줄 · 소리 단추 자리는 비운다. */
export function stageOf(w: number, h: number, dpr: number, dataTop?: number): Stage {
  // 휴대폰: 캡션 줄(.home-data) 위끝을 재서 그 6px 위에서 판이 다 꺼지고(20px에 걸쳐 사라짐), 배치 틀은 그 위에서 끝난다.
  const phone = w <= 767, top = phone ? 14 : 22, end = (dataTop && dataTop > 120 ? dataTop : h - 102) - 6, bot = phone ? end - 20 : h - 87, ah = Math.max(60, bot - top), cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr));
  if (phone) { const k = w / P_W; return { phone, K: k * dpr, ox: 0, oy: top * dpr, W: P_W, H: ah / k, cw, ch, clip: [end * dpr, 20 * dpr] }; }
  const k = Math.min(w / 1920, ah / 1080);
  return { phone, K: k * dpr, ox: (w - 1920 * k) / 2 * dpr, oy: (top + (ah - 1080 * k) / 2) * dpr, W: 1920, H: 1080, cw, ch, clip: null };
}

const interp = (x: number, a: [number, number], b: [number, number]) => b[0] + (b[1] - b[0]) * Math.min(Math.max((x - a[0]) / (a[1] - a[0]), 0), 1);
/** 숏 배율 → [알 촘촘함 m, 다 찬 글자의 알 배율, 그리는 알 배율](main_full.dots). */
export function dots(sc: number, kind: 'w' | 'b' = 'w'): [number, number, number] {
  if (sc < SC_SAME) return [1.0, sc, sc];
  let [ds, g] = kind === 'w' ? DOT_W : DOT_B;
  if (kind === 'w') { g = interp(sc, RING_SC, [RING_DOT[1], g]); ds = interp(sc, RING_SC, [RING_DOT[0], ds]); }
  return [Math.round(GRID * DOT_REF * sc / g * 1000) / 1000, ds, Math.max(ds, Math.min(DOT_HI_MAX, E_OLD * g))];
}

export function normCut(c: ReelCut) {
  let s: string = c.shot, ring = c.ring, cells = c.cells;
  if (s === 'ring_big' || s === 'ring_small') { ring = s.slice(5) as 'big' | 'small'; s = 'ring'; }
  if ((s === 'ring' || s === 'glyph') && ring !== 'big' && ring !== 'small') ring = 'big';
  if (s === 'band' && !cells) cells = 14;
  return { shot: s, ring, cells, pose: c.pose === '원형본' };
}

/** 숏 하나의 배치(그 숏 동안 고정). t0 ~ t1 = 그 숏의 편 안 시각. */
export function layout(P: Piece, st: Stage, cut: ReelCut, t0: number, t1: number): ShotLay {
  const { shot, ring, cells, pose } = normCut(cut), key = P.doc.key, MPU = P.MPU, D = P.doc;
  const big = D.rings[0].rout >= D.rings[1].rout ? 0 : 1, small = 1 - big, RB = P.ext[big], RS = P.ext[small], GU = 12.0 * MPU;
  const L: ShotLay = { shot, pose, rings: [], band: null, knock: NAME_KNOCK };
  const X0 = -st.ox / st.K, Y0 = -st.oy / st.K, X1 = (st.cw - st.ox) / st.K;      // 판 창: 왼 · 위 · 오른쪽은 캔버스 끝까지, 아래는 틀 끝(캡션 줄 위)
  const ringLay = (inst: number, s: number, cx: number, cy: number, win: number[] | null): RingLay => { const [m, ds, dh] = dots(s * MPU / DOT_REF); return { inst, s, cx, cy, win, m, ds, dh }; };
  const bandLay = (su: number, xn: number, y: number, fx: number, fw: number, swap: boolean): BandLay => { const [m, ds, dh] = dots(su / DOT_REF, 'b'); return { su, cell: CELL_U * su, xn, y, fx, fw, m, ds, dh, swap }; };
  if (st.phone) {
    const H = st.H;
    if (shot === 'full') {      // 큰 고리 위 · 작은 고리 오른쪽 아래(릴스 「가」처럼 비스듬히), 맨 아래 띠 두 줄
      const line2 = H - 30, line1 = line2 - LANE_U * P_SU, by = line1 - 12 * P_SU, bx0 = 40, bx1 = 1040, top = 10, bot = by - 36;
      let s = (bx1 - bx0) / (2 * RB), rb = 0, rs = 0, dy = 0;
      for (let k = 0; k < 400; k++) {
        rb = RB * s; rs = RS * s; const dx = (bx1 - rs) - (bx0 + bx1) / 2, d = rb + rs + RING_GAP; dy = Math.sqrt(Math.max(d * d - dx * dx, 0));
        if (rb + dy + rs <= bot - top) break; s *= 0.995;
      }
      const y0 = top + (bot - top - (rb + dy + rs)) / 2;
      L.rings = [ringLay(big, s, (bx0 + bx1) / 2, y0 + rb, null), ringLay(small, s, bx1 - rs, y0 + rb + dy, null)];
      L.band = bandLay(P_SU, P_XN, by, 40, 60, true); L.knock = 0;
      return L;
    }
    if (shot === 'band') {
      const n = Math.ceil((cells ?? 14) / 2), cell = (P_XN - 34) / (n + 1), su = cell / CELL_U, blk = (12.0 + LANE_U + ARC_DY_U + 2.0) * su;
      L.band = bandLay(su, P_XN, H / 2 - blk / 2, 34, cell * 60.0 / 62.0, false);
      return L;
    }
    if (shot === 'two_arcs') {      // 위 반 = 큰 고리 · 아래 반 = 작은 고리
      const s = GLYPH_PX.two_arcs[key] / GU, split = 0.5 * H;
      L.rings = [ringLay(big, s, 540, 0.36 * H - P.spotRadius(big, t0, t1) * s, [X0, Y0, X1, split - SPLIT_GAP, WIN_FADE]),
        ringLay(small, s, 540, 0.86 * H - P.spotRadius(small, t0, t1) * s, [X0, split + SPLIT_GAP, X1, H, WIN_FADE])];
      return L;
    }
    const inst = ring === 'big' ? big : small;
    if (shot === 'ring') {          // 릴스 「나」의 글자 크기(폭 1080에서 12 × mpu × S0 × 나 배율)
      const s0 = 554.0 / (D.rings[0].rout + D.rings[1].rout + 2 * D.glyphOut), s = s0 * NA[key];
      L.rings = [ringLay(inst, s, 540, 0.66 * H - P.spotRadius(inst, t0, t1) * s, [X0, Y0, X1, H, WIN_FADE])];
      return L;
    }
    const s = GLYPH_PX.glyph[key] / GU;
    L.rings = [ringLay(inst, s, 0.42 * P_W, 0.56 * H - P.spotRadius(inst, t0, t1) * s, [X0, Y0, X1, H, WIN_FADE])];
    return L;
  }
  const band0 = () => bandLay(SU0, BAND_XN, LINE1 - 12 * SU0, LEFT_X - 18, 60.0, true);
  if (shot === 'full') {
    L.knock = 0; L.band = band0();
    if (pose) {      // 원형본 자세: 두 고리의 각도 · 서로 자리 = 원장 판. 같은 배율로 틀 안 가운데
      const cb = D.rings[big].cen, cs = D.rings[small].cen;
      const x0 = Math.min(cb[0] - RB, cs[0] - RS), x1 = Math.max(cb[0] + RB, cs[0] + RS), y0 = Math.min(cb[1] - RB, cs[1] - RS), y1 = Math.max(cb[1] + RB, cs[1] + RS);
      const s = Math.min((1920 - 2 * POSE_XPAD) / (x1 - x0), (RING_BOT - RING_TOP) / (y1 - y0)), ox = 1920 / 2 - s * (x0 + x1) / 2, oy = (RING_TOP + RING_BOT) / 2 - s * (y0 + y1) / 2;
      L.rings = [ringLay(big, s, ox + s * cb[0], oy + s * cb[1], null), ringLay(small, s, ox + s * cs[0], oy + s * cs[1], null)];
      return L;
    }
    const s = (RING_BOT - RING_TOP) / (2 * RB), rb = RB * s, rs = RS * s, g = RING_GAP;
    const dx = Math.sqrt(Math.max((rb + rs + g) ** 2 - (rb - rs) ** 2, 0.0)), wid = rb + dx + rs, cx = Math.min(GROUP_CX, GROUP_XR - wid / 2), x0 = cx - wid / 2;
    L.rings = [ringLay(big, s, x0 + rb, RING_TOP + rb, null), ringLay(small, s, x0 + rb + dx, RING_BOT - rs, null)];
    return L;
  }
  if (shot === 'band') {
    const cell = (BAND_XN - BAND_LEFT) / ((cells ?? 14) + 1.0), su = cell / CELL_U, blk = (12.0 + LANE_U + ARC_DY_U + 2.0) * su;
    L.band = bandLay(su, BAND_XN, 1080 / 2 - blk / 2, BAND_LEFT, cell * 60.0 / 62.0, false);
    return L;
  }
  const gp = GLYPH_PX[shot][key], s = gp / GU;
  if (shot === 'two_arcs') {
    const sb = SPOT.two_arcs.big, ss = SPOT.two_arcs.small;
    L.rings = [ringLay(big, s, sb[0], sb[1] - P.spotRadius(big, t0, t1) * s, [X0, Y0, SPLIT_X - SPLIT_GAP, 1080, WIN_FADE]),
      ringLay(small, s, ss[0], ss[1] - P.spotRadius(small, t0, t1) * s, [SPLIT_X + SPLIT_GAP, Y0, X1, 1080, WIN_FADE])];
    return L;
  }
  const inst = ring === 'big' ? big : small, sp = shot === 'ring' ? SPOT.ring : SPOT.glyph;
  L.rings = [ringLay(inst, s, sp[0], sp[1] - P.spotRadius(inst, t0, t1) * s, [X0, Y0, X1, 1080, WIN_FADE])];
  return L;
}

/** 이름 카드 자리(기준 px). 데스크톱 = 전체본, 휴대폰 = 릴스 r13 자리 비율. */
export function cardLay(st: Stage) {
  if (st.phone) { const line1 = st.H - 30 - LANE_U * P_SU; return { nameXR: 1012, nameY0: 0.10 * st.H + 25, left: 90, line1, enSentDy: 50, scale: 1.25 }; }
  return { nameXR: 1824, nameY0: 96 + 25, left: LEFT_X, line1: LINE1, enSentDy: 50, scale: 1 };
}
