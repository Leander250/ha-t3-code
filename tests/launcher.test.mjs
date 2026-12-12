import { EventEmitter } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import { supervise } from '../t3_code/app/launcher.mjs';

function fixture(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const children = [];
  const service = supervise(() => {
    const child = new EventEmitter();
    child.kill = () => child.emit('close');
    children.push(child);
    return child;
  }, [1000, 2000], 5000);
  service.start();
  return { children, service, tick: ms => t.mock.timers.tick(ms) };
}

test('back off and stop retrying repeated crashes', t => {
  const { children, service, tick } = fixture(t);
  children[0].emit('error', new Error());
  children[0].kill();
  service.start();
  tick(999);
  assert.equal(children.length, 1);
  tick(1);
  children[1].kill();
  tick(2000);
  children[2].kill();
  tick(60000);
  assert.equal(children.length, 3);
  assert.deepEqual(service.status(), { running: false, attempts: 2, retryAt: null });
});

test('stable launches reset the budget and intentional stops cancel retries', async t => {
  const { children, service, tick } = fixture(t);
  children[0].kill();
  tick(1000);
  tick(5000);
  assert.equal(service.status().attempts, 0);
  children[1].kill();
  await service.stop();
  tick(5000);
  service.start();
  await service.stop();
  tick(5000);
  assert.equal(children.length, 3);
  assert.equal(service.status().retryAt, null);
});
