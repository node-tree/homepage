import { DbPost } from '../db';
import { toV5Html } from './RichHtml';
import videoTitles from '../data/videoTitles.json';

export type DetailVideo = { html: string; title: string; row?: boolean };
// ImageKit transforms do not turn a photograph into a different source photograph.
export function photoKey(src: string): string {
  try {
    const url = new URL(src, document.baseURI);
    url.pathname = url.pathname.replace(/\/tr:[^/]+/g, '');
    url.searchParams.delete('tr'); url.hash = '';
    return url.href;
  } catch { return src; }
}

/** 설명 맨 앞의 작품 이름(〈…〉 · 「…」). 없으면 빈 글. */
export function captionName(text: string): string {
  return text.match(/^(?:〈[^〉]+〉|「[^」]+」)(?:\s?\([^)]*\))?/)?.[0] || '';
}

export function orderDetail(post: DbPost | null) {
  // 화면 밖 문서에서 정리한다. 살아 있는 document 에서 만들면 src 를 넣는 순간 원본 사진을 내려받는다
  // (변환본과 따로 한 번 더 받아 글 한 편 전송량이 갑절이 넘었다).
  const inert = document.implementation.createHTMLDocument('');
  const root = inert.createElement('div');
  root.innerHTML = toV5Html(post?.content || '');
  const videos: DetailVideo[] = [];
  // 3D 공간(매터포트) 임베드는 영상이 아니다 — 따로 모아 「3D 공간」 칸에 둔다.
  const spaces: DetailVideo[] = [];
  root.querySelectorAll('iframe').forEach(frame => {
    const src = frame.getAttribute('src') || '';
    let host = '';
    try { host = new URL(src, document.baseURI).hostname; } catch { /* 주소가 깨졌으면 영상 규칙으로 넘긴다 */ }
    if (!/(^|\.)matterport\.com$/.test(host)) return;
    const title = frame.getAttribute('title') || '';
    frame.setAttribute('title', title || '3D 공간');
    frame.setAttribute('loading', 'lazy');
    spaces.push({ html: frame.outerHTML, title });
    frame.remove();
  });
  root.querySelectorAll('iframe, video').forEach(frame => {
    const src = frame.getAttribute('src') || '';
    const id = src.match(/(?:embed\/|youtu\.be\/|[?&]v=)([\w-]+)/)?.[1];
    const title = (videoTitles as Record<string, string>)[`https://www.youtube.com/embed/${id}`] || frame.getAttribute('title') || '';
    // 본문에서 data-layout="row"를 붙인 영상만 작게 한 줄로 묶는다(연작 · 악장처럼 나란히 볼 것).
    const row = frame.getAttribute('data-layout') === 'row';
    frame.removeAttribute('data-layout');
    if (frame.tagName === 'IFRAME') {
      frame.setAttribute('title', title || '영상');
      frame.setAttribute('loading', 'lazy');
    }
    videos.push({ html: frame.outerHTML, title, row });
    frame.remove();
  });
  // 한 줄 영상은 대표 영상 자리에 오르지 않고 영상 칸 끝에 따로 놓인다.
  const videoRow = videos.filter(v => v.row);
  for (let k = videos.length - 1; k >= 0; k -= 1) if (videos[k].row) videos.splice(k, 1);
  const photos: HTMLImageElement[] = [];
  const seen = new Set<string>();
  const collect = (img: HTMLImageElement) => {
    const src = img.getAttribute('src') || '';
    if (!src) return;
    const same = seen.has(photoKey(src)) && photos.find(p => photoKey(p.getAttribute('src') || '') === photoKey(src));
    if (same) {
      // 같은 사진이 두 번 들었으면 한 번만 보이되, 뒤쪽에만 적힌 설명은 살린다.
      const text = img.getAttribute('data-caption');
      if (text && !same.getAttribute('data-caption')) same.setAttribute('data-caption', text);
      return;
    }
    seen.add(photoKey(src)); photos.push(img.cloneNode(true) as HTMLImageElement);
  };
  const imgs = Array.from(root.querySelectorAll<HTMLImageElement>('img'));
  // 사진 설명은 사진에 붙여 함께 옮긴다(여러 장을 묶은 도판이면 모든 장에). 자리는 figureHtml 이 다시 만든다.
  const captions = imgs.map(img => img.closest('figure')?.querySelector('figcaption')?.textContent?.replace(/\s+/g, ' ').trim());
  imgs.forEach((img, k) => {
    const cap = img.closest('figure')?.querySelector('figcaption');
    const text = captions[k];
    if (text) {
      img.setAttribute('data-caption', text);
      if (['', '이미지', '도판', '삽입된 이미지'].includes(img.getAttribute('alt') || '')) img.setAttribute('alt', text);
    }
    cap?.remove();
    collect(img);
    img.remove();
  });
  (post?.images || []).forEach(src => { const img = inert.createElement('img'); img.setAttribute('src', src); img.alt = post?.title || ''; collect(img); });
  const bodyPhotoCount = photos.length;
  const thumbnail = post?.thumbnail;
  const firstVideo = bodyPhotoCount === 0 ? videos.shift() : undefined;
  let hero: HTMLImageElement | undefined;
  if (thumbnail) {
    const index = photos.findIndex(img => photoKey(img.getAttribute('src') || '') === photoKey(thumbnail));
    const img = index >= 0 ? photos.splice(index, 1)[0] : inert.createElement('img');
    img.removeAttribute('srcset'); img.setAttribute('src', thumbnail); img.alt = img.alt || post?.title || '';
    if (firstVideo) photos.unshift(img); else hero = img;
  } else if (!firstVideo) hero = photos.shift();
  // Remove empty legacy media wrappers, keeping prose and its relative order.
  Array.from(root.querySelectorAll('*')).reverse().forEach(el => {
    if (!el.textContent?.trim() && !el.querySelector('hr, table, a') && !el.matches('hr, br, table, a')) el.remove();
  });
  const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();
  const first = root.querySelector('p');
  if (post?.lede && first && normalize(first.textContent || '') === normalize(post.lede)) first.remove();
  // 앞 사진과 설명이 같으면 작품 이름만 남기고, 글 전체가 한 설명이면 첫 사진에만 적는다. 온전한 설명은 크게 보기에 늘 나온다.
  const single = new Set([hero, ...photos].map(img => img?.getAttribute('data-caption') || '').filter(Boolean)).size === 1;
  let before = '';
  const figureHtml = (img: HTMLImageElement) => {
    const figure = inert.createElement('figure');
    figure.append(img);
    const text = img.getAttribute('data-caption') || '';
    const name = single && text === before ? '' : captionName(text);
    const rest = text === before ? '' : text.slice(name.length).replace(/^[\s,]+/, '');
    before = text;
    if (name || rest) {
      const cap = inert.createElement('figcaption');
      if (name) cap.append(Object.assign(inert.createElement('b'), { textContent: name }));
      if (rest) cap.append(Object.assign(inert.createElement('span'), { textContent: rest }));
      figure.append(cap);
    }
    return figure.outerHTML;
  };
  return {
    hero: hero ? figureHtml(hero) : undefined,
    body: root.innerHTML,
    photos: photos.map(figureHtml).join(''),
    photoCount: photos.length + (hero ? 1 : 0),
    firstVideo, videos, videoRow,
    videoCount: videos.length + videoRow.length + (firstVideo ? 1 : 0),
    spaces,
  };
}
