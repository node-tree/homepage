// 이소 사진이 들어갈 폴더 — 사람이 고르지 않고 글이 정한다.
//   옮긴 사진도 같은 규칙으로 넣었다(backend/scripts/isoMediaMove.js).
const ROOT = '/2026';

export const ISO_FOLDERS = {
  news: `${ROOT}/마을소식`,
  signal: `${ROOT}/신호지도`,
  intro: `${ROOT}/소개`,
};

export const diaryFolder = (programName: string): string =>
  `${ROOT}/마을일기/${programName.normalize('NFC').replace(/[\s,.〈〉]+/g, '')}`;
