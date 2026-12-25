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
    if (src && !seen.has(photoKey(src))) { seen.add(photoKey(src)); photos.push(img.cloneNode(true) as HTMLImageElement); }
  };
  root.querySelectorAll<HTMLImageElement>('img').forEach(img => {
    collect(img);
    const figure = img.closest('figure');
    figure?.querySelector('figcaption')?.remove();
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
  const figureHtml = (img: HTMLImageElement) => `<figure>${img.outerHTML}</figure>`;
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
