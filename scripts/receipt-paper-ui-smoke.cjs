/* Single receipt photo, targeted phone capture and live updates with local fixtures. */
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
  let synced=[], target;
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
        if(key === 'bootstrap') data = {account:'rozha',name:'Rozh',views:['order','receipts','assistant','settings'],suppliers:[],items:[],units:[],pins:[],history:[],draft:{cart:{},revision:0}};
        else if(key === 'draft') data = {cart:{},revision:0};
        else if(key === 'receipts') data = {receipts:synced, helper:{online:true}, catalog:{zones:['Main Storage'],suppliers:['Produce'],items:[{name:'Lettuce',base:'kg'}]}};
        else if(key === 'receipt-papers/drafts') data={drafts:[{id:'33333333-3333-4333-8333-333333333333',supplier:'Golden Bread',invoice:'451',zone:'Main Storage',at:new Date().toISOString(),paperAt:null}]};
        else if(key === 'receipt-papers' && method === 'GET') data = {papers:tray};
        else if(key === 'receipt-papers' && method === 'POST'){ calls.push(['tray', req.postDataJSON().photo.slice(0, 4)]); tray.unshift({id:'22222222-2222-4222-8222-222222222222', at:new Date().toISOString(), url:img}); data = {papers:tray}; }
        else if(/^receipts\/[0-9a-f-]{36}\/paper$/.test(key)){
          if(method === 'GET') data = {version,paper:paperOn,paperAt:paperOn?synced[0]?.paperAt:null,url:paperOn ? img : null};
          else if(method === 'POST'){ const b = req.postDataJSON(); target=b.target; calls.push(['put', b.paper || b.photo.slice(0, 4)]); if(b.paper) tray.splice(tray.findIndex(p=>p.id === b.paper), 1); paperOn = true; data = {version:++version, paper:true, url:img, papers:tray}; }
          else { calls.push(['remove']); paperOn = false; data = {version:++version, paper:false, url:null, papers:tray}; }
        }
        else if(/^receipts\/[0-9a-f-]{36}$/.test(key) && method === 'PUT') data = {id:key.split('/')[1], version:++version, status:'draft'};
        await route.fulfill({contentType:'application/json', body:JSON.stringify(data)});
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e=>errors.push(e.message));
      page.setDefaultTimeout(6500);
      await page.goto(origin);
      await page.locator('#splash').waitFor({state:'detached'});
      await page.evaluate(()=>goView('receipts'));
      // Receipts opens on its list; New receipt opens the form.
      await page.locator('#rrNew').click();
      const card = page.locator('#rpCard');
      const jpeg = await fs.readFile(path.resolve(__dirname, '../ricotta-map.jpg'));
      page.on('filechooser', fc=>fc.setFiles({name:'r.jpg', mimeType:'image/jpeg', buffer:jpeg}));
      if(width === 390){
        // Phones ask one question per screen: the photo first, then it moves on to the supplier by itself.
        await page.locator('.rr-steps[data-step="photo"] [data-rs-pick]').click();
        await page.locator('.rr-steps[data-step="supplier"]').waitFor();
        assert.deepEqual(calls.at(-1),['put','/9j/']);
        await page.locator('.rs-chip').filter({hasText:'Photo added'}).click();
        await page.locator('.rr-steps[data-step="photo"] .rs-photo.has').waitFor();
        await page.locator('[data-rs-next]').click();
        await page.locator('.rr-steps[data-step="supplier"]').waitFor();
      } else {
      await card.waitFor();
      await card.locator('[data-dz]').click();
      await card.locator('.rp-on img').waitFor();
      assert.deepEqual(calls.at(-1),['put','/9j/']);
      assert.equal(await card.locator('.rp-tray,[data-rp-use]').count(),0);
      await card.locator('[data-rp-open]').click();
      const viewer=page.locator('.rp-sheet .rp-viewer');
      await viewer.waitFor();
      assert.equal(await page.locator('.rp-sheet [data-rp-close]').count(),0);
      assert.ok(await viewer.evaluate(async el=>{
        const image=el.querySelector('img');
        image.src='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="2000"></svg>';
        await image.decode();
        // A long photo opens big and scrolls inside the viewer with no scrollbar (Rozh, 2026-12-16); the panel itself stays put.
        const panel=el.closest('.sel-panel'), box=el.querySelector('.rp-big-scroll')||el.closest('.rp-big-scroll');
        return panel.scrollHeight<=panel.clientHeight+1 && !!box && box.scrollHeight>box.clientHeight && getComputedStyle(box).scrollbarWidth==='none';
      }));
      await viewer.click();
      await viewer.waitFor({state:'detached'});
      await card.locator('[data-rp-open]').click();
      await page.locator('.rp-sheet .sel-scrim').click({position:{x:4,y:4}});
      await viewer.waitFor({state:'detached'});
      await card.locator('[data-rp-add]').click();
      await page.waitForFunction(()=>rrFind(rr.id).paper && !document.querySelector('[data-rp-add]:disabled'));
      assert.equal(await card.locator('.rp-on img').count(),1);
      }
      if(width === 1280){
        if(shot) await page.screenshot({path:shot + '/rp-on.png'});
        await card.locator('[data-rp-remove]').click();
        await card.locator('.rp-on').waitFor({state:'detached'});
        assert.deepEqual(calls.at(-1), ['remove']);
        const row=await page.evaluate(()=>{
          window.oldInvoice=document.querySelector('#rrInvoice');
          oldInvoice.focus();
          oldInvoice.value='12345';oldInvoice.setSelectionRange(2,2);
          return rrFind(rr.id);
        });
        synced=[{...row,paper:true,paperAt:new Date().toISOString(),version:++version}];paperOn=true;
        await page.evaluate(()=>liveChanged({...live.kinds,receipts:12345},false));
        await card.locator('.rp-on img').waitFor();
        assert.ok(await page.evaluate(()=>document.activeElement===oldInvoice && oldInvoice.value==='12345' && oldInvoice.selectionStart===2));
        synced=[];paperOn=false;
        // No Add or refresh button: a photo added elsewhere appears by itself (Rozh, 2026-12-22).
        assert.equal(await card.locator('[data-rp-refresh],.rr-card-title button').count(),0);
        await page.locator('[data-cur=USD]').click();
        await page.locator('#rrRate').waitFor();
        if(shot)await page.screenshot({path:shot+'/rate.png'});

      } else {
        if(shot)await page.locator('.toast.show').first().waitFor({state:'hidden'});
        // The receipt camera: drafts are its modes. With no live camera here, the shutter opens the phone's own camera.
        await page.locator('#rpCamera').click();
        const entry=page.locator('.rc-cam [data-rc-mode]').filter({hasText:/Golden Bread/i});
        await entry.waitFor();
        assert.equal(await entry.getAttribute('aria-selected'),'true');
        assert.equal(await page.locator('.rc-tag').innerText(),'#451');   // the name shows once, in the strip (2026-12-16)
        const row=await page.evaluate(()=>{const s=document.querySelector('.rc-cam [data-rc-shoot]').getBoundingClientRect();return Math.abs(s.left+s.width/2-innerWidth/2);});
        assert.ok(row<=2,'the shutter sits in the middle: '+row);
        if(shot){await page.waitForTimeout(500);await page.screenshot({path:shot+'/photo-menu.png'});}
        const picking=page.waitForEvent('filechooser');
        const uploading=page.waitForRequest(r=>new URL(r.url()).pathname.endsWith('/33333333-3333-4333-8333-333333333333/paper')).catch(()=>null);
        await page.locator('[data-rc-shoot]').click();
        assert.equal(await (await picking).element().getAttribute('capture'),'environment');
        assert.ok(await uploading,JSON.stringify({calls,errors,target}));
        await page.locator('.rc-pill').filter({hasText:'Golden Bread'}).waitFor();
        await page.keyboard.press('Escape');
        await page.locator('.rc-cam').waitFor({state:'detached'});
        assert.equal(target.invoice,'451');
        assert.equal(target.supplier,'Golden Bread');
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('Receipt photo UI PASS: direct add, replace, remove, fitted viewer, live sync, phone photo step, phone receipt camera');
  } finally { await browser.close(); server.close(); }
}
run().catch(e=>{ console.error(e); process.exit(1); });
