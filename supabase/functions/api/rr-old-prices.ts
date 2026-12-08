// Last prices older than the 60 days of invoices kept (2026-12-08, Rozh: "some items take months to get
// bought again", e.g. M Blue Curacao Syrup). The server's reader goes through Ricotta Restaurant's
// invoices of the last 6 months a little each minute (40 receipts at a time, read only) and keeps, per
// stock item, only the newest price it finds (app_rr_old_prices). Recipes, Stock, Transfers and the
// assistant's price lookups add these as older invoices, so an item bought in the last 60 days still uses
// that newer price, and an item bought 3 or 5 months ago gets its price instead of none.
import "../_shared/recipe-cost.js";
import { keptRead } from "./kept.ts";

const RC = () => (globalThis as any).RicottaRecipeCost;
export const OLD_DAYS = 183, KEPT_DAYS = 60, OLD_AT_ONCE = 40;
const TABLE = "app_rr_old_prices";

const dayMinus = (today: string, n: number) => new Date(Date.parse(today + "T00:00:00Z") - n * 86400_000).toISOString().slice(0, 10);
const monthEnd = (month: string) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const nextMonth = (month: string) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7); };

/* The months to go through: from the one 6 months ago up to the one the 60 days kept start in. A month is
   "final" once read when all of it was older than the 60 days (it will not change in the app again); one
   read while part of it was still kept is read again on a later day. */
export function oldMonths(today: string) {
  const first = dayMinus(today, OLD_DAYS).slice(0, 7), last = dayMinus(today, KEPT_DAYS).slice(0, 7), out: string[] = [];
  for (let m = first; m <= last; m = nextMonth(m)) out.push(m);
  return out;
}
export type OldState = { done?: Record<string, string>; cur?: { month: string; offset: number } | null };
export function nextOldWork(st: OldState, today: string) {
  const months = oldMonths(today), done = st.done ?? {};
  if (st.cur && months.includes(st.cur.month)) return st.cur;
  const m = months.find((x) => done[x] !== "final" && done[x] !== today);
  return m ? { month: m, offset: 0 } : null;
}

/* Saves the newest price per item from these invoices ({...invoiceRow, lines}), where it is newer than the
   one kept (or there is none). Returns how many items got a price. */
export async function foldOldPrices(db: any, invoices: any[], since: string) {
  const prices: Map<string, any> = RC().lastPrices(invoices.filter((r) => String(r.entry_date).slice(0, 10) >= since));
  if (!prices.size) return 0;
  // One row per item (a few hundred): read whole. Asking for the names took too long a link (2026-12-08).
  const have = new Map<string, string>();
  const { data, error } = await db.from(TABLE).select("item,day").limit(5000);
  if (error) throw new Error("old_prices_read");
  for (const r of data ?? []) have.set(r.item, String(r.day).slice(0, 10));
  const inv = new Map<string, string>();
  for (const r of invoices) for (const l of r.lines ?? []) if (l?.item && !inv.has(l.item + "|" + r.entry_date)) inv.set(l.item + "|" + r.entry_date, String(r.invoice_number ?? ""));
  const rows = [...prices.values()].filter((p) => !have.has(p.item) || p.day >= have.get(p.item)!).map((p) => ({
    item: String(p.item).slice(0, 200), day: p.day, unit: String(p.unit || "").slice(0, 40), cost: p.cost, supplier: String(p.supplier || "").slice(0, 200),
    invoice: (inv.get(p.item + "|" + p.day) ?? "").slice(0, 80), paid_usd: p.paid === "USD", rate: Number(p.rate) > 0 ? Number(p.rate) : null, read_at: new Date().toISOString(),
  })).filter((r) => r.cost > 0 && r.day);
  if (!rows.length) return 0;
  const saved = await db.from(TABLE).upsert(rows);
  if (saved.error) throw new Error("old_prices_write");
  return rows.length;
}

/* The kept old prices as invoices (one line each), for RicottaRecipeCost.lastPrices: always older than or
   as old as the invoices kept, so a newer purchase there wins. Small, and kept by this server while it
   stays the same (kept.ts). */
export function oldPriceInvoices(db: any): Promise<any[]> {
  return keptRead(db, "old_prices", async () => {
    const [last, n] = await Promise.all([
      db.from(TABLE).select("read_at").order("read_at", { ascending: false }).limit(1),
      db.from(TABLE).select("item", { count: "exact", head: true }),
    ]);
    if (last.error || n.error || typeof n.count !== "number") return null;
    return `${last.data?.[0]?.read_at ? Date.parse(last.data[0].read_at) : 0}:${n.count}`;
  }, async () => {
    const { data, error } = await db.from(TABLE).select("item,day,unit,cost,supplier,invoice,paid_usd,rate").limit(5000);
    if (error) throw error;
    return (data ?? []).map((r: any) => ({
      entry_date: String(r.day).slice(0, 10), read_at: "", invoice_number: r.invoice ?? "", supplier_name: r.supplier ?? "", currency: "IQD", rate: null, old: true,
      ...(r.paid_usd ? { paid_usd: true, usd_rate: Number(r.rate) || null } : {}),
      lines: [{ item: r.item, unit: r.unit ?? "", qty: 1, unit_cost: Number(r.cost), line_total: Number(r.cost) }],
    }));
  }).catch(() => []);
}
/* Invoices kept plus the old prices: what every last price is worked out from. */
export async function withOldPrices(db: any, invoices: any[] | null | undefined) {
  const old = await oldPriceInvoices(db);
  return [...(invoices ?? []), ...old];
}

/* An item whose base unit changed in Ricotta Restaurant (rr-reader.ts unitsChanged): an old price kept in
   the old base unit can't be read in the new one, so it is marked unknown ("?unit", no price) rather than
   giving a wrong one (the same rule as the invoices kept). */
export async function markOldUnits(db: any, before: any[], after: any[], names: string[]) {
  const was = new Map((before ?? []).map((i: any) => [i?.name, i?.base])), now = new Map((after ?? []).map((i: any) => [i?.name, i?.base]));
  for (const name of names) {
    const oldBase = was.get(name);
    if (!oldBase || oldBase === now.get(name)) continue;
    await db.from(TABLE).update({ unit: ("?" + oldBase).slice(0, 40), read_at: new Date().toISOString() }).eq("item", name).eq("unit", oldBase);
  }
}
