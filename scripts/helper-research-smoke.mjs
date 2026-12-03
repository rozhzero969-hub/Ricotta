// Ricotta Assistant on the Mac going through an invoice research (helper/rico-helper.mjs research): he opens Ricotta
// Restaurant and signs in BEFORE any read (started just for this, his browser is still blank), tries once
// more when the sign-in isn't ready yet, reports each receipt and what he found, and says done. Runs the
// helper's own code (cut out of the file) against a pretend Ricotta Restaurant and server.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { researchChunks, researchDay, researchLines, researchSummary, verifiedResearchRow } from '../helper/research-view.mjs';

const src = fs.readFileSync(new URL('../helper/rico-helper.mjs', import.meta.url), 'utf8');
const start = src.indexOf('async function research(job) {'), end = src.indexOf('/* ---------- Main loop ---------- */');
assert.ok(start > 0 && end > start, 'research code found');
const code = src.slice(start, end);

function world({ tokenReadyAfterOpen = true, failFirstOpen = false, wrongDate = false, brokenLines = false, partialLines = false, brokenSave = false, stopBeforeRead = false } = {}) {
  const calls = [], posts = [];
  let opened = 0, signedIn = false;
  const ctx = {
    RR: 'https://pos.example.test',
    researchChunks, researchDay, researchLines, researchSummary, verifiedResearchRow,
    paintResearchReceipt: async (_page, _origin, info) => calls.push(['preview', info]),
    setResearchDate: async (_page, _origin, date) => { calls.push(['dates', date]); return false; },
    openResearchReceipt: async (_page, _origin, row) => { calls.push(['native receipt', row.id]); return null; },
    log: (...a) => calls.push(['log', a.join(' ')]), sleep: async () => {}, exact: (s) => new RegExp(s), Stop: class Stop extends Error {},
    rrTok: null,
    go: async (path) => { calls.push(['go', path]); opened++; if (failFirstOpen && opened === 1) throw new Error('page timeout'); signedIn = tokenReadyAfterOpen; },
    rrToken: async () => { calls.push(['token']); if (!signedIn) throw new Error("could not read Ricotta Assistant's sign-in to Ricotta Restaurant"); return 'tok'; },
    rrGet: async (p) => {
      calls.push(['get', p]);
      if (!signedIn) throw new Error("could not read Ricotta Assistant's sign-in to Ricotta Restaurant");
      if (p.includes('/summary')){
        if (p.includes('2026-10-')) return { rows: [{ id:'b', entry_date:'2026-10-27', invoice_number:'9017002', supplier_name:'River Bakery', line_count:1 }] };
        return { rows: [{ id:'a', entry_date:wrongDate ? '2026-10-02' : '2026-11-02', invoice_number:'9017001', supplier_name:'River Bakery', line_count:2 }] };
      }
      if (brokenLines) throw new Error('invoice lines request failed');
      if (partialLines) return [];
      return p.includes('/a/') ? [{ item_name: 'Lemon Pastry - شیرینی لیمۆ', quantity: 3, unit_label:'kg' }, { item_name: 'Brownies', quantity: 5 }] : [{ item_name: 'Lemon Pastry - شیرینی لیمۆ', quantity: 8, unit_label:'kg' }];
    },
    api: async (p, o) => {
      posts.push([p, o?.body]);
      if (p === 'helper/invoices/save') return { saved:brokenSave ? 0 : 1 };
      if (stopBeforeRead && p.endsWith('/progress')) return { stop:true };
      return {};
    },
    page: {
      keyboard: { press: async () => {} },
      getByRole: () => ({ first() { return this; }, waitFor: async () => {}, count: async () => 1, click: async () => {} }),
      locator: () => ({ filter: () => ({ first: () => ({ count: async () => 1, scrollIntoViewIfNeeded: async () => {}, click: async () => {} }) }) }),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis.research = research;', ctx);
  return { ctx, calls, posts };
}
const job = { id: 'j1', items: ['lemon'], from:'2026-10-27', to:'2026-11-02', plan: [{ id: 'a', date: '2026-11-02', invoice: '9017001', supplier: 'River Bakery' }, { id: 'b', date: '2026-10-27', invoice: '9017002', supplier: 'River Bakery' }] };

// 1. Normal: the page (and sign-in) before the first read; both receipts; the found amounts; done ok.
let w = world();
await w.ctx.research(job);
const firstGo = w.calls.findIndex((c) => c[0] === 'go'), firstGet = w.calls.findIndex((c) => c[0] === 'get');
assert.ok(firstGo >= 0 && firstGo < firstGet, 'opens Ricotta Restaurant before reading anything');
const done = w.posts.find((p) => p[0] === 'helper/research/j1/done');
assert.deepEqual(done[1].ok, true);
const progress = w.posts.filter((p) => p[0] === 'helper/research/j1/progress').map((p) => p[1]);
assert.equal(progress.at(-1).checked, 2);
assert.deepEqual(progress.filter((p) => p.found).map((p) => p.found['Lemon Pastry - شیرینی لیمۆ']), [3, 8], 'what he found on each receipt');
assert.equal(w.posts.filter((p) => p[0] === 'helper/invoices/save').length, 2, 'each receipt saved again');
assert.deepEqual(progress.map(p=>p.current.date), ['2026-11-02','2026-11-02','2026-10-27','2026-10-27'], 'progress always includes the precise receipt date');
assert.deepEqual(w.calls.filter(c=>c[0]==='get' && c[1].includes('/summary')).map(([,path])=>path.match(/date_from=([^&]+)&date_to=([^&]+)/).slice(1)),
  [['2026-11-01','2026-11-02'],['2026-10-27','2026-10-31']], 'requested range is clamped and read exactly in each month');
const previews=w.calls.filter(([event, p])=>event==='preview' && p?.lines).map(([,p])=>p);
assert.equal(previews.length,2,'one verified visible step per receipt regardless of the native picker');
assert.equal(previews[0].native,false);
assert.equal(previews[0].lines[0].unit,'kg');
assert.equal(previews[1].lines[0].qty,8);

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

for (const problem of ['wrongDate','brokenLines','partialLines','brokenSave']){
  const issue = world({[problem]:true});
  await issue.ctx.research(job);
  assert.equal(issue.posts.find(p=>p[0].endsWith('/done'))[1].ok,false,problem+' is not treated as a successful check');
  assert.ok(!issue.posts.some(([,body])=>body.checked>0),problem+' never moves the checked count');
  if(problem!=='brokenSave') assert.ok(!issue.posts.some(([p])=>p==='helper/invoices/save'),problem+' never overwrites cached receipt contents');
}
const cancelled = world({stopBeforeRead:true});
await cancelled.ctx.research(job);
assert.ok(!cancelled.calls.some(([event])=>event==='get'),'stop acknowledgement precedes the first receipt read');
assert.throws(()=>researchChunks([{date:'2026-02-30',id:'x',invoice:'12',supplier:'test'}],{}), /outside/);
console.log('Exact-date helper research PASS: multi-month range, dated progress, authenticated line validation, fallback preview, and cancellation.');
