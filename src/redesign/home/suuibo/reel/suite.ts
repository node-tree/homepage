// 수의보 첫 화면 「릴스 · 전체본 모습」 — 다섯 편 한 바퀴(830초)를 컷표대로 그린다.
// 숏마다 화면에 드는 글자의 알만 만들어 GPU에 올리고(알은 브라우저가 만듦), 다음 컷에 쓸 숏은 직전 숏 동안 조금씩 준비한다.
// 처음 들어왔을 때는 지금 숏부터 준비하고, 준비가 끝난 때의 시계로 숏 · 빛 상태를 다시 고른다(지난 컷이 뒤늦게 뜨지 않음).
import { locate, SUUIBO_PIECES } from '../clock';
import { createPiece, DOT, FPS, LANE_U, XN_OVER_U } from './engine';
import type { ArcDots, Piece } from './engine';
import type { ReelCut, ReelPieceData } from './data';
import { createReelGL } from './gl';
import type { BandDraw, DotBatch, RingDraw } from './gl';
import { cardLay, layout, stageOf } from './layout';
import type { BandLay, RingLay, ShotLay, Stage } from './layout';

const FADE_OUT = 0.5, CARD_IN = 8;
const REDUCED: ReelCut = { t: 0, f: 0, shot: 'full', pose: '원형본' };
const FULL: ReelCut = { t: 0, f: 0, shot: 'full' };      // 숏 준비가 거듭 실패하면 그 숏 대신 그리는 전경
const NEXT_FIRST = { phone: 2.0, desk: 0.6 }, FAIL_MAX = 2, CHUNK = 60000;      // 다음 숏 먼저 기준(휴대폰은 준비가 느려 2초 · 데스크톱은 첫 숏 준비 약 0.8초라 0.6초) · 같은 숏 준비 실패 한도 · GPU에 한 토막에 올리는 알 수

interface ArcPart { d: ArcDots; batch: DotBatch; keys: Float64Array; list: number[] }
interface RingPart { rl: RingLay; ev: Int32Array; first: Int32Array; batch: DotBatch; keys: Float64Array; arc: ArcPart }
interface BandPart { bl: BandLay; ev: Int32Array; first: Int32Array; ns: Float64Array; batch: DotBatch; keys: Float64Array; arc: ArcPart; nvis: number }
interface Shot { key: string; pi: number; k: number; t0: number; t1: number; lay: ShotLay; rings: RingPart[]; band: BandPart | null; ready: boolean; dots: number; owned: DotBatch[] }      // owned = 이 숏이 만든 GPU 묶음 전부(만들자마자 적는다 — 준비를 그만둘 때도 빠짐없이 지움)
interface Job { key: string; pi: number; k: number; whole: boolean; run: Generator<void, void, void> }

export interface ReelInfo { fatal: boolean; ready: boolean; piece: number; shot: string; k: number; f0: number; card: number; fade: number; late: boolean; busy: boolean; dots: number; stage: Stage; cardBox: ReturnType<typeof cardLay> }

