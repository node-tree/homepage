// ═══════════════════════════════════════════════════════════════
// 사진 보관함 API — 노드트리와 이소, 둘
//   · 계정 · 로그인 · 서버 문이 모두 다르다. 화면은 useMediaSpace() 로 자기 것을 받는다
//     (contexts/MediaSpaceContext). 한쪽 로그인으로 다른 쪽을 부르지 않는다.
//   · 업로드는 서버가 준 서명으로 ImageKit 에 직접 보낸다.
//     (ImageKit upload 에는 Bearer 가 아니라 서명 triple + publicKey 를 보낸다.)
//   · 자체 DB 저장 없음 — 반환 URL 만 화면에서 사용.
// ═══════════════════════════════════════════════════════════════

import { clearSiteAuthStorage } from '../contexts/AuthContext';

const isNodeTreeSite =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'nodetree.kr' ||
    window.location.hostname === 'www.nodetree.kr' ||
    window.location.hostname === 'isoartlab.com' ||
    window.location.hostname === 'www.isoartlab.com');

const API_BASE_URL = isNodeTreeSite
  ? '/api'
  : process.env.REACT_APP_API_URL ||
    (process.env.NODE_ENV === 'production' ? '/api' : 'http://localhost:8000/api');

const IK_UPLOAD_URL = 'https://upload.imagekit.io/api/v1/files/upload';

export interface IkAuthParams {
  token: string;
  expire: number;
  signature: string;
  publicKey: string;
  urlEndpoint: string;
  /** 다른 보관함의 주소 머리 — 이 주소로 시작하는 사진은 여기서 쓰지 않는다 */
  otherEndpoints: string[];
}

// ImageKit listFiles 응답 항목.
//   · 파일(type:'file'): fileId/url/size/fileType 등 보유.
//   · 폴더(type:'folder'): folderId/folderPath 만 있고 url/size/fileType 는 없다.
//   파일/폴더 공통으로 다루기 위해 폴더 전용 필드와 type 을 optional 로 둔다.
export interface IkFile {
  // 파일 전용 (폴더 항목엔 없을 수 있음)
  fileId: string;
  url: string;
  fileType: string;
  size: number;
  thumbnail?: string;
  height?: number;
  width?: number;
  // 공통
  name: string;
  filePath: string;
  createdAt: string;
  // 항목 종류 — 'file' | 'folder' (구버전/검색 응답엔 없을 수 있어 optional)
  type?: 'file' | 'folder';
  // 폴더 전용
  folderId?: string;
  folderPath?: string;
}

// 폴더 트리/자동완성용 경량 항목 (GET /imagekit/folders)
export interface IkFolder {
  folderId?: string;
  name: string;
  folderPath: string;
  type: 'folder';
}

// 파일 상세 (GET /imagekit/file/:fileId) — 목록에 없는 tags/updatedAt/mime 포함.
export interface IkFileDetail extends IkFile {
  tags?: string[] | null;
  AITags?: { name: string; confidence: number; source: string }[] | null;
  mime?: string;
  updatedAt?: string;
  hasAlpha?: boolean;
  versionInfo?: { id: string; name: string };
}

// 이동/복사 대상 — 경로와 함께 fileId 를 넘겨 목록 인덱스 지연에 흔들리지 않게 한다.
export interface IkTransferSource {
  filePath: string;
  fileId?: string;
}

// 복제 방식 이동/복사의 무결성 대조 결과(원본 ↔ 복제본).
export interface IkVerified {
  size: number;
  width: number | null;
  height: number | null;
  sourceSize: number;
  sourceWidth: number | null;
  sourceHeight: number | null;
}

export interface IkTransferResult {
  mode: 'move' | 'copy';
  sourceFilePath: string;
  destinationPath: string;
  newFileId: string;
  verified: IkVerified;
  refs?: IkRefsUpdate;
  originalDeleted: boolean;
  warning?: string;
}

