// The server's own reader of Ricotta Restaurant (always on, no Mac needed).
//
// Signs in to Ricotta Restaurant's API with Rozh's PIN (secrets RR_PIN, RR_BRANCH, RR_DEVICE_ID; she adds
// them in Supabase herself) and only READS: the sign-in is the one request that is not a GET.
//   - every 5 minutes: items, units, storages, suppliers and stock, saved as app_rr_catalog exactly the
//     way Rico on the Mac saves them (receipts.ts saveCatalog), once a day also what usually moves
//   - every 15 minutes: this month's invoices, and once a night last month's (app_rr_invoices)
//   - any month on demand (Rico's invoice_report / price_lookup)
// What it did and every problem with its cause go to app_rr_reader (Admin, Cloud Rico). After 15
// minutes of failing, Rozh gets one alert per kind of problem, and one when it works again.
// Called every minute by send-push's tick (POST rr-reader/tick with the cron secret); it decides here
// what is due. Never logs or returns the PIN or the sign-in token.
import { readMoves } from "./rr-moves.ts";
import { nextOldWork, oldMonths, foldOldPrices, markOldUnits, OLD_DAYS, OLD_AT_ONCE, type OldState } from "./rr-old-prices.ts";

type Fetch = typeof fetch;
const RR = "https://pos.shaydattendance.com/api/v1";
const CATALOG_EVERY = 5 * 60_000, INVOICES_EVERY = 15 * 60_000, HISTORY_EVERY = 20 * 3600_000;
const HISTORY_DAYS = 28, ALERT_AFTER = 15 * 60_000, LOG_KEEP = 50, LINES_AT_ONCE = 4, PIN_RETRY = 10 * 60_000;
// While Ricotta Restaurant is down or too slow for 10+ minutes, it is tried every 5 minutes, not every minute.
const SLOW_AFTER = 10 * 60_000, SLOW_EVERY = 5 * 60_000;
// One run at a time: a run holds the reader for up to 4 minutes (running_until), so a slow run and the
// next minute's tick (or Read now) never read and write the same lists together.
const LEASE = 4 * 60_000;
// Each read also reads again the lines of a few receipts read over a day ago, so a correction in
// Ricotta Restaurant that keeps the same total and number of lines still arrives.
const REFRESH_AFTER = 24 * 3600_000, REFRESH_AT_ONCE = 4;
const env = (k: string) => (globalThis as any).Deno?.env?.get?.(k) ?? "";
const nowIso = () => new Date().toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TZ_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" });
export const erbilDay = (d = new Date()) => TZ_DAY.format(d);

/* A problem with a plain cause, for Admin and the alert. */
export class ReaderError extends Error {
  kind: string;
  constructor(kind: string, message: string) { super(message); this.kind = kind; }
}
export const PROBLEM_KINDS = ["secrets", "pin", "branch", "down", "timeout", "changed", "write"] as const;

/* What the reader needs to sign in. Missing ones are named (never their values). */
export function readerConfig(get = env) {
  const pin = String(get("RR_PIN") || "").trim(), branch = String(get("RR_BRANCH") || "").trim();
  const device = String(get("RR_DEVICE_ID") || "").trim() || "ricotta-orders-server-reader";
  const missing = [...(!pin ? ["RR_PIN"] : []), ...(!branch ? ["RR_BRANCH"] : [])];
  return { pin, branch, device, missing, ready: !missing.length };
}

/* Signs in (PIN) and reads with the token, signing in again once when Ricotta Restaurant says the
   token is no longer good (401/403). Only GETs after the sign-in. */
export function rrClient(cfg: { pin: string; branch: string; device: string }, opts: { fetch?: Fetch; token?: string | null; onToken?: (t: string) => void } = {}) {
  const f = opts.fetch ?? fetch;
  let token = opts.token ?? null;
  const call = async (path: string, init: RequestInit = {}, ms = 20_000) => {
    try { return await f(RR + path, { ...init, signal: AbortSignal.timeout(ms) }); }
    catch (e) {
      const name = (e as Error)?.name;
      if (name === "TimeoutError" || name === "AbortError") throw new ReaderError("timeout", "Ricotta Restaurant took too long to answer.");
      throw new ReaderError("down", "Could not reach Ricotta Restaurant (no connection or the site is down).");
    }
  };
  const branchId = async () => {
    const r = await call("/branches", { headers: { "X-Requested-With": "XMLHttpRequest" } });
    if (!r.ok) throw new ReaderError(r.status >= 500 ? "down" : "changed", `Ricotta Restaurant's branch list answered ${r.status}.`);
    const j = await r.json().catch(() => null);
    const list: any[] = Array.isArray(j) ? j : Array.isArray(j?.branches) ? j.branches : Array.isArray(j?.items) ? j.items : [];
    const want = cfg.branch.toLowerCase();
    const hit = list.find((b) => String(b?.id ?? "").toLowerCase() === want) ?? list.find((b) => String(b?.name ?? "").trim().toLowerCase() === want)
      ?? (list.length === 1 ? list[0] : null);
    if (!hit?.id) throw new ReaderError("branch", `The branch in RR_BRANCH was not found in Ricotta Restaurant (${list.length} branches there).`);
    return hit.id;
  };
  const signIn = async () => {
    const branch_id = await branchId();
    const r = await call("/auth/pin-login", { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
      body: JSON.stringify({ pin: cfg.pin, branch_id, device_id: cfg.device }) });
    if (r.status === 401 || r.status === 403 || r.status === 400 || r.status === 422) throw new ReaderError("pin", "Ricotta Restaurant did not accept the PIN in RR_PIN.");
    if (r.status === 429) throw new ReaderError("down", "Ricotta Restaurant asked to wait (too many sign-ins).");
    if (!r.ok) throw new ReaderError(r.status >= 500 ? "down" : "changed", `Ricotta Restaurant's sign-in answered ${r.status}.`);
    const j = await r.json().catch(() => null);
    if (!j?.access_token) throw new ReaderError("changed", "Ricotta Restaurant's sign-in answered without a token (its API may have changed).");
    token = String(j.access_token);
    opts.onToken?.(token);
    return token;
  };
  const get = async (path: string, ms?: number) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!token) await signIn();
      const r = await call(path, { headers: { Authorization: `Bearer ${token}`, "X-Requested-With": "XMLHttpRequest" } }, ms);
      if (r.status === 401 || r.status === 403) { token = null; continue; }
      if (!r.ok) throw new ReaderError(r.status >= 500 ? "down" : "changed", `Ricotta Restaurant answered ${r.status} for ${path.split("?")[0]}.`);
      const j = await r.json().catch(() => undefined);
      if (j === undefined) throw new ReaderError("changed", `Ricotta Restaurant's answer for ${path.split("?")[0]} could not be read.`);
      return j;
    }
    throw new ReaderError("pin", "Ricotta Restaurant kept refusing the sign-in.");
  };
  return { get, signIn, get token() { return token; } };
}

