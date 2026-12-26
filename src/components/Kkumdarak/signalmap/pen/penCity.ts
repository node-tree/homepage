// @ts-nocheck
// ═══════════════════════════════════════════════════════════════════════
// penCity.ts — 이소 「마을의 신호」 펜 그림판 조립 (2026-12-26)
//   자리(강 · 길 · 다리 · 이름난 곳 · 작품)는 buyeoGeoSignal.ts 그대로. 그리는 법만 홈 표지의 펜으로 바꾼다.
//   · 집 · 나무 · 산 · 땅은 penThings 로 새로 그린다(집은 무리 지어 70채 안팎, 크기 두 배)
//   · 작품 열한 점 · 이름난 곳 · 다리 · 차 · 배는 지금 모형(models3 BUILDERS)을 그대로 불러
//     1px 모서리 선을 떨리는 펜 획으로 바꾼다(penify). 색은 작품에만 남긴다.
//   3d/buyeoCity.ts 는 고치지 않는다(nodetree.kr/buheung 이 씀).
// ═══════════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { inked, cyl, ico, at, buildTrack, trackAt, resetBoilers } from '../3d/ink3';
import { BUILDERS } from '../3d/models3';
import { Pen, Fill, Blobs, rng, INK, PAPER, W_MAIN, W_THIN, chaikin, resample, dist, norm, sub } from './penLines';
import { house, tree, grass, furrows, longLine, waveMark } from './penThings';

const OLD_INK = 0x1f1e1c, OLD_PAPER = 0xfcfbf9;
const ART_SCALE = 2.6, PLACE_SCALE = 1.5;        // 2판: 작품이 먼저 보이게 1.6 → 2.0
export const YELLOW = 0xf7be2c;               // 이소의 노란 점(홈 · 장의 .ch-dot 과 같은 값)

const offsetLine = (pts, d) => pts.map((p, i) => {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
  return [p[0] - dz / L * d, p[1] + dx / L * d];
});
const distSeg = (px, pz, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2));
  return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
};
const distLine = (px, pz, pts) => { let m = Infinity; for (let i = 1; i < pts.length; i++) m = Math.min(m, distSeg(px, pz, pts[i - 1], pts[i])); return m; };

// 작품 열한 점(3d/buyeoCity.ts 의 표 그대로 — 모형 · 색 · 불 자리)
// 작품의 색(화면의 동그라미도 이 표를 쓴다)
export const SIG_COLORS = {};
// 작품의 자리 [x, z]. 작가 「아이들이 만든게 고루 퍼져있으면 한다」(2026-12-26): 첫 화면의 땅을 열한 몫으로 고르게 나눈 가운데.
// 길 · 강 · 산 · 이름난 곳을 피하고, 입대 정문은 군부대 · 마을의 운동장은 장암초 · 연못 둘은 궁남지 가까이에 둔다.
const ART_AT = {
  'village-circuit': [-78, -14], 'shop-alley': [-22, -26], cherry: [44, -46],
  'star-yard': [-80, 28], karasuno: [-36, 28], 'pond-field': [14, 10], chugunsan: [56, 28],
  'ipdae-gate': [-76, 92], ground: [-22, 96], 'frog-pond': [26, 65], baseball: [48, 98],
};
const SIGNALS_3D = [
  { id: 'ground',          color: 0xfe5000, model: '작품·마을의 운동장', ry: 0,     h: 5.2, anchor: [-5.55, -1.95] },
  { id: 'shop-alley',      color: 0xe2402f, model: '작품·상가 골목',     ry: 0,     h: 4.8 },
  { id: 'star-yard',       color: 0xfe5000, model: '작품·별빛 마당',     ry: 0.15,  h: 4.6 },
  { id: 'chugunsan',       color: 0x3f9b4f, model: '작품·축운산',        ry: -0.03, h: 5.0, anchor: [2.15, -1.45] },
  { id: 'baseball',        color: 0xf5b52e, model: '작품·야구장',        ry: 0.03,  h: 4.6, anchor: [-1.9, -1.7] },
  { id: 'pond-field',      color: 0xe2402f, model: '작품·연못 들판',     ry: -0.25, h: 4.8, anchor: [0.22, 0.42], anchorY: 0.86, pole: false },
  { id: 'frog-pond',       color: 0x2f6fe4, model: '작품·개구리 연못',   ry: 0.1,   h: 6.8, anchor: [3.2, -1.55] },
  { id: 'village-circuit', color: 0xfe5000, model: '작품·마을 회로',     ry: -0.1,  h: 5.0 },
  { id: 'ipdae-gate',      color: 0x3f9b4f, model: '작품·입대 정문',     ry: 0.2,   h: 5.6 },
  { id: 'karasuno',        color: 0xf5b52e, model: '작품·카라스노 고교', ry: -0.15, h: 5.0 },
  { id: 'cherry',          color: 0xe2402f, model: '작품·체리 가게',     ry: 0.28,  h: 5.0, anchor: [-1.6, 1.35] },
];
for (const s of SIGNALS_3D) SIG_COLORS[s.id] = s.color;
// 둘러보는 차례(장암에서 강을 건너 규암 · 읍내를 돌아 다시 장암 앞으로, 가까운 것끼리 이어지게). 목록과 「다음」이 이 차례를 쓴다.
export const TOUR = ['ground', 'ipdae-gate', 'star-yard', 'village-circuit', 'shop-alley', 'cherry', 'chugunsan', 'pond-field', 'karasuno', 'frog-pond', 'baseball'];

// 산(큰 언덕): [가운데 x, z, 반지름 x, z, 높이]
const HILLS = { 부소산: [18, -63.5, 25, 12.5, 15], 금성산: [67, -9.5, 8.5, 8, 9] };
const hillH = (x, z) => {
  let h = 0;
  for (const [cx, cz, rx, rz, H] of Object.values(HILLS)) { const d = ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2; if (d < 1) h = Math.max(h, H * Math.sqrt(1 - d)); }
  return h;
};
// 산 앞면(첫 화면에서 보이는 남동쪽 비탈): 산 이름을 놓을 자리라 덤불 · 풀을 얹지 않는다
const frontFace = (x, z) => Object.values(HILLS).some(([cx, cz, rx, rz]) => { const dx = (x - cx) / rx, dz = (z - cz) / rz, d = Math.hypot(dx, dz); return d > 0.2 && d < 0.92 && Math.abs(Math.atan2(dz, dx) - 1.12) < 0.62; });
const inHill = (x, z, pad = 0) => Object.values(HILLS).some(([cx, cz, rx, rz]) => ((x - cx) / (rx + pad)) ** 2 + ((z - cz) / (rz + pad)) ** 2 < 1);

