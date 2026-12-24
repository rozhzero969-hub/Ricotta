import { readTransferPage, transferPagesRoute } from "./transfer-pages.ts";
import { appStep } from "./rico-app.ts";
import { messagesRoute } from "./messages.ts";
import { shiftRoute } from "./rico-shift-records.ts";
import { peopleRoute } from "./rico-people.ts";
import { phoneRoute } from "./phone-link.ts";
import { connectionsRoute, googleCallback } from "./connections.ts";
import { issueWatchTicket } from "../_shared/rico-watch.js";
import { cleanTimeZone, clientIp, placeOf } from "./geo.ts";
import { turnstileConfig, verifyTurnstile } from "../_shared/turnstile.ts";
import { monthStart, monthKey } from "../_shared/month.ts";
// Ricotta Orders API -- the only door between the browser and the database.
//
// The browser never talks to Postgres directly: every request carries an
// opaque session token (issued by POST /login after a bcrypt PIN check) and
// this function uses the service-role key server-side.
//
// There are two accounts, each with its own PIN:
//   rozha  full access
//   yunis  what Rozh gives him in Admin -> Access (ROLES below); every route checks it here
// Rozh's Admin screen changes either PIN (with her current PIN); there is no other way to change one.
//
// Routes (all JSON):
//   POST   login                      {pin}                     -> {token, account, name, expiresAt}
//   GET    health
//   --- session required ---
//   GET    bootstrap                                            -> everything the app needs to start (with views and roles)
//   POST   logout
//   PUT    me/pins                    {itemIds}                 items pinned to the top of this account's Order screen
//   PUT    suppliers/:id | items/:id | units/:id                upsert one record (+ its Record entry)
//   DELETE suppliers/:id | items/:id | units/:id                delete one record (+ its Record entry); items return {undoId}
//   POST   items/restore              {undoId}                  bring back an item deleted on this device in the last 10 minutes
//   PUT    supplier-order/:supplierId {itemIds}                 item order for one supplier
//   POST   orders                     {id, date, entries}       save a sent order
//   DELETE orders/:id                 {pin?} rozha: her own within 15 minutes, any with her PIN
//   GET    streak                                               the kitchen streak
//   POST   streak/recover                                       Rico brings a broken kitchen streak back
//   GET    rico-chats                                           one shared list of every account's Rico chats
//   DELETE rico-chats[/:id][?account=all]                       delete one chat, or all of them
//   PUT    rico-chats/:id/title {title}                          rename a chat (own; Rozh any)
//   PUT    rico-chats/:id/pin {pinned}                           pin a chat to the top (own; Rozh any)
//   POST   assistant/title {question, answer, lang}              a short topic name for a new chat
//   POST   assistant/image {url, exp, sig}                       a web photo Rico found, as {type, data} (signed links only)
//   POST   assistant/voice {audio}                               what was said, as {text, heard}: 16 kHz WAV, English or Arabic (voice.ts)
//   POST   assistant/icon {site}                                 a source website's small icon, as {type, data} (Google's icon service only)
//   GET    rico-routines | POST rico-routines {kind,text,time,days,supplierIds,runAt}   Rico's routines (runAt: a one-off reminder)
//   PUT    rico-routines/:id {enabled} or edited timing and text | DELETE rico-routines/:id                  switch one on or off, delete
//   GET    activity                                             the Record
//   GET    devices                    rozha: all, yunis: own row
//   POST   devices/me                 {seconds?}                heartbeat ("still here") and time spent in the app
//   POST   devices/me/ack             {commandId}               a remote command was carried out
//   POST   devices/command            {ids, type} (rozha)       remote log out / refresh
//   GET    signals?since=n&wait=s                               waits (up to 25 s) until something changes; kinds and counters only
//   PUT    admin/pin                  {account, currentPin, newPin} (rozha)  a new PIN for Rozh or Yunis
//   GET    whats-new/countdown        shared countdown for signed-in users
//   PUT    whats-new/countdown        {action, expectedVersion, endsAt?} (rozha)
//   GET    admin/diagnostics          (rozha)                   Health Check: database, scheduled jobs and counts (summaries only)
//   GET    admin/security             (rozha)                   wrong PINs, the sign-in lock, new phones, the security log
//   POST   admin/security/unlock      (rozha)                   wrong tries in the window stop counting
//   GET    admin/problems             (rozha)                   problem reports from every phone
//   GET    admin/overview             (rozha)                   real orders, receipts and transfers by Baghdad day (read only)
//   POST   admin/problems/resolve     {ids} (rozha)             mark problems fixed
//   DELETE admin/problems             (rozha)                   remove the fixed ones
//   GET    admin/usage                (rozha)                   time spent in the app per person and phone
//   GET    admin/rico                 (rozha)                   Rico's usage this month and the tokens it used
//   GET    admin/ai                   (rozha)                   each AI: connected, last state, replies, tokens
//   GET    rico/orders                (rozha)                   orders Rico sent by himself (TEST, to her own WhatsApp)
//   PUT    admin/roles                {account, roles} (rozha)  what Yunis may open and do
//   POST   problems                   {reports}                 errors this phone ran into (and Report a Problem)
//   GET    reports/catalog            (exports)                 this month's orders per item and supplier, for Excel and PDF
//   PUT    push/subscription          {endpoint,p256dh,auth,lang}
//   DELETE push/subscription          {endpoint}
//   PUT    push/lang                  {endpoint, lang}
//   POST   push/send                  {type, ...}               forwarded to send-push
//   POST   assistant/chat             {messages, lang, image?, ...} Rico's reply, streamed (see assistant.ts); image: one JPEG (base64) with the latest message
//   GET    assistant/suggestion                                 today's "Rico suggests" card (no AI call)
//   GET    assistant/inbox                                      messages Rico sent first
//   POST   assistant/inbox/read                                 mark them read
//   GET    months                                               the archive: one summary per finished month
//   GET    draft | PUT draft          {changes}                 this account's unsent order, shared between its devices
//   order-levels[/...]: warn below, always keep, busy days, smallest orders (order-levels.ts); GET price-watch (receipts)
//   PUT    items/aliases              {entries}                 Rico's search-name changes, applied together
//   GET    auth/security              (public)                  whether sign-in needs the bot check, and its site key
//   receipts, receipts/:id[/send|approve|cancel|photos], receipts-settings, and helper/* for Rico on
//   the Mac: see receipts.ts; receipts-settings/telegram and telegram/webhook for the bot: telegram.ts
//   POST   rico/check-now             (receipts or transfers)   Rico reads Ricotta Restaurant's lists now
//   screen-notes[/:id], order-requests[/:id]: notes on people's screens and order requests between people (rico-people.ts)
//   phone, phone/code, phone/verify: this person's linked phone number (phone-link.ts)
//   connections[/:id[/send|/test]], google/start, google/callback: Rozh's other apps and websites (connections.ts)
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { adminAi, chatTitle, handleChat, orderSuggestion, whatsappReady } from "./assistant.ts";
import { speechToText } from "./voice.ts";
import { imageProxy, siteIcon } from "./rico-web.ts";
import { sameWords, saveMemory, saveRoutine, toRoutine } from "./rico-memory.ts";
import { reminderWords } from "./routine-words.ts";
import { cleanRoutine } from "../_shared/routines.ts";
import { sendOrderReview, whatsAppReviewReady, type ReviewOrderLine } from "../_shared/whatsapp-review.ts";
import { recipesRoute } from "./recipes.ts";
import { mainMoves, MINIBAR_MAX, minibarStock, saveMinibar } from "./minibar.ts";
import { askSync, helperAllowed, helperRoute, receiptsRoute } from "./receipts.ts";
import { catalogResult } from "./catalog.ts";
import { stockView, transfersRoute } from "./transfers.ts";
import { kitchenLogRoute } from "./kitchen-log.ts";
import { orderItemExtras, orderLevelsRoute, preparedFor } from "./order-levels.ts";
import { priceWatch } from "./price-watch.ts";
import { autoCheckNames, checkStockNames, stockNames } from "./stock-names.ts";
import { checkLowStock, relinkedLowStock } from "./low-stock.ts";
import { rrReaderRoute } from "./rr-reader-route.ts";
import { researchRoute } from "./rico-research.ts";
import { remoteWatch } from "./rico-frames.ts";
import { dailySummary, telegramLink, telegramStatus, telegramWebhook, telegramWebhookAllowed } from "./telegram.ts";
import { BodyTooLarge, InvalidBody, isPushEndpoint, readJsonBody, securityHeaders, acceptsJson } from "../_shared/security.ts";
import "../_shared/overview.js";
import "../_shared/search.js";
import "../_shared/transfers.js";
import "../_shared/stock-link.js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const db = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";

const LOGIN_WINDOW_MS = 10 * 60_000;
const MAX_FAILED_LOGINS = 8;              // per network address, per window (spoofable -- see MAX_GLOBAL_FAILED_LOGINS)
const MAX_GLOBAL_FAILED_LOGINS = 40;      // per window, across ALL claimed IPs -- not spoofable via headers
const SEEN_WRITE_EVERY_MS = 5 * 60_000;   // throttle session last_seen_at writes
const SESSION_IDLE_MS = 30 * 86400_000;    // a sign-in ends after 30 days without use
const PAGE = 1000;                        // PostgREST returns at most 1000 rows per request
const RECORD_TYPES = ["supplier", "item", "unit", "recipe", "ingredient"];   // recipe, ingredient: Ahmad's Recipes (recipes.ts)
const RECORD_ACTIONS = ["add", "edit", "delete"];
const LANGS = ["en", "ku", "ar"];
/* What Rozh can give Yunis in Admin -> Access. Screens: history, manage (Items, Suppliers, Units),
   record, assistant (Rico). Features: catalog (add, change and delete items, suppliers and
   units; needs manage), send (send orders to suppliers), exports (Excel and PDF files), notify (send a
   notification to every phone through Rico), receipts (Receipts, entered in Ricotta Restaurant by Rico),
   waste (record waste and staff meals; nobody has it until Rozh gives it).
   Rozh always has all. */
const ROLES = ["order", "recipes", "history", "manage", "catalog", "record", "assistant", "send", "exports", "notify", "receipts", "transfers", "waste"];
const DEFAULT_ROLES = ROLES.filter((r) => r !== "waste" && r !== "receipts" && r !== "transfers" && r !== "recipes" && r !== "order");   // Receipts and Transfers only when Rozh gives them
const rolesOf = (account: string, saved: unknown) => account === "rozha" ? [...ROLES]
  : Array.isArray(saved) ? ROLES.filter((r) => saved.includes(r)) : account === "ahmad" ? [] : [...DEFAULT_ROLES];
// Account settings the app may save (Settings), and the ones with a list of choices.
const SETTING_KEYS = new Set(["ckOne", "ricoInlineWindow", "swipe", "showLastQty", "compactRows", "soundQty", "soundSent", "soundRico", "soundError", "soundMilestone", "soundUndo", "soundNotify", "soundChat", "soundWork", "motionBg", "topStreak", "topFx", "topRico", "ricoSheet", "simpleView", "tables", "kitchenMode", "milestones", "ricoAutoStart", "tfAuto", "tourExpenses", "tourRecipes", "tourRecipes2", "recipeAlerts"]);
const SETTING_CHOICES: Record<string, string[]> = { darkMode: ["auto", "on", "off"], ricoStyle: ["normal", "short", "warm"], notesMode: ["show", "quiet", "off"] };
// Rozh may undo an order she sent this long without typing her PIN.
const UNDO_MS = 15 * 60_000;
// Allowed browser origin for this app. Set ALLOWED_ORIGIN if the production
// site ever moves to another origin.
const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") || "https://rozhzero969-hub.github.io";

const botConfig=turnstileConfig(key=>Deno.env.get(key),ALLOWED_ORIGIN);

const cors = {
  ...securityHeaders,
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-device-id, x-device-label, x-app-version, x-session-token",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  // Let browsers reuse the pre-flight answer for a day instead of sending an
  // extra OPTIONS request before every single call.
  "Access-Control-Max-Age": "86400",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
});
const ok = () => json({ ok: true });
const fail = (error: string, status = 400) => json({ error }, status);

