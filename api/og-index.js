// ═══════════════════════════════════════════════════════════════
// nodetree.kr 첫 HTML (검색 로봇 대응)
//   · 문제: 정적 index.html 은 본문이 비어 있고 모든 주소의 제목 · canonical 이 홈 값이다.
//     네이버가 /cv 를 「불러오는 중」 상태로 저장한 원인이다(2026-12-30 확인).
//   · 해결: 주소에 맞는 제목 · 설명 · canonical 을 넣고, 그 쪽이 쓸 자료를
//     <script id="nt-seed"> 로 함께 보내 화면이 기다리지 않고 바로 그려지게 한다.
//     스크립트를 안 돌리는 로봇에게는 같은 글을 <noscript> 로 준다.
//   · 제목 · 설명 정본 = src/redesign/seo.json, 글 정본 = DB(/api/*). 여기서 글을 새로 쓰지 않는다.
//   · 자료를 못 받으면 제목만 바꾼 HTML 을 보낸다. 화면은 예전처럼 스스로 받아 그린다.
// ═══════════════════════════════════════════════════════════════
const fs = require('fs');
const path = require('path');
const seo = require('../src/redesign/seo.json');
const kbs = require('../src/redesign/data/kimbongsu.json');

const HTML_CANDIDATES = [
  path.join(process.cwd(), 'build', 'index.html'),
  path.join(__dirname, '..', 'build', 'index.html'),
];
const TTL = 5 * 60 * 1000;
const MAX_STALE = 60 * 60 * 1000; // 자료 서버가 멈췄을 때 옛 자료를 더 쓰는 한도
const TIMEOUT = 3500;
const BOT_WAIT = 15000;
const memo = new Map();
let cachedHtml = null;

function readBaseHtml() {
  if (cachedHtml) return cachedHtml;
  for (const p of HTML_CANDIDATES) {
    try {
      cachedHtml = fs.readFileSync(p, 'utf8');
      return cachedHtml;
    } catch (_) { /* 다음 후보 */ }
  }
  return null;
}

