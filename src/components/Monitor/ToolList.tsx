import React, { useState } from 'react';
import { AgentsData, clean, Resource, ToolDef } from './data';
import { Readout } from './shared';

function ToolDetail({ item, close }: { item: ToolDef; close: () => void }) {
  return <div className="ntm-tool-detail" role="region" aria-label={`${clean(item.id)} 설명`}>
    <div><h3 className="ntm-id">{clean(item.id)}</h3><button type="button" className="ntm-button" onClick={close}>설명 닫기</button></div>
    <p>{clean(item.desc) || '등록된 설명이 없습니다.'}</p>
  </div>;
}
export function ToolList({ resource, mobile }: { resource: Resource<AgentsData>; mobile: boolean }) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const items = (resource.data?.agents || []).map((item, index) => ({ ...item, entryKey: `${item.type}:${item.id}:${index}` })).filter(item => item.type !== 'agent');
  const shown = items.filter(item => (filter === 'all' || item.type === filter)
    && clean(`${item.name} ${item.id} ${item.desc}`).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const compact = mobile && filter === 'all' && !query.trim();
  const visible = compact && !showAll ? shown.slice(0, 48) : shown;
  const current = items.find(item => item.entryKey === selected);
  return <Readout resource={resource} empty={items.length === 0}>{() => <>
    <div className="ntm-tool-controls">
      <div role="group" aria-label="도구 종류">
        {[['all', '전체'], ['skill', '스킬'], ['mcp', 'MCP'], ['plugin', '플러그인']].map(([key, label]) => <button key={key}
          type="button" aria-pressed={filter === key} className="ntm-button" onClick={() => { setFilter(key); setSelected(null); setShowAll(false); }}>
          {label} <span className="ntm-num">{key === 'all' ? items.length : items.filter(item => item.type === key).length}</span>
        </button>)}
      </div>
      <label>이름과 설명 검색<input value={query} type="search" onChange={event => setQuery(event.target.value)} placeholder="도구 찾기" /></label>
    </div>
    <p className="ntm-note">등록 목록입니다. 실제 연결 상태를 뜻하지 않습니다. 이름을 누르면 설명이 열립니다.</p>
    {current && <ToolDetail item={current} close={() => setSelected(null)} />}
    <div className="ntm-tool-surface">
      {visible.map(item => <button key={item.entryKey} type="button"
        className={`ntm-tool-name ntm-type-${item.type}`} aria-pressed={selected === item.entryKey}
        onClick={() => setSelected(selected === item.entryKey ? null : item.entryKey)}>
        {clean(item.id)}
      </button>)}
    </div>
    {compact && shown.length > 48 && <button type="button" className="ntm-button ntm-more-tools" onClick={() => setShowAll(!showAll)}>
      {showAll ? '48개만 보기' : `나머지 ${shown.length - visible.length}개 도구`}
    </button>}
    {!shown.length && <p className="ntm-empty">검색 조건에 맞는 도구가 없습니다.</p>}
  </>}</Readout>;
}
