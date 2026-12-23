// Rico's analysis (Rozh, 2026-12-22: "make him smarter"), used by assistant.ts. Every number is worked out
// here from real rows; the AI chooses the question and says what the answer means.
//   analyze_data    any question over orders, invoices or transfers: filters, one or two groupings, a
//                   measure, the period before for comparison, and optionally a chart under the reply
//   stock_forecast  when each item runs out at its real pace, and how much covers the next N days
//   kitchen_check   goes through the whole kitchen (late orders, items about to run out, prices that went up,
//                   the same item cheaper elsewhere, invoices entered twice, suppliers costing more, recipes
//                   that keep little) and ranks what it finds by urgency and money
// Nothing here writes anything. Access follows the same roles as the rest of Rico.
import "../_shared/search.js";
import "../_shared/transfers.js";
import "../_shared/stock-link.js";
import { catalogOf } from "./receipts.ts";
import { coverageNote, invoicesFor } from "./rico-invoices.ts";
import { ricoRecipes } from "./recipes.ts";
import { NO_RECEIPTS, NO_TRANSFERS, needsAttention } from "./rico-tools.ts";
import { readMonthNow } from "./rr-reader.ts";

type Emit = (event: Record<string, unknown>) => void;
const search = (globalThis as any).RicottaSearch;
const T = (globalThis as any).RicottaTransfers;
const SL = (globalThis as any).RicottaStockLink;
const DAY = 86400_000;
const cardId = (k: string) => `${k}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const str = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
const addDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY);
const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const erbilDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const r2 = (n: number) => Math.round(n * 100) / 100;
const pctOf = (a: number, b: number) => b ? Math.round((a - b) / b * 1000) / 10 : null;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2); return !s.length ? 0 : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const withTimeout = <V>(p: PromiseLike<V>, label: string, ms = 12_000): Promise<V> => new Promise((ok, no) => {
  const t = setTimeout(() => no(new Error(`${label}_timeout`)), ms);
  p.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); no(e); });
});

/* ================= the period ================= */
const MAX_RANGE = 184;
export function rangeFor(a: any, today: string): { from: string; to: string } | { error: string } {
  const p = str(a?.period, 20) || (a?.from ? "custom" : "last_30_days"), month = today.slice(0, 7);
  const lastEnd = addDays(`${month}-01`, -1);
  if (p === "today") return { from: today, to: today };
  if (p === "yesterday") return { from: addDays(today, -1), to: addDays(today, -1) };
  const last = p.match(/^last_(\d{1,3})_days$/);
  if (last) { const n = Math.min(MAX_RANGE, Math.max(1, Number(last[1]))); return { from: addDays(today, -(n - 1)), to: today }; }
  if (p === "this_month") return { from: `${month}-01`, to: today };
  if (p === "last_month") return { from: `${lastEnd.slice(0, 7)}-01`, to: lastEnd };
  if (p !== "custom" || !isDay(a?.from)) return { error: "period is today, yesterday, last_7_days, last_30_days (any number of days), this_month, last_month, or custom with from and to (YYYY-MM-DD)." };
  const to = isDay(a?.to) && a.to <= today ? a.to : today;
  if (a.from > to) return { error: "from is after to." };
  if (daysBetween(a.from, to) >= MAX_RANGE) return { error: `At most ${MAX_RANGE} days at once. Ask for a shorter period.` };
  return { from: a.from, to };
}
/* The period it is compared with: the same number of days before it; a whole or part month with the same
   days of the month before (fair for a month that is not over). */
export function rangeBefore(r: { from: string; to: string }, period: string) {
  if (period === "this_month" || period === "last_month") {
    const end = addDays(r.from, -1), from = `${end.slice(0, 7)}-01`;
    const to = period === "last_month" ? end : addDays(from, Math.min(daysBetween(r.from, r.to), daysBetween(from, end)));
    return { from, to };
  }
  const n = daysBetween(r.from, r.to) + 1;
  return { from: addDays(r.from, -n), to: addDays(r.from, -1) };
}
const monthsIn = (from: string, to: string) => { const out: string[] = []; for (let d = `${from.slice(0, 7)}-01`; d <= to; d = addDays(`${d.slice(0, 7)}-28`, 5).slice(0, 7) + "-01") out.push(d.slice(0, 7)); return out; };

/* ================= the rows ================= */
type Fact = { doc: string; day: string; supplier: string; item: string; storage: string; from_storage: string; unit: string; qty: number; money: number };
type Doc = { doc: string; day: string; supplier: string; storage: string; from_storage: string; money: number };
type Facts = { lines: Fact[]; docs: Doc[]; note?: string; oldest?: string };

const orderFacts = (w: any): Facts => {
  const unit = (id: string | null) => (w.units as any[]).find((u) => u.id === id)?.en ?? id ?? "";
  const lines: Fact[] = [], docs = new Map<string, Doc>();
  for (const o of w.history as any[]) for (const l of o.lines) {
    const supplier = l.supplierName ?? "No supplier", key = `${o.id}|${supplier}`;
    docs.set(key, { doc: o.id, day: o.date, supplier, storage: "", from_storage: "", money: 0 });
    lines.push({ doc: o.id, day: o.date, supplier, item: l.name, storage: "", from_storage: "", unit: unit(l.unitId), qty: Number(l.qty) || 0, money: 0 });
  }
  return { lines, docs: [...docs.values()], oldest: (w.history as any[])[0]?.date };
};
async function invoiceFacts(db: any, months: string[], read: any): Promise<Facts & { error?: string }> {
  const got: any = await invoicesFor(db, months, read);
  if (got.notSetUp && !got.rows.length) return { lines: [], docs: [], error: "not_set_up" };
  const lines: Fact[] = [], docs: Doc[] = [];
  for (const r of got.rows) {
    const supplier = r.supplier_name || "No supplier";
    docs.push({ doc: r.id, day: r.entry_date, supplier, storage: "", from_storage: "", money: Number(r.total) || 0 });
    for (const l of Array.isArray(r.lines) ? r.lines : []) if (l?.item) {
      const qty = Number(l.qty) || 0;
      lines.push({ doc: r.id, day: r.entry_date, supplier, item: l.item, storage: "", from_storage: "", unit: l.unit || "", qty, money: Number(l.line_total) || qty * (Number(l.unit_cost) || 0) });
    }
  }
  const missing = got.unavailableMonths?.length ? `Nothing could be read for ${got.unavailableMonths.join(", ")}.` : "";
  return { lines, docs, note: [coverageNote(got), missing].filter(Boolean).join(" ") || undefined };
}
async function transferFacts(db: any, from: string): Promise<Facts> {
  const lines: Fact[] = [], docs: Doc[] = [];
  for (let page = 0; page < 5; page++) {
    const { data, error } = await withTimeout<any>(db.from("app_rr_transfers").select("id,from_zone,to_zone,lines,for_day,moved_at,mode")
      .eq("status", "moved").gte("moved_at", `${from}T00:00:00+03:00`).order("moved_at", { ascending: false }).order("id").range(page * 1000, page * 1000 + 999), "transfers");
    if (error) throw new Error("transfers_unavailable");
    for (const r of data ?? []) {
      if (r.mode === "practice" || !r.moved_at) continue;
      const day = r.for_day || erbilDay(new Date(r.moved_at)), base = { doc: r.id, day, supplier: "", storage: r.to_zone || "", from_storage: r.from_zone || "" };
      docs.push({ ...base, money: 0 });
      for (const l of r.lines ?? []) if (l?.item) lines.push({ ...base, item: l.item, unit: l.unit || "", qty: Number(l.qty) || 0, money: 0 });
    }
    if ((data ?? []).length < 1000) break;
  }
  return { lines, docs };
}

/* Every name that matches what was written: whole words first ("cheese" is every cheese), then typos. */
export function matching(names: string[], q: unknown, aliases = new Map<string, string[]>()): Set<string> | null {
  const terms = (Array.isArray(q) ? q : String(q ?? "").split(/[,،]/)).map((x) => str(x, 80)).filter(Boolean).slice(0, 10);
  if (!terms.length) return null;
  const all = [...new Set(names)], out = new Set<string>();
  for (const term of terms) {
    const words = (n: string) => [n, ...(aliases.get(search.normalize(n)) ?? [])];
    const same = all.filter((n) => search.normalize(n) === search.normalize(term));
    let hit = same.length ? same : all.filter((n) => Number.isFinite(search.score(term, words(n), false)));
    if (!hit.length) {
      const near = all.map((n) => ({ n, s: search.score(term, words(n)) })).filter((x) => Number.isFinite(x.s)).sort((x, y) => x.s - y.s);
      hit = near.filter((x) => x.s === near[0].s).map((x) => x.n);
    }
    hit.forEach((n) => out.add(n));
  }
  return out;
}
/* Kurdish, Arabic and English names people use for an item, from the Orders catalog. */
const aliasMap = (w: any) => {
  const m = new Map<string, string[]>();
  for (const i of w.items ?? []) for (const n of [i.name, ...SL.linksOf(i)]) if (n) m.set(search.normalize(n), [i.name, ...(i.aliases ?? [])]);
  return m;
};

/* ================= analyze_data ================= */
const MEASURES: Record<string, string[]> = {
  orders: ["orders", "lines", "quantity"],
  invoices: ["spending", "invoices", "quantity", "average_price", "average_invoice"],
  transfers: ["transfers", "lines", "quantity"],
};
const GROUPS: Record<string, string[]> = {
  orders: ["day", "week", "month", "weekday", "supplier", "item"], invoices: ["day", "week", "month", "weekday", "supplier", "item"],
  transfers: ["day", "week", "month", "weekday", "item", "storage", "from_storage"],
};
const TIME = new Set(["day", "week", "month", "weekday"]);
const keyOf = (x: any, g: string) => g === "day" ? x.day : g === "month" ? x.day.slice(0, 7) : g === "weekday" ? String(weekdayOf(x.day))
  : g === "week" ? addDays(x.day, -((weekdayOf(x.day) + 1) % 7)) : x[g];   // the kitchen's week starts on Saturday

/* One period's figures: a map from group (and unit, so different units are never added) to its value. */
function measure(f: Facts, r: { from: string; to: string }, groups: string[], what: string, keep: (x: any) => boolean, byLines: boolean) {
  const inside = (x: any) => x.day >= r.from && x.day <= r.to && keep(x);
  const qty = what === "quantity" || what === "average_price", out = new Map<string, { keys: string[]; unit: string; qty: number; money: number; n: number; docs: Set<string> }>();
  const rows: any[] = byLines || qty || what === "lines" || groups.includes("item") ? f.lines.filter(inside) : f.docs.filter(inside);
  for (const x of rows) {
    const keys = groups.map((g) => keyOf(x, g)), unit = qty ? x.unit : "", k = [...keys, unit].join("\u0001");
    const o = out.get(k) ?? out.set(k, { keys, unit, qty: 0, money: 0, n: 0, docs: new Set() }).get(k)!;
    o.n++; o.docs.add(x.doc); o.money += x.money; o.qty += x.qty ?? 0;
  }
  const value = (o: any) => what === "quantity" ? r2(o.qty) : what === "lines" ? o.n : what === "spending" ? Math.round(o.money)
    : what === "average_price" ? (o.qty ? Math.round(o.money / o.qty) : 0) : what === "average_invoice" ? Math.round(o.money / o.docs.size) : o.docs.size;
  return new Map([...out].map(([k, o]) => [k, { keys: o.keys, unit: o.unit, value: value(o) }]));
}
const label = (g: string, k: string) => g === "weekday" ? WEEKDAYS[Number(k)] : k || "none";

export async function analyzeData(db: any, w: any, a: any, emit: Emit, read = readMonthNow) {
  const data = str(a?.data, 20);
  if (!MEASURES[data]) return { error: "data is orders, invoices or transfers." };
  if (data === "orders" && !w.can.history) return { error: "no_access", note: "This person has no History access, so past orders can't be used. Say so briefly." };
  if (data === "invoices" && !w.can.receipts) return NO_RECEIPTS;
  if (data === "transfers" && !w.can.transfers) return NO_TRANSFERS;
  const what = str(a?.measure, 20) || MEASURES[data][0];
  if (!MEASURES[data].includes(what)) return { error: `measure for ${data} is one of ${MEASURES[data].join(", ")}.` };
  const groups = [...new Set([a?.group_by, a?.then_by].map((g) => str(g, 20)).filter((g) => g && g !== "none"))];
  const wrong = groups.find((g) => !GROUPS[data].includes(g));
  if (wrong) return { error: `${data} can be grouped by ${GROUPS[data].join(", ")}.` };
  const today: string = w.now.date, range = rangeFor(a, today);
  if ("error" in range) return range;
  const before = a?.compare === true ? rangeBefore(range, str(a?.period, 20)) : null;
  const start = before?.from ?? range.from;
  const f: Facts & { error?: string } = data === "orders" ? orderFacts(w) : data === "invoices" ? await invoiceFacts(db, monthsIn(start, range.to), read) : await transferFacts(db, start);
  if (f.error) return { error: f.error, note: "The invoices can't be read from Ricotta Restaurant yet. Say so." };

  const aliases = aliasMap(w), filters: any = {}, problems: string[] = [];
  const pick = (field: string, q: unknown, names: string[]) => {
    if (!str(Array.isArray(q) ? q.join(",") : q)) return null;
    const hit = matching(names, q, field === "item" ? aliases : undefined);
    if (!hit?.size) { problems.push(`no ${field.replace("_", " ")} matches "${str(q, 60)}"`); return null; }
    filters[field] = [...hit].slice(0, 12);
    return hit;
  };
  const items = pick("item", a?.item, f.lines.map((l) => l.item)), sup = pick("supplier", a?.supplier, f.docs.map((d) => d.supplier));
  const to = pick("storage", a?.storage, f.docs.map((d) => d.storage)), from = pick("from_storage", a?.from_storage, f.docs.map((d) => d.from_storage));
  if (problems.length) return { error: "not_found", problems, note: "Nothing in the data has that name. Say so, or try another spelling or a wider period.", known: data === "transfers" ? [...new Set(f.docs.map((d) => d.storage))].slice(0, 30) : [...new Set(f.docs.map((d) => d.supplier))].slice(0, 40) };
  const wd = Array.isArray(a?.weekdays) ? new Set(a.weekdays.map((x: any) => WEEKDAYS.findIndex((d) => d.toLowerCase().startsWith(str(x, 9).toLowerCase().slice(0, 3))))) : null;
  const keep = (x: any) => (!items || items.has(x.item)) && (!sup || sup.has(x.supplier)) && (!to || to.has(x.storage)) && (!from || from.has(x.from_storage)) && (!wd?.size || wd.has(weekdayOf(x.day)));
  const byLines = !!items;
  const now = measure(f, range, groups, what, keep, byLines), was = before ? measure(f, before, groups, what, keep, byLines) : null;
  // Days, weeks and weekdays with nothing are shown as 0, so a gap is seen and not skipped.
  const g = groups[0];
  if (groups.length === 1 && TIME.has(g) && !["average_price", "average_invoice"].includes(what)) {
    const units = [...new Set([...now.values()].map((x) => x.unit))];
    if (units.length === 1) for (let d = range.from; d <= range.to; d = addDays(d, 1)) {
      const k = keyOf({ day: d }, g), id = `${k}\u0001${units[0]}`;
      if ((!wd?.size || wd.has(weekdayOf(d))) && !now.has(id)) now.set(id, { keys: [k], unit: units[0], value: 0 });
    }
  }
  const change = (id: string, v: number) => { if (!was) return {}; const b = was.get(id)?.value ?? 0; return { before: b, change: r2(v - b), change_pct: pctOf(v, b) }; };
  let rows = [...now].map(([id, x]) => ({ ...Object.fromEntries(groups.map((n, i) => [n, label(n, x.keys[i])])), ...(x.unit ? { unit: x.unit } : {}), value: x.value, ...change(id, x.value), _k: x.keys[0] ?? "" }));
  // What was there before and is gone now matters too.
  if (was && !TIME.has(g)) for (const [id, x] of was) if (!now.has(id)) rows.push({ ...Object.fromEntries(groups.map((n, i) => [n, label(n, x.keys[i])])), ...(x.unit ? { unit: x.unit } : {}), value: 0, before: x.value, change: -x.value, change_pct: -100, _k: x.keys[0] ?? "" } as any);
  const sort = str(a?.sort, 12) || (TIME.has(g) ? "time" : "biggest");
  rows.sort((x: any, y: any) => sort === "time" ? (g === "weekday" ? (WEEKDAYS.indexOf(x[g]) + 1) % 7 - (WEEKDAYS.indexOf(y[g]) + 1) % 7 : x._k.localeCompare(y._k)) || y.value - x.value
    : sort === "smallest" ? x.value - y.value : sort === "change" ? Math.abs(y.change ?? 0) - Math.abs(x.change ?? 0) : y.value - x.value);
  const found = rows.length, limit = Math.max(1, Math.min(Math.floor(Number(a?.limit) || 40), 100));
  const total = measure(f, range, [], what, keep, byLines), totalWas = before ? measure(f, before, [], what, keep, byLines) : null;
  const totals = [...total].map(([id, x]) => ({ ...(x.unit ? { unit: x.unit } : {}), value: x.value, ...(totalWas ? { before: totalWas.get(id)?.value ?? 0, change_pct: pctOf(x.value, totalWas.get(id)?.value ?? 0) } : {}) }));
  const values = rows.map((x: any) => x.value), sum = values.reduce((n, v) => n + v, 0), oneUnit = new Set(rows.map((x: any) => x.unit ?? "")).size === 1;
  if (oneUnit && !TIME.has(g) && ["spending", "quantity", "lines"].includes(what) && sum > 0) rows = rows.map((x: any) => ({ ...x, share_pct: Math.round(x.value / sum * 1000) / 10 }));
  const list = rows.slice(0, limit).map(({ _k, ...x }: any) => x);

  const kind = str(a?.chart, 10);
  let drawn = false;
  const money = ["spending", "average_price", "average_invoice"].includes(what), unit = money ? "IQD" : oneUnit ? (rows[0] as any)?.unit ?? "" : "";
  if (["bars", "line", "share"].includes(kind) && groups.length === 1 && oneUnit && list.length > 1) {
    const shown = kind === "share" ? rows.filter((x: any) => x.value > 0).slice(0, 30) : TIME.has(g) ? rows.slice(0, 62) : rows.slice(0, 12);
    drawn = true;
    emit({ type: "proposal", proposal: { id: cardId("h"), kind: "chart", data, chart: kind, group: g, measure: what, unit, title: str(a?.title, 70), from: range.from, to: range.to,
      average: money && what !== "spending", rows: shown.map((x: any) => [x._k, x.value]), ...(was && kind === "line" && TIME.has(g) && g !== "month" ? { before: earlier(was, before!, range, g, shown) } : {}) } });
  }
  return {
    data, measure: what, period: `${range.from} to ${range.to}`, ...(before ? { compared_with: `${before.from} to ${before.to}` } : {}), ...(Object.keys(filters).length ? { filters } : {}),
    totals, ...(groups.length ? { rows: list, groups_found: found, ...(found > list.length ? { not_listed: found - list.length } : {}) } : {}),
    ...(groups.length === 1 && TIME.has(g) && values.length > 4 ? { typical: r2(median(values)), highest: (rows as any[]).reduce((m, x) => x.value > m.value ? x : m)[g], days_with_nothing: values.filter((v) => !v).length } : {}),
    how: data === "invoices" ? `Money is IQD from Ricotta Restaurant's invoices${what === "spending" ? byLines || groups.includes("item") ? ", added up from the lines (delivery not included)" : ", whole invoices with delivery" : ""}.` : data === "orders" ? "Sent orders in this app." : "Transfers that were moved.",
    ...(f.oldest && f.oldest > start ? { data_starts: f.oldest, warning: `Orders are only kept from ${f.oldest}: days before it are missing, not zero.` } : {}),
    ...(f.note ? { coverage: f.note } : {}),
    note: `${drawn ? "The app shows this as a chart under your reply: say what it means, do not list its rows. " : ""}${unit === "" && what === "quantity" ? "Different units are never added together. " : ""}Lead with the finding, then the reason if another lookup shows it.`,
  };
}
/* The period before, point by point, for a second line in the chart. */
function earlier(was: Map<string, any>, before: { from: string }, range: { from: string }, g: string, shown: any[]) {
  if (g === "weekday") return shown.map((x) => was.get(`${x._k}\u0001`)?.value ?? [...was.values()].find((v) => v.keys[0] === x._k)?.value ?? 0);
  const back = daysBetween(before.from, range.from);
  return shown.map((x) => [...was.values()].find((v) => v.keys[0] === addDays(x._k, -back))?.value ?? 0);
}

