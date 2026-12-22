import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

async function fixture(language = 'en') {
  const elements = {};
  const data = {
    versions: { app: '0.6.0', bundled: '1.0.0', t3: '1.1.0' }, architecture: 'arm64',
    health: 'unresponsive', running: true, attempts: 1, status: 'connected',
    history: { uptime: 3660, disconnects: 0, restarts: 2 },
    resources: { available: 1024, memory: 1234, cpu: 5, workspace: 100 },
    ssh: { state: 'running', fingerprint: 'private' }, accounts: { github: 'private' },
    challenge: { url: 'https://private', code: 'private' }, error: 'private', detail: 'private'
  };
  let poll, delay, tick, now = 100000, fail = false, approve = true;
  const events = {}, calls = [], prompts = [];
  const document = {
    documentElement: {}, createTreeWalker: () => ({ nextNode: () => false }),
    addEventListener: (name, handler) => { events[name] = handler; },
    getElementById: id => elements[id] ??= { dataset: {}, value: '', removeAttribute(key) { delete this[key]; } },
    querySelector: () => ({}), querySelectorAll: () => []
  };
  const scripts = ['language.js', 'setup.js'].map(file =>
    readFileSync(new URL('../t3_code/app/' + file, import.meta.url), 'utf8'));
  runInNewContext(scripts.join('\n'), {
    location: { hash: '' }, navigator: { language }, window: { addEventListener() {} }, NodeFilter: {},
    document, AbortSignal, Date: class extends Date { static now() { return now; } },
    confirm: message => { prompts.push(message); return approve; },
    fetch: async (name, options) => {
      calls.push(name);
      if (fail) throw Error();
      if (name !== 'status' && name !== 'activity') {
        assert.equal(options.method, 'POST');
        assert.equal(options.headers['X-T3-Setup'], '1');
      }
      return { ok: true, json: async () => data };
    },
    setInterval: callback => { tick = callback; },
    clearTimeout() {},
    setTimeout: (callback, ms) => { poll = callback; delay = ms; }
  });
  await new Promise(resolve => setImmediate(resolve));
  return { elements, data, poll, calls, prompts, document, events, delay: () => delay,
    advance(ms) { now += ms; tick(); }, fail(value) { fail = value; }, approve(value) { approve = value; } };
}

