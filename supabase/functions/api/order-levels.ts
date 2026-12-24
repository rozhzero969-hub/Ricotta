/* Order levels (Rozh, 2026-12-23): per ordering item, "warn me below" and "always keep", counted in the
   item's buying format. The order is worked out only from the stock Ricotta Restaurant shows and what is
   already on the way (_shared/order-levels.js); nothing is taken from habits and nothing is guessed. Only
   Main Storage counts (Rozh, 2026-12-24). Once a person counted an item, its stock is that count with every
   receipt added and every transfer and waste taken away (rr-moves.ts, countedStock). When
   the stock read is old, or an item can't be counted, no order is prepared and the reason is said.
     GET    order-levels                     the board
     PUT    order-levels/item/<id>           {warn, keep, pack}
     DELETE order-levels/item/<id>
     POST   order-levels/item/<id>/count     {qty, loose, pack} what is on the shelf in Main Storage now
     DELETE order-levels/item/<id>/count     take the newest count back
     GET    order-levels/item/<id>/trail     what moved since the count, and the earlier counts
     POST   order-levels/item/<id>/hint-off  put the "raise it" suggestion away for 30 days
     POST   order-levels/busy                {name, from, to, percent}
     DELETE order-levels/busy/<id>
     PUT    order-levels/minimum/<supplier>  {amount} in IQD, null: worked out from its deliveries
     POST   order-levels/prepare             {supplierIds} for the routines (send-push, x-cron-secret) */
