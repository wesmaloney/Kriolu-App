// Starts a new release: adds one to the build number and raises the version by the kind of change (see VERSIONING.md),
// then copies both into index.html.
//   node bump-version.js patch   bug fixes                         0.9.0 -> 0.9.1
//   node bump-version.js minor   new features                      0.9.1 -> 0.10.0
//   node bump-version.js major   big changes (1.0.0 = Play Store)  0.10.0 -> 1.0.0
//   node bump-version.js build   only the build number (e.g. a second push to an unmerged pull request)
const fs = require('fs');
const { execFileSync } = require('child_process');
const kind = process.argv[2];
if (!['patch', 'minor', 'major', 'build'].includes(kind)) { console.error('Usage: node bump-version.js patch|minor|major|build'); process.exit(1); }
let sw = fs.readFileSync('sw.js', 'utf8');
const b = sw.match(/CACHE_NAME\s*=\s*'kriolu-v(\d+)'/), v = sw.match(/APP_VERSION\s*=\s*'(\d+)\.(\d+)\.(\d+)'/);
if (!b || !v) { console.error('bump-version: CACHE_NAME or APP_VERSION not found in sw.js'); process.exit(1); }
let [maj, min, pat] = v.slice(1).map(Number);
if (kind === 'major') { maj++; min = 0; pat = 0; }
if (kind === 'minor') { min++; pat = 0; }
if (kind === 'patch') pat++;
const build = Number(b[1]) + 1, version = `${maj}.${min}.${pat}`;
sw = sw.replace(/CACHE_NAME\s*=\s*'kriolu-v\d+'/, `CACHE_NAME = 'kriolu-v${build}'`).replace(/APP_VERSION\s*=\s*'[^']*'/, `APP_VERSION = '${version}'`);
fs.writeFileSync('sw.js', sw);
console.log(`bump-version: ${v.slice(1).join('.')} (build ${b[1]}) -> ${version} (build ${build})`);
execFileSync(process.execPath, ['stamp-build.js'], { stdio: 'inherit' });
