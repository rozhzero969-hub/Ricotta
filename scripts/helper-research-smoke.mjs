// Rico on the Mac going through an invoice research (helper/rico-helper.mjs research): he opens Ricotta
// Restaurant and signs in BEFORE any read (started just for this, his browser is still blank), tries once
// more when the sign-in isn't ready yet, reports each receipt and what he found, and says done. Runs the
// helper's own code (cut out of the file) against a pretend Ricotta Restaurant and server.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../helper/rico-helper.mjs', import.meta.url), 'utf8');
const start = src.indexOf('async function research(job) {'), end = src.indexOf('/* ---------- Main loop ---------- */');
assert.ok(start > 0 && end > start, 'research code found');
const code = src.slice(start, end);

function world({ tokenReadyAfterOpen = true, failFirstOpen = false } = {}) {
  const calls = [], posts = [];
  let opened = 0, signedIn = false;
  const ctx = {
    log: (...a) => calls.push(['log', a.join(' ')]), sleep: async () => {}, exact: (s) => new RegExp(s), Stop: class Stop extends Error {},
    rrTok: null,
    go: async (path) => { calls.push(['go', path]); opened++; if (failFirstOpen && opened === 1) throw new Error('page timeout'); signedIn = tokenReadyAfterOpen; },
    rrToken: async () => { calls.push(['token']); if (!signedIn) throw new Error("could not read Rico's sign-in to Ricotta Restaurant"); return 'tok'; },
    rrGet: async (p) => {
      calls.push(['get', p]);
      if (!signedIn) throw new Error("could not read Rico's sign-in to Ricotta Restaurant");
      if (p.includes('/summary')) return { rows: [{ id: 'a' }, { id: 'b' }] };
      return p.includes('/a/') ? [{ item_name: 'Sebastian Cake - کێکی سیباستیان', quantity: 3 }, { item_name: 'Brownies', quantity: 5 }] : [{ item_name: 'Sebastian Cake - کێکی سیباستیان', quantity: 8 }];
    },
    api: async (p, o) => { posts.push([p, o?.body]); return {}; },
    page: {
      keyboard: { press: async () => {} },
      getByRole: () => ({ first: () => ({ waitFor: async () => {}, count: async () => 1, click: async () => {} }) }),
      locator: () => ({ filter: () => ({ first: () => ({ count: async () => 1, scrollIntoViewIfNeeded: async () => {}, click: async () => {} }) }) }),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis.research = research;', ctx);
  return { ctx, calls, posts };
}
const job = { id: 'j1', items: ['sebastian'], plan: [{ id: 'a', date: '2026-11-02', invoice: '67544', supplier: 'Corner Cake' }, { id: 'b', date: '2026-11-07', invoice: '68610', supplier: 'Corner Cake' }] };

// 1. Normal: the page (and sign-in) before the first read; both receipts; the found amounts; done ok.
let w = world();
await w.ctx.research(job);
const firstGo = w.calls.findIndex((c) => c[0] === 'go'), firstGet = w.calls.findIndex((c) => c[0] === 'get');
assert.ok(firstGo >= 0 && firstGo < firstGet, 'opens Ricotta Restaurant before reading anything');
const done = w.posts.find((p) => p[0] === 'helper/research/j1/done');
assert.deepEqual(done[1].ok, true);
const progress = w.posts.filter((p) => p[0] === 'helper/research/j1/progress').map((p) => p[1]);
assert.equal(progress.at(-1).checked, 2);
assert.deepEqual(progress.filter((p) => p.found).map((p) => p.found['Sebastian Cake - کێکی سیباستیان']), [3, 8], 'what he found on each receipt');
assert.equal(w.posts.filter((p) => p[0] === 'helper/invoices/save').length, 2, 'each receipt saved again');

// 2. The site wasn't ready the first time: one more try, then it works.
w = world({ failFirstOpen: true });
await w.ctx.research(job);
assert.equal(w.calls.filter((c) => c[0] === 'go').length, 2);
assert.equal(w.posts.find((p) => p[0] === 'helper/research/j1/done')[1].ok, true, 'the second try finishes the job');

// 3. Never signed in: tries twice, then says why (the card shows the server's answer).
w = world({ tokenReadyAfterOpen: false });
await w.ctx.research(job);
const failed = w.posts.find((p) => p[0] === 'helper/research/j1/done')[1];
assert.equal(failed.ok, false); assert.match(failed.error, /sign-in/);
assert.equal(w.calls.filter((c) => c[0] === 'go').length, 2, 'only one more try');

console.log('Helper research PASS: opens Ricotta Restaurant and signs in before reading, one more try when it was not ready, every receipt read and saved, found amounts reported, a clear reason when it can not');
