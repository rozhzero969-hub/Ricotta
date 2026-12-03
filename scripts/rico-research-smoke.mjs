// Ricotta Assistant's invoice research (supabase/functions/api/rico-research.ts): the days asked for, supplier and item
// matching in any spelling, every receipt with its lines and totals, Ricotta Assistant on the Mac only for Rozh (started
// for it when off, stopped again after), progress and the final answer, a stuck Mac never hides the answer.
// Runs the real code on a small in-memory database.
import assert from 'node:assert/strict';
import '../supabase/functions/_shared/search.js';
import '../supabase/functions/_shared/transfers.js';
import '../supabase/functions/_shared/recipe-cost.js';
import { rangeOf, researchResult, macPlan, invoiceResearch, researchHelperRoute, researchRoute, claimResearch, receiptRequestContext, needsReceiptResearch } from '../supabase/functions/api/rico-research.ts';
import { runRrTool } from '../supabase/functions/api/rico-tools.ts';
import { erbilDay } from '../supabase/functions/api/rr-reader.ts';

globalThis.Deno ??= { env: { get: () => undefined } };
function fakeDb(tables) {
  const from = (name) => {
    const list = tables[name] ??= [];
    let op = 'select', patch = null, order = null, lim = null, single = false;
    const f = [];
    const rows = () => list.filter((r) => f.every((x) => x(r)));
    const run = () => {
      if (op === 'insert') { const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...patch }; list.push(row); return { data: single ? { id: row.id } : [row], error: null }; }
      if (op === 'update') { const hit = rows(); hit.forEach((r) => Object.assign(r, patch)); return { data: hit.map((r) => ({ id: r.id })), error: null }; }
      if (op === 'upsert') { const at = list.findIndex((r) => r.id === patch.id); if (at >= 0) Object.assign(list[at], patch); else list.push({ ...patch }); return { data: null, error: null }; }
      if (op === 'delete') { const keep = list.filter((r) => !f.every((x) => x(r))); list.length = 0; list.push(...keep); return { data: null, error: null }; }
      let out = rows().map((r) => structuredClone(r));
      if (order) out.sort((a, b) => String(a[order]).localeCompare(String(b[order])));
      if (lim) out = out.slice(0, lim);
      return { data: out, error: null };
    };
    const q = {
      select() { return q; }, insert(p) { op = 'insert'; patch = p; return q; }, update(p) { op = 'update'; patch = p; return q; },
      upsert(p) { op = 'upsert'; patch = p; return q; }, delete() { op = 'delete'; return q; },
      eq(k, v) { f.push((r) => r[k] === v); return q; }, in(k, v) { f.push((r) => v.includes(r[k])); return q; },
      gte(k, v) { f.push((r) => String(r[k]) >= v); return q; }, lte(k, v) { f.push((r) => String(r[k]) <= v); return q; }, lt(k, v) { f.push((r) => String(r[k]) < v); return q; },
      order(k) { order = k; return q; }, limit(n) { lim = n; return q; },
      single() { single = true; const r = run(); return Promise.resolve({ data: Array.isArray(r.data) ? r.data[0] : r.data, error: null }); },
      maybeSingle() { const r = run(); return Promise.resolve({ data: r.data?.[0] ?? null, error: null }); },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); },
    };
    return q;
  };
  return { from, tables, rpc: async () => ({ data: null, error: null }) };
}
const inv = (id, day, supplier, no, total, lines, extra = {}) => ({ id, entry_date: day, invoice_number: no, supplier_name: supplier, currency: 'IQD', rate: null, total, delivery_fee: 0, paid: true, lines, read_at: '2026-12-01T00:00:00Z', ...extra });
const L = (item, qty, cost, unit = 'piece') => ({ item, qty, unit, unit_cost: cost, line_total: qty * cost });
const invoices = [
  inv('a', '2026-11-03', 'Corner Cake', '1042', 540000, [L('Sebastian Cheese Cake', 12, 30000), L('Brownies', 10, 18000)]),
  inv('b', '2026-11-17', 'Corner Cake', '1077', 450000, [L('Sebastian Cheese Cake', 15, 30000)]),
  inv('c', '2026-11-20', 'Corner Cake', '1081', 90000, [L('Brownies', 5, 18000)]),
  inv('d', '2026-11-05', 'Magical Dessert Company', '77', 300000, [L('ئایسکرێمی ڤانیلا', 10, 30000)]),
  inv('e', '2026-10-30', 'Corner Cake', '1001', 60000, [L('Sebastian Cheese Cake', 2, 30000)]),
];

