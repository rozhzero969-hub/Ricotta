/* Prices and suppliers (Rozh, 2026-12-23), from the receipts Ricotta Restaurant has: what went up, who sold
   the same item for less, and how each supplier does. Only what the receipts and orders of the last 60 days
   show; with too little to go on a supplier gets no number ("not enough yet"), never an estimate.
     GET price-watch   (receipts) */
import "../_shared/recipe-cost.js";
import "../_shared/order-levels.js";
import { catalogResult } from "./catalog.ts";
import { bookInvoices } from "./recipes.ts";
import { withOldPrices } from "./rr-old-prices.ts";
import { linksOf, push, supplierMatch, today } from "./order-levels.ts";
const RC = () => (globalThis as any).RicottaRecipeCost;
const RISE = 5, CHEAPER = 3, DAY = 86400_000;
const pct = (now: number, was: number) => Math.round((now / was - 1) * 1000) / 10;
const dayNo = (d: string) => Math.round(Date.parse(d + "T00:00:00Z") / DAY);
/* The size a price is said in: as bought, or its base unit. */
const sizeOf = (t: any) => t?.buy?.factor > 0 ? { unit: t.buy.name, factor: Number(t.buy.factor) } : { unit: t?.base ?? "", factor: 1 };

export function priceRows(invoices: any[], titems: Map<string, any>, orderNames: Map<string, string[]>) {
  const bySupplier = new Map<string, any[]>();
  for (const r of invoices) if (r.supplier_name) (bySupplier.get(r.supplier_name) ?? bySupplier.set(r.supplier_name, []).get(r.supplier_name)!).push(r);
  const lastBy = new Map([...bySupplier].map(([name, list]) => [name, RC().lastPrices(list)]));
  const history = RC().priceHistory(invoices, titems), last = RC().lastPrices(invoices), out: any[] = [];
  for (const [item, points] of Object.entries(history) as [string, [string, number][]][]) {
    const t = titems.get(item), l = last.get(item), p = l && RC().priceOf(t, l);
    if (!t || !(p?.perBase > 0)) continue;
    const size = sizeOf(t), now = p.perBase, before = [...points].reverse().find(([d, v]) => d < l.day && Math.abs(v / now - 1) > 0.002)?.[1] ?? null;
    const others: any[] = [];
    for (const [name, prices] of lastBy) {
      const o = name === l.supplier ? null : prices.get(item), q = o && RC().priceOf(t, o);
      if (q?.perBase > 0 && q.perBase < now * (1 - CHEAPER / 100)) others.push({ supplier: name, price: Math.round(q.perBase * size.factor), day: o.day, less: -pct(q.perBase, now) });
    }
    out.push({ item, names: orderNames.get(item) ?? [], unit: size.unit, price: Math.round(now * size.factor), day: l.day, supplier: l.supplier,
      change: before ? pct(now, before) : null, was: before ? Math.round(before * size.factor) : null, points: points.slice(-24).map(([d, v]) => [d, Math.round(v * size.factor)]),
      cheaper: others.sort((a, b) => a.price - b.price)[0] ?? null });
  }
  return out.sort((a, b) => (b.change ?? -1e9) - (a.change ?? -1e9) || a.item.localeCompare(b.item));
}

/* Three things, each a share of 100, each only when there is enough to judge it:
     onTime    the order's goods came by the day after it was sent
     complete  the items ordered are on the receipts of the 7 days after
     steady    bought again without costing more than 3% extra
   The number is their average, with at least 3 deliveries and 2 of the 3 known. */
export function supplierScores(invoices: any[], orders: { day: string; supplierId: string; items: string[] }[], items: any[], titems: Map<string, any>, names: Map<string, string>, now: string) {
  const match = supplierMatch(invoices, items), byItem = new Map(items.map((i) => [i.id, i])), by = new Map<string, any[]>();
  for (const r of invoices) { const sid = match.get(r.supplier_name); if (sid) (by.get(sid) ?? by.set(sid, []).get(sid)!).push(r); }
  const share = (n: number, of: number, least: number) => (of >= least ? Math.round((n / of) * 100) : null), out: any[] = [];
  for (const [sid, list] of by) {
    let on = 0, seen = 0, got = 0, asked = 0, steady = 0, again = 0;
    // An order is judged once its 7 days are over or its goods have come.
    for (const o of orders) if (o.supplierId === sid) {
      const near = list.filter((r) => { const d = dayNo(String(r.entry_date).slice(0, 10)) - dayNo(o.day); return d >= 0 && d <= 7; });
      if (!near.length && dayNo(now) - dayNo(o.day) <= 7) continue;
      seen++;
      if (near.some((r) => dayNo(String(r.entry_date).slice(0, 10)) - dayNo(o.day) <= 1)) on++;
      const came = new Set(near.flatMap((r) => (r.lines ?? []).map((l: any) => l?.item)));
      for (const id of o.items) { const links = linksOf(byItem.get(id) ?? {}); if (links.length) { asked++; if (links.some((n) => came.has(n))) got++; } }
    }
    for (const points of Object.values(RC().priceHistory(list, titems)) as [string, number][][]) for (let k = 1; k < points.length; k++) { again++; if (points[k][1] <= points[k - 1][1] * 1.03) steady++; }
    const parts = { onTime: share(on, seen, 3), complete: share(got, asked, 5), steady: share(steady, again, 5) };
    const known = Object.values(parts).filter((x) => x !== null) as number[];
    out.push({ supplierId: sid, name: names.get(sid) ?? "", deliveries: list.length, spent: Math.round(list.reduce((n, r) => n + (Number(r.total) || 0), 0)), ...parts,
      score: list.length >= 3 && known.length >= 2 ? Math.round(known.reduce((a, b) => a + b, 0) / known.length) : null });
  }
  return out.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.deliveries - a.deliveries);
}

