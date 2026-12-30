import { workAPI, filedAPI } from '../services/api';
import { sortFor, DbPost } from './db';
import { FEED_FIRST, FEED_SIZES, feedSrc, feedSrcSet } from './feedImage';

// 목록 쪽(ART WORK · COMMONS) 미리 받기 — Header 가 필요할 때만 불러 쓴다(첫 화면 묶음을 키우지 않게).
//  · warmData: 다른 쪽에 있을 때 한가한 틈에 목록 자료(JSON 약 17KB × 2)만 받아 둔다 → 들어가면 「불러오는 중」 없이 바로.
//  · warmImages: 메뉴에 손이 갈 때(가리킴 · 초점 · 터치) 첫 여섯 칸 도판을 격자와 같은 주소로 받아 둔다.
//  데이터 절약 모드면 아무것도 하지 않는다.

const saveData = () => Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
const warmed = new Set<string>();

export function warmData() {
  if (saveData()) return;
  workAPI.getAllPosts().catch(() => {});
  filedAPI.getAllPosts().catch(() => {});
}

export async function warmImages(kind: 'work' | 'filed') {
  // 화면 폭 · 배율이 바뀌면(휴대폰 가로 돌림 등) 격자가 고를 폭도 바뀌므로 다시 받는다.
  const key = `${kind}:${window.innerWidth}:${window.devicePixelRatio}`;
  if (saveData() || warmed.has(key)) return;
  warmed.add(key);
  try {
    const res = await (kind === 'work' ? workAPI : filedAPI).getAllPosts();
    if (!res?.success) { warmed.delete(key); return; }
    for (const p of sortFor(kind)(res.data as DbPost[]).slice(0, FEED_FIRST)) {
      if (!p.thumbnail) continue;
      // 붙이지 않은 <img> 도 sizes · srcset 으로 격자와 같은 폭을 고른다 → 같은 주소라 들어가면 캐시에서 바로 뜬다.
      const im = new Image();
      im.decoding = 'async';
      const set = feedSrcSet(p.thumbnail);
      if (set) { im.sizes = FEED_SIZES; im.srcset = set; }
      im.src = feedSrc(p.thumbnail);
    }
  } catch {
    warmed.delete(key);
  }
}