/* Ricotta Restaurant's raw lists turned into what Rico on the Mac sends (helper/rico-helper.mjs
   readCatalog): only active items that were ever bought and not named "-", the item's own counting and
   buying formats, stock per storage in base units, Breakfast storages left out. */
export function catalogBody(raw: { units: any; items: any; suppliers: any; zones: any }) {
  const unitList: any[] = Array.isArray(raw.units?.units) ? raw.units.units : Array.isArray(raw.units) ? raw.units : [];
  const units: Record<string, string> = Object.fromEntries(unitList.map((x) => [x.id, x.name]));
  const zonesRaw = raw.zones;
  const zoneList: any[] = Array.isArray(zonesRaw) ? zonesRaw : zonesRaw?.zones ?? [];
  const supRaw = raw.suppliers;
  const suppliers = (Array.isArray(supRaw) ? supRaw : supRaw?.suppliers ?? []).filter((s: any) => s.is_active !== false).map((s: any) => s.name).filter(Boolean);
  const itemList: any[] = Array.isArray(raw.items?.items) ? raw.items.items : Array.isArray(raw.items) ? raw.items : [];
  const live = itemList.filter((i) => i && i.is_active && i.has_purchase_history && String(i.name ?? "").trim() !== "-");
  const items = live.map((i) => {
    const base = units[i.usage_unit_id] || i.base_unit;
    const list: { name: string; factor: number }[] = [];
    const add = (name: string, factor: unknown) => { const f = Number(factor); if (name && f > 0 && !(name === base && f === 1) && !list.some((u) => u.name === name && u.factor === f)) list.push({ name, factor: f }); };
    add(i.inventory_unit_name, i.inventory_factor_to_base);
    add(i.purchase_unit_name, i.purchase_factor);
    return { name: i.name, base, units: list };
  });
  const titems = live.map((i) => ({
    name: i.name, base: units[i.usage_unit_id] || i.base_unit,
    count: i.inventory_unit_name ? { name: i.inventory_unit_name, factor: Number(i.inventory_factor_to_base) || 1 } : null,
    buy: i.purchase_unit_name ? { name: i.purchase_unit_name, factor: Number(i.purchase_factor) || 1 } : null,
    stock: Object.fromEntries((i.stocks || []).filter((z: any) => z.zone_name && !/breakfast/i.test(z.zone_name)).map((z: any) => [z.zone_name, Number(z.quantity) || 0])),
  }));
  const zones = zoneList.map((z) => z.name).filter((n: string) => n && !/breakfast|بەیانی/i.test(n));
  return { suppliers, zones, items, titems };
}

/* What usually moves and is delivered, from Ricotta Restaurant's stock record (the same as the Mac
   helper's readHistory): per item the number of moves or deliveries, the usual (median) and largest
   amount, and for moves each route ("Main Storage>Pizza"). */
export function historyFrom(rows: [string, string, number, string, string | null, string][], days = HISTORY_DAYS, at = nowIso()) {
  const one = new Map<string, { k: string; item: string; q: number; route: string }>();
  for (const [k, item, q, zone, other, when] of rows) {
    const key = [k, item, zone, other ?? "", when].join("|");
    const x = one.get(key) ?? { k, item, q: 0, route: `${zone}>${other ?? ""}` };
    x.q += q; one.set(key, x);
  }
  const lists: any = { t: {}, p: {} };
  for (const x of one.values()) {
    const e = (lists[x.k][x.item] ??= { qs: [], r: {} });
    e.qs.push(x.q);
    if (x.k === "t") (e.r[x.route] ??= { qs: [] }).qs.push(x.q);
  }
  const stat = (e: any) => { const s = [...e.qs].sort((a: number, b: number) => a - b); return { n: s.length, q: Math.round(s[Math.floor(s.length / 2)] * 1000) / 1000, hi: Math.round(s[s.length - 1] * 1000) / 1000 }; };
  return {
    at, days,
    t: Object.fromEntries(Object.entries(lists.t).map(([n, e]: [string, any]) => [n, { ...stat(e), r: Object.fromEntries(Object.entries(e.r).map(([k, v]) => [k, stat(v)])) }])),
    p: Object.fromEntries(Object.entries(lists.p).map(([n, e]) => [n, stat(e)])),
  };
}
async function readHistory(get: (p: string, ms?: number) => Promise<any>) {
  const since = new Date(Date.now() - HISTORY_DAYS * 86400_000).toISOString();
  const rows: [string, string, number, string, string | null, string][] = [];
  for (let p = 1; p <= 150; p++) {
    const j = await get(`/inventory/movements?page=${p}&size=200`), ms: any[] = j?.movements || [];
    for (const m of ms) if ((m.movement_type === "transfer_out" || m.movement_type === "purchase_in") && m.created_at >= since)
      rows.push([m.movement_type === "transfer_out" ? "t" : "p", m.item_name, Math.abs(Number(m.quantity)), m.zone_name, m.source, m.created_at]);
    if (!ms.length || !j.has_more || ms[ms.length - 1].created_at < since) break;
    await sleep(150);
  }
  return historyFrom(rows);
}

