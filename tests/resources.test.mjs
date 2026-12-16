import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { cached, metrics, usage } from '../t3_code/app/resources.mjs';

test('background metrics exclude all directory sizes', () => {
  assert.deepEqual(Object.keys(metrics()).sort(), ['anonymous', 'available', 'cpu', 'memory']);
});

test('allow multiple cores without showing invalid deltas', () => {
  const sample = { time: 1000, cpu: 1500000 };
  assert.equal(usage({ time: 0, cpu: 0 }, sample), 150);
  assert.equal(usage(undefined, sample), null);
  assert.equal(usage(sample, sample), null);
  assert.equal(usage(sample, { time: 2000, cpu: 1 }), null);
});

test('share one slow probe and discard error details', async () => {
  let calls = 0;
  const get = cached(async () => { calls++; return 42; }, 60000);
  assert.equal(get(), null);
  assert.equal(get(), null);
  await setImmediate();
  assert.equal(get(), 42);
  assert.equal(calls, 1);
  const broken = cached(() => { throw Error('private'); }, 5000, 'pending');
  assert.equal(broken(), 'pending');
  await setImmediate();
  assert.equal(broken(), null);
});
