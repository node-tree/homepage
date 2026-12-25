// ═══════════════════════════════════════════════════════════════
// ImageKitPicker — 에디터용 ImageKit 이미지 피커 모달
//   · 기존 이미지 검색·폴더 탐색 + 신규 업로드(장변 2400px 자동 리사이즈).
//   · 선택 시 onSelect(url) — 단일/다중 선택 지원.
//   · 삽입 URL 변환은 호출측(블록 직렬화)에서 ikUrl 규칙으로 처리.
//   · 목록 페칭(useIkList)·경로 유틸(utils/ikPath)은 MediaAdmin 과 공유한다.
//     예전에는 두 파일이 normalizePath/parentPath/isFolder/loadList 를 각자 복제하고
//     있었다 — 한쪽만 고쳐지는 사고를 막기 위해 공용 모듈로 합쳤다.
// ═══════════════════════════════════════════════════════════════

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IkFile, IkUploadResult } from '../../services/imagekitAdminApi';
import { useMediaSpace } from '../../contexts/MediaSpaceContext';
import { isImageFile, prepareImageForUpload } from '../../utils/imageResize';
import { ikUrl } from '../../utils/ikUrl';
import { isFolder, normalizePath, parentPath, folderTargetPath } from '../../utils/ikPath';
import { useIkList } from '../../hooks/useIkList';
// 피커 스타일(.ikp-*)은 BlockEditor.css 에 정의됨. BlockEditor 가 렌더되지 않는
// 화면(예: 꿈다락 마을일기)에서도 피커가 올바로 보이도록 직접 import 한다.
import './BlockEditor.css';

const PAGE_SIZE = 40;

// 마지막 사용 폴더 기억(같은 탭 세션 한정). 보관함마다 따로 기억한다.
const lastPathKey = (space: string) => `ikp:lastPath:${space}`;
function readLastPath(space: string): string {
  try {
    const v = sessionStorage.getItem(lastPathKey(space));
    return v && typeof v === 'string' ? v : '/';
  } catch {
    return '/';
  }
}
function writeLastPath(space: string, path: string): void {
  try {
    sessionStorage.setItem(lastPathKey(space), path || '/');
  } catch {
    /* sessionStorage 불가 환경 — 무시(기능만 비활성) */
  }
}

interface UploadRow {
  id: string;
  name: string;
  status: 'resizing' | 'uploading' | 'done' | 'error';
  url?: string;
  error?: string;
}

interface ImageKitPickerProps {
  open: boolean;
  onClose: () => void;
  // 선택 콜백. multiple 이면 여러 번 호출되거나 배열로 전달.
  onSelect: (urls: string[]) => void;
  multiple?: boolean;
  title?: string;
  /** 처음 열 폴더이자 올릴 폴더. 주면 마지막에 본 폴더 대신 여기서 연다. */
  homeFolder?: string;
}

