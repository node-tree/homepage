// 쪽 제목 · 설명의 정본은 seo.json 하나다. 서버(api/og-index.js)와 화면(NtPage)이 같은 값을 쓴다.
import seo from './seo.json';

export const BASE = seo.base;

export function pageSeo(path: keyof typeof seo.pages) {
  const p = seo.pages[path];
  return { ...p, title: path === '/' ? p.title : `${p.title} · ${seo.suffix}` };
}

/** 글 한 편. 요약이 먼저, 뒤에 누가 · 언제 · 어디서를 붙인다. */
export function postSeo(kind: 'work' | 'filed', p: { title: string; summary?: string; lede?: string; venue?: string; city?: string }, year: string) {
  // 장소에 지역 이름이 이미 들어 있으면(부산현대미술관 · 부여 임천면) 지역을 되풀이하지 않는다.
  const where = p.city && !p.venue?.includes(p.city) ? [p.city, p.venue].filter(Boolean).join(' ') : p.venue;
  // 작품과 커먼즈에 같은 이름이 있어(고속화도로 로망스) 커먼즈 제목에는 연도를 붙인다.
  const name = kind === 'filed' && year ? `${p.title} ${year}` : p.title;
  const facts = ['노드트리(이화영, 정강현)', year, where].filter(Boolean).join(', ');
  return {
    title: `${name} · ${seo.suffix}`,
    description: [(p.summary || p.lede || '').trim(), `${facts}.`].filter(Boolean).join(' '),
    keywords: `${p.title}, 노드트리, NODE TREE, 이화영, 정강현`,
  };
}
