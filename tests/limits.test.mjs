import test from 'node:test';
import assert from 'node:assert/strict';
import { affinity, launchCommand, memoryGuard } from '../t3_code/app/limits.mjs';

test('restrict the launcher to a subset of assigned CPUs only on request', () => {
  assert.deepEqual(launchCommand('t3', 0), ['t3', '__service-launcher']);
  assert.equal(affinity('2-4,9,12-15', 5), '2,3,4,9,12');
  assert.equal(affinity('3,5', 8), '3,5');
  assert.equal(affinity('0-3', -1), null);
});

test('memory stop requires three consecutive high samples and ignores file cache', () => {
  const high = 512 * 1024 ** 2;
  const check = memoryGuard(512);
  for (const sample of [high, high, NaN, high, high - 1, high, high]) assert.equal(check(sample), false);
  assert.equal(check(high), true);
  for (const limit of [0, 511]) {
    const disabled = memoryGuard(limit);
    for (let i = 0; i < 4; i++) assert.equal(disabled(high), false);
  }
});