/** 캔버스에 WebGL2로 그리는 수의보 다섯 편. WebGL2를 못 쓰면 null(부르는 쪽이 canvas 2D 판으로 돌린다). */
export function createReelSuite(canvas: HTMLCanvasElement) {
  const G = createReelGL(canvas); if (!G) return null;
  const NP = SUUIBO_PIECES.length, pieces: (Piece | null)[] = SUUIBO_PIECES.map(() => null), shots = new Map<string, Shot>();
  let stage: Stage | null = null, stageKey = '', reduced = false, job: Job | null = null, shown: Shot | null = null, nk: number[][] = [], lastPi = -1, okSize = true, partial: Shot | null = null, lateKey = '';
  const stats = { prepMs: 0, prepMax: 0, lateCuts: 0, stateMs: 0, prepFails: 0 };
  const fails = new Map<string, number>(); let fatal = false;      // 숏(편:컷)마다 준비 실패 횟수 · 전경마저 실패하면 fatal(부르는 쪽이 2D 판으로)

  function add(i: number, pd: ReelPieceData) {
    if (Math.abs(pd.doc.T - SUUIBO_PIECES[i].T) > 1e-6) console.warn('suuibo reel: 편 길이가 시계와 다름', pd.doc.key, pd.doc.T);
    pieces[i] = createPiece(pd.doc, pd.atlas);
  }
  const has = (i: number) => !!pieces[i];
  /** 안 쓰는 편을 놓는다(그림 묶음 · 알 · 그 편의 숏). */
  function remove(i: number) {
    if (!pieces[i]) return;
    if (job && job.pi === i) dropJob();
    Array.from(shots.values()).forEach(s => { if (s.pi === i) freeShot(s); });
    reach.delete(pieces[i]!); pieces[i] = null; if (lastPi === i) lastPi = -1;
    Array.from(fails.keys()).forEach(k => { if (k.startsWith(`${i}:`)) fails.delete(k); });
  }
  function resize(w: number, h: number, dpr: number, dataTop?: number) {
    fails.clear(); stage = stageOf(w, h, dpr, dataTop); stageKey = `${w}:${h}:${dpr}:${Math.round(dataTop ?? 0)}`; okSize = G!.resize(stage.cw, stage.ch);
    return okSize;
  }
  const cutsOf = (P: Piece): ReelCut[] => (reduced ? [REDUCED] : P.doc.cuts);
  function cutAt(P: Piece, c: number) { const cs = cutsOf(P), f = Math.floor(c * FPS + 1e-6); let k = 0; for (let j = 0; j < cs.length; j++) if (cs[j].f <= f) k = j; return k; }
  const shotKey = (pi: number, k: number) => `${pi}:${k}:${stageKey}:${reduced ? 1 : 0}`;

  // 글자가 닿는 가장 먼 거리(mm) — 알을 만들기 전에 그림 조각 상자로 잰다(화면에 드는 글자 고르기용, 넉넉하게).
  const reach = new WeakMap<Piece, Float32Array>();      // 약한 참조: 편을 놓으면 함께 사라진다
  function reachOf(P: Piece) {
    let r = reach.get(P); if (r) return r;
    r = new Float32Array(P.NE); const D = P.doc;
    D.notes.forEach((n, i) => {
      if (n.ln) { r![i] = Math.hypot(n.ln[0], n.ln[1]) + n.ln[2]; return; }
      const x0 = n.o ? n.o[0] : -10, y0 = n.o ? n.o[1] : -10; let far = 0;
      for (const [ri, sx, sy] of n.s ?? []) { const [, , rw, rh] = D.rects[ri]; for (const x of [sx, sx + rw]) for (const y of [sy, sy + rh]) far = Math.max(far, Math.hypot(x / D.ppu + x0, y / D.ppu + y0)); }
      r![i] = far * (n.mpu ?? D.mpu);
    });
    reach.set(P, r); return r;
  }

  // 그 숏 동안 한 번이라도 화면(판 창)에 드는 글자. 창이 없는 숏(전경)은 그 고리 전부.
  function ringEvents(P: Piece, rl: RingLay, t0: number, t1: number, pose: boolean) {
    const out: number[] = [], N = P.notes, R = reachOf(P);
    if (!rl.win) { for (let i = 0; i < P.NE; i++) if (N[i].i === rl.inst) out.push(i); return out; }
    const [x0, y0, x1, y1] = rl.win, steps = Math.max(1, Math.ceil((t1 - t0) / 0.4)), cs: number[] = [], sn: number[] = [];
    for (let k = 0; k <= steps; k++) { const ph = pose ? 0 : (180 - P.angleAt(rl.inst, t0 + (t1 - t0) * k / steps)) * Math.PI / 180; cs.push(Math.cos(ph)); sn.push(Math.sin(ph)); }
    for (let i = 0; i < P.NE; i++) {
      if (N[i].i !== rl.inst) continue; const q = N[i].q, er = rl.s * R[i] + 40;
      for (let k = 0; k <= steps; k++) {
        const ex = rl.cx + rl.s * (cs[k] * q[0] - sn[k] * q[1]), ey = rl.cy + rl.s * (sn[k] * q[0] + cs[k] * q[1]);
        if (ex > x0 - er && ex < x1 + er && ey > y0 - er && ey < y1 + er) { out.push(i); break; }
      }
    }
    return out;
  }
  // 띠에 나오는 글자(소리 차례대로). 띠 숏은 그 숏 동안 띠를 지나는 것만, 전경 아래 띠는 전부.
  function bandEvents(P: Piece, bl: BandLay, t0: number, t1: number) {
    const idx: number[] = []; for (let i = 0; i < P.NE; i++) if (P.notes[i].bd) idx.push(i);
    idx.sort((a, b) => P.eN[a] - P.eN[b] || a - b);
    const nvis = (bl.xn - bl.fx) / bl.cell + 2;
    if (bl.swap) return { idx, nvis };
    const lo = P.countAt(t0) - nvis - 1, hi = P.countAt(t1) + 1;
    return { idx: idx.filter(i => P.eN[i] >= lo && P.eN[i] <= hi), nvis };
  }

  function arcPart(P: Piece, m: number, band: boolean, inst: number, mk: (pos: Float32Array, nn: Float32Array | null, lazy?: boolean) => DotBatch): ArcPart {
    const d = P.arcs(m), list: number[] = [];
    P.doc.arcs.forEach((a, j) => { if (inst < 0 || a[0] === inst) list.push(j); });
    return { d, batch: band ? mk(d.bpos, d.bc) : mk(d.q, null), keys: new Float64Array(2 * P.doc.arcs.length).fill(NaN), list };
  }

  /** 숏 하나를 준비하는 일(조금씩 나눠 돈다). yield 사이가 한 토막. */
  function* build(pi: number, k: number, key: string, whole: ReelCut | null = null): Generator<void, void, void> {      // whole = 컷표 대신 편 전체를 이 숏 하나로(실패했을 때의 전경)
    const P = pieces[pi]!, st = stage!, cs = cutsOf(P), cut = whole ?? cs[k], t0 = whole ? 0 : cut.f / FPS, t1 = !whole && k + 1 < cs.length ? cs[k + 1].f / FPS : P.T;
    if (P.doc.measureExt) { for (let i = 0; i < P.NE; i++) { P.dots(1, i); yield; } P.measureExt(); }      // 서곡: 고리 바깥 반지름을 실제 알로
    const lay = layout(P, st, cut, t0, t1), shot: Shot = { key, pi, k, t0, t1, lay, rings: [], band: null, ready: false, dots: 0, owned: [] };
    partial = shot;
    const mk = (pos: Float32Array, nn: Float32Array | null, lazy = false) => { const b = G!.batch(pos, nn, lazy); shot.owned.push(b); return b; };
    const plans = lay.rings.map(rl => ({ rl, ev: ringEvents(P, rl, t0, t1, lay.pose) })), bplan = lay.band ? bandEvents(P, lay.band, t0, t1) : null;
    for (const p of plans) for (const i of p.ev) { if (!P.hasDots(p.rl.m, i)) { P.dots(p.rl.m, i); yield; } }
    if (bplan) for (const i of bplan.idx) { if (!P.hasDots(lay.band!.m, i)) { P.dots(lay.band!.m, i); yield; } }
    // 알 자리를 한 묶음으로 모아 GPU에 올린다. 모으기 · 올리기 모두 토막으로 나눈다(느린 기기에서 한 토막이 프레임을 밀지 않게).
    function* pack(m: number, ev: number[], band: boolean): Generator<void, { first: Int32Array; batch: DotBatch; n: number }, void> {
      const first = new Int32Array(ev.length + 1); ev.forEach((i, j) => { first[j + 1] = first[j] + P.dots(m, i).n; });
      const n = first[ev.length], pos = new Float32Array(2 * n), nn = band ? new Float32Array(n) : null; yield;
      for (let j = 0, since = 0; j < ev.length; j++) {
        const i = ev[j], d = P.dots(m, i);
        if (band) { pos.set(d.band!, 2 * first[j]); nn!.fill(P.eN[i], first[j], first[j + 1]); const lane = P.notes[i].i === 1 ? LANE_U : 0; if (lane) for (let p = first[j]; p < first[j + 1]; p++) pos[2 * p + 1] += lane; }
        else pos.set(d.q, 2 * first[j]);
        since += d.n; if (since >= CHUNK) { since = 0; yield; }
      }
      const batch = mk(pos, nn, true); yield;
      for (let lo = 0; lo < n; lo += CHUNK) { batch.fill(lo, Math.min(n, lo + CHUNK)); yield; }
      return { first, batch, n };
    }
    for (const p of plans) {
      const { first, batch, n } = yield* pack(p.rl.m, p.ev, false);
      shot.rings.push({ rl: p.rl, ev: Int32Array.from(p.ev), first, batch, keys: new Float64Array(3 * p.ev.length).fill(NaN), arc: arcPart(P, p.rl.m, false, p.rl.inst, mk) }); shot.dots += n; yield;
    }
    if (bplan) {
      const { first, batch, n } = yield* pack(lay.band!.m, bplan.idx, true);
      shot.band = { bl: lay.band!, ev: Int32Array.from(bplan.idx), first, ns: Float64Array.from(bplan.idx.map(i => P.eN[i])), batch, keys: new Float64Array(3 * bplan.idx.length).fill(NaN), arc: arcPart(P, lay.band!.m, true, -1, mk), nvis: bplan.nvis };
      shot.dots += n; yield;
    }
    // 첫 프레임에 몰리지 않게 숏 시작 때의 상태를 미리 셈해 올려 둔다(조금씩).
    const tw = t0, cnt = P.countAt(tw);
    for (const r of shot.rings) {
      const gain: [number, number] | null = r.rl.dh > r.rl.ds ? [r.rl.ds, r.rl.dh] : null;
      for (let j = 0; j < r.ev.length; j++) { P.stateKey(r.ev[j], tw, cnt, r.keys, 3 * j); P.state(P.dots(r.rl.m, r.ev[j]), r.ev[j], tw, cnt, false, gain, r.batch.state, 2 * r.first[j]); if (j % 24 === 23) yield; }
      for (let lo = 0; lo < r.batch.n; lo += CHUNK) { r.batch.upload(lo, Math.min(r.batch.n, lo + CHUNK)); yield; }
    }
    // 호(시김새 줄)도 같은 까닭으로 미리 셈해 올린다.
    const arcsOf: [ArcPart, boolean][] = shot.rings.map(r => [r.arc, false] as [ArcPart, boolean]); if (shot.band) arcsOf.push([shot.band.arc, true]);
    for (const [a, isBand] of arcsOf) {
      let since = 0;
      for (const j of a.list) { if (P.arcKey(j, tw, cnt, a.keys, 2 * j)) P.arcState(a.d, j, tw, cnt, isBand, a.batch.state); if (++since % 16 === 0) yield; }
      for (let lo = 0; lo < a.batch.n; lo += CHUNK) { a.batch.upload(lo, Math.min(a.batch.n, lo + CHUNK)); yield; }
    }
    shots.set(key, shot); shot.ready = true; partial = null;
  }
  // 준비하다 만 숏: 이미 올린 GPU 버퍼를 풀고 일을 지운다.
  function dropJob() { if (partial) { const s = partial; partial = null; freeShot(s); } job = null; }

  function freeShot(s: Shot) { s.owned.forEach(b => b.free()); s.owned.length = 0; shots.delete(s.key); if (shown === s) shown = null; }
  /** 준비 일을 ms만큼 돈다. 남은 일이 있으면 true. */
  function work(ms: number) {
    if (!job) return false;
    const t0 = performance.now(), end = t0 + ms; let done = false;
    try { while (performance.now() < end) { if (job.run.next().done) { done = true; break; } } }
    catch (e) {      // 실패한 숏은 버퍼를 지우고 횟수를 적는다. 한도를 넘으면 그 숏 대신 전경을, 전경마저 안 되면 2D 판으로(draw가 알림).
      const fk = `${job.pi}:${job.whole ? 'F' : job.k}`, n = (fails.get(fk) ?? 0) + 1; fails.set(fk, n); stats.prepFails++;
      console.warn(`suuibo reel: 숏 준비 실패(${fk} · ${n}번째)`, e); if (job.whole && n >= FAIL_MAX) fatal = true;
      dropJob(); return false;
    }
    const dt = performance.now() - t0; stats.prepMs += dt; if (dt > stats.prepMax) stats.prepMax = dt;
    if (done) { job = null; partial = null; }
    return !!job;
  }
  const bad = (pi: number, k: number) => (fails.get(`${pi}:${k}`) ?? 0) >= FAIL_MAX;
  const fullKey = (pi: number) => `${pi}:F:${stageKey}:${reduced ? 1 : 0}`;
  function want(pi: number, k: number) {
    const key = shotKey(pi, k);
    if (shots.get(key)?.ready || !pieces[pi] || !stage || bad(pi, k)) return;
    if (job) return;      // 한 번에 한 숏만 준비(지금 숏이 먼저 불린다)
    job = { key, pi, k, whole: false, run: build(pi, k, key) };
  }
  function wantFull(pi: number, k: number) {
    const key = fullKey(pi);
    if (shots.get(key)?.ready || !pieces[pi] || !stage || fatal || job) return;
    job = { key, pi, k, whole: true, run: build(pi, k, key, FULL) };
  }

  /** 편 안 시각 → 그 프레임. 돌려주는 값 = 화면 상태(자료가 없으면 null). */
  function draw(t: number): ReelInfo | null {
    const { i: pi, c } = locate(t), P = pieces[pi];
    if (!stage || !okSize) return null;
    if (!P) { G!.blank(); shown = null; return null; }
    const k = cutAt(P, c), useFull = bad(pi, k), key = useFull ? fullKey(pi) : shotKey(pi, k);      // 준비가 거듭 실패한 숏은 그 편 전경으로 대신한다
    // 쓸 숏: 지금 · 다음 · 그다음(같은 편의 다음 컷, 마지막 컷이면 다음 편 첫 컷). 나머지는 푼다.
    // 둘을 미리 두는 까닭: 1.3 ~ 1.8초짜리 숏이 잇따르는 대목에서 한 숏 길이 안에 다음 숏 준비를 못 마칠 수 있다.
    const after = (a: [number, number] | null): [number, number] | null => { if (!a) return null; const Q = pieces[a[0]]; if (!Q) return null; const n = (a[0] + 1) % NP; return a[1] + 1 < cutsOf(Q).length ? [a[0], a[1] + 1] : pieces[n] ? [n, 0] : null; };
    const nk1 = after([pi, k]), nk2 = after(nk1), k1 = nk1 ? shotKey(nk1[0], nk1[1]) : '';
    const keep = new Set([key]); if (nk1) keep.add(k1); if (nk2) keep.add(shotKey(nk2[0], nk2[1]));
    if (Array.from(fails.entries()).some(([fk, n]) => n >= FAIL_MAX && fk.startsWith(`${pi}:`))) keep.add(fullKey(pi));      // 실패한 숏이 있는 편은 대신 그릴 전경을 들고 있는다
    // 아직 아무것도 못 그렸는데 다음 컷이 2초 안이면 지금 숏을 그만두고 다음 숏을 먼저 준비한다(지금 숏을 준비하다 다음 컷까지 늦는 것을 막음).
    const cs = cutsOf(P), tNext = k + 1 < cs.length ? cs[k + 1].f / FPS : P.T, nextFirst = !!nk1 && !useFull && !shown && !shots.get(key)?.ready && !shots.get(k1)?.ready && tNext - c < (stage.phone ? NEXT_FIRST.phone : NEXT_FIRST.desk);
    if (job && !keep.has(job.key)) dropJob();
    if (job && job.key !== key && !shots.get(key)?.ready && !(nextFirst && job.key === k1)) dropJob();      // 지금 숏이 아직이면 그것부터
    if (job && nk1 && job.key !== key && job.key !== k1 && !shots.get(k1)?.ready) dropJob();      // 그다음 것을 하다가 컷이 넘어가 다음 것이 비면 다음 것부터
    if (nextFirst) want(nk1![0], nk1![1]);
    if (useFull) wantFull(pi, k); else want(pi, k);
    if (nk1) want(nk1[0], nk1[1]); if (nk2) want(nk2[0], nk2[1]);
    let cur = shots.get(key); const late = !cur?.ready;
    if (late) { cur = shown && shown.pi === pi && shots.has(shown.key) ? shown : undefined; if (cur && lateKey !== key) { lateKey = key; stats.lateCuts++; } }
    shots.forEach(s => { if (!keep.has(s.key) && s !== cur) freeShot(s); });
    // 알: 지금 편은 쓰는 촘촘함 단(과 전경 단)만, 다른 편은 다음 숏에 쓰는 단만 남긴다.
    if (pi !== lastPi || !job) {
      for (let j = 0; j < NP; j++) {
        const Q = pieces[j]; if (!Q) continue; const ms = new Set<number>(); if (j === pi) ms.add(1);
        shots.forEach(s => { if (s.pi === j) { s.rings.forEach(r => ms.add(r.rl.m)); if (s.band) ms.add(s.band.bl.m); } });
        if (job && job.pi === j) continue;      // 준비 중인 편은 건드리지 않음
        Q.trim(ms);
      }
      lastPi = pi;
    }
    const frame = Math.floor(c * FPS + 1e-6), cardF = Math.round(P.doc.openCard * FPS), hasCard = !reduced && !!(P.doc.card.hanja || P.doc.card.reading);
    const card = hasCard ? Math.min(Math.max((cardF - frame) / CARD_IN, 0), 1) : 0, back = hasCard && card === 0 ? Math.min(Math.max(1 - (frame - cardF) / CARD_IN, 0), 1) : 0;
    const fade = Math.min(Math.max((Math.round(P.T * FPS) - 1 - frame) / (FADE_OUT * FPS), 0), 1);
    const info: ReelInfo = { fatal, ready: !!cur, piece: pi, shot: cur ? cur.lay.shot + (cur.lay.pose ? '-pose' : '') + (useFull && cur.key === key ? '-대신' : '') : '', k: cur ? (useFull && cur.key === key ? k : cur.k) : -1, f0: cur ? Math.round(cur.t0 * FPS) : -1, card, fade, late, busy: !!job, dots: cur ? cur.dots : 0, stage, cardBox: cardLay(stage) };
    if (!cur) { G!.blank(); return info; }
    shown = cur;
    const ts = performance.now(), K = stage.K, ox = stage.ox, oy = stage.oy, cnt = P.countAt(c), lay = cur.lay, rings: RingDraw[] = [], bands: BandDraw[] = [];
    const sig = (dh: number) => { const o: number[] = []; for (const d of [DOT.fine, DOT.big]) { const st = 0.42 * d * dh, sb = Math.max(st, 0.55), sd = Math.max(K * Math.sqrt(sb * sb + 1 / 6), 0.5); o.push(sd, (st * K / sd) ** 2); } return [o[0], o[2], o[1], o[3]]; };
    const arcUpdate = (a: ArcPart, band: boolean) => {
      let lo = 1e9, hi = -1; const fr = band ? a.d.bfirst : a.d.first;
      for (const j of a.list) if (P.arcKey(j, c, cnt, a.keys, 2 * j)) { P.arcState(a.d, j, c, cnt, band, a.batch.state); if (fr[j] < lo) lo = fr[j]; if (fr[j + 1] > hi) hi = fr[j + 1]; }
      a.batch.upload(lo, hi);
    };
    for (const r of cur.rings) {
      const rl = r.rl, gain: [number, number] | null = rl.dh > rl.ds ? [rl.ds, rl.dh] : null; let lo = 1e9, hi = -1;
      for (let j = 0; j < r.ev.length; j++) {
        const i = r.ev[j]; if (!P.stateKey(i, c, cnt, r.keys, 3 * j)) continue;
        P.state(P.dots(rl.m, i), i, c, cnt, false, gain, r.batch.state, 2 * r.first[j]); if (r.first[j] < lo) lo = r.first[j]; if (r.first[j + 1] > hi) hi = r.first[j + 1];
      }
      r.batch.upload(lo, hi); arcUpdate(r.arc, false);
      const ph = lay.pose ? 0 : (180 - P.angleAt(rl.inst, c)) * Math.PI / 180, s = sig(rl.dh);
      const win = rl.win ? [ox + K * rl.win[0], oy + K * rl.win[1], ox + K * rl.win[2], oy + K * rl.win[3], K * rl.win[4]] : null;
      const base = { cx: ox + K * rl.cx, cy: oy + K * rl.cy, s: K * rl.s, cos: Math.cos(ph), sin: Math.sin(ph), win, sig: s };
      rings.push({ ...base, batch: r.batch, first: 0, count: r.batch.n }, { ...base, batch: r.arc.batch, first: 0, count: r.arc.batch.n });
    }
    const bandA = lay.band ? (lay.band.swap ? 1 - card : 1) : 0;
    if (cur.band && bandA > 0) {
      const b = cur.band, bl = b.bl, gain: [number, number] | null = bl.dh > bl.ds ? [bl.ds, bl.dh] : null; let a = 0, z = b.ev.length, lo = 1e9, hi = -1;
      { let l = 0, h = z; const v = cnt - b.nvis - 1; while (l < h) { const m = (l + h) >> 1; if (b.ns[m] < v) l = m + 1; else h = m; } a = l; }
      let j = a; for (; j < z; j++) {
        const i = b.ev[j]; if (P.eFrame[i] > frame) break;
        if (!P.stateKey(i, c, cnt, b.keys, 3 * j)) continue;
        P.state(P.dots(bl.m, i), i, c, cnt, true, gain, b.batch.state, 2 * b.first[j]); if (b.first[j] < lo) lo = b.first[j]; if (b.first[j + 1] > hi) hi = b.first[j + 1];
      }
      b.batch.upload(lo, hi); arcUpdate(b.arc, true);
      const s = sig(bl.dh), base = { su: K * bl.su, cell: K * bl.cell, xn: ox + K * bl.xn, y0: oy + K * bl.y, ct: cnt, fx: ox + K * bl.fx, fw: K * bl.fw, sig: s };
      bands.push({ ...base, batch: b.batch, half: 0.5, xmax: 1e9, first: b.first[a], count: b.first[j] - b.first[a] },
        { ...base, batch: b.arc.batch, half: 0, xmax: base.xn + XN_OVER_U * base.su, first: 0, count: b.arc.batch.n });
    }
    stats.stateMs = performance.now() - ts;
    G!.frame({ K, rings, bands, bandA, fade, nk, nkAmt: lay.knock ? (card > 0 ? 1 : back) : 0, nkPad: lay.knock, knAmt: card, clip: stage.clip });
    return info;
  }

  /** 이름 카드 글 상자(기기 px, [x0, y0, x1, y1] 여러 개) — 가까이 숏에서 그 둘레의 판을 끈다. */
  function setCardRects(r: number[][]) { nk = r; }
  function setReduced(v: boolean) { if (v !== reduced) { dropJob(); reduced = v; } }
  function dispose() { dropJob(); Array.from(shots.values()).forEach(freeShot); pieces.fill(null); fails.clear(); shown = null; G!.dispose(); }
  const debug = () => ({ ...stats, mem: G!.mem(), shots: Array.from(shots.keys()), fails: Array.from(fails.entries()), fatal, owned: Array.from(shots.values()).reduce((n, x) => n + x.owned.length, 0) + (partial && !shots.has(partial.key) ? partial.owned.length : 0), held: pieces.map(p => (p ? p.held() : 0)), atlas: pieces.map(p => (p ? p.atlasBytes : 0)), job: job?.key ?? null });
  return { add, has, remove, resize, draw, work, setCardRects, setReduced, dispose, debug, lost: G.lost, pieces };
}
export type ReelSuite = NonNullable<ReturnType<typeof createReelSuite>>;
