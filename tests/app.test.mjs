import test from 'node:test';
import assert from 'node:assert/strict';
import { allowed, prompt, phase } from '../t3_code/app/connect.mjs';
import { newer } from '../t3_code/app/runtime.mjs';

test('only Supervisor requests can read state or submit an intentional action', () => {
  const request = { method: 'GET', socket: { remoteAddress: '172.30.32.2' }, headers: {} };
  assert.ok(allowed(request));
  request.method = 'POST';
  assert.ok(!allowed(request));
  request.headers['x-t3-setup'] = '1';
  assert.ok(allowed(request));
  request.socket.remoteAddress = '127.0.0.1';
  request.headers['x-forwarded-for'] = '172.30.32.2';
  assert.ok(!allowed(request));
});

test('parse device prompt without exposing other CLI output', () => {
  const output = 'Open on any device:\n  https://accounts.t3.codes/approve\nCode: ABC-D\nWaiting…';
  assert.deepEqual(prompt(output), { url: 'https://accounts.t3.codes/approve', code: 'ABC-D' });
  assert.equal(prompt(output.replace('accounts.t3.codes', 'not-t3.codes')), null);
  assert.equal(prompt(output.slice(0, -12)), null);
});

test('a saved link is distinct from a reachable tunnel', () => {
  const status = { desired: true, linked: true };
  assert.equal(phase(status), 'connecting');
  status.reachability = { status: 'reachable' };
  assert.equal(phase(status), 'connected');
  status.revoked = true;
  assert.equal(phase(status), 'revoked');
});

test('seed a fresh install and preserve newer or prerelease selections', () => {
  assert.ok(newer('0.1.16', undefined));
  assert.ok(newer('0.1.16', '0.1.9'));
  assert.ok(!newer('0.1.16', '0.1.20'));
  assert.ok(!newer('0.1.16', '0.1.16'));
  assert.ok(!newer('0.1.16', '0.2.0-nightly.1'));
});
