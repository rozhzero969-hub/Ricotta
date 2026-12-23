// Receipts for Ricotta Restaurant, entered there by Rico on Rozh's Mac (helper/).
//
// The app writes a receipt here (a draft, then "send"); Rico on the Mac takes it, fills in Ricotta
// Restaurant's New receipt page, photographs it and stops before saving. A person (Rozh, or Yunis when
// given Receipts) always approves the photo; there is no way around it (the database refuses it too).
// Only then Rico presses "Receive & send to finance", once, finds it in Invoices and reports back.
//
// Routes, with a session (Receipts is Rozh's, and Yunis's when given in Admin > Access):
//   GET    receipts                                  receipts of the last 60 days, the lists, Rico's state
//   PUT    receipts/:id        {draft fields}        create or change a draft
//   DELETE receipts/:id                              delete a draft
//   POST   receipts/:id/send   {confirm:[codes]}     check it and give it to Rico
//   POST   receipts/:id/approve                      the photo is right: Rico may save it
//   POST   receipts/:id/cancel                       stop it (Rico discards what he filled in)
//   GET    receipts/:id/photos                       short-lived links to its photos
//   PUT    receipts-settings   {stopped, limits} (rozha)
// Routes for Rico on the Mac (header x-helper-token, the RICO_HELPER_TOKEN secret):
//   POST   helper/heartbeat    {version, signedIn}   still here; answers the switches
//   POST   helper/recover                            Rico started: what he left half way is sorted out
//   POST   helper/launcher     {running, result}     the launcher on the Mac; answers {command}
//   POST   receipts-settings/rico {action}           (session, rozha) start Rico (real | practice) or stop him
//   PUT    helper/catalog      {suppliers, zones, items, titems, history, sync}   sync: the read for Check now
//   POST   helper/sync/done   {ok, error}           Check now finished; heartbeat and claim answer checkNow when asked
//   POST   rico/check-now                           (session, Receipts or Transfers) ask Rico to read the lists now
//   POST   helper/claim       {wait, mode}          the next receipt to work on; waits up to {wait} s for one
// Waiting on the server (instead of asking every few seconds) is what makes Rico start, stop and take
// a new receipt within a second or two.
//   GET    helper/receipts/:id                       one receipt
//   POST   helper/receipts/:id/wait {wait}           answers as soon as the receipt is no longer waiting for approval
//   POST   helper/shot/wait   {wait}                answers as soon as someone asks for a live screenshot
//   POST   helper/shot        {chat, image}         the screenshot, sent to whoever asked
//   GET    receipts-activity                         (session) what Rico did, newest first (the Record tab)
//   POST   helper/receipts/:id/report {status, log, problem, finance, totals}
//   POST   helper/receipts/:id/photo  {kind, image (base64 JPEG)}
import { claimResearch, researchHelperRoute } from "./rico-research.ts";
import { frameHelperRoute } from "./rico-frames.ts";
import "../_shared/receipts.js";
import { claimTransfer, transferHelperRoute, tview } from "./transfers.ts";
import { checkRecipeAlerts } from "./recipe-alerts.ts";
import { checkLowStock } from "./low-stock.ts";
import { checkLevels } from "./order-levels.ts";
import { pricesHelperRoute, takePrices } from "./rr-prices.ts";
import { keep } from "./kept.ts";
import { readyToApprove, sendPhotos, uploadPhoto } from "./photo-sets.ts";
import { cleanOldPapers, paperForHelper, papersRoute } from "./receipt-papers.ts";
import { CATALOG, catalogRow, catalogStamp, catalogVersion } from "./catalog.ts";
import { catalogAt, rrHave, rrTags, rrVersions } from "./rr-versions.ts";
export { catalogResult } from "./catalog.ts";
const R = (globalThis as any).RicottaReceipts;

type Ctx = {
  db: any; json: (b: unknown, s?: number) => Response; fail: (e: string, s?: number) => Response;
  account: "rozha" | "yunis" | "ahmad" | null; rozha: boolean; q?: URLSearchParams;
};
export const BUCKET = "receipt-photos";
/* A photo's file never changes (a new photo is a new file), so a browser may keep it for a week. */
export const PHOTO_CACHE = "604800";
const PHOTO_KINDS = ["before", "after", "invoices", "problem"];
const t = (v: unknown, max = 200) => String(v ?? "").slice(0, max);
const now = () => new Date().toISOString();
const rr = (db: any, table: string) => db.from(`app_rr_${table}`);
const LAUNCHER_FRESH = 45_000;   // the launcher waits up to 20 s on the server, then asks again
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Up to 50 s on the server (fewer requests and server logs; an answer still comes the moment there is one).
export const waitFor = (v: unknown) => Math.max(0, Math.min(50, Number(v) || 0)) * 1000;
/* Asks again every 2 s until there is an answer or the time is up. Each ask is a database read that
   counts against the project's allowance, and Rico's waits run all day: every 0.7 s was about 70,000
   reads a day; every 2 s is about a third of that, and an answer still comes within 2 s. */
export const POLL_MS = 2000;
export async function poll<T>(ms: number, fn: () => Promise<T | null>): Promise<T | null> {
  const until = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() >= until) return v;
    await pause(Math.min(POLL_MS, Math.max(0, until - Date.now())));
  }
}

