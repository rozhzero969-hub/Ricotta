// More everyday abilities for Ricotta Assistant (2026-11-30), used by assistant.ts:
//   convert_currency  dollars and dinars at Ricotta Restaurant's own rate (the top bar's $100 rate, rr-fx.ts)
//   recipe_what_if    what happens to recipe costs and margins if an ingredient's price changes
//   day_summary       one short picture of today, yesterday or the week: orders, late suppliers, the draft,
//                     receipts, transfers, what is low and what needs a person, each only if the person may see it
// All of them only read. Nothing is saved, sent or moved.
import "../_shared/recipe-cost.js";
import { fxView } from "./rr-fx.ts";
import { loadBook } from "./recipes.ts";
import { lowStock, needsAttention, spendingSummary, transfersSummary } from "./rico-tools.ts";

const RC = () => (globalThis as any).RicottaRecipeCost;
const noEmit = () => {};
const fold = (s: unknown) => String(s ?? "").toLowerCase().normalize("NFKC").replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ").trim();
const erbilTime = (iso: string | null | undefined) => iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Baghdad", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)) : null;
const safe = async <T,>(p: () => Promise<T>): Promise<T | { error: string }> => { try { return await p(); } catch { return { error: "load_failed" }; } };

/* ---------- convert_currency ---------- */
export async function convertCurrency(db: any, a: any) {
  const amounts: number[] = (Array.isArray(a?.amounts) ? a.amounts : [a?.amount]).map(Number).filter((n: number) => Number.isFinite(n) && n >= 0 && n <= 1e12).slice(0, 12);
  const from = String(a?.from ?? "").toUpperCase() === "IQD" ? "IQD" : "USD";
  let fx: any;
  try { fx = await fxView(db); } catch { return { error: "load_failed", note: "The dollar rate could not be read just now. Say so in one line." }; }
  if (!fx?.rate) return { error: "no_rate", note: "Ricotta Assistant has not read the dollar rate from Ricotta Restaurant yet. Say so; never use a rate from memory or the web for the kitchen's money." };
  const per = fx.rate / 100;   // IQD for 1 USD
  const conv = (n: number) => from === "USD" ? { usd: n, iqd: Math.round(n * per) } : { iqd: n, usd: Math.round(n / per * 100) / 100 };
  return {
    rate: { usd_100_in_iqd: fx.rate, usd_1_in_iqd: per, read_at: erbilTime(fx.readAt), stale: !!fx.stale,
      today_change_per_100: fx.day ? fx.day.change : null },
    results: amounts.length ? amounts.map(conv) : [],
    note: (amounts.length ? "Give the result with the rate used ($100 = rate IQD). " : "Give the rate. ")
      + (fx.stale ? "Ricotta Restaurant marks this rate as old: say so. " : "")
      + "This is Ricotta Restaurant's own rate, not a bank or street rate.",
  };
}

