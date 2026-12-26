import { photoKey } from '../components/detailOrder';

// ════════════════════════════════════════════════════════════════════════
// photoList — 글 하나의 사진을 「한 줄」로 읽고 쓰는 순수 함수.
//   글 페이지(detailOrder)는 대표 → 본문 속 사진 순서로 보여 준다. 여기서도 같은 규칙으로
//   읽으므로, 「사진」 칸에 보이는 차례가 곧 글 페이지의 차례다. 맨 앞이 대표다.
//   · 저장 형식은 그대로다(본문 HTML 속 <img> + thumbnail). 새 DB 항목이 없다.
//   · 바꾸지 않은 글은 한 글자도 건드리지 않는다. 글 · 영상의 자리도 옮기지 않는다.
// ════════════════════════════════════════════════════════════════════════

export interface PostPhoto {
  /** 변환 꼬리(tr)를 뗀 주소 — 같은 사진인지 가리는 열쇠 */
  key: string;
  src: string;
  alt: string;
  /** 사진 아래에 나오는 설명(작품 이름, 재료, 연도) — figcaption 에 저장한다 */
  caption: string;
  /** 묶음 · 자유배치 틀 속 사진 — 틀에 설명 칸이 없어 여기서는 설명을 적을 수 없다 */
  fixed?: boolean;
}

export interface PhotoState {
  html: string;
  thumbnail: string;
}

const https = (src: string) => (src.startsWith('//') ? `https:${src}` : src);
export const keyOf = (src: string) => photoKey(https(src));

function parse(html: string): HTMLElement {
  return new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html').body;
}

function imagesOf(root: HTMLElement): HTMLImageElement[] {
  return Array.from(root.querySelectorAll('img')).filter((img) => img.getAttribute('src'));
}

const captionOf = (img: HTMLImageElement): string => {
  const fig = img.closest('figure');
  if (!fig || fig.querySelectorAll('img').length !== 1) return '';
  const cap = fig.querySelector('figcaption')?.cloneNode(true) as HTMLElement | undefined;
  // 촬영자 표기(.nt-credit)는 본문 편집기가 따로 다루는 칸이라 설명에 섞지 않는다.
  cap?.querySelectorAll('.nt-credit').forEach((el) => el.remove());
  return (cap?.textContent || '').replace(/\s+/g, ' ').trim();
};

const toPhoto = (img: HTMLImageElement): PostPhoto => {
  const src = img.getAttribute('src') || '';
  const photo: PostPhoto = { key: keyOf(src), src, alt: img.getAttribute('alt') || '', caption: captionOf(img) };
  if (img.closest(FRAME) && img.closest('figure')?.querySelectorAll('img').length !== 1) photo.fixed = true;
  return photo;
};

export function listPhotos({ html, thumbnail }: PhotoState): PostPhoto[] {
  const seen = new Set<string>();
  const body = imagesOf(parse(html))
    .map(toPhoto)
    .filter((p) => !seen.has(p.key) && seen.add(p.key));
  if (!thumbnail) return body;
  const key = keyOf(thumbnail);
  const inBody = body.find((p) => p.key === key);
  return [{ key, alt: '', caption: '', ...inBody, src: thumbnail }, ...body.filter((p) => p.key !== key)];
}

/** 사진을 자기 틀 안에 붙들어 두는 묶음 — 틀째 두고 속의 사진만 바꾼다(맨 <img> 를 넣으면 편집기가 못 읽고 버린다). */
const FRAME = '[data-nt="gallery"], [data-nt="freeform"]';

/** 사진 하나의 몸 — 캡션 · 링크가 붙어 있으면 그것까지 함께 움직인다. */
function unitOf(img: HTMLImageElement): HTMLElement {
  const item = img.closest<HTMLElement>('.nt-free__item');
  if (item) return item;
  const fig = img.closest('figure');
  if (fig && fig.querySelectorAll('img').length === 1) return fig;
  const a = img.closest('a');
  return a && a.childElementCount === 1 && !a.textContent?.trim() ? a : img;
}

