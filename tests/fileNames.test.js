const test = require('node:test');
const assert = require('node:assert/strict');

const { safeName, episodeFileNames } = require('../backend/downloader/fileNames');

test('playlist titles become valid folder names', () => {
  assert.equal(safeName('Beste Lieder: 2026 / Teil 1?'), 'Beste Lieder_ 2026 _ Teil 1_');
  assert.equal(safeName('  Grüße 🎄 ...'), 'Grüße 🎄');
  assert.equal(safeName('x'.repeat(300)).length, 120);
});

test('a title never leaves the download folder and never hits a device name', () => {
  assert.equal(safeName('..'), 'Playlist');
  assert.equal(safeName(''), 'Playlist');
  assert.equal(safeName('../../Windows'), '_.._Windows');
  assert.equal(safeName('C:\\Windows'), 'C_Windows');
  assert.equal(safeName('NUL'), '_NUL');
});

test('episodes with the same title get different names, counted from the oldest', () => {
  assert.deepEqual(episodeFileNames(['Bonus', 'Folge 2: A/B', 'bonus', 'Bonus']), [
    'Bonus (3)',
    'Folge 2_ A_B',
    'bonus (2)',
    'Bonus',
  ]);
  const long = episodeFileNames(['x'.repeat(300), 'x'.repeat(300)]);
  assert.notEqual(long[0], long[1]);
  assert.equal(safeName(long[0]), long[0], 'a second pass keeps the number');
});
