#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
// uploadPostImages — 맥의 사진 폴더를 글 하나에 통째로 올린다(맥 전용: sips 사용)
//
//   node backend/scripts/uploadPostImages.js --kind work --post 역류 ~/사진/역류
//   node backend/scripts/uploadPostImages.js --kind work --post 역류 ~/사진/역류 --apply
//   node backend/scripts/uploadPostImages.js --restore <백업.json>
//
//   · --apply 가 없으면 무엇을 어디에 올릴지 보여 주기만 한다.
//   · 폴더 · 이름은 편집 화면 「사진」 칸과 같은 규칙(lib/postMedia.js).
//   · 원본은 건드리지 않는다. 긴 변 2400px 로 줄이고, HEIC · TIFF 는 JPEG 로, 투명한 그림은 PNG 로 둔다.
//   · 사진마다 내용 지문(src-…) 꼬리표를 달아, 다시 돌려도 같은 사진을 겹쳐 올리지 않는다.
//   · 글은 고치기 전에 백업하고, 그사이 누가 글을 고쳤으면 덮지 않고 멈춘다.
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });
const mongoose = require('mongoose');
const ImageKit = require('imagekit');
const connectDB = require('../db');
const postMedia = require('../lib/postMedia');

const MODELS = { work: () => require('../models/Work'), filed: () => require('../models/Filed') };
const BACKUPS = path.join(os.homedir(), 'NODETREE/nodetree-site/backups');
const LEDGER = path.join(BACKUPS, 'uploads.json');
const EXT = /\.(jpe?g|png|webp|avif|heic|heif|tiff?|gif)$/i;
const EDGE = 2400;
const TOO_HEAVY = 20 * 1024 * 1024; // ImageKit 한 장 한도 25MB
const LANES = 3;

function parseArgs(argv) {
  const o = { kind: null, post: null, apply: false, restore: null, paths: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--kind') o.kind = argv[(i += 1)];
    else if (a === '--post') o.post = argv[(i += 1)];
    else if (a === '--restore') o.restore = argv[(i += 1)];
    else if (a === '--apply') o.apply = true;
    else if (a.startsWith('--')) throw new Error(`모르는 옵션입니다: ${a}`);
    else o.paths.push(a);
  }
  if (!o.restore && (!MODELS[o.kind] || !o.post || !o.paths.length)) {
    throw new Error('쓰는 법: --kind work|filed --post <글 id 또는 제목 일부> <사진 또는 폴더 …> [--apply]');
  }
  return o;
}

/** 폴더는 한 겹만 펼친다. 이름 차례는 사람이 세는 차례(2 다음 10). */
function collect(paths) {
  const skipped = [];
  const files = paths.flatMap((p) => {
    const abs = path.resolve(p);
    const list = fs.statSync(abs).isDirectory()
      ? fs.readdirSync(abs).filter((n) => !n.startsWith('.')).map((n) => path.join(abs, n)).filter((f) => fs.statSync(f).isFile())
          .sort((a, b) => path.basename(a).normalize('NFC').localeCompare(path.basename(b).normalize('NFC'), 'ko', { numeric: true }))
      : [abs];
    return list.filter((f) => EXT.test(f) || (skipped.push(f), false));
  });
  return { files, skipped };
}

const sipsGet = (file) => {
  const out = execFileSync('sips', ['-g', 'hasAlpha', '-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' });
  const get = (k) => (out.match(new RegExp(`${k}: (.+)`)) || [])[1];
  return { alpha: get('hasAlpha') === 'yes', w: Number(get('pixelWidth')), h: Number(get('pixelHeight')) };
};

/** 파일 하나를 어떻게 올릴지 정한다. */
function plan(file) {
  const bytes = fs.readFileSync(file);
  const tag = `src-${crypto.createHash('sha1').update(bytes).digest('hex').slice(0, 12)}`;
  if (/\.gif$/i.test(file)) return { file, tag, size: bytes.length, ext: 'gif', pre: null };
  const { alpha, w, h } = sipsGet(file);
  if (!w || !h) throw new Error(`사진을 읽지 못했습니다: ${file}`);
  const ext = alpha ? 'png' : 'jpg';
  return { file, tag, size: bytes.length, w, h, ext, pre: `w-${EDGE},h-${EDGE},c-at_max,f-${ext}${alpha ? '' : ',q-85'}` };
}