/* ---------- Invoices ---------- */
const money = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
/* One receipt from the summary list, as kept in app_rr_invoices (without its lines). rate: a USD
   receipt's exchange rate (Ricotta Restaurant's exchange_rate, IQD for 1 USD), null for IQD ones. */
const rateOf = (r: any) => { const n = Number(String(r?.exchange_rate ?? "").replace(/,/g, "")); return r?.currency_code === "USD" && Number.isFinite(n) && n > 0 && n < 100000 ? n : null; };
export function invoiceRow(r: any) {
  return {
    id: String(r.id), entry_date: String(r.entry_date ?? "").slice(0, 10), invoice_number: String(r.invoice_number ?? "").slice(0, 80),
    supplier_id: r.supplier_id ? String(r.supplier_id) : null, supplier_name: String(r.supplier_name ?? "").slice(0, 200),
    status: String(r.status ?? "").slice(0, 30), currency: r.currency_code === "USD" ? "USD" : "IQD", rate: rateOf(r),
    total: money(r.total_amount), delivery_fee: money(r.delivery_fee), paid: r.paid === true, line_count: Math.max(0, Math.floor(money(r.line_count))),
    returned_value: money(r.returned_value), wasted_value: money(r.wasted_value),
  };
}
/* A receipt's lines: the unit it was bought in (Ricotta Restaurant's label, or the item's base unit when
   it has none), how many, the price per unit and the line's total. */
export function invoiceLines(lines: any[], baseOf: (item: string) => string | undefined) {
  return (Array.isArray(lines) ? lines : []).slice(0, 400).map((l) => {
    const item = String(l?.item_name ?? "").slice(0, 200);
    return {
      item_id: l?.inventory_item_id ? String(l.inventory_item_id) : null, item,
      unit: String(l?.unit_label || baseOf(item) || "").slice(0, 40),
      qty: money(l?.quantity), unit_cost: money(l?.unit_cost), line_total: money(l?.line_total),
      returned: money(l?.returned_qty), wasted: money(l?.wasted_qty),
    };
  }).filter((l) => l.item);
}
/* An item's units can change in Ricotta Restaurant after it was bought (2026-12-08: Mac Hot Chocolate went
   from "piece" to grams, 1 piece = 20 g, 1 packet = 400 g). A receipt kept from before said "3 دانە at
   4,250", which then read as 3 x 20 g and gave 212,500 a kilo instead of 10,625. So the receipts of such an
   item are read again: Ricotta Restaurant gives their lines in the new units. When a line comes back in a
   different unit with the very same amount and price, it was not converted there, and which unit it means
   is unknown: it is kept with a "?" in front, so it gives no price at all rather than a wrong one. */
