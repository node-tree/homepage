// @ts-nocheck
// ═══════════════════════════════════════════════════════════════════════
// penLines.ts — 이소 「마을의 신호」 펜 그림판의 선 엔진 (2026-12-26)
//   홈 표지(jangam/draw/pen.py)의 손으로 그은 획을 3D에 옮긴다.
//   · 획 = 잘게 나눈 토막마다 화면 기준 굵기를 가진 둥근 띠(한 번에 그리는 인스턴스 묶음)
//   · 떨림 · 모서리 넘침 · 굵기 변화는 만들 때 한 번 굽는다(화면에서 자글거리지 않음)
//   · 결(지붕 금 · 창 · 풀)은 화면에서 간격이 3px보다 좁아지면 한 줄씩 사라진다(iLod)
//   · 둥근 것(나무 · 산)은 흰 덩이 + 뒤집은 껍질(화면 기준 굵기의 먹 테)
// ═══════════════════════════════════════════════════════════════════════
import * as THREE from 'three';

export const INK = 0x141414;
export const PAPER = 0xfcfcf9;
// 홈의 세 굵기(1440 폭 기준 px)
export const W_BOLD = 2.3, W_MAIN = 1.6, W_THIN = 0.82;   // 2판: 바깥선과 결의 차이를 벌리고 전체를 조금 가늘게

// 씨앗 난수(같은 씨앗 = 같은 그림)
export const rng = (seed) => {
  let a = (seed * 2654435761) >>> 0;
  const f = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.u = (lo, hi) => lo + (hi - lo) * f();
  f.g = (s = 1) => { let u = 0; while (u < 1e-9) u = f(); return s * Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * f()); };
  f.pick = (arr) => arr[Math.floor(f() * arr.length) % arr.length];
  f.i = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
  return f;
};

// ── 셰이더 ──────────────────────────────────────────────────────────────
const LINE_VS = `
attribute vec3 iA; attribute vec3 iB; attribute vec2 iW; attribute vec4 iLod; attribute vec3 iN;
uniform vec2 uHalf; uniform float uDpr; uniform float uW; uniform float uBias;
varying vec2 vLocal; varying float vLen; varying vec2 vHW;
void main() {
  mat4 mvp = projectionMatrix * modelViewMatrix;
  vec4 ca = mvp * vec4(iA, 1.0); vec4 cb = mvp * vec4(iB, 1.0);
  vec2 sa = ca.xy / ca.w * uHalf; vec2 sb = cb.xy / cb.w * uHalf;
  vec2 d = sb - sa; float L = length(d);
  vec2 t = L > 1e-4 ? d / L : vec2(1.0, 0.0); vec2 n = vec2(-t.y, t.x);
  float vis = 1.0;
  if (iLod.w > 0.0) {                               // 결: 이웃 금까지의 화면 거리(px)가 3보다 좁으면 사라진다
    vec4 cs = mvp * vec4(iLod.xyz, 0.0);
    float sp = length(cs.xy * uHalf) / uDpr * iLod.w;
    vis = smoothstep(2.3, 3.5, sp);
  }
  if (dot(iN, iN) > 0.0) {                          // 면 위의 금: 면이 등을 돌리면 그리지 않는다
    vec3 nv = normalMatrix * iN;
    vis *= smoothstep(0.02, 0.12, nv.z / max(1e-5, length(nv)));
  }
  float s = uW * uDpr;
  float wa = iW.x * s * 0.5 * vis, wb = iW.y * s * 0.5 * vis;
  float r = max(wa, wb) + 1.0;
  float e = position.x;
  vec2 p = mix(sa, sb, e) + t * (e * 2.0 - 1.0) * r + n * position.y * r;
  float z = mix(ca.z / ca.w, cb.z / cb.w, e) - uBias;
  if (vis < 0.02) { p = vec2(-9e4); }
  gl_Position = vec4(p / uHalf, z, 1.0);
  vLocal = vec2((e * 2.0 - 1.0) * r + e * L, position.y * r);
  vLen = L; vHW = vec2(wa, wb);
}`;
const LINE_FS = `
uniform vec3 uColor;
varying vec2 vLocal; varying float vLen; varying vec2 vHW;
void main() {
  float x = clamp(vLocal.x, 0.0, vLen);
  float hw = mix(vHW.x, vHW.y, vLen > 1e-4 ? x / vLen : 0.0);
  float dist = length(vec2(vLocal.x - x, vLocal.y));
  float a = clamp(hw - dist + 0.5, 0.0, 1.0);
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
}`;
const SHELL_VS = `
uniform vec2 uHalf; uniform float uDpr; uniform float uW; uniform float uShell;
void main() {
  vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec3 nv = normalMatrix * normal; vec2 d = nv.xy; float l = length(d);
  if (l > 1e-5) d /= l;
  c.xy += d * (uShell * uW * uDpr) / uHalf * c.w;
  c.z += 0.00035 * c.w;
  gl_Position = c;
}`;
const SHELL_FS = `uniform vec3 uColor; void main() { gl_FragColor = vec4(uColor, 1.0); }`;

