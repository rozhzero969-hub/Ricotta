/* The movements of Main Storage, read from Ricotta Restaurant with every read of the stock (Rozh, 2026-12-24).
   They are what keeps our own count right: a person counts once, and every receipt, transfer and waste since
   then is added or taken away (app_internal_stock_counts). Only read, never written there. */
export const MAIN = "Main Storage";
const BACK_DAYS = 28, OVERLAP = 30 * 60_000, KEEP_DAYS = 400, PAGES = 150;
/* Ricotta Restaurant correcting its own number (a recount or an adjustment): nothing on the shelf moved. */
export const isCorrection = (kind: string) => /adjust|correct|count|opening|initial|reconcil/i.test(kind);
const goesOut = (kind: string) => /(^|_)(out|waste|wasted|consum\w*|usage|used|sale|sold|return\w*|loss|spoil\w*|deduct\w*)($|_)/i.test(kind);
/* The rows kept: only Main Storage's. The amount's own sign is used when it has one; a kind that always
   leaves is below zero. Two parts of one movement (it came from two deliveries) stay two rows. */
export function moveRows(list: any[]) {
  const seen = new Map<string, number>(), out: any[] = [];
  for (const m of list) {
    const item = String(m?.item_name ?? "").slice(0, 200), kind = String(m?.movement_type ?? "").slice(0, 60), q = Number(m?.quantity), at = Date.parse(m?.created_at);
    if (m?.zone_name !== MAIN || !item || !kind || !Number.isFinite(q) || !q || !Number.isFinite(at)) continue;
    const other = m.source ? String(m.source).slice(0, 80) : null, key = m.id ? String(m.id) : [kind, item, q, other ?? "", m.created_at].join("|");
    const n = (seen.get(key) ?? 0) + 1; seen.set(key, n);
    out.push({ id: (n > 1 ? `${key}#${n}` : key).slice(0, 300), at: new Date(at).toISOString(), item, kind, zone: MAIN, other, delta: goesOut(kind) ? -Math.abs(q) : q, physical: !isCorrection(kind), read_at: new Date().toISOString() });
  }
  return out;
}
/* Reads back to the newest one kept (a little further, for one written late), then saves them all at once,
   so a read that stops half way leaves nothing missing in the middle. */
export async function readMoves(db: any, get: (p: string, ms?: number) => Promise<any>, now = Date.now()) {
  const table = () => db.from("app_rr_moves");
  const last = await table().select("at").order("at", { ascending: false }).limit(1);
  if (last.error) throw last.error;
  const newest = last.data?.[0]?.at ? Date.parse(last.data[0].at) : null, since = newest ? newest - OVERLAP : now - BACK_DAYS * 86400_000;
  const raw: any[] = [];
  let whole = false;
  for (let p = 1; p <= PAGES; p++) {
    const j = await get(`/inventory/movements?page=${p}&size=200`), ms: any[] = j?.movements ?? [];
    raw.push(...ms.filter((m) => Date.parse(m?.created_at) >= since));
    if (!ms.length || !j.has_more || Date.parse(ms[ms.length - 1].created_at) < since) { whole = true; break; }
    await new Promise((r) => setTimeout(r, 120));
  }
  if (!whole && newest) throw new Error("moves_gap");
  // A page can shift while it is read, so the same movement may come twice.
  const one = new Map<string, any>(); raw.forEach((m, i) => one.set(m?.id ? String(m.id) : `n${i}`, m));
  const rows = moveRows([...one.values()]);
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await table().upsert(rows.slice(i, i + 500), { onConflict: "id" });
    if (error) throw error;
  }
  if (!newest) return rows.length;
  if (new Date(now).getUTCMinutes() < 5) await table().delete().lt("at", new Date(now - KEEP_DAYS * 86400_000).toISOString());
  return rows.length;
}
