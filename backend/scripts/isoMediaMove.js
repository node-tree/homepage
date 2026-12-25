// ═══════════════════════════════════════════════════════════════
// 이소 사진 이사 — 노드트리 ImageKit 계정 → 이소 전용 계정 (2026-12-25 작가 「따로 만드는것으로 하자」)
//
//   node backend/scripts/isoMediaMove.js plan           무엇을 어디로 옮길지 보기만
//   node backend/scripts/isoMediaMove.js copy           사진 복사 · 대조. 이사표는 파일에 적는다(DB 안 씀)
//   node backend/scripts/isoMediaMove.js check          새 주소가 모두 열리는지
//   node backend/scripts/isoMediaMove.js table --yes    이사표를 DB 에 넣기(배포 직전)
//   node backend/scripts/isoMediaMove.js switch         글 네 곳의 주소를 바꿀 자리 세기만
//   node backend/scripts/isoMediaMove.js switch --yes   실제로 바꾸기
//   node backend/scripts/isoMediaMove.js undo --yes     주소를 옛것으로 되돌리기
//
//   node backend/scripts/isoMediaMove.js verify --backup <폴더>   옛 원본과 새 원본을 한 바이트씩 견주고 옛 원본을 맥에 받아 둠
//   node backend/scripts/isoMediaMove.js purge          노드트리 계정에서 지울 것 세기만
//   node backend/scripts/isoMediaMove.js purge --yes    실제로 지우기(switch 뒤, 되돌릴 수 없음)
//
//   · copy 에 --unused 를 붙이면 이소 폴더에 있지만 아무 글도 안 쓰는 사진까지 옮긴다.
//   · purge 말고는 원본을 지우지 않는다. purge 는 verify 를 통과했고 어느 글 · 코드도 안 쓰는 옛 사진만 지운다.
//   · copy 는 몇 번 돌려도 된다. 이사표에 있는 사진은 건너뛰고, 그사이 새로 올라온 것만 옮긴다.
//   · 차례: copy → check → table → 서버 배포(이사표로 옛 주소를 고쳐 저장) → switch.
//   · 이사표 파일 자리는 --file 로 준다. 열쇠 파일은 NT_ENV(노드트리 · DB) · ISO_ENV(이소).
//   · 되돌리기는 이사표를 거꾸로 쓴다. 문서를 통째로 되돌리면 그 뒤에 쓴 글이 사라진다.
// ═══════════════════════════════════════════════════════════════

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: process.env.NT_ENV || path.resolve(__dirname, '../.env'), quiet: true });
if (process.env.ISO_ENV) require('dotenv').config({ path: process.env.ISO_ENV, quiet: true });

const mongoose = require('mongoose');
const { canonPath, scanDeep } = require('../lib/ikRefs');
const { applyMappings, buildRefIndex } = require('../lib/ikRefsDb');
const { download, originalUrl, encodePathForUrl } = require('../lib/ikTransfer');
const { getSpace, MOVES_COLLECTION } = require('../lib/ikSpaces');

/** 이소 글 네 곳. 앞에 있을수록 먼저 폴더를 정한다. */
const COLLECTIONS = ['village_diary', 'signal_map_content', 'kkumdarak_settings', 'village_news'];

// 폴더 규칙은 화면(src/components/Kkumdarak/isoPhotos.ts)과 같다. 이름은 data.ts 의 프로그램 이름.
const ROOT = '/2026';
const PROGRAMS = {
  'jangam-chaekjeong': '장암 책정',
  'maeul-signal': '마을의 신호',
  'memory-station': '기억순환 정류장',
  'hand-memory': '손의 기억',
  'land-song': '땅을 달래는 노래',
  'sound-diary': '소리일기',
  'scape-diary': '풍경일기',
  'goodbye-again': '〈다시, 안녕〉',
};
const slug = (name) => name.normalize('NFC').replace(/[\s,.〈〉]+/g, '');

