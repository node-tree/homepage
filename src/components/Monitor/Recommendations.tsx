import React from 'react';
import { clean, cleanSymbols, Rec, RecsData, RecStatus, Resource, safeURL, SystemData, TeamsData } from './data';
import { Source } from './shared';

function ApplyStep({ step }: { step: string }) {
  step = cleanSymbols(step);
  const hasKorean = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/;
  if (!hasKorean.test(step)) return <code>{step}</code>;

  // Keep Korean prose in the body font; only technical fragments use mono.
  const inlineTokens = (text: string) => text.split(/([!-~]{3,})/g).map((part, i) =>
    /^[!-~]{3,}$/.test(part) && /[/@._-]/.test(part) ? <code key={i}>{part}</code> : part);
  return <>{step.split(/(`[^`]+`)/g).map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      const content = part.slice(1, -1);
      return <React.Fragment key={i}>{hasKorean.test(content) ? inlineTokens(content) : <code>{content}</code>}</React.Fragment>;
    }
    return <React.Fragment key={i}>{inlineTokens(part)}</React.Fragment>;
  })}</>;
}

function Recommendation({ item, status }: { item: Rec; status?: RecStatus }) {
  const url = safeURL(item.url);
  return <article>
    <h4>{url ? <a href={url} target="_blank" rel="noopener noreferrer">{clean(item.name)}</a> : clean(item.name)}</h4>
    {status && <span className={`ntm-rec-status${status === '적용' ? ' is-applied' : ''}`} aria-label={`처리 상태: ${status}`}>{status}</span>}
    <p className="ntm-rec-description" title={clean(item.desc)}>{clean(item.desc)}</p>
    <details><summary>추천 이유</summary><p>{clean(item.desc)}</p><p>{clean(item.reason)}</p></details>
    {item.apply && <details className="ntm-rec-apply"><summary>적용 방법</summary>
      <dl><dt>방식</dt><dd>{clean(item.apply.how)}</dd>
        <dt>단계</dt><dd><ol>{item.apply.steps.map((step, i) => <li key={i}><ApplyStep step={step} /></li>)}</ol></dd>
        <dt>비용</dt><dd>{clean(item.apply.cost)}</dd>
        <dt>대신하는 것</dt><dd>{clean(item.apply.replaces)}</dd>
        <dt>작게 시험</dt><dd>{clean(item.apply.trial)}</dd>
        <dt>위험</dt><dd>{clean(item.apply.risk)}</dd>
      </dl>
    </details>}
  </article>;
}
function RecommendationGroup({ name, items, mobile, first, statuses }: { name: string; items: Rec[]; mobile: boolean; first: boolean; statuses?: Record<string, RecStatus> }) {
  const content = <div className="ntm-rec-items">
    {items.length ? items.map((item, i) => <Recommendation key={item.id || `${item.name}-${i}`} item={item} status={item.id && statuses && Object.prototype.hasOwnProperty.call(statuses, item.id) ? statuses[item.id] : undefined} />) : <p className="ntm-empty">이 갈래의 추천이 없습니다.</p>}
  </div>;
  return mobile ? <details className="ntm-rec-group" open={first}>
    <summary>{clean(name)}</summary>{content}
  </details> : <div className="ntm-rec-group"><h3>{clean(name)}</h3>{content}</div>;
}
export function Recommendations({ recs, teams, system, mobile }: { recs: Resource<RecsData>; teams: Resource<TeamsData>; system: Resource<SystemData>; mobile: boolean }) {
  const ordered = teams.data?.teams || [];
  return <>
    <Source resource={recs} label="추천" /><Source resource={teams} label="갈래" />
    <Source resource={system} label="처리 상태" />
    {!recs.data || !teams.data ? <p className="ntm-empty">{recs.failed || teams.failed ? '자료 갱신이 지연되고 있습니다.' : '추천과 갈래를 읽는 중입니다.'}</p>
      : !ordered.length ? <p className="ntm-empty">등록된 갈래가 없습니다.</p>
        : ordered.map((team, i) => <RecommendationGroup key={`${team.id}-${mobile}`} name={team.name}
          items={recs.data!.recommendations.find(r => r.teamId === team.id)?.items || []} mobile={mobile} first={i === 0} statuses={system.data?.recStatus} />)}
    <p className="ntm-rec-guidance">적용은 Claude 세션에서 「도구 추천 보자」로 고르면 그 항목의 적용 방법대로 시험 뒤 설치합니다.</p>
  </>;
}
