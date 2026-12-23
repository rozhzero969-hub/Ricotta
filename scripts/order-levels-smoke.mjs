/* Order levels (supabase/functions/_shared/order-levels.js), prices and supplier scores (api/price-watch.ts).
   The amounts are exact: always keep, minus in stock, minus on the way, rounded up, in the buying format.
   Run: node scripts/order-levels-smoke.mjs */
import assert from 'node:assert/strict';
globalThis.Deno = { env: { get: () => '' } };
await import('../supabase/functions/_shared/order-levels.js');
const L = globalThis.RicottaOrderLevels;
const units = [{ id: 'piece', en: 'piece', ku: 'دانە', ar: 'قطعة' }, { id: 'set', en: 'set', ku: 'سێت', ar: 'طقم' }, { id: 'kg', en: 'kilo', ku: 'کیلۆ', ar: 'كيلو' }, { id: 'g', en: 'gram', ku: 'گرام', ar: 'غرام' }, { id: 'box', en: 'box' }];
const cola = { name: 'Cola', base: 'piece', count: { name: 'piece', factor: 1 }, buy: { name: 'set', factor: 24 }, stock: { 'Main Storage': 48, Bar: 24 } };
const now = Date.parse('2026-12-23T09:00:00Z'), today = '2026-12-23';
const base = { items: [{ id: 'cola', name: 'Cola', unit_id: 'piece', supplier_id: 's1', stock_item: 'Cola' }], units, titems: new Map([['Cola', cola]]),
  levels: [{ item_id: 'cola', warn: 4, keep: 6, zone: 'Main Storage', unit_id: 'set', pack: null }], busy: [], way: new Map(), minimums: new Map(), price: () => 500, stockAt: '2026-12-23T08:50:00Z', now, today, sentToday: new Set() };
const board = (over = {}) => L.board({ ...base, ...over });
const row = (over) => board(over).rows[0];

// Rozh's own example: fewer than 4 sets warns, there should be 6, 2 are left: order 4.
assert.deepEqual([row().have, row().order, row().state, row().unit], [2, 4, 'low', 'set'], '2 sets left of 6: 4 sets, in the buying format');
assert.deepEqual(board().orders[0].lines.map((l) => [l.qty, l.unitId, l.value]), [[4, 'set', 48000]]);
assert.equal(row({ way: new Map([['cola', { base: 24, since: today }]]) }).order, 3, 'what is on the way counts');
assert.equal(row({ way: new Map([['cola', { base: 48, since: today }]]) }).state, 'waiting', 'enough on the way: nothing more');
const stock = (n, z = 'Main Storage') => ({ titems: new Map([['Cola', { ...cola, stock: { [z]: n } }]]) });
assert.equal(row(stock(96)).state, 'ok', 'exactly at the warning level is enough');
assert.equal(row(stock(95)).order, 3, 'just under it: 3.96 sets left, rounded up');
assert.equal(row(stock(1)).order, 6, 'part of a set is a whole set');
assert.equal(row(stock(0)).order, 6);
assert.equal(row(stock(-30)).order, 6, 'a stock below zero never makes a bigger order');
assert.equal(row({ levels: [{ ...base.levels[0], zone: '*' }] }).have, 3, 'all storages together');
// Never a recipe unit, and never an order when something is missing.
assert.deepEqual(L.formats({ unit_id: 'g' }, { base: 'غرام', count: { name: 'كيلو', factor: 1000 }, buy: { name: 'غرام', factor: 1 } }, units).map((f) => f.unitId), ['kg'], 'grams are never a format');
assert.equal(L.unitFor('کيلو', units)?.id, 'kg', 'one spelling for ی/ي and ک/ك');
for (const [over, state] of [[{ items: [{ ...base.items[0], stock_item: null }] }, 'nolink'], [{ titems: new Map() }, 'gone'], [{ items: [{ ...base.items[0], available: false }] }, 'off'],
  [{ levels: [{ ...base.levels[0], unit_id: 'box' }] }, 'unit'], [{ titems: new Map([['Cola', { name: 'Cola', base: 'liter', stock: {} }]]) }, 'pack'],
  [{ way: new Map([['cola', { base: 0, unknown: { qty: 2 } }]]) }, 'way']]) {
  const b = board(over); assert.equal(b.rows[0].state, state); assert.deepEqual(b.orders, [], state + ': no order is made up');
}
assert.deepEqual([board({ stockAt: '2026-12-23T08:00:00Z' }).stale, board({ stockAt: '2026-12-23T08:00:00Z' }).orders, board({ stockAt: null }).stale], [true, [], true], 'an old or missing stock read orders nothing');
// Busy days raise both numbers, then stop by themselves.
const eid = [{ name: 'Eid', from_day: '2026-12-22', to_day: '2026-12-25', percent: 50 }];
assert.deepEqual([row({ busy: eid }).warnNow, row({ busy: eid }).keepNow, row({ busy: eid }).order], [6, 9, 7]);
assert.equal(row({ busy: eid, today: '2026-12-26' }).order, 4);
// No tiny orders: filled up with the same supplier's items that have room, otherwise held for a person.
const two = { items: [...base.items, { id: 'fanta', name: 'Fanta', unit_id: 'piece', supplier_id: 's1', stock_item: 'Fanta' }, { id: 'other', name: 'Other', unit_id: 'piece', supplier_id: 's2', stock_item: 'Fanta' }],
  titems: new Map([['Cola', cola], ['Fanta', { ...cola, name: 'Fanta', stock: { 'Main Storage': 120 } }]]), levels: [base.levels[0], { ...base.levels[0], item_id: 'fanta', keep: 8 }, { ...base.levels[0], item_id: 'other', keep: 8 }] };