const ImageKitPicker: React.FC<ImageKitPickerProps> = ({
  open,
  onClose,
  onSelect,
  multiple = false,
  title = '이미지 선택',
  homeFolder,
}) => {
  const { api, key: spaceKey, label: spaceLabel, looseFolder } = useMediaSpace();
  const [browsePath, setBrowsePath] = useState<string>(() => readLastPath(spaceKey));
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  // 목록 페칭이 아닌 "동작"(폴더 생성·삭제) 실패 메시지 — 재조회로 지워지면 안 되므로 분리.
  const [actionError, setActionError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [directUrl, setDirectUrl] = useState('');
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  // 삭제 2단계 확인 — 휴지통 클릭으로 무장(pendingDelete) 후 확인 클릭으로 실행.
  const [pendingDelete, setPendingDelete] = useState<
    { kind: 'file'; id: string; name: string } | { kind: 'folder'; path: string; name: string } | null
  >(null);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 목록 오류 처리 — 훅에 위임(true 반환 시 훅은 에러 표시를 하지 않는다).
  //   · 복원/설정한 폴더가 삭제됐거나 조회 실패 → 루트로 graceful 폴백(비루트일 때).
  //   · browsePath 는 ref 로 읽는다 — 콜백 아이덴티티가 바뀌면 재조회 루프가 된다.
  const browsePathRef = useRef(browsePath);
  browsePathRef.current = browsePath;
  const handleListError = useCallback((e: any) => {
    if (e?.code === 'AUTH_EXPIRED' || e?.code === 'FORBIDDEN') {
      setActionError(e.message);
      return true;
    }
    const cur = browsePathRef.current;
    if (cur && cur !== '/') {
      writeLastPath(spaceKey, '/');
      setBrowsePath('/'); // browsePath 변경 → 훅이 루트로 재조회(검색어는 유지)
      return true;
    }
    return false;
  }, [spaceKey]);

  // 폴더 설정과 검색을 연동: 현재 폴더(browsePath)를 항상 path 로 보내 검색·목록을
  // 같은 폴더로 스코프한다. 폴더를 바꾸면 검색 결과도 그 폴더 기준으로 갱신된다.
  const {
    files,
    setFiles,
    loading: listLoading,
    error: listError,
    hasMore,
    loadMore,
    reload,
  } = useIkList({
    path: browsePath,
    search,
    enabled: open,
    pageSize: PAGE_SIZE,
    handleError: handleListError,
  });

  // 열릴 때마다 마지막 사용 폴더(sessionStorage)를 복원 — 다른 마운트/페이지에서도 이어진다.
  //   검색어는 복원하지 않는다. 저장값과 현재 경로가 같으면 그대로 둔다(불필요한 재로드 방지).
  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      const last = homeFolder || readLastPath(spaceKey);
      if (last !== browsePath) setBrowsePath(last);
    }
    prevOpenRef.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 목록 재조회는 useIkList 가 담당한다 — 여기서는 조건 변경에 따른 UI 상태만 정리.
  useEffect(() => {
    if (!open) return;
    setPendingDelete(null);
    setActionError(null);
  }, [open, browsePath, search]);

  useEffect(() => {
    if (!open) {
      // 닫힐 때 현재 폴더를 기억(검색어는 기억하지 않음 — 아래에서 초기화).
      writeLastPath(spaceKey, browsePath);
      setSelected(new Set());
      setUploads([]);
      setSearch('');
      setSearchInput('');
      setDirectUrl('');
      setNewFolderOpen(false);
      setNewFolderName('');
      setPendingDelete(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 폴더 진입 = 검색 스코프 변경. 활성 검색어는 유지해 새 폴더 기준으로 검색이 재실행된다.
  const enterFolder = useCallback((target: string) => {
    const norm = normalizePath(target);
    setBrowsePath(norm);
    writeLastPath(spaceKey, norm);
  }, [spaceKey]);

  // 현재 경로 아래 새 폴더 생성 → 성공 시 해당 폴더로 진입.
  const submitNewFolder = useCallback(async () => {
    const name = newFolderName.trim();
    if (!name || creatingFolder) return;
    if (/[\\/]/.test(name) || name.includes('..')) {
      setActionError('폴더 이름에 / \\ .. 는 사용할 수 없습니다.');
      return;
    }
    setCreatingFolder(true);
    setActionError(null);
    try {
      await api.createFolder(name, browsePath || '/');
      setNewFolderOpen(false);
      setNewFolderName('');
      // 생성한 폴더로 진입(목록 자동 갱신은 browsePath 변경 effect 가 처리).
      enterFolder(`${normalizePath(browsePath)}/${name}`);
    } catch (e: any) {
      setActionError(e?.message || '폴더 생성에 실패했습니다.');
    } finally {
      setCreatingFolder(false);
    }
  }, [api, newFolderName, creatingFolder, browsePath, enterFolder]);

  // 휴지통 클릭 = 삭제 무장(아직 안 지움). 같은 항목 다시 클릭하면 해제(토글).
  const armDeleteFile = useCallback((f: IkFile) => {
    setPendingDelete((p) =>
      p && p.kind === 'file' && p.id === f.fileId ? null : { kind: 'file', id: f.fileId, name: f.name }
    );
  }, []);
  const armDeleteFolder = useCallback((path: string, name: string) => {
    const norm = normalizePath(path);
    setPendingDelete((p) =>
      p && p.kind === 'folder' && p.path === norm ? null : { kind: 'folder', path: norm, name }
    );
  }, []);
  const cancelDelete = useCallback(() => setPendingDelete(null), []);

  // 확인 클릭 = 실제 삭제. 파일은 목록에서 제거, 폴더는 (현재 폴더 삭제 시) 상위로 이동.
  const confirmDelete = useCallback(async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    setActionError(null);
    try {
      if (pendingDelete.kind === 'file') {
        await api.deleteFile(pendingDelete.id);
        setFiles((prev) => prev.filter((f) => f.fileId !== pendingDelete.id));
        setSelected((prev) => {
          // 삭제된 파일이 선택돼 있었다면 선택 해제(url 기준).
          const target = files.find((f) => f.fileId === pendingDelete.id);
          if (!target) return prev;
          const next = new Set(prev);
          next.delete(target.url);
          return next;
        });
      } else {
        await api.deleteFolder(pendingDelete.path);
        const cur = normalizePath(browsePath);
        if (cur === pendingDelete.path || cur.startsWith(pendingDelete.path + '/')) {
          // 현재 보고 있는(또는 그 하위) 폴더를 지웠으면 상위로 이동.
          const up = parentPath(pendingDelete.path) || '/';
          enterFolder(up);
        } else {
          reload(); // 목록에서만 제거 — 재조회로 갱신.
        }
      }
      setPendingDelete(null);
    } catch (e: any) {
      setActionError(e?.message || '삭제에 실패했습니다.');
    } finally {
      setDeleting(false);
    }
  }, [api, pendingDelete, deleting, files, browsePath, enterFolder, reload, setFiles]);

  const processFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const arr = Array.from(fileList).filter(isImageFile);
      if (arr.length === 0) return;
      for (const file of arr) {
        const rowId = `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        setUploads((prev) => [{ id: rowId, name: file.name, status: 'resizing' }, ...prev]);
        try {
          const prepared = await prepareImageForUpload(file);
          setUploads((prev) =>
            prev.map((r) => (r.id === rowId ? { ...r, status: 'uploading' } : r))
          );
          // 업로드 폴더 = 현재 설정한 폴더(browsePath). 검색 중에도 같은 폴더로 스코프되므로
          // 업로드도 그 폴더에 들어간다. 루트(폴더 미설정)일 때만 정해 둔 자리.
          const scopeFolder = normalizePath(browsePath || '/');
          const uploadFolder = scopeFolder !== '/' ? scopeFolder : homeFolder || looseFolder;
          const result: IkUploadResult = await api.uploadFile(
            prepared.blob,
            prepared.fileName,
            { folder: uploadFolder, useUniqueFileName: true, pre: prepared.pre }
          );
          setUploads((prev) =>
            prev.map((r) =>
              r.id === rowId ? { ...r, status: 'done', url: result.url, name: result.name } : r
            )
          );
          // 업로드 직후 자동 선택(단일이면 바로 삽입)
          if (!multiple) {
            onSelect([result.url]);
            onClose();
            return;
          }
          setSelected((prev) => new Set(prev).add(result.url));
        } catch (e: any) {
          setUploads((prev) =>
            prev.map((r) =>
              r.id === rowId ? { ...r, status: 'error', error: e?.message || '업로드 실패' } : r
            )
          );
        }
      }
    },
    [api, looseFolder, multiple, onSelect, onClose, browsePath, homeFolder]
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer.files?.length) processFiles(e.dataTransfer.files);
    },
    [processFiles]
  );

  const { folders, plainFiles } = useMemo(() => {
    const fol: IkFile[] = [];
    const fil: IkFile[] = [];
    for (const f of files) {
      if (isFolder(f)) fol.push(f);
      else fil.push(f);
    }
    return { folders: fol, plainFiles: fil };
  }, [files]);

  const parent = useMemo(() => parentPath(browsePath), [browsePath]);

  const toggleSelect = (url: string) => {
    if (!multiple) {
      onSelect([url]);
      onClose();
      return;
    }
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(url)) next.delete(url);
      else next.add(url);
      return next;
    });
  };

  const confirmMulti = () => {
    if (selected.size > 0) {
      onSelect(Array.from(selected));
    }
    onClose();
  };

  const submitDirect = async () => {
    const u = directUrl.trim();
    if (!u) return;
    // 다른 보관함 사진은 쓰지 않는다 — 그쪽에서 지우거나 옮기면 이 글이 깨진다(저장할 때 서버도 막는다).
    if (/ik\.imagekit\.io\//.test(u)) {
      try {
        const { otherEndpoints } = await api.getAuthParams();
        const bare = u.replace(/^(https?:)?\/\//, '');
        if (otherEndpoints.some((ep) => bare.startsWith(`${ep.replace(/^https?:\/\//, '')}/`))) {
          setActionError(`${spaceLabel} 보관함의 사진이 아닙니다. 여기에 새로 올려 주십시오.`);
          return;
        }
      } catch (e: any) {
        setActionError(e?.message || '사진 주소를 확인하지 못했습니다.');
        return;
      }
    }
    onSelect([u]);
    if (!multiple) onClose();
    setDirectUrl('');
  };

  if (!open) return null;

  return (
    <div className="ikp-overlay" onMouseDown={onClose}>
      <div className="ikp-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="ikp-head">
          <h3>{title}</h3>
          <button className="ikp-close" onClick={onClose} aria-label="닫기">
            ×
          </button>
        </div>

        {/* 직접 URL 입력 */}
        <div className="ikp-direct">
          <input
            type="url"
            placeholder="이미지 URL 직접 붙여넣기"
            value={directUrl}
            onChange={(e) => setDirectUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitDirect();
            }}
          />
          <button className="ikp-btn" onClick={submitDirect} disabled={!directUrl.trim()}>
            추가
          </button>
        </div>

        {/* 업로드 드롭존 */}
        <div
          className={`ikp-drop ${dragOver ? 'over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
        >
          이미지를 드래그하거나 클릭해 업로드 (긴 변 2400px로 자동으로 줄임 · 아이폰 사진 가능)
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.heic,.heif"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files?.length) processFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {uploads.some((u) => u.status !== 'done') && (
          <ul className="ikp-uploads">
            {uploads.map((u) => (
              <li key={u.id} className={u.status}>
                {u.name} —{' '}
                {u.status === 'resizing'
                  ? '리사이즈 중…'
                  : u.status === 'uploading'
                  ? '업로드 중…'
                  : u.status === 'error'
                  ? `오류: ${u.error}`
                  : '완료'}
              </li>
            ))}
          </ul>
        )}

        {/* 검색 / 경로 */}
        <div className="ikp-controls">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(searchInput);
            }}
          >
            <input
              type="text"
              placeholder="파일명 검색"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <button className="ikp-btn" type="submit">
              검색
            </button>
            {search && (
              <button
                type="button"
                className="ikp-btn ghost"
                onClick={() => {
                  setSearch('');
                  setSearchInput('');
                }}
              >
                해제
              </button>
            )}
          </form>
          {parent !== null && (
            <button className="ikp-btn ghost" onClick={() => enterFolder(parent)}>
              ↑ 상위 폴더
            </button>
          )}
          <span className="ikp-path" title={search ? '검색은 이 폴더 기준으로 조회됩니다' : undefined}>
            {browsePath}
            {search && <em className="ikp-path-scope"> · 이 폴더에서 검색</em>}
          </span>
          {!search &&
            (newFolderOpen ? (
              <span className="ikp-newfolder">
                <input
                  type="text"
                  autoFocus
                  placeholder="새 폴더 이름"
                  value={newFolderName}
                  disabled={creatingFolder}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      submitNewFolder();
                    } else if (e.key === "Escape") {
                      setNewFolderOpen(false);
                      setNewFolderName("");
                    }
                  }}
                />
                <button className="ikp-btn" type="button" disabled={creatingFolder} onClick={submitNewFolder}>
                  {creatingFolder ? "생성 중…" : "생성"}
                </button>
                <button
                  className="ikp-btn ghost"
                  type="button"
                  disabled={creatingFolder}
                  onClick={() => {
                    setNewFolderOpen(false);
                    setNewFolderName("");
                  }}
                >
                  취소
                </button>
              </span>
            ) : (
              <button className="ikp-btn ghost" type="button" onClick={() => setNewFolderOpen(true)}>
                + 새 폴더
              </button>
            ))}
        </div>

        {(actionError || listError) && <p className="ikp-error">{actionError || listError}</p>}

        <div className="ikp-body">
          {/* 폴더 — 파일 그리드와 분리된 자체 섹션(줄바꿈·ellipsis로 겹침 방지) */}
          {!search && folders.length > 0 && (
            <div className="ikp-folders" role="list" aria-label="폴더">
              {folders.map((f) => {
                const target = folderTargetPath(f, browsePath);
                const norm = target;
                const armed = pendingDelete?.kind === 'folder' && pendingDelete.path === norm;
                return (
                  <div
                    key={f.folderId || f.folderPath || `fol-${f.name}`}
                    className={`ikp-folder-wrap ${armed ? 'armed' : ''}`}
                    role="listitem"
                  >
                    <button
                      type="button"
                      className="ikp-folder"
                      onClick={() => enterFolder(target)}
                      title={`${f.name} 폴더 열기`}
                    >
                      <span className="ikp-folder-ic" aria-hidden="true">📁</span>
                      <span className="ikp-folder-name">{f.name}</span>
                    </button>
                    <button
                      type="button"
                      className="ikp-trash"
                      title={`${f.name} 폴더 삭제`}
                      aria-label={`${f.name} 폴더 삭제`}
                      onClick={(e) => {
                        e.stopPropagation();
                        armDeleteFolder(target, f.name);
                      }}
                    >
                      🗑
                    </button>
                    {armed && (
                      <div className="ikp-confirm" role="alertdialog" aria-label="폴더 삭제 확인">
                        <p className="ikp-confirm-msg">
                          <strong>{f.name}</strong> 폴더를 삭제할까요?
                          <span className="ikp-confirm-warn">폴더 안의 파일·하위 폴더까지 모두 삭제됩니다.</span>
                        </p>
                        <div className="ikp-confirm-actions">
                          <button
                            type="button"
                            className="ikp-btn danger"
                            disabled={deleting}
                            onClick={(e) => {
                              e.stopPropagation();
                              confirmDelete();
                            }}
                          >
                            {deleting ? '삭제 중…' : '삭제'}
                          </button>
                          <button
                            type="button"
                            className="ikp-btn ghost"
                            disabled={deleting}
                            onClick={(e) => {
                              e.stopPropagation();
                              cancelDelete();
                            }}
                          >
                            취소
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* 파일(이미지) 그리드 */}
          {plainFiles.length > 0 && (
            <div className="ikp-grid">
              {plainFiles.map((f) => {
                const isImage = f.fileType === 'image' || f.fileType === 'IMAGE';
                const thumb = isImage && f.url ? ikUrl(f.url, { w: 300 }) : null;
                const isSel = selected.has(f.url);
                const armed = pendingDelete?.kind === 'file' && pendingDelete.id === f.fileId;
                return (
                  <div
                    key={f.fileId || f.filePath || f.name}
                    className={`ikp-card-wrap ${armed ? 'armed' : ''}`}
                  >
                    <button
                      type="button"
                      className={`ikp-card ${isSel ? 'sel' : ''}`}
                      onClick={() => toggleSelect(f.url)}
                      title={f.name}
                    >
                      {thumb ? (
                        <img src={thumb} alt={f.name} loading="lazy" />
                      ) : (
                        <span className="ikp-noimg">{f.fileType || 'file'}</span>
                      )}
                      <span className="ikp-name">{f.name}</span>
                      {isSel && <span className="ikp-check">✓</span>}
                    </button>
                    {f.fileId && (
                      <button
                        type="button"
                        className="ikp-trash"
                        title={`${f.name} 삭제`}
                        aria-label={`${f.name} 삭제`}
                        onClick={(e) => {
                          e.stopPropagation();
                          armDeleteFile(f);
                        }}
                      >
                        🗑
                      </button>
                    )}
                    {armed && (
                      <div className="ikp-confirm" role="alertdialog" aria-label="파일 삭제 확인">
                        <p className="ikp-confirm-msg">
                          <strong>{f.name}</strong> 을(를) 삭제할까요?
                        </p>
                        <div className="ikp-confirm-actions">
                          <button
                            type="button"
                            className="ikp-btn danger"
                            disabled={deleting}
                            onClick={(e) => {
                              e.stopPropagation();
                              confirmDelete();
                            }}
                          >
                            {deleting ? '삭제 중…' : '삭제'}
                          </button>
                          <button
                            type="button"
                            className="ikp-btn ghost"
                            disabled={deleting}
                            onClick={(e) => {
                              e.stopPropagation();
                              cancelDelete();
                            }}
                          >
                            취소
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {!listLoading && files.length === 0 && !listError && !actionError && (
          <p className="ikp-empty">
            {search
              ? `‘${browsePath}’ 폴더에서 검색 결과가 없습니다.`
              : homeFolder && browsePath === homeFolder
                ? '이 글의 폴더에는 아직 사진이 없습니다. 「상위 폴더」를 누르면 다른 글의 사진을 볼 수 있습니다.'
                : '항목이 없습니다.'}
          </p>
        )}

        <div className="ikp-foot">
          {listLoading && <span className="ikp-muted">불러오는 중…</span>}
          {!listLoading && hasMore && (
            <button className="ikp-btn ghost" onClick={loadMore}>
              더 보기
            </button>
          )}
          {multiple && (
            <button className="ikp-btn primary" onClick={confirmMulti} disabled={selected.size === 0}>
              {selected.size > 0 ? `${selected.size}개 추가` : '선택'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ImageKitPicker;
