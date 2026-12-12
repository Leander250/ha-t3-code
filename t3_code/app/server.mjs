import http from 'node:http';
import fs from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { allowed, phase, prompt } from './connect.mjs';
import { prepare } from './runtime.mjs';

const home = process.env.HOME;
const sync = prepare(home);
const cli = home + '/.local/bin/t3';
const args = ['connect'];
const assets = new Map([
  ['/', ['text/html', 'index.html']],
  ['/setup.js', ['text/javascript', 'setup.js']],
  ['/style.css', ['text/css', 'style.css']]
]);
let worker, login, busy, challenge, error, stopping;
let status = 'starting';
let reading;

async function refresh() {
  if (reading) return reading;
  reading = (async () => {
    try {
      sync();
      const { stdout } = await promisify(execFile)(cli, [...args, 'status', '--json'], { timeout: 15000 });
      status = phase(JSON.parse(stdout));
    } catch { status = 'unknown'; }
    finally { reading = null; }
  })();
  return reading;
}

function start() {
  if (stopping) return;
  // T3's service manager handles child IPC, update handoff and crash recovery.
  // Never forward CLI output, which may contain pairing or login credentials.
  const child = spawn(cli, ['__service-launcher'], { stdio: 'ignore' });
  worker = child;
  child.on('error', () => console.error('Cannot execute T3 launcher.'));
  child.once('close', () => {
    if (worker === child && !stopping) {
      worker = null;
      console.error('T3 launcher stopped. Check storage and restart the app.');
    }
  });
}

async function stop() {
  const child = worker;
  worker = null;
  if (!child) return;
  const closed = once(child, 'close');
  child.kill('SIGTERM');
  await closed;
}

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
      await stop();
      start();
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
      const link = fs.readlinkSync(home + '/.local/bin/' + tool);
      return [tool, link.split('/').at(tool === 't3' ? -2 : -3)];
    }));
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      status, versions, running: Boolean(worker), busy, challenge, error,
      haConfig: process.env.HA_CONFIG_ACCESS ?? 'off'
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
    await stop();
    process.exit(0);
  });
}
start();
server.listen(8099, '0.0.0.0', () => console.log('Setup ready through Home Assistant ingress.'));
setTimeout(refresh, 3000);
setInterval(() => { if (!busy) void refresh(); }, 30000);
