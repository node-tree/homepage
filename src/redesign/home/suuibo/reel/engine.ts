// 수의보 첫 화면 「릴스 · 전체본 모습」 — 판 셈(알 만들기 · 차오름 · 먹힘).
// 수의보 16:9 전체본 r3 렌더기(render_full.py)의 build_particles · state · build_arcs · arc_state를 그대로 옮긴 것.
// 값 이름 · 뜻은 렌더기와 같다. 알 자리는 내려받지 않고 여기서 글자 그림(잉크 + 테)으로 만든다.
// 렌더기와 다른 점(화면 차이는 보고 「근사한 것」): 난수 씨앗(numpy가 아님) · 먹힘 차례의 얼룩 무늬(성긴 격자 잡음) · 글자 꼴이 같은 소리끼리 알 자리 함께 씀.
import type { ReelAtlas, ReelDoc, ReelNote } from './data';

export const FPS = 30;
// ── 〈이물〉에서 빌린 값(r1 B 그대로) ──
const R6C: [number, number, number][] = [   // (구리 몫 가운데, 주석, 납 몫 가운데) — 표의 가운데 값만
  [(84.63 + 88.96) / 2, 0, (1.11 + 3.63) / 2], [(79.79 + 86.73) / 2, 0, (2.00 + 5.49) / 2], [(74.34 + 85.58) / 2, 0, (4.12 + 8.31) / 2],
  [(68.57 + 74.40) / 2, 0, (4.29 + 10.28) / 2], [(65.95 + 73.79) / 2, 0, (9.28 + 15.40) / 2], [(51.97 + 72.69) / 2, 0, (9.87 + 35.16) / 2],
  [(56.22 + 74.41) / 2, 0, (7.62 + 20.67) / 2], [(35.82 + 62.17) / 2, 0, (20.00 + 23.73) / 2], [(38.91 + 62.53) / 2, 0, (13.58 + 52.77) / 2],
  [(31.99 + 47.19) / 2, 0, (32.89 + 36.12) / 2]];
const CU: number[] = [], PB: number[] = [];
R6C.forEach(([cu, , pb], i) => { CU.push(Math.min(i ? CU[i - 1] : 1e9, cu / R6C[0][0])); PB.push(Math.max(i ? PB[i - 1] : -1e9, pb)); });
const GRID = 0.21, JIT = 0.30, CELL_FULL = 0.35, SHELL_STEPS = 12.0;
const SN_SHARE = 0.10, SN_AT = 7.0, PB_POOL = 0.15, EDGE_W = 0.10, EDGE_BIG = 0.22;
const V_BODY: [number, number] = [0.40, 0.70], V_EDGE = 0.84;
export const V_TOP = 0.84;
export const DOT = { fine: 1.25, big: 1.8 }, DOT_REF = 7.5 * 1.1568716625570818;
const D0 = 2.0, CROSS = 8.0, STEP_EV = 2.0, RIM_KEEP = 0.70, RISE_FLOOR = 0.15;
const DB_RANGE: [number, number] = [-54.0, -11.0], DENS: [number, number] = [0.50, 1.0], LEVEL_B: [number, number] = [0.65, 1.0];
const RING_LIFT = 0.6, RING_REL = 0.3;
export const TONE = { ring: 13.0, band: 3.5 };
const GAP_RISE = 0.3, GAP_DENS = 1.0, GAP_LB = 0.825;
const BASE_FRAC = 0.22, BASE_B = 0.18;
const ARC_DB: [number, number] = [-50.0, -16.0], ARC_DENS: [number, number] = [0.08, 0.32], ARC_LB: [number, number] = [0.65, 1.0];
const ARC_HEAD = 0.5, ARC_KEEP = 0.30, ARC_BAND_RATE = 100.0, ARC_BAND_JX = 0.8;
// ── 띠(main_full.py, 글자 단위) ──
export const SU0 = 3.0, CELL_U = 62.0 / SU0, LANE_U = 58.0 / SU0, ARC_DY_U = 5.0 / SU0, ARC_H_U = 4.0 / SU0, MERGED_MAX_U = 88.0 / SU0, BAND_VMAX = 12.05, XN_OVER_U = 14.0 / SU0;
export const SPARSE: [number, number] = [0.20, 2.0];

