/** 글을 연 때의 지문 — 백엔드 lib/postRev.js 와 같은 계산이어야 한다(다르면 저장이 늘 막힌다). */
export function postRev(content: string, thumbnail: string): string {
  const s = `${content || ''}\u0000${thumbnail || ''}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return `${s.length}-${h.toString(16)}`;
}
