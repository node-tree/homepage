// @ts-nocheck
// ═══════════════════════════════════════════════════════════════════════
// penThings.ts — 펜으로 그리는 것들: 집 다섯 꼴 · 지붕 결 · 나무 · 산 · 풀 · 이랑 · 강 · 길
//   홈 표지의 things.py(집 · 지붕 결 · 나무)를 3D로 옮긴 것. 길이는 월드 단위(집 한 채 7 안팎).
//   결은 지붕 면 위의 실제 3D 선이라 돌려도 면에 붙어 있고, 화면에서 좁아지면 한 줄씩 사라진다.
// ═══════════════════════════════════════════════════════════════════════
import { W_BOLD, W_MAIN, W_THIN, add, sub, mul, mix, norm, cross, dist, len, chaikin, resample } from './penLines';

// 자리 틀: (a, b, h) = 길이 쪽 · 깊이 쪽 · 높이 → 월드
export const frame = (x, z, ry = 0, y0 = 0) => {
  const c = Math.cos(ry), s = Math.sin(ry);
  const P = (a, b, h = 0) => [x + a * c + b * s, y0 + h, z - a * s + b * c];
  P.u = [c, 0, -s]; P.v = [s, 0, c];
  return P;
};
const bil = (q, s, t) => mix(mix(q[0], q[1], s), mix(q[3], q[2], s), t);
const pow2 = (i) => Math.min(8, i & -i) || 8;        // 1 3 5 … 먼저 빠지고, 2 6 …, 4 … 차례로 남는다

