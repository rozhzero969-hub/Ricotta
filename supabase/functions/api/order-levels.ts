/* Order levels (Rozh, 2026-12-23): per ordering item, "warn me below" and "always keep", counted in the
   item's buying format. The order is worked out only from the stock Ricotta Restaurant shows and what is
   already on the way (_shared/order-levels.js); nothing is taken from habits and nothing is guessed. When
   the stock read is old, or an item can't be counted, no order is prepared and the reason is said.
     GET    order-levels                     the board
     PUT    order-levels/item/<id>           {warn, keep, zone, pack}
     DELETE order-levels/item/<id>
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
const DAY = 86400_000;
const env = (k: string) => (globalThis as any).Deno?.env?.get?.(k) ?? "";
export const today = (at = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" }).format(at);
const dayMinus = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") - n * DAY).toISOString().slice(0, 10);
export const linksOf = (i: any): string[] => Array.isArray(i.stock_items) && i.stock_items.length ? i.stock_items : i.stock_item ? [i.stock_item] : [];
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

/* Everything the board needs, read together. */
export async function loadBoard(db: any) {
  const app = (t: string) => db.from(`app_${t}`), day = today();
  const [items, units, suppliers, levels, busy, minimums, cat, inv, orders] = await Promise.all([
    all(() => app("items").select("id,name,unit_id,supplier_id,available,kind,stock_item,stock_items").order("id")),
    all(() => app("units").select("id,en,ku,ar").order("id")),
    all(() => app("suppliers").select("id,name").order("id")),
    all(() => app("order_levels").select("*").order("item_id")),
    all(() => app("busy_days").select("id,name,from_day,to_day,percent").gte("to_day", day).order("from_day")),
    all(() => app("supplier_minimums").select("supplier_id,amount").order("supplier_id")),
    catalogResult(db), bookInvoices(db),
    all(() => app("orders").select("id,sent_at").eq("status", "sent").gte("sent_at", new Date(Date.now() - (OL().WAY_DAYS + 1) * DAY).toISOString()).order("id")),
  ]);
  if (cat.error) throw cat.error;
  if (inv.error) throw inv.error;
  const lines = orders.length ? await all(() => app("order_lines").select("order_id,item_id,supplier_id,unit_id,qty").in("order_id", orders.map((o: any) => o.id)).order("id")) : [];
  const data = cat.data?.data ?? {}, titems = new Map<string, any>((data.titems ?? []).map((t: any) => [t.name, t]));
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
  const ctx = { items, units, titems, levels, busy, minimums: minimumsOf(minimums, invoices, match), price, stockAt: data.stockAt ?? cat.data?.updated_at ?? null, now: Date.now(), today: day,
    way: OL().onTheWay(ordered, arrivals, new Map(items.map((i: any) => [i.id, linksOf(i)])), day),
    sentToday: new Set(ordered.filter((o: any) => o.day === day).map((o: any) => o.supplierId)) };
  return { ...ctx, suppliers, zones: (data.zones ?? []).map((z: any) => z?.name ?? z), savedMinimums: minimums, levelOf, formatsOf, board: OL().board(ctx) };
}
export type Loaded = Awaited<ReturnType<typeof loadBoard>>;

const r2 = (n: number) => Math.round(n * 100) / 100;
/* The page: every linked item, with a level or not, and what it holds in each storage in its own format. */
function boardView(b: Loaded, canEdit: boolean) {
  const row = new Map<string, any>(b.board.rows.map((r: any) => [r.itemId, r])), out: any[] = [], unlinked: any[] = [];
  for (const i of b.items) {
    if (i.kind === "expense") continue;
    const names = linksOf(i);
    if (!names.length) { unlinked.push({ itemId: i.id, name: i.name, supplierId: i.supplier_id }); continue; }
    const found = names.map((n) => b.titems.get(n)).filter(Boolean), l = b.levelOf.get(i.id), f = OL().orderFormat(i, found[0], b.units, l?.pack);
    const zones: Record<string, number> = {};
    if (f?.factor) for (const t of found) for (const [z, q] of Object.entries(t.stock ?? {})) if (Number(q) > 0) zones[z] = r2((zones[z] ?? 0) + Number(q) / f.factor);
    const way = b.way.get(i.id);
    out.push({ itemId: i.id, name: i.name, supplierId: i.supplier_id ?? null, unitId: f?.unitId ?? i.unit_id, unit: f?.name ?? "", factor: f?.factor ?? null, base: found[0]?.base ?? null,
      zones, zone: l?.zone ?? OL().bestZone(found), way: way && f?.factor ? r2(way.base / f.factor) : 0,
      ...(l ? { level: { warn: Number(l.warn), keep: Number(l.keep), pack: l.pack ? Number(l.pack) : null, hint: OL().raise(l, b.today) } } : {}),
      state: found.length ? row.get(i.id)?.state ?? (f?.factor ? null : "pack") : "gone", ...(row.get(i.id)?.have !== undefined ? row.get(i.id) : {}) });
  }
  return { at: b.stockAt, stale: b.board.stale, busy: b.board.busy, days: b.busy.map((d: any) => ({ id: d.id, name: d.name, from: d.from_day, to: d.to_day, percent: d.percent })),
    canEdit, zones: b.zones, rows: out, unlinked, orders: b.board.orders,
    minimums: Object.fromEntries([...b.minimums].map(([k, v]: any) => [k, v])), today: b.today };
}