// 집 무리: [x, z, 채 수, 종류, 지붕 결 둘]
//   종류: farm(농가 맞배 · 모임) · town(읍내 이층 · 평지붕) · mix
const CLUSTERS = [
  [-2, -23, 6, 'town', ['slate', 'panel']], [10, -12, 5, 'town', ['panel', 'grid']], [-13, -4, 3, 'mix', ['tile', 'rows']],
  [33, -30, 4, 'mix', ['tile', 'hatch']], [47, -47, 4, 'farm', ['rows', 'tile']], [62, -24, 3, 'farm', ['ticks', 'tile']],
  [50, 22, 4, 'mix', ['grid', 'panel']], [25, 13, 3, 'town', ['slate', 'panel']], [-27, -24, 4, 'farm', ['wave', 'tile']],
  [-22, 22, 3, 'farm', ['stipple', 'tile']], [30, 58, 3, 'farm', ['hatch', 'rows']], [-10, 56, 4, 'farm', ['tile', 'panel']],
  [56, 62, 3, 'farm', ['ticks', 'stipple']], [-76, -10, 4, 'mix', ['panel', 'tile']], [-83, 28, 4, 'mix', ['grid', 'slate']],
  [-76, -62, 3, 'farm', ['wave', 'rows']], [-90, -92, 2, 'green', ['panel', 'panel']], [-30, -116, 4, 'farm', ['tile', 'hatch']],
  [6, -108, 3, 'farm', ['rows', 'ticks']], [40, -112, 3, 'farm', ['stipple', 'tile']], [62, -82, 3, 'farm', ['hatch', 'panel']],
  [-30, 99, 4, 'farm', ['tile', 'ticks']], [-86, 90, 3, 'farm', ['rows', 'stipple']], [-9, 104, 4, 'farm', ['wave', 'tile']],
  [24, 100, 3, 'green', ['panel', 'panel']], [56, 106, 3, 'farm', ['grid', 'tile']], [-88, 62, 2, 'green', ['panel', 'panel']],
  [-36, 62, 3, 'farm', ['panel', 'rows']],
];

// 땅 이름(손글씨): [글, x, z, 높이, 급(1 = 읍 · 면 · 강, 늘 보임 / 2 = 다가가면)]
export const LAND_NAMES = [
  ['백', -30.5, -57.5, 0, 1], ['마', -47.5, -31, 0, 1], ['강', -57, 24, 0, 1],
  ['부여읍', 14, 4, 0, 1], ['규암면', -84, -28, 0, 1], ['장암면', -12, 90, 0, 1],
  ['부소산', 44, -49, 0, 2], ['금성산', 60, 9, 0, 2], ['궁남지', 14, 46, 0, 2], ['정림사지', 30, -6, 0, 2],
  ['백제교', -70, 2, 0, 2], ['부여대교', -76, 56, 0, 2], ['구드래', -10, -60, 0, 2],
];