// ── 지붕 결 ─────────────────────────────────────────────────────────────
//   q = [처마 시작, 처마 끝, 마루 끝, 마루 시작]. 결마다 「이웃 금까지의 벡터 × 남는 차례」를 붙인다.
export function rooftex(pen, q, tex, dens = 1, nrm) {
  const r = pen.r;
  const B = (s, t) => bil(q, s, t);
  const L = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, Hs = dist(q[0], q[3]);
  if (L < 0.8 || Hs < 0.5 || tex === 'none') return;
  const k = dens, T = W_THIN;
  // 2판: 한 지붕 안에서 고르지 않게 — 너비의 3~5할은 거의 비워 둔다
  const bw = r.u(0.3, 0.5), b0 = r() < 0.5 ? r.u(-0.05, 0.12) : r.u(0.5, 0.72), b1 = b0 + bw;
  const bald = (s) => s > b0 && s < b1 && r() < 0.85;
  const span = () => (b0 < 1 - b1 ? [Math.max(0.04, b1 - r.u(0, 0.12)), r.u(0.9, 0.98)] : [r.u(0.02, 0.1), Math.min(0.96, b0 + r.u(0, 0.12))]);   // 가로줄이 긋는 쪽
  const us = norm(sub(q[1], q[0])), ut = norm(sub(q[3], q[0]));
  const o0 = { amp: 0.025, over: null, step: 0.6 };
  const along = (i, gap, fn) => pen.on(nrm, [us[0] * gap, us[1] * gap, us[2] * gap, pow2(i)], fn);   // s 쪽으로 늘어선 금
  const rows = (j, gap, fn) => pen.on(nrm, [ut[0] * gap, ut[1] * gap, ut[2] * gap, pow2(j)], fn);    // t 쪽으로 쌓인 줄
  if (tex === 'tile') {              // 기와: 골을 따라 내려오는 금. 다 긋지 않는다
    const n = Math.max(3, Math.floor(L * k / r.u(0.43, 0.57))), gap = L / n;
    for (let i = 1; i < n; i++) {
      const s = (i + r.u(-0.22, 0.22)) / n, u = r();
      if (u < 0.08 || bald(s)) continue;
      along(i, gap, () => {
        if (u < 0.45) pen.stroke([B(s, 0.96), B(s, r.u(0.04, 0.16))], T, o0);
        else if (u < 0.8) { const a = r.u(0.45, 0.7); pen.stroke([B(s, 0.96), B(s, a)], T, o0); if (r() < 0.6) pen.stroke([B(s, a - 0.14), B(s, r.u(0.03, 0.2))], T, o0); }
        else pen.stroke([B(s, r.u(0.3, 0.55)), B(s, 0.04)], T, o0);
      });
    }
  } else if (tex === 'panel') {      // 함석 · 패널: 세로 골마다 긴 금
    const n = Math.max(3, Math.floor(L * k / r.u(0.53, 0.73))), gap = L / n;
    for (let i = 1; i < n; i++) {
      const s = i / n + r.u(-0.01, 0.01);
      if (r() < 0.1 || bald(s)) continue;
      along(i, gap, () => pen.stroke([B(s, 0.97), B(s, r.u(0, 0.1))], T, o0));
    }
  } else if (tex === 'rows') {       // 기와 가로줄
    const nr = Math.max(3, Math.floor(Hs * k / 0.43)), gap = Hs / nr;
    for (let j = 1; j < nr; j++) { const [sa, sb] = span(); if (r() < 0.85) rows(j, gap, () => pen.stroke([B(sa, j / nr), B(sb, j / nr)], T, o0)); }
  } else if (tex === 'wave') {       // 기와 물결 곡선
    const nr = Math.max(2, Math.floor(Hs * k / 0.57)), gap = Hs / nr;
    for (let j = 0; j < nr; j++) {
      const t = 0.08 + 0.86 * (j + 0.5) / nr, m = Math.max(6, Math.floor(L / 0.22)), ph = r.u(0, 6.28), per = r.u(0.63, 0.83);
      const pts = [];
      for (let i = 0; i <= m; i++) { const s = 0.02 + 0.96 * i / m; pts.push(B(s, Math.min(0.97, Math.max(0.02, t + (0.17 / Hs) * Math.abs(Math.sin(s * L / per * Math.PI + ph)) - 0.087 / Hs)))); }
      const [sa, sb] = span(); const a = Math.floor(sa * m), b = Math.ceil(sb * m);
      if (r() < 0.12) continue;
      rows(j + 1, gap, () => pen.stroke(pts.slice(a, b), T, { amp: 0.01, over: null, step: 0.25 }));
    }
  } else if (tex === 'slate') {      // 슬레이트: 처마와 나란한 이음 금 + 짧은 골
    const nl = Math.max(2, Math.floor(Hs * k / 0.8)), gap = Hs / (nl + 1);
    for (let j = 0; j < nl; j++) { const t = (j + 1) / (nl + 1); rows(j + 1, gap, () => pen.dash([B(0.03, t + r.u(-0.03, 0.03)), B(0.97, t + r.u(-0.03, 0.03))], T, [0.9, 3.0], [0.25, 0.7])); }
    const n = Math.floor(L * k / 0.87);
    for (let i = 0; i < n; i++) { const s = r.u(0.04, 0.96), j = r.i(0, nl), t = j / (nl + 1); if (bald(s)) continue; along(i + 1, L / Math.max(1, n), () => pen.stroke([B(s, t + 0.03), B(s, Math.min(t + 1 / (nl + 1) - 0.03, 0.97))], T, o0)); }
  } else if (tex === 'grid') {       // 격자로 짠 금
    const n = Math.max(3, Math.floor(L * k / r.u(0.6, 0.73)));
    for (let i = 1; i < n; i++) { if (bald(i / n)) continue; along(i, L / n, () => pen.stroke([B(i / n, 0.97), B(i / n, r.u(0.03, 0.3))], T, o0)); }
    const nr = Math.max(2, Math.floor(Hs * k / r.u(0.6, 0.73)));
    for (let j = 1; j < nr; j++) { const [sa, sb] = span(); rows(j, Hs / nr, () => pen.stroke([B(sa, j / nr), B(sb, j / nr)], T, o0)); }
  } else if (tex === 'ticks') {      // 짧은 짚을 줄지어
    const nr = Math.max(2, Math.floor(Hs * k / 0.6));
    for (let j = 0; j < nr; j++) {
      const t = 0.1 + 0.82 * (j + 0.5) / nr, n = Math.max(2, Math.floor(L * k / r.u(0.6, 0.87)));
      for (let i = 0; i < n; i++) {
        const s = (i + 0.5 * (j % 2) + r.u(0.1, 0.5)) / n;
        if (r() < 0.25 || bald(s)) continue;
        if (s > 0.03 && s < 0.97) { const tt = t + r.u(-0.04, 0.04), ln = r.u(0.3, 0.53) / Hs; pen.on(nrm, [us[0] * L / n, us[1] * L / n, us[2] * L / n, pow2(i + j * 2 + 1)], () => pen.stroke([B(s, Math.min(tt + ln / 2, 0.97)), B(s, Math.max(tt - ln / 2, 0.03))], T, { amp: 0.012, over: null })); }
      }
    }
  } else if (tex === 'hatch') {      // 곧은 빗금
    const st = r.u(0.47, 0.63) / k / L, lean = r.pick([0.28, 0.34, 0.4]);
    let s0 = -lean, i = 1;
    while (s0 < 1) {
      let a = [s0, 0.03], b = [s0 + lean, 0.97];
      if (a[0] < 0.02) { const f = (0.02 - a[0]) / lean; a = [0.02, 0.03 + 0.94 * f]; }
      if (b[0] > 0.98) { const f = (0.98 - s0) / lean; b = [0.98, 0.03 + 0.94 * f]; }
      if (b[1] - a[1] > 0.06 && !bald((a[0] + b[0]) / 2)) along(i, st * L, () => pen.stroke([B(a[0], a[1]), B(b[0], b[1])], T, { amp: 0.012, over: null }));
      s0 += st * r.u(0.85, 1.15); i++;
    }
  } else if (tex === 'stipple') {    // 점으로만
    const n = Math.floor(L * Hs * k * 3.6), gap = 0.5;
    for (let i = 0; i < n; i++) { const s = r.u(0.04, 0.96), t = Math.pow(r.u(0.05, 0.95), 1.5); if (bald(s)) continue; pen.on(nrm, [us[0] * gap, us[1] * gap, us[2] * gap, pow2(i + 1)], () => pen.dot(B(s, t), T * 1.1)); }
  } else {                           // 민지붕: 금 몇 개만
    for (let i = 0; i < Math.max(1, Math.floor(L / 2.6)); i++) { const s = r.u(0.1, 0.9), t = r.u(0.2, 0.7); pen.on(nrm, null, () => pen.stroke([B(s, t + 0.2), B(s, t)], T, o0)); }
  }
}
// 그늘진 면: 꼭대기로 모이는 빽빽한 금
function shadeFan(pen, e0, e1, apex, nrm) {
  const r = pen.r, L = dist(e0, e1), n = Math.max(3, Math.floor(L / 0.85)), us = norm(sub(e1, e0)), gap = L / n;
  for (let i = 1; i < n; i++) {
    if (r() < 0.3) continue;
    const p = mix(e0, e1, (i + r.u(-0.3, 0.3)) / n);
    pen.on(nrm, [us[0] * gap, us[1] * gap, us[2] * gap, pow2(i)], () => pen.stroke([mix(p, apex, 0.04), mix(p, apex, r.u(0.3, 0.8))], W_THIN, { amp: 0.012, over: null }));
  }
}
// 처마 끝 · 벽 아래의 짧은 획
function ticksDown(pen, a, b, dn = [0.14, 0.34], gap = [0.4, 0.8]) {
  const r = pen.r, L = dist(a, b); let s = r.u(0.15, 0.4), i = 1;
  const us = norm(sub(b, a));
  while (s < L - 0.15) {
    if (r() < 0.7) { const p = mix(a, b, s / L), d = r.u(dn[0], dn[1]); pen.on(null, [us[0] * 0.6, us[1] * 0.6, us[2] * 0.6, pow2(i)], () => pen.stroke([p, [p[0] + r.u(-0.05, 0.05), p[1] - d, p[2] + r.u(-0.05, 0.05)]], W_THIN, { amp: 0.006, over: null })); }
    s += r.u(gap[0], gap[1]); i++;
  }
}

