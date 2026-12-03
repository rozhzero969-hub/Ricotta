// Watching Ricotta Assistant from another device (supabase/functions/api/rico-frames.ts): Ricotta Assistant sends pictures only while
// someone watches, the newest one reaches the viewer once, nothing is kept when nobody watches, bad
// pictures and pointers are refused, and the viewer hears whether Ricotta Assistant is on.
import assert from 'node:assert/strict';
import { remoteWatch, frameHelperRoute } from '../supabase/functions/api/rico-frames.ts';
import { remoteFrameBody } from '../helper/watch.mjs';
globalThis.Deno ??= { env: { get: () => undefined } };
const row = { id: true, seq: 0, image: null, pointer: null, at: null, wanted_at: null };
const helper = { id: true, last_seen: new Date().toISOString(), signed_in: true };
const db = { from(t) {
  const target = t === 'app_rico_frames' ? row : helper;
  let patch = null; const notNull = [];
  const q = {
    select() { return q; }, eq() { return q; }, not(k) { notNull.push(k); return q; },
    update(p) { patch = p; return q; },
    maybeSingle() { if (patch && notNull.every((k) => target[k] != null)) Object.assign(target, patch); return Promise.resolve({ data: { ...target }, error: null }); },
    then(res, rej) { const hit = patch && notNull.every((k) => target[k] != null); if (hit) Object.assign(target, patch); return Promise.resolve({ data: hit ? [{ ...target }] : [], error: null }).then(res, rej); },
  };
  return q;
} };
const ctx = { db, json: (v, s = 200) => ({ status: s, body: v }), fail: (c, s = 400) => ({ status: s, body: { error: c } }) };
const JPEG = '/9j/' + 'A'.repeat(200);

// Nobody watching: Ricotta Assistant's picture is not kept, and he is told to stop sending.
let r = await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { image: JPEG, pointer: '0.5,0.5,point' });
assert.equal(r.body.wanted, false); assert.equal(row.image, null);
r = await frameHelperRoute(ctx, 'POST', 'helper/watch/wait', { wait: 0 });
assert.equal(r.body.wanted, false);
// Someone opens the window on the PC: Ricotta Assistant hears it and sends.
let v = await remoteWatch(ctx, { since: null });
assert.equal(v.body.online, true); assert.equal(v.body.fresh, false);
r = await frameHelperRoute(ctx, 'POST', 'helper/watch/wait', { wait: 0 });
assert.equal(r.body.wanted, true);
r = await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { image: JPEG, pointer: '0.4514,0.1235,type' });
assert.equal(r.body.wanted, true); assert.equal(row.seq, 1);
v = await remoteWatch(ctx, { since: 0 });
assert.equal(v.body.image, JPEG); assert.equal(v.body.pointer, '0.4514,0.1235,type'); assert.equal(v.body.seq, 1);
v = await remoteWatch(ctx, { since: 1 });
assert.equal(v.body.image, undefined, 'the same picture is not sent twice');
// The screen has not changed: Ricotta Assistant says "same" (no picture), the viewer is told its picture is still current
// and the picture is not sent (or read from the database) again.
let reads = 0; const realFrom = db.from; db.from = (t) => { const q = realFrom(t); const sel = q.select; q.select = (cols) => { if (t === 'app_rico_frames' && /image/.test(cols ?? '')) reads++; return sel(cols); }; return q; };
row.at = new Date(Date.now() - 3_000).toISOString();
r = await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { same: true });
assert.deepEqual(r.body, { wanted: true }); assert.equal(row.seq, 1, 'same picture, same number');
assert.ok(Date.now() - Date.parse(row.at) < 1000, 'still live');
v = await remoteWatch(ctx, { since: 1 });
assert.equal(v.body.still, true); assert.equal(v.body.image, undefined);
assert.equal(reads, 0, 'the picture is not read from the database when the viewer has it');
v = await remoteWatch(ctx, { since: null });
assert.equal(v.body.image, JPEG, 'a new viewer still gets the picture'); assert.equal(reads, 1);
db.from = realFrom;
// "Same" with no picture kept (cleared): Ricotta Assistant is asked to send a full one.
const keep = row.image; row.image = null;
r = await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { same: true });
assert.equal(r.body.resend, true); row.image = keep;
// Ricotta Assistant's side: a picture only when the screen or his hand moved, and again every 20 s.
const pic = Buffer.from('screen one'), t0 = 1_000_000;
assert.deepEqual(remoteFrameBody(null, null, t0), { image: '' });
const first = remoteFrameBody({ image: pic, pointer: '0.5,0.5' }, null, t0);
assert.equal(first.image, pic.toString('base64'));
const sent = { image: pic, pointer: '0.5,0.5', at: t0 };
assert.deepEqual(remoteFrameBody({ image: Buffer.from('screen one'), pointer: '0.5,0.5' }, sent, t0 + 300), { same: true }, 'unchanged: no picture');
assert.ok(remoteFrameBody({ image: Buffer.from('screen two'), pointer: '0.5,0.5' }, sent, t0 + 300).image, 'screen changed');
assert.ok(remoteFrameBody({ image: pic, pointer: '0.6,0.5' }, sent, t0 + 300).image, 'hand moved');
assert.ok(remoteFrameBody({ image: pic, pointer: '0.5,0.5' }, sent, t0 + 20_000).image, 'sent again every 20 s');
// Bad pictures and pointers.
assert.equal((await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { image: 'iVBORw0KGgo' })).body.error, 'invalid_photo', 'only JPEG');
assert.equal((await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { image: '/9j/' + 'A'.repeat(700_000) })).body.error, 'invalid_photo', 'not too big');
await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { image: JPEG, pointer: '<script>' });
assert.equal(row.pointer, '', 'a strange pointer is dropped');
// The viewer leaves: the next picture is not kept and the stored one is cleared.
row.wanted_at = new Date(Date.now() - 10_000).toISOString();
r = await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { image: JPEG });
assert.equal(r.body.wanted, false); assert.equal(row.image, null, 'cleared when nobody watches');
// Ricotta Assistant off: the viewer is told.
helper.last_seen = null;
assert.equal((await remoteWatch(ctx, {})).body.online, false);
console.log('Ricotta Assistant frames PASS: sent only while watched, unchanged screens not sent or read again, newest picture once, cleared when nobody watches, only JPEG and plain pointers, Ricotta Assistant on or off said');

await import('./rico-watch-recovery-smoke.mjs');
