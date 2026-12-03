import React, { useCallback, useEffect, useRef, useState } from 'react';
import { cycleSec, locate, mmss, setSuuiboSource, suuiboTime, SUUIBO_PIECES, SUUIBO_T } from './clock';
import { loadPiece, SUUIBO_AUDIO } from './data';
import { createSuuiboSuite, SuuiboSuite } from './renderer';

// 「소리」 단추는 개막 날부터(작가 12-03 「소리 단추 · 개막 날부터」). 검증은 ?sound=1.
const SOUND_FROM = Date.parse('2026-12-11T00:00:00+09:00');
const soundOpen = () => Date.now() >= SOUND_FROM || new URLSearchParams(window.location.search).get('sound') === '1';

export default function SuuiboPlate() {
  const host = useRef<HTMLDivElement>(null), cap = useRef<HTMLSpanElement>(null);
  const audio = useRef<HTMLAudioElement | null>(null), kick = useRef<() => void>(() => {});
  const [error, setError] = useState(false);
  const [sound, setSound] = useState(false);
  const [canSound, setCanSound] = useState(soundOpen);
  const [hasAudio, setHasAudio] = useState(false);
  const alive = useRef(true), playToken = useRef(0);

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

  useEffect(() => {
    alive.current = true;
    const el = host.current!, media = matchMedia('(prefers-reduced-motion: reduce)');
    let stopped = false, timer = 0, raf = 0;
    const canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true'); el.prepend(canvas);
    const suite: SuuiboSuite = createSuuiboSuite(canvas);
    const clear = () => { clearTimeout(timer); cancelAnimationFrame(raf); };
    let size = '', lastCap = '', shownError = false;
    let retryNow = () => {}, pieceFailed = (_: number) => false;
    const tick = () => {
      clear(); if (stopped || document.hidden) return;
      const { width: w, height: h } = el.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
      if (`${w}:${h}:${dpr}` !== size) { suite.resize(w, h, dpr); size = `${w}:${h}:${dpr}`; }
      const t = suuiboTime(), { piece, c } = locate(t);
      const m = suite.draw(t);
      if (m) Object.assign(el.dataset, { scale: m.s.toFixed(4), bodyPx: m.bodyPx.toFixed(1), thinPx: m.thinPx.toFixed(2), glowPx: m.glowPx.toFixed(1) });
      const text = `수의보 · ${piece.title} ${mmss(c)} / ${mmss(piece.T)}`;
      if (cap.current && text !== lastCap) { cap.current.textContent = text; lastCap = text; }
      Object.assign(el.dataset, { ready: String(!!m), piece: piece.key, t: c.toFixed(3), cycle: cycleSec(t).toFixed(3), reduced: String(media.matches) });
      const missing = !m && pieceFailed(locate(t).i);
      if (missing !== shownError) { shownError = missing; setError(missing); }
      // 움직임 줄이기: 1초마다 한 번만. 그 밖: 바뀌는 동안은 매 프레임, 조용한 동안은 다음 소리까지 쉰다.
      const wait = media.matches ? 1 : suite.nextChange(t);
      if (wait <= 0) raf = requestAnimationFrame(tick);
      else timer = window.setTimeout(tick, Math.min(wait, 1) * 1000);
    };
    kick.current = tick;
    // 편 자료: 지금 편을 먼저 받고, 나머지는 그게 끝나거나 1.5초가 지나면 함께 받는다(한 편이 늦어도 다른 편을 막지 않게).
    // 못 받은 편은 4 · 8 · 16 · 32 · 60초 뒤(탭으로 돌아오면 바로) 다시 받는다. 지금 편이 없으면 알림을 띄운다.
    const N = SUUIBO_PIECES.length, pending = new Set<number>(), failed = new Map<number, { n: number; id: number }>();
    const fetchPiece = (i: number): Promise<void> => {
      if (stopped || suite.has(i) || pending.has(i)) return Promise.resolve();
      pending.add(i);
      return loadPiece(SUUIBO_PIECES[i].key).then(pd => {
        pending.delete(i); if (stopped) return;
        const f = failed.get(i); if (f) { clearTimeout(f.id); failed.delete(i); }
        suite.add(i, pd); tick();
      }, () => {
        pending.delete(i); if (stopped) return;
        const n = (failed.get(i)?.n ?? 0) + 1;
        failed.set(i, { n, id: window.setTimeout(() => fetchPiece(i), Math.min(60, 2 ** (n + 1)) * 1000) });
        tick();
      });
    };
    retryNow = () => failed.forEach((f, i) => { clearTimeout(f.id); fetchPiece(i); });
    pieceFailed = (i: number) => failed.has(i);
    const first = locate(suuiboTime()).i;
    let restStarted = false;
    const startRest = () => { if (restStarted || stopped) return; restStarted = true; for (let k = 1; k < N; k++) fetchPiece((first + k) % N); };
    fetchPiece(first).finally(startRest);
    const restTimer = window.setTimeout(startRest, 1500);
    const visible = () => { clear(); if (!document.hidden) { retryNow(); tick(); } };
    document.addEventListener('visibilitychange', visible); media.addEventListener('change', visible);
    const observer = new ResizeObserver(tick); observer.observe(el);
    return () => {
      stopped = true; alive.current = false; clear(); clearTimeout(restTimer); failed.forEach(f => clearTimeout(f.id)); observer.disconnect(); suite.dispose(); canvas.remove();
      document.removeEventListener('visibilitychange', visible); media.removeEventListener('change', visible);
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

  return (
    <div ref={host} className="home-plate home-plate--suuibo" role="group"
      aria-label="수의보 원상 다섯 편(열지 않는 서곡 · 1악장 입다 · 2악장 재다 · 3악장 부식 클라이맥스 · 4악장 민요)을 830초 동안 차례로 보여 준다. 고리 둘은 바이올린과 대금. 음악이 소리 나는 때에 맞춰 글자가 밝게 섰다가 붉게 남는다.">
      {error && <p className="home-error" role="status">수의보를 불러오지 못했습니다. 잠시 뒤 다시 받습니다.</p>}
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
