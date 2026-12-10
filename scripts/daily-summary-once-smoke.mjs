// The evening check on Telegram (telegram.ts dailySummary) goes out once a day: two asks at the same
// moment (Gemini asking again after a lost answer) send one message; when Telegram refuses it, the day is
// given back and the next ask sends it; after it was sent, a restarted Gemini asking again gets "already".
import assert from 'node:assert/strict';
globalThis.Deno = { env: { get: (k) => (k === 'TELEGRAM_BOT_TOKEN' ? 'fixture-not-a-telegram-token-0000' : undefined) } };
const { dailySummary } = await import('../supabase/functions/api/telegram.ts');
let sent = 0, refuse = false, slow = 0;
globalThis.fetch = async () => {
  if (slow) await new Promise((r) => setTimeout(r, slow));
  if (refuse) return new Response(JSON.stringify({ ok: false, description: 'Bad Request' }), { status: 400 });
  sent++; return new Response(JSON.stringify({ ok: true, result: {} }));
};
console.error = () => {};
const rows = { app_rr_helper: [{ id: true, summary_day: '2026-12-09' }], app_tg_links: [{ account: 'rozha', chat_id: 7 }], app_tg_state: [], app_rr_receipts: [], app_rr_transfers: [] };
// Enough of the database client: eq / or (summary_day.eq.X or summary_day.is.null) filters, update ... select.
const from = (t) => {
  let op = 'select', patch = null; const f = [];
  const run = () => {
    const list = rows[t] ?? [], hit = list.filter((r) => f.every((x) => x(r)));
    if (op === 'update') { hit.forEach((r) => Object.assign(r, patch)); }
    return { data: hit.map((r) => ({ ...r })), error: null };
  };
  const q = {
    select() { return q; }, update(p) { op = 'update'; patch = p; return q; }, gte() { return q; }, in() { return q; },
    eq(k, v) { f.push((r) => r[k] === v); return q; },
    or(s) { const [, k, how, v] = s.match(/^(\w+)\.(eq|is)\.(.*)$/); f.push((r) => how === 'is' ? r[k] == null : r[k] === v); return q; },
    maybeSingle() { return Promise.resolve({ data: run().data[0] ?? null, error: null }); },
    then(res, rej) { return Promise.resolve(run()).then(res, rej); },
  };
  return q;
};
const db = { from };
// Two asks at once (the first's answer is slow, so Gemini asked again): one message.
slow = 50;
const [a, b] = await Promise.all([dailySummary(db), dailySummary(db)]);
slow = 0;
assert.equal(sent, 1, 'two asks at once: one message');
assert.deepEqual([a.sent, b.sent].sort(), [false, true]);
// Asked again later (a restarted Gemini): already sent today.
assert.equal((await dailySummary(db)).already, true);
assert.equal(sent, 1);
// Telegram refuses it: the day is given back, so the next ask sends it.
rows.app_rr_helper[0].summary_day = '2026-12-09';
refuse = true;
await assert.rejects(dailySummary(db));
assert.equal(rows.app_rr_helper[0].summary_day, '2026-12-09', 'not marked as sent');
refuse = false;
assert.equal((await dailySummary(db)).sent, true, 'the next ask sends it');
assert.equal(sent, 2);
console.log('Evening check PASS: two asks at once send one message, a later ask gets "already", a refused send is given back and sent on the next ask');
