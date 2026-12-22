/* The floating glass Total pill on receipts and transfers (Rozh, 2026-12-16): its words sit in the middle of
   the pill, top to bottom, with or without the small line under them. Saves pictures for the pull request. */
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..', process.env.UI_SITE_DIR || '.');
const shots = process.env.SHOT_DIR || '/tmp/ricotta-ui-glass-total';
const server = http.createServer(async (request, response)=>{
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  try {
    if(!file.startsWith(root + path.sep)) throw new Error('outside root');
    const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.woff2':'font/woff2', '.png':'image/png', '.svg':'image/svg+xml', '.jpg':'image/jpeg'};
    response.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    response.end(await fs.readFile(file));
  } catch { response.writeHead(404); response.end(); }
});
const zones = ['Main Storage', 'Kitchen'];
const titems = [{name:'Donuts', base:'piece', stock:{'Main Storage':10}}];
// How far the middle of the words is from the middle of the pill, in pixels.
const offCentre = el=>{
  const pill = el.getBoundingClientRect();
  const parts = [...el.children].filter(c=>getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().height > 0).map(c=>c.getBoundingClientRect());
  const top = Math.min(...parts.map(r=>r.top)), bottom = Math.max(...parts.map(r=>r.bottom));
  return {off:Math.abs((top + bottom) / 2 - (pill.top + pill.bottom) / 2), height:pill.height};
};
async function run(){
  await new Promise(r=>server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  await fs.mkdir(shots, {recursive:true});
  const browser = await chromium.launch();
  try {
    for(const [width, scheme] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]){
      const name = `${width === 390 ? 'phone' : 'computer'}-${scheme}`;
      const context = await browser.newContext({viewport:{width, height:900}, colorScheme:scheme, serviceWorkers:'block', reducedMotion:'reduce', deviceScaleFactor:2});
      await context.addInitScript(()=>{
        const p = 'ricottaOrders:';
        localStorage.setItem(p+'lang','"en"');
        localStorage.setItem(p+'apiSession',JSON.stringify({token:'t', account:'rozha', name:'Rozh', expiresAt:'2099-01-01T00:00:00Z'}));
        for(const k of ['xtSeen','toured','aiConsent2']) localStorage.setItem(p+k+':rozha','true');
        localStorage.setItem(p+'pushBannerSnoozedAt',String(Date.now()));
      });
      await context.route('**/functions/v1/api/**', async route=>{
        const req = route.request(), key = new URL(req.url()).pathname.split('/api/')[1];
        let data = {ok:true};
        if(key === 'bootstrap') data = {account:'rozha',name:'Rozh',views:['order','receipts','transfers','settings'],suppliers:[],items:[],units:[],pins:[],history:[],draft:{cart:{},revision:0}};
        else if(key === 'auth/security') data = {required:false};
        else if(key === 'draft') data = {cart:{},revision:0};
        else if(key === 'receipts') data = {receipts:[], helper:{online:true}, catalog:{zones, suppliers:['Produce'], items:[{name:'Lettuce',base:'kg'}]}};
        else if(key === 'receipt-papers/drafts') data = {drafts:[]};
        else if(key === 'receipt-papers') data = {papers:[]};
        else if(key === 'transfers') data = {transfers:[], catalog:{zones, titems, at:new Date().toISOString()}, helper:{online:true}};
        else if(key === 'transfers/suppliers') data = {suppliers:[]};
        else if(/^(receipts|transfers)\/[0-9a-f-]{36}$/.test(key) && req.method() === 'PUT') data = {id:key.split('/')[1], version:2, status:'draft'};
        await route.fulfill({contentType:'application/json', body:JSON.stringify(data)});
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e=>errors.push(e.message));
      page.setDefaultTimeout(8000);
      await page.goto(origin);
      await page.locator('#splash').waitFor({state:'detached'});
      // Receipts: the computer form has the glass bar (phones ask one question per screen instead).
      if(width === 1280){
        await page.evaluate(()=>goView('receipts'));
        await page.locator('#rrNew').click();
        const total = page.locator('.rr-edit:not(.tf-edit) .rr-sum .rr-sum-total');
        await total.waitFor();
        await total.scrollIntoViewIfNeeded();
        const m = await total.evaluate(offCentre);
        assert.ok(m.off <= 2, `${name} receipt: Total is ${m.off.toFixed(1)}px off the middle of its ${m.height}px pill`);
        await page.locator('.rr-edit:not(.tf-edit) .rr-sum').screenshot({path:path.join(shots, `receipt-${name}.png`), animations:'disabled'});
        // Rozh, 2026-12-16: the bar stays in its place, the four pills sit in one row with one even gap,
        // there is no Check button (Draft and Cancel are in the Send button's arrow since 2026-12-22), and the Total opens the Check window once there is an item.
        assert.equal(await page.locator('#rrCheck').isDisabled(), true, `${name}: Check opens with no items`);
        await page.evaluate(()=>{ const r = rrFind(rr.id); r.lines = [{item:'Lettuce', qty:2, unit:'kg', cost:1000}]; render(); });
        const bar = await page.evaluate(()=>{
          const s = document.querySelector('.rr-edit:not(.tf-edit) .rr-sum');
          const k = [...s.querySelectorAll('.rr-sum-total,.sb')].map(e=>e.getBoundingClientRect());
          // Rozh, 2026-12-17: one row when it fits; otherwise the Total sits above the three actions, both rows on one edge.
          const rows = new Set(k.map(r=>Math.round(r.top))).size, acts = rows === 1 ? k : k.slice(1);
          const rtl = document.documentElement.dir === 'rtl', edge = r=>Math.round(rtl ? r.right : r.left);
          return {pos:getComputedStyle(s).position, rows:rows <= 2, oneEdge:rows === 1 || edge(k[0]) === edge(k[1]),
            buttons:s.querySelectorAll('.sb').length, gaps:[...new Set(acts.slice(1).map((r, i)=>Math.round(rtl ? acts[i].left - r.right : r.left - acts[i].right)))], old:document.querySelectorAll('.rr-check-btn').length};
        });
        assert.deepEqual(bar, {pos:'static', rows:true, oneEdge:true, buttons:1, gaps:bar.gaps.length ? [10] : [], old:0}, `${name} receipt bar: ${JSON.stringify(bar)}`);
        await page.locator('#rrCheck').click();
        await page.locator('.ck2').waitFor();
        await page.keyboard.press('Escape');
        await page.locator('.ck2').waitFor({state:'detached'});
      }
      // Transfers: both sizes use the glass bar.
      await page.evaluate(()=>goView('transfers'));
      await page.locator('#tfTo').fill('Kitchen');
      await page.locator('#tfTo').press('Enter');
      const today = page.locator('#tfSessionPicker.ask [data-tf-session="0"]');
      if(await today.isVisible()) await today.click();
      const tTotal = page.locator('.tf-edit .rr-sum .rr-sum-total');
      await tTotal.waitFor();
      await tTotal.scrollIntoViewIfNeeded();
      const t = await tTotal.evaluate(offCentre);
      assert.ok(t.off <= 2, `${name} transfer: the count is ${t.off.toFixed(1)}px off the middle of its ${t.height}px pill`);
      await page.locator('.tf-edit .rr-sum').screenshot({path:path.join(shots, `transfer-${name}.png`), animations:'disabled'});
      assert.equal(await page.locator('.tf-edit .rr-sum').evaluate(e=>getComputedStyle(e).position), 'static', `${name}: the transfer bar should stay in its place`);
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log('glass total ui smoke ok');
}
run().catch(e=>{ console.error(e); process.exit(1); });
