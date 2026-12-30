import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (script, args = [], env = {}) => execFileSync(process.execPath, ['.github/' + script, ...args],
  { cwd: root, encoding: 'utf8', env: { ...process.env, BASE_REF: '', STABLE_ONLY: '', ...env }, stdio: 'pipe' });

test('the app version matches the top changelog entry', () => {
  assert.match(run('check-version.mjs'), /is consistent/);
});
