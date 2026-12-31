import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { AdminLine, State } from '../components/bits';
import NtPage from '../components/NtPage';
import { pageSeo } from '../seo';
import { PortfolioCard } from '../components/PdfAttachment';
import VerticalSeal from '../components/VerticalSeal';
import { useCv } from '../db';
import { useEditMode } from '../edit';
import '../cv.css';

// 제자리 편집기는 편집 모드에서만 내려받는다.
const CvEdit = lazy(() => import('../edit/CvEdit'));

// ════════════════════════════════════════════════════════════════════════
// CV(/cv) — 내용은 DB(/api/cv 의 줄글), 판식은 cv.css.
//   2026-12-25 다시 디자인(작가 「CV가 좀 보기가 어려운거 같아」)
//     · 세로축 하나: 연도 칸과 글 칸의 왼쪽 선이 프로필부터 마지막 갈래까지 같다.
//     · 해마다 한 묶음: 연도는 묶음에서 한 번. 선은 해와 해 사이에만.
//     · 한 건 = 한 흐름: 제목 바로 뒤에 장소가 이어진다(장소끼리는 쉼표).
//     · 목차는 한 요소다 — 넓은 화면은 오른쪽에 붙고, 좁은 화면은 헤더 밑 가로 줄.
//   저장 형식은 그대로다(`[갈래]` · `연도 제목_장소`). **글자는 하나도 버리지 않는다**
//   — 밑줄(_)만 자리 나눔으로 읽는다.
// ════════════════════════════════════════════════════════════════════════

interface CvRow {
  year: string | null;
  entry: string;
  places: string[];
}
interface CvSection {
  label: string;
  anchor: string;
  rows: CvRow[];
}
interface CvYearGroup {
  year: string | null;
  rows: CvRow[];
}

const YEAR_RE = /^((?:19|20)\d{2}(?:\s*[-–~—]\s*(?:현재|(?:19|20)\d{2}))?)\s+(.+)$/;

