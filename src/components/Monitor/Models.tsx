import React from 'react';
import { clean, Flow, Model, SystemData } from './data';

function Positions({ flow, stages }: { flow: Flow[]; stages: string[] }) {
  return <div className="ntm-model-positions" style={{ gridTemplateColumns: `repeat(${Math.max(1, flow.length)}, minmax(0, 1fr))` }}>
    {flow.map(stage => {
      const occupied = stages.includes(stage.key);
      return <div className={occupied ? 'occupied' : ''} key={stage.key} role="img" aria-label={`${clean(stage.name)} ${occupied ? '담당' : '배정 없음'}`}>
        <span>{occupied ? clean(stage.name) : ''}</span>
      </div>;
    })}
  </div>;
}
function ModelRow({ model, flow }: { model: Model; flow: Flow[] }) {
  return <div className="ntm-model-row">
    <div className="ntm-model-identity"><b>{clean(model.name)}</b><span>{clean(model.seat)}{model.lead ? ' / 창구' : ''}</span></div>
    <div>
      <Positions flow={flow} stages={model.stages} />
      <p>{clean(model.role)}{model.note && <strong className="ntm-model-note">{clean(model.note)}</strong>}</p>
    </div>
  </div>;
}
export function Models({ data }: { data: SystemData }) {
  const groups: [string, Model[]][] = [['Claude', data.models.claude], ['Codex', data.models.codex]];
  const authorStages = data.flow.filter(stage => stage.key === 'judge' && stage.who.trim());
  return <>
    <div className="ntm-model-axis">
      <span>모델과 자리</span>
      <div style={{ gridTemplateColumns: `repeat(${Math.max(1, data.flow.length)}, minmax(0, 1fr))` }}>{data.flow.map(stage => <b key={stage.key}>{clean(stage.name)}</b>)}</div>
    </div>
    {groups.map(([name, models]) => <div className="ntm-model-group" key={name}>
      <h3>{name} <span className="ntm-note">CLI <span className="ntm-num">{clean(data.models.cli[name.toLowerCase()] || '미확인')}</span></span></h3>
      {models.length ? models.map(model => <ModelRow key={model.id} model={model} flow={data.flow} />) : <p className="ntm-empty">등록된 모델이 없습니다.</p>}
    </div>)}
    {authorStages.length > 0 && <div className="ntm-model-row ntm-author-row">
      <b>작가</b><div><Positions flow={data.flow} stages={authorStages.map(stage => stage.key)} /><p>{authorStages.map(stage => clean(stage.who)).join(' / ')}</p></div>
    </div>}
    <details className="ntm-details"><summary>단계별 역할 읽기</summary>
      {data.flow.length ? data.flow.map(stage => <p key={stage.key}><b>{clean(stage.name)}</b> {clean(stage.who)}</p>) : <p>등록된 단계가 없습니다.</p>}
    </details>
  </>;
}
