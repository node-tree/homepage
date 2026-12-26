// @ts-nocheck
// ═══════════════════════════════════════════════════════════════════════
// SignalMapPen.tsx — 이소 「마을의 신호」 3D 지도 · 새 이소 홈의 펜 그림판 (2026-12-26)
//   작가 「이것도 이소홈페이지 메인스타일로 고치는데 3D로 지금처럼 볼수 있게 하자」
//   진입: isoartlab.com/app#signal-map-3d · 작품 하나: #signal-map-3d/<id>
//   조작(3d/SignalMap3D.tsx 의 카메라 계산을 그대로 옮김): 끌기 = 돌리기 · 휠/두 손가락 = 다가가기 ·
//         Shift 끌기/두 손가락 끌기 = 옮기기 · 화살표 = 돌리기 · + − = 다가가기 · 나침반 = 북쪽 위로/휴대폰 방향
//   3d/SignalMap3D.tsx(부흥여지도와 함께 씀)는 고치지 않는다. 자료 꼴(signalMapAPI)도 그대로.
// ═══════════════════════════════════════════════════════════════════════
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useReducedMotion } from 'framer-motion';
import { GEO_SIGNAL } from '../3d/buyeoGeoSignal';
import { SIGNALS } from '../scene';
import { signalMapAPI } from '../../../../services/api';
import { useMediaSpace } from '../../../../contexts/MediaSpaceContext';
import { prepareImageForUpload } from '../../../../utils/imageResize';
import { ISO_FOLDERS } from '../../isoPhotos';
import { useKkumdarakAuth } from '../../KkumdarakAuthContext';
import { ikUrl } from '../../../../utils/ikUrl';
import { createPenKit, rng, PAPER } from './penLines';
import { buildPenCity, TOUR, LAND_NAMES, YELLOW, SIG_COLORS } from './penCity';
import { HAND } from './penHand';
import './signalmappen.css';

// 시점 — 방위각(az) · 고도각(el). az 0 = 북쪽이 화면 위.
const VIEWS = {
  iso: { az: 0.16, el: 0.62, label: '비스듬히' },
  top: { az: 0, el: 1.53, label: '위에서' },
  low: { az: 0.1, el: 0.32, label: '낮게' },
};
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
const MENU = [['/', '홈'], ['/about', '소개'], ['/program', '프로그램'], ['/diary', '마을일기'], ['/records', '마을기록'], ['/news', '마을소식']];
const TAB_TITLE = '마을의 신호 · 문화예술학교 이소';
const hashId = () => { const m = /^#signal-map-3d\/(.+)$/.exec(typeof window === 'undefined' ? '' : window.location.hash); return m ? decodeURIComponent(m[1]) : null; };

// 손글씨 한 줄(홈과 같은 손). h = 글자 높이(px)
const Hand: React.FC<{ t: string; h: number; halo?: boolean; className?: string }> = ({ t, h, halo, className }) => {
  const g = HAND[t]; if (!g) return <span className={className}>{t}</span>;
  const x0 = g.x0 - 8, w = g.w - g.x0 + 16;
  return (
    <svg className={className} viewBox={`${x0} -16 ${w} 134`} width={w * h / 100} height={134 * h / 100} role="img" aria-label={t}
      fill="none" strokeLinecap="round" strokeLinejoin="round">
      {halo && <path d={g.d} stroke="#FCFCF9" strokeWidth={26} />}
      <path d={g.d} stroke="#141414" strokeWidth={h > 40 ? 5.4 : 6.6} />
    </svg>
  );
};
// 손으로 그린 동그라미(작품의 불): 테가 조금 찌그러지고 끝이 겹친다
const ringPath = (seed, R = 7.5) => {
  const r = rng(seed), n = 13, a0 = r.u(0, 6.28), ph = r.u(0, 6.28), pts = [];
  for (let i = 0; i <= n + 1; i++) { const a = a0 + 6.2832 * i / n, k = R * (1 + 0.07 * Math.sin(2 * a + ph) + r.u(-0.035, 0.035)) * (i > n ? 0.96 : 1); pts.push([22 + k * Math.cos(a), 22 + k * 0.96 * Math.sin(a)]); }
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i]; d += `Q${p[0].toFixed(1)},${p[1].toFixed(1)} ${((p[0] + q[0]) / 2).toFixed(1)},${((p[1] + q[1]) / 2).toFixed(1)}`; }
  return d;
};

