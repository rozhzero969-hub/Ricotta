// Transfers between storages, moved in Ricotta Restaurant by Ricotta Assistant on Rozh's Mac (helper/), the same
// way as receipts (receipts.ts): made in the app or on Telegram, checked against the stock Ricotta Assistant last
// read, filled in and photographed by Ricotta Assistant, moved only after a person approves, then checked in
// Ricotta Restaurant's "Recent transfers".
//
// Routes, with a session (Transfers is Rozh's, and Yunis's only when given in Admin > Access):
//   GET    transfers                              transfers of the last 60 days, storages, stock, Ricotta Assistant's state
//   PUT    transfers/:id     {from,to,yesterday,lines}   create or change a draft
//   DELETE transfers/:id                          delete a draft
//   POST   transfers/:id/send {confirm:[codes]}   check it and give it to Ricotta Assistant
//   POST   transfers/:id/approve | cancel
//   GET    transfers/:id/photos
// Routes for Ricotta Assistant (helper token), called from receipts.ts:
//   GET    helper/transfers/:id
//   POST   helper/transfers/:id/wait {wait}       answers as soon as it is no longer waiting for approval
//   POST   helper/transfers/:id/report {status, log, problem, result}
//   POST   helper/transfers/:id/photo  {kind, image}
import "../_shared/transfers.js";
import "../_shared/recipe-cost.js";
import { withOldPrices } from "./rr-old-prices.ts";
import { APP_PHOTO_LINK_LIFE, BUCKET, catalogOf, helperRow, helperView, logEntry, nameOf, PHOTO_CACHE, poll, waitFor } from "./receipts.ts";
import { catalogAt, rrHave, rrTags, rrVersions } from "./rr-versions.ts";
const T = (globalThis as any).RicottaTransfers;

type Ctx = { db: any; json: (b: unknown, s?: number) => Response; fail: (e: string, s?: number) => Response; account: "rozha" | "yunis" | "ahmad" | null; rozha: boolean; q?: URLSearchParams };
type Done = { row?: any; error?: string; status?: number; extra?: Record<string, unknown> };
const tx = (v: unknown, max = 200) => String(v ?? "").slice(0, max);
const now = () => new Date().toISOString();
const tt = (db: any) => db.from("app_rr_transfers");
const PHOTO_KINDS = ["before", "after", "problem"];
/* Today in Erbil, and the day before, as yyyy-mm-dd. */
export const erbilDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const dayBefore = (day: string) => { const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

/* The photos of this send only: after a Retry, a photo Ricotta Assistant took for an earlier send is never shown
   (or sent on Telegram) as the one to approve, like receipts (receipts.ts). */
export function transferPhotos(r: any) {
  return (r.photos ?? []).filter((p: any) => !r.sent_at || !p.at || Date.parse(p.at) >= Date.parse(r.sent_at));
}
export function tview(r: any, withLog = true) {
  return {
    id: r.id, by: r.created_by, source: r.source, mode: r.mode ?? null, status: r.status, from: r.from_zone, to: r.to_zone,
    yesterday: !!r.yesterday, forDay: r.for_day, lines: r.lines ?? [], warnings: r.warnings ?? [], problem: r.problem, result: r.result,
    photos: transferPhotos(r).map((p: any) => ({ kind: p.kind, at: p.at })), log: withLog ? r.log ?? [] : undefined,
    approvedBy: r.approved_by, approvedAt: r.approved_at, sentAt: r.sent_at, movedAt: r.moved_at, pressedAt: r.pressed_at ?? null,
    priorPressedAt: r.prior_pressed_at ?? null, auto: !!r.auto, version: r.version,
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}
/* The usual amount moved per item (base units), from the moved transfers of the last 60 days. */
export async function usualAmounts(db: any) {
  const { data } = await tt(db).select("lines").eq("status", "moved").order("moved_at", { ascending: false }).limit(300);
  const cat = await catalogOf(db), items = new Map(((cat as any).titems ?? []).map((i: any) => [i.name, i]));
  const sum: Record<string, number[]> = {};
  for (const r of data ?? []) for (const l of r.lines ?? []) {
    const opt = T.unitOptions(items.get(l.item)).find((o: any) => o.name === l.unit);
    if (opt) (sum[l.item] ??= []).push(l.qty * opt.factor);
  }
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(sum)) { const s = [...v].sort((a, b) => a - b); out[k] = s[Math.floor(s.length / 2)]; }
  return out;
}
const asCheck = (r: any) => ({ from: r.from_zone, to: r.to_zone, yesterday: !!r.yesterday, lines: r.lines ?? [] });
/* Only these draft fields, in these shapes, are kept (also used by Ricotta Assistant when he prepares a draft). */
export function cleanDraft(b: any) {
  const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, T.MAX_LINES).map((l: any) => ({
    item: tx(l?.item, 200), unit: tx(l?.unit, 80), qty: typeof l?.qty === "number" && Number.isFinite(l.qty) ? l.qty : null,
  }));
  const zone = (v: unknown) => { const z = tx(v, 80); return z && !/breakfast|بەیانی/i.test(z) ? z : null; };
  const from = zone(b.from), to = zone(b.to);
  return { from_zone: from, to_zone: to && to !== from ? to : null, yesterday: b.yesterday === true, lines };
}

