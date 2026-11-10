import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clean, HookGroup, INK, Share, SystemData } from './data';

function Hooks({ groups }: { groups: HookGroup[] }) {
  return <div className="ntm-hooks">
    {groups.map(group => <details key={group.event}>
      <summary>
        <span className="ntm-hook-ticks" aria-hidden="true">{group.hooks.map((hook, i) => <i key={`${hook.id}-${i}`} />)}</span>
        <b>{clean(group.name)}</b><span className="ntm-num">{group.hooks.length}</span>
      </summary>
      <ul>{group.hooks.map((hook, i) => <li key={`${hook.id}-${i}`}>
        <b className="ntm-id">{clean(hook.id)}</b><p>{clean(hook.desc)}</p>
      </li>)}</ul>
    </details>)}
  </div>;
}
function RoadSummary({ share, pass, rework, hasOutput }: { share: Share; pass: number; rework: number; hasOutput: boolean }) {
  return <div className="ntm-road-summary">
    <div className="ntm-output-summary">
      {hasOutput ? <div className="ntm-ratio ntm-num">
        <span>{100 - share.codexShare}</span><span className="ntm-colon">:</span><span>{share.codexShare}</span>
      </div> : <p>출력 기록 없음</p>}
      <div className="ntm-output-label">
        <p>최근 <span className="ntm-num">{share.windowDays}</span>일 출력량</p>
        <div className="ntm-branch-names">
          <b>Claude <span className="ntm-num">{share.claudeOut}</span> M</b>
          <b>Codex <span className="ntm-num">{share.codexOut}</span> M</b>
        </div>
      </div>
    </div>
    <div className="ntm-review-summary">
      <div className="ntm-verdict-number ntm-num">{pass}<span>/</span>{rework}</div>
      <p className="ntm-verdict-legend"><span><i className="ntm-square" /> 통과</span><span><i className="ntm-square hollow" /> 재작업</span></p>
    </div>
  </div>;
}
export function Road({ data, mobile, recentId }: { data: SystemData; mobile: boolean; recentId: string | null }) {
  const { share, verdicts, flow, hooks } = data;
  const area = useRef<HTMLDivElement>(null);
  const [mobileWidth, setMobileWidth] = useState(350);
  useLayoutEffect(() => {
    if (!mobile || !area.current) return;
    const element = area.current;
    // One SVG unit equals one CSS pixel, including after a container resize.
    const update = () => setMobileWidth(element.getBoundingClientRect().width);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [mobile]);
  const hasOutput = share.claudeOut + share.codexOut > 0;
  const strands = 50;
  const codexLines = hasOutput ? Math.round(strands * share.codexShare / 100) : 0;
  const claudeLines = hasOutput ? strands - codexLines : 0;
  const claudeBranch = useRef<SVGGElement>(null);
  const codexBranch = useRef<SVGGElement>(null);
  const previousWidths = useRef<number[] | null>(null);
  useEffect(() => {
    const widths = [claudeLines, codexLines];
    const previous = previousWidths.current;
    previousWidths.current = widths;
    if (!previous || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animations: Animation[] = [];
    [claudeBranch, codexBranch].forEach((ref, i) => {
      if (ref.current && widths[i] > 0 && previous[i] !== widths[i] && typeof ref.current.animate === 'function') {
        animations.push(ref.current.animate([
          { transform: `${mobile ? 'scaleX' : 'scaleY'}(${previous[i] / widths[i]})` },
          { transform: `${mobile ? 'scaleX' : 'scaleY'}(1)` },
        ], { duration: 600, easing: 'ease-out' }));
      }
    });
    return () => animations.forEach(animation => animation.cancel());
  }, [claudeLines, codexLines, mobile]);
  const pass = verdicts.byLens.reduce((n, item) => n + item.pass, 0);
  const rework = verdicts.byLens.reduce((n, item) => n + item.rework, 0);
  const [targetLow, targetHigh] = share.target;
  const targetLines = share.target.map(value => Math.round(strands * value / 100));
  const branchTop = 26 + claudeLines * 6 + 36;
  const targetBottom = branchTop + Math.max(codexLines, targetLines[1]) * 6;
  const returnTop = targetBottom + 40;
  const returnStep = Math.min(3, 24 / Math.max(1, rework - 1));
  const height = Math.max(534, returnTop + (rework - 1) * returnStep + 8);
  const mobileStep = Math.min(3, Math.max(1, mobileWidth - 142) / Math.max(strands + 5, claudeLines + Math.max(codexLines, targetLines[1]) + 5));
  const codexX = 122 + claudeLines * mobileStep + 14;
  const roadPaths = Array.from({ length: claudeLines + codexLines }, (_, i) => {
    const isCodex = i >= claudeLines;
    if (mobile) {
      const startX = 122 + i * mobileStep;
      const x = isCodex ? codexX + (i - claudeLines) * mobileStep : startX;
      return `M ${startX} 10 V 35 C ${startX} 65 ${x} 65 ${x} 95 V 224`;
    }
    const y = 26 + i * 6;
    return isCodex ? `M 0 ${y} H 150 C 210 ${y} 210 ${y + 36} 270 ${y + 36} H 750` : `M 0 ${y} H 750`;
  });
  const reviewSpacing = Math.min(6, (mobile ? Math.max(1, mobileWidth - 166) : 220) / Math.max(1, pass - 1));
  return <>
    <RoadSummary share={share} pass={pass} rework={rework} hasOutput={hasOutput} />
    <div className="ntm-road-stage-names">
      {flow.map(stage => <div key={stage.key} title={clean(stage.who)}>{clean(stage.name)}</div>)}
    </div>
    <div className="ntm-road-area" ref={area}>
      <span className="ntm-author">작가</span>
      {mobile && <div className="ntm-mobile-stages">
        {flow.map((stage, i) => <b key={stage.key} style={{ top: [40, 135, 224, 362, 500][i] ?? 500 }}>{clean(stage.name)}</b>)}
      </div>}
      <svg className="ntm-road-svg" viewBox={mobile ? `0 0 ${mobileWidth} 534` : `0 0 1328 ${height}`} role="img"
        aria-label={`${hasOutput ? `출력량 Claude ${100 - share.codexShare}%, Codex ${share.codexShare}%. 한 가닥 약 2%.` : '출력 기록 없음.'} 단위가 끊긴 뒤 검수 통과 ${pass}건, 재작업 ${rework}건.`}>
        <g fill="none" stroke={INK} strokeWidth={mobile ? 1 : 1.5} className="ntm-road-enter">
          <g ref={claudeBranch} className="ntm-branch ntm-branch-claude">{roadPaths.slice(0, claudeLines).map((d, i) => <path d={d} key={i} />)}</g>
          <g ref={codexBranch} className="ntm-branch ntm-branch-codex">{roadPaths.slice(claudeLines).map((d, i) => <path d={d} key={i} />)}</g>
        </g>
        {hasOutput && targetLines.map((count, i) => mobile
          ? <line key={i} x1={codexX + count * mobileStep} x2={codexX + count * mobileStep} y1="95" y2="224" className="ntm-target" />
          : <line key={i} x1="270" x2="750" y1={branchTop + count * 6} y2={branchTop + count * 6} className="ntm-target" />)}
        <path d={mobile ? `M 116 356 H ${mobileWidth} M 116 392 H ${mobileWidth}` : `M 790 0 V ${targetBottom} M 850 0 V ${targetBottom}`} className="ntm-unit-gate" />
        <g fill="none" stroke={INK} strokeWidth="1.5">
          {Array.from({ length: pass }, (_, i) => <path key={`p${i}`} d={mobile
            ? `M ${156 + i * reviewSpacing} 432 V 534`
            : `M 875 ${70 + i * reviewSpacing} H 1290`} />)}
          {Array.from({ length: rework }, (_, i) => <path key={`r${i}`} d={mobile
            ? `M ${120 + i * Math.min(2.5, 24 / Math.max(1, rework - 1))} 374 V ${434 + i * returnStep} H ${114 - i * Math.min(2.5, 20 / Math.max(1, rework - 1))} V 224`
            : `M ${801 + i * Math.min(4, 40 / Math.max(1, rework - 1))} 280 V ${returnTop + i * returnStep} H ${600 - i * returnStep} V ${returnTop + i * returnStep - 20}`} />)}
        </g>
        {!mobile && <g className="ntm-road-labels">
          <text x="750" y="17" textAnchor="end">Claude {share.runs.claudeSessions} 세션</text>
          <text x="750" y={branchTop - 12} textAnchor="end">Codex {share.runs.codexExec} exec / {share.runs.codexDirect} 직접 실행</text>
          <text x="288" y={Math.max(branchTop + codexLines * 6 + 30, branchTop + 70)}>{share.activeFrom.slice(5)}부터 목표 {targetLow}~{targetHigh}%</text>
          <text x="875" y="28">최근 {verdicts.windowDays}일 {verdicts.total}건</text>
          <text x="1300" y="60" textAnchor="end">{pass}</text>
          <text x="882" y={returnTop}>{rework} 되돌아감</text>
        </g>}
        {recentId && roadPaths.length > 0 && <path key={recentId} d={roadPaths[0]} className="ntm-recent-strand" fill="none" />}
      </svg>
      {mobile && <div className="ntm-mobile-road-labels">
        <div className="ntm-mobile-runs"><span>Claude {share.runs.claudeSessions} 세션</span><span>Codex {share.runs.codexExec} exec / <br />{share.runs.codexDirect} 직접 실행</span></div>
        <p className="ntm-mobile-target">{share.activeFrom.slice(5)}부터 Codex 목표 <br />{targetLow}~{targetHigh}%</p>
        <b className="ntm-mobile-gate">최근 {verdicts.windowDays}일 {verdicts.total}건</b>
        <span className="ntm-mobile-return">{rework} 되돌아감</span>
        <span className="ntm-mobile-pass">통과 {pass}</span>
      </div>}
    </div>
    <details className="ntm-road-notes">
      <summary>한 가닥 약 2% / 길 읽기</summary>
      <p>출력 토큰 비율 % / M = 백만 토큰. 가닥 수는 반올림합니다.</p>
      <p>단위 전환 / 가닥 → 건. 검수 앞에서 길을 끊고 한 선을 한 건으로 다시 셉니다.</p>
      <p>통과는 앞으로, 재작업은 결과물로. 실행 중인 작업을 뜻하지 않습니다.</p>
    </details>
    {pass + rework !== verdicts.total && <p className="ntm-alert">검수 총계와 렌즈별 합계가 다릅니다. 선은 렌즈별 건수로 표시합니다.</p>}
    <div className="ntm-hook-heading"><h3>지킴이</h3><p><b>{hooks.reduce((n, group) => n + group.hooks.length, 0)}</b>개 등록 / 실행 횟수와 다릅니다</p></div>
    {hooks.length ? <Hooks groups={hooks} /> : <p className="ntm-empty">등록된 지킴이가 없습니다.</p>}
  </>;
}