export function unitsChanged(before: any[], after: any[]) {
  const key = (i: any) => JSON.stringify([i?.base ?? "", i?.count?.name ?? "", Number(i?.count?.factor) || 0, i?.buy?.name ?? "", Number(i?.buy?.factor) || 0]);
  const old = new Map((Array.isArray(before) ? before : []).map((i: any) => [i?.name, key(i)]));
  return (Array.isArray(after) ? after : []).filter((i: any) => i?.name && old.has(i.name) && old.get(i.name) !== key(i)).map((i: any) => i.name as string);
}
// Only a line Ricotta Restaurant gives without a unit (meaning "the item's base unit", now a new one) is
// in doubt; a line it names a unit for (set there later, e.g. packet) is taken as it says.
export function keepUnknownUnits(fresh: any[], kept: any, baseOf?: (item: string) => string | undefined) {
  const before: any[] = Array.isArray(kept) ? kept : [];
  return fresh.map((f, i) => {
    const k = before[i]?.item === f.item ? before[i] : before.find((x) => x?.item === f.item && (x?.item_id ?? null) === f.item_id);
    if (!k || Number(k.qty) !== f.qty || Number(k.unit_cost) !== f.unit_cost) return f;
    if (baseOf && f.unit !== baseOf(f.item)) return f;
    const was = String(k.unit ?? "");
    if (was.startsWith("?")) return was.slice(1) === f.unit || !f.unit ? f : { ...f, unit: was };
    return was && f.unit && was !== f.unit ? { ...f, unit: ("?" + was).slice(0, 40) } : f;
  });
}
const KEPT_DAYS = 75;
export async function rereadItems(db: any, get: (p: string, ms?: number) => Promise<any>, names: string[], baseOf: (item: string) => string | undefined) {
  const want = new Set(names);
  const since = new Date(Date.now() - KEPT_DAYS * 86400_000).toISOString().slice(0, 10);
  const { data, error } = await db.from("app_rr_invoices").select("id,lines").gte("entry_date", since);
  if (error) throw new ReaderError("write", "Could not read the kept invoices from the app's database.");
  const hits = (data ?? []).filter((r: any) => Array.isArray(r.lines) && r.lines.some((l: any) => want.has(l?.item)));
  let n = 0;
  for (let i = 0; i < hits.length; i += LINES_AT_ONCE) {
    const got = await Promise.all(hits.slice(i, i + LINES_AT_ONCE).map(async (r: any) => ({ r, raw: await get(`/purchasing/receipts/${encodeURIComponent(r.id)}/lines`) })));
    for (const { r, raw } of got) {
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.lines) ? raw.lines : null;
      if (!list || list.some((l: any) => !l?.item_name || !Number.isFinite(Number(l.quantity)))) throw new ReaderError("changed", "Ricotta Restaurant did not return a complete, readable set of invoice lines.");
      const lines = keepUnknownUnits(invoiceLines(list, baseOf), r.lines, baseOf);
      if (JSON.stringify(lines) === JSON.stringify(r.lines)) continue;
      const { error: e } = await db.from("app_rr_invoices").update({ lines, read_at: nowIso() }).eq("id", r.id);
      if (e) throw new ReaderError("write", "Could not save the invoices in the app's database.");
      n++;
    }
  }
  return n;
}
/* Older invoices for last prices (rr-old-prices.ts): one slice of up to 40 receipts of one month a run. */
export async function readOldPrices(db: any, get: (p: string, ms?: number) => Promise<any>, st: OldState, today: string, baseOf: (item: string) => string | undefined) {
  const work = nextOldWork(st, today);
  const done: Record<string, string> = Object.fromEntries(Object.entries(st.done ?? {}).filter(([m]) => oldMonths(today).includes(m)));
  if (!work) return { state: { done, cur: null }, receipts: 0, prices: 0 };
  const since = new Date(Date.parse(today + "T00:00:00Z") - OLD_DAYS * 86400_000).toISOString().slice(0, 10);
  const { from, to } = monthRange(work.month);
  const j = await get(`/purchasing/receipts/summary?status=open&date_from=${from < since ? since : from}&date_to=${to}&limit=2000`, 30_000);
  if (!Array.isArray(j?.rows)) throw new ReaderError("changed", "Ricotta Restaurant's invoice list came back in a shape Rico does not know (its API may have changed).");
  const rows = j.rows.filter((r: any) => r?.id && Number(r.line_count ?? 1) > 0).sort((a: any, b: any) => String(a.id).localeCompare(String(b.id)));
  const slice = rows.slice(work.offset, work.offset + OLD_AT_ONCE), invoices: any[] = [];
  for (let i = 0; i < slice.length; i += LINES_AT_ONCE) {
    const got = await Promise.all(slice.slice(i, i + LINES_AT_ONCE).map(async (raw: any) => ({ raw, lines: await get(`/purchasing/receipts/${encodeURIComponent(raw.id)}/lines`) })));
    for (const { raw, lines } of got) {
      const list = Array.isArray(lines) ? lines : Array.isArray(lines?.lines) ? lines.lines : null;
      // src_at: when Ricotta Restaurant made the receipt (if its list says), to order two of one day.
      if (list) invoices.push({ ...invoiceRow(raw), src_at: raw.created_at ?? raw.received_at ?? null, lines: invoiceLines(list, baseOf) });
    }
  }
  const prices = await foldOldPrices(db, invoices, since);
  const offset = work.offset + slice.length;
  if (offset >= rows.length) {
    const keptFrom = new Date(Date.parse(today + "T00:00:00Z") - 60 * 86400_000).toISOString().slice(0, 10);
    done[work.month] = to < keptFrom ? "final" : today;
    return { state: { done, cur: null }, receipts: slice.length, prices };
  }
  return { state: { done, cur: { month: work.month, offset } }, receipts: slice.length, prices };
}
/* Whether a kept receipt must be read again (new, or changed in Ricotta Restaurant): its amounts, status,
   supplier, number, date or currency. */
const sameText = (a: unknown, b: unknown) => String(a ?? "") === String(b ?? "");
/* How many lines are kept for a receipt (lines_n, worked out by the database; or the lines themselves),
   null when none were kept. */
const keptLines = (k: any): number | null => (k && Number.isFinite(k.lines_n) ? k.lines_n : Array.isArray(k?.lines) ? k.lines.length : null);
export const invoiceChanged = (kept: any, row: any) => !kept || Number(kept.total) !== row.total || Number(kept.line_count) !== row.line_count
  || kept.status !== row.status || kept.paid !== row.paid || Number(kept.delivery_fee) !== row.delivery_fee
  || (row.rate !== null && Number(kept.rate) !== row.rate)
  || !sameText(kept.supplier_name, row.supplier_name) || !sameText(kept.supplier_id, row.supplier_id) || !sameText(kept.invoice_number, row.invoice_number)
  || !sameText(String(kept.entry_date ?? "").slice(0, 10), row.entry_date) || !sameText(kept.currency ?? "IQD", row.currency)
  || Number(kept.returned_value ?? 0) !== row.returned_value || Number(kept.wasted_value ?? 0) !== row.wasted_value;
const monthRange = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
};
export const prevMonth = (day: string) => { const [y, m] = day.split("-").map(Number); const d = new Date(Date.UTC(y, m - 2, 1)); return d.toISOString().slice(0, 7); };

