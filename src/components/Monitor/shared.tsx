import React from 'react';
import { Resource, stamp } from './data';

export function Source<T extends { lastUpdated?: string }>({ resource, header = false, label = '' }: { resource: Resource<T>; header?: boolean; label?: string }) {
  if (!header && !resource.failed) return null;
  return <div className="ntm-source" aria-live="polite">
    {resource.failed && <strong>{label && `${label} `}갱신 지연{resource.data ? ' / 이전 값 유지' : ' / 자료를 불러오지 못했습니다'}</strong>}
    {header && <><span>원자료 {stamp(resource.data?.lastUpdated)}</span><span>조회 성공 {stamp(resource.received)}</span></>}
    {resource.failed && <span>마지막 시도 {stamp(resource.checked)}</span>}
  </div>;
}
export function Readout<T extends { lastUpdated?: string }>({ resource, empty, children }: { resource: Resource<T>; empty?: boolean; children: (data: T) => React.ReactNode }) {
  return <>
    <Source resource={resource} />
    {!resource.data ? <p className="ntm-empty" role="status">{resource.failed ? '다음 조회 때 다시 확인합니다.' : '자료를 읽는 중입니다.'}</p>
      : empty ? <p className="ntm-empty">등록된 자료가 없습니다.</p> : children(resource.data)}
  </>;
}
export function Heading({ title, sub }: { title: string; sub: string }) {
  return <div className="ntm-heading"><h2>{title}</h2><p>{sub}</p></div>;
}
