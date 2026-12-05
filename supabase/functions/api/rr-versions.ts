/* Change counters for receipts, transfers and Ricotta Restaurant's lists (app_rr_versions, bumped by
   triggers on every change). An app that already has the newest copy of a list says so (its tags) and is
   told "nothing new" in a few bytes, instead of the whole list again: the lists are the biggest answers
   this server sends, and every byte counts against the project's data allowance (egress).
   The counters are read BEFORE the lists, so a tag is never newer than the list sent with it (at worst a
   change in between is sent once more). null: the counters could not be read, so everything is sent. */
export type RrVersions = { receipts: number; transfers: number; catalog: number };
export async function rrVersions(db: any): Promise<RrVersions | null> {
  try {
    const { data, error } = await db.from("app_rr_versions").select("kind,n");
    if (error || !Array.isArray(data)) return null;
    const v: any = Object.fromEntries(data.map((r: any) => [r.kind, Number(r.n)]));
    return ["receipts", "transfers", "catalog"].every((k) => Number.isFinite(v[k])) ? v : null;
  } catch { return null; }
}
/* The tags an answer carries: the list's (its counter, the day, since the 60-day window moves once a day,
   and the account, since each person sees only their own drafts) and the lists' from Ricotta Restaurant. */
export function rrTags(v: RrVersions | null, kind: "receipts" | "transfers", account: string | null) {
  if (!v) return null;
  return { list: `${v[kind]}.${new Date().toISOString().slice(0, 10)}.${account ?? ""}`, cat: String(v.catalog) };
}
/* What the app already has: which parts can be left out of the answer. */
export function rrHave(tags: { list: string; cat: string } | null, q: URLSearchParams | undefined) {
  return { list: !!tags && q?.get("list") === tags.list, cat: !!tags && q?.get("cat") === tags.cat };
}
/* Only the time Ricotta Restaurant's lists were last read (a few bytes), for an app that has the lists. */
export async function catalogAt(db: any): Promise<string | null> {
  const { data, error } = await db.from("app_rr_catalog").select("updated_at").eq("id", true).maybeSingle();
  if (error) throw error;
  return data?.updated_at ?? null;
}