async function sha(v: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
/* Rico's door: the token is compared as a hash, so its length or first letters never leak. */
export async function helperAllowed(req: Request) {
  const want = Deno.env.get("RICO_HELPER_TOKEN") ?? "";
  const got = req.headers.get("x-helper-token") ?? "";
  if (want.length < 32 || !got || got.length > 200) return false;
  return (await sha(got)) === (await sha(want));
}

export async function helperRow(db: any) {
  const { data, error } = await rr(db, "helper").select("*").eq("id", true).maybeSingle();
  if (error) throw error;
  return data ?? {};
}
export const limitsOf = (h: any) => ({ bigTotal: Number(h.big_total) || 1000000, priceJump: Number(h.price_jump) || 30, rateMin: Number(h.rate_min) || 1500, rateMax: Number(h.rate_max) || 1800 });
export async function catalogOf(db: any) {
  const data = await catalogRow(db);
  return data ? { ...data.data, at: data.updated_at } : { suppliers: [], zones: [], items: [], at: null };
}
// Fail closed if the history is unavailable, without blocking manual entry.
async function stablePrices(db: any) {
  try {
    const { data, error } = await db.rpc("app_internal_rr_stable_prices");
    return error || !data ? {} : data;
  } catch { return {}; }
}
/* The last price paid per item, unit and currency, from saved receipts (newest first). */
export async function lastPrices(db: any) {
  const { data, error } = await rr(db, "receipts").select("currency,lines,saved_at").eq("status", "saved").order("saved_at", { ascending: false }).limit(400);
  if (error) throw error;
  const last: Record<string, number> = {};
  for (const r of data ?? []) for (const l of r.lines ?? []) { const k = `${l.item}|${l.unit}|${r.currency}`; if (!(k in last)) last[k] = l.cost; }
  return last;
}
function receiptRetry(r: any) {
  return r.sent_at && (r.log ?? []).find((entry: any) => entry.retry === true && Date.parse(entry.at) === Date.parse(r.sent_at));
}
const freshPhoto = (r: any) => readyToApprove(r.photos, r.sent_at);
/* This send's photos, complete page sets only (photo-sets.ts). */
const receiptPhotos = (r: any) => sendPhotos(r.photos, r.sent_at);
export function view(r: any, withLog = true) {
  return {
    id: r.id, by: r.created_by, source: r.source, mode: r.mode ?? null, status: r.status, supplier: r.supplier, invoice: r.invoice, zone: r.zone,
    currency: r.currency, rate: r.rate == null ? null : Number(r.rate), delivery: r.delivery == null ? null : Number(r.delivery),
    lines: r.lines ?? [], total: r.total == null ? null : Number(r.total), warnings: r.warnings ?? [], problem: r.problem,
    paper: !!r.paper_path, paperAt: r.paper_at ?? null,
    finance: r.finance, photos: receiptPhotos(r).map((p: any) => ({ kind: p.kind, at: p.at })), priorPressedAt: r.prior_pressed_at ?? null,
    retry: !!receiptRetry(r), previousDraftPhoto: receiptRetry(r)?.previousDraftPhoto === true ||
      (!!r.sent_at && (r.photos ?? []).some((p: any) =>
        (p.kind === "before" || p.kind === "problem") && Date.parse(p.at) < Date.parse(r.sent_at))), log: withLog ? r.log ?? [] : undefined,
    approvedBy: r.approved_by, approvedAt: r.approved_at, sentAt: r.sent_at, savedAt: r.saved_at, pressedAt: r.pressed_at ?? null, version: r.version,
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}
export function helperView(h: any) {
  const seen = h.last_seen ? Date.parse(h.last_seen) : 0;
  const ls = h.launcher_seen ? Date.parse(h.launcher_seen) : 0;
  const online = !!seen && Date.now() - seen < 90_000;
  return { online, lastSeen: h.last_seen ?? null, signedIn: !!h.signed_in, busyWith: h.busy_with ?? null,
    stopped: !!h.stopped, stableSuppliers: Array.isArray(h.stable_suppliers) ? h.stable_suppliers : [], limits: limitsOf(h), version: h.version ?? null, mode: h.mode ?? null,
    launcher: { online: !!ls && Date.now() - ls < LAUNCHER_FRESH, command: h.command ?? null, result: h.launch_result ?? null, at: h.launch_at ?? null },
    sync: syncView(h), canSync: online && String(h.version ?? "") >= SYNC_VERSION };
}

/* ---------- Check now: Rico reads Ricotta Restaurant's lists straight away ----------
   Rico reads the suppliers, zones, items and units every 5 minutes by himself. "Check now" asks him
   to do it at once: the request waits on his row, he takes it between jobs (a receipt or transfer he is
   in the middle of comes first), reads everything and says how it went. Only one at a time. A request
   nobody took in 10 minutes, or a check that never finished in 3, counts as not answered. */
const SYNC_ASK_STALE = 10 * 60_000, SYNC_RUN_STALE = 3 * 60_000;
// The first Rico on the Mac that knows "Check now" (older ones never take the request).
export const SYNC_VERSION = "2026-11-15";
function syncPending(h: any) {
  if (h.sync_state === "asked") return !!h.sync_asked_at && Date.now() - Date.parse(h.sync_asked_at) < SYNC_ASK_STALE;
  if (h.sync_state === "running") return !!h.sync_started_at && Date.now() - Date.parse(h.sync_started_at) < SYNC_RUN_STALE;
  return false;
}
export function syncView(h: any) {
  const pending = syncPending(h);
  return { state: pending ? h.sync_state : null, timedOut: !!h.sync_state && !pending, by: h.sync_by ?? null,
    askedAt: h.sync_asked_at ?? null, startedAt: h.sync_started_at ?? null, doneAt: h.sync_done_at ?? null, result: h.sync_result ?? null };
}
/* Someone pressed Check now. */
export async function askSync(db: any, by: string) {
  const h = await helperRow(db);
  const v = helperView(h);
  if (!v.online) return { error: "rico_off", helper: v };
  if (!v.canSync) return { error: "rico_old", helper: v };
  if (syncPending(h)) return { error: "already_checking", helper: v };
  // Asked once: of two presses at the same moment, only one asks (the other sees it already asked).
  let q = rr(db, "helper").update({ sync_state: "asked", sync_by: by === "yunis" ? "yunis" : "rozha", sync_asked_at: now(), sync_started_at: null }).eq("id", true);
  q = h.sync_state ? q.eq("sync_state", h.sync_state).eq(h.sync_state === "asked" ? "sync_asked_at" : "sync_started_at", h.sync_state === "asked" ? h.sync_asked_at : h.sync_started_at) : q.is("sync_state", null);
  const { data, error } = await q.select("id");
  if (error) throw error;
  const after = helperView(await helperRow(db));
  return data?.length ? { helper: after } : { error: "already_checking", helper: after };
}
/* Rico takes the request (once). */
async function takeSync(db: any) {
  const { data } = await rr(db, "helper").select("sync_state,sync_asked_at").eq("id", true).maybeSingle();
  if (data?.sync_state !== "asked" || !data.sync_asked_at || Date.now() - Date.parse(data.sync_asked_at) >= SYNC_ASK_STALE) return false;
  const { data: took } = await rr(db, "helper").update({ sync_state: "running", sync_started_at: now(), sync_result: null })
    .eq("id", true).eq("sync_state", "asked").eq("sync_asked_at", data.sync_asked_at).select("id");
  return !!took?.length;
}
/* What changed between two reads of the lists: new and removed suppliers, zones and items, and items
   whose units changed (their base unit, counting or buying unit, or a unit's size). Up to 30 names each. */
const NAMES = 30;
export function catalogChanges(prev: any, next: any) {
  const diff = (a: string[] = [], b: string[] = []) => {
    const A = new Set(a), B = new Set(b);
    const added = b.filter((x) => !A.has(x)), removed = a.filter((x) => !B.has(x));
    return { added: added.length, removed: removed.length, addedNames: added.slice(0, NAMES), removedNames: removed.slice(0, NAMES) };
  };
  const u = (x: any) => (x ? `${x.name}=${x.factor}` : "");
  const sig = (cat: any) => {
    const m = new Map<string, string>();
    for (const i of cat?.items ?? []) m.set(i.name, `${i.base}|${(i.units ?? []).map(u).sort().join(",")}`);
    for (const i of cat?.titems ?? []) m.set(i.name, `${m.get(i.name) ?? i.base}|${u(i.count)}|${u(i.buy)}`);
    return m;
  };
  const a = sig(prev), b = sig(next);
  const changed = [...b.keys()].filter((n) => a.has(n) && a.get(n) !== b.get(n));
  return {
    first: !(prev?.items ?? []).length,
    suppliers: diff(prev?.suppliers, next?.suppliers),
    zones: diff(prev?.zones, next?.zones),
    items: { ...diff([...a.keys()], [...b.keys()]), changed: changed.length, changedNames: changed.slice(0, NAMES) },
  };
}
/* Only these draft fields, in these shapes, are kept. */
/* When a line was added on the phone, so a draft filled several times a day shows it. */
export const lineTime = (l: any) => (typeof l?.at === "string" && /^\d{4}-\d\d-\d\dT[\d:.]{5,12}Z$/.test(l.at) ? { at: l.at } : {});
function cleanDraft(b: any) {
  const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, R.MAX_LINES).map((l: any) => ({
    item: t(l?.item, 200), unit: t(l?.unit, 80),
    qty: typeof l?.qty === "number" && Number.isFinite(l.qty) ? l.qty : null,
    cost: typeof l?.cost === "number" && Number.isFinite(l.cost) ? l.cost : null,
    ...(typeof l?.stableCost === "number" && l.stableCost === l.cost ? {stableCost:l.cost} : {}),
    ...lineTime(l),
  }));
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    supplier: b.supplier ? t(b.supplier, 200) : null,
    invoice: /^[0-9]{1,30}$/.test(String(b.invoice ?? "")) ? String(b.invoice) : null,
    zone: t(b.zone || "Main Storage", 80) || "Main Storage",
    currency: b.currency === "USD" ? "USD" : "IQD",
    rate: b.currency === "USD" ? num(b.rate) : null,
    delivery: b.currency === "USD" ? null : Number.isSafeInteger(b.delivery) && b.delivery >= 0 ? b.delivery : null,
    lines,
  };
}
export const logEntry = (text: string, who = "rico") => ({ at: now(), who, text: t(text, 300) });