const outer = (unit: HTMLElement): HTMLElement => unit.closest<HTMLElement>(FRAME) || unit;
const imgIn = (unit: HTMLElement) => (unit.matches('img') ? unit : unit.querySelector('img')) as HTMLImageElement;

/** marker 자리에 unit 을 넣는다. figure 는 문단 안에 둘 수 없으니 문단을 그 자리에서 가른다. 갈라진 문단을 돌려준다. */
function place(marker: Node, unit: HTMLElement): Element[] {
  const p = marker.parentElement?.closest('p');
  if (unit.tagName !== 'FIGURE' || !p) {
    marker.parentNode?.replaceChild(unit, marker);
    return [];
  }
  const range = marker.ownerDocument!.createRange();
  range.setStartAfter(marker);
  range.setEndAfter(p);
  const rest = range.extractContents();
  const tail = Array.from(rest.children);
  p.after(unit, rest);
  marker.parentNode?.removeChild(marker);
  return [p, ...tail];
}

/** 사진 설명을 적는다. 맨 <img> 면 편집기가 읽는 사진 틀(figure)로 감싼다. 새 몸을 돌려준다. */
function writeCaption(unit: HTMLElement, img: HTMLImageElement, text: string): HTMLElement {
  let fig = img.closest('figure') as HTMLElement | null;
  if (!fig || fig.querySelectorAll('img').length !== 1) {
    if (unit.closest(FRAME)) return unit;
    const doc = unit.ownerDocument;
    const marker = doc.createComment('');
    unit.replaceWith(marker);
    fig = doc.createElement('figure');
    fig.setAttribute('data-nt', 'figure');
    fig.append(unit);
    place(marker, fig).forEach((el) => {
      if (el.tagName === 'P' && !el.textContent?.trim() && !el.querySelector('img, iframe, video')) el.remove();
    });
    unit = fig;
  }
  const old = fig.querySelector('figcaption');
  const credit = Array.from(old?.querySelectorAll('.nt-credit') || []);
  if (!text && !credit.length) old?.remove();
  else if (old) {
    old.replaceChildren(...(text ? [text, ...credit.flatMap((el) => [' ', el])] : credit));
    old.classList.remove('is-empty');
  } else fig.append(Object.assign(fig.ownerDocument.createElement('figcaption'), { textContent: text }));
  return unit;
}