// ── 재료 한 벌(화면 하나마다 만들고, 떠날 때 dispose) ─────────────────────
export function createPenKit() {
  const shared = {
    uHalf: { value: new THREE.Vector2(720, 450) },   // 그리는 판의 반 크기(기기 px)
    uDpr: { value: 1 },
    uW: { value: 1 },                                // 줌에 따라 조금만 변하는 굵기 배수
    uBias: { value: 0.0004 },
  };
  const lines = new Map(), fills = new Map(), made = [];
  const kit = {
    shared,
    lineMat(color = INK) {
      let m = lines.get(color);
      if (!m) {
        m = new THREE.ShaderMaterial({
          vertexShader: LINE_VS, fragmentShader: LINE_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
          uniforms: { ...shared, uColor: { value: new THREE.Color(color) } },
        });
        lines.set(color, m); made.push(m);
      }
      return m;
    },
    fillMat(color = PAPER) {
      let m = fills.get(color);
      if (!m) {
        m = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
        fills.set(color, m); made.push(m);
      }
      return m;
    },
    shellMat: null, shellBold: null,
    dispose() { for (const m of made) m.dispose(); },
  };
  kit.shellMat = new THREE.ShaderMaterial({
    vertexShader: SHELL_VS, fragmentShader: SHELL_FS, side: THREE.BackSide,
    uniforms: { ...shared, uShell: { value: W_MAIN }, uColor: { value: new THREE.Color(INK) } },
  });
  made.push(kit.shellMat);
  // 산의 능선 테는 한 단계 굵게
  kit.shellBold = new THREE.ShaderMaterial({
    vertexShader: SHELL_VS, fragmentShader: SHELL_FS, side: THREE.BackSide,
    uniforms: { ...shared, uShell: { value: W_BOLD }, uColor: { value: new THREE.Color(INK) } },
  });
  made.push(kit.shellBold);
  return kit;
}

// ── 벡터 도우미(배열 [x,y,z]) ────────────────────────────────────────────
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const plen = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]); return s; };
export const chaikin = (pts, n = 1, closed = false) => {
  for (let k = 0; k < n; k++) {
    const q = [], m = pts.length;
    if (!closed) q.push(pts[0]);
    for (let i = 0; i < (closed ? m : m - 1); i++) { const a = pts[i], b = pts[(i + 1) % m]; q.push(mix(a, b, 0.25), mix(a, b, 0.75)); }
    if (!closed) q.push(pts[m - 1]);
    pts = q;
  }
  return pts;
};
export const resample = (pts, step) => {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const d = dist(pts[i - 1], pts[i]), n = Math.max(1, Math.round(d / step));
    for (let k = 1; k <= n; k++) out.push(mix(pts[i - 1], pts[i], k / n));
  }
  return out;
};

