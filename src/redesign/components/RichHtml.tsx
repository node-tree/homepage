import DOMPurify from 'dompurify';
import React, { useMemo } from 'react';
import { ikSrcSet, ikUrl } from '../../utils/ikUrl';
import '../richlayout.css';

// ════════════════════════════════════════════════════════════════════════
// RichHtml — DB 에 저장된 **레거시 에디터 HTML 을 v5 조판으로 되읽는다**.
//   내용(문장·이미지·영상)은 하나도 버리지 않는다. 버리는 것은 **판식뿐**:
//     · style / class / font 태그 = 옛 디자인(Helvetica·가운데정렬·flex·둥근모서리)의 잔재 → 제거
//     · 빈 <p><br></p> 더미 = 에디터가 남긴 여백 → 제거(v5 는 계선과 여백으로 리듬을 만든다)
//     · <img> → 도판 창(.rfig, 봉인 72% → 호버 100%)  · <iframe> → 16:9 창
//   살균은 DOMPurify(레거시와 같은 정책, iframe 허용). ikUrl 로 ImageKit 변환 규칙 유지(GIF 제외).
// ════════════════════════════════════════════════════════════════════════

const PURIFY: any = {
  ADD_TAGS: ['iframe', 'figure', 'figcaption'],
  ADD_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'scrolling', 'src', 'target', 'data-nt', 'data-width', 'data-align', 'data-float', 'data-layout', 'data-cols', 'data-gap', 'data-kind', 'data-keep', 'loading', 'decoding'],
  // 옛 판식을 지운다 — 내용이 아니라 껍데기다.
  FORBID_TAGS: ['font', 'style'],
  FORBID_ATTR: ['style', 'class', 'align', 'bgcolor', 'face', 'size', 'border', 'cellpadding', 'cellspacing'],
};

// ── 편집기 2.0 계약(richlayout.css)은 통과시킨다: nt- 접두 class · data-nt* · 제한된 style(커스텀 속성·좌표) ──
//   레거시 판식(임의 style/class)은 여전히 지운다 — 계약 밖은 껍데기다.
const SAFE_STYLE = /^\s*((--w|--h|--r|--cols|--ratio|--gap|left|top|width|height|z-index)\s*:\s*[\w.%\-\s]+;?\s*)+$/;
let hooked = false;
function ensureHook() {
  if (hooked) return;
  hooked = true;
  DOMPurify.addHook('uponSanitizeAttribute', (node: Element, ev: any) => {
    const el = node as HTMLElement;
    const inContract = !!(el.getAttribute && (el.getAttribute('data-nt') || el.closest?.('[data-nt]')));
    if (ev.attrName === 'class') {
      const ok = String(ev.attrValue).split(/\s+/).filter(Boolean).every((c) => c.startsWith('nt-') || ['about-lead', 'about-roles', 'about-links'].includes(c));
      if (ok && ev.attrValue) ev.forceKeepAttr = true;
    } else if (ev.attrName === 'style') {
      if (inContract && SAFE_STYLE.test(String(ev.attrValue))) ev.forceKeepAttr = true;
    }
  });
}

/** 텍스트도 미디어도 없는 껍데기 요소를 없앤다(에디터가 남긴 빈 문단·래퍼). */
function prune(root: HTMLElement) {
  for (let pass = 0; pass < 4; pass += 1) {
    let removed = 0;
    root.querySelectorAll('p, div, span, section, article, center, b, strong, em, i, u, h1, h2, h3, h4, figure').forEach((el) => {
      if (el.hasAttribute('data-nt') || el.closest('[data-nt]')) return;
      if (el.querySelector('img, iframe, video, figure, hr, table')) return;
      if ((el.textContent || '').replace(/[ \s]/g, '')) return;
      el.remove();
      removed += 1;
    });
    if (!removed) break;
  }
}

/** 주소에 폭 변환을 붙이고, 화면에 맞는 폭을 고르게 한다. 실제 칸 폭은 PhotoEssay 가 재서 다시 적는다. */
function setPhotoSrc(img: Element, raw: string) {
  const src = ikUrl(raw.startsWith('//') ? `https:${raw}` : raw, { w: 1600 });
  img.setAttribute('src', src);
  const set = ikSrcSet(src);
  if (!set) return; // GIF · 외부 사진은 글에 적힌 그대로 둔다
  img.setAttribute('sizes', '(max-width: 767px) 100vw, 60vw');
  img.setAttribute('srcset', set);
}

