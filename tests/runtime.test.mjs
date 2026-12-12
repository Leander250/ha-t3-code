import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { prepare } from '../t3_code/app/runtime.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-t3-'));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const home = root + '/home';
  const seed = root + '/seed';
  const runtime = home + '/.t3/runtime';
  fs.mkdirSync(seed + '/t3', { recursive: true });
  function bundle(version) {
    fs.writeFileSync(seed + '/t3/.install-complete', version);
    fs.writeFileSync(seed + '/t3/t3', version);
  }
  function select(version, update) {
    fs.writeFileSync(runtime + '/service-state.json', JSON.stringify({
      protocol: 4, activeVersion: version, update
    }));
  }
  function check(version) {
    assert.equal(fs.readFileSync(home + '/.local/bin/t3', 'utf8'), version);
  }
  return { home, seed, runtime, bundle, select, check };
}

test('only T3 is seeded and provider files are left to the user and T3', t => {
  const { home, seed, bundle } = fixture(t);
  bundle('1.0.0');
  const sync = prepare(home, seed);
  assert.deepEqual(fs.readdirSync(home + '/.local/bin'), ['t3']);
  assert.equal(fs.existsSync(home + '/.t3/tools'), false);
  const tools = home + '/.t3/tools/codex';
  fs.mkdirSync(tools, { recursive: true });
  fs.writeFileSync(tools + '/active.json', 'incomplete');
  for (const cli of ['codex', 'claude', 'agy']) fs.writeFileSync(home + '/.local/bin/' + cli, 'custom');
  sync();
  prepare(home, seed);
  assert.equal(fs.readFileSync(tools + '/active.json', 'utf8'), 'incomplete');
  for (const cli of ['codex', 'claude', 'agy']) {
    assert.equal(fs.readFileSync(home + '/.local/bin/' + cli, 'utf8'), 'custom');
  }
});

test('a launcher update survives reboot and an older image', t => {
  const { home, seed, runtime, bundle, select, check } = fixture(t);
  bundle('1.0.0');
  const sync = prepare(home, seed);
  select('1.0.0');
  fs.writeFileSync(home + '/projects/work', 'keep');
  check('1.0.0');
  bundle('1.1.0');
  fs.cpSync(seed + '/t3', runtime + '/versions/1.1.0', { recursive: true });
  select('1.1.0');
  sync();
  check('1.1.0');
  bundle('1.0.0');
  prepare(home, seed);
  check('1.1.0');
  bundle('1.2.0');
  prepare(home, seed);
  check('1.2.0');
  assert.equal(fs.readFileSync(home + '/projects/work', 'utf8'), 'keep');
});

test('a pending launcher handoff takes precedence over a new bundle', t => {
  const { home, seed, bundle, select, check } = fixture(t);
  bundle('1.0.0');
  prepare(home, seed);
  select('1.0.0', { status: 'pending', targetVersion: '1.1.0' });
  bundle('1.2.0');
  prepare(home, seed);
  check('1.0.0');
});
