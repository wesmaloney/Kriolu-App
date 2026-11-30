// Extracts the Kriolu words from the English to Kriolu dictionary PDF into tools/dictionary-words.json:
//   pdftotext English-Kriolu_Dictionary.pdf dict.txt && node tools/extract-dictionary-words.js dict.txt
// Only single Kriolu words are kept (never the English or the meanings). They are used as a hidden list of words the
// speech recognizer should listen for (netlify/functions/stt-lexicon.mjs); they are not shown in the app.
const fs = require('fs'), path = require('path');
const raw = fs.readFileSync(process.argv[2], 'utf8').split('\n');
const POS = /^(.{1,45}?)\s+(?:\[[^\]]*\]\s*)?((?:n|v|adj|adv|pr|p|con|ia|d|int|prep|conj)\.)\s+(.*)$/;
const entries = []; let cur = null;
raw.forEach(l => { l = l.trim(); if (!l || /^English to Kriolu|^English\s+\[|^Hosted for free|^\d+$/.test(l) || (/Sanpajudu|Badiu\s*$/.test(l) && l.length < 60)) return;
  const m = l.match(POS); if (m && /^[A-Z]/.test(l)) { cur = { rest: m[3] }; entries.push(cur); } else if (cur) cur.rest += ' ' + l; });
const strip = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');     // the dictionary marks stress with accents; ALUPEC mostly does not
const words = new Set();
entries.forEach(e => e.rest.replace(/\([^)]*\)/g, ' ').replace(/\b(n|v|adj|adv|pr|p|con|ia|d|int)\./g, ';').replace(/\[[^\]]*\]/g, ' ')
  .split(/[;/,]/).map(x => x.replace(/~/g, '').trim())
  .filter(x => /^[\p{L}][\p{L}'’\-]*$/u.test(x) && x.length >= 3).forEach(x => words.add(strip(x))));
fs.writeFileSync(path.join(__dirname, 'dictionary-words.json'), JSON.stringify([...words].sort(), null, 0));
console.log(entries.length + ' entries, ' + words.size + ' single words');
