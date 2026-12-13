// Run only via providers.sh inside the disposable app. Use the same RPCs as T3's UI.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';

const [instanceId, step] = process.argv.slice(2);
const token = execFileSync('/data/home/.local/bin/t3', [
  'auth', 'session', 'issue', '--ttl', '10m', '--token-only',
  '--scope', 'providers:manage', '--scope', 'settings:write', '--scope', 'orchestration:read'
], { encoding: 'utf8' }).trim();
const ws = new WebSocket('ws://127.0.0.1:3773/ws?orchestrationProtocol=2', {
  headers: { Authorization: 'Bearer ' + token }
});
const timeout = setTimeout(() => { throw Error(instanceId + ' timed out'); }, 300000);
await once(ws, 'open');
let sequence = 0;
async function request(tag, payload) {
  const id = String(++sequence);
  ws.send(JSON.stringify({ _tag: 'Request', id, tag, payload, headers: [] }));
  for (;;) {
    const [event] = await once(ws, 'message');
    const message = JSON.parse(event.data);
    if (message.requestId !== id) continue;
    const detail = message.exit?.cause?.[0]?.error?.detail;
    assert.equal(message.exit?._tag, 'Success', detail || tag + ' failed');
    return message.exit.value;
  }
}

async function refresh() {
  const { providers } = await request('server.refreshProviders', {});
  return providers;
}

try {
  if (step === 'install' && instanceId === 'antigravity') {
    await request('server.updateSettings', {
      patch: { providerInstances: { antigravity: { driver: 'antigravity', enabled: true } } }
    });
  }
  // Provider instances are recreated asynchronously after a settings change.
  let providers;
  for (let n = 0; n < 30; n++) {
    providers = await refresh();
    const target = providers.find(p => p.instanceId === instanceId);
    if (target?.enabled && (step === 'install' || target.installed)) break;
    await sleep(500);
  }
  assert.ok(providers.some(p => p.instanceId === instanceId && p.enabled));
  const installed = providers.filter(p => p.installed).map(p => p.instanceId);
  if (step === 'install') {
    assert.deepEqual(installed, []);
    await request('provider.install.start', { instanceId });
    ws.send(JSON.stringify({ _tag: 'Request', id: String(++sequence),
      tag: 'provider.install.subscribe', payload: { instanceId }, headers: [] }));
    for (;;) {
      const [event] = await once(ws, 'message');
      const message = JSON.parse(event.data);
      if (message.requestId !== String(sequence)) continue;
      assert.equal(message._tag, 'Chunk');
      ws.send(JSON.stringify({ _tag: 'Ack', requestId: message.requestId }));
      const state = message.values.at(-1);
      if (['failed', 'canceled', 'cancelled'].includes(state.phase)) throw Error(state.message);
      if (state.phase === 'succeeded') {
        console.log(instanceId, 'installed', state.installedVersion);
        break;
      }
    }
  } else {
    assert.deepEqual(installed, [instanceId]);
    const { storage } = await import('/opt/app/resources.mjs');
    const { providers: bytes } = await storage(process.env.HOME);
    assert.ok(bytes > 1024 ** 2, instanceId + ' missing from storage breakdown');
    console.log(instanceId, 'detected after container replacement');
  }
} finally {
  clearTimeout(timeout);
  ws.close();
}
