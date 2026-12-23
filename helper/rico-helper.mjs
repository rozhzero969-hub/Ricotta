// Rico on Rozh's Mac: enters receipts from Ricotta Orders into Ricotta Restaurant.
//   node helper/rico-helper.mjs              work: take receipts, fill them in, wait for approval, save
//   node helper/rico-helper.mjs --practice   fill in each receipt, photograph it, then discard it
//
// Ricotta Restaurant (another team's web app) has no API for us, so Rico uses it the way a person
// does, in a private browser session that keeps its own sign-in. His rules:
//  - Names, units and numbers are matched exactly as Ricotta Restaurant writes them. Anything not
//    found, or anything that reads back different from what was typed, stops the receipt with the reason.
//  - He reads every box back before saving, and checks Ricotta Restaurant's own totals against ours.
//  - He only presses "Receive & send to finance" after a person approved his photo of the filled-in
//    form, and only once per send. Before he presses it he checks Ricotta Restaurant's invoice list
//    (and, after an earlier attempt, its stock record) so a receipt is never saved twice. He never
//    presses Add expense item, Return, Waste or anything that edits or deletes posted receipts, and only
//    clears a draft linked to the same Orders receipt.
//  - Anything unexpected and he stops that job, leaves Ricotta Restaurant as it is where he can, and
//    says what happened and why (in the app, and on Telegram).
//  - Photos before and after saving, and of the receipt in Invoices, go to Ricotta Orders.
//  - Signed out? He signs in again (with what helper/setup.mjs saved in the Keychain) and says so.
import { chromium } from "playwright";
import { homedir } from "node:os";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { readSecret } from "./keychain.mjs";
import { capturePieces, closeJoiner, photoPages } from "./photo.mjs";
import { makeApi, newId, UPLOAD } from "./orders-api.mjs";
import { cachedCapture, captureWatchFrame, markWatched, pointerHeader, REMOTE_RESEND_MS, remoteFrameBody, setupWatchCursor, startWatchServer } from "./watch.mjs";
import { openResearchReceipt, paintResearchReceipt, researchChunks, researchDay, researchLines, researchSummary, setResearchDate, verifiedResearchRow } from "./research-view.mjs";
import { approvedByPerson, invoiceInList, moveInRecord, sameReceipt, sameTransfer } from "./safety.mjs";
import "../supabase/functions/_shared/receipts.js";
import "../supabase/functions/_shared/transfers.js";

const VERSION = "2026-12-15.1";
const API = "https://pxufdcyqjtmtklmrjodg.supabase.co/functions/v1/api";
const RR = "https://pos.shaydattendance.com";
const PRACTICE = process.argv.includes("--practice");
const PROFILE = join(homedir(), "Library", "Application Support", "RicoHelper", "browser");
const TOKEN = readSecret("helper-token");
if (!TOKEN) { console.log("Rico is not set up yet. Run: node helper/setup.mjs"); process.exit(1); }
const R = globalThis.RicottaReceipts;
const TR = globalThis.RicottaTransfers;
const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Ricotta Orders ---------- */
const api = makeApi({ base: API, token: TOKEN });
/* Each report gets its own id, the same on every retry of it (orders-api.mjs). */
const report = (id, body) => api(`helper/receipts/${id}/report`, { method: "POST", body: { ...body, op: newId() } });
async function photo(page, id, kind, what = "receipts") {
  let pages;
  try {
    requireRestaurantOrigin(page.url());
    const cap = await capturePieces(page, { endText: what === "receipts" && kind === "before" ? /^\s*Total:/ : null });
    if (!cap.whole && !cap.reached) { log(`photo: did not reach the end of the form (${cap.pieces.length} screens)`); return false; }
    if (!cap.whole && !cap.endSeen) { log("photo: the Total line is not in the photo"); return false; }
    pages = await photoPages(cap);
  } catch (e) { log("photo failed:", e.message); return false; }
  const set = newId();
  try {
    for (let k = 0; k < pages.length; k++) {
      requireRestaurantOrigin(page.url());
      await api(`helper/${what}/${id}/photo`, { method: "POST", body: { kind, image: pages[k], set, page: k + 1, pages: pages.length, op: `${set}-${k + 1}` }, ...UPLOAD });
      pages[k] = null;
    }
    return true;
  } catch (e) { log("sending the photo failed:", e.message); return false; }
}

/* ---------- Ricotta Restaurant ---------- */
class Stop extends Error {}
const stop = (msg) => { throw new Stop(msg); };
const exact = (s) => new RegExp(`^\\s*${String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`);
const digits = (s) => String(s ?? "").replace(/[^\d.]/g, "");
const money = (n) => Math.round(Number(n) * 1000) / 1000;

let browser, page, signedIn = false;
async function openBrowser(inline) {
  browser = await chromium.launchPersistentContext(PROFILE, inline
    ? { headless: true, viewport: { width: 1440, height: 960 } }
    : { headless: false, viewport: null, args: ["--start-fullscreen", "--start-maximized"] });
  page = browser.pages()[0] ?? await browser.newPage();
  if(inline) await setupWatchCursor(page, RR);
}
/* Signed out (the session ran out)? Sign in again with what setup saved, and say so. */
async function ensureSignedIn(id) {
  await page.waitForLoadState("domcontentloaded");
  // Ricotta Restaurant decides in the page itself whether to show the sign-in, a moment after loading:
  // wait until either the sign-in box or the app is there.
  requireRestaurantOrigin(page.url());
  const passBox = page.locator("input[type=password]").first();
  await Promise.race([passBox.waitFor({ timeout: 20_000 }), page.getByText("INVENTORY").first().waitFor({ timeout: 20_000 }), page.getByText("Receipt details").first().waitFor({ timeout: 20_000 })]).catch(() => {});
  requireRestaurantOrigin(page.url());
  if (!/\/login/.test(new URL(page.url()).pathname) && !(await passBox.isVisible().catch(() => false))) { signedIn = true; return; }
  signedIn = false;
  const user = readSecret("rr-username"), pass = readSecret("rr-password");
  if (!user || !pass) stop("Ricotta Restaurant signed out and Rico has no sign-in saved. Run node helper/setup.mjs");
  // The Password tab (not PIN), then the two boxes, found by their kind rather than their labels.
  await page.getByRole("tab", { name: /^Password$/ }).or(page.getByRole("button", { name: /^Password$/ })).first().click().catch(() => {});
  await passBox.waitFor({ timeout: 10_000 });
  requireRestaurantOrigin(page.url());
  await page.locator("input:not([type=password]):not([type=hidden]):not([type=checkbox]):not([type=radio])").first().fill(user);
  requireRestaurantOrigin(page.url());
  await passBox.fill(pass);
  requireRestaurantOrigin(page.url());
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL((u) => u.origin === RR && !/\/login/.test(u.pathname), { timeout: 20_000 }).catch(() => stop("Rico could not sign in to Ricotta Restaurant (wrong sign-in or a new check on the page)."));
  signedIn = true;
  log("signed in again");
  if (id) await report(id, { log: ["Ricotta Restaurant had signed out. Signed in again."] });
}
function requireRestaurantOrigin(url) {
  if (new URL(url).origin !== RR) {
    signedIn = false;
    stop("Ricotta Restaurant opened an unexpected site. Rico will only continue on Ricotta Restaurant.");
  }
}
async function go(path, id) {
  await page.goto(RR + path, { waitUntil: "domcontentloaded" });
  await ensureSignedIn(id);
  if (new URL(page.url()).pathname.replace(/\/$/, "") !== path) {
    await page.goto(RR + path, { waitUntil: "domcontentloaded" });
    requireRestaurantOrigin(page.url());
  }
}
/* Captures the requested JSON responses during a navigation and always removes its listener. */
async function capture(paths, load) {
  const got = {};
  let timer, finish;
  const done = new Promise((resolve) => { finish = () => resolve(got); });
  const on = async (res) => {
    const url = new URL(res.url());
    if (url.origin !== RR || !paths.includes(url.pathname) || res.request().method() !== "GET" || !res.ok()) return;
    try { got[url.pathname] = await res.json(); } catch {}
    if (paths.every((path) => Object.hasOwn(got, path))) finish();
  };
  page.on("response", on);
  timer = setTimeout(finish, 45_000);
  try {
    await load();
    return await done;
  } finally {
    clearTimeout(timer);
    page.off("response", on);
  }
}

/* What Rico reads from Ricotta Restaurant for the app: suppliers, zones (not the two Breakfast ones)
   and the purchased items (not the ones named "-") with their units. */
/* What usually happens, learnt from Ricotta Restaurant's own stock record of the last 3 weeks (read
   once a day, gently: 200 lines a page with a pause between pages; nothing is changed). Per item: how
   many times it was moved and the usual and largest amount (base units), with how often each route
   ("Main Storage>Appetizers") was used; and how many deliveries came and their usual and largest amount.
   The checks use it to ask about an amount far from the usual one (135 for 13.5) or a storage it has
   never gone to. */
// What was learnt is kept on the Mac too, so starting Rico again the same day doesn't read it all again.
const HISTORY_FILE = join(homedir(), "Library", "Application Support", "RicoHelper", "learnt.json");
let historyNow = (() => { try { const h = JSON.parse(readFileSync(HISTORY_FILE, "utf8")); return h?.at && h.t && h.p ? h : null; } catch { return null; } })();
const HISTORY_DAYS = 21;
let historyBusy = false, lastCatalogBody = null;
/* Rico's sign-in to Ricotta Restaurant's server, read from his signed-in page and kept (read again if it
   stops working). Read calmly: the page may be loading, so it waits and tries again rather than
   giving up (this is what kept Rico from learning from 6 Nov: the page was moving as he read it). */
