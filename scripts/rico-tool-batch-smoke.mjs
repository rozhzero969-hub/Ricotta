// Gemini's lookups in one turn (assistant.ts execTools): read-only lookups run together (at most
// TOOL_BATCH at once), anything that saves or proposes runs alone and in order, results and cards come
// back in the AI's order, a stopped reply starts nothing new, and a reply that saved something is never
// started again with another AI. Also the stop-aware pause. Fake tools with fixed delays, no AI calls.
import assert from 'node:assert/strict';
const { _internals: I } = await import('../supabase/functions/api/assistant.ts');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const log = [];
let running = 0, most = 0;
const fake = async (_db, w, name, a, emit) => {
  running++; most = Math.max(most, running); log.push('start ' + name + (a.n ?? ''));
  await wait(a.ms ?? 300);
  emit({ type: 'proposal', proposal: { id: name + (a.n ?? '') } });
  running--; log.push('end ' + name + (a.n ?? ''));
  return name === 'save_rule' ? { saved: true } : { result: name + (a.n ?? '') };
};
const W = () => ({ acted: false });

// A common question: three stock lookups (300 ms each). One after another took 900 ms; now about 300.
let t0 = performance.now(), cards = [];
const three = [1, 2, 3].map((n) => ({ name: 'stock_search', args: { n } }));
let out = await I.execTools(null, W(), three, (e) => cards.push(e.proposal.id), false, undefined, fake);
const together = performance.now() - t0;
assert.ok(together < 500, `three lookups together: ${Math.round(together)} ms`);
assert.deepEqual(out.map((o) => o.value.result), ['stock_search1', 'stock_search2', 'stock_search3'], 'results in the AI order');
assert.deepEqual(cards, ['stock_search1', 'stock_search2', 'stock_search3'], 'cards in the AI order');
// Slowest first: the cards still come in the AI's order.
cards = [];
await I.execTools(null, W(), [{ name: 'low_stock', args: { n: 1, ms: 300 } }, { name: 'low_stock', args: { n: 2, ms: 50 } }], (e) => cards.push(e.proposal.id), false, undefined, fake);
assert.deepEqual(cards, ['low_stock1', 'low_stock2']);
// Ten at once: never more than TOOL_BATCH running.
most = 0;
await I.execTools(null, W(), Array.from({ length: 10 }, (_, n) => ({ name: 'price_history', args: { n, ms: 40 } })), () => {}, false, undefined, fake);
assert.equal(most, I.TOOL_BATCH, `at most ${I.TOOL_BATCH} at once`);
// A save between lookups: the lookups before it finish first, it runs alone, then the ones after.
log.length = 0; most = 0;
const w = W();
await I.execTools(null, w, [{ name: 'stock_levels', args: { n: 1, ms: 60 } }, { name: 'stock_levels', args: { n: 2, ms: 60 } }, { name: 'save_rule', args: { ms: 60 } }, { name: 'stock_levels', args: { n: 3, ms: 60 } }], () => {}, false, undefined, fake);
const at = (x) => log.indexOf(x);
assert.ok(at('end stock_levels1') < at('start save_rule') && at('end stock_levels2') < at('start save_rule'), 'the save waits for the lookups before it');
assert.ok(at('end save_rule') < at('start stock_levels3'), 'and the lookup after it waits for the save');
assert.equal(w.acted, true, 'something was saved: this reply is never started again with another AI');
// Proposals and unknown tools are never run together.
assert.equal(I.READ_ONLY_TOOLS.has('propose_order_draft') || I.READ_ONLY_TOOLS.has('send_test_order') || I.READ_ONLY_TOOLS.has('propose_transfer_draft') || I.READ_ONLY_TOOLS.has('recipe_categories'), false);
// Stopped: nothing new starts.
log.length = 0;
const stop = new AbortController(); stop.abort();
out = await I.execTools(null, W(), three, () => {}, false, stop.signal, fake);
assert.equal(log.length, 0, 'a stopped reply starts no lookup');
assert.deepEqual(out.map((o) => o.value.error), ['stopped', 'stopped', 'stopped']);

// pause(): ends at once when already stopped, ends early when stopped during it, and leaves no stop
// listener behind when it ends by itself.
const c1 = new AbortController(); c1.abort();
t0 = performance.now(); await I.pause(5000, c1.signal); assert.ok(performance.now() - t0 < 50, 'already stopped: no wait');
const c2 = new AbortController(); setTimeout(() => c2.abort(), 30);
t0 = performance.now(); await I.pause(5000, c2.signal); assert.ok(performance.now() - t0 < 300, 'stopped during the wait: ends early');
const c3 = new AbortController(); let added = 0, removed = 0;
const sig = c3.signal, add = sig.addEventListener.bind(sig), rem = sig.removeEventListener.bind(sig);
sig.addEventListener = (...a) => { added++; return add(...a); }; sig.removeEventListener = (...a) => { removed++; return rem(...a); };
for (let n = 0; n < 5; n++) await I.pause(5, sig);
assert.equal(added, 5); assert.equal(removed, 5, 'every finished wait took its stop listener off');
console.log(`Gemini lookups PASS: three lookups in ${Math.round(together)} ms instead of about 900, results and cards in the AI order, at most ${I.TOOL_BATCH} at once, saves alone and in order, a save marks the reply as acted, a stopped reply starts nothing, the pause ends at once when stopped and cleans up after itself`);