// ── 펜: 획을 모아 한 덩이로 ──────────────────────────────────────────────
//   unit = 이 펜이 놓일 자리의 축척(월드 1 = 로컬 unit). 떨림 · 넘침 값은 늘 월드 기준으로 적는다.
export class Pen {
  constructor(seed = 1, unit = 1) {
    this.r = rng(seed); this.unit = unit;
    this.A = []; this.B = []; this.W = []; this.L = []; this.N = []; this.n = 0;
    this.lod = null; this.nrm = null;                // 지금 긋는 획에 붙일 값(withSurface 로 묶어 쓴다)
  }
  seg(a, b, wa, wb) {
    this.A.push(a[0], a[1], a[2]); this.B.push(b[0], b[1], b[2]); this.W.push(wa, wb);
    const l = this.lod, n = this.nrm;
    if (l) this.L.push(l[0], l[1], l[2], l[3]); else this.L.push(0, 0, 0, 0);
    if (n) this.N.push(n[0], n[1], n[2]); else this.N.push(0, 0, 0);
    this.n++;
  }
  // 떨리는 점들(pen.py wob): 끝이 조금 넘치거나 모자라고, 낮은 떨림 + 한 번 휘는 활
  wob(pts, amp = 0.05, step = 0.7, over = [-0.05, 0.14], nrm = null) {
    const r = this.r, u = this.unit;
    pts = pts.map(p => [p[0], p[1], p[2]]);
    let L = plen(pts);
    if (L < 1e-6) return pts;
    if (over && pts.length >= 2) {
      const lim = L * 0.22;
      let e = Math.max(-lim, Math.min(lim, r.u(over[0], over[1]) * u));
      let a = pts[0], b = pts[1], d = dist(a, b) || 1;
      pts[0] = [a[0] - (b[0] - a[0]) / d * e, a[1] - (b[1] - a[1]) / d * e, a[2] - (b[2] - a[2]) / d * e];
      e = Math.max(-lim, Math.min(lim, r.u(over[0], over[1]) * u));
      a = pts[pts.length - 1]; b = pts[pts.length - 2]; d = dist(a, b) || 1;
      pts[pts.length - 1] = [a[0] - (b[0] - a[0]) / d * e, a[1] - (b[1] - a[1]) / d * e, a[2] - (b[2] - a[2]) / d * e];
      L = plen(pts);
    }
    amp = Math.min(amp * u, L * 0.045);
    const k = Math.max(2, Math.floor(L / (r.u(2.4, 5.2) * u)) + 2);
    const c1 = [], c2 = [];
    for (let i = 0; i < k; i++) { c1.push(r.g(amp)); c2.push(r.g(amp)); }
    const bow1 = r.g(Math.min(L, 22 * u) * 0.004) * (amp > 0 ? 1 : 0), bow2 = nrm ? 0 : r.g(Math.min(L, 22 * u) * 0.004) * (amp > 0 ? 1 : 0);
    const out = []; let acc = 0;
    for (let s = 1; s < pts.length; s++) {
      const a = pts[s - 1], b = pts[s], d = dist(a, b);
      if (d < 1e-7) continue;
      const t = [(b[0] - a[0]) / d, (b[1] - a[1]) / d, (b[2] - a[2]) / d];
      let e1, e2;
      if (nrm) { e1 = norm(cross(nrm, t)); e2 = null; }
      else {
        e1 = Math.abs(t[1]) > 0.9 ? norm(cross(t, [1, 0, 0])) : norm(cross(t, [0, 1, 0]));
        e2 = cross(t, e1);
      }
      const n = Math.max(1, Math.round(d / (step * u)));
      for (let i = out.length ? 1 : 0; i <= n; i++) {
        const tt = (acc + d * i / n) / L;
        const uu = tt * (k - 1), j = Math.min(Math.floor(uu), k - 2);
        let f = uu - j; f = (1 - Math.cos(f * Math.PI)) / 2;
        const o1 = c1[j] * (1 - f) + c1[j + 1] * f + bow1 * Math.sin(Math.PI * tt);
        const p = mix(a, b, i / n);
        if (e2) {
          const o2 = c2[j] * (1 - f) + c2[j + 1] * f + bow2 * Math.sin(Math.PI * tt);
          out.push([p[0] + e1[0] * o1 + e2[0] * o2, p[1] + e1[1] * o1 + e2[1] * o2, p[2] + e1[2] * o1 + e2[2] * o2]);
        } else out.push([p[0] + e1[0] * o1, p[1] + e1[1] * o1, p[2] + e1[2] * o1]);
      }
      acc += d;
    }
    return out;
  }
  // 이미 떨린 점들을 그대로 한 획으로(굵기는 획마다, 획 안에서도 조금 다르다)
  emit(p, w) {
    if (p.length < 2) return;
    const r = this.r;
    w *= r.u(0.9, 1.1);
    const f = r.u(0.5, 1.6), ph = r.u(0, 6.28), m = p.length - 1;
    const wv = (i) => w * (1 + 0.13 * Math.sin(6.2832 * (i / m) * f + ph)) * (i === 0 || i === m ? 0.86 : 1);
    for (let i = 0; i < m; i++) this.seg(p[i], p[i + 1], wv(i), wv(i + 1));
  }
  // 손으로 그은 한 획. o = { amp, step, over, closed }
  stroke(pts, w = W_MAIN, o = {}) {
    if (pts.length < 2) return;
    if (o.closed) pts = [...pts, pts[0]];
    const p = this.wob(pts, o.amp ?? 0.05, o.step ?? 0.7, o.closed ? null : (o.over === undefined ? [-0.05, 0.14] : o.over), this.nrm);
    this.emit(p, w);
  }
  // 모서리마다 따로 긋는 테(pen.py poly): 가끔 두 변을 한 획으로 잇고, 가끔 두 번 긋는다
  poly(pts, w = W_MAIN, o = {}) {
    const r = this.r, n = pts.length, skip = o.skip || [], dbl = o.dbl ?? 0.14, u = this.unit;
    let i = 0;
    while (i < n) {
      if (skip.includes(i)) { i++; continue; }
      let seg;
      if (i + 1 < n && !skip.includes(i + 1) && r() < 0.3) { seg = [pts[i], pts[(i + 1) % n], pts[(i + 2) % n]]; i += 2; }
      else { seg = [pts[i], pts[(i + 1) % n]]; i += 1; }
      this.stroke(seg, w, o);
      if (r() < dbl && plen(seg) > 2.2 * u) {
        const q = resample(seg, 0.4 * u), a = Math.floor(r.u(0, 0.5) * q.length), b = Math.max(a + 3, Math.floor((r.u(0, 0.5) + r.u(0.3, 0.5)) * q.length));
        const dx = r.u(-0.1, 0.1) * u, dy = r.u(-0.06, 0.06) * u, dz = r.u(-0.1, 0.1) * u;
        this.stroke(q.slice(a, b).map(p => [p[0] + dx, p[1] + dy, p[2] + dz]), w * 0.85, { ...o, amp: (o.amp ?? 0.05) * 0.7, over: [0, 0.1] });
      }
    }
  }
  // 끊어 그은 선
  dash(pts, w = W_THIN, on = [0.8, 2.0], off = [0.4, 1.0], o = {}) {
    const r = this.r, u = this.unit, q = resample(pts, 0.2 * u);
    let i = 0;
    while (i < q.length - 2) {
      const a = Math.max(2, Math.round(r.u(on[0], on[1]) / 0.2)), b = Math.max(1, Math.round(r.u(off[0], off[1]) / 0.2));
      const s = q.slice(i, i + a + 1);
      if (s.length > 1) this.stroke(s, w, { amp: 0.03, ...o, over: null });
      i += a + b;
    }
  }
  dot(p, w = W_THIN) {
    const r = this.r, u = this.unit, d = [r.u(-0.04, 0.04) * u, 0, r.u(-0.04, 0.04) * u];
    const ww = w * r.u(0.9, 1.3);
    this.seg(p, add(p, d), ww, ww);
  }
  dotsAlong(pts, gap = [0.7, 1.2], w = W_THIN) {
    const r = this.r, u = this.unit, q = resample(pts, 0.15 * u);
    let i = 0;
    while (i < q.length) { this.dot(add(q[i], [r.u(-0.08, 0.08) * u, 0, r.u(-0.08, 0.08) * u]), w * 1.2); i += Math.max(1, Math.round(r.u(gap[0], gap[1]) / 0.15)); }
  }
  // 면 위에 긋는 동안: 법선(등 돌리면 숨김 · 떨림은 면 안에서만)과 결 간격을 붙인다
  on(nrm, lod, fn) { const pn = this.nrm, pl = this.lod; this.nrm = nrm; this.lod = lod; fn(); this.nrm = pn; this.lod = pl; }
  build(mat) {
    if (!this.n) return null;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(this.A), 3));
    g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(this.B), 3));
    g.setAttribute('iW', new THREE.InstancedBufferAttribute(new Float32Array(this.W), 2));
    g.setAttribute('iLod', new THREE.InstancedBufferAttribute(new Float32Array(this.L), 4));
    g.setAttribute('iN', new THREE.InstancedBufferAttribute(new Float32Array(this.N), 3));
    g.instanceCount = this.n;
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false; m.renderOrder = 2; m.userData.pen = true;
    return m;
  }
}