/** 한도에 걸릴 큰 파일만 맥에서 먼저 줄인다(임시 사본). */
function bytesOf(item, tmp) {
  if (item.size <= TOO_HEAVY || !item.pre) return fs.readFileSync(item.file);
  const out = path.join(tmp, `${item.tag}.${item.ext}`);
  const fmt = item.ext === 'png' ? ['-s', 'format', 'png'] : ['-s', 'format', 'jpeg', '-s', 'formatOptions', '92'];
  const fit = Math.max(item.w, item.h) > EDGE ? ['-Z', String(EDGE)] : [];
  execFileSync('sips', [...fmt, ...fit, item.file, '--out', out], { stdio: 'ignore' });
  return fs.readFileSync(out);
}

async function findPost(Model, q) {
  if (mongoose.isValidObjectId(q) && /^[0-9a-f]{24}$/i.test(q)) {
    const one = await Model.findById(q).lean();
    if (!one) throw new Error('그 글을 찾지 못했습니다.');
    return one;
  }
  const all = await Model.find({}, { title: 1 }).lean();
  const hit = all.filter((d) => String(d.title).normalize('NFC').includes(q.normalize('NFC')));
  if (hit.length === 1) return Model.findById(hit[0]._id).lean();
  if (!hit.length) throw new Error(`제목에 「${q}」가 든 글이 없습니다.`);
  throw new Error(`제목에 「${q}」가 든 글이 ${hit.length}편입니다. id로 하나를 고르십시오.\n${hit.map((d) => `  ${d._id}  ${d.title}`).join('\n')}`);
}

/**
 * 올린 기록(꼬리표 → 주소). ImageKit 목록은 올린 뒤 30초가 지나도 새 파일이 안 보일 때가 있어(12-25 실측)
 * 바로 다시 돌리면 겹쳐 올라간다. 하루가 지난 기록은 쓰지 않는다 — 그때는 목록이 맞고, 지운 사진을 되살리지 않는다.
 */
const ledger = {
  read() {
    try {
      const day = Date.now() - 24 * 3600 * 1000;
      return JSON.parse(fs.readFileSync(LEDGER, 'utf8')).filter((r) => r.at > day);
    } catch {
      return [];
    }
  },
  add(row) {
    fs.mkdirSync(BACKUPS, { recursive: true });
    fs.writeFileSync(LEDGER, JSON.stringify([...ledger.read(), { ...row, at: Date.now() }], null, 1));
  },
};

