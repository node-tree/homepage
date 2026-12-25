import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import Editor2, { Editor2Handle } from '../editor2/Editor2';
import ImageKitPicker from '../../components/editor/ImageKitPicker';
import { nodetreeMediaAPI } from '../../services/imagekitAdminApi';
import NtPage from '../components/NtPage';
import { State } from '../components/bits';
import { DbPost, Kind, freshPost } from '../db';
import { postRev } from './postRev';
import PhotoTray from '../photos/PhotoTray';
import { PhotoState, PostPhoto, addPhotos, applyPhotos, listPhotos } from '../photos/photoList';
import { usePhotoUploads } from '../photos/usePhotoUploads';
import ConfirmDialog from './ui/ConfirmDialog';
import EditBar from './ui/EditBar';
import PromptDialog from './ui/PromptDialog';
import { Select, TextInput } from './ui/fields';
import { useToast } from './ui/Toast';
import { usePostAdmin } from './usePostAdmin';

// ════════════════════════════════════════════════════════════════════════
// PostForm — 글 작성/수정 풀페이지(/work/new · /work/:id/edit · /commons/…).
//   v5 헤더 아래 같은 판식으로 연다. 레거시 편집기(/legacy)로 튕기지 않는다.
//   본문 엔진은 기존 BlockEditor 를 그대로 재사용한다(블록·드래그·undo/redo·AI).
//   사진은 「사진」 칸(photos/PhotoTray) 하나에서 올리고 · 차례를 정하고 · 뺀다. 맨 앞이 대표다.
//   window.prompt(링크 URL)만 PromptDialog 콜백으로 갈아 끼웠다.
//   ※ 알림·대화상자 제공자는 NtPage 안에 있다 → 실제 폼은 자식(Inner)으로 둔다.
// ════════════════════════════════════════════════════════════════════════

const CATEGORIES = [
  { value: '문화예술교육', label: '문화예술교육' },
  { value: '커뮤니티', label: '커뮤니티' },
];

/** 텍스트도 미디어도 없으면 빈 본문(레거시 WritePost 와 같은 판정). */
function isEmptyBody(html: string): boolean {
  const text = html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
  return !text && !/<(img|iframe|video|hr)/i.test(html);
}

export interface PostFormProps {
  kind: Kind;
  /** 목록 경로 — /work · /commons */
  base: string;
  /** Mono 표찰 — ART WORK · COMMONS */
  label: string;
}

