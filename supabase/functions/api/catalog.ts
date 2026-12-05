import { keptRead } from "./kept.ts";

/* Ricotta Restaurant's lists as last saved ({data, updated_at}, or null before the first read). About
   200 KB and read by nearly everything, so the copy this server keeps is used while the lists' change
   counter (app_rr_versions 'catalog', a few bytes) says it is still the same (kept.ts). The counter moves
   only when the lists themselves change, not when the same stock is read again (every 5 minutes, each
   read saving a new time), so a quiet hour or a night no longer reads 200 KB again after every read.
   The kept copy is given the newest read time. Without the counter, the time is the stamp, as before. */
export const CATALOG = "rr_catalog";
// No time (no row yet): nothing is kept, the full read is done each time.
export const catalogStamp = (at: unknown) => (at && Number.isFinite(Date.parse(String(at))) ? String(Date.parse(String(at))) : null);
export async function catalogVersion(db: any): Promise<string | null> {
  try {
    const { data, error } = await db.from("app_rr_versions").select("n").eq("kind", "catalog").maybeSingle();
    return !error && data && data.n != null && Number.isFinite(Number(data.n)) ? `v${data.n}` : null;
  } catch { return null; }
}
export async function catalogRow(db: any): Promise<{ data: any; updated_at: string } | null> {
  let at: string | null = null;
  const row = await keptRead(db, CATALOG, async () => {
    const [c, v] = await Promise.all([db.from("app_rr_catalog").select("updated_at").eq("id", true).maybeSingle(), catalogVersion(db)]);
    if (c.error || !catalogStamp(c.data?.updated_at)) return null;
    at = String(c.data.updated_at);
    return v ?? catalogStamp(at);
  }, async () => {
    const { data, error } = await db.from("app_rr_catalog").select("data,updated_at").eq("id", true).maybeSingle();
    if (error) throw error;
    return data ?? null;
  });
  // The same lists read again later: the kept copy, with the time of that newest read.
  if (row && at && catalogStamp(row.updated_at) !== catalogStamp(at)) {
    row.updated_at = at;
    if (row.data && typeof row.data === "object" && row.data.stockAt) row.data.stockAt = new Date(Date.parse(at)).toISOString();
  }
  return row;
}
/* The same, shaped like a database answer ({data, error}) for code written against one. */
export const catalogResult = (db: any) => catalogRow(db).then((data) => ({ data, error: null }), (error) => ({ data: null, error }));
