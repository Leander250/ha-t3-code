import test from 'node:test';
import assert from 'node:assert/strict';
import { allowed, connectionHistory, diagnostic, prompt, phase } from '../t3_code/app/connect.mjs';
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

test('diagnostics only use known causes and discard stale and private details', () => {
  const state = { desired: true, linked: true, reachability: { cause: 'no_connector', reason: 'secret' } };
  assert.match(diagnostic(state), /Cloudflare/);
  assert.doesNotMatch(diagnostic(state), /secret/);
  state.reachability.cause = 'dns_failed';
  assert.match(diagnostic(state), /DNS/);
  state.reachability.status = 'reachable';
  assert.equal(diagnostic(state), null);
  state.reachability = { cause: 'secret' };
  assert.equal(diagnostic(state), null);
});

test('seed a fresh install and preserve newer or prerelease selections', () => {
  assert.ok(newer('0.1.16', undefined));
  assert.ok(newer('0.1.16', '0.1.9'));
  assert.ok(!newer('0.1.16', '0.1.20'));
  assert.ok(!newer('0.1.16', '0.1.16'));
  assert.ok(!newer('0.1.16', '0.2.0-nightly.1'));
});

test('count observed disconnects once and exclude the first launcher start', () => {
  const history = connectionHistory();
  history.launched();
  history.observe('offline', 1);
  history.observe('connected', 2);
  history.observe('unknown', 3);
  assert.equal(history.snapshot().disconnects, 0);
  history.observe('connecting', 4);
  history.observe('offline', 5);
  history.observe('connected', 6);
  history.launched();
  const stats = history.snapshot();
  assert.deepEqual(stats.recent.map(item => item.event), [
    'T3 Connect restored', 'T3 Connect disconnected', 'Connection check failed'
  ]);
  assert.equal(stats.lastDisconnect, 4);
  assert.equal(stats.lastSuccess, 6);
  assert.equal(stats.disconnects, 1);
  assert.equal(stats.restarts, 1);
});

test('event history is bounded, newest first and rejects arbitrary details', () => {
  const history = connectionHistory();
  for (let i = 0; i < 30; i++) history.record('Memory threshold reached', i);
  history.record('private');
  history.observe('unknown', 31);
  history.observe('unknown', 32);
  const { recent } = history.snapshot();
  assert.equal(recent.length, 20);
  assert.deepEqual(recent[0], { event: 'Connection check failed', at: 31 });
  assert.equal(recent[1].at, 29);
});