/* One month's invoice list compared with what is kept: the receipts whose lines must be read (new or
   changed, then a few read longest ago) and the ones no longer there (gone). Nothing is removed here:
   finishInvoiceMonth removes the gone ones only after every needed line was read, so a read that fails
   halfway never loses kept invoices. Used by Cloud Rico here and by Rico on the
   Mac (helper/invoices/plan), which reads the list and the lines with its own sign-in. */
export async function planInvoiceMonth(db: any, month: string, list: any) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new ReaderError("changed", "That is not a month.");
  if (!Array.isArray(list)) throw new ReaderError("changed", "Ricotta Restaurant's invoice list came back in a shape Rico does not know (its API may have changed).");
  const { from, to } = monthRange(month);
  // An ignored date filter or capped/partial list must never erase a kept month's invoices.
  if (list.length >= 2000 || list.some((raw: any) => !raw?.id || typeof raw.entry_date !== "string" ||
      raw.entry_date.slice(0, 10) < from || raw.entry_date.slice(0, 10) > to)) {
    throw new ReaderError("changed", "Ricotta Restaurant returned an incomplete or out-of-range invoice list.");
  }
  const pairs = list.map((raw: any) => ({ raw, row: invoiceRow(raw) }));
  const rows = pairs.map((p) => p.row);
  // Without the lines themselves (a month of them is up to 200 KB, and this runs every 15 minutes):
  // lines_n, how many are kept, is enough to know which are missing.
  const { data: kept, error } = await db.from("app_rr_invoices")
    .select("id,total,line_count,status,paid,delivery_fee,rate,lines_n,supplier_id,supplier_name,invoice_number,entry_date,returned_value,wasted_value,currency,read_at")
    .gte("entry_date", from).lte("entry_date", to);
  if (error) throw new ReaderError("write", "Could not read the kept invoices from the app's database.");
  const keptBy = new Map((kept ?? []).map((k: any) => [k.id, k]));
  if (!rows.length && (kept ?? []).length) {
    throw new ReaderError("changed", "The invoice list unexpectedly came back empty. Kept invoices were preserved.");
  }
  const todo = pairs.filter((p) => {
    const existing = keptBy.get(p.row.id) as any;
    const n = keptLines(existing);
    return invoiceChanged(existing, p.row) || (p.row.line_count > 0 && (n === null || n < p.row.line_count));
  });
  const must = todo.length, inTodo = new Set(todo.map((p) => p.row.id));
  // Rolling re-reads (lines edited later in Ricotta Restaurant without the list changing): four unchanged
  // receipts read over a day ago each run, taken in turn by id. One that comes back the same is not
  // written (saveInvoices with same), so its read_at, and the copies other parts of the server keep while
  // read_at stays put (kept.ts), stay valid: writing them every run made those copies be read again in
  // full every 15 minutes, which counted against the data allowance.
  const old = Date.now() - REFRESH_AFTER;
  const readAt = (p: any) => Date.parse((keptBy.get(p.row.id) as any)?.read_at ?? "");
  const others = pairs.filter((p) => !inTodo.has(p.row.id) && p.row.line_count > 0 && readAt(p) < old)
    .sort((a, b) => (a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0));
  const turn = Math.floor(Date.now() / INVOICES_EVERY) * REFRESH_AT_ONCE;
  const refresh = others.length <= REFRESH_AT_ONCE ? others : Array.from({ length: REFRESH_AT_ONCE }, (_, i) => others[(turn + i) % others.length]);
  // Their kept lines, to compare with (just these few). Not read: they are written as before.
  const same = new Map<string, any>();
  if (refresh.length) {
    const { data: had } = await db.from("app_rr_invoices").select("id,lines").in("id", refresh.map((p) => p.row.id)).then((x: any) => x, () => ({ data: null }));
    for (const h of had ?? []) if (keptBy.has(h.id)) same.set(h.id, { ...(keptBy.get(h.id) as any), lines: h.lines });
  }
  const ids = new Set(rows.map((r) => r.id));
  const gone = (kept ?? []).map((k: any) => k.id).filter((id: string) => !ids.has(id));
  return { month, rows, todo: [...todo, ...refresh], must, gone, kept: (kept ?? []).length, same };
}
/* After every needed receipt was read: receipts no longer in Ricotta Restaurant's list (cancelled there)
   are removed and the month is recorded as fully read (app_rr_invoice_months), which is how reports know
   a month is complete. Many receipts vanishing at once looks like a list cut short, so they are kept until
   the next read shows the same ones gone. */
export async function finishInvoiceMonth(db: any, plan: { month: string; rows: any[]; gone: string[]; kept: number }) {
  let removed = 0, held: string[] = [];
  if (plan.gone.length) {
    let sure = plan.gone.length <= Math.max(3, Math.ceil(plan.kept * 0.25));
    if (!sure) {
      const { data } = await db.from("app_rr_invoice_months").select("held").eq("month", plan.month).maybeSingle();
      const before = new Set(Array.isArray(data?.held) ? data.held : []);
      sure = plan.gone.every((id) => before.has(id));
    }
    if (sure) {
      const { error } = await db.from("app_rr_invoices").delete().in("id", plan.gone);
      if (error) throw new ReaderError("write", "Could not remove cancelled invoices from the app's database.");
      removed = plan.gone.length;
    } else held = plan.gone.slice(0, 2000);
  }
  const row: any = { month: plan.month, receipts: plan.rows.length, held, checked_at: nowIso() };
  if (!held.length) row.complete_at = row.checked_at;
  const { error } = await db.from("app_rr_invoice_months").upsert(row);
  if (error) throw new ReaderError("write", "Could not record the month's invoices in the app's database.");
  return { removed, held: held.length };
}
/* Saves receipts with their lines (each: the summary row from Ricotta Restaurant and its lines). */
/* same: kept copies of receipts read again only to check them; one that came back exactly the same is
   not written (see planInvoiceMonth). */
