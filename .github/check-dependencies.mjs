import { appendFileSync, readFileSync } from 'node:fs';

const source = readFileSync('t3_code/fetch.sh', 'utf8');
const docker = readFileSync('t3_code/Dockerfile', 'utf8');
const t3 = source.match(/^t3=([\d.]+)$/m)[1];
const tunnel = source.match(/cloudflared\/releases\/download\/([\d.]+)\//)[1];
const node = docker.match(/^FROM node:(\d+)-/m)[1];

async function json(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error('Dependency lookup failed: ' + response.status);
  return response.json();
}

function check(name, current, latest) {
  if (!/^\d+(?:\.\d+){0,2}$/.test(latest)) throw Error('Unexpected version for ' + name);
  console.log(name, 'current', current, 'stable', latest);
  if (latest.localeCompare(current, 'en', { numeric: true }) > 0) {
    console.log('::warning::Review ' + name + ' ' + latest + ' (currently ' + current + ')');
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- ' + name + ' ' + current + ' → ' + latest + '\n');
    }
  }
}

for (const [repo, version] of [['pingdotgg/t3code', t3], ['cloudflare/cloudflared', tunnel]]) {
  const release = await json('https://api.github.com/repos/' + repo + '/releases/latest');
  check(repo, version, release.tag_name.replace(/^v/, ''));
}
const releases = await json('https://nodejs.org/dist/index.json');
check('Node LTS major', node, releases.find(row => row.lts).version.match(/^v(\d+)\./)[1]);
