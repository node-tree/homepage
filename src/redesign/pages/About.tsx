import React, { Suspense, lazy } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { AdminLine, State } from '../components/bits';
import NtPage from '../components/NtPage';
import { pageSeo } from '../seo';
import VerticalSeal from '../components/VerticalSeal';
import PlateImage from '../components/PlateImage';
import RichHtml, { platesIn } from '../components/RichHtml';
import { useAbout } from '../db';
import { useEditMode } from '../edit';
import { Link } from 'react-router-dom';
import { PortfolioCard } from '../components/PdfAttachment';
import pdfAttachments from '../pdfAttachments.json';
import kimbongsu from '../data/kimbongsu.json';
import '../artist.css';

// 오른쪽 칸 「함께하는 예술가」에 서는 사람들(소개 쪽이 있는 사람만).
const ARTISTS = [{ ...kimbongsu, to: '/artists/kimbongsu' }];
// 포트폴리오 자료가 아직 없으면 칸 머리만 서지 않게 칸째 접는다.
const hasPortfolio = pdfAttachments.some((item) => item.postId === 'about');

// 제자리 편집기(BlockEditor 포함)는 편집 모드에서만 내려받는다.
const AboutEdit = lazy(() => import('../edit/AboutEdit'));

// ════════════════════════════════════════════════════════════════════════
// About(/about · 내비 NODE TREE) — 내용은 DB(/api/about), 판식만 v5.
//   목업 정본: _workspace/03_mock/v5/about.html
//     좌 6정간 = 소개 문단(DB htmlContent 의 문단 전부)
//     우 10정간 = DB 에 실린 도판(대표 이미지). DB 에 없는 항목(구성원·매개 표)은
//     **만들지 않는다** — 자리만 남기고 값을 비운다(설계 §2.2 결측 규칙).
// ════════════════════════════════════════════════════════════════════════

/** 'ABOUT'/'노드 트리(NODE TREE)' 처럼 한글(영문) 꼴이면 영문을 <em> 으로 분리한다. */
function splitTitle(raw: string): { ko: string; en?: string } {
  const m = raw.match(/^\s*(.+?)\s*[(（]\s*([^)）]+)\s*[)）]\s*$/);
  if (m) return { ko: m[1], en: m[2] };
  return { ko: raw };
}

const About: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const { editing, setEditing } = useEditMode();
  const { data, error, loading, reload } = useAbout();

  const heading = splitTitle(data?.content || data?.title || 'NODE TREE');
  const plates = data ? platesIn(data.htmlContent) : [];

  return (
    <NtPage
      path="/about"
      {...pageSeo('/about')}
    >
      <section className="pagehead">
        <VerticalSeal place="head" mark="紹介" roman="ABOUT" />
        <div className="lab">{data?.title || 'ABOUT'}</div>
        <h1>
          {heading.ko}
          {heading.en ? <em>{heading.en}</em> : null}
        </h1>
      </section>
      <div className="hair dae" />

      {loading && (
        <section className="state">
          <div>LOADING · 소개글을 불러오는 중…</div>
        </section>
      )}
      {error && (
        <section className="state">
          <div>
            ERROR · {error}
            <button onClick={reload}>다시 시도</button>
          </div>
        </section>
      )}

      {data && editing && (
        <Suspense fallback={<State text="LOADING · 편집기를 불러오는 중…" />}>
          <AboutEdit data={data} onSaved={reload} onClose={() => setEditing(false)} />
        </Suspense>
      )}

      {data && !editing && (
        <section className="about" style={{ paddingTop: 56 }}>
          <div className="lft">
            {data.htmlContent ? (
              <RichHtml html={data.htmlContent} className="rich" textOnlyMode />
            ) : (
              <div className="src">ABSENT · 아직 소개글이 없습니다.</div>
            )}
            {isAuthenticated && <AdminLine page="about" />}
          </div>

          <div className="rgt">
            <div className="blk">
              <b>도판 PLATES</b>
              {plates.length ? (
                plates.map(({ src, caption }, i) => (
                  <div className="fw" key={src} style={{ marginTop: i === 0 ? 0 : 34 }}>
                    <PlateImage src={src} alt={`${heading.ko} 도판 ${i + 1}`} ratio="3/2" w={1200} />
                    {caption && <p className="pcap">{caption}</p>}
                  </div>
                ))
              ) : (
                <div className="fw" style={{ marginTop: 0 }}>
                  <PlateImage src={null} alt="도판 없음" ratio="3/2" note="ABSENT · 도판 미기재" />
                </div>
              )}
            </div>

            {/* 사진 아래 ① 포트폴리오(PDF 카드 — 자료는 pdfAttachments.json 의 postId "about") */}
            {hasPortfolio && <PortfolioCard postId="about" className="blk ab-pf" />}

            {/* 사진 아래 ② 함께하는 예술가 — 한 사람 한 줄. 사람이 늘면 ARTISTS 에 더한다 */}
            <div className="blk ab-with">
              <b>함께하는 예술가</b>
              {ARTISTS.map((a) => (
                <Link className="ab-artist" to={a.to} key={a.to}>
                  <img
                    src={a.portrait.src}
                    width={a.portrait.w}
                    height={a.portrait.h}
                    alt={a.portrait.alt}
                    loading="lazy"
                    decoding="async"
                  />
                  <span>
                    <span className="nm">
                      {a.name}
                      <em>{a.nameEn}</em>
                    </span>
                    <span className="rl">{a.role}</span>
                    <span className="st">{a.statement.join(' ')}</span>
                    <span className="go">
                      소개 보기 <span aria-hidden="true">→</span>
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </NtPage>
  );
};

export default About;
