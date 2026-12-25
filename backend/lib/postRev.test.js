const { test } = require('node:test');
const assert = require('node:assert/strict');
const { postRev, writeFilter } = require('./postRev');

const model = (doc) => ({ findById: () => ({ lean: async () => doc }) });

test('연 때와 같으면 그 본문일 때만 쓰는 조건을 만든다', async () => {
  const doc = { contents: '<p>가</p>', thumbnail: 'https://x/a.jpg' };
  const r = await writeFilter(model(doc), 'id', postRev(doc.contents, doc.thumbnail));
  assert.deepEqual(r, { filter: { _id: 'id', ...doc } });
});

test('그사이 본문이나 대표가 바뀌었으면 막는다', async () => {
  const rev = postRev('<p>가</p>', '');
  assert.deepEqual(await writeFilter(model({ contents: '<p>가</p><img>', thumbnail: null }), 'id', rev), { stale: true });
  assert.deepEqual(await writeFilter(model({ contents: '<p>가</p>', thumbnail: 'x' }), 'id', rev), { stale: true });
  assert.deepEqual(await writeFilter(model({ contents: '<p>가</p>' }), 'id', rev), { filter: { _id: 'id', contents: '<p>가</p>', thumbnail: null } });
});

test('지문을 안 보낸 요청은 예전처럼 id 만 본다', async () => {
  assert.deepEqual(await writeFilter(model(null), 'id', undefined), { filter: { _id: 'id' } });
});