let notifyT: (db: any, r: any, event: string) => Promise<void> = async () => {};
export function onTransferEvent(fn: typeof notifyT) { notifyT = fn; }
async function tellT(db: any, r: any, event: string) { try { await notifyT(db, r, event); } catch (e) { console.error("telegram transfer notify", event, e); } }

/* ---------- What a person does to a transfer (the app and Telegram share these) ---------- */
/* "Move without asking again", as the account has it right now. */
export async function movesWithoutAsking(db: any, who: string) {
  const { data, error } = await db.from("app_accounts").select("settings").eq("id", who).maybeSingle();
  if (error) throw error;
  return data?.settings?.tfAuto === true;
}
/* expectAuto: what the sender saw on the screen (Send, or Send and move). If the setting changed since,
   nothing is sent and the screen is told, so a transfer never moves without the approval they expect. */
export async function sendTransfer(db: any, r: any, who: string, confirm: unknown, source?: string, expectAuto?: unknown): Promise<Done> {
  if (!["draft", "problem"].includes(r.status)) return { error: "already_sent" };
  if (r.status === "draft" && r.created_by !== who) return { error: "forbidden", status: 403 };
  const [cat, usual] = await Promise.all([catalogOf(db), usualAmounts(db)]);
  const c = T.check(asCheck(r), cat, usual);
  if (c.errors.length) return { error: "invalid_transfer", status: 422, extra: { errors: c.errors } };
  const confirmed = new Set(Array.isArray(confirm) ? confirm.map((x: unknown) => tx(x, 40)) : []);
  // Never the same move twice: one Ricotta Assistant already pressed Move it for, or the very same transfer (same
  // storages, day and items) already on its way or moved, is sent only after the person confirms.
  const today = erbilDay(), forDay = r.yesterday ? dayBefore(today) : today;
  const warnings = [...c.warnings];
  if (r.pressed_at) warnings.push({ code: "pressed", at: r.pressed_at });
  const twin = await sameTransfer(db, r, forDay);
  if (twin) warnings.push({ code: "repeat", at: twin.moved_at ?? twin.sent_at, status: twin.status });
  if (warnings.some((w: any) => !confirmed.has(w.code))) return { error: "needs_confirmation", extra: { warnings } };
  // "Move without asking again" (the sender's setting): sending is the approval, so Ricotta Assistant moves it as
  // soon as it is filled in and checked. Otherwise a person approves Ricotta Assistant's photo first.
  const auto = await movesWithoutAsking(db, who);
  if (typeof expectAuto === "boolean" && expectAuto !== auto) return { error: "approval_setting_changed", extra: { auto } };
  const prior = [r.pressed_at, r.prior_pressed_at].filter(Boolean).sort().at(-1) ?? null;
  const at = now(); // one clock read, so the approval is never a moment older than the send
  const { data: sent, error } = await tt(db).update({
    auto, approved_by: auto ? who : null, approved_at: auto ? at : null,
    status: "queued", warnings, problem: null, pressed_at: null, prior_pressed_at: prior, sent_at: at, for_day: forDay,
    version: r.version + 1, updated_at: at, ...(source ? { source } : {}),
    log: [...(r.log ?? []), logEntry(`Sent to Ricotta Assistant by ${nameOf(who)}${source === "telegram" ? " on Telegram" : ""}${r.yesterday ? " (record for yesterday)" : ""}${auto ? ", to move without asking again" : ""}`, who)],
  }).eq("id", r.id).eq("version", r.version).select("*").maybeSingle();
  if (error || !sent) return { error: error ? "send_failed" : "changed_elsewhere", status: error ? 503 : 409 };
  await tellT(db, sent, "queued");
  return { row: sent };
}
/* The same transfer sent before: same storages, same day and the same items and amounts, that is on its
   way, moved, or stopped after Ricotta Assistant pressed Move it. */
