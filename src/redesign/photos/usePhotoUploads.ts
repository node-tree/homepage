import { useCallback, useEffect, useRef, useState } from 'react';
import { imagekitAdminAPI } from '../../services/imagekitAdminApi';
import { isImageFile, prepareImageForUpload } from '../../utils/imageResize';
import { Kind } from '../db';

// ════════════════════════════════════════════════════════════════════════
// usePhotoUploads — 글 사진 올리기 줄(여러 장 · 세 장씩 나란히 · 실패한 장만 다시).
//   폴더와 파일 이름은 서버(postMedia)가 글을 보고 정한다. 사람이 고르지 않는다.
//   한 번에 고른 사진은 모두 끝난 뒤 고른 차례대로 넘긴다(빨리 끝난 순서가 아니다).
// ════════════════════════════════════════════════════════════════════════

export interface UploadRow {
  id: string;
  name: string;
  preview?: string;
  status: 'wait' | 'prep' | 'up' | 'error';
  /** 0~100 */
  pct: number;
  error?: string;
}

interface Job {
  id: string;
  file: File;
}

export type PhotosDone = (photos: { src: string }[]) => void;

export interface UploadTarget {
  kind: Kind;
  title: string;
  /** 글에 이미 있는 사진 주소 — 폴더를 정하는 근거 */
  urls: string[];
}

const LANES = 3;
let seq = 0;

export function usePhotoUploads(target: () => UploadTarget, onDone: PhotosDone) {
  const [rows, setRows] = useState<UploadRow[]>([]);
  const jobs = useRef(new Map<string, Job>());
  const previews = useRef(new Map<string, string>());
  const targetRef = useRef(target);
  targetRef.current = target;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const patch = useCallback((id: string, p: Partial<UploadRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...p } : r)));
  }, []);

  const drop = useCallback((ids: string[]) => {
    const gone = new Set(ids);
    ids.forEach((id) => {
      jobs.current.delete(id);
      const u = previews.current.get(id);
      if (u) URL.revokeObjectURL(u);
      previews.current.delete(id);
    });
    setRows((prev) => prev.filter((r) => !gone.has(r.id)));
  }, []);

  const run = useCallback(
    async (batch: Job[], done?: PhotosDone) => {
      let folder: string;
      let stems: string[];
      try {
        ({ folder, stems } = await imagekitAdminAPI.getPostFolder({
          ...targetRef.current(),
          names: batch.map((j) => j.file.name),
        }));
      } catch (e: any) {
        batch.forEach((j) => patch(j.id, { status: 'error', error: e?.message || '사진 폴더를 정하지 못했습니다' }));
        done?.([]);
        return;
      }

      const urls: (string | null)[] = batch.map(() => null);
      let next = 0;
      const lane = async () => {
        while (next < batch.length) {
          const i = next;
          next += 1;
          const { id, file } = batch[i];
          try {
            patch(id, { status: 'prep', pct: 0, error: undefined });
            // eslint-disable-next-line no-await-in-loop
            const ready = await prepareImageForUpload(file);
            patch(id, { status: 'up' });
            const ext = (ready.fileName.match(/\.([^.]+)$/)?.[1] || 'jpg').toLowerCase();
            // eslint-disable-next-line no-await-in-loop
            const res = await imagekitAdminAPI.uploadFile(ready.blob, `${stems[i]}.${ext}`, {
              folder,
              useUniqueFileName: true,
              pre: ready.pre,
              onProgress: (r) => patch(id, { pct: Math.round(r * 100) }),
            });
            urls[i] = res.url;
          } catch (e: any) {
            patch(id, { status: 'error', error: e?.message || '올리지 못했습니다' });
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(LANES, batch.length) }, lane));

      const ok = batch.filter((_, i) => urls[i]);
      const photos = urls.filter((u): u is string => !!u).map((src) => ({ src }));
      if (done) done(photos);
      else if (photos.length) doneRef.current(photos);
      drop(ok.map((j) => j.id));
    },
    [patch, drop],
  );

  /** 사진 파일을 줄에 세운다. done 을 주면 그쪽으로(본문에 끌어 놓은 자리), 아니면 맨 뒤로. */
  const add = useCallback(
    (files: File[], done?: PhotosDone): number => {
      const batch = files.filter(isImageFile).map((file) => {
        seq += 1;
        const job = { id: `up-${seq}`, file };
        jobs.current.set(job.id, job);
        previews.current.set(job.id, URL.createObjectURL(file));
        return job;
      });
      if (!batch.length) return 0;
      setRows((prev) => [
        ...prev,
        ...batch.map((j): UploadRow => ({ id: j.id, name: j.file.name, preview: previews.current.get(j.id), status: 'wait', pct: 0 })),
      ]);
      void run(batch, done);
      return batch.length;
    },
    [run],
  );

  const retry = useCallback(
    (ids: string[]) => {
      const batch = ids.map((id) => jobs.current.get(id)).filter((j): j is Job => !!j);
      batch.forEach((j) => patch(j.id, { status: 'wait', pct: 0, error: undefined }));
      if (batch.length) void run(batch);
    },
    [patch, run],
  );

  return {
    rows,
    busy: rows.some((r) => r.status !== 'error'),
    failed: rows.filter((r) => r.status === 'error').length,
    add,
    retry,
    dismiss: drop,
  };
}

export default usePhotoUploads;
