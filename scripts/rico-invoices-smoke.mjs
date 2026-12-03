// Ricotta Assistant finds a saved receipt in Invoices: in the supplier's own tab when it has one (the tab bar is drawn
// a moment after the data), otherwise in Purchases, and an invoice he can't find is reported (never thrown),
// so a saved receipt is never marked "stopped" for it. Runs Ricotta Assistant's real findInInvoices against a small
// page that behaves like Ricotta Restaurant's Invoices page, with the tabs drawn late.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import http from "node:http";
import { chromium } from "playwright";

const src = await readFile(new URL("../helper/rico-helper.mjs", import.meta.url), "utf8");
const from = src.indexOf("async function findInInvoices(r) {"), to = src.indexOf("/* ---------- One transfer between storages ---------- */");
assert.ok(from > 0 && to > from, "findInInvoices is in the helper");
const code = src.slice(from, to);

// A page like Invoices: "Purchases" appears at once, a supplier's own tab appears after `late` ms; each tab
// lists its receipts after a click; the three suppliers' receipts are only in their own tab. The page is
// built from this test's own settings (never from the request), as JSON with "<" escaped.
let setup = { own: null, late: 0 };
const pageHtml = () => {
  const cfg = JSON.stringify({ own: setup.own && { name: setup.own, rows: [`#98875 ${setup.own}`, `#98698 ${setup.own}`] }, late: setup.late }).replace(/</g, "\\u003c");
  return `<!doctype html><meta charset=utf-8><main><div id=bar></div><div id=list></div></main><script>
const cfg = ${cfg};
const tabs = { Purchases: ['#3673 Bread House Bakery', '#013 Gomrg'] }; if (cfg.own) tabs[cfg.own.name] = cfg.own.rows;
const bar = document.getElementById('bar'), list = document.getElementById('list');
function show(name){ list.textContent = ''; for (const t of tabs[name]) { const d = document.createElement('div'); d.setAttribute('role', 'row'); d.textContent = t; list.appendChild(d); } }
function add(name){ const b = document.createElement('button'); b.textContent = name; b.onclick = () => show(name); bar.appendChild(b); }
setTimeout(() => { add('Purchases'); show('Purchases'); }, 150);
if (cfg.own) setTimeout(() => add(cfg.own.name), cfg.late);
</script>`;
};

const server = http.createServer((_req, res) => { res.setHeader("content-type", "text/html; charset=utf-8"); res.end(pageHtml()); });
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch(), page = await browser.newPage();