export function buildPenCity(scene, kit, GEO, opts = {}) {
  resetBoilers();
  const ticks = [];
  const R = rng(20261226);
  const pen = new Pen(7), fill = new Fill(), blobs = new Blobs();
  const artRoots = [];                              // 색을 남길 모형(작품)
  const put = (name, x, z, ry = 0, scale = 1, y = 0) => {
    const m = BUILDERS[name]();
    m.position.set(x, y, z); m.rotation.y = ry;
    if (scale !== 1) m.scale.setScalar(scale);
    scene.add(m);
    if (m.userData.tick) ticks.push(m.userData.tick);
    return m;
  };
  const Y = 0.02;

  // ── 백마강: 가장 굵은 떨리는 두 둑 ──
  // 2판: 둑 굵기를 한 단계 낮추고, 뾰족하게 접힌 자리(샛강 끝)에서 선을 끊는다. 모든 끝은 끊긴 선 → 점으로 사라진다
  const W_BANK = 1.95;
  const fadeLine = (pts, w, o = {}) => {
    const q = resample(pts, 1.0), f = Math.min(o.fade ?? 9, Math.floor(q.length / 3));
    const body = q.slice(f, q.length - f);
    if (body.length > 2) longLine(pen, body, w, { amp: o.amp ?? 0.12, piece: o.piece || [36, 80] });
    for (const s of [q.slice(0, f + 1).reverse(), q.slice(q.length - f - 1)]) {
      if (s.length < 4) continue;
      const h = Math.ceil(s.length * 0.55);
      pen.dash(s.slice(0, h), w * 0.9, [1.0, 2.2], [0.6, 1.1]);
      pen.dotsAlong(s.slice(h - 1), [0.8, 1.3], w * 0.8);
    }
  };
  for (const raw of GEO.river.banks) {
    const cuts = [0];
    for (let k = 1; k < raw.length - 1; k++) {
      const a1 = Math.atan2(raw[k][1] - raw[k - 1][1], raw[k][0] - raw[k - 1][0]), a2 = Math.atan2(raw[k + 1][1] - raw[k][1], raw[k + 1][0] - raw[k][0]);
      if (Math.abs(((a2 - a1 + Math.PI * 3) % (Math.PI * 2)) - Math.PI) > 1.75) cuts.push(k);
    }
    cuts.push(raw.length - 1);
    for (let c = 1; c < cuts.length; c++) {
      const seg = raw.slice(cuts[c - 1], cuts[c] + 1);
      if (seg.length < 3) continue;
      fadeLine(chaikin(seg.map(([x, z]) => [x, Y, z]), 2), W_BANK);
    }
  }
  const mid = GEO.river.mid, riverTrack = buildTrack(mid);
  // 강 글자 셋(백 · 마 · 강)은 물 한가운데에. 가려지면 강을 따라 옮겨 갈 자리도 함께 둔다
  for (const nm of LAND_NAMES) {
    if (nm[0].length !== 1) continue;
    let bd = 0, bm = Infinity;
    for (let d = 0; d <= riverTrack.total; d += 1) { const q = trackAt(riverTrack, d), m = Math.hypot(q.x - nm[1], q.z - nm[2]); if (m < bm) { bm = m; bd = d; } }
    nm[5] = [0, 9, -9, 18, -18, 27, -27].map(o => { const q = trackAt(riverTrack, Math.max(2, Math.min(riverTrack.total - 2, bd + o))); return [q.x, q.z]; });
    nm[1] = nm[5][0][0]; nm[2] = nm[5][0][1];
  }
  const inRiver = (x, z, pad = 0) => distLine(x, z, mid) < 6.5 + pad || GEO.river.banks.some(b => distLine(x, z, b) < 2 + pad);

  // ── 길: 가는 두 줄. 끝은 끊긴 선에서 점으로 사라진다 ──
  const roads = GEO.roads.map(r => r.pts);
  const nearRoad = (x, z, d) => roads.some(p => distLine(x, z, p) < d);
  const bridgeEnds = GEO.bridges.flatMap(b => [b.a, b.b]);
  roads.forEach((pts, ri) => {
    const endOpen = (p) => !bridgeEnds.some(e => Math.hypot(e[0] - p[0], e[1] - p[1]) < 3.5)
      && !roads.some((q, qi) => qi !== ri && distLine(p[0], p[1], q) < 3.2);
    const fine = resample(pts.map(([x, z]) => [x, Y, z]), 1.0);
    const f0 = endOpen(pts[0]) ? 9 : 0, f1 = endOpen(pts[pts.length - 1]) ? 9 : 0;
    for (const side of [1.3, -1.3]) {
      // 두 줄이 자로 댄 듯 나란하지 않게, 줄마다 따로 느리게 휘청인다(손으로 그은 길)
      const ph = ri * 2.7 + (side > 0 ? 0 : 1.9), sway = (i) => 0.3 * Math.sin(i / 6.1 + ph) + 0.2 * Math.sin(i / 2.7 + ph * 1.7);
      const flat = fine.map(p => [p[0], p[2]]), near = offsetLine(flat, side), far = offsetLine(flat, side + 1);
      const off = near.map(([x, z], i) => { const k = sway(i); return [x + (far[i][0] - x) * k, Y, z + (far[i][1] - z) * k]; });
      const body = off.slice(f0, off.length - f1);
      if (body.length > 2) longLine(pen, body, W_THIN, { amp: 0.12, piece: [16, 40], vary: 0.3 });
      for (const [seg, rev] of [[off.slice(0, f0 + 1), true], [off.slice(off.length - f1 - 1), false]]) {
        if (seg.length < 4) continue;
        const s = rev ? [...seg].reverse() : seg;                 // s[0] = 몸통 쪽, 끝 = 사라지는 쪽
        pen.dash(s.slice(0, 6), W_THIN, [0.9, 1.8], [0.5, 0.9]);
        pen.dotsAlong(s.slice(5), [0.7, 1.2], W_THIN);
      }
    }
  });

  // ── 다리(백제교 · 부여대교): 지금 모형 그대로, 색 전구 줄 없이 ──
  const DECK_TOP = 0.92;
  const buildBridge = ([ax, az], [bx, bz]) => {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    const g = new THREE.Group();
    g.add(at(inked(new THREE.BoxGeometry(3.2, 0.24, L)), 0, 0.8, 0));
    g.add(at(inked(new THREE.BoxGeometry(3.5, 0.1, L + 0.3)), 0, DECK_TOP, 0));
    for (const end of [-1, 1]) { const ramp = inked(new THREE.BoxGeometry(3.2, 0.1, 2.6)); ramp.position.set(0, 0.5, end * (L / 2 + 1.1)); ramp.rotation.x = end * 0.3; g.add(ramp); }
    const nPier = Math.max(2, Math.round(L / 5));
    for (let i = 1; i <= nPier; i++) {
      const pz = -L / 2 + (L / (nPier + 1)) * i;
      g.add(at(inked(new THREE.BoxGeometry(2.6, 0.85, 0.6)), 0, 0.4, pz));
    }
    for (let i = 0; i <= nPier; i++) {
      const a = -L / 2 + (L / (nPier + 1)) * i, b = -L / 2 + (L / (nPier + 1)) * (i + 1);
      for (const sx of [-1.62, 1.62]) {
        const pts = [];
        for (let k = 0; k <= 10; k++) { const u = k / 10; pts.push(new THREE.Vector3(sx, 0.72 - Math.sin(u * Math.PI) * 0.45, a + (b - a) * u)); }
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: OLD_INK })));
      }
    }
    for (const sx of [-1.5, 1.5]) {
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(sx, 1.42, -L / 2), new THREE.Vector3(sx, 1.42, L / 2)]), new THREE.LineBasicMaterial({ color: OLD_INK })));
      const nPost = Math.round(L / 1.5);
      for (let i = 0; i <= nPost; i++)
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(sx, DECK_TOP, -L / 2 + (L / nPost) * i), new THREE.Vector3(sx, 1.42, -L / 2 + (L / nPost) * i)]), new THREE.LineBasicMaterial({ color: OLD_INK })));
    }
    g.position.set((ax + bx) / 2, 0, (az + bz) / 2);
    g.rotation.y = Math.atan2(dx, dz);
    g.scale.set(1.25, 1.5, 1);
    scene.add(g);
    return { cx: (ax + bx) / 2, cz: (az + bz) / 2, ux: dx / L, uz: dz / L, half: L / 2 };
  };
  const bridges = GEO.bridges.map(b => buildBridge(b.a, b.b));
  const RAMP = 2.2;
  const bridgeLift = (x, z) => {
    let lift = 0;
    for (const b of bridges) {
      const rx = x - b.cx, rz = z - b.cz, along = rx * b.ux + rz * b.uz, across = Math.abs(-rx * b.uz + rz * b.ux);
      if (across > 2.6 || Math.abs(along) > b.half + RAMP) continue;
      lift = Math.max(lift, DECK_TOP * 1.5 * Math.min(1, (b.half + RAMP - Math.abs(along)) / RAMP));
    }
    return lift;
  };

  // ── 산: 큰 언덕(굵은 능선 테) + 짧은 풀 빗금 ──
  const hills = new Blobs();
  for (const [name, [cx, cz, rx, rz, H]] of Object.entries(HILLS)) {
    hills.add([cx, 0, cz], [rx, H, rz], { seed: name.length * 13, lump: 0.05, freq: 1.3, ws: 40, hs: 12, half: true });
    const n = Math.round(rx * rz / 40);
    for (let i = 0; i < n; i++) {
      const a = R.u(0, 6.2832), d = Math.sqrt(R()) * 0.86, x = cx + Math.cos(a) * rx * d, z = cz + Math.sin(a) * rz * d;
      if (!frontFace(x, z)) grass(pen, x, z, { y0: hillH(x, z) * 0.99, n: R.i(3, 6), rows: 1, ang: R.u(-0.4, 0.4), h: 1.1, keep: 2 });
    }
  }

  // ── 이름난 곳(알아볼 수 있게 남기는 것) ──
  const PL = GEO.places;
  const spots = [];                                 // 집 · 나무가 피할 자리 [x, z, 반지름]
  const place = (label, mdl, s, ry, offs = [[0, 0]], rad = 8) => {
    const [x, z] = PL[label];
    for (const [ox, oz] of offs) put(mdl, x + ox, z + oz, ry, s * PLACE_SCALE, hillH(x + ox, z + oz) * 0.96);
    spots.push([x, z, rad]);
  };
  {
    const [x, z] = PL['관광·부소산성']; const y0 = hillH(x, z) * 0.97;
    // 누각: 기둥 위의 모임지붕 한 채(벽은 낮은 난간)
    house(pen, fill, x, z, 0.25, { roof: 'hip', lu: 7.2, lv: 5.2, h: 2.4, rise: 2.5, tex: 'tile', dens: 0.6, eave: 0.9, y0, detail: 0 });
    // 성벽: 능선을 따라 도는 두 줄과 짧은 성가퀴 금
    const [cx, cz, rx, rz] = HILLS['부소산'];
    for (const [a0, a1, k] of [[5.0, 6.0, 0.66], [1.95, 2.9, 0.6], [3.6, 4.5, 0.7]]) {
      const pts = [], top = [];
      for (let i = 0; i <= 14; i++) { const a = a0 + (a1 - a0) * i / 14, wx = cx + Math.cos(a) * rx * k, wz = cz + Math.sin(a) * rz * k, wy = hillH(wx, wz) * 0.98; pts.push([wx, wy + 0.05, wz]); top.push([wx, wy + 0.9, wz]); }
      pen.stroke(pts, W_THIN, { amp: 0.04, step: 0.8 }); pen.stroke(top, W_MAIN, { amp: 0.04, step: 0.8 });
      for (let i = 1; i < 14; i += 2) pen.stroke([pts[i], top[i]], W_THIN, { amp: 0.01, over: null });
    }
    spots.push([x, z, 9]);
  }
  place('관광·낙화암', '낙화암·백화정', 1.1, 2.4, [[0, 0]], 7);
  place('관광·정림사지', '정림사지 오층석탑', 1.35, 0, [[0, 0]], 12);
  place('관광·궁남지', '궁남지', 1.15, 0, [[0, 0]], 10);
  place('관광·국립부여박물관', '박물관·현수막', 1.1, 0, [[0, 0]], 9);
  place('장터·부여 오일장', '오일장 천막', 0.95, 0.3, [[0, 0], [4.6, 1.6], [-4.4, 2.2]], 9);
  place('학교·장암초', '학교 본관', 1.05, 0, [[0, 0]], 9);
  put('깃발', PL['학교·장암초'][0] - 4.5, PL['학교·장암초'][1] + 3.6, 0, 1.2);
  { const [x, z] = PL['문화·구드래 나루터 통통배']; const b = put('통통배', x, z, 0.5, 1.4); b.userData.roam = false; spots.push([x, z, 6]); }
  { const [x, z] = GEO.military; put('군부대·차단봉', x, z, 0.2, 1.5 * 1.2); spots.push([x, z, 9]); }

  // ── 작품 열한 점 ──
  const sigPos = {};
  for (const s of SIGNALS_3D) sigPos[s.id] = [...ART_AT[s.id]];
  const arts = {};
  const signals = SIGNALS_3D.map(({ id, color, model, ry, anchor, anchorY, pole }) => {
    const [x, z] = sigPos[id];
    const g = new THREE.Group();
    const art = BUILDERS[model]();
    art.rotation.y = ry || 0;
    arts[id] = art; g.add(art);
    if (art.userData.tick) ticks.push(art.userData.tick);
    let bulb = art.userData.mainLed;
    if (!bulb) {
      const [ax, az] = anchor || [0, 0];
      const ay = anchorY != null ? anchorY : 2.4;
      if (pole !== false) art.add(at(cyl(0.06, 0.06, ay - 0.35, 6), ax, (ay - 0.35) / 2 + 0.3, az));
      bulb = ico(pole === false ? 0.19 : 0.32, { fill: color });
      bulb.position.set(ax, ay, az);
      art.add(bulb);
    }
    g.position.set(x, 0, z); g.scale.setScalar(ART_SCALE);
    scene.add(g); artRoots.push(g);
    // 손으로 그린 동그라미(DOM)는 작품의 불 바로 위에 뜬다 — 어느 작품의 것인지 헷갈리지 않게
    g.updateMatrixWorld(true);
    const bp = bulb.getWorldPosition(new THREE.Vector3());
    const box = new THREE.Box3().setFromObject(art);
    return { id, obj: g, bulb, color, pos: new THREE.Vector3(bp.x, bp.y, bp.z), ground: [x, z], top: box.max.y * ART_SCALE, rad: Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2 * ART_SCALE,   // 구도를 잡을 때 쓰는 넉넉한 값
      h: box.max.y, half: Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2, foot: [[box.min.x, box.min.z], [box.max.x, box.min.z], [box.max.x, box.max.z], [box.min.x, box.max.z]] };   // 판의 높이 · 반지름(월드)
  });
  const nearArt = (x, z, d) => signals.some(s => Math.hypot(s.ground[0] - x, s.ground[1] - z) < d);
  const nearSpot = (x, z, pad = 0) => spots.some(([sx, sz, sr]) => Math.hypot(sx - x, sz - z) < sr + pad);
  // 땅 이름(손글씨) 둘레는 비워 둔다 — 글씨 뒤로 집이 지나가지 않게
  const nearName = (x, z, pad = 0) => LAND_NAMES.some(([t, nx, nz, , rank]) => Math.abs(x - nx) < (rank === 1 ? 4.2 : 3) * t.length + 3 + pad && z - nz > -7.5 - pad && z - nz < 13 + pad * 2);   // 남쪽 집은 화면에서 글씨 위로 솟으므로 더 넓게

  // 2판: 땅 이름이 길 · 강둑 · 작품 · 이름난 곳 위에 놓이지 않게, 가장 가까운 빈 자리로 옮긴다(강 글자 셋은 강 위 그대로)
  {
    const clearAt = (x, z, hw, hh) => {
      if (x - hw < B00[0] + 2 || x + hw > B00[2] - 2 || z - hh < B00[1] + 2 || z + hh > B00[3] - 2) return false;
      for (const sx of [-1, -0.5, 0, 0.5, 1]) for (const sz of [-1, 0, 1]) {
        const px = x + sx * hw, pz = z + sz * hh;
        if (nearRoad(px, pz, 2.2) || inRiver(px, pz, 0.8) || nearArt(px, pz, 12) || nearSpot(px, pz, -1.5) || inHill(px, pz, 2.5)) return false;
      }
      return true;
    };
    const B00 = GEO.bounds;
    for (const nm of LAND_NAMES) {
      const [t, x, z, , rank] = nm;
      if (t.length === 1) continue;
      const hw = (rank === 1 ? 4.6 : 3.2) * t.length / 2 + 1.5, hh = rank === 1 ? 4.5 : 3.2;
      if (clearAt(x, z, hw, hh)) continue;
      let done = false;
      for (let d = 2; d <= 44 && !done; d += 2) for (let k = 0; k < 16 && !done; k++) {
        const a = k / 16 * 6.2832 + d * 0.37, cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d;
        if (clearAt(cx, cz, hw, hh)) { nm[1] = Math.round(cx * 10) / 10; nm[2] = Math.round(cz * 10) / 10; done = true; }
      }
    }
  }

  // ── 집: 무리 지어, 크게. 무리마다 한두 가지 결 ──
  const houses = [], chimneys = [];
  const B0 = GEO.bounds;
  const okHouse = (x, z) => x > B0[0] + 4 && x < B0[2] - 4 && z > B0[1] + 4 && z < B0[3] - 4
    && !inRiver(x, z, 3.5) && !nearRoad(x, z, 6.2) && !inHill(x, z, 3) && !nearArt(x, z, 23) && !nearSpot(x, z, 4) && !nearName(x, z, 2)
    && !houses.some(h => Math.hypot(h[0] - x, h[1] - z) < 8.6);
  for (const [cx, cz, n, kind, texs] of CLUSTERS) {
    const baseRy = R.pick([0, 0.18, -0.2, 0.4, -0.45, Math.PI / 2, Math.PI / 2 + 0.2]);
    let made = 0;
    for (let k = 0; k < n * 14 && made < n; k++) {
      const a = R.u(0, 6.2832), d = k === 0 ? 0 : R.u(8.6, 9.6 + made * 2.4);
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d * 0.8;
      if (!okHouse(x, z)) continue;
      houses.push([x, z]); made++;
      const ry = baseRy + R.u(-0.12, 0.12) + (R() < 0.3 ? Math.PI / 2 : 0);
      const tex = R() < 0.75 ? texs[0] : texs[1];
      let o;
      if (kind === 'green' || (kind === 'farm' && R() < 0.06)) o = { roof: 'round', lu: R.u(8, 12), lv: R.u(3.6, 4.4), rise: R.u(1.7, 2.1) };
      else if (kind === 'town' || (kind === 'mix' && R() < 0.5)) {
        const u = R();
        if (u < 0.4) o = { roof: 'flat', lu: R.u(6, 8.5), lv: R.u(4.6, 5.8), h: R.u(4.8, 5.6), stories: 2, tank: R() < 0.6 };
        else if (u < 0.65) o = { roof: 'flat', lu: R.u(5.6, 7.5), lv: R.u(4.4, 5.4), h: R.u(2.8, 3.2), tank: R() < 0.3 };
        else if (u < 0.85) o = { roof: 'hip', lu: R.u(6.5, 8.5), lv: R.u(5, 6), h: R.u(4.8, 5.4), rise: R.u(1.5, 2), stories: 2, tex };
        else o = { roof: 'gable', lu: R.u(6.5, 8.5), lv: R.u(4.6, 5.4), h: R.u(4.6, 5.2), rise: R.u(1.6, 2), stories: 2, tex };
      } else {
        const u = R();
        if (u < 0.52) o = { roof: 'gable', lu: R.u(6.2, 9), lv: R.u(4.4, 5.6), h: R.u(2.5, 3), rise: R.u(1.7, 2.3), tex };
        else if (u < 0.9) o = { roof: 'hip', lu: R.u(6.4, 9), lv: R.u(4.8, 6), h: R.u(2.5, 3), rise: R.u(1.7, 2.3), tex };
        else o = { roof: 'gable', lu: R.u(4.2, 5.2), lv: R.u(3.4, 4), h: R.u(2.1, 2.4), rise: R.u(1.3, 1.6), tex };
      }
      o.dens = R.u(0.42, 0.62);                    // 2판: 지붕 결을 절반쯤으로
      if (o.roof === 'hip' && R() < 0.6) o.shade = 'left';
      o.chimney = (o.roof === 'gable' || o.roof === 'hip') && R() < 0.3;
      const info = house(pen, fill, x, z, ry, o);
      if (info.chimney) chimneys.push(info.chimney);
    }
  }

  // ── 나무 · 덤불 · 풀 · 이랑 ──
  const trees = [], sway = [];
  const okTree = (x, z, pad = 0) => !frontFace(x, z) && !inRiver(x, z, 1.5) && !nearRoad(x, z, 3.2) && !nearArt(x, z, 15) && !nearSpot(x, z, -1) && !nearName(x, z)
    && !houses.some(h => Math.hypot(h[0] - x, h[1] - z) < 6.2) && !trees.some(t => Math.hypot(t[0] - x, t[1] - z) < 3.6 + pad);
  // 사랑나무(정자나무) — 궁남지 곁, 이름난 나무
  { const [x, z] = PL['관광·사랑나무']; tree(pen, blobs, x - 6, z + 1.5, 8, 'big', 3); trees.push([x - 6, z + 1.5]); }
  let ti = 0;
  for (const [name, x, z] of GEO.fill) {
    if (!name.startsWith('나무')) continue;
    ti++;
    const onHill = inHill(x, z);
    if (!onHill && ti % 5 > 1) continue;            // 평지는 다섯에 둘만
    if (!okTree(x, z, onHill ? 1.5 : 3)) continue;
    const u = R(), kind = u < 0.55 ? 'leaf' : u < 0.72 ? 'tall' : 'bush', s = kind === 'bush' ? R.u(3, 4.4) : kind === 'tall' ? R.u(6.5, 8) : R.u(5, 7);
    trees.push([x, z]);
    if (!onHill && kind === 'leaf' && sway.length < 6 && R() < 0.3) { sway.push([x, z, s, ti]); continue; }
    tree(pen, blobs, x, z, s, kind, ti, hillH(x, z) * 0.97);
    if (kind !== 'bush' && R() < 0.45) { const a = R.u(0, 6.28), bx = x + Math.cos(a) * 3.2, bz = z + Math.sin(a) * 3.2; if (okTree(bx, bz, -1)) { trees.push([bx, bz]); tree(pen, blobs, bx, bz, R.u(2.6, 3.6), 'bush', ti + 500, hillH(bx, bz) * 0.97); } }
  }
  // 산에는 덤불과 나무를 더 얹는다(부소산이 숲으로 읽히게)
  for (const [cx, cz, rx, rz] of Object.values(HILLS)) for (let i = 0; i < Math.round(rx * rz / 11); i++) {
    const a = R.u(0, 6.2832), d = Math.sqrt(R()) * 0.9, x = cx + Math.cos(a) * rx * d, z = cz + Math.sin(a) * rz * d;
    if (!okTree(x, z, 1.2)) continue;
    trees.push([x, z]); tree(pen, blobs, x, z, R() < 0.6 ? R.u(3, 4.4) : R.u(4.6, 6), R() < 0.6 ? 'bush' : 'leaf', 900 + i, hillH(x, z) * 0.97);
  }
  // 논밭: 판자 격자 말고 풀 빗금과 이랑 몇 줄
  let fi = 0;
  for (const [name, x, z] of GEO.fill) {
    const isField = name.startsWith('논') || name.startsWith('밭'), isReed = name === '갈대';
    if (!isField && !isReed) continue;
    fi++;
    if (isReed) { if (fi % 2 === 0) grass(pen, x, z, { n: R.i(4, 7), h: 1.5, rows: 1, keep: 1.6 }); continue; }
    if (fi % 3 !== 0) continue;
    if (inRiver(x, z, 2) || nearRoad(x, z, 2.6) || inHill(x, z, 1) || nearArt(x, z, 19) || nearSpot(x, z, 0) || nearName(x, z) || houses.some(h => Math.hypot(h[0] - x, h[1] - z) < 6.5)) continue;
    if (name.startsWith('밭') && fi % 6 === 0) furrows(pen, x, z, R.pick([0.1, -0.25, 1.2, 0.6]));
    else { const n = R.i(1, 2); for (let k = 0; k < n; k++) grass(pen, x + R.u(-3, 3), z + R.u(-2.2, 2.2), { ang: R.u(-0.3, 0.3) }); }
  }
  // 전봇대: 2판에서 모두 뺌(전선 없이 서 있어 어색했다)

  // ── 살아 움직이는 것 ──
  // 겹물결(∿∿) 몇 개가 강을 따라 천천히 흐른다
  const WAVES = 11;
  for (let i = 0; i < WAVES; i++) {
    const wp = new Pen(300 + i); waveMark(wp);
    const m = wp.build(kit.lineMat(INK)); scene.add(m);
    const off = (i + R.u(-0.25, 0.25)) * riverTrack.total / WAVES, side = R.u(-2.4, 2.4);
    const set = (t) => { const p = trackAt(riverTrack, off - t / 2600); m.position.set(p.x - Math.sin(p.ang) * side, 0, p.z - Math.cos(p.ang) * side); m.rotation.y = p.ang; };
    set(0); ticks.push(set);
  }
  // 조금 흔들리는 나무 몇 그루
  sway.forEach(([x, z, s, seed], i) => {
    const tp = new Pen(700 + seed), tb = new Blobs();
    tree(tp, tb, 0, 0, s, 'leaf', seed);
    const g = new THREE.Group(); g.position.set(x, 0, z);
    for (const m of tb.build(kit)) g.add(m);
    g.add(tp.build(kit.lineMat(INK)));
    scene.add(g);
    ticks.push(t => { g.rotation.z = Math.sin(t / 2300 + i * 1.7) * 0.022; g.rotation.x = Math.sin(t / 3100 + i) * 0.014; });
  });
  // 굴뚝 연기: 작은 덩이 셋이 오르며 커졌다 사라진다
  chimneys.slice(0, 3).forEach((c, ci) => {
    for (let k = 0; k < 3; k++) {
      const sb = new Blobs(); sb.add([0, 0, 0], [0.42, 0.36, 0.42], { seed: 40 + ci * 3 + k, lump: 0.3, ws: 10, hs: 6 });
      const g = new THREE.Group(); for (const m of sb.build(kit)) g.add(m);
      scene.add(g);
      const set = (t) => { const u = ((t / 5200 + k / 3 + ci * 0.21) % 1 + 1) % 1; g.position.set(c[0] + u * 0.9 + Math.sin(u * 5 + k) * 0.2, c[1] + 0.2 + u * 3.4, c[2]); g.scale.setScalar(0.35 + u * 1.25); g.visible = u < 0.9; };
      set(0); ticks.push(set);
    }
  });
  // 차 두세 대 · 배 · 새
  const vehicle = (name, track, period, phase = 0, lane = 0, scale = 1.5) => {
    const v = BUILDERS[name]();
    v.userData.roam = false; v.scale.setScalar(scale);
    scene.add(v);
    if (v.userData.tick) ticks.push(v.userData.tick);
    const set = (t) => {
      const u = Math.abs((((t + phase) % (period * 2)) / period) - 1);
      const p = trackAt(track, u * track.total);
      const lx = p.x + Math.sin(p.ang) * lane, lz = p.z + Math.cos(p.ang) * lane;
      v.position.set(lx, bridgeLift(lx, lz), lz);
      v.rotation.y = p.ang + (((t + phase) % (period * 2)) > period ? Math.PI : 0);
    };
    set(0); ticks.push(set);
  };
  const T = (nm) => buildTrack(GEO.tracks[nm]);
  vehicle('차·주행', T('계백로'), 60000, 21000, 0.7);
  vehicle('버스', T('사비로'), 38000, 4000, -0.7);
  vehicle('경운기', T('장암길'), 76000, 9000, 0.7);
  // 배는 부여대교 아래 넓은 강으로만 다닌다(위쪽 강에는 백 · 마 · 강 글자가 있어 지나갈 때 겹친다)
  {
    const br = GEO.bridges[1], bx = (br.a[0] + br.b[0]) / 2, bz = (br.a[1] + br.b[1]) / 2; let d0 = 0, bm = Infinity;
    for (let d = 0; d <= riverTrack.total; d += 1) { const q = trackAt(riverTrack, d), m = Math.hypot(q.x - bx, q.z - bz); if (m < bm) { bm = m; d0 = d; } }
    const pts = []; for (let d = d0 + 26; d <= riverTrack.total - 16; d += 4) { const q = trackAt(riverTrack, d); pts.push([q.x, q.z]); }
    vehicle('통통배', buildTrack(pts), 90000, 52000, 0, 1.6);
  }
  [[0.2, 0.7], [0.45, 2.1], [0.66, 4.0]].forEach(([u, ry]) => { const p = trackAt(riverTrack, riverTrack.total * u); put('새·날갯짓', p.x + 5, p.z, ry, 1.5, 0); });

  // ── 지금 모형의 1px 선을 펜 획으로 바꾸고 한 덩이로 묶는다 ──
  const keep = new Set();
  for (const s of signals) s.bulb.traverse(o => { if (o.isMesh) keep.add(o); });
  const artSet = new Set();
  for (const g of artRoots) g.traverse(o => artSet.add(o));
  const info = penify(scene, kit, ticks, keep, artSet, pen, fill);

  // 고정된 것 한 덩이씩
  const fm = fill.build(kit.fillMat(PAPER)); if (fm) scene.add(fm);
  for (const m of hills.build(kit, kit.shellBold)) scene.add(m);
  for (const m of blobs.build(kit)) scene.add(m);
  const pm = pen.build(kit.lineMat(INK)); if (pm) scene.add(pm);

  // ── 노란 점이 따라갈 길: 길 그물에서 가장 짧은 길 ──
  const graph = roadGraph(GEO, bridgeLift);
  const pathBetween = (a, b) => {
    const A = signals.find(s => s.id === a), Bq = signals.find(s => s.id === b);
    if (!A || !Bq) return [];
    return [[A.ground[0], 0.4, A.ground[1]], ...graph.path(A.ground, Bq.ground), [Bq.ground[0], 0.4, Bq.ground[1]]];
  };

  const stats = { houses: houses.length, trees: trees.length, segs: pen.n, tris: fill.v.length / 9, blobs: blobs.count, ...info };
  if (typeof window !== 'undefined' && /[?&]s3ddebug/.test(window.location.search)) window.__pen = { stats, signals, sigPos, arts, houses };
  // 땅 이름이 피할 것들: [x, 바닥 높이, z, 키, 반지름]
  const obstacles = [
    ...houses.map(([x, z]) => [x, 0, z, 7.6, 4.6]),
    ...trees.map(([x, z]) => [x, hillH(x, z) * 0.97, z, 5, 2.3]),
    ...spots.map(([x, z, r]) => [x, hillH(x, z) * 0.96, z, 5, r * 0.55]),
    ...GEO.bridges.map(b => [(b.a[0] + b.b[0]) / 2, 0, (b.a[1] + b.b[1]) / 2, 3, Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]) * 0.45]),
  ];
  // 강 물길 위의 점: 읍 · 면 · 이름난 곳의 이름은 물 위에 놓지 않는다(강 글자만 물 위)
  const waterPts = [];
  for (let d = 0; d <= riverTrack.total; d += 7) { const q = trackAt(riverTrack, d); waterPts.push([q.x, q.z]); }
  // 길 · 둑 선 위의 점(5단위마다): 이름이 선 위에 걸터앉지 않게 되도록 피한다
  const linePts = [];
  for (const pts of [...roads, ...GEO.river.banks]) for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
    for (let k = 0; k < n; k++) linePts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  // 이름이 곁에 붙어야 하는 것: [x, z, 반지름, 높이]. 이름이 떨어지면 옆에 있는 다른 것의 이름으로 읽힌다(정림사지 ↔ 궁남지)
  const mids = GEO.bridges.map(b => [(b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2, 9.5, 2.4]);
  const things = {
    정림사지: [...PL['관광·정림사지'], 4.2, 10], 궁남지: [...PL['관광·궁남지'], 6.4, 2.6],
    구드래: [...PL['문화·구드래 나루터 통통배'], 3.6, 3], 백제교: mids[0], 부여대교: mids[1],
  };
  return { ticks, signals, riverTrack, pathBetween, stats, hillH, obstacles, linePts, waterPts, hills: HILLS, things };
}

