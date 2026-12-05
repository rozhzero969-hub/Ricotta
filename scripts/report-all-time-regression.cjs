// The report's "All time" (kitchen.js reportPeriod): archived months and this month counted the same way
// (orders per supplier, orders per item), items and suppliers added up by id (a renamed item stays one
// row), every sender counted, and this month's whole list used, not only its top few.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('all time adds archived months and this month by id, with every sender', () => {
  const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad', year: 'numeric', month: '2-digit' }).format(new Date());
  const at = (d) => `${month}-${d}T09:00:00+03:00`;
  const ctx = {
    console, Intl, Date, Math, Map, Set, Number, String, Array, Object, JSON,
    state: {
      lang: 'en', months: [], history: [],
      items: [{ id: 'milk', name: 'Milk (new name)' }, { id: 'eggs', name: 'Eggs' }],
      suppliers: [{ id: 'dairy', name: 'Dairy Co' }],
    },
    t: (k) => ({ noSupplier: 'No supplier', reportAllTime: 'All time', reportAllHint: () => '', reportGradeHint: () => '' })[k] ?? k,
    supplierName: (id) => ({ dairy: 'Dairy Co' })[id] || '',
    erbilDate: (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date(iso)),
    BAGHDAD_DAY: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad', year: 'numeric', month: '2-digit', day: '2-digit' }),
    formatIraqDateTime: () => '', intlLocale: () => 'en', esc: (s) => String(s),
    document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, body: { classList: { add() {}, remove() {}, toggle() {} } } },
    window: { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'kitchen.js'), 'utf8') + '\n;globalThis.__k={reportPeriod};', ctx);
  // An archived month without ids (as the first two were kept) and one with ids.
  ctx.state.months = [
    { month: '2026-10', orders: 3, activeDays: 3, lines: 6, byWeekday: [0, 1, 1, 1, 0, 0, 0], byPerson: { rozha: 2, yunis: 1 },
      suppliers: [{ name: 'Dairy Co', orders: 3, lines: 5 }], topItems: [{ name: 'Milk (new name)', times: 3 }, { name: 'Bread', times: 1 }] },
    { month: '2026-11', orders: 2, activeDays: 2, lines: 2, byWeekday: [0, 0, 1, 1, 0, 0, 0], byPerson: { ahmad: 2 },
      suppliers: [{ id: 'dairy', name: 'Dairy Old Name', orders: 2, lines: 2 }], topItems: [{ id: 'milk', name: 'Milk (old name)', times: 2 }] },
  ];
  // This month: one order with milk on two lines (counts once), eggs in six orders (beyond any top 5).
  const order = (d, by, items) => ({ date: at(d), by, entries: [{ supplierId: 'dairy', items }] });
  ctx.state.history = [order('01', 'rozha', [{ itemId: 'milk', name: 'Milk (new name)', qty: 1 }, { itemId: 'milk', name: 'Milk (new name)', qty: 1 }])];
  for (let i = 2; i < 8; i++) ctx.state.history.push(order(String(i).padStart(2, '0'), 'staff4', [{ itemId: 'eggs', name: 'Eggs', qty: 1 }]));
  const d = JSON.parse(JSON.stringify(ctx.__k.reportPeriod('all')));   // plain values (made in another realm)
  const top = Object.fromEntries(d.top.map((x) => [x.name, x.times]));
  assert.equal(top['Milk (new name)'], 3 + 2 + 1, 'one row for the renamed item; an order counts once');
  assert.equal(top.Eggs, 6);
  assert.equal(top['Milk (old name)'], undefined);
  assert.deepEqual(d.suppliers.map((x) => [x.name, x.n]), [['Dairy Co', 3 + 2 + 7]], 'orders per supplier, by id, today\'s name');
  assert.deepEqual(d.who, { rozha: 3, yunis: 1, ahmad: 2, staff4: 6 }, 'every sender');
  assert.equal(d.orders, 3 + 2 + 7);
});
