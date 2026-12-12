import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cached } from './resources.mjs';

export async function checkGithubLogin(execute = promisify(execFile)) {
  try {
    await execute('/usr/bin/gh', ['auth', 'status', '--hostname', 'github.com'], { timeout: 10000, maxBuffer: 16384,
      env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' } });
    return 'signed-in';
  } catch (error) {
    // Network failures, timeouts and unreadable credentials are inconclusive.
    if (error.code === 1 && /^You are not logged into (any GitHub hosts|github\.com)\b/im
      .test(error.stdout + '\n' + error.stderr)) return 'signed-out';
    return 'unknown';
  }
}

const github = cached(() => checkGithubLogin(), 60000, 'checking');

export function accounts() {
  return { github: github() };
}