const PostFormInner: React.FC<PostFormProps & { id?: string }> = ({ kind, base, label, id }) => {
  const isEdit = !!id;
  const navigate = useNavigate();
  const toast = useToast();
  const admin = usePostAdmin(kind);

  // 수정 대상은 목록에서 찾는다(v5 는 목록 하나로 다 읽는다).
  // 목록이 아니라 지금 DB 의 글을 연다(목록은 몇 분 전 것일 수 있다).
  const [post, setPost] = useState<DbPost | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!isEdit || !id) return undefined;
    let alive = true;
    setPost(null);
    setError(null);
    freshPost(kind, id)
      .then((p) => alive && setPost(p))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : '글을 불러오지 못했습니다.'));
    return () => {
      alive = false;
    };
  }, [isEdit, id, kind]);
  /** 연 때의 지문 — 저장할 때 함께 보내, 그사이 다른 곳에서 바뀐 글을 덮지 않는다 */
  const baseRev = useRef<string | undefined>();

  const [title, setTitle] = useState('');
  const [thumbnail, setThumbnail] = useState('');
  const [category, setCategory] = useState('문화예술교육');
  const [body, setBody] = useState('');
  const [err, setErr] = useState<{ title?: string; body?: string }>({});
  const [dirty, setDirty] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [linkAsk, setLinkAsk] = useState(false);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const linkCb = useRef<((url: string) => void) | null>(null);
  const dirtyRef = useRef(false);
  const loadedFor = useRef<string | null>(null);
  const editor = useRef<Editor2Handle | null>(null);
  const [homeFolder, setHomeFolder] = useState<string | undefined>();
  const [undo, setUndo] = useState<PhotoState | null>(null);
  // 올리기가 끝나는 때는 렌더와 어긋난다 → 늘 지금 본문 · 대표를 여기서 읽는다.
  const now = useRef<PhotoState & { title: string }>({ html: '', thumbnail: '', title: '' });

  const touch = useCallback(() => {
    dirtyRef.current = true;
    setDirty(true);
  }, []);

  const setPhotos = useCallback((next: PhotoState) => {
    now.current = { ...now.current, ...next };
    setBody(next.html);
    setThumbnail(next.thumbnail);
  }, []);
  const photos = useMemo(() => listPhotos({ html: body, thumbnail }), [body, thumbnail]);

  const target = useCallback(
    () => ({ kind, title: now.current.title, urls: listPhotos(now.current).map((p) => p.src) }),
    [kind],
  );
  // 새로 올린 사진 — 본문을 쓰는 중이면 편집기를 통해 붙여 쓰던 자리를 지킨다.
  const onUploaded = useCallback(
    (added: { src: string }[]) => {
      if (editor.current?.focused()) {
        editor.current.append(added);
        if (!now.current.thumbnail) setPhotos({ ...now.current, thumbnail: listPhotos(now.current)[0]?.src || added[0].src });
      } else setPhotos(addPhotos(now.current, added));
      setUndo(null);
      touch();
    },
    [setPhotos, touch],
  );
  const uploads = usePhotoUploads(target, onUploaded);
  const addFiles = useCallback(
    (files: File[], done?: (added: { src: string }[]) => void) => {
      if (!files.length) return;
      const n = uploads.add(files, done);
      if (n) touch();
      if (n < files.length) toast.err(`사진이 아닌 파일 ${files.length - n}개는 뺐습니다.`);
    },
    [uploads, touch, toast],
  );
  const changePhotos = (next: PostPhoto[]) => {
    const removed = next.length < photos.length;
    setUndo(removed ? { html: now.current.html, thumbnail: now.current.thumbnail } : null);
    setPhotos(applyPhotos(now.current, next));
    touch();
  };
  const findFolder = useCallback(async () => {
    try {
      setHomeFolder((await nodetreeMediaAPI.getPostFolder(target())).folder);
    } catch {
      /* 못 정하면 보관함은 마지막에 본 폴더에서 열린다 */
    }
  }, [target]);

  // 사진 파일을 칸 밖에 놓쳐도 브라우저가 그 파일로 넘어가지 않게(쓰던 글이 사라진다).
  useEffect(() => {
    const stop = (e: DragEvent) => {
      if (Array.from(e.dataTransfer?.types || []).includes('Files')) e.preventDefault();
    };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);

  // 편집 대상이 도착하면 1회만 채운다(입력 중 재적재로 덮어쓰지 않게).
  useEffect(() => {
    if (!isEdit || !post || loadedFor.current === post.id) return;
    loadedFor.current = post.id;
    setTitle(post.title || '');
    setCategory(post.category || '문화예술교육');
    now.current.title = post.title || '';
    baseRev.current = postRev(post.content || '', post.thumbnail || '');
    setPhotos({ html: post.content || '', thumbnail: post.thumbnail || '' });
    void findFolder();
    dirtyRef.current = false;
    setDirty(false);
  }, [isEdit, post, setPhotos, findFolder]);

  // 저장 전 이탈 경고(브라우저 기본 — 앱 안 이동은 아래 ConfirmDialog 가 받는다).
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // BlockEditor 의 링크 단추 → window.prompt 대신 이 콜백
  const requestLink = useCallback((cb: (url: string) => void) => {
    linkCb.current = cb;
    setLinkAsk(true);
  }, []);

  const leave = () => navigate(isEdit && id ? `${base}/${id}` : base);

  const submit = async () => {
    // 설명 칸에서 바로 저장을 눌러도 마지막에 적은 것까지 담기게 렌더 값이 아니라 지금 값을 쓴다.
    const { html, thumbnail: lead } = now.current;
    if (uploads.busy) {
      toast.err('사진이 아직 올라가는 중입니다. 끝난 뒤 저장하십시오.');
      return;
    }
    if (uploads.failed) {
      toast.err(`올리지 못한 사진이 ${uploads.failed}장 있습니다. 다시 올리거나 그만두기를 누른 뒤 저장하십시오.`);
      return;
    }
    const nextErr: { title?: string; body?: string } = {};
    if (!title.trim()) nextErr.title = '제목을 입력하십시오.';
    if (isEmptyBody(html)) nextErr.body = '본문을 입력하십시오(글 또는 도판).';
    setErr(nextErr);
    if (nextErr.title || nextErr.body) {
      toast.err('빈 칸이 있습니다.');
      return;
    }
    const payload = {
      title: title.trim(),
      content: html.trim(),
      thumbnail: lead.trim(),
      ...(kind === 'filed' ? { category } : {}),
    };
    try {
      const saved = isEdit && id ? await admin.update(id, { ...payload, baseRev: baseRev.current }) : await admin.create(payload);
      dirtyRef.current = false;
      setDirty(false);
      navigate(`${base}/${saved.id || id || ''}`, {
        state: { ntToast: isEdit ? `수정했습니다 · ${saved.title}` : `등록했습니다 · ${saved.title}` },
      });
    } catch (e) {
      toast.err(e instanceof Error ? e.message : '저장에 실패했습니다.');
    }
  };

  return (
    <>
      {isEdit && !post && !error && <State text="LOADING · 글을 불러오는 중…" />}
      {isEdit && error && <State text={`ERROR · ${error}`} />}

      {(!isEdit || post) && (
        <section className="nte-form">
          <div className="nte-in">
            <TextInput
              label="제목 TITLE"
              value={title}
              error={err.title}
              placeholder="제목"
              onChange={(e) => {
                setTitle(e.target.value);
                now.current.title = e.target.value;
                touch();
              }}
              onBlur={() => void findFolder()}
            />

            {kind === 'filed' && (
              <Select
                label="분류 CATEGORY"
                value={category}
                options={CATEGORIES}
                onChange={(e) => {
                  setCategory(e.target.value);
                  touch();
                }}
              />
            )}

            <PhotoTray
              photos={photos}
              rows={uploads.rows}
              onFiles={addFiles}
              onPick={() => setPickerOpen(true)}
              onChange={changePhotos}
              onRetry={uploads.retry}
              onDismiss={uploads.dismiss}
              onUndo={
                undo
                  ? () => {
                      setPhotos(undo);
                      setUndo(null);
                    }
                  : undefined
              }
            />

            <div className="nte-field">
              <div className="nte-label">본문 BODY</div>
              <div className="nte-blockeditor">
                <Editor2
                  value={body}
                  onChange={(html) => {
                    now.current.html = html;
                    setBody(html);
                    setUndo(null);
                    touch();
                  }}
                  onFiles={addFiles}
                  homeFolder={homeFolder}
                  handle={editor}
                  placeholder="본문을 입력하십시오"
                  onRequestLink={requestLink}
                />
              </div>
              {err.body ? <div className="nte-err">{err.body}</div> : null}
            </div>
          </div>
        </section>
      )}

      <EditBar
        label={`${label} · ${isEdit ? '수정' : '새 글'}`}
        busy={admin.busy}
        dirty={dirty}
        saveLabel={isEdit ? '수정 저장' : '등록'}
        onSave={submit}
        onCancel={() => (dirtyRef.current ? setLeaveAsk(true) : leave())}
      />

      <ImageKitPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        multiple
        homeFolder={homeFolder}
        title="보관함에서 사진 고르기"
        onSelect={(urls) => {
          if (urls.length) {
            setPhotos(addPhotos(now.current, urls.map((src) => ({ src }))));
            setUndo(null);
            touch();
          }
          setPickerOpen(false);
        }}
      />

      <PromptDialog
        open={linkAsk}
        title="링크 걸기"
        label="링크 URL"
        placeholder="https://…"
        hint="선택한 글자에 링크를 건다."
        onCancel={() => {
          linkCb.current = null;
          setLinkAsk(false);
        }}
        onSubmit={(url) => {
          linkCb.current?.(url);
          linkCb.current = null;
          setLinkAsk(false);
        }}
      />

      <ConfirmDialog
        open={leaveAsk}
        title="저장하지 않고 나갑니다"
        message="저장하지 않은 변경 사항이 있습니다. 그대로 나가시겠습니까?"
        confirmLabel="나가기"
        cancelLabel="계속 편집"
        onCancel={() => setLeaveAsk(false)}
        onConfirm={() => {
          dirtyRef.current = false;
          setDirty(false);
          setLeaveAsk(false);
          leave();
        }}
      />
    </>
  );
};

const PostForm: React.FC<PostFormProps> = ({ kind, base, label }) => {
  const { id } = useParams();
  const { pathname, search } = useLocation();
  const { isAuthenticated, isLoading } = useAuth();

  // 비로그인은 편집 화면을 열지 않는다 — 로그인 후 이 자리로 돌아온다.
  if (!isLoading && !isAuthenticated) {
    return <Navigate to={`/login?next=${encodeURIComponent(`${pathname}${search}`)}`} replace />;
  }

  const heading = id ? '글 수정' : '새 글';

  return (
    <NtPage path={pathname} title={`NODE TREE | ${label} — ${heading}`} description="NODE TREE 편집 화면" noindex>
      <section className="pagehead">
        <div className="lab">
          편집 EDIT · {label} · {id ? 'UPDATE' : 'NEW'}
        </div>
        <h1>{heading}</h1>
      </section>
      <div className="hair dae" />
      {isLoading ? <State text="LOADING · 인증 확인 중…" /> : <PostFormInner kind={kind} base={base} label={label} id={id} />}
    </NtPage>
  );
};

export default PostForm;
