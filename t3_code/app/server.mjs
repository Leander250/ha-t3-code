import { supervise, killGroup } from './launcher.mjs';
import { launchCommand, memoryGuard } from './limits.mjs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { anonymousMemory, metrics, resources } from './resources.mjs';
import { accounts } from './accounts.mjs';
import http from 'node:http';
import fs from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { allowed, connectionHistory, diagnostic, phase, prompt } from './connect.mjs';
import { prepare } from './runtime.mjs';

const cpuCores = Number(process.env.T3_CPU_CORES || 0);
const memoryMiB = Number(process.env.T3_MEMORY_STOP || 0);
const metricsDigest = Buffer.from(process.env.METRICS_DIGEST || '', 'hex');
delete process.env.METRICS_DIGEST;
let memoryStopped = false;
// REST polling is slower than the CPU sampler's validity window. Keep samples
// current without an open dashboard only when monitoring was explicitly enabled.
if (metricsDigest.length === 32) {
  metrics();
  setInterval(metrics, 10000);
}
const history = connectionHistory();
const home = process.env.HOME;
const app = fs.readFileSync('/opt/config.yaml', 'utf8').match(/^version: "(\d+\.\d+\.\d+(?:b\d+)?)"/m)[1];
const bundled = fs.readFileSync('/opt/seed/t3/.install-complete', 'utf8').trim();
let sync, health = 'checking';
const cli = home + '/.local/bin/t3';
const args = ['connect'];
const assets = new Map([
  ['/', ['text/html', 'index.html']],
  ['/mark.svg', ['image/svg+xml', 'mark.svg']],
  ['/language.js', ['text/javascript', 'language.js']],
  ['/setup.js', ['text/javascript', 'setup.js']],
  ['/style.css', ['text/css', 'style.css']]
]);
const signInMs = 15 * 60 * 1000;
let login, busy, challenge, error, stopping, cancelled, expiresAt;
let status = 'starting';
let reading, detail, checkedAt;

let activity;
function activeThreads() {
  if (health !== 'healthy' || !launcher.status().running) return Promise.resolve(null);
  // Share concurrent probes, but never use a cached count for a restart.
  activity ??= promisify(execFile)('/usr/bin/python3', ['-I', '/opt/app/activity.py'],
    { timeout: 1500, maxBuffer: 4096 })
    .then(({ stdout }) => Number(stdout.trim()))
    .catch(() => null)
    .finally(() => { activity = null; });
  return activity;
}

async function refresh() {
  if (reading) return reading;
  reading = Promise.resolve().then(async () => {
    detail = null;
    try {
      if (!sync) throw Error();
      sync();
      const { stdout } = await promisify(execFile)(cli, [...args, 'status', '--json'], { timeout: 15000 });
      const state = JSON.parse(stdout);
      status = phase(state);
      history.observe(status);
      detail = diagnostic(state);
    } catch { status = 'unknown'; history.observe(status); }
    finally { checkedAt = Date.now(); reading = null; }
  });
  return reading;
}

const launcher = supervise(() => {
  // Check the managed runtime only between launches, never during a live update.
  sync = null;
  sync = prepare(home, '/opt/seed', history.record);
  health = 'checking';
  // A killed launcher can leave its server holding the port and runtime lock.
  // Give each launcher its own process group, separate from SSH and ingress.
  memoryStopped = false;
  const [command, ...args] = launchCommand(cli, cpuCores);
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.once('spawn', history.launched);
  let timer, memoryTimer, closed = false, misses = 0;
  const overLimit = memoryGuard(memoryMiB);
  async function checkMemory() {
    const anon = await anonymousMemory().catch(() => null);
    if (closed) return;
    if (overLimit(anon)) {
      history.record('Memory threshold reached');
      memoryStopped = true;
      console.warn('Memory threshold sustained. Stopping T3 until a manual restart.');
      await launcher.stop();
      return;
    }
    memoryTimer = setTimeout(checkMemory, 5000);
  }
  if (memoryMiB >= 512) memoryTimer = setTimeout(checkMemory, 5000);
  async function probe() {
    try {
      const response = await fetch('http://127.0.0.1:3773/', {
        signal: AbortSignal.timeout(3000), redirect: 'error'
      });
      await response.arrayBuffer();
      if (!response.ok) throw Error();
      misses = 0;
    } catch { misses++; }
    if (closed) return;
    if (misses === 3) history.record('Local server unresponsive');
    health = misses === 0 ? 'healthy' : misses >= 3 ? 'unresponsive' : 'checking';
    timer = setTimeout(probe, 10000);
  }
  timer = setTimeout(probe, 3000);
  child.once('close', (code, signal) => {
    closed = true;
    clearTimeout(timer);
    clearTimeout(memoryTimer);
    health = 'stopped';
    if (signal || code !== 0) killGroup(child, 'SIGTERM');
  });
  return child;
}, { record: history.record });