/* ================= stock_forecast ================= */
/* What is bought of each item, as a pace over USE_DAYS days (the last 28 days of invoices, and the 28 before).
   What a kitchen buys again and again is what it uses, so this fills in where few transfers were recorded. */
const BUY_DAYS = 28;
export function boughtPace(lines: { item: string; unit: string; qty: number; day: string }[], titems: any[], today: string) {
  const pace = (from: string, to: string) => {
    const m: Map<string, any> = SL.usage([{ lines: lines.filter((l) => l.day > from && l.day <= to) }], titems);
    for (const [k, v] of m) if (v.n < 2) m.delete(k); else v.base *= SL.USE_DAYS / BUY_DAYS;
    return m;
  };
  const cut = addDays(today, -BUY_DAYS);
  return { now: pace(cut, today), before: pace(addDays(cut, -BUY_DAYS), cut) };
}
/* The real pace an item leaves a storage: the last 14 days and the 14 before, so a change in pace shows. In
   Main Storage, where everything bought arrives, the buying pace is used when it is the faster of the two:
   both can miss some use, neither invents any. */
async function stockPace(db: any, zoneAsked?: string, invoices?: { today: string; read: any }) {
  const cat: any = await withTimeout(catalogOf(db), "catalog"), titems: any[] = cat.titems ?? [];
  if (!titems.length) return { error: "no_stock", note: "Rico has not read the stock from Ricotta Restaurant yet. Say so." };
  const zones: string[] = T.zonesOf(cat);
  let zone = zones.includes("Main Storage") ? "Main Storage" : zones[0];
  if (zoneAsked) { const z = matching(zones, zoneAsked); if (z?.size !== 1) return { error: "unclear", note: "Ask which storage.", storages: zones }; zone = [...z][0]; }
  const since = (n: number) => new Date(Date.now() - n * DAY).toISOString();
  const { data, error } = await withTimeout<any>(db.from("app_rr_transfers").select("from_zone,lines,moved_at,mode").eq("status", "moved").eq("from_zone", zone)
    .gte("moved_at", since(2 * SL.USE_DAYS)).order("moved_at", { ascending: false }).limit(3000), "transfers");
  if (error) throw new Error("transfers_unavailable");
  const cut = since(SL.USE_DAYS), rows = (data ?? []) as any[];
  const used: Map<string, any> = SL.usage(rows.filter((r) => r.moved_at >= cut), titems, zone);
  const usedBefore: Map<string, any> = SL.usage(rows.filter((r) => r.moved_at < cut), titems, zone);
  const lastBought = new Map<string, string>();
  if (invoices && zone === "Main Storage") {
    const f = await invoiceFacts(db, monthsIn(addDays(invoices.today, -2 * BUY_DAYS), invoices.today), invoices.read).catch(() => null);
    for (const l of f?.lines ?? []) if (l.qty > 0 && l.day <= invoices.today && l.day > (lastBought.get(l.item) ?? "")) lastBought.set(l.item, l.day);
    const buy = boughtPace(f?.lines ?? [], titems, invoices.today);
    for (const [name, b] of buy.now) if (b.base > (used.get(name)?.base ?? 0)) {
      used.set(name, { ...b, bought: true });
      const was = buy.before.get(name);
      if (was) usedBefore.set(name, was); else usedBefore.delete(name);
    }
  }
  return { zone, titems, at: cat.stockAt ?? cat.at ?? null, used, usedBefore, lastBought };
}
/* What the other storages hold. An item that is bought and goes straight to a kitchen is always at 0 in Main
   Storage: that is not "run out" (2026-12-22: Bawadi chicken, called empty with 963 kg in Al Sharqiyah). */
