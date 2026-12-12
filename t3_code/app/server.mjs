import { supervise } from './launcher.mjs';
import { resources } from './resources.mjs';
import { accounts } from './accounts.mjs';
import http from 'node:http';
import fs from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { allowed, diagnostic, phase, prompt } from './connect.mjs';
import { prepare } from './runtime.mjs';

const home = process.env.HOME;
const sync = prepare(home);
const cli = home + '/.local/bin/t3';
const args = ['connect'];
const assets = new Map([
  ['/', ['text/html', 'index.html']],
  ['/mark.svg', ['image/svg+xml', 'mark.svg']],
  ['/setup.js', ['text/javascript', 'setup.js']],
  ['/style.css', ['text/css', 'style.css']]
]);
let login, busy, challenge, error, stopping;
let status = 'starting';
let reading, detail, checkedAt;

async function refresh() {
  if (reading) return reading;
  reading = Promise.resolve().then(async () => {
    detail = null;
    try {
      sync();
      const { stdout } = await promisify(execFile)(cli, [...args, 'status', '--json'], { timeout: 15000 });
      const state = JSON.parse(stdout);
      status = phase(state);
      detail = diagnostic(state);
    } catch { status = 'unknown'; }
    finally { checkedAt = Date.now(); reading = null; }
  });
  return reading;
}

const launcher = supervise(() => {
  // A killed launcher can leave its server holding the port and runtime lock.
  // Give each launcher its own process group, separate from SSH and ingress.
  const child = spawn(cli, ['__service-launcher'], { stdio: 'ignore', detached: true });
  child.once('close', (code, signal) => {
    if (!child.pid || (!signal && code === 0)) return;
    try { process.kill(-child.pid, 'SIGTERM'); }
    catch (error) {
      if (error.code !== 'ESRCH') console.warn('Could not stop the old T3 process group.');
    }
  });
  return child;
});

async function change(action) {
  busy = action;
  error = challenge = null;
  try {
    await refresh();
    if (action === 'link') {
      if (!['offline', 'revoked'].includes(status)) throw Error();
      const child = spawn(cli, [...args, 'link', '--headless'], {
        stdio: ['ignore', 'pipe', 'ignore'], timeout: 15 * 60 * 1000
      });
      login = child;
      let output = '';
      child.stdout.setEncoding('utf8').on('data', data => {
        output = (output + data).slice(-8192);
        try { challenge = prompt(output); } catch { challenge = null; }
      });
      const [code] = await once(child, 'close');
      challenge = null;
      if (code !== 0) throw Error();
      await refresh();
      if (!['provisioning', 'connecting', 'connected'].includes(status)) throw Error();
      await launcher.stop();
      if (!stopping) launcher.start();
    } else {
      await promisify(execFile)(cli, [...args, 'logout'], { timeout: 45000 });
      await refresh();
      if (status !== 'offline') throw Error();
    }
  } catch {
    error = action === 'link' ? 'Sign-in failed or expired. Check your connection and try again.'
      : 'Sign-out could not be confirmed. Check your T3 Connect account and revoke access there if necessary.';
  } finally {
    login = challenge = busy = null;
    await refresh();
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

const server = http.createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'");
  if (!allowed(req)) return res.writeHead(403).end();
  if (req.method === 'GET' && assets.has(req.url)) {
    const [mime, file] = assets.get(req.url);
    return res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8' })
      .end(fs.readFileSync(new URL(file, import.meta.url)));
  }
  if (req.method === 'GET' && req.url === '/status') {
    const versions = Object.fromEntries(['t3', 'codex'].map(tool => {
      try {
        const link = fs.readlinkSync(home + '/.local/bin/' + tool);
        const version = link.split('/').at(tool === 't3' ? -2 : -3);
        if (/^\d+\.\d+\.\d+[\w.+-]*$/.test(version)) return [tool, version];
      } catch { /* Runtime replacement in progress. */ }
      return [tool, 'unknown'];
    }));
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      status, detail, checkedAt, versions, ...launcher.status(), busy, challenge, error,
      accounts: accounts(), resources: resources(),
      ssh: sshStatus(), haConfig: process.env.HA_CONFIG_ACCESS ?? 'off'
    }));
  }
  if (req.method === 'POST' && ['/link', '/unlink'].includes(req.url)) {
    if (busy) return res.writeHead(409).end();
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
setTimeout(refresh, 3000);
setInterval(() => { if (!busy) void refresh(); }, 30000);