const sig = (lines: any[]) => (lines ?? []).map((l: any) => `${l.item}|${l.unit}|${Number(l.qty)}`).sort().join("\n");
async function sameTransfer(db: any, r: any, forDay: string) {
  const { data } = await tt(db).select("id,status,lines,sent_at,moved_at,pressed_at").eq("from_zone", r.from_zone).eq("to_zone", r.to_zone)
    .eq("for_day", forDay).neq("id", r.id).in("status", ["queued", "filling", "review", "approved", "moving", "moved", "problem"]).limit(50);
  const mine = sig(r.lines);
  return (data ?? []).find((x: any) => (x.status !== "problem" || x.pressed_at) && sig(x.lines) === mine) ?? null;
}
export async function approveTransfer(db: any, r: any, who: string, version?: unknown): Promise<Done> {
  if (r.status !== "review") return { error: "not_waiting" };
  if (!["rozha", "yunis"].includes(who)) return { error: "forbidden", status: 403 };
  // The person approves the photo they saw: that version, and a photo of this send.
  if (version !== r.version) return { error: "changed_elsewhere" };
  if (!(r.photos ?? []).some((p: any) => p.kind === "before" && (!r.sent_at || Date.parse(p.at) >= Date.parse(r.sent_at)))) return { error: "no_photo" };
  const { data, error } = await tt(db).update({
    status: "approved", approved_by: who, approved_at: now(), version: r.version + 1, updated_at: now(),
    log: [...(r.log ?? []), logEntry(`Approved by ${nameOf(who)}`, who)],
  }).eq("id", r.id).eq("version", r.version).select("*").maybeSingle();
  return error || !data ? { error: "changed_elsewhere" } : { row: data };
}
export async function cancelTransfer(db: any, r: any, who: string): Promise<Done> {
  // Once Ricotta Assistant has pressed Move it, it can't be taken back here: Ricotta Restaurant has moved it.
  if (!["draft", "queued", "filling", "review", "problem"].includes(r.status)) return { error: "too_late" };
  const { data, error } = await tt(db).update({
    status: "cancelled", version: r.version + 1, updated_at: now(), log: [...(r.log ?? []), logEntry(`Cancelled by ${nameOf(who)}`, who)],
  }).eq("id", r.id).eq("version", r.version).select("*").maybeSingle();
  return error || !data ? { error: "changed_elsewhere" } : { row: data };
}
/* As photoLinks (receipts.ts): the app's links last a day, Telegram's an hour. */
export async function transferPhotoLinks(db: any, r: any, kinds?: string[], life = 3600) {
  const out = [];
  for (const p of transferPhotos(r)) {
    if (kinds && !kinds.includes(p.kind)) continue;
    const { data: s } = await db.storage.from(BUCKET).createSignedUrl(p.path, life);
    if (s?.signedUrl) out.push({ kind: p.kind, at: p.at, url: s.signedUrl });
  }
  return out;
}

const purchaseInvoices = (db: any, columns: string) => db.from("app_rr_invoices").select(columns)
  .order("entry_date", { ascending: false }).order("read_at", { ascending: false }).limit(3000);

async function transferSuppliers(db: any){
  const [catalog, invoices, receipts] = await Promise.all([
    catalogOf(db),
    purchaseInvoices(db, "supplier_name,lines"),
    db.from("app_rr_receipts").select("supplier,lines").eq("status", "saved").order("saved_at", { ascending: false }).limit(1000),
  ]);
  if(invoices.error) throw invoices.error;
  if(receipts.error) throw receipts.error;
  const bySupplier = new Map<string, Set<string>>();
  const add = (supplier: unknown, lines: unknown)=>{
    if(typeof supplier !== "string" || !supplier.trim()) return;
    const key = supplier.trim(), items = bySupplier.get(key) ?? new Set<string>();
    if(Array.isArray(lines)) for(const line of lines) if(typeof line?.item === "string" && line.item) items.add(line.item);
    bySupplier.set(key, items);
  };
  for(const name of Array.isArray(catalog.suppliers) ? catalog.suppliers : []) add(name, []);
  for(const row of invoices.data ?? []) add(row.supplier_name, row.lines);
  for(const row of receipts.data ?? []) add(row.supplier, row.lines);
  return { suppliers: [...bySupplier].map(([name, items])=>({name, items:[...items]})) };
}