const elsewhere = (it: any, zone: string): number => Object.keys(it.stock ?? {}).filter((z) => z !== zone).reduce((n, z) => n + Math.max(0, Number(T.available(it, z)) || 0), 0);
const goesStraight = (s: any, it: any) => !!s.used.get(it.name)?.bought && T.available(it, s.zone) <= 0 && elsewhere(it, s.zone) > 0;
export async function stockForecast(db: any, w: any, a: any, read: any = readMonthNow) {
  if (!w.can.transfers) return NO_TRANSFERS;
  const s: any = await stockPace(db, str(a?.storage, 60), w.can.receipts ? { today: w.now.date, read } : undefined);
  if (s.error) return s;
  const cover = Math.max(1, Math.min(Math.floor(Number(a?.cover_days) || 7), 60)), today: string = w.now.date;
  const asked = str(a?.item) ? matching(s.titems.map((i: any) => i.name), a.item, aliasMap(w)) : null;
  if (asked && !asked.size) return { error: "not_found", note: `No stock item matches "${str(a.item, 60)}". Say so.` };
  const orderItem = (name: string) => w.items.find((i: any) => SL.linksOf(i).includes(name));
  const rows: any[] = [];
  for (const it of s.titems) {
    if (asked ? !asked.has(it.name) : !(it.stock && s.zone in it.stock)) continue;
    const u = s.used.get(it.name), have = T.available(it, s.zone), n = u?.n ?? 0;
    if (!asked && n < 2) continue;
    const perDay = n ? u.base / SL.USE_DAYS : 0, was = (s.usedBefore.get(it.name)?.base ?? 0) / SL.USE_DAYS, straight = goesStraight(s, it), others = elsewhere(it, s.zone), days = perDay > 0 && !straight ? have / perDay : null;
    if (!asked && (days === null || days > cover)) continue;
    const show = (base: number) => { const c = T.inCounting(it, base, true); return `${c.qty} ${c.unit}`; }, link = orderItem(it.name);
    rows.push({ item: it.name, in_storage: show(have), used_per_day: perDay ? show(perDay) : null, ...(perDay ? { pace_from: u.bought ? `what was bought in the last ${BUY_DAYS} days` : `what left ${s.zone} in the last ${SL.USE_DAYS} days` } : {}), days_left: days === null ? null : r2(days),
      ...(others > 0 ? { in_other_storages: show(others) } : {}), ...(s.lastBought.has(it.name) ? { last_bought: s.lastBought.get(it.name) } : {}),
      runs_out: straight ? `not known: it goes straight to the kitchens, so ${s.zone} keeps none. It is not empty` : days === null ? null : have <= 0 ? "already empty" : `${WEEKDAYS[weekdayOf(addDays(today, Math.floor(days)))]} ${addDays(today, Math.floor(days))}`,
      pace_change_pct: was ? pctOf(perDay, was) : null, short_for_period: perDay && !straight ? show(Math.max(0, perDay * cover - have)) : null,
      sure: n >= 6 ? "good" : n >= 3 ? "fair" : n ? "weak: seen only " + n + (n === 1 ? " time" : " times") : "no recent use",
      ...(link ? { order_item: { item_id: link.id, name: link.name, unit: w.units.find((x: any) => x.id === link.unit_id)?.en ?? "", supplier: w.suppliers.find((x: any) => x.id === link.supplier_id)?.name ?? null } } : {}) });
  }
  rows.sort((x, y) => (x.days_left ?? 1e9) - (y.days_left ?? 1e9));
  return { storage: s.zone, cover_days: cover, items: rows.slice(0, 40), more: Math.max(0, rows.length - 40) || undefined, stock_read_at: s.at,
    note: rows.length ? `pace_from says where each pace comes from. days_left counts ${s.zone} only; in_other_storages is what Ricotta Restaurant shows in the kitchens (it can be higher than what is really there, when use was not recorded): mention it when it changes the answer. runs_out is a forecast at that pace: say "about". When sure is weak, say the forecast is unsure and do not say that nothing needs ordering. short_for_period is what is missing to cover ${cover} days, in the counting unit; the order unit can differ, so convert only when you know the size, otherwise use the usual amount. Offer one propose_order_draft card for what needs ordering.`
      : `At its real pace nothing in ${s.zone} runs out within ${cover} days.` };
}