export async function saveInvoices(db: any, got: { row: any; lines: any }[], baseOf: (item: string) => string | undefined, same?: Map<string, any>) {
  const rows = got.map(({ row, lines }) => {
    const normalized = invoiceRow(row);
    const raw = Array.isArray(lines) ? lines : Array.isArray(lines?.lines) ? lines.lines : null;
    if (!raw || raw.length > 400 || raw.some((line: any) => !line?.item_name || String(line.quantity ?? "").trim() === "" || !Number.isFinite(Number(line.quantity))) ||
        raw.length < normalized.line_count) {
      throw new ReaderError("changed", "Ricotta Restaurant did not return a complete, readable set of invoice lines.");
    }
    const fresh = invoiceLines(raw, baseOf), k = same?.get(normalized.id);
    return { ...normalized, lines: k?.lines ? keepUnknownUnits(fresh, k.lines, baseOf) : fresh, read_at: nowIso() };
  }).filter((r) => r.id && r.entry_date).filter((r) => {
    const k = same?.get(r.id);
    return !k || invoiceChanged(k, r) || JSON.stringify(k.lines ?? null) !== JSON.stringify(r.lines);
  });
  if (!rows.length) return 0;
  const { error } = await db.from("app_rr_invoices").upsert(rows);
  if (error) throw new ReaderError("write", "Could not save the invoices in the app's database.");
  return rows.length;
}

/* Reads one month of invoices: the list, then the lines of receipts that are new or changed; then
   receipts no longer in the list (cancelled) are removed and the month is marked complete. Returns counts. */
export async function readInvoiceMonth(db: any, get: (p: string, ms?: number) => Promise<any>, month: string, baseOf: (item: string) => string | undefined) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new ReaderError("changed", "That is not a month.");
  const { from, to } = monthRange(month);
  const j = await get(`/purchasing/receipts/summary?status=open&date_from=${from}&date_to=${to}&limit=2000`, 30_000);
  const plan = await planInvoiceMonth(db, month, Array.isArray(j?.rows) ? j.rows : null);
  let read = 0;
  for (let i = 0; i < plan.todo.length; i += LINES_AT_ONCE) {
    const batch = plan.todo.slice(i, i + LINES_AT_ONCE);
    const got = await Promise.all(batch.map(async (p) => ({ row: p.raw, lines: await get(`/purchasing/receipts/${encodeURIComponent(p.row.id)}/lines`) })));
    read += await saveInvoices(db, got, baseOf, plan.same);
  }
  const done = await finishInvoiceMonth(db, plan);
  return { month, receipts: plan.rows.length, read, removed: done.removed, ...(done.held ? { held: done.held } : {}) };
}

/* ---------- The tick ---------- */
type Status = { id?: boolean; token?: string | null; last_run_at?: string | null; catalog_ok_at?: string | null; invoices_ok_at?: string | null;
  prev_month_day?: string | null; history_at?: string | null; problem?: any; alerted?: string | null; log?: any[]; counts?: any; running_until?: string | null };

async function status(db: any): Promise<Status> {
  const { data, error } = await db.from("app_rr_reader").select("*").eq("id", true).maybeSingle();
  if (error) throw new ReaderError("write", "Could not read Cloud Rico's state from the app's database.");
  return data ?? { log: [] };   // no row yet (the first run): no id, nothing to hold
}
async function setStatus(db: any, patch: Partial<Status>) {
  await db.from("app_rr_reader").upsert({ id: true, ...patch, updated_at: nowIso() });
}
export const baseOfFrom = (cat: any) => { const m = new Map((cat?.titems ?? []).map((i: any) => [i.name, i.base])); return (item: string) => m.get(item) as string | undefined; };

export type TickDeps = {
  db: any; fetch?: Fetch; now?: number; get?: (k: string) => string;
  saveCatalog: (db: any, body: any) => Promise<any>; catalogOf: (db: any) => Promise<any>;
  alert: (kind: string, words: { en: string; ku: string; ar: string }) => Promise<unknown>;
  force?: "catalog" | "invoices" | "all" | null;
  saveFx?: (db: any, body: any) => Promise<any>;
};

