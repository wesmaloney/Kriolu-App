// Copies the website's files into android-app/www, which Capacitor packs into the app.
// Only what the page loads: the server functions, tools and SQL files stay out.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const out = path.resolve(__dirname, '..', 'www');
const files = ['index.html', 'manifest.json', 'music.png', 'wotd_card.png', 'icon-64.png', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const dirs = ['data', 'img'];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of files) {
  const from = path.join(root, f);
  if (!fs.existsSync(from)) throw new Error('Missing ' + f);
  fs.copyFileSync(from, path.join(out, f));
}
for (const d of dirs) {
  const from = path.join(root, d);
  if (!fs.existsSync(from)) throw new Error('Missing ' + d + '/');
  fs.cpSync(from, path.join(out, d), { recursive: true });
}
const n = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((a, e) => a + (e.isDirectory() ? n(path.join(dir, e.name)) : 1), 0);
console.log('prepare-www: ' + n(out) + ' files in android-app/www');