/* The Stock screen (read only): every item Ricotta Restaurant stocks, how much is in Main Storage (as
   Ricotta Assistant last read it), its usage, buying and counting units, and when it was last bought (a saved
   receipt) and last moved out (a moved transfer), from the last 60 days. Nothing here can be changed:
   items and units are edited in Ricotta Restaurant. */
export const MAIN_STORAGE = "Main Storage";
export async function stockView(db: any, { strictPrices = false } = {}) {
  const since = new Date(Date.now() - 60 * 86400_000).toISOString();
  const [cat, recs, moves, h, invoices] = await Promise.all([
    catalogOf(db),
    db.from("app_rr_receipts").select("supplier,currency,rate,lines,saved_at").eq("status", "saved").gte("saved_at", since).order("saved_at", { ascending: false }).limit(800),
    tt(db).select("from_zone,to_zone,lines,moved_at").eq("status", "moved").gte("moved_at", since).order("moved_at", { ascending: false }).limit(1500),
    helperRow(db),
    purchaseInvoices(db, "entry_date,read_at,invoice_number,supplier_name,currency,rate,total,delivery_fee,lines"),
  ]);
  if (recs.error) throw recs.error;
  if (moves.error) throw moves.error;
  if (strictPrices && invoices.error) throw invoices.error;
  const bought = new Map<string, any>(), moved = new Map<string, any>();
  for (const r of recs.data ?? []) for (const l of r.lines ?? []) {
    if (l?.item && !bought.has(l.item)) bought.set(l.item, { at: r.saved_at, supplier: r.supplier, qty: l.qty, unit: l.unit, cost: l.cost, currency: r.currency });
  }
  for (const r of moves.data ?? []) for (const l of r.lines ?? []) {
    if (l?.item && !moved.has(l.item)) moved.set(l.item, { at: r.moved_at, from: r.from_zone, to: r.to_zone, qty: l.qty, unit: l.unit });
  }
  const c = cat as any;
  const C = (globalThis as any).RicottaRecipeCost;
  const fromReceipts = (recs.data ?? []).map((r: any) => ({
    entry_date: erbilDay(new Date(r.saved_at)), read_at: r.saved_at, supplier_name: r.supplier,
    currency: r.currency, rate: r.rate, lines: (r.lines ?? []).map((l: any) => ({ item: l.item, unit: l.unit, unit_cost: l.cost })),
  }));
  const invoicePrices = C.lastPrices(await withOldPrices(db, invoices.data));
  const receiptPrices = C.lastPrices(fromReceipts);
  // A receipt entered here can be newer than the invoice reader's copy. Prefer the invoice on a tie.
  const items = (c.titems ?? []).map((i: any) => {
    const invoice = invoicePrices.get(i.name), receipt = receiptPrices.get(i.name);
    const price = C.priceOf(i, !invoice || (receipt && receipt.day > invoice.day) ? receipt : invoice);
    return {
      name: i.name, base: i.base ?? "", count: i.count ?? null, buy: i.buy ?? null,
      main: Number(i.stock?.[MAIN_STORAGE]) || 0, inMain: i.stock ? MAIN_STORAGE in i.stock : false,
      lastBought: bought.get(i.name) ?? null, lastMoved: moved.get(i.name) ?? null, price,
    };
  });
  // Ricotta Assistant's state, for the Check now button on the Stock tab (the same as on Receipts and Transfers).
  return { at: c.at ?? null, zone: MAIN_STORAGE, items, helper: helperView(h) };
}

