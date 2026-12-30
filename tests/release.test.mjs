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

test('release notes use versioned links and compare with the previous release', () => {
  const notes = run('release-notes.mjs', ['1.1.0']);
  const files = 'https://github.com/Leander250/ha-t3-code/blob/v1.1.0/t3_code/';
  assert(notes.includes('(' + files + 'DOCS.md#home-assistant-file-access)'));
  assert(notes.includes('[Deutsche Anleitung](' + files + 'DOCS.de.md)'));
  assert(notes.includes('/compare/v1.0.0...v1.1.0)'));
  assert(!notes.includes('](DOCS.md'));
  assert(!notes.includes('## '));
  assert.throws(() => run('release-notes.mjs', ['9.9.9']));
});