const app = (table: string) => db.from(`app_${table}`);
const text = (v: unknown, max = 160) => String(v ?? "").trim().slice(0, max);
/* A Baghdad calendar day as YYYY-MM-DD, and whole days between two of them. */
const baghdadDay = (d: Date | string = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
const addDays = (a: string, n: number) => new Date(Date.parse(`${a}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400_000);
/* What the device says it is ("iPhone 16/17 Pro Max|App"), for Admin's device list. */
const deviceLabel = (req: Request) => text(req.headers.get("x-device-label"), 80).replace(/[^\x20-\x7E]/g, "") || null;
/* Which version of the app the device runs (APP_VERSION in config.js), for Admin's device list. */
const appVersion = (req: Request) => { const v = text(req.headers.get("x-app-version"), 40); return /^[A-Za-z0-9._-]{1,40}$/.test(v) ? v : null; };
const nowIso = () => new Date().toISOString();
const langOf = (v: unknown) => (LANGS.includes(String(v)) ? String(v) : "en");
const randomToken = () => crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
const hash = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
};
/* Request bodies are small JSON everywhere except a voice clip for Rico.
   Anything larger than the route allows is refused before it is parsed, so a
   huge upload can't tie up the function. */
const MAX_BODY_BYTES = 256 * 1024;
const readBody = (req: Request, max = MAX_BODY_BYTES) => readJsonBody(req, max);
/* A supplier reminder is stored as JSON; only these fields in these shapes
   are kept, so a client can't park arbitrary data in the database. */
function cleanReminder(r: any) {
  if (!r || typeof r !== "object") return null;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(r.time ?? "")) ? String(r.time) : null;
  const days = Array.isArray(r.days) ? [...new Set(r.days.map(Number).filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
  const updatedAt = r.updatedAt && !isNaN(Date.parse(r.updatedAt)) ? new Date(r.updatedAt).toISOString() : null;
  if (!time) return r.enabled ? null : (updatedAt ? { enabled: false, updatedAt } : null);
  return { enabled: !!r.enabled, time, days, ...(updatedAt ? { updatedAt } : {}) };
}
/* Rejects the most obviously guessable 6-digit PINs: all one digit
   (111111...) or a straight run (123456, 654321, ...). */
function isWeakPin(pin: string): boolean {
  if (!/^\d{6}$/.test(pin)) return true;
  if (new Set(pin).size === 1) return true;
  const digits = [...pin].map(Number);
  const up = digits.every((d, i) => i === 0 || d === digits[i - 1] + 1);
  const down = digits.every((d, i) => i === 0 || d === digits[i - 1] - 1);
  return up || down;
}

type Account = "rozha" | "yunis" | "ahmad";
type Session = { id: string; account: Account; deviceId: string | null; roles: string[] };
const isRozha = (s: Session) => s.account === "rozha";
const can = (s: Session, role: string) => isRozha(s) || (role === "recipes" && s.account === "ahmad") || (role === "order" && s.account === "yunis") || (s.roles.includes(role) && (role !== "catalog" || s.roles.includes("manage")));
/* The screens an account may open, in the app's order. Settings is on every device. */
function viewsFor(s: Session) {
  return [...(can(s, "order") ? ["order"] : []), ...(can(s, "recipes") ? ["recipes"] : []), ...(can(s, "assistant") ? ["assistant"] : []), ...(can(s, "history") ? ["history"] : []),
    ...(can(s, "manage") ? ["manage", "suppliers", "itemsAdmin", "units"] : []), ...(can(s, "manage") || can(s, "order") ? ["levels"] : []),
    ...(can(s, "receipts") ? ["receipts"] : []), ...(can(s, "transfers") ? ["transfers"] : []), ...(can(s, "transfers") || can(s, "receipts") ? ["stock"] : []), ...(can(s, "waste") ? ["waste", "meals"] : []), ...(can(s, "record") ? ["record"] : []), ...(isRozha(s) ? ["admin"] : []), "settings"];
}

/* null: no valid session (401, the phone signs in again). "unavailable": the check itself could not run
   (a database hiccup): 503, and the phone keeps its session. Either way nothing is allowed. */
async function authenticate(req: Request): Promise<Session | null | "unavailable"> {
  const raw = req.headers.get("x-session-token") || req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!raw || raw.length > 256) return null;
  const { data, error: lookupError } = await app("sessions")
    .select("id,account,device_id,expires_at,revoked_at,last_seen_at,app_accounts(roles)")
    .eq("token_hash", await hash(raw)).maybeSingle();
  if (lookupError) return "unavailable";
  if (!data || data.revoked_at) return null;
  const expiresAt = Date.parse(data.expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;
  if (!["rozha", "yunis", "ahmad"].includes(data.account)) return null;
  if(data.device_id){
    const {data:device,error}=await app("devices").select("account").eq("id",data.device_id).maybeSingle();
    if(error)return "unavailable";
    if(device?.account!==data.account)return null;
  }
  const checkedAt = Date.now();
  if (expiresAt <= checkedAt) return null;
  if (checkedAt - Date.parse(data.last_seen_at) > SEEN_WRITE_EVERY_MS) {
    // Renew only after confirming ownership, and only while the session is still live.
    const seenAt = new Date(checkedAt).toISOString();
    const { data: renewed, error } = await app("sessions").update({
      last_seen_at: seenAt, expires_at: new Date(checkedAt + SESSION_IDLE_MS).toISOString(),
    }).eq("id", data.id).is("revoked_at", null).gt("expires_at", seenAt).select("id").maybeSingle();
    if (error) return "unavailable";
    if (!renewed) return null;
  }
  return { id: data.id, account: data.account, deviceId: data.device_id, roles: rolesOf(data.account, (data as any).app_accounts?.roles) };
}
const accountName = (a: string) => (a === "rozha" ? "Rozh" : a === "yunis" ? "Yunis" : a === "ahmad" ? "Ahmad" : a);
/* Each name in the script of each language, for Rico's messages. */
const LOCAL_NAMES: Record<string, { en: string; ku: string; ar: string }> = {
  ahmad: { en: "Ahmad", ku: "ئەحمەد", ar: "أحمد" },
  rozha: { en: "Rozh", ku: "ڕۆژ", ar: "روژ" },
  yunis: { en: "Yunis", ku: "یونس", ar: "يونس" },
};

/* ---------- Shapes the browser uses ---------- */
// What is bought from a supplier: food, expenses (tea, paper cups, tissues...) or both. An item is food or an expense.
const SUPPLIER_BUYS = ["food", "expenses", "both"];
const toSupplier = (s: any) => ({ id: s.id, name: s.name, phone: s.phone, reminder: s.reminder, buys: SUPPLIER_BUYS.includes(s.buys) ? s.buys : "food" });
const toItem = (i: any) => ({ id: i.id, name: i.name, kind: i.kind === "expense" ? "expense" : "food", unit: i.unit_id, supplierId: i.supplier_id, sortOrder: i.sort_order, note: i.note ?? "", aliases: i.aliases ?? [], available: i.available !== false,
  // The linked stock items, first one first (stockItem is the first, for everything that reads one link).
  ...((links: string[]) => ({ stockItem: links[0] ?? null, stockItems: links }))((globalThis as any).RicottaStockLink.linksOf(i)),
  createdAt: i.created_at ?? null, lastOrderedAt: i.last_ordered_at ?? null });
/* The kitchen streak as the app shows it. lit: today already has an order; alive: yesterday or today
   had one; recoverable: how many days Rico can bring back after it broke. */
function streakView(r: any) {
  const today = baghdadDay();
  const count = Number(r?.count ?? 0), last = r?.last_day ? String(r.last_day) : null;
  const gap = last ? dayDiff(today, last) : 99;
  const alive = count > 0 && gap <= 1;
  const lostDay = r?.lost_day ? String(r.lost_day) : null;
  const recoverable = !alive && count > 0 && gap <= 8 ? count
    : Number(r?.lost_count ?? 0) > 0 && lostDay && dayDiff(today, lostDay) <= 7 ? Number(r.lost_count) : 0;
  // The run before this one, for the last days on the streak's page, and until when it can come back.
  const lost = lostDay && Number(r?.lost_count ?? 0) > 0 ? { count: Number(r.lost_count), day: lostDay } : null;
  const until = !recoverable ? null : !alive && count > 0 && gap <= 8 ? addDays(last!, 8) : addDays(lostDay!, 7);
  return { count: alive ? count : 0, best: Number(r?.best ?? 0), lit: alive && gap === 0, alive, recoverable, lastDay: last, lost, until };
}
async function readStreak() {
  const { data, error } = await app("streak").select("count,best,last_day,lost_count,lost_day").eq("id", true).maybeSingle();
  if (error) throw error;
  return streakView(data);
}

const toDevice = (d: any) => ({
  id: d.id, account: d.account ?? null, label: d.label ?? null, loggedIn: d.logged_in,
  lastLogin: d.last_login, lastSeen: d.last_seen, command: d.command, handledCommand: d.handled_command,
  appVersion: d.app_version ?? null, push: !!d.push, sessionEnds: d.session_ends ?? null,
  signin: d.signin_at_place ? { ip: d.signin_ip ?? null, city: d.signin_city ?? null, region: d.signin_region ?? null, country: d.signin_country ?? null,
    org: d.signin_org ?? null, ipTz: d.signin_ip_tz ?? null, deviceTz: d.signin_device_tz ?? null, vpn: d.signin_vpn ?? null, vpnReason: d.signin_vpn_reason ?? null, at: d.signin_at_place } : null,
});
const toActivity = (a: any) => ({
  ...(a.payload ?? {}), id: a.id, ts: a.occurred_at, actor: a.actor,
  action: a.action, type: a.entity_type, name: a.entity_name,
});
// Rico has no moods any more: older rows still hold one, so every message reads as the neutral face.
const toInbox = (m: any) => ({ id: m.id, kind: m.kind, mood: "calm", en: m.body_en, ku: m.body_ku, ar: m.body_ar, at: m.created_at, read: !!m.read_at,
  ...(m.kind === "routine_order" && m.payload ? { order: m.payload } : {}),
  ...(m.kind === "routine_ask" && typeof m.payload?.question === "string" ? { question: m.payload.question } : {}),
  ...(m.kind === "person" && ["rozha", "yunis", "ahmad"].includes(m.payload?.from) ? { from: m.payload.from } : {}) });
/* Reads every row of a query, 1000 at a time (a single request silently stops
   at 1000 rows, which used to cut long order histories short). */
async function readAll(build: () => any): Promise<any[]> {
  const rows: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}
function groupHistory(orders: any[], lines: any[], includeItems = true) {
  const byOrder = new Map<string, any[]>();
  for (const l of lines) (byOrder.get(l.order_id) ?? byOrder.set(l.order_id, []).get(l.order_id)!).push(l);
  return orders.map((o) => {
    const entries: any[] = [];
    for (const l of byOrder.get(o.id) ?? []) {
      const supplierId = l.supplier_id ?? null, supplierName = l.supplier_name ?? null;
      // Deleted suppliers all have a null id. Their saved names still keep
      // separate supplier sections in History instead of merging their lines.
      let e = entries.find((x) => x.supplierId === supplierId && (supplierId !== null || x.supplierName === supplierName));
      if (!e) { e = { supplierId, supplierName, items: [] }; entries.push(e); }
      if (includeItems) e.items.push({ itemId: l.item_id, name: l.item_name, unit: l.unit_id, qty: Number(l.qty) });
    }
    return { id: o.id, date: o.sent_at ?? o.created_at, by: o.sent_by ?? null, entries };
  });
}

async function listDevices(s: Session) {
  let q = app("devices").select("id,account,label,logged_in,last_login,last_seen,command,handled_command,app_version,signin_ip,signin_city,signin_region,signin_country,signin_org,signin_ip_tz,signin_device_tz,signin_vpn,signin_vpn_reason,signin_at_place");
  if (!isRozha(s)) q = q.eq("id", s.deviceId ?? "").eq("account",s.account);
  const { data, error } = await q;
  if (error) throw error;
  // "Signed in" means a session that still works now, not just the last thing the phone reported.
  const ids = (data ?? []).map((d: any) => d.id);
  const { data: live, error: liveError } = ids.length ? await app("sessions").select("device_id,expires_at")
    .in("device_id", ids).is("revoked_at", null).gt("expires_at", nowIso()) : { data: [], error: null };
  if (liveError) throw liveError;
  // When each device's sign-in ends: its latest working session (used devices keep moving it forward).
  const ends = new Map<string, string>();
  for (const r of (live ?? []) as any[]) if (!ends.has(r.device_id) || Date.parse(r.expires_at) > Date.parse(ends.get(r.device_id)!)) ends.set(r.device_id, r.expires_at);
  const signedIn = new Set(ends.keys());
  const { data: subs, error: subsError } = ids.length ? await app("push_subscriptions").select("device_id").in("device_id", ids) : { data: [], error: null };
  if (subsError) throw subsError;
  const notified = new Set((subs ?? []).map((r: any) => r.device_id));
  return (data ?? []).map((d: any) => toDevice({ ...d, logged_in: !!d.logged_in && signedIn.has(d.id), push: notified.has(d.id), session_ends: ends.get(d.id) ?? null }));
}
async function listActivity() {
  const rows = await readAll(() => app("audit_events")
    .select("id,occurred_at,actor,device_id,action,entity_type,entity_name,payload")
    .in("action",RECORD_ACTIONS).in("entity_type",RECORD_TYPES)
    .order("occurred_at",{ascending:false}).order("id"));
  return rows.map(toActivity);
}
async function listInbox(s: Session) {
  const { data, error } = await app("rico_inbox").select("id,kind,mood,body_en,body_ku,body_ar,payload,created_at,read_at")
    .eq("account", s.account).order("created_at", { ascending: false }).limit(20);
  if (error) throw error;
  return (data ?? []).reverse().map(toInbox);
}
/* Everyone's name and photo revision, without downloading JPEGs. Removing a photo also
   advances its revision so that cached copies are invalidated on the other devices. */
async function readPeople(): Promise<Record<string, { name: string | null; photoV: number; bio: string | null; role: string | null }>> {
  const { data, error } = await app("accounts").select("id,display_name,photo_v,bio,role_label").in("id", ["rozha", "yunis", "ahmad"]);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r: any) => [r.id, { name: r.display_name ?? null, photoV: r.photo_v ?? 0, bio: r.bio ?? null, role: r.role_label ?? null }]));
}
async function readAccount(id: string) {
  const { data, error } = await app("accounts").select("id,name,pins,settings").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? { account: data.id, name: data.name, pins: Array.isArray(data.pins) ? data.pins : [], settings: data.settings ?? {} } : null;
}
async function orderLinesFor(orderRows: any[], includeItems = true): Promise<any[]> {
  // Lines are read in small batches of orders: a long id list in one request
  // can exceed the URL length limit, and each batch is paged past 1000 rows.
  const lines: any[] = [];
  const columns = includeItems ? "order_id,supplier_id,supplier_name,item_id,item_name,unit_id,qty" : "order_id,supplier_id,supplier_name";
  for (let i = 0; i < orderRows.length; i += 60) {
    const ids = orderRows.slice(i, i + 60).map((o) => o.id);
    lines.push(...await readAll(() => app("order_lines")
      .select(columns).in("order_id", ids).order("id")));
  }
  return lines;
}

/* Ricotta Restaurant's stock as Rico last read it (app_rr_catalog), or null when not read yet. */
async function readStockCatalog() {
  const { data, error } = await catalogResult(db);
  if (error) throw error;
  return data ? { titems: (data.data?.titems ?? []) as any[], history: data.data?.history ?? null, at: data.updated_at ?? null } : null;
}
/* Who delivered each stock item, from saved receipts (practice runs never count): {stock name: [supplier
   as written on the receipt, most often first]}, at most 4 each. Helps suggest the right stock item
   for an ordering item from that supplier. */
async function stockSuppliers() {
  const { data, error } = await db.from("app_rr_receipts").select("supplier,lines,mode").eq("status", "saved")
    .order("created_at", { ascending: false }).limit(1000);
  if (error) return new Map<string, string[]>();
  const seen = new Map<string, Map<string, number>>();
  for (const r of data ?? []) {
    if (!r || r.mode === "practice" || typeof r.supplier !== "string" || !r.supplier.trim()) continue;
    for (const l of Array.isArray(r.lines) ? r.lines : []) {
      if (!l || typeof l.item !== "string") continue;
      const m = seen.get(l.item) ?? new Map<string, number>();
      m.set(r.supplier, (m.get(r.supplier) ?? 0) + 1);
      seen.set(l.item, m);
    }
  }
  return new Map([...seen].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n]) => n)]));
}
/* Linked items get how much is in Main Storage (only theirs: no other stock goes to the phone, so
   people without Receipts or Transfers see just this). A link whose stock item is gone says so. */
/* With each amount comes its level for the colour on the Order screen (empty, low, ok), worked out here
   from moved transfers so phones without Receipts or Transfers need nothing more. */
// The moved transfers out of Main Storage in the last USE_DAYS days: mainMoves (minibar.ts), kept while unchanged.
const stockMoves = async () => { try { return await mainMoves(db); } catch { return null; } };
async function stockUsage(titems: any[], moves?: any[] | null) {
  const L = (globalThis as any).RicottaStockLink;
  const rows = moves === undefined ? await stockMoves() : moves;
  return rows ? L.usage(rows, titems, L.MAIN) : new Map();   // no usage: just in stock or empty
}
/* count: the amount in the stock item's counting format, which a low stock level is counted in. */
const stockOf = (t: any, used: Map<string, any>, at: string | null) => {
  const L = (globalThis as any).RicottaStockLink;
  return { ...L.amount(t), level: L.level(t, used).level, count: L.counted(t), at };
};
/* The stock of an item's links: one link as before; several added together (stock-link.js combine()),
   with each part and the names of any linked stock item that is no longer in Ricotta Restaurant. */
function stockFor(names: string[], byName: Map<string, any>, used: Map<string, any>, at: string | null) {
  const L = (globalThis as any).RicottaStockLink;
  const found = names.map((n) => byName.get(n)).filter(Boolean), gone = names.filter((n) => !byName.has(n));
  if (!found.length) return { missing: true, at };
  if (names.length === 1) return stockOf(found[0], used, at);
  return { ...L.combine(found, used), at, ...(gone.length ? { gone } : {}) };
}
/* Each item's low stock level (Manage), {id: level}. Read on its own, so the items still load before the
   low stock migration (20261115120000) has been run. */
async function lowLevels(): Promise<Map<string, number>> {
  try {
    const { data, error } = await app("items").select("id,low_alert").not("low_alert", "is", null).limit(5000);
    if (error) return new Map();
    return new Map((data ?? []).map((r: any) => [r.id, Number(r.low_alert)]));
  } catch { return new Map(); }
}
async function withStock(items: any[]) {
  if (!items.some((i) => i.stockItem)) return items;
  // The catalog, the moves and the low stock levels are read at the same time.
  const [cat, moves, lows] = await Promise.all([readStockCatalog().catch(() => null), stockMoves().catch(() => null), lowLevels()]);
  for (const i of items) if (lows.has(i.id)) i.lowAlert = lows.get(i.id);
  if (!cat) return items;
  const byName = new Map(cat.titems.map((t: any) => [t.name, t]));
  const used = await stockUsage(cat.titems, moves).catch(() => new Map());
  // Its order level, and the formats it may be ordered in when there is more than one.
  const { data: unitRows } = await app("units").select("id,en,ku,ar").limit(2000);
  const extra = await orderItemExtras(db, items, byName, unitRows ?? []).catch(() => () => ({}));
  return items.map((i) => ({ ...i, ...(i.stockItem && i.kind !== "expense" ? extra(i) : {}), ...(i.stockItem ? { stock: stockFor(i.stockItems?.length ? i.stockItems : [i.stockItem], byName, used, cat.at) } : {}) }));
}
async function bootstrap(s: Session) {
  const catalogAccess=can(s,"order") || can(s,"manage");
  const historyAccess = can(s, "history");
  const [me, suppliers, items, units, orders, devices, activity, inbox, streak, months, draft, wipe, people] = await Promise.all([
    readAccount(s.account),
    catalogAccess ? readAll(() => app("suppliers").select("id,name,phone,reminder,buys").order("name").order("id")) : Promise.resolve([]),
    catalogAccess ? readAll(() => app("items").select("id,name,unit_id,supplier_id,sort_order,note,aliases,available,created_at,last_ordered_at,stock_item,stock_items,kind").order("name").order("id")) : Promise.resolve([]),
    catalogAccess ? readAll(() => app("units").select("id,en,ku,ar").order("id")) : Promise.resolve([]),
    (can(s,"order") || historyAccess) ? readAll(() => app("orders").select("id,created_at,sent_at,sent_by").eq("status", "sent").order("sent_at").order("id")) : Promise.resolve([]),
    listDevices(s),
    can(s, "record") ? listActivity() : Promise.resolve([]),
    can(s, "assistant") ? listInbox(s) : Promise.resolve([]),
    (can(s,"order") || historyAccess) ? readStreak() : Promise.resolve(null),
    // Every archived month (one small row each), so "All time" in the report never leaves older ones out.
    historyAccess ? listMonths(240) : Promise.resolve([]),
    can(s,"order") ? readDraft(s.account) : Promise.resolve(null),
    app("wipe").select("next_wipe").eq("id", true).maybeSingle(),
    readPeople().catch(() => ({})),
  ]);
  if (wipe.error) throw wipe.error;
  // Without History, the phone gets only today's orders and which suppliers they went to (the Order
  // screen marks those suppliers sent): no items, amounts or earlier days. Same rule as Rico's.
  const today = baghdadDay();
  const orderRows = historyAccess ? orders : orders.filter((o: any) => baghdadDay(o.sent_at ?? o.created_at) === today);
  const lines = await orderLinesFor(orderRows, historyAccess);
  const history = groupHistory(orderRows, lines, historyAccess);
  return {
    account: s.account, name: me?.name ?? accountName(s.account),
    views: viewsFor(s), roles: s.roles,
    pins: me?.pins ?? [], streak,
    suppliers: suppliers.map(toSupplier),
    items: await withStock(items.map(toItem)),
    units,
    history,
    historyMonth: monthKey(),
    settings: me?.settings ?? {}, devices, activity, inbox, months, draft, nextWipe: wipe.data?.next_wipe ?? null, people,
    // This server saves what each supplier sells (food, expenses or both) and each item's kind.
    expenses: true,
  };
}
async function readDraft(account: Account) {
  const { data, error } = await app("order_drafts").select("*").eq("account", account).maybeSingle();
  if (error) throw error;
  // units: the format of a line when it is not the item's own unit.
  return { cart: data?.cart ?? {}, units: data?.units ?? {}, revision: data?.revision ?? 0, conflicts: [] };
}
// Only explicit owner commands in the first-party composer use this route. Never entered from
// the model, an old chat, or an inbox question. Validate the exact synchronized cart before sending.
async function reviewDraftOrder(s: Session, b: any) {
  if (!isRozha(s) || !can(s, "assistant") || !can(s, "send")) return fail("forbidden", 403);
  if (!whatsAppReviewReady()) return fail("review_not_enabled", 404);
  if (!b || Object.keys(b).some((k) => !["cart", "revision", "language"].includes(k)) ||
      !Number.isSafeInteger(b.revision) || b.revision < 0 || !b.cart || typeof b.cart !== "object" || Array.isArray(b.cart)) {
    return fail("invalid_order", 422);
  }
  const cart: Record<string, unknown> = b.cart;
  const ids = Object.keys(cart);
  if (!ids.length || ids.length > 100 || ids.some((id) => !id || id.length > 120 ||
      typeof cart[id] !== "number" || !validQuantity(cart[id] as number))) return fail("invalid_order", 422);
  const matches = (d: Awaited<ReturnType<typeof readDraft>>) => d.revision === b.revision &&
    Object.keys(d.cart).length === ids.length && ids.every((id) => Object.hasOwn(d.cart, id) && d.cart[id] === cart[id]);
  const draft = await readDraft(s.account);
  if (!matches(draft)) return fail("draft_changed", 409);
  const { data: found, error: itemError } = await app("items").select("id,name,supplier_id,unit_id,available,kind,note").in("id", ids);
  if (itemError) return fail("catalog_unavailable", 503);
  if (!found || found.length !== ids.length) return fail("invalid_catalog", 422);
  // Expense items (kind "expense") are never sent to a supplier: left out of the review copy.
  const items = found.filter((i: any) => i.kind !== "expense").map((i: any) => ({ ...i, unit_id: draft.units[i.id] ?? i.unit_id }));
  if (!items.length) return fail("nothing_to_review", 422);
  if (items.some((i: any) => !i.supplier_id || !i.unit_id || i.available === false)) return fail("invalid_catalog", 422);
  const suppliers = [...new Set(items.map((i: any) => i.supplier_id))];
  if (suppliers.length > 5) return fail("invalid_order", 422);
  const units = [...new Set(items.map((i: any) => i.unit_id))];
  const [a, u] = await Promise.all([
    app("suppliers").select("id,name").in("id", suppliers),
    app("units").select("id,en,ku,ar").in("id", units),
  ]);
  if (a.error || u.error) return fail("catalog_unavailable", 503);
  if (a.data.length !== suppliers.length || u.data.length !== units.length) return fail("invalid_catalog", 422);
  const language = b.language === "ku" || b.language === "ar" ? b.language : "en";
  const unitLabel = new Map<string, string>(u.data.map((x: any) => [x.id, String(x[language] || x.en || "")]));
  const groups = a.data.map((supplier: any) => ({ supplier, lines: items.filter((i: any) => i.supplier_id === supplier.id)
    .map((i: any): ReviewOrderLine => ({itemId:i.id, name:i.name, unit:unitLabel.get(i.unit_id) ?? "", qty:cart[i.id] as number, note:typeof i.note === "string" ? i.note : undefined})) }));
  if (groups.some(({ supplier, lines }: any) => !supplier.name?.trim() || lines.some((l: ReviewOrderLine) => !l.name?.trim() || !l.unit))) {
    return fail("invalid_catalog", 422);
  }
  // Re-read after the catalog lookup; do not clear the cart or mark anything as a supplier order.
  if (!matches(await readDraft(s.account))) return fail("draft_changed", 409);
  const results = [];
  for (const { supplier, lines } of groups) {
    if (!matches(await readDraft(s.account))) {
      results.push({ supplier: supplier.name, status: "failed", error: "draft_changed" });
      continue;
    }
    results.push(await sendOrderReview({ db, supplierId:supplier.id, supplierName:supplier.name, lines, key:`manual:${b.revision}`, language }));
  }
  return json({ results });
}

/* The archive: one summary per finished month, newest first. */
async function listMonths(limit = 240) {
  const { data, error } = await app("month_summaries").select("month,data").order("month", { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []).map((m: any) => ({ month: m.month, ...m.data }));
}

/* ---------- Sign-in, and wrong-guess limits ----------
   Two independent locks. The per-IP one is cheap and useful, but every one of
   those headers is client-suppliable when there is no trusted proxy in front
   of this function, so a spoofed value could claim a fresh IP on every
   request and never trip it. The second lock does not depend on any claimed
   identity at all -- it counts every failed attempt in the window, from
   anywhere -- so brute force is capped no matter what headers are sent. A
   wrong current PIN on Admin's PIN change counts toward the same limits. */
async function loginFingerprints(req: Request) {
  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip")
    || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return [await hash(`ip|${ip}`), await hash("global-login-lock")];
}
/* A phone or computer that signed in here and was used in the last 30 days (its own random id, kept on
   it) is not stopped by the lock on everyone, so the team's own phones still get in while someone else
   is guessing. It keeps the per-network limit and gets its own: 8 wrong tries per 10 minutes. */
const TRUSTED_FOR_MS = 30 * 86400_000;
async function trustedDevicePrint(req: Request): Promise<string | null> {
  const id = text(req.headers.get("x-device-id"), 120);
  if (!id) return null;
  const { data, error } = await app("devices").select("last_login,last_seen").eq("id", id).maybeSingle();
  if (error || !data?.last_login) return null;
  const used = Math.max(Date.parse(data.last_seen ?? "") || 0, Date.parse(data.last_login) || 0);
  return Date.now() - used <= TRUSTED_FOR_MS ? await hash(`device|${id}`) : null;
}
async function reserveLogin(prints: string[], device: string | null = null): Promise<number[] | null> {
  // The database locks, checks, and reserves the attempt before bcrypt runs.
  // Parallel guesses count as failed until they are proven successful.
  const { data, error } = await db.rpc("app_internal_reserve_login", {
    p_fingerprints: device ? [prints[0], device] : prints, p_window_seconds: LOGIN_WINDOW_MS / 1000,
    p_ip_limit: MAX_FAILED_LOGINS, p_global_limit: device ? MAX_FAILED_LOGINS : MAX_GLOBAL_FAILED_LOGINS,
  });
  if (error) throw new Error("login_limit_unavailable");
  if (data === null) return null;
  if (!Array.isArray(data) || data.length !== 2) throw new Error("login_limit_unavailable");
  return data;
}
async function completeAttempt(ids: number[]) {
  const { error } = await app("login_attempts").update({ succeeded: true }).in("id", ids);
  if (error) throw new Error("login_attempt_unavailable");
}

async function requestLimit(keys: string[], limits: number[]): Promise<Response | null> {
  const {data,error}=await db.rpc("app_internal_reserve_requests",{p_keys:keys,p_limits:limits,p_seconds:60});
  if(error || typeof data!=="boolean")return fail("rate_limit_unavailable",503);
  return data ? null : new Response(JSON.stringify({error:"too_many_requests"}),{
    status:429,headers:{...cors,"Content-Type":"application/json","Retry-After":"60"},
  });
}

async function login(req: Request) {
  const { pin, turnstileToken, tz } = await readBody(req);
  const prints = await loginFingerprints(req);
  const limited=await requestLimit(["public:login",`login:${prints[0]}`],[300,60]);
  if(limited)return limited;
  if(!(await verifyTurnstile(botConfig,turnstileToken)))return fail("verification_failed",403);
  // Do not truncate an untrusted value before verifying it: otherwise a
  // valid PIN followed by extra characters could be accepted.
  if (!/^\d{6}$/.test(String(pin ?? ""))) return fail("invalid_credentials", 401);
  const attempt = await reserveLogin(prints, await trustedDevicePrint(req).catch(() => null));
  // A lock is written to the security log once per phone per lock, not once per refused try.
  if (!attempt) { await securityEvent(req, "locked", null, {}, LOGIN_WINDOW_MS / 1000); return fail("too_many_attempts", 429); }

  return await startSession(req, String(pin), attempt, cleanTimeZone(tz));
}

/* ---------- The security log ---------- */
async function securityEvent(req: Request, kind: string, account: Account | null, detail: Record<string, unknown> = {}, dedupeSeconds = 0) {
  // The log must never stop a sign-in answer: a failed write is only noted.
  try {
    const { error } = await db.rpc("app_internal_security_event", {
      p_kind: kind, p_account: account, p_device: text(req.headers.get("x-device-id"), 120) || null,
      p_label: deviceLabel(req), p_detail: detail, p_dedupe_seconds: dedupeSeconds,
    });
    if (error) console.error("security_event_failed", kind);
  } catch { console.error("security_event_failed", kind); }
}
/* Work that may finish after the reply (the runtime keeps it alive); a failure is only logged. */
function later(work: Promise<unknown>) {
  const done = work.catch(() => console.error("background_work_failed"));
  (globalThis as any).EdgeRuntime?.waitUntil?.(done);
}
/* A phone that has never signed in to this account: Rozh hears about it at once (Rico's inbox and a
   notification on her other signed-in phones), whoever it was. */
async function alertNewDevice(req: Request, account: Account, deviceId: string | null) {
  const [kind, how] = (deviceLabel(req) ?? "").split("|");
  // The 12-hour clock, as Erbil reads it: 3:30 PM, 3:30 د.ن, 3:30 م.
  const hm = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Baghdad", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(new Date());
  const clock = hm.filter((p) => p.type === "hour" || p.type === "minute" || (p.type === "literal" && p.value.includes(":"))).map((p) => p.value).join("");
  const pm = /p/i.test(hm.find((p) => p.type === "dayPeriod")?.value ?? "");
  const times = { en: `${clock} ${pm ? "PM" : "AM"}`, ku: `${clock} ${pm ? "د.ن" : "پ.ن"}`, ar: `${clock} ${pm ? "م" : "ص"}` };
  const n = LOCAL_NAMES[account];
  const device = { en: kind || "a new device", ku: kind || "ئامێرێکی نوێ", ar: kind || "جهاز جديد" };
  const via = how === "App" ? { en: " (app)", ku: " (ئەپ)", ar: " (التطبيق)" } : { en: "", ku: "", ar: "" };
  const words = {
    en: `New sign-in: ${n.en} on ${device.en}${via.en} at ${times.en}. If you didn't expect it, change that PIN in Admin, PINs.`,
    ku: `چوونەژوورەوەی نوێ: ${n.ku} لەسەر ${device.ku}${via.ku} کاتژمێر ${times.ku}. ئەگەر چاوەڕێی نەبوویت، ئەو کۆدە لە ئەدمین، کۆدەکان بگۆڕە.`,
    ar: `تسجيل دخول جديد: ${n.ar} على ${device.ar}${via.ar} الساعة ${times.ar}. إذا لم تكن تتوقعه، غيّر ذلك الرمز من المشرف، الرموز.`,
  };
  const { error } = await app("rico_inbox").insert({ account: "rozha", kind: "security", mood: "calm", body_en: words.en, body_ku: words.ku, body_ar: words.ar });
  if (error) console.error("security_inbox_failed");
  if (!CRON_SECRET) return;
  await fetch(`${SUPABASE_URL}/functions/v1/send-push`, {
    method: "POST", signal: AbortSignal.timeout(15_000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${ANON_KEY}`, apikey: ANON_KEY, "x-cron-secret": CRON_SECRET },
    body: JSON.stringify({ type: "security", account: "rozha", excludeDevice: deviceId, bodyEn: words.en, bodyKu: words.ku, bodyAr: words.ar }),
  }).catch(() => console.error("security_push_failed"));
}

/* Where this sign-in came from, for Admin's device list (geo.ts): looked up after the reply, so it
   never slows or stops a sign-in. Only the latest sign-in's place is kept. */
async function noteSignInPlace(req: Request, account: string, deviceId: string | null, deviceTz: string | null) {
  if (!deviceId) return;
  const p = await placeOf(clientIp(req), deviceTz);
  const { error } = await app("devices").update({
    signin_ip: p.ip, signin_city: p.city, signin_region: p.region, signin_country: p.country, signin_org: p.org,
    signin_ip_tz: p.ipTz, signin_device_tz: p.deviceTz, signin_vpn: p.vpn, signin_vpn_reason: p.vpnReason, signin_at_place: nowIso(),
  }).eq("id", deviceId).eq("account", account);
  if (error) console.error("signin_place_failed");
}
/* The database checks the PIN under the same account locks as PIN changes.
   It commits attempts, session and device together; no orphan token or device takeover on a race. */
async function startSession(req: Request, pin: string, attempt: number[], deviceTz: string | null = null) {
  const token = randomToken();
  const { data, error } = await db.rpc("app_internal_start_session", {
    p_code: pin, p_token_hash: await hash(token),
    p_device: text(req.headers.get("x-device-id"), 120) || null,
    p_label: deviceLabel(req), p_version: appVersion(req), p_attempt_ids: attempt,
  });
  if (error) return fail("login_failed", 503);
  if (data?.error === "invalid_credentials") { await securityEvent(req, "wrong_pin", null); return fail("invalid_credentials", 401); }
  if (data?.error === "device_in_use") return fail("device_in_use", 409);
  if (!["rozha", "yunis", "ahmad"].includes(data?.account) || !Number.isFinite(Date.parse(data?.expiresAt))) return fail("login_failed", 503);
  if (data.newDevice) later(alertNewDevice(req, data.account, text(req.headers.get("x-device-id"), 120) || null));
  later(noteSignInPlace(req, data.account, text(req.headers.get("x-device-id"), 120) || null, deviceTz));
  return json({ token, account: data.account, name: data.name ?? accountName(data.account), expiresAt: data.expiresAt });
}

/* ---------- PINs (Admin, Rozh only) ----------
   Rozh gives herself or Yunis a new PIN after typing her current one. A wrong
   current PIN counts as a failed sign-in (the same limits), so a phone left
   signed in can't be used to guess it. The new PIN signs that account out
   everywhere except the device making the change. */
async function changePin(req: Request, s: Session, b: any) {
  const account = b.account === "rozha" || b.account === "yunis" || b.account === "ahmad" ? b.account as Account : null;
  const newPin = String(b.newPin ?? "");
  if (!account || !/^\d{6}$/.test(newPin)) return fail("invalid_pin");
  if (isWeakPin(newPin)) return fail("weak_pin");
  const attempt = await reserveLogin(await loginFingerprints(req));
  if (!attempt) return fail("too_many_attempts", 429);
  const { data: good, error } = await db.rpc("app_internal_check_account_pin", { p_account: "rozha", p_pin: String(b.currentPin ?? "") });
  if (error) throw new Error("credential_check_unavailable");
  if (good !== true) return fail("wrong_pin", 403);
  await completeAttempt(attempt);
  const { data: result, error: setError } = await db.rpc("app_internal_set_pin", { p_account: account, p_pin: newPin, p_keep_session: s.id });
  if (setError) return fail("save_failed", 500);
  if (result === "duplicate") return fail("duplicate_pin");
  if (result === "forbidden") return fail("forbidden", 403);
  if (result !== "ok") return fail("save_failed", 500);
  return ok();
}

function validQuantity(q: number,zero=false){return Number.isFinite(q) && q>=(zero?0:0.001) && q<=99999 && Math.abs(q*1000-Math.round(q*1000))<0.00001;}

/* ---------- Catalog (one record at a time) ---------- */
const CATALOG: Record<string, (id: string, b: any) => Record<string, unknown> | null> = {
  suppliers: (id, b) => text(b.name) ? {
    id, name: text(b.name), phone: text(b.phone, 40) || null,
    reminder: cleanReminder(b.reminder), buys: SUPPLIER_BUYS.includes(b.buys) ? b.buys : "food", updated_at: nowIso(),
  } : null,
  items: (id, b) => text(b.name) ? {
    id, name: text(b.name), unit_id: text(b.unit, 120) || null,
    supplier_id: text(b.supplierId, 120) || null, kind: b.kind === "expense" ? "expense" : "food",
    ...(Object.hasOwn(b,"aliases") ? {aliases:Array.isArray(b.aliases) ? [...new Set(b.aliases.map((a: unknown)=>text(a,120)).filter(Boolean))].slice(0,12) : []} : {}),
    ...(Object.hasOwn(b,"available") ? {available:b.available!==false} : {}),
    ...(Object.hasOwn(b, "note") ? { note: text(b.note, 120) } : {}),
    ...(Object.hasOwn(b, "sortOrder") ? { sort_order: Number.isInteger(b.sortOrder) && b.sortOrder >= 0 ? b.sortOrder : null } : {}),
    updated_at: nowIso(),
  } : null,
  // A unit has one name, in any language (the Kurdish and Arabic copies are gone).
  units: (id, b) => text(b.en, 80) ? { id, en: text(b.en, 80), ku: null, ar: null } : null,
};

/* An edit names the fields the person changed (b.only): just those are saved, so a form that was open while
   another phone saved something newer never puts the old values back (the database keeps what isn't sent).
   A new record, or a client without b.only, sends everything as before. */
const CATALOG_FIELDS: Record<string, Record<string, string[]>> = {
  suppliers: { name: ["name"], phone: ["phone"], reminder: ["reminder"], buys: ["buys"] },
  items: { name: ["name"], kind: ["kind"], unit: ["unit_id"], supplierId: ["supplier_id", "sort_order"], note: ["note"], aliases: ["aliases"], available: ["available"], sortOrder: ["sort_order"] },
};
function catalogRow(table: string, id: string, b: any) {
  if (!Array.isArray(b.only) || !CATALOG_FIELDS[table]) return CATALOG[table](id, b);
  const only: string[] = b.only.filter((k: unknown) => typeof k === "string" && Object.hasOwn(CATALOG_FIELDS[table], k));
  if (!only.length || only.length !== b.only.length) return null;
  if (only.includes("name") && !text(b.name)) return null;
  const full = CATALOG[table](id, { ...b, name: only.includes("name") ? b.name : "x" });
  if (!full) return null;
  const keep = new Set(["id", "updated_at", ...only.flatMap((k) => CATALOG_FIELDS[table][k])]);
  return { ...Object.fromEntries(Object.entries(full).filter(([k]) => keep.has(k))), partial: true };
}

/* Rico's short note after an order goes out (first one each day per
   account). The words live here so every language matches. */
const CHEERS = [
  { en: (n: string) => `Nice one, ${n}! The order is out.`, ku: (n: string) => `دەستت خۆش بێت ${n}! داواکارییەکە نێردرا.`, ar: (n: string) => `أحسنت يا ${n}! تم إرسال الطلب.` },
  { en: (n: string) => `Order sent, ${n}! The kitchen is in good hands today.`, ku: (n: string) => `داواکارییەکە نێردرا ${n}! ئەمڕۆ چێشتخانەکە لە دەستی باشدایە.`, ar: (n: string) => `تم إرسال الطلب يا ${n}! المطبخ بأيدٍ أمينة اليوم.` },
  { en: (n: string) => `Thanks, ${n}. Today's order is done. One less thing to worry about.`, ku: (n: string) => `سوپاس ${n}. داواکاریی ئەمڕۆ تەواو بوو. شتێکی کەمتر بۆ خەمخواردن.`, ar: (n: string) => `شكرًا يا ${n}. طلب اليوم جاهز، هم أقل.` },
];
async function cheerAfterOrder(s: Session) {
  if (!can(s, "assistant")) return;   // Rico is off for this person: no message from him
  const date = baghdadDay();
  const c = CHEERS[Math.floor(Math.random() * CHEERS.length)];
  const n = LOCAL_NAMES[s.account];
  // dedupe_key is unique: the second order of the day adds nothing.
  const { error } = await app("rico_inbox").upsert({ account: s.account, kind: "cheer", mood: "calm", body_en: c.en(n.en), body_ku: c.ku(n.ku), body_ar: c.ar(n.ar), dedupe_key: `sent|${s.account}|${date}` }, { onConflict: "dedupe_key", ignoreDuplicates: true });
  if (error) throw error;
}

/* Rico's congratulations when the kitchen streak reaches 7, 14, 30, 60, 100... days (every account that orders). */
async function streakMilestone(count: number) {
  const day = baghdadDay();
  // Only people who have Rico get his message.
  const { data: people, error: peopleError } = await app("accounts").select("id,roles");
  if (peopleError) throw peopleError;
  const hasRico = (a: "rozha" | "yunis" | "ahmad") => a === "rozha" || rolesOf(a, (people ?? []).find((p: any) => p.id === a)?.roles).includes("assistant");
  const rows = (["rozha", "yunis", "ahmad"] as const).filter(hasRico).map((a) => {
    const n = LOCAL_NAMES[a];
    return {
      account: a, kind: "streak", mood: "calm", dedupe_key: `streak|${count}|${day}|${a}`,
      body_en: `${count} days in a row! The kitchen hasn't missed a single day. Keep it going, ${n.en}.`,
      body_ku: `${count} ڕۆژ لەسەر یەک! چێشتخانەکە تەنانەت یەک ڕۆژیشی لەدەست نەداوە. بەردەوام بە، ${n.ku}.`,
      body_ar: `${count} يومًا متتاليًا! لم يفوّت المطبخ يومًا واحدًا. استمر يا ${n.ar}.`,
    };
  });
  const { error } = await app("rico_inbox").upsert(rows, { onConflict: "dedupe_key", ignoreDuplicates: true });
  if (error) throw error;
}
async function saveOrder(s: Session, b: any) {
  const id = text(b.id, 160);
  if (!id || !Array.isArray(b.entries) || !b.entries.length) return fail("invalid_order");
  // A real order is at most a few dozen suppliers and a few hundred lines;
  // anything far beyond that is refused instead of written line by line.
  const lineCount = b.entries.reduce((n: number, e: any) => n + (Array.isArray(e?.items) ? e.items.length : 0), 0);
  if (b.entries.length > 80 || !lineCount || lineCount > 800 || b.entries.some((e: any) => !e || !Array.isArray(e.items)
    || e.items.some((i: any) => !i || !validQuantity(Number(i.qty))))) return fail("invalid_order");
  if (b.date && !Number.isFinite(Date.parse(b.date))) return fail("invalid_order");
  // A phone whose clock runs fast still saves: a time in the future is taken as now. (Refusing it made
  // every order from that phone fail, and the failed order could not be retried or cleared.)
  const date = b.date && Date.parse(b.date) <= Date.now() ? new Date(b.date).toISOString() : nowIso();
  if (date < monthStart()) return fail("order_outside_current_month", 409);
  // Keep each supplier's name with the order, so History still shows it after
  // the supplier is renamed or deleted (supplier_id is then set to null).
  const supplierIds = [...new Set(b.entries.map((e: any) => text(e.supplierId, 120)).filter(Boolean))];
  const { data: sups, error: supplierError } = supplierIds.length ? await app("suppliers").select("id,name").in("id", supplierIds) : { data: [] as any[], error: null };
  if (supplierError) return fail("save_failed", 500);
  const supplierNames = new Map((sups ?? []).map((x: any) => [x.id, x.name]));
  const lines = b.entries.flatMap((e: any) => (Array.isArray(e.items) ? e.items : []).map((i: any) => ({
    supplier_id: supplierNames.has(text(e.supplierId, 120)) ? text(e.supplierId, 120) : null,
    supplier_name: supplierNames.get(text(e.supplierId, 120)) ?? (text(e.supplierName, 160) || null),
    item_id: text(i.itemId, 120) || null,
    item_name: text(i.name) || text(i.itemId) || "Item", unit_id: text(i.unit, 120) || null,
    qty: Number(i.qty),
  })));
  // Header and lines commit together. Retrying an existing
  // order never observes half an order.
  const { data: saved, error } = await db.rpc("app_internal_save_order", {
    p_id: id, p_date: date, p_account: s.account, p_lines: lines,
  });
  if (error || (saved !== true && saved !== false)) return fail("save_failed", 500);
  if (saved) {
    await cheerAfterOrder(s).catch(() => {});
    const { data: hit, error: hitError } = await db.rpc("app_internal_streak_hit", { p_day: baghdadDay(date) });
    if (!hitError && hit?.milestone) await streakMilestone(Number(hit.count)).catch(() => {});
  }
  return json({ ok: true, streak: await readStreak().catch(() => null) });
}

/* ---------- Devices ---------- */
async function heartbeat(s: Session, label: string | null, version: string | null, seconds: unknown, batch: unknown) {
  let credited: number | undefined;   // told to the phone, so it can keep a second or two the clock did not allow yet
  // Time in the app: the database adds at most the time that really passed since this phone last said,
  // and counts each batch id once (the phone sends the same id again until it hears back).
  const spent = Math.floor(Number(seconds));
  if (Number.isFinite(spent) && spent > 0 && spent <= 1800) {
    const { data, error } = await db.rpc("app_internal_add_usage", { p_account: s.account, p_device: s.deviceId || `__session:${s.id}`, p_label: label, p_seconds: spent,
      p_batch: typeof batch === "string" && uuid(batch) ? batch : null });
    if (error) { console.error("usage_failed"); return fail("usage_unavailable", 503); }
    credited = Number(data) || 0;
  }
  // When this sign-in ends now, so the phone keeps its own copy in step (it moves forward with use).
  const { data: me } = await app("sessions").select("expires_at").eq("id", s.id).maybeSingle();
  const sessionEnds = me?.expires_at ?? undefined;
  if (!s.deviceId) return json({ ok: true, credited, sessionEnds });
  const { data: d, error: readError } = await app("devices").select("command,handled_command").eq("id", s.deviceId).eq("account",s.account).maybeSingle();
  if (readError) throw readError;
  const pendingLogout = d?.command?.type === "logout" && d.command.id !== d.handled_command;
  if (pendingLogout) return json({ ok: true, device: null, credited, sessionEnds });   // don't flip it back to "logged in"
  const { error } = await app("devices").update({ ...(label ? { label } : {}), ...(version ? { app_version: version } : {}), logged_in: true, last_seen: nowIso(), updated_at: nowIso() }).eq("id",s.deviceId).eq("account",s.account);
  if (error) throw error;
  return json({ ok: true, credited, sessionEnds });
}

/* ---------- Live changes ----------
   An open app asks "anything new since n?". The answer comes as soon as a counter in app_signals moves
   (looked at every 2 seconds: each look is a database read, and open apps wait all day), or after `wait`
   seconds (at most 25) with nothing new, and the app asks
   again. Only the kinds of change and their counters are sent, never the data itself. */
const SIGNAL_KINDS = ["data", "draft", "devices", "admin", "inbox", "receipts"];
async function readSignals() {
  const { data, error } = await app("signals").select("kind,n");
  if (error) throw error;
  const kinds: Record<string, number> = {};
  for (const r of data ?? []) if (SIGNAL_KINDS.includes(r.kind)) kinds[r.kind] = Number(r.n) || 0;
  return { n: Math.max(0, ...Object.values(kinds)), kinds };
}
async function waitForSignals(since: number, waitSeconds: number, stop: AbortSignal) {
  const until = Date.now() + waitSeconds * 1000;
  for (;;) {
    const now = await readSignals();
    if (now.n !== since || Date.now() >= until || stop.aborted) return now;
    await new Promise((r) => setTimeout(r, Math.min(2000, Math.max(0, until - Date.now()))));
  }
}

async function sendCommand(b: any) {
  const type = b.type === "logout" ? "logout" : b.type === "refresh" ? "refresh" : "";
  const ids: string[] = Array.isArray(b.ids) ? b.ids.map((x: unknown) => text(x, 120)).filter(Boolean).slice(0, 50) : [];
  if (!type || !ids.length) return fail("invalid_command");
  const { error } = await db.rpc("app_internal_device_command", { p_ids: ids, p_type: type });
  return error ? fail("command_failed", 503) : ok();
}

/* ---------- Push ----------
   A test of a supplier's reminder needs the catalog role, and a notification written through Ricotta
   Assistant the notify role (Rozh has both). */
const PUSH_ROLES: Record<string, string> = { "supplier-test": "catalog", "assistant": "notify" };
async function forwardPush(s: Session, b: any) {
  const type = text(b.type, 30);
  if (!PUSH_ROLES[type]) return fail("invalid_type");
  if (!can(s, PUSH_ROLES[type])) return fail("forbidden", 403);
  if (!CRON_SECRET) return fail("push_not_configured", 500);
  const res = await fetch(`${SUPABASE_URL}/functions/v1/send-push`, {
    method: "POST",
    signal: AbortSignal.timeout(20_000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${ANON_KEY}`, apikey: ANON_KEY, "x-cron-secret": CRON_SECRET },
    body: JSON.stringify({
      type, title: text(b.title, 80), bodyEn: text(b.bodyEn, 300), bodyKu: text(b.bodyKu, 300), bodyAr: text(b.bodyAr, 300),
      supplierId: text(b.supplierId, 120),
    }),
  });
  const data = await res.json().catch(() => ({}));
  return json(data, res.status);
}

/* Rico's chat history: one shared list. Rozh and Yunis can read and delete every chat (the app shows
   whose each one is); each person only ever writes their own. */
const CHAT_MAX_MESSAGES = 200, CHAT_MAX_CHARS = 200_000;
const uuid = (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
function cleanChatMessages(v: unknown): any[] | null {
  if (!Array.isArray(v) || v.length > CHAT_MAX_MESSAGES) return null;
  const out = [];
  for (const x of v as any[]) {
    if (!x || typeof x !== "object" || !["user", "assistant"].includes(x.role)) return null;
    out.push({
      role: x.role, text: String(x.text ?? "").slice(0, 8000),
      ...(typeof x.ts === "number" && Number.isFinite(x.ts) ? { ts: x.ts } : {}),
      ...(["happy","excited","grateful","calm","thinking","worried","sad","angry"].includes(x.mood) ? { mood: x.mood } : {}),
      ...(typeof x.error === "string" ? { error: x.error.slice(0, 40) } : {}),
      ...(x.role === "user" && x.photo === true ? { photo: true } : {}),   // a photo went with it (the photo itself is not kept)
      ...(Array.isArray(x.steps) ? { steps: x.steps.slice(0, 20).map((k: unknown) => String(k).slice(0, 40)) } : {}),
      // What Rico thought and looked up, in order, and how long he took.
      ...(x.role === "assistant" && Array.isArray(x.log) ? { log: x.log.slice(0, 30).filter((k: any) => k && typeof k === "object").map((k: any) => k.s ? { s: String(k.s).slice(0, 40) } : { t: String(k.t ?? "").slice(0, 900) }) } : {}),
      ...(typeof x.thinkMs === "number" && x.thinkMs > 0 && x.thinkMs < 36e5 ? { thinkMs: Math.round(x.thinkMs) } : {}),
      ...(Array.isArray(x.proposals) ? { proposals: x.proposals.slice(0, 20).filter((p: any) => p && typeof p === "object" && !Array.isArray(p)).map((p: any)=>({...p,status:["pending","saving","applied","dismissed","undone","expired"].includes(p.status)?p.status:"expired"})) } : {}),
    });
  }
  return JSON.stringify(out).length <= CHAT_MAX_CHARS ? out : null;
}
function withoutScopedStockResults(messages: any) {
  if (!Array.isArray(messages)) return messages;
  return messages.map((m) => {
    if (m?.role !== "assistant") return m;
    const p0 = Array.isArray(m.proposals) ? m.proposals : [];
    const proposals = p0.filter((p: any) => p?.kind !== "stock_list" || p.mode !== "missing_price");
    const scoped = Array.isArray(m.steps) && m.steps.some((step: string) => ["stock_kilo_audit", "stock_without_price"].includes(step));
    return !scoped && proposals.length === p0.length ? m : { ...m, proposals, log: undefined, text: "Stock results aren't available on your account." };
  });
}
/* Who else opened a chat. Told only to the person whose chat it is. */
async function chatSeen(id: string): Promise<{ by: string; at: string; count: number }[]> {
  const { data, error } = await db.from("app_rico_chat_seen").select("viewer,seen_at,seen_count").eq("chat_id", id).order("seen_at");
  if (error) { console.error("rico chat seen", String(error.message ?? "Operation failed")); return []; }
  return (data ?? []).map((x: any) => ({ by: x.viewer, at: x.seen_at, count: x.seen_count }));
}
async function ricoChats(req: Request, actor: Account, id: string | null, body: any = {}, canReadStock = false): Promise<Response> {
  if (id !== null && !uuid(id)) return fail("Chat not found", 404);
  const whose = new URL(req.url).searchParams.get("account");
  if (req.method === "GET" && id === null) {
    // Rozh and Yunis share one list; Ahmad (when Rozh gave him Rico) sees only his own chats, and his are
    // not in theirs: the recipe book's chats are his.
    let q = db.from("app_rico_chats").select("id,account,title,pinned,created_at,updated_at")
      .gte("updated_at", new Date(Date.now() - 90 * 86400_000).toISOString());
    q = actor === "ahmad" ? q.eq("account", "ahmad") : actor === "yunis" ? q.neq("account", "ahmad") : q;
    const { data, error } = await q.order("updated_at", { ascending: false }).limit(120);
    if (error) throw error;
    return json({ chats: (data ?? []).map((c: any) => ({ id: c.id, account: c.account, title: c.title, pinned: !!c.pinned, createdAt: c.created_at, updatedAt: c.updated_at })) });
  }
  if (req.method === "GET") {
    // Saved chats last 90 days (the nightly clean-up removes older ones); an older one is gone here too.
    const { data, error } = await db.from("app_rico_chats").select("id,account,title,messages,created_at,updated_at").eq("id", id)
      .gte("updated_at", new Date(Date.now() - 90 * 86400_000).toISOString()).maybeSingle();
    if (error) throw error;
    const mine = data && (actor === "rozha" || (actor === "ahmad" ? data.account === "ahmad" : data.account !== "ahmad"));
    if (!mine) return fail("Chat not found", 404);
    // Opened by someone else: the person whose chat it is sees who looked, when, and how far (Rozh, 2026-12-22).
    if (data.account !== actor) {
      const { error: seenError } = await db.from("app_rico_chat_seen").upsert({ chat_id: id, viewer: actor, seen_at: nowIso(), seen_count: Array.isArray(data.messages) ? data.messages.length : 0 }, { onConflict: "chat_id,viewer" });
      if (seenError) console.error("rico chat seen", String(seenError.message ?? "Operation failed"));
    }
    return json({ id: data.id, account: data.account, title: data.title, messages: canReadStock ? data.messages : withoutScopedStockResults(data.messages), createdAt: data.created_at, updatedAt: data.updated_at, seen: data.account === actor ? await chatSeen(data.id) : [] });
  }
  if (req.method === "PUT" && id !== null) {
    const b = body;
    const messages = cleanChatMessages(b.messages);
    if (!messages || !messages.length) return fail("Invalid chat");
    // keepTitle: this phone opened a saved chat and did not rename it, so the name already saved stays
    // (a rename made on the other phone in the meantime is not undone).
    let title = text(b.title, 120);
    if (b.keepTitle === true) {
      const { data: cur } = await db.from("app_rico_chats").select("title").eq("id", id).maybeSingle();
      if (cur?.title) title = cur.title;
    }
    const {data:saved,error}=await db.rpc("app_internal_save_chat",{p_id:id,p_account:actor,p_title:title,p_messages:messages});
    if(error) return fail("Save failed",500);
    if(!saved) return fail("Chat not found",404);
    const { error: pruneError } = await db.rpc("app_rico_chats_prune", { p_account: actor });
    if (pruneError) console.error("rico chats prune", String(pruneError?.message ?? "Operation failed"));
    return json({ ok: true });
  }
  if (req.method === "DELETE") {
    // Each person deletes their own chats; only Rozh may delete Yunis's or everyone's.
    let q = db.from("app_rico_chats").delete();
    if (id !== null) { q = q.eq("id", id); if (actor !== "rozha") q = q.eq("account", actor); }
    else if (whose === "all" && actor === "rozha") q = q.not("id", "is", null);
    else q = q.eq("account", actor === "rozha" && (whose === "rozha" || whose === "yunis") ? whose : actor);
    const { error } = await q;
    if (error) throw error;
    return json({ ok: true });
  }
  return fail("Unknown route", 404);
}

/* ---------- Admin (Rozh only) ---------- */
/* Rico's tokens this month, as Google and Groq counted them in their own replies. No cost is worked out:
   the real bill depends on the account's plan, which the app cannot see. */
function ricoTokens(models: any[]) {
  let input = 0, output = 0;
  for (const m of models ?? []) { input += Number(m.input) || 0; output += Number(m.output) || 0; }
  return { input, output };
}
async function adminRico() {
  const { data, error } = await db.rpc("app_internal_rico_usage", { p_actor: "rozha", p_from: monthStart() });
  if (error) throw error;
  const { models, ...rest } = data ?? {};
  // Model names stay on the server: Admin shows what Rico did and the tokens it used.
  return { ...rest, tokens: ricoTokens(models), hourLimit: 400, perPhoneHourLimit: 60 };
}
const PROBLEM_KINDS = ["error", "rejection", "console", "server", "manual"];
// Cut by characters, not UTF-16 halves, so an emoji at the limit is never split (the database refuses half of one).
const plain = (v: unknown, max: number) => Array.from(String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim()).slice(0, max).join("");
/* Problem reports from a phone: shapes and sizes are checked here, and again by the table. */
/* Problem reports never keep PINs, tokens, keys, long numbers or the details of a web address (the phone
   takes them out too, before it keeps anything). */
const redactProblem = (t: string) => t
  .replace(/\b(?:sk-ant|sk|gsk|EAA|AIza)[\w-]{8,}/g, "[key]")
  .replace(/\bBearer\s+[\w.~+/=-]+/gi, "Bearer [token]")
  .replace(/\b(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{32,}\b/g, "[token]")   // long mixed letters and digits
  .replace(/(https?:\/\/[^\s?#]+)[?#][^\s)]*/g, "$1")
  .replace(/\+?\d[\d ]{6,}\d/g, "[number]")
  .replace(/\b\d{6}\b/g, "[pin]");
function cleanProblems(v: unknown) {
  if (!Array.isArray(v) || !v.length || v.length > 10) return null;
  const out = [];
  for (const r of v as any[]) {
    if (!r || typeof r !== "object" || !/^[0-9a-f]{16,64}$/.test(String(r.fingerprint ?? "")) || !PROBLEM_KINDS.includes(r.kind)) return null;
    const message = redactProblem(plain(r.message, 500));
    if (!message) return null;
    out.push({
      fingerprint: String(r.fingerprint), kind: r.kind, message,
      source: redactProblem(plain(r.source, 200)) || null, stack: redactProblem(plain(String(r.stack ?? "").replace(/\r/g, ""), 2000)) || null,
      screen: /^[A-Za-z]{1,40}$/.test(String(r.screen ?? "")) ? String(r.screen) : null,
      count: Number.isInteger(r.count) && r.count >= 1 && r.count <= 1000 ? r.count : 1,
    });
  }
  return out;
}
/* Admin's overview: real orders, receipts and transfers of the last 31 days (and the newest of each, any
   age), counted by Baghdad day in _shared/overview.js. Read only. */
const OPEN_STATES = "(queued,filling,review,approved,saving,moving,problem)";
async function adminOverview() {
  const since = new Date(Date.now() - 31 * 86400_000).toISOString();
  const newest = async (table: string, cols: string, key: string, status: string) => {
    const { data, error } = await app(table).select(cols).eq("status", status).not(key, "is", null).order(key, { ascending: false }).limit(1);
    if (error) throw error;
    return data?.[0] ?? null;
  };
  const [orders, lastOrder, receipts, lastReceipt, transfers, lastTransfer] = await Promise.all([
    readAll(() => app("orders").select("id,sent_at,sent_by").eq("status", "sent").gte("sent_at", since).order("sent_at").order("id")),
    newest("orders", "id,sent_at,sent_by", "sent_at", "sent"),
    readAll(() => app("rr_receipts").select("id,status,supplier,total,currency,created_by,saved_at,updated_at,problem")
      .or(`saved_at.gte.${since},status.in.${OPEN_STATES}`).order("id")),
    newest("rr_receipts", "saved_at,created_by,supplier", "saved_at", "saved"),
    readAll(() => app("rr_transfers").select("id,status,from_zone,to_zone,created_by,moved_at,updated_at,problem")
      .or(`moved_at.gte.${since},status.in.${OPEN_STATES}`).order("id")),
    newest("rr_transfers", "moved_at,created_by,to_zone", "moved_at", "moved"),
  ]);
  const lines = await orderLinesFor(orders);
  return (globalThis as any).RicottaOverview.summarize({ now: new Date(), orders, lines, lastOrder, receipts, lastReceipt, transfers, lastTransfer });
}
async function adminProblems() {
  const since = new Date(Date.now() - 7 * 86400_000).toISOString();
  const { data, error } = await app("problem_reports")
    .select("id,fingerprint,kind,message,source,stack,screen,account,device_id,device_label,app_version,count,first_at,last_at,resolved_at")
    .or(`resolved_at.is.null,resolved_at.gte.${since}`).order("last_at", { ascending: false }).limit(300);
  if (error) throw error;
  return (data ?? []).map((p: any) => ({ id: p.id, fingerprint: p.fingerprint, kind: p.kind, message: p.message, source: p.source, stack: p.stack,
    screen: p.screen, account: p.account, deviceId: p.device_id, label: p.device_label, version: p.app_version, count: p.count,
    firstAt: p.first_at, lastAt: p.last_at, resolvedAt: p.resolved_at }));
}

/* Authorized route for a shared What's New teaser. The database compares the previous version
   under lock, and its clock is authoritative for expiry, reset, and the client-side timer. */
async function whatsNewCountdown(s: Session, method: string, b: Record<string, unknown>) {
  let action = "read", expected: unknown = null, endsAt: string | null = null;
  if (method !== "GET") {
    if (!isRozha(s)) return fail("forbidden", 403);
    if (method !== "PUT") return fail("method_not_allowed", 405);
    expected = b.expectedVersion;
    if (b.action === "set") {
      if ((expected !== null && !uuid(expected)) || typeof b.endsAt !== "string" ||
        b.endsAt.length !== 24 ||
        !Number.isFinite(Date.parse(b.endsAt)) || new Date(b.endsAt).toISOString() !== b.endsAt) return fail("invalid_countdown");
      endsAt = b.endsAt;
    } else if ((b.action !== "reset" && b.action !== "remove") || !uuid(expected)) {
      return fail("invalid_countdown");
    }
    action = b.action;
  }
  const { data, error } = await db.rpc("app_internal_whats_new_countdown", {
    p_actor: s.account, p_action: action, p_expected_version: expected, p_ends_at: endsAt,
  });
  if (error || !data) return fail("countdown_unavailable", 503);
  if (data.error === "countdown_changed") return fail("countdown_changed", 409);
  if (data.error === "invalid_countdown") return fail("invalid_countdown", 400);
  if (data.error === "forbidden") return fail("forbidden", 403);
  if (data.error) return fail("countdown_unavailable", 503);
  return json(data);
}

/* ---------- Router ---------- */
Deno.serve(async (req) => {
  // CORS is not authentication. Reject a supplied foreign Origin before any database access.
  const origin=req.headers.get("Origin");
  if(origin && origin!==ALLOWED_ORIGIN)return fail("forbidden_origin",403);
  if (req.method === "OPTIONS") return new Response(null, { status:204, headers: cors });
  if(!["GET","POST","PUT","DELETE"].includes(req.method))return fail("method_not_allowed",405);
  if(req.method!=="GET" && !acceptsJson(req))return fail("unsupported_media_type",415);
  const segments = new URL(req.url).pathname.split("/").filter(Boolean);
  const at = segments.lastIndexOf("api");
  const path = (at >= 0 ? segments.slice(at + 1) : segments).join("/");
  const M = req.method;

  try {
    if (M === "POST" && path === "login") return await login(req);
    if (M === "GET" && path === "auth/security")return json({required:botConfig.required,siteKey:botConfig.required&&botConfig.ready?botConfig.siteKey:null});
    if (M === "GET" && path === "health") {
      const { error } = await app("accounts").select("id", { head: true }).limit(1);
      return error ? json({ ok: false }, 503) : json({ ok: true });
    }

    // Only authenticated Telegram deliveries use the bot's shared rate limit.
    if (M === "POST" && path === "telegram/webhook") {
      if (!(await telegramWebhookAllowed(req))) return fail("forbidden", 403);
      const limited = await requestLimit(["telegram"], [600]); if (limited) return limited;
      await telegramWebhook(db, await readBody(req, MAX_BODY_BYTES));
      return ok();
    }
    // Google comes back here after Rozh signs in (Admin > Connections); the one-time state is the check.
    if (M === "GET" && path === "google/callback") {
      const limited = await requestLimit(["public:google"], [30]); if (limited) return limited;
      return await googleCallback(db, req);
    }
    // The server's own reader of Ricotta Restaurant, run by send-push's tick (cron secret).
    if (path === "rr-reader/tick") return (await rrReaderRoute({ db, json, fail }, req, M, path, null)) ?? fail("not_found", 404);
    // The routines' prepared orders, asked by send-push (cron secret).
    if (M === "POST" && path === "order-levels/prepare") {
      if (!CRON_SECRET || (await hash(req.headers.get("x-cron-secret") ?? "")) !== (await hash(CRON_SECRET))) return fail("forbidden", 403);
      const ids = (await readBody(req, MAX_BODY_BYTES)).supplierIds;
      if (!Array.isArray(ids) || !ids.length || ids.length > 20 || ids.some((x: unknown) => typeof x !== "string")) return fail("invalid_input");
      return json(await preparedFor(db, ids));
    }
    // Rico on Rozh's Mac has his own door (receipts.ts), with its own secret instead of a session.
    if (path.startsWith("helper/")) {
      if (!(await helperAllowed(req))) return fail("unauthorized", 401);
      const limited = await requestLimit(["helper"], [900]); if (limited) return limited;
      const hb = M === "GET" ? {} : await readBody(req, path.endsWith("/photo") || path === "helper/shot" ? 4_400_000 : path === "helper/watch/frame" ? 700_000 : MAX_BODY_BYTES);
      // Rico's evening check on Telegram (once a day; he asks after 22:00 Erbil).
      if (M === "POST" && path === "helper/daily-summary") return json(await dailySummary(db));
      const res = await helperRoute({ db, json, fail, account: null, rozha: false }, M, path, hb);
      // Rico on the Mac saved new lists: new name mistakes are found and Rozh hears (after the answer).
      if (M === "PUT" && path === "helper/catalog" && res.ok) { const p = autoCheckNames(db); (globalThis as any).EdgeRuntime?.waitUntil ? (globalThis as any).EdgeRuntime.waitUntil(p) : p.catch(() => {}); }
      return res;
    }

    const s = await authenticate(req);
    if (s === "unavailable") return fail("auth_unavailable", 503);
    if (!s) return fail("unauthorized", 401);
    const rozha = isRozha(s);
    const keys=[`account:${s.account}:${M==="GET"?"read":"write"}`],limits=[M==="GET"?240:600];
    if(path==="push/send"){keys.push(`account:${s.account}:push`);limits.push(6);}
    if(path==="problems"){keys.push(`account:${s.account}:problems`);limits.push(20);}
    if(path.startsWith("rico-chats") && M!=="GET"){keys.push(`account:${s.account}:chats`);limits.push(40);}
    if(path==="assistant/title"){keys.push(`account:${s.account}:title`);limits.push(30);}
    if(path==="assistant/image"){keys.push(`account:${s.account}:image`);limits.push(40);}
    if(path==="assistant/voice"){keys.push(`account:${s.account}:voice`);limits.push(15);}
    if(path==="assistant/icon"){keys.push(`account:${s.account}:icon`);limits.push(120);}
    const limited=path==="logout"?null:await requestLimit(keys,limits);if(limited)return limited;
    const b = M === "GET" ? {} : await readBody(req, (path === "assistant/chat" || path === "assistant/voice" || path === "transfers/read-page" || path === "transfers/pages" || /^transfers\/pages\/[0-9a-f-]{36}$/.test(path) || path === "receipt-papers" || path === "kitchen-log" || /^messages\/(rozha|yunis|ahmad)$/.test(path) || /^receipts\/[0-9a-f-]{36}\/paper$/.test(path) || /^recipes\/[0-9a-f-]+\/photos$/.test(path)) ? 4_400_000 : MAX_BODY_BYTES);
    if (path === "whats-new/countdown") return await whatsNewCountdown(s, M, b);
    let m: RegExpMatchArray | null;

    if (path === "recipes" || path.startsWith("recipes/") || path === "recipe-ingredients" || path.startsWith("recipe-ingredients/")) {
      if (!can(s,"recipes")) return fail("forbidden",403);
      return await recipesRoute({db,json,fail,account:s.account,device:s.deviceId},M,path,b);
    }
    if (path.startsWith("recipe-categories/")) return fail("not_found",404);
    // Ahmad's Stock tab (minibar.ts): the items Rozh picked for him, with what is in Main Storage.
    if (path === "minibar") {
      if (M === "GET") {
        if (s.account !== "ahmad" && !rozha) return fail("forbidden", 403);
        try { return json(await minibarStock(db, { hints: rozha })); } catch { return fail("load_failed", 503); }
      }
      if (M === "PUT") {
        if (!rozha) return fail("forbidden", 403);
        const ids = Array.isArray(b.itemIds) ? [...new Set(b.itemIds.filter((x: unknown) => typeof x === "string" && x.length > 0 && x.length <= 120))] as string[] : null;
        if (!ids || ids.length > MINIBAR_MAX) return fail("invalid_input");
        const known = ids.length ? await app("items").select("id").in("id", ids) : { data: [], error: null };
        if (known.error) return fail("load_failed", 503);
        const keep = new Set((known.data ?? []).map((r: any) => r.id));
        return (await saveMinibar(db, ids.filter((x) => keep.has(x)))) ? json(await minibarStock(db, { hints: true }).catch(() => ({ items: [], at: null }))) : fail("save_failed", 500);
      }
      return fail("not_found", 404);
    }
    if (s.account === "ahmad" && !can(s,"order") && /^(draft|orders|me\/pins)(\/|$)/.test(path)) return fail("forbidden",403);
    if (s.account === "ahmad" && !can(s,"order") && !can(s,"history") && path.startsWith("streak")) return fail("forbidden",403);
    if (s.account === "ahmad" && !can(s,"order") && !can(s,"manage") && /^(items|suppliers|units)(\/|$)/.test(path)) return fail("forbidden",403);
    if (M === "GET" && path === "bootstrap") return json(await bootstrap(s));
    // Rico's invoice research card: how far Rico on the Mac is, and the answer (rico-research.ts).
    if (path.startsWith("rico-research/")) return (await researchRoute({ db, json, fail }, M, path, s.account)) ?? fail("not_found", 404);
    if (path === "rr-invoices" || path === "rico-prices" || path === "fx" || path.startsWith("admin/rr-reader")) {
      return (await rrReaderRoute({ db, json, fail }, req, M, path, { account: s.account, rozha, can: (role: string) => can(s, role) })) ?? fail("not_found", 404);
    }
    // Watching Rico from a device that isn't his Mac: his screen comes through the server (rico-frames.ts).
    if (M === "POST" && path === "rico/watch/remote") {
      if (!rozha) return fail("forbidden", 403);
      const limited = await requestLimit([`account:${s.account}:remote_watch`], [900]); if (limited) return limited;
      return await remoteWatch({ db, json, fail }, await readBody(req, 2_000));
    }
    if (M === "POST" && path === "rico/watch") {
      if (!rozha) return fail("forbidden", 403);
      const limited = await requestLimit([`account:${s.account}:local_watch`], [12]); if (limited) return limited;
      const secret = Deno.env.get("RICO_HELPER_TOKEN") ?? "";
      return secret.length >= 24 ? json(await issueWatchTicket(secret)) : fail("watch_unavailable", 503);
    }
    if (path === "receipts-settings/telegram") {
      if (!rozha) return fail("forbidden", 403);
      if (M === "GET") return json(await telegramStatus(db));
      if (M === "POST") { const r = await telegramLink(db, s.account, `${SUPABASE_URL}/functions/v1/api`); return r.error ? fail(r.error, 503) : json(r); }
    }
    // Check now: Rico reads Ricotta Restaurant's suppliers, zones, items and units straight away (the
    // same read he makes every 10 minutes). Only reads; one at a time.
    if (M === "POST" && path === "rico/check-now") {
      if (!can(s, "receipts") && !can(s, "transfers")) return fail("forbidden", 403);
      const limited = await requestLimit(["check-now:" + s.account], [30]); if (limited) return limited;
      const r = await askSync(db, s.account);
      return r.error ? json({ error: r.error, helper: r.helper }, 409) : json(r.helper);
    }
    if (path === "receipts" || path === "receipts-settings" || path === "receipts-stable" || path === "receipts-settings/rico" || path === "receipts-activity" || path.startsWith("receipts/") || path === "receipt-papers" || path.startsWith("receipt-papers/")) {
      if (!can(s, "receipts")) return fail("forbidden", 403);
      return (await receiptsRoute({ db, json, fail, account: s.account, rozha, q: new URL(req.url).searchParams }, M, path, b)) ?? fail("not_found", 404);
    }
    // People reach each other through Rico: messages and order requests (rico-people.ts).
    // Order links: only accounts with the Order screen make or open them.
    if ((path === "order-links" || path.startsWith("order-links/")) && !can(s, "order")) return fail("forbidden", 403);
    // A zone's handwritten page, read by the AI as suggestions for Smart Transfer (transfer-pages.ts).
    if (path === "transfers/pages" || path === "transfers/session" || path.startsWith("transfers/pages/")) {
      if (!can(s, "transfers")) return fail("forbidden", 403);
      return (await transferPagesRoute({ db, json, fail, account: s.account, limit: requestLimit }, M, path, b)) ?? fail("not_found", 404);
    }
    if (M === "POST" && path === "transfers/read-page") {
      if (!can(s, "transfers")) return fail("forbidden", 403);
      const limited = await requestLimit([`account:${s.account}:read-page`], [40]); if (limited) return limited;
      const out = await readTransferPage(db, b);
      return "error" in out ? fail(out.error, out.status) : json(out);
    }
    // Rico working the app for the person: one next step from what is on their screen (rico-app.ts).
    if (M === "POST" && path === "assistant/app-step") {
      const limited = await requestLimit([`account:${s.account}:app-step`], [240]); if (limited) return limited;
      const out = await appStep(db, b);
      return "error" in out ? fail(out.error, out.status) : json(out);
    }
    if (path === "messages" || path.startsWith("messages/")) {
      return (await messagesRoute({ db, json, fail, account: s.account, limit: requestLimit, q: new URL(req.url).searchParams }, M, path, b)) ?? fail("not_found", 404);
    }
    if (path === "screen-notes" || path.startsWith("screen-notes/") || path === "order-requests" || path.startsWith("order-requests/") || path === "order-links" || path.startsWith("order-links/")) {
      return (await peopleRoute({ db, json, fail, account: s.account, limit: requestLimit }, M, path, b)) ?? fail("not_found", 404);
    }
    // This person's own phone number, linked with a code (phone-link.ts).
    if (path === "phone" || path.startsWith("phone/")) {
      if (M === "POST" && path === "phone/code") { const limited = await requestLimit([`account:${s.account}:phone_code`], [3]); if (limited) return limited; }
      if (M === "POST" && path === "phone/verify") { const limited = await requestLimit([`account:${s.account}:phone_verify`], [10]); if (limited) return limited; }
      return (await phoneRoute({ db, json, fail, account: s.account }, M, path, b)) ?? fail("not_found", 404);
    }
    // Other apps and websites Rico may use (Rozh only; connections.ts).
    if (path === "connections" || path.startsWith("connections/") || path === "google/start") {
      return (await connectionsRoute({ db, json, fail, account: s.account, rozha }, M, path, b)) ?? fail("not_found", 404);
    }
    // Stock (read only): for whoever makes receipts or transfers.
    if (path === "rico/shift") {
      const result = await shiftRoute(db,s.account,M,b,can(s,"transfers") || can(s,"receipts"),can(s,"receipts"));
      return json(result.body,result.status);
    }
    if (M === "GET" && path === "stock") {
      if (!can(s, "transfers") && !can(s, "receipts")) return fail("forbidden", 403);
      return json(await stockView(db));
    }
    // Order levels: warn below, always keep, and the orders they lead to (order-levels.ts).
    if (path === "order-levels" || path.startsWith("order-levels/")) {
      if (!can(s, "order") && !can(s, "manage")) return fail("forbidden", 403);
      return (await orderLevelsRoute({ db, json, fail, account: s.account, canEdit: can(s, "catalog"), later,
        log: (type, name, fields) => app("audit_events").insert({ id: crypto.randomUUID(), actor: s.account, device_id: s.deviceId, action: "edit", entity_type: type, entity_name: name, payload: { by: accountName(s.account), fields, source: "server" } }) }, M, path, b)) ?? fail("not_found", 404);
    }
    // Price rises, a cheaper supplier, supplier scores (price-watch.ts).
    if (M === "GET" && path === "price-watch") {
      if (!can(s, "receipts")) return fail("forbidden", 403);
      return json(await priceWatch(db));
    }
    // Waste and staff meals: recorded here now, written in Ricotta Restaurant later (kitchen-log.ts).
    if (path === "kitchen-log" || path.startsWith("kitchen-log/")) {
      if (!can(s, "waste")) return fail("forbidden", 403);
      return (await kitchenLogRoute({ db, json, fail, account: s.account, rozha, q: new URL(req.url).searchParams }, M, path, b)) ?? fail("not_found", 404);
    }
    if (path === "transfers" || path.startsWith("transfers/")) {
      if (!can(s, "transfers")) return fail("forbidden", 403);
      return (await transfersRoute({ db, json, fail, account: s.account, rozha, q: new URL(req.url).searchParams }, M, path, b)) ?? fail("not_found", 404);
    }
    if (M === "POST" && path === "rico/orders/review-send") {
      if (!isRozha(s)) return fail("forbidden", 403);
      const limited = await requestLimit([`account:${s.account}:owner_order_review`], [12]);
      return limited ?? await reviewDraftOrder(s, b);
    }
    if (M === "GET" && path === "draft") return json(await readDraft(s.account));
    if (M === "PUT" && path === "draft") {
      const changes = b.changes;
      if (!Array.isArray(changes) || changes.length > 2000 || new Set(changes.map((c: any) => c?.itemId)).size !== changes.length || changes.some((c: any) =>
        !c || typeof c.itemId !== "string" || !c.itemId.length || c.itemId.length > 200 || !validQuantity(c.before,true) || !validQuantity(c.after,true) || c.before < 0 || c.after < 0 || c.before > 99999 || c.after > 99999)) return fail("invalid_draft");
      const units = b.units ?? null;
      if (units !== null && (typeof units !== "object" || Array.isArray(units) || Object.keys(units).length > 2000 || Object.entries(units).some(([k, v]) => k.length > 200 || !(v === null || (typeof v === "string" && v.length <= 200))))) return fail("invalid_draft");
      const { data, error } = units ? await db.rpc("app_internal_draft_units", { p_account: s.account, p_changes: changes, p_units: units })
        : await db.rpc("app_internal_patch_draft", { p_account: s.account, p_changes: changes });
      if (error) return fail("draft_save_failed", 503);
      return json(units ? data : { ...data, units: (await readDraft(s.account)).units }, data?.conflicts?.length ? 409 : 200);
    }
    if (M === "POST" && path === "logout") {
      const { error } = await db.rpc("app_internal_logout", { p_session: s.id, p_device: s.deviceId });
      return error ? fail("logout_failed", 503) : ok();
    }
    if (M === "PUT" && path === "me/pins") {
      const ids = Array.isArray(b.itemIds) ? [...new Set(b.itemIds.map((id: unknown) => text(id, 120)).filter(Boolean))] : null;
      if (!ids || ids.length > 60) return fail("invalid_pins");
      const { error } = await app("accounts").update({ pins: ids, updated_at: nowIso() }).eq("id", s.account);
      return error ? fail("save_failed", 500) : ok();
    }

    // Admin > Server: the database's and the photo files' sizes against the free plan's limits.
    if (M === "GET" && path === "admin/server") {
      if (!rozha) return fail("forbidden", 403);
      const [dbSize, files] = await Promise.all([db.rpc("app_internal_db_size"), db.rpc("app_internal_files_size")]);
      return json({ dbBytes: Number(dbSize.data) || 0, filesBytes: Number(files.data) || 0, dbLimit: 500 * 1048576, filesLimit: 1073741824 });
    }
    if (M === "GET" && path === "admin/diagnostics") {
      if (!rozha) return fail("forbidden",403);
      const started=performance.now();
      const {data,error}=await db.rpc("app_internal_diagnostics",{p_actor:s.account});
      return error ? fail("diagnostics_unavailable",503) : json({...data,latencyMs:Math.round(performance.now()-started)});
    }
    if (path.startsWith("admin/") && !rozha) return fail("forbidden", 403);
    if (M === "GET" && path === "admin/security") {
      const prints = await loginFingerprints(req);
      const { data, error } = await db.rpc("app_internal_security_summary", { p_actor: s.account, p_global: prints[1], p_window_seconds: LOGIN_WINDOW_MS / 1000, p_global_limit: MAX_GLOBAL_FAILED_LOGINS });
      return error ? fail("security_unavailable", 503) : json(data);
    }
    if (M === "POST" && path === "admin/security/unlock") {
      const { data, error } = await db.rpc("app_internal_unlock_signin", { p_actor: s.account, p_window_seconds: LOGIN_WINDOW_MS / 1000, p_device: s.deviceId });
      return error ? fail("save_failed", 500) : json({ ok: true, cleared: data });
    }
    if (M === "GET" && path === "admin/problems") return json(await adminProblems());
    if (M === "GET" && path === "admin/overview") {
      try { return json(await adminOverview()); } catch { return fail("overview_unavailable", 503); }
    }
    if (M === "POST" && path === "admin/problems/resolve") {
      const ids = Array.isArray(b.ids) ? [...new Set(b.ids.filter((x: unknown) => Number.isSafeInteger(x) && Number(x) > 0))] : [];
      if (!ids.length || ids.length > 300) return fail("invalid_input");
      const { error } = await app("problem_reports").update({ resolved_at: nowIso() }).in("id", ids).is("resolved_at", null);
      return error ? fail("save_failed", 500) : ok();
    }
    if (M === "DELETE" && path === "admin/problems") {
      const { error } = await app("problem_reports").delete().not("resolved_at", "is", null);
      return error ? fail("delete_failed", 500) : ok();
    }
    if (M === "GET" && path === "admin/usage") {
      const { data, error } = await db.rpc("app_internal_usage_summary", { p_actor: s.account });
      return error ? fail("usage_unavailable", 503) : json(data);
    }
    // Admin, Stock names: problems in Ricotta Restaurant's item names and the names to copy (stock-names.ts).
    if (M === "GET" && path === "admin/stock-names") return json(await stockNames(db));
    if (M === "POST" && path === "admin/stock-names/check") {
      const limited = await requestLimit([`account:${s.account}:stocknames`], [3]); if (limited) return limited;
      const r: any = await checkStockNames(db);
      return r.error ? fail(r.error, r.error === "no_names" ? 409 : 503) : json(r);
    }
    if (M === "GET" && path === "admin/rico") return json(await adminRico());
    if (M === "GET" && path === "admin/ai") return json(await adminAi(db));
    if (M === "GET" && path === "rico/orders") {
      if (!rozha) return fail("forbidden", 403);
      const { data, error } = await db.from("app_rico_orders").select("id,created_at,supplier_name,lines,reason,status,error,test")
        .order("created_at", { ascending: false }).limit(100);
      return error ? fail("rico_orders_unavailable", 503) : json({ ready: whatsappReady(), orders: data ?? [] });
    }
    if (M === "GET" && path === "admin/roles") {
      const people = ["yunis", "ahmad"] as const;
      // The optional label must not make access management unavailable while the migration rolls out.
      const named = await app("accounts").select("id,roles,role_label").in("id", people);
      const result = named.error?.code === "42703" || named.error?.code === "PGRST204"
        ? await app("accounts").select("id,roles").in("id", people) : named;
      if (result.error) return fail("roles_unavailable", 503);
      const find = (id: string) => result.data?.find((a: {id: string}) => a.id === id);
      const label = (id: string) => {
        const person = find(id);
        return person && "role_label" in person && typeof person.role_label === "string" ? person.role_label : null;
      };
      return json({ roles: ROLES, yunis: rolesOf("yunis", find("yunis")?.roles), ahmad: rolesOf("ahmad", find("ahmad")?.roles),
        roleNames: { yunis: label("yunis"), ahmad: label("ahmad") }, roleNamesEditable: !named.error, standard: false });
    }
    if (M === "PUT" && path === "admin/roles/name") {
      // Label only: authorization still checks the account ID and the independent permissions list.
      if (!["yunis", "ahmad"].includes(b.account) || (b.name !== null && typeof b.name !== "string")) return fail("invalid_input");
      const name = typeof b.name === "string" ? b.name.normalize("NFC").trim() : null;
      if (name !== null && ([...name].length > 40 || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .&'’()\/-]*$/u.test(name) ||
        /^(?:admin(?:istrator)?|بەڕێوەبەر|المشرف|مسؤول النظام)$/iu.test(name))) return fail("invalid_role_name");
      const { data, error } = await db.rpc("app_internal_set_role_label", { p_actor: s.account, p_account: b.account, p_label: name, p_device: s.deviceId });
      return error ? fail("save_failed", 503) : json({ name: typeof data === "string" ? data : null });
    }
    if (M === "PUT" && path === "admin/roles") {
      const roles = Array.isArray(b.roles) ? b.roles : null;
      if (!["yunis","ahmad"].includes(b.account) || !roles || roles.length > ROLES.length || roles.some((r: unknown) => typeof r !== "string" || !ROLES.includes(r)) || new Set(roles).size !== roles.length) return fail("invalid_input");
      const { data, error } = await db.rpc("app_internal_set_roles", { p_actor: s.account, p_account: b.account, p_roles: roles, p_device: s.deviceId });
      return error ? fail("save_failed", 500) : json({ roles: rolesOf(b.account, data) });
    }
    if (M === "POST" && path === "problems") {
      const reports = cleanProblems(b.reports);
      if (!reports) return fail("invalid_input");
      const { data, error } = await db.rpc("app_internal_report_problems", { p_reports: reports, p_account: s.account, p_device: s.deviceId || `__session:${s.id}`, p_label: deviceLabel(req), p_version: appVersion(req) });
      return error ? fail("save_failed", 500) : json({ ok: true, kept: data });
    }
    if (M === "GET" && path === "reports/catalog") {
      if (!can(s, "exports")) return fail("forbidden", 403);
      const { data, error } = await db.rpc("app_internal_catalog_report", { p_from: monthStart() });
      return error ? fail("report_unavailable", 503) : json(data);
    }
    // Yunis's roles: every route that reads or changes something he may be without is checked here.
    const catalogWrite = (M === "PUT" || M === "DELETE") && /^(?:suppliers|items|units)\/[^/]+$/.test(path)
      || (M === "PUT" && (path.startsWith("supplier-order/") || path === "items/aliases")) || (M === "POST" && path === "items/restore");
    if (catalogWrite && !can(s, "catalog")) return fail("forbidden", 403);
    if ((M === "POST" && path === "orders" && !can(s, "send")) || (path === "months" && !can(s, "history"))
      || (path === "activity" && !can(s, "record"))
      || ((path.startsWith("assistant/") || path.startsWith("rico-chats") || path === "streak/recover") && !can(s, "assistant"))) return fail("forbidden", 403);
    if (M === "POST" && path === "items/restore") {
      if (typeof b.undoId!=="string" || !/^[a-f0-9-]{36}$/.test(b.undoId)) return fail("invalid_input");
      const {data,error}=await db.rpc("app_internal_item_undo",{p_id:b.undoId,p_actor:s.account,p_device:s.deviceId,p_restore:true});
      return error ? fail("save_failed",503) : json(data,data?.error?409:200);
    }

    // Catalog (every account with the catalog role)
    if (M === "PUT" && (m = path.match(/^supplier-order\/([^/]{1,120})$/))) {
      const supplierId = decodeURIComponent(m[1]);
      const itemIds = Array.isArray(b.itemIds) ? b.itemIds.map((id: unknown) => text(id, 120)) : null;
      if (!itemIds || itemIds.length > 500 || itemIds.some((id: string) => !id) || new Set(itemIds).size !== itemIds.length) return fail("invalid_order");
      const { data, error } = await db.rpc("app_internal_set_item_order", { p_supplier_id: supplierId, p_item_ids: itemIds });
      if (error || data !== true) return fail("invalid_order");
      return ok();
    }
    if (M === "PUT" && path === "items/aliases") {
      const entries=b.entries;
      if(!Array.isArray(entries) || !entries.length || entries.length>200 || new Set(entries.map((r:any)=>r?.itemId)).size!==entries.length || entries.some((r:any)=>!r || typeof r.itemId!=="string" || !r.itemId || r.itemId.length>120 || [r.before,r.aliases].some(v=>!Array.isArray(v) || v.length>12 || v.some((a:unknown)=>typeof a!=="string" || !a.trim() || a.length>120)))) return fail("invalid_input");
      const {data,error}=await db.rpc("app_internal_set_aliases",{p_entries:entries,p_actor:s.account,p_device:s.deviceId});
      if(error)return fail("save_failed",500);
      return data?.conflicts?.length ? json(data,409) : json(data);
    }
    // Linking ordering items to stock items (Manage, edit an item). The list of stock items to choose
    // from, with Main Storage amounts; and saving one link. When the names don't match (the same rule
    // the app uses, _shared/stock-link.js) the link is refused unless the person was warned and said
    // link anyway ({anyway: true}). Never linked by anyone but a person.
    if (M === "GET" && path === "items/stock-options") {
      if (!can(s, "catalog")) return fail("forbidden", 403);
      const cat = await readStockCatalog();
      const L = (globalThis as any).RicottaStockLink;
      // Amounts only for people who can open Stock; everyone else who edits items gets the names.
      const amounts = can(s, "transfers") || can(s, "receipts");
      // What helps pick the right one besides the name: its units, whether it is ever delivered, and
      // who delivered it (stock-link.js rank()).
      const from = cat ? await stockSuppliers() : new Map();
      const bought = cat?.history?.p ?? {};
      return json({ at: cat?.at ?? null, items: (cat?.titems ?? []).filter((t: any) => t?.name && String(t.name).trim() !== "-").map((t: any) => {
        const hints: any = { units: [t.buy?.name, t.count?.name].filter((u: any) => typeof u === "string" && u), bought: Number(bought?.[t.name]?.n) || 0 };
        if (from.has(t.name)) hints.from = from.get(t.name);
        return amounts ? { name: t.name, ...L.amount(t), ...hints } : { name: t.name, ...hints };
      }) });
    }
    if (M === "PUT" && (m = path.match(/^items\/([^/]{1,120})\/stock$/))) {
      if (!can(s, "catalog")) return fail("forbidden", 403);
      const id = decodeURIComponent(m[1]);
      // {stockItems: [names]} (several, first one first) or the older {stockItem: name | null}.
      const raw = Array.isArray(b.stockItems) ? b.stockItems : b.stockItem === null ? [] : typeof b.stockItem === "string" ? [b.stockItem] : null;
      if (!raw || raw.length > 20 || raw.some((n: unknown) => typeof n !== "string" || !n.length || n.length > 200)) return fail("invalid_input");
      const want: string[] = [...new Set(raw as string[])];
      const { data: item, error } = await app("items").select("id,name,aliases,stock_item,stock_items").eq("id", id).maybeSingle();
      if (error) return fail(error.code === "42703" ? "not_ready" : "save_failed", error.code === "42703" ? 503 : 500);
      if (!item) return fail("gone", 409);
      const L = (globalThis as any).RicottaStockLink;
      const before: string[] = L.linksOf(item);
      let stock: any = null, mismatch = false;
      if (want.length) {
        const cat = await readStockCatalog();
        const byName = new Map((cat?.titems ?? []).map((t: any) => [t?.name, t]));
        if (want.some((n) => !byName.has(n))) return fail("stock_item_unknown", 422);
        // A name that doesn't match is linked only after the app warned (anyway: true, or the list of those names).
        const odd = want.filter((n) => !before.includes(n) && !L.matches({ name: item.name, aliases: item.aliases ?? [] }, n));
        const ok = b.anyway === true || (Array.isArray(b.anyway) && odd.every((n) => b.anyway.includes(n)));
        mismatch = odd.length > 0;
        if (mismatch && !ok) return fail("names_dont_match", 422);
        stock = stockFor(want, byName as Map<string, any>, await stockUsage(cat?.titems ?? []).catch(() => new Map()), cat?.at ?? null);
      }
      if (before.join("\n") !== want.join("\n")) {
        const { error: upError } = await app("items").update({ stock_item: want[0] ?? null, stock_items: want, updated_at: nowIso() }).eq("id", id);
        if (upError) return fail("save_failed", 500);
        const { error: logError } = await app("audit_events").insert({ id: crypto.randomUUID(), actor: s.account, device_id: s.deviceId, action: "edit", entity_type: "item", entity_name: item.name,
          payload: { by: accountName(s.account), fields: [{ k: "stock", from: before.join(" + "), to: want.join(" + ") }], source: "server", ...(mismatch ? { mismatch: true } : {}) } });
        if (logError) console.error("stock_link_audit_failed");
        // Other stock items: the low stock alert starts over (and alerts now if it is already low).
        later(relinkedLowStock(db, id));
      }
      return json({ ok: true, stockItem: want[0] ?? null, stockItems: want, stock });
    }
    // Low stock alert of one item (Manage): {level} in the linked stock item's counting format, or null
    // for none. At or below it, the item shows yellow and Rozh and Yunis get one alert (low-stock.ts).
    if (M === "PUT" && (m = path.match(/^items\/([^/]{1,120})\/low-alert$/))) {
      if (!can(s, "catalog")) return fail("forbidden", 403);
      const id = decodeURIComponent(m[1]);
      const L = (globalThis as any).RicottaStockLink;
      const level = b.level === null ? null : L.lowLevel(b.level);
      if (level === null && b.level !== null) return fail("invalid_input");
      const { data: item, error } = await app("items").select("id,name,stock_item,low_alert").eq("id", id).maybeSingle();
      if (error) return fail(error.code === "42703" ? "not_ready" : "save_failed", 503);
      if (!item) return fail("gone", 409);
      if (level !== null && !item.stock_item) return fail("not_linked", 422);
      const before = item.low_alert === null || item.low_alert === undefined ? null : Number(item.low_alert);
      if (before !== level) {
        // A new level starts over: it alerts again (at once when the stock is already that low).
        const { error: upError } = await app("items").update({ low_alert: level, low_alerted_at: null }).eq("id", id);
        if (upError) return fail("save_failed", 503);
        const { error: logError } = await app("audit_events").insert({ id: crypto.randomUUID(), actor: s.account, device_id: s.deviceId, action: "edit", entity_type: "item", entity_name: item.name,
          payload: { by: accountName(s.account), fields: [{ k: "lowAlert", from: before === null ? "" : String(before), to: level === null ? "" : String(level) }], source: "server" } });
        if (logError) console.error("low_alert_audit_failed");
        if (level !== null) later(checkLowStock(db, { ids: [id] }));
      }
      return json({ ok: true, lowAlert: level });
    }
    if ((m = path.match(/^(suppliers|items|units)\/([^/]{1,120})$/))) {
      const table = m[1], id = decodeURIComponent(m[2]);
      // Units are shared by Order and Recipes: only Rozh and Yunis add, change or delete them.
      if ((M === "PUT" || M === "DELETE") && table === "units" && s.account !== "rozha" && s.account !== "yunis") return fail("forbidden", 403);
      if (M === "PUT" || M === "DELETE") {
        if (M === "DELETE" && table === "items") {
          const {data,error}=await db.rpc("app_internal_item_undo",{p_id:id,p_actor:s.account,p_device:s.deviceId,p_restore:false});
          return error ? fail("delete_failed",503) : json(data,data?.error?409:200);
        }
        const row = M === "PUT" ? catalogRow(table, id, b) : null;
        if (M === "PUT" && !row) return fail("invalid_input");
        const { error } = await db.rpc("app_internal_catalog_change", { p_table: table, p_id: id, p_row: row, p_actor: s.account, p_device: s.deviceId });
        if (error && /catalog_gone/.test(String(error.message))) return fail("gone", 409);
        return error ? fail(M === "DELETE" ? "delete_failed" : "save_failed", 500) : ok();
      }
    }

    // Orders
    if (M === "POST" && path === "orders") return await saveOrder(s, b);
    if (M === "DELETE" && (m = path.match(/^orders\/([^/]{1,160})$/))) {
      // Sent orders are the kitchen's paper trail, and only Rozh removes them (Yunis asks her). She
      // may undo her own for 15 minutes; any other takes her PIN. A wrong PIN counts as a failed
      // sign-in (the same limits), and the database checks the rules again.
      if (!rozha) return fail("forbidden", 403);
      const id = decodeURIComponent(m[1]);
      if (b.pin !== undefined) {
        if (!/^\d{6}$/.test(String(b.pin))) return fail("wrong_pin", 403);
        const attempt = await reserveLogin(await loginFingerprints(req));
        if (!attempt) return fail("too_many_attempts", 429);
        const { data: good, error } = await db.rpc("app_internal_check_account_pin", { p_account: "rozha", p_pin: String(b.pin) });
        if (error) throw new Error("credential_check_unavailable");
        if (good !== true) return fail("wrong_pin", 403);
        await completeAttempt(attempt);
      } else {
        const { data: order, error } = await app("orders").select("created_by,created_at").eq("id", id).maybeSingle();
        if (error) return fail("delete_failed", 500);
        if (order && (order.created_by !== s.account || Date.parse(order.created_at) < Date.now() - UNDO_MS)) return fail("pin_required", 403);
      }
      const { error } = await db.rpc("app_internal_delete_order", { p_id: id, p_actor: s.account, p_device: s.deviceId });
      if (error) return /forbidden/i.test(String(error.message)) ? fail("forbidden", 403) : fail("delete_failed", 500);
      return json({ ok: true, streak: await readStreak().catch(() => null) });
    }

    // The kitchen streak
    if (M === "GET" && path === "streak") return json(await readStreak());
    if (M === "POST" && path === "streak/recover") {
      const { data, error } = await db.rpc("app_internal_streak_recover", { p_today: baghdadDay() });
      if (error) return fail("save_failed", 500);
      if (!data?.ok) return fail(String(data?.reason || "nothing_to_recover"), 409);
      return json({ ok: true, streak: await readStreak() });
    }

    // The month archive
    if (M === "GET" && path === "months") return json(await listMonths());

    // Settings are the account's own: both of its phones share them.
    // Profiles (2026-12-11): everyone's name and photo version, for the avatars shown across the app.
    if (M === "GET" && path === "people") return json(await readPeople());
    // Rico is on the team too (2026-12-15): his recent work is what he did in Ricotta Restaurant for people.
    if (M === "GET" && path === "people/rico/summary") {
      const recent = async (kind: string, query: any, column: string) => {
        const { data, error } = await query.order(column, { ascending: false }).limit(8);
        if (error) throw error;
        return data.filter((row: any) => row[column]).map((row: any) => ({ kind, at: row[column], for: row.created_by ?? null }));
      };
      const [receipts, transfers] = await Promise.all([
        can(s,"receipts") ? recent("RicoReceipt", app("rr_receipts").select("saved_at,created_by").eq("status","saved").eq("mode","real"), "saved_at") : [],
        can(s,"transfers") ? recent("RicoTransfer", app("rr_transfers").select("moved_at,created_by").eq("status","moved").eq("mode","real"), "moved_at") : [],
      ]);
      const tasks = [...receipts, ...transfers].sort((a,b) => Date.parse(b.at)-Date.parse(a.at)).slice(0,8);
      return json({ role: null, seconds: 0, since: null, tasks });
    }
    const profile = /^people\/(rozha|yunis|ahmad)\/summary$/.exec(path);
    if (M === "GET" && profile) {
      const who = profile[1];
      // Return only account totals and task types. Device details stay in Admin.
      const recent = async (kind: string, query: any, column: string) => {
        const { data, error } = await query.order(column, { ascending: false }).limit(6);
        if (error) throw error;
        return data.filter((row: any) => row[column]).map((row: any) => ({ kind, at: row[column] }));
      };
      const [person, days, orders, receipts, transfers] = await Promise.all([
        app("accounts").select("role_label,roles").eq("id", who).single(),
        readAll(() => app("usage_time").select("day,seconds").eq("account", who).order("day").order("device_id")),
        can(s,"history") ? recent("Order", app("orders").select("sent_at").eq("sent_by", who).eq("status","sent"), "sent_at") : [],
        can(s,"receipts") ? recent("Receipt", app("rr_receipts").select("saved_at").eq("created_by", who).eq("status","saved").eq("mode","real"), "saved_at") : [],
        can(s,"transfers") ? recent("Transfer", app("rr_transfers").select("moved_at").eq("created_by", who).eq("status","moved").eq("mode","real"), "moved_at") : []
      ]);
      if (person.error) return fail("load_failed", 503);
      const tasks = [...orders, ...receipts, ...transfers].sort((a,b) => Date.parse(b.at)-Date.parse(a.at)).slice(0,6);
      return json({role: person.data.role_label, access: rolesOf(who, person.data.roles), seconds: days.reduce((total,row)=>total+Number(row.seconds),0),
        since: days[0]?.day ?? null, tasks});
    }
    const ph = /^people\/(rozha|yunis|ahmad)\/photo$/.exec(path);
    if (M === "GET" && ph) {
      const { data, error } = await app("accounts").select("photo,photo_v").eq("id", ph[1]).maybeSingle();
      if (error) return fail("load_failed", 503);
      return json({ photo: data?.photo ?? null, v: data?.photo_v ?? 0 });
    }
    // My own name (empty: back to the standard one) and photo (a 256 x 256 JPEG; null removes it).
    if (M === "PUT" && path === "me/profile") {
      const patch: Record<string, unknown> = {};
      if (Object.hasOwn(b, "name")) {
        if (b.name !== null && typeof b.name !== "string") return fail("invalid_input");
        const name = typeof b.name === "string" ? b.name.normalize("NFC").replace(/\s+/g, " ").trim() : "";
        if (name && ([...name].length > 30 || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'’-]*$/u.test(name))) return fail("invalid_name");
        patch.display_name = name || null;
      }
      // A few words about the person, seen by the team.
      if (Object.hasOwn(b, "bio")) {
        if (b.bio !== null && typeof b.bio !== "string") return fail("invalid_input");
        const bio = typeof b.bio === "string" ? b.bio.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n]/gu, "").replace(/\n{3,}/g, "\n\n").trim() : "";
        if ([...bio].length > 160) return fail("invalid_input");
        patch.bio = bio || null;
      }
      if (Object.hasOwn(b, "photo")) {
        const photo = b.photo;
        if (photo !== null && (typeof photo !== "string" || photo.length > 120000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo))) return fail("invalid_photo");
        patch.photo = photo;
      }
      if (!Object.keys(patch).length) return fail("invalid_input");
      const limited = await requestLimit([`account:${s.account}:profile`], [30]); if (limited) return limited;
      if ("photo" in patch) {
        const { data: cur, error: readError } = await app("accounts").select("photo_v").eq("id", s.account).maybeSingle();
        if (readError || !cur) return fail("save_failed", 500);
        patch.photo_v = (cur.photo_v ?? 0) + 1;
      }
      const { error } = await app("accounts").update({ ...patch, updated_at: nowIso() }).eq("id", s.account);
      if (error) return fail("save_failed", 500);
      return json((await readPeople())[s.account]);
    }
    // My own password: the current one first, then the new one.
    if (M === "PUT" && path === "me/pin") {
      const newPin = String(b.newPin ?? "");
      if (!/^\d{6}$/.test(newPin)) return fail("invalid_pin");
      if (isWeakPin(newPin)) return fail("weak_pin");
      const attempt = await reserveLogin(await loginFingerprints(req));
      if (!attempt) return fail("too_many_attempts", 429);
      const { data: result, error } = await db.rpc("app_internal_set_own_pin", { p_account: s.account, p_current: String(b.currentPin ?? ""), p_new: newPin, p_session: s.id });
      if (error) return fail("save_failed", 500);
      if (result === "wrong") return fail("wrong_pin", 403);
      // A new PIN that is already another person's or the recovery code stays a failed sign-in try,
      // so a phone left signed in can't keep trying new PINs until it finds someone else's. The answer
      // only says to pick another one, never whose it is.
      if (result === "duplicate") return fail("duplicate_pin");
      await completeAttempt(attempt);
      if (result === "same") return fail("same_pin");
      if (result !== "ok") return fail(result === "forbidden" ? "forbidden" : "save_failed", result === "forbidden" ? 403 : 500);
      return ok();
    }
    if (M === "PUT" && path === "settings") {
      const key = String(b.key ?? ""), value = b.value;
      if(key === "ricoInlineWindow" && !rozha) return fail("forbidden",403);
      if(s.account === "ahmad" && !can(s,"order") && ["showLastQty","compactRows","soundQty","soundSent","soundMilestone","soundUndo","milestones","pinnedSuppliers","swipe"].includes(key)) return fail("forbidden",403);
      if(s.account === "ahmad" && !can(s,"assistant") && ["ricoSheet","ricoStyle","ricoAutoStart","soundRico"].includes(key)) return fail("forbidden",403);
      // Only Rozh and Yunis can approve a transfer, so only they can send one that moves without asking.
      if(key === "tfAuto" && value === true && !["rozha","yunis"].includes(s.account)) return fail("forbidden",403);
      if(s.account === "ahmad" && !can(s,"transfers") && key === "tfAuto") return fail("forbidden",403);
      if(s.account === "ahmad" && !can(s,"manage") && key === "tables") return fail("forbidden",403);
      const ok_ = SETTING_KEYS.has(key) ? typeof value === "boolean"
        // The day "Off today" was chosen for screen notes (they show again the next day).
        : key === "notesOffDay" ? typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        : key === "filmsWatched" ? Array.isArray(value) && value.length <= 20 && value.every((x) => typeof x === "string" && /^[a-z]{1,20}$/.test(x))
        : key === "sideGlass" ? typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100
        : key === "stableSuppliers" ? can(s,"receipts") && value && typeof value === "object" && !Array.isArray(value)
          && Object.keys(value).length <= 500 && Object.entries(value).every(([k,v]) => k.length>0 && k.length<=200 && (v==="on" || v==="off"))
        : key === "pinnedSuppliers" ? Array.isArray(value) && value.length <= 30 && value.every((v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 120)
        // Her own keys for the Receipts and Transfers line shortcuts ({add:"Alt+KeyN", ...}); {} is the standard ones.
        : key === "keys" ? !!value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length <= 12
          && Object.entries(value).every(([k, v]) => ["sidebar", "unit_menu", "next", "add", "dup", "del", "unit", "up", "down", "yest"].includes(k) && typeof v === "string" && /^(Mod\+)?(Alt\+)?(Shift\+)?[A-Za-z0-9]{1,20}$/.test(v) && (k === "unit_menu" || k === "next" || /^(Mod|Alt)/.test(v)))
        : (SETTING_CHOICES[key] ?? []).includes(value);
      if (!ok_) return fail("invalid_input");
      const { data: me, error: readError } = await app("accounts").select("settings").eq("id", s.account).maybeSingle();
      if (readError || !me) return fail("save_failed", 500);
      const { error } = await app("accounts").update({ settings: { ...(me.settings ?? {}), [key]: value } }).eq("id", s.account);
      return error ? fail("save_failed", 500) : ok();
    }
    if (M === "PUT" && (m = path.match(/^admin\/ai\/(anthropic|gemini|groq)$/))) {
      if (!isRozha(s)) return fail("forbidden", 403);
      if (typeof b.enabled !== "boolean") return fail("invalid_input");
      const { error } = await app("ai_switches").upsert({ provider: m[1], enabled: b.enabled, updated_at: nowIso() });
      return error ? fail("save_failed", 500) : ok();
    }
    // Rico's rules: only someone Rico is on for. Each person deletes only their own (Rozh any), and a
    // rule reaches only its writer's Rico and, for Rozh's rules, everyone's (see assistant.ts).
    if (path.startsWith("rico-rules") && !can(s, "assistant")) return fail("forbidden", 403);
    // Memories: taught (written by the person) or learned (Rico picked it up). Each person sees their own,
    // and Rozh's taught ones, which reach everyone's Rico; Rozh sees all.
    if (path === "rico-rules" && M === "GET") {
      const { data, error } = await app("rico_rules").select("id,account,rule,source,created_at").order("created_at");
      return error ? fail("load_failed", 500)
        : json((data ?? []).filter((r: any) => isRozha(s) || r.account === s.account || (r.account === "rozha" && r.source !== "learned")));
    }
    if (path === "rico-rules" && M === "POST") {
      const rule = text(b.rule, 300);
      if (!rule) return fail("invalid_input");
      const saved = await saveMemory(db, s.account, rule, "taught");
      return saved.error === "too_many" ? fail("too_many", 409) : saved.error === "secret" ? fail("secret", 422) : saved.error ? fail("save_failed", 500) : ok();
    }
    // Routines: reminders and orders Rico prepares by itself (see _shared/routines.ts). Each person
    // manages their own; Rozh sees and can change all.
    if (path.startsWith("rico-routines") && !can(s, "assistant")) return fail("forbidden", 403);
    if (path === "rico-routines" && M === "GET") {
      let q = app("rico_routines").select("*").order("created_at");
      if (!isRozha(s)) q = q.eq("account", s.account);
      const { data, error } = await q;
      return error ? fail("load_failed", 500) : json((data ?? []).map((row: any) => ({
        ...toRoutine(row),
        ...(isRozha(s) && row.account === "rozha" && row.kind === "prepare_order" && typeof row.whatsapp_review === "boolean"
          ? { whatsappReviewReady: whatsAppReviewReady() } : {}),
      })));
    }
    if (path === "rico-routines" && M === "POST") {
      const c = cleanRoutine({ kind: b.kind, text: b.text, time: b.time, days: b.days, supplier_ids: b.supplierIds, run_at: b.runAt });
      if ("error" in c) return fail("invalid_input");
      if (c.value.kind === "prepare_order" && !can(s, "history")) return fail("forbidden", 403);
      const r = await saveRoutine(db, s.account, c.value);
      return r.error === "too_many" ? fail("too_many", 409) : r.error === "invalid_input" ? fail("invalid_input") : r.error ? fail("save_failed", 500) : json({ routine: r.routine });
    }
    if ((m = path.match(/^rico-routines\/([0-9a-f-]{36})\/whatsapp-review$/)) && M === "PUT") {
      if (!isRozha(s) || !can(s,"send")) return fail("forbidden", 403);
      if (!b || typeof b.enabled !== "boolean" || Object.keys(b).length !== 1) return fail("invalid_input");
      if (b.enabled && !whatsAppReviewReady()) return fail("review_not_enabled", 404);
      const { data: row, error: readError } = await app("rico_routines").select("*").eq("id", m[1]).eq("account", s.account).maybeSingle();
      if (readError) return fail("load_failed", 503);
      if (!row || row.kind !== "prepare_order" || row.run_at) return fail("not_found", 404);
      if (typeof row.whatsapp_review !== "boolean") return fail("review_not_enabled", 404);
      if (b.enabled && row.enabled !== true) return fail("schedule_changed", 409);
      if (row.whatsapp_review === b.enabled) return ok();
      const { data, error } = await app("rico_routines").update({ whatsapp_review: b.enabled, updated_at: nowIso() })
        .eq("id", row.id).eq("account",s.account).eq("updated_at",row.updated_at).select("id");
      return error ? fail("save_failed", 503) : data?.length ? ok() : fail("schedule_changed",409);
    }
    if ((m = path.match(/^rico-routines\/([0-9a-f-]{36})$/)) && (M === "PUT" || M === "DELETE")) {
      const owned = (q: any) => isRozha(s) ? q : q.eq("account", s.account);
      if (M === "DELETE") {
        const { data, error } = await owned(app("rico_routines").delete().eq("id", m[1])).select("id");
        return error ? fail("save_failed", 500) : data?.length ? ok() : fail("not_found", 404);
      }
      if (typeof b.enabled === "boolean" && Object.keys(b).length === 1) {
        const { data: routine, error: loadError } = await owned(app("rico_routines").select("*").eq("id", m[1])).maybeSingle();
        if (loadError) return fail("load_failed",503);
        if (!routine) return fail("not_found",404);
        const changes = { enabled:b.enabled, updated_at:nowIso(), ...(routine.whatsapp_review === true ? {whatsapp_review:false} : {}) };
        const { data, error } = await owned(app("rico_routines").update(changes).eq("id", m[1]).eq("updated_at",routine.updated_at)).select("id");
        return error ? fail("save_failed", 500) : data?.length ? ok() : fail("not_found", 404);
      }
      if (typeof b.text !== "string" || Object.keys(b).some(k => !["text", "time", "days", "runAt"].includes(k))) return fail("invalid_input");
      const { data: row, error: loadError } = await owned(app("rico_routines").select("*").eq("id", m[1])).maybeSingle();
      if (loadError) return fail("load_failed", 500);
      if (!row) return fail("not_found", 404);
      if (row.kind === "prepare_order" && !can(s, "history")) return fail("forbidden", 403);
      if (row.run_at ? typeof b.runAt !== "string" || "time" in b || "days" in b : typeof b.time !== "string" || !Array.isArray(b.days) || "runAt" in b) return fail("invalid_input");
      if (row.run_at && row.last_run_day) return fail("schedule_changed", 409);
      const c = cleanRoutine({ kind: row.kind, text: b.text, time: b.time, days: b.days, supplier_ids: row.supplier_ids, run_at: b.runAt });
      if ("error" in c) return fail("invalid_input");
      // New words: Rico writes the message again (the old one is dropped if he can't).
      const message = row.kind === "prepare_order" || sameWords(row.text, c.value.text) ? row.message ?? null : await reminderWords(db, c.value.text, row.kind);
      let q = owned(app("rico_routines").update({ ...c.value, message, updated_at: nowIso(), ...(row.whatsapp_review === true ? {whatsapp_review:false} : {}) }).eq("id", m[1]).eq("updated_at", row.updated_at));
      if (row.run_at) q = q.is("last_run_day", null);
      const { data, error } = await q.select("id");
      return error ? fail("save_failed", 500) : data?.length ? ok() : fail("schedule_changed", 409);
    }
    if ((m = path.match(/^rico-rules\/([0-9a-f-]{36})$/)) && M === "DELETE") {
      let q = app("rico_rules").delete().eq("id", m[1]);
      if (!isRozha(s)) q = q.eq("account", s.account);
      const { data: gone, error } = await q.select("id");
      // Someone else's rule (or one already gone) is not deleted, and says so.
      return error ? fail("delete_failed", 500) : !gone?.length ? fail("not_found", 404) : ok();
    }
    if (path === "admin/backups" && M === "GET") {
      if (!isRozha(s)) return fail("forbidden", 403);
      const { data, error } = await db.rpc("app_internal_list_backups");
      return error ? fail("load_failed", 500) : json(data ?? []);
    }
    if (path === "admin/backups/restore" && M === "POST") {
      if (!isRozha(s)) return fail("forbidden", 403);
      const day = String(b.day ?? "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return fail("invalid_input");
      // Her PIN is asked here, so a wrong one counts as a failed sign-in (the same limits as deleting an
      // order): a phone left signed in can't be used to guess it.
      if (!/^\d{6}$/.test(String(b.pin ?? ""))) return fail("wrong_pin", 403);
      const attempt = await reserveLogin(await loginFingerprints(req));
      if (!attempt) return fail("too_many_attempts", 429);
      const { data: good, error: pinError } = await db.rpc("app_internal_check_account_pin", { p_account: "rozha", p_pin: String(b.pin) });
      if (pinError) throw new Error("credential_check_unavailable");
      if (good !== true) return fail("wrong_pin", 403);
      await completeAttempt(attempt);
      const { data, error } = await db.rpc("app_internal_restore_backup", { p_day: day, p_actor: s.account, p_device: s.deviceId });
      if (error) return fail("save_failed", 500);
      return json(data, data?.error ? 404 : 200);
    }

    // Record
    if (M === "GET" && path === "activity") return json(await listActivity());

    // Devices
    if (M === "GET" && path === "devices") return json(await listDevices(s));
    if (M === "POST" && path === "devices/me") return await heartbeat(s, deviceLabel(req), appVersion(req), b.seconds, b.batch);
    if (M === "POST" && path === "devices/me/ack") {
      if (s.deviceId) {
        const { error } = await app("devices").update({ handled_command: text(b.commandId, 120) || null }).eq("id", s.deviceId).eq("account",s.account);
        if (error) return fail("ack_failed", 503);
      }
      return ok();
    }
    if (M === "POST" && path === "devices/command") return rozha ? await sendCommand(b) : fail("forbidden", 403);
    if (M === "GET" && path === "signals") {
      const q = new URL(req.url).searchParams, since = Number(q.get("since") ?? -1), wait = Number(q.get("wait") ?? 0);
      if (!Number.isSafeInteger(since) || since < -1 || !Number.isFinite(wait) || wait < 0) return fail("invalid_input");
      return json(await waitForSignals(since, Math.min(25, wait), req.signal));
    }

    // Admin
    if (M === "PUT" && path === "admin/pin") return rozha ? await changePin(req, s, b) : fail("forbidden", 403);

    // Who has seen this chat: only its own person may ask.
    if ((m = path.match(/^rico-chats\/([0-9a-f-]{36})\/seen$/)) && M === "GET") {
      const { data, error } = await db.from("app_rico_chats").select("id").eq("id", m[1]).eq("account", s.account).maybeSingle();
      if (error) return fail("load_failed", 503);
      return json({ seen: data ? await chatSeen(m[1]) : [] });
    }
    // Renaming a chat: the person's own (Rozh: any). A name typed here is kept (the app sends it with each save).
    if ((m = path.match(/^rico-chats\/([0-9a-f-]{36})\/title$/)) && M === "PUT") {
      const title = plain(b?.title, 80);
      if (!title) return fail("invalid_input");
      // keepTime: a chat named again in the background keeps its place in the list.
      const updatedAt = nowIso(), keepTime = b?.keepTime === true;
      let q = db.from("app_rico_chats").update(keepTime ? { title } : { title, updated_at: updatedAt }).eq("id", m[1]);
      if (!isRozha(s)) q = q.eq("account", s.account);
      const { data: done, error } = await q.select("id");
      return error ? fail("save_failed", 500) : !done?.length ? fail("not_found", 404) : json({ ok: true, updatedAt: keepTime ? null : updatedAt });
    }
    // Pinning a chat (it stays at the top of the list): the person's own (Rozh: any).
    if ((m = path.match(/^rico-chats\/([0-9a-f-]{36})\/pin$/)) && M === "PUT") {
      if (typeof b?.pinned !== "boolean") return fail("invalid_input");
      let q = db.from("app_rico_chats").update({ pinned: b.pinned }).eq("id", m[1]);
      if (!isRozha(s)) q = q.eq("account", s.account);
      const { data: done, error } = await q.select("id");
      return error ? fail("save_failed", 500) : !done?.length ? fail("not_found", 404) : ok();
    }
    if (/^rico-chats(?:\/[^/]+)?$/.test(path)) return await ricoChats(req, s.account, path.split("/")[1] ?? null, b, can(s, "transfers") || can(s, "receipts"));
    if (M === "POST" && path === "assistant/title") return json(await chatTitle(db, b));
    // A photo Rico found on the web, read here for the app (its page only allows its own pictures). Only
    // pictures this server signed in a chat, https, public addresses, real images, 3 MB (rico-web.ts).
    if (M === "POST" && path === "assistant/image") { const r = await imageProxy(b); return json(r.body, r.status); }
    if (M === "POST" && path === "assistant/voice") { const r = await speechToText(db, s, b); return json(r.body, r.status); }
    if (M === "POST" && path === "assistant/icon") { const r = await siteIcon(b); return json(r.body, r.status); }

    // Rico, the assistant
    if (M === "POST" && path === "assistant/chat") {
      // A photo for Rico costs more to read: at most 30 an hour per account, like receipts from a photo.
      if (b.image) { const limited = await requestLimit(["rico-photo:" + s.account], [30]); if (limited) return limited; }
      return await handleChat(db, s, b, cors, req.signal);
    }
    if (M === "GET" && path === "assistant/suggestion") return json(await orderSuggestion(db, s));
    if (M === "GET" && path === "assistant/inbox") return json(await listInbox(s));
    if (M === "POST" && path === "assistant/inbox/read") {
      await app("rico_inbox").update({ read_at: nowIso() }).eq("account", s.account).is("read_at", null);
      return ok();
    }

    // Push notifications
    if (path === "push/subscription") {
      const endpoint = b.endpoint;
      if (!isPushEndpoint(endpoint)) return fail("invalid_endpoint");
      // A device may only remove its own subscription (Rozh may remove any).
      if (M === "DELETE") {
        if(!rozha && !s.deviceId)return fail("device_required",403);
        let q = app("push_subscriptions").delete().eq("endpoint", endpoint);
        if (!rozha) q = s.deviceId ? q.eq("device_id", s.deviceId) : q.is("device_id", null);
        const { error } = await q;
        return error ? fail("delete_failed", 500) : ok();
      }
      if (M === "PUT") {
        if (!s.deviceId) return fail("device_required");
        const { data: existing, error: readError } = await app("push_subscriptions").select("device_id").eq("endpoint", endpoint).maybeSingle();
        if (readError) return fail("save_failed", 500);
        if (existing?.device_id && existing.device_id !== s.deviceId) return fail("forbidden", 403);
        const p256dh = text(b.p256dh, 200), auth = text(b.auth, 100);
        if (!/^[A-Za-z0-9_-]{87}=?$/.test(p256dh) || !/^[A-Za-z0-9_-]{22}(?:==)?$/.test(auth)) return fail("invalid_keys");
        const { error } = await app("push_subscriptions").upsert({
          endpoint, p256dh, auth, device_id: s.deviceId, lang: langOf(b.lang), updated_at: nowIso(),
        });
        return error ? fail("save_failed", 500) : ok();
      }
    }
    if (M === "PUT" && path === "push/lang") {
      if(!rozha && !s.deviceId)return fail("device_required",403);
      if (!isPushEndpoint(b.endpoint)) return fail("invalid_endpoint");
      let q = app("push_subscriptions").update({ lang: langOf(b.lang), updated_at: nowIso() }).eq("endpoint", text(b.endpoint, 1000));
      if (!rozha) q = s.deviceId ? q.eq("device_id", s.deviceId) : q.is("device_id", null);
      const { error } = await q;
      return error ? fail("save_failed", 500) : ok();
    }
    if (M === "POST" && path === "push/send") return await forwardPush(s, b);
    return fail("not_found", 404);
  } catch (e) {
    if (e instanceof BodyTooLarge) return fail("too_large", 413);
    if (e instanceof InvalidBody) return fail("invalid_input", 400);
    console.error("api_request_failed", M, path.slice(0,160));
    return fail("server_error", 500);
  }
});