let rrTok = null;
async function rrToken(fresh = false) {
  if (rrTok && !fresh) return rrTok;
  for (let i = 0; i < 12; i++) {
    const v = await page.evaluate((origin) => location.origin === origin ? localStorage.getItem("ricotta_token") : null, RR).catch(() => null);
    if (v) return (rrTok = v);
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await sleep(1000);
  }
  throw new Error("could not read Rico's sign-in to Ricotta Restaurant");
}
/* A read from Ricotta Restaurant's server with Rico's sign-in (nothing is changed there). */
async function rrGet(path) {
  for (const fresh of [false, true]) {
    const r = await fetch(RR + path, { headers: { Authorization: "Bearer " + (await rrToken(fresh)) }, redirect: "error", signal: AbortSignal.timeout(30_000) });
    if (r.status === 401 || r.status === 403) continue;
    if (!r.ok) throw new Error(`Ricotta Restaurant answered ${r.status}`);
    return r.json();
  }
  throw new Error("Ricotta Restaurant didn't accept Rico's sign-in");
}
async function readHistory() {
  const since = new Date(Date.now() - HISTORY_DAYS * 86400_000).toISOString();
  // Read straight from Ricotta Restaurant's server with Rico's own sign-in (no extra tab), so receipts
  // and transfers carry on meanwhile.
  const got = { rows: [] };
  for (let p = 1; p <= 150; p++) {
    const j = await rrGet(`/api/v1/inventory/movements?page=${p}&size=200`), ms = j.movements || [];
    for (const m of ms) if ((m.movement_type === "transfer_out" || m.movement_type === "purchase_in") && m.created_at >= since)
      got.rows.push([m.movement_type === "transfer_out" ? "t" : "p", m.item_name, Math.abs(Number(m.quantity)), m.zone_name, m.source, m.created_at]);
    if (!ms.length || !j.has_more || ms[ms.length - 1].created_at < since) break;
    await sleep(250);
  }
  if (!got?.rows) throw new Error(`could not read the stock record (${got?.error ?? "no answer"})`);
  // One move or delivery of an item can come from several deliveries in stock (two lines, same moment).
  const one = new Map();
  for (const [k, item, q, zone, other, at] of got.rows) {
    const key = [k, item, zone, other ?? "", at].join("|");
    const x = one.get(key) ?? { k, item, q: 0, route: `${zone}>${other ?? ""}` };
    x.q += q; one.set(key, x);
  }
  const lists = { t: {}, p: {} };
  for (const x of one.values()) {
    const e = (lists[x.k][x.item] ??= { qs: [], r: {} });
    e.qs.push(x.q);
    if (x.k === "t") (e.r[x.route] ??= { qs: [] }).qs.push(x.q);
  }
  const stat = (e) => { const s = [...e.qs].sort((a, b) => a - b); return { n: s.length, q: Math.round(s[Math.floor(s.length / 2)] * 1000) / 1000, hi: Math.round(s[s.length - 1] * 1000) / 1000 }; };
  historyNow = {
    at: new Date().toISOString(), days: HISTORY_DAYS,
    // Each storage has its own demand: per route ("Main Storage>Pizza") its own usual and largest amount.
    t: Object.fromEntries(Object.entries(lists.t).map(([n, e]) => [n, { ...stat(e), r: Object.fromEntries(Object.entries(e.r).map(([k, v]) => [k, stat(v)])) }])),
    p: Object.fromEntries(Object.entries(lists.p).map(([n, e]) => [n, stat(e)])),
  };
  try { writeFileSync(HISTORY_FILE, JSON.stringify(historyNow)); } catch (e) { log("could not keep what was learnt:", e.message); }
  log(`learnt from the stock record: ${Object.keys(historyNow.t).length} items moved, ${Object.keys(historyNow.p).length} delivered (${HISTORY_DAYS} days)`);
}
/* Learns again once a day, in the background; then the lists are sent again with what was learnt. */
function learnSoon() {
  if (historyBusy || (historyNow && Date.now() - Date.parse(historyNow.at) < 20 * 3600_000)) return;
  historyBusy = true;
  readHistory()
    .then(async () => { if (lastCatalogBody) await api("helper/catalog", { method: "PUT", body: { ...lastCatalogBody, history: historyNow } }); if (catalogNow) catalogNow.history = historyNow; })
    .catch((e) => log("Could not learn from the stock record:", e.message))
    .finally(() => { historyBusy = false; });
}
async function readCatalog({ sync = false } = {}) {
  // The unit names (غرام, کیلۆ, ...) load on the Units page; everything else on New receipt.
  const u = await capture(["/api/v1/inventory/units"], () => go("/inventory/units"));
  const c = await capture([
    "/api/v1/inventory/items", "/api/v1/purchasing/suppliers", "/api/v1/inventory/zones",
  ], () => go("/inventory/new-receipt"));
  if (!c["/api/v1/inventory/items"] || !c["/api/v1/purchasing/suppliers"] || !c["/api/v1/inventory/zones"]) throw new Error("Could not read the lists from Ricotta Restaurant (the page did not load them)");
  if (!u["/api/v1/inventory/units"]?.units?.length) throw new Error("Could not read the unit names from Ricotta Restaurant");
  const units = Object.fromEntries(u["/api/v1/inventory/units"].units.map((x) => [x.id, x.name]));
  const zonesRaw = c["/api/v1/inventory/zones"];
  const zones = (Array.isArray(zonesRaw) ? zonesRaw : zonesRaw?.zones ?? []).map((z) => z.name).filter((n) => n && !/breakfast/i.test(n));
  const supRaw = c["/api/v1/purchasing/suppliers"];
  const suppliers = (Array.isArray(supRaw) ? supRaw : supRaw?.suppliers ?? []).filter((s) => s.is_active !== false).map((s) => s.name);
  const purchased = c["/api/v1/inventory/items"].items.filter((i) => i.is_active && i.has_purchase_history && i.name.trim() !== "-");
  const items = purchased.map((i) => {
    // Only the item's own formats, as on its page in Ricotta Restaurant: the counting format and the
    // buying format (the usage unit is the base). Old supplier units left in the conversions list
    // (Veal Kebab's "غرام = 1000", Glass Water's "box") never show up.
    const list = [];
    const add = (name, factor) => { const f = Number(factor); if (name && f > 0 && !(name === (units[i.usage_unit_id] || i.base_unit) && f === 1) && !list.some((u) => u.name === name && u.factor === f)) list.push({ name, factor: f }); };
    add(i.inventory_unit_name, i.inventory_factor_to_base);
    add(i.purchase_unit_name, i.purchase_factor);
    return { name: i.name, base: units[i.usage_unit_id] || i.base_unit, units: list };
  });
  // For transfers: every active item with its counting, base and buying units and its stock in each
  // storage (base units), as Ricotta Restaurant's Stock tab and transfer page show it.
  // Only items that were ever bought (as on the Stock tab), never the ones named "-".
  const titems = purchased.map((i) => ({
    name: i.name, base: units[i.usage_unit_id] || i.base_unit,
    count: i.inventory_unit_name ? { name: i.inventory_unit_name, factor: Number(i.inventory_factor_to_base) || 1 } : null,
    buy: i.purchase_unit_name ? { name: i.purchase_unit_name, factor: Number(i.purchase_factor) || 1 } : null,
    stock: Object.fromEntries((i.stocks || []).filter((z) => z.zone_name && !/breakfast/i.test(z.zone_name)).map((z) => [z.zone_name, Number(z.quantity) || 0])),
  }));
  const allZones = (Array.isArray(zonesRaw) ? zonesRaw : zonesRaw?.zones ?? []).map((z) => z.name).filter(Boolean);
  // The usual amounts and routes go with the lists (the server keeps the last ones until Rico has
  // learnt them); they are learnt again once a day, in the background.
  lastCatalogBody = { suppliers, zones: allZones.filter((n) => !/breakfast|بەیانی/i.test(n)), items, titems };
  // sync: this read is for "Check now" in the app, so the server keeps what changed for its answer.
  await api("helper/catalog", { method: "PUT", body: { ...lastCatalogBody, history: historyNow, ...(sync ? { sync: true } : {}) } });
  catalogNow = { suppliers, zones, items, titems, history: historyNow, at: Date.now() };
  learnSoon();
  log(`read ${items.length} items, ${suppliers.length} suppliers, ${zones.length} zones`);
}

/* Picks an option in one of Ricotta Restaurant's search dropdowns: by exact text only. */
async function pick(trigger, text, what) {
  await trigger.click();
  const box = page.getByRole("listbox").last();
  await box.waitFor({ state: "visible", timeout: 8000 });
  const search = page.locator("input[type=search], input[placeholder^='Search']").last();
  if (await search.isVisible().catch(() => false)) await search.fill(String(text).split(" - ")[0].slice(0, 30));
  // Names show as "-" for a moment while the list loads.
  await page.waitForFunction(() => { const o = [...document.querySelectorAll("[role=option]")]; return o.length && o.some((x) => x.textContent.trim() !== "-"); }, null, { timeout: 10_000 }).catch(() => {});
  const opt = box.getByRole("option").filter({ hasText: exact(text) });
  const n = await opt.count();
  if (n !== 1) { await page.keyboard.press("Escape"); stop(`${what} "${text}" was ${n ? "found more than once" : "not found"} in Ricotta Restaurant.`); }
  await opt.first().click();
}
async function typeNumber(input, value) {
  await input.click();
  await input.fill(String(value));
  await page.keyboard.press("Tab");
  const back = digits(await input.inputValue());
  if (Number(back) !== Number(value)) stop(`Typed ${value} but Ricotta Restaurant shows ${back}.`);
}
/* The unit option for a receipt line: the same unit name and the same size. Ricotta Restaurant writes
   the size as "(×6)" and the app as "(6×)", and in a right-to-left name the brackets can come first;
   so the name and the number are read out and compared, never the text as a whole. */