/* ---------- What a person does to a receipt (the app and Telegram share these) ---------- */
type Done = { row?: any; error?: string; status?: number; extra?: Record<string, unknown> };
export const nameOf = (who: string) => who === "rozha" ? "Rozh" : who === "yunis" ? "Yunis" : who;
/* Anything about a receipt that someone should hear about on Telegram (see telegram.ts). */
let notify: (db: any, r: any, event: string) => Promise<void> = async () => {};
export function onReceiptEvent(fn: typeof notify) { notify = fn; }
/* Rico started, stopped or could not start (from the launcher on the Mac). */
let launchNotify: (db: any, text: string) => Promise<void> = async () => {};
export function onLaunchEvent(fn: typeof launchNotify) { launchNotify = fn; }
/* A live screenshot Rico took because someone asked for it on Telegram. */
let shotNotify: (db: any, chat: number, url: string, caption: string) => Promise<void> = async () => {};
export function onShot(fn: typeof shotNotify) { shotNotify = fn; }
/* Asks Rico for a live screenshot of what he has on the screen; it goes to this chat. */
export async function requestShot(db: any, chat: number) {
  const h = helperView(await helperRow(db));
  if (!h.online) return { error: "rico_off" };
  await rr(db, "helper").update({ shot_want: now(), shot_chat: chat }).eq("id", true);
  return { ok: true };
}
/* What Rico did lately (newest first): receipt steps, Start / Stop presses and how they went. */
export async function ricoEvents(db: any, limit = 300) {
  const { data, error } = await rr(db, "events").select("*").order("at", { ascending: false }).order("id", { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []).map((e: any) => ({ id: e.id, at: e.at, what: e.what ?? "receipt", kind: e.kind, status: e.status, receipt: e.receipt_id, supplier: e.supplier, invoice: e.invoice, source: e.source, mode: e.mode, by: e.actor, text: e.text }));
}
/* Start Rico for real, in practice mode, or stop him: the launcher on the Mac picks this up. */
export async function ricoCommand(db: any, action: string, by: string) {
  if (!["real", "practice", "stop"].includes(action)) return { error: "invalid_input" };
  const h = await helperRow(db);
  const ls = h.launcher_seen ? Date.parse(h.launcher_seen) : 0;
  if (!ls || Date.now() - ls > LAUNCHER_FRESH) return { error: "launcher_off", helper: helperView(h) };
  // A refused write is said, never taken as started (a rule once refused Rico's own start silently).
  const { error } = await rr(db, "helper").update({ command: action, command_by: by, command_at: now(), launch_result: null }).eq("id", true);
  if (error) { console.error("rico command", action, by, error.message); return { error: "save_failed", helper: helperView(h) }; }
  return { helper: helperView(await helperRow(db)) };
}
async function tell(db: any, r: any, event: string) { try { await notify(db, r, event); } catch (e) { console.error("telegram notify", event, e); } }

export async function sendReceipt(db: any, r: any, who: string, confirm: unknown, source?: string, retry = false): Promise<Done> {
  if (!["draft", "problem"].includes(r.status) && !(retry && r.status === "review")) return { error: "already_sent" };
  if (r.status === "draft" && r.created_by !== who) return { error: "forbidden", status: 403 };
  const [h, catalog, last] = await Promise.all([helperRow(db), catalogOf(db), lastPrices(db)]);
  // A draft can be open on another device when a price changes: a filled price must still be the
  // supplier's last price, worked out the same way the app did.
  if (r.status === "draft" && r.lines?.some((l: any) => l.stableCost != null)) {
    const rows = (await stablePrices(db))[r.supplier]?.prices ?? [];
    const errors = r.lines.flatMap((l: any, i: number) => {
      if (l.stableCost == null) return [];
      const item = (catalog.items ?? []).find((x: any) => x.name === l.item);
      return R.stablePrice(item, l.unit, r.currency, rows) === l.cost ? [] : [{code:"cost", line:i+1}];
    });
    if (errors.length) return {error:"price_changed", status:422, extra:{errors}};
  }
  const c = R.check(view(r), catalog, limitsOf(h), last);
  if (c.errors.length) return { error: "invalid_receipt", status: 422, extra: { errors: c.errors } };
  // Every warning must have been seen and confirmed before Rico gets the receipt.
  const confirmed = new Set(Array.isArray(confirm) ? confirm.map((x: unknown) => t(x, 40)) : []);
  // Never saved twice: this receipt, or another with the same supplier and invoice, that stopped after
  // Rico pressed Save is sent again only after the person has checked Ricotta Restaurant.
  const warnings = [...c.warnings];
  let pressed = r.pressed_at;
  if (!pressed && r.invoice) {
    const { data: o } = await rr(db, "receipts").select("pressed_at").eq("supplier", r.supplier).eq("invoice", r.invoice).neq("id", r.id).in("status", ["problem", "cancelled"]).not("pressed_at", "is", null).limit(1);
    pressed = o?.[0]?.pressed_at ?? null;
  }
  if (pressed) warnings.push({ code: "pressed", at: pressed });
  if (warnings.some((w: any) => !confirmed.has(w.code))) return { error: "needs_confirmation", extra: { warnings } };
  const sentAt = now(), retrying = r.status !== "draft";
  let previousDraftPhoto = false;
  if (retrying && r.invoice) {
    // Copying/cancelling in Orders does not remove the unsaved form in Restaurant. The helper
    // still checks the live supplier, invoice and storage before clearing any legacy draft.
    const { data: previous, error } = await rr(db, "receipts").select("photos").eq("supplier", r.supplier)
      .eq("invoice", r.invoice).eq("zone", r.zone).neq("id", r.id).eq("status", "cancelled")
      .order("updated_at", { ascending: false }).limit(20);
    if (error) return { error: "send_failed", status: 503 };
    previousDraftPhoto = (previous ?? []).some((row: any) => (row.photos ?? []).some((p: any) =>
      (p.kind === "before" || p.kind === "problem") && Date.parse(p.at) < Date.parse(sentAt)));
  }
  const event = logEntry(retrying ? `Retry requested by ${nameOf(who)}` : `Sent to Rico by ${nameOf(who)}${source === "telegram" ? " on Telegram" : ""}`, who);
  // Save may have been pressed before (this receipt, or another with the same invoice): Rico looks for
  // that attempt in Ricotta Restaurant before he saves again.
  const prior = [pressed, r.prior_pressed_at].filter(Boolean).sort().at(-1) ?? null;
  const { data: sent, error } = await rr(db, "receipts").update({
    status: "queued", total: c.total, warnings, problem: null, pressed_at: null, prior_pressed_at: prior, approved_at: null, approved_by: null,
    sent_at: sentAt, version: r.version + 1, updated_at: sentAt,
    ...(source ? { source } : {}),
    log: [...(r.log ?? []), { ...event, at: sentAt, ...(retrying ? { retry: true, previousDraftPhoto } : {}) }],
  }).eq("id", r.id).eq("version", r.version).select("*").maybeSingle();
  if (error?.code === "23505") return { error: "invoice_already_sent" };
  if (error || !sent) return { error: error ? "send_failed" : "changed_elsewhere", status: error ? 503 : 409 };
  // The Telegram message goes after the answer: Send never waits for Telegram.
  const told = tell(db, sent, "queued");
  if ((globalThis as any).EdgeRuntime?.waitUntil) (globalThis as any).EdgeRuntime.waitUntil(told); else await told;
  return { row: sent };
}
export const PEOPLE = ["rozha", "yunis"];
/* A person approves the photo they saw: the version they saw must still be the one waiting, and there
   must be a fresh photo of what Rico filled in for this send. */
export async function approveReceipt(db: any, r: any, who: string, version?: unknown): Promise<Done> {
  if (r.status !== "review") return { error: "not_waiting" };
  if (!PEOPLE.includes(who)) return { error: "forbidden", status: 403 };
  if (version !== r.version) return { error: "changed_elsewhere" };
  if (!freshPhoto(r)) return { error: "no_photo" };
  const { data, error } = await rr(db, "receipts").update({
    status: "approved", approved_by: who, approved_at: now(), version: r.version + 1, updated_at: now(),
    log: [...(r.log ?? []), logEntry(`Approved by ${nameOf(who)}`, who)],
  }).eq("id", r.id).eq("version", r.version).select("*").maybeSingle();
  return error || !data ? { error: "changed_elsewhere" } : { row: data };
}
export async function cancelReceipt(db: any, r: any, who: string): Promise<Done> {
  // Once Rico has pressed save it can't be taken back here: Ricotta Restaurant has it.
  if (!["draft", "queued", "filling", "review", "problem"].includes(r.status)) return { error: "too_late" };
  const { data, error } = await rr(db, "receipts").update({
    status: "cancelled", version: r.version + 1, updated_at: now(),
    log: [...(r.log ?? []), logEntry(`Cancelled by ${nameOf(who)}`, who)],
  }).eq("id", r.id).eq("version", r.version).select("*").maybeSingle();
  return error || !data ? { error: "changed_elsewhere" } : { row: data };
}
/* Links to a receipt's photos. The app's links last a day (APP_PHOTO_LINK_LIFE): the app keeps them and
   uses the same link again, so a photo seen again comes from the browser's own copy instead of being
   downloaded again (a new link every time meant every photo came down again on every visit). Telegram's
   links last an hour. */
export const APP_PHOTO_LINK_LIFE = 86400;
export async function photoLinks(db: any, r: any, kinds?: string[], life = 3600) {
  const out = [];
  for (const p of receiptPhotos(r)) {
    if (kinds && !kinds.includes(p.kind)) continue;
    const { data: s } = await db.storage.from(BUCKET).createSignedUrl(p.path, life);
    if (s?.signedUrl) out.push({ kind: p.kind, at: p.at, url: s.signedUrl });
  }
  return out;
}

/* A report's id (helper: one per report, the same when sent again). */
export const reportOp = (b: any) => typeof b?.op === "string" && /^[A-Za-z0-9_-]{6,64}$/.test(b.op) ? b.op : null;
/* The job the helper row says Rico holds, taken in the last 3 minutes and still at the step a claim
   puts it in: its claim's answer was lost (see helper/claim). */
async function lostClaim(db: any, h?: any) {
  h ??= await helperRow(db);
  if (!h.busy_with) return null;
  const since = Date.now() - 3 * 60_000;
  const { data: r } = await rr(db, "receipts").select("*").eq("id", h.busy_with).maybeSingle();
  if (r) return ["filling", "saving"].includes(r.status) && Date.parse(r.updated_at) >= since ? { receipt: view(r) } : null;
  const { data: t } = await db.from("app_rr_transfers").select("*").eq("id", h.busy_with).maybeSingle();
  return t && ["filling", "moving"].includes(t.status) && Date.parse(t.updated_at) >= since ? { transfer: tview(t) } : null;
}

export async function receiptsRoute(ctx: Ctx, M: string, path: string, b: any): Promise<Response | null> {
  const { db, json, fail } = ctx;
  let m: RegExpMatchArray | null;
  if (M === "GET" && path === "receipts") {
    const since = new Date(Date.now() - 60 * 86400_000).toISOString();
    // The parts the app already has (its tags still match) are left out: see rr-versions.ts.
    const tags = rrTags(await rrVersions(db), "receipts", ctx.account), have = rrHave(tags, ctx.q);
    let [list, h, catalog, last, stable] = await Promise.all([
      have.list ? null : rr(db, "receipts").select("*").gte("created_at", since).order("created_at", { ascending: false }).limit(500),
      helperRow(db), have.cat ? catalogAt(db) : catalogOf(db), have.list ? null : lastPrices(db),
      stablePrices(db),
    ]);
    if (list?.error) throw list.error;
    // Only the stable suppliers' prices come with the list (a few rows); another supplier's come
    // when a receipt turns the switch on for it (receipts-stable below).
    const chosen = new Set<string>(Array.isArray(h.stable_suppliers) ? h.stable_suppliers : []);
    stable = Object.fromEntries(Object.entries(stable).filter(([k]) => chosen.has(k)));
    return json({
      ...(list ? { receipts: (list.data ?? []).filter((r: any) => r.status !== "draft" || r.created_by === ctx.account).map((r: any) => view(r)), last } : {}),
      ...(have.cat ? { catalogAt: catalog } : { catalog }), helper: helperView(h), tags, stable,
    });
  }
  // The receipt's own photo and the tray of photos waiting for a receipt (receipt-papers.ts).
  if (path === "receipt-papers" || path.startsWith("receipt-papers/") || /^receipts\/[0-9a-f-]{36}\/paper$/.test(path)) return await papersRoute(ctx, M, path, b);
  if (M === "GET" && path === "receipts-activity") return json({ events: await ricoEvents(db) });
  if (M === "POST" && path === "receipts-settings/rico") {
    if (!ctx.rozha) return fail("forbidden", 403);
    const r = await ricoCommand(db, t(b.action, 20), ctx.account ?? "rozha");
    return r.error ? json({ error: r.error, helper: r.helper }, r.error === "launcher_off" ? 409 : 400) : json(r.helper);
  }
  if (M === "GET" && path === "receipts-stable") {
    const name = t(ctx.q?.get("supplier"), 200);
    return json({ supplier: name, prices: name ? (await stablePrices(db))[name]?.prices ?? [] : [] });
  }
  if (M === "PUT" && path === "receipts-settings") {
    if (!ctx.rozha) return fail("forbidden", 403);
    const patch: Record<string, unknown> = {};
    if (typeof b.stopped === "boolean") patch.stopped = b.stopped;
    // Suppliers whose prices stay the same (bakeries): their receipts fill in the last price.
    if (Array.isArray(b.stableSuppliers) && b.stableSuppliers.length <= 300 && b.stableSuppliers.every((x: unknown) => typeof x === "string" && x.length > 0 && x.length <= 200))
      patch.stable_suppliers = [...new Set(b.stableSuppliers as string[])];
    const l = b.limits ?? {};
    if (Number.isSafeInteger(l.bigTotal) && l.bigTotal > 0) patch.big_total = l.bigTotal;
    if (Number.isSafeInteger(l.priceJump) && l.priceJump >= 1 && l.priceJump <= 500) patch.price_jump = l.priceJump;
    if (Number.isSafeInteger(l.rateMin) && Number.isSafeInteger(l.rateMax) && l.rateMin > 0 && l.rateMax >= l.rateMin) { patch.rate_min = l.rateMin; patch.rate_max = l.rateMax; }
    if (!Object.keys(patch).length) return fail("invalid_input");
    const { error } = await rr(db, "helper").update(patch).eq("id", true);
    return error ? fail("save_failed", 503) : json(helperView(await helperRow(db)));
  }
  if ((m = path.match(/^receipts\/([0-9a-f-]{36})(?:\/(send|approve|cancel|photos))?$/))) {
    const id = m[1], action = m[2] ?? null;
    const { data: r, error } = await rr(db, "receipts").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (M === "PUT" && !action) {
      if (r && (r.status !== "draft" || r.created_by !== ctx.account)) return fail("not_a_draft", 409);
      const row = { id, created_by: ctx.account, ...cleanDraft(b), updated_at: now() };
      // A draft is only ever saved by the person who made it, so the newest save wins. Two saves arriving
      // together (a new draft created twice, or one landing between our read and write) are retried once
      // on the row as it is now, instead of failing with "Save failed".
      let cur = r;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (cur && (cur.status !== "draft" || cur.created_by !== ctx.account)) return fail("not_a_draft", 409);
        const q = cur ? rr(db, "receipts").update({ ...row, version: cur.version + 1 }).eq("id", id).eq("version", cur.version) : rr(db, "receipts").insert({ ...row, status: "draft", ...(b.phone === true ? { source: "phone" } : {}) });
        const { data: saved, error: e2 } = await q.select("*").maybeSingle();
        if (saved) return json(view(saved));
        if (e2 && e2.code !== "23505") return fail("save_failed", 503);
        const again = await rr(db, "receipts").select("*").eq("id", id).maybeSingle();
        if (again.error) return fail("save_failed", 503);
        cur = again.data;
      }
      return fail("changed_elsewhere", 409);
    }
    if (!r) return fail("not_found", 404);
    if (M === "DELETE" && !action) {
      if (r.status !== "draft" || r.created_by !== ctx.account) return fail("not_a_draft", 409);
      const { error: e2 } = await rr(db, "receipts").delete().eq("id", id).eq("status", "draft");
      return e2 ? fail("delete_failed", 503) : json({ ok: true });
    }
    if (M === "GET" && action === "photos") return json({ photos: await photoLinks(db, r, undefined, APP_PHOTO_LINK_LIFE) });
    if (M !== "POST" || !action) return fail("not_found", 404);
    const who = ctx.account ?? "rozha";
    if (action === "send" && b.retry === true && b.version !== r.version) return fail("changed_elsewhere", 409);
    const res = action === "send" ? await sendReceipt(db, r, who, b.confirm, undefined, b.retry === true)
      : action === "approve" ? await approveReceipt(db, r, who, b.version)
      : action === "cancel" ? await cancelReceipt(db, r, who) : null;
    if (!res) return fail("not_found", 404);
    return res.error ? json({ error: res.error, ...(res.extra ?? {}) }, res.status ?? 409) : json(view(res.row));
  }
  return null;
}