// ── 벽의 창 · 문 ────────────────────────────────────────────────────────
//   f(s, t) = 벽 위의 점(s 0~L, t 0~H). 창 · 문은 벽이 등을 돌리면 안 그리고, 화면에서 7px보다 작아지면 뺀다.
function faceAuto(pen, f, L, H, nrm, o = {}) {
  const r = pen.r, stories = o.stories || 1, sh = H / stories, T = W_THIN;
  const dir = norm(sub(f(1, 0), f(0, 0)));
  const fine = { amp: 0.02, over: [-0.02, 0.05], step: 0.5 };
  const quad = (s0, s1, t0, t1) => [f(s0, t0), f(s1, t0), f(s1, t1), f(s0, t1)];
  let hasDoor = false;
  for (let st = 0; st < stories; st++) {
    const z = st * sh, slots = Math.max(1, Math.floor(L / r.u(2.3, 3.3)));
    for (let i = 0; i < slots; i++) {
      const s0 = L * i / slots, s1 = L * (i + 1) / slots, sw = s1 - s0, u = r();
      if (st === 0 && o.door && !hasDoor && (u < 0.35 || i === slots - 1) && sw > 1.2) {
        let dw = Math.min(sw - 0.4, r.u(0.95, 1.35)); const kind = r.pick(['single', 'single', 'double']);
        if (kind === 'double') dw = Math.min(sw - 0.3, dw * 1.5);
        const a = s0 + (sw - dw) * r.u(0.2, 0.8), t1 = sh * r.u(0.66, 0.78);
        pen.on(nrm, [dir[0] * dw, dir[1] * dw, dir[2] * dw, 0.5], () => {
          pen.poly(quad(a, a + dw, 0, t1), T, { ...fine, dbl: 0.05, skip: [0] });
          if (kind === 'double') { pen.stroke([f(a + dw / 2, 0), f(a + dw / 2, t1)], T, { ...fine, over: null }); pen.stroke([f(a, t1 * 0.72), f(a + dw, t1 * 0.72)], T, { ...fine, over: null }); }
          else pen.dot(f(a + dw - 0.28, t1 * 0.45), T);
        });
        hasDoor = true;
      } else if (u < 0.92 && sw > 1.0) {
        const ww = Math.min(sw - 0.5, r.u(0.85, 1.7)), a = s0 + (sw - ww) * r.u(0.15, 0.85);
        const t0 = z + sh * r.u(0.36, 0.46), t1 = z + sh * r.u(0.72, 0.84);
        const kind = ww < 1.4 ? r.pick(['cross', 'cross', 'slide', 'bars', 'blank']) : r.pick(['slide', 'slide', 'cross']);
        pen.on(nrm, [dir[0] * ww, dir[1] * ww, dir[2] * ww, 0.5], () => {
          pen.poly(quad(a, a + ww, t0, t1), T, { ...fine, dbl: 0.05 });
          const sm = a + ww / 2 + r.u(-0.06, 0.06);
          if (kind === 'cross') { pen.stroke([f(sm, t0), f(sm, t1)], T, { ...fine, over: null }); if (t1 - t0 > 0.9) pen.stroke([f(a, (t0 + t1) / 2), f(a + ww, (t0 + t1) / 2)], T, { ...fine, over: null }); }
          else if (kind === 'slide') { const n = Math.max(2, Math.floor(ww / 0.9)); for (let q = 1; q < n; q++) pen.stroke([f(a + ww * q / n, t0), f(a + ww * q / n, t1)], T, { ...fine, over: null }); }
          else if (kind === 'bars') { pen.stroke([f(sm, t0), f(sm, t1)], T, { ...fine, over: null }); pen.stroke([f(a - 0.13, t0 - 0.16), f(a + ww + 0.13, t0 - 0.16)], T, fine); }
        });
      }
    }
    if (stories > 1 && st < stories - 1) pen.on(nrm, null, () => pen.dash([f(0.08, z + sh), f(L - 0.08, z + sh)], T, [1.3, 4.0], [0.25, 0.7]));
  }
}