function unitParts(label) {
  const t = String(label || "").replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0).replace(/[\u200e\u200f\u2066-\u2069]/g, "").trim();
  const m = t.match(/\(\s*×?\s*([\d.,]+)\s*×?\s*\)/);
  if (!m) return { name: t, factor: 1 };
  return { name: t.replace(m[0], "").trim(), factor: Number(m[1].replace(/,/g, "")) };
}
function unitMatches(label, want) {
  const a = unitParts(label), w = unitParts(want);
  return a.name === w.name && a.factor === w.factor;
}
const receiptOwnerKey = "ricotta-orders-receipt-owner";
async function openReceiptForm(r) {
  await go("/inventory/new-receipt", r.id);
  await page.getByText("Receipt details").first().waitFor({ timeout: 20_000 });
  const supplierBtn = page.getByRole("button", { name: "Supplier" });
  const supplier = flat(await supplierBtn.innerText());
  const invoice = flat(await page.getByPlaceholder("e.g. 1024").inputValue());
  const restored = await page.getByText(/We kept your unsaved receipt/i).isVisible();
  return { supplierBtn, supplier, invoice, empty: !restored && supplier === "Select" && !invoice };
}
async function freshReceiptForm(r) {
  let form = await openReceiptForm(r);
  if (!form.empty) {
    // Old helpers did not leave an ownership marker. Their photo for this receipt, together with
    // an exact supplier, invoice and storage match, identifies the older draft on explicit Retry.
    const owner = await page.evaluate(key => localStorage.getItem(key), receiptOwnerKey);
    const sameSupplier = form.supplier === flat(r.supplier);
    const sameInvoice = form.invoice === String(r.invoice);
    const sameStorage = flat(await page.getByRole("button", { name: "Zone" }).innerText()) === flat(r.zone);
    const ownDraft = owner === r.id && (sameSupplier || form.supplier === "Select") &&
      (!form.invoice || (sameSupplier && sameInvoice && sameStorage));
    const previousDraft = !owner && r.retry && r.previousDraftPhoto && sameSupplier && sameInvoice && sameStorage;
    if (!ownDraft && !previousDraft) {
      stop("An unfinished receipt in Ricotta Restaurant could not be matched to this receipt. Open Rico in a separate browser window to review that form, then retry here.");
    }
    await discard();
    form = await openReceiptForm(r);
    if (!form.empty) stop("Ricotta Restaurant still shows the previous draft. Rico stopped before entering the receipt again.");
  }
  await page.evaluate(({key, id}) => localStorage.setItem(key, id), {key:receiptOwnerKey, id:r.id});
  return form.supplierBtn;
}
async function fill(r, takeForm) {
  const supplierBtn = await freshReceiptForm(r);
  const steps = [];
  takeForm();
  await pick(supplierBtn, r.supplier, "Supplier");
  const zoneBtn = page.getByRole("button", { name: "Zone" });
  if ((await zoneBtn.innerText()).trim() !== r.zone) await pick(zoneBtn, r.zone, "Zone");
  // The invoice box only takes Ricotta Restaurant's own number pad.
  const inv = page.getByPlaceholder("e.g. 1024");
  await inv.click();
  for (const d of r.invoice) await page.getByRole("button", { name: d, exact: true }).last().click();
  await page.getByRole("button", { name: "Enter", exact: true }).click();
  if ((await inv.inputValue()).trim() !== r.invoice) stop(`The invoice reads "${await inv.inputValue()}" instead of ${r.invoice}.`);
  if (await page.getByText(/already|same invoice/i).isVisible().catch(() => false)) stop("Ricotta Restaurant says this invoice was already entered for this supplier. Rico stopped and left it for you.");
  steps.push(`Supplier, zone and invoice ${r.invoice} filled in and read back`);
  if (r.currency === "USD") {
    await page.getByRole("button", { name: /USD/ }).click();
    await typeNumber(page.locator("xpath=//*[contains(text(),\"Today's rate\")]/following::input[1]"), r.rate);
    steps.push(`Dollar rate ${r.rate}`);
  } else if (r.delivery) {
    await page.getByRole("button", { name: /No delivery/ }).click();
    await typeNumber(page.locator("xpath=//*[contains(text(),'How much was the delivery')]/following::input[1]"), r.delivery);
    steps.push(`Delivery ${r.delivery}`);
  }
  for (let i = 0; i < r.lines.length; i++) {
    const l = r.lines[i];
    if (i > 0) await page.getByRole("button", { name: /^\s*\+?\s*Add item\s*$/ }).click();
    const itemBtn = page.getByRole("button", { name: /Search item/ }).last();
    await pick(itemBtn, l.item, `Item ${i + 1}`);
    const unitBtn = page.getByRole("button", { name: "Unit" }).nth(i);
    await unitBtn.click();
    const opts = page.getByRole("listbox").last().getByRole("option");
    await opts.first().waitFor({ timeout: 8000 });
    const labels = await opts.allInnerTexts();
    const at = labels.findIndex((x) => unitMatches(x, l.unit));
    if (at < 0) { await page.keyboard.press("Escape"); stop(`Item ${i + 1}: the unit "${l.unit}" is not one of ${l.item}'s units in Ricotta Restaurant.`); }
    await opts.nth(at).click();
    await typeNumber(page.getByLabel("Qty").nth(i), l.qty);
    await typeNumber(page.getByLabel("Unit cost").nth(i), l.cost);
  }
  if (r.paper) { await attachPaper(r); steps.push("Receipt photo added to the photo field"); }
  // Nothing stays selected (the last box's Tab lands on its delete button): a stray key can't change the form.
  await page.evaluate(() => document.activeElement?.blur?.());
  steps.push(`${r.lines.length} items filled in and read back`);
  await verifyForm(r, "after filling it in");
  steps.push("Whole form read back: supplier, zone, invoice, every item, unit, quantity and price match; totals match");
  return steps;
}
/* ---------- The receipt photo (Rozh, 2026-12-15) ----------
   Ricotta Restaurant's form has an optional photo field ("صورة الفاتورة"): a hidden file box behind its
   "take / upload photo" button. Once a photo is chosen, the box is replaced by the file's name and a Remove
   button. On "Receive & send to finance" it saves the receipt, then sends the photo to
   /purchasing/receipts/<id>/receipt-image. It says nothing if that fails, so Rico reads it back after. */
const PAPER_INPUT = 'input[type="file"][accept="image/*"]';
const paperName = (r) => `receipt-${String(r.invoice || "photo").replace(/\D/g, "") || "photo"}.jpg`;
const paperShown = (r) => page.getByText(paperName(r), { exact: true }).first().isVisible().catch(() => false);
let paperCache = null;
async function paperBytes(r) {
  if (paperCache?.key === r.id + r.paperAt) return paperCache.bytes;
  // A photo can be slow to come (it stopped receipts on 2026-12-22: the internet was at 0.26 Mbps, 21 s a photo)
  // so he waits up to 90 seconds each time, and asks again.
  const got = await api(`helper/receipts/${r.id}/paper`, { timeout: 90_000, retries: 3 }).catch((e) => { log("the receipt photo did not come:", e.message); return null; });
  if (!got?.image) stop("Rico couldn't download the receipt photo from the app. Nothing was saved.");
  paperCache = { key: r.id + r.paperAt, bytes: Buffer.from(got.image, "base64") };
  return paperCache.bytes;
}
async function attachPaper(r) {
  const bytes = await paperBytes(r);
  const input = page.locator(PAPER_INPUT);
  if ((await input.count()) !== 1) {
    // Already a different photo there: Rico doesn't guess which to keep.
    stop((await input.count()) ? "Ricotta Restaurant's form has more than one photo field. Rico stopped; nothing was saved." : "Ricotta Restaurant's receipt photo field already has a photo, or it is gone. Rico stopped; nothing was saved.");
  }
  await input.setInputFiles({ name: paperName(r), mimeType: "image/jpeg", buffer: bytes });
  if (!(await page.getByText(paperName(r), { exact: true }).first().waitFor({ timeout: 10_000 }).then(() => true, () => false))) {
    stop("Rico put the receipt photo in Ricotta Restaurant's photo field, but the form doesn't show it. Nothing was saved.");
  }
}
/* Whether Ricotta Restaurant has a photo on its receipt <id> (read only). */
async function rrHasImage(id) {
  for (const fresh of [false, true]) {
    const res = await fetch(`${RR}/api/v1/purchasing/receipts/${id}/receipt-image`, { headers: { Authorization: "Bearer " + (await rrToken(fresh)), "X-Requested-With": "XMLHttpRequest" }, redirect: "error", signal: AbortSignal.timeout(30_000) });
    if (res.status === 401 || res.status === 403) { await res.body?.cancel(); continue; }
    if (res.status === 404 || res.status === 204) { await res.body?.cancel(); return false; }
    if (!res.ok) { await res.body?.cancel(); throw new Error(`Ricotta Restaurant answered ${res.status}`); }
    const size = (await res.arrayBuffer()).byteLength;
    return /^image\//.test(res.headers.get("content-type") || "") && size > 1000;
  }
  throw new Error("Ricotta Restaurant didn't accept Rico's sign-in");
}
/* After saving: the photo must be on the saved receipt. If Ricotta Restaurant dropped it, Rico sends it
   once more the same way its own page does (only to this receipt, which Rico just made), then reads again. */
async function checkPaperKept(r) {
  let hit = null;
  for (let i = 0; i < 4 && !hit?.id; i++) { if (i) await sleep(3000); hit = await rrInvoiceRows().then((rows) => invoiceInList(rows, r), () => null); }
  if (!hit?.id) return { ok: false, note: "Rico couldn't find the saved receipt to check its photo. Check the photo in Invoices." };
  for (let i = 0; i < 3; i++) { if (await rrHasImage(hit.id)) return { ok: true, note: "Receipt photo checked in Ricotta Restaurant: it is on the saved receipt" }; await sleep(3000); }
  const form = new FormData();
  form.append("file", new Blob([await paperBytes(r)], { type: "image/jpeg" }), "receipt.jpg");
  const up = await fetch(`${RR}/api/v1/purchasing/receipts/${hit.id}/receipt-image`, { method: "POST", body: form, headers: { Authorization: "Bearer " + (await rrToken()), "X-Requested-With": "XMLHttpRequest" }, redirect: "error", signal: AbortSignal.timeout(60_000) });
  await up.body?.cancel();
  if (up.ok && (await rrHasImage(hit.id))) return { ok: true, note: "Ricotta Restaurant didn't keep the receipt photo, so Rico sent it again: it is on the saved receipt now" };
  return { ok: false, note: "The receipt was saved, but Ricotta Restaurant didn't keep its photo. Add the photo to this receipt in Invoices." };
}
/* Reads the whole form back and compares it with the receipt: supplier, zone, invoice, the rate or
   delivery, the number of item lines, and each line's item, unit, quantity and unit cost. Any difference
   at all and Rico stops. Done once the form is filled in, and again just before saving. */
