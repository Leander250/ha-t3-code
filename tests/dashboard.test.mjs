import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('dashboard warns on low disk and exports only public diagnostic fields', async () => {
  const elements = {};
  const data = {
    versions: { app: '0.6.0', bundled: '1.0.0', t3: '1.1.0' }, architecture: 'arm64',
    health: 'unresponsive', running: true, attempts: 1, status: 'connected',
    history: { uptime: 3660, disconnects: 0, restarts: 2 },
    resources: { available: 1024, memory: 1234, cpu: 5, workspace: 100 },
    ssh: { state: 'running', fingerprint: 'private' }, accounts: { github: 'private' },
    challenge: { url: 'https://private', code: 'private' }, error: 'private', detail: 'private'
  };
  let poll;
  runInNewContext(readFileSync(new URL('../t3_code/app/setup.js', import.meta.url), 'utf8'), {
    document: {
      getElementById: id => elements[id] ??= { dataset: {}, value: '' },
      querySelector: () => ({}), querySelectorAll: () => []
    },
    fetch: async () => ({ ok: true, json: async () => data }),
    setTimeout: callback => { poll = callback; }
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements.uptime.textContent, '1 h 1 min');
  assert.equal(elements.restarts.textContent, 2);
  assert.match(elements['disk-warning'].textContent, /2 GiB/);
  assert.equal(elements.badge.textContent, 'Unresponsive');
  assert.equal(elements.restart.hidden, false);
  assert.doesNotMatch(elements.diagnostics.textContent, /private/);
  assert.match(elements.diagnostics.textContent, /0\.6\.0.*1\.1\.0.*1\.0\.0/);
  assert.match(elements.diagnostics.textContent, /arm64/);
  data.health = 'healthy';
  data.resources.available = 2 * 1024 ** 3;
  await poll();
  assert.equal(elements['disk-warning'].textContent, '');
  assert.equal(elements.badge.textContent, 'Connected');
});
