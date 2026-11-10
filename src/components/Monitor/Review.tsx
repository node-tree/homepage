import React from 'react';
import { clean, daysEnding, Share, Verdict } from './data';

const lensNames: Record<string, string> = { design: '디자인', doc: '문서', code: '코드', 'doc+design': '문서 + 디자인' };
function VerdictDays({ verdicts, today, mobile }: { verdicts: Verdict; today: string; mobile: boolean }) {
  const dates = daysEnding(today, Math.max(1, verdicts.windowDays));
  return <>
    <div className="ntm-verdict-days" style={{ gridTemplateColumns: `repeat(${mobile ? Math.ceil(dates.length / 2) : dates.length}, minmax(0, 1fr))` }}>
      {dates.map(date => {
        const values = verdicts.days.filter(d => d.date === date);
        const pass = values.reduce((n, d) => n + d.pass, 0);
        const rework = values.reduce((n, d) => n + d.rework, 0);
        return <div key={date} title={`${date} / 통과 ${pass}, 재작업 ${rework}`}>
          <div>{Array.from({ length: pass + rework }, (_, i) => <i key={i} className={`ntm-square ${i >= pass ? 'hollow' : ''}`} />)}</div>
          <span className="ntm-num">{Number(date.slice(-2))}</span>
        </div>;
      })}
    </div>
    <p className="ntm-note">{dates[0]} ~ {dates[dates.length - 1]} / 전체 렌즈 {verdicts.days.reduce((n, d) => n + d.pass + d.rework, 0)}건</p>
  </>;
}
export function Verdicts(props: { verdicts: Verdict; today: string; mobile: boolean }) {
  const { verdicts } = props;
  return <>
    <p><b>{verdicts.total}건</b> / <i className="ntm-square" /> 통과 <i className="ntm-square hollow" /> 재작업</p>
    <VerdictDays {...props} />
    <div className="ntm-verdict-lenses">
      {verdicts.byLens.map(lens => <div key={lens.lens}>
        <b>{lensNames[lens.lens] || clean(lens.lens)}</b>
        <span><i className="ntm-square" />{lens.pass} <i className="ntm-square hollow" />{lens.rework}</span>
      </div>)}
    </div>
    <p className="ntm-note">렌즈별 날짜는 원자료에 없어 합계로 표시합니다.</p>
  </>;
}
function LimitRow({ name, limit }: { name: string; limit: { used: number; elapsed: number } | null | undefined }) {
  return <div className="ntm-limit-row">
    <b>{name}</b>
    {limit ? <div>
      <div className="ntm-limit-label"><span>사용 <b className="ntm-num">{limit.used}%</b></span><span>주 경과 <b className="ntm-num">{limit.elapsed}%</b></span></div>
      <div className="ntm-limit-track" aria-label={`사용 ${limit.used}%, 주 경과 ${limit.elapsed}%`}>
        <i style={{ transform: `scaleX(${limit.used / 100})` }} /><span style={{ transform: `translateX(${limit.elapsed}%)` }}><b /></span>
      </div>
    </div> : <strong>미확인</strong>}
  </div>;
}
export function Limits({ share }: { share: Share }) {
  return <>
    <LimitRow name="Claude" limit={share.limits?.claude} />
    <LimitRow name="Codex" limit={share.limits?.codex} />
    <p className="ntm-note">채운 막대는 사용량, 세로 눈금은 이번 주 경과입니다.</p>
    <details className="ntm-details"><summary>최근 {share.windowDays}일 출력량 읽기</summary>
      <div className="ntm-output-days">{share.days.length ? share.days.map(day => <p key={day.date}>
        <b className="ntm-num">{day.date.slice(5)}</b><span>Claude {day.claude} M</span><span>Codex {day.codex} M</span>
      </p>) : <p className="ntm-empty">일별 출력 기록이 없습니다.</p>}</div>
    </details>
  </>;
}
