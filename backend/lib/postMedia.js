// ═══════════════════════════════════════════════════════════════
// postMedia — 글 사진의 폴더 · 이름 규칙(한곳)
//
//   사람이 폴더를 고르지 않는다. 글이 정한다.
//   · 이미 사진이 있는 글: 그 글 사진이 가장 많이 모인 폴더를 그대로 쓴다.
//     → 제목을 바꿔도 폴더는 안 바뀐다(주소가 경로 기반이라 옮기면 링크가 죽는다).
//   · 사진이 없는 글: /mcwjd/work|workshop/<제목>
//   · 파일 이름: <폴더 이름>-<원래 이름>.jpg (겹침 방지 꼬리표는 ImageKit 이 붙인다)
//     순서 번호는 넣지 않는다 — 순서는 글이 가진다.
//   편집 화면(POST /api/imagekit/post-folder)과 맥 명령(scripts/uploadPostImages.js)이 함께 쓴다.
// ═══════════════════════════════════════════════════════════════

const { endpoint } = require('./ikRefs');

/** 글 종류별 뿌리 폴더 */
const ROOTS = { work: '/mcwjd/work', filed: '/mcwjd/workshop' };

/** 제목 → 폴더 이름. 괄호 속 풀이와 문장부호를 덜어낸다. */
function slugOf(title) {
  const s = String(title || '')
    .normalize('NFC')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '');
  return Array.from(s).slice(0, 40).join('').replace(/_+$/, '');
}

/** ImageKit 주소 → 폴더 경로(원문 자모 형태 유지). 우리 주소가 아니면 null. */
function folderOfUrl(url) {
  const host = endpoint().replace(/^https?:\/\//, '');
  const m = String(url || '').match(/^(?:https?:)?\/\/(.+)$/);
  if (!m || !m[1].startsWith(`${host}/`)) return null;
  let p = m[1].slice(host.length).split(/[?#]/)[0];
  try {
    p = decodeURIComponent(p);
  } catch {
    /* 깨진 인코딩은 원문 유지 */
  }
  const dir = p.slice(0, p.lastIndexOf('/'));
  return dir || '/';
}

function isPostFolder(dir) {
  return Object.values(ROOTS).some((root) => dir.startsWith(`${root}/`));
}

/**
 * 글의 사진 폴더를 정한다.
 *   { kind:'work'|'filed', title, urls:[글에 이미 있는 사진 주소] } → { folder, nameBase, from }
 *   from: 'photos'(이미 있는 사진) | 'title'(제목) | 'date'(제목 없음)
 */
function folderFor({ kind, title, urls = [] }, now = new Date()) {
  const root = ROOTS[kind];
  if (!root) throw new Error(`알 수 없는 글 종류입니다: ${kind}`);
  const count = new Map();
  for (const u of urls) {
    const dir = folderOfUrl(u);
    if (dir && isPostFolder(dir)) count.set(dir, (count.get(dir) || 0) + 1);
  }
  let folder = null;
  for (const [dir, n] of count) if (!folder || n > count.get(folder)) folder = dir;

  let from = 'photos';
  if (!folder) {
    let name = slugOf(title);
    from = 'title';
    if (!name) {
      const kst = new Date(now.getTime() + 9 * 3600 * 1000).toISOString();
      name = `글_${kst.slice(0, 10).replace(/-/g, '')}`;
      from = 'date';
    }
    folder = `${root}/${name}`;
  }
  return { folder, nameBase: folder.slice(folder.lastIndexOf('/') + 1).normalize('NFC'), from };
}

/** 원래 파일 이름 → 올릴 이름(확장자 없이). 카메라 번호가 남아 맥의 원본을 찾을 수 있다. */
function stemFor(nameBase, original) {
  const stem = String(original || '')
    .normalize('NFC')
    .replace(/\.[^.]+$/, '')
    .replace(/[^\p{L}\p{N}-]+/gu, '_')
    .replace(/^_+|_+$/g, '');
  const short = Array.from(stem).slice(0, 60).join('');
  // 이미 글 이름으로 시작하는 파일은 이름을 겹쳐 붙이지 않는다.
  if (!short) return nameBase;
  return short.startsWith(nameBase) ? short : `${nameBase}-${short}`;
}

module.exports = { ROOTS, slugOf, folderOfUrl, folderFor, stemFor };