export async function transfersRoute(ctx: Ctx, M: string, path: string, b: any): Promise<Response | null> {
  const { db, json, fail } = ctx;
  let m: RegExpMatchArray | null;
  if (M === "GET" && path === "transfers/suppliers") return json(await transferSuppliers(db));
  if (M === "GET" && path === "transfers") {
    const since = new Date(Date.now() - 60 * 86400_000).toISOString();
    // The parts the app already has (its tags still match) are left out: see rr-versions.ts. The usual
    // amounts come from the moved transfers and the lists' units, so they are sent when either changed.
    const tags = rrTags(await rrVersions(db), "transfers", ctx.account), have = rrHave(tags, ctx.q);
    const [list, h, cat, usual] = await Promise.all([
      have.list ? null : tt(db).select("*").gte("created_at", since).order("created_at", { ascending: false }).limit(500), helperRow(db),
      have.cat ? catalogAt(db) : catalogOf(db), have.list && have.cat ? null : usualAmounts(db),
    ]);
    if (list?.error) throw list.error;
    const c = cat as any;
    return json({
      ...(list ? { transfers: (list.data ?? []).filter((r: any) => r.status !== "draft" || r.created_by === ctx.account).map((r: any) => tview(r)) } : {}),
      ...(have.cat ? { catalogAt: c } : { catalog: { zones: T.zonesOf(c), titems: c.titems ?? [], history: (c as any).history ?? null, at: c.at } }),
      ...(usual ? { usual } : {}), helper: helperView(h), today: erbilDay(), tags,
    });
  }
  if ((m = path.match(/^transfers\/([0-9a-f-]{36})(?:\/(send|approve|cancel|photos))?$/))) {
    const id = m[1], action = m[2] ?? null;
    const { data: r, error } = await tt(db).select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (M === "PUT" && !action) {
      const d = cleanDraft(b);
      // As for receipts: the owner's newest save wins, and two saves arriving together are retried on the
      // row as it is now instead of failing with "Save failed".
      let cur = r;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (cur && (cur.status !== "draft" || cur.created_by !== ctx.account)) return fail(cur.status !== "draft" ? "not_a_draft" : "forbidden", cur.status !== "draft" ? 409 : 403);
        const q = cur ? tt(db).update({ ...d, version: cur.version + 1, updated_at: now() }).eq("id", id).eq("version", cur.version)
          : tt(db).insert({ id, created_by: ctx.account, source: "app", status: "draft", ...d });
        const { data: saved, error: e2 } = await q.select("*").maybeSingle();
        if (saved) return json(tview(saved));
        if (e2 && e2.code !== "23505") return fail("save_failed", 503);
        const again = await tt(db).select("*").eq("id", id).maybeSingle();
        if (again.error) return fail("save_failed", 503);
        cur = again.data;
      }
      return fail("changed_elsewhere", 409);
    }
    if (!r) return fail("not_found", 404);
    if (M === "DELETE" && !action) {
      if (r.status !== "draft" || r.created_by !== ctx.account) return fail("not_a_draft", 409);
      // Only while it is still this person's draft: one sent in the meantime (on Telegram, or another
      // device) is never deleted from under Ricotta Assistant.
      const { data: gone, error: e2 } = await tt(db).delete().eq("id", id).eq("status", "draft").eq("created_by", ctx.account).select("id");
      if (e2) return fail("delete_failed", 503);
      return gone?.length ? json({ ok: true }) : fail("not_a_draft", 409);
    }
    if (M === "GET" && action === "photos") return json({ photos: await transferPhotoLinks(db, r, undefined, APP_PHOTO_LINK_LIFE) });
    if (M !== "POST" || !action || action === "photos") return fail("not_found", 404);
    const who = ctx.account ?? "rozha";
    const res = action === "send" ? await sendTransfer(db, r, who, b.confirm, undefined, b.auto) : action === "approve" ? await approveTransfer(db, r, who, b.version) : await cancelTransfer(db, r, who);
    return res.error ? json({ error: res.error, ...(res.extra ?? {}) }, res.status ?? 409) : json(tview(res.row));
  }
  return null;
}

