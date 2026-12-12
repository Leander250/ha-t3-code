import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cached } from './resources.mjs';

export async function checkLogin(file, args, execute = promisify(execFile)) {
  try {
    await execute(file, args, { timeout: 10000, maxBuffer: 16384,
      env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' } });
    return 'signed-in';
  } catch (error) {
    // Network failures, timeouts and unreadable credentials are inconclusive.
    if (error.code === 1 && /^(Not logged in|You are not logged into any GitHub hosts|You are not logged into github\.com)\b/im
      .test(error.stdout + '\n' + error.stderr)) return 'signed-out';
    return 'unknown';
  }
}

const codex = cached(() => checkLogin('codex', ['login', 'status']), 30000, 'checking');
const github = cached(() => checkLogin('/usr/bin/gh', ['auth', 'status', '--hostname', 'github.com']), 60000, 'checking');

export function accounts() {
  return { codex: codex(), github: github() };
}