/* ---------- recipe_what_if ---------- */
export async function recipeWhatIf(db: any, a: any) {
  const pct = Number(a?.change_pct);
  if (!Number.isFinite(pct) || pct < -90 || pct > 500 || pct === 0) return { error: "Give change_pct between -90 and 500 (10 means 10% more expensive)." };
  const q = fold(a?.ingredient);
  if (!q) return { error: "Which ingredient (or stock item)?" };
  let book: any;
  try { book = await loadBook(db); } catch { return { error: "load_failed", note: "The recipe book could not be read just now. Say so briefly." }; }
  const L = (globalThis as any).RicottaSearch;
  const ings: any[] = book.ingredients;
  let hit = ings.filter((i) => fold(i.name) === q || fold(i.stock_item) === q);
  if (!hit.length) hit = ings.filter((i) => fold(i.name).includes(q) || fold(i.stock_item).includes(q));
  if (!hit.length && L?.rank) hit = L.rank(ings, String(a.ingredient), (i: any) => [i.name, i.stock_item ?? ""]).slice(0, 1);
  const stockItems = new Set(hit.map((i) => i.stock_item).filter(Boolean));
  if (!stockItems.size) return { error: "not_found", note: "No priced ingredient matches that. Offer the closest names from the recipes tool (action ingredients).", ingredients: ings.slice(0, 40).map((i) => i.name) };
  if (stockItems.size > 3) return { error: "unclear", note: "That matches several stock items. Ask which one.", candidates: [...stockItems].slice(0, 8) };
  const f = 1 + pct / 100, ctx = book.ctx;
  const ctx2 = { ...ctx, price: (n: string) => {
    const p = ctx.price(n);
    if (!p || p.error || !stockItems.has(n)) return p;
    return { ...p, cost: p.cost * f, perBase: p.perBase * f };
  } };
  const want = fold(a?.recipe);
  const rows: any[] = [];
  for (const r of book.recipes) {
    if (want && !fold(r.name).includes(want)) continue;
    const ids = new Set(hit.map((i) => i.id));
    if (!(r.data?.lines ?? []).some((l: any) => ids.has(l?.ingredient))) continue;
    const before = RC().recipeCost(r, ctx), after = RC().recipeCost(r, ctx2);
    rows.push({ recipe: r.name, menu_price_iqd: before.price,
      cost_now_iqd: before.cost, cost_after_iqd: after.cost, profit_now_iqd: before.profit, profit_after_iqd: after.profit,
      margin_now_percent: before.margin, margin_after_percent: after.margin,
      becomes: after.losing && !before.losing ? "losing money" : after.low && !before.low ? "low margin" : null,
      no_cost_because: before.complete ? null : "an ingredient has no price yet, so no cost can be worked out" });
  }
  rows.sort((x, y) => ((y.margin_now_percent ?? 0) - (y.margin_after_percent ?? 0)) - ((x.margin_now_percent ?? 0) - (x.margin_after_percent ?? 0)));
  return {
    ingredient: hit.map((i) => i.name).slice(0, 3), stock_items: [...stockItems], change_percent: pct,
    recipes: rows.slice(0, 30), more: rows.length > 30 ? rows.length - 30 : undefined,
    note: rows.length ? "A what-if only: nothing in the recipe book changed. Costs are rounded to 250 IQD like the app. Lead with the recipes hit hardest and any that start losing money; offer a new menu price only if they ask."
      : "No recipe uses that ingredient. Say so.",
  };
}

/* ---------- day_summary ---------- */
export async function daySummary(db: any, w: any, a: any) {
  const period = a?.period === "yesterday" ? "yesterday" : a?.period === "week" ? "week" : "today";
  const today: string = w.now.date;
  const back = (n: number) => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const from = period === "today" ? today : period === "yesterday" ? back(1) : back(6), to = period === "yesterday" ? back(1) : today;
  const out: any = { period: from === to ? from : `${from} to ${to}` };
  // Orders: whatever History lets this person read (without History only today's suppliers are known).
  const orders = (w.history as any[]).filter((o) => o.date >= from && o.date <= to);
  const sups = [...new Set(orders.flatMap((o) => o.lines.map((l: any) => l.supplierName ?? "No supplier")))];
  out.orders = { sent: orders.length, suppliers: sups.slice(0, 15), ...(w.can.history ? { item_lines: orders.reduce((n, o) => n + o.lines.length, 0) } : {}) };
  if (period === "today") {
    const late: string[] = [];
    for (const sp of w.suppliers as any[]) {
      const r = sp.reminder;
      if (!r?.enabled || !/^\d\d:\d\d$/.test(String(r.time))) continue;
      const days: number[] = Array.isArray(r.days) && r.days.length ? r.days.map(Number) : [0, 1, 2, 3, 4, 5, 6];
      if (!days.includes(w.now.weekday)) continue;
      const [h, m] = String(r.time).split(":").map(Number);
      const sent = orders.some((o) => o.lines.some((l: any) => l.supplierId === sp.id));
      if (!sent && w.now.minutes >= h * 60 + m) late.push(sp.name);
    }
    out.due_and_not_sent = late.slice(0, 10);
    out.draft_on_this_device = Object.keys(w.cart ?? {}).length;
  }
  const per = period === "week" ? { period: "week" } : { period };
  if (w.can.receipts) {
    const s: any = await safe(() => spendingSummary(db, w, { ...per, by: "supplier" }, noEmit));
    out.receipts = s.error ? "could not be read" : { saved: s.receipts, IQD: s.total_IQD, USD: s.total_USD, top_suppliers: (s.by_supplier ?? []).slice(0, 3).map((x: any) => x.supplier) };
  }
  if (w.can.transfers) {
    const t: any = await safe(() => transfersSummary(db, w, per));
    out.transfers = t.error ? "could not be read" : { moved: t.transfers ?? 0, to: (t.by_storage ?? []).slice(0, 4).map((x: any) => `${x.to} (${x.transfers})`) };
    const low: any = await safe(() => lowStock(db, w, {}, noEmit));
    out.low_in_main_storage = low.error ? (low.note ?? "could not be read") : { count: (low.low ?? []).length + (low.more ?? 0), first: (low.low ?? []).slice(0, 5).map((x: any) => x.item), stock_read_at: low.stock_read_at };
  }
  if (w.can.receipts || w.can.transfers) {
    const n: any = await safe(() => needsAttention(db, w, noEmit));
    if (!n.error) out.needs_a_person = { receipts: (n.receipts ?? []).length + (n.more_receipts ?? 0), transfers: (n.transfers ?? []).length + (n.more_transfers ?? 0) };
  }
  out.note = "Lead with what needs them now (late suppliers, things waiting for a person, what is empty), then two or three lines of the rest. IQD and USD are never added together. Offer one next step.";
  return out;
}