function folderFor(collection, field) {
  if (collection === 'village_diary') {
    const id = field.replace(/^data\./, '').split(/[.[]/)[0];
    if (!PROGRAMS[id]) throw new Error(`모르는 프로그램입니다: ${id}`);
    return `${ROOT}/마을일기/${slug(PROGRAMS[id])}`;
  }
  return `${ROOT}/${{ signal_map_content: '신호지도', kkumdarak_settings: '소개', village_news: '마을소식' }[collection]}`;
}

/** 노드트리 계정 안의 이소 폴더. 여기 있는데 아무도 안 쓰는 사진은 --unused 일 때 함께 옮긴다. */
const ISO_OLD = /^\/(kkumdarak|uploads)\//;
function leftoverFolder(p) {
  const program = (p.match(/^\/kkumdarak\/2026\/마을기록\/([^/]+)\//) || [])[1];
  if (program && Object.values(PROGRAMS).some((n) => slug(n) === slug(program))) return `${ROOT}/마을일기/${slug(program)}`;
  if (p.startsWith('/kkumdarak/2026/신호지도/')) return `${ROOT}/신호지도`;
  if (p.startsWith('/kkumdarak/2026/캐릭터/')) return `${ROOT}/소개`;
  return `${ROOT}/기타`;
}

/** 지금 어느 글 · 코드가 쓰는 노드트리 사진(비교용 경로) */
async function usedNow(db) {
  const used = new Set((await buildRefIndex(db, { space: getSpace('nodetree') })).byPath.keys());
  Object.keys(require('../data/ikCodeRefs.json').byPath).forEach((p) => used.add(canonPath(p)));
  return used;
}

const argv = process.argv.slice(2);
const TABLE_FILE = argv.includes('--file') ? argv[argv.indexOf('--file') + 1] : path.resolve(__dirname, '../data/isoMoves.json');
/** 이사표 — [{ _id: 옛 경로(비교용), to, oldPath, oldFileId, newFileId, size, at }] */
const readTable = () => (fs.existsSync(TABLE_FILE) ? JSON.parse(fs.readFileSync(TABLE_FILE, 'utf8')) : []);
function writeTable(rows) {
  fs.writeFileSync(`${TABLE_FILE}.tmp`, JSON.stringify(rows, null, 1));
  fs.renameSync(`${TABLE_FILE}.tmp`, TABLE_FILE);
}

async function pool(items, size, work) {
  const queue = items.map((x, i) => [x, i]);
  await Promise.all(
    Array.from({ length: size }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) await work(job[0], job[1]);
    })
  );
}

/** 이소 글이 쓰는 노드트리 사진 → 새 자리. */
async function makePlan(db, table = []) {
  const nt = getSpace('nodetree');
  const want = new Map(); // 비교용 경로 → 새 폴더
  for (const name of COLLECTIONS) {
    for await (const doc of db.collection(name).find({})) {
      scanDeep(doc, (r) => want.has(r.path) || want.set(r.path, folderFor(name, r.field)), nt.endpoint);
    }
  }
  const files = new Map();
  for (let skip = 0; ; skip += 1000) {
    const rows = await nt.ik.listFiles({ type: 'file', limit: 1000, skip });
    rows.forEach((f) => files.set(canonPath(f.filePath), f));
    if (rows.length < 1000) break;
  }
  if (argv.includes('--unused')) {
    const used = await usedNow(db);
    for (const p of files.keys()) {
      if (!ISO_OLD.test(p) || want.has(p)) continue;
      if (used.has(p)) console.log('  이소 폴더에 있지만 다른 글이 씀(그대로 둠):', p);
      else want.set(p, leftoverFolder(p));
    }
  }
  const moved = new Map(table.map((m) => [m._id, m.to]));
  const taken = new Set([...moved.values()].map(canonPath));
  const jobs = [];
  const missing = [];
  for (const [from, folder] of want) {
    if (moved.has(from)) continue;
    const file = files.get(from);
    if (!file) {
      missing.push(from);
      continue;
    }
    const name = file.name.normalize('NFC');
    const dot = name.lastIndexOf('.') > 0 ? name.lastIndexOf('.') : name.length;
    let to = `${folder}/${name}`;
    for (let n = 2; taken.has(canonPath(to)); n += 1) to = `${folder}/${name.slice(0, dot)}-${n}${name.slice(dot)}`;
    taken.add(canonPath(to));
    jobs.push({ from, file, folder, to });
  }
  return { used: want.size, moved, jobs, missing };
}

function report({ used, moved, jobs, missing }) {
  const by = {};
  jobs.forEach((j) => {
    by[j.folder] = by[j.folder] || [0, 0];
    by[j.folder][0] += 1;
    by[j.folder][1] += j.file.size;
  });
  console.log(`옮길 대상인 노드트리 사진 ${used}장 · 이미 옮김 ${moved.size} · 옮길 것 ${jobs.length} · 파일 없음 ${missing.length}`);
  Object.entries(by)
    .sort()
    .forEach(([f, [n, b]]) => console.log(`  ${String(n).padStart(4)}장 ${(b / 2 ** 20).toFixed(1).padStart(6)}MB  ${f}`));
  missing.forEach((m) => console.log('  파일 없음:', m));
}

async function copyOne({ from, file, folder, to }) {
  const nt = getSpace('nodetree');
  const iso = getSpace('iso');
  const src = `${nt.endpoint}${encodePathForUrl(file.filePath)}`;
  let buf;
  for (let i = 0; i < 3 && (!buf || buf.length !== file.size); i += 1) ({ buf } = await download(originalUrl(src, file.fileId, i)));
  if (buf.length !== file.size) throw new Error(`원본 크기가 다름(${file.size} / 받은 ${buf.length})`);

  const fileName = to.slice(folder.length + 1);
  let up;
  try {
    up = await iso.ik.upload({ file: buf, fileName, folder, useUniqueFileName: false, overwriteFile: false });
  } catch (e) {
    // 지난번에 올리고 이사표를 적기 전에 끊긴 것 — 같은 파일이면 그대로 쓴다.
    if (!/already exists/i.test(e?.message || '')) throw new Error(e?.message || '올리기 실패');
    up = (await iso.ik.listFiles({ path: folder, type: 'file', limit: 1000 })).find((f) => canonPath(f.filePath) === canonPath(to));
    if (!up) throw new Error('같은 이름이 있다는데 찾지 못함');
  }
  const same = up.size === file.size && (!file.width || (up.width === file.width && up.height === file.height));
  if (!same) throw new Error(`대조 실패(${file.size} ${file.width}x${file.height} / ${up.size} ${up.width}x${up.height})`);
  return {
    _id: from,
    to: up.filePath,
    oldPath: file.filePath,
    oldFileId: file.fileId,
    newFileId: up.fileId,
    size: up.size,
    at: new Date().toISOString(),
  };
}

async function main() {
  const [cmd = 'plan'] = argv;
  const yes = argv.includes('--yes');
  const nt = getSpace('nodetree');
  const iso = getSpace('iso');
  if (!nt.ready) throw new Error(nt.why);
  if (cmd !== 'plan' && !iso.ready) throw new Error(iso.why);
  await mongoose.connect(process.env.MONGODB_URI);
  const { db } = mongoose.connection;
  const moves = db.collection(MOVES_COLLECTION);

  if (cmd === 'plan') {
    report(await makePlan(db, readTable()));
  } else if (cmd === 'copy') {
    const table = readTable();
    const plan = await makePlan(db, table);
    report(plan);
    const failed = [];
    let done = 0;
    await pool(plan.jobs, 6, async (job) => {
      try {
        table.push(await copyOne(job));
        writeTable(table);
      } catch (e) {
        failed.push(`${job.from}: ${e.message}`);
      }
      done += 1;
      if (done % 50 === 0) console.log(`  ${done}/${plan.jobs.length}`);
    });
    console.log(`옮김 ${plan.jobs.length - failed.length} · 실패 ${failed.length}`);
    failed.forEach((f) => console.log('  실패:', f));
    if (failed.length) process.exitCode = 1;
  } else if (cmd === 'check') {
    const rows = readTable();
    const bad = [];
    await pool(rows, 12, async (m) => {
      const res = await fetch(`${iso.endpoint}${encodePathForUrl(m.to)}?tr=w-400,f-auto`).catch(() => null);
      if (!res || !res.ok) bad.push(`${res ? res.status : '연결 안 됨'} ${m.to}`);
      else await res.arrayBuffer();
    });
    console.log(`새 주소 ${rows.length}개 · 안 열림 ${bad.length}`);
    bad.forEach((b) => console.log('  ', b));
    if (bad.length) process.exitCode = 1;
  } else if (cmd === 'verify') {
    const dir = argv.includes('--backup') ? argv[argv.indexOf('--backup') + 1] : null;
    if (!dir) throw new Error('--backup <폴더> 를 주십시오.');
    const rows = readTable();
    const bad = [];
    const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
    const get = async (space, filePath, fileId, size) => {
      let buf;
      for (let i = 0; i < 3 && (!buf || buf.length !== size); i += 1) {
        ({ buf } = await download(originalUrl(`${space.endpoint}${encodePathForUrl(filePath)}`, fileId, i)));
      }
      return buf;
    };
    await pool(rows.filter((m) => !m.sha256), 6, async (m) => {
      try {
        const [a, b] = await Promise.all([get(nt, m.oldPath, m.oldFileId, m.size), get(iso, m.to, m.newFileId, m.size)]);
        if (a.length !== m.size || sha(a) !== sha(b)) throw new Error('옛것과 새것이 다름');
        const out = path.join(dir, m.oldPath);
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, a);
        m.sha256 = sha(a);
        writeTable(rows);
      } catch (e) {
        bad.push(`${m.oldPath}: ${e.message}`);
      }
    });
    console.log(`한 바이트까지 같음 ${rows.filter((m) => m.sha256).length}/${rows.length} · 실패 ${bad.length} · 받아 둔 곳 ${dir}`);
    bad.forEach((b) => console.log('  ', b));
    if (bad.length) process.exitCode = 1;
  } else if (cmd === 'purge') {
    const rows = readTable();
    const used = await usedNow(db);
    const newOnes = new Map();
    for (let skip = 0; ; skip += 1000) {
      const got = await iso.ik.listFiles({ type: 'file', limit: 1000, skip });
      got.forEach((f) => newOnes.set(f.fileId, f));
      if (got.length < 1000) break;
    }
    const still = new Set();
    for (let skip = 0; ; skip += 1000) {
      const got = await nt.ik.listFiles({ type: 'file', limit: 1000, skip });
      got.forEach((f) => still.add(f.fileId));
      if (got.length < 1000) break;
    }
    const keep = [];
    const go = rows.filter((m) => {
      if (!still.has(m.oldFileId)) return false; // 이미 지움
      const now = newOnes.get(m.newFileId);
      const why = !m.sha256 ? '아직 견주지 않음' : used.has(m._id) ? '아직 쓰는 글이 있음' : !now || now.size !== m.size ? '새 계정에 없음' : '';
      if (why) keep.push(`${why}: ${m.oldPath}`);
      return !why;
    });
    console.log(`${yes ? '지웁니다' : '지울 것(아직 안 지움)'} ${go.length}장 ${(go.reduce((n, m) => n + m.size, 0) / 2 ** 20).toFixed(1)}MB · 남길 것 ${keep.length}`);
    keep.slice(0, 20).forEach((k) => console.log('  ', k));
    if (yes && keep.length) throw new Error('남길 것이 있어 하나도 지우지 않았습니다. 먼저 까닭을 보십시오.');
    if (yes) {
      for (let i = 0; i < go.length; i += 100) await nt.ik.bulkDeleteFiles(go.slice(i, i + 100).map((m) => m.oldFileId));
      console.log('지움', go.length);
    }
  } else if (cmd === 'table') {
    const rows = readTable();
    console.log(`이사표 ${rows.length}줄${yes ? '을 DB 에 넣습니다' : '(--yes 를 붙이면 DB 에 넣음)'}`);
    if (yes && rows.length) {
      await moves.bulkWrite(rows.map((m) => ({ replaceOne: { filter: { _id: m._id }, replacement: m, upsert: true } })));
      console.log('DB 이사표', await moves.countDocuments());
    }
  } else if (cmd === 'switch' || cmd === 'undo') {
    const back = cmd === 'undo';
    const rows = await moves.find({}).toArray();
    if (rows.length === 0) throw new Error('DB 에 이사표가 없습니다. table --yes 를 먼저 하십시오.');
    // oldFileId 가 없는 줄 = 깨져 있던 주소를 같은 사진으로 이은 것. 되돌릴 때는 뺀다.
    const mappings = rows.filter((m) => !back || m.oldFileId).map((m) =>
      back ? { from: m.to, to: m.oldPath, kind: 'file' } : { from: m._id, to: m.to, kind: 'file' }
    );
    // 되돌릴 때 이사표가 남아 있으면 다음 저장이 다시 새 주소로 바꾼다 → 먼저 치워 둔다.
    if (back && yes) await moves.rename(`${MOVES_COLLECTION}_undone_${Date.now()}`);
    const r = await applyMappings(db, mappings, {
      dryRun: !yes,
      actor: 'isoMediaMove',
      only: COLLECTIONS,
      space: back ? iso : nt,
      endpointTo: back ? nt.endpoint : iso.endpoint,
    });
    console.log(yes ? '바꿈' : '바꿀 자리(아직 안 바꿈)', r.refsUpdated, `문서 ${r.documents}`, `실패 ${r.failures.length}`);
    r.failures.forEach((f) => console.log('  실패:', f.collection, f.error));
    if (r.failures.length) process.exitCode = 1;
  } else {
    throw new Error(`모르는 명령입니다: ${cmd}`);
  }
}

if (require.main === module) {
  main()
    .catch((e) => {
      console.error('멈춤:', String(e.message).replace(/mongodb\S+/g, '[가림]'));
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { makePlan, folderFor, COLLECTIONS };
