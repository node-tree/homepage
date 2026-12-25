// postMedia · ikDeleteGuard 규칙 시험
//   실행: node --test backend/lib/postMedia.test.js
const test = require('node:test');
const assert = require('node:assert');
const { slugOf, folderFor, stemFor } = require('./postMedia');
const { nearestTitle } = require('./ikRefsDb');
const { checkUse } = require('./ikDeleteGuard');

const EP = 'https://ik.imagekit.io/gc3jtyt9o';

test('제목에서 폴더 이름을 만든다', () => {
  assert.equal(slugOf('위성악보시리즈: 역류'), '위성악보시리즈_역류');
  assert.equal(slugOf('Reconnect: 낙원식당(樂源識䣊)'), 'Reconnect_낙원식당');
  assert.equal(slugOf('〈이물(船首)〉 · 부산항'), '이물_부산항');
  assert.equal(slugOf(' … '), '');
});

test('이미 사진이 있는 글은 제목이 바뀌어도 그 폴더를 쓴다', () => {
  const r = folderFor({
    kind: 'work',
    title: '새 제목',
    urls: [`${EP}/mcwjd/work/역류/a.jpg?tr=w-1600`, `${EP}/mcwjd/work/%EC%97%AD%EB%A5%98/b.jpg`, `${EP}/uploads/c.jpg`, 'https://other.com/mcwjd/work/x/d.jpg'],
  });
  assert.deepEqual(r, { folder: '/mcwjd/work/역류', nameBase: '역류', from: 'photos' });
});

test('임시 폴더에만 사진이 있으면 제목으로, 제목도 없으면 날짜로', () => {
  assert.equal(folderFor({ kind: 'filed', title: '이몽학의 꿈', urls: [`${EP}/uploads/c.jpg`] }).folder, '/mcwjd/workshop/이몽학의_꿈');
  assert.equal(folderFor({ kind: 'work', title: '' }, new Date('2026-12-25T16:00:00Z')).folder, '/mcwjd/work/글_20261226');
  assert.throws(() => folderFor({ kind: 'nope', title: 'a' }));
});

test('파일 이름은 글 이름 + 원래 이름', () => {
  assert.equal(stemFor('역류', 'DSC02156.HEIC'), '역류-DSC02156');
  assert.equal(stemFor('역류', '역류 01.png'), '역류_01');
  assert.equal(stemFor('역류', '...'), '역류');
});

test('참조 자리에서 가장 가까운 제목을 찾는다', () => {
  const doc = { title: '바깥', data: { 'sound-diary': [{ title: '같은 소리도', imageUrl: 'x' }] } };
  assert.equal(nearestTitle(doc, 'data.sound-diary[0].imageUrl'), '같은 소리도');
  assert.equal(nearestTitle({ title: '역류', contents: '' }, 'contents'), '역류');
});

function fakeDb(docs) {
  return {
    listCollections: () => ({ toArray: async () => Object.keys(docs).map((name) => ({ name })) }),
    collection: (name) => ({
      find: () => ({
        async *[Symbol.asyncIterator]() {
          yield* docs[name];
        },
      }),
    }),
  };
}

test('쓰는 그림 · 쓰는 그림이 든 폴더 · 코드에 박힌 그림은 막고, 안 쓰는 것은 푼다', async () => {
  const db = fakeDb({ work: [{ _id: '1', title: '역류', contents: `<img src="${EP}/mcwjd/work/역류/a.jpg?tr=w-1">` }] });
  const uses = await checkUse(
    db,
    [
      { path: '/mcwjd/work/역류/a.jpg', kind: 'file' },
      { path: '/mcwjd/work/역류/b.jpg', kind: 'file' },
      { path: '/mcwjd/work/역류', kind: 'folder' },
      { path: '/mcwjd/work/역', kind: 'folder' },
      { path: '/site/logo.png', kind: 'file' },
    ],
    (p) => (p === '/site/logo.png' ? [{ file: 'src/a.css', line: 1 }] : []),
  );
  assert.deepEqual(uses.map((u) => u.used), [true, false, true, false, true]);
  assert.equal(uses[0].summary, 'ART WORK 〈역류〉');
  assert.equal(uses[4].summary, '사이트 코드 src/a.css');
});

test('DB 를 못 읽으면 지워도 된다고 하지 않는다', async () => {
  await assert.rejects(checkUse(null, [{ path: '/a.jpg', kind: 'file' }]), /확인하지 못해/);
});
