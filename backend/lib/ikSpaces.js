// ═══════════════════════════════════════════════════════════════
// ikSpaces — 사진 보관함 둘: 노드트리 · 이소
//
//   계정 · 열쇠 · 한도 · 들어가는 사람이 모두 다르다. 서로 넘어가는 길은 두지 않는다.
//     노드트리  IMAGEKIT_*      /api/imagekit    사이트 관리자(role:'admin')
//     이소      ISO_IMAGEKIT_*  /api/iso-media   이소 편집 로그인(scope:'kkumdarak')
//   열쇠가 없는 보관함은 「준비 중」으로 멈춘다. 다른 보관함으로 대신 보내지 않는다.
// ═══════════════════════════════════════════════════════════════

const ImageKit = require('imagekit');
const { DEFAULT_ENDPOINT } = require('./ikRefs');

const DEFS = {
  nodetree: {
    label: '노드트리',
    env: 'IMAGEKIT',
    defaultEndpoint: DEFAULT_ENDPOINT,
    /** 주소를 바꾼 기록(되돌리기용) */
    log: 'imagekit_ref_log',
    admits: (t) => t.role === 'admin',
    denied: '노드트리 관리자만 쓸 수 있습니다.',
  },
  iso: {
    label: '이소',
    env: 'ISO_IMAGEKIT',
    defaultEndpoint: '',
    log: 'iso_imagekit_ref_log',
    admits: (t) => t.scope === 'kkumdarak',
    denied: '이소 편집 로그인이 필요합니다.',
  },
};

/** 노드트리 계정에서 이소 계정으로 옮긴 사진 표 — { _id: 옛 경로(비교용), to: 새 경로 } */
const MOVES_COLLECTION = 'iso_media_moves';

const clients = new Map();

function cleanEndpoint(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s.replace(/^http:/i, 'https:') : `https://${s}`;
}

/**
 * 보관함 하나.
 *   { key, label, log, admits, denied, endpoint, accountId, publicKey, privateKey, ik, ready, why }
 *   ready 가 false 면 why 에 까닭(사람 말)이 있고 ik 는 null.
 */
function getSpace(key) {
  const def = DEFS[key];
  if (!def) throw new Error(`알 수 없는 사진 보관함입니다: ${key}`);
  const publicKey = String(process.env[`${def.env}_PUBLIC_KEY`] || '').trim();
  const privateKey = String(process.env[`${def.env}_PRIVATE_KEY`] || '').trim();
  const configured = cleanEndpoint(process.env[`${def.env}_URL_ENDPOINT`]);
  const endpoint = configured || def.defaultEndpoint;

  let why = '';
  if (!publicKey || !privateKey || !configured) {
    why = `${def.label} 사진 보관함을 준비하고 있습니다(서버에 열쇠가 없습니다).`;
  } else if (key !== 'nodetree' && endpoint === getSpace('nodetree').endpoint) {
    // 이소 자리에 노드트리 열쇠를 넣은 실수 — 섞이느니 멈춘다.
    why = `${def.label} 사진 보관함에 노드트리 계정이 들어 있어 멈췄습니다.`;
  }

  let ik = null;
  if (!why) {
    const id = [key, publicKey, privateKey, endpoint].join('\n');
    if (!clients.has(id)) clients.set(id, new ImageKit({ publicKey, privateKey, urlEndpoint: endpoint }));
    ik = clients.get(id);
  }
  return {
    key,
    label: def.label,
    log: def.log,
    admits: def.admits,
    denied: def.denied,
    endpoint,
    accountId: endpoint.slice(endpoint.lastIndexOf('/') + 1),
    publicKey,
    privateKey,
    ik,
    ready: !why,
    why,
  };
}

/** 두 보관함의 열쇠 — 오류 문구에 섞였을 때 가리기 위함 */
function secrets() {
  return Object.values(DEFS)
    .flatMap((d) => [process.env[`${d.env}_PRIVATE_KEY`], process.env[`${d.env}_PUBLIC_KEY`]])
    .filter((s) => s && s.length > 8);
}

module.exports = { getSpace, secrets, SPACE_KEYS: Object.keys(DEFS), LOGS: Object.values(DEFS).map((d) => d.log), MOVES_COLLECTION };
