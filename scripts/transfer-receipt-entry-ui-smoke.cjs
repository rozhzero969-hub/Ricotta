/* Uses the actual forms and a local fixture. No real receipts or transfers are sent. */
const {chromium} = require('playwright');
// A new Smart Transfer session first asks today or yesterday (Rozh, 2026-12-15); these checks work on today.
// Smart Transfer starts locked until a session is started with + (Rozh, 2026-12-16): + then Today.
const answerSession=async page=>{if(!(await page.locator('.tf-locked').count()))return;await page.locator('#tfSessBtn').click();await page.locator('#tfAskDay [data-d="0"]').click();await page.locator('#tfSmartEntry').waitFor();};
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
    const body = await fs.readFile(file);
    const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.woff2':'font/woff2', '.png':'image/png', '.svg':'image/svg+xml'};
    response.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    response.end(body);
  } catch { response.writeHead(404); response.end(); }
});
const views = ['order','history','receipts','transfers','stock','settings'];
const zones = ['Main Storage','Kitchen','Minibar'];
const titems = [
  {name:'Donuts', base:'piece', stock:{'Main Storage':10}},
  {name:'Potatoes', base:'گرام', count:{name:'کیلۆ', factor:1000}, stock:{'Main Storage':20000}},
  {name:'Oranges', base:'گرام', count:{name:'کیلۆ', factor:1000}, stock:{'Main Storage':5000}},
  {name:'Yellow Apple - سێوی زەرد', base:'گرام', count:{name:'کیلۆ',factor:1000}, stock:{'Main Storage':20000}},
  {name:'Yamama Pomegranate Molasses', base:'piece', stock:{'Main Storage':20}},
  {name:'Paper Cups', base:'piece', buy:{name:'کارتۆن',factor:20}, stock:{'Main Storage':200}},
  {name:'Dark Soy Sauce', base:'piece', stock:{'Main Storage':10}},
  {name:'Light Soy Sauce', base:'piece', stock:{'Main Storage':10}},
  {name:'Fixture barley', base:'piece', stock:{'Main Storage':0}},
  {name:'Fixture barley flakes', base:'piece', stock:{'Main Storage':8}},
  {name:'Fixture unmeasured', base:'piece', stock:{Kitchen:5}},

];
const ids = ['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'];
const date = '2026-11-22T12:00:00.000Z';
const transfers = ids.map((id,i)=>({id, by:'rozha', status:'draft', source:'app', version:1,
  from:zones[0], to:zones[i+1], yesterday:i===1, createdAt:date, lines:[i===0
    ? {item:'Donuts', qty:10, unit:'piece'} : {item:'Potatoes', qty:5, unit:'کیلۆ'}]}));