// 1. The days.
assert.deepEqual(rangeOf({ month: '2026-11' }, '2026-12-02'), { from: '2026-11-01', to: '2026-11-30', months: ['2026-11'] });
assert.deepEqual(rangeOf({ day: '2026-11-17' }, '2026-12-02'), { from: '2026-11-17', to: '2026-11-17', months: ['2026-11'] });
assert.deepEqual(rangeOf({ date_from: '2026-10-25', date_to: '2026-11-05' }, '2026-12-02').months, ['2026-10', '2026-11']);
assert.deepEqual(rangeOf({}, '2026-12-02'), { from: '2026-12-01', to: '2026-12-02', months: ['2026-12'] }, 'this month by default');
assert.equal(rangeOf({ date_from: '2026-12-01', date_to: '2027-01-30' }, '2026-12-02').to, '2026-12-02', 'never past today');

// Explicit calendar inputs and the last receipt follow-up survive contradictory model arguments.
assert.throws(()=>rangeOf({day:'2026-02-30'},'2026-12-02'),/invalid_date/);
assert.throws(()=>rangeOf({month:'2026-13'},'2026-12-02'),/invalid_date/);
assert.throws(()=>rangeOf({day:'2027-01-05'},'2026-12-02'),/future_period/);
assert.throws(()=>rangeOf({date_from:'2025-11-17',date_to:'2026-11-17'},'2026-12-02'),/range_too_wide/);
assert.equal(rangeOf({date_from:'2025-12-17',date_to:'2026-11-20'},'2026-12-02').from,'2025-12-17','exact first day is not widened even across 12 months');
assert.equal(rangeOf({year:'2025'},'2026-12-02').months.length,12);
const verifyPeriod=(latest,a={month:'2026-12'})=>rangeOf(receiptRequestContext({latestReceiptRequest:latest},a,'2026-12-02').dates,'2026-12-02');
assert.deepEqual(verifyPeriod('Invoices on ١٧/١١/٢٠٢٥'),{from:'2025-11-17',to:'2025-11-17',months:['2025-11']});
assert.deepEqual(verifyPeriod('Receipts on 17 November 2025'),{from:'2025-11-17',to:'2025-11-17',months:['2025-11']});
assert.deepEqual(verifyPeriod('Receipts on November 17, 2025'),{from:'2025-11-17',to:'2025-11-17',months:['2025-11']});
assert.equal(verifyPeriod('Receipts on November 17').from,'2026-11-17');
assert.deepEqual(verifyPeriod('Invoices from November 2025 through January 2026').months,['2025-11','2025-12','2026-01']);
assert.equal(verifyPeriod('How many invoices in 2025?').months[0],'2025-01');
assert.equal(verifyPeriod('فواتير تشرين الثاني ٢٠٢٥').from,'2025-11-01');
assert.equal(verifyPeriod('last month from Corner Cake').from,'2026-11-01');
assert.equal(needsReceiptResearch("check Corner Cake's November receipts"), true);
assert.equal(needsReceiptResearch("open Ricotta Restaurant and check how many kilos of Test Crumble we bought last month"),true);
assert.equal(needsReceiptResearch("give me an Excel summary of November invoices"),false);

// 2. Her example: November, Corner Cake, Sebastian cheesecakes on each receipt (typo in the supplier).
const res = researchResult(invoices, { suppliers: ['corner cak'], items: ['sebastian'], from: '2026-11-01', to: '2026-11-30' });
assert.deepEqual(res.receipts.map((r) => r.invoice), ['1042', '1077'], 'only receipts with the item, oldest first, October left out');
assert.deepEqual(res.receipts[0].lines, [{ item: 'Sebastian Cheese Cake', qty: 12, unit: 'piece', unit_cost: 30000, line_total: 360000 }]);
assert.equal(res.receipts[0].total, 540000, 'the whole receipt total stays');
assert.deepEqual(res.items[0], { item: 'Sebastian Cheese Cake', unit: 'piece', currency: 'IQD', qty: 27, spent: 810000, receipts: 2, low: 30000, high: 30000 });
assert.deepEqual(res.totals, { receipts: 2, IQD: 990000, USD: 0 });
// All of a supplier's receipts (no items): every line.
assert.equal(researchResult(invoices, { suppliers: ['Corner Cake'], items: [], from: '2026-11-01', to: '2026-11-30' }).receipts.length, 3);
// Several suppliers, Kurdish item names.
const two = researchResult(invoices, { suppliers: ['Corner Cake', 'magical dessert'], items: ['ڤانیلا'], from: '2026-11-01', to: '2026-11-30' });
assert.deepEqual(two.receipts.map((r) => r.supplier), ['Magical Dessert Company']);
// One invoice number.
assert.equal(researchResult(invoices, { suppliers: [], items: [], invoices: ['#1081'], from: '2026-11-01', to: '2026-11-30' }).receipts[0].id, 'c');

