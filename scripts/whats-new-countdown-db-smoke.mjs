// Exercise the installed migration against a disposable PostgreSQL (PGlite) database.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const dir = new URL('../supabase/migrations/', import.meta.url);
const migration = (await readdir(dir)).find(name => name.endsWith('_whats_new_countdown.sql'));
assert.ok(migration, 'countdown migration exists');
const db = new PGlite();
const route = async (actor, action, expected = null, endsAt = null) => (await db.query(
  'select public.app_internal_whats_new_countdown($1, $2, $3, $4) as result',
  [actor, action, expected, endsAt],
)).rows[0].result;
try {
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(await readFile(new URL(migration, dir), 'utf8'));
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    await assert.rejects(() => route('rozha', 'read'), /permission denied/);
    await assert.rejects(() => db.query('select * from public.app_whats_new_countdown'), /permission denied/);
    await db.exec('reset role');
  }
  assert.equal((await db.query("select relrowsecurity from pg_class where oid = 'public.app_whats_new_countdown'::regclass")).rows[0].relrowsecurity, true);
  await db.exec('set role service_role');
  assert.equal((await route('rozha', 'read')).countdown, null);
  assert.equal((await route('yunis', 'read')).canManage, false);
  assert.deepEqual(await route(null, 'read'), { error: 'forbidden' });
  assert.deepEqual(await route('ahmad', 'set', null, '2065-07-01T12:00:00.000Z'), { error: 'forbidden' });
  assert.deepEqual(await route('rozha', 'set', null, '2065-07-01T12:00:00.000Z'), { error: 'invalid_countdown' });
  assert.deepEqual(await route('rozha', 'set', null, new Date(Date.now() - 1000).toISOString()), { error: 'invalid_countdown' });
  assert.deepEqual(await route('rozha', 'set', null, 'infinity'), { error: 'invalid_countdown' });

  const deadline = new Date(Date.now() + 156_543).toISOString();
  const created = await route('rozha', 'set', null, deadline);
  assert.equal(created.canManage, true);
  assert.equal(new Date(created.countdown.endsAt).toISOString(), deadline);
  assert.equal(Date.parse(created.countdown.endsAt) - Date.parse(created.serverNow), created.countdown.durationMs);
  assert.deepEqual(Object.keys(created.countdown).sort(), ['durationMs','endsAt','version']);
  assert.equal((await route('ahmad', 'read')).countdown.version, created.countdown.version);
  assert.deepEqual(await route('rozha', 'set', null, deadline), { error: 'countdown_changed' });
  assert.deepEqual(await route('yunis', 'remove', created.countdown.version), { error: 'forbidden' });

  const replacement = await route('rozha', 'set', created.countdown.version, new Date(Date.now() + 678_905).toISOString());
  assert.notEqual(replacement.countdown.version, created.countdown.version);
  assert.deepEqual(await route('rozha', 'remove', created.countdown.version), { error: 'countdown_changed' });
  // Expiry is automatic for viewers, but Admin can still reset the original duration.
  await db.exec("update public.app_whats_new_countdown set ends_at = now() - interval '1 second'");
  assert.equal((await route('yunis', 'read')).countdown, null);
  assert.equal((await route('rozha', 'read')).countdown.version, replacement.countdown.version);
  const restarted = await route('rozha', 'reset', replacement.countdown.version);
  assert.notEqual(restarted.countdown.version, replacement.countdown.version);
  assert.equal(restarted.countdown.durationMs, replacement.countdown.durationMs);
  assert.equal(Date.parse(restarted.countdown.endsAt) - Date.parse(restarted.serverNow), replacement.countdown.durationMs);
  assert.equal((await route('rozha', 'remove', restarted.countdown.version)).countdown, null);
  assert.equal((await route('ahmad', 'read')).countdown, null);
  assert.ok((await route('rozha', 'set', null, deadline)).countdown.version);
} finally {
  await db.close();
}
console.log("What's New countdown database smoke checks passed.");
