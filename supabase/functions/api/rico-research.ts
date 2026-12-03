// Rico's invoice research: questions about Ricotta Restaurant's invoices that need every receipt, line by
// line ("November's invoices from Corner Cake: how many receipts, how many Sebastian cheesecakes on each,
// each receipt's total and date, all together"). One supplier, several or all; a month, a range or a day;
// optionally only some items.
//   - The answer is worked out on the server at once from every invoice it keeps (app_rr_invoices, read
//     from Ricotta Restaurant by rr-reader.ts), so it never depends on the Mac being on.
//   - When Rico on the Mac can (it is Rozh, the launcher or Rico is on), he also goes through the receipts
//     in Ricotta Restaurant one by one while she watches in a window inside the chat: he opens each one,
//     reads its lines again, and the card shows how far he is ("10 receipts checked, Corner Cake checked,
//     found 12 Sebastian Cheese Cake"). If Rico was off, he is started for this and stopped again after.
//   - The card has Download PDF and Download Excel (made in the app from the result).
// Only reads Ricotta Restaurant. Never invents a number: what is not in the invoices is said so.
import "../_shared/search.js";
import { invoicesFor } from "./rico-invoices.ts";
import { erbilDay } from "./rr-reader.ts";
import { helperRow, helperView, ricoCommand, poll } from "./receipts.ts";

type Emit = (event: Record<string, unknown>) => void;
const search = (globalThis as any).RicottaSearch;
const NO_ACCESS = { error: "no_access", note: "This person can't open Receipts or Transfers. Say so briefly." };
const now = () => new Date().toISOString();
const r2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number, cur: string) => (cur === "USD" ? r2(n) : Math.round(n));
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const PLAN_MAX = 80;           // receipts Rico goes through on the Mac at most (the rest come from the server)
// Rico answers at once ("going through them now, watch below") and the card shows the answer when the
// Mac is done; he never gives numbers before Rico on the Mac has checked them.
export const WAIT_MS = 0;
const QUEUED_STALE = 4 * 60_000, RUNNING_STALE = 2 * 60_000;

/* The days asked for: {from, to} (YYYY-MM-DD), a month, or one day; this month by default. At most 12 months. */
export function rangeOf(a: any, today = erbilDay()) {
  let from = String(a?.date_from ?? "").trim(), to = String(a?.date_to ?? "").trim();
  const day = String(a?.day ?? "").trim(), month = String(a?.month ?? "").trim();
  if (DAY.test(day)) { from = day; to = day; }
  else if (/^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split("-").map(Number);
    from = `${month}-01`; to = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
  }
  if (!DAY.test(from) && !DAY.test(to)) { from = `${today.slice(0, 7)}-01`; to = today; }
  if (!DAY.test(from)) from = to;
  if (!DAY.test(to)) to = from;
  if (from > to) [from, to] = [to, from];
  if (to > today) to = today;
  if (from > to) from = to;
  const months: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7) && months.length < 12;) {
    months.push(m);
    const [y, mm] = m.split("-").map(Number);
    m = new Date(Date.UTC(y, mm, 1)).toISOString().slice(0, 7);
  }
  return { from: months.length === 12 ? `${months[0]}-01` : from, to, months };
}
const list = (v: unknown, max = 12) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,،]+/) : [])
  .map((x) => String(x ?? "").trim().slice(0, 80)).filter(Boolean).slice(0, max);
const matches = (q: string, name: string) => !!name && (search.normalize(name).includes(search.normalize(q)) || Number.isFinite(search.score(q, [name], true)));

/* The answer from the kept invoices: every matching receipt (oldest first) with its lines (only the
   asked items when items were named), per supplier and per item totals. Amounts in each receipt's own
   currency; totals in IQD and USD apart. */