// 먹힘 깊이 kk(0 ~ 22) → 남는 몫. 표를 잘게 펴 둔다(렌더기의 np.interp와 같은 꺾은선).
const KQ = 64, KMAX = 10 + SHELL_STEPS, cuTab = new Float32Array(KMAX * KQ + 2), pbTab = new Float32Array(KMAX * KQ + 2);
for (let i = 0; i < cuTab.length; i++) {
  const k = i / KQ, j = Math.min(Math.floor(k), 9), f = Math.min(k - j, 1), a = [1, ...CU], b = [0, ...PB];
  cuTab[i] = k <= 10 ? a[j] + (a[j + 1] - a[j]) * f : CU[9] * Math.min(Math.max(1 - (k - 10) / SHELL_STEPS, 0), 1);
  pbTab[i] = (k <= 10 ? b[j] + (b[j + 1] - b[j]) * f : PB[9]) / PB[9];
}
const kIdx = (kk: number) => (kk >= KMAX ? KMAX * KQ : (kk * KQ + 0.5) | 0);

// 씨앗으로 정해지는 난수(같은 주소 · 같은 때면 같은 그림).
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (a: number, b: number, c: number) => { let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 0x7F4A7C15, 0xC2B2AE35) ^ Math.imul(c + 0x165667B1, 0x27D4EB2F); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; return h >>> 0; };
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const lerp2 = (v: number, r: [number, number], o: [number, number]) => o[0] + (o[1] - o[0]) * clamp((v - r[0]) / (r[1] - r[0]), 0, 1);
function upper(a: ArrayLike<number>, x: number) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; } return lo; }   // np.searchsorted(a, x, 'right')

/** 글자 하나(한 소리)의 알 — 촘촘함 단마다 따로. */
export interface EvDots {
  n: number;
  q: Float32Array;                         // 고리 중심에서 본 자리(mm) x, y
  band: Float32Array | null;               // 띠 자리(글자 단위) bu, bv
  oR: Uint16Array; oP: Uint16Array;        // 먹힘 차례(원상 · 가로) 0 ~ 65535
  r: Uint16Array; r2: Uint16Array;         // 알마다 정해진 순위 둘
  body: Uint8Array;                        // 몸 밝기 × 세기 곱(× 255)
  flag: Uint8Array;                        // 0 ~ 1비트 = 알 종류(0 몸 · 1 주석 · 2 납), 4 = 테, 8 = 띠에 냄
  er: number; ebu: number;                 // 글자 기준 자리에서 가장 먼 알(mm) · 띠에서 가장 오른쪽 알(글자 단위)
}
interface Shape { n: number; u: Float32Array; v: Float32Array; rim: Uint8Array }
export interface ArcDots {
  n: number; first: Int32Array;            // 호마다 알 구간 시작(마지막 칸 = 전체 수)
  q: Float32Array; tau: Float32Array; o: Float32Array; r: Uint16Array; r2: Uint16Array; b: Float32Array;
  bn: number; bfirst: Int32Array;          // 띠 호
  bpos: Float32Array; bc: Float32Array; btau: Float32Array; bo: Float32Array; br: Uint16Array; br2: Uint16Array; bb: Float32Array;
}

export interface Piece extends ReturnType<typeof createPiece> {}

