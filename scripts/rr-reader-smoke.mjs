// Cloud Gemini (supabase/functions/api/rr-reader.ts): the server reads Ricotta Restaurant on its own.
// Checks the lists come out in the Mac helper's shape, invoices are kept with the unit each line was
// bought in, a refused token signs in again once, the PIN and token never reach a cause, a log or a
// reply, and Rozh is alerted once after 15 minutes of failing and once when it works again. Then Gemini's
// Invoices skill (rico-invoices.ts): the last price wins, units are kept, and items are found by storage
// moves and by name, saying which. Runs the real code on a small in-memory database.
import assert from 'node:assert/strict';
import '../supabase/functions/_shared/search.js';
import '../supabase/functions/_shared/transfers.js';
import { unitsChanged, keepUnknownUnits, rereadItems, readOldPrices } from '../supabase/functions/api/rr-reader.ts';
import { oldMonths, withOldPrices, markOldUnits } from '../supabase/functions/api/rr-old-prices.ts';
import { catalogBody, invoiceRow, invoiceLines, readInvoiceMonth, saveInvoices, planInvoiceMonth, finishInvoiceMonth, invoiceChanged, readerConfig, readerTick, readerView, rrClient, ReaderError } from '../supabase/functions/api/rr-reader.ts';
import { lastPrices, priceLookup, invoiceReport, reportTotals, monthState, invoicesFor } from '../supabase/functions/api/rico-invoices.ts';

const PIN = '7391', TOKEN = 'fake-token-';   // test values only
const rrCount = (u) => u.startsWith('https://pos.shaydattendance.com/api/v1');

/* A tiny in-memory Supabase client with the calls the reader makes. */
function fakeDb(tables = {}) {
  const from = (t) => {
    const list = tables[t] ??= [];
    let op = 'select', patch = null;
    const f = [];
    const run = () => {
      if (op === 'upsert') {
        for (const row of Array.isArray(patch) ? patch : [patch]) {
          const key = 'id' in row ? 'id' : 'month' in row ? 'month' : 'item' in row ? 'item' : null, at = key ? list.findIndex((r) => r[key] === row[key]) : -1;
          if (at >= 0) list[at] = { ...list[at], ...row }; else list.push({ ...row });
        }
        return { data: null, error: null };
      }
      if (op === 'insert') { list.push(...[].concat(patch)); return { data: null, error: null }; }
      const hit = list.filter((r) => f.every((x) => x(r)));
      if (op === 'update') { hit.forEach((r) => Object.assign(r, patch)); return { data: hit.map((r) => structuredClone(r)), error: null }; }
      if (op === 'delete') { tables[t] = list.filter((r) => !hit.includes(r)); return { data: null, error: null }; }
      return { data: hit.map((r) => structuredClone(r)), error: null };
    };
    const q = {
      select() { return q; }, upsert(p) { op = 'upsert'; patch = p; return q; }, insert(p) { op = 'insert'; patch = p; return q; }, delete() { op = 'delete'; return q; },
      update(p) { op = 'update'; patch = p; return q; },
      // Only the shape the reader's hold uses: "col.is.null,col.lt.\"time\"".
      or(expr) {
        const parts = expr.split(',').map((x) => x.match(/^([a-z_]+)\.(is|lt)\.(.*)$/)).map(([, k, o, v]) => [k, o, v.replace(/^"|"$/g, '')]);
        f.push((r) => parts.some(([k, o, v]) => o === 'is' ? r[k] == null : r[k] != null && String(r[k]) < v)); return q;
      },
      eq(k, v) { f.push((r) => r[k] === v); return q; }, in(k, v) { f.push((r) => v.includes(r[k])); return q; },
      gte(k, v) { f.push((r) => String(r[k]) >= v); return q; }, lte(k, v) { f.push((r) => String(r[k]) <= v); return q; },
      order() { return q; }, limit() { return q; },
      range(a, b) { const r = run(); return Promise.resolve({ data: (r.data ?? []).slice(a, b + 1), error: r.error }); },
      maybeSingle() { const r = run(); return Promise.resolve({ data: r.data?.[0] ?? null, error: null }); },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); },
    };
    return q;
  };
  // The database's fold (app_internal_rr_old_prices_fold), as written in its migration: a newer
  // (day, rank) replaces; the same one with other values replaces unless marked "?unit". The SQL itself
  // is checked on a real database in rr-old-prices-db-smoke.cjs.
  const rpc = async (name, args) => {
    if (name !== 'app_internal_rr_old_prices_fold') return { data: null, error: null };
    const list = tables.app_rr_old_prices ??= [];
    let n = 0;
    for (const x of args.p_rows) {
      const t = list.find((r) => r.item === x.item), key = (r) => [String(r.day), r.rank ?? ''];
      const row = { ...x, rank: x.rank ?? '', read_at: new Date().toISOString() };
      if (!t) { list.push(row); n++; continue; }
      const [d1, r1] = key(x), [d0, r0] = key(t);
      const newer = d1 > d0 || (d1 === d0 && r1 > r0);
      const changed = ['unit', 'cost', 'supplier', 'invoice', 'paid_usd', 'rate'].some((k) => t[k] !== x[k]);
      if (newer || (d1 === d0 && r1 === r0 && !String(t.unit).startsWith('?') && changed)) { Object.assign(t, row); n++; }
    }
    return { data: n, error: null };
  };
  return { from, rpc, tables };
}

