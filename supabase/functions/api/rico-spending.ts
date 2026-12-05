// Spending means supplier invoice value in Ricotta Restaurant unless explicitly scoped to
// the smaller Ricotta Orders saved-receipt ledger. They can overlap; never add the two.
import { invoicesFor, coverageNote } from "./rico-invoices.ts";
import { explicitResearchDates, researchRange } from "./rico-research-dates.ts";
import { resolveReceiptSupplier } from "./rico-research.ts";

type Source = "restaurant" | "orders";
type Grouping = "supplier" | "item" | "none";
type Window = ReturnType<typeof researchRange>;
type Invoice = { id: string; entry_date: string; supplier_name: string; currency: string; total: number;
  delivery_fee?: number; paid?: boolean; line_count?: number; lines?: { item: string; line_total?: number; qty?: number; unit_cost?: number; unit?: string }[] };
export const SPEND_SOURCE: Record<Source, string> = {
  restaurant: "Ricotta Restaurant invoices", orders: "Ricotta Orders saved receipts",
};
const sourcePattern = {
  restaurant: /\bricotta restaurant\b|\b(?:the )?pos\b|\b(?:supplier|restaurant) invoices?\b|ریکۆتا ڕێستۆرانت|ريكوتا ريستورانت/iu,
  orders: /\bricotta orders\b|\borders app\b|\b(?:manual|saved) receipts?\b|ریکۆتا ئۆردەرز|ريكوتا أوردرز/iu,
};