// 작은 상자(굴뚝 · 옥상 물탱크 집 · 계단실)
export function penBox(pen, fill, P, a0, a1, b0, b1, h0, h1, w = W_THIN) {
  const c = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => [P(a, b, h0), P(a, b, h1)]);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; fill.poly([c[i][0], c[j][0], c[j][1], c[i][1]]); pen.stroke([c[i][0], c[i][1]], w, { amp: 0.02, over: [-0.02, 0.06] }); }
  fill.poly(c.map(x => x[1]));
  pen.poly(c.map(x => x[1]), w, { amp: 0.02, over: [-0.02, 0.06], dbl: 0 });
}

// ── 집 ──────────────────────────────────────────────────────────────────
//   o = { lu, lv, h, rise, roof: gable|hip|flat|round, tex, stories, chimney, dens, eave, shade(그늘 면을 빽빽하게), tank }
//   돌려주는 값: 굴뚝 자리(연기용) 등
export function house(pen, fill, x, z, ry, o = {}) {
  const r = pen.r;
  const lu = o.lu ?? 7, lv = o.lv ?? 5, h = o.h ?? 2.8, rise = o.rise ?? 1.9, roof = o.roof || 'gable', tex = o.tex || 'tile';
  const e = o.eave ?? 0.42, dens = o.dens ?? 1, stories = o.stories || 1, y0 = o.y0 || 0;
  const P = frame(x, z, ry, y0), U = P.u, V = P.v, nU = mul(U, -1), nV = mul(V, -1);
  const hu = lu / 2, hv = lv / 2, M = W_MAIN;
  const info = { top: P(0, 0, h + rise), chimney: null };
  const wallO = { amp: 0.045, over: [-0.05, 0.13] };

  if (roof === 'round') {            // 비닐하우스: 반원 골조
    const hb = 0.35, N = 12, S = (a, t) => P(a, -Math.cos(t) * hv, hb + Math.sin(t) * rise);
    const ts = []; for (let i = 0; i <= N; i++) ts.push(Math.PI * i / N);
    for (let i = 0; i < N; i++) fill.poly([S(-hu, ts[i]), S(hu, ts[i]), S(hu, ts[i + 1]), S(-hu, ts[i + 1])]);
    for (const a of [-hu, hu]) {
      fill.poly([P(a, -hv, 0), ...ts.map(t => S(a, t)), P(a, hv, 0)]);
      pen.stroke([P(a, -hv, 0), ...ts.map(t => S(a, t)), P(a, hv, 0)], M, { amp: 0.03, step: 0.5 });
    }
    fill.poly([P(-hu, -hv, 0), P(hu, -hv, 0), S(hu, 0), S(-hu, 0)]); fill.poly([P(-hu, hv, 0), P(hu, hv, 0), S(hu, Math.PI), S(-hu, Math.PI)]);
    pen.dash([P(-hu, -hv, 0), P(hu, -hv, 0)], M, [1.5, 4.5], [0.2, 0.6]); pen.dash([P(-hu, hv, 0), P(hu, hv, 0)], M, [1.5, 4.5], [0.2, 0.6]);
    pen.stroke([S(-hu, ts[N / 2]), S(hu, ts[N / 2])], W_THIN, { amp: 0.03 });
    const n = Math.max(2, Math.floor(lu * dens / r.u(0.9, 1.15))), gap = lu / n;
    for (let i = 1; i < n; i++) {
      const a = -hu + lu * i / n + r.u(-0.1, 0.1);
      pen.on(null, [U[0] * gap, 0, U[2] * gap, pow2(i)], () => {
        pen.stroke(ts.map(t => S(a, t)), W_THIN, { amp: 0.015, over: null, step: 0.5 });
        if (r() < 0.75) pen.stroke(ts.slice(0, r.i(5, N)).map(t => S(a + 0.2, t)), W_THIN, { amp: 0.015, over: null, step: 0.5 });
      });
    }
    // 마구리의 문
    pen.on(nU, [V[0] * 1.1, 0, V[2] * 1.1, 0.5], () => pen.poly([P(-hu, -0.5, 0), P(-hu, 0.5, 0), P(-hu, 0.5, rise * 0.62), P(-hu, -0.5, rise * 0.62)], W_THIN, { amp: 0.02, skip: [0], dbl: 0 }));
    pen.on(U, [V[0] * 1.1, 0, V[2] * 1.1, 0.5], () => pen.poly([P(hu, -0.5, 0), P(hu, 0.5, 0), P(hu, 0.5, rise * 0.62), P(hu, -0.5, rise * 0.62)], W_THIN, { amp: 0.02, skip: [0], dbl: 0 }));
    info.top = P(0, 0, hb + rise);
    return info;
  }

  // --- 벽(네 면) + 바닥의 끊긴 선 + 땅에 닿는 짧은 금
  const C = [[-hu, hv], [hu, hv], [hu, -hv], [-hu, -hv]];          // 앞 왼 · 앞 오른 · 뒤 오른 · 뒤 왼
  const gab = roof === 'gable';
  fill.poly([P(-hu, hv, 0), P(hu, hv, 0), P(hu, hv, h), P(-hu, hv, h)]);
  fill.poly([P(hu, -hv, 0), P(-hu, -hv, 0), P(-hu, -hv, h), P(hu, -hv, h)]);
  for (const a of [-hu, hu]) fill.poly(gab ? [P(a, -hv, 0), P(a, hv, 0), P(a, hv, h), P(a, 0, h + rise), P(a, -hv, h)] : [P(a, -hv, 0), P(a, hv, 0), P(a, hv, h), P(a, -hv, h)]);
  for (const [a, b] of C) pen.stroke([P(a, b, 0), P(a, b, h)], M, wallO);
  for (let i = 0; i < 4; i++) { const [a0, b0] = C[i], [a1, b1] = C[(i + 1) % 4]; pen.dash([P(a0, b0, 0), P(a1, b1, 0)], M, [1.5, 4.6], [0.2, 0.6], { amp: 0.045 }); }
  if (gab) for (const a of [-hu, hu]) pen.stroke([P(a, hv, h), P(a, 0, h + rise), P(a, -hv, h)], M, wallO);
  else if (roof === 'flat') { /* 슬래브가 덮는다 */ }
  // 땅에 닿는 짧은 금(벽 바깥쪽 땅 위)
  for (const [w0, w1, n] of [[P(-hu, hv, 0.02), P(hu, hv, 0.02), V], [P(hu, -hv, 0.02), P(-hu, -hv, 0.02), nV], [P(hu, hv, 0.02), P(hu, -hv, 0.02), U], [P(-hu, -hv, 0.02), P(-hu, hv, 0.02), nU]]) {
    const L = dist(w0, w1); let s = r.u(0.3, 0.9), i = 1; const us = norm(sub(w1, w0));
    while (s < L - 0.2) { if (r() < 0.6) { const p = mix(w0, w1, s / L), d = r.u(0.14, 0.36); pen.on([0, 1, 0], [us[0] * 0.8, 0, us[2] * 0.8, pow2(i)], () => pen.stroke([p, add(p, mul(n, d))], W_THIN, { amp: 0.006, over: null })); } s += r.u(0.5, 1.2); i++; }
  }
  // 창과 문
  const det = o.detail ?? 1;
  if (det > 0.2) {
    faceAuto(pen, (s, t) => P(-hu + s, hv, t), lu, h, V, { stories, door: true });
    faceAuto(pen, (s, t) => P(hu - s, -hv, t), lu, h, nV, { stories, door: false });
    faceAuto(pen, (s, t) => P(hu, hv - s, t), lv, h, U, { stories, door: false });
    faceAuto(pen, (s, t) => P(-hu, -hv + s, t), lv, h, nU, { stories, door: false });
    if (gab && r() < 0.5) for (const [a, n] of [[hu, U], [-hu, nU]]) { const c0 = P(a, 0, h + rise * 0.38), k = 0.26; pen.on(n, [V[0] * 0.6, 0, V[2] * 0.6, 0.5], () => pen.poly([add(c0, add(mul(V, -k), [0, -k, 0])), add(c0, add(mul(V, k), [0, -k, 0])), add(c0, add(mul(V, k), [0, k, 0])), add(c0, add(mul(V, -k), [0, k, 0]))], W_THIN, { amp: 0.015, dbl: 0, over: [-0.01, 0.03] })); }
  }

  // --- 지붕
  const nOf = (q) => { let n = norm(cross(sub(q[1], q[0]), sub(q[3], q[0]))); if (n[1] < 0) n = mul(n, -1); return n; };
  const roofO = { amp: 0.045, over: [-0.05, 0.15], dbl: 0.22 };
  if (gab) {
    const S = (a, b) => P(a, b, h + rise * (1 - Math.abs(b) / hv));
    const front = [S(-hu - e, hv + e), S(hu + e, hv + e), S(hu + e, 0), S(-hu - e, 0)];
    const back = [S(hu + e, -hv - e), S(-hu - e, -hv - e), S(-hu - e, 0), S(hu + e, 0)];
    for (const [q, d] of [[front, 1], [back, o.shade === 'back' ? 1.25 : 1]]) {
      fill.poly(q); pen.poly(q, M, { ...roofO, skip: [2] }); pen.stroke([q[0], q[1]], M, { amp: 0.03, over: [-0.1, 0.1] });
      rooftex(pen, q, tex, dens * d, nOf(q));
      if (det > 0.2) ticksDown(pen, q[0], q[1]);
    }
    pen.stroke([front[3], front[2]], M * 1.25, { amp: 0.045, over: [0, 0.2] });
    if (tex === 'tile' || tex === 'rows' || tex === 'wave') pen.stroke([add(front[3], [0, 0.2, 0]), add(front[2], [0, 0.2, 0])], W_THIN, { amp: 0.05, over: [0.05, 0.3] });
    info.ridge = [front[3], front[2]];
  } else if (roof === 'hip') {
    const k = Math.min(hv, lu * 0.38), dz = 0.13;
    const E = (a, b) => P(a, b, h - dz), R0 = P(-hu + k, 0, h + rise), R1 = P(hu - k, 0, h + rise);
    const fq = [E(-hu - e, hv + e), E(hu + e, hv + e), R1, R0], bq = [E(hu + e, -hv - e), E(-hu - e, -hv - e), R0, R1];
    const rt = [E(hu + e, hv + e), E(hu + e, -hv - e), R1], lt = [E(-hu - e, -hv - e), E(-hu - e, hv + e), R0];
    for (const q of [fq, bq]) { fill.poly(q); pen.stroke([q[0], q[1]], M * 1.25, { amp: 0.045, over: [-0.05, 0.15] }); rooftex(pen, q, tex, dens, nOf(q)); if (det > 0.2) ticksDown(pen, q[0], q[1]); }
    for (const [q, sd] of [[rt, 'right'], [lt, 'left']]) {
      fill.poly(q); pen.stroke([q[0], q[1]], M, { amp: 0.045, over: [-0.05, 0.15] });
      const n = nOf([q[0], q[1], q[2], mix(q[0], q[2], 0.999)]);
      if (o.shade === sd) shadeFan(pen, q[0], q[1], q[2], n);
      else rooftex(pen, [q[0], q[1], mix(q[1], q[2], 0.93), mix(q[0], q[2], 0.93)], tex, dens, n);
    }
    for (const c of [fq[0], fq[1], bq[0], bq[1]]) pen.stroke([c, dist(c, R0) < dist(c, R1) ? R0 : R1], M, { amp: 0.045, over: [-0.03, 0.12] });
    if (dist(R0, R1) > 0.2) pen.stroke([R0, R1], M, { amp: 0.04, over: [0.03, 0.22] });
    info.ridge = [R0, R1];
  } else {                           // 평지붕: 슬래브 + 옥상 난간 금
    const tk = 0.38, T = [[-hu - e, hv + e], [hu + e, hv + e], [hu + e, -hv - e], [-hu - e, -hv - e]];
    const lo = T.map(([a, b]) => P(a, b, h)), hi = T.map(([a, b]) => P(a, b, h + tk));
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; fill.poly([lo[i], lo[j], hi[j], hi[i]]); pen.stroke([lo[i], lo[j]], M, { amp: 0.045 }); pen.stroke([lo[i], hi[i]], M, { amp: 0.01, over: [-0.02, 0.04] }); }
    fill.poly(hi); pen.poly(hi, M, { ...roofO });
    const i2 = 0.45, pr = [[-hu + i2, hv - i2], [hu - i2, hv - i2], [hu - i2, -hv + i2], [-hu + i2, -hv + i2]].map(([a, b]) => P(a, b, h + tk));
    pen.on([0, 1, 0], [U[0] * 0.9, 0, U[2] * 0.9, 0.6], () => pen.dash([...pr, pr[0]], W_THIN, [2.0, 5.2], [0.25, 0.6]));
    if (o.tank) penBox(pen, fill, P, hu * 0.25, hu * 0.25 + 1.1, -hv * 0.5, -hv * 0.5 + 1.0, h + tk, h + tk + 0.9);
    info.ridge = [hi[3], hi[2]];
  }
  if (o.chimney && info.ridge && roof !== 'flat') {
    const t = r.u(0.2, 0.8), c = mix(info.ridge[0], info.ridge[1], t);
    const pa = -hu + (lu) * t + (roof === 'hip' ? 0 : 0), pb = r.u(0.5, 0.9) * (r() < 0.5 ? 1 : -1);
    const baseH = h + rise * (1 - Math.abs(pb) / hv) - 0.25;
    const a0 = Math.max(-hu + 0.3, Math.min(hu - 0.8, pa));
    penBox(pen, fill, P, a0, a0 + 0.55, pb - 0.28, pb + 0.28, baseH, h + rise + 0.55);
    info.chimney = P(a0 + 0.27, pb, h + rise + 0.6);
    void c;
  }
  return info;
}