/* ---------- Rico on the Mac ---------- */
const HELPER_NEXT: Record<string, string[]> = { filling: ["review", "problem"], approved: ["saving", "saved", "problem"], saving: ["saved", "problem"], cancelled: ["cancelled"], review: ["problem"] };

/* Saves Ricotta Restaurant's lists (app_rr_catalog), from Rico on the Mac (PUT helper/catalog) or from
   the server's own reader (rr-reader.ts). Same checks and the same shape either way, so the app, Rico's
   tools, stock links, low stock alerts and the catalog signals all work the same. */
export async function saveCatalog(db: any, b: any): Promise<{ error?: string; ok?: boolean; items?: number; changes?: unknown; skipped?: boolean }> {
  const strings = (v: unknown, n: number) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.length && x.length <= 200).slice(0, n) : []);
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 2000).map((i: any) => ({
    name: t(i?.name, 200), base: t(i?.base, 40),
    units: (Array.isArray(i?.units) ? i.units : []).slice(0, 20).map((u: any) => ({ name: t(u?.name, 40), factor: Number(u?.factor) })).filter((u: any) => u.name && Number.isFinite(u.factor) && u.factor > 0),
  })).filter((i: any) => i.name && i.base);
  // Everything that can be moved between storages: each item's counting, base and buying units and
  // its stock in each storage (base units), exactly as Ricotta Restaurant has it.
  const unit = (u: any) => (u && t(u.name, 40) && Number(u.factor) > 0 ? { name: t(u.name, 40), factor: Number(u.factor) } : null);
  const titems = (Array.isArray(b.titems) ? b.titems : []).slice(0, 3000).map((i: any) => ({
    name: t(i?.name, 200), base: t(i?.base, 40), count: unit(i?.count), buy: unit(i?.buy),
    stock: Object.fromEntries(Object.entries(i?.stock && typeof i.stock === "object" ? i.stock : {}).slice(0, 40)
      .map(([z, q]) => [t(z, 80), Number(q)]).filter(([z, q]) => z && Number.isFinite(q as number))),
  })).filter((i: any) => i.name && i.base);
  // What usually happens (Rico reads Ricotta Restaurant's stock record of the last weeks once a day):
  // per item the number of moves or deliveries, the usual and the largest amount (base units), and
  // for moves how often each route ("Main Storage>Appetizers") was used.
  const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
  const stat = (v: any) => ({ n: Math.min(99999, Math.floor(num(v?.n))), q: num(v?.q), hi: num(v?.hi) || num(v?.q) });
  const hb = b.history && typeof b.history === "object" ? b.history : null;
  const history = hb ? {
    at: t(hb.at, 40), days: Math.floor(num(hb.days)),
    t: Object.fromEntries(Object.entries(hb.t && typeof hb.t === "object" ? hb.t : {}).slice(0, 3000).map(([k, v]: [string, any]): [string, any] => [t(k, 200), {
      ...stat(v), r: Object.fromEntries(Object.entries(v?.r && typeof v.r === "object" ? v.r : {}).slice(0, 80).map(([rk, c]: [string, any]) => [t(rk, 170), typeof c === "object" ? stat(c) : { n: Math.floor(num(c)), q: 0, hi: 0 }])),
    }]).filter(([k, v]: [string, any]) => k && v.n && v.q)),
    p: Object.fromEntries(Object.entries(hb.p && typeof hb.p === "object" ? hb.p : {}).slice(0, 3000).map(([k, v]: [string, any]): [string, any] => [t(k, 200), stat(v)]).filter(([k, v]: [string, any]) => k && v.n && v.q)),
  } : ((await catalogOf(db)) as any).history ?? null;
  const data = { suppliers: strings(b.suppliers, 500), zones: strings(b.zones, 50), items, titems, history, stockAt: titems.length ? now() : null };
  if (!data.suppliers.length || !data.zones.length || !items.length) return { error: "invalid_catalog" };
  const before = b.sync === true ? await catalogOf(db) : null;
  const savedAt = now();
  const { error } = await rr(db, "catalog").upsert({ id: true, data, updated_at: savedAt });
  if (error) return { error: "save_failed" };
  // Just written: the alerts and reads that follow use this copy without reading 200 KB back.
  keep(db, CATALOG, (await catalogVersion(db)) ?? catalogStamp(savedAt)!, { data, updated_at: savedAt });
  // New stock: items that dropped to their low stock level alert Rozh and Yunis (once per drop).
  // Done after the answer, so Rico never waits for it.
  // The recipes using that stock may change too (recipe-alerts.ts: Ahmad hears once per change).
  if (titems.length) {
    const low = checkLowStock(db).then(() => checkLevels(db)).then(() => checkRecipeAlerts(db));
    if ((globalThis as any).EdgeRuntime?.waitUntil) (globalThis as any).EdgeRuntime.waitUntil(low); else low.catch(() => {});
  }
  // The read for Check now: what changed is kept for the button's answer.
  if (before) {
    const changes = catalogChanges(before, data);
    await rr(db, "helper").update({ sync_result: { changes } }).eq("id", true).eq("sync_state", "running");
    return { ok: true, items: items.length, changes };
  }
  return { ok: true, items: items.length };
}
/* Whether the server's reader saved the lists in the last 10 minutes. */
async function readerFresh(db: any) {
  const { data } = await db.from("app_rr_reader").select("catalog_ok_at").eq("id", true).maybeSingle().then((x: any) => x, () => ({ data: null }));
  return !!data?.catalog_ok_at && Date.now() - Date.parse(data.catalog_ok_at) < 10 * 60_000;
}
export async function helperRoute(ctx: Ctx, M: string, path: string, b: any): Promise<Response> {
  const { db, json, fail } = ctx;
  let m: RegExpMatchArray | null;
  if (M === "GET" && path === "helper/view-mode") {
    const { data, error } = await db.from("app_accounts").select("settings").eq("id", "rozha").maybeSingle();
    return error || !data ? fail("load_failed", 503) : json({ inline: data.settings?.ricoInlineWindow !== false });
  }
  if (M === "POST" && path === "helper/heartbeat") {
    const h = await helperRow(db);
    const patch: Record<string, unknown> = { last_seen: now(), signed_in: b.signedIn === true, version: t(b.version, 40) || null, mode: b.mode === "practice" ? "practice" : "real" };
    // Free again: what he held is let go, unless it was taken by a claim whose answer was lost (then the
    // next claim gives it to him again, see lostClaim).
    if (b.idle === true && h.busy_with && !(await lostClaim(db, h))) patch.busy_with = null;
    await rr(db, "helper").update(patch).eq("id", true);
    await cleanOldPhotos(db, h);
    // Check now: while free (or stopped, when he takes no receipts) Rico takes a waiting request here.
    const sync = b.sync === true && b.idle === true && (await takeSync(db));
    // Check all last prices: the same, once Check now isn't waiting.
    const prices = !sync && b.prices === true && b.idle === true && (await takePrices(db));
    return json({ ...helperView({ ...h, ...patch }), ...(sync ? { checkNow: true } : {}), ...(prices ? { pricesNow: true } : {}) });
  }
  // The launcher on the Mac checks in every few seconds: whether Rico is running and in which mode, and
  // how the last start or stop went. It gets the command waiting for it, once.
  if (M === "POST" && path === "helper/launcher") {
    const h = await helperRow(db);
    const patch: Record<string, unknown> = { launcher_seen: now() };
    if (b.running === false && h.mode) { patch.mode = null; patch.last_seen = null; patch.signed_in = false; }
    if (typeof b.result === "string" && b.result) { patch.launch_result = t(b.result, 400); patch.launch_at = now(); }
    await rr(db, "helper").update(patch).eq("id", true);
    // Telegram hears about starts and stops a person asked for; Rico starting and stopping himself for an
    // invoice research in a chat is not news (she is watching it in the chat).
    if (patch.launch_result) {
      const { data: last } = await db.from("app_rr_events").select("actor").eq("kind", "command").order("at", { ascending: false }).limit(1).then((x: any) => x, () => ({ data: null }));
      if (last?.[0]?.actor !== "rico") { try { await launchNotify(db, String(patch.launch_result)); } catch (e) { console.error("launch notify", e); } }
    }
    if (b.take === false) return json({ command: null });
    // The command is taken once: only the request that clears it gets it.
    const command = await poll(waitFor(b.wait), async () => {
      const { data } = await rr(db, "helper").select("command").eq("id", true).maybeSingle();
      if (!data?.command) return null;
      const { data: took } = await rr(db, "helper").update({ command: null, command_by: null, launcher_seen: now() }).eq("id", true).eq("command", data.command).select("id");
      return took?.length ? String(data.command) : null;
    });
    if (!command && b.wait) await rr(db, "helper").update({ launcher_seen: now() }).eq("id", true);
    return json({ command });
  }
  if (M === "POST" && path === "helper/shot/wait") {
    const want = await poll(waitFor(b.wait), async () => {
      const { data } = await rr(db, "helper").select("shot_want,shot_chat").eq("id", true).maybeSingle();
      if (!data?.shot_want) return null;
      const { data: took } = await rr(db, "helper").update({ shot_want: null }).eq("id", true).eq("shot_want", data.shot_want).select("id");
      return took?.length ? { chat: data.shot_chat } : null;
    });
    return json(want ? { want: true, chat: want.chat } : { want: false });
  }
  if (M === "POST" && path === "helper/shot") {
    const chat = Number(b.chat);
    const bytes = typeof b.image === "string" && b.image.length < 4_200_000 ? Uint8Array.from(atob(b.image), (c) => c.charCodeAt(0)) : null;
    if (!Number.isSafeInteger(chat) || !bytes || !(bytes[0] === 0xff && bytes[1] === 0xd8)) return fail("invalid_photo");
    const p = `shots/${Date.now()}.jpg`;
    const { error: up } = await db.storage.from(BUCKET).upload(p, bytes, { contentType: "image/jpeg", upsert: false, cacheControl: PHOTO_CACHE });
    if (up) return fail("upload_failed", 503);
    const { data: s } = await db.storage.from(BUCKET).createSignedUrl(p, 3600);
    try { await shotNotify(db, chat, s?.signedUrl ?? "", t(b.caption, 300)); } catch (e) { console.error("shot notify", e); }
    return json({ ok: true });
  }
  // Rico just started: a receipt he was filling in when he stopped goes back in line (nothing was saved
  // yet); one he was saving is shown as a problem, because Ricotta Restaurant may already have it.
  if (M === "POST" && path === "helper/recover") {
    const { data: stuck, error } = await rr(db, "receipts").select("*").in("status", ["filling", "saving"]);
    if (error) throw error;
    for (const r of stuck ?? []) {
      const filling = r.status === "filling";
      // Save is pressed only after the server marked it (pressed_at): without that mark nothing was saved.
      const unpressed = !filling && !r.pressed_at;
      await rr(db, "receipts").update({
        status: filling ? "queued" : "problem", version: r.version + 1, updated_at: now(),
        problem: filling ? null : unpressed ? "Rico was restarted before saving this. Save was not pressed, so nothing was saved. Send it again." : "Rico was restarted while saving this. Check Invoices in Ricotta Restaurant before sending it again.",
        log: [...(r.log ?? []), logEntry(filling ? "Rico was restarted while filling this in. Trying again." : unpressed ? "Rico was restarted before pressing Save. Nothing was saved." : "Rico was restarted while saving this.")],
      }).eq("id", r.id).eq("version", r.version);
    }
    // Transfers the same way: one being filled in goes back in line; one being moved is a problem,
    // because Ricotta Restaurant may already have moved it.
    const { data: tstuck } = await db.from("app_rr_transfers").select("*").in("status", ["filling", "moving"]);
    for (const r of tstuck ?? []) {
      const filling = r.status === "filling";
      const unpressed = !filling && !r.pressed_at;
      await db.from("app_rr_transfers").update({
        status: filling ? "queued" : "problem", version: r.version + 1, updated_at: now(),
        problem: filling ? null : unpressed ? "Rico was restarted before moving this. Move it was not pressed, so nothing was moved. Send it again." : "Rico was restarted while moving this. Check Recent transfers in Ricotta Restaurant before sending it again.",
        log: [...(r.log ?? []), logEntry(filling ? "Rico was restarted while filling this in. Trying again." : unpressed ? "Rico was restarted before pressing Move it. Nothing was moved." : "Rico was restarted while moving this.")],
      }).eq("id", r.id).eq("version", r.version);
    }
    await rr(db, "helper").update({ busy_with: null }).eq("id", true);
    return json({ ok: true, recovered: (stuck ?? []).length + (tstuck ?? []).length });
  }
  if (M === "PUT" && path === "helper/catalog") {
    // The server reads the lists itself every 5 minutes (rr-reader.ts): while its read is fresh, Rico on
    // the Mac does not write them too (the two never take turns overwriting each other). Check now
    // (sync) always goes through.
    if (b.sync !== true && await readerFresh(db)) return json({ ok: true, skipped: true });
    const r = await saveCatalog(db, b);
    return r.error ? fail(r.error, r.error === "save_failed" ? 503 : 400) : json(r);
  }
  // Check now finished (or failed): {ok, error}. What changed was kept when the lists came in.
  if (M === "POST" && path === "helper/sync/done") {
    const h = await helperRow(db);
    if (h.sync_state !== "running") return json({ ok: true, late: true });
    const ok = b.ok === true;
    const result = { ok, error: ok ? null : t(b.error, 300) || "Rico could not read Ricotta Restaurant", changes: ok ? h.sync_result?.changes ?? null : null };
    await rr(db, "helper").update({ sync_state: null, sync_done_at: now(), sync_result: result }).eq("id", true).eq("sync_state", "running");
    return json({ ok: true });
  }
  if (M === "POST" && path === "helper/claim") {
    const mode = b.mode === "practice" ? "practice" : b.mode === "real" ? "real" : null;
    // Receipts first, then transfers; waits up to {wait} s for either.
    const got = await poll(waitFor(b.wait), async () => {
      // Check now comes first: it takes a few seconds, and the receipts are checked against the lists.
      // One small read says whether either was asked; only then is it taken (once).
      if (b.sync === true || b.prices === true) {
        const { data: asked } = await rr(db, "helper").select("sync_state,prices_state").eq("id", true).maybeSingle();
        if (b.sync === true && asked?.sync_state === "asked" && (await takeSync(db))) return { checkNow: true };
        if (b.prices === true && asked?.prices_state === "asked" && (await takePrices(db))) return { pricesNow: true };
      }
      // Invoice research Rico asked for in a chat (rico-research.ts): only for a Rico that knows it.
      if (b.research === true) { const job = await claimResearch(db); if (job) return { research: job }; }
      if (b.only === "research") return null;
      // A receipt or transfer this claim already took, whose answer never reached the Mac: he only asks
      // for work when he holds none, so the one marked as his, taken moments ago, is given to him again.
      const again = await lostClaim(db);
      if (again) return again;
      const { data, error } = await db.rpc("app_internal_rr_claim", { p_mode: mode });
      if (error) throw error;
      const r = (Array.isArray(data) ? data[0] : data) ?? null;
      if (r) return { receipt: view(r) };
      if (b.transfers !== true) return null;
      const tr = await claimTransfer(db, mode);
      return tr ? { transfer: tview(tr) } : null;
    });
    return json({ receipt: null, transfer: null, research: null, ...(got ?? {}), helper: helperView(await helperRow(db)) });
  }

  if (path.startsWith("helper/invoices/")) return (await pricesHelperRoute(db, M, path, b, json, fail)) ?? fail("not_found", 404);
  if (path.startsWith("helper/research/")) return (await researchHelperRoute(ctx, M, path, b)) ?? fail("not_found", 404);
  if (path.startsWith("helper/watch/")) return (await frameHelperRoute(ctx, M, path, b)) ?? fail("not_found", 404);
  if (path.startsWith("helper/transfers/")) return (await transferHelperRoute(ctx, M, path, b)) ?? fail("not_found", 404);
  if ((m = path.match(/^helper\/receipts\/([0-9a-f-]{36})\/wait$/)) && M === "POST") {
    const id = m[1];
    const r = await poll(waitFor(b.wait), async () => {
      const { data, error } = await rr(db, "receipts").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return !data || data.status !== "review" ? (data ?? { gone: true }) : null;
    });
    if (!r) { const { data } = await rr(db, "receipts").select("*").eq("id", id).maybeSingle(); return data ? json(view(data)) : fail("not_found", 404); }
    return (r as any).gone ? fail("not_found", 404) : json(view(r));
  }
  if ((m = path.match(/^helper\/receipts\/([0-9a-f-]{36})(?:\/(report|photo|paper))?$/))) {
    const id = m[1], action = m[2] ?? null;
    const { data: r, error } = await rr(db, "receipts").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!r) return fail("not_found", 404);
    if (M === "GET" && !action) return json(view(r));
    if (M === "GET" && action === "paper") {
      const image = await paperForHelper(db, id).catch(() => undefined);
      return image === undefined ? fail("paper_unavailable", 503) : json({ image });
    }
    if (M === "POST" && action === "photo") {
      const done = await uploadPhoto(db, BUCKET, PHOTO_CACHE, () => rr(db, "receipts"), id, PHOTO_KINDS, b);
      return "error" in done ? fail(done.error, done.status) : json(done);
    }
    if (M === "POST" && action === "report") {
      // The same report sent again (the answer to the first was lost): already written, answered again.
      const op = reportOp(b);
      if (op && r.last_op === op) return json(view(r));
      const log = [...(r.log ?? []), ...(Array.isArray(b.log) ? b.log : []).slice(0, 30).map((x: unknown) => logEntry(String(x)))].slice(-120);
      const to = typeof b.status === "string" ? b.status : null;
      const patch: Record<string, unknown> = { log, updated_at: now(), version: r.version + 1, ...(op ? { last_op: op } : {}) };
      // Rico says so just before pressing Save; if this isn't saved he doesn't press. Only once per send,
      // and only for a receipt a person approved.
      if (b.pressed === true) {
        if (!["approved", "saving"].includes(r.status) || !PEOPLE.includes(r.approved_by) || !r.approved_at) return fail("bad_status", 409);
        if (r.pressed_at) return fail("already_pressed", 409);
        patch.pressed_at = now();
      }
      if (to && to !== r.status) {
        if (!(HELPER_NEXT[r.status] ?? []).includes(to)) return fail("bad_status", 409);
        // The photo a person approves is always of this send.
        if (to === "review" && !freshPhoto(r)) return fail("fresh_photo_required", 409);
        if (to === "saved" && !r.pressed_at) return fail("bad_status", 409);
        patch.status = to;
        if (to === "problem") patch.problem = t(b.problem || "Rico stopped. See its notes.", 500);
        if (to === "saved") { patch.saved_at = now(); patch.finance = b.finance && typeof b.finance === "object" ? { tab: t(b.finance.tab, 80), month: t(b.finance.month, 7), no: Number.isSafeInteger(b.finance.no) ? b.finance.no : null, checked: b.finance.checked !== false } : null; }
      }
      if (["saved", "problem", "cancelled"].includes(String(patch.status ?? r.status))) await rr(db, "helper").update({ busy_with: null }).eq("id", true);
      const { data: u, error: e2 } = await rr(db, "receipts").update(patch).eq("id", id).eq("version", r.version).select("*").maybeSingle();
      if (e2 || !u) return fail("changed_elsewhere", 409);
      if (u.status !== r.status && ["review", "approved", "saved", "problem"].includes(u.status)) await tell(db, u, u.status);
      return json(view(u));
    }
  }
  return fail("not_found", 404);
}