const queue = [], receiptSaves = [], readPages = [], pageStore = [];
let flagNewWarning = false;
async function run(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({viewport:{width:1320,height:900}, serviceWorkers:'block', reducedMotion:'reduce'});
    await context.addInitScript(()=>{
      const prefix = 'ricottaOrders:';
      localStorage.setItem(prefix+'lang','"en"');
      localStorage.setItem(prefix+'apiSession',JSON.stringify({token:'test-token', account:'rozha', name:'Rozh', expiresAt:'2099-01-01T00:00:00Z'}));
      for(const k of ['xtSeen','toured','aiConsent2']) localStorage.setItem(prefix+k+':rozha','true');
      localStorage.setItem(prefix+'pushBannerSnoozedAt',String(Date.now()));
    });
    await context.route('**/functions/v1/api/**', async route=>{
      const req = route.request(), key = new URL(req.url()).pathname.split('/api/')[1], method = req.method();
      let data = {ok:true}, status = 200;
      if(key === 'bootstrap') data = {account:'rozha',name:'Rozh',views,suppliers:[{id:'produce',name:'Produce'}],items:[{id:'p',supplierId:'produce',name:'Potatoes'}],units:[],pins:[],history:[],draft:{cart:{},revision:0}};
      else if(key === 'auth/security') data = {required:false};
      else if(key === 'transfers/session') data = {session:method === 'PUT' ? req.postDataJSON().session : null};
      else if(key === 'transfers/pages' && method === 'GET') data = {pages:pageStore};
      else if(key === 'transfers/pages'){ const b = req.postDataJSON(); const p = {id:`00000000-0000-4000-8000-${String(pageStore.length + 1).padStart(12,'0')}`,zone:b.zone || null,title:null,read:null,at:new Date().toISOString(),v:String(Date.now()),url:'data:image/jpeg;base64,' + b.photo}; pageStore.push(p); data = {id:p.id,zone:p.zone,title:null,pages:pageStore}; }
      else if(/^transfers\/pages\/[0-9a-f-]{36}\/read$/.test(key)){ const p = pageStore.find(x=>key.includes(x.id)); readPages.push({...req.postDataJSON(), photo:p.url.split(',')[1]}); p.read = {rows:[{written:'بطاطا ٥',item:'Potatoes',qty:5,unit:'kg'},{written:'شي غير واضح',item:null,qty:null,unit:null}],at:new Date().toISOString()}; data = {read:p.read}; }
      else if(key === 'receipts-settings/rico') data = {online:true,launcher:{online:true}};
      else if(key === 'rico/watch') data = {ticket:'watch-fixture',expires:Date.now() + 60_000};
      else if(key === 'draft') data = {cart:{},revision:0};
      else if(key === 'transfers/suppliers') data = {suppliers:[
        {name:'Fruit supplier',items:['Oranges','Donuts']},{name:'Packaging supplier',items:['Paper Cups']},
      ]};
      else if(key === 'transfers') data = {transfers, catalog:{zones,titems,at:date}, helper:{online:true}};
      else if(key === 'stock') data = {at:date, zone:'Main Storage', items:[
        {name:'Paper Cups',base:'piece',count:{name:'piece',factor:1},buy:{name:'کارتۆن',factor:20},main:30,
          price:{perBase:1000,unit:'کارتۆن',cost:20000,day:'2026-11-21',supplier:'Produce'}},
        {name:'Oranges',base:'گرام',count:{name:'کیلۆ',factor:1000},main:4000},
      ]};
      else if(key === 'receipts') data = {receipts:[], stable:{Bakery:{prices:[['Bun','piece','IQD',400,'2026-12-19']]}}, helper:{online:true,stableSuppliers:['Bakery']}, catalog:{zones,suppliers:['Produce','Bakery'],items:[{name:'Lettuce',base:'kg'},{name:'Bun',base:'piece'}]}};
      else if(key.startsWith('receipts/') && method === 'PUT'){
        receiptSaves.push(req.postDataJSON());
        data = {id:key.split('/')[1],version:1};
      } else if(key.startsWith('transfers/') && method === 'PUT'){
        const id = key.split('/')[1], row = transfers.find(r=>r.id===id);
        data = {...row, ...req.postDataJSON(), id, version:(row?.version || 0)+1};
        if(row) Object.assign(row,data);
        else transfers.push({...data, status:'draft', by:'rozha', source:'app', createdAt:date});
      } else if(key.endsWith('/send')){
        const row = transfers.find(r=>r.id===key.split('/')[1]), {confirm} = req.postDataJSON(), warnings = [];
        if(row.id === ids[0]) warnings.push({code:'allStock',line:1,have:{qty:10,unit:'piece'}});
        if(row.yesterday) warnings.push({code:'yesterday'});
        if(flagNewWarning && row.id === ids[1]) warnings.push({code:'repeat',at:date});
        if(warnings.some(w=>!confirm.includes(w.code))){ status=409; data={error:'needs_confirmation',warnings}; }
        else { Object.assign(row,{status:'queued',sentAt:date,version:row.version+1}); queue.push({id:row.id,yesterday:row.yesterday}); data=row; }
      }
      await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    });
    const sampleFrame = await fs.readFile(path.resolve(__dirname,'../ricotta-map.jpg'));
    await context.route('http://127.0.0.1:17692/**', route=>{
      const headers = {
        'Access-Control-Allow-Origin':'http://127.0.0.1:' + server.address().port,
        'Access-Control-Expose-Headers':'X-Rico-Pointer',
      };
      if(route.request().method() === 'OPTIONS'){
        return route.fulfill({status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET','Access-Control-Allow-Headers':'Authorization'}});
      }
      if(route.request().url().endsWith('/ready')) return route.fulfill({status:204,headers});
      assert.equal(route.request().headers().authorization,'Bearer watch-fixture','the local viewer receives a screen ticket, never the Orders session');
      return route.fulfill({status:200,body:sampleFrame,headers:{...headers,'Content-Type':'image/jpeg','X-Rico-Pointer':'0.25,0.4,type'}});
    });
    const page = await context.newPage(), errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.clock.setFixedTime(new Date(date));
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.locator('#orderResults').waitFor();
    await page.locator('#splash').waitFor({state:'detached'});
    await page.evaluate(()=>goView('stock'));
    await page.locator('.stk-hero .hero-count').waitFor();
    assert.match(await page.locator('.stk-hero').innerText(),/30,000/);
    assert.match(await page.locator('.stk-hero').innerText(),/1 without a usable price/);
    await page.locator('[data-stk="Paper Cups"]').click();
    assert.match(await page.locator('.stk-sheet').innerText(),/20,000/);
    assert.match(await page.locator('.stk-sheet').innerText(),/1,000/);
    assert.match(await page.locator('.stk-sheet').innerText(),/21 Nov|Nov 21/);
    await page.keyboard.press('Escape');
    await page.locator('.stk-sheet').waitFor({state:'detached'});
    await page.evaluate(()=>goView('transfers'));
    await page.locator('#tfTo').fill('Kitchen');
    await page.locator('#tfTo').press('Enter');await answerSession(page);
    await page.locator('#tfItem0').fill('Donuts');
    const reserved = page.locator('#tfItem0List [role=option]');
    assert.equal(await reserved.getAttribute('aria-disabled'),'true');
    assert.match(await reserved.innerText(),/10 piece.*Kitchen/);
    await page.locator('#tfItem0').press('Enter');
    assert.equal(await page.evaluate(()=>tfFind(tf.id).lines.some(line=>line.item)),false,'reserved stock cannot enter this draft');
    // The regular search shows measured zero as a locked match, not as a pending reservation.
    const manualItem = page.locator('#tfItem0');
    await manualItem.fill('Fixture barley');
    const emptyManual = page.locator('#tfItem0List [role=option]').filter({has:page.getByText('Fixture barley',{exact:true})});
    assert.equal(await emptyManual.getAttribute('aria-disabled'),'true');
    assert.match(await emptyManual.innerText(),/Out of stock/);
    assert.equal(await manualItem.getAttribute('aria-activedescendant'),null,'a locked top result is not highlighted');
    const stockedNeighbor = page.locator('#tfItem0List [role=option]').filter({has:page.getByText('Fixture barley flakes',{exact:true})});
    await stockedNeighbor.hover();
    assert.equal(await manualItem.getAttribute('aria-activedescendant'),await stockedNeighbor.getAttribute('id'),'a stocked row is highlighted on hover');
    await emptyManual.hover();
    assert.equal(await manualItem.getAttribute('aria-activedescendant'),null,'hovering measured zero clears a previously highlighted stocked neighbor');
    // Also check a click with no new mouse hover, as on touch. The option stays visible but the input
    // loses the previous keyboard highlight, so the next Enter cannot pick a different item.
    await manualItem.press('ArrowDown');
    assert.equal(await manualItem.getAttribute('aria-activedescendant'),await stockedNeighbor.getAttribute('id'));
    await emptyManual.dispatchEvent('click');
    assert.equal(await manualItem.getAttribute('aria-activedescendant'),null,'a disabled click clears a stale keyboard highlight too');
    await emptyManual.click({force:true});
    assert.equal(await page.evaluate(()=>tfFind(tf.id).lines.some(line=>line.item)),false,'mouse cannot add the locked item or its stocked neighbor');
    await manualItem.press('Enter');
    assert.equal(await page.evaluate(()=>tfFind(tf.id).lines.some(line=>line.item)),false,'Enter does not add measured zero stock or an old highlight');
    await manualItem.press('ArrowDown');
    const chosenManual = await manualItem.getAttribute('aria-activedescendant');
    assert.notEqual(chosenManual,null,'the keyboard can still choose the available match');
    assert.equal(await page.locator('#'+chosenManual).getAttribute('aria-disabled'),'false');
    await manualItem.fill('Fixture unmeasured');
    assert.equal(await page.locator('#tfItem0List [role=option]').filter({has:page.getByText('Fixture unmeasured',{exact:true})}).count(),0,'an unknown source quantity is not listed as measured zero in regular Transfers');
    await page.locator('[data-tf-mode=smart]').click();await answerSession(page);
    const smartCheck = page.locator('#tfSmartEntry');
    await smartCheck.fill('Fixture barley');
    const emptySmart = page.locator('#tfSmartMatches [role=option]').filter({has:page.getByText('Fixture barley',{exact:true})});
    assert.equal(await emptySmart.getAttribute('aria-disabled'),'true');
    assert.match(await emptySmart.innerText(),/Out of stock/);
    await emptySmart.click({force:true});
    await smartCheck.press('Enter');
    assert.equal(await smartCheck.inputValue(),'Fixture barley','a disabled match cannot autocomplete');
    assert.match(await page.locator('#tfSmartStatus').innerText(),/Out of stock/);
    await smartCheck.fill('Fixture barley 1 piece');
    await smartCheck.press('Enter');
    await smartCheck.fill('Fixture barley all');
    await smartCheck.press('Enter');
    assert.equal(await page.evaluate(()=>tfFind(tf.id).lines.some(line=>line.item)),false,'complete quantities and all cannot bypass the zero-stock guard');
    await smartCheck.fill('Fixture unmeasured');
    const unknownSmart = page.locator('#tfSmartMatches [role=option]').filter({has:page.getByText('Fixture unmeasured',{exact:true})});
    assert.equal(await unknownSmart.getAttribute('aria-disabled'),'true');
    assert.match(await unknownSmart.innerText(),/Stock not confirmed/);
    await smartCheck.fill('');
    await page.locator('[data-rr-activity]').click();
    await page.locator('.rr-watch-screen img').waitFor();
    await page.locator('.rr-watch-cursor[data-mode=type]:not([hidden])').waitFor();
    const player = page.locator('#rrWatchFloating'), preview = player.locator('.rr-watch-screen');
    const dock = page.locator('#mainContent [data-tf-rico-dock]');
    await dock.locator('#rrWatchFloating').waitFor();
    const formBounds = await page.locator('.tf-smart-form').boundingBox();
    const watchBounds = await player.boundingBox();
    assert.ok(await player.evaluate(el=>{
      const before=el.offsetHeight, top=scrollBox().scrollTop;
      el.classList.toggle('live');
      const stable=el.offsetHeight===before && scrollBox().scrollTop===top;
      el.classList.toggle('live');
      return stable;
    }),'the control warning never changes layout');
    const reviewBounds = await page.locator('.tf-smart-review').boundingBox();
    const modesBounds = await page.locator('.tf-modes').boundingBox();
    assert.ok(watchBounds.y >= modesBounds.y + modesBounds.height && watchBounds.y + watchBounds.height <= formBounds.y,
      'the attached viewer sits under the Manual / Smart switch, above the composer (Rozh, 2026-12-17)');
    assert.ok(Math.abs((watchBounds.x + watchBounds.width / 2) - (formBounds.x + formBounds.width / 2)) < 400 && reviewBounds,
      'the attached viewer is on the page');
    if(process.env.DOCK_SHOT) await page.screenshot({path:process.env.DOCK_SHOT});
    assert.equal(await page.locator('#mainContent [data-rr-activity]').getAttribute('aria-expanded'),'true');
    assert.equal(await player.locator('.rr-watch-cursor').getAttribute('data-x'),'0.25');
    assert.equal(await player.locator('button:not([data-watch-size]):not([data-watch-menu]):not([data-close-activity])').count(),0,'the player remains view only');

    await preview.click();
    const full = page.locator('dialog.rr-watch-full[open]');
    const expandedBounds = await full.boundingBox();
    assert.ok(expandedBounds.width >= 1300 && expandedBounds.height >= 880,'attached preview opens a full-viewport dialog');
    assert.ok(await full.locator('#rrWatchFloating').count());
    await player.locator('[data-watch-menu]').click();
    await full.locator('[role=menuitem][data-ctx=dock]').waitFor();
    await page.keyboard.press('Escape');
    await full.locator('[role=menuitem]').first().waitFor({state:'detached'});
    await page.keyboard.press('Escape');
    await full.waitFor({state:'detached'});
    await dock.locator('#rrWatchFloating').waitFor();

    await preview.click({button:'right'});
    const menu = page.locator('#ctxLayer');
    await menu.locator('[data-ctx=dock]').click();
    await player.evaluate(el=>{ window.testWatchInstance = el; });
    assert.equal(await player.evaluate(el=>getComputedStyle(el).position),'fixed','detach creates a real floating window');
    assert.ok(await dock.isHidden());
    await preview.click();
    await player.evaluate(el=>{ if(!el.classList.contains('expanded')) throw new Error('preview did not expand'); });
    const expandedFloat = await player.boundingBox();
    assert.ok(expandedFloat.width <= 485,'detached expansion stays compact rather than covering the viewport');
    assert.equal(await full.count(),0);
    await preview.click();

    const heading = await player.locator('.rr-watch-head').boundingBox();
    const mini = await player.boundingBox();
    const beforeDrag=await page.evaluate(()=>[scrollBox().scrollTop,scrollBox().scrollHeight]);
    const target = {x:400, y:300};
    const grip = {x:heading.x+20, y:heading.y+heading.height/2};
    await page.mouse.move(grip.x,grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x + target.x - mini.x, grip.y + target.y - mini.y, {steps:8});
    await page.mouse.up();
    const near = ({x,y})=>{ const box = document.getElementById('rrWatchFloating').getBoundingClientRect(); return Math.abs(box.x-x) < 6 && Math.abs(box.y-y) < 6; };
    await page.waitForFunction(near, target);
    assert.deepEqual(await page.evaluate(()=>[scrollBox().scrollTop,scrollBox().scrollHeight]),beforeDrag,'dragging keeps the document still');
    await page.locator('#tfSmartEntry').focus();
    assert.equal(await page.evaluate(near, target),true,'typing does not reposition the floating viewer');
    await page.evaluate(()=>goView('stock'));
    await page.locator('.stk-hero').waitFor();
    assert.equal(await player.evaluate(el=>el === window.testWatchInstance && !el.hidden),true,'the explicitly detached player follows navigation');
    // Off Receipts and Transfers it can't be attached (no Attach in its menu).
    await player.locator('[data-watch-menu]').click();
    await menu.locator('[data-ctx=close]').waitFor();
    assert.equal(await menu.locator('[data-ctx=dock]').count(),0,'no Attach outside Receipts and Transfers');
    await page.keyboard.press('Escape');
    await page.evaluate(()=>goView('transfers'));
    await page.locator('#tfSmartEntry').waitFor();
    await player.locator('[data-watch-menu]').click();
    assert.match(await menu.locator('[data-ctx=dock]').textContent(),/Attach to Smart Transfer/);
    await menu.locator('[data-ctx=dock]').click();
    await dock.locator('#rrWatchFloating').waitFor();
    assert.equal(await player.evaluate(el=>el === window.testWatchInstance),true,'reattaching moves the same stream back to Smart Transfer');
    await page.evaluate(()=>goView('stock'));
    await page.locator('.stk-hero').waitFor();
    assert.ok(await player.isHidden(),'attached player does not follow navigation');
    await page.evaluate(()=>goView('transfers'));
    await dock.locator('#rrWatchFloating').waitFor();
    assert.equal(await player.evaluate(el=>el === window.testWatchInstance),true,'returning to Smart Transfer restores the attached player');

    await page.setViewportSize({width:390,height:720});
    await page.waitForFunction(()=>{
      const dock = document.querySelector('#mainContent [data-tf-rico-dock] #rrWatchFloating');
      if(!dock) return false;
      const box = dock.getBoundingClientRect();
      return box.width > 0 && box.x >= 0 && box.right <= innerWidth;
    });
    await preview.click();
    await full.waitFor();
    const narrowFull = await full.boundingBox();
    assert.ok(narrowFull.width <= 390 && narrowFull.height <= 720,'full preview fits the mobile viewport');
    await page.keyboard.press('Escape');
    await dock.locator('#rrWatchFloating').waitFor();
    await page.setViewportSize({width:1320,height:900});
    await player.locator('.rr-watch-btn[data-watch-size]').focus();
    await page.keyboard.press('Escape');
    await page.locator('.rr-watch').waitFor({state:'detached'});
    assert.equal(await page.locator('#mainContent [data-rr-activity]').getAttribute('aria-expanded'),'false');
    const entry = page.locator('#tfSmartEntry');
    assert.equal(await entry.isDisabled(),false);
    assert.equal(await entry.getAttribute('placeholder'),'Oranges');
    assert.equal(await page.locator('#tfSmartDay, #tfSmartAdd').count(),0);
    // Item and Amount are two boxes side by side on one line (Rozh, 2026-12-17).
    { const q = await page.locator('#tfSmartQty').boundingBox(), e = await entry.boundingBox(); assert.ok(q && Math.abs(q.y - e.y) < 2 && Math.abs(q.height - e.height) < 1, 'Amount sits beside Item'); }
    if(process.env.SMART_SHOT) await page.locator('.tf-smart').screenshot({path:process.env.SMART_SHOT});
    await entry.fill('/supplier');
    await entry.press('Enter');
    // A small list under the box (not a sheet over the page), with its own search.
    const pop = page.locator('.tf-pop:not(.out)');
    await pop.getByRole('option',{name:/Fruit supplier/}).waitFor();
    const popBox = await pop.boundingBox(), entryBox = await entry.boundingBox();
    const under = Math.abs(popBox.y - (entryBox.y + entryBox.height + 6)) < 3, over = Math.abs(popBox.y + popBox.height - (entryBox.y - 6)) < 3;
    assert.ok(popBox.width <= 470 && (under || over), 'anchored right at the Smart Transfer box');
    assert.equal(await pop.getByRole('option',{name:/Packaging supplier/}).count(),1);
    await pop.locator('input').fill('frut');
    assert.match(await pop.locator('[role=option][aria-selected=true]').innerText(),/Fruit supplier/,'smart search forgives a typo');
    await pop.locator('input').press('Enter');
    await pop.getByRole('option',{name:/Oranges/}).waitFor();
    assert.equal(await pop.getByRole('option',{name:/Paper Cups|Donuts/}).count(),0,'excludes other suppliers and reserved stock');
    await pop.locator('input').press('Backspace');
    await pop.getByRole('option',{name:/Packaging supplier/}).waitFor();
    await pop.locator('input').fill('Fruit');
    await pop.locator('input').press('Enter');
    await pop.getByRole('option',{name:/Oranges/}).click();
    await page.locator('.tf-pop').waitFor({state:'detached'});
    assert.equal(await entry.inputValue(),'Oranges ');
    for(const [input, pattern, selected] of [
      ['apple 5 kilos', /Yellow Apple/, true],
      ['yellow appple 5 kilo', /Yellow Apple/, true],
      ['oran 1.5', /Oranges.*Add 1.5/s, true],
      ['oranges 2 ki', /Oranges.*Add 2 کیلۆ/s, true],
      ['paper cups 2 car', /Paper Cups.*Add 2 کارتۆن/s, true],
      ['Yellow Apple - سێوی زەرد 2 ki', /Yellow Apple.*Add 2 کیلۆ/s, true],
      ['yamama pomegranate 2 pieces', /Yamama Pomegranate Molasses/, true],
    ]){
      await entry.fill(input);
      const match = page.locator('#tfSmartMatches [role=option]');
      assert.match(await match.innerText(),pattern);
      assert.equal(await match.getAttribute('aria-selected'),String(selected));
    }
    for(const [typed, expected] of [['orange 1.5', /Add 1.5 کیلۆ/], ['orange 1500', /Add 1,500 گرام/], ['orange all', /Add 5 کیلۆ/]]){
      await entry.fill(typed);
      assert.match(await page.locator('#tfSmartMatches [aria-selected=true]').innerText(),/Available/);
      assert.match(await page.locator('#tfSmartMatches [aria-selected=true]').innerText(),expected);
    }
    const zero = await page.evaluate(()=>tfSmartMatch('Donuts all', tf.data.catalog.titems, tfSmartAliases(), null, null,
      item=>tfLeftForOtherLines(item, tfFind(tf.id), -1)));
    assert.equal(zero.error,'tfSmartUnavailable','all respects reserved stock');
    await entry.fill('soy sauce 2 pieces');
    assert.equal(await page.locator('#tfSmartMatches [role=option]').count(),2);
    assert.equal(await page.locator('#tfSmartMatches [aria-selected=true]').count(),0);
    await entry.press('Tab');
    await entry.press('Tab');
    assert.match(await page.locator('#tfSmartMatches [aria-selected=true]').innerText(),/Light Soy Sauce/);

    await entry.fill('potato 5 pieces');
    await entry.press('Enter');
    assert.equal(await entry.getAttribute('aria-invalid'),'true');
    assert.match(await page.locator('#tfSmartStatus').innerText(),/unit/);
    await page.keyboard.press('Escape');
    await page.locator('.sel-pop').waitFor({state:'detached'});
    await entry.fill('potato 5 kilo');
    await entry.press('Enter');
    assert.match(await page.locator('#tfSmartStatus').innerText(),/Potatoes.*5 کیلۆ/);
    const potatoLines = await page.evaluate(()=>tfFind(tf.id).lines.filter(line=>line.item));
    assert.deepEqual(potatoLines.map(({item,unit,qty})=>({item,unit,qty})),[{item:'Potatoes',unit:'کیلۆ',qty:5}]);
    await page.waitForFunction(()=>document.querySelector('#tfUnit0')?.value === 'کیلۆ' && document.querySelector('#tfQty0')?.value === '5');
    await entry.fill('Oranges 5 unknown-unit');
    await entry.press('Enter');
    const pickUnit = page.locator('.sel-pop [role=option]');
    assert.deepEqual(await pickUnit.allTextContents(),['کیلۆ','گرام']);
    assert.equal(await page.locator('#tfQty1').count(),0,'an unknown unit does not add a line');
    // This inline menu closes on page scroll. Use its keyboard selection here so Playwright
    // does not scroll the page to center an already visible option on slower CI browsers.
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#tfQty1').inputValue(),'5');
    assert.equal(await page.locator('#tfUnit1').inputValue(),'کیلۆ');
    const review = page.locator('.tf-smart-review');
    assert.match(await review.innerText(),/Oranges.*5 کیلۆ.*Potatoes.*5 کیلۆ/s);
    assert.equal(await entry.evaluate(el=>el === document.activeElement),true);

    await page.locator('[data-tf-mode=manual]').click();
    await page.locator('#tfAdd').click();
    await page.locator('#tfItem2').fill('Oranges');
    assert.equal(await page.locator('#tfItem2List [role=option]').count(),0,'fully assigned on this transfer');
    await page.locator('[data-tf-senddrafts]').click();
    const modal = page.locator('.modal-form');
    assert.equal(await modal.locator('[data-tf-batch-day]').count(),2);
    assert.match(await modal.innerText(),/Donuts.*10 piece/s);
    await modal.locator('[data-tf-batch-day="0"]').selectOption('yesterday');
    await modal.locator('[data-tf-batch-day="1"]').selectOption('today');
    flagNewWarning = true;
    await modal.locator('#modalFormOk').click();
    await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('another warning'));
    assert.deepEqual(queue,[{id:ids[0],yesterday:true}],'a new server warning stops the batch without sending that draft');
    assert.equal(transfers[1].status,'draft');
    // Review two remaining drafts again. A whole batch with mixed days completes from one dialog.
    flagNewWarning = false;
    await page.locator('#tfSendSplit .sb-more').click();await page.locator('.sb-menu').getByRole('menuitem',{name:'Keep as draft'}).click();
    await page.locator('[data-tf-senddrafts]').click();
    await modal.locator('[data-tf-all-day=yesterday]').click();
    await modal.locator('[data-tf-batch-day="0"]').selectOption('today');
    await modal.locator('#modalFormOk').click();
    await page.waitForFunction(()=>!document.querySelector('[data-tf-senddrafts]'));
    assert.equal(queue.length,3);
    assert.equal(queue[1].yesterday,false);
    assert.equal(queue[2].yesterday,true);
    await page.locator('[data-tf-mode=smart]').click();await answerSession(page);
    assert.equal(await page.locator('#tfYest').count(),0);
    await page.keyboard.press('Alt+y');
    assert.match(await page.locator('#tfSmartDate').innerText(),/Today/);
    await entry.fill('/ye');
    await page.locator('#tfSmartMatches').getByRole('option',{name:/^\/yesterday/}).waitFor();
    await entry.press('Tab');
    assert.equal(await entry.inputValue(),'/yesterday');
    await entry.press('Enter');
    assert.match(await page.locator('#tfSmartDate').innerText(),/For yesterday, .*21/);
    await entry.fill('/yesterday');
    await entry.press('Enter');
    assert.equal(await page.locator('.modal-overlay:not(.closing)').count(),0,'the explicit switch needs no confirmation');
    assert.equal(await page.locator('#tfYest').count(),0);
    assert.match(await page.locator('#tfSmartDate').innerText(),/yesterday/);
    await entry.fill('apple 2 kilos');
    await entry.press('Enter');
    await page.locator('#tfSendSplit .sb-more').click();await page.locator('.sb-menu').getByRole('menuitem',{name:'Keep as draft'}).click();
    assert.deepEqual(await page.evaluate(()=>[tfFind(tf.id).from,tfFind(tf.id).to]),['Main Storage','Minibar'],'the session moves on to the next zone');
    assert.equal(await entry.evaluate(el=>el === document.activeElement),true);
    assert.match(await page.locator('#tfSmartDate').innerText(),/yesterday/);
    await page.locator('[data-tf-mode=manual]').click();
    assert.equal(await page.locator('#tfTo').inputValue(),'');
    assert.equal(await page.locator('#tfYest').getAttribute('aria-checked'),'false');
    await page.locator('[data-tf-mode=smart]').click();await answerSession(page);
    assert.match(await page.locator('#tfSmartDate').innerText(),/yesterday/);
    await page.locator('#tfSessBtn').click();await answerSession(page);
    assert.match(await page.locator('#tfSmartDate').innerText(),/Today/);
    await entry.fill('/he');
    await entry.press('Tab');
    assert.equal(await entry.inputValue(),'/help');
    await entry.press('Enter');
    await page.locator('.tf-command-help').getByText('/yesterday',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.tf-command-help').waitFor({state:'detached'});
    // Written pages (Rozh, 2026-12-15): a zone's photo shows beside the form, moves and zooms, and Rico's reading fills the box.
    await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=600;c.height=900;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,600,900);g.fillStyle='#123';g.font='40px sans-serif';g.fillText('بطاطا ٥',200,200);
      const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));await tpAdd('Kitchen',[new File([blob],'page.jpg',{type:'image/jpeg'})]);});
    await page.locator('#tfPaper:not([hidden]) .tp-stage img').waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('tp-on')),true,'the page sits beside the form on a computer');
    const before = await page.locator('#tfPaper .tp-stage img').evaluate(el=>el.style.transform);
    await page.locator('#tfPaper [data-tp-z="1"]').click();
    assert.notEqual(await page.locator('#tfPaper .tp-stage img').evaluate(el=>el.style.transform),before,'zoom in changes the view');
    const st = await page.locator('#tfPaper .tp-stage').boundingBox();
    await page.mouse.move(st.x+st.width/2,st.y+st.height/2);await page.mouse.down();await page.mouse.move(st.x+st.width/2+50,st.y+st.height/2+40,{steps:3});await page.mouse.up();
    await page.locator('#tfPaper [data-tp-read]').click();
    await page.locator('#tfPaper .tp-next').waitFor();
    assert.equal(readPages.length,1);assert.equal(readPages[0].zone,'Kitchen');assert.ok(readPages[0].photo.startsWith('/9j/'));assert.ok(readPages[0].items.includes('Potatoes'));
    await page.locator('#tfPaper .tp-next [data-tp-use]').click();
    assert.equal(await entry.inputValue(),'Potatoes 5 kg');
    await entry.fill('');
    await page.locator('#tfPaper [data-tp-hide]').click();
    await page.locator('#tfPaper').waitFor({state:'hidden'});
    // On a phone the page does not sit beside the form, but the pages strip is there to take photos (Rozh, 2026-12-16).
    await page.setViewportSize({width:390,height:720});
    assert.equal(await page.locator('[data-tp-open]').isVisible(),true,'the pages strip is on a phone');
    assert.equal(await page.locator('#tfPaper').isVisible(),false,'no written page dock on a phone');
    await page.setViewportSize({width:768,height:900});
    await page.locator('[data-tp-open]').click();
    const sheet = page.locator('.tp-sheet');
    assert.equal(await sheet.locator('.tp-tile').first().locator('b').textContent(), 'Kitchen');
    assert.equal(await sheet.locator('.tp-zones').evaluate(el=>getComputedStyle(el).scrollbarWidth),'none');
    const chooser = page.waitForEvent('filechooser');
    await sheet.locator('[data-tp-add="Kitchen"]').click();
    await (await chooser).setFiles({name:'another.png',mimeType:'image/png',buffer:await page.screenshot()});
    await sheet.locator('.tp-tile[data-zone="Kitchen"] .tp-tile-n').filter({hasText:'2'}).waitFor();
    assert.match(await sheet.locator('.tp-tile.next b').textContent(),/Minibar/,'the next zone without a page is marked');
    await sheet.locator('.tp-tile[data-zone="Kitchen"] [data-tp-view]').click();
    await sheet.waitFor({state:'detached'});
    await page.evaluate(()=>{ tp.index = 0; tfPaperSync(true); });
    const paper = page.locator('#tfPaper');
    await paper.locator('.tp-next').waitFor();
    await paper.locator('[data-tp-next]').click();
    assert.equal(await paper.locator('.tp-next').count(),0);
    await paper.locator('[data-tp-prev]').click();
    await paper.locator('.tp-next [data-tp-use]').click();
    assert.equal(await entry.inputValue(),'Potatoes 5 kg');
    assert.equal(await paper.locator('.tp-stage').isVisible(),false);
    await entry.fill('');
    await paper.locator('[data-tp-small]').click();
    await paper.locator('.tp-stage').waitFor();
    await page.evaluate(()=>{
      const draft=tfFind(tf.id);
      tpPaintRead(tpEl(),tpFor('Kitchen')[0],{...draft,lines:[{item:'Potatoes',qty:5,unit:'kg'}]});
    });
    assert.match(await paper.locator('.tp-found').textContent(),/unmatched lines/);
    await paper.locator('[data-tp-hide]').click();
    await page.setViewportSize({width:1320,height:900});
    await entry.fill('Yamama Pomegranate Molasses ha');
    await page.locator('[data-tf-command-guide]').click();
    await page.locator('.tf-command-help').getByText('/draft', {exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.tf-command-help').waitFor({state:'detached'});
    assert.equal(await entry.inputValue(), 'Yamama Pomegranate Molasses ha', 'opening command help preserves the current entry');
    await entry.press('Tab');
    assert.equal(await entry.inputValue(),'Yamama Pomegranate Molasses half');
    await entry.press('Enter');
    assert.equal(await page.locator('#tfQty0').inputValue(),'10');
    await entry.fill('Yamama Pomegranate Molasses + 2 pieces');
    await entry.press('Enter');
    assert.equal(await page.locator('#tfQty0').inputValue(),'12');
    await entry.fill('undo');
    await entry.press('Enter');
    assert.equal(await page.locator('#tfQty0').inputValue(),'10');
    await entry.fill('/undo');
    // Only one edit is undoable. Leave the first line in this draft and split the rest.
    await entry.press('Enter');
    await entry.fill('Yamama Pomegranate Molasses split');
    await page.getByRole('option').filter({hasText:'Kitchen'}).click();
    assert.match(await entry.inputValue(),/split Kitchen & $/);
    await page.getByRole('option').filter({hasText:'Minibar'}).click();
    await entry.press('Enter');
    assert.equal(await page.locator('#tfQty1').inputValue(),'5');
    await entry.fill('/draft');
    await entry.press('Enter');
    assert.equal(await page.locator('.tf-route-locked bdi').last().innerText(),'Minibar');
    assert.equal(await page.locator('#tfQty0').inputValue(),'5');
    assert.equal(await entry.evaluate(el=>el === document.activeElement),true);
    assert.equal(await page.locator('#tfChangeTo').count(),0,'a session keeps its fixed route');
    await page.evaluate(()=>goView('receipts'));
    const receipts = page.locator('#mainContent');
    const slowNotice = receipts.locator('[data-rr-slow]');
    await slowNotice.waitFor({state:'attached'});
    await page.evaluate(()=>{
      Object.defineProperty(navigator,'connection',{configurable:true,value:{effectiveType:'2g'}});
      rrPaintNetwork();
    });
    await slowNotice.waitFor({state:'visible'});
    await page.evaluate(image=>{
      window.webkit = {messageHandlers:{ricoWatch:{async postMessage({path,ticket}){
        if(path === '/ready' && !ticket) return {status:204};
        if(path === '/frame' && ticket === 'watch-fixture'){
          if(window.watchFramePaused) return {status:204};
          return {status:200,image,pointer:'0.6,0.5,type'};
        }
        throw new Error('Unexpected Watch Rico message');
      }}}};
    }, sampleFrame.toString('base64'));
    await receipts.locator('[data-rr-activity]').click();
    await page.locator('.rr-watch-screen img').waitFor();
    assert.equal(await page.locator('.rr-watch-cursor').getAttribute('data-x'),'0.6','Mac viewer uses the native bridge');
    // A dropped native message isn't a helper stop: recover in the same window.
    await page.evaluate(()=>{
      window.watchPlayerBeforeDrop = document.getElementById('rrWatchFloating');
      window.watchFrameBeforeDrop = window.watchPlayerBeforeDrop.querySelector('img').src;
      const post = window.webkit.messageHandlers.ricoWatch.postMessage;
      let dropped = false;
      window.webkit.messageHandlers.ricoWatch.postMessage = async m=>{
        if(m.path === '/frame' && !dropped){
          dropped = true;
          throw new Error('Temporary connection loss');
        }
        return post(m);
      };
    });
    await page.waitForFunction(()=>{
      const player = document.getElementById('rrWatchFloating');
      const img = player?.querySelector('img');
      return player === window.watchPlayerBeforeDrop && player.classList.contains('live') &&
        !img.hidden && img.src !== window.watchFrameBeforeDrop;
    });
    // A confirmed helper stop still closes the viewer.
    await page.evaluate(()=>rrRicoBar({...rr.data.helper, stopped:true}));
    await page.locator('.rr-watch').waitFor({state:'detached'});
    await receipts.locator('[data-rr-activity]').click();
    await page.locator('.rr-watch-screen img').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.rr-watch').waitFor({state:'detached'});
    const prepareStart = inline=>page.evaluate(inline=>{
      state.settings.ricoInlineWindow = inline;
      rr.data.helper = {online:false,launcher:{online:true}};
      render();
    }, inline);
    await prepareStart(undefined);
    await page.locator('[data-rico=real]').click();
    await page.locator('.rr-watch-screen img').waitFor();
    // Started on Receipts, it opens attached there; Detach names Receipts.
    assert.equal(await page.locator('#mainContent [data-rr-rico-dock] #rrWatchFloating').count(),1,'started on Receipts, attached to Receipts');
    await page.locator('#rrWatchFloating [data-watch-menu]').click();
    assert.match(await page.locator('#ctxLayer [data-ctx=dock]').textContent(),/Detach from Receipts/);
    await page.locator('#ctxLayer [data-ctx=dock]').click();
    await page.waitForFunction(()=>document.getElementById('rrWatchFloating')?.classList.contains('floating'));
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.evaluate(()=>{
      window.watchPlayerBeforeNavigation = document.getElementById('rrWatchFloating');
      window.watchFramePaused = true;
      goView('stock');
    });
    await page.locator('.stk-hero').waitFor();
    await page.locator('#rrWatchFloating [data-watch-status]').filter({hasText:/Waiting for Rico/}).waitFor();
    assert.equal(await page.locator('#rrWatchFloating img').isVisible(),true,'a missed frame during navigation keeps the preview visible');
    assert.equal(await page.evaluate(()=>window.watchPlayerBeforeNavigation === document.getElementById('rrWatchFloating')),true,'navigation keeps the same player');
    await page.evaluate(()=>{ window.watchFramePaused = false; goView('receipts'); });
    await page.emulateMedia({reducedMotion:'reduce'});
    // Receipts opens on its list; New receipt opens the form.
    await page.locator('#rrNew').click();
    await page.locator('#rrItem0').focus();
    assert.equal(await page.locator('#rrWatchFloating img').isVisible(),true,'typing and switching screens keeps the floating viewer open');
    await page.locator('#rrWatchFloating [data-close-activity]').click();
    await page.locator('.rr-watch').waitFor({state:'detached'});
    await prepareStart(false);
    await page.locator('[data-rico=real]').click();
    await page.locator('[data-rico=stop]').waitFor();
    assert.equal(await page.locator('.rr-watch, [data-rr-activity]').count(),0);
    const delivery = page.locator('#rrDelivery'), rate = page.locator('#rrRate');
    assert.equal(await delivery.count(),0);
    assert.equal(await rate.count(),0);
    await page.locator('[data-delivery=on]').click();
    await delivery.waitFor();
    assert.equal(await page.locator('[data-delivery=on]').getAttribute('aria-pressed'),'true');
    await page.locator('[data-delivery=off]').click();
    await delivery.waitFor({state:'detached'});
    await page.locator('[data-cur=USD]').click();
    await rate.waitFor();
    assert.equal(await delivery.count(),0);
    assert.equal(await page.locator('[data-delivery=on]').isDisabled(),true,'no delivery fee on a dollar receipt');
    await page.locator('[data-cur=IQD]').click();
    await rate.waitFor({state:'detached'});
    assert.equal(await delivery.count(),0);
    assert.equal(await page.locator('#rrScan, .rr-scan').count(),0,'no From a photo option');
    const choose = async (id,value)=>{ await page.locator(id).fill(value); await page.locator(id).press('Enter'); };
    await choose('#rrSupplier','Bakery');
    assert.equal(await page.locator('[data-stable=on]').getAttribute('aria-pressed'),'true');
    await choose('#rrItem0','Bun');
    await page.locator('#rrQty0').fill('5');
    assert.equal(await page.locator('#rrCost0').inputValue(),'400');
    assert.equal(await page.locator('.rr-stable-mark').count(),1,'a filled stable price is marked');
    await page.locator('[data-cur=USD]').click();
    assert.equal(await page.locator('#rrCost0').inputValue(),'');
    await page.locator('[data-cur=IQD]').click();
    assert.equal(await page.locator('#rrCost0').inputValue(),'400');
    await page.locator('[data-stable=off]').click();
    assert.equal(await page.locator('#rrCost0').inputValue(),'');
    await page.locator('[data-stable=on]').click();
    // A stable price is locked, and Enter in the amount goes past it to the next item (Rozh, 2026-12-22).
    assert.equal(await page.locator('#rrCost0').getAttribute('readonly'),'');
    await page.locator('#rrQty0').fill('7');
    assert.equal(await page.locator('#rrCost0').inputValue(),'400');
    await page.locator('#rrQty0').press('Enter');
    await page.waitForFunction(()=>document.activeElement?.id==='rrItem1');
    // With the switch off the price is typed as usual.
    await page.locator('[data-stable=off]').click();
    assert.equal(await page.locator('#rrCost0').getAttribute('readonly'),null);
    await page.locator('#rrCost0').fill('420');
    await page.locator('#rrQty0').fill('6');
    assert.equal(await page.locator('#rrCost0').inputValue(),'420');
    await page.locator('#rrCost0').fill('');
    await choose('#rrSupplier','Produce');
    assert.equal(await page.locator('[data-stable=off]').getAttribute('aria-pressed'),'true');
    const mathOn = page.locator('.rr-options [data-rr-math=on]');
    const mathOff = page.locator('.rr-options [data-rr-math=off]');
    assert.equal(await mathOff.getAttribute('aria-pressed'),'true');
    await mathOn.click();
    assert.equal(await page.locator('.rr-options [data-rr-math=on]').getAttribute('aria-pressed'),'true');

    await page.locator('#rrItem0').fill('Lettuce');
    await page.locator('#rrItem0').press('Enter');
    await page.locator('#rrQty0').fill('19.2');
    await page.locator('#rrCost0').fill('13,250');
    await page.locator('#rrSend').click();
    await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('unfinished line price'));
    // Handled at once: if a check below fails first, closing the browser ends this wait too, and an
    // unhandled "browser has been closed" would be the only error printed, hiding the real one.
    const saved = page.waitForResponse(r=>{
      if(r.request().method()!=='PUT' || !/\/receipts\//.test(r.url())) return false;
      try{ return r.request().postDataJSON()?.lines?.[0]?.cost === 690.104; }catch{ return false; }
    });
    saved.catch(()=>{});
    await page.locator('#rrCost0').press('Enter');
    assert.equal(await page.locator('#rrCost0').inputValue(),'690.104');
    const [qtyBox,costBox] = await Promise.all([page.locator('#rrQty0').boundingBox(),page.locator('#rrCost0').boundingBox()]);
    assert.ok(Math.abs(qtyBox.y - costBox.y) < 1, 'calculation leaves fields aligned');

    assert.match(await page.locator('.rr-line').first().locator('.rr-total').innerText(),/13,250/);
    await page.waitForFunction(()=>document.querySelector('#rrItem1') === document.activeElement);
    await saved;
    assert.deepEqual(receiptSaves.at(-1).lines,[{item:'Lettuce',unit:'kg',qty:19.2,cost:690.104}]);
    const math = await page.evaluate(()=>[
      rrCostFromTotal('13,25',19.2,'IQD').error,
      rrCostFromTotal('50',99999,'IQD').error,
      rrCostFromTotal('١٣٬٢٥٠',19.2,'IQD').cost,
      rrCostFromTotal('10.500',3,'USD').cost,
      rrCostFromTotal('10.0001',3,'USD').error,
    ]);
    assert.deepEqual(math,['rrMathAmount','rrMathMismatch',690.104,3.5,'rrMathAmount']);
    const queued = await page.evaluate(async ()=>{
      const receipt = rrFind(rr.formId), transfer = tfFind(tf.formId);
      let release;
      const gate = new Promise(resolve=>{ release = resolve; });
      rrOneAtATime(receipt.id, ()=>gate);
      rrOneAtATime(transfer.id, ()=>gate);
      const saves = [rrSaveDraft(receipt), tfSaveDraft(transfer)];
      rrReset();
      tfReset();
      release();
      return Promise.all(saves);
    });
    assert.deepEqual(queued,[false,false],'draft saves waiting behind older work stop when the session resets');
    assert.deepEqual(errors,[]);
    console.log('Transfer and receipt entry UI PASS');
  } finally {
    await browser.close();
    server.close();
  }
}
run().catch(error=>{console.error(error); process.exitCode=1;});