const flat = (x) => String(x ?? "").replace(/[\u200e\u200f\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
async function verifyForm(r, when) {
  const bad = (m) => stop(`Rico checked the form ${when} and stopped: ${m}. Nothing was saved.`);
  const sup = flat(await page.getByRole("button", { name: "Supplier" }).innerText());
  if (sup !== flat(r.supplier)) bad(`the supplier reads "${sup}"`);
  const zone = flat(await page.getByRole("button", { name: "Zone" }).innerText());
  if (zone !== flat(r.zone)) bad(`the zone reads "${zone}"`);
  const inv = flat(await page.getByPlaceholder("e.g. 1024").inputValue());
  if (inv !== r.invoice) bad(`the invoice reads "${inv}"`);
  if (r.currency === "USD") {
    const v = digits(await page.locator("xpath=//*[contains(text(),\"Today's rate\")]/following::input[1]").inputValue());
    if (Number(v) !== Number(r.rate)) bad(`the dollar rate reads ${v}`);
  } else if (r.delivery) {
    const v = digits(await page.locator("xpath=//*[contains(text(),'How much was the delivery')]/following::input[1]").inputValue());
    if (Number(v) !== Number(r.delivery)) bad(`the delivery reads ${v}`);
  }
  // The receipt photo: there when the receipt has one, and no other photo when it hasn't.
  if (r.paper && !(await paperShown(r))) bad("the receipt photo is not in its field");
  if (!r.paper && !(await page.locator(PAPER_INPUT).count())) bad("a photo is in the photo field, but this receipt has none");
  const qty = page.getByLabel("Qty"), cost = page.getByLabel("Unit cost"), units = page.getByRole("button", { name: "Unit" });
  const lines = await qty.count();
  if (lines !== r.lines.length) bad(`the form has ${lines} item lines, the receipt has ${r.lines.length}`);
  for (let i = 0; i < r.lines.length; i++) {
    const l = r.lines[i], n = i + 1;
    if (!(await page.getByRole("button", { name: exact(l.item) }).count()) && !(await page.getByText(exact(l.item)).count())) bad(`item ${n} (${l.item}) is not on the form`);
    const u = flat(await units.nth(i).innerText());
    if (!unitMatches(u, l.unit)) bad(`item ${n}'s unit reads "${u}", not "${l.unit}"`);
    const q = digits(await qty.nth(i).inputValue()), c = digits(await cost.nth(i).inputValue());
    if (Number(q) !== Number(l.qty)) bad(`item ${n}'s quantity reads ${q}, not ${l.qty}`);
    if (Number(c) !== Number(l.cost)) bad(`item ${n}'s unit cost reads ${c}, not ${l.cost}`);
  }
  await checkTotals(r);
}
/* Ricotta Restaurant's own total must match ours to the dinar (and to the cent on a USD receipt). */
async function checkTotals(r) {
  const t = R.totals(r);
  const foot = (await page.getByText(/^Total:/).last().locator("xpath=..").innerText()).replace(/\s+/g, " ");
  const nums = [...foot.matchAll(/[\d,]+(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, "")));
  const ok = r.currency === "USD" ? nums.includes(money(t.total)) && nums.includes(t.iqd) : nums[0] === t.total;
  if (!ok) stop(`Ricotta Restaurant's total reads "${foot}", ours is ${r.currency === "USD" ? `$${t.total} = IQD ${t.iqd}` : `IQD ${t.total}`}.`);
}
async function discard() {
  requireRestaurantOrigin(page.url());
  if (!/^\/inventory\/new-receipt\/?$/.test(new URL(page.url()).pathname)) return;
  await page.getByRole("button", { name: /^Cancel$/ }).last().click();
  await page.getByRole("button", { name: /^Discard$/ }).click({ timeout: 8000 });
  requireRestaurantOrigin(page.url());
  await page.evaluate(key => localStorage.removeItem(key), receiptOwnerKey);
}

/* Ricotta Restaurant's invoice list of this month and the last (read only). Asked with and without its
   "open" filter, so a receipt already paid is seen too. Fails only when neither answer came. */
async function rrInvoiceRows() {
  const today = erbilDay(), base = `/api/v1/purchasing/receipts/summary?date_from=${prevMonthOf(monthOf(today))}-01&date_to=${today}&limit=2000`;
  const got = await Promise.allSettled([rrGet(base), rrGet(base + "&status=open")]);
  const lists = got.filter((x) => x.status === "fulfilled" && Array.isArray(x.value?.rows)).map((x) => x.value.rows);
  if (!lists.length) throw new Error("its invoice list did not load");
  return lists.flat();
}
/* Never saved twice: the invoice must not be in Ricotta Restaurant yet, and after an earlier attempt
   (Save pressed, then Rico stopped) its stock record must not show the same delivery since then. If
   either can't be read, Rico stops rather than guess. */
async function checkNotInRestaurant(r, when) {
  const rows = await rrInvoiceRows().catch((e) => stop(`Rico couldn't read Ricotta Restaurant's invoice list ${when} (${e.message}), so it can't be sure invoice #${r.invoice} isn't there already. Nothing was saved.`));
  const hit = invoiceInList(rows, r);
  if (hit) stop(`Ricotta Restaurant already has invoice #${r.invoice} from ${r.supplier}${hit.entry_date ? ` (dated ${String(hit.entry_date).slice(0, 10)})` : ""}. Rico stopped ${when} so it isn't saved twice. Nothing was saved.`);
  if (!r.priorPressedAt) return "Invoice list checked: this invoice isn't in Ricotta Restaurant yet";
  const rec = await checkReceiptRecord(r, Date.parse(r.priorPressedAt), 1);
  if (rec.unread) stop(`Save was pressed for this receipt before, and Rico couldn't read Ricotta Restaurant's stock record to see whether that went through. Nothing was saved. Check Invoices there.`);
  if (rec.ok !== null) stop(`Save was pressed for this receipt before, and Ricotta Restaurant's stock record shows these items arriving in ${r.zone} since then. Rico stopped so it isn't saved twice. Check Invoices there.`);
  return "Invoice list and stock record checked: the earlier attempt didn't save it";
}
/* The receipt as the app has it right now must be the approved one, exactly as Rico filled it in. */
async function approvedNow(r, statuses) {
  const now = await api(`helper/receipts/${r.id}`);
  if (!statuses.includes(now.status)) stop(`The receipt is "${now.status}" in the app now, not approved. Nothing was saved.`);
  if (!approvedByPerson(now)) stop("The app doesn't show a person's approval for this receipt. Nothing was saved.");
  if (now.pressedAt) stop("Save was already pressed for this receipt. Rico won't press it again. Check Invoices in Ricotta Restaurant.");
  if (!sameReceipt(now, r)) stop("The receipt changed in the app after Rico filled it in. Nothing was saved; send it again for a new photo.");
  return now;
}
async function save(r, takeForm) {
  r = { ...r, ...(await approvedNow(r, ["saving"])), status: "saving" };
  // Still the same receipt on the screen? (After a sign-out Ricotta Restaurant brings the draft back.)
  if (!/\/inventory\/new-receipt/.test(page.url()) || !(await page.getByRole("button", { name: "Supplier" }).innerText()).includes(r.supplier.trim().slice(0, 12))) {
    await go("/inventory/new-receipt", r.id);
    if (!(await page.getByText(/We kept your unsaved receipt/i).isVisible().catch(() => false))) stop("The filled-in receipt was gone from Ricotta Restaurant before saving. Nothing was saved; send it again.");
  }
  // The last look before anything is saved: the whole form again, line by line, and Ricotta
  // Restaurant's invoice list (someone may have entered it there meanwhile).
  requireRestaurantOrigin(page.url());
  // A form Ricotta Restaurant brought back (after a sign-out) has no photo: it can't keep files. The same photo goes back in.
  if (r.paper && !(await paperShown(r))) await attachPaper(r);
  await verifyForm(r, "just before saving");
  takeForm();
  const dup = await checkNotInRestaurant(r, "just before saving");
  requireRestaurantOrigin(page.url());
  await verifyForm(r, "just before saving");
  // Recorded before pressing (if it can't be recorded, Rico doesn't press): the app then knows Save may
  // have happened, whatever comes after.
  await report(r.id, { pressed: true, log: [dup, "Whole form checked again just before saving: everything matches. Pressing Save."] });
  requireRestaurantOrigin(page.url());
  pressedSave = true;
  const pressedAt = Date.now();
  await page.getByRole("button", { name: /Receive & send to finance/ }).click();
  const banner = page.getByText(/Receipt sent/i).first();
  if (!(await banner.waitFor({ timeout: 45_000 }).then(() => true, () => false))) {
    // No "Receipt sent": whether it was saved is looked up, and said plainly. Never pressed again.
    const hit = await rrInvoiceRows().then((rows) => invoiceInList(rows, r), () => undefined);
    stop(hit ? `Ricotta Restaurant didn't say "Receipt sent", but invoice #${r.invoice} is now in its invoice list, so it was saved. Check it in Invoices; Rico won't save it again.`
      : hit === null ? `Ricotta Restaurant didn't say the receipt was sent, and invoice #${r.invoice} isn't in its invoice list. It's probably not saved. Check Invoices before sending it again.`
      : `Ricotta Restaurant didn't say the receipt was sent, and Rico couldn't read its invoice list. Check Invoices before doing anything.`);
  }
  requireRestaurantOrigin(page.url());
  await page.evaluate(key => localStorage.removeItem(key), receiptOwnerKey).catch(() => {});
  const text = (await banner.locator("xpath=..").innerText()).replace(/\s+/g, " ");
  await photo(page, r.id, "after");
  const t = R.totals(r);
  // Saved, but with a different amount than ours: never called "saved"; it is shown as a problem to check.
  if (!text.replace(/,/g, "").includes(String(t.iqd))) stop(`Ricotta Restaurant saved it, but its message reads "${text}" and our total is IQD ${t.iqd}. Check this receipt in Invoices.`);
  // Its stock record: the same items and amounts, into the right storage.
  const rec = await checkReceiptRecord(r, pressedAt);
  if (rec.ok === false) stop(`Ricotta Restaurant saved it, but its stock record doesn't match: ${rec.note}. Check this receipt in Invoices.`);
  await report(r.id, { log: [rec.ok ? "Checked in Ricotta Restaurant's stock record: every item and amount arrived in " + r.zone : rec.note + " (the total matched)."] }).catch(() => {});
  if (r.paper) {
    const kept = await checkPaperKept(r).catch((e) => ({ ok: false, note: `Rico couldn't check the receipt photo (${e.message}). Check it in Invoices.` }));
    await report(r.id, { log: [kept.note] }).catch(() => {});
    if (!kept.ok) lastSaveChecked = false;   // shown as "Check this" in the app
  }
  lastSaveChecked = rec.ok === true;   // not found in the record: shown as "Check this" in the app
  return text;
}
/* Finds the saved receipt in Invoices and reads its number. Invoices has a "Purchases" tab with every
   receipt, and three suppliers (the butchers and the storekeeper) have a tab of their own where their
   receipts are listed instead. Which suppliers have one is Ricotta Restaurant's to decide and it has
   changed (removed, then added back), so Rico never assumes: he waits for the tab bar to be drawn (it
   appears a moment after the data), looks in the supplier's own tab first when there is one, then in
   Purchases, and tries the whole page once more before giving up.
   If the invoice still can't be found it is NOT a failed receipt (it was saved, and the stock record
   confirmed it): the receipt is reported as saved, marked "Check this", and says where to look. */
async function findInInvoices(r) {
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit" }).format(new Date());
  const tried = [];
  const invoiceText = new RegExp(`#${r.invoice}(?![0-9])`);
  for (let pass = 1; pass <= 2; pass++) {
    await capture(["/api/v1/purchasing/receipts/summary"], () => go("/inventory/invoices", r.id));
    // The tab bar is drawn after the data: wait for it, then give the supplier's own tab a few seconds to show.
    await page.getByRole("button", { name: exact("Purchases") }).first().waitFor({ timeout: 15_000 }).catch(() => {});
    const own = page.getByRole("button", { name: exact(r.supplier) });
    for (let i = 0; i < 8 && !(await own.count()); i++) await sleep(500);
    const candidates = (await own.count()) ? [r.supplier, "Purchases"] : ["Purchases"];
    for (const tab of candidates) {
      if (!tried.includes(tab)) tried.push(tab);
      const button = page.getByRole("button", { name: exact(tab) }).first();
      if (await button.count()) await button.click().catch(() => {});
      const row = page.locator("tr, [role=row], li, div").filter({ hasText: invoiceText }).filter({ hasText: r.supplier.slice(0, 10) }).last();
      const seen = await row.waitFor({ timeout: 12_000 }).then(() => true, () => false);
      if (!seen) continue;
      const first = (await row.innerText().catch(() => "")).trim().match(/^(\d+)/);
      await row.click().catch(() => {});
      await sleep(800);
      await photo(page, r.id, "invoices");
      return { tab, month, no: first ? Number(first[1]) : null };
    }
  }
  return { tab: "", month, no: null, missing: tried };
}

/* ---------- One transfer between storages ---------- */
/* Ricotta Restaurant's own stock record since a moment: what really happened there, line by line.
   Read in Rico's own signed-in page with its own sign-in; nothing is changed. Newest first, 100 a page. */
async function movementsSince(sinceMs, types) {
  const since = new Date(sinceMs).toISOString();
  let out = [];
  for (let p = 1; p <= 10; p++) {
    const j = await rrGet(`/api/v1/inventory/movements?page=${p}&size=100`), ms = j.movements || [];
    out = out.concat(ms.filter((m) => types.includes(m.movement_type) && m.created_at >= since));
    if (!ms.length || !j.has_more || ms[ms.length - 1].created_at < since) break;
  }
  return out.map((m) => ({ item: m.item_name, qty: Math.abs(Number(m.quantity)), zone: m.zone_name, other: m.source, day: m.effective_date, at: m.created_at }));
}
const near = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
/* After Move it: Ricotta Restaurant's record must show every item moving out of From into To once, in
   exactly the amount sent (all lines of an item together), on the right day, and nothing else. */
async function checkMoveRecord(t, pressedAt) {
  const items = new Map((catalogNow?.titems ?? []).map((i) => [i.name, i]));
  const need = new Map();
  for (const l of t.lines) {
    const opt = TR.unitOptions(items.get(l.item)).find((o) => o.name === l.unit);
    if (!opt) return { found: false, note: `${l.item}'s unit couldn't be checked` };
    need.set(l.item, (need.get(l.item) ?? 0) + l.qty * opt.factor);
  }
  const day = t.rrYesterday ? t.forDay : null;   // backdated: its record shows the day; otherwise its own today
  let note = "";
  for (let tries = 0; tries < 5; tries++) {
    if (tries) await sleep(2500);
    const rows = await movementsSince(pressedAt - 120_000, ["transfer_out"]).catch(() => null);
    if (!rows) { note = "Rico couldn't read Ricotta Restaurant's stock record"; continue; }
    const mine = rows.filter((m) => flat(m.zone) === flat(t.from) && flat(m.other) === flat(t.to));
    const got = new Map();
    for (const m of mine) got.set(m.item, (got.get(m.item) ?? 0) + m.qty);
    const off = [...need].filter(([n, q]) => !near(got.get(n) ?? 0, q)).map(([n, q]) => `${n}: ${got.get(n) ?? 0} instead of ${q}`);
    const extra = [...got.keys()].filter((n) => !need.has(n));
    const wrongDay = day ? mine.filter((m) => need.has(m.item) && m.day !== day).map((m) => m.item) : [];
    if (!off.length && !extra.length && !wrongDay.length) return { found: true, note: "" };
    note = [off.length ? `amounts in its record differ (${off.join("; ")})` : "", extra.length ? `it also shows ${extra.join(", ")} moved` : "", wrongDay.length ? `not dated ${day}: ${[...new Set(wrongDay)].join(", ")}` : ""].filter(Boolean).join("; ");
  }
  return { found: false, note };
}
/* After Save: one receipt's lines arrive in the stock record together (one moment). That group must
   have exactly our items, amounts (in base units) and storage. */
async function checkReceiptRecord(r, pressedAt, tries = 5) {
  const items = new Map((catalogNow?.items ?? []).map((i) => [i.name, i]));
  const need = new Map();
  for (const l of r.lines) {
    const item = items.get(l.item), opt = !l.unit ? { factor: 1 } : R.unitOptions(item).find((o) => o.label === l.unit);
    if (!item || !opt) return { ok: null, note: `${l.item}'s unit couldn't be checked` };
    need.set(l.item, (need.get(l.item) ?? 0) + l.qty * opt.factor);
  }
  let read = false;
  for (let n = 0; n < tries; n++) {
    if (n) await sleep(2500);
    const rows = await movementsSince(pressedAt - 120_000, ["purchase_in"]).catch(() => null);
    if (!rows) continue;
    read = true;
    const groups = new Map();
    for (const m of rows) groups.set(m.at, [...(groups.get(m.at) ?? []), m]);
    for (const g of groups.values()) {
      const names = new Set(g.map((m) => m.item));
      if (names.size !== need.size || [...need.keys()].some((n) => !names.has(n))) continue;
      const got = new Map();
      for (const m of g) got.set(m.item, (got.get(m.item) ?? 0) + m.qty);
      const off = [...need].filter(([n, q]) => !near(got.get(n), q)).map(([n, q]) => `${n}: ${got.get(n)} instead of ${q}`);
      const zones = [...new Set(g.map((m) => m.zone))].filter((z) => flat(z) !== flat(r.zone));
      return off.length || zones.length ? { ok: false, note: [off.join("; "), zones.length ? `received into ${zones.join(", ")}, not ${r.zone}` : ""].filter(Boolean).join("; ") } : { ok: true, note: "" };
    }
  }
  return { ok: null, unread: !read, note: read ? "Rico couldn't find this receipt in Ricotta Restaurant's stock record" : "Rico couldn't read Ricotta Restaurant's stock record" };
}
const treport = (id, body) => api(`helper/transfers/${id}/report`, { method: "POST", body: { ...body, op: newId() } });
const erbilDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const dayBefore = (day) => { const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
/* Picks an option in one of the page's search lists by its name exactly (an item's option also shows
   its stock, which is left out of the comparison). */
async function pickByName(trigger, name, what) {
  await trigger.click();
  const box = page.getByRole("listbox").last();
  await box.waitFor({ state: "visible", timeout: 8000 });
  const search = page.locator("input[placeholder^='Search']").last();
  if (await search.isVisible().catch(() => false)) await search.fill(String(name).split(" - ")[0].split(" · ")[0].slice(0, 30));
  await page.waitForFunction(() => { const o = [...document.querySelectorAll("[role=listbox] [role=option]")]; return o.length && o.some((x) => x.textContent.trim() !== "-"); }, null, { timeout: 10_000 }).catch(() => {});
  const hits = await box.getByRole("option").evaluateAll((os, want) => os.map((o, i) => [i, (o.querySelector("span")?.textContent ?? "").replace(/\s+/g, " ").trim()]).filter(([, n]) => n === want).map(([i]) => i), flat(name));
  if (hits.length !== 1) { await page.keyboard.press("Escape"); stop(`${what} "${name}" was ${hits.length ? "found more than once" : "not found"} in Ricotta Restaurant.`); }
  await box.getByRole("option").nth(hits[0]).locator("button").click();
}
/* "3.2 کیلۆ available in Main Storage" read as an amount in base units, using the item's units. */
function availableBase(text, item) {
  const m = flat(text).match(/([\d.,]+)\s*(.*?)\s+available in/);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, "")), opt = TR.unitOptions(item).find((o) => o.name === m[2].trim());
  return opt ? n * opt.factor : null;
}
const transferRows = () => page.locator('main button[aria-haspopup="listbox"]:not([aria-label])');
const rowOf = (i) => page.locator('input[placeholder="amount"]').nth(i).locator('xpath=ancestor::div[.//button[@aria-label="Remove"]][1]');
/* An item with one unit (Parsley: دانە only) has no Unit menu, just the unit as plain text beside
   the amount. Returns the unit shown and the menu button when there is one. */
async function rowUnit(row) {
  const b = row.locator('button[aria-label="Unit"]');
  if (await b.count()) return { button: b, unit: flat(await b.innerText()) };
  const plain = row.locator("div.grid > span").first();
  return { button: null, unit: (await plain.count()) ? flat(await plain.innerText()) : "" };
}
/* The day: "Record for yesterday" puts a transfer on the day before, so it is only done on the day
   after the one it is for; a normal one only on its own day. Anything else would land on a wrong date. */
/* The day: Ricotta Restaurant keeps its own day, which changes at 3:00 in the morning in Erbil (it runs
   on UTC), and its "Record for yesterday" means the day before its own day. So Rico decides from
   Ricotta Restaurant's day: the transfer's day is its today (switch off) or its yesterday (switch on);
   any other day can't be recorded there, and he stops before filling anything in. (On 7 Nov at 2:30
   in the morning its "yesterday" was 5 Nov, which is how 6 Nov's transfers got dated 5 Nov.) */
const rrDay = () => new Date().toISOString().slice(0, 10);
function checkDay(t) {
  const R = rrDay();
  if (!t.forDay) return { yesterday: !!t.yesterday };
  if (t.forDay === R) return { yesterday: false };
  if (t.forDay === dayBefore(R)) return { yesterday: true };
  stop(`This transfer is for ${t.forDay}, but Ricotta Restaurant is on ${R} now (its day changes at 3:00 in the morning, Erbil time), so it can't be recorded on ${t.forDay} there. Nothing was moved. Send it again after 3:00, or with Record for yesterday set for the day it belongs to.`);
}
let tfFillingAt = null;   // the line being filled in, for a readable message if Rico gets stuck
async function fillTransfer(t, takeForm) {
  tfFillingAt = null;
  t.rrYesterday = checkDay(t).yesterday;
  // Against the lists as they are now (re-read if older than 10 minutes): stock and names.
  if (!catalogNow || Date.now() - catalogNow.at > 2 * 60_000) await readCatalog().catch((e) => log("Could not re-read the lists:", e.message));
  if (catalogNow) {
    const c = TR.check({ from: t.from, to: t.to, yesterday: false, lines: t.lines }, catalogNow, {});
    if (c.errors.length) stop(`This transfer doesn't match Ricotta Restaurant now (${c.errors.map((e) => (e.line ? "item " + e.line + ": " : "") + e.code).join(", ")}). Nothing was moved.`);
  }
  await go("/inventory/transfer", t.id);
  await page.getByText("Move stock between storages").first().waitFor({ timeout: 20_000 });
  const fromB = page.locator('button[aria-label="From storage"]'), toB = page.locator('button[aria-label="To storage"]');
  if (!/Choose/.test(await fromB.innerText())) stop("The Move between storages form in Ricotta Restaurant was not empty. Rico did not touch it.");
  takeForm();
  await pickByName(fromB, t.from, "Storage");
  await pickByName(toB, t.to, "Storage");
  const yb = page.getByRole("button", { name: /^Record for yesterday/ });
  if (((await yb.getAttribute("aria-pressed")) === "true") !== !!t.rrYesterday) await yb.click();
  const items = new Map((catalogNow?.titems ?? []).map((i) => [i.name, i]));
  for (let i = 0; i < t.lines.length; i++) {
    const l = t.lines[i];
    tfFillingAt = { n: i + 1, item: l.item };
    if (i > 0) await page.getByRole("button", { name: /Add another item/ }).click();
    await pickByName(transferRows().nth(i), l.item, `Item ${i + 1}`);
    const u = await rowUnit(rowOf(i));
    if (u.unit !== flat(l.unit)) {
      if (!u.button) stop(`Item ${i + 1} (${l.item}) can only be moved in ${u.unit || "one unit"} in Ricotta Restaurant, not ${l.unit}. Nothing was moved.`);
      await pickByName(u.button, l.unit, `Item ${i + 1}'s unit`);
    }
    await typeNumber(page.locator('input[placeholder="amount"]').nth(i), l.qty);
  }
  tfFillingAt = null;
  await page.evaluate(() => document.activeElement?.blur?.());
  await verifyTransfer(t, items, "after filling it in");
  return [`From ${t.from} to ${t.to}${t.yesterday ? ", recorded for yesterday" : ""}`, `${t.lines.length} items filled in, read back and checked against the stock available`];
}
/* Reads the whole form back: storages, Record for yesterday, the number of lines, and each line's
   item, unit and amount, and that each amount is there in the From storage right now. */
async function verifyTransfer(t, items, when) {
  const bad = (m) => stop(`Rico checked the transfer ${when} and stopped: ${m}. Nothing was moved.`);
  const [from, to, yesterday, n] = await Promise.all([
    page.locator('button[aria-label="From storage"]').innerText().then(flat),
    page.locator('button[aria-label="To storage"]').innerText().then(flat),
    page.getByRole("button", { name: /^Record for yesterday/ }).getAttribute("aria-pressed"),
    transferRows().count(),
  ]);
  if (from !== flat(t.from)) bad(`From reads "${from}"`);
  if (to !== flat(t.to)) bad(`To reads "${to}"`);
  const y = yesterday === "true";
  if (y !== !!t.rrYesterday) bad(`Record for yesterday is ${y ? "on" : "off"}`);
  if (n !== t.lines.length) bad(`the form has ${n} items, the transfer has ${t.lines.length}`);
  const need = new Map();
  for (let i = 0; i < t.lines.length; i++) {
    const l = t.lines[i], row = rowOf(i), item = items.get(l.item);
    const trigger = transferRows().nth(i);
    const [name, { unit }, q, available] = await Promise.all([
      trigger.getAttribute("title").then(async (title) => flat(title ?? await trigger.innerText())),
      rowUnit(row),
      page.locator('input[placeholder="amount"]').nth(i).inputValue().then(digits),
      row.locator("p", { hasText: "available in" }).innerText().catch(() => ""),
    ]);
    if (name !== flat(l.item)) bad(`item ${i + 1} reads "${name}", not "${l.item}"`);
    if (unit !== flat(l.unit)) bad(`item ${i + 1}'s unit reads "${unit}", not "${l.unit}"`);
    if (Number(q) !== Number(l.qty)) bad(`item ${i + 1}'s amount reads ${q}, not ${l.qty}`);
    const opt = TR.unitOptions(item).find((o) => o.name === l.unit);
    if (!item || !opt) bad(`item ${i + 1}'s unit can't be checked`);
    need.set(l.item, (need.get(l.item) ?? 0) + l.qty * opt.factor);
    const have = availableBase(available, item);
    if (have == null) bad(`item ${i + 1}: the stock available couldn't be read`);
    if (need.get(l.item) > have + 1e-9) bad(`item ${i + 1} (${l.item}): only ${TR.inCounting(item, have).qty} ${TR.inCounting(item, have).unit} is in ${t.from} now`);
  }
}
/* After Move it: Ricotta Restaurant either refuses a line in red (and may have moved the others) or
   clears the form. Then the transfer is looked for in Recent transfers. */
/* Each item's amount in base units (all its lines together), from the lists Rico last read. */
function baseAmounts(t) {
  const items = new Map((catalogNow?.titems ?? []).map((i) => [i.name, i])), need = new Map();
  for (const l of t.lines) {
    const opt = TR.unitOptions(items.get(l.item)).find((o) => o.name === l.unit);
    if (!opt) return null;
    need.set(l.item, (need.get(l.item) ?? 0) + l.qty * opt.factor);
  }
  return need;
}
/* Just before Move it: the transfer as the app has it now is the approved one, exactly as filled in,
   and Move it was not pressed for it yet. After an earlier attempt (pressed, then Rico stopped) the
   stock record must not show it moved since then. If that can't be read, Rico stops rather than guess. */
async function readyToMove(t) {
  const now = await api(`helper/transfers/${t.id}`);
  if (now.status !== "moving") stop(`The transfer is "${now.status}" in the app now, not approved. Nothing was moved.`);
  if (!approvedByPerson(now)) stop("The app doesn't show a person's approval for this transfer. Nothing was moved.");
  if (now.pressedAt) stop("Move it was already pressed for this transfer. Rico won't press it again. Check Recent transfers in Ricotta Restaurant.");
  if (!sameTransfer(now, t)) stop("The transfer changed in the app after Rico filled it in. Nothing was moved; send it again for a new photo.");
  if (!now.priorPressedAt) return "Approval checked: this is the transfer that was approved";
  const need = baseAmounts(t);
  const rows = await movementsSince(Date.parse(now.priorPressedAt) - 120_000, ["transfer_out"]).catch(() => null);
  if (!need || !rows) stop("Move it was pressed for this transfer before, and Rico couldn't read Ricotta Restaurant's stock record to see whether that went through. Nothing was moved. Check Recent transfers there.");
  if (moveInRecord(rows, t, need, Date.parse(now.priorPressedAt) - 120_000)) stop(`Move it was pressed for this transfer before, and Ricotta Restaurant's stock record shows these items moved from ${t.from} to ${t.to} since then. Rico stopped so nothing moves twice. Check Recent transfers there.`);
  return "Approval and stock record checked: the earlier attempt didn't move it";
}
async function pressMove(t) {
  const ready = await readyToMove(t);
  requireRestaurantOrigin(page.url());
  await verifyTransfer(t, new Map((catalogNow?.titems ?? []).map((i) => [i.name, i])), "just before moving");
  // Recorded before pressing (if it can't be recorded, Rico doesn't press): the app then knows Move it
  // may have happened, whatever comes after.
  await treport(t.id, { pressed: true, log: [ready, "Pressing Move it"] });
  requireRestaurantOrigin(page.url());
  pressedMove = true;
  const pressedAt = Date.now();
  await page.getByRole("button", { name: /^Move it$/ }).click();
  // Ricotta Restaurant then shows "Moved! Moved 24 items from Main Storage to Appetizers." with a
  // "Move something else" button, or refuses a line in red ("Insufficient stock ...").
  const outcome = await page.waitForFunction(() => {
    const txt = document.querySelector("main")?.innerText ?? "";
    if (/Insufficient stock|cannot|failed|error/i.test(txt)) return "refused";
    const m = txt.match(/Moved\s+(\d+)\s+items?\s+from\s+(.+?)\s+to\s+(.+?)\.(\s|$)/);
    if (m) return JSON.stringify({ n: +m[1], from: m[2].trim(), to: m[3].trim() });
    const to = document.querySelector('button[aria-label="To storage"]');
    return to && /Choose/.test(to.textContent) ? "cleared" : false;
  }, null, { timeout: 90_000 }).then((h) => h.jsonValue()).catch(() => "unknown");
  if (outcome === "refused") {
    await photo(page, t.id, "after", "transfers").catch(() => {});
    const msg = flat(await page.locator("main").innerText()).match(/(Insufficient stock[^.]*\.|[^.]*(cannot|failed|error)[^.]*\.)/i)?.[0] ?? "a line was refused";
    stop(`Ricotta Restaurant refused part of this transfer: "${msg}". Other lines may have moved. Check Recent transfers there before doing anything.`);
  }
  if (outcome === "unknown") stop("Ricotta Restaurant didn't say the transfer moved, so Rico can't tell whether it did. Check Recent transfers there before doing anything.");
  // The "after" photo is the proof: taken on Ricotta Restaurant's own "Moved!" message.
  await photo(page, t.id, "after", "transfers");
  if (outcome === "cleared") return { found: false, note: "Ricotta Restaurant cleared the form without a Moved message; please check Recent transfers" };
  const said = JSON.parse(outcome);
  const off = [said.n !== t.lines.length ? `${said.n} items, not ${t.lines.length}` : "", flat(said.from) !== flat(t.from) ? `from ${said.from}` : "", flat(said.to) !== flat(t.to) ? `to ${said.to}` : ""].filter(Boolean);
  if (off.length) return { found: false, note: `Ricotta Restaurant said it moved ${off.join(", ")}. Please check Recent transfers` };
  // The proof: Ricotta Restaurant's own stock record, line by line.
  return checkMoveRecord(t, pressedAt);
}
let pressedMove = false;
async function workTransfer(t) {
  pressedMove = false;
  let ownsForm = false;
  const takeForm = () => { ownsForm = true; };
  log(`transfer ${t.id.slice(0, 8)} ${t.status} ${t.from} -> ${t.to}`);
  try {
    if (t.status === "filling") {
      const steps = await fillTransfer(t, takeForm);
      if (!await photo(page, t.id, "before", "transfers")) stop("Rico could not send a full photo of the transfer for approval. Retry to fill it in and take a new photo.");
      if (PRACTICE) {
        await go("/inventory/transfer", t.id);   // a reload clears the form there: nothing moves
        await treport(t.id, { status: "problem", problem: "Practice run: filled in, checked, photographed and cleared. Nothing was moved.", log: [...steps, "Practice: cleared"] });
        return;
      }
      if ((await api(`helper/transfers/${t.id}`)).status === "cancelled") { await go("/inventory/transfer", t.id); await treport(t.id, { log: [...steps, "Cancelled in the app. Cleared in Ricotta Restaurant; nothing was moved."] }); return; }
      // Sent with "Move without asking again": no second approval, as long as the sender still has that
      // setting on (the server checks it now; turned off since, it waits for approval instead).
      let waiting = !(t.auto && approvedByPerson(t));
      if (!waiting) {
        const u = await treport(t.id, { status: "moving", log: [...steps, "Photo taken. Sent to move without asking again: checking once more, then moving."] });
        if (u.status === "moving") t = { ...t, ...u, status: "moving", filled: true };
        else if (u.status === "review") waiting = true;
        else stop(`The transfer is "${u.status}" in the app now. Nothing was moved.`);
      } else await treport(t.id, { status: "review", log: [...steps, "Photo taken. Waiting for a person to approve it."] });
      if (waiting) for (;;) {
        await heartbeat(false);   // still here while waiting for approval (the app shows him on)
        await eveningCheck();
        const now = await api(`helper/transfers/${t.id}/wait`, { method: "POST", body: { wait: 50 } });
        if (now.status === "review") continue;
        if (now.status === "cancelled") { await go("/inventory/transfer", t.id); await treport(t.id, { status: "cancelled", log: ["Cleared in Ricotta Restaurant. Nothing was moved."] }); return; }
        if (now.status !== "approved") return;
        if (!approvedByPerson(now)) stop("The approval doesn't name a person. Nothing was moved.");
        if (!sameTransfer(now, t)) stop("The transfer changed in the app after Rico filled it in. Nothing was moved; send it again for a new photo.");
        await treport(t.id, { status: "moving", log: [`Approved by ${now.approvedBy === "yunis" ? "Yunis" : "Rozh"}`] });
        t = { ...now, status: "moving", rrYesterday: t.rrYesterday };
        break;
      }
    }
    if (t.status === "moving") {
      // Filled in again from the start (Ricotta Restaurant keeps no unfinished transfer), checked again
      // against the live stock, then moved.
      if (!t.filled) await fillTransfer(t, takeForm);   // still filled in when moved without a second approval
      const r = await pressMove(t);
      await treport(t.id, { status: "moved", result: { checked: r.found, note: r.note || null }, log: [r.found ? `Moved. Checked in Ricotta Restaurant's stock record: all ${t.lines.length} items moved once, in exactly these amounts, ${t.from} to ${t.to}${t.yesterday ? ", dated yesterday" : ""}.` : `Moved, but ${r.note}. Check Recent transfers in Ricotta Restaurant.`] });
      log(`moved ${t.from} -> ${t.to}`);
      await readCatalog().catch(() => {});   // the stock changed: the app shows it at once
    }
  } catch (e) {
    const where = tfFillingAt ? ` on item ${tfFillingAt.n} (${tfFillingAt.item})` : "";
    const msg = e instanceof Stop ? e.message
      : `Rico got stuck${where} and stopped (${String(e.message).split("\n")[0].slice(0, 120)}). ${pressedMove ? "Move it was already pressed: check Recent transfers in Ricotta Restaurant before doing anything." : "Nothing was moved; use Retry to send it again."}`;
    log("STOPPED:", msg, e instanceof Stop ? "" : `(${String(e.message).split("\n")[0]})`);
    if (ownsForm) {
      await photo(page, t.id, "problem", "transfers").catch(() => {});
      if (!pressedMove) await go("/inventory/transfer", t.id).catch(() => {});
    }
    await treport(t.id, { status: "problem", problem: msg, log: [msg] }).catch((x) => log("report failed:", x.message));
  }
}

/* ---------- One receipt ---------- */
let pressedSave = false, lastSaveChecked = true;
let catalogNow = null;   // the lists as Rico last read them from Ricotta Restaurant
async function work(r) {
  pressedSave = false;
  let ownsForm = false;
  const takeForm = () => { ownsForm = true; };
  log(`receipt ${r.id.slice(0, 8)} ${r.status} ${r.supplier} #${r.invoice}`);
  try {
    if (r.status === "filling") {
      // First a check against Ricotta Restaurant's lists as they are now (re-read if older than 10
      // minutes): an item, unit, supplier or zone renamed or removed since the receipt was sent, and
      // Rico stops before touching anything instead of guessing.
      if (!catalogNow || Date.now() - catalogNow.at > 2 * 60_000) await readCatalog().catch((e) => log("Could not re-read the lists:", e.message));
      if (catalogNow) {
        const c = R.check(r, catalogNow, {}, {});
        if (c.errors.length) stop(`This receipt no longer matches Ricotta Restaurant's lists (${c.errors.map((e) => (e.line ? "item " + e.line + ": " : "") + e.code).join(", ")}). Something was renamed or removed there. Nothing was filled in; fix the receipt and send it again.`);
      }
      // Already in Ricotta Restaurant (entered by hand, or an earlier attempt went through)? Then
      // nothing is filled in at all.
      const known = await checkNotInRestaurant(r, "before filling it in");
      const steps = [known, ...(await fill(r, takeForm))];
      if (!await photo(page, r.id, "before")) stop("Rico could not send a fresh photo for approval. Retry to fill the receipt and take a new photo.");
      if (PRACTICE) {
        await discard();
        await report(r.id, { status: "problem", problem: "Practice run: filled in, photographed and discarded. Nothing was saved.", log: [...steps, "Practice: discarded"] });
        return;
      }
      // Cancelled in the app while Rico was typing: nothing is saved, the form is cleared.
      if ((await api(`helper/receipts/${r.id}`)).status === "cancelled") {
        await discard().catch(() => {});
        await report(r.id, { log: [...steps, "Cancelled in the app. Discarded in Ricotta Restaurant; nothing was saved."] });
        return;
      }
      await report(r.id, { status: "review", log: [...steps, "Photo taken. Waiting for a person to approve it."] });
      r = await waitForApproval(r);
      if (!r) return;
    }
    if (r.status === "saving") {
      const text = await save(r, takeForm);
      const found = await findInInvoices(r).catch((e) => {
        log("Could not check the saved receipt in Invoices:", String(e.message).split("\n")[0]);
        return { tab: "", month: erbilDay().slice(0, 7), no: null, missing: [] };
      });
      // The row number in Invoices is only its place in the list (it moves when Ricotta Restaurant changes its
      // tabs), so the receipt is known by its tab, its invoice number and the day. Saved but not found in
      // Invoices is still a saved receipt (it was confirmed in the stock record): it just shows "Check this".
      const finance = { tab: found.tab, month: found.month, no: found.no, checked: lastSaveChecked && !found.missing };
      await report(r.id, { status: "saved", finance, log: [`Saved: "${text}"`, found.missing
        ? `Saved, but invoice #${r.invoice} couldn't be confirmed in Invoices${found.missing.length ? ` (looked in: ${found.missing.join(", ")})` : ""}. Please look for it there.`
        : `Found in Invoices, ${found.tab} tab, invoice #${r.invoice} (row ${found.no ?? "?"} today)`] });
      log(found.missing ? `saved invoice #${r.invoice} (not found in Invoices)` : `saved ${found.tab} invoice #${r.invoice}`);
    }
  } catch (e) {
    const msg = e instanceof Stop ? e.message : pressedSave
      ? `Rico ran into an error after pressing Save (${String(e.message).split("\n")[0]}). Check Invoices in Ricotta Restaurant before doing anything.`
      : `Rico ran into an error and stopped (${String(e.message).split("\n")[0]}). Nothing was saved.`;
    log("STOPPED:", msg);
    if (ownsForm) {
      await photo(page, r.id, "problem").catch(() => {});
      if (!pressedSave) await discard().catch(() => {});
    }
    await report(r.id, { status: "problem", problem: msg, log: [msg] }).catch((x) => log("report failed:", x.message));
  }
}
/* Waits (keeping the filled-in form open) until the receipt is approved or cancelled in the app. */
async function waitForApproval(r) {
  for (;;) {
    // The server answers the moment it is approved or cancelled (or after 20 s, then Rico asks again).
    await heartbeat(false);   // still here while waiting for approval (the app shows him on)
    await eveningCheck();
    const now = await api(`helper/receipts/${r.id}/wait`, { method: "POST", body: { wait: 50 } });
    // Marked "saving" before anything is pressed: if the Mac stops now, it is never saved a second time.
    if (now.status === "approved") {
      if (!approvedByPerson(now)) stop("The approval doesn't name a person. Nothing was saved.");
      if (!sameReceipt(now, r)) stop("The receipt changed in the app after Rico filled it in. Nothing was saved; send it again for a new photo.");
      await report(r.id, { status: "saving", log: [`Approved by ${now.approvedBy === "yunis" ? "Yunis" : "Rozh"}`] });
      return { ...now, status: "saving" };
    }
    if (now.status === "cancelled") {
      await discard().catch(() => {});
      await report(r.id, { status: "cancelled", log: ["Discarded in Ricotta Restaurant. Nothing was saved."] });
      return null;
    }
    if (now.status !== "review") return null;
  }
}

/* ---------- Last prices: Ricotta Restaurant's invoices ----------
   This month's invoices every 15 minutes, last month's once a day, and both at once when someone
   presses "Check all last prices" in Recipes. Rico reads the list, the server says which receipts are
   new or changed, and only their lines are read. Read only: nothing is changed in Ricotta Restaurant. */
const monthOf = (day) => day.slice(0, 7);
const prevMonthOf = (month) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); };
async function readInvoiceMonth(month, auto) {
  const [y, m] = month.split("-").map(Number);
  const to = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
  const j = await rrGet(`/api/v1/purchasing/receipts/summary?status=open&date_from=${month}-01&date_to=${to}&limit=2000`);
  if (!Array.isArray(j?.rows)) throw new Error("Ricotta Restaurant's invoice list came back in a shape Rico does not know");
  const plan = await api("helper/invoices/plan", { method: "POST", body: { month, rows: j.rows, auto } });
  if (plan?.skip) return { skipped: true, receipts: 0, read: 0 };
  const byId = new Map(j.rows.map((r) => [String(r.id), r]));
  let read = 0;
  for (let i = 0; i < plan.need.length; i += 10) {
    const got = [];
    for (const id of plan.need.slice(i, i + 10)) {
      const lines = await rrGet(`/api/v1/purchasing/receipts/${encodeURIComponent(id)}/lines`);
      got.push({ row: byId.get(id), lines: Array.isArray(lines) ? lines : lines?.lines ?? [] });
    }
    await api("helper/invoices/save", { method: "POST", body: { invoices: got } });
    read += got.length;
  }
  return { receipts: plan.receipts ?? j.rows.length, read };
}
let lastPrices = 0, pricesDay = null;
async function readPrices({ auto }) {
  const month = monthOf(erbilDay()), both = !auto || pricesDay !== erbilDay();
  try {
    const a = await readInvoiceMonth(month, auto);
    if (a.skipped) { lastPrices = Date.now(); return; }
    let receipts = a.receipts, read = a.read;
    if (both) { const b = await readInvoiceMonth(prevMonthOf(month), auto); receipts += b.receipts; read += b.read; pricesDay = erbilDay(); }
    lastPrices = Date.now();
    await api("helper/invoices/done", { method: "POST", body: { ok: true, receipts, read, auto } });
    log(`read the invoices: ${receipts} receipts${both ? " (this month and last)" : ""}, ${read} new or changed`);
  } catch (e) {
    log("Could not read the invoices:", e.message);
    // After a failed automatic read, again in 5 minutes.
    if (auto) lastPrices = Date.now() - 10 * 60_000;
    await api("helper/invoices/done", { method: "POST", body: { ok: false, error: String(e.message).split("\n")[0], auto } }).catch((x) => log("prices report:", x.message));
  }
}

