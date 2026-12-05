// Kept reads (supabase/functions/api/kept.ts, catalog.ts): the big lists are read once and then only
// their updated_at, until it changes; a copy just saved is used without reading it back; callers never
// share one object; a failed read is never kept; no time means no copy.
import assert from 'node:assert/strict';
import { keep, keptRead } from '../supabase/functions/api/kept.ts';
import { catalogRow, catalogStamp, CATALOG } from '../supabase/functions/api/catalog.ts';

// version: the lists' change counter (app_rr_versions 'catalog'); undefined: no counter (time only).
function fakeDb(row, version) {
  const reads = [];
  const db = { row, reads, version, from(table) {
    let cols = '';
    if (table === 'app_rr_versions') {
      const v = { select() { return v; }, eq() { return v; }, async maybeSingle() { return { data: db.version === undefined ? null : { n: db.version }, error: null }; } };
      return v;
    }
    const q = { select(c) { cols = c; return q; }, eq() { return q; },
      async maybeSingle() { reads.push(cols); return { data: db.row ? Object.fromEntries(cols.split(',').map((k) => [k, db.row[k]])) : null, error: null }; } };
    assert.equal(table, 'app_rr_catalog');
    return q;
  } };
  return db;
}

const t1 = '2026-11-30T08:00:00.000Z';
const db = fakeDb({ data: { items: [{ name: 'Cups' }] }, updated_at: t1 });
const a = await catalogRow(db);
const b = await catalogRow(db);
assert.deepEqual(a, b);
assert.deepEqual(db.reads, ['updated_at', 'data,updated_at', 'updated_at'], 'the full lists are read once while unchanged');
a.data.items.push({ name: 'changed by a caller' });
assert.equal((await catalogRow(db)).data.items.length, 1, 'a caller changing its copy never changes the kept one');

db.row = { data: { items: [] }, updated_at: '2026-11-30T08:05:00+00:00' };
db.reads.length = 0;
assert.equal((await catalogRow(db)).data.items.length, 0, 'a new updated_at reads again');
assert.deepEqual(db.reads, ['updated_at', 'data,updated_at']);

// Just saved by this server: used without reading back (a JS time and Postgres's form of it match).
const t2 = '2026-11-30T08:10:00.123Z';
keep(db, CATALOG, catalogStamp(t2), { data: { items: [{ name: 'Saved' }] }, updated_at: t2 });
db.row = { data: { items: [{ name: 'Saved' }] }, updated_at: '2026-11-30T08:10:00.123+00:00' };
db.reads.length = 0;
assert.equal((await catalogRow(db)).data.items[0].name, 'Saved');
assert.deepEqual(db.reads, ['updated_at'], 'the copy just saved is used');

// No updated_at: nothing kept.
const bare = fakeDb({ data: { items: [] } });
await catalogRow(bare); await catalogRow(bare);
assert.deepEqual(bare.reads, ['updated_at', 'data,updated_at', 'updated_at', 'data,updated_at']);

// With the change counter: the same stock read again (a new time, the same counter) is not read again;
// the kept copy gets the new time. A new counter reads again.
const vdb = fakeDb({ data: { items: [{ name: 'Cups' }], stockAt: '2026-11-30T09:00:00.000Z' }, updated_at: '2026-11-30T09:00:00+00:00' }, 4);
await catalogRow(vdb);
vdb.row = { data: { items: [{ name: 'Cups' }], stockAt: '2026-11-30T09:05:00.000Z' }, updated_at: '2026-11-30T09:05:00+00:00' };
vdb.reads.length = 0;
const again = await catalogRow(vdb);
assert.deepEqual(vdb.reads, ['updated_at'], 'only the time moved: the kept copy is used');
assert.equal(again.updated_at, '2026-11-30T09:05:00+00:00', 'with the newest read time');
assert.equal(again.data.stockAt, '2026-11-30T09:05:00.000Z');
vdb.version = 5; vdb.row = { data: { items: [] }, updated_at: '2026-11-30T09:10:00+00:00' };
vdb.reads.length = 0;
assert.equal((await catalogRow(vdb)).data.items.length, 0, 'the lists changed: read again');
assert.deepEqual(vdb.reads, ['updated_at', 'data,updated_at']);

// A failed read throws as before and is read again next time; a stamp that can't be read means a full read.
const other = {};
let n = 0;
await assert.rejects(keptRead(other, 'k', async () => 's', async () => { n++; throw new Error('down'); }));
assert.equal(await keptRead(other, 'k', async () => 's', async () => { n++; return 7; }), 7);
assert.equal(n, 2);
assert.equal(await keptRead(other, 'k', async () => { throw new Error('x'); }, async () => 8), 8);

console.log('Kept reads PASS: big lists read once while unchanged, the same stock read again not read again, copy just saved used, callers get their own copy, failed reads not kept, no time means no copy');
