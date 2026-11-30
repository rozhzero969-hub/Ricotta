import { keptRead } from "./kept.ts";

/* Ricotta Restaurant's lists as last saved ({data, updated_at}, or null before the first read). About
   200 KB and read by nearly everything, so the copy this server keeps is used while the row's
   updated_at (a few bytes) says it is still the same (kept.ts). */
export const CATALOG = "rr_catalog";
// No time (no row yet): nothing is kept, the full read is done each time.
export const catalogStamp = (at: unknown) => (at && Number.isFinite(Date.parse(String(at))) ? String(Date.parse(String(at))) : null);
export function catalogRow(db: any): Promise<{ data: any; updated_at: string } | null> {
  return keptRead(db, CATALOG, async () => {
    const { data, error } = await db.from("app_rr_catalog").select("updated_at").eq("id", true).maybeSingle();
    return error ? null : catalogStamp(data?.updated_at);
  }, async () => {
    const { data, error } = await db.from("app_rr_catalog").select("data,updated_at").eq("id", true).maybeSingle();
    if (error) throw error;
    return data ?? null;
  });
}
/* The same, shaped like a database answer ({data, error}) for code written against one. */
export const catalogResult = (db: any) => catalogRow(db).then((data) => ({ data, error: null }), (error) => ({ data: null, error }));