/** 화면에서 정한 차례(next)를 글에 적는다. next 에 없는 사진은 본문에서 빠진다. */
export function applyPhotos(state: PhotoState, next: PostPhoto[]): PhotoState {
  const root = parse(state.html);
  const doc = root.ownerDocument;
  const wanted = new Map(next.map((p) => [p.key, p]));
  const units = new Map<string, HTMLElement>();
  let touched = false;

  imagesOf(root).forEach((img) => {
    const key = keyOf(img.getAttribute('src') || '');
    let unit = unitOf(img);
    if (!wanted.has(key) || units.has(key)) {
      // 뺀 사진 · 본문에 두 번 든 같은 사진(글 페이지에는 원래 한 번만 나온다)
      const frame = unit.closest(FRAME);
      unit.remove();
      if (frame && !frame.querySelector('img') && !frame.textContent?.trim()) frame.remove();
      touched = true;
      return;
    }
    const { alt, caption } = wanted.get(key)!;
    if ((img.getAttribute('alt') || '') !== alt) {
      img.setAttribute('alt', alt);
      touched = true;
    }
    if (captionOf(img) !== caption) {
      unit = writeCaption(unit, img, caption);
      touched = true;
    }
    units.set(key, unit);
  });

  // 대표가 본문에 원래 없던 사진이면 본문에는 넣지 않는다(대표 자리에만 나온다). 설명을 적었으면 넣는다.
  const target = next.filter((p, i) => i > 0 || units.has(p.key) || !!p.caption);
  const present = target.filter((p) => units.has(p.key));
  const slots = Array.from(units.values());
  const current = Array.from(units.keys());
  if (present.some((p, i) => p.key !== current[i])) {
    touched = true;
    const origin = new Map(units);
    const caption = new Map(present.map((p) => [p.key, origin.get(p.key)!.querySelector('figcaption')?.textContent || '']));
    const markers = slots.map((unit) => {
      if (unit.closest(FRAME)) return null;
      const marker = doc.createComment('');
      unit.replaceWith(marker);
      return marker;
    });
    const split: Element[] = [];
    present.forEach((p, i) => {
      const marker = markers[i];
      const cap = caption.get(p.key)!;
      if (!marker) {
        // 묶음 속 자리: 틀은 두고 사진만 갈아 끼운다
        const slot = slots[i];
        const img = imgIn(slot);
        img.setAttribute('src', p.src);
        img.setAttribute('alt', p.alt || (slot.tagName === 'FIGURE' ? '' : cap));
        img.removeAttribute('srcset');
        if (slot.tagName === 'FIGURE') {
          slot.querySelector('figcaption')?.remove();
          if (cap) slot.append(Object.assign(doc.createElement('figcaption'), { textContent: cap }));
        }
        units.set(p.key, slot);
        return;
      }
      let unit = origin.get(p.key)!;
      if (unit.closest(FRAME)) {
        // 묶음에서 나온 사진: 틀의 치수를 벗기고 보통 사진으로
        const img = doc.createElement('img');
        img.setAttribute('src', p.src);
        img.setAttribute('alt', p.alt);
        unit = img;
        if (cap) {
          unit = doc.createElement('figure');
          unit.setAttribute('data-nt', 'figure');
          unit.append(img, Object.assign(doc.createElement('figcaption'), { textContent: cap }));
        }
        units.set(p.key, unit);
      }
      split.push(...place(marker, unit));
    });
    // 빈 문단은 모두 놓은 뒤에 치운다 — 먼저 치우면 아직 안 채운 자리표가 함께 사라진다.
    split.forEach((el) => {
      if (el.tagName === 'P' && !el.textContent?.trim() && !el.querySelector('img, iframe, video')) el.remove();
    });
  }

  // 본문에 없던 사진(새로 올린 것 · 대표에서 내려온 것)은 바로 앞 사진 뒤에, 없으면 글 끝에 놓는다.
  target.forEach((p, i) => {
    if (units.has(p.key)) return;
    touched = true;
    const img = doc.createElement('img');
    img.setAttribute('src', https(p.src));
    img.setAttribute('alt', p.alt);
    const prev = i > 0 ? units.get(target[i - 1].key) : undefined;
    const following = target.slice(i + 1).find((q) => units.has(q.key));
    if (prev) outer(prev).after('\n', img);
    else if (following) outer(units.get(following.key)!).before(img, '\n');
    else root.append('\n', img);
    units.set(p.key, p.caption ? writeCaption(img, img, p.caption) : img);
  });

  const first = next[0];
  const sameHero = !!first && !!state.thumbnail && keyOf(state.thumbnail) === first.key;
  return {
    html: touched ? root.innerHTML : state.html,
    thumbnail: !first ? '' : sameHero ? state.thumbnail : https(first.src),
  };
}

/** 새 사진을 뒤에 붙인다. 이미 있는 사진은 건너뛴다. */
export function addPhotos(state: PhotoState, photos: { src: string; alt?: string }[]): PhotoState {
  const list = listPhotos(state);
  const have = new Set(list.map((p) => p.key));
  photos.forEach(({ src, alt }) => {
    const key = keyOf(src);
    if (have.has(key)) return;
    have.add(key);
    list.push({ key, src: https(src), alt: alt || '', caption: '' });
  });
  return applyPhotos(state, list);
}
