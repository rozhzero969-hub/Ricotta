/* Local UI regression checks. Requires Playwright (no production API calls).
   Run: node scripts/ui-smoke.cjs
   EDGE_PATH can select a locally installed Chromium/Edge executable.
   The server is mocked: two accounts (Rozha with every screen, Yunis with
   the standard set the server gives him: Order, Rico, History, Manage,
   Record) and a 181-item catalog. It checks English, Kurdish and Arabic at six widths, Admin's PIN
   change, page transitions, Rico's moods and inbox, and that every language
   has every text. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const http=require('node:http');
require('../supabase/functions/_shared/overview.js');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const siteRoot=process.env.UI_SITE_DIR?path.resolve(process.env.UI_SITE_DIR):root;
const artifacts=fs.mkdtempSync(path.join(os.tmpdir(),'ricotta-ui-'));
const fast=process.env.UI_SMOKE_FAST==='1';
const viewportWidths=fast?[390,1440]:[360,390,768,1024,1440,1920];
const LANGS=['en','ku','ar'];

/* Every language has exactly the same texts. */
const T=vm.runInNewContext(fs.readFileSync(path.join(root,'i18n.js'),'utf8')+';T');
for(const lang of ['ku','ar']){
  assert.deepEqual(Object.keys(T[lang]).sort(),Object.keys(T.en).sort(),lang+' has every text');
  assert.deepEqual(Object.keys(T[lang].ricoStatus).sort(),Object.keys(T.en.ricoStatus).sort(),lang+' Rico status texts');
  assert.deepEqual(Object.keys(T[lang].ricoErrors).sort(),Object.keys(T.en.ricoErrors).sort(),lang+' Rico error texts');
  assert.ok(!/[\u0660-\u0669\u06F0-\u06F9]/.test(fs.readFileSync(path.join(root,'i18n.js'),'utf8')),'numbers are written 1 2 3');
}

/* Every script and style the page loads is on the updater's refresh list, so a hard refresh never leaves one stale. */
{
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const loaded=[...html.matchAll(/<script[^>]*\ssrc="([^"]+\.js)"/g)].map(m=>m[1]).concat('style.css','sw.js');
  const listed=[...fs.readFileSync(path.join(root,'update-check.js'),'utf8').match(/const APP_FILES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1]);
  for(const file of loaded) assert.ok(listed.includes(file),file+' is in APP_FILES (update-check.js)');
  // The Lab runs the same app scripts, in the same order, as the real page.
  const deferred=page=>[...page.matchAll(/<script defer src="([^"]+\.js)"><\/script>/g)].map(m=>m[1]);
  assert.deepEqual(deferred(fs.readFileSync(path.join(root,'lab','page.html'),'utf8')).filter(f=>!f.startsWith('lab-') && f !== 'supabase/functions/_shared/order-levels.js'),deferred(html),'lab/page.html loads the same app scripts as index.html');
}

const ALL_VIEWS=['order','assistant','manage','history','suppliers','itemsAdmin','units','record','admin','settings'];
const YUNIS_VIEWS=['order','assistant','history','manage','suppliers','itemsAdmin','units','record'];
const supplierNames=['Corner Cake','Golden Bread Bakery','Fresh produce','Daily essentials','Kitchen supplies','Beverages','Dairy','Meat supplier','دابینکەری سەوزە','دابینکەری بەرهەمەکان'];
const suppliers=supplierNames.map((name,i)=>({id:'s'+i,name,phone:''}));
const items=Array.from({length:181},(_,i)=>({id:'i'+i,name:i%3===0?'تەماتە '+i:'Kitchen item '+String(i).padStart(3,'0'),unit:'box',supplierId:'s'+(i%10)}));
// Record can return up to 500 audit entries, including formatted reminders.
const recordActivity=Array.from({length:500},(_,i)=>({
  id:'audit'+i,ts:new Date(Date.UTC(2026,8,24,8,0,-i)).toISOString(),
  actor:i%2?'yunis':'rozha',action:['add','edit','delete'][i%3],
  type:['item','supplier','unit'][i%3],name:'Audit entry '+i,
  fields:[{k:'name',from:'Before',to:'After'},{k:'reminder',from:'off',to:'09:00|6,0,1'}],
}));
const fixtureFor=account=>({
  account, name:account==='rozha'?'Rozha':'Yunis', views:account==='rozha'?ALL_VIEWS:YUNIS_VIEWS,
  suppliers, items, units:[{id:'box',en:'box',ku:'سندوق',ar:'صندوق'}],
  history:[{id:'h1',date:'2026-09-23T08:00:00Z',by:'yunis',entries:[{supplierId:'s1',items:[{itemId:'i1',name:items[1].name,qty:2,unit:'box'}]}]}],
  devices:[], activity:recordActivity,
  reminder:{enabled:false,time:'09:00'},
  inbox:[{id:1,kind:'cheer',mood:'excited',en:'Good morning, Rozha! 3 suppliers are due today.',ku:'بەیانیت باش ڕۆژا!',ar:'صباح الخير يا روژا!',at:'2026-09-27T06:00:00Z',read:false}],
});
// Time in the app, as the server sends it: per person, every day, weeks of 7 days and months.
const usageFixture={today:'2026-06-10',
  people:[{account:'rozha',today:1800,week:12600,month:25200,last30:54000,total:90000,since:'2026-04-20'},{account:'yunis',today:0,week:3600,month:3600,last30:3600,total:3600,since:'2026-06-08'}],
  devices:[{account:'rozha',deviceId:'d1',label:'Mac|Website',today:1800,total:90000,lastAt:'2026-06-10T08:00:00Z'}],
  days:Array.from({length:31},(_,i)=>({day:new Date(Date.UTC(2026,5,10-30+i)).toISOString().slice(0,10),rozha:i%3?1800:0,yunis:i>27?1200:0})),
  weeks:Array.from({length:8},(_,i)=>({start:new Date(Date.UTC(2026,5,4-7*(7-i))).toISOString().slice(0,10),rozha:9000+i*600,yunis:i===7?3600:0})),
  months:[{month:'2026-04',rozha:21600,yunis:0},{month:'2026-05',rozha:43200,yunis:0},{month:'2026-06',rozha:25200,yunis:3600}]};