/* ================= kitchen_check ================= */
export type Finding = { type: string; level: "now" | "soon" | "money" | "look"; money?: number; [k: string]: unknown };
/* What the invoices show: prices that went up, the same item cheaper from another supplier, and invoices
   that look entered twice. Money is IQD over the last 30 days at the amounts really bought. */
export function invoiceFindings(f: Facts, today: string): Finding[] {
  const out: Finding[] = [], month = addDays(today, -29), by = new Map<string, Map<string, Fact[]>>();
  for (const l of f.lines) {
    if (!(l.qty > 0 && l.money > 0) || l.day > today) continue;
    const k = `${l.item}\u0001${l.unit}`, m = by.get(k) ?? by.set(k, new Map()).get(k)!;
    (m.get(l.supplier) ?? m.set(l.supplier, []).get(l.supplier)!).push(l);
  }
  const price = (l: Fact) => l.money / l.qty;
  for (const [k, sup] of by) {
    const [item, unit] = k.split("\u0001"), last = new Map<string, { price: number; day: string; bought: number; times: number }>();
    for (const [supplier, ls] of sup) {
      ls.sort((x, y) => x.day.localeCompare(y.day));
      const now = ls[ls.length - 1], recent = ls.filter((l) => l.day >= month), bought = recent.reduce((n, l) => n + l.qty, 0);
      last.set(supplier, { price: price(now), day: now.day, bought, times: ls.filter((l) => l.day >= addDays(today, -44)).length });
      const older = ls.filter((l) => l.day < now.day).slice(-4).map(price);
      if (now.day < month || !older.length) continue;
      const usual = median(older), up = pctOf(price(now), usual) ?? 0;
      if (up >= 8 && up <= 300) out.push({ type: "price_up", level: "money", item, unit, supplier, from: Math.round(usual), to: Math.round(price(now)), pct: up, day: now.day, money: Math.round((price(now) - usual) * bought) });
    }
    // Only prices from the last 45 days are compared, and the same unit, so it is a fair offer.
    const live = [...last].filter(([, x]) => x.day >= addDays(today, -44)).sort((x, y) => x[1].price - y[1].price);
    if (live.length > 1) for (const [supplier, x] of live.slice(1)) {
      const save = pctOf(x.price, live[0][1].price) ?? 0;
      if (x.bought > 0 && save >= 8 && save <= 200) out.push({ type: "cheaper", level: "money", item, unit, supplier, cheaper_from: live[0][0], from: Math.round(x.price), to: Math.round(live[0][1].price), day: live[0][1].day, times_at_that_supplier: live[0][1].times, money: Math.round((x.price - live[0][1].price) * x.bought) });
    }
  }
  const same = new Map<string, Doc[]>(), content = new Map<string, string>();
  for (const l of f.lines) content.set(l.doc, (content.get(l.doc) ?? "") + `${l.item}|${l.unit}|${l.qty};`);
  for (const d of f.docs) if (d.money >= 10_000) { const k = `${d.supplier}|${d.money}|${content.get(d.doc) ?? d.doc}`; (same.get(k) ?? same.set(k, []).get(k)!).push(d); }
  for (const g of same.values()) {
    if (g.length > 2) continue;   // the same bread every morning is a habit, not a mistake
    g.sort((x, y) => x.day.localeCompare(y.day));
    for (let i = 1; i < g.length; i++) if (g[i].day >= month && g[i].doc !== g[i - 1].doc && daysBetween(g[i - 1].day, g[i].day) <= 1) out.push({ type: "duplicate", level: "look", supplier: g[i].supplier, day: g[i].day, other_day: g[i - 1].day, money: Math.round(g[i].money) });
  }
  // A supplier costing much more than in the 30 days before.
  const spend = (from: string, to: string) => { const m = new Map<string, number>(); for (const d of f.docs) if (d.day >= from && d.day <= to) m.set(d.supplier, (m.get(d.supplier) ?? 0) + d.money); return m; };
  const now = spend(month, today), was = spend(addDays(month, -30), addDays(month, -1));
  for (const [supplier, v] of now) { const b = was.get(supplier) ?? 0, up = pctOf(v, b); if (b > 0 && up !== null && up >= 30 && v - b >= 50_000) out.push({ type: "spend_up", level: "look", supplier, from: Math.round(b), to: Math.round(v), pct: up, money: Math.round(v - b) }); }
  return out;
}
export async function kitchenCheck(db: any, w: any, emit: Emit, read = readMonthNow) {
  const today: string = w.now.date, found: Finding[] = [], checked: string[] = [], could_not: string[] = [];
  const part = async (name: string, run: () => Promise<void> | void) => { try { await run(); checked.push(name); } catch (e) { console.error("kitchen check", name, String((e as Error)?.message ?? "")); could_not.push(name); } };
  let coverage: string | undefined;
  await Promise.all([
    part("today's orders", () => {
      for (const sp of w.suppliers as any[]) {
        const r = sp.reminder;
        if (!r?.enabled || !/^\d\d:\d\d$/.test(String(r.time))) continue;
        const days: number[] = Array.isArray(r.days) && r.days.length ? r.days.map(Number) : [0, 1, 2, 3, 4, 5, 6], [h, m] = String(r.time).split(":").map(Number), late = w.now.minutes - h * 60 - m;
        if (days.includes(w.now.weekday) && late >= 0 && !w.history.some((o: any) => o.date === today && o.lines.some((l: any) => l.supplierId === sp.id))) found.push({ type: "late", level: "now", supplier: sp.name, minutes: late });
      }
    }),
    ...(w.can.transfers ? [part("Main Storage", async () => {
      const s: any = await stockPace(db, undefined, w.can.receipts ? { today, read } : undefined);
      if (s.error) throw new Error(s.error);
      for (const it of s.titems) {
        const l = SL.level(it, s.used), n = s.used.get(it.name)?.n ?? 0;
        if (n < 2 || (l.level !== "low" && l.level !== "empty")) continue;
        const link = w.items.find((i: any) => SL.linksOf(i).includes(it.name)), bought = s.lastBought.get(it.name);
        // Straight to a kitchen, or fresh every day and here today (bread): nothing to do about it.
        if (goesStraight(s, it) || (s.used.get(it.name)?.bought && bought === today)) continue;
        found.push({ type: "runs_out", level: l.level === "empty" ? "now" : "soon", item: it.name, days: r2(l.days ?? 0), times_used: n, ...(bought ? { last_bought: bought } : {}),
          ...(link ? { order_item_id: link.id, supplier: w.suppliers.find((x: any) => x.id === link.supplier_id)?.name ?? null } : {}) });
      }
    })] : []),
    ...(w.can.receipts ? [part("invoices of the last 60 days", async () => {
      const f = await invoiceFacts(db, monthsIn(addDays(today, -59), today), read);
      if (f.error) throw new Error(f.error);
      coverage = f.note;
      found.push(...invoiceFindings(f, today));
    })] : []),
    ...(w.can.receipts || w.can.transfers ? [part("receipts and transfers waiting for a person", async () => {
      const n: any = await needsAttention(db, w, () => {}), count = (n.receipts?.length ?? 0) + (n.more_receipts ?? 0) + (n.transfers?.length ?? 0) + (n.more_transfers ?? 0);
      if (n.error) throw new Error(n.error);
      if (count) found.push({ type: "waiting", level: "now", count });
    })] : []),
    ...(w.can.recipes ? [part("recipes", async () => {
      const book: any = await ricoRecipes(db, { action: "list" });
      if (book.error) throw new Error(book.error);
      for (const r of book.recipes) if (r.margin_percent !== null && r.margin_percent !== undefined && r.menu_price_iqd && ["low", "loss"].includes(r.state)) found.push({ type: "recipe", level: r.state === "loss" ? "now" : "look", recipe: r.name, margin: r.margin_percent, cost: r.cost_to_make_iqd, price: r.menu_price_iqd });
    })] : []),
  ]);
  const rank: Record<string, number> = { now: 0, soon: 1, money: 2, look: 3 };
  found.sort((x, y) => rank[x.level] - rank[y.level] || (Number(y.money) || 0) - (Number(x.money) || 0) || (Number(y.times_used) || 0) - (Number(x.times_used) || 0));
  // The most important of each kind, so one long list never hides the others.
  const seen: Record<string, number> = {}, top = found.filter((x) => (seen[x.type] = (seen[x.type] ?? 0) + 1) <= 4).slice(0, 14);
  if (top.length) emit({ type: "proposal", proposal: { id: cardId("k"), kind: "kitchen_check", rows: top, more: found.length - top.length } });
  return { findings: top, found: found.length, per_kind: seen, checked, ...(could_not.length ? { could_not_check: could_not } : {}), ...(coverage ? { coverage } : {}),
    note: found.length ? "The app shows these as a card under your reply. Do not repeat the rows: say the one or two that matter most and what to do about them, then offer to fix the first (an order draft, a message to the supplier). money is not lost or saved yet: it is what the difference comes to for the amount bought in the last 30 days, so say \"about ... a month\". A lower price seen once can be another quality or cut (times_at_that_supplier): say to check that first. late means no order to that supplier is in the app today: it can have been sent another way. runs_out is about Main Storage. A price or a repeated invoice can have a good reason: say what to check, never accuse."
      : "Everything that could be checked looks fine. Say so in one line, and name what was checked." };
}

