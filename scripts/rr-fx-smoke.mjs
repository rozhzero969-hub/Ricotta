// The dollar rate from Ricotta Restaurant (rr-fx.ts): kept on each change only, bad reads refused, and the
// change since 24 hours ago (up, down, or none) worked out for the app.
import assert from 'node:assert/strict';
import { cleanFx, saveFx, fxView } from '../supabase/functions/api/rr-fx.ts';
const tables = { app_rr_fx: [], app_rr_fx_rates: [] };
const db = { from(t) {
  let action = 'read', change = null; const f = [];
  const run = () => {
    let rows = tables[t];
    if (action === 'upsert') { tables[t] = [change]; return { data: null, error: null }; }
    if (action === 'insert') { rows.push(change); return { data: null, error: null }; }
    const hit = rows.filter((r) => f.every((fn) => fn(r)));
    if (action === 'delete') { tables[t] = rows.filter((r) => !hit.includes(r)); return { error: null }; }
    return { data: hit.map((r) => ({ ...r })), error: null };
  };
  const q = { select() { return q; }, eq(k, v) { f.push((r) => r[k] === v); return q; }, gte(k, v) { f.push((r) => r[k] >= v); return q; },
    lt(k, v) { f.push((r) => r[k] < v); return q; }, order() { return q; }, limit() { return q; },
    upsert(r) { action = 'upsert'; change = r; return q; }, insert(r) { action = 'insert'; change = r; return q; }, delete() { action = 'delete'; return q; },
    maybeSingle() { const r = run(); return Promise.resolve({ ...r, data: r.data?.[0] ?? null }); }, then(a, b) { return Promise.resolve(run()).then(a, b); } };
  return q;
} };
assert.equal(cleanFx({ rate_per_100: 'x' }), null);
assert.equal(cleanFx({ rate_per_100: -5 }), null);
assert.equal(cleanFx({ rate_per_100: '146,500' }).rate_per_100, 146500);
const H = 3600000, T = Date.parse('2026-11-30T09:00:00Z'), at = (h) => new Date(T - h * H).toISOString();
await saveFx(db, { rate_per_100: 146000 }, at(30));
await saveFx(db, { rate_per_100: 146000 }, at(20));
assert.equal(tables.app_rr_fx_rates.length, 1, 'the same rate again is not a new change');
await saveFx(db, { rate_per_100: 146500, mode: 'auto' }, at(2));
assert.equal(tables.app_rr_fx_rates.length, 2);
let v = await fxView(db, T);
assert.equal(v.rate, 146500); assert.equal(v.perDollar, 1465);
assert.deepEqual(v.day, { from: 146000, change: 500 }, 'up 500 since yesterday');
await saveFx(db, { rate_per_100: 145800 }, at(1));
v = await fxView(db, T);
assert.equal(v.day.change, -200, 'down 200 since yesterday');
assert.equal(v.last.change, -700, 'down 700 since the last different rate');
assert.equal((await fxView({ from: () => ({ select() { return this; }, eq() { return this; }, gte() { return this; }, lt() { return this; }, order() { return this; }, limit() { return Promise.resolve({ data: [] }); }, maybeSingle() { return Promise.resolve({ data: null, error: null }); } }) }, T)).rate, null, 'nothing read yet');
// A calm week, then a change today: the change shows (the rate from before the 8 days is read too), and
// the week's line starts at the rate a week ago.
tables.app_rr_fx = []; tables.app_rr_fx_rates = [];
await saveFx(db, { rate_per_100: 145000 }, at(24 * 20));
await saveFx(db, { rate_per_100: 146000 }, at(3));
v = await fxView(db, T);
assert.deepEqual(v.day, { from: 145000, change: 1000 }, 'up 1,000 today after a calm week');
assert.equal(v.start, 145000, 'the week starts at the rate a week ago');
console.log('Dollar rate PASS: bad reads refused, a change kept once, up and down since yesterday, since the last change, nothing read yet');