/* One run: does whatever is due, records it, and alerts when reading has failed for 15+ minutes. */
export async function readerTick(d: TickDeps) {
  const t0 = d.now ?? Date.now(), started = Date.now();
  const cfg = readerConfig(d.get ?? env);
  // Not set up yet: nothing to read and nothing to alert (Admin, Cloud Rico names the missing secrets).
  if (!cfg.ready) return { did: [], problem: null, notSetUp: true };
  const st = await status(d.db);
  // A PIN or branch Ricotta Restaurant refused is tried again every 10 minutes, not every minute
  // (repeated wrong sign-ins could lock the PIN there). Read now still tries at once.
  if (!d.force && st.problem && ["pin", "branch"].includes(st.problem.kind) && st.last_run_at && t0 - Date.parse(st.last_run_at) < PIN_RETRY) {
    return { did: [], problem: st.problem, waiting: true };
  }
  // Down, too slow or refusing for 10+ minutes: tried every 5 minutes until it answers (Read now still tries at once).
  if (!d.force && st.problem && ["down", "timeout", "changed"].includes(st.problem.kind) && st.problem.since && t0 - Date.parse(st.problem.since) >= SLOW_AFTER
      && st.last_run_at && t0 - Date.parse(st.last_run_at) < SLOW_EVERY - 20_000) {
    return { did: [], problem: st.problem, waiting: true };
  }
  // One run at a time (see LEASE). Before the first run there is no row to hold yet.
  if (st.id) {
    const { data: held, error } = await d.db.from("app_rr_reader").update({ running_until: new Date(t0 + LEASE).toISOString() })
      .eq("id", true).or(`running_until.is.null,running_until.lt."${new Date(t0).toISOString()}"`).select("id");
    if (!error && !held?.length) return { did: [], problem: st.problem ?? null, busy: true };
  }
  const done: string[] = [];
  let problem: { kind: string; cause: string } | null = null;
  const due = (at: string | null | undefined, every: number) => !at || t0 - Date.parse(at) >= every - 20_000;
  const counts: any = { ...(st.counts ?? {}) };
  // A problem names the step it happened in ("Reading this month's invoices: ... took too long").
  const step = async <T>(what: string, run: () => Promise<T>): Promise<T> => {
    try { return await run(); }
    catch (e) { throw e instanceof ReaderError ? new ReaderError(e.kind, `${what}: ${e.message}`) : e; }
  };
  try {
    const client = rrClient(cfg, { fetch: d.fetch, token: st.token ?? null, onToken: (tok) => { st.token = tok; } });
    if (d.force === "catalog" || d.force === "all" || due(st.catalog_ok_at, CATALOG_EVERY)) {
      const body: any = await step("Reading the stock and lists", async () => {
        const [units, items, suppliers, zones] = [await client.get("/inventory/units"), await client.get("/inventory/items", 30_000), await client.get("/purchasing/suppliers"), await client.get("/inventory/zones")];
        const b: any = catalogBody({ units, items, suppliers, zones });
        if (!b.items.length || !b.zones.length || !b.suppliers.length) throw new ReaderError("changed", "Ricotta Restaurant sent empty lists (its API may have changed).");
        return b;
      });
      // What usually moves: any failure here only waits (an hour), never stops the stock from being saved.
      if (due(st.history_at, HISTORY_EVERY)) {
        try { body.history = await readHistory(client.get); st.history_at = nowIso(); }
        catch { st.history_at = new Date(t0 - HISTORY_EVERY + 3600_000).toISOString(); }
      }
      const before = await d.catalogOf(d.db).catch(() => null);
      const saved = await d.saveCatalog(d.db, body);
      if (saved?.error) throw new ReaderError("write", "Saving the stock and lists: could not save them in the app's database.");
      // Kept at once, so a later step that fails never makes the stock look old.
      st.catalog_ok_at = nowIso(); counts.items = body.titems.length; counts.zones = body.zones.length;
      done.push("catalog");
      // What moved in Main Storage since the last read: it keeps our own count right. A failure waits for the next read.
      try { const n = await readMoves(d.db, client.get, t0); counts.moves = n; counts.moves_at = new Date(t0).toISOString(); delete counts.moves_error; }
      catch (e) { counts.moves_error = String((e as Error)?.message ?? (e as any)?.code ?? e).slice(0, 200); }
      const changed = unitsChanged(before?.titems, body.titems);
      if (changed.length) {
        counts.reread = [...new Set([...(Array.isArray(counts.reread) ? counts.reread : []), ...changed])].slice(0, 100);
        await markOldUnits(d.db, before?.titems, body.titems, changed).catch(() => {});
      }
    }
    if (Array.isArray(counts.reread) && counts.reread.length) {
      const baseOf = baseOfFrom(await d.catalogOf(d.db));
      counts.reread_done = await step("Reading again the receipts of items whose units changed", () => rereadItems(d.db, client.get, counts.reread, baseOf));
      counts.reread = [];
      done.push("reread");
    }
    if (d.force === "invoices" || d.force === "all" || due(st.invoices_ok_at, INVOICES_EVERY)) {
      const baseOf = baseOfFrom(await d.catalogOf(d.db));
      const today = erbilDay(new Date(t0));
      const r = await step("Reading this month's invoices", () => readInvoiceMonth(d.db, client.get, today.slice(0, 7), baseOf));
      counts.invoices = r.receipts; counts.invoicesRead = r.read;
      // Last month once a night (after 02:00 Erbil), for corrections made there later.
      const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Baghdad", hour: "2-digit", hourCycle: "h23" }).format(new Date(t0)));
      if (st.prev_month_day !== today && hour >= 2) {
        await step("Reading last month's invoices", () => readInvoiceMonth(d.db, client.get, prevMonth(today), baseOf));
        st.prev_month_day = today;
      }
      st.invoices_ok_at = nowIso();
      done.push("invoices");
    }
    // Last prices older than the 60 days kept: a little each run, never stopping the rest if it fails.
    {
      const today = erbilDay(new Date(t0));
      if (nextOldWork(counts.old ?? {}, today)) {
        try {
          const baseOf = baseOfFrom(await d.catalogOf(d.db));
          const r = await readOldPrices(d.db, client.get, counts.old ?? {}, today, baseOf);
          counts.old = r.state; counts.old_prices = (Number(counts.old_prices) || 0) + r.prices; delete counts.old_error;
          done.push("old_prices");
        } catch (e) { counts.old_error = String((e as Error)?.message ?? e).slice(0, 200); }
      }
    }
    // The dollar rate Ricotta Restaurant shows ($100 = …), with the lists (every 5 minutes). A rate that
    // can't be read never stops the rest.
    if (d.saveFx && (done.includes("catalog") || d.force)) {
      try { const fx = await client.get("/fx/usd-iqd"); if ((await d.saveFx(d.db, fx))?.saved) done.push("fx"); } catch { /* next time */ }
    }
  } catch (e) {
    problem = e instanceof ReaderError ? { kind: e.kind, cause: e.message } : { kind: "changed", cause: "Something unexpected went wrong while reading Ricotta Restaurant." };
  }
  // The record: the problem and since when (kept while it is the same kind), the last 50 runs. The same
  // problem again and again is one line with how many times and since when, so it never pushes out the rest.
  const since = problem && st.problem?.kind === problem.kind ? st.problem.since : nowIso();
  const entry: any = { at: nowIso(), ms: Date.now() - started, did: done, ok: !problem, ...(problem ? { kind: problem.kind, cause: problem.cause } : {}) };
  const last = (st.log ?? [])[0];
  const repeat = problem && !done.length && last && !last.ok && last.kind === problem.kind && last.cause === problem.cause && !(last.did ?? []).length;
  const log = repeat ? [{ ...entry, count: (Number(last.count) || 1) + 1, first: last.first ?? last.at }, ...(st.log ?? []).slice(1)]
    : done.length || problem ? [entry, ...(st.log ?? [])].slice(0, LOG_KEEP) : (st.log ?? []);
  let alerted = st.alerted ?? null;
  const failingFor = problem ? t0 - Date.parse(since) : 0;
  if (problem && failingFor >= ALERT_AFTER && alerted !== problem.kind) {
    await d.alert(problem.kind, problemWords(problem.cause)).catch(() => {});
    alerted = problem.kind;
  } else if (!problem && alerted) {
    await d.alert("fixed", { en: "Cloud Rico is reading Ricotta Restaurant again.", ku: "ریکۆی هەور دیسان ریکۆتا ڕێستۆرانت دەخوێنێتەوە.", ar: "عاد ريكو السحابي إلى قراءة ريكوتا ريستورانت." }).catch(() => {});
    alerted = null;
  }
  await setStatus(d.db, {
    token: st.token ?? null, last_run_at: nowIso(), catalog_ok_at: st.catalog_ok_at ?? null, invoices_ok_at: st.invoices_ok_at ?? null,
    prev_month_day: st.prev_month_day ?? null, history_at: st.history_at ?? null, counts,
    problem: problem ? { ...problem, since } : null, alerted, log, running_until: null,
  });
  return { did: done, problem: problem ? { kind: problem.kind, cause: problem.cause, since } : null };
}
export function problemWords(cause: string) {
  return {
    en: `Cloud Rico cannot read Ricotta Restaurant: ${cause} The stock in the app may be old. See Admin, Cloud Rico.`,
    ku: `ریکۆی هەور ناتوانێت ریکۆتا ڕێستۆرانت بخوێنێتەوە: ${cause} لەوانەیە بڕی کۆگا لە ئەپەکەدا کۆن بێت. سەیری ئەدمین، ریکۆی هەور بکە.`,
    ar: `لا يستطيع ريكو السحابي قراءة ريكوتا ريستورانت: ${cause} قد يكون المخزون في التطبيق قديمًا. راجع الإدارة، ريكو السحابي.`,
  };
}