/* ---------- Invoice research (asked in a Rico chat, rico-research.ts) ----------
   Open Ricotta Restaurant first, then read the selected ranges and receipts with its signed-in
   read-only endpoints. Native date/receipt clicks are only used when they can be verified. The viewer
   shows a labeled read-only preview of those same receipts if the native list can't open a row. */
async function research(job) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const r = await researchOnce(job, attempt);
    if (r !== "retry") return;
    log("research: Ricotta Restaurant wasn't ready, trying again");
    rrTok = null;
    await sleep(1500);
  }
}
async function researchOnce(job, attempt) {
  const plan = Array.isArray(job.plan) ? job.plan : [], items = (job.items ?? []).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  log(`research: going through ${plan.length} receipt(s)`);
  const send = (what, body) => api(`helper/research/${job.id}/${what}`, { method: "POST", body, timeout: 8000, retries: 0 })
    .catch((e) => { log("research report:", e.message); return null; });
  let checked = 0, last = null, native = null;
  try {
    const chunks = researchChunks(plan, job), seenIds = new Set(), rowsByMonth = new Map();
    await go("/inventory/invoices", null);
    await rrToken(true);
    await page.getByRole("button", { name: exact("Purchases") }).first().waitFor({ timeout: 5000 }).catch(() => {});
    let monthOnScreen = null, supplierOnScreen = null;
    for (const r of plan) {
      const date = researchDay(r.date), month = date.slice(0, 7), range = chunks.get(month);
      const id = String(r.id);
      if (seenIds.has(id)) throw new Error("The same invoice appeared twice in the research plan.");
      seenIds.add(id);
      const doneSupplier = last && r.supplier !== last ? last : null;
      last = r.supplier;
      const current = { supplier: r.supplier, invoice: r.invoice, date }, visual = { ...current, number: checked + 1, total: plan.length };
      const progress = await send("progress", { checked, current, ...(doneSupplier ? { supplier_done: doneSupplier } : {}) });
      if (progress?.stop) { log("research stopped"); return; }
      if (!progress) throw new Error("Ricotta Orders couldn't confirm that the invoice research is still running.");
      await native?.close().catch(() => {});
      native = null;
      await paintResearchReceipt(page, RR, visual);
      const newMonth = month !== monthOnScreen;
      if (newMonth) { monthOnScreen = month; supplierOnScreen = null; }
      if (!rowsByMonth.has(month)) {
        const found = await rrGet(researchSummary(range));
        if (!Array.isArray(found?.rows)) throw new Error("Ricotta Restaurant didn't return a valid invoice list for the requested dates.");
        rowsByMonth.set(month, new Map(found.rows.map(row => [String(row.id), row])));
      }
      const raw = rowsByMonth.get(month).get(id);
      if (!verifiedResearchRow(raw, r)) throw new Error(`Invoice #${r.invoice} on ${date} could not be verified in Ricotta Restaurant for the requested dates.`);

      const changedTab = supplierOnScreen !== r.supplier;
      let ownTab = false;
      if (changedTab) {
        const tab = page.getByRole("button", { name: exact(r.supplier) });
        if (await tab.count().catch(() => 0) === 1) { ownTab = await tab.click({ timeout: 1300 }).then(() => true, () => false); }
        if (!ownTab) {
          // Suppliers without their own tab appear under Purchases.
          const purchases = page.getByRole("button", { name: exact("Purchases") });
          if (await purchases.count().catch(() => 0) === 1) await purchases.click({ timeout: 1300 }).catch(() => {});
        }
        supplierOnScreen = r.supplier;
      }
      // Switching tabs may reload the list with its own default filters; prove identity before any click.
      if (newMonth) await paintResearchReceipt(page, RR, { ...visual, opening: month });
      const monthCommitted = await setResearchDate(page, RR, range).catch(() => false);
      native = await openResearchReceipt(page, RR, r, { waitMs: changedTab && monthCommitted ? 2600 : 0 }).catch(() => null);
      if (!native && ownTab) {
        const purchases = page.getByRole("button", { name: exact("Purchases") });
        if (await purchases.count().catch(() => 0) === 1) {
          await purchases.click({ timeout: 1300 }).catch(() => {});
          const ready = await setResearchDate(page, RR, range).catch(() => false);
          native = await openResearchReceipt(page, RR, r, { waitMs: ready ? 2200 : 0 }).catch(() => null);
        }
      }
      const got = researchLines(await rrGet(`/api/v1/purchasing/receipts/${encodeURIComponent(id)}/lines`), raw);
      const matching = items.length ? got.filter(l => items.some(i => String(l.item_name).toLowerCase().includes(i))) : got;
      const add = Object.create(null);
      if (items.length) for (const l of matching) {
        const name = String(l.item_name);
        add[name] = (add[name] ?? 0) + Number(l.quantity);
      }
      await paintResearchReceipt(page, RR, { ...visual, native: !!native, lines: matching.map(l => ({
        item: String(l.item_name).slice(0, 150), qty: Number(l.quantity), unit: String(l.unit_label ?? "").slice(0, 40),
      })) });

      // Don't call a receipt checked until the validated lines arrived and the copy used by the answer was saved.
      const saved = await api("helper/invoices/save", { method: "POST", body: { invoices: [{ row: raw, lines: got }] } });
      if (saved?.saved !== 1) throw new Error("Ricotta Orders did not confirm saving the verified invoice lines.");
      checked++;
      const next = await send("progress", { checked, current, found: add });
      if (next?.stop) { log("research stopped:", next.status); return; }
      if (!next) throw new Error("Ricotta Orders couldn't confirm the receipt research progress.");
      await sleep(650); // give both local and remote viewers time to show this verified receipt
    }
    await send("done", { ok: true, checked, ...(last ? { supplier_done: last } : {}) });
    log(`research: ${checked} receipt(s) checked`);
  } catch (e) {
    if (attempt === 1 && checked === 0 && !(e instanceof Stop)) { log("research:", e.message); return "retry"; }
    log("research failed:", e.message);
    await send("done", { ok: false, checked, error: String(e.message).split("\n")[0] });
  } finally {
    await native?.close().catch(() => {});
    await paintResearchReceipt(page, RR).catch(() => {});
  }
}

