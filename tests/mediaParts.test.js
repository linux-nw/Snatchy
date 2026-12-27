const test = require('node:test');
const assert = require('node:assert/strict');

const { parseFormatIds, partLabel } = require('../frontend/core/mediaParts');

test('picture and sound are named when they come as two files', () => {
  const ids = parseFormatIds('[info] NxYEzbbpk-4: Downloading 1 format(s): 394+251-9');
  assert.deepEqual(ids, ['394', '251-9']);
  assert.equal(partLabel('Titel.f394.mp4', ids), 'Teil 1 von 2: Bild');
  assert.equal(partLabel('Titel.f251-9.webm', ids), 'Teil 2 von 2: Ton');
});

test('subtitles, merged files and single files are no part', () => {
  assert.equal(partLabel('Titel.en.vtt', ['394', '251']), null);
  assert.equal(partLabel('Titel.mp4', ['394', '251']), null);
  assert.equal(partLabel('Titel.f91.mp4', ['91']), null);
  assert.equal(partLabel('Titel.f91.mp4', undefined), null);
  assert.equal(parseFormatIds('[info] abc: Downloading subtitles: en'), null);
});