test('dashboard warns on low disk and exports only public diagnostic fields', async () => {
  const { elements, data, poll } = await fixture();
  data.resources.anonymous = 512 * 1024 ** 2;
  data.limits = { memoryMiB: 1024 };
  await poll();
  assert.equal(elements.anonymous.textContent, '512 MiB · 50% of stop threshold');
  data.resources.anonymous = null;
  await poll();
  assert.equal(elements.anonymous.textContent, '—');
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

test('linking, cancellation, expiry and sign-out update the controls immediately', async () => {
  const { elements, data, calls, poll, advance, approve } = await fixture();
  Object.assign(data, { health: 'healthy', status: 'offline', challenge: null });
  await poll();
  assert.equal(elements.link.hidden, false);
  Object.assign(data, { busy: 'link', remainingMs: 61000, challenge: { url: 'https://t3.codes', code: 'ABC' } });
  await elements.link.onclick();
  assert.deepEqual(calls.slice(-2), ['link', 'status']);
  assert.equal(elements.cancel.hidden, false);
  assert.match(elements.countdown.textContent, /1:01/);
  assert.equal(elements.code.textContent, 'ABC');
  advance(61000);
  assert.equal(elements.approval.hidden, true);
  assert.equal(elements.signin.href, undefined);
  Object.assign(data, { busy: null, remainingMs: null, challenge: null });
  await elements.cancel.onclick();
  assert.deepEqual(calls.slice(-2), ['cancel', 'status']);
  assert.equal(elements.cancel.hidden, true);
  data.status = 'connected';
  await elements.refresh.onclick();
  assert.deepEqual(calls.slice(-2), ['refresh', 'status']);
  assert.equal(elements.unlink.hidden, false);
  approve(false);
  await elements.unlink.onclick();
  assert.ok(!calls.includes('unlink'));
  approve(true);
  data.status = 'offline';
  await elements.unlink.onclick();
  assert.deepEqual(calls.slice(-2), ['unlink', 'status']);
  assert.equal(elements.unlink.hidden, true);
});

test('restart checks current activity, respects cancellation and warns if unknown', async () => {
  const { data, elements, approve, calls, prompts } = await fixture();
  data.activeThreads = 2;
  approve(false);
  await elements.restart.onclick();
  assert.match(prompts[0], /threads.*: 2/);
  assert.deepEqual(calls.slice(-2), ['activity', 'status']);
  data.activeThreads = null;
  approve(true);
  await elements.restart.onclick();
  assert.match(prompts[1], /Could not check/);
  assert.deepEqual(calls.slice(-3), ['activity', 'restart', 'status']);
});

test('polling slows when idle, pauses when hidden and recovers after failure', async () => {
  const { elements, data, poll, calls, document, events, advance, delay, fail } = await fixture();
  assert.equal(delay(), 2500);
  advance(60001);
  await poll();
  assert.equal(delay(), 15000);
  data.busy = 'link';
  await poll();
  assert.equal(delay(), 1500);
  document.hidden = true;
  const count = calls.length;
  await poll();
  assert.equal(calls.length, count);
  document.hidden = false;
  fail(true);
  events.visibilitychange();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements.badge.textContent, 'Unavailable');
  assert.equal(elements.code.textContent, '');
  assert.equal(elements.restart.hidden, true);
  fail(false);
  data.busy = null;
  await poll();
  assert.equal(elements.restart.hidden, false);
  assert.equal(delay(), 2500);
});

test('German browser locale translates controls, connection errors and recovery', async () => {
  const { elements, document, data, poll } = await fixture('de-AT');
  data.history.recent = [{ event: 'Runtime repaired', at: 100 }];
  await poll();
  assert.match(elements.events.textContent, /Laufzeitumgebung repariert/);
  assert.equal(document.documentElement.lang, 'de');
  assert.equal(elements.health.textContent, 'Keine Antwort');
  assert.match(elements.diagnostics.textContent, /Lokaler Server: keine Antwort/);
  assert.match(elements['disk-warning'].textContent, /Weniger als/);
  data.health = 'healthy';
  data.status = 'connecting';
  data.detail = 'The relay name did not resolve. Check DNS on the Home Assistant host.';
  await poll();
  assert.equal(elements.badge.textContent, 'Verbindet');
  assert.match(elements.message.textContent, /Prüfe DNS/);
});

test('German dashboard translates static text and accessible labels without changing commands', () => {
  const html = readFileSync(new URL('../t3_code/app/index.html', import.meta.url), 'utf8');
  const nodes = [...html.matchAll(/>([^<>]+)</g)].map(match => ({ data: match[1] }));
  const labels = [...html.matchAll(/aria-label="([^"]+)"/g)].map(match => ({
    getAttribute: () => match[1], setAttribute(key, value) { this.label = value; }
  }));
  const walker = { index: 0, nextNode() { return this.currentNode = nodes[this.index++]; } };
  runInNewContext(readFileSync(new URL('../t3_code/app/language.js', import.meta.url), 'utf8'), {
    navigator: { language: 'en' }, location: { hash: '#de' }, NodeFilter: {},
    window: { addEventListener() {} }, document: {
      documentElement: {}, createTreeWalker: () => walker, querySelectorAll: () => labels
    }
  });
  const text = nodes.map(node => node.data.trim());
  for (const value of ['Status aktualisieren', 'Anmeldung abbrechen', 'Erstes Projekt', 'gh auth setup-git']) {
    assert.ok(text.includes(value), value);
  }
  for (const label of labels) assert.notEqual(label.label, label.getAttribute());
});

test('file access warnings distinguish selected and all-folder writes and clear on revocation', async () => {
  for (const language of ['en', 'de']) {
    const { elements, data, poll } = await fixture(language);
    const notice = elements['ha-config'];
    for (const [mode, path] of [['write-selected', '/run/ha-selected'], ['write-all', '/ha/config'], ['write-full', '/ha/config']]) {
      data.haConfig = mode;
      data.haGit = 'ready';
      await poll();
      assert.equal(notice.dataset.warning, true);
      assert.equal(notice.textContent.includes('Git'), mode === 'write-full');
      assert.ok(notice.textContent.includes(path));
      if (mode === 'write-full') assert.match(notice.textContent, language === 'de' ? /Protokolle/ : /read-only logs/);
      if (mode !== 'write-selected') {
        assert.match(notice.textContent, language === 'de' ? /begrenzt den Zugriff nicht/ : /do not limit access/);
      } else {
        assert.match(notice.textContent, language === 'de' ? /Dateien und Ordner/ : /files and folders/);
      }
      assert.match(notice.textContent, /ha-config apply/);
      assert.match(notice.textContent, /ha-config refresh/);
      assert.match(notice.textContent, language === 'de' ? /Schreibzugriff/ : /Write access/);
    }
    for (const mode of ['unavailable', 'selected', 'read-only', 'off']) {
      data.haConfig = mode;
      await poll();
      assert.equal(notice.dataset.warning, mode === 'unavailable');
      assert.doesNotMatch(notice.textContent, /ha-config apply/);
      assert.equal(notice.textContent.includes('ha-config refresh'), ['selected', 'read-only'].includes(mode));
    }
  }
});
