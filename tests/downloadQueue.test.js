const test = require('node:test');
const assert = require('node:assert/strict');

const { pickNextDownloads, pickNextScan } = require('../frontend/core/downloadQueue');

const item = (id, extra = {}) => ({
  id,
  url: `https://example.com/${id}`,
  format: 'video',
  status: 'queued',
  ...extra,
});
const ids = (list) => list.map((d) => d.id);

test('starts the two oldest waiting downloads', () => {
  assert.deepEqual(ids(pickNextDownloads([item(3), item(2), item(1)], new Set())), [1, 2]);
});

test('fills only the free slot and never restarts an active entry', () => {
  const list = [item(1), item(2), item(3)];
  assert.deepEqual(ids(pickNextDownloads(list, new Set([1]))), [2]);
  assert.deepEqual(ids(pickNextDownloads(list, new Set([1, 2]))), []);
});

test('paused and failed entries are not started', () => {
  assert.deepEqual(
    ids(
      pickNextDownloads(
        [item(1, { status: 'paused' }), item(2, { status: 'error' }), item(3)],
        new Set(),
      ),
    ),
    [3],
  );
});

test('the same link does not run twice at once, later links move up', () => {
  const url = 'https://example.com/same';
  const list = [item(1, { url }), item(2, { url, format: 'audio' }), item(3)];
  assert.deepEqual(ids(pickNextDownloads(list, new Set())), [1, 3]);
  assert.deepEqual(ids(pickNextDownloads(list.slice(1), new Set())), [2, 3]);
});

test('finishing entries free their slot, but too many of them hold the queue', () => {
  const fin = (id) => item(id, { status: 'finishing' });
  const list = [fin(1), item(2, { status: 'downloading' }), item(3), item(4)];
  assert.deepEqual(ids(pickNextDownloads(list, new Set([1, 2]))), [3]);
  assert.deepEqual(ids(pickNextDownloads([fin(1), fin(2), item(3)], new Set([1, 2]))), []);
});

test('the next download starts shortly before a running one ends, but only one', () => {
  const run = (id, extra) =>
    item(id, { status: 'downloading', progress: 98, totalBytes: 5e9, ...extra });
  const active = new Set([1, 2]);
  assert.deepEqual(
    ids(
      pickNextDownloads(
        [run(1, { etaSeconds: 5 }), run(2, { etaSeconds: 4 }), item(3), item(4)],
        active,
      ),
    ),
    [3],
  );
  assert.deepEqual(
    ids(
      pickNextDownloads(
        [run(1, { etaSeconds: 60 }), run(2, { etaSeconds: null }), item(3)],
        active,
      ),
    ),
    [],
  );
  assert.deepEqual(
    ids(pickNextDownloads([run(1, { etaSeconds: 2, progress: 1 }), run(2), item(3)], active)),
    [],
  );
  assert.deepEqual(
    ids(pickNextDownloads([run(1, { etaSeconds: 0, totalBytes: 1500 }), run(2), item(3)], active)),
    [],
  );
  assert.deepEqual(
    ids(
      pickNextDownloads([run(1, { etaSeconds: 1 }), run(2), run(3), item(4)], new Set([1, 2, 3])),
    ),
    [],
  );
});

test('the same link waits until its predecessor is finished', () => {
  const url = 'https://example.com/same';
  assert.deepEqual(
    ids(pickNextDownloads([item(1, { url, status: 'finishing' }), item(2, { url })], new Set([1]))),
    [],
  );
});

test('only one transcript runs at a time', () => {
  const list = [item(1, { format: 'transcript' }), item(2, { format: 'transcript' }), item(3)];
  assert.deepEqual(ids(pickNextDownloads(list, new Set())), [1, 3]);
});

test('scans the next waiting entries ahead, one at a time', () => {
  const list = [5, 4, 3, 2, 1].map((id) => item(id));
  const active = new Set([1]);
  const next = () => pickNextScan(list, active);
  assert.equal(next().id, 2);
  list.find((d) => d.id === 2).scan = 'running';
  assert.equal(next(), null);
  list.find((d) => d.id === 2).scan = 'done';
  assert.equal(next().id, 3);
  list.find((d) => d.id === 3).scan = 'failed';
  list.find((d) => d.id === 4).scan = 'done';
  assert.equal(next(), null, 'entry 5 is too far back');
  assert.equal(pickNextScan([item(1, { format: 'transcript' })], new Set()), null);
});
