/* Copies of the big reads that change only every few minutes (Ricotta Restaurant's lists, the
   invoices), kept by this server while it stays warm. Before a kept copy is used, a tiny read asks the
   database whether it changed (its stamp: a time and a count, a few bytes), so an answer is never
   older than the database. Every big read counts against the project's data allowance (egress), and
   the lists alone are about 200 KB, read thousands of times a day, so most of that traffic goes away.
   A copy is kept per database client (tests each have their own), and every caller gets its own copy
   of the value, so one caller changing it never changes it for another. */
type Kept = { stamp: string; value: Promise<unknown> };
const kept = new WeakMap<object, Map<string, Kept>>();
const copy = <T>(v: T): T => (v === null || typeof v !== "object" ? v : structuredClone(v));

function store(db: object) {
  let m = kept.get(db);
  if (!m) { m = new Map(); kept.set(db, m); }
  return m;
}

/* stamp: the tiny read (null when it couldn't say: then the big read is done and nothing is kept).
   load: the big read. It throws as before; a failed read is never kept. */
export async function keptRead<T>(db: object, key: string, stamp: () => Promise<string | null>, load: () => Promise<T>): Promise<T> {
  const s = await stamp().catch(() => null);
  const m = store(db);
  if (s === null) { m.delete(key); return load(); }
  const hit = m.get(key);
  if (hit && hit.stamp === s) {
    try { return copy(await hit.value) as T; } catch { /* a failed read is read again below */ }
  }
  const value = load();
  m.set(key, { stamp: s, value });
  try { return copy(await value); }
  catch (e) { if (m.get(key)?.value === value) m.delete(key); throw e; }
}
/* A copy just written by this server (it knows the new value without reading it back). */
export function keep(db: object, key: string, stamp: string, value: unknown) {
  store(db).set(key, { stamp, value: Promise.resolve(copy(value)) });
}
