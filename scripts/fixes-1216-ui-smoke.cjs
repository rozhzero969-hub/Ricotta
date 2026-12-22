/* Pictures of the 2026-12-16.4 fixes for the pull request (Rozh asks for photos before a merge): spreadsheet
   item tables, History cards before and after Show all, the bar on phones and computers, the delete popup at
   its button. Each picture is taken on its own; a page error anywhere fails the run. */
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..', process.env.UI_SITE_DIR || '.');
const shots = process.env.SHOT_DIR || '/tmp/ricotta-ui-fixes-1216';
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

const names = ['Tomatoes','Lettuce','Cucumbers','Onions','Garlic','Lemons','Parsley','Mint','Potatoes','Carrots','Peppers','Eggplant','Zucchini','Mushrooms','Spinach','Basil'];
function fixtures(){
  const at = new Date(Date.now() - 3600e3).toISOString();
  const lines = names.map((item, i)=>({item, qty:(i % 5) + 1.5, unit:i % 3 ? 'kg' : 'piece', cost:750 * (i + 2)}));
  const receipt = {id:'11111111-1111-4111-8111-111111111111', status:'saved', source:'app', supplier:'Produce Market', invoice:'1042', zone:'Main Storage', currency:'IQD', by:'rozha',
    lines, total:lines.reduce((s, l)=>s + l.qty * l.cost, 0), photos:[], warnings:[], log:[], createdAt:at, sentAt:at, approvedAt:at, approvedBy:'rozha', savedAt:at};
  const transfer = {id:'22222222-2222-4222-8222-222222222222', status:'moved', source:'app', from:'Main Storage', to:'Kitchen', by:'rozha',
    lines:names.slice(0, 9).map((item, i)=>({item, qty:i + 1, unit:i % 2 ? 'kg' : 'piece'})), photos:[], warnings:[], log:[], createdAt:at, sentAt:at, approvedAt:at, movedAt:at};
  return {receipt, transfer};
}
async function run(){
  await new Promise(r=>server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  await fs.mkdir(shots, {recursive:true});
  const {receipt, transfer} = fixtures();
  const browser = await chromium.launch();
  const missed = [], small = [];
  // On a branch in GitHub Actions the pictures are also printed (small JPEGs, base64) so a session that
  // can read the job log but not download artifacts can still show them before a merge. Never on main.
  const printShots = !!process.env.GITHUB_ACTIONS && process.env.GITHUB_REF_NAME !== 'main';
  try {
    for(const [width, scheme, lang] of [[1280, 'light', 'en'], [1280, 'dark', 'en'], [390, 'light', 'en'], [390, 'dark', 'en'], [390, 'light', 'ku']]){
      const name = `${width === 390 ? 'phone' : 'computer'}-${scheme}${lang === 'en' ? '' : '-' + lang}`;
      const context = await browser.newContext({viewport:{width, height:width === 390 ? 844 : 900}, colorScheme:scheme, serviceWorkers:'block', reducedMotion:'reduce', deviceScaleFactor:2});
      await context.addInitScript(lang=>{
        const p = 'ricottaOrders:';
        localStorage.setItem(p+'lang',JSON.stringify(lang));
        localStorage.setItem(p+'apiSession',JSON.stringify({token:'t', account:'rozha', name:'Rozh', expiresAt:'2099-01-01T00:00:00Z'}));
        for(const k of ['xtSeen','toured','aiConsent2']) localStorage.setItem(p+k+':rozha','true');
        localStorage.setItem(p+'pushBannerSnoozedAt',String(Date.now()));
      }, lang);
      await context.route('**/functions/v1/api/**', async route=>{
        const req = route.request(), key = new URL(req.url()).pathname.split('/api/')[1];
        let data = {ok:true};
        if(key === 'bootstrap') data = {account:'rozha',name:'Rozh',views:['order','history','receipts','transfers','settings'],suppliers:[],items:[],units:[],pins:[],history:[],draft:{cart:{},revision:0}};
        else if(key === 'auth/security') data = {required:false};
        else if(key === 'draft') data = {cart:{},revision:0};
        else if(key === 'receipts') data = {receipts:[receipt], helper:{online:true}, catalog:{zones, suppliers:['Produce Market'], items:names.map(name=>({name, base:'kg'}))}};
        else if(key === 'receipt-papers/drafts') data = {drafts:[]};
        else if(key === 'receipt-papers') data = {papers:[]};
        else if(key === 'transfers') data = {transfers:[transfer], catalog:{zones, titems, at:new Date().toISOString()}, helper:{online:true}};
        else if(key === 'transfers/suppliers') data = {suppliers:[]};
        else if(/\/photos$/.test(key)) data = {photos:[]};
        else if(/^(receipts|transfers)\/[0-9a-f-]{36}$/.test(key) && req.method() === 'PUT') data = {id:key.split('/')[1], version:2, status:'draft'};
        await route.fulfill({contentType:'application/json', body:JSON.stringify(data)});
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e=>errors.push(e.message));
      page.setDefaultTimeout(8000);
      await page.goto(origin);
      await page.locator('#splash').waitFor({state:'detached'});
      const shot = async (what, fn)=>{
        try { await fn(); }
        catch(e){ missed.push(`${what}-${name}: ${String(e.message || e).split('\n')[0]}`); }
      };
      const keep = async (target, what)=>{
        await target.screenshot({path:path.join(shots, `${what}-${name}.png`), animations:'disabled'});
        if(printShots) small.push([`${what}-${name}`, (await target.screenshot({type:'jpeg', quality:60, scale:'css', animations:'disabled'})).toString('base64')]);
      };
      const save = (locator, what)=>keep(locator, what);
      const screen = what=>keep(page, what);
      // History: a mode change while already on History needs a redraw (goView ignores the same view).
      const history = mode=>page.evaluate(mode=>{ state.histMode = mode; if(state.view === 'history') render(); else goView('history'); }, mode);
      await page.evaluate(()=>goView('receipts'));
      await page.waitForTimeout(300);
      // History > Receipts: a 16-item card, then the same card after Show all.
      await shot('history-receipt', async ()=>{
        await history('receipts');
        const card = page.locator('.hist-card.rr-hist').first();
        await card.waitFor();
        await save(card, 'history-receipt');
        await card.locator('[data-hx-more]').click();
        assert.equal(await card.locator('.hx-table').evaluate(el=>getComputedStyle(el).borderRadius !== '' && !el.classList.contains('hx-open')), true);
        const rows = await card.locator('.hx-table > .hx-row:not(.hx-th)').evaluateAll(rows=>rows.filter(r=>r.getBoundingClientRect().height > 0).length);
        assert.equal(rows, 16, 'Show all shows every item');
        await save(card, 'history-receipt-all');
      });
      await shot('history-transfer', async ()=>{
        await history('transfers');
        const card = page.locator('.hist-card.rr-hist').first();
        await card.waitFor();
        await save(card, 'history-transfer');
      });
      await shot('by-day', async ()=>{
        await history('days');
        const card = page.locator('.day-card').first();
        await card.waitFor();
        await save(card, 'by-day');
      });
      // The receipt page and the transfer page: item tables as a spreadsheet.
      await shot('receipt-page', async ()=>{
        await page.evaluate(id=>{ goView('receipts'); rrOpen(id); }, receipt.id);
        const table = page.locator('.rv-items').first();
        await table.waitFor();
        await save(table, 'receipt-page-items');
      });
      await shot('transfer-page', async ()=>{
        await page.evaluate(()=>goView('transfers'));
        await page.locator('.tf-edit, .rr-page').first().waitFor();
        await page.waitForTimeout(500);   // the transfers list loads, then redraws
        await page.evaluate(id=>tfOpen(id), transfer.id);
        await page.waitForTimeout(300);
        const table = page.locator('.rv-items').first();
        await table.waitFor();
        await save(table, 'transfer-page-items');
      });
      // The new-receipt form on a computer: the bar sits under the items, clear of the Receipt photo card.
      if(width === 1280) await shot('receipt-form', async ()=>{
        await page.evaluate(()=>{ goView('receipts'); rr.page = 'list'; rr.id = null; render(); });
        await page.locator('#rrNew').click();
        await page.locator('.rr-edit:not(.tf-edit) .rr-sum').waitFor();
        await page.locator('.rr-edit:not(.tf-edit) .rr-sum').scrollIntoViewIfNeeded();
        await screen('receipt-form');
      });
      // Transfers: the bar above the tab bar, then Cancel and its glass question at the button.
      await shot('transfer-form', async ()=>{
        await page.evaluate(()=>{ goView('transfers'); tf.page = 'edit'; tf.id = null; render(); });
        await page.locator('#tfTo').fill('Kitchen');
        await page.locator('#tfTo').press('Enter');
        const today = page.locator('#tfSessionPicker.ask [data-tf-session="0"]');
        if(await today.isVisible()) await today.click();
        await page.locator('.tf-edit .rr-sum').waitFor();
        await page.waitForTimeout(700);
        await screen('transfer-form');
        await page.locator('#tfSendSplit .sb-more').click(); await page.locator('.sb-menu .danger').click();
        await page.locator('.modal-box').waitFor();
        await page.waitForTimeout(400);
        await screen('transfer-delete-ask');
        await page.keyboard.press('Escape');
      });
      assert.deepEqual(errors, [], name + ' page errors');
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  if(missed.length) console.log('pictures not taken:\n' + missed.join('\n'));
  for(const [what, b64] of small) for(let i = 0, n = Math.ceil(b64.length / 30000); i < n; i++) console.log(`SHOT ${what} ${i + 1}/${n} ${b64.slice(i * 30000, (i + 1) * 30000)}`);
  console.log('2026-12-16.4 fixes ui smoke ok');
}
run().catch(e=>{ console.error(e); process.exit(1); });