// 밑줄(_)로 제목과 장소를 나눈다. 따옴표 '…' · 꺾쇠 <…> · 괄호 (…) 안의 밑줄은
// 작품 이름의 일부이므로 나누지 않는다. 짝이 안 맞는 줄은 예전처럼 모든 밑줄에서 나눈다.
export function splitParts(body: string): string[] {
  const plain = () => body.split('_').map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  let buf = '';
  let single = false;
  let double = false;
  let angle = 0;
  let paren = 0;
  for (const ch of body) {
    if (ch === "'") single = !single;
    else if (ch === '"') double = !double;
    else if (ch === '<') angle += 1;
    else if (ch === '>') angle -= 1;
    else if (ch === '(') paren += 1;
    else if (ch === ')') paren -= 1;
    if (angle < 0 || paren < 0) return plain();
    if (ch === '_' && !single && !double && angle === 0 && paren === 0) {
      out.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (single || double || angle !== 0 || paren !== 0) return plain();
  out.push(buf);
  return out.map((s) => s.trim()).filter(Boolean);
}

export function parseCv(text: string): CvSection[] {
  const sections: CvSection[] = [];
  let current: CvSection = { label: '프로필', anchor: 'sec-0', rows: [] };
  sections.push(current);

  text.split('\n').forEach((raw) => {
    const line = raw.trim();
    if (!line) return;
    const head = line.match(/^\[(.+)\]$/);
    if (head) {
      current = { label: head[1], anchor: `sec-${sections.length}`, rows: [] };
      sections.push(current);
      return;
    }
    const m = line.match(YEAR_RE);
    const body = m ? m[2] : line;
    const parts = splitParts(body);
    current.rows.push({
      year: m ? m[1].replace(/\s+/g, '') : null,
      entry: parts[0] ?? body,
      places: parts.slice(1),
    });
  });

  return sections.filter((s) => s.rows.length > 0);
}

// 같은 해가 이어지면 한 묶음으로 모은다(순서는 원문 그대로).
function groupByYear(rows: CvRow[]): CvYearGroup[] {
  const groups: CvYearGroup[] = [];
  rows.forEach((r) => {
    const last = groups[groups.length - 1];
    if (last && last.year === r.year) last.rows.push(r);
    else groups.push({ year: r.year, rows: [r] });
  });
  return groups;
}

const YearGroups: React.FC<{ rows: CvRow[]; idBase: string }> = ({ rows, idBase }) => (
  <>
    {groupByYear(rows).map((g, gi) => (
      <div className="cv-yr" key={`${idBase}-${gi}`}>
        <div className="y">{g.year ?? ''}</div>
        <ul>
          {g.rows.map((r, k) => (
            <li key={k}>
              <span className="t">{r.entry}</span>
              {r.places.length > 0 && (
                <>
                  {' '}
                  <span className="p">{r.places.join(', ')}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    ))}
  </>
);

const CV: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const { editing, setEditing } = useEditMode();
  const { data, error, loading, reload } = useCv();
  const sections = useMemo(() => (data ? parseCv(data.content ?? '') : []), [data]);
  // 프로필(첫 묶음): 연도 없는 줄 = 이름 · 구성원, 연도 있는 줄 = 학력 · 결성.
  const profile = sections[0]?.label === '프로필' ? sections[0] : null;
  const body = profile ? sections.slice(1) : sections;
  const who = profile?.rows.filter((r) => !r.year) ?? [];
  const hist = profile?.rows.filter((r) => r.year) ?? [];
  const flat = (r: CvRow) => [r.entry, ...r.places].join(', ');

  // 지금 보는 갈래 — 헤더 아래 띠에 걸린 갈래 가운데 가장 위의 것.
  const [active, setActive] = useState<string | null>(null);
  const tocRef = useRef<HTMLElement>(null);
  const anchors = useMemo(() => body.map((s) => s.anchor).join(' '), [body]);

  useEffect(() => {
    if (editing || !anchors || typeof IntersectionObserver === 'undefined') return undefined;
    const ids = anchors.split(' ');
    const seen = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) seen.add(e.target.id);
          else seen.delete(e.target.id);
        });
        // 쪽 맨 끝에서는 마지막 갈래가 띠 위까지 올라오지 못한다 — 그때는 보이는 것 중 마지막.
        const root = document.documentElement;
        const atEnd = window.innerHeight + window.scrollY >= root.scrollHeight - 2;
        const shown = ids.filter((id) => seen.has(id));
        setActive((atEnd ? shown[shown.length - 1] : shown[0]) ?? null);
      },
      { rootMargin: '-140px 0px -55% 0px' },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, [anchors, editing]);

  // /cv#sec-2 처럼 갈래 주소로 바로 들어오면, 이력이 온 뒤에 그 자리로 옮긴다(글이 늦게 와 브라우저가 못 찾는다).
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id && anchors.split(' ').includes(id)) document.getElementById(id)?.scrollIntoView();
  }, [anchors]);

  // 가로 줄일 때(좁은 화면)만: 지금 갈래가 보이는 자리로 줄을 옮긴다.
  useEffect(() => {
    const nav = tocRef.current;
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
    const link = nav.querySelector<HTMLElement>(`a[href="#${active}"]`);
    if (!link) return;
    nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
  }, [active]);

  return (
    <NtPage
      path="/cv"
      {...pageSeo('/cv')}
    >
      <section className="pagehead">
        <VerticalSeal place="head" mark="履歷" roman="CV" />
        <h1>
          {data?.subtitle || '활동 이력'}
          <em>{data?.title || 'CV'}</em>
        </h1>
      </section>
      <div className="hair dae" />

      {loading && <State text="LOADING · 이력을 불러오는 중…" />}
      {error && <State text={`ERROR · ${error}`} onRetry={reload} />}

      {data && editing && (
        <Suspense fallback={<State text="LOADING · 편집기를 불러오는 중…" />}>
          <CvEdit data={data} onSaved={reload} onClose={() => setEditing(false)} />
        </Suspense>
      )}

      {sections.length > 0 && !editing && (
        <div className="cv">
          {body.length > 0 && (
            <nav className="cv-toc" aria-label="이력 목차" ref={tocRef}>
              <ul>
                {body.map((s) => (
                  <li key={s.anchor}>
                    <a href={`#${s.anchor}`} aria-current={active === s.anchor ? 'true' : undefined}>
                      {s.label}
                      <span className="n">{s.rows.length}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          {/* ABOUT 과 같은 카드(자료 postId "about"). 넓은 화면 = 오른쪽 칸 맨 위(목차는 그 아래), 좁은 화면 = 이력 앞.
              파일 바꾸기: scripts/swap-portfolio.py */}
          <PortfolioCard postId="about" className="cv-pf" coverSizes="(min-width: 1024px) min(480px, 25vw), 112px" />

          <div className="cv-body">
            {profile && (
              <section className="cv-sec cv-prof">
                <div className="cv-head">
                  {who[0] && <h2>{flat(who[0])}</h2>}
                  {who.length > 1 && <p className="mem">{who.slice(1).map(flat).join(' · ')}</p>}
                </div>
                <YearGroups rows={hist} idBase="prof" />
              </section>
            )}

            {body.map((s) => (
              <section className="cv-sec" id={s.anchor} key={s.anchor} aria-labelledby={`${s.anchor}-h`}>
                <div className="cv-head">
                  <h2 id={`${s.anchor}-h`}>{s.label}</h2>
                  <span className="n">{s.rows.length}건</span>
                </div>
                <YearGroups rows={s.rows} idBase={s.anchor} />
              </section>
            ))}

            {isAuthenticated && <AdminLine page="cv" />}
          </div>
        </div>
      )}
    </NtPage>
  );
};

export default CV;