async function change(action) {
  busy = action;
  cancelled = false;
  error = challenge = null;
  try {
    if (action === 'restart') {
      await launcher.stop();
      if (!stopping) launcher.start();
      return;
    }
    await refresh();
    if (action === 'link') {
      if (cancelled || stopping) return;
      if (!['offline', 'revoked'].includes(status)) throw Error();
      const child = spawn(cli, [...args, 'link', '--headless'], {
        stdio: ['ignore', 'pipe', 'ignore'], timeout: signInMs, killSignal: 'SIGKILL'
      });
      login = child;
      expiresAt = Date.now() + signInMs;
      let output = '';
      child.stdout.setEncoding('utf8').on('data', data => {
        if (cancelled) return;
        output = (output + data).slice(-8192);
        try { challenge = prompt(output); } catch { challenge = null; }
      });
      const [code] = await once(child, 'close');
      challenge = login = expiresAt = null;
      if (cancelled) return;
      if (code !== 0) throw Error();
      await refresh();
      if (!['provisioning', 'connecting', 'connected'].includes(status)) throw Error();
      await launcher.stop();
      if (!stopping && !memoryStopped) launcher.start();
    } else {
      await promisify(execFile)(cli, [...args, 'logout'], { timeout: 45000 });
      await refresh();
      if (status !== 'offline') throw Error();
    }
  } catch {
    if (cancelled) return;
    error = action === 'restart' ? 'Cannot restart T3. Check storage and the app log.'
      : action === 'link' ? 'Sign-in failed or expired. Check your connection and try again.'
      : 'Sign-out could not be confirmed. Check your T3 Connect account and revoke access there if necessary.';
  } finally {
    login = challenge = expiresAt = null;
    await refresh();
    busy = null;
  }
}

function sshStatus() {
  const info = process.env.SSH_INFO;
  if (!info) return { state: 'disabled', keys: 0 };
  if (info === 'failed') return { state: 'failed' };
  const [count, fingerprint] = info.split(' ');
  let running = false;
  try {
    const pid = fs.readFileSync('/run/sshd.pid', 'utf8').trim();
    running = fs.readFileSync('/proc/' + pid + '/comm', 'utf8').trim() === 'sshd';
  } catch { /* No active daemon. */ }
  return { state: running ? 'running' : 'stopped', keys: Number(count), fingerprint };
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'");
  // Only aggregated metrics are available to the optional HA REST package.
  if (req.method === 'GET' && req.url === '/metrics' && metricsDigest.length === 32) {
    const digest = createHash('sha256').update(req.headers['x-t3-metrics'] || '').digest();
    if (!timingSafeEqual(metricsDigest, digest)) return res.writeHead(403).end();
    const { running, retryAt } = launcher.status();
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      connection: status, server: running ? health : 'stopped',
      launcher: running ? 'running' : memoryStopped ? 'memory_stop' : retryAt ? 'retrying' : 'stopped',
      ...metrics(), activeThreads: await activeThreads()
    }));
  }
  if (!allowed(req)) return res.writeHead(403).end();
  if (req.method === 'GET' && assets.has(req.url)) {
    const [mime, file] = assets.get(req.url);
    return res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8' })
      .end(fs.readFileSync(new URL(file, import.meta.url)));
  }
  if (req.method === 'GET' && req.url === '/activity') {
    const count = await activeThreads();
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ activeThreads: count }));
  }
  if (req.method === 'GET' && req.url === '/status') {
    const service = launcher.status();
    const versions = { app, bundled, t3: 'unknown' };
    try {
      if (!sync) throw Error();
      const version = fs.readlinkSync(cli).split('/').at(-2);
      if (/^\d+\.\d+\.\d+[\w.+-]*$/.test(version)) versions.t3 = version;
    } catch { /* Runtime replacement in progress. */ }
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      status, detail, checkedAt, versions, architecture: process.arch,
      health: service.running ? health : 'stopped', ...service, busy, challenge, error,
      limits: { cpuCores, memoryMiB, memoryStopped }, metrics: metricsDigest.length === 32,
      remainingMs: expiresAt ? Math.max(0, expiresAt - Date.now()) : null,
      history: history.snapshot(), accounts: accounts(), resources: resources(),
      ssh: sshStatus(), haConfig: process.env.HA_CONFIG_ACCESS ?? 'off', haGit: process.env.HA_GIT ?? 'off'
    }));
  }
  if (req.method === 'POST' && req.url === '/cancel') {
    if (busy !== 'link' || !login || cancelled) return res.writeHead(409).end();
    cancelled = true;
    challenge = expiresAt = null;
    login.kill('SIGKILL');
    return res.writeHead(202).end();
  }
  if (req.method === 'POST' && req.url === '/refresh') {
    if (busy || stopping) return res.writeHead(409).end();
    void refresh().then(() => res.writeHead(204).end());
    return;
  }
  if (req.method === 'POST' && req.url === '/link' && !launcher.status().running) {
    return res.writeHead(409).end();
  }
  if (req.method === 'POST' && ['/link', '/unlink', '/restart'].includes(req.url)) {
    if (busy || stopping) return res.writeHead(409).end();
    void change(req.url.slice(1));
    return res.writeHead(202).end();
  }
  res.writeHead(404).end();
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    stopping = true;
    server.close();
    login?.kill();
    await launcher.stop();
    process.exit(0);
  });
}
launcher.start();
server.listen(8099, '0.0.0.0', () => console.log('Setup ready through Home Assistant ingress.'));
setTimeout(() => { if (!busy) void refresh(); }, 3000);
setInterval(() => { if (!busy) void refresh(); }, 30000);
