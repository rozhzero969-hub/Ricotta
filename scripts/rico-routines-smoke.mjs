// Rico's routines (supabase/functions/_shared/routines.ts): checked input, the due-time rule, once a
// Baghdad day even with two ticks at once, roles, the usual order from real past orders, and that a
// prepared order only ever lands in the person's own inbox (nothing is sent to a supplier or saved as an order).
import assert from 'node:assert/strict';
import * as R from '../supabase/functions/_shared/routines.ts';

// Input
assert.equal(R.cleanRoutine({ kind: 'remind', text: 'Do the transfers', time: '09:00' }).value.days.length, 7, 'days default to every day');
assert.equal(R.cleanRoutine({ kind: 'remind', text: 'x', time: '9:00' }).error, 'time');
assert.equal(R.cleanRoutine({ kind: 'remind', text: 'x', time: '24:00' }).error, 'time');
assert.equal(R.cleanRoutine({ kind: 'remind', text: '  ', time: '09:00' }).error, 'text');
assert.equal(R.cleanRoutine({ kind: 'remind', text: 'x', time: '09:00', days: [7] }).error, 'days');
assert.equal(R.cleanRoutine({ kind: 'prepare_order', text: 'x', time: '07:00' }).error, 'suppliers', 'a prepared order needs a supplier');
assert.equal(R.cleanRoutine({ kind: 'send_order', text: 'x', time: '07:00' }).error, 'kind', 'there is no kind that sends');
assert.deepEqual(R.cleanRoutine({ kind: 'remind', text: 'x', time: '07:00', supplier_ids: ['s1'] }).value.supplier_ids, [], 'a reminder keeps no suppliers');