export const MORE_TOOLS = [
  { name: "convert_currency", description: "Dollars to dinars or dinars to dollars at Ricotta Restaurant's own rate (the $100 rate in the app's top bar, read every 5 minutes), with when it was read and today's change. Use it for any USD/IQD question about the kitchen's money; without amounts it just gives the rate.",
    input_schema: { type: "object", properties: { from: { type: "string", enum: ["USD", "IQD"] }, amount: { type: "number" }, amounts: { type: "array", items: { type: "number" }, description: "Up to 12" } } } },
  { name: "recipe_what_if", description: "What if an ingredient's price changes: every recipe that uses it (or one recipe) with its cost, profit and margin now and after the change, and which would start losing money or fall to a low margin. A what-if only: nothing changes. Use for 'if mozzarella goes up 10%', 'what if milk is 20% cheaper'.",
    input_schema: { type: "object", properties: { ingredient: { type: "string", description: "Ingredient or stock item name, any language" }, change_pct: { type: "number", description: "-90 to 500; 10 = 10% more expensive" }, recipe: { type: "string", description: "Optional: one recipe" } }, required: ["ingredient", "change_pct"] } },
  { name: "day_summary", description: "A short picture of today, yesterday or the last 7 days in one call: orders sent and to whom, suppliers due but not sent (today), the draft on this device, receipts and spending, transfers, what is low in Main Storage and what needs a person. Each part only when this person may see it. Use for 'how is today going', 'summary of the day/week', 'what did I miss'.",
    input_schema: { type: "object", properties: { period: { type: "string", enum: ["today", "yesterday", "week"] } } } },
];
export const MORE_TOOL_NAMES = new Set(MORE_TOOLS.map((t) => t.name));
export const MORE_MANUAL = `- Dollars and dinars: convert_currency (Ricotta Restaurant's own rate, $100 = ... IQD). Say the rate you used and when it was read.
- "If X goes up 10%", "what if milk is cheaper": recipe_what_if. Lead with the recipes hit hardest and any that would lose money.
- "How is today going", "summary of the day or week", "what did I miss": day_summary, then the one thing that needs them most.`;

export async function runMoreTool(db: any, w: any, name: string, a: any): Promise<unknown> {
  switch (name) {
    case "convert_currency": return await convertCurrency(db, a);
    case "recipe_what_if": return w.can.recipes ? await recipeWhatIf(db, a) : { error: "no_access", note: "This person has no Recipes access. Say so briefly." };
    case "day_summary": return w.catalog === false ? { error: "no_access", note: "Summaries of orders are for the ordering accounts. Offer help with recipes instead." } : await daySummary(db, w, a);
  }
  return undefined;
}