/* ---------- Main loop ---------- */
async function heartbeat(idle) {
  try { return await api("helper/heartbeat", { method: "POST", body: { version: VERSION, signedIn, idle, mode: PRACTICE ? "practice" : "real", sync: true, prices: true } }); } catch (e) { log("heartbeat:", e.message); return null; }
}
const viewMode = await api("helper/view-mode", { timeout: 3500, retries: 0 }).catch(() => null);
const inline = viewMode?.inline !== false;
await openBrowser(inline);
// The browser view is read-only and local to this Mac. Never send the sign-in page to the viewer.
const watch = inline ? startWatchServer({
  secret: TOKEN, capture: cachedCapture(page, RR, () => signedIn),
  onError: () => log("Local Ricotta viewer could not start"),
}) : null;
/* Watching from another device (her PC or phone): while someone watches, Rico looks about 3 times a second
   and sends a picture through the server (smaller ones than on the Mac) only when his screen or hand
   moved; otherwise just "the same" (a few bytes), which spares the free plan's data. Nothing is sent when
   nobody watches. Never a sign-in or password screen (captureWatchFrame refuses those). */
if (inline) (async function remoteFrames() {
  for (;;) {
    const w = await api("helper/watch/wait", { method: "POST", body: { wait: 25 }, timeout: 40_000, retries: 0 }).catch(() => null);
    if (!w) { await sleep(5000); continue; }
    if (!w.wanted) continue;
    let sent = null;
    for (;;) {
      const started = Date.now();
      markWatched();
      // Nothing changed since the last picture sent (and it is recent): no screenshot is taken at all.
      const since = sent && Date.now() - sent.at < REMOTE_RESEND_MS ? sent.state : null;
      const frame = await captureWatchFrame(page, RR, () => signedIn, 48, 1000, since).catch(() => null);
      const shot = frame ? (frame.same ? { same: true } : { image: frame.image, pointer: pointerHeader(frame.pointer) }) : null;
      const body = remoteFrameBody(shot, sent, Date.now());
      const r = await api("helper/watch/frame", { method: "POST", body, timeout: 8000, retries: 0 }).catch(() => null);
      if (!r?.wanted) break;
      if (body.image) sent = { ...shot, at: Date.now(), state: frame.tick != null ? { identity: frame.identity, tick: frame.tick } : null };
      else if (r.resend || !shot) sent = null;
      await sleep(Math.max(60, 330 - (Date.now() - started)));
    }
  }
})();
// Stopped (Stop Rico, Ctrl+C or closing Terminal): his browser windows close with him.
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, async () => { try { watch?.close(); await browser?.close(); await closeJoiner(); } finally { process.exit(0); } });
log(`Rico ${VERSION}${PRACTICE ? " (practice: nothing is saved)" : ""}`);
// Anything left half way when Rico last stopped is sorted out first (see the API's helper/recover).
await api("helper/recover", { method: "POST" }).then((x) => { if (x?.recovered) log(`picked up ${x.recovered} receipt(s) left half way`); }, (e) => log("recover:", e.message));
let lastCatalog = 0, summaryDay = null, summaryRetryAt = 0;
/* After 22:00 Baghdad, once a day: the evening check on Telegram. It uses no page, so it is also asked
   while a form waits for approval. Marked done only once the server answered (sent, or already sent
   today); after a failed ask it is asked again two minutes later. The server sends it once a day however
   often it is asked (telegram.ts dailySummary). */
