import React, { useEffect, useRef, useState } from 'react';
import {
  AgentsData, DAY, dayStart, IndexData, kstDay, RecsData, SystemData,
  TeamsData, useMobile, useResource,
} from './Monitor/data';
import { Heading, Readout, Source } from './Monitor/shared';
import { Road } from './Monitor/Road';
import { Models } from './Monitor/Models';
import { Schedules } from './Monitor/Schedules';
import { Activity } from './Monitor/Activity';
import { Verdicts, Limits } from './Monitor/Review';
import { Recommendations } from './Monitor/Recommendations';
import { ToolList } from './Monitor/ToolList';
import './Monitor/monitor.css';

export default function ClaudeMonitor() {
  const system = useResource<SystemData>('system.json');
  const sessions = useResource<IndexData>('index.json');
  const recs = useResource<RecsData>('recommendations.json');
  const teams = useResource<TeamsData>('teams.json');
  const agents = useResource<AgentsData>('agents.json');
  const mobile = useMobile();
  const roadMobile = useMobile(840);
  const [now, setNow] = useState(Date.now());
  const [recentId, setRecentId] = useState<string | null>(null);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const time = Date.now();
    const recent = sessions.data?.sessions.filter(session => {
      const ended = Date.parse(session.startTime) + session.durationSeconds * 1000;
      return session.durationSeconds > 0 && ended <= time && time - ended < 120_000;
    }).sort((a, b) => (Date.parse(b.startTime) + b.durationSeconds * 1000) - (Date.parse(a.startTime) + a.durationSeconds * 1000))[0];
    if (!sessions.failed && recent && !seen.current.has(recent.sessionId)) {
      seen.current.add(recent.sessionId);
      setRecentId(recent.sessionId);
    }
  }, [sessions.data, sessions.failed]);
  const today = kstDay(now);
  const timeOfDay = (now - dayStart(today)) / DAY;
  return <main className="ntm"><div className="ntm-shell">
    <header className="ntm-header">
      <a href="/" className="ntm-wordmark">NODE TREE</a><h1>시스템</h1><Source resource={system} header />
    </header>
    <section className="ntm-hero" aria-label="작업의 길">
      <Readout resource={system}>{data => <Road data={data} mobile={roadMobile} recentId={recentId} />}</Readout>
    </section>
    <section>
      <Heading title="누가 어디에 서는가" sub="모델이 맡은 자리와 다섯 단계" />
      <Readout resource={system} empty={!!system.data && !system.data.models.claude.length && !system.data.models.codex.length}>
        {data => <Models data={data} />}
      </Readout>
    </section>
    <section>
      <Heading title="하루" sub="시각에 놓인 일정, 사건에 응답하는 지킴이" />
      <Readout resource={system} empty={system.data?.schedules.length === 0}>
        {data => <Schedules items={data.schedules} now={timeOfDay} today={today} />}
      </Readout>
    </section>
    <section>
      <Heading title={mobile ? '최근 14일' : '40일'} sub="세션의 시간과 프로젝트의 날짜를 겹쳐 읽기" />
      <Activity sessions={sessions} system={system} mobile={mobile} today={today} />
    </section>
    <section className="ntm-review-section">
      <div>
        <Heading title={`검수 ${system.data?.verdicts.windowDays ?? ''}${system.data ? '일' : ''}`} sub="채운 사각은 통과, 빈 사각은 다시 만들기" />
        <Readout resource={system} empty={system.data?.verdicts.total === 0}>
          {data => <Verdicts verdicts={data.verdicts} today={today} mobile={mobile} />}
        </Readout>
      </div>
      <div>
        <Heading title="주간 한도" sub="사용량과 주 경과" />
        <Readout resource={system}>{data => <Limits share={data.share} />}</Readout>
      </div>
    </section>
    <section>
      <div className="ntm-heading ntm-rec-heading">
        <h2>팀별 AI 도구 추천</h2>
        {recs.data?.month && <span className="ntm-rec-month">{recs.data.month.slice(0, 4)}년 {Number(recs.data.month.slice(5))}월</span>}
        <p>매월 1일 09:05 · 고른 것만 적용</p>
      </div>
      <Recommendations recs={recs} teams={teams} system={system} mobile={mobile} />
    </section>
    <section>
      <Heading title="스킬, MCP, 플러그인" sub="지금 등록되어 있는 도구의 이름들" />
      <ToolList resource={agents} mobile={mobile} />
    </section>
    <footer className="ntm-footer">
      <b>NODE TREE 시스템</b>
      <a href="https://github.com/node-tree/claude-code-logs" target="_blank" rel="noopener noreferrer">공개 원자료</a>
      <span>그림은 공개 기록을 따릅니다.</span>
    </footer>
  </div></main>;
}
