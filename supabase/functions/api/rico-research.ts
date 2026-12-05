// Ricotta Assistant's invoice research: questions about Ricotta Restaurant's invoices that need every receipt, line by
// line ("November's invoices from Corner Cake: how many receipts, how many Sebastian cheesecakes on each,
// each receipt's total and date, all together"). One supplier, several or all; a month, a range or a day;
// optionally only some items.
//   - The answer is worked out on the server at once from every invoice it keeps (app_rr_invoices, read
//     from Ricotta Restaurant by rr-reader.ts), so it never depends on the Mac being on.
//   - When Ricotta Assistant on the Mac can (it is Rozh, the launcher or Ricotta Assistant is on), he also goes through the receipts
//     in Ricotta Restaurant one by one while she watches in a window inside the chat: he opens each one,
//     reads its lines again, and the card shows how far he is ("10 receipts checked, Corner Cake checked,
//     found 12 Sebastian Cheese Cake"). If Ricotta Assistant was off, he is started for this and stopped again after.
//   - The card has Download PDF and Download Excel (made in the app from the result).
// Only reads Ricotta Restaurant. Never invents a number: what is not in the invoices is said so.
import "../_shared/search.js";
import { invoicesFor, coverageNote } from "./rico-invoices.ts";
import { erbilDay } from "./rr-reader.ts";
import { explicitResearchDates, isResearchDay, researchRange } from "./rico-research-dates.ts";
import { helperRow, helperView, ricoCommand, poll } from "./receipts.ts";

type Emit = (event: Record<string, unknown>) => void;
const search = (globalThis as any).RicottaSearch;
const NO_ACCESS = { error: "no_access", note: "This person can't open Receipts or Transfers. Say so briefly." };
const now = () => new Date().toISOString();
const r2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number, cur: string) => (cur === "USD" ? r2(n) : Math.round(n));
export const PLAN_MAX = 80;           // receipts Ricotta Assistant goes through on the Mac at most (the rest come from the server)
// Ricotta Assistant answers at once ("going through them now, watch below") and the card shows the answer when the
// Mac is done; he never gives numbers before Ricotta Assistant on the Mac has checked them.
export const WAIT_MS = 0;
const QUEUED_STALE = 4 * 60_000, RUNNING_STALE = 2 * 60_000;

/* The days asked for: {from, to} (YYYY-MM-DD), a month, or one day; this month by default. At most 12 months. */
export function rangeOf(a: any, today = erbilDay()) {
  return researchRange(a, today);
}
const list = (v: unknown, max = 12) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,،]+/) : [])
  .map((x) => String(x ?? "").trim().slice(0, 80)).filter(Boolean).slice(0, max);