// 3. The Mac: only for Rozh; on and signed in -> go; off but the launcher is on -> start it.
const fresh = new Date().toISOString();
assert.deepEqual(macPlan({ last_seen: fresh, signed_in: true, launcher_seen: fresh }, 'yunis'), { can: false, start: false }, 'never on someone else\'s request');
assert.deepEqual(macPlan({ last_seen: fresh, signed_in: true, launcher_seen: fresh }, 'rozha'), { can: true, start: false });
assert.deepEqual(macPlan({ last_seen: null, launcher_seen: fresh }, 'rozha'), { can: true, start: true });
assert.deepEqual(macPlan({ last_seen: null, launcher_seen: null }, 'rozha'), { can: false, start: false });
assert.deepEqual(macPlan({ last_seen: fresh, signed_in: true, launcher_seen: fresh, stopped: true }, 'rozha'), { can: false, start: false }, 'Stop Ricotta Assistant is respected');

// 4. The tool with the Mac off and no launcher: answered at once from the server, a card with the totals.
const read = async () => ({});
let db = fakeDb({ app_rr_invoices: structuredClone(invoices), app_rr_helper: [{ id: true }], app_rico_research: [] });
let events = [];
const w = (account) => ({ account, can: { receipts: true, transfers: true } });
let out = await invoiceResearch(db, w('rozha'), { suppliers: ['Corner Cake'], items: ['Sebastian'], month: '2026-11' }, (e) => events.push(e), { read });
assert.equal(out.receipts, 2); assert.equal(out.total_IQD, 990000);
assert.equal(out.each_receipt[1].lines[0].qty, 15, 'Ricotta Assistant reads each receipt\'s amount');
assert.equal(events[0].proposal.kind, 'invoice_research'); assert.equal(events[0].proposal.live, false);
assert.equal(db.tables.app_rico_research[0].status, 'done');
assert.equal((await invoiceResearch(db, { account: 'ahmad', can: { recipes: true } }, {}, () => {}, { read })).error, 'no_access');
const none = await invoiceResearch(db, w('rozha'), { suppliers: ['Nobody'], month: '2026-11' }, () => {}, { read });
assert.equal(none.error,'names_not_matched'); assert.equal(none.receipts,undefined); assert.match(none.note, /never guess/);
const noReceipts = await invoiceResearch(db, w('rozha'), {day:'2026-11-28'}, () => {}, {read});
assert.equal(noReceipts.receipts,0,'a verified empty day can still report zero receipts');
const unavailable = await invoiceResearch(db, w('rozha'), {date_from:'2026-09-25',date_to:'2026-11-05'}, () => {}, {read:async()=>({error:'timeout'})});
assert.equal(unavailable.error,'period_unavailable');
assert.deepEqual(unavailable.months_unavailable,['2026-09']);
assert.equal(unavailable.total_IQD,undefined,'no complete total from a partial period');
const incompleteDb = fakeDb({app_rr_invoices:[inv('fixture-unreadable','2026-11-06','Corner Cake','demo',100,[L('Brownies',1,10)],{line_count:2})]});
const incomplete = await invoiceResearch(incompleteDb,w('rozha'),{month:'2026-11',items:['Brownies']},()=>{},{read});
assert.equal(incomplete.error,'period_incomplete');
assert.equal(incomplete.receipts,undefined,'no false zero from unreadable invoice lines');

