import React, { useCallback, useEffect, useRef, useState } from 'react';
import { cycleSec, locate, mmss, setSuuiboSource, suuiboTime, SUUIBO_PIECES, SUUIBO_T } from './clock';
import { loadPiece, SUUIBO_AUDIO } from './data';
import { createSuuiboSuite } from './renderer';
import { dropReelPiece, loadReelPiece } from './reel/data';
import type { ReelCard } from './reel/data';
import { createReelSuite } from './reel/suite';
import type { ReelInfo } from './reel/suite';

// 「소리」 단추는 개막 날부터(작가 12-03 「소리 단추 · 개막 날부터」). 검증은 ?sound=1.
const SOUND_FROM = Date.parse('2026-12-11T00:00:00+09:00');
const soundOpen = () => Date.now() >= SOUND_FROM || new URLSearchParams(window.location.search).get('sound') === '1';

// 판 그리기는 두 길: 「릴스 · 전체본 모습」(WebGL2, reel/) · 옛 canvas 2D 판(renderer.ts — WebGL2가 없거나 문맥을 잃었을 때의 대체 길).
// 검증: 홈 주소에 ?gl=0 이면 대체 길로 연다.
type Stop = () => void;
const FRAME_MS = 1000 / 30, SLOW_MS = 50, LOST_MAX = 3;

// 편 자료 받기(두 길이 함께 씀): 지금 편을 먼저 받고, 나머지는 그게 끝나거나 1.5초가 지나면 함께 받는다(한 편이 늦어도 다른 편을 막지 않게).
// 못 받은 편은 4 · 8 · 16 · 32 · 60초 뒤(탭으로 돌아오면 바로) 다시 받는다.
function fetcher<T>(load: (key: string) => Promise<T>, has: (i: number) => boolean, add: (i: number, d: T) => void, changed: () => void, span = SUUIBO_PIECES.length) {      // span = 처음에 받는 편 수(지금 편부터)
  const N = SUUIBO_PIECES.length, pending = new Set<number>(), failed = new Map<number, { n: number; id: number }>();
  let stopped = false, restStarted = false;
  const fetchPiece = (i: number): Promise<void> => {
    if (stopped || has(i) || pending.has(i)) return Promise.resolve();
    pending.add(i);
    // 받은 자료를 판에 넣다가(add) 난 예외도 받기 실패와 같이 다룬다(다시 받기 · 오류 표시).
    return load(SUUIBO_PIECES[i].key).then(pd => {
      if (stopped) { pending.delete(i); return; }
      add(i, pd);
      pending.delete(i);
      const f = failed.get(i); if (f) { clearTimeout(f.id); failed.delete(i); }
      changed();
    }).catch((e: unknown) => {
      if (!stopped && !(e instanceof Error && /거둠|abort/i.test(e.message))) console.warn('suuibo: 편 자료 실패', SUUIBO_PIECES[i].key, e);
      pending.delete(i); if (stopped) return;
      const n = (failed.get(i)?.n ?? 0) + 1;
      failed.set(i, { n, id: window.setTimeout(() => fetchPiece(i), Math.min(60, 2 ** (n + 1)) * 1000) });
      changed();
    });
  };
  const first = locate(suuiboTime()).i;
  const startRest = () => { if (restStarted || stopped) return; restStarted = true; for (let k = 1; k < Math.min(N, span); k++) fetchPiece((first + k) % N); };
  fetchPiece(first).finally(startRest);
  const restTimer = window.setTimeout(startRest, 1500);
  return {
    retryNow: () => failed.forEach((f, i) => { clearTimeout(f.id); fetchPiece(i); }),
    ensure: (i: number) => { if (!failed.has(i)) fetchPiece(i); },
    failed: (i: number) => failed.has(i),
    stop: () => { stopped = true; clearTimeout(restTimer); failed.forEach(f => clearTimeout(f.id)); },
  };
}

