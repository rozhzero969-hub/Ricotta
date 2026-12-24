/* Counting Main Storage once (Rozh, 2026-12-24): 4 sets counted, 4 come with a receipt, 2 leave with a transfer.
   Runs the real route (api/order-levels.ts), the rules (_shared/order-levels.js) and the reader of movements
   (api/rr-moves.ts) on a small in-memory database. Run: node scripts/stock-count-smoke.mjs */
import assert from 'node:assert/strict';
globalThis.Deno = { env: { get: () => '' } };
const S = await import('../supabase/functions/api/order-levels.ts'), R = await import('../supabase/functions/api/rr-moves.ts');
const L = globalThis.RicottaOrderLevels, NOW = Date.now(), ago = (min) => new Date(NOW - min * 60000).toISOString(), dayAgo = (n) => ago(n * 1440);
const MAIN = 'Main Storage', cola = (main) => ({ name: 'Cola', base: 'piece', count: { name: 'piece', factor: 1 }, buy: { name: 'set', factor: 24 }, stock: { [MAIN]: main, Minibar: 240 } });
const tables = { app_items: [{ id: 'cola', name: 'Cola', aliases: ['Coke'], unit_id: 'piece', supplier_id: 's1', stock_item: 'Cola', stock_items: ['Cola'], kind: 'food', available: true }, { id: 'new', name: 'Not linked', unit_id: 'piece', supplier_id: 's1', kind: 'food', available: true }],
  app_units: [{ id: 'piece', en: 'piece', ku: 'دانە', ar: 'قطعة' }, { id: 'set', en: 'set', ku: 'سێت', ar: 'طقم' }], app_suppliers: [{ id: 's1', name: 'Pepsi' }], app_order_levels: [], app_stock_counts: [], app_rr_moves: [], app_rr_receipts: [], app_rr_transfers: [],
  app_rr_reader: [{ id: true, counts: { moves_at: ago(5) } }], app_rr_catalog: [{ id: true, updated_at: ago(5), data: { stockAt: ago(5), zones: [MAIN, 'Minibar'], titems: [cola(72)] } }] };
const newest = () => { const m = new Map(); for (const c of tables.app_stock_counts) if (!m.has(c.item_id) || m.get(c.item_id).counted_at < c.counted_at) m.set(c.item_id, c); return [...m.values()]; };
const from = (t) => {
  const list = () => tables[t] ??= []; let op = 'select', body = null, head = false, max = Infinity, sort = null; const f = [];
  const run = () => {
    if (op === 'insert') { for (const r of [].concat(body)) list().push({ id: crypto.randomUUID(), counted_at: new Date().toISOString(), ...r }); return { data: null, error: null }; }
    if (op === 'upsert') { for (const r of [].concat(body)) { const k = 'id' in r ? 'id' : 'item_id', at = list().findIndex((x) => x[k] === r[k]); if (at < 0) list().push({ ...r }); else Object.assign(list()[at], r); } return { data: null, error: null }; }
    let hit = list().filter((r) => f.every((x) => x(r)));
    if (op === 'delete') { tables[t] = list().filter((r) => !hit.includes(r)); return { data: null, error: null }; }
    if (op === 'update') hit.forEach((r) => Object.assign(r, body));
    if (sort) hit = [...hit].sort((a, b) => (a[sort[0]] < b[sort[0]] ? -1 : 1) * sort[1]);
    return { data: head ? null : hit.slice(0, max).map((r) => structuredClone(r)), count: hit.length, error: null };
  };
  const q = { select(_c, o) { head = !!o?.head; return q; }, insert(b) { op = 'insert'; body = b; return q; }, upsert(b) { op = 'upsert'; body = b; return q; }, update(b) { op = 'update'; body = b; return q; }, delete() { op = 'delete'; return q; },
    eq(k, v) { f.push((r) => r[k] === v); return q; }, is(k, v) { f.push((r) => (r[k] ?? null) === v); return q; }, not(k, _o, v) { f.push((r) => (r[k] ?? null) !== v); return q; }, in(k, v) { f.push((r) => v.includes(r[k])); return q; },
    gt(k, v) { f.push((r) => r[k] > v); return q; }, gte(k, v) { f.push((r) => r[k] >= v); return q; }, lt(k, v) { f.push((r) => r[k] < v); return q; }, lte(k, v) { f.push((r) => r[k] <= v); return q; },
    order(k, o) { sort = [k, o?.ascending === false ? -1 : 1]; return q; }, limit(n) { max = n; return q; }, range(a, b) { const r = run(); return Promise.resolve({ ...r, data: (r.data ?? []).slice(a, b + 1) }); },
    single() { return q.maybeSingle(); }, maybeSingle() { const r = run(); return Promise.resolve({ ...r, data: r.data?.[0] ?? null }); }, then(a, b) { return Promise.resolve(run()).then(a, b); } };
  return q;
};
const rpc = async (name, a) => {
  const mine = (names, since) => tables.app_rr_moves.filter((m) => names.includes(m.item) && m.at > since && m.physical && m.zone === MAIN), sum = (l) => l.reduce((n, m) => n + m.delta, 0);
  if (name === 'app_internal_stock_counts') return { data: newest().map((c) => { const m = mine(c.stock_items, c.counted_at); return { ...c, came: sum(m.filter((x) => x.delta > 0)), went: -sum(m.filter((x) => x.delta < 0)) }; }), error: null };
  if (name === 'app_internal_stock_use') { const l = tables.app_rr_moves.filter((m) => m.physical && m.delta < 0 && m.at >= a.p_since); return { data: l.length ? [{ item: 'Cola', went: -sum(l), days: new Set(l.map((m) => m.at.slice(0, 10))).size, first_at: l.map((m) => m.at).sort()[0] }] : [], error: null }; }
  return { data: null, error: null };
};
const db = { from, rpc }, logs = [];
const call = async (M, path, body = {}, canEdit = true) => { const r = await S.orderLevelsRoute({ db, account: 'rozha', canEdit, json: (b, s = 200) => ({ s, b }), fail: (e, s = 400) => ({ s, b: { error: e } }), log: async (...x) => { logs.push(x); }, later: () => {} }, M, 'order-levels' + path, body); return r; };
const row = (r) => r.b.rows.find((x) => x.itemId === 'cola');

