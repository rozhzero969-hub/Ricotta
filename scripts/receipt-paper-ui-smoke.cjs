/* The receipt's own photo (Rozh, 2026-12-15): a photo taken on the phone waits in the tray and shows on the
   computer's receipt; one tap puts it on the receipt; a photo on a receipt that has an item goes on it
   directly; Remove takes it off. Local fixture only. */
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..', process.env.UI_SITE_DIR || '.');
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
const shot = process.env.SHOT_DIR;
async function run(){
  await new Promise(r=>server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port, img = origin + '/ricotta-map.jpg';
  const browser = await chromium.launch();
  const tray = [{id:'11111111-1111-4111-8111-111111111111', at:new Date(Date.now() - 120e3).toISOString(), url:img}];
  const calls = [];
  let paperOn = false, version = 1;
  try {
    for(const width of [1280, 390]){
      const context = await browser.newContext({viewport:{width, height:900}, serviceWorkers:'block', reducedMotion:'reduce'});
      await context.addInitScript(()=>{
        const p = 'ricottaOrders:';
        localStorage.setItem(p+'lang','"en"');
        localStorage.setItem(p+'apiSession',JSON.stringify({token:'t', account:'rozha', name:'Rozh', expiresAt:'2099-01-01T00:00:00Z'}));
        for(const k of ['xtSeen','toured','aiConsent2']) localStorage.setItem(p+k+':rozha','true');
        localStorage.setItem(p+'pushBannerSnoozedAt',String(Date.now()));
      });
      await context.route('**/functions/v1/api/**', async route=>{
        const req = route.request(), key = new URL(req.url()).pathname.split('/api/')[1], method = req.method();
        let data = {ok:true};
        if(key === 'bootstrap') data = {account:'rozha',name:'Rozh',views:['order','receipts','settings'],suppliers:[],items:[],units:[],pins:[],history:[],draft:{cart:{},revision:0}};
        else if(key === 'draft') data = {cart:{},revision:0};
        else if(key === 'receipts') data = {receipts:[], helper:{online:true}, catalog:{zones:['Main Storage'],suppliers:['Produce'],items:[{name:'Lettuce',base:'kg'}]}};
        else if(key === 'receipt-papers' && method === 'GET') data = {papers:tray};
        else if(key === 'receipt-papers' && method === 'POST'){ calls.push(['tray', req.postDataJSON().photo.slice(0, 4)]); tray.unshift({id:'22222222-2222-4222-8222-222222222222', at:new Date().toISOString(), url:img}); data = {papers:tray}; }
        else if(/^receipts\/[0-9a-f-]{36}\/paper$/.test(key)){
          if(method === 'GET') data = {url:paperOn ? img : null};
          else if(method === 'POST'){ const b = req.postDataJSON(); calls.push(['put', b.paper || b.photo.slice(0, 4)]); if(b.paper) tray.splice(tray.findIndex(p=>p.id === b.paper), 1); paperOn = true; data = {version:++version, paper:true, url:img, papers:tray}; }
          else { calls.push(['remove']); paperOn = false; data = {version:++version, paper:false, url:null, papers:tray}; }
        }
        else if(/^receipts\/[0-9a-f-]{36}$/.test(key) && method === 'PUT') data = {id:key.split('/')[1], version:++version, status:'draft'};
        await route.fulfill({contentType:'application/json', body:JSON.stringify(data)});
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e=>errors.push(e.message));
      await page.goto(origin);
      await page.locator('#splash').waitFor({state:'detached'});
      await page.evaluate(()=>goView('receipts'));
      const card = page.locator('#rpCard');
      await card.waitFor();
      if(width === 1280){
        // The photo from the phone is waiting on the computer's receipt, marked New; one tap puts it on.
        await card.locator('.rp-item').first().waitFor();
        assert.equal(await card.locator('.rp-new').count(), 1, 'the newest photo is marked New');
        if(shot) await page.screenshot({path:shot + '/rp-tray.png'});
        await card.locator('[data-rp-use]').first().click();
        await card.locator('.rp-on').waitFor();
        assert.deepEqual(calls.at(-1), ['put', '11111111-1111-4111-8111-111111111111']);
        assert.equal(await card.locator('.rp-item').count(), 0, 'the used photo leaves the tray');
        if(shot) await page.screenshot({path:shot + '/rp-on.png'});
        await card.locator('[data-rp-remove]').click();
        await card.locator('.rp-on').waitFor({state:'detached'});
        assert.deepEqual(calls.at(-1), ['remove']);
      } else {
        // The phone's blank receipt: a new photo goes to the tray, for the receipt typed on the computer.
        const jpeg = await fs.readFile(path.resolve(__dirname, '../ricotta-map.jpg'));
        page.on('filechooser', fc=>fc.setFiles({name:'r.jpg', mimeType:'image/jpeg', buffer:jpeg}));
        await card.locator('[data-rp-add]').first().click();
        await page.locator('.toast').filter({hasText:'Open the receipt on your computer'}).waitFor();
        assert.deepEqual(calls.at(-1), ['tray', '/9j/']);
        await card.locator('.rp-new').waitFor();
        if(shot) await page.screenshot({path:shot + '/rp-phone.png'});
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('Receipt photo UI PASS: the waiting photo shows on the computer marked New, Use puts it on the receipt and takes it out of the tray, Remove takes it off, a photo from a blank receipt on the phone goes to the tray');
  } finally { await browser.close(); server.close(); }
}
run().catch(e=>{ console.error(e); process.exit(1); });