// ── 나무(올록볼록한 흰 덩이 + 먹 테) ──────────────────────────────────────
//   kind: leaf(잎나무) · tall(키 큰) · bush(덤불) · big(정자나무)
function leafMarks(pen, c, rad, n) {
  // 덩이 안쪽의 짧은 굽은 금: 겉면 위에 얹은 작은 활 — 어느 쪽에서 봐도 한둘은 보이게 둘레에 고르게
  const r = pen.r;
  for (let i = 0; i < n; i++) {
    const th = (i + r.u(0, 0.8)) / n * 6.2832, ph = r.u(0.75, 1.5);
    const d = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)];
    const e1 = norm(cross(d, [0, 1, 0])), e2 = cross(d, e1);
    const s = Math.min(rad[0], rad[1]) * r.u(0.28, 0.42), b0 = r.u(2.6, 3.8), pts = [];
    for (let k = 0; k < 6; k++) {
      const a = b0 + k * 0.42, q = norm(add(d, add(mul(e1, Math.cos(a) * s / rad[0]), mul(e2, Math.sin(a) * 0.8 * s / rad[0]))));
      pts.push([c[0] + q[0] * rad[0] * 1.06, c[1] + q[1] * rad[1] * 1.06, c[2] + q[2] * rad[2] * 1.06]);
    }
    pen.on(d, null, () => pen.stroke(pts, W_THIN, { amp: 0.012, over: null, step: 0.3 }));
  }
}
export function tree(pen, blobs, x, z, s, kind = 'leaf', seed = 1, y0 = 0) {
  const r = pen.r;
  const blob = (dx, dy, dz, rx, ry, rz, marks = 2, lump = 0.2, ws = 12, hs = 8) => { const c = [x + dx, y0 + dy, z + dz]; blobs.add(c, [rx, ry, rz], { seed: seed * 7 + blobs.count, lump, freq: 2.6, ws, hs }); if (marks) leafMarks(pen, c, [rx, ry, rz], marks); };
  // 줄기: 가는 기둥(흰 덩이 + 먹 테)
  const trunk = (tw, th, lean = 0) => blobs.add([x + lean, y0 + th / 2 - 0.05, z], [tw, th / 2 + 0.1, tw], { seed: seed + 3, lump: 0.1, freq: 1.2, ws: 7, hs: 5, pillar: true });
  // 잎 덩이 하나 = 가운데 큰 덩이 + 둘레에 붙은 작은 덩이 여럿 → 테가 올록볼록해진다
  const crown = (dx, dy, dz, rr, ry, n, marks = 3) => {
    blob(dx, dy, dz, rr, ry, rr, marks, 0.14);
    const a0 = r.u(0, 6.28);
    for (let i = 0; i < n; i++) {
      const a = a0 + i / n * 6.2832 + r.u(-0.3, 0.3), up = r.u(-0.35, 0.75), k = r.u(0.42, 0.6), q = Math.sqrt(Math.max(0.05, 1 - up * up));
      blob(dx + Math.cos(a) * q * rr * 0.72, dy + up * ry * 0.72, dz + Math.sin(a) * q * rr * 0.72, rr * k, ry * k, rr * k, i % 2 ? 1 : 0, 0.16, 10, 6);
    }
  };
  if (kind === 'leaf') {
    const th = s * r.u(0.36, 0.44), rr = s * r.u(0.3, 0.36);
    trunk(s * 0.035 + 0.09, th);
    crown(r.u(-0.1, 0.1), s * 0.68, r.u(-0.1, 0.1), rr, rr * r.u(0.84, 0.95), r.i(4, 6));
  } else if (kind === 'tall') {
    const rr = s * r.u(0.19, 0.24);
    trunk(s * 0.025 + 0.08, s * 0.38);
    crown(r.u(-0.1, 0.1), s * 0.7, 0, rr, s * r.u(0.34, 0.42), r.i(3, 5));
  } else if (kind === 'bush') {
    crown(0, s * 0.3, 0, s * 0.46, s * 0.3, r.i(3, 5), 2);
  } else {                           // 정자나무: 굵은 줄기가 갈라지고 잎 덩이 여럿
    trunk(s * 0.075, s * 0.42); trunk(s * 0.05, s * 0.55, s * 0.08);
    for (const sg of [-1, 1]) pen.stroke([[x + sg * s * 0.08, y0 + 0.02, z], [x + sg * s * 0.17, y0 + 0.02, z + r.u(-0.2, 0.2)]], W_THIN, { amp: 0.02 });
    const lobes = [[-0.26, 0.58, 0.05, 0.25], [0.24, 0.6, -0.08, 0.26], [-0.06, 0.82, 0, 0.28], [0.12, 0.72, 0.2, 0.22], [-0.3, 0.76, -0.12, 0.18], [0.3, 0.8, 0.1, 0.17], [0, 0.62, -0.24, 0.24], [0.02, 0.6, 0.26, 0.22]];
    for (const [dx, dy, dz, k] of lobes) { const kk = k * s * r.u(0.9, 1.1); crown(dx * s, dy * s, dz * s, kk, kk * r.u(0.74, 0.9), 3, 2); }
  }
}

