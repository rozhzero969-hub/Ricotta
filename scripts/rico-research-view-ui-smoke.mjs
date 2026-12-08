/* Native Month picker / expanded invoice fixture based on the read-only POS inspection.
   Never uses a real sign-in, restaurant page, or order. */
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { openResearchReceipt, paintResearchReceipt, setResearchDate } from "../helper/research-view.mjs";

const server = createServer((req,res) => {
  if (req.method !== "GET") { res.writeHead(405); return res.end(); }
  res.setHeader("Content-Type","text/html; charset=utf-8");
  res.end(`<!doctype html><main><label>Month<input name="month" type="month" value="2026-12"></label>
    <table><tbody><tr class="cursor-pointer"><td>1</td><td>2026-12-06<span># 9017001</span></td><td>River Bakery · نانوایی ڕووبار3 items</td></tr></tbody></table></main>
    <script>
      const tbody=document.querySelector('tbody'), picker=document.querySelector('input');
      // Model the site's controlled input: Playwright fill changes the property but does not
      // commit the month or replace the table. Only a real keyboard change commits.
      picker.oninput=e=>{
        if(window.ignoreDate || (!e.isTrusted && !window.reactLike)) return;
        picker.setAttribute('value',picker.value);
        const day=picker.value+'-06';
        setTimeout(()=>{ tbody.innerHTML='<tr class="cursor-pointer"><td>1</td><td>'+day+'<span># 9017001</span></td><td>River Bakery · نانوایی ڕووبار3 items</td></tr>'; },250);
      };
      tbody.onclick=e=>{
        if(e.target.matches('button')) { window.wrongAction=true; return; }
        const row=e.target.closest('tr.cursor-pointer');
        if(!row) return;
        window.opened=true;
        if(row.nextElementSibling) row.nextElementSibling.remove();
        else row.insertAdjacentHTML('afterend','<tr><td colspan="3"><table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Total</th><th></th></tr></thead><tbody><tr><td>Lemon Pastry</td><td>27 kg</td><td>IQD 1</td><td>IQD 27</td><td><button>Waste</button></td></tr></tbody></table></td></tr>');
      };
    </script>`);
}).listen(0,'127.0.0.1');
await once(server,'listening');
const origin="http://127.0.0.1:"+server.address().port, browser=await chromium.launch();
try {
  const page=await browser.newPage();
  const date="2026-11-06", range={from:date,to:date};
  const plan={id:"plan-id",invoice:"9017001",supplier:"River Bakery",date};
  await page.goto(origin+"/inventory/invoices");
  assert.equal(await openResearchReceipt(page,origin,plan),null,"the same invoice number on another day is not clicked");
  await page.getByLabel("Month").fill("2026-10");
  assert.equal(await page.getByLabel("Month").getAttribute("value"),"2026-12","mere fill is not a committed change");
  assert.equal(await setResearchDate(page,origin,range),true,"a keyboard month step commits the requested older month");
  assert.equal(await page.getByLabel("Month").getAttribute("value"),"2026-11");
  const native=await openResearchReceipt(page,origin,plan,{waitMs:1100});
  assert.ok(native,"the matching older receipt opens its native item table");
  assert.equal(await page.evaluate(()=>window.opened),true);
  assert.equal(await page.getByRole("columnheader",{name:"Unit price"}).isVisible(),true);
  await native.close();
  assert.equal(await page.getByRole("columnheader",{name:"Unit price"}).count(),0,"close only presses the same receipt row");
  assert.equal(await page.evaluate(()=>window.wrongAction),undefined,"never press an action in the expanded lines");
  assert.equal(await setResearchDate(page,origin,{from:"2024-12-06",to:"2024-12-06"}),true,"another year and the December increment path commit");

  // Like the real page (React state): the month is set through the input's own setter and an input event.
  await page.goto(origin+"/inventory/invoices");
  await page.evaluate(()=>window.reactLike=true);
  assert.equal(await setResearchDate(page,origin,{from:"2026-09-03",to:"2026-09-03"}),true,"a React-style month change commits");
  assert.equal(await page.getByLabel("Month").getAttribute("value"),"2026-09");
  await paintResearchReceipt(page,origin,{...plan,number:1,total:2,opening:"2026-09"});
  assert.match(await page.locator("#rico-research-preview").innerText(),/Opening September 2026 in Ricotta Restaurant/);

  await page.goto(origin+"/inventory/invoices");
  await page.evaluate(()=>window.ignoreDate=true);
  assert.equal(await setResearchDate(page,origin,range),false,"changing field property without updating native state is not reported as verified");
  assert.equal(await openResearchReceipt(page,origin,plan),null,"unverified native filtering cannot click the stale row");
  assert.equal(await page.evaluate(()=>window.opened),undefined);
  await paintResearchReceipt(page,origin,{...plan,number:1,total:2,lines:[{item:"<b>Lemon Pastry</b>",qty:27,unit:"kg"}]});
  const fallback=page.locator("#rico-research-preview");
  assert.match(await fallback.innerText(),/read-only receipt preview/);
  assert.match(await fallback.innerText(),/2026-11-06/);
  assert.match(await fallback.innerText(),/<b>Lemon Pastry<\/b> · 27 kg/);
  assert.equal(await fallback.locator('b').count(),0,"receipt data is treated as text, not HTML");
  await paintResearchReceipt(page,origin);
  assert.equal(await fallback.count(),0,"temporary preview is cleared");
  console.log("Ricotta Assistant Live receipt fixture PASS: controlled Month keyboard, older receipt expansion, safe close, stale-date rejection, and read-only fallback.");
} finally { await browser.close(); server.close(); }
