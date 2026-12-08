// Read-only invoice navigation for the visible helper. A date change is trusted only after the native
// Month control actually commits and the exact receipt row is visible. If the picker or layout changes, the helper
// can still show its own clearly labeled preview of authenticated, exact-date reads.
const summaryPath = "/api/v1/purchasing/receipts/summary";
export const researchDay = (value) => {
  const date = String(value ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const at = new Date(date + "T00:00:00Z");
  return Number.isFinite(at.getTime()) && at.toISOString().slice(0, 10) === date ? date : null;
};
const normalize = (value) => String(value ?? "").replace(/[\u200e\u200f\u2066-\u2069]/g, "").trim().replace(/\s+/g, " ").toLowerCase();
const invoice = (value) => normalize(value).replace(/^#\s*/, "");
export function researchChunks(plan, job) {
  const from = job.from == null ? null : researchDay(job.from);
  const to = job.to == null ? null : researchDay(job.to);
  if ((job.from != null && !from) || (job.to != null && !to) || (from && to && from > to)) throw new Error("The invoice research date range was invalid.");
  const chunks = new Map();
  for (const row of plan) {
    const day = researchDay(row?.date);
    if (!day || !String(row?.id ?? "").trim() || !invoice(row?.invoice) || !normalize(row?.supplier)
        || (from && day < from) || (to && day > to)) throw new Error("A planned receipt was outside the requested dates or missing its invoice details.");
    const month = day.slice(0, 7), [year, m] = month.split("-").map(Number);
    const first = month + "-01", last = month + "-" + String(new Date(Date.UTC(year, m, 0)).getUTCDate()).padStart(2, "0");
    if (!chunks.has(month)) chunks.set(month, { from: from && from > first ? from : first, to: to && to < last ? to : last });
  }
  return chunks;
}
export const researchSummary = ({ from, to }) => summaryPath + "?status=open&date_from=" + from + "&date_to=" + to + "&limit=2000";
export function verifiedResearchRow(summary, plan) {
  return summary && String(summary.id) === String(plan.id)
    && researchDay(summary.entry_date) === researchDay(plan.date)
    && invoice(summary.invoice_number) === invoice(plan.invoice)
    && normalize(summary.supplier_name) === normalize(plan.supplier);
}
export function researchLines(result, row) {
  const lines = Array.isArray(result) ? result : result?.lines;
  const expected = Number(row.line_count);
  if (!Array.isArray(lines) || (Number.isFinite(expected) && lines.length < expected)
      || lines.some(l => !String(l?.item_name ?? "").trim() || l?.quantity == null || !Number.isFinite(Number(l.quantity)))) {
    throw new Error("Ricotta Restaurant didn't return the complete lines for a receipt; research couldn't verify it.");
  }
  return lines;
}
const onInvoices = (page, origin) => {
  const url = new URL(page.url());
  return url.origin === origin && url.pathname.replace(/\/$/, "") === "/inventory/invoices";
};
export async function setResearchDate(page, origin, range) {
  if (!onInvoices(page, origin)) return false;
  // The verified POS version uses a React-controlled, native Month input. Plain fill changes
  // the property but may not commit the table. A real keyboard month step commits React state.
  const picker = page.getByLabel(/^Month$/i).and(page.locator('input[type="month"]:visible:enabled'));
  if (await picker.count() !== 1) return false;
  const month = range.from.slice(0, 7);
  if (!researchDay(month + "-01") || range.to.slice(0, 7) !== month) return false;
  const committed = async () => onInvoices(page, origin) && await picker.inputValue() === month && await picker.getAttribute("value") === month;
  const settle = async (ms) => {
    for (const end = Date.now() + ms; Date.now() < end;) { if (await committed()) return true; await new Promise(r => setTimeout(r, 80)); }
    return committed();
  };
  // The list reloads after a month change ("Loading…"): wait for it, so the next row is the new month's.
  const loaded = async () => {
    const busy = page.getByText(/^Loading/);
    for (const end = Date.now() + 5000; Date.now() < end;) { if (!(await busy.count().catch(() => 0))) return; await new Promise(r => setTimeout(r, 120)); }
  };
  if (await committed()) return true;
  // Shown, so whoever watches sees the month being changed (2026-12-08, Rozh: it stayed on this month).
  await picker.scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {});
  await picker.evaluate((el) => { el.style.outline = "3px solid #a16a12"; el.style.outlineOffset = "2px"; setTimeout(() => { el.style.outline = ""; el.style.outlineOffset = ""; }, 1600); }).catch(() => {});
  // The page keeps the month in React state (onChange). React takes a change when the value is set the
  // way the browser itself sets it (the input's own value setter) followed by an input event.
  const set = await picker.evaluate((el, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!setter) return false;
    el.focus();
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }, month).catch(() => false);
  if (set && await settle(900)) { await loaded(); return true; }
  const n = Number(month.slice(5)), forward = n === 12;
  const neighbor = month.slice(0, 5) + String(n + (forward ? -1 : 1)).padStart(2, "0");
  try {
    await picker.fill(neighbor, { timeout: 1300 });
    await picker.press("ArrowLeft", { timeout: 1000 });
    await picker.press("ArrowLeft", { timeout: 1000 });
    await picker.press(forward ? "ArrowUp" : "ArrowDown", { timeout: 1000 });
    if (await settle(700)) { await loaded(); return true; }
  } catch {}
  return false;
}
export async function openResearchReceipt(page, origin, plan, { waitMs = 0 } = {}) {
  if (!onInvoices(page, origin)) return null;
  const wanted = invoice(plan.invoice), date = researchDay(plan.date), supplier = normalize(plan.supplier);
  if (!wanted || !date || !supplier) return null;
  // In the POS's purchase table, the second cell contains ISO date and invoice, and the third
  // starts with the supplier name (sometimes followed by an alternate name and line count).
  // Read only those cells; do not click a row found merely by an invoice number.
  const rows = page.locator("tr.cursor-pointer:visible");
  const sameDateAndNumber = value => normalize(value).replace(/\s+/g, "") === (date + "#" + wanted).replace(/\s+/g, "");
  const sameSupplier = label => {
    const name = normalize(label), suffix = name.startsWith(supplier) ? name.slice(supplier.length).trim() : null;
    return suffix === "" || suffix?.startsWith("·") || /^\d+\s+items?$/i.test(suffix ?? "");
  };
  let hits;
  const deadline = Date.now() + waitMs;
  while (true) {
    if (!onInvoices(page, origin)) return null;
    const cells = await rows.evaluateAll(es => es.map(el => [el.cells[1]?.innerText ?? "", el.cells[2]?.innerText ?? ""]));
    hits = cells.map(([id, label], i)=>sameDateAndNumber(id) && sameSupplier(label) ? i : -1).filter(i=>i>=0);
    if (hits.length || Date.now() >= deadline) break;
    await new Promise(resolve=>setTimeout(resolve, 160));
  }
  if (hits.length !== 1) return null;
  const row = rows.nth(hits[0]), cell = row.locator(":scope > td").nth(1);
  const detail = row.locator("xpath=following-sibling::tr[1]").locator(":scope > td[colspan] table");
  const itemHead = detail.getByRole("columnheader", { name: /^Item$/i });
  const isDetail = async () => await itemHead.isVisible() && await detail.getByRole("columnheader", { name: /^Qty$/i }).isVisible()
    && await detail.getByRole("columnheader", { name: /^Unit price$/i }).isVisible()
    && await detail.getByRole("columnheader", { name: /^Total$/i }).isVisible();
  const clickIdentity = async () => {
    if (!onInvoices(page, origin) || !sameDateAndNumber(await cell.innerText({ timeout: 1200 }))
        || !sameSupplier(await row.locator(":scope > td").nth(2).innerText({ timeout: 1200 })) || await cell.locator('button,a,input,select,[role="button"]').count()) return false;
    // The identity cell has no actions. The adjacent expanded item table has mutating buttons:
    // never click inside it, even when closing. Only the same identity cell is pressed again.
    await cell.click({ timeout: 1300 });
    return true;
  };
  try {
    if (!await isDetail()){
      if (!await clickIdentity()) return null;
      await itemHead.waitFor({ state:"visible", timeout:2600 });
    }
    if (await isDetail()) {
      return { close: async () => {
        if (onInvoices(page, origin) && await isDetail()) await clickIdentity();
      } };
    }
  } catch {}
  return null;
}
export async function paintResearchReceipt(page, origin, info = null) {
  if (!onInvoices(page, origin)) return;
  await page.evaluate(({ origin, info }) => {
    if (location.origin !== origin || location.pathname.replace(/\/$/, "") !== "/inventory/invoices"
        || document.querySelector('input[type="password"]')) return;
    const old = document.getElementById("rico-research-preview");
    if (!info) { old?.remove(); return; }
    const card = old || document.createElement("aside");
    card.id = "rico-research-preview";
    card.setAttribute("aria-label", "Ricotta Assistant Live invoice research");
    card.style.cssText = "position:fixed;z-index:2147483000;left:16px;bottom:16px;width:min(430px,calc(100vw - 32px));max-height:65vh;overflow:hidden;pointer-events:none;border:2px solid #a16a12;border-radius:14px;padding:14px 16px;background:#fffaf0;color:#241b10;box-shadow:0 8px 30px #0004;font:15px/1.4 system-ui;box-sizing:border-box";
    card.replaceChildren();
    const add = (tag, text) => { const el = document.createElement(tag); el.textContent = text; card.appendChild(el); return el; };
    add("strong", info.native ? "Ricotta Assistant Live · verified receipt" : "Ricotta Assistant Live · read-only receipt preview");
    if (info.opening) {
      const [y, m] = String(info.opening).split("-").map(Number);
      add("div", "Opening " + new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) + " in Ricotta Restaurant…");
    }
    add("div", info.supplier + " · #" + info.invoice + " · " + info.date);
    add("div", info.lines ? "Receipt " + info.number + " of " + info.total : "Reading receipt " + info.number + " of " + info.total + "…");
    if (info.lines) {
      for (const line of info.lines.slice(0, 8)) add("div", line.item + " · " + line.qty + (line.unit ? " " + line.unit : ""));
      if (info.lines.length > 8) add("div", "And " + (info.lines.length - 8) + " more line(s).");
      if (!info.lines.length) add("div", "No matching items on this verified receipt.");
    }
    if (!old) document.body.appendChild(card);
  }, { origin, info }).catch(() => {});
}
