// Print the GitHub Release notes for a version from its changelog entry.
import { readFileSync } from 'node:fs';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw Error('Expected a release version such as 1.2.3');
const repository = 'https://github.com/Leander250/ha-t3-code';
const files = repository + '/blob/v' + version + '/';

const sections = readFileSync('t3_code/CHANGELOG.md', 'utf8').replaceAll('\r\n', '\n')
  .split(/^## /m).slice(1).map(section => {
    const end = section.indexOf('\n');
    return { version: section.slice(0, end), notes: section.slice(end).trim() };
  });
const index = sections.findIndex(section => section.version === version);
if (index < 0) throw Error('No changelog entry for ' + version);
const previous = sections.slice(index + 1).find(section => /^\d+\.\d+\.\d+$/.test(section.version));

// Release pages need links to the files as they were in this version.
const notes = sections[index].notes.replace(/\]\((?!https?:|#)([^)]+)\)/g,
  (_, target) => '](' + new URL(target, files + 't3_code/').href + ')');
const links = [
  '[Setup guide](' + files + 't3_code/DOCS.md)',
  '[Deutsche Anleitung](' + files + 't3_code/DOCS.de.md)'
];
if (previous) {
  links.push('[Compare with v' + previous.version + '](' +
    repository + '/compare/v' + previous.version + '...v' + version + ')');
}
console.log(notes + '\n\n' + links.join(' · '));