const session=account=>({token:'fixture-'+account,expiresAt:'2099-01-01T00:00:00Z',account,name:account==='rozha'?'Rozha':'Yunis'});
const server=http.createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const file=path.resolve(siteRoot,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(siteRoot+path.sep)){res.writeHead(403);return res.end();}
  fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);return res.end();}res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');res.end(data);});
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const executablePath=process.env.EDGE_PATH||(process.platform==='win32'?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':undefined);
  const browser=await chromium.launch({headless:true,executablePath});
  const errors=[];
  async function context({account='rozha',loggedIn=true,reducedMotion='no-preference',touch=false,homeScreen=false}={}){
    const ctx=await browser.newContext({viewport:touch?{width:390,height:844}:{width:1440,height:1000},hasTouch:touch,isMobile:touch,reducedMotion,serviceWorkers:'block'});
    // Opened from the Home Screen (as iOS reports it).
    if(homeScreen) await ctx.addInitScript(()=>Object.defineProperty(Navigator.prototype,'standalone',{get:()=>true}));
    const calls=[];
    const over={};   // what the next bootstrap answers differently (Rozha changing Yunis's access)
    let signedIn=account;
    // Live changes: the counters the server would send; bump() is a change made somewhere else.
    const live={n:5,kinds:{data:5,draft:5,devices:5,admin:5,inbox:5}};
    const bump=kind=>{live.n++;live.kinds={...live.kinds,[kind]:live.n};};
    await ctx.route('**/functions/v1/api/**',async route=>{
      const req=route.request();
      const endpoint=new URL(req.url()).pathname.split('/api/')[1];
      const body=req.postDataJSON?.()||null;
      calls.push({endpoint,method:req.method(),body});
      if(endpoint==='signals'){
        const q=new URL(req.url()).searchParams,since=Number(q.get('since')),until=Date.now()+Math.min(2000,Number(q.get('wait'))*1000);
        while(since===live.n && Date.now()<until) await new Promise(r=>setTimeout(r,50));
        await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(live)}).catch(()=>{});
        return;
      }
      if(endpoint==='assistant/chat'){
        const reply=body.quickAction==='last_order'?'Last sent order · 2026-09-23':'Fixture Rico reply';
        const events=[{type:'mood',mood:body.quickAction==='late_orders'?'angry':'excited'},{type:'text',text:reply},{type:'done'}];
        await route.fulfill({status:200,contentType:'application/x-ndjson',body:events.map(e=>JSON.stringify(e)).join('\n')+'\n'});
        return;
      }
      // Admin's overview, built by the server's own counter from a few real-shaped rows.
      const overviewFixture=globalThis.RicottaOverview.summarize({now:new Date(),
        orders:[{id:'o1',sent_at:new Date().toISOString(),sent_by:'yunis'}],lines:[{order_id:'o1',supplier_name:'Bakery'},{order_id:'o1',supplier_name:'Bakery'}],
        receipts:[{id:'r1',status:'problem',supplier:'Mukhtar store',problem:'Invoice not found',created_by:'rozha',updated_at:new Date().toISOString()}],
        transfers:[]});
      let status=200, data={};
      if(endpoint==='bootstrap') data={...fixtureFor(signedIn),...over};
      else if(endpoint==='auth/security')data={required:false,siteKey:null};
      else if(endpoint==='devices') data=[];
      else if(endpoint==='activity') data=recordActivity;
      else if(endpoint==='admin/usage') data=usageFixture;
      else if(endpoint==='admin/overview') data=overviewFixture;
      else if(endpoint==='admin/ai' && req.method()==='GET') data={from:'2026-10-01T00:00:00Z',brains:[
        {id:'anthropic',connected:true,state:'no_funds',at:new Date().toISOString(),calls:12,input:52000,output:4100},
        {id:'gemini',connected:true,state:'working',at:new Date().toISOString(),calls:30,input:142000,output:25100},
        {id:'groq',connected:false,state:null,at:null,calls:0,input:0,output:0}]};
      else if(endpoint==='rico/orders') data={ready:true,orders:[{id:1,created_at:new Date().toISOString(),supplier_name:'Bakery',status:'sent',error:null,test:true,reason:'usual amounts: based on the last 3 orders',lines:[{name:'Burger bread',qty:24,unit:'piece'}]},{id:2,created_at:new Date().toISOString(),supplier_name:'Vegetables',status:'failed',error:'window_closed',test:true,reason:'',lines:[{name:'Tomato',qty:5,unit:'kg'}]}]};
      else if(endpoint==='assistant/inbox') data=fixtureFor(signedIn).inbox;
      else if(endpoint==='login'){
        if(body.pin==='358214'){ signedIn='yunis'; data={...session('yunis')}; }
        else if(body.pin==='471906'){ signedIn='rozha'; data={...session('rozha')}; }
        else { status=401; data={error:'invalid_credentials'}; }
      }
      else if(endpoint==='admin/pin' && body.currentPin!=='471906'){ status=403; data={error:'wrong_pin'}; }
      else if(endpoint.startsWith('orders/') && req.method()==='DELETE' && body?.pin!==undefined && body.pin!=='471906'){ status=403; data={error:'wrong_pin'}; }
      else data={ok:true};
      await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    });
    await ctx.addInitScript(({loggedIn,s})=>{
      for(const a of ['rozha','yunis']){localStorage.setItem('ricottaOrders:toured:'+a,'true');localStorage.setItem('ricottaOrders:xtSeen:'+a,'true');localStorage.setItem('ricottaOrders:ricoBriefing:'+a,JSON.stringify(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baghdad',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())));}
      window.RICOTTA_TODAY='2026-06-10';   // a fixed day, so the test does not depend on the date
      localStorage.setItem('ricottaOrders:pushBannerSnoozedAt',JSON.stringify(Date.now()));
      // Both people already allowed Rico's AI (the permission itself is checked on Rico's screen below).
      for(const a of ['rozha','yunis']) localStorage.setItem('ricottaOrders:aiConsent2:'+a,'true');
      if(loggedIn && !sessionStorage.getItem('seeded')){ localStorage.setItem('ricottaOrders:apiSession',JSON.stringify(s)); sessionStorage.setItem('seeded','1'); }
    },{loggedIn,s:session(account)});
    const page=await ctx.newPage();page.on('pageerror',error=>errors.push(String(error)));
    await page.goto(url);await page.waitForSelector(loggedIn?'#orderResults':'.pin-boxes');await page.waitForSelector('#splash',{state:'detached'});
    return {ctx,page,calls,over,bump};
  }
  const settle=page=>page.waitForFunction(()=>!document.querySelector('.content.gliding, .fly-under, .rico-mini[inert]'),null,{timeout:4000});
  async function openView(page,view){
    const destination=view==='itemsAdmin'?'manage':view;
    if(['suppliers','units'].includes(destination)){
      await page.evaluate(()=>goView('manage'));await settle(page);
      await page.locator(`[data-manage-view="${destination}"]`).click();
    }else if(destination==='assistant'){
      // From another screen the top-bar Ask opens the small chat; its Open button goes to Rico's page.
      await page.locator('#ricoTopBtn').click();if(await page.locator('#ricoMini [data-rm-full]').count())await page.locator('#ricoMini [data-rm-full]').click();
    }else if(destination==='settings'){
      await page.locator('#accountBtn').click();
      await page.locator('[data-account-go="settings"]').click();
      await page.waitForSelector('.account-sheet',{state:'detached'});
    }else{
      // On a computer his own tab hides the app's tabs: his back arrow brings them back first.
      if(await page.evaluate(()=>document.documentElement.classList.contains('rico-own') && innerWidth>=960)){
        if(await page.locator('.side-show').isVisible()) await page.locator('.side-show').click();
        await page.locator('[data-rico-leave]').click(); await settle(page);
        if(await page.evaluate(()=>state.view)===destination) return;
      }
      // More exists only with more than four screens, and only holds the ones that are not tabs.
      if(await page.locator(`#navMore [data-view="${destination}"]`).count() && await page.evaluate(()=>innerWidth<960)){
        if(await page.locator('#navMoreBtn').getAttribute('aria-expanded')!=='true')await page.locator('#navMoreBtn').click();
      }
      await page.locator(`.bottomnav [data-view="${destination}"]`).click();
    }
    await settle(page);
  }
  async function noOverflow(page,label){
    const sizes=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
    assert.ok(sizes.document<=sizes.viewport+1,label+' horizontal overflow '+JSON.stringify(sizes));
  }
  async function snapshot(page,name){
    await page.screenshot({path:path.join(artifacts,name),animations:'disabled'});
  }
  try{
    /* Record: a full history must stay usable on phones, in every language. */
    for(const lang of LANGS){
      const {ctx,page}=await context({account:lang==='ar'?'yunis':'rozha',touch:true});
      await page.evaluate(lang=>{state.lang=lang;render();},lang);
      await openView(page,'record');
      assert.equal(await page.locator('.rec-card').count(),30,'Record initially paints one batch');
      assert.ok((await page.locator('#recordCount').textContent()).includes('500'),'total includes older records');
      assert.equal(await page.locator('.rec-card').first().locator('.rec-name').textContent(),'Audit entry 0','newest entry first');
      const allocations=await page.evaluate(()=>{
        dateFormatters.clear();
        const original=Intl.DateTimeFormat;let count=0;
        Intl.DateTimeFormat=function(...args){count++;return new original(...args);};
        try{render();return count;}finally{Intl.DateTimeFormat=original;}
      });
      assert.ok(allocations<=5,'date formatters are shared across the whole list: '+allocations);
      assert.equal(await page.locator('.rec-card').first().evaluate(el=>getComputedStyle(el).backdropFilter),'none','audit cards do not each allocate a blur layer');
      await page.locator('#recMoreBtn').click();
      assert.equal(await page.locator('.rec-card').count(),60,'older entries remain accessible');
      await page.locator('[data-recfilter="supplier"]').click();
      assert.equal(await page.locator('.rec-card').count(),30,'changing filters resets the batch');
      assert.equal(await page.locator('.rec-card').first().locator('.rec-name').textContent(),'Audit entry 1','filter uses the entire history');
      await page.locator('[data-recfilter="all"]').click();
      while(await page.locator('#recMoreBtn').count()) await page.locator('#recMoreBtn').click();
      assert.equal(await page.locator('.rec-card').count(),500,'no audit entries are dropped');
      await openView(page,'order');await openView(page,'record');
      assert.equal(await page.locator('.rec-card').count(),30,'reopening Record resets its rendering budget');
      // Interactive tables can be turned off in Settings; the wipe warning shows only in the last 2 days.
      const options=await page.evaluate(()=>{const plain=()=>{setFeature('tables',false);const r=renderDataTable('items');setFeature('tables',true);return r.includes('plain-list')&&!r.includes('class="data-table"');};const banner=d=>{const day=new Date(BAGHDAD_DAY.format(new Date())+'T12:00:00Z');day.setUTCDate(day.getUTCDate()+d);state.nextWipe=day.toISOString().slice(0,10);return !!wipeBanner();};const r=[plain(),renderDataTable('items').includes('data-table'),banner(0),banner(2),banner(3)];state.nextWipe=null;return r;});
      assert.deepEqual(options,[true,true,true,true,false],'tables switch and the wipe warning');
      // The order helpers, from the kept orders.
      const helpers=await page.evaluate(()=>{const keep={history:state.history,cart:state.cart,items:state.items};
        const it=state.items[0],o=q=>({id:'h'+Math.random(),date:new Date(Date.now()-7*86400000).toISOString(),by:'rozha',entries:[{supplierId:it.supplierId,items:[{itemId:it.id,name:it.name,qty:q,unit:it.unit}]}]});
        state.history=[o(5),o(5),o(5),o(5)];
        const usual=usualAmount(it.id);
        Object.assign(state,keep);return usual;});
      assert.equal(helpers,5,'usual amount');
      // History shows 60 days; the report card counts only this month.
      const sixty=await page.evaluate(()=>{const before=reportData().orders;const old={id:'old-45',date:new Date(Date.now()-45*86400000).toISOString(),by:'rozha',entries:[{supplierId:null,supplierName:'Old market',items:[{itemId:'old',name:'Old item',unit:'kg',qty:1}]}]};state.history.unshift(old);const r=[before===reportData().orders,thisMonthOrders().every(o=>o.id!=='old-45'),renderHistory().includes('Old market')];state.history.shift();return r;});
      assert.deepEqual(sixty,[true,true,true],'older orders are in History but not in this month\'s report');
      // The older of two overlapping refreshes must not overwrite the newer one.
      const pending=[];
      await ctx.route('**/functions/v1/api/activity*',route=>{pending.push(route);});
      await page.evaluate(()=>{void refreshActivity();void refreshActivity();});
      for(let attempt=0;pending.length<2&&attempt<100;attempt++) await page.waitForTimeout(20);
      assert.equal(pending.length,2);
      await pending[1].fulfill({contentType:'application/json',body:JSON.stringify([{...recordActivity[0],name:'Newest response'}])});
      await page.waitForFunction(()=>document.querySelector('.rec-name')?.textContent==='Newest response');
      await pending[0].fulfill({contentType:'application/json',body:JSON.stringify([{...recordActivity[0],name:'Stale response'}])});
      await page.waitForFunction(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/activity')).length>=4);
      assert.equal(await page.locator('.rec-name').textContent(),'Newest response','late refresh cannot replace newer records');
      await ctx.unroute('**/functions/v1/api/activity*');
      await ctx.route('**/functions/v1/api/activity*',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));
      await page.evaluate(()=>refreshActivity());
      assert.equal(await page.locator('.rec-name').textContent(),'Newest response','failed refresh keeps the visible history');
      await ctx.close();
    }

    /* ---------- Rozha ---------- */
    const {ctx,page,calls,bump}=await context();
    assert.doesNotMatch(await page.locator('meta[name="viewport"]').getAttribute('content'),/user-scalable=no|maximum-scale=1(?:,|$)/,'browser zoom remains available for accessibility');
    assert.equal(await page.locator('body').evaluate(el=>getComputedStyle(el).userSelect),'none','app chrome cannot be accidentally selected');
    // macOS Chromium may serialize BlinkMacSystemFont as the equivalent system-ui alias.
    assert.match(await page.locator('body').evaluate(el=>getComputedStyle(el).fontFamily),/^-apple-system, (?:BlinkMacSystemFont|"system-ui"), system-ui/,'English uses Apple\u2019s system font');
    assert.match(await page.locator('body').evaluate(el=>getComputedStyle(el).fontFamily),/"?Noto Kufi Arabic"?/,'Kurdish or Arabic names inside English text fall back to Noto Kufi Arabic off Apple devices');
    assert.equal(await page.locator('#langBtn, #logoutBtn').count(),0,'the language and Sign Out live in the account sheet, not on the top bar');
    await page.evaluate(()=>{window.originalRow=document.querySelector('[data-item-id="i1"]');});
    const inc=page.locator('[data-inc="i1"]');
    await inc.focus();for(let i=0;i<12;i++) await page.keyboard.press('Enter');
    assert.equal(await page.locator('[data-qty="i1"]').inputValue(),'12');
    assert.equal(await page.evaluate(()=>originalRow===document.querySelector('[data-item-id="i1"]')),true,'quantity preserves the actual row');
    assert.equal(await inc.evaluate(el=>el===document.activeElement),true,'repeated taps retain focus');
    await page.evaluate(()=>{window.__tones=[];window.soundTone=f=>__tones.push(Math.round(f));lastTick=0;});
    await inc.click();await page.waitForTimeout(60);await page.locator('[data-dec="i1"]').click();
    assert.deepEqual(await page.evaluate(()=>__tones),[1150,900],'quantity changes play the familiar two pitches');
    await page.evaluate(()=>{setSoundOn('qty',false);__tones=[];lastTick=0;});await inc.click();
    assert.deepEqual(await page.evaluate(()=>__tones),[],'quantity sounds can be switched off');
    await page.evaluate(()=>{setSoundOn('qty',true);__tones=[];playOrdersSent();});
    assert.deepEqual(await page.evaluate(()=>__tones.filter((f,i)=>i%2===0)),[523,659,784,1047],'sent chime restored without seasonal audio');
    await page.locator('[data-qty="i1"]').fill('24');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('ricottaOrders:pendingCart:rozha')).i1),24,'draft saves to the signed-in account before blur');
    await page.reload();await page.waitForSelector('#splash',{state:'detached'});
    assert.equal(await page.locator('[data-qty="i1"]').inputValue(),'24','draft restores after reload');
    await page.evaluate(()=>{window.originalInput=document.querySelector('#itemSearch');window.originalTop=document.querySelector('.topbar');window.originalNav=document.querySelector('.bottomnav');});
    await page.locator('#itemSearch').fill('Kitchen item');
    assert.equal(await page.evaluate(()=>originalInput===document.activeElement),true);
    await page.locator('[data-ordertab="s1"]').click();
    assert.equal(await page.evaluate(()=>originalInput===document.querySelector('#itemSearch')&&originalTop===document.querySelector('.topbar')&&originalNav===document.querySelector('.bottomnav')),true,'supplier switch preserves shell and search');
    assert.ok((await page.locator('.hero-sub').textContent()).includes('18'),'supplier count follows tab');
    await page.locator('#itemSearch').fill('no such item');assert.equal(await page.locator('#orderResults .item-row').count(),0);
    await page.locator('#itemSearch').fill('');
    assert.equal(await page.locator('.order-options, #orderNoteBtn, [data-scale-order], #voiceOrderBtn').count(),0,'no fold, order note, double/halve or Say your order');
    assert.equal(await page.locator('#sameAsLast').count(),0,'Same as last time is removed');
    await page.locator('#clearOrderBtn').click();
    assert.equal(await page.evaluate(()=>localStorage.getItem('ricottaOrders:pendingCart:rozha')),null);
    await page.locator('[data-qty="i1"]').fill('2');assert.equal(await page.locator('[data-qty="i1"]').inputValue(),'2');

    // The account button opens the account sheet; its Language row opens the language menu, where nothing changes until Apply.
    await page.locator('#accountBtn').click();
    await page.locator('.account-sheet #logoutBtn').waitFor();
    assert.equal(await page.locator('#accountBtn').textContent(),'R','the account button shows the initial');
    await page.locator('#langBtn').click();
    await page.locator('.lang-menu').waitFor();
    assert.equal(await page.locator('.lang-row').count(),3,'English, Kurdish and Arabic');
    const starts = await page.locator('.lang-row span').evaluateAll(xs=>xs.map(x=>Math.round(x.getBoundingClientRect().left)));
    assert.ok(Math.max(...starts) - Math.min(...starts) <= 2,'every language name starts at the same edge');
    assert.equal(await page.locator('.lang-menu .btn').count(),0,'no Cancel or Apply: one tap switches');
    await page.locator('[data-pick="ar"]').click();
    await page.waitForFunction(()=>state.lang==='ar'&&document.documentElement.dir==='rtl');
    assert.equal(await page.locator('body').evaluate(el=>getComputedStyle(el).fontFamily.includes('Noto Kufi Arabic')),true,'Arabic uses Noto Kufi Arabic');
    await page.locator('[data-inc="i1"]').click();
    assert.equal(await page.locator('[data-qty="i1"]').inputValue(),'3','increment works after language switch');
    assert.ok(!/[\u0660-\u0669]/.test(await page.locator('.page-date').textContent()),'dates use 1 2 3 in Arabic');

    for(const lang of LANGS){
      await page.evaluate(lang=>setLang(lang),lang);
      for(const width of viewportWidths){
        await page.setViewportSize({width,height:900});
        for(const view of ALL_VIEWS){
          await openView(page,view);
          await noOverflow(page,lang+'/'+width+'/'+view);
        }
        const clipped=await page.evaluate(()=>[...document.querySelectorAll('.bottomnav>.navbtn span')].filter(s=>s.offsetHeight&&s.scrollHeight>s.clientHeight+1).map(s=>s.textContent));
        assert.deepEqual(clipped,[],'tab labels are not cut off ('+lang+'/'+width+')');
      }
    }
    // All nested screens highlight Manage; Rico lights up in the top bar, and Settings (from the account sheet) has no tab.
    await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>setLang('en'));
    for(const view of ALL_VIEWS){
      await openView(page,view);
      if(view==='settings') assert.equal(await page.locator('.bottomnav [aria-current="page"]').count(),0,'Settings is not a tab');
      else if(view==='assistant'){
        assert.equal(await page.locator('#ricoTopBtn').getAttribute('aria-current'),'page','Rico is current in the top bar');
        assert.equal(await page.locator('.bottomnav [aria-current="page"]').getAttribute('data-view'),'assistant','and his own tab is lit in the usual sidebar');
      }
      else assert.equal(await page.locator('.bottomnav [aria-current="page"]').getAttribute('data-view'),['manage','itemsAdmin','suppliers','units'].includes(view)?'manage':view);
    }
    await openView(page,'order');await page.locator('[data-ordertab="all"]').click();await snapshot(page,'desktop-order.png');
    // Nothing on the page moves when an amount goes up or down, the first item and the last one included
    // (a line appearing in the Order card pushed everything down, 2026-11-12).
    const moved=await page.evaluate(async()=>{
      const was={...state.cart}; state.cart={}; refreshOrderView();
      const row=document.querySelector('#orderResults .item-row'), top=()=>row.getBoundingClientRect().top, out=[];
      for(const dir of ['inc','inc','dec','dec']){
        const t0=top(); let most=0; stepQty(row.querySelector(`[data-${dir}]`));
        for(let i=0;i<20;i++){ await new Promise(r=>requestAnimationFrame(r)); most=Math.max(most,Math.abs(top()-t0)); }
        out.push(most);
      }
      state.cart=was; refreshOrderView(); return out;
    });
    assert.deepEqual(moved,[0,0,0,0],'the list stays still while amounts change');
    await page.evaluate(()=>{
      const event=new Event('beforeinstallprompt',{cancelable:true});
      event.prompt=async()=>{window.installPromptCalled=true;};
      event.userChoice=Promise.resolve({outcome:'accepted'});
      dispatchEvent(event); syncInstallPrompt();
    });
    await page.waitForSelector('#installPrompt');
    await page.locator('#installAppBtn').click();
    await page.waitForFunction(()=>window.installPromptCalled===true);
    assert.equal(await page.locator('#installPrompt').count(),0,'desktop install uses and closes the real browser prompt');
    await openView(page,'history');
    const reportLauncher=page.locator('.hist-tools #reportOpen');
    assert.equal(await page.locator('.report-card.pulse').count(),0,'no report banner in History');
    assert.equal(await reportLauncher.getAttribute('aria-haspopup'),'dialog','the report button announces its dialog');
    const reportButtonSize=await reportLauncher.boundingBox();
    assert.ok(reportButtonSize.width<420 && reportButtonSize.height>=44,'the report card is easy to hit');
    await reportLauncher.focus();
    await page.keyboard.press('Enter');
    await page.locator('#reportFull[role="dialog"]').waitFor({state:'visible'});
    await page.evaluate(()=>render()); // A background refresh replaces the underlying History controls.
    await page.keyboard.press('Escape');
    await page.locator('#reportFull').waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'reportOpen','closing the report focuses the replacement launcher');
    assert.equal(await page.evaluate(()=>{ render(); return document.activeElement?.id; }),'reportOpen','the next History refresh keeps focus');
    assert.match(await page.locator('.hist-date').textContent(),/AM|PM/,'history uses the 12-hour Iraq clock');
    assert.doesNotMatch(await page.locator('.hist-date').textContent(),/Yunis/,'history no longer shows who sent it (Rozh, 2026-12-17)');
    assert.equal(await page.locator('.hist-lines li').count(),1,'each item has its own line');
    assert.equal(await page.locator('.hist-actions [data-reorderhist]').count(),1,'Send again sits under the order');
    const signedInAs=await page.evaluate(()=>state.account);
    assert.equal(await page.locator('#ricoOrdersBtn').count(),signedInAs==='rozha'?1:0,"Rico's orders are Rozha's only");
    if(signedInAs==='rozha'){
      await page.locator('#ricoOrdersBtn').click();
      await page.waitForSelector('.ro-row');
      assert.equal(await page.locator('.ro-row').count(),2,"Rico's orders are listed apart from History");
      assert.match(await page.locator('.ro-row').nth(1).innerText(),/Not sent: send "hi" to the test number first/);
      await page.keyboard.press('Escape');await page.waitForSelector('.ro-row',{state:'detached'});
    }
    await page.locator('[data-delhist]').click();
    await page.locator('#delPin').fill('123456');await page.locator('#modalFormOk').click();
    await page.waitForFunction(()=>document.getElementById('modalFormStatus')?.classList.contains('error'));
    assert.equal(await page.locator('.hist-card').count(),1,'a wrong PIN deletes nothing');
    await page.locator('#delPin').fill('471906');await page.locator('#modalFormOk').click();
    await page.waitForFunction(()=>!document.querySelector('.hist-card'));
    assert.ok(calls.some(c=>c.endpoint==='orders/h1' && c.method==='DELETE' && c.body?.pin==='471906'),'Rozha\u2019s PIN goes with the delete');
    await page.evaluate(name=>{ state.history=[{id:'h1',date:'2026-09-23T08:00:00Z',by:'yunis',entries:[{supplierId:'s1',items:[{itemId:'i1',name,qty:2,unit:'box'}]}]}]; render(); },items[1].name);
    await openView(page,'settings');
    assert.equal(await page.locator('#pushSwitch, .form-card .notif-sub').count()>=1,true,'notifications live in Settings');
    assert.equal(await page.locator('#reminderEnabled').count(),0,'there is no daily reminder');
    assert.equal(await page.locator('[data-pin-change], .cloud-state').count(),0,'PINs and connections live in Admin, not Settings');
    // Admin: a short letter in plain sentences; its words open what they name (red ones need Rozh), and three
    // buttons open the lists with every page as a row (Stock names only for someone with Receipts or Transfers).
    await openView(page,'admin');
    assert.match(await page.locator('.adl h1').textContent(),/^Good (morning|afternoon|evening), Rozh$/);
    // Receipt problems show only to someone who can open Receipts, as Rozha can in the app.
    const viewsBefore=await page.evaluate(()=>{ const was=state.views; state.views=[...new Set([...(was||[]),'receipts'])]; render(); return was; });
    await page.waitForFunction(()=>/Mukhtar store/.test(document.querySelector('.adl-word.bad[data-admin-go="receipts"]')?.textContent||''),null,{timeout:10000})
      .catch(async ()=>assert.fail('a receipt with a problem is named; the letter reads: '+await page.locator('.adl').textContent()));
    assert.match(await page.locator('.adl-text p').first().textContent(),/^Today\s1\sorder/,'one order sent today');
    assert.equal(await page.locator('.adl-word:not([tabindex="0"]):not([role=button])').count(),0,'every word can be reached with the keyboard');
    await page.evaluate(was=>{ state.views=was; render(); },viewsBefore);
    const rrViews=await page.evaluate(()=>state.views.includes('receipts') || state.views.includes('transfers'));
    const openList=async l=>{ await page.locator('.adl-lists [data-admin-open="'+l+'"]').click();await settle(page); };
    const lists={people:['devices','access','time'],helpers:['rico','cloud',...(rrViews ? ['names'] : [])],app:['problems','security','health','catalog','countdown','restore']};
    for(const [list,want] of Object.entries(lists)){
      await openList(list);
      assert.deepEqual(await page.locator('.adh-list [data-admin-open]').evaluateAll(els=>els.map(e=>e.dataset.adminOpen)),want,list+' lists its pages');
      assert.equal(await page.locator('.adh-list [data-admin-open] .adh-main small').count(),want.length,'each row says what it is');
      if(list==='people') assert.equal(await page.locator('[data-admin-person]').count(),3,'one row per person');
      await page.locator('.admin-heading .page-back').click();await settle(page);
    }
    await openList('people');
    // A person's page: PIN change there (Rozha's current PIN first, the new one typed twice).
    await page.locator('[data-admin-person="yunis"]').click();await settle(page);
    assert.equal(await page.locator('.admin-heading h1').textContent(),'Yunis');
    assert.equal(await page.locator('[data-pin-change]').count(),1,'the person page changes that person’s PIN');
    await page.locator('[data-pin-change="yunis"]').click();
    assert.equal(await page.locator('#pinNew').getAttribute('type'),'password','PINs are hidden while typed');
    await page.locator('#pinCurrent').fill('471906');await page.locator('#pinNew').fill('591837');await page.locator('#pinNewAgain').fill('591838');
    await page.locator('#modalFormOk').click();
    await page.waitForFunction(()=>/match/.test(document.querySelector('#modalFormStatus')?.textContent||''));
    assert.equal(calls.filter(c=>c.endpoint==='admin/pin').length,0,'a mistyped new PIN never leaves the device');
    await page.locator('#pinNewAgain').fill('591837');await page.locator('#pinCurrent').fill('000000');
    await page.locator('#modalFormOk').click();
    await page.waitForFunction(()=>/right/.test(document.querySelector('#modalFormStatus')?.textContent||''));
    await page.locator('#pinCurrent').fill('471906');
    await page.locator('#modalFormOk').click();
    await page.waitForFunction(()=>!document.querySelector('.modal-form'));
    assert.deepEqual(calls.filter(c=>c.endpoint==='admin/pin').at(-1).body,{account:'yunis',currentPin:'471906',newPin:'591837'},'the change goes out once it is right');
    await page.locator('.admin-heading .page-back').click();await settle(page);
    assert.equal(await page.locator('.admin-heading h1').textContent(),'People','Back returns to the list it was opened from');
    await page.locator('.admin-heading .page-back').click();await settle(page);
    assert.equal(await page.locator('.adl').count(),1,'and then to the letter');
    await openList('helpers');
    await page.locator('.adh-list [data-admin-open="rico"]').click();await settle(page);
    assert.ok((await page.locator('.ad-intro').textContent()).length>20,'each Admin page says what it is for');
    // Rico's AI: each AI with its state, replies and tokens. Keys are never typed or shown in the app.
    await page.waitForSelector('.ad-ai-list .ad-ai');
    assert.equal(await page.locator('.ad-ai').count(),3,'Haiku, Gemini and Groq');
    assert.match(await page.locator('.ad-ai').first().innerText(),/Claude Haiku[\s\S]*Out of credit[\s\S]*12 replies/);
    assert.equal(await page.locator('.ad-ai-state.bad').count(),1);
    assert.match(await page.locator('.ad-ai').nth(1).innerText(),/Free plan/);
    assert.match(await page.locator('.ad-ai').nth(2).innerText(),/Not connected/);
    assert.equal(await page.locator('.ad-ai').first().locator('.ad-ai-bill').count(),0,'Haiku shows no bill line');
    assert.equal(await page.locator('.ad-ai-list input:not([data-ai-switch]), [data-ai-key], [data-ai-remove], #ricoKeyState').count(),0,'no key fields or key buttons anywhere in Admin');
    assert.equal(await page.locator('.ad-ai-list [data-ai-switch]').count(),3,'each AI has an on/off switch');
    // Time in the app: Daily, Weekly and Monthly, each with the time and the average per day, and its chart.
    await page.locator('.admin-heading .page-back').click();await settle(page);   // the helpers
    await page.locator('.admin-heading .page-back').click();await settle(page);   // the letter
    await openList('people');
    await page.locator('.adh-list [data-admin-person="rozha"]').click();await settle(page);
    await page.locator('[data-admin-open="time"]').click();await settle(page);
    await page.waitForSelector('[data-time-period]');
    const timeCard=async()=>page.locator('.ad-time').first().locator('.ad-stats b').allTextContents();
    assert.deepEqual(await timeCard(),['30 min','30 min'],'today, and a day on average over the last 30 days (54000 s / 30)');
    assert.equal(await page.locator('.ad-bars .ad-bar').count(),14,'the last 14 days');
    await page.locator('[data-time-period="week"]').click();
    assert.deepEqual(await timeCard(),['3 h 30 min','30 min'],'the last 7 days, and a day on average (12600 s / 7)');
    assert.equal(await page.locator('.ad-bars .ad-bar').count(),8,'8 weeks');
    await page.locator('[data-time-period="month"]').click();
    assert.deepEqual(await timeCard(),['7 h','42 min'],'this month, and a day on average over the 10 days so far (25200 s / 10)');
    assert.equal(await page.locator('.ad-bars .ad-bar').count(),3,'one bar a month since the first counted one');
    assert.equal(await page.locator('.ad-time').nth(1).locator('.ad-stats b').nth(1).textContent(),'20 min','Yunis’s average counts only the days since he started (3600 s / 3)');
    await page.locator('[data-time-period="day"]').click();
    // Live changes: a change made elsewhere is loaded at once, without waiting for a timer.
    const loads=()=>calls.filter(c=>c.endpoint==='bootstrap').length, deviceLoads=()=>calls.filter(c=>c.endpoint==='devices').length;
    await page.waitForFunction(()=>liveHealthy(),null,{timeout:5000});
    const beforeLoads=loads(),beforeDevices=deviceLoads();
    bump('data');
    for(let i=0;i<40 && loads()===beforeLoads;i++)await page.waitForTimeout(50);
    assert.ok(loads()>beforeLoads,'an order or item saved on the other phone is loaded within moments');
    bump('devices');
    for(let i=0;i<40 && deviceLoads()===beforeDevices;i++)await page.waitForTimeout(50);
    assert.ok(deviceLoads()>beforeDevices,'a sign-in, sign-out or Refresh is picked up within moments');
    const asks=()=>calls.filter(c=>c.endpoint==='signals').length, asked=asks();
    await page.waitForTimeout(3000);
    assert.ok(asks()-asked<=3,'with nothing new the app waits instead of asking in a tight loop ('+(asks()-asked)+' in 3 s)');
    // Devices: "Notify about update" is gone.
    await page.locator('.admin-heading .page-back').click();await settle(page);
    await page.locator('[data-admin-open="devices"]').click();await settle(page);
    assert.equal(await page.locator('#devNotifyBtn').count(),0,'no Notify about update');
    assert.equal(await page.evaluate(()=>typeof openUpdatePopup+typeof showUpdatePopup),'undefinedundefined','the update popup is gone');
    // Rico: moods, inbox, the robot.
    await openView(page,'assistant');
    assert.equal(await page.locator('.rico-note').count(),0,'Rico\u2019s own notes are not on his home (Rozh, 2026-12-10)');
    assert.equal(await page.locator('.q-intro .q-hi').count(),1,'the quiet home: a greeting and what needs you');
    assert.equal(await page.locator('.rico-week, .rico-next, .rico-recent').count(),0,'a quiet first screen: a greeting, his message and the shortcuts only');
    assert.ok(await page.locator('.rico-chip').count()>=4,'the shortcuts are small chips');
    assert.equal(await page.locator('#ricoNameForm').count(),0,'Rico never asks for a name');
    assert.ok(calls.some(c=>c.endpoint==='assistant/inbox/read'),'opening Rico reads his messages');
    // Clicking into Rico's message box must not resize the page (the body once picked up the typing-bubble style).
    const widthBefore=await page.evaluate(()=>document.body.getBoundingClientRect().width);
    await page.locator('#ricoInput').click();
    assert.equal(await page.evaluate(()=>document.body.getBoundingClientRect().width),widthBefore,'typing to Rico keeps the page full width');
    await page.locator('#ricoInput').blur();
    assert.equal(await page.locator('#ricoMicBtn').count(),0,'there is no voice button');
    await settle(page);
    assert.deepEqual(await page.evaluate(()=>{ render(); return [...document.querySelectorAll('.content, .content *')].flatMap(el=>el.getAnimations().filter(x=>x.playState==='running' && x.effect.getComputedTiming().iterations!==Infinity).map(x=>String(el.className.baseVal??el.className)+':'+(x.animationName||'js'))); }),[],'redrawing the same screen never replays an entrance animation');
    // Apple's rule 5.1.2: before anything goes to an AI service, Rico says where it goes and asks.
    await page.evaluate(()=>localStorage.removeItem('ricottaOrders:aiConsent2:rozha'));
    const chatsBefore=calls.filter(c=>c.endpoint==='assistant/chat').length;
    await page.locator('#ricoChips .rico-chip').first().click();
    await page.locator('.modal-alert-title').waitFor();
    assert.match(await page.locator('.modal-alert').textContent(),/Groq as a backup[\s\S]*Google Gemini, only to be written down/,'the permission names the AI services');
    await page.locator('#modalCancelBtn').click();
    await page.waitForFunction(()=>!document.querySelector('#modalRoot .modal-overlay'));
    assert.equal(calls.filter(c=>c.endpoint==='assistant/chat').length,chatsBefore,'Not Now sends nothing to the AI');
    await page.locator('#ricoChips .rico-chip').first().click();
    await page.locator('#modalOkBtn').click();
    for(let i=0;i<200 && calls.filter(c=>c.endpoint==='assistant/chat').length<=chatsBefore;i++) await page.waitForTimeout(25);
    assert.ok(calls.filter(c=>c.endpoint==='assistant/chat').length>chatsBefore,'Allow sends the question to Rico');
    await page.waitForFunction(()=>!rico.streaming);
    assert.equal(await page.evaluate(()=>aiConsented()),true,'Allow is remembered');
    assert.equal(await page.locator('.rico-msg.bot .rico-bot').last().evaluate(el=>el.classList.contains('rico-plain') && ![...el.classList].some(c=>c.startsWith('mood-'))),true,'Rico is a plain sparkle: no mood face');
    assert.equal(await page.locator('.rico-head .rico-bot.rico-plain').count(),1,'the header shows the plain sparkle');
    assert.equal(await page.evaluate(()=>ricoFormat('[[data:Mam Fakhir]] has <<DATA>>9<</DATA>> items')),'<p>Mam Fakhir has 9 items</p>','data markers the AI copies are never shown');
    assert.equal(await page.evaluate(()=>ricoFormat('[happy] Hi [[calm]] there [[mood:sad]], [1] box')),'<p>Hi there , [1] box</p>','a mood written in any shape is never shown as text');
    await page.locator('[data-rico-action]').count();
    await page.evaluate(()=>{ rico.messages=[]; render(); });
    await page.locator('[data-rico-action="prepare_order"]').click();
    assert.equal(await page.locator('[data-rico-scope-check]').count(),suppliers.length,'order shortcut asks which suppliers');
    await page.locator('[data-rico-scope-check][value="s1"]').check();
    await page.locator('[data-rico-scope-selected]').click();
    await page.waitForFunction(()=>!rico.streaming);
    // The words come in softly after the answer has arrived.
    await page.locator('.rico-msg.bot').last().getByText('Fixture Rico reply').waitFor();
    await openView(page,'order');await openView(page,'assistant');
    assert.ok((await page.locator('.rico-msg.bot').count())>=2,'chat stays when switching app tabs');
    await page.reload();await page.waitForSelector('#splash',{state:'detached'});
    await openView(page,'assistant');
    assert.equal(await page.locator('.rico-msg.bot').count(),0,'chat resets when the app reloads');
    await openView(page,'itemsAdmin');await snapshot(page,'desktop-catalog.png');
    await page.locator('#itemAddBtn').click();
    await snapshot(page,'desktop-dialog.png');await page.locator('#modalFormCancel').click();
    await openView(page,'units');
    await page.locator('#unitAddBtn').click();
    assert.equal(await page.locator('#mfUnitName').count(),1,'a unit has one name field');
    assert.equal(await page.locator('#mfUnitKu,#mfUnitAr').count(),0,'no Kurdish and Arabic copies');
    await page.locator('#modalFormCancel').click();
    // Main destinations: Order, History, Manage and Record; More has Admin.
    await page.setViewportSize({width:390,height:844});await openView(page,'order');
    assert.deepEqual(await page.locator('.bottomnav > .navbtn[data-view]').evaluateAll(els=>els.map(el=>el.dataset.view)),['order','history','manage','record']);
    assert.equal(await page.locator('#navMoreBtn').count(),1);
    assert.deepEqual(await page.locator('#navMore [data-view]').evaluateAll(els=>els.map(el=>el.dataset.view)),['assistant','admin'],'More has Rico and Admin');
    assert.equal(await page.locator('#ricoTopBtn').count(),1,'Rico is always in the top bar');
    assert.equal(await page.locator('#navEditTabs').count(),0);
    await page.evaluate(()=>{state.cart={};persistCartDraft();refreshOrderView();});
    await page.locator('[data-inc]').first().click();
    assert.equal(await page.locator('#ricoTopBtn.reacting').count(),0,'Rico stays still when an item is added');
    assert.equal(await page.locator('#ricoTopBtn.rico-top-g > svg').count(),1,'the top bar shows the Rico sparkle (one, centred)');
    await page.evaluate(()=>{state.cart={};persistCartDraft();refreshOrderView();});
    const q5=page.locator('[data-qty="i5"]');
    await q5.focus();
    assert.equal(await q5.inputValue(),'','tapping the quantity clears its 0');
    await page.keyboard.type('7');await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>state.cart.i5),7,'typed quantity is kept');
    const inc2=page.locator('[data-inc="i2"]');
    // Scrolling a virtualized row into view can take a paint before its controls
    // receive pointer events. Wait for the real hit target before holding it.
    await inc2.click({trial:true});
    const box=await inc2.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
    try{ await page.waitForFunction(()=>state.cart.i2>=4,null,{timeout:2500}); }
    finally{ await page.mouse.up(); }
    assert.ok(await page.evaluate(()=>state.cart.i2)>=4,'holding + keeps counting');
    const row=page.locator('[data-item-id="i8"] .item-info');
    await row.click({trial:true,position:{x:10,y:10}});
    const rb=await row.boundingBox();
    await page.mouse.move(rb.x+10,rb.y+10);await page.mouse.down();await page.waitForTimeout(700);await page.mouse.up();
    await page.locator('#ctxLayer [data-ctx="5"]').click();
    assert.equal(await page.evaluate(()=>state.cart.i8),5,'press-and-hold menu adds 5');
    await page.locator('#clearOrderBtn').click();
    assert.equal(await page.evaluate(()=>state.cart.i8||0),0,'Clear order empties the order');
    await page.locator('.toast-undo').click();
    assert.equal(await page.evaluate(()=>state.cart.i8),5,'clearing the order can be undone');
    await page.evaluate(()=>window.scrollTo(0,0));
    // A finger swipe to the left moves from Order to History, with the page sliding (silently).
    await page.evaluate(()=>{ window.__tones=[]; });
    await page.evaluate(()=>{
      const el=document.querySelector('.content .page-heading'), r=el.getBoundingClientRect(), y=r.top+r.height/2;
      const fire=(type,x)=>document.dispatchEvent(Object.assign(new PointerEvent(type,{bubbles:true,pointerId:7,pointerType:'touch',clientX:x,clientY:y})));
      el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:7,pointerType:'touch',clientX:300,clientY:y}));
      for(const x of [280,240,180,120]) fire('pointermove',x);
      fire('pointerup',120);
    });
    assert.equal(await page.evaluate(()=>state.view),'history','swiping the page moves to the next tab');
    assert.equal(await page.locator('.content.gliding').count(),1,'the swipe moves to the next page');
    assert.deepEqual(await page.evaluate(()=>__tones),[],'swiping between tabs makes no sound');
    assert.ok(await page.evaluate(()=>{ const ms=document.querySelector('.content.gliding').getAnimations()[0].effect.getTiming().duration; return ms>0 && ms<=1200; }),'a swipe finishes on the soft spring');
    assert.equal(await page.locator('.page-peek').count(),0,'the preview of the next page is replaced by the page itself');
    assert.ok(await page.evaluate(()=>{
      const out=document.querySelector('.page-ghost > .content').getAnimations()[0].effect.getKeyframes();
      const inn=document.querySelector('.content.gliding').getAnimations()[0].effect.getKeyframes();
      // Title glides behind (Rozh's pick H, 2026-12-18): no fading and no shrinking, the pages slide flat side by
      // side, the old page ends a full screen away, the new one lands in place, and its title trails and lands too.
      const sc=f=>Number((/scale\(([\d.]+)\)/.exec(f.transform)||[0,1])[1]);
      const title=document.querySelector('.content.gliding > .page-heading');
      const tf=title?.getAnimations()[0]?.effect.getKeyframes()||[];
      return [...out, ...inn].every(f=>f.opacity===undefined && sc(f)===1) && /translate3d\(-\d+px/.test(out.at(-1).transform) && /translate3d\(0px,\s*0/.test(inn.at(-1).transform)
        && tf.length>1 && /translate3d\(0(\.0)?px/.test(tf.at(-1).transform) && tf.some(f=>/translate3d\([1-9]/.test(f.transform));
    }),'after a swipe the pages finish side by side: the old page leaves as the new one arrives');
    assert.ok(await page.evaluate(()=>{ const g=document.querySelector('.page-ghost'), z=el=>Number(getComputedStyle(el).zIndex)||0;
      return g.parentElement.id==='app' && z(g) < z(document.querySelector('.topbar')) && z(g) < z(document.querySelector('.bottom-stack')); }),'the sliding pages stay under the top bar and the tab bar');
    await settle(page);
    await page.evaluate(()=>setLang('ku'));await openView(page,'order');
    assert.ok(parseFloat(await page.locator('#itemSearch').evaluate(el=>getComputedStyle(el).fontSize))>=16,'mobile search avoids focus zoom');
    await snapshot(page,'phone-order-ku.png');
    await page.evaluate(()=>setLang('ar'));await snapshot(page,'phone-order-ar.png');
    await openView(page,'assistant');await snapshot(page,'phone-rico-ar.png');
    // Rico on a phone looks like ChatGPT's app: his own round-button bar, small chips that scroll, a pill message box.
    await page.evaluate(()=>{ setLang('en'); rico.messages=[]; render(); });
    assert.equal(await page.locator('#ricoTopbar').isVisible(),true,'Rico has his own top bar on a phone');
    assert.equal(await page.locator('.topbar:not(.rico-topbar)').isVisible(),false,'the app bar steps aside for it');
    assert.equal(await page.locator('#ricoChips').isVisible(),true,'Rico starter questions on a phone');
    await snapshot(page,'phone-rico-en.png');
    // The two-line button slides out a side menu of recent chats, like ChatGPT's; Escape puts it away.
    await page.locator('#ricoTopbar [data-rt-chats]').click();
    await page.locator('#ricoDrawer .rd-new').waitFor();
    assert.equal(await page.locator('#ricoDrawer .rd-item').count(),2,'the side menu has Settings and Scheduled (no Chat history or Memory rows)');
    assert.equal(await page.locator('#ricoDrawer [data-rd-scheduled]').count(),1,'Scheduled is in the side menu');
    assert.equal(await page.locator('#ricoDrawer .rd-foot').evaluate(f=>f.firstElementChild.classList.contains('rd-me')&&f.lastElementChild.classList.contains('rd-new')),true,'the profile comes first, New chat last');
    await page.waitForTimeout(400);await snapshot(page,'phone-rico-menu-en.png');
    await page.keyboard.press('Escape');
    await page.locator('#ricoDrawer').waitFor({state:'detached'});
    await openView(page,'order');await openView(page,'settings');await snapshot(page,'phone-settings-en.png');
    assert.equal(await page.locator('#ricoTopbar').count(),0,'Rico\u2019s bar leaves with him');
    await ctx.close();

    /* ---------- A phone with a touch screen ---------- */
    const phone=await context({touch:true});
    await openView(phone.page,'itemsAdmin');
    assert.equal(await phone.page.locator('.data-table').isVisible(),false,'tables are off unless turned on in Settings');
    await phone.page.locator('.plain-list [data-edititem]').first().click();
    await phone.page.locator('[data-detail="edit"]').click();
    await phone.page.locator('.modal-form').waitFor();
    assert.equal(await phone.page.evaluate(()=>!!document.activeElement?.matches('input,select,textarea')),false,'editing on a phone does not open the keyboard by itself');
    await phone.page.waitForFunction(()=>document.querySelector('.modal-form').getAnimations().every(a=>a.playState==='finished'));
    const formBox=await phone.page.locator('.modal-form').boundingBox();
    assert.ok(Math.abs(formBox.y+formBox.height/2-844/2)<40,'the popup sits in the middle of the screen, not at the bottom');
    await phone.page.locator('.modal-form input').first().focus();
    assert.equal(await phone.page.evaluate(()=>document.body.classList.contains('typing')),true,'typing is noticed');
    await phone.page.locator('#modalFormCancel').click();
    await phone.page.waitForFunction(()=>!document.querySelector('.modal-form'));
    await openView(phone.page,'order');
    await phone.page.locator('#itemSearch').focus();
    assert.equal(await phone.page.locator('.bottomnav').isVisible(),false,'the tab bar steps aside while typing');
    assert.equal(await phone.page.locator('.to-top').isVisible(),false,'and so does the back-to-top button');
    await phone.page.locator('#itemSearch').blur();
    await phone.page.locator('.bottomnav').waitFor({state:'visible'});
    await phone.ctx.close();

    /* ---------- The Home Screen app ---------- */
    const home=await context({touch:true,homeScreen:true});
    const hp=home.page;
    assert.equal(await hp.evaluate(()=>document.documentElement.classList.contains('app-shell')),true,'opened from the Home Screen it runs as an app');
    await openView(hp,'order');
    const frame=await hp.evaluate(()=>{
      const c=document.querySelector('.content'), nav=document.querySelector('.bottomnav').getBoundingClientRect(), bar=document.querySelector('.topbar').getBoundingClientRect();
      return {page:document.scrollingElement.scrollHeight<=innerHeight+1, scrolls:c.scrollHeight>c.clientHeight, navBottom:Math.round(nav.bottom), barTop:Math.round(bar.top)};
    });
    assert.equal(frame.page,true,'the page itself never scrolls');
    assert.equal(frame.scrolls,true,'only the screen content scrolls');
    assert.ok(frame.barTop===0 && frame.navBottom<=844 && frame.navBottom>780,'top bar and tab bar are fixed parts of the frame');
    await hp.evaluate(()=>{ const c=document.querySelector('.content'); c.scrollTop=400; c.dispatchEvent(new Event('scroll')); });
    assert.equal(await hp.evaluate(()=>document.querySelector('.topbar').classList.contains('scrolled')),true,'the top bar reacts to the content scrolling');
    await hp.evaluate(()=>goView('history'));
    assert.equal(await hp.evaluate(()=>document.querySelector('.page-ghost > .content')?.scrollTop),400,'the leaving page slides away from where it was');
    await settle(hp);
    assert.equal(await hp.evaluate(()=>document.querySelector('.content').scrollTop),0,'a new screen starts at its top');
    await hp.locator('#reportOpen').tap();
    await hp.locator('#reportFull[role="dialog"]').waitFor({state:'visible'});
    await hp.locator('[data-report-close]').tap();
    await hp.locator('#reportFull').waitFor({state:'detached'});
    // The keyboard takes 330px: the whole frame fits above it.
    await hp.evaluate(()=>{ const r=document.documentElement.style; r.setProperty('--vv-height','514px'); });
    const shrunk=await hp.evaluate(()=>({app:Math.round(document.getElementById('app').getBoundingClientRect().bottom), nav:Math.round(document.querySelector('.bottom-stack').getBoundingClientRect().bottom)}));
    assert.ok(shrunk.app===514 && shrunk.nav<=514,'with the keyboard up the app fits exactly above it');
    await snapshot(hp,'phone-home-screen-app.png');
    await home.ctx.close();

    /* ---------- Yunis ---------- */
    const y=await context({account:'yunis'});
    assert.deepEqual(await y.page.evaluate(()=>state.views),[...YUNIS_VIEWS,'settings'],'Yunis gets the right screens');
    await y.page.setViewportSize({width:390,height:844});
    assert.equal(await y.page.locator('.bottomnav [data-view="admin"]').count(),0,'no Admin for Yunis');
    // Four screens or fewer: all are tabs, no More.
    const yunisTabs=()=>y.page.locator('.bottomnav > .navbtn[data-view]').evaluateAll(els=>els.map(el=>el.dataset.view));
    assert.deepEqual(await yunisTabs(),['order','history','manage','record','assistant'],'Yunis has four tabs and Rico');
    assert.equal(await y.page.locator('#navMoreBtn').count(),0,'one screen left over is a tab, not a More');
    // Rozha takes Record away: the next refresh drops the tab without signing in again.
    Object.assign(y.over,{views:['order','assistant','history','manage','suppliers','itemsAdmin','units','settings'],roles:['history','manage','catalog','assistant','send','exports','notify']});
    await y.page.evaluate(async()=>{ lastLoadAt=0; await refreshData(true); });
    await y.page.waitForFunction(()=>!document.querySelector('.bottomnav > .navbtn[data-view="record"]'));
    assert.deepEqual(await yunisTabs(),['order','history','manage','assistant'],'a role change shows up without signing in again');
    // And takes Send away: the Order screen says who sends instead of offering the button.
    Object.assign(y.over,{views:YUNIS_VIEWS.concat('settings'),roles:['history','manage','catalog','record','assistant','exports','notify']});
    await y.page.evaluate(async()=>{ lastLoadAt=0; await refreshData(true); });
    await y.page.waitForFunction(()=>!document.querySelector('#navMoreBtn'));
    assert.equal(await y.page.evaluate(()=>canDo('send')),false);
    for(const key of Object.keys(y.over)) delete y.over[key];
    await y.page.evaluate(async()=>{ lastLoadAt=0; await refreshData(true); });
    await openView(y.page,'history');
    assert.equal(await y.page.locator('[data-delhist], [data-undohist]').count(),0,'only Rozha can delete or undo orders');
    await openView(y.page,'suppliers');
    assert.equal(await y.page.locator('#supAddBtn').count(),1,'Yunis can edit suppliers');
    await openView(y.page,'units');
    assert.equal(await y.page.locator('[data-delunit]').count(),1,'Yunis can delete units');
    // Settings stays available under Manage for Yunis too.
    await y.page.evaluate(()=>goView('settings')); await settle(y.page);
    assert.equal(await y.page.evaluate(()=>state.view),'settings','Yunis can open Settings');
    await snapshot(y.page,'phone-settings.png');
    assert.equal(await y.page.locator('.theme-btn,#faceIdToggle,#pref-surprises,#pref-weatherFx').count(),0,'retired features have no controls');
    await y.page.locator('[data-dark="on"]').click();
    await y.page.waitForFunction(()=>document.documentElement.classList.contains('dark')===true && !document.documentElement.classList.contains('look-now'));
    await y.page.locator('[data-dark="off"]').click();
    await y.page.waitForFunction(()=>document.documentElement.classList.contains('dark')===false && !document.documentElement.classList.contains('look-now'));
    // Settings belong to the account: each switch saves on the server for him.
    const featureBox=id=>y.page.locator(`[data-feature="${id}"]`);
    // Only the switch itself flips a setting: a tap on the row's words changes nothing.
    await y.page.locator('label:has([data-feature="compactRows"]) span').first().click();
    assert.equal(await y.page.evaluate(()=>document.documentElement.classList.contains('compact-rows')),false,'tapping the row text does not flip the switch');
    await featureBox('compactRows').click();
    assert.equal(await y.page.evaluate(()=>document.documentElement.classList.contains('compact-rows')),true,'Compact rows switch works');
    assert.deepEqual(y.calls.filter(c=>c.endpoint==='settings').at(-1).body,{key:'compactRows',value:true},'saved on his account');
    await featureBox('compactRows').click();
    assert.equal(await y.page.evaluate(()=>document.documentElement.classList.contains('compact-rows')),false,'Compact rows switch turns off');
    await featureBox('showLastQty').click();
    await y.page.evaluate(()=>goView('order')); await settle(y.page);
    assert.ok(await y.page.locator('.item-last').count()>=1,'Last quantity shows on rows when switched on');
    await y.page.evaluate(()=>goView('settings')); await settle(y.page);
    await featureBox('showLastQty').click();
    assert.deepEqual(await y.page.evaluate(()=>[...document.querySelectorAll('[data-feature]')].map(i=>i.dataset.feature+':'+i.checked)),
      ['swipe:true','showLastQty:false','compactRows:false','soundQty:true','soundSent:true','soundError:true','soundMilestone:true','soundUndo:true','soundNotify:true','soundChat:true','soundWork:true','simpleView:false','tables:false','kitchenMode:false','motionBg:true','topStreak:true','topFx:true','topRico:true'],'the defaults, in their sections (the chat Rico settings are in his tab)');
    assert.deepEqual(await y.page.locator('.content .section-title').evaluateAll(els=>els.map(e=>e.textContent)),['Notifications','Ordering','Sounds','Look','Top bar','Help','Privacy'],'settings are in sections (the chat Rico settings are in his tab)');
    assert.equal(await y.page.locator('#reminderEnabled,#reminderTime').count(),0,'no daily reminder');
    assert.equal(await y.page.locator('#settingsSignOut').count(),1,'Sign Out is at the end of Settings');
    assert.match(await y.page.locator('a.settings-link').getAttribute('href'),/^privacy\.html#en$/,'Settings links to the privacy policy');
    assert.equal(await y.page.locator('[data-sn-mode]').count(),0);
    assert.equal(await y.page.locator('#ricoSettingsLink').count(),0,'Rico settings open only from his own tab (Rozh, 2026-12-20)');
    await y.page.evaluate(()=>openRicoSettings());
    const prefs = y.page.locator('.rico-set-sheet:not(.out)');
    assert.equal(await prefs.locator('[data-sn-mode]').count(),3);
    assert.equal(await prefs.locator('#rrStop').count(),0);
    assert.equal(await prefs.locator('[data-set-done].sheet-x svg').count(),1,'a round X, not the word Done');
    await prefs.locator('[data-set-done]').click();
    await settle(y.page);
    await snapshot(y.page,'phone-yunis.png');
    await y.ctx.close();

    /* ---------- Sign in ---------- */
    // A phone: the green welcome at the top, then six boxes and number keys low on the screen.
    const touchLogin=await context({loggedIn:false,touch:true});
    const tp=touchLogin.page;
    assert.equal(await tp.locator('.keypad').isVisible(),true,'phones get the number pad');
    assert.equal(await tp.locator('.login-hint').isVisible(),false,'phones are not told to type');
    assert.equal(await tp.locator('#pinInput').isVisible(),false,'phones never open the keyboard');
    // The ring of light (2026-12-23) at the top with the logo inside it, above the sheet; Directions sits in the footer.
    const logo=await tp.evaluate(()=>{const w=document.querySelector('#signSky .ss-word').getBoundingClientRect(),p=document.querySelector('.login-panel').getBoundingClientRect();return {off:Math.abs(w.left+w.right-innerWidth)/2,top:w.top,gap:p.top-w.bottom};});
    assert.ok(logo.off<=1 && logo.top>0 && logo.gap>0,'the logo is in the middle, above the sign-in sheet '+JSON.stringify(logo));
    assert.equal(await tp.locator('.login-foot .map-directions').getAttribute('href'),'https://maps.apple/p/RvAJw2GV9jAvf_','Directions opens Ricotta in Apple Maps');
    assert.equal(await tp.locator('.pin-sep').count(),1,'the dash stays between the two groups of three');
    assert.equal(await tp.evaluate(()=>document.querySelector('meta[name="theme-color"]').content),await tp.evaluate(()=>document.documentElement.classList.contains('dark') ? '#000000' : '#F2F2F7'),'the status bar follows light or dark, never the green');
    await tp.evaluate(()=>window.originalKey=document.querySelector('[data-key="1"]'));
    await tp.locator('[data-key="1"]').click();
    assert.equal(await tp.evaluate(()=>originalKey===document.querySelector('[data-key="1"]')),true,'PIN keypad remains mounted');
    assert.equal(await tp.locator('.pin-box.filled').count(),1,'a tapped key fills the first box');
    await tp.waitForFunction(()=>{
      const ring=document.querySelector('.pin-cursor').getBoundingClientRect();
      const next=document.querySelectorAll('.pin-box')[1].getBoundingClientRect();
      return Math.abs(next.x-ring.x)<1 && Math.abs(next.width-ring.width)<1 && ring.height>0;
    },null,{timeout:2500});
    await tp.locator('[data-key="back"]').click();
    assert.equal(await tp.locator('.pin-box.filled').count(),0,'Delete takes the digit back');
    await tp.locator('[data-key="2"]').click();await tp.locator('[data-key="3"]').click();await tp.locator('[data-key="clear"]').click();
    assert.equal(await tp.locator('.pin-box.filled').count(),0,'Clear empties the PIN');
    const reach=await tp.evaluate(()=>{ const keys=document.querySelector('.keypad').getBoundingClientRect(), one=document.querySelector('[data-key="1"]').getBoundingClientRect(); return {top:keys.top/innerHeight, bottom:keys.bottom/innerHeight, key:Math.min(one.width,one.height)}; });
    assert.ok(reach.top>0.45 && reach.bottom<0.97,'the number pad sits in the lower half, within the thumb\u2019s reach '+JSON.stringify(reach));
    assert.ok(reach.key>=56,'keys are large enough to hit without looking '+JSON.stringify(reach));
    assert.equal(await tp.evaluate(()=>{ state.pinBuffer='123456'; state.pinBusy=true; updateLoginFeedback(); const sub=document.getElementById('pinLabel'), info=!sub.classList.contains('err') && sub.textContent===t('signingIn'); state.pinBusy=false; state.pinBuffer=''; updateLoginFeedback(); return info; }),true,'"Signing in" is shown as information, not in red');
    assert.equal(await tp.evaluate(()=>{ state.pinError='wrong'; updateLoginFeedback(); const bad=document.getElementById('pinLabel').classList.contains('err') && document.querySelector('.pin-boxes').classList.contains('err'); state.pinError=''; updateLoginFeedback(); return bad; }),true,'a wrong PIN shows in red');
    // Dark unless this device was left on Automatic, which follows the phone.
    assert.equal(await tp.evaluate(()=>{ lookAtStart=null; applyPrefs(); const d=document.documentElement.classList.contains('dark'); lookAtStart='auto'; applyPrefs(); return d; }),true,'the sign-in is dark by default');
    for(const scheme of ['light','dark']){
      await tp.emulateMedia({colorScheme:scheme});
      await tp.waitForFunction(dark=>document.documentElement.classList.contains('dark')===dark,scheme==='dark');
      const bg=await tp.evaluate(()=>getComputedStyle(document.querySelector('.login-panel')).backgroundColor);
      assert.equal(bg,scheme==='dark'?'rgb(0, 0, 0)':'rgb(255, 255, 255)','the sign-in is pure '+(scheme==='dark'?'black':'white')+' in the '+scheme+' theme');
    }
    await snapshot(tp,'phone-login.png');
    await touchLogin.ctx.close();
    // A computer: the sign-in is a card beside the ring, with only the boxes. The PIN is typed and Esc clears it.
    const login=await context({loggedIn:false});
    assert.equal(await login.page.locator('.login-hint').isVisible(),true,'computers are told they can type the PIN');
    assert.equal(await login.page.locator('.keypad').isVisible(),false,'computers have no number pad');
    // The ring opens in the middle first, then moves beside the card.
    await login.page.waitForFunction(()=>document.querySelector('.login-panel').getBoundingClientRect().left>document.querySelector('#signSky .ss-word').getBoundingClientRect().right,null,{timeout:6000});
    const beside=await login.page.evaluate(()=>{const r=q=>document.querySelector(q).getBoundingClientRect(),w=r('#signSky .ss-word'),p=r('.login-panel'),f=r('.login-foot');return {gap:p.left-w.right,right:innerWidth-p.right,level:Math.abs(p.top+p.bottom-innerHeight+32)/2,foot:f.top-p.bottom};});
    assert.ok(beside.gap>0 && beside.right>0 && beside.level<=1 && beside.foot>0,'the card is beside the logo and the footer is under it '+JSON.stringify(beside));
    assert.equal(await login.page.evaluate(()=>document.activeElement?.id),'pinInput','typing goes straight into the PIN');
    await login.page.keyboard.press('1');
    assert.equal(await login.page.locator('.pin-box.filled').count(),1,'a typed digit fills the first box');
    assert.equal(await login.page.locator('#pinInput').inputValue(),'','the hidden field keeps no digits');
    await login.page.keyboard.press('Escape');
    assert.equal(await login.page.locator('.pin-box.filled').count(),0,'Escape clears the PIN');
    for(const lang of LANGS){
      await login.page.evaluate(lang=>setLang(lang),lang);
      for(const width of viewportWidths){
        const height=width>=960?900:740;
        await login.page.setViewportSize({width,height});await noOverflow(login.page,'login/'+lang+'/'+width);
        const row=await login.page.locator('#loginLangRow').boundingBox();
        assert.ok(row && row.y+row.height<=height,'the language button is on screen without scrolling ('+lang+'/'+width+')');
      }
    }
    await login.page.setViewportSize({width:1440,height:1000});await login.page.evaluate(()=>setLang('en'));await snapshot(login.page,'desktop-login.png');
    await login.page.setViewportSize({width:390,height:844});
    // There is no secret code any more: 000000 is just a wrong PIN.
    await login.page.keyboard.type('000000');
    await login.page.waitForFunction(()=>state.pinError==='wrong');
    assert.equal(await login.page.locator('#modalRoot .modal-overlay').count(),0,'no "Who are you?" step');
    await login.page.waitForFunction(()=>state.pinBuffer==='');
    // Yunis signs in: welcome back, by name.
    await login.page.keyboard.type('358214');
    await login.page.waitForSelector('#welcome');
    assert.equal(await login.page.locator('#signSky').count(),1,'the light of the sign-in stays behind Welcome back');
    assert.match(await login.page.locator('#welcome .sr-only').textContent(),/Welcome back, Yunis/,'welcome back says the name');
    assert.equal(await login.page.locator('.welcome-name').textContent(),'Yunis','the name is large on the welcome');
    await login.page.waitForSelector('#orderResults');
    assert.equal(await login.page.evaluate(()=>state.account),'yunis');
    // Sign Out signs out straight away, with no "Are you sure?".
    await login.page.locator('#accountBtn').click();await login.page.locator('.account-sheet #logoutBtn').click();
    await login.page.waitForSelector('.pin-boxes');
    assert.equal(await login.page.locator('#modalRoot .modal-overlay').count(),0,'no confirmation popup');
    assert.equal(await login.page.locator('.pin-box.filled').count(),0,'logout resets the PIN feedback');
    await login.ctx.close();
    const reduced=await context({reducedMotion:'reduce'});await reduced.page.locator('[data-inc="i1"]').click();
    // Rozha keeps every animation even with Reduce Motion on (2026-11-03): pages still glide.
    await reduced.page.evaluate(()=>goView('history'));
    assert.equal(await reduced.page.locator('.content.gliding').count(),1,'pages glide even with Reduce Motion on');

    /* Dialogs preserve drafts, contain keyboard focus, and cannot be dismissed
       or submitted twice while a save is pending. APIs remain fully mocked. */
    const mp=reduced.page;
    await mp.locator('#accountBtn').focus();
    await mp.evaluate(()=>{window.modalPromptResult='pending';showPrompt('Regression prompt').then(value=>{modalPromptResult=value;});});
    assert.equal(await mp.locator('#modalPromptInput').getAttribute('aria-labelledby')!==null,true,'prompt has an accessible label');
    assert.equal(await mp.locator('#app').evaluate(el=>el.inert),true,'background is inert while a dialog is open');
    await mp.locator('#modalPromptOkBtn').focus();
    await mp.keyboard.press('Tab');
    assert.equal(await mp.evaluate(()=>document.activeElement.id),'modalPromptInput','Tab wraps within the dialog');
    await mp.keyboard.press('Shift+Tab');
    assert.equal(await mp.evaluate(()=>document.activeElement.id),'modalPromptOkBtn','Shift+Tab wraps within the dialog');
    await mp.keyboard.press('Escape');
    await mp.waitForFunction(()=>modalPromptResult===null);
    assert.equal(await mp.evaluate(()=>document.activeElement.id),'accountBtn','closing returns focus to the opener');
    assert.equal(await mp.locator('#app').evaluate(el=>el.inert),false,'closing releases the background');
    await mp.locator('.modal-overlay').waitFor({state:'detached',timeout:1500});
    assert.equal(await mp.locator('.modal-overlay').count(),0,'dialogs leave after their closing animation');

    await mp.evaluate(()=>{
      window.modalSubmits=0;window.modalClosed=false;
      showFormModal({title:'Regression form',bodyHtml:'<div class="field"><label>Draft</label><input id="regressionDraft" data-clear="1" value="Keep this draft"></div>',
        againLabel:'Save another',onSubmit:()=>{modalSubmits++;return new Promise(resolve=>{window.finishModalSave=resolve;});}
      }).then(()=>{modalClosed=true;});
    });
    assert.equal(await mp.locator('label[for="regressionDraft"]').count(),1,'form labels point to their fields');
    await mp.locator('#modalFormOk').click();
    assert.equal(await mp.locator('#modalFormOk').getAttribute('aria-busy'),'true','saving is announced on the action');
    assert.equal(await mp.locator('#modalFormOk .am-spin').evaluate(el=>getComputedStyle(el).animationName),'spin','the saving indicator turns, Reduce Motion or not');
    assert.match(await mp.locator('#modalFormOk').innerText(),/Saving/,'the save button says it is saving');
    assert.equal(await mp.locator('#regressionDraft').isDisabled(),true,'saving locks the submitted values');
    await mp.keyboard.press('Escape');
    await mp.evaluate(()=>document.querySelector('#modalFormOk').click());
    assert.equal(await mp.evaluate(()=>modalClosed),false,'Escape preserves a pending save');
    assert.equal(await mp.evaluate(()=>modalSubmits),1,'a pending save cannot be submitted twice');
    await mp.evaluate(()=>{window.nestedAlertClosed=false;showAlert('Delivery result').then(()=>{nestedAlertClosed=true;});});
    assert.equal(await mp.locator('.modal-form').count(),1,'a nested alert keeps the draft form');
    assert.equal(await mp.locator('.modal-form').evaluate(el=>el.closest('.modal-overlay').inert),true,'only the top dialog is interactive');
    await mp.locator('#modalAlertOkBtn').click();
    await mp.waitForFunction(()=>nestedAlertClosed);
    assert.equal(await mp.locator('#regressionDraft').inputValue(),'Keep this draft','a nested alert preserves the entered values');
    await mp.evaluate(()=>finishModalSave({error:'Try again'}));
    await mp.waitForFunction(()=>document.querySelector('#modalFormStatus')?.textContent==='Try again');
    assert.equal(await mp.locator('#regressionDraft').isDisabled(),false,'an unsuccessful save unlocks the fields');
    assert.equal(await mp.locator('#modalFormStatus').getAttribute('aria-live'),'assertive','save errors are announced');
    await mp.locator('#modalFormAgain').click();
    await mp.evaluate(()=>finishModalSave({keepOpen:true,message:'Saved'}));
    await mp.waitForFunction(()=>document.querySelector('#modalFormStatus')?.textContent==='Saved');
    assert.equal(await mp.locator('#regressionDraft').inputValue(),'','Save and add another clears only opted-in fields');
    await mp.locator('#modalFormCancel').click();
    await mp.waitForFunction(()=>modalClosed);

    await mp.evaluate(()=>{
      window.interruptedPrompt='pending';window.interruptedConfirm='pending';
      showPrompt('Interrupted prompt').then(value=>{interruptedPrompt=value;});
      showConfirm('Interrupted question').then(value=>{interruptedConfirm=value;});
      dismissAllModals();
    });
    await mp.waitForFunction(()=>interruptedPrompt===null&&interruptedConfirm===false);
    assert.equal(await mp.locator('.modal-overlay').count(),0,'sign-out cleanup removes every dialog');
    assert.equal(await mp.locator('#app').evaluate(el=>el.inert),false,'sign-out cleanup releases the background');
    await reduced.ctx.close();
    assert.deepEqual(errors,[],'no browser errors');
    console.log(JSON.stringify({result:'PASS',checks:`every text in 3 languages, ${3*viewportWidths.length*ALL_VIEWS.length} workspace layouts, ${3*viewportWidths.length} sign-in layouts, sidebar highlight and slide on every screen, one-tap language menu with names lined up, Arabic font and 1 2 3 digits, Rozha vs Yunis screens and history delete, Yunis's roles from the server (tabs, More only past four screens), Admin tiles and PIN change, sign-in with Ricotta's map (keys on phones, typing on computers, map limits, theme colours, no Sign Out popup), welcome by name, fixed Manage navigation, Rico moods and inbox, page swipe, tap-to-type and hold-to-repeat quantities, press-and-hold menu, dark mode, undo, security policy, desktop install, phone typing and centred popups, Home Screen app frame, reduced motion`,artifacts},null,2));
  }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