// ═══════════════════════════════════════════════════════════════════════
// penify — 씬 안의 기존 모형(흰 면 Mesh + 1px Line)을 펜 그림으로 바꾼다
//   · ticks 를 여러 t 로 돌려 보아 움직이는 마디(Group)를 찾는다(ink3.mergeStatics 와 같은 실측 판정)
//   · 안 움직이는 것은 고정 펜 · 고정 면에 굽고, 움직이는 것은 「가장 가까운 움직이는 마디」마다 한 덩이로 묶는다
//   · 선: 이어지는 토막을 한 획으로 잇고(둥근 테), 모서리에서 끊어 떨림과 넘침을 준다
//   · 색: 작품(artSet) 밖의 면은 종이색 · 먹으로만
// ═══════════════════════════════════════════════════════════════════════
const PROBE_T = [0, 137, 411, 900, 1733, 2600, 3700, 5300, 7900, 11300, 15100, 21000, 33000];
function penify(scene, kit, ticks, keep, artSet, staticPen, staticFill) {
  scene.updateMatrixWorld(true);
  const nodes = [], leaves = [];
  scene.traverse(o => { if (o === scene) return; nodes.push(o); if ((o.isMesh || o.isLine) && !o.isPoints && !o.userData.pen && o.geometry && o.geometry.attributes.position) leaves.push(o); });
  const snap = nodes.map(o => [o, o.position.clone(), o.quaternion.clone(), o.scale.clone(), o.visible]);
  const mats = new Map();
  for (const o of leaves) if (o.material && o.material.color && !mats.has(o.material)) mats.set(o.material, o.material.color.getHex());
  const sigN = () => nodes.map(o => [o.position.x, o.position.y, o.position.z, o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w, o.scale.x, o.scale.y, o.scale.z, o.visible ? 1 : 0]);
  const sigC = () => leaves.map(o => (o.material && o.material.color ? o.material.color.getHex() : 0));
  const n0 = sigN(), c0 = sigC();
  const moves = new Set(), colorDyn = new Set();
  for (const t of PROBE_T) {
    for (const fn of ticks) { try { fn(t); } catch (e) { /* 보수적으로 무시 */ } }
    const n1 = sigN(), c1 = sigC();
    for (let i = 0; i < nodes.length; i++) { const a = n0[i], b = n1[i]; for (let k = 0; k < 11; k++) if (Math.abs(a[k] - b[k]) > 1e-5) { moves.add(nodes[i]); break; } }
    for (let i = 0; i < leaves.length; i++) if (c0[i] !== c1[i]) colorDyn.add(leaves[i]);
  }
  for (const [o, p, q, s, v] of snap) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); o.visible = v; }
  for (const [m, hex] of mats) m.color.setHex(hex);
  scene.updateMatrixWorld(true);

  const mover = (o) => { let p = o; while (p && p !== scene) { if (moves.has(p)) return p; p = p.parent; } return null; };
  const mono = (hex) => { if (hex === OLD_PAPER || hex === PAPER) return PAPER; const c = new THREE.Color(hex); return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) < 0.32 ? INK : PAPER; };
  const lineColor = (hex, art) => (hex === OLD_INK ? INK : hex === OLD_PAPER ? PAPER : art ? hex : INK);
  const groups = new Map();                          // 움직이는 마디 → { fills: Map(색 → Fill), lines: Map(색 → 토막[]) }
  const bucket = (M) => { let g = groups.get(M); if (!g) groups.set(M, g = { fills: new Map(), lines: new Map() }); return g; };
  const inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), v = new THREE.Vector3();
  const hideMat = new THREE.LineBasicMaterial({ visible: false });
  let nLine = 0, nMesh = 0, nKeep = 0;
  for (const o of leaves) {
    const art = artSet.has(o), M = mover(o), mat = o.material;
    if (!mat || Array.isArray(mat)) continue;
    if (o.isMesh) {
      if (keep.has(o) || colorDyn.has(o) || M === o || !mat.isMeshBasicMaterial || mat.map || mat.transparent || mat.opacity < 1) { nKeep++; continue; }
      // 색은 작품에만: 작품 밖의 면은 종이색 · 먹으로(재료는 건드리지 않는다 — ink3 의 재료는 부흥여지도와 함께 쓴다)
      const hex = mat.color.getHex();
      const col = hex === OLD_PAPER ? PAPER : hex === OLD_INK ? INK : art ? hex : mono(hex);
      let F;
      if (!M && col === PAPER) F = staticFill;
      else { const g = bucket(M); F = g.fills.get(col); if (!F) g.fills.set(col, F = new Fill()); }
      rel.copy(o.matrixWorld); if (M) rel.premultiply(inv.copy(M.matrixWorld).invert());
      const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(rel); F.v.push(v.x, v.y, v.z); }
      o.visible = false; nMesh++;
    } else {
      if (mat.isLineDashedMaterial || mat.visible === false) { nKeep++; continue; }
      const col = lineColor(mat.color.getHex(), art);
      const self = M === o;                          // 선 자체가 움직이면 그 선 아래에 펜을 단다
      const g = bucket(self ? o : M), key = col;
      let segs = g.lines.get(key); if (!segs) g.lines.set(key, segs = []);
      if (self) rel.identity(); else { rel.copy(o.matrixWorld); if (M) rel.premultiply(inv.copy(M.matrixWorld).invert()); }
      const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count;
      const P = (i) => { v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(rel); return [v.x, v.y, v.z]; };
      if (o.isLineSegments) for (let i = 0; i + 1 < n; i += 2) segs.push([P(i), P(i + 1)]);
      else { const cnt = o.isLineLoop ? n : n - 1; for (let i = 0; i < cnt; i++) segs.push([P(i), P((i + 1) % n)]); }
      if (self) o.material = hideMat; else o.visible = false;
      nLine++;
    }
  }
  let dynGroups = 0;
  const sc = new THREE.Vector3();
  for (const [M, g] of groups) {
    let unit = 1;
    if (M) { M.matrixWorld.decompose(v, new THREE.Quaternion(), sc); unit = 1 / Math.max(1e-4, (Math.abs(sc.x) + Math.abs(sc.y) + Math.abs(sc.z)) / 3); dynGroups++; }
    const parent = M || scene;
    for (const [col, F] of g.fills) { const m = F.build(kit.fillMat(col)); if (m) parent.add(m); }
    for (const [col, segs] of g.lines) {
      const P = (!M && col === INK) ? staticPen : new Pen(91 + segs.length, unit);
      strokesFromSegs(P, segs, unit);
      if (P !== staticPen) { const m = P.build(kit.lineMat(col)); if (m) parent.add(m); }
    }
  }
  return { penified: nLine, merged: nMesh, kept: nKeep, dynGroups };
}