export function researchResult(rows: any[], q: { suppliers: string[]; items: string[]; from: string; to: string; invoices?: string[] }) {
  const inRange = rows.filter((r) => r.entry_date >= q.from && r.entry_date <= q.to);
  const bySupplier = q.suppliers.length ? inRange.filter((r) => q.suppliers.some((s) => matches(s, r.supplier_name))) : inRange;
  const byInvoice = q.invoices?.length ? bySupplier.filter((r) => q.invoices!.some((n) => String(r.invoice_number).replace(/^#/, "") === n.replace(/^#/, ""))) : bySupplier;
  const receipts: any[] = [];
  const items = new Map<string, any>(), sup = new Map<string, any>();
  for (const r of [...byInvoice].sort((a, b) => a.entry_date.localeCompare(b.entry_date) || String(a.invoice_number).localeCompare(String(b.invoice_number), undefined, { numeric: true }))) {
    const cur = r.currency === "USD" ? "USD" : "IQD";
    const all = (r.lines ?? []).filter((l: any) => l?.item);
    const lines = q.items.length ? all.filter((l: any) => q.items.some((i) => matches(i, l.item))) : all;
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
  const totals = { receipts: receipts.length, IQD: 0, USD: 0 };
  for (const r of receipts) totals[r.currency as "IQD" | "USD"] += r.total;
  return {
    from: q.from, to: q.to, suppliers_asked: q.suppliers, items_asked: q.items,
    receipts,
    suppliers: [...sup.values()].sort((a, b) => b.IQD - a.IQD || b.USD - a.USD).map((s) => ({ ...s, IQD: money(s.IQD, "IQD"), USD: money(s.USD, "USD") })),
    items: [...items.values()].sort((a, b) => b.spent - a.spent).map((i) => ({ ...i, qty: r2(i.qty), spent: money(i.spent, i.currency), low: Number.isFinite(i.low) ? i.low : null, high: i.high || null })),
    totals: { ...totals, IQD: money(totals.IQD, "IQD"), USD: money(totals.USD, "USD") },
  };
}
/* What Rico reads back: the totals and, when it is short, every receipt; never more than he needs. */
function forRico(res: any) {
  const short = res.receipts.length <= 25;
  return {
    from: res.from, to: res.to, receipts: res.totals.receipts, total_IQD: res.totals.IQD, total_USD: res.totals.USD,
    suppliers: res.suppliers.slice(0, 12),
    items: res.items.slice(0, 20).map((i: any) => ({ item: i.item, unit: i.unit, qty: i.qty, spent: i.spent, currency: i.currency, receipts: i.receipts, price_low: i.low, price_high: i.high })),
    ...(short ? { each_receipt: res.receipts.map((r: any) => ({ date: r.date, invoice: r.invoice, supplier: r.supplier, total: r.total, currency: r.currency, paid: r.paid, lines: res.items_asked.length ? r.lines.map((l: any) => ({ item: l.item, qty: l.qty, unit: l.unit, unit_cost: l.unit_cost, line_total: l.line_total })) : undefined })) } : { note_receipts: `${res.receipts.length} receipts: too many to list here; they are all on the card and in the files.` }),
  };
}

/* Whether Rico on the Mac can go through the receipts now (or be started for it). Only for Rozh: it is
   her Mac and her Ricotta Restaurant sign-in. */
export function macPlan(h: any, account: string) {
  const v = helperView(h);
  if (account !== "rozha" || v.stopped) return { can: false, start: false };
  if (v.online && v.signedIn) return { can: true, start: false };
  return { can: !v.online && v.launcher.online, start: !v.online && v.launcher.online };
}

/* ---------- The tool ---------- */
export async function invoiceResearch(db: any, w: any, a: any, emit: Emit, deps: { wait?: number; read?: any } = {}) {
  if (!w.can?.receipts && !w.can?.transfers) return NO_ACCESS;
  const { from, to, months } = rangeOf(a);
  const q = { suppliers: list(a?.suppliers ?? a?.supplier), items: list(a?.items ?? a?.item, 20), invoices: list(a?.invoices, 30), from, to };
  const { rows, notSetUp } = await invoicesFor(db, months, deps.read);
  if (notSetUp && !rows.length) return { error: "not_set_up", note: "The server can't read Ricotta Restaurant yet: Rozh needs to add the Ricotta Restaurant PIN in Supabase secrets (RR_PIN, RR_BRANCH). Say so in one line." };
  const res = researchResult(rows, q);
  if (!res.receipts.length) {
    const what = [q.suppliers.length ? `from ${q.suppliers.join(", ")}` : "", q.items.length ? `with ${q.items.join(", ")}` : ""].filter(Boolean).join(" ");
    return { receipts: 0, from, to, note: `No receipts ${what} between ${from} and ${to}. Say so plainly; never guess. If a name may be spelled differently in Ricotta Restaurant, say which names you tried.` };
  }
  // Rico on the Mac goes through them while she watches, when he can.
  const h = await helperRow(db);
  const mac = a?.watch === false ? { can: false, start: false } : macPlan(h, w.account);
  const plan = res.receipts.slice(0, PLAN_MAX).map((r: any) => ({ id: r.id, date: r.date, invoice: r.invoice, supplier: r.supplier }));
  // Old rows are cleared as new ones come (a month is plenty).
  await db.from("app_rico_research").delete().lt("created_at", new Date(Date.now() - 30 * 86400_000).toISOString()).then(() => {}, () => {});
  const { data: job, error } = await db.from("app_rico_research").insert({
    account: w.account, status: mac.can ? "queued" : "done", query: q, plan: mac.can ? plan : [], result: res,
    progress: mac.can ? { checked: 0, total: plan.length, suppliers_done: [], found: {}, current: null, starting: mac.start } : {},
    started_mac: mac.start, finished_at: mac.can ? null : now(),
  }).select("id").single();
  if (error || !job) throw error ?? new Error("save_failed");
  if (mac.start) {
    const started = await ricoCommand(db, "real", "rico");
    if (started.error) await db.from("app_rico_research").update({ status: "done", plan: [], finished_at: now(), progress: { mac_off: true } }).eq("id", job.id);
  }
  emit({ type: "proposal", proposal: { id: job.id, kind: "invoice_research", research: job.id, live: mac.can, from, to, suppliers: q.suppliers, items: q.items,
    receipts: res.totals.receipts, IQD: res.totals.IQD, USD: res.totals.USD } });
  if (!mac.can) return { ...forRico(res), note: "A card shows every receipt with Download PDF and Download Excel. Answer the question in a few lines with the real numbers (per receipt when asked). Never list more than 10 receipts in text." };
  // Waits a while for the Mac, so the answer comes after Rico really went through them.
  const done = await poll(deps.wait ?? WAIT_MS, async () => {
    const { data } = await db.from("app_rico_research").select("status,result").eq("id", job.id).maybeSingle();
    return data && ["done", "failed", "cancelled"].includes(data.status) ? data : null;
  });
  if (done?.status === "done" && done.result?.receipts) return { ...forRico(done.result), mac: "checked_on_mac",
    note: "Rico went through these in Ricotta Restaurant on the Mac (she watched in the card). Answer in a few lines with the real numbers. The card has Download PDF and Excel." };
  // Not done yet: no numbers now. The card shows Rico on the Mac live, then the answer with a summary.
  return { mac: mac.start ? "starting" : "checking", receipts_to_check: plan.length, from, to,
    note: `${mac.start ? "Rico on the Mac is starting now (about a minute), then he" : "Rico on the Mac"} goes through ${plan.length} receipt(s) in Ricotta Restaurant one by one; she can watch in the card below, and the card shows the answer with Excel and PDF when he is done. Say that in one or two short lines, in her language. Do NOT give any numbers, totals or counts of items yet: they are not checked.` };
}

export const RESEARCH_TOOLS = [
  { name: "invoice_research", description: "Answers questions that need Ricotta Restaurant's invoices receipt by receipt: which receipts a supplier (or several, or all) had in a month, a date range or a day; how many of an item was on each receipt, at what price, each receipt's total and date, and everything added up. Example: \"November's invoices from Corner Cake: how many receipts, how many Sebastian cheesecakes on each, each receipt's total\" -> suppliers [\"Corner Cake\"], items [\"Sebastian\"], month 2026-11. When Rozh's Mac can, Rico also goes through the receipts in Ricotta Restaurant one by one while she watches in the chat (he starts and stops Rico on the Mac himself). Shows a card with every receipt and Download PDF and Excel.",
    input_schema: { type: "object", properties: {
      suppliers: { type: "array", items: { type: "string" }, description: "Supplier names as said (any spelling); empty = all suppliers" },
      items: { type: "array", items: { type: "string" }, description: "Only these items (part of the name is fine); empty = every line" },
      month: { type: "string", description: "YYYY-MM" }, date_from: { type: "string", description: "YYYY-MM-DD" }, date_to: { type: "string", description: "YYYY-MM-DD" },
      day: { type: "string", description: "YYYY-MM-DD, one day" }, invoices: { type: "array", items: { type: "string" }, description: "Only these invoice numbers" },
      watch: { type: "boolean", description: "false = answer from the server only, without Rico on the Mac (when she says not to open it)" },
    } } },
];
export const RESEARCH_MANUAL = `- Receipt-by-receipt questions about invoices (a supplier's receipts in a month or on a day, how many of an item on each receipt, each receipt's total and date, several suppliers at once) -> invoice_research. It also answers "make me a PDF/Excel of those". For a plain month report use invoice_report; for "what did we last pay" use price_lookup. Say the period you used. Give per-receipt numbers when asked (date, invoice number, the item's amount, the receipt total) and the sums. When the Mac checks them, say you went through them in Ricotta Restaurant.`;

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
/* Rico on the Mac, started only for research, goes off again when nothing else is waiting for him. */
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
/* Rico on the Mac takes the oldest waiting research (once). */
export async function claimResearch(db: any) {
  // A research the Mac never took in time is over (its server answer stands). Close it first, so an old
  // one can never sit at the front of the line and block every newer one, or keep Rico on the Mac running.
  const cutoff = new Date(Date.now() - QUEUED_STALE).toISOString();
  await db.from("app_rico_research").update({ status: "failed", finished_at: now(), updated_at: now() }).eq("status", "queued").lt("created_at", cutoff);
  const { data } = await db.from("app_rico_research").select("id,plan,query,created_at").eq("status", "queued").gte("created_at", cutoff).order("created_at").limit(1);
  const j = data?.[0];
  if (!j) return null;
  const { data: took } = await db.from("app_rico_research").update({ status: "running", updated_at: now() }).eq("id", j.id).eq("status", "queued").select("id");
  return took?.length ? { id: j.id, plan: j.plan, items: j.query?.items ?? [] } : null;
}
/* Rico on the Mac: POST helper/research/<id>/progress {checked, current:{supplier, invoice}, supplier_done, found:{item: qty}}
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
  const progress = { ...p, starting: false, checked: Math.min(Number(b.checked) || p.checked || 0, (j.plan ?? []).length), total: (j.plan ?? []).length,
    current: b.current && typeof b.current === "object" ? { supplier: String(b.current.supplier ?? "").slice(0, 120), invoice: String(b.current.invoice ?? "").slice(0, 40) } : p.current ?? null,
    suppliers_done: done, found };
  if (m[2] === "progress") {
    await db.from("app_rico_research").update({ progress, updated_at: now() }).eq("id", j.id).eq("status", "running");
    return json({ ok: true });
  }
  // Done: the answer again from the invoices he just read (the same rules as the first one).
  let result = j.result;
  if (b.ok === true) {
    try { const { rows } = await invoicesFor(db, rangeOf({ date_from: j.query.from, date_to: j.query.to }).months); result = researchResult(rows, j.query); } catch { /* keep the first answer */ }
  }
  await db.from("app_rico_research").update({ status: b.ok === true ? "done" : "failed", result, progress: { ...progress, current: null, error: b.ok === true ? null : String(b.error ?? "").slice(0, 300) }, finished_at: now(), updated_at: now() }).eq("id", j.id);
  const stopped = j.started_mac ? await stopIfIdle(db) : false;
  return json({ ok: true, stopped });
}