const srcsIn = (html) => Array.from(String(html || '').matchAll(/<img\b[^>]*?\ssrc=(["'])(.*?)\1/gi), (m) => m[2]);
const bare = (url) => {
  const u = String(url || '').replace(/^https?:/, '').split('?')[0];
  try {
    return decodeURI(u).normalize('NFC');
  } catch {
    return u;
  }
};

async function restore(file) {
  const b = JSON.parse(fs.readFileSync(file, 'utf8'));
  const res = await MODELS[b.kind]().updateOne({ _id: b.id, ...b.after }, { $set: b.before });
  if (!res.matchedCount) throw new Error('백업 뒤에 글이 또 바뀌어 되돌리지 않았습니다.');
  console.log(`「${b.title}」을 사진 올리기 전으로 되돌렸습니다. 올린 사진 파일은 보관함에 남아 있습니다.`);
}

async function main(argv = process.argv.slice(2)) {
  const o = parseArgs(argv);
  await connectDB();
  if (o.restore) return restore(o.restore);

  const Model = MODELS[o.kind]();
  const post = await findPost(Model, o.post);
  const { files, skipped } = collect(o.paths);
  if (!files.length) throw new Error('올릴 사진이 없습니다.');

  const urls = [post.thumbnail, ...srcsIn(post.contents)].filter(Boolean);
  const { folder, nameBase } = postMedia.folderFor({ kind: o.kind, title: post.title, urls });
  const ik = new ImageKit({
    publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
    privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
    urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
  });
  const there = await ik.listFiles({ path: folder, limit: 1000 });
  const byTag = new Map([
    ...ledger.read().filter((r) => r.folder === folder).map((r) => [r.tag, r.url]),
    ...there.flatMap((f) => (f.tags || []).filter((t) => t.startsWith('src-')).map((t) => [t, f.url])),
  ]);

  const seen = new Set();
  const items = files.map(plan).filter((it) => !seen.has(it.tag) && seen.add(it.tag));
  items.forEach((it) => {
    it.name = `${postMedia.stemFor(nameBase, path.basename(it.file))}.${it.ext}`;
    it.url = byTag.get(it.tag) || null;
  });
  const have = new Set(urls.map(bare));

  console.log(`글    ${post.title}\n폴더  ${folder}\n사진  ${items.length}장`);
  items.forEach((it, i) => {
    const how = it.url ? (have.has(bare(it.url)) ? '이미 글에 있음' : '이미 올라가 있음 → 글에만 넣음') : `→ ${it.name}`;
    console.log(`  ${String(i + 1).padStart(3)}  ${path.basename(it.file)}  ${(it.size / 1048576).toFixed(1)}MB  ${how}`);
  });
  if (skipped.length) console.log(`건너뜀(사진 아님): ${skipped.map((f) => path.basename(f)).join(', ')}`);
  if (!o.apply) {
    console.log('\n미리 보기입니다. 아직 아무것도 올리지 않았습니다. 올리려면 --apply 를 붙이십시오.');
    return undefined;
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nt-photos-'));
  const failed = [];
  const queue = items.filter((it) => !it.url);
  const lane = async () => {
    for (let it = queue.shift(); it; it = queue.shift()) {
      try {
        const r = await ik.upload({
          file: bytesOf(it, tmp),
          fileName: it.name,
          folder,
          useUniqueFileName: true,
          tags: [it.tag],
          ...(it.pre ? { transformation: { pre: it.pre } } : {}),
        });
        it.url = r.url;
        ledger.add({ folder, tag: it.tag, url: r.url });
        console.log(`  올림  ${path.basename(it.file)}  ${Math.round(r.size / 1024)}KB`);
      } catch (e) {
        failed.push(it);
        console.log(`  실패  ${path.basename(it.file)}  ${e.message}`);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: LANES }, lane));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  const added = items.filter((it) => it.url && !have.has(bare(it.url))).map((it) => it.url);
  if (added.length) {
    const before = { contents: post.contents, thumbnail: post.thumbnail ?? null };
    const after = {
      contents: `${post.contents}\n${added.map((u) => `<img src="${u}" alt="">`).join('\n')}`,
      thumbnail: post.thumbnail || srcsIn(post.contents)[0] || added[0],
    };
    fs.mkdirSync(BACKUPS, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
    const backup = path.join(BACKUPS, `${stamp}-${o.kind}-${post._id}.json`);
    fs.writeFileSync(backup, JSON.stringify({ kind: o.kind, id: String(post._id), title: post.title, before, after }, null, 1));
    const res = await Model.updateOne({ _id: post._id, ...before }, { $set: after });
    if (!res.matchedCount) throw new Error('올리는 사이 글이 바뀌어 넣지 않았습니다. 같은 명령을 다시 돌리면 올린 사진을 그대로 씁니다.');
    const check = await Model.findById(post._id).lean();
    if (!added.every((u) => check.contents.includes(u))) throw new Error(`글에 사진이 다 들어가지 않았습니다. 백업: ${backup}`);
    console.log(`\n글에 ${added.length}장을 넣었습니다. 되돌리기: --restore ${backup}`);
  } else console.log('\n글에 새로 넣을 사진이 없습니다.');
  if (failed.length) throw new Error(`${failed.length}장을 올리지 못했습니다. 같은 명령을 다시 돌리면 그 사진만 올립니다.`);
  return undefined;
}

module.exports = { parseArgs, collect, srcsIn, main };

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