const sourceAsk = 'open Ricotta Restaurant and check how many kilos of pistachio crumble did we buy last month from Daramani Kaviano';
const followAsk = 'so how many from daramani kaviano only';
const scoped = receiptRequestContext({account:'rozha',latestReceiptRequest:followAsk,previousReceiptRequest:sourceAsk},{month:'2026-12',items:['crumble']},'2026-12-02');
assert.equal(scoped.item,'pistachio crumble');
assert.equal(scoped.supplier,'daramani kaviano');
assert.equal(rangeOf(scoped.dates,'2026-12-02').from,'2026-11-01');
const ownerFixture = [
  inv('fake-a','2026-11-04','دارەمەنی کاڤیانۆ','fake-A',100,[L('Pistachio Crumble - شیرینی فستق',1.5,100,'کیلۆ'),L('Walnut Crumble',22,100,'kg')]),
  inv('fake-b','2026-11-12','دارەمەنی کاڤیانۆ','fake-B',100,[L('Pistachio Crumble - شیرینی فستق',1750,100,'g'),L('Pistachio Crumble - شیرینی فستق',2,100,'box')]),
  inv('fake-c','2026-11-12','Another Supplier','fake-C',100,[L('Pistachio Crumble - شیرینی فستق',99,100,'kg')]),
  inv('fake-d','2026-10-12','دارەمەنی کاڤیانۆ','fake-D',100,[L('Pistachio Crumble - شیرینی فستق',97,100,'kg')]),
  inv('fake-e','2026-11-13','دارەمەنی کاڤیانۆ','fake-E',100,[L('Pistachio Crumble Extra',98,100,'kg')]),
];
const side = fakeDb({app_rr_invoices:ownerFixture,app_rr_helper:[{id:true}]});
for (const turn of [sourceAsk.replace('last month','November 2026'),followAsk]) {
  const seen = await invoiceResearch(side,{...w('rozha'),latestReceiptRequest:turn,previousReceiptRequest:sourceAsk.replace('last month','November 2026')},
    {month:'2026-12',items:['crumble'],suppliers:['Another Supplier']},()=>{},{read});
  assert.equal(seen.from,'2026-11-01');
  assert.deepEqual(seen.weight_by_item_kg,[{item:'Pistachio Crumble - شیرینی فستق',kg:3.25}]);
  assert.deepEqual(seen.items_with_other_units,['Pistachio Crumble - شیرینی فستق']);
  assert.deepEqual(seen.each_receipt.map(r=>r.id ?? r.invoice),['fake-A','fake-B']);
}
const wrongName = await invoiceResearch(side,w('rozha'),{month:'2026-11',suppliers:['Daramani Faviano'],items:['pistachio crumble']},()=>{},{read});
assert.equal(wrongName.error,'names_not_matched','different cross-script consonants cannot be guessed');
const ambiguous = researchResult([...ownerFixture, inv('fake-collision','2026-11-17','دارامەنی کاڤیانۆ','fake-other',100,
  [L('Pistachio Crumble - شیرینی فستق',8,100,'kg')])],
  {from:'2026-11-01',to:'2026-11-30',suppliers:['Daramani Kaviano'],items:['pistachio crumble']});
assert.deepEqual(ambiguous.suppliers_unmatched,['Daramani Kaviano'],'two native names with the same transliteration remain unverified');
assert.equal(ambiguous.receipts.length,0);
const otherSupplier = await invoiceResearch(side,w('rozha'),{month:'2026-11',suppliers:['Another Supplier'],items:['pistachio crumble']},()=>{},{read});
assert.deepEqual(otherSupplier.each_receipt.map(r=>r.invoice),['fake-C']);