const SignalMapPen: React.FC = () => {
  const geo = GEO_SIGNAL;
  const rootRef = useRef(null);
  const bookRef = useRef(null);
  const mapRef = useRef(null);                       // 그림판(캔버스와 그 위의 표시들)
  const frameRef = useRef(null);
  const headRef = useRef(null);
  const cardRef = useRef(null);
  const needleRef = useRef(null);
  const dotRef = useRef(null);
  const leadRef = useRef(null);
  const mkRefs = useRef({});
  const nmRefs = useRef([]);
  const lastFocus = useRef(null);
  const headingRef = useRef(false);
  const [compass, setCompass] = useState('free');
  const [compassTip, setCompassTip] = useState('');
  const [touched, setTouched] = useState(false);
  const reduced = useReducedMotion();
  const [view, setView] = useState('iso');
  const [openId, setOpenId] = useState(hashId);
  const openRef = useRef(openId);
  const [overrides, setOverrides] = useState({});
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(false);
  useEffect(() => { editingRef.current = editing; }, [editing]);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState({ name: '', story: '', makers: '', photos: [] });
  const [saving, setSaving] = useState(false);
  const { authed } = useKkumdarakAuth();
  const customs = useMemo(() => (overrides._custom || []), [overrides]);
  const ORDER = useMemo(() => TOUR.map(id => SIGNALS.find(s => s.id === id)).filter(Boolean), []);
  const ALL = useMemo(() => [...ORDER, ...customs.map(c => ({ id: c.id, name: c.name, blink: [0, 1], custom: true }))], [ORDER, customs]);
  const hidden = useMemo(() => new Set(Object.keys(overrides).filter(k => k[0] !== '_' && overrides[k] && overrides[k].hidden)), [overrides]);
  const shown = useMemo(() => ORDER.filter(s => !hidden.has(s.id)), [ORDER, hidden]);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  useEffect(() => { addingRef.current = adding; }, [adding]);
  const customRef = useRef([]);
  const hiddenRef = useRef(new Set());
  useEffect(() => {
    customRef.current = (overrides._custom || []).map(c => ({ id: c.id, pos: new THREE.Vector3(c.pos[0], 6, c.pos[1]) }));
    hiddenRef.current = hidden;
  }, [overrides, hidden]);
  const open = useMemo(() => {
    const base = ALL.find(s => s.id === openId);
    if (!base) return null;
    return { ...base, ...(overrides[openId] || {}) };
  }, [ALL, openId, overrides]);
  const apiRef = useRef(null);
  const [glFailed, setGlFailed] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const listRef = useRef(null);
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 700px)').matches);
  const [coarse] = useState(() => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches);
  const tiny = narrow && typeof window !== 'undefined' && window.innerWidth <= 374;
  const nameOf = (id) => (overrides[id] && overrides[id].name) || ALL.find(s => s.id === id)?.name || id;

  useEffect(() => { signalMapAPI.get().then(o => { setOverrides(o || {}); setLoaded(true); }).catch(() => setLoaded(true)); }, []);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 700px)'); const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on); return () => mq.removeEventListener('change', on);
  }, []);
  // 탭 제목(나가면 되돌림)
  //   바깥 화면(Kkumdarak)이 같은 때 이소 기본 제목을 정하므로 그 뒤에 정한다(실제 빌드에서 덮어써졌음)
  useEffect(() => {
    let prev = null;
    const id = window.setTimeout(() => { prev = document.title; document.title = TAB_TITLE; }, 0);
    return () => { window.clearTimeout(id); if (prev !== null) document.title = prev; };
  }, []);
  // 주소: 작품을 열면 #signal-map-3d/<id>. 뒤로 가기가 이전 화면으로 가게 replaceState.
  useEffect(() => {
    openRef.current = openId;
    const want = openId ? `#signal-map-3d/${openId}` : '#signal-map-3d';
    if (window.location.hash !== want) window.history.replaceState(null, '', window.location.pathname + window.location.search + want);
  }, [openId]);
  useEffect(() => {
    const onHash = () => { if (!window.location.hash.startsWith('#signal-map-3d')) return; const id = hashId(); if (id !== openRef.current) { setOpenId(id); if (id) apiRef.current?.focus?.(id); } };
    window.addEventListener('hashchange', onHash); return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {                                              // 카드가 바뀌면 편집 폼을 새로
    setEditing(false);
    if (open) setForm({ name: open.name || '', story: open.story || '', makers: open.makers || '', photos: open.photos || [] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);
  // 없는 작품 주소로 들어오면 첫 화면으로. 관리자가 더한 마커 주소면 자료가 온 뒤 그 자리로 다가간다
  useEffect(() => {
    if (!loaded || !openId) return;
    if (!ALL.some(s => s.id === openId) || hidden.has(openId)) { setOpenId(null); return; }
    if (customs.some(c => c.id === openId)) apiRef.current?.focus?.(openId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);
  // 휴대폰에서 목록을 열면 목록 위 남은 자리에 열한 점이 다 보이게
  useEffect(() => { apiRef.current?.listView?.(listOpen); }, [listOpen]);
  // 카드를 열면 초점이 카드로, 닫으면 돌아간다
  useEffect(() => {
    if (openId && cardRef.current) cardRef.current.focus({ preventScroll: true });
    else if (!openId && lastFocus.current && document.body.contains(lastFocus.current)) { lastFocus.current.focus({ preventScroll: true }); lastFocus.current = null; }
  }, [openId]);

  const [uploading, setUploading] = useState(null);
  const { api: mediaAPI } = useMediaSpace();
  const uploadPhotos = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const stamp = Date.now(); const done = [];
    try {
      for (let i = 0; i < files.length; i += 1) {
        setUploading(`${i + 1}/${files.length}`);
        const ready = await prepareImageForUpload(files[i]);
        const ext = (ready.fileName.split('.').pop() || 'jpg').toLowerCase();
        const r = await mediaAPI.uploadFile(ready.blob, `${openId}-${stamp}-${i}.${ext}`, { folder: ISO_FOLDERS.signal, pre: ready.pre });
        done.push(r.url);
      }
    } catch (e) { alert(e.message || '업로드 실패'); }
    finally { if (done.length) setForm(f => ({ ...f, photos: [...f.photos, ...done] })); setUploading(null); }
  };
  const removePhoto = (i) => setForm(f => ({ ...f, photos: f.photos.filter((_, k) => k !== i) }));
  const saveOverrides = async (next) => { await signalMapAPI.save(next); setOverrides(next); };
  const deleteMarker = async () => {
    if (!openId) return;
    if (!window.confirm('이 마커를 지도에서 삭제할까요?')) return;
    try {
      const next = { ...overrides };
      if (customs.some(c => c.id === openId)) next._custom = customs.filter(c => c.id !== openId);
      else next[openId] = { ...(next[openId] || {}), hidden: true };
      await saveOverrides(next); setOpenId(null);
    } catch (e) { alert(e.message || '삭제 실패'); }
  };
  const saveEdit = async () => {
    setSaving(true);
    try {
      const entry = { ...(overrides[openId] || {}), story: form.story.trim(), makers: form.makers.trim() };
      delete entry.audio;
      if (form.name.trim()) entry.name = form.name.trim(); else delete entry.name;
      const photos = form.photos.map(u => (u || '').trim()).filter(Boolean);
      if (photos.length) entry.photos = photos; else delete entry.photos;
      const next = { ...overrides, [openId]: entry };
      await signalMapAPI.save(next); setOverrides(next); setEditing(false);
    } catch (e) { alert(e.message || '저장 실패'); }
    finally { setSaving(false); }
  };

  const selectView = useCallback((v) => { setView(v); setCompass('free'); apiRef.current?.toView(v); }, []);
  // 작품 고르기: 카메라가 다가가고, 노란 점이 길을 따라 먼저 간다
  const choose = useCallback((id, from) => {
    if (document.activeElement && document.activeElement !== document.body && !cardRef.current?.contains(document.activeElement)) lastFocus.current = document.activeElement;
    setListOpen(false);
    const prev = from !== undefined ? from : openRef.current;
    setOpenId(id);
    apiRef.current?.travel?.(prev, id);
  }, []);
  const close = useCallback(() => { setOpenId(null); setListOpen(false); }, []);
  const idx = open ? shown.findIndex(s => s.id === open.id) : -1;
  const nextSig = idx >= 0 ? shown[(idx + 1) % shown.length] : null;
  const prevSig = idx >= 0 ? shown[(idx - 1 + shown.length) % shown.length] : null;

  // ── 나침반(3d 판 그대로) ──
  const hasSensor = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window && coarse;
  const tipTimer = useRef(0);
  const tip = (t) => { setCompassTip(t); window.clearTimeout(tipTimer.current); tipTimer.current = window.setTimeout(() => setCompassTip(''), 2600); };
  const onCompass = async () => {
    const api = apiRef.current; if (!api) return;
    if (compass === 'heading') { headingRef.current = false; setCompass('north'); api.north(); return; }
    if (!api.isNorth() || !hasSensor) { api.north(); setCompass('north'); if (hasSensor) tip('한 번 더 누르면 휴대폰 방향으로 돌아가요'); return; }
    try {
      const D = window.DeviceOrientationEvent;
      if (D && typeof D.requestPermission === 'function' && (await D.requestPermission()) !== 'granted') { tip('방향 센서를 쓸 수 없어요'); return; }
    } catch (e) { tip('방향 센서를 쓸 수 없어요'); return; }
    headingRef.current = true; setCompass('heading'); tip('휴대폰이 향한 쪽이 위예요');
  };
  useEffect(() => {
    if (compass !== 'heading') return undefined;
    let got = false;
    const onOri = (e) => {
      if (!headingRef.current) return;
      let deg = null;
      if (typeof e.webkitCompassHeading === 'number') deg = e.webkitCompassHeading;
      else if (e.absolute && typeof e.alpha === 'number') deg = 360 - e.alpha;
      if (deg == null) return;
      got = true;
      const scr = (window.screen?.orientation?.angle) || 0;
      apiRef.current?.heading(((deg + scr) % 360) * Math.PI / 180);
    };
    const evt = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(evt, onOri);
    const t = window.setTimeout(() => { if (!got) { headingRef.current = false; setCompass('north'); tip('이 기기에서는 방향을 읽을 수 없어요'); } }, 2500);
    return () => { window.removeEventListener(evt, onOri); window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compass]);
  useEffect(() => {
    if (!apiRef.current) return;
    apiRef.current.addCustom = async (marker) => {
      try { await saveOverrides({ ...overrides, _custom: [...customs, marker] }); }
      catch (e) { alert(e.message || '마커 저장 실패'); }
    };
    apiRef.current.stopAdding = () => setAdding(false);
    apiRef.current.close = () => { if (editingRef.current) return; close(); };      // 고치는 중에는 바깥 누르기 · Esc 로 닫지 않는다
    apiRef.current.tapMark = (id) => { if (editingRef.current) return; if (openRef.current === id) close(); else choose(id); };
  });

  // ── 책 틀: 펜 겹선 + 책장 두께(장 화면의 그리는 법 그대로, 넷째 장 = 마을기록) ──
  useEffect(() => {
    const book = bookRef.current, svg = frameRef.current; if (!book || !svg) return undefined;
    const draw = () => {
      const W = book.clientWidth, H = book.clientHeight, nar = window.matchMedia('(max-width: 700px)').matches;
      const mg = nar ? 18 : 44, x0 = mg, x1 = W - mg, y0 = 1, y1 = H - 2;
      let seed = 15; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      const ln = (ax, ay, bx, by, w) => { let d = ''; const n = Math.max(5, Math.round(Math.hypot(bx - ax, by - ay) / 180)); for (let i = 0; i <= n; i++) d += (i ? 'L' : 'M') + (ax + (bx - ax) * i / n + (rnd() - 0.5) * 1.6).toFixed(1) + ',' + (ay + (by - ay) * i / n + (rnd() - 0.5) * 1.6).toFixed(1); return `<path d="${d}" stroke-width="${w}"/>`; };
      const gap = nar ? 1.15 : 2.8, N = 15, turned = 12;
      let h = ln(x0 - 2, y0, x1 + 2, y0, 1.8) + ln(x0 - 2, y1, x1 + 2, y1, 1.8);
      for (let k = 0; k <= turned; k++) h += ln(x0 - k * gap, y0 + k * 0.9, x0 - k * gap, y1 - k * 0.9, k ? 1.1 : 1.8);
      for (let k = 0; k <= N - 1 - turned; k++) h += ln(x1 + k * gap, y0 + k * 0.9, x1 + k * gap, y1 - k * 0.9, k ? 1.1 : 1.8);
      // 제목 자리의 테(그림과 글을 가르는 펜 선)
      const hd = headRef.current;
      if (hd) {
        const b = hd.getBoundingClientRect(), bb = book.getBoundingClientRect(), hx = b.right - bb.left, hy = b.bottom - bb.top;
        if (nar) h += ln(x0, hy, x1, hy, 1.4);
        else h += ln(x0, hy, hx - 10, hy + 1, 1.4) + ln(hx, y0, hx - 1, hy - 8, 1.4) + `<path d="M${hx - 12},${hy + 1} Q${hx},${hy + 1} ${hx - 1},${hy - 10}" stroke-width="1.4"/>`;
      }
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
      svg.innerHTML = h;
    };
    draw();
    const ro = new ResizeObserver(draw); ro.observe(book); if (headRef.current) ro.observe(headRef.current);
    return () => ro.disconnect();
  }, [narrow]);

  // ── 3D ──
  useEffect(() => {
    const el = mapRef.current;
    if (!el) return undefined;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
    catch (e) { setGlFailed(true); return undefined; }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.domElement.setAttribute('aria-hidden', 'true');
    el.prepend(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(PAPER);
    const kit = createPenKit();
    const city = buildPenCity(scene, kit, geo);
    const { ticks, signals } = city;
    const sigMeta = signals.map(sg => ({ ...sg, blink: (SIGNALS.find(s => s.id === sg.id)?.blink) || [800, 800], on: null }));

    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 700);
    const S0 = 72, R = 260;
    const B = geo.bounds;                              // 땅의 끝 [x0, z0, x1, z1]
    const W = () => el.clientWidth || 1200, H = () => el.clientHeight || 760;
    const isPortrait = () => W() < H() * 0.8;
    // 처음 구도에 꼭 들어야 하는 것: 작품 열한 점(+ 가로 화면은 두 다리 · 부소산)
    const mustPts = (wide) => {
      const p = sigMeta.map(s => [s.pos.x, s.pos.y + 2, s.pos.z]);
      for (const s of sigMeta) { const [gx, gz] = s.ground, r = s.rad * 0.9; p.push([gx - r, 0, gz], [gx + r, 0, gz], [gx, 0, gz - r], [gx, 0, gz + r], [gx, s.top, gz]); }   // 작품 판이 잘리지 않게
      if (wide) { for (const b of geo.bridges) p.push([b.a[0], 2, b.a[1]], [b.b[0], 2, b.b[1]]); p.push([18, 24, -64], [-8, 6, -64], [44, 4, -64], [18, 0, -78]); }
      return p;
    };
    // 화면 안쪽 여백(px): 제목 자리 등을 피해 구도를 잡는다
    const nar = () => window.innerWidth <= 700;        // CSS의 휴대폰 갈림과 같은 값
    const insets = () => (nar() ? { l: 14, r: 14, t: 40, b: 62 } : { l: 56, r: 56, t: 64, b: window.innerWidth <= 960 ? 84 : 44 });   // 휴대폰은 아래가 안내 줄 자리
    // 점들이 여백 안에 꼭 차게: 줌과 바라보는 땅의 점
    const fitTo = (az, ev, pts, ins, low = false) => {      // low: 세로로 남을 때 점들을 아래에 붙인다(위쪽은 이어지는 땅이 채운다)
      const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(ev), se = Math.sin(ev);
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const [x, y, z] of pts) { const u = x * ca - z * sa, v = y * ce - se * (x * sa + z * ca); if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
      const w = W(), h = H(), aw = w - ins.l - ins.r, ah = h - ins.t - ins.b;
      const scale = Math.min(aw / Math.max(1, u1 - u0), ah / Math.max(1, v1 - v0));     // px / 월드
      const ox = ins.l + aw / 2 - w / 2, oy = h / 2 - (ins.t + ah / 2);
      const u = (u0 + u1) / 2 - ox / scale, v = low ? v0 + (h / 2 - ins.b) / scale : (v0 + v1) / 2 - oy / scale, wq = -v / se;
      return { zoom: scale * 2 * S0 / h, cx: u * ca + wq * sa, cz: -u * sa + wq * ca };
    };
    const bestFit = (cands, pts, ins) => {          // cands = [[az, el], …] 앞의 것을 먼저 치고, 4% 넘게 커질 때만 바꾼다
      let best = null;
      for (const [az, ev] of cands) { const f = fitTo(az, ev, pts, ins); if (!best || f.zoom > best.zoom * 1.04) best = { az, el: ev, ...f }; }
      return best;
    };
    const clampZoom = (z) => Math.max(0.18, Math.min(5.2, z));
    const presetCam = (v) => {
      const port = isPortrait(), ins = insets();
      if (port && !nar() && headRef.current) ins.t = headRef.current.offsetHeight + 28;   // 세로로 긴 태블릿: 제목 자리 아래부터
      if (v === 'top') return { az: 0, el: 1.53, ...fitTo(0, 1.53, mustPts(false), ins, port) };      // 북쪽이 위(운영 화면과 같게)
      if (v === 'low') {                              // 강가에서 보는 높이. 가로 화면은 열한 점이 다 들어오게, 세로 화면은 가운데를 크게
        const f = fitTo(VIEWS.low.az, port ? 0.5 : VIEWS.low.el, mustPts(false), ins);
        return port ? { az: VIEWS.low.az, el: 0.5, zoom: f.zoom * 1.5, cx: f.cx, cz: f.cz - 26 } : { az: VIEWS.low.az, el: VIEWS.low.el, ...f };
      }
      if (port) return { az: -0.08, el: 1.18, ...fitTo(-0.08, 1.18, mustPts(false), ins, true) };
      // 가로 화면: 넓을수록 땅끝이 비지 않게, 조금 돌리거나 낮춰서 더 크게 들어가는 쪽을 고른다
      return bestFit([[VIEWS.iso.az, VIEWS.iso.el], [0.3, 0.62], [0.45, 0.6], [0.3, 0.52], [0.5, 0.5], [0.65, 0.5], [0.0, 0.55]], mustPts(true), ins);
    };
    let userZoomed = false, preset = 'iso';
    const c0 = presetCam('iso');
    const st = { az: c0.az, el: c0.el, zoom: clampZoom(c0.zoom), cx: c0.cx, cz: c0.cz };
    const target = { ...st };
    const zoomMin = () => Math.min(0.5, clampZoom(presetCam(preset).zoom));
    const applyCam = () => {
      const ce = Math.cos(st.el), se = Math.sin(st.el);
      cam.position.set(st.cx + R * ce * Math.sin(st.az), R * se, st.cz + R * ce * Math.cos(st.az));
      cam.up.set(0, 1, 0);
      cam.lookAt(st.cx, 0, st.cz);
      const asp = W() / H(), S = S0 / st.zoom;
      cam.left = -S * asp; cam.right = S * asp; cam.top = S; cam.bottom = -S;
      cam.updateProjectionMatrix();
      const pxu = H() * st.zoom / (2 * S0);            // 화면 px / 월드 1
      kit.shared.uHalf.value.set(W() * dpr / 2, H() * dpr / 2);
      kit.shared.uDpr.value = dpr;
      kit.shared.uW.value = Math.max(0.72, Math.min(1.9, Math.pow(pxu / 6.5, 0.35)));
    };
    // ── 옮기기 막기: 화면 가운데가 땅(여유 20) 안에 있게. 돌리기 · 눈높이 · 확대로는 중심이 움직이지 않는다 ──
    const PAN_M = 20;
    let panAz = NaN, panW = [0, 0];
    const contentBox = (az) => {                       // 보는 방향으로 잰 땅의 앞 · 뒤 끝(카드 구도에서 씀)
      if (Math.abs(az - panAz) < 1e-4) return;
      panAz = az;
      const ca = Math.cos(az), sa = Math.sin(az);
      let w0 = Infinity, w1 = -Infinity;
      for (let i = 0; i < 4; i++) { const x = (i & 1) ? B[2] : B[0], z = (i & 2) ? B[3] : B[1], w = x * sa + z * ca; if (w < w0) w0 = w; if (w > w1) w1 = w; }
      panW = [w0, w1];
    };
    let freeFocus = false;
    const clampPan = () => {
      if (freeFocus) return;
      target.cx = Math.max(B[0] - PAN_M, Math.min(B[2] + PAN_M, target.cx));
      target.cz = Math.max(B[1] - PAN_M, Math.min(B[3] + PAN_M, target.cz));
    };
    const panBy = (dx, dy) => {
      const S = S0 / target.zoom, perPx = (S * 2) / H();
      const sa = Math.sin(target.az), ca = Math.cos(target.az), fs = Math.max(0.25, Math.sin(target.el));
      target.cx -= (dx * ca - (dy / fs) * -sa) * perPx;
      target.cz -= (dx * -sa - (dy / fs) * -ca) * perPx;
      clampPan();
    };
    const setPreset = (v) => { preset = v; freeFocus = false; headingRef.current = false; userZoomed = false; const c = presetCam(v); target.az = st.az + wrapPi(c.az - st.az); target.el = c.el; target.zoom = clampZoom(c.zoom); target.cx = c.cx; target.cz = c.cz; };
    // 화면의 한 점(가운데에서 px 만큼 떨어진 곳)에 땅의 점 g 가 오게 하는 카메라 중심
    const centerFor = (g, ox, oy, zoom, az, ev) => {
      const perPx = (S0 / zoom * 2) / H(), u = ox * perPx, wq = oy * perPx / Math.max(0.2, Math.sin(ev)), ca = Math.cos(az), sa = Math.sin(az);
      return [g[0] - (u * ca + wq * sa), g[1] - (-u * sa + wq * ca)];
    };
    // 노란 점
    const dot = { path: null, t0: 0, dur: 0, at: null, show: false };
    let camTimer = 0;
    const focus = (id) => {
      const hit = sigMeta.find(s => s.id === id) || customRef.current.find(c => c.id === id);
      if (!hit) return;
      userZoomed = true;
      const nr = nar();
      target.zoom = Math.max(target.zoom, nr ? 2.1 * H() / 600 : 2.8);       // 2판: 고른 작품이 1.4배쯤 더 크게
      // 카드가 가리는 자리를 빼고 남은 자리의 가운데에(휴대폰은 위 절반, 데스크톱은 카드 왼쪽)
      const ox = nr ? 0 : -Math.min(210, W() * 0.16), oy = nr ? -H() * 0.26 : 10;
      const py = hit.pos.y * Math.cos(target.el) * (H() * target.zoom / (2 * S0));   // 높이만큼 화면에서 올라간 px
      const [cx, cz] = centerFor([hit.pos.x, hit.pos.z], ox, oy + py * 0.5, target.zoom, target.az, target.el);
      target.cx = cx; target.cz = cz; freeFocus = true;
      if (!nr) {                                     // 지도 아래쪽이 빈 종이로 남지 않게(남쪽 땅끝보다 더 내려가지 않는다)
        contentBox(target.az);
        const ca = Math.cos(target.az), sa = Math.sin(target.az), hw = Math.min(S0 / target.zoom / Math.sin(Math.max(0.06, target.el)), R * 0.9);
        const u = target.cx * ca - target.cz * sa, w = Math.min(target.cx * sa + target.cz * ca, panW[1] - hw + 2);
        target.cx = u * ca + w * sa; target.cz = -u * sa + w * ca;
      }
    };
    apiRef.current = {
      toView: setPreset, focus,
      listView: (on) => {
        if (!nar()) return;
        if (!on) { if (!openRef.current) setPreset(preset); return; }
        const cands = []; for (let a = -3.0; a < 3.1; a += 0.3) cands.push([a, 1.1]);
        const f = bestFit(cands, mustPts(false), { l: 26, r: 26, t: 30, b: H() * 0.62 + 20 });
        freeFocus = true; userZoomed = true;
        target.az = st.az + wrapPi(f.az - st.az); target.el = f.el; target.zoom = clampZoom(f.zoom); target.cx = f.cx; target.cz = f.cz;
      },
      addCustom: null, stopAdding: null, close: null,
      north: () => { headingRef.current = false; target.az = target.az - wrapPi(target.az); clampPan(); },
      isNorth: () => Math.abs(wrapPi(st.az)) < 0.03,
      heading: (h) => { target.az = target.az + wrapPi(-h - target.az); clampPan(); },
      // 다음 작품으로: 노란 점이 길을 따라 먼저 가고 카메라가 뒤따른다
      travel: (from, to) => {
        window.clearTimeout(camTimer);
        const hit = sigMeta.find(s => s.id === to);
        if (!hit) { focus(to); dot.show = false; return; }
        const path = from && from !== to ? city.pathBetween(from, to) : [];
        if (reduced || path.length < 2) { dot.path = null; dot.at = [hit.ground[0], 0.4, hit.ground[1]]; dot.show = true; focus(to); return; }
        const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2]));
        dot.path = { pts: path, cum }; dot.t0 = performance.now(); dot.dur = Math.max(900, Math.min(1700, 700 + cum[cum.length - 1] * 9)); dot.show = true;
        camTimer = window.setTimeout(() => focus(to), 380);
      },
      hideDot: () => { dot.show = false; },
    };
    applyCam();

    // ── 조작 ──
    const ptrs = new Map();
    let pinch0 = 0, zoom0 = 1, downPt = null, downMk = null;
    const isUi = (t) => !!(t.closest && t.closest('[data-ui], .smp-card, .smp-list'));
    const down = (e) => {
      if (isUi(e.target)) return;
      setTouched(true); freeFocus = false;
      downPt = { x: e.clientX, y: e.clientY };
      const mk = e.target.closest && e.target.closest('.smp-mk'); downMk = mk ? mk.getAttribute('data-id') : null;
      el.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = target.zoom; }
    };
    const move = (e) => {
      const prev = ptrs.get(e.pointerId);
      if (!prev) return;
      const cur = { x: e.clientX, y: e.clientY }, dx = cur.x - prev.x, dy = cur.y - prev.y;
      if (ptrs.size === 1) {
        if (e.shiftKey) panBy(dx, dy);
        else {
          if (headingRef.current) { headingRef.current = false; setCompass('free'); }
          target.az -= dx * 0.0052;
          target.el = Math.max(0.1, Math.min(1.53, target.el + dy * 0.004));
          clampPan(); setView('custom');
        }
      } else if (ptrs.size === 2) {
        const pts = [...ptrs.values()];
        ptrs.set(e.pointerId, cur);
        const pts2 = [...ptrs.values()];
        const d1 = Math.hypot(pts2[0].x - pts2[1].x, pts2[0].y - pts2[1].y);
        if (pinch0) { userZoomed = true; target.zoom = Math.max(zoomMin(), Math.min(5.2, zoom0 * (d1 / pinch0))); clampPan(); }
        panBy((pts2[0].x + pts2[1].x) / 2 - (pts[0].x + pts[1].x) / 2, (pts2[0].y + pts2[1].y) / 2 - (pts[0].y + pts[1].y) / 2);
        return;
      }
      ptrs.set(e.pointerId, cur);
    };
    const up = (e) => {
      const tap = downPt && Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) < 6 && ptrs.has(e.pointerId);
      if (tap && downMk) apiRef.current?.tapMark?.(downMk);
      else if (tap && addingRef.current) {
        const r = el.getBoundingClientRect();
        const nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = -((e.clientY - r.top) / r.height) * 2 + 1;
        const p0 = new THREE.Vector3(nx, ny, -1).unproject(cam), p1 = new THREE.Vector3(nx, ny, 1).unproject(cam);
        const dir = p1.sub(p0), t = -p0.y / (dir.y || 1e-6);
        const gx = p0.x + dir.x * t, gz = p0.z + dir.z * t;
        const name = window.prompt('새 마커 이름');
        if (name && name.trim()) apiRef.current?.addCustom({ id: `custom-${Date.now().toString(36)}`, name: name.trim(), pos: [Math.round(gx * 10) / 10, Math.round(gz * 10) / 10] });
        apiRef.current?.stopAdding();
      } else if (tap && openRef.current) apiRef.current?.close?.();    // 바깥을 누르면 카드가 닫힌다
      ptrs.delete(e.pointerId); pinch0 = 0; downPt = null; downMk = null;
    };
    const wheel = (e) => {
      if (isUi(e.target)) return;
      e.preventDefault(); setTouched(true);
      userZoomed = true; freeFocus = false;
      target.zoom = Math.max(zoomMin(), Math.min(5.2, target.zoom * Math.exp(-e.deltaY * 0.0014)));
      clampPan();
    };
    const key = (e) => {
      const tg = e.target;
      if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return;
      if (e.key === 'Escape') { apiRef.current?.close?.(); return; }
      if (tg && tg.closest && tg.closest('.smp-card, .smp-list')) return;
      const k = e.key;
      if (k === 'ArrowLeft') target.az += 0.14; else if (k === 'ArrowRight') target.az -= 0.14;
      else if (k === 'ArrowUp') target.el = Math.min(1.53, target.el + 0.08); else if (k === 'ArrowDown') target.el = Math.max(0.1, target.el - 0.08);
      else if (k === '+' || k === '=') target.zoom = Math.min(5.2, target.zoom * 1.18);
      else if (k === '-' || k === '_') target.zoom = Math.max(zoomMin(), target.zoom / 1.18);
      else return;
      e.preventDefault(); userZoomed = true; freeFocus = false; setTouched(true);
      if (k.startsWith('Arrow')) { setView('custom'); if (headingRef.current) { headingRef.current = false; setCompass('free'); } }
      clampPan();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    const root = rootRef.current;
    root.addEventListener('keydown', key);

    const onResize = () => {
      renderer.setSize(el.clientWidth, el.clientHeight);
      if (!userZoomed) { const c = presetCam(preset); st.az = target.az = c.az; st.el = target.el = c.el; st.zoom = target.zoom = clampZoom(c.zoom); st.cx = target.cx = c.cx; st.cz = target.cz = c.cz; }
      applyCam();
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(el);

    // ── 루프 ──
    let raf = 0, running = true, frames = 0, tPrev = 0;
    const v3 = new THREE.Vector3();
    const proj = (x, y, z) => { v3.set(x, y, z).project(cam); return [(v3.x * 0.5 + 0.5) * W(), (-v3.y * 0.5 + 0.5) * H()]; };
    const MK = 34;                                      // 동그라미끼리 이만큼은 떨어지게(보이는 지름 15~16px, 누르는 자리 44px)
    const disp = {};
    const nmState = LAND_NAMES.map(() => false);
    const nmPos = [], dirSel = {};
    let lastMarks = [];
    const NM_OFFS = [[0, 0], [0, -30], [0, 30], [38, 0], [-38, 0], [0, -55], [0, 55], [55, -30], [-55, -30], [55, 30], [-55, 30], [0, -82], [0, 82], [84, 0], [-84, 0]];
    // 읍 · 면 이름은 제 땅 안의 빈 자리에만 놓는다: [가운데 x, z, 서, 북, 동, 남]. 가운데에서 가까운 자리부터
    const AREA_AT = Object.fromEntries(Object.entries({ 부여읍: [8, 0, -28, -42, 58, 44], 규암면: [-82, -30, -96, -62, -62, 30], 장암면: [2, 100, -66, 82, 62, 126] }).map(([k, [mx, mz, x0, z0, x1, z1]]) => {
      const q = []; for (let x = x0; x <= x1; x += 5) for (let z = z0; z <= z1; z += 4) q.push([x, z]);
      return [k, q.sort((a, b) => Math.hypot(a[0] - mx, a[1] - mz) - Math.hypot(b[0] - mx, b[1] - mz))];
    }));
    const stat = { fps: 0, calls: 0, tris: 0 };
    const frame = (t) => {
      if (!running) return;
      let mv = false;
      for (const k of ['az', 'el', 'zoom', 'cx', 'cz']) { const d = target[k] - st[k]; if (Math.abs(d) > 1e-4) { st[k] += reduced ? d : d * 0.16; mv = true; } }
      if (mv) applyCam();
      if (needleRef.current) needleRef.current.style.transform = `rotate(${st.az}rad)`;
      if (!reduced) for (const tick of ticks) tick(t);
      const w = W(), h = H(), pxu = h * st.zoom / (2 * S0);
      // 제목 자리(가로 화면에서 그림 위에 얹힘)
      const hbr = headRef.current && !nar() ? headRef.current.getBoundingClientRect() : null, ebr = hbr ? el.getBoundingClientRect() : null;
      const headBox = hbr ? [hbr.left - ebr.left, hbr.top - ebr.top, hbr.width + 10, hbr.height + 10] : null;
      // 카드 · 목록이 덮는 자리
      let cover = null;
      const cv = cardRef.current || listRef.current;
      if (cv) { const cb = cv.getBoundingClientRect(), eb0 = el.getBoundingClientRect(); cover = [cb.left - eb0.left - 6, cb.top - eb0.top - 6, cb.width + 12, cb.height + 12]; }
      // 판이 화면 밖이거나 제목 · 카드에 가린 작품은 동그라미도 띄우지 않는다(엉뚱한 자리에 뜨지 않게). 고른 작품은 늘 띄운다
      const within = (x, y, o) => !!o && x > o[0] && x < o[0] + o[2] && y > o[1] && y < o[1] + o[3];
      const unseen = (x, y) => x < 0 || x > w || y < 0 || y > h || within(x, y, headBox) || within(x, y, cover);
      // 작품의 불: 색과 박자는 그대로. 3D 전구와 손으로 그린 동그라미가 같이 깜박인다
      const marks = [], ghosts = [];
      for (const sg of sigMeta) {
        const [on, off] = sg.blink, lit = reduced ? true : (t % (on + off)) < on;
        if (lit !== sg.on) {
          sg.on = lit;
          sg.bulb.userData.mesh.material.color.set(lit ? sg.color : PAPER);
          const m = mkRefs.current[sg.id]; if (m) m.style.setProperty('--lit', lit ? hex(sg.color) : '#FCFCF9');     // 꺼지면 종이색 속 + 먹 테
        }
        if (hiddenRef.current.has(sg.id)) continue;
        const [x, y] = proj(sg.pos.x, sg.pos.y, sg.pos.z);                 // 작품의 불(3D)
        const [gx, gy] = proj(sg.ground[0], sg.top * 0.5, sg.ground[1]);   // 작품 판의 가운데
        if (sg.id !== openRef.current && unseen(gx, gy)) { const m = mkRefs.current[sg.id]; if (m) m.style.visibility = 'hidden'; delete disp[sg.id]; ghosts.push({ q: sg.foot.map(([fx, fz]) => proj(fx, 0, fz)) }); continue; }
        // 판의 실제 네 귀(화면) · 그 둘레 상자(꼭대기까지)
        const q = sg.foot.map(([fx, fz]) => proj(fx, 0, fz)), tY = proj(sg.ground[0], sg.h, sg.ground[1])[1];
        const x0 = Math.min(q[0][0], q[1][0], q[2][0], q[3][0]), x1 = Math.max(q[0][0], q[1][0], q[2][0], q[3][0]), y1 = Math.max(q[0][1], q[1][1], q[2][1], q[3][1]), y0 = Math.min(q[0][1], q[1][1], q[2][1], q[3][1], tY);
        marks.push({ id: sg.id, ax: x, ay: y, gx, gy, rad: sg.half * pxu, q, bb: [x0, y0, x1 - x0, y1 - y0] });
      }
      for (const cm of customRef.current) { if (hiddenRef.current.has(cm.id)) continue; const [x, y] = proj(cm.pos.x, cm.pos.y, cm.pos.z); marks.push({ id: cm.id, ax: x, ay: y, gx: x, gy: y, rad: 0 }); }
      // 동그라미는 작품 판 바깥에 띄운다. 바라는 방향 = 바로 위. 이음선이 남의 판 위를 지나거나
      // 동그라미가 제목 자리 · 그림판 끝에 걸치면 방향 열두 개 · 길이 셋을 견줘 가까운 것을 고르고, 한 번 고른 쪽은 지킨다
      // 점이 판(볼록 네모) 안인가. mg만큼 넉넉하게 본다
      const inQ = (px, py, o, mg) => {
        const q = o.q, cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2, d = Math.hypot(px - cx, py - cy);
        if (d > mg) { px = cx + (px - cx) * (d - mg) / d; py = cy + (py - cy) * (d - mg) / d; } else return true;
        let sg = 0;
        for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = (b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]); if (c !== 0) { if (sg && (c > 0) !== (sg > 0)) return false; sg = c; } }
        return true;
      };
      const okSeg = (m, ux, uy, L) => {
        const tx = m.ax + ux * L, ty = m.ay + uy * L;
        if (tx < 16 || tx > w - 16 || ty < 16 || ty > h - 16) return false;
        if (headBox && tx > headBox[0] - 14 && tx < headBox[0] + headBox[2] + 14 && ty > headBox[1] - 14 && ty < headBox[1] + headBox[3] + 14) return false;
        for (const o of [...marks, ...ghosts]) {
          if (o === m || !o.q) continue;
          for (let t = 0.3; t <= 1.001; t += 0.1) if (inQ(m.ax + ux * L * t, m.ay + uy * L * t, o, t > 0.95 ? 12 : 3)) return false;
        }
        return true;
      };
      // 불이 화면에서 남의 판 위에 겹쳐 보이면(뒤 작품에 가려 헷갈린다) 이음선은 제 판 한가운데에서 나온다
      for (const m of marks) if (m.q && marks.some(o => o !== m && o.q && inQ(m.ax, m.ay, o, 0))) { m.ax = (m.q[0][0] + m.q[2][0]) / 2; m.ay = (m.q[0][1] + m.q[2][1]) / 2; }
      for (const m of marks) {
        const pa = -Math.PI / 2, lead = Math.max(26, Math.min(64, m.rad * 1.1 + 20));
        let best = null;
        for (let k = 0; k < 12; k++) {
          const a = pa + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 6;
          for (const l of [1, 1.5, 2.2]) { const ex = m.ax + Math.cos(a) * lead * l, ey = m.ay + Math.sin(a) * lead * l, cost = Math.ceil(k / 2) + (l - 1) * 2 + (m.q && inQ(ex, ey, m, 6) ? 2.5 : 0); if ((!best || cost < best.cost) && okSeg(m, Math.cos(a), Math.sin(a), lead * l)) best = { a, l, k, cost }; }
        }
        if (!best) best = { a: pa, l: 1, k: 0, cost: 99 };
        // 고른 쪽이 아직 괜찮으면 지키고, 눈에 띄게 나은 쪽이 생겼을 때만 바꾼다
        let sel = dirSel[m.id];
        const selA = sel ? pa + (sel.k % 2 ? 1 : -1) * Math.ceil(sel.k / 2) * Math.PI / 6 : 0;
        if (!sel || !okSeg(m, Math.cos(selA), Math.sin(selA), lead * sel.l) || best.cost < sel.cost - 1.4) sel = dirSel[m.id] = best;
        sel.a = pa + (sel.k % 2 ? 1 : -1) * Math.ceil(sel.k / 2) * Math.PI / 6;
        m.ux = Math.cos(sel.a); m.uy = Math.sin(sel.a);
        m.tx = m.ax + m.ux * lead * sel.l; m.ty = m.ay + m.uy * lead * sel.l; m.x = m.tx; m.y = m.ty;
      }
      for (let it = 0; it < 16; it++) {
        for (let i = 0; i < marks.length; i++) for (let j = i + 1; j < marks.length; j++) {
          const a = marks[i], b = marks[j]; let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
          if (d >= MK) continue;
          if (d < 0.01) { dx = 1; dy = 0.3 * (i - j); d = Math.hypot(dx, dy); }
          const k = (MK - d) / 2 * 0.6; a.x -= dx / d * k; a.y -= dy / d * k; b.x += dx / d * k; b.y += dy / d * k;
        }
        // 다른 작품의 불 위에는 놓이지 않게
        for (const a of marks) for (const b of marks) { if (a === b) continue; const dx = a.x - b.ax, dy = a.y - b.ay, d = Math.hypot(dx, dy); if (d < 22 && d > 0.01) { a.x += dx / d * (22 - d) * 0.5; a.y += dy / d * (22 - d) * 0.5; } }
        // 다른 작품의 판 위에도 놓이지 않게
        for (const a of marks) for (const b of marks) {
          if (a === b || !b.q || !inQ(a.x, a.y, b, 11)) continue;
          const dx = a.x - b.gx, dy = a.y - b.gy, d = Math.hypot(dx, dy) || 1; a.x += dx / d * 3; a.y += dy / d * 3;
        }
        for (const m of marks) { m.x += (m.tx - m.x) * 0.05; m.y += (m.ty - m.y) * 0.05; }
      }
      lastMarks = marks;
      // 동그라미는 제목 자리 · 그림판 끝 밖으로만
      for (const m of marks) {
        if (m.ax < 0 || m.ax > w || m.ay < 0 || m.ay > h) continue;   // 화면 밖 작품의 동그라미는 끌어들이지 않는다
        m.x = Math.max(14, Math.min(w - 14, m.x)); m.y = Math.max(14, Math.min(h - 14, m.y));
        if (headBox && m.x > headBox[0] - 12 && m.x < headBox[0] + headBox[2] + 12 && m.y > headBox[1] - 12 && m.y < headBox[1] + headBox[3] + 12) {
          const toR = headBox[0] + headBox[2] + 12 - m.x, toB = headBox[1] + headBox[3] + 12 - m.y;
          if (toB <= toR) m.y += toB; else m.x += toR;
        }
      }
      const hits = (bx, o) => bx[0] < o[0] + o[2] && bx[0] + bx[2] > o[0] && bx[1] < o[1] + o[3] && bx[1] + bx[3] > o[1];
      let lead = '';
      for (const m of marks) {
        const e = mkRefs.current[m.id]; if (!e) continue;
        const p = disp[m.id] || (disp[m.id] = { x: m.x, y: m.y, side: '', hide: null, nw: 0 });
        p.x += (m.x - p.x) * 0.5; p.y += (m.y - p.y) * 0.5;                 // 벌어짐이 튀지 않게
        const off = p.x < -40 || p.x > w + 40 || p.y < -40 || p.y > h + 40;
        e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
        e.style.visibility = off ? 'hidden' : 'visible';
        // 이름: 다른 작품 판 위에 놓이지 않는 쪽으로. 카드 · 목록 · 그림판 끝에 걸치면 통째로 숨긴다
        if (!p.nw || frames === 0) p.nw = (e.lastElementChild && e.lastElementChild.offsetWidth) || p.nw || 90;   // 글꼴이 늦게 와도 다시 잰다
        const boxR = [p.x + 12, p.y - 13, p.nw + 6, 26], boxL = [p.x - 18 - p.nw, p.y - 13, p.nw + 6, 26];
        const busy = (bx) => { let n = 0; for (const o of marks) if (o !== m && o.bb && hits(bx, o.bb)) n++; return n; };
        const nR = busy(boxR), nL = busy(boxL);
        const bad = (nb) => !!(cover && hits(nb, cover)) || nb[0] < 2 || nb[0] + nb[2] > w - 2;
        const bL = bad(boxL), bR = bad(boxR);
        const side = bL !== bR ? (bL ? 'r' : 'l') : nR === nL ? (m.ux < -0.25 ? 'l' : 'r') : nL < nR ? 'l' : 'r';
        if (side !== p.side) { p.side = side; e.classList.toggle('is-left', side === 'l'); }
        // 고른 작품의 이름이 다른 작품 판 위에 놓일 수밖에 없으면 숨긴다(이름은 카드에 있다)
        const hide = (bL && bR) || (m.id === openRef.current && (side === 'l' ? nL : nR) > 0);
        if (hide !== p.hide) { p.hide = hide; e.classList.toggle('no-name', hide); }
        const dd = Math.hypot(p.x - m.ax, p.y - m.ay);
        if (dd > 12 && !off) { const ux = (p.x - m.ax) / dd, uy = (p.y - m.ay) / dd; lead += `M${m.ax.toFixed(1)},${m.ay.toFixed(1)}Q${(m.ax + ux * dd * 0.5 - uy * 2).toFixed(1)},${(m.ay + uy * dd * 0.5 + ux * 2).toFixed(1)} ${(p.x - ux * 8.5).toFixed(1)},${(p.y - uy * 8.5).toFixed(1)}`; }
      }
      if (leadRef.current && leadRef.current.getAttribute('d') !== lead) leadRef.current.setAttribute('d', lead);
      // 땅 이름(손글씨): 매 프레임 집 · 나무 · 작품 판의 화면 자리를 상자로 두고, 이름마다 둘레 몇 자리에서 빈 곳을 고른다.
      //   한 번 고른 쪽은 막힐 때까지 지키고 옮길 때는 미끄러진다. 1급(읍 · 면 · 강)은 옮겨서라도 보이고 2급은 빈 곳이 없으면 숨는다.
      const fixed = marks.map(m => [disp[m.id] ? disp[m.id].x - 12 : m.x - 12, disp[m.id] ? disp[m.id].y - 12 : m.y - 12, 24, 24]);
      if (cover) fixed.push(cover);
      if (headBox) fixed.push(headBox);
      for (const m of marks) { const d = disp[m.id]; if (!d) continue; for (const t of [0.3, 0.62]) fixed.push([m.ax + (d.x - m.ax) * t - 8, m.ay + (d.y - m.ay) * t - 8, 16, 16]); }   // 이음선 위에도 이름을 놓지 않는다
      const obs = [];
      for (const [ox, oy0, oz, oh, or] of city.obstacles) {
        const [bx, by] = proj(ox, oy0, oz);
        if (bx < -60 || bx > w + 60 || by < -40 || by > h + 140) continue;
        const ty = Math.min(by, proj(ox, oy0 + oh, oz)[1]), rw = or * pxu, rv = rw * Math.max(0.3, Math.sin(st.el));   // 내려다볼수록 바닥 넓이가 크게 보인다
        obs.push([bx - rw, ty - rv * 0.6, rw * 2, by - ty + rv * 1.6]);
      }
      for (const m of marks) if (m.bb) obs.push(m.bb);
      const water = [];
      for (const [lx, lz] of city.waterPts) { const q = proj(lx, 0, lz); if (q[0] > -40 && q[0] < w + 40 && q[1] > -40 && q[1] < h + 40) water.push([q[0] - 4.5 * pxu, q[1] - 2.6 * pxu, 9 * pxu, 5.2 * pxu]); }
      const soft = [];
      for (const [lx, lz] of city.linePts) { const q = proj(lx, 0, lz); if (q[0] > 0 && q[0] < w && q[1] > 0 && q[1] < h) soft.push(q); }
      const onLine = (b) => { for (const q of soft) if (q[0] > b[0] - 2 && q[0] < b[0] + b[2] + 2 && q[1] > b[1] - 2 && q[1] < b[1] + b[3] + 2) return true; return false; };
      const across = (a, c) => {      // 물건과 이름 사이에 길 · 둑 선이 지나가는지
        const dx = c[0] - a[0], dy = c[1] - a[1], L = dx * dx + dy * dy || 1;
        for (const q of soft) { const u = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L; if (u > 0.3 && u < 1 && Math.hypot(a[0] + u * dx - q[0], a[1] + u * dy - q[1]) < 2.6 * pxu) return true; }
        return false;
      };
      const placed = [], nf = Math.max(1, Math.min(2.4, pxu / 6.5));   // 다가가면 집도 커지므로 옮기는 폭도 넓힌다
      const hitAny = (bx, list) => { for (const o of list) if (hits(bx, o)) return true; return false; };
      LAND_NAMES.forEach(([text, x, z, y, rank, alts], i) => {
        const e = nmRefs.current[i]; if (!e) return;
        const bw = e.clientWidth, bh = e.clientHeight, sp = nmPos[i] || (nmPos[i] = { k: 0, ox: 0, oy: 0 });
        let cands;
        const thing = city.things[text]; let allow = null, cost = null;
        if (alts) cands = alts.map(([qx, qz]) => proj(qx, 0, qz));                // 강 글자: 강을 따라 옮겨 간다
        else if (thing) {                                                       // 물건 이름: 그 물건에 붙은 자리(아래 · 위 · 오른쪽 · 왼쪽)에만. 없으면 숨긴다
          const [tx, tz, tr, th] = thing, [gx, gy] = proj(tx, 0, tz), top = proj(tx, th, tz)[1], rw = tr * pxu, rv = rw * Math.max(0.3, Math.sin(st.el));
          cands = []; cost = [];
          for (const g of [5, 14, 24, 34]) {
            const dn = gy + rv + bh * 0.4 + g, up = top - bh * 0.4 - g - rv * 0.3, rt = gx + rw + bw / 2 + g, lt = gx - rw - bw / 2 - g, my = (gy + top) / 2;
            cands.push([gx, dn], [rt, my], [lt, my], [rt, my + bh], [lt, my + bh], [rt, my - bh], [lt, my - bh], [rt, my + bh * 1.6], [lt, my + bh * 1.6], [gx, up], [gx + bw * 0.5, dn], [gx - bw * 0.5, dn], [gx + bw * 0.5, up], [gx - bw * 0.5, up],
              [rt, my + bh * 0.45], [lt, my + bh * 0.45], [rt, my - bh * 0.45], [lt, my - bh * 0.45]);
            while (cost.length < cands.length) cost.push(g);
          }
          // 다른 작품이나 다른 물건에 더 가까운 자리는 뺀다(그것의 이름으로 읽히므로)
          const others = marks.map(m => [m.gx, m.gy]);
          for (const [n2, o2] of Object.entries(city.things)) if (n2 !== text) others.push(proj(o2[0], o2[3] / 2, o2[1]));
          const oy = (gy + top) / 2; allow = cands.map(c => { const d0 = Math.hypot(c[0] - gx, c[1] - oy); return !others.some(o => Math.hypot(c[0] - o[0], c[1] - o[1]) < d0 * 1.1); });
        }
        else if (AREA_AT[text]) cands = AREA_AT[text].map(([qx, qz]) => proj(qx, 0, qz));
        else {
          let a0;
          const hill = city.hills[text];
          if (hill) { const fx = hill[0] + Math.sin(st.az) * hill[2] * 0.56, fz = hill[1] + Math.cos(st.az) * hill[3] * 0.56; a0 = proj(fx, city.hillH(fx, fz) * 0.96, fz); }   // 산 이름: 보는 쪽 비탈 위
          else a0 = proj(x, y, z);
          cands = NM_OFFS.map(([dx, dy]) => [a0[0] + dx * nf, a0[1] + dy * nf]);
        }
        const boxAt = (c) => [c[0] - bw / 2, c[1] - bh * 0.4, bw, bh * 0.8];
        const inView = (b) => b[0] > 4 && b[0] + b[2] < w - 4 && b[1] > 2 && b[1] + b[3] < h - 2;
        const free = (b) => inView(b) && !hitAny(b, fixed) && !hitAny(b, placed) && !hitAny(b, obs) && (alts || !hitAny(b, water));
        let show = rank === 1 || pxu > 5.2, k = Math.min(sp.k, cands.length - 1);
        const clean = (b) => free(b) && (alts || !onLine(b));
        const can = (q) => !allow || allow[q];
        if (show && !(can(k) && clean(boxAt(cands[k])))) {
          k = -1;
          if (cost) {      // 물건 이름: 가까운 자리 먼저. 길 선 위와 길 건너편은 멀리 있는 셈으로 친다(글자 둘레의 종이색이 선을 끊는다)
            const [tx, tz] = thing, tp = proj(tx, thing[3] / 2, tz); let best = 1e9;
            for (let q = 0; q < cands.length; q++) {
              if (!can(q)) continue;
              const b = boxAt(cands[q]); if (!free(b)) continue;
              const v = cost[q] + (onLine(b) ? 24 : across(tp, cands[q]) ? 30 : 0); if (v < best) { best = v; k = q; }
            }
          } else {
          for (let q = 0; q < cands.length; q++) if (can(q) && clean(boxAt(cands[q]))) { k = q; break; }
          if (k < 0) for (let q = 0; q < cands.length; q++) if (can(q) && free(boxAt(cands[q]))) { k = q; break; }   // 선 위는 집 위보다 낫다
          }
          if (k < 0) { show = false; k = Math.min(sp.k, cands.length - 1); }
        }
        sp.k = k;
        const tox = cands[k][0] - cands[0][0], toy = cands[k][1] - cands[0][1];
        if (!nmState[i] || reduced) { sp.ox = tox; sp.oy = toy; } else { sp.ox += (tox - sp.ox) * 0.14; sp.oy += (toy - sp.oy) * 0.14; }
        const fx = cands[0][0] + sp.ox, fy = cands[0][1] + sp.oy;
        if (show) { const b = boxAt([fx, fy]); placed.push([b[0] - 16, b[1], b[2] + 32, b[3]]); }      // 이름끼리 나란히 붙어 한 낱말로 읽히지 않게
        e.style.transform = `translate(${(fx - bw / 2).toFixed(1)}px,${(fy - bh / 2).toFixed(1)}px)`;
        if (show !== nmState[i]) { nmState[i] = show; e.style.opacity = show ? '1' : '0'; }
      });
      // 노란 점
      if (dotRef.current) {
        let p = dot.at;
        if (dot.path) {
          const u0 = Math.min(1, (performance.now() - dot.t0) / dot.dur), u = u0 < 0.5 ? 2 * u0 * u0 : 1 - Math.pow(-2 * u0 + 2, 2) / 2;
          const { pts, cum } = dot.path, d = u * cum[cum.length - 1];
          let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
          const f = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]), a = pts[i - 1], b = pts[i];
          p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
          if (u0 >= 1) { dot.at = p; dot.path = null; }
        }
        if (dot.show && p && openRef.current) { const [sx, sy] = proj(p[0], p[1], p[2]); dotRef.current.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`; dotRef.current.style.opacity = '1'; }
        else dotRef.current.style.opacity = '0';
      }
      if (root) root.classList.toggle('smp--near', pxu > 9.5);
      renderer.render(scene, cam);
      frames++;
      if (t - tPrev > 1000) { stat.fps = Math.round(frames * 1000 / (t - tPrev)); stat.calls = renderer.info.render.calls; stat.tris = renderer.info.render.triangles; frames = 0; tPrev = t; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const onVis = () => { if (document.hidden) { running = false; cancelAnimationFrame(raf); } else if (!running) { running = true; raf = requestAnimationFrame(frame); } };
    document.addEventListener('visibilitychange', onVis);
    // 주소로 들어온 작품
    if (openRef.current) { const id = openRef.current; const hit = sigMeta.find(s => s.id === id); if (hit) { dot.at = [hit.ground[0], 0.4, hit.ground[1]]; dot.show = true; focus(id); st.zoom = target.zoom; st.cx = target.cx; st.cz = target.cz; applyCam(); } }
    if (/[?&]s3ddebug/.test(window.location.search)) window.__penmap = { st, target, stat, city, renderer, marks: () => lastMarks.map(m => [m.id, Math.round(m.ax), Math.round(m.ay), Math.round(m.gx), Math.round(m.gy), Math.round(m.rad), Math.round(m.x), Math.round(m.y), dirSel[m.id] && dirSel[m.id].k, dirSel[m.id] && dirSel[m.id].l]), setCam: (o) => { Object.assign(target, o); Object.assign(st, o); freeFocus = true; userZoomed = true; applyCam(); } };

    return () => {
      running = false; cancelAnimationFrame(raf); window.clearTimeout(camTimer);
      document.removeEventListener('visibilitychange', onVis);
      ro.disconnect();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
      root.removeEventListener('keydown', key);
      // WebGL 자원을 풀어 준다(도형 · 재료 · 그리는 판)
      const mats = new Set();
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => mats.add(x)); });
      mats.forEach(m => m.dispose());
      kit.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      renderer.domElement.remove();
      apiRef.current = null;
      if (window.__penmap) delete window.__penmap;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  const rings = useMemo(() => Object.fromEntries(ALL.map((s, i) => [s.id, ringPath(17 + i * 5, narrow ? 8 : 7.5)])), [ALL, narrow]);

  return (
    <div className={`smp${narrow ? ' smp--narrow' : ''}${open ? ' smp--open' : ''}`} ref={rootRef} tabIndex={-1}>
      <header className="smp-top">
        <a className="home" href="/">이소</a>
        <nav aria-label="주 메뉴">
          {MENU.map(([href, label]) => (
            <a key={href} href={href} className={href === '/records' ? 'on' : undefined} aria-current={href === '/records' ? 'page' : undefined}>{label}</a>
          ))}
        </nav>
      </header>
      <main className="smp-book" ref={bookRef}>
        <div className="smp-page">
          <div className="smp-head" ref={headRef} data-ui>
            <h1><Hand t="마을의 신호" h={narrow ? 34 : 46} /></h1>
            <p>참여자가 나무판 위에 지은 마을을 웹 위에 다시 세웠습니다.</p>
          </div>
          <div className="smp-map" ref={mapRef}>
            {glFailed && (
              <div className="smp-nogl" data-ui>
                <p role="alert">이 기기에서는 3D 지도를 열 수 없어요.</p>
                <ul>
                  {shown.map(s => { const o = overrides[s.id] || {}; return (
                    <li key={s.id}>
                      <button onClick={() => choose(s.id)}>{nameOf(s.id)}</button>
                      {o.photos?.[0] && <img src={ikUrl(o.photos[0], { w: 600, q: 80 })} loading="lazy" alt={`${nameOf(s.id)} 작품 사진`} />}
                    </li>
                  ); })}
                </ul>
              </div>
            )}
            {!glFailed && LAND_NAMES.map(([text, , , , rank], i) => (
              <span key={text + i} className={`smp-nm smp-nm--${rank}`} ref={e => { nmRefs.current[i] = e; }} aria-hidden="true">
                <Hand t={text} h={text.length === 1 ? (narrow ? 22 : 26) : rank === 1 ? (narrow ? 30 : 38) : (narrow ? 22 : 25)} halo />
              </span>
            ))}
            {!glFailed && <svg className="smp-lead" aria-hidden="true"><path ref={leadRef} d="" /></svg>}
            {!glFailed && <span className="smp-dot" ref={dotRef} aria-hidden="true" style={{ background: hex(YELLOW) }} />}
            {!glFailed && ALL.filter(s => !hidden.has(s.id)).map(s => (
              <button key={s.id} ref={e => { mkRefs.current[s.id] = e; }}
                className={`smp-mk${openId === s.id ? ' is-open' : ''}${s.custom ? ' smp-mk--custom' : ''}`}
                style={{ '--lit': s.custom ? '#141414' : hex(SIG_COLORS[s.id] || 0x141414) } as React.CSSProperties}
                data-id={s.id}
                onClick={(e) => { if (e.detail === 0) (openId === s.id ? close() : choose(s.id)); }}
                aria-label={`작품: ${nameOf(s.id)}`} aria-expanded={openId === s.id}>
                <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
                  <path className="smp-mk-fill" d={rings[s.id]} />
                  <path className="smp-mk-ring" d={rings[s.id]} />
                </svg>
                <span className="smp-mk-name">{nameOf(s.id)}</span>
              </button>
            ))}
            <p className={`smp-hint smp-hint--map${glFailed || touched || openId || listOpen ? ' is-off' : ''}`} aria-hidden={touched}>
              {tiny ? '동그라미를 눌러 보세요.' : '동그라미를 누르면 작품 사진이 열려요.'}{narrow || coarse ? '' : ' 끌어서 돌리고 휠로 다가갑니다.'}
            </p>
            {listOpen && (
              <aside className="smp-list" role="dialog" aria-label="작품 목록" data-ui ref={listRef}>
                <button className="smp-link smp-x" onClick={() => setListOpen(false)}>닫기</button>
                <h2>우리가 만든 신호 {shown.length}</h2>
                <ol>
                  {shown.map(s => (<li key={s.id}><button onClick={() => choose(s.id)}>{nameOf(s.id)}</button></li>))}
                  {customs.filter(c => !hidden.has(c.id)).map(c => (<li key={c.id}><button onClick={() => choose(c.id)}>{c.name}</button></li>))}
                </ol>
              </aside>
            )}
            {open && (
              <aside className="smp-card" role="dialog" aria-label={`${open.name} 소개`} ref={cardRef} tabIndex={-1}>
                <div className="smp-card-head">
                  <button className="smp-link smp-x" onClick={close}>닫기</button>
                  <p className="smp-card-tag">마을의 신호 · 7.1~9.2</p>
                  <h2>{open.name}</h2>
                </div>
                {open.photos?.length ? (
                  <div className="smp-gallery">
                    {open.photos.map((src, i) => (
                      <img key={`${src}-${i}`} src={ikUrl(src, { w: 900, q: 80 })} loading="lazy" alt={`${open.name} 작품 사진 ${i + 1}`} />
                    ))}
                  </div>
                ) : null}
                {open.makers && <p className="smp-card-makers">만든 사람 · {open.makers}</p>}
                {open.story
                  ? <p className="smp-card-story">{open.story}</p>
                  : (!open.photos?.length && <p className="smp-card-draft">이 신호의 이야기와 사진은 프로그램이 끝나는 대로 채워집니다.</p>)}
                {nextSig && shown.length > 1 && !editing && (
                  <p className="smp-card-nav">
                    <button className="smp-link" onClick={() => choose(prevSig.id, open.id)}>이전</button>
                    <button className="smp-link smp-link--next" onClick={() => choose(nextSig.id, open.id)}>다음 {nameOf(nextSig.id)}</button>
                  </p>
                )}
                <p className="smp-card-more"><a className="smp-link" href="/diary?p=maeul-signal">마을일기</a></p>
                {authed && !editing && (
                  <div className="smp-edit-row">
                    <button className="smp-link" onClick={() => setEditing(true)}>소개·사진 편집</button>
                    <button className="smp-link" onClick={deleteMarker}>마커 삭제</button>
                  </div>
                )}
                {authed && editing && (
                  <div className="smp-edit">
                    <label>이름(타이틀)
                      <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                    </label>
                    <label>소개글
                      <textarea value={form.story} rows={4} onChange={e => setForm(f => ({ ...f, story: e.target.value }))} />
                    </label>
                    <label>만든 사람
                      <input value={form.makers} onChange={e => setForm(f => ({ ...f, makers: e.target.value }))} />
                    </label>
                    <label>사진 (여러 장 선택 가능) {uploading ? `— 업로드 중 ${uploading}…` : ''}
                      <input type="file" accept="image/*" multiple disabled={!!uploading}
                        onChange={e => { uploadPhotos(e.target.files); e.target.value = ''; }} />
                    </label>
                    {form.photos.length > 0 && (
                      <ul className="smp-edit-thumbs">
                        {form.photos.map((src, i) => (
                          <li key={`${src}-${i}`}>
                            <img src={ikUrl(src, { w: 400, q: 70 })} alt={`업로드된 사진 ${i + 1} 미리보기`} />
                            <button type="button" className="smp-link" onClick={() => removePhoto(i)} aria-label={`사진 ${i + 1} 제거`}>빼기</button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="smp-edit-row">
                      <button className="smp-link" onClick={saveEdit} disabled={saving || !!uploading}>{saving ? '저장 중…' : '저장'}</button>
                      <button className="smp-link" onClick={() => setEditing(false)} disabled={saving}>취소</button>
                    </div>
                  </div>
                )}
              </aside>
            )}
          </div>
        </div>
        <svg className="smp-frame" ref={frameRef} aria-hidden="true" fill="none" stroke="#141414" strokeLinecap="round" strokeLinejoin="round" />
      </main>
      <footer className="smp-foot" data-ui>
        <nav className="smp-views" aria-label="보는 방향">
          {Object.entries(VIEWS).map(([k, v]) => (
            <button key={k} className={`smp-link${view === k ? ' on' : ''}`} aria-pressed={view === k} onClick={() => selectView(k)}>{v.label}</button>
          ))}
          <button className={`smp-link smp-link--list${listOpen ? ' on' : ''}`} aria-expanded={listOpen} disabled={editing} onClick={() => { if (editing) return; setOpenId(null); setListOpen(o => !o); }}>목록</button>
          {authed && (
            <button className={`smp-link${adding ? ' on' : ''}`} onClick={() => setAdding(a => !a)}>{adding ? '지도를 눌러 위치 지정…' : '+ 마커'}</button>
          )}
        </nav>
        <div className="smp-compass-wrap">
          {compassTip && <span className="smp-compass-tip" role="status">{compassTip}</span>}
          <button className={`smp-compass${compass === 'heading' ? ' on' : ''}`} onClick={onCompass}
            aria-label={compass === 'heading' ? '휴대폰 방향 따라가기 끄기' : '북쪽을 위로'} title={compass === 'heading' ? '휴대폰 방향 따라가기 끄기' : '북쪽을 위로'}>
            <span className="smp-needle" ref={needleRef} aria-hidden="true">
              <svg viewBox="0 0 44 44" width="44" height="44" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22.3,39.5 L21.8,30 L22.2,19 L21.9,6.2" strokeWidth="1.9" />
                <path d="M15.2,13.6 L18.6,9.6 L21.9,5.8 L24.8,9.8 L28.4,14.2" strokeWidth="1.9" />
              </svg>
            </span>
            <Hand t="북" h={23} className="smp-compass-n" />
          </button>
        </div>
        <p className={`smp-hint smp-hint--foot${glFailed || touched || openId || listOpen ? ' is-off' : ''}`} aria-hidden="true">
          동그라미를 누르면 작품 사진이 열려요. 끌어서 돌리고 휠로 다가갑니다.
        </p>
        <p className="smp-osm"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">지도 자료 © OpenStreetMap contributors</a></p>
      </footer>
    </div>
  );
};

export default SignalMapPen;
