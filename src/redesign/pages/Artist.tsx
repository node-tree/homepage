import React from 'react';
import { Link } from 'react-router-dom';
import NtPage from '../components/NtPage';
import { pageSeo } from '../seo';
import { PortfolioCard } from '../components/PdfAttachment';
import data from '../data/kimbongsu.json';
import '../cv.css';
import '../artist.css';

// ════════════════════════════════════════════════════════════════════════
// Artist(/artists/kimbongsu) — 함께하는 예술가 김봉수. 글 · 사진 정보는 data/kimbongsu.json.
//   차례: 누구인가(얼굴 · 이름 · 한 문장) → 개념 → 작품 여섯 → 노드트리와 함께 → 이력.
//   판식(artist.css)
//     · 무대 사진은 제 밝기 · 제 비율로(.plate 의 어둡게 깔기와 잘라 맞추기를 쓰지 않는다).
//     · 작품마다 같은 자리: 사진 왼쪽 12정간, 글은 오른쪽 5정간. 제목은 사진 윗선, 캡션은 사진 바닥선.
//     · 이력은 CV 쪽의 해 묶음(cv.css .cv-yr)을 그대로 쓴다.
//   화면은 멈춰 있다 — 링크에 올리면 밑줄과 색만 답한다.
// ════════════════════════════════════════════════════════════════════════

type Row = string[];

// 같은 해가 이어지면 한 묶음으로 모은다(CV 쪽과 같은 규칙, 순서는 원문 그대로).
function groupByYear(rows: Row[]): { year: string; rows: Row[] }[] {
  const out: { year: string; rows: Row[] }[] = [];
  rows.forEach((r) => {
    const last = out[out.length - 1];
    if (last && last.year === r[0]) last.rows.push(r);
    else out.push({ year: r[0], rows: [r] });
  });
  return out;
}

const Lines: React.FC<{ lines: string[] }> = ({ lines }) => (
  <>
    {lines.map((l) => (
      <span key={l}>{l}</span>
    ))}
  </>
);

const CvBlock: React.FC<{ sec: { label: string; rows: Row[] } }> = ({ sec }) => (
  <section className="cv-sec">
    <div className="cv-head">
      <h3>{sec.label}</h3>
      <span className="n">{sec.rows.length}</span>
    </div>
    {groupByYear(sec.rows).map((g, i) => (
      <div className="cv-yr" key={`${g.year}-${i}`}>
        <div className="y">{g.year}</div>
        <ul>
          {g.rows.map((r) => (
            <li key={r[1]}>
              <span className="t">{r[1]}</span>
              {r[2] ? <span className="p">{r[2]}</span> : null}
            </li>
          ))}
        </ul>
      </div>
    ))}
  </section>
);