// Prefer exact canonical forms, then direct/token matches; fuzzy matching must have a
// unique best candidate instead of picking an arbitrary spelling from whichever month was read first.
const supplierLatin: Record<string, string> = {
  ا:"a", أ:"a", إ:"i", آ:"a", ع:"a", ب:"b", پ:"p", ت:"t", ث:"th", ج:"j", چ:"ch", ح:"h", خ:"kh",
  د:"d", ذ:"dh", ر:"r", ڕ:"r", ز:"z", ژ:"zh", س:"s", ش:"sh", ص:"s", ض:"d", ط:"t", ظ:"z", غ:"gh",
  ف:"f", ڤ:"v", ق:"q", ک:"k", ك:"k", گ:"g", ل:"l", ڵ:"l", م:"m", ن:"n", ه:"h", ە:"e", ة:"a",
  و:"u", ۆ:"o", ی:"i", ي:"i", ى:"i", ێ:"e", ئ:"", ء:"",
};
function supplierSoundKey(value: string) {
  const s = value.normalize("NFKD").toLowerCase().replace(/[\p{M}\u0640\u200b-\u200f\u2066-\u2069]/gu, "");
  const script = /\p{Script=Arabic}/u.test(s) ? "arabic" : "latin";
  let transliterated = "";
  // Handle letters whose canonical decomposition includes a diacritic before any vowel folding.
  for (const c of s) {
    if (Object.hasOwn(supplierLatin, c)) transliterated += supplierLatin[c];
    else if (/^[a-z]$/.test(c) && script === "latin") transliterated += c;
    else if (/^[\s._'’\-]$/.test(c)) transliterated += " ";
    else return null;
  }
  const words = transliterated.trim().split(/\s+/);
  const keys = words.map(w => w.replace(/[aeiouy]+/g, "*").replace(/([a-z])\1+/g, "$1"));
  // Two meaningful matching words, with vowel placement as well as consonants preserved.
  if (keys.length < 2 || keys.some(k => k.replaceAll("*", "").length < 3)) return null;
  return { script, key: keys.join(" ") };
}
function resolveTerms(terms: string[], names: string[], supplier = false) {
  const choices = new Map(names.filter(Boolean).map(n => [
    search.normalize(n) as string, n.split(/\s+[-–—·]\s+/u),
  ]));
  choices.delete("");
  const normalized = [...choices.keys()];
  const matches = new Set<string>(), unresolved: string[] = [];
  for (const term of terms) {
    const q = search.normalize(term) as string;
    const compact = q.replaceAll(" ", "");
    const exact = normalized.filter(n => choices.get(n)!.some(raw => {
      const p = search.normalize(raw) as string;
      return p === q || (compact.length >= 5 && p.replaceAll(" ", "") === compact);
    }));
    const direct = q ? normalized.filter(n => Number.isFinite(search.score(q, [n], false)) ||
      (compact.length >= 5 && n.replaceAll(" ", "").includes(compact))) : [];
    let chosen = exact.length ? exact : direct;
    if (!chosen.length && supplier) {
      const query = supplierSoundKey(term);
      const cross = query ? normalized.filter(n => choices.get(n)!.some(raw => {
        const sound = supplierSoundKey(raw);
        return sound && sound.script !== query.script && sound.key === query.key;
      })) : [];
      if (cross.length > 1) { unresolved.push(term); continue; }
      chosen = cross;
    }
    if (!chosen.length && q) {
      const fuzzy = normalized.map(n => ({ n, score: search.score(q, [n], true) })).filter(x => Number.isFinite(x.score)).sort((a, b) => a.score - b.score);
      if (fuzzy.length && fuzzy[0].score !== fuzzy[1]?.score) chosen = [fuzzy[0].n];
    }
    if (chosen.length) chosen.forEach(n => matches.add(n));
    else unresolved.push(term);
  }
  return { matches, unresolved };
}

export function resolveReceiptSupplier(term: string, names: string[]) {
  const matches = resolveTerms([term], names, true).matches;
  return names.filter(n => matches.has(search.normalize(n)));
}

/* The answer from the kept invoices: every matching receipt (oldest first) with its lines (only the
   asked items when items were named), per supplier and per item totals. Amounts in each receipt's own
   currency; totals in IQD and USD apart. */
export function researchResult(rows: any[], q: { suppliers: string[]; items: string[]; from: string; to: string; invoices?: string[] }) {
  const inRange = rows.filter((r) => r.entry_date >= q.from && r.entry_date <= q.to);
  const suppliersAsked = resolveTerms(q.suppliers, inRange.map(r => r.supplier_name), true);
  const bySupplier = q.suppliers.length ? inRange.filter(r => suppliersAsked.matches.has(search.normalize(r.supplier_name))) : inRange;
  const byInvoice = q.invoices?.length ? bySupplier.filter((r) => q.invoices!.some((n) => String(r.invoice_number).replace(/^#/, "") === n.replace(/^#/, ""))) : bySupplier;
  const itemsAsked = resolveTerms(q.items, byInvoice.flatMap(r => (Array.isArray(r.lines) ? r.lines : []).map((l: any) => l?.item)));
  const incomplete = byInvoice.filter(r => Number(r.line_count) > 0 && (!Array.isArray(r.lines) || r.lines.length < Number(r.line_count)));
  const receipts: any[] = [];
  const items = new Map<string, any>(), sup = new Map<string, any>();
  for (const r of [...byInvoice].sort((a, b) => a.entry_date.localeCompare(b.entry_date) || String(a.invoice_number).localeCompare(String(b.invoice_number), undefined, { numeric: true }))) {
    const cur = r.currency === "USD" ? "USD" : "IQD";
    const all = (Array.isArray(r.lines) ? r.lines : []).filter((l: any) => l?.item);
    const lines = q.items.length ? all.filter((l: any) => itemsAsked.matches.has(search.normalize(l.item))) : all;
    if (q.items.length && !lines.length) continue;
    const total = Number(r.total) || 0;
    receipts.push({
      id: r.id, date: r.entry_date, invoice: String(r.invoice_number ?? ""), supplier: r.supplier_name || "", currency: cur, total: money(total, cur), paid: !!r.paid,
      delivery: money(Number(r.delivery_fee) || 0, cur), line_count: all.length,
      lines: lines.slice(0, 120).map((l: any) => ({ item: l.item, qty: Number(l.qty) || 0, unit: l.unit || "", unit_cost: money(Number(l.unit_cost) || 0, cur), line_total: money(Number(l.line_total) || (Number(l.qty) || 0) * (Number(l.unit_cost) || 0), cur) })),
    });
    const s = sup.get(r.supplier_name) ?? { name: r.supplier_name || "", receipts: 0, IQD: 0, USD: 0 };
    s.receipts++; s[cur] += total; sup.set(r.supplier_name, s);
    for (const l of lines) {
      const key = `${l.item}|${l.unit || ""}|${cur}`;
      const it = items.get(key) ?? { item: l.item, unit: l.unit || "", currency: cur, qty: 0, spent: 0, receipts: 0, low: Infinity, high: 0 };
      const cost = Number(l.unit_cost) || 0;
      it.qty += Number(l.qty) || 0; it.spent += Number(l.line_total) || (Number(l.qty) || 0) * cost; it.receipts++;
      if (cost > 0) { it.low = Math.min(it.low, cost); it.high = Math.max(it.high, cost); }
      items.set(key, it);
    }
  }
  // Only recognized metric mass units are converted. A carton, piece, unknown or
  // unlabelled quantity stays separate: it is neither a kilo nor evidence of zero kilos.
  const metric = new Map<string, number>(), other = new Set<string>();
  for (const it of items.values()) {
    const u = search.unit(["kg", "g"], it.unit);
    if (u) metric.set(it.item, (metric.get(it.item) ?? 0) + it.qty * (u === "g" ? 0.001 : 1));
    else other.add(it.item);
  }
  const totals = { receipts: receipts.length, IQD: 0, USD: 0 };
  for (const r of receipts) totals[r.currency as "IQD" | "USD"] += r.total;
  return {
    from: q.from, to: q.to, suppliers_asked: q.suppliers, items_asked: q.items,
    suppliers_unmatched: suppliersAsked.unresolved, items_unmatched: itemsAsked.unresolved, incomplete_receipts: incomplete.length,
    weight_by_item_kg: [...metric].map(([item, kg]) => ({item, kg: Math.round(kg * 1e6) / 1e6})),
    items_with_other_units: [...other],
    receipts,
    suppliers: [...sup.values()].sort((a, b) => b.IQD - a.IQD || b.USD - a.USD).map((s) => ({ ...s, IQD: money(s.IQD, "IQD"), USD: money(s.USD, "USD") })),
    items: [...items.values()].sort((a, b) => b.spent - a.spent).map((i) => ({ ...i, qty: r2(i.qty), spent: money(i.spent, i.currency), low: Number.isFinite(i.low) ? i.low : null, high: i.high || null })),
    totals: { ...totals, IQD: money(totals.IQD, "IQD"), USD: money(totals.USD, "USD") },
  };
}
/* What Ricotta Assistant reads back: the totals and, when it is short, every receipt; never more than he needs. */
function forRico(res: any) {
  const short = res.receipts.length <= 25;
  return {
    from: res.from, to: res.to, receipts: res.totals.receipts, total_IQD: res.totals.IQD, total_USD: res.totals.USD,
    weight_by_item_kg: res.weight_by_item_kg,
    items_with_other_units: res.items_with_other_units,
    quantity_note: "Weights combine known kilos/grams only. Keep cartons, pieces, and unknown units separate. An item with no kilogram entry has no verified weight; do not call it zero kilos.",
    suppliers: res.suppliers.slice(0, 12),
    items: res.items.slice(0, 20).map((i: any) => ({ item: i.item, unit: i.unit, qty: i.qty, spent: i.spent, currency: i.currency, receipts: i.receipts, price_low: i.low, price_high: i.high })),
    ...(short ? { each_receipt: res.receipts.map((r: any) => ({ date: r.date, invoice: r.invoice, supplier: r.supplier, total: r.total, currency: r.currency, paid: r.paid, lines: res.items_asked.length ? r.lines.map((l: any) => ({ item: l.item, qty: l.qty, unit: l.unit, unit_cost: l.unit_cost, line_total: l.line_total })) : undefined })) } : { note_receipts: `${res.receipts.length} receipts: too many to list here; they are all on the card and in the files.` }),
  };
}

/* Whether Ricotta Assistant on the Mac can go through the receipts now (or be started for it). Only for Rozh: it is
   her Mac and her Ricotta Restaurant sign-in. */
export function macPlan(h: any, account: string) {
  const v = helperView(h);
  if (account !== "rozha" || v.stopped) return { can: false, start: false };
  if (v.online && v.signedIn) return { can: true, start: false };
  return { can: !v.online && v.launcher.online, start: !v.online && v.launcher.online };
}

/* A focused follow-up about a supplier keeps the previous receipt question's item and dates,
   but doesn't override a new explicit item or period. Only use person-written turns, not model text. */
const supplierFollowup = (s: string) => /^(?:so |and |but )?(?:how (?:many|much) )?from\s+.+?(?:\s+only)?[?.!]*$/iu.test(s.trim());
const requestedItem = (s: string) => s.match(/\b(?:how (?:many|much)\s+(?:kg|kgs|kilos?|kilograms?|grams?|pieces?|boxes|cartons?|trays?) of|(?:weight|quantity) of)\s+([^?!.]{1,80}?)(?=\s+(?:did we|have we|we (?:bought|purchased)|from|during|last month|this month|yesterday|on \d|in \d)\b|[?!.]*$)/iu)?.[1]?.trim();
const restaurantMention = /\bricotta\s+restaurant(?:['’]?s)?\b|\b(?:the\s+)?pos(?:\s+system)?\b/i;
const receiptMention = /\b(?:invoices?|receipts?)\b/i;
const checkAction = /\b(?:check|verify|look|open|go through)\b/i;
export function receiptWatchIntent(input: unknown): boolean | undefined {
  const s = String(input ?? "");
  if (/\b(?:without|no)\s+(?:(?:the|a)\s+)?(?:rico\s+)?(?:live|window|browser)\b|\b(?:don['’]t|do not)\s+(?:open|show|start|use)\b|\b(?:report|pdf|excel|summary)\s+only\b|\b(?:only|just)\s+(?:(?:give|make|show|send)\s+(?:me\s+)?)?(?:(?:the|a|an)\s+)?(?:report|pdf|excel|summary)\b/i.test(s)) return false;
  if (/\brico\s+live\b|\b(?:watch|show me live|open[^.!?]{0,80}live)\b/i.test(s) ||
      (restaurantMention.test(s) && checkAction.test(s))) return true;
  return undefined;
}
export const needsReceiptResearch = (input: unknown) => {
  const s = String(input ?? ""), live = receiptWatchIntent(s);
  if (live !== undefined) return live;
  return checkAction.test(s) && (receiptMention.test(s) || !!requestedItem(s));
};
export function receiptRequestContext(w: any, a: any, today: string) {
  const latest = String(w.latestReceiptRequest ?? ""), earlier = String(w.previousReceiptRequest ?? "");
  const follow = supplierFollowup(latest);
  const item = requestedItem(latest) ?? (follow ? requestedItem(earlier) : null);
  // A literal final supplier name is stronger than the model's translated/substituted filter.
  const tail = !/\b(?:not|except|exclude) from\b/i.test(latest) ?
    latest.match(/\bfrom\s+([\p{L}\p{M}'’.-]+(?: +[\p{L}\p{M}'’.-]+){1,5}?)(?: +only)?[?.!]*$/iu)?.[1]?.trim() : "";
  const supplier = tail && !/\b(?:and|or|the|during|last|this|month|year|till|until|through)\b/iu.test(tail) ? tail : null;
  const latestDates = explicitResearchDates(latest, a, today);
  const previousDates = follow ? explicitResearchDates(earlier, {}, today) : undefined;
  return { dates: latestDates ?? previousDates ?? a, item: item && !/\s(?:and|or)\s/iu.test(item) ? item : null, supplier };
}

/* ---------- The tool ---------- */
export async function invoiceResearch(db: any, w: any, a: any, emit: Emit, deps: { wait?: number; read?: any } = {}) {
  if (!w.can?.receipts && !w.can?.transfers) return NO_ACCESS;
  const today = erbilDay();
  const scope = receiptRequestContext(w, a, today);
  let dates;
  try {
    dates = rangeOf(scope.dates, today);
  } catch (e) {
    const error = e instanceof RangeError ? e.message : "invalid_date";
    return { error, note: error === "future_period" ? "The requested period starts in the future, in Erbil time. Say so; do not substitute today's receipts."
      : error === "range_too_wide" ? "Ask for a range spanning at most 12 calendar months. Do not give figures for part of the requested period."
      : "Ask for a valid calendar date or a date range, in Erbil time. Do not substitute this month." };
  }
  const { from, to, months } = dates;
  const q = { suppliers: scope.supplier ? [scope.supplier] : list(a?.suppliers ?? a?.supplier),
    items: scope.item ? [scope.item] : list(a?.items ?? a?.item, 20), invoices: list(a?.invoices, 30), from, to };
  const got = await invoicesFor(db, months, deps.read), { rows, notSetUp, unavailableMonths } = got;
  const cover = coverageNote(got);
  if (notSetUp && !rows.length) return { error: "not_set_up", from, to, note: "The server can't read Ricotta Restaurant yet: Rozh needs to add the Ricotta Restaurant PIN in Supabase secrets (RR_PIN, RR_BRANCH). Say so in one line." };
  if (unavailableMonths.length) return { error: "period_unavailable", from, to, months_unavailable: unavailableMonths,
    note: "Ricotta Restaurant could not be read for part of this period. Say which months were unavailable; do not report an empty result or present a partial total as complete." };
  const res = researchResult(rows, q);
  if (res.incomplete_receipts) return { error: "period_incomplete", from, to, incomplete_receipts: res.incomplete_receipts,
    note: "Some matching receipts are present but their line items were not verified. Do not report a zero or a complete quantity." };
  if (res.items_unmatched.length || res.suppliers_unmatched.length) return { error: "names_not_matched", from, to,
    items_unmatched: res.items_unmatched, suppliers_unmatched: res.suppliers_unmatched,
    note: "Those item or supplier names were not verified in the selected period. Say which names did not match and ask for the exact label or invoice number as appropriate; do not retry with a broader item or different supplier without asking, never guess, and do not say zero was bought." };
  if (!res.receipts.length) {
    const what = [q.suppliers.length ? `from ${q.suppliers.join(", ")}` : "", q.items.length ? `with ${q.items.join(", ")}` : ""].filter(Boolean).join(" ");
    return { receipts: 0, from, to, note: `No receipts ${what} between ${from} and ${to}. Say so plainly; never guess. If a name may be spelled differently in Ricotta Restaurant, say which names you tried.` + (cover ? " " + cover : "") };
  }
  // Ricotta Assistant on the Mac goes through them while she watches, when he can.
  const intent = receiptWatchIntent(w.latestReceiptRequest);
  const watch = intent ?? (a?.watch !== false);
  const mac = watch ? macPlan(await helperRow(db), w.account) : { can: false, start: false };
  const plan = res.receipts.slice(0, PLAN_MAX).map((r: any) => ({ id: r.id, date: r.date, invoice: r.invoice, supplier: r.supplier }));
  // Old rows are cleared as new ones come (a month is plenty).
  await db.from("app_rico_research").delete().lt("created_at", new Date(Date.now() - 30 * 86400_000).toISOString()).then(() => {}, () => {});
  const { data: job, error } = await db.from("app_rico_research").insert({
    account: w.account, status: mac.can ? "queued" : "done", query: q, plan: mac.can ? plan : [], result: res,
    progress: mac.can ? { checked: 0, total: plan.length, suppliers_done: [], found: {}, current: null, starting: mac.start } : {},
    started_mac: mac.start, finished_at: mac.can ? null : now(),
  }).select("id").single();
  if (error || !job) throw error ?? new Error("save_failed");
  let live = mac.can;
  if (mac.start) {
    const started = await ricoCommand(db, "real", "rico");
    if (started.error) {
      live = false;
      await db.from("app_rico_research").update({ status: "done", plan: [], finished_at: now(), progress: { mac_off: true } }).eq("id", job.id);
    }
  }
  emit({ type: "proposal", proposal: { id: job.id, kind: "invoice_research", research: job.id, live, from, to, suppliers: q.suppliers, items: q.items,
    receipts: res.totals.receipts, ...(live ? { receiptsToCheck: plan.length } : {}), IQD: res.totals.IQD, USD: res.totals.USD } });
  if (!live) return { ...forRico(res), ...(intent === true ? { mac: "unavailable" } : {}), note: (intent === true
    ? "Ricotta Assistant Live is unavailable on the Mac, so no live window opened and none of these invoices was checked there. Say that clearly. These figures are from the kept Ricotta Restaurant invoices for the requested dates; the card has the report."
    : "A card shows every receipt with Download PDF and Download Excel. Answer the question in a few lines with the real numbers (per receipt when asked). Never list more than 10 receipts in text.") + (cover ? " " + cover : "") };
  // Waits a while for the Mac, so the answer comes after Ricotta Assistant really went through them.
  const done = await poll(deps.wait ?? WAIT_MS, async () => {
    const { data } = await db.from("app_rico_research").select("status,result").eq("id", job.id).maybeSingle();
    return data && ["done", "failed", "cancelled"].includes(data.status) ? data : null;
  });
  if (done?.status === "done" && done.result?.receipts) return { ...forRico(done.result), mac: "checked_on_mac", receipts_checked_on_mac: plan.length,
    note: `Ricotta Assistant checked ${plan.length} of ${done.result.receipts.length} receipts in Ricotta Restaurant on the Mac (she watched in the card). Anything beyond the live limit came from the kept invoice records, not the live check. Answer in a few lines with the real numbers. The card has Download PDF and Excel.` };
  // Not done yet: no numbers now. The card shows Ricotta Assistant on the Mac live, then the answer with a summary.
  return { mac: mac.start ? "starting" : "checking", receipts_to_check: plan.length, from, to,
    note: `${mac.start ? "Ricotta Assistant on the Mac is starting now (about a minute), then it" : "Ricotta Assistant on the Mac"} goes through ${plan.length} receipt(s) in Ricotta Restaurant one by one; she can watch in the card below, and the card shows the answer with Excel and PDF when he is done. Say that in one or two short lines, in her language. Do NOT give any numbers, totals or counts of items yet: they are not checked.` };
}

export const RESEARCH_TOOLS = [
  { name: "invoice_research", description: "Answers questions that need Ricotta Restaurant's invoices receipt by receipt: which receipts a supplier (or several, or all) had in a month, a date range or a day; how many of an item was on each receipt, at what price, each receipt's total and date, and everything added up. Example: \"November's invoices from Corner Cake: how many receipts, how many Sebastian cheesecakes on each, each receipt's total\" -> suppliers [\"Corner Cake\"], items [\"Sebastian\"], month 2026-11. When Rozh's Mac can, Ricotta Assistant also goes through the receipts in Ricotta Restaurant one by one while she watches in the chat (it starts and stops Ricotta Assistant on the Mac itself). Shows a card with every receipt and Download PDF and Excel.",
    input_schema: { type: "object", properties: {
      suppliers: { type: "array", items: { type: "string" }, description: "Supplier names as said (any spelling); empty = all suppliers" },
      items: { type: "array", items: { type: "string" }, description: "Only these items (part of the name is fine); empty = every line" },
      month: { type: "string", description: "YYYY-MM, including the requested year" }, year: { type: "string", description: "YYYY for a whole calendar year" },
      period: { type: "string", enum: ["today", "yesterday", "this_month", "last_month", "this_year", "last_year"], description: "Use only for a relative period in Erbil time" }, date_from: { type: "string", description: "YYYY-MM-DD" }, date_to: { type: "string", description: "YYYY-MM-DD" },
      day: { type: "string", description: "YYYY-MM-DD, one day" }, invoices: { type: "array", items: { type: "string" }, description: "Only these invoice numbers" },
      watch: { type: "boolean", description: "false = answer from the server only, without Ricotta Assistant on the Mac (when she says not to open it)" },
    } } },
];
export const RESEARCH_MANUAL = `- Receipt-by-receipt questions about invoices (a supplier's receipts in a month or on a day, how many of an item on each receipt, each receipt's total and date, several suppliers at once) -> invoice_research. It also answers "make me a PDF/Excel of those". For a plain monthly summary without receipt checking use invoice_report. When asked to check a supplier, purchase quantities or receipts in Ricotta Restaurant, use invoice_research so the app can show the native/live receipt check, even if the person did not say "watch". Do not use a catalog or spending fallback that drops the supplier, item, or date. For exact days, ranges, past months, or years, pass the requested dates explicitly and never substitute the current month; interpret relative dates in Erbil time. for "what did we last pay" use price_lookup. Say the period you used. Give per-receipt numbers when asked (date, invoice number, the item's amount, the receipt total) and the sums. When the Mac checks them, say you went through them in Ricotta Restaurant.`;

/* ---------- Routes ---------- */
type Ctx = { db: any; json: (v: unknown, s?: number) => Response; fail: (code: string, s?: number) => Response };
const view = (j: any) => {
  let status = j.status;
  // A Mac that never took the job, or stopped answering: the server's answer stands.
  const age = Date.now() - Date.parse(j.updated_at || j.created_at);
  if (status === "queued" && age > QUEUED_STALE) status = "failed";
  if (status === "running" && age > RUNNING_STALE) status = "failed";
  return { id: j.id, status, live: j.plan?.length > 0, query: j.query, progress: j.progress ?? {}, result: j.result ?? {}, startedMac: !!j.started_mac, at: j.created_at, finishedAt: j.finished_at };
};
/* The app: GET rico-research/<id> (its owner or Rozh), POST rico-research/<id>/stop. */
export async function researchRoute(ctx: Ctx, M: string, path: string, account: string) {
  const { db, json, fail } = ctx;
  const m = path.match(/^rico-research\/([0-9a-f-]{36})(\/stop)?$/);
  if (!m) return null;
  const { data: j, error } = await db.from("app_rico_research").select("*").eq("id", m[1]).maybeSingle();
  if (error) return fail("load_failed", 503);
  if (!j || (j.account !== account && account !== "rozha")) return fail("not_found", 404);
  if (M === "GET" && !m[2]) return json(view(j));
  if (M === "POST" && m[2]) {
    if (["queued", "running"].includes(j.status)) {
      await db.from("app_rico_research").update({ status: "cancelled", finished_at: now(), updated_at: now() }).eq("id", j.id).in("status", ["queued", "running"]);
      if (j.started_mac) await stopIfIdle(db);
    }
    const { data } = await db.from("app_rico_research").select("*").eq("id", j.id).maybeSingle();
    return json(view(data ?? j));
  }
  return fail("not_found", 404);
}
/* Ricotta Assistant on the Mac, started only for research, goes off again when nothing else is waiting for him. */
async function stopIfIdle(db: any) {
  const [{ data: q1 }, { data: q2 }, { data: q3 }] = await Promise.all([
    db.from("app_rr_receipts").select("id").in("status", ["queued", "filling", "approved", "saving", "review"]).limit(1),
    db.from("app_rr_transfers").select("id").in("status", ["queued", "filling", "approved", "moving", "review"]).limit(1),
    db.from("app_rico_research").select("id").in("status", ["queued", "running"]).limit(1),
  ]);
  if ((q1 ?? []).length || (q2 ?? []).length || (q3 ?? []).length) return false;
  await ricoCommand(db, "stop", "rico");
  return true;
}
/* Ricotta Assistant on the Mac takes the oldest waiting research (once). */
export async function claimResearch(db: any) {
  // A research the Mac never took in time is over (its server answer stands). Close it first, so an old
  // one can never sit at the front of the line and block every newer one, or keep Ricotta Assistant on the Mac running.
  const cutoff = new Date(Date.now() - QUEUED_STALE).toISOString();
  await db.from("app_rico_research").update({ status: "failed", finished_at: now(), updated_at: now() }).eq("status", "queued").lt("created_at", cutoff);
  const { data } = await db.from("app_rico_research").select("id,plan,query,created_at").eq("status", "queued").gte("created_at", cutoff).order("created_at").limit(1);
  const j = data?.[0];
  if (!j) return null;
  const { data: took } = await db.from("app_rico_research").update({ status: "running", updated_at: now() }).eq("id", j.id).eq("status", "queued").select("id");
  if (!took?.length) return null;
  const { from, to } = j.query ?? {};
  let months: string[] = [];
  try {
    if (isResearchDay(from) && isResearchDay(to)) months = rangeOf({ date_from: from, date_to: to }).months;
  } catch { /* A queued legacy job can still use the verified dates in its plan. */ }
  return { id: j.id, plan: j.plan, items: j.query?.items ?? [], ...(months.length ? { from, to, months } : {}) };
}
/* Ricotta Assistant on the Mac: POST helper/research/<id>/progress {checked, current:{supplier, invoice}, supplier_done, found:{item: qty}}
   and POST helper/research/<id>/done {ok, error}. The receipts he reads again are saved through
   helper/invoices/save first, like his other invoice reads. */
export async function researchHelperRoute(ctx: Ctx, M: string, path: string, b: any) {
  const { db, json, fail } = ctx;
  const m = path.match(/^helper\/research\/([0-9a-f-]{36})\/(progress|done)$/);
  if (!m || M !== "POST") return null;
  const { data: j, error } = await db.from("app_rico_research").select("*").eq("id", m[1]).maybeSingle();
  if (error) return fail("load_failed", 503);
  if (!j) return fail("not_found", 404);
  if (j.status !== "running") return json({ stop: true, status: j.status });
  const p = j.progress ?? {};
  const found = { ...(p.found ?? {}) };
  for (const [k, v] of Object.entries(b.found && typeof b.found === "object" ? b.found : {}).slice(0, 40)) if (Number.isFinite(Number(v))) found[String(k).slice(0, 120)] = r2((found[k] ?? 0) + Number(v));
  const done = [...new Set([...(p.suppliers_done ?? []), ...(typeof b.supplier_done === "string" ? [b.supplier_done.slice(0, 120)] : [])])].slice(0, 60);
  const plan = j.plan ?? [];
  let current = p.current ?? null;
  if (b.current && typeof b.current === "object") {
    const supplier = String(b.current.supplier ?? "").slice(0, 120), invoice = String(b.current.invoice ?? "").slice(0, 40);
    const dates = new Set<string>(plan.filter((r: any) => r.supplier === supplier && r.invoice === invoice && isResearchDay(r.date)).map((r: any) => r.date));
    const date = isResearchDay(b.current.date) && dates.has(b.current.date) ? b.current.date :
      dates.size === 1 ? [...dates][0] : null;
    current = { supplier, invoice, ...(date ? { date } : {}) };
  }
  const reported = Number.isSafeInteger(b.checked) ? b.checked : 0;
  const progress = { ...p, starting: false, checked: Math.min(Math.max(reported, p.checked || 0), plan.length), total: plan.length,
    current, suppliers_done: done, found };
  if (m[2] === "progress") {
    await db.from("app_rico_research").update({ progress, updated_at: now() }).eq("id", j.id).eq("status", "running");
    return json({ ok: true });
  }
  // Done: the answer again from the invoices he just read (the same rules as the first one).
  let result = j.result;
  if (b.ok === true) {
    try {
      const { rows, unavailableMonths } = await invoicesFor(db, rangeOf({ date_from: j.query.from, date_to: j.query.to }).months);
      if (!unavailableMonths.length) result = researchResult(rows, j.query);
    } catch { /* keep the first answer */ }
  }
  await db.from("app_rico_research").update({ status: b.ok === true ? "done" : "failed", result, progress: { ...progress, current: null, error: b.ok === true ? null : String(b.error ?? "").slice(0, 300) }, finished_at: now(), updated_at: now() }).eq("id", j.id);
  const stopped = j.started_mac ? await stopIfIdle(db) : false;
  return json({ ok: true, stopped });
}