/* Ricotta Restaurant, faked: answers the GETs the reader makes, and counts sign-ins. */
function fakeRR({ expireOnce = false, pinOk = true, down = false, failLines = [], failSummary = false, failMoves = false } = {}) {
  const calls = [];
  let issued = 0, expired = !expireOnce;
  const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fetch = async (url, init = {}) => {
    const path = url.replace('https://pos.shaydattendance.com/api/v1', '');
    calls.push({ path, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    if (down) throw new TypeError('fetch failed');
    if (path === '/branches') return res(200, [{ id: 'b-1', name: 'Ricotta Erbil' }, { id: 'b-2', name: 'Other' }]);
    if (path === '/auth/pin-login') { if (!pinOk) return res(401, { message: 'bad pin' }); issued++; return res(200, { access_token: TOKEN + issued }); }
    const auth = new Headers(init.headers).get('Authorization');
    if (!auth?.startsWith('Bearer ' + TOKEN)) return res(401, {});
    if (!expired) { expired = true; return res(401, { message: 'expired' }); }
    if (path === '/inventory/units') return res(200, { units: [{ id: 'u-g', name: 'غرام' }, { id: 'u-p', name: 'دانە' }] });
    if (path.startsWith('/inventory/items')) return res(200, { items: [
      { name: 'Mozzarella - پەنیری مۆزارێلا', is_active: true, has_purchase_history: true, usage_unit_id: 'u-g', inventory_unit_name: 'کیلۆ', inventory_factor_to_base: 1000, purchase_unit_name: 'کارتۆن', purchase_factor: 10000,
        stocks: [{ zone_name: 'Main Storage', quantity: 5000 }, { zone_name: 'Breakfast', quantity: 300 }] },
      { name: '-', is_active: true, has_purchase_history: true, usage_unit_id: 'u-p' },
      { name: 'Old Thing', is_active: false, has_purchase_history: true, usage_unit_id: 'u-p' },
      { name: 'Never Bought', is_active: true, has_purchase_history: false, usage_unit_id: 'u-p' }] });
    if (path === '/purchasing/suppliers') return res(200, { suppliers: [{ name: 'Dairy Co', is_active: true }, { name: 'Gone Co', is_active: false }] });
    if (path === '/inventory/zones') return res(200, { zones: [{ name: 'Main Storage' }, { name: 'Pizza' }, { name: 'Breakfast' }] });
    if (path.startsWith('/inventory/movements')) return failMoves ? res(500, {}) : res(200, { rows: [], movements: [] });
    if (failSummary && path.startsWith('/purchasing/receipts/summary')) throw new DOMException('slow', 'TimeoutError');
    // Rows in the month asked for, so the tick's "this month" read works whatever today's date is.
    const mon = path.match(/date_from=(\d{4}-\d{2})/)?.[1] ?? '2026-11';
    if (path.startsWith('/purchasing/receipts/summary')) return res(200, { rows: [
      { id: 'r1', entry_date: mon + '-03', invoice_number: '2601', supplier_id: 's1', supplier_name: 'Dairy Co', status: 'open', total_amount: '120000', delivery_fee: 0, currency_code: 'IQD', line_count: 1, paid: true },
      { id: 'r2', entry_date: mon + '-09', invoice_number: '2602', supplier_id: 's1', supplier_name: 'Dairy Co', status: 'open', total_amount: '26000', delivery_fee: 5000, currency_code: 'IQD', line_count: 1, paid: false }] });
    const m = path.match(/^\/purchasing\/receipts\/(r\d)\/lines$/);
    if (m && failLines.includes(m[1])) return res(503, {});
    if (m) return res(200, m[1] === 'r1'
      ? [{ inventory_item_id: 'i1', item_name: 'Mozzarella - پەنیری مۆزارێلا', unit_label: 'کارتۆن', quantity: 1, unit_cost: 120000, line_total: 120000 }]
      : [{ inventory_item_id: 'i1', item_name: 'Mozzarella - پەنیری مۆزارێلا', unit_label: null, quantity: 2000, unit_cost: 12, line_total: 24000 }]);
    return res(404, {});
  };
  return { fetch, calls, signIns: () => calls.filter((c) => c.path === '/auth/pin-login').length };
}
const secrets = (extra = {}) => (k) => ({ RR_PIN: PIN, RR_BRANCH: 'ricotta erbil', ...extra })[k] ?? '';

// 1. Secrets: the missing ones are named, never their values; the device id has a default.
{
  const c = readerConfig((k) => ({ RR_PIN: PIN })[k] ?? '');
  assert.deepEqual(c.missing, ['RR_BRANCH']);
  assert.equal(c.ready, false);
  assert.equal(readerConfig(secrets()).device, 'ricotta-orders-server-reader');
}

// 2. The lists in the Mac helper's shape: only active, bought, named items; Breakfast left out.
{
  const body = catalogBody({
    units: { units: [{ id: 'u-g', name: 'غرام' }] }, suppliers: [{ name: 'A' }, { name: 'B', is_active: false }], zones: [{ name: 'Main Storage' }, { name: 'نانی بەیانی (Breakfast)' }],
    items: [{ name: 'Lemon', is_active: true, has_purchase_history: true, usage_unit_id: 'u-g', inventory_unit_name: 'کیلۆ', inventory_factor_to_base: 1000, stocks: [{ zone_name: 'Main Storage', quantity: '1500' }, { zone_name: 'Breakfast', quantity: 2 }] },
      { name: '-', is_active: true, has_purchase_history: true }],
  });
  assert.deepEqual(body.suppliers, ['A']);
  assert.deepEqual(body.zones, ['Main Storage']);
  assert.deepEqual(body.items, [{ name: 'Lemon', base: 'غرام', units: [{ name: 'کیلۆ', factor: 1000 }] }]);
  assert.deepEqual(body.titems, [{ name: 'Lemon', base: 'غرام', count: { name: 'کیلۆ', factor: 1000 }, buy: null, stock: { 'Main Storage': 1500 } }]);
}

// 3. Invoices: the row and its lines, with the unit bought in (the base unit when Ricotta Restaurant has none).
{
  const row = invoiceRow({ id: 9, entry_date: '2026-11-03T00:00:00Z', invoice_number: 77, supplier_name: 'X', total_amount: '1,0', currency_code: 'USD', paid: 'yes', line_count: '2.7' });
  assert.equal(row.id, '9'); assert.equal(row.entry_date, '2026-11-03'); assert.equal(row.currency, 'USD'); assert.equal(row.paid, false); assert.equal(row.total, 0); assert.equal(row.line_count, 2);
  assert.equal(row.rate, null, 'no exchange rate on the row');
  // A USD receipt keeps its exchange rate (IQD for 1 USD); an IQD one has none.
  assert.equal(invoiceRow({ id: 1, currency_code: 'USD', exchange_rate: '1,480' }).rate, 1480);
  assert.equal(invoiceRow({ id: 2, currency_code: 'IQD', exchange_rate: '1480' }).rate, null);
  assert.equal(invoiceRow({ id: 3, currency_code: 'USD', exchange_rate: '0' }).rate, null);
  const lines = invoiceLines([{ item_name: 'Lemon', unit_label: null, quantity: '3', unit_cost: '2000', line_total: '6000' }, { item_name: '' }], () => 'کیلۆ');
  assert.deepEqual(lines, [{ item_id: null, item: 'Lemon', unit: 'کیلۆ', qty: 3, unit_cost: 2000, line_total: 6000, returned: 0, wasted: 0 }]);
}

// 4. A month is stored, unchanged receipts are not read again, and one no longer listed is removed.
{
  const rr = fakeRR(), db = fakeDb({ app_rr_invoices: [{ id: 'gone', entry_date: '2026-11-01', total: 1, line_count: 1, status: 'open', paid: true, delivery_fee: 0 }] });
  const client = rrClient({ pin: PIN, branch: 'b-1', device: 'd' }, { fetch: rr.fetch });
  const first = await readInvoiceMonth(db, client.get, '2026-11', () => 'غرام');
  assert.deepEqual(first, { month: '2026-11', receipts: 2, read: 2, removed: 1 });
  const kept = db.tables.app_rr_invoices;
  assert.deepEqual(kept.map((r) => r.id).sort(), ['r1', 'r2']);
  assert.equal(kept.find((r) => r.id === 'r2').lines[0].unit, 'غرام', 'no unit label: the base unit');
  const again = await readInvoiceMonth(db, client.get, '2026-11', () => 'غرام');
  assert.equal(again.read, 0, 'unchanged receipts are not read again');
  assert.ok(db.tables.app_rr_invoice_months.find((x) => x.month === '2026-11').complete_at, 'the month is recorded as read through');
}

// 4b. A refresh that fails halfway keeps every kept invoice (even one no longer listed) and the month
// is not marked complete; the next good read removes it.
{
  const db = fakeDb({ app_rr_invoices: [{ id: 'gone', entry_date: '2026-11-01', total: 1, line_count: 1, status: 'open', paid: true, delivery_fee: 0, lines: [{ item: 'x' }] }] });
  const client = rrClient({ pin: PIN, branch: 'b-1', device: 'd' }, { fetch: fakeRR({ failLines: ['r2'] }).fetch });
  await assert.rejects(readInvoiceMonth(db, client.get, '2026-11', () => 'غرام'));
  assert.ok(db.tables.app_rr_invoices.some((r) => r.id === 'gone'), 'a failed read never removes kept invoices');
  assert.ok(!(db.tables.app_rr_invoice_months ?? []).some((x) => x.complete_at), 'not marked complete');
  const ok = rrClient({ pin: PIN, branch: 'b-1', device: 'd' }, { fetch: fakeRR().fetch });
  const r = await readInvoiceMonth(db, ok.get, '2026-11', () => 'غرام');
  assert.equal(r.removed, 1);
  assert.ok(!db.tables.app_rr_invoices.some((r) => r.id === 'gone'));
}

// 4c. Corrections: a changed supplier, number, date, currency or returned value is read again, and a few
// receipts read longest ago (over a day) are read again too, for a same-total correction.
{
  const row = invoiceRow({ id: 'k1', entry_date: '2026-11-03', invoice_number: '10', supplier_id: 's1', supplier_name: 'A', status: 'open', total_amount: 5, currency_code: 'IQD', line_count: 1, paid: true });
  const kept = { ...row };
  assert.equal(invoiceChanged(kept, row), false);
  for (const [k, v] of [['supplier_name', 'B'], ['invoice_number', '11'], ['entry_date', '2026-11-04'], ['currency', 'USD'], ['returned_value', 3], ['supplier_id', 's2'], ['wasted_value', 1]])
    assert.equal(invoiceChanged({ ...kept, [k]: v }, row), true, k + ' changed');
  const old = new Date(Date.now() - 2 * 86400_000).toISOString(), fresh = new Date().toISOString();
  const list = Array.from({ length: 6 }, (_, i) => ({ id: 'k' + i, entry_date: '2026-11-03', invoice_number: String(i), supplier_name: 'A', status: 'open', total_amount: 5, currency_code: 'IQD', line_count: 1, paid: true }));
  const db = fakeDb({ app_rr_invoices: list.map((x, i) => ({ ...invoiceRow(x), lines: [{ item: 'x' }], read_at: i === 5 ? fresh : old })) });
  const plan = await planInvoiceMonth(db, '2026-11', list);
  assert.equal(plan.must, 0, 'nothing new or changed');
  assert.equal(plan.todo.length, 4, 'four are read again in turn');
  assert.equal(new Set(plan.todo.map((p) => p.row.id)).size, 4, 'four different ones');
  assert.equal(plan.same.size, 4, 'kept copies to compare with');
  assert.ok(!plan.todo.some((p) => p.row.id === 'k5'), 'one read less than a day ago is not read again');
  assert.ok(plan.todo.every((p) => Array.isArray(plan.same.get(p.row.id)?.lines)), 'compared with its kept lines');
  // One that comes back exactly the same is not written: its read_at (and the copies kept elsewhere) stay.
  const first = plan.todo[0], keptRow = db.tables.app_rr_invoices.find((r) => r.id === first.row.id);
  const before = keptRow.read_at;
  const rawLines = [{ item_name: 'x', quantity: 1 }];
  const fresh2 = await saveInvoices(db, [{ row: first.raw, lines: rawLines }], () => undefined);
  assert.equal(fresh2, 1, 'a plain save writes');
  const saved = db.tables.app_rr_invoices.find((r) => r.id === first.row.id);
  const again = await saveInvoices(db, [{ row: first.raw, lines: rawLines }], () => undefined, new Map([[first.row.id, { ...saved }]]));
  assert.equal(again, 0, 'the same receipt read again is not written');
  const changedLines = await saveInvoices(db, [{ row: first.raw, lines: [{ item_name: 'y', quantity: 2 }] }], () => undefined, new Map([[first.row.id, { ...saved }]]));
  assert.equal(changedLines, 1, 'changed lines are written');
  assert.ok(before, 'had a read time');
}

// 4d. Many receipts vanishing at once (a list cut short) are kept until the next read shows the same.
{
  const rows = Array.from({ length: 10 }, (_, i) => ({ id: 'v' + i, entry_date: '2026-11-03', total: 1, line_count: 0, status: 'open', paid: true, delivery_fee: 0, lines: [] }));
  const db = fakeDb({ app_rr_invoices: rows });
  const list = rows.slice(0, 2).map((r) => ({ id: r.id, entry_date: r.entry_date, total_amount: 1, line_count: 0, status: 'open', paid: true }));
  const one = await finishInvoiceMonth(db, await planInvoiceMonth(db, '2026-11', list));
  assert.deepEqual(one, { removed: 0, held: 8 });
  assert.equal(db.tables.app_rr_invoices.length, 10, 'kept the first time');
  assert.ok(!db.tables.app_rr_invoice_months[0].complete_at, 'and not complete');
  const two = await finishInvoiceMonth(db, await planInvoiceMonth(db, '2026-11', list));
  assert.deepEqual(two, { removed: 8, held: 0 });
  assert.ok(db.tables.app_rr_invoice_months[0].complete_at);
}

// 4e. How complete a month is: read through recently, as of a time, partial, or unavailable.
{
  const now = Date.parse('2026-11-20T12:00:00Z'), today = '2026-11-20';
  assert.equal(monthState('2026-11', { complete_at: '2026-11-20T11:30:00Z' }, 5, now, today).state, 'complete');
  assert.deepEqual(monthState('2026-11', { complete_at: '2026-11-20T08:00:00Z' }, 5, now, today), { state: 'stale', asOf: '2026-11-20T08:00:00Z' });
  assert.equal(monthState('2026-10', { complete_at: '2026-11-01T01:00:00Z' }, 5, now, today).state, 'complete', 'a past month read after it ended');
  assert.equal(monthState('2026-10', { complete_at: '2026-10-25T10:00:00Z' }, 5, now, today).state, 'stale', 'read before it ended');
  assert.equal(monthState('2026-10', null, 5, now, today).state, 'partial');
  assert.equal(monthState('2026-10', null, 0, now, today).state, 'unavailable');
  // A month not read through: read first; when that fails, said to be partial (never complete).
  const month = new Date().toISOString().slice(0, 7);
  const db = fakeDb({ app_rr_invoices: [{ id: 'p1', entry_date: month + '-02', supplier_name: 'A', total: 1, currency: 'IQD', lines: [] }] });
  const got = await invoicesFor(db, [month], async () => ({ error: 'timeout' }));
  assert.deepEqual(got.partialMonths, [month]);
  assert.equal(got.rows.length, 1);
  const none = await invoicesFor(fakeDb(), [month], async () => ({ error: 'timeout' }));
  assert.deepEqual(none.unavailableMonths, [month], 'nothing kept and not readable: unavailable, not "no invoices"');
}

// A partial or wrongly dated provider reply cannot erase the kept invoice or replace valid lines.
{
  const row={id:'history-one',entry_date:'2026-10-03',invoice_number:'mock-one',total_amount:1,line_count:1,status:'open'};
  const lines=[{item_name:'Test pistachios',quantity:2,unit_label:'kg'}], db=fakeDb({app_rr_invoices:[]});
  await saveInvoices(db,[{row,lines:{lines}}],()=>null);
  const first=structuredClone(db.tables.app_rr_invoices);
  for(const malformed of [null,{error:'try later'},[],[{item_name:'missing quantity'}]]){
    await assert.rejects(saveInvoices(db,[{row,lines:malformed}],()=>null),/readable set/);
    assert.deepEqual(db.tables.app_rr_invoices,first);
  }
  await assert.rejects(planInvoiceMonth(db,'2026-10',[{...row,entry_date:'2026-11-03'}]),/out-of-range/);
  await assert.rejects(planInvoiceMonth(db,'2026-10',[]),/unexpectedly came back empty/);
  assert.deepEqual(db.tables.app_rr_invoices,first);
  await assert.rejects(saveInvoices(db,[{row:{...row,line_count:2},lines}],()=>null),/readable set/);
  assert.deepEqual(db.tables.app_rr_invoices,first,'a partial nonempty response also preserves the kept invoice');
  db.tables.app_rr_invoices[0].lines=[];
  const repair=await planInvoiceMonth(db,'2026-10',[row]);
  assert.equal(repair.todo.length,1,'an old cached empty line list gets repaired, even if its totals did not change');
}

// 5. A refused token signs in again once, then reads; only GETs after the sign-in; the PIN goes only to sign-in.
{
  const rr = fakeRR({ expireOnce: true });
  let saved = null;
  const client = rrClient({ pin: PIN, branch: 'Ricotta Erbil', device: 'd' }, { fetch: rr.fetch, token: TOKEN + '0', onToken: (t) => { saved = t; } });
  const units = await client.get('/inventory/units');
  assert.equal(units.units.length, 2);
  assert.equal(rr.signIns(), 1, 'signed in again once after the 401');
  assert.equal(saved, TOKEN + '1');
  assert.equal(rr.calls.find((c) => c.path === '/auth/pin-login').body.branch_id, 'b-1', 'branch found by name');
  assert.ok(rr.calls.every((c) => c.method === 'GET' || c.path === '/auth/pin-login'), 'read only');
  assert.ok(rr.calls.filter((c) => c.body).every((c) => c.path === '/auth/pin-login'));
}

// 6. A wrong PIN: a plain cause without the PIN; the branch not found is said too.
{
  const err = await rrClient({ pin: PIN, branch: 'b-1', device: 'd' }, { fetch: fakeRR({ pinOk: false }).fetch }).get('/inventory/units').catch((e) => e);
  assert.ok(err instanceof ReaderError); assert.equal(err.kind, 'pin'); assert.ok(!err.message.includes(PIN));
  const b = await rrClient({ pin: PIN, branch: 'Nowhere', device: 'd' }, { fetch: fakeRR().fetch }).get('/inventory/units').catch((e) => e);
  assert.equal(b.kind, 'branch');
}

// 7. The tick: lists and invoices read, the token kept but never shown, nothing logged with a secret.
const logs = [];
for (const k of ['log', 'error', 'warn', 'info']) { const o = console[k]; console[k] = (...a) => { logs.push(a.join(' ')); return o.call(console, ...a); }; }
{
  const rr = fakeRR(), db = fakeDb(), saves = [], alerts = [];
  const deps = { db, fetch: rr.fetch, get: secrets(), saveCatalog: async (_db, body) => { saves.push(body); return { ok: true }; }, catalogOf: async () => ({ titems: saves[0]?.titems ?? [] }), alert: async (k, w) => { alerts.push([k, w]); } };
  const r = await readerTick(deps);
  assert.deepEqual(r.did, ['catalog', 'invoices', 'old_prices']);
  assert.equal(r.problem, null);
  assert.equal(saves.length, 1);
  assert.deepEqual(saves[0].zones, ['Main Storage', 'Pizza']);
  assert.ok(saves[0].history && saves[0].history.days === 28 && saves[0].history.t && saves[0].history.p, 'history built from movements, in the helper shape');
  const st = db.tables.app_rr_reader[0];
  assert.ok(st.token.startsWith(TOKEN), 'token kept for the next run');
  assert.equal(st.log.length, 1); assert.equal(st.log[0].ok, true);
  const again = await readerTick(deps);
  assert.deepEqual(again.did.filter((x) => x !== 'old_prices'), [], 'nothing due a minute later (older prices go on a slice at a time)');
  assert.equal(rr.signIns(), 1, 'the kept token is used');
  const view = await readerView(db, secrets());
  const shown = JSON.stringify(view);
  assert.ok(!shown.includes(TOKEN) && !shown.includes(PIN), 'Admin never sees the token or PIN');
  assert.equal(view.ready, true); assert.equal(view.counts.items, 1); assert.equal(view.counts.invoices, 2);
}

// 8. Not set up: nothing read, nothing alerted, Admin names what is missing.
{
  const rr = fakeRR(), db = fakeDb(), alerts = [];
  const r = await readerTick({ db, fetch: rr.fetch, get: () => '', saveCatalog: async () => ({}), catalogOf: async () => ({}), alert: async (k) => { alerts.push(k); } });
  assert.equal(r.notSetUp, true); assert.equal(rr.calls.length, 0); assert.equal(alerts.length, 0);
  assert.deepEqual((await readerView(db, () => '')).missing, ['RR_PIN', 'RR_BRANCH']);
}

// 9. Failing: alert once after 15 minutes (not before, not twice), then once when it works again.
{
  let down = true;
  const rr = fakeRR(), db = fakeDb(), alerts = [];
  const fetch = (u, i) => down ? Promise.reject(new TypeError('fetch failed')) : rr.fetch(u, i);
  const deps = (now) => ({ db, fetch, now, get: secrets(), saveCatalog: async () => ({ ok: true }), catalogOf: async () => ({ titems: [] }), alert: async (k, w) => { alerts.push([k, w]); } });
  const t0 = Date.now();
  const a = await readerTick(deps(t0));
  assert.equal(a.problem.kind, 'down');
  assert.equal(alerts.length, 0, 'no alert at once');
  const since = db.tables.app_rr_reader[0].problem.since;
  await readerTick(deps(Date.parse(since) + 10 * 60_000));
  assert.equal(alerts.length, 0, 'none after 10 minutes');
  await readerTick(deps(Date.parse(since) + 16 * 60_000));
  assert.equal(alerts.length, 1, 'one after 15 minutes');
  assert.equal(alerts[0][0], 'down');
  assert.match(alerts[0][1].en, /Cloud Gemini cannot read Ricotta Restaurant/);
  assert.ok(alerts[0][1].ku && alerts[0][1].ar);
  await readerTick(deps(Date.parse(since) + 30 * 60_000));
  assert.equal(alerts.length, 1, 'not again for the same problem');
  assert.equal(db.tables.app_rr_reader[0].problem.since, since, 'since kept while the same problem');
  down = false;
  const ok = await readerTick(deps(Date.now()));
  assert.equal(ok.problem, null);
  assert.equal(alerts.length, 2); assert.equal(alerts[1][0], 'fixed');
  const st = db.tables.app_rr_reader[0];
  assert.equal(st.problem, null); assert.equal(st.alerted, null);
  assert.ok(st.log.length <= 50 && st.log.some((e) => !e.ok && e.cause));
  for (let i = 0; i < 60; i++) { down = true; await readerTick({ ...deps(Date.now()), force: 'all' }); }
  const log = db.tables.app_rr_reader[0].log;
  assert.ok(log.length <= 50, 'a rolling log of 50 runs');
  assert.equal(log[0].count, 60, 'the same problem again and again is one line with how many times');
  assert.ok(log[0].first && log[0].first <= log[0].at, 'and since when');
  assert.ok(log.some((e) => e.ok), 'earlier runs are not pushed out');
  assert.equal(db.tables.app_rr_reader[0].running_until, null, 'the hold is let go after each run');
}

// 9b. Down for 10+ minutes: tried every 5 minutes, not every minute (Read now still tries at once).
{
  const db = fakeDb(), rr = fakeRR({ down: true });
  const deps = (now) => ({ db, fetch: rr.fetch, now, get: secrets(), saveCatalog: async () => ({ ok: true }), catalogOf: async () => ({ titems: [] }), alert: async () => {} });
  await readerTick(deps(Date.now()));
  const st = db.tables.app_rr_reader[0];
  st.problem.since = new Date(Date.now() - 12 * 60_000).toISOString();
  const calls = rr.calls.length;
  const w = await readerTick(deps(Date.now() + 60_000));
  assert.equal(w.waiting, true); assert.equal(rr.calls.length, calls, 'no call a minute later');
  await readerTick(deps(Date.now() + 5 * 60_000));
  assert.ok(rr.calls.length > calls, 'tried again after 5 minutes');
}

// 9c. One run at a time: while another run holds the reader, a tick does nothing.
{
  const rr = fakeRR(), db = fakeDb({ app_rr_reader: [{ id: true, log: [], running_until: new Date(Date.now() + 60_000).toISOString() }] });
  const r = await readerTick({ db, fetch: rr.fetch, get: secrets(), saveCatalog: async () => ({ ok: true }), catalogOf: async () => ({ titems: [] }), alert: async () => {} });
  assert.equal(r.busy, true); assert.equal(rr.calls.length, 0);
  db.tables.app_rr_reader[0].running_until = new Date(Date.now() - 1000).toISOString();
  const r2 = await readerTick({ db, fetch: rr.fetch, get: secrets(), saveCatalog: async () => ({ ok: true }), catalogOf: async () => ({ titems: [] }), alert: async () => {} });
  assert.deepEqual(r2.did.filter((x) => x !== 'old_prices'), ['catalog', 'invoices'], 'an old hold (a run that died) is taken over');
}

// 9d. The stock is saved and its time kept even when the usual amounts or the invoices fail, and the
// problem names the step.
{
  const rr = fakeRR({ failMoves: true, failSummary: true }), db = fakeDb(), saves = [];
  const r = await readerTick({ db, fetch: rr.fetch, get: secrets(), saveCatalog: async (_d, b) => { saves.push(b); return { ok: true }; }, catalogOf: async () => ({ titems: [] }), alert: async () => {} });
  assert.deepEqual(r.did, ['catalog'], 'stock saved though the movements failed');
  assert.equal(saves.length, 1); assert.equal(saves[0].history, undefined);
  assert.equal(r.problem.kind, 'timeout');
  assert.match(r.problem.cause, /^Reading this month's invoices: /);
  const st = db.tables.app_rr_reader[0];
  assert.ok(st.catalog_ok_at, 'the stock time is kept although the invoices failed');
  assert.ok(st.history_at && Date.parse(st.history_at) < Date.now(), 'the usual amounts wait (an hour), not every run');
}

// 10. A wrong PIN is tried again every 10 minutes, not every minute (it could lock the PIN there).
{
  const rr = fakeRR({ pinOk: false }), db = fakeDb();
  const deps = { db, fetch: rr.fetch, get: secrets(), saveCatalog: async () => ({}), catalogOf: async () => ({}), alert: async () => {} };
  await readerTick(deps);
  await readerTick(deps); await readerTick(deps);
  assert.equal(rr.signIns(), 1, 'one sign-in, then a wait');
  await readerTick({ ...deps, force: 'all' });
  assert.equal(rr.signIns(), 2, 'Read now tries at once');
  const st = JSON.stringify(db.tables.app_rr_reader);
  assert.ok(!st.includes(PIN), 'the PIN is never stored');
}
assert.ok(!logs.some((l) => l.includes(PIN) || l.includes(TOKEN)), 'nothing logged with the PIN or token');

// 11. Last prices: the newest invoice wins, with the unit it was bought in; other units kept apart.
const inv = [
  { entry_date: '2026-11-02', invoice_number: '1', supplier_name: 'Dairy Co', currency: 'IQD', total: 1, paid: true, lines: [{ item: 'Mozzarella', unit: 'کارتۆن', unit_cost: 110000 }, { item: 'Coffee Ice Cream Sweet', unit: 'دانە', unit_cost: 3000 }] },
  { entry_date: '2026-11-09', invoice_number: '2', supplier_name: 'Cheese House', currency: 'IQD', total: 1, paid: false, lines: [{ item: 'Mozzarella', unit: 'کارتۆن', unit_cost: 120000 }, { item: 'Mozzarella', unit: 'کیلۆ', unit_cost: 12500 }] },
  { entry_date: '2026-11-05', invoice_number: '3', supplier_name: 'Import Co', currency: 'USD', total: 1, paid: true, lines: [{ item: 'Pizza Box', unit: 'کارتۆن', unit_cost: 41.456 }] },
];
{
  const got = lastPrices(inv, () => true);
  const moz = got.find((r) => r.item === 'Mozzarella');
  assert.equal(moz.price, 120000); assert.equal(moz.unit, 'کارتۆن'); assert.equal(moz.supplier, 'Cheese House'); assert.equal(moz.day, '2026-11-09'); assert.equal(moz.times, 3);
  assert.deepEqual(moz.otherUnits, [{ unit: 'کیلۆ', price: 12500 }]);
  const box = got.find((r) => r.item === 'Pizza Box');
  assert.equal(box.currency, 'IQD'); assert.equal(box.paid_in, 'USD', 'a USD receipt is marked paid in USD');
  // Lines in dollars (the IQD total is the lines times the rate): turned into IQD at the receipt's rate.
  const usd = lastPrices([{ entry_date: '2026-11-05', invoice_number: '9', supplier_name: 'Import Co', currency: 'USD', rate: 1500, total: 60000, lines: [{ item: 'Cups', unit: 'کارتۆن', unit_cost: 40, qty: 1, line_total: 40 }] }], () => true);
  assert.equal(usd[0].price, 60000, 'USD price shown in IQD at the receipt rate');
  // A USD receipt as Ricotta Restaurant really keeps it (total and lines in IQD): reports count it in IQD.
  const RCx = globalThis.RicottaRecipeCost;
  const real = RCx.invoicesInIqd([{ entry_date: '2026-11-15', invoice_number: '7', supplier_name: 'Magical Dessert Company', currency: 'USD', rate: null, total: 534240, paid: true, lines: [{ item: 'Cake', unit: 'دانە', qty: 1, unit_cost: 534240, line_total: 534240 }] }]);
  assert.equal(real[0].currency, 'IQD'); assert.equal(real[0].paid_in, 'USD'); assert.equal(real[0].lines[0].unit_cost, 534240);
  const rt = reportTotals(real);
  assert.equal(rt.IQD, 534240, 'a USD-paid receipt counts in IQD'); assert.equal(rt.USD, 0, 'never shown as dollars');
  const tot = reportTotals(inv);
  assert.equal(tot.receipts, 3); assert.equal(tot.unpaid, 1); assert.equal(tot.IQD, 2); assert.equal(tot.USD, 1);
}

// 12. price_lookup: items moved to the storage in 60 days first, then name matches, each saying which.
{
  const db = fakeDb({
    app_rr_catalog: [{ id: true, data: { zones: ['Main Storage', 'Minibar', 'Pizza'], titems: [] }, updated_at: new Date().toISOString() }],
    app_rr_transfers: [
      { status: 'moved', to_zone: 'Minibar', mode: 'real', moved_at: new Date().toISOString(), lines: [{ item: 'Pizza Box' }] },
      { status: 'moved', to_zone: 'Minibar', mode: 'practice', moved_at: new Date().toISOString(), lines: [{ item: 'Mozzarella' }] }],
    app_rr_invoices: inv.map((r, i) => ({ ...r, id: 'x' + i, entry_date: new Date().toISOString().slice(0, 7) + r.entry_date.slice(7) })),
  });
  const cards = [];
  const w = { can: { receipts: true } };
  const r = await priceLookup(db, w, { storage: 'minibar', query: 'coffee ice cream' }, (e) => cards.push(e), async () => ({}));
  assert.equal(r.storage, 'Minibar');
  assert.deepEqual(r.items.map((x) => [x.item, x.found_by]), [['Pizza Box', 'moved'], ['Coffee Ice Cream Sweet', 'name']]);
  assert.equal(cards[0].proposal.kind, 'price_lookup');
  assert.ok(!r.items.some((x) => x.item === 'Mozzarella'), 'practice moves do not count');
  const none = await priceLookup(db, w, { query: 'caviar' }, () => {}, async () => ({}));
  assert.equal(none.found, 0); assert.match(none.note, /never guess a price/);
  assert.equal((await priceLookup(db, { can: {} }, { query: 'x' }, () => {})).error, 'no_access');
  const notSet = await priceLookup(fakeDb(), w, { query: 'x' }, () => {}, async () => ({ error: 'not_set_up' }));
  assert.equal(notSet.error, 'not_set_up');
  const rep = [];
  const v = await invoiceReport(db, w, { supplier: 'dairy' }, (e) => rep.push(e), async () => ({}));
  assert.equal(v.receipts, 1); assert.equal(rep[0].proposal.kind, 'invoice_report'); assert.equal(rep[0].proposal.supplier, 'dairy');
}

// An item's units changed in Ricotta Restaurant after it was bought (Mac Hot Chocolate, 2026-12-08):
// its receipts are read again; converted lines are taken, unconverted ones give no price, never a wrong one.
{
  const was = { name: 'Mac', base: 'دانە', count: null, buy: null }, now = { name: 'Mac', base: 'غرام', count: { name: 'دانە', factor: 20 }, buy: { name: 'پاکەت', factor: 400 } };
  assert.deepEqual(unitsChanged([was, { name: 'Same', base: 'g' }], [now, { name: 'Same', base: 'g' }, { name: 'New', base: 'g' }]), ['Mac']);
  const kept = [{ item: 'Mac', item_id: 'm', unit: 'دانە', qty: 3, unit_cost: 4250 }];
  const conv = keepUnknownUnits([{ item: 'Mac', item_id: 'm', unit: 'غرام', qty: 1200, unit_cost: 10.625 }], kept);
  assert.equal(conv[0].unit, 'غرام', 'converted in Ricotta Restaurant: taken as it is');
  const same = keepUnknownUnits([{ item: 'Mac', item_id: 'm', unit: 'غرام', qty: 3, unit_cost: 4250 }], kept);
  assert.equal(same[0].unit, '?دانە', 'not converted: the unit is unknown, so no price');
  assert.equal(keepUnknownUnits([{ item: 'Mac', item_id: 'm', unit: 'غرام', qty: 3, unit_cost: 4250 }], same)[0].unit, '?دانە', 'a later re-read keeps it unknown');
  const g = () => 'غرام';
  assert.equal(keepUnknownUnits([{ item: 'Mac', item_id: 'm', unit: 'پاکەت', qty: 3, unit_cost: 4250 }], same, g)[0].unit, 'پاکەت', 'set to packet there later: taken');
  assert.equal(keepUnknownUnits([{ item: 'Mac', item_id: 'm', unit: 'غرام', qty: 3, unit_cost: 4250 }], kept, g)[0].unit, '?دانە');
  const db = fakeDb({ app_rr_invoices: [{ id: 'r1', entry_date: new Date().toISOString().slice(0, 10), lines: kept }, { id: 'r2', entry_date: new Date().toISOString().slice(0, 10), lines: [{ item: 'Other', unit: 'g', qty: 1, unit_cost: 1 }] }] });
  const asked = [];
  const n = await rereadItems(db, async (path) => { asked.push(path); return [{ item_name: 'Mac', inventory_item_id: 'm', unit_label: null, quantity: 1200, unit_cost: 10.625, line_total: 12750 }]; }, ['Mac'], () => 'غرام');
  assert.equal(n, 1); assert.deepEqual(asked, ['/purchasing/receipts/r1/lines'], 'only the receipts with that item are read');
  assert.equal(db.tables.app_rr_invoices[0].lines[0].unit, 'غرام'); assert.equal(db.tables.app_rr_invoices[0].lines[0].qty, 1200);
}

// Items bought only every few months (M Blue Curacao Syrup): their last price from the 6 months before
// the 60 days kept, read a slice at a time, newest wins, a newer kept invoice still wins over it.
{
  const today = '2026-12-08';
  assert.deepEqual(oldMonths(today), ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10']);
  const db = fakeDb({ app_rr_old_prices: [] }), asked = [];
  const summary = { '2026-06': [], '2026-07': [{ id: 'j1', entry_date: '2026-07-20', invoice_number: '7', supplier_name: 'Bar Supplies', total_amount: 30000, currency_code: 'IQD', line_count: 1 }],
    '2026-08': [{ id: 'a1', entry_date: '2026-08-03', invoice_number: '8', supplier_name: 'Bar Supplies', total_amount: 36000, currency_code: 'IQD', line_count: 1 }], '2026-09': [], '2026-10': [] };
  const lines = { j1: [{ item_name: 'M Blue Curacao Syrup 70cl', unit_label: 'دانە', quantity: 2, unit_cost: 15000, line_total: 30000 }],
    a1: [{ item_name: 'M Blue Curacao Syrup 70cl', unit_label: 'دانە', quantity: 2, unit_cost: 18000, line_total: 36000 }, { item_name: 'Lime', unit_label: null, quantity: 1, unit_cost: 500 }] };
  lines.a1[0].x = 1;
  const get = async (path) => { asked.push(path); const m = path.match(/date_from=(\d{4}-\d{2})/); if (m) return { rows: summary[m[1]] }; return lines[path.split('/')[3]]; };
  let st = {};
  for (let n = 0; n < 10; n++) { const r = await readOldPrices(db, get, st, today, () => 'ml'); st = r.state; if (!st.cur && Object.keys(st.done).length === 5) break; }
  assert.equal(Object.values(st.done).filter((v) => v === 'final').length, 4, 'months fully older than the 60 days are final');
  assert.ok(asked.every((p) => !/POST|PUT|DELETE/.test(p)), 'read only');
  const kept = db.tables.app_rr_old_prices.find((r) => r.item === 'M Blue Curacao Syrup 70cl');
  assert.equal(kept.cost, 18000); assert.equal(kept.day, '2026-08-03'); assert.equal(kept.unit, 'دانە', 'the newest of the 6 months wins');
  assert.equal(db.tables.app_rr_old_prices.find((r) => r.item === 'Lime').unit, 'ml', 'no unit there: the base unit');
  const all = await withOldPrices(db, [{ entry_date: '2026-11-20', read_at: '2026-11-21T00:00:00Z', supplier_name: 'X', currency: 'IQD', lines: [{ item: 'Lime', unit: 'ml', unit_cost: 700 }] }]);
  const C = globalThis.RicottaRecipeCost, last = C.lastPrices(all);
  assert.equal(last.get('M Blue Curacao Syrup 70cl').cost, 18000, 'an item not bought in 60 days gets its older price');
  assert.equal(last.get('Lime').cost, 700, 'a newer kept invoice wins');
  await markOldUnits(db, [{ name: 'Lime', base: 'ml' }], [{ name: 'Lime', base: 'g' }], ['Lime']);
  assert.equal(db.tables.app_rr_old_prices.find((r) => r.item === 'Lime').unit, '?ml', 'base unit changed later: the old price is unknown, not wrong');
}

console.log('Cloud Gemini smoke: PASS (Mac helper shape, invoices with units, failed refresh keeps invoices, corrections and rolling re-reads, held mass removals, month coverage, 401 sign-in again, read only, no secrets in causes/logs/Admin, alert after 15 min and when fixed, PIN and slow back-off, one run at a time, stock kept when later steps fail, repeated problems on one line, last price wins, storage moves vs names)');
