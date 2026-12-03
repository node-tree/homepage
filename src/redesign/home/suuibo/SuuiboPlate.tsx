import React, { useCallback, useEffect, useRef, useState } from 'react';
import { mmss, setSuuiboSource, suuiboTime, SUUIBO_T } from './clock';
import { loadSuuibo, SUUIBO_AUDIO } from './data';
import { createSuuiboRenderer, SuuiboRenderer } from './renderer';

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
  useEffect(() => {
    if (!canSound || hasAudio) return;
    let off = false;
    fetch(SUUIBO_AUDIO, { method: 'HEAD' })
      .then(r => { if (!off && r.ok && (r.headers.get('content-type') || '').startsWith('audio/')) setHasAudio(true); })
      .catch(() => {});
    return () => { off = true; };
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
    let stopped = false, timer = 0, raf = 0, observer: ResizeObserver | undefined, renderer: SuuiboRenderer | undefined;
    const canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true'); el.prepend(canvas);
    const clear = () => { clearTimeout(timer); cancelAnimationFrame(raf); };
    let size = '', lastCap = '';
    const tick = () => {
      clear(); if (stopped || document.hidden || !renderer) return;
      const { width: w, height: h } = el.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
      if (`${w}:${h}:${dpr}` !== size) {
        const m = renderer.resize(w, h, dpr); size = `${w}:${h}:${dpr}`;
        Object.assign(el.dataset, { scale: m.s.toFixed(4), bodyPx: m.bodyPx.toFixed(1), thinPx: m.thinPx.toFixed(2) });
      }
      const t = suuiboTime(), c = ((t % SUUIBO_T) + SUUIBO_T) % SUUIBO_T;
      renderer.draw(t);
      const text = `수의보 · 열지 않는 서곡 ${mmss(c)} / ${mmss(SUUIBO_T)}`;
      if (cap.current && text !== lastCap) { cap.current.textContent = text; lastCap = text; }
      Object.assign(el.dataset, { ready: 'true', t: c.toFixed(3), reduced: String(media.matches) });
      // 움직임 줄이기: 1초마다 한 번만. 그 밖: 바뀌는 동안은 매 프레임, 조용한 동안은 다음 소리까지 쉰다.
      const wait = media.matches ? 1 : renderer.nextChange(t);
      if (wait <= 0) raf = requestAnimationFrame(tick);
      else timer = window.setTimeout(tick, Math.min(wait, 1) * 1000);
    };
    kick.current = tick;
    const visible = () => { clear(); if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', visible); media.addEventListener('change', visible);
    loadSuuibo().then(({ data, atlas }) => {
      if (stopped) return;
      renderer = createSuuiboRenderer(canvas, data, atlas);
      observer = new ResizeObserver(tick); observer.observe(el); tick();
    }).catch(() => { if (!stopped) setError(true); });
    return () => {
      stopped = true; alive.current = false; clear(); observer?.disconnect(); renderer?.dispose(); canvas.remove();
      document.removeEventListener('visibilitychange', visible); media.removeEventListener('change', visible);
      audio.current?.pause(); audio.current = null; setSuuiboSource(null);
    };
  }, []);

  // 소리: 지금 자리부터 재생하고, 울리는 동안은 음원 시각을 기준으로 판을 그린다(소리와 글자가 어긋나지 않게).
  const toggleSound = useCallback(() => {
    if (sound) {
      playToken.current++; audio.current?.pause(); setSuuiboSource(null); setSound(false); kick.current(); return;
    }
    let a = audio.current;
    if (!a) {
      a = new Audio(SUUIBO_AUDIO); a.loop = true; a.preload = 'auto';
      // 브라우저가 멈추거나(통화 · 다른 앱 소리) 받지 못하면 공통 시계로 돌아가고 단추도 꺼진다.
      const stop = () => { setSuuiboSource(null); if (alive.current) { setSound(false); kick.current(); } };
      a.addEventListener('pause', stop); a.addEventListener('error', stop);
      audio.current = a;
    }
    const token = ++playToken.current;
    // 모두가 보는 자리부터: 음원 길이를 안 뒤에 옮겨야 브라우저가 받아들인다.
    const el = a, seekToShared = () => { const t = suuiboTime(); el.currentTime = ((t % SUUIBO_T) + SUUIBO_T) % SUUIBO_T; };
    if (a.readyState >= 1) seekToShared(); else a.addEventListener('loadedmetadata', seekToShared, { once: true });
    a.play().then(() => {
      if (!alive.current || token !== playToken.current) { el.pause(); return; }   // 늦게 끝난 재생 요청(이미 떠났거나 다시 누름)은 버린다
      const t = suuiboTime(), base = t - (((t % SUUIBO_T) + SUUIBO_T) % SUUIBO_T);
      let loops = 0, last = el.currentTime;
      setSuuiboSource(() => { const now = el.currentTime; if (now + 1 < last) loops++; last = now; return base + loops * SUUIBO_T + now; });
      setSound(true); kick.current();
    }).catch(() => { setSuuiboSource(null); setSound(false); });
  }, [sound]);

  return (
    <div ref={host} className="home-plate home-plate--suuibo" role="group"
      aria-label="수의보 〈열지 않는 서곡〉 원상. 바깥 고리는 바이올린, 안 고리는 대금. 음악이 소리 나는 때에 맞춰 글자가 하나씩 밝게 섰다가 붉게 남는다.">
      {error && <p className="home-error" role="status">수의보를 불러오지 못했습니다. 페이지를 새로고침해 주세요.</p>}
      <div className="home-data">
        <span ref={cap}>수의보 · 열지 않는 서곡</span>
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
