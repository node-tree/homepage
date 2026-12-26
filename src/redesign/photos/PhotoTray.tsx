import React, { useEffect, useRef, useState } from 'react';
import {
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ikUrl } from '../../utils/ikUrl';
import { PostPhoto } from './photoList';
import { UploadRow } from './usePhotoUploads';
import './photoTray.css';

// ════════════════════════════════════════════════════════════════════════
// PhotoTray — 글 편집 화면의 「사진」 칸.
//   보이는 차례 = 글 페이지의 차례, 맨 앞 = 대표. 폴더 · 주소는 화면에 꺼내지 않는다.
//   끌어서 옮긴다(휴대폰은 길게 눌러서, 키보드는 스페이스 → 화살표).
// ════════════════════════════════════════════════════════════════════════

const Tile: React.FC<{
  photo: PostPhoto;
  index: number;
  onLead: () => void;
  onRemove: () => void;
  onCaption: (caption: string) => void;
}> = ({ photo, index, onLead, onRemove, onCaption }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: photo.key });
  const [caption, setCaption] = useState(photo.caption);
  const [broken, setBroken] = useState(false);
  useEffect(() => setCaption(photo.caption), [photo.caption]);
  const name = index === 0 ? '대표 사진' : `${index + 1}번째 사진`;
  return (
    <li
      ref={setNodeRef}
      className={`npt-tile${isDragging ? ' is-drag' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button type="button" className="npt-pic" aria-label={`${name} 옮기기`} {...attributes} {...listeners}>
        {broken ? (
          <span className="npt-broken">사진 파일이 없습니다</span>
        ) : (
          <img src={ikUrl(photo.src, { w: 400 })} alt="" loading="lazy" draggable={false} onError={() => setBroken(true)} />
        )}
      </button>
      <div className="npt-row">
        <span className={index === 0 ? 'npt-no is-lead' : 'npt-no'}>{index === 0 ? '대표' : index + 1}</span>
        <span className="npt-ops">
          {index > 0 && (
            <button type="button" onClick={onLead} aria-label={`${name}을 대표로`}>
              대표로
            </button>
          )}
          <button type="button" onClick={onRemove} aria-label={`${name} 빼기`}>
            빼기
          </button>
        </span>
      </div>
      <input
        className="npt-alt"
        value={caption}
        disabled={photo.fixed}
        placeholder={photo.fixed ? '묶음 사진은 본문에서' : '작품 이름, 재료, 연도'}
        aria-label={`${name} 아래에 나올 설명`}
        onChange={(e) => setCaption(e.target.value)}
        onBlur={() => caption !== photo.caption && onCaption(caption.trim())}
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()}
      />
    </li>
  );
};

const STATUS = { wait: '기다리는 중', prep: '줄이는 중', up: '올리는 중', error: '올리지 못했습니다' } as const;

const UploadTile: React.FC<{ row: UploadRow; onRetry: () => void; onDismiss: () => void }> = ({ row, onRetry, onDismiss }) => {
  const [seen, setSeen] = useState(true); // 크롬은 HEIC 를 못 그린다 → 이름만
  return (
    <li className={`npt-tile is-up${row.status === 'error' ? ' is-err' : ''}`}>
      <div className="npt-pic">
        {row.preview && seen ? <img src={row.preview} alt="" onError={() => setSeen(false)} /> : <span className="npt-broken">{row.name}</span>}
      </div>
      <div className="npt-gauge" aria-hidden>
        <i style={{ transform: `scaleX(${row.status === 'up' ? row.pct / 100 : 0})` }} />
      </div>
      <div className="npt-state" title={row.name}>
        {row.status === 'up' && row.pct < 100 ? `${STATUS.up} ${row.pct}%` : row.status === 'up' ? '마무리하는 중' : STATUS[row.status]}
      </div>
      {row.status === 'error' && (
        <>
          <div className="npt-why">{row.error}</div>
          <div className="npt-row">
            <span className="npt-ops">
              <button type="button" onClick={onRetry}>
                다시 올리기
              </button>
              <button type="button" onClick={onDismiss}>
                그만두기
              </button>
            </span>
          </div>
        </>
      )}
    </li>
  );
};

export interface PhotoTrayProps {
  photos: PostPhoto[];
  rows: UploadRow[];
  onFiles: (files: File[]) => void;
  onPick: () => void;
  /** 차례 · 설명 · 빼기 — 바뀐 전체 목록을 넘긴다 */
  onChange: (next: PostPhoto[]) => void;
  onRetry: (ids: string[]) => void;
  onDismiss: (ids: string[]) => void;
  /** 방금 뺀 사진 되돌리기(되돌릴 것이 있을 때만) */
  onUndo?: () => void;
}

const PhotoTray: React.FC<PhotoTrayProps> = ({ photos, rows, onFiles, onPick, onChange, onRetry, onDismiss, onUndo }) => {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const failed = rows.filter((r) => r.status === 'error').map((r) => r.id);
  const working = rows.length - failed.length;

  const onDragEnd = ({ active, over: to }: DragEndEvent) => {
    if (!to || active.id === to.id) return;
    const from = photos.findIndex((p) => p.key === active.id);
    const dest = photos.findIndex((p) => p.key === to.id);
    if (from >= 0 && dest >= 0) onChange(arrayMove(photos, from, dest));
  };
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files');

  return (
    <div className="nte-field">
      <div className="npt-head">
        <div className="nte-label">사진 PHOTOS</div>
        <div className="npt-count" role="status">
          {working > 0 ? `${working}장 올리는 중` : photos.length > 0 ? `${photos.length}장` : ''}
          {failed.length > 0 ? ` · 실패 ${failed.length}장` : ''}
        </div>
      </div>
      <div
        className={`npt${over ? ' is-over' : ''}`}
        onDragOver={(e) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
        onDrop={(e) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          setOver(false);
          onFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <div className="npt-bar">
          <button type="button" className="nte-btn pri" onClick={() => input.current?.click()}>
            사진 올리기
          </button>
          <button type="button" className="nte-btn" onClick={onPick}>
            보관함에서 고르기
          </button>
          {failed.length > 1 && (
            <button type="button" className="nte-btn" onClick={() => onRetry(failed)}>
              실패한 {failed.length}장 다시 올리기
            </button>
          )}
          {onUndo && (
            <button type="button" className="nte-btn" onClick={onUndo}>
              뺀 사진 되돌리기
            </button>
          )}
          <input
            ref={input}
            type="file"
            accept="image/*,.heic,.heif"
            multiple
            hidden
            onChange={(e) => {
              onFiles(Array.from(e.target.files || []));
              e.target.value = '';
            }}
          />
        </div>
        {photos.length + rows.length === 0 ? (
          <p className="npt-empty">사진 여러 장을 여기에 한꺼번에 끌어다 놓아도 됩니다.</p>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={photos.map((p) => p.key)} strategy={rectSortingStrategy}>
              <ul className="npt-grid">
                {photos.map((p, i) => (
                  <Tile
                    key={p.key}
                    photo={p}
                    index={i}
                    onLead={() => onChange(arrayMove(photos, i, 0))}
                    onRemove={() => onChange(photos.filter((q) => q.key !== p.key))}
                    onCaption={(caption) => onChange(photos.map((q) => (q.key === p.key ? { ...q, caption } : q)))}
                  />
                ))}
                {rows.map((r) => (
                  <UploadTile key={r.id} row={r} onRetry={() => onRetry([r.id])} onDismiss={() => onDismiss([r.id])} />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </div>
      <p className="npt-hint">
        맨 앞이 대표이고, 글 페이지에도 이 차례로 나옵니다. 끌어서 옮기고, 휴대폰에서는 길게 눌러 옮깁니다.
        사진 아래 칸에 적은 글은 글 페이지에서도 사진 아래에 나옵니다.
      </p>
    </div>
  );
};

export default PhotoTray;