export const ANALYSIS_TOOLS = [
  { name: "analyze_data", description: "Your main tool for any question about numbers over time: totals, rankings, averages, trends, comparisons and shares, from orders (sent in this app), invoices (every purchase in Ricotta Restaurant, in IQD) or transfers (between storages). Choose a measure, group it (and optionally then_by), filter by item, supplier, storage or weekdays, and compare:true for the change from the period before. chart draws it under your reply (line for time, bars for a ranking or weekdays, share for parts of a whole; one group only). Call it several times to find out WHY something changed: first the total, then by supplier, then by item, then the price. item takes a word ('cheese' is every cheese) or several with commas, in any language.",
    input_schema: { type: "object", properties: {
      data: { type: "string", enum: ["orders", "invoices", "transfers"] },
      measure: { type: "string", enum: ["orders", "lines", "quantity", "spending", "invoices", "average_price", "average_invoice", "transfers"], description: "orders: orders, lines, quantity. invoices: spending, invoices, quantity, average_price (per unit), average_invoice. transfers: transfers, lines, quantity" },
      group_by: { type: "string", enum: ["none", "day", "week", "month", "weekday", "supplier", "item", "storage", "from_storage"] },
      then_by: { type: "string", enum: ["none", "day", "week", "month", "weekday", "supplier", "item", "storage", "from_storage"] },
      period: { type: "string", description: "today, yesterday, last_7_days, last_30_days (any number up to 184), this_month, last_month or custom" }, from: { type: "string", description: "YYYY-MM-DD, for custom" }, to: { type: "string" },
      compare: { type: "boolean", description: "Also the period before, with the change" },
      item: { type: "string" }, supplier: { type: "string" }, storage: { type: "string", description: "transfers: where it went" }, from_storage: { type: "string" }, weekdays: { type: "array", items: { type: "string" } },
      sort: { type: "string", enum: ["biggest", "smallest", "change", "time"] }, limit: { type: "integer" },
      chart: { type: "string", enum: ["none", "bars", "line", "share"] }, title: { type: "string", description: "The chart's short title, in the person's language" },
    }, required: ["data", "measure"] } },
  { name: "stock_forecast", description: "When items run out: how much is in a storage (Main Storage unless named), how fast it really leaves, the day it runs out, whether the pace is changing, and what is missing to cover the next N days (cover_days, default 7). Without item: everything that runs out within cover_days. Use for 'will the mozzarella last until Sunday', 'what do I need for the weekend', 'plan next week's order'. Each item names its ordering item, so you can offer an order draft.",
    input_schema: { type: "object", properties: { item: { type: "string" }, storage: { type: "string" }, cover_days: { type: "integer" } } } },
  { name: "kitchen_check", description: "Goes through the whole kitchen at once and ranks what it finds: late orders, items about to run out, prices that went up and what that costs a month, the same item cheaper from another supplier, invoices that look entered twice, suppliers costing much more, recipes that keep little, and things waiting for a person. Shows a card. Use for 'check everything', 'is anything wrong', 'where can we save money', 'what should I look at', 'any problems'.",
    input_schema: { type: "object", properties: {} } },
];
export const ANALYSIS_TOOL_NAMES = new Set(ANALYSIS_TOOLS.map((t) => t.name));
export const ANALYSIS_MANUAL = `- Any question about numbers (how much, how often, which most, is it going up, why): analyze_data, as many times as needed. A chart when a shape says it better than words: line for time, bars for a ranking, share for parts of a whole. Never more than two charts in a reply.
- "Will it last", "what do we need for the weekend", planning an order ahead: stock_forecast, then an order draft.
- "Check everything", "any problems", "where can we save": kitchen_check. Then look deeper into the first finding with analyze_data or price_lookup before you advise on it.`;

export async function runAnalysisTool(db: any, w: any, name: string, a: any, emit: Emit): Promise<unknown> {
  if (name === "analyze_data") return await analyzeData(db, w, a ?? {}, emit);
  if (name === "stock_forecast") return await stockForecast(db, w, a ?? {});
  return await kitchenCheck(db, w, emit);
}
