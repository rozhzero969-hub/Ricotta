// Watching Rico from another device (supabase/functions/api/rico-frames.ts): Rico sends pictures only while
// someone watches, the newest one reaches the viewer once, nothing is kept when nobody watches, bad
// pictures and pointers are refused, and the viewer hears whether Rico is on.
import assert from 'node:assert/strict';
import { remoteWatch, frameHelperRoute } from '../supabase/functions/api/rico-frames.ts';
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
    then(res, rej) { if (patch && notNull.every((k) => target[k] != null)) Object.assign(target, patch); return Promise.resolve({ data: null, error: null }).then(res, rej); },
  };
  return q;
} };
const ctx = { db, json: (v, s = 200) => ({ status: s, body: v }), fail: (c, s = 400) => ({ status: s, body: { error: c } }) };
const JPEG = '/9j/' + 'A'.repeat(200);

// Nobody watching: Rico's picture is not kept, and he is told to stop sending.
let r = await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { image: JPEG, pointer: '0.5,0.5,point' });
assert.equal(r.body.wanted, false); assert.equal(row.image, null);
r = await frameHelperRoute(ctx, 'POST', 'helper/watch/wait', { wait: 0 });
assert.equal(r.body.wanted, false);
// Someone opens the window on the PC: Rico hears it and sends.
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
// Bad pictures and pointers.
assert.equal((await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { image: 'iVBORw0KGgo' })).body.error, 'invalid_photo', 'only JPEG');
assert.equal((await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { image: '/9j/' + 'A'.repeat(700_000) })).body.error, 'invalid_photo', 'not too big');
await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { image: JPEG, pointer: '<script>' });
assert.equal(row.pointer, '', 'a strange pointer is dropped');
// The viewer leaves: the next picture is not kept and the stored one is cleared.
row.wanted_at = new Date(Date.now() - 10_000).toISOString();
r = await frameHelperRoute(ctx, 'POST', 'helper/watch/frame', { image: JPEG });
assert.equal(r.body.wanted, false); assert.equal(row.image, null, 'cleared when nobody watches');
// Rico off: the viewer is told.
helper.last_seen = null;
assert.equal((await remoteWatch(ctx, {})).body.online, false);
console.log('Rico frames PASS: sent only while watched, newest picture once, cleared when nobody watches, only JPEG and plain pointers, Rico on or off said');

await import('./rico-watch-recovery-smoke.mjs');