// 일괄 이동 결과 — 부분 성공을 허용하므로 항목별 결과를 그대로 돌려받는다.
export interface IkBulkMoveResult {
  message: string;
  destinationPath: string;
  results: {
    sourceFilePath: string;
    destinationPath?: string;
    ok: boolean;
    error?: string;
    verified?: IkVerified;
    originalDeleted?: boolean;
    warning?: string;
  }[];
  refs?: IkRefsUpdate;
}

// 이동/이름변경 대상 경로를 참조하는 곳 — 자체 DB(자동 치환) + 소스코드(수동).
export interface IkRefItem {
  path: string;
  kind: string;
  db: { count: number; byCollection: Record<string, number>; refs: { collection: string; _id: string; field: string; title?: string }[] };
  /** 사람이 읽는 자리 이름 — 'ART WORK 〈역류〉' */
  places?: string[];
  code: { count: number; refs: { file: string; line: number; path: string }[] };
}

export interface IkRefsResult {
  items: IkRefItem[];
  totalDb: number;
  totalCode: number;
  codeRefsGeneratedAt: string | null;
}

// 이동/이름변경 응답에 실린 DB 참조 갱신 결과.
export interface IkRefsUpdate {
  updated: boolean;
  skipped?: boolean;
  reason?: string;
  error?: string;
  batchId?: string;
  documents?: number;
  refsUpdated?: Record<string, number>;
  failures?: { collection: string; _id: string; error: string }[];
}

// moveFolder/renameFolder 는 비동기 작업(jobId) — 상태를 폴링해 완료를 확인한다.
export interface IkBulkJob {
  jobId: string;
  status?: string;
  type?: string;
  [k: string]: unknown;
}

export interface IkUploadResult {
  fileId: string;
  name: string;
  url: string;
  filePath: string;
  thumbnailUrl?: string;
  height?: number;
  width?: number;
  size?: number;
}

// 라이브러리 사용 용량 — 현재 버전 파일(type:'file') 합계 기준.
export interface IkUsage {
  totalBytes: number;
  fileCount: number;
}