const Artist: React.FC = () => {
  const { portrait, together } = data;
  const withPhoto = together.works.filter((w) => 'img' in w && w.img);
  const pairs = withPhoto.reduce<(typeof withPhoto)[]>((rows, w, i) => {
    if (i % 2 === 0) rows.push([w]);
    else rows[rows.length - 1].push(w);
    return rows;
  }, []);
  const noPhoto = together.works.filter((w) => !('img' in w && w.img));
  // 이력 두 단: 왼쪽 = 첫 갈래(가장 긴 안무 · 연출), 오른쪽 = 나머지.
  const [cvFirst, ...cvRest] = data.cv;

  return (
    <NtPage path="/artists/kimbongsu" {...pageSeo('/artists/kimbongsu')} image={data.og.src}>
      <div className="artist">
        <section className="pagehead">
          <div className="lab">함께하는 예술가</div>
          <h1>
            {data.name}
            <em>{data.nameEn}</em>
          </h1>
          <p className="note">{data.role}</p>
        </section>
        <div className="hair dae" />

        {/* ── 누구인가: 얼굴 · 한 문장 · 개념 ── */}
        <section className="ar-who">
          <figure className="ar-face">
            <img
              src={portrait.src}
              width={portrait.w}
              height={portrait.h}
              alt={portrait.alt}
              style={{ maxWidth: portrait.w }}
              {...({ fetchpriority: 'high' } as Record<string, string>)}
            />
            <figcaption>{portrait.credit}</figcaption>
          </figure>
          <div className="ar-say">
            <p className="ar-statement">
              <Lines lines={data.statement} />
            </p>
            <div className="ar-low">
              <div className="ar-concept">
                {data.concept.map((p) => (
                  <p key={p.slice(0, 12)}>{p}</p>
                ))}
              </div>
              {/* 포트폴리오 내려받기 — 얼굴 · 한 문장 · 개념을 읽은 바로 다음 자리 */}
              <PortfolioCard postId="kimbongsu" className="ar-pf" />
            </div>
          </div>
        </section>

        {/* ── 작품 여섯 ── */}
        <section className="ar-sec" aria-labelledby="ar-works-h">
          <div className="ar-head">
            <h2 id="ar-works-h">작품</h2>
            <span className="n">{data.works.length}</span>
          </div>
          {data.works.map((w) => (
            <article className="ar-work" key={w.title}>
              <figure className="ar-pic">
                <img
                  src={w.img.src}
                  width={w.img.w}
                  height={w.img.h}
                  alt={w.img.alt}
                  loading="lazy"
                  decoding="async"
                  style={{ maxWidth: w.img.w }}
                />
              </figure>
              <div className="ar-txt">
                <div className="ar-top">
                  <h3>
                    {w.title}
                    <em>{w.year}</em>
                  </h3>
                  <p className="ar-line">
                    <Lines lines={w.line} />
                  </p>
                </div>
                <div className="ar-bot">
                  <p className="ar-body">{w.text}</p>
                  <p className="ar-cap">
                    <Lines lines={w.caption} />
                  </p>
                </div>
              </div>
            </article>
          ))}
        </section>

        {/* ── 노드트리와 함께 ── */}
        <section className="ar-sec ar-with" aria-labelledby="ar-with-h">
          <div className="ar-head">
            <h2 id="ar-with-h">노드트리와 함께</h2>
          </div>
          <p className="ar-lead">{together.lead}</p>

          <div className="ar-sub">
            <h3>작품</h3>
            {pairs.map((pair) => (
              <div className="ar-pair" key={pair[0].to}>
                {pair.map((w) =>
                  'img' in w && w.img ? (
                    // 폭을 사진 비율대로 나눠 한 줄의 높이를 맞춘다(잘라 맞추지 않음)
                    <Link className="ar-tile" to={w.to} key={w.to} style={{ flex: `${w.img.w / w.img.h} 1 0`, maxWidth: w.img.w }}>
                      <img src={w.img.src} width={w.img.w} height={w.img.h} alt={w.img.alt} loading="lazy" decoding="async" />
                      <span className="t">{w.title}</span>
                      <span className="m">
                        {w.year} · {w.what}
                      </span>
                    </Link>
                  ) : null,
                )}
              </div>
            ))}
            {noPhoto.map((w) => (
              <Link className="ar-row" to={w.to} key={w.to}>
                <span className="y">{w.year}</span>
                <span className="t">{w.title}</span>
                <span className="m">
                  {w.what}
                  {'note' in w && w.note ? `, ${w.note}` : ''}
                </span>
              </Link>
            ))}
          </div>

          <div className="ar-sub">
            <h3>커먼즈</h3>
            {together.commons.map((c) => (
              <Link className="ar-row" to={c.to} key={c.to}>
                <span className="y">{c.year}</span>
                <span className="t">{c.title}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* ── 약력 + 이력(CV 쪽과 같은 해 묶음) ── */}
        <section className="ar-sec ar-cv" aria-labelledby="ar-cv-h">
          <div className="ar-head">
            <h2 id="ar-cv-h">이력</h2>
          </div>
          <div className="ar-cvcols">
            {/* 약력은 왼쪽 단 머리에 — 두 단의 끝이 비슷하게 맞는다 */}
            <div>
              <p className="ar-bio">{data.bio}</p>
              {cvFirst && <CvBlock sec={cvFirst} />}
            </div>
            <div>
              {cvRest.map((s) => (
                <CvBlock sec={s} key={s.label} />
              ))}
            </div>
          </div>
        </section>
      </div>
    </NtPage>
  );
};

export default Artist;
