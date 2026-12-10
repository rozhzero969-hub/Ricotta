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

/* A receipt's place among receipts of the same day: the time Ricotta Restaurant gives it (when its list
   has one), then its id. Taken from Ricotta Restaurant's own data, so every reader agrees. */
export const oldRank = (r: any) => `${String(r?.src_at ?? "").slice(0, 40)}|${String(r?.id ?? "").slice(0, 60)}`;

/* Saves the newest price per item from these invoices ({...invoiceRow, lines, src_at?}). The database
   decides, in one step, whether each is newer than the one kept (app_internal_rr_old_prices_fold), so
   two readers at once can't put an older price back. The price, its unit, supplier, currency, rate and
   invoice number all come from the one receipt that won. Returns how many items changed. */
export async function foldOldPrices(db: any, invoices: any[], since: string) {
  // Ordered as the database orders them: day, then rank (lastPrices sorts by day, then read_at).
  const ranked = invoices.filter((r) => String(r.entry_date).slice(0, 10) >= since).map((r) => ({ ...r, read_at: oldRank(r) }));
  const prices: Map<string, any> = RC().lastPrices(ranked);
  if (!prices.size) return 0;
  const order = [...ranked].sort((a, b) => String(b.entry_date).localeCompare(String(a.entry_date)) || String(b.read_at).localeCompare(String(a.read_at)));
  const rows = [...prices.values()].map((p) => {
    const from = order.find((r) => String(r.entry_date).slice(0, 10) === p.day && (r.lines ?? []).some((l: any) => l?.item === p.item && Number(l.unit_cost) > 0));
    return {
      item: String(p.item).slice(0, 200), day: p.day, rank: from ? from.read_at : "", unit: String(p.unit || "").slice(0, 40), cost: p.cost,
      supplier: String(p.supplier || "").slice(0, 200), invoice: String(from?.invoice_number ?? "").slice(0, 80),
      paid_usd: p.paid === "USD", rate: Number(p.rate) > 0 ? Number(p.rate) : null,
    };
  }).filter((r) => r.cost > 0 && r.day);
  if (!rows.length) return 0;
  const { data, error } = await db.rpc("app_internal_rr_old_prices_fold", { p_rows: rows });
  if (error) throw new Error("old_prices_write");
  return Number(data) || 0;
}

/* The kept old prices as invoices (one line each), for RicottaRecipeCost.lastPrices: always older than or
   as old as the invoices kept, so a newer purchase there wins. Small, and kept by this server while it
   stays the same (kept.ts). Read in pages, in a fixed order, so a server that answers at most N rows a
   time never cuts the list short. A failed read (also one failing half way) never counts as "no prices":
   the last complete list this server read is used instead, and the failure is logged. Only a server that
   never read one has nothing to add. */
export const OLD_PAGE = 1000;
let lastGood: { db: object; list: any[] } | null = null;
export async function readAllOldPrices(db: any, page = OLD_PAGE) {
  // Until a page comes back empty: a server that answers fewer rows than asked for (its own row limit
  // is smaller) must not make a short page look like the end.
  const out: any[] = [];
  for (let from = 0; ;) {
    const { data, error } = await db.from(TABLE).select("item,day,unit,cost,supplier,invoice,paid_usd,rate").order("item").range(from, from + page - 1);
    if (error) throw error;
    if (!data?.length) return out;
    out.push(...data);
    from += data.length;
  }
}
export function oldPriceInvoices(db: any): Promise<any[]> {
  return keptRead(db, "old_prices", async () => {
    const [last, n] = await Promise.all([
      db.from(TABLE).select("read_at").order("read_at", { ascending: false }).limit(1),
      db.from(TABLE).select("item", { count: "exact", head: true }),
    ]);
    if (last.error || n.error || typeof n.count !== "number") return null;
    return `${last.data?.[0]?.read_at ? Date.parse(last.data[0].read_at) : 0}:${n.count}`;
  }, async () => {
    const list = (await readAllOldPrices(db)).map((r: any) => ({
      entry_date: String(r.day).slice(0, 10), read_at: "", invoice_number: r.invoice ?? "", supplier_name: r.supplier ?? "", currency: "IQD", rate: null, old: true,
      ...(r.paid_usd ? { paid_usd: true, usd_rate: Number(r.rate) || null } : {}),
      lines: [{ item: r.item, unit: r.unit ?? "", qty: 1, unit_cost: Number(r.cost), line_total: Number(r.cost) }],
    }));
    lastGood = { db, list };
    return list;
  }).catch((e) => {
    console.error("old prices: read failed, using the last complete list", e?.message ?? e);
    return lastGood && lastGood.db === db ? structuredClone(lastGood.list) : [];
  });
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