// Due
const base = { id: 'r1', account: 'yunis', kind: 'remind', text: 'Do the transfers', supplier_ids: [], time: '09:00', days: [0, 1, 2, 3, 4, 5, 6], enabled: true, last_run_day: null, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z' };
const now = (minutes, date = '2026-11-14', weekday = 6) => ({ date, minutes, weekday });
assert.equal(R.isDue(base, now(8 * 60 + 59)), false, 'not before its time');
assert.equal(R.isDue(base, now(9 * 60)), true, 'at its time');
assert.equal(R.isDue(base, now(11 * 60 + 59)), true, 'a missed tick still runs it within 3 hours');
assert.equal(R.isDue(base, now(12 * 60)), false, 'never more than 3 hours late');
assert.equal(R.isDue({ ...base, last_run_day: '2026-11-14' }, now(9 * 60 + 5)), false, 'once a day');
assert.equal(R.isDue({ ...base, enabled: false }, now(9 * 60 + 5)), false, 'switched off');
assert.equal(R.isDue({ ...base, days: [0] }, now(9 * 60 + 5)), false, 'not one of its days');
assert.equal(R.isDue({ ...base, updated_at: '2026-11-14T07:30:00Z' }, now(10 * 60 + 40)), false, 'made after today\'s time (10:30 Baghdad): starts next time');

// What a prepared order holds: worked out by the order levels on the server, never from past orders.
const READY = [{ itemId: 'basil', qty: 3, unitId: 'kg' }, { itemId: 'tom', qty: 12, unitId: 'crate' }];
const prepared = (over = {}) => async () => ({ suppliers: new Map([['s1', 'Erbil Veg Market']]), orders: [{ supplierId: 's1', why: null, held: false, blocked: [], lines: READY, ...over }] });

// Runner, with a small fake database
function fakeDb(rows) {
  const writes = [];
  const db = { writes, from(table) {
    const f = []; let patch = null, upsert = null;
    const q = {
      select() { return q; }, limit() { return q; },
      eq(k, v) { f.push((r) => r[k] === v); return q; },
      or(expr) { const day = expr.split('neq.')[1]; f.push((r) => r.last_run_day == null || r.last_run_day !== day); return q; },
      update(p) { patch = p; return q; },
      upsert(list) { upsert = list; writes.push({ table, rows: list }); return q; },
      then(res, rej) {
        if (upsert) return Promise.resolve({ error: null }).then(res, rej);
        const hit = (table === 'app_rico_routines' ? rows : []).filter((r) => f.every((fn) => fn(r)));
        if (patch) { hit.forEach((r) => Object.assign(r, patch)); writes.push({ table, patch }); }
        return Promise.resolve({ data: hit.map((r) => ({ ...r })), error: null }).then(res, rej);
      },
    };
    return q;
  } };
  return db;
}
const pushes = [];
const deps = (over = {}) => ({
  now: now(9 * 60 + 2), canUse: () => true,
  prepare: prepared(),
  notify: async (account, words, tag) => { pushes.push({ account, words, tag }); },
  ...over,
});
const rows = [{ ...base }, { ...base, id: 'r2', account: 'rozha', kind: 'prepare_order', text: 'Veg order', supplier_ids: ['s1'], time: '09:00' }];
const db = fakeDb(rows);
const first = await R.runRoutines(db, deps());
assert.equal(first.length, 2, 'both ran');
assert.equal(pushes.length, 2);
assert.deepEqual(pushes.map((p) => p.account).sort(), ['rozha', 'yunis'], 'each push goes only to the routine\'s own person');
const order = db.writes.find((w) => w.rows?.[0]?.kind === 'routine_order').rows[0];
assert.equal(order.account, 'rozha');
assert.deepEqual(order.payload.lines, READY, 'the lines ride with the message, each in its own unit');
assert.ok(db.writes.every((w) => ['app_rico_routines', 'app_rico_inbox'].includes(w.table)), 'nothing but the routine and the inbox is written: no order, nothing to a supplier');
assert.match(pushes.find((p) => p.account === 'rozha').words.en, /today's order is ready to check/);
const again = await R.runRoutines(db, deps({ now: now(9 * 60 + 3) }));
assert.deepEqual(again, { skipped: 'nothing due' }, 'a second tick the same day does nothing');
assert.equal(pushes.length, 2);

// Nothing to order, no levels, an old stock read or items he can't count: he says which, and prepares nothing.
for (const [why, words] of [['fine', /nothing to order/], ['levels', /no order levels/], ['stale', /not been read recently/], ['blocked', /can't be counted/]]) {
  const d = fakeDb([{ ...rows[1], id: 'why-' + why, last_run_day: null }]);
  await R.runRoutines(d, deps({ prepare: prepared({ why, lines: [] }) }));
  const said = d.writes.filter((w) => w.table === 'app_rico_inbox').flatMap((w) => w.rows);
  assert.equal(said.some((r) => r.kind === 'routine_order'), false, why + ': no order is made up'); assert.match(said[0].body_en, words);
}
// The stock can't be read just now: nothing is said, and the routine is tried again on the next tick.
{ const row = { ...rows[1], id: 'later', last_run_day: null }, d = fakeDb([row]);
  await R.runRoutines(d, deps({ prepare: async () => { throw new Error('down'); } }));
  assert.equal(row.last_run_day, null); assert.equal(d.writes.some((w) => w.table === 'app_rico_inbox'), false); }

// Rico's own message (written when it was saved) is what comes, in each language; without it, the plain words.
const msg = { en: 'Time to do the transfers, Yunis. The kitchen is waiting.', ku: 'کاتی گواستنەوەکانە، یونس.', ar: 'حان وقت التحويلات يا يونس.' };
const db5 = fakeDb([{ ...base, id: 'r5', message: msg }]);
const p5 = pushes.length;
await R.runRoutines(db5, deps());
assert.deepEqual(pushes.slice(p5)[0].words, msg, 'Rico\'s written message is sent');
assert.equal(db5.writes.find((w) => w.rows?.[0]?.kind === 'routine').rows[0].body_ku, msg.ku);
assert.match(pushes[0].words.en, /^Reminder: /, 'no message: the plain words');
const { cleanWords } = await import('../supabase/functions/api/routine-words.ts');
assert.deepEqual(cleanWords(msg), msg);
assert.equal(cleanWords({ en: 'Hi', ku: 'Hi', ar: 'مرحبا' }), null, 'Kurdish must be in Kurdish');
assert.equal(cleanWords({ en: 'x'.repeat(200), ku: 'ک', ar: 'ع' }), null, 'too long');
assert.equal(cleanWords({ en: 'Send the order \u2014 now', ku: 'ک', ar: 'ع' }).en, 'Send the order , now'.replace(' ,', ','), 'no long dashes');

// Roles: someone who lost Rico (or History, for prepared orders) gets nothing.
const db2 = fakeDb([{ ...base, id: 'r3' }]);
assert.deepEqual(await R.runRoutines(db2, deps({ canUse: () => false })), { skipped: 'nothing due' });
assert.equal(db2.writes.length, 0, 'a routine without access is not even claimed');

// Two ticks at the same moment: both see it due, only the one that claims it first runs it.
const db3 = fakeDb([{ ...base, id: 'r4' }]);
const before = pushes.length;
await Promise.all([R.runRoutines(db3, deps()), R.runRoutines(db3, deps())]);
assert.equal(pushes.length - before, 1, 'never twice');
// One-off reminders: "in 30 seconds", "at 17:00", "tomorrow at 9"; fired once, then removed.
const T0 = Date.parse('2026-11-14T11:00:00Z');   // 14:00 Baghdad
assert.equal(R.whenOnce({ in_seconds: 30 }, T0), T0 + 30000);
assert.equal(R.whenOnce({ at: '17:00' }, T0), Date.parse('2026-11-14T14:00:00Z'), 'later today');
assert.equal(R.whenOnce({ at: '09:00' }, T0), Date.parse('2026-11-15T06:00:00Z'), 'a time already passed means tomorrow');
assert.equal(R.whenOnce({ at: '2026-11-15 09:00' }, T0), Date.parse('2026-11-15T06:00:00Z'));
assert.ok(R.whenOnce({ in_seconds: 3 }, T0).error && R.whenOnce({ at: 'soon' }, T0).error && R.whenOnce({ at: '2026-11-13 09:00' }, T0).error, 'too soon, unclear or past is refused');
const once = R.cleanRoutine({ kind: 'remind', text: 'Do the transfers', run_at: T0 + 30000 }, T0).value;
assert.equal(once.time, '14:00'); assert.equal(once.run_at, new Date(T0 + 30000).toISOString());
assert.equal(R.cleanRoutine({ kind: 'prepare_order', text: 'x', run_at: T0 + 60000, supplier_ids: ['s1'] }, T0).error, 'when', 'only reminders are one-off');
const oneRow = { ...base, id: 'o1', ...once, last_run_day: null };
assert.equal(R.isDue(oneRow, now(14 * 60), T0), false, 'not before its moment');
assert.equal(R.isDue(oneRow, now(14 * 60 + 1), T0 + 31000), true, 'due once its moment has come');
const db4 = fakeDb([oneRow]);
db4.from = ((orig) => (table) => { const q = orig.call(db4, table); q.delete = () => { db4.writes.push({ table, deleted: true }); oneRow.gone = true; return q; }; return q; })(db4.from);
const p0 = pushes.length;
await R.runRoutines(db4, deps({ now: now(14 * 60 + 1), nowMs: T0 + 31000 }));
assert.equal(pushes.length - p0, 1, 'the one-off reminder came');
assert.ok(db4.writes.some((w) => w.deleted), 'and was removed');
assert.deepEqual(await R.runRoutines(db4, deps({ now: now(14 * 60 + 2), nowMs: T0 + 91000 })), { skipped: 'nothing due' }, 'never twice');
// The 'ask' kind: a question Rico asks for you at its time; it lands in your own inbox as routine_ask.
assert.equal(R.cleanRoutine({ kind: 'ask', text: 'Which items are low?', time: '08:00' }).value.kind, 'ask');
assert.equal(R.cleanRoutine({ kind: 'ask', text: 'x', run_at: T0 + 60000 }, T0).value.run_at, new Date(T0 + 60000).toISOString(), 'an ask can be one-off');
const askDb = fakeDb([{ ...base, id: 'a1', kind: 'ask', text: 'Which items are low?' }]);
const p1 = pushes.length;
await R.runRoutines(askDb, deps());
const askNote = askDb.writes.find((w) => w.table === 'app_rico_inbox').rows[0];
assert.equal(askNote.kind, 'routine_ask'); assert.equal(askNote.account, 'yunis');
assert.deepEqual(askNote.payload, { question: 'Which items are low?' }, 'the question rides with the message');
assert.equal(pushes.length - p1, 1, 'and a push');
// A transient push failure does not consume the reminder for the entire day.
const retryRow = {...base,id:'retry',last_run_day:null};
const retryDB = fakeDb([retryRow]);
await R.runRoutines(retryDB,deps({notify:async()=>({sent:0,failed:1})}));
assert.equal(retryRow.last_run_day,null);
await R.runRoutines(retryDB,deps({notify:async()=>({sent:1,failed:0})}));
assert.ok(retryRow.last_run_day);
const retryTags = retryDB.writes.filter(x=>x.table==='app_rico_inbox').map(x=>x.rows[0].dedupe_key);
assert.equal(new Set(retryTags).size,1,'retry updates the same inbox delivery, never a second reminder');
console.log('Rico routines PASS: ask kind writes routine_ask with its question, one-off reminders (in seconds, at a time, tomorrow) fire once and go, checked input, due within 3 hours once a day, roles, prepared orders from the order levels, only the person\'s own inbox and push, never sent to a supplier');

const reviewAt = Date.parse('2026-11-14T06:02:00Z');
const reviewRow = {...rows[1], last_run_day:null, updated_at:'2026-11-14T05:59:30Z', whatsapp_review:true};
const deliveries = [];
const opted = fakeDb([{...reviewRow}]);
const reviewDeps = deps({
  nowMs:reviewAt,
  whatsappReview:async review=>{
    assert.ok(opted.writes.some(w=>w.rows?.[0]?.kind === 'routine_order'), 'the in-app draft is saved first');
    deliveries.push(review);
    return {status:'failed',error:'window_closed'};
  }
});
await Promise.all([R.runRoutines(opted,reviewDeps),R.runRoutines(opted,reviewDeps)]);
assert.equal(deliveries.length,1,'concurrent cron runs have a single winner');
assert.deepEqual(deliveries[0].lines,READY);
assert.equal(deliveries[0].day,'2026-11-14');
assert.match(opted.writes.flatMap(w=>w.rows ?? []).find(w=>w.dedupe_key.endsWith('|whatsapp-status')).body_en, /test number/);
assert.deepEqual(await R.runRoutines(opted,reviewDeps),{skipped:'nothing due'},'closed WhatsApp window cannot cause an automatic retry');

for (const [label,row,ch] of [
  ['existing unmarked routine', {...reviewRow,whatsapp_review:undefined}, {}],
  ['opted out', {...reviewRow,whatsapp_review:false}, {}],
  ['non-owner even with a bad DB record', {...reviewRow,account:'yunis'}, {}],
  ['newly enabled after the schedule time', {...reviewRow,updated_at:'2026-11-14T06:00:45Z'}, {}],
  ['at the five-minute boundary', {...reviewRow}, {now:now(9*60+5),nowMs:reviewAt+3*60000}],
  ['global switch off', {...reviewRow}, {whatsappReview:undefined}],
]){
  const fixture=fakeDb([row]);
  await R.runRoutines(fixture,{...reviewDeps,...ch});
  assert.ok(fixture.writes.some(w=>w.rows?.[0]?.kind === 'routine_order'),label+': normal draft still created');
}
assert.equal(deliveries.length,1,'only explicit timely opt-in reaches the callback');
console.log('Rico review schedules PASS: owner opt-in, late/edited skip, concurrent claim, retained draft, and private status');