async function eveningCheck() {
  if (PRACTICE || summaryDay === erbilDay() || Date.now() < summaryRetryAt || baghdadHour() < 22) return;
  const day = erbilDay();
  await api("helper/daily-summary", { method: "POST", body: {} })
    .then(() => { summaryDay = day; }, (e) => { log("evening check:", e.message); summaryRetryAt = Date.now() + 2 * 60_000; });
}
const baghdadHour = () => +new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Baghdad", hour: "2-digit", hourCycle: "h23" }).format(new Date());
const started = Date.now();
/* "Check now" in the app: the same read as every 5 minutes, straight away, and how it went. */
async function checkNow() {
  log("Check now: reading the lists from Ricotta Restaurant");
  try {
    await readCatalog({ sync: true });
    lastCatalog = Date.now();
    await api("helper/sync/done", { method: "POST", body: { ok: true } });
  } catch (e) {
    log("Check now failed:", e.message);
    await api("helper/sync/done", { method: "POST", body: { ok: false, error: String(e.message).split("\n")[0] } }).catch((x) => log("check now report:", x.message));
  }
  await restHome();
}
/* Between jobs Rico rests on Ricotta Restaurant's Inventory home page (as Rozh prefers). */
async function restHome() {
  if (new URL(page.url()).pathname === "/inventory") return;
  await go("/inventory").catch((e) => log("home:", e.message));
}
// Started for an invoice research in a Rico chat: that comes first, before the lists (the server keeps
// the lists fresh by itself), so she sees Rico at work within seconds of asking.
{
  const first = await api("helper/claim", { method: "POST", body: { wait: 0, only: "research", research: true } }).catch(() => ({}));
  if (first?.research) await research(first.research);
}
await readCatalog().then(() => { lastCatalog = Date.now(); }, (e) => log("Could not read the lists yet:", e.message));
await restHome();
/* A live screenshot when someone asks for one on Telegram: waits on the server, so it comes in a second
   or two, even while Rico is in the middle of a receipt. */
