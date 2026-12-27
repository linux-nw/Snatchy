const test = require('node:test');
const assert = require('node:assert/strict');

const { createEtaEstimator, roundEta } = require('../frontend/core/etaEstimator');

test('a steady download counts down exactly, after a short warm-up', () => {
  const eta = createEtaEstimator();
  assert.equal(eta.update(1, { percent: 0, etaSeconds: 100 }, 0), undefined);
  assert.equal(eta.update(1, { percent: 1, etaSeconds: 99 }, 1000), undefined);
  assert.equal(Math.round(eta.update(1, { percent: 10, etaSeconds: 90 }, 10000)), 90);
});

test('a short dip in speed hardly moves the remaining time', () => {
  const eta = createEtaEstimator();
  for (let s = 0; s <= 30; s += 1) eta.update(1, { percent: s, etaSeconds: 100 - s }, s * 1000);
  // Raw value jumps from 70 s to 690 s, because the speed drops to a tenth.
  const calm = eta.update(1, { percent: 31, etaSeconds: 690 }, 31000);
  assert.ok(calm > 65 && calm < 80, String(calm));
});

test('a lasting change in speed gets through', () => {
  const eta = createEtaEstimator();
  eta.update(1, { percent: 10, etaSeconds: 90 }, 0);
  let calm;
  for (let s = 1; s <= 80; s += 1) calm = eta.update(1, { percent: 10, etaSeconds: 900 }, s * 1000);
  assert.ok(calm > 700, String(calm));
});

test('the next file starts over, missing values are ignored', () => {
  const eta = createEtaEstimator();
  eta.update(1, { percent: 90, etaSeconds: 10 }, 0);
  assert.equal(eta.update(1, { percent: 2, etaSeconds: 5 }, 10000), undefined);
  assert.equal(eta.update(2, { percent: 5, etaSeconds: null }, 0), undefined);
  assert.equal(eta.update(2, { percent: 6, etaSeconds: null }, 10000), undefined);
});

test('long times are shown in coarser steps', () => {
  assert.deepEqual([0.2, 9, 47, 83, 754].map(roundEta), [1, 9, 45, 80, 780]);
});
