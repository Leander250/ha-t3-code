// Keep the app version and changelog in step, and prereleases out of the app store.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const read = manifest => manifest.match(/^version: "(\d+\.\d+\.\d+(?:b\d+)?)"/m)?.[1];
const version = read(readFileSync('t3_code/config.yaml', 'utf8'));
if (!version) throw Error('No valid app version in t3_code/config.yaml');

const heading = readFileSync('t3_code/CHANGELOG.md', 'utf8').match(/^## (\S+)\r?$/m)?.[1];
if (heading !== version) {
  throw Error('The top changelog entry is ' + heading + ', but the app version is ' + version);
}

// Home Assistant reads the version on main, where only published releases belong.
if (process.env.STABLE_ONLY === 'true' && version.includes('b')) {
  throw Error('Prerelease ' + version + ' must not reach main or a release tag');
}

// Set on pull requests. Documentation can change without a new app version.
const base = process.env.BASE_REF;
if (base) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
  const changed = git('diff', '--name-only', base, 'HEAD', '--', 't3_code', ':(exclude)t3_code/*.md');
  if (changed.trim() && read(git('show', base + ':t3_code/config.yaml')) === version) {
    throw Error('The app changed but its version is still ' + version);
  }
}
console.log('App version', version, 'is consistent');