/* The flag every item carries on the Order screen: its formats when there are several, and its level. */
export async function orderItemExtras(db: any, items: any[], titems: Map<string, any>, units: any[]) {
  const { data, error } = await db.from("app_order_levels").select("item_id,warn,keep,zone,pack").limit(5000);
  const levels = new Map<string, any>(error ? [] : (data ?? []).map((l: any) => [l.item_id, l]));
  return (i: any) => {
    const names = i.stockItems?.length ? i.stockItems : i.stockItem ? [i.stockItem] : [], found = names.map((n: string) => titems.get(n)).filter(Boolean), l = levels.get(i.id);
    const formats = OL().formats({ unit_id: i.unit }, found[0], units, l?.pack), f = OL().orderFormat({ unit_id: i.unit }, found[0], units, l?.pack);
    const have = l && f?.factor && found.length ? found.reduce((n: number, t: any) => n + OL().stockIn(t, l.zone), 0) / f.factor : null;
    return { ...(formats.length > 1 ? { formats: formats.map((x: any) => x.unitId) } : {}), ...(f && f.unitId !== i.unit ? { orderUnit: f.unitId } : {}),
      ...(l && have !== null ? { level: { warn: Number(l.warn), keep: Number(l.keep), have: r2(have), unitId: f.unitId, zone: l.zone, low: have < Number(l.warn) - 1e-6 } } : {}) };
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
    if (b.board.stale) return 0;
    const low: any[] = [], now = new Date().toISOString();
    for (const r of b.board.rows) {
      if (r.have === undefined) continue;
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
  return { order, blocked, why: order ? null : !rows.length ? "levels" : b.board.stale ? "stale" : blocked.length === rows.length ? "blocked" : "fine", sentToday: b.sentToday.has(supplierId) };
}
export async function preparedFor(db: any, ids: string[]) {
  const b = await loadBoard(db);
  return { at: b.stockAt, stale: b.board.stale, suppliers: ids.map((id) => { const o = orderFor(b, id); return { supplierId: id, why: o.why, blocked: o.blocked, held: !!o.order?.held, lines: (o.order?.lines ?? []).map((l: any) => ({ itemId: l.itemId, qty: l.qty, unitId: l.unitId })) }; }) };
}

type Ctx = { db: any; json: (b: unknown, s?: number) => Response; fail: (e: string, s?: number) => Response; account: string; canEdit: boolean; log: (type: string, name: string, fields: any[]) => PromiseLike<unknown>; later: (p: Promise<unknown>) => void };
const DATE = /^\d{4}-\d\d-\d\d$/;
export async function orderLevelsRoute(c: Ctx, M: string, path: string, b: any): Promise<Response | null> {
  const { db, json, fail } = c, levels = () => db.from("app_order_levels");
  const board = async () => json(boardView(await loadBoard(db), c.canEdit));
  if (M === "GET" && path === "order-levels") return await board();
  if (!c.canEdit) return fail("forbidden", 403);
  let m = path.match(/^order-levels\/item\/([^/]{1,200})(\/hint-off)?$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    const was = await levels().select("warn,keep,zone,pack").eq("item_id", id).maybeSingle();
    if (was.error) return fail("load_failed", 503);
    if (M === "POST" && m[2]) {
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
    const l = OL().clean(b.warn, b.keep), names = linksOf(item.data);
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
    const zones = (data.zones ?? []).map((z: any) => z?.name ?? z);
    if (b.zone !== OL().ALL && !zones.includes(b.zone)) return fail("invalid_input", 422);
    const same = was.data && Number(was.data.warn) === l.warn && Number(was.data.keep) === l.keep && was.data.zone === b.zone;
    // A changed level starts over: it may warn again, and the old "raise it" days no longer count.
    const { error } = await levels().upsert({ item_id: id, ...l, zone: b.zone, unit_id: f.unitId, pack, updated_by: c.account, updated_at: new Date().toISOString(), ...(same ? {} : { alerted_at: null, out_days: [], is_out: false, hint_off_until: null }) });
    if (error) return fail("save_failed", 503);
    // One kind of warning per item: the older low stock alert gives way to the level.
    await db.from("app_items").update({ low_alert: null, low_alerted_at: null }).eq("id", id).not("low_alert", "is", null);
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