export default function SuuiboPlate() {
  const host = useRef<HTMLDivElement>(null), cap = useRef<HTMLSpanElement>(null), cardEl = useRef<HTMLDivElement>(null);
  const audio = useRef<HTMLAudioElement | null>(null), kick = useRef<() => void>(() => {});
  const [error, setError] = useState(false);
  const [sound, setSound] = useState(false);
  const [canSound, setCanSound] = useState(soundOpen);
  const [hasAudio, setHasAudio] = useState(false);
  const [card, setCard] = useState<{ card: ReelCard; phone: boolean } | null>(null);
  const [flat, setFlat] = useState(false);
  const alive = useRef(true), playToken = useRef(0), cardDirty = useRef(true);

  // 음원이 실제로 올라가 있을 때만 단추를 보인다(없는 파일은 사이트가 첫 화면 HTML로 돌려준다 → 종류로 가림).
  // 공개 시각에 연 화면이 음원 올리기보다 빠를 수 있어, 못 찾으면 1분마다 · 탭으로 돌아올 때 다시 본다.
  useEffect(() => {
    if (!canSound || hasAudio) return;
    let off = false, busy = false;
    const probe = () => {
      if (off || busy || document.hidden) return;
      busy = true;
      const ac = new AbortController(), id = window.setTimeout(() => ac.abort(), 10000);   // 끝나지 않는 확인이 다음 확인을 막지 않게
      fetch(SUUIBO_AUDIO, { method: 'HEAD', cache: 'no-store', signal: ac.signal })
        .then(r => { if (!off && r.ok && (r.headers.get('content-type') || '').startsWith('audio/')) setHasAudio(true); })
        .catch(() => {})
        .finally(() => { clearTimeout(id); busy = false; });
    };
    probe();
    const id = window.setInterval(probe, 60000);
    document.addEventListener('visibilitychange', probe);
    return () => { off = true; clearInterval(id); document.removeEventListener('visibilitychange', probe); };
  }, [canSound, hasAudio]);

  // 개막 전에 열어 둔 화면도 공개 시각이 지나면 단추가 나타나게(그 시각 타이머 + 탭 복귀 때 다시 봄).
  useEffect(() => {
    if (canSound) return;
    const check = () => { if (soundOpen()) setCanSound(true); };
    const left = SOUND_FROM - Date.now(), id = left < 2 ** 31 - 1 ? window.setTimeout(check, left + 50) : 0;
    document.addEventListener('visibilitychange', check);
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', check); };
  }, [canSound]);

  useEffect(() => { cardDirty.current = true; kick.current(); }, [card]);

  useEffect(() => {
    alive.current = true;
    const el = host.current!, media = matchMedia('(prefers-reduced-motion: reduce)');
    let lastCap = '', shownError = false, lostCount = 0, stop: Stop = () => {}, dead = false;
    const caption = (t: number) => {
      const { piece, c } = locate(t), text = `수의보 · ${piece.title} ${mmss(c)} / ${mmss(piece.T)}`;
      if (cap.current && text !== lastCap) { cap.current.textContent = text; lastCap = text; }
      Object.assign(el.dataset, { piece: piece.key, t: c.toFixed(3), cycle: cycleSec(t).toFixed(3), reduced: String(media.matches) });
    };
    const showError = (missing: boolean) => { if (missing !== shownError) { shownError = missing; setError(missing); } };

    // ── 대체 길: 옛 canvas 2D 판(판 고정 · 밑본 + 붉게 남음). 그리기 · 받기 · 쉬는 법은 지난 그대로 ──
    function startFlat(): Stop {
      let stopped = false, timer = 0, raf = 0, size = '';
      const canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true'); el.prepend(canvas);
      const suite = createSuuiboSuite(canvas);
      el.dataset.mode = 'flat'; setFlat(true); setCard(null);
      const clear = () => { clearTimeout(timer); cancelAnimationFrame(raf); };
      const fx = fetcher(loadPiece, suite.has, suite.add, () => tick());
      const tick = () => {
        clear(); if (stopped || document.hidden) return;
        const { width: w, height: h } = el.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
        if (`${w}:${h}:${dpr}` !== size) { suite.resize(w, h, dpr); size = `${w}:${h}:${dpr}`; }
        const t = suuiboTime(), m = suite.draw(t);
        if (m) Object.assign(el.dataset, { scale: m.s.toFixed(4), bodyPx: m.bodyPx.toFixed(1), thinPx: m.thinPx.toFixed(2), glowPx: m.glowPx.toFixed(1) });
        caption(t); el.dataset.ready = String(!!m);
        showError(!m && fx.failed(locate(t).i));
        // 움직임 줄이기: 1초마다 한 번만. 그 밖: 바뀌는 동안은 매 프레임, 조용한 동안은 다음 소리까지 쉰다.
        const wait = media.matches ? 1 : suite.nextChange(t);
        if (wait <= 0) raf = requestAnimationFrame(tick);
        else timer = window.setTimeout(tick, Math.min(wait, 1) * 1000);
      };
      kick.current = tick;
      const visible = () => { clear(); if (!document.hidden) { fx.retryNow(); tick(); } };
      document.addEventListener('visibilitychange', visible); media.addEventListener('change', visible);
      const observer = new ResizeObserver(tick); observer.observe(el);
      // 문맥을 잃어 이 길로 왔으면 20초마다 · 탭으로 돌아올 때 WebGL2 판으로 돌아가 본다(잃은 횟수가 LOST_MAX를 넘으면 그만둠).
      const back = lostCount > 0 && lostCount < LOST_MAX ? window.setInterval(() => { if (!document.hidden) run('reel'); }, 20000) : 0;
      return () => {
        stopped = true; clear(); clearInterval(back); fx.stop(); observer.disconnect(); suite.dispose(); canvas.remove();
        document.removeEventListener('visibilitychange', visible); media.removeEventListener('change', visible);
      };
    }

    // ── 「릴스 · 전체본 모습」: WebGL2. 1초에 30프레임까지, 기기 화소 비 2까지(오래 느리면 1로), 숨은 탭에선 멈춤 ──
    function startReel(): Stop | null {
      const canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true');
      const suite = createReelSuite(canvas);
      if (!suite) return null;
      el.prepend(canvas); el.dataset.mode = 'reel'; setFlat(false);
      let stopped = false, raf = 0, timer = 0, size = '', dprCap = 2, lastDraw = 0, lastT = NaN, lastFrame = 0, slow: number[] = [], info: ReelInfo | null = null, cardKey = '', dirty = true, lastOp = '';
      const clear = () => { cancelAnimationFrame(raf); clearTimeout(timer); };
      // 받은 자료는 판에 넣자마자 받기 쪽 캐시에서 놓는다(판만 들고 있게 — 편을 놓으면 그림 묶음 · 알이 함께 풀린다).
      const addPiece = (i: number, pd: Parameters<typeof suite.add>[1]) => { try { suite.add(i, pd); } finally { dropReelPiece(SUUIBO_PIECES[i].key); } };
      const fx = fetcher(loadReelPiece, suite.has, addPiece, () => { dirty = true; tick(); }, 2);
      let drawFails = 0;      // 지금 편 · 다음 편만 든다(그림 묶음이 커서)
      const dataEl = el.querySelector('.home-data') ?? el.parentElement?.querySelector('.home-data') ?? null; let nearPi = -1, needNext = false;
      // 이름 카드(DOM 글): 편이 바뀌면 글을, 틀이 바뀌면 자리 · 크기를 다시 놓고, 가까이 숏에서 판을 끌 글 상자를 재서 넘긴다.
      const placeCard = (inf: ReelInfo) => {
        const P = suite.pieces[inf.piece], box = cardEl.current; if (!P) return;
        const key = `${inf.piece}:${size}`;
        if (key !== cardKey) { cardKey = key; cardDirty.current = true; setCard({ card: P.doc.card, phone: inf.stage.phone }); return; }      // 글이 바뀐 뒤(다음 그리기)에 자리를 놓는다
        if (!cardDirty.current || !box) return;
        cardDirty.current = false;
        const st = inf.stage, dpr = st.cw / Math.max(el.getBoundingClientRect().width, 1), k = st.K / dpr, ox = st.ox / dpr, oy = st.oy / dpr, cb = inf.cardBox, u = k * cb.scale;
        const name = box.querySelector<HTMLElement>('.home-card-name'), sent = box.querySelector<HTMLElement>('.home-card-sent');
        box.style.setProperty('--u', `${u}px`);
        if (name) { name.style.right = `${st.cw / dpr - (ox + cb.nameXR * k)}px`; name.style.top = `${oy + cb.nameY0 * k - 29 * u}px`; }
        if (sent) { sent.style.left = `${ox + cb.left * k}px`; sent.style.top = `${oy + cb.line1 * k - 0.82 * 38 * u}px`; sent.style.maxWidth = `${st.cw / dpr - (ox + cb.left * k) - 12}px`; }
        const base = canvas.getBoundingClientRect(), rects: number[][] = [];
        // 글 둘레 판 끄기는 줄마다 따로 잰 글 상자로(한자 기둥 · 독음 · 영문 줄 · 문장 줄) — 한 덩어리 네모로 끄면 둘레 율자가 곧게 잘린다.
        const textBox = (els: Element[]) => {
          let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const rg = document.createRange();
          els.forEach(e => { if (!e.textContent) return; rg.selectNodeContents(e); Array.from(rg.getClientRects()).forEach(r => { if (r.width > 0 && r.height > 0) { x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom); } }); });
          if (x1 > x0) { const trim = 0.12 * (y1 - y0) / Math.max(1, els.length);      // 줄 상자의 위아래 빈 곳(행간)만큼 줄여 글자 먹 둘레에 가깝게
            rects.push([(x0 - base.left) * dpr, (y0 + trim - base.top) * dpr, (x1 - base.left) * dpr, (y1 - trim - base.top) * dpr]); }
        };
        if (name) { textBox(Array.from(name.querySelectorAll('.hj'))); name.querySelectorAll('.rd, .en > span').forEach(e => textBox([e])); }
        if (sent) sent.querySelectorAll('span').forEach(e => textBox([e]));
        suite.setCardRects(rects); dirty = true;
      };
      const tick = () => {
        clear(); if (stopped || document.hidden) return;
        const now = performance.now(), reduced = media.matches;
        if (reduced) timer = window.setTimeout(tick, 1000); else raf = requestAnimationFrame(tick);
        const hurry = !info?.ready || info.late;                                       // 지금 보일 숏이 아직이면 준비를 서두른다
        if (!reduced && now - lastDraw < FRAME_MS - 3) { suite.work(hurry ? 9 : 6); return; }      // 30프레임/초 상한 — 그리지 않는 틈에는 준비만
        const { width: w, height: h } = el.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, dprCap);
        const dataTop = dataEl ? Math.round(dataEl.getBoundingClientRect().top - el.getBoundingClientRect().top) : 0;      // 캡션 줄 위끝(휴대폰에서 판이 그 위에서 끝남)
        if (`${w}:${h}:${dpr}:${dataTop}` !== size) { size = `${w}:${h}:${dpr}:${dataTop}`; if (!suite.resize(w, h, dpr, dataTop)) { fail(); return; } dirty = true; }
        suite.setReduced(reduced);
        const t = suuiboTime(), frame = Math.floor(t * 30 + 1e-6), pi = locate(t).i;
        if (pi !== nearPi) {      // 편이 바뀌면: 다음 편을 받고, 지금 · 다음이 아닌 편은 놓는다
          nearPi = pi; const NPc = SUUIBO_PIECES.length, nx = (pi + 1) % NPc;
          for (let j = 0; j < NPc; j++) if (j !== pi && j !== nx && suite.has(j)) { suite.remove(j); dropReelPiece(SUUIBO_PIECES[j].key); }
          fx.ensure(pi); needNext = true;
        }
        // 다음 편은 편 첫 컷이 뜬 뒤(3초 지나 · 준비 일이 없을 때) 받는다 — 편 자료를 푸는 일이 편 경계 프레임을 밀지 않게.
        if (needNext && info?.ready && !info.busy && locate(t).c > 3) { needNext = false; fx.ensure((pi + 1) % SUUIBO_PIECES.length); }
        // 그림이 바뀔 때만 그린다(?t= 로 멈춘 화면은 준비가 끝나면 쉰다).
        if (frame !== lastFrame || t < lastT || dirty || info?.busy || !info?.ready) {
          if (!reduced && lastDraw && frame !== lastFrame && !info?.busy) { slow.push(now - lastDraw); if (slow.length >= 45) { slow.sort((a, b) => a - b); if (slow[22] > SLOW_MS && dprCap > 1) dprCap = 1; slow = []; } }
          lastFrame = frame; lastT = t; dirty = false; lastDraw = now;
          const t0 = performance.now();
          try { info = suite.draw(t); drawFails = 0; } catch (e) { console.warn('suuibo reel: 그리기 실패', e); info = null; if (++drawFails >= 2) { fail(); return; } }      // 거듭 실패하면 2D 판으로
          if (info?.fatal) { fail(); return; }                                         // 숏도 전경도 준비 못 함 → 2D 판으로
          const dt = performance.now() - t0;
          caption(t);
          Object.assign(el.dataset, { ready: String(!!info?.ready), shot: info?.shot ?? '', cut: String(info?.k ?? -1), cutF: String(info?.f0 ?? -1), late: String(!!info?.late), busy: String(!!info?.busy), dots: String(info?.dots ?? 0), drawMs: dt.toFixed(2), dpr: String(dpr), frame: String(frame) });
          showError(!info && fx.failed(locate(t).i));
          if (info) {
            placeCard(info);
            const op = info.card.toFixed(3);
            if (op !== lastOp && cardEl.current) { cardEl.current.style.opacity = op; lastOp = op; }
          }
        }
        suite.work(reduced ? 12 : hurry ? 9 : 5);                                  // 다음 숏 준비(한 번에 몇 ms씩)
      };
      kick.current = () => { dirty = true; tick(); };
      const fail = () => { lostCount++; run('flat'); };
      const lost = (e: Event) => { e.preventDefault(); if (!stopped) fail(); };
      canvas.addEventListener('webglcontextlost', lost);
      const visible = () => { clear(); if (!document.hidden) { fx.retryNow(); dirty = true; slow = []; lastDraw = 0; tick(); } };
      document.addEventListener('visibilitychange', visible); media.addEventListener('change', visible);
      const observer = new ResizeObserver(() => { dirty = true; tick(); }); observer.observe(el);
      (el as HTMLDivElement & { __reel?: unknown }).__reel = suite;                 // 검증 스크립트가 준비 · 메모리 값을 읽는다
      return () => {
        stopped = true; clear(); fx.stop(); observer.disconnect(); canvas.removeEventListener('webglcontextlost', lost);
        document.removeEventListener('visibilitychange', visible); media.removeEventListener('change', visible);
        delete (el as HTMLDivElement & { __reel?: unknown }).__reel; suite.dispose(); canvas.remove();
        SUUIBO_PIECES.forEach(p => dropReelPiece(p.key));                              // 받는 중이던 것까지 받기 쪽 캐시에서 놓는다
      };
    }

    function run(mode: 'reel' | 'flat') {
      if (dead) return;
      stop(); stop = () => {};
      const off = new URLSearchParams(window.location.search).get('gl') === '0';
      const s = mode === 'reel' && !off ? startReel() : null;
      stop = s ?? startFlat();
    }
    run('reel');
    return () => {
      dead = true; alive.current = false; stop();
      audio.current?.pause(); audio.current = null; setSuuiboSource(null);
    };
  }, []);

  // 소리: 지금 자리부터 재생하고, 울리는 동안은 음원 시각을 기준으로 판을 그린다(소리와 글자가 어긋나지 않게).
  // 상태는 꺼짐 · 켜는 중 · 켜짐. 켜는 중이나 켜짐에서 누르면 끈다. 지난 요청의 결과는 지금 상태를 건드리지 않는다.
  const phase = useRef<'off' | 'pending' | 'on'>('off');
  const toggleSound = useCallback(() => {
    if (phase.current !== 'off') {
      phase.current = 'off'; playToken.current++; audio.current?.pause(); setSuuiboSource(null); setSound(false); kick.current(); return;
    }
    let a = audio.current;
    if (!a) {
      a = new Audio(SUUIBO_AUDIO); a.loop = true; a.preload = 'auto';
      // 울리던 중 브라우저가 멈추거나(통화 · 다른 앱 소리) 받지 못하면 공통 시계로 돌아가고 단추도 꺼진다. 켜는 중의 실패는 play()가 알려 준다.
      const stop = () => {
        if (phase.current !== 'on') return;
        phase.current = 'off'; setSuuiboSource(null); if (alive.current) { setSound(false); kick.current(); }
      };
      a.addEventListener('pause', stop); a.addEventListener('error', stop);
      audio.current = a;
    }
    const token = ++playToken.current;
    phase.current = 'pending'; setSound(true);
    // 모두가 보는 자리부터: 음원 길이를 안 뒤에 옮겨야 브라우저가 받아들인다.
    const el = a, seekToShared = () => { if (token === playToken.current) el.currentTime = cycleSec(suuiboTime()); };
    if (a.readyState >= 1) seekToShared(); else a.addEventListener('loadedmetadata', seekToShared, { once: true });
    a.play().then(() => {
      if (token !== playToken.current) return;                 // 그사이 끄거나 다시 눌렀다 — 그 요청이 정리한다
      if (!alive.current) { el.pause(); return; }               // 이미 첫 화면을 떠났다
      const t = suuiboTime(), base = t - cycleSec(t);
      let loops = 0, last = el.currentTime;
      phase.current = 'on';
      setSuuiboSource(() => { const now = el.currentTime; if (now + 1 < last) loops++; last = now; return base + loops * SUUIBO_T + now; });
      kick.current();
    }).catch(() => {
      if (token !== playToken.current) return;
      phase.current = 'off'; setSuuiboSource(null); if (alive.current) setSound(false);
    });
  }, []);

  const c = card?.card, sentOnly = !!c && !c.hanja && !!card?.phone;      // 한자 이름이 없는 편(서곡)은 휴대폰에서 아래 글줄 자리에 편 이름만
  return (
    <div ref={host} className="home-plate home-plate--suuibo" role="group"
      aria-label={flat
        ? '수의보 원상 다섯 편(열지 않는 서곡 · 1악장 입다 · 2악장 재다 · 3악장 부식 클라이맥스 · 4악장 민요)을 830초 동안 차례로 보여 준다. 고리 둘은 바이올린과 대금. 음악이 소리 나는 때에 맞춰 글자가 밝게 섰다가 붉게 남는다.'
        : '수의보 원상 다섯 편(열지 않는 서곡 · 1악장 입다 · 2악장 재다 · 3악장 부식 클라이맥스 · 4악장 민요)을 830초 동안 차례로 보여 준다. 고리 둘은 바이올린과 대금. 음악이 소리 나는 때에 맞춰 글자가 흰 알로 차오르고, 뒤에 난 소리에 먹혀 테만 남는다. 화면은 전경 · 고리 · 한 글자 · 띠로 바뀐다.'}>
      {error && <p className="home-error" role="status">수의보를 불러오지 못했습니다. 잠시 뒤 다시 받습니다.</p>}
      <div ref={cardEl} className="home-card" aria-hidden="true">
        {c && !sentOnly && (
          <div className="home-card-name">
            {Array.from(c.hanja).map((g, i) => <span key={i} className="hj">{g}</span>)}
            {c.reading && <span className={c.hanja ? 'rd' : 'rd rd--solo'}>{c.reading}</span>}
            {c.en_name.length > 0 && <span className="en">{c.en_name.map((l, i) => <span key={i}>{l}</span>)}</span>}
          </div>
        )}
        {c && (sentOnly ? <div className="home-card-sent"><span className="ko">{c.reading}</span></div>
          : c.sent ? <div className="home-card-sent"><span className="ko">{c.sent}</span><span className="en">{c.en_sent}</span></div> : null)}
      </div>
      <div className="home-data">
        <span ref={cap}>수의보</span>
        {canSound && hasAudio && (
          <button type="button" className="home-sound" onClick={toggleSound} aria-pressed={sound}>
            {sound ? '소리 끄기' : '소리'}
          </button>
        )}
        <span className="home-material">부산항 – 고향 없는 고향</span>
      </div>
    </div>
  );
}