// 토막들을 이어 획으로: 꺾임이 50° 안쪽이면 한 획으로 잇는다(둥근 테), 모서리에서는 끊는다
function strokesFromSegs(pen, segs, unit) {
  const q = 1e-3 * unit, key = (p) => Math.round(p[0] / q) + ',' + Math.round(p[1] / q) + ',' + Math.round(p[2] / q);
  const adj = new Map();
  segs.forEach((s, i) => { for (const e of [0, 1]) { const k = key(s[e]); let a = adj.get(k); if (!a) adj.set(k, a = []); a.push([i, e]); } });
  const used = new Uint8Array(segs.length), COS = Math.cos(50 * Math.PI / 180);
  const next = (p, dir) => {
    let best = null, bc = COS;
    for (const [i, e] of adj.get(key(p)) || []) {
      if (used[i]) continue;
      const a = segs[i][e], b = segs[i][1 - e], d = norm(sub(b, a)), c = d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2];
      if (c > bc) { bc = c; best = [i, b]; }
    }
    return best;
  };
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const pts = [segs[i][0], segs[i][1]];
    if (dist(pts[0], pts[1]) < 1e-7) continue;
    for (;;) { const n = pts.length, nx = next(pts[n - 1], norm(sub(pts[n - 1], pts[n - 2]))); if (!nx) break; used[nx[0]] = 1; pts.push(nx[1]); }
    for (;;) { const nx = next(pts[0], norm(sub(pts[0], pts[1]))); if (!nx) break; used[nx[0]] = 1; pts.unshift(nx[1]); }
    let L = 0; for (let k = 1; k < pts.length; k++) L += dist(pts[k - 1], pts[k]);
    const Lw = L / unit, closed = pts.length > 3 && dist(pts[0], pts[pts.length - 1]) < q * 2;
    const w = Lw < 0.9 ? 1.0 : Lw < 2.2 ? 1.2 : W_MAIN * 0.95;
    let p = closed ? pts.slice(0, -1) : pts;
    if (p.length > 2) p = chaikin(p, 1, closed);
    pen.stroke(p, w, { amp: 0.035, step: 0.6, over: [-0.03, 0.09], closed });
  }
}

