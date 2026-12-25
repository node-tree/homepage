// ═══════════════════════════════════════════════════════════════
// postRev — 글을 연 때와 저장하는 때 사이에 글이 바뀌었는지 가린다
//   편집 화면이 연 때의 본문 · 대표로 만든 지문(baseRev)을 저장 요청에 함께 보낸다.
//   지금 DB 의 지문과 다르면 덮지 않는다(다른 탭 · 맥 명령이 그사이 사진을 넣은 경우).
//   지문 계산은 화면(src/redesign/edit/postRev.ts)과 글자 하나까지 같아야 한다.
// ═══════════════════════════════════════════════════════════════

function postRev(contents, thumbnail) {
  const s = `${contents || ''}\u0000${thumbnail || ''}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return `${s.length}-${h.toString(16)}`;
}

/** 저장 조건. baseRev 가 없으면(다른 화면의 요청) 예전처럼 id 만 본다. */
async function writeFilter(Model, id, baseRev) {
  if (!baseRev) return { filter: { _id: id } };
  const cur = await Model.findById(id, { contents: 1, thumbnail: 1 }).lean();
  if (!cur) return { filter: { _id: id } };
  if (postRev(cur.contents, cur.thumbnail) !== baseRev) return { stale: true };
  return { filter: { _id: id, contents: cur.contents, thumbnail: cur.thumbnail ?? null } };
}

const STALE = {
  success: false,
  code: 'STALE',
  message: '이 글이 그사이 다른 곳에서 바뀌어 저장하지 않았습니다. 새로 쓴 부분을 복사해 두고 새로 고친 뒤 다시 저장하십시오.',
};

module.exports = { postRev, writeFilter, STALE };
