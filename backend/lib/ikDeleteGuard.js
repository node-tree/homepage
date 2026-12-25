// ═══════════════════════════════════════════════════════════════
// ikDeleteGuard — 쓰는 그림은 못 지우게
//   · 지우기 직전에 DB 전체를 새로 훑는다(캐시 안 씀). 소스에 박힌 주소도 함께 본다.
//   · 확인하지 못하면 지우지 않는다(열어 두지 않는다).
// ═══════════════════════════════════════════════════════════════

const ikRefsDb = require('./ikRefsDb');

/** 화면에 보이는 이름으로 */
const PLACE = {
  work: 'ART WORK',
  workshop: 'COMMONS',
  about: '소개',
  home_settings: '첫 화면',
  village_diary: '마을일기',
  village_news: '마을소식',
  signal_map_content: '신호지도',
  kkumdarak_settings: '이소 소개',
  sso_archives: '생산소 아카이브',
  sso_slides: '생산소 첫 화면',
  sso_members: '생산소 구성원',
  sso_projects: '생산소 프로젝트',
  sso_news: '생산소 소식',
  sso_exhibitions: '생산소 전시',
  sso_about: '생산소 소개',
};

/** 참조 목록 → 사람이 읽는 자리 이름(중복 제거) */
function placesOf(refs, codeRefs = []) {
  const out = [];
  const add = (s) => {
    if (!out.includes(s)) out.push(s);
  };
  for (const r of refs) {
    const place = PLACE[r.collection] || r.collection;
    add(r.title ? `${place} 〈${r.title}〉` : place);
  }
  for (const c of codeRefs) add(`사이트 코드 ${c.file}`);
  return out;
}

function sentence(places) {
  if (!places.length) return '';
  const rest = places.length - 1;
  return rest > 0 ? `${places[0]} 외 ${rest}곳` : places[0];
}

/**
 * 지워도 되는지 확인한다.
 *   targets: [{ path, kind:'file'|'folder' }], codeRefsFor(canon, kind) → [{file,line}]
 *   space: 어느 보관함의 파일인지(기본 노드트리)
 *   반환: [{ path, used, places, summary }] — 순서는 targets 그대로. DB 를 못 읽으면 예외.
 */
async function checkUse(db, targets, codeRefsFor = () => [], space = undefined) {
  if (!db) {
    const err = new Error('쓰는 곳을 확인하지 못해 지우지 않았습니다. 잠시 뒤 다시 해 주십시오.');
    err.status = 503;
    throw err;
  }
  const kinds = {};
  targets.forEach((t) => {
    kinds[t.path] = t.kind;
  });
  const rows = await ikRefsDb.findRefs(db, targets.map((t) => t.path), { kinds, force: true, space });
  return rows.map((r, i) => {
    const code = codeRefsFor(r.path, targets[i].kind);
    const places = placesOf(r.refs, code);
    return { path: targets[i].path, used: r.count + code.length > 0, places, summary: sentence(places) };
  });
}

module.exports = { checkUse, placesOf, sentence, PLACE };