// ── 풀 빗금 · 이랑 ──────────────────────────────────────────────────────
//   풀: 서 있는 짧은 획 무리(비스듬히 보면 홈의 풀 빗금, 위에서 보면 점 무리)
export function grass(pen, x, z, o = {}) {
  const r = pen.r, n = o.n ?? r.i(3, 7), y0 = o.y0 || 0, ang = o.ang ?? r.u(0, 3.14), gap = o.gap ?? 0.42;
  const dx = Math.cos(ang), dz = Math.sin(ang), lean = r.u(-0.25, 0.25);
  for (let row = 0; row < (o.rows ?? (r() < 0.4 ? 2 : 1)); row++) for (let i = 0; i < n; i++) {
    if (r() < 0.3) continue;
    const s = (i - n / 2) * gap + r.u(-0.1, 0.1), ox = -dz * row * 0.7 + r.u(-0.08, 0.08), oz = dx * row * 0.7;
    const p = [x + dx * s + ox, y0 + 0.02, z + dz * s + oz], hgt = r.u(0.45, 0.95) * (o.h ?? 1);
    pen.on(null, [dx * gap, 0, dz * gap, pow2(i + 1) * (o.keep ?? 1.4)], () => pen.stroke([p, [p[0] + (lean + r.u(-0.12, 0.12)) * hgt * dx, p[1] + hgt, p[2] + (lean + r.u(-0.12, 0.12)) * hgt * dz]], W_THIN, { amp: 0.01, over: null }));
  }
}
//   이랑: 땅 위의 나란한 긴 줄 몇 개
export function furrows(pen, x, z, ang, o = {}) {
  const r = pen.r, n = o.n ?? r.i(3, 5), L = o.len ?? r.u(6, 10), gap = o.gap ?? 1.0;
  const dx = Math.cos(ang), dz = Math.sin(ang);
  for (let j = 0; j < n; j++) {
    const off = (j - (n - 1) / 2) * gap, a = r.u(-0.5, 0.5) - L / 2, b = L / 2 + r.u(-0.5, 0.5), pts = [];
    for (let k = 0; k <= 6; k++) { const s = a + (b - a) * k / 6, w = Math.sin(k * 1.3 + j) * 0.08; pts.push([x + dx * s - dz * (off + w), 0.02, z + dz * s + dx * (off + w)]); }
    pen.on([0, 1, 0], [-dz * gap, 0, dx * gap, pow2(j + 1) * 1.5], () => pen.dash(pts, W_THIN, [1.4, 3.6], [0.3, 0.9]));
  }
}

