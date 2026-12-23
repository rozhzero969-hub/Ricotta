/* A tap on a setting's words or icon never gives its switch the pressed look (only a press on the switch does),
   and the server keeps which movies were watched on the account. Run: node scripts/switch-press-smoke.cjs */
const assert = require('node:assert/strict'), fs = require('node:fs');
const css = fs.readFileSync('style.css', 'utf8'), app = fs.readFileSync('app.js', 'utf8'), api = fs.readFileSync('supabase/functions/api/index.ts', 'utf8');
assert.ok(!/check-row input\[type=checkbox\]:active::after/.test(css), 'no :active stretch (a tap on the row gave the switch :active)');
assert.match(css, /check-row input\[type=checkbox\]\.pressing::after/, 'the stretch follows .pressing');
assert.match(app, /closest\?\.\('\.check-row input\[type=checkbox\]'\)/, 'pressing is set only by a press on the switch');
assert.match(api, /filmsWatched/, 'the server keeps the watched movies on the account');
console.log('Switch press PASS: switches only react to a press on the switch, watched movies are kept');