// fetch 는 올라가는 정도를 알려 주지 않는다 → 진행 표시가 필요할 때만 XHR.
function postWithProgress(form: FormData, onProgress: (ratio: number) => void): Promise<IkUploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', IK_UPLOAD_URL);
    xhr.timeout = 180000;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let data: any = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* 아래에서 상태 코드로 알린다 */
      }
      if (xhr.status >= 200 && xhr.status < 300 && data?.url) resolve(data as IkUploadResult);
      else reject(new Error(data?.message || `업로드 실패 (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('연결이 끊겼습니다.'));
    xhr.ontimeout = () => reject(new Error('시간이 너무 오래 걸려 멈췄습니다.'));
    xhr.send(form);
  });
}

/** 글 사진이 들어갈 자리 — 규칙은 백엔드 lib/postMedia.js 한곳에 있다. */
export interface IkPostFolder {
  folder: string;
  /** names 와 같은 차례의 파일 이름(확장자 없음) */
  stems: string[];
}

/** 일괄 지우기 결과 — 쓰는 그림은 지우지 않고 blocked 로 돌아온다. */
export interface IkBulkDeleteResult {
  deletedIds: string[];
  blocked: { fileId: string; name: string; usedIn: string[] }[];
  message: string;
}

interface SpaceConfig {
  path: string;
  tokenKey: string;
  denied: string;
  clearLogin: () => void;
}

function createMediaAPI(cfg: SpaceConfig) {
  const base = `${API_BASE_URL}${cfg.path}`;

  function authHeaders(extra?: Record<string, string>): Record<string, string> {
    const token = localStorage.getItem(cfg.tokenKey);
    const headers: Record<string, string> = { ...(extra || {}) };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  }

  // 401(로그인 끝남) → AUTH_EXPIRED, 403(이 보관함 사람이 아님) → FORBIDDEN.
  async function handleAuthErrors(response: Response): Promise<void> {
    if (response.status !== 401 && response.status !== 403) return;
    const expired = response.status === 401;
    // 서버가 거부한 토큰은 바로 치운다. 남겨 두면 화면이 「로그인됨」으로 알고 있다.
    if (expired) cfg.clearLogin();
    const err = new Error(expired ? '로그인이 끝났습니다. 다시 로그인해 주십시오.' : cfg.denied) as Error & {
      code?: string;
    };
    err.code = expired ? 'AUTH_EXPIRED' : 'FORBIDDEN';
    throw err;
  }

  // 공통 JSON 호출 — 인증 헤더 + 401/403 처리 + 백엔드 message 그대로 전달.
  //   백엔드는 ImageKit 원문 메시지를 내려주므로(키는 서버에서 마스킹) 사용자에게 그대로 보인다.
  async function requestJson<T>(
    path: string,
    init: { method?: string; body?: unknown; signal?: AbortSignal } = {},
    fallbackMsg = '요청 실패'
  ): Promise<T> {
    const hasBody = init.body !== undefined;
    const res = await fetch(`${base}${path}`, {
      method: init.method || 'GET',
      headers: authHeaders(hasBody ? { 'Content-Type': 'application/json' } : undefined),
      body: hasBody ? JSON.stringify(init.body) : undefined,
      signal: init.signal,
    });
    await handleAuthErrors(res);
    const data = await res.json().catch(() => ({} as any));
    if (!res.ok || !data.success) {
      throw new Error(data?.message || `${fallbackMsg} (${res.status})`);
    }
    return data as T;
  }

  const api = {
    // 업로드 서명 파라미터 + 공개값 조회 (백엔드 → ImageKit)
    getAuthParams: async (signal?: AbortSignal): Promise<IkAuthParams> =>
      requestJson<IkAuthParams>('/auth', { signal }, '올릴 준비를 하지 못했습니다'),

    // 미디어 라이브러리 목록 조회
    //   · path 를 생략하면 라이브러리 전체(전역 검색). sort 는 백엔드 화이트리스트로 검증된다.
    listFiles: async (
      params: {
        path?: string;
        searchQuery?: string;
        skip?: number;
        limit?: number;
        sort?: string;
      } = {},
      signal?: AbortSignal
    ): Promise<IkFile[]> => {
      const qs = new URLSearchParams();
      if (params.path) qs.set('path', params.path);
      if (params.searchQuery) qs.set('searchQuery', params.searchQuery);
      if (typeof params.skip === 'number') qs.set('skip', String(params.skip));
      if (typeof params.limit === 'number') qs.set('limit', String(params.limit));
      if (params.sort) qs.set('sort', params.sort);
      const data = await requestJson<{ files: IkFile[] }>(`/list?${qs.toString()}`, { signal }, '목록 조회 실패');
      return data.files || [];
    },

    // 폴더 전용 목록 — 사이드 트리 지연 로드 / 경로 자동완성 소스.
    //   all:true 면 path 없이 조회(라이브러리 폴더 일괄).
    listFolders: async (
      params: { path?: string; all?: boolean } = {},
      signal?: AbortSignal
    ): Promise<IkFolder[]> => {
      const qs = new URLSearchParams();
      if (params.all) qs.set('all', '1');
      else if (params.path) qs.set('path', params.path);
      const data = await requestJson<{ folders: IkFolder[] }>(
        `/folders?${qs.toString()}`,
        { signal },
        '폴더 목록 조회 실패'
      );
      return data.folders || [];
    },

    // 파일 상세 — 상세 패널(태그·해상도·수정일·버전) 용.
    getFileDetails: async (fileId: string, signal?: AbortSignal): Promise<IkFileDetail> => {
      const data = await requestJson<{ file: IkFileDetail }>(
        `/file/${encodeURIComponent(fileId)}`,
        { signal },
        '파일 상세 조회 실패'
      );
      return data.file;
    },

    // 사용 용량 조회 (백엔드가 type:'file' 전체를 페이지네이션 합산)
    getUsage: async (signal?: AbortSignal): Promise<IkUsage> => {
      const data = await requestJson<IkUsage>('/usage', { signal }, '용량 조회 실패');
      return { totalBytes: Number(data.totalBytes) || 0, fileCount: Number(data.fileCount) || 0 };
    },

    // 파일 삭제
    deleteFile: async (fileId: string, signal?: AbortSignal): Promise<void> => {
      const res = await fetch(`${base}/file/${encodeURIComponent(fileId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
        signal,
      });
      await handleAuthErrors(res);
      const data = await res.json().catch(() => ({} as any));
      // 409 = 쓰는 그림이라 막음 — 어디서 쓰는지 서버 말을 그대로 보인다.
      if (!res.ok || !data.success) throw new Error(data.message || `삭제 실패 (${res.status})`);

    },

    // 폴더 삭제 (안의 파일/하위폴더까지 모두 재귀 삭제). folderPath 는 body 로 전달.
    deleteFolder: async (folderPath: string, signal?: AbortSignal): Promise<void> => {
      const res = await fetch(`${base}/folder`, {
        method: 'DELETE',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ folderPath }),
        signal,
      });
      await handleAuthErrors(res);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || `폴더 삭제 실패 (${res.status})`);
      }
    },

    // ImageKit 업로드 엔드포인트로 직접 multipart POST.
    //   서명 파라미터는 매 업로드마다 새로 받아 만료를 피한다.
    //   · overwriteFile:true + useUniqueFileName:false + 같은 folder/fileName 이면
    //     기존 파일을 "같은 경로에 새 버전"으로 교체한다 → URL 이 유지돼 게시물이 깨지지 않는다.
    //     (이미지 편집 저장이 이 조합을 쓴다. 교체 후에는 반드시 purgeCache 로 CDN 을 비운다.)
    uploadFile: async (
      blob: Blob,
      fileName: string,
      opts: {
        folder?: string;
        useUniqueFileName?: boolean;
        overwriteFile?: boolean;
        /** ImageKit 이 받으면서 할 변환(HEIC → JPEG 등) */
        pre?: string;
        /** 0~1. 있으면 올라가는 정도를 알려 준다 */
        onProgress?: (ratio: number) => void;
      } = {}
    ): Promise<IkUploadResult> => {
      const authParams = await api.getAuthParams();

      const form = new FormData();
      form.append('file', blob, fileName);
      form.append('fileName', fileName);
      form.append('publicKey', authParams.publicKey);
      form.append('signature', authParams.signature);
      form.append('expire', String(authParams.expire));
      form.append('token', authParams.token);
      form.append('useUniqueFileName', String(opts.useUniqueFileName !== false));
      if (opts.overwriteFile !== undefined) {
        form.append('overwriteFile', String(opts.overwriteFile));
      }
      if (opts.folder) form.append('folder', opts.folder);
      if (opts.pre) form.append('transformation', JSON.stringify({ pre: opts.pre }));
      if (opts.onProgress) return postWithProgress(form, opts.onProgress);

      const res = await fetch(IK_UPLOAD_URL, { method: 'POST', body: form });
      if (!res.ok) {
        let msg = `업로드 실패 (${res.status})`;
        try {
          const errData = await res.json();
          if (errData?.message) msg = errData.message;
        } catch {
          /* noop */
        }
        throw new Error(msg);
      }
      return (await res.json()) as IkUploadResult;
    },

    // ── 이동 · 이름변경 · 일괄 작업 ─────────────────────────────
    //   ⚠️ 모두 ImageKit URL(경로 기반)을 즉시 바꾼다 → 기존 URL 참조는 깨진다.
    //      호출측 UI 에서 반드시 경고를 노출할 것.

    // 파일 1건 이동 (destinationPath 는 "폴더" 경로)
    //   fileId 를 함께 보내면 백엔드가 목록 검색 없이 메타를 바로 읽는다(인덱스 지연 회피).
    moveFile: async (
      sourceFilePath: string,
      destinationPath: string,
      fileId?: string,
      signal?: AbortSignal
    ): Promise<IkTransferResult> => {
      return await requestJson<IkTransferResult>(
        '/file/move',
        { method: 'POST', body: { sourceFilePath, destinationPath, fileId }, signal },
        '파일 이동 실패'
      );
    },

    // 파일 1건 복사 (원본 유지 — 용량 증가)
    copyFile: async (
      sourceFilePath: string,
      destinationPath: string,
      fileId?: string,
      signal?: AbortSignal
    ): Promise<IkTransferResult> => {
      return await requestJson<IkTransferResult>(
        '/file/copy',
        { method: 'POST', body: { sourceFilePath, destinationPath, fileId }, signal },
        '파일 복사 실패'
      );
    },

    // 파일 이름변경. purgeCache:true 면 CDN 캐시 퍼지까지 요청한다.
    renameFile: async (
      filePath: string,
      newFileName: string,
      opts: { purgeCache?: boolean } = {},
      signal?: AbortSignal
    ): Promise<{ purgeRequestId?: string; refs?: IkRefsUpdate }> => {
      return await requestJson<{ purgeRequestId?: string; refs?: IkRefsUpdate }>(
        '/file/rename',
        {
          method: 'PUT',
          body: { filePath, newFileName, purgeCache: opts.purgeCache === true },
          signal,
        },
        '파일 이름 변경 실패'
      );
    },

    // 일괄 삭제 (최대 100개) — ImageKit batch/deleteByFileIds
    bulkDeleteFiles: async (fileIds: string[], signal?: AbortSignal): Promise<IkBulkDeleteResult> => {
      const data = await requestJson<{
        successfullyDeletedFileIds?: string[];
        blocked?: IkBulkDeleteResult['blocked'];
        message?: string;
      }>('/files/bulk-delete', { method: 'POST', body: { fileIds }, signal }, '일괄 삭제 실패');
      const deletedIds = data.successfullyDeletedFileIds || fileIds;
      return { deletedIds, blocked: data.blocked || [], message: data.message || `${deletedIds.length}개를 지웠습니다.` };
    },

    // 글 사진의 폴더와 파일 이름
    getPostFolder: async (
      body: { kind: 'work' | 'filed'; title: string; urls: string[]; names?: string[] },
      signal?: AbortSignal
    ): Promise<IkPostFolder> => {
      return await requestJson<IkPostFolder>(
        '/post-folder',
        { method: 'POST', body, signal },
        '사진 폴더를 정하지 못했습니다'
      );
    },

    // 일괄 이동 — 백엔드가 순차 처리하고 항목별 결과를 한 번에 돌려준다(부분 성공 허용).
    //   항목마다 fileId 를 함께 보낸다 — 백엔드가 경로 검색(목록 인덱스)에 의존하지 않게.
    bulkMoveFiles: async (
      sourceFiles: IkTransferSource[],
      destinationPath: string,
      signal?: AbortSignal
    ): Promise<IkBulkMoveResult> => {
      return await requestJson<IkBulkMoveResult>(
        '/files/bulk-move',
        { method: 'POST', body: { sourceFiles, destinationPath }, signal },
        '일괄 이동 실패'
      );
    },

    // 폴더 이동 — 비동기(jobId). waitForJob 으로 완료를 확인한다.
    moveFolder: async (
      sourceFolderPath: string,
      destinationPath: string,
      signal?: AbortSignal
    ): Promise<{ jobId: string | null; jobCompleted?: boolean; refs?: IkRefsUpdate }> => {
      return await requestJson<{ jobId: string | null; jobCompleted?: boolean; refs?: IkRefsUpdate }>(
        '/folder/move',
        { method: 'POST', body: { sourceFolderPath, destinationPath }, signal },
        '폴더 이동 실패'
      );
    },

    // 폴더 이름변경 — 비동기(jobId). ImageKit bulkJobs/renameFolder.
    renameFolder: async (
      folderPath: string,
      newFolderName: string,
      opts: { purgeCache?: boolean } = {},
      signal?: AbortSignal
    ): Promise<{ jobId: string | null; jobCompleted?: boolean; refs?: IkRefsUpdate }> => {
      return await requestJson<{ jobId: string | null; jobCompleted?: boolean; refs?: IkRefsUpdate }>(
        '/folder/rename',
        {
          method: 'POST',
          body: { folderPath, newFolderName, purgeCache: opts.purgeCache === true },
          signal,
        },
        '폴더 이름 변경 실패'
      );
    },

    // 경로를 참조하는 곳 조회(이동 전 미리보기). 폴더면 하위까지 합산된다.
    //   ImageKit 키가 없어도 동작한다(자체 DB 만 읽는다).
    getRefs: async (
      paths: string[],
      kinds: Record<string, 'file' | 'folder'> = {},
      signal?: AbortSignal
    ): Promise<IkRefsResult> => {
      return await requestJson<IkRefsResult>(
        '/refs',
        { method: 'POST', body: { paths, kinds }, signal },
        '참조 조회 실패'
      );
    },

    // 치환 로그 되돌리기(문서 단위 또는 배치 단위)
    rollbackRefs: async (
      target: { logId?: string; batchId?: string },
      signal?: AbortSignal
    ): Promise<{ entries: number; restored: Record<string, number> }> => {
      return await requestJson<{ entries: number; restored: Record<string, number> }>(
        '/refs/rollback',
        { method: 'POST', body: target, signal },
        '롤백 실패'
      );
    },

    // CDN 캐시 퍼지 — 원본을 덮어쓴 뒤 URL 이 그대로일 때 필수.
    //   퍼지는 비동기(수 분)라 requestId 만 받고 즉시 반환한다.
    purgeCache: async (url: string, signal?: AbortSignal): Promise<{ requestId: string | null }> => {
      return await requestJson<{ requestId: string | null }>(
        '/purge',
        { method: 'POST', body: { url }, signal },
        'CDN 캐시 퍼지 실패'
      );
    },

    // 벌크 작업 상태 1회 조회
    getBulkJob: async (jobId: string, signal?: AbortSignal): Promise<IkBulkJob> => {
      const data = await requestJson<{ job: IkBulkJob }>(
        `/bulk-job/${encodeURIComponent(jobId)}`,
        { signal },
        '작업 상태 조회 실패'
      );
      return data.job;
    },

    // 벌크 작업 완료 대기 — 1.2초 간격 폴링, 최대 timeoutMs.
    //   ImageKit 은 status:'Completed' 로 완료를 알린다. 타임아웃이어도 실패로 보지 않고
    //   false 를 돌려주어 호출측이 "진행 중" 으로 안내할 수 있게 한다.
    waitForJob: async (jobId: string, timeoutMs = 30000): Promise<boolean> => {
      const started = Date.now();
      while (Date.now() - started < timeoutMs) {
        try {
          const job = await api.getBulkJob(jobId);
          const status = String((job as any)?.status || '').toLowerCase();
          if (status === 'completed') return true;
        } catch {
          // 폴링 실패는 무시하고 재시도 — 작업 자체는 서버에서 계속 진행된다.
        }
        await new Promise((r) => setTimeout(r, 1200));
      }
      return false;
    },

    // 현재 경로 아래에 새 폴더 생성 (백엔드 → ImageKit createFolder).
    createFolder: async (
      folderName: string,
      parentFolderPath: string = '/',
      signal?: AbortSignal
    ): Promise<void> => {
      const res = await fetch(`${base}/folder`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ folderName, parentFolderPath }),
        signal,
      });
      await handleAuthErrors(res);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || `폴더 생성 실패 (${res.status})`);
      }
    },
  };

  return api;
}

export type MediaAPI = ReturnType<typeof createMediaAPI>;

/** 노드트리 사진 보관함 — 사이트 관리자 로그인 */
export const nodetreeMediaAPI: MediaAPI = createMediaAPI({
  path: '/imagekit',
  tokenKey: 'auth_token',
  denied: '노드트리 관리자만 쓸 수 있습니다.',
  clearLogin: clearSiteAuthStorage,
});

/** 이소 사진 보관함 — 이소 편집 로그인 */
export const isoMediaAPI: MediaAPI = createMediaAPI({
  path: '/iso-media',
  tokenKey: 'kkumdarak_token',
  denied: '이소 편집 로그인이 필요합니다.',
  clearLogin: () => localStorage.removeItem('kkumdarak_token'),
});