const LISTS = ['work', 'filed'];
/** { at, data, stale } 또는 null. fresh 면 메모리 · CDN 에 남은 목록을 건너뛴다(방금 올린 글을 404 로 답하지 않게). */
async function api(name, fresh, wait = TIMEOUT) {
  const hit = memo.get(name);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < (fresh ? 20 * 1000 : TTL)) return hit;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), wait);
  try {
    const res = await fetch(`${process.env.NT_API_ORIGIN || seo.base}/api/${name}${fresh ? `?_=${Date.now()}` : ''}`, { signal: ctl.signal });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (!data || !data.success || !data.data || (LISTS.includes(name) && !Array.isArray(data.data))) throw new Error('shape');
    const got = { at: Date.now(), data };
    memo.set(name, got);
    return got;
  } catch (_) {
    return hit && age < MAX_STALE ? { ...hit, stale: true } : null;
  } finally {
    clearTimeout(timer);
  }
}

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const toJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const TAG = '(?:[^>"\']|"[^"]*"|\'[^\']*\')*';
/** DB 본문 HTML → 문단 글자만. 태그 · 속성은 하나도 넘기지 않는다. */
function paragraphs(html) {
  return String(html || '')
    .replace(new RegExp(`<(script|style)\\b${TAG}>[\\s\\S]*?</\\1>`, 'gi'), ' ')
    .replace(new RegExp(`</(?:p|div|h[1-6]|li|figcaption|tr)>|<br${TAG}>`, 'gi'), '\n')
    .replace(new RegExp(`<${TAG}>`, 'g'), ' ')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
const ps = (list) => list.map((t) => `<p>${esc(t)}</p>`).join('');

function yearLabel(p) {
  const start = /^\d{4}$/.test(String(p.yearStart || '').trim()) ? String(p.yearStart).trim() : '';
  if (!start) return '';
  if (p.status === 'ongoing') return `${start}–`;
  return p.yearEnd && p.yearEnd !== start ? `${start}–${p.yearEnd}` : start;
}

// 규칙은 src/redesign/seo.ts 의 postSeo 와 같아야 한다.
function postMeta(kind, p) {
  const where = p.city && !String(p.venue || '').includes(p.city) ? [p.city, p.venue].filter(Boolean).join(' ') : p.venue;
  const name = kind === 'filed' && yearLabel(p) ? `${p.title} ${yearLabel(p)}` : p.title;
  const facts = ['노드트리(이화영, 정강현)', yearLabel(p), where].filter(Boolean).join(', ');
  return {
    title: `${name} · ${seo.suffix}`,
    description: [String(p.summary || p.lede || '').trim(), `${facts}.`].filter(Boolean).join(' '),
    keywords: `${p.title}, 노드트리, NODE TREE, 이화영, 정강현`,
  };
}

function postBody(p) {
  const out = [`<h1>${esc(p.title)}</h1>`, ps(paragraphs(p.htmlContent || p.content))];
  for (const s of p.subworks || []) out.push(`<h2>${esc(s.title)}</h2>`, ps([s.materials, s.text].filter(Boolean)));
  if (p.artistNote && p.artistNote.text) out.push('<h2>작가의 말</h2>', ps(paragraphs(p.artistNote.text)));
  for (const c of p.credits || []) out.push(`<p>${esc(c.k)}: ${esc(c.v)}</p>`);
  return out.join('');
}

// 커먼즈 순서 = 연도와 날짜순. src/redesign/db.ts 의 openedOn · sortByDate 와 같아야 한다.
function openedOn(p) {
  const year = yearLabel(p).slice(0, 4);
  if (!year) return 0;
  const re = new RegExp(`${year}\\.\\s*(\\d{1,2})(?!\\d)(?:\\.\\s*(\\d{1,2})(?!\\d))?`);
  for (const c of p.credits || []) {
    if (!/일시|기간|상영|펴낸날|^\d{4}$/.test(c.k)) continue;
    const m = String(c.v).match(re);
    if (m && m[1] >= 1 && m[1] <= 12 && (m[2] || 0) <= 31) return year * 10000 + m[1] * 100 + Number(m[2] || 0);
  }
  return year * 10000;
}
const byDate = (posts) => [...posts].sort((a, b) => openedOn(b) - openedOn(a) || (a.sortOrder || 0) - (b.sortOrder || 0));

/** 함께하는 예술가 — 글 정본은 src/redesign/data 의 자료 파일이다(DB 아님). */
function artistBody(a) {
  const out = [`<h2>${esc(a.statement.join(' '))}</h2>`, ps(a.concept)];
  for (const w of a.works) out.push(`<h2>${esc(w.title)} ${esc(w.year)}</h2>`, ps([w.line.join(' '), w.text, ...w.caption]));
  out.push('<h2>노드트리와 함께</h2>', ps([a.together.lead]), `<ul>${[...a.together.works, ...a.together.commons]
    .map((w) => `<li><a href="${esc(w.to)}">${esc(w.title)}</a> ${esc(w.year)}</li>`).join('')}</ul>`, ps([a.bio]));
  for (const c of a.cv) out.push(`<h2>${esc(c.label)}</h2><ul>${c.rows.map((r) => `<li>${esc(r.join(' '))}</li>`).join('')}</ul>`);
  return out.join('');
}

const NAV = Object.keys(seo.pages).map((k) => `<li><a href="${k}">${esc(seo.pages[k].title)}</a></li>`).join('');
const listBody = (h, base, posts) => `<h1>${esc(h)}</h1><ul>${posts
  .map((p) => `<li><a href="${base}/${esc(p.id)}">${esc(p.title)}</a> ${esc([yearLabel(p), p.summary].filter(Boolean).join(' '))}</li>`).join('')}</ul>`;

const seedOf = (name, got) => (got ? { seed: { at: got.at, [name]: got.data }, stale: got.stale } : {});

/** 주소 → { meta, body, seed }. 모르는 글 번호면 404, 자료 서버가 멈춰 알 수 없으면 503. */
async function resolve(pathname, wait) {
  const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  const post = clean.match(/^\/(work|commons)\/([0-9a-f]{24})$/);
  if (post) {
    const name = post[1] === 'work' ? 'work' : 'filed';
    let got = await api(name, false, wait);
    let p = got && got.data.data.find((x) => x.id === post[2]);
    if (got && !p) {
      got = await api(name, true, wait);
      p = got && got.data.data.find((x) => x.id === post[2]);
    }
    if (!got || (!p && got.stale)) return { url: clean, meta: null, status: 503 };
    if (!p) return { url: `/${post[1]}`, meta: null, status: 404 };
    return { url: clean, meta: postMeta(name, p), body: postBody(p), ...seedOf(name, got) };
  }
  const page = seo.pages[clean];
  if (!page) return { url: '/', meta: null };
  const meta = { ...page, title: clean === '/' ? page.title : `${page.title} · ${seo.suffix}` };
  const head = `<h1>${esc(meta.title)}</h1><p>${esc(page.description)}</p>`;
  if (clean === '/work' || clean === '/commons') {
    const name = clean === '/work' ? 'work' : 'filed';
    const got = await api(name, false, wait);
    if (!got) return { url: clean, meta, body: head };
    const posts = name === 'filed' ? byDate(got.data.data) : got.data.data;
    return { url: clean, meta, body: listBody(`노드트리 ${page.title}`, clean, posts), ...seedOf(name, got) };
  }
  if (clean === '/about') {
    const got = await api('about', false, wait);
    return { url: clean, meta, body: head + (got ? ps(paragraphs(got.data.data.htmlContent)) : ''), ...seedOf('about', got) };
  }
  if (clean === '/cv') {
    const got = await api('cv', false, wait);
    return { url: clean, meta, body: head + (got ? ps(paragraphs(got.data.data.content)) : ''), ...seedOf('cv', got) };
  }
  if (clean === '/artists/kimbongsu') return { url: clean, meta, image: kbs.og, body: head + artistBody(kbs) };
  return { url: clean, meta, body: head };
}

function setMeta(html, attr, key, value) {
  const re = new RegExp(`(<meta[^>]*${attr}="${key}"[^>]*content=")[^"]*(")`, 'i');
  return html.replace(re, (_, a, b) => a + esc(value) + b);
}

function render(base, r) {
  const url = `${seo.base}${r.url}`;
  let out = base;
  if (r.meta) {
    const { title, description, keywords } = r.meta;
    out = out.replace(/<title>[^<]*<\/title>/i, () => `<title>${esc(title)}</title>`);
    out = setMeta(out, 'name', 'description', description);
    out = setMeta(out, 'name', 'keywords', keywords);
    out = setMeta(out, 'property', 'og:title', title);
    out = setMeta(out, 'property', 'og:description', description);
    out = setMeta(out, 'name', 'twitter:title', title);
    out = setMeta(out, 'name', 'twitter:description', description);
  }
  out = setMeta(out, 'property', 'og:url', url);
  if (r.image) {
    out = setMeta(out, 'property', 'og:image', seo.base + r.image.src);
    out = setMeta(out, 'property', 'og:image:alt', r.image.alt);
    out = setMeta(out, 'name', 'twitter:image', seo.base + r.image.src);
  }
  out = out.replace(/(<link[^>]*rel="canonical"[^>]*href=")[^"]*(")/i, (_, a, b) => a + esc(url) + b);
  const ld = r.url === '/' ? `<script type="application/ld+json">${toJson(seo.organization)}</script>` : '';
  if (ld) out = out.replace(/<\/head>/i, () => `${ld}</head>`);
  if (r.body) out = out.replace(/<noscript>[\s\S]*?<\/noscript>/i, () => `<noscript>${r.body}<ul>${NAV}</ul></noscript>`);
  if (r.seed) out = out.replace(/<div id="root"><\/div>/i, () => `<div id="root"></div><script id="nt-seed" type="application/json">${toJson(r.seed)}</script>`);
  return out;
}

const BOT = /yeti|bot|crawl|spider|slurp|daumoa|facebookexternalhit|kakaotalk-scrap/i;
const isWhole = (r) => !!(r.meta && !r.stale && (r.seed || r.url === '/' || r.url === '/contact' || r.url === '/artists/kimbongsu'));

module.exports = async (req, res) => {
  const base = readBaseHtml();
  if (!base) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('index.html not found');
    return;
  }
  const pathname = new URL(req.url, 'http://x').pathname;
  let r = await resolve(pathname);
  // 자료 서버가 막 깨어날 때는 첫 요청이 늦다. 사람은 화면이 스스로 다시 받지만 검색 로봇은 빈 쪽을 가져가므로
  // 더 오래 기다려 한 번 더 받고, 그래도 없으면 빈 쪽 대신 503 을 줘 나중에 다시 오게 한다.
  const bot = BOT.test((req.headers && req.headers['user-agent']) || '');
  if (bot && !isWhole(r) && !r.stale && (r.meta || r.status === 503)) {
    r = await resolve(pathname, BOT_WAIT);
    if (r.meta && !isWhole(r) && !r.stale) r = { ...r, status: 503 };
  }
  res.statusCode = r.status || 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // 묵은 판은 10초만 두고, 자료를 못 받은 판과 404 · 503 은 아예 남기지 않는다.
  const whole = isWhole(r);
  if (r.status || (!whole && !r.stale)) res.setHeader('Cache-Control', 'no-store');
  else res.setHeader('Cache-Control', whole ? 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600' : 'public, max-age=0, s-maxage=10');
  if (r.status === 503) res.setHeader('Retry-After', '30');
  res.end(render(base, r));
};
module.exports.paragraphs = paragraphs;
