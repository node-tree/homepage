import React, { useState } from 'react';
import { clean, DAY, daysEnding, dayStart, GRAYS, IndexData, kstDay, Project, Resource, SystemData } from './data';
import { Readout } from './shared';

function DateAxis({ dates }: { dates: string[] }) { return <div className="ntm-date-axis ntm-num"><span>{dates[0].slice(5).replace('-', '/')}</span><span>{dates[Math.floor(dates.length / 2)].slice(5).replace('-', '/')}</span><span>{dates[dates.length - 1].slice(5).replace('-', '/')}</span></div>; }
function ProjectRow({ project, dates }: { project: Project; dates: string[] }) {
  return <div className="ntm-project-row"><b>{clean(project.name)}</b><div className="ntm-project-dots" style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))` }}>{dates.map(date => { const count = project.dates.filter(d => d === date).length; return <span key={date} title={`${date} / 작업 폴더 ${count}개`}>{count > 0 && <i style={{ width: Math.min(16, 4 + Math.sqrt(count) * 4), height: Math.min(16, 4 + Math.sqrt(count) * 4) }} />}</span>; })}</div></div>;
}
export function Activity({ sessions, system, mobile, today }: { sessions: Resource<IndexData>; system: Resource<SystemData>; mobile: boolean; today: string }) {
  const days = mobile ? 14 : 40;
  const dates = daysEnding(today, days);
  const start = dayStart(dates[0]);
  const end = dayStart(today) + DAY;
  const visible = (sessions.data?.sessions || []).filter(s => Date.parse(s.startTime) < end && Date.parse(s.startTime) + s.durationSeconds * 1000 >= start);
  const tiers = Array.from(new Set(visible.map(s => s.modelTier))).sort();
  const startCounts = visible.reduce<Record<string, number>>((counts, session) => {
    const time = new Date(Date.parse(session.startTime) + 9 * 3600_000).toISOString().slice(11, 16);
    counts[time] = (counts[time] || 0) + 1;
    return counts;
  }, {});

  const [chosen, setChosen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const chosenSessions = visible.filter(s => kstDay(Date.parse(s.startTime)) === chosen);
  const projects = [...(system.data?.workspace.projects || [])].sort((a, b) => b.count - a.count);
  const shownProjects = !showAll ? projects.slice(0, 10) : projects;
  return <>
    <Readout resource={sessions} empty={sessions.data?.sessions.length === 0}>{() => <>
      <p>최근 {days}일에 걸친 <b className="ntm-num">{visible.length}</b>개 세션 / 막대 길이는 시간, 회색은 모델</p>
      {startCounts['07:03'] >= 5 && <p className="ntm-note">07:03 줄은 매일 자동 실행</p>}
      <div className="ntm-legend">{tiers.map((tier, i) => <span key={tier}><i style={{ background: GRAYS[Math.min(i, GRAYS.length - 1)] }} />{clean(tier)}</span>)}</div>
      {!visible.length ? <p className="ntm-empty">이 기간의 세션 기록이 없습니다.</p> : <div className="ntm-history-row"><div className="ntm-history-caption"><b>세션이 지나간 자리</b><p>한국 시각 <br />날짜를 누르면 합계를 봅니다.</p></div><div className="ntm-history-plot">
        <div className="ntm-hours"><span>0시</span><span>12시</span><span>24시</span></div>
        <svg viewBox="0 0 1000 360" preserveAspectRatio="none" role="img" aria-label={`최근 ${days}일 세션 ${visible.length}개. 세로축 0시부터 24시.`}>
          {dates.map((date, i) => <path key={date} d={`M ${i * 1000 / days} 0 V 360`} stroke="#E2E2E2" strokeWidth="1" />)}
          {[0, 180, 360].map(y => <path key={y} d={`M 0 ${y} H 1000`} stroke="#A8A8A8" />)}
          {visible.flatMap((s, index) => dates.flatMap((date, day) => {
            const ds = dayStart(date); const from = Math.max(ds, Date.parse(s.startTime)); const to = Math.min(ds + DAY, Date.parse(s.startTime) + s.durationSeconds * 1000);
            if (to < from || Date.parse(s.startTime) >= ds + DAY) return [];
            const sameDay = visible.filter(other => kstDay(Date.parse(other.startTime)) === kstDay(Date.parse(s.startTime)));
            const lane = sameDay.indexOf(s); const column = 1000 / days;
            return <rect key={`${index}-${day}`} x={day * column + 1 + Math.max(0, lane) / Math.max(1, sameDay.length) * (column - 4)} y={(from - ds) / DAY * 360} width={Math.max(1, (column - 3) / Math.max(1, sameDay.length))} height={Math.max(1, (to - from) / DAY * 360)} fill={GRAYS[Math.min(tiers.indexOf(s.modelTier), GRAYS.length - 1)]}><title>{`${date} / ${new Date(from + 9 * 3600_000).toISOString().slice(11, 16)} / ${Math.round((to - from) / 1000)}초`}</title></rect>;
          }))}
        </svg>
        <div className="ntm-day-buttons" style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` }}>{dates.map(date => <button key={date} type="button" aria-label={`${date} 세션 합계`} aria-pressed={chosen === date} title={date} onClick={() => setChosen(date)} />)}</div><DateAxis dates={dates} />
      </div></div>}
      {chosen && <p className="ntm-selection" role="status"><b>{chosen}</b> 시작 세션 {chosenSessions.length}개 / 총 {Math.round(chosenSessions.reduce((n, s) => n + s.durationSeconds, 0) / 60)}분 / 도구 호출 {chosenSessions.reduce((n, s) => n + s.toolCallCount, 0)}회</p>}
    </>}</Readout>
    <h3 className="ntm-project-heading">같은 날짜에 생긴 작업</h3>
    <Readout resource={system} empty={projects.length === 0}>{() => <><p className="ntm-note">점 크기 = 그날 생성된 작업 폴더 수 / 프로젝트 이름까지 공개</p>{shownProjects.map(project => <ProjectRow key={project.name} project={project} dates={dates} />)}<div className="ntm-project-row"><span /><DateAxis dates={dates} /></div>{projects.length > 10 && <button type="button" className="ntm-button" onClick={() => setShowAll(!showAll)}>{showAll ? '열 줄만 보기' : `나머지 ${projects.length - 10}개 프로젝트`}</button>}</>}</Readout>
  </>;
}
