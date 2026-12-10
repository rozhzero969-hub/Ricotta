// Last prices from older invoices on a real database (PGlite, every migration): the fold decides in one
// step. Readers that finish out of order can't put an older price back; two invoices of one day keep the
// later receipt's price together with its own invoice number; a "?unit" price stays unknown when the same
// old receipt is read again; the same batch again changes nothing (read_at, so the kept copy, stays); only
// the service role may call it. Then reading the list: in pages (a server answering 2 rows at a time
// still gives every row), and a read failing half way keeps the last complete list instead of none.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import "../supabase/functions/_shared/recipe-cost.js";
import { foldOldPrices, oldPriceInvoices, readAllOldPrices } from "../supabase/functions/api/rr-old-prices.ts";

const require = createRequire(import.meta.url);
const { PGlite } = require("@electric-sql/pglite"); const { pgcrypto } = require("@electric-sql/pglite/contrib/pgcrypto");
const pg = new PGlite({ extensions: { pgcrypto } });
await pg.exec("create role anon; create role authenticated; create role service_role;");
await pg.exec(readFileSync("supabase/baseline.sql", "utf8"));
for (const f of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort()) await pg.exec(readFileSync("supabase/migrations/" + f, "utf8"));
// The API's database client, as far as foldOldPrices needs it: rpc goes to the real function.
const db = { rpc: async (name, args) => { try { const r = await pg.query(`select public.${name}($1::jsonb) as n`, [JSON.stringify(args.p_rows)]); return { data: r.rows[0].n, error: null }; } catch (e) { return { data: null, error: e }; } } };
const row = async (item) => (await pg.query("select day::text, rank, unit, cost::float as cost, supplier, invoice, read_at from app_rr_old_prices where item=$1", [item])).rows[0];
const inv = (id, day, invoice, item, cost, { at = null, unit = "kg", supplier = "Supplier A" } = {}) =>
  ({ id, entry_date: day, invoice_number: invoice, supplier_name: supplier, currency: "IQD", rate: null, src_at: at, lines: [{ item, unit, qty: 1, unit_cost: cost, line_total: cost }] });
const since = "2026-06-01";

// Out of order: the newer reader finishes first, the older batch arrives last. The newer price stays.
await foldOldPrices(db, [inv("b", "2026-09-10", "200", "Flour", 1200)], since);
await foldOldPrices(db, [inv("a", "2026-08-01", "100", "Flour", 900)], since);
assert.equal((await row("Flour")).cost, 1200, "an older batch arriving last doesn't put the older price back");
assert.equal((await row("Flour")).invoice, "200", "and the invoice number is that receipt's");

// Two invoices of one day, different prices: the later receipt (Ricotta Restaurant's time) wins, with its
// own invoice number and supplier, whatever order they come in.
for (const order of [[0, 1], [1, 0]]) {
  await pg.exec("delete from app_rr_old_prices where item='Sugar'");
  const two = [inv("x1", "2026-09-20", "555", "Sugar", 1000, { at: "2026-09-20T08:00:00Z", supplier: "Early" }), inv("x2", "2026-09-20", "777", "Sugar", 1300, { at: "2026-09-20T15:00:00Z", supplier: "Late" })];
  for (const k of order) await foldOldPrices(db, [two[k]], since);
  const r = await row("Sugar");
  assert.deepEqual([r.cost, r.invoice, r.supplier], [1300, "777", "Late"], "same day: the later receipt, all its details together");
}
// Both in one batch: the same answer.
await pg.exec("delete from app_rr_old_prices where item='Sugar'");
await foldOldPrices(db, [inv("x2", "2026-09-20", "777", "Sugar", 1300, { at: "2026-09-20T15:00:00Z", supplier: "Late" }), inv("x1", "2026-09-20", "555", "Sugar", 1000, { at: "2026-09-20T08:00:00Z", supplier: "Early" })], since);
assert.deepEqual([(await row("Sugar")).cost, (await row("Sugar")).invoice], [1300, "777"]);

// The same batch again: nothing changes, read_at included (the server's kept copy stays valid).
const before = (await row("Flour")).read_at;
await new Promise((r) => setTimeout(r, 20));
assert.equal(await foldOldPrices(db, [inv("b", "2026-09-10", "200", "Flour", 1200)], since), 0, "replayed batch: no row changed");
assert.equal(String((await row("Flour")).read_at), String(before), "read_at unchanged");

// A unit change: the old price is marked unknown; the same old receipt read again (now in the new base
// unit, with the old cost) does not overwrite it. A newer purchase does.
await pg.exec("update app_rr_old_prices set unit='?kg' where item='Flour'");
await foldOldPrices(db, [inv("b", "2026-09-10", "200", "Flour", 1200, { unit: "g" })], since);
assert.equal((await row("Flour")).unit, "?kg", "the same old receipt doesn't undo the unknown mark");
await foldOldPrices(db, [inv("c", "2026-10-01", "300", "Flour", 1.4, { unit: "g" })], since);
assert.deepEqual([(await row("Flour")).unit, (await row("Flour")).cost], ["g", 1.4], "a newer purchase gives a real price again");

// Only the API (service role) may call it.
assert.equal((await pg.query("select has_function_privilege('anon','app_internal_rr_old_prices_fold(jsonb)','execute') as a")).rows[0].a, false);
assert.equal((await pg.query("select has_function_privilege('authenticated','app_internal_rr_old_prices_fold(jsonb)','execute') as a")).rows[0].a, false);

// Reading the list in pages: a server that answers at most 2 rows at a time (fewer than asked for)
// still gives all of them.
await foldOldPrices(db, ["Lime", "Milk", "Salt", "Tea", "Yeast"].map((item, n) => inv("p" + n, "2026-09-0" + (n + 1), String(n), item, 100 + n)), since);
const all = (await pg.query("select item,day::text as day,unit,cost::float as cost,supplier,invoice,paid_usd,rate from app_rr_old_prices order by item")).rows;
let failAt = -1, calls = 0;
const reader = {
  from: () => {
    const q = { select() { return q; }, order() { return q; }, limit() { return Promise.resolve({ data: [{ read_at: "2026-12-10T00:00:00Z" }], error: null }); },
      range(a, b) { calls++; if (calls === failAt) return Promise.resolve({ data: null, error: { message: "timeout" } }); return Promise.resolve({ data: all.slice(a, Math.min(b, a + 1) + 1), error: null }); } };
    // The stamp read: head count.
    q.select = (cols, opts) => (opts?.head ? Promise.resolve({ count: all.length + calls, error: null }) : q);
    return q;
  },
};
const paged = await readAllOldPrices(reader, 2);
assert.equal(all.length, 7); assert.equal(paged.length, all.length, `every row read, ${all.length} rows in pages of 2`);
// A read failing half way: the last complete list is used, never an empty one.
console.error = () => {};
calls = 0; failAt = -1;
const good = await oldPriceInvoices(reader);
assert.equal(good.length, all.length);
calls = 0; failAt = 2;   // the second page fails
const kept = await oldPriceInvoices(reader);
assert.equal(kept.length, all.length, "a read failing half way keeps the last complete list (no known price lost)");
await pg.close();
console.log(`Old prices DB PASS: out-of-order readers keep the newer price, same-day receipts decided by Ricotta Restaurant's time with their own invoice number, "?unit" kept on a replay, a replay changes nothing (read_at kept), service role only, paged reads give all ${all.length} rows, a half-way failure keeps the last complete list`);
