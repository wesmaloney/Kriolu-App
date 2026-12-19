// Copies the app's version and build number from sw.js into index.html, so there is ONE place to change them
// (APP_VERSION and CACHE_NAME in sw.js; node bump-version.js does it). Runs on every Netlify build (see netlify.toml)
// and can be run by hand: node stamp-build.js
const fs = require('fs');
const sw = fs.readFileSync('sw.js', 'utf8');
const b = sw.match(/CACHE_NAME\s*=\s*'kriolu-(v\d+)'/);
if (!b) { console.error('stamp-build: no CACHE_NAME found in sw.js'); process.exit(1); }
const v = sw.match(/APP_VERSION\s*=\s*'([^']*)'/);
if (!v || !/^\d+\.\d+\.\d+$/.test(v[1])) { console.error('stamp-build: APP_VERSION in sw.js must look like 1.2.3'); process.exit(1); }
let html = fs.readFileSync('index.html', 'utf8');
const fields = [[/const APP_BUILD = '[^']*';/, `const APP_BUILD = '${b[1]}';`, 'APP_BUILD'], [/const APP_VERSION = '[^']*';/, `const APP_VERSION = '${v[1]}';`, 'APP_VERSION']];
let next = html;
for (const [re, line, name] of fields) {
  if (!re.test(next)) { console.error('stamp-build: no ' + name + ' found in index.html'); process.exit(1); }
  next = next.replace(re, line);
}
const label = v[1] + ' (build ' + b[1].slice(1) + ')';
if (next !== html) { fs.writeFileSync('index.html', next); console.log('stamp-build: index.html is now ' + label); }
else console.log('stamp-build: already ' + label);