/* ---------- Ricotta Assistant's side ---------- */
const NEXT: Record<string, string[]> = { filling: ["review", "problem"], approved: ["moving", "moved", "problem"], moving: ["moved", "problem"], cancelled: ["cancelled"], review: ["problem"] };
export async function claimTransfer(db: any, mode: string | null) {
  const { data, error } = await db.rpc("app_internal_rr_claim_transfer", { p_mode: mode });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) ?? null;
}
export async function transferHelperRoute(ctx: Ctx, M: string, path: string, b: any): Promise<Response | null> {
  const { db, json, fail } = ctx;
  const m = path.match(/^helper\/transfers\/([0-9a-f-]{36})(?:\/(report|photo|wait))?$/);
  if (!m) return null;
  const id = m[1], action = m[2] ?? null;
  if (M === "POST" && action === "wait") {
    const r = await poll(waitFor(b.wait), async () => {
      const { data } = await tt(db).select("*").eq("id", id).maybeSingle();
      return !data || data.status !== "review" ? (data ?? { gone: true }) : null;
    });
    if (!r) { const { data } = await tt(db).select("*").eq("id", id).maybeSingle(); return data ? json(tview(data)) : fail("not_found", 404); }
    return (r as any).gone ? fail("not_found", 404) : json(tview(r));
  }
  const { data: r, error } = await tt(db).select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!r) return fail("not_found", 404);
  if (M === "GET" && !action) return json(tview(r));
  if (M === "POST" && action === "photo") {
    const kind = PHOTO_KINDS.includes(b.kind) ? b.kind : null;
    const bytes = typeof b.image === "string" && b.image.length < 4_200_000 ? Uint8Array.from(atob(b.image), (c) => c.charCodeAt(0)) : null;
    const png = !!bytes && bytes[0] === 0x89 && bytes[1] === 0x50, jpeg = !!bytes && bytes[0] === 0xff && bytes[1] === 0xd8;
    if (!kind || !bytes || !(png || jpeg)) return fail("invalid_photo");
    const p = `${id}/${kind}-${Date.now()}.${png ? "png" : "jpg"}`;
    const { error: up } = await db.storage.from(BUCKET).upload(p, bytes, { contentType: png ? "image/png" : "image/jpeg", upsert: false, cacheControl: PHOTO_CACHE });
    if (up) return fail("upload_failed", 503);
    const { error: e2 } = await tt(db).update({ photos: [...(r.photos ?? []), { kind, path: p, at: now() }], updated_at: now() }).eq("id", id);
    return e2 ? fail("save_failed", 503) : json({ ok: true });
  }
  if (M === "POST" && action === "report") {
    const log = [...(r.log ?? []), ...(Array.isArray(b.log) ? b.log : []).slice(0, 30).map((x: unknown) => logEntry(String(x)))].slice(-120);
    const to = typeof b.status === "string" ? b.status : null;
    const patch: Record<string, unknown> = { log, updated_at: now(), version: r.version + 1 };
    // Ricotta Assistant says so just before pressing Move it; if this isn't saved he doesn't press. Once per send.
    if (b.pressed === true) {
      if (!["approved", "moving"].includes(r.status) || !r.approved_by || !r.approved_at) return fail("bad_status", 409);
      if (r.pressed_at) return fail("already_pressed", 409);
      patch.pressed_at = now();
    }
    let to2 = to;
    if (to && to !== r.status) {
      // A transfer sent to move without asking again goes from filled in straight to moving, but only
      // while the sender still has that setting on. Turned off since: it waits for approval instead.
      let autoMove = !!(r.auto && r.approved_by && r.status === "filling" && to === "moving");
      if (autoMove && !(await movesWithoutAsking(db, r.approved_by))) {
        autoMove = false; to2 = "review";
        Object.assign(patch, { auto: false, approved_by: null, approved_at: null });
        log.push(logEntry("Move without asking again was turned off after sending: waiting for approval."));
      }
      if (to2 === "review" && !(r.photos ?? []).some((p: any) => p.kind === "before" && (!r.sent_at || Date.parse(p.at) >= Date.parse(r.sent_at)))) return fail("fresh_photo_required", 409);
      if (!autoMove && !(NEXT[r.status] ?? []).includes(to2!)) return fail("bad_status", 409);
      if (to2 === "moved" && !r.pressed_at) return fail("bad_status", 409);
      patch.status = to2;
      if (to2 === "problem") patch.problem = tx(b.problem || "Ricotta Assistant stopped. See its notes.", 500);
      if (to2 === "moved") { patch.moved_at = now(); patch.result = b.result && typeof b.result === "object" ? { checked: b.result.checked === true, note: b.result.note ? tx(b.result.note, 300) : null } : null; }
    }
    if (["moved", "problem", "cancelled"].includes(String(patch.status ?? r.status))) await db.from("app_rr_helper").update({ busy_with: null }).eq("id", true);
    const { data: u, error: e2 } = await tt(db).update(patch).eq("id", id).eq("version", r.version).select("*").maybeSingle();
    if (e2 || !u) return fail("changed_elsewhere", 409);
    if (u.status !== r.status && ["review", "moved", "problem"].includes(u.status)) await tellT(db, u, u.status);
    return json(tview(u));
  }
  return fail("not_found", 404);
}