// The level is saved for real, through the route a phone calls.
let r = await call('PUT', '/item/cola', { warn: 4, keep: 6, pack: null });
assert.equal(r.s, 200, JSON.stringify(r.b)); assert.deepEqual([tables.app_order_levels[0].warn, tables.app_order_levels[0].keep, tables.app_order_levels[0].zone], [4, 6, MAIN]);
assert.deepEqual([row(r).have, row(r).state, row(r).order, row(r).count], [3, 'low', 3, undefined], 'not counted yet: Ricotta Restaurant\'s number, and never the minibar\'s');
assert.equal((await call('PUT', '/item/cola', { warn: 7, keep: 6 })).b.error, 'invalid_level');
assert.equal((await call('POST', '/item/cola/count', { qty: 4 }, false)).s, 403, 'only people who manage items count');
for (const bad of [{}, { qty: '' }, { qty: null }, { qty: -1 }, { qty: 1e9 }, { qty: 'x' }]) assert.equal((await call('POST', '/item/cola/count', bad)).b.error, 'invalid_input', JSON.stringify(bad));
assert.equal((await call('POST', '/item/new/count', { qty: 4 })).b.error, 'not_linked');

// Rozh's own example.
r = await call('POST', '/item/cola/count', { qty: 4 });
assert.deepEqual([row(r).have, row(r).count.qty, row(r).state], [4, 4, 'ok'], '4 sets counted');
assert.deepEqual([tables.app_stock_counts[0].base_qty, tables.app_stock_counts[0].rr_base, tables.app_stock_counts[0].expected_base], [96, 72, null]);
tables.app_stock_counts[0].counted_at = ago(60);
const move = (min, kind, q, over = {}) => ({ movement_type: kind, item_name: 'Cola', quantity: q, zone_name: MAIN, source: over.source ?? null, created_at: ago(min), id: over.id ?? crypto.randomUUID(), ...over });
tables.app_rr_moves.push(...R.moveRows([move(50, 'purchase_in', 96), move(40, 'transfer_out', 48, { source: 'Kebab' }), move(70, 'transfer_out', 24), move(30, 'transfer_out', 240, { zone_name: 'Minibar' }), move(20, 'adjustment', -90)]));
r = await call('GET', '');
assert.deepEqual([row(r).have, row(r).count.came, row(r).count.went], [6, 4, 2], '4 counted, 4 came, 2 left: 6. An older movement, the minibar and a correction change nothing');
// What this app did after the last read of the movements, and never twice.
tables.app_rr_receipts.push({ id: 'a', status: 'saved', mode: 'real', zone: MAIN, saved_at: ago(2), lines: [{ item: 'Cola', unit: 'set', qty: 1 }] }, { id: 'b', status: 'saved', mode: 'real', zone: MAIN, saved_at: ago(50), lines: [{ item: 'Cola', unit: 'set', qty: 4 }] }, { id: 'c', status: 'saved', mode: 'practice', zone: MAIN, saved_at: ago(2), lines: [{ item: 'Cola', unit: 'set', qty: 9 }] });
tables.app_rr_transfers.push({ id: 'a', status: 'moved', mode: 'real', from_zone: MAIN, to_zone: 'Kebab', moved_at: ago(1), lines: [{ item: 'Cola', unit: 'piece', qty: 12 }] }, { id: 'b', status: 'draft', mode: 'real', from_zone: MAIN, to_zone: 'Kebab', moved_at: ago(1), lines: [{ item: 'Cola', unit: 'set', qty: 9 }] });
r = await call('GET', ''); assert.equal(row(r).have, 6.5, 'a receipt saved a minute ago counts, half a set left, and practice or a draft does not');
// A counted item is ordered even when Ricotta Restaurant can't be read; one nobody counted is not.
tables.app_rr_catalog[0].data.stockAt = ago(600); tables.app_rr_catalog[0].updated_at = ago(600); tables.app_rr_transfers.push({ id: 'z', status: 'moved', mode: 'real', from_zone: MAIN, to_zone: 'Kebab', moved_at: ago(1), lines: [{ item: 'Cola', unit: 'set', qty: 5 }] });
r = await call('GET', ''); assert.deepEqual([r.b.stale, row(r).have, row(r).order, r.b.orders[0]?.lines[0].qty], [true, 1.5, 5, 5]);
const counts = tables.app_stock_counts; tables.app_stock_counts = []; r = await call('GET', ''); assert.deepEqual([row(r).old, row(r).order, r.b.orders.length], [true, 0, 0], 'an old number nobody counted orders nothing'); tables.app_stock_counts = counts;
// Rico: "I have 4 sets of cola, warn me below 4 and keep 6" shows a card, only for people who manage items; nothing is saved by it.
{
  const { _internals: I } = await import('../supabase/functions/api/assistant.ts'), cards = [], saved = tables.app_stock_counts.length, asked = { items: [{ item_id: 'cola', in_stock: 4, warn_below: 4, always_keep: 6 }] };
  assert.equal((await I.proposeStockLevel(db, { full: false, roles: ['assistant'] }, asked, (e) => cards.push(e))).error, 'no_access'); assert.equal(cards.length, 0);
  for (const who of [{ full: true, roles: [] }, { full: false, roles: ['catalog'] }]) assert.equal((await I.proposeStockLevel(db, who, asked, (e) => cards.push(e))).shown, true);
  const p = cards[0].proposal; assert.deepEqual([cards.length, p.kind, p.entries[0].count, p.entries[0].warn, p.entries[0].keep], [2, 'stock_level', 4, 4, 6]);
  assert.equal(tables.app_stock_counts.length, saved, 'nothing saved before Save is tapped');
}
// The trail, a recount that says how far off it was, and taking it back.
let t = (await call('GET', '/item/cola/trail')).b; assert.deepEqual(t.moves.map((m) => [m.kind, m.qty, m.other]), [['transfer_out', -2, 'Kebab'], ['purchase_in', 4, null]]);
r = await call('POST', '/item/cola/count', { qty: 1, loose: 6 }); assert.deepEqual([row(r).have, tables.app_stock_counts[1].expected_base], [1.25, 36], 'one set and 6 pieces');
assert.deepEqual(logs.at(-1), ['item', 'Cola', [{ k: 'stockCount', from: '1.5 set', to: '1.25 set' }]]);
r = await call('DELETE', '/item/cola/count'); assert.equal(row(r).have, 1.5, 'back to the count before');
// Linked to something else since: the old count says nothing.
tables.app_items[0].stock_items = ['Cola', 'Cola Zero']; tables.app_rr_catalog[0].data.titems.push({ ...cola(24), name: 'Cola Zero' });
r = await call('GET', ''); assert.equal(row(r).count.recount, 'changed'); tables.app_items[0].stock_items = ['Cola'];
// More left than there ever was: zero, and a person is asked to count.
const c = L.withCounts([{ id: 'x', stock_items: ['Cola'] }], new Map([['Cola', cola(0)]]), [{ item_id: 'x', counted_at: ago(9), account: 'rozha', base_qty: 24, base: 'piece', stock_items: ['Cola'], came: 0, went: 48 }], []);
assert.deepEqual([c.info.get('x').recount, c.info.get('x').base, c.titems.get('Cola').stock[MAIN], c.titems.get('Cola').stock.Minibar], ['below', 0, 0, 240]);
// How fast it goes, and a level to start from: only when there is enough to say it.
assert.equal(S.perDay([{ item: 'Cola', went: 96, days: 2, first_at: dayAgo(20) }], NOW).size, 0); assert.equal(S.perDay([{ item: 'Cola', went: 96, days: 6, first_at: dayAgo(3) }], NOW).size, 0);
assert.equal(S.perDay([{ item: 'Cola', went: 280, days: 9, first_at: dayAgo(28) }], NOW).get('Cola'), 10);
assert.deepEqual([L.suggest(1.5, 3), L.suggest(.1, 7), L.suggest(0, 3)], [{ warn: 3, keep: 8 }, { warn: 1, keep: 2 }, null]);
const inv = (d) => ({ supplier_name: 'P', entry_date: d }), P = new Map([['P', 's1']]);
assert.equal(S.deliveryGaps(['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-12'].map(inv), P).get('s1'), 2); assert.equal(S.deliveryGaps(['2026-12-01', '2026-12-03'].map(inv), P).size, 0);
// The same movement read twice stays one, and only real ones move the count.
const rows = R.moveRows([move(1, 'waste', 3), move(1, 'transfer_in', 3), move(1, 'transfer_out', -3), move(1, 'x', 0), move(1, 'recount', 5)]);
assert.deepEqual(rows.map((m) => [m.delta, m.physical]), [[-3, true], [3, true], [-3, true], [5, false]]);
console.log('Stock counts PASS: a level saves through the real route, counted once, receipts add, transfers take away, never twice, the minibar never counts, works without Ricotta Restaurant, trail, recount, undo, use per day, suggested levels');
