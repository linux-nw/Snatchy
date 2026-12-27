const test = require('node:test');
const assert = require('node:assert/strict');

const { createBatches } = require('../frontend/core/batches');

test('reports once, with the last entry of a batch', () => {
  const b = createBatches();
  [1, 2, 3, 4].forEach((id) => b.open('a', id));
  assert.equal(b.settle('a', 2, 'done', 'D:/x'), null);
  assert.equal(b.settle('a', 1, 'failed'), null);
  assert.equal(b.settle('a', 1, 'failed'), null, 'the same entry does not count twice');
  assert.equal(b.settle('a', 3, 'removed'), null);
  assert.deepEqual(b.settle('a', 4, 'done', 'D:/x'), {
    done: 2,
    failed: 1,
    folder: 'D:/x',
  });
  assert.equal(b.settle('a', 4, 'done'), null);
});

test('batches are independent, a retry reports again', () => {
  const b = createBatches();
  b.open('a', 1);
  b.open('b', 2);
  assert.deepEqual(b.settle('b', 2, 'done', 'D:/b'), { done: 1, failed: 0, folder: 'D:/b' });
  assert.deepEqual(b.settle('a', 1, 'failed'), { done: 0, failed: 1, folder: null });
  b.open('a', 1);
  assert.deepEqual(b.settle('a', 1, 'done', 'D:/a'), { done: 1, failed: 0, folder: 'D:/a' });
});

test('files in different folders have no common folder', () => {
  const b = createBatches();
  b.open('a', 1);
  b.open('a', 2);
  b.settle('a', 1, 'done', 'D:/x');
  assert.equal(b.settle('a', 2, 'done', 'D:/y').folder, null);
});