import "../_shared/stock-link.js";
import "../_shared/transfers.js";
import "../_shared/recipe-cost.js";
import "../_shared/order-levels.js";
import { catalogResult } from "./catalog.ts";
import { bookInvoices } from "./recipes.ts";
import { withOldPrices } from "./rr-old-prices.ts";
const OL = () => (globalThis as any).RicottaOrderLevels;
const RC = () => (globalThis as any).RicottaRecipeCost;
const DAY = 86400_000, DATE = /^\d{4}-\d\d-\d\d$/;
const env = (k: string) => (globalThis as any).Deno?.env?.get?.(k) ?? "";
export const today = (at = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" }).format(at);
const dayMinus = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") - n * DAY).toISOString().slice(0, 10);
export const linksOf = (i: any): string[] => OL().linksOf(i);
async function all(build: () => any) {
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

/* Which of the app's suppliers each supplier name on the invoices is. The names are written differently in
   the two systems, so it goes by what they sell: the app supplier most of its items are ordered from (at
   least 6 in 10 of the linked ones). Unclear: none. Map(name on the invoices -> supplier id). */
export function supplierMatch(invoices: any[], items: any[]) {
  const of = new Map<string, Set<string>>(), sold = new Map<string, Set<string>>(), out = new Map<string, string>();
  for (const i of items) if (i.supplier_id && i.kind !== "expense") for (const n of linksOf(i)) (of.get(n) ?? of.set(n, new Set()).get(n)!).add(i.supplier_id);
  for (const r of invoices) for (const l of r.lines ?? []) if (r.supplier_name && l?.item && of.has(l.item)) (sold.get(r.supplier_name) ?? sold.set(r.supplier_name, new Set()).get(r.supplier_name)!).add(l.item);
  for (const [name, list] of sold) {
    const votes = new Map<string, number>();
    for (const n of list) for (const s of of.get(n)!) votes.set(s, (votes.get(s) ?? 0) + 1);
    const [top] = [...votes].sort((a, b) => b[1] - a[1]);
    if (top && top[1] / list.size >= 0.6) out.set(name, top[0]);
  }
  return out;
}
/* The smallest order worth sending: what Rozh wrote, otherwise the size nine in ten of its deliveries reach
   (the last 60 days, at least 4 of them), down to a whole thousand. */
export function minimumsOf(saved: any[], invoices: any[], match: Map<string, string>) {
  const totals = new Map<string, number[]>(), out = new Map<string, { amount: number; from: string }>();
  for (const r of invoices) {
    const sid = match.get(r.supplier_name);
    if (sid && Number(r.total) > 0) (totals.get(sid) ?? totals.set(sid, []).get(sid)!).push(Number(r.total));
  }
  for (const [sid, list] of totals) if (list.length >= 4) out.set(sid, { amount: Math.floor(list.sort((a, b) => a - b)[Math.floor(list.length / 10)] / 1000) * 1000, from: "deliveries" });
  for (const m of saved) out.set(m.supplier_id, { amount: Number(m.amount), from: "rozh" });
  return out;
}

/* The stock list with our own counts in it. Ricotta Restaurant's movements are used up to their last read;
   what this app moved after that (a saved receipt, a done transfer) is added from its own lists, so a number is
   right at once and also while Ricotta Restaurant can't be read. items: [{id, stock_items, stock_item}] */
export async function countedStock(db: any, items: any[], titems: Map<string, any>) {
  const L = OL(), counts = await db.rpc("app_internal_stock_counts");
  if (counts.error) throw counts.error;
  if (!counts.data?.length) return { titems, info: new Map<string, any>() };
  const reader = await db.from("app_rr_reader").select("counts").eq("id", true).maybeSingle();
  if (reader.error) throw reader.error;
  const first = Math.min(...counts.data.map((c: any) => Date.parse(c.counted_at))), read = Date.parse(reader.data?.counts?.moves_at ?? "") || 0;
  const since = new Date(Math.max(first, read)).toISOString();
  const [came, went] = await Promise.all([
    all(() => db.from("app_rr_receipts").select("id,lines,saved_at").eq("status", "saved").eq("mode", "real").eq("zone", L.MAIN).gt("saved_at", since).order("id")),
    all(() => db.from("app_rr_transfers").select("id,lines,moved_at,from_zone,to_zone").eq("status", "moved").eq("mode", "real").gt("moved_at", since).order("id")),
  ]);
  const own: any[] = [];
  const add = (at: string, lines: any[], sign: number) => { for (const l of lines ?? []) {
    const t = titems.get(l?.item), f = t ? RC().factor(t, String(l.unit || t.base)) : null, q = Number(l?.qty);
    if (f > 0 && q > 0) own.push({ at, item: l.item, base: sign * q * f });
  } };
  for (const r of came) add(r.saved_at, r.lines, 1);
  for (const t of went) { if (t.from_zone === L.MAIN) add(t.moved_at, t.lines, -1); if (t.to_zone === L.MAIN) add(t.moved_at, t.lines, 1); }
  return L.withCounts(items, titems, counts.data, own) as { titems: Map<string, any>; info: Map<string, any> };
}
/* How much of each stock item leaves Main Storage in a day, over the last 28 days. Only when it left on at
   least 3 days across a week or more: less than that says nothing. */
const USE_SPAN = 28;
export function perDay(rows: any[], now: number) {
  const out = new Map<string, number>();
  for (const u of rows) {
    const span = Math.min(USE_SPAN, (now - Date.parse(u.first_at)) / DAY);
    if (Number(u.days) >= 3 && span >= 7 && Number(u.went) > 0) out.set(u.item, Number(u.went) / span);
  }
  return out;
}
/* Days between a supplier's deliveries: the middle gap of the last 60 days, from at least 4 of them. */
export function deliveryGaps(invoices: any[], match: Map<string, string>) {
  const days = new Map<string, Set<string>>(), out = new Map<string, number>();
  for (const r of invoices) { const sid = match.get(r.supplier_name); if (sid && DATE.test(String(r.entry_date).slice(0, 10))) (days.get(sid) ?? days.set(sid, new Set()).get(sid)!).add(String(r.entry_date).slice(0, 10)); }
  for (const [sid, set] of days) {
    const list = [...set].sort(); if (list.length < 4) continue;
    const gaps = list.slice(1).map((d, i) => (Date.parse(d) - Date.parse(list[i])) / DAY).sort((a, b) => a - b);
    out.set(sid, Math.min(14, gaps[Math.floor(gaps.length / 2)]));
  }
  return out;
}

/* Everything the board needs, read together. */
export async function loadBoard(db: any) {
  const app = (t: string) => db.from(`app_${t}`), day = today();
  const [items, units, suppliers, levels, busy, minimums, cat, inv, orders, use] = await Promise.all([
    all(() => app("items").select("id,name,unit_id,supplier_id,available,kind,stock_item,stock_items,aliases").order("id")),
    all(() => app("units").select("id,en,ku,ar").order("id")),
    all(() => app("suppliers").select("id,name").order("id")),
    all(() => app("order_levels").select("*").order("item_id")),
    all(() => app("busy_days").select("id,name,from_day,to_day,percent").gte("to_day", day).order("from_day")),
    all(() => app("supplier_minimums").select("supplier_id,amount").order("supplier_id")),
    catalogResult(db), bookInvoices(db),
    all(() => app("orders").select("id,sent_at").eq("status", "sent").gte("sent_at", new Date(Date.now() - (OL().WAY_DAYS + 1) * DAY).toISOString()).order("id")),
    // How fast things leave: the page works without it.
    (async () => await db.rpc("app_internal_stock_use", { p_since: new Date(Date.now() - USE_SPAN * DAY).toISOString() }))().catch((error) => ({ data: null, error })),
  ]);
  if (use.error) console.error("stock_use_failed");
  if (cat.error) throw cat.error;
  if (inv.error) throw inv.error;
  const lines = orders.length ? await all(() => app("order_lines").select("order_id,item_id,supplier_id,unit_id,qty").in("order_id", orders.map((o: any) => o.id)).order("id")) : [];
  const data = cat.data?.data ?? {}, shown = new Map<string, any>((data.titems ?? []).map((t: any) => [t.name, t]));
  const { titems, info } = await countedStock(db, items, shown);
  const byItem = new Map<string, any>(items.map((i: any) => [i.id, i])), levelOf = new Map<string, any>(levels.map((l: any) => [l.item_id, l]));
  const invoices = inv.data ?? [], match = supplierMatch(invoices, items);
  const formatsOf = (i: any) => OL().formats(i, titems.get(linksOf(i)[0]), units, levelOf.get(i.id)?.pack);
  // What was ordered, in base units; a format nobody can count stays unknown.
  const sentAt = new Map<string, string>(orders.map((o: any) => [o.id, o.sent_at]));
  const ordered = lines.filter((l: any) => byItem.has(l.item_id)).map((l: any) => {
    const at = sentAt.get(l.order_id)!, f = formatsOf(byItem.get(l.item_id)).find((x: any) => x.unitId === l.unit_id);
    return { day: today(new Date(at)), at, itemId: l.item_id, supplierId: l.supplier_id, qty: Number(l.qty), unitId: l.unit_id, factor: f?.factor ?? null };
  });
  const from = dayMinus(day, OL().WAY_DAYS + 1);
  const arrivals = invoices.filter((r: any) => String(r.entry_date) >= from).flatMap((r: any) => (r.lines ?? []).flatMap((l: any) => {
    const t = titems.get(l?.item), f = t ? RC().factor(t, String(l.unit || t.base)) : null;
    const got = Number(l?.qty) - (Number(l?.returned_qty) || 0);
    return f > 0 && got > 0 ? [{ day: String(r.entry_date).slice(0, 10), at: r.read_at, item: l.item, base: got * f }] : [];
  }));
  const last = RC().lastPrices(await withOldPrices(db, invoices));
  const price = (name: string) => { const p = RC().priceOf(titems.get(name), last.get(name)); return p?.perBase > 0 ? p.perBase : null; };
  const ctx = { items, units, titems, info, levels, busy, minimums: minimumsOf(minimums, invoices, match), price, stockAt: data.stockAt ?? cat.data?.updated_at ?? null, now: Date.now(), today: day,
    way: OL().onTheWay(ordered, arrivals, new Map(items.map((i: any) => [i.id, linksOf(i)])), day),
    sentToday: new Set(ordered.filter((o: any) => o.day === day).map((o: any) => o.supplierId)) };
  return { ...ctx, suppliers, shown, use: perDay(use.data ?? [], Date.now()), gaps: deliveryGaps(invoices, match), savedMinimums: minimums, levelOf, formatsOf, cleanLevel: (warn: unknown, keep: unknown) => OL().clean({ warn, keep }), board: OL().board(ctx) };
}
export type Loaded = Awaited<ReturnType<typeof loadBoard>>;

const r2 = (n: number) => Math.round(n * 100) / 100;
/* One item as the page shows it: what is in Main Storage and how we know, how fast it goes, and a level to
   start from. Numbers are in its order format. */
export function itemView(b: Loaded, i: any) {
  const names = linksOf(i), found = names.map((n) => b.titems.get(n)).filter(Boolean), l = b.levelOf.get(i.id), f = OL().orderFormat(i, found[0], b.units, l?.pack);
  const row = b.board.rows.find((r: any) => r.itemId === i.id), way = b.way.get(i.id), c = b.info.get(i.id), by = (n: number) => r2(n / f.factor);
  const same = found.every((t: any) => t.base === found[0].base), ok = !!f?.factor && found.length > 0 && same;
  const used = ok ? names.reduce((n, x) => n + (b.use.get(x) ?? 0), 0) / f.factor : 0, have = ok ? found.reduce((n: number, t: any) => n + OL().inMain(t), 0) / f.factor : null;
  const loose = ok ? OL().looseOf(found[0], f, b.units) : null;
  return { itemId: i.id, name: i.name, aliases: i.aliases ?? [], supplierId: i.supplier_id ?? null, unitId: f?.unitId ?? i.unit_id, unit: f?.name ?? "", factor: f?.factor ?? null, base: found[0]?.base ?? null,
    ...(loose ? { loose: { ...loose, per: r2(f.factor / loose.factor) } } : {}), have: have === null ? null : r2(have), way: way && f?.factor ? by(way.base) : 0,
    ...(ok && c ? { count: c.base === undefined ? { recount: c.recount, at: c.at, by: c.by } : { at: c.at, by: c.by, qty: by(c.counted), came: by(c.came), went: by(c.went), ...(c.recount ? { recount: c.recount } : {}) } } : {}),
    ...(used > 0 ? { perDay: r2(used), lasts: Math.floor((have ?? 0) / used), suggest: OL().suggest(used, b.gaps.get(i.supplier_id) ?? 7) } : {}),
    ...(l ? { level: { warn: Number(l.warn), keep: Number(l.keep), pack: l.pack ? Number(l.pack) : null, hint: OL().raise(l, b.today) } } : {}),
    state: !found.length ? "gone" : !same ? "mixed" : row?.state ?? (f?.factor ? null : "pack"),
    ...(row?.have !== undefined ? { warnNow: row.warnNow, keepNow: row.keepNow, order: row.old ? 0 : row.order, ...(row.old ? { old: true } : {}) } : {}) };
}
/* The page: every linked item, with a level or not. */
function boardView(b: Loaded, canEdit: boolean) {
  const out: any[] = [], unlinked: any[] = [];
  for (const i of b.items) {
    if (i.kind === "expense") continue;
    if (linksOf(i).length) out.push(itemView(b, i)); else unlinked.push({ itemId: i.id, name: i.name, supplierId: i.supplier_id });
  }
  return { at: b.stockAt, stale: b.board.stale, busy: b.board.busy, days: b.busy.map((d: any) => ({ id: d.id, name: d.name, from: d.from_day, to: d.to_day, percent: d.percent })),
    canEdit, rows: out, unlinked, orders: b.board.orders,
    minimums: Object.fromEntries([...b.minimums].map(([k, v]: any) => [k, v])), today: b.today };
}
/* What moved since the count, newest first, in the item's own format; and its earlier counts. */
async function trail(db: any, b: Loaded, i: any) {
  const v = itemView(b, i), names = linksOf(i), f = v.factor;
  const counts = await db.from("app_stock_counts").select("counted_at,account,base_qty,expected_base").eq("item_id", i.id).order("counted_at", { ascending: false }).limit(6);
  if (counts.error) throw counts.error;
  const newest = counts.data?.[0], moves = newest && f ? await db.from("app_rr_moves").select("at,kind,other,delta").in("item", names).eq("zone", OL().MAIN).eq("physical", true).gt("at", newest.counted_at).order("at", { ascending: false }).limit(60) : { data: [], error: null };
  if (moves.error) throw moves.error;
  const by = (n: any) => n === null || !f ? null : r2(Number(n) / f);
  return { row: v, moves: (moves.data ?? []).map((m: any) => ({ at: m.at, kind: m.kind, other: m.other, qty: by(m.delta) })),
    counts: (counts.data ?? []).map((c: any) => ({ at: c.counted_at, by: c.account, qty: by(c.base_qty), ...(c.expected_base === null ? {} : { expected: by(c.expected_base) }) })) };
}

/* The flag every item carries on the Order screen: its formats when there are several, and its level. */
export async function orderItemExtras(db: any, items: any[], titems: Map<string, any>, units: any[]) {
  const { data, error } = await db.from("app_order_levels").select("item_id,warn,keep,pack").limit(5000);
  const levels = new Map<string, any>(error ? [] : (data ?? []).map((l: any) => [l.item_id, l]));
  // Our own counts, for the items with a level. Without them the page still opens, with Ricotta Restaurant's numbers.
  if (levels.size) titems = await countedStock(db, items.filter((i: any) => levels.has(i.id)).map((i: any) => ({ id: i.id, stock_items: i.stockItems, stock_item: i.stockItem })), titems).then((c) => c.titems, () => { console.error("counts_failed"); return titems; });
  return (i: any) => {
    const names = i.stockItems?.length ? i.stockItems : i.stockItem ? [i.stockItem] : [], found = names.map((n: string) => titems.get(n)).filter(Boolean), l = levels.get(i.id);
    const formats = OL().formats({ unit_id: i.unit }, found[0], units, l?.pack), f = OL().orderFormat({ unit_id: i.unit }, found[0], units, l?.pack);
    const have = l && f?.factor && found.length ? found.reduce((n: number, t: any) => n + OL().inMain(t), 0) / f.factor : null;
    return { ...(formats.length > 1 ? { formats: formats.map((x: any) => x.unitId) } : {}), ...(f && f.unitId !== i.unit ? { orderUnit: f.unitId } : {}),
      ...(l && have !== null ? { level: { warn: Number(l.warn), keep: Number(l.keep), have: r2(have), unitId: f.unitId, low: have < Number(l.warn) - 1e-6 } } : {}) };
  };
}

/* ---- One alert per drop, the days an item ran out, checked after every read of the stock ---- */
const iso = (s: string) => `\u2068${s}\u2069`;
const num = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
export function levelWords(list: { name: string; have: number; way: number; warn: number; unit: string; order: number }[]) {
  const shown = list.slice(0, 4), more = list.length - shown.length;
  const say = (line: (r: any) => string, sep: string, tail: string) => shown.map(line).join(sep) + (more > 0 ? tail : "");
  const u = (r: any, n: number) => iso(`${num(n)} ${r.unit}`);
  return {
    en: `Below your order level. ${say((r) => `${iso(r.name)}: ${r.have <= 0 ? "none left" : `${u(r, r.have)} left`} (warn below ${num(r.warn)}, order ${num(r.order)})`, "; ", `; and ${more} more`)}.`,
    ku: `لە خوار ئاستی داواکارییەوەیە. ${say((r) => `${iso(r.name)}: ${r.have <= 0 ? "هیچی نەماوە" : `${u(r, r.have)} ماوە`} (ئاگاداری لە خوار ${num(r.warn)}، داوای ${num(r.order)} بکە)`, "؛ ", `؛ و ${more} ی تر`)}.`,
    ar: `أقل من مستوى الطلب. ${say((r) => `${iso(r.name)}: ${r.have <= 0 ? "لم يبق شيء" : `بقي ${u(r, r.have)}`} (التنبيه تحت ${num(r.warn)}، اطلب ${num(r.order)})`, "؛ ", `؛ و${more} أخرى`)}.`,
  };
}
export async function push(body: unknown) {
  const url = env("SUPABASE_URL"), anon = env("SUPABASE_ANON_KEY"), secret = env("CRON_SECRET");
  if (!url || !secret) return;
  await fetch(`${url}/functions/v1/send-push`, { method: "POST", signal: AbortSignal.timeout(15_000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${anon}`, apikey: anon, "x-cron-secret": secret }, body: JSON.stringify(body) }).catch(() => console.error("push_failed"));
}
export async function checkLevels(db: any): Promise<number> {
  try {
    const { count, error } = await db.from("app_order_levels").select("item_id", { count: "exact", head: true });
    if (error || !count) return 0;
    const b = await loadBoard(db), table = () => db.from("app_order_levels");
    const low: any[] = [], now = new Date().toISOString();
    for (const r of b.board.rows) {
      if (r.have === undefined || r.old) continue;
      const l = b.levelOf.get(r.itemId), out = r.have <= 0.02, set: any = {};
      if (out !== l.is_out) { set.is_out = out; if (out && !(l.out_days ?? []).includes(b.today)) set.out_days = [...(l.out_days ?? []), b.today].slice(-30); }
      if (l.alerted_at && r.state !== "low" && r.state !== "way") set.alerted_at = null;
      if (Object.keys(set).length) await table().update(set).eq("item_id", r.itemId);
      // Only one of two checks at the same moment gets it, so nothing is said twice.
      if (r.state === "low" && !l.alerted_at) { const got = await table().update({ alerted_at: now }).eq("item_id", r.itemId).is("alerted_at", null).select("item_id"); if (got.data?.length) low.push(r); }
    }
    if (!low.length) return 0;
    const w = levelWords(low.sort((x, y) => (x.have + x.way) / x.warnNow - (y.have + y.way) / y.warnNow).map((r) => ({ ...r, warn: r.warnNow })));
    const { error: failed } = await db.from("app_rico_inbox").insert(["rozha", "yunis"].map((account) => ({ account, kind: "low_stock", mood: "calm", body_en: w.en, body_ku: w.ku, body_ar: w.ar })));
    if (failed) console.error("level_inbox_failed");
    await push({ type: "low-stock", bodyEn: w.en, bodyKu: w.ku, bodyAr: w.ar });
    return low.length;
  } catch { console.error("level_check_failed"); return 0; }
}

/* A supplier's order from the levels, for Rico and the routines. why: when there is none.
   levels (no item of it has a level) | stale | sent | fine (all at or above) | blocked (items that can't be counted) */
export function orderFor(b: Loaded, supplierId: string) {
  const rows = b.board.rows.filter((r: any) => r.supplierId === supplierId);
  const blocked = rows.filter((r: any) => ["nolink", "gone", "mixed", "pack", "unit", "way"].includes(r.state)).map((r: any) => ({ name: r.name, why: r.state }));
  const order = b.board.orders.find((o: any) => o.supplierId === supplierId) ?? null;
  return { order, blocked, why: order ? null : !rows.length ? "levels" : rows.some((r: any) => r.old) ? "stale" : blocked.length === rows.length ? "blocked" : "fine", sentToday: b.sentToday.has(supplierId) };
}
export async function preparedFor(db: any, ids: string[]) {
  const b = await loadBoard(db);
  return { at: b.stockAt, stale: b.board.stale, suppliers: ids.map((id) => { const o = orderFor(b, id); return { supplierId: id, why: o.why, blocked: o.blocked, held: !!o.order?.held, lines: (o.order?.lines ?? []).map((l: any) => ({ itemId: l.itemId, qty: l.qty, unitId: l.unitId })) }; }) };
}

type Ctx = { db: any; json: (b: unknown, s?: number) => Response; fail: (e: string, s?: number) => Response; account: string; canEdit: boolean; log: (type: string, name: string, fields: any[]) => PromiseLike<unknown>; later: (p: Promise<unknown>) => void };
/* A person counted Main Storage: what they saw becomes the number, from now on. What the count said just before
   is kept beside it, so it can say how far off the shelf was. DELETE takes the newest one back. */
export async function saveCount(c: Pick<Ctx, "db" | "fail" | "account" | "log">, M: string, id: string, body: any, source = "app"): Promise<Response | null> {
  const { db, fail } = c, table = () => db.from("app_stock_counts"), b = await loadBoard(db), i = b.items.find((x: any) => x.id === id);
  if (!i) return fail("gone", 409);
  if (M === "DELETE") {
    const last = await table().select("id").eq("item_id", id).order("counted_at", { ascending: false }).limit(1).maybeSingle();
    if (last.error) return fail("load_failed", 503);
    if (!last.data) return null;
    const { error } = await table().delete().eq("id", last.data.id);
    return error ? fail("save_failed", 503) : null;
  }
  const names = linksOf(i), found = names.map((n) => b.shown.get(n)).filter(Boolean), level = b.levelOf.get(id);
  if (i.kind === "expense" || !names.length || found.length !== names.length) return fail("not_linked", 422);
  if (found.some((t: any) => t.base !== found[0].base)) return fail("not_linked", 422);
  const pack = Number(body.pack) > 0 && Number(body.pack) <= 1e7 ? Number(body.pack) : level?.pack, f = OL().orderFormat(i, found[0], b.units, pack);
  if (!f?.factor) return fail("pack_needed", 422);
  const ok = (n: number) => Number.isFinite(n) && n >= 0 && n <= 99999, qty = body.qty === null || body.qty === "" ? NaN : Number(body.qty), extra = Number(body.loose ?? 0), loose = OL().looseOf(found[0], f, b.units);
  if (!ok(qty) || !ok(extra) || (extra > 0 && !loose)) return fail("invalid_input", 422);
  const base = Math.round((qty * f.factor + (extra ? extra * loose.factor : 0)) * 1e4) / 1e4, was = b.info.get(id);
  const { error } = await table().insert({ item_id: id, account: c.account, qty: Math.round(base / f.factor * 1000) / 1000, unit_id: f.unitId, base_qty: base, base: found[0].base, stock_items: names,
    expected_base: was?.base ?? null, rr_base: found.reduce((n: number, t: any) => n + OL().inMain(t), 0), source });
  if (error) return fail("save_failed", 503);
  await c.log("item", i.name, [{ k: "stockCount", from: was?.base === undefined ? "" : `${num(r2(was.base / f.factor))} ${f.name}`, to: `${num(r2(base / f.factor))} ${f.name}` }]);
  return null;
}
export async function orderLevelsRoute(c: Ctx, M: string, path: string, b: any): Promise<Response | null> {
  const { db, json, fail } = c, levels = () => db.from("app_order_levels");
  const board = async () => json(boardView(await loadBoard(db), c.canEdit));
  if (M === "GET" && path === "order-levels") return await board();
  let m = path.match(/^order-levels\/item\/([^/]{1,200})\/trail$/);
  if (m && M === "GET") {
    const b = await loadBoard(db), i = b.items.find((x: any) => x.id === decodeURIComponent(m![1]));
    return i && linksOf(i).length ? json(await trail(db, b, i)) : fail("gone", 409);
  }
  if (!c.canEdit) return fail("forbidden", 403);
  m = path.match(/^order-levels\/item\/([^/]{1,200})(\/hint-off|\/count|\/trail)?$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    const was = await levels().select("warn,keep,pack").eq("item_id", id).maybeSingle();
    if (was.error) return fail("load_failed", 503);
    if (m[2] === "/count") {
      if (M !== "POST" && M !== "DELETE") return null;
      const bad = await saveCount(c, M, id, b);
      if (bad) return bad;
      c.later(checkLevels(db));
      return await board();
    }
    if (M === "POST" && m[2] === "/hint-off") {
      const { error } = await levels().update({ hint_off_until: dayMinus(today(), -30) }).eq("item_id", id);
      return error ? fail("save_failed", 503) : await board();
    }
    if (m[2]) return null;
    const item = await db.from("app_items").select("id,name,unit_id,kind,stock_item,stock_items").eq("id", id).maybeSingle();
    if (item.error) return fail("load_failed", 503);
    if (!item.data) return fail("gone", 409);
    const words = (l: any) => l ? `${num(l.warn)} / ${num(l.keep)}` : "";
    if (M === "DELETE") {
      const { error } = await levels().delete().eq("item_id", id);
      if (error) return fail("save_failed", 503);
      if (was.data) await c.log("item", item.data.name, [{ k: "orderLevel", from: words(was.data), to: "" }]);
      return await board();
    }
    if (M !== "PUT") return null;
    const l = OL().clean(b), names = linksOf(item.data);
    if (!l) return fail("invalid_level", 422);
    if (!names.length || item.data.kind === "expense") return fail("not_linked", 422);
    const [cat, units] = await Promise.all([catalogResult(db), all(() => db.from("app_units").select("id,en,ku,ar").order("id"))]);
    if (cat.error) return fail("load_failed", 503);
    const data = cat.data?.data ?? {}, t = (data.titems ?? []).find((x: any) => x.name === names[0]);
    if (!t) return fail("not_linked", 422);
    const pack = b.pack === null || b.pack === undefined ? null : Number(b.pack);
    if (pack !== null && !(pack > 0 && pack <= 1e7)) return fail("invalid_input", 422);
    const f = OL().orderFormat(item.data, t, units, pack);
    if (!f?.factor) return fail("pack_needed", 422);
    const same = was.data && Number(was.data.warn) === l.warn && Number(was.data.keep) === l.keep;
    // A changed level starts over: it may warn again, and the old "raise it" days no longer count.
    const { error } = await levels().upsert({ item_id: id, ...l, zone: OL().MAIN, unit_id: f.unitId, pack, updated_by: c.account, updated_at: new Date().toISOString(), ...(same ? {} : { alerted_at: null, out_days: [], is_out: false, hint_off_until: null }) });
    if (error) return fail("save_failed", 503);
    // One kind of warning per item: the older low stock alert gives way to the level.
    if (!same) await c.log("item", item.data.name, [{ k: "orderLevel", from: words(was.data), to: words(l) }]);
    c.later(checkLevels(db));
    return await board();
  }
  if (M === "POST" && path === "order-levels/busy") {
    const name = typeof b.name === "string" ? b.name.trim().slice(0, 60) : "", percent = Math.round(Number(b.percent));
    if (!name || !DATE.test(b.from) || !DATE.test(b.to) || b.to < b.from || b.to < today() || Date.parse(b.to) - Date.parse(b.from) > 62 * DAY || !(percent >= 5 && percent <= 400)) return fail("invalid_input", 422);
    const { error } = await db.from("app_busy_days").insert({ name, from_day: b.from, to_day: b.to, percent, created_by: c.account });
    return error ? fail("save_failed", 503) : await board();
  }
  if (M === "DELETE" && (m = path.match(/^order-levels\/busy\/([0-9a-f-]{36})$/))) {
    const { error } = await db.from("app_busy_days").delete().eq("id", m[1]);
    return error ? fail("save_failed", 503) : await board();
  }
  if (M === "PUT" && (m = path.match(/^order-levels\/minimum\/([^/]{1,200})$/))) {
    const id = decodeURIComponent(m[1]), amount = b.amount === null ? null : Math.round(Number(b.amount)), table = db.from("app_supplier_minimums");
    if (amount !== null && !(amount >= 0 && amount <= 1e9)) return fail("invalid_input", 422);
    const { error } = await (amount === null ? table.delete().eq("supplier_id", id) : table.upsert({ supplier_id: id, amount, updated_by: c.account, updated_at: new Date().toISOString() }));
    return error ? fail("save_failed", 503) : await board();
  }
  return null;
}
