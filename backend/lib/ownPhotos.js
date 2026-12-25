// ═══════════════════════════════════════════════════════════════
// ownPhotos — 글은 자기 보관함 사진만 쓴다
//   노드트리 글에 이소 사진 주소를, 이소 글에 노드트리 사진 주소를 새로 넣으면 저장하지 않는다.
//   한쪽에서 지우거나 옮긴 사진이 다른 쪽 글을 깨뜨리는 일을 막는다.
// ═══════════════════════════════════════════════════════════════

const mongoose = require('mongoose');
const connectDB = require('../db');
const { urlRegex, buildMapper, replaceDeep } = require('./ikRefs');
const { getSpace, MOVES_COLLECTION } = require('./ikSpaces');

/** 값(임의 중첩) 안에 든 그 보관함의 사진 주소들. */
function urlsIn(value, endpoint) {
  if (!endpoint) return new Set();
  return new Set((JSON.stringify(value ?? null).match(urlRegex(endpoint)) || []).map((u) => u.replace(/^(https?:)?\/\//, '')));
}

/** 노드트리 글 저장 앞에 둔다(server.js). */
function nodetreePhotosOnly(req, res, next) {
  if (req.method !== 'POST' && req.method !== 'PUT' && req.method !== 'PATCH') return next();
  if (urlsIn(req.body, getSpace('iso').endpoint).size === 0) return next();
  return res.status(400).json({
    success: false,
    code: 'OTHER_SPACE',
    message: '이소 보관함의 사진 주소가 들어 있어 저장하지 않았습니다. 그 사진을 노드트리 쪽에 새로 올려 주십시오.',
  });
}

/**
 * 이소 글 저장 앞에 둔다(각 라우트의 로그인 확인 다음).
 *   1. 이미 이사한 사진의 옛 주소는 새 주소로 바꿔 저장한다. 이사 전에 열어 둔 편집 화면이
 *      옛 주소를 되살리지 않게 하기 위함이다.
 *   2. 그래도 남은 노드트리 주소 가운데 **새로 들어온 것**이 있으면 막는다. 이미 글에 있던 것은
 *      (이사 전에 파일이 사라진 사진 같은) 그대로 두어 다른 저장을 가로막지 않는다.
 *   이소 열쇠가 아직 없으면(이사 전) 아무것도 하지 않는다.
 */
const isoPhotosOnly = (Model) => async (req, res, next) => {
  try {
    const iso = getSpace('iso');
    const nodetree = getSpace('nodetree');
    if (!iso.ready || urlsIn(req.body, nodetree.endpoint).size === 0) return next();

    await connectDB();
    const moves = await mongoose.connection.db.collection(MOVES_COLLECTION).find({}).toArray();
    const mapper = buildMapper(moves.map((m) => ({ from: m._id, to: m.to, kind: 'file' })));
    req.body = replaceDeep(req.body, mapper, nodetree.endpoint, iso.endpoint).value;

    const left = urlsIn(req.body, nodetree.endpoint);
    if (left.size === 0) return next();
    const had = urlsIn(await Model.findOne().lean(), nodetree.endpoint);
    const added = [...left].filter((u) => !had.has(u));
    if (added.length === 0) return next();
    return res.status(400).json({
      success: false,
      code: 'OTHER_SPACE',
      message: `노드트리 보관함의 사진 주소가 ${added.length}개 들어 있어 저장하지 않았습니다. 그 사진을 이소 쪽에 새로 올려 주십시오.`,
    });
  } catch (error) {
    console.error('이소 사진 주소 확인 오류:', error);
    return res.status(500).json({ success: false, message: '사진 주소를 확인하지 못해 저장하지 않았습니다. 잠시 뒤 다시 저장해 주십시오.' });
  }
};

module.exports = { urlsIn, nodetreePhotosOnly, isoPhotosOnly };