export function spendingSource(text: unknown, arg: unknown): Source | null {
  const s = String(text ?? "");
  // "POS, not the Orders app" explicitly chooses one source.
  const wanted = s.replace(/\b(?:not|excluding|without|rather than|don't use)\s+(?:the\s+)?(?:ricotta restaurant|ricotta orders|orders app|pos|(?:supplier|restaurant) invoices?|(?:manual|saved) receipts?)\b/giu, "");
  const pos = sourcePattern.restaurant.test(wanted), orders = sourcePattern.orders.test(wanted);
  if (pos && orders) return null; // Do not pick a side when the person explicitly named both ledgers.
  if (pos) return "restaurant";
  if (orders) return "orders";
  // A model may remember the retired Orders-only default. An unmistakably general spending
  // question should still use Restaurant invoices unless its wording explicitly scopes Orders.
  if (/\b(?:spend|spent|spending)\b|خەرج|أنفق|صرف/iu.test(s) && !/\b(?:same source|same ledger|same receipts)\b/iu.test(s)) return "restaurant";
  return arg === "orders" ? "orders" : "restaurant";
}

export function spendingWindow(a: any, text: unknown, today: string): Window {
  const explicit = explicitResearchDates(text, a, today);
  if (explicit) return researchRange(explicit, today);
  const period = a?.period ?? "week";
  if (period === "week") {
    const from = new Date(Date.parse(today + "T12:00:00Z") - 6 * 86400_000).toISOString().slice(0, 10);
    return researchRange({ date_from: from, date_to: today }, today);
  }
  if (period === "custom") {
    if (!a?.from) throw new RangeError("invalid_date");
    return researchRange({ date_from: a.from, date_to: a.to || today }, today);
  }
  return researchRange({ period: period === "month" ? "this_month" : period }, today);
}

export const spendPeriodLabel = (p: Pick<Window, "from" | "to">) => p.from === p.to ? p.from : p.from + " to " + p.to;
const money = (n: number, cur: "IQD" | "USD") => cur === "USD" ? Math.round(n * 100) / 100 : Math.round(n);
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export async function restaurantSpending(db: any, window: Window, by: Grouping, supplier: unknown, read?: Parameters<typeof invoicesFor>[2]) {
  const period = spendPeriodLabel(window), scope = { source: "restaurant", source_label: SPEND_SOURCE.restaurant, period };
  const unknown = (months?: string[]) => ({
    ...scope, error: "source_unavailable", ...(months?.length ? { months_unavailable: months } : {}),
    note: "Ricotta Restaurant invoices are unavailable for at least part of this period. Do not report a zero or use Orders saved receipts as a substitute for restaurant spending.",
  });
  let invoices;
  try { invoices = await invoicesFor(db, window.months, read); } catch { return unknown(window.months); }
  if (invoices.notSetUp || invoices.unavailableMonths.length) return unknown(invoices.unavailableMonths);
  const cached = invoices.rows as Invoice[];
  const rows = [...new Map<string, Invoice>(cached.filter(r => r.entry_date >= window.from && r.entry_date <= window.to)
    .map(r => [r.id, r])).values()];
  const want = String(supplier ?? "").trim().slice(0, 120);
  let selected = rows;
  if (want && rows.length) {
    const resolved = resolveReceiptSupplier(want, rows.map(r => r.supplier_name));
    if (!resolved.length) return { ...scope, error: "supplier_not_verified", supplier: want,
      note: "Could not verify that supplier in the dated Ricotta Restaurant invoices. Do not assume they spent zero or switch sources." };
    const names = new Set(resolved);
    selected = rows.filter(r => names.has(r.supplier_name));
  }
  if (!selected.length) return { ...scope, receipts: 0, note: "No Ricotta Restaurant invoices were found for this exact period. This is invoice coverage, not proof no purchases or payments took place." };
  if (by === "item" && selected.some(r => !Array.isArray(r.lines) || r.lines.length < Number(r.line_count || 0))) {
    return { ...scope, error: "incomplete_invoice_lines", note: "Some Ricotta Restaurant invoice lines are unavailable; do not present item totals as complete or as zero." };
  }
  const groupMap = new Map<string, {name: string; IQD: number; USD: number; ids: Set<string>; qty: Record<string,number>}>();
  const group = (name: string) => {
    const value = groupMap.get(name) ?? { name, IQD: 0, USD: 0, ids: new Set<string>(), qty: Object.create(null) };
    groupMap.set(name, value); return value;
  };
  const total = { IQD: 0, USD: 0 }, delivery = { IQD: 0, USD: 0 };
  let unpaid = 0;
  for (const r of selected) {
    const cur: "IQD" | "USD" = r.currency === "USD" ? "USD" : "IQD";
    const sum = Number(r.total) || 0;
    total[cur] += sum;
    delivery[cur] += Number(r.delivery_fee) || 0;
    if (r.paid === false) unpaid++;
    if (by === "supplier") {
      const g = group(r.supplier_name || "No supplier");
      g.ids.add(r.id); g[cur] += sum;
    } else if (by === "item") {
      for (const line of r.lines ?? []) {
        if (typeof line?.item !== "string" || !line.item) continue;
        const g = group(line.item);
        g.ids.add(r.id);
        g[cur] += typeof line.line_total === "number" && Number.isFinite(line.line_total) ? line.line_total : Number(line.qty || 0) * Number(line.unit_cost || 0);
        if (line.unit && Number(line.qty) > 0) g.qty[line.unit] = round3((g.qty[line.unit] ?? 0) + Number(line.qty));
      }
    }
  }
  const groups = [...groupMap.values()].sort((a, b) => b.IQD - a.IQD || b.USD - a.USD || a.name.localeCompare(b.name)).map(g => ({
    name: g.name, receipts: g.ids.size, IQD: money(g.IQD, "IQD"), USD: money(g.USD, "USD"),
    ...(by === "item" ? { qty: g.qty } : {}),
  }));
  return {
    ...scope, receipts: selected.length, total_IQD: money(total.IQD, "IQD"), total_USD: money(total.USD, "USD"), unpaid,
    ...(delivery.IQD ? { of_which_delivery_IQD: money(delivery.IQD, "IQD") } : {}),
    ...(delivery.USD ? { of_which_delivery_USD: money(delivery.USD, "USD") } : {}),
    ...(by !== "none" ? { ["by_" + by]: groups.slice(0, 15).map(g => ({ [by]: g.name, receipts: g.receipts, IQD: g.IQD, USD: g.USD, ...("qty" in g ? { qty: g.qty } : {}) })), more: groups.length > 15 || undefined } : {}),
    cardRows: groups.slice(0, 6),
    note: "Label the amount as Ricotta Restaurant invoice value by invoice date, including unpaid invoices, not a payments ledger. Do not add Orders saved receipts or combine currencies." +
      (by === "item" ? " Item rows are invoice line values; invoice-level charges need not be in those rows." : "") +
      (coverageNote(invoices) ? " " + coverageNote(invoices) : ""),
  };
}