// ── 흰 면 모으기 ────────────────────────────────────────────────────────
export class Fill {
  constructor() { this.v = []; }
  tri(a, b, c) { this.v.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); }
  poly(pts) { for (let i = 1; i + 1 < pts.length; i++) this.tri(pts[0], pts[i], pts[i + 1]); }
  build(mat) {
    if (!this.v.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.v, 3));
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.pen = true; return m;
  }
}

// ── 둥근 덩이 모으기(흰 덩이 + 먹 테 껍질) ─────────────────────────────────
//   덩이는 올록볼록하게 찌그러진 공. 같은 꼭짓점을 흰 면과 껍질이 함께 쓴다.
const vnoise = (x, y, z, s) => {
  const h = (i, j, k) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647) + Math.imul(s, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const sm = (t) => t * t * (3 - 2 * t), u = sm(xf), v = sm(yf), w = sm(zf);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h(xi, yi, zi), h(xi + 1, yi, zi), u), L(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
    L(L(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), L(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v), w);
};
export class Blobs {
  constructor() { this.p = []; this.nn = []; this.idx = []; this.count = 0; }
  // c = 가운데, rad = [rx, ry, rz], o = { seed, lump(올록볼록 깊이), freq, ws, hs, cut(이 높이 아래는 버림) }
  add(c, rad, o = {}) {
    const seed = o.seed ?? 1, lump = o.lump ?? 0.2, freq = o.freq ?? 1.9, ws = o.ws ?? 14, hs = o.hs ?? 9;
    const base = this.p.length / 3, span = o.half ? Math.PI / 2 : Math.PI;   // half = 땅 위 반쪽만(산)
    const P = [];
    for (let j = 0; j <= hs; j++) for (let i = 0; i <= ws; i++) {
      const th = (i % ws) / ws * 6.2831853, ph = j / hs * span;
      const sp = o.pillar ? Math.pow(Math.sin(ph), 0.22) : Math.sin(ph);          // pillar = 기둥 꼴(나무 줄기)
      const d = [sp * Math.cos(th), Math.cos(ph), sp * Math.sin(th)];
      const k = 1 + lump * (vnoise(d[0] * freq + 7, d[1] * freq + 3, d[2] * freq + 5, seed) - 0.45) * 2;
      P.push([c[0] + d[0] * rad[0] * k, c[1] + d[1] * rad[1] * k, c[2] + d[2] * rad[2] * k]);
    }
    const W1 = ws + 1, at = (i, j) => P[j * W1 + i];
    for (let j = 0; j <= hs; j++) for (let i = 0; i <= ws; i++) {
      const p = at(i, j);
      // 법선 = 이웃 차분(찌그러진 공)
      const a = at(Math.min(ws, i + 1), j), b = at(Math.max(0, i - 1), j), cc = at(i, Math.min(hs, j + 1)), dd = at(i, Math.max(0, j - 1));
      let n = cross(sub(a, b), sub(cc, dd));
      if (len(n) < 1e-6 || j === 0 || (j === hs && !o.half)) n = [0, j === 0 ? 1 : -1, 0];
      n = norm(n);
      this.p.push(p[0], p[1], p[2]); this.nn.push(n[0], n[1], n[2]);
    }
    for (let j = 0; j < hs; j++) for (let i = 0; i < ws; i++) {
      const a = base + j * W1 + i, b = a + 1, c2 = a + W1, d = c2 + 1;
      this.idx.push(a, b, c2, b, d, c2);
    }
    this.count++;
  }
  build(kit, shellMat) {
    if (!this.count) return [];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nn, 3));
    g.setIndex(this.idx);
    const fill = new THREE.Mesh(g, kit.fillMat(PAPER)), shell = new THREE.Mesh(g, shellMat || kit.shellMat);
    fill.frustumCulled = false; shell.frustumCulled = false; shell.renderOrder = 1; fill.userData.pen = true; shell.userData.pen = true;
    return [shell, fill];
  }
}