/* Reads one month at once for Rico (invoice_report / price_lookup), when it is not kept yet. */
export async function readMonthNow(db: any, month: string, deps: { fetch?: Fetch; get?: (k: string) => string; catalogOf: (db: any) => Promise<any> }) {
  const cfg = readerConfig(deps.get ?? env);
  if (!cfg.ready) return { error: "not_set_up" };
  const st = await status(db);
  const client = rrClient(cfg, { fetch: deps.fetch, token: st.token ?? null, onToken: (tok) => { st.token = tok; } });
  try {
    const r = await readInvoiceMonth(db, client.get, month, baseOfFrom(await deps.catalogOf(db)));
    if (st.token) await setStatus(db, { token: st.token });
    return r;
  } catch (e) {
    return { error: e instanceof ReaderError ? e.kind : "failed", cause: e instanceof ReaderError ? e.message : "" };
  }
}

/* What Admin shows (never the token or the PIN). */
export async function readerView(db: any, get = env) {
  const cfg = readerConfig(get);
  const st = await status(db).catch(() => ({} as Status));
  const { data: cat } = await db.from("app_rr_catalog").select("updated_at").eq("id", true).maybeSingle().then((x: any) => x, () => ({ data: null }));
  const next = (at: string | null | undefined, every: number) => at ? new Date(Math.max(Date.now(), Date.parse(at) + every)).toISOString() : null;
  return {
    ready: cfg.ready, missing: cfg.missing, on: cfg.ready && !!st.last_run_at && Date.now() - Date.parse(st.last_run_at) < 5 * 60_000,
    lastRun: st.last_run_at ?? null, catalogAt: st.catalog_ok_at ?? null, invoicesAt: st.invoices_ok_at ?? null, stockAt: cat?.updated_at ?? null,
    nextCatalog: next(st.catalog_ok_at, CATALOG_EVERY), nextInvoices: next(st.invoices_ok_at, INVOICES_EVERY),
    counts: st.counts ?? {}, problem: st.problem ?? null, log: (st.log ?? []).slice(0, LOG_KEEP),
  };
}