// 5. The Mac off but the launcher on: Ricotta Assistant is started for it, takes the job, reports, and is stopped after.
db = fakeDb({ app_rr_invoices: structuredClone(invoices), app_rr_helper: [{ id: true, launcher_seen: fresh }], app_rr_receipts: [], app_rr_transfers: [], app_rico_research: [] });
events = [];
const asked = invoiceResearch(db, w('rozha'), { suppliers: ['Corner Cake'], items: ['Sebastian'], month: '2026-11' }, (e) => events.push(e), { read, wait: 4000 });
await new Promise((r) => setTimeout(r, 50));
assert.equal(db.tables.app_rr_helper[0].command, 'real', 'Ricotta Assistant on the Mac is started');
const job = await claimResearch(db);
assert.equal(job.plan.length, 2); assert.deepEqual(job.items, ['Sebastian']);
assert.deepEqual([job.from,job.to,job.months], ['2026-11-01','2026-11-30',['2026-11']]);
assert.equal(job.plan[0].date,'2026-11-03');
assert.equal(await claimResearch(db), null, 'taken once');
{ // An old research the Mac never took never blocks a newer one (it used to sit first in line for good).
  const old = new Date(Date.now() - 10 * 60_000).toISOString(), recent = new Date().toISOString();
  const q = fakeDb({ app_rico_research: [
    { id: 'old-1', status: 'queued', plan: [{ id: 'x' }], query: { items: [] }, created_at: old, updated_at: old },
    { id: 'new-1', status: 'queued', plan: [{ id: 'y' }], query: { items: ['Brownies'] }, created_at: recent, updated_at: recent },
  ] });
  const got = await claimResearch(q);
  assert.equal(got?.id, 'new-1', 'the newer research is taken past the stale one');
  assert.deepEqual(got.items, ['Brownies']);
  assert.equal(q.tables.app_rico_research[0].status, 'failed', 'the stale one is closed, its server answer stands');
  assert.equal(q.tables.app_rico_research[1].status, 'running');
  assert.equal(await claimResearch(q), null, 'nothing else waiting');
}
const ctx = { db, json: (v, s = 200) => ({ status: s, body: v, ok: s < 300 }), fail: (c, s = 400) => ({ status: s, body: { error: c }, ok: false }) };
await researchHelperRoute(ctx, 'POST', `helper/research/${job.id}/progress`, { checked: 1, current: { supplier: 'Corner Cake', invoice: '1042', date:'2026-11-03' }, found: { 'Sebastian Cheese Cake': 12 } });
let seen = await researchRoute(ctx, 'GET', `rico-research/${job.id}`, 'rozha');
assert.equal(seen.body.status, 'running'); assert.equal(seen.body.progress.checked, 1); assert.equal(seen.body.progress.found['Sebastian Cheese Cake'], 12);
assert.equal(seen.body.progress.current.date,'2026-11-03');
assert.equal((await researchRoute(ctx, 'GET', `rico-research/${job.id}`, 'yunis')).status, 404, 'only its owner or Rozh');
await researchHelperRoute(ctx, 'POST', `helper/research/${job.id}/progress`, { checked: 2, found: { 'Sebastian Cheese Cake': 15 }, supplier_done: 'Corner Cake' });
const fin = await researchHelperRoute(ctx, 'POST', `helper/research/${job.id}/done`, { ok: true });
assert.equal(fin.body.stopped, true, 'started for this, stopped after');
assert.equal(db.tables.app_rr_helper[0].command, 'stop');
out = await asked;
assert.equal(out.mac, 'checked_on_mac'); assert.equal(out.receipts, 2);
seen = await researchRoute(ctx, 'GET', `rico-research/${job.id}`, 'rozha');
assert.equal(seen.body.status, 'done'); assert.equal(seen.body.progress.found['Sebastian Cheese Cake'], 27); assert.deepEqual(seen.body.progress.suppliers_done, ['Corner Cake']);
// A progress after the end is told to stop.
assert.equal((await researchHelperRoute(ctx, 'POST', `helper/research/${job.id}/progress`, { checked: 2 })).body.stop, true);

// 5b. By default Ricotta Assistant answers at once while the Mac works (no waiting in the chat).
db.tables.app_rr_helper[0] = { id: true, last_seen: fresh, signed_in: true, launcher_seen: fresh };
const t0 = Date.now(); const quick = await invoiceResearch(db, w('rozha'), { suppliers: ['Corner Cake'], month: '2026-11' }, () => {}, { read });
assert.ok(Date.now() - t0 < 2000, 'answers at once'); assert.equal(quick.mac, 'checking');
db.tables.app_rico_research.at(-1).status = 'cancelled';
// A refused start is never taken as started.
const refused = fakeDb({ app_rr_invoices: structuredClone(invoices), app_rr_helper: [{ id: true, launcher_seen: fresh }], app_rico_research: [] });
const upd = refused.from; refused.from = (t) => { const q = upd(t); if (t === 'app_rr_helper') { const u = q.update; q.update = (p) => { u(p); return { eq: () => Promise.resolve({ error: { message: 'check constraint' } }) }; }; } return q; };
const r2 = await invoiceResearch(refused, w('rozha'), { suppliers: ['Corner Cake'], month: '2026-11' }, () => {}, { read });
assert.equal(refused.tables.app_rico_research[0].status, 'done', 'a refused start: the server answer stands');
assert.equal(r2.total_IQD, 1080000);