/** 도판 창으로 승격 — 문단 안에 갇힌 이미지를 흐름 최상위로 끌어올린다. */
function liftMedia(root: HTMLElement, doc: Document) {
  root.querySelectorAll('[data-nt="figure"] img').forEach((img) => {
    const raw = img.getAttribute('src') || '';
    if (raw) setPhotoSrc(img, raw);
  });
  root.querySelectorAll('img').forEach((img) => {
    if (img.closest('[data-nt]')) return;
    const raw = img.getAttribute('src') || '';
    if (!raw) {
      img.remove();
      return;
    }
    // loading 을 먼저 — 주소부터 넣으면 화면 밖 사진까지 바로 받기 시작한다.
    img.setAttribute('loading', 'lazy');
    setPhotoSrc(img, raw);
    img.setAttribute('decoding', 'async');
    if (!img.getAttribute('alt')) img.setAttribute('alt', '도판');

    let top: Element = img;
    while (top.parentElement && top.parentElement !== root) top = top.parentElement;
    const fig = doc.createElement('figure');
    fig.className = 'rfig';
    // Preserve prose before an image inside the same legacy wrapper.
    if (top !== img) {
      const before = doc.createRange(); before.setStartBefore(top); before.setEndBefore(img);
      root.insertBefore(before.extractContents(), top);
    }
    const caption = img.closest('figure')?.querySelector('figcaption');
    root.insertBefore(fig, top);
    fig.appendChild(img);
    if (caption) fig.appendChild(caption);
    if (top !== img && !top.textContent?.trim() && !top.querySelector('img, iframe, video')) top.remove();
  });

  root.querySelectorAll('iframe').forEach((frame) => {
    if (frame.closest('[data-nt]')) return;
    let top: Element = frame;
    while (top.parentElement && top.parentElement !== root) top = top.parentElement;
    const box = doc.createElement('div');
    box.className = 'vwrap';
    if (top !== frame) {
      const before = doc.createRange(); before.setStartBefore(top); before.setEndBefore(frame);
      root.insertBefore(before.extractContents(), top);
    }
    root.insertBefore(box, top);
    box.appendChild(frame);
  });

  root.querySelectorAll('video').forEach((v) => {
    v.setAttribute('controls', 'controls');
    v.setAttribute('preload', 'metadata');
  });

  // 외부 링크는 새 탭(레거시와 동일 동작)
  root.querySelectorAll('a[href^="http"]').forEach((a) => {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });
}

/** 레거시 HTML → v5 판식 HTML. 브라우저 DOM 이 없으면(SSR) 살균만 한 채 돌려준다. */
export function toV5Html(html: string): string {
  if (!html) return '';
  ensureHook();
  const clean = DOMPurify.sanitize(html, PURIFY) as unknown as string;
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') return clean;
  const doc = new DOMParser().parseFromString(`<body>${clean}</body>`, 'text/html');
  const root = doc.body;
  liftMedia(root, doc);
  prune(root);
  return root.innerHTML;
}

/** 본문 사진과 그 설명(figcaption). 설명이 없으면 빈 글. */
export function platesIn(html: string): { src: string; caption: string }[] {
  if (!html) return [];
  const doc = new DOMParser().parseFromString(DOMPurify.sanitize(html, PURIFY) as unknown as string, 'text/html');
  return Array.from(doc.body.querySelectorAll('img[src]')).map((img) => {
    const src = img.getAttribute('src') || '';
    const caption = img.closest('figure')?.querySelector('figcaption')?.textContent?.replace(/\s+/g, ' ').trim() || '';
    return { src: src.startsWith('//') ? `https:${src}` : src, caption };
  });
}

/** 첫 미디어만 대표 자리로 옮긴다. 캡션·편집기 미디어 묶음은 함께 보존한다. */
export function splitLeadMedia(html: string, lede?: string): { hero: string; body: string; images: string[] } {
  const clean = DOMPurify.sanitize(html || '', PURIFY) as unknown as string;
  const doc = new DOMParser().parseFromString(clean, 'text/html');
  const images = Array.from(doc.body.querySelectorAll('img')).map((el) => el.getAttribute('src') || '');
  const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();
  const firstParagraph = doc.body.querySelector('p');
  if (lede && firstParagraph && !firstParagraph.querySelector('img, iframe, video') &&
      normalize(firstParagraph.textContent || '') === normalize(lede)) firstParagraph.remove();
  const first = doc.body.querySelector('img[src], iframe[src], video');
  if (!first) return { hero: '', body: doc.body.innerHTML, images };
  // 다중 이미지 묶음이나 figure의 의미/캡션을 임의로 해체하지 않는다.
  const media = first.closest('[data-nt="group"], [data-nt="figure"], figure') || first;
  const hero = media.outerHTML;
  media.remove();
  prune(doc.body);
  return { hero, body: doc.body.innerHTML, images };
}

/** 본문에서 이미지를 뺀 나머지(문단만) — About 좌단 소개글용. */
export function textOnly(html: string): string {
  const v5 = toV5Html(html);
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') return v5;
  const doc = new DOMParser().parseFromString(`<body>${v5}</body>`, 'text/html');
  doc.body.querySelectorAll('figure.rfig, [data-nt="figure"]').forEach((f) => f.remove());
  return doc.body.innerHTML;
}

export interface RichHtmlProps {
  html: string;
  /** 기본 'rich' — 필요하면 'body rich' 처럼 겹쳐 쓴다 */
  className?: string;
  /** true 면 이미지를 뺀 문단만 렌더 */
  textOnlyMode?: boolean;
}

const RichHtml: React.FC<RichHtmlProps> = ({ html, className = 'rich', textOnlyMode }) => {
  const out = useMemo(() => (textOnlyMode ? textOnly(html) : toV5Html(html)), [html, textOnlyMode]);
  if (!out) return null;
  return <div className={`rl ${className}`} dangerouslySetInnerHTML={{ __html: out }} />;
};

export default React.memo(RichHtml);
