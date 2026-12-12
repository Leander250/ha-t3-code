import test from 'node:test';
import assert from 'node:assert/strict';
import { checkGithubLogin } from '../t3_code/app/accounts.mjs';

test('return only login states even when the CLI prints account data', async () => {
  const probe = stderr => checkGithubLogin(async () => {
    if (stderr) throw { code: 1, stderr, stdout: 'token' };
    return { stdout: 'private user details' };
  });
  assert.equal(await probe(), 'signed-in');
  assert.equal(await probe('You are not logged into github.com'), 'signed-out');
  assert.equal(await probe('You are not logged into any GitHub hosts. To log in, run: gh auth login'), 'signed-out');
  assert.equal(await probe('network timeout, private details'), 'unknown');
});