/* Photos are kept 60 days, like the receipts; checked once a day when Rico checks in. */
async function cleanOldPhotos(db: any, h: any) {
  const today = new Date().toISOString().slice(0, 10);
  if (h.photos_cleaned === today) return;
  await rr(db, "helper").update({ photos_cleaned: today }).eq("id", true);
  await cleanOldPapers(db).catch(() => console.error("clean old papers failed"));
  const { data: folders } = await db.storage.from(BUCKET).list("", { limit: 1000 });
  // Only the folders' own ids are looked up (2026-12-16): a plain select("id") of every receipt and transfer
  // stops at the server's 1,000-row limit, so a photo folder of a newer receipt or transfer could be taken
  // for one whose row was gone and be deleted (the photos that never loaded). If a look-up fails, nothing is removed.
  const names = (folders ?? []).map((f: any) => f.name).filter((n: string) => /^[0-9a-f-]{36}$/.test(n));
  const keep = new Set<string>();
  for (let i = 0; i < names.length; i += 100) {
    const part = names.slice(i, i + 100);
    const [a, b] = await Promise.all([rr(db, "receipts").select("id").in("id", part), db.from("app_rr_transfers").select("id").in("id", part)]);
    if (a.error || b.error) return;
    for (const r of [...(a.data ?? []), ...(b.data ?? [])]) keep.add(r.id);
  }
  const gone = names.filter((n: string) => !keep.has(n));
  // Live screenshots were for that moment: gone after a day.
  const { data: shots } = await db.storage.from(BUCKET).list("shots", { limit: 1000 });
  const old = (shots ?? []).filter((f: any) => Number(f.name.split(".")[0]) < Date.now() - 86400_000).map((f: any) => `shots/${f.name}`);
  if (old.length) await db.storage.from(BUCKET).remove(old);
  for (const folder of gone.slice(0, 50)) {
    const { data: files } = await db.storage.from(BUCKET).list(folder, { limit: 100 });
    const paths = (files ?? []).map((f: any) => `${folder}/${f.name}`);
    if (paths.length) await db.storage.from(BUCKET).remove(paths);
  }
}