// ── 강 · 길 ─────────────────────────────────────────────────────────────
// 긴 선을 여러 획으로 나눠 긋는다(펜을 떼었다 다시 댄 자리가 조금 겹친다)
export function longLine(pen, pts, w, o = {}) {
  const r = pen.r, q = resample(pts, o.res ?? 1.0), piece = o.piece || [28, 60];
  let i = 0;
  while (i < q.length - 1) {
    const n = Math.max(3, Math.round(r.u(piece[0], piece[1]) / (o.res ?? 1.0)));
    const s = q.slice(Math.max(0, i - 1), Math.min(q.length, i + n + 1));
    if (s.length > 1) pen.stroke(s, o.vary ? w * r.u(1 - o.vary, 1 + o.vary) : w, { amp: o.amp ?? 0.1, step: o.step ?? 1.0, over: [0, 0.3] });
    i += n;
  }
}
// 물결 두 겹(∿∿): 원점 둘레, x 쪽으로 누운 짧은 물결 두세 줄
export function waveMark(pen, o = {}) {
  const r = pen.r, rowsN = o.rows ?? r.pick([2, 2, 3]);
  for (let j = 0; j < rowsN; j++) {
    const L = r.u(1.5, 2.6) * (o.s ?? 1), x0 = r.u(-0.5, 0.5), pts = [];
    for (let k = 0; k <= 14; k++) { const t = k / 14; pts.push([x0 + (t - 0.5) * L, 0.03, (j - (rowsN - 1) / 2) * 0.55 + Math.sin(t * 6.2832 * 1.5) * 0.15]); }
    pen.on([0, 1, 0], null, () => pen.stroke(pts, W_THIN, { amp: 0.01, over: null, step: 0.2 }));
  }
}
export { W_BOLD, W_MAIN, W_THIN, chaikin };
void len;
