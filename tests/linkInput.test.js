const test = require('node:test');
const assert = require('node:assert/strict');

const { parseLinkInput } = require('../frontend/core/linkInput');
const { formatDuration } = require('../frontend/core/duration');

const A = 'https://example.com/a.mp4';
const B = 'https://example.com/b.mp4?next=https://example.com/c';

test('whitespace around a link is ignored', () => {
  assert.deepEqual(parseLinkInput(`  \t${A} \r\n`), [{ url: A, title: '' }]);
  assert.deepEqual(parseLinkInput('  \n '), []);
});

test('several links without titles', () => {
  const expected = [
    { url: A, title: '' },
    { url: B, title: '' },
  ];
  assert.deepEqual(parseLinkInput(`${A}\n\n ${B}`), expected);
  assert.deepEqual(parseLinkInput(`${A} ${B}`), expected);
});

test('titles before the links are mapped, a title without link is dropped', () => {
  const list = `Jagt Dr. No\n${A}\r\nLiebesgrüße aus Moskau\n${B}\nMan lebt nur zweimal\n`;
  const expected = [
    { url: A, title: 'Jagt Dr. No' },
    { url: B, title: 'Liebesgrüße aus Moskau' },
  ];
  assert.deepEqual(parseLinkInput(list), expected);
  // The link field has a single line: line breaks arrive as spaces.
  assert.deepEqual(parseLinkInput(list.replace(/\s+/g, ' ')), expected);
});

test('a link without title does not shift the other titles', () => {
  assert.deepEqual(parseLinkInput(`Eins\n${A}\n${B}\nDrei\n${A}`), [
    { url: A, title: 'Eins' },
    { url: B, title: '' },
    { url: A, title: 'Drei' },
  ]);
});

test('titles after the links are mapped, unclear text is dropped', () => {
  assert.deepEqual(parseLinkInput(`${A}\nEins\n${B}\nZwei`), [
    { url: A, title: 'Eins' },
    { url: B, title: 'Zwei' },
  ]);
  assert.deepEqual(parseLinkInput(`${A}\nEins oder zwei?\n${B}`), [
    { url: A, title: '' },
    { url: B, title: '' },
  ]);
});

test('searches keep their text, text without a link stays one entry', () => {
  assert.deepEqual(parseLinkInput(`ytsearch3:foo bar\n${A}`), [
    { url: 'ytsearch3:foo bar', title: '' },
    { url: A, title: '' },
  ]);
  assert.deepEqual(parseLinkInput(' kein Link '), [{ url: 'kein Link', title: '' }]);
});

test('durations use minutes and add hours when needed', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(7.4), '0:07');
  assert.equal(formatDuration(59.6), '1:00');
  assert.equal(formatDuration(3723), '1:02:03');
});