(async function shots() {
  for (;;) {
    try {
      const w = await api("helper/shot/wait", { method: "POST", body: { wait: 50 } });
      if (!w?.want) continue;
      requireRestaurantOrigin(page.url());
      // The same checks as the live window (watch.mjs): a Ricotta Restaurant inventory page with no
      // password box, both just before and just after the picture, on the same page. If the page changed
      // while it was taken (a sign-in appeared), the picture is thrown away and nothing is sent.
      const frame = await captureWatchFrame(page, RR, () => signedIn, 70, 5000).catch(() => null);
      if (!frame) { log("screenshot skipped: the screen was not safe to show (sign-in, or it changed while taken)"); continue; }
      const img = frame.image.toString("base64");
      const what = await page.title().catch(() => "");
      requireRestaurantOrigin(page.url());
      // Sent once: a picture sent twice after a lost answer would arrive twice on Telegram.
      await api("helper/shot", { method: "POST", retries: 0, timeout: 30_000, body: { chat: w.chat, image: img, caption: `Rico's screen at ${new Date().toLocaleTimeString("en-US", { timeZone: "Asia/Baghdad", hour: "numeric", minute: "2-digit", hour12: true })}${PRACTICE ? " (practice mode)" : ""}${what ? ": " + what : ""}` } });
      log("sent a live screenshot");
    } catch (e) { log("screenshot:", e.message); await sleep(5000); }
  }
})();
for (;;) {
  const h = await heartbeat(true);
  let waited = false, busy = false;
  if (h?.checkNow) { await checkNow(); continue; }
  if (h?.pricesNow) { await readPrices({ auto: false }); await restHome(); continue; }
  if (h && !h.stopped) {
    // Waits up to 20 s on the server for a receipt (or a Check now), so it starts within a second or two.
    const { receipt, transfer, research: job, checkNow: check, pricesNow } = await api("helper/claim", { method: "POST", body: { wait: 50, mode: PRACTICE ? "practice" : "real", transfers: true, sync: true, prices: true, research: true } }).catch((e) => { log("claim:", e.message); return {}; });
    // After a job (its form finished or left, Rico back on the home page) the overdue checks below get
    // their turn before the next job: a queue that never empties can't put them off for ever.
    if (check) { await checkNow(); busy = true; }
    else if (pricesNow) { await readPrices({ auto: false }); await restHome(); busy = true; }
    else if (receipt) { await work(receipt); await restHome(); busy = true; }
    else if (transfer) { await workTransfer(transfer); await restHome(); busy = true; }
    else if (job) { await research(job); await restHome(); busy = true; }
    else waited = true;
  }
  // Every 5 minutes (new stock, items, suppliers and unit changes show up soon); after a failed read, again a minute later.
  if (Date.now() - lastCatalog > (lastCatalog ? 5 * 60_000 : 60_000)) { await readCatalog().then(() => { lastCatalog = Date.now(); }, (e) => { log("Could not read the lists yet:", e.message); lastCatalog = Date.now() - 4 * 60_000; }); await restHome(); }
  // The invoices every 15 minutes, for the last prices (a minute after starting, then on time).
  if (Date.now() - lastPrices > (lastPrices ? 15 * 60_000 : 0) && Date.now() - started > 60_000) await readPrices({ auto: true });
  // After 22:00 Erbil, once a day: the evening check on Telegram (the server sends it only once).
  await eveningCheck();
  if (!waited && !busy) await sleep(3000);
}