// 길 그물(노란 점이 가는 길)
function roadGraph(GEO, lift) {
  const N = [], E = [];
  const addNode = (x, z) => { N.push([x, z]); E.push([]); return N.length - 1; };
  const link = (a, b) => { const d = Math.hypot(N[a][0] - N[b][0], N[a][1] - N[b][1]); E[a].push([b, d]); E[b].push([a, d]); };
  const ends = [];
  for (const r of GEO.roads) {
    const pts = resample(r.pts.map(([x, z]) => [x, 0, z]), 3.5); let prev = -1; const ids = [];
    for (const p of pts) { const i = addNode(p[0], p[2]); if (prev >= 0) link(prev, i); prev = i; ids.push(i); }
    ends.push(ids);
  }
  // 갈림목: 다른 길의 마디가 3.6 안에 있으면 잇는다. 다리: 양 끝 마디를 잇는다
  for (let a = 0; a < ends.length; a++) for (let b = a + 1; b < ends.length; b++) for (const i of ends[a]) for (const j of ends[b]) if (Math.hypot(N[i][0] - N[j][0], N[i][1] - N[j][1]) < 3.6) link(i, j);
  const nearest = (p) => { let bi = 0, bd = Infinity; for (let i = 0; i < N.length; i++) { const d = Math.hypot(N[i][0] - p[0], N[i][1] - p[1]); if (d < bd) { bd = d; bi = i; } } return bi; };
  for (const b of GEO.bridges) link(nearest(b.a), nearest(b.b));
  const path = (a, b) => {
    const s = nearest(a), t = nearest(b), D = new Float64Array(N.length).fill(Infinity), prev = new Int32Array(N.length).fill(-1), done = new Uint8Array(N.length);
    D[s] = 0;
    for (;;) {
      let u = -1, bd = Infinity; for (let i = 0; i < N.length; i++) if (!done[i] && D[i] < bd) { bd = D[i]; u = i; }
      if (u < 0 || u === t) break; done[u] = 1;
      for (const [w, d] of E[u]) if (D[u] + d < D[w]) { D[w] = D[u] + d; prev[w] = u; }
    }
    if (!isFinite(D[t])) return [];
    const out = []; for (let u = t; u >= 0; u = prev[u]) out.push([N[u][0], 0.4 + lift(N[u][0], N[u][1]), N[u][1]]);
    return out.reverse();
  };
  return { path };
}
