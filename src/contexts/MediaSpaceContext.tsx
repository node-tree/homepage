// ═══════════════════════════════════════════════════════════════
// 지금 화면이 어느 사진 보관함을 쓰는가 — 노드트리(기본) · 이소
//   이소 화면은 KkumdarakAuthProvider 가 통째로 이소로 감싼다. 그 안의 고르기 창 · 관리 화면 ·
//   올리기는 따로 지정하지 않아도 이소 보관함만 본다.
//   감싸는 것을 빠뜨려도 새지 않는다: 이소 로그인은 노드트리 문에서 서버가 돌려보낸다.
// ═══════════════════════════════════════════════════════════════

import React, { createContext, useContext } from 'react';
import { isoMediaAPI, MediaAPI, nodetreeMediaAPI } from '../services/imagekitAdminApi';

export interface MediaSpace {
  key: 'nodetree' | 'iso';
  label: string;
  api: MediaAPI;
  /** 폴더를 고르지 않고 올릴 때 들어갈 자리 */
  looseFolder: string;
}

export const NODETREE_SPACE: MediaSpace = {
  key: 'nodetree',
  label: '노드트리',
  api: nodetreeMediaAPI,
  looseFolder: '/uploads',
};

export const ISO_SPACE: MediaSpace = {
  key: 'iso',
  label: '이소',
  api: isoMediaAPI,
  looseFolder: '/2026/기타',
};

const MediaSpaceContext = createContext<MediaSpace>(NODETREE_SPACE);

export const useMediaSpace = (): MediaSpace => useContext(MediaSpaceContext);

export const MediaSpaceProvider: React.FC<{ space: MediaSpace; children: React.ReactNode }> = ({ space, children }) => (
  <MediaSpaceContext.Provider value={space}>{children}</MediaSpaceContext.Provider>
);