// 6. Stop from the card, and a Mac that never answers: the server's answer stands.
db.tables.app_rr_helper[0] = { id: true, last_seen: fresh, signed_in: true, launcher_seen: fresh };
const slow = await invoiceResearch(db, w('rozha'), { suppliers: ['Corner Cake'], month: '2026-11' }, () => {}, { read, wait: 30 });
assert.equal(slow.mac, 'checking'); assert.equal(slow.receipts_to_check, 3);
assert.equal(slow.total_IQD, undefined, 'no numbers before Ricotta Assistant on the Mac has checked them');
assert.match(slow.note, /Do NOT give any numbers/);
const last = db.tables.app_rico_research.at(-1);
const stopped = await researchRoute(ctx, 'POST', `rico-research/${last.id}/stop`, 'rozha');
assert.equal(stopped.body.status, 'cancelled');
last.status = 'queued'; last.updated_at = new Date(Date.now() - 10 * 60_000).toISOString();
assert.equal((await researchRoute(ctx, 'GET', `rico-research/${last.id}`, 'rozha')).body.status, 'failed', 'a Mac that never took it');
assert.equal((await researchRoute(ctx, 'GET', `rico-research/${last.id}`, 'rozha')).body.result.receipts.length, 3, 'the answer is still there');

// Exercise the actual tool dispatcher with the speech-to-text spelling that fell
// into the monthly report, despite a contradictory static tool call and model date.
{
  const today = erbilDay();
  const y = Number(today.slice(0,4)) - (today.slice(5,7) < "11" ? 1 : 0);
  const month = y + "-11", wrongMonth = y + "-10";
  const row = inv('synthetic-live', month+"-01", 'Fixture Supplier', 'demo-one', 123, [L('Fixture Item',1,123)]);
  const other = inv('synthetic-wrong', wrongMonth+"-02", 'Fixture Supplier', 'demo-two', 456, [L('Fixture Item',1,456)]);
  const calls = [], owner = {...w('rozha'),latestReceiptRequest:'check novembers then inside ricotta restaurants system'};
  const planned = fakeDb({app_rr_invoices:[row,other],app_rr_helper:[{id:true,last_seen:fresh,signed_in:true}], app_rico_research:[]});
  const requested = await runRrTool(planned, owner, 'invoice_report', {month:wrongMonth,watch:false}, e=>calls.push(e));
  assert.equal(requested.mac,'checking','the literal user Live intent wins over static tool/false arguments');
  assert.equal(requested.from,month+'-01');
  assert.equal(calls.at(-1).proposal.kind,'invoice_research');
  assert.equal(calls.at(-1).proposal.live,true);
  assert.equal(planned.tables.app_rico_research[0].status,'queued');
  assert.deepEqual((await claimResearch(planned)).plan.map(r=>r.id),['synthetic-live']);
  for(const text of ["Open Ricotta Assistant Live for November's invoices", "check November in Ricotta Restaurant’s system", "look at novembers in the POS"]) {
    assert.equal(needsReceiptResearch(text),true,text);
  }

  const offline = fakeDb({app_rr_invoices:[row],app_rr_helper:[{id:true}],app_rico_research:[]});
  const staticCalls = [];
  const unavailable = await runRrTool(offline, owner, 'invoice_report', {month:wrongMonth,watch:false}, e=>staticCalls.push(e));
  assert.equal(unavailable.mac,'unavailable');assert.match(unavailable.note,/no live window opened/);
  assert.equal(staticCalls.at(-1).proposal.live,false);
  assert.deepEqual(offline.tables.app_rico_research[0].plan,[]);
  const before = planned.tables.app_rico_research.length;
  const report = await runRrTool(planned,{...owner,latestReceiptRequest:'check November invoices; just give me the PDF, no Live'},
    'invoice_report',{month:wrongMonth,watch:true},e=>staticCalls.push(e));
  assert.equal(report.month,month);
  assert.equal(staticCalls.at(-1).proposal.kind,'invoice_report');
  assert.equal(planned.tables.app_rico_research.length,before,'report-only does not create a helper job even when the Mac is ready');
  const denied = await runRrTool({from(){throw new Error('role check must happen before any DB access');}},
    {account:'fixture-no-access',can:{},latestReceiptRequest:owner.latestReceiptRequest},'invoice_report',{month:wrongMonth,watch:false},()=>assert.fail('no report'));
  assert.equal(denied.error,'no_access');
}

console.log('Ricotta Assistant research PASS: months, days and ranges, any-spelling suppliers and items (Kurdish too), each receipt with its lines and totals, Mac only for Rozh and never when stopped, started for it and stopped after, progress and found items, a stuck or stopped Mac keeps the server answer');