async function read(db: any) {
  const [cat, inv, items] = await Promise.all([catalogResult(db), bookInvoices(db), db.from("app_items").select("id,name,supplier_id,kind,stock_item,stock_items").limit(5000)]);
  if (cat.error || inv.error || items.error) throw new Error("load_failed");
  const names = new Map<string, string[]>();
  for (const i of items.data ?? []) for (const n of linksOf(i)) (names.get(n) ?? names.set(n, []).get(n)!).push(i.name);
  return { titems: new Map<string, any>((cat.data?.data?.titems ?? []).map((t: any) => [t.name, t])), invoices: inv.data ?? [], all: await withOldPrices(db, inv.data), items: items.data ?? [], names };
}
export async function priceWatch(db: any) {
  const b = await read(db), since = new Date(Date.now() - 60 * DAY).toISOString();
  const [orders, sups] = await Promise.all([db.from("app_orders").select("id,sent_at").eq("status", "sent").gte("sent_at", since).limit(1000), db.from("app_suppliers").select("id,name").limit(1000)]);
  if (orders.error || sups.error) throw new Error("load_failed");
  const lines: any[] = [], ids = (orders.data ?? []).map((o: any) => o.id);
  for (let k = 0; k < ids.length; k += 60) for (let from = 0; ; from += 1000) {
    const r = await db.from("app_order_lines").select("id,order_id,item_id,supplier_id").in("order_id", ids.slice(k, k + 60)).order("id").range(from, from + 999);
    if (r.error) throw r.error;
    lines.push(...(r.data ?? []));
    if ((r.data ?? []).length < 1000) break;
  }
  const at = new Map((orders.data ?? []).map((o: any) => [o.id, today(new Date(o.sent_at))])), one = new Map<string, any>();
  for (const l of lines) if (l.supplier_id) { const k = `${l.order_id}|${l.supplier_id}`; (one.get(k) ?? one.set(k, { day: at.get(l.order_id), supplierId: l.supplier_id, items: [] }).get(k)).items.push(l.item_id); }
  return { prices: priceRows(b.all, b.titems, b.names), suppliers: supplierScores(b.invoices, [...one.values()], b.items, b.titems, new Map((sups.data ?? []).map((s: any) => [s.id, s.name])), today()) };
}

/* After new receipts are read: a price that went up 5% or more is said once, to Rozh and whoever does
   receipts. The first time only notes the prices as they are. Never fails the work that called it. */
const iso = (s: string) => `\u2068${s}\u2069`, money = (n: number) => Math.round(n).toLocaleString("en-US");
export function riseWords(list: any[]) {
  const shown = list.slice(0, 4), more = list.length - shown.length, join = (f: (r: any) => string, sep: string, tail: string) => shown.map(f).join(sep) + (more > 0 ? tail : "");
  const to = (r: any) => iso(`${money(r.was)} → ${money(r.price)} IQD`);
  return {
    en: `Prices went up. ${join((r) => `${iso(r.item)}: ${to(r)} per ${iso(r.unit)} (+${r.up}%), ${iso(r.supplier)}`, "; ", `; and ${more} more`)}.`,
    ku: `نرخ بەرز بووەوە. ${join((r) => `${iso(r.item)}: ${to(r)} بۆ هەر ${iso(r.unit)} (+${r.up}%)، ${iso(r.supplier)}`, "؛ ", `؛ و ${more} ی تر`)}.`,
    ar: `ارتفعت الأسعار. ${join((r) => `${iso(r.item)}: ${to(r)} لكل ${iso(r.unit)} (+${r.up}%)، ${iso(r.supplier)}`, "؛ ", `؛ و${more} أخرى`)}.`,
  };
}
export async function checkPrices(db: any): Promise<number> {
  try {
    const { count, error } = await db.from("app_recipe_alert_state").select("key", { count: "exact", head: true }).like("key", "buy:%");
    if (error) return 0;
    const b = await read(db), last = RC().lastPrices(b.all), now: { k: string; v: string }[] = [];
    for (const [item, l] of last) { const p = RC().priceOf(b.titems.get(item), l); if (p?.perBase > 0) now.push({ k: `buy:${item}|${b.titems.get(item).base}`, v: String(Math.round(p.perBase * 1e4) / 1e4) }); }
    if (!now.length) return 0;
    const { data, error: failed } = await db.rpc("app_internal_recipe_alert_take", { p_items: now });
    if (failed || !count) return 0;
    const up = (data ?? []).flatMap((c: any) => {
      const item = String(c.alert_key).slice(4).split("|")[0], was = Number(c.was), is = Number(c.is_now), size = sizeOf(b.titems.get(item));
      return c.was !== null && was > 0 && pct(is, was) >= RISE ? [{ item, unit: size.unit, was: was * size.factor, price: is * size.factor, up: Math.round(pct(is, was)), supplier: last.get(item)?.supplier ?? "" }] : [];
    }).sort((x: any, y: any) => y.up - x.up);
    if (!up.length) return 0;
    const people = await db.from("app_accounts").select("id,roles"), w = riseWords(up);
    const accounts = ["rozha", ...(people.data ?? []).filter((p: any) => p.id !== "rozha" && (p.roles ?? []).includes("receipts")).map((p: any) => p.id)];
    const saved = await db.from("app_rico_inbox").insert(accounts.map((account) => ({ account, kind: "prices", mood: "calm", body_en: w.en, body_ku: w.ku, body_ar: w.ar })));
    if (saved.error) console.error("price_inbox_failed");
    await push({ type: "prices", accounts, bodyEn: w.en, bodyKu: w.ku, bodyAr: w.ar });
    return up.length;
  } catch { console.error("price_check_failed"); return 0; }
}