const small = (amount) => board({ ...two, minimums: new Map([['s1', { amount, from: 'rozh' }]]) }).orders[0];
assert.deepEqual(small(60000).lines.map((l) => [l.itemId, l.qty, l.why]), [['cola', 4, 'low'], ['fanta', 3, 'fill']], 'only the same supplier fills it');
assert.equal(small(60000).held, false); assert.equal(small(200000).held, true, 'still too small: a person decides');
assert.equal(small(40000).lines.length, 1, 'big enough already: nothing added');
assert.equal(board({ ...two, price: () => null, minimums: new Map([['s1', { amount: 200000 }]]) }).orders[0].held, false, 'without prices the size is not judged');
// On the way: arrivals fill the oldest order first, only orders made before them, for 7 days.
const of = new Map([['cola', ['Cola']]]), way = (orders, arrivals) => L.onTheWay(orders.map((o) => ({ itemId: 'cola', factor: 24, ...o })), arrivals.map((a) => ({ item: 'Cola', ...a })), of, today).get('cola');
assert.equal(way([{ day: '2026-12-22', qty: 4 }], []).base, 96);
assert.equal(way([{ day: '2026-12-22', qty: 4 }], [{ day: '2026-12-23', base: 72 }]).base, 24, 'part of it came');
assert.equal(way([{ day: '2026-12-22', qty: 4 }], [{ day: '2026-12-23', base: 96 }]), undefined, 'all of it came');
assert.equal(way([{ day: '2026-12-22', qty: 4 }], [{ day: '2026-12-21', base: 96 }]).base, 96, 'an earlier delivery is another order');
assert.equal(way([{ day: today, qty: 1, at: '2026-12-23T08:00:00Z' }], [{ day: today, base: 24, at: '2026-12-23T06:00:00Z' }]).base, 24, 'this morning\'s receipt was before the order');
assert.equal(way([{ day: today, qty: 1, at: '2026-12-23T04:00:00Z' }], [{ day: today, base: 24, at: '2026-12-23T06:00:00Z' }]), undefined);
assert.equal(way([{ day: '2026-12-16', qty: 4 }], []), undefined, 'an order that never came stops counting after a week');
assert.equal(way([{ day: today, qty: 2, factor: null, unitId: 'box' }], []).unknown.qty, 2, 'a unit nobody can count is said, not guessed');
// What may be saved, and the suggestion to raise a level that ran out twice.
assert.deepEqual([L.clean({ warn: '4', keep: 6 }), L.clean({ warn: 7, keep: 6 }), L.clean({ warn: '', keep: 6 }), L.clean({ warn: 0, keep: 0 }), L.clean({ warn: -1, keep: 6 })], [{ warn: 4, keep: 6 }, null, null, null, null]);
assert.equal(L.raise({ warn: 4, keep: 6, out_days: ['2026-12-20'] }, today), null);
assert.deepEqual(L.raise({ warn: 4, keep: 6, out_days: ['2026-12-20', '2026-12-10', '2026-10-01'] }, today), { times: 2, warn: 5, keep: 8 });

// ---- The server's parts: who sells what, the smallest order, prices and scores ----
const S = await import('../supabase/functions/api/order-levels.ts'), P = await import('../supabase/functions/api/price-watch.ts');
const inv = (day, supplier, price, over = {}) => ({ id: day + supplier, entry_date: day, supplier_name: supplier, status: 'posted', currency: 'IQD', total: price * 10, lines: [{ item: 'Cola', unit: 'set', qty: 10, unit_cost: price, total: price * 10 }], read_at: day + 'T10:00:00Z', ...over });
const book = [inv('2026-12-01', 'Pepsi Erbil', 12000), inv('2026-12-08', 'Pepsi Erbil', 12000), inv('2026-12-15', 'Pepsi Erbil', 12000), inv('2026-12-20', 'Pepsi Erbil', 15000), inv('2026-12-10', 'Bazaar', 13000)];
const match = S.supplierMatch(book, base.items);
assert.equal(match.get('Pepsi Erbil'), 's1');
assert.equal(S.minimumsOf([], book.slice(0, 3), match).size, 0, 'under 4 deliveries nothing is worked out');
assert.deepEqual(S.minimumsOf([], book.slice(0, 4), match).get('s1'), { amount: 120000, from: 'deliveries' });
assert.deepEqual(S.minimumsOf([{ supplier_id: 's1', amount: 0 }], book, match).get('s1'), { amount: 0, from: 'rozh' }, 'her own number wins');
const prices = P.priceRows(book, base.titems, new Map([['Cola', ['Cola']]]))[0];
assert.deepEqual([prices.price, prices.was, prices.change, prices.unit, prices.supplier], [15000, 12000, 25, 'set', 'Pepsi Erbil']);
assert.deepEqual([prices.cheaper.supplier, prices.cheaper.price], ['Bazaar', 13000], 'who sold it for less');
const orders = ['2026-12-01', '2026-12-08', '2026-12-14'].map((day) => ({ day, supplierId: 's1', items: ['cola'] }));
const score = P.supplierScores(book, orders, base.items, base.titems, new Map([['s1', 'Pepsi']]), today).find((x) => x.supplierId === 's1');
assert.deepEqual([score.onTime, score.complete, score.score], [100, null, null], 'too little to judge: no number, never an estimate');
const w = P.riseWords([{ item: 'Cola', was: 12000, price: 15000, unit: 'set', up: 25, supplier: 'Pepsi' }]);
assert.ok(/12,000 → 15,000 IQD/.test(w.en) && w.ku && w.ar && !/—/.test(w.en + w.ku + w.ar));
console.log('Order levels PASS: exact amounts in the buying format, never grams or a guess, on the way, busy days, no tiny orders, smallest order, price rises, cheaper supplier, scores only when known');