/** 한 편의 판 셈. doc · atlas는 data.ts가 받은 것. */
export function createPiece(doc: ReelDoc, atlas: ReelAtlas) {
  const N = doc.notes, NE = N.length, MPU = doc.mpu, PPU = doc.ppu, T = doc.T;
  const allT = Float64Array.from(doc.allT);
  // ── 소리 차례 시계 · 고리 각도: 1/240초 격자에 놓고 0.10초 가우스로 고름(렌더기 _NG · RING.ag) ──
  const TG0 = -12, HZ = 240, NG = Math.ceil((T + 8 - TG0) * HZ), SIG = 0.10 * HZ, RAD = Math.floor(4 * SIG + 0.5);
  const kern = new Float32Array(2 * RAD + 1); { let s = 0; for (let k = -RAD; k <= RAD; k++) s += kern[k + RAD] = Math.exp(-0.5 * (k / SIG) ** 2); for (let k = 0; k < kern.length; k++) kern[k] /= s; }
  function smooth(src: Float32Array) {
    const out = new Float32Array(NG);
    for (let i = 0; i < NG; i++) { let s = 0; for (let k = -RAD; k <= RAD; k++) { const j = i + k; s += kern[k + RAD] * src[j < 0 ? 0 : j >= NG ? NG - 1 : j]; } out[i] = s; }
    return out;
  }
  const grid = (tab: Float32Array, t: number) => { const x = clamp((t - TG0) * HZ, 0, NG - 1), i = Math.min(x | 0, NG - 2); return tab[i] + (tab[i + 1] - tab[i]) * (x - i); };
  const cntTab = (() => { const s = new Float32Array(NG); for (let i = 0; i < NG; i++) s[i] = upper(allT, TG0 + i / HZ); return smooth(s); })();
  const angTab = doc.rings.map(rg => {
    const s = new Float32Array(NG), ts = rg.ts, aa = rg.aa; let j = 0;
    for (let i = 0; i < NG; i++) {
      const t = TG0 + i / HZ; while (j < ts.length - 2 && ts[j + 1] <= t) j++;
      s[i] = ts.length < 2 || t <= ts[0] ? aa[0] : t >= ts[ts.length - 1] ? aa[aa.length - 1] : aa[j] + (aa[j + 1] - aa[j]) * (t - ts[j]) / (ts[j + 1] - ts[j]);
    }
    return smooth(s);
  });
  /** 지금까지 난 소리 수(두 악기 · 활 쓸림 모두, 부드럽게). */
  const countAt = (t: number) => grid(cntTab, t);
  /** 고리가 돈 각도(°). inst 0 = 바이올린 · 1 = 대금. */
  const angleAt = (inst: number, t: number) => grid(angTab[inst], t);

  // ── 글자마다 값(렌더기 P['n'] · P['dur'] · P['dens'] …) ──
  const eT = new Float64Array(NE), eEnd = new Float64Array(NE), eDur = new Float64Array(NE), eN = new Float64Array(NE), eN0 = new Float64Array(NE);
  const eFrame = new Int32Array(NE), eDens = new Float32Array(NE), eLb = new Float32Array(NE), eLift = new Float32Array(NE);
  N.forEach((n, i) => {
    eT[i] = n.t; eEnd[i] = n.e; eDur[i] = n.fx ? GAP_RISE : Math.max(n.d, 0.05);
    eN[i] = upper(allT, n.t); eN0[i] = Math.max(eN[i], upper(allT, n.e)); eFrame[i] = Math.round(n.t * FPS);
    const lvl = clamp((n.db - DB_RANGE[0]) / (DB_RANGE[1] - DB_RANGE[0]), 0, 1);
    eDens[i] = n.fx ? GAP_DENS : DENS[0] + (DENS[1] - DENS[0]) * lvl; eLb[i] = n.fx ? GAP_LB : LEVEL_B[0] + (LEVEL_B[1] - LEVEL_B[0]) * lvl; eLift[i] = n.fx ? 0 : 1;
  });
  const kseed = hash(doc.key.length, doc.key.charCodeAt(0), doc.key.charCodeAt(doc.key.length - 1));

  // ── 글자 꼴(그림 조각 묶음) → 알 자리. 꼴 · 촘촘함이 같으면 한 번만 만든다 ──
  const shapes = new Map<string, Shape>(), shapeKey = (n: ReelNote, m: number) => `${m}|${n.mpu ?? 0}|${JSON.stringify(n.s)}`;
  function buildShape(n: ReelNote, m: number): Shape {
    const key = shapeKey(n, m), had = shapes.get(key); if (had) return had;
    const [mw, mh] = n.wh!, x0 = n.o ? n.o[0] : -10, y0 = n.o ? n.o[1] : -10, gs = n.mg ? MPU / n.mpu! : 1, step = GRID * PPU * gs / m;
    const us: number[] = [], vs: number[] = [], rims: number[] = [], px = atlas.px, aw = atlas.w; let sd = hash(kseed, key.length, Math.round(m * 1000));
    for (let k = 0; k < key.length; k += 7) sd = hash(sd, key.charCodeAt(k), k);
    const rnd = rng(sd);
    for (const [ri, sx, sy] of n.s!) {
      const [rx, ry, rw, rh] = doc.rects[ri];
      if (m === 1) {      // 전경: 흩은 격자점 가운데 그림 안에 든 것(r13 · r2c와 같은 법)
        const j0 = Math.max(0, Math.floor((sy - JIT * step) / step - 0.5)), j1 = Math.min(Math.ceil(mh / step), Math.ceil((sy + rh + JIT * step) / step + 0.5));
        const i0 = Math.max(0, Math.floor((sx - JIT * step) / step - 0.5)), i1 = Math.min(Math.ceil(mw / step), Math.ceil((sx + rw + JIT * step) / step + 0.5));
        for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
          const h1 = hash(sd, i, j), h2 = hash(h1, j, i);      // 격자점마다 정해진 흩음(조각이 달라도 같은 점은 같은 자리)
          const gx = step / 2 + i * step + JIT * step * (h1 / 2147483648 - 1), gy = step / 2 + j * step + JIT * step * (h2 / 2147483648 - 1);
          const ix = clamp(Math.floor(gx), 0, mw - 1) - sx, iy = clamp(Math.floor(gy), 0, mh - 1) - sy;
          if (ix < 0 || iy < 0 || ix >= rw || iy >= rh) continue;
          const p = px[(ry + iy) * aw + rx + ix]; if (!p) continue;
          us.push(gx / PPU + x0); vs.push(gy / PPU + y0); rims.push(p > 200 ? 1 : 0);
        }
      } else {            // r3 가까이 숏: 칸(한 변 = 알 간격)마다 그 칸에 든 그림 화소 가운데 하나. 칸에 그림이 CELL_FULL보다 적게 걸치면 그 몫만큼만
        const cx0 = Math.floor(sx / step), cy0 = Math.floor(sy / step), ncx = Math.floor((sx + rw - 1) / step) - cx0 + 1, ncy = Math.floor((sy + rh - 1) / step) - cy0 + 1;
        const cnt = new Int32Array(ncx * ncy), pick = new Int32Array(ncx * ncy), n0 = us.length; let firstPick = -1;
        for (let y = 0; y < rh; y++) {
          const row = (ry + y) * aw + rx, cy = (Math.floor((sy + y) / step) - cy0) * ncx;
          for (let x = 0; x < rw; x++) {
            if (!px[row + x]) continue;
            const c = cy + Math.floor((sx + x) / step) - cx0, k = ++cnt[c];
            if (k === 1 || rnd() * k < 1) pick[c] = y * rw + x;
          }
        }
        const full = CELL_FULL * step * step;
        for (let c = 0; c < cnt.length; c++) {
          if (!cnt[c]) continue; if (firstPick < 0) firstPick = pick[c];
          if (rnd() >= cnt[c] / full) continue;
          const y = (pick[c] / rw) | 0, x = pick[c] - y * rw;
          us.push((sx + x + rnd()) / PPU + x0); vs.push((sy + y + rnd()) / PPU + y0); rims.push(px[(ry + y) * aw + rx + x] > 200 ? 1 : 0);
        }
        if (us.length === n0 && firstPick >= 0 && us.length === 0) {      // 하나도 안 뽑히면 하나는 둠
          const y = (firstPick / rw) | 0, x = firstPick - y * rw;
          us.push((sx + x + 0.5) / PPU + x0); vs.push((sy + y + 0.5) / PPU + y0); rims.push(1);
        }
      }
    }
    const sh: Shape = { n: us.length, u: Float32Array.from(us), v: Float32Array.from(vs), rim: Uint8Array.from(rims) };
    shapes.set(key, sh); return sh;
  }

  // 먹힘 차례의 얼룩: 렌더기는 그림 1/10 격자의 흰 잡음을 σ 6칸(= 1.5 글자 단위)으로 고른 것. 여기서는 1.5단위 격자 잡음을 한 번 고르고 겹선형으로 읽는다(표준편차 1로 맞춤).
  function noiseField(seed: number, wu: number, hu: number) {
    const C = 1.5, gw = Math.ceil(wu / C) + 3, gh = Math.ceil(hu / C) + 3, a = new Float32Array(gw * gh), b = new Float32Array(gw * gh), rnd = rng(seed);
    for (let i = 0; i < a.length; i++) a[i] = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.283185307179586 * rnd());
    let mean = 0, sq = 0;
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += a[clamp(y + dy, 0, gh - 1) * gw + clamp(x + dx, 0, gw - 1)] * (dx ? 1 : 2) * (dy ? 1 : 2) / 16;
      b[y * gw + x] = s; mean += s; sq += s * s;
    }
    mean /= b.length; const sd = Math.sqrt(Math.max(sq / b.length - mean * mean, 1e-9)) * 0.87;      // 겹선형으로 읽으면 흩어짐이 조금 줄어 그만큼 키움
    return (uu: number, vv: number) => {
      const x = clamp(uu / C + 1, 0, gw - 1.001), y = clamp(vv / C + 1, 0, gh - 1.001), xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, k = yi * gw + xi;
      return ((b[k] * (1 - fx) + b[k + 1] * fx) * (1 - fy) + (b[k + gw] * (1 - fx) + b[k + gw + 1] * fx) * fy - mean) / sd;
    };
  }

  const levels = new Map<number, Map<number, EvDots>>();
  let held = 0;      // 들고 있는 알 수(촘촘함 단 모두)
  const levelOf = (m: number) => { let L = levels.get(m); if (!L) levels.set(m, L = new Map()); return L; };
  const hasDots = (m: number, i: number) => !!levels.get(m)?.has(i);

  /** 글자 i의 알을 촘촘함 m으로 만든다(이미 있으면 그대로). */
  function dots(m: number, i: number): EvDots {
    const L = levelOf(m), had = L.get(i); if (had) return had;
    const e = N[i], rnd = rng(hash(kseed, i, Math.round(m * 1000))), body0 = () => (V_BODY[0] + (V_BODY[1] - V_BODY[0]) * rnd()) * eLb[i];
    let n: number, q: Float32Array, oa: Float32Array, ob: Float32Array, flag: Uint8Array, band: Float32Array | null = null, ebu = -1e9;
    if (e.ln) {      // 장 경계 금: 그림 없이 금 위에 알을 고르게(간격 = 글자 알 간격)
      const [dx, dy, sw] = e.ln, ln = Math.hypot(dx, dy), g = GRID * MPU / m;
      n = Math.max(4, Math.floor(ln / g) * Math.max(1, Math.round(sw / g)));
      q = new Float32Array(2 * n); oa = new Float32Array(n); ob = new Float32Array(n); flag = new Uint8Array(n).fill(4);
      for (let p = 0; p < n; p++) { const f = (p + 0.5) / n, w = (rnd() - 0.5) * sw; q[2 * p] = e.q[0] + f * dx - w * dy / ln; q[2 * p + 1] = e.q[1] + f * dy + w * dx / ln; oa[p] = f; ob[p] = 1 - f; }
    } else {
      const sh = buildShape(e, m), mpu = e.mpu ?? MPU, rot = e.rot * Math.PI / 180, c = Math.cos(rot), s = Math.sin(rot);
      n = sh.n; q = new Float32Array(2 * n); oa = new Float32Array(n); ob = new Float32Array(n); flag = new Uint8Array(n);
      let umin = 1e9, umax = -1e9; for (let p = 0; p < n; p++) { if (sh.u[p] < umin) umin = sh.u[p]; if (sh.u[p] > umax) umax = sh.u[p]; }
      const x0 = e.o ? e.o[0] : -10, y0 = e.o ? e.o[1] : -10, nz = noiseField(hash(kseed, i, 77), e.wh![0] / PPU, e.wh![1] / PPU), span = Math.max(umax - umin, 1e-6);
      if (e.bd) band = new Float32Array(2 * n);
      let k = 1, cu = 0, cv = 0;
      if (e.mg && e.ib) { k = mpu / MPU; const wu = (e.ib[2] - e.ib[0]) * k; if (wu > MERGED_MAX_U) k *= MERGED_MAX_U / Math.max(wu, 1e-6); cu = (e.ib[0] + e.ib[2]) / 2; cv = (e.ib[1] + e.ib[3]) / 2; }
      for (let p = 0; p < n; p++) {
        const u = sh.u[p], v = sh.v[p], o = (umax - u) / span, z = 0.22 * nz(u - x0, v - y0);
        q[2 * p] = e.q[0] + mpu * (u * c - v * s); q[2 * p + 1] = e.q[1] + mpu * (u * s + v * c); oa[p] = o + z; ob[p] = 1 - o + z;
        const sel = rnd(); flag[p] = (sel < SN_SHARE ? 1 : sel < SN_SHARE + PB_POOL * PB[9] / 100 ? 2 : 0) | (sh.rim[p] ? 4 : 0);
        if (band) {
          const bu = e.mg ? (u - cu) * k : u, bv = e.mg ? 6.0 + (v - cv) * k : v;
          band[2 * p] = bu; band[2 * p + 1] = bv; if (bv <= BAND_VMAX) flag[p] |= 8; if (bu > ebu) ebu = bu;
        }
      }
    }
    const norm = (a: Float32Array) => { let lo = 1e9, hi = -1e9; for (let p = 0; p < n; p++) { if (a[p] < lo) lo = a[p]; if (a[p] > hi) hi = a[p]; } const d = Math.max(hi - lo, 1e-6), o = new Uint16Array(n); for (let p = 0; p < n; p++) o[p] = Math.round((a[p] - lo) / d * 65535); return o; };
    const d: EvDots = { n, q, band, oR: norm(oa), oP: norm(ob), r: new Uint16Array(n), r2: new Uint16Array(n), body: new Uint8Array(n), flag, er: 0, ebu };
    for (let p = 0; p < n; p++) {
      d.r[p] = rnd() * 65536; d.r2[p] = rnd() * 65536; d.body[p] = Math.round(body0() * 255);
      const r = Math.hypot(q[2 * p] - e.q[0], q[2 * p + 1] - e.q[1]); if (r > d.er) d.er = r;
    }
    L.set(i, d); held += n; return d;
  }

  /** 쓰지 않는 촘촘함 단을 푼다(keep에 든 단만 남김). */
  function trim(keep: Set<number>) {
    levels.forEach((L, m) => { if (!keep.has(m)) { L.forEach(d => { held -= d.n; }); levels.delete(m); } });
    shapes.forEach((_, k) => { if (!keep.has(parseFloat(k))) shapes.delete(k); });
    arcCache.forEach((_, m) => { if (!keep.has(m)) arcCache.delete(m); });
  }

  /**
   * 글자 i의 알 상태(렌더기 state). 원상(page = false · 밑판 켬) 또는 띠(page = true · 밑판 끔).
   * out[2p] = 밝기 × 65535(0 = 안 보임), out[2p + 1] = 큰 알이면 1. gain = [다 찬 글자의 알 배율, 그리는 알 배율](fill_gain) 또는 null.
   */
  const scratch = { b: new Float32Array(4096), g: new Uint8Array(4096) };
  function state(d: EvDots, i: number, t: number, cnt: number, page: boolean, gain: [number, number] | null, out: Uint16Array, off: number) {
    const n = d.n; if (scratch.b.length < n) { scratch.b = new Float32Array(n * 2); scratch.g = new Uint8Array(n * 2); }
    const sb = scratch.b, sg = scratch.g, f = Math.round(t * FPS), o = page ? d.oP : d.oR;
    const bb = (cnt - eN0[i] - D0) / CROSS, frameOk = eFrame[i] <= f, bornF = frameOk ? eDens[i] * clamp((t - eT[i]) / eDur[i], RISE_FLOOR, 1) * 65536 : -1;
    const ring = clamp((eEnd[i] + RING_REL - t) / RING_REL, 0, 1) * RING_LIFT * eLift[i], base = !page && t < eEnd[i], BF = BASE_FRAC * 65536, BIGF = EDGE_BIG * 65536, flat = bb <= 0;
    let vis = 0;
    for (let p = 0; p < n; p++) {
      const fl = d.flag[p], kind = fl & 3, r2 = d.r2[p], born = r2 < bornF; let b = 0, big = 0;
      if (born) {
        const body = d.body[p] / 255;
        if (flat) { if (kind !== 2) b = body + (V_EDGE - body) * ring; }      // 아직 먹힘이 닿지 않음: 몸 · 주석 알은 모두 살아 있고 납 알은 아직 없음
        else {
          const behind = bb - o[p] / 65535, kk = behind > 0 ? behind * CROSS / STEP_EV : 0, r = d.r[p] / 65536;
          if (kind === 0) {
            let share = cuTab[kIdx(kk)]; if ((fl & 4) && share < RIM_KEEP) share = RIM_KEEP;
            if (r < share) { const edge = behind > 0 && behind < EDGE_W, w = edge ? 1 - behind / EDGE_W : 0; b = body + (V_EDGE - body) * Math.max(w, ring); if (edge && r2 < BIGF) big = 1; }
          } else if (kind === 1) { if (kk < SN_AT + r) b = body + (V_EDGE - body) * ring; }
          else if (r < pbTab[kIdx(kk)]) b = V_EDGE;
        }
      } else if (base && r2 < BF) b = BASE_B;      // 밑판: 아직 살아나지 않은 알만
      sb[p] = b; sg[p] = big; if (b > 0) vis++;
    }
    let g = 1;
    if (gain && gain[1] > gain[0]) g = clamp((SPARSE[0] / Math.max(vis / Math.max(n, 1), 1e-6)) ** SPARSE[1], (gain[0] / gain[1]) ** 2, 1);
    const band = page;
    for (let p = 0; p < n; p++) {
      const b = band && !(d.flag[p] & 8) ? 0 : sb[p] * g;
      out[off + 2 * p] = b > 0 ? Math.max(1, Math.round(b * 65535)) : 0; out[off + 2 * p + 1] = sg[p];
    }
    return vis;
  }
  /** 글자 i의 상태가 바뀌는 값 묶음 — 앞 프레임과 같으면 다시 셈하지 않아도 된다. */
  function stateKey(i: number, t: number, cnt: number, key: Float64Array, off: number) {
    const f = Math.round(t * FPS), a = clamp(cnt - eN0[i], D0, D0 + CROSS * 6.6), born = eFrame[i] <= f ? clamp((t - eT[i]) / eDur[i], RISE_FLOOR, 1) : -1;
    const ring = clamp((eEnd[i] + RING_REL - t) / RING_REL, 0, 1) * eLift[i] + (t < eEnd[i] ? 2 : 0);
    const same = key[off] === a && key[off + 1] === born && key[off + 2] === ring;
    key[off] = a; key[off + 1] = born; key[off + 2] = ring; return !same;
  }

  // ── 전자음향 호(build_arcs · arc_state) ──
  const arcCache = new Map<number, ArcDots>();
  const arcN0 = doc.arcs.map(a => upper(allT, a[2]));
  function arcs(m: number): ArcDots {
    const had = arcCache.get(m); if (had) return had;
    const cell = (GRID * MPU / m) ** 2, A = doc.arcs, first = new Int32Array(A.length + 1), bfirst = new Int32Array(A.length + 1), spec: number[][] = [];
    A.forEach((a, i) => {
      const lvl = a[7] == null ? 0.5 : clamp((a[7] - ARC_DB[0]) / (ARC_DB[1] - ARC_DB[0]), 0, 1), dens = lerp2(lvl, [0, 1], ARC_DENS), lb = lerp2(lvl, [0, 1], ARC_LB), span = (a[4] - a[3]) * Math.PI / 180;
      const n = Math.max(4, Math.floor(a[5] * span * a[6] / cell * dens)), nb = Math.max(2, Math.floor(ARC_BAND_RATE * m * m * (a[2] - a[1]) * dens));
      first[i + 1] = first[i] + n; bfirst[i + 1] = bfirst[i] + nb; spec.push([span, lb]);
    });
    const n = first[A.length], bn = bfirst[A.length];
    const d: ArcDots = { n, first, q: new Float32Array(2 * n), tau: new Float32Array(n), o: new Float32Array(n), r: new Uint16Array(n), r2: new Uint16Array(n), b: new Float32Array(n),
      bn, bfirst, bpos: new Float32Array(2 * bn), bc: new Float32Array(bn), btau: new Float32Array(bn), bo: new Float32Array(bn), br: new Uint16Array(bn), br2: new Uint16Array(bn), bb: new Float32Array(bn) };
    A.forEach((a, i) => {
      const rnd = rng(hash(kseed, 7000 + i, Math.round(m * 1000))), [span, lb] = spec[i], lane = a[0] === 1 ? LANE_U : 0;
      for (let p = first[i]; p < first[i + 1]; p++) {
        const f = rnd(), th = a[3] * Math.PI / 180 + f * span, rr = a[5] + (rnd() - 0.5) * a[6];
        d.q[2 * p] = rr * Math.sin(th); d.q[2 * p + 1] = -rr * Math.cos(th); d.tau[p] = a[1] + f * (a[2] - a[1]); d.o[p] = f;
        d.r[p] = rnd() * 65536; d.r2[p] = rnd() * 65536; d.b[p] = (V_BODY[0] + (V_BODY[1] - V_BODY[0]) * rnd()) * lb;
      }
      for (let p = bfirst[i]; p < bfirst[i + 1]; p++) {
        const f = rnd(), tau = a[1] + f * (a[2] - a[1]);
        d.btau[p] = tau; d.bo[p] = f; d.bc[p] = countAt(tau);
        d.bpos[2 * p] = (rnd() - 0.5) * ARC_BAND_JX * CELL_U;                               // 칸 안 옆 흩음(글자 단위)
        d.bpos[2 * p + 1] = lane + 12.0 + ARC_DY_U + (rnd() - 0.5) * a[6] * ARC_H_U;        // 줄 + 글자 아래 + 굵기
        d.br[p] = rnd() * 65536; d.br2[p] = rnd() * 65536; d.bb[p] = (V_BODY[0] + (V_BODY[1] - V_BODY[0]) * rnd()) * lb;
      }
    });
    arcCache.set(m, d); return d;
  }
  /** 호 j의 알 상태(arc_state, 밑판 켬). band = 띠 호. inst가 맞지 않는 호는 0으로 둔다(want < 0이면 모두). */
  function arcState(d: ArcDots, j: number, t: number, cnt: number, band: boolean, out: Uint16Array) {
    const a = band ? d.bfirst[j] : d.first[j], z = band ? d.bfirst[j + 1] : d.first[j + 1], tau = band ? d.btau : d.tau, o = band ? d.bo : d.o, r = band ? d.br : d.r, r2 = band ? d.br2 : d.r2, bb = band ? d.bb : d.b;
    const base = (cnt - arcN0[j] - D0) / CROSS, BF = BASE_FRAC * 65536;
    for (let p = a; p < z; p++) {
      let b = 0;
      if (tau[p] <= t) {
        const kk = Math.max((base - o[p]) * CROSS / STEP_EV, 0);
        if (r[p] / 65536 < Math.max(cuTab[kIdx(kk)], ARC_KEEP)) b = bb[p] + (V_EDGE - bb[p]) * clamp(1 - (t - tau[p]) / ARC_HEAD, 0, 1) * RING_LIFT;
      } else if (r2[p] < BF) b = BASE_B;
      out[2 * p] = b > 0 ? Math.max(1, Math.round(b * 65535)) : 0; out[2 * p + 1] = 0;
    }
  }
  function arcKey(j: number, t: number, cnt: number, key: Float64Array, off: number) {
    const a = doc.arcs[j], tt = clamp(t, a[1] - 0.001, a[2] + ARC_HEAD), cc = clamp(cnt - arcN0[j], D0, D0 + CROSS * 6.6);
    const same = key[off] === tt && key[off + 1] === cc; key[off] = tt; key[off + 1] = cc; return !same;
  }

  // ── 쓰는 자리의 반지름(main_full.spot_radius): 그 숏 동안 「지금 겹」으로 가장 오래 있는 겹의 글자 가운데 ──
  function spotRadius(inst: number, t0: number, t1: number) {
    const ev = doc.evn.filter(e => e[0] === inst), ts = ev.map(e => e[1]), tally = new Map<number, number>();
    for (let k = 0; k <= 40; k++) { const t = t0 + (Math.max(t1 - 1e-3, t0) - t0) * k / 40, lay = ev[Math.max(upper(ts, t) - 1, 0)][2]; tally.set(lay, (tally.get(lay) ?? 0) + 1); }
    let best = -1, bc = -1; Array.from(tally.keys()).sort((a, b) => a - b).forEach(l => { if (tally.get(l)! > bc) { best = l; bc = tally.get(l)!; } });
    return ev.find(e => e[2] === best)![3];
  }
  // 고리 바깥 반지름(mm). 서곡은 전체본 값이 없어 실제 알로 잰다(measureExt).
  const ext: [number, number] = [doc.rings[0].ext, doc.rings[1].ext];
  function measureExt() {
    if (!doc.measureExt) return;
    const far = [0, 0]; for (let i = 0; i < NE; i++) { const d = dots(1, i), k = N[i].i; for (let p = 0; p < d.n; p++) { const r = Math.hypot(d.q[2 * p], d.q[2 * p + 1]); if (r > far[k]) far[k] = r; } }
    ext[0] = Math.max(doc.rings[0].rout + doc.glyphOut, far[0] + 0.55); ext[1] = Math.max(doc.rings[1].rout + doc.glyphOut, far[1] + 0.55); doc.measureExt = false;
  }

  return { atlasBytes: atlas.px.length, doc, T, MPU, NE, notes: N, eN, eFrame, eEnd, eT, ext, countAt, angleAt, dots, hasDots, trim, state, stateKey, arcs, arcState, arcKey, spotRadius, measureExt, held: () => held };
}