async function run(receipt, opts) {
  setup = { own: opts?.own ?? null, late: opts?.late ?? 0 };
  const stub = { page, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), capture: async (_paths, load) => { await load(); return {}; }, photo: async () => {},
    go: async () => { await page.goto(base); }, exact: (s) => new RegExp(`^\\s*${String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`), stop: (m) => { throw new Error(m); } };
  const fn = new Function(...Object.keys(stub), `${code}; return findInInvoices;`)(...Object.values(stub));
  return fn(receipt);
}
const base_ = { id: "r1", supplier: "کۆگای مختار", invoice: "98875" };
try {
  // 1. The supplier's own tab is drawn 2 seconds after the page (the bug: Ricotta Assistant looked in Purchases only).
  let f = await run(base_, { own: "کۆگای مختار", late: 2000 });
  assert.equal(f.tab, "کۆگای مختار", "found in the own tab even though it was drawn late");
  assert.equal(f.missing, undefined);
  // 2. A supplier without an own tab: found in Purchases.
  f = await run({ id: "r2", supplier: "Bread House Bakery", invoice: "3673" });
  assert.equal(f.tab, "Purchases", "no own tab: Purchases");
  // 3. Invoice #3673 is present, but #367 must still be reported missing.
  f = await run({ id: "r3", supplier: "Bread House Bakery", invoice: "367" });
  assert.ok(Array.isArray(f.missing) && f.missing.includes("Purchases") && f.tab === "", "an invoice number prefix is not a match");
  const formSource = src.slice(src.indexOf('const receiptOwnerKey ='), src.indexOf('async function fill(r, takeForm)'));
  const discardSource = src.slice(src.indexOf('async function discard()'), src.indexOf('async function save(r, takeForm)'));
  const ordersReceipt = {...base_, zone:'Main Storage', retry:true, previousDraftPhoto:true};
  const dependencies = {
    page,
    go: async () => {},
    flat: value => String(value).trim(),
    requireRestaurantOrigin: url => assert.equal(new URL(url).origin, base),
    stop: message => { throw new Error(message); },
  };
  const fresh = new Function(...Object.keys(dependencies), formSource + discardSource + '; return freshReceiptForm;')(...Object.values(dependencies));
  await page.route(base + '/inventory/new-receipt', route => route.fulfill({
    contentType:'text/html',
    body:`<!doctype html><meta charset="utf-8"><p>Receipt details</p><p id="restored">We kept your unsaved receipt</p>
      <button aria-label="Supplier">${ordersReceipt.supplier}</button><button aria-label="Zone">Main Storage</button>
      <input placeholder="e.g. 1024" value="98875">
      <button onclick="document.querySelector('#discard').hidden=false">Cancel</button>
      <button hidden id="discard" onclick="document.querySelector('[aria-label=Supplier]').textContent='Select'; document.querySelector('input').value='';document.querySelector('#restored').hidden=true;this.hidden=true">Discard</button>`,
  }));
  await page.goto(base + '/inventory/new-receipt');
  await page.locator('#discard').evaluate(button=>button.addEventListener('click', ()=>window.discarded = true));
  await assert.rejects(fresh({...ordersReceipt,invoice:'98876'}), /could not be matched/);
  assert.equal(await page.evaluate(()=>window.discarded),undefined,'a different invoice is left in place');
  await assert.rejects(fresh({...ordersReceipt,retry:false}), /could not be matched/);
  assert.equal(await (await fresh(ordersReceipt)).innerText(),'Select');
  assert.equal(await page.evaluate(()=>window.discarded),true,'Retry discards the matching older draft before filling');
  assert.equal(await page.evaluate(()=>localStorage.getItem('ricotta-orders-receipt-owner')),ordersReceipt.id);
  // The receipt worker can only clear its own form, and invoice lookup is evidence after Save.
  const workSource = src.slice(src.indexOf("async function work(r) {"), src.indexOf("/* Waits (keeping the filled-in form open)"));
  class Stop extends Error {}
  async function runWorker(status, { ownsForm = false, fills = false, photoReady = true, inRestaurant = false, approval = null } = {}) {
    const events = [];
    const dependencies = {
      page: {}, log: () => {}, Stop, stop: message => { throw new Stop(message); }, catalogNow: { at: Date.now() }, R: { check: () => ({ errors: [] }) },
      fill: async (_r, takeForm) => { if (ownsForm || fills) takeForm(); if (fills) return []; throw new Stop("Ricotta Assistant could not fill this receipt."); },
      save: async () => { events.push("save"); return "Receipt sent"; }, findInInvoices: async () => { throw new Error("Invoices did not load"); },
      erbilDay: () => "2026-11-27", photo: async () => { events.push("photo"); return photoReady; },
      api: async () => ({status:"filling"}), PRACTICE: false, waitForApproval: async () => { events.push("wait"); return approval; },
      checkNotInRestaurant: async () => { events.push("checked"); if (inRestaurant) throw new Stop("Ricotta Restaurant already has invoice #1 from Bread House Bakery. Nothing was saved."); return "Invoice list checked"; },
      discard: async () => { events.push("discard"); }, report: async (_id, result) => { events.push(result); },
    };
    const work = new Function(...Object.keys(dependencies),
      `let pressedSave = false, lastSaveChecked = true; ${workSource}; return work;`)(...Object.values(dependencies));
    await work({ ...base_, status });
    return events;
  }
  let events = await runWorker("filling");
  assert.deepEqual(events.filter((e) => typeof e === "object").map((e) => e.status), ["problem"], "a receipt opened by someone else is neither photographed nor discarded");
  events = await runWorker("filling", { ownsForm: true });
  assert.deepEqual(events.slice(0, 3), ["checked", "photo", "discard"], "Ricotta Assistant still cleans up the form he filled");
  events = await runWorker("filling", {fills:true});
  assert.deepEqual(events.slice(0, 2), ["checked", "photo"], "Ricotta Restaurant's invoice list is checked before anything is filled in");
  assert.equal(events[2].status, "review", "a filled receipt sends a photo before review");
  assert.equal(events.includes("save"), false, "no Save without a person's approval");
  events = await runWorker("filling", {fills:true, photoReady:false});
  assert.equal(events.at(-1).status, "problem", "a failed upload cannot reuse the previous approval photo");
  assert.equal(events.includes("save"), false);
  // Already in Ricotta Restaurant: stop and report, nothing filled in, nothing discarded, never saved.
  events = await runWorker("filling", {fills:true, inRestaurant:true});
  assert.deepEqual(events.slice(0, 1), ["checked"]);
  assert.equal(events.at(-1).status, "problem"); assert.match(events.at(-1).problem, /already has invoice/);
  assert.equal(events.some((e) => e === "photo" || e === "discard" || e === "save"), false, "a receipt already in Ricotta Restaurant is never entered again");
  // A receipt left at "approved" (no longer possible: claimed as "saving") is never saved by the worker.
  events = await runWorker("approved");
  assert.equal(events.includes("save"), false, "only a receipt marked saving after a person's approval is saved");
  events = await runWorker("saving");
  assert.equal(events[0], "save");
  assert.equal(events[1].status, "saved", "a confirmed save stays saved if invoice lookup throws");
  assert.equal(events[1].finance.checked, false);
  // Ricotta Assistant's own checks (helper/safety.mjs).
  const S = await import("../helper/safety.mjs");
  const sent = "2026-11-29T08:00:00.000Z";
  assert.equal(S.approvedByPerson({approvedBy:"rozha", approvedAt:"2026-11-29T08:01:00.000Z", sentAt:sent}), true);
  assert.equal(S.approvedByPerson({approvedBy:"auto", approvedAt:"2026-11-29T08:01:00.000Z", sentAt:sent}), false, "never an automatic approval");
  assert.equal(S.approvedByPerson({approvedBy:"yunis", approvedAt:"2026-11-29T07:59:00.000Z", sentAt:sent}), false, "an approval from an earlier send does not count");
  const rec = {supplier:"Bread House Bakery", invoice:"3673", zone:"Main Storage", currency:"IQD", delivery:null, lines:[{item:"Bread", unit:"دانە", qty:2, cost:500}]};
  assert.equal(S.sameReceipt(rec, {...rec, delivery:0}), true);
  assert.equal(S.sameReceipt(rec, {...rec, lines:[{...rec.lines[0], qty:3}]}), false, "a changed amount is not the approved receipt");
  assert.ok(S.invoiceInList([{invoice_number:"#03673", supplier_name:" Bread House Bakery "}], rec), "the invoice list match ignores # and leading zeros");
  assert.equal(S.invoiceInList([{invoice_number:"36730", supplier_name:"Bread House Bakery"}], rec), null);
  assert.equal(S.invoiceInList([{invoice_number:"3673", supplier_name:"Other"}], rec), null);
  const tr = {from:"Main Storage", to:"Pizza", yesterday:false, forDay:"2026-11-29", lines:[{item:"Lemon", unit:"کیلۆ", qty:2}]};
  assert.equal(S.sameTransfer(tr, {...tr}), true);
  assert.equal(S.sameTransfer(tr, {...tr, to:"Kebab"}), false);
  const need = new Map([["Lemon", 2000]]), at = "2026-11-29T09:00:00.000Z";
  assert.equal(S.moveInRecord([{item:"Lemon", qty:2000, zone:"Main Storage", other:"Pizza", at}], tr, need, Date.parse(at) - 1000), true, "an earlier Move it that went through is found");
  assert.equal(S.moveInRecord([{item:"Lemon", qty:2000, zone:"Main Storage", other:"Kebab", at}], tr, need, Date.parse(at) - 1000), false);
  assert.equal(S.moveInRecord([{item:"Lemon", qty:2000, zone:"Main Storage", other:"Pizza", at}], tr, need, Date.parse(at) + 1000), false, "only since the earlier press");
  assert.equal(S.safeToShow({origin:base, expected:base, path:"/inventory/new-receipt", hasPassword:false}), true);
  assert.equal(S.safeToShow({origin:base, expected:base, path:"/login", hasPassword:true}), false, "a screenshot never shows the sign-in page");
  console.log("Ricotta Assistant invoices PASS: late supplier tab, missing invoice, owned form cleanup, saved receipt status when lookup fails, invoice list checked first, no Save without approval, Ricotta Assistant safety checks");
} finally { await browser.close(); server.close(); }
