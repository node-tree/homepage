import React from 'react';
import { clean, kstDay, Schedule, stamp } from './data';

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
export function scheduleLabel(item: Schedule) {
  const interval = item.intervalSec || 0;
  const intervalText = interval >= 3600 ? `${interval / 3600}시간` : interval >= 60 ? `${interval / 60}분` : `${interval}초`;
  if (item.kind === 'interval') return `${intervalText} 간격`;
  if (item.kind === 'always') return '상시';
  if (item.kind === 'login') return '로그인 때';
  return (item.times || []).map(t => `${t.md !== undefined ? `매월 ${t.md}일` : t.wd === undefined ? '매일' : weekdays[t.wd]} ${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')}`).join(' / ');
}
function ScheduleMarks({ item, today, aggregate = false }: { item: Schedule; today: string; aggregate?: boolean }) {
  const interval = item.intervalSec || 0;
  const dense = item.kind === 'interval' && interval > 0 && interval < 1800;
  const positions = !dense && item.kind === 'interval' && interval
    ? Array.from({ length: Math.ceil(86400 / interval) }, (_, i) => i * interval / 864)
    : (item.times || []).map(t => (t.h * 60 + t.m) / 14.4);
  return <>
    {item.kind === 'always' && <span className="ntm-always" />}
    {item.kind === 'login' && !aggregate && <span className="ntm-login">시각 미정</span>}
    {dense ? <div className="ntm-density" aria-label={`시간별 집계 띠 / 한 시간당 약 ${Math.round(3600 / interval)}회, 시작 시각 미상`}>
      {Array.from({ length: 24 }, (_, i) => <i key={i} style={{ opacity: Math.min(1, 0.25 + (3600 / interval) / 40) }} />)}
    </div> : positions.map((x, i) => <i className={`ntm-time-tick${item.kind === 'calendar' && item.times?.[i].md === Number(today.slice(-2)) ? ' is-today' : ''}`} key={i} style={{ left: `${x}%` }} />)}
  </>;
}
export function groupSchedules(items: Schedule[]) {
  const active = items.filter(item => item.loaded);
  return ['mac', 'cloud'].map(where => {
    const local = active.filter(item => item.where === where);
    const other = local.filter(item => item.name === '기타');
    const grouped = local.filter(item => item.name !== '기타');
    if (other.length) grouped.push({
      id: `other-${where}`, name: `기타 · ${other.length}개`, where, loaded: true, kind: 'calendar',
      times: other.flatMap(item => item.times || []),
    });
    const rank = (item: Schedule) => item.kind === 'always' ? 0 : item.kind === 'interval' ? 1 : item.kind === 'login' ? 5 : item.times?.some(time => time.md !== undefined) ? 4 : item.times?.some(time => time.wd !== undefined) ? 3 : 2;
    return { where, items: grouped.sort((a, b) => rank(a) - rank(b)) };
  });
}
function ScheduleTrack({ item, today }: { item: Schedule; today: string }) {
  const monthly = Array.from(new Set((item.times || []).flatMap(t => t.md !== undefined ? [t.md] : [])));
  const weekly = (item.times || []).filter(t => t.md === undefined && t.wd !== undefined);
  const privateGroup = item.id.startsWith('other-');
  const label = scheduleLabel(item);
  const dense = item.kind === 'interval' && !!item.intervalSec && item.intervalSec < 1800;
  return <div className="ntm-schedule-row">
    <div className="ntm-schedule-name"><b>{clean(item.name)}</b>{!privateGroup && <span>{label}{dense ? ` / 시간당 약 ${Math.round(3600 / item.intervalSec!)}회` : ''}</span>}</div>
    <div className="ntm-schedule-track" aria-label={privateGroup ? '기타 일정 눈금' : label}>
      <ScheduleMarks item={item} today={today} />
    </div>
    {weekly.length > 0 && <div className="ntm-weekdays" aria-label={`매주 ${weekly.map(t => weekdays[t.wd!]).join(', ')}`}>
      {weekdays.map((day, index) => <span className={weekly.some(t => t.wd === index) ? 'selected' : ''} key={day}>{day}</span>)}
    </div>}
    {monthly.length > 0 && <div className="ntm-monthdays">{monthly.map(day => <span key={day}>매월 {day}일</span>)}</div>}
  </div>;
}
export function Schedules({ items, now, today = kstDay(Date.now()) }: { items: Schedule[]; now: number; today?: string }) {
  const active = items.filter(item => item.loaded);
  const groups = groupSchedules(items);
  const rows = groups.reduce((n, group) => n + group.items.length, 0);
  return <>
    <p className="ntm-note">등록된 일정 <b>{active.length}</b>개 / {rows}줄로 표시. 한국 시각. 간격 눈금은 주기이며 실제 실행 시각은 미확인입니다.</p>
    {!active.length ? <p className="ntm-empty">활성 일정이 없습니다.</p> : <>
      <div className="ntm-now-caption">지금 {stamp(Date.now())} KST</div>
      <div className="ntm-schedule-sheet">
        <div className="ntm-schedule-now"><div className="ntm-now-line" style={{ transform: `translateX(${now * 100}%)` }}><i /></div></div>
        <div className="ntm-schedule-axis"><div>하루의 눈금</div><div><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>24시</span></div></div>
        <div className="ntm-schedule-ruler"><div /><div className="ntm-schedule-track" aria-label="등록된 일정의 눈금을 합친 자">
          {active.map(item => <ScheduleMarks key={item.id} item={item} today={today} aggregate />)}
        </div></div>
        {groups.map(group => <div className="ntm-schedule-group" key={group.where}>
          <h3>{group.where === 'mac' ? 'Mac' : '클라우드'}</h3>
          {group.items.length ? group.items.map(item => <ScheduleTrack key={item.id} item={item} today={today} />) : <p className="ntm-empty">등록된 일정이 없습니다.</p>}
        </div>)}
      </div>
    </>}
  </>;
}
